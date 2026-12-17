'use strict';
// 솔리오 → AI 구독 관리 「모델별 토큰」(2026-11-15 유호님 「각 llm 모델마다 토큰 출력량 확인할수있는 시스템 솔리오에 추가해줘」).
// 이 PC의 AI 도구가 스스로 남기는 대화 기록에서 응답마다의 모델 이름과 토큰 수만 꺼내 날짜 · 모델별로 더한다.
//  · 대화 내용은 꺼내 두지도 밖으로 보내지도 않는다. 이 파일이 남기는 것은 날짜 · 도구 · 모델 이름 · 토큰 수 · 파일 위치와 읽은 자리뿐이다.
//  · 자격(로그인 토큰) 파일은 열지 않는다. 읽는 곳은 아래 SOURCES의 기록 폴더뿐이다.
//  · 회원이 켰을 때만 읽는다(기본은 꺼짐). 끄면 모은 숫자도 지운다.
// 도구마다 기록의 짜임이 다르다(2026-11-15 이 PC에서 확인).
//  · Claude Code: <설정 폴더>/projects/**/*.jsonl. 응답 하나(message.id)의 생각 · 글 · 도구 호출 블록이 줄마다 따로 적히고 줄마다 같은 usage가 붙는다.
//    그래서 message.id마다 한 번만 센다(현장 노트 AI_CLI 「원문 jsonl의 줄마다 더하면 두세 배로 부푼다」). output_tokens에는 생각 토큰이 들어 있다.
//    세션이 워크트리로 옮겨지거나 이어 쓰이면 같은 응답이 다른 파일에도 적혀(11-15 이 PC 14,696개), 응답 id를 파일을 가로질러 한 번만 센다.
//  · Codex(GPT): <CODEX_HOME>/sessions/**/rollout-*.jsonl, 일주일쯤 지나 옮겨지는 archived_sessions, 그리고 압축된 rollout-*.jsonl.zst(11-15 이 PC 579개 중 445개).
//    파일은 경로가 아니라 rollout 이름으로 알아본다(옮기거나 압축해도 한 세션). 응답마다의 token_usage_record로 세고, 그 기록이 처음 나오기 전의 응답(옛 판)만 token_count 사건으로 센다.
//    모델은 바로 앞 turn_context의 model이다. input_tokens에 캐시 읽기가 들어 있어 빼서 둔다.
//  · Grok CLI: ~/.grok/sessions/<폴더>/<세션>/usage.json. 회차(turns)마다 끝난 때와 모델별 토큰이 있다. 파일이 통째로 다시 쓰여 바뀌면 다시 읽는다.
//  · Gemini CLI(옛 명령줄 도구): ~/.gemini/tmp/<프로젝트>/chats/session-*.json(l). 메시지마다 model과 tokens가 있다. output에 생각(thoughts)이 빠져 있어 더한다.
//  · Antigravity CLI(agy)는 대화를 이진 형식으로 두고 토큰 칸을 읽을 수 있는 형태로 남기지 않아 세지 않는다(화면이 그렇게 알린다).
// 다른 도구와 같은 자로 보이게 칸을 맞춘다: in = 캐시가 아닌 입력, out = 출력(생각 포함), cr = 캐시 읽기, cw = 캐시 쓰기, rs = 출력 가운데 생각, n = 응답 수.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');

const SCHEMA = 3; // 3: Codex 이어 쓴 세션의 앞 사건을 함께 센다(11-15 검수 지적) — 2까지 모은 숫자는 처음부터 다시 센다.
const DAY = 864e5;
const KEEP_DAYS = 400; // 이보다 오래된 날의 숫자는 버린다.
const SHOW_DAYS = 35; // 화면에 넘기는 날 수(오늘 · 7일 · 30일을 세고 남는 여유).
const CHUNK = 4 << 20; // 한 번에 읽는 덩이(4MB).
const PARALLEL = 6; // 함께 읽는 파일 수.
const RECENT_IDS = 12; // 이어 읽을 때 앞 회차 끝의 응답이 다시 세지지 않게 남기는 마지막 id 수.
const RECENT_FRESH = 3 * DAY; // 마지막 응답 몇 개는 사흘 안에 바뀐 파일만 남긴다(저장 파일이 커지지 않게).
const GONE_KEEP = 40 * DAY; // 파일을 처음 못 본 날부터 개별 파일 항목을 두는 기간. 이후 Claude 응답 지문은 보관용 색인으로 옮긴다.
const AUTO_EVERY = 3 * 3600e3; // 화면을 열지 않아도 켜져 있으면 이만큼마다 뒤에서 센다(Claude Code가 오래된 기록을 지우기 전에).
// 실시간 지켜보기(11-16 유호님 「실시간으로 나오게 하고싶은데」): 화면이 열려 있는 동안 기록 폴더를 운영체제에 지켜봐 달라고 맡기고, 알림이 온 파일만 읽은 자리부터 읽는다.
// 11-16 이 PC: Claude Code · Codex 기록이 바뀐 지 1초 안에 알림이 왔고(70초에 187번, 파일 15개), 그때 stat 크기는 이미 늘어 있었다.
const LIVE_LEASE = 3 * 60e3; // 화면이 1분마다 다시 부탁한다. 이만큼 소식이 없으면(창을 닫음 · 화면을 떠남 · 화면이 죽음) 지켜보기를 멈춘다.
const LIVE_SETTLE = 500; // 알림이 멎은 뒤 이만큼 기다렸다 읽는다 — 응답 하나가 줄 여럿으로 잇달아 적힌다.
// 알림이 쉬지 않고 와도 이만큼마다는 읽는다. 여러 세션이 함께 쓰면 알림이 멎지 않아 대부분 이것으로 읽는다(11-16 이 PC 2.5초일 때 알림→판 중간값 2.5초).
// 판 하나를 만드는 데 20ms(17KB)라 1.5초마다여도 부담이 없다.
const LIVE_MAX_WAIT = 1500;
const LIVE_SAFETY = 15 * 60e3; // 지켜보는 동안 다 훑는 다시 세기 간격 — 놓친 알림(알림 넘침 · 지켜보기 전에 바뀐 파일)을 메운다. 지켜보지 않을 때는 5분.
const LIVE_SAVE = 30e3; // 지켜보며 더한 숫자를 저장해 두는 간격(그 사이 앱이 꺼지면 저장된 자리부터 다시 읽어 같은 숫자가 된다).
// 실시간이 내려가도 응답 id 주인표를 이만큼 더 둔다 — 창을 잠깐 닫았다 다시 열 때마다 저장 파일에서 표를 다시 만들지 않게(트랙 2).
const OWNERS_IDLE_RELEASE_MS = 120e3;
const FIELDS = ['in', 'out', 'cr', 'cw', 'rs', 'n'];
const SERVICES = Object.freeze(['claude', 'gpt', 'grok', 'gemini']);

const count = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0);
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cleanModel = m => String(m || '').trim().slice(0, 80);

// 한 응답을 날짜 · 도구 · 모델 칸에 더한다. agg: { '날짜|도구|모델': [in, out, cr, cw, rs, n] }
// use.n: 응답 수(기본 1). 같은 응답의 모자랐던 값을 메우는 줄은 0이다.
function addUse(agg, service, use) {
  if (!use || !Number.isFinite(use.t) || !use.model) return;
  const key = `${dayKey(use.t)}|${service}|${use.model}`;
  const cell = agg[key] || (agg[key] = [0, 0, 0, 0, 0, 0]);
  cell[0] += count(use.in); cell[1] += count(use.out); cell[2] += count(use.cr); cell[3] += count(use.cw); cell[4] += count(use.rs);
  cell[5] += use.n === undefined ? 1 : count(use.n);
}

