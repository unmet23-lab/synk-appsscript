/* 솔리오 「알림함」의 화면(장면은 solio-inbox.mjs, 겉은 solio-inbox.css).
   머리 오른쪽의 글자 단추 하나(「알림」과 새 알림 수)와, 누르면 지금 방 위에 크게 서는 한 장이다. 종 그림 · 빨간 점 · 소리 · 팝업이 없다.
   바탕은 지금 방의 바탕 그대로다(첫 화면이면 노랑, 다른 방이면 검정). 단추는 data-orb-act="inbox"와 낱말(data-orb-arg)만 넘기고, 누름은 얼굴 화면의 클릭 한 곳이 컨트롤러로 보낸다 */

function h(doc, tag, attrs = {}, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false && kid !== '') el.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return el;
}
const act = (doc, arg, label, cls, extra = {}) => h(doc, 'button', { type: 'button', class: cls, 'data-orb-act': 'inbox', 'data-orb-arg': arg, ...extra }, label);
export const inboxCount = n => (n > 99 ? '99+' : String(n));

function rowOf(doc, r, day) {
  const time = h(doc, 'time', {}, r.time);
  try { time.dateTime = new Date(r.at).toISOString(); } catch { /* 시각은 글로 남는다 */ }
  const body = [time, h(doc, 'span', { class: 'ib-body' },
    h(doc, 'span', { class: 'ib-where' }, r.where, r.fresh ? h(doc, 'b', {}, '새 알림') : null),
    h(doc, 'span', { class: 'ib-say' }, r.say),
    r.more ? h(doc, 'span', { class: 'ib-more' }, r.more) : null),
    r.act ? h(doc, 'span', { class: 'ib-go' }, r.act.label) : null];
  const cls = 'ib-row' + (r.fresh ? ' fresh' : '');
  // 갈 곳이 있는 줄만 단추다. 낭독 이름은 날짜 · 시각 · 글 · 가는 곳 차례다
  return h(doc, 'li', {}, r.act
    ? h(doc, 'button', { type: 'button', class: cls, 'data-orb-act': 'inbox', 'data-orb-arg': 'row:' + r.key, 'aria-label': [r.fresh ? '새 알림' : '', day + ' ' + r.time, r.where, r.say, r.more, r.act.label].filter(Boolean).join(', ') }, body)
    : h(doc, 'div', { class: cls }, body));
}

/* 장면 한 장을 그릴 마디들 */
export function inboxNodes(doc, sc) {
  return h(doc, 'div', { class: 'ib-in' },
    act(doc, 'close', '돌아가기', 'ib-back'),
    h(doc, 'p', { class: 'say ib-head', id: 'orb-inbox-say', tabindex: '-1', 'data-inbox-head': '' }, h(doc, 'span', {}, sc.say), sc.then ? h(doc, 'span', { class: 'then' }, sc.then) : null),
    sc.fail ? h(doc, 'p', { class: 'ib-fail', role: 'status' }, sc.fail.say ? h(doc, 'span', {}, sc.fail.say) : null, act(doc, 'reload', sc.fail.label, 'ib-btn')) : null,
    sc.busy ? h(doc, 'p', { class: 'ib-busy' }, sc.busy) : null,
    sc.groups.map(g => h(doc, 'section', { class: 'ib-day' }, h(doc, 'h2', {}, g.day), h(doc, 'ul', {}, g.rows.map(r => rowOf(doc, r, g.day))))),
    h(doc, 'p', { class: 'ib-foot' },
      sc.hidden > 0 ? act(doc, 'more', `지난 알림 ${sc.hidden}개 더 보기`, 'ib-btn') : null,
      act(doc, 'settings', '배너와 조용한 시간 설정', 'ib-btn'),
      h(doc, 'span', {}, '알림과 읽음 표시는 이 PC에만 두고, 7일이 지나면 지웁니다.')));
}

export function mountSolioInbox(host, btn, { doc = host.ownerDocument || globalThis.document } = {}) {
  let key = '', sc = null;
  const onScroll = () => host.classList.toggle('scrolled', host.scrollTop > 0);
  host.addEventListener('scroll', onScroll, { passive: true });
  /* next: 컨트롤러의 알림함 장면(없으면 단추도 방도 세우지 않는다) */
  function render(next) {
    sc = next || null;
    if (btn.hidden !== !sc) btn.hidden = !sc;
    const open = !!sc?.open;
    if (sc) {
      const n = sc.count, label = n ? `알림, 새 알림 ${n}개` : '알림';
      const num = btn.querySelector('[data-inbox-n]'), text = n ? inboxCount(n) : '';
      if (num.textContent !== text) num.textContent = text;
      if (num.hidden !== !n) num.hidden = !n;
      if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
    }
    if (btn.getAttribute('aria-expanded') !== String(open)) btn.setAttribute('aria-expanded', String(open));
    if (host.hidden !== !open) host.hidden = !open;
    if (!open) { if (key) { key = ''; host.classList.remove('scrolled'); host.replaceChildren(); } return false; }
    const k = JSON.stringify(sc);
    if (k === key) return true;
    const fresh = !key;
    key = k;
    // 다시 그려도 초점과 내린 자리는 그대로 둔다. 초점이 있던 줄이 없어졌으면 맨 위 문장에 둔다
    const a = doc.activeElement, inside = a && host.contains(a) ? a.dataset?.orbArg || '*head' : null, top = host.scrollTop, was = host.querySelectorAll('.ib-row').length;
    host.replaceChildren(inboxNodes(doc, sc));
    if (inside !== null) {
      // 「더 보기」를 눌렀으면 새로 펼쳐진 첫 줄(누를 수 있는 줄)로 간다
      const back = inside === '*head' ? null : inside === 'more' ? [...host.querySelectorAll('.ib-row')].slice(was).find(b => b.tagName === 'BUTTON') : [...host.querySelectorAll('[data-orb-arg]')].find(b => b.dataset.orbArg === inside);
      try { (back || host.querySelector('[data-inbox-head]'))?.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
    }
    host.scrollTop = fresh ? 0 : top;
    onScroll();
    return true;
  }
  return {
    render,
    shown: () => !!sc?.open && !host.hidden,
    head: () => host.querySelector('[data-inbox-head]'),
    dispose() { host.removeEventListener('scroll', onScroll); host.replaceChildren(); },
  };
}
