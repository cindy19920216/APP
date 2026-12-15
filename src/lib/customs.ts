// 서버 전용: 공공데이터포털(data.go.kr) 관세청 수출입 API. 인증키는 .env.local 의 DATA_GO_KR_KEY.
// - 10일 단위 잠정치: 수출 주요국가별 10일 단위 잠정치 통계 (2018~, 천 달러)
// - 월별 확정치: 국가별 수출입실적(GW) — 국가를 지정하지 않으면 전 국가가 나와 합치면 총수출입 (달러)
// - 품목별: 품목별 수출입실적(GW) — HS 앞자리로 조회하면 하위 10단위 품목이 모두 나온다 (달러)
// 두 확정치 API는 한 번에 1년까지만 조회돼 연도별로 나눠 받고, 지난 해 것은 디스크에 저장해 재사용한다.
import { promises as fs } from 'fs';
import path from 'path';
import { cached, pool } from './krx';
import { cacheDir } from './cacheDir';

const API = 'https://apis.data.go.kr/1220000';
const CACHE_DIR = cacheDir('customs');
export const FIRST_YEAR = 2018;

export const customsKey = () => process.env.DATA_GO_KR_KEY?.trim() || null;
const num = (s?: string) => { const v = +String(s ?? '').replace(/[,\s]/g, ''); return Number.isFinite(v) ? v : 0; };

type Item = Record<string, string>;
const items = (xml: string): Item[] =>
  [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map((x) => [x[1], x[2].trim()])));

