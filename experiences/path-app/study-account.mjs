// PATH 계정의 유학 준비 문서(path-study) 컨트롤러. 창 · DOM이 없다. 준비 글 문서(account.mjs)와 같은 로그인으로 요청한다.
// 동의 전 · 거부 · 손님은 앱이 탭 저장을 쓴다. 이 컨트롤러는 동의한 학생의 문서만 계정과 맞춘다(3단계 설계 「계정의 유학 준비 문서」).
import { createDocumentSync } from '../synk-account/src/document-sync.mjs';
import { validateStudyDocument, emptyStudyDocument, createStudyDocument, CONSENT_VERSION, STUDY_RESOURCE } from './study-shape.mjs';

export const STUDY_OPERATIONS = Object.freeze({ load: 'pathLoad', save: 'pathSave', delete: 'pathDelete' });
export const STUDY_CACHE_PREFIX = 'synk-path-study-account:';
// 동의 전처럼 탭 저장으로 계속 써도 되는 실패(서버가 아직 · 꺼짐 · 끊김): 동의를 확인하지 못했을 뿐이다.
const PAUSE_CODES = new Set(['PATH_STUDY_UNAVAILABLE', 'INVALID_ACTION', 'INVALID_QUERY', 'NETWORK', 'ACCOUNT_UNAVAILABLE', 'OFFLINE']);

const clone = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));
const stamp = (d) => (d instanceof Date ? d : new Date(d)).toISOString();

/**
 * createStudyAccount({ request, storage, onChange, syncFactory, now, sent })
 *   request(operation, values) — account.request(op, values, { resource: 'path-study' })를 묶은 것
 *   sent — 이 탭이 보낸 동의를 계정마다 담는 곳(기본은 새 Map. 시험이 들여다본다)
 * 돌려주는 것:
 *   open(accountId) · close()
 *   snapshot() → { phase, profile, consent, outdated, pending, error, deletedElsewhere, consentChanged }
 *     phase: 'closed' | 'loading' | 'paused'(확인 못 함: 탭 저장으로 계속) | 'none'(동의 없음) | 'consented' | 'choose'(남은 초안 고르기) | 'error'
 *       처음 동의를 보내는 동안에는 서버가 받을 때까지 'none'이다(그사이 고침은 앱이 탭에 둔다).
 *     outdated: 동의한 문서지만 옛 판 동의 문장이다(다시 동의를 보내는 동안에도 켜 둔다). 다시 동의하기 전에는 읽기만 된다
 *       (write가 던지고, 옛 판 문서는 남은 초안 · 다시 시도 · 고르기를 포함해 어느 길로도 보내지 않는다).
 *     consentChanged: 이 탭이 고친 사이 다른 곳에서 동의가 새로 바뀌어, 그 고침을 계정에 올리지 않았다(앱이 알린다). 이 탭에 보이던 조건이
 *       계정 조건과 같으면(고친 것을 되돌렸다) 알리지 않는다.
 *   write(nextProfile, op) — 동의한 문서의 조건을 바꾼다. op(profile) → profile은 판 충돌 때 계정 것 위에 다시 적용할 마지막 동작.
 *   give({ profile, minor, lang }) — 동의하고 처음 저장한다. 서버가 받은 뒤 true.
 *   renew({ minor, lang }) — 옛 판 동의 문서에 지금 판으로 다시 동의한다. 조건은 보이던 것 그대로다(계정 것, 또는 옛 앱이 이 기기에 남긴 초안을 이어 보이던 중이면 그 초안). 서버가 받은 뒤 true.
 *   remove() — 계정의 문서를 지운다(동의 거두기). 이 문서의 복구 기록도 지운다.
 *   pickDraft(id) · useAccount() — 남은 초안 고르기
 *   takeOrphan() — 다른 곳에서 지워져 계정에 닿지 못한 이 탭의 고침(op)을 한 번 넘긴다. 앱은 이것을 탭 저장에 남긴다.
 */
