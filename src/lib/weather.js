// KOSPI 기상도: 코스피 일봉으로 오늘 시장의 "날씨"를 정한다 (매일 바뀌는 단기 분위기 지표).
// 점수(−5~+5) = 오늘 등락(±2) + 종가 vs 20일선(±1) + 20일선 vs 60일선(±1) + 5일 수익률(±1)
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;

export const WEATHER = [
  { min: 3, icon: '☀️', label: '맑음', tone: 'up' },
  { min: 1, icon: '🌤️', label: '구름 조금', tone: 'up' },
  { min: -1, icon: '☁️', label: '흐림', tone: 'flat' },
  { min: -3, icon: '🌧️', label: '비', tone: 'down' },
  { min: -Infinity, icon: '⛈️', label: '폭풍', tone: 'down' },
];

/** closes: 일별 종가(오래된 → 최근). 60일 이상 필요 */
export function kospiWeather(closes) {
  if (!closes || closes.length < 61) return null;
  const n = closes.length, last = closes[n - 1];
  const day = (last / closes[n - 2] - 1) * 100;
  const w5 = (last / closes[n - 6] - 1) * 100;
  const ma20 = avg(closes.slice(-20)), ma60 = avg(closes.slice(-60));
  const parts = [
    { name: '오늘 등락', v: day >= 1.5 ? 2 : day >= 0.5 ? 1 : day <= -1.5 ? -2 : day <= -0.5 ? -1 : 0 },
    { name: '20일선', v: last >= ma20 ? 1 : -1 },
    { name: '20일선 vs 60일선', v: ma20 >= ma60 ? 1 : -1 },
    { name: '5일 흐름', v: w5 >= 2 ? 1 : w5 <= -2 ? -1 : 0 },
  ];
  const score = parts.reduce((s, p) => s + p.v, 0);
  return { ...WEATHER.find((w) => score >= w.min), score, day, w5, last, parts };
}
