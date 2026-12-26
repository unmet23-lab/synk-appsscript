import { createHash, createHmac } from 'node:crypto';
import { SOLIO_CREDITS } from './solio-plans.mjs';

const WALLET = 'solioCredits', LOG = 'solioCreditLog', DUE = 'solioCreditDue';
const PCS = 'solioGiftPcs', DAYS = 'solioGiftDays';
// 묶음 자리는 120개다. 돈을 낸 묶음(결제 번호가 붙은 충전과 딸린 크레딧)만은 자리가 차 있어도 240개까지 넣어, 돈을 받고 크레딧을 넣지 못하는 일이 없게 한다.
// 결제 장부는 계정마다 기다리는 결제를 하나만 두고 충전은 적을 때 자리를 보므로, 실제로 자리를 넘는 것은 그달 딸린 묶음과 기다리던 충전 하나 정도다.
const DAY = 86400000, MAX_LOTS = 120, PAID_LOTS = 240, MAX_HOLDS = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID = /^[\w.:-]{1,80}$/;
const LOT = /^[\w.:-]+(?:~[\w.:-]+)*$/;
const ORDER = ['plan', 'gift', 'bought'];
const hash = value => createHash('sha256').update(value).digest('hex');
const dueKey = (user, { id, until }) => String(until).padStart(13, '0') + ':' + user + ':' + id;
const logKey = (digest, id, act) => digest.slice(0, 32) + ':' + id + ':' + act;
// 쓰는 차례(설계 7장): 없어지는 날(한국 날짜)이 빠른 것부터, 같은 날이면 딸린 것, 가입, 충전 순서다. 그다음은 시각과 들어온 차례다.
const dayOf = ms => Math.floor((ms + 9 * 3600000) / DAY);
const byExpiry = (a, b) => dayOf(a.until - 1) - dayOf(b.until - 1) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.until - b.until || a.at - b.at;
const sum = (rows, field) => rows.reduce((n, row) => n + row[field], 0);

function check(ok, field) {
  if (!ok) throw new TypeError('크레딧 ' + field + ' 값이 올바르지 않습니다.');
}

function account(user) {
  check(typeof user === 'string' && UUID.test(user), '계정 번호');
  return user.toLowerCase();
}

function job(id) {
  check(typeof id === 'string' && ID.test(id), '일 번호');
}

function lotId(id) {
  check(typeof id === 'string' && id.length <= 80 && LOT.test(id), '묶음 번호');
}

function count(n, min = 1) {
  check(Number.isSafeInteger(n) && n >= min && n <= 1000000, '수량');
}

function time(at) {
  check(Number.isSafeInteger(at) && at >= 0, '시각');
  return at;
}

function reason(why) {
  check(why === null || typeof why === 'string', '사유');
}

// frozen: 바깥 취소를 본 결제의 묶음. 쓰기와 환불이 멈추고 수는 그대로다. from: 날짜가 지난 뒤 돌아온 몫을 받은 원래 묶음
function newLot(id, kind, mode, n, until, at, pay, frozen = 0, from = null) {
  return { id, kind, mode, given: n, left: n, until, at, pay, frozen, closed: 0, gone: 0, from };
}

function heldByLot(wallet) {
  const held = new Map();
  for (const hold of wallet.holds) {
    for (const { lot, n } of hold.parts) held.set(lot, (held.get(lot) || 0) + n);
  }
  return held;
}

function discard(wallet, lots) {
  if (!lots.length) return;
  const drop = new Set(lots);
  wallet.lots = wallet.lots.filter(lot => !drop.has(lot));
}

// 날짜가 지난 묶음을 정리한다(설계 6-3). 남은 수는 없어진 것으로 적고, 끝나지 않은 잡기가 가리키지 않는 줄은 지운다.
// 잡기가 가리키는 줄은 돌아올 때 종류와 결제 번호를 물려주어야 하므로 남긴다.
function sweep(wallet, at, losses) {
  const held = heldByLot(wallet), drop = [];
  for (const lot of wallet.lots) {
    if (at < lot.until) continue;
    if (lot.left) {
      losses.push({ lot: lot.id, n: lot.left });
      lot.left = 0;
    }
    if (!held.has(lot.id)) drop.push(lot);
  }
  discard(wallet, drop);
}

