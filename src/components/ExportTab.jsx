"use client";
import React, { useMemo, useState } from 'react';
import { Pct } from './ui';
import { LinesChart, BarsChart, thin } from './MarketCharts';
import { Pills, Info, ChartCard, Empty } from './MarketTab';
import useApi from '../lib/useApi';
import { UP, DOWN } from '../lib/series';

const VIEWS = [['total', '총수출입'], ['industry', '산업별 수출'], ['estimate', '분기 추정']];
const BLUE = '#2b4ae0', GREEN = '#2fb380', ORANGE = '#f08a5d';
const STEP_LABEL = { 1: '1~10일', 2: '1~20일', 3: '1~말일' };

const usd = (v) => (v >= 1000 ? `${Math.round(v).toLocaleString('ko-KR')}억$` : v >= 100 ? `${v.toFixed(0)}억$` : `${v.toFixed(1)}억$`);
const mlabel = (ym) => `${ym.slice(2, 4)}.${ym.slice(5, 7)}`; // 2026-11 → 26.11
const monthName = (ym) => `${+ym.slice(-2)}월`;
const prevYear = (ym) => `${+ym.slice(0, 4) - 1}${ym.slice(4)}`; // 202611 / 2026-11 모두
const yoyOf = (cur, prev) => (prev ? ((cur / prev - 1) * 100) : null);
const PERIODS = [['3y', '3년'], ['5y', '5년'], ['max', '최대']];
const sliceP = (arr, p) => (p === 'max' ? arr : arr.slice(-(p === '3y' ? 36 : 60)));

// 가로 막대 목록 (금액 + 전년 대비)
function HBarList({ rows, max }) {
  const mx = max ?? Math.max(1, ...rows.map((r) => r.value));
  return rows.map((r) => (
    <div key={r.name} className="hbar" style={{ cursor: r.onClick ? 'pointer' : 'default' }} onClick={r.onClick}>
      <span className="hname">{r.name}</span>
      <span className="htrack"><i style={{ left: 0, width: `${(r.value / mx) * 100}%`, background: r.color ?? BLUE, opacity: 0.75 }} /></span>
      <span className="hval" style={{ width: 62 }}>{usd(r.value)}</span>
      <span className="hval" style={{ width: 58 }}>{r.yoy == null ? '—' : <Pct v={r.yoy} bold />}</span>
    </div>
  ));
}

// ── 총수출입 ──
function TenDayHero({ ten }) {
  const last = ten.at(-1);
  const same = (ym) => ten.find((t) => t.ym === ym && t.step === last.step);
  const prev = same(prevYear(last.ym));
  const yoy = prev ? yoyOf(last.total, prev.total) : null;
  const years = [];
  for (let y = +last.ym.slice(0, 4); y >= 2018; y--) { const t = same(`${y}${last.ym.slice(4)}`); if (t) years.unshift({ y, v: t.total }); }
  const rank = [...years].sort((a, b) => b.v - a.v).findIndex((x) => x.y === +last.ym.slice(0, 4)) + 1;
  const steps = ten.filter((t) => t.ym === last.ym).map((t) => t.step);
  return (
    <>
      <div className="ccard">
        <div className="muted" style={{ fontSize: 12 }}>{last.ym.slice(0, 4)}년 {monthName(last.ym)} {STEP_LABEL[last.step]} 수출 (잠정)</div>
        <div className="pos-head">
          <strong style={{ fontSize: 30 }}>{usd(last.total)}</strong>
          {yoy != null && <span>전년 같은 기간 대비 <Pct v={yoy} bold /></span>}
        </div>
        {years.length > 2 && <div className="muted" style={{ fontSize: 12 }}>2018년 이후 같은 기간 중 {rank === 1 ? '가장 많아요' : `${rank}번째로 많아요`}</div>}
        <div className="stepper">
          {[1, 2, 3].map((s) => <span key={s} className={steps.includes(s) ? 'done' : ''}>{steps.includes(s) ? '✓ ' : ''}{STEP_LABEL[s]}</span>)}
        </div>
        <div className="ccard-note">관세청 10일 단위 잠정치예요. 1~10일은 11일, 1~20일은 21일, 1~말일은 다음 달 1일에 나와요.</div>
      </div>
      <ChartCard title={`${monthName(last.ym)} ${STEP_LABEL[last.step]}, 해마다 비교`} info="같은 달 같은 기간(잠정치)끼리 연도별로 비교해요">
        <BarsChart labels={years.map((x) => `${x.y}`)} values={years.map((x) => x.v)} unit="억$" fmt={(v) => v.toFixed(0)} color={BLUE} />
        <div className="yoy">{years.slice(-4).map((x, i, a) => {
          const p = years[years.length - a.length + i - 1];
          return <span key={x.y}>{x.y} <b style={{ color: 'var(--text)' }}>{x.v.toFixed(1)}</b>{p && <> (<Pct v={yoyOf(x.v, p.v)} />)</>}</span>;
        })}</div>
      </ChartCard>
    </>
  );
}

