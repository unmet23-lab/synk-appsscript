'use strict';
/* 솔리오 영업 봇: 휴대폰 통화 녹음에서 손님이 물은 것을 읽는다(2026-12-18).
   길: 갤럭시가 통화를 자동 녹음하면 휴대폰의 Recordings\Call에 쌓이고, 윈도우 11이 파일 탐색기에 휴대폰을 보이면
   그 폴더가 %USERPROFILE%\CrossDevice\<휴대폰 이름>\ 아래에 보인다. 이 모듈은 그 폴더를 읽기만 한다.
   - 열어 보는 녹음은 파일 이름이 번호와 날짜뿐인 것(통화 때 연락처에 없던 번호)이다. 이름에 다른 글이 조금이라도 남으면 열지 않는다.
   - 받아쓰기는 이 PC의 faster_whisper로만 한다. 음성도 글도 서버나 AI로 보내지 않는다. 파일 경로는 명령줄이 아니라 표준 입력으로 넘긴다.
   - 받아쓴 글에서 묻는 문장(반복 질문 카드의 규칙)만 남기고, 숫자가 이어진 곳(전화번호, 카드번호)과 메일 주소는 지운다.
   - 손님 표시는 이 PC 장부의 소금으로 만든 HMAC 앞 10자다. 번호 원문은 어디에도 적지 않는다.
   - 휴대폰 녹음은 처음 켠 솔리오 계정 하나에 묶는다. 같은 PC의 다른 계정은 폴더를 훑지 않는다.
   - 남긴 글은 이 PC의 회원 파일(SolioCalls)에만 두고 30일이 지나면 지운다. 꺼 두면 그 계정의 장부를 지운다.
   - snapshot()은 이 PC의 장부만 읽고 곧바로 돌아온다. 휴대폰 폴더를 읽고 받아쓰는 일은 뒤에서 따로 돈다.
   설계는 개발 PC의 git 무시 폴더 docs/_ops/NEXT/솔리오_전화문의_20261218/에 있다. 지금은 개발판에서 SYNK_SOLIO_CALLS=1일 때만 돈다(main.cjs) */
const path = require('node:path');
const crypto = require('node:crypto');
const {homedir} = require('node:os');
const {spawn} = require('node:child_process');
const {fsp, createLogin, memberBase, memberFile, readMemberJson, writeAtomic, sha256} = require('./solio-member-file.cjs');
const {pythonPath} = require('./solio-agenda-voice.cjs');
const {asks} = require('./solio-ops-shop-faq.cjs');

const AUDIO = /\.(?:m4a|amr|3gp|aac|mp3|wav|ogg|opus)$/i;
const KEEP_DAYS = 30, PER_RUN = 5, PER_DAY = 30, MAX_TRIES = 2;
const MAX_LINES = 40, MAX_LINE = 300, MAX_KEEP = 4000;
const MAX_STORE = 1024 * 1024, TRIM_AT = 900 * 1024, MAX_NAMES = 50000, MAX_FILES = 2000, SCAN_DEPTH = 6, SCAN_DIRS = 400;
const MIN_SEC = 15, MAX_SEC = 10 * 60, ONE_MS = 15 * 60e3, GAP_MS = 60e3, STUCK_MS = 20 * 60e3;
const STATES = new Set(['done', 'empty', 'long', 'failed']);
const OWNER_ID = 'solio-phone-owner'; // PC에 하나 두는 「이 휴대폰 녹음을 읽는 계정」 파일의 열쇠

const pad = n => String(n).padStart(2, '0');
const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* ── 파일 이름 읽기 ──
   돌려주는 것: null(소리 파일이 아님) · {kind:'contact'}(열지 않음) · {kind:'number', number, day}
   허용 목록이다. 이름에서 날짜, 번호, 「통화 녹음」 같은 머리말, 구분 기호를 빼고 아무것도 남지 않을 때만 번호 통화로 본다.
   한자, 가나, 이모지, 숫자로 저장된 연락처 이름이나 처음 보는 꼴은 모두 열지 않는 쪽으로 떨어진다 */
