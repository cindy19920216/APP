"use client";
// JS Boom-burst 지수(JS Economic Cycle Index) 상세 화면.
// 값은 APP 저장소가 매월 계산한 index-data를 /api/boom-burst가 읽어 준다 (10개 선행지표, 부호 제약 릿지 가중치).
import React, { useState } from 'react';
import { Back } from './ui';
import { LinesChart, thin } from './MarketCharts';
import { Pills, ChartCard } from './MarketTab';
import useApi from '../lib/useApi';
import { ZONES, getZone, zoneByLabel, PANIC_BOOM_FALLBACK } from '../data/marketData';

const PERIODS = [['3y', '3년'], ['10y', '10년'], ['all', '전체']];
const MONTHS = { '3y': 36, '10y': 120, all: 9999 };
const LINE = '#111827';

const ZONE_TEXT = {
  위기: '미국 경기 선행지표가 1996년 이후 하위권이에요. 경기 침체 위험이 커진 구간이에요.',
  둔화: '선행지표가 평균보다 약해요. 경기가 식어 가는 구간이에요.',
  중립: '선행지표가 평균 근처예요. 뚜렷한 방향이 없는 구간이에요.',
  호조: '선행지표가 평균보다 강해요. 경기가 확장 중인 구간이에요.',
  과열: '선행지표가 1996년 이후 상위권이에요. 경기가 뜨겁고 고점 신호에 주의할 구간이에요.',
};

function Scale({ score }) {
  return (
    <div className="fg-scale">
      <div className="fg-bar">{ZONES.map((z) => <i key={z.key} style={{ background: z.color, width: `${z.max - z.min}%` }} />)}</div>
      <span className="fg-dot" style={{ left: `${Math.min(100, Math.max(0, score))}%` }} />
      <div className="fg-labels">{ZONES.map((z) => <span key={z.key} style={{ width: `${z.max - z.min}%`, textAlign: 'center' }}>{z.label}</span>)}</div>
    </div>
  );
}

const fmtUnit = (it) => (it.unit ? ` ${it.unit}` : '');

