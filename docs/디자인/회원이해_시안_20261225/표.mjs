// 회원 이해 표. 엔진(엔진.mjs)은 이 표만 읽는다. 앱을 더하거나 고칠 때 바뀌는 것은 여기뿐이다.
//
// 코드 자리(at)는 아래 커밋에서 확인한 것이다. 앞의 experiences/는 줄였다.
//   now    지금도 다른 앱의 값이 여기까지 온다. 축 이름이면 지금은 그것을 보고 정한다. shut이 붙으면 그 화면이 2027년 2월까지 닫혀 있다
//   door   받는 문은 있는데 보내는 곳이 없거나, 받아 적기만 하고 화면은 그대로다
//   새 자리 아직 그 칸이 없어 새로 내야 한다
//   into   새 게임이 대신할 옛 게임. 지금 되는 것만 세고 새로 잇지 않는다(synk-games/README.md)

import { dialects, inside, results, values } from './값.mjs';

export { dialects, inside, results, values };
export const COMMIT = 'da371d98fe';

/* ── 앱 ── */

const app = (id, name, kind, open, into) => ({ id, name, kind, open, ...(into ? { into } : {}) });
export const apps = [
  app('level', 'SYNK LEVEL TOPIK 4급', 'study', '공개'),
  app('world', '옛 LEVEL 학교와 생활', 'study', '공개'),
  app('mock', 'TOPIK 모의시험', 'study', '공개'),
  app('expiry', 'TOPIK 만료일 확인', 'study', '공개'),
  app('idiom', '오늘의 관용구', 'study', '공개'),
  app('name', '한글 이름 카드', 'study', '공개'),
  app('h365', 'SYNK HANGUL 365', 'study', '비공개'),
  app('stage', '한글 단계', 'study', '2월', 'h365'),
  app('beat', '리듬', 'play', '짓는 중'),
  app('drive', '자동차 경주', 'play', '짓는 중'),
  app('kitchen', '부엌', 'play', '짓는 중'),
  app('case', '사건 수첩', 'play', '짓는 중'),
  app('snap', '찰칵 낱말', 'play', '2월', 'h365'),
  app('story', '이야기 교실', 'play', '공개', 'case'),
  app('drama', '드라마', 'play', '2월'),
  app('arrival', '서울행', 'play', '2월'),
  app('cafe', '캠퍼스 카페', 'play', '2월', 'kitchen'),
  app('order', '주문 폭주', 'play', '공개', 'kitchen'),
  app('slice', '빈칸 베기', 'play', '공개', 'beat'),
  app('rally', '말 랠리', 'play', '공개', 'beat'),
  app('rhythm', '말의 리듬', 'play', '공개', 'beat'),
  app('runner', '바람길', 'play', '공개', 'drive'),
  app('racing', '한국어 레이싱', 'play', '공개', 'drive'),
  app('subway', '환승 러시', 'play', '2월', 'drive'),
  app('board', '게시판 해독', 'play', '2월', 'case'),
  app('magic', '말의 마법사', 'play', '공개', 'h365'),
  app('entry', '입장 검사', 'play', '공개', 'case'),
  app('hub', '놀이 고르기', 'play', '공개'),
  app('town', '싱크타운', 'play', '공개'),
  app('travel', '서울 하루', 'trip', '공개'),
  app('path', 'SYNK PATH 유학 앱', 'trip', '공개'),
  app('cost', '유학 비용 확인', 'trip', '공개'),
  app('desk6', '일터 체험 여섯', 'trip', '공개'),
  app('interview', '면접 연습', 'trip', '공개'),
  app('calm', 'SYNK Calm', 'rest', '공개'),
  app('care', 'SYNK 플레저', 'rest', '공개'),
  app('me', '내 SYNK', 'home', '공개'),
  app('reserve', '사전예약', 'home', '공개'),
  app('check', '60초 진단', 'work', '공개'),
  app('quote', '광고 견적', 'work', '공개'),
  app('pulse', 'PULSE 의뢰', 'work', '공개'),
  app('task', '내 일 하나', 'work', '공개'),
  app('homework', '7일 AI 숙제', 'work', '공개'),
  app('office', '사장님 업무실', 'work', '공개'),
  app('coach', '사장님 코치', 'work', '공개'),
  app('manual', 'AI 매뉴얼 실습', 'work', '공개'),
  app('lecture', '출강 신청', 'work', '공개'),
  app('solio', '솔리오', 'work', '공개'),
];
export const KINDS = { study: '배우기', play: '놀이', trip: '여행과 유학과 일터', rest: '쉼과 챙김', home: '들어오는 곳', work: '일' };
export const kind = Object.fromEntries(apps.map((a) => [a.id, a.kind])), names = Object.fromEntries(apps.map((a) => [a.id, a.name]));
const of = (...ks) => apps.filter((a) => !a.into && ks.includes(a.kind)).map((a) => a.id);
const STUDY = of('study'), PLAY = of('play').filter((id) => id !== 'hub'), ME = of('study', 'play', 'trip', 'rest', 'home');
const TIMED = ['level', 'mock', 'beat', 'drive', 'kitchen', 'desk6']; // 고르기까지 걸린 시간을 화면이 이미 아는 앱

/* ── 앱이 적을 일은 열다섯 가지뿐이다 ── */

export const ACTS = {
  open: '앱을 열었다', close: '한 번 쓰고 닫았다(걸린 시간)', answer: '답했다(말 번호, 맞음, 걸린 시간, 도움, 막힌 까닭)', help: '도움을 눌렀다',
  skip: '설명을 넘겼다', read: '설명을 끝까지 봤다', done: '끝까지 마쳤다(그때의 장면 이름)', quit: '중간에 나갔다', again: '다시 했다', fresh: '안 해 본 것을 골랐다',
  mode: '쉽게나 어렵게를 스스로 골랐다', join: '함께나 혼자를 골랐다', pick: '설정이나 취향이나 일정을 골랐다(말씀)', save: '마음에 든다고 남겼다', hide: '싫다고 했다(show로 되돌린다)',
};

/* ── 요즘 하신 일 하나와 닮은 친구 ── */

// 성격에는 이름을 붙이지 않는다. 하신 일을 먼저 말하고 그 일을 닮은 친구를 보여 드리며, 본인이 「내 SYNK」를 여실 때만 나온다.
// 빠르기나 끝까지 하기 같은 결은 조용히 맞추는 데만 쓰고 여기서 말하지 않는다. 앱을 지을 때마다 장면을 두세 개씩 더한다
export const scenes = {
  'drive.early': { friend: 'vito', did: ['초록불이 켜지기도 전에', '누르셨어요'], like: '비토도 일단 누르고 봐요' },
  'drive.wait': { friend: 'solio', did: ['초록불이 켜질 때까지', '기다리셨어요'], like: '솔리오도 신호는 꼭 지켜요' },
  'kitchen.exact': { friend: 'solio', did: ['손님 말대로', '한 번에 맞추셨어요'], like: '솔리오도 딱 맞아야 넘어가요' },
  'kitchen.little': { friend: 'moru', did: ['조금씩 부어', '딱 맞추셨어요'], like: '모루도 넘칠까 봐 조금씩 부어요' },
  'kitchen.again': { friend: 'yuzu', did: ['맞을 때까지', '다시 부으셨어요'], like: '유주도 될 때까지 안 끝내요' },
  'travel.all': { friend: 'mongle', did: ['보여 드린 곳을', '모두 담으셨어요'], like: '몽글도 하나만 고르는 건 못 해요' },
  'travel.some': { friend: 'yuzu', did: ['갈 곳만 딱', '골라 담으셨어요'], like: '유주도 맺고 끊는 게 분명해요' },
  'travel.one': { friend: 'noya', did: ['마음에 드는', '한 곳만 담으셨어요'], like: '노야도 하고 싶은 것만 해요' },
  'travel.none': { friend: 'noya', did: ['보여 드린 곳을', '모두 넘기셨어요'], like: '노야도 웬만하면 안 움직여요' },
};
const STAGED = [...new Set(Object.keys(scenes).map((k) => k.split('.')[0]))]; // 장면을 적는 앱

/* ── 아는 것: 축 ── */

