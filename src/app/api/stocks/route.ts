import { NextResponse } from 'next/server';
import { getAllStocks } from '@/lib/company';

// 코스피·코스닥 전체 보통주 목록 (검색·시총 상위·등락 상위용)
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET() {
  try {
    const all = await getAllStocks();
    return NextResponse.json({ stocks: all.map(({ code, name, market, cap, close, chg, industry }) => ({ code, name, market, cap, close, chg, industry })), updatedAt: new Date().toISOString() });
  } catch (e) {
    console.error('[stocks]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
