import { NextResponse } from 'next/server';
import { getStyles } from '@/lib/styles';

// 스타일 지수: ?market=kospi|kosdaq
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET(req: Request) {
  const market = new URL(req.url).searchParams.get('market') === 'kosdaq' ? 'kosdaq' : 'kospi';
  try {
    return NextResponse.json({ ...(await getStyles(market)), updatedAt: new Date().toISOString() });
  } catch (e) {
    console.error('[styles]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
