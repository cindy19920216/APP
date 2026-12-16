import { after, NextResponse } from 'next/server';
import { getThemes, themesRefreshing } from '@/lib/themes';

// 테마 목록: ?no=<테마번호> 이면 그 테마의 소속 종목까지, 없으면 목록(종목 제외)과 주목 테마
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET(req: Request) {
  const no = new URL(req.url).searchParams.get('no');
  try {
    const t = await getThemes();
    // 백그라운드 갱신이 시작됐으면 응답을 보낸 뒤에도 끝까지 돌게 붙잡아 둔다
    const pending = themesRefreshing();
    if (pending) after(() => pending.catch(() => {}));
    if (no) {
      const one = t.themes.find((x) => String(x.no) === no);
      return one ? NextResponse.json(one) : NextResponse.json({ error: 'not found' }, { status: 404 });
    }
    const lite = ({ members, series, dates, ...rest }: typeof t.themes[number]) => ({ ...rest, top: members.slice(0, 3).map((m) => m.name) });
    return NextResponse.json({ themes: t.themes.map(lite), hot: t.hot && lite(t.hot), minMembers: t.minMembers, updatedAt: t.updatedAt });
  } catch (e) {
    console.error('[themes]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
