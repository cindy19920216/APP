import { NextResponse } from 'next/server';
import * as fs   from 'fs';
import * as path from 'path';
import { COMPOSITE_BOUNDS } from '@/lib/boomBurstBounds';

export const dynamic = 'force-dynamic';

// ── 경로 설정 ─────────────────────────────────────────────
// 지수는 이 저장소의 GitHub Actions(monthly_economic_index_update.yml)가 매월 6일 index-data/에 갱신한다.
// INDEX_PYTHON_DATA_DIR로 다른 폴더를 지정할 수도 있다.
function pickDataDir(): string {
  return process.env.INDEX_PYTHON_DATA_DIR ?? path.join(process.cwd(), 'index-data');
}

// ── 지표 설정 ─────────────────────────────────────────────
const SERIES_CONFIG: Record<string, {
  name: string; panicUp: boolean; yoy: boolean;
  category: string; note: string; unit: string;
}> = {
  UMCSENT:  { name: '소비자신뢰지수',          panicUp: false, yoy: false, category: '실물 지표',   note: '낮을수록 위기',              unit: 'pt'  },
  NEWORDER: { name: '기업 설비투자',            panicUp: false, yoy: true,  category: '실물 지표',   note: 'YoY% · 낮을수록 위기',      unit: '%'   },
  ICSA:     { name: '주간 실업수당 청구',       panicUp: true,  yoy: false, category: '실물 지표',   note: '높을수록 위기',              unit: '건'  },
  PERMIT:   { name: '건축허가',                 panicUp: false, yoy: true,  category: '실물 지표',   note: 'YoY% · 낮을수록 위기',      unit: '%'   },
  AWHMAN:   { name: '제조업 주당 근로시간',     panicUp: false, yoy: true,  category: '실물 지표',   note: 'YoY% · 낮을수록 위기',      unit: '%'   },
  BAA10Y:   { name: '회사채(Baa) 스프레드',     panicUp: true,  yoy: false, category: '금융 지표',   note: '높을수록 신용경색',          unit: '%p'  },
  NFCI:     { name: '시카고연준 금융여건지수',  panicUp: true,  yoy: false, category: '금융 지표',   note: '0 초과 = 평균보다 긴축',     unit: ''    },
  SP500:    { name: 'S&P500',                   panicUp: false, yoy: true,  category: '금융 지표',   note: 'YoY% · 낮을수록 위기',      unit: '%'   },
  VIXCLS:   { name: 'VIX',                      panicUp: true,  yoy: false, category: '금융 지표',   note: '높을수록 불안↑',            unit: 'pt'  },
  M2SL:     { name: 'M2 통화량',                panicUp: false, yoy: true,  category: '유동성',      note: 'YoY% · 낮을수록 위기',      unit: '%'   },
};

const CATEGORIES: Record<string, { icon: string; keys: string[] }> = {
  '실물 지표': { icon: 'ti-building-factory', keys: ['UMCSENT', 'NEWORDER', 'ICSA', 'PERMIT', 'AWHMAN'] },
  '금융 지표': { icon: 'ti-chart-line',        keys: ['BAA10Y', 'NFCI', 'SP500', 'VIXCLS'] },
  '유동성':    { icon: 'ti-coins',             keys: ['M2SL'] },
};

const ROLLING_MONTHS   = 20 * 12; // 240개월
const MIN_PERIODS      = 12;
const BASE_YEAR        = '1996-01-01';

// ── 유틸 ─────────────────────────────────────────────────
function readCsv(filepath: string): { date: string; value: number }[] {
  if (!fs.existsSync(filepath)) return [];
  const lines  = fs.readFileSync(filepath, 'utf-8').replace(/^﻿/, '').trim().split(/\r?\n/);
  const header = lines[0].split(',').map(h => h.trim());
  const dIdx   = header.indexOf('date');
  const vIdx   = header.indexOf('value');
  if (dIdx < 0 || vIdx < 0) return [];
  return lines.slice(1).flatMap(line => {
    const cols = line.split(',');
    const val  = parseFloat(cols[vIdx]);
    if (!cols[dIdx] || isNaN(val)) return [];
    return [{ date: cols[dIdx].trim(), value: val }];
  });
}

function readCompositeCsv(filepath: string): { date: string; value: number }[] {
  if (!fs.existsSync(filepath)) return [];
  const lines  = fs.readFileSync(filepath, 'utf-8').replace(/^﻿/, '').trim().split(/\r?\n/);
  const header = lines[0].split(',').map(h => h.trim());
  const dIdx   = header.indexOf('date');
  const cIdx   = header.indexOf('composite');
  if (dIdx < 0 || cIdx < 0) return [];
  return lines.slice(1).flatMap(line => {
    const cols = line.split(',');
    const val  = parseFloat(cols[cIdx]);
    if (!cols[dIdx] || isNaN(val)) return [];
    return [{ date: cols[dIdx].trim(), value: val }];
  });
}

function applyYoy(data: { date: string; value: number }[]): { date: string; value: number }[] {
  const byYM: Record<string, number> = {};
  for (const r of data) byYM[r.date.slice(0, 7)] = r.value;
  return data.flatMap(r => {
    const [y, m] = r.date.slice(0, 7).split('-').map(Number);
    const prevYM = `${y - 1}-${String(m).padStart(2, '0')}`;
    const prev   = byYM[prevYM];
    if (prev == null || prev === 0) return [];
    return [{ date: r.date, value: ((r.value - prev) / Math.abs(prev)) * 100 }];
  });
}

