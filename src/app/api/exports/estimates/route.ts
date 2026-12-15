import { NextResponse } from 'next/server';
import { getEstimates } from '@/lib/estimates';
import { dartKey } from '@/lib/dart';
import { customsKey } from '@/lib/customs';

// 수출 기반 분기 매출 추정 (원 단위 매출, 억 달러 수출)
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET() {
  if (!dartKey() || !customsKey()) return NextResponse.json({ noKey: true });
  try {
    return NextResponse.json({ ...(await getEstimates()), updatedAt: new Date().toISOString() });
  } catch (e) {
    console.error('[exports/estimates]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
