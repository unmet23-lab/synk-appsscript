'use strict';
/* Solio Pick ↔ 내 모티프 연동 어댑터(WaveA_정밀계약_20261209.md 1.1절 v3.1).
   solio-motif-desktop.cjs의 공개 API(snapshot, upsertOverlay, deleteOverlay, feedbackTone)만 부른다. packages/motif와 서버 파일은 건드리지 않는다.
   - scopeKind !== 'self'이면 개인 · 회사 모티프 모두 거부(PROJECT_SCOPE_ISOLATED)
   - 모든 모티프 호출의 직전과 직후에 assertAuth()로 호출을 시작한 회원 · 세대를 다시 확인한다(바뀌었으면 AUTH_CHANGED로 멈춘다)
   - Pick이 쓰는 조각은 늘 「[Pick] <요약> [/Pick]」 구간이고, 마지막으로 쓴 정확한 블록의 SHA-256을 rubric.motifMeta[domain].lastWrittenPickBlockHash에 둔다.
     쓰기 직전에는 쓸 블록의 해시를 pendingBlockHash로 먼저 원자 저장해, 응답을 받기 전에 끊겨도 다음 재시도에서 Pick 자신의 블록으로 알아본다
   - 슬롯 안 Pick 구간의 해시가 다르거나 마커가 짝이 맞지 않으면 사용자 직접 편집본으로 보고 손대지 않는다(SLOT_USER_MODIFIED)
   - 사용자 원문(userPart)은 1글자도 자르지 않고 안쪽 공백도 그대로 둔다. 210자(코드 포인트)를 넘거나, 모티프 상한 240(UTF-16) 안에
     최소 요약도 못 넣으면 덮어쓰지 않는다(SLOT_USER_CONTENT_FULL, 영구 비재시도)
   - 규칙 0개 재조정: userPart가 있으면 upsertOverlay({ value: userPart })로 Pick 구간만 걷고, userPart === ''이고 Pick 블록만 있을 때만 deleteOverlay
   - 쓰기와 지우기는 방금 본 wipe_epoch와 슬롯 값을 CAS(expectedWipeEpoch, expectedValue)로 함께 넘긴다. 어긋나면 큐를 남기고 새 스냅샷으로 한 번 다시 본다
   - pendingMotifOps 재시도 큐와 실제 파기 감지. 모티프 스냅샷의 local_wipe_seq(이 기기에서 파기가 확정될 때만 하나씩 오른다)를
     기준값 lastMotifWipeSeq와 「다른가」로만 대조한다(wipe_epoch로 대신하지 않는다). 유예 중(pending_wipe)이나 원장을 읽지 않은
     보호 스냅샷(guarded)에서는 쓰지 않고, 파기 취소(cancelWipe)와 새 PC의 에포크 재조정은 순번을 올리지 않으니 연동을 지우지 않는다 */
const crypto = require('node:crypto');

const fail = code => Object.assign(new Error(code), { code });
const sha256 = text => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

/* 도메인 → 모티프 슬롯 정본표와 요약 말은 엔진과 하나다 */
const { MOTIF_SLOTS, pickSummaryOf } = require('./solio-pick-engine.cjs');
const SLOT_MAX = 240;
const USER_PART_MAX = 210;
const OPEN = '[Pick]';
const CLOSE = '[/Pick]';
/* 다시 시도해도 결과가 같은 모티프 거절(영구 비재시도). 그 밖의 실패는 일시적이라 큐에 남긴다 */
const MOTIF_PERMANENT = new Set(['VALUE', 'OVERLAY_LIMIT_REACHED', 'HIGH_RISK_BLOCKED', 'COMPARTMENT_FORBIDDEN', 'CONSENT_REQUIRED']);
const CAS_CODES = new Set(['WIPE_EPOCH_STALE', 'OVERLAY_CONFLICT']);
/* 쓰기 전에 거절되어 슬롯이 바뀌지 않았다고 확정할 수 있는 코드.
   AUTH_CHANGED · SECURE_STORAGE_UNAVAILABLE · DECRYPT_FAILED는 원장 저장 뒤 응답 스냅샷 단계에서도 나올 수 있어 넣지 않는다 */
