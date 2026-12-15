// 서버 전용: DART 오픈API(opendart.fss.or.kr)로 상장사 분기 별도 영업이익 합계를 만든다.
// 인증키는 .env.local 의 DART_API_KEY 에서 읽는다 (코드·저장소에 넣지 않는다).
import { promises as fs } from 'fs';
import path from 'path';
import zlib from 'zlib';
import { cached, getIndustryMap, listStocks, pool, UNIVERSE } from './krx';
import { cacheDir } from './cacheDir';

const API = 'https://opendart.fss.or.kr/api';
const CACHE_DIR = cacheDir('dart');
const FIRST_YEAR = 2015; // 주요계정 API 제공 시작 연도
// 보고서 코드: 1분기, 반기, 3분기, 사업보고서 / 각 보고서 기간의 마지막 달
const REPORTS = [
  { q: 1, code: '11013', end: '03' },
  { q: 2, code: '11012', end: '06' },
  { q: 3, code: '11014', end: '09' },
  { q: 4, code: '11011', end: '12' },
];
const BIG2 = new Set(['005930', '000660']); // 삼성전자, SK하이닉스
// 영업이익 합계에서 빼는 금융업 (네이버 업종). 금융사는 DART 주요계정에 2023년 3분기부터만 나와 합계에 계단이 생기고,
// 이자·배당 수익 구조라 제조업 영업이익과 같이 더하기 어렵다
const FINANCE = new Set(['은행', '증권', '생명보험', '손해보험', '카드', '기타금융', '창업투자']);

export const dartKey = () => process.env.DART_API_KEY?.trim() || null;
const num = (s?: string) => { const v = +String(s ?? '').replace(/,/g, ''); return Number.isFinite(v) && String(s ?? '').trim() !== '' && s !== '-' ? v : null; };

// ── 디스크 캐시 (지난 분기는 바뀌지 않으므로 오래 보관) ──
async function readCache<T>(name: string, maxAgeMs: number): Promise<T | null> {
  try {
    const f = path.join(CACHE_DIR, name);
    const st = await fs.stat(f);
    if (Date.now() - st.mtimeMs > maxAgeMs) return null;
    return JSON.parse(await fs.readFile(f, 'utf8'));
  } catch { return null; }
}
async function writeCache(name: string, data: unknown) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(path.join(CACHE_DIR, name), JSON.stringify(data));
}

// ── 기업코드: corpCode.xml (zip 안의 XML 하나) → 종목코드 ↔ 기업코드 ──
function unzipFirst(buf: Buffer): Buffer {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('bad zip');
  const cd = buf.readUInt32LE(eocd + 16);
  const method = buf.readUInt16LE(cd + 10), size = buf.readUInt32LE(cd + 20), local = buf.readUInt32LE(cd + 42);
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const data = buf.subarray(start, start + size);
  return method === 8 ? zlib.inflateRawSync(data) : data;
}

