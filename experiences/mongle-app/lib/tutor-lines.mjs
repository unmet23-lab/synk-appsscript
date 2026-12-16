// 미리 서울 튜터 문장 표(tutor/lines.json)를 고르는 길과 표 검사 (2026-12-08)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 「데이터와 파일의 짜임」의 「튜터의 말」, 완료 조건 3
// 줄 하나를 고르는 순수 함수는 lib/tutor-pick.mjs에 있고, 이 파일은 표를 읽고 검사한다.
// 자리를 Vellum이 아니라 제품에 둔 까닭: experiences/mongle-app/tutor/README.md
//
// 고르는 길은 (까닭, 화면 언어, 튜터, 이미 쓴 줄 기록, 근거 칸) → 줄 하나인 순수 함수다.
//   - 같은 까닭 · 같은 튜터의 줄을 모두 한 번씩 쓴 뒤에야 처음 줄로 돌아온다(줄 id는 언어와 상관없이 같다).
//   - 칸이 비었거나 그 언어 줄이 없으면 기본 줄로 물러서지 않고 TutorLineError를 던진다.
//   - 손님 기록(성향, 진도, 틀린 수)에 따라 말투를 바꾸는 분기는 없다. 받는 것은 위 다섯뿐이다.
//   - LLM을 부르지 않는다. 문장은 미리 쓰고 근거 칸만 끼운다.
// 튜터는 노야와 유주다(2026-12-15, 오리지널 5종으로 갱신. 그 전에는 까몽과 마린이었다).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TUTOR_LINES_PATH = path.resolve(HERE, '../tutor/lines.json');
export const SCHEMA = 'mongle-tutor-lines/1';

import {
  LANGS, REASONS, SOURCE_LANG, TUTORS, floorOf, pickTutorLine as pickFrom, placeholdersOf,
} from './tutor-pick.mjs';

export * from './tutor-pick.mjs';

export function loadTutorLines(file = TUTOR_LINES_PATH) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

let cached = null;
const defaultTable = () => (cached ??= loadTutorLines());

// 표를 주지 않으면 tutor/lines.json을 쓴다
export const pickTutorLine = (input, table = defaultTable()) => pickFrom(input, table);

const own = (o, k) => (o != null && typeof o === 'object' && typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : undefined);
const PLACEHOLDER = /\{([a-z]+)\}/g;

// 말투의 거울 검사. 정본: docs/캐릭터/오리지널5종_화보_20261208/캐릭터바이블_상세.md의 「말투 문법과 감정 흐름」
//   노야는 나른한 반말이다: 한국어에 해요체가 없고, 몽골어에서는 손님을 чи로 부른다.
//   유주는 쉼표로 숨을 고르는 해요체다: 한국어에 반말로 끝나는 문장이 없고, 몽골어에서는 손님을 та로 부른다.
//   둘 다 호들갑이 없다: 느낌표 0.
const VOICE = {
  noya: {
    ko: (t) => (/요(?=[.,?…]|$)/.test(t) ? '노야는 반말이다' : ''),
    mn: (t) => (/(?:^|[^\p{L}])(?:та|таны|танд|таныг|танаас|тантай|тань)(?!\p{L})/iu.test(t) ? '노야는 손님을 чи로 부른다' : ''),
  },
  yuzu: {
    ko: (t) => {
      const parts = t.split(/(?<=[.?])\s+/), polite = (s) => /[요죠]/.test(s);
      if (!polite(parts.at(-1)) || parts.some((s) => !polite(s) && /[어아야지네래해자까니와가봐게데든][.?]$/.test(s))) return '유주는 해요체다';
      return /[,~…]/.test(t) ? '' : '유주의 말에는 숨 고르는 쉼표가 있다';
    },
    mn: (t) => (/(?:^|[^\p{L}])(?:чи|чиний|чамд|чамайг|чамаас|чамтай|чинь)(?!\p{L})/iu.test(t) ? '유주는 손님을 та로 부른다' : ''),
  },
};
// 칭찬 과잉 · 재촉 · 끊긴 기록 · 밀린 개수. 숫자는 어느 언어에도 두지 않는다(혼잣말검사 ③과 같다).
const BANNED = {
  ko: /[0-9]|연속|밀린|밀렸|쌓인|서둘|빨리|어서 해|최고야|천재야|완벽해|대단해|굉장해|끊겼|끊어졌/,
  en: /[0-9]|streak|in a row|backlog|overdue|pile|hurry|quick|amazing|awesome|genius|perfect|incredible|brilliant|you missed \w+ days/i,
  mn: /[0-9]|дараалан|хуримтлагдсан|хоцорсон|яар|хурдан|гайхалтай|төгс|суут|тасарсан/i,
};
const EMOJI = /[\u{1F000}-\u{1FAFF}☀-➿]/u;

