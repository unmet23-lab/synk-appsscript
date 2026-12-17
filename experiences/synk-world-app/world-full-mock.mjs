// SYNK LEVEL 앱 안 실전 모의의 부모 쪽(장 docs/오리진/판/261217-LIFE-level-in-app-full-mock.md 「만들 것」 1, 3~8번).
// 1. createFullMockSync: 끝난 결과를 계정 놀이 기록 synk.level.full-mock.v1 한 건에 합쳐 올리는 다리.
//    서버는 이 칸을 state 밖 extraRecords로 따로 보낸다(12-05 캠퍼스 카페와 같은 길, docs/현장노트/배포_공개.md 「놀이 기록 키 하나를 더할 때」).
//    그래서 이 칸을 모르는 옛 탭의 공용 호스트는 계정 기록을 거절하지 않고, 공용 호스트의 「이어 갈 기록 고르기」에도 이 칸이 나오지 않는다.
//    올릴 결과는 회마다 한 열쇠(이 기기)다. 다리는 계정 값을 읽어 올릴 결과와 합친 값이 다를 때만 앞값을 대조해 쓰고, 갈리면 다시 읽어 합친다(묻지 않는다).
// 2. fullMockDevice: 「내 4급」 줄이 읽을 이 기기의 풀던 회(틀이 적는 기기 사본을 읽기만 한다).
// 3. openFullMockSheet: 웹 시험장의 앱 안 입구(embed.html?embed=level)를 같은 출처 틀로 띄우는 전체 화면 창과 틀과의 말(약속 판 1, play-common/level-full-mock.mjs).
import {
  FULL_MOCK_KEY, keyHead, runKey, resultKey, resultPrefix, isRun, newRun, canon, isRow, readRecord, mergeRecords, recordOfResult,
  recordText, confirmedIn, readRunCopy, envelope, isEnvelope, CHILD_TYPES, AREAS, nextAreas,
} from '../play-common/level-full-mock.mjs';

// index.html이 아니라 embed.html을 여는 까닭: 공개 사본은 방문 셈을 index.html에만 넣는다. 앱 안에서 푼 회가 웹 시험장의 방문과 완주로 세어지면
// 웹 시험장 장의 숫자가 흐려진다(앱은 /world/에서 world_keep4_full_mock으로 따로 센다). embed.html은 시험장 빌드가 검색 제외와 측정 제외만 더해 짓는다.
export const FULL_MOCK_EXAM_URL = '/korean/topik-mock/embed.html?embed=level';
export const FULL_MOCK_WEB_URL = 'https://synk.im/korean/topik-mock/';
// 로그인이 끝났거나 계정이 바뀌었다: 이 다리는 멈춘다. 다시 보내도 같은 거절: 올릴 결과는 이 기기에 둔다(다음 접속에 다시).
const STOP = new Set(['AUTH_REQUIRED', 'AUTH_SESSION_MISSING', 'SESSION_REVOKED', 'UNAUTHORIZED', 'ACCOUNT_UNAVAILABLE', 'PRODUCT_FORBIDDEN', 'PLATFORM_ACCOUNT_MISMATCH',
  'ACCOUNT_CHANGED', 'ACCOUNT_MISMATCH', 'STALE_RESPONSE', 'PLAY_SESSION_ENDED']);
const HOLD = new Set(['INVALID_PLAY_STATE', 'PLAY_DATA_TOO_LARGE', 'PAYLOAD_TOO_LARGE', 'COMMAND_ID_CONFLICT', 'INVALID_PLAY_COMMAND', 'INVALID_PLAY_REQUEST', 'INVALID_JSON',
  'JSON_REQUIRED', 'INVALID_REQUEST', 'INVALID_RESPONSE', 'PLAY_ACCOUNT_MISMATCH', 'PLAY_NOT_READY', 'PLAY_UNAVAILABLE']);
const CONFLICT_MAX = 3, LOCK_MS = 20000, COUNTED_MAX = 24;
const fault = code => Object.assign(Error(code), { code });
const quiet = fn => { try { return fn(); } catch { return null; } };
// 저장소를 막은 브라우저는 localStorage를 읽기만 해도 던진다. 기본 인자에서 던지면 함수 몸의 quiet까지 가지 못하므로 여기서 null로 받는다.
const localStore = () => quiet(() => globalThis.localStorage);
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const readKeys = value => (Array.isArray(value) && value.every(key => typeof key === 'string' && key.length > 0 && key.length <= 200) ? value : null);
const countedKey = head => `${head}:counted`;

// ── 올릴 결과 ──
// 값: {v:1, account, run, finished, row, state}. finished는 그 회를 끝낸 기기가 done으로 적은 결과다(쓰기 점수로 다시 적어도 지운 때까지 남는다).
function readPending(text, owner, run) {
  let value;
  try { value = JSON.parse(text); } catch { return null; }
  if (!isObject(value) || value.v !== 1 || value.account !== owner || value.run !== run || !isRow(value.row) || value.row.run !== run
    || !isObject(value.state) || value.state.run !== run) return null;
  return { row: value.row, state: value.state, finished: value.finished === true };
}

