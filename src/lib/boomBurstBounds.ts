// BOOM-BURST(JS Economic Cycle Index) 상태 구간 경계값 — 위기 | 둔화 | 중립 | 호조 | 과열.
// 종합지수 실제 분포의 10/30/70/90 백분위. 가중치를 바꾸면
// scripts/economic_index/update_weights.py 가 추천값을 출력하니 그 값으로 고친다.
// route.ts(API)와 화면(PanicBoomScreen, MarketTab)이 모두 이 값을 쓴다.
export const COMPOSITE_BOUNDS = [30, 45, 60, 71];