const said = (what, who) => ({ act: 'pick', if: { what }, of: 'pick', app: who });
const dated = (what, who) => ({ ...said(what, who), day: true }); // 날까지 정하신 것만
// 며칠 남았는지는 그분이 계신 곳의 달력으로 센다. 시각으로 세면 시험 날 아침에 「내일 시험」이라고 하게 된다
const days = (v, now) => { const t = new Date(now); return Math.round((Date.parse(v) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000); };
const past = (v, now) => days(v, now) < 0;
export const GROUPS = { follow: '따라가는 설정', self: '부르는 법과 때', way: '하는 방식', korean: '한국어', heart: '마음이 가는 것', plan: '나의 일정', work: '일하는 나', stay: '건너가지 않는 것' };

// how  latest 가장 뚜렷한 하나, share 어느 쪽인가(0에서 1), pace 보통과 견준 빠르기, middle 가운데 값, liked 자주 고른 차례, words 말 번호마다, never 빼는 목록
// cross free 고른 순간 어디서나, open 함께 쓰기를 켜신 뒤에, stay 건너가지 않음
// half 반으로 옅어지는 날수, need 이만큼 쌓여야 절반을 믿는다(문턱은 재기.mjs로 정했다)
// local 이 기기에만 두고 계정에는 올리지 않는다
export const axes = [
  { id: 'lang', name: '쓰는 말', group: 'follow', how: 'latest', cross: 'free', from: [said('lang', ['level', 'world', 'mock', 'expiry', 'h365', 'path', 'cost', 'reserve', 'desk6', 'cafe', 'me', 'solio'])] },
  { id: 'sound', name: '소리', group: 'follow', how: 'latest', cross: 'free', from: [said('sound', ['world', 'beat', 'drive', 'kitchen', 'case', 'arrival', 'cafe', 'order', 'rally', 'slice', 'desk6', 'me'])] },
  { id: 'text', name: '글자 크기', group: 'follow', how: 'latest', cross: 'free', from: [said('text', ['world', 'me'])] },
  { id: 'motion', name: '움직임', group: 'follow', how: 'latest', cross: 'free', from: [said('motion', ['world', 'me', 'h365'])] },

  { id: 'name', name: '부를 이름', group: 'self', how: 'latest', cross: 'open', local: true, from: [said('name', ['name', 'arrival', 'h365', 'me'])] },
  { id: 'span', name: '한 번에 쓰는 시간', group: 'self', how: 'middle', cross: 'open', half: 30, need: 3, from: [{ act: 'close', of: 'minutes', app: ME }] },
  { id: 'hour', name: '여는 때', group: 'self', how: 'latest', cross: 'open', half: 30, need: 4, from: [{ act: 'open', of: 'hour', app: ME }] },
  { id: 'gone', name: '마지막으로 오신 날', group: 'self', how: 'latest', cross: 'open', half: 0, need: 0, from: [{ act: 'open', value: 1, app: ME }] },

  { id: 'pace', name: '빠르기', group: 'way', how: 'pace', cross: 'open', half: 30, need: 8, from: [{ act: 'answer', of: 'pace', app: TIMED }] },
  { id: 'dive', name: '바로 해 보기', group: 'way', how: 'share', cross: 'open', half: 60, need: 3, same: (a, b) => (a === 'brief') === b > 0.5, from: [{ act: 'skip', value: 1, app: ['town', 'drama', 'arrival', 'level', 'desk6'] }, { act: 'read', value: 0, app: ['town', 'drama', 'arrival', 'level', 'desk6'] }, said('explanation', ['world', 'me'])] },
  { id: 'finish', name: '끝까지', group: 'way', how: 'share', cross: 'open', half: 60, need: 4, from: [{ act: 'done', value: 1, app: [...PLAY, 'level', 'mock', 'calm', 'desk6'] }, { act: 'quit', value: 0, app: [...PLAY, 'level', 'mock', 'calm', 'desk6'] }] },
  { id: 'again', name: '다시 하기', group: 'way', how: 'share', cross: 'open', half: 60, need: 5, from: [{ act: 'again', value: 1, app: PLAY }, { act: 'fresh', value: 0, app: PLAY }] },
  { id: 'hard', name: '어려운 쪽', group: 'way', how: 'share', cross: 'open', half: 60, need: 3, from: [{ act: 'mode', if: { pick: 'hard' }, value: 1, app: ['beat', 'drive', 'kitchen', 'desk6', 'town'] }, { act: 'mode', if: { pick: 'easy' }, value: 0, app: ['beat', 'drive', 'kitchen', 'desk6', 'town'] }] },
  { id: 'together', name: '함께', group: 'way', how: 'share', cross: 'open', half: 60, need: 4, from: [{ act: 'join', if: { pick: 'with' }, value: 1, app: ['town', 'drive'] }, { act: 'join', if: { pick: 'alone' }, value: 0, app: ['town', 'drive'] }] },
  { id: 'help', name: '도움', group: 'way', how: 'share', cross: 'open', half: 45, need: 6, from: [{ act: 'help', value: 1, app: [...PLAY, ...STUDY, 'desk6'] }, { act: 'answer', value: 0, weight: 0.25, app: [...PLAY, ...STUDY, 'desk6'] }, said('support', ['world', 'me', 'hub'])] },
  { id: 'friend', name: '함께하는 친구', group: 'way', how: 'latest', cross: 'open', from: [said('friend', ['world', 'h365', 'me'])] },
  { id: 'scene', name: '요즘 하신 일 하나', group: 'way', how: 'latest', cross: 'open', half: 7, need: 1, from: [{ act: 'done', of: 'scene', app: STAGED }] }, // 이레면 반으로 옅어져 요즘 것이 남고, 되풀이하신 일이 있으면 그것이 먼저다

  { id: 'script', name: '한글 읽기', group: 'korean', how: 'latest', cross: 'open', from: [said('script', ['level', 'world', 'h365', 'stage', 'reserve'])] },
  // 가진 급수와 배우는 자리는 다르다. 4급 과정을 배우시는 분의 급수는 3급이거나 아직 없다. 모의시험의 예상 급도 가진 급수가 아니다
  { id: 'grade', name: '가진 급수', group: 'korean', how: 'latest', cross: 'open', from: [said('grade', ['level', 'cost', 'path'])] }, // 사전예약의 「TOPIK 4급 이상」은 6급이신 분도 고르신다. 급수가 아니라 적지 않는다
  { id: 'course', name: '배우는 자리', group: 'korean', how: 'latest', cross: 'open', from: [said('course', ['level', 'world', 'h365'])] }, // { grade 배우는 급, deck 하던 단원의 말 묶음 }
  { id: 'exam', name: '볼 시험과 날', group: 'korean', how: 'latest', cross: 'open', until: (v, now) => past(results[v] ?? v, now), from: [dated('exam', ['level', 'world'])] }, // 시험을 보신 뒤에도 성적이 나오는 날까지는 안다. 만료일 확인에 적으신 날은 이미 보신 시험이라 여기 적지 않는다
  { id: 'weak', name: '약한 영역', group: 'korean', how: 'liked', cross: 'open', half: 60, need: 2, from: [said('weak', ['mock', 'level'])] },
  { id: 'words', name: '말과 문형', group: 'korean', how: 'words', cross: 'open', from: [{ act: 'answer', app: ['level', 'world', 'mock', 'idiom', 'h365', 'beat', 'drive', 'kitchen', 'case', 'drama', 'town'] }] },
  { id: 'snag', name: '막힌 까닭', group: 'korean', how: 'liked', cross: 'open', half: 30, need: 4, from: [{ act: 'answer', if: { result: 'wrong' }, of: 'why', app: ['beat', 'drive', 'kitchen', 'case', 'drama', 'level'] }] },
  { id: 'skill', name: '문항 난도', group: 'korean', how: 'latest', cross: 'open', kept: 'atlas', from: [{ act: 'answer', of: 'skill', app: ['world', 'h365', ...PLAY] }] },

  { id: 'topics', name: '관심', group: 'heart', how: 'liked', cross: 'open', half: 120, need: 3, from: [said('topics', ['me', 'world', 'travel']), { act: 'save', of: 'topic', app: ['case', 'drama', 'travel', 'town'] }] },
  { id: 'stars', name: '좋아하는 인물', group: 'heart', how: 'liked', cross: 'open', half: 120, need: 2, from: [{ act: 'save', of: 'star', said: true, app: ['drama', 'level', 'kitchen', 'town'] }] },
  { id: 'never', name: '싫은 것', group: 'heart', how: 'never', cross: 'open', from: [{ act: 'hide', app: ME }] },
  // 오늘 하루치로 고르신 것(오늘은 일식)과 늘 좋아하시는 것(일식을 좋아함)은 다르다. 오늘 것은 by 없이 적어 한 번 본 것이 되고, 「늘 그래요」는 by: 'said'로 적어 말씀이 된다
  { id: 'food', name: '좋아하는 음식', group: 'heart', how: 'liked', cross: 'open', half: 120, need: 1, from: [said('food', ['travel', 'me']), { act: 'save', of: 'food', said: true, app: ['travel', 'kitchen'] }] },
  { id: 'taste', name: '여행 취향', group: 'heart', how: 'liked', cross: 'open', half: 365, need: 1, from: [said('taste', ['travel', 'me'])] },
  { id: 'spots', name: '가 보고 싶은 동네', group: 'heart', how: 'liked', cross: 'open', half: 180, need: 1, from: [{ act: 'save', of: 'spot', said: true, app: ['travel', 'drama', 'drive'] }] },

  { id: 'trip', name: '서울에서 보낼 날', group: 'plan', how: 'latest', cross: 'open', until: past, from: [dated('trip', ['travel', 'path', 'me'])] },
  { id: 'place', name: '지금 있는 곳', group: 'plan', how: 'latest', cross: 'open', from: [said('place', ['path', 'reserve', 'me'])] }, // 서울행의 「어디서 왔어요」는 고향이고 만료일 확인의 나라는 시험 본 곳이라 여기 적지 않는다
  { id: 'aim', name: '무엇 하러 오셨나', group: 'plan', how: 'latest', cross: 'open', from: [said('aim', ['path', 'cost', 'world', 'me'])] },
  { id: 'fund', name: '준비한 돈', group: 'plan', how: 'latest', cross: 'open', from: [said('fund', ['cost', 'path'])] },
  { id: 'easy', name: '오늘은 가볍게', group: 'plan', how: 'latest', cross: 'open', until: (v, now, at) => new Date(at).toDateString() !== new Date(now).toDateString(), from: [said('easy', ['hub', 'calm', 'me'])] },

  { id: 'job', name: '하는 일', group: 'work', how: 'latest', cross: 'open', from: [said('job', ['check', 'quote', 'pulse', 'task', 'office', 'coach', 'manual', 'lecture', 'solio'])] },
  { id: 'chore', name: '힘든 일', group: 'work', how: 'liked', cross: 'open', half: 120, need: 1, from: [said('chore', ['check', 'solio']), { act: 'save', of: 'topic', app: ['task', 'homework'] }] },
  { id: 'shop', name: '가게 한 장', group: 'work', how: 'latest', cross: 'open', from: [said('shop', ['office', 'task', 'manual', 'coach', 'pulse', 'solio'])] },
  { id: 'budget', name: '예산', group: 'work', how: 'latest', cross: 'open', from: [said('budget', ['check', 'quote', 'pulse'])] },
  { id: 'look', name: '영상의 결', group: 'work', how: 'liked', cross: 'open', half: 180, need: 1, from: [said('look', ['quote', 'pulse'])] },

  { id: 'mood', name: 'Calm에 적은 느낌', group: 'stay', how: 'latest', cross: 'stay', from: [said('mood', ['calm'])] },
  { id: 'people', name: '챙기는 사람들', group: 'stay', how: 'latest', cross: 'stay', from: [said('people', ['care'])] },
  { id: 'clients', name: '사장님의 손님과 매출', group: 'stay', how: 'latest', cross: 'stay', from: [said('clients', ['office', 'solio'])] },
  { id: 'watch', name: 'PULSE를 본 자취', group: 'stay', how: 'latest', cross: 'stay', from: [said('watch', ['pulse'])] },
  { id: 'papers', name: '상담 글과 서류', group: 'stay', how: 'latest', cross: 'stay', from: [said('papers', ['path', 'interview'])] },
  { id: 'signup', name: '가입할 때 적은 나이와 성별과 나라', group: 'stay', how: 'latest', cross: 'stay', from: [said('signup', ['me'])] },
];

/* ── 앱마다 필요한 칸. 여기 없으면 건너가지 않는다 ── */

// risk  soft 틀려도 거의 티가 안 나 말없이 맞추는 것, seen 눈에 보이게 달라지고 한 번에 되돌리는 것,
//       skip 묻지 않고 건너뛰거나 빼는 것(본인이 말씀하신 것으로만), ask 정하지 않고 골라만 두는 것(누르셔야 바뀐다)
// 문턱은 재기.mjs의 가상 시험으로 골랐다. 행동에서 본 것이 앱을 건너려면 soft는 세 번쯤, seen은 다섯 번쯤 보아야 한다
export const FLOOR = { soft: 0.35, seen: 0.45, skip: 0.6, ask: 0.35 };
const rows = [];
const need = (id, slot, axis, plain, risk, at, to, more = {}) => rows.push({ app: id, slot, axis, plain, risk, floor: axis === 'gone' ? 0 : FLOOR[risk], at, to, ...more });

// 까닭에는 하신 일만 댄다. 값이 온 앱이 하나로 뚜렷할 때만 그 이름을 대고, 하지 않으신 앱의 이름은 대지 않는다
export const called = { ...names, 본인: names.me, level: 'LEVEL', world: '학교', path: '유학 앱' }; // 손님께 부르는 이름
const roads = (f) => Object.keys(f.cell?.by ?? {});
const via = (f) => { const [one, more] = roads(f); return called[one] && !more ? `${called[one]}에서 ` : ''; };
const trade = (f) => (['check', 'quote', 'pulse'].includes(roads(f)[0]) ? `${via(f)}고르신 업종이에요` : '하시는 일로 골라 두었어요'); // 업종이라고 묻는 곳은 셋뿐이다
const chore = (f, end) => (roads(f).every((id) => id === 'check' || id === 'solio') ? `힘들다고 하신 일${end}` : `고르셨던 일${end}`); // 힘들다고 말씀하시는 곳은 진단과 솔리오뿐이다
const reads = (yes) => (f) => (f.value ? yes : '한글부터 시작할게요');
const ahead = (v, me, now) => (past(v, now) ? undefined : v); // 이미 보신 시험은 넣지 않는다

// 여시던 때(하루를 여덟으로 나눈 칸)의 가운데 시각과, 학교가 알림을 울려 주는 다섯 시각. 학교는 밤 아홉 시부터 아침 아홉 시까지 울리지 않는다
const opens = (v) => Number(v) * 3 + 1, BELLS = { 9: '아침 9시', 12: '낮 12시', 15: '오후 3시', 18: '저녁 6시', 20: '저녁 8시' };
const near = (h) => Object.keys(BELLS).map(Number).reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a));

