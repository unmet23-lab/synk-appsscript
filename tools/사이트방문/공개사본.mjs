import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parse } from 'acorn';
import { buildSync } from 'esbuild';
import { parse as parseHtml } from 'parse5';
import 범위도구 from './측정범위.js';
import 행동목록 from './핵심행동목록.json' with { type: 'json' };
import { FILES as 유학자료, SOURCE_DIR as 유학정본, sha256 } from '../../experiences/study-cost-check/sync-data.mjs';

const 도구폴더 = import.meta.dirname;
// 관용구 소리 이름의 정본. 굽기 설정(읽을 글 · seed · 목소리 · tempo)이 바뀌면 이름이 바뀌어 옛 mp3를 싣지 않는다
const { sayAudio: 관용구소리이름 } = createRequire(import.meta.url)('../build-idiom-daily.js');
const 임시루트 = path.resolve(도구폴더, '../../.tmp');
const 방문자산 = '/assets/v10/visit-count.js?v=37cff7e301e4';
const 함께쓰는상자 = '/assets/me/me.js'; // SYNK 앱들이 함께 쓰는 상자(experiences/play-common/me). 사본 밖에 한 벌만 놓는다
const 관용구 = '/korean/idioms/';
const 업무 = '/shift/ai-one-task/';
const 진단 = '/studio/fit/';
const 유학 = '/study-abroad/check/';
const 맞춤진단 = '/diagnosis/';
const 영문진단 = '/en/diagnosis/';
const 영문광고진단 = '/en/studio/fit/';
const 모의시험 = '/korean/topik-mock/';
const 만료확인 = '/study-abroad/topik-expiry/';
const 한글이름 = '/korean/name/';
// 60초 진단 두 언어 화면이 서로 가리키는 hreflang 대체 주소(rel="alternate" link의 href로만 받는다)
const 진단대체주소 = ['https://synk.im/diagnosis/', 'https://synk.im/en/diagnosis/'];
// 60초 광고 견적 진단 두 언어 화면이 서로 가리키는 hreflang 대체 주소
const 광고진단대체주소 = ['https://synk.im/studio/fit/', 'https://synk.im/en/studio/fit/'];
const 송신주입 = "import('./core-action.mjs').then(module => module.sendCoreAction()).catch(() => {});";

function 하나(목록, 무엇) {
  if (목록.length !== 1) throw new Error(무엇 + ' 한 곳을 기대했는데 ' + 목록.length + '곳입니다. 원본을 확인하세요.');
  return 목록[0];
}

function 함수문장(문장들, 이름) {
  return 하나(문장들.filter(n => n.type === 'FunctionDeclaration' && n.id?.name === 이름), 이름).body.body;
}

function 클래스요소(n, 이름) {
  return n?.callee?.name === 'h' && n.arguments[1]?.properties?.some(p =>
    (p.key?.name ?? p.key?.value) === 'class' && p.value.value === 이름);
}

function 진행그림속성(문장들) {
  const 반환 = 하나(함수문장(문장들, 'top').filter(n => n.type === 'ReturnStatement'), '관용구 머리글');
  const 자식 = 반환.argument?.arguments || [];
  const 진행 = 하나(자식.filter(n => 클래스요소(n, 'steps') && n.arguments[0]?.value === 'div'), '관용구 진행 표시');
  const 속성 = 진행.arguments[1];
  하나(속성.properties.filter(p => p.key?.value === 'aria-label'), '관용구 진행 이름');
  const 역할 = 속성.properties.filter(p => (p.key?.name ?? p.key?.value) === 'role');
  if (역할.length && (역할.length !== 1 || 역할[0].value.value !== 'img')) throw new Error('관용구 진행 표시의 역할을 확인하세요.');
  return 역할.length ? null : 속성.start + 1;
}

function 빈칸지시요소(문장들) {
  const 질문 = 함수문장(문장들, 'questionHead');
  const 빈칸 = 하나(질문.filter(n => n.type === 'IfStatement' && n.test.operator === '===' &&
    n.test.left?.object?.name === 'q' && n.test.left.property?.name === 'format' && n.test.right.value === 'blank'), '빈칸 문제');
  const 요소들 = 빈칸.consequent.body.map(n => n.expression?.arguments?.[0]);
  return 하나(요소들.filter(n => 클래스요소(n, 'ask')), '빈칸 지시문').arguments[0];
}

// 복사 함수 몸에서 `복사문` 바로 뒤의 `if (ok) { ... } else { ... }` 한 곳을 찾아(`else if`는 거부) 성공 블록 첫 줄에 송신을 넣는다.
function 복사성공주입(코드, 몸, 복사문, 들여쓰기) {
  const 복사 = 하나(몸.filter(n => 코드.slice(n.start, n.end) === 복사문), 복사문);
  const 성공 = 하나(몸.filter(n => n.type === 'IfStatement' && n.test.type === 'Identifier' && n.test.name === 'ok'), '복사 성공 분기');
  if (몸.indexOf(성공) !== 몸.indexOf(복사) + 1 || 성공.consequent.type !== 'BlockStatement' ||
    성공.alternate?.type !== 'BlockStatement') {
    throw new Error('복사 성공과 실패 분기 구조가 달라졌습니다.');
  }
  const 자리 = 성공.consequent.start + 1;
  return 코드.slice(0, 자리) + '\n' + 들여쓰기 + 송신주입 + 코드.slice(자리);
}

function 관용구주입(코드, 문장들) {
  const 소스 = n => 코드.slice(n.start, n.end);
  const 위치 = (문장들, 본문) => 하나(문장들.filter(n => 소스(n) === 본문), 본문);
  const 몸 = 함수문장(문장들, 'pick');
  const 답 = 위치(몸, 'state = answer(state, today, index, opt.correct);');
  const 저장 = 위치(몸, 'store.save(state);');
  const 날 = 위치(몸, 'const day = state.days[today];');
  const 끝 = 위치(몸, 'const last = isDone(day);');
  if (!(답.end <= 저장.start && 저장.end <= 날.start && 날.end <= 끝.start)) throw new Error('답 확정 순서가 달라졌습니다.');
  // 원본에 같은 이름이 있으면 중복 선언이 되므로 원본 어디에도 없는 내부 이름을 고른다.
  const 쓰임 = 이름 => new RegExp('(?<![\\p{L}\\p{N}_$])' + 이름.replaceAll('$', '\\$') + '(?![\\p{L}\\p{N}_$])', 'u').test(코드);
  let 직전완료 = '__synkWasDone';
  for (let i = 1; 쓰임(직전완료); i++) 직전완료 = '__synkWasDone_' + i;
  const 수정 = [[답.start, 답.start, 'const ' + 직전완료 + ' = isDone(state.days[today]);\n  '],
    [끝.end, 끝.end, '\n  if (!' + 직전완료 + ' && last) ' + 송신주입]];
  const 진행자리 = 진행그림속성(문장들);
  if (진행자리 !== null) 수정.push([진행자리, 진행자리, " role: 'img',"]);
  const 지시 = 빈칸지시요소(문장들);
  if (!['p', 'h1'].includes(지시.value)) throw new Error('빈칸 지시문의 제목 구조를 확인하세요.');
  if (지시.value === 'p') 수정.push([지시.start, 지시.end, "'h1'"]);
  let 사본 = 코드;
  for (const [시작, 끝, 글] of 수정.sort((a, b) => b[0] - a[0])) 사본 = 사본.slice(0, 시작) + 글 + 사본.slice(끝);
  return 사본;
}

// 모의시험: 실전 결과가 처음 열릴 때 한 번 불리는 markComplete() 몸의 첫머리에 송신 한 줄을 넣는다.
// 부르는 곳은 closedView의 closed-go 버튼 onclick 블록의 셋째(마지막) 최상위 문장 하나뿐이어야 한다. 블록의 세 문장(맨 위로 · 다음 단계 ·
// 실전 첫 결과에서만 markComplete)이 모두 원문 그대로가 아니면(앞 문장을 return;으로 바꿔 부름을 건너뛰는 경우 포함), 다른 if나 블록에
// 감싸이거나, 블록의 문장 수가 달라지거나, 실전 첫 결과의 조건이 달라지면 행동을 잘못 세므로 멈춘다.
// 줄끝유지 화면이라 코드는 원문 그대로다(CRLF 포함). 넣는 줄의 줄끝도 원문의 그 자리 줄끝을 따른다.
const 모의시험완료부름 = "if (last && !ui.paused && !EMBED && ui.state?.stage === 'result' && ui.state.mode === 'real') markComplete();";
const 모의시험결과몸 = ['window.scrollTo({ top: 0 });', 'update(advance(ui.state));', 모의시험완료부름];
function 모의시험주입(코드, 문장들) {
  const 거부 = () => { throw new Error('실전 결과를 처음 여는 자리(markComplete를 부르는 곳)가 달라졌습니다.'); };
  const 함수 = 하나(문장들.filter(n => n.type === 'FunctionDeclaration' && n.id?.name === 'markComplete'), 'markComplete');
  if (이름자리(문장들, 'markComplete').length !== 2 || 코드.split(모의시험완료부름).length !== 2) 거부();
  const 닫힘 = 하나(문장들.filter(n => n.type === 'FunctionDeclaration' && n.id?.name === 'closedView'), 'closedView');
  const 버튼들 = [];
  const 찾기 = 노드 => {
    if (Array.isArray(노드)) { 노드.forEach(찾기); return; }
    if (!노드?.type) return;
    if (노드.type === 'ObjectExpression' && 노드.properties.some(p => p.type === 'Property' && !p.computed &&
      (p.key?.name ?? p.key?.value) === 'data-key' && p.value?.type === 'Literal' && p.value.value === 'closed-go')) 버튼들.push(노드);
    for (const 자식 of Object.values(노드)) if (자식 && typeof 자식 === 'object') 찾기(자식);
  };
  찾기(닫힘.body);
  const 버튼 = 하나(버튼들, 'closed-go 버튼');
  const 누름 = 하나(버튼.properties.filter(p => p.type === 'Property' && !p.computed && (p.key?.name ?? p.key?.value) === 'onclick'), 'closed-go onclick');
  if (누름.value?.type !== 'ArrowFunctionExpression' || 누름.value.body?.type !== 'BlockStatement') 거부();
  const 몸 = 누름.value.body.body;
  if (몸.length !== 모의시험결과몸.length || 몸.some((문장, i) => 코드.slice(문장.start, 문장.end).trim() !== 모의시험결과몸[i])) 거부();
  const 셋째 = 몸[2];
  if (셋째.type !== 'IfStatement' || 이름자리(셋째, 'markComplete').length !== 1) 거부();
  const 자리 = 함수.body.start + 1;
  const 줄끝 = 코드.startsWith('\r\n', 자리) ? '\r\n' : '\n';
  return 코드.slice(0, 자리) + 줄끝 + '  ' + 송신주입 + 코드.slice(자리);
}

