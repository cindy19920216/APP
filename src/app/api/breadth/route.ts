import { NextResponse } from 'next/server';
import { UNIVERSE, getUniverse, commonDates, cached } from '@/lib/krx';

// 시장 체력(breadth): 시가총액 상위 보통주의 일봉(네이버 금융)으로 계산한다.
// 종목 수백 개를 받아야 해서 결과를 서버 메모리에 1시간 캐시한다.
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

const SHOW_DAYS = 250; // 화면에 보여줄 거래일 수 (약 1년)

async function compute(market: string) {
  const { stocks, hist } = await getUniverse(market);
  const dates = commonDates(hist, SHOW_DAYS);
  const pos = new Map(dates.map((d, i) => [d, i]));
  const n = dates.length;
  const z = () => new Array(n).fill(0);
  const a200 = z(), e200 = z(), a50 = z(), e50 = z(), adv = z(), dec = z(), unch = z(), hi = z(), lo = z(), hlN = z();
  const perStock: { name: string; code: string; chg: number; above200: boolean | null; fromHigh: number }[] = [];

  hist.forEach((h, si) => {
    if (h.length < 60) return;
    const cl = h.map(([, c]) => c);
    let s50 = 0, s200 = 0;
    for (let i = 0; i < h.length; i++) {
      s50 += cl[i]; s200 += cl[i];
      if (i >= 50) s50 -= cl[i - 50];
      if (i >= 200) s200 -= cl[i - 200];
      const j = pos.get(h[i][0]);
      if (j === undefined) continue;
      if (i >= 49) { e50[j]++; if (cl[i] > s50 / 50) a50[j]++; }
      if (i >= 199) { e200[j]++; if (cl[i] > s200 / 200) a200[j]++; }
      if (i >= 1) { const c = cl[i] - cl[i - 1]; if (c > 0) adv[j]++; else if (c < 0) dec[j]++; else unch[j]++; }
      if (i >= 245) { // 52주(약 245거래일) 신고가·신저가
        const win = cl.slice(i - 245, i);
        hlN[j]++;
        if (cl[i] > Math.max(...win)) hi[j]++;
        if (cl[i] < Math.min(...win)) lo[j]++;
      }
    }
    const L = cl.length - 1;
    const ma200 = L >= 199 ? cl.slice(L - 199).reduce((a, b) => a + b, 0) / 200 : null;
    const hi52 = Math.max(...cl.slice(Math.max(0, L - 245)));
    perStock.push({
      name: stocks[si].name, code: stocks[si].code,
      chg: L ? +((cl[L] / cl[L - 1] - 1) * 100).toFixed(2) : 0,
      above200: ma200 == null ? null : cl[L] > ma200,
      fromHigh: +((cl[L] / hi52 - 1) * 100).toFixed(1),
    });
  });

  const ratio = (a: number[], e: number[]) => a.map((v, i) => (e[i] ? +((v / e[i]) * 100).toFixed(1) : null));
  let acc = 0;
  const adl = adv.map((v, i) => (acc += v - dec[i]));
  return {
    market, universe: stocks.length, used: perStock.length, dates,
    above200: ratio(a200, e200), above50: ratio(a50, e50),
    adv, dec, unch, adl, highs: hi, lows: lo,
    stocks: perStock, updatedAt: new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  const market = new URL(req.url).searchParams.get('market') ?? 'kospi';
  if (!UNIVERSE[market]) return NextResponse.json({ error: 'unknown market' }, { status: 400 });
  try {
    const data = await cached(`breadth:${market}`, () => compute(market));
    if (!data.used) throw new Error('empty');
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
