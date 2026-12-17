/* 가게 숏폼 제작 방(body에 붙는 <dialog class="ssf">, 또는 넘겨받은 자리에 붙는 방).
   솔리오 승인 정본: 순흑 옵시디언 바탕, 1px 헤어라인, 젤리 알약 선택 줄, 단일 아이보리 CTA. 밑줄 · 형광펜 · 장식 무늬를 쓰지 않는다.
   글은 모두 textContent로 넣고 화면 문구는 solio-shortform-model.mjs의 고정 문구만 쓴다.
   영상은 자동 재생하지 않는다(autoplay 없음, 누를 때만 재생). 파일 경로는 본체로 보내지 않는다(본체가 대화상자를 연다) */

import { SF_TEXT, PRESETS, buildShortformScene, sfCodeSay, createEditClock, noticeFileName } from './solio-shortform-model.mjs';

const rid = () => {
  const c = globalThis.crypto;
  if (c?.randomUUID) return 'r' + c.randomUUID().replace(/-/g, '').slice(0, 24);
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
};
const POLL_MS = 2000;

export function mountSolioShortform({ doc = globalThis.document, api = null, onClose = () => {}, host = null, now = () => Date.now() } = {}) {
  const inRoom = !!host;
  const frame = inRoom ? doc.createElement('section') : doc.createElement('dialog');
  const shell = doc.createElement('div');
  frame.className = 'ssf' + (inRoom ? ' ssf-room' : '');
  shell.className = 'ssf-shell';
  frame.setAttribute('aria-label', SF_TEXT.title);
  frame.append(shell);
  let openFlag = false, poll = null, unsub = null, roomSessionId = '', urls = [], assetUrls = new Map(), storeSeq = 0, mediaSeq = 0, pendingStoreId = '';
  const clock = createEditClock(now);
  let snap = null;
  let local = fresh();
  function fresh() {
    return { preset: PRESETS[0].id, brief: '', facts: { menuName: '', price: '', feature: '' }, brand: { brandName: '', primary: '#F3F1EC', secondary: '#111111' }, useAiCopy: false,
      declare: null, removing: '', wiping: false, busy: false, error: '', notice: '', exportError: '', exportKind: 'video', kept: [], planError: '', rendering: false, pendingRunId: '', newDraft: false, edits: {}, media: { runId: '', version: -1 } };
  }
  function revokeAllMedia() {
    for (const u of urls) globalThis.URL?.revokeObjectURL?.(u);
    urls = [];
    for (const u of assetUrls.values()) globalThis.URL?.revokeObjectURL?.(u);
    assetUrls.clear();
  }

  /* ── 작은 그리기 도구 ── */
  const el = (tag, cls = '', text = null) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== null && text !== undefined) n.textContent = String(text); return n; };
  const btn = (text, act, arg = '', cls = 'ssf-pill', disabled = false) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.dataset.act = act;
    if (arg !== '') b.dataset.arg = String(arg);
    if (disabled || local.busy) b.disabled = true;
    return b;
  };
  const ghost = (text, act, arg = '', disabled = false) => btn(text, act, arg, 'ssf-ghost', disabled);
  const jelly = (label, items, current, act) => {
    const row = el('div', 'ssf-track');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', label);
    for (const [text, value] of items) {
      const b = btn(text, act, value, 'ssf-jelly');
      b.setAttribute('aria-pressed', String(value === current));
      row.append(b);
    }
    return row;
  };
  const field = (label, value, name, { multiline = false, max = 300, type = 'text' } = {}) => {
    const wrap = el('label', 'ssf-field');
    wrap.append(el('span', 'ssf-k', label));
    const input = el(multiline ? 'textarea' : 'input', 'ssf-input');
    if (!multiline) input.setAttribute('type', type);
    input.setAttribute('maxlength', String(max));
    input.dataset.field = name;
    input.value = value;
    wrap.append(input);
    return wrap;
  };
  const section = (title, cls = '') => { const s = el('section', 'ssf-sec' + (cls ? ' ' + cls : '')); if (title) s.append(el('h2', 'ssf-h2', title)); return s; };

  /* ── 장면 그리기 ── */
  function head(sc) {
    const h = el('div', 'ssf-head');
    const left = el('div', 'ssf-head-left');
    const title = el('h2', 'ssf-say', sc.title);
    title.setAttribute('tabindex', '-1');
    left.append(title, el('p', 'ssf-then', sc.lead));
    h.append(left, ghost(SF_TEXT.close, 'close'));
    return h;
  }
  function assetsBlock(sc) {
    const s = section(SF_TEXT.assetsTitle, 'ssf-assets');
    s.append(el('p', 'ssf-note', sc.state === 'first_setup' ? SF_TEXT.firstLead : SF_TEXT.assetsLead));
    if (sc.needs?.length && ['first_setup', 'insufficient'].includes(sc.state)) {
      const ul = el('ul', 'ssf-needs');
      ul.setAttribute('aria-label', SF_TEXT.insufficientLead);
      for (const n of sc.needs) ul.append(el('li', 'ssf-need', n));
      s.append(el('p', 'ssf-k', SF_TEXT.insufficientLead), ul);
    }
    const groups = [[SF_TEXT.mascots, sc.assets.mascots, 'mascot', SF_TEXT.addMascot], [SF_TEXT.photos, sc.assets.photos, 'store_photo', SF_TEXT.addPhoto], [SF_TEXT.music, sc.assets.music, 'bgm', SF_TEXT.addMusic]];
    for (const [label, list, kind, add] of groups) {
      const g = el('div', 'ssf-group');
      const top = el('div', 'ssf-row');
      top.append(el('span', 'ssf-h3', `${label} ${list.length}`), ghost(add, 'declare', kind));
      g.append(top);
      if (list.length) {
        const grid = el('ul', 'ssf-thumbs');
        for (const a of list) {
          const li = el('li', 'ssf-thumb');
          li.dataset.assetId = a.assetId;
          const face = el('div', 'ssf-thumb-face');
          if (kind !== 'bgm') face.dataset.media = a.assetId;
          face.append(el('span', 'ssf-thumb-t', kind === 'mascot' ? (a.mascotName || label) : kind === 'bgm' ? `${Math.round(a.durationSec || 0)}초` : label));
          li.append(face);
          if (local.removing === a.assetId) {
            li.append(el('p', 'ssf-note', SF_TEXT.removeAsk), btn(SF_TEXT.removeConfirm, 'remove-yes', a.assetId), ghost(SF_TEXT.removeCancel, 'remove-no'));
          } else li.append(ghost(SF_TEXT.remove, 'remove', a.assetId));
          grid.append(li);
        }
        g.append(grid);
      }
      if (local.declare?.kind === kind) g.append(declareForm(kind));
      s.append(g);
    }
    return s;
  }
  function declareForm(kind) {
    const d = local.declare;
    const f = el('div', 'ssf-declare');
    f.append(el('p', 'ssf-h3', SF_TEXT.declareTitle));
    const rights = btn(SF_TEXT.rights, 'decl-rights', '', 'ssf-check');
    rights.setAttribute('aria-pressed', String(d.rightsConfirmed === true));
    f.append(rights);
    f.append(el('span', 'ssf-k', SF_TEXT.aiAsk), jelly(SF_TEXT.aiAsk, [[SF_TEXT.aiYes, 'yes'], [SF_TEXT.aiNo, 'no'], [SF_TEXT.aiUnknown, 'unknown']], d.aiGenerated, 'decl-ai'));
    if (kind !== 'bgm') {
      f.append(el('span', 'ssf-k', SF_TEXT.styleAsk), jelly(SF_TEXT.styleAsk, [[SF_TEXT.styleCharacter, 'stylized_character'], [SF_TEXT.stylePhoto, 'real_photo'], [SF_TEXT.styleSynthetic, 'realistic_ai_synthetic']], d.assetStyle, 'decl-style'));
      f.append(el('span', 'ssf-k', SF_TEXT.realAsk), jelly(SF_TEXT.realAsk, [[SF_TEXT.aiYes, 'yes'], [SF_TEXT.aiNo, 'no'], [SF_TEXT.aiUnknown, 'unknown']], d.realistic, 'decl-real'));
      const face = btn(SF_TEXT.faceAsk, 'decl-face', '', 'ssf-check');
      face.setAttribute('aria-pressed', String(d.containsHumanFace === true));
      f.append(face);
    }
    if (kind === 'mascot') f.append(field(SF_TEXT.mascotName, d.mascotName || '', 'mascotName', { max: 20 }));
    const row = el('div', 'ssf-row');
    row.append(btn(SF_TEXT.pickFile, 'pick', kind, 'ssf-pill', d.rightsConfirmed !== true));
    f.append(row);
    return f;
  }
  function planBlock(sc) {
    const s = section(SF_TEXT.presetTitle, 'ssf-plan');
    s.append(jelly(SF_TEXT.presetTitle, PRESETS.map(p => [p.label, p.id]), local.preset, 'preset'));
    s.append(field(SF_TEXT.briefLabel, local.brief, 'brief', { multiline: true, max: 300 }));
    const facts = el('div', 'ssf-facts');
    facts.append(field(SF_TEXT.menuName, local.facts.menuName, 'fact:menuName', { max: 24 }), field(SF_TEXT.price, local.facts.price, 'fact:price', { max: 24 }), field(SF_TEXT.feature, local.facts.feature, 'fact:feature', { max: 24 }));
    s.append(facts);
    const b = el('div', 'ssf-brand');
    b.append(el('span', 'ssf-h3', SF_TEXT.brandTitle));
    if (sc.brand) b.append(el('p', 'ssf-note', SF_TEXT.brandFromKit), el('p', 'ssf-brand-name', sc.brand.brandName));
    else {
      const row = el('div', 'ssf-facts');
      row.append(field(SF_TEXT.brandName, local.brand.brandName, 'brand:brandName', { max: 40 }), field(SF_TEXT.colorMain, local.brand.primary, 'brand:primary', { max: 7, type: 'color' }), field(SF_TEXT.colorSub, local.brand.secondary, 'brand:secondary', { max: 7, type: 'color' }));
      b.append(row);
    }
    s.append(b);
    const ai = btn(SF_TEXT.aiCopy, 'ai-copy', '', 'ssf-check');
    ai.setAttribute('aria-pressed', String(local.useAiCopy));
    s.append(ai, el('p', 'ssf-k', SF_TEXT.aiCopyHint));
    const row = el('div', 'ssf-row');
    if (sc.hasCompletedRun && local.newDraft) row.append(ghost(SF_TEXT.backToResult, 'back-result'));
    row.append(btn(SF_TEXT.make, 'make', '', 'ssf-cta', sc.state !== 'ready'));
    s.append(row);
    return s;
  }
  function progressBlock(sc) {
    const s = section(SF_TEXT.progressTitle, 'ssf-progress');
    s.setAttribute('aria-live', 'polite');
    s.append(el('p', 'ssf-note', SF_TEXT.progressLead), el('div', 'ssf-bar'));
    const row = el('div', 'ssf-row');
    const b = btn(SF_TEXT.stop, 'stop', sc.activeRunId || '', 'ssf-ghost');
    b.disabled = !sc.activeRunId;
    row.append(b);
    s.append(row);
    return s;
  }
  function resultBlock(sc) {
    const s = section(SF_TEXT.resultTitle, 'ssf-result');
    const stage = el('div', 'ssf-stage');
    const player = el('div', 'ssf-player');
    const video = el('video', 'ssf-video');
    video.setAttribute('aria-label', SF_TEXT.playerLabel);
    video.setAttribute('controls', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('preload', 'metadata');
    video.dataset.run = sc.run.runId;
    player.append(video);
    const strip = el('ol', 'ssf-strip');
    strip.setAttribute('aria-label', SF_TEXT.stripLabel);
    for (let i = 0; i < 5; i++) { const cell = el('li', 'ssf-cell'); cell.dataset.cell = String(i); strip.append(cell); }
    stage.append(player, strip);
    s.append(stage);
    return s;
  }
  function editBlock(sc) {
    const s = section(SF_TEXT.editTitle, 'ssf-edit');
    s.append(el('p', 'ssf-note', SF_TEXT.editLead));
    const list = el('ol', 'ssf-caps');
    for (const c of sc.captions.filter(x => x.kind !== 'endcard')) {
      const li = el('li', 'ssf-cap');
      li.append(field(`${c.index + 1}`, local.edits['c' + c.index] ?? c.text, 'cap:' + c.index, { max: 40 }));
      list.append(li);
    }
    s.append(list);
    s.append(field(SF_TEXT.lastPhrase, local.edits.last ?? sc.run.lastPhrase ?? '', 'last', { max: 40 }));
    s.append(el('span', 'ssf-k', SF_TEXT.accent));
    const accRow = el('div', 'ssf-track');
    accRow.setAttribute('role', 'group');
    accRow.setAttribute('aria-label', SF_TEXT.accent);
    for (const c of sc.accentChoices) {
      const b = btn('', 'accent', c, 'ssf-swatch');
      b.setAttribute('aria-pressed', String((local.edits.accent || sc.accent) === c));
      b.setAttribute('aria-label', `${SF_TEXT.accent} ${c}`);
      b.style.setProperty?.('--sw', c);
      accRow.append(b);
    }
    s.append(accRow);
    const row = el('div', 'ssf-row');
    row.append(btn(SF_TEXT.remake, 'remake', '', 'ssf-pill'));
    s.append(row);
    return s;
  }
  function disclosureBlock(sc) {
    const d = sc.disclosure;
    const s = section('', 'ssf-disclosure');
    if (d.mode === 'none') { s.append(el('p', 'ssf-h2', d.title)); return s; }
    s.append(el('h2', 'ssf-h2', d.title));
    const dl = el('dl', 'ssf-platforms');
    for (const r of d.rows) {
      const row = el('div', 'ssf-platform');
      row.append(el('dt', 'ssf-pname', r.platform));
      const dd = el('dd', 'ssf-pdesc');
      dd.append(el('span', 'ssf-fact', r.fact), el('span', 'ssf-action', r.action));
      row.append(dd);
      dl.append(row);
    }
    s.append(dl);
    if (d.state === 'required') {
      const alert = el('p', 'ssf-alert', SF_TEXT.unconfirmed);
      alert.setAttribute('role', 'alert');
      s.append(alert);
      const row = el('div', 'ssf-row');
      row.append(btn(SF_TEXT.confirmAi, 'confirm-ai', '', 'ssf-pill'));
      s.append(row);
    } else if (d.state === 'confirmed') s.append(el('p', 'ssf-note', SF_TEXT.confirmed));
    else s.append(el('p', 'ssf-note', SF_TEXT.aiInFile));
    return s;
  }
  function saveBlock(sc) {
    const s = section('', 'ssf-save');
    const row = el('div', 'ssf-row');
    row.append(btn(SF_TEXT.saveVideo, 'save-video', '', 'ssf-cta', !sc.canExport), ghost(SF_TEXT.newVideo, 'new-video'));
    s.append(row);
    const adv = el('div', 'ssf-row ssf-adv');
    adv.append(el('span', 'ssf-k', SF_TEXT.saveDraftHint), ghost(SF_TEXT.saveDraft, 'save-draft', '', !sc.canExport));
    s.append(adv);
    return s;
  }
  function keptBlock(list, title, completedOnly = list.length > 0 && list.every(k => k.completed === true), { dismissible = false, incompleteNote = SF_TEXT.kept, showNewName = incompleteNote !== SF_TEXT.keptVolumeUnsupported } = {}) {
    const s = section('', 'ssf-kept');
    const h = el('h3', 'ssf-h2', title);
    h.setAttribute('tabindex', '-1');
    s.append(h);
    s.append(el('p', 'ssf-note', completedOnly ? SF_TEXT.keptLockOnly : incompleteNote));
    const ul = el('ul', 'ssf-kept-list');
    for (const k of list) {
      const li = el('li', 'ssf-kept-row');
      li.append(el('span', 'ssf-k', k.kind), el('span', 'ssf-path', k.path));
      if (k.lockHint) li.append(el('span', 'ssf-note ssf-lock-hint', k.lockHint));
      // 다른 폴더를 고르라는 안내(볼륨 미지원 중단)에는 새 이름 예시를 붙이지 않는다
      if (showNewName && k.newName) li.append(el('span', 'ssf-k', `${SF_TEXT.newName} ${k.newName}`));
      // 방에 남은 안내만 닫을 수 있다. 경로 대신 안내 번호만 본체로 보낸다(닫기 통로가 없으면 누를 수 없는 단추를 그리지 않는다)
      if (dismissible && k.noticeId && typeof api?.dismissNotice === 'function') {
        const b = btn(SF_TEXT.dismissNotice, 'dismiss-notice', k.noticeId, 'ssf-ghost ssf-kept-dismiss', local.busy);
        // 읽기 프로그램에는 어느 파일의 안내인지 파일 이름만 붙여 알린다(폴더 경로는 싣지 않는다)
        const leaf = noticeFileName(k.path);
        b.setAttribute('aria-label', leaf ? `${leaf} ${SF_TEXT.dismissNotice}` : SF_TEXT.dismissNotice);
        li.append(b);
      }
      ul.append(li);
    }
    s.append(ul);
    return s;
  }
  // 미완성 파일과 잠금이 남은 완성 파일이 섞이면 두 블록으로 나눠 각자 맞는 제목과 안내를 보인다(카본 A1)
  function appendKeptBlocks(parent, list, incompleteTitle, completedOnlyTitle, { dismissible = false, incompleteNote = SF_TEXT.kept, showNewName = incompleteNote !== SF_TEXT.keptVolumeUnsupported } = {}) {
    const incomplete = list.filter(k => k.completed !== true);
    const completed = list.filter(k => k.completed === true);
    if (incomplete.length) parent.append(keptBlock(incomplete, incompleteTitle, false, { dismissible, incompleteNote, showNewName }));
    if (completed.length) parent.append(keptBlock(completed, incomplete.length ? SF_TEXT.lockNoticeTitle : completedOnlyTitle, true, { dismissible }));
  }
  function wipeBlock(sc) {
    const s = section(SF_TEXT.wipeTitle, 'ssf-wipe');
    s.append(el('p', 'ssf-note', SF_TEXT.wipeLead));
    const row = el('div', 'ssf-row');
    if (local.wiping) row.append(btn(SF_TEXT.wipeConfirm, 'wipe-yes', '', 'ssf-danger'), ghost(SF_TEXT.wipeCancel, 'wipe-no'));
    else row.append(ghost(SF_TEXT.wipeTitle, 'wipe', '', !sc.wipeTokens?.store));
    s.append(row);
    const agg = el('p', 'ssf-k');
    agg.textContent = `${SF_TEXT.visits} ${sc.aggregates.visits14}회, ${SF_TEXT.exportsDone} ${sc.aggregates.exported14}회`;
    s.append(agg);
    return s;
  }

  function draw({ focusAfterDismiss = null } = {}) {
    // 다시 그리기 전에 지금 초점이 놓인 입력·단추를 기억해 DOM 교체 뒤 복구한다(CA2 · CA11)
    const ae = doc.activeElement;
    // 안내 닫기 뒤 초점 이동은 기다리는 동안 사용자가 다른 입력 칸 · 다른 단추 · 방 밖으로 초점을 옮기지 않았을 때만 한다
    const allowDismissFocus = !ae || ae === doc.body || ae === doc.documentElement || ae === frame || ae === shell || (shell.contains(ae) && ae.dataset?.act === 'dismiss-notice');
    const focusInfo = ae && shell.contains(ae) ? {
      field: ae.dataset?.field || '', act: ae.dataset?.act || '', arg: ae.dataset?.arg || '',
      start: typeof ae.selectionStart === 'number' ? ae.selectionStart : null, end: typeof ae.selectionEnd === 'number' ? ae.selectionEnd : null,
    } : null;
    const sc = buildShortformScene({ snapshot: snap, local });
    frame.dataset.state = sc.state;
    const body = el('div', 'ssf-body');
    body.dataset.state = sc.state;
    body.append(head(sc));
    if (sc.state === 'loading') { body.append(el('p', 'ssf-note', sc.message)); shell.replaceChildren(body); return; }
    if (sc.stores.length > 1) body.append(el('span', 'ssf-k', SF_TEXT.storeLabel), jelly(SF_TEXT.storeLabel, sc.stores.map(s => [s.label, s.storeId]), sc.storeId, 'store'));
    if (sc.notices.length) appendKeptBlocks(body, sc.notices, SF_TEXT.noticeTitle, SF_TEXT.lockNoticeTitle, { dismissible: true });
    if (sc.kept.length && sc.state !== 'export_failed') appendKeptBlocks(body, sc.kept, SF_TEXT.keptTitle, SF_TEXT.keptTitle, { dismissible: false });
    if (sc.error) { const a = el('p', 'ssf-alert', sc.error); a.setAttribute('role', 'alert'); body.append(a); }
    if (sc.notice) { const n = el('p', 'ssf-notice', sc.notice); n.setAttribute('role', 'status'); n.setAttribute('aria-live', 'polite'); body.append(n); }
    switch (sc.state) {
      case 'first_setup': case 'insufficient': body.append(assetsBlock(sc)); if (sc.state === 'insufficient') body.append(planBlock(sc)); break;
      case 'ready': body.append(planBlock(sc), assetsBlock(sc)); break;
      case 'progress': body.append(progressBlock(sc)); break;
      case 'editing': case 'disclosure_pending': body.append(resultBlock(sc), disclosureBlock(sc), saveBlock(sc), editBlock(sc), assetsBlock(sc)); break;
      case 'export_failed': {
        const s = section(SF_TEXT.exportFailedTitle, 'ssf-failed');
        const a = el('p', 'ssf-alert', sc.exportError); a.setAttribute('role', 'alert');
        s.append(a);
        body.append(s);
        if (sc.kept.length) appendKeptBlocks(body, sc.kept, SF_TEXT.keptTitle, SF_TEXT.keptTitle, { dismissible: false, incompleteNote: sc.keptNote || SF_TEXT.kept });
        const row = el('div', 'ssf-row');
        const hasRun = !!(sc.run && sc.run.status === 'completed');
        row.append(ghost(hasRun ? SF_TEXT.backToResult : SF_TEXT.backToRoom, 'back-result'));
        if (hasRun) row.append(btn(SF_TEXT.retry, 'retry-save', '', 'ssf-cta'));
        body.append(row);
        break;
      }
      default: break;
    }
    if (sc.state !== 'progress') body.append(wipeBlock(sc));
    shell.replaceChildren(body);
    // 안내를 닫은 뒤에는 남은 다음 닫기 버튼, 없으면 안내 제목이나 방 제목으로 이 그리기 한 번만 초점을 옮긴다(기억한 초점보다 먼저).
    // 닫기에 실패했으면 방금 누른 그 버튼으로 되돌린다
    let moved = false;
    if (focusAfterDismiss && allowDismissFocus && !local.busy) {
      const fd = focusAfterDismiss;
      const remaining = [...shell.querySelectorAll('button[data-act="dismiss-notice"]')].filter(b => !b.disabled);
      const heading = () => shell.querySelector('.ssf-kept h3[tabindex="-1"]') || shell.querySelector('.ssf-head h2[tabindex="-1"]');
      const near = remaining.length ? remaining[Math.min(fd.idx, remaining.length - 1)] : null;
      const target = fd.ok === false
        ? (remaining.find(b => (b.dataset.arg || '') === fd.noticeId) || near || heading())
        : (near || heading());
      if (target && typeof target.focus === 'function') {
        try { target.focus({ preventScroll: true }); } catch { target.focus(); }
        moved = true;
      }
    }
    if (focusInfo && !moved) {
      let next = null;
      if (focusInfo.field) next = shell.querySelector(`[data-field="${focusInfo.field}"]`);
      else if (focusInfo.act) next = [...shell.querySelectorAll('button[data-act]')].find(b => b.dataset.act === focusInfo.act && (b.dataset.arg || '') === focusInfo.arg) || null;
      if (next && !next.disabled && typeof next.focus === 'function') {
        try { next.focus({ preventScroll: true }); } catch { next.focus(); }
        if (focusInfo.start !== null && typeof next.setSelectionRange === 'function') try { next.setSelectionRange(focusInfo.start, focusInfo.end); } catch { /* 무시 */ }
      }
    }
    attach();
    if (sc.run && sc.run.status === 'completed' && ['editing', 'disclosure_pending'].includes(sc.state)) void loadMedia(sc.run);
    if (sc.assets && (sc.assets.mascots.length || sc.assets.photos.length)) void loadAssetThumbs([...sc.assets.mascots, ...sc.assets.photos]);
  }
  /* 미디어는 본체 통로에서 바이트로만 받는다(파일 주소를 쓰지 않는다) */
  async function loadMedia(run) {
    if (!api?.media || typeof globalThis.URL?.createObjectURL !== 'function' || typeof globalThis.Blob !== 'function') return;
    if (local.media.runId === run.runId && local.media.version === run.version && local.media.video) { attach(); return; }
    const reqStore = snap?.storeId, seq = storeSeq, mseq = ++mediaSeq;
    const [v, s] = await Promise.all([
      api.media({ storeId: reqStore, runId: run.runId, kind: 'video' }).catch(() => null),
      api.media({ storeId: reqStore, runId: run.runId, kind: 'strip' }).catch(() => null),
    ]);
    const curRun = latestRun();
    if (!openFlag || seq !== storeSeq || mseq !== mediaSeq || snap?.storeId !== reqStore || !curRun || curRun.runId !== run.runId || curRun.version !== run.version) return;
    for (const u of urls) globalThis.URL.revokeObjectURL(u);
    urls = [];
    const mk = r => { if (!r?.ok || !r.bytes) return ''; const u = globalThis.URL.createObjectURL(new globalThis.Blob([r.bytes], { type: r.mime })); urls.push(u); return u; };
    local.media = { runId: run.runId, version: run.version, video: mk(v), strip: mk(s) };
    attach();
  }
  async function loadAssetThumbs(list) {
    if (!api?.media || typeof globalThis.URL?.createObjectURL !== 'function' || typeof globalThis.Blob !== 'function') return;
    const reqStore = snap?.storeId, seq = storeSeq;
    const missing = list.filter(a => a?.assetId && !assetUrls.has(a.assetId));
    if (!missing.length) { attach(); return; }
    for (const a of missing) {
      if (!openFlag || seq !== storeSeq || snap?.storeId !== reqStore) return;
      const r = await api.media({ storeId: reqStore, assetId: a.assetId, kind: 'asset' }).catch(() => null);
      if (!openFlag || seq !== storeSeq || snap?.storeId !== reqStore) return;
      if (r?.ok && r.bytes) {
        const u = globalThis.URL.createObjectURL(new globalThis.Blob([r.bytes], { type: r.mime || 'image/png' }));
        assetUrls.set(a.assetId, u);
        attach();
      }
    }
  }
  function attach() {
    const video = shell.querySelector('.ssf-video');
    if (video && local.media.video && video.getAttribute('src') !== local.media.video) video.setAttribute('src', local.media.video);
    if (local.media.strip) for (const cell of shell.querySelectorAll('.ssf-cell')) { cell.style.setProperty?.('--strip', `url("${local.media.strip}")`); cell.style.setProperty?.('--i', cell.dataset.cell); }
    for (const face of shell.querySelectorAll('.ssf-thumb-face[data-media]')) {
      const u = assetUrls.get(face.dataset.media);
      if (u) face.style.setProperty?.('--thumb', `url("${u}")`);
    }
  }

  /* ── 동작 ── */
  const storeId = () => snap?.storeId || pendingStoreId;
  async function refresh(reason = 'refresh', opts = null) {
    if (!api?.snapshot || !openFlag) return;
    const seq = storeSeq;
    const input = { reason };
    const sid = storeId();
    if (sid) input.storeId = sid;
    if (reason === 'enter_room') input.roomSessionId = roomSessionId;
    const r = await api.snapshot(input);
    if (!openFlag || seq !== storeSeq) return;
    snap = r?.ok ? r : (r?.code === 'AUTH_CHANGED' || !snap ? r : snap);
    if (r?.ok) {
      pendingStoreId = '';
      const rendering = (r.runs || []).some(x => x.status === 'rendering');
      local.rendering = rendering;
      if (!rendering) local.pendingRunId = '';
      if (rendering && !poll) poll = setInterval(() => void refresh('poll'), POLL_MS);
      if (!rendering && poll) { clearInterval(poll); poll = null; }
    } else if (poll) {
      clearInterval(poll); poll = null;
    }
    draw({ focusAfterDismiss: opts?.focusAfterDismiss || null });
  }
  const latestRun = () => (snap?.runs || []).find(r => r.status === 'completed') || null;
  async function act(name, arg, target) {
    const seq = storeSeq, sid = storeId();
    const stillHere = () => openFlag && seq === storeSeq;
    local.error = ''; local.notice = '';
    const done = r => { if (r && r.ok === false) local.error = r.code; return r; };
    switch (name) {
      case 'close': close(); return;
      case 'store':
        storeSeq++; mediaSeq++;
        if (poll) { clearInterval(poll); poll = null; }
        revokeAllMedia(); clock.reset();
        pendingStoreId = arg; snap = null; local = fresh(); draw();
        await refresh('refresh'); return;
      case 'preset': local.preset = arg; break;
      case 'ai-copy': local.useAiCopy = !local.useAiCopy; break;
      case 'declare': local.declare = local.declare?.kind === arg ? null : { kind: arg, rightsConfirmed: false, aiGenerated: 'no', assetStyle: arg === 'store_photo' ? 'real_photo' : 'stylized_character', containsHumanFace: false, realistic: arg === 'store_photo' ? 'yes' : 'no', mascotName: '' }; break;
      case 'decl-rights': local.declare.rightsConfirmed = !local.declare.rightsConfirmed; break;
      case 'decl-ai': local.declare.aiGenerated = arg; break;
      case 'decl-style': local.declare.assetStyle = arg; break;
      case 'decl-real': local.declare.realistic = arg; break;
      case 'decl-face': local.declare.containsHumanFace = !local.declare.containsHumanFace; break;
      case 'pick': {
        const d = local.declare;
        const declaration = { rightsConfirmed: d.rightsConfirmed, aiGenerated: d.aiGenerated };
        if (d.kind !== 'bgm') Object.assign(declaration, { assetStyle: d.assetStyle, containsHumanFace: d.containsHumanFace, realistic: d.realistic });
        if (d.kind === 'mascot') declaration.mascotName = d.mascotName || SF_TEXT.mascots;
        local.busy = true; draw();
        const r = await api.saveAsset({ storeId: sid, kind: d.kind, declaration, requestId: rid() });
        if (!stillHere()) return;
        done(r);
        local.busy = false;
        if (r?.ok) local.declare = null;
        await refresh(); return;
      }
      case 'remove': local.removing = arg; break;
      case 'remove-no': local.removing = ''; break;
      case 'remove-yes': {
        const a = (snap?.assets || []).find(x => x.assetId === arg);
        if (!a) break;
        const rev = snap.rev;
        local.busy = true; draw();
        const r = await api.deleteAsset({ storeId: sid, kind: a.kind, assetId: a.assetId, expectedVersion: rev, confirmToken: a.deleteToken, requestId: rid() });
        if (!stillHere()) return;
        done(r);
        local.busy = false; local.removing = '';
        await refresh(); return;
      }
      case 'make': {
        local.busy = true; local.planError = ''; draw();
        const facts = Object.fromEntries(Object.entries(local.facts).filter(([, v]) => v.trim()));
        const input = { storeId: sid, preset: local.preset, brief: local.brief, facts, useAiCopy: local.useAiCopy, requestId: rid() };
        if (!snap?.brand) input.brand = { ...local.brand };
        const music = (snap?.assets || []).find(x => x.kind === 'bgm');
        if (music) input.bgmAssetId = music.assetId;
        const p = await api.plan(input);
        if (!stillHere()) return;
        done(p);
        if (!p?.ok) { local.planError = p?.code || ''; local.busy = false; draw(); return; }
        local.pendingRunId = p.runId || ''; local.rendering = true; local.busy = false; local.newDraft = false; draw();
        const r = await api.render({ storeId: sid, runId: p.runId, requestId: rid() });
        if (!stillHere()) return;
        done(r);
        local.rendering = false; local.pendingRunId = '';
        if (r?.ok) { clock.reset(); local.edits = {}; }
        await refresh(); return;
      }
      case 'stop': {
        const targetRun = arg || local.pendingRunId;
        if (!targetRun) break;
        local.busy = true; draw();
        const r = await api.cancel({ storeId: sid, runId: targetRun, requestId: rid() });
        if (!stillHere()) return;
        done(r);
        local.busy = false; local.rendering = false; local.pendingRunId = '';
        await refresh(); return;
      }
      case 'new-video': local.newDraft = true; break;
      case 'back-result': local.newDraft = false; local.exportError = ''; local.kept = []; break;
      case 'accent': local.edits.accent = arg; clock.touch(); break;
      case 'remake': {
        const run = latestRun();
        if (!run) break;
        const captions = {};
        for (const [k, v] of Object.entries(local.edits)) if (k.startsWith('c')) { const c = run.captions.find(x => 'c' + x.index === k); if (c && v.trim() && v.trim() !== c.text) captions[c.index] = v; }
        const edits = {};
        if (Object.keys(captions).length) edits.captions = captions;
        if (local.edits.last !== undefined && local.edits.last.trim() && local.edits.last.trim() !== run.lastPhrase) edits.lastPhrase = local.edits.last;
        if (local.edits.accent && local.edits.accent !== run.accent) edits.accent = local.edits.accent;
        if (!Object.keys(edits).length) break;
        local.pendingRunId = run.runId; local.rendering = true; draw();
        const r = await api.reviseText({ storeId: sid, runId: run.runId, baseVersion: run.version, edits, activeEditSeconds: clock.seconds(), requestId: rid() });
        if (!stillHere()) return;
        done(r);
        local.rendering = false; local.pendingRunId = '';
        if (r?.ok) { local.edits = {}; clock.reset(); }
        await refresh(); return;
      }
      case 'confirm-ai': {
        const run = latestRun();
        if (!run) break;
        local.busy = true; draw();
        const r = await api.confirmPlatformAiDisclosure({ storeId: sid, runId: run.runId, version: run.version, mp4Sha256: run.mp4Sha256, requestId: rid() });
        if (!stillHere()) return;
        done(r);
        local.busy = false;
        await refresh(); return;
      }
      case 'retry-save': return act(local.exportKind === 'draft' ? 'save-draft' : 'save-video', '', target);
      case 'save-video': {
        const run = latestRun();
        if (!run) break;
        local.busy = true; local.exportError = ''; local.exportKind = 'video'; local.kept = []; draw();
        const r = await api.exportVideo({ storeId: sid, runId: run.runId, version: run.version, requestId: rid() });
        if (!stillHere()) return;
        local.busy = false;
        if (r?.ok) local.notice = SF_TEXT.saved;
        else if (r?.code === 'EXPORT_COMMITTED_METRICS_PENDING') local.notice = sfCodeSay(r.code);
        else if (r?.code === 'SHORTFORM_EXPORT_CANCELLED') local.notice = sfCodeSay(r.code);
        // 파일을 만든 뒤에야 볼륨이 안전 저장을 못 한다고 확인되면, 그 원인을 알리면서 남은 파일 목록도 함께 보인다
        else if (r?.code === 'EXPORT_INCOMPLETE' && r?.reason === 'EXPORT_VOLUME_UNSUPPORTED') {
          // 파일을 만든 뒤 멈췄으면(보존 목록 있음) 「저장하지 않았습니다」 대신 「중단했습니다」로 알린다
          const kept = r?.preserved || [];
          local.exportError = kept.length ? 'EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE' : 'EXPORT_VOLUME_UNSUPPORTED';
          local.exportKind = 'video';
          local.kept = kept;
        }
        else { local.exportError = r?.code || 'NOT_AVAILABLE'; local.exportKind = 'video'; local.kept = r?.preserved || []; }
        await refresh(); return;
      }
      case 'save-draft': {
        const run = latestRun();
        if (!run) break;
        local.busy = true; local.exportError = ''; local.exportKind = 'draft'; local.kept = []; draw();
        const r = await api.exportBenchmarkDraft({ storeId: sid, runId: run.runId, requestId: rid() });
        if (!stillHere()) return;
        local.busy = false;
        if (r?.ok) local.notice = SF_TEXT.savedDraft;
        else if (r?.code === 'SHORTFORM_EXPORT_CANCELLED') local.notice = sfCodeSay(r.code);
        else if (r?.code === 'EXPORT_INCOMPLETE' && r?.reason === 'EXPORT_VOLUME_UNSUPPORTED') {
          // 파일을 만든 뒤 멈췄으면(보존 목록 있음) 「저장하지 않았습니다」 대신 「중단했습니다」로 알린다
          const kept = r?.preserved || [];
          local.exportError = kept.length ? 'EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE' : 'EXPORT_VOLUME_UNSUPPORTED';
          local.exportKind = 'draft';
          local.kept = kept;
        }
        else { local.exportError = r?.code || 'NOT_AVAILABLE'; local.exportKind = 'draft'; local.kept = r?.preserved || []; }
        await refresh(); return;
      }
      case 'dismiss-notice': {
        if (!arg || !sid || typeof api?.dismissNotice !== 'function') break;
        const idx = Math.max(0, [...shell.querySelectorAll('button[data-act="dismiss-notice"]')].findIndex(b => (b.dataset.arg || '') === arg));
        local.busy = true; draw();
        const r = await api.dismissNotice({ storeId: sid, noticeId: arg, requestId: rid() });
        if (!stillHere()) return;
        local.busy = false;
        if (r?.ok === true) {
          local.error = ''; local.notice = SF_TEXT.dismissNoticeDone;
          await refresh('refresh', { focusAfterDismiss: { ok: true, noticeId: arg, idx } }); return;
        }
        done(r);
        await refresh('refresh', { focusAfterDismiss: { ok: false, noticeId: arg, idx } }); return;
      }
      case 'wipe': local.wiping = true; break;
      case 'wipe-no': local.wiping = false; break;
      case 'wipe-yes': {
        const tok = snap?.wipeTokens?.store || '';
        // 지우기 전에 예약해 둔 다시 읽기, 앞서 나간 읽기의 늦은 답, 쓰던 글과 편집, 열어 둔 그림부터 버린다(솔리오 통합 합류 설계 5-6절)
        storeSeq++; mediaSeq++;
        const mine = storeSeq;
        if (poll) { clearInterval(poll); poll = null; }
        const before = local;
        revokeAllMedia(); clock.reset();
        local = { ...fresh(), busy: true, wiping: true }; draw();
        let r;
        try { r = await api.wipe({ scope: 'store', storeId: sid, confirmToken: tok, requestId: rid() }); } catch { r = { ok: false, code: 'NOT_AVAILABLE' }; }
        if (!openFlag || mine !== storeSeq) return;
        done(r);
        if (r?.ok) {
          revokeAllMedia(); clock.reset();
          local = fresh();
          local.notice = SF_TEXT.wiped;
          local.kept = r.preserved || [];
        } else {
          // 지우지 못했으면 버렸던 글과 편집을 되돌려 놓는다. 그림은 방금 놓았으니 다시 읽는다
          local = { ...before, media: fresh().media, busy: false, wiping: false, rendering: false, pendingRunId: '', error: local.error, kept: r?.preserved || before.kept };
        }
        await refresh(); return;
      }
      default: return;
    }
    draw();
  }
  function onClick(e) {
    const b = e.target?.closest ? e.target.closest('button[data-act]') : null;
    if (!b || b.disabled || !shell.contains(b)) return;
    void act(b.dataset.act, b.dataset.arg || '', b).catch(() => { local.busy = false; local.rendering = false; local.error = 'NOT_AVAILABLE'; draw(); });
  }
  function onInput(e) {
    const t = e.target;
    const name = t?.dataset?.field;
    if (!name) return;
    const v = String(t.value ?? '');
    if (name === 'brief') local.brief = v;
    else if (name.startsWith('fact:')) local.facts[name.slice(5)] = v;
    else if (name.startsWith('brand:')) local.brand[name.slice(6)] = v;
    else if (name === 'mascotName' && local.declare) local.declare.mascotName = v;
    else if (name.startsWith('cap:')) { local.edits['c' + name.slice(4)] = v; clock.touch(); }
    else if (name === 'last') { local.edits.last = v; clock.touch(); }
    // A1 · CA1: 사실·소개 입력이 바뀌면 이전 INSUFFICIENT_STORE_ASSETS 잠금을 풀어 영상 만들기 단추를 다시 켠다
    if (local.planError && (name.startsWith('fact:') || name === 'brief' || name.startsWith('brand:'))) {
      local.planError = '';
      draw();
    }
  }
  // 안내 닫기 단추에서 Enter · Space를 꾹 눌러 생기는 반복 keydown은 막아 남은 안내가 줄줄이 닫히지 않게 한다(새로 누른 Enter는 그대로)
  function onKeydown(e) {
    if (e.repeat !== true || !(e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')) return;
    const b = e.target?.closest?.('button[data-act="dismiss-notice"]');
    if (b && shell.contains(b)) e.preventDefault?.();
  }
  shell.addEventListener('click', onClick);
  shell.addEventListener('keydown', onKeydown);
  shell.addEventListener('input', onInput);
  frame.addEventListener('keydown', e => { if (e.key === 'Escape' && !inRoom) { e.preventDefault?.(); close(); } });
  // A2 · CA2: 모달 dialog의 네이티브 Escape(cancel)와 close 이벤트를 받아 openFlag · 폴링 · 리스너를 빠짐없이 정리한다
  frame.addEventListener('cancel', e => { if (!inRoom) { e.preventDefault?.(); close(); } });
  frame.addEventListener('close', () => { if (openFlag && !inRoom) close(); });

  function open() {
    if (openFlag) return true;
    openFlag = true;
    storeSeq++; mediaSeq++; pendingStoreId = '';
    clock.reset();
    roomSessionId = rid();
    snap = null; local = fresh();
    (host || doc.body).append(frame);
    if (!inRoom && typeof frame.showModal === 'function') { try { frame.showModal(); } catch { frame.setAttribute('open', ''); } }
    draw();
    if (typeof api?.onProgress === 'function') unsub = api.onProgress(() => { if (openFlag) void refresh('poll'); });
    void refresh('enter_room');
    return true;
  }
  function close() {
    if (!openFlag) return;
    openFlag = false;
    storeSeq++; mediaSeq++; pendingStoreId = '';
    clock.reset();
    if (poll) { clearInterval(poll); poll = null; }
    if (unsub) { try { unsub(); } catch { /* 무시 */ } unsub = null; }
    revokeAllMedia();
    if (!inRoom && typeof frame.close === 'function') { try { frame.close(); } catch { /* 무시 */ } }
    frame.remove();
    onClose();
  }
  return { open, close, isOpen: () => openFlag, frame, act, refresh, sceneNow: () => buildShortformScene({ snapshot: snap, local }), setLocal: patch => { Object.assign(local, patch); draw(); } };
}