// 만료일 확인: 빈 표시 함수 셋(markResult · markCalendar · markLevel)의 첫 줄에 제 행동 이름을 넘기는 송신 한 줄씩을 넣는다.
// 표시 함수는 인자가 없고 몸이 비어 있어야 하며, 정한 함수의 맨 위 첫 문장 한 곳에서만 불려야 한다. 조건에 감싸이거나 다른 데서도
// 부르거나 값을 넘기면 멈춘다(날짜가 송신 쪽으로 건너갈 길을 두지 않는다).
const 만료확인표시 = [['markResult', 'showResult', 'topik_expiry_result'], ['markCalendar', 'saveCalendar', 'topik_expiry_calendar'],
  ['markLevel', 'openLevel', 'topik_expiry_level']];
const 이름표시 = [['markSave', 'showCard', 'name_hangul_card_save'], ['markReserve', 'openReserve', 'name_hangul_to_reserve'],
  ['markGift', 'openGift', 'name_hangul_gift_quote'], ['markGiftSent', 'showGiftSent', 'name_hangul_gift_sent']];
function 여러행동주입(코드, 문장들, 표시목록) {
  const 수정 = 표시목록.map(([표시, 부르는함수, 행동]) => {
    const 함수 = 하나(문장들.filter(n => n.type === 'FunctionDeclaration' && n.id?.name === 표시), 표시);
    const 첫문장 = 함수문장(문장들, 부르는함수)[0];
    if (함수.params.length || 함수.async || 함수.generator || 함수.body.body.length || 이름자리(문장들, 표시).length !== 2 ||
      !첫문장 || 코드.slice(첫문장.start, 첫문장.end) !== 표시 + '();') {
      throw new Error(표시 + '를 부르는 자리가 달라졌습니다(' + 부르는함수 + '의 첫 문장 한 곳이어야 합니다).');
    }
    return [함수.body.start + 1, "\n  import('./core-action.mjs').then(module => module.sendCoreAction('" + 행동 + "')).catch(() => {});"];
  });
  return 수정.sort((a, b) => b[0] - a[0]).reduce((사본, [자리, 글]) => 사본.slice(0, 자리) + 글 + 사본.slice(자리), 코드);
}

// 유학 확인 화면: 공개할 generated/ 자료가 PATH 정본(experiences/path-app/)과 1바이트라도 다르면 낡은 사본이므로 막는다.
function 유학자료검사(파일들) {
  for (const 이름 of 유학자료) {
    const 사본 = 파일들.get('generated/' + 이름);
    const 정본 = sha256(fs.readFileSync(path.join(유학정본, 이름)));
    if (!사본 || sha256(사본) !== 정본) {
      throw new Error('generated/' + 이름 + '가 PATH 정본과 다릅니다. node experiences/study-cost-check/sync-data.mjs로 다시 복사하세요.');
    }
  }
}

// 이 도구가 사본을 만들지 않고 제 공개 빌드가 송신까지 맡는 화면. 핵심행동목록.json에는 있고 아래 화면규칙에는 없다.
// /world/는 tools/build-world-app-public.mjs가 싣고 보내는 코드는 experiences/synk-world-app/world-core-action.mjs다.
// 솔리오 두 쪽은 홈페이지에서 /shift/solio/daily.js를 직접 싣는다.
// /korean/mongle/(미리 서울)은 앱이 /atlas/를 절대 경로로 불러 사본을 만들 수 없고, 보내는 코드는 experiences/mongle-app/lib/core-action.mjs다.
// 몽골어 유학 쪽 일곱(/study-abroad/mn/…)은 tools/build-path-mn-pages.js가 짓고, 보내는 코드는 public/study-abroad/mn/assets/check-action.js다.
export const 몽골어유학쪽 = Object.freeze(['/study-abroad/mn/', '/study-abroad/mn/jbnu-ug/', '/study-abroad/mn/jbnu-lang/', '/study-abroad/mn/wku-ug/', '/study-abroad/mn/wku-lang/', '/study-abroad/mn/jj-ug/', '/study-abroad/mn/this-week/']);
// /shift/ai-homework/(7일 AI 숙제)는 홈페이지 public/에 바로 있어 홈과 함께 싣고, 보내는 코드는 public/shift/ai-homework/core-action.mjs다.
// /level/(SYNK LEVEL 문)은 experiences/synk-level/tools/build-synk-level.mjs가 짓고, 보내는 코드는 experiences/synk-level/lib/level-action.mjs다.
// /reserve/(사전예약)은 experiences/synk-reserve/build.mjs가 짓고, 보내는 코드는 experiences/synk-reserve/src/app.js다.
export const 따로싣는화면 = new Set(['/world/', '/shift/solio/', '/en/shift/', '/korean/mongle/', ...몽골어유학쪽, '/shift/ai-homework/', '/level/', '/reserve/']);

