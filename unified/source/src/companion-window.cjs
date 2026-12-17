'use strict';
// 곁창 공장(솔리오 통합 합류 설계 5-7절). calm-window.cjs와 estimate-window.cjs를 일반화한다.
// 제품은 명세(spec)만 주고, 창 설정, CSP, 요청 허용표, 권한, 이동 막기는 공장이 늘 건다. 제품마다 창은 하나다.
// - 묶은 페이지는 synk-companion://<key>/에서만 뜬다. 특권 선언은 main.cjs가 앱 준비 전에 한 번 하고, 처리기는 세션마다 여기서 한 번 단다.
// - 계정에 묶인 창은 (회원, 칸, 고객사)마다 메모리 세션을 쓰고, 닫을 때 그 저장소를 지운다. 묶인 회원이나 세대가 바뀌면 부순다.
// - 열기는 앞 창의 정리를 기다린 뒤 열쇠와 삭제 세대를 다시 보고, 페이지를 다 띄운 뒤에도 한 번 더 본다. 어긋나면 닫는다.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {preferences, inside} = require('./security.cjs');
const {COMPARTMENTS, PROJECT_ID, memberHashOf} = require('./work-table.cjs');

const SCHEME = 'synk-companion';
const CSP = "default-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";
const KEY = /^[a-z][a-z0-9-]{0,39}$/;
/* 닿을 수 없는 프록시. 묶은 페이지의 스킴 요청은 프록시를 타지 않고, WebRTC의 TCP 길만 여기서 막힌다 */
const DEAD_PROXY = Object.freeze({mode: 'fixed_servers', proxyRules: 'http://127.0.0.1:1', proxyBypassRules: '<-loopback>'});
const FILE_MAX = 32 * 1024 * 1024;
const MIME = Object.freeze({'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.wasm': 'application/wasm'});
const no = code => ({ok: false, code});
const parse = value => { try { return new URL(value); } catch { return null; } };

function specProblem(spec) {
  if (!KEY.test(spec?.key || '')) return 'KEY';
  if (!['bundled', 'remote'].includes(spec.entry?.kind)) return 'ENTRY';
  if (spec.entry.kind === 'bundled' && (typeof spec.entry.dir !== 'string' || !path.isAbsolute(spec.entry.dir))) return 'ENTRY_DIR';
  if (spec.entry.kind === 'remote') { const u = parse(spec.entry.url); if (u?.protocol !== 'https:' || u.username || u.password || !u.pathname.endsWith('/')) return 'ENTRY_URL'; if (spec.bridge !== 'none') return 'REMOTE_BRIDGE'; }
  if (!['none', 'account'].includes(spec.binding)) return 'BINDING';
  if (spec.bridge !== 'none' && (typeof spec.bridge !== 'object' || !spec.bridge || spec.binding !== 'account')) return 'BRIDGE';
  if (spec.binding === 'account' && (!Array.isArray(spec.compartments) || !spec.compartments.length || spec.compartments.some(c => !COMPARTMENTS.includes(c)))) return 'COMPARTMENTS';
  if (!['none', 'browser', undefined].includes(spec.externalLinks) || (spec.externalLinks === 'browser' && spec.bridge !== 'none')) return 'LINKS';
  return null;
}

