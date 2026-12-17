'use strict';
// 작업 표(솔리오 통합 합류 설계 3-2절). 버스, 모티프 포트, 게이트웨이가 판정에 쓰는 맥락을 메인이 RAM에만 든다.
// 화면과 페이지는 workId만 들고 다니고, 칸과 스코프와 등급은 여기 적힌 값으로만 판정한다. 등급과 제3자 표시는 올라가기만 한다.
const crypto = require('node:crypto');

const SENSITIVITY = Object.freeze(['daily_taste', 'work_strength', 'sensitive_derived', 'sensitive_raw']);
const THIRD_PARTY = Object.freeze(['no', 'unknown', 'yes']); // 거짓, 아직 모름, 참
const COMPARTMENTS = Object.freeze(['personal', 'company']);
const PROJECT_ID = /^[a-z0-9-]{1,40}$/;
const PRODUCT = /^[a-z][a-z0-9-]{0,39}$/;
const WORK_MS = 2 * 60 * 60 * 1000;

const fail = code => Object.assign(new Error(code), {code});
const memberHashOf = id => crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 16);
const higher = (list, a, b) => (list.indexOf(b) > list.indexOf(a) ? b : a);
/* 되돌려 보내기가 보는 판. 항목 글의 SHA-256이다 */
const versionOf = text => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

function originOf(origin) {
  if (origin == null) return null;
  const {product, itemRef, version} = origin;
  if (typeof product !== 'string' || typeof version !== 'string' || !PRODUCT.test(product) || typeof itemRef !== 'string' || !itemRef || itemRef.length > 200 || !/^[0-9a-f]{64}$/.test(version)) throw fail('VALUE');
  return Object.freeze({product, itemRef, version});
}
function scopeOf({compartmentId, scopeKind = 'self', projectId = null}) {
  if (!COMPARTMENTS.includes(compartmentId)) throw fail('VALUE');
  if (scopeKind === 'self') { if (projectId != null) throw fail('VALUE'); return {compartmentId, scopeKind, projectId: null}; }
  if (scopeKind !== 'client' || typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) throw fail('VALUE');
  return {compartmentId, scopeKind, projectId};
}

/* readKey: 지금 계정 열쇠 {generation, member}. holder는 그 표를 든 쪽이다. 메인 창은 'main', 곁창은 공장의 창 기록 id다 */
function createWorkTable({readKey, now = Date.now, random = () => crypto.randomBytes(16).toString('hex')} = {}) {
  const rows = new Map();
  const view = row => Object.freeze({...row, account: Object.freeze({...row.account})});
  const alive = row => {
    const key = readKey();
    return !!key?.member && row.account.generation === key.generation && row.account.memberHash === memberHashOf(key.member) && (row.expiresAt === null || now() < row.expiresAt);
  };
  function put({product, holder = 'main', sensitivity, thirdParty, origin = null, source = 'self', ...scope}) {
    const key = readKey();
    if (!key?.member) throw fail('SIGN_IN_REQUIRED');
    if (typeof product !== 'string' || !PRODUCT.test(product) || typeof holder !== 'string' || !holder) throw fail('VALUE');
    if (!SENSITIVITY.includes(sensitivity) || !THIRD_PARTY.includes(thirdParty)) throw fail('VALUE');
    const row = {workId: random(), product, holder, source, account: {memberHash: memberHashOf(key.member), generation: key.generation}, ...scopeOf(scope),
      sensitivity, thirdParty, origin: originOf(origin), expiresAt: holder === 'main' ? now() + WORK_MS : null};
    rows.set(row.workId, row);
    return view(row);
  }
  /* 지목한 작업 표. 다른 쪽이 든 표, 지난 표, 앞 계정의 표는 없는 것과 같다 */
  function get(workId, {holder = 'main', product = null} = {}) {
    const row = typeof workId === 'string' ? rows.get(workId) : null;
    if (!row) throw fail('WORK_UNKNOWN');
    if (!alive(row)) { rows.delete(workId); throw fail('WORK_EXPIRED'); }
    if (row.holder !== holder || (product !== null && row.product !== product)) throw fail('WORK_FORBIDDEN');
    return view(row);
  }
  return {
    /* 발급 경우표 ①: 서비스의 자기 일. 그 기록에 남은 값(floor)보다 낮아지지 않는다 */
    issue({sensitivity = 'work_strength', thirdParty = 'unknown', floor = null, ...rest}) {
      // 모르는 등급은 낮은 쪽으로 흘러내리지 않게 먼저 거절한다
      for (const [list, value] of [[SENSITIVITY, sensitivity], [THIRD_PARTY, thirdParty], [SENSITIVITY, floor?.sensitivity ?? sensitivity], [THIRD_PARTY, floor?.thirdParty ?? thirdParty]]) if (!list.includes(value)) throw fail('VALUE');
      return put({...rest, sensitivity: floor?.sensitivity ? higher(SENSITIVITY, sensitivity, floor.sensitivity) : sensitivity,
        thirdParty: floor?.thirdParty ? higher(THIRD_PARTY, thirdParty, floor.thirdParty) : thirdParty});
    },
    /* 발급 경우표 ③: 우편을 꺼낸 쪽이 우편에 확정된 값을 그대로 물려받는다. 보낸 쪽 표가 그사이 지워져도 상관없다 */
    inherit(mail, {product, holder = 'main'}) {
      return put({product, holder, source: 'relay', compartmentId: mail.compartmentId, scopeKind: mail.scopeKind, projectId: mail.projectId ?? null,
        sensitivity: mail.sensitivity, thirdParty: mail.thirdParty, origin: mail.origin ?? null});
    },
    get,
    /* 올리기만 한다. 낮은 값은 무시한다 */
    raise(workId, {sensitivity = null, thirdParty = null} = {}, options) {
      get(workId, options);
      const row = rows.get(workId);
      if (sensitivity !== null && !SENSITIVITY.includes(sensitivity) || thirdParty !== null && !THIRD_PARTY.includes(thirdParty)) throw fail('VALUE');
      if (sensitivity) row.sensitivity = higher(SENSITIVITY, row.sensitivity, sensitivity);
      if (thirdParty) row.thirdParty = higher(THIRD_PARTY, row.thirdParty, thirdParty);
      return view(row);
    },
    list: holder => [...rows.values()].filter(row => row.holder === holder && alive(row)).map(view),
    alive: workId => rows.has(workId) && alive(rows.get(workId)),
    dropHolder(holder) { for (const [id, row] of rows) if (row.holder === holder) rows.delete(id); },
    /* 삭제 차례 2번: 지우는 회원, 칸, 제품의 표만 */
    clearScope({member, compartment = null, product = null}) {
      const hash = memberHashOf(member);
      for (const [id, row] of rows) if (row.account.memberHash === hash && (!compartment || row.compartmentId === compartment) && (!product || row.product === product)) rows.delete(id);
    },
    clear() { rows.clear(); },
    size: () => rows.size,
  };
}

module.exports = {createWorkTable, SENSITIVITY, THIRD_PARTY, COMPARTMENTS, PROJECT_ID, WORK_MS, memberHashOf, versionOf, higher};