/** 이 계정의 올릴 결과 목록 [{key, run, text, result}]. 꼴이 아니거나 다른 계정 값이 든 열쇠는 건너뛴다(지우지 않는다). */
export function listPending({ owner, storage = localStore() }) {
  const list = [];
  if (typeof owner !== 'string' || !owner || !storage) return list;
  const prefix = resultPrefix(keyHead(owner));
  const size = quiet(() => storage.length) ?? 0;
  for (let i = 0; i < size; i += 1) {
    const key = quiet(() => storage.key(i));
    if (typeof key !== 'string' || !key.startsWith(prefix)) continue;
    const run = key.slice(prefix.length);
    if (!isRun(run)) continue;
    const text = quiet(() => storage.getItem(key));
    const result = typeof text === 'string' ? readPending(text, owner, run) : null;
    if (result) list.push({ key, run, text, result });
  }
  return list;
}

/** 이 기기의 기기 사본(틀만 적는다)을 읽기만 한다. readRunCopy 꼴 또는 null. */
export function fullMockDevice({ owner, storage = localStore() }) {
  if (typeof owner !== 'string' || !owner || !storage) return null;
  return readRunCopy(quiet(() => storage.getItem(runKey(keyHead(owner)))));
}

/**
 * 계정 다리. prepare(): {load(), mutate(body)}(account.prepareCafeRecord 같은 synk-play 통로). guard(): 계정이 바뀌었으면 던진다.
 * upload(): 계정 값을 읽고(받는 열쇠인지, 지난 결과), 올릴 결과가 있으면 합쳐 올린 뒤 확인된 것을 지운다. 여러 번 불러도 한 번에 하나씩 돈다.
 * onSealed(run): 그 회의 결과가 계정에 확인되어 지웠다. onCounted(run): 그 회를 끝낸 기기의 결과가 처음 확인되었다(재는 값, 회마다 한 번).
 * status(): {phase, reason, accepts, account, pending}. phase: idle · syncing · synced · waiting(못 올림, 다시 시도) · held(서버가 거절) ·
 *   unsupported(서버가 이 열쇠를 받지 않음) · unreadable(계정 값의 판이 크거나 읽을 수 없어 쓰지 않음) · stopped.
 */
