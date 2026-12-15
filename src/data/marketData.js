import { walk } from '../lib/series';
// 실제 모델: 종합지수 0~100, 경계 [31,47,59,68] (src/app/api/boom-burst/route.ts의 COMPOSITE_BOUNDS와 동일)
// JS Boom-burst 지수 구간 — 경계값은 APP 저장소와 같은 src/lib/boomBurstBounds.ts, 색은 macro-regime-agent의 온도계형 팔레트
import { COMPOSITE_BOUNDS } from '../lib/boomBurstBounds';
export const BOUNDS = COMPOSITE_BOUNDS;
const [B1, B2, B3, B4] = COMPOSITE_BOUNDS;
export const ZONES = [
  { key: 'CRISIS', label: '위기', en: 'CRISIS', min: 0, max: B1, color: '#1f2a44' },
  { key: 'SLOW', label: '둔화', en: 'SLOWDOWN', min: B1, max: B2, color: '#3b82f6' },
  { key: 'NEUTRAL', label: '중립', en: 'NEUTRAL', min: B2, max: B3, color: '#9aa3ae' },
  { key: 'EXPAND', label: '호조', en: 'EXPANSION', min: B3, max: B4, color: '#f59e0b' },
  { key: 'OVERHEAT', label: '과열', en: 'OVERHEAT', min: B4, max: 100, color: '#e03131' },
];
export const getZone = (s) => ZONES.find((z) => s <= z.max) || ZONES[ZONES.length - 1];
export const zoneByLabel = (l) => ZONES.find((z) => z.label === l) || ZONES[2];
export const scoreToAngle = (s) => (Math.min(100, Math.max(0, s)) / 100) * 180 - 90;
// API 실패 시 폴백(샘플)
export const PANIC_BOOM_FALLBACK = { compositeScore: 65.0, compositeStatus: '호조', updatedAt: '샘플', indicators: [], chartData: [] };

const mk = (name, sub, value, chg, seed, base) => ({ name, sub, value, chg, series: walk(seed, 40, base, chg >= 0 ? 0.002 : -0.002, 0.012) });
export const INDICES = [mk('KOSPI', '코스피', '2,891.4', 0.84, 1, 2800), mk('KOSDAQ', '코스닥', '842.6', -0.32, 2, 850), mk('S&P 500', '미국', '6,108.2', 0.41, 3, 5900), mk('NASDAQ', '미국', '19,880.5', 0.67, 4, 19000)];
export const FX = [mk('USD/KRW', '달러', '1,382.5', -0.21, 5, 1390), mk('JPY/KRW', '엔(100)', '921.3', 0.35, 6, 910), mk('CNY/KRW', '위안', '191.8', 0.12, 7, 190)];
export const COMMODITIES = [mk('Gold', '금', '$2,684', 0.52, 8, 2600), mk('WTI', '원유', '$71.4', -1.1, 9, 74), mk('Silver', '은', '$31.2', 0.9, 10, 30), mk('Bitcoin', '비트코인', '$98,420', 2.3, 11, 90000)];
