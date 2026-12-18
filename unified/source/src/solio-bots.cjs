'use strict';

const crypto = require('node:crypto');
const guard = require('./write-guard.cjs');
const {createFeatureClock} = require('./office-features-due.cjs');
const {createLogin, memberBase, memberFile, readMemberJson, writeAtomic, createLine,
  checkRegular, sameKey, fsp, fail} = require('./solio-member-file.cjs');
const {kstDay} = require('./solio-design-common.cjs');
const {isIso} = require('./solio-work-server.cjs');
const {SIDO, regionsOf, ready, storeText, lineOf, docOf, summary, toRow} = require('./solio-bot-notices.cjs');

const BOT_CONSENT = 1;
const MAX_BYTES = 256 * 1024;
const HOUR = 3600000, DAY = 24 * HOUR, RETRY = HOUR / 2;
// 한 회차에 원문은 네 건까지 읽어 내고, 실패한 것까지 세어 여섯 번까지만 연다. 아직 읽지 못한 후보는 예순 건까지 다음 회차로 넘긴다.
const READS = 4, FETCHES = 6, QUEUE = 60, STRIKES = 3, MISSES = 99;
// 공고 한 건을 읽다가 난 실패. 그 공고만의 실패인지는 같은 시도에서 다른 공고를 읽어 냈는지로 가른다.
const ITEM = ['SOURCE', 'FORMAT', 'PROVIDER', 'NETWORK', 'INPUT'];
const validNo = no => typeof no === 'string' && /^[\w-]{1,60}$/.test(no);
const validSlot = slot => typeof slot === 'string' && /^\d{4}-\d\d-\d\dT\d\d$/.test(slot);
const validPlace = p => SIDO.includes(p?.sido) && typeof p.sigungu === 'string' && /^[가-힣 ]{0,20}$/.test(p.sigungu);
const locationOf = p => validPlace(p) ? {sido: p.sido, sigungu: p.sigungu.trim()} : {sido: '', sigungu: ''};
const list = value => Array.isArray(value) ? value : [];
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const ids = (array, max) => [...new Set(list(array).filter(validNo))].slice(-max);
const iso = value => new Date(value).toISOString();
const stamp = value => isIso(value) ? iso(value) :
  Number.isSafeInteger(value) && value > 0 && value < 253402300800000 ? iso(value) : '';
const count = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : 0;
const result = code => code ? {ok: false, code} : {ok: true};
// 덜 놓친 후보부터, 같으면 확실한 후보부터 읽는다. 거듭 실패한 공고가 앞자리를 차지해 다른 후보를 막지 않는다.
const priority = (a, b) => a.misses - b.misses || Number(b.sure === 'yes') - Number(a.sure === 'yes');
const newest = (a, b) => b.found.localeCompare(a.found);
const expired = (row, today) => row.deadline && row.deadline < today;
const enabled = plan => plan.on && plan.consent === BOT_CONSENT;
// 다른 시도의 공고라고 적힌 줄은 지금 고른 곳에서 보이지 않는다. 곳이 적히지 않은 공고는 어디서나 보인다.
// 서버가 준 다시 할 때는 길어야 다음 주 아침이다. 파일에 그보다 먼 때가 적혀 있으면 믿지 않는다.
const holding = (plan, time) => { const wait = Date.parse(plan.later) - time; return time !== null && wait > 0 && wait <= 8 * DAY; };
const here = (row, place) => { const regions = regionsOf(row); return !regions.length || regions.includes(place.sido); };

function workOf(raw) {
  if (!validSlot(raw?.slot)) return null;
  const why = raw.why === 'retry' ? 'retry' : '';
  const reads = count(raw.reads, READS), fetched = Math.max(reads, count(raw.fetched, FETCHES));
  // 한 묶음만 끝났으면 다음 묶음까지 고른 뒤 우선순위를 정한다. missed는 실패로 끝난 열기 수다.
  return {slot: raw.slot, listed: raw.listed === 1 ? 1 : raw.listed === true,
    reads, fetched, missed: Math.min(fetched, count(raw.missed, FETCHES)), tries: count(raw.tries, 2), until: why ? stamp(raw.until) : '', why};
}

