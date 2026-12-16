// 서버 전용: 네이버 금융 테마(약 260개)와 소속 종목. 테마 수익률 = 소속 종목 수익률의 중간값 (±30% 넘는 하루 점프는 수정 안 된 가격이라 제외).
// 1주·1개월 수익률은 소속 종목(중복 없이 약 2,400개)의 최근 일봉으로 계산하며, 일봉은 하루 단위로 디스크에 저장한다.
import { promises as fs } from 'fs';
import path from 'path';
import { history, pool } from './krx';
import { cacheDir } from './cacheDir';

const UA = { 'User-Agent': 'Mozilla/5.0' };
const CACHE_DIR = cacheDir('themes');
const num = (s?: string) => +String(s ?? '').replace(/,/g, '') || 0;
const MIN_MEMBERS = 10; // 순위·주목 테마는 종목 10개 이상인 테마만

async function getJson(url: string) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers: UA, cache: 'no-store' });
    const t = await r.text();
    try { return JSON.parse(t); } catch { await new Promise((res) => setTimeout(res, 500)); }
  }
  throw new Error(`bad json ${url}`);
}

type Member = { code: string; name: string; cap: number; close: number; chg: number; market: string; date: string };

// 몇 분마다 새로 계산하되, 계산하는 동안에는 직전 결과를 바로 돌려준다 (다시 계산하는 데 10~30초 걸림)
const FRESH_MS = 5 * 60 * 1000;
type Result = Awaited<ReturnType<typeof build>>;
let last: { at: number; value: Result } | null = null;
let inflight: Promise<Result> | null = null;
function refresh() {
  inflight ??= build().then((value) => { last = { at: Date.now(), value }; return value; }).finally(() => { inflight = null; });
  return inflight;
}
/** 테마 목록. 처음엔 계산을 기다리고, 이후엔 5분 넘게 지났으면 백그라운드에서 갱신하며 직전 값을 준다 */
export async function getThemes(): Promise<Result> {
  if (!last) return refresh();
  if (Date.now() - last.at > FRESH_MS) refresh().catch((e) => console.error('[themes refresh]', e));
  return last.value;
}
/** 진행 중인 백그라운드 갱신 (라우트에서 after()로 응답 뒤까지 붙잡아 두는 용도) */
export const themesRefreshing = () => inflight;

