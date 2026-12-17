/* 솔리오 「피드백 · 문의」 창(장면은 solio-feedback.mjs, 겉은 solio-feedback.css).
   지금 방 위에 서는 흰 카드 한 장(<dialog>)이다. 바탕은 지금 방 그대로다(첫 화면 노랑, 다른 방 검정). body에 붙여 얼굴 화면의 Esc · Tab · 붙여 넣기 처리가 이 창을 바깥 창으로 알아보고 손대지 않는다(orb-face-view.mjs dialogOutside).
   글 칸은 다시 그리지 않는다. 쓰던 자리와 한글 조합이 그대로여야 해서, 바뀐 글줄만 갈아 끼운다. 고르는 줄은 젤리 알약이다(유호님 11-27).
   꽉 찬 단추는 하나다(「보내기」, 보낸 뒤에는 「닫기」) */
import { createSolioFeedback } from './solio-feedback.mjs';

function h(doc, tag, attrs = {}, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return el;
}
const button = (doc, act, label, cls, extra = {}) => h(doc, 'button', { type: 'button', class: cls, 'data-sf': act, ...extra }, label);
const facts = (doc, rows, cls) => h(doc, 'dl', { class: cls }, ...rows.map(r => h(doc, 'div', {}, h(doc, 'dt', {}, r.k), h(doc, 'dd', { 'data-sf-v': r.k }, r.v))));

function editNodes(doc, sc) {
  return [
    h(doc, 'p', { class: 'sf-meta' }, sc.meta),
    h(doc, 'h2', { class: 'sf-say', id: 'sf-say', tabindex: '-1', 'data-sf-head': '' }, sc.say, h(doc, 'span', { class: 'sf-then' }, sc.then)),
    h(doc, 'div', { class: 'sf-pick', role: 'radiogroup', 'aria-label': '종류' }, h(doc, 'span', { class: 'sf-jelly', 'aria-hidden': 'true' }),
      ...sc.kinds.map(k => h(doc, 'button', { type: 'button', role: 'radio', 'data-sf-kind': k.id, 'aria-checked': String(k.on), tabindex: k.on ? '0' : '-1' }, k.label))),
    h(doc, 'label', { class: 'sf-text' }, h(doc, 'span', { class: 'sf-hint', 'data-sf-hint': '' }, sc.hint),
      h(doc, 'textarea', { rows: '5', maxlength: String(sc.max), 'data-sf-text': '', spellcheck: 'false', 'aria-describedby': 'sf-care sf-notice' })),
    h(doc, 'p', { class: 'sf-under' }, h(doc, 'span', { id: 'sf-care' }, sc.care), h(doc, 'span', { class: 'sf-count', 'data-sf-count': '' }, sc.count)),
    // 나가는 것은 「보내기」와 같은 묶음에 둔다. 창이 낮아 글 칸이 스크롤되어도 누르기 전에 늘 보인다(원클릭 기준 4)
    h(doc, 'div', { class: 'sf-acts' },
      h(doc, 'section', { class: 'sf-sends', 'aria-label': sc.sends.title }, h(doc, 'h3', {}, sc.sends.title), facts(doc, sc.sends.rows, 'sf-rows'), h(doc, 'p', { class: 'sf-not' }, sc.sends.not)),
      h(doc, 'p', { class: 'sf-notice', id: 'sf-notice', role: 'status', 'aria-live': 'polite', 'data-sf-notice': '' }),
      h(doc, 'p', { class: 'sf-btns' }, button(doc, sc.main.id, sc.main.label, 'sf-main', { 'data-sf-main': '' }), button(doc, sc.alt.id, sc.alt.label, 'sf-alt')),
      h(doc, 'p', { class: 'sf-fine' }, h(doc, 'span', {}, sc.reply), h(doc, 'span', { 'data-sf-kept': '' }, sc.kept))),
  ];
}
function sentNodes(doc, sc) {
  return [
    h(doc, 'p', { class: 'sf-meta' }, sc.meta),
    h(doc, 'h2', { class: 'sf-say', id: 'sf-say', tabindex: '-1', 'data-sf-head': '' }, sc.say, h(doc, 'span', { class: 'sf-then' }, sc.then)),
    facts(doc, sc.facts, 'sf-rows sf-got'),
    h(doc, 'div', { class: 'sf-acts sf-end' },
      h(doc, 'p', { class: 'sf-btns' }, button(doc, sc.main.id, sc.main.label, 'sf-main', { 'data-sf-main': '' }), button(doc, sc.alt.id, sc.alt.label, 'sf-alt')),
      h(doc, 'p', { class: 'sf-fine' }, h(doc, 'span', {}, sc.reply))),
  ];
}