export function validateTutorLines(table) {
  const errors = [];
  if (own(table, 'schema') !== SCHEMA) errors.push(`schema가 ${SCHEMA}가 아니다`);
  const reasons = own(table, 'reasons') ?? {};
  const lines = own(table, 'lines') ?? {};
  for (const r of Object.keys(lines)) if (!REASONS.includes(r)) errors.push(`표에 모르는 까닭 ${r}`);
  const allIds = new Set(), said = new Map();
  for (const reason of REASONS) {
    const meta = own(reasons, reason);
    if (!meta) { errors.push(`${reason}: reasons 칸이 없다`); continue; }
    const want = [...(meta.slots ?? [])].sort();
    for (const tutor of TUTORS) {
      const cell = own(own(lines, reason), tutor);
      if (!Array.isArray(cell)) { errors.push(`${reason} · ${tutor}: 칸이 없다`); continue; }
      for (const lang of [SOURCE_LANG, ...LANGS]) {
        const filled = cell.filter((l) => typeof own(l, lang) === 'string' && own(l, lang).trim()).length;
        if (filled < floorOf(reason))
          errors.push(`${reason} · ${tutor} · ${lang}: ${filled}줄, 바닥 ${floorOf(reason)}줄보다 적다`);
      }
      for (const l of cell) {
        const tag = `${reason} · ${tutor} · ${l?.id}`;
        if (!l?.id || allIds.has(l.id)) errors.push(`${tag}: id가 없거나 겹친다`);
        allIds.add(l?.id);
        for (const lang of [SOURCE_LANG, ...LANGS]) {
          const t = own(l, lang);
          if (typeof t !== 'string' || !t.trim()) { errors.push(`${tag} · ${lang}: 줄이 비었다`); continue; }
          const got = placeholdersOf(t);
          if (got.join() !== want.join()) errors.push(`${tag} · ${lang}: 근거 자리 ${JSON.stringify(got)}가 ${JSON.stringify(want)}와 다르다`);
          if (BANNED[lang].test(t)) errors.push(`${tag} · ${lang}: 쓰지 않는 말(숫자 · 재촉 · 칭찬 과잉 · 끊긴 기록 · 밀린 개수) 「${t}」`);
          if (EMOJI.test(t)) errors.push(`${tag} · ${lang}: 이모지 「${t}」`);
          if (t.includes('!')) errors.push(`${tag} · ${lang}: 두 튜터는 느낌표를 쓰지 않는다 「${t}」`);
          const off = VOICE[tutor][lang]?.(t);
          if (off) errors.push(`${tag} · ${lang}: ${off} 「${t}」`);
          if (said.has(`${lang}|${t}`)) errors.push(`${tag} · ${lang}: ${said.get(`${lang}|${t}`)}와 같은 줄이다`);
          said.set(`${lang}|${t}`, l.id);
          if (lang === SOURCE_LANG) continue;
          if (/[가-힣]/.test(t.replace(PLACEHOLDER, ''))) errors.push(`${tag} · ${lang}: 화면 언어 줄에 한글이 섞였다 「${t}」`);
        }
      }
    }
  }
  return errors;
}
