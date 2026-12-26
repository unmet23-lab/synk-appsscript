'use strict';
/* 솔리오의 하루를 브라우저에서 눌러 보는 틀(2026-12-23). 제품은 이 파일을 싣지 않는다.
   화면은 앱의 진짜 화면 파일(renderer/)이고, 가게 본체(src/solio-ops-host.cjs)와 솔리오 표준의 한 길(src/standard/)도 진짜다. 가게와 손님, 금액, 사이트의 답은 모두 지어낸 것이다(공개 저장소).
   로그인, 구독, 점검 같은 나머지 다리는 흐름 시험의 합성 다리(tools/orb-face-fixture.cjs)를 그대로 쓴다. 바깥으로 나가는 요청은 없다.
     node desktop/tools/solio-day-preview.cjs [포트]      기본 5493
     http://127.0.0.1:5493/          보통 날 아침
     http://127.0.0.1:5493/busy      일이 많이 쌓인 날
     http://127.0.0.1:5493/first     가게를 처음 켠 날
     http://127.0.0.1:5493/quiet     할 일이 없는 날
     http://127.0.0.1:5493/evening   저녁달: 그날 저녁 일곱 시 반. 한 말은 이 틀이 떠 있는 동안 남는다
     http://127.0.0.1:5493/morning   저녁달: 다음 날 아침. /evening에서 맡긴 답장이 기다린다
   주소를 다시 열면 그 날의 처음부터 다시 선다. 심은 가게는 포트마다 따로 .tmp/solio-day에 접어 둔다 */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const { createNativeContent } = require('../src/native-content.cjs');
const { FOLDER: TEST_FOLDER, CANON, shop, seed } = require('../tests/fixtures/solio-work-shop.cjs');
const { createStdDesk } = require('./solio-std-desk.cjs');
/* 시험의 거래처 이름을 사람이 부르는 이름으로 바꾼다. 모두 지어낸 이름이다 */
const FOLDER = Object.fromEntries(Object.entries(TEST_FOLDER).map(([k, v]) => [k, v.replaceAll('회사 간식', '한빛 유치원').replaceAll('단골 02', '이지은')]));

const APP = path.resolve(__dirname, '..'), PORT = Number(process.argv[2] || process.env.SYNK_DAY_PORT || 5493);
const content = createNativeContent({ appRoot: APP });
const ACCOUNT = '20000000-0000-4000-8000-000000000002', GEN = '10000000-0000-4000-8000-000000000001';
const D = 864e5;

