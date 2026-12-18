// 코치 3판(설계 §8 · 단계 4 계획 §3). 게임이 부르는 이름은 그대로 두고 속이 바뀐다 — 두뇌(src/select)가 고르고, 기록(src/record)이
// 남기고, Vellum(src/vellum)이 이유를 말한다. 메서드 이름은 아래 목록 하나이고 입구(loader/loader.js)의 METHODS와 같아야 한다(시험).
//   const coach = SynkAtlas.coach({ gameId, banks, host: { account, revision, guest, port, transport, health }, lang, label });
//   await coach.ready;   // 엔진 묶음 + 지도 조각 + 기록부 읽기
// 순간 맞춤 · 오늘 컨디션 · 표시 설정(live · today · presentation — 게임을 잇는 4-6b, flow.mjs): 오늘 · 표시 설정은 셸이 넘기는 읽개
// (host.prefs = { today, presentation }), 내용 기억은 저장소마다 이 기기에(flow-memory.mjs — host.prefs.seed는 옛 내용 기억 읽개,
// host.prefs.storage는 시험만).
import { openMap } from '../map/index.mjs';
import { lookbackWindows } from '../memory/lookback.mjs';
import { EDITION } from '../edition.mjs';
import { PARAMS } from '../params.mjs';
import { firstLedgerCells } from '../record/carry.mjs';
import { TAGGED_APPS } from '../record/app.mjs';
import { EVENT_TYPES, FEEDBACK_VALUES, isId } from '../record/events.mjs';
import { firstAnswersOf } from '../record/first.mjs';
import { unitLookback } from '../record/lookback.mjs';
import { storeName } from '../record/port.mjs';
import { noteGone, responseRows, storedRead } from '../record/responses.mjs';
import { elapsedDays, REASON_CODES } from '../reason/index.mjs';
import { planActivities } from '../select/plan.mjs';
import { dayKey } from '../select/session.mjs';
import { render } from '../vellum/index.mjs';
import { answerLogOf } from './answer-log.mjs';
import { createLive, presentationFrom, todayOf } from './flow.mjs';
import { createFlowMemory } from './flow-memory.mjs';
import { dropBooks, markBook, readBooks, resetAccountApp, takeMoved } from './books.mjs';
import { acquireHost, hostScope, releaseHost } from './host.mjs';
import { keepGuest, moveGuest, noteGuest, planMove } from './move.mjs';
import { resetAccount, resetApp, resetGuest, settleAccount } from './reset.mjs';
import { clearedCode, createSession, learnerOf } from './session.mjs';
import { isGameId } from './set-id.mjs';
import { storeExists } from './stores.mjs';

export { COACH_METHODS } from './methods.mjs';

const DAY_MS = 86_400_000;
const SET_KINDS = ['short', 'diagnostic', 'mock'];
// 판 길이 하나에 새것 셋 — startSet의 새것 한도(4-1 world-practice-next.mjs의 newPerItem · 키트 setPlay와 같은 규칙).
const NEW_PER_ITEM = 3;
const HELD_CODES = new Set([REASON_CODES.capped, REASON_CODES.stubborn]);
const fail = (code, message) =>
  Object.assign(new Error(`Atlas coach: ${message} (${EDITION})`), { code });

// 지도 — 시험 · 호스트가 연 지도(map), 받은 자료(mapData), 또는 판 폴더의 은행 조각(banks — 브라우저).
async function loadMap(options) {
  if (options.map) return options.map;
  if (options.mapData) return openMap(options.mapData);
  if (!Array.isArray(options.banks) || !options.banks.length)
    throw fail('MAP_FAILED', '받을 은행(banks)이나 지도(map)가 있어야 한다');
  const base = new URL('./map/', import.meta.url);
  const get = async name => {
    const response = await fetch(new URL(name, base));
    if (!response.ok) throw fail('MAP_FAILED', `${name}을 받지 못했다(${response.status})`);
    return response.json();
  };
  const [slices, units] = await Promise.all([
    Promise.all(options.banks.map(bank => get(`items/${bank}.json`))),
    get('units.json'),
  ]);
  // 조각이 그 조각의 낱말 이름(words)을 실으면 낱말 표 전체(words.json, 70KB)는 받지 않는다 — 실리지 않은 조각이 있을 때만(atlas-1b 11-11:
  // 쓰는 낱말이 1~400개인 조각만 싣고, 레이싱처럼 큰 조각은 싣지 않는다). openMap의 unit(id)이 조각의 낱말 줄을 읽는다.
  const words =
    options.words && slices.some(slice => !slice?.words) ? await get('words.json') : null;
  return openMap({ index: slices, units, words });
}

// host.document: 틀(게임) 안 코치 — 저장소 열쇠를 스스로 짓지 않고 위 창의 셸이 연 문서 호스트를 받는다(Fable 설계 P1-3).
// 받는 중인 받기(호스트 sync.pull의 약속) → coach.pull()이 돌려준 약속. 받는 중이면 같은 약속을 돌려준다(§21-22 — 설계 주인 조건 「받는 중이면 그
// 약속을 같이 쓴다」). 호스트가 받는 중이 아니면 받기마다 새 약속이라 엮인 줄이 남지 않는다.
const SHARED_PULLS = new WeakMap();

// 첫 받기를 기다리는 기본 한도(synced) — 계정 클라이언트의 요청 한도(12초)를 그대로 기다리지 않는다(B4 · G4).
export const SYNC_WAIT_MS = 4000;

// 손님 길(기기가 원천)로 여는 계정의 저장소 이름이 그 계정의 올리는 저장소 이름이면 거절 — 올리지 않는 기록이 올리는 저장소에 섞인다(E4).
function uploadsTo(host) {
  try {
    return host.key === storeName({ account: host.account, revision: host.revision });
  } catch {
    return false; // 판 번호가 없으면 올리는 저장소 이름도 없다
  }
}

function hostOptions(options) {
  const host = options.host ?? {};
  if (host.document === true) return { host, guest: null, key: null };
  const guest = host.guest === true || host.account == null;
  // 손님 길(기기가 원천)로 여는 계정(동의 꺼진 계정 등)은 저장소 이름을 스스로 짓지 않는다 — 지으면 그 기기의 손님 기록과 한 저장소
  // (synk-atlas:guest)에 섞인다(설계 §5-4 「저장 이름은 계정과 동의 판마다」, Fable 5.2 최종 F6). 그 길을 여는 제품이 key를 준다 —
  // storeName({ account, revision, local: true })로 짓는다(계획 §18-5-5 E1).
  if (host.guest === true && host.account != null && host.key == null)
    throw new TypeError('Atlas coach: 손님 길로 여는 계정은 저장소 이름(host.key)을 준다');
  if (host.guest === true && host.account != null && uploadsTo(host))
    throw new TypeError('Atlas coach: 손님 길로 여는 계정은 올리는 저장소 이름을 쓰지 않는다');
  // key는 저장소 이름(storeName)이다. 시험 · 호스트가 같은 문서에서 저장소를 가를 때만 직접 준다.
  const key =
    host.key ??
    (guest ? storeName({}) : storeName({ account: host.account, revision: host.revision }));
  return { host, guest, key };
}

// 순간 맞춤 내용 기억을 둘 곳 — 시험이 준 것, 없으면 이 창의 localStorage(창이 아니거나 브라우저가 막아 읽기만 해도 던지면 없음 — 기억 없이 돈다).
function flowStorage(prefs) {
  if (prefs?.storage) return prefs.storage;
  try {
    return globalThis.window?.localStorage ?? null;
  } catch {
    return null;
  }
}

// 차례의 자물쇠 · 일마다 한도 — 시험만 바꾼다(가짜 · null · 짧은 한도). 주지 않으면 브라우저의 navigator.locks와 표 그대로.
const testHost = (host = {}) => ({
  ...(host.locks !== undefined ? { locks: host.locks } : {}),
  ...(host.turnJobs ? { turnJobs: host.turnJobs } : {}),
});

// 묶음 만남(코치 exposures)의 한 문항 — 열쇠와 물러서기는 exposure() · metBefore와 같다. 화면용 계열은 지도 밖 문항이면 제품이 준
// itemKey로, 측정용 계열은 지도가 준 itemKey까지 물러선다(metBefore와 같은 물러서기).
function keysOf(brain, product) {
  const itemKey = brain?.itemKey ?? product.itemKey;
  const family = brain?.familyKey ?? product.familyKey;
  return { itemKey, familyKey: family ?? product.itemKey, metFamily: family ?? itemKey };
}
function exposureIn({ itemKey, familyKey, metFamily }, seen) {
  const { base, view, shownItems, shownFamilies, unknown } = seen;
  const listed = Boolean(base?.lines.item.has(itemKey));
  const fallback = unknown ? null : false;
  const met = view.met.has(metFamily) || listed ? true : fallback;
  const shown = shownItems.has(itemKey) || shownFamilies.has(familyKey);
  return { seen: view.met.has(familyKey) || listed || shown ? true : fallback, met };
}