function TenDayCountryCard({ ten, countries }) {
  const last = ten.at(-1);
  const prev = ten.find((t) => t.ym === prevYear(last.ym) && t.step === last.step);
  const rows = countries.map((c) => ({ name: c, value: last.countries[c], yoy: prev ? yoyOf(last.countries[c], prev.countries[c]) : null }))
    .sort((a, b) => b.value - a.value).map((r) => ({ ...r, color: r.yoy == null ? BLUE : r.yoy >= 0 ? UP : DOWN }));
  return (
    <ChartCard title={`${monthName(last.ym)} ${STEP_LABEL[last.step]}, 어디로 팔았나`} info="주요 10개국·지역 수출 (잠정치), 전년 같은 기간 대비">
      <div className="thead"><span style={{ flex: 1 }}>국가·지역</span><span style={{ width: 62 }}>금액</span><span style={{ width: 58 }}>전년 대비</span></div>
      <HBarList rows={rows} />
    </ChartCard>
  );
}

function MonthlyCard({ monthly }) {
  const [mode, setMode] = useState('amt'); const [p, setP] = useState('3y');
  const all = monthly.map((m, i) => ({ ...m, yoy: i >= 12 ? yoyOf(m.exp, monthly[i - 12].exp) : null }));
  const rows = sliceP(all, p);
  const last = all.at(-1);
  return (
    <ChartCard title="월별 수출" info="관세청 확정치 (국가별 실적 합계). 매월 15일경 전월까지 정정돼요"
      right={<Pills small items={PERIODS} value={p} onChange={setP} />}>
      <div className="pos-head"><strong>{usd(last.exp)}</strong><span>{last.ym.replace('-', '년 ')}월 · 전년 대비 <Pct v={last.yoy} bold /></span></div>
      <Pills small items={[['amt', '금액'], ['yoy', '전년 대비 %']]} value={mode} onChange={setMode} />
      {mode === 'amt'
        ? <BarsChart labels={rows.map((r) => mlabel(r.ym))} values={rows.map((r) => r.exp)} unit="억$" fmt={(v) => v.toFixed(0)} />
        : <LinesChart labels={rows.map((r) => mlabel(r.ym))} series={[{ name: '수출 증가율', values: rows.map((r) => (r.yoy == null ? null : +r.yoy.toFixed(1))), color: ORANGE }]}
            refs={[{ v: 0, color: '#c9cfdd', label: '0' }]} fmt={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`} />}
    </ChartCard>
  );
}

function BalanceCard({ monthly }) {
  const [p, setP] = useState('3y');
  const rows = sliceP(monthly, p).map((m) => ({ ym: m.ym, bal: +(m.exp - m.imp).toFixed(1) }));
  const last = rows.at(-1);
  const y = last.ym.slice(0, 4);
  const ytd = monthly.filter((m) => m.ym.startsWith(y));
  const cum = ytd.reduce((a, m) => a + m.exp - m.imp, 0);
  return (
    <ChartCard title="월별 무역수지" info="수출 − 수입 (관세청 확정치). 초록은 흑자, 파랑은 적자"
      right={<Pills small items={PERIODS} value={p} onChange={setP} />}>
      <div className="stat3">
        <div><em>{monthName(last.ym)} 무역수지</em><b style={{ color: last.bal >= 0 ? GREEN : DOWN }}>{last.bal >= 0 ? '+' : ''}{last.bal.toFixed(1)}억$</b></div>
        <div><em>{y}년 누적 ({ytd.length}개월)</em><b style={{ color: cum >= 0 ? GREEN : DOWN }}>{cum >= 0 ? '+' : ''}{Math.round(cum).toLocaleString('ko-KR')}억$</b></div>
        <div><em>{monthName(last.ym)} 수입</em><b>{usd(monthly.at(-1).imp)}</b></div>
      </div>
      <BarsChart labels={rows.map((r) => mlabel(r.ym))} values={rows.map((r) => r.bal)} unit="억$" color={GREEN} fmt={(v) => v.toFixed(0)} />
    </ChartCard>
  );
}

function SemiCard({ semi, monthly }) {
  const [mode, setMode] = useState('amt'); const [p, setP] = useState('3y');
  const tot = new Map(monthly.map((m) => [m.ym, m.exp]));
  const all = semi.map((s, i) => ({ ...s, share: tot.get(s.ym) ? (s.exp / tot.get(s.ym)) * 100 : null, yoy: i >= 12 ? yoyOf(s.exp, semi[i - 12].exp) : null }));
  const rows = sliceP(all, p);
  const last = all.at(-1);
  return (
    <ChartCard title="반도체 수출" info="HS 8541(반도체 소자)·8542(집적회로) 합계. 산업부 발표 반도체 수치보다 조금 작을 수 있어요"
      right={<Pills small items={PERIODS} value={p} onChange={setP} />}>
      <div className="stat3">
        <div><em>{monthName(last.ym)} 반도체</em><b>{usd(last.exp)}</b></div>
        <div><em>전년 대비</em><b><Pct v={last.yoy} bold /></b></div>
        <div><em>전체 수출 중 비중</em><b>{last.share?.toFixed(1)}%</b></div>
      </div>
      <Pills small items={[['amt', '금액'], ['share', '비중'], ['yoy', '전년 대비 %']]} value={mode} onChange={setMode} />
      {mode === 'amt' && <BarsChart labels={rows.map((r) => mlabel(r.ym))} values={rows.map((r) => r.exp)} unit="억$" fmt={(v) => v.toFixed(0)} color="#7c5cff" />}
      {mode === 'share' && <LinesChart labels={rows.map((r) => mlabel(r.ym))} series={[{ name: '반도체 비중', values: rows.map((r) => r.share && +r.share.toFixed(1)), color: '#7c5cff' }]} fmt={(v) => `${v.toFixed(0)}%`} />}
      {mode === 'yoy' && <LinesChart labels={rows.map((r) => mlabel(r.ym))} series={[{ name: '반도체 증가율', values: rows.map((r) => (r.yoy == null ? null : +r.yoy.toFixed(1))), color: '#7c5cff' }]}
        refs={[{ v: 0, color: '#c9cfdd', label: '0' }]} fmt={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`} />}
    </ChartCard>
  );
}

