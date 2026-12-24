// 그록 부르기: Grok Build CLI(구독 기기 로그인)를 셸 없이 한 번 부른다(tools/lib/그록호출.js를 ESM으로 옮김, 설계 6-1 · 6-4 · 6-10).
// 빈 임시 폴더에서 셸 · 파일 · MCP · 웹 열기 도구를 모두 막고 웹 검색만 연다. API 키는 넘기지 않는다(환경을 처음부터 만든다).
// 답의 total_cost_usd는 구독으로 불러도 실리는 셈값이라 기록만 한다. 줄을 멈추는 것은 CLI가 낸 한도 · 결제 오류뿐이다(12-03 3판).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 실행 } from './실행.mjs';

const 막을도구 = Object.freeze(['Bash', 'Read', 'Edit', 'Write', 'Grep', 'Glob', 'MCPTool', 'WebFetch']);
export const 그록턴 = 40;

export const grok경로 = (bin, 홈) => bin || process.env.GROK_BIN || path.join(홈, '.grok', 'bin', 'grok');

export function 인자({ 프롬프트파일, 작업폴더, 턴 = 그록턴, 스키마, 판정용 }) {
  const a = ['--no-auto-update', '--prompt-file', 프롬프트파일, '--output-format', 'json', '--cwd', 작업폴더,
    '--permission-mode', 'dontAsk', '--max-turns', String(턴), '--no-subagents'];
  for (const t of 막을도구) a.push('--deny', t);
  if (판정용) a.push('--deny', 'WebSearch');
  if (스키마) a.push('--json-schema', typeof 스키마 === 'string' ? 스키마 : JSON.stringify(스키마));
  return a;
}

export function 환경(홈) {
  const env = { HOME: 홈, PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', TZ: 'Asia/Seoul' };
  for (const k of ['SystemRoot', 'windir']) if (process.env[k]) env[k] = process.env[k]; // 시험(Windows)에서만 있다
  return env;
}

/** 그록 답(JSON 한 덩이)에서 쓸 것만 꺼낸다. 꼴이 다르면 null(그록호출.js 답읽기와 같다). */
export function 답읽기(out) {
  const s = String(out || '').trim();
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j < i) return null;
  let o; try { o = JSON.parse(s.slice(i, j + 1)); } catch { return null; }
  if (!o || typeof o !== 'object' || typeof o.text !== 'string') return null;
  const 오류임 = o.is_error === true || /error/i.test(String(o.subtype || ''));
  const 오류글 = o.error == null ? '' : typeof o.error === 'string' ? o.error : JSON.stringify(o.error);
  return { 글: o.text, 형식오류: o.subtype === 'error_max_structured_output_retries', 구조답: o.structuredOutput ?? null, 멈춘까닭: o.stopReason ?? null, 쓴양: o.usage ?? null, 비용USD: typeof o.total_cost_usd === 'number' && Number.isFinite(o.total_cost_usd) ? o.total_cost_usd : null, 턴수: o.num_turns ?? null, 오류임, 오류글 };
}

/** 글에서 맨 바깥 { … } 덩이들(글자열 안의 괄호는 세지 않는다). */
export function JSON덩이들(글) {
  const s = String(글 ?? ''), 덩이 = [];
  let 깊이 = 0, 시작 = -1, 글자열 = false, 탈출 = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (글자열) { if (탈출) 탈출 = false; else if (c === '\\') 탈출 = true; else if (c === '"') 글자열 = false; continue; }
    if (c === '"') { if (깊이 > 0) 글자열 = true; continue; }
    if (c === '{') { if (깊이 === 0) 시작 = i; 깊이 += 1; }
    else if (c === '}' && 깊이 > 0) { 깊이 -= 1; if (깊이 === 0) { 덩이.push(s.slice(시작, i + 1)); 시작 = -1; } }
  }
  return 덩이;
}

/** 답 글에서 읽히는 JSON 덩이 가운데 마지막 것(울타리 안을 먼저). 없으면 null. */
export function 마지막JSON(글) {
  const s = String(글 ?? '');
  const 울 = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  for (const 몸 of 울 ? [울[1], s] : [s]) {
    for (const d of JSON덩이들(몸).reverse()) { try { return JSON.parse(d); } catch { /* 다음 덩이 */ } }
  }
  return null;
}

