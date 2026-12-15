// 서버 전용: 수출 기반 분기 매출 추정.
// 수출 품목(HS 코드)과 매출이 직결되는 상장사를 골라, 관세청 품목별 수출(이번 분기 들어온 달까지)과
// DART 분기 별도 매출로 이번 분기 매출을 추정하고 1년 전 같은 분기 공시 매출과 비교한다.
//
// 추정 방법
//  1) 분기 중 일부 달만 나왔으면, 최근 3년 그 품목의 "해당 달들이 분기에서 차지한 비중"으로 나눠 분기 수출을 추정
//  2) 환산 비율 = 최근 공시 4개 분기 매출 합 ÷ 같은 4개 분기 수출 합
//  3) 추정 매출 = 추정 분기 수출 × 환산 비율
// 품목 수출은 그 회사만의 수출이 아니라 국가 전체 품목 수출이라, 회사 점유율 변화는 반영되지 않는다.
import { promises as fs } from 'fs';
import path from 'path';
import { cached, listStocks, pool } from './krx';
import { corpCodes, dartKey } from './dart';
import { customsKey, hsYear } from './customs';
import { cacheDir } from './cacheDir';

const DART = 'https://opendart.fss.or.kr/api';
const CACHE_DIR = cacheDir('dart');
const FIRST_YEAR = 2021;
// 추정 범위: 이 밖이면 '범위 초과'로 표시하고 집계에서 뺀다 (2026년 메모리 호황으로 상한을 넓게 둔다)
export const RANGE = { lo: -70, hi: 300 };

/** 수출 매핑 기업: 종목코드, 이름, 업종, 연결 품목(HS 코드 앞자리) */
export const MAPPING: { code: string; name: string; ind: string; hs: string[]; item: string }[] = [
  { code: '005930', name: '삼성전자', ind: '반도체', hs: ['8542'], item: '집적회로' },
  { code: '000660', name: 'SK하이닉스', ind: '반도체', hs: ['854232'], item: '메모리' },
  { code: '108320', name: 'LX세미콘', ind: '반도체', hs: ['854231'], item: '시스템반도체(프로세서·컨트롤러)' },
  { code: '000990', name: 'DB하이텍', ind: '반도체', hs: ['854239'], item: '기타 집적회로' },
  { code: '042700', name: '한미반도체', ind: '반도체 장비', hs: ['8486'], item: '반도체 제조장비' },
  { code: '039030', name: '이오테크닉스', ind: '반도체 장비', hs: ['8486'], item: '반도체 제조장비' },
  { code: '240810', name: '원익IPS', ind: '반도체 장비', hs: ['8486'], item: '반도체 제조장비' },
  { code: '009150', name: '삼성전기', ind: '전자부품', hs: ['8532'], item: '축전기(MLCC)' },
  { code: '034220', name: 'LG디스플레이', ind: '디스플레이', hs: ['8524'], item: '평판디스플레이 모듈' },
  { code: '005380', name: '현대차', ind: '자동차', hs: ['8703'], item: '승용차' },
  { code: '000270', name: '기아', ind: '자동차', hs: ['8703'], item: '승용차' },
  { code: '012330', name: '현대모비스', ind: '자동차부품', hs: ['8708'], item: '자동차부품' },
  { code: '329180', name: 'HD현대중공업', ind: '조선', hs: ['8901'], item: '선박' },
  { code: '010140', name: '삼성중공업', ind: '조선', hs: ['8901'], item: '선박' },
  { code: '042660', name: '한화오션', ind: '조선', hs: ['8901'], item: '선박' },
  { code: '267260', name: 'HD현대일렉트릭', ind: '전력기기', hs: ['8504'], item: '변압기' },
  { code: '298040', name: '효성중공업', ind: '전력기기', hs: ['8504'], item: '변압기' },
  { code: '010120', name: 'LS ELECTRIC', ind: '전력기기', hs: ['8504', '8537'], item: '변압기·배전반' },
  { code: '001440', name: '대한전선', ind: '전선', hs: ['8544'], item: '전선·케이블' },
  { code: '012450', name: '한화에어로스페이스', ind: '방산', hs: ['93', '8710'], item: '무기·탄약·전차' },
  { code: '064350', name: '현대로템', ind: '방산', hs: ['8710'], item: '전차' },
  { code: '267270', name: 'HD현대건설기계', ind: '건설기계', hs: ['8429'], item: '굴착기 등' },
  { code: '373220', name: 'LG에너지솔루션', ind: '이차전지', hs: ['8507'], item: '축전지' },
  { code: '006400', name: '삼성SDI', ind: '이차전지', hs: ['8507'], item: '축전지' },
  { code: '010950', name: 'S-Oil', ind: '정유', hs: ['2710'], item: '석유제품' },
  { code: '011170', name: '롯데케미칼', ind: '석유화학', hs: ['3901', '3902', '3903'], item: '합성수지' },
  { code: '004020', name: '현대제철', ind: '철강', hs: ['72'], item: '철강' },
  { code: '207940', name: '삼성바이오로직스', ind: '바이오', hs: ['3002'], item: '바이오의약품' },
  { code: '068270', name: '셀트리온', ind: '바이오', hs: ['3002'], item: '바이오의약품' },
  { code: '145020', name: '휴젤', ind: '바이오', hs: ['3002'], item: '바이오의약품' },
  { code: '278470', name: '에이피알', ind: '화장품', hs: ['3304', '8543'], item: '화장품·미용기기' },
  { code: '090430', name: '아모레퍼시픽', ind: '화장품', hs: ['3304'], item: '화장품' },
  { code: '192820', name: '코스맥스', ind: '화장품', hs: ['3304'], item: '화장품' },
  { code: '161890', name: '한국콜마', ind: '화장품', hs: ['3304'], item: '화장품' },
  { code: '003230', name: '삼양식품', ind: '식품', hs: ['1902'], item: '라면·면류' },
  { code: '004370', name: '농심', ind: '식품', hs: ['1902'], item: '라면·면류' },
  { code: '033780', name: 'KT&G', ind: '담배', hs: ['2402'], item: '담배' },
];

