#!/usr/bin/env node
// 기존 synk.im/ai/ 화이트 디자인(detail.css)은 그대로 두고, 최신 SHIFT 출강 내용만 입힌다.
// 사용: node 짓기.mjs <공개본폴더> <출력폴더> [--자산복사]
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

// ───────────────────────── 확정 문구 ─────────────────────────
const TITLE = 'AI 강의 | SYNK';
const DESC = '기업, 공공기관, 학교, 소상공인을 위한 AI 실무 출강. 이론 대신 현장 실습으로 바로 쓰는 실무 결과물까지 완성합니다.';
const PDF_URL = '/shift/lectures/files/shift-instructor-intro.pdf';
const PDF_NAME = 'SYNK_SHIFT_양유호_AI강사소개서.pdf';

const FORMATS = [
  ['01', '단일 특별강의', '90분~2시간', '실제 AI 업무 시연과 현장 실습을 진행합니다. SYNK 실전 AI 도서 저자 직강으로도 편성합니다.', '기업, 공공기관, 대학, 교직원'],
  ['02', '실무 집중 워크숍', '4시간', '문서, 자동화, 웹 도구, 광고 영상, 마케팅 중 필요한 실무 과제 1건을 끝까지 완성합니다.', '실무 팀, 기획자, 마케터, 창업자, 소상공인'],
  ['03', '하루 마스터 과정', '하루 7시간', '오전에 핵심 활용과 문서 설계를, 오후에 자동화나 웹 도구 제작까지 하루에 마칩니다.', '사무직, 공무원, 팀장, 비개발 직군, 창업자'],
  ['04', '기관 맞춤 및 4주 과정', '2차시~4주', '학교 정규 수업, 공공기관 연수, 팀 단위 4주 현업 적용반을 목적에 맞게 설계합니다.', '중고등학생, 학부모, 교직원, 공무원, 기업 실무 팀'],
];

const AUDIENCES = [['전체', ''], ['기업', 'company'], ['기관', 'public'], ['학교', 'school'], ['소상공인', 'shop']];

