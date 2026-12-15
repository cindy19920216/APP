import { NextResponse } from 'next/server';
import { customsKey, getTenDay, getMonthly, getIndustry, TEN_DAY_COUNTRIES } from '@/lib/customs';

// 총수출입: 10일 잠정치 + 월별 확정치(총수출입·국가별) + 반도체. 단위 억 달러
export const dynamic = 'force-dynamic';
// 처음 계산(시세·공시 수집)이 길어서 Vercel 함수 시간 제한을 늘린다
export const maxDuration = 300;

export async function GET() {
  if (!customsKey()) return NextResponse.json({ noKey: true });
  try {
    const [tenDay, monthly, semi] = await Promise.all([getTenDay(), getMonthly(), getIndustry('semi')]);
    // 국가별은 화면이 무겁지 않게 최근 25개월만, 상위 국가만 보낸다
    const recent = monthly.slice(-25);
    const last = recent.at(-1);
    const top = last ? Object.entries(last.byCountry).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n]) => n) : [];
    return NextResponse.json({
      tenDay, tenDayCountries: TEN_DAY_COUNTRIES,
      monthly: monthly.map(({ ym, exp, imp }) => ({ ym, exp, imp })),
      countries: recent.map((m) => ({ ym: m.ym, byCountry: Object.fromEntries(top.map((n) => [n, m.byCountry[n] ?? 0])) })),
      semi: semi.monthly, updatedAt: new Date().toISOString(), source: '관세청 (공공데이터포털)',
    });
  } catch (e) {
    console.error('[exports]', e);
    return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  }
}
