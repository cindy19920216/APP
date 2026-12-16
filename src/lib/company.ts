// 서버 전용: 기업 탭 데이터. 종목 목록·시세(네이버), 분기 재무(DART 주요계정), 업종 동료.
import { promises as fs } from 'fs';
import path from 'path';
import { cached, getIndustryMap, history, listStocks, liveQuote, pool, withLive, type Stock } from './krx';
import { corpCodes, dartKey } from './dart';
import { MAPPING } from './estimates';
import { cacheDir } from './cacheDir';

const DART = 'https://opendart.fss.or.kr/api';
const CACHE_DIR = cacheDir('company');
const FIRST_YEAR = 2019;
const REPORTS = [{ q: 1, code: '11013', end: '03' }, { q: 2, code: '11012', end: '06' }, { q: 3, code: '11014', end: '09' }, { q: 4, code: '11011', end: '12' }];

export type Listed = Stock & { market: 'KOSPI' | 'KOSDAQ'; industry: string | null };

/** 코스피·코스닥 전체 보통주 (시총 순) + 업종 */
export function getAllStocks(): Promise<Listed[]> {
  return cached('company:all', async () => {
    const [kospi, kosdaq, ind] = await Promise.all([listStocks('KOSPI', 5000), listStocks('KOSDAQ', 5000), getIndustryMap().catch(() => new Map<string, string>())]);
    const all: Listed[] = [
      ...kospi.map((s) => ({ ...s, market: 'KOSPI' as const, industry: ind.get(s.code) ?? null })),
      ...kosdaq.map((s) => ({ ...s, market: 'KOSDAQ' as const, industry: ind.get(s.code) ?? null })),
    ];
    return all.sort((a, b) => b.cap - a.cap);
  });
}

// ── 분기 재무 ──
type RepVals = { fs: 'CFS' | 'OFS'; rev: number | null; op: number | null; ni: number | null; assets: number | null; liab: number | null; equity: number | null };
const amt = (s?: string) => { const t = String(s ?? '').replace(/,/g, '').trim(); if (!t || t === '-') return null; const v = +t; return Number.isFinite(v) ? v : null; };
const ACCT: Record<string, keyof Omit<RepVals, 'fs'>> = {
  매출액: 'rev', '수익(매출액)': 'rev', 영업수익: 'rev', 매출: 'rev',
  영업이익: 'op', '영업이익(손실)': 'op',
  당기순이익: 'ni', '당기순이익(손실)': 'ni', 분기순이익: 'ni', 반기순이익: 'ni',
  자산총계: 'assets', 부채총계: 'liab', 자본총계: 'equity',
};

async function fetchRep(key: string, corp: string, year: number, rep: typeof REPORTS[number]): Promise<RepVals | null> {
  const j = await (await fetch(`${DART}/fnlttMultiAcnt.json?crtfc_key=${key}&corp_code=${corp}&bsns_year=${year}&reprt_code=${rep.code}`, { cache: 'no-store' })).json();
  if (j.status === '013') return null;
  if (j.status !== '000') throw new Error(`DART ${j.status} ${j.message}`);
  const by: Record<string, RepVals> = {};
  for (const it of j.list ?? []) {
    const f = it.fs_div as 'CFS' | 'OFS';
    const k = ACCT[String(it.account_nm).replace(/\s/g, '')];
    if (!k) continue;
    const o = (by[f] ??= { fs: f, rev: null, op: null, ni: null, assets: null, liab: null, equity: null });
    if (o[k] != null) continue; // 같은 계정이 두 번 나오면 첫 번째
    if (it.sj_div === 'BS') o[k] = amt(it.thstrm_amount);
    else {
      if (String(it.thstrm_dt ?? '').split('~').pop()!.trim().slice(5, 7) !== rep.end) continue; // 12월 결산만
      // 1분기·사업보고서는 thstrm_amount가 누적, 반기·3분기는 thstrm_add_amount가 누적
      o[k] = rep.q === 1 || rep.q === 4 ? amt(it.thstrm_amount) : amt(it.thstrm_add_amount);
    }
  }
  return by.CFS ?? by.OFS ?? null; // 연결 우선
}

export type QRow = { q: string; fs: 'CFS' | 'OFS'; rev: number | null; op: number | null; ni: number | null; assets: number | null; liab: number | null; equity: number | null };

