// PULSE 손님 방을 휴대폰의 진짜 브라우저에서 눌러 보는 시험 서버. 이 기계 안(127.0.0.1)에만 열리고 운영에는 닿지 않는다. 자료는 모두 지어낸 것.
// 쓰는 법: HAND=dry|ios|android OUT=<결과 폴더> node farm-phone.mjs
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { existsSync, copyFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto'; import vm from 'node:vm';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename, extname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { makeBrain, walk } from './brain.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = process.env.REPO || join(here, '..', 'repo'), OUT = resolve(process.env.OUT || join(here, '..', 'out'));
const assetsRepo = repo;
const company = 'docs/마케팅/온라인마케팅지도/engagement/company';
const { AUTO_STEPS } = await import(pathToFileURL(join(repo, company, 'client-closeout.mjs')).href);
const ownFile = (media) => { const id = randomUUID(), diskName = id + extname(media.diskName), dir = join(app.store.directory, 'studio-media'); copyFileSync(join(dir, media.diskName), join(dir, diskName)); return { ...media, id, diskName }; };
const { createCompanyApp } = await import(pathToFileURL(join(repo, company, 'server.mjs')).href);
const { respondStaticMedia } = await import(pathToFileURL(join(repo, company, 'static-media.mjs')).href);
const PORT = Number(process.env.PORT || 8123), CONTROL = Number(process.env.CONTROL || PORT + 1), base = `http://127.0.0.1:${PORT}`;
const listFile = join(OUT, 'rooms.json');
mkdirSync(OUT, { recursive: true }); const PROBE = readFileSync(join(here, 'probe.js'));
const directory = await mkdtemp(join(tmpdir(), 'synk-pulse-farm-'));
// 메일: 진짜 중계 글(relay.gs)을 이 시험 서버 안에서만 돌린다. 아무 데도 보내지 않고 보낸 셈 친 글만 쌓는다
const { PULSE_MAIL_SECRET } = await import(pathToFileURL(join(repo, company, 'pulse-mail.mjs')).href), RELAY = 'https://script.google.com/macros/s/AKfycbSERVERtest0123456789ab/exec';
const post = (() => { const props = new Map(), sent = []; let answer = null; const signed = (bytes) => [...bytes].map((b) => b > 127 ? b - 256 : b);
  const ctx = vm.createContext({ BigInt, JSON, Math, Number, String, isFinite, parseInt, Date, Utilities: { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, base64Decode: (v) => signed(Buffer.from(v, 'base64')), computeDigest: (_, v) => signed(createHash('sha256').update(v, 'utf8').digest()), formatDate: (d) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 10).replaceAll('-', '') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (n) => props.has(n) ? props.get(n) : null, setProperty: (n, v) => props.set(n, String(v)), deleteProperty: (n) => props.delete(n), getProperties: () => Object.fromEntries(props) }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (m) => sent.push(JSON.parse(JSON.stringify(m))) }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) } });
  vm.runInContext(readFileSync(join(repo, company, 'pulse-mail-relay', 'relay.gs'), 'utf8'), ctx); const respond = (status, body, headers = {}) => ({ status, headers: { get: (n) => headers[n.toLowerCase()] ?? null }, body: { cancel: async () => {} }, text: async () => body });
  return { props, sent, fetch: async (url, init) => { if (init.method === 'POST') { answer = ctx.doPost({ postData: { contents: init.body } }).text; return respond(302, '', { location: 'https://script.googleusercontent.com/macros/echo?user_content_key=k' }); } const body = answer; answer = null; return respond(200, body); } }; })();
const app = createCompanyApp({ pulseMailFetch: post.fetch, dataDir: join(directory, 'server'), clientIntakeDir: join(directory, 'inbox'), host: '127.0.0.1', port: PORT, origin: base, allowTestHost: true, schedule: false, workNotificationsEnabled: false, webPushEnabled: false, synkIdentityConfig: null, synkCustomerIdentityConfig: null, teachingConfig: null, trustedProxyIps: '127.0.0.1', pulseRequestFreeBytes: async () => 100 * 1024 ** 3 });

