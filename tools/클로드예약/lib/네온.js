'use strict';

// Windows 예약의 전용 작업 사본 안에서 공식 agy 구독을 한 번만 실행한다.
// 게시 또는 커밋 뒤 응답이 끊기더라도 다른 계정으로 같은 지시문을 다시 보내지 않는다.
const path = require('node:path');
const fs = require('node:fs');
const api = require('../../lib/제미나이구독호출.js');
const accounts = require('../../lib/agy계정.js');

function subscriptionEnv(env) {
  const clean = api.비밀환경걷기(env);
  for (const key of Object.keys(clean)) {
    if (/^(?:OPENAI_API_KEY|CODEX_API_KEY|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|GOOGLE_API_KEY|GEMINI_API_KEY|GOOGLE_APPLICATION_CREDENTIALS|GOOGLE_GEMINI_BASE_URL|SYNK_ALLOW_PAID_API|SYNK_OPUS_NO_CREDIT|SYNK_OPUS_CREDIT_MODE|SYNK_ORIGIN_REMOTE_ENABLED)$/i.test(key)) delete clean[key];
  }
  return { ...clean, AGY_CLI_DISABLE_AUTO_UPDATE: 'true', SYNK_OPUS_NO_CREDIT: '1', SYNK_OPUS_CREDIT_MODE: 'off', SYNK_ORIGIN_REMOTE_ENABLED: '0' };
}

async function run({ prompt, cwd, budget, account, receive = api.agy받기 }) {
  if (!account || account.모두바닥 || account.몫?.주간 === 0 || account.몫?.다섯시간 === 0) return 3;
  if (!prompt.trim() || !Number.isSafeInteger(budget) || budget < 1000) return 1;
  api.구독설정확인(accounts.설정파일(account));
  const selectedModel = require('./공통.js').NEON_MODEL;
  const args = ['--mode', 'auto', '--model', selectedModel, '--input-format', 'stream-json', '--output-format', 'stream-json',
    '--print-timeout', Math.ceil(budget / 1000) + 's', '--disable-slash-commands'];
  const log = account.집 ? path.join(require('node:os').tmpdir(), 'synk-neon-' + require('node:crypto').randomUUID() + '.log') : null;
  if (log) args.push('--log-file', log);
  const release = accounts.부르기시작(account);
  try {
    if (account.집 && (!account.확인토큰 || accounts.토큰표(account) !== account.확인토큰)) return 3;
    const res = await receive({ args, cwd, 제한Ms: budget, env: subscriptionEnv({ ...process.env, ...accounts.환경(account) }),
      input: JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n' });
    try {
      if (res.init?.model !== selectedModel || !accounts.계정맞음(account, log ? accounts.로그계정(log) : null)) return 1;
      if (res.result?.status !== 'SUCCESS' && /timeout|시간 제한|DEADLINE_EXCEEDED/i.test(String(res.result?.error))) return 124;
      const { text } = api.기록만들기(res, { model: 'gemini-4-neon', thinking: 'high', selectedModel });
      const marks = text.trimEnd().split(/\r?\n/).filter(line => /^SYNK_RESULT=/.test(line.trim()));
      if (marks.length !== 1 || text.trimEnd().split(/\r?\n/).at(-1).trim() !== 'SYNK_RESULT=done') return 1;
      return 0;
    } finally { await res.닫기(); }
  } finally {
    release();
    if (log) fs.rmSync(log, { force: true });
  }
}

if (require.main === module) {
  (async () => {
    const prompt = fs.readFileSync(process.argv[2], 'utf8');
    const account = api.계정고르기();
    // 계정 선택 시간과 결과 수신 뒤 임대 반납, 프로세스 정리 시간을 바깥 마감에서 뺀다.
    const budget = Number(process.argv[3]) - Date.now() - 20_000;
    if (budget < 1000) return 124;
    const code = await run({ prompt, cwd: process.cwd(), budget, account });
    console.log(code === 0 ? '네온 구독 완료' : code === 3 ? '구독 사용 불가' : '완료 증거 없음. 회차를 확인한다.');
    return code;
  })().then(code => { process.exitCode = code; }, e => {
    const reason = /RESOURCE_EXHAUSTED|quota/i.test(e.message) ? '한도 도달'
      : /빈 답/.test(e.message) ? '빈 응답' : /시간 제한|timeout/i.test(e.message) ? '시간 초과' : '실행 오류';
    console.error('네온 구독 ' + reason + '. 재실행 전 사본과 게시 기록을 대조한다.');
    process.exitCode = reason === '시간 초과' ? 124 : 1;
  });
}
module.exports = { run, subscriptionEnv };