export function getFinancials(code: string): Promise<QRow[]> {
  return cached(`company:fin:${code}`, async () => {
    const key = dartKey();
    if (!key) throw new Error('no_key');
    const corp = (await corpCodes(key))[code];
    if (!corp) return [];
    const now = new Date(Date.now() + 9 * 3600000), cy = now.getUTCFullYear(), cm = now.getUTCMonth() + 1;
    const jobs: { y: number; rep: typeof REPORTS[number] }[] = [];
    for (let y = FIRST_YEAR; y <= cy; y++) for (const rep of REPORTS) if (!(y === cy && +rep.end >= cm)) jobs.push({ y, rep });
    await fs.mkdir(CACHE_DIR, { recursive: true });
    const reps = await pool(jobs, 4, async ({ y, rep }) => {
      const f = path.join(CACHE_DIR, `fin-v1-${code}-${y}-${rep.code}.json`);
      const settled = (cy - y) * 12 + (cm - +rep.end) > 12;
      try {
        const st = await fs.stat(f);
        if (settled || Date.now() - st.mtimeMs < 86400000) return JSON.parse(await fs.readFile(f, 'utf8')) as RepVals | null;
      } catch { /* 없음 */ }
      const v = await fetchRep(key, corp, y, rep);
      await fs.writeFile(f, JSON.stringify(v));
      return v;
    }, null as RepVals | null);

    // 손익은 누적 → 분기 (이번 누적 − 직전 누적). 연결/별도가 바뀌는 분기는 손익을 비운다
    const rows: QRow[] = [];
    jobs.forEach(({ y, rep }, i) => {
      const v = reps[i];
      if (!v) return;
      const p = rep.q === 1 ? null : reps[i - 1];
      const flow = (k: 'rev' | 'op' | 'ni') => {
        if (v[k] == null) return null;
        if (rep.q === 1) return v[k];
        if (!p || p.fs !== v.fs || p[k] == null) return null;
        return v[k]! - p[k]!;
      };
      rows.push({ q: `${y}.${rep.q}Q`, fs: v.fs, rev: flow('rev'), op: flow('op'), ni: flow('ni'), assets: v.assets, liab: v.liab, equity: v.equity });
    });
    return rows;
  });
}

/** 회사 한 곳: 기본 정보 + 약 5년 일봉 + 분기 재무 + 업종 동료 */
export async function getCompany(code: string) {
  const all = await getAllStocks();
  const me = all.find((s) => s.code === code);
  if (!me) return null;
  const [hist0, fin] = await Promise.all([
    cached(`company:hist:${code}`, () => history(code, 5 * 366 + 30)),
    getFinancials(code).catch(() => [] as QRow[]),
  ]);
  // 업종 동료: 같은 업종 시총 상위 + 1개월 수익률
  const sameInd = me.industry ? all.filter((s) => s.industry === me.industry) : [];
  const indCap = sameInd.reduce((s, x) => s + x.cap, 0);
  const top = sameInd.slice(0, 10);
  if (!top.some((s) => s.code === code)) top.push(me);
  // 현재가는 매번 네이버에서 새로 받는다 (종목 목록·일봉은 1시간 캐시라 장중엔 늦다)
  const [peerHist0, lives] = await Promise.all([
    pool(top, 6, (s) => cached(`company:hist1y:${s.code}`, () => history(s.code, 400)), [] as [string, number][]),
    pool(top, 6, (s) => liveQuote(s.code), null),
  ]);
  const peerHist = peerHist0.map((h, i) => withLive(h, lives[i]));
  const myLive = lives[top.findIndex((s) => s.code === code)] ?? null;
  const hist = withLive(hist0, myLive);
  const close = myLive?.close ?? me.close, chg = myLive?.chg ?? me.chg;
  const cap = me.close ? Math.round((me.cap * close) / me.close) : me.cap;
  const retOver = (h: [string, number][], days: number) => {
    if (h.length < 2) return null;
    const last = h.at(-1)!, cut = new Date(new Date(last[0]).getTime() - days * 86400000).toISOString().slice(0, 10);
    const base = [...h].reverse().find(([d]) => d <= cut);
    return base ? (last[1] / base[1] - 1) * 100 : null;
  };
  const ytd = (h: [string, number][]) => {
    const last = h.at(-1); if (!last) return null;
    const base = [...h].reverse().find(([d]) => d < `${last[0].slice(0, 4)}-01-01`);
    return base ? (last[1] / base[1] - 1) * 100 : null;
  };
  const peers = top.map((s, i) => ({
    code: s.code, name: s.name, cap: s.cap, chg: lives[i]?.chg ?? s.chg,
    w1: retOver(peerHist[i], 7), m1: retOver(peerHist[i], 30), ytd: ytd(peerHist[i]), y1: retOver(peerHist[i], 365),
  }));
  return {
    code, name: me.name, market: me.market, industry: me.industry, close, chg, cap,
    shares: me.close ? (me.cap * 1e8) / me.close : null, // 현재 상장주식수 (시총 ÷ 종가)
    rank: me.industry ? sameInd.findIndex((s) => s.code === code) + 1 : null, indCount: sameInd.length, indCap,
    dates: hist.map(([d]) => d), closes: hist.map(([, c]) => c),
    fin, peers,
    exportLink: MAPPING.find((m) => m.code === code) ?? null, // 수출 분기 추정 대상이면 연결 품목
  };
}
