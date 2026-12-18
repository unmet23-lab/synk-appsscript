/* 지면 폰트 — 「발행하면 브랜드 서체가 사라지는」 자리를 기계가 잡는다 (2026-09-03).
 *
 * ══ 실사고 ═════════════════════════════════════════════════════════════════
 *   지면 56벌이 서체를 바깥에서 불렀다:
 *     <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/sun-typeface/SUIT/…">
 *   아티팩트 뷰어의 CSP 는 **스타일시트를 Google Fonts 에서만** 받는다(cdn.jsdelivr.net 은
 *   `/npm/` 아래 «스크립트»만). 그래서 발행된 지면은 **에러 없이** 대체 서체로 내려앉았고,
 *   경고는 발행 결과 한 줄에만 떴다 — **사람이 그 줄을 읽어야만 아는 실패**였다.
 *   09-03 에 지면 한 장만 손으로 고쳤고, 그건 도구가 다시 돌면 사라지는 수리였다.
 *
 *   🔴 그리고 **그게 절반이었다.** 세는 김에 나온 것 — 스택에 `'SUIT Variable'` 을 적어 놓고
 *      웹폰트를 **한 번도 안 부르는** 지면이 42벌 더 있었다(발행된 `마케팅_지금과새안` ·
 *      `SYNK_로드맵` · `이해대장` 포함). 막힌 적이 없어 경고조차 안 떴다. 09-03 에 같이 심었다.
 *
 * ══ 왜 이 여섯 검사인가 — 각자 «다른» 새는 방향을 막는다 ═════════════════
 *   ① 바깥에서 SUIT 를 부르는 지면이 0 인가        ← 새 지면이 옛 머리를 복사해 오는 길
 *   ② SUIT 를 «안»에 실은 지면은 바깥을 안 부르나  ← CSP 가 실제로 막는 그 자리
 *   ③ 펠트 스킨·자립형 지면은 서체를 «갖고» 있나   ← 굽기에서 서체가 조용히 빠지는 길
 *   ④ 심은 지면 52벌이 심긴 채로 남아 있나          ← 되돌려 놓고도 ①②가 초록인 길
 *   ⑤ 죽은 제외가 없나                              ← 목록이 낡아 분모가 조용히 작아지는 길
 *   ⑥ 자산 지문이 그대로인가 · 자가 무나(픽스처)    ← 위 다섯이 통째로 거짓 초록이 되는 길
 *
 *   🔑 ①②만 두면 **서체 선언이 통째로 사라진 지면이 초록으로 통과한다** — 「바깥을 안 부른다」가
 *      참이 되기 때문이다(0 이 성공 얼굴). 그래서 ③④ 가 «양성»을 따로 묻는다.
 *   🔑 ③ 의 분모는 등록부가 아니라 **파일 자신**이다(스킨 서명 · `_자립형` 이름). 등록부를 또 만들면
 *      지면방(`tools/lib/지면방.js`)과 같은 것을 두 곳이 알게 되고, 두 곳은 언젠가 갈린다.
 *
 * ══ 이 장치가 틀릴 때의 모습 ═══════════════════════════════════════════════
 *   제외 목록이 넓어져 «고쳐야 할 지면»을 삼키는 것 — 그러면 0건(초록)인데 분모만 조용히 작아진다.
 *   ⇒ 닫은 것 = 제외는 **경로마다 사유를 적는다**, 그리고 «제외인데 실은 안 걸리는» 줄(죽은 제외)을
 *      ⑤가 적색으로 낸다. 목록이 낡으면 목록이 운다.
 */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 루트 = path.resolve(__dirname, '..');
const 브랜드폰트 = require(path.join(루트, 'tools', 'lib', '브랜드폰트.js'));
const { CI인가, 이번push새파일 } = require('./_git밖.js');

/** 추적 HTML 전량 = 분모. 작업본에만 있는 파일은 분모가 못 된다(다른 세션의 굽기 중간물이 섞인다).
 *  단, 바로올리기가 push 전에 돌릴 때는 이번 push로 처음 들어가는 지면을 더한다 — 아직 추적 밖이라 git ls-files 에 없다
 *  (10-21 ⑦ 빨강 두 번이 모두 새 지면이었다 · tests/_git밖.js 이번push새파일). */