const COURSES = [
  { id: 'talk', no: '01', cat: 'AI 특강', aud: ['company', 'public'],
    title: '비개발자를 위한 실전 AI 업무 활용',
    worry: 'AI를 써 보긴 했지만 실제 업무 생산성으로 이어지지 않을 때',
    who: '기업과 기관의 전 직원', time: '2시간', cap: '30명 이내',
    out: ['메일, 회의록, 자료 요약 중 실제 업무 1건 완성', '바로 재사용할 수 있는 실무 프롬프트 템플릿'],
    steps: [[15, '실제 회사 업무에 AI를 적용하는 현장 화면 시연'], [20, '같은 업무를 주요 대화형 AI 도구로 비교 분석'], [45, '보안 기준 확인 후 실무 과제 1건 직접 실습 및 고도화'], [20, 'AI 오류와 환각을 걸러내는 사실 검증 실습'], [20, '현업 적용 과제 선정 및 질의응답']],
    prep: '무료 AI 계정 1개와 노트북 또는 스마트폰. 31명 이상 강당형은 강사 시연으로 진행합니다.' },
  { id: 'report', no: '02', cat: '문서 실습', aud: ['company', 'public'],
    title: 'AI 문서와 보고서',
    worry: '보고서와 공문 작성에 과도한 시간이 걸릴 때',
    who: '보고서와 공문, 메일을 매주 작성하는 사무직과 공무원', time: '2~4시간', cap: '20명 이내',
    out: ['조직 양식에 맞춘 1페이지 보고서 초안', '문서 재사용 프롬프트 템플릿', '수치와 사실 오류를 걸러내는 팩트체크 체크리스트'],
    steps: [[15, '수정 전후 보고서 품질 비교 분석'], [25, '메모와 회의록을 기반으로 문서 구조 설계'], [35, '조직 고유의 양식과 문체에 맞춰 초안 작성'], [25, '원자료와 수치, 날짜, 고유명사를 대조하는 사실 검증'], [20, '같은 보고서를 이메일과 핵심 요약본으로 변환']],
    prep: '무료 AI 계정 1개와 사내 빈 보고서 양식. 실제 대외비 대신 강사가 준비한 가상 자료로 실습합니다.' },
  { id: 'automation', no: '03', cat: '자동화 워크숍', aud: ['company', 'shop'],
    title: 'AI 업무 자동화 입문',
    worry: '매주 반복되는 정형 업무를 줄이고 싶을 때',
    who: '반복 업무가 많은 팀장과 실무자, 소기업 대표, 1인 기업', time: '4시간', cap: '12명 이내',
    out: ['반복 업무 실행용 저장 프롬프트', '정기 실행 자동화 워크플로우 설계', '오류 발생 시 중단 기준과 담당자 점검 가이드'],
    steps: [[35, '실제 자동화 사례 분석 및 내 반복 업무 1건 선정'], [45, 'AI로 수동 1회 완수 후 출력 형식 표준화'], [45, '중단 조건과 금지 항목을 포함한 자동화 규칙 작성'], [35, '정기 실행 스케줄 또는 반복 알림 연동'], [45, '오류 데이터를 입력해 중단 테스트 및 운영 가이드 작성'], [15, '완성 워크플로우 공유 및 후속 적용 계획 정리']],
    prep: '무료 AI 계정 1개와 매주 반복하는 업무 목록. AI 기본 사용 경험이 있는 실무자에게 권장합니다.' },
  { id: 'maker', no: '04', cat: '바이브코딩', aud: ['company', 'shop'],
    title: '코딩 없이 내 도구 만들기',
    worry: '개발자 없이 팀에서 바로 쓸 실무 도구가 필요할 때',
    who: '개발을 배운 적 없는 직장인, 기획자, 창업자', time: '4시간', cap: '12명 이내',
    out: ['공유 링크 또는 단일 HTML 파일로 배포하는 실무 웹 도구 1종', '오류 수정 및 기능 개선 프롬프트 가이드', '재제작 프롬프트 시트'],
    steps: [[20, '단순 지시와 구조화된 설계 지시의 결과물 비교'], [35, '제작할 도구의 기능 정의와 검증용 테스트 케이스 작성'], [25, '브라우저 환경에서 첫 프로토타입 생성'], [60, '실행 오류 수정과 사용성 개선 3회 반복'], [10, '공유 링크 발급 또는 HTML 파일 저장'], [50, '동료 교차 테스트 후 병목 구간 즉시 수정'], [20, '재사용 프롬프트 정리 및 확장 방향 안내']],
    prep: '노트북과 무료 AI 계정 1개. 로그인과 결제가 필요 없는 실무용 단일 화면 도구를 제작합니다.' },
  { id: 'video', no: '05', cat: '영상 워크숍', aud: ['shop'],
    title: 'AI 브랜드 광고 영상 제작',
    worry: 'AI로 만든 홍보 영상이 어색하고 완성도가 떨어질 때',
    who: '만 18세 이상 초보자, 소상공인, 1인 마케터, 창업 준비자', time: '4시간', cap: '6~8명',
    out: ['4컷 구성 15초 세로형 브랜드 광고 영상 1편', '영상 완성도 검수 체크리스트'],
    steps: [[null, '브랜드 또는 제품 15초 세로 광고 콘티 기획'], [null, '웹 이미지 도구로 일관된 톤의 4컷 키프레임 생성'], [null, '웹 영상 도구로 자연스러운 움직임 구현'], [null, '컷 편집과 자막 구성을 거쳐 15초 광고 완성'], [null, '상호 피드백 후 가장 약한 컷 재생성 및 보정']],
    prep: '무료 웹 이미지 및 영상 제작 계정과 홍보 대상 소재. AI 가상인물 표기 기준과 저작권 원칙을 준수합니다.' },
  { id: 'promo', no: '06', cat: '소상공인 실습', aud: ['shop'],
    title: '소상공인 AI 마케팅 콘텐츠 제작',
    worry: '매장 홍보와 리뷰 관리를 혼자 감당하기 어려울 때',
    who: '소상공인과 1인 사업자, 지자체와 소상공인 지원기관', time: '2시간', cap: '20명 이내',
    out: ['플레이스 및 브랜드 소개 카피', 'SNS 홍보 게시글 3종', '제품 사진 기반 홍보 이미지 1종', '리뷰 응대 가이드 및 프롬프트 세트'],
    steps: [[20, '브랜드 핵심 강점 1문장 정의 및 기존 소개글 진단'], [10, 'AI 표시 기준과 개인정보 보호 원칙 안내'], [25, '플레이스용 브랜드 소개 카피 작성 및 말투 보정'], [15, '동일 소재로 SNS 홍보 게시글 3종 생성'], [20, '제품 사진 리터칭 및 원본 대비 사실성 검수'], [12, '긍정 리뷰와 아쉬운 리뷰 응대 템플릿 제작'], [8, '프롬프트 세트 저장 및 다음 주 발행 계획 확정']],
    prep: '스마트폰과 제품 사진 5장, 대표 메뉴와 가격표. 지자체와 소상공인 지원기관 주최 교육으로도 편성합니다.' },
  { id: 'literacy', no: '07', cat: '학교 및 기관', aud: ['school', 'public'],
    title: 'AI 리터러시와 진로',
    worry: '조직의 AI 활용 기준이나 학생 진로 방향을 세워야 할 때',
    who: '중고등학생, 학부모, 교직원, 공공기관 전 직원', time: '2차시 / 2시간', cap: '학급 또는 강당 단위',
    out: ['학교 과정: 학생별 AI 시대 진로 설계 시트', '기관 과정: 조직 AI 보안 및 사실 검증 가이드라인'],
    steps: [[null, 'AI가 그럴듯하게 틀리는 실제 사례 분석'], [null, '출처 확인, 원문 대조, 교차 검증의 3단계 사실 확인'], [null, '개인정보 보호, 저작권, AI 생성물 표시 기준 정리'], [null, '학생 진로 시트 또는 기관 활용 가이드라인 완성']],
    prep: '수강생 별도 계정 없이 강사 시연과 활동지로 진행합니다. 강당형 다인원 강의도 가능합니다.' },
  { id: 'pilot', no: '시범', cat: '학교 시범 수업', aud: ['school'],
    title: '중고등 AI 창작 워크숍',
    worry: '학생들이 AI로 직접 기획하고 창작해 보는 수업이 필요할 때',
    who: '중고등학생 (학교 단위 시범 운영)', time: '4교시', cap: '학급 단위',
    out: ['프롬프트 단계별 고도화 창작 결과물 3종'],
    steps: [[null, '초기 프롬프트로 첫 창작 결과물 생성'], [null, '결과를 분석해 조건을 구체화한 2차 결과물 제작'], [null, '톤과 구도를 정교화한 최종 결과물 완성 및 비교 발표']],
    prep: '학교 관리 계정 또는 연령 기준을 충족한 무료 계정으로 소규모 시범 운영합니다.' },
];