function parseCallName(name) {
  if (typeof name !== 'string' || !AUDIO.test(name)) return null;
  // 머리말은 이름 맨 앞에서 한 번만 뺀다. 그 밖의 자리에 남은 글은 연락처 이름일 수 있어 열지 않는다
  let rest = name.replace(/\.[^.]+$/, '').normalize('NFKC').replace(/^\s*(?:통화\s*녹음|call\s*recording)(?=[\s_-])/i, ' ');
  let day = null;
  // 날짜 꼴의 후보를 앞에서부터 모두 보고 맞는 첫 것을 쓴다(국제 번호 +8210…의 열두 자리를 날짜로 잘못 잡아도 다음 후보를 본다)
  for (const when of rest.matchAll(/(?<![\d+])((?:19|20)?\d{2})(\d{2})(\d{2})[ _-]?(\d{2})(\d{2})(\d{2})(?!\d)/g)) {
    const y = when[1].length === 2 ? 2000 + Number(when[1]) : Number(when[1]);
    const [mo, d, h, mi, s] = when.slice(2).map(Number);
    const at = new Date(y, mo - 1, d, h, mi, s);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h <= 23 && mi <= 59 && s <= 59 && at.getMonth() === mo - 1 && at.getDate() === d) {
      day = dayOf(at);
      rest = rest.slice(0, when.index) + ' ' + rest.slice(when.index + when[0].length);
      break;
    }
  }
  const phone = rest.match(/(?<![\d+])(?:\+?82[ -]?)?0?\d{1,2}[ -]?\d{3,4}[ -]?\d{4}(?!\d)/);
  if (!phone) return {kind: 'contact'};
  let number = phone[0].replace(/\D/g, '');
  if (number.startsWith('82')) number = '0' + number.slice(2);
  if (!/^0\d{8,10}$/.test(number)) return {kind: 'contact'};
  rest = rest.replace(phone[0], ' ');
  if (rest.replace(/[\s_\-.()[\]]/g, '') !== '') return {kind: 'contact'};
  return {kind: 'number', number, day};
}

/* ── 받아쓴 글 줄이기 ── 묻는 문장만 남기고 메일 주소와 세 자리 넘는 숫자 묶음(쉼표, 공백, 하이픈으로 끊어 불러도)은 지운다.
   반복 질문의 주제 규칙은 숫자를 보지 않으므로 지워도 세는 결과가 같다 */
const SPOKEN = '공영일이삼사오육칠팔구';
const DIGITISH = `\\d${SPOKEN}`;
// 숫자와 말로 부른 숫자가 섞인 묶음. 한 자씩 띄어 부르거나 쉼표, 「에」로 끊어 불러도 한 묶음으로 본다. 한글 낱말 가운데서는 시작하지 않는다
const MIXED = new RegExp(`(?<![가-힣\\d])[${DIGITISH}](?:[${DIGITISH}\\s,.\\-()에]*[${DIGITISH}])?`, 'g');
const scrubDigits = s => s
  .replace(MIXED, m => ([...m].filter(ch => /\d/.test(ch) || SPOKEN.includes(ch)).length >= 7 ? '[번호]' : m)) // 「공일공 일 이 삼 사 …」, 「010 일이삼사 5678」
  .replace(/\d[\d\s.,\-()]*\d|\d/g, m => (m.match(/\d/g).length >= 3 ? '[번호]' : m));