/* ---------- 줄 읽기(도구마다) ---------- */
// 줄은 바이트(Buffer)로 받는다. 이 PC의 Claude Code 기록은 68GB였고(11-15) 대부분이 도구 결과 · 첨부 줄이라,
// 줄을 글자로 풀기 전에 바이트로 먼저 거른다. 문자열을 넘겨도 된다(시험).
const asBuf = line => (typeof line === 'string' ? Buffer.from(line, 'utf8') : line);
const TAIL = 1200;
const B = s => Buffer.from(s, 'utf8');
const ASSISTANT_TOP = B('"type":"assistant","uuid":"'), ASSISTANT_VAL = B('"assistant"'), MESSAGE = B('"message":{'), USAGE = B('"usage":{');
// 짝이 맞는 } 자리(문자열 안의 괄호와 \" 는 건너뛴다). 못 찾으면 -1.
function objectEndFrom(buf, start, startDepth) {
  let depth = startDepth, inStr = false;
  for (let i = start; i < buf.length; i++) {
    const c = buf[i];
    if (inStr) { if (c === 0x5c) i++; else if (c === 0x22) inStr = false; continue; }
    if (c === 0x22) inStr = true;
    else if (c === 0x7b) depth++;
    else if (c === 0x7d) {
      if (depth === 0) return -1;
      if (--depth === 0) return i;
    }
  }
  return -1;
}
const objectEnd = (buf, start) => objectEndFrom(buf, start, 0);
// startPos..targetPos 구간의 중괄호 깊이를 계산한다. 문자열 내부이거나 중간에 깊이가 0으로 닫히면 -1(복합·깨진 줄 거부).
function braceDepthAt(buf, startPos, startDepth, targetPos) {
  let depth = startDepth, inStr = false;
  for (let i = startPos; i < targetPos; i++) {
    const c = buf[i];
    if (inStr) { if (c === 0x5c) i++; else if (c === 0x22) inStr = false; continue; }
    if (c === 0x22) inStr = true;
    else if (c === 0x7b) depth++;
    else if (c === 0x7d) {
      if (depth <= 1) return -1; // 루트 객체가 중간에 닫힘(두 객체 이어붙임 등)
      depth--;
    }
  }
  return inStr ? -1 : depth;
}
function prevNonWsByte(buf, pos) {
  for (let i = pos - 1; i >= 0; i--) {
    const c = buf[i];
    if (c !== 0x20 && c !== 0x09 && c !== 0x0d && c !== 0x0a) return c;
  }
  return -1;
}
// message 객체를 한 번에 훑어 닫는 위치와 직접 depth-1 "usage":{ 위치를 동시에 찾는다.
function scanMessageBoundsAndUsage(buf, start) {
  let depth = 0, inStr = false, lastUsage = -1;
  for (let i = start; i < buf.length; i++) {
    const c = buf[i];
    if (inStr) { if (c === 0x5c) i++; else if (c === 0x22) inStr = false; continue; }
    if (c === 0x22) {
      if (depth === 1 && buf.subarray(i, i + USAGE.length).equals(USAGE)) {
        const before = prevNonWsByte(buf, i);
        if (before === 0x2c || before === 0x7b) lastUsage = i;
      }
      inStr = true;
    } else if (c === 0x7b) depth++;
    else if (c === 0x7d) {
      if (depth === 0) return null;
      if (--depth === 0) return { end: i, usagePos: lastUsage };
    }
  }
  return null;
}
// Claude 응답 줄의 칸을 빨리 꺼낸다: 맨 위 type은 줄 끝 가까이에, message의 첫 열쇠가 model · id, usage는 message 직속 depth-1에 있다.
// 중첩된 가짜 레코드나 손상된 JSON 모양이면 null을 돌려 줄 전체를 JSON.parse(claudeSlow)로 엄격하게 검증한다.
function claudeFast(buf) {
  let start = 0;
  while (start < buf.length && (buf[start] === 0x20 || buf[start] === 0x09 || buf[start] === 0x0d || buf[start] === 0x0a)) start++;
  if (start >= buf.length || buf[start] !== 0x7b) return null;
  const tailOffset = buf.length > TAIL ? buf.length - TAIL : 0;
  const tail = tailOffset > 0 ? buf.subarray(tailOffset) : buf;
  const topRel = tail.lastIndexOf(ASSISTANT_TOP);
  if (topRel < 0) return null;
  const topAbs = tailOffset + topRel;
  const msg = buf.indexOf(MESSAGE, start);
  if (msg < 0 || msg - start > 4000) return null;
  const beforeMsg = prevNonWsByte(buf, msg);
  if (beforeMsg !== 0x7b && beforeMsg !== 0x2c) return null;
  if (braceDepthAt(buf, start, 0, msg) !== 1) return null;
  const msgObjStart = msg + MESSAGE.length - 1;
  const scanned = scanMessageBoundsAndUsage(buf, msgObjStart);
  if (!scanned || scanned.usagePos < 0) return null;
  if (topAbs <= scanned.end) return null;
  if (prevNonWsByte(buf, topAbs) !== 0x2c) return null;
  if (braceDepthAt(buf, scanned.end + 1, 1, topAbs) !== 1) return null;
  const head = buf.toString('utf8', msg, Math.min(buf.length, msg + 600));
  const model = /^"message":\{"model":"([^"\\]{1,80})","id":"([^"\\]{1,160})"/.exec(head);
  if (!model) return null;
  const usageObjStart = scanned.usagePos + USAGE.length - 1;
  const end = objectEnd(buf, usageObjStart);
  if (end < 0 || end > scanned.end) return null;
  let u; try { u = JSON.parse(buf.toString('utf8', usageObjStart, end + 1)); } catch { return null; }
  // 응답 시각은 맨 위 type 표식 뒤의 depth-1에서만 찾는다
  const tsRel = buf.indexOf(B('"timestamp":"'), topAbs);
  if (tsRel < 0 || prevNonWsByte(buf, tsRel) !== 0x2c || braceDepthAt(buf, topAbs, 1, tsRel) !== 1) return null;
  const ts = /^"timestamp":"([^"\\]{10,40})"/.exec(buf.toString('utf8', tsRel, Math.min(buf.length, tsRel + 64)));
  if (!u || typeof u !== 'object' || !('output_tokens' in u) || !ts || !Number.isFinite(Date.parse(ts[1]))) return null;
  const rootEnd = objectEndFrom(buf, tsRel + ts[0].length, 1);
  if (rootEnd < 0) return null;
  for (let i = rootEnd + 1; i < buf.length; i++) {
    const c = buf[i];
    if (c !== 0x20 && c !== 0x09 && c !== 0x0d && c !== 0x0a) return null;
  }
  return { model: model[1], id: model[2], usage: u, timestamp: ts[1] };
}
function claudeSlow(buf) {
  let o; try { o = JSON.parse(buf.toString('utf8')); } catch { return null; }
  if (o?.type !== 'assistant' || !o.message?.usage || typeof o.message.model !== 'string') return null;
  const msgId = typeof o.message.id === 'string' && o.message.id ? o.message.id : null;
  const reqId = typeof o.requestId === 'string' && o.requestId ? o.requestId : null;
  const id = msgId || reqId;
  return { model: o.message.model, id, usage: o.message.usage, timestamp: o.timestamp };
}
// Claude Code 한 줄. 같은 응답(message.id)의 줄이 여럿이면 처음 줄은 세고, 뒤 줄은 값이 더 큰 칸의 차이만 더한다.
// 앞 줄에 스트리밍 중간값(출력 2처럼)이 적히는 일이 있어 첫 줄만 남기면 출력을 적게 센다(ccusage #888).
// st.seen: 이번 회차에 본 응답(id → 센 값), st.recent: 앞 회차 끝의 응답 몇 개(이어 읽을 때 같은 응답의 뒤 줄을 다시 세지 않게).
const CLAUDE_KEYS = ['in', 'out', 'cr', 'cw', 'rs'];
function applyClaudeUse(use, id, preHash, st) {
  if (!Number.isFinite(use.t) || !use.model) return null;
  if (!id) return use;
  const before = st.seen.get(id) || st.recent.find(r => r.id === id);
  if (!before) {
    // 다른 파일(옮겨진 세션의 사본 · 이어 쓴 세션 · 곁 질문이 다시 적은 앞 대화)이 이미 센 응답이면 세지 않는다.
    // 11-15 이 PC 전체 기록에서 파일 사이에 겹친 응답이 14,696개였고, 파일 안에서만 거르면 출력이 2.6% 부풀었다(ccusage #913과 같은 병).
    let ci;
    if (st.owners) {
      const h = Number.isSafeInteger(preHash) ? preHash : idHash(id);
      // 이번 회차에 다른 파일이 먼저 잡은 응답이면, 이 줄의 값이 더 큰 칸의 차이만 더한다 — 사본이 스트리밍 중간값(출력 2)만 가진 채 먼저 읽혀도
      // 원래 파일의 최종값을 버리지 않게(검수 지적). 앞 회차에 잡은 응답은 원래 파일이 먼저 있어 이미 최종값으로 세었으니 세지 않는다.
      if (st.owners.has(h)) return st.claimed ? st.claimed.grow(h, use) : null;
      st.owners.set(h, st.file); st.mine.push(h);
      if (st.claimed) ci = st.claimed.add(h, use);
    }
    const entry = { id, t: use.t, model: use.model, ci, ...Object.fromEntries(CLAUDE_KEYS.map(k => [k, use[k]])) };
    if (st.legacyCells?.[dayKey(use.t) + '|claude|' + use.model]) entry.legacyOverlap = true;
    st.seen.set(id, entry); st.recent.push(entry); if (st.recent.length > RECENT_IDS) st.recent.shift();
    return use;
  }
  // 이번 회차에 잡은 응답은 파일을 가로지른 큰 값과 견준다 — 다른 파일이 먼저 최종값을 받았으면 여기서 또 더하지 않게.
  if (before.ci !== undefined && st.claimed) {
    for (const k of CLAUDE_KEYS) before[k] = Math.max(before[k], use[k]);
    return st.claimed.growAt(before.ci, use, before.t, before.model);
  }
  const more = { t: before.t, model: before.model, n: 0 };
  let grew = false;
  for (const k of CLAUDE_KEYS) { more[k] = Math.max(0, use[k] - before[k]); if (more[k]) { grew = true; before[k] = use[k]; } }
  if (grew && st.legacyCells && !before.legacyOverlap) more.knownResponse = true;
  return grew ? more : null;
}
function claudeLine(line, st) {
  const buf = asBuf(line);
  // 공백·키 순서에 무관하게 "assistant" 값이 없는 도구 결과·첨부 줄을 빠르게 건너뛴다(네이티브와 동일 기준).
  if (!buf.includes(ASSISTANT_VAL)) return null;
  const r = claudeFast(buf) || claudeSlow(buf);
  if (!r || r.model === '<synthetic>') return null;
  const u = r.usage;
  const use = { t: Date.parse(r.timestamp), model: cleanModel(r.model), in: count(u.input_tokens), out: count(u.output_tokens), cr: count(u.cache_read_input_tokens), cw: count(u.cache_creation_input_tokens), rs: count(u.output_tokens_details?.thinking_tokens) };
  // 시각을 못 읽은 응답은 세지도 응답 id를 잡지도 않는다(잡으면 그 응답이 다른 파일에서도 영영 빠진다).
  if (!Number.isFinite(use.t)) return null;
  return applyClaudeUse(use, r.id, null, st);
}

// 이번 회차에 잡은 응답의 센 값(칸 다섯)을 둔다 — 같은 응답이 다른 파일에 더 큰 값으로 적혀 있으면 그 차이만 받으려고.
// 첫 세기에 55만 개쯤이라 객체 대신 수 배열에 담는다(지도 하나 + 응답마다 40바이트).
function claimStore() {
  const idx = new Map();
  let vals = new Float64Array(5 * 4096), n = 0;
  const put = (i, src) => { for (let j = 0; j < 5; j++) vals[i * 5 + j] = src[CLAUDE_KEYS[j]] || 0; };
  return {
    add(h, use) {
      if ((n + 1) * 5 > vals.length) { const v = new Float64Array(vals.length * 2); v.set(vals); vals = v; }
      const i = n++; idx.set(h, i); put(i, use); return i;
    },
    grow(h, use) { const i = idx.get(h); return i === undefined ? null : this.growAt(i, use, use.t, use.model); },
    growAt(i, use, t, model) {
      const more = { t, model, n: 0 };
      let grew = false;
      for (let j = 0; j < 5; j++) { const k = CLAUDE_KEYS[j], d = (use[k] || 0) - vals[i * 5 + j]; more[k] = d > 0 ? d : 0; if (d > 0) { grew = true; vals[i * 5 + j] = use[k]; } }
      return grew ? more : null;
    },
  };
}

// 응답 id를 53비트 수로 줄인다(파일 사이 중복 거르기용 — 55만 개에서 겹칠 확률은 10만분의 3쯤).
function idHash(s) {
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15; }
  return (a >>> 0) * 2097152 + ((b >>> 0) & 0x1fffff);
}
// 파일마다 센 응답 id 수를 저장 파일에 짧게(Float64 → base64) 둔다.
const packIds = list => Buffer.from(new Float64Array(list).buffer).toString('base64');
const idView = text => {
  if (typeof text !== 'string' || !text) return null;
  const b = Buffer.from(text, 'base64'), n = Math.floor(b.length / 8);
  if (!n) return null;
  // Float64Array 뷰는 8바이트 정렬이 필요하다. 정렬이 어긋난 조각이면 그 몫만 복사한다
  return b.byteOffset % 8 === 0 ? new Float64Array(b.buffer, b.byteOffset, n) : new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 8));
};
const unpackIds = text => { const view = idView(text); return view ? Array.from(view) : []; };
// 중간 배열 없이 지문을 하나씩 넘긴다(주인표를 만들 때 파일 수만 개의 배열을 만들지 않게 — 트랙 2)
function forEachId(text, fn) { const view = idView(text); if (!view) return; for (let i = 0; i < view.length; i++) fn(view[i]); }

// Codex 한 줄. st.model: 지금 회차의 모델.
// 응답 기록(token_usage_record — 응답 id와 그 응답 하나의 usage)이 있으면 그것으로 센다. 이 PC 134개 파일 가운데 129개에 있었고,
// token_count 사건으로 세면 출력이 10.6% 적게 잡혔다(11-15: 2,394만 대 2,141만 — 사건 사이에 응답이 여럿 끼면 last_token_usage가 하나만 담는다).
// 응답 기록이 없는 옛 파일만 token_count 사건(alt)으로 센다. st.total: 앞 token_count의 누적 total_tokens(되풀이된 사건을 거른다).
// 세 종류 모두 줄 머리(240바이트 안)에 종류가 적힌다: {"timestamp":…,"type":"turn_context"…} · {…"type":"token_usage_record"…} · {…"type":"event_msg","payload":{"type":"token_count"…}
const TURN_CONTEXT_VAL = B('"turn_context"'), TOKEN_COUNT_VAL = B('"token_count"'), USAGE_RECORD_VAL = B('"token_usage_record"');
function codexUse(o, u, st) {
  const input = count(u.input_tokens), cached = Math.min(input, count(u.cached_input_tokens));
  // 모델을 적기 전의 응답(아주 옛 기록)은 「?」로 둔다 — 화면이 「모델 기록 없음」으로 보인다.
  return { t: Date.parse(o.timestamp), model: st.model || '?', in: input - cached, out: u.output_tokens, cr: cached, cw: u.cache_write_input_tokens, rs: u.reasoning_output_tokens };
}
function codexLine(line, st) {
  const buf = asBuf(line);
  const hasTurn = buf.includes(TURN_CONTEXT_VAL);
  const hasUsage = buf.includes(USAGE_RECORD_VAL);
  const hasCount = buf.includes(TOKEN_COUNT_VAL);
  if (!hasTurn && !hasUsage && !hasCount) return null;
  let o; try { o = JSON.parse(buf.toString('utf8')); } catch { return null; }
  if (o?.type === 'turn_context') {
    if (typeof o.payload?.model === 'string') st.model = cleanModel(o.payload.model);
    return null;
  }
  if (o?.type === 'token_usage_record') {
    const u = o.payload?.usage;
    if (!u || typeof u !== 'object') return null;
    const use = codexUse(o, u, st);
    if (!Number.isFinite(use.t)) return null;
    st.rec = true;
    return use;
  }
  if (o?.type !== 'event_msg' || o.payload?.type !== 'token_count') return null;
  const ts = Date.parse(o.timestamp);
  if (!Number.isFinite(ts)) return null;
  const info = o.payload.info, total = info?.total_token_usage, last = info?.last_token_usage;
  if (!total && !last) return null;
  const rawTotal = total ? total.total_tokens : undefined;
  const hasSum = rawTotal !== undefined && rawTotal !== null && rawTotal !== '' && Number.isFinite(Number(rawTotal));
  const sum = hasSum ? count(rawTotal) : null;
  if (sum !== null && st.total !== null && sum === st.total) return null;
  // last가 없는 옛 기록은 누적의 늘어난 만큼을 한 응답으로 본다.
  let use = last;
  if (!use && total) { const p = st.prev || {}; use = Object.fromEntries(['input_tokens', 'cached_input_tokens', 'output_tokens', 'reasoning_output_tokens'].map(k => [k, Math.max(0, count(total[k]) - count(p[k]))])); }
  if (total) {
    if (sum !== null) st.total = sum;
    st.prev = { input_tokens: total.input_tokens, cached_input_tokens: total.cached_input_tokens, output_tokens: total.output_tokens, reasoning_output_tokens: total.reasoning_output_tokens };
  }
  return { ...codexUse(o, use, st), alt: true };
}