// 자주 쓰는 바꿈
const LANG = (id, at, more) => need(id, '화면 말', 'lang', '기기 언어', 'soft', at, '고르신 말로 바로 열린다', more);
const SOUND = (id, at, more) => need(id, '소리', 'sound', true, 'soft', at, '꺼 두신 분께는 조용히 열리고 자막이 먼저 켜진다', more);
const slower = (v) => Math.round(Math.min(1.35, Math.max(0.85, v)) * 20) / 20;
const PACE = (id, slot, at, to) => need(id, slot, 'pace', 1, 'soft', at, to, { use: slower, quiet: '느리다고 말하는 셈이 되므로 까닭을 대지 않는다' });
const TODAY = (id, at, more) => need(id, '오늘은 가볍게', 'easy', false, 'soft', at, '그날은 어느 앱도 더 어려워지지 않는다', { now: true, quiet: '힘드시냐고 되묻지 않는다', ...more });
const SKILL = (id, at) => need(id, '첫 문항', 'skill', '정해진 차례', 'soft', at, '다른 연습에서 보인 만큼에서 시작한다', { now: true, note: '같은 능력을 같은 꼴로 묻는 문항끼리만 이어진다', quiet: '실력을 평가하는 말을 하지 않는다' });
const stuck = (list) => { const t = list.filter((w) => w.state === 'stuck').map((w) => w.thing); return t.length ? t : undefined; };
const WORDS = (id, slot, at, to, more) => need(id, slot, 'words', null, 'seen', at, to, { use: stuck, glad: 3, line: (f) => `${via(f)}놓치신 말로 골랐어요`, ...more });
const brief = (v) => v === 'brief' || v > 0.7;
const light = (me) => me.easy?.value === true; // 오늘은 가볍게라고 하신 날
const CALM = (id, at, more) => need(id, '움직임', 'motion', 'full', 'soft', at, '줄여 두신 분께는 잔잔하게', more);
const DIVE = (id, at, to) => need(id, '첫 설명', 'dive', false, 'seen', at, to, { use: (v) => brief(v) || undefined, line: () => '설명은 접어 두었어요' });
const FRIEND = (id, slot, at, more) => need(id, slot, 'friend', null, 'seen', at, '고르신 친구가 여기서도 나온다', { line: () => '고르신 친구예요', ...more });

// 배우기
LANG('level', 'synk-level/app.mjs:41', { now: true, note: '모의시험이나 만료일 쪽의 단추로 건너올 때만' });
need('level', '시작 자리', 'grade', '세 갈래로 묻는다', 'ask', 'synk-level/app.mjs:350', '3급을 가지셨으면 4급 과정이 골라져 있다', { use: (v) => ({ 1: 2, 2: 3, 3: 4 })[v], line: (f) => `${f.value}급 과정부터 골라 두었어요`, glad: 2 }); // LEVEL이 같은 점수에 내주는 자리와 같다(synk-level/lib/score.mjs)
need('level', '한글부터 묻기', 'script', '묻는다', 'skip', 'synk-level/app.mjs:350', '한글을 읽으시는 분께는 한글 고르기를 묻지 않는다', { line: reads('한글은 읽으시니 건너뛰었어요') });
need('level', '볼 시험', 'exam', '가장 가까운 시험', 'ask', 'synk-level/app.mjs:478', '다른 앱에서 정한 시험일이 골라져 있다', { use: (v, me, now) => (results[v] ? ahead(v, me, now) : undefined), // 학교에서 정하신 인터넷 시험은 LEVEL이 고를 수 있는 회차가 아니라 비워 둔다
  line: () => '정해 두신 시험날에 맞췄어요', glad: 2 });