export async function corpCodes(key: string): Promise<Record<string, string>> {
  const hit = await readCache<Record<string, string>>('corpcodes.json', 7 * 86400000);
  if (hit) return hit;
  // 회사코드 zip은 크고 해외 서버에서 느리다 — 받기가 실패하거나 30초를 넘기면 예전 파일을 그대로 쓴다
  let buf: Buffer;
  try {
    const r = await fetch(`${API}/corpCode.xml?crtfc_key=${key}`, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    buf = Buffer.from(await r.arrayBuffer());
  } catch (e) {
    const stale = await readCache<Record<string, string>>('corpcodes.json', Infinity);
    if (stale) return stale;
    throw e;
  }
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error(`corpCode: ${buf.toString('utf8').slice(0, 200)}`); // 키 오류면 zip 대신 메시지
  const xml = unzipFirst(buf).toString('utf8');
  const map: Record<string, string> = {};
  for (const m of xml.matchAll(/<corp_code>(\d+)<\/corp_code>[\s\S]*?<stock_code>\s*(\d{6})?\s*<\/stock_code>/g)) if (m[2]) map[m[2]] = m[1];
  if (!Object.keys(map).length) throw new Error('corpCode empty');
  await writeCache('corpcodes.json', map);
  return map;
}

// ── 보고서 하나(연도·분기)의 회사별 누적 영업이익·자본총계 ──
type Cum = Record<string, number>; // 종목코드 → 금액(원)
// op: 해당 보고서 기간 누적 별도 영업이익 / eq: 기간 말 자본총계 (연결이 있으면 연결, 없으면 별도)
type Rep = { op: Cum; eq: Cum };

async function fetchReport(key: string, corps: [string, string][], year: number, rep: typeof REPORTS[number]): Promise<Rep> {
  const out: Cum = {}, eqC: Cum = {}, eqO: Cum = {};
  const chunks: [string, string][][] = [];
  for (let i = 0; i < corps.length; i += 100) chunks.push(corps.slice(i, i + 100));
  await pool(chunks, 3, async (chunk) => {
    const url = `${API}/fnlttMultiAcnt.json?crtfc_key=${key}&corp_code=${chunk.map(([, c]) => c).join(',')}&bsns_year=${year}&reprt_code=${rep.code}`;
    const j = await (await fetch(url, { cache: 'no-store' })).json();
    if (j.status === '013') return; // 데이터 없음
    if (j.status !== '000') throw new Error(`DART ${j.status} ${j.message}`);
    for (const it of j.list ?? []) {
      const acct = String(it.account_nm).replace(/\s/g, '');
      if (it.sj_div === 'BS' && acct === '자본총계') {
        const end = String(it.thstrm_dt ?? '').slice(5, 7); // "YYYY.MM.DD 현재"
        const v = num(it.thstrm_amount);
        if (end === rep.end && v != null) (it.fs_div === 'CFS' ? eqC : eqO)[it.stock_code] = v;
        continue;
      }
      if (it.fs_div !== 'OFS' || it.sj_div !== 'IS' || !/^영업이익(\(손실\))?$/.test(String(it.account_nm).replace(/\s/g, ''))) continue;
      // 12월 결산이 아닌 회사는 기간 끝 달이 달라 제외된다
      const to = String(it.thstrm_dt ?? '').split('~').pop()!.trim();
      if (to.slice(5, 7) !== rep.end) continue;
      // 반기·3분기 보고서는 thstrm_dt가 누적 기간으로 표시돼도 thstrm_amount는 그 분기 3개월치이고,
      // 누적은 thstrm_add_amount에 있다 (삼성전자 2022년 공시로 확인). 1분기·사업보고서는 thstrm_amount가 누적.
      const cum = rep.q === 1 || rep.q === 4 ? num(it.thstrm_amount) : num(it.thstrm_add_amount);
      if (cum != null) out[it.stock_code] = cum;
    }
  }, undefined);
  return { op: out, eq: { ...eqO, ...eqC } };
}

const currentYm = () => { const d = new Date(Date.now() + 9 * 3600000); return [d.getUTCFullYear(), d.getUTCMonth() + 1]; };

function report(key: string, corps: [string, string][], market: string, year: number, rep: typeof REPORTS[number]): Promise<Rep> {
  const name = `v3-${market}-${year}-${rep.code}.json`; // v3: 자본총계 추가
  // 영업이익·PBR 계산이 동시에 요청해도 한 번만 받도록 메모리에서도 공유
  return cached(`report:${name}`, async () => {
    const [cy, cm] = currentYm();
    // 기간이 끝난 지 1년이 넘은 보고서는 확정으로 보고 계속 재사용, 최근 것은 하루마다 갱신
    const settled = (cy - year) * 12 + (cm - +rep.end) > 12;
    const hit = await readCache<Rep>(name, settled ? Infinity : 86400000);
    if (hit) return hit;
    const data = await fetchReport(key, corps, year, rep);
    await writeCache(name, data);
    return data;
  });
}

/** 대상 회사: 현재 상장된 보통주 중 DART 기업코드가 있는 회사 */
async function setup(market: string) {
  const key = dartKey();
  if (!key) throw new Error('no_key');
  const codes = await corpCodes(key);
  const listed = await listStocks(UNIVERSE[market].code, 5000);
  const corps = [...new Map(listed.filter((s) => codes[s.code]).map((s) => [s.code, codes[s.code]])).entries()] as [string, string][];
  return { key, listed, corps };
}

/** 이미 끝난 분기들을 순서대로 (연도, 보고서) */
function* pastQuarters() {
  const [cy, cm] = currentYm();
  for (let y = FIRST_YEAR; y <= cy; y++) for (const rep of REPORTS) { if (y === cy && +rep.end >= cm) return; yield { y, rep }; }
}

export type ProfitRow = { q: string; year: number; quarter: number; total: number; exBig2: number; count: number };
export type Profit = { rows: ProfitRow[]; finExcluded: number };

/** 분기 별도 영업이익 합계(조원). 현재 상장된 보통주 중 금융업 제외 */
export function getQuarterlyProfit(market: string): Promise<Profit> {
  return cached(`dart:v5:${market}`, async () => {
    const { key, corps } = await setup(market);
    const ind = await getIndustryMap();
    const fin = new Set(corps.map(([code]) => code).filter((code) => FINANCE.has(ind.get(code) ?? '')));
    const quarters: { y: number; q: number; vals: Record<string, number> }[] = [];
    let prev: Cum | null = null;
    for (const { y, rep } of pastQuarters()) {
      const cum = (await report(key, corps, market, y, rep)).op;
      // 분기 값 = 이번 누적 − 직전 누적 (1분기는 그대로)
      const vals: Record<string, number> = {};
      for (const [code, v] of Object.entries(cum)) {
        const p = rep.q === 1 ? 0 : prev?.[code];
        if (p != null) vals[code] = v - p;
      }
      prev = cum;
      quarters.push({ y, q: rep.q, vals });
    }
    // 회사별 평소 분기 값(절댓값 중앙값)의 100배가 넘고 1조원 이상인 값은 공시 단위 오류로 보고 뺀다
    // (예: 2017년 반기 보고서를 원 단위를 잘못 적어 한 분기 +2경, 다음 분기 −2경이 된 사례)
    const byCo: Record<string, number[]> = {};
    quarters.forEach(({ vals }) => Object.entries(vals).forEach(([c, v]) => (byCo[c] ??= []).push(Math.abs(v))));
    const med: Record<string, number> = {};
    for (const [c, a] of Object.entries(byCo)) { const s = a.sort((x, y) => x - y); med[c] = s[Math.floor(s.length / 2)]; }
    const rows: ProfitRow[] = [];
    for (const { y, q, vals } of quarters) {
      let total = 0, exBig2 = 0, count = 0;
      for (const [code, v] of Object.entries(vals)) {
        if (fin.has(code)) continue;
        if (Math.abs(v) >= 1e12 && Math.abs(v) > med[code] * 100) continue;
        total += v; count++;
        if (!BIG2.has(code)) exBig2 += v;
      }
      if (count) rows.push({ q: `${String(y).slice(2)}.${q}Q`, year: y, quarter: q, total: +(total / 1e12).toFixed(2), exBig2: +(exBig2 / 1e12).toFixed(2), count });
    }
    // 공시가 아직 덜 된 최근 분기(회사 수가 직전 분기의 80% 미만)는 빼서 합계가 왜곡되지 않게 한다
    while (rows.length > 1 && rows.at(-1)!.count < rows.at(-2)!.count * 0.8) rows.pop();
    return { rows, finExcluded: fin.size };
  });
}

export type EquityRow = { q: string; end: string; equity: number; cap: number; count: number };

/**
 * 지수 PBR 계산 재료 (조원). 분기마다 "그 분기와 최근 분기 둘 다 자본총계가 있는 회사"만 골라
 * equity = 그 분기 말 자본총계 합, cap = 같은 회사들의 현재 시가총액 합을 낸다.
 * 화면은 cap을 지수 등락으로 그 날짜로 환산해 PBR = cap × (그날 지수 ÷ 현재 지수) ÷ equity 로 추정한다.
 * 금융사처럼 DART 주요계정에 늦게(2023년 3분기부터) 나오는 회사가 있어도 분자·분모가 같은 회사라 왜곡되지 않는다.
 * 자본잠식(자본총계 ≤ 0) 회사는 뺀다.
 */
export function getEquity(market: string) {
  return cached(`equity:v3:${market}`, async () => {
    const { key, listed, corps } = await setup(market);
    const capOf = new Map(listed.map((s) => [s.code, s.cap / 1e4])); // 억원 → 조원
    const qs: { y: number; rep: typeof REPORTS[number]; eq: Cum }[] = [];
    for (const { y, rep } of pastQuarters()) qs.push({ y, rep, eq: (await report(key, corps, market, y, rep)).eq });
    // 공시가 덜 된 최근 분기(회사 수가 직전 분기의 80% 미만)는 뺀다
    const n = (eq: Cum) => Object.values(eq).filter((v) => v > 0).length;
    while (qs.length > 1 && n(qs.at(-1)!.eq) < n(qs.at(-2)!.eq) * 0.8) qs.pop();
    const latest = qs.at(-1)?.eq;
    if (!latest) throw new Error('no equity');
    // 회사별 평소 자본총계(중앙값)의 100배를 넘는 값은 공시 단위 오류로 보고 뺀다 (영업이익과 같은 기준)
    const byCo: Record<string, number[]> = {};
    qs.forEach(({ eq }) => Object.entries(eq).forEach(([c, v]) => { if (v > 0) (byCo[c] ??= []).push(v); }));
    const med: Record<string, number> = {};
    for (const [c, a] of Object.entries(byCo)) { a.sort((x, y) => x - y); med[c] = a[Math.floor(a.length / 2)]; }
    const rows: EquityRow[] = [];
    for (const { y, rep, eq } of qs) {
      let equity = 0, cap = 0, count = 0;
      for (const [code, v] of Object.entries(eq)) {
        if (v <= 0 || v > med[code] * 100 || !((latest[code] ?? 0) > 0) || !capOf.has(code)) continue;
        equity += v / 1e12; cap += capOf.get(code)!; count++;
      }
      if (count) rows.push({ q: `${String(y).slice(2)}.${rep.q}Q`, end: `${y}-${rep.end}-${rep.end === '06' || rep.end === '09' ? '30' : '31'}`, equity: +equity.toFixed(2), cap: +cap.toFixed(2), count });
    }
    const last = rows.at(-1)!;
    return { rows, capNow: last.cap, eqNow: last.equity, pbrNow: +(last.cap / last.equity).toFixed(3) };
  });
}

export type FundQuarter = { q: string; availFrom: string; op: Record<string, number>; eq: Record<string, number> };

/**
 * 회사별 분기 자료 (스타일 계산용). op = 그 분기 3개월 별도 영업이익, eq = 분기 말 자본총계 (원).
 * availFrom = 시장이 그 자료를 알 수 있게 된 날로 보는 날짜 (분기 말 + 45일, 사업보고서는 + 90일).
 * 공시 단위 오류(평소의 100배 이상)는 영업이익·자본 모두 뺀다.
 */
export function getFundamentals(market: string): Promise<FundQuarter[]> {
  return cached(`fund:v1:${market}`, async () => {
    const { key, corps } = await setup(market);
    const raw: { y: number; rep: typeof REPORTS[number]; op: Cum; eq: Cum }[] = [];
    let prev: Cum | null = null;
    for (const { y, rep } of pastQuarters()) {
      if (y < 2021) continue; // 스타일은 최근 2년만 쓰므로 2021년부터 (1분기는 누적=분기라 이전 해가 필요 없다)
      const r = await report(key, corps, market, y, rep);
      const op: Cum = {};
      for (const [code, v] of Object.entries(r.op)) { const p = rep.q === 1 ? 0 : prev?.[code]; if (p != null) op[code] = v - p; }
      prev = r.op;
      raw.push({ y, rep, op, eq: r.eq });
    }
    const med = (pick: (x: typeof raw[number]) => Cum) => {
      const by: Record<string, number[]> = {};
      raw.forEach((x) => Object.entries(pick(x)).forEach(([c, v]) => (by[c] ??= []).push(Math.abs(v))));
      return Object.fromEntries(Object.entries(by).map(([c, a]) => { a.sort((p, q) => p - q); return [c, a[Math.floor(a.length / 2)]]; }));
    };
    const mOp = med((x) => x.op), mEq = med((x) => x.eq);
    const clean = (o: Cum, m: Record<string, number>, floor: number) => Object.fromEntries(Object.entries(o).filter(([c, v]) => !(Math.abs(v) >= floor && Math.abs(v) > m[c] * 100)));
    return raw.map(({ y, rep, op, eq }) => {
      const end = new Date(Date.UTC(y, +rep.end, 0)); // 분기 말일
      const avail = new Date(end.getTime() + (rep.q === 4 ? 90 : 45) * 86400000).toISOString().slice(0, 10);
      return { q: `${y}.${rep.q}Q`, availFrom: avail, op: clean(op, mOp, 1e12), eq: clean(eq, mEq, 0) };
    });
  });
}
