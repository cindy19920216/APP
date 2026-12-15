import { NextResponse } from 'next/server';
import { UNIVERSE } from '@/lib/krx';
import { dartKey, getEquity } from '@/lib/dart';

// 지수 PBR 재료 (DART 자본총계 + 네이버 시가총액). 키가 없으면 { noKey: true }
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET(req: Request) {
  const market = new URL(req.url).searchParams.get('market') ?? 'kospi';
  if (!UNIVERSE[market]) return NextResponse.json({ error: 'unknown market' }, { status: 400 });
  if (!dartKey()) return NextResponse.json({ market, noKey: true });
  try {
    return NextResponse.json({ market, ...(await getEquity(market)), source: 'DART·네이버 금융', updatedAt: new Date().toISOString() });
  } catch (e) {
    console.error('[pbr]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
