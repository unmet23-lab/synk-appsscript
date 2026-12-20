'use strict';
/**
 * 비코드·영상 편 푸시 판정(2026-12-20 유호님 확정) — 바로올리기가 push 전에 로컬 관련 시험(tools/관련시험.js)을 생략해도 되는가만 가른다.
 * 실행 코드 · 시험 · 워크플로 · 서버 · 앱 · 루트 설정이 하나라도 섞이면 생략하지 않는다(fail-closed). 공개 검사 · 저장 용량 · 짝 검사 ·
 * 낡은 곳 · 크기 알림 · CI 경고는 이 판정과 상관없이 그대로 돈다(tools/lib/git-publish-core.cjs). 전체 시험은 GitHub CI가 다시 돈다.
 *
 * 로컬 관련 시험을 생략하는 경로는 세 갈래다.
 *   갈래 A(문서·자료) — docs/** 아래 글 · 자료 · 정적 자산 확장자(허용문서확장자). 런타임·빌드 설정 파일 이름은 뺀다.
 *   갈래 B(영상 편) — docs/마케팅/<편폴더>/<나머지>. 편폴더는 표준 접두(편폴더접두식)이거나 편 표식(게시/준비.json · 컷표.json ·
 *     컷순서.json)이 정규 파일로 있어야 한다 — 옵션.표식확인(바로올리기: 올릴 커밋 트리) 또는 옵션.저장소(디스크, 링크 아님)로 본다.
 *     편 전용 렌더·조립 코드(허용편코드확장자)와 remotion/ 아래 package.json · package-lock.json · tsconfig(.*).json까지 받는다.
 *   갈래 C(문서·자료) — docs/ 밖 지정 폴더 아래 일반 .md만 받는다. 규칙, 스킬, 호스트, 숨김 폴더, 시험과 도구가 읽는 글은 뺀다.
 * 세 갈래에 앞서 숨김 자동화 폴더와 시험 파일을 막고, docs/ 아래에서는 차단서브트리도 먼저 거른다.
 */
const fs = require('fs');
const path = require('path');

/** 실제 서비스·앱·QA·도구 코드나 재무 장부가 사는 docs 아래 자리 — 확장자와 상관없이 생략하지 않는다. */
const 차단서브트리 = [
  /^docs\/마케팅\/온라인마케팅지도(?:\/|$)/i,
  /^docs\/마케팅\/맞춤도구(?:\/|$)/i,
  /^docs\/마케팅\/클라이언트_발주서_20260930(?:\/|$)/i,
  /^docs\/_ops\/qa(?:\/|$)/i,
  /^docs\/tools(?:\/|$)/i,
  /^docs\/디자인\/앱시안_20261002(?:\/|$)/i,
  /^docs\/_ops\/돈장부\.json$/i,
];
const 숨김자동화 = /(?:^|\/)(?:\.github|\.claude|\.agents|node_modules)(?:\/|$)/i;
/** node --test · pytest · unittest의 기본 시험 파일 이름을 모두 막는다(12-20 r2 GA1·A1 — test.js · test_x.py · x_test.py · test-x.js · x-test.ts,
 *  r3 GA3·GA6 — unittest 기본 test*.py(testRender.py) · 빈 꼬리 test_.py · test_.js · _test.ts). */
const 시험파일들 = [
  /\.(?:test|spec)\.[a-z0-9]+$/i,
  /(?:^|\/)(?:test|spec)\.(?:[cm]?[jt]s|[jt]sx|py|sh|ps1)$/i,
  /(?:^|\/)(?:test|spec)[^/]*\.py$/i,
  /(?:^|\/)(?:test|spec)[_-][^/]*\.(?:[cm]?[jt]s|[jt]sx|py|sh|ps1)$/i,
  /(?:^|\/)[^/]*[_-](?:test|spec)\.(?:[cm]?[jt]s|[jt]sx|py|sh|ps1)$/i,
  /(?:^|\/)(?:tests?|__tests__)\/.*\.(?:[cm]?[jt]s|[jt]sx|py|sh|ps1)$/i,
];

const 외부문서허용루트 = new Set(['tools', 'experiences', 'desktop', 'packages', 'atlas', 'strata', '캐러셀']);
const 외부문서차단이름 = new Set(['agents.md', 'claude.md', 'gemini.md', 'design.md', 'skill.md', 'host.md']);
const 외부문서차단경로 = [
  /(?:^|\/)\.[^/]+\//,
  /(?:^|\/)(?:tests?|__tests__|fixtures?|qa|지시문|prompts?)(?:\/|$)/i,
  /^tools\/argon-schedules\/README\.md$/i, // tests/argon-역할목록.test.js가 읽는다.
  /^tools\/shift-ops\/gas\/README\.md$/i, // tests/shift-ops.test.mjs가 읽는다.
];

