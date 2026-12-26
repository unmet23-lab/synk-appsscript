/* 솔리오 「사업계획서 원클릭」 가 한 장의 화면(시안 docs/디자인/솔리오_사업계획서_원클릭_20261201 가, 결정 12-01).
   검정 방, 흰 알약 결정 단추는 그 순간 할 일 하나, 흰 종이는 두지 않는다. 계획서 문장만 명조, 세는 값은 고른 폭 숫자.
   mountSolioBizplan(host, { api, onBack }): host 안에 방을 세운다. 열기 open(), 닫기 close(), 첫 화면 카드에서 온 줄 focus(key).
   들어가는 자리(「SOLIO ⌄」 방 목록)는 첫 화면 갈래가 둔다. 모양은 solio-bizplan.css
   결과 · 빈 화면 아래에 보조 입구 「사람 멘토에게 받기」를 둔다(12-05, solio-mentor-view.mjs). 누를 때만 그 흐름을 이 방 안에 세운다 */
import { createSolioBizplanRoom } from './solio-bizplan-room.mjs';
import { mountSolioMentor } from './solio-mentor-view.mjs';
import { MENTOR_PRICE } from './solio-mentor-model.mjs';
import { MARKS } from './office-bizplan-model.mjs';

const SVG = 'http://www.w3.org/2000/svg';
function h(doc, tag, attrs = {}, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('data-') || k.startsWith('aria-') || ['role', 'type', 'tabindex', 'title', 'id', 'hidden', 'disabled', 'colspan', 'scope', 'inert'].includes(k)) el.setAttribute(k, v === true ? '' : String(v));
    else el[k] = v;
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return el;
}
function svg(doc, kind, size = 26) {
  const s = doc.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'sbz-ic sbz-ic-' + kind);
  const add = (tag, a) => { const e = doc.createElementNS(SVG, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); s.append(e); };
  if (kind === 'o') add('circle', { cx: 12, cy: 12, r: 9 });
  else if (kind === 't') add('path', { d: 'M12 3.5 21 19.5H3z' });
  else if (kind === 'x') { add('path', { d: 'M4.5 4.5l15 15' }); add('path', { d: 'M19.5 4.5l-15 15' }); }
  else if (kind === 'v') add('path', { d: 'M4 12.5l5 5L20 6' });
  else if (kind === 'file') { add('path', { d: 'M6 2.8h8l4.2 4.2V21.2H6z' }); add('path', { d: 'M13.8 2.8V7.2h4.4' }); add('path', { d: 'M8.8 12.2h6.4M8.8 15.2h6.4M8.8 18.2h4' }); }
  return s;
}
const orb = (doc, small = false) => h(doc, 'span', { class: 'sbz-orb' + (small ? ' sm' : ''), 'aria-hidden': 'true' }, h(doc, 'i'), h(doc, 'i'));
const btn = (doc, b, cls = 'sbz-ghost', extra = {}) => b ? h(doc, 'button', { type: 'button', class: cls, 'data-act': b.act, 'data-arg': b.arg ?? null, ...extra }, b.label) : null;
const link = (doc, label, act, arg = null) => h(doc, 'button', { type: 'button', class: 'sbz-link', 'data-act': act, 'data-arg': arg }, label, h(doc, 'span', { class: 'sbz-chev', 'aria-hidden': 'true' }, '›'));

function crumbOf(doc, sc, onBack) {
  return h(doc, 'div', { class: 'sbz-crumb' },
    onBack ? h(doc, 'button', { type: 'button', class: 'sbz-back', 'data-act': 'leave' }, h(doc, 'span', { 'aria-hidden': 'true' }, '‹'), '오늘') : null,
    sc.crumb?.name ? h(doc, 'span', { class: 'sbz-crumb-name' }, sc.crumb.name) : null,
    // 시각만 고른 폭 숫자다. DM Mono에는 한글이 없어 「심사 중」은 SUIT로 둔다
    sc.crumb?.when ? h(doc, 'span', { class: (/\d/.test(sc.crumb.when) ? 'sbz-mono ' : '') + 'sbz-crumb-when' }, sc.crumb.when) : null);
}
const headOf = (doc, sc) => [h(doc, 'h1', { class: 'sbz-h', tabindex: '-1' }, ...(Array.isArray(sc.head) ? sc.head.flatMap((l, i) => (i ? [h(doc, 'br'), l] : [l])) : [sc.head])),
  sc.sub ? h(doc, 'p', { class: 'sbz-sub' }, sc.sub) : null];