const PRE_COMMIT_REJECT = new Set([...CAS_CODES, ...MOTIF_PERMANENT, 'WIPE_PENDING', 'UNDER_14_QUARANTINED', 'SIGNED_OUT', 'ENCRYPTION_UNAVAILABLE']);
const PERMANENT = new Set(['SLOT_USER_CONTENT_FULL', 'SLOT_USER_MODIFIED']);
const CAS_ATTEMPTS = 2;

const blockOf = summary => `${OPEN} ${summary} ${CLOSE}`;
const countOf = (text, mark) => text.split(mark).length - 1;

/* 지금 슬롯 값을 Pick 소유 구간과 사용자 원문으로 나눈다.
   knownHashes는 Pick이 쓴 블록의 해시(마지막으로 쓴 것, 쓰기 직전 예정한 것)다.
   마커가 하나라도 있는데 [Pick] … [/Pick] 한 쌍이 정확히 하나가 아니면(닫히지 않음, 짝 어긋남, 중첩, 여러 개) 사용자 편집본으로 본다 */
function splitSlot(value, knownHashes, { leadingSpace = false, leadingSpacePrefixHash = undefined, legacySeparator = false } = {}) {
  const text = typeof value === 'string' ? value : '';
  const hashes = (Array.isArray(knownHashes) ? knownHashes : [knownHashes]).filter(h => typeof h === 'string' && h);
  const opens = countOf(text, OPEN), closes = countOf(text, CLOSE);
  if (opens === 0 && closes === 0) return { userPart: text.trim(), owned: false, modified: false };
  const start = text.indexOf(OPEN), close = text.indexOf(CLOSE);
  if (opens !== 1 || closes !== 1 || close < start) return { userPart: text.trim(), owned: false, modified: true };
  const end = close + CLOSE.length;
  const block = text.slice(start, end);
  const blockHash = sha256(block);
  if (!hashes.includes(blockHash)) return { userPart: text.trim(), owned: false, modified: true };
  // Pick이 블록 앞에 붙인 구분 공백 1칸만 걷는다. 사용자가 둔 공백과 블록 뒤(after)의 공백은 1칸도 자르지 않는다.
  // leadingSpacePrefixHash가 있으면 공백 앞 글이 Pick이 붙일 때의 사용자 원문 그대로일 때만 걷고(GA5), null이면 Pick 단독 블록이라 걷지 않는다.
  // 두 표식이 모두 없는 옛 메타(legacySeparator)는 공백이 정확히 1칸일 때만 걷는다(GA3)
  let before = text.slice(0, start);
  const after = text.slice(end);
  if (before.endsWith(' ')) {
    let strip = false;
    if (typeof leadingSpacePrefixHash === 'string' && leadingSpacePrefixHash) strip = sha256(before.slice(0, -1)) === leadingSpacePrefixHash;
    else if (leadingSpacePrefixHash === null) strip = false;
    else if (legacySeparator === true) strip = !before.endsWith('  ');
    else strip = leadingSpace === true;
    if (strip) before = before.slice(0, -1);
  }
  return { userPart: (before + after).trim(), owned: true, modified: false, blockHash };
}
/* 규칙이 있을 때 쓸 값. userPart는 그대로 두고 요약은 240자(UTF-16 길이, 모티프와 같은 기준) 안에 라벨 단위로만 채운다.
   linked는 연동한 규칙 목록이다(이미 만든 요약 글을 주면 통째로 들어갈 때만 쓴다). 첫 라벨조차 못 넣으면 null(SLOT_USER_CONTENT_FULL).
   leadingSpace는 사용자 원문 뒤에 Pick이 구분 공백 1칸을 붙였는지다(해제할 때 그 1칸만 걷는다) */