function createCompanionFactory({BrowserWindow, session, shell, liveKey, writeGuard, workTable = null, preloadFor = () => undefined, accepting = () => true, onClosing = () => {},
  log = (...args) => console.warn('[companion]', ...args)}) {
  const windows = new Map(); // key → 창 기록
  const equipped = new WeakSet(); // 처리기를 단 세션
  const retiring = new Map(); // 세션 칸 이름 → 저장소 지우기
  const opening = new Map(); // key → 여는 중인 약속
  let serial = 0;

  function entryRules(spec) {
    const home = spec.entry.kind === 'bundled' ? `${SCHEME}://${spec.key}/` : spec.entry.url;
    const base = parse(home);
    // 글자 그대로의 주소가 아니라 출처와 입구 폴더로 본다. 그래서 페이지가 해시나 쿼리를 바꿔도 다리는 계속 돈다
    const within = value => { const u = parse(value); return !!u && u.protocol === base.protocol && u.host === base.host && !u.username && !u.password && u.pathname.startsWith(base.pathname); };
    return {home: spec.entry.kind === 'bundled' ? home + 'index.html' : home, within};
  }
  function serve(spec) {
    const root = path.resolve(spec.entry.dir), head = type => ({'content-type': type, 'content-security-policy': CSP, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'});
    const missing = () => new Response('', {status: 404, headers: head('text/plain; charset=utf-8')});
    return async request => {
      const u = parse(request.url);
      if (!u || u.host !== spec.key || !['GET', 'HEAD'].includes(request.method ?? 'GET')) return missing();
      let name;
      try { name = decodeURIComponent(u.pathname); } catch { return missing(); }
      if (name.includes('\0') || name.includes('\\')) return missing();
      const file = path.resolve(root, '.' + (name.endsWith('/') ? name + 'index.html' : name)), type = MIME[path.extname(file).toLowerCase()];
      if (!type || !inside(root, file)) return missing();
      try {
        // 입구 폴더 안의 링크가 밖을 가리키면 내주지 않는다
        const [realRoot, real] = await Promise.all([fs.realpath(root), fs.realpath(file)]);
        if (!inside(realRoot, real)) return missing();
        const info = await fs.stat(real);
        if (!info.isFile() || info.size > FILE_MAX) return missing();
        return new Response(request.method === 'HEAD' ? null : await fs.readFile(real), {status: 200, headers: head(type)});
      } catch { return missing(); }
    };
  }
  /* 세션마다 한 번만 단다. 메모리 칸도 이름이 같으면 앱이 사는 동안 같은 세션이 돌아온다 */
  async function equip(ses, spec, rules) {
    if (equipped.has(ses)) return;
    equipped.add(ses);
    const allowed = new Set(spec.permissions || []);
    const asks = (contents, permission, details) => allowed.has(permission) && rules.within(details?.requestingUrl || contents?.getURL?.() || '');
    ses.setPermissionRequestHandler((contents, permission, answer, details) => answer(asks(contents, permission, details)));
    ses.setPermissionCheckHandler((contents, permission, _origin, details) => asks(contents, permission, details));
    ses.webRequest.onBeforeRequest((details, answer) => answer({cancel: !rules.within(details.url)}));
    ses.on('will-download', event => event.preventDefault());
    if (spec.entry.kind === 'bundled') {
      ses.protocol.handle(SCHEME, serve(spec));
      await ses.setProxy(DEAD_PROXY);
    }
  }
  /* 창 하나를 닫는다. 페이지에는 알리기만 하고 기다리지 않는다 */
  function drop(record) {
    if (!record || record.closed) return;
    record.closed = true;
    if (windows.get(record.spec.key) === record) windows.delete(record.spec.key);
    workTable?.dropHolder(record.id);
    const {panel, ses, partition} = record;
    if (panel && !panel.isDestroyed()) { try { if (record.spec.bridge !== 'none') onClosing(panel.webContents); } catch { /* 이미 닫히는 중 */ } panel.destroy(); }
    if (record.spec.binding !== 'account' || !ses) return;
    const cleaned = Promise.resolve().then(() => Promise.all([ses.clearStorageData(), ses.clearCache?.()])).catch(error => log(record.spec.key, error?.message || 'CLEAR')).then(() => { if (retiring.get(partition) === cleaned) retiring.delete(partition); });
    retiring.set(partition, cleaned);
  }
  const fits = (record, key) => record.spec.binding === 'none' || (!!key && key.generation === record.account.generation && key.member === record.account.member);
  const scopeTarget = record => ({member: record.account.member, compartment: record.scope.compartmentId, product: record.spec.key});

  function createCompanionWindow(spec) {
    const problem = specProblem(spec);
    if (problem) throw Object.assign(Error(`COMPANION_SPEC_${problem}`), {code: 'VALUE'});
    const rules = entryRules(spec), size = {width: 1080, height: 800, minWidth: 390, minHeight: 430, ...spec.size};
    const external = value => { const u = parse(value); return spec.externalLinks === 'browser' && u?.protocol === 'https:' && !u.username && !u.password && !rules.within(value) ? u.href : null; };
    const hand = value => { const out = external(value); if (out) void Promise.resolve().then(() => shell.openExternal(out)).catch(() => null); };

    /* key와 call은 부른 때의 계정 열쇠와 삭제 세대다 */
    async function load(scope, key, call) {
      const bound = spec.binding === 'account';
      const project = bound && scope.scopeKind === 'client' ? `-p-${crypto.createHash('sha256').update(scope.projectId).digest('hex').slice(0, 16)}` : '';
      const partition = bound ? `synk-${spec.key}-m-${memberHashOf(key.member)}-${scope.compartmentId}${project}` : spec.partition || `persist:synk-${spec.key}`;
      const record = {id: `companion-${++serial}`, spec, scope, account: key, partition, panel: null, ses: null, closed: false, shown: false};
      const valid = () => !record.closed && accepting() && (!bound || (fits(record, liveKey()) && !writeGuard.deleting(scopeTarget(record)) && !writeGuard.stale(scopeTarget(record), call)));
      const refused = () => no(!bound || fits(record, liveKey()) ? (bound && (writeGuard.deleting(scopeTarget(record)) || writeGuard.stale(scopeTarget(record), call)) ? 'DATA_DELETING' : 'OPEN_FAILED') : 'AUTH_CHANGED');
      if (!valid()) return refused();
      await retiring.get(partition);
      if (!valid()) return refused();
      const ses = record.ses = session.fromPartition(partition);
      try { await equip(ses, spec, rules); } catch { equipped.delete(ses); return no('OPEN_FAILED'); }
      if (!valid()) return refused();
      const {partition: _name, ...safe} = preferences(spec.bridge === 'none' ? undefined : preloadFor(spec.key));
      const panel = record.panel = new BrowserWindow({title: spec.title || 'SYNK', ...size, show: false, autoHideMenuBar: true, backgroundColor: '#0a0a0a', webPreferences: {...safe, session: ses}});
      windows.set(spec.key, record);
      const contents = panel.webContents;
      if (spec.entry.kind === 'bundled') contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
      let status = 0, timer = null;
      const reveal = () => { if (record.shown || !valid() || status >= 400 || (spec.entry.kind === 'remote' && !status)) return; record.shown = true; panel.show(); panel.focus?.(); };
      contents.setWindowOpenHandler(({url}) => { hand(url); return {action: 'deny'}; });
      contents.on('will-navigate', (event, url) => { if (rules.within(url)) return; event.preventDefault(); hand(url); });
      contents.on('will-redirect', (event, url) => { if (!rules.within(url)) event.preventDefault(); });
      contents.on('will-attach-webview', event => event.preventDefault());
      contents.on('did-navigate', (_event, _url, code) => { status = Number(code) || 0; });
      if (!bound) panel.once('ready-to-show', reveal);
      panel.on('closed', () => drop(record));
      try {
        await new Promise((resolve, reject) => {
          // 이미 보인 창은 다 뜨지 않았어도 기다림만 끝낸다. 다음 부름이 막히지 않는다
          timer = setTimeout(() => { if (record.shown) resolve(); else reject(Error('COMPANION_TIMEOUT')); }, spec.showWithinMs ?? 20_000);
          panel.loadURL(rules.home).then(resolve, reject);
        });
        if (!valid()) { const why = refused(); drop(record); return why; }
        if (status >= 400) throw Error('COMPANION_UNAVAILABLE');
        reveal();
        if (!record.shown) { record.shown = true; panel.show(); panel.focus?.(); }
        return {ok: true, id: record.id};
      } catch {
        if (record.shown && !record.closed && status < 400) return {ok: true, id: record.id};
        const why = bound && !valid() ? refused() : no('OPEN_FAILED');
        drop(record);
        return why;
      } finally { clearTimeout(timer); }
    }
    const sameScope = (a, b) => spec.binding === 'none' || (a.compartmentId === b.compartmentId && a.scopeKind === b.scopeKind && (a.projectId ?? null) === (b.projectId ?? null));
    async function open(input = {}) {
      const scope = {compartmentId: input.compartmentId ?? null, scopeKind: input.scopeKind ?? 'self', projectId: input.projectId ?? null};
      if (spec.binding === 'account') {
        if (!spec.compartments.includes(scope.compartmentId)) return no('COMPARTMENT_FORBIDDEN');
        if (!['self', 'client'].includes(scope.scopeKind) || (scope.scopeKind === 'client') !== PROJECT_ID.test(scope.projectId || '')) return no('VALUE');
      }
      if (!accepting()) return no('NOT_AVAILABLE');
      // 누가 언제 불렀는지는 앞 부름을 기다리기 전에 잡는다. 기다리는 사이 계정이 바뀌거나 그 칸을 지웠으면 열지 않는다
      const bound = spec.binding === 'account', key = bound ? liveKey() : null;
      if (bound && !key?.member) return no('SIGN_IN_REQUIRED');
      const target = bound ? {member: key.member, compartment: scope.compartmentId, product: spec.key} : null, call = bound ? writeGuard.capture({key, product: spec.key, compartment: scope.compartmentId}) : null;
      // 기다리던 부름이 여럿이면 하나씩 잇는다. 함께 깨어나 창을 둘 만들면 앞 창이 기록에서 빠져 닫을 길이 없다
      while (opening.has(spec.key)) await opening.get(spec.key).catch(() => null);
      if (bound) {
        const at = liveKey();
        if (at?.generation !== key.generation || at?.member !== key.member) return no('AUTH_CHANGED');
        if (writeGuard.deleting(target) || writeGuard.stale(target, call)) return no('DATA_DELETING');
      }
      const now = windows.get(spec.key);
      if (now && !now.closed && fits(now, liveKey())) {
        if (sameScope(now.scope, scope)) { if (now.panel.isMinimized?.()) now.panel.restore(); now.panel.show(); now.panel.focus?.(); return {ok: true, id: now.id}; }
        // 다른 맥락으로 바꾸는 확인은 메인이 네이티브 창으로 먼저 묻는다. 확인 없이 온 부름은 지금 창을 지키고 거절한다
        if (input.replace !== true) return no('COMPANION_BUSY');
      }
      if (now) drop(now);
      const run = load(scope, key, call);
      opening.set(spec.key, run);
      try { return await run; } finally { if (opening.get(spec.key) === run) opening.delete(spec.key); }
    }
    return Object.freeze({key: spec.key, open, close: () => drop(windows.get(spec.key))});
  }

  return {
    createCompanionWindow,
    /* 보낸 쪽 네 겹 확인: 창 기록, webContents, 주 프레임, 보낸 프레임 주소의 출처와 경로. 맞으면 그 창의 기록 */
    senderOf(event) {
      for (const record of windows.values()) {
        const contents = record.panel?.webContents;
        if (record.closed || !contents || record.panel.isDestroyed() || event.sender !== contents || event.senderFrame !== contents.mainFrame) continue;
        if (record.spec.bridge === 'none' || !entryRules(record.spec).within(event.senderFrame?.url) || !fits(record, liveKey())) return null;
        return Object.freeze({id: record.id, key: record.spec.key, account: record.account, scope: record.scope});
      }
      return null;
    },
    /* 버스 3번: 묶인 회원이나 세대가 지금과 다른 창을 모두 부순다 */
    closeStale(key) { for (const record of [...windows.values()]) if (!fits(record, key)) drop(record); },
    /* 삭제 차례 2번 */
    closeScope(scope) { for (const record of [...windows.values()]) if (record.spec.binding === 'account' && record.account.member === scope.member && (!scope.compartment || scope.compartment === record.scope.compartmentId) && (!scope.product || scope.product === record.spec.key)) drop(record); },
    closeAll() { for (const record of [...windows.values()]) drop(record); return Promise.all([...retiring.values()]); },
    list: () => [...windows.values()].map(({id, spec, scope, account, partition}) => ({id, key: spec.key, scope, account, partition})),
  };
}

module.exports = {createCompanionFactory, specProblem, SCHEME, CSP, DEAD_PROXY};