const noticeOf = (doc, text) => (text ? h(doc, 'p', { class: 'sbz-notice', role: 'status' }, text) : null);

function emptyBody(doc, sc) {
  const d = sc.drop;
  return [
    h(doc, 'div', { class: 'sbz-drop', 'data-drop': '' },
      h(doc, 'div', { class: 'sbz-drop-top' }, svg(doc, 'file', 44),
        h(doc, 'div', {}, h(doc, 'p', { class: 'sbz-drop-t' }, d.title), h(doc, 'p', { class: 'sbz-drop-h' }, d.hint))),
      h(doc, 'div', { class: 'sbz-row' }, btn(doc, d.main, 'sbz-pill'), sc.freeLine ? h(doc, 'span', { class: 'sbz-free' }, sc.freeLine) : null),
      h(doc, 'dl', { class: 'sbz-reads' }, ...d.reads.flatMap(([k, v]) => [h(doc, 'dt', {}, k), h(doc, 'dd', {}, v)])),
      h(doc, 'p', { class: 'sbz-tell' }, orb(doc, true), d.tell)),
    noticeOf(doc, sc.notice),
  ];
}
function judgingBody(doc, sc) {
  return [
    h(doc, 'div', { class: 'sbz-chips' }, ...sc.files.map(f => h(doc, 'div', { class: 'sbz-chip' }, svg(doc, 'file', 20), h(doc, 'div', {}, h(doc, 'b', {}, f.name), h(doc, 'small', {}, f.meta))))),
    h(doc, 'ol', { class: 'sbz-steps' }, ...sc.steps.map(s => h(doc, 'li', { class: 'sbz-step ' + s.state }, s.state === 'now' ? orb(doc, true) : h(doc, 'span', { class: 'sbz-dot', 'aria-hidden': 'true' }),
      h(doc, 'span', { class: 'sbz-step-t' }, s.text), s.more ? h(doc, 'span', { class: 'sbz-mono sbz-step-m' }, s.more) : null))),
    h(doc, 'div', { class: 'sbz-bar', 'aria-hidden': 'true' }, ...sc.bar.map(b => h(doc, 'i', { class: b }))),
    h(doc, 'div', { class: 'sbz-row' }, btn(doc, { label: sc.stop.label, act: 'stop' }), h(doc, 'span', { class: 'sbz-free' }, sc.stop.note)),
  ];
}
function resultBody(doc, sc) {
  const out = [];
  if (sc.tally.length) out.push(h(doc, 'div', { class: 'sbz-tally', 'data-rise': sc.id || '' }, ...sc.tally.map(t => h(doc, 'span', { class: 'sbz-mark m-' + t.mark, 'aria-label': `${t.t} ${t.n}개` }, svg(doc, t.mark, 28), h(doc, 'b', { class: 'sbz-num' }, String(t.n)))),
    h(doc, 'span', { class: 'sbz-lab' }, sc.lab)));
  if (sc.partial) out.push(noticeOf(doc, sc.partial));
  const g = sc.give;
  out.push(h(doc, 'section', { class: 'sbz-card' }, g.none ? h(doc, 'p', { class: 'sbz-line' }, g.none) : [
    btn(doc, { label: g.label, act: g.act }, 'sbz-pill sbz-pill-big'),
    h(doc, 'p', { class: 'sbz-line' }, g.line), g.detail ? h(doc, 'p', { class: 'sbz-detail' }, g.detail) : null,
    link(doc, g.preview.label, 'preview'),
    g.preview.open ? h(doc, 'ul', { class: 'sbz-diffs' }, ...g.preview.rows.map(r => h(doc, 'li', { class: r.kept ? 'kept' : '' },
      h(doc, 'p', { class: 'sbz-where' }, r.where, r.kept ? ', 그대로 둠' : ''), h(doc, 'p', { class: 'sbz-from' }, r.from), r.kept ? null : h(doc, 'p', { class: 'sbz-to' }, r.to),
      btn(doc, r.act, 'sbz-mini')))) : null,
  ]));
  if (sc.todo) out.push(h(doc, 'section', { class: 'sbz-card sbz-todo' }, orb(doc, true), h(doc, 'div', {},
    h(doc, 'p', { class: 'sbz-line' }, sc.todo.line), h(doc, 'p', { class: 'sbz-detail' }, sc.todo.names), link(doc, sc.todo.label, 'human'),
    sc.todo.open ? h(doc, 'ul', { class: 'sbz-human' }, ...sc.todo.items.map(i => h(doc, 'li', { class: i.on ? 'on' : '', 'data-key': i.key }, h(doc, 'p', { class: 'sbz-line' }, i.say),
      i.to ? [h(doc, 'p', { class: 'sbz-where sbz-tag' }, '지금 문장'), h(doc, 'p', { class: 'sbz-from' }, i.from), h(doc, 'p', { class: 'sbz-where sbz-tag' }, '고친 문장'), h(doc, 'p', { class: 'sbz-to' }, i.to)] : h(doc, 'p', { class: 'sbz-detail' }, i.then)))) : null)));
  out.push(h(doc, 'div', { class: 'sbz-boardbar' }, link(doc, sc.board.label, 'board')));
  if (sc.board.open) out.push(h(doc, 'table', { class: 'sbz-board' },
    h(doc, 'thead', {}, h(doc, 'tr', {}, h(doc, 'th', { scope: 'col' }, '항목'), ...sc.board.cols.map(c => h(doc, 'th', { scope: 'col' }, c)))),
    h(doc, 'tbody', {}, ...sc.board.rows.flatMap(r => [h(doc, 'tr', { class: r.weak ? 'weak' : '' }, h(doc, 'th', { scope: 'row' }, r.crit, r.weak ? h(doc, 'small', {}, '가장 약함') : null),
      ...r.cells.map(m => h(doc, 'td', m && MARKS[m] ? { 'aria-label': MARKS[m].t } : {}, m ? svg(doc, m, 18) : '–'))), r.why ? h(doc, 'tr', { class: 'why' }, h(doc, 'td', { colspan: String(1 + sc.board.cols.length) }, r.why)) : null]))));
  out.push(noticeOf(doc, sc.notice));
  out.push(h(doc, 'p', { class: 'sbz-fine' }, sc.fine));
  out.push(h(doc, 'div', { class: 'sbz-again' }, link(doc, sc.again.label, sc.again.act)));
  return out;
}
function savedBody(doc, sc) {
  return [
    h(doc, 'section', { class: 'sbz-card' },
      h(doc, 'div', { class: 'sbz-chip' }, svg(doc, 'file', 20), h(doc, 'div', {}, h(doc, 'b', {}, sc.file.name), h(doc, 'small', {}, sc.file.meta))),
      h(doc, 'div', { class: 'sbz-row sbz-acts' }, ...sc.acts.map(a => btn(doc, a, a.main ? 'sbz-pill' : 'sbz-ghost'))),
      h(doc, 'p', { class: 'sbz-detail' }, sc.note),
      sc.diffs.length ? h(doc, 'ul', { class: 'sbz-diffs' }, ...sc.diffs.map(r => h(doc, 'li', {}, h(doc, 'p', { class: 'sbz-where' }, r.where), h(doc, 'p', { class: 'sbz-from' }, r.from), h(doc, 'p', { class: 'sbz-to' }, r.to)))) : null),
    noticeOf(doc, sc.notice),
    h(doc, 'div', { class: 'sbz-again' }, link(doc, sc.back.label, sc.back.act)),
  ];
}
function simpleBody(doc, sc) {
  return [sc.how ? h(doc, 'p', { class: 'sbz-sub' }, sc.how) : null,
    sc.main ? h(doc, 'div', { class: 'sbz-row' }, btn(doc, sc.main, 'sbz-pill')) : null,
    noticeOf(doc, sc.notice),
    sc.fine ? h(doc, 'p', { class: 'sbz-fine' }, sc.fine) : null];
}
function consentOf(doc, c) {
  return h(doc, 'div', { class: 'sbz-veil', tabindex: '-1' }, h(doc, 'div', { class: 'sbz-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sbz-consent-t' },
    h(doc, 'h2', { id: 'sbz-consent-t', class: 'sbz-dh' }, c.title),
    noticeOf(doc, c.why),
    h(doc, 'p', { class: 'sbz-path' }, ...c.path.flatMap((p, i) => (i ? [h(doc, 'span', { class: 'sbz-arrow', 'aria-hidden': 'true' }, '›'), p] : [p]))),
    h(doc, 'div', { class: 'sbz-sends' }, ...c.files.map(f => h(doc, 'div', { class: 'sbz-send' }, h(doc, 'span', { class: 'sbz-role' }, f.role), h(doc, 'div', {}, h(doc, 'b', {}, f.name), h(doc, 'small', {}, f.what))))),
    c.again ? h(doc, 'p', { class: 'sbz-detail', role: 'status' }, c.again) : null,
    c.skipped ? h(doc, 'p', { class: 'sbz-detail' }, c.skipped) : null,
    h(doc, 'ul', { class: 'sbz-promises' }, ...c.promises.map(p => h(doc, 'li', {}, p))),
    h(doc, 'div', { class: 'sbz-dfoot' }, h(doc, 'p', {}, c.foot), h(doc, 'div', { class: 'sbz-row' }, btn(doc, c.cancel, 'sbz-ghost'), btn(doc, c.ok, 'sbz-pill', { 'data-first': '' })))));
}
function settingsOf(doc, s) {
  return h(doc, 'aside', { class: 'sbz-drawer', role: 'dialog', 'aria-label': s.title, tabindex: '-1' },
    h(doc, 'div', { class: 'sbz-drawer-top' }, h(doc, 'h2', { class: 'sbz-dh' }, s.title), btn(doc, s.close, 'sbz-ghost', { 'data-first': '' })),
    h(doc, 'p', { class: 'sbz-detail' }, s.sub),
    ...s.rows.map(r => h(doc, 'section', { class: 'sbz-set' }, h(doc, 'p', { class: 'sbz-set-n' }, h(doc, 'b', {}, r.name), r.rec ? h(doc, 'small', {}, r.rec) : null),
      h(doc, 'p', { class: 'sbz-detail' }, r.say),
      r.pick ? h(doc, 'div', { class: 'sbz-jelly', role: 'radiogroup', 'aria-label': r.name }, ...r.pick.map(p => h(doc, 'span', { class: 'sbz-jel' + (p.on ? ' on' : '') + (p.locked ? ' locked' : ''), role: 'radio', 'aria-checked': p.on ? 'true' : 'false', 'aria-disabled': p.locked ? 'true' : null }, p.label))) : null,
      r.act ? btn(doc, r.act, 'sbz-ghost') : null)));
}