/* 견적 비서가 읽어 온 문의 두 통. 답장은 이미 써 두었다 */
const letter = (id, subject, request, replyDraft, hour) => ({ id, boxId: 'box', kind: 'quote', status: 'reply', subject, request, evidence: request, reason: '답장을 기다리는 문의입니다.', replyDraft, lastAt: new Date(2026, 11, 22, hour).getTime(), reading: { source: 'mail', complete: true }, repliedSinceRequest: false });
const MAILS = [
  letter('m1', '김서연님 케이크 문의', '안녕하세요. 이번 주 토요일 오후 3시에 딸기 케이크 1호 하나 받을 수 있을까요? 아이 생일이라 이름을 적고 싶어요.',
    '안녕하세요, 문의 주셔서 감사합니다.\n12월 26일 토요일 오후 3시에 딸기 케이크 1호를 준비해 드릴 수 있습니다. 금액은 42,000원입니다.\n케이크에 적을 이름을 알려 주시면 바로 예약해 두겠습니다.', 7),
  letter('m2', '한빛상사 단체 주문 문의', '다음 주 월요일 오전에 회사로 치즈 케이크 1호 두 개를 받고 싶습니다. 세금계산서도 되나요?',
    '안녕하세요, 문의 주셔서 감사합니다.\n12월 28일 월요일 오전에 치즈 케이크 1호 두 개를 준비해 드릴 수 있습니다. 금액은 모두 78,000원이고 세금계산서도 발행해 드립니다.\n받으실 시각을 알려 주시면 맞춰 두겠습니다.', 8),
];
/* 기획 봇이 어젯밤에 찾아 둔 공고 셋. 꼴은 본체의 답(solio-bots.cjs의 snapshot)과 같다 */
const notice = (no, name, agency, deadline, gain, why) => ({ no, title: name, name, agency, deadline, period: '', found: '2026-12-21T14:10:00.000Z', gain, why, check: '신청 자격과 낼 서류를 원문에서 확인하세요.', ready: '사업자등록증을 준비해 두면 됩니다.' });
const NOTICES = [
  notice('n1', '작은 가게 온라인 판로 지원', '합성시 경제진흥원', '2026-12-30', '온라인 판매를 시작하는 데 드는 비용을 도와줍니다.', '공방을 운영하고 있어 대상에 들어갑니다.'),
  notice('n2', '디저트 가게 포장 개선 지원', '합성도 소상공인센터', '2027-01-08', '포장재를 바꾸는 비용을 도와줍니다.', '먹을거리를 만들어 파는 가게가 대상입니다.'),
];
/* 어느 화요일: 오늘 건넬 케이크 하나, 덜 받은 돈 하나, 아직 안 보낸 견적 하나, 정해 둔 일 하나. 이번 달에 받은 돈과 앞서 해낸 일도 있다 */
async function usual(s) {
  s.on('2026-12-08');
  await s.run({ action: 'connect' });
  await s.studio('open');
  const known = new Set(), key = o => ({ id: o.id, version: o.version, approved: true }), edit = (o, v) => s.daily('ledger', { ...key(o), ...v });
  const make = async (item, price, count, date, time, terms = '') => { const { model } = await s.studio('issue', { item, price, count, date, time, terms, image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' }), o = model.orders.find(x => !known.has(x.id)); known.add(o.id); return o; };
  const book = async o => { await edit(o, { op: 'sent' }); await s.studio('accept', { ...key(o), manual: true, paymentChecked: true }); };
  const first = await make('치즈 케이크 1호', 39000, 2, '2026-12-10', '16:00');
  await book(first);
  await edit(first, { op: 'payment', paid: 78000, due: '', received: '2026-12-08' });
  s.on('2026-12-10', 17);
  await edit(first, { op: 'deliver', date: '2026-12-10' });
  s.on('2026-12-16', 10);
  const today = await make('딸기 케이크 1호', 42000, 1, '2026-12-22', '15:00', '예약금 20,000원 입금 뒤 제작');
  await book(today);
  await edit(today, { op: 'payment', paid: 20000, due: '2026-12-22', received: '2026-12-16' });
  const left = await make('치즈 케이크 1호', 39000, 2, '2026-12-19', '11:00');
  await book(left);
  await edit(left, { op: 'payment', paid: 40000, due: '2026-12-22', received: '2026-12-17' }).catch(() => edit(left, { op: 'payment', paid: 40000, due: '2026-12-22', received: '2026-12-16' }));
  s.on('2026-12-19', 12);
  await edit(left, { op: 'deliver', date: '2026-12-19' });
  s.on('2026-12-21', 18);
  await make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00', '초 2개 포함');
  await s.daily('routine', { op: 'add', industry: '공방', title: '크림과 과일 발주', steps: ['남은 재료 세기', '거래처에 수량 보내기'], every: 7, date: '2026-12-22' });
  s.to(22, 9);
}
/* 날마다 가게 하나. 주소를 다시 열면 새로 세운다. site는 그날의 사이트다(solio-std-desk.cjs) */
const DAYS = {
  usual: { title: '보통 날 아침', args: ['--orb-qa-work', '--orb-qa-bots'], firstrun: true, build: usual, mail: MAILS, notices: NOTICES, clean: true, site: 'ok' },
  busy: { title: '일이 많이 쌓인 날', args: ['--orb-qa-work', '--orb-qa-bots'], firstrun: true, site: 'busy', build: async s => { await seed(s); } },
  first: { title: '가게를 처음 켠 날', args: ['--orb-qa-work', '--orb-qa-tax'], firstrun: false, empty: true, site: 'none', build: async () => {} },
  // 폴더는 이어 두었고 끝난 주문만 있다. 챙길 일이 하나도 없는 낮이다
  quiet: { title: '할 일이 없는 날', args: ['--orb-qa-work'], firstrun: true, clean: true, site: 'ok', folder: { 주문: '주문번호,거래처,품목,수량,단위,상태\n03,꽃집,미니 케이크,4,개,완료\n' }, build: async s => { s.on('2026-12-21'); await s.run({ action: 'connect' }); await s.studio('open'); s.to(22, 9); } },
};
/* 저녁달(2026-12-25). 하루 기록과 일정, 일정 카드가 여는 치프 방은 임시 폴더의 진짜 본체(solio-moon.cjs, solio-agenda.cjs, solio-chief-host.cjs)가 답하고, 지난 밤과 약속은 지어낸 것이다. 받아쓰기는 정해 둔 글을 돌려주고,
   SYNK_MOON_KIT에 받아 둔 받아쓰기 폴더를 주면 이 PC에서 진짜로 받아 적는다(파일을 새로 받지 않는다) */
const SAID = '다온상점 사장님이 금요일 말고 다음 주 화요일에 보재. 단가는 좀 깎아 달라 하고. 오늘 진짜 힘들었다.';
const NIGHTS = ['오늘 딸기가 달았다. 손님들이 먼저 알아봤다.', '비가 와서 조용했다. 대신 장부를 다 맞췄다.', '새 오븐이 들어왔다. 첫 판은 태웠고 둘째 판부터 됐다.', '이지은 님이 케이크 사진을 보내 주셨다. 기분이 좋았다.', '레몬 크림을 다시 만들어 봤다. 조금 덜 달게 하는 게 맞다.', '손님이 몰려서 점심을 못 먹었다. 내일은 도시락을 싸야겠다.', '한빛 유치원에 간식 마흔 개를 보냈다. 아이들이 좋아했다고 한다.'];
const moons = new Map(); let moonAt = 0;
function realEar() {
  const dir = process.env.SYNK_MOON_KIT; if (!dir) return null;
  const { createKit, createTranscriber } = require('../src/solio-call-stt.cjs'), kit = createKit({ dir: path.resolve(dir), keep: true }), t = createTranscriber({ kit, ffmpeg: null, topics: () => null });
  return { ready: async how => { const why = await kit.prepare(how); return why === 'ready' ? true : { why }; }, dictate: t.dictate };
}
/* 날마다 제 일정을 갖는다. 하루를 새로 열면(fresh) 새로 서고, 저녁과 다음 날 아침(night)은 한 일정을 함께 쓰며 앞서 연 그대로 잇는다 */
function moonHost(day, at, fresh = false) {
  if (at) moonAt = at;
  if (fresh || !moons.has(day)) moons.set(day, moonBuild(day));
  return moons.get(day);
}
async function moonBuild(shop) {
  const { createMoon } = require('../src/solio-moon.cjs'), { createAgenda } = require('../src/solio-agenda.cjs'), { createAgendaStorage } = require('../src/solio-agenda-store.cjs'), userData = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'synk-moon-day-'));
  process.once('exit', () => fs.rmSync(userData, { recursive: true, force: true }));
  let back = 0;   // 어제 끝난 상담을 심는 동안만 시계를 이틀 돌려 둔다
  const zone = 'Asia/Seoul', seat = { userData, safeStorage: { isEncryptionAvailable: () => true, encryptString: v => Buffer.from(v), decryptString: v => v.toString() }, getAuthState: () => ({ signedIn: true, account: { synk_user_id: ACCOUNT }, sessionGeneration: 1 }), zone, now: () => moonAt - back };
  const days = {}; for (let n = 1; n <= 40; n++) if (n % 6 !== 4) { const d = new Date(moonAt - n * D); days[d.toLocaleDateString('sv-SE', { timeZone: zone })] = { say: NIGHTS[(n * 5) % NIGHTS.length], at: +d }; }
  await createAgendaStorage(userData, seat.safeStorage).write(ACCOUNT, 'company', { v: 1, days }, () => true, 'moon');
  const agenda = createAgenda({ ...seat, canNotify: () => false }), stt = realEar() ?? { ready: async ({ onGet }) => { for (let p = 0; p <= 100; p += 25) { onGet(p); await new Promise(r => setTimeout(r, 60)); } return true; }, dictate: async () => SAID };
  const put = async (title, days_, time) => { const l = await agenda.invoke({ action: 'list', compartment: 'company' }), day = new Date(seat.now() + days_ * D).toLocaleDateString('sv-SE', { timeZone: zone }); await agenda.invoke({ action: 'save', compartment: 'company', session: l.session, revision: l.revision, title, start: Date.parse(`${day}T${time}:00+09:00`), minutes: 60, before: 0, after: 0, notes: '' }); };
  // 가게를 처음 켠 날과 할 일이 없는 날에는 약속도 없다
  const booked = !['first', 'quiet'].includes(shop); if (booked) { back = 2 * D; await put('가온 상담', 1, '15:00'); back = 0; }
  if (booked) for (const [title, days_, time] of [['이지은 전화', 0, '16:00'], ['한빛 유치원 배달', 1, '10:30'], ['다온상점 미팅', 3, '14:00'], ['이지은 찾아가기', 4, '11:00'], ['크림 발주', 7, '14:00']]) await put(title, days_, time);
  // 부서와 부서 기능은 두지 않는다. 방을 열고 약속을 보는 데는 들지 않는다
  const none = async () => ({ ok: false, code: 'NOT_AVAILABLE' }), chief = require('../src/solio-chief-host.cjs').createSolioChiefHost({ ...seat, office: { snapshot: none, act: none }, appRoot: APP });
  return { moon: createMoon({ ...seat, stt }), agenda, chief: { invoke: ({ call, input }) => (Object.hasOwn(chief.channelByMethod, call) ? chief[call](input) : { ok: false, code: 'VALUE' }) } };
}
const open = new Map(), KEEP = path.resolve(APP, '..', '.tmp', 'solio-day', String(PORT)), OPS = 'SolioOps';
const SIG = createHash('sha256').update(fs.readFileSync(path.join(APP, 'tests', 'fixtures', 'solio-work-shop.cjs'))).update(JSON.stringify(FOLDER) + usual + DAYS.quiet.build + DAYS.quiet.folder.주문).digest('hex').slice(0, 16);
const filesOf = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).map(f => [f, fs.readFileSync(path.join(dir, f)).toString('base64')]) : []);
/* 여러 처지의 주문을 심는 데 오래 걸린다. 한 번 심은 가게의 장부를 접어 두고, 다음부터는 그 장부를 펴서 바로 연다 */
async function build(day) {
  const D0 = DAYS[day], note = path.join(KEEP, day + '.json'), folder = D0.empty ? {} : D0.folder || FOLDER, canon = D0.empty ? { identity: {}, essence: {} } : CANON;
  let kept = null;
  try { kept = JSON.parse(fs.readFileSync(note, 'utf8')); } catch { /* 처음이다 */ }
  if (kept?.sig === SIG && fs.existsSync(kept.home)) {
    const dir = path.join(kept.home, OPS);
    fs.rmSync(dir, { recursive: true, force: true });
    if (kept.files.length) { fs.mkdirSync(dir); for (const [f, b] of kept.files) fs.writeFileSync(path.join(dir, f), Buffer.from(b, 'base64')); }
    const s = shop('day-' + day, folder, canon, kept.home);
    s.to(22, 9);
    s.threads.push(...(D0.mail || []));
    return s;
  }
  const t = Date.now(), s = shop('day-' + day, folder, canon);
  await D0.build(s);
  fs.mkdirSync(KEEP, { recursive: true });
  fs.writeFileSync(note, JSON.stringify({ sig: SIG, home: s.home, files: filesOf(path.join(s.home, OPS)) }));
  s.threads.push(...(D0.mail || []));
  console.log(`${D0.title}: 가게를 심었습니다(${Math.round((Date.now() - t) / 1000)}초)`);
  return s;
}
/* 날마다 가게 하나. 한 번에 하나만 세운다 */
async function host(day, fresh = false) {
  const had = open.get(day);
  if (had && !fresh) return had;
  void books.get(day)?.close(); books.delete(day);
  const made = (had || Promise.resolve()).catch(() => null).then(() => build(day));
  open.set(day, made);
  return made;
}

