import { NextResponse } from 'next/server';
import { UNIVERSE } from '@/lib/krx';
import { dartKey, getQuarterlyProfit } from '@/lib/dart';

// 분기 별도 영업이익 합계 (DART). 키가 없으면 { noKey: true } → 화면은 샘플로 폴백
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET(req: Request) {
  const market = new URL(req.url).searchParams.get('market') ?? 'kospi';
  if (!UNIVERSE[market]) return NextResponse.json({ error: 'unknown market' }, { status: 400 });
  if (!dartKey()) return NextResponse.json({ market, rows: null, noKey: true }); // 키 미설정은 정상 상태로 응답
  try {
    const { rows, finExcluded } = await getQuarterlyProfit(market);
    if (!rows.length) throw new Error('empty');
    return NextResponse.json({ market, rows, finExcluded, source: 'DART', updatedAt: new Date().toISOString() });
  } catch (e) {
    console.error('[earnings]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