/* 창을 검정 방 위에서 여는가(.dark: 막을 검정으로, 창 단추를 흰 글로). 첫 화면 로비는 오늘(todo)이든 원클릭(oneclick)이든
   라이트와 다크 모두 --sf-* 값이 화면 테마(html[data-theme])를 따라 그리므로 .dark를 붙이지 않는다(Fable 검수 F5) */
export const feedbackOverDarkRoom = stage => !stage?.dataset?.lobby;

export function mountSolioFeedback({ doc = globalThis.document, api = null, storage = null, reduced = null, onClose = () => {}, uuid } = {}) {
  const win = doc.defaultView || globalThis;
  const dialog = h(doc, 'dialog', { class: 'sf', 'aria-labelledby': 'sf-say', 'data-solio-feedback': '' }), card = h(doc, 'div', { class: 'sf-card' });
  dialog.append(card);
  let shown = '', jellyAt = null, back = null;
  const model = createSolioFeedback({ api, storage, ...(uuid ? { uuid } : {}), changed: paint });
  const $ = sel => card.querySelector(sel);
  // 움직임 줄이기: 부르는 쪽이 알려 주지 않으면 겉(css)과 같은 잣대로 읽는다
  const still = () => { try { return typeof reduced === 'function' ? reduced() === true : doc.documentElement.dataset.motion === 'reduced' || !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
  const put = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  /* 고른 칸 아래에 알약을 놓는다. 앞쪽 끝이 먼저 닿으며 옮겨 간다(solio-firstrun-view.mjs와 같은 결) */
  function placeJelly(move = true) {
    const j = $('.sf-jelly'), b = $('[role="radio"][aria-checked="true"]');
    if (!j || !b || !b.offsetWidth) return;
    const to = { x: b.offsetLeft, w: b.offsetWidth }, from = jellyAt;
    j.style.transform = `translateX(${to.x}px)`; j.style.width = to.w + 'px';
    jellyAt = to;
    if (!move || !from || from.x === to.x || still() || typeof j.animate !== 'function') return;
    const r = to.x > from.x, mix = (a, c, k) => a + (c - a) * k;
    const l = mix(from.x, to.x, r ? 0.22 : 0.78), e = mix(from.x + from.w, to.x + to.w, r ? 0.78 : 0.22);
    try {
      j.animate([{ transform: `translateX(${from.x}px) scaleY(1)`, width: from.w + 'px' }, { transform: `translateX(${l}px) scaleY(.88)`, width: (e - l) + 'px', offset: 0.45 },
        { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: 0.78 }, { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
    } catch { /* 움직임 없이 옮긴다 */ }
  }
  /* 앱 창에는 윈도우 틀이 없어 최소화 · 최대화 · 닫기 단추가 화면 안에 있다. 이 창이 그것을 덮으므로 같은 단추를 같은 자리에 두고, 누르면 원래 단추를 누른 것과 같게 한다 */
  function placeWindowButtons() {
    dialog.querySelector('.sf-win')?.remove();
    const from = [...doc.querySelectorAll('#portal-entry .portal-window-actions button[data-window]')].filter(b => b.offsetWidth > 0 && !b.disabled);
    dialog.classList.toggle('framed', from.length > 0);
    if (!from.length) return;
    dialog.append(h(doc, 'div', { class: 'sf-win', role: 'group', 'aria-label': '창 조절' }, ...from.map(b => {
      const copy = b.cloneNode(true);
      copy.addEventListener('click', e => { e.stopPropagation(); b.click(); });
      return copy;
    })));
  }
  /* 최대화 단추의 그림과 이름은 원래 단추를 따라간다 */
  function syncWindowButtons() {
    for (const copy of dialog.querySelectorAll('.sf-win [data-maximized]')) {
      const b = doc.querySelector('#portal-entry .portal-window-actions [data-window="toggle-maximize"]');
      if (!b) continue;
      copy.dataset.maximized = b.dataset.maximized; copy.setAttribute('aria-label', b.getAttribute('aria-label') || '');
    }
  }
  function paint() {
    if (!model.isOpen()) return;
    const sc = model.scene(), sent = sc.phase === 'sent', kind = sent ? 'sent' : 'edit';
    if (shown !== kind) {
      shown = kind; jellyAt = null;
      card.replaceChildren(...(sent ? sentNodes(doc, sc) : editNodes(doc, sc)));
      if (sent) $('[data-sf-head]')?.focus({ preventScroll: true });
      else { const t = $('[data-sf-text]'); if (dialog.open) t?.focus({ preventScroll: true }); }
      card.scrollTop = 0;
    }
    if (sent) return;
    const sending = sc.phase === 'sending', text = $('[data-sf-text]'), main = $('[data-sf-main]'), note = $('[data-sf-notice]');
    if (text.value !== sc.text) text.value = sc.text;
    text.readOnly = sending;
    put($('[data-sf-hint]'), sc.hint); put($('[data-sf-count]'), sc.count); put($('[data-sf-kept]'), sc.kept);
    for (const r of sc.sends.rows) put([...card.querySelectorAll('[data-sf-v]')].find(v => v.dataset.sfV === r.k), r.v);
    for (const k of sc.kinds) {
      const b = $(`[data-sf-kind="${k.id}"]`);
      b.setAttribute('aria-checked', String(k.on)); b.tabIndex = k.on ? 0 : -1;
      if (sending) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    }
    placeJelly();
    put(main, sc.main.label);
    if (sc.main.busy) main.setAttribute('aria-disabled', 'true'); else main.removeAttribute('aria-disabled');
    put(note, sc.notice); note.classList.toggle('alert', sc.alert && !!sc.notice);
    if (sc.alert && sc.notice) text.setAttribute('aria-invalid', String(!sc.text.trim())); else text.removeAttribute('aria-invalid');
  }
  function close() {
    if (!model.isOpen()) return false;
    model.close();
    if (dialog.open) dialog.close();
    const to = back; back = null; shown = '';
    card.replaceChildren();
    if (to && to.isConnected && typeof to.focus === 'function') { try { to.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
    onClose();
    return true;
  }
  function open() {
    if (model.isOpen()) return false;
    if (!dialog.isConnected) doc.body.append(dialog);
    dialog.classList.toggle('dark', feedbackOverDarkRoom(doc.querySelector('#portal-entry .orb-stage')));
    placeWindowButtons();
    const a = doc.activeElement;
    back = a && a !== doc.body && typeof a.focus === 'function' ? a : null;
    shown = '';
    const loading = model.open();
    try { dialog.showModal(); } catch { model.close(); shown = ''; card.replaceChildren(); return false; }
    $('[data-sf-text]')?.focus({ preventScroll: true });
    placeJelly(false);
    // 글꼴이 늦게 자리를 잡으면 알약 자리를 한 번 더 맞춘다
    win.requestAnimationFrame?.(() => placeJelly(false));
    void loading;
    return true;
  }
  const onClick = e => {
    const kind = e.target?.closest?.('[data-sf-kind]');
    if (kind) { model.setKind(kind.dataset.sfKind); return; }
    const act = e.target?.closest?.('[data-sf]')?.dataset.sf;
    if (act === 'close') close();
    else if (act === 'again') model.again();
    else if (act === 'send') void model.send().then(ok => { if (!ok && model.isOpen() && !model.scene().text?.trim()) $('[data-sf-text]')?.focus({ preventScroll: true }); });
  };
  const onInput = e => { if (e.target?.matches?.('[data-sf-text]')) model.setText(e.target.value); };
  /* 종류는 방향키로도 옮긴다(라디오 묶음의 약속) */
  const onKey = e => {
    const r = e.target?.closest?.('[role="radio"]');
    if (!r || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const all = [...card.querySelectorAll('[role="radio"]')], i = all.indexOf(r);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + all.length) % all.length;
    e.preventDefault();
    // 보내는 동안에는 종류를 바꿀 수 없으니 초점도 고른 칸에 둔다
    if (j !== i && r.getAttribute('aria-disabled') !== 'true') { model.setKind(all[j].dataset.sfKind); all[j].focus({ preventScroll: true }); }
  };
  // Esc는 이 창만 닫는다(적던 글은 이 PC에 남는다). 한글을 조합하는 중의 Esc는 조합만 끝낸다
  const onCancel = e => { e.preventDefault(); close(); };
  const onResize = () => { if (!model.isOpen()) return; placeJelly(false); win.setTimeout?.(syncWindowButtons, 200); };
  dialog.addEventListener('click', onClick); dialog.addEventListener('input', onInput); dialog.addEventListener('keydown', onKey); dialog.addEventListener('cancel', onCancel);
  win.addEventListener?.('resize', onResize);
  return {
    open, close,
    isOpen: () => model.isOpen(),
    /* 로그인한 계정이 바뀌거나 로그아웃하면 창을 닫는다(적던 글은 그 계정의 자리에 남는다) */
    sync(account) { const who = model.account(); if (model.isOpen() && who && String(account || '').toLowerCase() !== who.toLowerCase()) close(); },
    dispose() {
      if (model.isOpen()) { back = null; close(); }
      dialog.removeEventListener('click', onClick); dialog.removeEventListener('input', onInput); dialog.removeEventListener('keydown', onKey); dialog.removeEventListener('cancel', onCancel);
      win.removeEventListener?.('resize', onResize);
      dialog.remove();
    },
  };
}
