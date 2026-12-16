"use client";
import React from 'react';
import { Back, Card, Section, Pct, Spark } from './ui';
import useApi from '../lib/useApi';
import { INDICES, FX, COMMODITIES } from '../data/marketData';

// 오늘의 시장 한눈에 → 주요 지수·환율·원자재 (홈에서 열림)
const Grid = ({ items }) => (
  <div className="grid2">
    {items.map((it) => (
      <Card key={it.name}>
        <div className="muted" style={{ fontSize: 11 }}>{it.sub}</div>
        <div style={{ fontWeight: 600, margin: '2px 0' }}>{it.name}</div>
        <div style={{ fontSize: 15 }}>{it.value}</div>
        <div className="between"><Pct v={it.chg} />{it.series?.length > 1 && <Spark data={it.series} up={it.chg >= 0} />}</div>
      </Card>
    ))}
  </div>
);

export default function MarketBoard({ onBack }) {
  const mk = useApi('/api/market', 60000);
  const live = !!mk.data;
  const pick = (k, sample) => (mk.data?.[k]?.length ? mk.data[k] : sample);
  return (
    <div>
      <Back onBack={onBack} title="오늘의 시장 한눈에" />
      <div className="pad">
        {!mk.loading && !live && <div className="notice">실시간 시세를 불러오지 못해 샘플 값을 보여줘요</div>}
        <Section title="주요 지수"><Grid items={pick('indices', INDICES)} /></Section>
        <Section title="환율"><Grid items={pick('fx', FX)} /></Section>
        <Section title="원자재·코인"><Grid items={pick('commodities', COMMODITIES)} /></Section>
      </div>
    </div>
  );
}