function normalize(raw) {
  const data = raw?.v === 1 ? raw : {};
  const place = locationOf(data.place), p = data.bots?.plan || {};
  const on = p.on === true && !!place.sido;
  const queue = [], rows = [], queued = new Set(), saved = new Set();
  for (const item of on ? list(p.queue) : []) {
    if (!validNo(item?.no) || queued.has(item.no)) continue;
    const info = summary(item);
    if (!info.title) continue;
    const fails = count(item.fails, STRIKES - 1);
    queue.push({...info, sure: item.sure === 'yes' ? 'yes' : 'maybe', fails, misses: Math.max(fails, count(item.misses, MISSES))});
    queued.add(item.no);
    if (queue.length === QUEUE) break;
  }
  for (const item of list(p.rows)) {
    if (!validNo(item?.no) || saved.has(item.no)) continue;
    const row = toRow(item, {...item, verdict: 'fit'}, stamp(item.found));
    if (!row?.title) continue;
    rows.push(row);
    saved.add(row.no);
  }
  return {v: 1, place, bots: {plan: {
    on, consent: count(p.consent, BOT_CONSENT), opened: stamp(p.opened),
    lastSlot: validSlot(p.lastSlot) ? p.lastSlot : '', lastAt: stamp(p.lastAt), failed: p.failed === true,
    // 마지막 회차가 오늘 목록에 새로 올린 공고 수(사무실 일지가 말한다. Fable 검수 F3)
    lastPosted: count(p.lastPosted, 999),
    // 사장님이 사무실에서 고른 세기(1 하, 2 중, 3 상). 켤 때 굳히고, 요금제가 낮아도 지우지 않는다(서버가 끝으로 낮춰 돌린다)
    want: [1, 2, 3].includes(p.want) ? p.want : null,
    // 서버가 상한으로 정해 준 다시 할 때. 회차가 바뀌어도 이때까지는 묻지 않는다.
    later: stamp(p.later),
    work: on ? workOf(p.work) : null, queue: queue.sort(priority), seen: ids(p.seen, 400),
    passed: ids(p.passed, 200), rows: rows.sort(newest).slice(0, 30), more: p.more === true,
  }}};
}

function serialize(data) {
  const plan = data.bots.plan;
  let text = JSON.stringify(data);
  // 크기를 넘으면 아직 읽지 않은 후보부터 덜고, 그다음 오래 본 번호를 덜어 올린 줄과 넘긴 번호를 지킨다.
  while (Buffer.byteLength(text) > MAX_BYTES) {
    if (plan.queue.length) plan.queue.pop();
    else if (plan.seen.length) plan.seen.shift();
    else if (plan.rows.length) plan.rows.pop();
    else throw fail('STORAGE');
    text = JSON.stringify(data);
  }
  return text;
}

function createFiles(userData, live) {
  const base = memberBase(fsp, userData, 'SolioBots'), line = createLine();
  function archive(id) {
    const {fs} = guard, file = memberFile(base.root, id);
    if (fs.lstatSync(base.root).isSymbolicLink() || !sameKey(fs.realpathSync.native(base.root), base.expected())) throw fail('STORAGE');
    checkRegular(fs.lstatSync(file));
    // 앞서 따로 둔 파일을 덮지 않게 이름마다 때와 임의 글자를 붙인다. 내 자료 지우기는 m-<해시>.로 시작하는 이름을 모두 지운다.
    fs.renameSync(file, file.replace(/\.json$/, `.${Date.now()}-${crypto.randomBytes(4).toString('hex')}.broken.json`));
  }
  return (session, edit, signal) => line(session.id, async () => {
    const valid = () => live(session) && !signal?.aborted;
    if (!valid()) throw fail('AUTH_CHANGED');
    let raw, broken = false;
    try {
      raw = await readMemberJson(fsp, base, session.id, MAX_BYTES);
    } catch (error) {
      if (error.code !== 'BROKEN') throw fail('STORAGE');
      if (!valid()) throw fail('AUTH_CHANGED');
      archive(session.id);
      broken = true;
    }
    if (!valid()) throw fail('AUTH_CHANGED');
    const data = normalize(raw);
    if ((edit && edit(data.bots.plan, data) !== false) || broken) {
      await writeAtomic(fsp, base, session.id, serialize(data), valid);
    }
    if (!valid()) throw fail('AUTH_CHANGED');
    return data;
  });
}

function remember(plan, numbers) {
  const added = new Set(numbers);
  plan.seen = plan.seen.filter(no => !added.has(no)).concat([...added]).slice(-400);
}
function prune(plan, today) {
  const kept = [], dropped = [];
  for (const row of plan.queue.sort(priority)) {
    if (kept.length >= QUEUE || expired(row, today) || plan.passed.includes(row.no)) dropped.push(row.no);
    else kept.push(row);
  }
  plan.queue = kept;
  remember(plan, dropped);
}
function selections(rows, picks) {
  const selected = new Map();
  for (const pick of list(picks)) {
    const n = pick?.n;
    if (!Number.isInteger(n) || n < 1 || n > rows.length) continue;
    if (!selected.has(n) || pick.sure === 'yes') selected.set(n, pick.sure === 'yes' ? 'yes' : 'maybe');
  }
  return selected;
}