// 공개 화면 등록표. 화면을 더할 때는 여기에 한 줄을 더하고 핵심행동목록.json에도 같은 행동을 적는다.
// (Artist · Contents 허브 네 쪽은 사본을 만들지 않고 public/assets/v13/hub-action.js가 직접 보내므로 목록에만 있다.)
// (유학 안내 홈 두 쪽 /study-abroad/, /en/study-abroad/도 사본 없이 public/assets/v13/study-home.js가 앱 열기를 직접 보내므로 목록에만 있다.)
// 앱파일(없으면 app.js) · 맨상대주소 · 객체fetch · CSP연결 · 문항파일은 그 칸을 적은 화면에만 걸린다. 칸이 없는 화면의 판정은 그대로다.
// 필수파일의 차례가 누락 안내의 차례다. 방문필수가 참이면 원본이 visit-count.js를 직접 실어야 하고, 아니면 사본에 자동으로 넣는다.
export const 화면규칙 = new Map([
  [관용구, {
    이름: '관용구', 행동: 'idiom_daily_complete', 방문필수: true,
    필수파일: ['index.html', 'app.js', 'core.mjs', 'share-card.mjs', 'style.css', 'data.json', 'assets/suit-idiom.woff2', 'assets/InterTight-700.woff2', 'assets/brand/synk-master-dark.svg', 'assets/brand/favicon.svg'],
    // 따라 말할 문장의 소리. 폴더 바로 아래 .mp3만, data.json의 example.audio가 가리키는 이름과 정확히 같은 집합일 때만 싣는다
    필수폴더: ['assets/say'],
    // data.json의 소리 주소가 지금 굽기 설정으로 정해지는 이름(tools/build-idiom-daily.js)과 글자 그대로 같아야 한다
    소리이름: 관용구소리이름,
    앱주입: 관용구주입,
    // 직역 문제의 보조 영문만 같은 상자에서 이미 쓰는 보조 글자색으로 맞춘다.
    스타일보강: '.literal>.en[lang=en]{color:var(--muted)}',
  }],
  [업무, {
    이름: 'SHIFT', 행동: 'ai_one_task_copy', 방문필수: false,
    필수파일: ['index.html', 'app.js', 'core.mjs', 'style.css', 'data.mjs', 'share-card.mjs', 'assets/suit-one-task.woff2', 'assets/OFL.txt', 'assets/brand/synk-master-dark.svg', 'assets/brand/favicon.svg'],
    앱주입: (코드, 문장들) => 복사성공주입(코드, 함수문장(함수문장(문장들, 'renderFill'), 'doCopy'),
      'const ok = await copyText(p.text);', '      '),
  }],
  [진단, {
    이름: '광고 진단', 행동: 'studio_fit_brief_copy', 방문필수: false,
    필수파일: ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'handoff.mjs', 'share-card.mjs', 'style.css', 'assets/suit-studio-fit.woff2',
      'assets/inter-tight-studio-fit.woff2', 'assets/dm-mono-studio-fit.woff2', 'assets/OFL.txt', 'assets/brand/synk-master-dark.svg', 'assets/brand/favicon.svg'],
    // 사본 밖으로 나가는 fetch는 이 표의 이름만 된다. 모듈이 그 이름을 이 주소 그대로의 const로 내보내고, 부르는 쪽이 그 모듈에서
    // 가져온 바인딩을 가리거나 바꾸지 않은 채 fetch의 첫 인자로 직접 넘길 때만 통과한다.
    허용API: {
      AUDIT_URL: { 모듈: 'audit.mjs', 주소: 'https://workspace.synk.im/pulse/api/free-audit' },
      HANDOFF_REDEEM_URL: { 모듈: 'handoff.mjs', 주소: 'https://workspace.synk.im/api/public/handoff/redeem' },
    },
    대체주소: 광고진단대체주소,
    앱주입: (코드, 문장들) => 복사성공주입(코드, 함수문장(문장들, 'doCopy'), 'const ok = await copyText(memoText);', '    '),
  }],
  [유학, {
    이름: '유학 확인', 행동: 'path_study_check_copy', 방문필수: false,
    필수파일: ['index.html', 'app.js', 'core.mjs', 'i18n.mjs', 'share-card.mjs', 'style.css', 'generated/study-data.mjs', 'generated/study-shape.mjs',
      'assets/suit-study-check.woff2', 'assets/inter-tight-study-check.woff2', 'assets/dm-mono-study-check.woff2', 'assets/OFL.txt', 'assets/brand/synk-master-dark.svg', 'assets/brand/favicon.svg'],
    앱주입: (코드, 문장들) => 복사성공주입(코드, 함수문장(문장들, 'doCopy'), 'const ok = await copyText(summaryText, isStillCurrent);', '    '),
    사전검사: 유학자료검사,
  }],
  [맞춤진단, {
    이름: '60초 진단', 행동: 'boss_diagnosis_copy', 방문필수: true,
    필수파일: ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'handoff-client.mjs', 'share-card.mjs', 'style.css'],
    // 사본 밖 synk.im 공용 자산. HTML의 src · href와 CSS의 url()이 이 절대 경로와 글자 그대로 같을 때만 통과한다.
    // 그 밖의 절대 경로와 외부 주소는 다른 화면과 같이 막는다(<link rel="canonical">만 이 화면의 공식 주소를 따로 허용한다)
    공용자산: ['/assets/v13/fonts/SUIT.woff2', '/assets/v13/fonts/InterTight-Variable.woff2', '/assets/v13/img/favicon.svg',
      '/assets/favicon-synk-20260919-32.png', '/assets/v13/img/synk-master-dark.svg'],
    허용API: {
      HANDOFF_ENDPOINT: { 모듈: 'handoff-client.mjs', 주소: 'https://workspace.synk.im/api/public/handoff' },
      HANDOFF_WITHDRAW_URL: { 모듈: 'handoff-client.mjs', 주소: 'https://workspace.synk.im/api/public/handoff/withdraw' },
    },
    대체주소: 진단대체주소,
    앱주입: (코드, 문장들) => 복사성공주입(코드, 함수문장(함수문장(문장들, 'deliverableSection'), 'doCopy'), 'const ok = await copyText(d.text);', '      '),
  }],
  [영문진단, {
    이름: '영문 60초 진단', 행동: 'boss_diagnosis_en_copy', 방문필수: true,
    필수파일: ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'handoff-client.mjs', 'share-card.mjs', 'style.css'],
    공용자산: ['/assets/v13/fonts/SUIT.woff2', '/assets/v13/fonts/InterTight-Variable.woff2', '/assets/v13/img/favicon.svg',
      '/assets/favicon-synk-20260919-32.png', '/assets/v13/img/synk-master-dark.svg'],
    허용API: {
      HANDOFF_ENDPOINT: { 모듈: 'handoff-client.mjs', 주소: 'https://workspace.synk.im/api/public/handoff' },
      HANDOFF_WITHDRAW_URL: { 모듈: 'handoff-client.mjs', 주소: 'https://workspace.synk.im/api/public/handoff/withdraw' },
    },
    대체주소: 진단대체주소,
    앱주입: (코드, 문장들) => 복사성공주입(코드, 함수문장(함수문장(문장들, 'deliverableSection'), 'doCopy'), 'const ok = await copyText(d.text);', '      '),
  }],
  [영문광고진단, {
    이름: '영문 광고 진단', 행동: 'studio_fit_en_brief_copy', 방문필수: true,
    필수파일: ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'handoff.mjs', 'share-card.mjs', 'style.css'],
    공용자산: ['/assets/v13/fonts/SUIT.woff2', '/assets/v13/fonts/InterTight-Variable.woff2', '/assets/v13/img/favicon.svg',
      '/assets/favicon-synk-20260919-32.png', '/assets/v13/img/synk-master-dark.svg'],
    // 1장 광고 진단서는 브라우저 안에서만 만들어 바깥 요청은 진단 인계 코드 꺼내기 하나뿐이다
    허용API: { HANDOFF_REDEEM_URL: { 모듈: 'handoff.mjs', 주소: 'https://workspace.synk.im/api/public/handoff/redeem' } },
    대체주소: 광고진단대체주소,
    앱주입: (코드, 문장들) => 복사성공주입(코드, 함수문장(문장들, 'doCopy'), 'const ok = await copyText(memoText);', '    '),
  }],
  // 원본은 node experiences/topik-mock/build.mjs가 지은 experiences/topik-mock/dist/다(src가 아니다).
  [모의시험, {
    이름: 'TOPIK 모의시험', 행동: 'topik_mock_complete', 방문필수: false,
    앱파일: 'app.mjs',
    필수파일: ['index.html', 'app.css', 'fonts.css', 'app.mjs', 'exam.mjs', 'copy.mjs', 'chart.mjs', 'writing.mjs', 'card.mjs', 'og.png',
      'brand/synk-master-white.svg', 'brand/favicon.svg', 'brand/favicon-32.png', 'brand/apple-touch-icon.png', 'vendor/world-writing-check.mjs',
      // 앱 안 모드(?embed=level, 12-18): embed.mjs와 부모와 함께 쓰는 약속 모듈(build.mjs가 play-common에서 옮긴다).
      // embed.html은 SYNK LEVEL 앱의 틀이 여는 입구다. 이 사본이 방문 셈을 index.html에만 넣으므로 앱 안에서 푼 회는 이 쪽의 방문과 완주로 세지 않는다.
      // build.mjs가 index.html에 검색 제외(noindex)와 측정 제외(synk-visit-scope)만 더해 짓는다.
      'embed.mjs', 'vendor/level-full-mock.mjs', 'embed.html',
      'fonts/SUIT-Variable.woff2', 'fonts/InterTight-Variable.woff2', 'fonts/DMMono-Regular.woff2', 'fonts/DMMono-Medium.woff2',
      'fonts/SUIT-OFL.txt', 'fonts/InterTight-OFL.txt', 'fonts/DMMono-OFL.txt', 'data/topik-i-m01.json', 'data/topik-ii-m01.json'],
    // 그림과 소리는 시험지가 가리키는 이름과 정확히 같은 집합일 때만 싣는다. 안실음은 원본에 있어도 되지만 싣지 않는 내부 기록이다.
    문항파일: { 자료: ['data/topik-i-m01.json', 'data/topik-ii-m01.json'], 폴더: { 그림: 'img', 소리: 'audio' }, 안실음: ['build.json'] },
    // HTML이 fonts.css처럼 ./ 없이 같은 폴더를 부른다
    맨상대주소: true,
    // app.mjs가 시험지 주소를 const 객체에서 꺼내 부른다: fetch(EXAM_FILES[exam]). 객체 이름과 키-값 표가 이것과 정확히 같아야 한다.
    객체fetch: { EXAM_FILES: { 'topik-i': 'data/topik-i-m01.json', 'topik-ii': 'data/topik-ii-m01.json' } },
    // 방문과 행동은 설문 양식으로 보내므로 사본의 CSP connect-src 'self' 뒤에만 더한다(원본의 엄격한 값은 그대로)
    CSP연결: 'https://docs.google.com',
    // 앱 원문의 줄끝(CRLF 포함)을 바꾸지 않고 송신 한 줄만 더한다. 칸이 없는 기존 화면은 예전처럼 LF로 맞춘 뒤 주입한다.
    줄끝유지: true,
    앱주입: 모의시험주입,
  }],
  // 원본은 node experiences/topik-expiry/build.mjs가 지은 experiences/topik-expiry/dist/다.
  [만료확인, {
    이름: 'TOPIK 만료일 확인', 행동: 'topik_expiry_calendar', 방문필수: false,
    // 한 화면이 행동 여럿을 보내면 여기에 더 적는다. 송신 모듈은 이름을 받아 각각 처음 한 번만 보낸다. 대표로 세는 것은 위 「행동」 하나다.
    보조행동: ['topik_expiry_result', 'topik_expiry_level'],
    // 이제 보내지 않지만 쌓인 기록과 아직 옛 화면을 연 브라우저의 줄을 읽으려고 허용 목록에는 남겨 두는 이름
    지난행동: ['topik_expiry_reserve'],
    앱파일: 'app.mjs',
    필수파일: ['index.html', 'app.mjs', 'core.mjs', 'engine.mjs', 'i18n.mjs', 'ics.mjs', 'style.css', 'topik-calendar.json',
      'fonts/InterTight-Variable.woff2', 'fonts/InterTight-OFL.txt'],
    공용자산: ['/assets/v13/fonts/SUIT.woff2', '/assets/v13/img/favicon.svg', '/assets/favicon-synk-20260919-32.png', '/assets/v13/img/synk-master-dark.svg'],
    // 원문 줄끝(Windows 작업본의 CRLF 포함)을 바꾸지 않고 송신 한 줄만 더한다(모의시험과 같다).
    줄끝유지: true,
    앱주입: (코드, 문장들) => 여러행동주입(코드, 문장들, 만료확인표시),
  }],
  [한글이름, {
    이름: '몽골어 이름 한글 카드', 행동: 'name_hangul_card_save', 방문필수: false,
    보조행동: ['name_hangul_to_reserve', 'name_hangul_gift_quote', 'name_hangul_gift_sent'], 앱파일: 'app.mjs',
    필수파일: ['index.html', 'app.mjs', 'gift-form.mjs', 'ink.mjs', 'engine.mjs', 'style.css', 'hangul-strokes.mjs', 'name-ink.mjs', 'gift.webp',
      'fonts/InterTight-Variable.woff2', 'fonts/InterTight-OFL.txt', 'fonts/SUIT-Variable.woff2', 'fonts/SUIT-OFL.txt'],
    허용API: {
      GIFT_FORM_URL: { 모듈: 'gift-form.mjs', 주소: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse' },
    },
    공용자산: ['data:,'], 맨상대주소: true, 줄끝유지: true,
    앱주입: (코드, 문장들) => 여러행동주입(코드, 문장들, 이름표시),
  }],
]);

