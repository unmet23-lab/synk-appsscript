'use strict';
/* 솔리오 영업 봇: 휴대폰 통화 녹음에서 손님이 물은 것을 읽는다(2026-12-18).
   길: 갤럭시가 통화를 자동 녹음하면 휴대폰의 Recordings\Call에 쌓이고, 윈도우 11이 파일 탐색기에 휴대폰을 보이면
   그 폴더가 %USERPROFILE%\CrossDevice\<휴대폰 이름>\ 아래에 보인다. 이 모듈은 그 폴더를 읽기만 한다.
   - 열어 보는 녹음은 파일 이름이 번호와 날짜뿐인 것(통화 때 연락처에 없던 번호)이다. 이름에 다른 글이 조금이라도 남으면 열지 않는다.
   - 받아쓰기는 이 PC의 faster_whisper로만 한다. 음성도 글도 서버나 AI로 보내지 않는다. 파일 경로는 명령줄이 아니라 표준 입력으로 넘긴다.
   - 받아쓴 글은 이 PC 메모리에서만 읽고 버린다. 장부에는 손님이 물은 주제 열쇠(주차, 가격 …)만 적는다. 손님 문장, 번호, 이름은 디스크에 남지 않는다.
   - 손님 표시는 이 PC 장부의 소금으로 만든 HMAC 앞 10자다. 번호 원문은 어디에도 적지 않는다.
   - 휴대폰 녹음은 처음 켠 솔리오 계정 하나에 묶는다. 같은 PC의 다른 계정은 폴더를 훑지 않는다.
   - 장부는 이 PC의 회원 파일(SolioCalls)에만 두고 30일이 지나면 지운다. 꺼 두면 그 계정의 장부를 지운다.
   - 사람이 내 가게에서 켠 계정만 돈다(장부의 on 칸). 끄면 장부를 지우니 켠 상태도 함께 사라진다.
   - snapshot()과 view()는 이 PC의 장부만 읽고 곧바로 돌아온다. 휴대폰 폴더를 읽고 받아쓰는 일은 뒤에서 따로 돈다.
   설계는 개발 PC의 git 무시 폴더 docs/_ops/NEXT/솔리오_전화문의_20261218/에 있다. 지금은 개발판에서만 쓸 수 있다(main.cjs) */
const path = require('node:path');
const crypto = require('node:crypto');
const {homedir} = require('node:os');
const {spawn} = require('node:child_process');
const {fsp, createLogin, memberBase, memberFile, readMemberJson, writeAtomic, createLine, sha256} = require('./solio-member-file.cjs');
const {pythonPath} = require('./solio-agenda-voice.cjs');
const {asks, subjects, TOPIC_KEYS} = require('./solio-ops-shop-faq.cjs');
const {refused} = require('./solio-order-mail.cjs');

