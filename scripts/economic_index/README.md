# JS Economic Cycle Index (패닉-붐 지수)

미국 거시지표 10개로 경기 국면을 0~100으로 수치화한 지수. **높을수록 과열(붐), 낮을수록 위기(패닉)**.
연합인포맥스 패닉-붐 지표 구조를 참고하되 AI붐·미중 무역갈등·QE/QT 뉴노멀을 반영.
(2026-11 `Desktop/INDEX_PYTHON` 프로젝트에서 이전. PPT/Excel 산출은 폐기.)

## 파일

| 파일 | 역할 | 실행 |
|---|---|---|
| `update_index.py` | 10개 지표 재수집(FRED, S&P500만 Yahoo) → 종합지수 재계산 → `index-data/*.csv` | GitHub Actions 매월 6일 07:00 KST (`monthly_economic_index_update.yml`) |
| `update_weights.py` | GDP 회귀(부호 제약 릿지) → 가중치 + 종합지수 분포 → 경계값 추천 + 주요 국면 검증 | **분기마다 로컬 수동** |
| `index-data/regression_weights.json` | 현재 가중치 | `update_weights.py --save`로만 갱신 |
| `src/lib/boomBurstBounds.ts` | 상태 구간 경계 `COMPOSITE_BOUNDS` (API·화면 공용) | — |
| `src/app/api/boom-burst/route.ts` | CSV 읽어 앱에 제공 | — |

## 분기 갱신 절차

```bash
python scripts/economic_index/update_weights.py          # 1. 미리보기 (가중치 변화·추천 경계값·검증값)
python scripts/economic_index/update_weights.py --save   # 2. 괜찮으면 저장
# 3. 추천 경계값이 boomBurstBounds.ts와 2pt 이상 다르면 수정
python scripts/economic_index/update_index.py            # 4. 새 가중치로 composite_index.csv 재계산
git add index-data src/lib/boomBurstBounds.ts && git commit && git push   # 5. 배포
```

`FRED_API_KEY`는 환경변수 또는 `APP/.env`에서 읽음. 지표를 추가할 때는 `update_index.py --fetch-only`로
CSV만 먼저 받은 뒤 `update_weights.py --save`를 돌린다(가중치 파일에 없는 지표가 있으면 `update_index.py`가 멈춘다).

## 지표 (2026-12 개편: 7개 → 10개)

| 지표 | ID | 카테고리 | 패닉 방향 | 변환 | 회귀 시차 | 근거 |
|---|---|---|---|---|---|---|
| 소비자신뢰지수 | `UMCSENT` | 실물 | 낮을수록 | — | 1Q | 소비 심리 → 소비 지출 |
| 비국방 자본재 수주 | `NEWORDER` | 실물 | 낮을수록 | YoY | 1Q | 수주 → 생산 |
| 주간 실업수당 청구 | `ICSA` | 실물 | 높을수록 | — | 0Q | 고용 동행 |
| 건축허가 | `PERMIT` | 실물 | 낮을수록 | YoY | 2Q | 주택 투자 선행 (Leamer 2007) |
| 제조업 주당 근로시간 | `AWHMAN` | 실물 | 낮을수록 | YoY | 1Q | 해고 전에 근로시간부터 줄임 (Conference Board LEI 구성) |
| 회사채(Baa) 스프레드 | `BAA10Y` | 금융 | 높을수록 | — | 1Q | 신용 경색 → 투자 위축 (Gilchrist & Zakrajšek 2012) |
| 시카고연준 금융여건지수 | `NFCI` | 금융 | 높을수록 | — | 1Q | 금융시스템 스트레스 종합 |
| S&P500 | `^GSPC` (Yahoo) | 금융 | 낮을수록 | YoY | 1Q | 주가는 기업이익 기대 선반영 (Stock & Watson 2003) |
| VIX | `VIXCLS` | 금융 | 높을수록 | — | 1Q | 금융 충격 → 실물 |
| M2 | `M2SL` | 유동성 | 낮을수록 | YoY | 3Q | 통화 → 실물 6~12개월 |

**제외한 지표** (2026-12): 10Y-2Y 스프레드(`T10Y2Y`), 1년 기대 인플레이션(`MICH`) — 1993~2026 회귀에서 GDP 예측 방향이
지수의 가정과 반대로 나왔다. 10Y-3M 스프레드·WTI 유가도 검증했지만 표본외 예측력이 없었다.
산업생산(`INDPRO`)은 예측력이 가장 높지만 GDP와 같은 시기에 움직이는 동행지표라 제외.
S&P500은 FRED에 최근 10년치만 있어 Yahoo Finance에서 받는다.

