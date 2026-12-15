"use client";
import React from 'react';
import { colorOf, pct, UP, DOWN } from '../lib/series';
export const Back = ({ onBack, title }) => (
  <div className="topbar"><button className="iconbtn" onClick={onBack} aria-label="뒤로">‹</button><div className="topbar-title">{title}</div><div style={{ width: 32 }} /></div>
);
export const Card = ({ children, style, onClick }) => <div className={`card${onClick ? ' tap' : ''}`} style={style} onClick={onClick}>{children}</div>;
export const Section = ({ title, hint, children }) => (
  <div style={{ marginTop: 20 }}><div className="sec-head"><span>{title}</span>{hint && <em>{hint}</em>}</div>{children}</div>
);
export const Pct = ({ v, bold }) => <span style={{ color: colorOf(v), fontWeight: bold ? 700 : 500 }}>{pct(v)}</span>;
export const Tabs = ({ items, value, onChange }) => (
  <div className="seg">{items.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>
);
export const Spark = ({ data, up, w = 64, h = 26 }) => {
  const mn = Math.min(...data), mx = Math.max(...data), sp = mx - mn || 1;
  const p = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - 2 - ((v - mn) / sp) * (h - 4)}`).join(' ');
  return <svg width={w} height={h}><polyline points={p} fill="none" stroke={up ? UP : DOWN} strokeWidth="1.6" strokeLinejoin="round" /></svg>;
};