export function 규칙(쪽) {
  const 찾음 = 화면규칙.get(쪽);
  if (!찾음) throw new Error('등록되지 않은 화면입니다.');
  return 찾음;
}

// 기존 함수 안의 실제 JS 문장만 고른다. 주석이나 다른 함수에 같은 문자열이 있어도 주입하지 않는다.
export function 화면앱(쪽, 원문) {
  const 코드 = 규칙(쪽).줄끝유지 ? 원문 : 원문.replaceAll('\r\n', '\n');
  if (코드.includes('./core-action.mjs')) throw new Error('이미 행동 송신이 들어간 사본입니다.');
  const 문장들 = parse(코드, { ecmaVersion: 'latest', sourceType: 'module' }).body;
  const 사본 = 규칙(쪽).앱주입(코드, 문장들);
  // 주입 결과가 구문 오류인 사본은 공개 후보로 내보내지 않는다.
  try { parse(사본, { ecmaVersion: 'latest', sourceType: 'module' }); }
  catch (e) { throw new Error(규칙(쪽).이름 + ' 송신을 넣은 코드의 구문을 확인하세요: ' + e.message); }
  return 사본;
}

const 전역이름 = new Set(['window', 'self', 'globalThis']);
const 고정값 = 식 => 식?.type === 'TemplateLiteral' && !식.expressions.length ? 식.quasis[0].value.cooked : 식?.value;

function 전역별칭(패턴) {
  if (패턴.type !== 'ObjectPattern') return true;
  return 패턴.properties.some(항목 => {
    const 키 = 항목.computed ? 고정값(항목.key) : 항목.key?.name ?? 항목.key?.value;
    return typeof 키 !== 'string' || 키 === 'fetch' || 전역이름.has(키);
  });
}

// 패턴(구조 분해 포함)이 묶거나 쓰는 식별자 이름. 속성 접근(a.b = …)은 바인딩이 아니어서 넣지 않는다.
function 패턴이름(패턴, 모음 = []) {
  if (!패턴) return 모음;
  if (패턴.type === 'Identifier') 모음.push(패턴.name);
  else if (패턴.type === 'ObjectPattern') for (const 항목 of 패턴.properties) 패턴이름(항목.type === 'RestElement' ? 항목.argument : 항목.value, 모음);
  else if (패턴.type === 'ArrayPattern') for (const 항목 of 패턴.elements) 패턴이름(항목, 모음);
  else if (패턴.type === 'AssignmentPattern') 패턴이름(패턴.left, 모음);
  else if (패턴.type === 'RestElement') 패턴이름(패턴.argument, 모음);
  return 모음;
}

// 파일 전체에서 이름을 새로 묶는 자리(변수 · 함수 · 클래스 · 매개변수 · catch · import)와 다시 쓰는 자리(대입 · ++/--)를 모은다.
function 묶음과쓰기(ast) {
  const 묶음 = [], 쓰기 = [];
  const 돌기 = 노드 => {
    if (!노드?.type) return;
    switch (노드.type) {
      case 'VariableDeclarator': 묶음.push(...패턴이름(노드.id).map(이름 => ({ 이름, 노드 }))); break;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
        if (노드.id) 묶음.push({ 이름: 노드.id.name, 노드 });
        for (const 인자 of 노드.params) 묶음.push(...패턴이름(인자).map(이름 => ({ 이름, 노드 })));
        break;
      case 'ClassDeclaration': case 'ClassExpression': if (노드.id) 묶음.push({ 이름: 노드.id.name, 노드 }); break;
      case 'CatchClause': 묶음.push(...패턴이름(노드.param).map(이름 => ({ 이름, 노드 }))); break;
      case 'ImportSpecifier': case 'ImportDefaultSpecifier': case 'ImportNamespaceSpecifier': 묶음.push({ 이름: 노드.local.name, 노드 }); break;
      case 'AssignmentExpression': 쓰기.push(...패턴이름(노드.left)); break;
      case 'UpdateExpression': 쓰기.push(...패턴이름(노드.argument)); break;
      case 'ForInStatement': case 'ForOfStatement': if (노드.left.type !== 'VariableDeclaration') 쓰기.push(...패턴이름(노드.left)); break;
    }
    for (const 자식 of Object.values(노드)) {
      if (Array.isArray(자식)) 자식.forEach(돌기);
      else if (자식?.type) 돌기(자식);
    }
  };
  돌기(ast);
  return { 묶음, 쓰기 };
}

// 그 이름의 식별자가 놓인 자리를 모두 모은다(선언 · 매개변수 · 속성 이름까지 글자만 같으면 센다. 덜 받는 쪽으로 틀린다).
function 이름자리(나무, 이름, 모음 = []) {
  if (Array.isArray(나무)) 나무.forEach(n => 이름자리(n, 이름, 모음));
  else if (나무?.type) {
    if (나무.type === 'Identifier' && 나무.name === 이름) 모음.push(나무);
    for (const 자식 of Object.values(나무)) if (자식 && typeof 자식 === 'object') 이름자리(자식, 이름, 모음);
  }
  return 모음;
}

// fetch(이름[키])의 주소 후보. 이름이 같은 파일 맨 위에서 const로 한 번 선언된 객체 리터럴이고, 값이 모두 글자 그대로의 문자열이며,
// 그 이름이 선언과 fetch 첫 인자 말고는 어디에도 나오지 않을 때만(다시 대입 · 가림 · 값 바꾸기 · 넘겨주기 · 내보내기가 없을 때만) 값 목록을 낸다.
// 허용객체(객체 이름 → 기대 { 키: 값 } 표)에 있는 이름이어야 하고, 선언의 키 집합과 값이 그 표와 정확히 같아야 한다.
function 객체주소들(ast, 첫인자, 파일이름, 허용객체) {
  if (첫인자?.type !== 'MemberExpression' || !첫인자.computed || 첫인자.optional || 첫인자.object.type !== 'Identifier') return null;
  const 이름 = 첫인자.object.name;
  const 거부 = 까닭 => { throw new Error(파일이름 + '의 fetch 주소 ' + 이름 + '[…]를 확정할 수 없습니다: ' + 까닭); };
  if (!허용객체 || typeof 허용객체 !== 'object' || !Object.hasOwn(허용객체, 이름)) 거부('규칙에 등록된 객체 이름이 아닙니다.');
  const 기대 = 허용객체[이름];
  // 키는 app.mjs의 fetch(EXAM_FILES[exam])처럼 변수 이름 하나여야 한다. exam + '-m01' 같은 계산식은 표에 없는 키를 만들 수 있다.
  if (첫인자.property.type !== 'Identifier') 거부('키는 변수 이름 하나여야 합니다(계산식 불가).');
  const 선언 = ast.body.filter(n => n.type === 'VariableDeclaration').flatMap(n => n.declarations.map(항목 => ({ 종류: n.kind, 항목 })))
    .filter(({ 항목 }) => 항목.id.type === 'Identifier' && 항목.id.name === 이름);
  if (선언.length !== 1 || 선언[0].종류 !== 'const' || 선언[0].항목.init?.type !== 'ObjectExpression') 거부('파일 맨 위의 const 객체 하나여야 합니다.');
  const 쓰는곳 = new Set([선언[0].항목.id]);
  const fetch찾기 = 노드 => {
    if (Array.isArray(노드)) { 노드.forEach(fetch찾기); return; }
    if (!노드?.type) return;
    const 인자 = 노드.type === 'CallExpression' && 노드.callee.type === 'Identifier' && 노드.callee.name === 'fetch' ? 노드.arguments[0] : null;
    if (인자?.type === 'MemberExpression' && 인자.computed) 쓰는곳.add(인자.object);
    for (const 자식 of Object.values(노드)) if (자식 && typeof 자식 === 'object') fetch찾기(자식);
  };
  fetch찾기(ast);
  if (이름자리(ast, 이름).some(n => !쓰는곳.has(n))) 거부('다시 대입되거나 가려지거나 다른 곳에서도 쓰입니다.');
  const 속성들 = 선언[0].항목.init.properties;
  if (!속성들.length) 거부('주소가 하나도 없습니다.');
  const 모음 = new Map();
  for (const p of 속성들) {
    const 키맞음 = p.key?.type === 'Identifier' || (p.key?.type === 'Literal' && typeof p.key.value === 'string');
    const 값 = p.type === 'Property' && p.kind === 'init' && !p.computed && !p.method && !p.shorthand && 키맞음 &&
      ['Literal', 'TemplateLiteral'].includes(p.value.type) ? 고정값(p.value) : undefined;
    if (typeof 값 !== 'string' || !값) 거부('키는 글자나 이름, 값은 모두 글자 그대로의 문자열이어야 합니다.');
    const 키 = p.key.type === 'Identifier' ? p.key.name : p.key.value;
    if (모음.has(키)) 거부('같은 키 ' + JSON.stringify(키) + '가 두 번 있습니다.');
    모음.set(키, 값);
  }
  // 키 집합과 값이 규칙의 표와 하나도 어긋나지 않아야 한다(키 이름 바꿈 · 빠짐 · 더함 · 값 바뀜 모두 거부).
  const 기대쌍 = Object.entries(기대 || {});
  if (모음.size !== 기대쌍.length || 기대쌍.some(([키, 값]) => !모음.has(키) || 모음.get(키) !== 값)) {
    거부('키와 주소 ' + JSON.stringify(Object.fromEntries(모음)) + '가 규칙의 표 ' + JSON.stringify(기대) + '와 다릅니다.');
  }
  return [...모음.values()];
}