// Grok usage.json 통째로. 회차마다 끝난 때와 모델별 토큰.
function grokFile(text) {
  let o; try { o = JSON.parse(text); } catch { return []; }
  const out = [];
  for (const turn of Array.isArray(o?.turns) ? o.turns : []) {
    const t = Date.parse(turn?.endedAt);
    for (const [model, u] of Object.entries(turn?.modelUsage || {})) {
      const input = count(u?.inputTokens), cached = Math.min(input, count(u?.cachedReadTokens));
      const calls = Math.max(1, count(u?.modelCalls));
      out.push({ t, model: cleanModel(model), in: input - cached, out: u?.outputTokens, cr: cached, cw: u?.cacheCreationTokens, rs: u?.reasoningTokens, calls });
    }
  }
  return out;
}

// Gemini CLI 세션 파일 통째로(옛 .json 한 덩이 또는 새 .jsonl의 줄마다 메시지 · $set). 메시지 id마다 마지막 값.
function geminiFile(text) {
  const messages = new Map();
  const take = m => { if (m && typeof m === 'object' && m.tokens && typeof m.model === 'string') messages.set(m.id || `${m.timestamp}|${messages.size}`, m); };
  const takeAll = o => { if (Array.isArray(o?.messages)) o.messages.forEach(take); if (Array.isArray(o?.$set?.messages)) o.$set.messages.forEach(take); take(o); };
  let whole = null; try { whole = JSON.parse(text); } catch { /* jsonl */ }
  if (whole) takeAll(whole);
  else for (const line of text.split('\n')) { if (!line.includes('"tokens"')) continue; try { takeAll(JSON.parse(line)); } catch { /* 깨진 줄 */ } }
  return [...messages.values()].map(m => {
    const k = m.tokens, input = count(k.input), cached = Math.min(input, count(k.cached));
    return { t: Date.parse(m.timestamp), model: cleanModel(m.model), in: input - cached, out: count(k.output) + count(k.thoughts), cr: cached, cw: 0, rs: k.thoughts };
  });
}

/* ---------- 기록 폴더 ---------- */
// 기록 파일을 알아보는 열쇠. Codex는 옮기거나 압축해도 같은 세션이라 rollout 이름(.zst 뗀 것)으로, 나머지는 경로로.
const codexKey = name => 'gpt:' + path.basename(name).replace(/\.zst$/i, '');
function sourceRoots({ home, env, claudeDirs = [] }) {
  const claude = [env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), ...claudeDirs].filter(Boolean);
  const codex = env.CODEX_HOME || path.join(home, '.codex');
  const codexMatch = n => /^rollout-.+\.jsonl(\.zst)?$/i.test(n);
  const codexSrc = (dir, baseDir) => ({ dir, baseDir, match: codexMatch, key: codexKey, mode: name => (/\.zst$/i.test(name) ? 'zst' : 'lines'), parse: codexLine });
  return {
    claude: [...new Set(claude.map(d => path.resolve(d)))].map(d => ({ dir: path.join(d, 'projects'), baseDir: d, match: n => n.endsWith('.jsonl'), key: name => name, mode: () => 'lines', parse: claudeLine, ids: true })),
    gpt: [codexSrc(path.join(codex, 'sessions'), path.resolve(codex)), codexSrc(path.join(codex, 'archived_sessions'), path.resolve(codex))],
    grok: [{ dir: path.join(home, '.grok', 'sessions'), baseDir: path.resolve(home, '.grok'), match: n => n === 'usage.json', key: name => name, mode: () => 'whole', parse: grokFile }],
    gemini: [{ dir: path.join(home, '.gemini', 'tmp'), baseDir: path.resolve(home, '.gemini'), match: (n, rel) => /(^|[\\/])chats[\\/]/.test(rel) && /\.jsonl?$/.test(n), key: name => name, mode: () => 'whole', parse: geminiFile }],
    // 읽지 못하는 도구: 있으면 화면이 「세지 못해요」로 알린다.
    unreadable: { agy: path.join(home, '.gemini', 'antigravity-cli', 'conversations') },
  };
}

// 기록 폴더 경계와 비링크 정규 파일 검사(네이티브 · JS 양쪽 공통: 정션/심볼릭 링크 경유 폴더 밖 읽기 차단).
const isPathInside = (parentReal, childReal) => {
  const p = process.platform === 'win32' ? parentReal.toLowerCase() : parentReal;
  const c = process.platform === 'win32' ? childReal.toLowerCase() : childReal;
  return c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
};
const reparseRejectedError = reason => Object.assign(new Error(reason || 'reparse-path'), { code: 'REPARSE_REJECTED' });
const isDarwinSystemLink = cur => process.platform === 'darwin' && (cur === '/var' || cur === '/tmp');
async function assertNoReparseAncestors(targetDir, baseDir = null) {
  const resolved = path.resolve(targetDir);
  const parsed = path.parse(resolved);
  const segs = path.relative(parsed.root, resolved).split(path.sep).filter(Boolean);
  let cur = parsed.root;
  for (const seg of segs) {
    cur = path.join(cur, seg);
    if (isDarwinSystemLink(cur)) continue;
    const st = await fsp.lstat(cur);
    if (st.isSymbolicLink() || !st.isDirectory()) throw reparseRejectedError('reparse-path');
  }
  if (baseDir) {
    const resolvedBase = path.resolve(baseDir);
    if (resolvedBase !== resolved) {
      const bParsed = path.parse(resolvedBase);
      const bSegs = path.relative(bParsed.root, resolvedBase).split(path.sep).filter(Boolean);
      let bCur = bParsed.root;
      for (const seg of bSegs) {
        bCur = path.join(bCur, seg);
        if (isDarwinSystemLink(bCur)) continue;
        const st = await fsp.lstat(bCur);
        if (st.isSymbolicLink() || !st.isDirectory()) throw reparseRejectedError('reparse-path');
      }
    }
  }
}
function hasNoReparseAncestorsSync(targetDir, baseDir = null) {
  try {
    const resolved = path.resolve(targetDir);
    const parsed = path.parse(resolved);
    const segs = path.relative(parsed.root, resolved).split(path.sep).filter(Boolean);
    let cur = parsed.root;
    for (const seg of segs) {
      cur = path.join(cur, seg);
      if (isDarwinSystemLink(cur)) continue;
      const st = fs.lstatSync(cur);
      if (st.isSymbolicLink() || !st.isDirectory()) return false;
    }
    if (baseDir) {
      const resolvedBase = path.resolve(baseDir);
      if (resolvedBase !== resolved) {
        const bParsed = path.parse(resolvedBase);
        const bSegs = path.relative(bParsed.root, resolvedBase).split(path.sep).filter(Boolean);
        let bCur = bParsed.root;
        for (const seg of bSegs) {
          bCur = path.join(bCur, seg);
          if (isDarwinSystemLink(bCur)) continue;
          const st = fs.lstatSync(bCur);
          if (st.isSymbolicLink() || !st.isDirectory()) return false;
        }
      }
    }
    return true;
  } catch { return false; }
}
async function safeRegularFileStat(filePath, rootDir, baseDir = null) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedFile = path.resolve(filePath);
  if (!isPathInside(resolvedRoot, resolvedFile)) throw reparseRejectedError('outside-root');
  if (baseDir) await assertNoReparseAncestors(baseDir, null);
  await assertNoReparseAncestors(resolvedRoot, baseDir);
  const rel = path.relative(resolvedRoot, resolvedFile);
  const segs = rel.split(path.sep).filter(Boolean);
  if (!segs.length || segs.some(s => s === '.' || s === '..')) throw reparseRejectedError('outside-root');
  let cur = resolvedRoot;
  let finalLstat = null;
  for (const seg of segs) {
    cur = path.join(cur, seg);
    finalLstat = await fsp.lstat(cur);
    if (finalLstat.isSymbolicLink()) throw reparseRejectedError('reparse-path');
  }
  if (!finalLstat || !finalLstat.isFile()) throw reparseRejectedError('non-regular-file');
  const [realRoot, realFile] = await Promise.all([fsp.realpath(resolvedRoot), fsp.realpath(resolvedFile)]);
  if (!isPathInside(realRoot, realFile)) throw reparseRejectedError('outside-root');
  if (baseDir) {
    const realBase = await fsp.realpath(path.resolve(baseDir));
    if (!isPathInside(realBase, realRoot)) throw reparseRejectedError('outside-root');
  }
  return finalLstat;
}

// 폴더 안 파일을 끝까지 찾는다(심볼릭 링크 · 정션은 따라가지 않는다). 없으면 빈 목록.
async function listFiles(dir, match, limit = 200000, baseDir = null, stop = null) {
  if (stop && stop()) return [];
  try {
    if (baseDir) await assertNoReparseAncestors(baseDir, null);
    await assertNoReparseAncestors(dir, baseDir);
  } catch { return []; }
  const out = [], stack = [dir];
  while (stack.length && out.length < limit) {
    if (stop && stop()) return out;
    const cur = stack.pop();
    let entries; try { entries = await fsp.readdir(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (stop && stop()) return out;
      if (e.isSymbolicLink()) continue;
      const full = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile() && match(e.name, path.relative(dir, full))) out.push(full);
    }
  }
  return out;
}

