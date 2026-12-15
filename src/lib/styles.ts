// 서버 전용: 스타일 지수. 시가총액 상위 보통주(코스피 200 / 코스닥 150) 안에서 스타일마다 상위 20%를
// 매달 첫 거래일에 골라 동일 비중으로 담은 포트폴리오의 일별 지수. 고를 때는 그 시점에 알 수 있던 자료만 쓴다.
import { cached, commonDates, getUniverse } from './krx';
import { getFundamentals, type FundQuarter } from './dart';

const DAYS = 400;        // 계산에 쓰는 거래일 (앞쪽 LOOKBACK일은 지표 계산용)
const LOOKBACK = 130;    // 6개월 모멘텀 계산에 필요한 기간
const PICK = 0.2;        // 상위 20%

export const STYLE_DEFS = [
  { key: 'large', name: '대형주', desc: '시가총액 상위 20%' },
  { key: 'small', name: '중소형주', desc: '시가총액 하위 20% (대상 종목 안에서)' },
  { key: 'momentum', name: '모멘텀', desc: '6개월 수익률 상위 20% (최근 1개월 제외)' },
  { key: 'lowvol', name: '저변동성', desc: '60일 변동성 하위 20%' },
  { key: 'value', name: '가치', desc: 'PBR 하위 20% (자본잠식 제외)' },
  { key: 'quality', name: '퀄리티', desc: 'ROE 상위 20% (최근 4개 분기 영업이익 ÷ 자본)' },
  { key: 'growth', name: '이익 성장', desc: '4개 분기 합산 영업이익 전년 대비 증가율 상위 20%' },
] as const;
type Key = typeof STYLE_DEFS[number]['key'];
const RET: Record<string, number> = { '1w': 5, '1m': 21, '3m': 63, '6m': 126, '1y': 250 };

/** 날짜 d에 알 수 있던 분기 자료: 가장 최근 분기 + 회사별 최근 4개 분기 영업이익 합(TTM)과 1년 전 TTM */
function fundAt(fund: FundQuarter[], d: string) {
  const known = fund.filter((f) => f.availFrom <= d);
  if (known.length < 8) return null;
  const last = known.at(-1)!, l4 = known.slice(-4), p4 = known.slice(-8, -4);
  const ttm = (qs: FundQuarter[], code: string) => (qs.every((q) => q.op[code] != null) ? qs.reduce((s, q) => s + q.op[code], 0) : null);
  return { eq: (c: string) => last.eq[c] ?? null, ttm: (c: string) => ttm(l4, c), ttmPrev: (c: string) => ttm(p4, c), q: last.q };
}

