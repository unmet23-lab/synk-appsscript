/* 솔리오 「디자인실」 다섯 방의 화면(docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md 2.2절, 3절).
   mountSolioDesign(host, { canonApi, designApi, onNav, onOpenBizplan }): host 안에 방을 세운다. show(room)로 방을 고르고, hide()로 접고, dispose()로 걷는다.
   장면은 solio-design-model.mjs가 짓고, 이 파일은 그리기와 본체 부르기만 한다.
   글은 모두 textContent로만 넣는다. 시안 HTML은 sandbox="" referrerpolicy="no-referrer" iframe의 srcdoc으로만 보인다.
   한 화면에 채운 주 단추는 하나다. 고르는 줄은 젤리 탭(sdz-seg)이다. 모양은 solio-design.css */
import {
  DESIGN_ROOMS, designRoomOf, studioScene, generateRequest, STUDIO_UI,
  canonScene, CANON_UI, normalizeCanon, setCanonField, canonDirty, normalizeSuggestions, normalizeQuestions, applySuggestions,
  brandScene, brandConfirmRequest, BRAND_UI, isHex,
  refsScene, toggleRef, refUrlOk,
  mcpScene, bridgeState, failText, MICRO, CANON_TEXT, STUDIO_TEXT, BRAND_TEXT, REFS_TEXT, MCP_TEXT, studioDrafts,
} from './solio-design-model.mjs';

