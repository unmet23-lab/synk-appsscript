// 무료 크레딧 키(결제 수단 없는 조직)로만 Claude를 부른다. 구독 로그인도 유료 키도 쓰지 않는다.
// 키 묶음 한 파일(claude-keys.json)을 PrivateTmp 안 0700 폴더에 잠깐 펴고, 쓰고 나면 늘 지운다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { 가리기, 가린끝, JSON읽기, 원자JSON, 자식환경, 돌리기, 샌드박스실행준비 } from './공통.mjs';

const 클로드 = createRequire(import.meta.url)('../../lib/클로드키.js');
export const 모델 = 'claude-opus-5-6';
export const 기본CLI = '/opt/synk-auto/bin/claude';

export class 클로드오류 extends Error { constructor(code, m = code) { super(m); this.code = code; } }

/** 묶음을 검사해 dir에 키 목록과 키 파일로 편다 → 목록 경로. 한도키(카드 조직)가 섞였으면 거절한다. 값은 오류에 싣지 않는다. */
export function 번들풀기(file, dir) {
  const 틀림 = (w) => { throw new 클로드오류('CLAUDE_KEYS_INVALID', `claude-keys.json 묶음이 틀리다(${w})`); };
  const j = JSON읽기(file, null);
  if (!j || j.schema !== 'synk-claude-keys-bundle/v1' || !j.keys || typeof j.keys !== 'object' || Array.isArray(j.keys)) 틀림('SCHEMA');
  const 키들 = j.list?.키;
  if (!Array.isArray(키들) || !키들.length) 틀림('LIST');
  if (j.list.한도키 !== undefined || 키들.some((k) => !k || k.한도USD != null)) 틀림('LIMIT_KEY');
  const 쓸 = new Map();
  for (const k of 키들) {
    const n = k.키파일;
    if (typeof n !== 'string' || !/^[^/\\\0]{1,120}$/.test(n) || n.startsWith('.') || n === '목록.json' || !Object.hasOwn(j.keys, n)) 틀림('NAME');
    const buf = Buffer.from(String(j.keys[n]), 'base64');
    if (!/^\s*sk-ant-\S+\s*$/.test(buf.toString('utf8').replace(/^\uFEFF/, ''))) 틀림('KEY_SHAPE');
    쓸.set(n, buf);
  }
  for (const [n, buf] of 쓸) fs.writeFileSync(path.join(dir, n), buf, { mode: 0o600, flag: 'wx' });
  const 목록 = path.join(dir, '목록.json');
  fs.writeFileSync(목록, JSON.stringify({ 키: 키들 }), { mode: 0o600, flag: 'wx' });
  return 목록;
}

/** 키를 편 채 fn을 돌리고, 잘되든 실패하든 폴더를 지운다. */
export async function 키폴더로(credFile, fn, { tmpRoot = os.tmpdir() } = {}) {
  if (!credFile || !fs.existsSync(credFile)) throw new 클로드오류('CREDENTIAL_MISSING', '자격 파일이 없다: claude-keys.json');
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'synk-auto-keys-'));
  try {
    fs.chmodSync(dir, 0o700);
    return await fn(번들풀기(credFile, dir), dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
}

const 자리 = (stateDir, 목록경로, o = {}) => ({
  목록경로, 상태경로: path.join(stateDir, 'claude-key-state.json'), 기록경로: path.join(stateDir, 'claude-key-ledger.jsonl'),
  ...(o.fetch ? { fetch: o.fetch } : {}), ...(o.지금 ? { 지금: o.지금 } : {}),
});

/** 건강 점검이 읽을 「쓸 키가 있나」만 남긴다(키 값도 키 이름도 없다). */
function 키건강(stateDir, ok) { try { 원자JSON(path.join(stateDir, 'claude-key-health.json'), { at: new Date().toISOString(), ok }, 0o660); } catch { /* 건강 표시일 뿐 */ } }

/** stream-json에서 결과와 인증 방식을 읽는다. */
export function 결과읽기(stdout) {
  let r = null, 인증 = null;
  for (const l of String(stdout || '').split(/\r?\n/)) {
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j?.type === 'result') r = j;
    if (j?.type === 'system' && j.subtype === 'init') 인증 = j.apiKeySource ?? null;
  }
  // 실패 결과는 메시지를 result가 아니라 errors[]에 실어 오기도 한다(GD10).
  const 오류글 = Array.isArray(r?.errors) ? r.errors.map(String).join('\n') : '';
  const 글 = String(r?.result ?? '').trim() || 오류글;
  return { 읽음: !!r, 오류: !r || !!r.is_error, 글, 비용: Number(r?.total_cost_usd) || 0, 턴: r?.num_turns ?? null, 인증, 예산초과: r?.subtype === 'error_max_budget_usd', 크레딧부족: !!r?.is_error && /credit balance is too low/i.test(`${글}\n${오류글}`) };
}