/* 사람 멘토 보조 입구 한 줄. 결과 · 받은 뒤 · 빈 화면에만 둔다 */
function mentorEntry(doc) {
  return h(doc, 'div', { class: 'sbz-mentor' }, btn(doc, { label: '사람 멘토에게 받기', act: 'mentor-open' }),
    h(doc, 'p', {}, `AI 심사와 따로, 계획서 심사 경험이 있는 사람 멘토의 의견을 받습니다. 한 건 ${MENTOR_PRICE.amountKrw.toLocaleString('ko-KR')}원이고, 보내기 전에 가린 글을 보여 드리고 한 건마다 따로 여쭙니다.`));
}

export function renderSolioBizplan(doc, sc, { onBack = null, mentor = false, canon = false } = {}) {
  // 동의 칸이나 설정 칸이 서 있는 동안 뒤의 머리와 본문은 누를 수도, Tab으로 닿을 수도 없다(검수 B6)
  const under = sc.consent || sc.settings ? true : null;
  // 디자인실의 내 가게 정보(옛 사업계획서 정본)와 이어진다(2026-12-08, docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md 3.1절).
  // 지금 방(파일 심사)과 내 가게 정보 고치기를 고르는 젤리 한 줄이다. 고치기를 누르면 디자인실의 내 가게 정보 방으로 간다
  const ways = canon ? h(doc, 'div', { class: 'sbz-ways', role: 'group', 'aria-label': 'AI 심사' },
    h(doc, 'span', { class: 'sbz-way on', 'aria-current': 'page' }, '파일 심사'),
    h(doc, 'button', { type: 'button', class: 'sbz-way', 'data-act': 'open-canon' }, '내 가게 정보 고치기')) : null;
  const top = h(doc, 'header', { class: 'sbz-top', inert: under }, h(doc, 'span', { class: 'sbz-brand' }, orb(doc), h(doc, 'span', { class: 'sbz-brand-t' }, 'AI 심사')),
    ways, sc.kind === 'closed' || sc.kind === 'loading' ? null : link(doc, '심사 설정', 'settings'));
  const col = h(doc, 'main', { class: 'sbz-col', 'data-kind': sc.kind, inert: under });
  if (sc.kind === 'loading') col.append(h(doc, 'p', { class: 'sbz-sub' }, '불러오는 중입니다.'));
  else if (sc.kind === 'closed') col.append(...headOf(doc, { head: sc.head, sub: sc.say }));
  else {
    col.append(crumbOf(doc, sc, onBack), ...headOf(doc, sc).filter(Boolean));
    const body = sc.kind === 'judging' ? judgingBody(doc, sc) : sc.kind === 'result' ? resultBody(doc, sc) : sc.kind === 'saved' ? savedBody(doc, sc) : sc.kind === 'empty' ? emptyBody(doc, sc) : simpleBody(doc, sc);
    col.append(...body.filter(Boolean));
    if (mentor && ['result', 'saved', 'empty'].includes(sc.kind)) col.append(mentorEntry(doc));
  }
  const live = h(doc, 'p', { class: 'sbz-sr', 'aria-live': 'polite' }, sc.live || '');
  const layers = [sc.consent ? consentOf(doc, sc.consent) : null, sc.settings ? settingsOf(doc, sc.settings) : null].filter(Boolean);
  return [top, col, live, ...layers];
}

