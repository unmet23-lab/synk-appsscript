'use strict';
// 솔리오 「PC 보안 · 시작 프로그램 점검」의 본체 자리. main만 부른다.
// - 읽기만 한다. 보안 설정, 방화벽, 시작 프로그램을 바꾸지 않는다. 고칠 곳은 정해진 Windows 설정 화면(ms-settings:)만 열어 손님이 직접 고친다.
// - 결과는 회원 · 로그인 회차 묶음으로 메모리에만 둔다. 계정이 바뀌면 비운다.
const {collectSecurityAudit} = require('./pc-security-audit.cjs');
const {collectStartupAudit} = require('./pc-startup-audit.cjs');
const {buildAuditReport} = require('./pc-audit-report.cjs');

const SETTINGS = Object.freeze({
  windowsdefender: 'ms-settings:windowsdefender', startupapps: 'ms-settings:startupapps', windowsupdate: 'ms-settings:windowsupdate',
  lockscreen: 'ms-settings:lockscreen', powersleep: 'ms-settings:powersleep', deviceencryption: 'ms-settings:deviceencryption',
  // 방화벽 켜기 · 끄기는 「Windows 보안」 안에 있다. 설정을 바꾸지 않고 그 화면만 연다
  firewall: 'ms-settings:windowsdefender',
});
const SCOPES = Object.freeze(['all', 'security', 'startup']);
const fail = code => ({ok: false, code});

function createDesktopPcAudit({getAuthState, shell, platform = process.platform, collectSecurity = collectSecurityAudit,
  collectStartup = collectStartupAudit, now = Date.now, onChanged = () => {}}) {
  if (typeof getAuthState !== 'function') throw new TypeError('Invalid PC audit options');
  let cache = null; // {id, generation, security, startup, securityAt, startupAt}
  const running = new Map(); // part -> {held, promise}
  function login() {
    const auth = getAuthState();
    const id = auth?.signedIn === true ? auth.account?.synk_user_id : null;
    return typeof id === 'string' && id ? {id, generation: auth.sessionGeneration} : null;
  }
  const same = held => { const live = login(); return !!live && live.id === held.id && live.generation === held.generation; };
  const mine = held => cache && cache.id === held.id && cache.generation === held.generation ? cache : null;
  function changed() { try { onChanged(); } catch {} }

  function view(held) {
    const c = mine(held);
    let report = null;
    if (c?.security && c?.startup) { try { report = buildAuditReport(c.security, c.startup); } catch { report = null; } }
    return {ok: true, platform, security: c?.security ?? null, startup: c?.startup ?? null, report,
      checkedAt: {security: c?.securityAt ?? null, startup: c?.startupAt ?? null},
      running: [...running.entries()].filter(([, r]) => r.held.id === held.id && r.held.generation === held.generation).map(([part]) => part)};
  }

  async function snapshot() {
    const held = login();
    return held ? view(held) : fail('SIGN_IN_REQUIRED');
  }

  function collect(part, held) {
    const live = running.get(part);
    if (live && live.held.id === held.id && live.held.generation === held.generation) return live.promise;
    const work = part === 'security' ? collectSecurity : collectStartup;
    const promise = Promise.resolve().then(() => work({platform, now})).then(value => {
      if (!same(held)) return false;
      if (!mine(held)) cache = {id: held.id, generation: held.generation};
      cache[part] = value;
      cache[part + 'At'] = now();
      return true;
    }, () => false).finally(() => { if (running.get(part)?.promise === promise) running.delete(part); });
    running.set(part, {held, promise});
    return promise;
  }

  async function run(input) {
    const scope = input && typeof input === 'object' ? input.scope ?? 'all' : 'all';
    if (!SCOPES.includes(scope)) return fail('VALUE');
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    changed();
    const parts = scope === 'all' ? ['security', 'startup'] : [scope];
    const results = await Promise.all(parts.map(part => collect(part, held)));
    if (!same(held)) return fail('AUTH_CHANGED');
    changed();
    return results.every(Boolean) ? view(held) : {...view(held), ok: false, code: 'AUDIT_FAILED'};
  }

  async function openSetting(key) {
    if (typeof key !== 'string' || !Object.hasOwn(SETTINGS, key)) return fail('VALUE');
    if (platform !== 'win32') return fail('UNSUPPORTED');
    if (!login()) return fail('SIGN_IN_REQUIRED');
    try { await shell.openExternal(SETTINGS[key]); } catch { return fail('OPEN_FAILED'); }
    return {ok: true};
  }

  function accountChanged() {
    const held = login();
    if (!held || !mine(held)) cache = null;
    changed();
  }

  return {snapshot, run, openSetting, accountChanged};
}

module.exports = {createDesktopPcAudit, SETTINGS, SCOPES};