const 늘막음 = ['Read(//run/credentials/**)', 'Read(//etc/synk-auto/**)', 'Read(//proc/**)', 'Read(//srv/synk-auto/state/**)', 'Read(//tmp/**)', 'Read(~/**)',
  'Edit(.git/**)', 'Edit(.github/**)', 'Edit(.claude/**)', 'Bash(git push:*)', 'Bash(git config:*)', 'Bash(git remote:*)', 'Bash(curl:*)', 'Bash(wget:*)', 'Bash(env:*)', 'Bash(printenv:*)', 'Task',
  // 읽기 도구에 열어 둔 명령으로 작업 사본 밖을 읽거나 아무 코드나 돌리지 못하게 한다(GB1 · CB1).
  'Bash(node -e:*)', 'Bash(node --eval:*)', 'Bash(node -p:*)', 'Bash(node --print:*)', 'Bash(git diff --no-index:*)', 'Bash(ls:*)'];

/**
 * claude -p를 돌린다 → { 글, 비용, 턴, 키이름 }. 크레딧이 떨어진 키는 소진으로 적고 다음 키로 넘어간다.
 * 키를 고른 뒤에는 편 키 파일을 먼저 지우고 모델을 띄운다. 모델은 고른 키 하나만 환경변수로 받는다.
 * Linux 서버에서는 bwrap 안에서만 띄운다. 자격 폴더와 상태 · 내보내기가 보이지 않고, 작업 사본과 추가폴더만 고칠 수 있다(GB1 · CB1).
 * 비용상한USD는 키를 바꿔도 이어지는 한 회차의 상한이다(GB10).
 * 옵션: credFile · stateDir · cwd · 입력 · allow[] · deny[] · effort · 비용상한USD · timeoutMs · 추가폴더[](쓰기) · 읽기추가폴더[] · 다시전(다음 키로 넘어가기 전 작업 사본 되돌리기) · env
 */
