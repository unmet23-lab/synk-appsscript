/* 솔리오 「사람 멘토에게 받기」 화면. 사업계획서 방(solio-bizplan-view.mjs)의 보조 입구에서 연다. 상태와 장면은 solio-mentor-room.mjs, 모양은 solio-mentor.css.
   검정 방과 종이 글, 1px 선. 그 순간 할 일 하나만 흰 알약이다. 계획서 문장(원문 · 가린 글)만 명조, 세는 값만 고른 폭 숫자.
   innerHTML을 쓰지 않는다. 모든 글은 textContent로만 넣는다(손님 계획서와 멘토 피드백이 그대로 글로 보인다).
   mountSolioMentor(host, { api, onClose, doc }): host 안에 세운다. open() · close() · dispose() */
import { createSolioMentorRoom } from './solio-mentor-room.mjs';

function h(doc, tag, attrs = {}, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k.startsWith('data-') || k.startsWith('aria-') || ['role', 'type', 'tabindex', 'id', 'for', 'name', 'rows', 'maxlength', 'disabled', 'readonly', 'spellcheck', 'autocomplete', 'hidden'].includes(k)) el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false && kid !== '') el.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return el;
}
const btn = (doc, b, cls = 'smt-ghost', extra = {}) => (b ? h(doc, 'button', { type: 'button', class: cls, 'data-act': b.act, 'data-arg': b.arg ?? null, disabled: b.disabled ? true : null, ...extra }, b.label) : null);
const para = (doc, text, cls) => (text ? h(doc, 'p', { class: cls }, text) : null);
/* 여러 줄 글: 줄마다 문단으로 둔다(글로만) */
const lines = (doc, text, cls) => h(doc, 'div', { class: cls }, ...String(text || '').split('\n').map(l => h(doc, 'p', {}, l || ' ')));

