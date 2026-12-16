"use client";
import React, { useMemo, useState } from 'react';
import { Pct } from './ui';
import { LinesChart, BarsChart, DivergingBars, thin } from './MarketCharts';
import useApi from '../lib/useApi';
import { UP, DOWN } from '../lib/series';
import { KOSPI_PROFIT_SAMPLE } from '../data/earningsData';

const MARKETS = [['kospi', '코스피'], ['kosdaq', '코스닥']];
const VIEWS = [['earn', '지수·이익'], ['position', '지수 위치'], ['breadth', '종목 체력'], ['sector', '섹터 흐름'], ['style', '스타일']];
const BLUE = '#2b4ae0', GRAY = '#98a1b5';

export const Pills = ({ items, value, onChange, small }) => (
  <div className={`pills${small ? ' sm' : ''}`}>{items.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>
);
export const Info = ({ text }) => <span className="info" title={text}>ⓘ</span>;
export const ChartCard = ({ title, info, right, children, note }) => (
  <div className="ccard">
    <div className="ccard-head"><div className="ccard-title">{title}{info && <Info text={info} />}</div>{right}</div>
    {children}
    {note && <div className="ccard-note">{note}</div>}
  </div>
);
export const Empty = ({ children = '표시할 자료가 아직 준비되지 않았어요.' }) => <div className="empty">{children}</div>;

// ── 계산 ──
function sma(v, n) {
  const out = new Array(v.length).fill(null); let s = 0;
  v.forEach((x, i) => { s += x; if (i >= n) s -= v[i - n]; if (i >= n - 1) out[i] = s / n; });
  return out;
}
const sinceIdx = (dates, days) => {
  if (!days) return 0;
  const cut = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const i = dates.findIndex((d) => d >= cut);
  return i < 0 ? 0 : i;
};
const short = (d, long) => (long ? d.slice(2, 7).replace('-', '.') : d.slice(5).replace('-', '.'));
const fmtIdx = (v) => v.toLocaleString('ko-KR', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const sgn = (v, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;

function useDerived(h) {
  return useMemo(() => {
    if (!h) return null;
    const { dates, closes } = h;
    const ma = sma(closes, 200);
    const disp = closes.map((c, i) => (ma[i] ? +((c / ma[i] - 1) * 100).toFixed(2) : null));
    const chg = closes.map((c, i) => (i ? ((c / closes[i - 1] - 1) * 100) : 0));
    const last = closes.length - 1;
    const y1 = sinceIdx(dates, 365);
    const high52 = Math.max(...closes.slice(y1));
    // 분기 평균 지수
    const qAvg = new Map();
    dates.forEach((d, i) => {
      const k = `${d.slice(2, 4)}.${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}Q`;
      const a = qAvg.get(k) ?? [0, 0]; a[0] += closes[i]; a[1]++; qAvg.set(k, a);
    });
    const low52 = Math.min(...closes.slice(y1));
    // 고점 대비 낙폭 (전체 이력의 누적 최고치 기준)
    let peak = -Infinity;
    const dd = closes.map((c) => { peak = Math.max(peak, c); return +((c / peak - 1) * 100).toFixed(2); });
    // 주봉: 각 주(월요일 기준)의 마지막 거래일 종가
    const wDates = [], wCloses = [];
    let wk = null;
    dates.forEach((d, i) => {
      const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
      const k = t.toISOString().slice(0, 10);
      if (k === wk) { wDates[wDates.length - 1] = d; wCloses[wCloses.length - 1] = closes[i]; }
      else { wk = k; wDates.push(d); wCloses.push(closes[i]); }
    });
    const wMa = sma(wCloses, 200);
    const wDisp = wCloses.map((c, i) => (wMa[i] ? +((c / wMa[i] - 1) * 100).toFixed(2) : null));
    return {
      dates, closes, ma, disp, chg, last, high52, low52, dd, wDates, wCloses, wMa, wDisp,
      qAvg: new Map([...qAvg].map(([k, [s, n]]) => [k, s / n])),
    };
  }, [h]);
}

// ── 카드: 지수와 200일선 ──
const PERIOD_LONG = [['1y', '1년'], ['3y', '3년'], ['5y', '5년'], ['max', '최대']];
const DAYS = { '1y': 365, '3y': 365 * 3, '5y': 365 * 5, max: 0, '2w': 14, '1m': 31, '3m': 92 };

function IndexMACard({ d, name }) {
  const [p, setP] = useState('1y');
  const from = Math.max(sinceIdx(d.dates, DAYS[p]), 0);
  const [lab, cl, ma, dp] = thin([d.dates.slice(from), d.closes.slice(from), d.ma.slice(from), d.disp.slice(from)], 420);
  const long = p !== '1y';
  const labels = lab.map((x) => short(x, long));
  const big = dp.some((v) => v != null && Math.abs(v) >= 20);
  return (
    <ChartCard title={`${name} 지수`} info="일별 종가와 200일 이동평균. 이격도 = (종가 ÷ 200일 평균 − 1) × 100"
      right={<Pills small items={PERIOD_LONG} value={p} onChange={setP} />}>
      <LinesChart labels={labels} series={[
        { name: '종가', values: cl, color: BLUE },
        { name: '200일 평균', values: ma, color: GRAY, dash: '4 3', width: 1.4 },
      ]} fmt={(v) => Math.round(v).toLocaleString('ko-KR')} />
      <div className="sub-label">200일선 이격도 (%)</div>
      <LinesChart labels={labels} height={110} series={[{ name: '이격도', values: dp, color: '#f08a5d' }]}
        refs={[{ v: 0, color: '#c9cfdd', label: '0' }, ...(big ? [{ v: 20, color: UP, label: '+20' }, { v: -20, color: DOWN, label: '−20' }] : [])]}
        fmt={(v) => `${sgn(v)}%`} />
    </ChartCard>
  );
}

// ── 카드: 지수와 큰 움직임 ──
function MovesCard({ d, name }) {
  const [p, setP] = useState('1m');
  const from = sinceIdx(d.dates, DAYS[p]);
  const idx = d.dates.map((_, i) => i).slice(from);
  const picked = idx.filter((i) => i > 0 && Math.abs(d.chg[i]) >= 3)
    .sort((a, b) => Math.abs(d.chg[b]) - Math.abs(d.chg[a])).slice(0, 7).sort((a, b) => a - b);
  const markers = picked.map((i, k) => ({ i: i - from, n: k + 1, color: d.chg[i] > 0 ? UP : DOWN }));
  return (
    <ChartCard title={`${name}${name === "코스닥" ? "과" : "와"} 큰 움직임`} info="하루 등락이 ±3% 이상인 날을 번호로 표시해요 (변동 폭이 큰 순으로 최대 7개)"
      right={<Pills small items={[['2w', '2주'], ['1m', '1개월'], ['3m', '3개월']]} value={p} onChange={setP} />}>
      <LinesChart labels={idx.map((i) => short(d.dates[i]))} series={[{ name: '종가', values: idx.map((i) => d.closes[i]), color: BLUE }]}
        markers={markers} fmt={(v) => Math.round(v).toLocaleString('ko-KR')} />
      <div className="legend"><span><i style={{ background: UP }} />하루 +3% 이상</span><span><i style={{ background: DOWN }} />하루 −3% 이상</span></div>
      {picked.length ? (
        <ul className="moves">
          {[...picked].reverse().map((i) => (
            <li key={i}>
              <span className="mnum" style={{ background: d.chg[i] > 0 ? UP : DOWN }}>{picked.indexOf(i) + 1}</span>
              <span className="mdate">{d.dates[i].replace(/-/g, '.')}</span>
              <span className="mval">{fmtIdx(d.closes[i])}</span>
              <Pct v={d.chg[i]} bold />
            </li>
          ))}
        </ul>
      ) : <Empty>이 기간에는 하루 ±3% 이상 움직인 날이 없어요.</Empty>}
    </ChartCard>
  );
}

// ── 카드: 영업이익 / 지수와 이익 (DART 실데이터, 키가 없으면 샘플) ──
const SCOPES = [['total', '전체 합계'], ['exBig2', '삼성전자·SK하이닉스 제외']];
const ProfitBadge = ({ pf, short }) => pf.sample ? <span className="sample">{short ? '이익 샘플' : '샘플'}</span> : <span className="badge-src">DART</span>;
const profitNote = (pf, name) => pf.sample
  ? (pf.noKey ? 'DART 인증키가 없어 샘플 수치를 보여줘요. .env.local에 DART_API_KEY를 넣으면 실제 공시 데이터로 바뀌어요.' : '공시 데이터를 불러오지 못해 샘플 수치를 보여줘요.')
  : `DART 공시 기준 · 현재 상장된 ${name} 12월 결산 보통주 ${pf.rows.at(-1).count}개사의 별도 영업이익 합계. 금융업(은행·증권·보험·카드 등 ${pf.finExcluded ?? 0}개사)과 상장폐지 기업은 제외`;

function ProfitCard({ pf, name, market }) {
  const [p, setP] = useState('5y'); const [s, setS] = useState('total');
  const rows = p === '5y' ? pf.rows.slice(-20) : pf.rows;
  return (
    <ChartCard title={<>{name} 기업 영업이익 <ProfitBadge pf={pf} /></>} info="상장사 분기 별도 영업이익 합계 (조원)"
      right={<Pills small items={[['5y', '5년'], ['max', '최대']]} value={p} onChange={setP} />}
      note={profitNote(pf, name)}>
      {market === 'kospi' && <Pills small items={SCOPES} value={s} onChange={setS} />}
      <BarsChart labels={rows.map((r) => r.q)} values={rows.map((r) => r[s])} unit="조" fmt={(v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1))} />
    </ChartCard>
  );
}
function IndexVsProfitCard({ d, pf, name, market }) {
  const [p, setP] = useState('5y'); const [s, setS] = useState('total');
  const all = pf.rows.filter((r) => d.qAvg.has(r.q));
  const rows = p === '5y' ? all.slice(-20) : all;
  if (!rows.length) return null;
  const last = rows.at(-1), prevY = all.find((r) => r.year === last.year - 1 && r.quarter === last.quarter);
  const yoyIdx = prevY ? (d.qAvg.get(last.q) / d.qAvg.get(prevY.q) - 1) * 100 : null;
  const yoyPro = prevY && prevY[s] > 0 ? (last[s] / prevY[s] - 1) * 100 : null;
  return (
    <ChartCard title={<>지수와 기업 이익 <ProfitBadge pf={pf} short /></>} info={`왼쪽: 분기 평균 ${name} / 오른쪽: 분기 영업이익 합계(조원)`}
      right={<Pills small items={[['5y', '5년'], ['max', '최대']]} value={p} onChange={setP} />}>
      {market === 'kospi' && <Pills small items={SCOPES} value={s} onChange={setS} />}
      {yoyIdx != null && (
        <div className="yoy"><span>{last.q} 전년 동기 대비</span><span>지수 <Pct v={yoyIdx} bold /></span>{yoyPro != null && <span>이익 <Pct v={yoyPro} bold /></span>}</div>
      )}
      <LinesChart labels={rows.map((r) => r.q)} series={[
        { name: '평균 지수', values: rows.map((r) => d.qAvg.get(r.q)), color: BLUE },
        { name: '영업이익', values: rows.map((r) => r[s]), color: '#f08a5d', axis: 'right' },
      ]} fmt={(v) => Math.round(v).toLocaleString('ko-KR')} fmtRight={(v) => `${v.toFixed(0)}조`} />
    </ChartCard>
  );
}

// ── 지수 위치 ──
function Week200Card({ d, name }) {
  const [p, setP] = useState('10y');
  const yrs = { '5y': 5, '10y': 10, max: 0 }[p];
  const from = yrs ? Math.max(0, d.wDates.findIndex((x) => x >= `${new Date().getFullYear() - yrs}${new Date().toISOString().slice(4, 10)}`)) : 0;
  const labels = d.wDates.slice(from).map((x) => short(x, true));
  const dp = d.wDisp.slice(from);
  const lastDisp = d.wDisp.at(-1);
  return (
    <ChartCard title={`${name} 200주선`} info="주간 종가와 200주(약 4년) 이동평균. 긴 추세에서 지금 지수가 얼마나 떨어져 있는지 봐요"
      right={<Pills small items={[['5y', '5년'], ['10y', '10년'], ['max', '최대']]} value={p} onChange={setP} />}>
      <div className="yoy"><span>현재 200주선 대비</span><b style={{ color: lastDisp >= 0 ? UP : DOWN }}>{sgn(lastDisp)}%</b><span>200주 평균 {Math.round(d.wMa.at(-1)).toLocaleString('ko-KR')}</span></div>
      <LinesChart labels={labels} series={[
        { name: '주간 종가', values: d.wCloses.slice(from), color: BLUE },
        { name: '200주 평균', values: d.wMa.slice(from), color: GRAY, dash: '4 3', width: 1.4 },
      ]} fmt={(v) => Math.round(v).toLocaleString('ko-KR')} />
      <div className="sub-label">200주선 이격도 (%)</div>
      <LinesChart labels={labels} height={110} series={[{ name: '이격도', values: dp, color: '#f08a5d' }]}
        refs={[{ v: 0, color: '#c9cfdd', label: '0' }]} fmt={(v) => `${sgn(v)}%`} />
    </ChartCard>
  );
}

function Histogram({ values, current, width = 5 }) {
  const lo = Math.floor(Math.min(...values) / width) * width, hi = Math.ceil(Math.max(...values) / width) * width;
  const n = Math.max(1, (hi - lo) / width);
  const bins = new Array(n).fill(0);
  values.forEach((v) => { bins[Math.min(n - 1, Math.floor((v - lo) / width))]++; });
  const cur = Math.min(n - 1, Math.floor((current - lo) / width));
  const mx = Math.max(...bins), W = 340, H = 110, b = 16, bw = W / n;
  const every = Math.max(1, Math.ceil(n / 7));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }}>
      {bins.map((c, i) => (
        <rect key={i} x={i * bw + 0.5} width={Math.max(1, bw - 1)} y={H - b - (c / mx) * (H - b - 6)} height={(c / mx) * (H - b - 6)}
          rx="1" fill={i === cur ? '#f08a5d' : '#c9d3ea'} />
      ))}
      {bins.map((_, i) => i % every === 0 && (
        <text key={i} x={i * bw} y={H - 4} fontSize="8.5" fill="#8b93a7" textAnchor={i === 0 ? 'start' : 'middle'}>{lo + i * width}%</text>
      ))}
    </svg>
  );
}