export async function 클로드실행(o) {
  const run = o.run || 돌리기, 준비 = o.sandbox || 샌드박스실행준비;
  const 해본 = [];
  const 끝 = Date.now() + (Number.isFinite(o.timeoutMs) ? o.timeoutMs : 40 * 60_000);
  const 총상한 = Number.isFinite(o.비용상한USD) && o.비용상한USD > 0 ? o.비용상한USD : 15;
  const baseEnv = o.baseEnv || process.env;
  let 누적비용 = 0;
  for (let 번 = 0; 번 < 30; 번 += 1) {
    const 남은예산 = 총상한 - 누적비용;
    if (남은예산 <= 0.05) throw new 클로드오류('BUDGET_EXCEEDED', `이번 회차 상한 ${총상한}달러를 다 썼다`);
    if (끝 - Date.now() < 30_000) throw new 클로드오류('TIMEOUT', '시간이 모자라 모델을 띄우지 못했다');
    const 고른 = await 키폴더로(o.credFile, (목록) => 클로드.키고르기({ ...자리(o.stateDir, 목록, o), 용도: o.용도, 빼고: 해본 }), o);
    if (!고른.이름) { 키건강(o.stateDir, false); throw new 클로드오류('NO_CLAUDE_KEY', '쓸 수 있는 무료 크레딧 키가 없다'); }
    const 남은 = 끝 - Date.now();
    if (남은 < 30_000) throw new 클로드오류('TIMEOUT', '시간이 모자라 모델을 띄우지 못했다');
    const cfg = fs.mkdtempSync(path.join(o.tmpRoot || os.tmpdir(), 'synk-auto-claude-'));
    let r;
    try {
      fs.chmodSync(cfg, 0o700);
      const args = ['-p', '--model', 모델, '--effort', o.effort || 'high', '--permission-mode', 'dontAsk', '--setting-sources', 'user',
        '--settings', JSON.stringify({ permissions: { allow: o.allow || [], deny: [...늘막음, ...(o.deny || [])] } }), '--strict-mcp-config',
        ...[...(o.추가폴더 || []), ...(o.읽기추가폴더 || [])].flatMap((d) => ['--add-dir', d]),
        '--output-format', 'stream-json', '--verbose', '--max-budget-usd', 남은예산.toFixed(2), '--no-session-persistence'];
      const 띄움 = 준비(o.cli || 기본CLI, args, {
        cwd: o.cwd, net: true, root: baseEnv.SYNK_AUTO_ROOT, etc: baseEnv.SYNK_AUTO_ETC, rwBinds: [cfg, ...(o.추가폴더 || [])], roBinds: [...(o.읽기추가폴더 || []), path.join(o.cwd, '.git')],
        require: process.platform === 'linux' && !!baseEnv.CREDENTIALS_DIRECTORY && !o.cli,
      });
      const env = 자식환경({ ANTHROPIC_API_KEY: 고른.값, CLAUDE_CONFIG_DIR: cfg, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', SYNK_UNATTENDED: '1', LANG: 'C.UTF-8', ...(o.env || {}) }, baseEnv);
      delete env.CREDENTIALS_DIRECTORY;
      r = await run(띄움.cmd, 띄움.args, { cwd: o.cwd, input: o.입력, timeoutMs: 남은, env });
    } finally { fs.rmSync(cfg, { recursive: true, force: true, maxRetries: 3 }); }
    const v = 결과읽기(r.out);
    누적비용 += v.비용;
    await 키폴더로(o.credFile, (목록) => {
      const z = 자리(o.stateDir, 목록, o);
      클로드.기록남기기({ 키이름: 고른.이름, 용도: o.용도 || null, model: 모델, 추정USD: v.비용, 오류: v.오류 }, z);
      if (v.크레딧부족 || (!v.읽음 && /credit balance is too low/i.test(`${r.out}${r.err}`))) 클로드.소진표시(고른.이름, z);
    }, o);
    if (v.인증 && v.인증 !== 'ANTHROPIC_API_KEY') throw new 클로드오류('AUTH_SOURCE', `모델이 다른 인증으로 떴다(${v.인증})`);
    if (v.크레딧부족 || (!v.읽음 && /credit balance is too low/i.test(`${r.out}${r.err}`))) {
      해본.push(고른.이름);
      if (o.다시전) await o.다시전();
      continue;
    }
    if (r.timedOut) throw new 클로드오류('TIMEOUT', '모델이 시간 안에 끝나지 않았다');
    if (v.예산초과) throw new 클로드오류('BUDGET_EXCEEDED', `이번 회차 상한 ${총상한}달러를 다 썼다`);
    if (v.오류) throw new 클로드오류('CLAUDE_FAILED', 가린끝(v.글 || r.err || `EXIT_${r.code}`, 300));
    키건강(o.stateDir, true);
    return { 글: v.글, 비용: 누적비용, 턴: v.턴, 키이름: 고른.이름 };
  }
  throw new 클로드오류('NO_CLAUDE_KEY', '쓸 수 있는 무료 크레딧 키가 없다');
}

/** 가벼운 요약 한 번(Messages API) → 글. 같은 묶음과 같은 키 차례를 쓴다. */
export async function 클로드API요약({ credFile, stateDir, system, 입력, maxTokens = 8000, effort = null, 용도 = 'auto-summary', fetch, 지금, tmpRoot, timeoutMs = 180_000 }) {
  // 사고 토큰도 max_tokens 안에 든다. effort는 low·medium·high만 받는다.
  if (effort != null && !['low', 'medium', 'high'].includes(effort)) throw new 클로드오류('INVALID_EFFORT', `effort는 low, medium, high 가운데 하나여야 한다(${가리기(String(effort), 40)})`);
  // 부르는 쪽이 남은 시간 예산을 넘기면 그 안에서 끊는다(5초~180초).
  const 시간제한 = Math.max(5_000, Math.min(180_000, Number(timeoutMs) || 180_000));
  return 키폴더로(credFile, async (목록) => {
    try {
      const r = await 클로드.보내기({ model: 모델, max_tokens: maxTokens, ...(effort ? { output_config: { effort } } : {}), ...(system ? { system } : {}), messages: [{ role: 'user', content: 입력 }] },
        { ...자리(stateDir, 목록, { fetch, 지금 }), 용도, 한도키제외: true, 운영전용: true, 시간제한 });
      // 200 응답이면 키 자체는 정상이다. 잘린 답은 키 탓이 아니다.
      키건강(stateDir, true);
      // 사고 토큰이 예산을 다 써서 텍스트가 0이든, 일부만 나왔든 잘린 답은 받지 않는다.
      if (r.응답?.stop_reason === 'max_tokens') throw new 클로드오류('SUMMARY_TRUNCATED', '모델 응답이 최대 토큰에 걸려 잘렸다');
      const 글 = (r.응답?.content || []).filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim();
      if (!글) throw new 클로드오류('EMPTY_SUMMARY');
      return 글;
    } catch (e) {
      if (e.code === '클로드키_모두소진') { 키건강(stateDir, false); throw new 클로드오류('NO_CLAUDE_KEY', '쓸 수 있는 무료 크레딧 키가 없다'); }
      throw e instanceof 클로드오류 ? e : new 클로드오류(e.code || 'CLAUDE_API', 가리기(e.message, 300));
    }
  }, { ...(tmpRoot ? { tmpRoot } : {}) });
}