// 판 종류 이름 목록(미리 서울 기록 약속 개정안 5-1) — 사건 번호 꼴(isId)이고 겹치지 않는 비지 않은 배열. 주지 않으면 null(지금 그대로의 코치).
function setVariantsOf(value) {
  if (value === undefined || value === null) return null;
  const ok =
    Array.isArray(value) &&
    value.length > 0 &&
    Array.from(value).every(isId) && // 빈 칸도 본다 — every는 빈 칸을 건너뛰었다(엔진 검수 GPT GA6)
    new Set(value).size === value.length;
  if (!ok)
    throw new TypeError(
      'Atlas coach: setVariants는 겹치지 않는 판 종류 이름(사건 번호 꼴)의 배열이다',
    );
  return Object.freeze([...value]);
}
// 0 이상의 정수 옵션 — 없으면 null. appTag 코치만 받는다(계정 잇기 설계 D5 · D6).
function wholeOption(options, name, appTag) {
  const value = options[name] ?? null;
  if (value !== null && !(appTag && Number.isSafeInteger(value) && value >= 0))
    throw new TypeError(`Atlas coach: ${name}은 appTag 코치에 주는 0 이상의 정수다`);
  return value;
}
// 개정의 옵션(개정안 5-1 · 5-2) — 판 종류, 체험 표시(표시를 켠 게임만, record/app.mjs), 비운 알림 함수, 그리고 계정 잇기(설계 5절)의 책 이름
// (book — 손님 코치), 이 앱 세대(appGen — 계정 코치가 판을 열기 전에 맞출 세대), 마지막 전체 비우기의 판(clearedRevision — 옮긴 책 넣기의
// 넣지 않을 책 가르기). 틀리면 만들 때 막는다.
function revisionOptions(options, gameId) {
  const variants = setVariantsOf(options.setVariants);
  if (options.appTag !== undefined && typeof options.appTag !== 'boolean')
    throw new TypeError('Atlas coach: appTag는 참거짓이다');
  const appTag = options.appTag === true;
  if (appTag && !TAGGED_APPS.includes(gameId))
    throw new TypeError(
      'Atlas coach: 체험 표시를 켜지 않은 게임이다(record/app.mjs의 TAGGED_APPS)',
    );
  const onAppCleared = options.onAppCleared ?? null;
  if (onAppCleared !== null && typeof onAppCleared !== 'function')
    throw new TypeError('Atlas coach: onAppCleared는 함수다');
  // 판 종류를 밝힌 코치는 판의 결정과 마침을 한 번만 쓰는 꼬리 계획(record/port.mjs append의 after · plan)에 기댄다 — 그것을 모르는 포트(제품이
  // 준 옛 꼴)로는 만들지 않는다(개정안 5-1). 포트를 주지 않으면 엔진의 포트(IndexedDB · 메모리)를 쓰고, 같은 저장소의 호스트가 이미 연 포트는
  // ready에서 본다.
  if (variants && options.host?.port && options.host.port.tailPlan !== true)
    throw new TypeError(
      'Atlas coach: 판 종류를 밝힌 코치는 판의 결정과 마침을 한 번만 쓰는 포트(tailPlan)로 만든다',
    );
  const book = options.book ?? null;
  if (book !== null && !(appTag && typeof book === 'string' && book !== ''))
    throw new TypeError('Atlas coach: book은 appTag 코치에 주는 빈 글자가 아닌 책 이름이다');
  return {
    variants,
    appTag,
    app: appTag ? gameId : null,
    onAppCleared,
    book,
    appGen: wholeOption(options, 'appGen', appTag),
    clearedRevision: wholeOption(options, 'clearedRevision', appTag),
  };
}
// 같은 저장소의 호스트가 이미 연 포트가 꼬리 계획을 모르면 판 종류를 밝힌 코치는 서지 않는다(위 revisionOptions와 같은 규칙) — 그 호스트를
// 놓고 틀림으로 거절한다.
function requireTailPlan(variants, opened, claim) {
  if (!variants || !opened.trail || opened.trail.record?.tailPlan === true) return;
  releaseHost(opened, claim);
  throw new TypeError(
    'Atlas coach: 판 종류를 밝힌 코치는 판의 결정과 마침을 한 번만 쓰는 포트(tailPlan)로 만든다',
  );
}
// 책 읽기의 결과를 얼려 내준다(코치 books()).
const frozenBooks = ({ current, marked }) =>
  Object.freeze({
    current: Object.freeze({ ...current }),
    marked: Object.freeze(marked.map(mark => Object.freeze({ ...mark }))),
  });
// 비운 자리 { gen, turn }의 꼴(개정안 5-1 completeSet의 point · 5-2 clearPoint) — 둘 다 0 이상의 정수.
const isPoint = point =>
  point !== null &&
  typeof point === 'object' &&
  Number.isSafeInteger(point.gen) &&
  point.gen >= 0 &&
  Number.isSafeInteger(point.turn) &&
  point.turn >= 0;
// 갚을 마침의 point — 부른 그때의 값을 떠 둔다. 기다리는 사이 같은 객체가 바뀌어도 그 값으로 막이를 걸지 않는다(엔진 검수 GPT GA4).
// 비운 자리 꼴이 아니면 null.
function pointAt(point) {
  if (point === null || typeof point !== 'object') return null;
  const at = { gen: point.gen, turn: point.turn };
  return isPoint(at) ? at : null;
}
// 이 개정을 아는 코치의 표(개정안 5-1). setVariants는 판 종류 옵션과 completeSet(), appReset은 reset({ scope: 'app', to }), 그 결과의 point,
// clearPoint(), 코치 옵션 onAppCleared 넷이다. appMove는 계정 잇기(설계 5절)의 코치 옵션 book · appGen · clearedRevision, setBook() ·
// books() · moveBook() · takeMoved() · dropBooks(), 계정 코치의 reset({ scope: 'app' })과 받는 문 'app-gen'이다.
const CAPABILITIES = Object.freeze({
  setVariants: true,
  appTag: true,
  appReset: true,
  appMove: true,
});
// 서버가 이미 비운 뒤 손님 저장소의 남은 걸음만 하는 reset의 settle 값(reset.mjs settleAccount).
const SETTLE_STEPS = Object.freeze(['cleared', 'legacy']);