const codePoints = text => [...String(text)].length;
function composeValue(userPart, linked) {
  const room = SLOT_MAX - (userPart ? userPart.length + 1 : 0) - (OPEN.length + CLOSE.length + 2);
  if (room <= 0) return null;
  const summary = typeof linked === 'string' ? (linked && linked.length <= room ? linked : null) : pickSummaryOf(linked, room);
  if (!summary) return null;
  const block = blockOf(summary);
  const value = userPart ? userPart + ' ' + block : block;
  return value.length <= SLOT_MAX ? { value, block, leadingSpace: Boolean(userPart), leadingSpacePrefixHash: userPart ? sha256(userPart) : null } : null;
}

function createPickMotifBridge({ motif, randomId = () => crypto.randomBytes(8).toString('hex'), now = () => Date.now() } = {}) {
  if (!motif || typeof motif.snapshot !== 'function' || typeof motif.upsertOverlay !== 'function' || typeof motif.deleteOverlay !== 'function') throw fail('VALUE');
  const selfOnly = scope => { if (!scope || scope.scopeKind !== 'self') throw fail('PROJECT_SCOPE_ISOLATED'); };
  /* assertAuth는 호출을 시작한 회원 · 세대가 그대로인지 본다. false를 돌려주거나 던지면 AUTH_CHANGED로 멈춘다 */
  const guardOf = assertAuth => {
    if (typeof assertAuth !== 'function') throw fail('VALUE');
    return () => { if (assertAuth() === false) throw fail('AUTH_CHANGED'); };
  };
  const opOf = domain => ({ opId: randomId(), domain, guideDomain: MOTIF_SLOTS[domain].guideDomain, slotKey: MOTIF_SLOTS[domain].slotKey, expectedKind: 'reconcile', queuedAt: now() });
  /* 도메인들의 재조정 대기 항목을 기준표에 얹는다(저장은 부르는 쪽이 한 번에 한다). 같은 도메인의 앞 항목은 새 항목으로 바꾼다 */
  function queue(rubric, domains) {
    const list = [...new Set(domains)].filter(d => MOTIF_SLOTS[d]);
    if (!list.length) return rubric;
    return { ...rubric, pendingMotifOps: [...(rubric.pendingMotifOps || []).filter(o => !list.includes(o?.domain)), ...list.map(opOf)] };
  }
  async function read(scope, check) {
    check();
    let snap;
    try { snap = await motif.snapshot({ compartmentId: scope.compartmentId }); } catch { snap = null; }
    check();
    return snap && snap.ok !== false ? snap : null;
  }
  async function write(call, check) {
    check();
    let res;
    try { res = await call(); } catch { res = null; }
    check();
    return res;
  }
  const epochOf = snap => (Number.isSafeInteger(Number(snap?.wipe_epoch)) && Number(snap.wipe_epoch) >= 0 ? Number(snap.wipe_epoch) : 0);
  /* 실제 파기 확정 순번(local_wipe_seq, 하위 호환 wipe_finalized_epoch). 음 아닌 안전 정수일 때만 쓰고 wipe_epoch로는 절대 대신하지 않는다.
     어느 것도 없으면 null(파기를 판정하지 않는다) */
  const seqOf = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
  const finalizedOf = snap => seqOf(snap?.local_wipe_seq) ?? seqOf(snap?.wipe_finalized_epoch);
  const slotValueOf = (snap, domain) => {
    const slot = MOTIF_SLOTS[domain];
    const v = snap?.domain_overlays?.[slot.guideDomain]?.[slot.slotKey]?.value;
    return typeof v === 'string' ? v : null;
  };
  const hashesOf = (rubric, domain) => {
    const m = rubric.motifMeta?.[domain] || {};
    return [m.lastWrittenPickBlockHash, m.pendingBlockHash].filter(h => typeof h === 'string' && h);
  };
  /* 슬롯을 나눈다. 알아본 블록이 예정 해시면 그 쓰기의 앞 공백 표식을, 마지막으로 쓴 해시면 그 표식을 쓴다(옛 메타는 false) */
  const splitFor = (rubric, domain, value) => {
    const m = rubric.motifMeta?.[domain] || {};
    const first = splitSlot(value, hashesOf(rubric, domain));
    if (!first.owned) return first;
    const usePending = first.blockHash === m.pendingBlockHash;
    const ls = usePending ? m.pendingLeadingSpace : m.leadingSpace;
    const ph = usePending ? m.pendingPrefixHash : m.leadingSpacePrefixHash;
    return splitSlot(value, hashesOf(rubric, domain), { leadingSpace: ls === true, leadingSpacePrefixHash: ph, legacySeparator: ls === undefined && ph === undefined });
  };
  /* 모티프 파기 감지. 슬롯 글자를 보고 추측하지 않고 모티프가 낸 실제 파기 확정 순번만 대조한다.
     ① 먼저 파기를 흡수한다(14세 미만 동결처럼 보호 상태로 끝나는 파기도 놓치지 않는다)
       - lastMotifWipeSeq가 아직 없으면(옛 기준표 첫 읽기) 파기로 보지 않고 지금 관측값을 기준으로 원자 저장한다
       - observed !== lastMotifWipeSeq면 실제 파기(또는 메타 리셋)다: 연동 표시와 큐, 해시를 비우고 lastMotifWipeSeq = observed를 원자 저장한다.
         파기 뒤 사용자가 같은 슬롯에 [Pick] 글을 직접 써 두었어도 파기로 본다(GA1)
     ② 그다음 유예 중(pending_wipe)이거나 원장을 읽지 않은 보호 스냅샷(guarded)이면 아무것도 쓰지 않고 멈춘다(paused).
        보호 스냅샷의 빈 슬롯을 「Pick 블록이 없다」로 오인해 연동을 풀지 않는다 */
  async function absorbWipe(rubric, snap, save) {
    const stop = !!(snap.pending_wipe || snap.guarded);
    const observed = finalizedOf(snap);
    const base = rubric.lastMotifWipeSeq;
    if (observed !== null && (base === null || base === undefined)) {
      // 옛 모티프에는 local_wipe_seq가 없어 업데이트 전 순번은 늘 0이었다. 0보다 큰 순번에 연동 · 대기 흔적이 남아 있으면
      // 업데이트 뒤 실제 파기가 확정된 것이니(lastMotifWipeEpoch와 무관하게) 채택하지 않고 파기로 흡수한다(r4 GA1 · GA4)
      const traces = (rubric.rules || []).some(r => r.motifLinked || r.motifSynced) || (rubric.pendingMotifOps || []).length > 0 || Object.keys(rubric.motifMeta || {}).length > 0;
      if (observed > 0 && traces) {
        const next = { ...rubric, rules: rubric.rules.map(r => ({ ...r, motifSynced: false, motifLinked: false })), pendingMotifOps: [], motifMeta: {}, lastMotifWipeSeq: observed, lastMotifWipeEpoch: observed };
        return { rubric: await save(next), wiped: true, paused: stop };
      }
      const adopted = await save({ ...rubric, lastMotifWipeSeq: observed, lastMotifWipeEpoch: observed });
      return { rubric: adopted, wiped: false, paused: stop };
    }
    if (observed !== null && observed !== base) {
      const next = { ...rubric, rules: rubric.rules.map(r => ({ ...r, motifSynced: false, motifLinked: false })), pendingMotifOps: [], motifMeta: {}, lastMotifWipeSeq: observed, lastMotifWipeEpoch: observed };
      return { rubric: await save(next), wiped: true, paused: stop };
    }
    return { rubric, wiped: false, paused: stop };
  }
  async function reconcileOnce({ scope, rubric, domain, save, op, check }) {
    const slot = MOTIF_SLOTS[domain];
    const target = { compartmentId: scope.compartmentId, guideDomain: slot.guideDomain, slotKey: slot.slotKey };
    const drop = async (r, code, synced) => {
      const rules = r.rules.map(x => (x.domain === domain ? { ...x, motifSynced: synced && x.motifLinked === true } : x));
      return { rubric: await save({ ...r, rules, pendingMotifOps: r.pendingMotifOps.filter(o => o.opId !== op.opId) }), code };
    };
    /* GA2: 영구 거절로 큐를 버릴 때는 예정 해시(pendingBlockHash)도 지운다. 남겨 두면 나중에 사용자가 같은 문구를 직접 쓴 슬롯을
       Pick 소유로 오인해 걷어 낼 수 있다. 단, 지금 슬롯의 블록이 바로 그 예정 해시이면(응답 전에 끊긴 쓰기가 실제로 들어간 경우)
       Pick이 쓴 블록이 맞으니 마지막으로 쓴 해시로 옮긴다 */
    const dropPermanent = (r, code, parts) => {
      const m = { ...(r.motifMeta?.[domain] || {}) };
      if (m.pendingBlockHash && parts?.owned && parts.blockHash === m.pendingBlockHash) {
        m.lastWrittenPickBlockHash = m.pendingBlockHash;
        m.leadingSpace = m.pendingLeadingSpace === true;
        if (m.pendingPrefixHash === undefined) delete m.leadingSpacePrefixHash;
        else m.leadingSpacePrefixHash = m.pendingPrefixHash;
      }
      delete m.pendingBlockHash;
      delete m.pendingLeadingSpace;
      delete m.pendingPrefixHash;
      return drop({ ...r, motifMeta: { ...(r.motifMeta || {}), [domain]: m } }, code, false);
    };
    /* 확정한 쓰기의 해시와 앞 공백 표식(sep = { leadingSpace, leadingSpacePrefixHash }).
       sep이 없으면(무변경 경로) 기존 표식을 그대로 지킨다. 옛 메타의 빈 표식도 빈 채로 둬 legacySeparator 판정을 잃지 않는다 */
    const setMeta = (r, hash, sep) => {
      const prev = r.motifMeta?.[domain] || {};
      const src = sep || prev;
      const m = { lastWrittenPickBlockHash: hash || null };
      if (hash) {
        if (src.leadingSpace !== undefined) m.leadingSpace = src.leadingSpace === true;
        if (src.leadingSpacePrefixHash !== undefined) m.leadingSpacePrefixHash = src.leadingSpacePrefixHash;
      }
      return { ...r, motifMeta: { ...(r.motifMeta || {}), [domain]: m } };
    };
    /* 쓰기 전에 거절된(슬롯이 바뀌지 않은) 시도는 예정 해시를 지운다 */
    const clearPending = async r => {
      const m = r.motifMeta?.[domain];
      if (!m || (m.pendingBlockHash === undefined && m.pendingLeadingSpace === undefined && m.pendingPrefixHash === undefined)) return r;
      const { pendingBlockHash: _h, pendingLeadingSpace: _l, pendingPrefixHash: _p, ...rest } = m;
      return save({ ...r, motifMeta: { ...(r.motifMeta || {}), [domain]: rest } });
    };
    let cur = rubric;
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const snap = await read(scope, check);
      if (!snap) return { rubric: cur, code: 'PENDING' };
      const w = await absorbWipe(cur, snap, save);
      if (w.wiped) return { rubric: w.rubric, code: 'WIPED' };
      cur = w.rubric;
      if (w.paused) return { rubric: cur, code: 'PENDING' };
      const expectedWipeEpoch = epochOf(snap);
      const expectedLocalWipeSeq = finalizedOf(snap);
      const current = slotValueOf(snap, domain);
      const cas = { expectedWipeEpoch, expectedValue: current, ...(expectedLocalWipeSeq !== null ? { expectedLocalWipeSeq } : {}) };
      const parts = splitFor(cur, domain, current);
      if (parts.modified) return dropPermanent(cur, 'SLOT_USER_MODIFIED', parts);
      // 구멍 2: 슬롯의 블록이 앞선 미확정 쓰기(예정 해시)이면 그 쓰기는 실제로 들어간 것이다. 새 쓰기 전에 마지막으로 쓴 해시로 올린다
      const pm = cur.motifMeta?.[domain] || {};
      if (parts.owned && pm.pendingBlockHash && parts.blockHash === pm.pendingBlockHash) {
        cur = await save(setMeta(cur, parts.blockHash, { leadingSpace: pm.pendingLeadingSpace === true, leadingSpacePrefixHash: pm.pendingPrefixHash }));
      }
      const linked = cur.rules.filter(r => r.domain === domain && r.motifLinked === true);
      let res, wrote = null;
      if (linked.length > 0) {
        // 사용자 원문 보호선은 코드 포인트 210자, 실제 저장 가능 여부는 모티프와 같은 UTF-16 240자로 본다(GA3)
        if (codePoints(parts.userPart) > USER_PART_MAX) return dropPermanent(cur, 'SLOT_USER_CONTENT_FULL', parts);
        const composed = composeValue(parts.userPart, linked);
        if (!composed) return dropPermanent(cur, 'SLOT_USER_CONTENT_FULL', parts);
        const { value, block, leadingSpace, leadingSpacePrefixHash } = composed;
        const sep = { leadingSpace, leadingSpacePrefixHash };
        const hash = sha256(block);
        if (value === (current === null ? '' : current.trim())) return drop(setMeta(cur, hash, parts.owned ? undefined : sep), 'OK', true);
        // 쓰기 직전에 예정 해시와 앞 공백 표식을 먼저 원자 저장한다(쓴 뒤 응답 전에 끊겨도 다음에 Pick 블록으로 알아본다)
        cur = await save({ ...cur, motifMeta: { ...(cur.motifMeta || {}), [domain]: { ...(cur.motifMeta?.[domain] || {}), pendingBlockHash: hash, pendingLeadingSpace: leadingSpace, pendingPrefixHash: leadingSpacePrefixHash } } });
        res = await write(() => motif.upsertOverlay({ ...target, value, ...cas }), check);
        wrote = { value, hash, sep };
      } else {
        if (!parts.owned) return drop(setMeta(cur, null), 'OK', false);
        res = parts.userPart !== ''
          ? await write(() => motif.upsertOverlay({ ...target, value: parts.userPart, ...cas }), check)
          : await write(() => motif.deleteOverlay({ ...target, ...cas }), check);
        if (res && res.ok !== false) return drop(setMeta(cur, null), 'OK', false);
      }
      if (wrote && res && res.ok !== false) {
        // 축 2: 응답 스냅샷이 슬롯을 보여 주면 실제로 그 값이 들어갔을 때만 성공으로 확정한다
        const shown = res.domain_overlays && typeof res.domain_overlays === 'object';
        const stored = shown ? slotValueOf(res, domain) : wrote.value;
        if (stored === wrote.value) return drop(setMeta(cur, wrote.hash, wrote.sep), 'OK', true);
        // 보호 스냅샷(유예 · 연령 확인 대기)이 슬롯을 숨겼으면 원장에는 이미 들어갔을 수 있다. 예정 해시를 지우지 않고 큐에 둔다(r4 GA2)
        if (res.guarded || res.pending_wipe) return { rubric: cur, code: 'PENDING' };
        // 일반 스냅샷인데 값이 다르면 안전 경계로 걸러져 저장되지 않은 것이다. 다시 해도 같으니 멈춘다
        cur = await clearPending(cur);
        return dropPermanent(cur, 'HIGH_RISK_BLOCKED', null);
      }
      const code = typeof res?.code === 'string' ? res.code : '';
      // 모티프가 원장 커밋 전 거절(pre_commit: true)을 알렸거나 코드 자체가 커밋 전 거절이면 예정 해시를 지운다.
      // 원장 커밋 뒤 실패(pre_commit 없는 SECURE_STORAGE_UNAVAILABLE · DECRYPT_FAILED · AUTH_CHANGED 등)는 예정 해시를 유지한다
      if (res?.pre_commit === true || PRE_COMMIT_REJECT.has(code)) {
        cur = await clearPending(cur);
        if (CAS_CODES.has(code)) continue; // 큐를 남긴 채 새 스냅샷으로 다시 본다
        if (MOTIF_PERMANENT.has(code)) return dropPermanent(cur, code, null);
        return { rubric: cur, code: 'PENDING' };
      }
      // 그 밖(AUTH_CHANGED, 응답 없음 등)은 결과를 모르니 예정 해시를 남긴 채 큐에 둔다
      return { rubric: cur, code: 'PENDING' };
    }
    return { rubric: cur, code: 'PENDING' };
  }
  return {
    queue,
    /* rubric.json을 처음 만들 때의 기준 local_wipe_seq(못 읽으면 null) */
    async observedEpoch(scope, { assertAuth } = {}) {
      selfOnly(scope);
      // 처음 기준값도 실제 파기 확정 순번으로 둔다(유예 중 만든 기준표가 뒤이은 확정 파기를 놓치지 않게). 모르면 null
      const snap = await read(scope, guardOf(assertAuth));
      return snap ? finalizedOf(snap) : null;
    },
    /* 한 도메인을 맞춘다. 그 도메인의 대기 항목이 아직 없으면 먼저 큐에 원자 기록하고, 결과에 따라 지운다 */
    async reconcile({ scope, rubric, domain, save, assertAuth }) {
      selfOnly(scope);
      if (!MOTIF_SLOTS[domain]) throw fail('VALUE');
      const check = guardOf(assertAuth);
      check();
      let queued = rubric, op = rubric.pendingMotifOps.find(o => o?.domain === domain);
      if (!op) {
        queued = await save(queue(rubric, [domain]));
        op = queued.pendingMotifOps.find(o => o.domain === domain);
      }
      return reconcileOnce({ scope, rubric: queued, domain, save, op, check });
    },
    /* snapshot · 쓰기 때: wipe 감지와 남은 큐 재시도 */
    async sync({ scope, rubric, save, assertAuth }) {
      selfOnly(scope);
      const check = guardOf(assertAuth);
      const snap = await read(scope, check);
      if (!snap) return { rubric, code: 'PENDING' };
      const w = await absorbWipe(rubric, snap, save);
      let cur = w.rubric;
      if (w.wiped) return { rubric: cur, code: 'WIPED' };
      if (w.paused) return { rubric: cur, code: 'PENDING' };
      for (const op of [...cur.pendingMotifOps]) {
        if (!MOTIF_SLOTS[op?.domain]) { cur = await save({ ...cur, pendingMotifOps: cur.pendingMotifOps.filter(o => o !== op) }); continue; }
        const res = await reconcileOnce({ scope, rubric: cur, domain: op.domain, save, op, check });
        cur = res.rubric;
        if (res.code === 'WIPED') return { rubric: cur, code: 'WIPED' };
      }
      return { rubric: cur, code: 'OK' };
    },
    /* 말투 피드백은 공개 API 그대로 넘긴다(self 전용) */
    async feedbackTone(scope, input, { assertAuth } = {}) {
      selfOnly(scope);
      const check = guardOf(assertAuth);
      if (typeof motif.feedbackTone !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
      check();
      const res = await motif.feedbackTone({ ...input, compartmentId: scope.compartmentId });
      check();
      return res;
    },
  };
}

module.exports = { createPickMotifBridge, splitSlot, composeValue, pickSummaryOf, MOTIF_SLOTS, PERMANENT, PRE_COMMIT_REJECT, SLOT_MAX, USER_PART_MAX };
