import { NextResponse } from 'next/server';
import { existsSync, readdirSync } from 'fs';
import path from 'path';

// 임시 진단용 (배포 확인 후 삭제): Vercel에서 DART·관세청 연결 시간과 캐시 시드 상태. 키 값은 내보내지 않는다.
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

async function timed(url: string) {
  const t = Date.now();
  try {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
    const b = await r.arrayBuffer();
    return { ms: Date.now() - t, status: r.status, bytes: b.byteLength, head: Buffer.from(b).subarray(0, 60).toString('utf8').replace(/[^\x20-\x7e가-힣]/g, '.') };
  } catch (e) { return { ms: Date.now() - t, error: String(e).slice(0, 120) }; }
}

export async function GET() {
  const k = process.env.DART_API_KEY?.trim() ?? '';
  const seed = path.join(process.cwd(), 'cache-seed');
  const cnt = (d: string) => (existsSync(d) ? readdirSync(d).length : -1);
  return NextResponse.json({
    cwd: process.cwd(), region: process.env.VERCEL_REGION ?? null, keyLen: k.length,
    seed: { dart: cnt(path.join(seed, 'dart')), customs: cnt(path.join(seed, 'customs')), company: cnt(path.join(seed, 'company')) },
    tmp: { dart: cnt('/tmp/pulse-k-cache/dart'), customs: cnt('/tmp/pulse-k-cache/customs') },
    dartList: await timed(`https://opendart.fss.or.kr/api/list.json?crtfc_key=${k}&page_count=1`),
    dartMulti: await timed(`https://opendart.fss.or.kr/api/fnlttMultiAcnt.json?crtfc_key=${k}&corp_code=00126380&bsns_year=2026&reprt_code=11014`),
    dartCorp: await timed(`https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key=${k}`),
  });
}
