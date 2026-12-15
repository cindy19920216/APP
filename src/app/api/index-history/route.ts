import { NextResponse } from 'next/server';

// 코스피/코스닥 일봉 전체 이력 (Yahoo Finance). range=max는 월봉으로 내려오므로 period1/period2로 일봉을 받는다.
const SYMBOLS: Record<string, string> = { kospi: '^KS11', kosdaq: '^KQ11' };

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
    // 장중이면 마지막 값을 현재가로 갱신
    const live = r?.meta?.regularMarketPrice;
    if (typeof live === 'number' && closes.length) closes[closes.length - 1] = +live.toFixed(2);
    if (dates.length < 250) throw new Error('too short');
    return NextResponse.json({ market, dates, closes, updatedAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