function stepsOf(doc, sc) {
  return h(doc, 'ol', { class: 'smt-steps', 'aria-label': '걸음' }, ...sc.steps.map((name, i) => h(doc, 'li', { class: i + 1 === sc.step ? 'now' : i + 1 < sc.step ? 'done' : '', 'aria-current': i + 1 === sc.step ? 'step' : null },
    h(doc, 'span', { class: 'smt-num' }, String(i + 1)), name)));
}
function precheckBody(doc, sc) {
  return [h(doc, 'section', { class: 'smt-card' }, ...sc.lines.map(l => para(doc, l, 'smt-line'))),
    sc.warn ? para(doc, sc.warn, 'smt-warn') : null,
    sc.blocked ? para(doc, sc.blocked, 'smt-notice') : null,
    para(doc, sc.notice, 'smt-detail'), para(doc, sc.fine, 'smt-fine'),
    h(doc, 'div', { class: 'smt-row' }, btn(doc, sc.next, 'smt-pill'), btn(doc, sc.history))];
}
function formBody(doc, sc) {
  return [
    h(doc, 'label', { class: 'smt-field', for: 'smt-title' }, h(doc, 'span', { class: 'smt-label' }, sc.title.label), para(doc, sc.title.hint, 'smt-detail')),
    h(doc, 'input', { id: 'smt-title', class: 'smt-input', type: 'text', value: sc.title.value, maxlength: 200, 'data-field': 'title', autocomplete: 'off' }),
    h(doc, 'fieldset', { class: 'smt-checks' }, h(doc, 'legend', { class: 'smt-label' }, '받고 싶은 관점 (하나에서 셋)'),
      ...sc.perspectives.map((p, i) => h(doc, 'label', { class: 'smt-check' + (p.disabled ? ' off' : '') },
        h(doc, 'input', { type: 'checkbox', 'data-field': 'perspective', value: p.label, checked: p.on, disabled: p.disabled ? true : null, id: 'smt-p' + i }), h(doc, 'span', {}, p.label)))),
    h(doc, 'label', { class: 'smt-field', for: 'smt-question' }, h(doc, 'span', { class: 'smt-label' }, sc.question.label)),
    h(doc, 'textarea', { id: 'smt-question', class: 'smt-input smt-area', rows: sc.question.rows, maxlength: 1000, 'data-field': 'question', value: sc.question.value }),
    // 나갈 제목(가린 제목). 제목을 칠 때는 이 자리만 바로 바꾼다(onInput)
    h(doc, 'p', { class: 'smt-detail' }, '나갈 제목: ', h(doc, 'b', { 'data-preview': 'title' }, sc.preview || '')),
    sc.error ? para(doc, sc.error, 'smt-notice') : null,
    h(doc, 'div', { class: 'smt-row' }, btn(doc, sc.next, 'smt-pill'), btn(doc, sc.back))];
}
function maskBody(doc, sc) {
  return [
    h(doc, 'div', { class: 'smt-pair' },
      h(doc, 'section', { class: 'smt-side', 'aria-label': '원문(이 PC에만 있음)' }, h(doc, 'p', { class: 'smt-label' }, '원문 · 이 PC에만 있습니다'), lines(doc, sc.original, 'smt-serif smt-scroll')),
      h(doc, 'section', { class: 'smt-side', 'aria-label': '멘토에게 갈 글' }, h(doc, 'p', { class: 'smt-label' }, '멘토에게 갈 글'), lines(doc, sc.masked, 'smt-serif smt-scroll'))),
    h(doc, 'section', { class: 'smt-card' }, h(doc, 'p', { class: 'smt-label' }, '제목과 질문도 같은 검사를 거쳤습니다'),
      ...sc.free.map(f => h(doc, 'div', { class: 'smt-free' }, h(doc, 'p', { class: 'smt-name' }, f.name), lines(doc, f.from, 'smt-from'), lines(doc, f.to, 'smt-to')))),
    h(doc, 'section', { class: 'smt-card' }, h(doc, 'p', { class: 'smt-label' }, sc.items.length ? `찾아서 가린 항목 ${sc.items.length}개` : '찾아서 가린 항목이 없습니다'),
      h(doc, 'ul', { class: 'smt-items' }, ...sc.items.map(it => h(doc, 'li', { class: it.masked ? '' : 'open' },
        h(doc, 'div', { class: 'smt-item-t' }, h(doc, 'b', {}, it.masked ? it.token : it.original), h(doc, 'span', { class: 'smt-detail' }, it.masked ? `원래: ${it.original}` : `${it.label} 가림을 풀었습니다`),
          h(doc, 'span', { class: 'smt-count' }, `${it.count}곳`)),
        it.warn ? para(doc, it.warn, 'smt-warn') : null, btn(doc, it.act, 'smt-mini'))))),
    h(doc, 'div', { class: 'smt-addmask' }, h(doc, 'label', { class: 'smt-label', for: 'smt-mask' }, sc.maskInput.label),
      h(doc, 'div', { class: 'smt-row' }, h(doc, 'input', { id: 'smt-mask', class: 'smt-input', type: 'text', value: sc.maskInput.value, maxlength: 80, 'data-field': 'mask', autocomplete: 'off' }),
        btn(doc, sc.maskInput.add))),
    h(doc, 'div', { class: 'smt-row' }, btn(doc, sc.next, 'smt-pill'), btn(doc, sc.back))];
}
function finalBody(doc, sc) {
  const c = sc.consent;
  return [
    h(doc, 'dl', { class: 'smt-sends' }, ...sc.sends.flatMap(s => [h(doc, 'dt', {}, h(doc, 'span', { class: 'smt-n' }, s.n), s.name), h(doc, 'dd', {}, lines(doc, s.value, s.long ? 'smt-serif smt-scroll' : 'smt-plain'))])),
    h(doc, 'div', { class: 'smt-row' }, btn(doc, sc.edit)),
    h(doc, 'section', { class: 'smt-consent', 'aria-label': '건별 외부 전송 동의' },
      ...c.lines.map(l => para(doc, l, 'smt-detail')),
      c.unmaskWarn ? para(doc, c.unmaskWarn, 'smt-warn') : null,
      h(doc, 'fieldset', { class: 'smt-checks' }, h(doc, 'legend', { class: 'smt-label' }, '첫 멘토가 맡지 못할 때'),
        ...c.reassign.map((o, i) => h(doc, 'label', { class: 'smt-check' }, h(doc, 'input', { type: 'radio', name: 'smt-reassign', value: o.value, checked: o.on, 'data-field': 'reassign', id: 'smt-r' + i, disabled: o.disabled ? true : null }), h(doc, 'span', {}, o.label)))),
      h(doc, 'label', { class: 'smt-check smt-agree' }, h(doc, 'input', { type: 'checkbox', 'data-field': 'agree', checked: c.check.on, id: 'smt-agree', disabled: c.check.disabled ? true : null }), h(doc, 'span', {}, c.check.label)),
      h(doc, 'div', { class: 'smt-row' }, btn(doc, c.send, 'smt-pill', { 'aria-disabled': c.send.disabled ? 'true' : null })))];
}
/* 「반영」의 수정안 확인: 원문과 제안 수정문(고칠 수 있음)을 보이고, 「이대로 적용」을 눌러야 이 PC에 적용된다 */
function suggestBox(doc, r) {
  const s = r.suggest, id = 'smt-suggest-' + r.key;
  return h(doc, 'div', { class: 'smt-suggest', role: 'group', 'aria-label': '수정안 확인' },
    h(doc, 'p', { class: 'smt-label' }, '수정안 확인'),
    s.loading ? para(doc, '수정안을 만드는 중입니다.', 'smt-detail') : null,
    s.original ? h(doc, 'div', { class: 'smt-side' }, h(doc, 'p', { class: 'smt-label' }, '지금 계획서'), lines(doc, s.original, 'smt-serif')) : null,
    h(doc, 'label', { class: 'smt-label', for: id }, '고친 글 (직접 고칠 수 있습니다)'),
    h(doc, 'textarea', { id, class: 'smt-input smt-area', rows: 5, maxlength: 4000, 'data-field': 'suggest', value: s.value, disabled: s.loading ? true : null }),
    h(doc, 'div', { class: 'smt-row' }, btn(doc, s.apply, 'smt-pill'), btn(doc, s.cancel)));
}
function statusBody(doc, sc) {
  const d = sc.detail;
  const out = [];
  if (sc.list.length > 1) out.push(h(doc, 'ul', { class: 'smt-list' }, ...sc.list.map(r => h(doc, 'li', { class: r.on ? 'on' : '' },
    h(doc, 'button', { type: 'button', class: 'smt-listbtn', 'data-act': 'select', 'data-arg': r.id }, h(doc, 'b', {}, r.title), h(doc, 'small', {}, `${r.when} · ${r.say}`))))));
  if (d) {
    out.push(h(doc, 'dl', { class: 'smt-sends' }, ...d.sent.flatMap(s => [h(doc, 'dt', {}, s.name), h(doc, 'dd', {}, lines(doc, s.value, 'smt-plain'))])));
    if (d.purge) out.push(para(doc, d.purge, 'smt-detail'));
    if (d.deleting) out.push(para(doc, d.deleting, 'smt-notice'));
    if (d.hasFeedback) out.push(h(doc, 'section', { class: 'smt-feedback', 'aria-label': '받은 피드백' }, ...d.rows.map(r => h(doc, 'article', { class: 'smt-fb smt-fb-' + r.group },
      h(doc, 'p', { class: 'smt-name' }, r.title),
      r.original ? h(doc, 'div', { class: 'smt-pair smt-pair-sm' }, h(doc, 'div', { class: 'smt-side' }, h(doc, 'p', { class: 'smt-label' }, '내 계획서'), lines(doc, r.original, 'smt-serif')),
        h(doc, 'div', { class: 'smt-side' }, h(doc, 'p', { class: 'smt-label' }, '멘토 의견'), lines(doc, r.text, 'smt-plain'))) : lines(doc, r.text, 'smt-plain'),
      r.applied ? h(doc, 'div', { class: 'smt-applied' }, h(doc, 'p', { class: 'smt-label' }, '반영한 수정문 · 이 PC에만 있습니다'), lines(doc, r.applied, 'smt-serif')) : null,
      r.choices.length ? h(doc, 'div', { class: 'smt-choices', role: 'group', 'aria-label': '이 의견을' }, ...r.choices.map(c => btn(doc, c, 'smt-choice' + (c.on ? ' on' : ''), { 'aria-pressed': c.on ? 'true' : 'false' }))) : null,
      r.suggest ? suggestBox(doc, r) : null))));
    if (d.stars) out.push(h(doc, 'div', { class: 'smt-stars', role: 'group', 'aria-label': '멘토 평가' }, h(doc, 'span', { class: 'smt-label' }, '이 피드백은 어땠나요'),
      ...d.stars.map(s => h(doc, 'button', { type: 'button', class: 'smt-star' + (s.on ? ' on' : ''), 'data-act': s.act, 'data-arg': s.arg, 'aria-label': s.label, 'aria-pressed': s.on ? 'true' : 'false' }, s.on ? '★' : '☆'))));
    if (d.disputed) out.push(para(doc, d.disputed, 'smt-detail'));
    if (d.dispute) out.push(h(doc, 'div', { class: 'smt-dispute' }, h(doc, 'label', { class: 'smt-label', for: 'smt-dispute' }, d.dispute.label), para(doc, d.dispute.hint, 'smt-detail'),
      h(doc, 'textarea', { id: 'smt-dispute', class: 'smt-input smt-area', rows: 3, maxlength: 1000, 'data-field': 'dispute', value: d.dispute.value }),
      h(doc, 'div', { class: 'smt-row' }, btn(doc, { label: '이의 보내기', act: d.dispute.act, arg: d.dispute.arg }))));
    if (d.acts.length) out.push(h(doc, 'div', { class: 'smt-row smt-acts' }, ...d.acts.map(a => btn(doc, a, a.main ? 'smt-pill' : 'smt-ghost'))));
    // 확인 상자는 안내 글을 aria-describedby로 묶고, 열릴 때 초점을 받는다(tabindex="-1", mount의 paint가 옮긴다)
    if (d.deleteConfirm) out.push(h(doc, 'section', { class: 'smt-confirm', role: 'alertdialog', 'aria-label': '지금 지우기 확인', 'aria-describedby': 'smt-confirm-say', tabindex: '-1', 'data-confirm': d.id },
      h(doc, 'p', { class: 'smt-warn', id: 'smt-confirm-say' }, d.deleteConfirm.say),
      h(doc, 'div', { class: 'smt-row' }, btn(doc, d.deleteConfirm.yes, 'smt-pill'), btn(doc, d.deleteConfirm.no))));
  }
  out.push(h(doc, 'div', { class: 'smt-row' }, btn(doc, sc.refresh), btn(doc, sc.fresh)));
  return out;
}