const AUDIO = /\.(?:m4a|amr|3gp|aac|mp3|wav|ogg|opus)$/i;
const KEEP_DAYS = 30, PER_RUN = 5, PER_DAY = 30, MAX_TRIES = 2;
const VERSION = 2;
/* 켤 때 본 안내의 판. 읽는 것, 받아쓰는 곳, 남기는 것이 바뀌면 올린다. 화면(solio-calls-model.mjs)의 값과 같아야 켜진다 */
const CALLS_CONSENT = 1;
const MAX_STORE = 1024 * 1024, TRIM_AT = 900 * 1024, MAX_OLD = 100000, OLD_MS = 60 * 60e3, MAX_FILES = 2000, SCAN_DEPTH = 6, SCAN_DIRS = 400;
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
  let rest = name.replace(/\.[^.]+$/, '').normalize('NFKC').replace(/^\s*(?:통화\s*녹음|call\s*recording)(?=[\s_\-([])/i, ' ');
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

/* ── 받아쓴 글에서 주제 뽑기 ── 받아쓴 글은 이 함수 안(메모리)에서만 읽고, 장부에는 손님이 물은 주제 열쇠만 넘긴다.
   그래서 말로 부른 번호, 이름, 주소를 가려내는 규칙이 따로 필요 없다(설계 검토 12-18, 안 B) */
// 통화는 사장님 말도 한 글에 섞인다. 물음표로 끝나거나, 묻는 꼴로 끝나거나(나요, 까요, 인가요, 습니까 …), 묻는 낱말로 끝나거나(얼마예요, 어디예요, 몇 시예요),
// 묻고 부탁하는 말(궁금, 문의, 부탁, 알려 주세요)이 든 문장만 남긴다. 「주차비는 얼마 안 나와요.」처럼 묻는 낱말 뒤에 다른 말로 끝나는 안내는 뺀다
const ASK_END = /(?:나요|까요|[인는은한던]가요|[는은]지요?|니까|냐)[.!~]*$/;
const WH_END = /(?:얼마|언제|어디|몇[가-힣]?|뭐|무엇|누구|어떻게돼|어때)(?:이?에요|예요|이죠|죠|지요|인데요|야|요)?[.!~]*$/;
const REQUEST = /궁금|문의(?:해|합|드|요|$)|알려(?:주세|주실|줄|주시겠)|부탁/;
const isAsk = s => { const t = s.replace(/\s/g, ''); return /\?$/.test(t) || ASK_END.test(t) || WH_END.test(t) || REQUEST.test(t); };
/* 묻는 문장이 하나도 없으면 null(빈 통화). 수신을 거부하는 말이 나오면 주제 없이 거부로 적어 그 손님을 반복 질문에서 뺀다 */
function askedTopics(lines) {
  // 받아쓰기는 한 문장을 두 구간으로 나눌 때가 있어 구간을 먼저 이어 붙이고 문장 끝으로 다시 나눈다
  const whole = (Array.isArray(lines) ? lines : []).filter(l => typeof l === 'string').join(' ')
    .normalize('NFKC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (refused.test(whole)) return {topics: [], refused: true};
  let asked = false;
  const found = new Set();
  for (const s of asks(whole)) {
    if (!isAsk(s)) continue;
    asked = true;
    for (const t of subjects(s)) found.add(t);
  }
  return asked ? {topics: TOPIC_KEYS.filter(k => found.has(k)), refused: false} : null;
}

/* ── 휴대폰 폴더 찾기 ── 링크는 따라가지 않고(Dirent가 폴더인 것만), 정해진 깊이와 폴더 수 안에서만 훑는다.
   alive()가 거짓이 되면(끔, 계정 바뀜) 다음 폴더를 열기 전에 멈춘다 */
async function findCallFolder(io, home, alive = () => true) {
  if (!alive()) return {state: 'cancelled'};
  const top = path.join(home, 'CrossDevice');
  let phones;
  try { phones = (await io.readdir(top, {withFileTypes: true})).filter(d => d.isDirectory()); } catch { return {state: 'no-link'}; }
  if (!phones.length) return {state: 'no-link'};
  const queue = phones.map(d => ({dir: path.join(top, d.name), depth: 1}));
  let budget = SCAN_DIRS;
  while (queue.length && budget-- > 0) {
    if (!alive()) return {state: 'cancelled'};
    const {dir, depth} = queue.shift();
    let items;
    try { items = await io.readdir(dir, {withFileTypes: true}); } catch { continue; }
    const rec = items.find(d => d.isDirectory() && d.name.toLowerCase() === 'recordings');
    if (rec && alive()) {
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
/* 받아쓰기 준비 확인: faster_whisper를 들일 수 있고 받아쓸 모델 하나가 이 PC에 받아져 있는가. 모델을 메모리에 올리지 않고 자리만 본다 */
const PROBE = String.raw`
import sys,os
os.environ.update(HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1')
try:from faster_whisper.utils import download_model
except Exception:sys.exit(23)
for size in ('small','medium','base'):
    try:
        download_model(size,local_files_only=True)
        sys.exit(0)
    except SystemExit:raise
    except Exception:pass
sys.exit(23)
`;
const PROBE_MS = 10 * 60e3, PROBE_WAIT = 30e3;
const failed = code => Object.assign(new Error(code), {code});
const childEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(USERPROFILE|LOCALAPPDATA|APPDATA|SYSTEMROOT|WINDIR|TEMP|TMP|PROGRAMDATA|HOMEDRIVE|HOMEPATH|HF_HOME|HUGGINGFACE_HUB_CACHE)$/i.test(k)));
function createTranscriber({python = pythonPath, launch = spawn, timeoutMs = ONE_MS} = {}) {
  /* 확인 결과는 10분 동안 쓴다. 받아쓰다 준비 문제(STT_SETUP)를 만나면 버리고 다음에 다시 본다 */
  let probe = null;
  function ready() {
    const bin = python();
    if (!bin) return Promise.resolve(false);
    if (probe && probe.bin === bin && Date.now() - probe.at < PROBE_MS) return probe.promise;
    const promise = new Promise(resolve => {
      let proc;
      try { proc = launch(bin, ['-I', '-X', 'utf8', '-c', PROBE], {shell: false, windowsHide: true, cwd: path.dirname(bin), stdio: ['ignore', 'ignore', 'ignore'], env: childEnv()}); } catch { resolve(false); return; }
      const timer = setTimeout(() => { try { proc.kill(); } catch {} resolve(false); }, PROBE_WAIT);
      proc.once('error', () => { clearTimeout(timer); resolve(false); });
      proc.once('close', n => { clearTimeout(timer); resolve(n === 0); });
    });
    probe = {bin, at: Date.now(), promise};
    return promise;
  }
  /* alive()가 거짓이 되면(로그아웃, 계정 바뀜, 꺼짐, 뒤 회차가 앞섬) 2초 안에 파이썬을 끄고 STT_CANCELLED로 끝낸다 */
  function transcribe(file, {alive = () => true} = {}) {
    const bin = python();
    if (!bin) { probe = null; return Promise.reject(failed('STT_SETUP')); }
    return new Promise((resolve, reject) => {
      const proc = launch(bin, ['-I', '-X', 'utf8', '-c', SCRIPT, String(MIN_SEC), String(MAX_SEC)], {
        shell: false, windowsHide: true, cwd: path.dirname(bin), stdio: ['pipe', 'pipe', 'ignore'],
        env: childEnv(),
      });
      let out = '', done = false;
      const finish = (err, value) => { if (done) return; done = true; clearTimeout(timer); clearInterval(watch); if (err || value?.kill) { try { proc.kill(); } catch {} } if (err) reject(failed(err)); else resolve(value.result); };
      // 끝나지 않는 받아쓰기는 같은 파일로 다시 해도 같다. 길이 밖으로 적고 다시 하지 않는다
      const timer = setTimeout(() => finish(null, {kill: true, result: {state: 'long'}}), timeoutMs);
      const watch = setInterval(() => { if (!alive()) finish('STT_CANCELLED'); }, 2000);
      proc.once('error', () => { probe = null; finish('STT_SETUP'); });
      proc.stdin.on('error', () => {});
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', s => { out += s; if (out.length > 256 * 1024) finish('STT_FAILED'); });
      proc.once('close', n => {
        if (n === 23) { probe = null; return finish('STT_SETUP'); }
        if (n === 24) return finish(null, {result: {state: 'long'}});
        if (n === 25) return finish('STT_OPEN');
        if (n !== 0) return finish('STT_FAILED');
        let got = null;
        try { got = JSON.parse(out); } catch { return finish('STT_FAILED'); }
        const asked = askedTopics(got?.lines);
        finish(null, {result: asked ? {state: 'done', ...asked} : {state: 'empty'}});
      });
      proc.stdin.end(Buffer.from(file, 'utf8'));
    });
  }
  return {ready, transcribe};
}

/* ── 장부 ── { version:2, salt, on?:{consent}, calls:{ id:{day, who, state, tries, topics?, refused?} }, days:{ 'YYYY-MM-DD': n } }
   version 1(받아쓴 문장 글을 두던 첫 판)은 읽을 때 주제 열쇠로 바꾸고 글은 버린다. 회차는 휴대폰 폴더를 열기 전에 늘 장부를 덮어쓰므로 옛 글은 첫 회차에서 사라진다 */
const newSalt = () => crypto.randomBytes(32).toString('hex');
const BROKEN = new WeakSet(); // BROKEN: 상해서 읽지 못한 장부를 빈 장부로 바꾼 것
const topicList = v => (Array.isArray(v) ? TOPIC_KEYS.filter(k => v.includes(k)) : []);
function checkedDoc(doc) {
  // 칸 하나가 상해도 남은 칸은 살린다(소금이 상했으면 새 소금, 날마다 센 수가 상했으면 빈 수)
  if (!doc || (doc.version !== 1 && doc.version !== VERSION)) return {version: VERSION, salt: newSalt(), calls: {}, days: {}};
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const salt = typeof doc.salt === 'string' && /^[0-9a-f]{64}$/.test(doc.salt) ? doc.salt : newSalt();
  const calls = {}, days = {};
  for (const [id, c] of Object.entries(plain(doc.calls) ? doc.calls : {})) {
    if (!/^[0-9a-f]{24}$/.test(id) || !c || !isDay(c.day) || !STATES.has(c.state) || !/^P[0-9a-f]{10}$/.test(c.who)) continue;
    const row = {day: c.day, who: c.who, state: c.state, tries: Number.isInteger(c.tries) && c.tries >= 0 ? Math.min(c.tries, MAX_TRIES) : 0};
    if (c.state === 'done') {
      const old = doc.version === 1 && typeof c.text === 'string' ? c.text : null;
      row.topics = old !== null ? [...TOPIC_KEYS.filter(k => subjects(old).has(k))] : topicList(c.topics);
      if (c.refused === true || (old !== null && refused.test(old))) row.refused = true;
    }
    calls[id] = row;
  }
  for (const [d, n] of Object.entries(plain(doc.days) ? doc.days : {})) if (isDay(d) && Number.isInteger(n) && n >= 0) days[d] = Math.min(n, PER_DAY);
  const on = plain(doc.on) && Number.isSafeInteger(doc.on.consent) && doc.on.consent > 0 ? {on: {consent: doc.on.consent}} : {};
  return {version: VERSION, salt, ...on, calls, days};
}
/* 지금 판의 안내를 보고 켠 장부인가. 첫 판(환경 값으로 켜던 때)의 장부와 옛 안내로 켠 장부는 꺼진 것으로 본다 */
const isOn = doc => doc?.on?.consent === CALLS_CONSENT;
const whoOf = (number, salt) => 'P' + crypto.createHmac('sha256', salt).update('solio-call:' + number).digest('hex').slice(0, 10);
function prune(doc, today) {
  const first = addDays(today, -(KEEP_DAYS - 1));
  for (const [id, c] of Object.entries(doc.calls)) if (c.day < first || c.day > today) delete doc.calls[id];
  for (const d of Object.keys(doc.days)) if (d < first) delete doc.days[d];
  // 상한을 넘으면 가장 오래된 줄부터 덜어 낸다(줄마다 주제 열쇠뿐이라 30일 동안 하루 30통을 적어도 닿지 않는다)
  if (Buffer.byteLength(JSON.stringify(doc)) > TRIM_AT) {
    const old = Object.entries(doc.calls).sort(([a, x], [b, y]) => (x.day < y.day ? -1 : x.day > y.day ? 1 : a < b ? -1 : 1));
    while (old.length && Buffer.byteLength(JSON.stringify(doc)) > TRIM_AT) delete doc.calls[old.shift()[0]];
  }
  return doc;
}
/* 최근 30일에 받아쓴 통화 수. 묻는 말이 없던 통화(empty)도 받아쓴 것이라 센다. 영업 봇 일지의 수와 같은 셈이다 */
function heardOf(doc, today) {
  const first = addDays(today, -(KEEP_DAYS - 1));
  return Object.values(doc.calls).filter(c => (c.state === 'done' || c.state === 'empty') && c.day >= first && c.day <= today).length;
}
/* 사업 점검의 반복 질문 입력과 같은 꼴(solio-ops-shop-faq.cjs). 글 대신 주제 열쇠를 넘기고, 수신 거부 통화는 동의 「아니오」로 넘긴다 */
function rowsOf(doc, today) {
  const first = addDays(today, -(KEEP_DAYS - 1)), rows = [];
  for (const [id, c] of Object.entries(doc.calls))
    if (c.state === 'done' && c.day >= first && c.day <= today)
      rows.push({문의번호: 'call-' + id, 건번호: c.who, 고객: c.who, 날짜: c.day, 방향: '수신', 주제: [...c.topics], 동의: c.refused ? '아니오' : ''});
  return rows.sort((a, b) => (a.날짜 < b.날짜 ? 1 : a.날짜 > b.날짜 ? -1 : a.문의번호 < b.문의번호 ? -1 : 1));
}

/* enabled: 이 판에서 쓸 수 있는가(개발판). onChanged: 뒤 회차가 끝나거나 켜고 끈 뒤 부른다(화면이 다시 읽는다) */
function createPhoneCalls({userData, getAuthState, home = homedir(), io = fsp, stt = createTranscriber(), now = () => new Date(), enabled = () => true,
  onChanged = () => {}, gapMs = GAP_MS, stuckMs = STUCK_MS} = {}) {
  const login = createLogin(getAuthState), base = memberBase(io, userData, 'SolioCalls');
  /* 같은 파일의 읽기, 바꾸기, 지우기를 파일마다 한 줄로 세운다. Windows는 읽는 손잡이가 열린 파일을 이름 바꾸기로 덮지 못한다(EPERM).
     회차의 저장과 화면의 점검이 겹쳐도 저장소 문제로 떨어지지 않게 한다. 한 번의 읽기나 쓰기만 줄을 서고 회차 전체는 줄을 서지 않는다 */
  const line = createLine();
  const readOf = (id, max) => line(id, () => readMemberJson(io, base, id, max));
  const writeOf = (id, text, guard) => line(id, () => writeAtomic(io, base, id, text, guard));
  const rmOf = id => line(id, () => io.rm(memberFile(base.root, id), {force: true}));
  const status = new Map(); // 계정마다 마지막으로 휴대폰을 본 결과(수만)
  const heardRun = new Map(); // 계정마다 한 통 이상 받아쓰고 끝난 마지막 회차 {at, n}(영업 봇 일지용, 메모리에만)
  const purged = new Set();
  /* 끄기를 눌렀는데 장부를 지우지 못한 계정. 장부에 켠 칸이 남아 있어도 꺼진 것으로 보고, 점검마다 다시 지운다(GA3).
     메모리에만 둔다. 앱을 다시 열면 장부대로 켜진 채 저장소 문제로 알리고, 사람이 다시 끌 수 있다 */
  const wantOff = new Set();
  const isOnFor = (held, doc) => isOn(doc) && !wantOff.has(held.id);
  const changed = () => { try { onChanged(); } catch {} };
  /* 장부를 지우거나 켜는 일(snapshot의 지우기, 켜고 끄기)은 하나씩 한다. 켜는 사이에 끄기나 점검이 끼어 켠 장부를 지우거나 끈 뒤에 켜지는 일이 없게 한다(GA4) */
  let gate = Promise.resolve();
  const serial = fn => { const p = gate.then(fn, fn); gate = p.then(() => {}, () => {}); return p; };
  /* 계정마다 상태(수만). since는 지금 상태가 시작된 때다. 같은 상태가 이어지면 그대로 두어, 오늘 목록에서 넘긴 줄이 같은 일로는 다시 서지 않고
     한 번 풀렸다가 다시 생기면 새 일로 선다(GA8) */
  const setStatus = (id, s) => { const prev = status.get(id); status.set(id, {...s, since: prev?.state === s.state && prev.since ? prev.since : Date.now(), at: Date.now()}); };
  const inflight = new Set(); // 물린 회차도 끝날 때까지 담아 둔다(settle이 기다린다)
  let running = null, turn = 0; // running: {held, turn, startedAt, promise}. 뒤 회차가 앞서면 turn이 바뀌어 앞 회차는 더 적지 않는다

  async function readDoc(held) {
    let raw = null, broken = false;
    try { raw = await readOf(held.id, MAX_STORE); } catch (e) { if (e.code !== 'BROKEN') throw e; broken = true; }
    const doc = checkedDoc(raw);
    // 옛 판(받아쓴 글이 든 장부)이거나 고친 칸이 있거나 상한 파일이면 다음 저장에서 반드시 덮는다
    // 읽히기는 하지만 모르는 판(앞으로 올 판에서 되돌아온 앱)이거나 객체가 아닌 장부도 상한 것으로 본다. 끈 것으로 보면 지워 버린다
    const known = raw === null || (raw && typeof raw === 'object' && !Array.isArray(raw) && (raw.version === 1 || raw.version === VERSION));
    if (broken || !known) BROKEN.add(doc);
    return doc;
  }
  /* 이 PC에서 휴대폰 녹음을 읽는 계정. 처음 켠 계정이 갖고, 다른 계정이면 false */
  async function claim(held, alive) {
    const owner = await readOf(OWNER_ID, 4096); // 상한 주인 파일(BROKEN)은 던져서 이 회차를 멈춘다. 새 주인으로 덮지 않는다
    const mine = sha256('solio-phone-owner:' + held.id);
    if (owner !== null) return owner?.version === 1 && owner.owner === mine;
    await writeOf(OWNER_ID, JSON.stringify({version: 1, owner: mine}), alive);
    return true;
  }
  /* 폴더의 이름을 모두 거른 뒤(연락처 통화와 30일 밖은 이름만 보고 뺀다) 남은 것만 크기와 시각을 읽는다.
     이름은 읽어 온 그대로 모두 본다(앞에서 자르면 폴더가 돌려주는 차례에 따라 오늘 녹음이 빠진다).
     이름에 날짜가 없는 녹음은 시각을 읽어야 30일 밖인지 안다. 보통은 회차마다 모두 읽고, 그런 이름이 MAX_FILES를 넘는 큰 폴더에서만
     30일 밖으로 본 이름을 한 시간 동안 다시 읽지 않는다(같은 이름에 새 녹음이 덮여도 한 시간 안에 다시 본다) */
  const oldNames = new Map();
  async function listCalls(folder, today, alive = () => true) {
    let names;
    try { names = (await io.readdir(folder, {withFileTypes: true})).filter(d => d.isFile()).map(d => d.name); } catch { return null; }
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
    const remember = maybe.filter(m => !m.parsed.day).length > MAX_FILES, at = Date.now();
    if (!remember) oldNames.clear();
    for (const {name, parsed} of maybe) {
      if (!alive()) return null; // 끈 뒤에는 남은 녹음의 크기와 시각도 읽지 않는다
      if (fresh.length >= MAX_FILES) break;
      const key = folder + '\u0000' + name;
      if (!parsed.day && remember && at - (oldNames.get(key) ?? -Infinity) < OLD_MS) continue;
      let st;
      try { st = await io.lstat(path.join(folder, name)); } catch { continue; }
      if (!st.isFile()) continue;
      const day = parsed.day || dayOf(new Date(st.mtimeMs));
      if (day < first) { if (!parsed.day && remember && oldNames.size < MAX_OLD) oldNames.set(key, at); continue; } // 30일 지난 녹음은 다시 열지 않는다
      if (day > today) continue;
      const id = sha256([name, st.size, Math.round(st.mtimeMs)].join('|')).slice(0, 24);
      // 손님 표시는 적는 때의 장부 소금으로 만든다(첫 회차에 장부가 아직 없으면 소금이 적기 전에 바뀐다). 번호는 이 회차의 메모리에만 둔다
      fresh.push({id, name, day, number: parsed.number, at: st.mtimeMs});
    }
    return {seen, skipped, fresh: fresh.sort((a, b) => b.at - a.at)};
  }
  async function pump(held, alive) {
    const today = dayOf(now()), put = s => { if (alive()) setStatus(held.id, s); };
    let doc = await readDoc(held);
    if (!isOnFor(held, doc)) return 0; // 끈 사이에 시작한 회차는 장부를 새로 만들지 않는다
    const save = () => writeOf(held.id, JSON.stringify(doc), alive);
    // 30일 지난 줄은 휴대폰이 연결돼 있든 없든, 휴대폰 녹음을 다른 계정이 쥐고 있어도 먼저 지운다. 옛 판 장부는 여기서 덮어 받아쓴 글을 없앤다
    prune(doc, today);
    // 휴대폰 폴더를 열기 전에 장부를 먼저 써 본다. 쓸 수 없는 저장소(덮기도 지우기도 막힘)면 폴더 이름조차 읽지 않고 저장소 문제로 끝낸다.
    // 끄기가 장부를 덮지도 지우지도 못한 채 앱을 다시 연 경우도 여기서 멈춘다(3회차 GPT GA2 · GA5, 카본 A3, 설계 검토 1219)
    if (!alive()) return 0;
    await save();
    if (!(await claim(held, alive))) { put({state: 'other-account', seen: 0, skipped: 0, pending: 0}); return 0; }
    const found = await findCallFolder(io, home, alive);
    if (!alive()) return 0;
    if (found.state !== 'ready') { put({state: found.state, seen: 0, skipped: 0, pending: 0}); return 0; }
    const list = await listCalls(found.folder, today, alive);
    if (!alive()) return 0;
    if (!list) { put({state: 'no-folder', seen: 0, skipped: 0, pending: 0}); return 0; }
    const todo = list.fresh.filter(f => { const c = doc.calls[f.id]; return !c || (c.state === 'failed' && c.tries < MAX_TRIES); });
    const ready = await stt.ready();
    if (!alive()) return 0;
    put({state: ready ? 'ready' : 'no-stt', seen: list.seen, skipped: list.skipped, pending: todo.length});
    if (!ready) return 0;
    let ran = 0, heard = 0;
    for (const f of todo) {
      if (ran >= PER_RUN || (doc.days[today] || 0) >= PER_DAY || !alive()) break;
      ran++;
      const file = path.join(found.folder, f.name);
      let got;
      try { got = await stt.transcribe(file, {alive}); } catch (e) {
        if (e.code === 'STT_CANCELLED') return heard;
        if (e.code === 'STT_SETUP') { put({...status.get(held.id), state: 'no-stt'}); break; } // 설치 문제는 녹음 탓으로 적지 않는다
        if (e.code === 'STT_OPEN' && !(await io.lstat(file).catch(() => null))) { put({...status.get(held.id), state: 'no-link'}); break; } // 휴대폰이 잠깐 끊김
        got = {state: 'failed'};
      }
      if (!alive()) return heard; // 받아쓰는 사이 계정이 바뀌었거나 꺼졌으면 끝난 결과를 어디에도 적지 않는다
      doc = prune(await readDoc(held), today); // 다른 회차가 그사이 적었을 수 있다
      if (!isOnFor(held, doc)) return heard;
      const prev = doc.calls[f.id];
      const row = {day: f.day, who: whoOf(f.number, doc.salt), state: got.state, tries: (prev?.tries || 0) + (got.state === 'failed' ? 1 : 0)};
      if (got.state === 'done') { row.topics = topicList(got.topics); if (got.refused === true) row.refused = true; }
      doc.calls[f.id] = row;
      if (got.state !== 'failed') doc.days[today] = (doc.days[today] || 0) + 1;
      prune(doc, today);
      await save();
      if (got.state === 'done' || got.state === 'empty') heard++;
      const s = status.get(held.id);
      if (s) s.pending = Math.max(0, s.pending - 1);
    }
    return heard;
  }
  const aliveFor = (held, mine) => () => mine === turn && login.same(held) && enabled();
  /* 뒤 회차를 시작한다. 앞 회차가 다른 계정 것이거나 휴대폰 폴더 읽기에 걸려 STUCK_MS를 넘겼으면 그 회차를 물리고 새로 시작한다 */
  function kick(held) {
    const last = status.get(held.id)?.at || 0;
    if (running) {
      const same = running.held.id === held.id && running.held.generation === held.generation;
      if (same && Date.now() - running.startedAt < stuckMs) return;
      // 폴더 읽기에 걸려 물린 같은 계정의 회차는 끝나지 않을 수 있어 기다리는 모음에서 뺀다(다른 계정의 회차는 곧 끝나니 남긴다)
      if (same) inflight.delete(running.promise);
      turn++;
      running = null;
    }
    if (Date.now() - last < gapMs) return;
    const was = status.get(held.id);
    status.set(held.id, {...(was || {state: 'checking', seen: 0, skipped: 0, pending: 0, since: Date.now()}), at: Date.now()});
    const mine = ++turn, alive = aliveFor(held, mine);
    const job = {held, startedAt: Date.now(), promise: null};
    // 장부나 주인 파일을 읽지 못하면(상한 주인 파일 포함) 「점검 중」이나 지난 결과에 머물지 않고 저장소 문제로 적는다
    job.promise = pump(held, alive).then(n => { if (n > 0 && alive()) heardRun.set(held.id, {at: Date.now(), n}); },
      () => { if (alive()) setStatus(held.id, {state: 'storage', seen: 0, skipped: 0, pending: 0}); }).finally(() => {
      inflight.delete(job.promise);
      if (running === job) running = null;
      const s = status.get(held.id);
      if (s && mine === turn) { s.at = Date.now(); changed(); }
    });
    inflight.add(job.promise);
    running = job;
  }
  /* 꺼 두면 돌던 회차를 물리고, 지금 계정의 장부를 지우고, 이 계정이 휴대폰 녹음을 쥐고 있었으면 그것도 놓는다(받아쓴 글을 기한 없이 두지 않는다).
     하나라도 못 지웠으면 false를 돌려 사업 점검이 저장소 문제로 알리게 하고, 다음 점검에서 다시 지운다 */
  async function purge(held, {strict = false} = {}) {
    if (running) { turn++; running = null; }
    if (purged.has(held.id)) return true;
    status.delete(held.id);
    heardRun.delete(held.id);
    try { await rmOf(held.id); await releaseOwner(held.id, {brokenOk: !strict}); } catch { return false; }
    purged.add(held.id);
    wantOff.delete(held.id);
    return true;
  }
  /* 이 계정이 쥔 주인 파일을 놓는다. 못 읽거나 못 지웠으면 던진다(끄기는 저장소 문제로, 회원 자료 지우기는 실패로 알린다).
     상한 주인 파일은 누구 것인지 모르니 지우지 않고 그대로 둔다. 지우면 다른 계정이 새 주인이 되어 그 휴대폰 녹음을 읽을 수 있다.
     끄기(brokenOk)는 그렇다고 실패로 두면 켜지 않은 계정까지 모두 저장소 문제에 묶이니(카본 A3), 이 계정의 장부만 지우고 끝낸다.
     회원 자료 지우기는 그 계정 것인지 모르는 파일이 남으니 실패로 남긴다.
     상한 주인 파일은 사람이 지워야 풀리고, 그동안은 어느 계정이 켜도 저장소 문제로 알린다(한계 잣대) */
  async function releaseOwner(memberId, {brokenOk = false} = {}) {
    let owner;
    try { owner = await readOf(OWNER_ID, 4096); } catch (e) { if (brokenOk && e?.code === 'BROKEN') return; throw e; }
    if (owner?.owner === sha256('solio-phone-owner:' + memberId)) await rmOf(OWNER_ID);
  }

  /* 사업 점검이 부른다. 이 PC의 장부만 읽고 바로 돌아온다. 이 판에서 쓸 수 없거나 그 계정이 켜지 않았으면 남은 장부를 지운다 */
  /* 부른 때의 계정을 잡아 두고 차례가 오면 그 계정 그대로인지 본다. 기다리는 사이에 계정이 바뀌면 바뀐 계정의 줄을 앞 계정의 점검에 넘기지 않는다 */
  const snapshot = () => { const held = login.login(); return serial(() => snapshotNow(held)); };
  async function snapshotNow(held) {
    const off = {ok: true, state: 'off', on: false, rows: [], seen: 0, read: 0, skipped: 0, pending: 0};
    if (!held || !login.same(held)) return off;
    const offNow = async () => ((await purge(held)) ? off : {...off, ok: false, state: 'storage'});
    if (!enabled()) return offNow();
    let doc;
    try { doc = await readDoc(held); } catch { return {...off, ok: false, state: 'storage'}; }
    if (!login.same(held)) return off;
    /* 상해서 읽지 못한 장부는 켠 것으로 보고 저장소 문제로 알린다. 끈 것으로 보고 지우면 이 계정이 쥔 휴대폰 녹음을 놓아,
       사람이 끄지 않았는데 이 PC의 다른 계정이 켤 수 있게 된다(GA2). 사람이 끄면 지우고, 다시 켜면 새 장부로 덮는다 */
    if (BROKEN.has(doc) && !wantOff.has(held.id)) {
      setStatus(held.id, {state: 'storage', seen: 0, skipped: 0, pending: 0});
      return {...off, ok: false, state: 'storage', on: true, since: status.get(held.id).since};
    }
    if (!isOnFor(held, doc)) return offNow();
    purged.delete(held.id);
    const today = dayOf(now()), rows = rowsOf(doc, today);
    kick(held);
    const s = status.get(held.id) || {state: 'checking', seen: 0, skipped: 0, pending: 0};
    const mine = s.state !== 'other-account';
    return {ok: true, state: s.state, on: true, rows: mine ? rows : [], seen: s.seen, read: mine ? heardOf(doc, today) : 0, skipped: s.skipped, pending: s.pending,
      ...(Number.isFinite(s.since) ? {since: s.since} : {})};
  }
  /* 계정 열쇠: 화면이 읽은 판의 계정. 켜고 끄기 부탁에 함께 와야 한다(계정이 바뀐 뒤 늦게 닿은 부탁을 거절한다) */
  const keyOf = held => sha256('solio-calls-view:' + held.id + ':' + held.generation).slice(0, 16);
  /* 내 가게의 「전화 문의」 구역과 오늘 목록이 부른다. 줄(주제)은 넘기지 않고 상태와 수만 넘긴다 */
  async function view() {
    if (!enabled()) { await snapshot().catch(() => null); return {ok: false, code: 'NOT_AVAILABLE'}; }
    const held = login.login();
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    const s = await snapshot();
    if (!login.same(held)) return {ok: false, code: 'AUTH_CHANGED'};
    // 켜 둔 채 장부가 상했으면 켜진 구역에 저장소 문제를 보이고 끄기를 남긴다. 그 밖의 저장소 문제는 구역에 한 줄만
    if (s.ok !== true && s.on !== true) return {ok: false, code: 'STORAGE'};
    const lastRun = s.on && s.ok === true ? heardRun.get(held.id) || null : null;
    return {ok: true, on: s.on === true, state: s.state, seen: s.seen, read: s.read, skipped: s.skipped, pending: s.pending, key: keyOf(held), consent: CALLS_CONSENT,
      ...(Number.isFinite(s.since) ? {since: s.since} : {}), ...(lastRun ? {last: {...lastRun}} : {})};
  }
  /* 켜고 끄기. input: {type:'on', consent, key} | {type:'off', key}. 하나씩 한다(serial) */
  /* 부른 때의 계정과 회차(turn)를 잡는다. 차례를 기다리는 사이에 회원 자료 지우기(forget)가 돌거나 계정이 바뀌면 쓰지 않는다 */
  const act = input => { const held = login.login(), t0 = turn; return serial(() => actNow(input, held, t0)); };
  async function actNow(input, held, t0) {
    if (!enabled()) return {ok: false, code: 'NOT_AVAILABLE'};
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    if (!login.same(held) || !input || typeof input !== 'object' || input.key !== keyOf(held)) return {ok: false, code: 'AUTH_CHANGED'};
    if (input.type === 'off') {
      wantOff.add(held.id); // 지우지 못해도 이 앱이 도는 동안은 꺼진 것으로 본다(GA3)
      purged.delete(held.id); // 앞서 지운 기록이 있어도 지금 장부를 다시 지운다(GA4)
      turn++; running = null; // 돌던 회차가 켠 칸이 든 장부를 다시 쓰지 못하게 먼저 물린다
      // 지우기가 막혀도 앱을 다시 열었을 때 꺼진 것으로 읽히도록, 켠 칸을 뺀 장부로 먼저 덮는다(2회차 GA6). 덮지 못해도 지우기는 해 본다
      try { const doc = await readDoc(held); if (isOn(doc)) { delete doc.on; await writeOf(held.id, JSON.stringify(doc), () => login.same(held)); } } catch { /* 아래 지우기로 */ }
      // 사람이 누른 끄기는 이 계정이 쥔 주인 파일까지 놓아야 성공이다. 상한 주인 파일은 놓지 못하니 저장소 문제로 알린다(2회차 GA2)
      const ok = await purge(held, {strict: true});
      changed();
      return ok ? {ok: true} : {ok: false, code: 'STORAGE'};
    }
    if (input.type !== 'on') return {ok: false, code: 'BAD_INPUT'};
    if (input.consent !== CALLS_CONSENT) return {ok: false, code: 'CONSENT'};
    // 켜는 사이에(차례를 기다리는 동안 포함) 회원 자료 지우기(forget)가 돌면 turn이 바뀌어 장부를 쓰지 않는다(카본 A1). 끄기와 점검은 serial로 이 일 뒤에 온다
    const alive = () => turn === t0 && login.same(held) && enabled();
    try {
      const doc = await readDoc(held);
      doc.on = {consent: CALLS_CONSENT};
      await writeOf(held.id, JSON.stringify(doc), alive);
    } catch (e) { return {ok: false, code: e?.code === 'AUTH_CHANGED' || !login.same(held) ? 'AUTH_CHANGED' : 'STORAGE'}; }
    // 쓰기 뒤에도 같은 회차인지 본다. 회원 자료 지우기가 끼었으면 회차를 열지 않는다(카본 2회차 A2)
    if (!alive()) return {ok: false, code: 'AUTH_CHANGED'};
    purged.delete(held.id);
    wantOff.delete(held.id);
    status.delete(held.id); // 앞서 꺼 둔 때의 시각으로 첫 회차가 1분 밀리지 않게 한다
    kick(held);
    changed();
    return {ok: true};
  }
  /* 회원 자료 지우기(main.cjs handWiredWipes)가 부른다. 돌던 회차를 물리고 들고 있던 상태를 잊는다.
     장부 파일은 지우기 차례가 지우고, 이 PC의 휴대폰 녹음을 그 계정이 쥐고 있었으면 주인 파일도 여기서 놓는다(남으면 다른 계정이 「다른 계정」에 머문다) */
  async function forget(memberId) {
    turn++; running = null; status.clear(); purged.clear(); heardRun.clear(); wantOff.clear();
    if (typeof memberId !== 'string' || !memberId) return;
    await releaseOwner(memberId); // 못 했으면 던져서 지우기 결과에 실패로 남긴다
  }
  /* 시험과 개발 도구용: 뒤에서 도는 회차를 모두 기다린다(끄기나 계정 바뀜으로 물린 회차가 실제로 끝날 때까지) */
  const settle = () => Promise.allSettled([...inflight]).then(() => {});
  return {snapshot, view, act, settle, forget};
}

module.exports = {createPhoneCalls, createTranscriber, parseCallName, askedTopics, findCallFolder, checkedDoc, prune, rowsOf, whoOf, KEEP_DAYS, PER_RUN, PER_DAY, TRIM_AT, VERSION, CALLS_CONSENT};
