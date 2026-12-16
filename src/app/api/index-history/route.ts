import { NextResponse } from 'next/server';

// 코스피/코스닥 일봉 전체 이력 (Yahoo Finance). range=max는 월봉으로 내려오므로 period1/period2로 일봉을 받는다.
const SYMBOLS: Record<string, string> = { kospi: '^KS11', kosdaq: '^KQ11' };
const NAVER: Record<string, string> = { kospi: 'KOSPI', kosdaq: 'KOSDAQ' };

// 최근 60거래일은 네이버 일별 시세로 덮어쓴다. Yahoo는 국내 지수가 약 20분 늦고 가끔 하루가 통째로 빠져(전일 대비 등락이 틀어짐),
// 네이버는 장중 현재가가 실시간이다. 실패하면 Yahoo 값만 쓴다.
async function naverRecent(code: string): Promise<[string, number][]> {
  try {
    const r = await fetch(`https://m.stock.naver.com/api/index/${code}/price?pageSize=60&page=1`, { headers: { 'User-Agent': 'Mozilla/5.0' }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!r.ok) return [];
    const rows: { localTradedAt: string; closePrice: string }[] = await r.json();
    return rows.map((x) => [x.localTradedAt, +String(x.closePrice).replace(/,/g, '')] as [string, number])
      .filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && isFinite(v) && v > 0).reverse();
  } catch { return []; }
}

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const market = new URL(req.url).searchParams.get('market') ?? 'kospi';
  const symbol = SYMBOLS[market];
  if (!symbol) return NextResponse.json({ error: 'unknown market' }, { status: 400 });
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=0&period2=${Math.floor(Date.now() / 1000) + 86400}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, next: { revalidate: 1800 } });
    if (!res.ok) throw new Error(String(res.status));
    const r = (await res.json())?.chart?.result?.[0];
    const ts: number[] = r?.timestamp ?? [];
    const cl: (number | null)[] = r?.indicators?.quote?.[0]?.close ?? [];
    const dates: string[] = [], closes: number[] = [];
    ts.forEach((t, i) => {
      const c = cl[i];
      if (c == null || !isFinite(c)) return;
      const d = new Date((t + 9 * 3600) * 1000).toISOString().slice(0, 10); // KST 날짜
      if (dates.at(-1) === d) { closes[closes.length - 1] = c; return; }
      dates.push(d); closes.push(+c.toFixed(2));
    });
    const recent = await naverRecent(NAVER[market]);
    if (recent.length) {
      // 네이버 첫 날짜부터 뒤는 네이버 값으로 교체 (빠진 날 채움, 오늘은 실시간 현재가)
      const cut = dates.findIndex((d) => d >= recent[0][0]);
      if (cut >= 0) { dates.length = cut; closes.length = cut; }
      for (const [d, v] of recent) { dates.push(d); closes.push(v); }
    } else {
      // 네이버 실패 시: 장중이면 마지막 값을 Yahoo 현재가로 갱신
      const live = r?.meta?.regularMarketPrice;
      if (typeof live === 'number' && closes.length) closes[closes.length - 1] = +live.toFixed(2);
    }
    if (dates.length < 250) throw new Error('too short');
    return NextResponse.json({ market, dates, closes, updatedAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
