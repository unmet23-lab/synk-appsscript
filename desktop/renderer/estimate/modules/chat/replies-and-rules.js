function dropOnce() {
  if (!S.once) return;
  S.once = null;
  say(T.onceOff);
}
function clearResult(why) {
  R.result.hidden = true;
  R.empty.hidden = false;
  R.fields.replaceChildren();
  R.summary.textContent = '';
  R.draft.value = '';
  S.draftOrig = '';
  S.draftWarn = null;
  S.organized = false;
  S.valid = null;
  R.diff.hidden = true;
  R.diffList.replaceChildren();
  const was = S.offered;
  S.offered = false;
  if (R.book.invalidate() === true && was) note(why || T.srcGone);
}
function note(m) {
  R.note.textContent = m;
}
function meterRule() {
  const n = len(R.ruleText.value.trim());
  const m = n > LIMIT.rule ? T.ruleLong : '';
  R.ruleCount.textContent = `${n} / 500자`;
  if (R.ruleOver.textContent !== m) R.ruleOver.textContent = m;
}
function joined() {
  const add = R.reply.value;
  return len(R.text.value) + (add ? 1 + len(add) : 0);
}
function canAdd() {
  const free = !S.ocrJob && !S.orgJob && !!S.rules && !(S.ruleJob && S.ruleJob.save);
  return free && !!R.text.value.trim() && !!R.reply.value.trim() && R.same.checked && joined() <= LIMIT.text;
}
function tail() {
  const last = S.added[S.added.length - 1];
  return last && R.text.value.endsWith(`\n${last.text}`) ? last : null;
}
function holdDraft() {
  if (R.result.hidden || R.draftBox.hidden || R.draft.value === S.draftOrig || !R.draft.value.trim()) return;
  R.keptText.textContent = R.draft.value;
  R.keptBox.hidden = false;
}
function dropKept() {
  S.kept = null;
  R.keptText.textContent = '';
  R.keptBox.open = false;
  R.keptBox.hidden = true;
}
function fresh() {
  S.gen++;
  S.base = null;
  S.added = [];
  S.fromOcr = false;
  R.reply.value = '';
  R.same.checked = false;
  dropKept();
  clearResult();
  R.book.reset();
}
function forgetBase() {
  const had = !!S.base;
  S.base = null;
  for (const a of S.added) a.base = null;
  clearResult(T.ruleGone);
  if (had) note(T.ruleGone);
}
function touched() {
  S.gen++;
  holdDraft();
  clearResult();
  dropOnce();
  R.same.checked = false;
  updateCount();
  sync();
}
async function addReply() {
  if (!canAdd() || onHold()) return;
  const add = R.reply.value;
  S.added.push({ text: add, base: S.base });
  R.text.value = `${R.text.value}\n${add}`;
  R.reply.value = '';
  R.same.checked = false;
  S.gen++;
  dropOnce();
  updateCount();
  await organize();
  if (disposed) return;
  const to = !R.result.hidden ? R.diff : R.alert.textContent ? R.alert : null;
  if (to && to.scrollIntoView) to.scrollIntoView({ block: 'nearest' });
}
function wipeReply() {
  if (S.ocrJob || S.orgJob || onHold()) return;
  const last = tail();
  if (R.reply.value) {
    R.reply.value = '';
  } else if (last) {
    R.text.value = R.text.value.slice(0, -(len(last.text) + 1));
    S.added.pop();
    S.base = last.base;
  } else {
    return;
  }
  touched();
  R.reply.focus();
}
function settle(d, revision, held) {
  const f = d.fields && typeof d.fields === 'object' ? d.fields : {};
  const now = {};
  for (const [key] of FIELDS) now[key] = f[key] == null ? '' : String(f[key]).trim();
  const review = d.review === true;
  const old = S.base;
  R.diffList.replaceChildren();
  if (old) {
    for (const [key, label] of FIELDS) {
      const changed = old.fields[key] !== now[key];
      const item = el('li', changed ? 'is-changed' : null);
      item.append(el(changed ? 'strong' : 'span', null, `${label} 전 ${old.fields[key] || '빠짐'}, 후 ${now[key] || '빠짐'}`));
      R.diffList.append(item);
    }
  }
  R.diff.hidden = !old;
  if (!held) S.base = { fields: now, review };
  const full = !review && !R.draftBox.hidden && FIELDS.every(([key]) => now[key]);
  S.valid = full ? { fields: now, revision } : null;
  if (held) note(T.held);
}
function sendSpec() {
  const v = S.valid;
  if (!v || S.ocrJob || S.orgJob || R.result.hidden || v.revision !== S.rules.revision) return;
  const none = /^(?:(?:레터링|문구)\s*)?(?:없음|없이|안\s*함|필요\s*없음)$/.test(v.fields.lettering);
  if (R.book.offer({ ...v.fields, lettering: !none }) === true) S.offered = true;
}
function dropImage() {
  S.image = null;
  R.file.value = '';
  R.imageInfo.textContent = '';
}
function keepDraft(key) {
  const edited = !R.result.hidden && !R.draftBox.hidden && R.draft.value !== S.draftOrig;
  const kept = key === 'reset' && !R.keptBox.hidden;
  if ((!edited && !kept) || S.draftWarn === key) return true;
  S.draftWarn = key;
  alertMsg(T.draftKeep, key !== 'organize' && key !== 'onceOff' && key !== 'reset');
  return false;
}
function fillNums(r) {
  R.lead.value = r && r.leadHours != null ? String(r.leadHours) : '';
  R.free.value = r && r.freeLetters != null ? String(r.freeLetters) : '';
  explain();
}
function openEditor() {
  if (!canEdit()) return;
  if (R.editor.hidden) fillNums(S.rules);
  R.editor.hidden = false;
  R.confirm.hidden = true;
  R.rules.open = true;
}
function closeEditor() {
  R.editor.hidden = true;
  R.ruleText.value = '';
  S.suggestGen++;
  fillNums(S.rules);
}

