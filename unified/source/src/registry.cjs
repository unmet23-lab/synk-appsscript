'use strict';
// 등록부(솔리오 통합 합류 설계 5-3절). 제품 명세를 검사하고, 처리기를 한 번만 걸고, 수명 함수를 정한 차례로 부른다.
// - 틀린 명세는 그 제품만 끄고 앱은 뜬다. 같은 채널에 두 주인이 오면 뒤의 것을 끈다.
// - 처리기는 모두 accountCall 안에서 돈다. 이유 코드: LAUNCHER_ONLY, SIGN_IN_REQUIRED, ACCOUNT_SWITCHING, DATA_DELETING, AUTH_CHANGED, NOT_AVAILABLE.
// - 계정 전환(버스 6번)에서 마감을 넘기거나 오류를 낸 제품은 앱을 다시 켤 때까지 끈다. 꺼진 제품의 알림, 쓰기, 포트 호출은 받지 않는다.
const {createMotifPort} = require('./motif-port.cjs');
const {SENSITIVITY, COMPARTMENTS} = require('./work-table.cjs');

const FORMS = Object.freeze(['room', 'overlay', 'companion', 'core']);
const KEBAB = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const LIFECYCLE = Object.freeze(['accountChanged', 'wipeVolatile', 'quit', 'wipeStored']);
const no = code => ({ok: false, code});
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);

/* 명세 하나의 꼴. 맞으면 null, 틀리면 까닭 */
function manifestProblem(m) {
  if (!m || typeof m !== 'object') return 'NOT_OBJECT';
  if (!KEBAB.test(m.key || '')) return 'KEY';
  if (!FORMS.includes(m.form)) return 'FORM';
  if (typeof m.owner !== 'string' || !m.owner) return 'OWNER';
  if (m.needs !== undefined && (!Array.isArray(m.needs) || m.needs.some(n => !KEBAB.test(n || '') || n === m.key))) return 'NEEDS';
  if (m.provides !== undefined && (!plain(m.provides) || Object.values(m.provides).some(f => typeof f !== 'function'))) return 'PROVIDES';
  if (!Array.isArray(m.compartments) || !m.compartments.length || m.compartments.some(c => !COMPARTMENTS.includes(c))) return 'COMPARTMENTS';
  if (typeof m.service !== 'function') return 'SERVICE';
  if (m.ipc !== undefined) {
    const {prefix, verbs, validate = {}} = m.ipc || {};
    if (prefix !== m.key && prefix !== `solio-${m.key}`) return 'IPC_PREFIX';
    if (!plain(verbs) || Object.entries(verbs).some(([verb, run]) => !KEBAB.test(verb) || typeof run !== 'function')) return 'IPC_VERB';
    // 검사기가 없는 동작은 받지 않는다. 인자가 없는 동작도 없다는 것을 적는다
    if (!plain(validate) || Object.keys(verbs).some(verb => typeof validate[verb] !== 'function')) return 'IPC_VALIDATE';
  }
  if (m.events !== undefined && (!Array.isArray(m.events) || m.events.some(e => !KEBAB.test(e || '')))) return 'EVENTS';
  if (m.lifecycle !== undefined && (!plain(m.lifecycle) || LIFECYCLE.some(name => m.lifecycle[name] !== undefined && typeof m.lifecycle[name] !== 'function'))) return 'LIFECYCLE';
  if (m.relay !== undefined && (!plain(m.relay) || (m.relay.sends !== undefined && !plain(m.relay.sends)))) return 'RELAY';
  for (const send of Object.values(m.relay?.sends || {})) if (!SENSITIVITY.includes(send?.sensitivity)) return 'RELAY_SENSITIVITY';
  return null;
}

/* host: {userData, accountStatus, liveKey, platform(플랫폼 앱이고 연기 시험이 아닌지), checkSender(event), send(채널, 값, 열쇠), accepting()}
   fallback: 명세가 없는 동안 쓰는 대체 제공자 {<제품 키>: {<이름>: 함수}} */
