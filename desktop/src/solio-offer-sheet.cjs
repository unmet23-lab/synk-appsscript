'use strict';

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hasNum(value) {
  if (value === null || value === undefined || value === '') return false;
  if (typeof value === 'bigint') return true;
  if (typeof value === 'boolean') return false;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return /^[+-]?\d+$/.test(value.trim());
  return false;
}

function hasStr(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function toBigInt(value) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return BigInt(Math.trunc(value));
  if (typeof value === 'string' && /^[+-]?\d+$/.test(value.trim())) return BigInt(value.trim());
  return 0n;
}

function fmtComma(value) {
  const num = toBigInt(value);
  const negative = num < 0n;
  const digits = (negative ? -num : num).toString();
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return negative ? '-' + formatted : formatted;
}

function fmtWon(value) {
  return fmtComma(value) + '원';
}

function fmtDiscount(value) {
  const num = toBigInt(value);
  if (num === 0n) return '0원';
  const abs = num < 0n ? -num : num;
  return '-' + fmtComma(abs) + '원';
}

function fmtDiff(diff) {
  if (diff > 0n) return '+' + fmtComma(diff) + '원';
  if (diff < 0n) return fmtComma(diff) + '원';
  return '0원';
}

function cleanFontBase64(font) {
  if (typeof font !== 'string' || font.length === 0) return '';
  const stripped = font.trim().replace(/^data:[^,]*;base64,/i, '');
  return stripped.replace(/[^A-Za-z0-9+/=]/g, '');
}

function cleanLogoDataUri(logo) {
  if (typeof logo !== 'string') return '';
  const compact = logo.trim().replace(/\s+/g, '');
  if (!compact) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(compact)) {
    return compact;
  }
  return '';
}

