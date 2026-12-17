// KOSPI 기상도: 코스피 일봉으로 오늘 시장의 "날씨"를 정한다 (매일 바뀌는 단기 분위기 지표).
// 1) 오늘 등락으로 기본 날씨: +1.5%↑ 맑음 · +0.5%↑ 구름 조금 · ±0.5% 흐림 · −0.5%↓ 비 · −1.5%↓ 폭풍
// 2) 추세 점수(−3~+3) = 종가 vs 20일선(±1) + 20일선 vs 60일선(±1) + 5일 수익률(±1)
//    +2 이상이면 한 칸 맑게, −2 이하면 한 칸 흐리게. 단, 오른 날(+0.5%↑)은 구름 조금 이상,
//    내린 날(−0.5%↓)은 비 이하로 고정 — 오른 날에 흐림·비가 뜨는 일은 없게.
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;

export const WEATHER = [
  { icon: '☀️', label: '맑음', tone: 'up' },
  { icon: '🌤️', label: '구름 조금', tone: 'up' },
  { icon: '☁️', label: '흐림', tone: 'flat' },
  { icon: '🌧️', label: '비', tone: 'down' },
  { icon: '⛈️', label: '폭풍', tone: 'down' },
];

/** closes: 일별 종가(오래된 → 최근). 60일 이상 필요 */
export function kospiWeather(closes) {
  if (!closes || closes.length < 61) return null;
  const n = closes.length, last = closes[n - 1];
  const day = (last / closes[n - 2] - 1) * 100;
  const w5 = (last / closes[n - 6] - 1) * 100;
  const ma20 = avg(closes.slice(-20)), ma60 = avg(closes.slice(-60));
  const parts = [
    { name: '20일선', v: last >= ma20 ? 1 : -1 },
    { name: '20일선 vs 60일선', v: ma20 >= ma60 ? 1 : -1 },
    { name: '5일 흐름', v: w5 >= 2 ? 1 : w5 <= -2 ? -1 : 0 },
  ];
  const trend = parts.reduce((s, p) => s + p.v, 0);
  // 0=맑음 … 4=폭풍
  let i = day >= 1.5 ? 0 : day >= 0.5 ? 1 : day > -0.5 ? 2 : day > -1.5 ? 3 : 4;
  if (trend >= 2) i -= 1; else if (trend <= -2) i += 1;
  if (day >= 0.5) i = Math.min(i, 1);      // 오른 날은 구름 조금 이상
  if (day <= -0.5) i = Math.max(i, 3);     // 내린 날은 비 이하
  i = Math.max(0, Math.min(4, i));
  return { ...WEATHER[i], day, w5, trend, last, parts };
}
