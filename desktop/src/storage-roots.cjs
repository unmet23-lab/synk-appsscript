'use strict';
// userData 아래 저장 뿌리 표(솔리오 통합 합류 설계 5-1절 「저장 뿌리 전수표」의 런타임 쪽).
// - 쓰기 확인(write-guard.cjs)은 classifyPath로 「이 자리가 누구의 어느 칸, 어느 제품 자료인지」를 묻고, 삭제 차례(data-wipe.cjs)는 같은 표로 지울 자리를 찾는다.
// - 이 표에 없는 뿌리가 src에 생기거나 tests/storage-roots.json과 어긋나면 tests/storage-roots.test.mjs가 깨진다.
// - 회원을 가르는 방식(nameOf)은 각 서비스의 코드와 같은 식이다. 서비스 쪽 식이 바뀌면 시험이 서비스가 실제로 만든 자리와 대 보고 잡는다.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {NO_COMPARTMENT} = require('./write-guard.cjs');

const sha256 = text => createHash('sha256').update(text).digest('hex');
/* 회원 번호 → 폴더나 파일 이름 조각 */
const plainId = id => id;
const short16 = id => 'm-' + sha256(id).slice(0, 16); // 치프, 숏폼, 새 제품의 memberHash
const full = id => 'm-' + sha256(id); // 사용자 설정(파일), 인계, 아이디어 사무실
const bare = id => sha256(id); // 결제 비서, 견적, 멘토
const subject = id => sha256('synk-solio-member:' + id).slice(0, 32); // 디자인, 정본
const motifSubject = id => sha256('synk-motif-subject:' + id).slice(0, 32); // 모티프는 자기 앞말을 쓴다(solio-motif-desktop.cjs subjectHashOf)
const chatgptName = (id, seeds) => (seeds.chatgptClientId ? sha256(JSON.stringify([id, seeds.chatgptIssuer || 'https://auth.openai.com', seeds.chatgptClientId])) : null);
const fingerprintName = (id, seeds) => (seeds.configFingerprint ? sha256(seeds.configFingerprint + '\0' + id) : null);
const RUN_DIR = /^(?:claude|console)-([0-9a-f]{16})-/;

/*
 * root      userData 아래 상대 경로(앞선 줄이 먼저 맞는다)
 * product   세대와 잠금이 쓰는 제품 이름
 * group     설계 표의 묶음: compartment(칸을 나눔) | office(칸을 나누지 않는 사무실 자료, 7단계 전 company) | runs(회원을 가르지 않는 실행 폴더) | member(그 밖의 회원 자료) | pc(이 PC와 로그인 자료)
 * split     회원을 가르는 방식: dir(회원 폴더) | file(회원 파일) | owner(파일 이름에 서버 설정 값이 섞임. 암호화한 글 안의 owner로도 가린다) | records(폴더는 하나, 기록에 회원이 적힘) | none
 * unit      삭제 단위: folder(폴더나 파일을 통째로) | children(자식만 골라) | records(서비스의 기록만 골라)
 * except    children일 때 빼는 하위 경로. 그 안은 같은 이름의 칸 폴더만 지운다
 * keyed     쓰기 확인이 계정 열쇠까지 대조하는지. false인 까닭은 why에 적는다(그 자리도 삭제 세대와 잠금은 늘 본다)
 */
