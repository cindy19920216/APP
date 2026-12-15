"use client";

import React, { useState, useEffect } from 'react';
import PanicBoomScreen from './PanicBoomScreen';
import InstrumentChartScreen from './InstrumentChartScreen';
import DesktopModal from './DesktopModal';
import useIsDesktop from '@/hooks/useIsDesktop';
import { COMPOSITE_BOUNDS } from '@/lib/boomBurstBounds';

const FALLBACK_INDICES = [
  { name: 'S&P500',      value: '—', change: '—', up: true },
  { name: 'NASDAQ',      value: '—', change: '—', up: true },
  { name: '다우',        value: '—', change: '—', up: true },
  { name: 'KOSPI',       value: '—', change: '—', up: true },
  { name: 'KOSDAQ',      value: '—', change: '—', up: true },
  { name: '니케이225',   value: '—', change: '—', up: true },
  { name: 'DAX',         value: '—', change: '—', up: true },
  { name: '유로스톡스50', value: '—', change: '—', up: true },
  { name: '항셍',        value: '—', change: '—', up: true },
  { name: '상해종합',    value: '—', change: '—', up: true },
];
const FLAG_MAP = {
  USD: 'us', EUR: 'eu', JPY: 'jp', GBP: 'gb', CNY: 'cn',
  AUD: 'au', CAD: 'ca', CHF: 'ch', HKD: 'hk', SGD: 'sg',
};

// 주요 지수 → 국가 (flagcdn 코드 + 이모지 fallback)
const INDEX_FLAG_MAP = {
  'S&P500':      { code: 'us', emoji: '🇺🇸' },
  'NASDAQ':      { code: 'us', emoji: '🇺🇸' },
  '다우':        { code: 'us', emoji: '🇺🇸' },
  'KOSPI':       { code: 'kr', emoji: '🇰🇷' },
  'KOSDAQ':      { code: 'kr', emoji: '🇰🇷' },
  '니케이225':   { code: 'jp', emoji: '🇯🇵' },
  'DAX':         { code: 'de', emoji: '🇩🇪' },
  '유로스톡스50': { code: 'eu', emoji: '🇪🇺' },
  '항셍':        { code: 'hk', emoji: '🇭🇰' },
  '상해종합':    { code: 'cn', emoji: '🇨🇳' },
};

function Flag({ code, emoji, alt }) {
  const [failed, setFailed] = React.useState(false);
  if (!code || failed) {
    return <span style={{ fontSize: 20, lineHeight: 1, flexShrink: 0 }}>{emoji}</span>;
  }
  return (
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
      alt={alt}
      style={{ width: 24, height: 16, objectFit: 'cover', borderRadius: 2, verticalAlign: 'middle', flexShrink: 0 }}
      onError={() => setFailed(true)}
    />
  );
}

function FxFlag({ pair, emoji }) {
  const code = FLAG_MAP[pair?.slice(0, 3)];
  return <Flag code={code} emoji={emoji} alt={pair?.slice(0, 3)} />;
}

const FALLBACK_FX = [
  { pair: 'USD / KRW', value: '—', change: '—', up: true, flag: '🇺🇸', country: '미국' },
  { pair: 'EUR / KRW', value: '—', change: '—', up: true, flag: '🇪🇺', country: '유럽연합' },
  { pair: 'JPY / KRW', value: '—', change: '—', up: true, flag: '🇯🇵', country: '일본' },
  { pair: 'GBP / KRW', value: '—', change: '—', up: true, flag: '🇬🇧', country: '영국' },
  { pair: 'CNY / KRW', value: '—', change: '—', up: true, flag: '🇨🇳', country: '중국' },
  { pair: 'AUD / KRW', value: '—', change: '—', up: true, flag: '🇦🇺', country: '호주' },
  { pair: 'CAD / KRW', value: '—', change: '—', up: true, flag: '🇨🇦', country: '캐나다' },
  { pair: 'CHF / KRW', value: '—', change: '—', up: true, flag: '🇨🇭', country: '스위스' },
  { pair: 'HKD / KRW', value: '—', change: '—', up: true, flag: '🇭🇰', country: '홍콩' },
  { pair: 'SGD / KRW', value: '—', change: '—', up: true, flag: '🇸🇬', country: '싱가포르' },
];
const FALLBACK_COMMODITIES = [
  { name: '금',        value: '—', change: '—', up: true, icon: 'ti-coin',             bg: '#2a2010', ic: '#EF9F27' },
  { name: '원유(WTI)', value: '—', change: '—', up: true, icon: 'ti-droplet-filled',   bg: '#241a10', ic: '#B87333' },
  { name: '은',        value: '—', change: '—', up: true, icon: 'ti-coin',             bg: '#202024', ic: '#C0C0C0' },
  { name: 'BTC',       value: '—', change: '—', up: true, icon: 'ti-currency-bitcoin', bg: '#2b1c0a', ic: '#F7931A' },
];

