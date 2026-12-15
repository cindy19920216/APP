"use client";
import React, { useState } from 'react';

const W = 340, PAD = { l: 34, r: 34, t: 22, b: 18 };
const nfmt = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('ko-KR') : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));

function useHover(n, padL, padR) {
  const [hover, setHover] = useState(null);
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
    const i = Math.round((((t / r.width) * W - padL) / (W - padL - padR)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  return [hover, onMove, () => setHover(null)];
}

const scale = (vals, H) => {
  const f = vals.filter((v) => v != null && isFinite(v));
  let mn = Math.min(...f), mx = Math.max(...f);
  const sp = mx - mn || Math.abs(mx) || 1; mn -= sp * 0.06; mx += sp * 0.06;
  return { mn, mx, y: (v) => PAD.t + (1 - (v - mn) / (mx - mn)) * (H - PAD.t - PAD.b) };
};

/**
 * 선 차트 (이중 축 지원)
 * series: [{ name, values, color, dash?, axis?: 'left'|'right', width? }]
 * refs: [{ v, color, label }] 왼쪽 축 기준 수평선 / markers: [{ i, n, color }]
 */
export function LinesChart({ labels, series, height = 170, refs = [], markers = [], fmt = nfmt, fmtRight = nfmt }) {
  const n = labels.length;
  const [hover, onMove, onLeave] = useHover(n, PAD.l, PAD.r);
  if (n < 2) return null;
  const H = height;
  const left = series.filter((s) => s.axis !== 'right'), right = series.filter((s) => s.axis === 'right');
  const L = scale([...left.flatMap((s) => s.values), ...refs.map((r) => r.v)], H);
  const R = right.length ? scale(right.flatMap((s) => s.values), H) : null;
  const x = (i) => PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
  const path = (vals, y) => {
    let d = '', pen = false;
    vals.forEach((v, i) => { if (v == null || !isFinite(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };
  const ticks = [0, 0.5, 1];
  const step = Math.max(1, Math.ceil(n / 4));
  const hi = hover ?? n - 1;
  return (
    <div>
      <div className="chart-tip">
        <span className="muted">{labels[hi]}</span>
        {series.map((s) => s.values[hi] != null && (
          <span key={s.name}><i style={{ background: s.color }} />{s.name} <b>{(s.axis === 'right' ? fmtRight : fmt)(s.values[hi])}</b></span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', touchAction: 'pan-y' }} onMouseMove={onMove} onTouchMove={onMove} onMouseLeave={onLeave}>
        {ticks.map((t) => {
          const yy = PAD.t + t * (H - PAD.t - PAD.b);
          return (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={yy} y2={yy} stroke="#eef1f6" />
              <text x={PAD.l - 4} y={yy + 3} fontSize="8.5" fill="#8b93a7" textAnchor="end">{fmt(L.mx - t * (L.mx - L.mn))}</text>
              {R && <text x={W - PAD.r + 4} y={yy + 3} fontSize="8.5" fill="#8b93a7">{fmtRight(R.mx - t * (R.mx - R.mn))}</text>}
            </g>
          );
        })}
        {refs.map((r) => (
          <g key={r.label}>
            <line x1={PAD.l} x2={W - PAD.r} y1={L.y(r.v)} y2={L.y(r.v)} stroke={r.color} strokeDasharray="3 3" />
            <text x={W - PAD.r - 2} y={L.y(r.v) - 3} fontSize="8.5" fill={r.color} textAnchor="end">{r.label}</text>
          </g>
        ))}
        {series.map((s) => (
          <path key={s.name} d={path(s.values, s.axis === 'right' ? R.y : L.y)} fill="none" stroke={s.color} strokeWidth={s.width ?? 1.8}
            strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {markers.map((m) => {
          const v = left[0].values[m.i]; if (v == null) return null;
          return (
            <g key={m.i}>
              <circle cx={x(m.i)} cy={L.y(v)} r="7" fill={m.color} />
              <text x={x(m.i)} y={L.y(v) + 3} fontSize="8.5" fill="#fff" fontWeight="700" textAnchor="middle">{m.n}</text>
            </g>
          );
        })}
        {labels.map((l, i) => (i === n - 1 || (i % step === 0 && n - 1 - i >= step / 2)) && (
          <text key={i} x={x(i)} y={H - 4} fontSize="8.5" fill="#8b93a7" textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{l}</text>
        ))}
        <line x1={x(hi)} x2={x(hi)} y1={PAD.t} y2={H - PAD.b} stroke="#c9cfdd" strokeDasharray="2 3" />
        {series.map((s) => s.values[hi] != null && <circle key={s.name} cx={x(hi)} cy={(s.axis === 'right' ? R.y : L.y)(s.values[hi])} r="3" fill={s.color} />)}
      </svg>
    </div>
  );
}

/** 막대 차트. values 음수 허용 */
export function BarsChart({ labels, values, color = '#2b4ae0', height = 160, fmt = nfmt, unit = '' }) {
  const n = labels.length;
  const pl = 30, pr = 6;
  const [hover, onMove, onLeave] = useHover(n, pl, pr);
  if (!n) return null;
  const H = height, t = 22, b = 18;
  const mx = Math.max(0, ...values), mn = Math.min(0, ...values), sp = mx - mn || 1;
  const y = (v) => t + (1 - (v - mn) / sp) * (H - t - b);
  const bw = (W - pl - pr) / n;
  const hi = hover ?? n - 1;
  const step = Math.max(1, Math.ceil(n / 5));
  return (
    <div>
      <div className="chart-tip"><span className="muted">{labels[hi]}</span><span><b>{fmt(values[hi])}{unit}</b></span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', touchAction: 'pan-y' }} onMouseMove={onMove} onTouchMove={onMove} onMouseLeave={onLeave}>
        {[mx, (mx + mn) / 2, mn].map((v, k) => (
          <g key={k}><line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke="#eef1f6" /><text x={pl - 4} y={y(v) + 3} fontSize="8.5" fill="#8b93a7" textAnchor="end">{fmt(v)}</text></g>
        ))}
        {values.map((v, i) => (
          <rect key={i} x={pl + i * bw + bw * 0.15} width={bw * 0.7} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))}
            rx="1.5" fill={v < 0 ? '#2b6de0' : color} opacity={i === hi ? 1 : 0.55} />
        ))}
        {labels.map((l, i) => (n - 1 - i) % step === 0 && <text key={i} x={i === n - 1 ? W - pr : pl + i * bw + bw / 2} y={H - 4} fontSize="8.5" fill="#8b93a7" textAnchor={i === n - 1 ? 'end' : 'middle'}>{l}</text>)}
      </svg>
    </div>
  );
}

/** 긴 시계열을 최대 max개 점으로 줄인다 (마지막 점 유지) */
export function thin(arrs, max = 500) {
  const n = arrs[0].length;
  if (n <= max) return arrs;
  const step = n / max, idx = [];
  for (let k = 0; k < max - 1; k++) idx.push(Math.floor(k * step));
  idx.push(n - 1);
  return arrs.map((a) => idx.map((i) => a[i]));
}

/** 위(빨강)·아래(파랑)로 갈라지는 막대: 신고가/신저가 종목 수 등 */
export function DivergingBars({ labels, up, down, upName = '위', downName = '아래', height = 140 }) {
  const n = labels.length;
  const pl = 26, pr = 6;
  const [hover, onMove, onLeave] = useHover(n, pl, pr);
  if (!n) return null;
  const H = height, t = 8, b = 18;
  const mx = Math.max(1, ...up, ...down);
  const mid = t + (H - t - b) / 2, half = (H - t - b) / 2;
  const bw = (W - pl - pr) / n;
  const hi = hover ?? n - 1;
  const step = Math.max(1, Math.ceil(n / 5));
  return (
    <div>
      <div className="chart-tip"><span className="muted">{labels[hi]}</span>
        <span><i style={{ background: '#e5484d' }} />{upName} <b>{up[hi]}</b></span><span><i style={{ background: '#2b6de0' }} />{downName} <b>{down[hi]}</b></span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', touchAction: 'pan-y' }} onMouseMove={onMove} onTouchMove={onMove} onMouseLeave={onLeave}>
        <line x1={pl} x2={W - pr} y1={mid} y2={mid} stroke="#c9cfdd" />
        <text x={pl - 4} y={t + 6} fontSize="8.5" fill="#8b93a7" textAnchor="end">{mx}</text>
        <text x={pl - 4} y={H - b} fontSize="8.5" fill="#8b93a7" textAnchor="end">{mx}</text>
        {labels.map((_, i) => (
          <g key={i} opacity={i === hi ? 1 : 0.6}>
            {up[i] > 0 && <rect x={pl + i * bw + bw * 0.1} width={Math.max(1, bw * 0.8)} y={mid - (up[i] / mx) * half} height={(up[i] / mx) * half} fill="#e5484d" />}
            {down[i] > 0 && <rect x={pl + i * bw + bw * 0.1} width={Math.max(1, bw * 0.8)} y={mid} height={(down[i] / mx) * half} fill="#2b6de0" />}
          </g>
        ))}
        {labels.map((l, i) => (n - 1 - i) % step === 0 && <text key={i} x={i === n - 1 ? W - pr : pl + i * bw + bw / 2} y={H - 4} fontSize="8.5" fill="#8b93a7" textAnchor={i === n - 1 ? 'end' : 'middle'}>{l}</text>)}
      </svg>
    </div>
  );
}