const AWARDS = [
  ['12월', '서울시 용산 AI 스마트도시 수상작', '용산국제업무지구 아이디어 공모 우수상, 「첫 100일 동행」', '서울특별시'],
  ['11월', '서울로미디어캔버스 공식 전시작', '단편 애니메이션 공모 당선작 「다리가 기억하는 것」, 공공 미디어 상영 중', '서울특별시'],
  ['11월', '의왕시 창업아이디어 파이널리스트', '청년 e-Room 최종 본선', '의왕시'],
  ['10월', '중소벤처기업부 모두의 창업 선정', 'AI 한국어 교육 부문 1라운드', '중소벤처기업부'],
  ['9월', '소셜벤처 프렙스쿨 공식 선발', '14기 창업 육성 과정', '유원대 충남 앵커사업단'],
];

// ───────────── 브라우저와 공유하는 함수(toString 으로 그대로 심는다) ─────────────
function esc(s) {
  return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
}
function mailHref(sel) {
  const base = '대상:\n희망 시간:\n예상 인원:\n일정:\n';
  const subject = sel ? 'AI 출강 문의: ' + sel.label : 'AI 출강 문의';
  const body = sel ? '선택한 ' + sel.kind + ': ' + sel.label + '\n\n' + base : base;
  return 'mailto:hello@synk.im?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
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
    + '<details class="cur-more"><summary>세부 진행 순서 및 준비사항</summary>'
    + '<ol class="cur-steps' + (hasMin ? '' : ' no-min') + '">'
    + c.steps.map(s => '<li><span>' + esc(s[1]) + '</span>' + (s[0] != null ? '<span class="cur-min">' + s[0] + '분</span>' : '') + '</li>').join('')
    + '</ol>'
    + '<p class="cur-prep"><b>준비사항</b><span>' + esc(c.prep) + '</span></p>'
    + '</details>'
    + '<a class="text-link cur-go" href="#ask" data-ask-kind="과정" data-ask-label="' + esc(c.title) + '">이 과정으로 문의하기 <span class="arr" aria-hidden="true">→</span></a>';
}