선택 방법: 방향이 맞는 기존 5개에서 출발해, 확장 창 1분기 앞 GDP 예측 오차를 가장 많이 줄이는 후보를 하나씩 추가
(후보: 건축허가·주택착공·10Y-3M·Baa 스프레드·NFCI·은행 대출태도·제조업 근로시간·S&P500·WTI).
표본외 R²: 기본 5개 41.9% → +Baa 51.3% → +건축허가 54.5% → +S&P500 56.7% → +NFCI 57.5% → +근로시간 57.9%
(기존 7개는 방향을 바로잡아도 40.9%). 같은 기간으로 고르고 평가했으므로 실제보다 다소 낙관적일 수 있다.

## 계산

1. 월간 리샘플(월초 기준 평균), YoY 지표는 전년 동월 대비 % 변환
2. **Rolling 20년(240개월)** 백분위수 (`min_periods=12`), 1996-01 이후만 사용
3. 패닉 방향 정렬: `panic_up=False` 지표는 `100 − 백분위`
4. 종합지수 = `100 − 가중평균(패닉 방향 백분위)`
5. **M-1 원칙**: 모든 지표가 발표된 마지막 월까지만 산출 (잠정치 주입 없음 → 실시간 대비 1~2개월 지연)

## 가중치

GDP 성장률(`GDPC1` YoY)에 각 지표(시차 적용, 분기 평균)를 회귀 — **부호 제약 릿지 회귀** (2026-12부터).

- 방향 정렬 후 β ≥ 0 제약(NNLS): 가정과 반대 방향으로 GDP를 예측하는 지표는 가중치 0
  (예전 |β| 방식은 반대 방향 지표에도 가중치를 줬다 — 기대 인플레이션이 그 예).
- 릿지 벌점 λ: 서로 겹치는 지표(신용 스프레드·NFCI·VIX 등) 사이 가중치 흔들림을 줄인다. λ는 확장 창
  (그 시점까지의 데이터로만 추정, GDP 발표 1분기 지연 반영) 1분기 앞 예측 오차가 최소인 값.
- 절편·COVID 더미(2020Q1–Q2)는 벌점·제약 없이 먼저 걸러낸다.
- 회귀 실패 시 동일가중 fallback.

| 지표 | 가중치 (2026-12-15, λ=50, 표본외 R² 57.3%, 표본내 R² 0.656) |
|---|---|
| ICSA | 19.3% |
| BAA10Y | 14.3% |
| UMCSENT | 13.0% |
| SP500 | 12.1% |
| M2SL | 12.0% |
| NEWORDER | 9.5% |
| PERMIT | 8.4% |
| NFCI | 7.2% |
| AWHMAN | 4.3% |
| VIXCLS | 0% (Baa 스프레드·NFCI·S&P500과 정보 중복) |

## 상태 구간

종합지수 실제 분포의 10/30/70/90 백분위로 설정 — `COMPOSITE_BOUNDS = [30, 45, 60, 71]` (`src/lib/boomBurstBounds.ts`).
가중치를 바꾸면 `update_weights.py` 추천값을 보고 재조정.

| 0~30 | 30~45 | 45~60 | 60~71 | 71~100 |
|---|---|---|---|---|
| 위기 | 둔화 | 중립 | 호조 | 과열 |

개별 지표(패닉 방향 백분위): 0~10 과열 / 10~30 호조 / 30~70 중립 / 70~90 둔화 / 90~100 위기.

### 주요 국면 검증 (2026-12 가중치)

"확장 창"은 각 시점에 그때까지 알 수 있던 GDP로만 정한 가중치로 계산한 값(사후 가중치 착시 없음).

| 날짜 | 고정 가중치 | 확장 창 | |
|---|---|---|---|
| 2001-09 | 24.7 위기 | 16.7 위기 | IT버블 붕괴 |
| 2008-12 | 12.5 위기 | 7.3 위기 | GFC (Lehman 이후) |
| 2018-01 | 70.9 호조 | 71.1 과열 | 미중 무역전쟁 전 |
| 2020-04 | 20.4 위기 | 15.4 위기 | COVID 쇼크 |
| 2021-06 | 73.5 과열 | 70.5 호조 | 유동성 버블 |
| 2022-01 | 67.5 호조 | 67.5 호조 | Fed 긴축 전야 |
| 2023-10 | 47.9 중립 | 44.2 둔화 | 고금리 피크 |
| 2025-04 | 45.6 중립 | 46.8 중립 | Liberation Day 관세 쇼크 |
| 2026-10 | 65.0 호조 | 65.9 호조 | 최신 |

## 참고문헌
- OECD (2008). *System of Composite Leading Indicators.*
- Emerson, R. & Hendry, D.F. (1996). *An Evaluation of Forecasting Using Leading Indicators.* Journal of Forecasting.
- Stock, J.H. & Watson, M.W. (2003). *Forecasting Output and Inflation: The Role of Asset Prices.* JEL.
- Estrella, A. & Mishkin, F.S. (1998). *Predicting U.S. Recessions: Financial Variables as Leading Indicators.* REStat.
- Gilchrist, S. & Zakrajšek, E. (2012). *Credit Spreads and Business Cycle Fluctuations.* AER.
- Leamer, E. (2007). *Housing IS the Business Cycle.* NBER WP 13428.