// 통화는 사장님 말도 한 글에 섞인다. 물음표로 끝나거나, 묻는 꼴로 끝나거나(나요, 까요, 인가요, 습니까 …), 묻고 부탁하는 말(궁금, 문의, 부탁, 알려 주세요)이 든 문장만 남긴다.
// 「주차비는 얼마 안 나와요.」처럼 묻는 낱말만 있고 평서문으로 끝나는 안내는 뺀다
const ASK_END = /(?:나요|까요|[인는은한던]가요|[는은]지요?|니까|냐)[.!~]*$/;
const REQUEST = /궁금|문의(?:해|합|드|요|$)|알려(?:주세|주실|줄|주시겠)|부탁/;
const isAsk = s => { const t = s.replace(/\s/g, ''); return /\?$/.test(t) || ASK_END.test(t) || REQUEST.test(t); };
function keepAsks(lines) {
  const out = [];
  // 받아쓰기는 한 문장을 두 구간으로 나눌 때가 있어 구간을 먼저 이어 붙이고 문장 끝으로 다시 나눈다
  const whole = (Array.isArray(lines) ? lines : []).filter(l => typeof l === 'string').join(' ')
    .normalize('NFKC').replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[주소]')
    .replace(/\s{2,}/g, ' ').trim();
  for (const s of asks(scrubDigits(whole))) {
    if (!isAsk(s)) continue;
    out.push(s.slice(0, MAX_LINE));
    if (out.length >= MAX_LINES) break;
  }
  let text = out.join('\n');
  if (text.length > MAX_KEEP) text = text.slice(0, text.lastIndexOf('\n', MAX_KEEP) > 0 ? text.lastIndexOf('\n', MAX_KEEP) : MAX_KEEP);
  return text;
}

/* ── 휴대폰 폴더 찾기 ── 링크는 따라가지 않고(Dirent가 폴더인 것만), 정해진 깊이와 폴더 수 안에서만 훑는다 */
async function findCallFolder(io, home) {
  const top = path.join(home, 'CrossDevice');
  let phones;
  try { phones = (await io.readdir(top, {withFileTypes: true})).filter(d => d.isDirectory()); } catch { return {state: 'no-link'}; }
  if (!phones.length) return {state: 'no-link'};
  const queue = phones.map(d => ({dir: path.join(top, d.name), depth: 1}));
  let budget = SCAN_DIRS;
  while (queue.length && budget-- > 0) {
    const {dir, depth} = queue.shift();
    let items;
    try { items = await io.readdir(dir, {withFileTypes: true}); } catch { continue; }
    const rec = items.find(d => d.isDirectory() && d.name.toLowerCase() === 'recordings');
    if (rec) {
      let inner = [];
      try { inner = await io.readdir(path.join(dir, rec.name), {withFileTypes: true}); } catch { inner = []; }
      const call = inner.find(d => d.isDirectory() && d.name.toLowerCase() === 'call');
      if (call) return {state: 'ready', folder: path.join(dir, rec.name, call.name)};
    }
    if (depth >= SCAN_DEPTH) continue;
    for (const d of items) if (d.isDirectory() && !d.name.startsWith('.') && !/^(?:android|dcim|pictures|movies|music|download)$/i.test(d.name)) queue.push({dir: path.join(dir, d.name), depth: depth + 1});
  }
  return {state: 'no-folder'};
}