function sync() {
  const busy = !!(S.ocrJob || S.orgJob);
  R.pick.disabled = busy;
  R.read.disabled = busy || !S.image;
  R.copy.disabled = busy;
  R.more.hidden = !S.base && !S.added.length && !R.reply.value;
  R.add.disabled = !canAdd();
  R.wipe.disabled = busy || (!R.reply.value && !tail());
  R.fillRow.hidden = !S.valid || S.valid.revision !== S.rules.revision;
  R.fill.disabled = busy || !!(S.ruleJob && S.ruleJob.save);
  R.go.disabled = busy || !S.rules || !!(S.ruleJob && S.ruleJob.save) || !R.text.value.trim();
  R.go.textContent = S.orgJob ? '정리하는 중' : S.organized ? '다시 정리' : '확인 후 정리';
  R.imageInfo.hidden = !S.image;
  R.ocrNote.hidden = !S.fromOcr;
  R.onceBox.hidden = !S.once;
  if (S.once) R.onceText.textContent = `이번 주문에만 적용: ${describe(S.once)}`;

  const rb = !!S.ruleJob;
  const ok = canEdit();
  const r = S.rules;
  R.ruleSum.textContent = S.unavailable ? '저장된 기준을 읽지 못했습니다' : r ? describe(r) : '불러오는 중';
  R.unavail.hidden = !S.unavailable;
  R.reload.disabled = rb;
  R.edit.disabled = rb || !ok;
  R.undo.disabled = rb || busy || !ok || !r.canUndo;
  R.del.disabled = rb || !ok || (r.leadHours == null && r.freeLetters == null && !r.canUndo);
  R.suggest.disabled = rb || !ok;
  for (const b of [R.once, R.save, R.delYes]) b.disabled = rb || busy || !ok;
  R.cancel.disabled = R.delNo.disabled = rb && S.ruleJob.save === true;
  R.fromEdit.disabled = rb || !ok;
  if (!ok) {
    R.editor.hidden = true;
    R.confirm.hidden = true;
  }
}

function setRules(d) {
  const rev = d && typeof d.revision === 'string' ? d.revision : null;
  if (!d || d.unavailable === true || rev === null) {
    S.rules = { revision: rev === null ? 'unavailable' : rev, leadHours: null, freeLetters: null, canUndo: false };
    S.unavailable = true;
  } else {
    S.rules = { revision: rev, leadHours: asNum(d.leadHours), freeLetters: asNum(d.freeLetters), canUndo: d.canUndo === true };
    S.unavailable = false;
  }
}