/* 가게 장부의 진짜 본체(src/solio-tax-desktop.cjs). 처음 켠 날에는 앱처럼 빈 장부가 첫 파일을 기다린다. 파일을 고르거나 바깥을 여는 일은 하지 않는다(2026-12-26) */
const books = new Map();
function book(day, s) {
  if (!books.has(day)) {
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'synk-tax-day-')), none = async () => {};
    process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
    books.set(day, require('../src/solio-tax-desktop.cjs').createSolioTax({ userData: dir, getAuthState: () => ({ signedIn: true, account: { synk_user_id: ACCOUNT }, sessionGeneration: 1 }), clock: () => new Date(s.clock.at), chooseFiles: async () => [], openPath: async () => '', showFile: none, openExternal: none, copy() {}, downloads: () => dir, readProducts: async () => [], talkReady: () => true, openTalk: none, onChanged() {} }));
  }
  return books.get(day);
}

/* 날마다 솔리오 표준 하나. 시각은 그날 가게의 시계를 따라가고, 바뀐 것은 열어 둔 화면에 바로 알린다 */
const desks = new Map(), news = new Map();
function desk(day, at = null) {
  if (at !== null) {
    const from = Date.now();
    void desks.get(day)?.close();
    desks.set(day, createStdDesk({ now: () => at + Date.now() - from, changed: value => { for (const res of news.get(day) || []) res.write(`data: ${JSON.stringify(value)}\n\n`); } }));
  }
  return desks.get(day);
}