// Grok이 진행 보고까지 JSON으로 써서 최종 답과 붙인 경우에만 적용한다.
// CLI의 형식 검사를 통과하지 않은 경로라 카드스키마.json의 제약을 중첩 항목까지 다시 확인한다.
const 카드규칙 = new Set(['type', 'description', 'properties', 'additionalProperties', 'required', 'items', 'enum']);
function 꼴일치(x, rule) {
  if (!rule || Object.keys(rule).some((k) => !카드규칙.has(k))) return false;
  const type = x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x;
  if (![rule.type].flat().includes(type) || (rule.enum && !rule.enum.includes(x))) return false;
  if (type === 'array') return x.every((item) => 꼴일치(item, rule.items));
  if (type !== 'object') return true;
  return rule.additionalProperties === false && Array.isArray(rule.required) && rule.required.every((k) => Object.hasOwn(x, k)) &&
    Object.keys(x).every((k) => Object.hasOwn(rule.properties, k) && 꼴일치(x[k], rule.properties[k]));
}

function 이어진카드답(글, 스키마, 프롬프트) {
  if (!스키마?.properties?.cards) return null;
  const 덩이 = JSON덩이들(글);
  if (덩이.length < 2) return null;
  let i = 0;
  const 답들 = [];
  for (const d of 덩이) {
    const j = 글.indexOf(d, i);
    if (j < 0 || 글.slice(i, j).trim()) return null;
    i = j + d.length;
    let 값;
    try { 값 = JSON.parse(d); } catch { return null; }
    if (!꼴일치(값, 스키마)) return null;
    답들.push(값);
  }
  const 끝 = 답들.pop();
  // 공고가 없는 날도 끝난 조사만 복구한다. 중간 보고끼리 붙었거나 두 번 완료했다면 재시도한다.
  const 완료 = '공개 의뢰 조사 완료 0건';
  if (글.slice(i).trim() || 답들.some((a) => a.cards.length || a.unavailable.length || a.report.includes(완료))) return null;
  if (!끝.cards.length) {
    const 줄 = 끝.report.trim().split(/\r?\n/);
    if (!프롬프트?.includes(완료) || 줄.length !== 4 || 줄[3] !== 완료 || !['검색어', '확인한 출처', '제외 사유'].every((s, i) =>
      줄[i].startsWith(s + ':') && 줄[i].slice(s.length + 1).trim() && !줄[i].includes(완료))) return null;
  } else if (끝.report.includes(완료)) return null;
  return 끝;
}

// CLI 오류 글 가르기(12-03 3판): 결제 낱말 → BILLING, 한도 낱말 → QUOTA, 로그인 → LOGIN_EXPIRED. 턴 · 문맥 한도는 몫이 아니다.
// 가르는 글은 CLI가 낸 오류(표준 오류, 결과 JSON이 아닌 출력, 결과의 오류 칸)뿐이다. 모델이 쓴 답 글은 넣지 않는다 —
// 공모 답에 흔한 「스타트업 크레딧」 · 「글자 수 limit」 같은 낱말로 줄이 멈추지 않게.
// 구독의 주간 사용량을 다 쓰면 「402 Payment Required: Grok Build usage balance exhausted」가 온다(12-24 실측). 결제 낱말이 들었지만
// 주간 몫이 새로 차면 저절로 풀리는 한도라 결제 낱말보다 먼저 본다. 요금제가 끝난 402(「run out of credits or need a Grok subscription」)는 결제다.
const 사용량소진 = /usage balance (?:is )?exhausted/i;
const 결제글 = /credit|billing|payment|overage|insufficient|prepaid|balance/i;
const 한도글 = /quota|rate.?limit|usage.?limit|too many requests|\b429\b|limit (?:reached|exceeded)|exceeded .*limit|\blimit\b/i;
const 한도아님 = /max(?:imum)?[ _-]?turns?(?:[ _-]?limit)?|turn[ _-]?limit|context(?:[ _-]?(?:window|length))?(?:[ _-]?limit)?|token limit for (?:the )?(?:prompt|context)/gi;
const 로그인글 = /not logged in|log ?in again|please (?:re-?)?log ?in|unauthori[sz]ed|\b401\b|token (?:has )?expired|session expired|authenticat|grok login/i;
export function 오류가르기(글) {
  const s = String(글 || '');
  if (사용량소진.test(s)) return 'QUOTA';
  if (결제글.test(s)) return 'BILLING';
  if (한도글.test(s.replace(한도아님, ' '))) return 'QUOTA';
  if (로그인글.test(s)) return 'LOGIN_EXPIRED';
  return null;
}