// 작업본에는 git 밖 mp4(작품 · 첫 화면 영상 64개)가 없다. 작업본을 건드리지 않고, 없는 mp4만 공용 작업본에서 대신 내준다.
const publicHere = join(repo, company, 'public'), publicShared = join(assetsRepo, company, 'public');
const inner = app.server.listeners('request'); app.server.removeAllListeners('request');
const brain = makeBrain({ out: OUT, base });
const CLEAR = ['synk_pulse_customer', 'synk_pulse_request', 'synk_company_session'];
app.server.on('request', (req, res) => {
  const at = new URL(req.url, base);
  // 신호가 끊긴 곳: 화면 파일은 오고 회사 서버의 답만 오지 않는다
  if (brain.net.cut && at.pathname.startsWith('/pulse/')) return req.socket.destroy();
  if (at.pathname === '/__probe.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(PROBE); }
  if (at.pathname === '/__state') { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { let d = {}; try { d = brain.take(JSON.parse(b)); } catch (e) { console.log('못 읽음', String(e).slice(0, 200)); } res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(d)); }); return; }
  if (at.pathname === '/__press') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>press</title><style>body{margin:0;background:#123;font:18px system-ui}button{display:block;width:300px;height:56px;margin:24px auto 0;border:0;border-radius:28px;background:#fff;color:#012;font:700 17px system-ui}#b,#c{touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}</style><button id="a"><span>밋밋한 단추</span></button><button id="b"><span>우리 단추 꼴</span></button><button id="c"><span>누르면 줄어드는 단추</span></button><script>const c=document.querySelector('#c');c.addEventListener('pointerdown',()=>{c.style.scale='.965';});for(const n of ['pointerup','pointercancel'])c.addEventListener(n,()=>{c.style.scale='1';});<\/script><script src="/__probe.js"><\/script>`); }
  if (at.pathname === '/__link') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>앞서 보던 쪽</title><body style="margin:0;background:#eee;font:18px system-ui"><h1 style="padding:40px 20px 0">앞서 보던 쪽</h1><a id="in" href="/pulse-app/" style="display:block;margin:24px 20px;padding:20px;background:#111;color:#fff">광고 링크</a><script src="/__probe.js"></script>'); }
  if (at.pathname === '/__ok') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>ok</title><body style="margin:0;height:100vh;background:#123;color:#fff;font:20px system-ui">ok<script>const post=o=>fetch('/__state',{method:'POST',body:JSON.stringify({wall:Date.now(),url:location.pathname,ok:1,...o})});post({});setInterval(()=>{if(!document.hidden)post(window.hit||{})},400);addEventListener('pointerdown',e=>{window.hit={hitX:e.clientX,hitY:e.clientY};post(window.hit)});<\/script>`); }
  if (at.pathname.startsWith('/__go/')) { const key = at.pathname.split('/')[2], o = key === 'new' ? null : rooms.get(order()[Number(key)]); const names = [...new Set([...[...rooms.values()].flatMap((r) => [...r.jar.keys()]), ...CLEAR])]; res.writeHead(302, { 'Set-Cookie': [...names.map((n) => `${n}=; Path=/pulse; Max-Age=0`), ...(o ? [...o.jar].map(([n, v]) => `${n}=${v}; Path=/; SameSite=Lax`) : names.map((n) => `${n}=; Path=/; Max-Age=0`))], Location: '/pulse-app/', 'Cache-Control': 'no-store' }); return res.end(); }
  const path = decodeURIComponent(String(req.url).split('?')[0]);
  if (['GET', 'HEAD'].includes(req.method) && path.startsWith('/pulse-app/') && path.endsWith('.mp4') && !path.includes('..') && !existsSync(join(publicHere, path)) && existsSync(join(publicShared, path))) {
    respondStaticMedia(req, res, { path: join(publicShared, path), type: 'video/mp4' }).catch(() => res.destroy()); return;
  }
  for (const fn of inner) fn.call(app.server, req, res);
});
await app.start();

const owner = app.store.createUser({ name: '김하늘', email: 'owner@pulse-synthetic.test', role: 'admin' }), staffToken = app.store.mint('session', owner.id, { csrfToken: 'staff-csrf' }, 1440);
const day = (n) => { const at = new Date(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10) + 'T00:00:00Z'); at.setUTCDate(at.getUTCDate() + n); return at.toISOString().slice(0, 10); };
const parse = async (r) => { const b = Buffer.from(await r.arrayBuffer()); let data = null; try { data = JSON.parse(b.toString()); } catch {} return { status: r.status, data }; };
const staff = async (path, { body, raw, headers = {} } = {}) => parse(await fetch(base + path, { method: body === undefined && raw === undefined ? 'GET' : 'POST', headers: { Cookie: 'synk_company_session=' + staffToken, 'X-CSRF-Token': 'staff-csrf', Origin: base, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }));
// 제작 자리 기본(영상 3 · 사진 5)이면 넷째 방부터 결제 요청이 막혀서 자리를 넓혀 둔다. 자리 · 대기 화면을 볼 때는 SEATS=3 으로.
const seats = Number(process.env.SEATS || 50);
{ const r = await staff('/api/settings/pulse-capacity/seats', { body: { video: seats, photo: seats, queue: 6 } }); assert.equal(r.status, 200, JSON.stringify(r.data)); }
{ for (const [path, body] of [['/api/settings/pulse-mail', { relayUrl: RELAY }], ['/api/settings/pulse-mail/ping', {}], ['/api/settings/pulse-mail', { enabled: true }]]) { if (path.endsWith('ping')) post.props.set('SERVER_KEY_N', app.store.secret(PULSE_MAIL_SECRET).n); const r = await staff(path, { body }); assert.equal(r.status, 200, path + ' ' + JSON.stringify(r.data)); } }
brain.code = () => post.sent.map((m) => /열기 코드.*?(\d{6})$/.exec(m.subject)?.[1]).filter(Boolean).at(-1) || '';
const media = join(here, 'media'), FILM = join(media, 'film.mp4');
if (process.env.UI !== 'ko') { const f = await staff('/api/settings/pulse-features', { body: { publicLocales: ['ko', 'en'], projectLocales: ['ko', 'en'] } }); assert.equal(f.status, 200, JSON.stringify(f.data)); }

// '접수'~'수령뒤'는 앞 시험 농장과 같은 순서다('수령뒤'는 '납품'과 같은 상태). '제작소식' · '선물'은 따로 만드는 곁 방이다.
const WANT = ['영상확인', '영상확인#2', '선물', '제작', '긴납품', '방향', '글콘티'];
const STAGES = ['접수', '되묻기', '확인뒤', '방향', '방향뒤', '글콘티', '결제전', '결제안내', '결제뒤', '장면이미지', '제작', '영상확인', '승인뒤', '납품', '수령뒤'];
const EXTRA = { '제작소식': '제작', '선물': '납품', '긴납품': '납품' };
const NAME = process.env.LONG ? '글로우 세라 히알루론 리페어 인텐시브 수분 장벽 크림 대용량 기획 세트 50ml+50ml' : '글로우 세라 크림 50ml';
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav' };
const rooms = new Map();

// 의뢰 시작은 주소(IP)마다 시간당 20번이라, 방마다 다른 가짜 주소를 붙인다(이 시험 서버만 127.0.0.1을 프록시로 믿는다).
let visitor = 0;
function session(jar) {
  const ip = `10.9.${Math.floor(++visitor / 250)}.${visitor % 250 + 1}`;
  return async (path, { body, csrf = '' } = {}) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Forwarded-For': ip, ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), Origin: base, ...(csrf ? { 'X-Pulse-CSRF': csrf } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const line of r.headers.getSetCookie?.() || []) { const [pair, ...rest] = line.split(';'), at = pair.indexOf('='), name = pair.slice(0, at), value = pair.slice(at + 1); if (value && !/max-age=0/i.test(rest.join(';'))) jar.set(name, value); else jar.delete(name); }
    return parse(r);
  };
}

async function open(goods = process.env.GOODS || 'film') {
  const jar = new Map(), call = session(jar);
  const draft = (await call('/pulse/api/request/start', { body: {} })).data.draft;
  assert.ok(draft, '의뢰서 시작 실패');
  const sent = await call('/pulse/api/request/submit', { csrf: draft.csrf, body: { answers: { name: NAME, kind: 'beauty', channels: ['shorts'], package: goods === 'photo' ? 'photo' : 's15', audience: '자기 전에 한 겹 바르는 30대', oneThing: '세안 뒤 당김 없이 이어지는 촉촉함', action: 'buy', screenText: '', avoid: [], win: '', refs: [], models: ['F13'], modelChoice: '', date: '', dateFree: true, approver: 'one', contactName: '김하늘', company: 'DAY GLOW', email: 'sky@pulse-synthetic.test', phone: '', consent: true, rights: true, slots: {}, scene: 'linen', music: 'warm', finish: 'custom', endCard: 'product' } } });
  assert.equal(sent.status, 201, JSON.stringify(sent.data)); const id = sent.data.projectId;
  const o = { id, jar, call, at: -1 };
  o.row = async () => (await staff('/api/client-projects/' + id + '/studio')).data.project;
  o.act = async (body) => { const r = await staff('/api/client-projects/' + id + '/studio', { body: { revision: (await o.row()).revision, ...body } }); assert.equal(r.status, 200, body.action + ' ' + JSON.stringify(r.data)); return r.data.project; };
  // 그림 · 클립 올리기. purpose: ''(장면 · 방향) | 'progress'(작업 소식) | 'bonus'(선물 꾸러미)
  o.upload = async (file, purpose = '') => { const r = await staff(`/api/client-projects/${id}/studio/media`, { raw: await readFile(file), headers: { 'Content-Type': MIME[extname(file).toLowerCase()], 'X-File-Name': encodeURIComponent(basename(file)), 'X-Project-Revision': String((await o.row()).revision), ...(purpose ? { 'X-Studio-Purpose': purpose } : {}) } }); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data.project.studio.assets.at(-1).id; };
  o.room = async () => (await call('/pulse/api/project')).data;
  o.customer = async (body, path = '/pulse/api/studio') => { const s = await o.room(), r = await call(path, { body: { revision: s.project.revision, ...body }, csrf: s.csrf }); assert.equal(r.status, 200, body.action + ' ' + JSON.stringify(r.data)); return r.data; };
  // 영상 판 올리기(kind: preview 등). file은 mp4.
  o.version = async (kind = 'preview', label = '1차 시안', file = FILM) => { const r = await staff(`/api/client-projects/${id}/media`, { raw: await readFile(file), headers: { 'Content-Type': 'video/mp4', 'X-File-Name': encodeURIComponent(kind + '.mp4'), 'X-Version-Label': encodeURIComponent(label), 'X-Version-Kind': kind, 'X-Project-Revision': String((await o.row()).revision) } }); assert.equal(r.status, 201, kind + ' ' + JSON.stringify(r.data)); return r.data.project.versions.at(-1); };
  return o;
}

const option = (assetId, name, sentence, recommended) => ({ name, sentence, flow: [{ at: '0:00', text: '창가 침구 위로 아침 빛이 들어와요' }, { at: '0:05', text: '손등에 크림을 한 겹 펴 발라요' }, { at: '0:11', text: '제품과 로고가 마지막에 서요' }], why: '', assetId, recommended });
const cuts = [['창가 침구 위로 아침 빛이 들어와요', '자기 전 한 겹이면'], ['손등에 크림을 한 겹 펴 발라요', '아침까지 편안해요'], ['제품과 로고가 마지막에 서요', '']];
const pics = ['draft-scene-linen.jpg', 'file-gift-jar.jpg', 'file-gift-set.jpg'].map((f) => join(media, f));
const script = async (o, withPics) => { const now = (await o.row()).studio.scenes; for (let i = 0; i < cuts.length; i++) await o.act({ action: 'save_scene', ...(now[i] ? { id: now[i].id } : {}), title: '컷 ' + (i + 1), description: cuts[i][0], narration: cuts[i][1], screenText: i === 2 ? '세안 뒤 당김 없이 이어지는 촉촉함' : '', duration: 5, visibility: 'customer', ...(withPics ? { assetId: await o.upload(pics[i]) } : {}) }); };
// steps[i]를 하면 방이 STAGES[i]가 된다.
const steps = [
  async () => {},
  (o) => o.act({ action: 'request_ask', items: [{ label: '로고 파일', why: '끝 화면에 얹어요' }, { label: '제품 정면 사진', why: '제품이 크게 나오는 컷에 써요' }] }),
  async (o) => { for (const x of (await o.room()).project.studio.request.asks.filter((x) => x.status === 'open')) await o.customer({ action: 'request_answer', askId: x.id, text: '드라이브로 보내 드릴게요' }); await o.act({ action: 'request_confirm' }); },
  async (o) => { const a = await o.upload(pics[0]), b = await o.upload(join(media, 'draft-scene-bar.jpg')); await o.act({ action: 'propose_direction', lead: '창가의 아침과 밤의 욕실, 두 방향으로 나눴어요.', options: [option(a, '아침까지 이어지는 촉촉함', '자기 전 한 겹이 아침 빛까지 이어져요.', true), option(b, '밤의 한 겹', '하루의 끝, 손끝에서 시작해요.', false)], modelId: 'F13', price: 290000, dueDate: day(10), revisions: 2 }); },
  async (o) => o.customer({ action: 'answer_direction', optionId: (await o.room()).project.studio.request.directionProposal.options[0].id }),
  async (o) => { await script(o, false); await o.act({ action: 'send_draft', oneLine: '자기 전 한 겹, 아침까지', note: '말은 짧게, 빛이 바뀌는 시간을 길게 잡았어요.', kind: 'script' }); },
  (o) => o.customer({ action: 'approve_draft', round: 1 }),
  (o) => o.act({ action: 'payment_request', guide: '받는 계좌: 합성은행(시험용)\n입금하실 때 메모에 접수 번호를 적어 주세요.', amount: 290000 }),
  (o) => o.act({ action: 'payment_confirm', ref: 'TEST-1' }),
  async (o) => { await script(o, true); await o.act({ action: 'send_draft', oneLine: '자기 전 한 겹, 아침까지', note: '둘째 컷의 손은 조금 더 가까이 갈 수 있어요.' }); },
  (o) => o.customer({ action: 'approve_draft', round: 2, terms: true }),
  (o) => o.version('preview', '1차 시안'),
  async (o) => { const v = (await o.room()).project.versions.filter((v) => v.kind === 'preview').at(-1); await o.customer({ action: 'approve', versionId: v.id, text: '' }, '/pulse/api/action'); },
  // 납품은 앞 농장처럼 저장 기록을 직접 옮긴다(파일은 승인한 시안과 같은 것).
  async (o) => { const r = app.store.get('clientProjects', o.id), v = r.versions.filter((v) => v.kind === 'preview').at(-1), at = new Date().toISOString(); app.store.put('clientProjects', o.id, { ...r, stage: 'delivered', nextStep: AUTO_STEPS.delivered[0], revision: r.revision + 1, versions: [...r.versions, ...['15초 완성본 9:16', '15초 완성본 자막 없는 판'].map((label, i) => ({ id: randomUUID(), kind: 'final', label, createdAt: at, approvedAt: null, approvedPreviewId: v.id, media: ownFile(v.media), url: '', guide: '릴스와 쇼츠에 그대로 올리실 수 있어요.' }))] }); },
  async () => {},
];

async function next(o) { assert.ok(o.at < STAGES.length - 1, '더 넘길 단계가 없어요'); await steps[o.at + 1](o); o.at += 1; o.stage = STAGES[o.at]; return o.stage; }

// 제작 세부 단계: film = sound cuts check words polish final. 때(since)는 지금 기록의 것을 싣는다.
async function makeStep(o, step) { const make = (await o.row()).studio.request.make; const from = make?.step || ((await o.row()).studio.request.answers?.package === 'photo' ? 'check' : 'sound'); await o.act({ action: 'make_step', step, from, since: make?.at || '' }); }
// 작업 소식 하나(그림 · 클립 넷까지): 초안 저장 → 공개.
async function news(o, { text, step = '', stage = 'make', files = [] }) {
  const assets = []; for (const f of files) assets.push(await o.upload(f, 'progress'));
  await o.act({ action: 'progress_save', text, stage, ...(step ? { step } : {}), assets });
  const id = (await o.row()).studio.request.progress.at(-1).id; await o.act({ action: 'progress_post', id }); return id;
}
async function bonus(o, { post = true } = {}) {
  const thumbnails = []; for (const f of ['file-gift-jar.jpg', 'file-gift-set.jpg', 'file-gift-ampoule.jpg']) thumbnails.push(await o.upload(join(media, f), 'bonus'));
  const reel = await o.upload(join(media, 'reel.mp4'), 'bonus');
  await o.act({ action: 'bonus_save', reel, thumbnails, captions: ['자기 전 한 겹, 아침까지 편안하게.', '세안 뒤 당김이 신경 쓰인다면.', '오늘 밤부터 한 겹 더.'], hashtags: '#글로우세라 #수분크림', replies: ['크림 한 통에 얼마예요?', '민감한 피부에도 괜찮을까요?', '언제 바르는 게 좋아요?', '향이 강한가요?', '용량이 얼마나 돼요?', '얼마나 쓸 수 있어요?', '선물 포장이 되나요?', '배송은 얼마나 걸려요?', '교환할 수 있나요?', '매장에서도 살 수 있어요?'].map((ask, i) => ({ ask, answer: `${i + 1}번째 답변이에요. 프로필의 링크에서 확인해 주세요.` })) });
  const loop = await o.upload(join(media, 'loop.mp4'), 'gift'), making = await o.upload(join(media, 'making.mp4'), 'gift');
  const sheet = [await o.upload(join(media, 'sheet-1.png'), 'gift'), await o.upload(join(media, 'sheet-2.png'), 'gift')], profile = await o.upload(join(media, 'profile.png'), 'gift');
  await o.act({ action: 'gift_save', gifts: [{ kind: 'loop', assets: [loop] }, { kind: 'making', assets: [making] }, { kind: 'sheet', assets: sheet }, { kind: 'profile', assets: [profile] }] });
  if (post) { await o.act({ action: 'bonus_post' }); await o.act({ action: 'gift_post', kinds: ['loop', 'making', 'sheet', 'profile'] }); }
}

async function make(name) {
  const goal = EXTRA[name.replace(/#\d+$/, '')] || name.replace(/#\d+$/, ''), upto = STAGES.indexOf(goal);
  assert.ok(upto >= 0, '모르는 단계: ' + name);
  const o = await open();
  for (let i = 0; i <= upto; i++) await next(o);
  if (name.startsWith('제작소식')) {
    await news(o, { text: '음악과 목소리를 먼저 잡았어요. 아침 빛이 들어오는 속도에 맞춰 컷을 이어요.', step: 'sound', files: [pics[0]] });
    await makeStep(o, 'cuts');
    await news(o, { text: '첫 컷이 움직이기 시작했어요. 손등에 크림이 번지는 결을 가까이에서 보고 있어요.', step: 'cuts', files: [pics[1], FILM] });
  }
  if (name.startsWith('선물')) await bonus(o);
  // 이름이 긴 파일이 다섯인 납품: 수령 창의 단추가 창 아래로 밀리지 않는지 본다
  if (name.startsWith('긴납품')) { const r = app.store.get('clientProjects', o.id), first = r.versions.find((v) => v.kind === 'final'); app.store.put('clientProjects', o.id, { ...r, revision: r.revision + 1, versions: [...r.versions.filter((v) => v.kind !== 'final'), ...['정면 흰 배경', '옆면 3-4번', '사용 전', '개봉한 뒤', '로고 없이'].map((n, i) => ({ ...first, id: randomUUID(), label: `겨울 한정 보습 스킨케어 세트 출시 기념 이벤트용 상세페이지 영상 ${i + 1} ${n} 최종본 (인스타그램 피드 게시용 4:5)`, media: ownFile(first.media) }))] }); }
  if (name === '제작') {
    const now = (await o.row()).studio, scenes = now.request.rounds.at(-1).scenes, clips = []; for (const n of ['a', 'b', 'c']) clips.push(await o.upload(join(media, `cut-${n}.mp4`), 'cut'));
    const put = async (list) => o.act({ action: 'make_cuts', for: (await o.row()).studio.makeCutsFor, cuts: list });
    for (const n of [0, 1]) { await put([{ sceneId: scenes[n].id, state: 'done', clip: clips[n] }]); await o.act({ action: 'make_cuts_show', for: (await o.row()).studio.makeCutsFor, cuts: [{ sceneId: scenes[n].id, clip: clips[n] }] }); }
    await put([{ sceneId: scenes[2].id, state: 'making' }]);
  }
  o.name = name; rooms.set(name, o); return o;
}

const order = () => [...rooms.keys()];
const summary = () => ({ base, control: `http://127.0.0.1:${CONTROL}`, staff: staffToken, data: directory, rooms: Object.fromEntries([...rooms].map(([name, o], i) => [name, { id: o.id, no: i, stage: o.stage, customer: `http://127.0.0.1:${CONTROL}/open/${i}`, staffScreen: `http://127.0.0.1:${CONTROL}/staff/${i}`, jar: [...o.jar].map(([n, value]) => ({ name: n, value })) }])) });
const save = () => writeFile(listFile, JSON.stringify(summary(), null, 1));

const want = WANT;
for (const name of want) { const t = Date.now(); try { await make(name); console.log(name, '만듦', Date.now() - t, 'ms'); } catch (e) { console.log(name, '만들기 실패', String(e.message).slice(0, 400)); } }
await save();

console.log('다 열었다', order().join(' '), base); if (rooms.size !== WANT.length) { console.log('방을 다 못 만들었다'); process.exitCode = 3; }
let stopping = false;
async function stop() {
  if (stopping) return; stopping = true;
  app.server.closeAllConnections?.();
  try { await app.stop(); } catch (e) { console.log('끄기 오류', String(e.message).slice(0, 200)); }
  if (resolve(directory).startsWith(resolve(tmpdir()) + sep)) await rm(directory, { recursive: true, force: true }).catch(() => {});
  console.log('껐다'); process.exit(process.exitCode || 0);
}
process.on('SIGTERM', stop); process.on('SIGINT', stop); setTimeout(() => { brain.say('시간이 다 돼 멈춘다'); brain.finish(); process.exitCode = 4; stop(); }, Number(process.env.LIFE || 45) * 60000).unref();
const { makeHand } = await import('./hand-' + (process.env.HAND || 'dry') + '.mjs'); let hand = null;
try { hand = await makeHand({ out: OUT, base, brain }); await walk(brain, hand, rooms); } catch (e) { brain.say('실패 걷다가 멈춤 ' + String(e?.stack || e).slice(0, 900)); }
const failed = brain.finish(); await hand?.end?.().catch?.(() => {}); if (failed && !process.exitCode) process.exitCode = 1; await stop();
