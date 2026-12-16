// 서버 전용: 네이버 금융에서 국내 종목 목록·일봉·업종을 받아 메모리에 캐시한다.
// /api/breadth, /api/sectors가 같은 종목 시세를 공유한다.

export const UNIVERSE: Record<string, { code: string; size: number; sosok: string }> = {
  kospi: { code: 'KOSPI', size: 200, sosok: '0' },
  kosdaq: { code: 'KOSDAQ', size: 150, sosok: '1' },
};
const UA = { 'User-Agent': 'Mozilla/5.0' };
export const TTL = 60 * 60 * 1000;

export type Stock = { code: string; name: string; cap: number; close: number; chg: number }; // cap: 억원, chg: 전일 대비 %
export type Universe = { stocks: Stock[]; hist: [string, number][][] };

const memo = new Map<string, { at: number; p: Promise<unknown> }>();
/** 같은 key는 TTL 동안 한 번만 계산 (진행 중인 요청도 공유). 실패하면 캐시하지 않는다 */
export function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.p as Promise<T>;
  const p = fn();
  memo.set(key, { at: Date.now(), p });
  p.catch(() => { if (memo.get(key)?.p === p) memo.delete(key); });
  return p;
}

const num = (s: string) => +String(s ?? '').replace(/,/g, '') || 0;

/** 시가총액 순 보통주 목록 (size개까지) */
export async function listStocks(market: string, size: number): Promise<Stock[]> {
  const out: Stock[] = [];
  for (let page = 1; out.length < size && page <= 30; page++) {
    const r = await fetch(`https://m.stock.naver.com/api/stocks/marketValue/${market}?page=${page}&pageSize=100`, { headers: UA, cache: 'no-store' });
    if (!r.ok) throw new Error(`list ${r.status}`);
    const j = await r.json();
    for (const s of j.stocks ?? []) {
      // ETF·ETN·우선주 제외
      if (s.stockEndType !== 'stock' || /우[A-C]?$|우\(전환\)$/.test(s.stockName)) continue;
      out.push({ code: s.itemCode, name: s.stockName, cap: num(s.marketValue), close: num(s.closePrice), chg: +s.fluctuationsRatio || 0 });
    }
    if (!j.stocks?.length) break;
  }
  return out.slice(0, size);
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

export async function history(code: string, days = 760): Promise<[string, number][]> {
  const end = new Date(Date.now() + 9 * 3600 * 1000);
  const start = new Date(end.getTime() - days * 86400000); // 200일선 + 1년치 표시를 위해 약 2년
  const r = await fetch(`https://fchart.stock.naver.com/siseJson.nhn?symbol=${code}&requestType=1&startTime=${ymd(start)}&endTime=${ymd(end)}&timeframe=day`, { headers: UA, cache: 'no-store' });
  if (!r.ok) return [];
  const rows: [string, number][] = [];
  // 응답은 작은따옴표가 섞인 JS 배열 형태라 정규식으로 행을 읽는다
  for (const m of (await r.text()).matchAll(/\["(\d{8})",\s*[\d.]+,\s*[\d.]+,\s*[\d.]+,\s*([\d.]+)/g)) {
    const c = +m[2];
    if (c > 0) rows.push([`${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6)}`, c]);
  }
  return rows;
}

/** 종목 현재가 (네이버, 실시간). 실패하면 null */
export async function liveQuote(code: string): Promise<{ close: number; chg: number; date: string } | null> {
  try {
    const r = await fetch(`https://m.stock.naver.com/api/stock/${code}/basic`, { headers: UA, cache: 'no-store', signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    const close = +String(j.closePrice ?? '').replace(/,/g, ''), chg = +j.fluctuationsRatio, date = String(j.localTradedAt ?? '').slice(0, 10);
    return close > 0 && isFinite(chg) && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { close, chg, date } : null;
  } catch { return null; }
}

/** 일봉 마지막 날을 현재가로 맞춘 사본 (같은 날이면 교체, 새 날이면 추가) */
export function withLive(h: [string, number][], q: { close: number; date: string } | null): [string, number][] {
  if (!q || !h.length) return h;
  const out = [...h], lastD = out.at(-1)![0];
  if (q.date === lastD) out[out.length - 1] = [lastD, q.close];
  else if (q.date > lastD) out.push([q.date, q.close]);
  return out;
}

export async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>, fallback: R): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let k = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (k < items.length) { const i = k++; try { out[i] = await fn(items[i]); } catch { out[i] = fallback; } }
  }));
  return out;
}

/** 시가총액 상위 보통주와 각 종목의 약 2년치 일봉 */
export function getUniverse(market: string): Promise<Universe> {
  return cached(`universe:${market}`, async () => {
    const u = UNIVERSE[market];
    const stocks = await listStocks(u.code, u.size);
    const hist = await pool(stocks, 12, (s) => history(s.code), [] as [string, number][]);
    if (!hist.some((h) => h.length)) throw new Error('no history');
    return { stocks, hist };
  });
}

/** 종목코드 → 업종명 (네이버 업종 분류, 79개) */
export function getIndustryMap(): Promise<Map<string, string>> {
  return cached('industries', async () => {
    const r = await fetch('https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100', { headers: UA, cache: 'no-store' });
    if (!r.ok) throw new Error(`industry ${r.status}`);
    const groups: { no: number; name: string; totalCount: number }[] = (await r.json()).groups ?? [];
    const map = new Map<string, string>();
    await pool(groups, 8, async (g) => {
      for (let page = 1; page <= Math.ceil(g.totalCount / 100); page++) {
        const res = await fetch(`https://m.stock.naver.com/api/stocks/industry/${g.no}?page=${page}&pageSize=100`, { headers: UA, cache: 'no-store' });
        if (!res.ok) return;
        for (const s of (await res.json()).stocks ?? []) map.set(s.itemCode, g.name);
      }
    }, undefined);
    if (!map.size) throw new Error('empty industries');
    return map;
  });
}

/** 공통 날짜축: 종목 절반 이상이 거래한 날짜 중 최근 n일 */
export function commonDates(hist: [string, number][][], n: number) {
  const cnt = new Map<string, number>();
  hist.forEach((h) => h.forEach(([d]) => cnt.set(d, (cnt.get(d) ?? 0) + 1)));
  const live = hist.filter((h) => h.length).length;
  return [...cnt].filter(([, c]) => c >= live / 2).map(([d]) => d).sort().slice(-n);
}