export default function PanicBoomScreen({ onBack }) {
  const [p, setP] = useState('10y');
  const [open, setOpen] = useState(null);
  const { data, loading, error } = useApi('/api/boom-burst');
  const d = data ?? PANIC_BOOM_FALLBACK;
  const score = d.compositeScore, z = getZone(score);
  const prev = d.chartData.length > 1 ? d.chartData[d.chartData.length - 2] : null;
  const diff = prev == null ? null : +(score - prev.value).toFixed(1);
  const h = d.chartData.slice(-MONTHS[p]);
  const [L, V] = thin([h.map((x) => x.label), h.map((x) => x.value)], 450);
  const count = d.indicators.reduce((a, c) => a + c.items.length, 0);
  const m = d.model ?? {};
  return (
    <div>
      <Back onBack={onBack} title="JS Boom-burst 지수" />
      <div className="pad">
        {error && <div className="notice">데이터를 불러오지 못했어요 (샘플 값 표시)</div>}
        <div className="ccard" style={{ opacity: loading ? 0.5 : 1 }}>
          <div className="muted" style={{ fontSize: 12 }}>경기 사이클 · 월간 · 기준월 {d.updatedAt}</div>
          <div className="pos-head">
            <strong style={{ fontSize: 34, color: z.color }}>{score.toFixed(1)}</strong>
            <span className="badge" style={{ background: z.color + '22', color: z.color }}>{z.label} · {z.en}</span>
          </div>
          {diff != null && <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>전월({prev.value.toFixed(1)}) 대비 {diff >= 0 ? '▲' : '▼'} {Math.abs(diff).toFixed(1)}p</div>}
          <Scale score={score} />
          <div className="sig-desc" style={{ marginTop: 10 }}>{ZONE_TEXT[z.label]}</div>
        </div>

        <ChartCard title="지수 흐름" info={`점선은 구간 경계 (${ZONES.slice(1).map((x) => x.min).join(' / ')})`}
          right={<Pills small items={PERIODS} value={p} onChange={setP} />}>
          {L.length > 1 && (
            <LinesChart labels={L.map((x) => (p === '3y' ? x.slice(2, 7).replace('-', '.') : x.slice(0, 4)))} height={190}
              series={[{ name: 'JS Boom-burst', values: V, color: LINE, width: 1.8 }]}
              refs={ZONES.slice(1).map((x) => ({ v: x.min, color: x.color, label: `${x.label} ${x.min}` }))}
              fmt={(v) => v.toFixed(1)} />
          )}
        </ChartCard>

        <ChartCard title={`구성 지표 ${count}개`} info="상태는 각 지표가 최근 20년 안에서 어디쯤인지예요. 누르면 흐름이 열려요">
          {d.indicators.map((g) => (
            <div key={g.category}>
              <div className="sub-label">{g.category}</div>
              {g.items.map((it) => {
                const zc = zoneByLabel(it.status).color;
                const isOpen = open === it.name;
                const hh = (it.history ?? []).slice(-120);
                return (
                  <div key={it.name} className="est-row">
                    <button className="est-head" onClick={() => setOpen(isOpen ? null : it.name)}>
                      <span className="est-name" style={{ width: 'auto', flex: 1 }}>
                        <b>{it.name}</b>
                        <em>{it.note}{it.weight != null ? ` · 비중 ${it.weight.toFixed(1)}%` : ''}</em>
                      </span>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{it.value}{fmtUnit(it)}</span>
                      <span className="badge" style={{ background: zc + '22', color: zc, minWidth: 34, textAlign: 'center' }}>{it.status}</span>
                      <span className="muted">{isOpen ? '▾' : '▸'}</span>
                    </button>
                    {isOpen && hh.length > 1 && (
                      <>
                        <LinesChart labels={hh.map((x) => x.date.slice(2, 7).replace('-', '.'))} height={120}
                          series={[{ name: it.name, values: hh.map((x) => x.value), color: zc === '#9aa3ae' ? '#7c5cff' : zc }]}
                          fmt={(v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('ko-KR') : v.toFixed(2))} />
                        <div className="muted" style={{ fontSize: 11.5, margin: '2px 0 6px' }}>
                          최근 10년 · 위기 쪽 백분위 {it.percentile}% (90 이상 위기, 70 이상 둔화, 30 미만 호조, 10 미만 과열)
                          {it.weight === 0 ? ' · 지금 가중치는 0이라 지수에 반영되지 않아요' : ''}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </ChartCard>

        <details className="ccard method">
          <summary>어떻게 계산하나요?</summary>
          <p><b>1.</b> 미국 경기 선행지표 10개(소비자신뢰, 설비투자 주문, 실업수당 청구, 건축허가, 제조업 근로시간, 회사채 스프레드, 시카고연준 금융여건, S&amp;P500, VIX, M2)를 월간으로 모아요. 일부는 전년 대비 증가율로 바꿔요.</p>
          <p><b>2.</b> 지표마다 최근 20년(240개월) 안에서 현재값의 백분위를 구하고, 위기 쪽이 높아지도록 방향을 맞춰요.</p>
          <p><b>3.</b> 다음 분기 GDP를 가장 잘 맞히는 가중치(부호 제약 릿지 회귀)로 합친 뒤 100에서 빼서, 0(위기)~100(과열) 지수로 만들어요.</p>
          <p><b>4.</b> 구간 경계({ZONES.slice(1).map((x) => x.min).join(' / ')})는 지수 실제 분포의 10·30·70·90 백분위예요.</p>
          {m.oosR2 != null && <p>가중치 갱신 {m.updated} · 표본 밖 GDP 설명력 R² {(m.oosR2 * 100).toFixed(1)}% (표본 {m.nObs}분기)</p>}
          <p>바탕화면 APP 프로젝트의 GitHub Actions가 매월 6일 갱신해요. 투자 조언이 아닌 참고 지표예요.</p>
        </details>
      </div>
    </div>
  );
}
