function isImage(b) {
  const png = b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return png || jpg;
}
async function takeImage(f) {
  if (S.ocrJob || S.orgJob || hold) {
    alertMsg(T.busy);
    return;
  }
  alertMsg('');
  dropImage();
  const bad = R.text.value.trim() ? T.hasText
    : !f || !/^image\/(png|jpeg)$/.test(f.type) || f.size <= 0 || f.size > LIMIT.bytes ? T.file : '';
  if (bad) {
    alertMsg(bad);
    sync();
    return;
  }
  S.gen++;
  clearResult();
  dropOnce();
  sync();
  const g = S.gen;
  let bytes;
  try {
    bytes = new Uint8Array(await f.arrayBuffer());
  } catch (e) {
    bytes = null;
  }
  if (disposed || g !== S.gen) return;
  if (!bytes || !isImage(bytes)) {
    alertMsg(T.file);
    return;
  }
  S.image = { bytes };
  R.imageInfo.textContent = `캡처 1장 준비됨 (${(f.size / 1048576).toFixed(1)}MB). 글자 읽기를 눌러 주세요.`;
  sync();
}

async function readImage() {
  if (!S.image || S.ocrJob || S.orgJob || onHold()) return;
  const bytes = S.image.bytes;
  dropImage();
  if (R.text.value.trim()) {
    alertMsg(T.hasText);
    sync();
    return;
  }
  fresh();
  const job = { gen: S.gen };
  S.ocrJob = job;
  alertMsg('');
  say(T.reading);
  sync();
  const res = await call('chatOcr', { bytes });
  if (disposed) return;
  if (S.ocrJob !== job) {
    if (!S.ocrJob && !S.orgJob) say(T.lateImage);
    return;
  }
  S.ocrJob = null;
  sync();
  if (job.gen !== S.gen) {
    say(T.lateImage);
    return;
  }
  if (!res.ok) {
    say('');
    alertMsg(res.message);
    return;
  }
  const got = typeof res.data.text === 'string' ? res.data.text.trim() : '';
  const bad = R.text.value.trim() ? T.hasText
    : !got ? '캡처에서 글자를 찾지 못했습니다. 주문 글을 직접 붙여넣어 주세요.'
      : len(got) > LIMIT.text ? '캡처에서 읽은 글이 6000자를 넘어 넣지 않았습니다. 잘라내지 않으니 주문 글을 나눠서 붙여넣어 주세요.' : '';
  if (bad) {
    say('');
    alertMsg(bad);
    return;
  }
  R.text.value = got;
  S.gen++;
  S.fromOcr = true;
  clearResult();
  updateCount();
  say(T.ocrCheck);
  sync();
  R.text.focus();
}

async function organize() {
  if (S.ocrJob || S.orgJob || !S.rules || (S.ruleJob && S.ruleJob.save)) return;
  if (R.reply.value.trim()) {
    say(T.moreHelp);
    R.reply.focus();
    return;
  }
  const text = R.text.value;
  if (!text.trim()) {
    alertMsg('주문 글을 먼저 넣어 주세요.');
    R.text.focus();
    return;
  }
  if (len(text) > LIMIT.text) {
    alertMsg(T.tooLong);
    return;
  }
  if (!keepDraft('organize')) return;
  const input = { text, revision: S.rules ? S.rules.revision : 'unavailable' };
  if (S.once) input.once = { leadHours: S.once.leadHours, freeLetters: S.once.freeLetters };
  const job = { gen: S.gen, draft: R.draft.value };
  S.orgJob = job;
  note('');
  alertMsg('');
  say(T.organizing);
  sync();
  const res = await call('chatOrganize', input);
  if (disposed) return;
  if (S.orgJob !== job) {
    if (!S.orgJob && !S.ocrJob) say(T.late);
    return;
  }
  S.orgJob = null;
  sync();
  if (job.gen !== S.gen) {
    say(T.late);
    return;
  }
  if (!res.ok) {
    say('');
    if (res.code === 'STALE') return onStale();
    alertMsg(res.message);
    return;
  }
  if (R.draft.value !== job.draft) holdDraft();
  if (S.offered) {
    S.offered = false;
    R.book.invalidate();
  }
  const held = res.data.review === true && !!S.base && !S.base.review;
  showResult(res.data, held);
  settle(res.data, input.revision, held);
  S.organized = true;
  say(held ? '' : res.data.review === true ? T.reviewed : R.draftBox.hidden ? T.noDraft : T.organized);
  sync();
}

function showResult(d, held) {
  const f = d.fields && typeof d.fields === 'object' ? d.fields : {};
  R.fields.replaceChildren();
  for (const [key, label] of FIELDS) {
    const v = f[key] == null ? '' : String(f[key]).trim();
    const box = el('div');
    box.append(el('dt', null, label), el('dd', v ? null : 'is-empty', v || '빠짐'));
    R.fields.append(box);
  }
  const review = d.review === true;
  const summary = typeof d.summary === 'string' ? d.summary : '';
  const draft = !review && typeof d.draft === 'string' ? d.draft : '';
  R.fields.hidden = held === true;
  R.review.hidden = !review;
  R.summary.textContent = summary;
  R.summary.hidden = held === true || !summary;
  R.draft.value = draft;
  S.draftOrig = draft;
  S.draftWarn = null;
  R.draftBox.hidden = !draft;
  R.empty.hidden = true;
  R.result.hidden = false;
}

