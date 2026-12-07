#!/usr/bin/env node
// 기존 synk.im/ai/ 화이트 디자인(detail.css)은 그대로 두고, 최신 SHIFT 출강 내용만 입힌다.
// 사용: node 짓기.mjs <공개본폴더> <출력폴더> [--자산복사]
// 공개본폴더에 en/ai/index.html 이 있으면 영문판(/en/ai/)도 함께 짓는다(없으면 한국어판만).
// 입력은 원본 ai/index.html 이든, 이미 이 스크립트를 거친 출력이든 같은 결과를 낸다(멱등).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');

const argv = process.argv.slice(2);
const flags = new Set(argv.filter(a => a.startsWith('--')));
const [SRC, OUT] = argv.filter(a => !a.startsWith('--'));
if (!SRC || !OUT) {
  console.error('사용: node 짓기.mjs <공개본폴더> <출력폴더> [--자산복사]');
  process.exit(2);
}
const die = msg => { console.error(`[짓기] 중단: ${msg}`); process.exit(1); };

// ───────────────────────── 카본(gemini-4-carbon-high) 확정 문구 ─────────────────────────
const TITLE = 'AI 강의 | SYNK';
const DESC = '기업, 공공기관, 학교, 소상공인 맞춤 AI 출강. 이론 설명 대신 당장 현업에 쓸 결과물을 수업 시간 안에 완성합니다.';
const PDF_URL = '/ai/files/shift-instructor-intro.pdf';
const PDF_NAME = 'SYNK_SHIFT_양유호_AI강사소개서.pdf';

const FORMATS = [
  ['01', '단일 특별강의', '90분~2시간', '실제 업무 시연과 핵심 실습으로 당장 쓸 AI 활용법을 익힙니다. SYNK 실전 AI 도서 저자 직강도 가능합니다.', '기업, 공공기관, 대학, 교직원'],
  ['02', '실무 집중 워크숍', '4시간', '문서 작성, 자동화, 웹 도구, 광고 영상, 마케팅 중 필요한 과제 1건을 골라 현장에서 완성합니다.', '실무 팀, 기획자, 마케터, 창업자, 소상공인'],
  ['03', '하루 마스터 과정', '하루 7시간', '오전에는 실무 문서 설계를 익히고, 오후에는 업무 자동화와 웹 도구 제작까지 하루에 마칩니다.', '사무직, 공무원, 팀장, 비개발 직군, 창업자'],
  ['04', '기관 맞춤 및 4주 과정', '2차시~4주', '학교 정규 수업, 공공기관 연수, 기업 4주 실무반까지 교육 목표와 수준에 맞춰 설계합니다.', '중고등학생, 학부모, 교직원, 공무원, 기업 실무 팀'],
];

const AUDIENCES = [['전체', ''], ['기업', 'company'], ['기관', 'public'], ['학교', 'school'], ['소상공인', 'shop']];

const COURSES = [
  { id: 'talk', no: '01', cat: 'AI 특강', aud: ['company', 'public'],
    title: '비개발자를 위한 실전 AI 업무 활용',
    worry: 'AI를 써 봤지만 정작 일하는 시간은 줄지 않을 때',
    who: '기업과 기관의 전 직원', time: '2시간', cap: '30명 이내',
    out: ['메일, 회의록, 자료 요약 중 내 업무 1건 완성', '실무에 바로 꺼내 쓰는 프롬프트 템플릿'],
    steps: [[15, '실제 사무 업무를 AI로 처리하는 실시간 시연'], [20, '같은 업무를 맡겨 보고 AI 도구별 강점 비교'], [45, '보안 수칙 확인 후 내 업무 1건 실습과 결과물 다듬기'], [20, '틀린 숫자와 거짓 정보를 걸러내는 사실 확인 실습'], [20, '실무에 바로 쓸 과제 정리와 질의응답']],
    prep: '무료 AI 계정 1개와 노트북 또는 스마트폰. 31명 이상은 강사 시연 중심으로 진행합니다.' },
  { id: 'report', no: '02', cat: '문서 실습', aud: ['company', 'public'],
    title: 'AI 문서와 보고서',
    worry: '보고서와 공문 초안 작성에 매번 시간을 뺏길 때',
    who: '매주 보고서와 공문, 업무 메일을 쓰는 사무직과 공무원', time: '2~4시간', cap: '20명 이내',
    out: ['우리 조직 양식에 맞춘 1페이지 보고서 초안', '문서마다 바로 꺼내 쓰는 프롬프트 템플릿', '수치와 사실 오류를 잡아내는 문서 검수표'],
    steps: [[15, '다듬기 전후 보고서 문장과 구성 비교'], [25, '메모와 회의록으로 보고서 목차와 뼈대 잡기'], [35, '우리 조직의 양식과 문체에 맞춰 초안 완성'], [25, '원본 자료와 숫자, 날짜, 고유명사 대조 검수'], [20, '완성한 보고서를 공유 메일과 요약본으로 변환']],
    prep: '무료 AI 계정 1개와 빈 보고서 양식. 내부 자료 대신 강사가 준비한 예제 자료로 안전하게 실습합니다.' },
  { id: 'automation', no: '03', cat: '자동화 워크숍', aud: ['company', 'shop'],
    title: 'AI 업무 자동화 입문',
    worry: '매주 똑같이 반복하는 단순 업무를 줄이고 싶을 때',
    who: '반복 업무가 많은 실무자와 팀장, 1인 창업가, 소상공인', time: '4시간', cap: '12명 이내',
    out: ['매주 쓰는 반복 업무 전용 프롬프트', '일정에 맞춰 돌아가는 업무 자동화 설계안', '오류 시 멈춤 기준과 담당자 점검 매뉴얼'],
    steps: [[35, '실제 자동화 사례 확인과 내 반복 업무 1건 고르기'], [45, 'AI로 직접 실행해 본 뒤 결과물 양식 고정하기'], [45, '멈춤 조건과 금지 사항을 담은 자동화 규칙 세우기'], [35, '정기 실행 일정이나 반복 알림 연결하기'], [45, '오류 데이터로 멈춤 작동을 시험하고 운영 매뉴얼 정리'], [15, '완성한 자동화 흐름 공유와 실무 적용 계획 정리']],
    prep: '무료 AI 계정 1개와 매주 반복하는 업무 목록. 기본적인 AI 사용 경험이 있는 분께 권합니다.' },
  { id: 'maker', no: '04', cat: '바이브코딩', aud: ['company', 'shop'],
    title: '코딩 없이 내 도구 만들기',
    worry: '개발자 없이 실무에 바로 쓸 맞춤 도구가 필요할 때',
    who: '코딩 경험이 없는 직장인, 기획자, 1인 창업가, 소상공인', time: '4시간', cap: '12명 이내',
    out: ['공유 링크나 HTML 파일로 바로 열어 쓰는 실무 웹 도구 1종', '오류를 고치고 기능을 더하는 프롬프트 가이드', '새 도구를 혼자 만들 때 쓰는 설계 프롬프트'],
    steps: [[20, '짧은 요청과 구체적인 기능 설명의 결과물 비교'], [35, '만들 도구의 핵심 기능과 정상 작동 점검 항목 정리'], [25, '설치 없이 웹 화면에서 첫 작동 버전 만들기'], [60, '실행 오류를 잡고 쓰기 편하게 다듬기 3회 반복'], [10, '공유 링크 만들기와 HTML 파일 저장'], [50, '참여자끼리 써 보며 막히는 부분 즉시 고치기'], [20, '설계 프롬프트 정리와 다른 업무 응용법 안내']],
    prep: '노트북과 무료 AI 계정 1개. 로그인이나 결제 연동 없이 바로 쓰는 단일 화면 도구를 만듭니다.' },
  { id: 'video', no: '05', cat: '영상 워크숍', aud: ['shop'],
    title: 'AI 브랜드 광고 영상 제작',
    worry: 'AI 영상이 어색해 실제 홍보에 쓰기 망설여질 때',
    who: '만 18세 이상 소상공인, 1인 마케터, 예비 창업가, 입문자', time: '4시간', cap: '6~8명',
    out: ['15초 세로형 브랜드 광고 영상 1편(4컷 구성)', '게시 전 영상 완성도 점검표'],
    steps: [[null, '브랜드 매력을 살리는 15초 세로 광고 4컷 기획'], [null, '웹 이미지 도구로 색감과 분위기를 맞춘 4컷 제작'], [null, '웹 영상 도구로 각 장면에 자연스러운 움직임 연출'], [null, '컷 연결과 자막 배치로 15초 세로형 광고 완성'], [null, '함께 보며 가장 어색한 한 컷을 다시 제작해 보완']],
    prep: '무료 웹 이미지 및 영상 도구 계정과 홍보할 제품 자료를 준비합니다. AI 가상인물 표기와 저작권 원칙을 준수합니다.' },
  { id: 'promo', no: '06', cat: '소상공인 실습', aud: ['shop', 'public'],
    title: '소상공인 AI 마케팅 콘텐츠 제작',
    worry: '매장 홍보글 작성과 고객 리뷰 응대를 혼자 해내기 벅찰 때',
    who: '소상공인, 1인 사업자, 지자체 및 소상공인 지원기관', time: '2시간', cap: '20명 이내',
    out: ['포털 매장 및 브랜드 소개글', '바로 쓰는 SNS 홍보 게시글 3편', '제품 사진을 살린 홍보 이미지 1장', '상황별 리뷰 응대 문구와 프롬프트 모음'],
    steps: [[20, '우리 매장만의 강점 한 문장 정리와 기존 소개글 점검'], [10, 'AI 활용 표기 기준과 고객 개인정보 보호 원칙 안내'], [25, '포털 매장 소개글 작성과 자연스러운 말투 다듬기'], [15, '완성한 소개글을 바탕으로 SNS 홍보글 3편 작성'], [20, '제품 사진 보정과 실물 대비 과장 여부 점검'], [12, '칭찬 리뷰와 아쉬운 리뷰별 맞춤 답글 양식 작성'], [8, '전용 프롬프트 저장과 다음 주 홍보글 게시 일정 확정']],
    prep: '스마트폰과 제품 사진 5장, 대표 메뉴와 가격표를 준비합니다. 지자체 및 소상공인 지원기관 교육으로도 운영합니다.' },
  { id: 'literacy', no: '07', cat: '학교 및 기관', aud: ['school', 'public'],
    title: 'AI 리터러시와 진로',
    worry: '학생 진로 지도나 기관 내 안전한 AI 활용 기준이 필요할 때',
    who: '중고등학생, 학부모, 교직원, 공공기관 전 직원', time: '2차시 / 2시간', cap: '학급 또는 강당 단위',
    out: ['학교 과정: 학생별 AI 시대 진로 설계 활동지', '기관 과정: 실무 AI 보안 수칙 및 사실 확인 기준안'],
    steps: [[null, 'AI가 그럴듯하게 틀리는 실제 오류 사례 분석'], [null, '출처 파악, 원문 대조, 교차 검증 3단계 사실 확인법'], [null, '개인정보 보호와 저작권, AI 결과물 표기 기준 정리'], [null, '학생 진로 설계 활동지 또는 기관 보안 기준안 완성']],
    prep: '참여자 개별 계정 없이 강사 시연과 활동지로 진행합니다. 전교생 및 전 직원 강당 특강도 가능합니다.' },
  { id: 'pilot', no: '시범', cat: '학교 시범 수업', aud: ['school'],
    title: '중고등 AI 창작 워크숍',
    worry: '학생들이 직접 기획하고 작품을 완성하는 실습 수업이 필요할 때',
    who: '중고등학생 (학교 단위 시범 운영)', time: '4교시', cap: '학급 단위',
    out: ['질문을 구체화하며 완성한 단계별 창작 작품 3점'],
    steps: [[null, '주제를 정해 첫 질문으로 1차 창작물 제작'], [null, '1차 결과의 아쉬운 점을 보완해 2차 창작물 제작'], [null, '분위기와 구도를 다듬은 최종 작품 완성 및 비교 발표']],
    prep: '학교 관리 계정이나 연령 기준에 맞는 무료 계정으로 소규모 시범 수업을 운영합니다.' },
];