export function createCoach(options = {}) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('Atlas: coach options must be an object');
  }
  const gameId = options.gameId ?? 'atlas';
  // 게임 이름은 판 번호(set-id.mjs)와 근거 셈이 읽는 꼴이다. 꼴이 틀리면 판은 저장되지만 근거가 되지 못하고, 그 이름으로 물으면 던진다.
  // 그래서 만들 때 막는다(Fable 끝 판 F1 · 설계 주인 11-17 저녁 승인). 지금 쓰는 게임 이름은 tests/atlas-game-ids.test.mjs가 CI에서 본다.
  if (!isGameId(gameId)) throw new TypeError('Atlas: coach gameId must be a game name');
  const { variants, appTag, app, onAppCleared, book, appGen, clearedRevision } = revisionOptions(
    options,
    gameId,
  );
  // 체험 표시(개정안 5-2) — appTag 코치가 쓰는 사건에만 게임 이름을 싣는다.
  const tagged = fields => (appTag ? { ...fields, app: gameId } : fields);
  const params = options.params ?? PARAMS;
  const dayOffset = options.dayOffset ?? -new Date().getTimezoneOffset();
  const scope = options.scope ?? globalThis; // 시험만 준다(틀 흉내)
  // watchers: watch가 건 듣는 함수의 되돌림들 — 코치를 닫으면 모두 부른다(§21-20 조건 1).
  const state = {
    map: null,
    host: null,
    claim: null,
    session: null,
    flow: null, // 순간 맞춤 내용 기억(flow-memory.mjs)
    disposed: false,
    watchers: new Set(),
  };
  const label = id => options.label?.(id) ?? state.map?.unit(id)?.label ?? null;
  // 틀이 여럿일 때 같은 날 같은 것에는 같은 말 — Vellum에 하루 열쇠를 넘긴다(Fable 설계 P2-5 ⑥).
  const say = (why, extra = {}) =>
    why
      ? render(why, {
          lang: extra.lang ?? options.lang ?? 'ko',
          level: extra.level ?? options.level ?? 'standard',
          speaker: extra.speaker ?? options.speaker ?? 'default',
          label,
          day: dayKey(state.host.now(), params, dayOffset),
        })
      : null;
  const mapItem = product => {
    try {
      return state.map.item(product);
    } catch {
      return null;
    }
  };
  // 준비하는 사이 코치를 닫았으면 연 호스트를 놓고 서지 않는다 — 닫을 때는 아직 state.host가 없어 놓지 못했다.
  const leaveIfDisposed = opened => {
    if (!state.disposed) return;
    releaseHost(opened, state.claim);
    throw fail('DISPOSED', '준비되기 전에 닫은 코치다');
  };

  const ready = (async () => {
    const map = await loadMap(options);
    const { host, guest, key } = hostOptions(options);
    // 저장소(IndexedDB) · 올리기 타이머 · 알림 통로는 호스트를 만드는 창(같은 출처의 가장 위 창의 엔진)이 연다 — host.mjs.
    // claim: 셸로 받았는지 호스트가 적는 표 — 놓을 때 같이 넘겨 문서 호스트 셈을 내린다(host.mjs shellTakes · release).
    state.claim = {};
    const opened = await acquireHost(
      {
        claim: state.claim,
        key,
        document: host.document === true,
        wait: host.wait,
        port: host.port ?? null,
        revision: host.revision ?? 0,
        guest,
        params,
        health: host.health ?? null,
        transport: host.transport ?? null,
        onAccount: host.onAccount ?? null,
        account: guest ? null : (host.account ?? null),
        legacy: host.legacy ?? null,
        ...(host.legacyWait > 0 ? { legacyWait: host.legacyWait } : {}),
        ...testHost(host),
        now: host.now,
        map,
      },
      scope,
    );
    leaveIfDisposed(opened);
    requireTailPlan(variants, opened, state.claim);
    // 계정 잇기(설계 5절) — 손님 코치는 책 이름을 기록부에 건네고, 계정 코치는 이 앱 차례를 만들 때 받은 세대까지 맞춘다. 맞추기 전에는 판을
    // 열지 않는다(D6 열 때의 차례 · 5-A3 — 맞추지 못하면 호스트를 놓고 서지 않는다).
    await settleBooks(opened);
    // 맞추는 사이(이 앱 비우기의 저장) 코치를 닫았으면 호스트를 놓고 서지 않는다 — 닫을 때는 아직 state.host가 없어 놓지 못했다(카본 화면 C1).
    leaveIfDisposed(opened);
    state.map = map;
    state.host = opened;
    state.session = createSession({
      host: opened,
      gameId,
      seed: options.seed ?? gameId,
      dayOffset,
      mapItem,
      variants,
      app,
      onAppCleared,
    });
    state.flow = createFlowMemory({
      storage: flowStorage(host.prefs),
      store: opened.key,
      // 기록부의 비움 세대 — 세대는 trail이 아니라 그 안의 record가 든다(trail에는 generation이 없어 늘 던졌고, 세대를 모르는 채로 한 열쇠에
      // 썼다 — 세대별 열쇠 · 비우기 표지가 한 번도 돌지 않았다. 11-20 순간 맞춤 재설계 때 coach 시험이 찾음).
      generation: () => opened.trail?.record.generation() ?? 0,
      seed: host.prefs?.seed ?? null,
    });
  })();
  // 아무도 기다리지 않는 코치의 거절이 처리되지 않은 거절로 새지 않게(기다리는 쪽은 그대로 거절을 받는다).
  ready.catch(() => {});

  // 손님 코치(입구가 준 계정이 없고 문서 호스트를 빌리지 않은 손님 기록부)인가 — 책 이름 · 표지는 이 코치의 몫이다.
  const guestOwn = host =>
    host.guest && options.host?.account == null && options.host?.document !== true;
  // 계정 코치(서버 길)인가 — 이 앱 세대 · 옮긴 책 넣기 · 계정 쪽 이 앱만 비우기의 몫이다.
  const accountOwn = host => appTag && !host.guest && options.host?.document !== true;
  // 계정 코치의 표지 쓰기(moveBook) 앞 대조 — 제 계정 · 판으로만 쓴다. 이 계정 저장소가 이미 더 새 이 앱 세대를 알면(제품이 세대를 받은 뒤
  // 다른 기기가 비운 결과가 먼저 닿았다) 이 세대로 쓴 표지는 넣기에서 넣지 않을 책으로 갈려 손님 기록을 잃으니 쓰지 않고 GEN_CHANGED로
  // 답한다 — 제품이 새 세대로 다시 요약해 묻는다(GPT 화면 GC2). 받은 뒤 이 대조 사이에 닿는 비우기는 설계 10절 한계 2-1이다. 써도 되면 null.
  async function accountMarkStale({ account, revision, gen }) {
    if (!accountOwn(state.host))
      throw new TypeError('Atlas coach: moveBook은 손님 코치나 계정 코치만 한다');
    if (account !== state.host.account || revision !== state.host.revision)
      throw new TypeError('Atlas coach: 계정 코치의 moveBook은 제 계정 · 판으로만 쓴다');
    await state.host.trail.refresh();
    return state.host.trail.record.appTurn(gameId) > gen
      ? { ok: false, code: 'GEN_CHANGED' }
      : null;
  }
  async function settleBooks(opened) {
    try {
      await alignBooks(opened);
    } catch (error) {
      releaseHost(opened, state.claim);
      throw error;
    }
  }
  async function alignBooks(opened) {
    if (!appTag || !opened.trail) return;
    const record = opened.trail.record;
    if (guestOwn(opened) && book !== null) record.setBook(gameId, book);
    if (!accountOwn(opened) || appGen === null || appGen <= record.appTurn(gameId)) return;
    await opened.turn('reset', () => record.clearApp({ app: gameId, to: appGen }));
    opened.landed();
  }

  // 옮긴 책 넣기(계정 잇기 설계 D5 옮기기 6) — 계정 코치가 서면 한 번, 그 뒤로는 넣은 사본이 서버의 답을 기다리는 동안 받기 알림마다 다시 돈다.
  // 한 번에 하나만 돈다. 돌고 있는 바퀴는 이 부름보다 먼저 손님 저장소를 읽었을 수 있어(그 뒤에 쓴 표지를 못 본다), 그때는 다음 한 바퀴를 걸어
  // 그 결과를 돌려준다 — 여러 번 불러도 걸어 두는 바퀴는 하나다(카본 화면 C2). 손님 저장소가 없으면 아무것도 하지 않는다.
  const moving = { running: null, queued: null, waiting: false };
  function moveBooks() {
    if (moving.running) {
      moving.queued ??= moving.running.then(() => {
        moving.queued = null;
        return state.disposed ? { ok: false, code: 'DISPOSED' } : moveBooks();
      });
      return moving.queued;
    }
    // 바퀴가 끝나기 전에는 기다리는 사본이 있다고 본다 — 도는 사이 온 받기 알림과 실패한 바퀴 뒤의 받기 알림도 다시 돌린다(카본 화면 C2).
    moving.waiting = true;
    moving.running = (async () => {
      if (state.disposed) return { ok: false, code: 'DISPOSED' };
      const aside = await openGuestAside({ create: false });
      if (!aside) {
        moving.waiting = false;
        return { ok: true, imported: 0, dropped: 0, waiting: 0 };
      }
      try {
        const done = await takeMoved(aside, state.host, { app: gameId, clearedRevision });
        moving.waiting = done.waiting > 0;
        return done;
      } finally {
        releaseHost(aside);
      }
    })()
      .catch(error => {
        state.host?.health?.note('save', {
          ok: false,
          code: typeof error?.code === 'string' ? error.code : 'MOVE_FAILED',
          dependent: true,
        });
        return { ok: false, code: typeof error?.code === 'string' ? error.code : 'MOVE_FAILED' };
      })
      .finally(() => {
        moving.running = null;
      });
    return moving.running;
  }
  ready.then(
    () => {
      if (state.disposed || !accountOwn(state.host) || !state.host.trail) return;
      const off = state.host.subscribe(event => {
        if (!state.watchers.has(off) || !moving.waiting) return;
        if (event?.kind === 'receive' || event?.kind === 'app-cleared') void moveBooks();
      });
      state.watchers.add(off);
      void moveBooks();
    },
    () => {},
  );

  // reset의 scope(개정안 5-2) — undefined면 저장소 전체(지금 그대로), 'app'이면 이 앱만(appTag 코치만). 그 밖은 틀림이다.
  // to(새 차례)는 scope: 'app'과 함께 1 이상의 정수로만 준다.
  const appScope = (scope, to) => {
    const badTo = to !== undefined && !(Number.isSafeInteger(to) && to >= 1);
    if (scope === undefined && to === undefined) return false;
    if (scope !== 'app' && scope !== undefined)
      throw new TypeError("Atlas coach: reset의 scope는 'app'만 받는다");
    if (scope === undefined || badTo)
      throw new TypeError("Atlas coach: reset의 to는 scope: 'app'과 함께 1 이상의 정수로 준다");
    if (!appTag) throw new TypeError('Atlas coach: 이 앱만 비우기는 appTag 코치만 한다');
    return true;
  };
  // 이 앱만 비우기(개정안 5-2) — 손님 기록부와 계정 코치(계정 잇기 설계 D7 — 서버 비우기 · 기기 비우기 · 손님 저장소의 낮은 세대 사본
  // 지우기, books.mjs resetAccountApp)가 한다. 기기 길 계정은 하지 않는다. 비우는 동안 이 코치에는 자기 비우기의 onAppCleared를 부르지 않는다
  // (약속이 풀리기 전에 와서 제품이 다시 세우기를 두 번 돌린다). 판은 그대로 버린다.
  async function resetThisApp(to) {
    const host = state.host;
    const own = host.guest && options.host?.account == null;
    if (!own && !accountOwn(host)) return { ok: false, code: 'APP_RESET_UNAVAILABLE' };
    const release = state.session.mute();
    try {
      if (own) return await resetApp(host, gameId, to ?? null);
      const transport = options.host?.transport;
      return await resetAccountApp(host, {
        app: gameId,
        to: to ?? null,
        clearApp:
          typeof transport?.trailClearApp === 'function'
            ? args => transport.trailClearApp(args)
            : null,
        open: () => openGuestAside({ create: false }),
      });
    } finally {
      release();
    }
  }
  // 비우지 않는 코치(reset)의 답 — 그 밖은 null. 아무것도 쓰기 전에 거절한다.
  function resetRefused(host, thisApp) {
    // 셸이 연 문서 호스트를 빌린 코치(틀의 게임 — host.document)는 비우지 않는다. 그 호스트의 계정 · 판을 몰라 손님으로 보고 기기 길 계정의
    // 저장소를 비울 수 있었다(4-5 코드 검수 GPT). 비우기는 호스트를 소유한 셸 코치(입구)가 한다.
    if (options.host?.document === true)
      return { ok: false, path: 'document', step: 'owner', code: 'NOT_OWNER', known: true };
    // 체험 표시 게임의 계정 코치는 계정 전체 연습 기록을 비우지 않는다(계정 잇기 설계 F4 · D2) — 이 앱만 비우기(scope: 'app')만 한다.
    if (!thisApp && accountOwn(host))
      return { ok: false, path: 'upload', step: 'clear', code: 'NO_CLEAR', known: true };
    return null;
  }
  // 판 종류를 밝힌 코치의 판 닫기(개정안 5-1) — 종류는 열 때의 variant라 kind를 주면 틀림이다. 문항이 없던 판은 아무것도 쓰지 않아
  // 번호 둘과 folded가 null이다. folded는 그 판의 쓰기가 다 저장된 뒤 손님 요약을 다시 접고 마침 저장의 결과로 풀린다.
  function finishVariant(session, { kind, record }) {
    if (kind !== undefined)
      throw new TypeError('Atlas coach: 판 종류를 밝힌 코치는 닫을 때 kind를 주지 않는다');
    const done = session.finishVariant(record !== false);
    const ids = { decisionId: done.decisionId, completionId: done.completionId, setId: done.setId };
    // 문항이 없던 판은 마침 없이 닫아도 folded가 null이다(엔진 검수 GPT GA7).
    if (done.empty || (record !== false && !done.saved)) return { ...ids, folded: null };
    const folded = state.host
      .settled()
      .then(() => state.host.trail.refold())
      .then(() => done.saved);
    folded.catch(() => {});
    return { ...ids, folded };
  }

  const live = () => {
    if (state.disposed) throw fail('DISPOSED', '이미 닫은 코치다');
    if (!state.session) throw fail('NOT_READY', 'await coach.ready 뒤에 부른다');
    return state.session;
  };

  // 측정용 「앞서 만났나」 — 만남(답 · 답 보기 · 도움)의 표와 요약의 문항 줄만 본다. 띄우기만 하고 답도 도움도 없이 닫은 제시는 만남이
  // 아니다(설계 §5-2) — 그것까지 세는 exposure()는 화면용이다(Fable 설계 P1-2). 모르면 null(계정 기기가 요약을 아직 못 받았을 때).
  function metBefore(item) {
    const brain = mapItem(item ?? {});
    const itemKey = brain?.itemKey ?? item?.itemKey;
    const familyKey = brain?.familyKey ?? item?.familyKey ?? itemKey;
    const base = state.host.trail.summary();
    const view = state.host.view();
    if (view.met.has(familyKey) || base?.lines.item.has(itemKey)) return true;
    // 보기가 아무것도 얹지 못하는 동안(판 묶음이 다른 요약 · 누른 사건)에는 요약 뒤의 만남이 표에 없다 — 「만난 적 없음」으로
    // 단정하지 않고 모름(null)이다. 단정하면 이미 푼 문항이 처음 보는 후보로 들고 측정용 「처음」이 잘못 적혔다(카본 끝 판 B1).
    if (view.waitAll === true) return null;
    return state.host.guest || base != null ? false : null;
  }

  // 답의 측정용 근거(계획 §16 ② — Fable 5.2 D1 · D2 · D6). 「누가 처음 만났나」는 시각이 아니라 접기의 차례(시각 → 사건 번호)로 가른다.
  //   먼저 꼬리를 한 번 읽는다 — 먼저 저장된 다른 탭의 답(같은 밀리초여도)이 들어와 그 차례에 선다.
  //   그 계열의 만난 표 시각에 선 만남 가운데 맨 앞 하나(어댑터가 짓는 만남 — 도움 · 장부 만남 · 옛 꼴 사건까지 접기와 같은 차례):
  //   exposure는 그 만남의 제시가 이 제시인가, independent는 그 만남이 이 답인가(혼자 낸 판정된 답 — 같은 제시의 둘째 답 · 도움 뒤 답은
  //   아니다). 손님 접기 · 서버 접기의 lead와 같은 규칙이다. 보기가 아무것도 얹지 못하거나 만난 표에 그 계열이 없으면 「모름」(unknown) —
  //   지어내지 않는다(설계 §5-2). 둘 다 기록부에 든 뒤에는 기기와 서버가 같은 차례이고, 아직 읽지 못한 다른 탭 · 다른 기기의 만남 ·
  //   서버가 시각을 누른 사건은 기기가 가를 수 없어 기기 판정이 임시다(설계 §5-2).
  async function measured(out) {
    const presented = out.group.source.event;
    const fold = out.fold;
    const assisted = fold.answer.assisted;
    try {
      await state.host.trail.refresh();
    } catch {
      // 꼬리를 못 읽어도 든 사건으로 가른다.
    }
    // 소리 전달 — 기록부에 든 사건으로 접기와 같은 함수가 정한다(단계 4 계획 §25-3 불변식 나). 판의 표지는 판이 바뀌면 낡는다.
    const delivered = state.host.trail.deliveredAt(presented.id, out.event.id);
    const view = state.host.view();
    const family = fold.item.familyKey;
    if (view.waitAll === true || !view.met.has(family))
      return { stored: true, independent: false, assisted, exposure: 'unknown', delivered };
    const lead = state.host.trail.leadAt(family, view.met.get(family));
    const exposure = lead && !lead.carried && lead.source === presented.id ? 'new' : 'repeat';
    const independent = exposure === 'new' && lead.id === fold.id && lead.solo;
    return { stored: true, independent, assisted, exposure, delivered };
  }

  // none의 이유 — 엔진이 그 까닭을 아는 것(하루 복습 상한 · 끈질긴 단위의 판 몫, choose markTop)만 싣는다. 제품이 판 끝 줄을 그 사실대로
  // 쓰게(Fable 5.2 최종 F2 — 하루 상한에 걸려 하나도 못 낸 판). 그 밖의 none은 이유가 없다.
  const heldWhy = (top, opts) =>
    HELD_CODES.has(top?.why?.code) ? { ...top.why, line: say(top.why, opts) } : null;

  // 손님 저장소를 옆으로 연다(셸 표시 · 문서 호스트 없이 — 틀이 손님 저장소를 받지 않게, §18-5-3 R7). 옛 기록 읽개(legacy)를 주면 연 뒤 옛 기록
  // 옮기기를 한 번 돌린다. create: false면 손님 저장소가 없을 때 null(만들지 않는다). port는 시험만. 계정 코치의 손님 → 계정 옮기기와 계정
  // 비우기의 넷째 걸음(reset)이 쓴다.
  async function openGuestAside({ legacy = null, create = true, port = null } = {}) {
    const key = storeName({});
    if (!create && !port && !(await storeExists(key))) return null;
    return acquireHost(
      {
        key,
        aside: true,
        guest: true,
        params,
        // 계정 코치의 계기 — 옆으로 연 손님 저장소의 실패(다녀감 표지 · 옛 기록 옮기기 · 저장)도 셸의 계기에 남게(카본 끝 판 둘째 D).
        health: state.host.health ?? null,
        legacy,
        map: state.map,
        now: options.host?.now,
        ...(port ? { port } : {}),
        ...testHost(options.host),
      },
      scope,
    );
  }

  // 고른 줄 → recommend의 결과. none이면 낼 문항이 없다(제품은 판을 끝낸다), idle이면 할 것이 없다(채우기 문항이 selected).
  function picked(top, products, facts, opts) {
    if (!top || top.none)
      return {
        status: 'none',
        selected: null,
        why: heldWhy(top, opts),
        none: true,
        idle: false,
        facts,
      };
    return {
      status: top.idle ? 'idle' : 'ready',
      selected: products.get(top.item.itemKey),
      why: { ...top.why, line: say(top.why, opts) },
      tier: top.tier,
      target: top.target ?? null,
      targetLabel: top.target ? label(top.target) : null,
      stubborn: Boolean(top.stubborn),
      breather: Boolean(top.breather),
      expected: top.expected,
      // 「모르겠어요」 표지는 지도 문항의 칸이다 — 제품 문항 객체가 아니라 이 값으로 보기를 둔다(아르곤 끝 판).
      unknownOption: top.item.unknownOption === true,
      idle: Boolean(top.idle),
      none: false,
      facts,
    };
  }

  // 답 하나 — 코치 answer와 순간 맞춤 겉(live)이 함께 쓴다. 겉은 그 답의 접기 값(도움 여부)도 받는다(§23-4 — 저장 뒤 약속이 아니다).
  function answered(pid, result) {
    const out = live().answer(pid, result);
    const evidence = out.stored.then(ok =>
      ok
        ? measured(out)
        : { stored: false, independent: false, assisted: null, exposure: null, delivered: false },
    );
    return {
      recorded: {
        eventId: out.event.id,
        verdict: out.verdict,
        correct: out.verdict === 'correct',
        grade: out.grade,
        // 제시 사건의 형식(단계 4 계획 §25-3 불변식 나). 소리 전달(delivered)은 저장 뒤 evidence에 싣는다 — 셸은 판의 한 수를 게임이 넘긴
        // 값이 아니라 저장 뒤 코치가 정한 판정 · 형식 · 전달로 센다.
        modality: out.modality,
        stored: out.stored,
        evidence,
      },
      assisted: out.fold?.answer?.assisted === true,
    };
  }

  // 순간 맞춤 겉을 만드는 함수 — 코치가 준비된 뒤 한 번 짓는다.
  let liveOf = null;
  const flowLive = () => {
    live();
    liveOf ??= createLive({
      coach: {
        recommend: (candidates, opts) => coach.recommend(candidates, opts),
        present: (item, context) => coach.present(item, context),
        answer: answered,
        metBefore,
      },
      memory: state.flow,
      prefs: options.host?.prefs ?? null,
      clock: () => new Date(state.host.now()).toISOString(),
    });
    return liveOf;
  };

  const coach = {
    edition: EDITION,
    ready,

    recommend(candidates, opts = {}) {
      const session = live();
      const health = state.host.health;
      try {
        const { rows, products, facts } = session.choose(candidates ?? [], opts);
        const result = picked(rows[0] ?? null, products, facts, opts);
        health?.note('recommend', result.none ? { ok: true, empty: true } : { ok: true });
        return result;
      } catch (error) {
        health?.note('recommend', { ok: false, code: 'RECOMMEND_FAILED' });
        throw error;
      }
    },

    present(item, context = {}) {
      const session = live();
      if (context.firstExposure !== undefined && context.firstExposure !== false)
        throw new TypeError(
          'Atlas coach: 제품은 「처음이 아니다」(firstExposure: false)만 말할 수 있다',
        );
      return session.present(item, { firstExposure: context.firstExposure, seen: metBefore(item) });
    },

    help(pid, kind) {
      return live().help(pid, kind).event;
    },

    delivery(pid, { audio } = {}) {
      return live().delivery(pid, { audio }).event;
    },

    answer(pid, result) {
      return answered(pid, result).recorded;
    },

    exclude(eventId) {
      return live().exclude(eventId).event;
    },

    // 판 응답(feedback.given)을 뺀다(단계 4 계획 §22-5 · 카본 A1 · Fable F6). 「내가 남긴 응답」 목록에서 온 번호만 받는다. 겨눈 사건이
    // 기기에 있으면 판 응답인지 보고 아니면 던진다 — 이 문으로 접기 재료를 빼면 계정 보기가 서버를 기다리지 않은 채 그 근거가 남는다.
    // 기기에 없으면(이틀 지나 치웠거나 다른 기기의 응답) 판 응답 목록에서 온 것을 믿고 「닿는 줄 없음」으로 적는다. 사건을 돌려준다.
    // 기기에 있는지는 저장 중인 내 사건까지 본다 — 든 사건만 보면 막 만든 제시 · 답 · 판 마침이 저장 중일 때 거르지 못했다(4-5 끝 판 카본 D3).
    excludeResponse(eventId) {
      const session = live();
      const held = state.host.ownEvents().find(event => event.id === eventId);
      if (held && held.type !== EVENT_TYPES.feedback)
        throw new TypeError('Atlas: excludeResponse takes a set response (feedback.given)');
      const host = state.host;
      const made = session.excludeResponse(eventId);
      // 빼기가 저장되면 그 겨눈 번호를 호스트가 사는 동안 든다 — 사이에 목록을 한 번도 읽지 않고 이틀 뒤 치워도 서버 앞 값에서 되살아나지
      // 않게(4-5 코드 다시 검수 GPT GA9). 저장되지 않은 빼기는 들지 않는다(GA1).
      made.stored.then(ok => {
        if (ok) host.responsesGone.add(eventId);
      });
      return made.event;
    },

    // 판 응답 목록(단계 4 계획 §22-5 — 「내가 남긴 응답」 · 짧은 연습 길이). 셈은 record/responses.mjs(옛 엔진과 같은 뜻 — 판마다 가장 새 응답
    // 하나, 뺀 것 제외, 30일 안, 새것부터)이고, 저장 중인 내 응답 · 빼기도 바로 든다. 손님과 동의를 끈 계정은 저장소의 사건으로 센다. 올리는
    // 계정은 마지막으로 읽은 서버 값 위에 서버가 보지 못한 내 응답(답의 seen에 없는 것)과 기기의 빼기를 얹는다(Fable 5.2 설계 검토 F1). 줄
    // 상한에서 멈춘 답이 닿지 못한 내 응답(받은 표지의 순번이 seenFrom 아래)은 앞 값대로 두고, 앞 값이 없으면 얹지 않는다(설계 주인 11-18).
    // server(나르개 responses()의 답 — 입구가 읽는다)를 주면 그 값을 호스트에 둔다 — 같은 저장소의 코치들이 호스트가 사는 동안만 나누고 기기에
    // 저장하지 않는다(Fable새6). 판이 다른 답 · 꼴이 아닌 답 · 둔 값보다 서버 시각이 앞선 옛 답(F2)은 버린다.
    // 돌려주는 것: { complete, rows: [{ id, at, kind, value, completionId }] } — complete는 손님 · 동의를 끈 계정이면 참이고, 올리는 계정은 끝까지
    // 읽은 서버 값이 있을 때만 참이다.
    responses({ server = null } = {}) {
      live();
      const host = state.host;
      if (!host.guest && server != null) {
        host.responsesRead = storedRead(host.responsesRead, server, host.revision);
      }
      const read = host.guest ? null : host.responsesRead;
      const events = host.ownEvents();
      // 겨눈 번호는 저장된 빼기(기록부가 든 사건 — 다른 탭의 빼기 포함)에서만 든다. 저장 중인 빼기는 목록에서 바로 빠지지만, 저장이 거절되면
      // 다시 보여야 한다(4-5 코드 다시 검수 GPT GA1).
      noteGone(host.responsesGone, host.trail.heldEvents());
      const rows = responseRows({
        events,
        server: read?.rows ?? null,
        known: read?.known ?? null,
        seenFrom: read?.seenFrom ?? null,
        held: read?.held ?? null,
        heldRows: read?.heldRows ?? null,
        acked: id => host.trail.acked(id),
        gone: host.responsesGone,
        now: host.now(),
      });
      return Object.freeze({
        complete: host.guest || read?.complete === true,
        rows: Object.freeze(rows),
      });
    },

    recheck() {
      return { status: 'unavailable', reason: 'retired', learningEffectClaim: false };
    },

    summary() {
      live();
      const view = state.host.view();
      const base = state.host.trail.summary();
      const cells = [...(base?.lines.cell ?? new Map()).values()];
      const memory = state.host.memory;
      const now = state.host.now();
      return {
        skills: [...view.ability].map(([id, line]) => ({
          id,
          theta: line.theta,
          n: line.n,
          streak: line.streak,
          level: line.level ?? null,
          peak: line.peak ?? null,
          cells: cells
            .filter(cell => cell.skillId === id)
            .map(({ difficulty, independent, correct, helped, lastAt }) => ({
              difficulty,
              independent,
              correct,
              helped,
              lastAt,
            })),
        })),
        units: [...view.memory]
          .filter(([, unit]) => memory.has(unit))
          .map(([unit, line]) => ({
            unit,
            // 이름(단계 4 계획 §22-2 — 코치가 아는 이름: 지도 units.json과 코치 옵션 label이 넘긴 이름 사전). 없으면 null(「나」 목록과 수에서 뺀다 — N3).
            kind: state.map.unit(unit)?.kind ?? null,
            label: label(unit),
            sittings: line.sittings,
            lapses: line.lapses,
            stubborn: line.stubborn === true,
            // 마지막 자리의 결과(§22-3 · §19-1 ⑤): again · hard · weak · good · known. 「아직 혼자 못 맞힘」은 again이나 hard다.
            last: line.open.grade,
            // 흔들림 · 또렷함 · 익히는 중 · 직접 말함(§22-2 — 기억 모듈 standing).
            state: memory.standing(line, now),
            due: memory.isDue(line, now),
            recall: memory.retrievability(line, now),
            lastAt: line.lastAt,
            // 다음에 돌아올 때 — 떠올릴 확률이 목표 아래로 내려오는 때(같은 자리 6시간보다 이르지 않고 최대 간격보다 늦지 않다).
            // 생활 화면 · 알림이 「다음 복습은 ○일쯤」을 이 값으로 낸다(단계 4 §19-1 ⑤ F).
            dueAt: line.lastAt + memory.intervalDays(line) * DAY_MS,
            // 1 · 7 · 30일 확인(12-05 — memory/index.mjs CHECK_DAYS): { passed(넘긴 확인 수), learned(셋 다 넘김 — 익힘), learnedAt,
            // nextDays(다음 확인의 날 1 · 7 · 30), nextAt(그 확인을 할 수 있는 때) }. 아직 혼자 맞힌 적이 없거나 놓친 뒤면 null.
            check: memory.checkView(line),
          })),
        // 옮겨 오기 전 기록(정본 §5-6 · 단계 4 계획 §21-3 A4) — 한 기기에서 처음 옮긴 장부의 칸 요약을 능력마다 따로 낸다. skills의 측정
        // 요약에는 더하지 않는다. 사건을 치우지 않는 기록부(손님 판 — 손님과 동의를 끈 계정)에서만 낸다. 계정 기기는 이틀 뒤 사건을 치우고
        // 서버가 주는 요약에는 이 칸이 없어, 이틀만 보이다 사라지는 칸이 된다(§21-10 덧붙인 물음 3 — 서버 길 계정은 4-4c). 없으면 null.
        // 서버 길 계정은 서버 요약이 실어 준 그 칸이다(단계 4 계획 §21-22 — 서버가 접을 때 머리에 적는다).
        carried: state.host.guest
          ? firstLedgerCells(state.host.trail.heldEvents())
          : state.host.trail.receivedCarried(),
        storage: {
          available: true,
          guest: state.host.guest,
          // 기록부의 비움 세대(단계 4 계획 §25-3 불변식 가) — 기기 쪽 곁 기록(판 기록 · 내용 기억)의 열쇠를 이것으로 짓는다. 세대는 trail이 아니라
          // 그 안의 record가 든다(4c 634502a85).
          generation: state.host.trail.record.generation(),
          // 이 기기에 그 계정 · 그 동의 판의 요약이 있다(빈 요약 포함 — 계획 §6 셋째 조건). 손님은 기기가 원천이라 늘 참.
          base: state.host.guest || base != null,
          pending: state.host.pendingCount(),
          unsent: state.host.trail.unsent().length,
          // 바탕 요약에 아직 접히지 않은 내 답 · 도움의 수(§21-3 M1) — 저장 중인 것과, 저장됐지만 요약이 아직 접지 않은 것(계정은 서버가
          // 받았어도 접은 요약이 오기 전까지). 0보다 크면 위 칸(skills[].cells)이 아직 모르는 답이 있다. pending · unsent로는 알 수 없다.
          unfolded: state.host.unfolded(),
          // 서버 접기가 단위 줄을 바꾸는 내 사건(답 · 도움 · 본인 말 · 제외) 가운데 아직 접혀 돌아오지 않은 수 — 0보다 크면 30일째 문장의
          // 수와 조건이 아직 그 사건을 모른다. 학습일 답(셸)이 묻기 전 · 적기 전 · 그리기 전에 본다(설계 주인 11-17 — 4-4c 끝 판 Fable F4).
          // 세는 법이 unfolded와 같아 늘 unfolded 이상이다.
          unfoldedRows: state.host.unfoldedRows(),
          // 올리기 · 받기 상태. pulled — 이 문서에서 받기가 된 적 있음(첫 받기가 실패로 적혀 synced()가 그 실패를 돌려줘도 뒤의 받기가 되면 참,
          // 4-4a Fable 끝 판 F1).
          sync: state.host.syncStatus(),
          // 보기가 아무것도 얹지 못하는 동안(판 묶음이 다른 요약 · 서버가 누른 사건) — 위 단위 · 능력 줄이 아직 내 답을 다 담지 않았다.
          // 제품의 「돌아온 복습」은 그동안 「확인 중」이다(단계 4 §19-1 ⑤ M7).
          waiting: view.waitAll === true,
        },
      };
    },

    // 손님 → 계정 옮기기(계정 코치 — 단계 4 계획 §18-5-3). 손님 저장소를 옆으로(셸 표시 · 문서 호스트 없이 — 틀이 손님 저장소를 받지
    // 않게, R7) 열어 옛 기록 옮기기를 한 번 돌린 뒤 다룬다: plan(watermarks) — 옮길 계획(물음의 수), move({ watermarks, postLegacy }) —
    // 다섯 걸음, keep() — 「이 기기에만 두기」, note(mark) — 되는 만큼만 쓰는 표지(visited · logout), close(). watermarks: { others, all }
    // (제품의 기준 시각 — 남이 다녀간 때 · 자기 결정까지). create: false면 손님 저장소가 없을 때 null(만들지 않는다). port는 시험만.
    async guestRecords({ legacy = null, create = true, port = null } = {}) {
      live();
      if (state.host.guest) throw fail('GUEST', '손님 코치에는 옮길 계정이 없다');
      const aside = await openGuestAside({ legacy, create, port });
      if (!aside) return null;
      // 여는 사이(저장소 열기 · 옛 기록 옮기기) 코치를 닫았으면 옆으로 연 것도 놓는다(카본 끝 판 C).
      if (state.disposed) {
        releaseHost(aside);
        throw fail('DISPOSED', '손님 기록을 여는 사이 닫은 코치다');
      }
      const target = state.host;
      let closed = false;
      // 닫은 손잡이 · 닫은 코치에서는 옮기지 않는다 — 옛 판 · 닫힌 계정 호스트로 사건 · 표지가 가지 않게(카본 끝 판 C).
      const open = () => {
        if (closed) throw fail('CLOSED', '닫은 손님 기록이다');
        live();
      };
      return {
        plan: async (watermarks = {}) => {
          open();
          return planMove(aside, {
            account: target.account,
            revision: target.revision,
            watermarks,
          });
        },
        move: async (how = {}) => {
          open();
          return moveGuest(aside, target, how);
        },
        keep: async () => {
          open();
          return keepGuest(aside, { account: target.account });
        },
        note: async mark => {
          open();
          return noteGuest(aside, { mark, account: mark === 'logout' ? null : target.account });
        },
        close() {
          if (closed) return;
          closed = true;
          releaseHost(aside);
        },
      };
    },

    // 첫 받기(GET)의 결과를 한도 안에서 기다린다(계획 §18-5-5 G4) — 처음인 기기의 판 정하기가 쓴다. coach.ready는 받기를 기다리지
    // 않는다(요약이 있는 기기는 오프라인으로 바로 선다). { ok, base, kind?, code? } — ok: 받기가 됐다, base: 이 기기에 그 계정 · 그 동의
    // 판의 요약이 있다, kind: 못 받은 갈래(offline · switch · account · auth · other · timeout). 손님은 곧 { ok: true, guest: true, base: true }.
    async synced(wait = SYNC_WAIT_MS) {
      live();
      const result = await state.host.firstPull(wait);
      return { ...result, base: state.host.guest || state.host.trail.summary() != null };
    },

    // 화면용 「봤나」(seen) — 띄우기만 한 제시도 본 것이다(지금 판 exposure와 같은 뜻). 측정용 「앞서 만났나」(met)를 함께 낸다 —
    // 처음 보는 문항 고르기 · 같은 지문 세트 판정처럼 측정 자격을 가르는 제품 규칙은 met을 쓴다(아르곤 끝 판).
    exposure(item) {
      live();
      const product = item ?? {};
      const brain = mapItem(product);
      const itemKey = brain?.itemKey ?? product.itemKey;
      const familyKey = brain?.familyKey ?? product.familyKey ?? product.itemKey;
      const base = state.host.trail.summary();
      const shown = state.host.trail
        .heldEvents()
        .some(
          event =>
            event.type === EVENT_TYPES.presented &&
            (event.itemKey === itemKey || event.familyKey === familyKey),
        );
      const met = metBefore(product);
      const view = state.host.view();
      if (view.met.has(familyKey) || base?.lines.item.has(itemKey) || shown)
        return { seen: true, met };
      // 보기가 얹지 못하는 동안은 화면용 seen도 모른다(카본 끝 판 B1과 같은 까닭).
      if (view.waitAll === true) return { seen: null, met };
      return { seen: state.host.guest || base != null ? false : null, met };
    },

    // 묶음 만남(단계 4 계획 §21-3 — 설계 주인 11-15): 여러 문항의 exposure()를 한 번에 — 판을 여는 진단 · 시작점 고르기가 쓴다. 문항마다
    // 부르면 그때마다 든 사건 전체를 줄 세우고 보기를 두 번 지어, 사건 만 건의 손님에서 527문항에 15초쯤 걸렸다(§21-0). 결과는 문항마다
    // exposure()를 부른 것과 같다 — exposure()가 기준이고 대조 시험이 깊은 같음으로 맞댄다(test/coach/exposures.test.mjs). 요약 · 보기 ·
    // 든 사건은 부를 때마다 한 번 읽고 그 위에서 문항마다 가린다. 부르는 사이에 들고 있는 것은 없다 — 새 사건이 든 뒤 낡은 답을 내지 않게.
    exposures(items) {
      live();
      if (!Array.isArray(items)) throw new TypeError('Atlas coach: exposures는 문항 배열을 받는다');
      const base = state.host.trail.summary();
      const view = state.host.view(); // 부를 때마다 새로 짓는다 — 들고 있지 않는다
      const shownItems = new Set();
      const shownFamilies = new Set();
      for (const event of state.host.trail.heldEvents()) {
        if (event.type !== EVENT_TYPES.presented) continue;
        shownItems.add(event.itemKey);
        shownFamilies.add(event.familyKey);
      }
      const waiting = view.waitAll === true;
      // 앞선 만남이 없다고 단정할 수 있을 때만 false — 보기가 얹지 못하거나 계정 요약이 없으면 모름(null).
      const unknown = waiting || !(state.host.guest || base != null);
      const seen = { base, view, shownItems, shownFamilies, unknown };
      return items.map(item => {
        const product = item ?? {};
        return exposureIn(keysOf(mapItem(product), product), seen);
      });
    },

    // 30일째 문장의 수(단계 4 계획 §21-7 — 설계 주인 승인 21-10의 9 · 13). 사건을 치우지 않는 기록부(손님과 동의를 끈 계정)에서만 센다.
    // 서버 길 계정은 null이다 — 기기에 이틀 치만 있어 처음부터 세지 못하므로, 제품이 서버의 돌아보기 읽기로 묻는다. 내는 것은
    // { windows, month }이고, month는 네 조건을 넘은 단위마다 { unit, misses, reviews, last, evidence }(단위 이름 차례)다. 이름이 서는
    // 단위 거르기와 하나 고르기는 제품이 서버 읽기와 같은 함수로 한다 — 코치가 하나를 골라 내면 그 단위의 이름이 서지 않을 때 조건을
    // 채운 다른 단위가 있어도 문장이 사라진다(카본 설계 검토 A11). 기록부의 든 사건 전부(저장이 끝난 사건 — 아직 요약에 접히지 않은 내 답
    // 포함)를 읽는다(카본 설계 검토 A3). 저장 중인 답은 저장이 끝나면 든다.
    lookback({ now } = {}) {
      live();
      if (!state.host.guest) return null;
      const hostParams = state.host.params ?? params;
      const at = Number.isFinite(now) ? now : state.host.now();
      const windows = lookbackWindows(at, {
        dayStartHour: hostParams.dayStartHour,
        offset: dayOffset,
      });
      const month = [];
      for (const [unit, rows] of state.host.trail.unitRows()) {
        const entry = unitLookback(unit, rows, windows, hostParams); // 서버 읽기와 같은 세기(§21-22)
        if (entry) month.push(entry);
      }
      month.sort((a, b) => (a.unit < b.unit ? -1 : a.unit > b.unit ? 1 : 0));
      return Object.freeze({ windows, month: Object.freeze(month) });
    },

    // 예상 급수의 근거 수(단계 4 계획 §21-23의 2 — 설계 주인 11-17 답 2). 그 게임의 판에서 처음 본 문항에 혼자 낸 채점된 첫 답을 능력 id마다
    // 센다(셈은 서버 읽기와 같은 record/first.mjs firstAnswersOf). 게임 이름(game)은 제품이 넘기고, 기간은 정수 날 수(days, 1 ~ 365)다. 창의
    // 시작(since)은 코치 시계에서 days × 24시간을 뺀 때이고 학습일 경계로 맞추지 않는다. 내는 것은 { game, days, since, bySkill }(얼림).
    // 사건을 치우지 않는 기록부(손님과 동의를 끈 계정)에서만 센다 — lookback()과 같은 규칙. 서버 길 계정은 null이고, 보기가 아직 내 답을
    // 다 담지 않았으면(기록이 다 오지 않음 — 제품 recordsComplete가 거짓) null이다. 든 사건 전부(저장이 끝난 사건)를 읽는다.
    firstAnswers({ game, days } = {}) {
      live();
      if (!isGameId(game)) throw new TypeError('Atlas coach: firstAnswers의 game은 게임 이름이다');
      if (!Number.isInteger(days) || days < 1 || days > 365)
        throw new TypeError('Atlas coach: firstAnswers의 days는 1 ~ 365의 정수다');
      // 손님 기록부의 보기가 waitAll이 되는 길은 닿는 줄을 모르는 제외가 다시 접히기 전의 잠깐뿐이라, waitAll 막이는 지금 사실상 닿지 않는다(시험이
      // 없다 — Fable 끝 판 F3). 닿는 길이 생기면 그 장면의 시험과 변형을 더한다.
      if (!state.host.guest || state.host.view().waitAll === true) return null; // 서버 길 계정 · 기록이 다 오지 않음
      const since = state.host.now() - days * DAY_MS;
      const { families, setOf } = state.host.trail.meetRows();
      const bySkill = Object.freeze(firstAnswersOf(families.values(), setOf, { game, since }));
      return Object.freeze({ game, days, since, bySkill });
    },

    // 놓침 기록(단계 4 계획 §25-5 — 놓친 곳 카드, 설계 주인 11-20). 이 기기 기록부에 든 2판 제시와 제시마다 첫 판정 답을 낸다 — 손님 · 동의를 끈
    // 계정 · 서버 길 계정 모두. days는 1 ~ 365의 정수, games는 경험 이름(게임 이름 꼴)의 배열이고 주지 않으면 모든 경험이다. 내는 것은
    // { days, since, floor, rows }(얼림 — 셈과 줄의 꼴은 answer-log.mjs). 게임 겉(문의 COACH_METHODS)에는 주지 않는다.
    answerLog({ days, games = null } = {}) {
      live();
      if (!Number.isInteger(days) || days < 1 || days > 365)
        throw new TypeError('Atlas coach: answerLog의 days는 1 ~ 365의 정수다');
      if (games !== null && !(Array.isArray(games) && games.every(isGameId)))
        throw new TypeError('Atlas coach: answerLog의 games는 게임 이름의 배열이다');
      return answerLogOf(state.host, { days, games });
    },

    // 판을 연다(단계 4 계획 §23-6 · 설계 주인 11-19 밤). recommend 없이 present만 하는 판(정해진 차례 — 이야기 교실 · 낱말 마법 · 찰칵 ·
    // 하루 도전 등)이 판 길이를 코치에 넘긴다. 새것 한도는 recommend 길(키트 setPlay · 4-1 world-practice-next.mjs)과 같은 3n이다. 이
    // 코치의 판이 이미 열려 있으면 새 판을 열지 않는다(opened: false) — 앞서 낸 제시가 지워지지 않게. 내는 것은 { opened, setId }(얼림).
    startSet({ length, variant } = {}) {
      const session = live();
      if (!Number.isInteger(length) || length < 1)
        throw new TypeError('Atlas coach: startSet의 length는 1 이상의 정수다');
      // 판 종류를 밝힌 코치는 밝힌 이름으로만 연다 — 조용히 short로 적히는 길을 두지 않는다(개정안 5-1).
      if (variants && !variants.includes(variant))
        throw new TypeError('Atlas coach: startSet의 variant는 setVariants에 밝힌 이름이다');
      const opened = session.start(
        { length, newLimit: NEW_PER_ITEM * length },
        variants ? variant : null,
      );
      return Object.freeze({ opened, setId: session.setId });
    },

    // 이 개정을 아는 코치인가(미리 서울 기록 약속 개정안 5-1) — 제품은 ready 뒤에 이것을 보고 나서만 새 옵션을 쓴다. 칸이 아니라 메서드인
    // 까닭은 입구(loader)의 겉이 메서드 목록의 이름만 내보내기 때문이다.
    capabilities() {
      live();
      return CAPABILITIES;
    },

    // ── 계정 잇기(설계 5절 · D5 · D7) ──
    // 이 탭의 지금 책 이름(손님 코치) — 이 앱의 뿌리 사건이 지을 때 단다. 책이 바뀌면(옮긴 뒤 새 책 · 손님 비우기 뒤 새 칸) 곧 바꾼다.
    setBook(name) {
      live();
      if (!appTag || !guestOwn(state.host) || !state.host.trail)
        throw new TypeError('Atlas coach: setBook은 appTag 손님 코치만 한다');
      state.host.trail.record.setBook(gameId, name ?? null);
    },
    // 책 읽기 — 꼬리를 읽고 지금 손님 책 { count, last }와 옮김 표지마다 { app, id, account, revision, gen, book, at, key, count, last }(얼림).
    // 손님 코치는 제 저장소, 계정 코치는 옆으로 연 손님 저장소를 읽는다(없으면 빈 책). 그 밖의 코치는 null이다.
    async books() {
      live();
      if (!appTag || !state.host.trail) return null;
      if (guestOwn(state.host)) return frozenBooks(await readBooks(state.host, gameId));
      if (!accountOwn(state.host)) return null;
      const aside = await openGuestAside({ create: false });
      if (!aside) return frozenBooks({ current: { count: 0, last: null }, marked: [] });
      try {
        return frozenBooks(await readBooks(aside, gameId));
      } finally {
        releaseHost(aside);
      }
    },
    // 옮김 표지 쓰기(옮기기 4) — { id, account, revision, gen, book }. 표지 한 줄이 결정이다. 계정 코치는 제 계정 · 판으로만 쓰고(옆으로 연 손님
    // 저장소에), 쓴 뒤 곧 옮긴 책 넣기(옮기기 6)를 한다. 돌려주는 값 { ok: true, mark, existing, moved? } 또는 { ok: false, code }.
    async moveBook({ id, account, revision, gen, book: name } = {}) {
      live();
      if (!appTag || !state.host.trail)
        throw new TypeError('Atlas coach: moveBook은 appTag 코치만 한다');
      const fields = { app: gameId, id, account, revision, gen, book: name };
      if (guestOwn(state.host)) return markBook(state.host, fields);
      const stale = await accountMarkStale(fields);
      if (stale) return stale;
      const aside = await openGuestAside({ create: false });
      if (!aside) return { ok: false, code: 'NO_GUEST' };
      let marked;
      try {
        marked = await markBook(aside, fields);
      } finally {
        releaseHost(aside);
      }
      if (!marked.ok) return marked;
      return { ...marked, moved: await moveBooks() };
    },
    // 옮긴 책 넣기를 지금 한 번(계정 코치 — 만들 때와 받기 답 뒤에는 스스로 돈다). { ok, imported, dropped, waiting }.
    async takeMoved() {
      live();
      if (!accountOwn(state.host) || !state.host.trail)
        throw new TypeError('Atlas coach: takeMoved는 appTag 계정 코치만 한다');
      return moveBooks();
    },
    // 그 계정으로 옮긴 책 가운데 세대가 gen보다 낮은 책의 손님 저장소 사본을 지운다(D4 「계정에 남은 이 앱 기록 지우기」 — 계정 코치 없이
    // 서버를 비운 뒤 손님 코치가 부른다). 표지는 남긴다. { ok, dropped }.
    async dropBooks({ account, gen } = {}) {
      live();
      if (!appTag || !guestOwn(state.host) || !state.host.trail)
        throw new TypeError('Atlas coach: dropBooks는 appTag 손님 코치만 한다');
      if (typeof account !== 'string' || account === '' || !(Number.isSafeInteger(gen) && gen >= 1))
        throw new TypeError('Atlas coach: dropBooks는 계정과 1 이상의 세대를 받는다');
      // 제 호스트를 빌려 쓴다 — 다 쓴 뒤 놓지 않는다.
      return dropBooks(async () => state.host, { app: gameId, account, below: gen }, true);
    },

    // 이 앱의 비운 자리(개정안 5-2) — 꼬리를 먼저 읽은 뒤 { gen, turn }(얼림)을 돌려준다. 다른 탭이 방금 비운 것을 이 기록부가 아직 읽지
    // 않았어도 낡은 자리를 내지 않는다. 준비된 손님 기록부의 appTag 코치만 값을 내고, 그 밖이거나 꼬리 읽기가 실패하면 null이다.
    async clearPoint() {
      live();
      const guestOwn =
        appTag &&
        state.host.guest &&
        options.host?.account == null &&
        options.host?.document !== true;
      if (!guestOwn) return null;
      try {
        await state.host.trail.refresh();
      } catch {
        return null;
      }
      const point = state.host.trail.record.appPoint(gameId);
      return point ? Object.freeze(point) : null;
    },

    // 갚을 마침(개정안 5-1) — 문서가 닫혀 마침을 못 쓴 판(제품이 적어 둔 갚을 마침 { setId, variant, point })의 마침을 쓴다. 판 종류를 밝힌
    // 코치만. 저장 중인 쓰기를 기다리고 꼬리를 읽은 뒤, 기록부 settleSet이 point의 세대와 이 앱의 차례를 막이로 건 트랜잭션에서 꼬리까지 읽어
    // 그 판의 결정과 마침을 맞춘다 — 마침이 이미 있으면 그 번호, 결정만 있으면 마침을 써서 그 번호, 결정도 없으면 variant로 결정부터 쓰고 마침을
    // 달아 그 번호다. 차례나 탭 사이의 자물쇠 없이도 저장소의 쓰기 트랜잭션이 결정과 마침을 하나씩만 남긴다. 그 뒤의 비우기(전체 · 이 앱)가 그
    // 판을 지웠으면 아무것도 쓰지 않고 { ok: true, completionId: null }이다. 저장소를 읽거나 쓰지 못하면 ok 거짓(제품은 갚을 마침을 남겨 다음에
    // 다시 갚는다).
    async completeSet({ setId, variant, point } = {}) {
      const session = live();
      if (!variants)
        throw new TypeError('Atlas coach: completeSet은 판 종류를 밝힌 코치(setVariants)만 한다');
      // 밝힌 판 종류만 — startSet처럼 쓰기 전에 거절한다(엔진 검수 GPT GA3).
      if (!isId(setId) || !variants.includes(variant))
        throw new TypeError(
          'Atlas coach: completeSet의 setId는 사건 번호 꼴, variant는 밝힌 판 종류다',
        );
      const at = pointAt(point);
      if (!at)
        throw new TypeError('Atlas coach: completeSet의 point는 비운 자리 { gen, turn }이다');
      const host = state.host;
      try {
        await host.settled();
        await host.trail.refresh();
        const result = await session.completeOwed({ setId, variant, point: at });
        if (result.ok) return Object.freeze({ ok: true, completionId: result.completionId });
        if (clearedCode(result.code)) return Object.freeze({ ok: true, completionId: null });
        return Object.freeze({ ok: false, completionId: null });
      } catch {
        return Object.freeze({ ok: false, completionId: null });
      }
    },

    // 판을 닫는다. record: false면 판 단위 결정 · 마침 사건 없이 닫기만 한다(판 기록을 두지 않는 제품 길 — WORLD 손님).
    // 마침 사건에는 그 판의 번호(setId — 제시의 setId와 같은 값)를 싣는다(단계 5 판 비교, Fable 설계 P2-1 라 · 기록 1c412a995).
    // folded: 그 판의 쓰기가 다 저장된 뒤 손님 요약을 다시 접고 풀린다 — 그 뒤의 summary() 칸에 방금 푼 답이 든다(P2-3, 계정은 서버가 접는다).
    // 풀린 값은 이번에 쓴 판 기록의 저장 결과다 — true, false(저장 실패 — 다음 finishSet이 다시 쓴다), 쓴 것이 없으면 null(GPT 최종 GC2).
    finishSet({ kind, record = true } = {}) {
      const session = live();
      // 판 기록을 남길 때만 종류를 묻는다 — 닫기만 하는 길(record: false)은 어떤 제품(게임 포함)이든 부른다(N1).
      if (record !== false && !SET_KINDS.includes(kind))
        throw new TypeError('Atlas coach: 판의 종류가 아니다');
      // 기록할 판 — 열린 판, 아니면 닫혔지만(record: false) 아직 기록하지 않은 판. 같은 판을 두 번 기록하지 않는다(아르곤 끝 판 C7) —
      // 쓰는 동안은 자리를 잡아 두고, 저장이 실패하면 풀어 다음 finishSet이 다시 쓴다(GPT 최종 GC2).
      const setId = session.recordable();
      session.close();
      const slot = record !== false && setId ? session.claimRecord(setId) : null;
      let ids = { decisionId: null, completionId: null };
      let saved = Promise.resolve(null);
      if (slot) {
        const experienceId = `${gameId}.set`;
        // 앞 시도에서 결정이 저장됐으면 그 결정(종류째)에 마침만 단다 — 같은 판의 결정을 둘 남기지 않는다.
        const kept = slot.decision;
        const variant = kept?.variant ?? kind;
        const decided = kept
          ? null
          : state.host.write(EVENT_TYPES.setDecided, tagged({ experienceId, variant, setId }));
        const decisionId = kept?.id ?? decided.event.id;
        const done = state.host.write(
          EVENT_TYPES.setCompleted,
          tagged({ decisionId, experienceId, variant, setId }),
        );
        ids = { decisionId, completionId: done.event.id };
        saved = Promise.all([decided?.stored ?? true, done.stored]).then(
          ([made, finished]) =>
            session.settleRecord(slot, {
              decision: decided && made ? { id: decisionId, variant } : null,
              ok: made && finished,
            }),
          () => session.settleRecord(slot, { decision: null, ok: false }),
        );
      }
      const folded = state.host
        .settled()
        .then(() => state.host.trail.refold())
        .then(() => saved);
      folded.catch(() => {});
      return { ...ids, setId, folded };
    },

    feedback(set, value) {
      live();
      if (!FEEDBACK_VALUES.includes(value) || !set?.completionId)
        throw new TypeError('Atlas coach: 판 응답의 값이 아니다');
      const { event } = state.host.write(
        EVENT_TYPES.feedback,
        tagged({
          completionId: set.completionId,
          value,
          ...(set.decisionId ? { decisionId: set.decisionId } : {}),
        }),
      );
      return event;
    },

    // 순간 맞춤(§23-4) — 옛 겉(game-flow.js live)과 같은 메서드 · 결과 꼴. 한 제시는 Flow를 한 번만 움직인다.
    live(input, liveOptions) {
      return flowLive()(input, liveOptions);
    },
    // 오늘 컨디션 · 표시 설정 — 셸이 넘긴 읽개의 값(낱말 밖이면 null). 바꾸기는 WORLD 화면이 한다.
    today() {
      live();
      return todayOf(options.host?.prefs);
    },
    presentation() {
      live();
      return presentationFrom(options.host?.prefs);
    },
    // 연습 기록 비우기(단계 4 계획 §22-4 — 길 셋은 reset.mjs). 손님 코치는 이 기기의 손님 기록 전부를, 계정 코치는 서버 비우기로 판을 올린 뒤
    // 손님 저장소에서 그 계정으로 옮긴 사건을 지운다. 받는 것: legacy { read, clear }(옛 엔진의 손님 로그 — 입구가 준다), clear()(서버 비우기 —
    // 기기 길 계정은 입구가 준다, 올리는 계정은 나르개의 clear), guestPort(시험만 — 손님 저장소 포트). 돌려주는 것:
    //   손님 { ok, path: 'guest', gen, legacy: 'cleared' | 'busy' | 'failed' | 'none' } — busy · failed는 「일부만 비움」.
    //   계정 { ok: true, path: 'upload' | 'device', revision(새 판), guest: { ok, dropped, legacy, code? } } 또는
    //        { ok: false, path, step: 'upload' | 'clear', code, known }(known 거짓 — 서버의 결과를 모른다).
    //   allowSkipped · skippedElsewhere(올리는 계정): 지금 보낼 수 없는 사건이 있으면 { ok: false, step: 'upload', code: 'UNSENT_SKIPPED',
    //   skipped }로 알린다 — skipped는 새 길의 몫과 입구가 센 옛 대기열의 몫(skippedElsewhere)을 더한 수다. 학생이 그 수를 보고 한 번 더 확인하면
    //   입구가 allowSkipped에 그 수를 넣어 다시 부른다(4-5 Opus 대체 설계 검토 F4).
    //   settle('cleared' | 'legacy'): 서버가 이미 비운 뒤 손님 저장소의 남은 걸음만 한다(입구가 「비우는 중」 표지를 맞출 때 —
    //   reset.mjs settleAccount). revision은 그 비우기가 올린 새 판이다 — 넷째 걸음은 그보다 앞선 판의 옮김 표지만 센다(없으면 이 코치의 판).
    //   돌려주는 것은 { ok: true, path, settled, guest }. 계정 코치는 제 계정의 것을, 손님 코치는 account로 준 계정의 것을 한다 — 비우기가
    //   확인된 뒤의 남은 걸음은 그 계정의 서버 없이 옮김 표지와 옛 로그만으로 하므로, 로그아웃한 기기의 손님 입구도 마저 한다(F7).
    // 「비우는 중」 표지 · 본인 값 옮기기 · 앞 판 쓸기 · 다시 정하기는 입구의 몫이다(22-1의 4).
    async reset({
      legacy = null,
      clear = null,
      guestPort = null,
      settle = null,
      revision = null,
      account: settleFor = null,
      allowSkipped = 0,
      skippedElsewhere = 0,
      scope,
      to,
    } = {}) {
      live();
      // 이 앱만 비우기(개정안 5-2) — 모르는 scope, appTag 없는 코치의 'app', 틀린 to는 아무것도 하기 전에 틀림이다.
      const thisApp = appScope(scope, to);
      const refused = resetRefused(state.host, thisApp);
      if (refused) return refused;
      if (thisApp) return resetThisApp(to);
      const host = state.host;
      const account = options.host?.account ?? null;
      const open = () =>
        openGuestAside({ legacy: legacy?.read ?? null, create: false, port: guestPort });
      const whose = account ?? settleFor;
      if (SETTLE_STEPS.includes(settle))
        return settleAccount(host, {
          account: whose,
          legacy,
          open,
          settle,
          revision,
          own: account != null,
        });
      // 손님 비우기는 저장소 이름이 그대로라 순간 맞춤 내용 기억도 그 저장소에서 비운다(§23-11의 2 · §23-13 — record.clear() 바로 뒤).
      if (host.guest && account == null)
        return resetGuest(host, legacy, gen => {
          state.flow?.clear(gen);
          host.clearedHere(gen); // 같은 문서의 판 종류 코치가 열린 판을 버린다(카본 A1)
        });
      const transport = options.host?.transport;
      const call =
        clear ??
        (!host.guest && typeof transport?.clear === 'function' ? () => transport.clear() : null);
      return resetAccount(host, {
        account,
        clear: call,
        legacy,
        open,
        allowed: allowSkipped,
        elsewhere: skippedElsewhere,
      });
    },

    plan(activities, opts = {}) {
      live();
      const view = learnerOf(state.host.view());
      view.log = state.host.issued();
      view.dayOffset = dayOffset; // 하루 경계(현지 새벽 4시)를 고르기와 같게 — 두뇌는 판 없는 보기에 이 값으로 판을 연다(아르곤 끝 판 C1)
      const mapped = (activities ?? []).map(activity => ({
        ...activity,
        candidates: (activity.candidates ?? []).map(mapItem).filter(Boolean),
      }));
      const planned = planActivities(mapped, view, state.host.memory, state.host.now(), {
        params,
        seed: options.seed ?? gameId,
        formats: opts.formats ?? null, // 학습자가 확인해 준 문제 형식 성향(select/choose.mjs formatPrefs)
      });
      const entries = planned.map(entry => ({
        ...entry,
        why: entry.why ? { ...entry.why, line: say(entry.why, opts) } : null,
      }));
      // 하루 복습 상한은 plan 쪽 칸 하나다 — 두뇌가 머리에서 한 번 센 값을 그대로 넘긴다(단계4 §20-14).
      entries.capped = planned.capped;
      return entries;
    },

    // 지도 문항의 단위(제품이 단위를 짓지 않는다 — 4-2 생활의 「복습 → 생활 단위」, 단계 4 §19-3 · 설계 주인 11-13). 받는 값은 열쇠 글자나
    // { itemKey }. 지도 차례 그대로(첫째 = 주 단위) [{ unit, kind, label }]의 얼린 사본 — unit은 due() · summary().units[]의 unit과 같은 이름이라
    // 그대로 맞댄다. 태그 없는 문항은 계열 단위 그대로({ unit: 'family:…', kind: 'family', label: null }), 생활 단위는 kind로 가른다(제품이 앞머리를
    // 잘라 보지 않는다). 이 코치가 받은 은행의 문항만 안다(lifeCoach는 world-life) — label은 그 단위의 이름이 실린 조각을 받았을 때만 있다(낱말은
    // null일 수 있다). 지도에 없는 문항이면 빈 목록, 준비 전에는 다른 메서드처럼 NOT_READY(받는 동안 모든 복습이 「생활 단위 없음」으로 읽히지 않게).
    itemUnits(ref) {
      live();
      const key = typeof ref === 'string' ? ref : ref?.itemKey;
      const item = typeof key === 'string' ? state.map.item(key) : null;
      return Object.freeze(
        (item?.units ?? []).map(unit =>
          Object.freeze({ unit, kind: state.map.unit(unit)?.kind ?? null, label: label(unit) }),
        ),
      );
    },

    // 돌아온 단위 — 늘 호스트 보기에서 읽는다(같은 문서 다른 코치의 답 · 본인 말까지, Fable 설계 P2-1 다).
    due() {
      live();
      const learner = learnerOf(state.host.view());
      const memory = state.host.memory;
      const now = state.host.now();
      return [...learner.memory]
        .filter(([, line]) => memory.has(line) && memory.isDue(line, now))
        .map(([unit, line]) => ({
          unit,
          days: elapsedDays(line, now, {
            dayStartHour: state.host.params?.dayStartHour ?? 4,
            offset: dayOffset,
          }),
          lapses: line.lapses,
          sittings: line.sittings,
          recall: memory.retrievability(line, now),
        }))
        .sort((a, b) => a.recall - b.recall || (a.unit < b.unit ? -1 : 1));
    },

    tell(unit, kind) {
      if (!['known', 'relearn'].includes(kind))
        throw new TypeError('Atlas coach: 본인 말은 known · relearn이다');
      return live().tell(unit, kind).event;
    },

    // 본인 말 되돌리기(단계 4 계획 §22-6 · 설계 주인 I — 11-19 새벽 승인) — tell이 돌려준 사건을 뺀다(exclude와 같은 사건). 뺀 효과는 저장된 뒤
    // 다시 세운 판에서 요약에 서므로, 저장이 끝나면 풀리는 약속(저장됐으면 참)을 사건과 함께 준다 — 셸은 참이면 칸을 다시 그리고, 거짓이면
    // 되돌리기를 남긴 채 알린다(4-5 끝 판 GPT GB4). 본인 말 사건만 받는다 — 다른 사건이나 기기에 없는 번호면 던진다(저장 중인 내 사건까지 본다).
    untell(eventId) {
      const session = live();
      const held = state.host.ownEvents().find(event => event.id === eventId);
      if (held?.type !== EVENT_TYPES.stated)
        throw new TypeError('Atlas: untell takes a stated event (unit.stated) on this device');
      const made = session.exclude(eventId);
      return { event: made.event, stored: made.stored };
    },
    // 받기 알림(단계 4 계획 §21-20 — 설계 주인 11-16 오후 승인. 11-16 새벽에 고른 「셸이 다시 보기」를 바꾼 것이다). 문서 밖의 답이 이
    // 기록부에 들어왔다는 호스트 알림 두 가지만 넘긴다. receive는 받기 · 첫 받기 · 올리기 답을 기록부에 받았을 때, refresh는 다른 탭이 썼거나
    // 다른 저장소에서 사건을 옮겨 왔을 때 난다. 넘기는 것은 { kind } 하나다(사건 번호나 다른 칸은 넘기지 않는다). 알림은 기록부와 요약이
    // 바뀐 뒤에 나므로, 듣는 함수 안에서 summary()를 부르면 새 값이다(storage.sync.pulled 포함). 같은 문서 안의 일(written · failed)과 셸이
    // 따로 듣는 일(account · offline)은 넘기지 않는다. 되돌림 함수는 여러 번 불러도 되고, 코치를 닫으면 듣는 함수가 저절로 빠진다.
    watch(listener) {
      live();
      if (typeof listener !== 'function')
        throw new TypeError('Atlas coach: watch는 듣는 함수를 받는다');
      const off = state.host.subscribe(event => {
        // 이 알림을 돌리는 사이 되돌렸거나 코치를 닫았으면 부르지 않는다 — 호스트는 듣는 함수 목록의 사본을 돈다(엔진 묶음 GPT GA1 · 카본 A1).
        if (!state.watchers.has(off)) return;
        if (event?.kind === 'receive' || event?.kind === 'refresh') listener({ kind: event.kind });
      });
      state.watchers.add(off);
      return () => {
        if (!state.watchers.delete(off)) return;
        off();
      };
    },

    // 지금 받기(단계 4 계획 §21-22 「설계 다시 검수로 고친 것」 — 설계 주인 11-16 밤 승인). 셸이 학습일 답의 자리보다 기기가 뒤처졌다고 볼 때
    // 그 답의 자리마다 한 번 부른다. 받기의 5분 막이를 건너뛰는 길이지만 까닭이 있는 한 번이고, 자리마다 한 번으로 묶는 것은 셸의 몫이다.
    // 서버 길 계정에서만 곧 받는다. 손님과 동의를 끈 계정, 준비 전이거나 닫힌 코치, 올리기 · 받기가 멈춘 코치(stopped · writesOff · switchOff)는
    // 받지 않고 null이다. 받는 중이면 그 받기의 약속을 같이 쓴다(같은 약속을 돌려준다). 셸에 예외를 던지지 않는다 — 받기가 실패해도 false로
    // 풀린다. 풀린 값은 받았으면 true, 못 받았으면 false다. 받은 요약은 받기 알림(watch의 receive)이 알린다.
    pull() {
      if (state.disposed || !state.session || state.host.guest !== false) return null;
      try {
        const sync = state.host.syncStatus();
        if (sync.stopped || sync.writesOff || sync.switchOff) return null;
        const pulling = state.host.pull({ force: true });
        let shared = SHARED_PULLS.get(pulling);
        if (!shared) {
          shared = Promise.resolve(pulling).then(
            answer => answer != null,
            () => false,
          );
          if (pulling && typeof pulling === 'object') SHARED_PULLS.set(pulling, shared);
        }
        return shared;
      } catch {
        return null;
      }
    },

    dispose() {
      if (state.disposed) return;
      state.disposed = true;
      for (const off of state.watchers) off();
      state.watchers.clear();
      state.session?.dispose();
      if (state.host) releaseHost(state.host, state.claim);
      scope.removeEventListener?.('pagehide', coach.dispose);
    },
  };
  // 틀 안 코치는 틀이 사라질 때 스스로 닫는다 — 위 창의 호스트에 듣는 함수 · 쓰는 사람 수를 남기지 않게(Fable 설계 P1-3).
  if (hostScope(scope) !== scope) scope.addEventListener?.('pagehide', coach.dispose);
  // 판 종류를 밝힌 코치는 판 닫기의 길이 다르다(개정안 5-1, 위 finishVariant) — 지금 코치의 finishSet은 그대로 둔다.
  if (variants) coach.finishSet = (args = {}) => finishVariant(live(), args);
  return Object.freeze(coach);
}