// 줄 파일을 offset부터 마지막 줄바꿈까지 읽는다. 아직 쓰는 중인 마지막 조각은 다음 회차에 읽는다.
// onLine은 바이트 조각(읽기 버퍼를 다시 쓰므로 그 자리에서만 쓴다)을 받는다. 덩이를 읽을 때마다 await라 앱의 다른 일이 사이사이 돈다.
// stop: 덩이마다 묻는다. 참이면 그 파일을 버리고 STOPPED로 던진다 — 읽은 몫은 끝까지 읽은 뒤에만 합치니 버려도 숫자가 상하지 않는다
// (0.4.93 검수 F1: 처음 세는 도중 끄면 읽던 큰 파일이 끝날 때까지 끄기가 끝나지 않아 화면 단추가 잠겼다).
const stoppedError = () => Object.assign(new Error('stopped'), { code: 'STOPPED' });
async function readLines(file, from, size, onLine, stop, { strictEnd = false, expectedStat = null } = {}) {
  const handle = await fsp.open(file, 'r');
  try {
    if (expectedStat) {
      const hStart = await handle.stat();
      if (
        (Number.isFinite(expectedStat.ino) && hStart.ino !== expectedStat.ino) ||
        (Number.isFinite(expectedStat.dev) && hStart.dev !== expectedStat.dev) ||
        hStart.size < expectedStat.size ||
        (hStart.size === expectedStat.size && hStart.mtimeMs !== expectedStat.mtimeMs)
      ) {
        throw Object.assign(new Error('file-changed'), { code: 'FILE_CHANGED' });
      }
    }
    let pos = from, end = from;
    let pieces = [], piecesLen = 0; // 덩이를 넘는 긴 줄의 앞부분(복사본)
    const buf = Buffer.allocUnsafe(CHUNK);
    while (pos < size) {
      if (stop && stop()) throw stoppedError();
      const { bytesRead } = await handle.read(buf, 0, Math.min(CHUNK, size - pos), pos);
      if (!bytesRead) {
        if (strictEnd) throw Object.assign(new Error('truncated-eof'), { code: 'FILE_CHANGED' });
        break;
      }
      const data = buf.subarray(0, bytesRead);
      pos += bytesRead;
      let at = 0;
      for (let nl = data.indexOf(10, at); nl >= 0; nl = data.indexOf(10, at)) {
        if (piecesLen) { const line = Buffer.concat([...pieces, data.subarray(at, nl)]); pieces = []; piecesLen = 0; if (line.length) onLine(line); }
        else if (nl > at) onLine(data.subarray(at, nl));
        at = nl + 1;
        end = pos - bytesRead + at;
      }
      if (at < bytesRead) { const rest = Buffer.from(data.subarray(at)); pieces.push(rest); piecesLen += rest.length; }
    }
    if (expectedStat) {
      const hEnd = await handle.stat();
      if (hEnd.size < expectedStat.size || (hEnd.size === expectedStat.size && hEnd.mtimeMs !== expectedStat.mtimeMs)) {
        throw Object.assign(new Error('file-changed'), { code: 'FILE_CHANGED' });
      }
    }
    return end;
  } finally { await handle.close(); }
}
// 압축된 줄 파일(Codex 보관 기록)을 풀어 줄마다 넘긴다. 다 쓴 파일이라 마지막 줄바꿈이 없어도 마지막 줄을 읽는다.
// Electron 44의 Node 24.21에 zstd가 있다(11-15 확인). 없으면 그 파일만 못 읽은 것으로 센다.
const zlib = require('node:zlib');
// 통째로 풀면 큰 세션(수백 MB)에서 줄을 한 번에 도느라 앱이 2.6초까지 멈췄다(11-15 이 PC 실측) — 흘려 풀며 덩이마다 줄을 넘긴다.
async function readZstLines(file, onLine, stop) {
  if (typeof zlib.createZstdDecompress !== 'function') throw Object.assign(new Error('zstd unavailable'), { code: 'NO_ZSTD' });
  // pipe()는 읽기 쪽 오류(잠김 · 지워짐)를 넘기지 않아 본체가 처리 안 된 오류로 멈출 수 있다 — pipeline으로 이어 어느 쪽 오류든 이 반복에서 던지고 둘 다 닫는다(검수 지적).
  const stream = require('node:stream').pipeline(fs.createReadStream(file), zlib.createZstdDecompress(), () => {});
  let pieces = [];
  for await (const data of stream) {
    // 반복을 던져 나가면 흐름도 닫힌다.
    if (stop && stop()) throw stoppedError();
    let at = 0;
    for (let nl = data.indexOf(10, at); nl >= 0; nl = data.indexOf(10, at)) {
      const line = pieces.length ? Buffer.concat([...pieces, data.subarray(at, nl)]) : data.subarray(at, nl);
      pieces = [];
      if (line.length) onLine(line);
      at = nl + 1;
    }
    if (at < data.length) pieces.push(Buffer.from(data.subarray(at)));
    // 덩이 사이에 앱의 다른 일이 돌게 한 번 쉰다.
    await new Promise(resolve => setImmediate(resolve));
  }
  if (pieces.length) { const line = Buffer.concat(pieces); if (line.length) onLine(line); }
}

/* ---------- 칸 더하기 ---------- */
function mergeCell(to, key, cell) {
  const totals = to[key] || (to[key] = [0, 0, 0, 0, 0, 0]);
  for (let i = 0; i < 6; i++) totals[i] += cell[i];
}
const mergeAgg = (to, from) => { for (const [key, cell] of Object.entries(from || {})) mergeCell(to, key, cell); return to; };
// 파일 하나가 화면에 내는 칸들: Codex는 응답 기록(agg)과, 그 파일에 응답 기록이 처음 나오기 전까지의 token_count 사건(alt)을 함께 센다.
// 옛 판으로 쓴 세션을 새 판으로 이어 쓰면 앞 응답은 사건으로만, 뒤 응답은 둘 다로 적힌다 — 뒤쪽 사건은 읽을 때 빼서 겹치지 않는다(검수 지적: 이어 쓴 앞 숫자가 빠졌다).
const fileAggs = f => (f.service === 'gpt' ? [f.agg, f.alt] : [f.agg]).filter(Boolean);

/* ---------- 본체 ---------- */
// root: 이 PC 앱 데이터 폴더(AiSubscriptions). claudeDirs: 계정판이 연결한 Claude 계정 설정 폴더들(함수 — 그때그때 읽는다).
// 저장 파일(token-usage.json): files[열쇠] = { service, path, mode, size, mtime, offset, agg, alt?, rec?, st?, ids?(Claude 응답 지문), unconfirmed?(구판과 겹칠 수 있는 날짜·모델별 수치), gone?(처음 못 본 날) },
//  goneAgg는 못 본 지 40일이 지난 파일들의 집계다. goneUnconfirmed에는 그 파일의 미확정 수치를 따로 모은다.
//  goneClaudeIds는 보관한 Claude 응답 지문을 파일의 마지막 집계 날짜별로 묶는다. claudeIdIndexVersion은 지문 색인의 형식 표식이다.
//  legacyClaudeCells는 지문을 대조할 수 없는 구판의 날짜·모델별 기준 수치다. 대화 본문은 저장하지 않는다.
// liveTiming: 실시간 지켜보기의 시간(시험이 줄여 쓴다) — { lease, settle, maxWait, save }.
const NATIVE_TOKEN_MIN_BYTES = 64 * 1024;
const cachedNativeAuditByPath = new Map();
function loadNativeAudit(loaderPath) {
  const target = loaderPath || (typeof __dirname === 'string' && __dirname ? path.join(__dirname, 'pc-audit-native.cjs') : null);
  if (!target) return false;
  if (cachedNativeAuditByPath.has(target)) return cachedNativeAuditByPath.get(target);
  let loaded = false;
  try {
    loaded = require(target);
  } catch {
    loaded = false;
  }
  cachedNativeAuditByPath.set(target, loaded);
  return loaded;
}