// 허용API의 모듈이 그 이름을 정확히 한 번, 주소 그대로의 문자열 const로 내보내는지 본다. 아니면 멈춘다.
function 허용API모듈검사(파일들, 허용) {
  for (const [이름, { 모듈, 주소 }] of Object.entries(허용 || {})) {
    const 내용 = 파일들.get(모듈);
    if (!내용) throw new Error(모듈 + '이 공개 사본에 없어 ' + 이름 + '을 확인할 수 없습니다.');
    const ast = parse(내용.toString('utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
    const 선언 = [];
    for (const 문장 of ast.body) {
      if (문장.type === 'ExportNamedDeclaration' && 문장.declaration?.type === 'VariableDeclaration') {
        for (const 항목 of 문장.declaration.declarations) {
          if (패턴이름(항목.id).includes(이름)) 선언.push({ 종류: 문장.declaration.kind, 항목 });
        }
      }
      if (문장.type === 'ExportNamedDeclaration' && 문장.specifiers?.some(s => (s.exported.name ?? s.exported.value) === 이름)) {
        throw new Error(모듈 + '의 ' + 이름 + '은 다른 이름을 다시 내보낼 수 없습니다.');
      }
    }
    const 틀림 = 모듈 + '의 ' + 이름 + '은 ' + JSON.stringify(주소) + '를 그대로 담은 export const 하나여야 합니다.';
    if (선언.length !== 1) throw new Error(틀림);
    const [{ 종류, 항목 }] = 선언;
    const 값 = 항목.init && (항목.init.type === 'Literal' || 항목.init.type === 'TemplateLiteral') ? 고정값(항목.init) : undefined;
    if (종류 !== 'const' || 항목.id.type !== 'Identifier' || 값 !== 주소) throw new Error(틀림);
    const { 묶음, 쓰기 } = 묶음과쓰기(ast);
    if (묶음.filter(b => b.이름 === 이름).length !== 1 || 쓰기.includes(이름)) throw new Error(틀림);
  }
}

// 한 스크립트가 허용API 모듈에서 가져와 그대로 쓰는 로컬 바인딩 → 주소. 가려지거나 다시 쓰인 바인딩이 있으면 멈춘다.
function 허용API바인딩(ast, 파일이름, 쪽, 허용) {
  const 바인딩 = new Map();
  if (!허용) return 바인딩;
  const 기준주소 = new URL(쪽, 'https://synk.im');
  for (const 문장 of ast.body) {
    if (문장.type !== 'ImportDeclaration' || typeof 문장.source.value !== 'string' || !/^(?:\.{1,2}\/|\/)/.test(문장.source.value)) continue;
    const 대상 = URL.parse(문장.source.value, new URL(파일이름, 기준주소));
    if (!대상 || 대상.origin !== 기준주소.origin || !대상.pathname.startsWith(쪽)) continue;
    const 모듈 = 대상.pathname.slice(쪽.length);
    for (const 항목 of 문장.specifiers) {
      if (항목.type !== 'ImportSpecifier') continue;
      const 가져온이름 = 항목.imported.name ?? 항목.imported.value;
      const 규칙 = Object.hasOwn(허용, 가져온이름) ? 허용[가져온이름] : null;
      if (규칙 && 규칙.모듈 === 모듈) 바인딩.set(항목.local.name, 규칙.주소);
    }
  }
  if (!바인딩.size) return 바인딩;
  const { 묶음, 쓰기 } = 묶음과쓰기(ast);
  for (const 로컬 of 바인딩.keys()) {
    if (묶음.filter(b => b.이름 === 로컬).length !== 1 || 쓰기.includes(로컬)) {
      throw new Error(파일이름 + '에서 ' + 로컬 + '이 가려지거나 다시 쓰여 fetch 주소를 확정할 수 없습니다.');
    }
  }
  return 바인딩;
}

function 스크립트참조(노드, 이름, 확인, 부모 = null, 허용바인딩 = null, 객체주소 = null) {
  const 전역속성 = 노드.type === 'MemberExpression' && 전역이름.has(노드.object.name);
  const 속성명 = 전역속성 && (노드.computed ? 고정값(노드.property) : 노드.property.name);
  const 속성이름자리 = !부모?.computed && (부모?.type === 'MemberExpression' && 부모.property === 노드 ||
    부모?.type === 'Property' && 부모.key === 노드 && !부모.shorthand);
  const fetch참조 = 속성명 === 'fetch' || (노드.type === 'Identifier' && 노드.name === 'fetch' && !속성이름자리);
  if (fetch참조 && 부모?.type === 'UnaryExpression' && 부모.operator === 'typeof') return;
  if (fetch참조 && !(부모?.type === 'CallExpression' && 부모.callee === 노드)) {
    throw new Error(이름 + '에서 간접 fetch 호출을 확정할 수 없습니다. fetch를 직접 호출하세요.');
  }
  const 간접전역 = 노드.type === 'VariableDeclarator' && 전역이름.has(노드.init?.name) && 전역별칭(노드.id) ||
    ['AssignmentExpression', 'AssignmentPattern'].includes(노드.type) && 전역이름.has(노드.right?.name) && 전역별칭(노드.left);
  if ((전역속성 && 속성명 === undefined) || 간접전역) {
    throw new Error(이름 + '에서 전역 객체의 간접 참조를 확정할 수 없습니다.');
  }
  const 첫인자 = fetch참조 && !노드.source && 부모?.type === 'CallExpression' && 부모.callee === 노드 ? 부모.arguments[0] : null;
  if (첫인자?.type === 'Identifier' && 허용바인딩?.has(첫인자.name)) {
    // 허용API 모듈에서 가져온, 가려지지 않은 바인딩: 그 모듈이 이 주소만 담는다는 것을 모아읽기에서 확인했다.
  } else if (노드.source || fetch참조) {
    const 후보들 = 노드.source ? null : 객체주소?.(첫인자);
    const 주소들 = 후보들 ?? [고정값(노드.source || 첫인자)];
    if (주소들.some(주소 => typeof 주소 !== 'string')) throw new Error(이름 + '의 import 또는 fetch 주소를 확정할 수 없습니다.');
    주소들.forEach(주소 => 확인(주소, 이름, Boolean(노드.source)));
  }
  for (const 자식 of Object.values(노드)) {
    if (Array.isArray(자식)) {
      for (const 항목 of 자식) if (항목?.type) 스크립트참조(항목, 이름, 확인, 노드, 허용바인딩, 객체주소);
    } else if (자식?.type) 스크립트참조(자식, 이름, 확인, 노드, 허용바인딩, 객체주소);
  }
}

// 필수폴더: 그 폴더 바로 아래의 .mp3만 싣는다. 이름들이 data.json의 example.audio가 가리키는 이름과 정확히 같은 집합이어야 하고,
// 남는 파일 · 빠진 파일 · mp3가 아닌 파일 · 하위 폴더가 있으면 멈춘다.
// data.json의 소리 주소 하나가 정확히 「<폴더>/<이름>.mp3」 꼴인지 본다. 끝 슬래시, 역슬래시, ./ · ../ 같은 우회는 dirname · basename이
// 걸러 주지 않으므로(「assets/say/a.mp3/」는 dirname이 assets/say가 된다) 다시 이어 붙인 값과 글자 그대로 같아야 통과한다.
export function 소리주소이름(값, 폴더) {
  if (typeof 값 !== 'string' || 값.endsWith('/') || 값.includes('\\')) return null;
  const 이름 = path.posix.basename(값);
  if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]*\.mp3$/.test(이름) || 값 !== `${폴더}/${이름}`) return null;
  return 이름;
}