const signedIn = { configured: true, status: 'signed-in', signedIn: true, sessionGeneration: 11, accountGeneration: GEN, account: { synk_user_id: ACCOUNT, display_name: '합성 회원' }, onboarding: { purpose: 'none' }, library: { status: 'ready', appIds: ['messenger'] } };
function subs(now) {
  const row = (id, service, used, resetsAt) => ({ id, service, source: 'auto', label: service, kind: 'weekly', state: 'ok', plan: 'pro', email: 'member@example.com', live: { readAt: now - 3e5, weekly: { usedPercent: used, resetsAt } } });
  return { ok: true, seq: 1, rows: [row('r-claude', 'claude', 36, now + 3 * D), row('r-gpt', 'gpt', 41, now + 5 * D)], check: { at: now - 3e5 }, checking: false, usage: { accounts: { 'r-claude': { rate3: 5 }, 'r-gpt': { rate3: 10 } } }, prices: null };
}

/* 앱 스크립트보다 먼저 도는 글: 화면의 시계를 가게의 시계에 맞추고, 합성 다리가 부르는 electron을 이 서버로 잇는다 */
function before(day, at, seat) {
  const D0 = DAYS[day], keep = { ['synk.solio.today.' + ACCOUNT]: { v: 2, on: true, time: '03:00', since: at - 2 * D, picked: true, last: { startedAt: at - 6 * 36e5, finishedAt: at - 6 * 36e5 + 9e4, how: 'auto', result: 'done' } } };
  if (D0.empty) delete keep['synk.solio.today.' + ACCOUNT];
  return `(()=>{
  const R=Date,by=${at}-R.now();globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+by);}static now(){return R.now()+by;}};
  const mark='synk.day.preview',day=${JSON.stringify(day)},seat=${JSON.stringify(seat)};
  if(sessionStorage.getItem(mark)!==day+'|'+performance.timeOrigin){localStorage.clear();sessionStorage.setItem(mark,day+'|'+performance.timeOrigin);}
  const keep=${JSON.stringify(keep)};for(const [k,v] of Object.entries(keep))localStorage.setItem(k,JSON.stringify(v));
  const ask=(what,input)=>fetch('/__day/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({day,seat,what,input})}).then(r=>r.json());
  const std=(what,asked)=>fetch('/__day/std',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({day,what,asked})}).then(r=>r.json());
  const heard=new Set();let wire=null;
  const hear=(ch,fn)=>{if(ch!=='orb-qa-std-changed')return;heard.add(fn);wire??=Object.assign(new EventSource('/__day/std-news?day='+day),{onmessage:e=>{const value=JSON.parse(e.data);for(const f of heard)f({},value);}});};
  const passed=new Set(),bots=(what,p)=>{if(what!=='snapshot'){if(p&&p.type==='skip')passed.add(p.no);if(p&&p.type==='unskip')passed.delete(p.no);return {ok:true};}
    return {ok:true,key:'day-bots',open:true,on:true,consent:9,consentNow:9,known:true,want:2,top:3,place:{sido:'서울특별시',sigungu:''},ready:true,level:2,next:new Date(${at + 14 * 36e5}).toISOString(),running:false,later:'',failed:false,
      lastAt:new Date(${at - 10 * 36e5}).toISOString(),posted:2,rows:${JSON.stringify(D0.notices || [])}.filter(r=>!passed.has(r.no))};};
  const invoke=async(ch,...a)=>{if(ch==='orb-qa-moon'){const {pcm,...v}=a[1]||{};let b='';if(pcm){const u=new Uint8Array(pcm);for(let i=0;i<u.length;i+=32768)b+=String.fromCharCode(...u.subarray(i,i+32768));}return ask('moon',{to:a[0],v,pcm:btoa(b)});}if(ch==='orb-qa-work')return ask(a[0],a[1]);if(ch==='orb-qa-tax')return ask('tax',{to:a[0],v:a[1]});if(ch==='orb-qa-bots')return bots(a[0],a[1]);if(ch==='orb-qa-std')return std('call',a);if(ch==='orb-qa-std-set')return std('set',a);return {ok:false};};
  window.__dayArgv=${JSON.stringify(['--orb-qa-deck', '--orb-qa-moon', ...D0.args])};
  window.__dayRequire=name=>{if(name==='electron')return {contextBridge:{exposeInMainWorld:(k,v)=>{window[k]=v;}},ipcRenderer:{invoke,on:hear,removeListener(_ch,fn){heard.delete(fn);},send(){}}};throw Error(name);};
})();`;
}
/* 앱이 선 뒤 로그인까지 마친다 */
const after = (day, at) => `(()=>{
  const f=window.__orbFixture,subs=${JSON.stringify(subs(at))};
  ${DAYS[day].firstrun ? '' : `for(const id of ['${ACCOUNT}'])localStorage.removeItem('synk.solio.firstrun.'+id);`}
  f.configure({subs${DAYS[day].empty ? ',canonEmpty:true' : ''}${DAYS[day].clean ? ",inspect:'clean'" : ''},site:'${DAYS[day].site}'});
  addEventListener('load',()=>setTimeout(()=>f.restore(${JSON.stringify(signedIn)}),60));
})();`;

