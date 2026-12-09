'use strict';
/*
 * SYNK Shield 등록 명세(마스터 5-3절). 0단계 합류 틀이 준비되면 desktop/src/products/에 이 파일을 가리키는 한 줄만 두면 된다:
 *   module.exports = require('../../../experiences/synk-shield/js/shield.manifest.cjs');
 * 점검실 「내 PC 진단」(menuKey 'pc')을 「PC 보안」 방으로 올려 흡수한다(새 커스텀 키 없음). 로그인 회원 전용.
 */
const path = require('node:path');
const { REQUEST_CHANNELS, ALERT_CHANNELS, AUX_CHANNELS, createShieldBridge, wipeData } = require('./shield-bridge.cjs');

const NATIVE_DIR = path.join(__dirname, '..', 'native');

let bridge = null;

/* 브리지가 아직 없을 때(앱 시작 전 회원 삭제 등)는 deps.paths(또는 deps 자체)의 경로를 풀어 순수 JS로 지운다 */
const pathsOf = deps => ({ ...((deps && deps.paths) || deps || {}) });
function wipeMember(memberHash, deps) {
  if (bridge) return bridge.lifecycle.wipeMember(memberHash);
  return wipeData({ ...pathsOf(deps), memberHash, wholeMember: true });
}
function wipeCompartment(memberHash, compartmentId, deps) {
  if (bridge) return bridge.lifecycle.wipeCompartment(memberHash, compartmentId);
  return wipeData({ ...pathsOf(deps), memberHash, compartmentId });
}

module.exports = Object.freeze({
  id: 'shield',
  key: 'shield',
  form: 'core',
  menuKey: 'pc',
  title: 'PC 보안',
  subtitle: 'SYNK Shield',
  ui: path.join(__dirname, '..', 'ui', 'index.html'),
  ipc: Object.freeze({ prefix: 'shield', channels: REQUEST_CHANNELS, alerts: ALERT_CHANNELS, aux: AUX_CHANNELS }),
  native: Object.freeze({ modulePath: path.join(NATIVE_DIR, 'shield-win-x64.node'), shaPath: path.join(NATIVE_DIR, 'shield-win-x64.sha256'), asarUnpack: true }),
  /* 메인이 한 번 부른다. deps: { ipcMain, getAccount, confirm, pickPath, send, paths, packaged, allowFallback, pcAudit, updater, mcpConfigs, cliPath, openExternal } */
  create(deps = {}) {
    bridge = createShieldBridge({ native: { modulePath: path.join(NATIVE_DIR, 'shield-win-x64.node'), shaPath: path.join(NATIVE_DIR, 'shield-win-x64.sha256') }, ...deps });
    return bridge;
  },
  provides: Object.freeze({
    checkUrls: (...a) => (bridge ? bridge.provides.checkUrls(...a) : Promise.resolve({ ok: false, error: 'EGRESS_GUARD_DOWN' })),
    piiMask: (...a) => (bridge ? bridge.provides.piiEngine.mask(...a) : Promise.reject(Object.assign(new Error('EGRESS_GUARD_DOWN'), { code: 'EGRESS_GUARD_DOWN' }))),
    piiUnmask: (...a) => (bridge ? bridge.provides.piiEngine.unmask(...a) : Promise.reject(Object.assign(new Error('EGRESS_GUARD_DOWN'), { code: 'EGRESS_GUARD_DOWN' }))),
    piiClear: (...a) => (bridge ? bridge.provides.piiEngine.clear(...a) : Promise.resolve({ ok: true })),
    get piiEngine() { return bridge ? bridge.provides.piiEngine : null; },
  }),
  lifecycle: Object.freeze({
    eager: true,
    start: () => bridge?.lifecycle.eager(),
    accountChanged: () => bridge?.lifecycle.accountChanged(),
    wipeVolatile: () => bridge?.lifecycle.wipeVolatile(),
    quit: () => bridge?.lifecycle.quit(),
    wipeMember: (memberHash, deps) => wipeMember(memberHash, deps),
    wipeCompartment: (memberHash, compartmentId, deps) => wipeCompartment(memberHash, compartmentId, deps),
  }),
  wipeMember: (memberHash, deps) => wipeMember(memberHash, deps),
  wipeCompartment: (memberHash, compartmentId, deps) => wipeCompartment(memberHash, compartmentId, deps),
});
