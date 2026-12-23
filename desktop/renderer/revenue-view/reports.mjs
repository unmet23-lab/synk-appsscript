import { CURRENCIES, CURRENCY_LABEL, formatDecimalMoney } from './domain.mjs';
import { REPORT_METRICS, shiftYearMonth, fmtKoMonth, fmtKoDate, getMonthLastDay } from './management-data.mjs';
import { makeEl } from './dom.mjs';

export function createReports({ doc, uid, state, mgmtRoot, plans, controls }) {
  const { registerDynamicBtn, renderRetryBar } = controls;
  const {
    planBlock, planHead, planListBody, planRangeNote, syncPlanDateBounds, getEffectiveForecastMonth, onCancelPlan,
  } = plans;

  const reportBlock = makeEl(doc, 'div', 'rev-mgmt-block rev-report-block');
  const reportHead = makeEl(doc, 'div', 'rev-sec-head');
  const reportTitle = makeEl(doc, 'h3', 'rev-sec-title', '월별 경영 보고서');
  reportTitle.id = `${uid}-sec-report`;
  const reportSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '지난달과 견줘 차액이 얼마나 바뀌었고 무엇이 가장 크게 움직였는지 봅니다. 이번 달은 오늘까지의 기록으로 견줍니다.'
  );
  const reportPeriodNote = makeEl(doc, 'p', 'rev-mgmt-period-note');
  reportHead.append(reportTitle, reportSub, reportPeriodNote);
  const reportBody = makeEl(doc, 'div', 'rev-totals-stack');
  reportBlock.append(reportHead, reportBody);

  const forecastBlock = makeEl(doc, 'div', 'rev-mgmt-block rev-forecast-block');
  const forecastHead = makeEl(doc, 'div', 'rev-sec-head');
  const forecastTitle = makeEl(doc, 'h3', 'rev-sec-title', '다음 달 전망');
  forecastTitle.id = `${uid}-sec-forecast`;
  const forecastSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '다음 달에 들어올 미수에서 예정 지출과 고정비를 뺀 예상입니다. 늦은 미수와 수수료, 세금은 넣지 않습니다.'
  );
  const forecastPeriodNote = makeEl(doc, 'p', 'rev-mgmt-period-note');
  forecastHead.append(forecastTitle, forecastSub, forecastPeriodNote);
  const forecastBody = makeEl(doc, 'div', 'rev-totals-stack');
  forecastBlock.append(forecastHead, forecastBody);

  function formatReportCell(metrics, key, cur) {
    if (!metrics || metrics[key] === null || metrics[key] === undefined) {
      return { text: '비교 보류', cls: 'is-num is-pending' };
    }
    const raw = String(metrics[key]).trim();
    const cls = raw.startsWith('-') ? 'is-num is-neg' : 'is-num';
    return { text: formatDecimalMoney(raw, cur), cls };
  }

  function syncPlanFormState(mgmt) {
    const hasMgmt = Boolean(mgmt);
    const isBlocked = Boolean(mgmt && mgmt.blocked);
    reportBlock.hidden = !hasMgmt;
    forecastBlock.hidden = !hasMgmt;
    planBlock.hidden = !hasMgmt;
    const rootKids = mgmtRoot.children || mgmtRoot.childNodes;
    if (!rootKids || rootKids.length <= 3) {
      mgmtRoot.hidden = !hasMgmt;
    }
    const clearInputs = (node) => {
      const raw = node?.children || node?.childNodes;
      const list = Array.isArray(raw) ? raw : raw ? Array.from(raw) : [];
      for (const el of list) {
        if (!el) continue;
        const tag = typeof el.tagName === 'string' ? el.tagName.toLowerCase() : '';
        if (tag === 'input' && el.type !== 'submit' && el.type !== 'button') {
          el.value = '';
        }
        clearInputs(el);
      }
    };
    const visit = (node) => {
      const raw = node?.children || node?.childNodes;
      const list = Array.isArray(raw) ? raw : raw ? Array.from(raw) : [];
      for (const child of list) {
        if (!child || child === planHead) continue;
        const tag = typeof child.tagName === 'string' ? child.tagName.toLowerCase() : '';
        const cls = typeof child.className === 'string' ? child.className : '';
        if (tag === 'form' || cls.includes('form')) {
          child.hidden = !hasMgmt || isBlocked;
          if (!hasMgmt) clearInputs(child);
          return true;
        }
        if (visit(child)) return true;
      }
      return false;
    };
    if (!visit(planBlock)) {
      const raw = planBlock.children || planBlock.childNodes;
      const kids = Array.isArray(raw) ? raw : raw ? Array.from(raw) : [];
      if (kids.length >= 3) {
        for (let i = 1; i < kids.length - 1; i += 1) {
          if (kids[i]) {
            kids[i].hidden = !hasMgmt || isBlocked;
            if (!hasMgmt) clearInputs(kids[i]);
          }
        }
      }
    }
  }

  function renderManagementDom() {
    syncPlanFormState(state.management);
    syncPlanDateBounds();
    renderRetryBar();

    const mgmt = state.management;
    const currMonth = mgmt?.month || state.month;
    const prevMonth = mgmt?.previousMonth || shiftYearMonth(currMonth, -1);
    const todayStr = mgmt?.today || state.today || '';

    reportPeriodNote.textContent = mgmt
      ? `${fmtKoMonth(prevMonth)} 대비 ${fmtKoMonth(currMonth)} 비교` +
        (todayStr ? `, 기준일 ${fmtKoDate(todayStr)}` : '')
      : '';

    const comparisons = mgmt?.comparisons || [];
    const reportNodes = [];
    const mgmtReason = mgmt?.reason || '';
    if (mgmt && mgmtReason && comparisons.length > 0) {
      reportNodes.push(makeEl(doc, 'p', 'rev-flow-note is-warn', mgmtReason));
    }
    if (!mgmt) {
      // management 미제공 시 빈 안내 미렌더링
    } else if (!comparisons.length) {
      reportNodes.push(
        makeEl(
          doc,
          'p',
          mgmtReason ? 'rev-flow-note is-warn' : 'rev-empty-text',
          mgmtReason ||
            `${fmtKoMonth(currMonth)}과 ${fmtKoMonth(prevMonth)}을 비교할 통화별 집계 자료가 없습니다.`
        )
      );
    } else {
      for (const comp of comparisons) {
        const cur = comp.currency;
        const box = makeEl(doc, 'article', 'rev-currency-box rev-report-box');
        const head = makeEl(doc, 'div', 'rev-currency-head');
        head.append(
          makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} 월별 비교`),
          makeEl(
            doc,
            'span',
            '',
            comp.provisional ? '비교에 잠정 집계 포함' : `${fmtKoMonth(currMonth)} 기준`
          )
        );
        box.append(head);

        if (comp.driver) {
          const driverText = String(comp.driver)
            .replace(
              /(^|[^\w+-])([+-]?\d+(?:\.\d+)?)\s+([A-Z]{3})(?![A-Za-z0-9_])/g,
              (m, lead, amt, code) =>
                code === cur || CURRENCIES.includes(code)
                  ? `${lead}${formatDecimalMoney(amt, code)}`
                  : m
            )
            .replace(
              /^(.+?항목은\s+)(.+?)입니다(\.?)$/,
              (m, headTxt, bodyTxt, dot) => {
                const parsed = [];
                for (const clause of bodyTxt.split(/,\s+/)) {
                  const cm = /^(.+?)\s+변화로\s+(.+?)\s+(증가|감소)$/.exec(clause);
                  if (!cm || /변화로|증가|감소/.test(cm[1]) || /변화로|증가|감소/.test(cm[2])) return m;
                  parsed.push({ item: cm[1], amt: cm[2], dir: cm[3] });
                }
                if (parsed.length === 1) {
                  return `${headTxt}${parsed[0].item}이며, 차액에 ${parsed[0].amt} ${parsed[0].dir} 영향을 주었습니다${dot}`;
                }
                const names = parsed.map((p) => p.item).join(', ');
                const details = parsed
                  .map((p, idx) => {
                    const ch = p.item.charCodeAt(p.item.length - 1) - 0xac00;
                    const josa = ch >= 0 && ch <= 11171 && ch % 28 === 0 ? '는' : '은';
                    const obj = idx === 0 ? '차액을 ' : '';
                    const verb =
                      idx === parsed.length - 1
                        ? p.dir === '증가'
                          ? '올렸습니다'
                          : '낮췄습니다'
                        : p.dir === '증가'
                          ? '올렸고'
                          : '낮췄고';
                    return `${p.item}${josa} ${obj}${p.amt} ${verb}`;
                  })
                  .join(', ');
                return `${headTxt}${names}이며, ${details}${dot}`;
              }
            );
          box.append(
            makeEl(doc, 'p', 'rev-flow-note rev-report-driver', `주요 변동 항목: ${driverText}`)
          );
        }
        if (comp.reason) {
          box.append(makeEl(doc, 'p', 'rev-flow-note is-warn', comp.reason));
        }

        const tblWrap = makeEl(doc, 'div', 'rev-mgmt-table-wrap');
        const tbl = makeEl(doc, 'table', 'rev-mgmt-table');
        const thead = makeEl(doc, 'thead');
        const htr = makeEl(doc, 'tr');
        htr.append(
          makeEl(doc, 'th', '', '항목'),
          makeEl(doc, 'th', 'is-num', fmtKoMonth(prevMonth) || '전월'),
          makeEl(doc, 'th', 'is-num', fmtKoMonth(currMonth) || '선택 월'),
          makeEl(doc, 'th', 'is-num', '전월 대비 증감')
        );
        thead.append(htr);

        const tbody = makeEl(doc, 'tbody');
        for (const [fieldKey, label] of REPORT_METRICS) {
          const tr = makeEl(doc, 'tr');
          const th = makeEl(doc, 'th', '', fieldKey === 'cashLeft' ? '입금 기준 남은 돈' : label);
          th.setAttribute('scope', 'row');
          const prevCell = formatReportCell(comp.previous, fieldKey, cur);
          const currCell = formatReportCell(comp.current, fieldKey, cur);
          const deltaCell = formatReportCell(comp.delta, fieldKey, cur);
          tr.append(
            th,
            makeEl(doc, 'td', prevCell.cls, prevCell.text),
            makeEl(doc, 'td', currCell.cls, currCell.text),
            makeEl(doc, 'td', deltaCell.cls, deltaCell.text)
          );
          tbody.append(tr);
        }
        tbl.append(thead, tbody);
        tblWrap.append(tbl);
        box.append(tblWrap);
        reportNodes.push(box);
      }
    }
    reportBody.replaceChildren(...reportNodes);

    const fMonth = getEffectiveForecastMonth();
    const fMonthKo = fmtKoMonth(fMonth);
    forecastPeriodNote.textContent = mgmt
      ? `대상 월은 ${fMonthKo} 전체이며 조회 월을 바꾸어도 오늘 기준 다음 달을 표시합니다.`
      : '';
    planRangeNote.textContent = mgmt
      ? `등록 가능 기간은 오늘 기준 다음 달인 ${fMonthKo} 1일부터 ${getMonthLastDay(fMonth)}일까지입니다.`
      : '';

    const fRows = mgmt?.forecast?.rows || [];
    const forecastNodes = [];
    const isMgmtBlocked = Boolean(mgmt && mgmt.blocked);
    const forecastReason = mgmt?.forecast?.reason || (isMgmtBlocked ? mgmt?.reason : '') || '';
    if (mgmt && forecastReason && fRows.length > 0) {
      forecastNodes.push(makeEl(doc, 'p', 'rev-flow-note is-warn', forecastReason));
    }
    if (!mgmt) {
      // management 미제공 시 빈 안내 미렌더링
    } else if (!fRows.length) {
      forecastNodes.push(
        makeEl(
          doc,
          'p',
          forecastReason ? 'rev-flow-note is-warn' : 'rev-empty-text',
          forecastReason || `${fMonthKo}에 집계된 정상 미수액과 예정 사업 지출이 없습니다.`
        )
      );
    } else {
      for (const row of fRows) {
        const cur = row.currency;
        const isHeld = row.change === null || row.incoming === null || row.outgoing === null;
        const hasOut = row.planCount > 0 || row.fixedCount > 0;
        const isEmptyBoth = !isHeld && row.receivableCount === 0 && !hasOut;
        const box = makeEl(doc, 'article', 'rev-currency-box rev-forecast-box');
        const head = makeEl(doc, 'div', 'rev-currency-head');
        head.append(
          makeEl(doc, 'span', '', `${CURRENCY_LABEL[cur] || cur} · ${fMonthKo} 전망`),
          makeEl(doc, 'span', '', isHeld ? '추정 보류' : '오늘 기준 다음 달')
        );
        box.append(head);

        if (row.reason) {
          box.append(makeEl(doc, 'p', isHeld ? 'rev-flow-note is-warn' : 'rev-flow-note', row.reason));
        } else if (isHeld) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note is-warn',
              '중복이 의심되거나 확인이 필요한 내역이 있어 해당 통화 전망을 보류했습니다.'
            )
          );
        }
        if (isHeld && row.outgoing === null && !/정리/.test(row.reason) && mgmt?.overlapCurrencies?.includes(row.currency)) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note is-warn',
              '같은 금액의 예정 지출과 월 고정비가 겹쳐 다음 달 전망을 보류했습니다. 중복이면 예정 지출을 취소하거나, 다른 지출이면 ‘별도 지출로 포함’을 누르세요. 둘 중 하나만 선택하면 됩니다.'
            )
          );
        }
        if (row.fixedCount > 0) {
          const fixedAmountTxt = row.fixed !== null ? ` ${formatDecimalMoney(row.fixed, cur)}` : '';
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note',
              isHeld
                ? `매월 사업 고정비 ${row.fixedCount}건${fixedAmountTxt}도 집계에서 확인되었으며 개인 고정비는 제외됩니다.`
                : `예정 사업 지출에는 매월 사업 고정비 ${row.fixedCount}건${fixedAmountTxt}도 포함되며 개인 고정비는 제외됩니다.`
            )
          );
        }
        if (isEmptyBoth) {
          box.append(makeEl(doc, 'p', 'rev-flow-note', '자료 없음 — 등록된 정상 미수액과 예정 사업 지출이 없습니다.'));
        } else if (!isHeld && row.receivableCount > 0 && !hasOut) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note',
              '예정 사업 지출 미등록 — 등록된 다음 달 기한 정상 미수액 한정 전망입니다(계좌 잔액 아님).'
            )
          );
        } else if (!isHeld && row.receivableCount === 0 && hasOut) {
          box.append(
            makeEl(
              doc,
              'p',
              'rev-flow-note',
              '다음 달 기한 정상 미수액 미등록 — 등록된 예정 사업 지출 한정 전망입니다(계좌 잔액 아님).'
            )
          );
        }

        const grid = makeEl(doc, 'div', 'rev-kpi-grid rev-forecast-grid');
        const cells = [
          {
            label: '다음 달 예상 순증감',
            val: row.change === null ? '추정 보류' : formatDecimalMoney(row.change, cur),
            sub: `미수 ${row.receivableCount}건 · 예정 지출 ${row.planCount}건 (기초 잔액 제외)`,
            pending: row.change === null,
          },
          {
            label: '예상 유입 (기한 정상 미수액)',
            val: row.incoming === null ? '추정 보류' : formatDecimalMoney(row.incoming, cur),
            sub: `${row.receivableCount}건`,
            pending: row.incoming === null,
          },
          {
            label: '예상 유출 (예정 사업 지출과 고정비)',
            val: row.outgoing === null ? '추정 보류' : formatDecimalMoney(row.outgoing, cur),
            sub: `${row.planCount}건`,
            pending: row.outgoing === null,
          },
        ];
        for (const c of cells) {
          const cell = makeEl(doc, 'div', 'rev-kpi-cell');
          cell.append(
            makeEl(doc, 'span', 'rev-kpi-label', c.label),
            makeEl(doc, 'strong', c.pending ? 'rev-kpi-val is-pending' : 'rev-kpi-val', c.val),
            makeEl(doc, 'span', 'rev-forecast-count', c.sub)
          );
          grid.append(cell);
        }
        box.append(grid);
        forecastNodes.push(box);
      }
    }
    forecastBody.replaceChildren(...forecastNodes);

    const plans = mgmt?.forecast?.plans || [];
    const planNodes = [];
    if (mgmt && isMgmtBlocked) {
      const blockAlert = makeEl(
        doc,
        'p',
        'rev-flow-note is-warn',
        mgmt.forecast?.reason ||
          mgmt.reason ||
          '계획 원장 오류로 예정 사업 지출을 불러오거나 등록할 수 없습니다.'
      );
      blockAlert.setAttribute('role', 'alert');
      planNodes.push(blockAlert);
    }
    if (!mgmt || (isMgmtBlocked && !plans.length)) {
      // management 미제공 또는 계획 원장 오류 시 기본 빈 안내 생략
    } else if (!plans.length) {
      planNodes.push(makeEl(doc, 'p', 'rev-empty-text', '등록된 예정 사업 지출이 없습니다.'));
    } else {
      for (const plan of plans) {
        const item = makeEl(doc, 'div', 'rev-plan-item');
        const info = makeEl(doc, 'div', 'rev-plan-info');
        const dateKo = fmtKoDate(plan.date);
        const moneyTxt = formatDecimalMoney(plan.amount, plan.currency);
        info.append(
          makeEl(doc, 'span', 'rev-plan-id', plan.id),
          makeEl(doc, 'span', 'rev-plan-date', dateKo),
          makeEl(doc, 'span', 'rev-plan-cur', CURRENCY_LABEL[plan.currency] || plan.currency),
          makeEl(doc, 'strong', 'rev-plan-amt', moneyTxt)
        );
        const cancelBtn = makeEl(doc, 'button', 'rev-btn rev-plan-cancel-btn', '예정 지출 취소');
        cancelBtn.type = 'button';
        cancelBtn.setAttribute('aria-label', `일정번호 ${plan.id} ${dateKo} ${moneyTxt} 예정 지출 취소`);
        if (!plan.token) cancelBtn.disabled = true;
        registerDynamicBtn(cancelBtn, { kind: 'plan-cancel', cur: plan.currency, key: '', action: 'unplan', id: plan.id });
        cancelBtn.addEventListener('click', () => {
          onCancelPlan(plan, cancelBtn);
        });
        item.append(info, cancelBtn);
        planNodes.push(item);
      }
    }
    planListBody.replaceChildren(...planNodes);
  }

  function clear() {
    reportBody.replaceChildren();
    forecastBody.replaceChildren();
    planListBody.replaceChildren();
    reportPeriodNote.textContent = '';
    forecastPeriodNote.textContent = '';
    planRangeNote.textContent = '';
  }

  return { reportBlock, forecastBlock, syncPlanFormState, renderManagementDom, clear };
}