async function copyDraft() {
  const v = R.draft.value;
  const g = S.gen;
  if (S.ocrJob || S.orgJob || R.result.hidden || R.draftBox.hidden) {
    alertMsg('지금 주문으로 정리한 초안이 없어 복사하지 않았습니다.');
    return;
  }
  if (!v.trim()) {
    alertMsg('복사할 초안이 비어 있습니다.');
    return;
  }
  let ok = false;
  try {
    await navigator.clipboard.writeText(v);
    ok = true;
  } catch (e) {
    if (disposed || g !== S.gen || R.result.hidden || R.draftBox.hidden || R.draft.value !== v) return;
    R.draft.focus();
    R.draft.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
  }
  if (disposed || g !== S.gen || R.draft.value !== v) return;
  say(ok ? '초안을 복사했습니다. 보내기 전에 한 번 더 확인해 주세요.' : '자동 복사가 막혔습니다. 선택된 초안을 Ctrl+C로 복사해 주세요.');
}

const RULE_WORD = /^(레터링|문구|글씨|글자|최소|준비|시간|예약|무료|픽업)/;
function editedPart(before, after) {
  const a = Array.from(before);
  const b = Array.from(after);
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const old = a.slice(s, a.length - e).join('');
  const mid = b.slice(s, b.length - e).join('');
  if (!/\S/.test(old + mid)) return '';
  const words = (t) => t.split(/\s+/).map((w) => w.replace(/^[.,!?~]+|[.,!?~]+$/g, '')).filter(Boolean);
  const ow = words(old);
  const mw = words(mid);
  for (let i = 0; i + 1 < mw.length; i++) {
    if (RULE_WORD.test(mw[i]) && RULE_WORD.test(mw[i + 1])) continue;
    for (let j = 0; j + 1 < ow.length; j++) {
      if (mw[i] === ow[j] && mw[i + 1] === ow[j + 1]) return null;
    }
  }
  const sp = (c) => /\s/.test(c);
  const stop = (c) => /[.!?]/.test(c);
  if (!/\S/.test(mid) || (/^\d+$/.test(mid.trim()) && /^\d*$/.test(old.trim()))) {
    let i = s;
    let j = s;
    while (i > 0 && !stop(b[i - 1]) && b[i - 1] !== '\n') i--;
    while (j < b.length && !stop(b[j]) && b[j] !== '\n') j++;
    while (j < b.length && stop(b[j])) j++;
    const line = b.slice(i, j).join('').trim();
    return /\d|최소|무료|하루|이틀|사흘|나흘/.test(line) ? line : '';
  }
  let end = b.length - e;
  while (s < end && sp(b[s])) s++;
  while (end > s && sp(b[end - 1])) end--;
  if (s >= end) return '';
  while (s > 0 && !sp(b[s - 1]) && !stop(b[s - 1])) s--;
  while (end < b.length && !sp(b[end]) && !stop(b[end - 1])) end++;
  for (let n = 0; n < 3; n++) {
    let i = s;
    while (i > 0 && sp(b[i - 1])) i--;
    if (b.slice(i, s).includes('\n')) break;
    let j = i;
    while (j > 0 && !sp(b[j - 1])) j--;
    const w = b.slice(j, i).join('');
    if (!w || !RULE_WORD.test(w) || stop(w.slice(-1))) break;
    s = j;
  }
  return b.slice(s, end).join('').trim();
}
function suggestFromEdit() {
  if (!canEdit()) {
    alertMsg(T.unavailable);
    return;
  }
  const part = editedPart(S.draftOrig, R.draft.value);
  if (part === null) {
    openEditor();
    R.ruleText.value = '';
    S.suggestGen++;
    explain();
    alertMsg('두 곳 이상 고쳐 사이의 원문이 섞일 수 있어 옮기지 않았습니다. 기준 문장 칸에 직접 적어 주세요.', 'text');
    R.ruleText.focus();
    return;
  }
  if (!part) {
    alertMsg('직접 고친 부분이 없습니다. 초안에서 기준 문장을 고친 뒤 눌러 주세요.');
    return;
  }
  if (len(part) > LIMIT.rule) {
    openEditor();
    R.ruleText.focus();
    alertMsg('고친 부분이 500자를 넘습니다. 기준 문장만 짧게 고쳐 주세요.', 'text');
    return;
  }
  openEditor();
  R.ruleText.value = part;
  S.suggestGen++;
  alertMsg('', true);
  explain();
  say('직접 고친 부분만 기준 문장 칸에 옮겼습니다. 확인하고 제안 미리보기를 눌러 주세요.', 'text');
  R.ruleText.focus();
}

function resetAll() {
  if (onHold() || !keepDraft('reset')) return;
  S.ocrJob = null;
  S.orgJob = null;
  dropImage();
  fresh();
  S.once = null;
  R.text.value = '';
  note('');
  closeEditor();
  R.confirm.hidden = true;
  alertMsg('');
  say(T.fresh);
  updateCount();
  sync();
  R.text.focus();
}

