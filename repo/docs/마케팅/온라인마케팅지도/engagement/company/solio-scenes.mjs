// 솔리오 장면 만들기(2단계 설계 9장). 앱이 사진 한 장과 정해 둔 움직임 하나를 보내면 30크레딧을 잡고 만드는 쪽에 맡긴다.
// 다 된 파일이 실제로 열리면 쓴 것으로 바꾸고, 실패하거나 맡긴 뒤 15분이 지나면 돌려준다. 돌려준 뒤 한 시간 안에 늦게 다 된 장면은 값 없이 준다.
// 글로 시키는 칸은 없다. 사진은 만드는 쪽에 넘긴 뒤 서버에 남기지 않는다. 다 된 파일은 사흘 동안 받을 수 있고, 끝난 일 줄은 30일 뒤 지운다.
// 만드는 쪽(producer)은 회사 이름(company), 다 된 파일을 내주는 호스트 목록(hosts)과 맡기기(submit), 보기(check), 거두기(collect) 세 함수로
// 바꿔 끼운다. 없으면 길이 닫혀 있고 앱에 단추가 보이지 않는다.
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault } from './entry-destinations.mjs';
import { SOLIO_CREDITS } from './solio-plans.mjs';

export const SOLIO_SCENES_PATH = '/api/native/solio/scenes';
export const SOLIO_SCENE_MOTIONS = Object.freeze(['push-in', 'pull-out', 'pan-left', 'pan-right', 'orbit']);
export const SOLIO_SCENE_LIMITS = Object.freeze({
  photoBytes: 4 * 1024 * 1024, bodyBytes: 6 * 1024 * 1024,
  lookMs: 10_000, sendMs: 60_000, askMs: 15_000, lostMs: 3 * 60_000,
  giveUpMs: 15 * 60_000, lateMs: 60 * 60_000, keepMs: 3 * 86_400_000, forgetMs: 30 * 86_400_000,
  // 한 차례에 함께 보는 일 수, 한 차례에 끝내 보는 줄 없는 잡기 수, 끝내지 못한 잡기를 건너뛰는 시간
  together: 6, strayBatch: 50, strayRetryMs: 10 * 60_000,
});
const KIND = 'solioScenes', LIVE = 'solioScenesLive', PRICE = SOLIO_CREDITS.prices.scene;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JOB = /^[\w.:-]{1,120}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
// 사진은 앞 몇 바이트로 종류를 확인한다. 이름만 사진인 파일은 맡기지 않는다
const PHOTO = {
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};