// nativeScanFiles: 네이티브 고속 스캔 훅(Windows 기본: pc-audit-native.cjs scanTokenJsonlAsync, false/null이면 JS readLines 전용).
function createTokenUsage({ root, home, env = process.env, now = () => Date.now(), claudeDirs = () => [], onChange = () => {}, epoch = Date.now(), liveTiming = {}, nativeScanFiles = undefined, nativeLoaderPath = null } = {}) {
  if (!root) throw new TypeError('root is required');
  home = home || env.USERPROFILE || env.HOME || '';
  const file = path.join(root, 'token-usage.json');
  const timing = { lease: LIVE_LEASE, settle: LIVE_SETTLE, maxWait: LIVE_MAX_WAIT, save: LIVE_SAVE, ownersIdle: OWNERS_IDLE_RELEASE_MS, ...liveTiming };
  const nativeScan = typeof nativeScanFiles === 'function'
    ? nativeScanFiles
    : (nativeScanFiles === false || nativeScanFiles === null)
      ? null
      : (jobs, opts) => {
          const mod = loadNativeAudit(nativeLoaderPath);
          if (!mod || typeof mod.scanTokenJsonlAsync !== 'function' || !mod.isNativeEnabled?.(env)) {
            return Promise.resolve(null);
          }
          return mod.scanTokenJsonlAsync(jobs, { env, timeoutMs: 60000, ...opts });
        };
  // dataRev: 화면 판의 집계(파일 · goneAgg · goneUnconfirmed · legacyClaudeCells)가 바뀔 때마다 는다. aggCache는 그 회차 · 날짜의 집계다
  let dataRev = 0, aggCache = null, ownersTimer = null, ownersBuilds = 0, aggBuilds = 0;
  const touch = () => { dataRev++; aggCache = null; };
  let data = null, scanning = null, progress = null, lastError = null, stopping = false, disabling = false, stateSeq = 0;
  // 진행 중인 네이티브 스캔에 취소 신호를 즉시 전달한다(setEnabled(false)/dispose 대기 제거).
  const activeAborts = new Set();
  const abortActiveScans = () => { for (const ac of activeAborts) { try { ac.abort(); } catch { /* 이미 취소됨 */ } } activeAborts.clear(); };
  function raceNativeWithSignal(promise, signal) {
    const safePromise = Promise.resolve(promise).catch(() => null);
    if (!signal) return safePromise;
    if (signal.aborted) return Promise.reject(stoppedError());
    return new Promise((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        reject(stoppedError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      safePromise.then(value => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      });
    });
  }
  // tracker: 알림 모으기(지켜보기 · 바뀐 파일 목록 · 실시간 동안의 응답 id 주인표), liveUntil: 화면이 실시간을 부탁한 기한,
  // flushing: 목록의 파일을 읽는 중의 약속, liveAt: 실시간으로 마지막으로 더한 때.
  let tracker = null, liveUntil = 0, flushing = null, liveAt = null, saveTimer = null, enabling = Promise.resolve();
  const dirsNow = () => { try { return claudeDirs() || []; } catch { return []; } };
  const empty = () => ({ enabled: false, scannedAt: null, enabledAt: null, files: {}, goneAgg: {}, claudeIdIndexVersion: 1, goneClaudeIds: {}, legacyClaudeCells: {}, goneUnconfirmed: {}, tools: {}, failed: 0 });

  function load() {
    if (data) return data;
    try {
      const o = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (o?.schemaVersion === SCHEMA && o.files && typeof o.files === 'object') {
        // 이미 파일 정보가 지워진 구판에는 어떤 응답을 셌는지 알 근거가 없다.
        // 원래 숫자를 보존하고, 같은 날짜·모델에서 새로 읽은 응답만 확인 대기로 둔다.
        const legacyClaudeCells = { ...(o.legacyClaudeCells || {}) };
        const goneClaudeIds = {};
        const archive = o.goneClaudeIds;
        const validArchive = archive && typeof archive === 'object' && !Array.isArray(archive);
        let unknownThrough = '', lastIndexedDay = '';
        if (validArchive) {
          for (const [day, chunks] of Object.entries(archive)) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(chunks) || !chunks.length ||
                !chunks.every(ids => typeof ids === 'string' && ids.length > 0 && ids.length % 4 === 0 &&
                  Buffer.byteLength(ids, 'base64') % 8 === 0 && !/[^A-Za-z0-9+/=]/.test(ids))) {
              const lastDay = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '9999-12-31';
              if (lastDay > unknownThrough) unknownThrough = lastDay;
              continue;
            }
            goneClaudeIds[day] = chunks;
            if (day > lastIndexedDay) lastIndexedDay = day;
          }
        }
        for (const [cell, totals] of Object.entries(o.goneAgg || {})) {
          if (!cell.slice(11).startsWith('claude|')) continue;
          const day = cell.slice(0, 10);
          const old = legacyClaudeCells[cell];
          // 유효한 묶음은 그 마지막 날까지만 증거가 된다. 지문이 하나도 없으면 어떤 보관분도 대조할 수 없다.
          // 표식이 없는 저장물은 뒤 날짜의 지문만으로 앞 날짜의 보관분을 확정할 수 없다.
          if (!Array.isArray(old) && (o.claudeIdIndexVersion !== 1 || old || day <= unknownThrough || day > lastIndexedDay)) {
            legacyClaudeCells[cell] = totals.slice();
          }
        }
        data = { ...empty(), enabled: o.enabled === true, scannedAt: Number(o.scannedAt) || null, enabledAt: Number(o.enabledAt) || null, files: o.files, goneAgg: o.goneAgg || {}, goneClaudeIds, legacyClaudeCells, goneUnconfirmed: o.goneUnconfirmed || {}, tools: o.tools || {}, failed: Number(o.failed) || 0 };
      }
      // 옛 판(schema 1)의 숫자는 Codex를 덜 세고 Claude를 겹쳐 셌다 — 켠 상태만 잇고 처음부터 다시 센다.
      else if (o?.enabled === true) data = { ...empty(), enabled: true, enabledAt: Number(o.enabledAt) || null };
    } catch { /* 처음 */ }
    if (!data) data = empty();
    // 저장하다 앱이 꺼져 남은 임시 파일을 치운다.
    try { for (const n of fs.readdirSync(root)) if (n.startsWith('token-usage.json.') && n.endsWith('.tmp')) fs.rmSync(path.join(root, n), { force: true }); } catch { /* 폴더 없음 */ }
    return data;
  }
  // 저장은 바뀐 것이 있을 때만, 비동기로(직렬화만 그 자리에서). 같은 때 두 번 쓰지 않게 차례로.
  // 앞 저장이 쓰는 중에 여러 번 부르면 아직 시작하지 않은 저장 하나로 합친다(큰 저장 파일을 매번 직렬화하지 않게 — 트랙 2).
  // 직렬화는 그 저장이 시작할 때 그 때의 숫자로 한다.
  let saving = Promise.resolve(), saveSeq = 0, queuedSave = null;
  function persist() {
    if (stopping || disabling) return Promise.resolve();
    if (queuedSave) return queuedSave;
    const run = saving.catch(() => {}).then(async () => {
      queuedSave = null;
      if (stopping || disabling) return;
      const text = JSON.stringify({ schemaVersion: SCHEMA, kind: 'synk-token-usage', ...load() });
      const tmp = `${file}.${process.pid}.${++saveSeq}.tmp`;
      await fsp.mkdir(root, { recursive: true });
      if (stopping || disabling) return;
      await fsp.writeFile(tmp, text);
      if (stopping || disabling) { try { await fsp.rm(tmp, { force: true }); } catch {} return; }
      await fsp.rename(tmp, file);
    });
    queuedSave = run; saving = run;
    return run;
  }

  // 통계가 남은 응답의 숫자 지문으로, 복원된 사본을 두 번 세지 않는다.
  function collectOwners(d) {
    ownersBuilds++;
    const owners = new Map();
    for (const chunks of Object.values(d.goneClaudeIds)) {
      for (const ids of chunks) forEachId(ids, hash => owners.set(hash, null));
    }
    for (const [key, f] of Object.entries(d.files)) {
      if (f.ids) forEachId(f.ids, hash => owners.set(hash, key));
    }
    return owners;
  }

  // 못 본 지 40일이 지난 파일은 집계와 Claude 지문을 옮긴 뒤 개별 항목을 지운다.
  // 400일 기준일보다 오래된 집계는 날짜별로, 지문 묶음은 그 파일의 마지막 집계 날짜를 기준으로 지운다.
  function prune(d, at) {
    const oldest = dayKey(at - KEEP_DAYS * DAY), goneBefore = dayKey(at - GONE_KEEP);
    let n = 0;
    for (const [key, f] of Object.entries(d.files)) {
      if (f.gone && f.gone < goneBefore) {
        for (const agg of fileAggs(f)) mergeAgg(d.goneAgg, agg);
        if (f.unconfirmed) mergeAgg(d.goneUnconfirmed, f.unconfirmed);
        if (f.service === 'claude' && f.ids) {
          const dates = [...Object.keys(f.agg || {}), ...Object.keys(f.unconfirmed || {})].map(cell => cell.slice(0, 10));
          const latest = dates.reduce((last, day) => day > last ? day : last, '');
          if (latest >= oldest) (d.goneClaudeIds[latest] ||= []).push(f.ids);
        }
        delete d.files[key];
        n++;
        continue;
      }
      for (const agg of [f.agg, f.alt, f.unconfirmed]) for (const k of Object.keys(agg || {})) if (k.slice(0, 10) < oldest) { delete agg[k]; n++; }
    }
    for (const day of Object.keys(d.goneClaudeIds)) if (day < oldest) { delete d.goneClaudeIds[day]; n++; }
    for (const bucket of [d.goneAgg, d.legacyClaudeCells, d.goneUnconfirmed]) {
      for (const k of Object.keys(bucket)) if (k.slice(0, 10) < oldest) { delete bucket[k]; n++; }
    }
    if (n) touch();
    return n;
  }

  // 파일 하나. owners: 이번 회차의 Claude 응답 id 수 → 그것을 센 파일 열쇠(파일을 가로질러 한 번만 세기).
  async function scanFile(job, stat, d, owners, claimed, signal = null) {
    const { service, src, name, key } = job, mode = src.mode(name);
    const prev = d.files[key];
    const same = prev && prev.service === service && prev.size === stat.size && prev.mtime === stat.mtimeMs;
    if (same) {
      const returned = !!prev.gone;
      prev.path = name;
      if (returned) { delete prev.gone; touch(); }
      return returned;
    }
    if (mode === 'whole') {
      const text = await fsp.readFile(name, 'utf8');
      const agg = {};
      // Grok은 회차 한 줄에 응답 여럿(modelCalls)이 모여 있다 — 응답 수는 그만큼 센다.
      for (const use of src.parse(text)) if (Number.isFinite(use.t)) addUse(agg, service, { ...use, n: Math.max(1, count(use.calls)) });
      d.files[key] = { service, path: name, mode, size: stat.size, mtime: stat.mtimeMs, agg };
      touch();
      return true;
    }
    // 줄 파일: 앞 회차에 읽은 자리에서 잇는다. 파일이 줄었거나(새로 쓴 파일) 압축본으로 바뀌었으면 처음부터.
    // 이번에 읽은 몫은 따로 모아 끝까지 읽은 뒤에만 합친다 — 읽다 멈춘 파일(잠김 · 지워짐)의 앞부분이 다음 회차에 두 번 세지지 않게.
    const known = !!prev && prev.service === service;
    const resume = known && mode === 'lines' && prev.mode !== 'zst' && stat.size >= (prev.offset || 0);
    // Claude 파일이 줄었거나 바뀌었으면 앞에서 센 숫자와 응답 id는 그대로 두고 처음부터 읽으며 새 응답만 더한다.
    // 제 응답 id를 놓아주면 같은 응답을 가진 다른 파일(바뀌지 않아 다시 읽히지 않는다)의 몫이 빠진다.
    const keep = known && !resume && !!src.ids;
    const f = resume || keep ? prev : { service, offset: 0, agg: {}, st: {} };
    const ownIds = src.ids && known ? unpackIds(prev.ids) : [];
    const recent = Array.isArray(f.st?.recent) ? f.st.recent.filter(r => r && typeof r.id === 'string').slice(-RECENT_IDS).map(({ ci, ...r }) => r) : [];
    const st = { recent, seen: new Map(), model: f.st?.model || null, total: Number.isFinite(f.st?.total) ? f.st.total : null, prev: f.st?.prev || null, rec: !!f.rec, owners: src.ids ? owners : null, claimed: src.ids ? claimed : null, file: key, mine: [] };
    if (src.ids && Object.keys(d.legacyClaudeCells).length) {
      st.legacyCells = d.legacyClaudeCells;
      for (const entry of recent) {
        if (typeof entry.legacyOverlap === 'boolean') continue;
        const cell = dayKey(entry.t) + '|claude|' + entry.model;
        // 구판에는 이 응답이 보류됐는지 표시하지 않았다. 같은 파일·날짜·모델에 보류가 있었다면 증가분도 확인 대기로 둔다.
        entry.legacyOverlap = Boolean(f.unconfirmed?.[cell]);
      }
    }
    const add = {}, alt = {}, confirmed = {};
    // Codex: 응답 기록(token_usage_record)이 한 번 나온 뒤의 token_count 사건은 같은 응답을 또 적은 것이라 세지 않는다
    // (새 판은 응답마다 기록을 먼저, 사건을 뒤에 적는다 — 11-15 이 PC 기록).
    const onLine = line => { const use = src.parse(line, st); if (!use || !Number.isFinite(use.t)) return; if (use.alt && st.rec) return; addUse(use.knownResponse ? confirmed : use.alt ? alt : add, service, use); };
    let offset;
    const stop = () => stopping;
    const startOffset = resume ? f.offset || 0 : 0;
    const canTryNative = Boolean(
      nativeScan &&
      mode === 'lines' &&
      (service === 'claude' || service === 'gpt') &&
      (stat.size - startOffset) >= NATIVE_TOKEN_MIN_BYTES
    );
    let usedNative = false;
    try {
      if (mode === 'zst') {
        await readZstLines(name, onLine, stop);
        offset = stat.size;
      } else {
        if (canTryNative) {
          if (stop() || signal?.aborted) throw stoppedError();
          const jobPayload = service === 'gpt'
            ? { path: name, root: src.dir, service, offset: startOffset, size: stat.size, model: st.model, total: st.total, prev: st.prev, rec: st.rec }
            : { path: name, root: src.dir, service, offset: startOffset, size: stat.size };
          let batch = null;
          try { batch = await raceNativeWithSignal(nativeScan([jobPayload], { signal }), signal); } catch (err) {
            if (err?.code === 'STOPPED') throw err;
            batch = null;
          }
          if (stop() || signal?.aborted) throw stoppedError();
          const item = Array.isArray(batch) ? batch[0] : null;
          if (item && item.ok === false && (item.error === 'reparse-path' || item.error === 'non-regular-file' || item.error === 'outside-root')) {
            throw reparseRejectedError(item.error);
          }
          if (item && item.ok === false && item.error === 'truncated-eof') {
            throw Object.assign(new Error('truncated-eof'), { code: 'FILE_CHANGED' });
          }
          if (
            item &&
            item.ok === true &&
            Array.isArray(item.events) &&
            Number.isSafeInteger(item.offset) &&
            item.offset >= startOffset &&
            item.offset <= stat.size &&
            (service === 'claude' || item.state)
          ) {
            if (service === 'claude') {
              for (const ev of item.events) {
                const t = Number.isFinite(ev.t) ? ev.t : (typeof ev.ts === 'string' ? Date.parse(ev.ts) : NaN);
                const model = cleanModel(ev.model);
                if (!Number.isFinite(t) || !model || model === '<synthetic>') continue;
                const use = applyClaudeUse(
                  { t, model, in: count(ev.in), out: count(ev.out), cr: count(ev.cr), cw: count(ev.cw), rs: count(ev.rs) },
                  typeof ev.id === 'string' ? ev.id : null,
                  ev.h,
                  st,
                );
                if (use && Number.isFinite(use.t)) addUse(use.knownResponse ? confirmed : add, service, use);
              }
            } else {
              for (const ev of item.events) {
                const t = Number.isFinite(ev.t) ? ev.t : (typeof ev.ts === 'string' ? Date.parse(ev.ts) : NaN);
                if (!Number.isFinite(t)) continue;
                const model = cleanModel(ev.model) || '?';
                addUse(ev.alt ? alt : add, service, {
                  t,
                  model,
                  in: count(ev.in),
                  out: count(ev.out),
                  cr: count(ev.cr),
                  cw: count(ev.cw),
                  rs: count(ev.rs),
                });
              }
              st.model = typeof item.state.model === 'string' ? (cleanModel(item.state.model) || null) : null;
              st.total = Number.isFinite(item.state.total) ? item.state.total : null;
              st.prev = item.state.prev && typeof item.state.prev === 'object' ? item.state.prev : null;
              st.rec = Boolean(item.state.rec);
            }
            offset = item.offset;
            usedNative = true;
          }
        }
        if (!usedNative) {
          if (stop() || signal?.aborted) throw stoppedError();
          const freshStat = await safeRegularFileStat(name, src.dir, src.baseDir);
          if (
            freshStat.size < startOffset ||
            freshStat.size < stat.size ||
            (freshStat.size === stat.size && freshStat.mtimeMs !== stat.mtimeMs) ||
            (Number.isFinite(stat.ino) && freshStat.ino !== stat.ino)
          ) {
            throw Object.assign(new Error('file-changed'), { code: 'FILE_CHANGED' });
          }
          offset = await readLines(name, startOffset, stat.size, onLine, stop, { strictEnd: true, expectedStat: stat });
        }
      }
    } catch (error) { for (const h of st.mine) if (owners.get(h) === key) owners.delete(h); throw error; }
    if (service === 'claude') {
      for (const [cell, values] of Object.entries(add)) {
        if (!d.legacyClaudeCells[cell]) continue;
        mergeAgg(f.unconfirmed || (f.unconfirmed = {}), { [cell]: values });
        delete add[cell];
      }
    }
    mergeAgg(f.agg, add);
    mergeAgg(f.agg, confirmed);
    if (Object.keys(alt).length) mergeAgg(f.alt || (f.alt = {}), alt);
    if (st.rec) f.rec = true;
    if (src.ids) f.ids = packIds([...ownIds, ...st.mine]);
    Object.assign(f, { service, path: name, mode, offset, size: stat.size, mtime: stat.mtimeMs });
    delete f.gone;
    // 이어 읽기에 필요한 것만 남긴다: Claude는 마지막 응답 몇 개(사흘 안에 바뀐 파일만), Codex는 지금 모델과 앞 누적값.
    f.st = service === 'claude' ? (now() - stat.mtimeMs < RECENT_FRESH ? { recent: st.recent.map(({ ci, ...r }) => r) } : {}) : { model: st.model, total: st.total, prev: st.prev };
    d.files[key] = f;
    touch();
    return true;
  }

  async function runScan() {
    const d = load();
    if (!d.enabled) return publicState();
    // 알림 모으기를 훑기 전에 연다 — 이 뒤 바뀐 파일은 목록에 모이고, 그 앞은 이 훑기가 센다. 앞서 모인 목록은 이 훑기가 다 읽으니 비운다.
    startTracking().dirty.clear();
    const roots = sourceRoots({ home, env, claudeDirs: dirsNow() });
    const tools = {}, byKey = new Map();
    const stopEnum = () => stopping;
    for (const service of SERVICES) {
      if (stopping) break;
      for (const src of roots[service]) {
        if (stopping) break;
        for (const name of await listFiles(src.dir, src.match, 200000, src.baseDir, stopEnum)) {
          const key = src.key(name), was = byKey.get(key);
          // 같은 Codex 세션이 두 곳(옮기는 중 · 압축 전후)에 있으면 이어 읽을 수 있는 압축 안 된 쪽 하나만 센다.
          if (was && !(/\.zst$/i.test(was.name) && !/\.zst$/i.test(name))) continue;
          if (!was) tools[service] = (tools[service] || 0) + 1;
          byKey.set(key, { service, src, name, key });
        }
      }
    }
    if (stopping) { progress = null; return publicState(); }
    const jobs = [...byKey.values()];
    // 찾은 파일 수는 세기 전에 판에 올린다 — 처음 세는 몇 분 동안 화면이 「기록을 찾지 못했어요」로 읽지 않게(검수 지적).
    const tools2 = { ...Object.fromEntries(SERVICES.map(s => [s, tools[s] || 0])), agy: fs.existsSync(roots.unreadable.agy) };
    const toolsBefore = JSON.stringify(d.tools);
    d.tools = tools2;
    progress = { done: 0, total: jobs.length };
    onChange(publicState());
    // 응답 id 주인표는 세는 동안에만 메모리에 둔다(이 PC 55만 개쯤).
    const owners = collectOwners(d), claimed = claimStore();
    // 파일 여럿을 함께 읽는다. 조금씩 이어 쓴 기록 파일은 디스크에 조각나 있어, 한 파일씩 읽으면 디스크를 기다리는 시간이 대부분이었다(11-15 이 PC: CPU 16% · 초당 102MB, 6개씩 316MB).
    // 다 읽은 파일은 1분마다 저장해 둔다 — 첫 세기 중에 앱을 꺼도 다음에 그 파일들은 건너뛴다.
    let next = 0, changed = 0, failed = 0, lastTick = Date.now(), lastSave = Date.now();
    const scanAbort = new AbortController();
    activeAborts.add(scanAbort);
    const worker = async () => {
      while (next < jobs.length && !stopping) {
        const job = jobs[next++];
        // 끄는 중에 버린 파일은 읽지 못한 파일로 세지 않는다.
        try { const stat = await safeRegularFileStat(job.name, job.src.dir, job.src.baseDir); if (await scanFile(job, stat, d, owners, claimed, scanAbort.signal)) changed++; } catch (err) { if (!stopping && err?.code !== 'REPARSE_REJECTED') failed++; }
        progress.done++;
        // 화면의 진행 수는 0.5초에 한 번만 알린다(끄는 중이면 중간 저장·알림을 띄우지 않는다).
        if (!stopping && !disabling && Date.now() - lastTick > 500) { lastTick = Date.now(); onChange(publicState()); }
        if (!stopping && !disabling && changed && Date.now() - lastSave > 60e3) { lastSave = Date.now(); persist().catch(() => {}); }
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));
    } finally {
      activeAborts.delete(scanAbort);
    }
    if (stopping) { progress = null; return publicState(); }
    // 이번에 못 본 파일은 첫 누락일을 적고 이어 읽기용 마지막 응답을 비운다. 40일 동안 읽은 자리를 보존한다.
    const today = dayKey(now());
    for (const [key, f] of Object.entries(d.files)) if (!byKey.has(key) && !f.gone) { f.gone = today; if (f.st?.recent) delete f.st.recent; changed++; touch(); }
    if (JSON.stringify(tools2) !== toolsBefore || failed !== d.failed) changed++;
    d.scannedAt = now();
    d.failed = failed;
    changed += prune(d, d.scannedAt);
    progress = null;
    // 실시간이면 이 회차의 응답 id 주인표를 넘겨준다(저장 파일에서 다시 만들지 않게). 아니면 남아 있던 옛 표를 버린다 —
    // 이 회차가 새로 센 응답이 옛 표에 없어, 다음 실시간에 그 응답의 사본을 한 번 더 셌다(최종 검수 지적).
    if (tracker) tracker.owners = isLive() ? owners : null;
    // 바뀐 것이 없으면 저장하지 않는다(마지막으로 센 때는 다음 저장 때 함께 남는다).
    try { if (changed) await persist(); lastError = null; } catch { lastError = 'SAVE_FAILED'; }
    // 돌려주는 판은 다 센 뒤의 것이다(약속이 풀리기 전이라 scanning이 아직 서 있어도 「세는 중」으로 내지 않는다).
    return { ...publicState(), scanning: false, changed, failed };
  }

  // force가 아니면 마지막으로 센 지 maxAge가 지났을 때만 센다. 세는 중이면 그 약속을 돌려준다.
  // 알림을 모으는 중에는 바뀐 파일이 목록에 있으니, 다 훑는 세기는 놓친 알림을 메우는 만큼만(15분) 한다.
  function scan({ force = false, maxAge = 5 * 60e3 } = {}) {
    const d = load();
    if (!d.enabled || disabling) return Promise.resolve(publicState());
    if (scanning) return scanning;
    const age = tracker ? Math.max(maxAge, LIVE_SAFETY) : maxAge;
    if (!force && d.scannedAt && now() - d.scannedAt < age) return Promise.resolve(publicState());
    // 알림 온 파일을 읽는 중이면 그것이 끝난 뒤에 훑는다(같은 파일을 두 곳에서 이어 읽어 두 번 더하지 않게).
    scanning = Promise.resolve(flushing).then(() => runScan()).catch(() => { lastError = 'SCAN_FAILED'; progress = null; return publicState(); }).finally(() => { scanning = null; onChange(publicState()); if (tracker?.dirty.size && isLive()) settleLive(tracker); });
    onChange(publicState());
    return scanning;
  }

  /* ---------- 실시간 지켜보기 ---------- */
  // 둘로 나눈다(11-16 검수 지적: 창을 내렸다 올리면 그 사이 바뀐 기록을 15분 동안 읽지 않았고, 나중에 생긴 기록 폴더는 지켜보지 않았다).
  //  · 알림 모으기(tracker): 다 훑는 세기가 시작할 때 열고, 켜 둔 동안 계속 둔다. 기록 폴더마다 운영체제의 지켜보기 하나(fs.watch recursive)와 바뀐 파일 목록뿐이다.
  //    세기가 그 앞을 세고 그 뒤 바뀐 파일은 모두 목록에 모이므로, 목록만 읽으면 숫자가 빠지지 않는다. 30초마다 없던 기록 폴더를 다시 찾아 연다.
  //  · 실시간(live): 화면이 1분마다 live(true)로 부탁하는 동안(3분 동안 부탁이 없으면 내린다)만 목록을 곧바로 읽어(scanFile과 같은 길) 판을 알린다.
  //    응답 id 주인표(이 PC 56만 개 · 40MB)는 실시간 동안만 든다. 화면을 닫은 동안 모인 목록은 다시 열 때 곧바로 읽는다.
  const isLive = () => liveUntil > Date.now();
  function live(on) {
    const d = load();
    if (on !== true || !d.enabled || disabling) {
      if (liveUntil) { liveUntil = 0; if (tracker) releaseOwnersSoon(tracker); onChange(publicState()); }
      return publicState();
    }
    const was = isLive();
    liveUntil = Date.now() + timing.lease;
    // 실시간을 다시 켤 때 유휴 해제 전이면 남은 주인표를 그대로 쓴다. 단, 다 훑는 세기(runScan)가
    // 도는 중에 실시간으로 돌아온 경우 옛 표가 실패/중단 뒤 남지 않도록 지금 비워 둔다(성공 시 runScan 끝에서 새 표로 교체).
    if (!was) {
      clearOwnersTimer();
      if (scanning && tracker) tracker.owners = null;
    }
    // 이 일꾼에서 아직 다 훑지 않았으면(알림 모으기가 없으면) 지금 훑는다 — 훑기가 시작할 때 알림 모으기를 연다.
    if (!tracker) void scan({ force: true });
    else if (tracker.dirty.size) settleLive(tracker);
    if (!was) onChange(publicState());
    return publicState();
  }
  function startTracking() {
    if (tracker) return tracker;
    // ids: 지켜보기를 열 때 그 폴더의 파일 번호(지워졌다 다시 생긴 폴더를 알아본다).
    const T = { watchers: new Map(), ids: new Map(), dirty: new Map(), timer: null, firstAt: 0, owners: null, check: null };
    tracker = T;
    attachRoots(T, false);
    T.check = setInterval(() => tick(T), Math.max(20, Math.min(30e3, Math.round(timing.lease / 3))));
    T.check.unref?.();
    return T;
  }
  // 기록 폴더마다 지켜보기를 연다. 나중에 연 폴더(처음 쓰는 도구 · 새로 연결한 Claude 계정 · 지워졌다 다시 생긴 폴더)는
  // 그 폴더의 기록 파일을 모두 목록에 넣는다 — 열기 전에 적힌 응답을 놓치지 않게(이미 센 파일은 크기와 수정 시각이 같아 열지 않는다).
  function attachRoots(T, late) {
    const roots = sourceRoots({ home, env, claudeDirs: dirsNow() });
    for (const service of SERVICES) for (const src of roots[service]) {
      if (T.watchers.has(src.dir)) continue;
      if (!hasNoReparseAncestorsSync(src.dir, src.baseDir)) continue;
      let w;
      try {
        w = fs.watch(src.dir, { recursive: true, persistent: false }, (type, rel) => {
          // Windows: 지켜보던 폴더가 지워지면 그 폴더 경로(절대 경로)로 「rename」 알림이 끝없이 와 일꾼이 쉬지 못한다(11-16 이 PC: 6초에 64MB).
          // 계정판에서 Claude 계정을 지우면 그 폴더가 지워진다. 그 표시가 보이면 바로 닫고, 다시 생기면 30초 확인에서 연다.
          if (type === 'rename' && rel && (path.isAbsolute(String(rel)) || !fs.existsSync(src.dir))) return void drop(T, src.dir, w);
          if (rel) noticed(T, service, src, String(rel));
        });
      } catch { continue; } // 아직 없는 폴더
      w.on('error', () => drop(T, src.dir, w));
      T.watchers.set(src.dir, w); T.ids.set(src.dir, folderId(src.dir));
      if (late) void listFiles(src.dir, src.match, 200000, src.baseDir).then(names => { for (const name of names) noticed(T, service, src, path.relative(src.dir, name)); }, () => {});
    }
  }
  function folderId(dir) { try { const st = fs.statSync(dir); return st.isDirectory() ? `${st.ino}:${st.birthtimeMs}` : null; } catch { return null; } }
  function drop(T, dir, w) {
    try { w.close(); } catch { /* 이미 닫힘 */ }
    if (T.watchers.get(dir) === w) { T.watchers.delete(dir); T.ids.delete(dir); }
  }
  function tick(T) {
    if (tracker !== T) return;
    // 지켜보는 폴더가 없어졌거나 같은 이름으로 새로 생겼으면(파일 번호가 다르면) 옛 지켜보기를 닫는다 — 지워질 때의 알림을 놓쳐도(바쁠 때)
    // 옛 폴더를 쥔 채 새 폴더의 알림을 영영 못 받지 않게. 아래 attachRoots가 다시 열고 안의 파일을 목록에 넣는다.
    for (const [dir, w] of [...T.watchers]) if (folderId(dir) !== T.ids.get(dir)) drop(T, dir, w);
    attachRoots(T, true);
    // 화면의 부탁이 끊기면 실시간만 내린다(알림은 계속 모은다).
    if (liveUntil && !isLive()) { liveUntil = 0; releaseOwnersSoon(T); onChange(publicState()); }
  }
  function stopTracking() {
    const T = tracker;
    if (!T) return false;
    tracker = null;
    clearTimeout(T.timer); clearInterval(T.check);
    for (const w of T.watchers.values()) { try { w.close(); } catch { /* 이미 닫힘 */ } }
    T.watchers.clear(); T.ids.clear(); T.dirty.clear(); T.owners = null; clearOwnersTimer();
    return true;
  }
  function clearOwnersTimer() { clearTimeout(ownersTimer); ownersTimer = null; }
  // 실시간이 내려가면 주인표를 2분 뒤에 놓는다. 그 안에 실시간이 다시 켜지면 live(true)가 타이머를 거둔다
  function releaseOwnersSoon(T) {
    clearOwnersTimer();
    if (!T.owners) return;
    ownersTimer = setTimeout(() => { ownersTimer = null; if (tracker === T && !isLive()) T.owners = null; }, timing.ownersIdle);
    ownersTimer.unref?.();
  }
  // 알림: 기록 파일이면 목록에 넣고, 실시간이면 알림이 멎은 뒤(또는 1.5초마다) 읽는다.
  function noticed(T, service, src, rel) {
    if (tracker !== T) return;
    const name = path.join(src.dir, rel);
    if (!src.match(path.basename(name), rel)) return;
    const key = src.key(name);
    T.dirty.set(key, { service, src, name, key });
    if (isLive()) settleLive(T);
  }
  function settleLive(T) {
    if (!T.firstAt) T.firstAt = Date.now();
    clearTimeout(T.timer);
    T.timer = setTimeout(() => flushLive(T), Math.max(0, Math.min(timing.settle, T.firstAt + timing.maxWait - Date.now())));
    T.timer.unref?.();
  }
  function flushLive(T) {
    if (tracker !== T) return;
    T.timer = null;
    if (!isLive()) { T.firstAt = 0; return; } // 화면이 닫혔다 — 목록은 다시 열 때 읽는다.
    // 다 훑는 세기나 앞 읽기가 도는 중이면 그것이 끝난 뒤에 읽는다(끝날 때 다시 부른다).
    if (scanning || flushing) return;
    const d = load();
    if (!d.enabled || disabling || !T.dirty.size) return;
    T.firstAt = 0;
    const jobs = [...T.dirty.values()];
    T.dirty.clear();
    flushing = (async () => {
      // 응답 id 주인표: 실시간을 켠 뒤 처음 읽을 때 저장 파일에서 한 번 만든다. 다 훑는 세기가 끝나면 그 회차의 표로 바뀐다.
      if (!T.owners) T.owners = collectOwners(d);
      const owners = T.owners, claimed = claimStore();
      const liveAbort = new AbortController();
      activeAborts.add(liveAbort);
      let changed = 0;
      try {
        for (const job of jobs) {
          if (stopping || tracker !== T) break;
          let stat = null;
          try {
            stat = await safeRegularFileStat(job.name, job.src.dir, job.src.baseDir);
            const isNew = !d.files[job.key];
            if (await scanFile(job, stat, d, owners, claimed, liveAbort.signal)) { changed++; if (isNew) d.tools[job.service] = (d.tools[job.service] || 0) + 1; }
          } catch (err) {
            if (err?.code === 'REPARSE_REJECTED') continue;
            // 파일은 있는데 읽기만 실패했으면(다른 프로그램이 잠깐 잡음 · 백신 검사) 목록에 되돌려 두 번까지 다시 읽는다 —
            // 세션의 마지막 응답이면 다음 알림이 오지 않아 15분 세기까지 빠져 있었다(최종 검수 지적). 지워진 파일은 다시 세기가 다룬다.
            const tries = (job.tries || 0) + 1;
            if (stat && tries <= 2 && !stopping && !T.dirty.has(job.key)) T.dirty.set(job.key, { ...job, tries });
          }
        }
      } finally {
        activeAborts.delete(liveAbort);
      }
      if (changed && !stopping) { liveAt = now(); saveSoon(); onChange(publicState()); }
    })().catch(() => {}).finally(() => { flushing = null; if (tracker?.dirty.size && isLive()) settleLive(tracker); });
  }
  // 실시간으로 더한 숫자는 30초에 한 번 저장한다.
  function saveSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; if (load().enabled && !disabling) persist().catch(() => { /* 다음 저장이나 다시 세기에서 */ }); }, timing.save);
    saveTimer.unref?.();
  }

  // 화면에 넘길 판: 최근 SHOW_DAYS일의 날짜 · 도구 · 모델 칸(파일을 가로질러 합친 것).
  function usageSnapshot(d, at = now(), files = Object.values(d.files)) {
    const from = dayKey(at - (SHOW_DAYS - 1) * DAY), merged = {}, pending = {}, ranges = [];
    // 구판이 잃은 지문은 복구할 수 없다. 당시 합계와 복원분 중 큰 쪽까지는 둘이 전부 겹쳐도 확실하다.
    // 확정된 현역 파일과 이후에 쌓인 보관분은 이 두 집합 밖이므로 범위의 양 끝에 그대로 더한다.
    const take = agg => {
      for (const [key, cell] of Object.entries(agg)) {
        if (key.slice(0, 10) >= from || d.legacyClaudeCells[key]) mergeCell(merged, key, cell);
      }
    };
    take(d.goneAgg);
    mergeAgg(pending, d.goneUnconfirmed);
    for (const f of files) {
      for (const agg of fileAggs(f)) take(agg);
      if (f.unconfirmed) mergeAgg(pending, f.unconfirmed);
    }
    for (const [key, candidate] of Object.entries(pending)) {
      const archive = d.legacyClaudeCells[key], current = merged[key];
      if (!archive || !current) continue;
      const maximumOutput = current[1] + candidate[1];
      for (let i = 0; i < current.length; i++) current[i] += Math.max(0, candidate[i] - archive[i]);
      ranges.push([key.slice(0, 10), key.slice(18), current[1], maximumOutput]);
    }
    const rows = Object.entries(merged).filter(([key]) => key.slice(0, 10) >= from)
      .map(([key, cell]) => { const [day, service, ...rest] = key.split('|'); return [day, service, rest.join('|'), ...cell]; })
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : b[4] - a[4]));
    ranges.sort((a, b) => b[0].localeCompare(a[0]) || a[1].localeCompare(b[1]));
    return { rows, ranges };
  }
  // 도구마다 가장 이른 기록 날(화면이 「GPT 기록은 n일부터」를 도구마다 말한다).
  function sinceBy(d, files) {
    const first = {};
    const take = agg => { for (const key of Object.keys(agg)) { const day = key.slice(0, 10), service = key.slice(11, key.indexOf('|', 11)); if (!first[service] || day < first[service]) first[service] = day; } };
    for (const f of files) for (const agg of fileAggs(f)) take(agg);
    take(d.goneAgg);
    return first;
  }
  // 판마다 순서 번호를 붙인다(epoch: 이 본체의 세대 — 일꾼은 감싸개가 띄울 때마다 늘리는 번호, 직접 만들면 만든 때 · seq: 판을 낸 차례). 알림과 응답은 화면에 따로 닿아 순서가 바뀔 수 있어
  // 화면이 늦게 온 옛 판(「세는 중」)으로 새 판(다 셈)을 덮지 않게 한다(최종 검수 지적).
  function publicState() {
    const d = load(), order = { epoch, seq: ++stateSeq };
    if (!d.enabled) return { ok: true, enabled: false, ...order };
    // 집계는 파일 · 보관 칸이 바뀌었거나 날짜(보이는 35일의 첫날)가 바뀌었을 때만 다시 센다. 돌려주는 칸은 복사본이라 받는 쪽이 고쳐도 캐시는 그대로다
    const at = now(), day = dayKey(at), from = dayKey(at - (SHOW_DAYS - 1) * DAY);
    let agg = aggCache;
    if (!agg || agg.rev !== dataRev || agg.data !== d || agg.day !== day || agg.from !== from) {
      aggBuilds++;
      const files = Object.values(d.files), by = sinceBy(d, files);
      agg = aggCache = { rev: dataRev, data: d, day, from, by, days: Object.values(by).sort(), snapshot: usageSnapshot(d, at, files) };
    }
    const by = { ...agg.by }, days = agg.days, snapshot = { rows: agg.snapshot.rows.map(row => row.slice()), ranges: agg.snapshot.ranges.map(range => range.slice()) };
    // live: 화면이 실시간을 부탁했고 지켜보는 기록 폴더가 하나라도 있는지(폴더가 하나도 없으면 「실시간」이라 하지 않는다 — 검수 지적),
    // liveAt: 실시간으로 마지막으로 더한 때(화면의 「마지막으로 센 때」는 scannedAt과 이것 중 늦은 것).
    return { ok: true, enabled: true, ...order, scanning: !!scanning || !!progress, progress: progress ? { ...progress } : null, scannedAt: d.scannedAt, enabledAt: d.enabledAt, live: isLive() && tracker?.watchers.size > 0, liveAt, since: days[0] || null, sinceBy: by, tools: { ...d.tools }, failed: d.failed || 0, error: lastError || (snapshot.ranges.length ? 'UNCONFIRMED_LEGACY_USAGE' : null), ...(snapshot.ranges.length ? { legacyRanges: snapshot.ranges } : {}), fields: FIELDS, cells: snapshot.rows };
  }

  // 켜기 · 끄기는 차례로 한다 — 끄는 동안(읽던 파일을 그만 읽기를 기다리는 동안) 온 켜기가 끄기에 묻히지 않게(0.4.93 검수 B1).
  function setEnabled(on) {
    const run = enabling.then(() => setEnabledNow(on));
    enabling = run.catch(() => {});
    return run;
  }
  // 켜기 · 끄기. 끄면 모은 숫자와 읽은 자리를 모두 지운다(다시 켜면 처음부터 다시 센다).
  async function setEnabledNow(on) {
    const d = load();
    if (on === true) {
      if (!d.enabled) { d.enabled = true; d.enabledAt = now(); d.scannedAt = null; try { await persist(); } catch { d.enabled = false; return { ok: false, code: 'SAVE_FAILED' }; } }
      void scan({ force: true });
      return publicState();
    }
    // 세는 중이면 남은 파일을 그만 읽게 하고 끝나기를 기다린 뒤 지운다.
    // 기다리는 동안 1분 · 2분 타이머가 새로 세기를 시작하지 않게, 켜짐을 먼저 내리고 끄는 중 표시를 세운다(검수 지적).
    d.enabled = false;
    disabling = true; stopping = true;
    abortActiveScans();
    // 알림 모으기를 먼저 닫는다(끄는 동안 알림이 새로 읽기를 시작하지 않게). 읽던 파일은 덩이 사이에서 그만 읽는다(stopping).
    stopTracking(); liveUntil = 0;
    clearTimeout(saveTimer); saveTimer = null;
    let removed = false;
    try {
      if (scanning) await scanning.catch(() => {});
      if (flushing) await flushing;
      while (queuedSave) await saving.catch(() => {});
      await saving.catch(() => {});
      // 지우지 못하면(잠김 · 권한) 빈 꺼짐 판으로 덮는다. 그것도 못 하면 실패로 알린다 — 지운 것처럼 말하고 다음 실행에 다시 켜지지 않게(검수 지적).
      try { fs.rmSync(file, { force: true }); removed = true; } catch {
        try { fs.writeFileSync(file, JSON.stringify({ schemaVersion: SCHEMA, kind: 'synk-token-usage', ...empty() })); removed = true; } catch { /* 아래에서 알린다 */ }
      }
      // 둘 다 못 했으면 켜진 채로 둔다(화면도 켜짐 판으로 돌아가 다시 끌 수 있다).
      if (removed) { data = empty(); liveAt = null; touch(); } else d.enabled = true;
    } finally { stopping = false; disabling = false; }
    onChange(publicState());
    return removed ? publicState() : { ok: false, code: 'DELETE_FAILED' };
  }

  return {
    state: publicState,
    scan,
    // 앱이 켜져 있는 동안 뒤에서(본체의 2분 틱): 켜져 있고 마지막으로 센 지 3시간이 지났을 때만.
    auto: () => (load().enabled ? scan({ maxAge: AUTO_EVERY }) : Promise.resolve(publicState())),
    setEnabled,
    // 실시간 지켜보기: 화면이 열려 있는 동안 1분마다 live(true), 떠나면 live(false). 3분 동안 부탁이 없으면 저절로 멈춘다.
    live,
    cells: at => usageSnapshot(load(), at).rows,
    // 성능 시험용 계수(주인표를 만든 횟수 · 화면 집계를 다시 센 횟수 · 지금 주인표를 쥐고 있는지)
    perf: () => ({ ownersBuilds, aggBuilds, ownersHeld: !!tracker?.owners }),
    dispose: () => { stopping = true; abortActiveScans(); stopTracking(); clearOwnersTimer(); liveUntil = 0; clearTimeout(saveTimer); saveTimer = null; },
  };
}

