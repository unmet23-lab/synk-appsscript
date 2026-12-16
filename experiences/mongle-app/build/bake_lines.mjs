// 미리 서울 — 사람들의 말 소리와 낱말 소리 굽기 (2026-12-15, 낱말 소리는 12-16)
//
// Day 8부터 점원, 손님, 나의 말은 「목소리:말」 열쇠로 부른다(lib/voice-key.mjs). 그 소리(문장 소리)를 Typecast로 굽고 assets/voice/s/list.json을 다시 쓴다.
// 무엇을 굽는지는 자료에서 모은다. street-days.mjs의 하루들을 걸음마다 훑어
//   ① 자료가 적어 둔 말(street-days.mjs의 linesIn)과 ② 지금 걸음(street-steps.mjs)이 실제로 부르는 말(아래 heard)을 합친다.
// 같은 걸음이 낱말 소리 폴더(assets/voice/<글자 번호>.mp3)에서 부르는 낱말(아래 wordsCalled)도 모아 빠진 것을 함께 굽는다.
// 있는 파일은 건너뛰므로 몇 번을 돌려도 빠진 것만 굽는다.
//
//   node <이 파일> --list      굽지 않고 센다: 목소리마다, 그리고 낱말 소리 몫을 따로 몇 개, 몇 글자, 쓰지 않는 파일
//   node <이 파일> --dry       할 일을 줄마다 보이고 끝낸다(키를 읽지 않는다)
//   node <이 파일>             빠진 것만 굽는다. 살 문장 소리가 300개, 살 낱말 소리가 50개를 넘으면 사지 않고 멈춘다
//   node <이 파일> --최대 N    이번에는 앞에서부터 N개까지만 산다(나머지는 다음 실행이 잇는다)
//   node <이 파일> --재기 [N]  목소리마다, 그리고 이 도구가 구운 낱말 소리에서 N개(기본 3)를 골라 길이, 크기(LUFS), 봉우리를 잰다
//   node <이 파일> --검사      굽기가 끊긴 뒤에 쓴다. 맡은 mp3를 모두 끝까지 풀어 보고 망가진 것과 남은 조각(.part)을 지운다(다음 실행이 다시 채운다)
//   [--날 8 | 8-14]  그날 걸음에서 나는 소리만 굽는다(list.json은 늘 모든 날로 쓴다)
//
// 굽는 설정은 첫 주 낱말 소리, 한글 단계 목소리(tools/한글단계_목소리.cjs, tools/한글단계_여러목소리.cjs)와 같다: ssfm-v30, normal 1.0, 빠르기 0.9, seed 1003, -17 LUFS, 앞뒤 무음을 걷고 64k mp3.
// 다만 Typecast에 -17로 바로 사면 봉우리를 잘라 보내 지지직거리므로(docs/현장노트/영상_ffmpeg_자막.md 10-28) -26으로 사서 여기서 9 dB 키우고 리미터로 봉우리만 누른다.
// 문장 소리 가운데 낱말 하나짜리는 끝에 마침표를 붙여 읽힌다(같은 노트: 낱말 하나는 문맥이 없어 흐리게 읽는다). 파일 번호는 화면의 말 그대로 짓는다.
// 낱말 소리는 첫 주 낱말 소리처럼 낱말 그대로(마침표 없이) 하나 목소리로 읽힌다. 한글 단계가 같은 목소리와 설정으로 굽고 귀로 확인한 낱말 소리가 있으면 사지 않고 옮긴다(첫 주 낱말 소리의 출처).
// 나의 말 가운데 낱말 소리가 이미 있는 낱말은 그 파일을 옮겨 쓴다. 같은 낱말이 같은 소리로 들리고 값도 들지 않는다.
// 원본 wav는 저장소 밖 Documents/synk-vendor/miri-seoul-voice/(문장 소리는 lines/<목소리>/, 낱말 소리는 words/)에 둔다. 원본이 있으면 다시 사지 않고 mp3만 새로 만든다.
// 키는 ~/SYNK_보안/타입캐스트.txt에서 메모리로만 읽고 화면, 파일, 기록에 남기지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const run = promisify(execFile);
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VOICE_DIR = path.join(APP, 'assets', 'voice'), OUT = path.join(VOICE_DIR, 's'), LIST = path.join(OUT, 'list.json');
const VENDOR = path.join(os.homedir(), 'Documents', 'synk-vendor', 'miri-seoul-voice'), RAW = path.join(VENDOR, 'lines'), RAW_WORDS = path.join(VENDOR, 'words');
const KEY_FILE = path.join(os.homedir(), 'SYNK_보안', '타입캐스트.txt');
const API = 'https://api.typecast.ai';
const from = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { STREET_DAYS, linesIn, ordersFrom, joinTiles, totalOf, totalsOf, saysOf, wordsMet, sayPrice, priceLine, meanOf, sino, cardSay } = await from('street-days.mjs');
const { readOrder } = await from('lib/order.mjs');
const { stepsOf, wordsUpTo, WORDS, SOUND } = await from('week-days.mjs');
const { strokesOf, typedAt, isSyllable } = await from('lib/compose.mjs');
const { KEYS } = await from('keys.mjs');
const { VOICES, clean, hashOf } = await from('lib/voice-key.mjs');
const { fileOf } = await from('sound.mjs');