// ───────────────────────── 새 구역 HTML ─────────────────────────
const ARR = '<span class="arr" aria-hidden="true">→</span>';

const HERO = `<header class="hero dark" data-tone="dark">
    <img class="hero-bg" src="/assets/v11/hall-front.webp" style="object-position:66% 28%" alt="어두운 강당 무대에서 관객을 바라보며 설명하는 강사와 노트북을 편 청중. 3D 일러스트.">
    <div class="hero-say">
      <span class="hero-n">AI 강의</span>
      <h1>AI로 회사를 운영하는 강사진이<br>직접 가르칩니다</h1>
      <p class="hero-lead">이론 대신 현장 실습으로 바로 쓰는 실무 결과물까지 완성합니다. 2027년 2월부터 기업, 공공기관, 학교, 소상공인 출강을 진행합니다.</p>
      <div class="hero-go"><a class="pill light" href="#ask">출강 문의하기 ${ARR}</a><a class="text-link" href="/shift/ai-one-task/">내 일 하나, 3분 만에 AI로 줄여 보기 ${ARR}</a><a class="text-link" href="${PDF_URL}" download="${PDF_NAME}">강사 소개서 PDF <span class="arr" aria-hidden="true">↓</span></a><span>단일 특강, 4시간 워크숍, 하루 7시간, 기관 맞춤 및 4주 과정</span></div>
    </div>
  </header>`;

const SEC_FORMATS = `<section class="sec warm" id="formats" aria-labelledby="formats-title">
    <div class="sec-head">
      <p class="tag">진행 형태</p>
      <h2 id="formats-title">일정과 목적에 맞춘<br>4가지 출강 방식</h2>
      <p>특강부터 하루 종일, 4주 맞춤 과정까지 일정에 맞춰 편성합니다.</p>
    </div>
    <ol class="lines fmt">
${FORMATS.map(([no, name, time, desc, who]) => `      <li><span class="no">${no}</span><h3>${esc(name)}<small>${esc(time)}</small></h3><div class="fmt-say"><p>${esc(desc)}</p><dl class="fmt-who"><dt>교육 대상</dt><dd>${esc(who)}</dd></dl><a class="text-link fmt-go" href="#ask" data-ask-kind="진행 형태" data-ask-label="${esc(name)}" aria-label="${esc(name)} 문의하기">문의하기 ${ARR}</a></div></li>`).join('\n')}
    </ol>
  </section>`;

const SEC_CURRICULUM = `<section class="sec" id="curriculum" aria-labelledby="curriculum-title">
    <div class="sec-head">
      <p class="tag">커리큘럼</p>
      <h2 id="curriculum-title">대상과 직무에 맞춘<br>7개 대표 과정</h2>
      <p>수강생 수준과 현업 업무에 맞춰 실습 과제를 조정합니다.</p>
    </div>
    <div class="tour-tabs cur-tabs" role="tablist" aria-label="교육 대상"><span class="jelly" aria-hidden="true"></span>${AUDIENCES.map(([label, aud], i) => `<button type="button" role="tab" id="cur-t-${aud || 'all'}" data-aud="${aud}" aria-controls="curList" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${label}</button>`).join('')}</div>
    <div class="cur">
      <ol class="cur-list" id="curList">
${COURSES.map((c, i) => `        <li><button type="button" class="cur-row" data-id="${c.id}" aria-pressed="${i === 0}" aria-controls="curStage"><span class="no">${esc(c.no)}</span><b>${esc(c.title)}</b><small>${esc(c.time)}</small></button></li>`).join('\n')}
      </ol>
      <div class="cur-stage" id="curStage" aria-live="polite">${stageHTML(COURSES[0])}</div>
    </div>
  </section>`;

