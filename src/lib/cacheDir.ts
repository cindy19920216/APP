// 서버 전용: 디스크 캐시 폴더.
// 로컬은 <프로젝트>/.cache/<sub>. Vercel은 앱 폴더에 쓸 수 없어 /tmp/pulse-k-cache/<sub>를 쓰고,
// 처음 쓸 때 저장소에 함께 올린 cache-seed/<sub>(DART·관세청 원자료)를 복사해 첫 계산을 빠르게 한다.
// 복사한 파일은 (회사코드 목록 말고는) 수정 시각을 1970년으로 돌려서, 확정된 과거 자료만 그대로 쓰이고
// 아직 바뀔 수 있는 최근 자료(유효기간을 수정 시각으로 판단)는 다시 받아오게 한다.
import { cpSync, existsSync, readdirSync, statSync, utimesSync } from 'fs';
import path from 'path';

const seeded = new Set<string>();
// 시드의 수정 시각을 그대로(=복사 시각) 두는 파일: DART 회사코드 목록은 거의 안 바뀌는데 zip이 커서 매번 받으면 느리다
const KEEP_FRESH = new Set(['corpcodes.json']);

function ageOut(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) ageOut(p);
    else if (!KEEP_FRESH.has(f)) utimesSync(p, 0, 0);
  }
}

export function cacheDir(sub: string): string {
  if (!process.env.VERCEL) return path.join(process.cwd(), '.cache', sub);
  const dir = path.join('/tmp', 'pulse-k-cache', sub);
  if (!seeded.has(sub)) {
    seeded.add(sub);
    const seed = path.join(process.cwd(), 'cache-seed', sub);
    try {
      if (!existsSync(dir) && existsSync(seed)) { cpSync(seed, dir, { recursive: true }); ageOut(dir); }
    } catch (e) { console.error('[cache-seed]', sub, e); }
  }
  return dir;
}