/* ── 이 PC 받아쓰기 ── 셸 없이, 격리 모드 파이썬으로. 파일 경로는 표준 입력 한 줄로 넘겨 프로세스 명령줄에 번호가 남지 않게 한다 */
const SCRIPT = String.raw`
import sys,os,json
os.environ.update(HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',OMP_NUM_THREADS='2')
target=sys.stdin.buffer.read(8192).decode('utf-8').strip()
if not target:sys.exit(25)
try:from faster_whisper import WhisperModel
except Exception:sys.exit(23)
for size in ('small','medium','base'):
    try:
        model=WhisperModel(size,device='cpu',compute_type='int8',local_files_only=True,cpu_threads=3)
        break
    except Exception:pass
else:sys.exit(23)
try:
    segments,info=model.transcribe(target,language='ko',beam_size=3,vad_filter=True,condition_on_previous_text=False)
    sec=float(info.duration or 0)
except Exception:sys.exit(25)
if sec<float(sys.argv[1]) or sec>float(sys.argv[2]):sys.exit(24)
lines=[s.text.strip() for s in segments if s.no_speech_prob<.65 and s.text.strip()]
sys.stdout.buffer.write(json.dumps({'lines':lines},ensure_ascii=False).encode('utf-8'))
`;
const failed = code => Object.assign(new Error(code), {code});
function createTranscriber({python = pythonPath, launch = spawn, timeoutMs = ONE_MS} = {}) {
  const ready = () => !!python();
  /* alive()가 거짓이 되면(로그아웃, 계정 바뀜, 꺼짐, 뒤 회차가 앞섬) 2초 안에 파이썬을 끄고 STT_CANCELLED로 끝낸다 */
  function transcribe(file, {alive = () => true} = {}) {
    const bin = python();
    if (!bin) return Promise.reject(failed('STT_SETUP'));
    return new Promise((resolve, reject) => {
      const proc = launch(bin, ['-I', '-X', 'utf8', '-c', SCRIPT, String(MIN_SEC), String(MAX_SEC)], {
        shell: false, windowsHide: true, cwd: path.dirname(bin), stdio: ['pipe', 'pipe', 'ignore'],
        env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(USERPROFILE|LOCALAPPDATA|APPDATA|SYSTEMROOT|WINDIR|TEMP|TMP|PROGRAMDATA|HOMEDRIVE|HOMEPATH|HF_HOME|HUGGINGFACE_HUB_CACHE)$/i.test(k))),
      });
      let out = '', done = false;
      const finish = (err, value) => { if (done) return; done = true; clearTimeout(timer); clearInterval(watch); if (err || value?.kill) { try { proc.kill(); } catch {} } if (err) reject(failed(err)); else resolve(value.result); };
      // 끝나지 않는 받아쓰기는 같은 파일로 다시 해도 같다. 길이 밖으로 적고 다시 하지 않는다
      const timer = setTimeout(() => finish(null, {kill: true, result: {state: 'long', text: ''}}), timeoutMs);
      const watch = setInterval(() => { if (!alive()) finish('STT_CANCELLED'); }, 2000);
      proc.once('error', () => finish('STT_SETUP'));
      proc.stdin.on('error', () => {});
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', s => { out += s; if (out.length > 256 * 1024) finish('STT_FAILED'); });
      proc.once('close', n => {
        if (n === 23) return finish('STT_SETUP');
        if (n === 24) return finish(null, {result: {state: 'long', text: ''}});
        if (n === 25) return finish('STT_OPEN');
        if (n !== 0) return finish('STT_FAILED');
        let got = null;
        try { got = JSON.parse(out); } catch { return finish('STT_FAILED'); }
        const text = keepAsks(got?.lines);
        finish(null, {result: text ? {state: 'done', text} : {state: 'empty', text: ''}});
      });
      proc.stdin.end(Buffer.from(file, 'utf8'));
    });
  }
  return {ready, transcribe};
}

