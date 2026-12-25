'use strict';
/* 솔리오 표준 시험의 도우미. 가짜 세상 하나, 죽을 수 있는 앱, 가짜 우체국과 AI.
   바깥으로 나가는 연결은 하나도 없다. 시각은 w.t 하나로만 흐르고, 파일은 임시 폴더에 진짜로 쓴다 */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const SRC = process.env.SOLIO_SRC || path.resolve(__dirname, '../../src'), need = f => require(path.join(SRC, f));
const {memberFile, fsp} = need('solio-member-file.cjs'), {createStandard} = need('standard/solio-standard.cjs'), {OWN} = need('standard/solio-card.cjs');
const A = 'member-a-0001', B = 'member-b-0002', MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const at = s => new Date(s).getTime(), T0 = at('2026-12-24T15:00:00'); // 이 PC의 시각으로 읽는다. 어느 시간대의 PC에서 돌려도 같다

/* 임시 폴더 하나. 시험이 끝나면 통째로 지운다 */
let root = null;
function home(name) {
  root ??= fs.mkdtempSync(path.join(process.env.SOLIO_STD_TMP || os.tmpdir(), 'solio-std-'));
  const dir = path.join(root, name + '-' + crypto.randomBytes(3).toString('hex')); fs.mkdirSync(dir); return dir;
}
const sweep = () => { if (root) fs.rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 50}); root = null; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (ok, ms = 10000) => { for (let i = 0; !(await ok()); i++) { if (i >= ms / 10) throw new Error('기다리던 일이 일어나지 않음'); await wait(10); } }; // 얼굴을 보고 정하는 물음(async)도 답을 기다린다
/* 문. 시험이 열어 줄 때까지(open) 하던 일이 그 자리에 서 있다. 시계에 기대지 않으므로 PC가 바빠도 일의 차례가 같다. 세상의 hold에 걸면 AI와 우체국과 점검이 그 앞에서 기다린다 */
const gate = () => { let open; const wait = new Promise(r => { open = r; }); return {wait, open}; };
/* 하루를 흘려보낸다. 앞 세 시간은 5분마다, 그 뒤는 한 시간마다 앱의 시계가 온다 */
const day = async (w, tick) => { for (let i = 0; i < 57; i++) { w.t += i < 36 ? 5 * MIN : HOUR; await tick(); } };
const oops = (c, more) => Object.assign(new Error('x'), {code: c, ...more});
const allLogs = [];

/* 가짜 세상 하나. net: ok, off(선이 빠짐), portal(이어진 듯하지만 되지 않음. 카페 와이파이의 로그인 화면) */
function world(net = 'ok') {
  const w = {net, user: A, gen: 1, t: T0, sent: [], ai: 0, log: [], opened: [], asked: [], full: false, lv: 2, own: OWN, plan: 3, no: null, price: 30000, mails: [], stages: ['public'], told: []};
  w.auth = () => (w.user ? {signedIn: true, sessionGeneration: w.gen, account: {synk_user_id: w.user}} : {signedIn: false});
  w.now = () => w.t;
  w.online = async sure => { w.asked.push(!!sure); return w.net === 'ok' || (w.net === 'portal' && !sure); };
  // 남은 공간이 없는 PC: 여는 것은 되고 쓰는 것에서 막힌다. 디스크에 새기기까지 기다리는 것만 뺀다(시험이 빨라지고 순서는 그대로다)
  w.io = {...fsp, open: async (...a) => { const h = await fsp.open(...a); h.sync = async () => {}; if (w.full && String(a[0]).endsWith('.tmp')) h.writeFile = async () => { throw oops('ENOSPC'); }; return h; }};
  // 표준에 이어 주는 것은 늘 이만큼이다
  w.wire = (u, cards, more) => {
    const std = createStandard({cards, userData: u, getAuthState: w.auth, now: w.now, online: w.online, io: w.io, app: '0.6.37', settleMs: 5, log: l => { w.log.push(l); allLogs.push(l); }, level: async () => w.lv, clock: async () => w.own, stages: async () => w.stages,
      env: {version: '0.6.37', platform: 'win32', packaged: true}, allow: async ({plan, at: when}) => w.no?.(when) ?? (plan > w.plan ? {key: 'PLAN'} : null), shared: {canon: async () => ({price: w.price})}, onChanged: id => { w.told.push(id); }, ...more});
    return {...std, raw: std, edit: async (id, name, input, o) => std.edit(id, name, input, o ?? {seen: (await std.look(id)).rev})}; // 화면이 하듯 지금 본 판(rev)을 늘 함께 준다
  };
  return w;
}
/* 죽을 수 있는 앱. kill을 부르면 그 순간부터 파일을 하나도 건드리지 못한다(쓰던 파일은 쓰다 만 채로 남는다) */
function mortal(w) {
  const me = {dead: false, open: new Set(), io: {}, kill() { me.dead = true; for (const h of me.open) h.close().catch(() => {}); }}, never = () => new Promise(() => {});
  for (const [k, f] of Object.entries(w.io)) me.io[k] = typeof f === 'function' ? (...a) => (me.dead ? never() : Promise.resolve(f(...a)).then(v => (me.dead ? never() : v), e => (me.dead ? never() : Promise.reject(e)))) : f;
  me.io.open = async (...a) => {
    if (me.dead) return never();
    const h = await w.io.open(...a); if (me.dead) { await h.close(); return never(); } me.open.add(h);
    return new Proxy(h, {get: (t, k) => (typeof t[k] !== 'function' ? t[k] : async (...b) => { if (me.dead) return never(); if (k === 'close') me.open.delete(t); return t[k](...b); })});
  };
  return me;
}

