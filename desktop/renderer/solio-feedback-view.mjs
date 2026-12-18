/* 솔리오 「피드백 · 문의」 창(장면은 solio-feedback.mjs, 겉은 solio-feedback.css).
   지금 방 위에 서는 흰 카드 한 장(<dialog>)이다. 바탕은 지금 방 그대로다(첫 화면 노랑, 다른 방 검정). body에 붙여 얼굴 화면의 Esc · Tab · 붙여 넣기 처리가 이 창을 바깥 창으로 알아보고 손대지 않는다(orb-face-view.mjs dialogOutside).
   글 칸은 다시 그리지 않는다. 쓰던 자리와 한글 조합이 그대로여야 해서, 바뀐 글줄만 갈아 끼운다. 고르는 줄은 젤리 알약이다(유호님 11-27).
   꽉 찬 단추는 하나다(「보내기」, 보낸 뒤에는 「닫기」).
   화면 사진(12-18): 창을 열 때 창을 숨긴 채(.capturing) 본체가 이 앱 화면을 한 장 찍고 나서 보인다. 사진은 붙여 넣기(글이 없는 그림만), 끌어다 놓기, 「사진 붙이기」로 더한다.
   사진 칸도 글 칸처럼 통째로 다시 그리지 않는다. 사진 목록이 바뀔 때만 칸을 다시 짓고, 켜고 끄는 것은 그 자리에서 바꾼다 */
import { createSolioFeedback } from './solio-feedback.mjs';

const SHOT_TYPES = Object.freeze(['image/png', 'image/jpeg']);
const SHOT_RAW = 25 * 1024 * 1024;
const jpeg = data => `data:image/jpeg;base64,${data}`;
const PLUS = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M8 2.5v11M2.5 8h11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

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
      h(doc, 'textarea', { rows: '4', maxlength: String(sc.max), 'data-sf-text': '', spellcheck: 'false', 'aria-describedby': 'sf-care sf-notice' })),
    h(doc, 'p', { class: 'sf-under' }, h(doc, 'span', { id: 'sf-care' }, sc.care), h(doc, 'span', { class: 'sf-count', 'data-sf-count': '' }, sc.count)),
    // 화면 사진: 찍어 둔 지금 화면과 붙인 사진. 칸 안은 paintShots가 채운다
    h(doc, 'section', { class: 'sf-shots', 'aria-label': sc.shots.title },
      h(doc, 'h3', {}, sc.shots.title),
      h(doc, 'div', { class: 'sf-shot-row', 'data-sf-shot-row': '' }),
      h(doc, 'p', { class: 'sf-shot-hint', 'data-sf-shot-hint': '' }),
      h(doc, 'p', { class: 'sf-shot-note', role: 'status', 'aria-live': 'polite', 'data-sf-shot-note': '' }),
      h(doc, 'input', { type: 'file', accept: SHOT_TYPES.join(','), multiple: true, hidden: true, tabindex: '-1', 'aria-hidden': 'true', 'data-sf-file': '' })),
    // 나가는 것은 「보내기」와 같은 묶음에 둔다. 창이 낮아 글 칸이 스크롤되어도 누르기 전에 늘 보인다(원클릭 기준 4).
    // 사진이 갈 때의 주의 글도 이 묶음에 서서 늘 보인다. 작은 글(답장 안내 · 남는 글)은 묶음 밖 맨 아래에 두어 묶음이 사진 줄을 덜 가린다(Fable F2, 12-18)
    h(doc, 'div', { class: 'sf-acts' },
      h(doc, 'section', { class: 'sf-sends', 'aria-label': sc.sends.title }, h(doc, 'h3', {}, sc.sends.title), facts(doc, sc.sends.rows, 'sf-rows'),
        h(doc, 'p', { class: 'sf-not' }, h(doc, 'span', { 'data-sf-not': '' }, sc.sends.not), h(doc, 'span', { class: 'sf-care', 'data-sf-shot-care': '' }),
          h(doc, 'span', { class: 'sf-care', 'data-sf-lose': '' }, sc.lose))),
      h(doc, 'p', { class: 'sf-notice', id: 'sf-notice', role: 'status', 'aria-live': 'polite', 'data-sf-notice': '' }),
      h(doc, 'p', { class: 'sf-btns' }, button(doc, sc.main.id, sc.main.label, 'sf-main', { 'data-sf-main': '' }), button(doc, sc.alt.id, sc.alt.label, 'sf-alt'))),
    h(doc, 'p', { class: 'sf-fine' }, h(doc, 'span', {}, sc.reply), h(doc, 'span', { 'data-sf-kept': '' }, sc.kept)),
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