export function createFullMockSync({ owner, prepare, guard = () => {}, storage = localStore(), locks = globalThis.navigator?.locks,
  uuid = () => globalThis.crypto.randomUUID(), onChange = () => {}, onSealed = () => {}, onCounted = () => {}, lockMs = LOCK_MS }) {
  const head = keyHead(owner), lockName = `${head}:sync`, listeners = new Set();
  let phase = 'idle', reason = null, accepts = null, account = null, port = null, stopped = false, running = null, again = false;
  const status = () => ({ phase, reason, accepts, account, pending: stopped ? 0 : listPending({ owner, storage }).length });
  const tell = event => { for (const fn of [...listeners]) quiet(() => fn(event)); };
  const changed = () => { quiet(() => onChange(status())); tell({ type: 'change' }); };
  const set = (next, why = null) => { phase = next; reason = why; changed(); };
  function live() { if (stopped) throw fault('PLAY_SESSION_ENDED'); guard(); }
  // 응답이 이 계정 것인지 본다. 받는 열쇠에 이 칸이 있고 extraRecords가 있을 때만 받는 서버다.
  function accept(value) {
    live();
    const records = value?.state?.records, extra = value?.extraRecords;
    if (value?.ok !== true || value.scope !== 'synk-play' || value.accountId !== owner || !Number.isSafeInteger(value.revision) || value.revision < 0 || !isObject(records)) throw fault('PLAY_ACCOUNT_MISMATCH');
    const takes = !!readKeys(value.recordKeys)?.includes(FULL_MOCK_KEY) && isObject(extra);
    const text = takes && Object.hasOwn(extra, FULL_MOCK_KEY) ? extra[FULL_MOCK_KEY] : null;
    if (text !== null && typeof text !== 'string') throw fault('PLAY_ACCOUNT_MISMATCH');
    return { takes, text };
  }
  async function connect() {
    live();
    if (!port) {
      const next = await prepare();
      live();
      if (typeof next?.load !== 'function' || typeof next?.mutate !== 'function') throw fault('PLAY_NOT_READY');
      port = next;
    }
    return port;
  }
  // 같은 계정의 탭끼리 차례를 지킨다. 잠금이 없는 브라우저는 그대로 하고(앞값 대조가 정리한다), 오래 막히면 이번 차례를 넘긴다.
  async function serial(task) {
    if (typeof locks?.request !== 'function') return task();
    const giveUp = new AbortController(), wait = setTimeout(() => giveUp.abort(), lockMs);
    try { return await locks.request(lockName, { signal: giveUp.signal }, () => { clearTimeout(wait); return task(); }); }
    catch (error) { if (error?.name === 'AbortError' && giveUp.signal.aborted) throw fault('FULL_MOCK_LOCK_BUSY'); throw error; }
    finally { clearTimeout(wait); }
  }
  // 재는 값은 회마다 한 번: 센 회 번호를 이 기기에 남긴다(최근 것만).
  function count(run) {
    const key = countedKey(head);
    const list = quiet(() => JSON.parse(storage.getItem(key) || '[]'));
    const seen = Array.isArray(list) ? list.filter(isRun) : [];
    if (seen.includes(run)) return false;
    quiet(() => storage.setItem(key, JSON.stringify([...seen, run].slice(-COUNTED_MAX))));
    return true;
  }
  async function once() {
    live();
    set('syncing');
    const p = await connect();
    for (let conflicts = 0; ;) {
      const answer = accept(await p.load());
      if (!answer.takes) { accepts = false; set('unsupported'); return; }
      accepts = true;
      let read = readRecord(answer.text);
      if (!read.ok) { account = null; set('unreadable', read.reason); return; }
      account = read.value;
      const list = listPending({ owner, storage });
      if (!list.length) { set('synced'); return; }
      const merged = list.reduce((value, item) => mergeRecords(value, recordOfResult(item.result)), account);
      if (canon(merged) !== canon(account)) {
        let reply;
        try { reply = accept(await p.mutate({ action: 'progress', id: uuid(), changes: [{ key: FULL_MOCK_KEY, previous: answer.text, value: recordText(merged) }] })); }
        catch (error) {
          // 다른 기기나 탭이 먼저 썼다: 계정 값을 다시 읽어 합친다(끝없이 엇갈리면 이번 차례를 넘긴다).
          if (error?.code === 'REVISION_CONFLICT' && !stopped && ++conflicts <= CONFLICT_MAX) continue;
          throw error;
        }
        if (!reply.takes) { accepts = false; set('unsupported'); return; }
        read = readRecord(reply.text);
        if (!read.ok) { account = null; set('unreadable', read.reason); return; }
        account = read.value;
      }
      // 확인: 그 순간의 올릴 결과를 다시 읽어 견준다. 그사이 다시 매겼으면 지우지 않고 다음 차례에 다시 올린다.
      live();
      for (const item of list) {
        if (quiet(() => storage.getItem(item.key)) !== item.text || !confirmedIn(account, item.result)) continue;
        quiet(() => storage.removeItem(item.key));
        if (item.result.finished && count(item.run)) quiet(() => onCounted(item.run));
        quiet(() => onSealed(item.run));
        tell({ type: 'sealed', run: item.run });
      }
      set(listPending({ owner, storage }).length ? 'waiting' : 'synced');
      return;
    }
  }
  function fail(error) {
    if (stopped) return;
    const code = error?.code;
    if (STOP.has(code)) { close(); return; }
    if (HOLD.has(code) || error?.status === 400 || error?.status === 413) { set('held', code || 'rejected'); return; }
    set('waiting', code || 'NETWORK_UNAVAILABLE');
  }
  function upload() {
    if (stopped) return Promise.resolve(status());
    if (running) { again = true; return running; }
    running = (async () => {
      try { do { again = false; await serial(once); } while (again && !stopped); }
      catch (error) { fail(error); }
      finally { running = null; }
      return status();
    })();
    return running;
  }
  /** 틀이 보낸 그 회의 줄과 결과 상태를 올릴 결과로 적는다(회마다 한 열쇠, 통째로 바꿔 적는다). 적었으면 true. */
  function save({ row, state }, { finished = false } = {}) {
    if (stopped || !isRow(row) || !isObject(state) || state.run !== row.run) return false;
    const key = resultKey(head, row.run);
    const had = quiet(() => storage.getItem(key));
    const before = typeof had === 'string' ? readPending(had, owner, row.run) : null;
    try { storage.setItem(key, JSON.stringify({ v: 1, account: owner, run: row.run, finished: finished || before?.finished === true, row, state })); }
    catch { return false; }
    changed();
    return true;
  }
  const pendingFor = run => listPending({ owner, storage }).some(item => item.run === run);
  /** 알림 듣기: {type:'change'} · {type:'sealed', run}. 돌려주는 함수로 그만 듣는다. */
  const listen = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  function close() { if (stopped) return; stopped = true; port = null; phase = 'stopped'; reason = null; changed(); listeners.clear(); }
  return Object.freeze({ owner, head, upload, save, status, pendingFor, listen, close });
}