// 소리이름(say → { 판: 주소 })을 주면 data.json의 소리 주소가 그 값과 같아야 한다(설정이 바뀐 뒤의 옛 mp3를 거절한다)
export function 소리폴더읽기(원본, 폴더, 파일들, 소리이름) {
  const 자리 = path.join(원본, 폴더);
  if (!fs.existsSync(자리) || fs.realpathSync(자리) !== 자리 || !fs.statSync(자리).isDirectory()) throw new Error('공개에 필요한 폴더를 읽을 수 없습니다: ' + 폴더);
  const 자료 = 파일들.get('data.json');
  if (!자료) throw new Error(폴더 + '와 대 볼 data.json이 없습니다.');
  const 가리킴 = new Set();
  for (const 문제 of JSON.parse(자료.toString('utf8')).items || []) {
    if (소리이름) {
      const 기대 = 소리이름(문제?.example?.say);
      if (JSON.stringify(문제?.example?.audio || {}) !== JSON.stringify(기대)) {
        throw new Error('data.json의 소리 주소가 지금 굽기 설정과 맞지 않습니다(옛 소리입니다): ' + JSON.stringify(문제?.example?.say) +
          ' ' + JSON.stringify(문제?.example?.audio) + ' → ' + JSON.stringify(기대) + '. node tools/build-idiom-daily.js --say로 다시 구워 싸세요.');
      }
    }
    for (const 값 of Object.values(문제?.example?.audio || {})) {
      const 이름 = 소리주소이름(값, 폴더);
      if (!이름) throw new Error('data.json의 소리 주소가 ' + 폴더 + ' 바로 아래 mp3가 아닙니다: ' + JSON.stringify(값));
      가리킴.add(이름);
    }
  }
  const 있음 = fs.readdirSync(자리);
  const mp3아님 = 있음.filter(n => !n.endsWith('.mp3'));
  if (mp3아님.length) throw new Error(폴더 + '에 mp3가 아닌 파일이 있습니다: ' + mp3아님.join(', '));
  const 남음 = 있음.filter(n => !가리킴.has(n));
  if (남음.length) throw new Error(폴더 + '에 data.json이 가리키지 않는 파일이 있습니다: ' + 남음.join(', '));
  const 빠짐 = [...가리킴].filter(n => !있음.includes(n));
  if (빠짐.length) throw new Error('data.json이 가리킨 소리 파일이 ' + 폴더 + '에 없습니다: ' + 빠짐.join(', '));
  for (const 이름 of 있음.sort()) {
    const 경로 = path.join(자리, 이름);
    if (fs.realpathSync(경로) !== 경로 || !fs.statSync(경로).isFile()) throw new Error('공개에 필요한 파일을 읽을 수 없습니다: ' + 폴더 + '/' + 이름);
    const 바이트 = fs.readFileSync(경로);
    if (!바이트.length) throw new Error('빈 소리 파일입니다: ' + 폴더 + '/' + 이름);
    파일들.set(폴더 + '/' + 이름, 바이트);
  }
}

// 문항파일: 시험지(자료)의 문항이 가리키는 그림(item.media → 그림 폴더) · 준비된 소리(item.audio.file → 소리 폴더)와 각 폴더 안 파일이
// 정확히 같은 집합일 때만 싣는다. 두 칸은 따로 본다: media가 소리 폴더를, audio.file이 그림 폴더를 가리키면(서로 바꿔 넣어도) 멈춘다.
// 필수파일에도 이 집합에도 없는 파일이 원본에 있으면(안실음만 빼고) 멈춘다.
function 문항파일읽기(원본, { 자료, 폴더: { 그림, 소리 }, 안실음 }, 파일들) {
  const 그림들 = new Set(), 소리들 = new Set();
  const 더하기 = (모음, 폴더, 칸) => v => {
    if (typeof v !== 'string' || !new RegExp('^' + 폴더 + '/[A-Za-z0-9_-][A-Za-z0-9._-]*$').test(v)) {
      throw new Error('시험지의 ' + 칸 + '가 가리키는 파일 이름이 ' + 폴더 + ' 바로 아래가 아닙니다: ' + JSON.stringify(v));
    }
    모음.add(v);
  };
  const 그림더하기 = 더하기(그림들, 그림, 'media'), 소리더하기 = 더하기(소리들, 소리, 'audio.file');
  const 모으기 = 값 => {
    if (Array.isArray(값)) 값.forEach(모으기);
    else if (값 && typeof 값 === 'object') for (const [키, v] of Object.entries(값)) { if (키 === 'file') 그림더하기(v); else 모으기(v); }
  };
  for (const 이름 of 자료) {
    const 문항들 = JSON.parse(파일들.get(이름).toString('utf8')).items;
    if (!Array.isArray(문항들) || !문항들.length) throw new Error(이름 + '에 문항이 없습니다.');
    for (const 문항 of 문항들) {
      모으기(문항.media);
      if (문항.audio?.status === 'ready') 소리더하기(문항.audio.file);
    }
  }
  // 그림 폴더의 이름은 media만, 소리 폴더의 이름은 audio.file만 담았으니 합친 집합과의 대조가 곧 폴더마다의 1:1 대조다.
  const 가리킴 = new Set([...그림들, ...소리들]);
  const 있음 = [];
  const 훑기 = 앞 => {
    for (const 항목 of fs.readdirSync(path.join(원본, 앞), { withFileTypes: true })) {
      const 이름 = 앞 + 항목.name;
      if (항목.isDirectory()) 훑기(이름 + '/'); else 있음.push(이름);
    }
  };
  훑기('');
  const 남음 = 있음.filter(n => !파일들.has(n) && !가리킴.has(n) && !안실음.includes(n));
  if (남음.length) throw new Error('공개 목록에 없는 파일이 원본에 있습니다: ' + 남음.join(', '));
  const 빠짐 = [...가리킴].filter(n => !있음.includes(n));
  if (빠짐.length) throw new Error('시험지가 가리킨 파일이 원본에 없습니다: ' + 빠짐.join(', '));
  for (const 이름 of [...가리킴].sort()) {
    const 경로 = path.join(원본, 이름);
    const 바이트 = fs.realpathSync(경로) === 경로 && fs.statSync(경로).isFile() ? fs.readFileSync(경로) : Buffer.alloc(0);
    if (!바이트.length) throw new Error('공개에 필요한 파일을 읽을 수 없습니다: ' + 이름);
    파일들.set(이름, 바이트);
  }
}

function 모아읽기(원본, 쪽) {
  // 공개할 파일만 옮긴다. 원본의 기획, 점검 대본, 개인 파일은 사본에 섞이지 않는다.
  const 필수 = 규칙(쪽).필수파일;
  const 파일들 = new Map();
  const 없음 = [];
  for (const 이름 of 필수) {
    const 경로 = path.join(원본, 이름);
    if (fs.existsSync(경로) && fs.realpathSync(경로) === 경로 && fs.statSync(경로).isFile()) {
      const 바이트 = fs.readFileSync(경로);
      if (바이트.length) { 파일들.set(이름, 바이트); continue; }
    }
    없음.push(이름);
  }
  if (없음.length) throw new Error('공개에 필요한 파일을 읽을 수 없습니다: ' + 없음.join(', '));
  for (const 폴더 of 규칙(쪽).필수폴더 || []) 소리폴더읽기(원본, 폴더, 파일들, 규칙(쪽).소리이름);
  if (규칙(쪽).문항파일) 문항파일읽기(원본, 규칙(쪽).문항파일, 파일들);
  // 소스가 새 정적 자산을 참조하면 목록에도 함께 추가한 뒤에만 공개한다.
  const 기준주소 = new URL(쪽, 'https://synk.im');
  const 공용 = new Set(규칙(쪽).공용자산 || []);
  const 확인 = (url, 이름, 모듈 = false, 상대기준 = false, 공용허용 = false) => {
    // 공용자산은 CSS의 url()에서만, 등록한 절대 경로와 글자 그대로 같을 때만 받는다(import · fetch에는 쓰지 않는다)
    if (공용허용 && 공용.has(url)) return;
    const 바탕 = 상대기준 ? new URL(이름, 기준주소) : 기준주소;
    const 대상 = URL.parse(url, 바탕);
    if (대상?.username || 대상?.password) throw new Error(이름 + '에서 사용자 정보가 있는 자산 URL을 사용할 수 없습니다.');
    // 모듈의 bare specifier는 파일 경로가 아니다. fetch와 CSS의 상대 주소는 브라우저처럼 푼다.
    if (!대상 || (모듈 && !/^(?:\.{1,2}\/|\/)/.test(url)) || 대상.origin !== 기준주소.origin ||
        !대상.pathname.startsWith(쪽) || !파일들.has(대상.pathname.slice(쪽.length))) {
      throw new Error(이름 + '에서 참조한 자산이 공개 사본에 없습니다: ' + url);
    }
  };
  const 허용 = 규칙(쪽).허용API;
  허용API모듈검사(파일들, 허용);
  for (const [이름, 내용] of 파일들) {
    if (/\.m?js$/.test(이름)) {
      const ast = parse(내용.toString('utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
      스크립트참조(ast, 이름, (url, 파일, 모듈) => 확인(url, 파일, 모듈, 모듈), null, 허용API바인딩(ast, 이름, 쪽, 허용),
        규칙(쪽).객체fetch ? 첫인자 => 객체주소들(ast, 첫인자, 이름, 규칙(쪽).객체fetch) : null);
    }
    if (이름.endsWith('.css')) {
      // 모든 참조를 external로 남겨 @import와 url()의 경로만 읽고, 디스크나 외부에서 가져오지 않는다.
      const css = buildSync({ stdin: { contents: 내용.toString('utf8'), loader: 'css' },
        bundle: true, external: ['*'], write: false, metafile: true, logLevel: 'silent' });
      if (css.warnings.length) throw new Error(이름 + ' 구문을 확인하세요: ' + css.warnings[0].text);
      for (const 참조 of css.metafile.inputs['<stdin>'].imports) 확인(참조.path, 이름, false, true, true);
    }
  }
  return 파일들;
}

const ASCII공백 = new Set(['\t', '\n', '\f', '\r', ' ']);
export function srcset서술맞음(서술) {
  if (/^0*[1-9]\d*w$/.test(서술)) return true;
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?x$/.test(서술)) return false;
  const 값 = Number(서술.slice(0, -1));
  return Number.isFinite(값) && 값 > 0;
}

export function srcset후보(묶음) {
  const 결과 = [];
  const n = 묶음.length;
  let i = 0;
  for (;;) {
    while (i < n && (ASCII공백.has(묶음[i]) || 묶음[i] === ',')) i++;
    if (i >= n) return 결과;
    const 시작 = i;
    while (i < n && !ASCII공백.has(묶음[i])) i++;
    let url = 묶음.slice(시작, i);
    const 서술 = [];
    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '');
    } else {
      while (i < n && ASCII공백.has(묶음[i])) i++;
      let 지금 = '';
      let 상태 = '안';
      for (; i <= n; i++) {
        const c = i < n ? 묶음[i] : null;
        if (상태 === '안') {
          if (c === null) { if (지금) 서술.push(지금); break; }
          if (ASCII공백.has(c)) { if (지금) { 서술.push(지금); 지금 = ''; 상태 = '뒤'; } }
          else if (c === ',') { i++; if (지금) 서술.push(지금); break; }
          else { if (c === '(') 상태 = '괄호'; 지금 += c; }
        } else if (상태 === '괄호') {
          if (c === null) { 서술.push(지금); break; }
          if (c === ')') 상태 = '안';
          지금 += c;
        } else {
          if (c === null) break;
          if (!ASCII공백.has(c)) { 상태 = '안'; i--; }
        }
      }
    }
    결과.push({ url, 서술 });
  }
}

