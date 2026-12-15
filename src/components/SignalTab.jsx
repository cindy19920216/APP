"use client";
import React, { useState } from 'react';
import useBackLayer from '../lib/useBackLayer';
import { Back, Spark } from './ui';
import PanicBoomScreen from './PanicBoomScreen';
import { LinesChart, thin } from './MarketCharts';
import { Pills, ChartCard, Empty } from './MarketTab';
import useApi from '../lib/useApi';
import { ZONES, getZone, PANIC_BOOM_FALLBACK } from '../data/marketData';

// 시그널 탭: 시장 심리 지표 두 개
//  - JS Boom-burst 지수(JS Economic Cycle Index): 미국 선행지표 10개를 GDP 회귀 가중치로 합친 경기 국면 0(위기)~100(과열), 월간 (APP 프로젝트에서 계산)
//  - KOSPI Capitulation Index: 한국 증시 항복/과열, 음수=항복(과매도), 양수=과열, 주간 (APP 프로젝트에서 계산)
const PURPLE = '#7c5cff';
const COMPONENT_LABELS = { vkospi: '변동성', sell_pressure: '개인 순매도', credit_growth: '신용융자 증감', breadth_200ma: '200일선 상회 종목', credit_spread: '신용 스프레드' };
const COMPONENT_NOTES = {
  vkospi: '실제 VKOSPI × 코스피 20일 방향 (하락 중 급등=공포, 상승 중 급등=과열)',
  sell_pressure: '개인 순매수의 부호 반전 (개인·외국인·기관 기준)',
  credit_growth: '신용융자 잔고 증감률 (금융투자협회)',
  breadth_200ma: '200일선 위에 있는 코스피 종목 비율',
  credit_spread: '회사채 BBB- 3년 − 국고채 3년 (한국은행)',
};
const capColor = (v) => (v == null ? '#98a1b5' : v <= -1 ? '#2b6de0' : v >= 1 ? '#e5484d' : '#98a1b5');

function SignalCard({ eyebrow, title, value, valueColor, badge, badgeColor, desc, series, scale, onClick }) {
  return (
    <button className="sig-card" onClick={onClick}>
      <div className="sig-top">
        <div>
          <div className="muted" style={{ fontSize: 11.5 }}>{eyebrow}</div>
          <div className="sig-title">{title}</div>
        </div>
        <span className="badge" style={{ background: badgeColor + '22', color: badgeColor }}>{badge}</span>
      </div>
      <div className="sig-mid">
        <strong style={{ color: valueColor }}>{value}</strong>
        {series?.length > 1 && <Spark data={series} up={series.at(-1) >= series[0]} w={120} h={40} />}
      </div>
      {scale}
      <div className="sig-desc">{desc}</div>
      <div className="sig-more">자세히 ›</div>
    </button>
  );
}

// 0~100 눈금 위 현재 위치
const FgScale = ({ score }) => (
  <div className="fg-scale">
    <div className="fg-bar">{ZONES.map((z) => <i key={z.key} style={{ background: z.color, width: `${z.max - z.min}%` }} />)}</div>
    <span className="fg-dot" style={{ left: `${Math.min(100, Math.max(0, score))}%` }} />
    <div className="fg-labels"><span>위기 0</span><span>50</span><span>과열 100</span></div>
  </div>
);
const CapScale = ({ v }) => (
  <div className="fg-scale">
    <div className="fg-bar">{[['#2b6de0', 100 / 6], ['#6aa3f5', 100 / 6], ['#c3c9d6', 100 / 3], ['#f08a5d', 100 / 6], ['#e5484d', 100 / 6]].map(([c, w], i) => <i key={i} style={{ background: c, width: `${w}%` }} />)}</div>
    <span className="fg-dot" style={{ left: `${((Math.min(3, Math.max(-3, v)) + 3) / 6) * 100}%` }} />
    <div className="fg-labels"><span>항복 −3</span><span>0</span><span>과열 +3</span></div>
  </div>
);

const PERIODS = [['3y', '3년'], ['10y', '10년'], ['max', '전체']];
const cut = (hist, p) => {
  if (p === 'max' || !hist.length) return hist;
  const yrs = p === '3y' ? 3 : 10;
  const from = `${+hist.at(-1).date.slice(0, 4) - yrs}${hist.at(-1).date.slice(4)}`;
  return hist.filter((h) => h.date >= from);
};