const 허용문서확장자 = new Set([
  '.md', '.txt', '.srt', '.vtt', '.ass', '.lrc',
  '.json', '.jsonl', '.csv', '.tsv',
  '.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.pdf',
  '.wav', '.mp3', '.m4a', '.flac', '.ogg', '.mp4', '.mov', '.webm',
  '.woff', '.woff2', '.ttf', '.otf',
]);
const 허용편코드확장자 = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.py']);
/** 런타임·빌드 설정 파일 이름(소문자) — 갈래 A에서는 받지 않고, 갈래 B에서는 편 폴더의 remotion/ 아래만 받는다. */
const 설정파일이름 = new Set([
  'package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'tsconfig.json', 'jsconfig.json', 'biome.json', 'biome.jsonc',
  'deno.json', 'deno.jsonc', 'import_map.json', 'composer.json', '.eslintrc.json', '.prettierrc.json', '.babelrc.json',
  'turbo.json', 'nx.json', 'lerna.json', 'vercel.json', 'netlify.json', 'renovate.json', 'dependabot.json',
]);
/**
 * 런타임·빌드 설정 · 의존성 잠금 JSON인가(basename) — tsconfig.*.json · *.config.json · *.lock.json(12-20 r2 GA3),
 * 점으로 시작하는 모든 JSON(.postcssrc.json) · 이름이 rc.json으로 끝나는 모든 JSON(postcssrc.json) · foo-config.json 도 막는다(12-20 r3 A1·GA4·GA8).
 */
function 설정파일인가(이름) {
  const 소 = String(이름 || '').toLowerCase();
  if (!소) return false;
  return 설정파일이름.has(소)
    || /^\.[^/]+\.jsonc?$/i.test(소)
    || /^tsconfig(?:\.[^/]+)?\.jsonc?$/i.test(소)
    || /^jsconfig(?:\.[^/]+)?\.jsonc?$/i.test(소)
    || /(?:^|[-_.])(?:config|shrinkwrap|lock)\.jsonc?$/i.test(소)
    || /rc\.jsonc?$/i.test(소);
}
/** 편 폴더 remotion/ 아래에서만 받는 설정 — package.json · package-lock.json · tsconfig.json · tsconfig.*.json. */
const 리모션허용설정 = (이름) => 이름 === 'package.json' || 이름 === 'package-lock.json' || /^tsconfig(?:\.[^/]+)?\.json$/i.test(이름);

const 편폴더접두식 = /^(?:LAB|synkbrief|yuhobuilds|PULSE|PATH|EXPERIENCE|ORIG5|프로필점검)[_-]/i;
/** docs/마케팅 바로 아래의 운영·공통 폴더 — 편 표식이 있어도 영상 편으로 보지 않는다. */
const 비편폴더 = new Set([
  '기획장부', '제작양식', '현지화', '고객사례', '트렌드스캔', '사이트방문_분석', '시청자수요조사_20261022',
  '댓글DM_계정낱말_검문', '댓글DM_자료시험_20261008', '오리지널5종_시즌2_스펙', '전사새출발_20260914', '계정개편_시안_20261120',
  '프로필설정_20261108', '프로필최신화_20260919', '프로필최신화_20261209', '프로필_20261019', '프로필_클로드판_20261002',
]);
const 편표식 = [['게시', '준비.json'], ['컷표.json'], ['컷순서.json']];

/** 저장소 기준 경로로 맞춘다 — 비었거나 NUL · NFC가 아님 · 절대 경로 · 드라이브 · 「.」「..」 · 빈 마디 · 「:」가 있으면 null. */
function 경로정규화(원경로) {
  if (typeof 원경로 !== 'string' || !원경로 || 원경로.includes('\0')) return null;
  // NFC가 아닌 경로(macOS NFD 자모 분해형)는 맞춰 주지 않고 막는다(12-20 r3 GA1·GA7) — NFC로 바꿔 받으면 git 트리의 NFD 폴더와
  // NFC 폴더의 편 표식이 서로를 인정하거나(GA1) 차단 자리를 돌아갈 수 있다(r2 A3). 생략하지 않을 뿐 관련 시험은 그대로 돈다.
  if (원경로 !== 원경로.normalize('NFC')) return null;
  let p = 원경로.replace(/\\/g, '/');
  while (p.startsWith('./')) p = p.slice(2);
  if (!p || p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.includes(':')) return null;
  const 마디 = p.split('/');
  if (마디.some((s) => s === '' || s === '.' || s === '..')) return null;
  return p;
}

/** 실제 폴더 · 실제 파일인가(심볼릭 링크면 아님). */
function 실제로있나(자리, 폴더) {
  try {
    const s = fs.lstatSync(자리);
    if (s.isSymbolicLink()) return false;
    return 폴더 ? s.isDirectory() : s.isFile();
  } catch { return false; }
}

/**
 * docs/마케팅/<편폴더>에 편 표식 하나가 있나.
 * 옵션.표식확인(상대경로)이 있으면 그것만 묻는다 — 바로올리기는 올릴 커밋 트리(계획.머리)의 정규 blob인지로 답한다(12-20 r2 GA2·A2:
 * 작업본에만 있는 미추적 · 남의 미커밋 표식으로 편이 되지 않게). 없고 옵션.저장소만 있으면 디스크에서 링크 없이 실제로 있나 본다(단독 호출 하위 호환).
 */