const kst = () => { const d = new Date(Date.now() + 9 * 3600000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }; };
const qKey = (y: number, q: number) => `${y}.${q}Q`;
const qOf = (ym: string) => ({ y: +ym.slice(0, 4), q: Math.ceil(+ym.slice(5, 7) / 3) });
const prevQ = (y: number, q: number, n = 1) => { const i = y * 4 + (q - 1) - n; return { y: Math.floor(i / 4), q: (i % 4) + 1 }; };

// ── DART 분기 별도 매출 ──
const REPORTS = [{ q: 1, code: '11013', end: '03' }, { q: 2, code: '11012', end: '06' }, { q: 3, code: '11014', end: '09' }, { q: 4, code: '11011', end: '12' }];
const numOrNull = (s?: string) => { const t = String(s ?? '').replace(/,/g, '').trim(); if (!t || t === '-') return null; const v = +t; return Number.isFinite(v) ? v : null; };
const REV = /^(매출액|수익\(매출액\)|영업수익|매출)$/;

async function revenueReport(key: string, corps: string[], year: number, rep: typeof REPORTS[number]): Promise<Record<string, number>> {
  const { y: cy, m: cm } = kst();
  const settled = (cy - year) * 12 + (cm - +rep.end) > 12;
  const f = path.join(CACHE_DIR, `rev-v1-${year}-${rep.code}.json`);
  try {
    const st = await fs.stat(f);
    if (settled || Date.now() - st.mtimeMs < 86400000) return JSON.parse(await fs.readFile(f, 'utf8'));
  } catch { /* 없음 */ }
  const out: Record<string, number> = {};
  const j = await (await fetch(`${DART}/fnlttMultiAcnt.json?crtfc_key=${key}&corp_code=${corps.join(',')}&bsns_year=${year}&reprt_code=${rep.code}`, { cache: 'no-store' })).json();
  if (j.status !== '000' && j.status !== '013') throw new Error(`DART ${j.status} ${j.message}`);
  for (const it of j.list ?? []) {
    if (it.fs_div !== 'OFS' || it.sj_div !== 'IS' || !REV.test(String(it.account_nm).replace(/\s/g, ''))) continue;
    if (String(it.thstrm_dt ?? '').split('~').pop()!.trim().slice(5, 7) !== rep.end) continue;
    // 1분기·사업보고서는 thstrm_amount가 누적, 반기·3분기는 thstrm_add_amount가 누적
    const cum = rep.q === 1 || rep.q === 4 ? numOrNull(it.thstrm_amount) : numOrNull(it.thstrm_add_amount);
    if (cum != null) out[it.stock_code] = cum;
  }
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(f, JSON.stringify(out));
  return out;
}