need('level', '하루 분량', 'span', 4, 'seen', 'synk-level/study.mjs:33', '한 번에 6분 쓰시는 분께는 두 덩이로 나뉜다', { use: (v) => (v <= 6 ? 2 : v <= 12 ? 3 : 4), line: () => '짧게 끝나게 나눠 두었어요' });
WORDS('level', '되살리기 맨 앞', 'synk-level/study.mjs:101', '다른 앱에서 놓친 말이 맨 앞에 오고, 놀다가 알아들은 말은 사흘 뒤로 물러난다');
SOUND('level', 'synk-level/study.mjs:23');
CALM('level', 'synk-level/app.mjs:26');
need('level', '뜻 보기', 'help', false, 'soft', 'synk-level/study.mjs:23', '도움을 자주 쓰시는 분께는 뜻이 켜진 채 열린다', { use: (v) => v === 'step' || v > 0.5, line: () => '뜻을 켜 두었어요' });
need('level', '먼저 할 영역', 'weak', '듣기부터', 'seen', 'synk-level/app.mjs:43', '모의시험에서 약했던 영역이 먼저 온다', { use: (v) => v[0], line: () => '지난번 아쉬웠던 영역부터예요', glad: 2 });
TODAY('level', 'synk-level/study.mjs:33', { now: false, note: '하루 분량을 반으로' });
need('level', '며칠 만에', 'gone', null, 'soft', 'synk-level/study.mjs:33', '닷새 넘게 쉬셨으면 새 진도 대신 되살리기 3분으로 연다', { use: (v, me, now) => (now - me.gone.at > 5 * 86400000 ? '되살리기부터' : undefined), quiet: '며칠 쉬었다고 말하지 않는다' });

LANG('world', 'synk-world-app/life-progress.mjs:333');
SOUND('world', '새 자리');
need('world', '글자 크기', 'text', 'standard', 'soft', 'synk-world-app/world-learning-ui.mjs:329', '크게 보시는 분께는 크게', { door: true, note: '값을 적어 두기만 하고 글자는 그대로다' });
CALM('world', 'synk-world-app/world-learning-ui.mjs:329', { door: true, note: '값을 적어 두기만 하고 움직임은 그대로다' });
need('world', '도움 방식', 'help', 'choose', 'soft', 'synk-world-app/world-learning-ui.mjs:343', '「단계별로」면 답하기 전에 도움이 먼저 열린다', { now: true, shut: true, use: (v) => (typeof v === 'string' ? v : v > 0.5 ? 'step' : 'choose'), line: () => '도움을 먼저 열어 두었어요' });
need('world', '설명 길이', 'dive', 'standard', 'soft', 'synk-world-app/world-learning-ui.mjs:343', '짧게 보시는 분께는 짧게', { now: true, shut: true, use: (v) => (typeof v === 'string' ? v : v > 0.7 ? 'brief' : 'standard'), line: () => '설명을 짧게 해 두었어요' });
need('world', '연습 주제', 'topics', '급한 차례', 'seen', 'synk-world-app/world-learning-plan.mjs:57', '「더 배우고 싶어요」 하신 주제가 앞에 온다', { now: true, note: '지금은 학교 홈의 「오늘 권하는 일」 카드 제목과 까닭만 바뀐다. 관심 주제 열여섯은 받고도 쓰지 않는다', line: () => '좋아하시는 주제의 연습이에요' });
need('world', '시험일', 'exam', '묻는다', 'ask', 'synk-world-app/world-school-entry.mjs:402', 'LEVEL에서 고른 회차가 그대로 들어와 있다', { use: ahead, line: () => '정해 두신 시험날이에요' });
WORDS('world', '문형 상태', 'school-front/school-topik4.mjs:30', 'LEVEL에서 틀린 문형도 여기서 「다시 볼 것」으로 보인다');
need('world', '한글 물음', 'script', '묻는다', 'skip', 'synk-world-app/world-front-entry.mjs:180', '이미 답하셨으면 묻지 않는다', { line: reads('한글은 읽으시니 건너뛰었어요') });
need('world', '오늘 연습 길이', 'span', 10, 'seen', 'synk-world-app/world-learning-plan.mjs:99', '쓰시는 만큼으로 짜인다', { line: () => '늘 쓰시던 만큼으로 맞췄어요' });
need('world', '놀이 차례', 'again', '정해진 차례', 'seen', 'brand-opening/play-unlocks.mjs:46', '다시 하시는 분께는 하던 놀이가, 둘러보시는 분께는 새 놀이가 먼저', { use: (v) => (v > 0.6 ? '하던 것 먼저' : v < 0.4 ? '새것 먼저' : undefined), line: (f) => (f.value === '하던 것 먼저' ? '하던 놀이를 앞에 두었어요' : '안 해 본 놀이를 앞에 두었어요') });
need('world', '알림 시각', 'hour', 19, 'ask', 'synk-world-app/world-reminders.mjs:23', '늘 여시던 때와 가까운 시각으로 권한다', { use: (v) => (v > 1 ? near(opens(v)) : undefined), line: (f) => `늘 오시던 때와 가까운 ${BELLS[f.value]}로 맞춰 볼까요` });
FRIEND('world', '튜터', 'brand-opening/tutor-choice.mjs:1');

LANG('mock', 'topik-mock/src/app.mjs:63', { now: true, note: 'LEVEL 쪽의 단추로 건너올 때만' });
need('mock', '볼 시험', 'grade', 'TOPIK II 전체', 'ask', 'topik-mock/src/app.mjs:45', '1급을 가지신 분께는 TOPIK I을 먼저 권한다', { use: (v, me) => (v === 1 && !(me.course?.value.grade > 2) ? 'TOPIK I' : undefined), line: () => 'TOPIK I부터 골라 두었어요' }); // 2급은 TOPIK I의 끝이라 다음은 TOPIK II다
need('mock', '먼저 볼 영역', 'weak', '전체', 'ask', 'topik-mock/src/app.mjs:45', '시간이 없으면 약한 영역 하나만 볼 수 있게 권한다', { use: (v) => v[0], line: () => '지난번 아쉬웠던 영역이에요' });
SOUND('mock', '새 자리', { note: '듣기 영역은 소리가 필요하다고 먼저 말한다' });
CALM('mock', 'topik-mock/src/app.mjs:40');

LANG('expiry', 'topik-expiry/app.mjs:13', { now: true, note: 'LEVEL 쪽의 단추로 건너올 때만' });
CALM('expiry', 'topik-expiry/style.css:132');
need('expiry', '시험 본 나라', 'place', 'kr', 'soft', 'topik-expiry/app.mjs:14', '계신 곳이 골라져 있다', { line: () => '계신 곳으로 골라 두었어요' });

// 관용구는 한국어에 영어를 곁들인 글뿐이라 말을 고르는 자리가 없다. 몽골어 풀이가 생기는 날 LANG 한 줄을 더한다
WORDS('idiom', '오늘 세 문제', 'idiom-daily/core.mjs:34', '세 문제 가운데 하나는 지난번 놓친 말이 든 문장이다');
CALM('idiom', 'idiom-daily/app.js:8');
need('idiom', '문제의 급', 'course', '모두 같다', 'soft', 'idiom-daily/core.mjs:64', '읽을 수 있는 풀이로 나온다', { use: (v) => v.grade, quiet: '급을 들먹이지 않는다' });

// 이름 카드는 몽골어 글만 있다
CALM('name', '새 자리');
need('name', '이름 칸', 'name', '빈칸', 'soft', 'name-hangul-mn/app.mjs:391', '적어 두신 이름으로 열자마자 한글 표기가 보인다', { door: true, use: (v) => v.raw ?? v.ko, line: () => '적어 두신 이름이에요' });