export function mountSolioBizplan(host, { api = globalThis.window?.synkDesktop?.solioBizplan || null, mentorApi = globalThis.window?.synkDesktop?.solioMentor || null, onBack = null, onOpenCanon = null, doc = globalThis.document } = {}) {
  host.classList.add('sbz');
  let risen = new Set(), dragDepth = 0, lastKind = '', lastLayer = '', lastLine = null;
  // 사람 멘토 흐름(열렸을 때만). 열린 동안은 이 방의 자리를 그 흐름이 쓴다
  let mentor = null, mentorHost = null;
  function openMentor() {
    if (!mentorApi || mentor) return;
    // 끌어 오던 자국(dragDepth · dragging)이 남은 채 멘토 화면으로 넘어가지 않게 지운다(검수 GA8)
    clearDrag();
    mentorHost = doc.createElement('div');
    mentor = mountSolioMentor(mentorHost, { api: mentorApi, doc, onClose: closeMentor });
    host.scrollTop = 0; paint(); mentor.open();
  }
  // 멘토 흐름을 내리기만 한다(다시 그리지 않음). 방을 닫거나 다시 열거나 첫 화면 카드에서 결과로 올 때 함께 부른다(검수 GA7)
  function dropMentor() { if (!mentor && !mentorHost) return false; mentor?.dispose(); mentor = null; mentorHost = null; lastKind = ''; return true; }
  function closeMentor() { dropMentor(); paint(); host.querySelector('.sbz-h')?.focus?.({ preventScroll: true }); }
  function clearDrag() { dragDepth = 0; host.classList.remove('dragging'); }
  // 장면 열쇠: 장면 종류와 그 결과(읽기) id. 결과 한 장이 다른 계획서의 것으로 바뀌면 다른 장면으로 본다
  const keyOf = sc => sc.kind + ':' + (sc.id || '');
  const room = createSolioBizplanRoom({ api, changed: () => paint() });
  function paint() {
    if (mentorHost) { if (host.firstChild !== mentorHost || host.childNodes.length !== 1) host.replaceChildren(mentorHost); return; }
    const sc = room.scene();
    // 스크롤하는 것은 host(.sbz)다. 같은 장면을 다시 그리면 그 자리를 지키고, 장면이 바뀌면 맨 위에서 시작한다(검수 B3)
    const keep = host.scrollTop;
    // 다시 그려도 초점은 같은 자리(누른 단추, 맨 위 문장)에 둔다. 판이 늦게 와 다시 그릴 때 초점이 body로 빠지지 않게 한다
    const a = doc.activeElement, was = a && a !== host && host.contains(a) ? (a.classList?.contains('sbz-h') ? { head: true } : { act: a.dataset?.act || null, arg: a.dataset?.arg ?? null }) : null;
    host.replaceChildren(...renderSolioBizplan(doc, sc, { onBack, mentor: !!mentorApi, canon: typeof onOpenCanon === 'function' }));
    host.dataset.busy = sc.acting ? 'true' : 'false';
    // 결과는 한 번 올라온다(12초 무대 대신). 움직임을 줄인 설정이면 그대로 둔다
    const t = host.querySelector('.sbz-tally[data-rise]');
    if (t && t.dataset.rise && !risen.has(t.dataset.rise)) { risen.add(t.dataset.rise); t.classList.add('rise'); }
    const layer = sc.consent ? 'consent' : sc.settings ? 'settings' : '';
    // 초점은 단추에 주되 창은 맨 위부터 보인다. 단추까지 내려가면 보낼 파일이 많을 때 시작하지 못한 까닭이 위로 밀려난다(2026-12-26)
    if (layer && layer !== lastLayer) host.querySelector('[data-first]')?.focus?.({ preventScroll: true });
    // 장면이 바뀌면 맨 위 문장으로 초점을 옮긴다. 다만 초점이 사무실 하위 탭 줄 안에 있으면 뺏지 않는다(찾기 팔레트 등에서 열었을 때는 제목으로 옮긴다 · GPT 검수 GA2)
    else if (keyOf(sc) !== lastKind && lastKind) { host.scrollTop = 0; if (!a?.closest?.('[data-office-subnav]')) host.querySelector('.sbz-h')?.focus?.({ preventScroll: true }); }
    else if (was) {
      const same = was.act ? [...host.querySelectorAll('[data-act]')].find(b => b.dataset.act === was.act && (b.dataset.arg ?? null) === was.arg) : null;
      (same || host.querySelector('.sbz-h'))?.focus?.({ preventScroll: true });
    }
    if (keep && keyOf(sc) === lastKind && host.scrollTop !== keep) host.scrollTop = keep;
    // 첫 화면 카드에서 온 줄(focus)은 그 줄이 처음 그려질 때 한 번 방 안에서 보이는 자리로 내린다. 방 밖(앱 화면)은 움직이지 않는다
    const line = room.ui.focus, on = line ? host.querySelector('.sbz-human li.on') : null;
    if (line !== lastLine && on) {
      lastLine = line;
      const top = on.getBoundingClientRect().top - host.getBoundingClientRect().top;
      if (top < 0 || top > host.clientHeight * 0.66) host.scrollTop = Math.max(0, host.scrollTop + top - Math.round(host.clientHeight / 3));
    } else if (!line) lastLine = null;
    lastKind = keyOf(sc); lastLayer = layer;
  }
  const onClick = e => {
    if (mentorHost?.contains(e.target)) return;
    const b = e.target?.closest?.('[data-act]');
    if (!b || !host.contains(b) || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'leave') { onBack?.(); return; }
    if (act === 'open-canon') { onOpenCanon?.(); return; }
    if (act === 'mentor-open') { openMentor(); return; }
    void room.act(act, b.dataset.arg);
  };
  const onKey = e => {
    if (e.key !== 'Escape' || mentorHost) return;
    const sc = room.scene();
    // 닫은 Esc는 여기서 끝낸다. 바깥 화면(솔리오 얼굴)이 같은 Esc로 다른 것을 닫지 않게 한다
    if (sc.settings) { e.preventDefault(); void room.act('settings-close'); } else if (sc.consent) { e.preventDefault(); void room.act('cancel'); }
  };
  const isFiles = e => Array.from(e.dataTransfer?.types || []).includes('Files');
  // 멘토 화면이 열린 동안은 이 방이 파일을 받지 않는다. 끌어 오기를 세지도, 「놓으세요」 자국을 붙이지도 않는다(검수 GA8)
  const onDragEnter = e => { if (!isFiles(e) || mentorHost) return; e.preventDefault(); dragDepth++; host.classList.add('dragging'); };
  const onDragOver = e => { if (!isFiles(e) || mentorHost) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };
  const onDragLeave = e => { if (!isFiles(e)) return; if (mentorHost) { clearDrag(); return; } dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) host.classList.remove('dragging'); };
  const onDrop = e => { if (!isFiles(e)) return; if (mentorHost) { clearDrag(); return; } e.preventDefault(); clearDrag(); void room.drop(e.dataTransfer.files); };
  host.addEventListener('click', onClick); host.addEventListener('keydown', onKey);
  host.addEventListener('dragenter', onDragEnter); host.addEventListener('dragover', onDragOver); host.addEventListener('dragleave', onDragLeave); host.addEventListener('drop', onDrop);
  paint();
  return {
    room,
    // 멘토 화면이 열려 있었으면 내리고 사업계획서 본 화면을 바로 그린다(검수 GA7)
    open() { dropMentor(); room.open(); paint(); },
    close() { const dropped = dropMentor(); clearDrag(); room.close(); if (dropped) paint(); },
    // 첫 화면 카드에서 온 줄: 멘토 화면이 떠 있어도 내리고 카드가 가리킨 결과를 보인다. room.focus가 바로 다시 그린다(검수 GA7)
    focus(key) { dropMentor(); lastLine = null; room.focus(key); },
    dispose() { dropMentor(); room.close(); host.removeEventListener('click', onClick); host.removeEventListener('keydown', onKey); host.removeEventListener('dragenter', onDragEnter); host.removeEventListener('dragover', onDragOver); host.removeEventListener('dragleave', onDragLeave); host.removeEventListener('drop', onDrop); host.replaceChildren(); host.classList.remove('sbz'); },
  };
}
