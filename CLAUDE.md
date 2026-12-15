# 프로젝트 지침

@AGENTS.md

## 프로젝트 개요

- Pulse-K — 한국 증시를 숫자로 읽는 모바일 대시보드(홈/시장/기업/수출/시그널). 2026-12 기존 Herencia 앱을 대체.
- 스택: Next.js 16 (App Router, Turbopack) · React 19. 외부 차트 라이브러리 없이 SVG 차트(`src/components/MarketCharts.jsx`).
- 상세: `README.md`.

## 주요 경로

- 화면: `src/components/*Tab.jsx`, 공통 스타일 `src/app/globals.css`
- API: `src/app/api/*/route.ts` — 계산 로직은 `src/lib/*.ts` (krx, dart, customs, estimates, company, styles, themes)
- 디스크 캐시: `src/lib/cacheDir.ts` (로컬 `.cache/`, Vercel `/tmp` + `cache-seed/`)
- 지수 자동화: `.github/workflows/`, `scripts/economic_index/`, `kospi_capitulation_index.py`, `data/kr_flows/`

## 작업 규칙

- 답변·화면 문구는 한국어. 상승 빨강 `#e5484d`, 하락 파랑 `#2b6de0`.
- 한글은 어절 단위 줄바꿈(전역 `word-break: keep-all`).
- `index-data/`, `src/lib/boomBurstBounds.ts`, `public/data/capitulation_snapshot.json`은 macro-regime-agent도 읽는다 — 경로·형식을 바꾸지 않는다.
- 요청하지 않은 npm 의존성을 추가하지 않는다.
- 외부 API(네이버·DART·관세청·Yahoo) 대량 호출 로직은 과호출하지 않게 주의한다.
- 워크플로·자동화 스크립트를 수정하거나 수동 실행하기 전에는 사용자에게 먼저 알린다.

## 보안

- `.env*` 시크릿(`DART_API_KEY`, `DATA_GO_KR_KEY`, `FRED_API_KEY`, `ECOS_APPKEY` 등) 값을 출력하지 않는다. 존재 여부·길이만 확인한다.
- 키를 채팅으로 받지 않는다 — 사용자가 직접 파일/Vercel 설정에 넣는다.
