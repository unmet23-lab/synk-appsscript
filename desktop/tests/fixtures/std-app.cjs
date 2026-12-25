'use strict';
/* 솔리오 표준을 앱의 진짜 뼈대(등록부, 수명주기, 쓰기 지킴이, 저장 자리 표, 끄는 차례)에 꽂은 앱 하나. 표준의 배선 시험과 여러 날을 흘려보내는 시험이 함께 쓴다.
   바깥은 흉내다. 사이트가 어떻게 답하는지는 app.sites에 적는다. 바깥으로 나가는 연결은 하나도 없다 */
const fs = require('node:fs'), path = require('node:path');
const {A, T0, home, memberFile} = require('../standard/세상.cjs');
const guard = require('../../src/write-guard.cjs'), {createRegistry} = require('../../src/registry.cjs'), {createLifecycle} = require('../../src/lifecycle.cjs'), {createQuitSequence} = require('../../src/quit-sequence.cjs');
const {createWorkTable} = require('../../src/work-table.cjs'), {classifyPath} = require('../../src/storage-roots.cjs');
const manifest = require('../../src/products/std.manifest.cjs'), {create, SURE} = require('../../src/standard/host.cjs');
const main = fs.readFileSync(path.join(__dirname, '../../src/main.cjs'), 'utf8').replace(/\r\n/g, '\n');

const SHOP = 'https://shop.example.com/', OK = {status: 'ok', reason: null, http: 200, certUntil: '2027-03-24'}, DOWN = {status: 'error', reason: 'HTTP_STATUS', http: 503, certUntil: '2027-03-24'}, LOST = {status: 'unknown', reason: 'NETWORK', http: null, certUntil: null};
const userOf = (id, gen) => (id ? {signedIn: true, account: {synk_user_id: id}, sessionGeneration: gen} : {signedIn: false, account: null, sessionGeneration: gen});
/* 회사 칸의 것을 두는 기능의 본보기. 아직 앱에는 없고 다음 봇들이 쓴다 */
const companyCard = {id: 'quote-notes', name: '견적 메모', bot: 'money', place: 'shop', goes: 'none', edits: {add: (d, v) => ({...d, list: [...d.list, v]})}, keeps: {of: 'company', v: 1, empty: () => ({list: []}), good: d => (Array.isArray(d.list) ? {data: d} : null)}, stops: [], undo: {no: '다시 적으시면 됩니다.'}};

/* 앱 하나. more는 host.cjs가 시험에서 바꿔 끼우는 것 */
function appOf({userData = home('app'), more = {}} = {}) {
  guard.resetForTest();
  const app = {userData, state: userOf(A, 1), renewing: null, t: T0, net: true, sites: {}, probes: [], opened: [], owners: [], heard: [], packaged: true, installed: true, rounds: []};
  app.probe = async (url, signal) => { app.probes.push(url); if (app.hold && !SURE.includes(url)) await app.hold.wait; if (signal?.aborted) return LOST; return app.sites[url] ?? (SURE.includes(url) ? (app.net === true ? OK : LOST) : app.net === true ? OK : LOST); };
  const lifecycle = createLifecycle({readAuth: () => app.state, readRenewing: () => app.renewing, deliver: (channel, value) => app.heard.push([channel, value]), registry: {accountChanged: (...a) => registry.accountChanged(...a), wipeVolatile: s => registry.wipeVolatile(s), disabled: () => registry.disabled()}, log() {}});
  const quit = createQuitSequence({quit() { app.quitted = true; }, steps: () => registry.quitSteps(), log() {}});
  const outside = {env: () => ({version: '0.6.37', platform: 'win32', packaged: app.packaged}), online: () => app.net !== false, open: async url => { app.opened.push(url); }, owner: id => app.owners.includes(id), round: cause => { app.rounds.push(cause); return app.round(cause); }};
  const registry = createRegistry({manifests: [{...manifest, service: ctx => create(ctx, {probe: app.probe, now: () => app.t, gatherMs: 5, afterMs: 10, settleMs: 5, ...more})}], fallback: {'std-host': outside}, handChannels: [], workTable: createWorkTable({readKey: () => lifecycle.live()}), writeGuard: guard, switching: () => lifecycle.switching(), log: (...a) => { (app.log ??= []).push(a.join(' ')); },
    host: {userData, accountStatus: () => app.state, liveKey: () => lifecycle.live(), platform: () => true, checkSender() {}, accepting: () => quit.accepting(), send: (c, v, k) => lifecycle.send(c, v, k)}});
  guard.configure({classifyPath: classifyPath(userData, {configFingerprint: 'f'}), currentKey: () => lifecycle.live(), blockedProduct: k => registry.isDisabled(k)});
  const handlers = new Map(); registry.register({handle: (c, f) => handlers.set(c, f)});
  const piece = main.slice(main.indexOf('function stdRound('), main.indexOf('\n}', main.indexOf('function stdRound(')) + 2); // 본체의 진짜 글을 그대로 돌린다
  app.round = new Function('runtime', 'smoke', 'packaged', 'noticeInstallOwner', 'writeGuard', 'lifecycle', 'quitSequence', 'registry', piece + '\nreturn stdRound;')({clientId: 'platform'}, false, true, () => app.installed, guard, lifecycle, quit, registry);
  const sign = async state => { app.state = state; guard.outside(() => lifecycle.publish(state)); await lifecycle.settled(); };
  const call = (door, input, key = lifecycle.announced()) => handlers.get('synk:solio-std-' + door)({}, {authKey: key, args: [input]});
  const look = (id = 'site-watch') => call('look', {id}), edit = async (id, name, input) => call('edit', {id, name, input, seen: (await look(id)).rev ?? 0});
  const hours = (on = true, lv = 1, bot = 'guard') => edit('bot-hours', 'set', {bot, on, time: '23:00', lv}), add = (url = SHOP, label = '내 가게') => edit('site-watch', 'add', {url, label});
  return Object.assign(app, {lifecycle, registry, quit, handlers, sign, call, look, edit, hours, add, std: () => registry.service('std'), told: () => app.heard.filter(([c]) => c === 'synk:solio-std-changed').flatMap(([, v]) => v.ids),
    file: (id, folder = 'SolioBots', who = A) => memberFile(path.join(userData, folder), who, id ? `.${id}.json` : '.json'), files: folder => (fs.existsSync(path.join(userData, folder)) ? fs.readdirSync(path.join(userData, folder)) : [])});
}
const started = async more => { const app = appOf(more); await app.sign(app.state); return app; };

module.exports = {main, guard, SHOP, OK, DOWN, LOST, userOf, companyCard, appOf, started};