export function getStyles(market: string) {
  return cached(`styles:v1:${market}`, async () => {
    const [{ stocks, hist }, fund] = await Promise.all([getUniverse(market), getFundamentals(market).catch(() => [] as FundQuarter[])]);
    const dates = commonDates(hist, DAYS);
    const n = dates.length, pos = new Map(dates.map((d, i) => [d, i]));
    const rows = stocks.map((s, si) => {
      const cl: (number | null)[] = new Array(n).fill(null);
      hist[si].forEach(([d, c]) => { const j = pos.get(d); if (j !== undefined) cl[j] = c; });
      // 비어 있는 날은 직전 종가로 채운다 (거래정지 등)
      for (let t = 1; t < n; t++) if (cl[t] == null) cl[t] = cl[t - 1];
      return { code: s.code, name: s.name, cap: s.cap, shares: s.close ? (s.cap * 1e8) / s.close : 0, cl };
    }).filter((r) => r.shares > 0);

    // 매달 첫 거래일(계산 시작 이후)에 리밸런싱
    const start = LOOKBACK;
    const rebal = dates.map((d, t) => t >= start && (t === start || d.slice(0, 7) !== dates[t - 1].slice(0, 7)));

    const pick = (t: number): Record<Key, typeof rows> => {
      const d = dates[t], f = fundAt(fund, d);
      const live = rows.filter((r) => r.cl[t] != null && r.cl[t - 126] != null);
      const k = Math.max(5, Math.round(live.length * PICK));
      const top = (arr: { r: typeof rows[number]; v: number }[], asc = false) => arr.sort((a, b) => (asc ? a.v - b.v : b.v - a.v)).slice(0, k).map((x) => x.r);
      const capT = (r: typeof rows[number]) => r.shares * (r.cl[t] as number);
      const vol = (r: typeof rows[number]) => {
        const rs: number[] = [];
        for (let i = t - 59; i <= t; i++) { const a = r.cl[i - 1], b = r.cl[i]; if (a && b) rs.push(Math.log(b / a)); }
        const m = rs.reduce((s, x) => s + x, 0) / rs.length;
        return Math.sqrt(rs.reduce((s, x) => s + (x - m) ** 2, 0) / rs.length);
      };
      const out: Partial<Record<Key, typeof rows>> = {
        large: top(live.map((r) => ({ r, v: capT(r) }))),
        small: top(live.map((r) => ({ r, v: capT(r) })), true),
        momentum: top(live.map((r) => ({ r, v: (r.cl[t - 21] as number) / (r.cl[t - 126] as number) - 1 }))),
        lowvol: top(live.map((r) => ({ r, v: vol(r) })), true),
      };
      if (f) {
        out.value = top(live.flatMap((r) => { const e = f.eq(r.code); return e && e > 0 ? [{ r, v: capT(r) / e }] : []; }), true);
        out.quality = top(live.flatMap((r) => { const e = f.eq(r.code), o = f.ttm(r.code); return e && e > 0 && o != null ? [{ r, v: o / e }] : []; }));
        out.growth = top(live.flatMap((r) => { const a = f.ttm(r.code), b = f.ttmPrev(r.code); return a != null && b != null && b > 0 && a > 0 ? [{ r, v: a / b - 1 }] : []; }));
      }
      return out as Record<Key, typeof rows>;
    };

    // 일별 동일 비중 수익률을 이어 붙인 지수 (계산 시작일 = 100)
    const idx: Record<string, number[]> = { all: [100] };
    STYLE_DEFS.forEach((s) => (idx[s.key] = [100]));
    let members: Record<Key, typeof rows> | null = null;
    const dayRet = (ms: typeof rows, t: number) => {
      let s = 0, c = 0;
      for (const m of ms) { const a = m.cl[t - 1], b = m.cl[t]; if (a && b) { s += b / a - 1; c++; } }
      return c ? s / c : 0;
    };
    for (let t = start + 1; t < n; t++) {
      if (rebal[t - 1] || !members) members = pick(t - 1); // 전날 종가로 고르고 오늘부터 보유
      idx.all.push(idx.all.at(-1)! * (1 + dayRet(rows, t)));
      for (const s of STYLE_DEFS) idx[s.key].push(idx[s.key].at(-1)! * (1 + (members[s.key] ? dayRet(members[s.key], t) : 0)));
    }
    const sd = dates.slice(start);
    const m = sd.length;
    const rets = (ix: number[]) => Object.fromEntries(Object.entries(RET).map(([k, lb]) => [k, lb < m ? +((ix[m - 1] / ix[m - 1 - lb] - 1) * 100).toFixed(2) : null]));
    const now = pick(n - 1), f = fundAt(fund, dates[n - 1]);
    const total = { ret: rets(idx.all), series: idx.all.map((v) => +v.toFixed(2)) };
    const styles = STYLE_DEFS.map((s) => {
      const ms = now[s.key] ?? [];
      return {
        ...s, available: !!now[s.key], count: ms.length,
        ret: rets(idx[s.key]), series: idx[s.key].map((v) => +v.toFixed(2)),
        members: [...ms].sort((a, b) => b.cap - a.cap).slice(0, 12).map((r) => {
          const L = n - 1, a = r.cl[L - 21], b = r.cl[L];
          return { code: r.code, name: r.name, cap: +(r.cap / 1e4).toFixed(1), ret1m: a && b ? +((b / a - 1) * 100).toFixed(2) : null };
        }),
      };
    });
    return { market, universe: rows.length, dates: sd, total, styles, fundQuarter: f?.q ?? null, rebalanceDay: dates.filter((_, t) => rebal[t]).at(-1) };
  });
}