async function build() {
  {
    let groups: { no: number; name: string; totalCount: number; changeRate: string; riseCount: number; fallCount: number }[] = [];
    for (let p = 1; p <= 5; p++) {
      const j = await getJson(`https://m.stock.naver.com/api/stocks/theme?page=${p}&pageSize=100`);
      groups = groups.concat(j.groups ?? []);
      if ((j.groups ?? []).length < 100) break;
    }
    if (!groups.length) throw new Error('no themes');
    const members = new Map<number, Member[]>();
    await pool(groups, 8, async (g) => {
      const list: Member[] = [];
      for (let p = 1; p <= Math.ceil(g.totalCount / 100); p++) {
        const j = await getJson(`https://m.stock.naver.com/api/stocks/theme/${g.no}?page=${p}&pageSize=100`);
        for (const s of j.stocks ?? []) {
          if (s.stockEndType !== 'stock') continue;
          list.push({ code: s.itemCode, name: s.stockName, cap: num(s.marketValue), close: num(s.closePrice), chg: +s.fluctuationsRatio || 0, market: s.sosok === '0' ? 'KOSPI' : 'KOSDAQ', date: String(s.localTradedAt ?? '').slice(0, 10) });
        }
      }
      members.set(g.no, list);
    }, undefined);

    // 소속 종목 최근 일봉 (오늘 날짜 파일에 모아 저장, 같은 날엔 재사용)
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const file = path.join(CACHE_DIR, `hist-${today}.json`);
    let store: Record<string, [string, number][]> = {};
    try { store = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* 없음 */ }
    const codes = [...new Set([...members.values()].flat().map((m) => m.code))];
    const need = codes.filter((c) => !store[c]);
    if (need.length) {
      const got = await pool(need, 16, (c) => history(c, 60), [] as [string, number][]);
      need.forEach((c, i) => { if (got[i].length) store[c] = got[i]; });
      await fs.mkdir(CACHE_DIR, { recursive: true });
      await fs.writeFile(file, JSON.stringify(store));
      // 지난 날짜 파일 정리
      for (const f of await fs.readdir(CACHE_DIR)) if (f.startsWith('hist-') && f !== `hist-${today}.json`) await fs.unlink(path.join(CACHE_DIR, f)).catch(() => {});
    }
    // 일봉(하루 한 번 저장)의 마지막 날을 테마 목록에서 방금 받은 현재가로 맞춘다 → 장중에도 몇 분 단위로 반영
    const liveOf = new Map<string, { date: string; close: number }>();
    for (const list of members.values()) for (const m of list) if (m.close > 0 && /^\d{4}-\d{2}-\d{2}$/.test(m.date)) liveOf.set(m.code, { date: m.date, close: m.close });
    const H = new Map<string, [string, number][]>();
    for (const [code, h0] of Object.entries(store)) {
      const lv = liveOf.get(code), h = [...h0];
      if (lv && h.length) {
        const lastD = h.at(-1)![0];
        if (lv.date === lastD) h[h.length - 1] = [lastD, lv.close];
        else if (lv.date > lastD) h.push([lv.date, lv.close]);
      }
      H.set(code, h);
    }

    // 하루 등락이 가격제한폭(±30%)을 넘으면 감자·병합 뒤 거래 재개처럼 수정되지 않은 가격 점프다 → 그 종목은 해당 기간 계산에서 뺀다
    const LIMIT = 0.305;
    const jump = (a: number, b: number) => Math.abs(b / a - 1) > LIMIT;
    const ret = (code: string, days: number) => {
      const h = H.get(code);
      if (!h || h.length <= days) return null;
      for (let i = h.length - days; i < h.length; i++) if (jump(h[i - 1][1], h[i][1])) return null;
      return (h.at(-1)![1] / h[h.length - 1 - days][1] - 1) * 100;
    };
    // 테마 수익률은 소속 종목의 중간값: 한두 종목이 급등해도 테마 전체가 오른 것처럼 보이지 않게
    const median = (a: number[]) => { if (!a.length) return null; const v = [...a].sort((x, y) => x - y), k = v.length >> 1; return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2; };
    const mid = (a: (number | null)[]) => { const m = median(a.filter((x): x is number => x != null && Number.isFinite(x))); return m == null ? null : +m.toFixed(2); };

    const themes = groups.map((g) => {
      const ms = (members.get(g.no) ?? []).map((m) => ({ ...m, w1: ret(m.code, 5), m1: ret(m.code, 21) }));
      // 테마 지수(최근 약 1개월, 시작=100): 소속 종목 일별 수익률의 중간값을 이어 붙인다
      const dates = [...new Set(ms.flatMap((m) => (H.get(m.code) ?? []).slice(-22).map(([d]) => d)))].sort().slice(-22);
      const series = [100];
      for (let t = 1; t < dates.length; t++) {
        const rs: number[] = [];
        for (const m of ms) {
          const h = new Map(H.get(m.code) ?? []);
          const a = h.get(dates[t - 1]), b = h.get(dates[t]);
          if (a && b && !jump(a, b)) rs.push(b / a - 1);
        }
        series.push(+(series.at(-1)! * (1 + (median(rs) ?? 0))).toFixed(3));
      }
      return {
        no: g.no, name: g.name, count: ms.length, rise: g.riseCount, fall: g.fallCount,
        d1: +g.changeRate, w1: mid(ms.map((m) => m.w1)), m1: mid(ms.map((m) => m.m1)),
        cap: ms.reduce((s, m) => s + m.cap, 0), // 억원
        dates, series,
        members: ms.sort((a, b) => b.cap - a.cap).map((m) => ({ ...m, w1: m.w1 == null ? null : +m.w1.toFixed(2), m1: m.m1 == null ? null : +m.m1.toFixed(2) })),
      };
    });
    const ranked = themes.filter((t) => t.count >= MIN_MEMBERS && t.w1 != null).sort((a, b) => b.w1! - a.w1!);
    return { themes, hot: ranked[0] ?? null, minMembers: MIN_MEMBERS, updatedAt: new Date().toISOString() };
  }
}