async function loadRules(force) {
  if (S.ruleJob && force !== true) return false;
  const job = {};
  S.ruleJob = job;
  sync();
  const res = await call('chatRules', {});
  if (disposed || S.ruleJob !== job) return false;
  S.ruleJob = null;
  const was = S.unavailable;
  const prev = S.rules ? S.rules.revision : null;
  setRules(res.ok ? res.data : null);
  if (prev !== null && prev !== S.rules.revision) {
    S.gen++;
    S.once = null;
    dropKept();
    forgetBase();
  }
  if (S.unavailable) R.rules.open = true;
  alertMsg(res.ok ? '' : res.message, true);
  if (res.ok && (S.unavailable || was)) say(S.unavailable ? '내 공방 기준을 읽지 못해 아래에 펼쳐 두었습니다.' : '저장된 기준을 다시 불러왔습니다.', true);
  if (R.editor.hidden) fillNums(S.rules);
  sync();
  return res.ok && !S.unavailable;
}

async function onStale(at) {
  S.gen++;
  S.once = null;
  dropKept();
  forgetBase();
  closeEditor();
  R.confirm.hidden = true;
  say('');
  sync();
  if (await loadRules(!(S.ruleJob && S.ruleJob.save))) alertMsg(T.staleLoaded, at);
}

async function commit(name, input, done) {
  if (S.ruleJob || S.ocrJob || S.orgJob || !canEdit() || !keepDraft(name)) return;
  const job = { save: true };
  S.ruleJob = job;
  alertMsg('', true);
  sync();
  const res = await call(name, input);
  if (disposed || S.ruleJob !== job) return;
  S.ruleJob = null;
  if (!res.ok) {
    if (res.code === 'STALE') return onStale(true);
    alertMsg(res.message, true);
    sync();
    return;
  }
  setRules(res.data);
  S.gen++;
  S.once = null;
  forgetBase();
  closeEditor();
  R.confirm.hidden = true;
  say(R.text.value.trim() ? `${done} 바뀐 기준으로 확인 후 정리를 다시 눌러 주세요.` : done, true);
  sync();
}

function saveRules() {
  const v = readNums();
  if (v) commit('chatSave', { revision: S.rules.revision, leadHours: v.leadHours, freeLetters: v.freeLetters }, T.saved);
}
function applyOnce() {
  if (S.ocrJob || S.orgJob) return;
  if (R.reply.value.trim()) {
    say(T.moreHelp, true);
    R.reply.focus();
    return;
  }
  if (!R.text.value.trim()) {
    alertMsg('주문 글을 먼저 넣은 뒤 이번만 적용을 눌러 주세요.');
    R.text.focus();
    return;
  }
  const v = readNums();
  if (!v || !keepDraft('once')) return;
  S.once = v;
  S.gen++;
  clearResult(T.ruleGone);
  alertMsg('', true);
  say('이번 주문에만 적용했습니다. 저장되지 않으며, 정리를 다시 눌러야 반영됩니다.', true);
  sync();
}

async function suggest() {
  if (S.ruleJob || !canEdit()) return;
  const text = R.ruleText.value.trim();
  if (!text) {
    alertMsg('기준 문장을 먼저 적어 주세요.', 'text');
    R.ruleText.focus();
    return;
  }
  if (len(text) > LIMIT.rule) {
    meterRule();
    R.ruleText.focus();
    return;
  }
  const g = ++S.suggestGen;
  const job = {};
  S.ruleJob = job;
  alertMsg('', true);
  sync();
  const res = await call('chatSuggest', { text });
  if (disposed || S.ruleJob !== job) return;
  S.ruleJob = null;
  sync();
  if (R.editor.hidden) return;
  if (g !== S.suggestGen) {
    say(T.late, 'text');
    return;
  }
  if (!res.ok) {
    alertMsg(res.message, 'text');
    return;
  }
  const lead = asNum(res.data.leadHours);
  const free = asNum(res.data.freeLetters);
  if (lead !== null) R.lead.value = String(lead);
  if (free !== null) R.free.value = String(free);
  explain();
  say(lead === null && free === null
    ? '문장에서 숫자 기준을 찾지 못했습니다. 숫자 칸에 직접 적어 주세요.'
    : '제안한 숫자를 칸에 넣었습니다. 아직 저장되지 않았으니 확인 후 골라 주세요.', 'text');
}