function CountryMonthCard({ countries }) {
  const last = countries.at(-1), prev = countries.find((c) => c.ym === prevYear(last.ym));
  const rows = Object.entries(last.byCountry).map(([name, value]) => {
    const yoy = prev ? yoyOf(value, prev.byCountry[name]) : null;
    return { name, value, yoy, color: yoy == null ? BLUE : yoy >= 0 ? UP : DOWN };
  });
  return (
    <ChartCard title={`${monthName(last.ym)} 국가별 수출 (확정)`} info="수출 상위 12개국, 전년 같은 달 대비">
      <div className="thead"><span style={{ flex: 1 }}>국가</span><span style={{ width: 62 }}>금액</span><span style={{ width: 58 }}>전년 대비</span></div>
      <HBarList rows={rows} />
    </ChartCard>
  );
}

function TotalView() {
  const r = useApi('/api/exports');
  if (r.loading) return <div className="status">수출 데이터를 불러오고 있어요…</div>;
  if (r.data?.noKey) return <ChartCard title="수출 데이터"><Empty>공공데이터포털 인증키(DATA_GO_KR_KEY)를 설정하면 볼 수 있어요.</Empty></ChartCard>;
  const x = r.data;
  if (!x?.monthly?.length) return <div className="notice">수출 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>;
  return (
    <>
      <TenDayHero ten={x.tenDay} />
      <TenDayCountryCard ten={x.tenDay} countries={x.tenDayCountries} />
      <div className="sec-title">월별 흐름<Info text="관세청 확정치 기준" /></div>
      <MonthlyCard monthly={x.monthly} />
      <BalanceCard monthly={x.monthly} />
      <SemiCard semi={x.semi} monthly={x.monthly} />
      <CountryMonthCard countries={x.countries} />
    </>
  );
}

