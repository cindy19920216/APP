import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';

// KOSPI Capitulation Index 주간 스냅샷.
// 이 저장소의 kospi_capitulation_index.py → public/data/capitulation_snapshot.json (매주 GitHub Actions 갱신).
// CAPITULATION_SNAPSHOT_FILE로 경로를 직접 지정할 수도 있다(여러 개면 generatedAt이 최신인 것).
export const dynamic = 'force-dynamic';

const CANDIDATES = [
  process.env.CAPITULATION_SNAPSHOT_FILE,
  path.join(process.cwd(), 'public', 'data', 'capitulation_snapshot.json'),
].filter(Boolean) as string[];

export async function GET() {
  const found = (await Promise.all(CANDIDATES.map(async (f) => {
    try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return null; }
  }))).filter((j) => j?.history?.length);
  if (!found.length) return NextResponse.json({ error: 'snapshot not found' }, { status: 404 });
  const latest = found.sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)))[0];
  return NextResponse.json(latest);
}
