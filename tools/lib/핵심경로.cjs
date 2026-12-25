'use strict';
/* 잘못되면 되돌리기 어려운 파일인가: 결제, 로그인, 권한, 보안, 개인정보, 백업, 이관과 우리 것을 내보내는 관문.
 * push 전에 이어진 시험을 모두 돌릴지(올리기전좁히기.cjs)와 사람 없이 고쳐 올려도 되는지(ci고침감시.js)를 이 한 목록으로 정한다. */
const 핵심승격경로들 = Object.freeze([
  /^atlas\//i,
  /^tools\/(?:공개\.js|검수\.mjs|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|운영사본\.js|GPT워커\.js|codex계정\.js)$/,
  /^tools\/lib\/(?:검수(?:기록|눈|돌리기|사본|채점|캡처|판정)\.mjs|핵심경로\.cjs|git-publish-core\.cjs|git-commit-core\.cjs|오픈AI키\.mjs|GPT검수모델\.js|클로드키\.js|클로드구독계정\.js|제미나이구독호출\.js)$/,
  /^tools\/수집서버\/(?:서버준비\.sh|설치\.mjs|lib\/(?:줄|부르기gpt)\.mjs)$/,
  /^docs\/_ops\/돈장부\.json$/,
  /(?:^|[\/._-])(?:auth|oauth|session|token|login|password|credential|permission|privacy|secret|backup|migration|migrations|supabase|security|payment|payments|billing|webhook|crypto|encrypt|rls|clasp|atlas-engine)(?:[._/-]|$)/i,
  /(?:인증|비밀|백업|보안|결제|돈장부|암호|권한|개인정보)/,
]);

function 핵심승격경로인가(경로) {
  if (typeof 경로 !== 'string' || !경로) return false;
  const p = 경로.replace(/\\/g, '/').replace(/^\.\//, '');
  if (/^tests\//i.test(p)) return false;
  return 핵심승격경로들.some((re) => re.test(p));
}

module.exports = { 핵심승격경로인가 };