// 묶음 자리를 extra개만큼 비운다. 날짜가 지난 것을 먼저 정리하고, 모자라면 잡히지 않은 빈 묶음을 오래된 것부터 지운다.
// 얼린 빈 묶음은 지우지 않는다. 남은 수가 0이어도 그 결제가 얼어 있다는 표시라, 사람이 풀거나 닫을 때 그 결제를 찾아야 한다.
// 닫힌 묶음은 얼어 있어도 사람이 이미 처리한 것이라 지운다.
// 자리는 지금 MODE에서 보이는 묶음(mine)만 센다. 다른 MODE의 묶음이 이쪽의 지급을 막지 않는다.
function makeRoom(wallet, at, losses, extra, mine, cap = MAX_LOTS) {
  const size = () => wallet.lots.filter(mine).length;
  if (size() + extra <= cap) return true;
  sweep(wallet, at, losses);
  const over = size() + extra - cap;
  if (over <= 0) return true;
  const held = heldByLot(wallet);
  const empty = wallet.lots.filter(lot => mine(lot) && !lot.left && (!lot.frozen || lot.closed) && !held.has(lot.id)).sort((x, y) => x.at - y.at);
  discard(wallet, empty.slice(0, over));
  return size() + extra <= cap;
}

export function createSolioCredits({ store, now = Date.now, mode = null, salt = '' }) {
  check(['get', 'put', 'all', 'remove'].every(key => typeof store?.[key] === 'function'), '저장소');
  check(typeof now === 'function', '시계');
  check(mode === null || mode === 'TEST' || mode === 'LIVE', '판매 설정');
  check(salt === null || typeof salt === 'string', '소금');

  const clock = () => time(now());
  const visible = lot => lot.kind === 'gift' || lot.mode === mode;
  const read = user => store.get(WALLET, user) || { v: 1, user, lots: [], holds: [], rev: 0 };
  const previous = (user, id, act) => store.get(LOG, logKey(hash(user), id, act));

  function save(wallet) {
    wallet.rev++;
    store.put(WALLET, wallet.user, wallet);
  }

  // from은 그 일을 한 MODE, pay는 그 일이 바꾼 결제다. 같은 번호의 일이 다시 오면 둘이 같을 때만 앞 결과를 돌려준다
  function record(wallet, id, act, n, parts, why, at, from = undefined, pay = undefined) {
    const user = hash(wallet.user);
    store.put(LOG, logKey(user, id, act), { v: 1, user, id, act, n, parts, why, at, rev: wallet.rev, ...(from === undefined ? {} : { mode: from }),
      ...(pay === undefined ? {} : { pay }) });
  }
  // 결제별 일(얼리기, 결제 닫기, 풀기)의 앞 기록이 이 MODE의 이 결제 것인가. 다른 MODE나 다른 결제의 같은 번호는 이 결제를 바꾼 것이 아니다(잡기와 같다)
  const samePay = (done, pay) => (done.mode ?? null) === mode && (done.pay ?? null) === pay;

  // 기한 뒤에는 새로 잡을 수 없어 만료 기록은 남은 몫 한 번과 그때 잡혀 있던 일 수만큼만 생긴다.
  function expired(user, lot) {
    const prefix = hash(lot).slice(0, 32) + ':';
    let n = 0;
    for (let i = 0; ; i++) {
      const id = prefix + i, entry = previous(user, id, 'expire');
      if (!entry) return { id, n };
      n += entry.n;
    }
  }

  function recordExpiry(wallet, part, at) {
    const { id } = expired(wallet.user, part.lot);
    record(wallet, id, 'expire', part.n, [part], null, at);
  }

  function returnId(wallet, lot, id) {
    const full = lot + '~' + id, prefix = lot.slice(0, 47).replace(/~$/, '');
    let next = full;
    // 짧게 만든 번호가 다른 일과 겹치면 그 묶음의 만료 기록도 섞인다.
    for (let i = 0; next.length > 80 || wallet.lots.some(row => row.id === next) || expired(wallet.user, next).n; i++) {
      next = prefix + '~' + hash(full + ':' + i).slice(0, 32);
    }
    return next;
  }

  function available(wallet, at) {
    return wallet.lots.filter(lot => visible(lot) && lot.left && !lot.frozen && !lot.closed && at < lot.until).sort(byExpiry);
  }

  function view(user) {
    const wallet = read(account(user)), held = heldByLot(wallet), at = clock();
    const lots = available(wallet, at).map(({ id, kind, left, until, at }) => ({ id, kind, left, until, at }));
    // 가장 먼저 없어지는 한국 날짜와 그날 없어지는 수. 같은 날 없어지는 묶음은 종류가 달라도 모두 더한다
    const first = lots[0], same = first ? lots.filter(lot => dayOf(lot.until - 1) === dayOf(first.until - 1)) : [];
    return {
      left: sum(lots, 'left'),
      held: wallet.lots.reduce((n, lot) => n + (visible(lot) ? held.get(lot.id) || 0 : 0), 0),
      // 얼린 몫은 쓰는 수에 넣지 않고 「확인하고 있습니다」로만 보인다.
      frozen: wallet.lots.reduce((n, lot) => n + (visible(lot) && lot.frozen && !lot.closed && at < lot.until ? lot.left : 0), 0),
      soon: first ? { n: sum(same, 'left'), until: Math.min(...same.map(lot => lot.until)) } : null,
      lots,
    };
  }

  function lotOf(user, lot) {
    user = account(user);
    lotId(lot);
    const wallet = read(user), item = wallet.lots.find(row => row.id === lot && visible(row));
    if (!item) return null;
    const { gone, ...detail } = item, held = heldByLot(wallet).get(lot) || 0;
    const used = item.given - item.left - held - gone - expired(user, lot).n;
    return { ...detail, used, held };
  }

  // 크레딧을 넣는 거래는 먼저 날짜가 지난 묶음을 정리한다. 그래도 자리가 없으면 넣지 않고 FULL을 돌려준다.
  // 돈을 낸 묶음은 240개까지 자리를 넘겨 넣고 그 너머에서만 FULL이다(부르는 쪽이 사람이 볼 목록에 올린다).
  function grant(user, { id, kind, n, until, pay }, at) {
    if (previous(user, id, 'give')) return { ok: true, again: true };
    const wallet = read(user);
    if (wallet.lots.some(lot => lot.id === id)) return { ok: true, again: true };
    const losses = [], before = wallet.lots.length;
    sweep(wallet, at, losses);
    const fits = makeRoom(wallet, at, losses, 1, visible) || (!!pay && makeRoom(wallet, at, losses, 1, visible, PAID_LOTS));
    if (fits) wallet.lots.push(newLot(id, kind, mode || 'LIVE', n, until, at, pay));
    // 넣지 못해도 자리 비우기가 지운 빈 묶음은 저장한다(tidy, room과 같다)
    if (fits || losses.length || wallet.lots.length !== before) save(wallet);
    for (const loss of losses) recordExpiry(wallet, loss, at);
    if (!fits) return { ok: false, code: 'FULL' };
    record(wallet, id, 'give', n, [{ lot: id, n, kind, mode: mode || 'LIVE', pay }], null, at);
    return { ok: true, again: false };
  }

  function give(user, { id, kind, n, until, pay = null }) {
    user = account(user);
    job(id);
    check(ORDER.includes(kind), '종류');
    check(kind === 'gift' || mode !== null, '판매 설정');
    count(n);
    time(until);
    check(pay === null || (typeof pay === 'string' && ID.test(pay)), '결제 번호');
    // 가입 크레딧은 MODE와 상관없이 보이는 묶음이라 결제 번호를 붙이지 않는다(결제에 딸린 묶음은 그 MODE에서만 보이고 그 결제로 얼리거나 닫는다)
    check(kind !== 'gift' || pay === null, '결제 번호');
    return grant(user, { id, kind, n, until, pay }, clock());
  }

  function hold(user, { id, what, n, until = null, only = null }) {
    user = account(user);
    job(id);
    check(['scene', 'review', 'order'].includes(what), '용도');
    count(n);
    if (until !== null) check(time(until) <= 9999999999999, '잡기 기한');
    check(only === null || only === 'bought', '사용 조건');
    const prior = previous(user, id, 'hold') || previous(user, id, 'settle');
    // 같은 번호의 잡기가 다른 MODE에서 있었으면 이쪽 잔액으로 잡은 것이 아니다.
    if (prior) return (prior.mode ?? null) === mode ? { ok: true, again: true } : { ok: false, code: 'TAKEN' };
    const wallet = read(user), at = clock();
    // 잡기 자리는 지금 MODE에서 연 잡기만 센다. 시험에서 열어 둔 잡기가 실제 잡기를 막지 않는다.
    if (wallet.holds.filter(row => (row.mode ?? null) === mode).length >= MAX_HOLDS) return { ok: false, code: 'BUSY' };

    const lots = available(wallet, at).filter(lot => !only || lot.kind === only);
    const short = n - sum(lots, 'left');
    if (short > 0) return { ok: false, short };
    const parts = [];
    let rest = n;
    for (const lot of lots) {
      const part = Math.min(rest, lot.left);
      parts.push({ lot: lot.id, n: part });
      lot.left -= part;
      rest -= part;
      if (!rest) break;
    }
    const entry = { id, what, n, parts, at, until, mode };
    wallet.holds.push(entry);
    save(wallet);
    record(wallet, id, 'hold', n, parts, null, at, mode);
    if (until !== null) store.put(DUE, dueKey(user, entry), { user, id, what, until });
    return { ok: true, again: false };
  }

  // 다른 판매 설정에서 잡은 일도 돌려줄 수 있어, 잡을 때의 순서로 원래 묶음을 읽는다.
  function holdLots(user, id) {
    user = account(user);
    job(id);
    const wallet = read(user), entry = wallet.holds.find(row => row.id === id);
    if (!entry) return null;
    const lots = new Map(wallet.lots.map(row => [row.id, row]));
    // 잡기가 가리키는 묶음이 지갑에 없으면 어긋난 잡기다. 읽는 쪽이 멈추지 않게 잡기가 없을 때처럼 null로 답한다.
    if (!entry.parts.every(({ lot }) => lots.has(lot))) return null;
    return entry.parts.map(({ lot, n }) => {
      const item = lots.get(lot);
      return { lot, n, pay: item.pay, frozen: !!item.frozen, closed: !!item.closed };
    });
  }

  function settle(user, { id, used, why = null }) {
    user = account(user);
    job(id);
    count(used, 0);
    reason(why);
    const done = previous(user, id, 'settle');
    if (done) {
      if ((done.mode ?? null) !== mode && used) return { ok: false, code: 'MODE' };
      check(used <= sum(done.parts, 'n'), '사용량');
      return { ok: true, used: done.n, back: sum(done.parts, 'back'), again: true };
    }
    const wallet = read(user), index = wallet.holds.findIndex(row => row.id === id);
    if (index < 0) return { ok: false, code: 'NONE' };
    // 다른 MODE에서 잡은 몫은 쓴 것으로 셈하지 않는다. 돌려주기(used 0)만 받아 원래 묶음으로 보낸다.
    if ((wallet.holds[index].mode ?? null) !== mode && used) return { ok: false, code: 'MODE' };
    // 사용량을 먼저 본다. 잡기를 꺼낸 뒤에 던지면 부른 쪽이 든 지갑 사본에서 잡기만 사라진다
    check(used <= wallet.holds[index].n, '사용량');
    const [entry] = wallet.holds.splice(index, 1);
    const at = clock(), parts = [], losses = [];
    let rest = used;
    // 잡을 때 정한 차례를 지켜야 중간에 얼거나 기한이 지난 몫도 처음 순서대로 쓴다.
    for (const part of entry.parts) {
      const lot = wallet.lots.find(row => row.id === part.lot);
      const spent = Math.min(rest, part.n);
      rest -= spent;
      let back = part.n - spent;
      // 닫힌 묶음에는 아무것도 돌아가지 않는다. 얼린 묶음에는 언 채로 돌아간다.
      if (lot.closed) {
        lot.gone += back;
        back = 0;
      }
      const result = { ...part, used: spent, back };
      if (back && at >= lot.until) {
        // 돌아온 몫은 돌아온 다음 날부터 센 온전한 7일(충전한 것은 30일)의 마지막 날이 끝날 때(한국 시각 자정)까지 쓴다.
        // 돌아온 날의 남은 시간은 덤이다. 그래서 돌아온 시각과 상관없이 같은 날 돌아온 몫은 기한이 같다.
        const until = (dayOf(at) + SOLIO_CREDITS.returnedDays[lot.kind] + 1) * DAY - 9 * 3600000;
        // 같은 날 같은 원래 묶음에서 돌아온 몫은 처음부터 기한이 같으니 한 묶음에 더한다. 한 묶음을 여러 일이 나눠 잡았다가
        // 기한 뒤에 하나씩 돌아와도 묶음 수가 일 수만큼 늘지 않고, 어느 몫의 기한도 늘거나 줄지 않는다.
        // 원래 묶음이 다르면 같은 날 돌아왔어도 따로 두어 묶음마다 출처(from)가 섞이지 않게 한다.
        const same = wallet.lots.find(row => row.from === lot.id && !row.closed && at < row.until && row.kind === lot.kind && row.mode === lot.mode
          && row.pay === lot.pay && !row.frozen === !lot.frozen && row.until === until);
        let next;
        if (same) {
          next = same.id;
          same.given += back;
          same.left += back;
        } else {
          next = returnId(wallet, lot.id, id);
          wallet.lots.push(newLot(next, lot.kind, lot.mode, back, until, at, lot.pay, lot.frozen, lot.id));
        }
        losses.push({ lot: lot.id, n: back, to: next });
        result.to = next;
      } else {
        lot.left += back;
      }
      parts.push(result);
    }
    // 끝내는 거래도 크레딧을 넣는 거래라 날짜가 지난 묶음을 먼저 정리한다(설계 6-3). 이 일이 가리키던 묶음은 위에서 다 읽었다.
    // 돌아오는 몫은 자리가 120개를 넘어도 넣고 거래를 깨지 않는다. 실패한 일의 크레딧이 묶이지 않게 하려는 것이다.
    // 넘친 동안에는 결제 번호가 없는 지급과 새 충전이 자리를 기다린다(grant와 room이 FULL을 돌려준다). 돈을 낸 묶음은 240개까지 들어간다.
    sweep(wallet, at, losses);
    makeRoom(wallet, at, losses, 0, visible);
    save(wallet);
    for (const loss of losses) recordExpiry(wallet, loss, at);
    record(wallet, id, 'settle', used, parts, why, at, entry.mode ?? null);
    if (entry.until !== null) store.remove(DUE, dueKey(user, entry));
    return { ok: true, used, back: sum(parts, 'back'), again: false };
  }

  // 잡기의 기한을 앞당긴다(늦추지는 않는다). 일이 일찍 끝나 앱의 끝 알림만 기다리는 잡기를 맞춰 보기가 제때 끝내게 한다.
  function soon(user, { id, until }) {
    user = account(user);
    job(id);
    check(time(until) <= 9999999999999, '잡기 기한');
    const wallet = read(user), entry = wallet.holds.find(row => row.id === id);
    if (!entry) return { ok: false, code: 'NONE' };
    if (entry.until !== null && entry.until <= until) return { ok: true, again: true };
    if (entry.until !== null) store.remove(DUE, dueKey(user, entry));
    entry.until = until;
    save(wallet);
    store.put(DUE, dueKey(user, entry), { user, id, what: entry.what, until });
    return { ok: true, again: false };
  }

  // 날짜가 지난 묶음을 먼저 정리한다. 바뀐 것이 있으면 저장하고, 없어진 몫은 기한 지남으로 적는다.
  function tidy(wallet, at) {
    const losses = [], before = wallet.lots.length;
    sweep(wallet, at, losses);
    if (losses.length || wallet.lots.length !== before) save(wallet);
    for (const loss of losses) recordExpiry(wallet, loss, at);
    return sum(losses, 'n');
  }

  function closeLot(user, { lot, id, why = null }) {
    user = account(user);
    lotId(lot);
    job(id);
    reason(why);
    const done = previous(user, id, 'close');
    if (done) return { ok: true, lost: done.n, again: true };
    const wallet = read(user), at = clock();
    tidy(wallet, at);
    const item = wallet.lots.find(row => row.id === lot && visible(row));
    if (!item) return { ok: false, code: 'NONE' };
    const lost = item.left;
    item.gone += lost;
    item.left = 0;
    item.closed ||= at || 1;
    save(wallet);
    record(wallet, id, 'close', lost, [{ lot, n: lost }], why, at);
    return { ok: true, lost, again: false };
  }

  function payId(pay) {
    check(typeof pay === 'string' && ID.test(pay), '결제 번호');
  }

  // 한 결제에서 나온 묶음(날짜가 지난 뒤 돌아온 새 묶음 포함). 다른 MODE의 같은 번호는 섞지 않는다.
  const payLots = (wallet, pay) => wallet.lots.filter(lot => lot.pay === pay && lot.mode === mode && lot.kind !== 'gift');

  // 충전 환불과 관리 화면이 읽는 한 결제의 몫. left와 until은 닫히지도 얼지도 않고 날짜가 남은 묶음, 곧 쓰거나 돌려받을 수 있는 것만 센다.
  // stuck은 얼어 있는 남은 수다(사람이 풀거나 닫기를 기다린다).
  function payInfo(user, pay) {
    user = account(user);
    payId(pay);
    const wallet = read(user), at = clock(), held = heldByLot(wallet), lots = payLots(wallet, pay);
    const live = lots.filter(lot => !lot.closed && at < lot.until), usable = live.filter(lot => !lot.frozen);
    return {
      lots: lots.length,
      live: live.length,
      left: sum(usable, 'left'),
      stuck: sum(live.filter(lot => lot.frozen), 'left'),
      held: lots.reduce((n, lot) => n + (held.get(lot.id) || 0), 0),
      // 기한이 지났어도 잡혀 있는 묶음은 줄이 남고 언 채로 돌아오므로 언 것으로 센다.
      frozen: lots.some(lot => lot.frozen && !lot.closed && (at < lot.until || held.has(lot.id))),
      until: usable.reduce((until, lot) => (lot.left && (!until || lot.until < until) ? lot.until : until), 0),
    };
  }

  // 같은 일 번호는 한 번만 바뀐다. 다시 얼릴 때(풀기 뒤 바깥 취소가 또 늘었을 때)는 새 번호를 쓴다.
  function payAct(user, { pay, id, why = null }, act, change) {
    user = account(user);
    payId(pay);
    job(id);
    reason(why);
    const done = previous(user, id, act);
    if (done) return samePay(done, pay) ? { ok: true, n: done.n, again: true } : { ok: false, code: 'TAKEN' };
    const wallet = read(user), at = clock(), parts = [];
    tidy(wallet, at);
    for (const lot of payLots(wallet, pay)) {
      if (lot.closed) continue;
      const n = change(lot, at);
      if (n !== null) parts.push({ lot: lot.id, n });
    }
    // 바꾼 묶음이 없으면 적지 않는다. 아직 넣지 못한 결제를 얼리라는 일은 넣은 뒤 같은 번호로 다시 해야 한다
    if (!parts.length) return { ok: true, n: 0, again: false };
    save(wallet);
    record(wallet, id, act, sum(parts, 'n'), parts, why, at, mode, pay);
    return { ok: true, n: sum(parts, 'n'), again: false };
  }

  const freeze = (user, args) => payAct(user, args, 'freeze', (lot, at) => {
    if (lot.frozen) return null;
    lot.frozen = at || 1;
    return lot.left;
  });

  // 사람의 「풀기」(설계 8-12). 사람이 적은 수만큼 날짜가 이른 묶음부터 빼고(없어진 것으로 적는다) 나머지를 푼다.
  function unfreeze(user, { pay, id, why = null, less = 0 }) {
    user = account(user);
    payId(pay);
    job(id);
    reason(why);
    count(less, 0);
    const done = previous(user, id, 'unfreeze');
    if (done) return samePay(done, pay) ? { ok: true, n: done.n, less: sum(done.parts, 'less'), again: true } : { ok: false, code: 'TAKEN' };
    const wallet = read(user), at = clock();
    const frozen = () => payLots(wallet, pay).filter(lot => lot.frozen && !lot.closed);
    // 풀 묶음이 없으면(다른 MODE의 지갑이거나 이미 풀었으면) 다른 묶음의 기한 정리도 하지 않고 아무것도 적지 않는다. 맞는 지갑에서 같은 번호로 다시 풀 수 있다
    if (!frozen().length) return { ok: false, code: 'NOT_FROZEN' };
    tidy(wallet, at);
    // 언 묶음의 기한이 막 지났으면 정리가 기한 지남으로 적고 풀 것이 없다
    const lots = frozen().sort(byExpiry);
    if (!lots.length) return { ok: false, code: 'NOT_FROZEN' };
    if (less > sum(lots, 'left')) return { ok: false, code: 'SHORT', short: less - sum(lots, 'left') };
    let rest = less;
    const parts = lots.map(lot => {
      const take = Math.min(rest, lot.left);
      rest -= take;
      lot.left -= take;
      lot.gone += take;
      lot.frozen = 0;
      return { lot: lot.id, n: lot.left, less: take };
    });
    save(wallet);
    record(wallet, id, 'unfreeze', sum(parts, 'n'), parts, why, at, mode, pay);
    return { ok: true, n: sum(parts, 'n'), less, again: false };
  }

  // 충전 환불과 사람의 「닫기」. 남은 수를 없애고 닫는다. 잡혀 있던 몫이 나중에 돌아와도 닫힌 묶음에는 들어가지 않는다.
  const closePay = (user, args) => payAct(user, args, 'close-pay', (lot, at) => {
    const lost = lot.left;
    lot.gone += lost;
    lot.left = 0;
    lot.closed = at || 1;
    return lost;
  });

  // 충전을 적는 거래에서 새 묶음이 들어갈 자리가 있는지 본다(설계 6-3). 정리는 넣을 때와 같다.
  function room(user) {
    const wallet = read(account(user)), at = clock(), losses = [], before = wallet.lots.length;
    sweep(wallet, at, losses);
    const fits = makeRoom(wallet, at, losses, 1, visible);
    if (losses.length || wallet.lots.length !== before) {
      save(wallet);
      for (const loss of losses) recordExpiry(wallet, loss, at);
    }
    return fits;
  }

  function gift(user, pc) {
    user = account(user);
    check(typeof pc === 'string' && /^[0-9a-f]{64}$/i.test(pc), 'PC 번호');
    if (!salt?.trim()) return { ok: false, code: 'CLOSED' };
    const key = createHmac('sha256', salt).update(pc.toLowerCase()).digest('hex');
    if (store.get(PCS, key) || previous(user, 'gift', 'give')) return { ok: false, code: 'TAKEN' };
    const at = clock(), day = new Date(at + 9 * 3600000).toISOString().slice(0, 10);
    const today = store.get(DAYS, day)?.n || 0;
    const { n, days, perDay } = SOLIO_CREDITS.gift;
    if (today >= perDay) return { ok: false, code: 'LATER' };
    const result = grant(user, { id: 'gift', kind: 'gift', n, until: at + days * DAY, pay: null }, at);
    if (!result.ok) return result;
    if (result.again) return { ok: false, code: 'TAKEN' };
    store.put(PCS, key, { v: 1, user: hash(user), at });
    store.put(DAYS, day, { n: today + 1 });
    return { ok: true, n };
  }

  // 날짜가 지난 묶음은 남은 수를 없애고 줄도 지운다. 잡기가 가리키는 묶음만 돌아올 때 종류와 결제 번호를 물려주려고 남긴다.
  function expire(user) {
    return tidy(read(account(user)), clock());
  }

  // 기한이 지난 잡기. 용도를 주면 그 용도만 돌려줘, 한 용도의 잡기가 다른 용도의 차례를 막지 않는다.
  function overdue(limit = 50, what = null) {
    count(limit);
    check(what === null || ['scene', 'review', 'order'].includes(what), '용도');
    const at = clock();
    return store.all(DUE).filter(row => row.until <= at && (what === null || row.what === what)).sort((a, b) => a.until - b.until)
      .slice(0, limit).map(row => ({ user: row.user, id: row.id, what: row.what }));
  }

  // 열린 잡기(번호, 크레딧 수, 용도, 기한, 잡은 판매 설정). 구판이 고쳐 써 크레딧 표의 표시를 잃은 심사 행을 되살릴 때 쓴다.
  // 다른 판매 설정에서 연 잡기도 이 계정의 열린 일이라 함께 돌려준다. 그런 잡기는 끝낼 때 MODE로 답하니 부르는 쪽이 돌려주기로 끝내고,
  // 판매 설정별로 가려야 하는 쪽은 mode를 본다
  function holdsOf(user, what = null) {
    check(what === null || ['scene', 'review', 'order'].includes(what), '용도');
    return read(account(user)).holds.filter(row => what === null || row.what === what).map(row => ({ id: row.id, n: row.n, what: row.what, until: row.until, mode: row.mode ?? null }));
  }

  return { mode, view, give, hold, settle, closeLot, payInfo, freeze, unfreeze, closePay, lotOf, room, gift, expire, overdue, soon, holdsOf, holdLots };
}