// ── 시트의 글(세 말) ──
const TEXT = {
  title: ['TOPIK II 실전 모의시험', 'TOPIK II full practice test', 'TOPIK II бүрэн сорил'],
  back: ['내 4급', 'My level 4', 'Миний 4-р түвшин'],
  backLabel: ['닫고 내 4급으로 돌아가기', 'Close and go back to My level 4', 'Хаагаад Миний 4-р түвшин рүү буцах'],
  loading: ['시험지를 받고 있어요', 'Getting the test paper', 'Шалгалтын материалыг авч байна'],
  device: ['답은 이 기기에 저장하고 있어요', 'Your answers are being saved on this device', 'Хариултыг энэ төхөөрөмжид хадгалж байна'],
  view: ['지난 결과를 보고 있어요', 'You are viewing your last result', 'Өмнөх үр дүнгээ харж байна'],
  synced: ['결과를 계정에 남겼어요', 'Your result is saved to your account', 'Үр дүнг бүртгэлдээ хадгаллаа'],
  waiting: ['계정 저장을 기다리고 있어요. 이 기기에는 저장했어요', 'Waiting to save to your account. It is saved on this device', 'Бүртгэлд хадгалахыг хүлээж байна. Энэ төхөөрөмжид хадгалсан'],
  notUploaded: ['결과를 계정에 아직 못 올렸어요', 'Your result is not in your account yet', 'Үр дүн бүртгэлд хараахан ороогүй байна'],
  retryUpload: ['다시 올리기', 'Try again', 'Дахин илгээх'],
  saveFailed: ['이 기기에 저장 공간이 없어 결과를 계정에 올리지 못했어요', 'There is no storage space on this device, so your result was not sent to your account', 'Энэ төхөөрөмжид хадгалах зай байхгүй тул үр дүнг бүртгэлд илгээж чадсангүй'],
  unreadable: ['계정의 실전 모의 기록을 읽지 못했어요. 앱을 새로 열어 주세요', 'We could not read the test record in your account. Please reopen the app', 'Бүртгэл дэх сорилын бүртгэлийг уншиж чадсангүй. Аппаа дахин нээнэ үү'],
  offline: ['계정 기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요', 'We could not load your account record. Please open it again in a moment', 'Бүртгэлийн мэдээллийг ачаалж чадсангүй. Түр хүлээгээд дахин нээнэ үү'],
  paperFailed: ['시험지를 받지 못했어요', 'We could not get the test paper', 'Шалгалтын материалыг авч чадсангүй'],
  retryPaper: ['다시 받기', 'Try again', 'Дахин авах'],
  web: ['웹 모의시험에서 풀기', 'Take it on the web', 'Вэб сорилоор өгөх'],
  noFrame: ['앱 안 시험장을 열지 못했어요. 웹 모의시험에서 풀 수 있어요', 'The test could not open in the app. You can take it on the web', 'Сорилыг аппын дотор нээж чадсангүй. Вэб сорилоор өгч болно'],
  storageFailed: ['이 기기에 저장할 수 없어 앱 안에서 풀 수 없어요', 'This device cannot save your answers, so the test cannot run in the app', 'Энэ төхөөрөмжид хадгалах боломжгүй тул аппын дотор өгөх боломжгүй'],
  unsupported: ['새 판 앱에서 풀던 회예요. 앱을 새로 열어 주세요', 'This test was started in a newer version of the app. Please reopen the app', 'Энэ сорилыг аппын шинэ хувилбарт эхэлсэн байна. Аппаа дахин нээнэ үү'],
  notAccepted: ['지금은 앱 안에서 새 회를 열 수 없어요. 웹 모의시험에서 풀 수 있어요', 'A new test cannot open in the app right now. You can take it on the web', 'Одоогоор аппын дотор шинэ сорил эхлүүлэх боломжгүй. Вэб сорилоор өгч болно'],
  noResult: ['아직 끝낸 실전 모의가 없어요', 'You have not finished a full test yet', 'Дуусгасан бүрэн сорил одоогоор алга'],
  mismatch: ['시험지가 고쳐져 풀던 회를 이어 풀 수 없어요', 'The test paper was updated, so you cannot continue that test', 'Шалгалтын материал шинэчлэгдсэн тул эхэлсэн сорилоо үргэлжлүүлэх боломжгүй'],
  startNew: ['새 회 시작하기', 'Start a new test', 'Шинэ сорил эхлүүлэх'],
  discard: ['풀던 회 지우기', 'Delete the unfinished test', 'Дуусаагүй сорилыг устгах'],
  discarded: ['풀던 회를 지웠어요', 'The unfinished test was deleted', 'Дуусаагүй сорилыг устгалаа'],
  closeLate: ['마지막으로 저장한 뒤의 답과 시간이 남지 않을 수 있어요. 한 번 더 누르면 닫아요', 'Answers and time since the last save may not be kept. Press again to close', 'Сүүлд хадгалснаас хойшх хариулт, хугацаа хадгалагдахгүй байж магадгүй. Хаахын тулд дахин дарна уу'],
  closedSaved: ['시계를 멈추고 이 기기에 저장했어요', 'The clock is paused and your test is saved on this device', 'Цагийг зогсоож, энэ төхөөрөмжид хадгаллаа'],
};
const LANG_AT = { ko: 0, en: 1, mn: 2 };
export const fullMockText = (key, lang = 'ko') => TEXT[key]?.[LANG_AT[lang] ?? 0] ?? '';

/**
 * 전체 화면 시트를 열고 틀과 말을 주고받는다. from: 'mock'(실전 모의 줄) · 'resume'(이어 풀기 줄) · 'result'(지난 실전 모의 결과 줄).
 * owner와 sync는 연 때의 계정 것이다. canNew(): 새 회를 열 수 있는 8주 구간인가. onNext(area): 결과의 다음 단추(닫은 뒤 부른다).
 * areas(): 결과의 다음 단추가 지금 열 수 있는 영역(공개본은 쓰기 연습이 준비 중이면 뺀다). 틀은 이 영역으로만 잇는다.
 * onClosed(): 닫힌 뒤(「내 4급」 줄을 다시 읽게). send(action): 익명 핵심 행동. toast(text): 닫은 뒤 한 줄 알림.
 * 돌려주는 값: {close(), accountChanged(), done(닫히면 풀리는 Promise)}.
 */