// 구간 경계는 src/lib/boomBurstBounds.ts
const [B1, B2, B3, B4] = COMPOSITE_BOUNDS;
const SEG_COLORS = ['#E24B4A', '#E2844A', '#EF9F27', '#1D9E75', '#0f7a5c'];
const SEGS = [[0, B1], [B1, B2], [B2, B3], [B3, B4], [B4, 100]];

function getLevel(score) {
  if (score <= B1) return { label: '위기', color: '#E24B4A' };
  if (score <= B2) return { label: '둔화', color: '#E2844A' };
  if (score <= B3) return { label: '중립', color: '#EF9F27' };
  if (score <= B4) return { label: '호조', color: '#1D9E75' };
  return               { label: '과열', color: '#0f7a5c' };
}

function getSummaryMsg(score) {
  if (score <= B1) return { emoji: '😱', text: '위기 구간이에요. 지금은 시장을 멀리하고 현금을 지키세요.' };
  if (score <= B2) return { emoji: '😨', text: '둔화 구간이에요. 신중한 접근이 필요한 시점입니다.' };
  if (score <= B3) return { emoji: '😐', text: '중립 구간이에요. 신중하게 분할 매수 전략을 고려해보세요.' };
  if (score <= B4) return { emoji: '🤑', text: '호조 구간이에요. 시장이 달아오르고 있어요. 과열에 주의하세요.' };
  return               { emoji: '🚀', text: '과열 구간이에요. 고점 신호일 수 있으니 분할 매도를 고려하세요.' };
}

