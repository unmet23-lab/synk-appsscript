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
  const end = Date.now() + budget;
  const release = accounts.부르기시작(account);
  try {
    let previous = null;
    // 성공 사건에 답만 비었을 때 같은 대화에서 보고만 한 번 요청한다. 원래 지시는 재전송하지 않는다.
    for (let pass = 0; pass < 2; pass++) {
      const remaining = Math.min(pass ? 120000 : budget, end - Date.now());
      if (remaining < (pass ? 20000 : 1000)) return 124;
      const args = ['--mode', pass ? 'plan' : 'auto', '--model', selectedModel, '--input-format', 'stream-json', '--output-format', 'stream-json',
        '--print-timeout', Math.ceil(remaining / 1000) + 's', '--disable-slash-commands'];
      if (pass) args.push('--conversation', previous.id);
      const log = account.집 ? path.join(require('node:os').tmpdir(), 'synk-neon-' + require('node:crypto').randomUUID() + '.log') : null;
      if (log) args.push('--log-file', log);
      try {
        api.구독설정확인(accounts.설정파일(account));
        if (account.집 && (!account.확인토큰 || accounts.토큰표(account) !== account.확인토큰)) return pass ? 1 : 3;
        const content = pass
          ? '이전 차례의 작업은 중단됐다. 도구 사용, 작업 재개, 전송, 게시, 수정은 모두 금지한다. 이 대화에 이미 남아 있는 증거만으로 완료한 일과 미완료를 한 줄로 요약하라. 원래 지시를 모두 마쳤다는 증거가 있을 때만 마지막 줄에 SYNK_RESULT=done을 쓰고, 불명확하거나 할 일이 남았으면 SYNK_RESULT=blocked로 끝내라.'
          : prompt;
        const res = await receive({ args, cwd, 제한Ms: remaining, env: subscriptionEnv({ ...process.env, ...accounts.환경(account) }),
          input: JSON.stringify({ event: 'user', message: { content } }) + '\n' });
        try {
          if (res.init?.model !== selectedModel || !accounts.계정맞음(account, log ? accounts.로그계정(log) : null)) return 1;
          const r = res.result;
          if (r?.status !== 'SUCCESS' && /timeout|시간 제한|DEADLINE_EXCEEDED/i.test(String(r?.error))) return 124;
          const sameDir = typeof cwd === 'string' && typeof res.init.cwd === 'string' && path.isAbsolute(res.init.cwd) &&
            path.relative(cwd, res.init.cwd) === '';
          if (!pass && sameDir && r?.status === 'SUCCESS' && !r.error && r.structured_output === undefined &&
              typeof r.response === 'string' && !r.response.trim() && Number.isSafeInteger(r.num_turns) && r.num_turns > 0 &&
              typeof r.conversation_id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.conversation_id)) {
            previous = { id: r.conversation_id, turns: r.num_turns };
            console.log('네온 빈 응답. 같은 대화에서 결과만 확인한다.');
            continue;
          }
          if (pass && (!sameDir || r?.error || r?.conversation_id !== previous.id || r.num_turns !== previous.turns + 1 ||
              typeof r.response !== 'string' || r.structured_output !== undefined || !r.response.trim().includes('\n'))) return 1;
          const { text } = api.기록만들기(res, { model: 'gemini-4-neon', thinking: 'high', selectedModel });
          const marks = text.trimEnd().split(/\r?\n/).filter(line => /^SYNK_RESULT=/.test(line.trim()));
          if (marks.length !== 1 || text.trimEnd().split(/\r?\n/).at(-1).trim() !== 'SYNK_RESULT=done') {
            console.log(marks.some(line => line.trim() === 'SYNK_RESULT=blocked') ? '작업자 미완료 보고' : '완료 표식 확인 실패');
            return 1;
          }
          return 0;
        } finally { await res.닫기(); }
      } finally { if (log) fs.rmSync(log, { force: true }); }
    }
    return 1;
  } finally { release(); }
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
