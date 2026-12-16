import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Yahoo Finance v8/chart. 전일 종가는 60분봉을 KST 날짜별로 묶어 재구성한다
// (일봉 close가 통째로 null인 날이 있어 일봉 비교는 등락률이 틀어짐 — 기존 Herencia 저장소에서 검증한 방식).
const YH = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const H = { 'User-Agent': 'Mozilla/5.0' };

async function getJson(url: string) {
  const res = await fetch(url, { headers: H, next: { revalidate: 60 } });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json())?.chart?.result?.[0];
}

// 코스피·코스닥 현재가는 네이버(실시간). Yahoo 국내 지수는 약 20분 늦다
const NAVER_IDX: Record<string, string> = { '^KS11': 'KOSPI', '^KQ11': 'KOSDAQ' };
async function naverNow(code: string): Promise<{ price: number; chg: number } | null> {
  try {
    const r = await fetch(`https://m.stock.naver.com/api/index/${code}/basic`, { headers: H, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    const price = +String(j.closePrice).replace(/,/g, ''), chg = +j.fluctuationsRatio;
    return isFinite(price) && price > 0 && isFinite(chg) ? { price, chg } : null;
  } catch { return null; }
}

async function quote(symbol: string) {
  const nv = NAVER_IDX[symbol] ? await naverNow(NAVER_IDX[symbol]) : null;
  const q = await yahooQuote(symbol);
  if (nv) return { price: nv.price, chg: nv.chg, series: q?.series ?? [] };
  return q;
}

async function yahooQuote(symbol: string) {
  try {
    const [hr, daily] = await Promise.all([
      getJson(`${YH}${encodeURIComponent(symbol)}?interval=60m&range=5d`),
      getJson(`${YH}${encodeURIComponent(symbol)}?interval=1d&range=3mo`),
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

type Def = { name: string; sub: string; symbol: string; mult?: number; prefix?: string };
const GROUPS: Record<string, Def[]> = {
  indices: [
    { name: 'KOSPI', sub: '코스피', symbol: '^KS11' }, { name: 'KOSDAQ', sub: '코스닥', symbol: '^KQ11' },
    { name: 'S&P 500', sub: '미국', symbol: '^GSPC' }, { name: 'NASDAQ', sub: '미국', symbol: '^IXIC' },
  ],
  fx: [
    { name: 'USD/KRW', sub: '달러', symbol: 'USDKRW=X' }, { name: 'JPY/KRW', sub: '엔(100)', symbol: 'JPYKRW=X', mult: 100 },
    { name: 'CNY/KRW', sub: '위안', symbol: 'CNYKRW=X' },
  ],
  commodities: [
    { name: 'Gold', sub: '금', symbol: 'GC=F', prefix: '$' }, { name: 'WTI', sub: '원유', symbol: 'CL=F', prefix: '$' },
    { name: 'Silver', sub: '은', symbol: 'SI=F', prefix: '$' }, { name: 'Bitcoin', sub: '비트코인', symbol: 'BTC-USD', prefix: '$' },
  ],
};

export async function GET() {
  const out: Record<string, unknown[]> = {};
  let ok = 0;
  for (const [g, defs] of Object.entries(GROUPS)) {
    const rows = await Promise.all(defs.map(async (d) => {
      const q = await quote(d.symbol);
      if (!q) return null;
      ok++;
      const m = d.mult ?? 1;
      return { name: d.name, sub: d.sub, value: fmt(q.price * m, d.prefix), chg: +q.chg.toFixed(2), series: q.series.map((v) => v * m) };
    }));
    out[g] = rows.filter(Boolean) as unknown[];
  }
  if (!ok) return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  return NextResponse.json({ ...out, updatedAt: new Date().toISOString() });
}