function arcD(cx, cy, r, from, to) {
  const a1 = Math.PI * (1 - from / 100);
  const a2 = Math.PI * (1 - to / 100);
  const x1 = (cx + r * Math.cos(a1)).toFixed(2);
  const y1 = (cy - r * Math.sin(a1)).toFixed(2);
  const x2 = (cx + r * Math.cos(a2)).toFixed(2);
  const y2 = (cy - r * Math.sin(a2)).toFixed(2);
  const large = (to - from) > 50 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 0 ${x2} ${y2}`;
}

function MiniGauge({ score }) {
  const cx = 44, cy = 40, r = 28;
  return (
    <svg width={88} height={48} viewBox="0 0 88 48">
      {SEGS.map(([f, t], i) => (
        <path key={i} d={arcD(cx, cy, r, f, t)} fill="none" stroke={SEG_COLORS[i] + '33'} strokeWidth={5} />
      ))}
      {SEGS.map(([f, t], i) => {
        if (score <= f) return null;
        return <path key={i} d={arcD(cx, cy, r, f, Math.min(score, t))} fill="none" stroke={SEG_COLORS[i]} strokeWidth={5} strokeLinecap="round" />;
      })}
    </svg>
  );
}

const COMPANY_COLORS = ['#4C9BE8','#E87C4C','#4CE87C','#E84C9B','#9B4CE8','#E8C84C','#4CE8E8'];
function companyColor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  return COMPANY_COLORS[h % COMPANY_COLORS.length];
}

// ─── 공포·탐욕(경기 사이클) 게이지 카드 ────────
function GaugeCard({ bbScore, score, label, color, msg, onOpen }) {
  return (
    <>
      <button style={S.fgCard} onClick={onOpen}>
        <div style={S.fgLeft}>
          <div style={S.fgTopRow}>
            <span style={S.fgTag}>JS Economic Cycle Index</span>
            <i className="ti ti-chevron-right" style={{ color: '#444', fontSize: 13 }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, marginTop: 8 }}>
            {bbScore === null
              ? <span style={{ fontSize: 22, color: '#444' }}>로딩 중…</span>
              : <>
                  <span style={{ fontSize: 38, fontWeight: 500, color, lineHeight: 1 }}>{score}</span>
                  <span style={{ fontSize: 15, color, marginBottom: 3 }}>{label}</span>
                </>
            }
          </div>
          <div style={S.fgSub}>실시간 FRED 데이터 · 탭해서 상세보기</div>
        </div>
        <MiniGauge score={score} />
      </button>

      {bbScore !== null && (
        <div style={{ ...S.msgCard, borderColor: color + '44' }}>
          <span style={S.msgEmoji}>{msg.emoji}</span>
          <span style={S.msgText}>{msg.text}</span>
        </div>
      )}
    </>
  );
}

// ─── 주요 지수 카드 ────────────────────────────
function IndicesCard({ indices, marketLoading, onSelect }) {
  return (
    <div style={S.card}>
      <div style={S.cardHeader}>
        <span style={S.cardTitle}>주요 지수</span>
        <span style={S.cardSub}>{marketLoading ? '로딩 중…' : '15분 지연 · 탭해서 차트 보기'}</span>
      </div>
      {indices.map((idx, i) => {
        const flag = INDEX_FLAG_MAP[idx.name];
        return (
        <button
          key={i}
          style={{ ...S.listRow, borderBottom: i < indices.length - 1 ? '0.5px solid #151520' : 'none' }}
          onClick={() => onSelect({ key: idx.name, value: idx.value, change: idx.change })}
        >
          {flag && (
            <span style={S.fxFlag}><Flag code={flag.code} emoji={flag.emoji} alt={idx.name} /></span>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={S.listName}>{idx.name}</div>
          </div>
          <div style={S.listRight}>
            <span style={S.listValue}>{idx.value}</span>
            <span style={{ ...S.listChange, color: idx.up ? '#1D9E75' : '#E24B4A' }}>
              {idx.value !== '—' ? (idx.up ? '▲' : '▼') : ''} {idx.change}
            </span>
          </div>
          <i className="ti ti-chevron-right" style={S.rowChevron} />
        </button>
        );
      })}
    </div>
  );
}

// ─── 환율 카드 ─────────────────────────────────
function FxCard({ fx, onSelect }) {
  return (
    <div style={S.card}>
      <div style={S.cardHeader}>
        <span style={S.cardTitle}>환율</span>
        <span style={S.cardSub}>KRW 기준 · 탭해서 차트 보기</span>
      </div>
      {fx.map((f, i) => (
        <button
          key={i}
          style={{ ...S.fxRow, borderBottom: i < fx.length - 1 ? '0.5px solid #151520' : 'none' }}
          onClick={() => onSelect({ key: f.pair, value: f.value, change: f.change })}
        >
          <span style={S.fxFlag}><FxFlag pair={f.pair} emoji={f.flag} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={S.fxPair}>{f.pair}</div>
            {f.country && <div style={S.fxCountry}>{f.country}</div>}
          </div>
          <div style={S.fxRight}>
            <span style={S.fxValue}>{f.value}</span>
            <span style={{ ...S.fxChange, color: f.up ? '#1D9E75' : '#E24B4A' }}>
              {f.value !== '—' ? (f.up ? '▲' : '▼') : ''} {f.change}
            </span>
          </div>
          <i className="ti ti-chart-line" style={{ fontSize: 11, color: '#333', marginLeft: 6 }} />
        </button>
      ))}
    </div>
  );
}

// ─── 원자재 카드 ───────────────────────────────
function CommoditiesCard({ commod, onSelect }) {
  return (
    <div style={S.card}>
      <div style={S.cardHeader}>
        <span style={S.cardTitle}>원자재</span>
        <span style={S.cardSub}>USD 기준 · 탭해서 차트 보기</span>
      </div>
      {commod.map((c, i) => (
        <button
          key={i}
          style={{ ...S.listRow, borderBottom: i < commod.length - 1 ? '0.5px solid #151520' : 'none' }}
          onClick={() => onSelect({ key: c.name, value: c.value, change: c.change })}
        >
          <div style={{ ...S.commodIc, background: c.bg, marginRight: 10, flexShrink: 0 }}>
            <i className={`ti ${c.icon}`} style={{ color: c.ic, fontSize: 14 }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={S.listName}>{c.name}</div>
          </div>
          <div style={S.listRight}>
            <span style={S.listValue}>{c.value}</span>
            <span style={{ ...S.listChange, color: c.up ? '#1D9E75' : '#E24B4A' }}>
              {c.value !== '—' ? (c.up ? '▲' : '▼') : ''} {c.change}
            </span>
          </div>
          <i className="ti ti-chevron-right" style={S.rowChevron} />
        </button>
      ))}
    </div>
  );
}

// ─── 외국계 시각 카드 ──────────────────────────
function ForeignViewCard() {
  return (
    <button
      style={S.fgCard}
      onClick={() => window.open('/market-view', '_blank', 'noopener')}
    >
      <div style={S.fgLeft}>
        <div style={S.fgTopRow}>
          <span style={S.fgTag}>외국계 시각</span>
          <i className="ti ti-external-link" style={{ color: '#444', fontSize: 13 }} />
        </div>
        <div style={{ marginTop: 8, fontSize: 13, color: '#ccc' }}>국내외 증권사 강세/약세 판정</div>
        <div style={S.fgSub}>매일 자동 갱신 · 탭해서 보기</div>
      </div>
    </button>
  );
}

// ─── 빅테크 뉴스 카드 ──────────────────────────
function NewsCard({ newsData, expandedNews, setExpandedNews }) {
  if (newsData.length === 0) return null;
  return (
    <div style={S.card}>
      <div style={S.cardHeader}>
        <span style={S.cardTitle}>빅테크 뉴스</span>
        <span style={S.cardSub}>{newsData[0]?.date} 기준</span>
      </div>
      {newsData.map((item, i) => {
        const expanded = expandedNews === i;
        const color = companyColor(item.company);
        return (
          <div key={i} style={{ borderBottom: i < newsData.length - 1 ? '0.5px solid #151520' : 'none' }}>
            <button
              style={{ ...S.listRow, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}
              onClick={() => setExpandedNews(expanded ? null : i)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, width: '100%' }}>
                <span style={{ ...S.newsBadge, background: color + '22', color }}>{item.company}</span>
                <span style={{ fontSize: 9, color: '#555', marginLeft: 'auto', flexShrink: 0 }}>{item.media}</span>
                <span style={{ fontSize: 9, color: '#444', flexShrink: 0 }}>{item.date}</span>
                <i className={`ti ti-chevron-${expanded ? 'up' : 'down'}`} style={{ fontSize: 10, color: '#444', flexShrink: 0 }} />
              </div>
              <span style={S.newsTitle}>{item.title}</span>
            </button>
            {expanded && item.summary && (
              <div style={S.newsSummary}>{item.summary}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function MarketTab() {
  const isDesktop = useIsDesktop();
  const [showPanicBoom,      setShowPanicBoom]      = useState(false);
  const [selectedInstrument, setSelectedInstrument] = useState(null);
  const [bbScore,            setBbScore]            = useState(null);
  const [marketData,         setMarketData]         = useState(null);
  const [marketLoading,      setMarketLoading]      = useState(true);
  const [newsData,           setNewsData]           = useState([]);
  const [expandedNews,       setExpandedNews]       = useState(null);

  useEffect(() => {
    fetch('/api/boom-burst')
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setBbScore(d.compositeScore); })
      .catch(() => {});
    fetch('/api/news')
      .then(r => r.ok ? r.json() : [])
      .then(d => setNewsData(d))
      .catch(() => {});

    const loadMarket = (isFirst) => {
      fetch('/api/market')
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d && !d.error) setMarketData(d); })
        .catch(() => {})
        .finally(() => { if (isFirst) setMarketLoading(false); });
    };

    loadMarket(true);
    // 장중 자동 새로고침 — 탭이 화면에 보일 때만 서버 캐시(1분) 주기로 재조회
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadMarket(false);
    }, 60_000);

    return () => clearInterval(timer);
  }, []);

  const score   = bbScore ?? 50;
  const { label, color } = getLevel(score);
  const msg     = getSummaryMsg(score);
  const indices = marketData?.indices     ?? FALLBACK_INDICES;
  const fx      = marketData?.fx          ?? FALLBACK_FX;
  const commod  = marketData?.commodities ?? FALLBACK_COMMODITIES;

  if (isDesktop) {
    return (
      <div style={S.deskWrap}>
        <GaugeCard bbScore={bbScore} score={score} label={label} color={color} msg={msg} onOpen={() => setShowPanicBoom(true)} />

        <div style={S.deskGrid}>
          <IndicesCard indices={indices} marketLoading={marketLoading} onSelect={setSelectedInstrument} />
          <FxCard fx={fx} onSelect={setSelectedInstrument} />
          <CommoditiesCard commod={commod} onSelect={setSelectedInstrument} />
        </div>

        <ForeignViewCard />
        <NewsCard newsData={newsData} expandedNews={expandedNews} setExpandedNews={setExpandedNews} />

        {showPanicBoom && (
          <DesktopModal onClose={() => setShowPanicBoom(false)} maxWidth={720}>
            <div style={{ position: 'relative', height: '80vh' }}>
              <PanicBoomScreen onBack={() => setShowPanicBoom(false)} />
            </div>
          </DesktopModal>
        )}
        {selectedInstrument && (
          <DesktopModal onClose={() => setSelectedInstrument(null)} maxWidth={720}>
            <div style={{ position: 'relative', height: '80vh' }}>
              <InstrumentChartScreen
                instrumentKey={selectedInstrument.key}
                currentValue={selectedInstrument.value}
                currentChange={selectedInstrument.change}
                onBack={() => setSelectedInstrument(null)}
              />
            </div>
          </DesktopModal>
        )}
      </div>
    );
  }

  if (showPanicBoom) return <PanicBoomScreen onBack={() => setShowPanicBoom(false)} />;

  if (selectedInstrument) {
    return (
      <InstrumentChartScreen
        instrumentKey={selectedInstrument.key}
        currentValue={selectedInstrument.value}
        currentChange={selectedInstrument.change}
        onBack={() => setSelectedInstrument(null)}
      />
    );
  }

  return (
    <div className="tab-wrap">
      <GaugeCard bbScore={bbScore} score={score} label={label} color={color} msg={msg} onOpen={() => setShowPanicBoom(true)} />
      <IndicesCard indices={indices} marketLoading={marketLoading} onSelect={setSelectedInstrument} />
      <FxCard fx={fx} onSelect={setSelectedInstrument} />
      <CommoditiesCard commod={commod} onSelect={setSelectedInstrument} />
      <ForeignViewCard />
      <NewsCard newsData={newsData} expandedNews={expandedNews} setExpandedNews={setExpandedNews} />
      <div style={{ height: 20 }} />
    </div>
  );
}

const S = {
  card: { background: '#181820', borderRadius: 14, overflow: 'visible' },
  cardHeader: { padding: '10px 14px', borderBottom: '0.5px solid #151520', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: '14px 14px 0 0' },
  cardTitle: { fontSize: 12, fontWeight: 500, color: '#ccc' },
  cardSub: { fontSize: 9, color: '#444' },

  // ── 세로 리스트 공통 행 ──
  listRow: {
    display: 'flex', alignItems: 'center',
    padding: '10px 14px', gap: 8,
    width: '100%', background: 'transparent', border: 'none',
    textAlign: 'left', cursor: 'pointer',
  },
  listName:    { fontSize: 13, fontWeight: 500, color: '#ccc', display: 'block' },
  summary:     { fontSize: 10, color: '#888', marginTop: 3, lineHeight: 1.4, wordBreak: 'keep-all', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
  listValue:   { fontSize: 15, fontWeight: 600, color: '#fff' },
  listChange:  { fontSize: 11, marginTop: 2 },
  listRight:   { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'flex-end' },
  rowChevron:  { fontSize: 11, color: '#333', flexShrink: 0, marginLeft: 4 },

  fxRow: { display: 'flex', alignItems: 'center', padding: '11px 14px', gap: 10, width: '100%', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left' },
  fxFlag: { fontSize: 18, flexShrink: 0 },
  fxPair:    { fontSize: 12, color: '#ccc', display: 'block' },
  fxCountry: { fontSize: 9,  color: '#555', marginTop: 2 },
  fxRight: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 },
  fxValue: { fontSize: 14, fontWeight: 500, color: '#fff' },
  fxChange: { fontSize: 10 },

  commodIc: { width: 28, height: 28, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' },

  newsBadge: { fontSize: 10, fontWeight: 600, padding: '2px 7px', borderRadius: 6, flexShrink: 0 },
  newsTitle: { fontSize: 12, color: '#ccc', lineHeight: 1.5, wordBreak: 'keep-all', textAlign: 'left' },
  newsSummary: { fontSize: 11, color: '#999', lineHeight: 1.7, padding: '0 14px 14px', wordBreak: 'keep-all' },

  fgCard: {
    background: 'linear-gradient(135deg, #1c1c2e 0%, #181820 100%)',
    border: '0.5px solid #2a2a45', borderRadius: 14, padding: '14px 14px',
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    cursor: 'pointer', width: '100%', textAlign: 'left',
  },
  fgLeft: { flex: 1 },
  fgTopRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  fgTag: { fontSize: 10, color: '#555', letterSpacing: '0.5px', textTransform: 'uppercase' },
  fgSub: { fontSize: 10, color: '#444', marginTop: 7 },

  msgCard: {
    background: '#181820', borderRadius: 12, padding: '14px 14px',
    display: 'flex', alignItems: 'flex-start', gap: 10,
    border: '0.5px solid',
  },
  msgEmoji: { fontSize: 20, flexShrink: 0, lineHeight: 1.6 },
  msgText: { fontSize: 12, color: '#ccc', lineHeight: 1.8, wordBreak: 'keep-all', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },

  // ── 데스크톱 전용 ──
  deskWrap: { display: 'flex', flexDirection: 'column', gap: 16 },
  deskGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, alignItems: 'start' },
};