function 편표식있나(옵션, 편폴더) {
  if (typeof 옵션.표식확인 === 'function') {
    return 편표식.some((표식) => { try { return 옵션.표식확인(['docs', '마케팅', 편폴더, ...표식].join('/')) === true; } catch { return false; } });
  }
  const 저장소 = 옵션.저장소;
  if (typeof 저장소 !== 'string' || !저장소) return false;
  const 마디 = ['docs', '마케팅', 편폴더];
  for (let i = 1; i <= 마디.length; i++) if (!실제로있나(path.join(저장소, ...마디.slice(0, i)), true)) return false;
  const 편 = path.join(저장소, ...마디);
  return 편표식.some((표식) => 표식.every((_, i) => 실제로있나(path.join(편, ...표식.slice(0, i + 1)), i < 표식.length - 1)));
}

/** 경로 하나 → { 허용: true, 분류: '영상 편'|'문서·자료', 경로 } 또는 { 허용: false, 까닭, 경로 }. */
function 비코드경로판정(원경로, 옵션 = {}) {
  const rel = 경로정규화(원경로);
  if (!rel) return { 허용: false, 경로: String(원경로), 까닭: '유효하지 않은 경로' };
  if (숨김자동화.test(rel)) return { 허용: false, 경로: rel, 까닭: '자동화·스킬·워크플로·의존성 폴더' };
  if (시험파일들.some((r) => r.test(rel))) return { 허용: false, 경로: rel, 까닭: '시험 파일' };

  const 마디 = rel.split('/');
  const 이름 = path.posix.basename(rel).toLowerCase();
  const 확장자 = path.posix.extname(rel).toLowerCase();

  // 갈래 C는 docs/의 자료 확장자나 편 표식을 적용하지 않는다.
  if (!rel.startsWith('docs/')) {
    if (마디.length >= 2 && 확장자 === '.md' && 외부문서허용루트.has(마디[0].toLowerCase())
        && !외부문서차단이름.has(이름) && !외부문서차단경로.some((r) => r.test(rel))) {
      return { 허용: true, 경로: rel, 분류: '문서·자료' };
    }
    return { 허용: false, 경로: rel, 까닭: 'docs/ 밖 경로' };
  }
  if (차단서브트리.some((r) => r.test(rel))) return { 허용: false, 경로: rel, 까닭: '실행 코드·QA·장부가 사는 docs 차단 자리' };

  // 갈래 B를 먼저 본다 — 편 폴더 안의 글도 「영상 편」으로 묶인다.
  if (마디.length >= 4 && 마디[1] === '마케팅' && !비편폴더.has(마디[2])) {
    const 편폴더 = 마디[2];
    const 편이다 = 편폴더접두식.test(편폴더) || 편표식있나(옵션, 편폴더);
    if (편이다) {
      const 나머지 = 마디.slice(3);
      const 리모션아래 = 나머지.length >= 2 && 나머지.slice(0, -1).some((s) => s.toLowerCase() === 'remotion');
      if (설정파일인가(이름)) {
        if (리모션아래 && 리모션허용설정(이름)) return { 허용: true, 경로: rel, 분류: '영상 편' };
        return { 허용: false, 경로: rel, 까닭: 리모션아래 ? '편 폴더 remotion/ 아래에서 받지 않는 설정 파일' : '편 폴더의 remotion/ 밖 설정 파일' };
      }
      if (허용문서확장자.has(확장자) || 허용편코드확장자.has(확장자)) return { 허용: true, 경로: rel, 분류: '영상 편' };
      return { 허용: false, 경로: rel, 까닭: '영상 편에서 받지 않는 확장자' };
    }
  }

  // 갈래 A — 순수 비실행 문서·자료
  if (설정파일인가(이름)) return { 허용: false, 경로: rel, 까닭: '런타임·빌드 설정 파일' };
  if (허용문서확장자.has(확장자)) return { 허용: true, 경로: rel, 분류: '문서·자료' };
  return { 허용: false, 경로: rel, 까닭: '문서·자료 밖 확장자' };
}

/**
 * 바뀐 경로들 → { 생략: true, 분류: '영상 편'|'문서·자료'|'문서·영상 편' } 또는 { 생략: false, 차단경로?, 까닭 }.
 * 하나라도 걸리면 첫 걸린 경로로 생략하지 않는다.
 */
function 비코드푸시판정(경로들, 옵션 = {}) {
  if (!Array.isArray(경로들) || 경로들.length === 0) return { 생략: false, 까닭: '변경 경로 없음' };
  const 분류들 = new Set();
  for (const p of 경로들) {
    const r = 비코드경로판정(p, 옵션);
    if (!r.허용) return { 생략: false, 차단경로: r.경로, 까닭: r.까닭 };
    분류들.add(r.분류);
  }
  const 분류 = 분류들.size > 1 ? '문서·영상 편' : [...분류들][0];
  return { 생략: true, 분류 };
}

module.exports = {
  비코드푸시판정, 비코드경로판정, 경로정규화, 설정파일인가, 차단서브트리, 허용문서확장자, 허용편코드확장자, 편폴더접두식,
  외부문서허용루트, 외부문서차단이름, 외부문서차단경로,
};
