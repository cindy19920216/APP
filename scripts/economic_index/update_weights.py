"""
JS Economic Cycle Index — 분기별 가중치 재산출 + 상태 경계값 점검 (로컬 수동 실행).

GDP 성장률(GDPC1 YoY)을 각 지표(선행 시차 적용, 분기 평균)로 회귀해 가중치를 정한다.
2026-12부터 **부호 제약 릿지 회귀**를 쓴다:
- 방향 정렬: panic_up 지표는 부호를 뒤집어 "클수록 GDP에 좋다"로 맞춘 뒤 β ≥ 0 제약(NNLS).
  지수가 가정한 방향과 반대로 GDP를 예측하는 지표는 가중치 0이 된다
  (예전 |β| 방식은 반대 방향 지표에도 가중치를 줬다).
- 릿지 벌점(λ)으로 서로 겹치는 지표 간 가중치 흔들림을 줄인다. λ는 확장 창(그 시점까지의
  데이터로만 추정) 1분기 앞 예측 오차가 가장 작은 값으로 고른다.
- 절편과 COVID 더미(2020Q1–Q2)는 벌점·부호 제약 없이 먼저 걸러낸다(FWL).
- 검증: 확장 창 가중치로 다시 만든 종합지수로 주요 국면을 점검한다(사후 가중치 착시 제거).

사용법 (APP 루트에서):
    python scripts/economic_index/update_weights.py            # 결과 출력만 (저장 안 함)
    python scripts/economic_index/update_weights.py --save     # regression_weights.json 갱신

--save 후에는 출력된 "COMPOSITE_BOUNDS 추천값"을 보고 필요하면
src/lib/boomBurstBounds.ts의 COMPOSITE_BOUNDS를 직접 수정한 뒤,
update_index.py를 다시 돌려 composite_index.csv를 새 가중치로 재계산하고 커밋한다.
"""
import sys
sys.stdout.reconfigure(encoding='utf-8')
import argparse
import json
import os
import re
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import requests
from scipy.optimize import nnls

sys.path.insert(0, str(Path(__file__).resolve().parent))
from update_index import SERIES_CONFIG, panic_percentile, compute_composite  # noqa: E402

APP_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATA_DIR = APP_ROOT / 'index-data'
BOUNDS_FILE = APP_ROOT / 'src' / 'lib' / 'boomBurstBounds.ts'
BASE_URL = 'https://api.stlouisfed.org/fred/series/observations'

REGRESSION_START = pd.Timestamp('1990-01-01')

# 선행 시차(분기): 지표 → GDP
LAG_Q = {'UMCSENT': 1, 'NEWORDER': 1, 'ICSA': 0, 'PERMIT': 2, 'AWHMAN': 1,
         'VIXCLS': 1, 'BAA10Y': 1, 'NFCI': 1, 'SP500': 1, 'M2SL': 3}

# 회귀 실패 시 fallback: 동일가중
DEFAULT_WEIGHTS = {sid: round(100 / len(SERIES_CONFIG), 2) for sid in SERIES_CONFIG}

LAMBDAS = [0, 1, 2, 5, 10, 20, 50, 100]
MIN_TRAIN_Q = 40          # 확장 창 최소 학습 기간(10년)
GDP_RELEASE_LAG_Q = 1     # GDP는 분기 종료 약 1개월 뒤 발표 → 1분기 늦게 쓴다

# COVID 구조 이탈 구간 — 회귀에서 빼지 않고 더미로 통제
COVID_DUMMY_RANGE = (pd.Timestamp('2020-01-01'), pd.Timestamp('2020-06-30'))

CHECKPOINTS = {
    'IT버블 붕괴': '2001-09-01', '침체 바닥': '2002-10-01', '중기 확장': '2006-06-01',
    'GFC 절정': '2008-12-01', '무역전쟁 전': '2018-01-01', 'COVID 쇼크': '2020-04-01',
    '유동성 버블': '2021-06-01', 'Fed 긴축 전야': '2022-01-01', '고금리 피크': '2023-10-01',
    '관세 충격': '2025-04-01',
}


