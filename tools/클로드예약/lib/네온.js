'use strict';

// Windows 예약의 전용 작업 사본 안에서 공식 agy 구독을 한 번만 실행한다.
// 게시 또는 커밋 뒤 응답이 끊기더라도 다른 계정으로 같은 지시문을 다시 보내지 않는다.
const path = require('node:path');
const fs = require('node:fs');
const api = require('../../lib/제미나이구독호출.js');
const accounts = require('../../lib/agy계정.js');
const 허락 = require('./네온허락.js');
const 원래홈 = require('./원래홈.js');

// 허락을 물어야 하는 명령은 사람이 없어 저절로 거절되고, agy가 그 자리에서 빈 답으로 차례를 끝낸다. 그때 같은 대화에서 남은 일을 잇는 횟수.
const 이어감최대 = 10;

function subscriptionEnv(env) {
  const clean = api.비밀환경걷기(env);
  for (const key of Object.keys(clean)) {
    if (/^(?:OPENAI_API_KEY|CODEX_API_KEY|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|GOOGLE_API_KEY|GEMINI_API_KEY|GOOGLE_APPLICATION_CREDENTIALS|GOOGLE_GEMINI_BASE_URL|SYNK_ALLOW_PAID_API|SYNK_OPUS_NO_CREDIT|SYNK_OPUS_CREDIT_MODE|SYNK_ORIGIN_REMOTE_ENABLED)$/i.test(key)) delete clean[key];
  }
  return { ...clean, AGY_CLI_DISABLE_AUTO_UPDATE: 'true', SYNK_OPUS_NO_CREDIT: '1', SYNK_OPUS_CREDIT_MODE: 'off', SYNK_ORIGIN_REMOTE_ENABLED: '0' };
}

/** agy 기록에 「물을 수 없어 거절」이 남았나. 기록을 못 읽으면 아니라고 본다(지금까지처럼 결과만 묻는다). */
function 거절로끝남(log) {
  try { return /soft-denying tool confirmation/.test(fs.readFileSync(log, 'utf8')); } catch { return false; }
}

/** 거절된 명령의 앞머리. 실행 기록에 남겨 다음에 무엇이 막혔는지 바로 본다. */
function 거절된명령(account, id) {
  try {
    const file = path.join(account.집 || require('node:os').homedir(), '.gemini', 'antigravity-cli', 'brain', id, '.system_generated', 'logs', 'transcript.jsonl');
    const last = fs.readFileSync(file, 'utf8').split('\n').filter(line => line.includes('user denied permission')).at(-1);
    const text = String(JSON.parse(last).error).split(/user denied permission(?: to run command:| for)\s*/)[1];
    return text.split('\n')[0].replace(/[\w.+-]+@[\w.-]+/g, '(메일)').slice(0, 200);
  } catch { return '확인 못 함'; }
}

/** 도구를 부를 수 있는 우리 저장소 사본: 이 코드가 든 사본(예약용)과 공용 작업본. */
function 도구뿌리들(cwd) {
  return [path.resolve(__dirname, '..', '..', '..'), require('../../lib/공용작업본.js').공용작업본(cwd)];
}

/** 고른 뒤 로그인 파일이 바뀌었으면 같은 계정인지 다시 확인한다. agy가 토큰을 새로 받아 고쳐 쓰는 일이 잦다(12-20 08시 회차가 이것으로 멈췄다). */
function 로그인그대로(account, recheck, end) {
  if (!account.집) return true;
  if (!account.확인토큰) return false;
  // 확인 한 번도 회차 마감을 넘기지 않게 남은 시간 안에서 끊는다.
  const 실행 = (bin, args, opts) => require('node:child_process').spawnSync(bin, args, { ...opts, timeout: Math.max(1000, Math.min(opts.timeout, end - Date.now())) });
  // 확인하는 사이 파일이 또 바뀌면 바뀐 것을 다시 확인한다. PC가 바빠 확인 한 번이 시간 제한(60초)에 걸릴 때도 다시 본다.
  for (let i = 0; i < 3 && Date.now() < end; i++) {
    const now = accounts.토큰표(account);
    if (!now) break;
    if (now === account.확인토큰) return true;
    if (recheck(account, { 실행 })?.확인 && accounts.토큰표(account) === now) { account.확인토큰 = now; return true; }
  }
  accounts.기억지우기(account);
  return false;
}