function HistoryPositionCard({ d }) {
  const [m, setM] = useState('d200');
  const src = m === 'd200' ? d.disp : d.wDisp;
  const vals = src.filter((v) => v != null);
  const cur = vals.at(-1);
  const pctl = (vals.filter((v) => v <= cur).length / vals.length) * 100;
  const sorted = [...vals].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
  const since = (m === 'd200' ? d.dates : d.wDates)[src.findIndex((v) => v != null)].slice(0, 4);
  const tone = pctl <= 20 ? ['역사적으로 낮은 편', DOWN] : pctl >= 80 ? ['역사적으로 높은 편', UP] : ['역사적 평균 범위', GRAY];
  return (
    <ChartCard title="지금 이격도는 역사적으로 어디쯤?" info="지금까지 모든 날(주)의 이격도 분포에서 현재 값이 차지하는 위치예요"
      right={<Pills small items={[['d200', '200일선'], ['w200', '200주선']]} value={m} onChange={setM} />}>
      <div className="pos-head">
        <strong style={{ color: cur >= 0 ? UP : DOWN }}>{sgn(cur)}%</strong>
        <span>{since}년 이후 <b>하위 {pctl.toFixed(0)}%</b> · <span style={{ color: tone[1], fontWeight: 700 }}>{tone[0]}</span></span>
      </div>
      <Histogram values={vals} current={cur} width={m === 'd200' ? 5 : 10} />
      <div className="legend"><span><i style={{ background: '#f08a5d' }} />현재 구간</span><span>최저 {sgn(sorted[0])}%</span><span>중앙값 {sgn(med)}%</span><span>최고 {sgn(sorted.at(-1))}%</span></div>
    </ChartCard>
  );
}

