// -*- coding: utf-8 -*-
// public/data/isabelnet_charts_history.json의 최신 페이지(history[0], 오늘의 차트 5개)를
// 한 페이지짜리 PDF로 렌더링한다. "ISABELNET 오늘의 차트 번역+PDF 알림" 스케줄 작업
// (Claude Code Remote 트리거)에서만 사용 — Claude Code 클라우드 세션에 미리 설치된
// Playwright(require('playwright'))에 의존하므로 GitHub Actions나 로컬 개발 환경에서는
// 실행할 수 없다(그 환경엔 playwright가 없음).
//
// 사용법: node scripts/isabelnet_charts/build_daily_pdf.js <출력 PDF 경로>
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = path.resolve(__dirname, '..', '..');
const outPath = process.argv[2];
if (!outPath) {
  console.error('사용법: node build_daily_pdf.js <출력 PDF 경로>');
  process.exit(1);
}

const historyPath = path.join(BASE, 'public/data/isabelnet_charts_history.json');
if (!fs.existsSync(historyPath)) {
  console.log('isabelnet_charts_history.json 없음 — 조용히 종료');
  process.exit(0);
}
const data = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
if (!Array.isArray(data) || data.length === 0) {
  console.log('history 배열이 비어있음 — 조용히 종료');
  process.exit(0);
}
const entry = data[0];

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const cardsHtml = entry.charts.map((c, i) => {
  const imgPath = path.join(BASE, 'public', c.image);
  const imgSrc = 'file://' + imgPath;
  const titleKo = c.titleKo || c.title;
  const descKo = c.descKo || c.desc || '';
  return `
  <section class="card">
    <div class="card-head"><span class="idx">${i + 1}</span><h2>${esc(titleKo)}</h2></div>
    <img src="${imgSrc}" alt="${esc(c.title)}" />
    <p class="desc">${esc(descKo)}</p>
    <p class="credit">${esc(c.credit)} · ${esc(c.date)}</p>
  </section>`;
}).join('\n');

const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nanum+Gothic:wght@400;700;800&display=swap">
<style>
  :root{
    --paper:#f3f6f3;
    --paper-raised:#ffffff;
    --ink:#16211c;
    --ink-soft:#4c5a52;
    --ink-faint:#7c887f;
    --line:#d8dfd9;
    --accent:#0f6e5e;
    --accent-soft:#e3efe9;
    --accent-ink:#0a4a3f;
    --gold:#a6752c;
  }
  * { box-sizing: border-box; }
  html, body {
    font-family: "Nanum Gothic", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif;
    color: var(--ink);
    background: var(--paper);
    margin: 0;
    padding: 0;
  }
  body { padding: 10mm 9mm 6mm; display: flex; flex-direction: column; }
  header {
    margin-bottom: 8px;
    border-bottom: 1.5px solid var(--ink);
    padding-bottom: 6px;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  header .title-wrap { display: flex; flex-direction: column; }
  header .eyebrow {
    font-size: 7.5px;
    letter-spacing: .12em;
    text-transform: uppercase;
    color: var(--gold);
    font-weight: 800;
    margin-bottom: 8px;
  }
  header h1 { font-size: 16px; font-weight: 700; margin: 0; }
  header .sub { font-size: 8.5px; color: var(--ink-faint); text-align: right; }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px;
    flex: 1;
  }
  .card {
    background: var(--paper-raised);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 6px 7px;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .card:last-child { grid-column: 1 / span 2; }
  .card-head { display: flex; align-items: flex-start; gap: 5px; margin-bottom: 4px; }
  .idx {
    flex: 0 0 auto;
    font-size: 9px;
    font-weight: 800;
    color: var(--paper-raised);
    background: var(--accent);
    border-radius: 8px;
    padding: 1px 6px;
    line-height: 1.4;
  }
  .card h2 { font-size: 11.5px; font-weight: 700; margin: 0; line-height: 1.25; color: var(--ink); }
  .card img {
    width: 100%;
    max-height: 68mm;
    object-fit: contain;
    display: block;
    margin: 2px 0 4px;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: var(--paper-raised);
  }
  .card:last-child img { max-height: 48mm; }
  .desc { font-size: 9px; line-height: 1.4; margin: 0 0 3px; color: var(--ink-soft); }
  .credit { font-size: 7.5px; color: var(--ink-faint); margin: 0; margin-top: auto; }
  .credit a { color: var(--accent-ink); text-decoration: none; }
  footer {
    font-size: 7.5px;
    color: var(--ink-faint);
    text-align: center;
    margin-top: 6px;
    padding-top: 5px;
    border-top: 1px solid var(--line);
  }
</style>
</head>
<body>
  <header>
    <div class="title-wrap">
      <div class="eyebrow">Today's Chart</div>
      <h1>오늘의 차트 — ${esc(entry.runDate)}</h1>
    </div>
    <div class="sub">Herencia · 공부하기 &gt; Econ Idea<br/>ISABELNET 제휴 차트</div>
  </header>
  <div class="grid">
  ${cardsHtml}
  </div>
  <footer>Source: ISABELNET (isabelnet.com) · 제휴 게재</footer>
</body>
</html>`;

const htmlPath = outPath.replace(/\.pdf$/i, '') + '.html';
fs.writeFileSync(htmlPath, html, 'utf8');

(async () => {
  const A4_WIDTH_PX = 794; // 210mm @ 96dpi
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: A4_WIDTH_PX, height: 1123 } });
  await page.goto('file://' + htmlPath, { waitUntil: 'networkidle' });
  const contentHeightPx = await page.evaluate(() => document.documentElement.scrollHeight);
  const PX_TO_MM = 25.4 / 96;
  const heightMm = Math.max(contentHeightPx * PX_TO_MM, 100); // 내용 길이와 무관하게 항상 1페이지로 고정
  await page.pdf({
    path: outPath,
    width: '210mm',
    height: `${heightMm.toFixed(1)}mm`,
    printBackground: true,
    margin: { top: '0mm', bottom: '0mm', left: '0mm', right: '0mm' },
  });
  await browser.close();
  console.log('PDF written to', outPath, '| runDate=', entry.runDate, '| height(mm)=', heightMm.toFixed(1));
})();
