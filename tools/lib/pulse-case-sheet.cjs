'use strict';

const brandFont = require('./브랜드폰트.js');

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function publicLink(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('작품과 근거에는 공개 HTTPS 주소가 필요합니다.');
  }
  return escapeHtml(url.href);
}

function renderCard(card) {
  const { key, title, industries, moods, sentences, posterUrl, alt, workUrl, award } = card;
  if (!/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(posterUrl)) {
    throw new Error('공개 대표 컷을 WebP로 포함해야 합니다.');
  }
  const tags = (label, values) => `<div><dt>${label}</dt><dd>${values.map(escapeHtml).join(' · ')}</dd></div>`;
  const basis = award?.basis.replace(/^(\d{4})-(\d{2})-(\d{2}) 최종 선정\(사무국 메일\)$/, (_, year, month, day) =>
    `${year}년 ${Number(month)}월 ${Number(day)}일 공모 사무국의 선정 안내 메일로 확인했습니다.`);
  const awardBlock = award ? `
        <section class="award">
          <h3>수상 근거</h3>
          <p><strong>${escapeHtml(award.claim)}</strong></p>
          <p>${escapeHtml(basis)}${award.sourceUrl ? ` <a href="${publicLink(award.sourceUrl)}">공개 표기 보기</a>` : ''}</p>
        </section>` : '';
  const terms = [key, title, ...industries, ...moods, ...(card.aliases || []), ...sentences];
  if (award) terms.push(award.claim, award.basis);
  const quote = [title, sentences.join(' '), workUrl];
  if (award) quote.push(award.claim);
  if (award?.sourceUrl) quote.push(award.sourceUrl);

  return `<article id="${escapeHtml(key)}" data-terms="${escapeHtml(terms.join(' '))}">
      <h2><a href="#${escapeHtml(encodeURIComponent(key))}">${escapeHtml(title)}</a></h2>
      <dl>${tags('업종', industries)}${tags('분위기', moods)}</dl>
      <img class="poster" src="${posterUrl}" alt="${escapeHtml(alt)}">
      <div class="details">
        <p class="summary">${sentences.map(escapeHtml).join(' ')}</p>${awardBlock}
        <footer>
          <a class="work-link" href="${publicLink(workUrl)}">작품 보기</a>
          <button type="button" class="copy">견적용 사례 복사</button>
          <button type="button" class="print">이 사례 인쇄</button>
        </footer>
        <p class="copy-status" role="status"></p>
        <textarea class="copy-text" aria-label="직접 복사할 사례" rows="6" readonly hidden>${escapeHtml(quote.join('\n'))}</textarea>
      </div>
    </article>`;
}

// The browser code reads the escaped DOM. No catalog data is interpolated into a script.
function enableCaseBook() {
  const search = document.querySelector('input[type="search"]');
  const clear = document.querySelector('.clear');
  const status = document.querySelector('.count');
  const cards = [...document.querySelectorAll('article')];
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[·・ᆞ「」]/g, ' ');

  function filter() {
    const words = normalize(search.value).split(/\s+/).filter(Boolean);
    let count = 0;
    for (const card of cards) {
      const text = normalize(card.dataset.terms).replace(/\s+/g, '');
      card.hidden = !words.every(word => text.includes(word));
      if (!card.hidden) count++;
    }
    status.textContent = count ? '작품 ' + count + '편' : '조건에 맞는 작품이 없습니다.';
    clear.disabled = !search.value;
  }
  search.form.addEventListener('submit', event => event.preventDefault());
  search.addEventListener('input', filter);
  clear.addEventListener('click', () => {
    search.value = '';
    filter();
    search.focus();
  });
  for (const card of cards) {
    const copy = card.querySelector('.copy');
    const manual = card.querySelector('.copy-text');
    const feedback = card.querySelector('.copy-status');
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(manual.value);
        manual.hidden = true;
        feedback.textContent = '견적용 사례를 복사했습니다.';
      } catch {
        feedback.textContent = '자동 복사를 사용할 수 없습니다. 선택한 내용을 직접 복사해 주세요.';
        manual.hidden = false;
        manual.focus();
        manual.select();
      }
    });
    card.querySelector('.print').addEventListener('click', () => {
      for (const item of cards) item.classList.toggle('print-selected', item === card);
      window.print();
    });
  }
  window.addEventListener('afterprint', () => {
    for (const card of cards) card.classList.remove('print-selected');
  });
}

