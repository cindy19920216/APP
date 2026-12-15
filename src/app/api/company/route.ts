import { NextResponse } from 'next/server';
import { getCompany } from '@/lib/company';
import { dartKey } from '@/lib/dart';

// 기업 한 곳: ?code=005930
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get('code') ?? '';
  if (!/^[0-9A-Z]{6}$/.test(code)) return NextResponse.json({ error: 'bad code' }, { status: 400 });
  try {
    const c = await getCompany(code);
    if (!c) return NextResponse.json({ error: 'not found' }, { status: 404 });
    return NextResponse.json({ ...c, noDartKey: !dartKey(), updatedAt: new Date().toISOString() });
  } catch (e) {
    console.error('[company]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