/* ── 장부 ── { version:1, salt, calls:{ id:{day, who, state, tries, text?} }, days:{ 'YYYY-MM-DD': n } } */
const newSalt = () => crypto.randomBytes(32).toString('hex');
function checkedDoc(doc) {
  // 칸 하나가 상해도 남은 칸은 살린다(소금이 상했으면 새 소금, 날마다 센 수가 상했으면 빈 수)
  if (!doc || doc.version !== 1) return {version: 1, salt: newSalt(), calls: {}, days: {}};
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const salt = typeof doc.salt === 'string' && /^[0-9a-f]{64}$/.test(doc.salt) ? doc.salt : newSalt();
  const calls = {}, days = {};
  for (const [id, c] of Object.entries(plain(doc.calls) ? doc.calls : {})) {
    if (!/^[0-9a-f]{24}$/.test(id) || !c || !isDay(c.day) || !STATES.has(c.state) || !/^P[0-9a-f]{10}$/.test(c.who)) continue;
    const row = {day: c.day, who: c.who, state: c.state, tries: Number.isInteger(c.tries) && c.tries >= 0 ? Math.min(c.tries, MAX_TRIES) : 0};
    if (c.state === 'done') { if (typeof c.text !== 'string' || !c.text) continue; row.text = c.text.slice(0, MAX_KEEP); }
    calls[id] = row;
  }
  for (const [d, n] of Object.entries(plain(doc.days) ? doc.days : {})) if (isDay(d) && Number.isInteger(n) && n >= 0) days[d] = Math.min(n, PER_DAY);
  return {version: 1, salt, calls, days};
}
const whoOf = (number, salt) => 'P' + crypto.createHmac('sha256', salt).update('solio-call:' + number).digest('hex').slice(0, 10);
function prune(doc, today) {
  const first = addDays(today, -(KEEP_DAYS - 1));
  for (const [id, c] of Object.entries(doc.calls)) if (c.day < first || c.day > today) delete doc.calls[id];
  for (const d of Object.keys(doc.days)) if (d < first) delete doc.days[d];
  // 상한에 가까우면 가장 오래된 줄의 글부터 덜어 낸다. 번호(id)는 남겨 같은 녹음을 다시 받아쓰지 않게 한다
  if (Buffer.byteLength(JSON.stringify(doc)) > TRIM_AT) {
    const old = Object.entries(doc.calls).sort(([a, x], [b, y]) => (x.day < y.day ? -1 : x.day > y.day ? 1 : a < b ? -1 : 1));
    let size = Buffer.byteLength(JSON.stringify(doc));
    for (const [, c] of old) {
      if (size <= TRIM_AT) break;
      if (c.state !== 'done') continue;
      size -= Buffer.byteLength(JSON.stringify(c.text)) + 8;
      c.state = 'empty'; delete c.text;
    }
    while (old.length && Buffer.byteLength(JSON.stringify(doc)) > TRIM_AT) delete doc.calls[old.shift()[0]];
  }
  return doc;
}
/* 사업 점검의 반복 질문 입력과 같은 꼴(solio-ops-shop-faq.cjs) */
function rowsOf(doc, today) {
  const first = addDays(today, -(KEEP_DAYS - 1)), rows = [];
  for (const [id, c] of Object.entries(doc.calls))
    if (c.state === 'done' && c.text && c.day >= first && c.day <= today)
      rows.push({문의번호: 'call-' + id, 건번호: c.who, 고객: c.who, 날짜: c.day, 방향: '수신', 내용: c.text, 동의: ''});
  return rows.sort((a, b) => (a.날짜 < b.날짜 ? 1 : a.날짜 > b.날짜 ? -1 : a.문의번호 < b.문의번호 ? -1 : 1));
}