function renderCaseBook(cards) {
  const tags = new Set(cards.flatMap(card => [...card.industries, ...card.moods, ...(card.aliases || [])]));
  const options = Array.from(tags, tag => `<option value="${escapeHtml(tag)}"></option>`);
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PULSE 작품 사례집</title>
${brandFont.블록()}
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #efebe4; color: #0a0a0c; font: 16px/1.55 'SUIT Variable', sans-serif; word-break: keep-all; overflow-wrap: anywhere; }
  .book { width: min(100% - 40px, 920px); margin: 0 auto 64px; }
  header { padding: clamp(32px, 7vw, 72px) 0 24px; }
  h1, h2, h3, p, dl, dd { margin: 0; }
  h1 { font-size: clamp(36px, 6vw, 68px); }
  h1, h2 { line-height: 1.15; letter-spacing: -.045em; }
  form { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  label { width: 100%; font-weight: 700; }
  button, input { font: inherit; }
  button { cursor: pointer; }
  input { flex: 1; min-width: 140px; padding: 9px 12px; border: 1px solid #676362; background: white; color: #0a0a0c; border-radius: 0; }
  button, .work-link { padding: 8px 14px; border: 1px solid #696564; background: transparent; color: inherit; text-decoration: none; }
  button:disabled { opacity: .55; cursor: default; }
  a { color: #892352; text-underline-offset: 3px; }
  :focus-visible { outline: 3px solid #99295d; outline-offset: 3px; }
  .count { padding: 12px 0; color: #514b48; }
  .copy-status:not(:empty) { margin-top: 8px; color: #514b48; }
  .copy-text { width: 100%; margin-top: 8px; padding: 9px 12px; font: inherit; resize: vertical; }
  article { border-top: 2px solid #0a0a0c; margin: 0 0 54px; padding-top: 20px; scroll-margin-top: 12px; }
  h2 { font-size: clamp(28px, 5vw, 46px); }
  h2 a { color: inherit; text-decoration: none; }
  dl, dl div, footer { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
  dl { margin: 12px 0; gap: 6px 24px; font-size: 14px; }
  dt { color: #595451; }
  dd { font-weight: 650; }
  .poster { display: block; width: 100%; height: auto; max-height: 450px; object-fit: contain; background: #0a0a0c; }
  .details { padding-top: 16px; }
  .summary { max-width: 48em; font-size: clamp(17px, 2.4vw, 21px); line-height: 1.6; }
  .award { margin: 18px 0 0; padding-left: 14px; border-left: 3px solid #99295d; }
  h3 { font-size: 14px; color: #892352; }
  .award p { margin-top: 3px; }
  footer { margin-top: 20px; }
  .work-link { color: #fff; background: #0a0a0c; border-color: #0a0a0c; font-weight: 700; }
  @page { size: A4 portrait; margin: 16mm; }
  @media print {
    body { background: white; color: black; font-size: 11pt; }
    .book { width: auto; margin: 0; }
    header, form, [role=status], .copy, .copy-text, .print { display: none; }
    article { margin: 0; padding-top: 4mm; break-inside: avoid; break-after: page; }
    article:last-of-type { break-after: auto; }
    body:has(.print-selected) article:not(.print-selected) { display: none; }
    .print-selected { break-after: auto; }
    h2 { font-size: 25pt; }
    .poster { max-height: 105mm; }
    .summary { font-size: 13pt; }
    .work-link { color: black; background: none; border: 0; padding: 0; }
    .work-link::after { content: ' ' attr(href); font-weight: normal; }
    .award a::after { content: ' (' attr(href) ')'; }
  }
</style>
</head>
<body>
  <main class="book">
    <header><h1>PULSE 작품 사례집</h1></header>
    <form role="search">
      <label for="case-search">사례 검색</label>
      <input type="search" id="case-search" list="case-tags" placeholder="업종, 분위기 또는 작품명" autocomplete="off">
      <datalist id="case-tags">${options.join('')}</datalist>
      <button type="button" class="clear" disabled>검색 지우기</button>
    </form>
    <p class="count" role="status">${cards.length ? '작품 ' + cards.length + '편' : '공개가 확인된 작품이 없습니다.'}</p>
    ${cards.map(renderCard).join('\n    ')}
  </main>
  <script>(${enableCaseBook.toString()})();</script>
</body>
</html>
`;
}

module.exports = { renderCaseBook };