def get_api_key() -> str:
    key = (os.getenv('FRED_API_KEY') or '').strip()
    env_file = APP_ROOT / '.env'
    if not key and env_file.exists():
        for line in env_file.read_text(encoding='utf-8').splitlines():
            m = re.match(r'\s*FRED_API_KEY\s*=\s*(.+)', line)
            if m:
                key = m.group(1).strip().strip('"\'')
    return key


def fetch_gdp_yoy(api_key: str) -> pd.Series:
    """GDPC1 (실질GDP, 분기) → 전년동기비 성장률(%)"""
    res = requests.get(BASE_URL, params={'series_id': 'GDPC1', 'api_key': api_key,
                                         'file_type': 'json', 'sort_order': 'asc',
                                         'limit': 100000}, timeout=30)
    res.raise_for_status()
    df = pd.DataFrame(res.json()['observations'])[['date', 'value']]
    df = df[df['value'] != '.']
    s = pd.Series(df['value'].astype(float).values, index=pd.to_datetime(df['date']))
    return (s.resample('QS').last().pct_change(4) * 100).dropna()


def load_raw(data_dir: Path) -> dict:
    out = {}
    for sid in SERIES_CONFIG:
        path = data_dir / f'{sid}.csv'
        if not path.exists():
            raise FileNotFoundError(f'{path} 없음 — update_index.py를 먼저 실행')
        out[sid] = pd.read_csv(path, parse_dates=['date']).sort_values('date').reset_index(drop=True)
    return out


def indicator_quarterly(sid: str, df: pd.DataFrame) -> pd.Series:
    """지표 → (YoY) → 분기 평균 → 선행 시차만큼 shift → 방향 정렬(클수록 GDP에 좋음)"""
    s = df[df['date'] >= REGRESSION_START - pd.DateOffset(years=1)].set_index('date')['value']
    if SERIES_CONFIG[sid]['yoy']:
        s = s.pct_change(12) * 100
    q = s[s.index >= REGRESSION_START].dropna().resample('QS').mean().dropna().shift(LAG_Q[sid])
    return -q if SERIES_CONFIG[sid]['panic_up'] else q


def _covid(idx) -> np.ndarray:
    lo, hi = COVID_DUMMY_RANGE
    return np.array([lo <= t <= hi for t in idx], dtype=float)


def sign_ridge(X: pd.DataFrame, y: pd.Series, lam: float):
    """절편·COVID 더미를 걸러낸 뒤 표준화 → 릿지 + β≥0 (NNLS). (β, 평균, 표준편차, R²)"""
    Z = np.column_stack([np.ones(len(y)), _covid(X.index)])
    P = np.eye(len(y)) - Z @ np.linalg.pinv(Z)
    mu, sd = X.mean(), X.std(ddof=1).replace(0, 1)
    A = P @ ((X - mu) / sd).values
    b = P @ ((y - y.mean()) / (y.std(ddof=1) or 1)).values
    k = A.shape[1]
    beta, _ = nnls(np.vstack([A, np.sqrt(lam) * np.eye(k)]), np.concatenate([b, np.zeros(k)]))
    r2 = float(1 - ((b - A @ beta) ** 2).sum() / (b ** 2).sum()) if (b ** 2).sum() else 0.0
    return beta, mu, sd, r2


def oos_mse(X: pd.DataFrame, y: pd.Series, lam: float):
    """확장 창 1분기 앞 예측 오차 (모델, 평균만 쓰는 기준선). COVID 분기는 평가에서 뺀다."""
    se, se0 = [], []
    cov = _covid(X.index)
    for i in range(MIN_TRAIN_Q, len(X)):
        if cov[i]:
            continue
        tr = slice(0, i - GDP_RELEASE_LAG_Q)
        beta, mu, sd, _ = sign_ridge(X.iloc[tr], y.iloc[tr], lam)
        ym, ys = y.iloc[tr].mean(), y.iloc[tr].std(ddof=1)
        pred = ym + ys * (((X.iloc[i] - mu) / sd).values @ beta)
        se.append((pred - y.iloc[i]) ** 2)
        se0.append((ym - y.iloc[i]) ** 2)
    return float(np.mean(se)), float(np.mean(se0))