export function openFullMockSheet({ from = 'mock', owner, sync, storage = localStore(), doc = globalThis.document, win = globalThis.window,
  examUrl = FULL_MOCK_EXAM_URL, webUrl = FULL_MOCK_WEB_URL, lang = () => 'ko', canNew = () => false, areas = () => AREAS, onNext = () => {}, onClosed = () => {},
  send = () => {}, toast = () => {}, now = () => Date.now(), helloMs = 8000, readyMs = 45000, saveMs = 2000, lateMs = 10000, accountMs = 10000, openNo = 1 }) {
  const head = keyHead(owner), origin = win.location.origin;
  const L = () => (['ko', 'en', 'mn'].includes(lang()) ? lang() : 'ko');
  const T = key => fullMockText(key, L());
  let stage = 'hello', mode = null, run = null, viewRun = null, paper = null, closing = null, closed = false, forced = false, settled = null, leaving = false;
  // ended: 이 시트에서 결과에 들어선 회(done을 받았거나 결과 단계 사본을 연 회). 닫을 때 시계를 멈추고 적을 일이 없다.
  // unsaved: 틀이 보낸 결과를 올릴 결과로 적지 못한 회(저장 공간이 없다). 머리 줄이 계정에 남겼다고 말하지 않게 한다.
  const timers = new Set(), sealed = new Set(), ended = new Set(), unsaved = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const cancel = id => { clearTimeout(id); timers.delete(id); };
  let helloTimer = 0, readyTimer = 0, saveTimer = 0, lateTimer = 0;
  const done = new Promise(resolve => { settled = resolve; });

  // ── 창 ──
  const el = (tag, cls, text) => { const node = doc.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
  const dialog = el('dialog', 'fm-sheet');
  dialog.setAttribute('aria-labelledby', 'fm-title');
  dialog.lang = L();
  const bar = el('div', 'fm-bar'), back = el('button', 'fm-back'), titles = el('div', 'fm-titles');
  back.type = 'button';
  const arrow = el('span', 'fm-arrow');
  arrow.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  back.append(arrow, el('span', 'fm-back-text', T('back')));
  back.setAttribute('aria-label', T('backLabel'));
  const title = el('p', 'fm-title', T('title')), line = el('p', 'fm-line');
  title.id = 'fm-title';
  line.setAttribute('role', 'status');
  line.setAttribute('aria-live', 'polite');
  const lineText = el('span', 'fm-line-text'), retry = el('button', 'fm-retry', T('retryUpload'));
  retry.type = 'button';
  retry.hidden = true;
  line.append(lineText, retry);
  titles.append(title, line);
  bar.append(back, titles);
  const stageBox = el('div', 'fm-stage'), frame = el('iframe', 'fm-frame'), note = el('section', 'fm-note');
  frame.title = T('title');
  frame.setAttribute('allow', 'autoplay');
  frame.src = examUrl;
  note.setAttribute('role', 'status');
  stageBox.append(frame, note);
  dialog.append(bar, stageBox);
  doc.body.append(dialog);

  function showNote(key, actions = []) {
    note.replaceChildren();
    note.append(el('p', 'fm-note-text', T(key)));
    if (actions.length) {
      const row = el('div', 'fm-note-actions');
      for (const action of actions) {
        if (action.href) {
          const link = el('a', 'fm-action', T(action.key));
          link.href = action.href; link.target = '_blank'; link.rel = 'noopener';
          row.append(link);
        } else {
          const button = el('button', `fm-action${action.primary ? ' is-primary' : ''}`, T(action.key));
          button.type = 'button';
          button.addEventListener('click', action.run);
          row.append(button);
        }
      }
      note.append(row);
    }
    note.hidden = false;
    dialog.classList.add('is-note');
    note.querySelector('button,a')?.focus({ preventScroll: true });
    paint(); // 안내로 바뀌면 머리 줄의 저장 말도 지운다
  }
  function hideNote() { note.hidden = true; note.replaceChildren(); dialog.classList.remove('is-note'); }
  const webAction = { key: 'web', href: webUrl };

  // 저장 상태 한 줄: 푸는 중에는 이 기기 저장, 보이는 회에 올릴 결과가 생기면 계정 저장의 자리.
  // 서버가 아직 이 열쇠를 받지 않거나 올리는 중이면 기다림, 올리다 실패했으면 못 올렸다는 말과 다시 올리기.
  function paint() {
    if (closed) return;
    const shown = mode === 'view' ? viewRun : run, pending = shown ? sync.pendingFor(shown) : false;
    // 시험이 열리지 않은 때(인사, 시험지 기다림, 안내)에는 저장을 말하지 않는다.
    let key = stage === 'view' ? 'view' : stage === 'running' ? 'device' : null, canRetry = false;
    if (pending) {
      const phase = sync.status().phase;
      if (phase === 'unreadable') key = 'unreadable';
      else if (phase === 'waiting' || phase === 'held') { key = 'notUploaded'; canRetry = true; }
      else key = 'waiting';
    } else if (shown && sealed.has(shown)) key = 'synced';
    if (shown && unsaved.has(shown)) { key = 'saveFailed'; canRetry = false; }
    if (closing === 'late') key = 'closeLate';
    lineText.textContent = key ? T(key) : '';
    retry.hidden = !canRetry || closing === 'late';
  }
  retry.addEventListener('click', () => { void sync.upload().then(paint); paint(); });
  // 다리의 알림: 보이는 회가 계정에 확인되면 틀에 sealed를 보낸다(그 회의 기기 사본을 지우고 더는 적지 않게).
  const unlisten = sync.listen(event => {
    if (closed) return;
    if (event.type === 'sealed' && (event.run === run || event.run === viewRun)) {
      sealed.add(event.run);
      if (event.run === run) post('sealed', { run: event.run });
    }
    paint();
  });

  // ── 말 ──
  const post = (type, body = {}) => { if (!closed || type === 'stop' || type === 'save') quiet(() => frame.contentWindow?.postMessage(envelope(openNo, type, body), origin)); };
  const copyText = () => quiet(() => storage.getItem(runKey(head)));
  const copyNow = () => readRunCopy(copyText());
  const parseCopy = text => quiet(() => JSON.parse(text));
  const openRun = copy => !!copy && !copy.unsupported && copy.stage !== 'result';
  // 이어 풀 수 있는 회: 푸는 회이고 지금 시험지와 지문이 같다(지문이 다른 회는 「이어 풀기」를 그리지 않는다. 눌러도 이을 수 없으므로).
  const resumable = copy => openRun(copy) && copy.formHash === paper?.formHash;
  const prevRow = (account, except) => account?.rows.find(row => row.run !== except) ?? null;
  const takesNew = () => canNew() === true && sync.status().accepts === true;
  const openAreas = () => { try { return nextAreas(areas()); } catch { return [...AREAS]; } };
  // 결과 단계 사본의 결과가 아직 올릴 결과에도 계정에도 없으면 새 회가 사본을 덮기 전에 올릴 결과로 남긴다(틀이 done을 다시 보내기 전에 닫혀도 잃지 않게).
  // 남기지 못했으면(저장 공간이 없다) 거짓을 돌려준다. 그때 사본은 그 결과의 하나뿐인 자리라 새 회가 덮으면 안 된다.
  function keepCopyResult() {
    const text = copyText(), copy = readRunCopy(text);
    if (!copy || copy.unsupported || copy.stage !== 'result' || !copy.row || sync.pendingFor(copy.run)) return true;
    const state = parseCopy(text), account = sync.status().account;
    if (!isObject(state) || (account && confirmedIn(account, { row: copy.row, state }))) return true;
    if (!sync.save({ row: copy.row, state }, { finished: true })) return false;
    void sync.upload().then(paint);
    return true;
  }
  function start(how, { run: next = null, view = null, prev = null, replace = null } = {}) {
    if (closed) return;
    // 이 기기에 (보이는 회 말고) 푸는 회가 있는가: 결과 화면이 「다시 풀기」 자리에 「이어 풀기」를 둘지 정한다. 새 회는 옛 사본을 버리므로 거짓.
    const copy = copyNow();
    const hasRun = how === 'view' ? resumable(copy) : how === 'copy' ? resumable(copy) && copy.run !== next : false;
    mode = how;
    run = how === 'view' ? null : next;
    viewRun = how === 'view' ? view.row.run : null;
    stage = how === 'view' ? 'view' : 'running';
    post('start', { how, ...(how === 'view' ? { view } : { run: next }), ...(how === 'new' ? { replace } : {}), prev, canNew: takesNew(), hasRun, areas: openAreas() });
    hideNote();
    paint();
    quiet(() => frame.focus({ preventScroll: true }));
  }
  function startNew() {
    if (!keepCopyResult()) { stage = 'note'; mode = null; run = null; showNote('storageFailed', [webAction]); return; }
    // replace: 지금 기기 사본의 회. 틀은 사본이 그사이 다른 회로 바뀌었으면(다른 창이 새 회를 적었다) 지우지 않고 changed로 알린다.
    start('new', { run: newRun(now()), prev: sync.status().account?.rows[0] ?? null, replace: copyNow()?.run ?? null });
  }
  // 새 회도 지난 결과도 열 수 없을 때의 말: 계정 값을 읽을 수 없으면 앱을 새로, 못 불러왔으면 잠시 뒤, 읽었으면(받지 않는 서버, 8주 밖) 웹으로.
  const unread = () => { const { phase, account } = sync.status(); return phase === 'unreadable' ? 'unreadable' : phase === 'unsupported' || account ? 'notAccepted' : 'offline'; };
  // 계정 값에 이 기기의 올릴 결과를 합친 값(올리는 길과 같은 합치기). 결과 보기는 이 값의 last를 연다.
  // 그래야 계정에 아직 못 올린 다시 매긴 점수 위에서 이어 매기고, 다음 매기기가 올릴 결과를 통째로 바꿔 적어도 앞의 점수를 잃지 않는다.
  const withPending = account => listPending({ owner, storage }).reduce((value, item) => mergeRecords(value, recordOfResult(item.result)), account ?? readRecord(null).value);
  function view(account) {
    const all = withPending(account), last = all.last;
    if (!last) { stage = 'note'; showNote(account || sync.status().phase === 'unsupported' ? 'noResult' : unread()); return; }
    start('view', { view: last, prev: prevRow(all, last.row.run) });
  }
  // stale: 안내를 띄운 때의 사본 회. 고르는 사이 다른 창이 사본을 다른 회로 바꿨으면 지우지도 덮지도 않고 다시 정한다
  // (틀도 start new의 replace와 discard의 run으로 같은 것을 본다. 부모가 본 뒤 틀이 받기 전에 바뀌면 틀이 changed로 알린다).
  function mismatch(stale = copyNow()?.run ?? null) {
    stage = 'note'; mode = null; run = null;
    const moved = () => (copyNow()?.run ?? null) !== stale;
    const actions = takesNew()
      ? [{ key: 'startNew', primary: true, run: () => { if (moved()) void decide(false); else startNew(); } }]
      : [{ key: 'discard', primary: true, run: () => {
        if (moved()) { void decide(false); return; }
        post('discard', { run: stale });
        stage = 'note';
        const account = sync.status().account;
        if (withPending(account).last) view(account); else showNote('discarded');
      } }];
    showNote('mismatch', actions);
  }
  // 계정 값을 기다린다: 이번 정하기의 올리기가 끝나거나 accountMs가 지나면 간다. 그사이 시트가 닫혔으면 거짓.
  let loading = Promise.resolve();
  const settle = async () => { let timer = 0; await Promise.race([loading, new Promise(resolve => { timer = later(resolve, accountMs); })]); cancel(timer); return !closed; };
  async function decide(fromResult = from === 'result') {
    stage = 'deciding';
    // 시트를 열 때 올릴 결과를 올린다. 계정 값은 지난 회 줄, 결과 보기, 새 회를 열 수 있는지에만 쓰고,
    // 이 기기의 회를 잇는 일은 계정 값을 기다리지 않는다(월드 틀이 뜰 때 이미 읽은 값이 있으면 지난 회 줄로 쓴다).
    loading = sync.upload();
    const known = () => sync.status().account;
    if (fromResult) { if (await settle()) view(known()); return; }
    const text = copyText(), copy = readRunCopy(text);
    if (copy?.unsupported) { stage = 'note'; showNote('unsupported'); return; }
    if (openRun(copy)) {
      if (copy.formHash !== paper.formHash) { if (await settle()) mismatch(copy.run); return; }
      start('copy', { run: copy.run, prev: prevRow(known(), copy.run) });
      return;
    }
    if (copy?.stage === 'result') {
      // 결과 단계 사본은 계정에 들었는지 알아야 정한다(보통 월드 틀이 뜰 때 이미 읽었다). 끝내 못 읽으면 결과를 다시 보인다(틀이 done을 다시 보내 합친다).
      if (!known() && !(await settle())) return;
      const state = parseCopy(text), account = known();
      if (!(copy.row && account && isObject(state) && confirmedIn(account, { row: copy.row, state }))) {
        keepCopyResult();
        ended.add(copy.run);
        start('copy', { run: copy.run, prev: prevRow(account, copy.run) });
        return;
      }
      post('sealed', { run: copy.run });
    }
    if (!(await settle())) return;
    if (takesNew()) { startNew(); return; }
    if (withPending(known()).last) { view(known()); return; }
    stage = 'note';
    showNote(unread(), [webAction]);
  }
  // 「처음부터 다시」는 새 회로, 결과의 「다시 풀기」는 그사이 이 기기에 푸는 회가 생겼으면 그 회를 잇는다. 새 회는 8주 구간에서만.
  function restart(where) {
    if (stage !== 'running' && stage !== 'view') return;
    const copy = copyNow();
    if (where === 'result' && resumable(copy)) { start('copy', { run: copy.run, prev: prevRow(sync.status().account, copy.run) }); return; }
    if (takesNew()) startNew();
  }
  function resume() {
    const copy = copyNow();
    if (resumable(copy)) start('copy', { run: copy.run, prev: prevRow(sync.status().account, copy.run) });
  }
  function result(type, data) {
    const row = data.row, state = data.state;
    if (!isRow(row) || !isObject(state) || state.run !== row.run) return;
    if (mode === 'view' ? type !== 'scored' || row.run !== viewRun : row.run !== run) return;
    if (sealed.has(row.run) && type === 'done') return;
    const finished = type === 'done' && mode !== 'view';
    if (finished) ended.add(row.run);
    if (sync.save({ row, state }, { finished })) { unsaved.delete(row.run); void sync.upload().then(paint); } else unsaved.add(row.run);
    paint();
  }
  function onMessage(event) {
    if (closed || event.source !== frame.contentWindow || event.origin !== origin) return;
    const data = event.data;
    if (!isEnvelope(data, CHILD_TYPES)) return;
    if (forced) { if (data.type === 'saved' && data.open === openNo) finish(leaving ? 'account' : 'close', { saved: !leaving && data.ok === true && busy() }); return; }
    if (data.type === 'hello') {
      if (data.open !== 0 || stage !== 'hello') return;
      cancel(helloTimer);
      stage = 'paper';
      post('init', { head, lang: L() });
      readyTimer = later(paperFailed, readyMs);
      return;
    }
    if (data.open !== openNo) return;
    switch (data.type) {
      case 'ready':
        if (stage !== 'paper' || !isObject(data.paper)) return;
        cancel(readyTimer);
        paper = data.paper;
        void decide();
        return;
      case 'paperFailed': if (stage === 'paper') { cancel(readyTimer); paperFailed(); } return;
      case 'storageFailed': stage = 'note'; mode = null; run = null; showNote('storageFailed', [webAction]); return;
      case 'unsupported': stage = 'note'; mode = null; run = null; showNote('unsupported'); return;
      // 틀이 이어 풀려던 회를 잇지 못했다(사본이 깨졌다). 그 회는 계정 값을 기다리지 않고 열었으므로, 새 회를 열 수 있는지(받는 서버)를
      // 아직 모르면 안내만 먼저 띄우고 계정 값을 읽은 뒤에 고르게 한다(모르는 채로 「풀던 회 지우기」만 내지 않게).
      case 'mismatch': {
        const stale = isRun(data.run) ? data.run : undefined;
        if (sync.status().accepts !== null) { mismatch(stale); return; }
        stage = 'deciding'; mode = null; run = null;
        showNote('mismatch');
        void settle().then(open => { if (open && stage === 'deciding') mismatch(stale); });
        return;
      }
      // 틀이 새 회를 열거나 풀던 회를 지우려다 사본이 그사이 다른 회로 바뀐 것을 보았다(지우지 않았다): 지금 사본으로 다시 정한다.
      case 'changed': if (stage !== 'deciding') void decide(false); return;
      case 'done': case 'scored': result(data.type, data); return;
      case 'section': paint(); return;
      case 'next': if (AREAS.includes(data.section) && openAreas().includes(data.section)) finish('next', { area: data.section }); return;
      case 'restart': restart(data.from === 'result' ? 'result' : 'top'); return;
      case 'resume': resume(); return;
      case 'started': if (stage === 'running' && data.run === run && isRun(data.run)) quiet(() => send('world_keep4_full_mock_start')); return;
      // 저장했으면 떼고 알린다. 적지 못했으면 2초를 넘긴 때처럼 남지 않을 수 있다고 알리고 한 번 더 누를 때 닫는다.
      case 'saved':
        if (closing !== 'saving' && closing !== 'late') return;
        if (data.ok === true) { finish('close', { saved: true }); return; }
        late();
        return;
      default:
    }
  }
  function paperFailed() {
    if (closed) return;
    stage = 'paper';
    showNote('paperFailed', [{ key: 'retryPaper', primary: true, run: () => { hideNote(); showNote('loading'); post('retryPaper'); cancel(readyTimer); readyTimer = later(paperFailed, readyMs); } }, webAction]);
  }

  // ── 닫기 ──
  // start 전(인사 · 시험지 기다림 · 안내), 결과 보기, 결과에 들어선 회, 결과가 확인된 회는 save 없이 닫는다(stop에서 틀이 적는다). 그 밖에는 save를 보내 saved를 기다린다(2초).
  const busy = () => stage === 'running' && mode !== 'view' && !!run && !sealed.has(run) && !ended.has(run);
  function requestClose() {
    if (closed || forced) return;
    if (!busy()) { finish('close'); return; }
    if (closing === 'late') { finish('close'); return; }
    if (closing === 'saving') return;
    closing = 'saving';
    post('save');
    saveTimer = later(() => { if (closing === 'saving') late(); }, saveMs);
  }
  // 저장이 2초를 넘겼거나 틀이 적지 못했다: 남지 않을 수 있다고 알리고 한 번 더 누를 때 닫는다. 이 말은 잠깐만(lateMs) 두고,
  // 그대로 이어 풀면 머리 줄을 되돌린다. 그 뒤의 닫기는 다시 저장부터 하고, 늦게 온 saved가 푸는 중인 시트를 닫지 않는다.
  function late() {
    cancel(saveTimer); cancel(lateTimer);
    closing = 'late';
    paint();
    lateTimer = later(() => { if (closing === 'late') { closing = null; paint(); } }, lateMs);
  }
  function teardown() {
    closed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    unlisten();
    win.removeEventListener('message', onMessage);
    dialog.removeEventListener('cancel', onCancel);
    dialog.removeEventListener('close', onForcedClose);
    if (dialog.open) quiet(() => dialog.close());
    dialog.remove();
  }
  function finish(reason, { area = null, saved = false } = {}) {
    if (closed) return;
    cancel(saveTimer);
    post('stop');
    teardown();
    if (saved) quiet(() => toast(T('closedSaved')));
    quiet(() => onClosed());
    if (reason === 'next' && area) quiet(() => onNext(area));
    settled(reason);
  }
  // 시험 중 실수로 닫히지 않게 Esc로는 닫지 않는다. 브라우저가 Esc를 거듭 받아 창을 억지로 닫으면 저장을 보내고 2초 뒤 뗀다.
  function onCancel(event) { event.preventDefault(); }
  function onForcedClose() {
    if (closed || forced) return;
    forced = true;
    post('save');
    later(() => finish('close'), saveMs);
  }
  back.addEventListener('click', requestClose);
  dialog.addEventListener('cancel', onCancel);
  dialog.addEventListener('close', onForcedClose);
  win.addEventListener('message', onMessage);
  // 계정이 바뀌거나 로그인이 끝났다: 옛 계정의 기기 사본만 마무리하게 하고 닫는다. 새 계정에는 아무것도 옮기지 않는다.
  // 창은 바로 감추되 틀은 save를 받아 적을 틈을 둔다(틀의 saved나 2초 뒤에 뗀다). 그사이 틀의 다른 말은 받지 않고, 새 계정에 저장 알림을 띄우지 않는다.
  function accountChanged() {
    if (closed || leaving) return;
    leaving = true;
    forced = true;
    quiet(() => { if (dialog.open) dialog.close(); });
    post('save');
    later(() => finish('account'), saveMs);
  }

  showNote('loading');
  quiet(() => dialog.showModal());
  // 8초 안에 인사가 없으면(옛 판 시험장이거나 틀이 막혔다) 틀을 떼고 웹 모의시험 줄을 낸다.
  helloTimer = later(() => { if (stage === 'hello') { stage = 'note'; frame.remove(); showNote('noFrame', [webAction]); } }, helloMs);
  paint();
  return Object.freeze({ close: requestClose, accountChanged, done, paint, get stage() { return stage; } });
}