// ── 산업별 수출 ──
function IndustryView() {
  const r = useApi('/api/exports/industries');
  const [sel, setSel] = useState('semi');
  const [p, setP] = useState('3y');
  const inds = r.data?.industries;
  const latest = useMemo(() => {
    if (!inds) return null;
    const ym = inds[0].monthly.at(-1).ym;
    return inds.map((ind) => {
      const m = new Map(ind.monthly.map((x) => [x.ym, x.exp]));
      return { ...ind, value: m.get(ym) ?? 0, yoy: yoyOf(m.get(ym), m.get(prevYear(ym))), ym };
    }).sort((a, b) => (b.yoy ?? -999) - (a.yoy ?? -999));
  }, [inds]);
  if (r.loading) return <div className="status">산업별 수출을 불러오고 있어요… (처음엔 1분 정도 걸릴 수 있어요)</div>;
  if (r.data?.noKey) return <ChartCard title="산업별 수출"><Empty>공공데이터포털 인증키(DATA_GO_KR_KEY)를 설정하면 볼 수 있어요.</Empty></ChartCard>;
  if (!latest) return <div className="notice">산업별 수출을 불러오지 못했어요.</div>;
  const ind = inds.find((i) => i.key === sel) ?? inds[0];
  const all = ind.monthly.map((m, i) => ({ ...m, yoy: i >= 12 ? yoyOf(m.exp, ind.monthly[i - 12].exp) : null }));
  const rows = sliceP(all, p);
  const mx = Math.max(...latest.map((x) => Math.min(Math.abs(x.yoy ?? 0), 100)), 1);
  return (
    <>
      <div className="sec-title">{monthName(latest[0].ym)} 산업 성적표<Info text="관세청 품목별 확정치를 HS 코드로 묶은 값, 전년 같은 달 대비" /></div>
      <ChartCard title={`${latest[0].ym.replace('-', '년 ')}월 산업별 수출 증가율`} info="막대를 누르면 아래에서 월별 흐름을 볼 수 있어요. 막대는 ±100%에서 잘라 보여줘요">
        {latest.map((x) => {
          const v = x.yoy ?? 0, w = (Math.min(Math.abs(v), 100) / mx) * 50;
          return (
            <button key={x.key} className={`hbar${sel === x.key ? ' on' : ''}`} onClick={() => { setSel(x.key); setTimeout(() => document.getElementById('ind-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }}>
              <span className="hname">{x.name}</span>
              <span className="htrack"><i style={{ width: `${w}%`, [v >= 0 ? 'left' : 'right']: '50%', background: v >= 0 ? UP : DOWN }} /></span>
              <span className="hval" style={{ width: 54 }}>{usd(x.value)}</span>
              <span className="hval">{x.yoy == null ? '—' : <Pct v={x.yoy} bold />}{Math.abs(v) > 100 ? '›' : ''}</span>
            </button>
          );
        })}
      </ChartCard>
      <div id="ind-detail" style={{ scrollMarginTop: 12 }}>
        <ChartCard title={ind.name} info={`HS ${ind.hs.join('·')} 합계`} right={<Pills small items={PERIODS} value={p} onChange={setP} />}
          note={`HS 코드 ${ind.hs.join(', ')} 품목 수출 합계예요. 산업부 발표 분류와 범위가 달라 수치가 다를 수 있어요.`}>
          <div className="pos-head"><strong>{usd(all.at(-1).exp)}</strong><span>{all.at(-1).ym.replace('-', '년 ')}월 · 전년 대비 <Pct v={all.at(-1).yoy} bold /></span></div>
          <BarsChart labels={rows.map((r) => mlabel(r.ym))} values={rows.map((r) => r.exp)} unit="억$" fmt={(v) => (v >= 10 ? v.toFixed(0) : v.toFixed(1))} />
          <div className="sub-label">전년 대비 증가율</div>
          <LinesChart labels={rows.map((r) => mlabel(r.ym))} height={110} series={[{ name: '증가율', values: rows.map((r) => (r.yoy == null ? null : +r.yoy.toFixed(1))), color: ORANGE }]}
            refs={[{ v: 0, color: '#c9cfdd', label: '0' }]} fmt={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`} />
        </ChartCard>
      </div>
    </>
  );
}

// ── 분기 추정 ──
const krw = (v) => (v == null ? '—' : Math.abs(v) >= 1e12 ? `${(v / 1e12).toFixed(1)}조` : `${Math.round(v / 1e8).toLocaleString('ko-KR')}억`);
const qLabel = (q) => `${q.slice(0, 4)}년 ${q.slice(5, 6)}분기`;
const BANDS = [[-Infinity, -20, '-20% 이하'], [-20, -10, '-20~-10%'], [-10, 0, '-10~0%'], [0, 10, '0~10%'], [10, 20, '10~20%'], [20, 50, '20~50%'], [50, Infinity, '50% 이상']];
const SORTS = [['cap', '시총순'], ['up', '많이 느는 순'], ['down', '많이 주는 순']];

function EstRow({ r, open, onToggle }) {
  // 막대는 회사마다 전년·추정 중 큰 값 기준 (회사 간 규모 차이가 커서)
  const max = Math.max(r.prev ?? 0, r.outOfRange ? 0 : r.est ?? 0) || 1;
  const up = r.chg >= 0, c = r.outOfRange ? '#aab1c2' : up ? UP : DOWN;
  return (
    <div className="est-row">
      <button className="est-head" onClick={onToggle}>
        <span className="est-name"><b>{r.name}</b><em>{r.ind} · 상관 {r.corr == null ? '—' : r.corr.toFixed(2)}{r.corr != null && r.corr < 0.3 ? ' (약함)' : ''}</em></span>
        <span className="est-bars">
          <i className="prev" style={{ width: `${(r.prev / max) * 100}%` }} />
          {!r.outOfRange && <i className="est" style={{ width: `${(Math.min(r.est, max) / max) * 100}%`, '--c': c }} />}
        </span>
        <span className="est-val">
          {r.outOfRange ? <span className="muted">범위 초과</span> : <b style={{ color: c }}>{up ? '+' : ''}{r.chg.toFixed(1)}%</b>}
          <em>{krw(r.prev)} → {r.outOfRange ? '?' : krw(r.est)}</em>
        </span>
      </button>
      {open && (
        <div className="est-detail">
          <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>연결 품목: {r.item} (HS {r.hs.join('·')}) · 시총 {r.cap ? krw(r.cap * 1e8) : '—'}</div>
          <LinesChart labels={r.history.map((h) => h.q.slice(2))} height={150}
            series={[
              { name: '분기 매출(조원)', values: r.history.map((h) => (h.rev == null ? null : +(h.rev / 1e12).toFixed(2))), color: BLUE, width: 2 },
              { name: '품목 수출(억$)', values: r.history.map((h) => h.exp), color: ORANGE, dash: '4 3', axis: 'right' },
            ]}
            fmt={(v) => `${v.toFixed(1)}조`} fmtRight={(v) => `${v.toFixed(0)}억$`} />
          <div className="legend"><span><i style={{ background: BLUE }} />분기 매출 (DART 별도)</span><span><i style={{ background: ORANGE }} />품목 수출 (마지막 분기는 추정)</span></div>
        </div>
      )}
    </div>
  );
}

function EstimateView() {
  const r = useApi('/api/exports/estimates');
  const [sort, setSort] = useState('cap');
  const [ind, setInd] = useState('all');
  const [shown, setShown] = useState(12);
  const [open, setOpen] = useState(null);
  if (r.loading) return <div className="status">분기 추정을 계산하고 있어요… (처음엔 1분 정도 걸릴 수 있어요)</div>;
  if (r.data?.noKey) return <ChartCard title="분기 추정"><Empty>DART 인증키와 공공데이터포털 인증키가 모두 있어야 볼 수 있어요.</Empty></ChartCard>;
  const x = r.data;
  if (!x?.rows?.length) return <div className="notice">분기 추정을 불러오지 못했어요.</div>;
  const valid = x.rows.filter((v) => v.chg != null && !v.outOfRange);
  const upN = valid.filter((v) => v.chg >= 0).length, downN = valid.length - upN;
  const excluded = x.rows.length - valid.length;
  const bands = BANDS.map(([lo, hi, l]) => ({ l, n: valid.filter((v) => v.chg >= lo && v.chg < hi).length, up: lo >= 0 }));
  const bmax = Math.max(1, ...bands.map((b) => b.n));
  const reliable = valid.filter((v) => (v.corr ?? 0) >= 0.3);
  const topUp = [...reliable].sort((a, b) => b.chg - a.chg).slice(0, 5);
  const topDown = [...reliable].sort((a, b) => a.chg - b.chg).filter((v) => v.chg < 0).slice(0, 5);
  const q = +x.target.slice(5, 6), lastM = +x.lastExportMonth.slice(5, 7);
  const months = [1, 2, 3].map((i) => (q - 1) * 3 + i);
  const inds = ['all', ...new Set(x.rows.map((v) => v.ind))];
  let list = x.rows.filter((v) => v.prev != null && (ind === 'all' || v.ind === ind));
  list = sort === 'cap' ? list.sort((a, b) => (b.cap ?? 0) - (a.cap ?? 0))
    : list.filter((v) => !v.outOfRange && v.chg != null).sort((a, b) => (sort === 'up' ? b.chg - a.chg : a.chg - b.chg));
  const sumPrev = valid.filter((v) => ind === 'all' || v.ind === ind).reduce((s, v) => s + v.prev, 0);
  const sumEst = valid.filter((v) => ind === 'all' || v.ind === ind).reduce((s, v) => s + v.est, 0);
  const bt = x.backtest;
  const TopList = ({ rows }) => rows.map((v, i) => (
    <div key={v.code} className="est-top">
      <span className="mnum" style={{ background: v.chg >= 0 ? UP : DOWN }}>{i + 1}</span>
      <span className="est-name"><b>{v.name}</b><em>{v.ind}</em></span>
      <span className="est-val"><b style={{ color: v.chg >= 0 ? UP : DOWN }}>{v.chg >= 0 ? '+' : ''}{v.chg.toFixed(1)}%</b><em>{krw(v.prev)} → {krw(v.est)}</em></span>
    </div>
  ));
  return (
    <>
      <div className="ccard">
        <div className="muted" style={{ fontSize: 12 }}>수출 기반 분기 추정 · {qLabel(x.target)}</div>
        <div className="pos-head" style={{ alignItems: 'baseline' }}>
          <strong style={{ fontSize: 22 }}>{valid.length}개사 중 <span style={{ color: UP }}>{upN}곳 증가</span>, <span style={{ color: DOWN }}>{downN}곳 감소</span></strong>
        </div>
        <div className="muted" style={{ fontSize: 12 }}>{qLabel(x.target)} 추정 매출을 1년 전 같은 분기({qLabel(x.base)}) 공시 매출과 비교했어요.{excluded ? ` 범위를 벗어난 ${excluded}곳은 뺐어요.` : ''}</div>
        <div className="stepper">
          {months.map((m) => <span key={m} className={m <= lastM ? 'done' : ''}>{m <= lastM ? '✓ ' : ''}{m}월 수출</span>)}
        </div>
        <div className="ccard-note">{x.monthsIn}/3개월 반영. 남은 달은 최근 3년의 월별 비중으로 채워 추정해요. 수출 확정치는 매달 15일경 갱신돼요.</div>
      </div>

      <ChartCard title="매출 증감 분포" info="추정 매출의 전년 같은 분기 대비 변화율별 기업 수">
        {bands.map((b) => (
          <div key={b.l} className="hbar">
            <span className="hname">{b.l}</span>
            <span className="htrack"><i style={{ left: 0, width: `${(b.n / bmax) * 100}%`, background: b.up ? UP : DOWN, opacity: 0.8 }} /></span>
            <span className="hval">{b.n}곳</span>
          </div>
        ))}
      </ChartCard>

      <ChartCard title="많이 늘 것 같은 곳" info="수출과 매출의 상관이 0.3 이상인 기업 중 증가율 상위 5곳">
        <TopList rows={topUp} />
      </ChartCard>
      {topDown.length > 0 && <ChartCard title="줄 것 같은 곳" info="수출과 매출의 상관이 0.3 이상인 기업 중 감소율 상위 5곳"><TopList rows={topDown} /></ChartCard>}

      <ChartCard title="기업별 추정" info="회색 막대 = 1년 전 같은 분기 공시 매출, 빗금 막대 = 이번 분기 추정 매출 (회사마다 큰 값 기준). 행을 누르면 매출과 수출 흐름을 볼 수 있어요"
        note={`합계(범위 안 ${ind === 'all' ? '전체' : ind}): ${krw(sumPrev)} → ${krw(sumEst)} (${sumPrev ? ((sumEst / sumPrev - 1) * 100).toFixed(1) : 0}%)`}>
        <div className="pills sm" style={{ flexWrap: 'wrap', marginBottom: 6 }}>
          {inds.map((v) => <button key={v} className={ind === v ? 'on' : ''} onClick={() => { setInd(v); setShown(12); }}>{v === 'all' ? '전체' : v}</button>)}
        </div>
        <Pills small items={SORTS} value={sort} onChange={setSort} />
        {list.slice(0, shown).map((v) => <EstRow key={v.code} r={v} open={open === v.code} onToggle={() => setOpen(open === v.code ? null : v.code)} />)}
        {list.length > shown && <button className="more" onClick={() => setShown(shown + 12)}>더 보기 ({list.length - shown}곳 남음)</button>}
      </ChartCard>

      {bt && (
        <ChartCard title={`지난 분기 추정, 얼마나 맞았나 · ${qLabel(bt.q)}`} info={`${qLabel(bt.q)}도 지금처럼 앞 ${x.monthsIn}개월 수출만 보고 추정했다면 실제 공시 매출과 얼마나 달랐는지 계산했어요`}>
          <div className="stat3">
            <div><em>방향 적중</em><b>{bt.hit}/{bt.n}곳 ({Math.round((bt.hit / bt.n) * 100)}%)</b></div>
            <div><em>오차 중앙값</em><b>{bt.medianErr.toFixed(1)}%</b></div>
            <div><em>대상</em><b>{bt.n}곳</b></div>
          </div>
          <div className="sub-label">가장 잘 맞힌 곳</div>
          {bt.rows.slice(0, 3).map((v) => <div key={v.name} className="bt-row"><span>{v.name}</span><span className="muted">추정 {krw(v.est)} · 실제 {krw(v.actual)}</span><b>{v.err > 0 ? '+' : ''}{v.err.toFixed(1)}%</b></div>)}
          <div className="sub-label">가장 크게 빗나간 곳</div>
          {bt.rows.slice(-3).reverse().map((v) => <div key={v.name} className="bt-row"><span>{v.name}</span><span className="muted">추정 {krw(v.est)} · 실제 {krw(v.actual)}</span><b>{v.err > 0 ? '+' : ''}{v.err.toFixed(1)}%</b></div>)}
          <div className="ccard-note">오차 = (추정 − 실제) ÷ 실제. 방향 적중은 1년 전 같은 분기보다 늘지·줄지를 맞힌 비율이에요.</div>
        </ChartCard>
      )}

      <details className="ccard method">
        <summary>어떻게 계산하나요?</summary>
        <p><b>대상</b> 수출 품목과 매출이 직결되는 상장사 {x.rows.length}곳을 품목(HS 코드)과 직접 연결했어요. 매출은 DART 분기 별도 재무제표 기준이에요.</p>
        <p><b>분기 수출</b> 이번 분기에 나온 달의 품목 수출을, 최근 3년 같은 분기에서 그 달들이 차지한 비중으로 나눠 분기 전체를 추정해요.</p>
        <p><b>환산 비율</b> 최근 공시 4개 분기의 매출 합 ÷ 같은 기간 품목 수출 합. 추정 매출 = 추정 분기 수출 × 환산 비율.</p>
        <p><b>상관</b> 분기 매출 증가율과 품목 수출 증가율(전년 대비)의 상관계수예요. 낮을수록 수출만으로 설명하기 어려워요.</p>
        <p><b>범위</b> 전년 대비 {x.range.lo}% ~ +{x.range.hi}% 밖은 '범위 초과'로 표시하고 집계에서 빼요.</p>
        <p><b>한계</b> 품목 수출은 그 회사가 아닌 나라 전체 수출이라 점유율 변화, 해외 생산, 환율, 내수 매출은 반영되지 않아요. 투자 판단의 근거로 쓰기엔 부족한 참고 지표예요.</p>
      </details>
    </>
  );
}

export default function ExportTab() {
  const [view, setView] = useState('total');
  return (
    <div className="pad">
      <div className="eyebrow">EXPORT</div>
      <div className="page-title" style={{ marginBottom: 4 }}>한국 수출 한눈에</div>
      <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>관세청 통관 자료로 보는 수출 흐름</div>
      <div className="subtabs">{VIEWS.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
      {view === 'total' && <TotalView />}
      {view === 'industry' && <IndustryView />}
      {view === 'estimate' && <EstimateView />}
      <div className="disclaimer">출처: 관세청 수출입무역통계 (공공데이터포털), DART(분기 추정 매출). 금액은 미국 달러 기준이며 투자 권유가 아니에요.</div>
    </div>
  );
}