function DrawdownCard({ d, name }) {
  const [p, setP] = useState('3y');
  const from = sinceIdx(d.dates, DAYS[p]);
  const [lab, dd] = thin([d.dates.slice(from), d.dd.slice(from)], 420);
  let worst = from;
  for (let i = from; i < d.dd.length; i++) if (d.dd[i] < d.dd[worst]) worst = i;
  const ath = Math.max(...d.closes), athDate = d.dates[d.closes.indexOf(ath)];
  return (
    <ChartCard title="고점 대비 하락폭" info={`${name}${name === '코스닥' ? '이' : '가'} 이전 최고치에서 몇 % 내려와 있는지 보여줘요`}
      right={<Pills small items={PERIOD_LONG} value={p} onChange={setP} />}>
      <div className="stat3">
        <div><em>현재</em><b style={{ color: DOWN }}>{sgn(d.dd.at(-1))}%</b></div>
        <div><em>기간 중 최대 낙폭</em><b>{sgn(d.dd[worst])}%</b><span>{d.dates[worst].replace(/-/g, '.')}</span></div>
        <div><em>사상 최고치</em><b>{Math.round(ath).toLocaleString('ko-KR')}</b><span>{athDate.replace(/-/g, '.')}</span></div>
      </div>
      <LinesChart labels={lab.map((x) => short(x, p !== '1y'))} height={130} series={[{ name: '낙폭', values: dd, color: DOWN }]}
        refs={[{ v: 0, color: '#c9cfdd', label: '고점' }]} fmt={(v) => `${sgn(v)}%`} />
    </ChartCard>
  );
}

function RangeCard({ d }) {
  const cur = d.closes.at(-1);
  const rows = [['52주', 365], ['3년', 365 * 3], ['10년', 3650]].map(([l, days]) => {
    const s = d.closes.slice(sinceIdx(d.dates, days));
    const lo = Math.min(...s), hi = Math.max(...s);
    return { l, lo, hi, pos: hi > lo ? ((cur - lo) / (hi - lo)) * 100 : 50 };
  });
  const f = (v) => Math.round(v).toLocaleString('ko-KR');
  return (
    <ChartCard title="기간별 범위 안 위치" info="기간 최저(0%)~최고(100%) 사이에서 현재 지수의 위치">
      {rows.map((r) => (
        <div key={r.l} className="range">
          <div className="between"><b>{r.l}</b><span className="muted">{r.pos.toFixed(0)}% 지점</span></div>
          <div className="range-bar"><span style={{ left: `${r.pos}%` }} /></div>
          <div className="between muted" style={{ fontSize: 11 }}><span>최저 {f(r.lo)}</span><span>현재 {f(cur)}</span><span>최고 {f(r.hi)}</span></div>
        </div>
      ))}
    </ChartCard>
  );
}