/**
 * 한 번 부른다 → { 됨, code, 답, 원문, usage, 비용USD, 걸린ms }.
 * code: BILLING · QUOTA · LOGIN_EXPIRED · TIMEOUT · BAD_OUTPUT · NOT_INSTALLED · CLI_FAILED.
 */
export async function 그록부르기({ bin, 홈, 프롬프트, 스키마, 시간ms, 턴 = 그록턴, 지금 = Date.now, 판정용 = false }) {
  const 실행파일 = grok경로(bin, 홈);
  if (!fs.existsSync(실행파일)) return { 됨: false, code: 'NOT_INSTALLED' };
  const 작업폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-grok-'));
  const 프롬프트곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-grok-prompt-'));
  const 프롬프트파일 = path.join(프롬프트곳, 'prompt.md');
  fs.writeFileSync(프롬프트파일, 프롬프트, 'utf8');
  const 시작 = 지금();
  try {
    const r = await 실행(실행파일, 인자({ 프롬프트파일, 작업폴더, 턴, 스키마, 판정용 }), { env: 환경(홈), cwd: 작업폴더, 시간ms, 출력한도: 8 * 1024 * 1024 });
    const 걸린ms = 지금() - 시작;
    if (r.끊김) return { 됨: false, code: 'TIMEOUT', 걸린ms };
    if (r.오류 === 'ENOENT') return { 됨: false, code: 'NOT_INSTALLED', 걸린ms };
    const 답 = 답읽기(r.out);
    const 기록 = { usage: 답?.쓴양 ?? null, 비용USD: 답?.비용USD ?? null, 걸린ms };
    if (답?.형식오류) {
      // text는 모델이 쓴 조사 내용이다. 여기에 든 credit이나 limit로 줄을 멈추지 않는다.
      const code = 오류가르기([r.err, 답.오류글].join('\n'));
      const 구조 = r.code === 0 && !code && !답.오류글 && 답.멈춘까닭 === 'end_turn' && !답.구조답
        ? 이어진카드답(답.글, 스키마, 프롬프트) : null;
      if (!구조) return { 됨: false, code: code || 'BAD_OUTPUT', ...기록 };
      return { 됨: true, code: null, 답: 구조, 원문: 답.글, 멈춘까닭: 답.멈춘까닭, 턴수: 답.턴수, ...기록 };
    }
    if (r.code !== 0 || !답 || 답.오류임) {
      // 결과 JSON이 있으면 그 오류 칸만, 없으면 CLI가 찍은 출력을 본다. 결과가 스스로 오류라고 할 때만 그 글을 본다.
      const 글 = [r.err, !답 ? r.out : 답.오류글, 답?.오류임 ? 답.글.slice(0, 2000) : ''].join('\n').slice(-4000);
      return { 됨: false, code: 오류가르기(글) || (r.code === 0 && !답 ? 'BAD_OUTPUT' : 'CLI_FAILED'), ...기록 };
    }
    const 구조 = 답.구조답 && typeof 답.구조답 === 'object' && !Array.isArray(답.구조답) ? 답.구조답 : 마지막JSON(답.글);
    if (!구조 || typeof 구조 !== 'object' || Array.isArray(구조)) return { 됨: false, code: 'BAD_OUTPUT', 원문: 답.글, ...기록 };
    return { 됨: true, code: null, 답: 구조, 원문: 답.글, 멈춘까닭: 답.멈춘까닭, 턴수: 답.턴수, ...기록 };
  } finally {
    for (const d of [작업폴더, 프롬프트곳]) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* 임시 폴더 */ }
  }
}