function createPhoneCalls({userData, getAuthState, home = homedir(), io = fsp, stt = createTranscriber(), now = () => new Date(), enabled = () => true,
  gapMs = GAP_MS, stuckMs = STUCK_MS} = {}) {
  const login = createLogin(getAuthState), base = memberBase(io, userData, 'SolioCalls');
  const status = new Map(); // 계정마다 마지막으로 휴대폰을 본 결과(수만)
  const purged = new Set();
  let running = null, turn = 0; // running: {held, turn, startedAt, promise}. 뒤 회차가 앞서면 turn이 바뀌어 앞 회차는 더 적지 않는다

  async function readDoc(held) {
    let doc = null;
    try { doc = await readMemberJson(io, base, held.id, MAX_STORE); } catch (e) { if (e.code !== 'BROKEN') throw e; doc = null; }
    return checkedDoc(doc);
  }
  /* 이 PC에서 휴대폰 녹음을 읽는 계정. 처음 켠 계정이 갖고, 다른 계정이면 false */
  async function claim(held, alive) {
    const owner = await readMemberJson(io, base, OWNER_ID, 4096); // 상한 주인 파일(BROKEN)은 던져서 이 회차를 멈춘다. 새 주인으로 덮지 않는다
    const mine = sha256('solio-phone-owner:' + held.id);
    if (owner !== null) return owner?.version === 1 && owner.owner === mine;
    await writeAtomic(io, base, OWNER_ID, JSON.stringify({version: 1, owner: mine}), alive);
    return true;
  }
  /* 폴더의 이름을 모두 거른 뒤(연락처 통화와 30일 밖은 이름만 보고 뺀다) 남은 것만 크기와 시각을 읽는다 */
  async function listCalls(folder, salt, today) {
    let names;
    try { names = (await io.readdir(folder, {withFileTypes: true})).filter(d => d.isFile()).map(d => d.name).slice(0, MAX_NAMES); } catch { return null; }
    const first = addDays(today, -(KEEP_DAYS - 1)), maybe = [], fresh = [];
    let seen = 0, skipped = 0;
    for (const name of names) {
      const parsed = parseCallName(name);
      if (!parsed) continue;
      seen++;
      if (parsed.kind !== 'number') { skipped++; continue; } // 연락처 통화는 열지도, 크기를 읽지도, 적지도 않는다
      if (parsed.day && (parsed.day < first || parsed.day > today)) continue;
      maybe.push({name, parsed});
    }
    // 이름에 날짜가 있는 최근 녹음부터 읽는다. 날짜 없는 이름은 수정 시각을 봐야 해서 뒤에 둔다
    maybe.sort((a, b) => (b.parsed.day || '').localeCompare(a.parsed.day || '') || (a.name < b.name ? 1 : -1));
    for (const {name, parsed} of maybe.slice(0, MAX_FILES)) {
      let st;
      try { st = await io.lstat(path.join(folder, name)); } catch { continue; }
      if (!st.isFile()) continue;
      const day = parsed.day || dayOf(new Date(st.mtimeMs));
      if (day < first || day > today) continue; // 30일 지난 녹음은 다시 열지 않는다
      const id = sha256([name, st.size, Math.round(st.mtimeMs)].join('|')).slice(0, 24);
      fresh.push({id, name, day, who: whoOf(parsed.number, salt), at: st.mtimeMs});
    }
    return {seen, skipped, fresh: fresh.sort((a, b) => b.at - a.at)};
  }
  async function pump(held, alive) {
    const today = dayOf(now()), put = s => { if (alive()) status.set(held.id, {...s, at: Date.now()}); };
    if (!(await claim(held, alive))) return put({state: 'other-account', seen: 0, skipped: 0, pending: 0});
    let doc = await readDoc(held);
    const save = () => writeAtomic(io, base, held.id, JSON.stringify(doc), alive);
    // 30일 지난 줄은 휴대폰이 연결돼 있든 없든 먼저 지운다
    const before = JSON.stringify(doc);
    if (JSON.stringify(prune(doc, today)) !== before && alive()) await save();
    const found = await findCallFolder(io, home);
    if (!alive()) return;
    if (found.state !== 'ready') return put({state: found.state, seen: 0, skipped: 0, pending: 0});
    const list = await listCalls(found.folder, doc.salt, today);
    if (!alive()) return;
    if (!list) return put({state: 'no-folder', seen: 0, skipped: 0, pending: 0});
    const todo = list.fresh.filter(f => { const c = doc.calls[f.id]; return !c || (c.state === 'failed' && c.tries < MAX_TRIES); });
    const ready = stt.ready();
    put({state: ready ? 'ready' : 'no-stt', seen: list.seen, skipped: list.skipped, pending: todo.length});
    if (!ready) return;
    let ran = 0;
    for (const f of todo) {
      if (ran >= PER_RUN || (doc.days[today] || 0) >= PER_DAY || !alive()) break;
      ran++;
      const file = path.join(found.folder, f.name);
      let got;
      try { got = await stt.transcribe(file, {alive}); } catch (e) {
        if (e.code === 'STT_CANCELLED') return;
        if (e.code === 'STT_SETUP') { put({...status.get(held.id), state: 'no-stt'}); break; } // 설치 문제는 녹음 탓으로 적지 않는다
        if (e.code === 'STT_OPEN' && !(await io.lstat(file).catch(() => null))) { put({...status.get(held.id), state: 'no-link'}); break; } // 휴대폰이 잠깐 끊김
        got = {state: 'failed', text: ''};
      }
      if (!alive()) return; // 받아쓰는 사이 계정이 바뀌었거나 꺼졌으면 끝난 글을 어디에도 적지 않는다
      doc = prune(await readDoc(held), today); // 다른 회차가 그사이 적었을 수 있다
      const prev = doc.calls[f.id];
      const row = {day: f.day, who: f.who, state: got.state, tries: (prev?.tries || 0) + (got.state === 'failed' ? 1 : 0)};
      if (got.state === 'done') row.text = got.text;
      doc.calls[f.id] = row;
      if (got.state !== 'failed') doc.days[today] = (doc.days[today] || 0) + 1;
      prune(doc, today);
      await save();
      const s = status.get(held.id);
      if (s) s.pending = Math.max(0, s.pending - 1);
    }
  }
  const aliveFor = (held, mine) => () => mine === turn && login.same(held) && enabled();
  /* 뒤 회차를 시작한다. 앞 회차가 다른 계정 것이거나 휴대폰 폴더 읽기에 걸려 STUCK_MS를 넘겼으면 그 회차를 물리고 새로 시작한다 */
  function kick(held) {
    const last = status.get(held.id)?.at || 0;
    if (running) {
      const same = running.held.id === held.id && running.held.generation === held.generation;
      if (same && Date.now() - running.startedAt < stuckMs) return;
      turn++;
      running = null;
    }
    if (Date.now() - last < gapMs) return;
    status.set(held.id, {...(status.get(held.id) || {state: 'checking', seen: 0, skipped: 0, pending: 0}), at: Date.now()});
    const mine = ++turn, alive = aliveFor(held, mine);
    const job = {held, startedAt: Date.now(), promise: null};
    job.promise = pump(held, alive).catch(() => {}).finally(() => {
      if (running === job) running = null;
      const s = status.get(held.id);
      if (s && mine === turn) s.at = Date.now();
    });
    running = job;
  }
  /* 꺼 두면 돌던 회차를 물리고, 지금 계정의 장부를 지우고, 이 계정이 휴대폰 녹음을 쥐고 있었으면 그것도 놓는다(받아쓴 글을 기한 없이 두지 않는다) */
  async function purge(held) {
    if (running) { turn++; running = null; }
    if (purged.has(held.id)) return;
    status.delete(held.id);
    try { await io.rm(memberFile(base.root, held.id), {force: true}); } catch { return; } // 지우지 못했으면 다음 점검에서 다시 지운다
    let owner = null;
    try { owner = await readMemberJson(io, base, OWNER_ID, 4096); } catch { owner = null; }
    if (owner?.owner === sha256('solio-phone-owner:' + held.id)) { try { await io.rm(memberFile(base.root, OWNER_ID), {force: true}); } catch { return; } }
    purged.add(held.id);
  }

  /* 사업 점검이 부른다. 이 PC의 장부만 읽고 바로 돌아온다 */
  async function snapshot() {
    const off = {ok: true, state: 'off', rows: [], seen: 0, read: 0, skipped: 0, pending: 0};
    const held = login.login();
    if (!held) return off;
    if (!enabled()) { await purge(held); return off; }
    purged.delete(held.id);
    let doc;
    try { doc = await readDoc(held); } catch { return {...off, ok: false, state: 'storage'}; }
    if (!login.same(held)) return off;
    const today = dayOf(now()), rows = rowsOf(doc, today);
    kick(held);
    const s = status.get(held.id) || {state: 'checking', seen: 0, skipped: 0, pending: 0};
    return {ok: true, state: s.state, rows: s.state === 'other-account' ? [] : rows, seen: s.seen, read: rows.length, skipped: s.skipped, pending: s.pending};
  }
  /* 회원 자료 지우기(main.cjs handWiredWipes)가 부른다. 돌던 회차를 물리고 들고 있던 상태를 잊는다.
     장부 파일은 지우기 차례가 지우고, 이 PC의 휴대폰 녹음을 그 계정이 쥐고 있었으면 주인 파일도 여기서 놓는다(남으면 다른 계정이 「다른 계정」에 머문다) */
  async function forget(memberId) {
    turn++; running = null; status.clear(); purged.clear();
    if (typeof memberId !== 'string' || !memberId) return;
    let owner = null;
    try { owner = await readMemberJson(io, base, OWNER_ID, 4096); } catch { owner = null; }
    if (owner?.owner === sha256('solio-phone-owner:' + memberId)) await io.rm(memberFile(base.root, OWNER_ID), {force: true});
  }
  /* 시험과 개발 도구용: 뒤에서 도는 회차를 기다린다 */
  const settle = () => running?.promise || Promise.resolve();
  return {snapshot, settle, forget};
}

module.exports = {createPhoneCalls, createTranscriber, parseCallName, keepAsks, findCallFolder, checkedDoc, prune, rowsOf, whoOf, KEEP_DAYS, PER_RUN, PER_DAY, TRIM_AT};