// HTML 표준의 srcset 후보 목록(쉼표로 나눈 「URL [너비w | 배율x]」)에서 URL만 꺼낸다.
// 빈 후보, 알 수 없는 기술자, 같은 기술자를 두 번 쓴 목록은 브라우저가 무엇을 받을지 확정할 수 없어 거부한다.
const 빈칸글자 = /[\t\n\f\r ]/;
export function srcset주소들(값) {
  const 주소들 = [], 본기술자 = new Set();
  let i = 0, 쉼표뒤 = false, 너비있음 = false, 배율있음 = false;
  const 거부 = 까닭 => { throw new Error('srcset 후보를 읽을 수 없습니다(' + 까닭 + '): ' + 값); };
  while (true) {
    while (i < 값.length && 빈칸글자.test(값[i])) i++;
    if (i >= 값.length) break;
    if (값[i] === ',') 거부('빈 후보');
    let 끝 = i;
    while (끝 < 값.length && !빈칸글자.test(값[끝])) 끝++;
    let url = 값.slice(i, 끝), 기술자 = '';
    i = 끝;
    쉼표뒤 = false;
    if (url.endsWith(',')) {
      url = url.slice(0, -1);
      if (url.endsWith(',')) 거부('빈 후보');
      쉼표뒤 = true;
    } else {
      let 괄호 = false, k = i;
      for (; k < 값.length; k++) {
        if (값[k] === '(') 괄호 = true;
        else if (값[k] === ')') 괄호 = false;
        else if (값[k] === ',' && !괄호) break;
      }
      기술자 = 값.slice(i, k).replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '');
      쉼표뒤 = k < 값.length;
      i = k + 1;
    }
    if (!url) 거부('빈 주소');
    const 낱말 = 기술자 ? 기술자.split(/[\t\n\f\r ]+/) : [];
    // 너비와 높이는 HTML 표준의 0보다 큰 음 아닌 정수라 선행 0(예: 0800w)도 받는다. 0w, 00w는 거부한다.
    const 양의정수 = (w, 단위) => new RegExp('^\\d+' + 단위 + '$').test(w) && /[1-9]/.test(w);
    const 너비 = 낱말.filter(w => 양의정수(w, 'w')), 배율 = 낱말.filter(w => /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?x$/.test(w));
    const 높이 = 낱말.filter(w => 양의정수(w, 'h'));
    if (너비.length + 배율.length + 높이.length !== 낱말.length || 너비.length > 1 || 배율.length > 1 || 높이.length > 1 ||
        (너비.length && 배율.length) || (높이.length && !너비.length) || (배율.length && !(Number.isFinite(parseFloat(배율[0])) && parseFloat(배율[0]) > 0))) 거부('기술자');
    if (너비.length) 너비있음 = true;
    else 배율있음 = true;
    if (너비있음 && 배율있음) 거부('너비와 배율 혼용');
    // 0800w와 800w는 같은 너비다. 숫자로 바꾸면 큰 너비끼리 정밀도를 잃으니 선행 0만 뗀 글자로 견준다.
    const 키 = 너비.length ? 너비[0].slice(0, -1).replace(/^0+/, '') + 'w' : (배율.length ? parseFloat(배율[0]) + 'x' : '1x');
    if (본기술자.has(키)) 거부('같은 기술자');
    본기술자.add(키);
    주소들.push(url);
  }
  if (쉼표뒤 || !주소들.length) 거부('빈 후보');
  return 주소들;
}

// 모의시험 정본 CSP. experiences/topik-mock/build.mjs의 CSP와 바이트까지 같아야 한다(시험이 대조한다).
// build.mjs를 import하면 다른 화면 사본 빌드에도 문항 도구 의존이 실리니 값만 옮겨 둔다.
export const 모의시험CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";
// CSP연결을 받는 화면의 index.html은 이 여섯 줄로 정확히 시작해야 한다. 브라우저가 이 메타를 head 첫머리에서 적용함이 글자로 확정된다.
const 정본머리 = [
  '<!doctype html>',
  '<html lang="ko">',
  '<head>',
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  `<meta http-equiv="Content-Security-Policy" content="${모의시험CSP}">`,
];