export function createStudyAccount({ request, storage = globalThis.sessionStorage, onChange = () => {}, syncFactory = createDocumentSync, now = () => new Date(), sent: sentConsents = new Map() } = {}) {
  if (typeof request !== 'function') throw new TypeError('PATH study request required');
  let sync = null, accountId = null, epoch = 0;
  let doc = null, phase = 'closed', status = { status: 'closed', pending: false, error: null, localDrafts: [] };
  let lastOp = null, deletedElsewhere = false, consentChanged = false, reapplying = null, preferLocal = false, cleanAfterSave = false, sendFailed = false;
  // 버린 초안을 아직 치우지 못했다(보내는 중인 고침이 있어 미뤘다). 다음 맞춤에서 치운다(discard).
  let sweep = false;
  // 고르지 않고 이어 보내는 남은 초안(설계 P1-6)이 아직 계정에 닿지 않았다. 이 초안에는 다시 적용할 동작(lastOp)이 없어,
  // 그사이 다른 기기가 계정을 고쳤으면 계정 것으로 덮지 않고 다시 열어 고르게 한다.
  let carried = false;
  // 학생이 고른(또는 고르지 않고 이어 보낸) 초안이 동기화의 문서가 된 세대. 그 문서가 계정에 닿으면 고르지 않은 다른 초안(앞선 사본)을 치운다.
  // 「남은 변경 쓰기」는 가장 새 초안을 올린다. 남기면 다음에 열 때 또 고르게 하고, 그새 동의가 바뀌면 「올라가지 않았다」고 거짓으로 알린다.
  let adopted = null;
  // 학생이 남은 초안을 고르는 중(pickDraft · useAccount). 끝나기 전의 같은 고르기는 겹쳐 받지 않고, 그사이 스스로 이어 보내지 않는다(choices: 고른 횟수).
  let choosing = null, choices = 0;
  // 다른 곳에서 지워진 것을 알았을 때 계정에 닿지 못한 고침. 계정에는 다시 보내지 않고 앱이 탭에 남긴다.
  let orphan = null;
  // 동의를 보내는 중인 세대(epoch). 서버가 받기 전에는 보내기 전 그대로 보인다: 처음 동의(giving)는 「동의 전」(고침은 탭에), 다시 동의(renewing)는 「읽기만」.
  // 보내는 사이의 고침이 동의 초안에 섞이면, 끊긴 동의를 지울 때 그 고침도 함께 사라진다.
  let giving = null, renewing = null;
  // 이 탭이 계정에서 지우는 중인 세대. 그동안 고른 쪽을 올리거나(옮기기) 고르거나 동의를 보내지 않는다: 지운 뒤에 빈 문서나 옛 것을 이 탭의 것으로 올리지 않게.
  let removing = null;
  // 이 탭이 보낸 동의(처음 동의 · 다시 동의)를 계정마다 기억한다. 계정의 동의가 이 가운데 하나면 다른 곳에서 바뀐 것이 아니다:
  // 응답만 잃고 올라간 이 탭의 동의에는 그때 보이던 조건이 함께 올라갔다(그 뒤 다른 기기가 더 고쳤어도 이 탭의 고침을 잃은 것이 아니다).
  // 기록에는 동의 시각과 나이 · 보호자 확인 · 언어가 들어 있어, 계정에서 지우거나(동의 거두기) 로그아웃하면 그 계정의 기록을 버린다(끝 판 GPT GA4).
  // 다른 기기에서 지웠거나 그 위에 새로 동의한 것을 계정 것으로 알게 될 때도 거둬진 기록을 버린다(forgetBefore).
  const remember = (id, sent) => { if (!sentConsents.has(id)) sentConsents.set(id, new Set()); sentConsents.get(id).add(sent); };
  const sentHere = (id, consent) => !!consent && !!sentConsents.get(id)?.has(typeof consent === 'string' ? consent : JSON.stringify(consent));
  // 그 계정의 기록 가운데 gone에 든 것만 버린다: 기다리는 사이 같은 계정을 다시 열어 새로 준 동의는 남긴다(카본 A2 · GPT GA3).
  const forget = (id, gone) => { const set = sentConsents.get(id); if (!set) return; for (const s of gone) set.delete(s); if (!set.size) sentConsents.delete(id); };
  // 계정 것을 받아 보니 문서가 지워졌거나(빈 행) 계정의 동의가 기록보다 뒤의 판 위에서 준 것이면, 그 기록의 동의는 거둬졌고 다시 계정에 닿을 수 없다.
  // 다른 기기에서 지운 것도 같으니 버린다(GPT GA2). 동의는 준 판(base) 위에 저장되며 판을 올리고 판은 줄지 않아, 계정에 닿았던 동의는 모두 빈 행의
  // 지금 판이나 지금 동의의 base보다 앞선 판 위에서 준 것이다. 빈 행의 지금 판 위에서 준 동의(아직 닿을 수 있다)와 지금 계정의 동의는 남긴다.
  const forgetBefore = (id, revision) => {
    const set = sentConsents.get(id);
    if (!set || !Number.isSafeInteger(revision)) return;
    forget(id, [...set].filter((s) => { try { return !(JSON.parse(s).base >= revision); } catch { return true; } }));
  };
  // 이 세대의 가장 최근 요청이 받아 온 계정 문서 { revision, consent }(실패했으면 null). 화면의 문서(doc)는 아직 보내지 않은 초안일 수 있어, 계정에 있는지 · 지워졌는지는 이것으로 본다.
  let server = null;
  // unresolved: 판 충돌을 다 풀지 못했다(푸는 중이거나 계정 것을 받다 끊겼다). 다시 시도 · 다시 동의가 이어서 푼다.
  // working: 지금 스스로 푸는 일들(판 충돌 · 동의 어긋남). 다시 동의 · 지우기 · 다시 시도는 이것들이 끝난 뒤에 계정 것을 본다(겹쳐 받으면 그사이 다시 적용한 고침을 덮는다).
  let unresolved = false;
  const working = new Set();
  const track = (work) => { const one = work.finally(() => { working.delete(one); }); working.add(one); };
  const recovering = () => working.size > 0;
  /** 스스로 푸는 일이 다 끝나기를 기다린다(뒤에 시작한 일이 먼저 끝나도 앞의 일까지). 그사이 계정이 바뀌었거나 다시 열렸으면 false. */
  const quiet = async (my) => { while (my === epoch && working.size) await Promise.allSettled([...working]); return my === epoch; };
  // 제어기가 스스로 푸는 오류(판 충돌 · 동의 어긋남 · 다시 동의 전 옛 판 문서)는 「보내지 못함」으로 치지 않는다.
  const SELF_HEALING = new Set(['REVISION_CONFLICT', 'PATH_STUDY_CONSENT_STALE', 'PATH_STUDY_RENEW_REQUIRED']);
  const renewRequired = () => Object.assign(new Error('PATH_STUDY_RENEW_REQUIRED'), { code: 'PATH_STUDY_RENEW_REQUIRED' });

  const emit = () => { try { onChange(snapshot()); } catch {} };
  // 옛 판 동의 문장으로 저장된 문서. 다시 동의하기 전에는 읽기만 된다(설계 P1-9).
  const isOutdated = () => phase === 'consented' && !!doc?.consent && doc.consent.v < CONSENT_VERSION;
  const isRenewing = () => renewing !== null && renewing === epoch;
  const isGiving = () => giving !== null && giving === epoch;
  const isRemoving = () => removing !== null && removing === epoch;
  // 판 충돌을 푸는 중인 세대. 다시 열기 전에 시작한 풀기가 아직 응답을 기다려도, 새로 연 세대의 충돌은 따로 푼다.
  const isReapplying = () => reapplying !== null && reapplying === epoch;
  // 옛 판 초안을 이어 보이는데 그 동의의 계정 문서는 다른 곳에서 지워졌다. 지금 판 번호 위에서 준 동의(옛 앱이 보내다 만 처음 동의)는 아니다.
  const isGone = () => isOutdated() && server !== null && server.consent === null && doc.consent.base !== server.revision;
  // 화면에 보이는 문서의 동의가 계정에 있다.
  const atServer = () => phase === 'consented' && !!doc?.consent && !!server?.consent && JSON.stringify(server.consent) === JSON.stringify(doc.consent);
  function snapshot() {
    const seen = isGiving() ? null : doc;
    // 학생이 고른 것을 동기화가 처리하는 동안에는 고르기 화면에 둔다: 그사이 고친 것을 늦게 닿은 「계정 것 쓰기」가 덮지 않게(고침도 받지 않는다).
    const picking = !!choosing && phase !== 'closed' && !isGiving();
    return Object.freeze({
      phase: isGiving() ? 'none' : picking ? 'choose' : phase,
      profile: phase === 'consented' && !picking && seen?.consent ? clone(seen.profile) : null,
      consent: seen?.consent ? clone(seen.consent) : null,
      outdated: isOutdated() || isRenewing(),
      pending: status.pending === true,
      error: status.error ? { code: status.error.code || 'PATH_STUDY_ERROR' } : null,
      localDrafts: Array.isArray(status.localDrafts) ? clone(status.localDrafts) : [],
      deletedElsewhere,
      consentChanged,
      // 한 번 보내지 못했으면 그 변경이 계정에 닿을 때까지 켜 둔다(끊긴 채 이어 눌러도 알림이 깜빡이지 않게).
      sendFailed: sendFailed && status.pending === true
    });
  }
  const phaseFor = () => {
    const st = status.status, code = status.error?.code;
    if (!accountId) return 'closed';
    if (st === 'local-conflict') return 'choose';
    if (doc?.consent) return 'consented';
    if (code && PAUSE_CODES.has(code)) return 'paused';
    if (['error', 'storage-error'].includes(st) || (code && !Number.isSafeInteger(status.revision))) return 'error';
    // 동기화는 열 때 먼저 빈 문서를 넘긴다. 계정의 판 번호가 오기 전의 빈 문서는 「동의 없음」이 아니라 아직 불러오는 중이다.
    if (!Number.isSafeInteger(status.revision)) return 'loading';
    return 'none';
  };

  // 옛 판 동의 문서는 어느 길로도 보내지 않는다: 쓰기 · 옛 앱이 남긴 초안 · 다시 시도 · 남은 초안 고르기 · 다시 동의 앞의 보내기가 모두 이 한 곳을 지난다.
  // 다시 동의하면 그 문서 위에 지금 판 동의를 얹어 보낸다(renew).
  const transport = async (operation, values) => {
    const v = values?.state?.consent?.v, my = epoch;
    if (operation === STUDY_OPERATIONS.save && Number.isSafeInteger(v) && v < CONSENT_VERSION) throw renewRequired();
    // server는 가장 최근 요청이 받아 온 계정 것이다. 요청이 실패하면 비운다: 동기화 줄에서 앞서 기다리던 다른 요청의 답을 이 요청의 답으로 잘못 읽지 않게.
    let reply;
    try { reply = await request(operation, values || {}); } catch (error) { if (my === epoch) server = null; throw error; }
    if (my === epoch) server = reply?.ok === true && Number.isSafeInteger(reply.revision) ? { revision: reply.revision, consent: reply.state?.consent ?? null } : null;
    // 받은 계정 것으로 이미 거둬진 것을 알게 된 이 탭의 동의 기록은 버린다(GPT GA2).
    if (my === epoch && server && accountId) forgetBefore(accountId, server.consent ? server.consent.base : server.revision);
    return reply;
  };
  // 이 계정의 화면 사본 · 초안 · 복구 기록을 저장소에서 지운다. 동기화를 닫은 뒤에만 부른다(올리는 중인 초안은 동기화가 지우지 않는다).
  function wipe(id) {
    if (!id || !storage) return;
    const head = STUDY_CACHE_PREFIX + encodeURIComponent(id), keys = [];
    try {
      for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k === head || (typeof k === 'string' && k.startsWith(head + ':'))) keys.push(k); }
      for (const k of keys) storage.removeItem(k);
    } catch {}
  }
  // 동기화가 남은 초안으로 읽는 기록만 같은 검사로 읽는다: 지금 꼴(계정 키 뒤 :draft:<id>)과 옛 꼴(계정 키에 바로 둔 것),
  // 판 · 계정 · 꼴 · 만든 때 · 기준 판 · 크기. 동기화가 깨진 기록으로 치는 것은 빼고 손대지 않는다.
  // 정리와 가장 새 것 고르기가 동기화의 고르기 목록과 다른 기록을 보면, 옛 꼴 초안이 정리를 비켜 스스로 올라가거나
  // 깨진 기록을 가장 새 것으로 보고 정상 고침을 지운다.
  const DRAFT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, DRAFT_MAX_BYTES = 4 * 1024 * 1024 + 32768;
  // strict: 저장소가 읽기 자체를 막으면(키 목록이나 한 기록이라도) 다 읽지 못했다고 null을 돌려준다. 남은 것이 없다고 단정하지 않는다.
  function readDrafts(id, strict = false) {
    if (!id || !storage) return [];
    const head = STUDY_CACHE_PREFIX + encodeURIComponent(id), out = [];
    try {
      const keys = [];
      for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k === head || (typeof k === 'string' && k.startsWith(head + ':draft:'))) keys.push(k); }
      for (const key of keys.sort()) {
        let raw;
        try { raw = storage.getItem(key); } catch { if (strict) return null; continue; }
        try {
          if (typeof raw !== 'string' || new TextEncoder().encode(raw).byteLength > DRAFT_MAX_BYTES) continue;
          const c = JSON.parse(raw), uuid = typeof c?.draftId === 'string' && DRAFT_UUID.test(c.draftId);
          if (c?.version !== 1 || c.accountId !== id || c.pending !== true) continue;
          if (uuid ? key !== head + ':draft:' + c.draftId || typeof c.createdAt !== 'string' || !Number.isFinite(Date.parse(c.createdAt)) : c.draftId !== undefined || key !== head) continue;
          if (c.baseRevision !== null && !(Number.isSafeInteger(c.baseRevision) && c.baseRevision >= 0)) continue;
          // group: 동기화가 남은 초안 목록에서 똑같은 사본을 한 묶음으로 묶는 서명(기준 판과 저장된 그대로의 상태). 목록의 항목은 묶음마다 대표 id 하나다.
          out.push({ key, id: uuid ? c.draftId : 'legacy', at: typeof c.createdAt === 'string' ? c.createdAt : '', base: c.baseRevision, state: validateStudyDocument(c.state, { allowEmpty: true }),
            group: JSON.stringify({ baseRevision: c.baseRevision, state: c.state }) });
        } catch {}
      }
    } catch { if (strict) return null; }
    return out;
  }
  // 동기화가 고르기에 늘어놓는 차례: 만든 때가 늦은 것, 같으면 id가 앞선 것.
  const newer = (a, b) => a.at > b.at || (a.at === b.at && a.id < b.id);
  /**
   * 이 계정의 남은 초안 가운데 pick(문서, 기준 판, 저장소 키)이 참인 것만 저장소에서 지운다. 지운 수를 돌려준다.
   * 동기화가 이 계정을 열지 않았거나, 열었어도 남은 초안을 고르기 전(보내는 것이 없을 때)에만 부른다.
   */
  function dropDrafts(id, pick) {
    let dropped = 0;
    for (const d of readDrafts(id)) { try { if (pick(d.state, d.base, d.key)) { storage.removeItem(d.key); dropped++; } } catch {} }
    return dropped;
  }
  // 이 계정의 남은 초안 가운데 pick에 맞는 가장 새 것(키 · 기준 판 · 상태).
  function newestDraft(id, pick) {
    let best = null;
    for (const d of readDrafts(id)) if (pick(d.state, d.base) && (!best || newer(d, best))) best = d;
    return best;
  }
  /**
   * 저장소에서 치운 초안을 남은 초안 목록(status.localDrafts)에서도 내린다. 동기화는 다음 알림 때에야 저장소를 다시 읽어, 그사이 치운 초안이
   * 올라가지 않은 변경으로 보인다(고르기에서 「계정 것 쓰기」를 누른 뒤 로그아웃하면 지울 변경이 있다고 묻는 따위). 목록에는 저장소에 남은 초안만 둔다.
   * 지우지 못한 초안은 남긴다: 로그아웃이 그것을 묻지 않고 지우지 않게(be-r5 카본 A1 · GPT GA3).
   * 목록의 항목은 사본 묶음이라, 치우기 전에 읽어 둔 초안(before)으로 항목마다 동기화와 같은 묶음 서명을 찾아 그 묶음의 사본이 하나라도 남았으면 남긴다.
   * 대표 사본만 치웠으면 남은 사본의 id로 바꾼다(카본 A1 · GPT GA4). 저장소를 끝까지 읽지 못했으면 목록을 그대로 둔다(GPT GA5).
   */
  function relist(id, before) {
    const listed = Array.isArray(status.localDrafts) ? status.localDrafts : [];
    if (!id || !listed.length) return;
    const after = readDrafts(id, true);
    if (!after) return;
    // 남은 묶음마다 동기화처럼 저장소 키가 가장 앞선 사본을 대표로 둔다(readDrafts는 키 차례로 읽는다).
    const left = new Map();
    for (const d of after) if (!left.has(d.group)) left.set(d.group, d);
    const was = new Map(before.map((d) => [d.id, d.group])), matched = new Set(), kept = [], unknown = [];
    for (const item of listed) {
      if (!was.has(item?.id)) { unknown.push(item); continue; }
      const group = was.get(item.id), copy = left.get(group);
      if (!copy || matched.has(group)) continue;
      matched.add(group);
      kept.push(copy.id === item.id ? item : { ...item, id: copy.id, createdAt: copy.at || null });
    }
    // 치우기 전에도 저장소에 없던 항목은 어느 묶음인지 모른다: 목록의 어느 항목과도 맞지 않는 묶음이 남았을 때만 그대로 둔다(2회차 GPT GA2).
    if ([...left.keys()].some((group) => !matched.has(group))) kept.push(...unknown);
    // 동기화와 같은 차례(만든 때가 늦은 것, 같으면 id가 앞선 것)로 늘어놓는다(2회차 GPT GA1).
    kept.sort((a, b) => String(b?.createdAt || '').localeCompare(String(a?.createdAt || '')) || String(a?.id).localeCompare(String(b?.id)));
    status = { ...status, localDrafts: kept };
  }
  /**
   * 같은 기준 판 위의 똑같은 사본이 여럿이면 가장 새 것 하나만 남긴다. 동기화는 똑같은 사본을 한 묶음으로 늘어놓으면서 묶음의 때를
   * 저장소 키가 앞선 사본의 것으로 잡는다. 앞선 사본을 두면 묶음의 차례가 가장 새 고침의 차례와 어긋나, 「남은 변경 쓰기」(맨 앞 묶음)가
   * 가장 새 상태가 아닌 것을 올린다. 사본끼리 같으니 지워도 잃는 것이 없다. 지운 수를 돌려준다.
   */
  function dropCopies(id) {
    const all = readDrafts(id), best = new Map(), sig = (d) => JSON.stringify({ baseRevision: d.base, state: d.state });
    for (const d of all) { const b = best.get(sig(d)); if (!b || newer(d, b)) best.set(sig(d), d); }
    let dropped = 0;
    for (const d of all) if (best.get(sig(d)) !== d) { try { storage.removeItem(d.key); dropped++; } catch {} }
    return dropped;
  }
  /**
   * 계정 것(doc)과 같은 동의의 남은 초안을 정리한다. 학생의 지금 상태는 남은 초안 가운데 가장 새 것 하나다(「남은 변경 쓰기」도 가장 새 초안만 올린다).
   * 그 가장 새 초안이 계정과 똑같으면 같은 동의의 앞선 사본도 함께 치운다: 학생이 고친 것을 계정 값으로 되돌렸거나 이미 올라간 것이다.
   * 앞선 사본만 남기면 다음 열기 · 다시 시도 · 다시 동의 앞의 맞추기에서 그것이 가장 새 것이 되어, 고르라고 묻거나 스스로 올라가 되돌린 값을 덮는다.
   * 아니면 계정과 똑같은 사본만 치운다(응답만 잃고 이미 올라간 것). 지운 수를 돌려준다.
   * 다만 기준 판이 계정의 지금 판인 가장 새 초안은 계정과 같아도 남긴다(혼자 남으면 같은 내용으로 이어 보낸다). 이 탭이 그 판 위로 앞서 보낸 고침
   * (다시 열기 전의 세대나 새로고침 전의 쪽이 보낸 것)이 아직 날아가는 중이면, 치운 뒤에 그것이 계정에 닿아 학생이 되돌린 값을 말없이 덮는다.
   * 같은 내용을 다시 보내면 판이 올라 늦게 닿는 앞선 고침은 판 충돌로 막힌다. 기준 판이 계정 판보다 앞선 초안은 치워도 된다(그 앞에 보낸 고침도
   * 앞선 판 위라 이제 닿지 못한다).
   * 옛 판 동의 계정에서도 그 초안을 남긴다(끝 판 GPT GA3). 이 앱은 옛 판 문서를 보내지 않아 같은 내용으로 판을 올릴 수는 없지만, 남긴 초안을
   * 이어 보이다가(읽기만) 다시 동의할 때 그 위에 지금 판 동의를 얹어 보내면 판이 올라, 그 뒤에 닿는 옛 앱의 고침은 서버가 받지 않는다.
   * 다시 동의 전에 옛 앱의 고침이 먼저 닿으면 이 초안의 기준 판이 계정 판보다 앞서게 되어, 다시 동의 앞의 맞추기 · 다시 시도 · 다시 열기가
   * 어느 쪽을 쓸지 고르게 한다. 치우면 학생이 되돌린 값이 어디에도 없이 늦게 닿은 옛 고침에 말없이 덮인다.
   */
  function dropSettled(id) {
    const consent = JSON.stringify(doc.consent), profile = JSON.stringify(doc.profile);
    const mine = (state) => !!state.consent && JSON.stringify(state.consent) === consent;
    const latest = newestDraft(id, mine), settled = !!latest && JSON.stringify(latest.state.profile) === profile;
    const hold = settled && latest.base === status.revision ? latest.key : null;
    return dropDrafts(id, (state, base, key) => key !== hold && mine(state) && (settled || JSON.stringify(state.profile) === profile));
  }
  /**
   * 버린 초안(계정 것 쓰기 · 다른 곳에서 지워짐 · 동의 바뀜 · 이 탭의 지우기 · 다시 적용해 올린 고침의 복구 사본)을 이 계정의 저장소에서 치운다.
   * 동기화는 다른 일이 줄에 있으면 clearLocalRecords를 거절하고(오류도 알린다) 기록이 남아, 다음에 열 때 버린 초안을 또 고르게 하거나 거짓으로 알린다.
   * 그래서 저장소의 초안을 직접 지운다. 보내는 중인 고침이 있거나 고르기를 기다리면 지우지 않고 다음 맞춤까지 미룬다(그 고침의 하나뿐인 사본을 지우지 않게).
   */
  function discard() {
    const id = accountId;
    if (!id) return;
    if (status.pending === true || status.status === 'local-conflict') { sweep = true; return; }
    sweep = false;
    // 지운 초안은 남은 초안 목록에서도 내린다. 앞서 다른 정리가 치운 것도 남은 초안이 없으면 함께 내린다(relist).
    const before = readDrafts(id);
    dropDrafts(id, () => true); relist(id, before);
  }
  // 처음 동의나 다시 동의를 주던 초안. 동의는 base(그때 본 판) 위에 저장되어 판이 하나 오르므로, 그 뒤의 고침은 기준 판이 늘 base보다 크다.
  // 보내는 동안에는 고침을 받지 않아 이 초안에는 동의와 그때 보인 조건만 있다. 옛 판 초안은 여기서 지우지 않는다: 옛 앱은 보내는 사이의 고침도
  // 섞어 남겼고, 옛 판 문서는 어느 길로도 보내지 않으니(transport) 학생 모르게 올라가지 않는다.
  // 동의 기준 판이 초안의 기준 판보다 앞선 초안은 정상 길로는 생기지 않는다(옮겨지기 전 문서에 얹힌 동의): 끊긴 동의로 보고 함께 지운다.
  const isConsentDraft = (state, baseRevision) => Number.isSafeInteger(state.consent?.v) && state.consent.v >= CONSENT_VERSION && Number.isSafeInteger(baseRevision) && Number.isSafeInteger(state.consent.base) && state.consent.base >= baseRevision;
  // 동의가 없는 초안은 늘 빈 문서다(검사기가 동의 없는 조건을 받지 않는다). 옛 앱은 계정에서 지운 뒤 줄에 남은 옮기기가 이런 초안을 남겼다.
  // 학생이 넣은 것이 없고 서버도 받지 않는다: 고르면 빈 문서를 보내 계정에 문서가 있는데 동의 전으로 보인다. 열 때 치운다.
  const isEmptyDraft = (state) => !state.consent;

  function ensureSync() {
    if (sync) return sync;
    sync = syncFactory({
      transport, storage,
      onState: (state) => { doc = state ? clone(state) : null; phase = phaseFor(); emit(); },
      onStatus: (next) => {
        if (!next) return;
        status = { status: next.status || 'idle', revision: Number.isSafeInteger(next.revision) ? next.revision : null, pending: next.pending === true, error: next.error || null, localDrafts: next.localDrafts || [] };
        const code = next.error?.code;
        if (next.pending !== true) sendFailed = false;
        else if (code && !SELF_HEALING.has(code)) sendFailed = true;
        if (next.status === 'synced' && next.pending !== true && !isReapplying()) lastOp = null;
        // 고른 초안이 계정에 닿았다. 그 뒤의 판 충돌은 보통 고침처럼 마지막 동작만 다시 적용한다(고른 초안으로 또 덮지 않는다).
        // 충돌을 푸는 중이면 「풀지 못함」은 그 풀기가 정한다: 줄에서 앞선 다른 일이 맞춤을 알려도, 그 풀기가 뒤에서 끊기면 다시 시도가 다시 풀어야 한다.
        if (next.status === 'synced' && next.pending !== true) {
          if (adopted !== null && adopted === epoch) { adopted = null; sweep = true; }
          preferLocal = false; if (!isReapplying()) unresolved = false; carried = false;
        }
        // 다시 적용한 저장이 계정에 닿았으면 충돌 때 남긴 옛 사본(복구 기록)을 치운다. 그 변경은 이미 계정 문서에 들어갔다.
        // 미뤄 둔 치우기도 여기서 한다. 동기화가 알리는 도중이 아니라 그 일이 끝난 뒤에 치운다(그사이 또 고쳤으면 discard가 다시 미룬다).
        if (next.status === 'synced' && next.pending !== true && (cleanAfterSave || sweep)) {
          cleanAfterSave = false; sweep = true; const my = epoch;
          // 치워서 남은 초안 목록이 바뀌었으면 앱에 알린다(GPT GA6): 동기화는 다음 알림 때에야 저장소를 다시 읽는다.
          setTimeout(() => { if (my !== epoch || !sweep) return; const listed = status.localDrafts; discard(); if (status.localDrafts !== listed) emit(); }, 0);
        }
        if (next.status === 'conflict' && !isReapplying()) track(recoverConflict());
        else if (code === 'PATH_STUDY_CONSENT_STALE') track(recoverStale());
        phase = phaseFor(); emit();
      },
      onSaved: () => {}, onRemoved: () => {},
      validateState: (raw) => validateStudyDocument(raw, { allowEmpty: true }),
      emptyState: () => emptyStudyDocument(),
      scope: 'synk-path', resource: STUDY_RESOURCE, cachePrefix: STUDY_CACHE_PREFIX, operations: STUDY_OPERATIONS
    });
    return sync;
  }

  // 판 충돌: 계정 것을 받고(이 탭 것은 복구 기록에 남는다) 마지막 동작 하나만 다시 적용한다. 계정 쪽이 지워졌으면 다시 쓰지 않는다.
  async function recoverConflict() {
    // 계정 것을 받는 동안 동기화가 「맞춤」을 알리면 lastOp가 비워질 수 있어 먼저 잡아 둔다.
    // 고친 것이 어느 동의 아래였는지도 받기 전에 잡아 둔다(받으면 doc이 계정 것으로 바뀐다).
    const my = epoch, id = accountId, pendingOp = lastOp, local = status.pending === true || !!lastOp, mine = doc?.consent ? JSON.stringify(doc.consent) : null;
    let shown = doc?.consent ? JSON.stringify(doc.profile) : null;
    // 이어 보이던 초안(옛 앱이 남긴 것, 고르지 않고 이어 보내던 것)이 아직 계정에 닿지 않았다.
    const carriedDraft = status.pending === true && (isOutdated() || carried);
    reapplying = my; unresolved = true;
    try {
      // 학생이 남은 초안을 골랐으면 그 초안으로 계정을 덮는다(동의가 다르면 서버가 409로 막고 아래 recoverStale이 계정 것을 받는다).
      // 옛 판 초안이면 보내지는 않고 계정의 지금 판 위로 옮겨만 둔다(다시 동의가 그 위에 얹힌다). 계정 문서가 지워졌으면 되살리지 않는다.
      // 올리는 사이 다른 기기가 또 저장했으면 그 판 위로 다시 옮긴다(몇 번 안에 안 되면 다시 시도 · 다음 고침이 잇는다).
      for (let i = 0; preferLocal && i < 3; i++) {
        // 지우는 중이면 고른 쪽을 올리지 않는다(지운 뒤에 줄에서 돌면 빈 문서를 이 탭의 것으로 보낸다). 지우기가 끝나면 그 결과가 이긴다.
        if (isRemoving()) return;
        server = null;
        if (await sync.resolveLocal()) { if (my === epoch) unresolved = false; cleanAfterSave = true; return; }
        if (my !== epoch) return;
        if (status.status === 'conflict') continue;
        // 계정 것을 받지 못했거나 보내다 끊겼다: 동기화는 아직 충돌을 쥐고 있을 수 있다. 풀지 못한 채 두어 다시 시도가 다시 푼다.
        if (!server) return;
        unresolved = false;
        if (isGone()) await recoverStale();
        return;
      }
      if (preferLocal) return;
      let got = await sync.resolveRemote();
      // 받는 사이 이 탭에서 또 고쳤으면 한 번 더 받는다. 두 고침은 lastOp에 이어져 있다. 알림에 견줄 조건도 그 고침까지 보인 것으로 바꾼다(GPT GA1):
      // 처음 고침만 새 계정 조건과 같을 때 마지막 고침을 알림 없이 잃지 않게.
      if (!got && my === epoch && status.error?.code === 'LOCAL_CHANGED_DURING_REFRESH') { if (doc?.consent) shown = JSON.stringify(doc.profile); got = await sync.resolveRemote(); }
      if (!got || my !== epoch) return;
      unresolved = false;
      // 받은 계정 것과 똑같은 복구 사본(응답만 잃고 이미 올라간 고침)은 치운다. 남기면 그 뒤 계정이 지워지거나 동의가 바뀐 다음 열 때
      // 「고친 것이 올라가지 않았다」고 거짓으로 알린다. 같은 동의의 가장 새 사본이 계정과 똑같으면(되돌렸거나 이미 올라갔다) 앞선 사본까지 치운다:
      // 남기면 아래에서 다시 열 때 그것이 가장 새 것이 되어 고르라고 묻고, 고르면 계정 것을 덮는다(dropSettled).
      // 계정 것과 다른 사본은 아래에서 다시 적용해 올린 뒤에 치운다(cleanAfterSave). 치운 사본은 남은 초안 목록에서도 내린다(relist).
      if (doc?.consent && !status.pending) { const before = readDrafts(id); if (dropSettled(id)) relist(id, before); }
      if (!doc?.consent) { deletedElsewhere = true; orphan = lastOp || pendingOp; lastOp = null; preferLocal = false; discard(); phase = phaseFor(); emit(); return; }
      // 받는 사이 다른 곳에서 동의가 바뀌었으면(지웠다가 새로 동의 · 다시 동의) 옛 동의로 한 고침을 새 동의 위에 다시 쓰지 않는다(recoverStale과 같다).
      // 동의 바뀜을 알아보던 받기 도중 한 번 더 고치면 이 길로 온다(LOCAL_CHANGED_DURING_REFRESH).
      // 알림은 이 탭에 보이던 조건이 계정 조건과 다를 때만 한다(settleRound와 같다): 계정과 같아 남긴 초안(dropSettled)은 잃은 고침이 아니다.
      if (local && mine && JSON.stringify(doc.consent) !== mine) { if (!sentHere(id, doc.consent) && JSON.stringify(doc.profile) !== shown) consentChanged = true; lastOp = null; discard(); phase = phaseFor(); emit(); return; }
      // 이어 보이던 초안이 계정에 닿기 전에 다른 기기가 계정을 고쳤다: 말없이 계정 것으로 바꾸지 않고, 다시 열어 어느 쪽을 쓸지 고르게 한다
      // (그 초안과 그 위에 이어 고친 것은 저장소에 그대로 있다. 이 초안에는 계정 것 위에 다시 적용할 동작이 없다).
      if (carriedDraft) { reapplying = null; await open(id); return; }
      // 다시 적용한 고침은 계정에 닿을 때까지 lastOp에 둔다: 닿기 전에 또 충돌하거나 이어 고쳐도 앞의 고침을 잊지 않는다(닿으면 onStatus가 비운다).
      if (lastOp) {
        const next = createStudyDocument(lastOp(clone(doc.profile)), doc.consent);
        // 계정에서 지우는 중이면 동기화가 받지 않는다: 풀지 못한 것으로 두어 다음 다시 시도가 다시 적용한다(지우기가 끝나면 지운 것이 이긴다).
        let changed = false;
        try { changed = sync.change(next); } catch { unresolved = true; return; }
        // 다시 적용해도 바뀌는 것이 없으면 그 고침은 이미 계정에 들어 있다(응답만 잃고 올라갔거나 다른 기기가 같은 고침을 먼저 올렸다).
        // 충돌 때 남긴 복구 사본도 다시 적용해 올린 때처럼 치운다. 남기면 다음에 열 때 이미 들어간 고침을 고르라고 묻고,
        // 그 사본을 고르면 그사이 다른 기기가 고친 칸을 옛 값으로 덮는다.
        if (changed) { doc = next; cleanAfterSave = true; emit(); return; }
        lastOp = null; discard();
      }
      // 다시 적용할 것이 없었다(고침이 이미 계정에 들어 있거나 다시 적용할 동작이 없다): 치운 사본을 목록에서 내린 지금 상태를 알린다(be-r5 카본 A1).
      phase = phaseFor(); emit();
    } catch {} finally { if (reapplying === my) reapplying = null; }
  }
  // 동의가 맞지 않는다는 409: 다른 곳에서 지웠거나 동의가 바뀌었다. 계정 것을 받고, 비었으면 동의 전으로 돌린다.
  async function recoverStale() {
    // 계정 것을 받으면 동기화가 「맞춤」을 알려 lastOp를 비우므로, 넘길 고침은 받기 전에 잡아 둔다(운영 서버는 동의 검사를 판 검사보다 먼저 한다).
    // 이 탭에 올라가지 않은 고침이 있었는지는 op가 아니라 보내던 것(pending)으로 본다: op 없이 쓴 고침이나 남은 초안을 고른 것도 같다.
    const my = epoch, pendingOp = lastOp, local = status.pending === true || !!lastOp, mine = doc?.consent ? JSON.stringify(doc.consent) : null;
    const shown = doc?.consent ? JSON.stringify(doc.profile) : null;
    try {
      if (!(await sync.resolveRemote()) || my !== epoch) return;
      if (!doc?.consent) { deletedElsewhere = true; orphan = lastOp || pendingOp; lastOp = null; discard(); }
      // 다른 곳에서 다시 동의했거나 지웠다가 새로 동의했다: 옛 동의로 한 이 탭의 고침은 계정에 올리지 않고 알린다(보이던 조건이 계정 조건과 다를 때만).
      // 옛 사본(복구 기록)도 지운다. 남겨 두면 다음에 열 때 옛 동의의 초안을 고르라고 묻고, 서버는 그 초안을 또 막는다.
      else if (local && mine && JSON.stringify(doc.consent) !== mine) { if (!sentHere(accountId, doc.consent) && JSON.stringify(doc.profile) !== shown) consentChanged = true; lastOp = null; discard(); }
      phase = phaseFor(); emit();
    } catch {}
  }

  /**
   * 계정 것을 받은 뒤 남은 초안을 정리한다(열 때 · 다시 시도 · 다시 동의 앞). 고르기를 기다리는 때(local-conflict)에만 한다. 한 바퀴(settleRound):
   *   끝을 보지 못한 처음 동의 · 다시 동의와 빈 초안은 이어 보내지 않고 치운다(같은 탭의 앞선 쪽이 남긴 것도): 이 탭에서 누르지 않은 동의가
   *     학생 모르게 올라가지 않게 한다. 똑같은 사본은 가장 새 것 하나만 남긴다(dropCopies).
   *   계정 문서가 다른 곳에서 지워졌으면 그 동의로 고친 초안은 서버가 받지 않는다: 고르게 하지 않고 지운 뒤 지워졌다고 알린다(recoverStale과 같다).
   *   계정과 같은 동의의 초안은 dropSettled로 정리한다(가장 새 것이 계정과 똑같으면 앞선 사본까지).
   *   계정의 지금 동의와 다른 동의로 고친 초안은 서버가 받지 않는다(다른 곳에서 다시 동의했거나 지웠다가 새로 동의했다): 고르게 하지 않고 지운다.
   *     그 조건이 계정 것과 달랐으면 올리지 않았다고 알린다(recoverStale과 같다).
   * 치웠으면 계정 것을 다시 받고 처음부터 다시 정리한다: 받는 사이 계정이 지워지거나 동의가 바뀌었을 수 있다. 치운 것 없이 한 바퀴를 돈 뒤에만
   * (안정된 결과에서만) 남은 초안이 하나고 그 기준 판이 계정과 같으면 고르지 않고 이어 보낸다(설계 P1-6). 그래서 언제 몇 번 불러도 결론이 같다.
   *   옛 판 동의 초안(옛 앱이 남긴 것)은 보내지 않고(transport) 이어 보이기만 한다: 다시 동의하면 그 조건 위에 지금 판으로 저장한다.
   */
  function settleRound(id) {
    let dropped = dropDrafts(id, (state, base) => isEmptyDraft(state) || isConsentDraft(state, base)) + dropCopies(id);
    if (!doc?.consent) {
      // 지금 판 번호 위에서 준 동의(옛 앱이 보내다 만 처음 동의)는 남긴다: 이어 보이고, 다시 동의하면 저장된다.
      const gone = dropDrafts(id, (state) => !!state.consent && state.consent.base !== status.revision);
      if (gone) deletedElsewhere = true;
      return dropped + gone;
    }
    const consent = JSON.stringify(doc.consent), profile = JSON.stringify(doc.profile);
    dropped += dropSettled(id);
    // 다른 동의로 고친 초안은 모두 치운다. 알림은 그 가운데 가장 새 것(학생의 지금 상태)이 계정 조건과 다를 때만 한다:
    // 앞서 고쳤다가 계정 값으로 되돌렸으면 올라가지 않은 고침이 없다.
    const otherConsent = (state) => !!state.consent && JSON.stringify(state.consent) !== consent;
    const latestOther = newestDraft(id, otherConsent);
    const lost = !!latestOther && JSON.stringify(latestOther.state.profile) !== profile;
    const other = dropDrafts(id, otherConsent);
    // 이 탭이 보낸 동의면 고르지 않은 옛 초안을 지운 것뿐이다(고른 초안을 올리면 나머지를 지우는 것과 같다): 알리지 않는다.
    if (other && lost && !sentHere(id, consent)) consentChanged = true;
    return dropped + other;
  }
  async function settleDrafts(id, my) {
    const asked = choices;
    // 바퀴마다 초안이 줄어 끝이 있다. 그래도 저장소에 초안이 쉬지 않고 새로 생기면 몇 바퀴에서 멈추고 고르게 둔다(스스로 이어 보내지 않는다).
    for (let round = 0; ; round++) {
      if (status.status !== 'local-conflict' || !Number.isSafeInteger(status.revision)) return;
      if (!settleRound(id)) break;
      await sync.refresh();
      if (my !== epoch || round >= 7) return;
    }
    const drafts = status.localDrafts || [];
    // 그사이 학생이 고르기 시작했으면 스스로 이어 보내지 않는다(「계정 것 쓰기」를 누른 뒤 초안이 되살아나지 않게).
    if (choosing || choices !== asked) return;
    if (status.status === 'local-conflict' && drafts.length === 1 && drafts[0]?.baseRevision != null && drafts[0].baseRevision === status.revision) {
      // 이미 이어 보내는 중이면(열기와 다시 시도가 같은 초안을 겹쳐 골랐다) 또 고르지 않는다. 겹친 두 번째 고르기는 「없는 초안」으로 실패하며
      // 이어 보내는 표시를 끄고, 그러면 그 뒤 판 충돌에서 그 초안의 고침(이 세대의 마지막 동작에 없는 것)을 계정 것 위에 옮기지 않고 잃는다.
      if (carried) return;
      carried = true;
      const ok = await sync.selectLocalDraft(drafts[0].id);
      if (my === epoch) { if (ok) adopted = my; else carried = false; }
    }
  }

  async function open(id) {
    close();
    accountId = id; epoch++; deletedElsewhere = false; consentChanged = false; lastOp = null; orphan = null; doc = null; phase = 'loading'; emit();
    const my = epoch;
    // 끝을 보지 못하고 끊긴 처음 동의 · 다시 동의(새로고침 · 계정 바꿈)는 이어 보내지 않는다: 학생 모르게 동의가 올라가지 않게, 다시 열면 다시 누른다.
    // 똑같은 사본도 여기서 가장 새 것 하나로 줄인다: 계정 것을 받기 전(끊긴 채 열거나 첫 받기 중)에도 고르기 화면이 뜨고, 그때 누른
    // 「남은 변경 쓰기」(맨 앞 묶음)가 가장 새 상태가 아닌 묶음을 올리지 않게(계정 것과 상관없이 줄일 수 있다).
    dropDrafts(id, (state, base) => isEmptyDraft(state) || isConsentDraft(state, base));
    dropCopies(id);
    try {
      await ensureSync().open(id);
      if (my !== epoch) return false;
      await settleDrafts(id, my);
    } catch (error) {
      if (my === epoch) { status = { ...status, error: { code: error?.code || 'NETWORK' } }; }
    }
    if (my !== epoch) return false;
    phase = phaseFor(); emit();
    return phase === 'consented' || phase === 'none';
  }
  /** 동의를 보내지 못한 뒤 계정 것을 다시 받는다. 받는 사이 이 계정이 또 열렸거나 닫혔으면 false: 그 세대의 문서(보내는 중인 다른 동의)로 판정하지 않는다. */
  async function reopen(id) {
    close();
    const opened = open(id), mine = epoch;
    await opened;
    return mine === epoch && accountId === id;
  }
  function close() {
    // 미뤄 둔 치우기(다시 적용한 저장이나 고른 초안이 계정에 닿은 뒤의 옛 사본 정리)가 아직 돌지 않았으면 닫기 전에 끝낸다. 닫으면 그 치우기가
    // 사라져, 같은 탭에서 다시 열 때(계정 바뀜 · 세션이 다시 이어짐) 이미 계정에 들어간 옛 사본을 고르라고 묻고, 그것을 고르면 학생이 되돌린 값이
    // 되살아난다(무작위 시험 씨앗 712386). 보낼 것이 있거나 고르기를 기다리거나, 스스로 푸는 일(판 충돌 · 동의 어긋남)이나 고르기 · 동의 주기 · 지우기가
    // 아직 돌고 있으면 그 사본이 아직 고침의 기록이라 남긴다(충돌을 풀다 이어 보내던 초안을 고르게 하려고 다시 여는 길도 여기로 온다).
    const settled = sweep && accountId && !cleanAfterSave && !isReapplying() && !recovering() && !choosing && !isGiving() && !isRenewing() && !isRemoving();
    if (settled && status.status === 'synced' && status.pending !== true) dropDrafts(accountId, () => true);
    epoch++;
    try { sync?.close(); } catch {}
    accountId = null; doc = null; lastOp = null; orphan = null; preferLocal = false; cleanAfterSave = false; sweep = false; sendFailed = false; consentChanged = false; carried = false; phase = 'closed';
    server = null; unresolved = false; working.clear(); choosing = null; removing = null; reapplying = null; adopted = null;
    status = { status: 'closed', revision: null, pending: false, error: null, localDrafts: [] };
  }
  // 앱은 고침마다 op(받은 프로필에 같은 고침을 다시 하는 함수)를 넘긴다. 판 충돌 때 계정 것 위에 그 고침을 다시 적용하는 근거다.
  // op 없이 부르면 연달아 충돌할 때 다시 적용할 것이 없다(검수 한계: 앱은 세 호출 모두 op를 넘긴다).
  function write(nextProfile, op = null) {
    if (phase !== 'consented' || !sync || isGiving() || choosing) throw Object.assign(new Error('PATH_STUDY_NOT_CONSENTED'), { code: 'PATH_STUDY_NOT_CONSENTED' });
    if (isOutdated() || isRenewing()) throw renewRequired();
    const next = createStudyDocument(nextProfile, doc.consent);
    const prev = lastOp, chained = typeof op === 'function' ? (prev && status.pending ? (p) => op(prev(p)) : op) : null;
    // 동기화가 받은 뒤에만 마지막 동작을 바꾼다: 지우는 중이라 거절된 고침이 아직 다시 적용하지 못한 앞의 고침들을 지우지 않게.
    const changed = sync.change(next);
    lastOp = chained;
    if (changed) { doc = next; emit(); }
    return changed;
  }
  /**
   * 동의하고 처음 저장한다. base는 지금 본 계정 문서의 판 번호다(서버는 빈 행에 이 판으로 준 동의만 받는다).
   * 동의 시각은 이 기기의 시각으로 기록만 한다.
   * 돌려주는 것: true(서버가 받음) · 'exists'(받았는지 모르지만 다시 열어 보니 계정에 동의 문서가 있다) · false.
   */
  async function give({ profile, minor, lang }) {
    // 학생이 남은 초안을 고르는 중이면 받지 않는다: 고른 초안이 계정 판 위로 옮겨지기 전의 문서에 동의를 얹지 않게.
    if (!sync || !accountId || isGiving() || isRenewing() || isRemoving() || choosing) return false;
    // 이 동의는 부른 때의 계정 것이다. 기다리는 사이 계정이 바뀌면 그 계정에 이 답(나이 · 언어)을 쓰지 않는다.
    const id = accountId, my = epoch, same = () => my === epoch && accountId === id;
    if (phase !== 'none' || !Number.isSafeInteger(status.revision)) {
      try { await sync.refresh(); } catch {}
      if (!same()) return false;
      phase = phaseFor(); emit();
      if (atServer()) return 'exists';
      if (phase !== 'none' || !Number.isSafeInteger(status.revision)) return false;
    }
    if (choosing) return false;
    const consent = { v: CONSENT_VERSION, at: stamp(now()), minor: minor === true, guardian: minor === true, lang, base: status.revision };
    const next = createStudyDocument(profile, consent), sent = JSON.stringify(next.consent);
    giving = my;
    try {
      // 계정에서 지우는 중이면 동기화가 받지 않는다(던진다): 보내지 않은 것이다.
      try { sync.change(next); } catch { return false; }
      remember(id, sent);
      deletedElsewhere = false; orphan = null;
      doc = next; phase = phaseFor(); emit();
      let ok = false;
      // 보낸 동의가 계정에 있는지까지 본다: 보내는 사이 다른 일(겹친 지우기)이 이 초안을 치우면 동기화는 「보낼 것 없음」이라고만 답한다.
      try { ok = (await sync.flush()) === true && !status.pending && JSON.stringify(server?.consent ?? null) === sent; } catch { ok = false; }
      // 보내는 사이 계정을 닫거나 바꿨으면 그 계정에 남은 동의 초안을 지운다(학생 모르게 보내지 않게. 같은 계정을 다시 열었으면 open이 이미 지웠다).
      if (!same()) { if (accountId !== id) dropDrafts(id, isConsentDraft); return false; }
      giving = null;
      if (!ok) {
        close(); wipe(id);
        return (await reopen(id)) && atServer() ? 'exists' : false;
      }
      phase = phaseFor(); emit();
      return true;
    } finally { if (giving === my) giving = null; }
  }
  /**
   * 다시 동의가 계정에 닿은 뒤 이 탭에 남은 옛 판 초안(고르지 않은 것)을 치운다. 계정은 이제 옛 판 동의로 고친 것을 받지 않으니 어느 길로도 보낼 수 없고,
   * 남겨 두면 다음에 열 때 「다른 기기에서 동의가 바뀌었다」고 잘못 알린다. 학생은 보이던 조건 위에 다시 동의했다.
   */
  const dropOldDrafts = (id) => { const before = readDrafts(id); if (dropDrafts(id, (state) => !!state.consent && state.consent.v < CONSENT_VERSION)) { relist(id, before); emit(); } };
  /**
   * 다시 동의하기 전에 화면의 문서를 계정의 지금 판 위에 맞춘다: 계정 것을 다시 보고(다른 기기가 그새 고쳤거나 지웠을 수 있다), 판 충돌을 끝까지 풀고, 남은 초안을 정리한다.
   * 맞추지 않고 동의를 만들면 동의의 base와 보내는 판이 어긋나 서버가 받지 않는다. 계정 것을 보지 못했거나 다 풀지 못했으면 false.
   */
  async function align() {
    const my = epoch, id = accountId;
    if (!(await quiet(my))) return false;
    if (unresolved) { track(recoverConflict()); if (!(await quiet(my)) || unresolved) return false; }
    server = null;
    // 올라가지 않은 지금 판 고침은 먼저 보낸다. 옛 판 문서(옛 앱이 남긴 초안)는 보내지 않고 그 위에 다시 동의한다(보여 준 조건 그대로 저장한다).
    try { await (status.pending && !isOutdated() ? sync.flush() : sync.refresh()); } catch {}
    if (!(await quiet(my)) || unresolved) return false;
    // 이어 보이던 옛 판 초안의 계정 문서가 그새 지워졌으면 다시 동의로 되살리지 않는다: 지워졌다고 알린다(앞서 이 확인이 끊겼어도 여기서 다시 한다).
    if (isGone()) { await recoverStale(); return false; }
    // 앞서 끊겨 고르기를 기다리던 옛 앱의 초안이 하나면 그 조건 위에 다시 동의한다(열 때와 같은 규칙).
    try { await settleDrafts(id, my); } catch {}
    if (!(await quiet(my))) return false;
    phase = phaseFor(); emit();
    return server !== null && !unresolved;
  }
  /**
   * 옛 판 동의 문서에 지금 판으로 다시 동의한다. 조건은 계정 것을 그대로 두고 동의만 바꾼다.
   * base는 지금 본 계정 문서의 판 번호다(서버는 문서가 있는 행에서 더 높은 판을 지금 판 기준으로 준 동의만 받는다).
   * 돌려주는 것: true(서버가 받음) · 'exists'(그새 다른 곳에서 이미 다시 동의했다) · false.
   */
  async function renew({ minor, lang }) {
    if (!sync || !accountId || isGiving() || isRenewing() || isRemoving() || choosing) return false;
    // 이 다시 동의는 부른 때의 계정 것이다. 기다리는 사이 계정이 바뀌면 그 계정에 이 답(나이 · 언어)을 쓰지 않는다.
    const id = accountId, my = epoch, same = () => my === epoch && accountId === id;
    const fresh = () => atServer() && doc.consent.v >= CONSENT_VERSION;
    if (!(await align()) || !same()) return false;
    if (fresh()) return 'exists';
    if (isGone()) return false;
    // 계정 것을 맞추는 사이 학생이 남은 초안을 고르기 시작했으면 얹지 않는다: 그 초안은 아직 계정의 지금 판 위로 옮겨지지 않았다.
    if (choosing || !isOutdated() || !Number.isSafeInteger(status.revision) || ['conflict', 'local-conflict'].includes(status.status)) return false;
    const consent = { v: CONSENT_VERSION, at: stamp(now()), minor: minor === true, guardian: minor === true, lang, base: status.revision };
    const next = createStudyDocument(doc.profile, consent), sent = JSON.stringify(next.consent);
    lastOp = null; consentChanged = false;
    // 서버가 받기 전에는 읽기만 그대로 둔다(snapshot.outdated · write). 보내는 사이 고친 것이 실패 뒤 지우기에 함께 사라지지 않게.
    renewing = my;
    try {
      try { sync.change(next); } catch { return false; }
      remember(id, sent);
      doc = next; phase = phaseFor(); emit();
      let ok = false;
      try { ok = (await sync.flush()) === true && !status.pending && JSON.stringify(server?.consent ?? null) === sent; } catch { ok = false; }
      // 보내는 사이 계정을 닫거나 바꿨으면 그 계정에 남은 다시 동의 초안을 지운다(학생 모르게 보내지 않게. 같은 계정을 다시 열었으면 open이 이미 지웠다).
      if (!same()) { if (accountId !== id) dropDrafts(id, isConsentDraft); return false; }
      renewing = null;
      if (!ok) {
        // 보내지 못한 다시 동의를 초안으로 남기지 않고(다시 열 때 open이 그 초안만 지운다) 계정 것을 다시 받는다.
        // 보이던 조건이 옛 앱이 남긴 초안이었으면 그 초안은 남아 다시 보이고, 학생이 다시 누르면 된다(그 고침을 잃지 않는다).
        // 응답만 잃었으면 계정에 이 동의가 있다(true). 다른 곳의 다시 동의가 먼저였으면 'exists'.
        if (!(await reopen(id)) || !fresh()) return false;
        if (JSON.stringify(doc.consent) !== sent) return 'exists';
        dropOldDrafts(id);
        return true;
      }
      dropOldDrafts(id);
      phase = phaseFor(); emit();
      return true;
    } finally { if (renewing === my) renewing = null; }
  }
  /**
   * 계정의 문서를 지운다. 응답을 잃었거나 판이 달랐으면 계정 것을 다시 보고 비었는지로 판단한다. 지운 뒤 이 문서의 복구 기록도 지운다.
   * 다시 볼 때 아직 올라가지 않은 고침을 덮지 않는다(refresh): 판이 다르면 recoverConflict가 그 고침을 계정 것 위에 다시 적용한다.
   */
  async function remove() {
    if (!sync || !accountId) return false;
    const my = epoch, id = accountId, same = () => my === epoch && accountId === id;
    // 스스로 푸는 일(판 충돌 · 동의 어긋남)이 끝난 뒤에 지운다: 그 일이 지운 뒤에 끝나면 이 탭이 지운 것을 「다른 곳에서 지워졌어요」로 알린다.
    // 기다림이 끝난 뒤 계정을 다시 본다: quiet는 기다림이 끝난 순간의 세대만 보아, 그 뒤 같은 흐름에서 다른 계정을 열면 그 계정의 문서를 지운다(끝 판 GPT GA2).
    if (!(await quiet(my)) || !same() || isRemoving()) return false;
    removing = my;
    let ok = false;
    // 지우기 전까지 이 탭이 그 계정에 보낸 동의. 지우기가 닿으면 이것만 버린다(카본 A2 · GPT GA3).
    const seen = [...(sentConsents.get(id) || [])];
    try {
      try { ok = await sync.remove(); } catch { ok = false; }
      // 이 탭의 지우기가 계정에 닿았으면, 마무리를 기다리는 사이 같은 계정을 다시 열었어도 지운 것이다(새로 연 쪽은 지운 계정을 받는다).
      // 「지우지 못했어요」라고 하면 학생은 고친 것이 남았다고 믿는다.
      const landed = () => ok === true && accountId === id;
      if (!same()) return landed();
      if (!ok) {
        server = null;
        try { if (!recovering()) await sync.refresh(); } catch {}
        if (!(await quiet(my)) || !same()) return false;
        ok = server !== null && server.consent === null && !doc?.consent;
      }
      if (!(await quiet(my)) || !same()) return landed();
      // 이 탭이 지웠다: 지우는 사이 알게 된 「다른 곳에서 지워졌어요」와 그때 넘길 고침은 버리고, 풀던 충돌과 고른 쪽도 내려놓는다(지운 것이 이긴다).
      if (ok) { lastOp = null; orphan = null; deletedElsewhere = false; preferLocal = false; unresolved = false; discard(); }
      phase = phaseFor(); emit();
      return ok;
    } finally {
      // 계정의 문서가 지워졌으면(이 탭의 지우기가 닿았거나 다시 보니 비었다) 지우기 전까지 이 탭이 그 계정에 보낸 동의 기록도 버린다: 거둔 동의를
      // 탭 메모리에 두지 않는다. 기다리는 사이 같은 계정을 다시 열어 새로 준 동의의 기록은 남긴다(카본 A2 · GPT GA3).
      if (ok === true) forget(id, seen);
      if (removing === my) {
        removing = null;
        // 지우지 못했다: 지우는 동안 미뤄 둔 충돌 풀기(고른 초안 올리기 · 고침 다시 적용)를 이어 한다. 학생이 다시 시도를 누르지 않아도 멈춰 있지 않게.
        if (!ok && same() && unresolved && !recovering()) track(recoverConflict());
      }
    }
  }
  /** 학생의 고르기 하나를 끝까지 한다. 끝나기 전에 같은 고르기를 또 누르면 그것을 기다리고, 다른 고르기는 받지 않는다(늦게 닿은 고르기가 그 뒤의 고침을 덮지 않게). */
  function choose(kind, work) {
    if (choosing) return choosing.kind === kind ? choosing.done : Promise.resolve(false);
    // 동의를 보내는 동안에는 고르지 않는다(보내는 동의 초안을 다른 초안으로 바꾸지 않게).
    if (isGiving() || isRenewing() || isRemoving()) return Promise.resolve(false);
    choices++;
    const one = { kind, done: null };
    one.done = (async () => { try { return await work(); } finally { if (choosing === one) { choosing = null; emit(); } } })();
    choosing = one;
    return one.done;
  }
  /** 남은 초안을 골라 계정에 올린다. 그사이 계정이 바뀌었으면(판 충돌) 이 초안으로 덮는다. */
  // 다시 열기 전에 누른 고르기가 늦게 실패로 끝나도 다시 연 뒤 새로 고른 것(preferLocal)을 끄지 않는다.
  const pickDraft = (id) => choose('pick', async () => {
    if (!sync) return false;
    const my = epoch; preferLocal = true;
    const ok = await sync.selectLocalDraft(id);
    if (my === epoch) { if (ok) adopted = my; else preferLocal = false; }
    return ok;
  });
  const useAccount = () => choose('account', async () => {
    preferLocal = false; carried = false; adopted = null;
    if (!sync) return false;
    const my = epoch, ok = await sync.resolveRemote();
    // 학생이 이 기기의 초안을 버렸다: 다음에 열 때 또 고르게 하거나 「동의가 바뀌었다」고 알리지 않게 바로 치운다.
    if (ok === true && my === epoch) discard();
    return ok;
  });
  /** 올라가지 않은 변경을 다시 보내거나 계정 것을 다시 본다. 끊긴 채 열려 고르기를 기다리던 초안도 열 때와 같은 규칙으로 정리한다. */
  const retry = async () => {
    if (!sync || !accountId) return false;
    const my = epoch, id = accountId;
    // 판 충돌을 풀다 끊겼으면 그것부터 푼다(동기화는 풀지 못한 충돌 위에서는 보내지 않는다).
    if (unresolved && !recovering()) track(recoverConflict());
    if (!(await quiet(my))) return false;
    // 보낸 것의 답을 확인하지 못했다(INVALID_CARE_RESPONSE). 다른 기기가 이 탭과 같은 내용을 두 판 이상 뒤에 먼저 저장했으면, 서버는 응답 유실
    // 재확인으로 그 판을 답하는데 동기화는 보낸 판 바로 다음 판만 받아 이렇게 끝난다. 같은 것을 또 보내면 같은 답이니 계정 것부터 다시 받는다
    // (판이 다르면 판 충돌로 풀고, 판이 같으면 이어 보낸다).
    const recheck = status.error?.code === 'INVALID_CARE_RESPONSE';
    const ok = await (status.pending && !isOutdated() && !recheck ? sync.flush() : sync.refresh());
    if (!(await quiet(my))) return false;
    if (status.status === 'local-conflict') {
      try { await settleDrafts(id, my); } catch {}
      if (my === epoch) { phase = phaseFor(); emit(); }
    }
    return ok;
  };
  const clearNotice = () => { deletedElsewhere = false; consentChanged = false; emit(); };
  const takeOrphan = () => { const op = orphan; orphan = null; return op; };
  /** 로그아웃 때 올리지 못한 이 문서의 초안 · 복구 기록과 이 탭이 그 계정에 보낸 동의 기록을 지운다(학생이 확인한 뒤에만, 공용 기기에 성적 · 돈을 남기지 않게). */
  const discardLocal = (id = accountId) => { if (!id) return; if (accountId === id) close(); wipe(id); sentConsents.delete(id); emit(); };
  return Object.freeze({ open, close, snapshot, write, give, renew, remove, pickDraft, useAccount, retry, clearNotice, discardLocal, takeOrphan });
}
