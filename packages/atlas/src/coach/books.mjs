// 손님 책과 계정 잇기(계정 잇기 설계 D5 · D7 — docs/디자인/몽글앱_계정잇기_20261218/README.md 5절). 체험 표시 게임(record/app.mjs
// TAGGED_APPS)의 손님 기록은 책 이름으로 가른다 — 이 앱 옮김 표지가 있는 책의 사건은 그 표지의 계정 몫이다(기록부 log.mjs).
//   readBooks: 꼬리를 읽고 지금 손님 책과 표지마다의 사건 수 · 마지막 번호(요약과 결정 전 다시 확인).
//   markBook: 옮김 표지 쓰기(옮기기 4 — 표지 한 줄이 결정이다).
//   takeMoved: 옮긴 책 넣기(옮기기 6) — 계정 저장소에 없는 것은 지금 판과 지금 세대로 넣고, 서버가 답한 사본과 넣지 않기로 가른 책의
//     사본은 손님 저장소에서 지운다. 두 저장소의 차례를 겹쳐 쥐지 않는다(move.mjs와 같다).
//   dropBooks: 그 계정으로 옮긴 책 가운데 세대가 below보다 낮은 책의 사본 지우기(D7 기기의 비우기 · D4 계정에 남은 이 앱 기록 지우기).
//   resetAccountApp: 계정 코치의 이 앱만 비우기(D7) — 서버 비우기 · 기기 비우기 · 손님 사본 지우기와 일부만 된 결과.
import { failureOf } from './sync.mjs';
import { resetApp } from './reset.mjs';

const CODE = /^[A-Z][A-Z0-9_]{1,39}$/;
const codeOf = (error, fallback) =>
  typeof error?.code === 'string' && CODE.test(error.code) ? error.code : fallback;

export async function readBooks(host, app) {
  await host.trail.refresh();
  return host.trail.record.books(app);
}

// { ok: true, mark, existing } — existing이면 그 책의 표지가 이미 있었다(다른 탭이 먼저 썼다). 다른 탭이 저장소를 비웠거나(막이) 저장소가
// 실패하면 { ok: false, code } — 표지를 쓰지 않았다(제품이 새 요약으로 다시 묻는다).
export async function markBook(host, fields) {
  let done;
  try {
    done = await host.turn('move', () => host.trail.record.markMoved(fields));
  } catch (error) {
    if (error instanceof TypeError) throw error;
    return { ok: false, code: codeOf(error, 'STORAGE_ERROR') };
  }
  if (!done.existing) host.landed();
  return { ok: true, mark: Object.freeze({ ...done.mark }), existing: done.existing };
}

// 넣지 않을 책인가(옮기기 6) — 그 계정의 이 앱 세대가 표지의 세대보다 크거나(결정 뒤에 그 계정이 이 앱을 비웠다), 마지막 전체 비우기의 판이
// 표지의 판보다 크다(포털이나 다른 체험에서 연습 기록 전체를 비웠다). 동의만 껐다 켜서 판이 오른 것은 걸리지 않는다.
const stale = (mark, turn, clearedRevision) =>
  turn > mark.gen || (Number.isSafeInteger(clearedRevision) && clearedRevision > mark.revision);

// 책 하나 넣기(옮기기 6) — 계정 저장소의 차례 안에서 꼬리를 읽고, 표지의 세대까지 따라잡은 뒤 넣지 않을 책이 아니면 지금 판으로 다시 찍어
// 넣는다. { added, caught } — added가 null이면 넣지 않기로 가른 책이다.
async function importBook(target, { mark, events, touches }, { app, clearedRevision }) {
  const record = target.trail.record;
  let caught = false;
  const added = await target.turn('move', async () => {
    await target.trail.refresh();
    // 표지의 세대는 그 계정 잠금 안에서 서버가 알려 준 값이다 — 이 저장소가 그보다 낮으면 먼저 따라잡는다(그 앱 몫이 이미 비워진 세상).
    if (mark.gen > record.appTurn(app)) {
      await record.clearApp({ app, to: mark.gen });
      caught = true;
    }
    if (stale(mark, record.appTurn(app), clearedRevision)) return null;
    const stamped = events.map(event => ({ ...event, revision: target.revision }));
    return record.importMoved(stamped, touches, { apps: { [app]: record.appTurn(app) } });
  });
  return { added, caught };
}

// 책 하나의 결과 — { imported, caught, drop }(drop은 손님 저장소에서 지울 사본 번호: 넣지 않을 책의 사본 전부, 넣은 책은 서버가 답한 사본).
async function settleBook(target, book, options) {
  const record = target.trail.record;
  const all = book.events.map(event => event.id);
  if (stale(book.mark, record.appTurn(options.app), options.clearedRevision))
    return { imported: 0, caught: false, drop: all };
  if (!all.length) return { imported: 0, caught: false, drop: [] };
  const { added, caught } = await importBook(target, book, options);
  if (added === null) return { imported: 0, caught, drop: all };
  return { imported: added.length, caught, drop: all.filter(id => record.answered(id)) };
}