export function mountSolioFeedback({ doc = globalThis.document, api = null, storage = null, reduced = null, onClose = () => {}, uuid, captureWait, settle = null } = {}) {
  const win = doc.defaultView || globalThis;
  const dialog = h(doc, 'dialog', { class: 'sf', 'aria-labelledby': 'sf-say', 'data-solio-feedback': '' }), card = h(doc, 'div', { class: 'sf-card' });
  // 사진 크게 보기: 카드 위에 같은 크기로 선다. 사진이나 「닫기」를 누르거나 Esc로 닫는다
  const big = h(doc, 'div', { class: 'sf-big', role: 'group', 'aria-label': '사진 크게 보기', hidden: true },
    h(doc, 'p', { class: 'sf-big-bar' }, h(doc, 'span', { class: 'sf-big-name', 'data-sf-big-name': '' }), h(doc, 'span', { class: 'sf-big-size', 'data-sf-big-size': '' }),
      button(doc, 'big-close', '닫기', 'sf-big-close', { 'data-sf-big-close': '' })),
    h(doc, 'div', { class: 'sf-big-pic', 'data-sf': 'big-close' }, h(doc, 'img', { alt: '', 'data-sf-big-img': '' })));
  dialog.append(card, big);
  let shown = '', jellyAt = null, back = null, shotSig = '', bigId = '', bigFrom = null, opening = 0;
  const pics = new Map();
  const model = createSolioFeedback({ api, storage, ...(uuid ? { uuid } : {}), ...(captureWait ? { captureWait } : {}), changed: paint });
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
  /* 사진 한 장의 칸. 그림(<img>)은 사진마다 한 번만 만들어 다시 지을 때도 옮겨 쓴다(큰 사진을 다시 풀지 않는다) */
  function shotTile(it) {
    let img = pics.get(it.id);
    if (!img || img.dataset.of !== it.data.slice(-24)) { img = h(doc, 'img', { alt: '', draggable: 'false', decoding: 'async' }); img.src = jpeg(it.data); img.dataset.of = it.data.slice(-24); pics.set(it.id, img); }
    const view = h(doc, 'button', { type: 'button', class: 'sf-shot-pic', 'data-sf': 'shot-view', 'data-sf-id': it.id, 'data-sf-key': 'view:' + it.id, 'aria-label': `${it.label} 크게 보기` }, img);
    const control = it.screen
      ? h(doc, 'label', { class: 'sf-shot-take' }, h(doc, 'input', { type: 'checkbox', 'data-sf-screen': '', 'data-sf-key': 'screen' }), h(doc, 'span', {}, `${it.label} 보내기`))
      : h(doc, 'span', { class: 'sf-shot-extra' }, h(doc, 'span', { class: 'sf-shot-name' }, it.label),
        button(doc, 'shot-drop', '빼기', 'sf-shot-drop', { 'data-sf-id': it.id, 'data-sf-key': 'drop:' + it.id, 'aria-label': `${it.label} 빼기` }));
    // 이름과 단추(지금 화면 보내기 · 빼기)는 그림 위에 둔다. 창이 낮아 그림 아래가 바닥 묶음에 가려도 끄고 빼는 자리는 보인다(Fable F2)
    return h(doc, 'figure', { class: 'sf-shot', 'data-sf-shot': it.id }, h(doc, 'figcaption', {}, control), view);
  }
  function paintShots(sc) {
    const row = $('[data-sf-shot-row]'), sh = sc.shots;
    if (!row || !sh) return;
    const sig = JSON.stringify([sh.items.map(it => it.id), sh.add?.label || '', !!sh.add?.busy]);
    if (sig !== shotSig) {
      shotSig = sig;
      const was = doc.activeElement && row.contains(doc.activeElement) ? doc.activeElement.dataset?.sfKey || 'row' : '';
      for (const id of [...pics.keys()]) if (!sh.items.some(it => it.id === id)) pics.delete(id);
      row.replaceChildren(...sh.items.map(shotTile), ...(sh.add ? [h(doc, 'button', { type: 'button', class: 'sf-shot-add', 'data-sf': 'shot-add', 'data-sf-key': 'add' })] : []));
      const add = row.querySelector('.sf-shot-add');
      if (add) { add.innerHTML = PLUS; add.append(h(doc, 'span', {}, sh.add.label)); }
      // 칸 안에 있던 초점은 같은 단추로, 그 단추가 없어졌으면(뺀 사진) 사진 칸의 다른 단추나 글 칸으로 옮긴다
      if (was) (row.querySelector(`[data-sf-key="${was}"]`) || row.querySelector('[data-sf-key]') || $('[data-sf-text]'))?.focus({ preventScroll: true });
    }
    for (const it of sh.items) row.querySelector(`[data-sf-shot="${it.id}"]`)?.toggleAttribute('data-off', !it.on);
    const take = row.querySelector('[data-sf-screen]'), screen = sh.items.find(it => it.screen);
    if (take && screen) { take.checked = screen.on; take.disabled = sh.locked; }
    for (const b of row.querySelectorAll('button')) { if (sh.locked || (b.dataset.sf === 'shot-add' && sh.add?.busy)) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); }
    row.closest('.sf-shots')?.toggleAttribute('data-empty', !sh.items.length);
    put($('[data-sf-shot-hint]'), sh.hint); put($('[data-sf-shot-care]'), sh.care); put($('[data-sf-shot-note]'), sh.note);
    if (bigId && !sh.items.some(it => it.id === bigId)) closeBig(false);
  }
  function openBig(id, from) {
    const it = model.isOpen() ? model.scene().shots?.items.find(x => x.id === id) : null;
    if (!it) return;
    bigId = id; bigFrom = from || null;
    big.querySelector('[data-sf-big-img]').src = jpeg(it.data);
    put(big.querySelector('[data-sf-big-name]'), it.on ? it.label : `${it.label}(보내지 않음)`); put(big.querySelector('[data-sf-big-size]'), it.size);
    big.hidden = false;
    // 크게 보는 동안 뒤의 카드는 누르거나 초점을 옮길 수 없다(카본 화면 A2)
    card.inert = true;
    big.querySelector('[data-sf-big-close]')?.focus({ preventScroll: true });
  }
  function closeBig(focus = true) {
    if (!bigId) return false;
    const to = bigFrom; bigId = ''; bigFrom = null;
    big.hidden = true; card.inert = false; big.querySelector('[data-sf-big-img]').removeAttribute('src');
    if (focus && to?.isConnected) to.focus({ preventScroll: true });
    return true;
  }
  /* 붙여 넣거나 끌어다 놓거나 고른 그림들. PNG · JPG만, 남은 장수만큼 본체에 넘긴다. 못 붙인 까닭은 첫 하나만 알린다 */
  // 보내는 동안과 받은 뒤에는 사진을 받지 않는다(그때 「3장까지」라고 알리지 않는다 · 카본 화면 A4). 크게 보는 동안에는 붙이기와 놓기도 받지 않는다(A2)
  const editable = () => model.isOpen() && model.editing();
  const taking = () => editable() && !bigId;
  async function takeFiles(list) {
    const files = [...(list || [])].filter(Boolean);
    if (!files.length || !editable()) return;
    let note = '';
    model.noteShot('');
    for (const f of files) {
      if (!editable()) return;
      if (model.room() <= 0) { note ||= 'SHOT_MAX'; break; }
      if (!SHOT_TYPES.includes(f.type)) { note ||= 'SHOT_TYPE'; continue; }
      if (!(f.size > 0) || f.size > SHOT_RAW) { note ||= f.size > SHOT_RAW ? 'SHOT_BIG' : 'SHOT_TYPE'; continue; }
      let bytes = null;
      try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { note ||= 'SHOT_FAIL'; continue; }
      if (!editable()) return;
      void model.addShot(bytes);
    }
    if (note) model.noteShot(note);
  }
  function paint() {
    if (!model.isOpen()) return;
    const sc = model.scene(), sent = sc.phase === 'sent', kind = sent ? 'sent' : 'edit';
    if (shown !== kind) {
      shown = kind; jellyAt = null; shotSig = '';
      closeBig(false);
      card.replaceChildren(...(sent ? sentNodes(doc, sc) : editNodes(doc, sc)));
      if (sent) $('[data-sf-head]')?.focus({ preventScroll: true });
      else { const t = $('[data-sf-text]'); if (dialog.open) t?.focus({ preventScroll: true }); }
      card.scrollTop = 0;
    }
    if (sent) return;
    const sending = sc.phase === 'sending', text = $('[data-sf-text]'), main = $('[data-sf-main]'), note = $('[data-sf-notice]');
    if (text.value !== sc.text) text.value = sc.text;
    text.readOnly = sending;
    put($('[data-sf-hint]'), sc.hint); put($('[data-sf-count]'), sc.count); put($('[data-sf-kept]'), sc.kept); put($('[data-sf-lose]'), sc.lose);
    for (const r of sc.sends.rows) put([...card.querySelectorAll('[data-sf-v]')].find(v => v.dataset.sfV === r.k), r.v);
    put($('[data-sf-not]'), sc.sends.not);
    paintShots(sc);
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
    opening += 1;
    closeBig(false);
    model.close();
    if (dialog.open) dialog.close();
    dialog.classList.remove('capturing', 'dropping');
    const to = back; back = null; shown = ''; shotSig = '';
    pics.clear();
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
    // 창은 지금 화면을 찍을 때까지 보이지 않게 선다(막도 투명하다). 그사이 아래 화면은 눌리지 않는다
    dialog.classList.add('capturing');
    try { dialog.showModal(); } catch { dialog.classList.remove('capturing'); model.close(); shown = ''; card.replaceChildren(); return false; }
    $('[data-sf-text]')?.focus({ preventScroll: true });
    placeJelly(false);
    // 글꼴이 늦게 자리를 잡으면 알약 자리를 한 번 더 맞춘다
    win.requestAnimationFrame?.(() => placeJelly(false));
    void loading;
    void reveal(++opening);
    return true;
  }
  /* 두 장면 뒤(방금 닫힌 메뉴가 움직이기 시작한 뒤), 앱 화면에서 끝이 있는 움직임과 여는 쪽이 알려 준 움직임(settle: 메뉴가 닫히며 구가 줄어드는 것)이
     멎으면(길어도 0.9초) 한 장면을 더 그리고 찍은 뒤 창을 보인다. 계속 도는 움직임은 기다리지 않는다. 숨은 창이라 장면이 오지 않아도 0.1초 뒤에는 찍는다 */
  async function reveal(my) {
    const frame = () => new Promise(resolve => { const t = win.setTimeout?.(resolve, 100); win.requestAnimationFrame ? win.requestAnimationFrame(() => { win.clearTimeout?.(t); resolve(); }) : resolve(); });
    await frame(); await frame();
    if (my !== opening) return;
    const waits = (() => { try { return (doc.getAnimations?.() || []).filter(a => { const target = a.effect?.target; return a.playState === 'running' && !(target && dialog.contains(target)) && Number.isFinite(a.effect?.getComputedTiming?.().endTime); }).map(a => a.finished); } catch { return []; } })();
    try { const more = typeof settle === 'function' ? settle() : null; if (more && typeof more.then === 'function') waits.push(more); } catch { /* 기다리지 않는다 */ }
    if (waits.length) await Promise.race([Promise.all(waits.map(p => Promise.resolve(p).catch(() => {}))), new Promise(resolve => win.setTimeout ? win.setTimeout(resolve, 900) : resolve())]);
    if (my !== opening) return;
    if (waits.length) await frame();
    if (my === opening && model.isOpen()) { try { await model.capture(); } catch { /* 사진 없이 연다 */ } }
    if (my !== opening) return;
    dialog.classList.remove('capturing');
    placeJelly(false);
  }
  const onClick = e => {
    const kind = e.target?.closest?.('[data-sf-kind]');
    if (kind) { model.setKind(kind.dataset.sfKind); return; }
    const hit = e.target?.closest?.('[data-sf]'), act = hit?.dataset.sf;
    if (hit?.getAttribute('aria-disabled') === 'true') return;
    if (act === 'close') close();
    else if (act === 'again') model.again();
    else if (act === 'send') void model.send().then(ok => { if (!ok && model.isOpen() && !model.scene().text?.trim()) $('[data-sf-text]')?.focus({ preventScroll: true }); });
    else if (act === 'shot-view') openBig(hit.dataset.sfId, hit);
    else if (act === 'shot-drop') model.dropShot(hit.dataset.sfId);
    else if (act === 'shot-add') $('[data-sf-file]')?.click();
    else if (act === 'big-close') closeBig();
  };
  const onInput = e => { if (e.target?.matches?.('[data-sf-text]')) model.setText(e.target.value); };
  const onChange = e => {
    const t = e.target;
    if (t?.matches?.('[data-sf-screen]')) model.setScreen(t.checked);
    else if (t?.matches?.('[data-sf-file]')) { const files = [...(t.files || [])]; t.value = ''; void takeFiles(files); }
  };
  /* 붙여 넣기: 그림만 있을 때만 사진으로 붙인다. 글이 함께 있으면(표 칸 복사처럼) 글 칸에 글로 들어간다 */
  const onPaste = e => {
    const data = e.clipboardData;
    if (!taking() || !data) return;
    if ((data.getData?.('text/plain') || '').trim()) return;
    const files = [...(data.items || [])].filter(it => it.kind === 'file' && String(it.type).startsWith('image/')).map(it => it.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault();
    void takeFiles(files);
  };
  /* 끌어다 놓기: 파일을 끌고 들어오면 카드에 테두리를 두르고, 놓으면 붙인다. 글을 끄는 것은 글 칸이 받는다 */
  const carriesFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  const onDragOver = e => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    // 고칠 수 있는 때면 장수가 찼어도 놓기는 받는다(놓으면 왜 못 붙이는지 알린다 · 카본 화면 A3). 테두리는 더 붙일 수 있을 때만 두른다
    const can = taking(), ok = can && model.room() > 0;
    if (e.dataTransfer) e.dataTransfer.dropEffect = can ? 'copy' : 'none';
    dialog.classList.toggle('dropping', ok);
  };
  const onDragLeave = e => { if (!e.relatedTarget || !dialog.contains(e.relatedTarget)) dialog.classList.remove('dropping'); };
  const onDrop = e => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    dialog.classList.remove('dropping');
    if (taking()) void takeFiles(e.dataTransfer.files);
  };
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
  // Esc는 이 창만 닫는다(적던 글은 이 PC에 남는다). 사진을 크게 보는 중이면 그것만 닫는다. 한글을 조합하는 중의 Esc는 조합만 끝낸다
  // 막을 수 없는 Esc(브라우저가 사용자 동작 없이 거듭 누른 Esc로 본 것)는 창이 어차피 닫히므로 모델도 함께 닫는다
  const onCancel = e => { e.preventDefault(); if (e.cancelable !== false && closeBig()) return; close(); };
  const onResize = () => { if (!model.isOpen()) return; placeJelly(false); win.setTimeout?.(syncWindowButtons, 200); };
  const events = [['click', onClick], ['input', onInput], ['change', onChange], ['keydown', onKey], ['cancel', onCancel], ['paste', onPaste],
    ['dragenter', onDragOver], ['dragover', onDragOver], ['dragleave', onDragLeave], ['drop', onDrop]];
  for (const [name, fn] of events) dialog.addEventListener(name, fn);
  win.addEventListener?.('resize', onResize);
  return {
    open, close,
    isOpen: () => model.isOpen(),
    /* 로그인한 계정이 바뀌거나 로그아웃하면 창을 닫는다(적던 글은 그 계정의 자리에 남는다) */
    sync(account) { const who = model.account(); if (model.isOpen() && who && String(account || '').toLowerCase() !== who.toLowerCase()) close(); },
    dispose() {
      if (model.isOpen()) { back = null; close(); }
      for (const [name, fn] of events) dialog.removeEventListener(name, fn);
      win.removeEventListener?.('resize', onResize);
      dialog.remove();
    },
  };
}