async function run({ prompt, cwd, budget, account, receive = api.agy받기, recheck = accounts.읽어보기 }) {
  if (!account || account.모두바닥 || account.몫?.주간 === 0 || account.몫?.다섯시간 === 0) return 3;
  if (!prompt.trim() || !Number.isSafeInteger(budget) || budget < 1000) return 1;
  api.구독설정확인(accounts.설정파일(account));
  const selectedModel = require('./공통.js').NEON_MODEL;
  const end = Date.now() + budget;
  const release = accounts.부르기시작(account);
  try {
    let previous = null, resumed = 0;
    const settings = JSON.stringify(허락.회차설정({ cwd, 뿌리들: 도구뿌리들(cwd) }));
    // 성공 사건에 답만 비었을 때 같은 대화에서 잇는다. 원래 지시는 재전송하지 않는다.
    // 허락 거절로 끊긴 차례면 남은 일을 잇고, 까닭을 모르면 보고만 한 번 묻는다.
    for (;;) {
      const report = Boolean(previous) && !previous.denied;
      // 로그인 확인이 길어질 수 있어 남은 시간은 그 뒤에 잰다.
      if (!로그인그대로(account, recheck, end)) return previous ? 1 : 3;
      const remaining = Math.min(report ? 120000 : budget, end - Date.now());
      if (remaining < (previous ? 20000 : 1000)) return 124;
      const args = ['--mode', report ? 'plan' : 'auto', '--settings', settings, '--model', selectedModel, '--input-format', 'stream-json', '--output-format', 'stream-json',
        '--print-timeout', Math.ceil(remaining / 1000) + 's', '--disable-slash-commands'];
      if (previous) args.push('--conversation', previous.id);
      const log = path.join(require('node:os').tmpdir(), 'synk-neon-' + require('node:crypto').randomUUID() + '.log');
      args.push('--log-file', log);
      try {
        api.구독설정확인(accounts.설정파일(account));
        const content = previous?.denied ? 허락.이어가기 : previous
          ? '이전 차례의 작업은 중단됐다. 도구 사용, 작업 재개, 전송, 게시, 수정은 모두 금지한다. 이 대화에 이미 남아 있는 증거만으로 완료한 일과 미완료를 한 줄로 요약하라. 원래 지시를 모두 마쳤다는 증거가 있을 때만 마지막 줄에 SYNK_RESULT=done을 쓰고, 불명확하거나 할 일이 남았으면 SYNK_RESULT=blocked로 끝내라.'
          : prompt;
        let next = null;
        const res = await receive({ args, cwd, 제한Ms: remaining, env: 원래홈.씌우기(subscriptionEnv(process.env), accounts.환경(account)),
          input: JSON.stringify({ event: 'user', message: { content } }) + '\n' });
        try {
          if (res.init?.model !== selectedModel || !accounts.계정맞음(account, account.집 ? accounts.로그계정(log) : null)) return 1;
          const r = res.result;
          if (r?.status !== 'SUCCESS' && /timeout|시간 제한|DEADLINE_EXCEEDED/i.test(String(r?.error))) return 124;
          const sameDir = typeof cwd === 'string' && typeof res.init.cwd === 'string' && path.isAbsolute(res.init.cwd) &&
            path.relative(cwd, res.init.cwd) === '';
          const unmarked = typeof r?.response === 'string' && !/^\s*SYNK_RESULT=/m.test(r.response);
          if (previous && (!sameDir || r?.conversation_id !== previous.id)) return 1;
          if (!report && sameDir && unmarked && r.status === 'SUCCESS' && !r.error && r.structured_output === undefined &&
              Number.isSafeInteger(r.num_turns) && r.num_turns > (previous?.turns || 0) &&
              typeof r.conversation_id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.conversation_id)) {
            next = { id: r.conversation_id, turns: r.num_turns, empty: !r.response.trim() };
          } else {
            if (report && (r?.error || r.num_turns !== previous.turns + 1 ||
                typeof r.response !== 'string' || r.structured_output !== undefined || !r.response.trim().includes('\n'))) return 1;
            const { text } = api.기록만들기(res, { model: 'gemini-4-neon', thinking: 'high', selectedModel });
            const marks = text.trimEnd().split(/\r?\n/).filter(line => /^SYNK_RESULT=/.test(line.trim()));
            if (marks.length !== 1 || text.trimEnd().split(/\r?\n/).at(-1).trim() !== 'SYNK_RESULT=done') {
              console.log(marks.some(line => line.trim() === 'SYNK_RESULT=blocked') ? '작업자 미완료 보고' : '완료 표식 확인 실패');
              return 1;
            }
            return 0;
          }
        } finally { await res.닫기(); }
        // 여기까지 왔으면 완료 표식 없이 끝난 차례다. agy가 닫힌 뒤라 기록이 다 적혀 있다.
        // 거절은 그 자리에서 차례를 끝내지만 앞서 쓴 중간 글이 답으로 남기도 한다(12-19~20 거절 17번 중 4번). 그래서 답이 비었는지가 아니라 기록의 거절로 가른다.
        const denied = 거절로끝남(log);
        if (denied) console.log('허락 없는 명령: ' + 거절된명령(account, next.id));
        next.denied = denied && resumed < 이어감최대;
        if (next.denied) console.log(`네온이 허락 없는 명령에서 끊겼다. 같은 대화에서 남은 일을 잇는다(${++resumed}번째).`);
        else if (next.empty || denied) console.log((denied ? '이어 간 횟수가 다 찼다.' : '네온 빈 응답.') + ' 같은 대화에서 결과만 확인한다.');
        else { console.log('완료 표식 확인 실패'); return 1; }
        previous = next;
      } finally { fs.rmSync(log, { force: true }); }
    }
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
module.exports = { run, subscriptionEnv, 도구뿌리들 };
