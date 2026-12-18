'use strict';
/* 검수 묶음 도구(tools/검수묶음.mjs) 시험의 공용 판이다. tests/검수묶음.test.js와 전후 화면 캡처 시험 다섯 파일
 * (tests/검수묶음_화면캡처 · _후보캡처1 · _후보캡처2 · _접두후보 · _후보형식.test.js)이 함께 쓴다(12-18 한 파일을 나누며 옮김).
 * 부르기만 해도 시험 git이 이 PC와 CI의 전역 설정을 읽지 않게 환경이 맞춰지고, 임시 저장소 · git 블롭 해시 · 파일 넣기를 내준다.
 * 나눈 까닭: 한 파일 118건이 바쁜 PC에서 혼자 17분 걸렸고, 그 가운데 브라우저를 띄우는 전후 캡처 31건이 9분이었다. 리눅스 일꾼 서버는
 *   브라우저가 없어 31건을 늘 건너뛰므로, 이 파일이 관련 시험으로 뽑힌 올리기마다(desktop 원천 한 줄만 고쳐도 모듈 참조로 뽑힌다) 이 PC가
 *   31건을 한 실행기에서 차례로 돌다 이 PC 몫의 15분 한도를 넘겼다(docs/현장노트/git_줄끝_잠금.md 「바쁜 PC에서 …」). 다섯 파일이면 나란히 돈다.
 * 나눈 자리: tests/검수묶음.test.js에는 브라우저 없이 도는 87건을 글자 그대로 두고, 캡처 31건은 캡처 판(tests/lib/검수묶음캡처판.cjs)을 쓰는
 *   다섯 파일로 나눴다. 이 판과 tests/검수묶음.test.js에는 브라우저 쪽 낱말(tools/lib/서버못본시험.cjs의 환경무늬)을 주석에도 적지 않는다.
 *   적으면 그 낱말에 닿은 이름을 쓰는 시험이 모두 이 PC 몫으로 간다. 다섯 파일은 일꾼 서버가 건너뛴 이름으로 이 PC가 돈다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

// 시험 git은 이 PC·CI의 전역 설정(autocrlf 등)을 읽지 않는다.
for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-review-test-no-global-config'), GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' });
// 셸에 GPT 검수 모델 바꿈(SYNK_GPT_REVIEW_MODEL)이 남아 있어도 시험은 기본값에서 시작한다 — 바꿈을 보는 시험이 스스로 켜고 끈다.
delete process.env.SYNK_GPT_REVIEW_MODEL;

function 임시저장소(t, 파일 = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-test-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 저장소 = path.join(뿌리, 'repo');
  fs.mkdirSync(저장소);
  const g = (...a) => execFileSync('git', ['-C', 저장소, '-c', 'core.autocrlf=false', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'main');
  const 쓰기 = (p, v) => { const f = path.join(저장소, ...p.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); };
  for (const [p, v] of Object.entries(파일)) 쓰기(p, v);
  g('add', '-A'); g('commit', '-q', '-m', '바탕');
  return { 뿌리, 저장소, g, 쓰기, 바탕: g('rev-parse', 'HEAD').trim(), 출력: path.join(뿌리, 'out') };
}

const 블롭 = b => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${Buffer.byteLength(b)}\0`), Buffer.from(b)])).digest('hex');
const 넣기 = (뿌리, 표) => { for (const [p, v] of Object.entries(표)) { const f = path.join(뿌리, ...p.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); } };

module.exports = { 임시저장소, 블롭, 넣기 };
