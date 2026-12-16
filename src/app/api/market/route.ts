import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Yahoo Finance v8/chart. 전일 종가는 60분봉을 KST 날짜별로 묶어 재구성한다
// (일봉 close가 통째로 null인 날이 있어 일봉 비교는 등락률이 틀어짐 — 기존 Herencia 저장소에서 검증한 방식).
const YH = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const H = { 'User-Agent': 'Mozilla/5.0' };

async function getJson(url: string, revalidate: number) {
  const res = await fetch(url, { headers: H, next: { revalidate } });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json())?.chart?.result?.[0];
}

// 현재가·등락률은 네이버가 있으면 네이버(국내·미국 지수와 환율은 실시간, 원자재 선물은 거래소 규정상 10분 지연)를 쓴다.
// Yahoo는 국내 지수가 약 20분 늦고, 원/달러는 서울 외환시장 기준이 아니다. 3개월 추이선은 Yahoo 일봉.
const NV_IDX = (c: string) => `https://m.stock.naver.com/api/index/${c}/basic`;
const NV_WORLD = (c: string) => `https://api.stock.naver.com/index/${c}/basic`;
const NV_MI = (cat: string, c: string) => `https://m.stock.naver.com/front-api/marketIndex/productDetail?category=${cat}&reutersCode=${c}`;
async function naverNow(url: string): Promise<{ price: number; chg: number } | null> {
  try {
    const r = await fetch(url, { headers: H, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const raw = await r.json();
    const j = raw?.result ?? raw;
    const price = +String(j.closePrice).replace(/,/g, ''), chg = +j.fluctuationsRatio;
    return isFinite(price) && price > 0 && isFinite(chg) ? { price, chg } : null;
  } catch { return null; }
}

// 네이버 일별 종가 (오래된 순). 환율은 Yahoo 일봉이 하루치만 오는 통화(위안)가 있어 추이선을 이걸로 그린다
const NV_FX_HIST = (c: string) => `https://m.stock.naver.com/front-api/marketIndex/prices?category=exchange&reutersCode=${c}&page=1&pageSize=60`;
async function naverHist(url: string): Promise<number[]> {
  try {
    const r = await fetch(url, { headers: H, next: { revalidate: 600 }, signal: AbortSignal.timeout(5000) });
    const rows: { closePrice: string }[] = (await r.json())?.result ?? [];
    return rows.map((x) => +String(x.closePrice).replace(/,/g, '')).filter((v) => isFinite(v) && v > 0).reverse();
  } catch { return []; }
}

// 반환 값은 화면 단위 그대로 (엔화는 100엔당)
async function quote(d: Def) {
  const m = d.mult ?? 1;
  const [nv, q, hist] = await Promise.all([d.nv ? naverNow(d.nv) : null, yahooQuote(d.symbol), d.hist ? naverHist(d.hist) : []]);
  const series = hist.length >= 10 ? hist : (q?.series ?? []).map((v) => v * m);
  if (nv) {
    if (series.length) series[series.length - 1] = nv.price; // 추이선 끝을 현재가에 맞춘다
    return { price: nv.price, chg: nv.chg, series };
  }
  return q ? { price: q.price * m, chg: q.chg, series } : null;
}

async function yahooQuote(symbol: string) {
  try {
    const [hr, daily] = await Promise.all([
      getJson(`${YH}${encodeURIComponent(symbol)}?interval=60m&range=5d`, 30),
      getJson(`${YH}${encodeURIComponent(symbol)}?interval=1d&range=3mo`, 600),
    ]);
    const price = hr?.meta?.regularMarketPrice;
    if (typeof price !== 'number') return null;
    const ts: number[] = hr.timestamp ?? [];
    const cl: (number | null)[] = hr.indicators?.quote?.[0]?.close ?? [];
    const lastByDate = new Map<string, number>();
    ts.forEach((t, i) => { if (cl[i] != null) lastByDate.set(new Date((t + 9 * 3600) * 1000).toISOString().slice(0, 10), cl[i] as number); });
    const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
    const prior = [...lastByDate.keys()].filter((d) => d < today).sort();
    const prev = prior.length ? lastByDate.get(prior.at(-1)!)! : hr.meta?.chartPreviousClose;
    if (!prev) return null;
    const series = ((daily?.indicators?.quote?.[0]?.close ?? []) as (number | null)[]).filter((v): v is number => v != null);
    return { price, chg: ((price - prev) / prev) * 100, series };
  } catch { return null; }
}

const fmt = (v: number, prefix = '') =>
  prefix + (v >= 1000 ? v.toLocaleString('ko-KR', { maximumFractionDigits: v >= 10000 ? 0 : 1 }) : v.toFixed(v >= 100 ? 1 : 2));

type Def = { name: string; sub: string; symbol: string; nv?: string; hist?: string; mult?: number; prefix?: string };
const GROUPS: Record<string, Def[]> = {
  indices: [
    { name: 'KOSPI', sub: '코스피', symbol: '^KS11', nv: NV_IDX('KOSPI') }, { name: 'KOSDAQ', sub: '코스닥', symbol: '^KQ11', nv: NV_IDX('KOSDAQ') },
    { name: 'S&P 500', sub: '미국', symbol: '^GSPC', nv: NV_WORLD('.INX') }, { name: 'NASDAQ', sub: '미국', symbol: '^IXIC', nv: NV_WORLD('.IXIC') },
  ],
  fx: [
    { name: 'USD/KRW', sub: '달러', symbol: 'USDKRW=X', nv: NV_MI('exchange', 'FX_USDKRW'), hist: NV_FX_HIST('FX_USDKRW') },
    { name: 'JPY/KRW', sub: '엔(100)', symbol: 'JPYKRW=X', mult: 100, nv: NV_MI('exchange', 'FX_JPYKRW'), hist: NV_FX_HIST('FX_JPYKRW') },
    { name: 'CNY/KRW', sub: '위안', symbol: 'CNYKRW=X', nv: NV_MI('exchange', 'FX_CNYKRW'), hist: NV_FX_HIST('FX_CNYKRW') },
  ],
  commodities: [
    { name: 'Gold', sub: '금', symbol: 'GC=F', prefix: '$', nv: NV_MI('metals', 'GCcv1') },
    { name: 'WTI', sub: '원유', symbol: 'CL=F', prefix: '$', nv: NV_MI('energy', 'CLcv1') },
    { name: 'Silver', sub: '은', symbol: 'SI=F', prefix: '$', nv: NV_MI('metals', 'SIcv1') }, { name: 'Bitcoin', sub: '비트코인', symbol: 'BTC-USD', prefix: '$' },
  ],
};

export async function GET() {
  const out: Record<string, unknown[]> = {};
  let ok = 0;
  await Promise.all(Object.entries(GROUPS).map(async ([g, defs]) => {
    const rows = await Promise.all(defs.map(async (d) => {
      const q = await quote(d);
      if (!q) return null;
      ok++;
      return { name: d.name, sub: d.sub, value: fmt(q.price, d.prefix), chg: +q.chg.toFixed(2), series: q.series };
    }));
    out[g] = rows.filter(Boolean) as unknown[];
  }));
  if (!ok) return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  return NextResponse.json({ ...out, updatedAt: new Date().toISOString() });
}
