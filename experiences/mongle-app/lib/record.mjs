// 미리 서울 — 배움의 기록을 새 엔진(Atlas 코치)에 넘기는 한 길 (2026-12-10)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 「배움의 기록」, 완료 조건 6
// 판의 차례 이름(variant): docs/디자인/몽글앱_1년설계_20261207/기록약속_개정안_20261209.md 안 A
//
//   - 배움의 근거는 엔진의 사건 하나뿐이다. 이 파일은 저장소를 만지지 않고, 간격이나 약점 규칙을 두지 않는다.
//   - 제품이 차례를 정한 문항(장면 · 숙제 · 밤 정리 · 확인)은 recommend 없이 present만 한다. 엔진이 arm:'host'로 적는다.
//   - 엔진이 고르는 판(아침 길 · 돌아온 날 · 더 하기)은 pick()으로 후보를 주고 고른 것을 그대로 낸다.
//   - 판을 열 때 길이를 늘 넘긴다(길이를 모르면 한 판 새것 한도 6에 막힌다).
//   - 코치가 차례 이름을 받기 전(variants: false)에는 판을 길이로만 열고 판 기록 없이 닫는다. 맞지 않는 종류(short)로 적지 않으려는 것이다.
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
const HEARD = Object.freeze(['read', 'hear', 'said', 'turn', 'talk']); // 소리가 나야 답으로 세는 꼴
const KEY_RE = /^mongle-app\.(read|hear|build|word|said|line|turn|page|talk)\.([a-z0-9-]+)$/;

// 글자나 낱말 하나 → 엔진 문항. 같은 꼴의 같은 글자는 어느 장면에서 만나도 같은 문항이다.
// format은 답하는 꼴의 엔진 이름이다(둘 중 하나 binary-choice, 여럿 중 하나 single-choice, 조각으로 짓기 cup-compose).
export function itemOf({ kind = 'read', text, units = [], format = 'binary-choice' } = {}) {
  const spec = KINDS[kind];
  if (!spec) throw new RecordError(`없는 문항 꼴: ${String(kind)}`);
  if (typeof text !== 'string' || !text) throw new RecordError('문항의 글자가 비었다');
  const key = `${GAME_ID}.${kind}.${idOf(text)}`;
  const n = [...text].length;
  return {
    itemKey: key, familyKey: key, skillId: spec.skillId, modality: spec.modality,
    difficulty: n < 2 ? 1 : n < 4 ? 2 : 3,
    responseFormat: format, audioRequired: HEARD.includes(kind), confounded: false,
    units: [...units],
  };
}
// 코치를 여는 조건. banks는 엔진의 글자 지도를 여는 데에만 쓴다(이 앱의 문항은 itemOf가 짓고, 그 은행의 문항과 진도는 쓰지 않는다).
// label은 주지 않는다: 엔진에서는 이름을 찾아 주는 함수라서, 글자를 넘기면 고르는 일(recommend)이 통째로 멈춘다(2026-12-10에 겪음).
export const COACH_OPTIONS = Object.freeze({ gameId: GAME_ID, banks: Object.freeze(['hangul-stage']), words: true, host: Object.freeze({ guest: true }) });

export function parseKey(itemKey) {
  const m = KEY_RE.exec(String(itemKey));
  return m ? { kind: m[1], text: textOf(m[2]) } : null;
}

// coach: 준비가 끝난 코치(await coach.ready 뒤), 없으면 null. variants: 코치가 판의 차례 이름을 받는지.
export function createRecord({ coach = null, variants = false, onTrouble = null } = {}) {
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

  function close(set, completed) {
    if (current !== set) return Promise.resolve(false);
    current = null;
    const done = guard(() => coach.finishSet({ record: variants && completed }));
    return done?.folded?.then?.(() => true, () => false) ?? Promise.resolve(false);
  }

  return {
    get ready() { return Boolean(coach) && !broken; },

    // 판을 연다. order는 진도의 차례 이름, length는 이 판에 낼 문항 수(엔진이 고르는 판은 가장 많을 때의 수).
    start(order, { length } = {}) {
      const variant = VARIANT_OF[order];
      if (!variant) throw new RecordError(`없는 차례: ${String(order)}`);
      if (!Number.isInteger(length) || length < 1) throw new RecordError(`판의 길이가 아니다: ${String(length)}`);
      if (current) close(current, false); // 중간에 나간 앞 판은 마침 기록 없이 닫는다
      const opened = guard(() => coach.startSet(variants ? { length, variant } : { length }));
      const set = {
        order, variant, setId: opened?.setId ?? null,

        // 엔진이 고르는 판에서 다음 문항을 고른다 → { item, why, idle } | null(낼 것이 없다)
        pick(candidates) {
          if (!ENGINE_CHOSEN.includes(order)) throw new RecordError(`${order}는 제품이 차례를 정한 판이다`);
          if (current !== set || !candidates.length) return null;
          const got = guard(() => coach.recommend(candidates));
          // 기록이 서지 않은 손님에게는 준 차례대로 낸다(제품이 고르는 규칙을 새로 두지 않는다)
          if (!got) return this.setId == null || broken ? { item: candidates[0], why: null, idle: false } : null;
          return got.none || !got.selected ? null : { item: got.selected, why: got.why ?? null, idle: got.idle === true };
        },

        // 문항 하나를 보인다. 답은 나온 차례대로 번호가 붙는다.
        ask(item) {
          const pid = current === set ? guard(() => coach.present(item)) : null;
          let attemptNo = 0;
          let audio = null;
          return {
            pid,
            // 소리가 실제로 났는지(끝까지 재생됨 · 재생 실패). 한 번 들렸으면 들린 것이다.
            heard(ok) {
              if (pid == null || audio === 'completed' || (audio === 'failed' && !ok)) return;
              audio = ok ? 'completed' : 'failed';
              guard(() => coach.delivery(pid, { audio }));
            },
            help(kind) { if (pid != null) guard(() => coach.help(pid, kind)); },
            answer({ correct, selected, right }) {
              attemptNo += 1;
              if (pid == null) return null;
              const deaf = item.audioRequired && audio === 'failed'; // 소리가 나지 않은 답은 맞고 틀림으로 세지 않는다
              return guard(() => coach.answer(pid, {
                correct: Boolean(correct), assessable: !deaf, attemptNo,
                ...(deaf ? { reason: 'audio' } : {}),
                choice: { selectedId: idOf(selected), correctId: idOf(right) },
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