function html(d) {
  const data = d && typeof d === 'object' ? d : {};
  const facts = data.facts && typeof data.facts === 'object' ? data.facts : {};

  const fontB64 = cleanFontBase64(data.font);
  const safeLogo = cleanLogoDataUri(data.logo);

  const isRevised = hasNum(data.before);
  const docTitle = isRevised ? '변경 견적서' : '견적서';

  const brandHtml = hasStr(data.brand)
    ? `<div class="brand-name">${esc(data.brand)}</div>`
    : '<div class="brand-name"></div>';
  const logoHtml = safeLogo
    ? `<img class="brand-logo" src="${esc(safeLogo)}" alt="">`
    : '';
  const dateHtml = hasStr(data.date)
    ? `<div class="doc-date">작성일 ${esc(data.date)}</div>`
    : '';

  const amountRows = [];

  if (hasNum(data.fee)) {
    amountRows.push(
      `<tr class="row-normal"><th scope="row">옵션 총액</th><td class="cell-money">${fmtWon(data.fee)}</td></tr>`
    );
  }

  if (hasNum(data.discount)) {
    amountRows.push(
      `<tr class="row-normal"><th scope="row">할인 총액</th><td class="cell-money">${fmtDiscount(data.discount)}</td></tr>`
    );
  }

  if (isRevised) {
    const beforeVal = toBigInt(data.before);
    const totalVal = toBigInt(data.total);
    const diffVal = totalVal - beforeVal;
    amountRows.push(
      `<tr class="row-group-start"><th scope="row">이전 총액</th><td class="cell-money">${fmtWon(beforeVal)}</td></tr>`,
      `<tr class="row-normal"><th scope="row">차액</th><td class="cell-money cell-diff">${fmtDiff(diffVal)}</td></tr>`,
      `<tr class="row-total"><th scope="row">변경 후 합계</th><td class="cell-money">${fmtWon(totalVal)}</td></tr>`
    );
  } else if (hasNum(data.total)) {
    amountRows.push(
      `<tr class="row-total"><th scope="row">총액</th><td class="cell-money">${fmtWon(data.total)}</td></tr>`
    );
  }

  const hasPaid = hasNum(data.paid);
  const hasLeft = hasNum(data.left);

  if (hasPaid) {
    amountRows.push(
      `<tr class="row-settlement${!hasLeft ? ' row-settlement-end' : ''}"><th scope="row">선입금 <span class="inline-tag">판매자 입력 기준</span></th><td class="cell-money">${fmtWon(data.paid)}</td></tr>`
    );
  }

  if (hasLeft) {
    amountRows.push(
      `<tr class="row-settlement row-settlement-end"><th scope="row">잔금 <span class="inline-tag">판매자 입력 기준</span></th><td class="cell-money">${fmtWon(data.left)}</td></tr>`
    );
  }

  const confirmedFactRows = [];
  const pendingFactRows = [];

  if (hasStr(facts.promised)) {
    confirmedFactRows.push(
      `<tr class="fact-row fact-confirmed"><td class="fact-kind"><span class="status-pill pill-confirmed">판매자 확정</span></td><th scope="row" class="fact-label">확정 납기일</th><td class="fact-val">${esc(facts.promised)}</td></tr>`
    );
  }

  if (hasNum(facts.revisions)) {
    confirmedFactRows.push(
      `<tr class="fact-row fact-confirmed"><td class="fact-kind"><span class="status-pill pill-confirmed">판매자 확정</span></td><th scope="row" class="fact-label">포함 수정 횟수</th><td class="fact-val">${fmtComma(facts.revisions)}회</td></tr>`
    );
  }

  if (hasStr(facts.payBy)) {
    confirmedFactRows.push(
      `<tr class="fact-row fact-confirmed"><td class="fact-kind"><span class="status-pill pill-seller">판매자 입력</span></td><th scope="row" class="fact-label">잔금일</th><td class="fact-val">${esc(facts.payBy)}</td></tr>`
    );
  }

  if (hasStr(facts.wish)) {
    const dividerClass = confirmedFactRows.length > 0 && pendingFactRows.length === 0 ? ' fact-divider' : '';
    pendingFactRows.push(
      `<tr class="fact-row fact-pending${dividerClass}"><td class="fact-kind"><span class="status-pill pill-pending">고객 요청(확정 전)</span></td><th scope="row" class="fact-label">요청 희망일</th><td class="fact-val">${esc(facts.wish)} <span class="pending-mark">(미확정)</span></td></tr>`
    );
  }

  if (hasNum(facts.requested)) {
    const dividerClass = confirmedFactRows.length > 0 && pendingFactRows.length === 0 ? ' fact-divider' : '';
    pendingFactRows.push(
      `<tr class="fact-row fact-pending${dividerClass}"><td class="fact-kind"><span class="status-pill pill-pending">고객 요청(확정 전)</span></td><th scope="row" class="fact-label">수정 요청 횟수</th><td class="fact-val">${fmtComma(facts.requested)}회 <span class="pending-mark">(미확정)</span></td></tr>`
    );
  }

  const allFactRows = confirmedFactRows.concat(pendingFactRows);
  const factsSectionHtml = allFactRows.length > 0
    ? `<section class="facts-section">
        <h2 class="section-heading">일정 및 수정 기준</h2>
        <table class="facts-table">
          <colgroup>
            <col class="col-fact-kind">
            <col class="col-fact-label">
            <col class="col-fact-val">
          </colgroup>
          <tbody>
            ${allFactRows.join('\n            ')}
          </tbody>
        </table>
      </section>`
    : '';

  const hasTerms = hasStr(data.terms);
  const termsSectionHtml = hasTerms
    ? `<section class="terms-section">
      <h2 class="section-heading">전달 조건</h2>
      <div class="terms-body">${esc(data.terms)}</div>
    </section>`
    : '';

  const fontFaceCss = `@font-face {
      font-family: 'SUIT';
      src: url('data:font/woff2;base64,${fontB64}') format('woff2');
      font-weight: 100 900;
      font-style: normal;
      font-display: block;
    }`;

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <title>${docTitle}</title>
  <style>
    ${fontFaceCss}

    @page {
      size: A4;
      margin: 0;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      width: 210mm;
      background: #ffffff;
      color: #111111;
      font-family: 'SUIT', -apple-system, BlinkMacSystemFont, 'Malgun Gothic', sans-serif;
      font-size: 9.5pt;
      line-height: 1.48;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .sheet {
      width: 210mm;
      padding: 0 18mm;
      margin: 0;
    }

    .core-block {
      padding-top: 16mm;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .core-block:last-child {
      padding-bottom: 15mm;
    }

    .doc-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6mm;
      padding-bottom: 5.5mm;
      border-bottom: 1.25px solid #111111;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 4mm;
      min-width: 0;
      flex: 1 1 auto;
    }

    .brand-logo {
      display: block;
      width: auto;
      height: auto;
      max-width: 16mm;
      max-height: 16mm;
      flex-shrink: 0;
    }

    .brand-name {
      min-width: 0;
      font-size: 13pt;
      font-weight: 700;
      line-height: 1.35;
      letter-spacing: -0.01em;
      color: #000000;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }

    .doc-meta {
      flex-shrink: 0;
      text-align: right;
    }

    .doc-title {
      margin: 0;
      font-size: 17.5pt;
      font-weight: 700;
      line-height: 1.2;
      letter-spacing: -0.02em;
      color: #000000;
      white-space: nowrap;
    }

    .doc-date {
      margin-top: 1.8mm;
      font-size: 8.8pt;
      font-weight: 400;
      color: #444444;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .pricing-section {
      margin-top: 6mm;
    }

    .item-table,
    .amount-table,
    .facts-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
    }

    .col-product {
      width: auto;
    }

    .col-qty {
      width: 26mm;
    }

    .col-unit {
      width: 30mm;
    }

    .col-money {
      width: 58mm;
    }

    .col-amount-label {
      width: auto;
    }

    .item-table thead th {
      padding: 2.2mm 1.8mm;
      font-size: 8.5pt;
      font-weight: 600;
      color: #333333;
      border-top: 0.75px solid #111111;
      border-bottom: 0.75px solid #888888;
      text-align: left;
    }

    .item-table thead th.th-qty,
    .item-table thead th.th-money {
      text-align: right;
    }

    .item-table thead th.th-unit {
      text-align: center;
    }

    .item-table thead th:first-child,
    .item-table tbody td:first-child {
      padding-left: 0.5mm;
    }

    .item-table thead th:last-child,
    .item-table tbody td:last-child,
    .amount-table tbody td:last-child {
      padding-right: 0.5mm;
    }

    .item-table tbody td {
      padding: 3.2mm 1.8mm;
      vertical-align: top;
      border-bottom: 0.75px solid #cccccc;
      font-size: 9.8pt;
      color: #111111;
    }

    .cell-product {
      font-weight: 500;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }

    .cell-qty {
      text-align: right;
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
      overflow-wrap: anywhere;
    }

    .cell-unit {
      text-align: center;
      color: #333333;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }

    .cell-money {
      text-align: right;
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
      white-space: nowrap;
    }

    .amount-table {
      margin-top: 2.5mm;
    }

    .amount-table tbody th,
    .amount-table tbody td {
      padding: 2.3mm 1.8mm;
      vertical-align: middle;
      border-bottom: 0.75px solid #e2e2e2;
      font-size: 9.5pt;
    }

    .amount-table tbody th {
      padding-left: 0.5mm;
      text-align: left;
      font-weight: 400;
      color: #333333;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }

    .amount-table tr.row-group-start th,
    .amount-table tr.row-group-start td {
      border-top: 0.75px solid #888888;
    }

    .amount-table td.cell-diff {
      font-weight: 600;
      color: #111111;
    }

    .amount-table tr.row-total th,
    .amount-table tr.row-total td {
      padding-top: 3mm;
      padding-bottom: 3mm;
      border-top: 1px solid #111111;
      border-bottom: 1.25px solid #111111;
      color: #000000;
    }

    .amount-table tr.row-total th {
      font-size: 10.5pt;
      font-weight: 700;
    }

    .amount-table tr.row-total td {
      font-size: 11.2pt;
      font-weight: 700;
    }

    .amount-table tr.row-settlement th,
    .amount-table tr.row-settlement td {
      color: #222222;
      border-bottom: 0.75px solid #dcdcdc;
    }

    .amount-table tr.row-settlement-end th,
    .amount-table tr.row-settlement-end td {
      border-bottom: 0.75px solid #888888;
    }

    .inline-tag {
      display: inline-block;
      margin-left: 1.8mm;
      padding: 0.2mm 1.4mm;
      font-size: 7.8pt;
      font-weight: 500;
      line-height: 1.35;
      color: #444444;
      border: 0.75px solid #999999;
      vertical-align: middle;
    }

    .basis-notice {
      margin: 2.4mm 0 0;
      font-size: 8.2pt;
      line-height: 1.45;
      color: #444444;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }

    .section-heading {
      margin: 0 0 2.2mm;
      font-size: 9pt;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: #111111;
      break-after: avoid;
      page-break-after: avoid;
    }

    .facts-section {
      margin-top: 6.5mm;
    }

    .col-fact-kind {
      width: 34mm;
    }

    .col-fact-label {
      width: 36mm;
    }

    .col-fact-val {
      width: auto;
    }

    .facts-table {
      border-top: 0.75px solid #111111;
    }

    .facts-table td,
    .facts-table th {
      padding: 2.2mm 1.5mm;
      vertical-align: middle;
      border-bottom: 0.75px solid #dddddd;
      font-size: 9.2pt;
    }

    .facts-table td.fact-kind {
      padding-left: 0.5mm;
    }

    .facts-table td.fact-val {
      padding-right: 0.5mm;
      word-break: keep-all;
      overflow-wrap: anywhere;
      font-variant-numeric: tabular-nums;
    }

    .facts-table th.fact-label {
      text-align: left;
      font-weight: 500;
      color: #333333;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }

    .facts-table tr.fact-confirmed td.fact-val {
      font-weight: 600;
      color: #000000;
    }

    .facts-table tr.fact-pending th.fact-label,
    .facts-table tr.fact-pending td.fact-val {
      font-weight: 400;
      color: #444444;
    }

    .facts-table tr.fact-divider td,
    .facts-table tr.fact-divider th {
      border-top: 0.75px solid #888888;
    }

    .status-pill {
      display: inline-block;
      padding: 0.35mm 1.6mm;
      font-size: 7.8pt;
      line-height: 1.3;
      white-space: nowrap;
    }

    .pill-confirmed {
      font-weight: 700;
      color: #000000;
      border: 0.9px solid #111111;
    }

    .pill-seller {
      font-weight: 600;
      color: #222222;
      border: 0.75px solid #555555;
    }

    .pill-pending {
      font-weight: 500;
      color: #444444;
      border: 0.75px dashed #666666;
    }

    .pending-mark {
      font-size: 8.3pt;
      color: #555555;
    }

    .terms-section {
      padding-top: 7mm;
      padding-bottom: 15mm;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .terms-body {
      padding-top: 2.6mm;
      border-top: 0.75px solid #111111;
      font-size: 9pt;
      line-height: 1.58;
      color: #222222;
      white-space: pre-wrap;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }
  </style>
</head>
<body>
  <main class="sheet">
    <div class="core-block">
      <header class="doc-header">
        <div class="brand-group">${logoHtml}${brandHtml}</div>
        <div class="doc-meta">
          <h1 class="doc-title">${docTitle}</h1>
          ${dateHtml}
        </div>
      </header>

      <section class="pricing-section">
        <table class="item-table">
          <colgroup>
            <col class="col-product">
            <col class="col-qty">
            <col class="col-unit">
            <col class="col-money">
          </colgroup>
          <thead>
            <tr>
              <th scope="col">품목</th>
              <th scope="col" class="th-qty">수량</th>
              <th scope="col" class="th-unit">단위</th>
              <th scope="col" class="th-money">단가</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="cell-product">${esc(data.product)}</td>
              <td class="cell-qty">${hasNum(data.qty) ? fmtComma(data.qty) : ''}</td>
              <td class="cell-unit">${esc(data.unit)}</td>
              <td class="cell-money">${hasNum(data.price) ? fmtWon(data.price) : ''}</td>
            </tr>
          </tbody>
        </table>

        <table class="amount-table">
          <colgroup>
            <col class="col-amount-label">
            <col class="col-money">
          </colgroup>
          <tbody>
            ${amountRows.join('\n            ')}
          </tbody>
        </table>

        <p class="basis-notice">본 문서는 판매자 입력 기준의 견적 안내서이며, 적힌 선입금과 잔금을 비롯한 모든 금액은 실제 결제나 입금 완료를 증명하지 않습니다.</p>
      </section>

      ${factsSectionHtml}
    </div>
    ${termsSectionHtml}
  </main>
</body>
</html>`;
}

module.exports = { html };