async function call(op: string, params: Record<string, string>): Promise<Item[]> {
  const key = customsKey();
  if (!key) throw new Error('no_key');
  const qs = new URLSearchParams({ ...params, numOfRows: '9999', pageNo: '1' }).toString();
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${API}/${op}?serviceKey=${encodeURIComponent(key)}&${qs}`, { cache: 'no-store' });
    const t = await r.text();
    const code = t.match(/<resultCode>(\d+)<\/resultCode>/)?.[1];
    if (code === '00') return items(t);
    if (code === '03') return []; // 데이터 없음
    if (attempt < 2 && (!r.ok || !code)) { await new Promise((res) => setTimeout(res, 1500)); continue; }
    throw new Error(`customs ${op}: ${t.match(/<(?:resultMsg|errMsg|returnAuthMsg)>([^<]*)/)?.[1] ?? r.status}`);
  }
}

// ── 디스크 캐시 ──
async function disk<T>(name: string, maxAgeMs: number, fn: () => Promise<T>): Promise<T> {
  const f = path.join(CACHE_DIR, name);
  try {
    const st = await fs.stat(f);
    if (Date.now() - st.mtimeMs <= maxAgeMs) return JSON.parse(await fs.readFile(f, 'utf8'));
  } catch { /* 없음 */ }
  const data = await fn();
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(f, JSON.stringify(data));
  return data;
}
const kstNow = () => new Date(Date.now() + 9 * 3600000);
const thisYear = () => kstNow().getUTCFullYear();
// 확정치는 매월 15일경 전월까지 정정되므로, 작년 자료는 올해 2월 말까지만 갱신하고 그 뒤로는 고정
const yearTtl = (y: number) => {
  const now = kstNow(), cy = now.getUTCFullYear();
  if (y < cy - 1 || (y === cy - 1 && now.getUTCMonth() >= 2)) return Infinity;
  return 12 * 3600000;
};
const yearRange = (y: number) => {
  const now = kstNow(), cy = now.getUTCFullYear(), cm = now.getUTCMonth() + 1;
  return { strtYymm: `${y}01`, endYymm: y === cy ? `${y}${String(Math.max(1, cm)).padStart(2, '0')}` : `${y}12` };
};

// ── 10일 단위 잠정치 ──
export const TEN_DAY_COUNTRIES = ['중국', '미국', '유럽연합', '베트남', '홍콩', '일본', '대만', '인도', '싱가포르', '말레이시아'];
export type TenDay = { ym: string; period: string; step: 1 | 2 | 3; total: number; countries: Record<string, number> }; // 억 달러

export function getTenDay(): Promise<TenDay[]> {
  return cached('customs:tenday', () => disk('tenday.json', 3 * 3600000, async () => {
    const rows = await call('cntyMmUtPrviExpAcrs/getCntyMmUtPrviExpAcrs', { strtYymm: `${FIRST_YEAR}01`, endYymm: `${thisYear()}12` });
    return rows.map((r) => {
      const end = +String(r.priodDt).split('~')[1];
      return {
        ym: r.priodMon, period: r.priodDt, step: (end <= 10 ? 1 : end <= 20 ? 2 : 3) as 1 | 2 | 3,
        total: +(num(r.itemUsdAmt00) / 1e5).toFixed(2), // 천 달러 → 억 달러
        countries: Object.fromEntries(TEN_DAY_COUNTRIES.map((c, i) => [c, +(num(r[`itemUsdAmt${String(i + 1).padStart(2, '0')}`]) / 1e5).toFixed(2)])),
      };
    }).sort((a, b) => (a.ym + a.step).localeCompare(b.ym + b.step));
  }));
}

// ── 월별 확정치: 국가별 → 총수출입 + 국가별 수출 ──
export type MonthNation = { ym: string; exp: number; imp: number; byCountry: Record<string, number> }; // 억 달러

export function getMonthly(): Promise<MonthNation[]> {
  return cached('customs:monthly', async () => {
    const years = Array.from({ length: thisYear() - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
    const perYear = await pool(years, 3, (y) => disk(`nation-${y}.json`, yearTtl(y), async () => {
      const rows = await call('nationtrade/getNationtradeList', yearRange(y));
      const m: Record<string, MonthNation> = {};
      for (const r of rows) {
        const ym = String(r.year).replace('.', '-'); // "2026.10" → "2026-10"
        if (!/^\d{4}-\d{2}$/.test(ym)) continue; // 합계 행 등 제외
        const o = (m[ym] ??= { ym, exp: 0, imp: 0, byCountry: {} });
        const e = num(r.expDlr) / 1e8, im = num(r.impDlr) / 1e8;
        o.exp += e; o.imp += im;
        const name = r.statCdCntnKor1 || r.statCd;
        o.byCountry[name] = +((o.byCountry[name] ?? 0) + e).toFixed(3);
      }
      return Object.values(m).map((o) => ({ ...o, exp: +o.exp.toFixed(2), imp: +o.imp.toFixed(2) }));
    }), [] as MonthNation[]);
    return perYear.flat().sort((a, b) => a.ym.localeCompare(b.ym));
  });
}

// ── 품목별: 산업 = HS 코드 앞자리 묶음 ──
export const INDUSTRIES: { key: string; name: string; hs: string[] }[] = [
  { key: 'semi', name: '반도체', hs: ['8541', '8542'] },
  { key: 'auto', name: '자동차', hs: ['8703'] },
  { key: 'parts', name: '자동차부품', hs: ['8708'] },
  { key: 'oil', name: '석유제품', hs: ['2710'] },
  { key: 'ship', name: '선박', hs: ['8901', '8902', '8903', '8904', '8905', '8906'] },
  { key: 'petchem', name: '석유화학(플라스틱)', hs: ['39'] },
  { key: 'steel', name: '철강', hs: ['72'] },
  { key: 'battery', name: '이차전지', hs: ['8507'] },
  { key: 'phone', name: '무선통신기기', hs: ['8517'] },
  { key: 'computer', name: '컴퓨터·SSD', hs: ['8471', '852351'] },
  { key: 'display', name: '디스플레이', hs: ['8524', '9013'] },
  { key: 'semiequip', name: '반도체 장비', hs: ['8486'] },
  { key: 'construct', name: '건설기계', hs: ['8429', '8430'] },
  { key: 'pharma', name: '바이오·의약품', hs: ['3002', '3004'] },
  { key: 'cosmetic', name: '화장품', hs: ['3304'] },
  { key: 'defense', name: '방산(무기·탄약)', hs: ['93'] },
];
export type IndustryMonthly = { key: string; name: string; hs: string[]; monthly: { ym: string; exp: number }[] }; // 억 달러

export async function hsYear(prefix: string, y: number): Promise<Record<string, number>> {
  return disk(`hs-${prefix}-${y}.json`, yearTtl(y), async () => {
    const rows = await call('Itemtrade/getItemtradeList', { ...yearRange(y), hsSgn: prefix });
    const m: Record<string, number> = {};
    for (const r of rows) {
      const ym = String(r.year).replace('.', '-');
      if (!/^\d{4}-\d{2}$/.test(ym) || !String(r.hsCode ?? '').startsWith(prefix)) continue;
      m[ym] = (m[ym] ?? 0) + num(r.expDlr) / 1e8;
    }
    return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, +v.toFixed(3)]));
  });
}

/** 산업 하나만 (총수출입 화면의 반도체 차트용) */
export function getIndustry(key: string): Promise<IndustryMonthly> {
  const ind = INDUSTRIES.find((x) => x.key === key)!;
  return cached(`customs:industry:${key}`, async () => {
    const years = Array.from({ length: thisYear() - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
    const m: Record<string, number> = {};
    const parts = await pool(ind.hs.flatMap((h) => years.map((y) => ({ h, y }))), 4, ({ h, y }) => hsYear(h, y), {} as Record<string, number>);
    for (const part of parts) for (const [ym, v] of Object.entries(part)) m[ym] = (m[ym] ?? 0) + v;
    return { ...ind, monthly: Object.entries(m).sort(([a], [b]) => a.localeCompare(b)).map(([ym, exp]) => ({ ym, exp: +exp.toFixed(2) })) };
  });
}

export function getIndustries(): Promise<IndustryMonthly[]> {
  return cached('customs:industries:v2', async () => {
    const years = Array.from({ length: thisYear() - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
    const jobs = INDUSTRIES.flatMap((ind) => ind.hs.flatMap((h) => years.map((y) => ({ h, y }))));
    const res = await pool(jobs, 4, ({ h, y }) => hsYear(h, y), {} as Record<string, number>);
    const byJob = new Map(jobs.map((j, i) => [`${j.h}:${j.y}`, res[i]]));
    return INDUSTRIES.map((ind) => {
      const m: Record<string, number> = {};
      for (const h of ind.hs) for (const y of years) for (const [ym, v] of Object.entries(byJob.get(`${h}:${y}`) ?? {})) m[ym] = (m[ym] ?? 0) + v;
      return { ...ind, monthly: Object.entries(m).sort(([a], [b]) => a.localeCompare(b)).map(([ym, exp]) => ({ ym, exp: +exp.toFixed(2) })) };
    });
  });
}