export function renderSolioMentor(doc, sc, { onClose = null } = {}) {
  const top = h(doc, 'div', { class: 'smt-top' }, onClose ? h(doc, 'button', { type: 'button', class: 'smt-back', 'data-act': 'leave' }, h(doc, 'span', { 'aria-hidden': 'true' }, '‹'), '사업계획서') : null,
    h(doc, 'span', { class: 'smt-brand' }, '사람 멘토에게 받기'));
  const col = h(doc, 'main', { class: 'smt-col', 'data-kind': sc.kind });
  if (sc.kind === 'loading') col.append(para(doc, '불러오는 중입니다.', 'smt-sub'));
  else if (sc.kind === 'closed') col.append(h(doc, 'h1', { class: 'smt-h', tabindex: '-1' }, sc.head), para(doc, sc.say, 'smt-sub'));
  else {
    col.append(stepsOf(doc, sc), h(doc, 'h1', { class: 'smt-h', tabindex: '-1' }, sc.head));
    if (sc.sub) col.append(para(doc, sc.sub, 'smt-sub'));
    const body = sc.kind === 'precheck' ? precheckBody(doc, sc) : sc.kind === 'form' ? formBody(doc, sc) : sc.kind === 'mask' ? maskBody(doc, sc) : sc.kind === 'final' ? finalBody(doc, sc) : statusBody(doc, sc);
    col.append(...body.filter(Boolean));
    if (sc.said) col.append(h(doc, 'p', { class: 'smt-notice', role: 'status' }, sc.said));
  }
  const live = h(doc, 'p', { class: 'smt-sr', 'aria-live': 'polite' }, sc.live || '');
  return [top, col, live];
}

