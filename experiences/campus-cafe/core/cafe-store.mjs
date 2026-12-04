// 저장 봉투. 엔진과 화면 어느 쪽도 저장 바탕(localStorage, 바깥 앱, 메모리)을 직접 알지 않는다.
// 봉투: { v, savedAt, contentVersion, state }. 본판 하나와 바로 앞의 좋은 판(예비본) 하나를 둔다.
// 바탕의 getItem/setItem/removeItem은 값을 바로 돌려도 되고 Promise를 돌려도 된다(바깥 앱 저장).
// 읽기는 처음 한 번 기다리고, 쓰기는 기다리지 않고 뒤에서 한다(설계 13-1).
// 바탕이 Promise로 답하면 쓰기와 지우기를 부른 차례대로 하나씩 끝내, 늦게 끝난 옛 저장이 새 저장을 덮지 못하게 한다.

export const SAVE_PREFIX = 'synk.campusCafe.v1';
export const STORE_VERSION = 1;

// 짧은 해시(FNV-1a 32비트). 아주 긴 주인 글자를 줄일 때 뒤에 붙인다.
const hash32 = (str) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};

/**
 * 주인마다 다른 열쇠. 주인 글자는 잃지 않게 바꿔(퍼센트 인코딩, 점까지) 서로 다른 주인이 같은 열쇠를 쓰지 않는다.
 * 주인 열쇠에는 점이 없어서 예비본 꼬리 `.prev`와도 겹치지 않는다. 아주 길면 앞부분과 해시를 쓴다.
 * 주인이 없거나 빈칸뿐이면 local(혼자 돌 때). 주인 이름이 local이어도 u: 앞머리가 있어 섞이지 않는다.
 */
export function saveKeyFor(owner) {
  if (typeof owner !== 'string' || !owner.trim()) return `${SAVE_PREFIX}:local`;
  let enc = encodeURIComponent(owner).replace(/[.!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  if (enc.length > 96) enc = `${enc.slice(0, 80)}~${hash32(enc)}`;
  return `${SAVE_PREFIX}:u:${enc}`;
}

/** 시험과 저장 막힘 때 쓰는 메모리 바탕. */
export function memoryBackend(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    dump: () => Object.fromEntries(m),
  };
}

/** 사생활 창처럼 접근만으로 던지는 localStorage를 안전하게 감싼다. 쓸 수 없으면 null. */
export function browserBackend(win = globalThis) {
  try {
    const ls = win.localStorage;
    const probe = `${SAVE_PREFIX}.probe`;
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return null;
  }
}

async function readRaw(backend, key) {
  try {
    return { raw: await backend.getItem(key) };
  } catch {
    return { failed: true };
  }
}

function parseEnvelope(got, { version, validate, migrate }) {
  if (got.failed) return { ok: false, why: 'read-failed' };
  const raw = got.raw;
  if (raw == null) return { ok: false, why: 'empty' };
  let env;
  try {
    env = JSON.parse(raw);
  } catch {
    return { ok: false, why: 'not-json' };
  }
  if (!env || typeof env !== 'object' || !('state' in env)) return { ok: false, why: 'no-envelope' };
  if (env.v !== version) {
    if (typeof migrate !== 'function') return { ok: false, why: 'version' };
    try {
      env = migrate(env);
    } catch {
      return { ok: false, why: 'migrate-failed' };
    }
    if (!env || env.v !== version) return { ok: false, why: 'version' };
  }
  if (typeof validate === 'function' && !validate(env.state)) return { ok: false, why: 'invalid' };
  return { ok: true, env, text: typeof raw === 'string' ? raw : JSON.stringify(env) };
}

/**
 * @param {object} o
 * @param {{getItem,setItem,removeItem}|null} o.backend
 * @param {string} [o.key]  saveKeyFor(주인)
 * @param {(state:any)=>boolean} [o.validate]
 * @param {(env:any)=>any} [o.migrate]  옛 판 봉투를 이번 판으로 옮긴다(없으면 판이 다를 때 새로 시작)
 */
export function createStore({ backend, key = saveKeyFor('local'), version = STORE_VERSION, validate, migrate } = {}) {
  const backupKey = `${key}.prev`;
  const opts = { version, validate, migrate };
  let lastGood = null; // 마지막으로 읽었거나 쓴 좋은 봉투 글. 다음 저장 때 예비본이 된다.
  let tail = null; // 아직 끝나지 않은 앞 쓰기(Promise로 답하는 바탕일 때만). 실패해도 거절로 새지 않는다.
  const track = (p) => {
    const t = Promise.resolve(p).then(() => {}, () => {});
    tail = t;
    t.then(() => { if (tail === t) tail = null; });
  };
  // 쓰기 하나. 앞 쓰기가 끝나지 않았으면 그 뒤에 잇고, 아니면 바로 한다(바로 던지면 부른 쪽이 잡는다).
  const put = (fn) => {
    if (tail) return void track(tail.then(fn));
    const r = fn();
    if (r && typeof r.then === 'function') track(r);
  };
  return {
    key,
    backupKey,
    /** @returns {Promise<{state:any|null, contentVersion:string|null, source:'main'|'backup'|'none', problem?:string}>} */
    async load() {
      if (!backend) return { state: null, contentVersion: null, source: 'none', problem: 'no-storage' };
      const main = parseEnvelope(await readRaw(backend, key), opts);
      if (main.ok) {
        lastGood = main.text;
        return { state: main.env.state, contentVersion: main.env.contentVersion ?? null, source: 'main' };
      }
      const prev = parseEnvelope(await readRaw(backend, backupKey), opts);
      if (prev.ok) {
        lastGood = prev.text;
        return { state: prev.env.state, contentVersion: prev.env.contentVersion ?? null, source: 'backup', problem: main.why };
      }
      lastGood = null;
      return { state: null, contentVersion: null, source: 'none', problem: main.why === 'empty' ? undefined : main.why };
    },
    /**
     * 저장에 실패해도 던지지 않는다(놀이는 계속). 바로 던지지 않으면 true.
     * replaceBackup: 예비본도 지금 판으로 덮는다(기억을 지운 직후, 처음부터 다시 할 때).
     */
    save(state, { savedAt = 0, contentVersion = null, replaceBackup = false } = {}) {
      if (!backend) return false;
      let text;
      try {
        text = JSON.stringify({ v: version, savedAt, contentVersion, state });
      } catch {
        return false;
      }
      const prevText = replaceBackup ? text : lastGood;
      lastGood = text;
      try {
        if (prevText) put(() => backend.setItem(backupKey, prevText));
        put(() => backend.setItem(key, text));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      lastGood = null;
      if (!backend) return;
      try {
        put(() => backend.removeItem(key));
        put(() => backend.removeItem(backupKey));
      } catch {
        /* 지우지 못해도 다음 저장이 덮는다 */
      }
    },
  };
}