function 추적HTML() {
  const 추적 = execFileSync('git', ['-C', 루트, 'ls-files', '-z', '--', '*.html'], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\0').filter(Boolean);
  const 새것 = 이번push새파일().filter((p) => p.endsWith('.html'));
  return [...new Set([...추적, ...새것])].filter((p) => fs.existsSync(path.join(루트, p)));
}

const 읽기 = (rel) => fs.readFileSync(path.join(루트, rel), 'utf8');

/* ── 제외 — «왜 바깥에서 불러도 되나»를 경로마다 적는다 ────────────────────
 * 사유 없는 제외는 안 받는다. 넓은 와일드카드도 안 받는다(디렉터리 한 겹까지만). */
const 제외 = [
  [/^docs\/tools\//, '사람이 브라우저로 여는 «계기»다(팔레트·글리프 탐침·포스터 목업). 발행하지 않고, '
    + '`_mn_font_probe.html` 은 CDN 서체를 «비교 대상»으로 부르는 것이 그 지면의 일이다.'],
  [/^docs\/크루카드\/크루카드_(한국어|몽골어)\.html$/, '옛 라이브 접수 폼(`crewcard/카드_kr·mn.html`)의 docs 사본이다. '
    + '폼과 사본 검사(`크루카드사본.js`)는 10-02 학원 운영 시스템 삭제(`220f05d88`) 때 지워졌고 사본만 남았다. '
    + '다시 내보내지 않아 서체를 심지 않는다(심으면 한 벌에 +0.8MB).\n'
    + '     ⚰ 폼 쪽 제외 줄(`crewcard/`)은 10-03 에 걷었다 — ⑤ 가 「아무것도 안 덮는 줄」로 잡았다.'],
  [/^docs\/홈페이지_시안\/(병합판|시안\.tpl)\.html$/, '자립형 짝(`_자립형.html`)이 나가는 판이고, '
    + '이 원본은 그림도 상대경로라 애초에 «파일 하나»가 아니다. 서체는 `tools/시안굽기.js` 가 자립형에 심는다.\n'
    + '     ⚠ 09-03 에 기각본 넷(도전안판·도전안판_자립형·정석판·비교_0815)이 지워졌다'
    + '(유호 확정 「지운다」 · `6f8f3681f`·`bbeaf2d34`) — 이 정규식에서도 그 이름을 걷었다.'],
  [/^docs\/발표물\/_src_.*\.html$/, '🔑 **다른 통로가 이미 지킨다.** `tools/발표물빌드.js` 가 이 원고를 읽어 '
    + '산출물에 SUIT 정적 다섯 벌(400·500·600·800·900)을 심는다 — 산출물 여섯 전량이 `@font-face` 15벌을 '
    + '갖고 있는 것이 그 증거다. 그리고 그 임베드가 쓰는 가족 이름이 **`\'SUIT\'`** 라, 여기서 '
    + '`\'SUIT Variable\'` 로 바꾸면 심은 이름과 어긋나 **인쇄물이 통째로 폴백된다.** 원고가 이름만 '
    + '적는 것이 이 통로의 설계다(유호 확정 08-05 「임베드 통로에 태운다」).'],
  [/^docs\/앱재설계_미니게임_아이디어\/시제품\/펠트놀이터_틀\.html$/,
    '🔑 **서체를 걷는 것이 이 지면의 설계다.** 이름 그대로 «틀»이라 그 자체로는 안 열린다 — '
    + '`시제품_자산.js` 가 자산을 data URI 로 끼워야 발행본이 된다(짝 README 가 절차를 쥔다). '
    + '그 묶는 단계에서 `@font-face` 줄을 **걷는다**: 자산만으로 2.3MB 이고 **5MB 판은 09-05 에 '
    + '클라우드플레어에 막혔다**(실측). 서체를 심으면 그 벽을 다시 넘어 발행 자체가 죽는다.\n'
    + '     ⚠ 틀에 남은 `@font-face` 세 줄은 src 가 `/*FONT_SUIT_M*/` 자리표시라 **실물 서체가 아니다** — '
    + '이 검사의 `/[\'"]SUIT/` 에 걸리는 것은 그 자리표시와 스택의 가족 이름뿐이다. '
    + '학생이 여는 폰은 내장 한글 서체로 떨어진다(README 에 그렇게 적혀 있다).'],
  [/^docs\/디자인\/SNS키트\/모션견본\/index\.html$/, '폴더째로 쓰는 HyperFrames 렌더 견본이다. `@font-face` 가 '
    + '같은 폴더의 `assets/synk-kit/fonts/` 를 상대 경로로 싣고, 렌더도 그 폴더에서 돈다 — 시스템 고딕으로 떨어지지 않는다. '
    + '파일 하나로 내보내는 지면이 아니라 서체를 심지 않는다(10-02 git 밖 원본 커밋 때 처음 추적).'],
  [/^docs\/디자인\/펠트스크랩북\/견본\.html$/, '저장소 안에서 여는 양식 견본이다. `@font-face` 가 `docs/브랜드_폰트/` 의 '
    + '정본 서체를 상대 경로로 싣는다 — 정본이 바뀌면 견본도 같이 따라간다. 파일 하나로 내보내지 않아 심지 않는다'
    + '(10-02 git 밖 원본 커밋 때 처음 추적).'],
  /* 10-03 — ⑦ 이 잡은 49벌 중 «만들기 단계의 입력»인 열세 벌. 산출물은 서체를 싣고 ⑦ 을 통과한다. */
  [/^docs\/마케팅\/SYNK_인터뷰_20260923\/세로클립_20260927\/kit-v1\/template\.html$/, '세로 클립 공용 틀이다. '
    + '`build.mjs` 가 이 틀로 `clips/<키>/index.html` 을 쓰고 키트 사본을 그 폴더의 `assets/synk-kit/` 에 넣는다. '
    + '틀의 `@font-face` 상대 경로는 클립 폴더에서 풀리는 경로라 틀 자리에는 서체 파일이 없다 — 만들어진 클립 일곱 벌은 ⑦ 을 통과한다.'],
  [/^docs\/마케팅\/(SHIFT_과정1편_20260921|yuhobuilds_1편_20260922|yuhobuilds_1편_쇼츠수정_20260922)\/_src_preview\.html$/,
    '미리보기 원고다. 같은 폴더의 `finish-preview.cjs` 가 이 원고에 `브랜드폰트.심기` 를 돌려 `preview.html`(git 밖 산출물)을 '
    + '쓴다 — 발표물 `_src_` 와 같은 통로라 원고가 이름만 적는 것이 설계다.'],
  [/^docs\/마케팅\/yuhobuilds_1편_쇼츠수정_20260922\/(업로드_최종_20260926|이전버전\/[^/]+)\/_src_preview\.html$/,
    '위 통로로 만든 판의 원고를 판마다 보관한 사본이다(업로드 최종본 하나 · 이전 판 여섯). 다시 굽지 않는다.'],
  [/^docs\/마케팅\/맞춤도구\/manual\/builds-index\.html$/, 'synk.im/builds/ 허브 원고다. `docs/마케팅/맞춤도구/build.mjs` 가 '
    + 'manual 도구를 만들 때 이 파일을 도구 폴더 밖(`outside` → `dist/builds/index.html`)으로 내보내고, 서체는 manual 도구가 '
    + '줄인 SUIT(`/builds/manual/assets/SUIT-subset.woff2`)를 사이트 절대 경로로 부른다 — build.mjs 가 이 원고 글자도 그 줄인 서체에 '
    + '함께 싣는다(10-17 노트북 이사 편 `e82791890`). 줄인 서체는 빌드 산출물이라 저장소 안에서는 잴 수 없다.'],
  [/^experiences\/lab-topik4\/안내문\/flyer\.html$/, '종이 한 장 안내문(몽골어) 원고다. 같은 폴더의 `build.mjs` 가 원고가 부르는 '
    + 'css·글꼴·그림을 안에 싣고 Chrome 으로 PNG·A4 PDF 를 찍으며, 글꼴이 다 들어왔는지까지 확인한다. 글꼴은 신청 페이지 빌드'
    + '(`experiences/lab-topik4/build.mjs`)가 쓰는 글자만 남긴 줄인 SUIT(`dist/lab/topik4/assets/SUIT-subset.woff2`)라 '
    + '정본과 바이트가 다르다 — 위 허브 원고와 같은 꼴이다(10-21 `3a669019e` 이 지면이 들어오자 master CI 가 빨개졌다).'],
  [/^docs\/디자인\/드라마_장면\/_src_시안\.html$/, '드라마 장면 화면 움직이는 시안의 원고다. 같은 폴더의 `굽기.mjs` 가 '
    + '쓰인 글자만 남긴 SUIT · Inter Tight · DM Mono 를 data URI 로 심어 `.tmp/drama-scene-design/`(git 밖 산출물)에 쓴다 — '
    + '발표물 `_src_` 와 같은 통로라 원고는 `/*FONTS*/` 자리만 둔다(11-02).'],
  [/^docs\/PATH_정착관리\/제안\/[^/]+_원고\.html$/, '전북 협력 제안 PDF 들(협력제안서·참고 자료·한 장 요약·의향서·참여 안내)의 원고다. '
    + '같은 폴더의 `굽기.cjs` 가 굽기 때 임시 원고에 `브랜드폰트.블록()`(정본 SUIT Variable)을 얹고 `docs/tools/브랜드폰트_임베드.py` 로 '
    + '나머지 서체를 심어 PDF 를 찍는다 — 나가는 것은 PDF 이고, 가변 서체(약 610KB)를 원고에 박지 않고 이름만 적는 것이 '
    + '이 통로의 설계다(10-22 `6bdf242c6` 첫 원고가 들어오자 master CI 가 빨개졌다).'],
  [/^docs\/마케팅\/링크드인커버_20261105\/(비교_원고|시안\/[^/]+)\.html$/, '링크드인 커버 시안 · 고르기 페이지의 원고다. '
    + '같은 폴더의 `굽기_html.mjs` 가 원고의 `<!--폰트-->` 자리에 `브랜드폰트.블록()`(정본 SUIT Variable)을 얹어 커버 PNG 를 찍고, '
    + '`비교_원고.html` 은 같은 블록을 얹어 `비교.html`(심긴 판 — ⑦ 을 통과한다)을 쓴다. 나가는 것은 PNG 와 심긴 판이라 '
    + '원고는 자리만 둔다(11-05 첫 커밋 `600f66bc3` 에서 ⑦ 이 잡았다).'],
  [/^docs\/디자인\/(솔리오_(첫화면|사업계획서_원클릭)_20261201|솔리오_워크플로우계기판_20261203|솔리오_사무실_20261119\/오픈소스_시안)\/원고\.html$/, '솔리오 PC 앱 화면 시안의 원고다. '
    + '같은 폴더의 `짓기.js` 가 원고에 `브랜드폰트.심기`(워크플로우 계기판은 `/*글꼴*/` 자리에 `브랜드폰트.면()`)를 돌려 `시안.html`(심긴 판 — ⑦ 을 통과한다)을 쓴다. 보이는 것은 `시안.html` 이라 '
    + '원고는 이름만 적는다(12-01 오픈소스 시안 `fdac33489` 과 첫 화면 · 사업계획서 원클릭 시안, 12-03 워크플로우 계기판 시안의 첫 올리기에서 ⑦ 이 잡았다).'],
  [/^docs\/디자인\/몽글앱_첫시안_20261204\/원고\.html$/, '몽글 초보 앱 첫 시안의 원고다. 같은 폴더의 `짓기.py` 가 그림 · 소리를 넣고 `tools/lib/브랜드폰트.js` 로 '
    + '정본 SUIT Variable 을 심어 `.tmp/mongle-app-1204/몽글앱_첫시안.html`(git 밖, 비공개 아티팩트로 내는 심긴 판)을 쓴다 — 위 솔리오 시안과 같은 통로라 '
    + '원고는 이름만 적는다(12-04 첫 올리기에서 ⑦ 이 잡았다).'],
  [/^docs\/디자인\/몽글앱_하루짜임시안_20261208\/원고\.html$/, '미리 서울 새 화면(숙제 · 아침 길 · 밤 정리 · 튜터 고르기 · 돌아온 날) 시안의 원고다. 같은 폴더의 `짓기.py` 가 그림을 넣고 '
    + '`tools/lib/브랜드폰트.js --심기` 로 정본 SUIT Variable 을 심어 `.tmp/mongle-day-1208/미리서울_하루짜임시안.html`(git 밖, 심긴 판)을 쓴다 — 위 몽글 앱 첫 시안과 같은 통로라 '
    + '원고는 이름만 적는다(12-08 첫 올리기에서 ⑦ 이 잡았다).'],
  [/^docs\/디자인\/PATH_일터체험_입체_20261205\/시안\/index\.html$/, 'PATH 일터 체험 입체 시안의 원고다. 같은 폴더의 `짓기.mjs` 가 원고를 나갈 폴더로 옮겨 '
    + '`tools/lib/브랜드폰트.js --심기` 로 정본 SUIT Variable 을 심고, 보관함의 구운 그림과 함께 묶는다(git 밖, 비공개 아티팩트로 내는 심긴 판) — 위 몽글 앱 시안과 같은 통로라 '
    + '원고는 이름만 적는다(12-06 첫 올리기에서 ⑦ 이 잡았다).'],
  [/^docs\/디자인\/솔리오_(오늘원클릭_20261212|한목록_20261214|돈줄_20261216)\/_원고\.html$/, '솔리오 첫 화면 정리 시안, 오늘 한 목록 시안, 돈 줄 시안의 원고다. 같은 폴더의 `_짓기.cjs` 가 '
    + '`tools/lib/브랜드폰트.js` 의 심기로 정본 SUIT Variable 을 심고 Inter Tight · SYNK Latin 과 그림을 넣어 `index.html`'
    + '(심긴 판 — ⑦ 을 통과한다)을 쓴다. 위 솔리오 시안과 같은 통로라 원고는 이름만 적는다(12-12 첫 올리기 전 관련 시험에서 ⑦ 이 잡았고, '
    + '한 목록 시안은 12-15, 돈 줄 시안은 12-16 첫 올리기에서 잡혔다).'],
];

const 제외사유 = (rel) => (제외.find(([re]) => re.test(rel)) || [])[1] || null;

/* ── ④ 서체를 심은 지면 — «되돌려 놓아도 ①②는 초록»이라 여기가 따로 문다 ──
 * ①②는 「바깥을 안 부르나」만 묻는다. 서체가 통째로 빠진 지면은 바깥도 안 부르니
 * 그 둘을 그대로 통과한다(0 이 성공 얼굴). 여기가 «있나»를 이름째 묻는 자리다.
 *
 * 🔑 **손 지면과 생성 지면을 안 가른다** — 가르면 「지금 어느 쪽인가」를 이 파일이 또 알아야 하고,
 *    한 값을 두 곳이 알면 갈린다. 여기는 «결과»만 본다: 그 지면에 서체가 있나.
 *    ⇒ 빨개지면 처방은 둘 중 하나다.
 *       ⓐ 생성기가 있는 지면이면 **그 생성기**를 고쳐 서체를 싣게 하고 다시 굽는다(정본은 생성기다).
 *          09-03 실측: `docs/Loom_부품_시연.html`(tools/lib/loom.js) · `docs/이해대장.html`
 *          (tools/이해대장.js) · `docs/작동대장.html`(tools/작동대장.js) 셋이 그랬다.
 *          🔴 그중 이해대장은 **시험이 아니라 커밋 훅**이 잡았다(`tools/대장동봉검사.js`) —
 *             시험만 보면 초록이었다. 「자가 하나면 못 보는 자리가 남는다」의 실물.
 *       ⓑ 손 HTML 이면 그냥 다시 심는다: node tools/lib/브랜드폰트.js --심기 <그 파일>
 *
 * ⚠ 이 목록이 낡는 것(지면이 지워졌는데 줄이 남는 것)은 아래 검사가 스스로 문다. */
const 서체를심은지면 = [
  /* 생성기가 서체를 싣는 지면 셋 — 다시 구워도 안 빠진다. 그래도 여기 둔다(생성기가 되돌아가도 문다). */
  'docs/Loom_부품_시연.html',
  /* ── 09-03 2차 — 「스택에 SUIT 를 적어 놓고 한 번도 안 부르던」 지면 41벌 (유호 「42벌 쓸어줘」)
     이들은 CDN 이 막힌 적이 없다. 애초에 웹폰트를 «안 불러서» 지금껏 시스템 고딕이었다. */
  'bots/오버레이/전광판.html',
  'docs/12축이_못만드는것_2026-08-18.html',
  'docs/SHIFT/배너/시안.html',
  'docs/SHIFT/프로필/시안.html',
  /* SYNK_로드맵 · SYNK_이야기 두 벌은 12-18에 지웠다(몽골 학원이 뼈대인 9월 판 · 유호 「둘 다 지워」). */
  'docs/tools/_bracket_probe/before_after.html',
  'docs/tools/_bracket_probe/index.html',
  'docs/게임_시안/게임_4종_화면.html',
  'docs/교실수집_선택지_2026-08-26.html',
  'docs/네온색_판정_2026-08-30.html',
  'docs/마스코트_동반자층.html',
  'docs/마케팅_지금과새안_2026-09-03.html',
  'docs/명품갭_판정_2026-08-26.html',
  'docs/브랜드킷.html',
  'docs/심문표식_판정_2026-09-01.html',
  'docs/이해대장.html',
  'docs/철학엔진_정합판정_2026-08-26.html',
  'docs/캐릭터/캐러셀_괜찮아요_다섯뜻_룸무대.html',
  'docs/캐릭터/판3종_대조_0820.html',
  'docs/판정대기_한자리_2026-08-26.html',
  'tools/lib/워프시연_템플릿.html',

  /* ── 09-03 3차 — 이름이 옛 판(`'SUIT'`)이라 스택 순서까지 같이 옮긴 여섯 (유호 「나머지 15벌도 쓸어줘」)
     정본 순서로 옮겼다: 'SYNK Bracket','Inter Tight','SUIT Variable',… (Inter Tight 가 «앞»이다 —
     폴백이 글자 단위라 라틴·키릴은 Inter Tight, 한글은 SUIT 가 그린다). 폐기 폰트 Pretendard 도 같이 걷었다. */
  /* 09-03 4차 — 자가 «첫 실전»에서 잡은 지면. 이 자를 세운 그날 새로 태어났고 ⑦ 이 짚었다. */
  'docs/자립형_빠질그림_판정_2026-09-03.html',
  'docs/다크팔레트_판정_0820.html',
  'docs/정본/SYNK LAB/자료/_src_오프라인_신규_등록서.html',
  'docs/캐릭터/세계관_첫시작_시연_0826.html',
  /* ⚰ 펠트코랄_0815 지면 셋은 09-05 저녁에 삭제됐다 — 제외 줄도 같이 걷었다.
     (⑤ 「죽은 제외가 없다」가 없는 파일을 가리키는 제외 줄을 문다.) */

  /* ── 09-03 1차 — CDN 이 실제로 막히던 지면들 */
  'docs/개인정보처리방침_게시용.html',
  'docs/깃허브_정찰_2026-09-03.html',
  'docs/몽글_물어보기_시안.html',
  'docs/운영_한눈에.html',
  'docs/컴퓨터를 잃어버렸을 때.html',
  'docs/허깅페이스_PRO가여는문_2026-09-03.html',
  'docs/허깅페이스_수확_2026-09-03.html',
  'docs/허깅페이스_정찰_2026-09-02.html',
  'docs/엔진/SYNK_엔진_지도.html',
  /* ⚰ `docs/릴_재미_시안.html` 은 09-22 옛 콘텐츠 정리(`4dd8a63d3`)에서 지워졌다 — 10-03 에 목록에서도 걷었다. */
];

/* ── ① 바깥에서 SUIT 를 부르는 지면 ────────────────────────────────────── */

test('① 어떤 지면도 브랜드 서체를 «바깥»에서 부르지 않는다', () => {
  const 전량 = 추적HTML();
  const 걸린것 = [];
  let 잰것 = 0;
  for (const rel of 전량) {
    if (제외사유(rel)) continue;
    잰것 += 1;
    if (/sun-typeface/i.test(읽기(rel))) 걸린것.push(rel);
  }
  assert.ok(잰것 > 0, '분모가 0 이다 — 이 검사는 아무것도 안 쟀다');
  assert.deepEqual(걸린것, [],
    `바깥에서 SUIT 를 부르는 지면 ${걸린것.length}벌 (잰 것 ${잰것} / 추적 ${전량.length}).`
    + ' 아티팩트 CSP 가 이 줄을 «에러 없이» 막아 대체 서체로 내려앉는다.'
    + `\n   → 심는다: node tools/lib/브랜드폰트.js --심기 ${걸린것.slice(0, 3).join(' ')}`
    + '\n   → 굽기 산출물이면 그 생성기를 다시 돌린다(생성기는 이미 안 넣는다).');
});

/* ── ② SUIT 를 안에 실은 지면이 바깥을 부르나 = CSP 가 막는 그 자리 ──────── */

test('② 서체를 실은 지면은 Google Fonts 말고는 바깥 스타일시트를 안 부른다', () => {
  const 실은것 = 추적HTML().filter((rel) => !제외사유(rel) && 브랜드폰트.심겼나(읽기(rel)));
  assert.ok(실은것.length > 0, '서체를 실은 지면이 0벌 — 자가 아무것도 안 재고 있다');
  const 걸린것 = [];
  for (const rel of 실은것) {
    /* 축 = «서체·스타일»만. 그림·미디어는 «자립성» 축이라 여기서 안 문다 —
       섞으면 이 자가 「서체가 막히나」와 「그림이 같이 가나」 둘을 한 적색으로 뭉갠다.
       (그림 축은 굽기 통로의 `펠트문서.검사()` 가 잰다.) */
    const 흠 = 브랜드폰트.바깥것(읽기(rel), { 축: '서체' });
    if (흠.length) 걸린것.push(`${rel} — ${흠.map((x) => x.종류 + ' ' + x.url).join(' · ')}`);
  }
  assert.deepEqual(걸린것, [],
    `발행하면 조용히 막히는 자리 ${걸린것.length}벌 (실은 지면 ${실은것.length}벌 중).`
    + ` 아티팩트가 허용하는 곳은 ${브랜드폰트.허용호스트.join(' · ')} 뿐이다.`);
});

/* ── ③ «서체가 빠진 것»을 잡는다 — 분모는 파일 자신이 답한다 ───────────── */

test('③ 펠트 스킨을 입은 지면·자립형 지면은 서체를 «갖고» 있다', () => {
  const 과녁 = 추적HTML().filter((rel) => {
    if (제외사유(rel)) return false;
    if (/_자립형\.html$/.test(rel)) return true;
    return 읽기(rel).includes('SYNK 지면 「검은 무대」');    // 펠트 스킨 서명
  });
  assert.ok(과녁.length >= 18,
    `과녁이 ${과녁.length}벌뿐이다 — 스킨 서명이 바뀌었거나 지면이 사라졌다(09-03 실측 = 19벌).`
    + ' 분모가 조용히 작아지는 것이 이 검사가 새는 유일한 방향이다.');
  const 빈것 = 과녁.filter((rel) => !브랜드폰트.심겼나(읽기(rel)));
  assert.deepEqual(빈것, [],
    `서체가 빠진 지면 ${빈것.length}벌 (과녁 ${과녁.length}벌 중) — 바깥을 «안 부르는» 것만으로는`
    + ' 초록이 되지만 화면에는 브랜드 서체가 없다. 그 지면의 생성기를 다시 돌린다.');
});

test('④ 서체를 심은 지면은 심긴 채로 남는다', () => {
  const 없는것 = 서체를심은지면.filter((rel) => !fs.existsSync(path.join(루트, rel)));
  assert.deepEqual(없는것, [], `목록이 낡았다 — 없는 지면 ${없는것.length}벌. 지웠으면 이 목록에서도 지운다.`);
  const 빈것 = 서체를심은지면.filter((rel) => !브랜드폰트.심겼나(읽기(rel)));
  assert.deepEqual(빈것, [],
    `서체가 되돌아간 지면 ${빈것.length}벌 (${서체를심은지면.length}벌 중).`
    + `\n   → 다시 심는다: node tools/lib/브랜드폰트.js --심기 ${빈것.slice(0, 3).map((p) => JSON.stringify(p)).join(' ')}`);
});

/* ── ⑤ 목록이 낡는 것을 목록이 운다 ───────────────────────────────────── */

test('⑤ 죽은 제외가 없다 — 제외 줄은 실제로 무언가를 덮고 있다', () => {
  const 전량 = 추적HTML();
  const 죽은것 = 제외.filter(([re]) => !전량.some((rel) => re.test(rel))).map(([re]) => String(re));
  assert.deepEqual(죽은것, [],
    `아무것도 안 덮는 제외 ${죽은것.length}줄 — 지면이 옮겨졌거나 지워졌다.`
    + ' 죽은 제외를 두면 다음 사람이 「이미 판정된 자리」로 읽는다.');
});

/* ── ⑥ 전제 — 자산과 자가 실제로 서 있는가 ────────────────────────────── */

test('⑥ 서체 원본이 못박은 지문 그대로다 — 아니면 위 다섯이 전부 거짓 초록이다', () => {
  const buf = 브랜드폰트.woff2();                      // 지문이 다르면 여기서 던진다
  assert.equal(buf.length, 브랜드폰트.바이트);
  assert.ok(브랜드폰트.면().includes('data:font/woff2;base64,'), '심는 규칙에 data URI 가 없다');
  /* 탐지력 — 실저장소가 초록이어도 이 자가 «무는지»를 픽스처가 증명한다(맹점 ②). */
  const 병든 = '<html><head><title>t</title>'
    + '<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/sun-typeface/SUIT/x.css"></head></html>';
  assert.equal(브랜드폰트.심겼나(병든), false, '안 심긴 지면을 «심겼다»로 읽는다');
  assert.equal(브랜드폰트.바깥것(병든).length, 1, '바깥 스타일시트를 못 센다');
  const 나은것 = 브랜드폰트.심기(병든).html;
  assert.equal(브랜드폰트.심겼나(나은것), true);
  assert.equal(브랜드폰트.바깥것(나은것).length, 0);
  assert.equal(브랜드폰트.심기(나은것).html, 나은것, '멱등이 아니다 — 두 번 돌리면 서체가 두 벌 실린다');
  /* Google Fonts 는 통과해야 한다 — 여기서 물면 세 언어 스택이 통째로 막힌다. */
  const 구글 = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight">';
  assert.equal(브랜드폰트.바깥것(구글).length, 0, 'Google Fonts 를 막으면 라틴·키릴이 폴백된다');
  /* `<a href>` 는 이동이지 받아오기가 아니다 — 물면 바깥 링크 단 보고 지면이 전부 빨개진다. */
  assert.equal(브랜드폰트.바깥것('<a href="https://synk.im">홈</a>').length, 0, '바깥 «링크»를 자원으로 센다');
});

/* ── ⑦ 같은 사고가 세 번째로 나지 않게 — 「이름만 부르는」 자리를 막는다 ───
 *
 * 🔴 09-03 에 이 결함이 **두 번** 나왔다. 모양이 달라서 다른 사고로 보였을 뿐 뿌리가 같다.
 *   1차(39벌) — 바깥 CDN 을 부르는데 아티팩트 CSP 가 막았다. 그건 «부르긴 부르는데 못 받는» 것.
 *   2차(42벌) — 스택에 이름만 적고 **아무 데서도 안 불렀다**. 막힌 적이 없어 경고조차 안 떴다.
 *   3차(6벌)  — 위에 더해 이름이 옛 판(`'SUIT'`)이라 스택 순서까지 어긋나 있었다.
 *   ①은 1차만 잡고, ③④는 «이미 아는 지면»만 잡는다. **새로 태어나는 지면**은 셋 다 못 잡는다.
 *
 * 🔑 그래서 술어를 뒤집는다 — 「부르나」가 아니라 «부르면 싣나». 스택에 SUIT 를 적는 순간
 *    그 지면은 이 검사의 분모에 «스스로» 들어온다. 등록부가 없어 낡을 수가 없다.
 *
 * ── 10-03 «싣나»의 길을 셋으로 ──
 *   09-03 의 «싣나»는 «안에 심었나»(`심겼나`) 하나였다. 10-01 부터 SNS 키트 지면은 폴더째 렌더하는
 *   HyperFrames 프로젝트라 서체를 «옆에 둔 파일»로 싣는다. 10-03 에 ⑦ 이 49벌을 잡았는데 그중 36벌은
 *   실제로 SUIT 가 나오는 모양이었고(아래 ⓑⓒ), 나머지 13벌은 만들기 단계의 입력이었다(제외 표).
 *     ⓐ 지면 안에 심었다(`심겼나`) — 파일 하나로 내보내는 지면의 길.
 *     ⓑ 지면이 부르는 저장소 안 스타일시트에 심었다 — 여러 쪽이 서체 한 벌을 나눠 쓰는 묶음
 *        (포트폴리오: `build.cjs` 가 `assets/fonts.css` 를 쓴다).
 *     ⓒ `@font-face` 가 저장소 안 서체 파일을 상대 경로로 싣는다 — 키트 사본
 *        (`tools/SNS키트_영상연결.js` 가 정본을 `assets/synk-kit/fonts/` 로 복사한다).
 *        10-21 — 정본은 `docs/브랜드_폰트/SUIT/` 의 SUIT 파일 전부다: 가변 woff2 와 굵기별 정적 OTF 다섯
 *        (`docs/브랜드_폰트/_먼저 읽어주세요.txt`). 지유 v7 모션 지면이 정적 OTF 를 상대 경로로 실어 실제로는 SUIT 로
 *        굽는데, 가변 woff2 하나와만 대조해서 ⑦ 이 「안 싣는다」로 master CI 를 50회 빨갛게 했다.
 *        바이트 대조는 그대로라 다른 서체·잘린 사본은 여전히 «안 싣는다»다(⑧).
 *   🔑 ⓑⓒ 의 파일은 만들기 단계가 쓰는 사본이라 git 밖에 있는 것이 많다. 그래서 «있나»가 아니라
 *      «정본과 바이트까지 같나»를 문다 — 다른 서체거나 저장소 밖이면 «안 싣는다», 부르는 파일이 없으면 «없음»으로 센다
 *      (⑧ 이 증명). «없음»은 개발 PC 에서는 실패이고, CI 체크아웃에서는 빠진 파일이 «설계상 git 밖»일 때만 건너뛴다.
 *   ⓑⓒ 는 «파일 하나»가 아니라서 ③(자립형·펠트 스킨)과 ④(심은 지면 목록)에는 안 쓴다 — 그 둘은 ⓐ 만 받는다.
 *
 * ── 11-03 CI 건너뜀을 «설계상 git 밖»으로 좁힘 ──
 *   10-03 부터 ⑦ 은 CI 에서 '없음' 을 지면을 가리지 않고 건너뛰었다. 그래서 사본을 git 으로 들고 있어야 하는 지면이
 *   사본을 커밋에서 빠뜨려도 CI 가 초록이었다(10-21 아르곤·Fable — 그때는 ⑨ 두 지면만 닫았다).
 *   이제 빠진 파일마다 묻는다: 그 폴더 `.gitignore` 가 무시하나(`git check-ignore` — 추적 파일은 무시로 안 친다),
 *   아니면 아래 `무시안하는git밖` 표에 사유와 함께 있나. 둘 다 아니면 CI 에서도 빨갛다. 키트 사본은 프로젝트 폴더마다
 *   `.gitignore` 에 `assets/synk-kit/` 를 적는 것이 관례다(⑩ 이 표를, ⑪ 이 이 갈래를 픽스처로 문다).
 */

const 정본폴더 = path.join(루트, 'docs', '브랜드_폰트', 'SUIT');
/** 굵기별 정적 OTF — 가변 woff2 는 `브랜드폰트.woff2()` 가 지문까지 문다. */
const 정적SUIT = () => fs.readdirSync(정본폴더)
  .filter((이름) => /^SUIT-[A-Za-z]+\.otf$/.test(이름))
  .map((이름) => fs.readFileSync(path.join(정본폴더, 이름)));
let 정본서체 = null;
const 정본인가 = (buf) => (정본서체 ||= [브랜드폰트.woff2(), ...정적SUIT()]).some((정본) => buf.equals(정본));

// /prompts/는 빌드가 페이지에 쓰인 문자만 남기고 같은 판의 바이트 수와 해시를 기록한다.
// 다른 지면, 외부 스타일시트, 경로가 다른 파일에는 이 절대 주소를 허용하지 않는다.
const 프롬프트지면 = 'docs/마케팅/맞춤도구/dist/prompts/index.html';
const 프롬프트서체 = 'assets/SUIT-subset.woff2';
const 프롬프트주소 = '/prompts/' + 프롬프트서체;
function 기록과같나(기록, 바이트) {
  return 기록?.bytes === 바이트.length && 기록.sha256 === require('node:crypto').createHash('sha256').update(바이트).digest('hex');
}
function 서체안이름검사(b) {
  if (b.length < 48 || b.toString('ascii', 0, 4) !== 'wOF2' || b.readUInt32BE(8) !== b.length) return false;
  // WOFF2의 표 목록을 지나 Brotli로 압축한 바이트에서 원본의 PostScript 이름을 확인한다.
  let i = 48;
  const 크기 = () => {
    for (let k = 0; k < 5; k++) if (!(b.readUInt8(i++) & 128)) return;
    throw Error('잘못된 WOFF2 길이');
  };
  try {
    for (let t = 0; t < b.readUInt16BE(12); t++) {
      const flags = b.readUInt8(i++), tag = flags & 63;
      if (tag === 63) i += 4;
      크기();
      if ((flags >> 6) !== (tag === 10 || tag === 11 ? 3 : 0)) 크기();
    }
    const data = require('node:zlib').brotliDecompressSync(b.subarray(i, i + b.readUInt32BE(20)), { maxOutputLength: 4 * 1024 * 1024 });
    return data.includes(Buffer.from('SUITVariable-Thin', 'utf16le').swap16());
  } catch { return false; }
}
function 프롬프트빌드인가(html, font, manifest) {
  if (manifest?.tool !== 'prompts' || manifest.path !== '/prompts/' || !manifest.files) return false;
  const page = manifest.files['index.html'];
  return (기록과같나(page, Buffer.from(html)) || 기록과같나(page, Buffer.from(html.replace(/\r\n/g, '\n'))))
    && 기록과같나(manifest.files[프롬프트서체], font) && 서체안이름검사(font);
}

test('프롬프트 빌드의 한글 서체는 페이지와 함께 기록한 SUIT 파일만 인정한다', () => {
  const dir = path.dirname(path.join(루트, 프롬프트지면));
  const manifest = JSON.parse(fs.readFileSync(dir + '.manifest.json', 'utf8'));
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const font = fs.readFileSync(path.join(dir, 프롬프트서체));
  assert.ok(프롬프트빌드인가(html, font, manifest));
  assert.ok(!프롬프트빌드인가(html + '다른 화면', font, manifest));
  assert.ok(!프롬프트빌드인가(html, font.subarray(0, -1), manifest));
  assert.ok(!프롬프트빌드인가(html, font, {...manifest, path: '/다른-주소/'}));
  assert.ok(!서체안이름검사(fs.readFileSync(path.join(dir, 'assets/InterTight-500.woff2'))));
});

/** 저장소(경계) 안의 상대 경로면 그 절대 경로(있든 없든), 아니면 null — data:·https:·`//`·`/` 로 시작하는 주소는 상대 경로가 아니다. */
function 안쪽경로(기준, url, 경계) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(url)) return null;
  let 이름;
  try { 이름 = decodeURIComponent(url.split(/[?#]/)[0]); } catch { return null; }
  const 파일 = path.resolve(기준, 이름);
  const 안 = path.relative(경계, 파일);
  if (!안 || 안.startsWith('..') || path.isAbsolute(안)) return null;
  return 파일;
}
const 있는파일 = (p) => fs.existsSync(p) && fs.statSync(p).isFile();

/** ⑦ 의 술어 — 이 지면이 정본 SUIT 를 실제로 받나(ⓐ·ⓑ·ⓒ 중 하나).
 *  결과: true = 받는다 · false = 안 받는다 · '없음' = 저장소 안의 스타일시트·서체 파일을 부르는데 그 파일이 지금 없다.
 *  부른 = 부른 저장소 안 스타일시트·서체 파일 전부, 빠진 = 그중 지금 없는 것(둘 다 경계 기준 `/` 경로).
 *  '없음' 은 개발 PC 에서는 빨갛고, CI 에서는 빠진 파일이 모두 «설계상 git 밖»일 때만 건너뛴다(⑦). */
function 잰다(파일, 경계 = 루트) {
  const html = fs.readFileSync(파일, 'utf8');
  if (브랜드폰트.심겼나(html)) return { 결과: true, 부른: [], 빠진: [] };            // ⓐ
  let 실음 = false;
  const 부른 = new Set();
  const 빠진 = new Set();
  const 적기 = (p, 있나) => {
    const rel = path.relative(경계, p).split(path.sep).join('/');
    부른.add(rel);
    if (!있나) 빠진.add(rel);
    return 있나;
  };
  const 폴더 = path.dirname(파일);
  // synk.im에서 /assets는 public 기준이다. 다른 지면의 절대 주소는 계속 따라가지 않는다.
  const 홈 = path.join(경계, 'experiences', 'synk-home-v2', 'public');
  const 홈문서 = path.resolve(파일).startsWith(홈 + path.sep);
  const 홈주소 = (url, 자산) => 홈문서 && url.split(/[?#]/)[0] === '/assets/v13/' + 자산
    ? path.join(홈, 'assets', 'v13', 자산) : null;
  const 원천 = [{ 글: html, 기준: 폴더 }];
  for (const [태그] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel\s*=\s*["']?stylesheet\b/i.test(태그)) continue;
    const href = (태그.match(/\bhref\s*=\s*["']([^"']+)["']/i) || [])[1];
    const 공용 = href && 홈주소(href, 'lando.css');
    const css = 공용 || (href && 안쪽경로(폴더, href, 경계));
    if (!css || !적기(css, 있는파일(css))) continue;
    const 원문 = fs.readFileSync(css, 'utf8');
    const 글 = 공용 ? 원문.replace(/\/\*[\s\S]*?\*\//g, '') : 원문;
    // --kr이 없을 때만 쓰는 SUIT 대체 이름을 실제 등록된 이름과 연결한다.
    const 홈글꼴 = 공용 && /var\(\s*--kr\s*,\s*['"]SUIT['"]/.test(html)
      && /--kr\s*:\s*['"]SYNK Sans['"]\s*,/.test(글);
    원천.push({ 글, 기준: path.dirname(css), 홈글꼴 });
  }
  for (const { 글, 기준, 홈글꼴 } of 원천) {
    for (const [면] of 글.matchAll(/@font-face\s*\{[^}]*\}/gi)) {
      const 별칭 = 홈글꼴 && /font-family\s*:\s*['"]SYNK Sans['"]/.test(면);
      if (!별칭 && !/font-family\s*:\s*["']?SUIT\b/i.test(면)) continue;
      for (const [, url] of 면.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi)) {
        const 데이터 = url.match(/^data:font\/woff2[^,]*;base64,(.+)$/i);
        if (데이터) {                                                                 // ⓑ (지면 안의 data URI 는 ⓐ 가 이미 셌다)
          if (정본인가(Buffer.from(데이터[1], 'base64'))) 실음 = true;
          continue;
        }
        if (url === 프롬프트주소 && 글 === html && path.resolve(파일) === path.resolve(경계, 프롬프트지면)) {
          const manifest = 폴더 + '.manifest.json';
          const file = path.join(폴더, 프롬프트서체);
          const hasManifest = 적기(manifest, 있는파일(manifest));
          if (적기(file, 있는파일(file)) && hasManifest &&
              프롬프트빌드인가(html, fs.readFileSync(file), JSON.parse(fs.readFileSync(manifest, 'utf8')))) 실음 = true;
          continue;
        }
        const 서체 = 별칭 ? 홈주소(url, 'fonts/SUIT.woff2') : 안쪽경로(기준, url, 경계);
        if (!서체 || !적기(서체, 있는파일(서체))) continue;
        if (정본인가(fs.readFileSync(서체))) 실음 = true;                               // ⓒ
      }
    }
  }
  return { 결과: 실음 || (빠진.size ? '없음' : false), 부른: [...부른], 빠진: [...빠진] };
}
const 싣나 = (파일, 경계) => 잰다(파일, 경계).결과;

/* ── ⑦ 의 CI 건너뜀이 받는 «무시하지 않는 git 밖 산출물» — `.gitignore` 에 못 넣는 까닭을 줄마다 적는다 (11-03) ──
 * 나머지 git 밖 사본은 그 프로젝트 폴더의 `.gitignore` 가 적는다(키트 사본 `assets/synk-kit/` 등). 이 표는 그 길이
 * 막힌 것만 받는다. 줄이 추적 파일을 덮거나, `.gitignore` 가 이미 덮거나, 아무 지면도 안 부르면 ⑩ 이 빨갛다. */
const 무시안하는git밖 = [
  ['docs/마케팅/포트폴리오_회사소개_20260927/assets/fonts.css', '포트폴리오 쪽 열아홉 벌(`preview.html` · `source/*.html`)이 '
    + '나눠 쓰는 서체 묶음이다. 같은 폴더 `build.cjs` 가 정본 SUIT 를 data URI 로 담아 쓴다(약 1.7MB). `.gitignore` 에 넣으면 '
    + '공간 지킴이의 원본 단계(docs/마케팅 git 무시 파일 · 7일 · 1MB 넘는 것)가 드라이브로 내려 개발 PC 의 ⑦ 이 빨개진다 — '
    + '그래서 무시하지 않고 이 줄로 git 밖임을 적는다.'],
];

/** 빠진 파일(저장소 뿌리 기준 `/` 경로) 중 «설계상 git 밖»인 것 — 그 저장소의 `.gitignore` 가 무시하거나 표에 있다.
 *  `--no-index` 없이 물어 추적 파일은 무시로 치지 않는다 — 무시 규칙 아래 강제로 넣은 사본을 지워도 빨갛다(⑪). */
function git밖인것(빠진, { 저장소 = 루트, 표 = 무시안하는git밖 } = {}) {
  const 밖 = new Set(빠진.filter((rel) => 표.some(([p]) => p === rel)));
  const 물을것 = 빠진.filter((rel) => !밖.has(rel));
  if (!물을것.length) return 밖;
  let 출력 = '';
  try {
    출력 = execFileSync('git', ['-C', 저장소, 'check-ignore', '--stdin', '-z'],
      { input: 물을것.join('\0') + '\0', encoding: 'utf8', maxBuffer: 1 << 24 });
  } catch (e) {
    if (e.status !== 1) throw e;                                                     // 1 = 무시되는 것이 하나도 없다
  }
  for (const rel of 출력.split('\0').filter(Boolean)) 밖.add(rel);
  return 밖;
}

test('⑦ SUIT 를 «이름으로 부르는» 지면은 그 서체를 반드시 싣는다', (t) => {
  const 부르는것 = 추적HTML().filter((rel) => !제외사유(rel) && /['"]SUIT/.test(읽기(rel)));
  assert.ok(부르는것.length > 30,
    `SUIT 를 부르는 지면이 ${부르는것.length}벌뿐이다 — 자가 거의 아무것도 안 재고 있다(09-03 실측 = 79벌).`);
  const 판정 = 부르는것.map((rel) => [rel, 잰다(path.join(루트, rel))]);
  /* '없음'(부르는 서체 파일·스타일시트가 지금 없다)은 CI 체크아웃에서, 빠진 파일이 모두 «설계상 git 밖»일 때만 건너뛴다
     (그 폴더 `.gitignore` 가 무시하거나 `무시안하는git밖` 표에 있다 · 11-03). 개발 PC 에서는 «안 싣는다»와 같이 빨갛다. */
  let 못잰것 = [];
  let 안밖인빠짐 = [];
  if (CI인가()) {
    const 없음 = 판정.filter(([, r]) => r.결과 === '없음');
    const 밖 = git밖인것([...new Set(없음.flatMap(([, r]) => r.빠진))]);
    못잰것 = 없음.filter(([, r]) => r.빠진.every((p) => 밖.has(p))).map(([rel]) => rel);
    안밖인빠짐 = [...new Set(없음.flatMap(([, r]) => r.빠진.filter((p) => !밖.has(p))))];
  }
  if (못잰것.length) t.diagnostic(`CI 체크아웃 — 서체 파일·스타일시트가 설계상 git 밖이라 못 잰 지면 ${못잰것.length}벌`);
  const 빈것 = 판정.filter(([rel, r]) => r.결과 !== true && !못잰것.includes(rel)).map(([rel]) => rel);
  assert.deepEqual(빈것, [],
    `이름만 적고 안 싣는 지면 ${빈것.length}벌 (부르는 지면 ${부르는것.length}벌 중).`
    + ' 안에 심지도, 정본과 같은 서체 파일·스타일시트를 부르지도 않는다 — 시스템 고딕으로 떨어져 있다.'
    + (안밖인빠짐.length
      ? `\n   ⚠ CI — 빠졌는데 git 밖이라고 적힌 곳이 없는 파일: ${안밖인빠짐.slice(0, 3).join(' · ')}`
        + '\n     추적해야 할 사본이면 커밋에서 빠진 것이다(같이 커밋한다). 설계상 git 밖이면 그 폴더 `.gitignore` 에 적는다.'
      : '')
    + `\n   → 심는다: node tools/lib/브랜드폰트.js --심기 ${빈것.slice(0, 3).map((p) => JSON.stringify(p)).join(' ')}`
    + '\n   → 폴더째 렌더하는 키트 지면이면 키트 사본을 다시 넣는다: node tools/SNS키트_영상연결.js <그 프로젝트 폴더>'
    + '\n   → 안 심는 것이 맞으면 위 `제외` 표에 **사유와 함께** 줄을 넣는다(사유 없는 제외는 안 받는다).');
});

/* ── ⑧ ⑦ 의 자가 무는지 — 실저장소가 초록이어도 «싣나»가 헐거워지지 않았음을 픽스처가 증명한다 ── */

test('⑧ «싣나»는 이름만·다른 서체·저장소 밖 파일을 «안 싣는다»로, 없는 파일을 «없음»으로 센다', () => {
  const 정본 = 브랜드폰트.woff2();
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '지면폰트-'));
  const 저장소 = path.join(방, '저장소');
  const 쓰기 = (곳, rel, 내용) => {
    const 파일 = path.join(곳, rel);
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, 내용);
    return 파일;
  };
  const 면 = (src) => `<style>@font-face{font-family:'SUIT Variable';src:url(${src}) format('woff2-variations')}</style>`;
  const 정적면 = (src) => `<style>@font-face{font-family:'SUIT';src:url(${src});font-weight:500}</style>`;
  const 스택 = '<p style="font-family:\'SUIT Variable\',sans-serif">가</p>';
  const 정적 = fs.readFileSync(path.join(정본폴더, 'SUIT-Medium.otf'));
  try {
    쓰기(저장소, '키트/assets/synk-kit/fonts/SUIT-Variable.woff2', 정본);
    쓰기(저장소, '옛판/fonts/SUIT-Variable.woff2', 정본.subarray(0, 정본.length - 1));
    쓰기(저장소, '모션/fonts/SUIT-Medium.otf', 정적);
    쓰기(저장소, '헌모션/fonts/SUIT-Medium.otf', 정적.subarray(0, 정적.length - 1));
    쓰기(방, '밖/SUIT-Variable.woff2', 정본);
    쓰기(저장소, '묶음/assets/fonts.css',
      `@font-face{font-family:'SUIT Variable';src:url(data:font/woff2;base64,${정본.toString('base64')}) format('woff2')}`);
    쓰기(저장소, '헌묶음/assets/fonts.css',
      `@font-face{font-family:'SUIT Variable';src:url(data:font/woff2;base64,${정본.subarray(1).toString('base64')}) format('woff2')}`);
    const 판 = {
      이름만: 쓰기(저장소, '이름만.html', 스택),
      없는파일: 쓰기(저장소, '없는파일/index.html', 면('"fonts/SUIT-Variable.woff2"') + 스택),
      다른서체: 쓰기(저장소, '옛판/index.html', 면('"fonts/SUIT-Variable.woff2"') + 스택),
      저장소밖: 쓰기(저장소, '바깥/index.html', 면('"../../밖/SUIT-Variable.woff2"') + 스택),
      다른서체CSS: 쓰기(저장소, '헌묶음/source/쪽.html', '<link rel="stylesheet" href="../assets/fonts.css">' + 스택),
      빠진CSS: 쓰기(저장소, '빈묶음/source/쪽.html', '<link rel="stylesheet" href="../assets/fonts.css">' + 스택),
      키트사본: 쓰기(저장소, '키트/index.html', 면('"assets/synk-kit/fonts/SUIT-Variable.woff2"') + 스택),
      묶음CSS: 쓰기(저장소, '묶음/source/쪽.html', '<link href="../assets/fonts.css" rel="stylesheet">' + 스택),
      정적사본: 쓰기(저장소, '모션/index.html', 정적면('"fonts/SUIT-Medium.otf"') + 스택),
      잘린정적: 쓰기(저장소, '헌모션/index.html', 정적면('"fonts/SUIT-Medium.otf"') + 스택),
    };
    const 잰것 = Object.fromEntries(Object.entries(판).map(([이름, 파일]) => [이름, 싣나(파일, 저장소)]));
    assert.deepEqual(잰것, {
      이름만: false, 없는파일: '없음', 다른서체: false, 저장소밖: false, 다른서체CSS: false, 빠진CSS: '없음', 키트사본: true, 묶음CSS: true,
      정적사본: true, 잘린정적: false,
    });
    const 홈 = 'experiences/synk-home-v2/public/';
    const 문서 = '<link rel="stylesheet" href="/assets/v13/lando.css?v=1"><style>h1{font-family:var(--kr,"SUIT",sans-serif)}</style>';
    const 쪽 = 쓰기(저장소, 홈 + 'en/job/index.html', 문서);
    const 공용 = "@font-face{font-family:'SYNK Sans';src:url(/assets/v13/fonts/SUIT.woff2)}:root{--kr:'SYNK Sans','SUIT',sans-serif}";
    const CSS = 쓰기(저장소, 홈 + 'assets/v13/lando.css', 공용);
    assert.equal(싣나(쪽, 저장소), '없음');
    const 사본 = 쓰기(저장소, 홈 + 'assets/v13/fonts/SUIT.woff2', 정본.subarray(1));
    assert.equal(싣나(쪽, 저장소), false);
    fs.writeFileSync(사본, 정본);
    assert.equal(싣나(쪽, 저장소), true);
    assert.equal(싣나(쓰기(저장소, '다른사이트/index.html', 문서), 저장소), false);
    fs.writeFileSync(CSS, 공용.replace('--kr:', '--other:'));
    assert.equal(싣나(쪽, 저장소), false);
    fs.writeFileSync(CSS, 공용.replace('url(/assets', 'url(https://example.org/assets'));
    assert.equal(싣나(쪽, 저장소), false);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

/* ── ⑨ 옆에 둔 서체 사본을 «추적»하는 지면 — ⑦ 의 CI 건너뜀에 숨지 않게 (2026-10-21) ──
 *
 * 🔴 ⑦ 은 '없음'(부르는 서체 파일이 없다)을 CI 에서 «지면을 가리지 않고» 건너뛴다 — 키트 사본·빌드 산출물이
 *    설계상 git 밖이라서다. 그런데 사본을 git 이 들고 있는 지면은, 사본을 커밋에서 빠뜨리거나 나중에 지우면
 *    공개본 한글이 시스템 고딕으로 떨어지는데도 CI 가 초록이다. 개발 PC 의 «CI 없이 빨갛다»도 워크트리에서는
 *    안전망이 못 된다(워크트리는 CI=1 로 돌리고, CI 없이는 git 밖 34벌 때문에 이미 빨갛다). (10-21 아르곤·Fable)
 * 🔑 그래서 그런 지면만 여기 적고 CI 와 무관하게 «싣는다»(true)를 단언한다. ④ 와 같은 양성 목록이다 —
 *    새로 태어나는 지면은 그대로 ⑦ 이 잡고, 이 목록은 «사본을 추적한다»고 정한 지면만 받는다.
 * ⇒ 11-03 부터 ⑦ 도 CI 에서 «설계상 git 밖»(`.gitignore` 가 무시 · `무시안하는git밖` 표)인 빠짐만 건너뛰어 같은 구멍을
 *    지면 전체에서 닫는다. 이 목록은 «이 두 지면은 사본이 있어야 한다»는 이름 박은 양성으로 그대로 둔다. */
const 사본을추적하는지면 = [
  /* synk.im LAB 도구 — 같은 폴더 assets/fonts/SUIT-Variable.woff2(정본 사본)를 preload 로 싣는다.
     base64 로 심으면(--심기) HTML 이 830KB 를 넘어 느린 4G 첫 화면이 0.7→4.5초라 사본을 택했다(현장 노트 배포_공개). */
  'docs/마케팅/맞춤도구/nombre/index.html',
  'docs/마케팅/맞춤도구/rl/index.html',
];

test('⑨ 옆에 둔 서체 사본을 추적하는 지면은 CI 에서도 그 사본을 싣는다', () => {
  const 없는것 = 사본을추적하는지면.filter((rel) => !fs.existsSync(path.join(루트, rel)));
  assert.deepEqual(없는것, [], `목록이 낡았다 — 없는 지면 ${없는것.length}벌. 지웠으면 이 목록에서도 지운다.`);
  const 빈것 = 사본을추적하는지면.filter((rel) => 싣나(path.join(루트, rel)) !== true);
  assert.deepEqual(빈것, [],
    `옆 서체 사본이 없거나 정본과 다른 지면 ${빈것.length}벌 (${사본을추적하는지면.length}벌 중) — CI 체크아웃에 사본이 없으면 커밋에서 빠진 것이다.`
    + '\n   → 정본을 다시 놓고 같이 커밋한다: cp docs/브랜드_폰트/SUIT/SUIT-Variable.woff2 <그 지면 폴더>/assets/fonts/');
});

/* ── ⑩ ⑦ 의 «무시하지 않는 git 밖» 표가 낡지 않았나 — ⑤ 처럼 목록이 낡으면 목록이 운다 (11-03) ── */

test('⑩ 무시하지 않는 git 밖 표의 줄은 추적 밖이고, .gitignore 가 안 덮고, 어떤 지면이 실제로 부른다', () => {
  const 추적 = new Set(execFileSync('git', ['-C', 루트, 'ls-files', '-z', '--', ...무시안하는git밖.map(([p]) => p)],
    { encoding: 'utf8' }).split('\0').filter(Boolean));
  const 무시됨 = git밖인것(무시안하는git밖.map(([p]) => p), { 표: [] });
  const 부른것 = new Set(추적HTML().filter((rel) => !제외사유(rel) && /['"]SUIT/.test(읽기(rel)))
    .flatMap((rel) => 잰다(path.join(루트, rel)).부른));
  const 흠 = 무시안하는git밖.flatMap(([p, 왜]) => [
    !왜 && `${p} — 사유가 없다`,
    추적.has(p) && `${p} — git 이 추적한다(git 밖이 아니다 · 이 줄이 빠진 사본을 CI 에서 숨긴다)`,
    무시됨.has(p) && `${p} — .gitignore 가 이미 덮는다(이 줄은 죽었다)`,
    !부른것.has(p) && `${p} — 부르는 지면이 없다(지면이 옮겨졌거나 지워졌다)`,
  ].filter(Boolean));
  assert.deepEqual(흠, [], `낡은 줄 ${흠.length}개 — 죽은 줄을 두면 다음 사람이 「이미 판정된 자리」로 읽는다.`);
});

/* ── ⑪ ⑦ 의 CI 갈래가 무는지 — 무시된 사본·표의 산출물만 건너뛰고, 빠뜨린 사본·지운 추적 사본은 남긴다 (11-03) ── */

test('⑪ CI 건너뜀은 .gitignore 가 무시하는 사본과 표의 산출물만 받는다 — 빠뜨린 사본·지운 추적 사본은 안 받는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '지면폰트git-'));
  const 쓰기 = (rel, 내용) => {
    const 파일 = path.join(방, rel);
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, 내용);
    return 파일;
  };
  const git = (...args) => execFileSync('git', ['-C', 방, ...args], { stdio: ['ignore', 'pipe', 'ignore'] });
  const 스택 = '<p style="font-family:\'SUIT Variable\',sans-serif">가</p>';
  const 키트면 = `<style>@font-face{font-family:'SUIT Variable';src:url("assets/synk-kit/fonts/SUIT-Variable.woff2")}</style>${스택}`;
  try {
    git('init', '-q');
    쓰기('무시함/.gitignore', 'assets/synk-kit/\n');
    쓰기('추적함/.gitignore', 'assets/synk-kit/\n');
    const 판 = {
      무시함: 쓰기('무시함/index.html', 키트면),                                         // 폴더가 키트 사본을 git 밖이라고 적었다
      빠뜨림: 쓰기('빠뜨림/index.html', 키트면),                                         // 아무도 git 밖이라고 안 적었다 = 커밋에서 빠졌다
      추적함: 쓰기('추적함/index.html', 키트면),                                         // 무시 규칙 아래 강제로 추적하던 사본을 지웠다
      표: 쓰기('표/source/쪽.html', `<link rel="stylesheet" href="../assets/fonts.css">${스택}`),
    };
    쓰기('추적함/assets/synk-kit/fonts/SUIT-Variable.woff2', 브랜드폰트.woff2());
    git('add', '-f', '추적함/assets/synk-kit/fonts/SUIT-Variable.woff2');
    fs.rmSync(path.join(방, '추적함/assets'), { recursive: true, force: true });
    const 잰것 = Object.fromEntries(Object.entries(판).map(([이름, 파일]) => [이름, 잰다(파일, 방)]));
    assert.deepEqual(Object.values(잰것).map((r) => r.결과), ['없음', '없음', '없음', '없음'], '픽스처가 «없음»을 못 만든다');
    const 밖 = git밖인것(Object.values(잰것).flatMap((r) => r.빠진),
      { 저장소: 방, 표: [['표/assets/fonts.css', '픽스처 — 무시하지 않는 빌드 산출물']] });
    const 건너뜀 = Object.entries(잰것).filter(([, r]) => r.빠진.every((p) => 밖.has(p))).map(([이름]) => 이름);
    assert.deepEqual(건너뜀, ['무시함', '표']);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});