def to_weights(beta, cols) -> dict:
    if beta.sum() <= 0:
        raise ValueError('β 계수가 모두 0')
    return dict(zip(cols, (beta / beta.sum() * 100).tolist()))


def expanding_weights(X: pd.DataFrame, y: pd.Series, lam: float) -> pd.DataFrame:
    """분기 t의 가중치 = t-1분기까지 발표된 GDP로 추정한 값 (첫 10년은 첫 창 가중치)."""
    rows = {}
    for i in range(len(X)):
        end = max(MIN_TRAIN_Q, i - GDP_RELEASE_LAG_Q)
        beta, *_ = sign_ridge(X.iloc[:end], y.iloc[:end], lam)
        rows[X.index[i]] = to_weights(beta, X.columns)
    return pd.DataFrame(rows).T


def composite_with_path(pct: dict, w_path: pd.DataFrame) -> pd.Series:
    """월별로 그 분기의 확장 창 가중치를 써서 종합지수를 만든다."""
    pct_df = pd.DataFrame(pct)
    full_end = pct_df.dropna(how='any').index.max()
    out = {}
    for t, row in pct_df.iterrows():
        if t > full_end:
            break
        q = t.to_period('Q').start_time
        w = w_path.loc[q] if q in w_path.index else (w_path.iloc[0] if q < w_path.index[0] else w_path.iloc[-1])
        a = row.dropna()
        tw = sum(w[s] for s in a.index)
        if len(a) and tw > 0:
            out[t] = 100 - sum(a[s] * w[s] / tw for s in a.index)
    return pd.Series(out)


