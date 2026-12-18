// 미리 서울 — 배움의 기록을 새 엔진(Atlas 코치)에 넘기는 한 길 (2026-12-10)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 「배움의 기록」, 완료 조건 6
// 판의 차례 이름(variant): docs/디자인/몽글앱_1년설계_20261207/기록약속_개정안_20261209.md 안 A
//
//   - 배움의 근거는 엔진의 사건 하나뿐이다. 이 파일은 저장소를 만지지 않고, 간격이나 약점 규칙을 두지 않는다.
//   - 제품이 차례를 정한 문항(장면 · 숙제 · 밤 정리 · 확인)은 recommend 없이 present만 한다. 엔진이 arm:'host'로 적는다.
//   - 엔진이 고르는 판(아침 길 · 돌아온 날 · 더 하기)은 pick()으로 후보를 주고 고른 것을 그대로 낸다.
//   - 판을 열 때 길이를 늘 넘긴다(길이를 모르면 한 판 새것 한도 6에 막힌다). 낼 문항이 없는 판(길이 0)은 엔진에 열지 않는다.
//   - 코치는 판의 차례 이름(setVariants)과 체험 표시(appTag)를 켜고 연다. 이 개정을 모르는 코치(capabilities()가 셋을 모두 알리지 않는
//     옛 엔진)로는 기록하지 않는다(개정안 5-6).
//   - 엔진이 서지 못했거나 저장이 막혀도 수업은 멈추지 않는다. 그때는 ready가 거짓이고 기록은 남지 않는다.

export const GAME_ID = 'mongle-app';
// 진도의 차례 이름 → 엔진에 싣는 판의 차례 이름
export const VARIANT_OF = Object.freeze({
  morning: 'walk', scene: 'scene', homework: 'homework', night: 'night',
  return: 'return', check: 'check', more: 'more',
});
export const SET_VARIANTS = Object.freeze(Object.values(VARIANT_OF));
// 엔진이 고르는 판. 나머지는 제품이 차례를 정한다.
export const ENGINE_CHOSEN = Object.freeze(['morning', 'return', 'more']);

export class RecordError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RecordError';
  }
}

// 엔진의 이름 칸은 한글을 받지 않는다. 글자마다 유니코드 번호를 36진수로 적는다(가 → xz4, 가방 → xz4-1161).
export const idOf = (text) => [...String(text)].map((ch) => ch.codePointAt(0).toString(36)).join('-');
export const textOf = (id) => id.split('-').map((c) => String.fromCodePoint(parseInt(c, 36))).join('');

const KINDS = Object.freeze({
  read: { skillId: 'ko.hangul.read', modality: 'reading' },      // 간판을 보고 맞는 소리를 고른다
  hear: { skillId: 'ko.hangul.sound', modality: 'listening' },   // 소리를 듣고 맞는 글자를 고른다
  build: { skillId: 'ko.hangul.read', modality: 'reading' },     // 빈자리에 맞는 조각을 고른다
  // Day 8부터는 글자가 아니라 뜻과 말을 묻는다
  word: { skillId: 'ko.reading.vocabulary', modality: 'reading' },   // 낱말이나 말을 읽고 뜻을 고른다
  said: { skillId: 'ko.listening.word', modality: 'listening' },     // 낱말이나 말을 듣고 뜻을 고른다
  line: { skillId: 'ko.reading.grammar', modality: 'reading' },      // 조각을 놓아 말을 짓는다
  turn: { skillId: 'ko.listening.response', modality: 'listening' }, // 상대의 말을 듣고 할 말을 고른다
  page: { skillId: 'ko.reading.detail', modality: 'reading' },       // 안내문, 메뉴판, 영수증에서 찾는다
  talk: { skillId: 'ko.listening.detail', modality: 'listening' },   // 두 사람의 말을 듣고 무슨 일인지 고른다
});
// 소리가 나야 답으로 세는 꼴. read는 간판의 글을 보고 적힌 소리 가운데 고르는 꼴이라 넣지 않는다(답을 받은 뒤에 소리를 낸다)
const HEARD = Object.freeze(['hear', 'said', 'turn', 'talk']);
// 열쇠: mongle-app.<꼴>.<글의 번호>, 뜻 표시가 있으면 끝에 _<표시>. 글의 번호는 영숫자와 「-」뿐이라 표시와 섞이지 않는다
const KEY_RE = /^mongle-app\.(read|hear|build|word|said|line|turn|page|talk)\.([a-z0-9-]+)(?:_([a-z0-9]+))?$/;
const SENSE_RE = /^[a-z0-9]+$/;

