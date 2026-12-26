// 표. 엔진은 이것만 읽는다. 여기 없는 자리에는 아무것도 건너가지 않는다.
// 뜻과 까닭, 아직 잇지 않은 앱까지의 전체는 docs/디자인/회원이해_시안_20261225/표.mjs에 있다. 둘이 같은 뜻인지는 그 폴더의 제품.test.mjs가 본다.
// 앱을 하나 더 이으려면 kind와 axes의 from에 그 앱을, needs에 채울 자리를 적고 앱에서 SynkMe.start(앱)을 부른다.
import { aim, food, friend, grade, inside, lang, motion, place, results, taste, topics } from './values.mjs';

const said = (what, app) => ({ act: 'pick', if: { what }, of: 'pick', app });
const dated = (what, app) => ({ ...said(what, app), day: true }); // 날까지 정하신 것만
// 며칠 남았는지는 그분이 계신 곳의 달력으로 센다. 시각으로 세면 시험 날 아침에 「내일 시험」이라고 하게 된다
export const days = (v, now) => { const t = new Date(now); return Math.round((Date.parse(v) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000); };
export const past = (v, now) => days(v, now) < 0;

// 앱의 무리. 일하는 앱(work)은 아직 잇지 않았다. 배우고 쉬고 여행하는 나와 일하는 나는 섞지 않는다
export const kind = {
  level: 'study', world: 'study', mock: 'study', expiry: 'study', idiom: 'study', name: 'study', h365: 'study', stage: 'study',
  arrival: 'play', cafe: 'play', order: 'play', slice: 'play', rally: 'play',
  path: 'trip', cost: 'trip', travel: 'trip', desk6: 'trip', calm: 'rest', reserve: 'home', me: 'home',
};
// 다른 앱에 합쳐진 옛 화면은 남은 옛 칸만 읽고, 쓰신 시간은 세지 않는다
const ME = Object.keys(kind).filter((id) => !['stage', 'cafe', 'order', 'slice', 'rally'].includes(id));

export const axes = [
  { id: 'lang', how: 'latest', cross: 'free', from: [said('lang', ['level', 'world', 'mock', 'expiry', 'h365', 'path', 'cost', 'reserve', 'desk6', 'cafe', 'me'])] },
  { id: 'sound', how: 'latest', cross: 'free', from: [said('sound', ['world', 'arrival', 'cafe', 'order', 'rally', 'slice'])] },
  { id: 'motion', how: 'latest', cross: 'free', from: [said('motion', ['world', 'h365'])] },

  { id: 'name', how: 'latest', cross: 'open', local: true, from: [said('name', ['name', 'arrival', 'h365'])] },
  { id: 'span', how: 'middle', cross: 'open', half: 30, need: 3, from: [{ act: 'close', of: 'minutes', app: ME }] },
  { id: 'hour', how: 'latest', cross: 'open', half: 30, need: 4, from: [{ act: 'open', of: 'hour', app: ME }] },
  { id: 'gone', how: 'latest', cross: 'open', half: 0, need: 0, from: [{ act: 'open', value: 1, app: ME }] },

  { id: 'dive', how: 'share', cross: 'open', half: 60, need: 3, same: (a, b) => (a === 'brief') === b > 0.5, from: [{ act: 'skip', value: 1, app: ['level'] }, { act: 'read', value: 0, app: ['level'] }, said('explanation', ['world'])] },
  { id: 'finish', how: 'share', cross: 'open', half: 60, need: 4, from: [{ act: 'done', value: 1, app: ['level', 'mock', 'calm'] }, { act: 'quit', value: 0, app: ['level', 'mock', 'calm'] }] },
  { id: 'help', how: 'share', cross: 'open', half: 45, need: 6, from: [{ act: 'help', value: 1, app: ['level', 'mock', 'idiom'] }, { act: 'answer', value: 0, weight: 0.25, app: ['level', 'mock', 'idiom'] }, said('support', ['world'])] },
  { id: 'friend', how: 'latest', cross: 'open', from: [said('friend', ['world', 'h365'])] },

  { id: 'script', how: 'latest', cross: 'open', from: [said('script', ['level', 'world', 'h365', 'stage'])] },
  { id: 'grade', how: 'latest', cross: 'open', from: [said('grade', ['level', 'cost', 'path'])] },
  { id: 'course', how: 'latest', cross: 'open', from: [said('course', ['level', 'world'])] },
  { id: 'exam', how: 'latest', cross: 'open', until: (v, now) => past(results[v] ?? v, now), from: [dated('exam', ['level', 'world'])] }, // 시험을 보신 뒤에도 성적이 나오는 날까지는 안다
  { id: 'weak', how: 'liked', cross: 'open', half: 60, need: 2, from: [said('weak', ['mock', 'level'])] },
  { id: 'words', how: 'words', cross: 'open', from: [{ act: 'answer', app: ['level', 'mock', 'idiom'] }] },

  { id: 'topics', how: 'liked', cross: 'open', half: 120, need: 3, from: [said('topics', ['world', 'travel'])] },
  { id: 'food', how: 'liked', cross: 'open', half: 120, need: 1, from: [said('food', ['travel'])] },
  { id: 'taste', how: 'liked', cross: 'open', half: 365, need: 1, from: [said('taste', ['travel'])] },
  { id: 'spots', how: 'liked', cross: 'open', half: 180, need: 1, from: [{ act: 'save', of: 'spot', said: true, app: ['travel'] }] },

  { id: 'trip', how: 'latest', cross: 'open', until: past, from: [dated('trip', ['travel', 'path'])] },
  { id: 'place', how: 'latest', cross: 'open', from: [said('place', ['path'])] },
  { id: 'aim', how: 'latest', cross: 'open', from: [said('aim', ['path', 'cost', 'world'])] },
  { id: 'fund', how: 'latest', cross: 'open', from: [said('fund', ['cost', 'path'])] },
];

// risk  soft 말없이 맞춘다, seen 보이게 바꾸고 되돌리기를 옆에 둔다, skip 묻지 않고 건너뛴다(본인이 말씀하신 것만), ask 골라만 두고 누르셔야 바뀐다
export const FLOOR = { soft: 0.35, seen: 0.45, skip: 0.6, ask: 0.35 };
const need = (app, slot, axis, plain, risk, more) => ({ app, slot, axis, plain, risk, floor: FLOOR[risk], ...more });
const ahead = (v, me, now) => (past(v, now) ? undefined : v); // 이미 보신 시험은 넣지 않는다

// 자리마다 넣을 값. use가 undefined를 주면 그 자리는 비워 둔다. 고른 급수로 시작할 곳을 정하는 셈은 LEVEL이 같은 점수에 내주는 자리와 같다(synk-level/lib/score.mjs)
export const needs = [
  ...['level', 'world', 'mock', 'expiry', 'path', 'cost', 'reserve'].map((app) => need(app, '화면 말', 'lang', '기기 언어', 'soft')),
  ...['level', 'world'].map((app) => need(app, '소리', 'sound', true, 'soft')),
  ...['level', 'world', 'mock', 'expiry', 'idiom', 'name', 'path', 'cost', 'reserve'].map((app) => need(app, '움직임', 'motion', 'full', 'soft')),

  need('level', '시작 자리', 'grade', '세 갈래로 묻는다', 'ask', { use: (v) => ({ 1: 2, 2: 3, 3: 4 })[v], glad: 2 }),
  need('level', '한글부터 묻기', 'script', '묻는다', 'skip'),
  need('level', '볼 시험', 'exam', '가장 가까운 시험', 'ask', { use: (v, me, now) => (results[v] ? ahead(v, me, now) : undefined), glad: 2 }), // 학교에서 정하신 인터넷 시험은 LEVEL이 고를 수 있는 회차가 아니라 비워 둔다
  need('world', '한글 물음', 'script', '묻는다', 'skip'),
  need('world', '시험일', 'exam', '묻는다', 'ask', { use: ahead }),
  need('mock', '볼 시험', 'grade', 'TOPIK II 전체', 'ask', { use: (v, me) => (v === 1 && !(me.course?.value.grade > 2) ? 'TOPIK I' : undefined) }), // 2급은 TOPIK I의 끝이라 다음은 TOPIK II다
  need('mock', '먼저 볼 영역', 'weak', '전체', 'ask', { use: (v) => v[0] }),
  need('name', '이름 칸', 'name', '빈칸', 'soft', { use: (v) => v.raw ?? v.ko }),
  need('cost', '한국어 급수', 'grade', '고르기', 'ask'),
  need('cost', '어떤 과정', 'aim', '고르기', 'ask'),
  need('reserve', '먼저 권할 앱', 'grade', '두 가지를 묻는다', 'skip'),
  need('path', '첫 목표', 'aim', '고르기', 'ask', { glad: 2 }),
  need('path', '한국어 급수', 'grade', '없음', 'ask', { glad: 2 }),
  need('path', '준비한 돈', 'fund', '빈칸', 'ask'),
  need('path', '한국에 들어가는 날', 'trip', '빈칸', 'ask', { use: (v, me) => (me.place?.value === 'kr' ? undefined : v), glad: 2 }),
  need('path', '성적이 나오는 날', 'exam', '빈칸', 'seen', { use: (v) => results[v], glad: 2 }),
  need('path', '일자리 사다리의 급수', 'grade', '빈칸', 'ask'),
];

// 앱에서 앱으로 옮겨도 맞을 것이라는 처음 믿음. 말씀하신 것은 이 믿음과 상관없이 그대로 쓴다
export const bridges = {
  'span|*|*': { good: 4, bad: 1 }, 'finish|*|*': { good: 4, bad: 1 }, 'hour|*|*': { good: 4, bad: 1 }, 'gone|*|*': { good: 4, bad: 1 },
  'dive|*|*': { good: 3, bad: 1 }, 'help|*|*': { good: 3, bad: 1 }, 'topics|*|*': { good: 4, bad: 1 }, 'food|*|*': { good: 4, bad: 1 }, 'taste|*|*': { good: 4, bad: 1 }, 'spots|*|*': { good: 4, bad: 1 },
};

// 옛 칸의 말이 저절로 열리는 말과 같으면 고르신 것으로 치지 않는다. 주소에 붙어 따라온 말도 같은 칸에 남아 가릴 수 없고, 어차피 그 말로 열린다
export const given = { lang: (v, { device } = {}) => v === device };

export const tables = { kind, axes, needs, bridges, dialects: { lang, motion, friend, grade, topics, taste, food, aim, place }, inside, given };