// 정본 머리 여섯 줄 안의 connect-src 'self' 한 곳에만 주소를 더한다. 일반 HTML · CSP 해석을 하지 않고 글자 그대로 대조하며,
// 어긋나면 멈추고 나머지 원문 바이트(줄바꿈 포함)는 그대로 둔다.
export function 연결더하기(문서, 주소) {
  if (typeof 문서 !== 'string') throw new Error('CSP를 더할 문서가 글자가 아닙니다.');
  if (typeof 주소 !== 'string' || !/^https:\/\/[\x21-\x7e]+$/.test(주소) || /[;'"`]/.test(주소)) {
    throw new Error('CSP에 더할 주소는 공백 · 세미콜론 · 따옴표 · 제어문자 · 비ASCII 없는 https:// 주소 하나여야 합니다: ' + JSON.stringify(주소));
  }
  let 위치 = 0;
  for (const [i, 줄] of 정본머리.entries()) {
    if (!문서.startsWith(줄, 위치)) throw new Error('index.html이 정본 머리 ' + (i + 1) + '번째 줄로 시작하지 않습니다: ' + 줄);
    위치 += 줄.length;
    if (문서.startsWith('\r\n', 위치)) 위치 += 2;
    else if (문서.startsWith('\n', 위치)) 위치 += 1;
    else if (!(i === 정본머리.length - 1 && 위치 === 문서.length)) {
      throw new Error('index.html 정본 머리 ' + (i + 1) + '번째 줄 뒤에 \\n이나 \\r\\n 줄바꿈이 와야 합니다.');
    }
  }
  if (/http-equiv/i.test(문서.slice(위치))) throw new Error('index.html의 정본 머리 뒤에 http-equiv가 또 있습니다. CSP 메타는 머리의 한 곳만 둡니다.');
  const 머리 = 문서.slice(0, 위치);
  const 표 = "connect-src 'self'";
  const 자리 = 머리.indexOf(표);
  if (자리 < 0 || 머리.indexOf(표, 자리 + 1) >= 0) throw new Error("정본 머리에서 connect-src 'self' 한 곳을 찾지 못했습니다.");
  const 끝 = 자리 + 표.length;
  return 문서.slice(0, 끝) + ' ' + 주소 + 문서.slice(끝);
}

export function 화면HTML(문서, 파일들, 쪽) {
  const 노드들 = [], 활성노드들 = [];
  function 모으기(n, 템플릿안 = false) {
    노드들.push(n);
    if (!템플릿안) 활성노드들.push(n);
    n.childNodes?.forEach(c => 모으기(c, 템플릿안));
    if (n.content) 모으기(n.content, true);
  }
  모으기(parseHtml(문서, { sourceCodeLocationInfo: true }));
  const 스크립트 = 노드들.filter(n => n.tagName === 'script');
  const 활성스크립트 = 활성노드들.filter(n => n.tagName === 'script');
  const 속성 = (n, k) => n.attrs?.find(a => a.name === k)?.value;
  if (노드들.some(n => n.tagName === 'base')) throw new Error('공개 사본 HTML에는 base 태그를 쓸 수 없습니다.');
  if (스크립트.some(n => String(속성(n, 'type') || '').trim().toLowerCase() === 'importmap')) {
    throw new Error('공개 사본 HTML에는 importmap을 쓸 수 없습니다.');
  }
  const 화면 = 규칙(쪽);
  // 맨상대주소 화면은 ./ 없는 같은 폴더 주소를 ./를 붙인 것과 같게 본다. /나 ..로 시작하는 주소와 프로토콜이 있는 주소는 그대로 남아 막힌다.
  const 같은폴더 = url => 화면.맨상대주소 && !/^(?:\.{1,2}\/|[/\\?#]|[a-z][a-z0-9+.-]*:)/i.test(url) ? './' + url : url;
  const 앱이름 = 화면.앱파일 ?? 'app.js';
  const 앱주소 = n => /^[^?#]*(?:\?[^#]*)?$/.test(속성(n, 'src') ?? '#') && 같은폴더(속성(n, 'src')).split('?')[0] === './' + 앱이름;
  // WHATWG HTML: module 판별은 앞뒤 공백을 떼지 않는 ASCII 대소문자 무시 일치다(Chrome·Safari는 type=" module "을 건너뛴다).
  const 모듈꼴 = n => /^module$/i.test(String(속성(n,'type') ?? ''));
  const 활성앱 = 활성스크립트.filter(앱주소);
  const 전체앱 = 스크립트.filter(앱주소);
  if (전체앱.length !== 활성앱.length) throw new Error('템플릿 안에 화면 앱 스크립트를 둘 수 없습니다.');
  if (활성앱.some(n => !모듈꼴(n))) throw new Error('화면 앱 스크립트는 type="module"이어야 합니다.');
  const 앱 = 하나(활성앱, '화면 앱');
  const 방문 = 활성스크립트.filter(n => /visit-count\.js/.test(속성(n,'src')));
  const 전체방문 = 스크립트.filter(n => /visit-count\.js/.test(속성(n,'src')));
  if (전체방문.length !== 방문.length || 방문.length > 1 || (방문.length && (속성(방문[0],'src') !== 방문자산 || 속성(방문[0],'type') !== 'module'))) throw new Error('방문 송신 파일의 판이나 로드 횟수가 달라졌습니다.');
  if (화면.방문필수 && !방문.length) throw new Error(화면.이름 + ' 원본의 방문 송신 파일을 찾을 수 없습니다.');
  const 공용 = new Set(화면.공용자산 || []);
  // 공용자산은 글꼴과 그림 자리(link · img · source)에서만 받는다. script로는 싣지 못한다
  const 자산확인 = (적힌주소, 태그 = '') => {
    if (태그 !== 'script' && 공용.has(적힌주소)) return;
    const url = 같은폴더(적힌주소);
    if (!url.startsWith('./') || !파일들.has(url.slice(2).split(/[?#]/)[0])) throw new Error('공개 사본에 없는 자산: ' + url);
  };
  // rel이 canonical 하나뿐인 link의 href가 이 화면의 공식 주소와 글자 그대로 같을 때만 사본 밖 주소로 받는다
  const 공식주소 = n => n.tagName === 'link' && String(속성(n, 'rel') ?? '').trim().toLowerCase() === 'canonical' &&
    !['src', 'srcset', 'imagesrcset'].some(k => 속성(n, k) !== undefined) && 속성(n, 'href') === new URL(쪽, 'https://synk.im').href;
  // rel이 alternate 하나뿐이고 hreflang이 있는 link의 href가 이 화면 규칙의 대체주소와 글자 그대로 같을 때만 받는다(내려받는 자산이 아니다)
  const 대체 = new Set(화면.대체주소 || []);
  const 대체주소 = n => n.tagName === 'link' && String(속성(n, 'rel') ?? '').trim().toLowerCase() === 'alternate' &&
    String(속성(n, 'hreflang') ?? '').trim() !== '' && !['src', 'srcset', 'imagesrcset'].some(k => 속성(n, k) !== undefined) &&
    대체.has(속성(n, 'href'));
  for (const n of 노드들) {
    if (!['script','link','img','source'].includes(n.tagName)) continue;
    if (공식주소(n) || 대체주소(n)) continue;
    for (const 이름 of ['src', 'href']) {
      const url = 속성(n, 이름);
      if (url && url !== 방문자산 && !(n.tagName === 'script' && url === 함께쓰는상자)) 자산확인(url, n.tagName);
    }
    const 후보 = 속성(n, 'srcset');
    if (후보 !== undefined && ['img', 'source'].includes(n.tagName)) srcset주소들(후보).forEach(url => 자산확인(url, n.tagName));
    const 그림후보 = 속성(n, 'imagesrcset');
    if (그림후보 !== undefined && n.tagName === 'link') srcset주소들(그림후보).forEach(url => 자산확인(url, n.tagName));
  }
  // 저장 직후 곧장 이동해도 첫 송신이 모듈을 기다리며 사라지지 않게 한다.
  // 이름 카드만 앱 앞에 별도 모듈을 둔다. 로드 시 전송하지 않으며 실패해도 앱은 독립 실행된다.
  const 앞 = 앱.sourceCodeLocation.startOffset, 뒤 = 앱.sourceCodeLocation.endOffset;
  const 준비 = 쪽 === 한글이름 ? '<script type="module" src="./core-action.mjs"></script>\n' : '';
  const 방문줄 = 방문.length ? '' : '\n<script type="module" src="' + 방문자산 + '"></script>';
  return 문서.slice(0, 앞) + 준비 + 문서.slice(앞, 뒤) + 방문줄 + 문서.slice(뒤);
}

// 행동이 여럿인 화면의 송신: 같은 송신 틀에서 이름을 받는 자리만 바꾼다. 목록 밖 이름은 버리고, 같은 이름은 처음 한 번만 보낸다.
function 여러행동송신(송신, 이름들) {
  const 바꾸기 = (글, 앞, 뒤) => { if (글.split(앞).length !== 2) throw new Error('행동송신.mjs의 틀이 달라졌습니다: ' + 앞); return 글.replace(앞, () => 뒤); };
  const 받기 = 바꾸기(송신.replaceAll('\r\n', '\n'), 'export async function sendCoreAction() {\n', 'const waiting = new Set(' + JSON.stringify(이름들) + ');\n\nexport async function sendCoreAction(action) {\n  if (!waiting.delete(action)) return;\n');
  return 바꾸기(받기, "'__ACTION_NAME__'", 'action');
}

export function 행동모듈(경로) {
  const { 행동, 보조행동 } = 화면규칙.get(경로) ?? {};
  if (!행동 || !Object.hasOwn(행동목록, 경로) || ![행동, ...(보조행동 || [])].every(이름 => 행동목록[경로].includes(이름))) throw new Error('화면의 성공 동작이 허용 목록에 없습니다.');
  const 송신 = fs.readFileSync(path.join(도구폴더, '행동송신.mjs'), 'utf8');
  if (보조행동) return 여러행동송신(송신, [행동, ...보조행동]).replace('__PAGE_PATH__', 경로);
  return 송신.replace('__PAGE_PATH__', 경로).replace('__ACTION_NAME__', 행동);
}

export function 새출력자리(출력) {
  const 새폴더 = path.resolve(출력);
  const 부모 = fs.realpathSync(path.dirname(새폴더));
  const 루트 = fs.realpathSync(임시루트);
  const 안쪽 = path.relative(루트, 부모);
  if ((루트 !== 임시루트) || 부모 !== path.dirname(새폴더) || 안쪽.startsWith('..') || path.isAbsolute(안쪽)) {
    throw new Error('이 작업본의 .tmp 안에 실제로 존재하는 폴더 아래의 새 출력 이름을 지정하세요.');
  }
  if (fs.existsSync(새폴더)) throw new Error('출력 자리가 이미 있습니다. 새 이름을 지정하세요.');
  return 새폴더;
}

// Windows에서 방금 쓴 파일을 다른 프로세스가 읽는 동안 폴더 이름 변경이 일시적으로 거절될 수 있다.
// 새 출력 자리만 허용한다. 다른 작업자가 만든 폴더에는 덮어쓰거나 복사하지 않는다.
function 후보확정(임시, 새폴더) {
  const 대기 = [20, 50, 100, 200, 400];
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(임시, 새폴더);
      return;
    } catch (e) {
      if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 대기.length) throw e;
      if (fs.lstatSync(새폴더, { throwIfNoEntry: false })) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 대기[i]);
      새출력자리(새폴더);
    }
  }
}

export function 공개사본({ 원본, 기준, 경로, 출력 }) {
  const 범위 = 범위도구.공개사본범위(JSON.parse(fs.readFileSync(기준, 'utf8')), 경로);
  const 새폴더 = 새출력자리(출력);
  const 부모 = path.dirname(새폴더);
  const 원본폴더 = fs.realpathSync(원본);
  const 원본거리 = path.relative(원본폴더, 새폴더);
  if (!원본거리.startsWith('..' + path.sep) && !path.isAbsolute(원본거리)) throw new Error('원본 안에는 출력할 수 없습니다.');
  const 파일들 = 모아읽기(원본폴더, 경로);
  규칙(경로).사전검사?.(파일들);
  const 앱이름 = 규칙(경로).앱파일 ?? 'app.js';
  파일들.set(앱이름, 화면앱(경로, 파일들.get(앱이름).toString('utf8')));
  const 보강 = 규칙(경로).스타일보강;
  if (보강) {
    const 스타일 = 파일들.get('style.css').toString('utf8');
    if (!스타일.includes(보강)) 파일들.set('style.css', 스타일 + '\n' + 보강 + '\n');
  }
  const 원문HTML = 파일들.get('index.html').toString('utf8'), 연결 = 규칙(경로).CSP연결;
  파일들.set('index.html', 화면HTML(연결 ? 연결더하기(원문HTML, 연결) : 원문HTML, 파일들, 경로));
  파일들.set('core-action.mjs', 행동모듈(경로));
  const 임시 = fs.mkdtempSync(path.join(부모, '.core-action-'));
  try {
    const 화면폴더 = path.join(임시, 경로.slice(1));
    for (const [이름, 내용] of 파일들) {
      const 대상 = path.join(화면폴더, 이름);
      fs.mkdirSync(path.dirname(대상), { recursive: true });
      fs.writeFileSync(대상, 내용);
    }
    fs.writeFileSync(path.join(임시, 'site-visit-scope.json'), JSON.stringify(범위, null, 2) + '\n');
    후보확정(임시, 새폴더);
  } finally {
    // mkdtemp로 직접 만든 .tmp 하위 작업 폴더만 정리한다.
    if (path.dirname(임시) === 부모) fs.rmSync(임시, { recursive: true, force: true });
  }
  return 새폴더;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: Object.fromEntries(['원본','기준','경로','출력'].map(k => [k, { type: 'string' }])) });
    if (!values.원본 || !values.기준 || !values.경로 || !values.출력) throw new Error('--원본 <화면 폴더> --기준 <현재 공개 목록.json> --경로 <화면 경로> --출력 <.tmp 아래 새 폴더>');
    console.log('공개 후보를 만들었습니다. ' + 공개사본(values));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