LANG('h365', 'mongle-app/week.mjs:156');
need('h365', '시작하는 날', 'script', '첫째 날', 'ask', 'mongle-app/lib/course.mjs:25', '한글을 읽으시는 분께는 여덟째 날부터 권한다', { use: (v) => (v ? '여덟째 날' : undefined), line: () => '한글은 읽으시니 둘째 주부터 볼까요' });
FRIEND('h365', '함께할 친구', 'mongle-app/lib/course.mjs:19');
need('h365', '알림 시각', 'hour', '지금 시각', 'ask', 'mongle-app/week.mjs:1161', '늘 여시던 때로 권한다', { use: (v) => (v > 1 ? opens(v) * 60 : undefined), line: () => '늘 오시던 때로 맞춰 볼까요' }); // 하루를 분으로 센 값. 새벽에는 권하지 않는다
need('h365', '움직임', 'motion', '기기 설정', 'soft', 'mongle-app/lib/course.mjs:25', '줄여 두신 분께는 잔잔하게');
WORDS('h365', '골목 사람들의 부탁', '새 자리', '다른 앱에서 놓친 말이 이웃의 부탁에 섞여 돌아온다', { line: (f) => `${via(f)}놓치신 말로 부탁이 들어왔어요` });
need('h365', '이웃이 부르는 이름', 'name', '없음', 'seen', '새 자리', '이름 카드에서 고른 한글 이름으로 불린다', { use: (v) => v.ko, line: (f) => `${via(f)}정하신 이름으로 불러요`, glad: 2 });
SOUND('h365', '새 자리');
TODAY('h365', '새 자리', { now: false });

LANG('stage', 'hangul-stage/lang.mjs:7', { now: true });

// 놀이. 새 게임 넷은 mount(el, { deck, skin, lang, calm, mute, best }) 하나로 받는다
const G = 'synk-games/README.md';
const DECK = (id) => need(id, '어느 말로 열까', 'course', '첫 묶음', 'soft', `${G}:47`, '따로 열어도 지금 하시던 단원의 말로 시작한다', { use: (v) => v.deck, quiet: '배우시던 말이 나오는 것으로 충분하다' });
const HAND = (id, to, line) => need(id, '처음 권하는 손의 어려움', 'hard', '보통', 'ask', `${G}:70`, to, { use: (v, me) => (v > 0.7 && !light(me) ? '빠른 손' : undefined), line: () => line });
for (const id of ['beat', 'drive', 'kitchen', 'case']) { LANG(id, `${G}:45`); SOUND(id, `${G}:46`); CALM(id, `${G}:46`); DECK(id); TODAY(id, '새 자리', { now: false }); }
WORDS('beat', '갈리는 말', `${G}:61`, '2절에서 둘 가운데 골라 치는 자리에 놓치신 말이 온다');
WORDS('drive', '길잡이가 할 말', `${G}:61`, '놓치신 말로 다음 커브를 알려 준다');
WORDS('kitchen', '손님이 할 말', `${G}:61`, '공부에서 놓친 「-는 대로」가 「잔이 반쯤 차는 대로 주세요」로 나온다', { line: (f) => `${via(f)}놓치신 말로 주문이 들어왔어요` });
WORDS('case', '모을 낱말', `${G}:61`, '놓치신 말이 쪽지와 영수증에 섞여 있다');
PACE('beat', '맞았다고 치는 폭', `${G}:109`, '첫 곡부터 손에 맞는다');
PACE('drive', '길잡이가 말하는 때', `${G}:121`, '첫 커브부터 그분께 맞게 먼저 말해 준다');
PACE('kitchen', '손님이 기다리는 시간', '새 자리', '첫 손님부터 그분의 빠르기로 기다린다');
HAND('beat', '어려운 쪽을 고르시던 분께는 네 줄부터 권한다', '네 줄부터 해 볼까요');
HAND('drive', '어려운 쪽을 고르시던 분께는 빠른 차부터 권한다', '빠른 차부터 몰아 볼까요');
HAND('kitchen', '어려운 쪽을 고르시던 분께는 바쁜 밤부터 권한다', '바쁜 밤부터 열어 볼까요');
need('beat', '대답하는 방식', 'snag', '듣고 치기', 'soft', '새 자리', '소리 때문에 자주 막히셨으면 글자를 먼저 보여 준다', { use: (v) => (v[0] === 'audio' ? '글자 먼저' : undefined), line: () => '글자를 먼저 보여 드려요' });
FRIEND('drive', '옆자리 길잡이', `${G}:126`);
FRIEND('kitchen', '첫 손님', `${G}:139`);
const dish = (f) => (f.cell?.said ? '좋아한다고 하신 음식이에요' : `${via(f)}고르신 음식이에요`); // 두어 번 고르신 것을 좋아한다고 하셨다고 말하지 않는다
need('kitchen', '첫 메뉴', 'food', '떡볶이', 'seen', '새 자리', '서울 하루에서 좋아한다고 하신 음식을 첫 손님이 시킨다', { use: (v) => v[0], line: dish, glad: 2 });
need('kitchen', '손님이 시키지 않을 음식', 'never', [], 'skip', '새 자리', '늘 피하신다고 한 재료가 든 음식은 아무도 시키지 않는다', { quiet: '싫다고 하신 일을 다시 꺼내지 않는다' });
need('kitchen', '손님이 부르는 이름', 'name', '사장님', 'seen', '새 자리', '「사장님」 대신 한글 이름으로 불린다', { use: (v) => v.ko, line: (f) => `${via(f)}정하신 이름으로 불러요`, glad: 2 });
need('drive', '달릴 길', 'spots', ['남산과 한강'], 'seen', '새 자리', '서울 하루에서 가 보고 싶다고 한 동네를 차례로 달린다', { use: (v) => v.slice(0, 4), line: (f) => `${via(f)}담으신 동네예요`, glad: 3 });
need('case', '첫 사건', 'topics', '차례대로', 'seen', '새 자리', '좋아하시는 이야기의 사건부터 열린다', { use: (v) => v[0], line: () => '좋아하시는 이야기로 골랐어요' });
need('case', '사건의 길이', 'finish', '보통', 'seen', '새 자리', '중간에 나가시는 일이 잦으면 짧은 사건부터', { use: (v) => (v < 0.4 ? '짧은 사건' : undefined), line: () => '금방 끝나는 사건부터예요' });

// 옛 게임. 지금 되는 것만 적는다
LANG('snap', 'snap-words/app.mjs:21', { now: true });
SOUND('snap', 'snap-words/app.mjs:72', { now: true });
need('snap', '안내문 켜기', 'course', false, 'soft', 'snap-words/app.mjs:36', '3급부터는 사진 속 안내문도 읽게 된다', { now: true, note: '옛 학교에서 고른 목표 급을 받는다', use: (v) => v.grade >= 3, quiet: '급을 들먹이지 않는다' });

LANG('drama', 'drama/pilot/pilot.mjs:83', { now: true });
need('drama', '먼저 나올 인물', 'stars', '첫 회 차례', 'seen', '새 자리', '마음에 든다고 하신 인물의 장면부터 열린다', { use: (v) => v[0], line: () => '좋아하시는 분이 나오는 장면이에요', glad: 3 });
need('drama', '나오지 않을 인물', 'never', [], 'skip', '새 자리', '싫다고 하신 인물은 추천에 나오지 않는다', { quiet: '싫다고 하신 일을 다시 꺼내지 않는다' });
LANG('arrival', 'seoul-arrival/app.mjs:910', { now: true });
need('arrival', '부를 이름', 'name', '묻는다', 'ask', 'seoul-arrival/app.mjs:893', '명단에 한글 이름이 이미 적혀 있다', { use: (v) => v.ko, line: (f) => `${via(f)}정하신 이름이에요`, glad: 3 });
need('arrival', '떠나온 곳', 'place', '묻는다', 'ask', 'seoul-arrival/app.mjs:910', '한국 밖에 계신 분께는 그 나라가 먼저 보인다', { line: () => '계신 곳이에요' });

// 주문 폭주는 잔을 고르는 꼴이 이 게임뿐이라 다른 앱의 기록이 첫 문항에 닿지 않는다
TODAY('order', 'atlas/flow.js:191');

SOUND('slice', 'blank-slice/audio.mjs:15', { now: true, note: 'WORLD 안에서 열 때만' });
SKILL('slice', 'blank-slice/learning.mjs:69');
TODAY('slice', 'atlas/flow.js:191');

SKILL('rally', 'talk-rally/learning.mjs:39');
TODAY('rally', 'atlas/flow.js:191');

SKILL('rhythm', 'korean-rhythm/app.mjs:218');
TODAY('rhythm', 'atlas/flow.js:191');

SKILL('runner', 'korean-runner/learning.mjs:7');
TODAY('runner', 'atlas/flow.js:191');

SKILL('racing', 'korean-racing/personalization.js:182');
TODAY('racing', 'atlas/flow.js:191');

SOUND('subway', 'subway-rush/audio.mjs:5', { now: true });
need('subway', '첫 급', 'course', 'basic', 'soft', 'subway-rush/level.mjs:4', '3급부터는 붐비는 시간으로 시작한다', { now: true, note: '옛 학교에서 고른 목표 급을 받는다', use: (v) => (v.grade >= 3 ? 'busy' : 'basic'), quiet: '급을 들먹이지 않는다' });

