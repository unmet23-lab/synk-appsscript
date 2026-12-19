/* 「내 가게」 요금제 구역의 펼친 카드 그리기(2단계 설계 10장). 장면은 solio-plan-model.mjs의 planSection이 짓고, 여기서는 그 card를 DOM으로만 바꾼다.
   단추는 「내 가게」 화면의 누름 길(data-sh)을 그대로 쓴다. 돈이 오가는 일은 누르면 먼저 확인을 묻고, 묻는 동안에는 그 글과 「확인」, 「취소」만 보인다.
   돌아갈 초점: 확인을 물으면 그 글에, 실패하면 그 글에, 취소하면 확인을 부른 단추(card.back)에 data-sh-focus를 단다.
   화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */

import { PLAN_TEXT } from './solio-plan-model.mjs';

const str = v => (typeof v === 'string' ? v : '');

function mk(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null && text !== '') n.textContent = String(text);
  return n;
}

/* 세 요금제를 나란히 둔 칸. 지금 것은 aria-current로, 할 수 있는 일은 단추 하나로 */
function columnsOf(doc, cols, title, button) {
  const list = mk(doc, 'ul', 'sh-plan-cols');
  list.setAttribute('aria-label', `${title}: 세 요금제`);
  for (const c of cols) {
    const li = mk(doc, 'li', 'sh-plan-col');
    li.dataset.plan = c.id;
    if (c.mark === PLAN_TEXT.now) li.setAttribute('aria-current', 'true');
    li.append(mk(doc, 'h3', 'sh-plan-name', c.name), mk(doc, 'p', 'sh-plan-price', c.price), mk(doc, 'p', '', c.when), mk(doc, 'p', '', c.give));
    if (c.seats) li.append(mk(doc, 'p', '', c.seats));
    if (c.mark) li.append(mk(doc, 'p', 'sh-plan-mark', c.mark));
    // 단추 글에 요금제 이름이 이미 들어 있으면 이름을 다시 붙이지 않는다(「울트라 다음 결제일부터 울트라로」처럼 겹쳐 읽히지 않게)
    if (c.act) li.append(button('sh-act', c.act.label, c.act.arg, c.act.label.includes(c.name) ? c.act.label : `${c.name} ${c.act.label}`));
    list.append(li);
  }
  return list;
}

/* 카드, 다음 결제, 예약, 충전, 끊기, 충전 돌려받기의 작은 줄. lnk인 단추는 글 같은 작은 단추로 선다(맡기기 요청서의 칸 고치기) */
function rowsOf(doc, rows, button) {
  const dl = mk(doc, 'dl', 'sh-dl sh-plan-rows');
  for (const r of rows) {
    const w = mk(doc, 'div', r.dim ? 'dim' : '');
    w.dataset.row = str(r.k);
    const dd = mk(doc, 'dd');
    if (r.text) dd.append(mk(doc, 'span', 'sh-plan-text', r.text));
    if (r.acts?.length) {
      const acts = mk(doc, 'span', 'sh-plan-acts');
      for (const a of r.acts) acts.append(button(a.lnk ? 'sh-lnk' : 'sh-act', a.label, a.arg, !r.label || a.label.includes(r.label) ? a.label : `${r.label} ${a.label}`));
      dd.append(acts);
    }
    w.append(mk(doc, 'dt', '', r.label), dd);
    dl.append(w);
  }
  return dl;
}

/* card: planSection(...).card, title: 구역 이름, button(cls, label, arg, name): 「내 가게」 화면의 단추 짓기,
   key: 구역 열쇠(맡기기 구역도 이 카드를 쓴다. 두 구역이 함께 물어도 묻는 글의 id가 겹치지 않게 한다) */
export function planCardNode(doc, card, title, button, key = 'plan') {
  const box = mk(doc, 'div', 'sh-plan');
  if (card.ask) {
    const ask = mk(doc, 'div', 'sh-plan-ask');
    ask.setAttribute('role', 'group');
    const p = mk(doc, 'p', 'sh-plan-q', card.ask.text);
    p.id = `orb-shop-${key === 'hand' ? 'hand' : 'plan'}-ask`;
    p.tabIndex = -1;
    p.dataset.shFocus = '1';
    ask.setAttribute('aria-labelledby', p.id);
    if (card.ask.busy) ask.setAttribute('aria-busy', 'true');
    const row = mk(doc, 'div', 'sh-btns');
    for (const a of card.ask.acts) {
      const b = button(a.go ? 'sh-act go' : 'sh-act', a.label, a.arg, `${title} ${a.label}`);
      b.disabled = card.ask.busy === true;
      row.append(b);
    }
    ask.append(p, row);
    box.append(ask);
  } else {
    // 로그인이 끊겨 상태를 거둔 뒤의 카드에는 세 칸이 없고 알림만 선다
    if (card.columns.length) box.append(columnsOf(doc, card.columns, title, button));
    if (card.rows.length) box.append(rowsOf(doc, card.rows, button));
  }
  if (card.fail) {
    const f = mk(doc, 'p', 'sh-said fail', card.fail);
    f.setAttribute('role', 'alert');
    f.tabIndex = -1;
    if (!card.ask) f.dataset.shFocus = '1';
    box.append(f);
  } else if (!card.ask && card.back) {
    // 확인을 부른 단추가 그대로 있으면 취소한 뒤 초점이 그리로 돌아간다
    const back = [...box.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === card.back);
    if (back) back.dataset.shFocus = '1';
  }
  if (!card.ask && card.terms?.url) box.append(button('sh-plan-terms', card.terms.label, 'plan:terms', `${title} ${card.terms.label}`));
  // 묻지 않고 보내는 일이 도는 동안에는 누름을 받지 않는다. 초점은 누른 단추에 두고(disabled는 초점을 잃는다) 쉬는 것으로만 알린다
  if (card.busy && !card.ask) {
    box.setAttribute('aria-busy', 'true');
    for (const b of box.querySelectorAll('[data-sh]')) b.setAttribute('aria-disabled', 'true');
  }
  return box;
}
