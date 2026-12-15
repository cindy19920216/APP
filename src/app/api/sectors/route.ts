import { NextResponse } from 'next/server';
import { UNIVERSE, getUniverse, getIndustryMap, commonDates, cached } from '@/lib/krx';

// 섹터 흐름: 시가총액 상위 보통주를 네이버 업종으로 묶어 시가총액 가중 섹터 지수(기간 시작 = 100)를 만든다.
// 상장주식수는 현재 시가총액 ÷ 현재가로 추정하고 기간 중 변동은 무시한다.
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

const SHOW_DAYS = 250;
const LOOKBACK: Record<string, number> = { '1d': 1, '1w': 5, '1m': 21, '3m': 63, '1y': SHOW_DAYS - 1 };

async function compute(market: string) {
  const [{ stocks, hist }, ind] = await Promise.all([getUniverse(market), getIndustryMap()]);
  const dates = commonDates(hist, SHOW_DAYS);
  const n = dates.length;
  const pos = new Map(dates.map((d, i) => [d, i]));

  // 종목별 날짜축 종가 (없는 날은 null)
  const rows = stocks.map((s, si) => {
    const cl: (number | null)[] = new Array(n).fill(null);
    hist[si].forEach(([d, c]) => { const j = pos.get(d); if (j !== undefined) cl[j] = c; });
    const shares = s.close ? s.cap / s.close : 0; // 억원 / 원 → 단위 무관한 상대 주식수
    return { ...s, sector: ind.get(s.code) ?? '기타', cl, shares };
  }).filter((r) => r.shares > 0 && r.cl.some((v) => v != null));

  const index = (members: typeof rows) => {
    const out = [100];
    for (let t = 1; t < n; t++) {
      let num = 0, den = 0;
      for (const m of members) {
        const a = m.cl[t - 1], b = m.cl[t];
        if (a == null || b == null) continue;
        const w = m.shares * a; num += w * (b / a - 1); den += w;
      }
      out.push(+(out[t - 1] * (1 + (den ? num / den : 0))).toFixed(3));
    }
    return out;
  };
  const rets = (ix: number[]) => Object.fromEntries(Object.entries(LOOKBACK).map(([k, lb]) => [k, +((ix[n - 1] / ix[Math.max(0, n - 1 - lb)] - 1) * 100).toFixed(2)]));
  const capAt = (members: typeof rows, t: number) => members.reduce((a, m) => a + (m.cl[t] != null ? m.shares * (m.cl[t] as number) : 0), 0);

  const totalNow = rows.reduce((a, r) => a + r.cap, 0), totalStart = capAt(rows, 0);
  const groups = new Map<string, typeof rows>();
  rows.forEach((r) => groups.set(r.sector, [...(groups.get(r.sector) ?? []), r]));

  const sectors = [...groups].map(([name, members]) => {
    const ix = index(members);
    const capNow = members.reduce((a, m) => a + m.cap, 0);
    return {
      name, count: members.length,
      cap: +(capNow / 10000).toFixed(1), // 조원
      shareNow: +((capNow / totalNow) * 100).toFixed(2),
      shareStart: +((capAt(members, 0) / totalStart) * 100).toFixed(2),
      ret: rets(ix), series: ix,
      members: members.sort((a, b) => b.cap - a.cap).slice(0, 15).map((m) => {
        const L = m.cl.length - 1, prev = m.cl[L - 1], m1 = m.cl[Math.max(0, L - 21)];
        const last = m.cl[L];
        return {
          name: m.name, code: m.code, cap: +(m.cap / 10000).toFixed(1), weight: +((m.cap / capNow) * 100).toFixed(1),
          chg: last != null && prev ? +((last / prev - 1) * 100).toFixed(2) : null,
          ret1m: last != null && m1 ? +((last / m1 - 1) * 100).toFixed(2) : null,
        };
      }),
    };
  }).sort((a, b) => b.cap - a.cap);

  const all = index(rows);
  return { market, universe: rows.length, dates, total: { series: all, ret: rets(all) }, sectors, updatedAt: new Date().toISOString() };
}

export async function GET(req: Request) {
  const market = new URL(req.url).searchParams.get('market') ?? 'kospi';
  if (!UNIVERSE[market]) return NextResponse.json({ error: 'unknown market' }, { status: 400 });
  try {
    return NextResponse.json(await cached(`sectors:${market}`, () => compute(market)));
  } catch {
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
