// 샘플 시계열 생성기 (시드 고정). 실데이터 연동 시 교체.
export const UP = '#e5484d';   // 상승 = 빨강 (한국식)
export const DOWN = '#2b6de0'; // 하락 = 파랑
export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export function hash(str) { let h = 7; for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
export function walk(seed, n, start = 100, drift = 0.0004, vol = 0.015) {
  const r = rng(seed); const out = [start];
  for (let i = 1; i < n; i++) out.push(+(out[i - 1] * (1 + drift + (r() - 0.5) * 2 * vol)).toFixed(2));
  return out;
}
export const pct = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
export const colorOf = (v) => (v >= 0 ? UP : DOWN);