async function page(day, hour = 0) {
  const s = await host(day, true), at = Number(s.clock.at) + hour * 36e5, seat = hour ? 'night' : day;
  desk(day, at); await moonHost(seat, at, !hour);
  await s.api.snapshot();
  const html = fs.readFileSync(path.join(APP, 'renderer', 'index.html'), 'utf8');
  const fixture = `(function(require,process){${fs.readFileSync(path.join(__dirname, 'orb-face-fixture.cjs'), 'utf8')}\n})(window.__dayRequire,{argv:window.__dayArgv,platform:'win32',versions:{}});`;
  const put = `<script>${before(day, at, seat)}</script>\n<script>${fixture.replace(/<\/script/g, '<\\/script')}</script>\n<script>${after(day, at)}</script>\n`;
  return html.replace('<head>', '<head>\n  <base href="/">').replace('<script src="/assets/launcher/engine.js"></script>', put + '<script src="/assets/launcher/engine.js"></script>').replace('<title>솔리오</title>', `<title>솔리오, ${DAYS[day].title}</title>`);
}
const body = req => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', b => { n += b.length; if (n > 6e6) { req.destroy(); no(Error('TOO_BIG')); } else c.push(b); }); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); req.on('error', no); });
const FREE = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self'; frame-src 'none'; object-src 'none'";

