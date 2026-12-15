import { rng } from '../lib/series';
// ── 샘플: 코스피 상장사 분기 별도 영업이익 합계(조원). 실데이터(DART 등) 연동 시 교체 ──
// 화면에 '샘플'로 표시된다. 실제 수치가 아니다.
function build() {
  const r = rng(42), out = [];
  let base = 22, semi = 6;
  for (let y = 2010; y <= 2026; y++) {
    for (let q = 1; q <= 4; q++) {
      if (y === 2026 && q > 3) break;
      base *= 1 + 0.012 + (r() - 0.5) * 0.12;
      semi = Math.max(0.5, semi * (1 + 0.02 + (r() - 0.5) * 0.45));
      out.push({ q: `${String(y).slice(2)}.${q}Q`, year: y, quarter: q, total: +(base + semi).toFixed(1), exBig2: +base.toFixed(1) });
    }
  }
  return out;
}
export const KOSPI_PROFIT_SAMPLE = build();
