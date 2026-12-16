"use client";
import React, { useEffect, useMemo, useState } from 'react';
import useBackLayer from '../lib/useBackLayer';
import { Back, Pct } from './ui';
import { LinesChart, BarsChart, thin } from './MarketCharts';
import { Pills, Info, ChartCard, Empty } from './MarketTab';
import useApi from '../lib/useApi';
import { UP, DOWN } from '../lib/series';

const BLUE = '#2b4ae0', ORANGE = '#f08a5d', GRAY = '#98a1b5', PURPLE = '#7c5cff';
const RECENT_KEY = 'herencia:recent-companies';

// ── 형식 ──
const won = (v) => (v == null ? '—' : Math.abs(v) >= 1e12 ? `${(v / 1e12).toFixed(Math.abs(v) >= 1e14 ? 0 : 1)}조` : `${Math.round(v / 1e8).toLocaleString('ko-KR')}억`);
const capWon = (eok) => won(eok * 1e8); // 억원 → 표시
const sgn = (v, d = 1) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
const yoy = (a, b) => (a != null && b != null && b > 0 ? (a / b - 1) * 100 : null);
const qShort = (q) => `${q.slice(2, 4)}.${q.slice(5)}`; // 2026.3Q → 26.3Q
const qLabel = (q) => `${q.slice(0, 4)}년 ${q.slice(5, 6)}분기`;
const sma = (v, n) => v.map((_, i) => (i < n - 1 ? null : v.slice(i - n + 1, i + 1).reduce((s, x) => s + x, 0) / n));
const sinceIdx = (dates, days) => {
  if (!days) return 0;
  const cut = new Date(new Date(dates.at(-1)).getTime() - days * 86400000).toISOString().slice(0, 10);
  const i = dates.findIndex((d) => d >= cut);
  return i < 0 ? 0 : i;
};
const pctile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))))];

function useRecent() {
  const [recent, setRecent] = useState([]);
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')); } catch { /* 무시 */ } }, []);
  const push = (c) => setRecent((r) => {
    const next = [{ code: c.code, name: c.name }, ...r.filter((x) => x.code !== c.code)].slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* 무시 */ }
    return next;
  });
  const clear = () => { setRecent([]); try { localStorage.removeItem(RECENT_KEY); } catch { /* 무시 */ } };
  return { recent, push, clear };
}

// ── 첫 화면 ──
function StockRow({ s, onPick, i }) {
  return (
    <button className="co-row" onClick={() => onPick(s)}>
      {i != null && <span className="co-rank">{i + 1}</span>}
      <span className="co-name"><b>{s.name}</b><em>{s.code} · {s.market === 'KOSPI' ? '코스피' : '코스닥'}{s.industry ? ` · ${s.industry}` : ''}</em></span>
      <span className="co-num"><b>{s.close.toLocaleString('ko-KR')}원</b><Pct v={s.chg} /></span>
    </button>
  );
}