function createRegistry({manifests = [], host, writeGuard, workTable, motif, fallback = {}, handChannels = [], switching = () => false,
  productMs = 2000, totalMs = 5000, log = (...args) => console.warn('[registry]', ...args)}) {
  const owners = new Map(handChannels.map(channel => [channel, 'hand']));
  const entries = new Map(), rejected = [];
  let registered = false;

  const reject = (key, reason) => { rejected.push({key, reason}); log(key, reason); };
  for (const manifest of manifests) {
    const key = typeof manifest?.key === 'string' ? manifest.key : '(이름 없음)', problem = manifestProblem(manifest);
    if (problem) { reject(key, problem); continue; }
    if (entries.has(key)) { reject(key, 'DUPLICATE_KEY'); continue; }
    const channels = manifest.ipc ? Object.keys(manifest.ipc.verbs).map(verb => `synk:${manifest.ipc.prefix}-${verb}`) : [];
    if (channels.some(channel => owners.has(channel))) { reject(key, 'CHANNEL_OWNED'); continue; }
    for (const channel of channels) owners.set(channel, key);
    entries.set(key, {key, manifest, channels, service: null, ctx: null, disabled: false});
  }
  /* 기대는 차례. 기대는 대상이 없거나 서로 물려 있으면 그 제품을 끈다 */
  const order = [];
  (function sort() {
    const done = new Set(), visiting = new Set();
    const visit = entry => {
      if (done.has(entry.key)) return !entry.disabled;
      if (visiting.has(entry.key)) return false;
      visiting.add(entry.key);
      for (const need of entry.manifest.needs || []) {
        const target = entries.get(need);
        if (target ? !visit(target) : !Object.hasOwn(fallback, need)) { entry.disabled = true; reject(entry.key, 'NEEDS_MISSING'); break; }
      }
      visiting.delete(entry.key); done.add(entry.key); order.push(entry);
      return !entry.disabled;
    };
    for (const entry of [...entries.values()]) visit(entry);
  })();

  const live = entry => !entry.disabled;
  function disable(entry, reason) {
    if (entry.disabled) return;
    entry.disabled = true; entry.service = null; entry.ctx = null;
    log(entry.key, reason, '앱을 다시 켤 때까지 쓰지 않습니다.');
    for (const other of entries.values()) if ((other.manifest.needs || []).includes(entry.key)) disable(other, 'NEEDS_DISABLED');
  }
  /* 다른 제품이 내주는 것. 같은 이름의 명세가 있으면 명세가 이기고, 없을 때만 대체 제공자를 쓴다 */
  function provider(key, name) {
    const entry = entries.get(key);
    if (entry && Object.hasOwn(entry.manifest.provides || {}, name)) {
      if (!live(entry)) return null;
      return (...args) => { if (!live(entry)) throw Object.assign(Error('NOT_AVAILABLE'), {code: 'NOT_AVAILABLE'}); return entry.manifest.provides[name](serviceOf(entry))(...args); };
    }
    return Object.hasOwn(fallback, key) && typeof fallback[key][name] === 'function' ? fallback[key][name] : null;
  }
  function context(entry) {
    const {manifest} = entry, usable = () => entry.ctx === ctx && live(entry), events = new Set(manifest.events || []);
    const refuse = () => { throw Object.assign(Error('NOT_AVAILABLE'), {code: 'NOT_AVAILABLE'}); };
    const ctx = Object.freeze({
      userData: host.userData, accountStatus: host.accountStatus, liveKey: host.liveKey, usable,
      // 지우기에서 RAM을 비우지 못해 버린 인스턴스가 뒤늦게 쓰지 못하게, 이 ctx가 살아 있을 때만 쓴다
      fs: writeGuard.gated(writeGuard.fs, usable), fsp: writeGuard.gated(writeGuard.fsp, usable),
      motif: createMotifPort({product: manifest.key, grant: manifest.motif, motif, workTable, usable}),
      egress: Object.freeze({run: async () => no('NOT_AVAILABLE')}), // 게이트웨이는 4단계에 열린다
      relay: Object.freeze({issue: input => (usable() ? workTable.issue({...input, product: manifest.key, holder: 'main'}) : refuse())}),
      needs: Object.freeze(Object.fromEntries((manifest.needs || []).map(key => [key, new Proxy({}, {get: (_t, name) => (typeof name === 'string' ? provider(key, name) ?? undefined : undefined)})]))),
      /* 화면 알림. 그 일을 시작한 계정 열쇠를 달고 나가며, 꺼진 제품과 명세에 없는 이름은 보내지 않는다.
         누가 시작했는지 모르는 알림(호출 맥락 밖)은 지금 계정의 것으로 치지 않고 버린다 */
      notify(event, value) {
        const key = writeGuard.current()?.key;
        if (!usable() || !events.has(event) || !key) return false;
        host.send(`synk:${manifest.ipc?.prefix ?? manifest.key}-${event}`, value, key);
        return true;
      },
    });
    entry.ctx = ctx;
    return ctx;
  }
  function serviceOf(entry) {
    if (!live(entry)) throw Object.assign(Error('NOT_AVAILABLE'), {code: 'NOT_AVAILABLE'});
    return entry.service ??= writeGuard.outside(() => entry.manifest.service(context(entry)));
  }
  const hook = (entry, name) => entry.manifest.lifecycle?.[name];

  /* 등록부 처리기가 모두 지나는 감싸개. 화면은 {authKey, args}를 싣는다 */
  async function accountCall(event, entry, verb, payload) {
    host.checkSender(event);
    if (!host.platform()) return no('LAUNCHER_ONLY');
    if (!live(entry) || !host.accepting()) return no('NOT_AVAILABLE');
    if (switching()) return no('ACCOUNT_SWITCHING');
    const state = host.accountStatus();
    if (state?.signedIn !== true || !state.account) return no('SIGN_IN_REQUIRED');
    const key = host.liveKey(), sent = payload?.authKey, args = Array.isArray(payload?.args) ? payload.args : [];
    const same = now => !!now && now.generation === key.generation && now.member === key.member;
    if (!key.member || !sent || !same(sent)) return no('AUTH_CHANGED');
    let input;
    try { input = entry.manifest.ipc.validate[verb](...args); } catch { input = null; }
    if (input === null || input === undefined || input === false) return no('VALUE');
    const compartment = COMPARTMENTS.includes(input?.compartment) ? input.compartment : null;
    if (compartment && !entry.manifest.compartments.includes(compartment)) return no('COMPARTMENT_FORBIDDEN');
    const call = writeGuard.capture({key, product: entry.key, compartment, channel: verb}), target = writeGuard.scopeTarget(call);
    if (writeGuard.deleting(target)) return no('DATA_DELETING');
    let result;
    try { result = await writeGuard.run(call, async () => entry.manifest.ipc.verbs[verb](serviceOf(entry), input === true ? undefined : input)); }
    catch (error) { result = no(typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,60}$/.test(error.code) ? error.code : 'NOT_AVAILABLE'); }
    if (!same(host.liveKey())) return no('AUTH_CHANGED');
    if (writeGuard.stale(target, call) || writeGuard.deleting(target)) return no('DATA_DELETING');
    return live(entry) ? result : no('NOT_AVAILABLE');
  }

  async function changeAccounts(state, key, list) {
    const until = Date.now() + totalMs;
    for (const entry of list) {
      if (!live(entry)) continue;
      const left = Math.min(productMs, until - Date.now());
      if (left <= 0) { disable(entry, 'ACCOUNT_CHANGE_TIMEOUT'); continue; }
      let timer;
      try {
        const turn = writeGuard.run(writeGuard.capture({key, product: entry.key}), () => hook(entry, 'accountChanged')(serviceOf(entry), state));
        await Promise.race([turn, new Promise((_, rejectTurn) => { timer = setTimeout(() => rejectTurn(Error('ACCOUNT_CHANGE_TIMEOUT')), left); })]);
      } catch (error) { disable(entry, error?.message || 'ACCOUNT_CHANGE_FAILED'); } finally { clearTimeout(timer); }
    }
  }

  return {
    entries: () => [...entries.values()].map(({key, channels, disabled, service}) => ({key, channels, disabled, created: !!service})),
    rejected: () => rejected.slice(),
    owners: () => new Map(owners),
    ownerOf: channel => owners.get(channel) ?? null,
    disabled: () => [...new Set([...rejected.map(r => r.key), ...[...entries.values()].filter(e => e.disabled).map(e => e.key)])].filter(key => KEBAB.test(key)),
    isDisabled: key => entries.get(key)?.disabled === true,
    provider, accountCall,
    service: key => (entries.has(key) ? serviceOf(entries.get(key)) : null),
    /* 앱이 뜰 때 한 번만 건다. 창을 다시 만들어도 다시 걸지 않는다 */
    register(ipcMain) {
      if (registered) return false;
      registered = true;
      for (const entry of entries.values()) for (const channel of entry.channels) {
        const verb = channel.slice(`synk:${entry.manifest.ipc.prefix}-`.length);
        ipcMain.handle(channel, (event, payload) => accountCall(event, entry, verb, payload));
      }
      return true;
    },
    /* 버스 6번. 부를 제품이 없으면 null이라 버스가 기다리지 않는다. 만들지 않은 서비스는 eager일 때만 만들어 부른다 */
    accountChanged(state, key) {
      const list = order.filter(entry => live(entry) && hook(entry, 'accountChanged') && (entry.service || entry.manifest.lifecycle.eager === true));
      return list.length ? changeAccounts(state, key, list) : null;
    },
    /* 버스 4번과 삭제 차례 3번. scope가 null이면 모두다. 실패한 제품은 인스턴스를 버리고 다음에 새로 만든다 */
    wipeVolatile(scope = null) {
      const failed = [];
      for (const entry of [...order].reverse()) {
        if (!entry.service || (scope?.product && scope.product !== entry.key)) continue;
        const service = entry.service, dropIt = error => { if (entry.service === service) { entry.service = null; entry.ctx = null; } log(entry.key, error?.message || 'WIPE_VOLATILE'); };
        // 기다리지 않는 자리라 늦게 실패한 것도 그때 버린다
        try { const out = hook(entry, 'wipeVolatile')?.(service, scope); if (out && typeof out.then === 'function') void out.then(null, dropIt); }
        catch (error) { failed.push(entry.key); dropIt(error); }
      }
      return failed;
    },
    /* 삭제 차례가 쓰는 제품 목록. 자료를 지우는 함수는 서비스 없이도 돈다 */
    wipeServices: () => [...entries.values()].map(entry => ({product: entry.key, compartments: entry.manifest.compartments,
      wipeVolatile: scope => (entry.service ? hook(entry, 'wipeVolatile')?.(entry.service, scope) : undefined),
      ...(hook(entry, 'wipeStored') ? {wipeStored: scope => hook(entry, 'wipeStored')(scope, {userData: host.userData})} : {})})),
    /* 그 제품이 등록부 것이면 인스턴스를 버린다(다음 호출 때 새로 만든다) */
    drop(key) { const entry = entries.get(key); if (!entry) return false; entry.service = null; entry.ctx = null; return true; },
    titles: () => [...entries.values()].map(entry => entry.manifest.title || entry.key),
    quitSteps: () => [...order].reverse().filter(entry => entry.service && hook(entry, 'quit')).map(entry => ({key: entry.key, stage: 0, run: () => { const service = entry.service; entry.service = null; entry.ctx = null; return hook(entry, 'quit')(service); }})),
  };
}

module.exports = {createRegistry, manifestProblem};