LANG('board', 'board-decode/app.mjs:15', { now: true });
SOUND('board', 'board-decode/app.mjs:24', { now: true });
CALM('board', 'board-decode/app.mjs:25', { now: true });
SKILL('entry', 'entry-check/learning.mjs:82');
TODAY('entry', 'atlas/flow.js:191');
need('hub', '권할 놀이', 'again', '정해진 차례', 'seen', 'learning-hub/app.js:5', '하던 것과 새것 가운데 그분께 맞는 쪽을 먼저 권한다', { use: (v) => (v > 0.6 ? '하던 것' : v < 0.4 ? '새것' : undefined), line: () => '고르시던 대로 골랐어요' });
need('town', '마을의 권유', 'topics', '정해진 차례', 'seen', 'synk-town/core.mjs:662', '「네, 먼저 보여 주세요」 하신 갈래가 정말 먼저 온다', { use: (v) => v[0], line: () => '좋아하시는 이야기부터예요' });
need('town', '언어 단계', 'course', 'L1', 'soft', 'synk-town/core.mjs:521', '이웃이 알아들을 만큼으로 말한다', { now: 'skill', note: '지금은 푸신 문항을 보고 L1에서 L4까지 권한다(synk-world-app/world-town-check.mjs:109)', use: (v) => ['L1', 'L1', 'L1', 'L2', 'L3', 'L4', 'L4'][v.grade], quiet: '급을 들먹이지 않는다' }); // 배우시는 급보다 한 단계 아래라야 알아들으신다
FRIEND('town', '말을 거는 친구', 'synk-town/day-ask.mjs:21', { now: true, note: '같은 기기에서 옛 LEVEL의 튜터를 따른다' });
WORDS('town', '차 주문', 'synk-town/town/activities/tea-order.mjs:97', '놓치신 말로 이웃이 차를 시킨다');
need('town', '덜 보일 이웃', 'never', [], 'skip', 'synk-town/core.mjs:662', '싫다고 하신 것은 먼저 찾아오지 않는다', { quiet: '싫다고 하신 일을 다시 꺼내지 않는다' });

// 여행과 유학과 일터
need('travel', '가는 날', 'trip', '오늘', 'ask', 'path-travel/planner-storage.mjs:227', '서울에서 보낼 날이 골라져 있다', { line: () => '정해 두신 날로 맞췄어요', glad: 2 });
need('travel', '하고 싶은 것', 'topics', '빈 고르기', 'ask', 'path-travel/planner-ui.mjs:28', '좋아하시는 것이 먼저 골라져 있다', { use: (v) => v.slice(0, 3), line: () => '좋아하시는 것으로 골라 두었어요', glad: 2 });
// 아래 넷은 새로 짓는 서울 하루의 물음이다. 한국어뿐이라 말을 고르는 자리는 없다
need('travel', '먹고 싶은 것', 'food', '빈 고르기', 'ask', '새 자리', '부엌에서 마음에 든다고 하신 음식이 먼저 골라져 있다', { use: (v) => v.slice(0, 2), line: dish, glad: 2 });
need('travel', '분위기와 걷는 정도', 'taste', '빈 고르기', 'ask', '새 자리', '조용한 곳이 좋으신지, 걷는 것이 좋으신지가 골라져 있다', { line: () => '좋아하신다고 한 쪽으로 골라 두었어요' });
need('travel', '시작하는 동네', 'spots', '빈 고르기', 'ask', '새 자리', '드라마에서 담으신 골목, 경주에서 담으신 길에서 하루가 시작된다', { use: (v) => v[0], line: (f) => `${via(f)}담으신 동네예요`, glad: 3 });
need('travel', '하루에 붙는 이름', 'name', '이름 없이', 'seen', '새 자리', '저장하는 사진 한 장에 「사라의 서울 하루」라고 적힌다', { use: (v) => v.ko, line: (f) => `${via(f)}정하신 이름이에요`, glad: 2 });
need('travel', '늘 피하시는 것', 'never', [], 'skip', 'path-travel/planner-ui.mjs:334', '싫다고 하신 곳은 처음부터 빠져 있다', { quiet: '싫다고 하신 일을 다시 꺼내지 않는다' });
LANG('path', 'path-app/app.mjs:587');
CALM('path', 'path-app/app.mjs:149');
need('path', '첫 목표', 'aim', '고르기', 'ask', 'path-app/app.mjs:1415', '유학이나 취업으로 오신 분께는 그 화면이 바로 열린다', { line: (f) => `${via(f)}고르신 목표예요`, glad: 2 });
need('path', '한국어 급수', 'grade', '없음', 'ask', 'path-app/study-ui.mjs:177', '아는 급수로 갈 수 있는 과정이 바로 보인다', { line: (f) => (f.value ? `${f.value}급으로 찾아보았어요` : '급수 없이 갈 수 있는 과정부터 찾아보았어요'), glad: 2 });
need('path', '준비한 돈', 'fund', '빈칸', 'ask', 'path-app/study-ui.mjs:371', '비용 확인에서 적은 돈이 들어와 있다', { line: (f) => `${via(f)}적으신 값이에요` });
need('path', '한국에 들어가는 날', 'trip', '빈칸', 'ask', 'path-app/settle-90d-ui.mjs:77', '정해 두신 날이 들어와 있어 첫 90일 할 일이 바로 짜인다', { use: (v, me) => (me.place?.value === 'kr' ? undefined : v), line: () => '정해 두신 날로 맞췄어요', glad: 2 });
need('path', '성적이 나오는 날', 'exam', '빈칸', 'seen', '새 자리', '보실 시험의 성적 발표일이 대학 마감 옆에 함께 놓인다', { use: (v) => results[v], line: () => '시험 성적이 나오는 날이에요', glad: 2, note: '회차 달력(play-common/topik-calendar.json)에 발표일이 이미 있다' });
need('path', '서류를 낼 나라', 'place', '몽골', 'ask', 'path-app/app.mjs:620', '계신 곳의 서류가 먼저 보인다', { line: () => '계신 곳에 맞춘 서류예요' });
need('path', '일자리 사다리의 급수', 'grade', '빈칸', 'ask', 'path-app/career-ladder-app.mjs:8', '같은 앱에서 또 묻지 않는다', { line: (f) => `${f.value ? `${f.value}급` : '급수 없음'}으로 넣어 두었어요` });
LANG('cost', 'study-cost-check/app.js:25');
CALM('cost', 'study-cost-check/style.css:428');
need('cost', '한국어 급수', 'grade', '고르기', 'ask', 'study-cost-check/app.js:191', '아는 급수가 골라져 있다', { line: (f) => `${f.value ? `${f.value}급` : '급수 없음'}으로 골라 두었어요` });
need('cost', '어떤 과정', 'aim', '고르기', 'ask', 'study-cost-check/app.js:184', '정하신 목표의 과정이 골라져 있다', { line: (f) => `${via(f)}고르신 목표예요` });
LANG('desk6', 'path-vr-shared/app_hint_lang.mjs:13');
SOUND('desk6', 'path-vr-shared/workplace_app.mjs:641');
need('desk6', '오늘의 일터', 'topics', '날마다 돌아가며', 'seen', 'path-vr-hub/daily_mission.mjs:223', '요리를 좋아하시는 분께는 카페부터 열린다', { use: (v) => v[0], line: () => '좋아하시는 쪽의 일터부터예요' });
PACE('desk6', '손님이 기다리는 시간', 'path-vr-shared/desk_state.mjs:414', '첫 손님부터 그분의 빠르기로 기다린다');
DIVE('desk6', '새 자리', '설명 없이 첫 손님부터 만난다');
need('interview', '과정과 급수', 'grade', '고르기', 'ask', 'path-app/app.mjs:1311', '유학 앱에서 고른 값으로 물음이 준비된다', { now: true, line: () => '급수에 맞춘 물음이에요' });