def current_bounds():
    if not BOUNDS_FILE.exists():
        return None
    m = re.search(r'COMPOSITE_BOUNDS\s*=\s*\[([^\]]+)\]', BOUNDS_FILE.read_text(encoding='utf-8'))
    return [float(x) for x in m.group(1).split(',')] if m else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--save', action='store_true', help='regression_weights.json에 저장')
    ap.add_argument('--data-dir', type=Path, default=DEFAULT_DATA_DIR)
    args = ap.parse_args()

    api_key = get_api_key()
    if not api_key:
        sys.exit('FRED_API_KEY가 환경변수나 APP/.env에 없습니다.')

    raw = load_raw(args.data_dir)
    cols = list(SERIES_CONFIG)

    # ── 1. GDP 회귀 → 가중치 ──────────────────────────────
    print('=' * 64)
    print('  GDP 회귀 가중치 (부호 제약 릿지 + COVID 더미 2020Q1-Q2)')
    print('=' * 64)
    r2 = n_obs = lam = oos_r2 = None
    w_path = None
    try:
        gdp = fetch_gdp_yoy(api_key)
        X = pd.DataFrame({sid: indicator_quarterly(sid, raw[sid]) for sid in cols})
        common = X.dropna(how='any').index.intersection(gdp.index)
        X, y = X.loc[common], gdp.loc[common]
        n_obs = len(common)
        cv = {l: oos_mse(X, y, l) for l in LAMBDAS}
        lam = min(cv, key=lambda l: cv[l][0])
        oos_r2 = (1 - cv[lam][0] / cv[lam][1]) * 100
        beta, _, _, r2 = sign_ridge(X, y, lam)
        weights = to_weights(beta, cols)
        w_path = expanding_weights(X, y, lam)
        print(f'구간: {common[0]:%Y-%m} ~ {common[-1]:%Y-%m}  ({n_obs}분기)')
        print('λ 선택 (확장 창 1분기 앞 예측, 표본외 R²): '
              + ', '.join(f'{l}:{(1 - m / m0) * 100:.1f}%' for l, (m, m0) in cv.items()))
        print(f'→ λ = {lam}, 표본외 R² = {oos_r2:.1f}%\n')
        zero = [s for s in cols if weights[s] < 0.05]
        if zero:
            print(f'  가중치 0 (GDP 예측 방향이 반대이거나 다른 지표와 정보 중복): {zero}\n')
    except Exception as e:  # noqa: BLE001  회귀가 어떤 이유로든 실패하면 동일가중으로 진행
        print(f'❌ 회귀 실패: {e} → DEFAULT_WEIGHTS(동일가중) 사용\n')
        weights = DEFAULT_WEIGHTS

    weights_file = args.data_dir / 'regression_weights.json'
    old = json.loads(weights_file.read_text(encoding='utf-8'))['weights'] if weights_file.exists() else {}
    print(f"  {'지표':10s} {'새 가중치':>8s} {'기존':>8s} {'변화':>7s}")
    for sid, w in sorted(weights.items(), key=lambda x: -x[1]):
        o = old.get(sid)
        diff = f'{w - o:+.1f}' if o is not None else ''
        print(f"  {sid:10s} {w:7.1f}% {(f'{o:.1f}%' if o is not None else '-'):>8s} {diff:>7s}")
    if r2 is not None:
        print(f'\n  표본내 R² = {r2:.3f}')

    # ── 2. 새 가중치 기준 종합지수 분포 → 경계값 ─────────────
    pct = {sid: panic_percentile(sid, df) for sid, df in raw.items()}
    comp = compute_composite(pct, weights)
    c = pd.Series(comp['composite'].values, index=pd.to_datetime(comp['date']))

    print('\n' + '=' * 64)
    print('  종합지수 분포 (새 가중치 기준)')
    print('=' * 64)
    print(f'{len(c)}개월 ({c.index[0]:%Y-%m} ~ {c.index[-1]:%Y-%m})  '
          f'평균 {c.mean():.1f} / 표준편차 {c.std():.1f} / 최소 {c.min():.1f} / 최대 {c.max():.1f}')
    rec = [round(c.quantile(q)) for q in (0.10, 0.30, 0.70, 0.90)]
    cur = current_bounds()
    print(f'\n  COMPOSITE_BOUNDS 추천 (10/30/70/90th): {rec}')
    print(f'  boomBurstBounds.ts 현재값              : {cur}')
    if cur and max(abs(a - b) for a, b in zip(rec, cur)) >= 2:
        print('  ⚠ 2pt 이상 차이 — src/lib/boomBurstBounds.ts COMPOSITE_BOUNDS 수정 검토')

    bounds = cur or rec
    labels = ['위기', '둔화', '중립', '호조', '과열']

    def state(v):
        return labels[sum(v > b for b in bounds)]

    c_oos = composite_with_path({s: p[p.index >= c.index[0]] for s, p in pct.items()}, w_path) \
        if w_path is not None else None
    print(f'\n── 주요 국면 검증 (경계 {bounds}) ──')
    print(f"  {'':<14} {'고정 가중치':>14} {'확장 창(공정)':>14}")
    for label, d in list(CHECKPOINTS.items()) + [('최신', f'{c.index[-1]:%Y-%m-%d}')]:
        ts = pd.Timestamp(d)
        if ts not in c.index:
            continue
        oos = f'{c_oos[ts]:5.1f} {state(c_oos[ts])}' if c_oos is not None and ts in c_oos.index else '-'
        print(f'  {label:<12} ({d[:7]}): {c[ts]:5.1f} {state(c[ts])}     {oos}')
    if w_path is not None:
        first = w_path.index[min(MIN_TRAIN_Q + GDP_RELEASE_LAG_Q, len(w_path) - 1)]
        print(f'  (확장 창은 {first:%Y-%m} 이전 구간에 첫 10년 창 가중치를 거슬러 적용)')

    # ── 3. 저장 ─────────────────────────────────────────
    if args.save:
        out = {'weights': {k: round(v, 2) for k, v in weights.items()},
               'method': 'Sign-constrained ridge (NNLS) + COVID dummy, λ by expanding-window CV',
               'updated': str(date.today())}
        if r2 is not None:
            out.update({'r_squared': round(r2, 4), 'n_obs': n_obs, 'lambda': lam,
                        'oos_r_squared': round(oos_r2 / 100, 4)})
        weights_file.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8')
        print(f'\n✅ 저장: {weights_file}')
        print('   다음: (필요 시 boomBurstBounds.ts 경계값 수정) → python scripts/economic_index/update_index.py → 커밋')
    else:
        print('\n(미리보기 — 저장하려면 --save)')


if __name__ == '__main__':
    main()