const SEC_TEACHERS = `<section class="sec" id="teachers" aria-labelledby="teachers-title">
    <div class="sec-head">
      <p class="tag">강사 소개</p>
      <h2 id="teachers-title">직접 회사를 운영하며<br>검증한 방식만 가르칩니다</h2>
      <p>AI 에이전트로 웹 서비스, 영상 스튜디오, 한국어 자동화 SNS까지 회사 전체를 직접 운영합니다.</p>
    </div>
    <div class="teachers">
    <div class="teacher">
      <div class="teacher-pic"><img src="/assets/v11/d/t-yuho.webp" alt="양유호. 3D로 그린 인물이다." loading="lazy"></div>
      <div class="teacher-say">
        <h3><small>AI 자동화, 1인 창업가, 실무 바이브코딩 전문 강의</small>양유호</h3>
        <dl class="cv">
          <dt>강의 분야</dt><dd>AI 업무 자동화, 1인 창업가 실전 운영, 바이브코딩 도구 제작, AI 광고 영상, 학교 진로 특강</dd>
          <dt>법인 운영</dt><dd>SYNK 대표, 매일 60건 이상 자동화 업무와 웹 서비스, AI 광고 스튜디오 직접 운영</dd>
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
          <dt>소개</dt><dd>자신의 업무를 AI로 자동화해 운영하며, 그 실전 과정을 채널에 공개하고 있습니다.</dd>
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

const SEC_ASK = `<section class="sec warm" id="ask" aria-labelledby="ask-title">
    <div class="sec-head">
      <p class="tag">출강 문의</p>
      <h2 id="ask-title">메일 한 통으로<br>일정과 견적을 안내합니다</h2>
      <p>기업, 공공기관, 학교, 소상공인 어떤 강의 문의든 대상과 일정에 맞춰 편성합니다.</p>
    </div>
    <ul class="arms ask-arms" aria-label="출강 가능 범위">
      <li><b>문의 대상</b><span>기업, 공공기관, 학교, 소상공인</span></li>
      <li><b>가능한 강의 시간</b><span>2시간 특강, 4시간 워크숍, 하루 종일(7시간), 4주 맞춤</span></li>
      <li><b>출강 일정과 견적</b><span>2027년 2월부터 출강, 개별 견적</span></li>
    </ul>
    <p class="mail-ctx" id="mailCtx" hidden><span id="mailCtxText"></span><button type="button" id="mailCtxClear">선택 해제</button></p>
    <a class="mail-hero" id="mailHero" data-qa="inq-mail" href="${esc(mailHref(null))}">hello@synk.im <span aria-hidden="true">↗</span></a>
    <p class="mail-guide">대상, 희망 시간, 예상 인원과 일정을 적어 보내 주십시오.</p>
    <p class="mail-privacy">학생이나 직원의 개인정보는 문의 내용에서 제외해 주십시오. <a href="https://synk.im/privacy/#website-questions">문의할 때의 개인정보 처리</a></p>
    <div class="ask-act"><a class="pill" id="mailBtn" href="${esc(mailHref(null))}">메일 바로 쓰기</a><button type="button" class="pill line" id="copyBtn" aria-live="polite">메일 주소 복사</button><a class="text-link" id="pdfBtn" href="${PDF_URL}" download="${PDF_NAME}">강사 소개서 PDF</a></div>
  </section>`;

const SCRIPT_BODY = `(()=>{
const C=${JSON.stringify(COURSES)};
${esc.toString()}
${mailHref.toString()}
${stageHTML.toString()}
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const ctx=$('#mailCtx'),ctxTxt=$('#mailCtxText'),hero=$('#mailHero'),mbtn=$('#mailBtn');
const setCtx=sel=>{const h=mailHref(sel);if(hero)hero.href=h;if(mbtn)mbtn.href=h;if(!ctx)return;if(sel){ctxTxt.textContent='선택한 '+sel.kind+': '+sel.label;ctx.hidden=false;}else{ctxTxt.textContent='';ctx.hidden=true;}};
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('[data-ask-label]');if(a)setCtx({kind:a.dataset.askKind,label:a.dataset.askLabel});});
const clr=$('#mailCtxClear');if(clr)clr.addEventListener('click',()=>setCtx(null));
const copy=$('#copyBtn');if(copy){const idle=copy.textContent;let t=0;copy.addEventListener('click',async()=>{let ok=false;
try{await navigator.clipboard.writeText('hello@synk.im');ok=true;}catch(_){const ta=document.createElement('textarea');ta.value='hello@synk.im';ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';document.body.append(ta);ta.select();try{ok=document.execCommand('copy');}catch(__){}ta.remove();}
if(!ok)return;copy.textContent='복사했습니다';clearTimeout(t);t=setTimeout(()=>{copy.textContent=idle;},2200);});}
const sec=$('#curriculum');if(!sec)return;
const bar=$('.tour-tabs',sec),jelly=$('.jelly',bar),tabs=$$('[role=tab]',bar),rows=$$('.cur-row',sec),stage=$('#curStage',sec);
let at=null,sel=(rows.find(r=>r.getAttribute('aria-pressed')==='true')||rows[0]).dataset.id;
const place=(b,move)=>{const to={x:b.offsetLeft,w:b.offsetWidth};
if(move&&at&&!still&&jelly.animate&&(at.x!==to.x||at.w!==to.w)){const r=to.x>at.x,L=(a,c,k)=>a+(c-a)*k;
const l=r?L(at.x,to.x,.22):L(at.x,to.x,.78),rr=r?L(at.x+at.w,to.x+to.w,.78):L(at.x+at.w,to.x+to.w,.22);
jelly.animate([{transform:'translateX('+at.x+'px) scaleY(1)',width:at.w+'px'},{transform:'translateX('+l+'px) scaleY(.88)',width:(rr-l)+'px',offset:.45},
{transform:'translateX('+to.x+'px) scaleY(1.05)',width:to.w+'px',offset:.78},{transform:'translateX('+to.x+'px) scaleY(1)',width:to.w+'px'}],{duration:480,easing:'cubic-bezier(.3,.7,.25,1)'});}
jelly.style.transform='translateX('+to.x+'px)';jelly.style.width=to.w+'px';at=to;};
const show=id=>{const c=C.find(x=>x.id===id);if(!c)return;sel=id;rows.forEach(r=>r.setAttribute('aria-pressed',String(r.dataset.id===id)));stage.innerHTML=stageHTML(c);};
const pick=(b,focus)=>{const aud=b.dataset.aud;tabs.forEach(t=>{const on=t===b;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;});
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
.cur-row{display:grid;grid-template-columns:clamp(36px,3.6vw,52px) minmax(0,1fr) auto;align-items:baseline;gap:6px 16px;width:100%;padding:20px 16px 20px 18px;border:0;border-bottom:1px solid var(--hair);border-radius:0;background:transparent;color:var(--ink);font:inherit;text-align:left;cursor:pointer;box-shadow:inset 3px 0 0 transparent;transition:background-color .25s var(--ease),box-shadow .25s var(--ease)}
.cur-row:hover{background:var(--mist)}
.cur-row[aria-pressed="true"]{background:var(--mist);box-shadow:inset 3px 0 0 var(--acc)}
.cur-row:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}
.cur-row .no{font:var(--t-cap);font-weight:800;font-variant-numeric:tabular-nums}
.cur-row b{font:var(--t-h4);letter-spacing:-.02em}
.cur-row small{font:var(--t-cap);color:var(--cap);white-space:nowrap}
.cur-stage{display:grid;gap:var(--g3);align-content:start;min-width:0;background:var(--mist);border-radius:var(--r-lg);padding:var(--pad-s)}
.cur-meta{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;font:var(--t-cap);color:var(--cap)}
.cur-meta .cur-no{font-weight:800;color:var(--acc);font-variant-numeric:tabular-nums}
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

// ───────────────────────── 읽기 ─────────────────────────
const srcHtmlPath = path.join(SRC, 'ai', 'index.html');
if (!fs.existsSync(srcHtmlPath)) die(`입력 파일이 없습니다: ${srcHtmlPath}`);
let raw = fs.readFileSync(srcHtmlPath, 'utf8');
const BOM = raw.charCodeAt(0) === 0xfeff ? '﻿' : '';
if (BOM) raw = raw.slice(1);
const EOL = /\r\n/.test(raw) ? '\r\n' : '\n';
let html = raw.replace(/\r\n/g, '\n');
const already = html.includes('id="shift-ai-graft-style"');

const take = (re, where, label) => {
  const m = re.exec(where);
  if (!m) die(`원본에서 「${label}」 구역을 찾지 못했습니다.`);
  return m;
};

// ───────────────────────── head ─────────────────────────
html = html.replace(/<style id="shift-ai-graft-style">[\s\S]*?<\/style>\n?/g, '');
const cssLink = take(/<link rel="stylesheet" href="\/assets\/v11\/detail\.css[^"]*">/, html, 'detail.css 링크');
html = html.slice(0, cssLink.index + cssLink[0].length) + '\n' + STYLE + html.slice(cssLink.index + cssLink[0].length);
take(/<title>[^<]*<\/title>/, html, 'title');
html = html.replace(/<title>[^<]*<\/title>/, `<title>${TITLE}</title>`);
take(/<meta name="description" content="[^"]*">/, html, 'meta description');
html = html.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(DESC)}">`);
// 공유 미리보기도 같은 문구로 맞춘다(옛 문구에 줄표, 가운뎃점이 있음)
html = html.replace(/(<meta property="og:title" content=")[^"]*(">)/, `$1${TITLE}$2`);
html = html.replace(/(<meta property="og:description" content=")[^"]*(">)/, `$1${esc(DESC)}$2`);

// ───────────────────────── article ─────────────────────────
const artOpen = take(/<article id="ai"[^>]*>/, html, 'article#ai');
const artStart = artOpen.index + artOpen[0].length;
const artEnd = html.indexOf('</article>', artStart);
if (artEnd < 0) die('</article> 를 찾지 못했습니다.');
const art = html.slice(artStart, artEnd);

take(/<header class="hero dark"[\s\S]*?<\/header>/, art, '첫 화면(.hero.dark)');
let edge = take(/<section class="edge"[\s\S]*?<\/section>/, art, '증거(.edge)')[0];
if (!/<li class="e first">/.test(edge) || !/id="live-now"/.test(edge)) die('.edge 안의 라이브 시계(li.e.first)를 찾지 못했습니다.');
edge = edge.replace('5천만 원 · 3,000시간', '5천만 원, 3,000시간');
const solioM = take(/<section class="sec app-sec" id="solio"[\s\S]*?<\/section>/, art, '솔리오(#solio)');
const afterSolio = art.slice(solioM.index + solioM[0].length);
const solioScriptM = /^\s*<script>\(\(\)=>\{const s=document\.getElementById\('solio'\)[\s\S]*?<\/script>/.exec(afterSolio);
if (!solioScriptM) die('#solio 바로 뒤의 젤리 탭 <script> 를 찾지 못했습니다.');
const solio = solioM[0] + solioScriptM[0]; // 사이 공백까지 한 글자도 바꾸지 않는다
const next = take(/<a class="next" href="\/studio\/">[\s\S]*?<\/a>/, art, '다음(a.next)')[0];

const newArt = '\n  ' + [HERO, edge, SEC_FORMATS, SEC_CURRICULUM, SEC_TEACHERS, solio, SEC_ASK + '\n' + GRAFT_SCRIPT, next].join('\n\n  ') + '\n';
html = html.slice(0, artStart) + newArt + html.slice(artEnd);

// ───────────────────────── 하단 메인 스크립트: 시계 구분자만 ─────────────────────────
const clockRe = /\$\{(prev|next)\[0\]\} · \$\{\1\[1\]\}/g;
const clockDone = /\$\{(prev|next)\[0\]\}, \$\{\1\[1\]\}/g;
const nClock = (html.match(clockRe) || []).length;
if (nClock === 0 && (html.match(clockDone) || []).length !== 2) die('라이브 시계 구분자를 찾지 못했습니다.');
html = html.replace(clockRe, (_, k) => `\${${k}[0]}, \${${k}[1]}`);

// ───────────────────────── 자체 검증 ─────────────────────────
const problems = [];
const stripCode = h => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, m => m.replace(/>[\s\S]*</, '><'));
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
const BANNED = ['가게', '수업 후 남는 것', '실제 가동 중인 자동화', '요청문 한 장', '한 벌', '2027년 1월'];
const BRANDS = /\b(ChatGPT|GPT-?\d*|OpenAI|Claude|Anthropic|Gemini|Bard|Midjourney|Copilot|Perplexity|Sora|Runway|Kling|Veo|Suno|Grok|Codex|Cursor|Gamma|Lovable|Replit|Pika|Luma|Higgsfield|Firefly|DALL-?E|Genspark|Notion AI|Wrtn)\b|챗GPT|챗지피티|클로드|제미나이|미드저니|코파일럿|퍼플렉시티|런웨이|그록|뤼튼/;
for (const w of BANNED) if (html.includes(w)) problems.push(`금지어: ${w}`);
const brand = BRANDS.exec(html); if (brand) problems.push(`AI 도구 브랜드명: ${brand[0]}`);
const fresh = [TITLE, DESC, HERO, edge, SEC_FORMATS, SEC_CURRICULUM, SEC_TEACHERS, SEC_ASK, SCRIPT_BODY, STYLE].join('\n');
if (/[·—]/.test(fresh)) problems.push('새로 넣은 문구에 가운뎃점(·) 또는 줄표(—)가 있습니다.');
for (const id of ['formats', 'curriculum', 'teachers', 'solio', 'ask', 'mailCtx', 'mailHero', 'mailBtn', 'copyBtn', 'pdfBtn', 'curStage']) {
  if (!new RegExp(`\\sid="${id}"`).test(html)) problems.push(`필수 id 누락: ${id}`);
}
const order = ['class="hero dark"', 'class="edge"', 'id="formats"', 'id="curriculum"', 'id="teachers"', 'id="solio"', 'id="ask"', 'class="next"'].map(s => html.indexOf(s));
if (order.some((v, i) => v < 0 || (i && v < order[i - 1]))) problems.push(`구역 순서 이상: ${order.join(',')}`);
if (!html.includes(solioM[0] + solioScriptM[0])) problems.push('#solio 구역이 원본과 다릅니다.');
if (problems.length) die('자체 검증 실패\n - ' + problems.join('\n - '));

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
  ['experiences/shift-lectures/files/shift-instructor-intro.pdf', 'shift/lectures/files/shift-instructor-intro.pdf'],
];
for (const [from, to] of COPY) {
  const a = path.join(ROOT, from);
  if (!fs.existsSync(a)) die(`필수 자산이 없습니다: ${a}`);
  const b = path.join(OUT, to);
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.copyFileSync(a, b);
}
const outPath = path.join(OUT, 'ai', 'index.html');
fs.writeFileSync(outPath, BOM + html.replace(/\n/g, EOL), 'utf8');

console.log(JSON.stringify({
  ok: true,
  input: srcHtmlPath,
  output: outPath,
  regraft: already,
  assetsTreeCopied: needTree && !same,
  sections: ['hero', 'edge', 'formats', 'curriculum', 'teachers', 'solio', 'ask', 'next'],
  courses: COURSES.length,
  bytes: Buffer.byteLength(html),
}, null, 2));