const AWARDS = [
  ['12월', '서울시 용산 AI 스마트도시 수상작', '용산국제업무지구 아이디어 공모 우수상, 「첫 100일 동행」', '서울특별시'],
  ['11월', '서울로미디어캔버스 공식 전시작', '단편 애니메이션 공모 당선작 「다리가 기억하는 것」, 공공 미디어 상영', '서울특별시'],
  ['11월', '의왕시 창업아이디어 파이널리스트', '청년 e-Room 최종 본선 진출', '의왕시'],
  ['10월', '중소벤처기업부 모두의 창업 선정', 'AI 한국어 교육 부문 1라운드', '중소벤처기업부'],
  ['9월', '소셜벤처 프렙스쿨 14기 공식 선발', '창업 육성 과정', '유원대 충남 앵커사업단'],
];

// ───────────── 브라우저와 공유하는 함수(toString 으로 그대로 심는다) ─────────────
function esc(s) {
  return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
}
function mailHref(sel) {
  const base = '대상:\r\n희망 시간:\r\n예상 인원:\r\n일정:\r\n';
  const subject = sel ? 'AI 출강 문의: ' + sel.label : 'AI 출강 문의';
  const body = sel ? '선택한 ' + sel.kind + ': ' + sel.label + '\r\n\r\n' + base : base;
  return 'mailto:hello@synk.im?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}
function askHref(kind, label) {
  return '?askKind=' + encodeURIComponent(kind) + '&askLabel=' + encodeURIComponent(label) + '#ask';
}
function stageHTML(c) {
  const hasMin = c.steps.some(s => s[0] != null);
  return '<p class="cur-meta"><span class="cur-no">' + esc(c.no) + '</span><span>' + esc(c.cat) + '</span></p>'
    + '<h3 id="curStageTitle">' + esc(c.title) + '</h3>'
    + '<p class="cur-worry">' + esc(c.worry) + '</p>'
    + '<dl class="cur-spec">'
    + '<div><dt>교육 대상</dt><dd>' + esc(c.who) + '</dd></div>'
    + '<div><dt>소요 시간</dt><dd>' + esc(c.time) + '</dd></div>'
    + '<div><dt>권장 정원</dt><dd>' + esc(c.cap) + '</dd></div>'
    + '</dl>'
    + '<div class="cur-out"><h4>실습 결과물</h4><ul>' + c.out.map(o => '<li>' + esc(o) + '</li>').join('') + '</ul></div>'
    + '<details class="cur-more"><summary>세부 진행 순서와 준비사항</summary>'
    + '<ol class="cur-steps' + (hasMin ? '' : ' no-min') + '">'
    + c.steps.map(s => '<li><span>' + esc(s[1]) + '</span>' + (s[0] != null ? '<span class="cur-min">' + s[0] + '분</span>' : '') + '</li>').join('')
    + '</ol>'
    + '<p class="cur-prep"><b>준비사항</b><span>' + esc(c.prep) + '</span></p>'
    + '</details>'
    + '<a class="text-link cur-go" href="' + esc(askHref('과정', c.title)) + '" data-ask-kind="과정" data-ask-label="' + esc(c.title) + '">이 과정으로 문의하기 <span class="arr" aria-hidden="true">→</span></a>';
}

// ───────────────────────── 새 구역 HTML ─────────────────────────
const ARR = '<span class="arr" aria-hidden="true">→</span>';

const HERO = `<header class="hero dark" data-tone="dark">
    <img class="hero-bg" src="/assets/v11/hall-front.webp" style="object-position:66% 28%" alt="어두운 강당 무대에서 관객을 바라보며 설명하는 강사와 노트북을 편 청중. 3D 일러스트.">
    <div class="hero-say">
      <span class="hero-n">AI 실무 출강</span>
      <h1>AI로 회사를 운영하는 강사진이<br>바로 쓰는 실무를 가르칩니다</h1>
      <p class="hero-lead">기능 설명 대신 현장 실습으로 당장 업무에 쓸 결과물을 완성합니다. 2027년 2월부터 기업, 공공기관, 학교, 소상공인 출강을 진행합니다.</p>
      <div class="hero-go"><a class="pill light" href="#ask">출강 문의하기 ${ARR}</a><a class="text-link" href="/shift/ai-one-task/">내 업무 하나, 3분 만에 AI로 끝내 보기 ${ARR}</a><a class="text-link" href="${PDF_URL}" download="${PDF_NAME}">강사 소개서 PDF <span class="arr" aria-hidden="true">↓</span></a><span>단일 특강, 4시간 워크숍, 하루 7시간, 기관 맞춤 4주 과정</span></div>
    </div>
  </header>`;

const SEC_FORMATS = `<section class="sec warm" id="formats" aria-labelledby="formats-title">
    <div class="sec-head">
      <p class="tag">출강 과정</p>
      <h2 id="formats-title">일정과 목적에 맞춘<br>4가지 출강 과정</h2>
      <p>단일 특강부터 하루 집중반, 4주 과정까지 현장 여건에 맞춰 편성합니다.</p>
    </div>
    <ol class="lines fmt">
${FORMATS.map(([no, name, time, desc, who]) => `      <li><span class="no">${no}</span><h3>${esc(name)}<small>${esc(time)}</small></h3><div class="fmt-say"><p>${esc(desc)}</p><dl class="fmt-who"><dt>교육 대상</dt><dd>${esc(who)}</dd></dl><a class="text-link fmt-go" href="${esc(askHref('출강 과정', name))}" data-ask-kind="출강 과정" data-ask-label="${esc(name)}" aria-label="${esc(name)} 문의하기">문의하기 ${ARR}</a></div></li>`).join('\n')}
    </ol>
  </section>`;

const SEC_CURRICULUM = `<section class="sec" id="curriculum" aria-labelledby="curriculum-title">
    <div class="sec-head">
      <p class="tag">커리큘럼</p>
      <h2 id="curriculum-title">대상과 직무에 맞춘<br>7개 대표 과정</h2>
      <p>참여자 수준과 실제 업무에 맞춰 실습 과제를 조정합니다.</p>
    </div>
    <div class="tour-tabs cur-tabs" role="tablist" aria-label="교육 대상"><span class="jelly" aria-hidden="true"></span>${AUDIENCES.map(([label, aud], i) => `<button type="button" role="tab" id="cur-t-${aud || 'all'}" data-aud="${aud}" aria-controls="curPanel" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${label}</button>`).join('')}</div>
    <div class="cur" id="curPanel" role="tabpanel" aria-labelledby="cur-t-all">
      <ol class="cur-list" id="curList">
${COURSES.map((c, i) => `        <li><button type="button" class="cur-row" data-id="${c.id}" aria-pressed="${i === 0}" aria-controls="curStage"><span class="no">${esc(c.no)}</span><b>${esc(c.title)}</b><small>${esc(c.time)}</small></button></li>`).join('\n')}
      </ol>
      <div class="cur-stage" id="curStage" aria-live="polite">${stageHTML(COURSES[0])}</div>
    </div>
  </section>`;

const SEC_TEACHERS = `<section class="sec" id="teachers" aria-labelledby="teachers-title">
    <div class="sec-head">
      <p class="tag">강사 소개</p>
      <h2 id="teachers-title">직접 서비스를 만들고 운영하며<br>검증한 방식만 가르칩니다</h2>
      <p>웹 서비스와 AI 영상 스튜디오, 한국어 교육 채널까지 회사 전반의 업무를 AI로 직접 운영합니다.</p>
    </div>
    <div class="teachers">
    <div class="teacher">
      <div class="teacher-pic"><img src="/assets/v11/d/t-yuho.webp" alt="양유호. 3D로 그린 인물이다." loading="lazy"></div>
      <div class="teacher-say">
        <h3><small>AI 자동화, 1인 창업가, 실무 바이브코딩 전문 강의</small>양유호</h3>
        <dl class="cv">
          <dt>강의 분야</dt><dd>AI 업무 자동화, 1인 창업 실전 운영, 바이브코딩 도구 제작, AI 광고 영상, 학교 진로 특강</dd>
          <dt>법인 운영</dt><dd>SYNK 대표, 매일 60건 이상의 자동화 업무와 자체 웹 서비스, AI 광고 스튜디오 직접 운영</dd>
          <dt>특강 경력</dt><dd data-qa="talk-history">인천외고, 분당대진고, 수성고등학교, 한국보육원 외 다수 특강</dd>
          <dt>대표 채널</dt><dd><a href="https://www.instagram.com/synk.mn/" target="_blank" rel="noopener">인스타그램 @synk.mn</a><br><a href="https://www.facebook.com/synkworld" target="_blank" rel="noopener">페이스북 SYNK</a></dd>
        </dl>
        <a class="text-link" href="/founder/">회사 소개 전체 보기 ${ARR}</a>
      </div>
    </div>
    <div class="teacher">
      <div class="teacher-pic"><img src="/assets/v11/d/t-jaeheon.webp" alt="김재헌. 3D로 그린 인물이다." loading="lazy"></div>
      <div class="teacher-say">
        <h3><small>AI 실무 강사</small>김재헌</h3>
        <dl class="cv">
          <dt>소개</dt><dd>실제 업무를 AI로 자동화해 운영하며, 현장의 적용 과정을 채널에 공개하고 있습니다.</dd>
          <dt>대표 채널</dt><dd><a href="https://www.facebook.com/profile.php?id=61596436391833" target="_blank" rel="noopener">페이스북 Korea with Zeo</a></dd>
        </dl>
      </div>
    </div>
    </div>
    <div class="awards" aria-labelledby="awards-title">
      <div class="awards-head"><h3 id="awards-title">SYNK 강사진 최근 수상 및 공식 선정</h3><span>2026년 기준</span></div>
      <ol class="awards-list">
${AWARDS.map(([m, t, d, org]) => `        <li><span class="aw-m">${esc(m)}</span><span class="aw-say"><b>${esc(t)}</b><span>${esc(d)}</span></span><span class="aw-org">${esc(org)}</span></li>`).join('\n')}
      </ol>
    </div>
  </section>`;

const SEC_ASK = `<section class="sec warm" id="ask" tabindex="-1" aria-labelledby="ask-title">
    <div class="sec-head">
      <p class="tag">출강 문의</p>
      <h2 id="ask-title">문의 메일을 보내 주시면<br>일정과 견적을 안내합니다</h2>
      <p>기업, 공공기관, 학교, 소상공인 등 교육 대상과 현장 일정에 맞춰 과정을 편성합니다.</p>
    </div>
    <ul class="arms ask-arms" aria-label="출강 가능 범위">
      <li><b>문의 대상</b><span>기업, 공공기관, 학교, 소상공인</span></li>
      <li><b>가능한 강의 시간</b><span>90분~2시간 특강, 4시간 워크숍, 하루 7시간, 2차시~4주 맞춤</span></li>
      <li><b>출강 일정과 견적</b><span>2027년 2월부터 출강, 개별 견적</span></li>
    </ul>
    <p class="mail-ctx" id="mailCtx" hidden><span id="mailCtxText"></span><button type="button" id="mailCtxClear">선택 해제</button></p>
    <a class="mail-hero" id="mailHero" data-qa="inq-mail" href="${esc(mailHref(null))}">hello@synk.im <span aria-hidden="true">↗</span></a>
    <p class="mail-guide">대상, 희망 시간, 예상 인원, 일정을 적어 보내 주시면 빠르게 답변합니다.</p>
    <p class="mail-privacy">학생이나 직원의 개인정보는 제외하고 작성해 주시기 바랍니다. <a href="https://synk.im/privacy/#website-questions">문의 시 개인정보 처리 안내</a></p>
    <div class="ask-act"><a class="pill" id="mailBtn" href="${esc(mailHref(null))}">메일 바로 쓰기</a><button type="button" class="pill line" id="copyBtn" aria-live="polite">메일 주소 복사</button><a class="text-link" id="pdfBtn" href="${PDF_URL}" download="${PDF_NAME}">강사 소개서 PDF</a></div>
  </section>`;

// 언어마다 다른 것: 과정 · 형태 자료, 메일 · 무대 함수, 선택 종류 값, 배너 글, 복사 알림. 나머지 동작은 한 벌이다.
const scriptBody = o => `(()=>{
const C=${JSON.stringify(o.courses)};
const F=${JSON.stringify(o.formats)};
${o.pre || ''}${esc.toString()}
${o.mailHref}
${askHref.toString()}
${o.stageHTML}
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const ctx=$('#mailCtx'),ctxTxt=$('#mailCtxText'),hero=$('#mailHero'),mbtn=$('#mailBtn'),askEl=$('#ask');
const validAsk=(k,l)=>(k===${o.kindFormat}&&F.includes(l))||(k===${o.kindCourse}&&C.some(c=>c.title===l));
const setCtx=sel=>{const h=mailHref(sel);if(hero)hero.href=h;if(mbtn)mbtn.href=h;if(!ctx)return;if(sel){ctxTxt.textContent=${o.ctxText};ctx.hidden=false;}else{ctxTxt.textContent='';ctx.hidden=true;}};
const syncFromUrl=()=>{const p=new URLSearchParams(location.search);if(validAsk(p.get('askKind'),p.get('askLabel')))setCtx({kind:p.get('askKind'),label:p.get('askLabel')});else setCtx(null);};
syncFromUrl();
addEventListener('popstate',syncFromUrl);
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('[data-ask-label]');if(!a)return;
if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
e.preventDefault();setCtx({kind:a.dataset.askKind,label:a.dataset.askLabel});
const nextHref=a.getAttribute('href');if(nextHref&&location.search+location.hash!==nextHref){try{history.pushState(null,'',nextHref);}catch(_){}}
if(askEl){askEl.scrollIntoView({block:'start',behavior:still?'auto':'smooth'});askEl.focus({preventScroll:true});}});
const clr=$('#mailCtxClear');if(clr)clr.addEventListener('click',()=>{setCtx(null);if(location.search){try{history.pushState(null,'',location.pathname+'#ask');}catch(_){}}});
const copy=$('#copyBtn');if(copy){const idle=copy.textContent;let t=0;copy.addEventListener('click',async()=>{let ok=false;
try{await navigator.clipboard.writeText('hello@synk.im');ok=true;}catch(_){const ta=document.createElement('textarea');ta.value='hello@synk.im';ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';document.body.append(ta);ta.select();try{ok=document.execCommand('copy');}catch(__){}ta.remove();}
copy.textContent=ok?${o.copied}:${o.copyFail};clearTimeout(t);t=setTimeout(()=>{copy.textContent=idle;},ok?2200:3200);});}
const sec=$('#curriculum');if(!sec)return;
const bar=$('.tour-tabs',sec),jelly=$('.jelly',bar),tabs=$$('[role=tab]',bar),rows=$$('.cur-row',sec),stage=$('#curStage',sec),panel=$('#curPanel',sec);
let at=null,sel=(rows.find(r=>r.getAttribute('aria-pressed')==='true')||rows[0]).dataset.id;
const place=(b,move)=>{const to={x:b.offsetLeft,w:b.offsetWidth};
if(move&&at&&!still&&jelly.animate&&(at.x!==to.x||at.w!==to.w)){const r=to.x>at.x,L=(a,c,k)=>a+(c-a)*k;
const l=r?L(at.x,to.x,.22):L(at.x,to.x,.78),rr=r?L(at.x+at.w,to.x+to.w,.78):L(at.x+at.w,to.x+to.w,.22);
jelly.animate([{transform:'translateX('+at.x+'px) scaleY(1)',width:at.w+'px'},{transform:'translateX('+l+'px) scaleY(.88)',width:(rr-l)+'px',offset:.45},
{transform:'translateX('+to.x+'px) scaleY(1.05)',width:to.w+'px',offset:.78},{transform:'translateX('+to.x+'px) scaleY(1)',width:to.w+'px'}],{duration:480,easing:'cubic-bezier(.3,.7,.25,1)'});}
jelly.style.transform='translateX('+to.x+'px)';jelly.style.width=to.w+'px';at=to;};
const show=id=>{const c=C.find(x=>x.id===id);if(!c)return;sel=id;rows.forEach(r=>r.setAttribute('aria-pressed',String(r.dataset.id===id)));stage.innerHTML=stageHTML(c);};
const pick=(b,focus)=>{const aud=b.dataset.aud;tabs.forEach(t=>{const on=t===b;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;});
if(panel)panel.setAttribute('aria-labelledby',b.id);
rows.forEach(r=>{const c=C.find(x=>x.id===r.dataset.id);r.parentNode.hidden=!!aud&&!c.aud.includes(aud);});
const vis=rows.filter(r=>!r.parentNode.hidden);if(vis.length&&!vis.some(r=>r.dataset.id===sel))show(vis[0].dataset.id);
place(b,true);if(focus)b.focus();};
tabs.forEach((b,i)=>{b.addEventListener('click',()=>pick(b));b.addEventListener('keydown',e=>{const k=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
if(e.key==='Home'||e.key==='End'){e.preventDefault();pick(tabs[e.key==='Home'?0:tabs.length-1],true);return;}
if(k){e.preventDefault();pick(tabs[(i+k+tabs.length)%tabs.length],true);}});});
rows.forEach(r=>r.addEventListener('click',()=>{show(r.dataset.id);if(innerWidth<=900)stage.scrollIntoView({block:'nearest',behavior:still?'auto':'smooth'});}));
const now=()=>tabs.find(t=>t.getAttribute('aria-selected')==='true')||tabs[0];
const edge=()=>{const m=bar.scrollWidth-bar.clientWidth;bar.classList.toggle('more-l',m>2&&bar.scrollLeft>2);bar.classList.toggle('more-r',m>2&&bar.scrollLeft<m-2);};
bar.classList.add('on');place(now(),false);edge();bar.addEventListener('scroll',edge,{passive:true});
const fit=()=>{place(now(),false);edge();};addEventListener('resize',fit);document.fonts&&document.fonts.ready.then(fit);window.ResizeObserver&&new ResizeObserver(fit).observe(tabs[tabs.length-1]);
})();`;
const SCRIPT_BODY = scriptBody({
  courses: COURSES, formats: FORMATS.map(f => f[1]),
  mailHref: mailHref.toString(), stageHTML: stageHTML.toString(),
  kindFormat: "'출강 과정'", kindCourse: "'과정'", ctxText: "'선택한 '+sel.kind+': '+sel.label",
  copied: "'복사했습니다'", copyFail: "'직접 복사: hello@synk.im'",
});
const GRAFT_SCRIPT = `<script id="shift-ai-graft-script">${SCRIPT_BODY}</script>`;

const STYLE = `<style id="shift-ai-graft-style">
#formats .lines li{align-items:start}
#formats .lines h3 small{display:block;margin-top:12px;font:var(--t-cap);letter-spacing:0;color:var(--cap)}
.fmt-say{display:grid;gap:var(--g2);justify-items:start;min-width:0}
.fmt-who{display:flex;flex-wrap:wrap;gap:4px 12px;font:var(--t-cap);color:var(--cap)}
.fmt-who dt{font-weight:800;color:var(--ink)}
#curriculum .cur-tabs{margin-bottom:var(--g3)}
.cur{display:grid;grid-template-columns:minmax(0,.86fr) minmax(0,1.14fr);gap:var(--g4) var(--split-gap);align-items:start}
.cur-list{border-top:1px solid var(--hair)}
.cur-list li[hidden]{display:none}
.cur-row{display:grid;grid-template-columns:clamp(44px,4.2vw,58px) minmax(0,1fr) auto;align-items:baseline;gap:6px 16px;width:100%;padding:20px 16px 20px 18px;border:0;border-bottom:1px solid var(--hair);border-radius:0;background:transparent;color:var(--ink);font:inherit;text-align:left;cursor:pointer;box-shadow:inset 3px 0 0 transparent;transition:background-color .25s var(--ease),box-shadow .25s var(--ease)}
.cur-row:hover{background:var(--mist)}
.cur-row[aria-pressed="true"]{background:var(--mist);box-shadow:inset 3px 0 0 var(--acc)}
.cur-row:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}
.cur-row .no{font:var(--t-cap);font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.cur-row b{font:var(--t-h4);letter-spacing:-.02em}
.cur-row small{font:var(--t-cap);color:var(--cap);white-space:nowrap}
.cur-stage{display:grid;gap:var(--g3);align-content:start;min-width:0;background:var(--mist);border-radius:var(--r-lg);padding:var(--pad-s)}
.cur-meta{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;font:var(--t-cap);color:var(--cap)}
.cur-meta .cur-no{font-weight:800;color:#C2402F;font-variant-numeric:tabular-nums}
.cur-stage h3{font:var(--t-h3);letter-spacing:-.03em;margin-top:calc(var(--g2) - var(--g3))}
.cur-worry{font:var(--t-lead)}
.cur-spec{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid var(--hair);border-bottom:1px solid var(--hair)}
.cur-spec div{display:grid;gap:6px;align-content:start;padding:16px 16px 16px 0;min-width:0}
.cur-spec div+div{padding-left:16px;border-left:1px solid var(--hair)}
.cur-spec dt{font:var(--t-cap);color:var(--cap)}
.cur-spec dd{font:var(--t-body);font-weight:700}
.cur-out h4{font:var(--t-h4);letter-spacing:-.02em}
.cur-out ul{display:grid;gap:10px;margin-top:14px}
.cur-out li{position:relative;padding-left:20px;font:var(--t-body)}
.cur-out li::before{content:"";position:absolute;left:2px;top:.7em;width:7px;height:7px;border-radius:50%;background:var(--acc)}
.cur-more{border-top:1px solid var(--hair)}
.cur-more summary{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 0 0;font:var(--t-body);font-weight:700;cursor:pointer;list-style:none}
.cur-more summary::-webkit-details-marker{display:none}
.cur-more summary::after{content:"+";font:var(--t-h4);line-height:1;transition:transform .3s var(--ease)}
.cur-more[open] summary::after{transform:rotate(45deg)}
.cur-more summary:focus-visible{outline:2px solid var(--ink);outline-offset:4px}
.cur-steps{counter-reset:step;margin-top:14px;border-top:1px solid var(--hair)}
.cur-steps li{counter-increment:step;display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:4px 12px;align-items:baseline;padding:12px 0;border-bottom:1px solid var(--hair);font:var(--t-cap);color:var(--ink)}
.cur-steps li::before{content:counter(step);font-weight:800;color:var(--cap);font-variant-numeric:tabular-nums}
.cur-steps.no-min li{grid-template-columns:28px minmax(0,1fr)}
.cur-min{color:var(--cap);white-space:nowrap;font-variant-numeric:tabular-nums}
.cur-prep{display:grid;gap:6px;margin-top:16px;font:var(--t-cap);color:var(--cap)}
.cur-prep b{color:var(--ink);font-weight:800}
.cur-go{justify-self:start}
.awards{margin-top:var(--g4)}
.awards-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px 24px;padding-bottom:var(--g2)}
.awards-head h3{font:var(--t-h4);letter-spacing:-.02em}
.awards-head span{font:var(--t-cap);color:var(--cap)}
.awards-list{border-top:1px solid var(--hair)}
.awards-list li{display:grid;grid-template-columns:clamp(52px,5.6vw,80px) minmax(0,1fr) minmax(0,.34fr);gap:6px var(--g3);align-items:baseline;padding:20px 0;border-bottom:1px solid var(--hair)}
.aw-m{font:var(--t-body);font-weight:800;font-variant-numeric:tabular-nums}
.aw-say{display:grid;gap:4px;min-width:0}
.aw-say b{font:var(--t-h4);letter-spacing:-.02em}
.aw-say span{font:var(--t-body);color:var(--cap)}
.aw-org{font:var(--t-cap);color:var(--cap);text-align:right}
#ask:focus{outline:none}
#ask .ask-arms{padding-top:0}
.mail-ctx{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;margin-top:var(--g4);padding:14px 18px 14px 22px;border-radius:var(--r-md);background:var(--paper);box-shadow:inset 3px 0 0 var(--acc);font:var(--t-body);font-weight:700}
.mail-ctx[hidden]{display:none}
.mail-ctx button{padding:4px 0;border:0;background:transparent;color:var(--cap);font:var(--t-cap);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.mail-ctx button:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
.mail-hero{display:inline-block;max-width:100%;margin-top:var(--g4);font:700 clamp(32px,6.8vw,96px)/1.04 var(--sans);letter-spacing:-.045em;color:var(--ink);overflow-wrap:anywhere;transition:color .25s var(--ease)}
.mail-ctx:not([hidden])+.mail-hero{margin-top:var(--g3)}
.mail-hero:hover{color:var(--acc)}
.mail-hero:focus-visible{outline:2px solid var(--ink);outline-offset:6px;border-radius:var(--r-md)}
.mail-guide{margin-top:var(--g3);font:var(--t-lead);max-width:34em}
.mail-privacy{margin-top:var(--g2);font:var(--t-cap);color:var(--cap);max-width:60em}
.mail-privacy a{text-decoration:underline;text-underline-offset:3px}
.ask-act{display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;margin-top:var(--g3)}
button.pill{border:0;cursor:pointer;font:600 17px/1 var(--sans)}
.pill.line{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--ink)}
@media (max-width:900px){
  .fmt-say{grid-column:2}
  .cur{grid-template-columns:1fr}
}
@media (max-width:600px){
  .cur-row{padding:18px 12px 18px 14px;gap:6px 12px}
  .cur-spec{grid-template-columns:1fr}
  .cur-spec div{padding:12px 0}
  .cur-spec div+div{padding-left:0;border-left:0;border-top:1px solid var(--hair)}
  .awards-list li{grid-template-columns:44px minmax(0,1fr)}
  .aw-org{grid-column:2;text-align:left}
}
@media (prefers-reduced-motion:reduce){.cur-row,.cur-more summary::after,.mail-hero{transition:none}}
</style>`;

// ───────────────────── 영문판(en/ai) 카본(gemini-4-carbon-high) 확정 문구표, 글자 그대로 ─────────────────────
// 아래 EN 은 지시서의 확정 영문 문구표 JSON 을 한 글자도 바꾸지 않고 옮긴 것이다. 문구를 고칠 때는 표부터 다시 받는다.
const EN = {
  "title": "AI Lectures | SYNK",
  "description": "Tailored on-site AI lectures for companies, public institutions, schools, and small businesses. Skip theory and finish ready-to-use work deliverables in class.",
  "hero": {
    "eyebrow": "On-site practical AI lectures",
    "h1Line1": "Instructors who run a company with AI",
    "h1Line2": "teach practical skills you can use today",
    "lead": "Instead of feature walkthroughs, participants finish ready-to-use work deliverables through hands-on practice. We run on-site sessions for companies, public institutions, schools, and small businesses starting February 2027.",
    "ctaAsk": "Inquire about lectures",
    "ctaTry": "Finish one task with AI in 3 min (Korean)",
    "ctaPdf": "Instructor profile PDF (Korean)",
    "footnote": "Single lecture, 4-hour workshop, 7-hour full day, custom 4-week institutional program",
    "imgAlt": "An instructor presenting on a dark auditorium stage to an audience with open laptops. A 3D illustration."
  },
  "edgeArmsLabel": "Key strengths",
  "edgeArms": [
    {
      "head": "KRW 50M, 3,000 hours",
      "body": "After real trial and error, we kept only the methods that work on the job"
    },
    {
      "head": "Even if you're new to computers",
      "body": "Apply every step right in the room without getting stuck on your own"
    },
    {
      "head": "Up to 2 weeks after class",
      "body": "We directly answer email questions that come up as you apply it at work"
    }
  ],
  "formatsHead": {
    "tag": "Lecture formats",
    "h2Line1": "Four lecture formats tailored",
    "h2Line2": "to your schedule and goals",
    "lead": "From single lectures to full-day intensives and 4-week courses, we structure each program around your on-site conditions.",
    "targetLabel": "Audience",
    "cta": "Inquire",
    "ariaAskSuffix": " inquiry"
  },
  "formats": [
    {
      "no": "01",
      "name": "Single Special Lecture",
      "time": "90 min to 2 hr",
      "desc": "Learn practical AI methods for immediate use through live work demos and core hands-on exercises. Sessions led directly by the author of SYNK's practical AI book are also available.",
      "who": "Companies, public institutions, universities, faculty and staff"
    },
    {
      "no": "02",
      "name": "Hands-On Intensive Workshop",
      "time": "4 hours",
      "desc": "Choose one priority task from document drafting, automation, web tools, ad video, or marketing, and complete it on-site.",
      "who": "Working teams, planners, marketers, founders, small business owners"
    },
    {
      "no": "03",
      "name": "One-Day Master Course",
      "time": "1 day (7 hours)",
      "desc": "Cover practical document design in the morning, then complete task automation and web tool building in the afternoon, all in one day.",
      "who": "Office staff, civil servants, team leads, non-developers, founders"
    },
    {
      "no": "04",
      "name": "Custom Institutional & 4-Week Course",
      "time": "2 sessions to 4 weeks",
      "desc": "From regular school classes and public-sector training to 4-week corporate cohorts, we design the curriculum around your goals and skill level.",
      "who": "Middle and high school students, parents, faculty and staff, civil servants, corporate teams"
    }
  ],
  "curriculumHead": {
    "tag": "Curriculum",
    "h2Line1": "Seven core courses tailored",
    "h2Line2": "to your audience and role",
    "lead": "Hands-on exercises are adjusted to match participants' skill levels and actual day-to-day work.",
    "tablistLabel": "Audience",
    "audiences": [
      [
        "All",
        ""
      ],
      [
        "Companies",
        "company"
      ],
      [
        "Public sector",
        "public"
      ],
      [
        "Schools",
        "school"
      ],
      [
        "Small business",
        "shop"
      ]
    ],
    "ui": {
      "specWho": "Audience",
      "specTime": "Duration",
      "specCap": "Recommended size",
      "outTitle": "Hands-on deliverables",
      "moreSummary": "Detailed agenda and preparation",
      "prepLabel": "Preparation",
      "courseCta": "Inquire about this course",
      "minUnit": "min"
    }
  },
  "teachers": {
    "tag": "Instructors",
    "h2Line1": "We build and run our own services",
    "h2Line2": "and teach only proven methods",
    "lead": "From web services and an AI video studio to Korean-language education channels, we run daily operations across the company directly with AI.",
    "yuho": {
      "role": "AI automation, solo business & practical vibe coding",
      "name": "Yuho Yang",
      "alt": "Yuho Yang. A 3D illustration.",
      "topicsLabel": "Topics",
      "topics": "AI work automation, solo business operations, building tools with vibe coding, AI ad video, school career lectures",
      "opsLabel": "Operations",
      "ops": "CEO of SYNK, directly running 60+ automated daily tasks, in-house web services, and an AI ad studio",
      "talksLabel": "Past lectures",
      "talks": "Incheon Foreign Language High School, Bundang Daejin High School, Suseong High School, Korea Childcare Center, and others",
      "channelsLabel": "Channels",
      "igLabel": "Instagram (@synk.mn)",
      "fbLabel": "Facebook (SYNK)",
      "profileLink": "View full company profile"
    },
    "jaeheon": {
      "role": "Practical AI instructor",
      "name": "Jaeheon Kim",
      "alt": "Jaeheon Kim. A 3D illustration.",
      "introLabel": "About",
      "intro": "Runs real day-to-day operations through AI automation and shares practical on-the-job implementation on his channel",
      "channelsLabel": "Channels",
      "fbLabel": "Facebook (Korea with Zeo)"
    }
  },
  "awards": {
    "title": "Recent awards and official selections by SYNK instructors",
    "yearLabel": "As of 2026",
    "items": [
      {
        "month": "Dec",
        "title": "Seoul Yongsan AI Smart City Award Winner",
        "desc": "Excellence Award, Yongsan International Business District Idea Contest, \"The First 100 Days Together\"",
        "org": "Seoul Metropolitan Government"
      },
      {
        "month": "Nov",
        "title": "Seoullo Media Canvas Official Exhibition",
        "desc": "Short Animation Open Call Winner, \"What the Bridge Remembers,\" public media screening",
        "org": "Seoul Metropolitan Government"
      },
      {
        "month": "Nov",
        "title": "Uiwang Startup Idea Competition Finalist",
        "desc": "Advanced to the Youth e-Room final round",
        "org": "Uiwang City"
      },
      {
        "month": "Oct",
        "title": "MSS Startup for All Official Selection",
        "desc": "Round 1, AI Korean-language education track",
        "org": "Ministry of SMEs and Startups"
      },
      {
        "month": "Sep",
        "title": "Social Venture Prep School, Cohort 14 Selection",
        "desc": "Startup incubation program",
        "org": "U1 Univ. Chungnam Anchor Center"
      }
    ]
  },
  "ask": {
    "tag": "Lecture inquiry",
    "h2Line1": "Send us an inquiry email",
    "h2Line2": "and we will share dates and a quote",
    "lead": "We tailor every program to your audience and on-site schedule across companies, public institutions, schools, and small businesses.",
    "scopeAria": "Lecture scope",
    "scope": [
      {
        "k": "Who can inquire",
        "v": "Companies, public institutions, schools, small businesses"
      },
      {
        "k": "Available durations",
        "v": "90 min to 2 hr lecture, 4 hr workshop, 7 hr full day, 2 sessions to 4 weeks custom"
      },
      {
        "k": "Schedule & quote",
        "v": "Available from February 2027, custom quote"
      }
    ],
    "clearBtn": "Clear selection",
    "guide": "Share your audience, preferred duration, estimated group size, and target dates for a quick reply.",
    "privacyLead": "Please exclude any personal information of students or employees.",
    "privacyLink": "Privacy notice for inquiries",
    "btnSend": "Write an email",
    "btnCopy": "Copy email address",
    "copiedText": "Copied",
    "copyFailText": "Copy manually: hello@synk.im",
    "btnPdf": "Instructor profile PDF (Korean)",
    "mailSubjectBase": "AI Lecture Inquiry",
    "mailSubjectPrefix": "AI Lecture Inquiry: ",
    "mailBodyLines": [
      "Audience:",
      "Preferred duration:",
      "Estimated group size:",
      "Preferred date:"
    ],
    "mailKindFormat": "format",
    "mailKindCourse": "course",
    "selectedFormatPrefix": "Selected format: ",
    "selectedCoursePrefix": "Selected course: "
  },
  "courses": [
    {
      "id": "talk",
      "no": "01",
      "cat": "AI Lecture",
      "aud": [
        "company",
        "public"
      ],
      "title": "Practical AI at Work for Non-Developers",
      "worry": "When you've tried AI, but your actual work time hasn't dropped",
      "who": "All staff at companies and institutions",
      "time": "2 hours",
      "cap": "Up to 30 people",
      "out": [
        "One finished task of your own: email, meeting minutes, or document summary",
        "Prompt templates ready for immediate use at work"
      ],
      "steps": [
        [
          15,
          "Live demo of handling real office tasks with AI"
        ],
        [
          20,
          "Testing the same task across AI tools to compare their strengths"
        ],
        [
          45,
          "Reviewing security rules, then running and refining one task of your own"
        ],
        [
          20,
          "Fact-checking practice to catch wrong numbers and false information"
        ],
        [
          20,
          "Organizing tasks to apply immediately at work, followed by Q&A"
        ]
      ],
      "prep": "One free AI account and a laptop or smartphone. Groups of 31 or more focus primarily on instructor demonstrations."
    },
    {
      "id": "report",
      "no": "02",
      "cat": "Document Lab",
      "aud": [
        "company",
        "public"
      ],
      "title": "AI Documents and Reports",
      "worry": "When drafting reports and official correspondence takes too long every time",
      "who": "Office staff and public officials who write reports, official correspondence, and work emails every week",
      "time": "2-4 hours",
      "cap": "Up to 20 people",
      "out": [
        "A 1-page report draft formatted to your organization's template",
        "Ready-to-use prompt templates for each document type",
        "A document review checklist to catch numerical and factual errors"
      ],
      "steps": [
        [
          15,
          "Comparing report phrasing and structure before and after editing"
        ],
        [
          25,
          "Building a report outline and structure from notes and meeting minutes"
        ],
        [
          35,
          "Completing a draft matched to your organization's template and tone"
        ],
        [
          25,
          "Cross-checking numbers, dates, and proper nouns against source materials"
        ],
        [
          20,
          "Converting the finished report into a short summary and an email to share it"
        ]
      ],
      "prep": "One free AI account and a blank report template. Practice runs safely on instructor-prepared sample materials instead of internal data."
    },
    {
      "id": "automation",
      "no": "03",
      "cat": "Automation Workshop",
      "aud": [
        "company",
        "shop"
      ],
      "title": "Intro to AI Work Automation",
      "worry": "When you want to cut routine tasks that repeat the same way every week",
      "who": "Staff and team leads with heavy repetitive work, solo founders, and small business owners",
      "time": "4 hours",
      "cap": "Up to 12 people",
      "out": [
        "A dedicated prompt for a task you repeat every week",
        "A work automation blueprint designed to run on a schedule",
        "Error stop criteria and a review manual for the task owner"
      ],
      "steps": [
        [
          35,
          "Reviewing real automation cases and choosing one recurring task of your own"
        ],
        [
          45,
          "Running the task manually with AI first, then locking in the output format"
        ],
        [
          45,
          "Defining automation rules, stop conditions, and prohibited actions"
        ],
        [
          35,
          "Connecting a recurring run schedule or repeat reminders"
        ],
        [
          45,
          "Testing stop behavior with faulty data and writing the operating manual"
        ],
        [
          15,
          "Sharing finished automation flows and planning how to apply them at work"
        ]
      ],
      "prep": "One free AI account and a list of tasks you repeat every week. Recommended for participants with basic AI experience."
    },
    {
      "id": "maker",
      "no": "04",
      "cat": "Vibe Coding",
      "aud": [
        "company",
        "shop"
      ],
      "title": "Build Your Own Tools Without Coding",
      "worry": "When you need a custom work tool right away, without a developer",
      "who": "Office staff, planners, solo founders, and small business owners with no coding experience",
      "time": "4 hours",
      "cap": "Up to 12 people",
      "out": [
        "One practical web tool ready to open via a shareable link or HTML file",
        "A prompt guide for fixing errors and adding features",
        "A design prompt for building new tools on your own"
      ],
      "steps": [
        [
          20,
          "Comparing outputs from brief requests versus detailed feature descriptions"
        ],
        [
          35,
          "Defining your tool's core features and a checklist to verify it works"
        ],
        [
          25,
          "Building a first working version in the browser with nothing to install"
        ],
        [
          60,
          "Three rounds of fixing runtime errors and making the tool easier to use"
        ],
        [
          10,
          "Creating a shareable link and saving the HTML file"
        ],
        [
          50,
          "Testing each other's tools and fixing sticking points on the spot"
        ],
        [
          20,
          "Organizing your design prompt and ways to apply it to other tasks"
        ]
      ],
      "prep": "A laptop and one free AI account. You build a single-screen tool for immediate use, without login or payment integration."
    },
    {
      "id": "video",
      "no": "05",
      "cat": "Video Workshop",
      "aud": [
        "shop"
      ],
      "title": "AI Brand Video Ad Production",
      "worry": "When AI videos look too awkward to use in real promotions",
      "who": "Ages 18+: small business owners, solo marketers, aspiring founders, and beginners",
      "time": "4 hours",
      "cap": "6-8 participants",
      "out": [
        "One 15-second vertical brand video ad (4 shots)",
        "Pre-publish video quality checklist"
      ],
      "steps": [
        [
          null,
          "Plan 4 shots for a 15-second vertical ad highlighting your brand's appeal"
        ],
        [
          null,
          "Create 4 shots matched in color and mood using web image tools"
        ],
        [
          null,
          "Add natural motion to each scene using web video tools"
        ],
        [
          null,
          "Join the shots and place captions to complete your 15-second vertical ad"
        ],
        [
          null,
          "Review together, then remake the single most awkward shot to fix it"
        ]
      ],
      "prep": "Prepare free web image and video tool accounts plus materials for the product you want to promote. We follow copyright rules and disclosure standards for virtual AI presenters."
    },
    {
      "id": "promo",
      "no": "06",
      "cat": "Small Business Hands-On",
      "aud": [
        "shop",
        "public"
      ],
      "title": "Small Business AI Marketing Content",
      "worry": "When writing store promos and replying to customer reviews alone gets overwhelming",
      "who": "Small business owners, solo operators, local governments, and small business support agencies",
      "time": "2 hours",
      "cap": "Up to 20 participants",
      "out": [
        "Store and brand profile copy for search portals",
        "3 ready-to-post social media promo posts",
        "1 promotional image built from your product photo",
        "Situation-based review reply templates and prompt set"
      ],
      "steps": [
        [
          20,
          "Summarize your store's core strength in one sentence and review existing copy"
        ],
        [
          10,
          "Review AI disclosure standards and customer privacy protection rules"
        ],
        [
          25,
          "Draft your search portal store profile and polish it into a natural tone"
        ],
        [
          15,
          "Write 3 social media promo posts based on your completed profile"
        ],
        [
          20,
          "Edit product photos and check that results do not exaggerate the actual item"
        ],
        [
          12,
          "Create tailored reply templates for positive and critical reviews"
        ],
        [
          8,
          "Save your custom prompts and set next week's promo posting schedule"
        ]
      ],
      "prep": "Bring a smartphone, 5 product photos, and your signature menu and price list. Also offered as a training program for local governments and small business support agencies."
    },
    {
      "id": "literacy",
      "no": "07",
      "cat": "Schools & Institutions",
      "aud": [
        "school",
        "public"
      ],
      "title": "AI Literacy and Career Paths",
      "worry": "When you need student career guidance or safe AI use standards for your institution",
      "who": "Middle and high school students, parents, school faculty and staff, and all staff at public institutions",
      "time": "2 sessions / 2 hours",
      "cap": "One class or full auditorium",
      "out": [
        "School track: Individual career planning worksheet for the AI era",
        "Institution track: Workplace AI security rules and fact-checking standards"
      ],
      "steps": [
        [
          null,
          "Analyze real cases where AI gives plausible but incorrect answers"
        ],
        [
          null,
          "Apply 3-step fact-checking: identify sources, check originals, and cross-verify"
        ],
        [
          null,
          "Clarify rules for personal data protection, copyright, and AI output disclosure"
        ],
        [
          null,
          "Complete the student career planning worksheet or institutional security standards"
        ]
      ],
      "prep": "Runs via instructor demonstrations and worksheets, with no individual accounts required. Auditorium lectures for the entire student body or all staff are also available."
    },
    {
      "id": "pilot",
      "no": "Pilot",
      "cat": "School Pilot Class",
      "aud": [
        "school"
      ],
      "title": "Middle & High School AI Creative Workshop",
      "worry": "When you need a hands-on class where students plan and finish their own creative work",
      "who": "Middle and high school students (school-level pilot program)",
      "time": "4 class periods",
      "cap": "Classroom group",
      "out": [
        "3 progressive creative pieces built by making questions more specific"
      ],
      "steps": [
        [
          null,
          "Choose a topic and create a first piece with an initial question"
        ],
        [
          null,
          "Address weak points in the first result to create a second piece"
        ],
        [
          null,
          "Refine mood and composition for the final piece, then compare and present"
        ]
      ],
      "prep": "Run as a small-scale pilot class using school-managed accounts or free accounts that meet age requirements."
    }
  ]
};

const EN_PDF_NAME = 'SYNK_SHIFT_Yuho_Yang_AI_Instructor_Profile_KR.pdf';
const EN_TRY_URL = '/shift/ai-one-task/';
const EN_FOUNDER_URL = '/en/founder/';
const U = EN.curriculumHead.ui;
// 브라우저 스크립트에도 같은 이름(A)으로 심는 문의 문구 묶음
const A = Object.fromEntries(['mailSubjectBase', 'mailSubjectPrefix', 'mailBodyLines', 'selectedFormatPrefix', 'selectedCoursePrefix'].map(k => [k, EN.ask[k]]));

// 영문판 브라우저 공유 함수(이름은 브라우저에서 mailHref, stageHTML 로 붙는다)
function mailHrefEn(sel) {
  const base = A.mailBodyLines.join('\r\n') + '\r\n';
  const subject = sel ? A.mailSubjectPrefix + sel.label : A.mailSubjectBase;
  const body = sel ? (sel.kind === 'format' ? A.selectedFormatPrefix : A.selectedCoursePrefix) + sel.label + '\r\n\r\n' + base : base;
  return 'mailto:hello@synk.im?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}
function stageHTMLEn(c) {
  const hasMin = c.steps.some(s => s[0] != null);
  return '<p class="cur-meta"><span class="cur-no">' + esc(c.no) + '</span><span>' + esc(c.cat) + '</span></p>'
    + '<h3 id="curStageTitle">' + esc(c.title) + '</h3>'
    + '<p class="cur-worry">' + esc(c.worry) + '</p>'
    + '<dl class="cur-spec">'
    + '<div><dt>' + esc(U.specWho) + '</dt><dd>' + esc(c.who) + '</dd></div>'
    + '<div><dt>' + esc(U.specTime) + '</dt><dd>' + esc(c.time) + '</dd></div>'
    + '<div><dt>' + esc(U.specCap) + '</dt><dd>' + esc(c.cap) + '</dd></div>'
    + '</dl>'
    + '<div class="cur-out"><h4>' + esc(U.outTitle) + '</h4><ul>' + c.out.map(o => '<li>' + esc(o) + '</li>').join('') + '</ul></div>'
    + '<details class="cur-more"><summary>' + esc(U.moreSummary) + '</summary>'
    + '<ol class="cur-steps' + (hasMin ? '' : ' no-min') + '">'
    + c.steps.map(s => '<li><span>' + esc(s[1]) + '</span>' + (s[0] != null ? '<span class="cur-min">' + s[0] + ' ' + esc(U.minUnit) + '</span>' : '') + '</li>').join('')
    + '</ol>'
    + '<p class="cur-prep"><b>' + esc(U.prepLabel) + '</b><span>' + esc(c.prep) + '</span></p>'
    + '</details>'
    + '<a class="text-link cur-go" href="' + esc(askHref('course', c.title)) + '" data-ask-kind="course" data-ask-label="' + esc(c.title) + '">' + esc(U.courseCta) + ' <span class="arr" aria-hidden="true">→</span></a>';
}

const EN_ARMS = `<ul class="arms" aria-label="${esc(EN.edgeArmsLabel)}">
${EN.edgeArms.map(a => `      <li><b>${esc(a.head)}</b><span>${esc(a.body)}</span></li>`).join('\n')}
    </ul>`;

const EN_HERO = `<header class="hero dark" data-tone="dark">
    <img class="hero-bg" src="/assets/v11/hall-front.webp" style="object-position:66% 28%" alt="${esc(EN.hero.imgAlt)}">
    <div class="hero-say">
      <span class="hero-n">${esc(EN.hero.eyebrow)}</span>
      <h1>${esc(EN.hero.h1Line1)}<br>${esc(EN.hero.h1Line2)}</h1>
      <p class="hero-lead">${esc(EN.hero.lead)}</p>
      <div class="hero-go"><a class="pill light" href="#ask">${esc(EN.hero.ctaAsk)} ${ARR}</a><a class="text-link" href="${EN_TRY_URL}">${esc(EN.hero.ctaTry)} ${ARR}</a><a class="text-link" href="${PDF_URL}" download="${EN_PDF_NAME}">${esc(EN.hero.ctaPdf)} <span class="arr" aria-hidden="true">↓</span></a><span>${esc(EN.hero.footnote)}</span></div>
    </div>
  </header>`;

const EN_SEC_FORMATS = `<section class="sec warm" id="formats" aria-labelledby="formats-title">
    <div class="sec-head">
      <p class="tag">${esc(EN.formatsHead.tag)}</p>
      <h2 id="formats-title">${esc(EN.formatsHead.h2Line1)}<br>${esc(EN.formatsHead.h2Line2)}</h2>
      <p>${esc(EN.formatsHead.lead)}</p>
    </div>
    <ol class="lines fmt">
${EN.formats.map(f => `      <li><span class="no">${esc(f.no)}</span><h3>${esc(f.name)}<small>${esc(f.time)}</small></h3><div class="fmt-say"><p>${esc(f.desc)}</p><dl class="fmt-who"><dt>${esc(EN.formatsHead.targetLabel)}</dt><dd>${esc(f.who)}</dd></dl><a class="text-link fmt-go" href="${esc(askHref('format', f.name))}" data-ask-kind="format" data-ask-label="${esc(f.name)}" aria-label="${esc(EN.formatsHead.cta + ': ' + f.name)}">${esc(EN.formatsHead.cta)} ${ARR}</a></div></li>`).join('\n')}
    </ol>
  </section>`;

const EN_SEC_CURRICULUM = `<section class="sec" id="curriculum" aria-labelledby="curriculum-title">
    <div class="sec-head">
      <p class="tag">${esc(EN.curriculumHead.tag)}</p>
      <h2 id="curriculum-title">${esc(EN.curriculumHead.h2Line1)}<br>${esc(EN.curriculumHead.h2Line2)}</h2>
      <p>${esc(EN.curriculumHead.lead)}</p>
    </div>
    <div class="tour-tabs cur-tabs" role="tablist" aria-label="${esc(EN.curriculumHead.tablistLabel)}"><span class="jelly" aria-hidden="true"></span>${EN.curriculumHead.audiences.map(([label, aud], i) => `<button type="button" role="tab" id="cur-t-${aud || 'all'}" data-aud="${aud}" aria-controls="curPanel" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${esc(label)}</button>`).join('')}</div>
    <div class="cur" id="curPanel" role="tabpanel" aria-labelledby="cur-t-all">
      <ol class="cur-list" id="curList">
${EN.courses.map((c, i) => `        <li><button type="button" class="cur-row" data-id="${c.id}" aria-pressed="${i === 0}" aria-controls="curStage"><span class="no">${esc(c.no)}</span><b>${esc(c.title)}</b><small>${esc(c.time)}</small></button></li>`).join('\n')}
      </ol>
      <div class="cur-stage" id="curStage" aria-live="polite">${stageHTMLEn(EN.courses[0])}</div>
    </div>
  </section>`;

const ENY = EN.teachers.yuho, ENJ = EN.teachers.jaeheon;
const EN_SEC_TEACHERS = `<section class="sec" id="teachers" aria-labelledby="teachers-title">
    <div class="sec-head">
      <p class="tag">${esc(EN.teachers.tag)}</p>
      <h2 id="teachers-title">${esc(EN.teachers.h2Line1)}<br>${esc(EN.teachers.h2Line2)}</h2>
      <p>${esc(EN.teachers.lead)}</p>
    </div>
    <div class="teachers">
    <div class="teacher">
      <div class="teacher-pic"><img src="/assets/v11/d/t-yuho.webp" alt="${esc(ENY.alt)}" loading="lazy"></div>
      <div class="teacher-say">
        <h3><small>${esc(ENY.role)}</small>${esc(ENY.name)}</h3>
        <dl class="cv">
          <dt>${esc(ENY.topicsLabel)}</dt><dd>${esc(ENY.topics)}</dd>
          <dt>${esc(ENY.opsLabel)}</dt><dd>${esc(ENY.ops)}</dd>
          <dt>${esc(ENY.talksLabel)}</dt><dd data-qa="talk-history">${esc(ENY.talks)}</dd>
          <dt>${esc(ENY.channelsLabel)}</dt><dd><a href="https://www.instagram.com/synk.mn/" target="_blank" rel="noopener">${esc(ENY.igLabel)}</a><br><a href="https://www.facebook.com/synkworld" target="_blank" rel="noopener">${esc(ENY.fbLabel)}</a></dd>
        </dl>
        <a class="text-link" href="${EN_FOUNDER_URL}">${esc(ENY.profileLink)} ${ARR}</a>
      </div>
    </div>
    <div class="teacher">
      <div class="teacher-pic"><img src="/assets/v11/d/t-jaeheon.webp" alt="${esc(ENJ.alt)}" loading="lazy"></div>
      <div class="teacher-say">
        <h3><small>${esc(ENJ.role)}</small>${esc(ENJ.name)}</h3>
        <dl class="cv">
          <dt>${esc(ENJ.introLabel)}</dt><dd>${esc(ENJ.intro)}</dd>
          <dt>${esc(ENJ.channelsLabel)}</dt><dd><a href="https://www.facebook.com/profile.php?id=61596436391833" target="_blank" rel="noopener">${esc(ENJ.fbLabel)}</a></dd>
        </dl>
      </div>
    </div>
    </div>
    <div class="awards" aria-labelledby="awards-title">
      <div class="awards-head"><h3 id="awards-title">${esc(EN.awards.title)}</h3><span>${esc(EN.awards.yearLabel)}</span></div>
      <ol class="awards-list">
${EN.awards.items.map(a => `        <li><span class="aw-m">${esc(a.month)}</span><span class="aw-say"><b>${esc(a.title)}</b><span>${esc(a.desc)}</span></span><span class="aw-org">${esc(a.org)}</span></li>`).join('\n')}
      </ol>
    </div>
  </section>`;

const EN_SEC_ASK = `<section class="sec warm" id="ask" tabindex="-1" aria-labelledby="ask-title">
    <div class="sec-head">
      <p class="tag">${esc(EN.ask.tag)}</p>
      <h2 id="ask-title">${esc(EN.ask.h2Line1)}<br>${esc(EN.ask.h2Line2)}</h2>
      <p>${esc(EN.ask.lead)}</p>
    </div>
    <ul class="arms ask-arms" aria-label="${esc(EN.ask.scopeAria)}">
${EN.ask.scope.map(s => `      <li><b>${esc(s.k)}</b><span>${esc(s.v)}</span></li>`).join('\n')}
    </ul>
    <p class="mail-ctx" id="mailCtx" hidden><span id="mailCtxText"></span><button type="button" id="mailCtxClear">${esc(EN.ask.clearBtn)}</button></p>
    <a class="mail-hero" id="mailHero" data-qa="inq-mail" href="${esc(mailHrefEn(null))}">hello@synk.im <span aria-hidden="true">↗</span></a>
    <p class="mail-guide">${esc(EN.ask.guide)}</p>
    <p class="mail-privacy">${esc(EN.ask.privacyLead)} <a href="https://synk.im/privacy/#website-questions">${esc(EN.ask.privacyLink)}</a></p>
    <div class="ask-act"><a class="pill" id="mailBtn" href="${esc(mailHrefEn(null))}">${esc(EN.ask.btnSend)}</a><button type="button" class="pill line" id="copyBtn" aria-live="polite">${esc(EN.ask.btnCopy)}</button><a class="text-link" id="pdfBtn" href="${PDF_URL}" download="${EN_PDF_NAME}">${esc(EN.ask.btnPdf)}</a></div>
  </section>`;

const EN_SCRIPT_BODY = scriptBody({
  courses: EN.courses, formats: EN.formats.map(f => f.name),
  pre: `const U=${JSON.stringify(U)};\nconst A=${JSON.stringify(A)};\n`,
  mailHref: `const mailHref=${mailHrefEn.toString()};`, stageHTML: `const stageHTML=${stageHTMLEn.toString()};`,
  kindFormat: "'format'", kindCourse: "'course'",
  ctxText: "(sel.kind==='format'?A.selectedFormatPrefix:A.selectedCoursePrefix)+sel.label",
  copied: JSON.stringify(EN.ask.copiedText), copyFail: JSON.stringify(EN.ask.copyFailText),
});
const EN_GRAFT_SCRIPT = `<script id="shift-ai-graft-script">${EN_SCRIPT_BODY}</script>`;

// ───────────────────────── 접붙이기(한·영 공통) ─────────────────────────
const stripCode = h => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, m => m.replace(/>[\s\S]*</, '><'));
const BRANDS = /\b(ChatGPT|GPT-?\d*|OpenAI|Claude|Anthropic|Gemini|Bard|Midjourney|Copilot|Perplexity|Sora|Runway|Kling|Veo|Suno|Grok|Codex|Cursor|Gamma|Lovable|Replit|Pika|Luma|Higgsfield|Firefly|DALL-?E|Genspark|Notion AI|Wrtn)\b|챗GPT|챗지피티|클로드|제미나이|미드저니|코파일럿|퍼플렉시티|런웨이|그록|뤼튼/;

/** 한 언어판을 읽어 접붙인다. 문제가 있으면 [언어] 를 붙여 중단한다. 돌려줌: { html, BOM, EOL, already, input } */
function graft(P) {
  const stop = msg => die(`[${P.lang}] ${msg}`);
  const srcHtmlPath = path.join(SRC, ...P.rel);
  if (!fs.existsSync(srcHtmlPath)) stop(`입력 파일이 없습니다: ${srcHtmlPath}`);
  let raw = fs.readFileSync(srcHtmlPath, 'utf8');
  const BOM = raw.charCodeAt(0) === 0xfeff ? '﻿' : '';
  if (BOM) raw = raw.slice(1);
  const EOL = /\r\n/.test(raw) ? '\r\n' : '\n';
  let html = raw.replace(/\r\n/g, '\n');
  const already = html.includes('id="shift-ai-graft-style"');
  const take = (re, where, label) => {
    const m = re.exec(where);
    if (!m) stop(`원본에서 「${label}」 구역을 찾지 못했습니다.`);
    return m;
  };
  // 원본 바이트를 그대로 지켜야 하는 바깥 구역(있으면)
  const keepOuter = [/<nav class="nav"[\s\S]*?<\/nav>/, /<footer class="foot">[\s\S]*?<\/footer>/].map(re => (re.exec(html) || [])[0]).filter(Boolean);

  // ── head
  html = html.replace(/<style id="shift-ai-graft-style">[\s\S]*?<\/style>\n?/g, '');
  const cssLink = P.cssAnchors.map(re => re.exec(html)).find(Boolean);
  if (!cssLink) stop('스타일 기준 링크(en-fix.css 또는 detail.css)를 찾지 못했습니다.');
  html = html.slice(0, cssLink.index + cssLink[0].length) + '\n' + STYLE + html.slice(cssLink.index + cssLink[0].length);
  take(/<title>[^<]*<\/title>/, html, 'title');
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(P.title)}</title>`);
  take(/<meta name="description" content="[^"]*">/, html, 'meta description');
  html = html.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(P.desc)}">`);
  // 공유 미리보기도 같은 문구로 맞춘다(옛 문구에 줄표, 가운뎃점이 있음)
  if (P.strictOg) { take(/<meta property="og:title" content="[^"]*">/, html, 'og:title'); take(/<meta property="og:description" content="[^"]*">/, html, 'og:description'); }
  html = html.replace(/(<meta property="og:title" content=")[^"]*(">)/, `$1${esc(P.title)}$2`);
  html = html.replace(/(<meta property="og:description" content=")[^"]*(">)/, `$1${esc(P.desc)}$2`);

  // ── article
  const artOpen = take(/<article id="ai"[^>]*>/, html, 'article#ai');
  const artStart = artOpen.index + artOpen[0].length;
  const artEnd = html.indexOf('</article>', artStart);
  if (artEnd < 0) stop('</article> 를 찾지 못했습니다.');
  const art = html.slice(artStart, artEnd);

  take(/<header class="hero dark"[\s\S]*?<\/header>/, art, '첫 화면(.hero.dark)');
  let edge = take(/<section class="edge"[\s\S]*?<\/section>/, art, '증거(.edge)')[0];
  const clockLi = /<li class="e first">[\s\S]*?id="live-now"[\s\S]*?<\/li>/.exec(edge);
  if (!clockLi) stop('.edge 안의 라이브 시계(li.e.first)를 찾지 못했습니다.');
  if (P.strictArms && !P.armsRe.test(edge)) stop('.edge 안의 <ul class="arms"> 를 찾지 못했습니다.');
  edge = edge.replace(P.armsRe, P.arms);
  if (!edge.includes(clockLi[0])) stop('.edge 라이브 시계 구조가 바뀌었습니다.');
  const solioM = take(/<section class="sec app-sec" id="solio"[\s\S]*?<\/section>/, art, '솔리오(#solio)');
  const afterSolio = art.slice(solioM.index + solioM[0].length);
  const solioScriptM = /^\s*<script>\(\(\)=>\{const s=document\.getElementById\('solio'\)[\s\S]*?<\/script>/.exec(afterSolio);
  if (!solioScriptM) stop('#solio 바로 뒤의 젤리 탭 <script> 를 찾지 못했습니다.');
  const solio = solioM[0] + solioScriptM[0]; // 사이 공백까지 한 글자도 바꾸지 않는다
  const next = take(P.nextRe, art, '다음(a.next)')[0];

  const newArt = '\n  ' + [P.hero, edge, P.formats, P.curriculum, P.teachers, solio, P.ask + '\n' + P.script, next].join('\n\n  ') + '\n';
  html = html.slice(0, artStart) + newArt + html.slice(artEnd);

  // ── 하단 메인 스크립트: 시계 구분자(와 언어별 고정 문구)만
  const clockRe = /\$\{(prev|next)\[0\]\} · \$\{\1\[1\]\}/g;
  const clockDone = /\$\{(prev|next)\[0\]\}, \$\{\1\[1\]\}/g;
  const nClock = (html.match(clockRe) || []).length;
  if (nClock === 0 && (html.match(clockDone) || []).length !== 2) stop('라이브 시계 구분자를 찾지 못했습니다.');
  html = html.replace(clockRe, (_, k) => `\${${k}[0]}, \${${k}[1]}`);
  for (const [from, to] of P.scriptFixes || []) {
    if (!html.includes(from) && !html.includes(to)) stop(`하단 스크립트에서 「${from}」 를 찾지 못했습니다.`);
    html = html.split(from).join(to);
  }

  // ── 자체 검증
  const problems = [];
  {
    const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
    const body = stripCode(html), stack = [];
    const re = /<(\/?)([a-zA-Z][\w-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>/g;
    let m;
    while ((m = re.exec(body))) {
      const [, close, tagRaw, self] = m, tag = tagRaw.toLowerCase();
      if (VOID.has(tag) || self) continue;
      if (!close) { stack.push(tag); continue; }
      const top = stack.pop();
      if (top !== tag) { problems.push(`태그 짝 어긋남: </${tag}> 앞에 <${top}> (위치 ${m.index})`); break; }
    }
    if (stack.length && !problems.length) problems.push(`닫히지 않은 태그: ${stack.join(' > ')}`);
    const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map(x => x[1]);
    const dup = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
    if (dup.length) problems.push(`중복 id: ${dup.join(', ')}`);
  }
  for (const w of P.banned) if (html.includes(w)) problems.push(`금지어: ${w}`);
  const brand = BRANDS.exec(html); if (brand) problems.push(`AI 도구 브랜드명: ${brand[0]}`);
  const fresh = [P.title, P.desc, P.hero, P.freshEdge ?? edge, P.formats, P.curriculum, P.teachers, P.ask, P.script, STYLE].join('\n');
  if (/[·—]/.test(fresh)) problems.push('새로 넣은 문구에 가운뎃점(·) 또는 줄표(—)가 있습니다.');
  const head = html.slice(0, html.indexOf('</head>'));
  for (const re of [/<title>([^<]*)<\/title>/, /<meta name="description" content="([^"]*)">/, /<meta property="og:title" content="([^"]*)">/, /<meta property="og:description" content="([^"]*)">/]) {
    const m = re.exec(head); if (m && /[·—]/.test(m[1])) problems.push(`title/meta 에 가운뎃점(·) 또는 줄표(—): ${m[0].slice(0, 60)}`);
  }
  for (const id of ['formats', 'curriculum', 'teachers', 'solio', 'ask', 'mailCtx', 'mailHero', 'mailBtn', 'copyBtn', 'pdfBtn', 'curStage', 'curPanel', 'curList', 'live-now']) {
    if (!new RegExp(`\\sid="${id}"`).test(html)) problems.push(`필수 id 누락: ${id}`);
  }
  const order = ['class="hero dark"', 'class="edge"', 'id="formats"', 'id="curriculum"', 'id="teachers"', 'id="solio"', 'id="ask"', 'class="next"'].map(s => html.indexOf(s));
  if (order.some((v, i) => v < 0 || (i && v < order[i - 1]))) problems.push(`구역 순서 이상: ${order.join(',')}`);
  if (!html.includes(solio)) problems.push('#solio 구역이 원본과 다릅니다.');
  for (const k of keepOuter) if (!html.includes(k)) problems.push(`원본 구역이 바뀌었습니다: ${k.slice(0, 40)}`);
  if (!html.includes(PDF_URL)) problems.push(`PDF 경로 누락: ${PDF_URL}`);
  if (problems.length) stop('자체 검증 실패\n - ' + problems.join('\n - '));
  return { html, BOM, EOL, already, input: srcHtmlPath };
}

const PAGES = [{
  lang: 'ko', rel: ['ai', 'index.html'],
  title: TITLE, desc: DESC,
  cssAnchors: [/<link rel="stylesheet" href="\/assets\/v11\/detail\.css[^"]*">/],
  armsRe: /<ul class="arms" aria-label="핵심 세 가지">[\s\S]*?<\/ul>/,
  arms: `<ul class="arms" aria-label="핵심 세 가지">
      <li><b>5천만 원, 3,000시간</b><span>시행착오 끝에 현업에서 통하는 방법만 남겼습니다</span></li>
      <li><b>컴퓨터가 낯설어도</b><span>혼자 헤매는 시간 없이 현장에서 바로 적용합니다</span></li>
      <li><b>강의 후 2주까지</b><span>실무에 적용하며 생긴 질문에 메일로 직접 답변합니다</span></li>
    </ul>`,
  hero: HERO, formats: SEC_FORMATS, curriculum: SEC_CURRICULUM, teachers: SEC_TEACHERS, ask: SEC_ASK, script: GRAFT_SCRIPT,
  nextRe: /<a class="next" href="\/studio\/">[\s\S]*?<\/a>/,
  banned: ['가게', '수업 후 남는 것', '실제 가동 중인 자동화', '요청문 한 장', '한 벌', '2027년 1월'],
  courses: COURSES.length,
}];
if (fs.existsSync(path.join(SRC, 'en', 'ai', 'index.html'))) PAGES.push({
  lang: 'en', rel: ['en', 'ai', 'index.html'],
  title: EN.title, desc: EN.description, strictOg: true, strictArms: true,
  cssAnchors: [/<link rel="stylesheet" href="\/assets\/v11\/en-fix\.css[^"]*">/, /<link rel="stylesheet" href="\/assets\/v11\/detail\.css[^"]*">/],
  armsRe: /<ul class="arms" aria-label="[^"]*">[\s\S]*?<\/ul>/,
  arms: EN_ARMS, freshEdge: EN_ARMS,
  hero: EN_HERO, formats: EN_SEC_FORMATS, curriculum: EN_SEC_CURRICULUM, teachers: EN_SEC_TEACHERS, ask: EN_SEC_ASK, script: EN_GRAFT_SCRIPT,
  nextRe: /<a class="next" href="\/en\/studio\/">[\s\S]*?<\/a>/,
  scriptFixes: [["'Company server · encrypted database backup'", "'Company server, encrypted database backup'"]],
  banned: ['docs.google.com/forms', 'Finding an instructor', '2027년 1월'],
  courses: EN.courses.length,
});

// 두 판을 모두 검증한 뒤에야 쓴다(하나라도 실패하면 아무것도 쓰지 않는다)
const built = PAGES.map(P => ({ P, ...graft(P) }));

// ───────────────────────── 쓰기와 자산 ─────────────────────────
const same = path.resolve(SRC) === path.resolve(OUT);
const outAssets = path.join(OUT, 'assets');
const srcAssets = path.join(SRC, 'assets');
fs.mkdirSync(path.join(OUT, 'ai'), { recursive: true });
const needTree = flags.has('--자산복사') || !fs.existsSync(path.join(outAssets, 'v11', 'detail.css'));
if (needTree && !same) {
  if (!fs.existsSync(srcAssets)) die(`출력 폴더에 detail.css 가 없는데 공개본 자산 폴더도 없습니다: ${srcAssets}`);
  fs.cpSync(srcAssets, outAssets, { recursive: true });
}
const COPY = [
  ['experiences/shift-lectures/img/hall-front.webp', 'assets/v11/hall-front.webp'],
  ['experiences/shift-lectures/files/shift-instructor-intro.pdf', 'ai/files/shift-instructor-intro.pdf'],
];
for (const [from, to] of COPY) {
  const a = path.join(ROOT, from);
  if (!fs.existsSync(a)) die(`필수 자산이 없습니다: ${a}`);
  const b = path.join(OUT, to);
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.copyFileSync(a, b);
}
const report = {};
for (const { P, html, BOM, EOL, already, input } of built) {
  const outPath = path.join(OUT, ...P.rel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, BOM + html.replace(/\n/g, EOL), 'utf8');
  report[P.lang] = {
    input,
    output: outPath,
    regraft: already,
    sections: ['hero', 'edge', 'formats', 'curriculum', 'teachers', 'solio', 'ask', 'next'],
    courses: P.courses,
    bytes: Buffer.byteLength(html),
  };
}

// 앞판 호출과 맞게 한국어 결과는 맨 위에도 그대로 두고, ko · en 에 언어별로 담는다(en 은 입력에 있을 때만).
console.log(JSON.stringify({
  ok: true,
  ...report.ko,
  assetsTreeCopied: needTree && !same,
  pdf: PDF_URL,
  ko: report.ko,
  en: report.en || null,
}, null, 2));