function PbrCard({ d, market, name }) {
  const r = useApi(`/api/pbr?market=${market}`);
  const [p, setP] = useState('5y');
  const pb = r.data?.market === market && r.data.rows ? r.data : null;
  // 일별 PBR 추정: 그 분기 대상 회사들의 시가총액(현재값을 지수 등락으로 환산) ÷ 그 날 기준 최근 분기 말 자본총계
  const series = useMemo(() => {
    if (!pb) return null;
    const last = d.closes[d.last], out = { dates: [], vals: [] };
    let k = -1;
    d.dates.forEach((dt, i) => {
      while (k + 1 < pb.rows.length && pb.rows[k + 1].end <= dt) k++;
      if (k < 0) return;
      out.dates.push(dt); out.vals.push(+((pb.rows[k].cap * (d.closes[i] / last)) / pb.rows[k].equity).toFixed(3));
    });
    return out;
  }, [pb, d]);
  if (r.loading) return <ChartCard title={`${name} PBR`}><Empty>PBR을 계산하고 있어요… (처음엔 몇 분 걸릴 수 있어요)</Empty></ChartCard>;
  if (!pb || !series?.vals.length) {
    return <ChartCard title={`${name} PBR`}><Empty>{r.data?.noKey ? 'DART 인증키를 설정하면 PBR을 볼 수 있어요.' : 'PBR 데이터를 불러오지 못했어요.'}</Empty></ChartCard>;
  }
  const cur = series.vals.at(-1);
  const sorted = [...series.vals].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
  const pctl = (series.vals.filter((v) => v <= cur).length / series.vals.length) * 100;
  const from = sinceIdx(series.dates, DAYS[p]);
  const [lab, vals] = thin([series.dates.slice(from), series.vals.slice(from)], 420);
  const tone = pctl <= 20 ? ['역사적으로 낮은 편', DOWN] : pctl >= 80 ? ['역사적으로 높은 편', UP] : ['역사적 평균 범위', GRAY];
  return (
    <ChartCard title={<>{name} PBR <span className="badge-src">자체 계산</span></>} info="시가총액 ÷ 자본총계. 1배 미만이면 시장 전체가 장부상 순자산보다 싸게 거래된다는 뜻이에요"
      right={<Pills small items={PERIOD_LONG} value={p} onChange={setP} />}
      note={`현재 상장된 ${name} 보통주 중 자본잠식이 아닌 ${pb.rows.at(-1).count}개사 · 시가총액 ${Math.round(pb.capNow).toLocaleString('ko-KR')}조 ÷ ${pb.rows.at(-1).q} 자본총계 ${Math.round(pb.eqNow).toLocaleString('ko-KR')}조 (연결 우선). 과거 값은 지수 등락으로 시가총액을 환산한 추정치라 한국거래소 공식 PBR과 다를 수 있어요.`}>
      <div className="pos-head">
        <strong style={{ color: tone[1] }}>{cur.toFixed(2)}배</strong>
        <span>{series.dates[0].slice(0, 4)}년 이후 <b>하위 {pctl.toFixed(0)}%</b> · <span style={{ color: tone[1], fontWeight: 700 }}>{tone[0]}</span></span>
      </div>
      <LinesChart labels={lab.map((x) => short(x, p !== '1y'))} height={150} series={[{ name: 'PBR', values: vals, color: BLUE }]}
        refs={[{ v: 1, color: '#c9cfdd', label: '1배' }, { v: med, color: '#f08a5d', label: `중앙값 ${med.toFixed(2)}` }]} fmt={(v) => `${v.toFixed(2)}배`} />
      <div className="legend"><span>최저 {sorted[0].toFixed(2)}배</span><span>중앙값 {med.toFixed(2)}배</span><span>최고 {sorted.at(-1).toFixed(2)}배</span></div>
    </ChartCard>
  );
}

function PositionView({ d, name, market }) {
  return (
    <>
      <div className="sec-title">지수 위치<Info text="긴 추세·과거 분포·고점 대비로 지금 지수가 어디쯤인지 봐요" /></div>
      <Week200Card d={d} name={name} />
      <HistoryPositionCard d={d} />
      <DrawdownCard d={d} name={name} />
      <RangeCard d={d} />
      <PbrCard d={d} market={market} name={name} />
    </>
  );
}

// ── 종목 체력 ──
const BR_PERIOD = [['3m', '3개월'], ['6m', '6개월'], ['1y', '1년']];
const BR_DAYS = { '3m': 63, '6m': 126, '1y': 250 };

function AboveMACard({ b, idx, name }) {
  const [ma, setMa] = useState('200');
  const [p, setP] = useState('1y');
  const vals = ma === '200' ? b.above200 : b.above50;
  const from = Math.max(0, b.dates.length - BR_DAYS[p]);
  const cur = vals.at(-1), m1 = vals[Math.max(0, vals.length - 22)];
  const zone = cur <= 20 ? ['대부분 종목이 약세 (과매도권)', DOWN] : cur >= 80 ? ['대부분 종목이 강세 (과열권)', UP] : cur >= 50 ? ['절반 이상이 상승 추세', UP] : ['절반 이상이 하락 추세', DOWN];
  return (
    <ChartCard title={`${ma}일선 위 종목 비율`} info={`각 종목 종가가 자기 ${ma}일 이동평균보다 위에 있는 종목의 비율이에요. 지수가 올라도 이 비율이 낮으면 소수 대형주만 오르는 장이에요`}
      right={<Pills small items={[['200', '200일'], ['50', '50일']]} value={ma} onChange={setMa} />}>
      <div className="pos-head">
        <strong style={{ color: zone[1] }}>{cur?.toFixed(1)}%</strong>
        <span>1개월 전 {m1?.toFixed(1)}% · <span style={{ color: zone[1], fontWeight: 700 }}>{zone[0]}</span></span>
      </div>
      <Pills small items={BR_PERIOD} value={p} onChange={setP} />
      <LinesChart labels={b.dates.slice(from).map((x) => short(x))} series={[
        { name: '비율', values: vals.slice(from), color: '#f08a5d' },
        { name: name, values: b.dates.slice(from).map((x) => idx.get(x) ?? null), color: GRAY, axis: 'right', width: 1.3 },
      ]} refs={[{ v: 50, color: '#c9cfdd', label: '50%' }]} fmt={(v) => `${v.toFixed(0)}%`} fmtRight={(v) => Math.round(v).toLocaleString('ko-KR')} />
    </ChartCard>
  );
}

function AdvDecCard({ b, idx, name }) {
  const [p, setP] = useState('6m');
  const L = b.dates.length - 1, tot = b.adv[L] + b.dec[L] + b.unch[L] || 1;
  const from = Math.max(0, b.dates.length - BR_DAYS[p]);
  const base = b.adl[from];
  return (
    <ChartCard title="상승·하락 종목" info="오늘 오른 종목과 내린 종목 수, 그리고 (상승 − 하락) 종목 수를 날마다 누적한 등락선이에요"
      right={<Pills small items={BR_PERIOD} value={p} onChange={setP} />}>
      <div className="adbar">
        <span style={{ flex: b.adv[L], background: UP }} /><span style={{ flex: b.unch[L], background: '#c9cfdd' }} /><span style={{ flex: b.dec[L], background: DOWN }} />
      </div>
      <div className="between" style={{ fontSize: 12 }}>
        <span style={{ color: UP, fontWeight: 700 }}>상승 {b.adv[L]}</span><span className="muted">보합 {b.unch[L]}</span><span style={{ color: DOWN, fontWeight: 700 }}>하락 {b.dec[L]}</span>
      </div>
      <div className="muted" style={{ fontSize: 11 }}>오늘 상승 비율 {((b.adv[L] / tot) * 100).toFixed(0)}% · {b.dates[L].replace(/-/g, '.')} 기준</div>
      <div className="sub-label">누적 등락선 (기간 시작 = 0)</div>
      <LinesChart labels={b.dates.slice(from).map((x) => short(x))} height={140} series={[
        { name: '등락선', values: b.adl.slice(from).map((v) => v - base), color: '#7c5cff' },
        { name, values: b.dates.slice(from).map((x) => idx.get(x) ?? null), color: GRAY, axis: 'right', width: 1.3 },
      ]} fmt={(v) => Math.round(v).toLocaleString('ko-KR')} fmtRight={(v) => Math.round(v).toLocaleString('ko-KR')} />
    </ChartCard>
  );
}