// 쉼과 챙김, 들어오는 곳
need('calm', '첫 장면', 'easy', '시각대로', 'soft', 'synk-calm/calm.mjs:287', '가볍게 보내고 싶다고 하신 날은 가장 짧은 쉼부터', { door: true, use: (v) => (v ? 'reset' : undefined), quiet: '힘드시냐고 되묻지 않는다' });
need('calm', '길이', 'span', 3, 'soft', 'synk-calm/core/protocols.mjs:76', '늘 쓰시는 만큼의 길이가 골라져 있다', { use: (v) => (v <= 3 ? 3 : v <= 6 ? 5 : 10), line: () => '늘 쓰시던 만큼으로 골라 두었어요' });
CALM('calm', '새 자리');
need('calm', '첫 줄', 'exam', '늘 같은 줄', 'seen', '새 자리', '시험 전날에는 「내일 시험이시죠」로 열리고 3분짜리가 골라져 있다', { use: (v, me, now) => (days(v, now) === 1 ? '내일 시험이시죠' : undefined), quiet: '첫 줄이 곧 까닭이다' });
need('care', '글자 크기', 'text', 'standard', 'soft', '새 자리', '크게 보시는 분께는 크게');
LANG('me', '새 자리');
need('me', '부르는 이름', 'name', '가입한 이름', 'soft', '새 자리', '고르신 한글 이름으로 맞이한다', { use: (v) => v.ko, quiet: '이름은 부르는 것으로 충분하다' });
need('me', '맞이하는 친구', 'friend', '고르지 않음', 'soft', '새 자리', '고르신 친구가 맞이한다', { quiet: '친구가 나와 있으므로 말을 덧붙이지 않는다' });
need('me', '닮은 친구', 'scene', '아직 없음', 'seen', '새 자리', '요즘 하신 일 하나를 말하고, 그 일을 닮은 친구를 보여 드린다', { floor: 0, use: (v) => scenes[v], quiet: '하신 일이 곧 까닭이다' }); // 한 번이어도 하신 일은 사실이라 문턱을 두지 않는다
LANG('reserve', 'synk-reserve/src/app.js:33');
CALM('reserve', 'synk-reserve/src/app.js:166');
need('reserve', '먼저 권할 앱', 'grade', '두 가지를 묻는다', 'skip', 'synk-reserve/src/app.js:144', '아는 것이 있으면 묻지 않고 앱 하나를 권한다', { line: () => '지금 급수에 맞춰 골랐어요' });

// 일
need('check', '첫 물음', 'job', '묻는다', 'ask', 'boss-diagnosis/data.mjs:105', '하시는 일이 골라져 있어 둘째 물음부터 시작한다', { line: () => '하시는 일로 골라 두었어요' });
need('quote', '업종', 'job', '고르기', 'ask', 'studio-fit/handoff.mjs:34', '진단에서 고른 업종이 들어와 있다', { now: true, line: trade });
// 진단의 예산은 칸이 넓어서 하시는 일까지 보아야 상품이 정해진다(boss-diagnosis/data.mjs:385). 견적과 의뢰서에서 고르신 상품은 그대로 옮긴다
const WIDE = { small: 'short', 'small brand': 'small', 'film team': 'campaign', 'film school': 'campaign' };
const priced = (id) => (v, { budget, job } = {}) => { const to = (!budget?.by || budget.by.check) && (WIDE[`${budget?.value} ${job?.value}`] ?? WIDE[budget?.value]); return to ? dialects.budget[id].find((p) => p[0] === to)[1] : v; };
need('quote', '예산', 'budget', '고르기', 'ask', 'studio-fit/handoff.mjs:36', '진단에서 고른 예산이 들어와 있다', { now: true, use: priced('quote'), line: (f) => `${via(f)}고르신 예산이에요` });
need('pulse', '업종', 'job', '빈칸', 'ask', '[회사]/public/pulse-app/request-data.mjs:478', '견적에서 고른 업종이 들어와 있다', { now: true, line: trade });
need('pulse', '예산', 'budget', '빈칸', 'ask', '[회사]/public/pulse-app/request-data.mjs:478', '견적에서 고른 상품이 들어와 있다', { now: true, use: priced('pulse'), line: (f) => `${via(f)}고르신 예산이에요` });
need('pulse', '영상의 결', 'look', '빈칸', 'ask', '[회사]/public/pulse-app/request-data.mjs:478', '견적에서 고른 결이 들어와 있다', { now: true, use: (v) => v[0], line: (f) => `${via(f)}고르신 결이에요` });
need('pulse', '가게와 말투', 'shop', '빈칸', 'ask', '[회사]/pulse-requests.mjs:274', '둘째 의뢰부터는 새로 적을 것이 이번에 바뀐 것뿐이다', { line: () => '적어 두신 가게 이야기예요', glad: 3 });
need('task', '하는 일', 'job', '고르기', 'ask', 'ai-one-task/core.mjs:35', '진단에서 고른 일로 바로 열린다', { now: true, line: () => '하시는 일이에요' });
need('task', '먼저 할 일', 'chore', '고르기', 'ask', 'ai-one-task/core.mjs:35', '힘들다고 하신 일이 먼저 보인다', { now: true, use: (v) => v[0], line: (f) => chore(f, '부터예요'), glad: 2 });
need('task', '가게와 말투', 'shop', '빈칸', 'ask', 'ai-one-task/data.mjs:116', '가게 이름과 말투가 들어와 있다', { line: () => '적어 두신 가게 이야기예요' });
need('homework', '이레 동안 할 일', 'chore', '고르기', 'ask', 'ai-one-task/core.mjs:35', '내 일 하나에서 고른 일이 이어진다', { now: true, use: (v) => v[0], line: (f) => chore(f, '이에요') });
need('office', '가게 이야기', 'shop', '빈칸', 'ask', '새 자리', '한 번 적은 가게 한 장이 그대로 들어와 있다', { line: () => '적어 두신 가게 이야기예요' });
need('coach', '가게 종류', 'shop', '고르기', 'ask', '새 자리', '업무실에 적은 업종으로 예시가 바뀐다', { use: (v) => v.industry, line: () => '적어 두신 업종에 맞춘 예시예요' });
need('manual', '직무', 'job', '소상공인', 'ask', 'synk-ai-manual/src/manual.js:519', '하시는 일의 실습부터 열린다', { line: () => '하시는 일로 열어 두었어요' });
need('manual', '가게 이름', 'shop', '실습마다 묻는다', 'soft', 'synk-ai-manual/src/manual.js:501', '열여섯 실습에서 가게 이름을 한 번만 적는다', { use: (v) => v.shop, line: () => '적어 두신 가게 이름이에요' });
need('lecture', '듣는 분', 'job', '고르기', 'ask', 'shift-lectures/data.mjs:8', '기관인지 가게인지 골라져 있다', { line: () => '하시는 일로 골라 두었어요' });
need('solio', '먼저 보여 드릴 일', 'chore', '정해진 차례', 'seen', '새 자리', '힘들다고 하신 일을 하는 모습부터 보인다', { now: true, use: (v) => v[0], line: (f) => chore(f, '부터 보여 드려요'), glad: 2 });
need('solio', '내 가게로 바꿔 보기', 'shop', '예시 가게', 'ask', '새 자리', '예시 대신 내 가게로 열린다', { line: () => '적어 두신 가게로 열었어요', glad: 3 });
LANG('solio', '새 자리');
CALM('solio', 'desktop/renderer/launcher.mjs:161', { door: true, note: '이 PC에서 고른 값만 듣는다' });
need('solio', '글자 크기', 'text', 'standard', 'soft', '새 자리', '크게 보시는 분께는 크게');

export const needs = rows;

/* ── 언제 무엇을 권하나 ── */