function CapitulationScreen({ d, onBack }) {
  const [p, setP] = useState('10y');
  const [open, setOpen] = useState(null);
  const h = cut(d.history, p);
  const [L, V] = thin([h.map((x) => x.date), h.map((x) => x.value)], 450);
  // 과거 −2 이하로 내려간 주들 (극단적 항복)
  const extremes = [];
  d.history.forEach((x, i) => { if (x.value <= -2 && (i === 0 || d.history[i - 1].value > -2)) extremes.push(x); });
  return (
    <div>
      <Back onBack={onBack} title="KOSPI Capitulation Index" />
      <div className="pad">
        <div className="ccard">
          <div className="muted" style={{ fontSize: 12 }}>주간 · 기준일 {d.asOf}</div>
          <div className="pos-head"><strong style={{ fontSize: 34, color: capColor(d.value) }}>{d.value >= 0 ? '+' : ''}{d.value.toFixed(2)}</strong>
            <span className="badge" style={{ background: d.band.color + '22', color: d.band.color === '#999999' ? '#6b7387' : d.band.color }}>{d.band.label}</span></div>
          <CapScale v={d.value} />
          <div className="sig-desc" style={{ marginTop: 10 }}>{d.interpretation}</div>
        </div>
        <ChartCard title="지수 흐름" info="표준편차 단위. −1 아래는 항복(과매도), −2 아래는 극단적 항복, +1 위는 과열"
          right={<Pills small items={PERIODS} value={p} onChange={setP} />}>
          <LinesChart labels={L.map((x) => (p === '3y' ? x.slice(2, 7).replace('-', '.') : x.slice(0, 4)))} height={190}
            series={[{ name: 'Capitulation', values: V, color: PURPLE, width: 1.6 }]}
            refs={[{ v: 1, color: '#e5484d', label: '+1' }, { v: 0, color: '#c9cfdd', label: '0' }, { v: -1, color: '#6aa3f5', label: '−1' }, { v: -2, color: '#2b6de0', label: '−2' }]}
            fmt={(v) => v.toFixed(2)} />
          {extremes.length > 0 && (
            <div className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>−2 아래로 내려간 시점: {extremes.map((x) => x.date.slice(0, 7).replace('-', '.')).join(', ')}</div>
          )}
        </ChartCard>
        <ChartCard title="구성 지표" info="각 지표의 3년 롤링 z-score (부호 정리: 음수=항복 쪽, 양수=과열 쪽). 누르면 흐름이 열려요">
          {d.components.map((c) => {
            const isOpen = open === c.key;
            const hh = cut(c.history ?? [], '3y');
            return (
              <div key={c.key} className="est-row">
                <button className="est-head" onClick={() => setOpen(isOpen ? null : c.key)}>
                  <span className="est-name" style={{ width: 'auto', flex: 1 }}><b>{COMPONENT_LABELS[c.key] ?? c.label}</b><em>{COMPONENT_NOTES[c.key] ?? c.label}</em></span>
                  <span style={{ fontWeight: 700, color: capColor(c.value) }}>{c.value == null ? '—' : `${c.value >= 0 ? '+' : ''}${c.value.toFixed(2)}`}</span>
                  <span className="muted">{isOpen ? '▾' : '▸'}</span>
                </button>
                {isOpen && hh.length > 1 && (
                  <LinesChart labels={hh.map((x) => x.date.slice(2, 7).replace('-', '.'))} height={120}
                    series={[{ name: COMPONENT_LABELS[c.key] ?? c.label, values: hh.map((x) => x.value), color: capColor(c.value) === '#98a1b5' ? PURPLE : capColor(c.value) }]}
                    refs={[{ v: 0, color: '#c9cfdd', label: '0' }]} fmt={(v) => v.toFixed(2)} />
                )}
              </div>
            );
          })}
        </ChartCard>
        <details className="ccard method">
          <summary>어떻게 계산하나요?</summary>
          <p>모간스탠리 리서치의 Capitulation Index를 한국 증시 자료로 다시 구성한 프로토타입이에요. 원본의 정확한 구성·가중치는 공개되지 않아 추정에 기반해요.</p>
          <p><b>1.</b> 5개 지표(변동성, 개인 순매도, 신용융자 증감, 200일선 상회 종목 비율, 신용 스프레드)를 주간으로 맞춰요.</p>
          <p><b>변동성</b>은 investing.com의 실제 VKOSPI(2013-08 이후, 그 전은 코스피 실현변동성을 비율 보정)에 코스피 20일 수익률 방향을 곱해요. 그래서 지수가 오르면서 VKOSPI가 높으면 공포가 아니라 과열 쪽으로 읽혀요.</p>
          <p><b>개인 순매도</b>는 네이버 증권의 투자자별 매매(2008년~), <b>신용융자</b>는 금융투자협회, <b>200일선 상회 비율</b>은 코스피 상장종목 종가, <b>신용 스프레드</b>는 한국은행 ECOS 실데이터예요.</p>
          <p><b>2.</b> 각각 3년 롤링 z-score(중앙값·MAD 기준)로 표준화한 뒤 단순 평균해요.</p>
          <p><b>3.</b> 전체 기간 기준으로 다시 표준화해 ±1이 1표준편차가 되게 하고, 음수=항복·양수=과열이 되도록 부호를 맞춰요.</p>
          <p>바탕화면 APP 프로젝트의 <code>kospi_capitulation_index.py</code>가 매주 월요일 계산한 스냅샷을 보여줘요. 투자 조언이 아닌 참고 지표예요.</p>
        </details>
      </div>
    </div>
  );
}