// guest: 옆으로 연 손님 저장소의 호스트, target: 계정 코치의 호스트. { ok, imported, dropped, waiting } — waiting은 넣었지만 서버가 아직 답하지
// 않아 손님 저장소에 남긴 사본 수(0보다 크면 다음 받기 답 뒤에 다시 돈다).
export async function takeMoved(guest, target, { app, clearedRevision = null }) {
  const account = target.account;
  const books = await guest.turn('move', async () => {
    await guest.trail.record.reread(); // 다른 탭이 지운 사본은 꼬리에 보이지 않는다 — 통째로 읽는다
    return guest.trail.record.movedBooks(app, account);
  });
  if (!books.length) return { ok: true, imported: 0, dropped: 0, waiting: 0 };
  const drop = new Set();
  let imported = 0;
  let caught = false;
  for (const book of books) {
    const done = await settleBook(target, book, { app, clearedRevision });
    imported += done.imported;
    caught ||= done.caught;
    for (const id of done.drop) drop.add(id);
  }
  if (imported || caught) target.landed();
  const waiting = books.reduce(
    (sum, { events }) => sum + events.filter(event => !drop.has(event.id)).length,
    0,
  );
  const dropped = drop.size
    ? await guest.turn('move', () => guest.trail.record.dropCopies([...drop]))
    : 0;
  return { ok: true, imported, dropped, waiting };
}

// open(): 옆으로 연 손님 저장소의 호스트(없으면 null). borrowed면 다 쓴 뒤 놓지 않는다(손님 코치가 제 호스트를 빌려 줄 때). { ok, dropped } —
// 손님 저장소를 열지 못하면 ok 거짓(다음에 같은 세대로 다시 한다).
export async function dropBooks(open, { app, account, below }, borrowed = false) {
  let aside;
  try {
    aside = await open();
  } catch (error) {
    return { ok: false, code: codeOf(error, 'STORAGE_FAILED'), dropped: 0 };
  }
  if (!aside) return { ok: true, dropped: 0 };
  try {
    const dropped = await aside.turn('reset', async () => {
      const record = aside.trail.record;
      await record.reread();
      const ids = record
        .movedBooks(app, account)
        .filter(({ mark }) => mark.gen < below)
        .flatMap(({ events }) => events.map(event => event.id));
      return ids.length ? record.dropCopies(ids) : 0;
    });
    return { ok: true, dropped };
  } catch (error) {
    return { ok: false, code: codeOf(error, 'GUEST_FAILED'), dropped: 0 };
  } finally {
    if (!borrowed) aside.release();
  }
}

// 계정 코치의 이 앱만 비우기(D7). to가 없으면 서버 비우기(clearApp({ revision, app, gen }) → { gen } — 제품 나르개의 trailClearApp)부터 한다.
// to를 주면 서버가 이미 비운 세대로 기기와 손님 쪽만 마저 한다(「마저 지우는 중」). 판은 그대로다.
//   { ok: false, path, step: 'clear', code, known } — 서버가 비우지 않았거나(known 참) 됐는지 모른다(known 거짓 — 다음 받기 답의 apps로 안다).
//   { ok: false, path, step: 'device', gen, code, known: true } — 서버는 비웠고 이 기기의 계정 저장소를 못 지웠다(같은 gen으로 마저 한다).
//   { ok: true, path, gen, dropped, guest } — guest.ok가 거짓이면 손님 저장소의 사본은 다음에 같은 세대로 지운다(제품은 모두 된 때만 알린다).
export async function resetAccountApp(host, { app, to = null, clearApp, open }) {
  const path = 'upload';
  const record = host.trail.record;
  let gen = to;
  if (gen === null) {
    if (typeof clearApp !== 'function')
      return { ok: false, path, step: 'clear', code: 'NO_CLEAR', known: true };
    const before = record.appTurn(app);
    let answer;
    try {
      answer = await clearApp({ revision: host.revision, app, gen: before });
    } catch (error) {
      const known = failureOf(error, 'post') !== 'offline';
      return {
        ok: false,
        path,
        step: 'clear',
        code: codeOf(error, 'CLEAR_FAILED'),
        known,
        ...(Number.isSafeInteger(error?.gen) ? { gen: error.gen } : {}),
      };
    }
    gen = answer?.gen;
    if (!Number.isSafeInteger(gen) || gen <= before)
      return { ok: false, path, step: 'clear', code: 'CLEAR_ANSWER', known: false };
  }
  const device = await resetApp(host, app, gen);
  if (!device.ok) return { ok: false, path, step: 'device', gen, code: device.code, known: true };
  // 비우기가 서버 요약 사본을 버렸다 — 곧 받아 보기가 「확인 중」에 머물지 않게.
  void Promise.resolve(host.pull?.({ force: true })).catch(() => {});
  const guest = await dropBooks(open, { app, account: host.account, below: gen });
  return { ok: true, path, gen, dropped: device.dropped, guest };
}