/* ---------- 일꾼 스레드 ---------- */
// 앱(Electron 주 프로세스)은 세기를 일꾼 스레드에서 돌린다. 첫 세기에 큰 기록(이 PC 68GB)을 읽는 동안 쓰레기 치우기(GC)와 저장 직렬화가
// 주 프로세스를 1초 넘게 멈췄다(11-15 이 PC 실측 최대 1.6초 — 창 끌기와 다른 화면의 요청이 그동안 섰다). 일꾼은 제 힙을 따로 가져 주 프로세스는 서지 않는다.
// 일꾼은 이 파일의 소스를 eval로 띄운다 — 앱 묶음(asar) 안의 파일 경로를 일꾼이 열지 않게. 이 파일은 node 내장 모듈만 쓴다.
// 고르기는 같은 createTokenUsage이고, 여기서는 부르기와 알림만 잇는다. claudeDirs는 함수라 넘길 수 없어 부를 때마다 그때 값을 함께 보낸다.
function createTokenUsageWorker({ root, home, env = process.env, claudeDirs = () => [], onChange = () => {} } = {}) {
  if (!root) throw new TypeError('root is required');
  const { Worker } = require('node:worker_threads');
  const source = fs.readFileSync(__filename, 'utf8');
  const file = path.join(root, 'token-usage.json');
  // 켠 적이 없는 회원(저장 파일 없음)에게는 일꾼을 띄우지 않고 꺼짐을 바로 돌려준다(최종 검수 지적 — 계정판을 쓰는 모든 회원이 스레드를 들고 있었다).
  // 순서 번호 0은 일꾼이 낸 어느 판보다 앞이라, 화면이 이미 받은 판을 이 판으로 덮지 않는다.
  const OFF = { ok: true, enabled: false, epoch: 0, seq: 0 };
  const STOPPED = { ok: false, code: 'TOKENS_WORKER_STOPPED' };
  // generation: 일꾼을 띄울 때마다 늘리는 세대 번호 — 판의 epoch로 쓴다(벽시계는 뒤로 갈 수 있다 — 다시 검수 지적).
  let current = null, seq = 0, closed = false, last = null, generation = 0;
  const newer = (a, b) => !b || a.epoch > b.epoch || (a.epoch === b.epoch && a.seq >= b.seq);
  const keep = state => { if (state?.ok && state.epoch && newer(state, last)) last = state; };
  const dirs = () => { try { return (claudeDirs() || []).filter(d => typeof d === 'string'); } catch { return []; } };
  // 일꾼마다 제 기다림 목록을 가진다 — 내린 일꾼이 늦게 끝나도 새 일꾼의 부르기를 건드리지 않게.
  function start() {
    if (current) return current;
    const nativeLoaderPath = typeof __dirname === 'string' && __dirname ? path.join(__dirname, 'pc-audit-native.cjs') : null;
    const run = { worker: new Worker(source, { eval: true, workerData: { synkTokenWorker: true, root, home, env: { ...env }, epoch: ++generation, nativeLoaderPath } }), waits: new Map(), retiring: false };
    run.worker.unref();
    run.worker.on('message', m => {
      // 마지막 판은 더 새 판일 때만 바꾼다(늦게 닿은 「세는 중」 응답이 끝 알림을 덮지 않게 — 다시 검수 지적).
      if (m?.type === 'change') { keep(m.state); try { onChange(m.state); } catch { /* 화면 쪽 실패는 세기와 상관없다 */ } return; }
      keep(m?.result);
      const w = run.waits.get(m?.id);
      if (w) { run.waits.delete(m.id); w(m.result); }
    });
    // 일꾼이 죽으면 기다리던 부르기는 실패로 돌려주고, 다음 부르기에서 새로 띄운다(저장 파일은 다 쓴 뒤에만 바꿔 끼워 앞 판이 남는다).
    run.worker.on('error', () => {});
    run.worker.on('exit', () => {
      for (const w of run.waits.values()) w({ ...STOPPED });
      run.waits.clear();
      if (current !== run) return;
      current = null;
      // 세는 도중 일꾼이 죽으면 화면이 「세는 중」에 머물지 않게 멈춘 판을 알린다(다음 부르기에서 새 일꾼이 저장 파일부터 잇는다).
      // 지켜보던 중이면 「실시간」 표시도 내린다(화면의 다음 부탁이 새 일꾼에서 다시 지켜본다).
      if (!closed && !run.retiring && last?.enabled && (last.scanning || last.live)) { last = { ...last, scanning: false, progress: null, live: false, error: last.scanning ? 'SCAN_FAILED' : last.error, seq: last.seq + 1 }; try { onChange(last); } catch { /* 화면 쪽 실패 */ } }
    });
    current = run;
    return run;
  }
  const call = (method, args) => new Promise(resolve => {
    if (closed) return resolve({ ...STOPPED });
    if (!(method === 'setEnabled' && args === true) && !current && !fs.existsSync(file)) return resolve({ ...OFF });
    const id = ++seq;
    let run;
    try { run = start(); run.waits.set(id, resolve); run.worker.postMessage({ id, method, args, claudeDirs: dirs() }); }
    catch { run?.waits.delete(id); resolve({ ...STOPPED }); }
  });
  // 끈 뒤에는 일꾼을 내린다(저장 파일이 없으니 다시 켤 때까지 띄우지 않는다).
  const retire = () => { const run = current; if (!run) return; current = null; run.retiring = true; void run.worker.terminate(); };
  let want = null; // 마지막으로 부탁받은 켜기(true) · 끄기(false)
  return {
    state: () => call('state'),
    scan: options => call('scan', options),
    auto: () => call('auto'),
    // 끄기가 끝나는 사이 다시 켜 달라는 부탁이 왔거나 일꾼에 다른 부르기가 남아 있으면 일꾼을 내리지 않는다(0.4.93 검수 B1 — 내리면 그 켜기가 풀렸다).
    setEnabled: async on => { want = on === true; const r = await call('setEnabled', want); if (on !== true && r?.ok && want === false && !current?.waits.size) retire(); return r; },
    live: on => call('live', on === true),
    dispose: () => { closed = true; retire(); },
    // 시험용: 일꾼이 세다 죽은 경우를 만든다.
    __crashForTest: () => current?.worker.terminate(),
  };
}