http.createServer(async (req, res) => {
  const send = (code, type, data) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'content-security-policy': FREE }); res.end(data); };
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && u.pathname === '/__day/ops') {
      const { day, seat, what, input } = JSON.parse(await body(req));
      if (what === 'moon') { const h = await moonHost(seat); return send(200, 'application/json; charset=utf-8', JSON.stringify(await h[['moon', 'chief'].includes(input.to) ? input.to : 'agenda'].invoke({ ...input.v, ...(typeof input.pcm === 'string' && input.pcm ? { pcm: Buffer.from(input.pcm, 'base64') } : {}) }))); }
      if (!DAYS[day]) return send(404, 'application/json', '{"ok":false}');
      const s = await host(day);
      return send(200, 'application/json; charset=utf-8', JSON.stringify(await (what === 'tax' ? (['snapshot', 'ledger', 'act'].includes(input.to) ? book(day, s)[input.to](input.v) : { ok: false }) : what === 'run' ? s.api.run(input) : s.api.snapshot())));
    }
    if (req.method === 'POST' && u.pathname === '/__day/std') {
      const { day, what, asked } = JSON.parse(await body(req)), d = desk(day);
      if (!d) return send(404, 'application/json', '{"ok":false}');
      if (what === 'set') { d.reset(asked[0]); return send(200, 'application/json', '{"ok":true}'); }
      return send(200, 'application/json; charset=utf-8', JSON.stringify(await d.call(...asked)));
    }
    if (u.pathname === '/__day/std-news') {
      const day = u.searchParams.get('day'), all = news.get(day) || new Set();
      if (!DAYS[day]) return send(404, 'text/plain', '');
      news.set(day, all.add(res));
      res.on('close', () => all.delete(res));
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'content-security-policy': FREE });
      return res.write(':\n\n');
    }
    if (u.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    const day = { '/': 'usual', '/index.html': 'usual', '/busy': 'busy', '/first': 'first', '/quiet': 'quiet' }[u.pathname];
    // 가게의 시계는 화요일 아침 아홉 시에 서 있다. 저녁달은 그날 저녁과 다음 날 아침을 본다
    const hour = { '/evening': 10.5, '/morning': 23.5 }[u.pathname];
    if (hour) return send(200, 'text/html; charset=utf-8', await page('quiet', hour));
    if (day) return send(200, 'text/html; charset=utf-8', await page(day));
    const r = await content({ method: req.method, url: 'synk-desktop://platform' + u.pathname });
    const buf = Buffer.from(await r.arrayBuffer()), type = r.headers.get('content-type') || 'application/octet-stream';
    // 영상은 되감을 수 있게 토막 요청을 받는다
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (r.status === 200 && m) {
      const a = Number(m[1]), z = Math.min(buf.length - 1, m[2] ? Number(m[2]) : buf.length - 1);
      res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${z}/${buf.length}`, 'content-length': z - a + 1, 'cache-control': 'no-store' });
      return res.end(buf.subarray(a, z + 1));
    }
    res.writeHead(r.status, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': buf.length, 'cache-control': 'no-store' });
    return res.end(buf);
  } catch (e) { console.error(e); return send(500, 'text/plain; charset=utf-8', '열지 못했습니다'); }
}).listen(PORT, '127.0.0.1', () => console.log(`솔리오의 하루: http://127.0.0.1:${PORT}/  (일이 쌓인 날 /busy, 처음 켠 날 /first, 할 일이 없는 날 /quiet)`));
for (const day of Object.keys(DAYS)) void host(day).catch(e => console.error(day, e));
