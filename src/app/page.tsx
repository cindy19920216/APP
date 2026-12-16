'use client';
import { useMemo, useState } from 'react';
import MarketTab from '@/components/MarketTab';
import ExportTab from '@/components/ExportTab';
import SignalTab from '@/components/SignalTab';
import CompanyTab from '@/components/CompanyTab';
import MarketBoard from '@/components/MarketBoard';
import useApi from '@/lib/useApi';
import useBackLayer from '@/lib/useBackLayer';
import { kospiWeather } from '@/lib/weather';

// ── 샘플 데이터: 추후 API로 교체 ─────────────────────────────
// 홈 박스 앞에 붙이는 스타일 아이콘
const STYLE_ICON: Record<string, string> = { large: '🏢', small: '🌱', momentum: '🚀', lowvol: '🛡️', value: '💎', quality: '⭐', growth: '📈' };

const SNAPSHOT = [
  { label: 'KOSPI 기상도', value: '—', sub: '불러오는 중', tone: 'flat', go: 'market' },
  { label: '강한 스타일', value: '—', sub: '불러오는 중', tone: 'flat', go: 'market:style' },
  { label: '주목 테마', value: '—', sub: '불러오는 중', tone: 'flat', go: 'company' },
];
const TABS = [
  { key: 'home', label: '홈', d: 'M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z' },
  { key: 'market', label: '시장', d: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
  { key: 'company', label: '기업', d: 'M5 21V4a1 1 0 011-1h8a1 1 0 011 1v17M15 9h4a1 1 0 011 1v11M9 7h2M9 11h2M9 15h2M3 21h18' },
  { key: 'export', label: '수출', d: 'M3 12h13M12 7l5 5-5 5M20 4v16' },
  { key: 'signal', label: '시그널', d: 'M3 12h4l3-8 4 16 3-8h4' },
];

const Icon = ({ d }: { d: string }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

export default function Home() {
  const [tab, setTab] = useState('home');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<any>(null);
  // 홈이 아닌 탭에서 휴대폰 뒤로가기 → 홈
  useBackLayer(tab !== 'home', () => setTab('home'), 0);
  const [marketView, setMarketView] = useState('earn'); // 시장 탭을 어느 세부 화면으로 열지 ('탭:화면' 형식의 go로 지정)
  // KOSPI 기상도: 코스피 일봉으로 오늘의 시장 날씨
  const kospi = useApi('/api/index-history?market=kospi', 60000);
  const wx = kospiWeather(kospi.data?.closes);
  // 강한 스타일: 코스피 스타일 포트폴리오 중 최근 1주 수익률 1위 (아래 줄은 평균 대비 초과수익)
  const sty = useApi('/api/styles?market=kospi');
  const best = (sty.data?.styles ?? []).filter((x: any) => x.available && x.ret?.['1w'] != null).sort((a: any, b: any) => b.ret['1w'] - a.ret['1w'])[0];
  // 주목 테마: 종목 10개 이상 테마 중 최근 1주 수익률 1위 (네이버 테마, 소속 종목 수익률 중간값)
  const themes = useApi('/api/themes', 120000);
  const hot = themes.data?.hot;
  // 같은 주의 전체 평균(대상 종목 동일 비중)보다 얼마나 앞섰는지
  const bestEx = best && sty.data?.total?.ret?.['1w'] != null ? best.ret['1w'] - sty.data.total.ret['1w'] : null;
  const [resets, setResets] = useState<Record<string, number>>({});
  const go = (target: string) => {
    const [k, view] = target.split(':');
    if (k === tab || view) setResets((r) => ({ ...r, [k]: (r[k] ?? 0) + 1 }));
    if (k === 'market') setMarketView(view ?? 'earn');
    setPicked(null); setTab(k); window.scrollTo(0, 0);
  };
  const key = (k: string) => `${k}-${resets[k] ?? 0}`;
  // 검색할 때만 전체 종목 목록을 받는다
  const stocks = useApi(q ? '/api/stocks' : null);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list: { code: string; name: string }[] = stocks.data?.stocks ?? [];
    return s ? list.filter((x) => x.name.toLowerCase().includes(s) || x.code.includes(s)).slice(0, 8).map((x) => [x.name, x.code]) : [];
  }, [q, stocks.data]);

  return (
    <div className="app">
      <main className="main">
        {tab === 'home' ? (
          <>
            <section className="hero">
              <div className="brand">
                {/* Pulse-K 로고: 둥근 배지 안에 심전도 같은 맥박 선, 끝점은 상승색 */}
                <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
                  <defs><linearGradient id="pk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2b4ae0" /><stop offset="1" stopColor="#12a5e6" /></linearGradient></defs>
                  <rect x="1" y="1" width="42" height="42" rx="12" fill="url(#pk)" />
                  <path d="M7 24h7l3-7 5 15 4-12 2 4h5" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="35.5" cy="24" r="3" fill="#ff6b70" stroke="#fff" strokeWidth="1.5" />
                </svg>
                <span>Pulse-K</span>
              </div>

              <form className="search" onSubmit={(e) => e.preventDefault()}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8b93a7" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="기업명 또는 종목코드 검색" aria-label="검색" />
                <button type="submit">검색</button>
              </form>
              {q && (
                <ul className="results">
                  {hits.length ? hits.map(([n, c]) => <li key={c} onClick={() => { setPicked({ code: c, name: n }); setTab('company'); setQ(''); }}><b>{n}</b><span>{c}</span></li>) : <li className="none">{stocks.loading ? '종목 목록을 불러오고 있어요…' : '검색 결과가 없어요'}</li>}
                </ul>
              )}
              <p className="tagline">한국 증시의 맥박을 숫자로</p>
            </section>

            <section className="snapshot">
              <button className="snap-head" onClick={() => { setTab('board'); window.scrollTo(0, 0); }}>오늘의 시장 한눈에 <b>지수·환율·원자재 보기 ›</b></button>
              <div className="snap-grid">
                {SNAPSHOT.map((s0) => {
                  let s = s0;
                  if (s0.label === 'KOSPI 기상도' && wx) s = { ...s0, value: `${wx.icon} ${wx.label}`, sub: `코스피 ${wx.day >= 0 ? '+' : ''}${wx.day.toFixed(1)}%`, tone: wx.day >= 0 ? 'up' : 'down' };
                  if (s0.label === '주목 테마' && hot) s = { ...s0, value: `🔥 ${hot.name.replace(/[(/]/g, '\u200b$&')}`, sub: `1주 ${hot.w1 >= 0 ? '+' : ''}${hot.w1.toFixed(1)}%`, tone: hot.w1 >= 0 ? 'up' : 'down' };
                  if (s0.label === '강한 스타일' && best && bestEx != null) s = { ...s0, value: `${STYLE_ICON[best.key] ?? '🎯'} ${best.name}`, sub: `1주 평균 대비 ${bestEx >= 0 ? '+' : ''}${bestEx.toFixed(1)}%p`, tone: bestEx >= 0 ? 'up' : 'down' };
                  return (
                  <button key={s.label} className="snap" onClick={() => go(s.go)}>
                    <em>{s.label}</em><strong>{(() => { const m = String(s.value).match(/^(\S+)\s(.+)$/); return m && /\p{Extended_Pictographic}/u.test(m[1]) ? <><i>{m[1]}</i><span>{m[2]}</span></> : <span>{s.value}</span>; })()}</strong><span className={s.tone}>{s.sub}</span>
                  </button>
                ); })}
              </div>
            </section>
          </>
        ) : (
          <>
            {tab === 'market' && <MarketTab key={key('market')} initialView={marketView} onPick={(st: any) => { setPicked({ code: st.code, name: st.name }); setTab('company'); window.scrollTo(0, 0); }} />}
            {tab === 'company' && <CompanyTab key={key('company') + (picked?.code ?? picked?.theme?.no ?? '')} initial={picked} />}
            {tab === 'export' && <ExportTab key={key('export')} />}
            {tab === 'signal' && <SignalTab key={key('signal')} />}
            {tab === 'board' && <MarketBoard onBack={() => setTab('home')} />}
          </>
        )}
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => go(t.key)}>
            <Icon d={t.d} /><span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