function HighLowCard({ b }) {
  const [p, setP] = useState('3m');
  const from = Math.max(0, b.dates.length - BR_DAYS[p]);
  const L = b.dates.length - 1;
  const sum = (a) => a.slice(-22).reduce((x, y) => x + y, 0);
  return (
    <ChartCard title="52주 신고가·신저가 종목" info="그날 종가가 직전 52주 최고가를 넘은(신고가) 종목과 최저가를 깬(신저가) 종목 수예요"
      right={<Pills small items={BR_PERIOD} value={p} onChange={setP} />}>
      <div className="stat3">
        <div><em>오늘 신고가</em><b style={{ color: UP }}>{b.highs[L]}</b></div>
        <div><em>오늘 신저가</em><b style={{ color: DOWN }}>{b.lows[L]}</b></div>
        <div><em>최근 1개월 합계</em><b>{sum(b.highs)} / {sum(b.lows)}</b><span>신고가 / 신저가</span></div>
      </div>
      <DivergingBars labels={b.dates.slice(from).map((x) => short(x))} up={b.highs.slice(from)} down={b.lows.slice(from)} upName="신고가" downName="신저가" />
    </ChartCard>
  );
}

function BigCapsCard({ b }) {
  const [all, setAll] = useState(false);
  const rows = all ? b.stocks : b.stocks.slice(0, 10);
  return (
    <ChartCard title="시가총액 상위 종목 상태" info="오늘 등락률, 200일선 위·아래, 52주 고점 대비 하락폭">
      <div className="thead"><span style={{ flex: 1 }}>종목</span><span>등락</span><span>200일선</span><span>고점 대비</span></div>
      {rows.map((s) => (
        <div key={s.code} className="row" style={{ fontSize: 13 }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
          <span className="num"><Pct v={s.chg} /></span>
          <span className="num" style={{ color: s.above200 == null ? GRAY : s.above200 ? UP : DOWN, fontWeight: 600 }}>{s.above200 == null ? '—' : s.above200 ? '위' : '아래'}</span>
          <span className="num muted">{s.fromHigh.toFixed(0)}%</span>
        </div>
      ))}
      <button className="more" onClick={() => setAll(!all)}>{all ? '접기' : `전체 ${b.stocks.length}종목 보기`}</button>
    </ChartCard>
  );
}

function BreadthView({ market, d, name }) {
  const br = useApi(`/api/breadth?market=${market}`);
  const idx = useMemo(() => new Map(d.dates.map((x, i) => [x, d.closes[i]])), [d]);
  const b = br.data?.market === market ? br.data : null;
  return (
    <>
      <div className="sec-title">종목 체력<Info text="지수 하나가 아니라 종목 다수가 함께 오르고 있는지 봐요" /></div>
      {br.loading && <div className="status">종목별 시세를 모아 계산하고 있어요… (처음엔 10초 정도 걸려요)</div>}
      {!br.loading && !b && <div className="notice">종목 시세를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>}
      {b && (
        <>
          <div className="muted" style={{ fontSize: 11, marginBottom: 10 }}>{name} 시가총액 상위 {b.used}개 보통주 기준 (ETF·우선주 제외) · 출처: 네이버 금융</div>
          <AboveMACard b={b} idx={idx} name={name} />
          <AdvDecCard b={b} idx={idx} name={name} />
          <HighLowCard b={b} />
          <BigCapsCard b={b} />
        </>
      )}
    </>
  );
}

// ── 섹터 흐름 ──
const SEC_PERIOD = [['1d', '1일'], ['1w', '1주'], ['1m', '1개월'], ['3m', '3개월'], ['1y', '1년']];
const SEC_COLORS = ['#2b4ae0', '#f08a5d', '#12a5e6', '#7c5cff', '#e5a50a', '#2fb380', '#e5484d', '#98a1b5'];

function SectorRankCard({ s, sel, onSel }) {
  const [p, setP] = useState('1m');
  const [all, setAll] = useState(false);
  const list = (all ? s.sectors : s.sectors.slice(0, 15)).slice().sort((a, b) => b.ret[p] - a.ret[p]);
  const mx = Math.max(1, ...list.map((x) => Math.abs(x.ret[p])), Math.abs(s.total.ret[p]));
  return (
    <ChartCard title="섹터 수익률 순위" info="업종별 시가총액 가중 수익률이에요. 막대를 누르면 아래에서 자세히 볼 수 있어요"
      right={<Pills small items={SEC_PERIOD} value={p} onChange={setP} />}>
      <div className="hbar total"><span className="hname">전체 평균</span><span className="htrack">
        <i style={{ width: `${(Math.abs(s.total.ret[p]) / mx) * 50}%`, [s.total.ret[p] >= 0 ? 'left' : 'right']: '50%', background: GRAY }} /></span>
        <span className="hval"><Pct v={s.total.ret[p]} bold /></span></div>
      {list.map((x) => (
        <button key={x.name} className={`hbar${sel === x.name ? ' on' : ''}`} onClick={() => onSel(x.name)}>
          <span className="hname">{x.name}<em>{x.count}</em></span>
          <span className="htrack"><i style={{ width: `${(Math.abs(x.ret[p]) / mx) * 50}%`, [x.ret[p] >= 0 ? 'left' : 'right']: '50%', background: x.ret[p] >= 0 ? UP : DOWN }} /></span>
          <span className="hval"><Pct v={x.ret[p]} bold /></span>
        </button>
      ))}
      <button className="more" onClick={() => setAll(!all)}>{all ? '시가총액 상위 15개만 보기' : `전체 ${s.sectors.length}개 업종 보기`}</button>
    </ChartCard>
  );
}

function SectorShareCard({ s }) {
  const top = s.sectors.slice(0, 7);
  const rest = (k) => Math.max(0, 100 - top.reduce((a, x) => a + x[k], 0));
  const bar = (k) => (
    <div className="sharebar">
      {top.map((x, i) => <span key={x.name} style={{ flex: x[k], background: SEC_COLORS[i] }} title={`${x.name} ${x[k]}%`} />)}
      <span style={{ flex: rest(k), background: '#e3e7f0' }} />
    </div>
  );
  return (
    <ChartCard title="시가총액 비중 변화" info="분석 대상 종목 전체 시가총액에서 업종이 차지하는 비중 (1년 전 → 현재)">
      <div className="sub-label">1년 전</div>{bar('shareStart')}
      <div className="sub-label">현재</div>{bar('shareNow')}
      <div style={{ marginTop: 4 }}>
        {[...top.map((x, i) => ({ ...x, c: SEC_COLORS[i] })), { name: '그 외', shareStart: rest('shareStart'), shareNow: rest('shareNow'), c: '#e3e7f0' }].map((x) => {
          const dlt = x.shareNow - x.shareStart;
          return (
            <div key={x.name} className="row" style={{ fontSize: 13 }}>
              <span className="dot" style={{ background: x.c }} /><span style={{ flex: 1 }}>{x.name}</span>
              <span className="num muted">{x.shareStart.toFixed(1)}%</span><span className="num" style={{ fontWeight: 700 }}>{x.shareNow.toFixed(1)}%</span>
              <span className="num" style={{ color: dlt >= 0 ? UP : DOWN }}>{dlt >= 0 ? '+' : ''}{dlt.toFixed(1)}p</span>
            </div>
          );
        })}
      </div>
    </ChartCard>
  );
}

function SectorDetailCard({ s, sec }) {
  const [p, setP] = useState('6m');
  const from = Math.max(0, s.dates.length - BR_DAYS[p]);
  const rebase = (a) => a.slice(from).map((v) => +((v / a[from]) * 100).toFixed(2));
  const secR = rebase(sec.series), allR = rebase(s.total.series);
  const diff = secR.at(-1) - allR.at(-1);
  return (
    <ChartCard title={sec.name} info="업종 지수와 전체 평균을 기간 시작 = 100으로 맞춰 비교해요"
      right={<Pills small items={BR_PERIOD} value={p} onChange={setP} />}>
      <div className="stat3">
        <div><em>시가총액</em><b>{sec.cap.toLocaleString('ko-KR')}조</b><span>{sec.count}종목 · 비중 {sec.shareNow.toFixed(1)}%</span></div>
        <div><em>기간 수익률</em><b style={{ color: secR.at(-1) >= 100 ? UP : DOWN }}>{sgn(secR.at(-1) - 100)}%</b><span>전체 {sgn(allR.at(-1) - 100)}%</span></div>
        <div><em>전체 대비</em><b style={{ color: diff >= 0 ? UP : DOWN }}>{sgn(diff)}%p</b><span>{diff >= 0 ? '시장보다 강함' : '시장보다 약함'}</span></div>
      </div>
      <LinesChart labels={s.dates.slice(from).map((x) => short(x))} series={[
        { name: sec.name, values: secR, color: BLUE },
        { name: '전체', values: allR, color: GRAY, dash: '4 3', width: 1.4 },
      ]} refs={[{ v: 100, color: '#c9cfdd', label: '시작' }]} fmt={(v) => v.toFixed(0)} />
      <div className="thead" style={{ marginTop: 4 }}><span style={{ flex: 1 }}>구성 종목</span><span>업종 내</span><span>오늘</span><span>1개월</span></div>
      {sec.members.map((m) => (
        <div key={m.code} className="row" style={{ fontSize: 13 }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
          <span className="num muted">{m.weight.toFixed(0)}%</span>
          <span className="num">{m.chg == null ? '—' : <Pct v={m.chg} />}</span>
          <span className="num">{m.ret1m == null ? '—' : <Pct v={m.ret1m} />}</span>
        </div>
      ))}
    </ChartCard>
  );
}

function SectorView({ market, name }) {
  const r = useApi(`/api/sectors?market=${market}`);
  const s = r.data?.market === market ? r.data : null;
  const [sel, setSel] = useState(null);
  const sec = s && (s.sectors.find((x) => x.name === sel) ?? s.sectors[0]);
  const pick = (n) => { setSel(n); setTimeout(() => document.getElementById('sector-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  return (
    <>
      <div className="sec-title">섹터 흐름<Info text="어느 업종으로 돈이 몰리고 빠지는지 봐요" /></div>
      {r.loading && <div className="status">업종별로 종목을 묶어 계산하고 있어요… (처음엔 20초 정도 걸려요)</div>}
      {!r.loading && !s && <div className="notice">업종 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>}
      {s && (
        <>
          <div className="muted" style={{ fontSize: 11, marginBottom: 10 }}>{name} 시가총액 상위 {s.universe}개 보통주 · 네이버 업종 분류 {s.sectors.length}개 · 출처: 네이버 금융</div>
          <SectorRankCard s={s} sel={sec?.name} onSel={pick} />
          <SectorShareCard s={s} />
          <div id="sector-detail" style={{ scrollMarginTop: 12 }}>{sec && <SectorDetailCard key={sec.name} s={s} sec={sec} />}</div>
        </>
      )}
    </>
  );
}

// ── 스타일 ──
const ST_PERIOD = [['1w', '1주'], ['1m', '1개월'], ['3m', '3개월'], ['6m', '6개월'], ['1y', '1년']];

function StyleRankCard({ s, p, setP, sel, onSel }) {
  const list = s.styles.filter((x) => x.available && x.ret[p] != null).slice().sort((a, b) => b.ret[p] - a.ret[p]);
  const tot = s.total.ret[p];
  const mx = Math.max(1, ...list.map((x) => Math.abs(x.ret[p])), Math.abs(tot ?? 0));
  return (
    <ChartCard title="스타일 수익률 순위" info="스타일마다 조건에 맞는 상위 20% 종목을 동일 비중으로 담은 포트폴리오 수익률. 막대를 누르면 아래에서 자세히 볼 수 있어요"
      right={<Pills small items={ST_PERIOD} value={p} onChange={setP} />}>
      <div className="hbar total"><span className="hname">전체 평균</span><span className="htrack">
        <i style={{ width: `${(Math.abs(tot) / mx) * 50}%`, [tot >= 0 ? 'left' : 'right']: '50%', background: GRAY }} /></span>
        <span className="hval"><Pct v={tot} bold /></span></div>
      {list.map((x) => {
        const ex = x.ret[p] - tot;
        return (
          <button key={x.key} className={`hbar${sel === x.key ? ' on' : ''}`} onClick={() => onSel(x.key)}>
            <span className="hname">{x.name}</span>
            <span className="htrack"><i style={{ width: `${(Math.abs(x.ret[p]) / mx) * 50}%`, [x.ret[p] >= 0 ? 'left' : 'right']: '50%', background: x.ret[p] >= 0 ? UP : DOWN }} /></span>
            <span className="hval" style={{ width: 58 }}><Pct v={x.ret[p]} bold /></span>
            <span className="hval" style={{ width: 52, fontSize: 11 }}>{ex >= 0 ? '+' : ''}{ex.toFixed(1)}%p</span>
          </button>
        );
      })}
      <div className="ccard-note">오른쪽 %p는 전체 평균(대상 종목 동일 비중)보다 얼마나 잘했는지예요.</div>
    </ChartCard>
  );
}

function StyleMapCard({ s }) {
  // 단기(1개월) vs 중기(6개월) 초과수익으로 스타일의 흐름 방향을 본다
  const rows = s.styles.filter((x) => x.available && x.ret['1m'] != null && x.ret['6m'] != null)
    .map((x) => ({ ...x, a: x.ret['1m'] - s.total.ret['1m'], b: x.ret['6m'] - s.total.ret['6m'] }));
  const tag = (r) => (r.a >= 0 && r.b >= 0 ? ['강세 지속', UP] : r.a >= 0 ? ['반등 중', '#f08a5d'] : r.b >= 0 ? ['힘 빠지는 중', '#6aa3f5'] : ['약세 지속', DOWN]);
  return (
    <ChartCard title="스타일 흐름 방향" info="최근 1개월과 6개월의 전체 평균 대비 초과수익을 함께 봐요">
      <div className="thead"><span style={{ flex: 1 }}>스타일</span><span style={{ width: 58, textAlign: 'right' }}>1개월</span><span style={{ width: 58, textAlign: 'right' }}>6개월</span><span style={{ width: 78, textAlign: 'right' }}>상태</span></div>
      {rows.sort((x, y) => y.a - x.a).map((r) => { const [t, c] = tag(r); return (
        <div key={r.key} className="row" style={{ display: 'flex', alignItems: 'center', padding: '7px 0', fontSize: 13 }}>
          <span style={{ flex: 1, fontWeight: 600 }}>{r.name}</span>
          <span style={{ width: 58, textAlign: 'right' }}>{r.a >= 0 ? '+' : ''}{r.a.toFixed(1)}%p</span>
          <span style={{ width: 58, textAlign: 'right' }}>{r.b >= 0 ? '+' : ''}{r.b.toFixed(1)}%p</span>
          <span style={{ width: 78, textAlign: 'right', color: c, fontWeight: 700, fontSize: 12 }}>{t}</span>
        </div>
      ); })}
    </ChartCard>
  );
}

function StyleDetailCard({ s, st }) {
  const rel = st.series.map((v, i) => +((v / s.total.series[i]) * 100).toFixed(2));
  const [L, A, B, R] = thin([s.dates, st.series, s.total.series, rel], 300);
  return (
    <ChartCard title={`${st.name} 스타일`} info={st.desc} note={`지금 담긴 종목은 ${s.rebalanceDay}에 고른 ${st.count}개예요. 매달 첫 거래일에 다시 골라요.`}>
      <div className="stat3">
        <div><em>1개월</em><b><Pct v={st.ret['1m']} bold /></b></div>
        <div><em>6개월</em><b><Pct v={st.ret['6m']} bold /></b></div>
        <div><em>1년</em><b>{st.ret['1y'] == null ? '—' : <Pct v={st.ret['1y']} bold />}</b></div>
      </div>
      <LinesChart labels={L.map((d) => d.slice(2, 7).replace('-', '.'))}
        series={[{ name: st.name, values: A, color: BLUE, width: 2 }, { name: '전체 평균', values: B, color: GRAY }]}
        refs={[{ v: 100, color: '#c9cfdd', label: '100' }]} fmt={(v) => v.toFixed(1)} />
      <div className="sub-label">전체 평균 대비 상대 강도 (오르면 이 스타일이 앞서는 중)</div>
      <LinesChart labels={L.map((d) => d.slice(2, 7).replace('-', '.'))} height={110}
        series={[{ name: '상대 강도', values: R, color: '#7c5cff' }]} refs={[{ v: 100, color: '#c9cfdd', label: '100' }]} fmt={(v) => v.toFixed(1)} />
      <div className="sub-label">지금 담긴 종목 (시가총액 상위 12개)</div>
      <div className="thead"><span style={{ flex: 1 }}>종목</span><span style={{ width: 70, textAlign: 'right' }}>시총</span><span style={{ width: 64, textAlign: 'right' }}>1개월</span></div>
      {st.members.map((m) => (
        <div key={m.code} className="row" style={{ display: 'flex', alignItems: 'center', padding: '6px 0', fontSize: 13 }}>
          <span style={{ flex: 1 }}>{m.name}</span>
          <span className="muted" style={{ width: 70, textAlign: 'right', fontSize: 12 }}>{m.cap.toFixed(1)}조</span>
          <span style={{ width: 64, textAlign: 'right' }}>{m.ret1m == null ? '—' : <Pct v={m.ret1m} />}</span>
        </div>
      ))}
    </ChartCard>
  );
}

function StyleView({ market, name }) {
  const r = useApi(`/api/styles?market=${market}`);
  const s = r.data?.market === market ? r.data : null;
  const [p, setP] = useState('1m');
  const [sel, setSel] = useState(null);
  const st = s && (s.styles.find((x) => x.key === sel) ?? [...s.styles].filter((x) => x.available).sort((a, b) => b.ret['1m'] - a.ret['1m'])[0]);
  const pick = (k) => { setSel(k); setTimeout(() => document.getElementById('style-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  return (
    <>
      <div className="sec-title">스타일<Info text="시장이 지금 어떤 성격의 종목(대형·중소형, 모멘텀, 가치, 퀄리티 등)을 사는지 봐요" /></div>
      {r.loading && <div className="status">스타일별 포트폴리오를 계산하고 있어요… (처음엔 20초 정도 걸려요)</div>}
      {!r.loading && !s && <div className="notice">스타일 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>}
      {s && (
        <>
          <div className="muted" style={{ fontSize: 11, marginBottom: 10 }}>{name} 시가총액 상위 {s.universe}개 보통주 · 재무는 {s.fundQuarter ?? '—'} 공시까지 · 출처: 네이버 금융, DART</div>
          <StyleRankCard s={s} p={p} setP={setP} sel={st?.key} onSel={pick} />
          <StyleMapCard s={s} />
          <div id="style-detail" style={{ scrollMarginTop: 12 }}>{st && <StyleDetailCard key={st.key} s={s} st={st} />}</div>
          <details className="ccard method">
            <summary>어떻게 계산하나요?</summary>
            {s.styles.map((x) => <p key={x.key}><b>{x.name}</b> {x.desc}</p>)}
            <p>매달 첫 거래일 종가로 종목을 고르고 다음 날부터 동일 비중으로 보유한다고 보고 일별 수익률을 이어 붙였어요. 재무 자료는 분기 말 45일 뒤(사업보고서는 90일 뒤)부터 쓴 것으로 봐서, 그때 알 수 없던 정보는 쓰지 않아요.</p>
            <p>상장주식수는 지금 값으로 고정해 시가총액을 계산해요. 거래 비용은 반영하지 않았어요.</p>
          </details>
        </>
      )}
    </>
  );
}

// 시가총액 상위 10개: 시장 전체 시총에서 차지하는 비중과 함께. 누르면 기업 상세로 간다
function CapTopCard({ market, name, onPick }) {
  const r = useApi('/api/stocks');
  const mk = market === 'kosdaq' ? 'KOSDAQ' : 'KOSPI';
  const list = (r.data?.stocks ?? []).filter((s) => s.market === mk);
  const total = list.reduce((a, s) => a + s.cap, 0);
  const top = list.slice(0, 10);
  const share = top.reduce((a, s) => a + s.cap, 0) / (total || 1) * 100;
  return (
    <ChartCard title={`${name} 시가총액 상위`} info="보통주 기준. 비중은 시장 전체 시가총액에서 차지하는 몫이에요. 누르면 기업 상세로 가요"
      note={top.length ? `상위 10개가 ${name} 시가총액의 ${share.toFixed(1)}%를 차지해요.` : undefined}>
      {r.loading && <div className="status">종목 목록을 불러오고 있어요…</div>}
      {!r.loading && !top.length && <Empty />}
      {top.map((s, i) => (
        <button key={s.code} className="co-row" onClick={() => onPick?.(s)}>
          <span className="co-rank">{i + 1}</span>
          <span className="co-name"><b>{s.name}</b><em>{s.industry ?? s.code} · 비중 {(s.cap / (total || 1) * 100).toFixed(1)}%</em></span>
          <span className="co-num"><b>{s.close.toLocaleString('ko-KR')}원</b><Pct v={s.chg} /></span>
        </button>
      ))}
    </ChartCard>
  );
}

export default function MarketTab({ initialView = 'earn', onPick }) {
  const [market, setMarket] = useState('kospi');
  const [view, setView] = useState(initialView);
  const h = useApi(`/api/index-history?market=${market}`, 60000);
  const d = useDerived(h.data);
  const name = market === 'kospi' ? '코스피' : '코스닥';
  const loaded = d && h.data?.market === market;
  const er = useApi(`/api/earnings?market=${market}`);
  // DART 실데이터 → 없으면 코스피만 샘플로 폴백
  const pf = er.data?.market === market && er.data.rows?.length ? { rows: er.data.rows, sample: false, finExcluded: er.data.finExcluded }
    : !er.loading && market === 'kospi' ? { rows: KOSPI_PROFIT_SAMPLE, sample: true, noKey: !!er.data?.noKey } : null;
  const kpis = loaded ? [
    { label: `${name} 지수`, value: fmtIdx(d.closes[d.last]), sub: <Pct v={d.chg[d.last]} bold /> },
    { label: '200일선 대비 이격도', value: `${sgn(d.disp[d.last])}%`, sub: <span className="muted">200일 평균 {Math.round(d.ma[d.last]).toLocaleString('ko-KR')}</span> },
    { label: '52주 고점 대비', value: `${sgn((d.closes[d.last] / d.high52 - 1) * 100)}%`, sub: <span className="muted">고점 {Math.round(d.high52).toLocaleString('ko-KR')}</span> },
    pf
      ? { label: '최근 분기 영업이익', value: `${pf.rows.at(-1).total.toFixed(1)}조`, sub: pf.sample ? <span className="sample">샘플 · {pf.rows.at(-1).q}</span> : <span className="muted">{pf.rows.at(-1).q} · DART 별도</span> }
      : { label: '최근 분기 영업이익', value: '—', sub: <span className="muted">{er.loading ? '불러오는 중' : '데이터 없음'}</span> },
  ] : null;

  return (
    <div className="pad">
      <div className="eyebrow">MARKET</div>
      <div className="page-title" style={{ marginBottom: 4 }}>국내 증시 한눈에</div>
      <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>지수 흐름과 기업 이익으로 보는 한국 주식시장</div>

      <Pills items={MARKETS} value={market} onChange={setMarket} />
      <div className="subtabs">{VIEWS.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>

      {h.loading && <div className="status">최신 지표를 불러오고 있어요…</div>}
      {!h.loading && h.error && <div className="notice">지수 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>}

      <div className="kpis">
        {(kpis ?? [0, 1, 2, 3].map(() => ({ label: '', value: '—', sub: '' }))).map((k, i) => (
          <div key={i} className="kpi"><em>{k.label || ' '}</em><strong>{k.value}</strong><span>{k.sub}</span></div>
        ))}
      </div>

      {view === 'earn' && (
        <>
          <div className="sec-title">지수와 이익<Info text="지수가 기업 이익과 함께 움직이는지 살펴봐요" /></div>
          {loaded ? (
            <>
              <IndexMACard d={d} name={name} />
              <MovesCard d={d} name={name} />
              <CapTopCard market={market} name={name} onPick={onPick} />
              {pf ? (<><ProfitCard pf={pf} name={name} market={market} /><IndexVsProfitCard d={d} pf={pf} name={name} market={market} /></>) : (
                <ChartCard title={`${name} 기업 영업이익`}><Empty>{er.loading ? '공시 데이터를 불러오고 있어요… (처음엔 1~2분 걸릴 수 있어요)' : 'DART 인증키를 설정하면 코스닥 영업이익도 볼 수 있어요.'}</Empty></ChartCard>
              )}
            </>
          ) : !h.loading && <ChartCard title={`${name} 지수`}><Empty /></ChartCard>}
        </>
      )}
      {view === 'position' && (loaded ? <PositionView d={d} name={name} market={market} /> : !h.loading && <ChartCard title="지수 위치"><Empty /></ChartCard>)}
      {view === 'breadth' && (loaded ? <BreadthView market={market} d={d} name={name} /> : !h.loading && <ChartCard title="종목 체력"><Empty /></ChartCard>)}
      {view === 'sector' && <SectorView key={market} market={market} name={name} />}
      {view === 'style' && <StyleView key={market} market={market} name={name} />}
      <div className="disclaimer">시세 출처: 네이버 금융(현재 지수·최근 60일), Yahoo Finance(과거 지수). 투자 판단의 참고 자료이며 투자 권유가 아니에요.</div>
    </div>
  );
}