// 글자나 낱말 하나 → 엔진 문항. 같은 꼴의 같은 글자는 어느 장면에서 만나도 같은 문항이다.
// format은 답하는 꼴의 엔진 이름이다(둘 중 하나 binary-choice, 여럿 중 하나 single-choice, 조각으로 짓기 cup-compose).
// sense는 같은 글의 다른 뜻을 가르는 표시다(아침 길이 첫 주의 뜻으로 묻는 「개」는 '1'). 열쇠 끝에만 「_1」처럼 붙고, 난도(글자 수)는 글로 잰다.
// 엔진의 이름 꼴(영숫자와 _ . : -)에는 「~」가 없어서 「_」를 쓴다. 긴 글 줄이기(street-steps.mjs itemFor)의 「~」는 글 안에 들어 번호(3i)가 된다
export function itemOf({ kind = 'read', text, sense = null, units = [], format = 'binary-choice' } = {}) {
  const spec = KINDS[kind];
  if (!spec) throw new RecordError(`없는 문항 꼴: ${String(kind)}`);
  if (typeof text !== 'string' || !text) throw new RecordError('문항의 글자가 비었다');
  if (sense != null && (typeof sense !== 'string' || !SENSE_RE.test(sense))) throw new RecordError(`뜻 표시는 영문 소문자와 숫자만 쓴다: ${String(sense)}`);
  const key = `${GAME_ID}.${kind}.${idOf(text)}${sense ? `_${sense}` : ''}`;
  const n = [...text].length;
  return {
    itemKey: key, familyKey: key, skillId: spec.skillId, modality: spec.modality,
    difficulty: n < 2 ? 1 : n < 4 ? 2 : 3,
    responseFormat: format, audioRequired: HEARD.includes(kind), confounded: false,
    units: [...units],
  };
}
// 코치를 여는 조건. banks는 이 앱의 문항 은행(lib/bank.mjs의 allItems로 지은 지도 조각)이다. 엔진이 문항을 그 계열 줄로 찾아 글자, 낱말,
// 생활 말, 문형 단위로 모은다(설계 5-5). 다른 앱(한글 단계)의 은행은 빌리지 않는다. 판의 차례 이름(setVariants)과 체험 표시(appTag)를
// 켠다(개정안 5-1, 5-2). 비운 알림(onAppCleared)과 저장소 알림(host.onAccount)은 화면이 연다(week.mjs openCoach).
// label은 주지 않는다: 엔진에서는 이름을 찾아 주는 함수라서, 글자를 넘기면 고르는 일(recommend)이 통째로 멈춘다(2026-12-10에 겪음).
export const COACH_OPTIONS = Object.freeze({ gameId: GAME_ID, banks: Object.freeze(['mongle-app']), words: true, setVariants: SET_VARIANTS, appTag: true, host: Object.freeze({ guest: true }) });
// 손님 코치의 여는 조건(계정 잇기 설계 D5) — 이 탭의 책 이름을 싣는다. 엔진이 이 앱의 뿌리 사건 줄에 그 이름을 달아, 옮기기와 두기와 비우기가 그 이름으로
// 사건을 고른다. 이름이 없으면(Web Locks가 없는 브라우저) 싣지 않는다 — 그 브라우저는 묻지도 옮기지도 않는다
export const guestOptions = (book) => (book ? Object.freeze({ ...COACH_OPTIONS, book }) : COACH_OPTIONS);
// 계정 코치의 여는 조건(D3 · D6 · D7) — 그 계정의 번호와 판과 나르개, 판을 열기 전에 맞출 이 앱 세대(appGen), 옮긴 책 넣기에서 넣지 않을 책을 가르는
// 마지막 전체 비우기의 판(clearedRevision). 손님 표시(guest)는 싣지 않는다. 기기 길 저장소(동의 꺼진 계정의 손님 길)는 열지 않는다(2-A6)
export function accountOptions({ account, revision, transport, onAccount = null, appGen, clearedRevision = 0 }) {
  const { host, ...rest } = COACH_OPTIONS;
  return { ...rest, host: { account, revision, transport, ...(onAccount ? { onAccount } : {}) }, appGen, clearedRevision };
}
// 계정 나르개(D2 「권한」) — 받기, 올리기, 이 앱 비우기 셋만 싣는다. 계정 전체 연습 기록 비우기(clear)는 넣지 않는다: 그러면 계정 코치의 인자 없는
// reset()은 앞의 올리기만 하고 엔진이 NO_CLEAR로 끝내, 이 앱의 코드가 실수로 계정 전체 기록에 닿지 않는다. client는 계정 클라이언트(createAccountClient)다
export function accountTransport(client, revision) {
  return Object.freeze({
    get: (since) => client.trail.get({ revision, since }),
    // 셋째 인자는 받는 문 'app-gen'을 연 서버에 보내는 묶음의 { apps }(체험 표시 앱마다 그 앱 사건을 지은 세대, D7)다
    post: (events, since, extra) => client.trail.post({ revision, events, since, ...(extra?.apps ? { apps: extra.apps } : {}) }),
    trailClearApp: ({ revision: r, app, gen }) => client.trail.clearApp({ revision: r, app, gen }),
  });
}
// 이 개정을 아는 코치인지(개정안 5-1). 셋을 모두 알리지 않는 코치(앱보다 옛 엔진)로는 기록하지 않고 엔진 없이 수업을 잇는다 —
// 표시 없는 사건을 새로 쓰거나 손님 저장소를 통째로 비우는 옛 reset()을 부르지 않기 위해서다.
const REVISION = Object.freeze(['setVariants', 'appTag', 'appReset']);
export function revised(coach) {
  try {
    const caps = coach?.capabilities?.();
    return Boolean(caps) && REVISION.every((k) => caps[k] === true);
  } catch { return false; }
}
// 답의 보기 식별자(개정안 5-6). 엔진은 영숫자로 시작하는 80자까지 받는다(record/events.mjs optionId). 보기의 글을 번호로 바꾼 것이 길면
// 짧은 표(x.와 글의 해시 — idOf는 마침표를 쓰지 않아 겹치지 않는다)를 쓰고, 빈 글이면 null이다(그 답은 choice를 뺀다).
const OPTION_MAX = 80;
const hashOf = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h.toString(36); };
export function optionId(text) {
  const s = String(text ?? '');
  if (!s) return null;
  const id = idOf(s);
  return id.length <= OPTION_MAX ? id : `x.${hashOf(s)}`;
}
// 짓는 꼴(cup-compose)이 틀렸을 때의 자리 표시. 사람이 지은 글은 싣지 않는다
export const OTHER = 'other';

