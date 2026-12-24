#!/usr/bin/env node
'use strict';
/**
 * 압축 뒤 영상 입구 — Claude Code SessionStart 훅(matcher "compact")이 부른다(11-13).
 *
 * 왜: 영상 세션은 문맥이 자주 압축되는데(11-10~13 영상 세션 21개에서 58번), 압축 뒤 영상 규칙 한 장(synk-video 스킬)을 다시 부른 문맥은 0/58이었다
 *   (tools/영상세션재기.js). AGENTS의 「압축 뒤 또 부른다」는 글만으로는 지켜지지 않았다. 11-13 유호님 「실수한것들이나 검수에서 지적받은부분들 …
 *   반영되고있어 ?」 → 「응, 고쳐」. 그래서 압축이 끝난 바로 그 자리에 하네스가 한 장을 문맥에 넣는다 — 세션이 기억할 필요가 없다.
 *
 * 하는 일: 훅 입력(stdin JSON — source · cwd · transcript_path)을 읽어, SYNK 작업본에서 압축(source "compact")이 났고 그 세션이 기록 끝 24MB 안에서
 *   영상 일을 했으면(영상 낱말이 나오고 편이나 영상 도구를 다섯 번 이상 만졌거나, synk-video 스킬을 불렀으면)
 *   .claude/skills/synk-video/SKILL.md 본문을 additionalContext로 내보낸다. 아니면 아무것도 내지 않는다.
 *   늘 끝 코드 0 — 이 훅 때문에 세션이 멈추지 않는다.
 * 등록: ~/.claude/settings.json hooks.SessionStart [{ matcher: "compact", hooks: [{ type: "command", command: "node <운영 사본>/tools/압축뒤입구.js" }] }]
 *   (텔레그램 승인 훅처럼 운영 사본 파일을 돌린다 — 관문·자동화 한 장). 시험: node --test tests/압축뒤입구.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { 원문작업본 } = require('./lib/공용작업본.js');

const MARK = '〔압축 뒤 영상 입구〕';
const TAIL_BYTES = 24 * 1024 * 1024;   // 세션 기록 끝 24MB만 본다(압축 직전까지의 일)
// 영상 일의 증거는 이 세션이 실제로 부른 도구의 입력(명령 · 파일 경로)에서만 찾는다 — 기록에는 스킬 목록 · 메모 같은 주입 글이 늘 들어 있어
// 그 글의 「synk-video · 시댄스」로 판정하면 거의 모든 세션이 걸린다(11-13 Fable 검수 1 — 세션 60개 가운데 59개)
const VIDEO = /synkbrief_|yuhobuilds_|PULSE_포트폴리오|크레딧내기|드리미나내기|사람움직임[.]py|영상기준[.]js|첫컷검사[.]py|컷연속성검사|최종본검사|꾸러미점검|편집전점검|컷순서[.]json|컷표[.]json|영상지시문|이미지지시문|remotion[\\/]|_master[.]mp4|최종[.]mp4|에펙_조립|마감레일|어도비점검|모션색연속성|영상직시청관문|비트그리드|맞대결심사/;
const BIG_LINE = 300 * 1024;            // 그림이 든 줄 — 도구 입력은 여기에 없다
// VIDEO 낱말이 들었다고 다 영상 일은 아니다. 문서에서 낱말을 찾거나, 글을 고치거나, 커밋만 올린 세션도 압축할 때마다 11KB를 받고 있었다.
// 12-24에 최근 세션 35개를 재니 넣은 460번 가운데 262번이 그랬다. 진짜 콘텐츠 세션은 압축할 때까지 편을 다섯 번 이상 만졌거나(대개 열 번이 넘는다)
// synk-video를 부른 뒤였다. 그래서 낱말이 나온 데 더해, 찾기만 한 것을 빼고 실제로 돌리거나 쓰거나 연 부름이 이만큼은 되어야 넣는다.
const ENOUGH = 5;
// 편 폴더 이름(계정_제목_날짜, 손님 주문은 편_날짜)
const EPISODE = /(?:LAB|SHIFT|synkbrief|yuhobuilds)_[^\s"'`\\/;|&(){}*]{1,80}_20\d{6}|편_20\d{6}/;
// 파일을 열거나 쓴 부름은 편의 파일일 때만 센다. 영상 도구의 코드를 고치는 것은 영상 일이 아니다
const EPISODE_FILE = /synkbrief_|yuhobuilds_|PULSE_포트폴리오|컷순서[.]json|컷표[.]json|(?:영상|이미지)지시문[\\/]|remotion[\\/]|_master[.]mp4|최종[.]mp4/;
// 찾고 견주고 보여 주기만 하는 프로그램. ssh로 가는 일꾼 서버에서는 영상을 만들지 않는다
const SEARCH_CMD = /^(?:git|gh|grep|rg|find|Select-String|sls|diff|cmp|echo|printf|ssh|scp)(?:[.]exe)?$/i;
// 돌려도 영상 일이 아닌 것: 기록 찾기와 올리기, 시험, 문법 점검
const NOT_WORK = /(?:기록찾기|결정|바로올리기|오리진판|오리진업무|지금상태|일꾼시험|관련시험)[.](?:js|cjs|mjs)|\s--(?:test|check)\b|\bpy_compile\b/;
// 받은 글을 그대로 돌리는 프로그램. 붙여 쓴 글(heredoc)은 이 프로그램이 받을 때만 명령으로 본다(cat으로 문서를 쓴 글은 명령이 아니다)
const RUNNER = /^(?:node|python[\d.]*|py|bash|sh|pwsh|powershell)(?:[.]exe)?$/i;
const HEREDOC = /(?<!<)<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n([\s\S]*?)(?:\n[ \t]*\2(?=\s|$)|$)/g;
// 프로그램 이름 앞에 붙는 것: 괄호, do, time, timeout 90, 변수=값
const WRAPPER = /^(?:[({!\s]+|(?:do|then|else|time|nohup|exec|env)\s+|timeout\s+(?:-\S+\s+)*\S+\s+|[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)(?:\s+|$))/;

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch { return ''; }
}

function synkRoot(cwd) {
  let dir = path.resolve(cwd || '.');
  while (true) {
    if (fs.existsSync(path.join(dir, '.git'))) {
      // --no-checkout 공용 클론(일꾼 서버)에는 원문이 없어 그때만 이 워크트리에서 읽는다(평소엔 공용 작업본).
      const shared = 원문작업본(dir);
      const skill = path.join(shared, '.claude', 'skills', 'synk-video', 'SKILL.md');
      return fs.existsSync(skill) && fs.existsSync(path.join(shared, 'AGENTS.md')) ? shared : null;
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

function tail(file, bytes = TAIL_BYTES) {
  try {
    const size = fs.statSync(file).size;
    const fd = fs.openSync(file, 'r');
    try {
      const n = Math.min(size, bytes);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, size - n);
      return buf.toString('utf8');
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}

function skillBody(root) {
  const text = fs.readFileSync(path.join(root, '.claude', 'skills', 'synk-video', 'SKILL.md'), 'utf8');
  return text.replace(/^---[\s\S]*?\n---\r?\n/, '').trim();   // 머리말(이름 · 설명)은 빼고 본문만
}

function programOf(part) {
  let s = part;
  for (let cut = s.replace(WRAPPER, ''); cut !== s; cut = s.replace(WRAPPER, '')) s = cut;
  const m = /^(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(s);
  return m ? (m[1] || m[2] || m[3]).split(/[\\/]/).pop() : '';   // 변수=값뿐인 조각은 빈 글
}

// 명령에서 실제로 돌리거나 연 조각의 글만 남긴다. 따옴표 안의 | 와 ; 는 명령을 나누지 않는다
function workedText(command) {
  const bodies = [];
  const flat = command.replace(HEREDOC, (_, quote, tag, rest, body) => ` \u0001${bodies.push(body) - 1}\u0001${rest}\n`);
  const parts = flat.match(/(?:"(?:[^"\\]|\\[\s\S])*"|'[^']*'|[^"'|;&\n]+)+/g) || [];
  return parts.map((part) => {
    const program = programOf(part);
    if (SEARCH_CMD.test(program) || NOT_WORK.test(part)) return '';
    return part.replace(/\u0001(\d+)\u0001/g, (_, i) => (RUNNER.test(program) ? bodies[Number(i)] : ''));
  }).join('\n');
}

// 도구 부름 하나가 편이나 영상 도구를 실제로 만졌나(찾기만 한 Grep · Glob은 아니다)
function touchesVideo({ name, input }) {
  if (name === 'Grep' || name === 'Glob') return false;
  const file = input.file_path || input.notebook_path;
  if (typeof file === 'string') return EPISODE_FILE.test(file) || EPISODE.test(file);
  const text = typeof input.command === 'string' ? workedText(input.command) : '';
  return VIDEO.test(text) || EPISODE.test(text);
}

// 세션 기록(JSONL 끝 부분)에서 영상 일을 했나 — 어시스턴트 tool_use의 입력과 synk-video 스킬 부름만 본다
function didVideoWork(log) {
  let words = false, touched = 0;
  for (const line of String(log || '').split('\n')) {
    if (!line || line[0] !== '{' || line.length > BIG_LINE || line.includes(MARK)) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }   // 끝 24MB의 첫 줄은 잘려 있을 수 있다
    if (o.type !== 'assistant' || o.isSidechain || !Array.isArray(o.message?.content)) continue;
    for (const b of o.message.content) {
      if (!b || b.type !== 'tool_use' || !b.input) continue;
      if (b.name === 'Skill' && /synk-video/.test(String(b.input.skill || ''))) return true;
      const said = [b.input.command, b.input.file_path, b.input.path, b.input.pattern].filter((v) => typeof v === 'string').join('\n');
      if (VIDEO.test(said)) words = true;
      if (touchesVideo(b)) touched++;
      if (words && touched >= ENOUGH) return true;
    }
  }
  return false;
}

// 마지막으로 부른 영상 도구로 지금 단계를 가볍게 추론한다(앞에서부터 순서대로 맞춰 첫 일치). 모르면 null.
// 컷표 · 컷순서는 그림 · 굽기 · 편집 · 마감 모든 단계에서 참고로 읽는다(GA2 · GC9 — 12-08 GPT 6.2 교차 검수) — 그래서 「콘티」는 inferVideoStage에서 따로 판정한다
const STAGES = [
  ['마감', /영상관문판.*마감|최종본검사|모션색연속성|영상직시청관문|영상관문대조|맞대결심사|마감작업/],
  ['편집', /에펙_조립|마감레일|어도비점검|비트그리드|remotion[\\/]|음량마감|_master[.]mp4/],
  ['굽기', /드리미나내기|크레딧내기|꾸러미만들기|플로우영상|영상지시문|사람움직임[.]py|첫컷검사[.]py/],
  ['그림', /시드림그림|이미지지시문|영역합성|굽기전검수/],
];
const CONTI = /컷표[.]json|컷순서[.]json/;
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'NotebookRead']);
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
// 단순 조회 셸 명령(ls · cat · Get-Content · type · head · tail …)만으로 된 부름인가 — 파이프 · 연결로 이어진 조각이 모두 조회여야 한다
const LOOKUP_CMD = /^(?:ls|dir|cat|type|head|tail|less|more|wc|stat|file|Get-Content|gc|Get-ChildItem|gci|Get-Item|Select-String|grep|rg|jq|Test-Path|echo)$/i;
// 출력 리다이렉션(> · >> · Out-File · Set-Content · Add-Content · tee)이 있으면 조회가 아니라 쓰기다(GA3 — 12-08 GPT 6.2 r2).
// 오류 흐름 버리기(2>&1 · 2>/dev/null · 2>$null · 2>NUL)는 파일을 쓰지 않으니 먼저 지우고 본다.
const HARMLESS_REDIRECT = /\d?>&\d|\d?>\s*(?:\/dev\/null|\$null|NUL)(?=$|[\s;|&)])/gi;
const WRITE_REDIRECT = />|(?:^|[\s|;&({])(?:Out-File|Set-Content|Add-Content|sc|ac|tee|Tee-Object)(?=$|[\s;|&)}])/i;
function isLookupCommand(command) {
  if (WRITE_REDIRECT.test(String(command || '').replace(HARMLESS_REDIRECT, ' '))) return false;
  const parts = String(command || '').split(/\|\||&&|[|;\n]/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return false;
  return parts.every((p) => LOOKUP_CMD.test(p.replace(/^[({\s]+/, '').split(/\s+/)[0] || ''));
}
function stageOf(said) {
  for (const [stage, re] of STAGES) if (re.test(said)) return stage;
  return null;
}

// 세션 기록 끝에서 마지막으로 단계를 특정할 수 있는 영상 도구 부름의 단계.
// 컷표 · 컷순서가 「콘티」가 되는 때: 구체 단계 도구(그림 · 굽기 · 편집 · 마감)가 앞에 없었거나, Write · Edit로 컷표를 직접 썼거나 조회가 아닌 컷표 도구 부름일 때.
// 앞에 구체 단계가 있으면 Read · Grep · Glob · ls · cat 같은 조회는 그 단계를 덮지 않는다.
function inferVideoStage(log) {
  let last = null;
  for (const line of String(log || '').split('\n')) {
    if (!line || line[0] !== '{' || line.length > BIG_LINE || line.includes(MARK)) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type !== 'assistant' || o.isSidechain || !Array.isArray(o.message?.content)) continue;
    for (const b of o.message.content) {
      if (!b || b.type !== 'tool_use' || !b.input) continue;
      const said = [b.input.command, b.input.file_path, b.input.path, b.input.pattern].filter((v) => typeof v === 'string').join('\n');
      const stage = stageOf(said);
      if (stage) { last = stage; continue; }
      if (!CONTI.test(said)) continue;
      // 컷표를 Write · Edit로 직접 쓰거나 조회가 아닌 컷표 도구를 부르면 콘티다. 조회는 앞의 구체 단계를 덮지 않는다
      const lookup = !WRITE_TOOLS.has(b.name) && (READ_TOOLS.has(b.name) || isLookupCommand(b.input.command));
      if (!lookup || !last) last = '콘티';
    }
  }
  return last;
}

// 입력 → 내보낼 글(없으면 null)
function contextFor(input, { readTail = tail } = {}) {
  if (!input || input.source !== 'compact') return null;
  const root = synkRoot(input.cwd);
  if (!root) return null;
  const log = input.transcript_path ? readTail(input.transcript_path) : '';
  if (!didVideoWork(log)) return null;
  const stage = inferVideoStage(log) || '<기획|콘티|그림|굽기|편집|마감>';
  return `${MARK} 문맥이 방금 압축됐다. 이 세션은 영상 일을 하고 있었으니 압축 앞에 읽은 영상 규칙은 이제 문맥에 없다 — 아래가 synk-video 스킬 한 장 그대로다(tools/압축뒤입구.js가 넣음). `
    + `계속하기 전에 공용 작업본의 node "${path.join(root, 'tools', '영상기준.js')}" <편 폴더> --단계 ${stage}로 지금 단계의 기준을 다시 읽는다.\n\n` + skillBody(root);
}

function main() {
  let input = null;
  try { input = JSON.parse(readStdin() || 'null'); } catch { input = null; }
  let text = null;
  try { text = contextFor(input); } catch { text = null; }
  if (text) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }));
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { contextFor, didVideoWork, touchesVideo, inferVideoStage, isLookupCommand, synkRoot, MARK, VIDEO, ENOUGH };