function validAction(input) {
  if (!plain(input) || !Object.hasOwn(input, 'type')) return false;
  const {type} = input;
  const fields = {on: ['sido', 'sigungu', 'consent'], off: [], place: ['sido', 'sigungu'],
    skip: ['no'], unskip: ['no'], source: ['no'], level: ['level']};
  if (typeof type !== 'string' || !Object.hasOwn(fields, type)) return false;
  if (Object.keys(input).some(key => key !== 'type' && !fields[type].includes(key)) ||
      fields[type].some(key => !Object.hasOwn(input, key))) return false;
  if (type === 'on' || type === 'place') return validPlace(input) && (type !== 'on' || input.consent === BOT_CONSENT);
  if (type === 'level') return [1, 2, 3].includes(input.level);
  return type === 'off' || validNo(input.no);
}

function createSolioBots({userData, getAuthState, server, reader, canon, openSource, changed = () => {},
  available = () => true, now = Date.now, mono = () => performance.now(), makeClock = createFeatureClock}) {
  const {login, same, matches} = createLogin(getAuthState);
  let current = null, closed = false;
  const live = s => !!s && !closed && s === current && same(s);
  const file = createFiles(userData, live);
  function accountChanged() {
    const old = current;
    current = null;
    old?.controller.abort();
  }
  function session() {
    if (live(current)) return current;
    accountChanged();
    const held = login();
    if (!held || closed) return null;
    // key: 화면이 읽은 판이 이 로그인의 것인지 가르는 열쇠. 바꾸는 부탁은 이 열쇠를 함께 보내야 한다.
    current = {...held, key: crypto.randomUUID(), controller: new AbortController(), status: null, timer: null, anchor: null,
      job: null, task: null, acts: Promise.resolve(), seq: 0, offAt: 0, pause: null, running: false,
      pendingOpen: false, again: false, peeked: false, peeking: false};
    return current;
  }
  function notify(s) {
    if (live(s)) try { changed(); } catch {}
  }
  function check(s, signal) {
    if (!live(s)) throw fail('AUTH_CHANGED');
    if (signal?.aborted) throw fail('CANCELLED');
  }
  async function allowed(s, signal) {
    check(s, signal);
    if (!await available()) throw fail('CANCELLED');
    check(s, signal);
  }
  async function profile(s, signal) {
    const got = await canon();
    check(s, signal);
    return got?.ok ? got.canon : null;
  }
  // 앱을 닫는 중이거나 이 PC에서 쓸 수 없는 때는 저장 오류가 아니라 쓸 수 없음으로 답한다.
  const refused = (s, error) => result(!live(s) ? 'LOGIN' : error?.code === 'CANCELLED' ? 'NOT_AVAILABLE' :
    error?.code === 'SUPERSEDED' ? 'CANCELLED' : error?.code === 'CLOSED' ? 'CLOSED' : 'STORAGE');

  // 잠든 동안 한 시계가 멈춰도 다른 쪽에서 흐른 시간을 잃지 않는다.
  const mark = () => ({pc: now(), mono: mono()});
  const elapsed = at => Math.max(0, now() - at.pc, mono() - at.mono);
  // PC 시각을 되돌려도 이미 지난 로그인 대기 시간이 다시 생기지 않게 한다.
  let clockAt = mark(), clockTime = clockAt.pc;
  function loginTime() {
    const at = mark();
    clockTime += Math.max(0, at.pc - clockAt.pc, at.mono - clockAt.mono);
    clockAt = at;
    return clockTime;
  }
  const serverNow = s => s.anchor ? s.anchor.time + elapsed(s.anchor) : null;
  // status를 undefined로 주면 앞서 받은 상태와 서버 시각을 그대로 두고 다시 물을 때만 정한다.
  function cache(s, status, delay) {
    const at = mark();
    s.timer = {...at, delay, last: at.pc};
    if (status !== undefined) {
      s.status = status;
      if (status?.open) s.anchor = {...at, time: Date.parse(status.now)};
    }
    notify(s);
  }
  function due(s) {
    if (!s.timer) return true;
    const pc = now(), back = pc < s.timer.last;
    s.timer.last = pc;
    return back || elapsed(s.timer) >= s.timer.delay;
  }
  async function request(s, signal, op, data) {
    await allowed(s, signal);
    try {
      return await server[op](data, {signal, guard: () => live(s) && !signal.aborted});
    } finally {
      check(s, signal);
    }
  }
  async function refresh(s, signal, peek) {
    let status;
    try {
      // 앱을 켠 뒤 처음 묻는 때에는 고른 세기를 회원 파일에서 읽는다. 읽지 못하면 이번에는 끝을 청한다
      if (s.want === undefined) {
        try { s.want = (await file(s, null, signal)).bots.plan.want; } catch { check(s, signal); }
      }
      // 사장님이 고른 세기를 청한다. 고른 값이 없으면(켜기 전) 이 계정이 쓸 수 있는 끝을 받아 동의 표에 보인다
      status = await request(s, signal, 'status', s.want || 3);
    } catch (error) {
      check(s, signal);
      // 잠깐 끊긴 동안에는 회차를 시작하거나 잇지 않는다. 다음에 상태를 받아야 다시 돈다.
      s.stale = true;
      if (error.code === 'CLOSED') cache(s, {open: false}, 6 * HOUR);
      // 앱이 막 켜져 인터넷이 아직 없을 수 있다. 미리 본 것이 실패하면 시계가 제때 다시 묻는다.
      // 잠깐 끊긴 것이면 앞서 받은 열림을 그대로 두고, 서버가 이 로그인을 받지 않으면 열림을 거둔다.
      else if (!peek && !['AUTH_CHANGED', 'CANCELLED'].includes(error.code)) cache(s, error.code === 'LOGIN' ? null : undefined, RETRY);
      return;
    }
    s.stale = false;
    const delay = status.open ? Math.min(6 * HOUR, Date.parse(status.next) - Date.parse(status.now)) : 6 * HOUR;
    cache(s, status, delay);
  }

  async function round(s, signal, data, store) {
    const {slot, level} = s.status;
    const today = () => kstDay(serverNow(s));
    let plan = data.bots.plan;
    const resume = plan.work?.slot === slot;
    let posted = resume ? Math.min(plan.work.reads, plan.rows.filter(row => row.found > plan.lastAt).length) : 0;
    function prepare(p) {
      if (!enabled(p) || p.lastSlot >= slot) throw fail('CANCELLED');
      if (p.work?.slot !== slot) {
        p.work = workOf({slot});
        p.failed = false;
      }
      if (p.later && !holding(p, serverNow(s))) p.later = '';
      p.work.why = '';
      p.work.until = '';
      prune(p, today());
    }
    async function update(change) {
      await allowed(s, signal);
      const saved = await file(s, p => {
        prepare(p);
        change(p, p.work);
      }, signal);
      plan = saved.bots.plan;
    }
    async function done(result) {
      try { await request(s, signal, 'done', {slot, level, result, rows: posted}); } catch {}
    }
    async function finish(failed) {
      await update(p => {
        p.lastSlot = slot;
        p.lastAt = iso(serverNow(s));
        p.lastPosted = posted;
        p.failed = failed;
        p.work = null;
      });
      await done(failed ? 'failed' : posted ? 'ok' : 'none');
    }
    async function ask(fields) {
      const reply = await request(s, signal, 'ask', {slot, level, store, ...fields});
      if (reply?.ok === false && isIso(reply.later)) throw Object.assign(fail('LIMIT'), {later: stamp(reply.later)});
      if (!reply?.ok || !reply.answer) throw fail('NETWORK');
      return reply.answer;
    }
    async function read(op, value) {
      await allowed(s, signal);
      let reply;
      try {
        reply = op === 'fresh' ? await reader.fresh({...value, signal}) : await reader.body(value, {signal});
      } catch { throw fail('SOURCE'); }
      check(s, signal);
      if (reply?.ok) return reply;
      // 내려간 공고(404, 410)만 읽은 것으로 친다. 쪽의 꼴이 바뀐 것은 실패로 세어 다시 읽는다.
      if (op === 'body' && reply?.code === 'GONE') return null;
      throw fail(reply?.code === 'FORMAT' ? 'FORMAT' : 'SOURCE');
    }

    // 실패한 공고를 뒤로 돌린다. 그 공고만의 실패로 센 때(counted)만 실패 수를 더하고, 세 번째면 내려놓는다.
    async function setBack(items, counted) {
      await update(p => {
        for (const item of items) {
          const at = p.queue.findIndex(entry => entry.no === item.no);
          if (at < 0) continue;
          const [entry] = p.queue.splice(at, 1);
          entry.misses = Math.min(MISSES, entry.misses + 1);
          if (counted && ++entry.fails >= STRIKES) remember(p, [entry.no]);
          else p.queue.push(entry);
        }
        prune(p, today());
      });
    }
    // 한 공고만의 실패인지, 통신, 모델, 원문 사이트가 함께 멈춘 장애인지 가른다.
    // 같은 시도에서 다른 공고를 판정해 냈을 때만 실패한 공고에 센다. 통신이나 모델의 실패가 둘 잇달으면 더 부르지 않는다.
    // 서버가 받지 않은 공고(INPUT)는 그 공고만 건너뛰고 다음 후보를 읽는다.
    // 아무것도 판정하지 못한 시도는 어느 공고에도 세지 않고 회차를 다시 한다. 실패한 공고는 뒤로 돌려 다음에는 다른 후보부터 읽는다.
    async function drain() {
      const tried = new Set();
      let failed = [], errors = [], healthy = false;
      const stalled = () => errors.filter(error => error.code !== 'INPUT').length >= 2;
      while (plan.work.reads < READS && plan.work.fetched < FETCHES && !stalled()) {
        const item = plan.queue.find(entry => !tried.has(entry.no));
        if (!item) break;
        tried.add(item.no);
        // 원문을 연 횟수는 열기 전에 적는다. 실패해도, 판정이 상한에 걸려 멈춰도 다시 할 때 이어서 센다.
        await update((p, work) => { work.fetched = Math.min(FETCHES, work.fetched + 1); });
        let body, row;
        try {
          body = await read('body', item.no);
          const answer = body && await ask({job: 'n2', doc: docOf(item, body.text)});
          row = toRow(item, answer, iso(serverNow(s)));
        } catch (error) {
          if (!ITEM.includes(error.code)) throw error;
          check(s, signal);
          failed.push(item);
          errors.push(error);
          // 실패로 끝난 열기는 바로 적는다. 상한에 걸려 이 시도가 끊겨도 회차의 결과를 정할 때 남아 있다.
          await update((p, work) => { work.missed = Math.min(work.fetched, work.missed + 1); });
          continue;
        }
        // 원문을 읽고 답까지 받은 공고만 정상이라는 근거이고 판정한 것으로 센다. 내려간 공고는 어느 쪽에도 넣지 않는다.
        if (body) {
          healthy = true;
          if (failed.length) await setBack(failed.splice(0), true);
          errors = [];
        }
        await update((p, work) => {
          if (body) work.reads++;
          remember(p, [item.no]);
          p.queue = p.queue.filter(entry => entry.no !== item.no);
          if (row && !p.passed.includes(item.no) && !expired(row, today())) {
            p.rows = [row, ...p.rows.filter(entry => entry.no !== row.no)].slice(0, 30);
            posted++;
          }
          prune(p, today());
        });
        if (row) notify(s);
      }
      if (!failed.length) return;
      await setBack(failed, healthy);
      // 열 수 있는 횟수가 남았으면 30분 뒤 다시 한다. 공고 탓이 아닐 수 있는 실패를 먼저 알린다.
      if (!healthy && plan.work.fetched < FETCHES) throw errors.find(error => error.code !== 'INPUT') ?? errors[0];
    }
    // 회차의 결과는 파일에 적힌 셈으로만, 이 한 곳에서 정한다. 판정을 하나라도 해냈으면 실패가 아니다.
    // 하나도 못 한 채 실패로 끝난 열기가 있거나 오류로 끝났으면 실패다. 내려간 공고뿐이었으면 실패가 아니다.
    const fruitless = errored => !plan.work.reads && (errored || plan.work.missed > 0);
    async function choose() {
      const half = plan.work.listed === 1;
      const known = new Set([...plan.seen, ...plan.queue.map(row => row.no)]);
      // 앞쪽을 다 처리하고 멈춘 경우에도 그 뒤에 남은 공고까지 찾아간다.
      const fresh = await read('fresh', {seen: half || plan.more || resume ? new Set() : new Set(known), today: today()});
      if (!Array.isArray(fresh.rows)) throw fail('SOURCE');
      const rows = [], skipped = [];
      for (const item of fresh.rows) {
        if (!validNo(item?.no) || known.has(item.no)) continue;
        known.add(item.no);
        const row = summary(item), regions = regionsOf(row);
        if (!row.title || expired(row, today()) || plan.passed.includes(row.no) ||
            (regions.length && !regions.includes(data.place.sido))) skipped.push(row.no);
        else rows.push(row);
      }
      const max = half ? 60 : 120;
      // 이번에 고르지 못하고 남긴 새 줄이 있을 때만 다음에도 처음부터 읽는다. 열째 쪽 너머는 어차피 읽지 않는다.
      const more = rows.length > max;
      const batch = rows.slice(0, max);
      for (let start = 0; start < Math.max(1, batch.length); start += 60) {
        const group = batch.slice(start, start + 60), last = start + 60 >= batch.length;
        const answer = group.length ? await ask({job: 'n1', rows: group.map(lineOf)}) : {picks: []};
        if (!Array.isArray(answer.picks)) throw fail('NETWORK');
        const picks = selections(group, answer.picks);
        await update((p, work) => {
          const seen = start === 0 ? skipped : [];
          group.forEach((row, index) => {
            const sure = picks.get(index + 1);
            if (sure && !p.passed.includes(row.no)) p.queue.push({...row, sure, fails: 0, misses: 0});
            else seen.push(row.no);
          });
          remember(p, seen);
          work.listed = last ? true : 1;
          p.more = !last || more;
          prune(p, today());
        });
      }
    }

    try {
      // 첫 요청에서 로그인이 끊기면 시작 기록도 남기지 않는다.
      prepare(plan);
      // 새로 나온 공고를 먼저 고르고, 지난 회차에 남긴 후보와 함께 우선순위대로 네 건을 읽는다.
      if (plan.work.listed !== true) await choose();
      await drain();
      await finish(fruitless(false));
    } catch (error) {
      check(s, signal);
      switch (error.code) {
        case 'LIMIT':
          await update(p => { p.later = error.later; });
          await done('later');
          break;
        case 'SOURCE':
        case 'FORMAT':
        case 'PROVIDER':
        case 'NETWORK':
          if (plan.work.tries >= 2) await finish(fruitless(true));
          else await update((p, work) => {
            work.tries++;
            work.why = 'retry';
            work.until = iso(serverNow(s) + RETRY);
          });
          break;
        case 'INPUT':
          await finish(fruitless(true));
          break;
        case 'LOGIN':
          // 서버가 이 로그인을 받지 않는다. 파일에는 적지 않고 30분 쉰 뒤 열렸는지부터 다시 묻는다.
          s.status = null;
          s.timer = null;
          s.pause = mark();
          notify(s);
          break;
        case 'CLOSED':
          cache(s, {open: false}, 6 * HOUR);
          break;
        case 'STALE':
          return 'STALE';
        default:
          throw error;
      }
    }
  }

  async function noteOpen(s, signal) {
    let wrote = false;
    await file(s, p => {
      if (!p.on) return false;
      const time = serverNow(s);
      if (time === null) { s.pendingOpen = true; return false; }
      s.pendingOpen = false;
      if (p.opened && kstDay(Date.parse(p.opened)) === kstDay(time)) return false;
      p.opened = iso(time);
      wrote = true;
    }, signal);
    return wrote;
  }
  async function cycle(s, signal, peek) {
    await allowed(s, signal);
    if (s.pause) {
      if (elapsed(s.pause) < RETRY) return;
      s.pause = null;
    }
    if (due(s)) await refresh(s, signal, peek);
    // 서버 시각을 알게 되면 미리 보는 때에도 밀린 창 열림부터 적는다.
    if (s.pendingOpen && s.anchor) await noteOpen(s, signal);
    if (peek || s.stale || !s.status?.open) return;
    for (let attempt = 0; attempt < 2; attempt++) {
      const {slot, plan: kind} = s.status;
      const data = await file(s, null, signal), p = data.bots.plan;
      if (!enabled(p) || slot <= p.lastSlot || (p.work && slot < p.work.slot)) return;
      if (holding(p, serverNow(s))) return;
      if (p.work?.slot === slot && Date.parse(p.work.until) > serverNow(s)) return;
      if (kind === 'free' && (!p.opened || serverNow(s) - Date.parse(p.opened) > 30 * DAY)) return;
      const info = await profile(s, signal);
      if (!ready(info)) return;
      s.running = true;
      notify(s);
      if (await round(s, signal, data, storeText(info, data.place)) !== 'STALE') return;
      await refresh(s, signal);
      if (!s.status?.open || s.status.slot <= slot) return;
    }
  }
  function schedule(s, again = false, peek = false) {
    if (!live(s)) return Promise.resolve();
    if (s.task) {
      // 열렸는지만 보는 사이에 온 차례는 묻히지 않고 이어서 돈다.
      if (again || (s.peeking && !peek)) s.again = true;
      return s.task;
    }
    s.peeking = peek;
    s.task = guard.tick({member: s.id, product: 'bots'}, async () => {
      do {
        s.again = false;
        s.job = new AbortController();
        const signal = AbortSignal.any([s.controller.signal, s.job.signal]);
        try { await cycle(s, signal, s.peeking); } catch (error) {
          // 알 수 없는 실패를 2분마다 되풀이하지 않게 이 로그인 동안 30분 쉰다.
          if (live(s) && !signal.aborted && !['AUTH_CHANGED', 'CANCELLED'].includes(error?.code)) s.pause = mark();
        } finally {
          s.peeking = false;
          s.job = null;
          if (s.running) { s.running = false; notify(s); }
        }
      } while (live(s) && s.again);
    }).finally(() => { s.task = null; });
    return s.task;
  }
  const clock = makeClock({
    account() {
      const s = session();
      return s && {synk_user_id: s.id, sessionGeneration: s.generation};
    },
    available: () => available(), now: loginTime,
    tick(account) {
      const s = session();
      if (s && matches(s, account)) return schedule(s);
    },
  });

  async function snapshot() {
    const s = session();
    if (!s) return result('LOGIN');
    try {
      await allowed(s);
      const info = await profile(s);
      let {place, bots: {plan: p}} = await file(s);
      check(s);
      // 이 판 전에 켜서 고른 세기가 적히지 않은 계정은 처음 받은 도는 세기로 굳힌다. 지금까지 보던 때와 같다
      if (p.on && !p.want && s.status?.open && Number.isInteger(s.status.level)) {
        const level = s.status.level;
        ({place, bots: {plan: p}} = await file(s, q => { if (!q.on || q.want) return false; q.want = level; }));
        check(s);
      }
      s.want = p.want;
      // 화면이 처음 읽을 때에는 시계를 기다리지 않고 열렸는지만 묻는다. 일은 시계가 시작한다.
      if (!s.timer && !s.peeked) {
        s.peeked = true;
        void schedule(s, false, true);
      }
      const time = serverNow(s), today = time === null ? '' : kstDay(time);
      const future = date => time !== null && Date.parse(date) > time ? stamp(date) : '';
      // known: 서버 상태를 한 번이라도 받았다(열리지 않은 계정과 아직 묻는 중을 가른다). want 고른 세기, top 요금제의 끝, level 실제로 도는 세기
      return {ok: true, key: s.key, open: !!s.status?.open, on: p.on, consent: p.consent, consentNow: BOT_CONSENT,
        known: !!s.status, want: p.want, top: s.status?.open ? s.status.top : null,
        place, ready: ready(info), level: s.status?.level || 1, next: future(s.status?.next),
        running: !!s.running && p.on, later: holding(p, time) ? stamp(p.later) : '',
        failed: !s.running && p.failed, lastAt: p.lastAt, posted: p.lastPosted,
        rows: p.on ? p.rows.filter(row => !p.passed.includes(row.no) && !expired(row, today) && here(row, place)) : [],
        // 요금제 구역의 「봇이 쓴 양」 줄(2단계 설계 10장): 열린 동안 서버가 준 것만 건넨다
        ...(s.status?.open && s.status.use ? {plan: s.status.plan, use: {pct: s.status.use.pct}} : {})};
    } catch (error) { return refused(s, error); }
  }
  async function source(s, no) {
    try {
      await allowed(s);
      const data = await file(s);
      check(s);
      if (!data.bots.plan.rows.some(item => item.no === no)) return result('VALUE');
      let opened;
      try { opened = await openSource(no); } catch { return result('SOURCE'); }
      check(s);
      return result(opened === false || opened?.ok === false ? 'SOURCE' : null);
    } catch (error) { return refused(s, error); }
  }
  async function apply(s, {type, no, ...where}, seq) {
    // 이 부탁 뒤에 끄기가 들어왔다. 켜기는 적지 않고, 곳을 바꿔도 다시 돌리지 않는다.
    const superseded = () => s.offAt > seq;
    try {
      await allowed(s);
      if (type === 'on') {
        if (!s.status?.open) return result('CLOSED');
        if (!ready(await profile(s))) return result('EMPTY');
      }
      let moved = false, changed = false;
      const saved = await file(s, (p, data) => {
        if (type === 'skip' || type === 'unskip') {
          p.passed = p.passed.filter(id => id !== no);
          if (type === 'skip') p.passed = [...p.passed, no].slice(-200);
          return;
        }
        if (type === 'off') {
          s.job?.abort();
          p.on = false;
          p.work = null;
          p.queue = [];
          s.pendingOpen = false;
          return;
        }
        if (type === 'level') {
          // 사무실의 업무 강도. 켜져 있을 때만 고른다. 같은 값이면 아무것도 바꾸지 않는다
          if (!p.on) throw fail('CLOSED');
          if (p.want === where.level) return false;
          p.want = where.level;
          changed = true;
          return;
        }
        if (type === 'on' && !s.status?.open) throw fail('CLOSED');
        if (type === 'on' && superseded()) throw fail('SUPERSEDED');
        const place = locationOf(where);
        // 같은 곳을 다시 적으면 아무것도 바꾸지 않는다. 곳이 바뀌었을 때만 하던 일과 그 곳에 딸린 기록을 비운다.
        if (place.sido !== data.place.sido || place.sigungu !== data.place.sigungu) {
          s.job?.abort();
          data.place = place;
          p.seen = [];
          p.lastSlot = '';
          p.queue = [];
          p.work = null;
          p.more = false;
          moved = true;
        }
        if (type === 'on') {
          p.on = true;
          p.consent = BOT_CONSENT;
          p.opened = iso(serverNow(s));
          // 처음 세기는 동의 표에서 본 찾는 때의 값이다. 끝이 나중에 올라도 저절로 오르지 않는다
          if (!p.want) p.want = Number.isInteger(s.status?.level) ? s.status.level : 1;
          return;
        }
        if (!moved) return false;
      });
      check(s);
      if (type === 'level') {
        // 이미 적혀 있고 그 세기로 묻고 있는 값을 다시 고르면 하던 회차와 쥐고 있던 상태를 그대로 둔다(카본 검수 H5)
        if (!changed && s.want === where.level) return result();
        // 세기를 바꾸면 쥐고 있던 서버 상태를 버리고 바로 다시 묻는다. 도는 회차는 멈추고 새 상태의 다음 때부터 새 세기로 돈다
        s.want = where.level;
        s.job?.abort();
        s.status = null;
        s.timer = null;
        notify(s);
        void schedule(s, true);
        return result();
      }
      // 켜면 동의 표에서 굳힌 세기를 그 뒤로 청한다. 켜기 전에 화면이 읽어 메모리의 값이 빈 값으로 굳었어도 끝을 청하지 않는다(카본 검수 H4)
      if (type === 'on') s.want = saved.bots.plan.want;
      notify(s);
      if ((type === 'on' || moved) && !superseded()) {
        s.pause = null;
        void schedule(s, true);
      }
      return result();
    } catch (error) { return refused(s, error); }
  }
  async function act(input) {
    const s = session();
    if (!s) return result('LOGIN');
    const {key, ...action} = plain(input) ? input : {};
    if (!validAction(action)) return result('VALUE');
    // 앞 계정이나 앞 로그인의 화면에서 만든 부탁이면 지금 계정에 적지 않는다.
    if (key !== s.key) return result('AUTH_CHANGED');
    if (action.type === 'source') return source(s, action.no);
    const seq = ++s.seq;
    // 끄기는 앞선 부탁을 기다리지 않고 하던 일부터 멈추고, 아직 적히지 않은 앞선 켜기를 무른다.
    if (action.type === 'off') {
      s.offAt = seq;
      s.job?.abort();
    }
    // 바꾸는 부탁은 받은 차례대로 적는다. 켜기가 가게 정보를 읽는 사이 온 끄기가 앞질러 적히지 않는다.
    const turn = s.acts.then(() => apply(s, action, seq));
    s.acts = turn.catch(() => {});
    return turn;
  }
  async function opened() {
    const s = session();
    if (!s) return;
    try {
      await allowed(s);
      // 뒤에서 도는 일과 같은 쓰기 차례 안에서 적고, 회차는 시계를 거쳐 로그인이 5분 이어진 뒤에만 시작한다.
      const wrote = await guard.tick({member: s.id, product: 'bots'}, () => noteOpen(s));
      if (wrote && s.status?.open && !closed) void Promise.resolve().then(() => clock.poll()).catch(() => {});
    } catch {}
  }
  function close() {
    closed = true;
    accountChanged();
    clock.close();
  }
  return {snapshot, act, opened, accountChanged, poke: () => closed ? undefined : clock.poll(), close};
}

module.exports = {createSolioBots, BOT_CONSENT};
