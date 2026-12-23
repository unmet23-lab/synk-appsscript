import {
  CURRENCY_LABEL, formatDecimalMoney, isCurrencyProvisional, isPositiveAmountString,
} from './domain.mjs';
import { fmtKoMonth } from './management-data.mjs';
import { makeEl } from './dom.mjs';

export function createSummary({ doc, uid, state }) {
  // 왼쪽 3-2: 통화별 합계
  const totalsSection = makeEl(doc, 'section', 'rev-section');
  totalsSection.setAttribute('aria-labelledby', `${uid}-sec-totals`);
  const totalsHead = makeEl(doc, 'div', 'rev-sec-head');
  const totalsTitle = makeEl(doc, 'h3', 'rev-sec-title', '통화별 합계');
  totalsTitle.id = `${uid}-sec-totals`;
  const totalsSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '매출과 입금, 비용은 고른 달, 미수와 연체는 오늘 기준입니다.'
  );
  totalsHead.append(totalsTitle, totalsSub);
  const totalsBody = makeEl(doc, 'div', 'rev-totals-stack');
  totalsSection.append(totalsHead, totalsBody);

  // 왼쪽 3-3: 담당 부서 및 사업별 합계
  const deptSection = makeEl(doc, 'section', 'rev-section');
  deptSection.setAttribute('aria-labelledby', `${uid}-sec-depts`);
  const deptHead = makeEl(doc, 'div', 'rev-sec-head');
  const deptTitle = makeEl(doc, 'h3', 'rev-sec-title', '부서와 사업별 합계');
  deptTitle.id = `${uid}-sec-depts`;
  const deptSub = makeEl(doc, 'p', 'rev-sec-sub', '부서 또는 사업과 통화별 상세 집계입니다.');
  deptHead.append(deptTitle, deptSub);
  const deptBody = makeEl(doc, 'div', 'rev-dept-body');
  deptSection.append(deptHead, deptBody);

  // 맨 위 큰 숫자 띠(이번 달 매출, 미수, 지출, 차액). 통화별 합계와 같은 자료만 보인다.
  const kpiBand = makeEl(doc, 'div', 'rev-kpi-band');
  kpiBand.setAttribute('aria-label', '이번 달 숫자');
  kpiBand.hidden = true;

  function renderKpiBand() {
    const row = state.totals.find(r => r.currency === 'KRW') || state.totals[0];
    if (!row) {
      kpiBand.replaceChildren();
      kpiBand.hidden = true;
      return;
    }
    const cur = row.currency;
    const owe = isPositiveAmountString(row.outstanding);
    const late = isPositiveAmountString(row.overdue);
    // 지출과 차액은 아래 통합 집계와 같은 값을 쓴다. 결제 비서 영수증을 아직 확인하지 못했으면 금액 대신 확인할 일을 말한다
    const flow = state.flow && state.flow.month === state.month ? state.flow : null;
    const merged = flow && Array.isArray(flow.rows) ? flow.rows.find(r => r.currency === cur) : null;
    const held = Boolean(flow) && (flow.source === 'error' || Boolean(merged && (merged.conflicts > 0 || merged.spend === null || merged.salesLeft === null)));
    const spendCells = held
      ? [
        { k: '지출', v: '확인 후 표시', held: true, note: flow.source === 'error' ? '결제 비서 확인 필요' : '영수증 중복 확인 필요' },
        { k: '차액', v: '확인 후 표시', held: true, note: `직접 적은 비용 ${formatDecimalMoney(row.expenses, cur)}` },
      ]
      : merged
        ? [
          { k: '지출', v: formatDecimalMoney(merged.spend, cur), note: flow.source === 'missing' ? '직접 적은 비용' : '직접 비용과 영수증' },
          { k: '차액', v: formatDecimalMoney(merged.salesLeft, cur), note: '지출과 수수료를 뺀 매출' },
        ]
        : flow
          ? [
            { k: '지출', v: formatDecimalMoney(row.expenses, cur), note: flow.source === 'missing' ? '직접 적은 비용' : '이 달에 적은 비용과 영수증' },
            { k: '차액', v: formatDecimalMoney(row.balance, cur), note: '지출과 수수료를 뺀 매출' },
          ]
        : [
          { k: '지출', v: formatDecimalMoney(row.expenses, cur), note: '직접 적은 비용만' },
          { k: '차액', v: formatDecimalMoney(row.balance, cur), note: '영수증은 아직 빼지 않은 매출' },
        ];
    const cells = [
      { k: '매출', v: formatDecimalMoney(row.sales, cur), note: '환불과 감액을 뺀 금액' },
      {
        k: '미수',
        v: formatDecimalMoney(row.outstanding, cur),
        dot: late ? 'is-red' : (owe ? 'is-amber' : ''),
        note: late ? `늦음 ${formatDecimalMoney(row.overdue, cur)}` : '오늘 기준 받을 돈',
        noteCls: late ? 'is-red' : '',
      },
      ...spendCells,
    ];
    const nodes = cells.map(c => {
      const cell = makeEl(doc, 'div', 'rev-band-cell');
      const key = makeEl(doc, 'span', 'rev-band-k');
      if (c.dot) key.append(makeEl(doc, 'i', `rev-dot ${c.dot}`));
      key.append(makeEl(doc, 'span', '', c.k));
      cell.append(
        key,
        makeEl(doc, 'strong', c.held ? 'rev-band-v is-held' : 'rev-band-v', c.v),
        makeEl(doc, 'span', c.noteCls ? `rev-band-note ${c.noteCls}` : 'rev-band-note', c.note)
      );
      return cell;
    });
    const head = makeEl(doc, 'div', 'rev-band-head');
    head.append(makeEl(doc, 'span', 'rev-band-month', fmtKoMonth(state.month) || state.month));
    // 용도를 정하지 않은 영수증이 섞인 통합 값이면 아래 상자처럼 잠정이라고 밝힌다
    if (isCurrencyProvisional(state, row) || (flow?.source === 'ready' && merged?.provisional)) {
      const tag = makeEl(doc, 'span', 'rev-band-flag');
      tag.append(makeEl(doc, 'i', 'rev-dot is-amber'), makeEl(doc, 'span', '', '잠정'));
      head.append(tag);
    }
    if (state.totals.length > 1) {
      head.append(makeEl(doc, 'span', 'rev-band-more', `다른 통화 ${state.totals.length - 1}개는 아래 통화별 합계에 있습니다`));
    }
    const grid = makeEl(doc, 'div', 'rev-band-grid');
    grid.append(...nodes);
    kpiBand.replaceChildren(head, grid);
    kpiBand.hidden = false;
  }

  function renderTotalsSection() {
    renderKpiBand();
    if (!state.totals.length) {
      const empty = makeEl(doc, 'p', 'rev-empty-text', '표시할 통화별 합계가 없습니다.');
      totalsBody.replaceChildren(empty);
      return;
    }

    const boxes = state.totals.map(row => {
      const cur = row.currency;
      const hasProvisional = isCurrencyProvisional(state, row);
      const box = makeEl(doc, 'article', 'rev-currency-box');
      const head = makeEl(doc, 'div', 'rev-currency-head');
      head.append(
        makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} 합계`),
        makeEl(doc, 'span', '', hasProvisional ? `${state.month} 잠정 집계` : `${state.month} 기준`)
      );

      const kpiGrid = makeEl(doc, 'div', 'rev-kpi-grid');
      const kpis = [
        { label: '순매출 (환불, 감액 차감)', val: formatDecimalMoney(row.sales, cur), cls: '' },
        { label: '순입금 (환불, 반환, 수수료 차감)', val: formatDecimalMoney(row.net, cur), cls: '' },
        {
          label: '전체 기간 미수 (오늘 현재)',
          val: formatDecimalMoney(row.outstanding, cur),
          cls: isPositiveAmountString(row.outstanding) ? 'is-warn' : '',
        },
        {
          label: '전체 기간 연체 (오늘 현재)',
          val: formatDecimalMoney(row.overdue, cur),
          cls: isPositiveAmountString(row.overdue) ? 'is-overdue' : '',
        },
      ];
      for (const k of kpis) {
        const cell = makeEl(doc, 'div', 'rev-kpi-cell');
        cell.append(
          makeEl(doc, 'span', 'rev-kpi-label', k.label),
          makeEl(doc, 'strong', k.cls ? `rev-kpi-val ${k.cls}` : 'rev-kpi-val', k.val)
        );
        kpiGrid.append(cell);
      }

      const subGrid = makeEl(doc, 'div', 'rev-sub-metrics');
      const subs = [
        ['계약', formatDecimalMoney(row.contract, cur)],
        ['입금 원금', formatDecimalMoney(row.received, cur)],
        ['환불', formatDecimalMoney(row.refunds, cur)],
        ['반환', formatDecimalMoney(row.returned, cur)],
        ['감액', formatDecimalMoney(row.credit, cur)],
        ['수수료', formatDecimalMoney(row.fees, cur)],
        ['비용', formatDecimalMoney(row.expenses, cur)],
        ['매출 차액 (직접 비용과 수수료 차감)', formatDecimalMoney(row.balance, cur)],
      ];
      for (const [label, val] of subs) {
        const item = makeEl(doc, 'div', 'rev-sub-metric');
        item.append(makeEl(doc, 'span', '', label), makeEl(doc, 'b', '', val));
        subGrid.append(item);
      }

      box.append(head, kpiGrid, subGrid);
      return box;
    });

    totalsBody.replaceChildren(...boxes);
  }

  function renderDepartmentsSection() {
    if (!state.departments.length) {
      const empty = makeEl(doc, 'p', 'rev-empty-text', '표시할 부서 및 사업별 합계가 없습니다.');
      deptBody.replaceChildren(empty);
      return;
    }

    // 부서별 순매출 막대: 물음은 「어느 부서가 이번 달 매출을 가장 많이 냈나」. 위 숫자 띠와 같은 통화만(원화가 있으면 원화), 큰 순서로, 값은 막대 끝에 둔다.
    const barCur = (state.departments.find(d => d.currency === 'KRW') || state.departments[0])?.currency;
    const barRows = state.departments
      .filter(d => d.currency === barCur)
      .map(d => ({ name: d.dept || '일반', value: Number(d.sales), text: formatDecimalMoney(d.sales, d.currency) }))
      .filter(r => Number.isFinite(r.value))
      .sort((a, b) => b.value - a.value);
    const barMax = Math.max(0, ...barRows.map(r => r.value));
    const bars = makeEl(doc, 'div', 'rev-dept-bars');
    bars.setAttribute('aria-hidden', 'true');
    if (barRows.length > 1 && barMax > 0) {
      barRows.forEach((r, i) => {
        const line = makeEl(doc, 'div', i === 0 ? 'rev-bar-row is-top' : 'rev-bar-row');
        const track = makeEl(doc, 'div', 'rev-bar-track');
        const fill = makeEl(doc, 'i', 'rev-bar-fill');
        const pct = r.value > 0 ? Math.max(1, Math.round((r.value / barMax) * 100)) : 0;
        if (typeof fill.style?.setProperty === 'function') fill.style.setProperty('width', `calc((100% - 120px) * ${pct / 100})`); // 120px은 막대 끝 금액 자리
        track.append(fill, makeEl(doc, 'span', 'rev-bar-val', r.text));
        line.append(makeEl(doc, 'span', 'rev-bar-name', r.name), track);
        bars.append(line);
      });
    }

    const wrap = makeEl(doc, 'div', 'rev-table-wrap');
    const table = makeEl(doc, 'table', 'rev-table');
    const thead = makeEl(doc, 'thead');
    const headTr = makeEl(doc, 'tr');
    const headers = [
      ['부서 / 사업', false],
      ['통화', false],
      ['계약', true],
      ['순매출', true],
      ['입금 원금', true],
      ['환불', true],
      ['반환', true],
      ['감액', true],
      ['수수료', true],
      ['비용', true],
      ['순입금', true],
      ['매출 차액 (직접 비용과 수수료 차감)', true],
      ['전체 미수', true],
      ['전체 연체', true],
    ];
    for (const [title, isNum] of headers) {
      const th = makeEl(doc, 'th', isNum ? 'is-num' : '', title);
      th.setAttribute('scope', 'col');
      headTr.append(th);
    }
    thead.append(headTr);

    const tbody = makeEl(doc, 'tbody');
    for (const d of state.departments) {
      const cur = d.currency;
      const tr = makeEl(doc, 'tr');
      tr.append(
        makeEl(doc, 'td', '', d.dept || '일반'),
        makeEl(doc, 'td', '', cur),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.contract, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.sales, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.received, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.refunds, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.returned, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.credit, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.fees, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.expenses, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.net, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.balance, cur)),
        makeEl(doc, 'td', 'is-num', formatDecimalMoney(d.outstanding, cur)),
        makeEl(
          doc,
          'td',
          isPositiveAmountString(d.overdue) ? 'is-num is-overdue' : 'is-num',
          formatDecimalMoney(d.overdue, cur)
        )
      );
      tbody.append(tr);
    }

    table.append(thead, tbody);
    wrap.append(table);
    if (bars.children?.length) deptBody.replaceChildren(bars, wrap);
    else deptBody.replaceChildren(wrap);
  }

  function clear() {
    totalsBody.replaceChildren();
    deptBody.replaceChildren();
    kpiBand.replaceChildren();
    kpiBand.hidden = true;
  }

  return { kpiBand, totalsSection, deptSection, renderTotalsSection, renderDepartmentsSection, clear };
}
