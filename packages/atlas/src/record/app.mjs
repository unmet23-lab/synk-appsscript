// 한 체험의 몫(미리 서울 기록 약속 개정안 5-2 — docs/디자인/몽글앱_1년설계_20261207/기록약속_개정안_20261209.md). 체험 표시(app 칸)를 켠
// 게임의 목록과, 사건 하나가 어느 체험의 몫인지 가르는 규칙을 이 파일 하나에 둔다. 손님 저장소의 이 앱만 비우기(log.mjs clearApp), 올리기
// 문(coach/sync.mjs), 다른 체험의 손님 기록 옮기기(log.mjs guestUpload)가 모두 이것을 쓴다. 계정 잇기 묶음의 서버도 같은 규칙을 쓴다(5-7).
//   뿌리: app이 그 게임인 사건, 그리고 app이 없는 옛 사건 가운데 그 게임에 속한 것 — 문항 열쇠가 「<게임>.」으로 시작하는 제시, 판 번호의
//         게임(gameOfSet)이 그 게임인 사건, experienceId가 「<게임>.set」인 판 결정과 마침.
//   자손: 부모 칸(parentOf)을 따라 뿌리에 닿는 사건은 끝까지 같은 몫이다. 부모는 넘겨받은 묶음 밖에서도 찾는다(find).
//   책(계정 잇기 설계 D5 — docs/디자인/몽글앱_계정잇기_20261218/README.md): 손님 저장소의 이 앱 사건 줄에는 책 이름(book)이 있다(사건 자체에는
//         없어 서버로 가지 않는다). 이름이 없는 줄(옛 기록 · 옛 엔진이 단 자손)은 부모 사슬에서 처음 만나는 이름이고, 사슬에도 없으면 지금 손님
//         책의 것이다. 이 앱 옮김 표지 { kind: 'app-mark', mark: 'moved', app, id, account, revision, gen, book, at }가 있는 책의 사건은 그
//         표지의 계정 몫이다 — 손님 보기에 접지 않고 손님 비우기가 지우지 않는다(log.mjs).
// 의존이 없는 잎 파일(사건 칸 이름과 판 번호 읽기만)이라 unit 시험이 부른다.
import { gameOfSet } from '../coach/set-id.mjs';
import { APP_DOOR, parentOf } from './events.mjs';

// 체험 표시를 켠 게임 — 코치의 appTag는 이 목록의 게임만 켠다(coach/index.mjs). 처음에는 미리 서울 하나다.
export const TAGGED_APPS = Object.freeze(['mongle-app']);

// 부모 사슬의 깊이 상한 — 지금 사슬은 제외 → 응답 → 마침 → 결정의 넷이 가장 길다. 망가진 저장소의 고리에서 멈추게 넉넉히 둔다.
const DEPTH = 8;

// 표시 없는 옛 사건이 그 게임에 속하나(뿌리의 옛 갈래).
function untaggedOf(event, app) {
  if (typeof event.itemKey === 'string' && event.itemKey.startsWith(`${app}.`)) return true;
  if (typeof event.setId === 'string' && gameOfSet(event.setId) === app) return true;
  return event.experienceId === `${app}.set`;
}

// 사건 하나가 그 자리에서 뿌리인 체험 — 표시가 있으면 그 표시(목록 밖이면 null), 없으면 옛 갈래로 목록의 게임을 찾는다.
export function rootApp(event) {
  if (!event || typeof event !== 'object') return null;
  if (typeof event.app === 'string') return TAGGED_APPS.includes(event.app) ? event.app : null;
  return TAGGED_APPS.find(app => untaggedOf(event, app)) ?? null;
}

// 부모 사슬을 위로 따라가며 사건마다 fn(사건)을 부른다 — 사건 자신부터, 찾지 못하는 부모에서 멈춘다.
function walk(event, find, fn) {
  let current = event;
  for (let depth = 0; current && depth < DEPTH; depth += 1) {
    fn(current);
    const up = parentOf(current);
    current = up == null ? null : (find(up) ?? null);
  }
}

// 사건의 몫 — 그 사건이 속한 체험(목록의 게임) 또는 null. 사슬에서 가장 위의 뿌리를 따른다: 다른 체험의 코치가 이 앱의 사건을 겨눠 남긴
// 제외는 그 코치의 표시가 있어도 겨눈 사건의 몫이다(비운 뒤 부모 없는 제외가 남지 않게).
export function appOf(event, find = () => null) {
  let app = null;
  walk(event, find, current => {
    app = rootApp(current) ?? app;
  });
  return app;
}

