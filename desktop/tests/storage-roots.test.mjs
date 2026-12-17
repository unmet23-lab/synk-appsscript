// 저장 뿌리 전수표(설계 5-1절): userData 아래에 만드는 자리와 회원 자료에 쓰는 모듈이 표와 같은지 src를 모아 본다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '..', 'src');
const table = JSON.parse(readFileSync(path.join(here, 'storage-roots.json'), 'utf8'));
const {ROOTS, classifyPath, targets} = require('../src/storage-roots.cjs');
const files = readdirSync(src, {recursive: true}).map(String).filter(name => /\.(?:cjs|mjs|js)$/.test(name) && !/(?:^|[\\/])(?:native|motif-core)[\\/]/.test(name));
const text = new Map(files.map(name => [name.replaceAll('\\', '/'), readFileSync(path.join(src, name), 'utf8')]));
const SELF = new Set(['storage-roots.cjs', 'data-wipe.cjs', 'write-guard.cjs']);

/* path.join(<userData>, …)의 첫 마디들. 글자가 아니면 null */
const HOME = String.raw`(?:path\.resolve\((?:userData|app\.getPath\('userData'\))\)|app\.getPath\(['"]userData['"]\)|realUserData|userData)`;
const JOIN = new RegExp(String.raw`path\.(?:join|resolve)\(\s*${HOME}\s*,\s*((?:'[^']*'|"[^"]*"|[^,()]+)(?:\s*,\s*(?:'[^']*'|"[^"]*"))?)`, 'g');
const known = new Set(ROOTS.map(row => row.root));
function sitesOf(name, body) {
  const roots = new Set(), other = [];
  for (const [, args] of body.matchAll(JOIN)) {
    const parts = args.split(',').map(part => part.trim()), words = parts.map(part => /^(['"])(.*)\1$/.exec(part)?.[2] ?? null);
    if (words[0] === null) { other.push(parts[0]); continue; }
    const two = words[1] ? words[0] + '/' + words[1] : null;
    if (two && known.has(two)) roots.add(two); else if (known.has(words[0])) roots.add(words[0]); else other.push(words[0]);
  }
  for (const [, root] of body.matchAll(/memberBase\([^,()]+,\s*userData,\s*'([^']+)'\)/g)) roots.add(root);
  void name;
  return {roots, other};
}

test('표와 런타임 표(storage-roots.cjs)가 같은 뿌리를 같은 방식으로 적는다', () => {
  const pick = row => ({root: row.root, product: row.product, group: row.group, unit: row.unit, except: row.except, keyed: row.keyed, records: row.records?.map(r => r.file ?? r)});
  assert.deepEqual(table.roots.map(pick), ROOTS.map(pick));
  for (const row of table.roots) {
    for (const field of ['member', 'compartment', 'onMember', 'onCompartment']) assert.ok(row[field], row.root + ' ' + field);
    if (row.group !== 'pc' && row.keyed === false) assert.ok(row.why, row.root + ': 계정 열쇠를 대조하지 않는 까닭이 없다');
  }
});

test('userData 아래에 뿌리를 만드는 자리가 모두 표에 있다', () => {
  const seen = new Set();
  for (const [name, body] of text) {
    if (SELF.has(name)) continue;
    const {roots, other} = sitesOf(name, body), listed = table.sites[name] || [];
    for (const root of roots) { seen.add(root); assert.ok(listed.includes(root), `${name}: 표에 없는 뿌리 ${root}. tests/storage-roots.json과 src/storage-roots.cjs에 적는다`); }
    for (const word of other) {
      const ok = (table.files[name] || []).includes(word) || name in table.indirect;
      assert.ok(ok, `${name}: 표에 없는 userData 자리 ${word}`);
    }
    if (name in table.indirect) listed.forEach(root => seen.add(root));
  }
  for (const row of table.roots) if (!row.planned && row.root !== 'AiSubscriptions') assert.ok(seen.has(row.root), `${row.root}: 이제 아무도 만들지 않는 뿌리가 표에 남았다`);
  for (const name of [...Object.keys(table.sites), ...Object.keys(table.indirect), ...Object.keys(table.raw)]) assert.ok(text.has(name), `${name}: 없는 파일이 표에 남았다`);
});

test('이름을 돌려 적은 자리도 표의 뿌리다', () => {
  assert.equal(/ROOT_NAME\s*=\s*'([^']+)'/.exec(text.get('solio-chief-store.cjs'))[1], 'SolioChief');
  assert.equal(/ROOT_NAME\s*=\s*'([^']+)'/.exec(text.get('solio-shortform-store.cjs'))[1], 'SolioShortform');
  assert.match(text.get('solio-mentor.cjs'), /rel = \['Solio', 'Mentor'\]/);
  assert.match(text.get('solio-design-catalog.cjs'), /\['Solio', 'Office', /);
  assert.match(text.get('solio-bizplan.cjs'), /createFeatureStore\(path\.join\(userData,'Solio'\),io\)/);
});

test('userData 폴더 자신을 받는 자리가 늘지 않았다', () => {
  for (const [name, body] of text) {
    if (SELF.has(name)) continue;
    const found = [...body.matchAll(/(\w+)\(\{[^{}]*?\b(?:directory|root|cacheRoot):app\.getPath\('userData'\)/g)].map(m => m[1]);
    for (const maker of found) assert.ok((table.whole[name] || []).includes(maker), `${name}: ${maker}가 userData 폴더를 통째로 받는다. 회원 자료면 뿌리를 만들고 표에 적는다`);
  }
});

test('파일에 쓰는 모듈은 write-guard의 fs를 쓰거나, 쓰지 않는 까닭이 표에 있다', () => {
  const RAW = /require\((['"])(?:node:)?fs(?:\/promises)?\1\)(?!\.constants)/, WRITES = /\b(?:mkdir|mkdtemp|writeFile|appendFile|rename|copyFile|createWriteStream|cp|link|symlink)(?:Sync)?\(|'wx'|O_CREAT/;
  const guarded = [];
  // 주석과, 열기 깃발 상수만 꺼내는 줄은 빼고 본다
  const codeOf = body => body.split('\n').filter(line => !/^\s*(?:\/\/|\*|\/\*)/.test(line)).map(line => line.replace(/\{ ?constants(?:: ?\w+)? ?\} ?= ?require\('node:fs'\)/, '')).join('\n');
  for (const [name, body] of text) {
    const lines = codeOf(body);
    if (/require\(['"]\.{1,2}\/(?:\.\.\/)*write-guard\.cjs['"]\)/.test(lines)) guarded.push(name);
    if (!RAW.test(lines) || !WRITES.test(lines)) continue;
    assert.ok(name in table.raw, `${name}: node:fs로 바로 쓴다. 회원 자료면 write-guard.cjs의 fs로 바꾸고, 아니면 까닭을 storage-roots.json의 raw에 적는다`);
  }
  const must = Object.entries(table.sites).filter(([, roots]) => roots.some(root => ROOTS.find(row => row.root === root)?.group !== 'pc')).map(([name]) => name)
    .filter(name => /\b(?:mkdir|writeFile|rename|open)(?:Sync)?\(/.test(text.get(name)) && RAW.test(codeOf(text.get(name))) && !(name in table.raw));
  assert.deepEqual(must, [], '회원 자료 뿌리를 만드는 모듈이 node:fs로 바로 쓴다');
  for (const name of ['office-task-store.cjs', 'office-features.cjs', 'office-mail-vault.cjs', 'solio-member-file.cjs', 'solio-chief-store.cjs', 'solio-shortform-store.cjs', 'solio-pick-engine.cjs', 'solio-motif-desktop.cjs', 'solio-design-common.cjs', 'idea-thinking-store.cjs']) assert.ok(guarded.includes(name), name);
});

/* ── 서비스의 실제 이름과 표의 이름 ── */
const home = path.resolve('/tmp/synk-roots/userData'), me = 'member-aaaa-1111', other = 'member-bbbb-2222';
const sha = value => createHash('sha256').update(value).digest('hex');

test('회원 이름 식이 각 서비스의 식과 같다', () => {
  const at = classifyPath(home, {configFingerprint: 'fp', chatgptClientId: 'client-1'});
  const owned = (rest, compartment, product) => {
    const place = at(path.join(home, ...rest));
    assert.ok(place, rest.join('/'));
    assert.equal(place.owns(me), true, rest.join('/'));
    assert.equal(place.owns(other), false, rest.join('/'));
    assert.equal(place.compartment, compartment, rest.join('/'));
    assert.equal(place.product, product, rest.join('/'));
  };
  const {memberHashOf} = require('../src/solio-chief-store.cjs'), {memberFile} = require('../src/solio-member-file.cjs'), {memberSubjectHash} = require('../src/solio-design-common.cjs');
  const {ISSUER} = require('../src/chatgpt-identity.cjs');
  owned(['SolioChief', 'm-' + memberHashOf(me), 'personal', 'index.json'], 'personal', 'chief');
  owned(['SolioChief', 'm-' + memberHashOf(me), 'wipe.json'], '-', 'chief');
  owned(['SolioShortform', 'm-' + memberHashOf(me), 'company', 'store', 'a.json'], 'company', 'shortform');
  for (const root of ['SolioPrefs', 'SolioWorkflowConfig', 'SolioSiteProbe']) owned(path.relative(home, memberFile(path.join(home, root), me)).split(path.sep), '-', ROOTS.find(r => r.root === root).product);
  owned(['SolioPrefs', '.' + path.basename(memberFile('x', me)) + '.1234.tmp'], '-', 'prefs');
  const bots = path.basename(memberFile('x', me));
  for (const file of [bots, '.' + bots + '.1234.tmp', bots.replace('.json', '.broken.json')]) owned(['SolioBots', file], '-', 'bots');
  owned(['SolioCanon', memberSubjectHash(me), 'canon.json'], 'company', 'canon');
  owned(['SolioDesign', memberSubjectHash(me), 'meta.json'], 'company', 'design');
  owned(['motif', require('../src/solio-motif-desktop.cjs').subjectHashOf(me), 'company', 'events.enc'], 'company', 'motif');
  owned(['Office', me, 'tasks.json'], 'company', 'office');
  owned(['Office', me, 'pick', 'personal', 'self', 'matches.json'], 'personal', 'pick');
  owned(['Office', me, 'runs', 'personal', 'r1'], 'personal', 'office');
  owned(['ChatGPTConnection', sha(JSON.stringify([me, ISSUER, 'client-1'])) + '.enc.pending'], '-', 'chatgpt');
  owned(['DraftRecovery', sha('fp\0' + me) + '.enc'], '-', 'draft');
  owned(['CareNotifications', sha('fp\0' + me) + '.enc.0011.tmp'], '-', 'care');
  owned(['OfficeTaskRuns', 'claude-' + sha(me).slice(0, 16) + '-aB3dE9', 'settings.json'], 'company', 'office');
  for (const rest of [['motif', 'tokens.json'], ['SolioDesign', 'tokens.json'], ['motif', '.global.lock'], ['Office'], ['solio', 'pc-profile.json'], ['Session', 'x'], ['desktop-preferences.json'], ['OfficeTaskRuns', 'claude-aB3dE9']]) assert.equal(at(path.join(home, ...rest)), null, rest.join('/'));
  assert.equal(at(path.resolve('/tmp/synk-roots/elsewhere/Office/' + me)), null);
});

test('지울 자리: 회원 삭제는 모든 묶음, 칸 삭제는 그 칸과 company로 보는 자료만', () => {
  const rel = plan => [...plan.folder, ...plan.owner, ...plan.records].map(item => path.relative(home, item.file).replaceAll('\\', '/').replace(/m-[0-9a-f]+|[0-9a-f]{32,}/g, '<회원>'));
  const all = rel(targets(home, {member: me, compartment: null, product: null}));
  for (const row of ROOTS.filter(r => r.group !== 'pc')) assert.ok(all.some(at => at === row.root || at.startsWith(row.root + '/')), row.root);
  const personal = rel(targets(home, {member: me, compartment: 'personal', product: null}));
  assert.deepEqual(personal.sort(), ['Egress/<회원>/personal', `Office/${me}/pick/personal`, `Office/${me}/runs/personal`, 'SolioChief/<회원>/personal', 'SolioShortform/<회원>/personal', 'motif/<회원>/personal', 'motif/tokens.json'].sort());
  const company = rel(targets(home, {member: me, compartment: 'company', product: null}));
  // 칸 삭제는 봇 자료(SolioBots 자체와 그 아래 모든 경로)를 건드리지 않는다
  for (const at of [...company, ...personal]) assert.ok(at !== 'SolioBots' && !at.startsWith('SolioBots/'), at);
  const bots = targets(home, {member: me, compartment: null, product: 'bots'});
  assert.deepEqual(rel(bots), ['SolioBots']);
  assert.equal(bots.folder[0].prefix, 'm-' + sha(me));
  for (const root of ['BillingAssistant', 'Estimate', 'DraftRecovery', 'CareNotifications', 'ChatGPTConnection', 'SolioPrefs', 'SolioWorkflowConfig', 'SolioSiteProbe', 'Solio/Mentor']) assert.ok(!company.some(at => at.startsWith(root)), root);
  assert.ok(company.includes('OfficeTaskRuns') && company.includes(`Office/${me}`) && company.includes(`Office/${me}/pick/company`));
});