// 열쇠 → { kind, text }. 뜻 표시가 붙은 열쇠면 sense도 따로 낸다(글에는 표시가 들지 않는다).
export function parseKey(itemKey) {
  const m = KEY_RE.exec(String(itemKey));
  if (!m) return null;
  return m[3] ? { kind: m[1], text: textOf(m[2]), sense: m[3] } : { kind: m[1], text: textOf(m[2]) };
}

// coach: 준비가 끝난 코치(await coach.ready 뒤), 없으면 null. 이 개정을 모르는 코치는 없는 것으로 친다(revised).
export function createRecord({ coach: given = null, onTrouble = null } = {}) {
  const coach = revised(given) ? given : null;
  let current = null;
  let broken = false;
  // 엔진 호출이 실패하면 이 문서에서는 기록을 멈추고 수업만 잇는다(판과 제시의 짝이 어긋난 기록을 남기지 않는다).
  const guard = (fn, fallback = null) => {
    if (!coach || broken) return fallback;
    try { return fn(); } catch (error) {
      if (error?.code !== 'PRESENTATION_GONE') { broken = true; onTrouble?.(error); }
      return fallback;
    }
  };

  // 판을 닫는다 → 코치 닫기의 결과 그대로(개정안 5-6): 마침이 저장되었으면 true, 못 썼으면 false, 쓸 것이 없었으면(엔진에 열지 않은 판,
  // 문항 없는 판, 마치지 않고 나간 판) null. 마침을 못 쓴 판은 코치가 다음 판에서 다시 쓴다(개정안 5-1).
  function close(set, completed) {
    if (current !== set) return Promise.resolve(null);
    current = null;
    if (set.setId == null) return Promise.resolve(null);
    const done = guard(() => coach.finishSet({ record: completed }));
    const folded = done?.folded;
    if (typeof folded?.then !== 'function') return Promise.resolve(folded === false ? false : null);
    return folded.then((v) => (v === true || v === false ? v : null), () => false);
  }

  return {
    get ready() { return Boolean(coach) && !broken; },

    // 판을 연다. order는 진도의 차례 이름, length는 이 판에 낼 수 있는 가장 많은 문항 수(개정안 5-4). 0이면 엔진에 열지 않고 기록 없이 걷는다.
    start(order, { length } = {}) {
      const variant = VARIANT_OF[order];
      if (!variant) throw new RecordError(`없는 차례: ${String(order)}`);
      if (!Number.isInteger(length) || length < 0) throw new RecordError(`판의 길이가 아니다: ${String(length)}`);
      if (current) close(current, false); // 중간에 나간 앞 판은 마침 기록 없이 닫는다
      const opened = length > 0 ? guard(() => coach.startSet({ length, variant })) : null;
      const set = {
        order, variant, length, setId: opened?.setId ?? null,
        shown: 0, // 엔진에 보인 문항 수. 갚을 마침은 문항을 하나라도 낸 판에만 적는다(개정안 5-1)

        // 엔진이 고르는 판에서 다음 문항을 고른다 → { item, why, idle, engine } | null(엔진이 낼 것이 없다 — 그 걸음을 거기서 끝낸다).
        // engine은 엔진이 골랐는지다. 엔진 없는 길(engine: false)은 준 차례의 첫 것을 내므로, 걸음은 낸 것을 모두 후보에서 빼고 놓친 것을 따로 모은다(개정안 5-4)
        pick(candidates) {
          if (!ENGINE_CHOSEN.includes(order)) throw new RecordError(`${order}는 제품이 차례를 정한 판이다`);
          if (current !== set || !candidates.length) return null;
          // 기록이 서지 않은 손님에게는 준 차례대로 낸다(제품이 고르는 규칙을 새로 두지 않는다)
          if (set.setId == null || broken) return { item: candidates[0], why: null, idle: false, engine: false };
          const got = guard(() => coach.recommend(candidates));
          if (!got) return broken ? { item: candidates[0], why: null, idle: false, engine: false } : null;
          return got.none || !got.selected ? null : { item: got.selected, why: got.why ?? null, idle: got.idle === true, engine: true };
        },

        // 문항 하나를 보인다. 답은 나온 차례대로 번호가 붙는다. 엔진에 연 판이 아니면 보이기만 하고 싣지 않는다.
        ask(item) {
          const pid = current === set && set.setId != null ? guard(() => coach.present(item)) : null;
          if (pid != null) set.shown += 1;
          let attemptNo = 0;
          let audio = null;
          // 짓는 꼴(조각으로 짓기, 물건을 담아 내기)은 사람이 지은 것을 넘기지 않는다
          const compose = item.responseFormat === 'cup-compose' || item.responseFormat === 'action';
          return {
            pid,
            // 소리가 실제로 났는지(끝까지 재생됨 · 재생 실패). 한 번 들렸으면 들린 것이다.
            heard(ok) {
              if (pid == null || audio === 'completed' || (audio === 'failed' && !ok)) return;
              audio = ok ? 'completed' : 'failed';
              guard(() => coach.delivery(pid, { audio }));
            },
            help(kind) { if (pid != null) guard(() => coach.help(pid, kind)); },
            // 한 문항의 답은 다시 고르거나 다시 지은 것까지 모두 싣는다(장의 완료 조건 2 「모든 답」). choice에는 보인 보기의 식별자만 싣는다 —
            // 고르는 꼴은 고른 것과 정답, 짓는 꼴(cup-compose, action)은 정답과 틀렸을 때의 자리 표시(other)다. 사람이 친 글, 지은 글, 이름은
            // 넘기지 않는다(개정안 5-6).
            answer({ correct, selected, right }) {
              attemptNo += 1;
              if (pid == null) return null;
              const deaf = item.audioRequired && audio === 'failed'; // 소리가 나지 않은 답은 맞고 틀림으로 세지 않는다
              const correctId = optionId(right);
              const selectedId = compose ? (correct ? correctId : OTHER) : optionId(selected);
              return guard(() => coach.answer(pid, {
                correct: Boolean(correct), assessable: !deaf, attemptNo,
                ...(deaf ? { reason: 'audio' } : {}),
                ...(correctId && selectedId ? { choice: { selectedId, correctId } } : {}),
              }));
            },
          };
        },
        // 끝까지 마쳤으면 true. 도중에 나갔으면 false로 닫는다.
        end(completed = true) { return close(set, completed); },
      };
      current = set;
      return set;
    },

    // since(ms) 뒤로 틀린 적 있는 문항의 글자(처음 놓친 차례대로). 밤 정리가 이것만 한 번 더 낸다.
    missedSince(since, { days = 2 } = {}) {
      const log = guard(() => coach.answerLog({ days, games: [GAME_ID] }));
      const out = [];
      for (const row of log?.rows ?? []) {
        if (row.correct || row.at < since) continue;
        const key = parseKey(row.itemKey);
        if (key && !out.includes(key.text)) out.push(key.text);
      }
      return out;
    },
  };
}