function Landing({ onPick, onTheme, recent, clearRecent }) {
  const r = useApi('/api/stocks');
  const [q, setQ] = useState('');
  const [mover, setMover] = useState('up');
  const stocks = r.data?.stocks ?? [];
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return stocks.filter((x) => x.name.toLowerCase().includes(s) || x.code.includes(s))
      .sort((a, b) => (b.name.toLowerCase().startsWith(s) - a.name.toLowerCase().startsWith(s)) || b.cap - a.cap).slice(0, 15);
  }, [q, stocks]);
  const th = useApi(q ? '/api/themes' : null);
  const themeHits = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? (th.data?.themes ?? []).filter((t) => t.name.toLowerCase().includes(k)).sort((a, b) => b.count - a.count).slice(0, 5) : [];
  }, [q, th.data]);
  const big = stocks.filter((s) => s.cap >= 10000); // 시총 1조 이상
  const movers = [...big].sort((a, b) => (mover === 'up' ? b.chg - a.chg : a.chg - b.chg)).slice(0, 7);
  return (
    <div className="pad">
      <div className="eyebrow">COMPANY</div>
      <div className="page-title" style={{ marginBottom: 4 }}>어느 기업이 궁금하세요?</div>
      <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>코스피·코스닥 {stocks.length ? stocks.length.toLocaleString('ko-KR') : ''}개 보통주 · 시세, 분기 실적, PBR, 수출</div>
      <div className="co-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8b93a7" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="기업명, 종목코드 또는 테마" aria-label="기업 검색" autoFocus />
        {q && <button onClick={() => setQ('')} aria-label="지우기">×</button>}
      </div>
      {q ? (
        <div className="ccard" style={{ marginTop: 8 }}>
          {themeHits.map((t) => (
            <button key={t.no} className="co-row" onClick={() => onTheme(t)}>
              <span className="co-name"><b>🏷️ {t.name}</b><em>테마 · {t.count}개 · {t.top.join(', ')}</em></span>
              <span className="co-num"><Pct v={t.d1} /></span>
            </button>
          ))}
          {r.loading ? <div className="status">종목 목록을 불러오고 있어요…</div>
            : hits.length ? hits.map((s) => <StockRow key={s.code} s={s} onPick={onPick} />) : !themeHits.length && <Empty>검색 결과가 없어요.</Empty>}
        </div>
      ) : (
        <>
          {recent.length > 0 && (
            <div className="co-chips">
              <span className="muted">최근 본 기업</span>
              {recent.map((c) => <button key={c.code} onClick={() => onPick(c)}>{c.name}</button>)}
              <button className="clear" onClick={clearRecent}>지우기</button>
            </div>
          )}
          {r.loading && <div className="status">종목 목록을 불러오고 있어요…</div>}
          {stocks.length > 0 && (
            <>
              <ThemeRankCard onTheme={onTheme} />
              <ChartCard title="오늘 많이 움직인 기업" info="시가총액 1조 원 이상 기업의 전일 대비 등락률"
                right={<Pills small items={[['up', '상승'], ['down', '하락']]} value={mover} onChange={setMover} />}>
                {movers.map((s, i) => <StockRow key={s.code} s={s} i={i} onPick={onPick} />)}
              </ChartCard>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ── 테마 ──
const TH_P = [['d1', '1일'], ['w1', '1주'], ['m1', '1개월']];

function ThemeRankCard({ onTheme }) {
  const r = useApi('/api/themes', 120000);
  const [p, setP] = useState('w1');
  const [all, setAll] = useState(false);
  const list = (r.data?.themes ?? []).filter((t) => t.count >= (r.data?.minMembers ?? 10) && t[p] != null).sort((a, b) => b[p] - a[p]);
  return (
    <ChartCard title="테마 순위" info="네이버 금융 테마. 소속 종목 수익률의 중간값이에요 (종목 10개 이상 테마만). 감자·병합으로 가격이 튄 종목은 계산에서 빼요"
      right={<Pills small items={TH_P} value={p} onChange={setP} />}>
      {r.loading && <div className="status">테마별 종목 시세를 모으고 있어요… (처음엔 30초 정도 걸려요)</div>}
      {!r.loading && !list.length && <Empty>테마 데이터를 불러오지 못했어요.</Empty>}
      {(all ? list : list.slice(0, 10)).map((t, i) => (
        <button key={t.no} className="co-row" onClick={() => onTheme(t)}>
          <span className="co-rank">{i + 1}</span>
          <span className="co-name"><b>{t.name}</b><em>{t.count}개 · {t.top.join(', ')}</em></span>
          <span className="co-num"><Pct v={t[p]} bold /></span>
        </button>
      ))}
      {list.length > 10 && <button className="more" onClick={() => setAll(!all)}>{all ? '상위 10개만 보기' : `전체 ${list.length}개 테마 보기`}</button>}
    </ChartCard>
  );
}

function ThemeDetail({ no, name, onBack, onPick }) {
  const r = useApi(`/api/themes?no=${no}`, 120000);
  const [k, setK] = useState('d1');
  const t = r.data;
  const key = k === 'd1' ? 'chg' : k;
  return (
    <div>
      <Back onBack={onBack} title={t?.name ?? name ?? '테마'} />
      <div className="pad">
        {r.loading && <div className="status">테마 정보를 불러오고 있어요…</div>}
        {!r.loading && !t?.members && <div className="notice">테마 정보를 불러오지 못했어요.</div>}
        {t?.members && (
          <>
            <div className="ccard">
              <div className="muted" style={{ fontSize: 12 }}>테마 · {t.count}개 종목 · 시총 합계 {capWon(t.cap)}</div>
              <div className="stat3" style={{ marginTop: 8 }}>
                <div><em>1일</em><b><Pct v={t.d1} bold /></b></div>
                <div><em>1주</em><b>{t.w1 == null ? '—' : <Pct v={t.w1} bold />}</b></div>
                <div><em>1개월</em><b>{t.m1 == null ? '—' : <Pct v={t.m1} bold />}</b></div>
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>오늘 <span style={{ color: UP }}>상승 {t.rise}</span> · <span style={{ color: DOWN }}>하락 {t.fall}</span></div>
              {t.series?.length > 2 && (
                <LinesChart labels={t.dates.map((d) => d.slice(5).replace('-', '.'))} height={130}
                  series={[{ name: '테마 지수', values: t.series, color: BLUE, width: 2 }]}
                  refs={[{ v: 100, color: '#c9cfdd', label: '100' }]} fmt={(v) => v.toFixed(1)} />
              )}
            </div>
            <ChartCard title="소속 종목" info="시가총액 순. 누르면 기업 상세로 가요"
              right={<Pills small items={TH_P} value={k} onChange={setK} />}>
              {t.members.map((m) => (
                <button key={m.code} className="co-row" onClick={() => onPick(m)}>
                  <span className="co-name"><b>{m.name}</b><em>{m.code} · {m.market === 'KOSPI' ? '코스피' : '코스닥'} · 시총 {capWon(m.cap)}</em></span>
                  <span className="co-num"><b>{m.close.toLocaleString('ko-KR')}원</b>{m[key] == null ? '—' : <Pct v={m[key]} />}</span>
                </button>
              ))}
            </ChartCard>
            <div className="disclaimer">테마 분류·종목: 네이버 금융. 테마 수익률은 소속 종목 수익률의 중간값이에요.</div>
          </>
        )}
      </div>
    </div>
  );
}

// ── 상세: 개요 ──
const CAP_PERIODS = [['1y', '1년'], ['3y', '3년'], ['5y', '5년']];
const DAYS = { '1y': 365, '3y': 365 * 3, '5y': 365 * 5 };

function CapCard({ c }) {
  const [p, setP] = useState('1y');
  const caps = c.closes.map((x) => (x * c.shares) / 1e12); // 조원 (현재 주식수 기준)
  const ma = sma(caps, 200);
  const i0 = sinceIdx(c.dates, DAYS[p]);
  const [L, a, b] = thin([c.dates.slice(i0), caps.slice(i0), ma.slice(i0)], 400);
  const last = caps.at(-1), disp = ma.at(-1) ? (last / ma.at(-1) - 1) * 100 : null;
  const yr = c.closes.slice(sinceIdx(c.dates, 365));
  const hi = Math.max(...yr), lo = Math.min(...yr);
  const long = p !== '1y';
  return (
    <ChartCard title="시가총액과 200일선" info="시가총액 = 종가 × 현재 상장주식수. 과거 주식수 변화(증자·소각)는 반영하지 않아요"
      right={<Pills small items={CAP_PERIODS} value={p} onChange={setP} />}>
      <div className="stat3">
        <div><em>200일선 이격</em><b style={{ color: disp >= 0 ? UP : DOWN }}>{sgn(disp)}</b></div>
        <div><em>1년 고점 대비</em><b style={{ color: DOWN }}>{sgn((c.close / hi - 1) * 100)}</b></div>
        <div><em>1년 저점 대비</em><b style={{ color: UP }}>{sgn((c.close / lo - 1) * 100)}</b></div>
      </div>
      <LinesChart labels={L.map((d) => (long ? d.slice(2, 7).replace('-', '.') : d.slice(5).replace('-', '.')))}
        series={[{ name: '시가총액', values: a, color: BLUE, width: 2 }, { name: '200일 평균', values: b, color: ORANGE, dash: '4 3' }]}
        fmt={(v) => `${v >= 100 ? v.toFixed(0) : v.toFixed(1)}조`} />
      <div className="legend"><span><i style={{ background: BLUE }} />시가총액</span><span><i style={{ background: ORANGE }} />200일 평균</span></div>
    </ChartCard>
  );
}

function RelativeCard({ c }) {
  const mk = c.market === 'KOSPI' ? 'kospi' : 'kosdaq', mName = c.market === 'KOSPI' ? '코스피' : '코스닥';
  const idx = useApi(`/api/index-history?market=${mk}`);
  if (!idx.data?.dates) return null;
  const i0 = sinceIdx(c.dates, 365);
  const dates = c.dates.slice(i0), mine = c.closes.slice(i0);
  const im = new Map(idx.data.dates.map((d, i) => [d, idx.data.closes[i]]));
  let lastIdx = null;
  const ix = dates.map((d) => { const v = im.get(d); if (v != null) lastIdx = v; return lastIdx; });
  const base0 = ix.find((v) => v != null);
  const a = mine.map((v) => (v / mine[0]) * 100), b = ix.map((v) => (v == null ? null : (v / base0) * 100));
  const ra = a.at(-1) - 100, rb = b.at(-1) - 100;
  const [L, A, B] = thin([dates, a, b], 300);
  return (
    <ChartCard title={`${mName} 대비 1년 성과`} info="1년 전을 100으로 맞춘 주가와 지수 (배당 제외)">
      <div className="stat3">
        <div><em>{c.name}</em><b style={{ color: ra >= 0 ? UP : DOWN }}>{sgn(ra)}</b></div>
        <div><em>{mName}</em><b style={{ color: rb >= 0 ? UP : DOWN }}>{sgn(rb)}</b></div>
        <div><em>차이</em><b style={{ color: ra - rb >= 0 ? UP : DOWN }}>{ra - rb >= 0 ? '+' : ''}{(ra - rb).toFixed(1)}%p</b></div>
      </div>
      <LinesChart labels={L.map((d) => d.slice(5).replace('-', '.'))} height={140}
        series={[{ name: c.name, values: A, color: BLUE, width: 2 }, { name: mName, values: B, color: GRAY }]}
        refs={[{ v: 100, color: '#c9cfdd', label: '100' }]} fmt={(v) => v.toFixed(0)} />
    </ChartCard>
  );
}

function QuarterKpis({ fin }) {
  const rows = fin.filter((r) => r.rev != null || r.op != null);
  const last = rows.at(-1);
  if (!last) return null;
  const prev = fin.find((r) => r.q === `${+last.q.slice(0, 4) - 1}${last.q.slice(4)}`);
  const margin = last.rev && last.op != null ? (last.op / last.rev) * 100 : null, pm = prev?.rev && prev.op != null ? (prev.op / prev.rev) * 100 : null;
  const recent = rows.slice(-12);
  const best = (k) => last[k] != null && recent.every((r) => r === last || (r[k] ?? -Infinity) <= last[k]);
  return (
    <ChartCard title={`이번 분기 숫자 · ${qLabel(last.q)}`} info={`DART ${last.fs === 'CFS' ? '연결' : '별도'} 기준, 전년 같은 분기 대비`}>
      <div className="kpis">
        <div className="kpi"><em>매출</em><b>{won(last.rev)}</b><span>{last.rev == null ? 'DART 항목 없음' : <><Pct v={yoy(last.rev, prev?.rev)} />{best('rev') ? ' · 12분기 최대' : ''}</>}</span></div>
        <div className="kpi"><em>영업이익</em><b>{won(last.op)}</b><span>{prev?.op > 0 ? <Pct v={yoy(last.op, prev.op)} /> : prev?.op != null ? (last.op >= 0 ? '흑자 전환' : '적자 지속') : '—'}{best('op') ? ' · 12분기 최대' : ''}</span></div>
        <div className="kpi"><em>영업이익률</em><b>{margin == null ? '—' : `${margin.toFixed(1)}%`}</b><span>{pm == null ? '—' : `1년 전 ${pm.toFixed(1)}%`}</span></div>
        <div className="kpi"><em>순이익</em><b>{won(last.ni)}</b><span>{prev?.ni > 0 ? <Pct v={yoy(last.ni, prev.ni)} /> : '—'}</span></div>
      </div>
    </ChartCard>
  );
}

const PEER_P = [['chg', '1일'], ['w1', '1주'], ['m1', '1개월'], ['ytd', '연초 이후'], ['y1', '1년']];
function PeersCard({ c, onPick }) {
  const [k, setK] = useState('m1');
  if (!c.industry || c.peers.length < 2) return null;
  const rows = [...c.peers].sort((a, b) => b.cap - a.cap);
  return (
    <ChartCard title={`${c.industry} 업종 안에서는`} info="네이버 업종 분류. 같은 업종 시가총액 상위 10곳"
      right={<Pills small items={PEER_P} value={k} onChange={setK} />}>
      <div className="stat3">
        <div><em>시총 순위</em><b>{c.rank}위 / {c.indCount}곳</b></div>
        <div><em>업종 내 비중</em><b>{((c.cap / c.indCap) * 100).toFixed(1)}%</b></div>
        <div><em>업종 시총</em><b>{capWon(c.indCap)}</b></div>
      </div>
      <div className="thead"><span style={{ flex: 1 }}>기업</span><span style={{ width: 70, textAlign: 'right' }}>시총</span><span style={{ width: 64, textAlign: 'right' }}>수익률</span></div>
      {rows.map((p) => (
        <button key={p.code} className={`co-row${p.code === c.code ? ' me' : ''}`} onClick={() => p.code !== c.code && onPick(p)}>
          <span className="co-name"><b>{p.name}</b></span>
          <span className="muted" style={{ width: 70, textAlign: 'right', fontSize: 12 }}>{capWon(p.cap)}</span>
          <span style={{ width: 64, textAlign: 'right', fontSize: 13 }}>{p[k] == null ? '—' : <Pct v={p[k]} />}</span>
        </button>
      ))}
    </ChartCard>
  );
}

// ── 상세: 재무 ──
const ttm = (rows, i, k) => (i < 3 || rows.slice(i - 3, i + 1).some((r) => r[k] == null) ? null : rows.slice(i - 3, i + 1).reduce((s, r) => s + r[k], 0));

function FinanceView({ c }) {
  const [metric, setMetric] = useState(() => ['rev', 'op', 'ni'].find((k) => c.fin.some((r) => r[k] != null)) ?? 'rev');
  const fin = c.fin.filter((r) => r.rev != null || r.op != null);
  if (c.noDartKey) return <ChartCard title="재무"><Empty>DART 인증키를 설정하면 볼 수 있어요.</Empty></ChartCard>;
  if (!fin.length) return <ChartCard title="재무"><Empty>DART 주요계정에 이 회사의 분기 재무가 없어요. (12월 결산이 아니거나 금융업일 수 있어요)</Empty></ChartCard>;
  const last12 = fin.slice(-12);
  const byQ = new Map(fin.map((r) => [r.q, r]));
  const prevOf = (q) => byQ.get(`${+q.slice(0, 4) - 1}${q.slice(4)}`);
  const lastQ = fin.at(-1).q, qn = lastQ.slice(5);
  const sameQ = fin.filter((r) => r.q.endsWith(qn) && r.rev != null && r.op != null).slice(-8);
  const years = [...new Set(fin.map((r) => r.q.slice(0, 4)))].filter((y) => [1, 2, 3, 4].every((n) => byQ.get(`${y}.${n}Q`)?.rev != null));
  const annual = years.map((y) => {
    const qs = [1, 2, 3, 4].map((n) => byQ.get(`${y}.${n}Q`));
    const s = (k) => (qs.some((r) => r[k] == null) ? null : qs.reduce((a, r) => a + r[k], 0));
    return { y, rev: s('rev'), op: s('op'), ni: s('ni'), debt: qs[3].equity ? (qs[3].liab / qs[3].equity) * 100 : null };
  });
  const M = { rev: ['매출', BLUE], op: ['영업이익', ORANGE], ni: ['순이익', PURPLE] };
  // DART 주요계정에 빠진 분기(예: 매출 항목이 없는 해)는 0이 아니라 아예 빼고 그린다
  const mRows = fin.filter((r) => r[metric] != null).slice(-12);
  const vals = mRows.map((r) => r[metric] / 1e12);
  const fmtJo = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1));
  return (
    <>
      <QuarterKpis fin={fin} />
      <ChartCard title="분기 실적 (12분기)" info={`DART ${fin.at(-1).fs === 'CFS' ? '연결' : '별도'} 기준, 단위 조원`}
        right={<Pills small items={Object.entries(M).map(([k, [l]]) => [k, l])} value={metric} onChange={setMetric} />}>
        <BarsChart labels={mRows.map((r) => qShort(r.q))} values={vals} unit="조" fmt={fmtJo} color={M[metric][1]} />
        {mRows.length < 12 && <div className="muted" style={{ fontSize: 11.5 }}>DART 주요계정에 {M[metric][0]} 항목이 없는 분기는 빼고 그렸어요.</div>}
        <div className="yoy">{mRows.slice(-4).map((r) => {
          const p = prevOf(r.q);
          return <span key={r.q}>{qShort(r.q)} {p?.[metric] > 0 && r[metric] != null ? <Pct v={yoy(r[metric], p[metric])} /> : '—'}</span>;
        })}</div>
        {metric === 'op' && mRows.some((r) => r.rev) && (
          <>
            <div className="sub-label">영업이익률</div>
            <LinesChart labels={last12.map((r) => qShort(r.q))} height={110}
              series={[{ name: '영업이익률', values: last12.map((r) => (r.rev ? +((r.op / r.rev) * 100).toFixed(1) : null)), color: ORANGE }]}
              fmt={(v) => `${v.toFixed(0)}%`} />
          </>
        )}
      </ChartCard>
      {sameQ.length > 1 && <ChartCard title={`${qn.replace('Q', '분기')}끼리 비교하면`} info="해마다 같은 분기의 매출과 영업이익 (계절성을 걸러 보기)">
        <div className="sub-label">매출</div>
        <BarsChart labels={sameQ.map((r) => r.q.slice(0, 4))} values={sameQ.map((r) => (r.rev ?? 0) / 1e12)} unit="조" fmt={fmtJo} height={120} />
        <div className="sub-label">영업이익</div>
        <BarsChart labels={sameQ.map((r) => r.q.slice(0, 4))} values={sameQ.map((r) => (r.op ?? 0) / 1e12)} unit="조" fmt={fmtJo} color={ORANGE} height={120} />
      </ChartCard>}
      <ChartCard title="재무 안정성" info="부채비율 = 부채총계 ÷ 자본총계 (분기 말)"
        note={/은행|증권|보험|카드|금융/.test(c.industry ?? '') ? '금융업은 예금·보험계약 등이 부채로 잡혀 부채비율이 원래 높아요. 2023년 3분기 이전은 DART 주요계정에 연결 재무가 없어 별도 기준이라 값이 튈 수 있어요.' : undefined}>
        <LinesChart labels={last12.map((r) => qShort(r.q))} height={130}
          series={[{ name: '부채비율', values: last12.map((r) => (r.equity ? +((r.liab / r.equity) * 100).toFixed(1) : null)), color: PURPLE }]}
          refs={[{ v: 100, color: '#c9cfdd', label: '100%' }]} fmt={(v) => `${v.toFixed(0)}%`} />
        <div className="stat3">
          <div><em>자산총계</em><b>{won(fin.at(-1).assets)}</b></div>
          <div><em>부채총계</em><b>{won(fin.at(-1).liab)}</b></div>
          <div><em>자본총계</em><b>{won(fin.at(-1).equity)}</b></div>
        </div>
      </ChartCard>
      {annual.length > 0 && (
        <ChartCard title="연간 실적" info="분기 합계. 4개 분기가 모두 있는 해만">
          <div className="ftable">
            <div className="fhead"><span>연도</span><span>매출</span><span>영업이익</span><span>이익률</span><span>부채비율</span></div>
            {annual.slice(-6).reverse().map((a) => (
              <div key={a.y} className="frow"><span>{a.y}</span><span>{won(a.rev)}</span><span>{won(a.op)}</span><span>{a.rev ? `${((a.op / a.rev) * 100).toFixed(1)}%` : '—'}</span><span>{a.debt == null ? '—' : `${a.debt.toFixed(0)}%`}</span></div>
            ))}
          </div>
        </ChartCard>
      )}
    </>
  );
}

// ── 상세: 밸류에이션 ──
function ValuationView({ c }) {
  const [mode, setMode] = useState('cap');
  const fin = c.fin;
  const eqRows = fin.filter((r) => r.equity > 0);
  if (!eqRows.length) return <ChartCard title="밸류에이션"><Empty>{c.noDartKey ? 'DART 인증키를 설정하면 볼 수 있어요.' : '자본총계 자료가 없어 PBR을 계산할 수 없어요.'}</Empty></ChartCard>;
  // 각 날짜에 쓸 자본: 분기 말 다음 날부터 그 분기 자본 (공시 시차는 무시)
  const qEnd = (q) => `${q.slice(0, 4)}-${String(+q.slice(5, 6) * 3).padStart(2, '0')}-31`;
  const i0 = sinceIdx(c.dates, 365 * 3);
  const dates = c.dates.slice(i0), caps = c.closes.slice(i0).map((x) => x * c.shares);
  let k = 0;
  const eq = dates.map((d) => { while (k + 1 < eqRows.length && qEnd(eqRows[k + 1].q) < d) k++; return qEnd(eqRows[k].q) < d ? eqRows[k].equity : null; });
  const pbr = caps.map((v, i) => (eq[i] ? v / eq[i] : null));
  const valid = pbr.filter((v) => v != null).sort((a, b) => a - b);
  if (valid.length < 60) return <ChartCard title="밸류에이션"><Empty>PBR을 계산할 기간이 짧아요.</Empty></ChartCard>;
  const P = [10, 30, 50, 70, 90].map((p) => pctile(valid, p));
  const now = pbr.at(-1), rankNow = (valid.filter((v) => v <= now).length / valid.length) * 100;
  const fi = fin.length - 1;
  const niT = ttm(fin, fi, 'ni'), opT = ttm(fin, fi, 'op');
  const eqAvg = fin.length >= 5 && fin[fi].equity && fin[fi - 4].equity ? (fin[fi].equity + fin[fi - 4].equity) / 2 : null;
  const capNow = c.cap * 1e8;
  const per = niT > 0 ? capNow / niT : null, roe = niT != null && eqAvg ? (niT / eqAvg) * 100 : null, opRoe = opT != null && eqAvg ? (opT / eqAvg) * 100 : null;
  const COLORS = ['#c9d3f5', '#9fb2ee', '#6f88e3', '#9fb2ee', '#c9d3f5'];
  const [L, ...cols] = thin([dates, caps.map((v) => v / 1e12), pbr, ...P.map((p) => eq.map((e) => (e ? (e * p) / 1e12 : null)))], 400);
  const series = mode === 'cap'
    ? [...P.map((p, j) => ({ name: `PBR ${p.toFixed(2)}배 (${[10, 30, 50, 70, 90][j]}%)`, values: cols[2 + j], color: COLORS[j], dash: '3 3' })), { name: '시가총액', values: cols[0], color: BLUE, width: 2 }]
    : [{ name: 'PBR', values: cols[1], color: BLUE, width: 2 }];
  return (
    <>
      <ChartCard title="PBR 밴드 (3년)" info="PBR = 시가총액 ÷ 자본총계(분기 말). 점선은 지난 3년 PBR의 10·30·50·70·90% 위치를 시가총액으로 바꾼 선"
        right={<Pills small items={[['cap', '시총'], ['pbr', 'PBR']]} value={mode} onChange={setMode} />}
        note="자본총계는 분기 말 값을 다음 분기 말까지 그대로 써요. 공식 PBR과 조금 다를 수 있어요.">
        <div className="stat3">
          <div><em>현재 PBR</em><b>{now.toFixed(2)}배</b></div>
          <div><em>3년 중 위치</em><b>하위 {rankNow.toFixed(0)}%</b></div>
          <div><em>3년 중앙값</em><b>{P[2].toFixed(2)}배</b></div>
        </div>
        <LinesChart labels={L.map((d) => d.slice(2, 7).replace('-', '.'))} series={series}
          refs={mode === 'pbr' ? [{ v: P[2], color: ORANGE, label: '중앙값' }] : []}
          fmt={(v) => (mode === 'cap' ? `${v >= 100 ? v.toFixed(0) : v.toFixed(1)}조` : `${v.toFixed(2)}배`)} />
      </ChartCard>
      <ChartCard title="이익 대비 가격" info="최근 4개 분기 합계 기준 (TTM). 자본은 1년 전과 지금의 평균">
        <div className="kpis">
          <div className="kpi"><em>PER</em><b>{per ? `${per.toFixed(1)}배` : '—'}</b><span>{niT != null && niT <= 0 ? '순손실' : '시총 ÷ 순이익'}</span></div>
          <div className="kpi"><em>PBR</em><b>{now.toFixed(2)}배</b><span>시총 ÷ 자본총계</span></div>
          <div className="kpi"><em>ROE</em><b>{roe == null ? '—' : `${roe.toFixed(1)}%`}</b><span>순이익 ÷ 평균 자본</span></div>
          <div className="kpi"><em>영업 ROE</em><b>{opRoe == null ? '—' : `${opRoe.toFixed(1)}%`}</b><span>영업이익 ÷ 평균 자본</span></div>
        </div>
      </ChartCard>
    </>
  );
}

// ── 상세: 수출 ──
function ExportView({ c }) {
  const r = useApi('/api/exports/estimates');
  if (r.loading) return <div className="status">수출 자료를 불러오고 있어요…</div>;
  const row = r.data?.rows?.find((x) => x.code === c.code);
  if (!row) return <ChartCard title="수출"><Empty>{r.data?.noKey ? '공공데이터포털·DART 인증키가 있어야 볼 수 있어요.' : '수출 자료를 불러오지 못했어요.'}</Empty></ChartCard>;
  const h = row.history;
  return (
    <>
      <ChartCard title={`수출로 먼저 보기 · ${qLabel(r.data.target)}`} info={`연결 품목: ${row.item} (HS ${row.hs.join('·')}). 회사 직접 수출이 아니라 나라 전체 품목 수출이에요`}>
        <div className="stat3">
          <div><em>추정 매출</em><b>{row.outOfRange ? '범위 초과' : won(row.est)}</b></div>
          <div><em>1년 전 같은 분기</em><b>{won(row.prev)}</b></div>
          <div><em>전년 대비</em><b>{row.outOfRange || row.chg == null ? '—' : <Pct v={row.chg} bold />}</b></div>
        </div>
        <div className="muted" style={{ fontSize: 12 }}>
          {r.data.monthsIn}/3개월 수출 반영 · 수출과 매출 증가율 상관 {row.corr == null ? '—' : row.corr.toFixed(2)}{row.corr != null && row.corr < 0.3 ? ' (약함 — 수출만으로 설명하기 어려워요)' : ''}
        </div>
      </ChartCard>
      <ChartCard title="매출과 수출, 함께 보기" info="분기 매출(DART 별도)과 연결 품목의 분기 수출. 마지막 분기 수출은 남은 달을 채운 추정치">
        <LinesChart labels={h.map((x) => x.q.slice(2))} height={170}
          series={[
            { name: '분기 매출(조원)', values: h.map((x) => (x.rev == null ? null : +(x.rev / 1e12).toFixed(2))), color: BLUE, width: 2 },
            { name: '품목 수출(억$)', values: h.map((x) => x.exp), color: ORANGE, dash: '4 3', axis: 'right' },
          ]}
          fmt={(v) => `${v.toFixed(1)}조`} fmtRight={(v) => `${v.toFixed(0)}억$`} />
        <div className="legend"><span><i style={{ background: BLUE }} />분기 매출</span><span><i style={{ background: ORANGE }} />품목 수출 (오른쪽 축)</span></div>
        <div className="ccard-note">두 축의 눈금이 달라 방향과 흐름만 비교해 주세요. 계산 방법은 수출 탭 → 분기 추정에 있어요.</div>
      </ChartCard>
    </>
  );
}

// ── 상세 ──
function Detail({ code, onBack, onPick }) {
  const r = useApi(`/api/company?code=${code}`, 60000);
  const [view, setView] = useState('overview');
  const c = r.data;
  if (r.loading) return <div><Back onBack={onBack} title="" /><div className="status">기업 정보를 불러오고 있어요… (처음엔 몇 초 걸려요)</div></div>;
  if (!c?.dates) return <div><Back onBack={onBack} title="" /><div className="pad"><div className="notice">기업 정보를 불러오지 못했어요.</div></div></div>;
  const views = [['overview', '개요'], ['finance', '재무'], ['valuation', '밸류에이션'], ...(c.exportLink ? [['exports', '수출']] : [])];
  return (
    <div>
      <Back onBack={onBack} title={c.name} />
      <div className="pad">
        <div className="co-head">
          <div className="muted" style={{ fontSize: 12 }}>{c.code} · {c.market === 'KOSPI' ? '코스피' : '코스닥'}{c.industry ? ` · ${c.industry}` : ''}</div>
          <div className="co-price"><strong>{c.close.toLocaleString('ko-KR')}원</strong><Pct v={c.chg} bold /></div>
          <div className="muted" style={{ fontSize: 12 }}>시가총액 {capWon(c.cap)}{c.exportLink ? ` · 수출 연결 품목: ${c.exportLink.item}` : ''}</div>
        </div>
        <div className="subtabs">{views.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
        {view === 'overview' && (
          <>
            <CapCard c={c} />
            <RelativeCard c={c} />
            {c.fin.length > 0 && <QuarterKpis fin={c.fin} />}
            <PeersCard c={c} onPick={onPick} />
          </>
        )}
        {view === 'finance' && <FinanceView c={c} />}
        {view === 'valuation' && <ValuationView c={c} />}
        {view === 'exports' && <ExportView c={c} />}
        <div className="disclaimer">시세·업종: 네이버 금융 · 재무: DART 주요계정 · 수출: 관세청. 정보 제공용이며 투자 권유가 아니에요.</div>
      </div>
    </div>
  );
}

export default function CompanyTab({ initial }) {
  const [code, setCode] = useState(initial?.code ?? null);
  // 테마 상세: { no, name }. 기업 상세에서 뒤로 가면 테마로 돌아간다
  const [theme, setTheme] = useState(initial?.theme ?? null);
  const { recent, push, clear } = useRecent();
  // 휴대폰 뒤로가기: 기업 상세 → (테마) → 기업 첫 화면
  useBackLayer(!!theme, () => setTheme(null), 1);
  useBackLayer(!!code, () => setCode(null), 2);
  const pick = (s) => { push(s); setCode(s.code); window.scrollTo(0, 0); };
  const openTheme = (t) => { setTheme({ no: t.no, name: t.name }); window.scrollTo(0, 0); };
  useEffect(() => { if (initial?.code) push(initial); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (code) return <Detail key={code} code={code} onBack={() => setCode(null)} onPick={pick} />;
  if (theme) return <ThemeDetail key={theme.no} no={theme.no} name={theme.name} onBack={() => setTheme(null)} onPick={pick} />;
  return <Landing onPick={pick} onTheme={openTheme} recent={recent} clearRecent={clear} />;
}