// Typecast 목소리. 하나는 한글 단계 글자 소리와 이 앱 낱말 소리의 목소리, 셋은 한글 단계 여러 목소리(10-10 유호님이 고름)다
const TALKER = { hana: 'tc_61659cc118732016a95fe7c6', jinhee: 'tc_6731b2b2478a48710ecc9158', jaeyoung: 'tc_65571d3fb22102b993a24350', beomsu: 'tc_5c3c52cb5827e00008dd7f3b' };
const S = { model: 'ssfm-v30', emotion: 'normal', intensity: 1.0, tempo: 0.9, seed: 1003, lufs: -17, requestLufs: -26, limit: 0.89 };
const AF = [`volume=${S.lufs - S.requestLufs}dB`, `alimiter=limit=${S.limit}:attack=5:release=50:level=false:latency=1`,
  'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03', 'areverse', 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.06', 'areverse', 'apad=pad_dur=0.08'].join(',');
for (const v of Object.keys(VOICES)) if (!TALKER[v]) throw Error(`lib/voice-key.mjs의 목소리 ${v}에 맞는 Typecast 목소리가 없습니다`);

const argv = process.argv.slice(2), has = (k) => argv.includes(`--${k}`), val = (k) => (has(k) ? argv[argv.indexOf(`--${k}`) + 1] : null);
const DAYS = Object.keys(STREET_DAYS).map(Number).sort((a, b) => a - b);
const ONLY = (() => { const x = val('날'); if (!x) return null; const [a, b = a] = x.split('-').map(Number); return new Set(DAYS.filter((d) => d >= a && d <= b)); })();
const CAP = val('최대') == null ? null : Number(val('최대')), STOP_OVER = 300, WORD_STOP_OVER = 50;
const single = (text) => /^[가-힣]+$/.test(text);
const spokenOf = (text) => (single(text) ? `${text}.` : text); // 문장 소리의 낱말 하나는 마침표를 붙여 읽힌다
const chars = (text) => [...text].length;
const num = (n) => n.toLocaleString('en-US');

/* ── 문장 소리 열쇠 모으기 ── */
// 지금 걸음(street-steps.mjs)이 부르는 말: sayMine(말)은 나의 말(hana), sayAs(누구, 말)은 그 사람의 말이다(누구가 없으면 나의 말).
// 누르는 조각, 새 낱말, 표지, 메뉴 줄, 숫자는 sayWord가 글 그대로(끝의 쉼표만 빼고) 나의 말로 읽는다. 말을 지으면 지은 말을 읽고 점원이 「네!」나 「네?」로 받는다.
// 지은 주문은 묶음 하나짜리 주문만 모은다. 두 가지 넘게 잇는 주문은 통째로 굽지 않는다. 걸음(sayOrder)이 묶음마다 끊은 토막(lib/order.mjs groupsOf)과 「그리고」를 차례로 읽고,
// 그 토막은 자료(street-days.mjs linesIn의 free)가 모은다. 내 상(table)은 지은 주문이 없을 때 자료의 주문을 통째로 읽는다.
// 걸음이 소리를 부르는 자리가 바뀌면 여기도 함께 고친다(빠진 것은 걷기 도구의 404로 드러난다)
// 손님의 이름(조각 '@')이 든 말은 소리가 없다(걸음이 부르지 않는다). 이름이 든 말을 틀리게 지으면 놓은 조각을 하나씩 읽는다
function heard([kind, d], day) {
  const out = [], mine = (t) => { if (!String(t).includes('@')) out.push(['hana', t]); }, by = (who, t) => out.push([who || 'hana', t]), word = (t) => mine(String(t).replace(/,$/, ''));
  if (kind === 'say') by(d.who, d.text);
  if (kind === 'sign') word(d.word);
  if (kind === 'meet') d.words.forEach(([w]) => word(w));
  if (kind === 'count') [...(d.first ?? []), ...d.then].forEach(word);
  if (kind === 'digits') [...d.keys, ...(d.old ?? [])].forEach((k) => word(sino(k)));
  if (kind === 'menu') d.rows.forEach(([w]) => word(w));
  // 말이 오가는 차례는 걸음과 같은 차례로 읽는다. who가 오면 다음 손님이 말하고, total은 앞에서 시킨 것의 값을 점원이 말한다
  if (kind === 'talk') {
    let who = d.who, last = null;
    for (const t of d.turns) {
      if (t.s) by(who, t.s);
      else if (t.put || t.clear || t.tell) continue;
      else if (t.total) { if (last) totalsOf(last).forEach((n) => n && by(who, priceLine(n))); }
      else if (t.tap) mine(t.word ?? '이거');
      else if (t.yn) { by(who, '이거요?'); by(who, '네!'); word('네'); word('아니요'); }
      else if (t.order || t.free) {
        t.tiles.forEach(word); last = t.tiles; by(who, '네?'); by(who, '네!');
        if (typeof t.order === 'string') mine(t.order);
        if (t.free) ordersFrom(t.tiles).forEach((x) => mine(joinTiles(x)));
      } else if (t.build) { t.tiles.forEach(word); [t.build, ...(t.also ?? [])].forEach(mine); if (who) by(who, '네?'); }
      else if (t.pick) { t.pick.forEach(mine); if (who) by(who, '네?'); }
      else if (t.who) who = t.who;
    }
  }
  if (kind === 'serve') d.rounds.forEach(([who, t]) => by(who, t));
  if (kind === 'cards') d.cards.forEach((n) => mine(sayPrice(n)));
  if (kind === 'asks') { mine('이거 얼마예요?'); ['이거', '얼마예요?', '네', '주세요'].forEach(word); by(d.who, '네?'); d.prices.forEach((n) => by(d.who, priceLine(n))); }
  // 말의 뼈대: 바꿀 자리마다 고른 낱말이 남아 겹친다(자리가 둘이면 두 자리의 모든 짝)
  if (kind === 'frame') {
    d.chunks.forEach(word);
    // 바꿔 끼울 낱말도 하나씩 누르면 읽는다(street-steps.mjs의 frame이 sayWord로 부른다)
    [d.swap].flat().filter(Boolean).forEach((s) => s.words.forEach(word));
    const slots = [d.swap].flat().filter(Boolean).map((s) => ({ at: s.at ?? 0, words: [d.chunks[s.at ?? 0], ...s.words] }));
    let all = [[...d.chunks]];
    for (const { at, words } of slots) all = all.flatMap((x) => words.map((w) => x.map((c, i) => (i === at ? w : c))));
    all.forEach((x) => mine(joinTiles(x)));
  }
  if (kind === 'listen') d.talk.forEach(({ w, t }) => by(w, t));
  // 문자 답: free면 말이 되는 주문은 무엇이든 보낸다
  // 답이 여럿이면(Day 20) 하나씩 짓는다
  if (kind === 'chat' && d.reply) for (const r of [d.reply].flat()) { r.tiles.forEach(word); [r.build, ...(r.also ?? [])].forEach(mine); if (r.free) ordersFrom(r.tiles).forEach((x) => mine(joinTiles(x))); }
  if (kind === 'ending') [...d.rule.show, ...d.items].forEach(([w, e]) => mine(w + e + (d.after ?? '')));
  // 이름표, 꼬리표, 번호판: 누르면 그 칸을 읽고(번호는 「십이 번」), 듣는 차례에는 그 사람의 말
  if (kind === 'tags') { d.cards.forEach((c) => word(cardSay(c))); (d.rounds ?? []).forEach((r) => by(r.who, r.say)); }
  // 확인 문항: 듣기 문항의 대화. 보기는 소리를 내지 않는다
  if (kind === 'quiz') d.items.forEach((it) => (it.talk ?? []).forEach(({ w, t }) => by(w, t)));
  if (kind === 'call') d.rounds.forEach((r) => r.calls.forEach((c) => by(d.who, c.say)));
  if (kind === 'voice') d.talk.forEach(({ me, t }) => by(me ? 'hana' : d.who, t));
  // 아침 길과 밤 정리는 뜻 고르기마다 그 말을 나의 말로 들려준다. 아침 길은 어제까지의 말과 첫 주 낱말에서 고른다
  if (kind === 'recall') for (const L of ['mn', 'en']) [...saysOf(day - 1), ...wordsMet(day - 1), ...wordsUpTo(Math.min(7, day - 1), L).filter((w) => meanOf(w, L) ?? WORDS[w]?.[L]?.[1])].forEach(mine);
  if (kind === 'night') d.list.forEach(mine);
  if (kind === 'finish') d.says.forEach(mine);
  if (kind === 'table' && d.or) mine(d.or);
  return out;
}
// 모든 날의 열쇠: 「목소리:말」 → { voice, text, hash, days }
function collect() {
  const keys = new Map(), odd = new Set(), seen = new Map();
  for (const day of DAYS) for (const L of ['mn', 'en']) for (const step of stepsOf(day, L)) for (const [voice, raw] of [...linesIn(step), ...heard(step, day)]) {
    const text = clean(raw);
    if (!text) continue;
    if (!Object.hasOwn(VOICES, voice)) { odd.add(`${voice}:${text}`); continue; }
    const k = `${voice}:${text}`;
    if (!keys.has(k)) {
      const hash = hashOf(text), other = seen.get(`${voice}/${hash}`);
      if (other && other !== text) throw Error(`번호가 겹칩니다: ${voice} 「${other}」 「${text}」 → ${hash}`);
      seen.set(`${voice}/${hash}`, text);
      keys.set(k, { voice, text, hash, days: new Set() });
    }
    keys.get(k).days.add(day);
  }
  return { keys: [...keys.values()], odd: [...odd] };
}

/* ── 낱말 소리 열쇠 모으기 ── */
// sound.mjs는 한글만 든 열쇠를 낱말 소리 assets/voice/<글자마다 유니코드 번호(36진)>.mp3로 찾는다. Day 8부터 이 폴더를 부르는 자리는 셋이다.
//   받아쓰기(week.mjs write): 듣기와 다 친 뒤에 그 낱말을 빈칸마다 나눠 읽고(speak), 치는 동안 글자가 하나 설 때마다 그 글자를 낸다. 마지막 글쇠는 글자 대신 낱말 전체를 낸다.
//   글쇠: 치는 동안 아직 글자가 아니거나 틀린 글쇠를 누르면 그 글쇠 소리(week-days.mjs SOUND)를 낸다.
//   대체: 지은 주문의 문장 소리가 없으면(틀리게 지은 주문) sayMine이 빈칸마다 나눠 낱말 소리로 읽는다. 주문을 짓는 조각과 문자 답의 조각을 빈칸마다 나눈 낱말을 모은다.
//     말 짓기(talk의 build)는 틀리게 지은 말을 통째로 부르지 않고 놓은 조각을 하나씩 문장 소리로 읽으므로(street-steps.mjs readTiles) 여기서 모으지 않는다.
//   간판: 하루를 마치고 집에 돌아오면 그날 간판이 켜지며 간판 낱말을 낱말 소리로 읽고(week.mjs speak), 한 주를 돌아보는 한 장도 간판을 누르면 그렇게 읽는다.
// 누르는 조각, 표지, 메뉴, 숫자처럼 sayWord로 읽는 것은 문장 소리(하나)로 구워 두었으므로 낱말 소리를 부르지 않는다.
// 두 가지 넘게 잇는 주문은 걸음이 묶음마다 끊은 토막(lib/order.mjs groupsOf)의 문장 소리로 읽는다(낱말 소리로 모으지 않는다).
const bare = (t) => String(t).split(' ').map((w) => [...w].filter(isSyllable).join('')).filter(Boolean);
function wordsCalled([kind, d]) {
  const out = [], put = (group, w) => { if (w) out.push([group, w]); };
  if (kind === 'write' || kind === 'reply') {
    for (const W of [d.words ?? d.word].flat().filter((x) => typeof x === 'string')) {
      bare(W).forEach((w) => put('받아쓰기', w));
      const keys = strokesOf(W);
      for (let done = 1; done < keys.length; done += 1) {
        const j = keys[done - 1];
        if (j === '⇧') continue;
        const now = typedAt(W, done).filter((x) => /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(x)).at(-1);
        if (/[가-힣]/.test(now)) put('받아쓰기', now); else put('글쇠', SOUND[j]);
      }
    }
    KEYS.forEach((j) => { if (j !== '⇧') put('글쇠', SOUND[j]); }); // 틀린 글쇠
  }
  const tiles = (list) => list.filter((x) => x !== '@').flatMap(bare).forEach((w) => put('대체', w));
  if (kind === 'talk') d.turns.forEach((t) => { if (t.order || t.free) tiles(t.tiles); });
  // 문자 답은 받는 말(build, also)과 말이 되는 주문(free, goal)만 보내고 그 문장 소리를 굽는다. 주문을 받는 답만 낱말로 나눠 읽을 일이 있다
  if (kind === 'chat' && d.reply) [d.reply].flat().forEach((r) => { if (r.free || r.goal) tiles(r.tiles); });
  if (kind === 'sign') bare(d.word).forEach((w) => put('간판', w));
  if (kind === 'asks') tiles(['이거', '얼마예요?', '네', '주세요']);
  return out;
}
// 모든 날의 낱말: 낱말 → { text, file, groups, days }. 한글이 아닌 열쇠(굽지 못하는 것)는 odd로 따로 낸다
function collectWords() {
  const words = new Map(), odd = new Map();
  for (const day of DAYS) for (const L of ['mn', 'en']) for (const step of stepsOf(day, L)) for (const [group, w] of wordsCalled(step)) {
    if (!single(w)) { odd.set(w, fileOf(w)); continue; }
    if (!words.has(w)) words.set(w, { voice: 'hana', text: w, file: fileOf(w), groups: new Set(), days: new Set() });
    words.get(w).groups.add(group); words.get(w).days.add(day);
  }
  return { words: [...words.values()], oddWords: [...odd] };
}

/* ── 파일 자리와 할 일 ── */
const mp3Of = (k) => path.join(OUT, k.voice, `${k.hash}.mp3`);
const wavOf = (k) => path.join(RAW, k.voice, `${k.hash}.wav`);
// 문장 소리가 옮겨 쓸 낱말 소리: 이미 있거나, 이번 실행이 먼저 채울 낱말 소리(wordReady)면 옮긴다. 그래서 낱말 소리를 먼저 굽는다
let wordReady = new Set();
const wordOf = (k) => { if (k.voice !== 'hana' || !single(k.text)) return null; const f = path.join(VOICE_DIR, fileOf(k.text)); return fs.existsSync(f) || wordReady.has(f) ? f : null; };
const request = (voice, text) => ({ seed: S.seed, model: S.model, voice_id: TALKER[voice], text, language: 'kor',
  output: { audio_format: 'wav', audio_tempo: S.tempo, target_lufs: S.requestLufs },
  prompt: { emotion_type: 'preset', emotion_preset: S.emotion, emotion_intensity: S.intensity } });
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const sameBytes = (a, b) => { try { const x = fs.readFileSync(a), y = fs.readFileSync(b); return x.length === y.length && x.equals(y); } catch { return false; } };
// 한글 단계(experiences/hangul-stage)가 하나 목소리, 같은 설정으로 굽고 유호님이 귀로 확인한 낱말 소리(voices.json의 clips, 10-10 approved).
// 첫 주 낱말 소리도 여기서 옮겨 왔다(같은 파일 149개). 여기 있는 낱말은 사지 않고 옮긴다. 저장소 안에서는 옆 폴더, 밖의 사본에서는 저장소 워크트리(지금 폴더)에서 찾는다
const STAGE = [path.join(APP, '..', 'hangul-stage', 'assets', 'voice'), path.join(process.cwd(), 'experiences', 'hangul-stage', 'assets', 'voice')].find((d) => fs.existsSync(path.join(d, 'voices.json')));
const STAGE_OK = (() => {
  const j = STAGE ? readJson(path.join(STAGE, 'voices.json'), {}) : {};
  const same = j.approved === true && j.voice?.id === TALKER.hana && ['model', 'emotion', 'intensity', 'tempo', 'seed'].every((x) => j.settings?.[x] === S[x]);
  return same ? new Set(Object.values(j.clips ?? {})) : new Set();
})();
const stageOf = (file) => (STAGE_OK.has(file) && fs.existsSync(path.join(STAGE, file)) ? path.join(STAGE, file) : null);
// 할 일 하나: mp3(앱 자리), wav(저장소 밖 원본), req(Typecast 요청), copy(옮겨 쓸 소리), name(알릴 이름)
const lineJob = (k) => ({ ...k, kind: 'line', mp3: mp3Of(k), wav: wavOf(k), req: request(k.voice, spokenOf(k.text)), copy: wordOf(k), name: `${VOICES[k.voice]} 「${k.text}」` });
const wordJob = (k) => ({ ...k, kind: 'word', mp3: path.join(VOICE_DIR, k.file), wav: path.join(RAW_WORDS, k.file.replace(/\.mp3$/, '.wav')), req: request('hana', k.text), copy: stageOf(k.file), name: `낱말 「${k.text}」` });
// 저장소 밖 원본이 지금 설정으로 산 그 말이면 다시 쓴다
const rawFits = (j) => fs.existsSync(j.wav) && JSON.stringify(readJson(j.wav.replace(/\.wav$/, '.json'), {}).request) === JSON.stringify(j.req);
// 할 일: have(있음) | word(낱말 소리를 옮김) | wav(원본으로 mp3만) | buy(산다)
const actOf = (j) => (fs.existsSync(j.mp3) ? 'have' : j.copy ? 'word' : rawFits(j) ? 'wav' : 'buy');

/* ── list.json ── */
// 폴더에 있는 파일마다 무슨 말인지 적는다. 지금 자료에 없는 말이어도 앞 목록이 알면 남긴다(--list가 쓰지 않는 파일로 알린다)
function writeList(keys) {
  const prev = readJson(LIST, {}), byHash = new Map(keys.map((k) => [`${k.voice}/${k.hash}`, k]));
  const lines = {}, fromWord = {}, unknown = [];
  for (const v of Object.keys(VOICES)) {
    const dir = path.join(OUT, v);
    if (!fs.existsSync(dir)) continue;
    const rows = [];
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mp3'))) {
      const h = f.slice(0, -4), k = byHash.get(`${v}/${h}`), text = k?.text ?? prev.lines?.[v]?.[h];
      if (text == null) { unknown.push(`${v}/${f}`); continue; }
      rows.push([h, text]);
      const w = k ? wordOf(k) : null;
      if (w && sameBytes(w, path.join(dir, f))) (fromWord[v] ??= {})[h] = path.basename(w);
    }
    rows.sort((a, b) => a[1].localeCompare(b[1], 'ko') || a[0].localeCompare(b[0]));
    if (rows.length) lines[v] = Object.fromEntries(rows);
  }
  const data = {
    note: '미리 서울 사람들의 말 소리. build/bake_lines.mjs가 다시 쓴다. 파일은 s/<목소리>/<번호>.mp3이고 번호는 lib/voice-key.mjs의 hashOf(말)이다. fromWord는 낱말 소리를 그대로 옮긴 것이다.',
    settings: { engine: 'typecast', model: S.model, emotion: S.emotion, intensity: S.intensity, tempo: S.tempo, seed: S.seed, lufs: S.lufs, requestLufs: S.requestLufs, mp3: '64k mono 44.1kHz' },
    voices: Object.fromEntries(Object.entries(VOICES).map(([v, name]) => [v, { name, typecast: TALKER[v] }])),
    lines, fromWord,
  };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(LIST, `${JSON.stringify(data, null, 1)}\n`);
  return { count: Object.values(lines).reduce((n, x) => n + Object.keys(x).length, 0), unknown };
}
// 지금 자료에 없는 말의 파일
const orphans = (keys) => {
  const want = new Set(keys.map((k) => `${k.voice}/${k.hash}`)), out = [];
  for (const v of Object.keys(VOICES)) { const dir = path.join(OUT, v); if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mp3'))) if (!want.has(`${v}/${f.slice(0, -4)}`)) out.push(`${v}/${f}`); }
  return out;
};

/* ── 소리 다듬기와 재기 ── */
async function toMp3(wav, mp3) {
  fs.mkdirSync(path.dirname(mp3), { recursive: true });
  await run('ffmpeg', ['-y', '-nostdin', '-loglevel', 'error', '-i', wav, '-af', AF, '-ac', '1', '-ar', '44100', '-b:a', '64k', '-f', 'mp3', `${mp3}.part`], { windowsHide: true });
  fs.renameSync(`${mp3}.part`, mp3);
}
const seconds = async (f) => Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { windowsHide: true })).stdout.trim());
// 꽉 찬 표본(16비트 ±32766 넘음)의 수. Typecast가 봉우리를 잘라 보낸 흔적이다
async function clipped(f) {
  const { stdout } = await run('ffmpeg', ['-nostdin', '-v', 'error', '-i', f, '-f', 's16le', '-ac', '1', '-'], { encoding: 'buffer', maxBuffer: 1 << 28, windowsHide: true });
  let n = 0;
  for (let i = 0; i + 1 < stdout.length; i += 2) if (Math.abs(stdout.readInt16LE(i)) >= 32766) n += 1;
  return n;
}
async function loudness(f) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-nostdin', '-i', f, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { windowsHide: true, maxBuffer: 1 << 24 });
  const tail = stderr.slice(stderr.lastIndexOf('Summary:'));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(tail)?.[1]), peak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(tail)?.[1]) };
}
// 길이가 말에 견줘 너무 짧거나 길면 알린다(소리가 비었거나, 엉뚱한 쉼이 들었을 때)
const oddLength = (sec, text) => sec < 0.2 || sec > 1.2 + chars(text) * 0.5;

