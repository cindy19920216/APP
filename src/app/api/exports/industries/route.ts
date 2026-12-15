import { NextResponse } from 'next/server';
import { customsKey, getIndustries } from '@/lib/customs';

// 산업별 월별 수출 (HS 코드 묶음). 단위 억 달러
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET() {
  if (!customsKey()) return NextResponse.json({ noKey: true });
  try {
    return NextResponse.json({ industries: await getIndustries(), updatedAt: new Date().toISOString(), source: '관세청 품목별 수출입실적 (공공데이터포털)' });
  } catch (e) {
    console.error('[exports/industries]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