export default function SignalTab() {
  const [screen, setScreen] = useState('main');
  useBackLayer(screen !== 'main', () => setScreen('main'), 1); // 휴대폰 뒤로가기로 상세 화면 닫기
  const pb = useApi('/api/boom-burst');
  const cap = useApi('/api/capitulation');
  if (screen === 'panic') return <PanicBoomScreen onBack={() => setScreen('main')} />;
  if (screen === 'cap' && cap.data) return <CapitulationScreen d={cap.data} onBack={() => setScreen('main')} />;
  const p = pb.data ?? PANIC_BOOM_FALLBACK, z = getZone(p.compositeScore);
  const fgSeries = (p.chartData ?? []).slice(-36).map((x) => x.value);
  const c = cap.data;
  return (
    <div className="pad">
      <div className="eyebrow">SIGNAL</div>
      <div className="page-title" style={{ marginBottom: 4 }}>시장 심리 시그널</div>
      <div className="muted" style={{ fontSize: 13, marginBottom: 12 }}>경기와 시장이 위기에 가까운지, 과열됐는지 보는 지표</div>

      <SignalCard eyebrow={`경기 사이클 · 월간 · ${pb.data ? `${p.updatedAt} 기준` : '샘플'}`} title="JS Boom-burst 지수"
        value={p.compositeScore.toFixed(1)} valueColor={z.color} badge={`${z.label} · ${z.en}`} badgeColor={z.color}
        series={fgSeries} scale={<FgScale score={p.compositeScore} />}
        desc={`미국 경기 선행지표 ${pb.data ? p.indicators.reduce((a, c) => a + c.items.length, 0) : 10}개(소비자신뢰·실업수당 청구·설비투자·건축허가·회사채 스프레드·S&P500 등)를 GDP 예측력 기준 가중치로 합쳐 0(위기)~100(과열)으로 나타낸 경기 국면 지수예요.`}
        onClick={() => setScreen('panic')} />

      {cap.loading ? <div className="status">Capitulation Index를 불러오고 있어요…</div>
        : c ? (
          <SignalCard eyebrow={`Capitulation · 주간 · ${c.asOf} 기준`} title="KOSPI Capitulation Index"
            value={`${c.value >= 0 ? '+' : ''}${c.value.toFixed(2)}`} valueColor={capColor(c.value)}
            badge={c.band.label} badgeColor={c.band.color === '#999999' ? '#6b7387' : c.band.color}
            series={c.history.slice(-156).map((x) => x.value)} scale={<CapScale v={c.value} />}
            desc={`한국 증시가 투매(항복)에 가까운지 봐요. −1 아래는 과매도, −2 아래는 극단적 항복이에요. 과거 19년 중 하위 ${c.percentile}% 수준.`}
            onClick={() => setScreen('cap')} />
        ) : <ChartCard title="KOSPI Capitulation Index"><Empty>스냅샷 파일(capitulation_snapshot.json)을 찾지 못했어요.</Empty></ChartCard>}

      <div className="disclaimer">두 지표 모두 정보 제공용 참고 지표이며 투자 권유가 아니에요.</div>
    </div>
  );
}