// 올리기 문(5-2) — 'never': 표시 없는 옛 몫(체험 표시를 켠 게임의 표시 없는 뿌리)과 그 자손. 기기 안의 근거로만 쓰고 서버로 보내지 않는다.
// 'app': 사슬에 app 칸이 실린 사건 — 서버가 받기 답에 받는 문(events.mjs APP_DOOR)을 알린 뒤에만 보낸다. null: 언제나 보낸다(지금과 같다).
export function uploadGate(event, find = () => null) {
  let legacy = false;
  let tagged = false;
  walk(event, find, current => {
    if (typeof current.app === 'string') tagged = true;
    else if (TAGGED_APPS.some(app => untaggedOf(current, app))) legacy = true;
  });
  if (legacy) return 'never';
  return tagged ? 'app' : null;
}

// 포트가 읽은 줄(rows — { key, value })에서 그 앱의 몫을 고른다(5-2 이 앱만 비우기). 같은 트랜잭션이 읽은 줄 안에서만 부모를 찾는다 — 고른
// 뒤 다른 탭이 단 답이 빠지지 않게(log.mjs의 movedRows와 같은 짜임). skip(줄 값)이 참인 줄은 고르지 않는다(옮긴 책의 몫 — 아래 bookIndex).
// { drop: 열쇠들, events: 지울 사건들 }.
export function appRows(rows, app, skip = null) {
  const byId = new Map();
  for (const { value } of rows) if (value?.kind === 'event') byId.set(value.event.id, value.event);
  const find = id => byId.get(id);
  const drop = [];
  const events = [];
  for (const { key, value } of rows) {
    if (value?.kind !== 'event' || appOf(value.event, find) !== app || skip?.(value)) continue;
    drop.push(key);
    events.push(value.event);
  }
  return { drop, events };
}

// 받는 문을 연 받기 답인가(올리기 문 · 올리기 몸의 apps · 옮긴 책 넣기가 기댄다).
export const opensApps = accepts => Array.isArray(accepts) && accepts.includes(APP_DOOR);

// 이 앱 옮김 표지인가 — 꼴이 틀린 것은 표지로 치지 않는다(옛 엔진처럼 건너뛴다).
export const isAppMark = value =>
  value?.kind === 'app-mark' &&
  value.mark === 'moved' &&
  TAGGED_APPS.includes(value.app) &&
  typeof value.book === 'string' &&
  value.book !== '';
export const bookKey = (app, book) => `${app}\n${book}`;

// 사건 줄(줄 값이나 든 항목 — { event, book?, app? })에서 부모 사슬(find — 같은 꼴을 돌려준다)을 따라 처음 만나는 줄 칸(pick이 null 아닌 값을
// 내는 줄).
function rowField(entry, find, pick) {
  let current = entry;
  for (let depth = 0; current && depth < DEPTH; depth += 1) {
    const found = pick(current);
    if (found != null) return found;
    const up = parentOf(current.event);
    current = up == null ? null : (find(up) ?? null);
  }
  return null;
}

// 사건 줄의 책 이름 — 자기 이름, 없으면 부모 사슬에서 처음 만나는 이름, 그것도 없으면 null(지금 손님 책).
export const bookIn = (entry, find) =>
  rowField(entry, find, row => (typeof row.book === 'string' && row.book !== '' ? row.book : null));

// 사건 줄의 앱 — 사건 사슬의 몫(appOf). 사슬이 끊겨 모르면 줄에 적힌 앱이다: 옮긴 책의 사본을 지우는 트랜잭션이 부모를 잃는 자손 줄에 책 이름과
// 함께 적는다(log.mjs dropCopies · 6-GA6) — 부모가 지워진 뒤에도 그 자손이 어느 앱 · 어느 책의 몫인지 남아 넣기와 손님 비우기가 가른다.
export const rowApp = (entry, find) =>
  appOf(entry.event, id => find(id)?.event) ??
  rowField(entry, find, row => (TAGGED_APPS.includes(row.app) ? row.app : null));

// 포트가 읽은 줄에서 옮김 표지와 옮긴 책의 몫을 가른다 — 같은 트랜잭션이 읽은 줄 안에서만(appRows와 같은 짜임). away(줄 값)는 그 사건 줄이
// 옮긴 책의 몫인가.
export function bookIndex(rows) {
  const byId = new Map();
  const marks = [];
  for (const { key, value } of rows) {
    if (value?.kind === 'event' && value.event) byId.set(value.event.id, value);
    else if (isAppMark(value)) marks.push({ ...value, key });
  }
  const moved = new Set(marks.map(mark => bookKey(mark.app, mark.book)));
  const findRow = id => byId.get(id);
  const findEvent = id => byId.get(id)?.event;
  const away = value => {
    if (!moved.size) return false;
    const app = rowApp(value, findRow);
    const book = app == null ? null : bookIn(value, findRow);
    return book != null && moved.has(bookKey(app, book));
  };
  return { marks, findRow, findEvent, away };
}