const call = (id, axis, weight, when, line, why) => ({ app: id, axis, weight, when, line, why });
const has = (...ks) => (v) => ks.find((k) => v.includes(k));
const ABROAD = ['study', 'degree', 'language']; // 유학은 대학 입학과 어학연수를 아우른다
const night = (now) => new Date(now).getHours() >= 18;
const on = (app) => (v) => v.deck?.startsWith(`${app}-`);
const DISH = Object.fromEntries(dialects.food.kitchen);
const FIRST = 9; // 다른 까닭이 아무리 모여도 맨 앞에 오는 것. 시험 전날 저녁과 시험 날과 성적이 나오는 날의 한 줄뿐이다
const list = [
  call('kitchen', 'words', 3, (v) => stuck(v)?.length, (v, n) => (n > 1 ? `놓치신 말 ${n}개로 손님이 와요` : '놓치신 말로 손님이 와요'), '놓친 말이 있을 때'),
  call('level', 'exam', 3, (v, me, now) => days(v, now) <= 60 && days(v, now) > 1 && days(v, now), (v, n) => `시험까지 ${n}일이에요`, '시험이 두 달 안일 때'),
  call('level', 'exam', FIRST, (v, me, now) => days(v, now) === 1 && !night(now), () => '내일 시험이시죠. 가볍게 훑어보고 일찍 쉬어요', '시험 전날 낮'),
  call('level', 'exam', FIRST, (v, me, now) => days(v, now) === 0 && !night(now), () => '오늘 시험이시죠. 신분증만 챙기세요', '시험 날 아침과 낮. 문제는 내지 않는다'),
  call('level', 'exam', FIRST, (v, me, now) => results[v] && days(results[v], now) === 0 && !(me.grade && new Date(me.grade.at).toDateString() === new Date(now).toDateString()), () => '오늘 성적이 나와요. 몇 급인지 알려 주세요', '성적이 나오는 날. 급수를 말씀하셨으면 그만 여쭌다'),
  call('level', 'course', 0.8, on('level'), () => '하시던 데서 이어서 해요', '하시던 단원이 있을 때'),
  call('level', 'words', 1.5, (v) => (stuck(v)?.length ?? 0) >= 3 && stuck(v).length, (v, n) => `다시 볼 말이 ${n}개 모였어요`, '놓친 말이 셋 넘게 모였을 때'),
  call('mock', 'exam', 2.5, (v, me, now) => days(v, now) <= 21 && days(v, now) >= 3, () => '시험 전에 한 번 통째로 풀어 볼 때예요', '시험이 사흘에서 세 주 사이일 때'),
  call('idiom', 'span', 1, (v) => v <= 3, () => '3분이면 세 문제가 끝나요', '한 번에 3분쯤 쓰실 때'),
  call('h365', 'course', 0.8, on('hangul'), () => '하시던 데서 이어서 해요', '하시던 단원이 있을 때'),
  call('h365', 'script', 3, (v) => v === false, () => '글자를 만들면 불이 켜져요', '한글을 아직 못 읽으실 때'),
  call('name', 'script', 2, (v) => v === false, () => '내 이름부터 한글로 써 봐요', '한글을 아직 못 읽으실 때'),
  call('arrival', 'trip', 3, (v, me, now) => me.place?.value !== 'kr' && days(v, now) <= 14 && days(v, now), (v, n) => `서울에서 보내실 날까지 ${n}일이에요`, '서울에서 보낼 날이 두 주 안이고 한국에 살지 않으실 때'),
  call('travel', 'trip', 2.5, (v, me, now) => !me.spots && days(v, now) <= 90 && days(v, now), (v, n) => `서울에서 보낼 하루를 짜 둘까요, ${n}일 남았어요`, '서울에서 보낼 날이 석 달 안이고 담아 두신 곳이 없을 때'),
  call('travel', 'trip', 2, (v, me, now) => me.spots && days(v, now) <= 90 && days(v, now) > 0 && [me.spots.value.length, days(v, now)], (v, [k, n]) => `담아 두신 곳이 ${k}곳이에요. 가시는 날까지 ${n}일 남았어요`, '담아 두신 곳이 있고 서울에서 보낼 날이 석 달 안일 때'),
  call('travel', 'trip', 3.6, (v, me, now) => days(v, now) === 0 && (me.spots?.value ?? ['']), (v, [first]) => (first ? `오늘은 ${first}부터 가 볼까요` : '오늘 서울 하루를 바로 짜 드려요'), '서울에서 보내시는 그날'),
  call('travel', 'topics', 1, has('travel-planning', 'travel-food', 'travel-stay', 'photography', 'nature'), () => '좋아하시는 것으로 서울 하루를 짜 드려요', '여행이나 사진이나 산책을 좋아하실 때'),
  call('drama', 'stars', 2.5, (v) => v[0], (v, who) => `${who} 나오는 이야기가 있어요`, '좋아하는 인물이 있을 때'),
  call('beat', 'topics', 1.5, has('music'), () => '치는 만큼 노래가 불려요', '음악을 좋아하실 때'),
  call('drive', 'trip', 1.5, (v, me, now) => days(v, now) <= 30, () => '한국어를 들으며 서울 밤길을 달려요', '서울에서 보낼 날이 한 달 안일 때'),
  call('case', 'topics', 1.5, has('reading-books', 'games'), () => '쪽지를 읽고 무슨 일이 있었는지 풀어요', '책이나 게임을 좋아하실 때'),
  call('kitchen', 'topics', 1.5, has('cooking', 'travel-food'), () => '손님이 말하는 대로 요리해요', '요리나 먹을거리를 좋아하실 때'),
  call('kitchen', 'food', 1.5, (v) => DISH[v.find((k) => DISH[k])], (v, name) => `${name} 시키는 손님이 있어요`, '부엌에 있는 음식을 좋아하실 때'),
  call('kitchen', 'hard', 1.5, (v, me) => v > 0.7 && !light(me), () => '손님이 몰려드는 밤이 있어요', '어려운 쪽을 고르시고, 오늘은 가볍게라고 하지 않으셨을 때'),
  call('drive', 'again', 1, (v) => v > 0.7, () => '지난번의 나와 다시 달려요', '했던 것을 다시 하실 때'),
  call('town', 'together', 1.5, (v) => v > 0.6, () => '이웃과 함께하는 마을이 있어요', '함께하는 쪽을 고르실 때'),
  call('calm', 'easy', 3, (v) => v === true, () => '3분만 쉬어 가요', '오늘은 가볍게라고 하셨을 때'),
  call('calm', 'exam', FIRST, (v, me, now) => days(v, now) === 1 && night(now), () => '내일 시험이시죠. 3분만 쉬고 주무세요', '시험 전날 저녁'),
  call('calm', 'exam', FIRST, (v, me, now) => days(v, now) === 0 && night(now), () => '오늘 시험 보시느라 애쓰셨어요. 푹 쉬세요', '시험 날 저녁'),
  call('calm', 'hour', 1, (v) => Number(v) === 7 || Number(v) === 0, () => '자기 전 3분짜리가 있어요', '밤 아홉 시부터 새벽 세 시 사이에 주로 여실 때'),
  call('path', 'aim', 2.5, (v) => ABROAD.includes(v), () => '갈 수 있는 과정을 볼 수 있어요', '유학이 목표일 때'),
  call('path', 'aim', 2.5, (v) => v === 'work', () => '한국에서 할 수 있는 일자리를 볼 수 있어요', '취업이 목표일 때'),
  call('cost', 'aim', 2, (v) => ABROAD.includes(v), () => '유학 비용을 2분 만에 셈해 드려요', '유학이 목표일 때'),
  call('desk6', 'aim', 2, (v) => v === 'work', () => '한국 일터를 하루 먼저 살아 봐요', '취업이 목표일 때'),
  call('task', 'chore', 2.5, (v) => v[0], (v, n, cell) => chore({ cell }, '부터 해 봐요'), '힘든 일을 고르셨을 때'),
  call('quote', 'chore', 2, has('ad', 'growth'), () => '광고 견적을 1분 만에 보여 드려요', '홍보가 힘드실 때'),
  call('solio', 'chore', 2, has('routine', 'reply'), () => '답장과 예약을 대신 챙기는 모습을 보여 드려요', '답장이나 반복되는 일이 힘드실 때'),
  call('pulse', 'look', 2.5, (v) => v[0], () => '고르신 결로 의뢰서가 준비돼 있어요', '견적을 마치셨을 때'),
  call('lecture', 'job', 1, (v) => v === 'team' || v === 'school', () => '팀이 함께 듣는 수업이 있어요', '기관이나 학교에서 오셨을 때'),
];
// 시험 전날 저녁부터 시험 날까지는 시험에 관한 한 줄 말고는 공부도 놀이도 권하지 않는다
const hush = (me, now) => { const d = me.exam ? days(me.exam.value, now) : 9; return d === 0 || (d === 1 && night(now)); };
export const calls = list.map((c) => (c.axis !== 'exam' && ['study', 'play'].includes(kind[c.app]) ? { ...c, when: (v, me, now) => !hush(me, now) && c.when(v, me, now) } : c));

/* ── 다리의 첫 믿음. 사람이 정한 추정이고 되돌리심이 고친다 ── */

export const bridges = {
  'span|*|*': { good: 4, bad: 1 }, 'finish|*|*': { good: 4, bad: 1 }, 'hour|*|*': { good: 4, bad: 1 }, 'gone|*|*': { good: 4, bad: 1 },
  'dive|*|*': { good: 3, bad: 1 }, 'hard|*|*': { good: 3, bad: 1 }, 'help|*|*': { good: 3, bad: 1 }, 'topics|*|*': { good: 4, bad: 1 }, 'food|*|*': { good: 4, bad: 1 }, 'taste|*|*': { good: 4, bad: 1 }, 'stars|*|*': { good: 4, bad: 1 }, 'spots|*|*': { good: 4, bad: 1 }, 'chore|*|*': { good: 4, bad: 1 },
  'again|*|*': { good: 2, bad: 1 }, 'together|*|*': { good: 2, bad: 1 }, 'snag|*|*': { good: 2, bad: 1 },
  'pace|play|play': { good: 3, bad: 1 }, 'pace|trip|play': { good: 3, bad: 1 }, 'pace|play|trip': { good: 3, bad: 1 }, 'pace|*|*': { good: 2, bad: 2 }, // 공부의 빠르기가 놀이의 빠르기인지는 모른다
};

// 옛 칸의 말이 기기 언어와 같으면 고르신 것으로 치지 않는다. 주소에 붙어 따라온 말도 같은 칸에 남아 가릴 수 없고, 어차피 그 말로 열린다
export const given = { lang: (v, { device } = {}) => v === device };

export const tables = { kind, apps, axes, needs, calls, bridges, dialects, inside, given };