/** 종목코드 → { '2025.4Q': 원 } */
async function quarterlyRevenue(key: string, codes: string[]): Promise<Record<string, Record<string, number>>> {
  const map = await corpCodes(key);
  const corps = codes.map((c) => map[c]).filter(Boolean);
  const { y: cy, m: cm } = kst();
  const out: Record<string, Record<string, number>> = {};
  let prev: Record<string, number> = {};
  for (let y = FIRST_YEAR; y <= cy; y++) for (const rep of REPORTS) {
    if (y === cy && +rep.end >= cm) break;
    const cum = await revenueReport(key, corps, y, rep);
    for (const [code, v] of Object.entries(cum)) {
      const p = rep.q === 1 ? 0 : prev[code];
      if (p == null) continue;
      (out[code] ??= {})[qKey(y, rep.q)] = v - p;
    }
    prev = cum;
  }
  return out;
}

// ── 품목 수출 (억 달러) ──
async function groupMonthly(hs: string[]): Promise<Record<string, number>> {
  const { y: cy } = kst();
  const years = Array.from({ length: cy - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  const parts = await pool(hs.flatMap((h) => years.map((y) => ({ h, y }))), 3, ({ h, y }) => hsYear(h, y), {} as Record<string, number>);
  const m: Record<string, number> = {};
  for (const p of parts) for (const [ym, v] of Object.entries(p)) m[ym] = (m[ym] ?? 0) + v;
  return m;
}

const pearson = (a: number[], b: number[]) => {
  const n = a.length; if (n < 6) return null;
  const ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : null;
};

/** 수출 월별 m 으로 특정 분기를 앞쪽 k개월만 보고 추정한 분기 수출 */
function quarterExport(m: Record<string, number>, y: number, q: number, k: number) {
  const months = (yy: number) => [1, 2, 3].map((i) => `${yy}-${String((q - 1) * 3 + i).padStart(2, '0')}`);
  const cur = months(y);
  const part = cur.slice(0, k).reduce((s, ym) => s + (m[ym] ?? 0), 0);
  if (k >= 3) return part;
  // 최근 3년 같은 분기에서 앞 k개월이 차지한 비중
  const shares: number[] = [];
  for (let yy = y - 3; yy < y; yy++) {
    const ms = months(yy), tot = ms.reduce((s, ym) => s + (m[ym] ?? 0), 0);
    if (tot > 0) shares.push(ms.slice(0, k).reduce((s, ym) => s + (m[ym] ?? 0), 0) / tot);
  }
  const share = shares.length ? shares.reduce((s, x) => s + x, 0) / shares.length : k / 3;
  return part / share;
}
const fullQuarter = (m: Record<string, number>, y: number, q: number) => quarterExport(m, y, q, 3);

export type Estimate = {
  code: string; name: string; ind: string; item: string; hs: string[]; cap: number | null;
  prev: number | null; est: number | null; chg: number | null; outOfRange: boolean; corr: number | null; ratio: number | null;
  actual: number | null; // 이미 공시됐으면 실제 매출
  history: { q: string; rev: number | null; exp: number }[];
};

export function getEstimates() {
  return cached('estimates:v3', async () => {
    const key = dartKey();
    if (!key || !customsKey()) throw new Error('no_key');
    const [kospi, kosdaq] = await Promise.all([listStocks('KOSPI', 5000), listStocks('KOSDAQ', 5000)]);
    const listed = new Map([...kospi, ...kosdaq].map((s) => [s.code, s]));
    const comps = MAPPING.filter((c) => listed.has(c.code));
    const revenue = await quarterlyRevenue(key, comps.map((c) => c.code));

    // 품목 묶음별 월 수출 (같은 묶음은 한 번만)
    const groups = [...new Set(comps.map((c) => c.hs.join('+')))];
    const gm = new Map<string, Record<string, number>>();
    await pool(groups, 2, async (g) => { gm.set(g, await groupMonthly(g.split('+'))); }, undefined);

    // 이번 분기: 수출 자료가 들어온 마지막 달 기준
    const lastYm = Object.keys(gm.get(groups[0]) ?? {}).sort().at(-1)!;
    const { y: ty, q: tq } = qOf(lastYm);
    const k = +lastYm.slice(5, 7) - (tq - 1) * 3; // 이번 분기에 들어온 달 수
    const target = qKey(ty, tq), base = prevQ(ty, tq, 4);
    // 백테스트 대상: 공시가 끝난 가장 최근 분기
    const disclosed = Object.values(revenue).flatMap((r) => Object.keys(r)).sort().at(-1) ?? null;

    const estimateFor = (m: Record<string, number>, rev: Record<string, number>, y: number, q: number, kk: number) => {
      const past = [1, 2, 3, 4].map((n) => prevQ(y, q, n));
      if (past.some((p) => rev[qKey(p.y, p.q)] == null)) return null;
      const rSum = past.reduce((s, p) => s + rev[qKey(p.y, p.q)], 0);
      const xSum = past.reduce((s, p) => s + fullQuarter(m, p.y, p.q), 0);
      if (!(xSum > 0) || !(rSum > 0)) return null;
      const ratio = rSum / xSum;
      return { est: quarterExport(m, y, q, kk) * ratio, ratio };
    };

    const rows: Estimate[] = comps.filter((c) => Object.keys(revenue[c.code] ?? {}).length >= 8).map((c) => {
      const m = gm.get(c.hs.join('+')) ?? {};
      const rev = revenue[c.code] ?? {};
      // 상관: 분기 매출 전년비 vs 분기 수출 전년비
      const qs: { y: number; q: number }[] = [];
      for (let y = FIRST_YEAR + 1; y <= ty; y++) for (let q = 1; q <= 4; q++) if (y * 4 + q < ty * 4 + tq) qs.push({ y, q });
      const a: number[] = [], b: number[] = [];
      for (const { y, q } of qs) {
        const r0 = rev[qKey(y - 1, q)], r1 = rev[qKey(y, q)], x0 = fullQuarter(m, y - 1, q), x1 = fullQuarter(m, y, q);
        if (r0 > 0 && r1 != null && x0 > 0) { a.push(r1 / r0 - 1); b.push(x1 / x0 - 1); }
      }
      const e = estimateFor(m, rev, ty, tq, k);
      const prev = rev[qKey(base.y, base.q)] ?? null;
      const actual = rev[target] ?? null;
      const est = e?.est ?? null;
      const chg = prev && est != null ? (est / prev - 1) * 100 : null;
      const history = qs.concat([{ y: ty, q: tq }]).slice(-12).map(({ y, q }) => ({ q: qKey(y, q), rev: rev[qKey(y, q)] ?? null, exp: +(y === ty && q === tq ? quarterExport(m, y, q, k) : fullQuarter(m, y, q)).toFixed(2) }));
      return {
        code: c.code, name: c.name, ind: c.ind, item: c.item, hs: c.hs, cap: listed.get(c.code)?.cap ?? null,
        prev, est, chg, outOfRange: chg != null && (chg < RANGE.lo || chg > RANGE.hi), corr: pearson(a, b), ratio: e?.ratio ?? null, actual, history,
      };
    });

    // 지난 분기 백테스트: 같은 개월 수(k)만 보고 추정했다면 얼마나 맞았을까
    let backtest = null as null | { q: string; n: number; hit: number; medianErr: number; rows: { name: string; est: number; actual: number; err: number }[] };
    if (disclosed) {
      const [dy, dq] = [+disclosed.slice(0, 4), +disclosed.slice(5, 6)];
      const b4 = prevQ(dy, dq, 4);
      const bt = comps.map((c) => {
        const rev = revenue[c.code] ?? {}, m = gm.get(c.hs.join('+')) ?? {};
        const e = estimateFor(m, rev, dy, dq, k), actual = rev[disclosed], prev = rev[qKey(b4.y, b4.q)];
        if (!e || actual == null || !(actual > 0) || !prev) return null;
        const chg = (e.est / prev - 1) * 100;
        if (chg < RANGE.lo || chg > RANGE.hi) return null;
        return { name: c.name, est: e.est, actual, err: (e.est - actual) / actual * 100, hit: Math.sign(e.est - prev) === Math.sign(actual - prev) };
      }).filter(Boolean) as { name: string; est: number; actual: number; err: number; hit: boolean }[];
      if (bt.length) {
        const errs = bt.map((x) => Math.abs(x.err)).sort((p, q) => p - q);
        backtest = {
          q: disclosed, n: bt.length, hit: bt.filter((x) => x.hit).length,
          medianErr: errs[Math.floor(errs.length / 2)],
          rows: bt.sort((p, q) => Math.abs(p.err) - Math.abs(q.err)).map(({ name, est, actual, err }) => ({ name, est, actual, err })),
        };
      }
    }
    return { range: RANGE, target, base: qKey(base.y, base.q), monthsIn: k, lastExportMonth: lastYm, rows, backtest };
  });
}