/* ── Typecast ── */
function typecast() {
  let key = fs.readFileSync(KEY_FILE, 'utf8').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || '';
  if (key.length < 10) throw Error('Typecast 키 파일이 비어 있습니다');
  const hide = (s) => (key ? String(s).split(key).join('***') : String(s));
  async function api(route, method = 'GET', payload = null) {
    const waits = [2000, 5000, 10000, 20000];
    for (let attempt = 0; ; attempt += 1) {
      let res;
      try {
        res = await fetch(API + route, { method, headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' }, ...(payload ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(180000) });
      } catch (e) {
        // 굽기(POST)는 응답만 못 받고 값이 나갔을 수 있어 다시 묻지 않는다. 다음 실행이 빠진 것으로 다시 산다
        if (method !== 'GET' || attempt >= waits.length) throw Error(`Typecast 연결 실패: ${e.cause?.code || e.name}`);
        await new Promise((r) => setTimeout(r, waits[attempt])); continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < waits.length) {
        const after = Number(res.headers.get('retry-after'));
        await new Promise((r) => setTimeout(r, Number.isFinite(after) && after > 0 ? Math.min(60000, after * 1000) : waits[attempt])); continue;
      }
      if (!res.ok) { let detail = ''; try { detail = hide((await res.text()).replace(/\s+/g, ' ').slice(0, 200)); } catch { /* 본문 없음 */ } const e = Error(`Typecast HTTP ${res.status}${detail ? ` ${detail}` : ''}`); e.status = res.status; throw e; }
      return res.json();
    }
  }
  return {
    left: async () => { const c = (await api('/v1/users/me/subscription'))?.credits; if (!Number.isFinite(c?.plan_credits) || !Number.isFinite(c?.used_credits)) throw Error('남은 크레딧을 읽지 못했습니다'); return c.plan_credits - c.used_credits; },
    speak: async (req) => { const data = await api('/v1/text-to-speech/with-timestamps', 'POST', req); const bytes = Buffer.from(data?.audio || '', 'base64'); if (bytes.length < 1000 || bytes.toString('ascii', 0, 4) !== 'RIFF') throw Error('빈 음성이거나 wav가 아닙니다'); return bytes; },
    forget: () => { key = ''; },
  };
}

/* ── 할 일 ── */
async function bake(jobs) {
  const free = jobs.filter((j) => j.act === 'word' || j.act === 'wav'), buys = jobs.filter((j) => j.act === 'buy');
  for (const j of free) {
    if (j.act === 'word') { fs.mkdirSync(path.dirname(j.mp3), { recursive: true }); fs.copyFileSync(j.copy, `${j.mp3}.part`); fs.renameSync(`${j.mp3}.part`, j.mp3); } else await toMp3(j.wav, j.mp3);
  }
  const n = (kind, act) => free.filter((j) => j.kind === kind && j.act === act).length;
  if (free.length) console.log(`값 없이 채움: 문장 소리는 낱말 소리를 옮겨 ${n('line', 'word')}개, 낱말 소리는 한글 단계에서 옮겨 ${n('word', 'word')}개, 원본 wav로 ${n('line', 'wav') + n('word', 'wav')}개`);
  if (!buys.length) return { made: [], failed: [], warns: [] };
  const need = buys.reduce((n, j) => n + chars(j.req.text), 0), tc = typecast();
  const made = [], failed = [], warns = [];
  try {
    const before = await tc.left();
    console.log(`Typecast 남은 크레딧 ${num(before)}, 이번에 쓸 글자 ${num(need)}(${buys.length}개)`);
    if (before - need < 1000) throw Error(`월 제공 크레딧이 모자랍니다: 남은 ${num(before)}, 쓸 ${num(need)}`);
    const log = path.join(VENDOR, '구매기록.jsonl');
    let next = 0, stop = null;
    const worker = async () => {
      while (next < buys.length && !stop) {
        const j = buys[next++];
        try {
          const bytes = await tc.speak(j.req);
          fs.mkdirSync(path.dirname(j.wav), { recursive: true });
          fs.writeFileSync(`${j.wav}.part`, bytes); fs.renameSync(`${j.wav}.part`, j.wav);
          const [cut, sec0] = [await clipped(j.wav), await seconds(j.wav)];
          fs.writeFileSync(j.wav.replace(/\.wav$/, '.json'), `${JSON.stringify({ kind: j.kind, voice: j.voice, text: j.text, file: path.basename(j.mp3), request: j.req, made: new Date().toISOString(), seconds: sec0, clippedSource: cut }, null, 1)}\n`);
          fs.appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), kind: j.kind, voice: j.voice, ...(j.kind === 'line' ? { hash: j.hash } : { file: path.basename(j.mp3) }), chars: chars(j.req.text) })}\n`);
          await toMp3(j.wav, j.mp3);
          const sec = await seconds(j.mp3);
          if (cut >= 3) warns.push(`${j.name} 원본이 ${cut}표본 잘려 왔습니다`);
          if (oddLength(sec, j.text)) warns.push(`${j.name} 길이 ${sec.toFixed(2)}초`);
          made.push(j);
          if (made.length % 25 === 0) console.log(`… ${made.length}/${buys.length} ${j.name}`);
        } catch (e) {
          failed.push(`${j.name} ${e.message}`);
          if ([401, 402, 403].includes(e.status)) stop = e;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(2, buys.length) }, worker));
    if (stop) throw stop;
    const after = await tc.left().catch(() => null);
    const lineN = made.filter((j) => j.kind === 'line').length;
    console.log(`산 것 ${made.length}개(문장 소리 ${lineN}, 낱말 소리 ${made.length - lineN}), 보낸 글자 ${num(made.reduce((n, j) => n + chars(j.req.text), 0))}${after == null ? '' : `, 남은 크레딧 ${num(after)}(잔액은 늦게 반영된다)`}`);
  } finally { tc.forget(); }
  return { made, failed, warns };
}
// 목소리마다 짧은 것, 가운데, 긴 것을 골라 잰다(낱말 소리를 옮긴 것은 빼고). 낱말 소리는 이 도구가 구운 것(원본이 있는 것)에서 고른다
async function measure(lineJobs, wordJobs, per) {
  const groups = Object.keys(VOICES).map((v) => [VOICES[v], lineJobs.filter((j) => j.voice === v && fs.existsSync(j.mp3) && !(j.copy && sameBytes(j.copy, j.mp3)))]);
  groups.push(['낱말', wordJobs.filter((j) => fs.existsSync(j.mp3) && fs.existsSync(j.wav))]);
  for (const [label, list] of groups) {
    const have = [...list].sort((a, b) => chars(a.text) - chars(b.text));
    const pick = [...new Set(Array.from({ length: Math.min(per, have.length) }, (_, i) => have[Math.round((i * (have.length - 1)) / Math.max(1, per - 1))]))];
    for (const j of pick) {
      const sec = await seconds(j.mp3), { lufs, peak } = await loudness(j.mp3), cut = await clipped(j.mp3);
      console.log(`${label} 「${j.text}」 ${sec.toFixed(2)}초, ${Number.isFinite(lufs) ? lufs.toFixed(1) : '?'} LUFS, 봉우리 ${Number.isFinite(peak) ? peak.toFixed(1) : '?'} dBFS, 꽉 찬 표본 ${cut}${sec < 0.5 ? ' (짧아서 LUFS는 어림)' : ''}${oddLength(sec, j.text) ? ' ← 길이 확인' : ''}`);
    }
  }
}
// 끊긴 굽기가 남긴 조각. 파일은 .part로 쓰고 다 쓴 뒤에 이름을 바꾸므로, 반쯤 써진 것은 늘 .part로 남는다
function leftovers() {
  const dirs = [...Object.keys(VOICES).flatMap((v) => [path.join(OUT, v), path.join(RAW, v)]), VOICE_DIR, RAW_WORDS];
  return dirs.filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.part')).map((f) => path.join(d, f)));
}
// 맡은 mp3(문장 소리 전부와 모은 낱말의 낱말 소리)를 끝까지 풀어 본다. 오류가 나거나 너무 짧으면 지운다(원본 wav가 있으면 값 없이, 없으면 다시 사서 채운다)
async function check(wordJobs) {
  const gone = leftovers();
  gone.forEach((f) => fs.rmSync(f, { force: true }));
  const lineFiles = Object.keys(VOICES).flatMap((v) => { const dir = path.join(OUT, v); return fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.mp3')).map((x) => path.join(dir, x)) : []; });
  const wordFiles = wordJobs.map((j) => j.mp3).filter((f) => fs.existsSync(f));
  const files = [...lineFiles, ...wordFiles], bad = [];
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const f = files[next++];
      let why = null;
      try {
        const { stderr } = await run('ffmpeg', ['-nostdin', '-v', 'error', '-i', f, '-f', 'null', '-'], { windowsHide: true, maxBuffer: 1 << 24 });
        const sec = await seconds(f);
        if (stderr.trim()) why = `풀다가 오류: ${stderr.trim().split(/\r?\n/)[0].slice(0, 80)}`;
        else if (!(sec >= 0.15)) why = `길이 ${sec}초`;
      } catch (e) { why = `열리지 않음: ${String(e.message).split(/\r?\n/)[0].slice(0, 80)}`; }
      if (why) { bad.push(`${path.relative(VOICE_DIR, f).replace(/\\/g, '/')} ${why}`); fs.rmSync(f, { force: true }); }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(`검사: mp3 ${files.length}개(문장 소리 ${lineFiles.length}, 낱말 소리 ${wordFiles.length})를 풀어 보았고 망가진 것 ${bad.length}개, 끊긴 굽기의 조각(.part) ${gone.length}개를 지웠습니다`);
  bad.forEach((b) => console.log(`  지움: ${b}`));
}

const { keys, odd } = collect();
const { words, oddWords } = collectWords();
const wanted = (k) => !ONLY || [...k.days].some((d) => ONLY.has(d));
if (!has('list') && !has('dry') && !has('재기') && !has('검사')) { const gone = leftovers(); gone.forEach((f) => fs.rmSync(f, { force: true })); if (gone.length) console.log(`끊긴 굽기의 조각(.part) ${gone.length}개를 지웠습니다`); }
const wjobs = words.filter(wanted).map(wordJob).map((j) => ({ ...j, act: actOf(j) }));
wordReady = new Set(wjobs.map((j) => j.mp3)); // 같은 실행이 채울 낱말 소리는 문장 소리가 사지 않고 옮긴다(살 것 셈도 같다)
const jobs = keys.filter(wanted).map(lineJob).map((j) => ({ ...j, act: actOf(j) }));
const buying = (xs) => xs.filter((j) => j.act === 'buy');
const row = (xs, copied = '낱말 소리로') => { const c = (a) => xs.filter((j) => j.act === a); return `열쇠 ${xs.length}개, 있음 ${c('have').length}, ${copied} ${c('word').length}, 원본으로 ${c('wav').length}, 살 것 ${c('buy').length}개(${num(c('buy').reduce((n, j) => n + chars(j.req.text), 0))}자)`; };
const tally = () => {
  for (const v of Object.keys(VOICES)) console.log(`  ${VOICES[v]}: ${row(jobs.filter((j) => j.voice === v))}`);
  console.log(`  문장 소리 합계: ${row(jobs)}`);
  console.log(`  낱말 소리(하나): ${row(wjobs, '한글 단계에서')}`);
  for (const [g, note] of [['받아쓰기', '받아쓰기 낱말과 치는 동안 서는 글자'], ['글쇠', '글쇠 소리'], ['대체', '틀리게 지은 주문을 낱말로 나눠 읽을 때'], ['간판', '집에 돌아와 켜지는 간판']]) console.log(`    ${g}: ${row(wjobs.filter((j) => j.groups.has(g)), '한글 단계에서')} ← ${note}`);
  if (!STAGE_OK.size) console.log('  (한글 단계 낱말 소리를 찾지 못해 옮겨 쓰지 않습니다. 저장소 워크트리에서 돌리세요)');
};

if (has('검사')) {
  await check(wjobs);
} else if (has('재기')) {
  await measure(jobs, wjobs, Number(argv[argv.indexOf('--재기') + 1]) || 3);
} else if (has('list') || has('dry')) {
  console.log(`미리 서울 소리, Day ${ONLY ? [...ONLY].join(',') : `${DAYS[0]}~${DAYS.at(-1)}`}`);
  tally();
  const parts = leftovers();
  if (parts.length) console.log(`  끊긴 굽기의 조각(.part) ${parts.length}개(굽기나 --검사가 지운다)`);
  const left = orphans(keys), known = readJson(LIST, {});
  console.log(`  지금 자료에 없는 말의 파일 ${left.length}개${left.length ? `: ${left.slice(0, 8).map((f) => { const [v, h] = f.slice(0, -4).split('/'); return `${f}「${known.lines?.[v]?.[h] ?? '?'}」`; }).join(', ')}${left.length > 8 ? ' …' : ''}` : ''}`);
  if (odd.length) console.log(`  목소리가 정해지지 않은 말 ${odd.length}개(굽지 않음): ${odd.slice(0, 6).join(', ')}`);
  const lost = oddWords.filter(([, f]) => !f || !fs.existsSync(path.join(VOICE_DIR, f)));
  if (lost.length) console.log(`  한글이 아니라 굽지 못하는 소리 열쇠 가운데 파일이 없는 것 ${lost.length}개: ${lost.map(([k]) => k).join(', ')}`);
  if (has('dry')) {
    for (const j of jobs.filter((x) => x.act !== 'have')) console.log(`${{ word: '낱말 소리로', wav: '원본으로', buy: '산다' }[j.act]}\t${VOICES[j.voice]}\t${j.hash}\t「${j.text}」${spokenOf(j.text) !== j.text ? ` → 「${spokenOf(j.text)}」로 읽힘` : ''}\tDay ${[...j.days].join(',')}`);
    for (const j of wjobs.filter((x) => x.act !== 'have')) console.log(`${{ word: '한글 단계에서', wav: '원본으로', buy: '산다' }[j.act]}\t낱말\t${j.file}\t「${j.text}」\t${[...j.groups].join(',')}\tDay ${[...j.days].join(',')}`);
  }
} else {
  const lineBuys = buying(jobs), wordBuys = buying(wjobs);
  if (CAP == null && (lineBuys.length > STOP_OVER || wordBuys.length > WORD_STOP_OVER)) {
    console.log(`살 것이 문장 소리 ${lineBuys.length}개, 낱말 소리 ${wordBuys.length}개라 사지 않고 멈춥니다(문장 소리는 ${STOP_OVER}개, 낱말 소리는 ${WORD_STOP_OVER}개까지만 바로 산다. 나눠 사려면 --최대 N)`); tally(); process.exitCode = 2;
  } else {
    // 낱말 소리를 먼저 굽고 문장 소리를 굽는다. 나눠 사기(--최대)는 낱말 소리부터 센다
    const all = [...wjobs, ...jobs], later = new Set(CAP == null ? [] : buying(all).slice(CAP));
    let res = { made: [], failed: [], warns: [] };
    try {
      const r1 = await bake(wjobs.filter((j) => !later.has(j)));
      // 이제 실제로 있는 낱말 소리만 옮긴다. 옮기려던 낱말 소리가 미뤄지거나 실패하면 그 문장 소리도 사지 않고 다음 실행으로 미룬다
      wordReady = new Set();
      const plan = jobs.filter((j) => !later.has(j));
      const lines = plan.map((j) => { const k = { ...j, copy: wordOf(j) }; return { ...k, act: actOf(k) }; }).filter((k, i) => !(k.act === 'buy' && plan[i].act === 'word'));
      const r2 = await bake(lines);
      res = { made: [...r1.made, ...r2.made], failed: [...r1.failed, ...r2.failed], warns: [...r1.warns, ...r2.warns] };
    } finally {
      const { count, unknown } = writeList(keys);
      console.log(`list.json: ${count}줄${unknown.length ? `, 이름을 모르는 파일 ${unknown.length}개` : ''}`);
    }
    for (const w of res.warns) console.log(`확인: ${w}`);
    for (const f of res.failed) console.log(`실패: ${f}`);
    const still = all.filter((j) => !fs.existsSync(j.mp3)), stillWords = still.filter((j) => j.kind === 'word').length;
    console.log(still.length ? `아직 빠진 소리 ${still.length}개(문장 소리 ${still.length - stillWords}, 낱말 소리 ${stillWords}. 다시 돌리면 그것만 굽는다)` : '빠진 소리 0개(문장 소리와 낱말 소리 모두)');
    if (res.failed.length || still.length) process.exitCode = 1;
  }
}