const FINISHES = '로그인이 바뀐 뒤에 앞 계정의 하던 일을 「멈춤」으로 적어 마무리한다. 그 쓰기를 막으면 다음 로그인에 끝나지 않은 줄이 남는다.';
const ROOTS = Object.freeze([
  {root: 'SolioChief', product: 'chief', group: 'compartment', split: 'dir', nameOf: short16, unit: 'folder', keyed: true},
  {root: 'SolioShortform', product: 'shortform', group: 'compartment', split: 'dir', nameOf: short16, unit: 'folder', keyed: true},
  {root: 'Egress', product: 'egress', group: 'compartment', split: 'dir', nameOf: short16, unit: 'folder', keyed: true},
  {root: 'motif', product: 'motif', group: 'compartment', split: 'dir', nameOf: motifSubject, unit: 'folder', keyed: false, records: [{file: 'tokens.json', lock: '.global.lock', list: 'tokens', member: 'subject_hash', compartment: 'compartment_id'}],
    why: '지우기 유예가 끝난 칸은 로그아웃한 뒤에도 그 회원의 칸을 마저 파기한다. 토큰 폐기와 열쇠 돌리기도 여러 파일을 차례로 쓰므로 중간에 끊지 않는다.'},
  {root: 'Office', product: 'office', group: 'office', split: 'dir', nameOf: plainId, unit: 'children', except: ['pick', 'runs'], keyed: false, why: 'tasks.json과 answers/: ' + FINISHES},
  {root: 'OfficeWork', product: 'office', group: 'office', split: 'dir', nameOf: plainId, unit: 'folder', keyed: true},
  {root: 'Solio/Office', product: 'bizplan', group: 'office', split: 'dir', nameOf: plainId, unit: 'folder', keyed: false, why: '사업계획서 원클릭의 run.json과 finish.json: 서버에 맡긴 읽기를 로그인이 바뀐 뒤에도 되돌리거나 끝맺는다.'},
  {root: 'Solio/Mentor', product: 'mentor', group: 'member', split: 'dir', nameOf: bare, unit: 'folder', keyed: true},
  {root: 'SolioCanon', product: 'canon', group: 'office', split: 'dir', nameOf: subject, unit: 'folder', keyed: true},
  {root: 'SolioDesign', product: 'design', group: 'office', split: 'dir', nameOf: subject, unit: 'folder', keyed: true, records: [{file: 'tokens.json', lock: '.tokens.lock', list: 'tokens', member: 'subject_hash'}]},
  {root: 'OfficeMail', product: 'mail', group: 'office', split: 'dir', nameOf: plainId, unit: 'folder', keyed: true},
  {root: 'OfficeAutoReplyMail', product: 'mail', group: 'office', split: 'dir', nameOf: plainId, unit: 'folder', keyed: true},
  {root: 'OfficeHandoff', product: 'handoff', group: 'office', split: 'dir', nameOf: full, unit: 'folder', keyed: false, why: '책상 정리 장부: ' + FINISHES},
  {root: 'OfficeIdeaThinking', product: 'idea', group: 'office', split: 'dir', nameOf: full, unit: 'folder', keyed: false, why: '아이디어 회의 기록: ' + FINISHES},
  {root: 'OfficeTaskRuns', product: 'office', group: 'runs', split: 'records', nameOf: id => sha256(id).slice(0, 16), unit: 'records', keyed: false, why: '실행 폴더 이름에 회원 지문이 들어 있고, 실행이 끝나면 일감이 스스로 지운다.'},
  {root: 'OfficeFeatureRun', product: 'office', group: 'runs', split: 'none', unit: 'records', keyed: false, why: '기능 차례가 파일을 쓰지 않아 늘 비어 있다.'},
  {root: 'SolioPrefs', product: 'prefs', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  // 지원사업 찾기는 m-<이름>.json, 솔리오 표준의 기능은 m-<이름>.<기능>.json. 옛 판의 지우기도 두 가지를 함께 지운다
  {root: 'SolioBots', product: 'bots', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioBotWork', product: 'std', group: 'office', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioWorkflowConfig', product: 'workflow', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioOps', product: 'ops', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioOpsBackups', product: 'ops', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioShopHours', product: 'ops', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioOpsLibrary', product: 'ops', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioSiteProbe', product: 'std', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'SolioCalls', product: 'calls', group: 'member', split: 'file', nameOf: full, unit: 'folder', keyed: true},
  {root: 'BillingAssistant', product: 'billing', group: 'member', split: 'dir', nameOf: bare, unit: 'folder', keyed: true},
  {root: 'ChatGPTConnection', product: 'chatgpt', group: 'member', split: 'owner', nameOf: chatgptName, unit: 'folder', keyed: true},
  {root: 'Estimate', product: 'estimate', group: 'member', split: 'dir', nameOf: bare, unit: 'folder', keyed: true},
  {root: 'DraftRecovery', product: 'draft', group: 'member', split: 'owner', nameOf: fingerprintName, unit: 'folder', keyed: true},
  {root: 'CareNotifications', product: 'care', group: 'member', split: 'owner', nameOf: fingerprintName, unit: 'folder', keyed: true},
  ...['solio', 'PlatformUpdates', 'WorkBackupSetup', 'SolioCallStt', 'SolioTrail', 'AiSubscriptions', 'Session', 'StorageProbe', 'WorkspaceAuth', 'WorkspaceTeacher', 'Teacher', 'Installers']
    .map(root => ({root, product: null, group: 'pc', split: 'none', unit: 'none', keyed: false, why: '이 PC의 자료이거나 다른 앱의 로그인 자료다. 로그인 자료는 각 앱의 로그아웃이 지운다.'})),
  {root: 'estimate', product: null, group: 'pc', split: 'none', unit: 'none', keyed: false, why: '견적 비서가 읽기만 하는 메일 앱 설정(mail-clients.json)이다. 회원 자료는 Estimate/에 있다. Windows에서는 두 이름이 한 폴더라 위의 Estimate 줄이 먼저 맞고, 이 파일은 누구의 회원 폴더도 아니어서 남는다.'},
].map(row => Object.freeze(row)));

const win = process.platform === 'win32';
const key = text => (win ? text.toLowerCase() : text);
const COMPARTMENTS = Object.freeze(['personal', 'company']);

function baseOf(userData) {
  const given = path.resolve(userData);
  let real = null;
  return () => {
    // 서비스 가운데 일부는 userData의 실제 자리로 쓴다. 아직 없으면 생긴 뒤에 다시 본다
    if (real === null) { try { real = fs.realpathSync.native(given); } catch { /* 첫 실행 */ } }
    return real && key(real) !== key(given) ? [given, real] : [given];
  };
}
/* 뿌리 아래 남은 마디로 그 자리의 칸과 제품을 정한다. 칸을 나누는 뿌리에서 칸 폴더 밖의 자리(회원 폴더 자신, 두 칸이 함께 쓰는 파일)는 어느 칸의 것도 아니다.
   한 칸을 지울 때는 걸리지 않고 회원이나 제품을 통째로 지울 때만 걸린다 */
const cellOf = name => (COMPARTMENTS.includes(name) ? name : NO_COMPARTMENT);
function placeOf(row, rest) {
  if (row.group === 'compartment') return {compartment: cellOf(rest[1]), product: row.product, keyed: row.keyed};
  if (row.root === 'Office' && rest[1] === 'pick') return {compartment: cellOf(rest[2]), product: 'pick', keyed: true};
  if (row.root === 'Office' && rest[1] === 'runs') return {compartment: cellOf(rest[2]), product: 'office', keyed: false};
  return {compartment: row.group === 'member' ? NO_COMPARTMENT : 'company', product: row.product, keyed: row.keyed};
}
/* 쓰기 확인이 쓰는 경로 판정. 회원 자료의 자리가 아니면 null. seeds는 파일 이름에 서버 설정 값이 섞인 세 뿌리가 쓴다 */
function classifyPath(userData, seeds = {}) {
  const bases = baseOf(userData), names = new Map();
  const seedOf = () => (typeof seeds === 'function' ? seeds() || {} : seeds);
  const named = (row, id) => {
    const at = row.root + '\0' + id;
    if (names.has(at)) return names.get(at);
    const name = row.nameOf(id, seedOf());
    if (name) { if (names.size > 2000) names.clear(); names.set(at, name); }
    return name;
  };
  const rootsByKey = ROOTS.map(row => ({row, parts: row.root.split('/').map(key)}));
  return file => {
    let at = path.resolve(file);
    if (win && at.startsWith('\\\\?\\')) at = at.slice(4);
    for (const base of bases()) {
      const rel = path.relative(base, at);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
      const parts = rel.split(path.sep);
      const hit = rootsByKey.find(({parts: want}) => want.every((p, i) => parts[i] !== undefined && key(parts[i]) === p));
      if (!hit || hit.row.group === 'pc') return null;
      const {row} = hit, rest = parts.slice(hit.parts.length);
      if (!rest.length) return null; // 뿌리 폴더 자신은 누구의 것도 아니다
      const head = key(rest[0]);
      if (row.split === 'records') {
        const tag = RUN_DIR.exec(rest[0])?.[1];
        return tag ? {owns: id => typeof id === 'string' && named(row, id) === tag, ...placeOf(row, rest)} : null;
      }
      if (row.split === 'none') return null;
      if (row.split === 'dir') {
        if (row.records?.some(r => key(r.file) === head) || head.startsWith('.')) return null; // 여러 회원이 함께 쓰는 표와 잠금
        return {owns: id => typeof id === 'string' && key(named(row, id)) === head, ...placeOf(row, rest)};
      }
      // 파일: <이름>.json, <이름>.enc와 그 임시 파일(.<이름>.json.<무작위>.tmp, <이름>.enc.pending)
      const stem = head.replace(/^\./, '').split('.')[0];
      return {owns: id => { if (typeof id !== 'string') return false; const name = named(row, id); return name === null || key(name) === stem; }, ...placeOf(row, rest)};
    }
    return null;
  };
}

/*
 * 지울 자리. scope = {member, compartment, product}(compartment와 product가 null이면 모두).
 * folder: 이름을 바꿔 통째로 지우는 자리, owner: 암호문까지 열어 보아야 가리는 파일들의 폴더, records: 기록만 골라 지우는 자리
 */
function targets(userData, scope, seeds = {}) {
  const at = (...rest) => path.join(path.resolve(userData), ...rest), out = {folder: [], owner: [], records: []};
  const values = typeof seeds === 'function' ? seeds() || {} : seeds;
  const all = scope.compartment == null, company = all || scope.compartment === 'company';
  const wants = product => scope.product == null || scope.product === product;
  for (const row of ROOTS) {
    if (row.group === 'pc') continue;
    const dirs = row.root.split('/'), name = row.nameOf ? row.nameOf(scope.member, values) : null;
    if (row.root === 'Office') {
      if (all && scope.product == null) { out.folder.push({row, file: at(...dirs, name)}); continue; }
      if (company && wants('office')) out.folder.push({row, file: at(...dirs, name), children: true});
      for (const [leaf, product] of [['pick', 'pick'], ['runs', 'office']]) {
        if (wants(product)) out.folder.push({row, file: all ? at(...dirs, name, leaf) : at(...dirs, name, leaf, scope.compartment)});
      }
      continue;
    }
    if (!wants(row.product)) continue;
    if (row.group === 'member' && !all) continue;
    if (['office', 'runs'].includes(row.group) && !company) continue;
    if (row.group === 'runs') { out.records.push({row, file: at(...dirs), tag: name}); continue; }
    if (row.split === 'owner') { out.owner.push({row, file: at(...dirs), name}); continue; }
    if (row.split === 'file') { out.folder.push({row, file: at(...dirs), prefix: name}); continue; }
    out.folder.push({row, file: row.group === 'compartment' && !all ? at(...dirs, name, scope.compartment) : at(...dirs, name)});
    for (const record of row.records || []) out.records.push({row, file: at(...dirs, record.file), record, name});
  }
  return out;
}
/* 앱을 켤 때 지우다 만 이름을 찾을 부모 폴더들. depth는 뿌리 아래 몇 마디까지 부모가 되는지다 */
function parents(userData) {
  return ROOTS.filter(row => row.group !== 'pc')
    .map(row => ({dir: path.join(path.resolve(userData), ...row.root.split('/')), depth: row.group === 'compartment' ? 1 : row.root === 'Office' ? 1 : 0, inside: row.except || []}));
}

module.exports = {ROOTS, COMPARTMENTS, NO_COMPARTMENT, classifyPath, targets, parents, RUN_DIR, memberTag: id => sha256(id).slice(0, 16)};