class SceneFault extends Error {
  constructor(status, code, retryable = false) { super(code); this.status = status; this.code = code; this.retryable = retryable; }
}
const fault = (status, code, retryable = false) => new SceneFault(status, code, retryable);
// 기다리다 시간이 다 된 것. 만드는 쪽이 던진 오류와 가르려고 따로 둔다
class Late extends Error { constructor() { super('timeout'); } }
// 운영 기록에는 만드는 쪽이나 장부가 돌려준 오류 글을 적지 않는다(받은 사진이 섞여 올 수 있다). 늦음, 우리 오류 이름, 그 밖만 가른다
const reasonOf = error => (error instanceof Late ? 'timeout' : error instanceof SceneFault ? error.code : 'error');
// 받을 주소: 호스트 이름이 있는 https 주소이고, 아이피나 이 서버 안쪽 이름, 아이디와 비밀번호가 붙은 주소가 아니며, 만드는 쪽이 파일을 내준다고
// 밝힌 호스트(그 아래 이름 포함)다. 서버는 이 주소로만 첫 바이트를 받아 보니, 만드는 쪽이 엉뚱한 주소를 주어도 다른 곳에 요청하지 않는다
function safeUrl(url, hosts) {
  if (typeof url !== 'string' || url.length > 2048 || !/^https:\/\/[^/?#\s@\\]+(?:[/?#]\S*)?$/.test(url)) return false;
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return host.includes('.') && !/^[\d.]+$/.test(host) && !host.startsWith('[') && !/(^|\.)(localhost|local|internal)$/.test(host)
    && hosts.some(h => host === h || host.endsWith('.' + h));
}
// 거둔 파일은 받을 주소이고 영상이며 비어 있지 않아야 받는다. 실제로 열리는지는 opens가 따로 본다
const playable = (file, hosts) => !!file && safeUrl(file.url, hosts) && /^video\//.test(String(file.type || '')) && Number(file.size) > 0;
const exactKeys = (input, keys) => !!input && typeof input === 'object' && !Array.isArray(input)
  && Object.keys(input).every(k => keys.includes(k)) && keys.every(k => k in input);
function within(work, ms) {
  let timer;
  const stop = new Promise((_, fail) => { timer = setTimeout(() => fail(new Late()), ms); timer.unref?.(); });
  return Promise.race([work, stop]).finally(() => clearTimeout(timer));
}

export function createSolioScenes({ store, credits = null, producer = null, identity, body, send, now = () => Date.now(),
  stopping = () => false, clientAddress = createClientAddress(), limits = {}, log = () => {}, fetchImpl = globalThis.fetch } = {}) {
  if (!store || typeof identity !== 'function' || typeof body !== 'function' || typeof send !== 'function') throw new TypeError('장면 설정을 확인해 주세요.');
  if (producer && !['submit', 'check', 'collect'].every(k => typeof producer[k] === 'function')) throw new TypeError('만드는 쪽은 맡기기, 보기, 거두기를 갖춰야 합니다.');
  // 앱은 단추 옆에 사진을 어느 회사에 보내는지 적는다. 이름이 없는 만드는 쪽으로는 길을 열지 않는다
  const company = producer && typeof producer.company === 'string' ? producer.company.trim() : '';
  if (producer && (!company || company.length > 80)) throw new TypeError('만드는 쪽의 회사 이름(80자 안)이 있어야 합니다.');
  // 다 된 파일을 내주는 호스트 목록(열 개까지, 작은 글자). 이 호스트가 아닌 주소의 파일은 받지 않는다
  const hosts = producer && Array.isArray(producer.hosts) ? [...producer.hosts] : [];
  if (producer && (!hosts.length || hosts.length > 10 || !hosts.every(h => typeof h === 'string' && h.length <= 253 && safeUrl(`https://${h}/`, [h])))) {
    throw new TypeError('만드는 쪽이 파일을 내주는 호스트 목록이 있어야 합니다.');
  }
  if (producer && typeof fetchImpl !== 'function') throw new TypeError('다 된 파일을 열어 볼 fetch가 있어야 합니다.');
  const L = { ...SOLIO_SCENE_LIMITS, ...limits }, attempts = createAttemptLimiter({ limit: 120, windowMs: 60_000, maxEntries: 2000, now });
  const open = () => !!(producer && credits);
  const keyOf = (user, ask) => `${user}:${ask.toLowerCase()}`;
  const iso = at => new Date(at).toISOString();

  function view(row) {
    const at = now();
    const state = row.state === 'holding' ? 'working' : row.state === 'done' && at >= row.keep ? 'expired' : row.state;
    return { ask: row.ask, motion: row.motion, state, charged: row.charged, free: !!row.free,
      ...(state === 'done' ? { url: row.url, until: iso(row.keep) } : {}), at: iso(row.at) };
  }

  // 크레딧을 끝내고 줄을 바꾸는 일은 한 거래에서 한다. 이미 끝난 줄이면 아무것도 바꾸지 않는다.
  // 판매 설정이 바뀌어 다른 MODE에서 잡은 몫이면 쓴 것으로 셀 수 없어 돌려주고 장면은 값 없이 준다. charged는 지갑이 실제로 쓴 수로 적는다
  function finish(user, ask, change) {
    return store.transaction(() => {
      const row = store.get(KIND, keyOf(user, ask));
      if (!row || ['done', 'failed'].includes(row.state)) return row;
      const next = change(row);
      if (!next) return row;
      const out = { ...row, ...next.row };
      if (next.settle) {
        let done = credits.settle(user, { id: row.hold, used: next.settle.used, why: next.settle.why });
        if (!done.ok && done.code === 'MODE') done = credits.settle(user, { id: row.hold, used: 0, why: 'scene-mode' });
        if (!done.ok && done.code !== 'NONE') throw fault(503, 'TEMPORARY_UNAVAILABLE', true);
        out.charged = done.ok && done.used > 0;
      }
      store.put(KIND, keyOf(user, ask), out);
      if (['done', 'failed'].includes(out.state)) store.remove(LIVE, keyOf(user, ask));
      return out;
    });
  }
  const refund = why => ({ settle: { used: 0, why } });
  // 일을 끝낸다(실패). 아직 돌려주지 않았으면 이때 돌려준다
  const end = why => r => (r.free ? { row: { state: 'failed' } } : { ...refund(why), row: { state: 'failed' } });
  // 시간은 만드는 쪽이 받아들인 때(맡긴 답을 받은 때)부터 잰다. 12-17 전의 줄은 맡긴 때부터 잰다
  const since = row => row.accepted || row.at;

  async function make(user, input) {
    if (!open()) throw fault(503, 'SCENES_CLOSED');
    const { ask, motion, type, photo } = input;
    // 글자가 아닌 값(배열 따위)은 글자로 바꿔 보지 않고 받지 않는다
    if (![ask, motion, type, photo].every(x => typeof x === 'string')) throw fault(400, 'INVALID_INPUT');
    if (!UUID.test(ask) || !SOLIO_SCENE_MOTIONS.includes(motion) || !Object.hasOwn(PHOTO, type)) throw fault(400, 'INVALID_INPUT');
    if (!photo || photo.length % 4 || !BASE64.test(photo)) throw fault(400, 'INVALID_INPUT');
    const bytes = Buffer.from(photo, 'base64');
    if (!bytes.length || bytes.length > L.photoBytes) throw fault(413, 'PHOTO_TOO_LARGE');
    if (!PHOTO[type](bytes)) throw fault(400, 'INVALID_INPUT');
    const key = keyOf(user, ask), at = now();
    // 같은 요청 번호가 다시 오면 새로 만들지 않고 그 일의 지금 상태를 돌려준다
    const made = store.transaction(() => {
      const prior = store.get(KIND, key);
      if (prior) return { prior };
      const hold = 'scene:' + ask.toLowerCase();
      // 잡기의 기한은 일이 가장 늦게 끝나는 때다. 맡긴 답은 맡긴 뒤 3분 안에 받아야 받아들인 것으로 보니(그 뒤는 잃은 것), 받아들인 때 + 75분은
      // 이 기한보다 이르다
      const held = credits.hold(user, { id: hold, what: 'scene', n: PRICE, until: at + L.lostMs + L.giveUpMs + L.lateMs });
      // 줄은 지웠지만(30일) 지갑에 같은 요청 번호의 기록이 남아 있으면 그 번호는 이미 쓴 것이다. 새로 잡지 못했으니 맡기지 않는다
      if ((held.ok && held.again) || held.code === 'TAKEN') return { error: fault(409, 'ASK_USED') };
      if (!held.ok) return { error: held.short ? fault(402, 'CREDITS_SHORT') : fault(503, 'TEMPORARY_UNAVAILABLE', true) };
      const row = { v: 1, user, ask: ask.toLowerCase(), motion, hold, state: 'holding', job: '', at, accepted: 0, charged: false, free: false, url: '', keep: 0 };
      store.put(KIND, key, row);
      store.put(LIVE, key, { user, ask: row.ask, at });
      return { row };
    });
    if (made.error) throw made.error;
    if (made.prior) return view(made.prior);
    let job = '';
    try {
      const sent = await within(producer.submit({ photo: bytes, type, motion, ask: made.row.ask }), L.sendMs);
      job = typeof sent?.id === 'string' && JOB.test(sent.id) ? sent.id : '';
    } catch (error) {
      log({ event: 'solio-scene-submit-failed', reason: reasonOf(error) });
    }
    // 맡긴 답을 받지 못했으면 실패로 보고 돌려준다. 받았으면 그때부터 15분을 잰다. 맡긴 뒤 3분이 지나서야 받은 답(서버가 멈췄던 때)은 기한 보기처럼
    // 잃은 것으로 보고 돌려준다. 그래서 받아들인 때는 자르지 않고 적어도 일이 끝나는 때(받아들인 때 + 75분)가 크레딧 잡기의 기한보다 이르다
    const row = finish(user, made.row.ask, r => r.state !== 'holding' ? null
      : !job ? { ...refund('scene-unsent'), row: { state: 'failed' } }
      : now() - r.at >= L.lostMs ? end('scene-lost')(r)
      : { row: { state: 'working', job, accepted: now() } });
    return view(row);
  }

  function look(user, ask) {
    if (typeof ask !== 'string' || !UUID.test(ask)) throw fault(400, 'INVALID_INPUT');
    const row = store.get(KIND, keyOf(user, ask));
    if (!row) throw fault(404, 'NONE');
    return view(row);
  }

  // 시간만 보는 차례. 만드는 쪽을 부르지 않으니 만드는 쪽이 늦어도 돌려주기와 끝내기가 제때 된다. 계속 볼 일이면 참을 돌려준다
  function deadline(user, ask) {
    const row = store.get(KIND, keyOf(user, ask));
    if (!row || ['done', 'failed'].includes(row.state)) { store.remove(LIVE, keyOf(user, ask)); return false; }
    // 맡기기 도중 서버가 멈춰 일 번호를 적지 못한 줄은 실패로 보고 돌려준다(사진을 남기지 않으니 다시 맡길 수 없다)
    if (row.state === 'holding') {
      if (now() - row.at >= L.lostMs) finish(user, ask, r => (r.state === 'holding' ? end('scene-lost')(r) : null));
      return false;
    }
    const age = now() - since(row);
    // 늦게 다 된 장면을 기다리는 한 시간도 지났으면 끝낸다
    if (age >= L.giveUpMs + L.lateMs) { finish(user, ask, end('scene-slow')); return false; }
    // 15분이 지나면 먼저 돌려주고, 한 시간까지는 늦게 다 된 장면을 값 없이 주려고 계속 본다
    if (age >= L.giveUpMs && !row.free) finish(user, ask, r => (r.free ? null : { ...refund('scene-slow'), row: { free: true } }));
    return true;
  }

  // 만드는 쪽을 부르는 수. 늦어서 기다리기를 그만둔 부르기도 실제로 끝날 때까지 센다. 여섯이 부르는 중이면 새로 부르지 않고 다음 차례에 다시 본다.
  // 그래서 만드는 쪽이 늦어도 그쪽으로 나가는 부르기는 여섯을 넘지 않는다
  let calling = 0;
  function call(work) {
    calling += 1;
    const run = Promise.resolve().then(work);
    run.then(() => { calling -= 1; }, () => { calling -= 1; });
    return within(run, L.askMs);
  }

  // 맡긴 일을 본다. 다 되면 파일이 실제로 열리는지 확인한 뒤 준다. 거두지 못했거나 열어 보지 못했으면(만드는 쪽이나 파일 서버가 잠깐 답하지 않음)
  // 다음 차례에 다시 본다. 열 수 없는 파일을 주면 실패로 본다
  async function step(user, ask) {
    if (calling >= L.together) return;
    const row = store.get(KIND, keyOf(user, ask));
    if (!row || row.state !== 'working' || !producer) return;
    let state = 'unknown';
    try { state = await call(() => producer.check(row.job)); } catch { state = 'unknown'; }
    if (state === 'done') {
      if (calling >= L.together) return;
      let file;
      try { file = await call(() => producer.collect(row.job)); } catch { file = undefined; }
      if (file === undefined) return;
      const seen = playable(file, hosts) ? await opens(file.url) : 'bad';
      if (seen === 'ok') return deliver(user, ask, file.url);
      if (seen === 'later') return;
      state = 'failed';
    }
    if (state === 'failed') finish(user, ask, end('scene-failed'));
  }

  // 다 된 장면을 준다. 받아들인 뒤 15분 안이면 쓴 것으로 바꾸고, 15분이 지났으면 돌려주고(아직이면) 값 없이 준다. 75분이 지났으면 끝난 일이라
  // 주지 않는다. 때는 주는 거래 안에서 다시 잰다(만드는 쪽을 보는 사이에도 시간이 흐른다)
  function deliver(user, ask, url) {
    finish(user, ask, r => {
      const age = now() - since(r);
      if (age >= L.giveUpMs + L.lateMs) return end('scene-slow')(r);
      const late = !!r.free || age >= L.giveUpMs;
      const pay = late ? (r.free ? {} : refund('scene-slow')) : { settle: { used: PRICE, why: null } };
      return { ...pay, row: { state: 'done', url, keep: now() + L.keepMs, free: late } };
    });
  }

  // 다 된 파일이 실제로 열리는지 첫 바이트를 받아 본다. 'ok' 열림, 'bad' 열 수 없는 파일, 'later' 파일 서버가 잠깐 답하지 않음(다음 차례에 다시).
  // 옮겨 가라는 답은 받을 주소일 때만 세 번까지 따라간다. 헤더만으로는 열린다고 보지 않고 본문의 첫 조각을 받아 본다
  async function opens(url) {
    let target = url;
    for (let hop = 0; hop < 4; hop++) {
      let response;
      try {
        response = await within(fetchImpl(target, { method: 'GET', headers: { range: 'bytes=0-0' }, redirect: 'manual', signal: AbortSignal.timeout(L.askMs) }), L.askMs);
      } catch { return 'later'; }
      try {
        const status = Number(response.status);
        if ([301, 302, 303, 307, 308].includes(status)) {
          let next;
          try { next = new URL(String(response.headers.get('location') || ''), target).href; } catch { return 'bad'; }
          if (!safeUrl(next, hosts)) return 'bad';
          target = next;
          continue;
        }
        if (status === 429 || status >= 500) return 'later';
        if (status !== 200 && status !== 206) return 'bad';
        const type = String(response.headers.get('content-type') || '').toLowerCase();
        if (type && !/^(video\/|application\/octet-stream|binary\/octet-stream)/.test(type)) return 'bad';
        // 206이면 적힌 전체 크기가(모른다는 *도 받는다), 200이면 적힌 크기가(적지 않았으면 본다) 0이 아니어야 한다
        if (status === 206) {
          const total = /\/(\d+|\*)\s*$/.exec(String(response.headers.get('content-range') || ''))?.[1];
          if (total !== '*' && !(Number(total) > 0)) return 'bad';
        } else {
          const length = response.headers.get('content-length');
          if (length !== null && !(Number(length) > 0)) return 'bad';
        }
        return await firstBytes(response);
      } catch {
        return 'later';
      } finally {
        try { await response?.body?.cancel?.(); } catch {}
      }
    }
    return 'bad';
  }
  // 본문의 첫 조각을 받아 본다. 값이 있으면 'ok', 본문이 없거나 아무것도 없이 끝나면 'bad', 빈 조각만 이어지거나 늦으면 'later'(늦음은 opens가 받는다)
  async function firstBytes(response) {
    const reader = response.body?.getReader?.();
    if (!reader) return 'bad';
    try {
      return await within((async () => {
        for (let i = 0; i < 8; i++) {
          const part = await reader.read();
          if (part?.value?.length > 0) return 'ok';
          if (!part || part.done) return 'bad';
        }
        return 'later';
      })(), L.askMs);
    } finally {
      try { await reader.cancel(); } catch {}
    }
  }

  // 10초마다: 모든 일의 기한을 보고(만드는 쪽을 부르지 않는다), 줄 없는 잡기와 오래된 줄을 정리한 뒤, 맡긴 일을 여섯씩 함께 보는 묶음을 띄운다.
  // 묶음은 한 번에 하나만 돌고, 묶음이 오래 걸려도(만드는 쪽이나 파일 서버가 늦음) 다음 차례의 기한 보기와 정리는 기다리지 않는다.
  // 만드는 쪽 연결이 빠져 길이 닫혀도 계속 돈다. 그때는 일의 상태를 모르는 것으로 보고 15분에 돌려주고 75분에 끝낸다.
  // 어느 단계가 실패해도 기록만 남기고 다음 단계로 간다. 돌려주는 약속은 지금 도는 묶음이 끝나는 때이고 실패를 던지지 않는다
  let stepping = null;
  function tick() {
    if (!credits || stopping()) return stepping || Promise.resolve();
    const live = [];
    try {
      for (const x of store.all(LIVE)) {
        if (stopping()) break;
        try { if (deadline(x.user, x.ask)) live.push(x); } catch (error) { log({ event: 'solio-scene-step-deferred', reason: reasonOf(error) }); }
      }
    } catch (error) { log({ event: 'solio-scene-tick-failed', stage: 'live', reason: reasonOf(error) }); }
    try { settleStray(); } catch (error) { log({ event: 'solio-scene-tick-failed', stage: 'stray', reason: reasonOf(error) }); }
    try { sweep(now()); } catch (error) { log({ event: 'solio-scene-tick-failed', stage: 'sweep', reason: reasonOf(error) }); }
    if (!stepping && producer && live.length) {
      let next = 0;
      const worker = async () => {
        while (next < live.length && !stopping()) {
          const x = live[next++];
          try { await step(x.user, x.ask); } catch (error) { log({ event: 'solio-scene-step-deferred', reason: reasonOf(error) }); }
        }
      };
      stepping = Promise.all(Array.from({ length: Math.min(L.together, live.length) }, worker)).finally(() => { stepping = null; });
    }
    return stepping || Promise.resolve();
  }

  // 기한이 지났는데 줄이 없거나 끝난 줄의 장면 잡기를 끝낸다(맡기기 거래가 잡기만 남기고 깨진 때, 되살린 사본). 끝난 줄이 쓴 것으로 적혀 있으면
  // 그대로 끝내고 그 밖에는 돌려준다. 아직 살아 있는 줄(기한 보기의 돌려주기가 실패하고 있는 줄)의 잡기는 기한 보기에 맡긴다.
  // 끝내지 못한 잡기와 살아 있는 줄의 잡기는 이 프로세스에서 10분 동안 건너뛰어, 앞자리를 차지해 뒤의 잡기를 막지 않게 한다
  const retry = new Map();
  function settleStray() {
    const at = now();
    for (const [key, t] of retry) if (t <= at) retry.delete(key);
    let tried = 0;
    for (const due of credits.overdue(L.strayBatch + retry.size, 'scene')) {
      if (tried >= L.strayBatch) break;
      const key = due.user + ' ' + due.id;
      if (retry.has(key)) continue;
      const ask = String(due.id).replace(/^scene:/, '');
      const row = UUID.test(ask) ? store.get(KIND, keyOf(due.user, ask)) : null;
      if (row && !['done', 'failed'].includes(row.state)) { retry.set(key, at + L.strayRetryMs); continue; }
      tried += 1;
      const used = row?.state === 'done' && row.charged ? PRICE : 0;
      try {
        const done = store.transaction(() => {
          const first = credits.settle(due.user, { id: due.id, used, why: used ? null : 'scene-lost' });
          return !first.ok && first.code === 'MODE' ? credits.settle(due.user, { id: due.id, used: 0, why: 'scene-mode' }) : first;
        });
        if (!done.ok && done.code !== 'NONE') retry.set(key, at + L.strayRetryMs);
      } catch {
        retry.set(key, at + L.strayRetryMs);
      }
    }
  }

  // 끝난 일 줄은 30일 뒤 지운다(같은 요청 번호를 다시 받아 줄 기간). 한 시간에 한 번만 훑는다
  let swept = -Infinity;
  function sweep(at) {
    if (at - swept < 3_600_000) return;
    swept = at;
    for (const row of store.all(KIND)) {
      if (['done', 'failed'].includes(row.state) && at - row.at >= L.forgetMs) store.remove(KIND, keyOf(row.user, row.ask));
    }
  }

  const handler = async function solioScenes(req, res, url) {
    if (url.pathname !== SOLIO_SCENES_PATH) return false;
    try {
      if (stopping()) throw fault(503, 'TEMPORARY_UNAVAILABLE', true);
      if (req.method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      if (url.search) throw fault(400, 'INVALID_INPUT');
      if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw fault(400, 'INVALID_INPUT');
      try { attempts.reserve(clientAddress(req)); } catch (error) { if (error.status === 429) throw fault(429, 'RATE_LIMITED', true); throw error; }
      // 로그인부터 본다. 로그인하지 않은 부르기는 본문을 읽지 않고 401로 끝난다
      let user;
      try { user = await identity(req); } catch (error) { if (isEntryFault(error)) throw fault(error.status, error.code, error.retryable); throw fault(503, 'TEMPORARY_UNAVAILABLE', true); }
      if (!UUID.test(user || '')) throw fault(503, 'TEMPORARY_UNAVAILABLE', true);
      user = user.toLowerCase();
      let input;
      try { input = await body(req, { maxBytes: L.bodyBytes, maxChars: L.bodyBytes }); } catch (error) { throw error.status === 413 ? fault(413, 'PHOTO_TOO_LARGE') : fault(400, 'INVALID_INPUT'); }
      const op = input?.op;
      let result;
      // 단추 옆에 사진을 어느 회사에 보내는지 적도록 만드는 쪽의 이름을 함께 준다
      if (op === 'status' && exactKeys(input, ['op'])) result = { ready: open(), price: PRICE, motions: SOLIO_SCENE_MOTIONS, maxBytes: L.photoBytes, ...(open() ? { to: company } : {}) };
      else if (op === 'make' && exactKeys(input, ['op', 'ask', 'motion', 'type', 'photo'])) result = await make(user, input);
      else if (op === 'look' && exactKeys(input, ['op', 'ask'])) result = look(user, input.ask);
      else throw fault(400, 'INVALID_INPUT');
      send(res, 200, { version: 1, ...result });
      return true;
    } catch (error) {
      const safe = error instanceof SceneFault ? error : fault(503, 'TEMPORARY_UNAVAILABLE', true);
      if (!res.headersSent && !res.writableEnded) send(res, safe.status, { error: { code: safe.code, retryable: safe.retryable } });
      return true;
    }
  };
  handler.tick = tick;
  handler.open = open;
  return handler;
}