// pandas rank(pct=True) 근사 — rolling window 내 현재값의 백분위
function rollingPercentile(values: number[]): (number | null)[] {
  return values.map((val, i) => {
    const start = Math.max(0, i - ROLLING_MONTHS + 1);
    const win   = values.slice(start, i + 1);
    if (win.length < MIN_PERIODS) return null;
    const less  = win.filter(v => v < val).length;
    const equal = win.filter(v => v === val).length;
    return ((less + (equal + 1) / 2) / win.length) * 100;
  });
}

function getStatus(pct: number): string {
  if (pct >= 90) return '위기';
  if (pct >= 70) return '둔화';
  if (pct >= 30) return '중립';
  if (pct >= 10) return '호조';
  return '과열';
}

function getCompositeStatus(val: number): string {
  if (val <= COMPOSITE_BOUNDS[0]) return '위기';
  if (val <= COMPOSITE_BOUNDS[1]) return '둔화';
  if (val <= COMPOSITE_BOUNDS[2]) return '중립';
  if (val <= COMPOSITE_BOUNDS[3]) return '호조';
  return '과열';
}

function statusToLevel(status: string): string {
  if (status === '위기' || status === '둔화') return 'fear';
  if (status === '중립') return 'neutral';
  return 'greed';
}

function fmtVal(v: number, sid: string): string {
  if (sid === 'ICSA') return Math.round(v).toLocaleString('ko-KR');
  if (Math.abs(v) >= 1000) return v.toLocaleString('ko-KR', { maximumFractionDigits: 0 });
  if (Math.abs(v) >= 10)   return v.toFixed(1);
  return v.toFixed(2);
}

// ── 메인 ─────────────────────────────────────────────────
export async function GET() {
  try {
    const DATA_DIR = pickDataDir();
    const WEIGHTS_FILE = path.join(process.cwd(), 'index-data', 'regression_weights.json');
    let model: Record<string, unknown> = {};
    // 1. 회귀 가중치 로드
    const weights: Record<string, number> = {};
    if (fs.existsSync(WEIGHTS_FILE)) {
      const wj = JSON.parse(fs.readFileSync(WEIGHTS_FILE, 'utf-8'));
      Object.assign(weights, wj.weights ?? {});
      model = { method: wj.method, updated: wj.updated, r2: wj.r_squared, oosR2: wj.oos_r_squared, nObs: wj.n_obs };
    } else {
      // 가중치 파일이 없으면 동일가중
      for (const sid of Object.keys(SERIES_CONFIG)) weights[sid] = 100 / Object.keys(SERIES_CONFIG).length;
    }

    // 2. 종합지수 시계열 (composite_index.csv — scripts/economic_index/update_index.py 출력)
    const compositeHistory = readCompositeCsv(path.join(DATA_DIR, 'composite_index.csv'));
    const latestComposite  = compositeHistory.length > 0
      ? compositeHistory[compositeHistory.length - 1].value
      : 50;
    const compositeScore   = Math.round(latestComposite * 10) / 10;

    // 히스토리컬 차트용 (label + value)
    const chartData = compositeHistory
      .filter(r => r.date >= BASE_YEAR)
      .map(r => ({ label: r.date.slice(0, 7), value: Math.round(r.value * 10) / 10 }));

    // 3. 개별 지표 로드 & 백분위 계산
    const indicators: {
      category: string; icon: string;
      items: {
        name: string; value: string; note: string; level: string;
        status: string; percentile: number; unit: string;
        history: { date: string; value: number }[];
        panicUp: boolean; sid: string; weight: number;
      }[];
    }[] = [];

    for (const [cat, { icon, keys }] of Object.entries(CATEGORIES)) {
      const items = [];
      for (const sid of keys) {
        const cfg  = SERIES_CONFIG[sid];
        let   data = readCsv(path.join(DATA_DIR, `${sid}.csv`));
        if (data.length === 0) continue;

        // BASE_YEAR 필터
        data = data.filter(r => r.date >= BASE_YEAR);

        // YoY 변환
        if (cfg.yoy) data = applyYoy(data);
        if (data.length === 0) continue;

        const values = data.map(r => r.value);
        const pctArr = rollingPercentile(values);

        // 최신 유효 백분위
        let latestPct: number | null = null;
        for (let i = pctArr.length - 1; i >= 0; i--) {
          if (pctArr[i] !== null) { latestPct = pctArr[i]; break; }
        }
        if (latestPct === null) continue;

        // panic 방향 반전
        const panicPct = cfg.panicUp ? latestPct : 100 - latestPct;
        const status   = getStatus(panicPct);
        const latest   = values[values.length - 1];

        items.push({
          name:       cfg.name,
          value:      fmtVal(latest, sid),
          note:       cfg.note,
          level:      statusToLevel(status),
          status,
          percentile: Math.round(panicPct * 10) / 10,
          unit:       cfg.unit,
          history:    data,
          panicUp:    cfg.panicUp,
          sid,
          weight:     weights[sid] ?? 0,
        });
      }
      if (items.length > 0) indicators.push({ category: cat, icon, items });
    }

    return NextResponse.json({
      compositeScore,
      compositeStatus: getCompositeStatus(compositeScore),
      compositeBounds: COMPOSITE_BOUNDS,
      indicators,
      chartData,
      model,
      updatedAt: compositeHistory.length > 0
        ? compositeHistory[compositeHistory.length - 1].date.slice(0, 7)
        : new Date().toISOString().slice(0, 7),
    });

  } catch (err) {
    console.error('[boom-burst]', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