export function mountSolioMentor(host, { api = globalThis.window?.synkDesktop?.solioMentor || null, onClose = null, doc = globalThis.document } = {}) {
  host.classList.add('smt');
  let lastKey = '', lastConfirm = null, disposed = false;
  const room = createSolioMentorRoom({ api, changed: () => paint() });
  /* 닫은 뒤(dispose) 늦게 끝난 준비 · 응답이 비운 호스트에 화면을 다시 붙이지 않는다 */
  function paint() {
    if (disposed) return;
    const sc = room.scene();
    const keep = host.scrollTop, a = doc.activeElement, was = a && host.contains(a) ? { act: a.dataset?.act || null, arg: a.dataset?.arg ?? null, field: a.dataset?.field || null, value: a.value,
      // 장면 제목(tabindex="-1" h1 · h2)에 초점이 있었는지: 같은 장면을 다시 그릴 때 초점을 몸으로 떨어뜨리지 않고 제목에 되돌린다
      heading: /^H[12]$/i.test(a.tagName || '') && a.getAttribute?.('tabindex') === '-1' } : null;
    host.replaceChildren(...renderSolioMentor(doc, sc, { onClose }));
    host.dataset.busy = sc.acting ? 'true' : 'false';
    const key = sc.kind + ':' + (sc.step || '');
    if (key !== lastKey && lastKey) { host.scrollTop = 0; host.querySelector('.smt-h')?.focus?.({ preventScroll: true }); }
    else {
      if (keep) host.scrollTop = keep;
      if (was?.heading) host.querySelector('.smt-h')?.focus?.({ preventScroll: true });
      else if (was) {
        const same = [...host.querySelectorAll(was.field ? '[data-field]' : '[data-act]')].find(el => (was.field ? el.dataset.field === was.field && (el.type !== 'radio' && el.type !== 'checkbox' || el.value === was.value) : el.dataset.act === was.act && (el.dataset.arg ?? null) === was.arg));
        same?.focus?.({ preventScroll: true });
      }
    }
    // 「지금 지우기」 확인 상자가 새로 열렸으면 초점을 상자로 옮긴다(사라진 「지금 지우기」 단추에 머물던 초점이 몸으로 떨어지지 않게)
    const confirm = sc.detail?.deleteConfirm ? sc.detail.id : null;
    if (confirm && confirm !== lastConfirm) host.querySelector('.smt-confirm')?.focus?.({ preventScroll: true });
    lastConfirm = confirm;
    lastKey = key;
  }
  const onClick = e => {
    const b = e.target?.closest?.('[data-act]');
    if (!b || !host.contains(b) || b.disabled) return;
    if (b.dataset.act === 'leave') { onClose?.(); return; }
    void room.act(b.dataset.act, b.dataset.arg);
  };
  const onInput = e => {
    const t = e.target; if (!t?.dataset?.field || !host.contains(t)) return; if (t.type === 'checkbox' || t.type === 'radio') return;
    room.input(t.dataset.field, t.value);
    // 「나갈 제목」 미리보기는 다시 그리지 않고 그 자리 글만 바꾼다(입력칸 커서 · 한글 조합을 지킨다)
    if (t.dataset.field === 'title') { const b = host.querySelector('[data-preview="title"]'); if (b) b.textContent = room.titlePreview(); }
  };
  const onChange = e => {
    const t = e.target; if (!t?.dataset?.field || !host.contains(t)) return;
    if (t.type === 'checkbox') room.input(t.dataset.field, t.dataset.field === 'agree' ? t.checked : t.value);
    else if (t.type === 'radio') { if (t.checked) room.input(t.dataset.field, t.value); }
  };
  const onKey = e => {
    // 한글 조합 중의 Enter는 글자를 확정하는 키다(그때 가리기를 누르면 마지막 글자가 빠진 말이 들어간다)
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && e.target?.dataset?.field === 'mask') { e.preventDefault(); void room.act('mask-add'); }
  };
  host.addEventListener('click', onClick); host.addEventListener('input', onInput); host.addEventListener('change', onChange); host.addEventListener('keydown', onKey);
  paint();
  return {
    room,
    open() { if (disposed) return; void room.open().then(() => { if (!disposed) paint(); }); paint(); },
    close() { room.close(); },
    dispose() { disposed = true; room.close(); host.removeEventListener('click', onClick); host.removeEventListener('input', onInput); host.removeEventListener('change', onChange); host.removeEventListener('keydown', onKey); host.replaceChildren(); host.classList.remove('smt'); },
  };
}