// 일꾼 쪽: 같은 본체를 만들고 부르기를 받아 답한다.
(function workerSide() {
  let wt;
  try { wt = require('node:worker_threads'); } catch { return; }
  if (wt.isMainThread || !wt.workerData?.synkTokenWorker) return;
  const { root, home, env, epoch, nativeLoaderPath } = wt.workerData;
  let dirs = [];
  const usage = createTokenUsage({ root, home, env, epoch, nativeLoaderPath, claudeDirs: () => dirs, onChange: state => wt.parentPort.postMessage({ type: 'change', state }) });
  wt.parentPort.on('message', async m => {
    if (Array.isArray(m?.claudeDirs)) dirs = m.claudeDirs;
    let result;
    try {
      if (m.method === 'state') result = usage.state();
      else if (m.method === 'scan') result = await usage.scan(m.args || {});
      else if (m.method === 'auto') result = await usage.auto();
      else if (m.method === 'setEnabled') result = await usage.setEnabled(m.args === true);
      else if (m.method === 'live') result = usage.live(m.args === true);
      else result = { ok: false, code: 'UNKNOWN_CALL' };
    } catch { result = { ok: false, code: 'SCAN_FAILED' }; }
    wt.parentPort.postMessage({ type: 'reply', id: m.id, result });
  });
})();

module.exports = { createTokenUsage, createTokenUsageWorker, claudeLine, codexLine, grokFile, geminiFile, addUse, dayKey, sourceRoots, readLines, readZstLines, idHash, codexKey, FIELDS, SERVICES };