function onPaste(e) {
  const cd = e.clipboardData;
  const imgs = cd ? Array.from(cd.files || []).filter((f) => f.type.startsWith('image/')) : [];
  if (imgs.length) {
    e.preventDefault();
    if (e.target === R.text && imgs.length === 1) return takeImage(imgs[0]);
    alertMsg(e.target === R.text ? T.file : T.pasteHere);
    sync();
    return null;
  }
  const limits = new Map([[R.text, LIMIT.text], [R.ruleText, LIMIT.rule]]);
  if (limits.has(e.target) && !fits(e.target, cd ? cd.getData('text/plain') : '', limits.get(e.target))) {
    e.preventDefault();
    alertMsg(T.pasteLong, e.target === R.ruleText ? 'text' : false);
  }
}

function wire() {
  let whole = false;
  on(R.text, 'beforeinput', () => {
    const t = R.text;
    whole = t.value !== '' && t.selectionStart === 0 && t.selectionEnd === t.value.length;
  });
  on(R.text, 'input', () => {
    const swap = whole || !R.text.value.trim();
    whole = false;
    S.gen++;
    dropImage();
    if (swap) fresh();
    else holdDraft();
    R.same.checked = false;
    clearResult();
    dropOnce();
    updateCount();
    sync();
  });
  on(R.text, 'keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      return organize();
    }
    return null;
  });
  on(R.root, 'paste', onPaste);
  on(R.pick, 'click', () => {
    if (onHold()) return null;
    if (!R.text.value.trim()) return R.file.click();
    dropImage();
    alertMsg(T.hasText);
    return sync();
  });
  on(R.file, 'cancel', () => sync());
  on(R.file, 'change', () => {
    const files = Array.from(R.file.files || []);
    R.file.value = '';
    if (!files.length) return sync();
    if (files.length !== 1) {
      alertMsg(T.file);
      return sync();
    }
    return takeImage(files[0]);
  });
  on(R.read, 'click', readImage);
  on(R.reply, 'input', touched);
  on(R.same, 'change', () => sync());
  on(R.add, 'click', addReply);
  on(R.wipe, 'click', (e) => {
    if (!(e.detail > 1)) wipeReply();
  });
  on(R.fill, 'click', sendSpec);
  on(R.go, 'click', organize);
  on(R.reset, 'click', resetAll);
  on(R.onceOff, 'click', () => {
    if (!keepDraft('onceOff')) return;
    alertMsg('');
    S.once = null;
    S.gen++;
    clearResult(T.ruleGone);
    say('이번만 적용을 풀었습니다.');
    sync();
  });
  on(R.copy, 'click', copyDraft);
  on(R.fromEdit, 'click', suggestFromEdit);
  on(R.reload, 'click', loadRules);
  on(R.edit, 'click', () => {
    openEditor();
    R.lead.focus();
  });
  on(R.cancel, 'click', () => {
    closeEditor();
    alertMsg('', true);
    say('편집하던 기준을 되돌렸습니다.', true);
    R.edit.focus();
  });
  on(R.ruleText, 'input', () => {
    S.suggestGen++;
    meterRule();
  });
  for (const n of [R.lead, R.free]) {
    on(n, 'input', () => {
      S.suggestGen++;
      explain();
    });
  }
  on(R.draft, 'input', () => { S.draftWarn = null; });
  on(R.suggest, 'click', suggest);
  on(R.once, 'click', applyOnce);
  on(R.save, 'click', saveRules);
  on(R.undo, 'click', () => commit('chatUndo', { revision: S.rules.revision }, '바로 전 기준으로 되돌렸습니다.'));
  on(R.del, 'click', () => {
    closeEditor();
    R.confirm.hidden = false;
    R.delNo.focus();
  });
  on(R.delNo, 'click', () => {
    R.confirm.hidden = true;
    R.del.focus();
  });
  on(R.delYes, 'click', () => commit('chatClear', { revision: S.rules.revision }, '저장한 기준과 이전본을 모두 지웠습니다.'));
}

function place(root) {
  // 견적 비서의 「메신저 주문」 자리가 있으면 그 안에 펼쳐 둔다.
  const host = document.getElementById('scx-host');
  if (host) {
    if (R.root.parentNode !== host) host.append(R.root);
    R.root.open = true;
    return;
  }
  const shell = root.querySelector('.shell');
  if (!shell) {
    root.prepend(R.root);
    return;
  }
  const top = shell.firstElementChild;
  if (top && top !== R.root) shell.insertBefore(R.root, top.nextSibling);
  else shell.prepend(R.root);
}

function dispose() {
  disposed = true;
  S.gen++;
  S.suggestGen++;
  S.image = null;
  S.once = null;
  if (observer) observer.disconnect();
  if (R && R.root) R.root.remove();
  S.base = S.valid = S.kept = null;
  S.added = [];
  if (R && R.reply) R.reply.value = '';
  if (R && R.book) R.book.reset();
}