function h(doc, tag, attrs = {}, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false && kid !== '') el.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return el;
}
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
/* 짧은 지문(같은 시안 HTML이면 같은 미리보기를 다시 세우지 않는다) */
function hash(s) { let x = 5381; const t = String(s || ''); for (let i = 0; i < t.length; i++) x = ((x << 5) + x + t.charCodeAt(i)) | 0; return (x >>> 0).toString(36) + ':' + t.length; }
const timeText = at => {
  const n = Number(at);
  if (!Number.isFinite(n) || n <= 0) return '';
  const d = new Date(n);
  const p = v => String(v).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const durationText = ms => {
  if (ms == null) return '';
  if (ms < 100) return '0.1초 미만';
  if (ms < 10000) return `${(ms / 1000).toFixed(1)}초`;
  return `${Math.round(ms / 1000)}초`;
};

export function mountSolioDesign(host, {
  canonApi = globalThis.window?.synkDesktop?.solioCanon || null,
  designApi = globalThis.window?.synkDesktop?.solioDesign || null,
  onNav = null, onOpenBizplan = null, doc = globalThis.document, clipboard = null,
} = {}) {
  const clip = () => clipboard || globalThis.navigator?.clipboard || null;
  host.classList.add('sdz-host');
  let disposed = false, shown = false, wasHidden = false, room = 'design-studio', gen = 0, activeMember = null;
  const canon = { snap: null, loading: false, queued: false, stale: false, promise: null, draft: null, editBase: null, ui: { ...CANON_UI, guided: false }, busy: false };
  const design = { snap: null, loading: false, queued: false, stale: false, promise: null, sessionStamp: null };
  let studioUi = { ...STUDIO_UI };
  let brandUi = { ...BRAND_UI };
  const refsUi = { url: '', label: '', busy: false };
  const roomBusy = { 'design-studio': false, 'design-brand': false, 'design-refs': false, 'design-mcp': false };
  let studioBusyKind = null;
  const notes = { 'design-studio': '', 'design-brand': '', 'design-refs': '', 'design-mcp': '' };
  const offs = [];
  const AUTH_FAIL = new Set(['UNAUTHENTICATED', 'SIGNED_OUT', 'AUTH_CHANGED', 'FORBIDDEN', 'NO_SESSION', 'SIGN_IN_REQUIRED']);
  const isAuthFail = r => isObj(r) && r.ok === false && (r.authenticated === false || AUTH_FAIL.has(r.code));
  const snapMember = r => {
    if (!isObj(r) || r.ok === false) return null;
    const raw = r.accountKey ?? r.memberId ?? r.subjectHash;
    return typeof raw === 'string' && raw ? raw : null;
  };
  let pvKey = '';
  function resetMemberState({ fail = false } = {}) {
    canon.snap = fail ? { ok: false } : null;
    design.snap = fail ? { ok: false } : null;
    design.sessionStamp = null;
    canon.draft = null; canon.editBase = null; canon.editStamp = null; canon.ui = { ...CANON_UI, guided: false }; canon.busy = false;
    studioUi = { ...STUDIO_UI };
    brandUi = { ...BRAND_UI };
    refsUi.url = ''; refsUi.label = ''; refsUi.busy = false;
    for (const k of Object.keys(roomBusy)) roomBusy[k] = false;
    studioBusyKind = null;
    for (const k of Object.keys(notes)) notes[k] = '';
    pvKey = '';
    if (fail) activeMember = null;
  }

  /* ── 본체 부르기 ── */
  async function call(api, method, args) {
    if (!api || typeof api[method] !== 'function') return { ok: false, code: 'UNAVAILABLE' };
    try { const r = await api[method](args); return isObj(r) ? r : { ok: r !== false }; } catch { return { ok: false, code: 'FAILED' }; }
  }
  function takeCanon(snap, { force = false } = {}) {
    if (!isObj(snap)) return;
    canon.snap = { ...(canon.snap || {}), ...snap };
    const latest = normalizeCanon(snap.canon ?? canon.snap.canon);
    // 고치던 것이 없으면 새 판을 그대로 받는다. 고치던 것이 있으면 손님의 글을 지키고, 저장 때 버전 충돌로 알린다
    if (force || !canon.draft || !canon.editBase || !canonDirty(canon.editBase, canon.draft)) {
      canon.draft = latest;
      canon.editBase = latest;
      const st = typeof snap.sessionStamp === 'string' ? snap.sessionStamp : (typeof canon.snap?.sessionStamp === 'string' ? canon.snap.sessionStamp : null);
      if (st || force) canon.editStamp = st;
    }
  }
  async function loadCanon() {
    if (!canonApi || disposed) return;
    if (canon.loading) { canon.queued = true; return canon.promise; }
    canon.loading = true;
    const my = gen;
    const run = (async () => {
      try {
        do {
          canon.queued = false;
          const r = await call(canonApi, 'snapshot');
          if (disposed || my !== gen) return;
          if (isAuthFail(r)) {
            resetMemberState({ fail: true });
          } else if (r.ok !== false) {
            const member = snapMember(r);
            let switched = false;
            if (member) {
              if (activeMember && activeMember !== member) { resetMemberState(); switched = true; }
              activeMember = member;
            }
            takeCanon(r, { force: switched });
          } else {
            canon.snap = canon.snap || { ok: false };
          }
          paint();
        } while (!disposed && my === gen && canon.queued);
      } finally {
        if (my === gen) { canon.loading = false; canon.promise = null; }
      }
    })();
    canon.promise = run;
    return run;
  }
  async function loadDesign() {
    if (!designApi || disposed) return;
    if (design.loading) { design.queued = true; return design.promise; }
    design.loading = true;
    const my = gen;
    const run = (async () => {
      try {
        do {
          design.queued = false;
          const r = await call(designApi, 'snapshot');
          if (disposed || my !== gen) return;
          if (isAuthFail(r)) {
            resetMemberState({ fail: true });
          } else if (r.ok !== false) {
            const member = snapMember(r);
            let switched = false;
            if (member) {
              if (activeMember && activeMember !== member) { resetMemberState(); switched = true; }
              activeMember = member;
            }
            design.snap = r;
            if (typeof r.sessionStamp === 'string' && r.sessionStamp) design.sessionStamp = r.sessionStamp;
          } else {
            design.snap = design.snap || { ok: false };
          }
          paint();
        } while (!disposed && my === gen && design.queued);
      } finally {
        if (my === gen) { design.loading = false; design.promise = null; }
      }
    })();
    design.promise = run;
    return run;
  }
  if (typeof canonApi?.onChanged === 'function') { try { const off = canonApi.onChanged(() => { if (disposed) return; if (shown) void loadCanon(); else canon.stale = true; }); if (typeof off === 'function') offs.push(off); } catch { /* 알림이 없어도 연다 */ } }
  if (typeof designApi?.onChanged === 'function') { try { const off = designApi.onChanged(() => { if (disposed) return; if (shown) void loadDesign(); else design.stale = true; }); if (typeof off === 'function') offs.push(off); } catch { /* 알림이 없어도 연다 */ } }

  /* ── 작은 그리기 도우미 ── */
  const btn = (label, act, arg = null, { cls = 'sdz-btn', disabled = false, k = null, extra = {} } = {}) =>
    h(doc, 'button', { type: 'button', class: cls, 'data-act': act, 'data-arg': arg, 'data-k': k || `${act}:${arg ?? ''}`, disabled: disabled || null, ...extra }, label);
  const main = (label, act, arg = null, opts = {}) => btn(label, act, arg, { ...opts, cls: 'sdz-btn sdz-main' });
  /* 젤리 탭: 고르는 줄 */
  const seg = (label, act, items, { k = act } = {}) => {
    const anyOn = items.some(it => it.on);
    return h(doc, 'div', { class: 'sdz-seg', role: 'radiogroup', 'aria-label': label },
      items.map((it, i) => h(doc, 'button', { type: 'button', role: 'radio', 'aria-checked': it.on ? 'true' : 'false', class: 'sdz-seg-b', 'data-act': act, 'data-arg': it.key, 'data-k': `${k}:${it.key}`, tabindex: it.on || (!anyOn && i === 0) ? '0' : '-1', disabled: it.disabled ? true : null }, it.label)));
  };
  const sw = (on, act, arg, label, disabled = false) => h(doc, 'button', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', class: 'sdz-switch', 'data-act': act, 'data-arg': arg, 'data-k': `${act}:${arg}`, 'aria-label': label, disabled: disabled || null }, h(doc, 'i', { 'aria-hidden': 'true' }));
  const head = (title, sub = '') => h(doc, 'header', { class: 'sdz-head' }, h(doc, 'h1', { class: 'sdz-title', tabindex: '-1', 'data-k': 'title' }, title), sub ? h(doc, 'p', { class: 'sdz-sub' }, sub) : null);
  const note = (text, cls = 'sdz-note', role = 'status') => (text ? h(doc, 'p', { class: cls, role }, text) : null);
  const loadingBody = () => [h(doc, 'p', { class: 'sdz-sub', role: 'status' }, MICRO.loading)];
  const unavailableBody = () => [h(doc, 'p', { class: 'sdz-sub', role: 'status' }, MICRO.unavailable)];
  const errorBody = (snap, actName) => [
    h(doc, 'p', { class: 'sdz-note sdz-warn', role: 'alert' }, failText(snap, { context: actName === 'retry-canon' ? 'canon' : 'design' }) || MICRO.failed),
    h(doc, 'div', { class: 'sdz-row sdz-acts' }, btn(MICRO.reloadLatest, actName)),
  ];

  /* ── 디자인 스튜디오 ── */
  // 미리보기는 같은 시안이면 다시 세우지 않는다(iframe을 옮기거나 다시 넣으면 문서가 새로 읽힌다)
  const studioRoot = h(doc, 'div', { class: 'sdz sdz-studio', 'data-design-room': 'design-studio' });
  const studioTop = h(doc, 'div', { class: 'sdz-part' });
  const studioPv = h(doc, 'div', { class: 'sdz-pv', 'data-compare': 'side', 'data-device': 'desktop' });
  const studioBot = h(doc, 'div', { class: 'sdz-part' });
  studioRoot.append(studioTop, studioPv, studioBot);
  function frame(d) {
    const box = h(doc, 'div', { class: 'sdz-frame' });
    const fr = doc.createElement('iframe');
    // 막는 속성을 먼저 걸고 문서를 넣는다. sandbox=""는 스크립트, 같은 출처, 양식, 팝업을 모두 막는다
    fr.setAttribute('sandbox', '');
    fr.setAttribute('referrerpolicy', 'no-referrer');
    fr.setAttribute('loading', 'lazy');
    fr.setAttribute('title', d.label);
    fr.setAttribute('tabindex', '-1');
    fr.setAttribute('srcdoc', d.html);
    box.append(fr);
    return box;
  }
  function draftCard(d, sc) {
    const badge = d.badge;
    return h(doc, 'section', { class: 'sdz-draft' + (d.selected ? ' on' : ''), 'data-draft': d.letter, 'aria-label': d.label },
      h(doc, 'div', { class: 'sdz-draft-top' },
        h(doc, 'b', { class: 'sdz-draft-n' }, d.label),
        badge ? h(doc, 'span', { class: 'sdz-badge' }, h(doc, 'span', { class: 'sdz-num' }, badge.text), badge.mode ? h(doc, 'span', { class: 'sdz-badge-m' }, badge.mode) : null) : null),
      d.html ? frame(d) : null,
      d.imageNote ? h(doc, 'p', { class: 'sdz-fine' }, d.imageNote) : null,
      h(doc, 'div', { class: 'sdz-row sdz-draft-acts' },
        d.selected ? null : btn(sc.pickLabel, 'studio-pick', d.id, { extra: { 'data-lock': '' } }),
        d.selected ? btn(sc.saveHtml, 'studio-save-html', d.revisionId, { extra: { 'data-lock': '' } }) : null,
        d.selected ? btn(sc.copyReact, 'studio-copy-react', d.revisionId, { extra: { 'data-lock': '' } }) : null,
        btn(sc.copyHtml, 'studio-copy-html', d.id)));
  }
  function paintStudio() {
    const sn = design.snap;
    const stState = bridgeState({ api: designApi, snap: sn, loading: design.loading });
    if (stState === 'unavailable') { studioTop.replaceChildren(head(STUDIO_TEXT.title), ...unavailableBody()); studioPv.replaceChildren(); studioBot.replaceChildren(); pvKey = ''; return; }
    if (stState === 'loading') { studioTop.replaceChildren(head(STUDIO_TEXT.title), ...loadingBody()); studioPv.replaceChildren(); studioBot.replaceChildren(); pvKey = ''; return; }
    if (stState === 'error') { studioTop.replaceChildren(head(STUDIO_TEXT.title), ...errorBody(sn, 'retry-design')); studioPv.replaceChildren(); studioBot.replaceChildren(); pvKey = ''; return; }
    const sc = studioScene(sn, { ...studioUi, busy: roomBusy['design-studio'], busyKind: studioBusyKind });
    const band = sc.band;
    studioTop.replaceChildren(...[
      head(sc.title),
      h(doc, 'div', { class: 'sdz-band' + (band.ready ? ' ready' : '') },
        h(doc, 'p', { class: 'sdz-band-t' }, band.label, band.ready && band.pctText ? h(doc, 'span', { class: 'sdz-num sdz-band-n' }, band.pctText) : null),
        btn(band.action, 'nav', 'design-canon')),
      seg(MICRO.ariaFormat, 'studio-format', sc.formats),
      h(doc, 'label', { class: 'sdz-field' },
        h(doc, 'span', { class: 'sdz-label' }, sc.brief.label),
        h(doc, 'textarea', { class: 'sdz-input sdz-brief', rows: '3', maxlength: '2000', placeholder: sc.brief.hint, 'data-field': 'studio-brief', 'data-k': 'studio-brief' })),
      h(doc, 'ul', { class: 'sdz-toggles' }, sc.toggles.map(t => h(doc, 'li', { class: 'sdz-toggle' },
        h(doc, 'div', {}, h(doc, 'p', { class: 'sdz-toggle-n' }, t.name), h(doc, 'p', { class: 'sdz-fine' }, t.desc)),
        sw(t.on, 'studio-toggle', t.key, t.name)))),
      h(doc, 'div', { class: 'sdz-run' },
        main(sc.main.label, 'studio-generate', null, { disabled: sc.main.disabled }),
        h(doc, 'p', { class: 'sdz-route', 'data-mode': sc.runtime.mode }, sc.runtime.text)),
      note(sc.progress, 'sdz-note sdz-progress'),
      note(sc.error, 'sdz-note sdz-warn', 'alert'),
      note(notes['design-studio']),
      sc.hasDrafts ? h(doc, 'div', { class: 'sdz-row sdz-pv-bar' }, seg(MICRO.ariaCompare, 'studio-compare', sc.compare), seg(MICRO.ariaDevice, 'studio-device', sc.devices)) : null,
    ].filter(Boolean));
    // 요청 글은 그리는 값으로 다시 넣는다(속성이 아니라 값이다)
    const brief = studioTop.querySelector('[data-field="studio-brief"]');
    if (brief) brief.value = sc.brief.value;
    const key = JSON.stringify(sc.drafts.map(d => [d.id, d.revisionId, d.selected, hash(d.html), d.badge?.text || '', d.badge?.mode || '', d.imageNote]));
    if (key !== pvKey) {
      pvKey = key;
      const labels = { pickLabel: STUDIO_TEXT.pick, saveHtml: STUDIO_TEXT.saveHtml, copyReact: STUDIO_TEXT.copyReact, copyHtml: STUDIO_TEXT.copyHtml };
      studioPv.replaceChildren(...sc.drafts.map(d => draftCard(d, labels)));
    }
    studioPv.hidden = !sc.hasDrafts;
    if (studioPv.dataset.compare !== sc.compareOn) studioPv.dataset.compare = sc.compareOn;
    if (studioPv.dataset.device !== sc.device) studioPv.dataset.device = sc.device;
    for (const b of studioPv.querySelectorAll('[data-lock]')) b.disabled = sc.main.busy;
    const sel = sc.selected;
    studioBot.replaceChildren(...(sel ? [h(doc, 'div', { class: 'sdz-revise' },
      h(doc, 'label', { class: 'sdz-field' },
        h(doc, 'span', { class: 'sdz-label' }, sel.label),
        h(doc, 'textarea', { class: 'sdz-input', rows: '2', maxlength: '2000', placeholder: sc.revise.hint, 'data-field': 'studio-revise', 'data-k': 'studio-revise' })),
      h(doc, 'div', { class: 'sdz-row' },
        btn(sc.revise.label, 'studio-revise', sel.revisionId, { disabled: sc.revise.disabled }),
        sc.undo ? btn(sc.undo.label, 'studio-undo', sc.undo.revisionId, { cls: 'sdz-text', disabled: sc.main.busy }) : null))] : []));
    const rv = studioBot.querySelector('[data-field="studio-revise"]');
    if (rv) rv.value = sc.revise.value;
    fitFrames();
  }
  /* 시안은 실제 폭(데스크톱 1280, 모바일 390)으로 그리고 칸에 맞게 줄여 보인다 */
  function fitFrames() {
    for (const box of studioPv.querySelectorAll('.sdz-frame')) {
      const w = box.clientWidth || 0;
      const base = studioPv.dataset.device === 'mobile' ? 390 : 1280;
      const s = w > 0 ? Math.min(1, w / base) : 1;
      const v = String(Math.round(s * 1000) / 1000);
      if (box.style?.getPropertyValue?.('--s') !== v) box.style?.setProperty?.('--s', v);
    }
  }
  let ro = null;
  if (typeof globalThis.ResizeObserver === 'function') { try { ro = new globalThis.ResizeObserver(() => { if (!disposed) fitFrames(); }); ro.observe(studioPv); } catch { ro = null; } }

  /* ── 사업계획서 정본 ── */
  function canonField(fl) {
    const id = 'sdz-f-' + fl.key;
    const label = h(doc, 'label', { class: 'sdz-label' + (fl.missing ? ' missing' : ''), for: id }, fl.label);
    let input;
    if (fl.kind === 'stage') return h(doc, 'div', { class: 'sdz-field sdz-field-wide' }, h(doc, 'span', { class: 'sdz-label' }, fl.label), seg(fl.label, 'canon-stage', fl.options));
    if (fl.kind === 'text') input = h(doc, 'textarea', { id, class: 'sdz-input', rows: '3', maxlength: String(fl.max), 'data-field': 'canon', 'data-path': fl.path, 'data-k': 'canon:' + fl.key });
    else input = h(doc, 'input', { id, type: 'text', class: 'sdz-input', maxlength: fl.kind === 'words' ? '400' : String(fl.max), placeholder: fl.hint || null, 'data-field': 'canon', 'data-path': fl.path, 'data-k': 'canon:' + fl.key });
    input.value = fl.value;
    return h(doc, 'div', { class: 'sdz-field' + (fl.kind === 'text' ? ' sdz-field-wide' : '') }, label, input);
  }
  function paintCanon() {
    const stState = bridgeState({ api: canonApi, snap: canon.snap, loading: canon.loading });
    if (stState === 'unavailable') return [head(CANON_TEXT.title, CANON_TEXT.sub), ...unavailableBody()];
    if (stState === 'loading') return [head(CANON_TEXT.title, CANON_TEXT.sub), ...loadingBody()];
    if (stState === 'error') return [head(CANON_TEXT.title, CANON_TEXT.sub), ...errorBody(canon.snap, 'retry-canon')];
    const sc = canonScene({ ...canon.snap, canon: canon.editBase }, canon.draft, { ...canon.ui, busy: canon.busy });
    const a = sc.actions, r = sc.readiness;
    const out = [head(sc.title, sc.sub)];
    out.push(h(doc, 'div', { class: 'sdz-gauge' },
      h(doc, 'p', { class: 'sdz-gauge-t' }, h(doc, 'span', { class: 'sdz-num' }, r.pctText), r.missingText ? h(doc, 'span', { class: 'sdz-gauge-m' }, r.missingText) : null),
      h(doc, 'div', { class: 'sdz-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(r.score), 'aria-label': r.pctText }, h(doc, 'i', { style: `width:${r.score}%` }))));
    if (sc.weak.length) out.push(h(doc, 'ul', { class: 'sdz-weak', 'aria-label': MICRO.ariaWeak }, sc.weak.map(w => h(doc, 'li', { 'data-mark': w.mark },
      h(doc, 'span', { class: 'sdz-mark', 'aria-hidden': 'true' }, w.mark === 'x' ? '✕' : '△'), h(doc, 'b', {}, w.label), w.why ? h(doc, 'span', { class: 'sdz-fine' }, w.why) : null))));
    if (sc.conflict) out.push(h(doc, 'div', { class: 'sdz-alert', role: 'alert' }, h(doc, 'p', {}, sc.conflict.text), btn(sc.conflict.action, 'canon-reload')));
    out.push(note(sc.notice), note(sc.error, 'sdz-note sdz-warn', 'alert'));
    out.push(h(doc, 'div', { class: 'sdz-tools' },
      h(doc, 'div', { class: 'sdz-tool' }, btn(a.importPlan.label, 'canon-import', null, { disabled: a.importPlan.disabled }), seg(MICRO.ariaMerge, 'canon-mode', a.modes)),
      h(doc, 'div', { class: 'sdz-tool' }, btn(a.guide.label, 'canon-guide', null, { disabled: a.guide.disabled })),
      h(doc, 'div', { class: 'sdz-tool' }, btn(a.strengthen.label, 'canon-strengthen', null, { disabled: a.strengthen.disabled }),
        h(doc, 'select', { class: 'sdz-select', 'aria-label': a.strengthen.label, 'data-field': 'canon-section', 'data-k': 'canon-section' },
          a.strengthen.sections.map(s => h(doc, 'option', { value: s.key, selected: s.on ? true : null }, s.label)))),
      h(doc, 'div', { class: 'sdz-tool' }, btn(a.rejudge.label, 'canon-rejudge', null, { disabled: a.rejudge.disabled })),
      h(doc, 'div', { class: 'sdz-tool sdz-tool-end' },
        btn(a.revert.label, 'canon-history', null, { cls: 'sdz-text', disabled: a.revert.disabled, extra: { 'aria-expanded': a.revert.open ? 'true' : 'false' } }),
        btn(a.markdown.label, 'canon-markdown', null, { cls: 'sdz-text', disabled: a.markdown.disabled }),
        main(a.save.label, 'canon-save', null, { disabled: a.save.disabled }))));
    const sel = out.at(-1).querySelector('[data-field="canon-section"]');
    if (sel) sel.value = a.strengthen.sections.find(s => s.on)?.key || 'all';
    if (a.revert.open && sc.history.length) out.push(h(doc, 'ol', { class: 'sdz-history' }, sc.history.map(x => h(doc, 'li', {},
      btn([x.version != null ? `${x.version}${MICRO.history}` : MICRO.history, ' ', h(doc, 'span', { class: 'sdz-num' }, timeText(x.at))], 'canon-revert', x.id, { cls: 'sdz-text', disabled: canon.busy })))));
    if (sc.proposal) {
      const p = sc.proposal;
      out.push(h(doc, 'section', { class: 'sdz-proposal', 'aria-label': p.title },
        h(doc, 'h2', { class: 'sdz-h2' }, p.title),
        p.summary ? h(doc, 'p', { class: 'sdz-sub' }, p.summary) : null,
        h(doc, 'ul', { class: 'sdz-prop-rows' }, p.rows.map(row => h(doc, 'li', { class: 'sdz-prop' },
          h(doc, 'div', {}, h(doc, 'p', { class: 'sdz-label' }, row.label), h(doc, 'p', { class: 'sdz-prop-v' }, row.value), row.why ? h(doc, 'p', { class: 'sdz-fine' }, row.why) : null),
          sw(row.on, 'canon-prop-toggle', row.key, row.label)))),
        p.questions.length ? h(doc, 'div', { class: 'sdz-q' }, h(doc, 'p', { class: 'sdz-label' }, p.questionsTitle), h(doc, 'ul', {}, p.questions.map(q => h(doc, 'li', {}, q)))) : null,
        h(doc, 'p', { class: 'sdz-fine' }, p.note),
        h(doc, 'div', { class: 'sdz-row' }, btn(p.apply, 'canon-prop-apply', null, { disabled: !p.rows.some(x => x.on) }), btn(p.close, 'canon-prop-close', null, { cls: 'sdz-text' }))));
    }
    for (const s of sc.sections) out.push(h(doc, 'section', { class: 'sdz-sec', 'aria-label': s.title },
      h(doc, 'h2', { class: 'sdz-h2' }, s.title),
      h(doc, 'div', { class: 'sdz-grid' }, s.fields.map(canonField))));
    return out;
  }

  /* ── 브랜드 키트 ── */
  const ROLE_KO = Object.freeze({ primary: '주 색', secondary: '보조', accent: '강조', surface: '바탕', bg: '바탕', background: '바탕', ink: '글자', text: '글자', muted: '흐린 글자', border: '선' });
  const roleLabel = r => ROLE_KO[String(r || '').toLowerCase()] || r;
  const swatch = (p, k) => h(doc, 'span', { class: 'sdz-chip', 'data-k': k || null }, h(doc, 'i', { style: `background:${isHex(p.hex) ? p.hex : 'transparent'}`, 'aria-hidden': 'true' }), h(doc, 'span', { class: 'sdz-num' }, p.hex.toUpperCase()), p.role ? h(doc, 'small', {}, roleLabel(p.role)) : null);
  function paintBrand() {
    const stState = bridgeState({ api: designApi, snap: design.snap, loading: design.loading });
    if (stState === 'unavailable') return [head(BRAND_TEXT.title), ...unavailableBody()];
    if (stState === 'loading') return [head(BRAND_TEXT.title), ...loadingBody()];
    if (stState === 'error') return [head(BRAND_TEXT.title), ...errorBody(design.snap, 'retry-design')];
    const sc = brandScene(design.snap, { ...brandUi, busy: roomBusy['design-brand'] });
    const out = [head(sc.title)];
    if (sc.needsCanon) {
      out.push(h(doc, 'div', { class: 'sdz-band' },
        h(doc, 'p', { class: 'sdz-band-t' }, sc.band.label),
        btn(sc.band.action, 'nav', 'design-canon')));
    }
    out.push(h(doc, 'div', { class: 'sdz-row sdz-acts' },
      sc.generate.main ? main(sc.generate.label, 'brand-generate', null, { disabled: sc.generate.disabled }) : btn(sc.generate.label, 'brand-generate', null, { disabled: sc.generate.disabled }),
      sc.importOffice ? btn(sc.importOffice.label, 'brand-import', null, { cls: 'sdz-text', disabled: sc.importOffice.disabled }) : null,
      sc.confirm ? main(sc.confirm.label, 'brand-confirm', null, { disabled: sc.confirm.disabled }) : null));
    out.push(note(notes['design-brand']), note(sc.error, 'sdz-note sdz-warn', 'alert'));
    if (sc.kit) out.push(h(doc, 'section', { class: 'sdz-kit', 'aria-label': sc.kit.name || sc.title },
      h(doc, 'div', { class: 'sdz-chips' }, sc.kit.palette.map(p => swatch(p))),
      h(doc, 'p', { class: 'sdz-kit-line' }, [sc.kit.name, sc.kit.fonts.heading, sc.kit.fonts.body].filter(Boolean).join(', ')),
      sc.kit.slogan ? h(doc, 'p', { class: 'sdz-slogan' }, sc.kit.slogan) : null,
      sc.kit.grade ? h(doc, 'p', { class: 'sdz-grade', 'data-ok': sc.kit.grade.ok ? '1' : '0' }, sc.kit.grade.text, ' ', h(doc, 'span', { class: 'sdz-num' }, `${sc.kit.ratio}:1`)) : null,
      h(doc, 'p', { class: 'sdz-fine' }, sc.kit.note)));
    if (sc.options.length) {
      const anyPick = sc.options.some(o => o.on);
      out.push(h(doc, 'div', { class: 'sdz-options', role: 'radiogroup', 'aria-label': sc.confirm?.label || sc.title }, sc.options.map((o, i) => h(doc, 'button', {
        type: 'button', role: 'radio', 'aria-checked': o.on ? 'true' : 'false', class: 'sdz-option' + (o.on ? ' on' : ''), 'data-act': 'brand-pick', 'data-arg': o.id, 'data-k': 'brand-pick:' + o.id, tabindex: o.on || (!anyPick && i === 0) ? '0' : '-1' },
      h(doc, 'span', { class: 'sdz-option-n' }, o.label, o.name ? h(doc, 'small', {}, o.name) : null),
      h(doc, 'span', { class: 'sdz-chips' }, o.palette.map(p => swatch(p))),
      o.grade ? h(doc, 'span', { class: 'sdz-grade', 'data-ok': o.grade.ok ? '1' : '0' }, o.grade.text, ' ', h(doc, 'span', { class: 'sdz-num' }, `${o.ratio}:1`)) : null,
      o.fonts.heading || o.fonts.body ? h(doc, 'span', { class: 'sdz-fine' }, [o.fonts.heading, o.fonts.body].filter(Boolean).join(', ')) : null,
      o.slogan ? h(doc, 'span', { class: 'sdz-slogan' }, o.slogan) : null,
      o.tone ? h(doc, 'span', { class: 'sdz-fine' }, o.tone) : null))));
    }
    const pick = sc.options.find(o => o.on);
    if (pick) {
      const L = sc.editLabels;
      const colors = pick.palette.map((p, i) => {
        const input = h(doc, 'input', { type: 'text', class: 'sdz-input sdz-hex', maxlength: '7', 'aria-label': `${L.color} ${i + 1}`, 'data-field': 'brand-color', 'data-i': String(i), 'data-k': 'brand-color:' + i });
        input.value = p.hex;
        return h(doc, 'span', { class: 'sdz-hex-w' }, h(doc, 'i', { style: `background:${isHex(p.hex) ? p.hex : 'transparent'}`, 'aria-hidden': 'true' }), input);
      });
      const slogan = h(doc, 'input', { type: 'text', class: 'sdz-input', maxlength: '100', 'data-field': 'brand-slogan', 'data-k': 'brand-slogan', id: 'sdz-b-slogan' });
      slogan.value = pick.slogan;
      const tone = h(doc, 'input', { type: 'text', class: 'sdz-input', maxlength: '200', 'data-field': 'brand-tone', 'data-k': 'brand-tone', id: 'sdz-b-tone' });
      tone.value = pick.tone;
      out.push(h(doc, 'section', { class: 'sdz-sec sdz-brand-edit', 'aria-label': pick.label },
        h(doc, 'div', { class: 'sdz-field sdz-field-wide' }, h(doc, 'span', { class: 'sdz-label' }, L.color), h(doc, 'div', { class: 'sdz-hexes' }, colors)),
        h(doc, 'div', { class: 'sdz-field sdz-field-wide' }, h(doc, 'label', { class: 'sdz-label', for: 'sdz-b-slogan' }, L.slogan), slogan),
        h(doc, 'div', { class: 'sdz-field sdz-field-wide' }, h(doc, 'label', { class: 'sdz-label', for: 'sdz-b-tone' }, L.tone), tone)));
    }
    return out;
  }

  /* ── 참고 디자인 ── */
  function refRow(it, { preset = false, own = false, full = false } = {}) {
    const act = preset ? 'refs-preset' : 'refs-toggle';
    const arg = preset ? it.packId || it.id : it.id;
    return h(doc, 'li', { class: 'sdz-ref' + (it.on ? ' on' : '') },
      h(doc, 'button', { type: 'button', class: 'sdz-ref-b', 'data-act': act, 'data-arg': arg, 'data-k': `${act}:${arg}`, 'aria-pressed': it.on ? 'true' : 'false', disabled: !preset && !it.on && full ? true : null },
        h(doc, 'span', { class: 'sdz-ref-t' }, it.label), it.note ? h(doc, 'span', { class: 'sdz-fine' }, it.note) : null,
        it.tags.length ? h(doc, 'span', { class: 'sdz-tags' }, it.tags.join(', ')) : null),
      own ? btn(REFS_TEXT.remove, 'refs-remove', it.id, { cls: 'sdz-text', extra: { 'aria-label': `${it.label} ${REFS_TEXT.remove}` } }) : null);
  }
  function paintRefs() {
    const stState = bridgeState({ api: designApi, snap: design.snap, loading: design.loading });
    if (stState === 'unavailable') return [head(REFS_TEXT.title), ...unavailableBody()];
    if (stState === 'loading') return [head(REFS_TEXT.title), ...loadingBody()];
    if (stState === 'error') return [head(REFS_TEXT.title), ...errorBody(design.snap, 'retry-design')];
    const sc = refsScene(design.snap, { busy: refsUi.busy || roomBusy['design-refs'] });
    const out = [h(doc, 'div', { class: 'sdz-head-row' }, head(sc.title),
      h(doc, 'div', { class: 'sdz-row' }, h(doc, 'span', { class: 'sdz-count sdz-num', 'aria-live': 'polite' }, sc.count.text), main(sc.autoPick.label, 'refs-auto', null, { disabled: sc.autoPick.disabled })))];
    out.push(note(notes['design-refs']), note(sc.error, 'sdz-note sdz-warn', 'alert'));
    for (const s of sc.sections) {
      if (!s.items.length && !s.empty) continue;
      out.push(h(doc, 'section', { class: 'sdz-sec', 'aria-label': s.title }, h(doc, 'h2', { class: 'sdz-h2' }, s.title),
        s.items.length ? h(doc, 'ul', { class: 'sdz-refs' }, s.items.map(it => refRow(it, { preset: s.preset, full: sc.full }))) : h(doc, 'p', { class: 'sdz-fine' }, s.empty)));
    }
    const url = h(doc, 'input', { type: 'url', class: 'sdz-input', id: 'sdz-r-url', placeholder: 'https://', maxlength: '512', 'data-field': 'refs-url', 'data-k': 'refs-url' });
    url.value = refsUi.url;
    const label = h(doc, 'input', { type: 'text', class: 'sdz-input', id: 'sdz-r-label', maxlength: '60', 'data-field': 'refs-label', 'data-k': 'refs-label' });
    label.value = refsUi.label;
    out.push(h(doc, 'section', { class: 'sdz-sec', 'aria-label': sc.own.title }, h(doc, 'h2', { class: 'sdz-h2' }, sc.own.title),
      sc.own.items.length ? h(doc, 'ul', { class: 'sdz-refs' }, sc.own.items.map(it => refRow(it, { own: true, full: sc.full }))) : null,
      h(doc, 'div', { class: 'sdz-add' },
        h(doc, 'div', { class: 'sdz-field' }, h(doc, 'label', { class: 'sdz-label', for: 'sdz-r-url' }, sc.own.urlLabel), url),
        h(doc, 'div', { class: 'sdz-field' }, h(doc, 'label', { class: 'sdz-label', for: 'sdz-r-label' }, sc.own.nameLabel), label),
        btn(sc.own.add, 'refs-add', null, { disabled: sc.own.full || refsUi.busy || !refUrlOk(refsUi.url) }))));
    return out;
  }

  /* ── 외부 도구 연결 ── */
  function paintMcp() {
    const stState = bridgeState({ api: designApi, snap: design.snap, loading: design.loading });
    if (stState === 'unavailable') return [head(MCP_TEXT.title, MCP_TEXT.sub), ...unavailableBody()];
    if (stState === 'loading') return [head(MCP_TEXT.title, MCP_TEXT.sub), ...loadingBody()];
    if (stState === 'error') return [head(MCP_TEXT.title, MCP_TEXT.sub), ...errorBody(design.snap, 'retry-design')];
    const sc = mcpScene(design.snap, { notice: notes['design-mcp'], busy: roomBusy['design-mcp'] });
    const out = [head(sc.title, sc.sub)];
    if (sc.nodeNote) out.push(note(sc.nodeNote, 'sdz-note sdz-warn'));
    out.push(note(sc.notice));
    out.push(h(doc, 'ul', { class: 'sdz-hosts' }, sc.hosts.map(x => h(doc, 'li', { class: 'sdz-host-row', 'data-status': x.status },
      h(doc, 'div', { class: 'sdz-host-n' }, h(doc, 'b', {}, x.label), x.file ? h(doc, 'small', {}, x.file) : null),
      h(doc, 'span', { class: 'sdz-state' }, x.statusText),
      h(doc, 'div', { class: 'sdz-row' }, x.actions.map(a => btn(a.label, a.act, x.id, { cls: a.act === 'mcp-connect' ? 'sdz-btn' : 'sdz-text', disabled: a.disabled === true, extra: { 'aria-label': `${x.label} ${a.label}` } })))))));
    out.push(h(doc, 'div', { class: 'sdz-toggle sdz-toggle-solo' },
      h(doc, 'div', {}, h(doc, 'p', { class: 'sdz-toggle-n' }, sc.allowImages.label), h(doc, 'p', { class: 'sdz-fine' }, sc.allowImages.desc)),
      sw(sc.allowImages.on, 'mcp-images', 'allow', sc.allowImages.label, sc.allowImages.disabled)));
    out.push(h(doc, 'div', { class: 'sdz-row sdz-acts' }, btn(sc.skill.save, 'mcp-skill-save', null, { disabled: sc.skill.disabled }), btn(sc.skill.copy, 'mcp-skill-copy', null, { cls: 'sdz-text', disabled: sc.skill.disabled })));
    const logs = sc.logs;
    out.push(h(doc, 'section', { class: 'sdz-sec', 'aria-label': logs.title }, h(doc, 'h2', { class: 'sdz-h2' }, logs.title),
      logs.rows.length ? h(doc, 'div', { class: 'sdz-table-w' }, h(doc, 'table', { class: 'sdz-table' },
        h(doc, 'thead', {}, h(doc, 'tr', {}, logs.head.map(c => h(doc, 'th', { scope: 'col' }, c)))),
        h(doc, 'tbody', {}, logs.rows.map(l => h(doc, 'tr', { 'data-ok': l.ok ? '1' : '0' },
          h(doc, 'td', { class: 'sdz-num' }, timeText(l.at)), h(doc, 'td', {}, l.host), h(doc, 'td', {}, l.tool), h(doc, 'td', {}, l.format), h(doc, 'td', {}, l.result),
          h(doc, 'td', { class: 'sdz-num' }, durationText(l.ms))))))) : h(doc, 'p', { class: 'sdz-fine' }, logs.empty)));
    return out;
  }

  /* ── 그리기 ── */
  const otherRoot = h(doc, 'div', { class: 'sdz' });
  // 한글을 조합하는 동안 칸을 다시 세우면 조합이 끊긴다. 조합이 끝난 뒤에 한 번 그린다
  let composing = false, pending = false;
  function paint() {
    if (disposed || !shown) return;
    if (composing) { pending = true; return; }
    pending = false;
    // 다시 그려도 초점과 글자 자리를 지킨다
    const a = doc.activeElement;
    const was = a && host.contains(a) && a.dataset?.k ? { k: a.dataset.k, s: a.selectionStart, e: a.selectionEnd } : null;
    if (room === 'design-studio') {
      if (host.firstChild !== studioRoot || host.childNodes.length !== 1) host.replaceChildren(studioRoot);
      paintStudio();
    } else {
      otherRoot.dataset.designRoom = room;
      otherRoot.className = 'sdz sdz-room-' + room.slice(7);
      const parts = room === 'design-canon' ? paintCanon() : room === 'design-brand' ? paintBrand() : room === 'design-refs' ? paintRefs() : paintMcp();
      otherRoot.replaceChildren(...parts.filter(Boolean));
      if (host.firstChild !== otherRoot || host.childNodes.length !== 1) host.replaceChildren(otherRoot);
    }
    host.dataset.designRoom = room;
    if (was) {
      const el = [...host.querySelectorAll('[data-k]')].find(x => x.dataset.k === was.k);
      if (el && el !== doc.activeElement && !el.disabled) {
        try { el.focus({ preventScroll: true }); } catch { /* 초점을 못 받는 칸이다 */ }
        if (typeof was.s === 'number' && typeof el.setSelectionRange === 'function') { try { el.setSelectionRange(was.s, was.e); } catch { /* 글자 자리가 없는 칸이다 */ } }
      } else if (!el || el.disabled) {
        // CC5: 누른 단추가 잠기거나 사라지면 문서 맨 위(body)로 떨어지지 않게 방 제목으로 초점을 지킨다
        const fallback = host.querySelector('.sdz-title');
        if (fallback && fallback !== doc.activeElement) { try { fallback.focus({ preventScroll: true }); } catch { /* 초점을 못 받는 칸이다 */ } }
      }
    }
  }

  /* ── 동작 ── */
  async function copyText(text, roomKey) {
    const c = clip();
    let ok = false;
    if (c && typeof c.writeText === 'function' && text) { try { await c.writeText(String(text)); ok = true; } catch { ok = false; } }
    notes[roomKey] = ok ? MICRO.copied : MICRO.failed;
    paint();
  }
  const studioOf = () => design.snap?.studio || {};
  function draftById(id) { return (studioOf().activeRun?.drafts || []).find(d => d && String(d.id) === id) || null; }
  const DESIGN_MUTATING = new Set(['generate', 'selectDraft', 'revise', 'revert', 'setPreference', 'brandGenerate', 'brandConfirm', 'brandImportOffice', 'refsSelect', 'refsApplyPreset', 'refsAutoPick', 'refsAdd', 'refsRemove', 'mcpConnect', 'mcpDisconnect', 'mcpRotateToken']);
  async function designAct(method, args, roomKey, { reload = true, kind = 'other' } = {}) {
    if (roomBusy[roomKey]) return { ok: false, code: 'BUSY' };
    roomBusy[roomKey] = true;
    if (roomKey === 'design-studio') studioBusyKind = kind;
    notes[roomKey] = '';
    paint();
    const my = gen;
    let r;
    const payload = DESIGN_MUTATING.has(method) && design.sessionStamp
      ? { ...(isObj(args) ? args : {}), sessionStamp: design.sessionStamp }
      : args;
    try {
      r = await call(designApi, method, payload);
      if (disposed || my !== gen) return r;
      if (isAuthFail(r)) { resetMemberState({ fail: true }); paint(); return r; }
      notes[roomKey] = failText(r, { context: 'design' });
      return r;
    } finally {
      if (!disposed && my === gen) {
        roomBusy[roomKey] = false;
        if (roomKey === 'design-studio') studioBusyKind = null;
        if (r && !isAuthFail(r)) {
          if (reload) await loadDesign(); else paint();
        }
      }
    }
  }
  async function canonCall(method, args) {
    canon.busy = true; canon.ui.notice = ''; paint();
    const my = gen;
    const r = await call(canonApi, method, args);
    if (disposed || my !== gen) return null;
    canon.busy = false;
    if (isAuthFail(r)) { resetMemberState({ fail: true }); paint(); return null; }
    if (r.code === 'VERSION_CONFLICT') {
      canon.ui.conflict = true;
      if (isObj(r.canon)) canon.snap = { ...(canon.snap || {}), canon: r.canon, ...(r.readiness ? { readiness: r.readiness } : {}), ...(r.history ? { history: r.history } : {}) };
      paint();
      return null;
    }
    if (r.ok === false) { canon.ui.notice = failText(r); paint(); return null; }
    return r;
  }
  const expected = () => (canon.editBase ? normalizeCanon(canon.editBase).version : 0);
  const stampArg = () => (canon.editStamp ? { sessionStamp: canon.editStamp } : {});
  async function saveCanon() {
    const r = await canonCall('save', { canon: normalizeCanon(canon.draft), expectedVersion: expected(), ...(canon.ui.guided ? { sourceKind: 'guided' } : {}), ...stampArg() });
    if (!r) return false;
    takeCanon({ ...r, canon: r.canon ?? canon.draft }, { force: true });
    canon.ui.conflict = false;
    canon.ui.guided = false;
    canon.ui.notice = CANON_TEXT.saved;
    paint();
    return true;
  }
  async function act(name, arg) {
    switch (name) {
      case 'nav': if (typeof onNav === 'function') onNav(arg); return;
      case 'retry-canon': canon.snap = null; paint(); void loadCanon(); return;
      case 'retry-design': design.snap = null; paint(); void loadDesign(); return;
      /* 스튜디오 */
      case 'studio-format': studioUi = { ...studioUi, format: arg }; paint(); return;
      case 'studio-toggle': if (arg === 'slopCheck' || arg === 'includeImages') { studioUi = { ...studioUi, [arg]: arg === 'slopCheck' ? studioUi.slopCheck === false : studioUi.includeImages !== true }; paint(); } return;
      case 'studio-compare': studioUi = { ...studioUi, compare: arg }; paint(); return;
      case 'studio-device': studioUi = { ...studioUi, device: arg === 'mobile' ? 'mobile' : 'desktop' }; paint(); return;
      case 'studio-generate': {
        const req = generateRequest(design.snap, studioUi);
        studioUi = { ...studioUi, compare: 'side' };
        await designAct('generate', req, 'design-studio', { kind: 'generate' });
        return;
      }
      case 'studio-pick': { const run = studioOf().activeRun; await designAct('selectDraft', { runId: String(run?.id || ''), draftId: arg }, 'design-studio', { kind: 'other' }); return; }
      case 'studio-revise': {
        const instruction = String(studioUi.revise || '').trim();
        if (!instruction) { host.querySelector('[data-field="studio-revise"]')?.focus?.(); return; }
        const r = await designAct('revise', { revisionId: arg, instruction: instruction.slice(0, 2000), slopCheck: studioUi.slopCheck !== false, provider: generateRequest(design.snap, studioUi).provider }, 'design-studio', { kind: 'revise' });
        if (r?.ok !== false) { studioUi = { ...studioUi, revise: '' }; paint(); }
        return;
      }
      case 'studio-undo': await designAct('revert', { revisionId: arg }, 'design-studio'); return;
      case 'studio-save-html': { const r = await designAct('exportHtml', { revisionId: arg }, 'design-studio', { reload: false }); if (r?.ok) { notes['design-studio'] = MICRO.savedFile; paint(); } return; }
      case 'studio-copy-react': {
        const r = await designAct('exportReact', { revisionId: arg, save: false }, 'design-studio', { reload: false });
        if (r?.ok) await copyText(r.code ?? r.tsx ?? r.text ?? '', 'design-studio');
        return;
      }
      case 'studio-copy-html': {
        const d = studioDrafts(studioOf()).find(x => x.id === arg) || null;
        await copyText(d?.html || draftById(arg)?.html || '', 'design-studio');
        return;
      }
      /* 정본 */
      case 'canon-stage': canon.draft = setCanonField(canon.draft, 'identity.stage', arg); paint(); return;
      case 'canon-mode': canon.ui.mode = arg === 'overwrite' ? 'overwrite' : 'fill-empty'; paint(); return;
      case 'canon-save': await saveCanon(); return;
      case 'canon-reload': {
        canon.ui.conflict = false;
        canon.ui.guided = false;
        const latest = canon.snap?.canon;
        canon.draft = null; canon.editBase = null;
        takeCanon({ ...(canon.snap || {}), canon: latest }, { force: true });
        paint();
        void loadCanon();
        return;
      }
      case 'canon-import': {
        // 고치던 글이 있으면 먼저 저장하고 가져온다(가져오기는 저장된 정본에 채운다)
        if (canonDirty(canon.editBase, canon.draft) && !(await saveCanon())) return;
        const r = await canonCall('importBizplan', { mode: canon.ui.mode === 'overwrite' ? 'overwrite' : 'fill-empty', expectedVersion: expected(), ...stampArg() });
        if (!r) return;
        takeCanon(r, { force: true });
        paint();
        return;
      }
      case 'canon-guide': {
        const r = await canonCall('guideDraft', { expectedVersion: expected(), draft: normalizeCanon(canon.draft), ...stampArg() });
        if (!r) return;
        const rows = normalizeSuggestions(r.suggestions);
        canon.ui.proposal = { kind: 'guide', rows, questions: normalizeQuestions(r.questions), summary: r.summary || '', off: new Set() };
        paint();
        return;
      }
      case 'canon-strengthen': {
        if (canonDirty(canon.editBase, canon.draft) && !(await saveCanon())) return;
        const r = await canonCall('strengthen', { section: canon.ui.strengthen || 'all', expectedVersion: expected(), ...stampArg() });
        if (!r) return;
        const rows = normalizeSuggestions(r.suggestions);
        canon.ui.proposal = { kind: 'strengthen', rows, questions: normalizeQuestions(r.questions), summary: r.summary || '', off: new Set() };
        paint();
        return;
      }
      case 'canon-prop-toggle': {
        const p = canon.ui.proposal; if (!p) return;
        const off = new Set(p.off); if (off.has(arg)) off.delete(arg); else off.add(arg);
        canon.ui.proposal = { ...p, off }; paint(); return;
      }
      case 'canon-prop-apply': {
        const p = canon.ui.proposal; if (!p) return;
        canon.draft = applySuggestions(canon.draft, p.rows.filter(r => !p.off.has(r.key)));
        canon.ui.guided = true;
        canon.ui.proposal = null; paint(); return;
      }
      case 'canon-prop-close': canon.ui.proposal = null; paint(); return;
      case 'canon-history': canon.ui.historyOpen = !canon.ui.historyOpen; paint(); return;
      case 'canon-revert': {
        const r = await canonCall('revert', { historyId: arg, expectedVersion: expected(), ...stampArg() });
        if (!r) return;
        canon.ui.historyOpen = false;
        takeCanon(r, { force: true }); paint(); return;
      }
      case 'canon-markdown': {
        if (canonDirty(canon.editBase, canon.draft) && !(await saveCanon())) return;
        const r = await canonCall('exportMarkdown');
        if (r) canon.ui.notice = MICRO.savedFile;
        paint(); return;
      }
      case 'canon-rejudge': {
        if (canonDirty(canon.editBase, canon.draft) && !(await saveCanon())) return;
        const r = await canonCall('sendToBizplan', stampArg());
        paint();
        if (r && typeof onOpenBizplan === 'function') onOpenBizplan();
        return;
      }
      /* 브랜드 */
      case 'brand-generate': {
        const r = await designAct('brandGenerate', { about: {} }, 'design-brand');
        if (r?.ok !== false) { brandUi = { ...BRAND_UI }; paint(); }
        return;
      }
      case 'brand-pick': brandUi = { option: arg, edits: brandUi.option === arg ? brandUi.edits : null }; paint(); return;
      case 'brand-confirm': {
        const req = brandConfirmRequest(brandScene(design.snap, brandUi), brandUi);
        if (!req) return;
        const r = await designAct('brandConfirm', req, 'design-brand');
        if (r?.ok !== false) { brandUi = { ...BRAND_UI }; notes['design-brand'] = ''; paint(); }
        return;
      }
      case 'brand-import': {
        const r = await designAct('brandImportOffice', undefined, 'design-brand');
        if (r?.ok !== false) { brandUi = { ...BRAND_UI }; paint(); }
        return;
      }
      /* 참고 */
      case 'refs-toggle': {
        const r = design.snap?.refs || {};
        const ids = toggleRef(r.selected, arg, Number.isSafeInteger(r.maxSelected) ? r.maxSelected : 4);
        await designAct('refsSelect', { ids }, 'design-refs');
        return;
      }
      case 'refs-preset': await designAct('refsApplyPreset', { packId: arg }, 'design-refs'); return;
      case 'refs-auto': await designAct('refsAutoPick', undefined, 'design-refs'); return;
      case 'refs-add': {
        if (!refUrlOk(refsUi.url)) { host.querySelector('[data-field="refs-url"]')?.focus?.(); return; }
        refsUi.busy = true; paint();
        const r = await designAct('refsAdd', { url: refsUi.url.trim(), label: refsUi.label.trim().slice(0, 60) }, 'design-refs');
        refsUi.busy = false;
        if (r?.ok !== false) { refsUi.url = ''; refsUi.label = ''; }
        paint();
        return;
      }
      case 'refs-remove': await designAct('refsRemove', { id: arg }, 'design-refs'); return;
      /* 외부 도구 */
      case 'mcp-connect': await designAct('mcpConnect', { hostId: arg }, 'design-mcp'); return;
      case 'mcp-disconnect': await designAct('mcpDisconnect', { hostId: arg }, 'design-mcp'); return;
      case 'mcp-rotate': await designAct('mcpRotateToken', { hostId: arg }, 'design-mcp'); return;
      case 'mcp-images': await designAct('setPreference', { allowMcpImages: !mcpScene(design.snap).allowImages.on }, 'design-mcp'); return;
      case 'mcp-skill-save': { const r = await designAct('mcpSaveSkill', undefined, 'design-mcp', { reload: false }); if (r?.ok) { notes['design-mcp'] = MICRO.savedFile; paint(); } return; }
      case 'mcp-skill-copy': { const r = await designAct('mcpSkillText', undefined, 'design-mcp', { reload: false }); if (r?.ok) await copyText(r.text ?? r.skill ?? '', 'design-mcp'); return; }
      default:
    }
  }
  const onClick = e => {
    const b = e.target?.closest?.('[data-act]');
    if (!b || !host.contains(b) || b.disabled) return;
    void act(b.dataset.act, b.dataset.arg ?? null);
  };
  /* 글 칸은 다시 그리지 않고 값만 받는다(쓰는 중의 글자 자리를 지킨다). 저장 단추 같은 작은 상태만 바로 고친다 */
  const onInput = e => {
    const el = e.target;
    const f = el?.dataset?.field;
    if (!f || !host.contains(el)) return;
    const v = String(el.value ?? '');
    if (f === 'studio-brief') studioUi = { ...studioUi, brief: v.slice(0, 2000) };
    else if (f === 'studio-revise') studioUi = { ...studioUi, revise: v.slice(0, 2000) };
    else if (f === 'canon') {
      canon.draft = setCanonField(canon.draft, el.dataset.path, v);
      const save = host.querySelector('[data-act="canon-save"]');
      if (save) save.disabled = canon.busy || !canonDirty(canon.editBase, canon.draft);
    } else if (f === 'refs-url' || f === 'refs-label') {
      refsUi[f === 'refs-url' ? 'url' : 'label'] = v;
      const add = host.querySelector('[data-act="refs-add"]');
      if (add) add.disabled = refsUi.busy || !refUrlOk(refsUi.url) || (design.snap ? refsScene(design.snap).own.full : true);
    } else if (f === 'brand-slogan' || f === 'brand-tone') {
      const clean = v.replace(/[\r\n]+/g, ' ').slice(0, f === 'brand-slogan' ? 100 : 200);
      brandUi = { ...brandUi, edits: { ...(brandUi.edits || {}), [f === 'brand-slogan' ? 'slogan' : 'tone']: clean } };
    } else if (f === 'brand-color') {
      const i = Number(el.dataset.i);
      if (Number.isInteger(i) && i >= 0 && i < 6) brandUi = { ...brandUi, edits: { ...(brandUi.edits || {}), colors: { ...(brandUi.edits?.colors || {}), [i]: v.trim() } } };
    }
  };
  /* CC2, C5: blur/change에서 방 전체를 replaceChildren하지 않고 게이지, 누락 표시, 색 조각, 대비 등급만 제자리에서 고쳐 첫 클릭과 Tab 이동을 살린다 */
  function syncCanonInPlace() {
    if (!canon.snap) return;
    const sc = canonScene({ ...canon.snap, canon: canon.editBase }, canon.draft, { ...canon.ui, busy: canon.busy });
    const r = sc.readiness;
    const pctEl = host.querySelector('.sdz-gauge-t .sdz-num');
    if (pctEl) pctEl.textContent = r.pctText;
    const gaugeT = host.querySelector('.sdz-gauge-t');
    let missEl = host.querySelector('.sdz-gauge-m');
    if (r.missingText) {
      if (!missEl && gaugeT) { missEl = h(doc, 'span', { class: 'sdz-gauge-m' }, r.missingText); gaugeT.append(missEl); }
      else if (missEl) missEl.textContent = r.missingText;
    } else if (missEl) {
      missEl.remove();
    }
    const bar = host.querySelector('.sdz-bar');
    if (bar) {
      bar.setAttribute('aria-valuenow', String(r.score));
      bar.setAttribute('aria-label', r.pctText);
      const fill = bar.querySelector('i');
      if (fill) { if (fill.style) fill.style.width = `${r.score}%`; fill.setAttribute('style', `width:${r.score}%`); }
    }
    const missingSet = new Set(r.missing);
    for (const input of host.querySelectorAll('[data-field="canon"][data-path]')) {
      const key = String(input.dataset.path || '').split('.').pop();
      const lbl = input.parentNode?.querySelector?.('.sdz-label');
      if (lbl) lbl.classList.toggle('missing', missingSet.has(key));
    }
    const setDis = (actName, dis) => { const b = host.querySelector(`[data-act="${actName}"]`); if (b) b.disabled = dis; };
    setDis('canon-save', sc.actions.save.disabled);
    setDis('canon-rejudge', sc.actions.rejudge.disabled);
    setDis('canon-markdown', sc.actions.markdown.disabled);
  }
  function syncBrandColorInPlace(el) {
    const val = String(el.value ?? '').trim();
    const dot = el.previousElementSibling;
    if (dot && dot.tagName?.toLowerCase() === 'i') {
      const bg = isHex(val) ? val : 'transparent';
      dot.setAttribute('style', `background:${bg}`);
    }
    if (!design.snap) return;
    const sc = brandScene(design.snap, { ...brandUi, busy: roomBusy['design-brand'] });
    const pick = sc.options.find(o => o.on);
    const card = host.querySelector('.sdz-option.on');
    if (!pick || !card) return;
    const chips = [...card.querySelectorAll('.sdz-chip')];
    pick.palette.forEach((p, i) => {
      const chip = chips[i];
      if (!chip) return;
      const swDot = chip.querySelector('i');
      if (swDot) swDot.setAttribute('style', `background:${isHex(p.hex) ? p.hex : 'transparent'}`);
      const num = chip.querySelector('.sdz-num');
      if (num) num.textContent = p.hex.toUpperCase();
    });
    const gradeEl = card.querySelector('.sdz-grade');
    if (gradeEl && pick.grade) {
      gradeEl.setAttribute('data-ok', pick.grade.ok ? '1' : '0');
      gradeEl.replaceChildren(doc.createTextNode(`${pick.grade.text} `), h(doc, 'span', { class: 'sdz-num' }, `${pick.ratio}:1`));
    }
  }
  const onChange = e => {
    const el = e.target;
    const f = el?.dataset?.field;
    if (!f || !host.contains(el)) return;
    if (f === 'canon-section') { canon.ui.strengthen = String(el.value || 'all'); return; }
    if (f === 'canon') { canon.draft = setCanonField(canon.draft, el.dataset.path, String(el.value ?? '')); syncCanonInPlace(); return; }
    // 색을 고치면 방을 다시 세우지 않고 색 조각과 대비 등급만 제자리에서 다시 잰다
    if (f === 'brand-color') syncBrandColorInPlace(el);
  };
  const onKeyDown = e => {
    const btnEl = e.target?.closest?.('[role="radio"]');
    if (!btnEl || !host.contains(btnEl)) return;
    const group = btnEl.closest?.('[role="radiogroup"]');
    if (!group || !host.contains(group)) return;
    const key = e.key;
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    const radios = [...group.querySelectorAll('[role="radio"]')].filter(el => !el.disabled);
    const cur = radios.indexOf(btnEl);
    if (!radios.length || cur < 0) return;
    e.preventDefault();
    let idx = cur;
    if (key === 'ArrowRight' || key === 'ArrowDown') idx = (cur + 1) % radios.length;
    else if (key === 'ArrowLeft' || key === 'ArrowUp') idx = (cur - 1 + radios.length) % radios.length;
    else if (key === 'Home') idx = 0;
    else if (key === 'End') idx = radios.length - 1;
    if (idx === cur) return;
    const target = radios[idx];
    try { target.focus({ preventScroll: true }); } catch { /* 초점을 못 받는 칸이다 */ }
    const actName = target.dataset?.act;
    if (actName) void act(actName, target.dataset.arg ?? null);
  };
  const onCompStart = () => { composing = true; };
  const onCompEnd = () => { composing = false; if (pending) paint(); };
  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKeyDown);
  host.addEventListener('input', onInput);
  host.addEventListener('change', onChange);
  host.addEventListener('compositionstart', onCompStart);
  host.addEventListener('compositionend', onCompEnd);

  return {
    show(key) {
      if (disposed) return;
      const next = designRoomOf(key);
      const first = !shown;
      const moved = next !== room;
      shown = true; room = next;
      // 컨트롤러는 자주 다시 그린다. 같은 방이면 다시 세우지 않는다(판이 바뀌면 판을 읽은 쪽이 그린다)
      if (!first && !moved && !wasHidden) return;
      wasHidden = false;
      if (first || moved) host.scrollTop = 0;
      if (first) { canon.stale = false; design.stale = false; void loadCanon(); void loadDesign(); }
      else {
        if (canon.stale) { canon.stale = false; void loadCanon(); }
        if (design.stale) { design.stale = false; void loadDesign(); }
      }
      paint();
    },
    hide() { if (shown) wasHidden = true; shown = false; },
    room: () => room,
    title: () => host.querySelector('.sdz-title'),
    refresh() { if (!disposed) { void loadCanon(); void loadDesign(); } },
    dispose() {
      if (disposed) return;
      disposed = true; gen += 1;
      for (const off of offs.splice(0)) { try { off(); } catch { /* 이미 끊겼다 */ } }
      try { ro?.disconnect(); } catch { /* 이미 끊겼다 */ }
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKeyDown);
      host.removeEventListener('input', onInput);
      host.removeEventListener('change', onChange);
      host.removeEventListener('compositionstart', onCompStart);
      host.removeEventListener('compositionend', onCompEnd);
      host.replaceChildren();
      host.classList.remove('sdz-host');
    },
  };
}
/* 지시문의 이름(solioDesignView)으로도 부른다 */
export const solioDesignView = mountSolioDesign;
export { DESIGN_ROOMS };