/* 파일 자리와 망가뜨리기 */
const fileOf = (u, id, who = A) => memberFile(path.join(u, 'SolioBots'), who, `.${id}.json`), twinOf = (u, id, who = A) => memberFile(path.join(u, 'SolioBots'), who, `.${id}.copy.json`);
const brokenOf = (u, id, folder = 'SolioBots') => (fs.existsSync(path.join(u, folder)) ? fs.readdirSync(path.join(u, folder)).filter(f => f.includes(`.${id ? id + '.' : ''}broken-`)) : []);
const cut = f => { const t = fs.readFileSync(f); fs.writeFileSync(f, t.subarray(0, Math.floor(t.length / 2))); };
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
/* 다른 프로그램이 파일을 덮어쓴다. 같은 크기의 글을 같은 순간에 덮으면 파일 시각이 성긴 곳(리눅스)에서는 바뀐 줄 알 수 없으므로 때를 1초 뒤로 둔다 */
const over = (f, text) => { fs.writeFileSync(f, text); const t = fs.statSync(f).mtimeMs / 1000 + 1; fs.utimesSync(f, t, t); };
const put = (f, v) => { fs.mkdirSync(path.dirname(f), {recursive: true}); over(f, typeof v === 'string' ? v : JSON.stringify(v)); };

/* 읽는 말 */
const ko = f => (f.why ? `${f.why.say}${f.why.button ? ` [${f.why.button}]` : ''}` : `${f.state}${f.note ? ', ' + f.note : ''}`);
const lastLog = w => { const l = w.log.filter(x => !x.ok).at(-1); return l ? `${l.id} / ${l.step} / ${l.why}${l.raw ? ' (' + l.raw + ')' : ''}${l.file ? ' ' + l.file : ''}` : '-'; };
const marks = f => f.items.map(i => i.mark), on = (f, key) => f.items.find(i => i.key === key), stateOf = (f, key) => on(f, key)?.state;

/* 가짜 우체국. mode: ok, hang(받았는데 답이 늦음), lost(받지 못했는데 답이 늦음), limit, reset(보내다 끊김), refused. alive가 거짓이면 이미 꺼진 앱이라 아무것도 나가지 않는다 */
const office = (w, once, alive = () => true) => async (v, ctx, key) => {
  if (!alive()) await new Promise(() => {});
  if (w.mode === 'limit' && w.sent.length >= (w.cap ?? 0)) throw oops('DAILY_LIMIT');
  if (w.mode === 'refused') throw oops('ECONNREFUSED');
  if (w.mode === 'lost') { w.lost = true; await new Promise(() => {}); }
  if (!(once && w.sent.some(s => s.once === ctx.once))) w.sent.push({key, once: ctx.once, price: v.price, body: v.body, left: v.left});
  if (w.mode === 'hang') await new Promise(() => {});
  if (w.mode === 'reset') throw oops('ECONNRESET');
  if (w.hold) await w.hold.wait;
  return {no: w.sent.length};
};
/* AI 흉내: 부를 때마다 글이 조금씩 다르다 */
const writer = (w, priceOf) => async (ctx, m, d) => { w.calls = (w.calls ?? 0) + 1; if (w.draft) return w.draft(ctx, m, d); if (w.hold) await w.hold.wait; const price = priceOf(ctx, d); return {to: m + '@example.com', body: `안녕하세요. 문의 주신 값은 ${price}원입니다. (${++w.ai})`, price}; };

module.exports = {SRC, need, A, B, MIN, HOUR, DAY, T0, at, home, sweep, wait, until, gate, day, oops, allLogs, world, mortal, fileOf, twinOf, brokenOf, cut, readJson, over, put, ko, lastLog, marks, on, stateOf, office, writer, memberFile};
