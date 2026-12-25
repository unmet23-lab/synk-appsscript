#!/usr/bin/env node
'use strict';
/**
 * 몽골 사람이 몽골어로 검색해 들어오는 유학 쪽 일곱을 짓는다(장 261214-MARKETING-path-mn-search-pages).
 * 목록 쪽 /study-abroad/mn/, 과정 쪽 /study-abroad/mn/<과정 id>/, 이번 주 바뀐 정보 /study-abroad/mn/this-week/.
 *
 *   node tools/build-path-mn-pages.js              experiences/synk-home-v2/public/study-abroad/mn/ 아래 쪽을 새로 쓴다(짓는 날 = 오늘, 한국 시간)
 *   node tools/build-path-mn-pages.js --check      지금 파일이 자료에서 새로 지은 것과 바이트까지 같은지만 본다(다르면 종료 코드 1).
 *                                                  짓는 날과 7일 전 기준 커밋은 지은 이번 주 쪽의 data- 속성에서 읽는다
 *   node tools/build-path-mn-pages.js --라이브     지금 파일을 synk.im에 실린 본문과 대 본다(읽기만). 종료 코드: 0 같음, 3 공개가 밀림,
 *                                                  4 라이브를 못 읽음, 5 라이브가 더 새 판(이 사본이 뒤처졌으니 올리지 않는다)
 *   node tools/build-path-mn-pages.js --검문파일   쪽의 고정 몽골어 글과 몽골어이름.json을 tools/path자료/몽골어쪽_검문.txt로 쓴다
 *                                                  (그 파일을 node tools/몽골어대조.js --파일 <그 파일> --구독으로 검문한다)
 *   --날짜 YYYY-MM-DD                              짓는 날을 바꾼다(시험용)
 *
 * 쪽의 글은 두 가지로만 짓는다. 자료(experiences/path-app/study-data.mjs)의 구조화된 값과, 검문을 거친 고정 몽골어 글
 * (60초 확인의 i18n.mjs 몽골어 글, 이 파일의 TEXT, tools/path자료/몽골어이름.json)이다. 자료의 자유 글(requiresNote, costsNote,
 * applyNote, majors, term, afterApply, 장학금 설명)은 한국어든 영어든 싣지 않고 「대학 안내에서 확인하세요」와 원문 링크만 둔다.
 * 첫 해 비용은 60초 확인의 costBreakdown(experiences/study-cost-check/core.mjs)에서 장학금 줄만 뺀 합계다.
 * 몽골어 이름이 없는 실제 과정은 쪽을 짓지 않고 「몽골어 이름 없음: <id>」를 알린다(종료 코드는 0).
 * 이번 주 쪽은 tools/lib/path주간변경.js가 git 기록으로 센 지난 7일의 변경이다. 7일 전 판을 못 읽으면 아무것도 쓰지 않고 멈춘다.
 * 머리(메뉴) · 바닥 · head 공용 태그는 public/en/study-abroad/index.html에서 떠 온다(그 쪽의 캐시 꼬리표가 바뀌면 --check가 걸린다).
 * 몽골어 키릴 글꼴은 tools/path자료/몽골어쪽_글꼴.py가 굽고, 단추의 행동 보내기는 assets/check-action.js가 맡는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { weekChanges, kstDay, addDays, isDay, FIELDS } = require('./lib/path주간변경.js');

const ROOT = path.resolve(__dirname, '..');
const DATA_REL = 'experiences/path-app';
const NAMES = path.join(ROOT, 'tools', 'path자료', '몽골어이름.json');
const CHECK_FILE = path.join(ROOT, 'tools', 'path자료', '몽골어쪽_검문.txt');
const PUBLIC = path.join(ROOT, 'experiences', 'synk-home-v2', 'public');
const SHELL = path.join(PUBLIC, 'en', 'study-abroad', 'index.html');
const CHECK_APP = path.join(ROOT, 'experiences', 'study-cost-check');
const LIST_ROUTE = '/study-abroad/mn/';
const OUT_DIR = path.join(PUBLIC, 'study-abroad', 'mn');
const ASSET_DIR = path.join(OUT_DIR, 'assets');
const WEEK_ID = 'this-week';
const RESERVED = new Set([WEEK_ID, 'assets']);
const CHECK_URL = '/study-abroad/check/#mn';
const SITE = 'https://synk.im';
const ACTION_JS = 'check-action.js';
const FONT = 'inter-tight-mn.woff2';
/** 일곱 쪽이 함께 쓰는 공유 그림. tools/path자료/몽골어쪽_공유그림.mjs가 굽는다(12-22, 그 전에는 영어 홈 그림이 떴다) */
const SHARE_IMAGE = 'share-mn.jpg';

/** i18n.mjs에 없는 고정 글. ko는 검문의 한국어 원문이고 쪽에는 mn만 싣는다 */
const TEXT = Object.freeze({
  notice: Object.freeze({ ko: "대학 공식 누리집이 아닙니다. 대학이 공개한 모집 요강을 바탕으로 정리한 요약입니다.", mn: "Энэ нь их сургуулийн албан ёсны вэбсайт биш. Их сургуулиас нийтэлсэн элсэлтийн удирдамжид үндэслэн эмхэтгэсэн хураангуй мэдээлэл юм." }),
  cta: Object.freeze({ ko: "입학 가능 여부와 비용 60초 확인", mn: "Элсэх боломж, зардлаа 60 секундэд шалгах" }),
  ctaNote: Object.freeze({ ko: "한국어 급수와 준비한 돈을 고르면 비자 재정 기준과 첫 해 비용을 바로 견줘 봅니다.", mn: "Солонгос хэлний түвшин, бэлдсэн мөнгөний хэмжээгээ оруулбал таны нөхцөлийг визийн санхүүгийн шаардлага, эхний жилийн зардалтай шууд харьцуулж харуулна." }),
  navCrumb: Object.freeze({ ko: "경로 안내", mn: "Хуудасны зам" }),
  navMain: Object.freeze({ ko: "주 메뉴", mn: "Үндсэн цэс" }),
  navMenu: Object.freeze({ ko: "메뉴", mn: "Цэс" }),
  navAbout: Object.freeze({ ko: "회사 소개", mn: "Бидний тухай" }),
  footAsk: Object.freeze({ ko: "궁금한 점은 메일로 보내 주세요", mn: "Асуух зүйлээ цахим шуудангаар илгээнэ үү" }),
  footPrivacy: Object.freeze({ ko: "개인정보 처리방침", mn: "Нууцлалын бодлого" }),
  footTerms: Object.freeze({ ko: "이용약관", mn: "Үйлчилгээний нөхцөл" }),
  crumbHome: Object.freeze({ ko: "한국 유학", mn: "Солонгост суралцах" }),
  crumbList: Object.freeze({ ko: "대학별 비용", mn: "Их сургууль бүрийн зардал" }),
  crumbWeek: Object.freeze({ ko: "이번 주 바뀐 정보", mn: "Энэ долоо хоногийн өөрчлөлт" }),
  checkedLine: Object.freeze({ ko: "{date}에 원문과 대조했습니다.", mn: "Эх сурвалжтай тулгаж шалгасан огноо: {date}" }),
  rateLine: Object.freeze({ ko: "환율: 1원 = {rate}투그릭 (몽골은행, {date} 기준)", mn: "Ханш: 1 вон = {rate} төгрөг (Монголбанк, {date})" }),
  rateStale: Object.freeze({ ko: "환율 날짜({date})가 {days}일을 넘어 투그릭 금액은 빼고 원으로만 보여 드립니다.", mn: "Ханшийн огнооноос ({date}) хойш {days} хоногоос илүү хугацаа өнгөрсөн тул төгрөгийн дүнг хасаж, зөвхөн воноор харуулж байна." }),
  seeGuide: Object.freeze({ ko: "자세한 조건은 대학 안내에서 확인하세요.", mn: "Дэлгэрэнгүй нөхцөлийг та тухайн их сургуулийн удирдамжаас шалгана уу." }),
  openGuide: Object.freeze({ ko: "대학 안내 원문 보기", mn: "Их сургуулийн эх удирдамжийг үзэх" }),
  topikLevel: Object.freeze({ ko: "TOPIK {n}급 이상", mn: "TOPIK {n} ба түүнээс дээш түвшин" }),
  visaD2: Object.freeze({ ko: "유학 비자 D-2", mn: "Суралцах виз D-2" }),
  visaD4: Object.freeze({ ko: "어학연수 비자 D-4", mn: "Хэлний бэлтгэлийн виз D-4" }),
  listTitleTag: Object.freeze({ ko: "한국 대학 학비와 지원 자격: 전북대, 원광대, 전주대 | SYNK PATH", mn: "Чонбук, Вонгван, Чонжү их сургууль: сургалтын төлбөр, элсэлт | SYNK PATH" }),
  listDescription: Object.freeze({ ko: "전북대, 원광대, 전주대의 학부와 한국어 과정 다섯 곳의 학비, 첫 해 비용(투그릭), 필요한 TOPIK 급수, 접수 날짜를 대학이 공개한 모집 요강과 대조해 몽골어로 정리했습니다.", mn: "Чонбук, Вонгван, Чонжү их сургуулийн таван хөтөлбөр (бакалавр, солонгос хэлний сургалт): сургалтын төлбөр, эхний жилийн зардал (төгрөг), TOPIK, бүртгэлийн хугацааг их сургуулийн элсэлтийн удирдамжтай тулгаж монголоор нэгтгэв." }),
  listH1a: Object.freeze({ ko: "한국 대학 과정 다섯 곳의", mn: "Солонгосын их сургуулийн таван хөтөлбөрийн" }),
  listH1b: Object.freeze({ ko: "비용과 지원 자격", mn: "зардал ба элсэлтийн шаардлага" }),
  listSub: Object.freeze({ ko: "학비, 첫 해 비용, 필요한 한국어 급수, 접수 날짜를 대학이 공개한 모집 요강과 대조했습니다.", mn: "Сургалтын төлбөр, эхний жилийн зардал, шаардлагатай солонгос хэлний түвшин, бүртгэлийн хугацааг их сургуулиас нийтэлсэн элсэлтийн удирдамжтай тулгаж шалгалаа." }),
  colProgram: Object.freeze({ ko: "과정", mn: "Хөтөлбөр" }),
  colCost: Object.freeze({ ko: "첫 해 비용", mn: "Эхний жилийн зардал" }),
  colTopik: Object.freeze({ ko: "한국어 급수", mn: "Солонгос хэлний түвшин" }),
  colChecked: Object.freeze({ ko: "확인한 날", mn: "Шалгасан огноо" }),
  weekLinkTitle: Object.freeze({ ko: "이번 주 바뀐 유학 정보", mn: "Энэ долоо хоногт өөрчлөгдсөн элсэлт, сургалтын мэдээлэл" }),
  weekLinkSub: Object.freeze({ ko: "지난 7일 동안 원문 대조로 바뀐 값만 모았습니다.", mn: "Сүүлийн 7 хоногт эх материалтай тулгахад өөрчлөгдсөн мэдээллийг л нэгтгэлээ." }),
  listAll: Object.freeze({ ko: "과정 다섯 곳", mn: "Таван хөтөлбөр" }),
  costNote: Object.freeze({ ko: "첫 해 비용은 학비, 공개된 기숙사비, 처음 한 번 드는 비용을 더한 값입니다. 장학금과 생활비는 넣지 않았습니다.", mn: "Эхний жилийн зардал нь сургалтын төлбөр, нийтэд зарласан дотуур байрны төлбөр болон эхэнд нэг удаа гарах зардлын нийлбэр юм. Тэтгэлэг болон амьжиргааны зардлыг нийт дүнд оруулаагүй." }),
  courseTitleTag: Object.freeze({ ko: "{name} 학비와 첫 해 비용, 지원 자격 | SYNK PATH", mn: "{name}: сургалтын төлбөр, эхний жилийн зардал, элсэлт | SYNK PATH" }),
  courseDescription: Object.freeze({ ko: "{name}({place})의 학비와 첫 해 비용, 필요한 TOPIK 급수, 접수 날짜를 대학이 공개한 모집 요강과 대조해 몽골어로 정리했습니다.", mn: "{name} ({place}): сургалтын төлбөр, эхний жилийн зардал, шаардлагатай TOPIK түвшин, бүртгэлийн хугацааг их сургуулийн элсэлтийн удирдамжтай тулгаж монголоор нэгтгэв." }),
  heroCost: Object.freeze({ ko: "첫 해 비용", mn: "Эхний жилийн зардал" }),
  heroCostSub: Object.freeze({ ko: "대학이 공개한 비용 합계", mn: "Их сургуулиас зарласан зардлын нийт дүн" }),
  tuitionVaries: Object.freeze({ ko: "등록금은 학과 계열에 따라 다릅니다.", mn: "Сургалтын төлбөр мэргэжлийн салбараас хамааран ялгаатай байна." }),
  heroTopik: Object.freeze({ ko: "필요한 한국어 급수", mn: "Шаардлагатай солонгос хэлний түвшин" }),
  factSemesters: Object.freeze({ ko: "한 해 학기 수", mn: "Нэг жилийн улирлын тоо" }),
  semesters: Object.freeze({ ko: "{n}학기", mn: "{n} улирал" }),
  secCost: Object.freeze({ ko: "비용", mn: "Зардал" }),
  living: Object.freeze({ ko: "생활비 (1년)", mn: "Амьжиргааны зардал (1 жил)" }),
  listTuitionNote: Object.freeze({ ko: "학부 등록금은 학과 계열에 따라 다릅니다. 과정마다 비용 아래에 기준 계열을 적었습니다.", mn: "Бакалаврын сургалтын төлбөр мэргэжлийн салбараас хамааран ялгаатай байна. Хөтөлбөр бүрийн зардлын дор жишиг болгосон салбарыг бичсэн." }),
  nullNote: Object.freeze({ ko: "대학이 금액을 공개하지 않은 항목은 짐작해 넣지 않았습니다.", mn: "Их сургуулиас үнийн дүнг нь зарлаагүй зардлыг таамаглаж оруулаагүй." }),
  secReq: Object.freeze({ ko: "지원 자격", mn: "Элсэлтийн шаардлага" }),
  reqTopik: Object.freeze({ ko: "한국어 (TOPIK)", mn: "Солонгос хэл (TOPIK)" }),
  reqEdu: Object.freeze({ ko: "학력", mn: "Боловсрол" }),
  eduHighschool: Object.freeze({ ko: "고등학교 졸업 또는 졸업 예정", mn: "Ахлах сургууль төгссөн эсвэл төгсөх гэж буй" }),
  reqGrade: Object.freeze({ ko: "고교 성적", mn: "Ахлах сургуулийн дүн" }),
  gradeNone: Object.freeze({ ko: "최저 기준 없음", mn: "Доод босго байхгүй" }),
  gradeMin: Object.freeze({ ko: "평균 {n}% 이상", mn: "Дундаж {n}% ба түүнээс дээш" }),
  secApply: Object.freeze({ ko: "접수 일정", mn: "Бүртгэлийн хуваарь" }),
  round: Object.freeze({ ko: "{n}차 접수", mn: "{n}-р ээлжийн бүртгэл" }),
  roundEnded: Object.freeze({ ko: "끝남", mn: "Дууссан" }),
  applyAllEnded: Object.freeze({ ko: "이번 모집의 접수는 모두 끝났습니다. 다음 일정은 대학 안내에서 확인하세요.", mn: "Энэ удаагийн элсэлтийн бүртгэл бүрэн дууссан. Дараагийн хуваарийг их сургуулийн мэдээллээс шалгана уу." }),
  applyOpens: Object.freeze({ ko: "접수 시작일", mn: "Бүртгэл эхлэх огноо" }),
  applyNone: Object.freeze({ ko: "접수 날짜가 아직 공개되지 않았습니다.", mn: "Бүртгэлийн хугацаа хараахан зарлагдаагүй байна." }),
  secAccredit: Object.freeze({ ko: "인증 상태", mn: "Магадлан итгэмжлэлийн төлөв" }),
  accTop: Object.freeze({ ko: "교육부와 법무부의 {year}년 평가에서 우수 인증 대학으로 뽑혔습니다({course}).", mn: "Боловсролын яам, Хууль зүйн яамны {year} оны үнэлгээгээр шилдэг магадлан итгэмжлэгдсэн их сургуулиар шалгарсан ({course})." }),
  accCertified: Object.freeze({ ko: "교육부와 법무부가 인증한 대학입니다({year}년 평가, {course}). 우수 인증 대학은 아닙니다.", mn: "Боловсролын яам, Хууль зүйн яамнаас магадлан итгэмжлэгдсэн их сургууль ({year} оны үнэлгээ, {course}). Шилдэг магадлан итгэмжлэгдсэн их сургууль биш." }),
  accRestricted: Object.freeze({ ko: "{year}년 평가에서 비자정밀 심사대학으로 정해져 1년 동안 비자 발급이 원칙적으로 막힙니다.", mn: "{year} оны үнэлгээгээр визийн нарийвчилсан шалгалттай сургуулиар тогтоогдсон тул 1 жилийн хугацаанд виз олголт зарчмын хувьд хязгаарлагдана." }),
  accUnlisted: Object.freeze({ ko: "{year}년 인증 대학 명단({course})에 없습니다. 비자 심사에서 대학과 지원자의 학력, 재정을 더 꼼꼼히 봅니다.", mn: "{year} оны магадлан итгэмжлэгдсэн их сургуулиудын жагсаалтад ({course}) багтаагүй. Визийн шалгалтын үеэр сургууль болон элсэгчийн боловсрол, санхүүгийн байдлыг илүү нарийн шалгадаг." }),
  courseLanguage: Object.freeze({ ko: "어학연수과정", mn: "хэлний бэлтгэлийн хөтөлбөр" }),
  courseDegree: Object.freeze({ ko: "학위과정", mn: "зэрэг олгох хөтөлбөр" }),
  secSource: Object.freeze({ ko: "출처", mn: "Эх сурвалж" }),
  srcGuide: Object.freeze({ ko: "모집 요강", mn: "Элсэлтийн удирдамж" }),
  srcFee: Object.freeze({ ko: "전형료 안내", mn: "Элсэлтийн бүртгэлийн хураамжийн мэдээлэл" }),
  srcAccredit: Object.freeze({ ko: "교육부·법무부 인증 결과", mn: "Боловсролын яам, Хууль зүйн яамны магадлан итгэмжлэлийн дүн" }),
  srcRate: Object.freeze({ ko: "몽골은행 공식 환율", mn: "Монголбанкны зарласан ханш" }),
  others: Object.freeze({ ko: "다른 과정", mn: "Бусад хөтөлбөр" }),
  allPrograms: Object.freeze({ ko: "모든 과정 보기", mn: "Бүх хөтөлбөрийг үзэх" }),
  weekTitleTag: Object.freeze({ ko: "이번 주 바뀐 한국 유학 정보: 학비, 환율, 접수 날짜 | SYNK PATH", mn: "Солонгосын сургалтын төлбөр, ханш, бүртгэл: 7 хоногийн өөрчлөлт | SYNK PATH" }),
  weekDescription: Object.freeze({ ko: "대학 모집 요강과 몽골은행 환율을 날마다 원문에서 확인해, 지난 7일 동안 바뀐 학비, 기숙사비, 지원 자격, 접수 날짜만 모았습니다.", mn: "Их сургуулийн элсэлтийн удирдамж, Монголбанкны ханшийг өдөр бүр эх сурвалжаас нь шууд шалгаж, зөвхөн сүүлийн 7 хоногт өөрчлөгдсөн сургалтын болон дотуур байрны төлбөр, элсэлтийн шаардлага, бүртгэлийн хугацааг нэгтгэлээ." }),
  weekH1: Object.freeze({ ko: "이번 주 바뀐 한국 유학 정보", mn: "Солонгост суралцах тухай мэдээлэлд энэ долоо хоногт орсон өөрчлөлтүүд" }),
  weekSub: Object.freeze({ ko: "대학 모집 요강과 환율을 날마다 원문에서 확인합니다. {from}부터 {to}까지 바뀐 값만 모았습니다.", mn: "Их сургуулийн элсэлтийн удирдамж, валютын ханшийг өдөр бүр эх сурвалжаас нь шууд шалгадаг. {from} – {to} хооронд өөрчлөгдсөн мэдээллийг л нэгтгэлээ." }),
  changedOn: Object.freeze({ ko: "고친 날: {date}", mn: "Шинэчилсэн огноо: {date}" }),
  noteChanged: Object.freeze({ ko: "안내 글이 바뀌었습니다. 원문에서 확인하세요.", mn: "Удирдамжийн мэдээлэл өөрчлөгдсөн байна. Та эх материалаас нь шалгана уу." }),
  rateTitle: Object.freeze({ ko: "투그릭 환율", mn: "Төгрөгийн ханш" }),
  rateChange: Object.freeze({ ko: "1원 = {before}투그릭 → {after}투그릭", mn: "1 вон = {before} төгрөг → {after} төгрөг" }),
  none: Object.freeze({ ko: "이번 주는 바뀐 값이 없습니다.", mn: "Энэ долоо хоногт өөрчлөгдсөн мэдээлэл байхгүй." }),
  lastChecked: Object.freeze({ ko: "마지막으로 원문과 대조한 날: {date}", mn: "Эх материалтай хамгийн сүүлд тулгасан огноо: {date}" }),
  fSemesters: Object.freeze({ ko: "한 해 학기 수", mn: "Нэг жилийн улирлын тоо" }),
  fTopik: Object.freeze({ ko: "필요한 한국어 급수", mn: "Шаардлагатай солонгос хэлний түвшин" }),
  fGrade: Object.freeze({ ko: "고교 성적", mn: "Ахлах сургуулийн дүн" }),
  fVisa: Object.freeze({ ko: "비자", mn: "Виз" }),
  fApplyOpens: Object.freeze({ ko: "접수 시작일", mn: "Бүртгэл эхлэх огноо" }),
  fApplyRounds: Object.freeze({ ko: "접수 일정", mn: "Бүртгэлийн хуваарь" }),
  fAccredit: Object.freeze({ ko: "인증 상태", mn: "Магадлан итгэмжлэлийн төлөв" }),
  fOneTime: Object.freeze({ ko: "처음 한 번 드는 비용", mn: "Эхэнд нэг удаа гарах зардал" }),
  valueNone: Object.freeze({ ko: "공개 안 됨", mn: "Зарлагдаагүй" }),
  accShortTop: Object.freeze({ ko: "우수 인증", mn: "Шилдэг магадлан итгэмжлэгдсэн" }),
  accShortCertified: Object.freeze({ ko: "인증", mn: "Магадлан итгэмжлэгдсэн" }),
  accShortRestricted: Object.freeze({ ko: "비자정밀 심사", mn: "Визийн нарийвчилсан шалгалттай" }),
  accShortUnlisted: Object.freeze({ ko: "명단에 없음", mn: "Жагсаалтад ороогүй" }),
  checkLink: Object.freeze({ ko: "대학별 비용을 몽골어로 읽기", mn: "Их сургууль бүрийн зардлыг монголоор унших" }),
});

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const fill = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m));
function T(key, vars) {
  if (!Object.prototype.hasOwnProperty.call(TEXT, key)) throw new Error(`도구에 없는 글: ${key}`);
  return fill(TEXT[key].mn, vars);
}
/** 고정 글의 HTML. 끼워 넣는 값(날짜 · 수)은 줄이 갈리지 않는 칸으로 감싼다 */
function TH(key, vars = {}) {
  if (!Object.prototype.hasOwnProperty.call(TEXT, key)) throw new Error(`도구에 없는 글: ${key}`);
  return TEXT[key].mn.split(/(\{\w+\})/).map((part) => {
    const m = part.match(/^\{(\w+)\}$/);
    return m && Object.prototype.hasOwnProperty.call(vars, m[1]) ? `<span class="nw">${esc(vars[m[1]])}</span>` : esc(part);
  }).join('');
}
const routeOf = (id) => `${LIST_ROUTE}${id}/`;
const WEEK_ROUTE = routeOf(WEEK_ID);
function fail(msg) { throw new Error(msg); }
const TEXT_ASSET = /\.(js|mjs|css|json|svg)$/i;
const hashOf = (file) => {
  const raw = fs.readFileSync(file);
  return crypto.createHash('sha256').update(TEXT_ASSET.test(file) ? raw.toString('utf8').replace(/\r\n/g, '\n') : raw).digest('hex').slice(0, 12);
};
const asset = (name, dir = ASSET_DIR) => `${LIST_ROUTE}assets/${name}?v=${hashOf(path.join(dir, name))}`;

/** 처음 한 번 드는 비용의 출처가 본 요강과 다른 주소면 그 비용. 쪽은 그 출처를 「전형료 안내」로만 싣는다 */
const FEE_KINDS = new Set(['application', 'application-and-books']);
function feeSourceOf(p) {
  const other = (p.oneTimeCosts || []).filter((x) => x.source?.url && x.source.url !== p.source?.url);
  if (!other.length) return null;
  const bad = other.find((x) => !FEE_KINDS.has(x.kind) || typeof x.source?.title?.ko !== 'string' || !x.source.title.ko.trim());
  if (bad) fail(`${p.id}: 본 요강과 다른 출처가 붙은 ${bad.kind} 비용은 쪽에 실을 제목이 없습니다(전형료와 그 출처 제목만 받습니다).`);
  if (new Set(other.map((x) => x.source.url)).size > 1) fail(`${p.id}: 본 요강 밖의 출처가 둘 이상입니다. 쪽은 하나만 싣습니다.`);
  return other[0];
}

/** 몽골어 이름 파일을 읽고 자료의 이름과 견준다. 이름이 없는 과정은 빠진 것으로 돌려준다 */
function pairNames(programs, namesFile = NAMES) {
  const file = JSON.parse(fs.readFileSync(namesFile, 'utf8'));
  const table = file.programs || fail('몽골어이름.json에 programs가 없습니다.');
  const ok = [], missing = [];
  for (const p of programs) {
    const n = table[p.id];
    if (!n) { missing.push(p.id); continue; }
    if (RESERVED.has(p.id) || !/^[a-z0-9-]+$/.test(p.id)) fail(`과정 id ${p.id}는 쪽 주소로 쓸 수 없습니다.`);
    for (const f of ['name', 'place', 'source']) {
      if (typeof n[f]?.ko !== 'string' || typeof n[f]?.mn !== 'string' || !n[f].mn.trim()) fail(`몽골어이름.json ${p.id}.${f}에 ko와 mn이 있어야 합니다.`);
    }
    if (p.level === 'undergraduate') {
      const b = n.costBasis;
      if (typeof b?.ko !== 'string' || typeof b?.mn !== 'string' || !b.mn.trim()) fail(`몽골어이름.json ${p.id}.costBasis가 없습니다(학부 등록금은 계열마다 달라 기준 계열 줄 없이 짓지 않습니다).`);
      if ((b.dormLabel ?? null) !== (p.dormLabel?.ko ?? null)) fail(`몽골어이름.json ${p.id}.costBasis.dormLabel 「${b.dormLabel}」가 자료의 기숙사 조건 「${p.dormLabel?.ko}」와 다릅니다. 기준 줄을 고쳐 다시 검문한 뒤 짓습니다.`);
    }
    const same = [['name', p.name?.ko], ['place', p.place?.ko], ['source', p.source?.title?.ko]];
    const fee = feeSourceOf(p);
    if (fee) {
      if (typeof n.feeSource?.mn !== 'string' || !n.feeSource.mn.trim()) fail(`몽골어이름.json ${p.id}.feeSource가 없습니다(자료의 처음 한 번 드는 비용에 출처가 있습니다).`);
      same.push(['feeSource', fee.source.title.ko]);
    }
    for (const [f, ko] of same) {
      if (n[f].ko !== ko) fail(`몽골어이름.json ${p.id}.${f}.ko 「${n[f].ko}」가 자료의 「${ko}」와 다릅니다. 몽골어 글을 고쳐 다시 검문한 뒤 짓습니다.`);
    }
    ok.push({ p, n });
  }
  return { ok, missing };
}

/** 영어 유학 홈에서 공용 조각을 떠 온다 */
function loadShell(file = SHELL) {
  const g = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const pick = (re, name) => { const m = g.match(re); if (!m) fail(`영어 유학 홈에서 ${name}을(를) 찾지 못했습니다.`); return m[0]; };
  const headCommon = pick(/<meta property="og:image" [\s\S]*?"clarity","script","z67ez8kfp3"\);<\/script>/, 'head 공용 태그');
  if (!headCommon.includes('/assets/v10/visit-count.js')) fail('영어 유학 홈의 head에 방문 셈 태그가 없습니다.');
  if ((headCommon.match(/<meta property="og:image" content="[^"]*">/g) || []).length !== 1) fail('영어 유학 홈의 head에서 공유 그림 태그 하나를 찾지 못했습니다.');
  const header = pick(/<header class="top">[\s\S]*?<\/header>/, '머리')
    .replace(/<span class="lang">[\s\S]*?<\/span>(?=<\/nav>)/, '<span class="lang"><a href="/study-abroad/" hreflang="ko" lang="ko">한글</a><a href="/en/study-abroad/" hreflang="en" lang="en">ENG</a><b aria-current="true">MN</b></span>');
  if (!header.includes('<b aria-current="true">MN</b>')) fail('머리의 언어 고르기를 바꾸지 못했습니다.');
  // 머리의 영어 낱말 둘(메뉴 단추, 회사 소개)만 몽골어로. 부서 이름(Entertainment, SHIFT)은 이름이라 그대로 둔다
  const swap = (h, from, to, name) => { if (h.split(from).length !== 2) fail(`영어 유학 홈의 머리에서 ${name}을(를) 찾지 못했습니다.`); return h.replace(from, () => to); };
  const headerMn = swap(swap(swap(header, 'aria-label="Main menu"', `aria-label="${esc(T('navMain'))}"`, '메뉴 이름'), '>Menu</button>', `>${esc(T('navMenu'))}</button>`, '메뉴 단추'), '<a href="/en/founder/">About</a>', `<a href="/en/founder/" class="mn-cy">${esc(T('navAbout'))}</a>`, '회사 소개 링크');
  // 바닥은 이 쪽과 상관없는 영어 링크(광고 진단, 사전 주문, 내 홈)를 빼고 메일, 부서, 회사 소개, 약관만 둔다
  const copy = pick(/<span>© \d{4} SYNK<\/span>/, '바닥의 저작권 줄');
  const footer = `<footer class="foot">
  <div class="ask"><strong>${esc(T('footAsk'))} <a href="mailto:hello@synk.im">hello@synk.im</a></strong></div>
  <div class="small"><a href="/en/entertainment/">Entertainment</a><a href="/en/shift/">SHIFT</a><a href="/en/founder/">${esc(T('navAbout'))}</a><a href="/privacy/">${esc(T('footPrivacy'))}</a><a href="/terms/">${esc(T('footTerms'))}</a>${copy}</div>
  <div class="word" aria-hidden="true">synk</div>
</footer>`;
  return { headCommon, header: headerMn, footer };
}

async function loadModules({ root = ROOT, dataRel = DATA_REL, checkApp = CHECK_APP } = {}) {
  const data = await import(pathToFileURL(path.join(root, dataRel, 'study-data.mjs')).href);
  // core.mjs는 저장소에 올리지 않는 자료 사본(generated/)을 부른다. 60초 확인이 늘 하듯 먼저 정본에서 바이트 그대로 맞춘다
  (await import(pathToFileURL(path.join(checkApp, 'sync-data.mjs')).href)).syncStudyData();
  const core = await import(pathToFileURL(path.join(checkApp, 'core.mjs')).href);
  const i18n = await import(pathToFileURL(path.join(checkApp, 'i18n.mjs')).href);
  return { data, core, i18n };
}

// ── 값 글 ──
function makeFmt({ core, i18n, rate }) {
  const it = (key, vars) => i18n.t('mn', key, vars);
  const won = (n) => i18n.formatWon(n, 'mn');
  const mnt = (n) => (rate ? i18n.formatLocal(Math.round(n * rate.perWon), 'MNT') : null);
  const level = (lv) => (lv === 'undergraduate' ? it('trackUndergraduate') : lv === 'language' ? it('trackLanguage') : fail(`과정 단계 ${lv}의 몽골어 이름이 없습니다.`));
  const visa = (v) => (v === 'D-2' ? T('visaD2') : v === 'D-4' ? T('visaD4') : v ? String(v) : T('valueNone'));
  const topik = (n) => (n === null || n === undefined ? T('valueNone') : n === 0 ? it('topikNone') : T('topikLevel', { n }));
  const edu = (e) => (e === 'highschool' ? T('eduHighschool') : e ? fail(`학력 값 ${e}의 몽골어 이름이 없습니다.`) : T('valueNone'));
  const grade = (g) => (g === null || g === undefined ? T('valueNone') : g === 0 ? T('gradeNone') : T('gradeMin', { n: g }));
  const kind = (k) => it(k); // 처음 한 번 드는 비용의 종류(application, insurance …). i18n에 없으면 던진다
  const course = (lv) => (lv === 'language' ? T('courseLanguage') : T('courseDegree'));
  const ACC = { top: ['accTop', 'accShortTop'], certified: ['accCertified', 'accShortCertified'], restricted: ['accRestricted', 'accShortRestricted'], unlisted: ['accUnlisted', 'accShortUnlisted'] };
  const accLine = (a, lv) => {
    if (!a) return null;
    const k = ACC[a.status] || fail(`인증 상태 ${a.status}의 몽골어 글이 없습니다.`);
    return T(k[0], { year: a.round, course: course(lv) });
  };
  const accShort = (a) => (a ? `${T((ACC[a.status] || fail(`인증 상태 ${a.status}의 몽골어 글이 없습니다.`))[1])} (${a.round})` : T('valueNone'));
  const rounds = (r) => (r && r.length ? r.map(([a, b], i) => `${T('round', { n: i + 1 })}: ${a} – ${b}`).join('; ') : T('valueNone'));
  /** 60초 확인과 같은 첫 해 비용(장학금은 빼지 않는다) */
  const breakdown = (p) => {
    const b = core.costBreakdown(p, 0);
    const lines = b.lines.filter((l) => l.key !== 'scholarship');
    return { lines, total: lines.reduce((s, l) => s + l.won, 0), missing: b.missing };
  };
  const money = (n) => ({ won: won(n), mnt: mnt(n) });
  return { it, won, mnt, money, level, visa, topik, edu, grade, kind, course, accLine, accShort, rounds, breakdown, missingNames: (keys) => core.missingNames(keys, 'mn') };
}

// ── 쪽 틀 ──
function style(fontUrl) {
  return `<style>
@font-face{font-family:'Inter Tight';src:url(${fontUrl}) format('woff2');font-weight:100 900;font-display:swap;unicode-range:U+0400-04FF,U+20AE}
@font-face{font-family:'SYNK Sans';src:url(${fontUrl}) format('woff2');font-weight:100 900;font-display:swap;unicode-range:U+0400-04FF,U+20AE}
main{--kr:'Inter Tight','SYNK Sans','Pretendard','Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif}
/* 메뉴의 라틴 글꼴(SYNK Sans)은 같은 굵기에서 키릴 글꼴보다 가늘게 보여, 키릴 낱말만 한 단계 낮춘다 */
.top .mn-cy{font-weight:450}
main .top{--kr:'SYNK Sans','Pretendard','Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif}
.say.page.short.mn-hero{min-height:auto;align-items:stretch;text-align:left;padding:128px var(--pad) 64px}
.mn-in{width:100%;max-width:1344px;margin:0 auto}
.mn-notice{font-family:var(--kr);font-size:13px;font-weight:500;line-height:1.55;letter-spacing:0;color:rgba(255,255,255,.6);max-width:62em;padding-top:14px;margin-top:clamp(28px,4vh,40px);border-top:1px solid var(--hl-d)}
.mn-hero .crumb{justify-content:flex-start;margin-bottom:16px}
.mn-hero .crumb a{color:rgba(255,255,255,.88);font-weight:600}
.mn-hero .crumb a:hover{color:#fff}
.mn-eyebrow{font-family:var(--kr);font-size:14px;font-weight:700;letter-spacing:0;color:#a8a8a8;margin-bottom:14px}
.say.page.short.mn-hero h1{font-size:clamp(34px,4.4vw,68px);line-height:1.12;letter-spacing:-.035em;max-width:17em}
.say.page.short.mn-hero h1>span{white-space:normal;text-wrap:balance}
.mn-hero .sub{margin-top:20px;max-width:40em;font-size:clamp(16px,1.3vw,20px);line-height:1.5}
.mn-ko{font-family:var(--kr);font-size:clamp(17px,1.4vw,21px);font-weight:300;letter-spacing:-.02em;color:#a8a8a8;margin-top:12px}
.mn-meta{display:flex;flex-wrap:wrap;gap:6px 24px;margin-top:16px;font-family:var(--kr);font-size:15px;font-weight:500;color:rgba(255,255,255,.8)}
.mn-key{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);margin:clamp(28px,4vh,44px) 0 0;border-top:1px solid var(--hl-d)}
.mn-key>div{padding:20px 0 0;min-width:0}
.mn-key>div+div{border-left:1px solid var(--hl-d);padding-left:clamp(24px,3vw,48px)}
.mn-key dt{font-family:var(--kr);font-size:14px;font-weight:700;letter-spacing:0;color:#a8a8a8}
.mn-key .big{display:block;font-family:var(--mix);font-size:clamp(34px,4vw,60px);font-weight:300;letter-spacing:-.04em;line-height:1.08;margin-top:10px}
.mn-key .big.word{font-family:var(--kr);font-size:clamp(28px,2.6vw,40px);font-weight:500;letter-spacing:-.025em}
.mn-key .small{text-wrap:pretty;display:block;font-family:var(--kr);font-size:14px;font-weight:400;line-height:1.5;color:#a8a8a8;margin-top:8px}
.mn-band{background:#0a0a0a;color:#fff;padding:clamp(48px,7vw,88px) var(--pad)}
.mn-band .mn-act{margin-top:0}
.mn-act{display:flex;flex-wrap:wrap;align-items:center;gap:14px 28px;margin-top:clamp(28px,4vh,40px)}
.mn-act .btn{background:#fff;color:#0b0b0b;white-space:normal;height:auto;min-height:48px;padding:12px 20px;text-align:left;line-height:1.3;text-wrap:balance}
.mn-act .btn:hover{background:var(--solio);color:#0b0b0b}
.mn-act p{font-family:var(--kr);font-size:14px;font-weight:400;line-height:1.55;color:#a8a8a8;max-width:30em}
.mn-sec{padding:clamp(48px,5.6vw,84px) var(--pad);border-top:1px solid var(--line)}
.mn-hero+.mn-sec{border-top:0}
.mn-grid{max-width:1344px;margin:0 auto;display:grid;grid-template-columns:minmax(0,15em) minmax(0,1fr);gap:18px clamp(32px,5vw,80px)}
.mn-grid>*{min-width:0}
.mn-sec h2{font-family:var(--kr);font-size:clamp(22px,1.9vw,28px);font-weight:700;line-height:1.25;letter-spacing:-.03em;text-wrap:balance}
.mn-rows{margin:0;border-top:1px solid var(--ink)}
.mn-rows>div{display:grid;grid-template-columns:minmax(0,1fr) 7.5em 8.5em;gap:4px 28px;padding:14px 0;border-bottom:1px solid var(--line);align-items:baseline}
.mn-rows.two>div{grid-template-columns:minmax(0,15em) minmax(0,1fr)}
.mn-rows dt{font-family:var(--kr);font-size:16px;font-weight:500;line-height:1.45;letter-spacing:-.01em}
.mn-rows dd{font-family:var(--kr);font-size:16px;font-weight:600;line-height:1.45;font-variant-numeric:tabular-nums}
.mn-rows .n{text-align:right;white-space:nowrap}
.mn-rows .m{color:#555;font-weight:400}
.mn-rows .sum dt,.mn-rows .sum dd{font-weight:800}
.mn-rows .sum .m{font-weight:600}
.mn-note{font-family:var(--kr);font-size:14px;font-weight:400;line-height:1.6;color:#555;margin-top:14px;max-width:46em}
.mn-basis{font-family:var(--kr);font-size:15px;font-weight:500;line-height:1.6;color:#0a0a0a;margin-top:14px;max-width:46em;text-wrap:pretty}
.mn-rows .ended dt,.mn-rows .ended dd{color:#6b6b6b}
.mn-end{margin-left:10px;font-size:13px;font-weight:700;color:#0a0a0a;white-space:nowrap}
.mn-note b{font-weight:700;color:var(--ink)}
.mn-rate-src{display:inline-block;color:var(--ink);font-weight:700;white-space:nowrap;transition:opacity .2s}
.mn-rate-src:hover{opacity:.62}
.mn-rate-src i{font-style:normal}
.mn-sec .tlink{margin-top:14px;color:var(--ink)}
.mn-src{list-style:none;margin:0;padding:0;border-top:1px solid var(--ink)}
.mn-src li{border-bottom:1px solid var(--line);padding:14px 0}
.mn-src a{font-family:var(--kr);font-size:16px;font-weight:700;letter-spacing:-.01em;transition:opacity .2s}
.mn-src a:hover{opacity:.6}
.mn-src small{display:block;font-family:var(--kr);font-size:14px;font-weight:400;line-height:1.5;color:#555;margin-top:4px}
.mn-list{list-style:none;margin:0 0 8px;padding:0;border-top:1px solid var(--ink)}
.mn-grp{font-family:var(--kr);font-size:15px;font-weight:700;letter-spacing:-.01em;color:#0a0a0a;margin:32px 0 10px}
.mn-head+.mn-grp{margin-top:6px}
.mn-list li{border-bottom:1px solid var(--line)}
.mn-list a{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr) 132px 20px;gap:6px 24px;padding:18px 0;align-items:baseline}
.mn-head{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr) 132px 20px;gap:6px 24px;padding:0 0 10px;font-family:var(--kr);font-size:13px;font-weight:700;color:#555}
.mn-list b{display:block;font-family:var(--kr);font-size:18px;font-weight:700;line-height:1.3;letter-spacing:-.02em}
.mn-list .ko{display:block;font-family:var(--kr);font-size:14px;font-weight:400;color:#555;margin-top:4px}
.mn-list .lv{display:block;font-family:var(--kr);font-size:14px;font-weight:500;color:#555;margin-top:2px}
.mn-list .c{font-family:var(--mix);font-size:18px;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.mn-list .c small{display:block;font-size:14px;font-weight:400;color:#555;margin-top:2px}
.mn-list .t,.mn-list .d{font-family:var(--kr);font-size:15px;font-weight:500;color:#0a0a0a}
.mn-list .d{font-variant-numeric:tabular-nums;color:#555}
.mn-list i{font-style:normal;justify-self:end;transition:transform .3s var(--ease)}
.mn-list a:hover i{transform:translateX(4px)}
.mn-list a:hover{background:#f4f4f4}
.mn-list a{transition:background .15s;margin:0 -12px;padding-left:12px;padding-right:12px}
.mn-list a:hover b{opacity:.66}
.mn-list.short a{grid-template-columns:minmax(0,1fr) 20px}
.mn-week{display:grid;grid-template-columns:minmax(0,1fr) 20px;gap:6px 24px;align-items:center;margin-top:36px;padding:22px 0;border-top:1px solid var(--ink);border-bottom:1px solid var(--line)}
.mn-week b{display:block;color:var(--ink);font-family:var(--kr);font-size:20px;font-weight:700;letter-spacing:-.02em}
.mn-week span{display:block;font-family:var(--kr);font-size:15px;font-weight:400;color:#555;margin-top:4px}
.mn-week i{font-style:normal;transition:transform .3s var(--ease)}
.mn-week:hover i{transform:translateX(4px)}
.mn-change{border-top:1px solid var(--ink);padding:18px 0 28px}
.mn-change:first-child{padding-top:14px}
.mn-change+.mn-change{margin-top:8px}
.mn-change h3{font-family:var(--kr);font-size:20px;font-weight:700;letter-spacing:-.02em;line-height:1.3}
.mn-change h3 a{transition:opacity .2s}
.mn-change h3 a:hover{opacity:.6}
.mn-change .when{font-family:var(--kr);font-size:14px;font-weight:500;color:#555;margin-top:4px}
.mn-change .mn-rows{border-top:1px solid var(--line);margin-top:14px}
.mn-change .mn-rows>div{grid-template-columns:minmax(0,14em) minmax(0,1fr)}
.mn-change .mn-rows dd{font-weight:500}
.mn-change .mn-rows s{text-decoration:none;color:#555}
.nw{white-space:nowrap}
.mn-list .lab{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.mn-empty{font-family:var(--kr);font-size:18px;font-weight:600;letter-spacing:-.02em}
@media (max-width:860px){
.say.page.short.mn-hero{padding:96px 22px 44px}
.mn-notice{font-size:12.5px;margin-top:24px;padding-top:12px}
.say.page.short.mn-hero h1{font-size:clamp(28px,8vw,40px)}
.mn-key{grid-template-columns:minmax(0,1fr);margin-top:22px}
.mn-key>div{padding:14px 0}
.mn-key>div+div{border-left:0;padding-left:0;border-top:1px solid var(--hl-d)}
.mn-key .big{font-size:clamp(30px,9vw,40px);margin-top:6px}
.mn-key .big.word{font-size:clamp(24px,6.6vw,30px)}
.mn-act .btn{width:100%;justify-content:space-between}
.mn-grid{grid-template-columns:minmax(0,1fr)}
.mn-rows>div{grid-template-columns:minmax(0,1fr) auto;gap:2px 16px}
.mn-rows .m{grid-column:2}
.mn-rows:not(.two) dt{grid-row:1 / span 2}
.mn-rows.two>div,.mn-change .mn-rows>div{grid-template-columns:minmax(0,1fr)}
.mn-hero .crumb [aria-hidden]{display:none}
.mn-hero .crumb a::before{content:"← "}
.mn-hero .crumb [aria-current]{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.mn-head{display:none}
.mn-list a{grid-template-columns:minmax(0,1fr) auto;gap:8px 16px}
.mn-list:not(.short) a>span:first-child{grid-column:1 / -1}
.mn-list .t,.mn-list .d{grid-column:1}
.mn-list .c{grid-column:1}
.mn-list:not(.short) i{grid-row:1;grid-column:2;display:none}
.mn-list.short a{grid-template-columns:minmax(0,1fr) 20px}
.mn-list .lab{position:static;width:auto;height:auto;overflow:visible;clip:auto;display:block;font-family:var(--kr);font-size:13px;font-weight:600;letter-spacing:0;color:#555;margin:0 0 2px}

}
</style>`;
}

function head({ title, description, route, shell, assets, graph, ogType, built, base }) {
  const url = SITE + route;
  return `<!doctype html>
<html lang="mn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="mn" href="${url}">${route === LIST_ROUTE ? `
<link rel="alternate" hreflang="ko" href="${SITE}/study-abroad/">
<link rel="alternate" hreflang="en" href="${SITE}/en/study-abroad/">
<link rel="alternate" hreflang="x-default" href="${SITE}/study-abroad/">` : ''}
<meta property="og:type" content="${ogType}"><meta property="og:url" content="${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:locale" content="mn_MN">
${shell.headCommon.replace(/<meta property="og:image" content="[^"]*">/, () => `<meta property="og:image" content="${SITE}${assets.share}">`)}
<link rel="preload" href="${assets.font}" as="font" type="font/woff2" crossorigin>
<script type="module" src="${assets.action}"></script>
<script type="application/ld+json">${ldJson({ '@context': 'https://schema.org', '@graph': graph })}</script>
${style(assets.font)}
</head>
<body>
<main id="main" data-built="${built}"${base ? ` data-base="${base.commit}" data-base-date="${base.date}"` : ''}>`;
}

const crumbsLd = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, route], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + route })),
});
const crumbNav = (items) => `<nav class="crumb" aria-label="${esc(T('navCrumb'))}">${items.map(([name, route], i) => (i === items.length - 1
  ? `<span aria-current="page">${esc(name)}</span>`
  : `<a href="${route}">${esc(name)}</a> <span aria-hidden="true">/</span>`)).join(' ')}</nav>`;

const notice = () => `<p class="mn-notice">${esc(T('notice'))}</p>`;
const act = () => `<div class="mn-act"><a class="btn" href="${CHECK_URL}" hreflang="mn" data-mn-check>${esc(T('cta'))} <i aria-hidden="true">→</i></a><p>${esc(T('ctaNote'))}</p></div>`;
const guideLink = (url) => `<a class="tlink" href="${esc(url)}" target="_blank" rel="noopener">${esc(T('openGuide'))} <i aria-hidden="true">↗</i></a>`;

// 과정 쪽은 원문 목록에 몽골은행 링크가 따로 있다. 목록 쪽과 이번 주 쪽은 이 줄 끝에 원문 링크를 붙인다.
function rateNote(rate, rateRaw, mntDays, { source = false } = {}) {
  const link = source
    ? ` <a class="mn-rate-src" href="${esc(rateRaw.source.url)}" target="_blank" rel="noopener">${esc(T('srcRate'))} <i aria-hidden="true">↗</i></a>`
    : '';
  return rate
    ? `<p class="mn-note">${TH('rateLine', { rate: rateRaw.perWon, date: rateRaw.rateDate })}${link}</p>`
    : `<p class="mn-note">${TH('rateStale', { date: rateRaw.rateDate, days: mntDays })}${link}</p>`;
}

function tail(shell) {
  return `</main>
${shell.footer}
</body>
</html>
`;
}

/** 머리판의 급수. 「TOPIK n」을 크게, 검문받은 「TOPIK {n} … 」 문구의 나머지를 작게 둔다(글을 새로 짓지 않는다) */
function heroTopik(n, fmt) {
  if (!n) return `<span class="big word">${esc(fmt.topik(n))}</span>`;
  const [, rest] = TEXT.topikLevel.mn.split('{n}');
  return `<span class="big">TOPIK ${n}</span><span class="small">${esc(`TOPIK ${n}${rest}`)}</span>`;
}

// ── 과정 쪽 ──
function coursePage({ p, n }, all, ctx) {
  const { fmt, rate, rateRaw, shell, assets, built } = ctx;
  const route = routeOf(p.id);
  const name = n.name.mn;
  const b = fmt.breakdown(p);
  const total = fmt.money(b.total);
  const title = T('courseTitleTag', { name });
  const description = T('courseDescription', { name, place: n.place.mn });
  const graph = [crumbsLd([[T('crumbList'), LIST_ROUTE], [name, route]])];
  const costRows = b.lines.map((l) => {
    const m = fmt.money(l.won);
    const label = l.key === 'tuition' ? fmt.it('tuition') : l.key === 'dorm' ? fmt.it('dorm') : fmt.kind(l.key);
    return `<div><dt>${esc(label)}</dt><dd class="n">${esc(m.won)}</dd>${m.mnt ? `<dd class="n m">${esc(m.mnt)}</dd>` : ''}</div>`;
  });
  costRows.push(`<div class="sum"><dt>${esc(fmt.it('total'))}</dt><dd class="n">${esc(total.won)}</dd>${total.mnt ? `<dd class="n m">${esc(total.mnt)}</dd>` : ''}</div>`);
  const living = p.costs.living !== null && p.costs.living !== undefined ? fmt.money(p.costs.living) : null;
  const missing = b.missing.length ? `<p class="mn-note"><b>${esc(fmt.it('missing'))}:</b> ${esc(fmt.missingNames(b.missing).join(', '))}. ${esc(T('nullNote'))}</p>` : '';
  const applyRows = p.applyRounds && p.applyRounds.length
    ? p.applyRounds.map(([a, z], i) => (z < ctx.built
      ? `<div class="ended"><dt>${esc(T('round', { n: i + 1 }))}</dt><dd>${a} – ${z} <span class="mn-end">${esc(T('roundEnded'))}</span></dd></div>`
      : `<div><dt>${esc(T('round', { n: i + 1 }))}</dt><dd>${a} – ${z}</dd></div>`)).join('')
    : p.applyOpens ? `<div><dt>${esc(T('applyOpens'))}</dt><dd>${p.applyOpens}</dd></div>` : '';
  const fee = feeSourceOf(p);
  const acc = fmt.accLine(p.accreditation, p.level);
  const sources = [
    `<li><a href="${esc(p.source.url)}" target="_blank" rel="noopener">${esc(T('srcGuide'))} <i aria-hidden="true">↗</i></a><small>${esc(n.source.mn)}. ${TH('checkedLine', { date: p.checkedAt })}</small></li>`,
    fee ? `<li><a href="${esc(fee.source.url)}" target="_blank" rel="noopener">${esc(T('srcFee'))} <i aria-hidden="true">↗</i></a><small>${esc(n.feeSource.mn)}</small></li>` : '',
    p.accreditation?.source?.url ? `<li><a href="${esc(p.accreditation.source.url)}" target="_blank" rel="noopener">${esc(T('srcAccredit'))} <i aria-hidden="true">↗</i></a><small>${TH('checkedLine', { date: p.accreditation.checkedAt })}</small></li>` : '',
    `<li><a href="${esc(rateRaw.source.url)}" target="_blank" rel="noopener">${esc(T('srcRate'))} <i aria-hidden="true">↗</i></a><small>${TH('rateLine', { rate: rateRaw.perWon, date: rateRaw.rateDate })}</small></li>`,
  ].filter(Boolean);
  const others = all.filter((x) => x.p.id !== p.id);
  return `${head({ title, description, route, shell, assets, graph, ogType: 'article', built })}
<section class="say page short mn-hero" aria-labelledby="mn-t">
  ${shell.header}
  <div class="mn-in">
  ${crumbNav([[T('crumbList'), LIST_ROUTE], [name, route]])}
  <h1 id="mn-t"><span class="l2">${esc(name)}</span></h1>
  <p class="mn-ko" lang="ko">${esc(n.name.ko)}</p>
  <p class="mn-meta"><span>${esc(fmt.level(p.level))}</span><span>${esc(n.place.mn)}</span><span>${esc(fmt.visa(p.visa))}</span><span>${esc(fmt.it('checked'))}: ${p.checkedAt}</span></p>
  <dl class="mn-key">
    <div><dt>${esc(T('heroCost'))}</dt><dd><span class="big">${esc(total.mnt || total.won)}</span><span class="small">${esc(total.mnt ? `${total.won}. ` : '')}${esc(T('heroCostSub'))}${n.costBasis ? `. ${esc(T('tuitionVaries'))}` : ''}</span></dd></div>
    <div><dt>${esc(T('heroTopik'))}</dt><dd>${heroTopik(p.requires.topik, fmt)}</dd></div>
  </dl>
  ${act()}
  ${notice()}
  </div>
</section>

<section class="guide-sec wh mn-sec" aria-labelledby="cost-t">
  <div class="mn-grid">
    <h2 id="cost-t">${esc(T('secCost'))}</h2>
    <div>
      <dl class="mn-rows">${costRows.join('')}</dl>
      ${n.costBasis ? `<p class="mn-basis">${esc(n.costBasis.mn)}</p>` : ''}
      <dl class="mn-rows two" style="margin-top:18px">${living ? `<div><dt>${esc(T('living'))}</dt><dd>${esc(living.won)}${living.mnt ? ` (${esc(living.mnt)})` : ''}</dd></div>` : ''}<div><dt>${esc(T('factSemesters'))}</dt><dd>${esc(p.semestersPerYear ? T('semesters', { n: p.semestersPerYear }) : T('valueNone'))}</dd></div></dl>
      ${missing}
      <p class="mn-note">${esc(T('costNote'))}</p>
      ${rateNote(rate, rateRaw, ctx.mntDays)}
      <p class="mn-note">${esc(T('seeGuide'))}</p>
      ${guideLink(p.source.url)}
    </div>
  </div>
</section>

<section class="guide-sec wh mn-sec" aria-labelledby="req-t">
  <div class="mn-grid">
    <h2 id="req-t">${esc(T('secReq'))}</h2>
    <div>
      <dl class="mn-rows two">
        <div><dt>${esc(T('reqTopik'))}</dt><dd>${esc(fmt.topik(p.requires.topik))}</dd></div>
        <div><dt>${esc(T('reqEdu'))}</dt><dd>${esc(fmt.edu(p.requires.education))}</dd></div>
        <div><dt>${esc(T('reqGrade'))}</dt><dd>${esc(fmt.grade(p.requires.gradePct))}</dd></div>
      </dl>
    </div>
  </div>
</section>

<section class="guide-sec wh mn-sec" aria-labelledby="apply-t">
  <div class="mn-grid">
    <h2 id="apply-t">${esc(T('secApply'))}</h2>
    <div>
      ${applyRows ? `<dl class="mn-rows two">${applyRows}</dl>${p.applyRounds?.length && p.applyRounds.every(([, z]) => z < ctx.built) ? `<p class="mn-note">${esc(T('applyAllEnded'))}</p>` : ''}` : `<p class="mn-empty">${esc(T('applyNone'))}</p>`}
    </div>
  </div>
</section>
${acc ? `
<section class="guide-sec wh mn-sec" aria-labelledby="acc-t">
  <div class="mn-grid">
    <h2 id="acc-t">${esc(T('secAccredit'))}</h2>
    <div><p class="mn-empty" style="font-weight:500;line-height:1.55">${esc(acc)}</p></div>
  </div>
</section>
` : ''}
<section class="guide-sec wh mn-sec" aria-labelledby="src-t">
  <div class="mn-grid">
    <h2 id="src-t">${esc(T('secSource'))}</h2>
    <ul class="mn-src">${sources.join('')}</ul>
  </div>
</section>

<section class="guide-sec wh mn-sec" aria-labelledby="more-t">
  <div class="mn-grid">
    <h2 id="more-t">${esc(T('others'))}</h2>
    <div>
      <ul class="mn-list short">
${others.map((o) => `        <li><a href="${routeOf(o.p.id)}"><span><b>${esc(o.n.name.mn)}</b><span class="lv">${esc(fmt.level(o.p.level))}</span></span><i aria-hidden="true">→</i></a></li>`).join('\n')}
      </ul>
      <a class="mn-week" href="${WEEK_ROUTE}"><span><b>${esc(T('weekLinkTitle'))}</b><span>${esc(T('weekLinkSub'))}</span></span><i aria-hidden="true">→</i></a>
      <a class="tlink" href="${LIST_ROUTE}">${esc(T('allPrograms'))} <i aria-hidden="true">→</i></a>
    </div>
  </div>
</section>
${tail(shell)}`;
}

// ── 목록 쪽 ──
/** 목록 쪽의 묶음 차례 */
const LEVELS = Object.freeze(['undergraduate', 'language']);
function listPage(all, ctx) {
  const { fmt, rate, rateRaw, shell, assets, built } = ctx;
  const ordered = LEVELS.flatMap((lv) => all.filter(({ p }) => p.level === lv));
  const graph = [
    { '@type': 'ItemList', name: T('listAll'), itemListElement: ordered.map(({ p, n }, i) => ({ '@type': 'ListItem', position: i + 1, name: n.name.mn, url: SITE + routeOf(p.id) })) },
    crumbsLd([[T('crumbList'), LIST_ROUTE]]),
  ];
  const rowOf = ({ p, n }) => {
    const total = fmt.money(fmt.breakdown(p).total);
    return `      <li><a href="${routeOf(p.id)}"><span><b>${esc(n.name.mn)}</b><span class="ko" lang="ko">${esc(n.name.ko)}</span><span class="lv">${esc(n.place.mn)}</span></span><span class="c"><span class="lab">${esc(T('colCost'))}</span>${esc(total.mnt || total.won)}${total.mnt ? `<small>${esc(total.won)}</small>` : ''}</span><span class="t"><span class="lab">${esc(T('colTopik'))}</span>${esc(fmt.topik(p.requires.topik))}</span><span class="d"><span class="lab">${esc(T('colChecked'))}</span>${p.checkedAt}</span><i aria-hidden="true">→</i></a></li>`;
  };
  const groups = LEVELS.map((lv) => ({ label: fmt.level(lv), rows: all.filter(({ p }) => p.level === lv).map(rowOf) })).filter((g) => g.rows.length);
  if (groups.reduce((k, g) => k + g.rows.length, 0) !== all.length) fail('목록 쪽이 과정 단계로 나누지 못한 과정이 있습니다.');
  return `${head({ title: T('listTitleTag'), description: T('listDescription'), route: LIST_ROUTE, shell, assets, graph, ogType: 'website', built })}
<section class="say page short mn-hero" aria-labelledby="mn-t">
  ${shell.header}
  <div class="mn-in">
  <p class="mn-eyebrow">${esc(T('crumbHome'))}</p>
  <h1 id="mn-t"><span class="l1">${esc(T('listH1a'))}</span> <span class="l2">${esc(T('listH1b'))}</span></h1>
  <p class="sub">${esc(T('listSub'))}</p>
  ${act()}
  ${notice()}
  </div>
</section>

<section class="guide-sec wh mn-sec" aria-labelledby="all-t">
  <div class="mn-in">
    <h2 id="all-t" style="margin-bottom:24px">${esc(T('listAll'))}</h2>
    <div class="mn-list-wrap">
    <div class="mn-head" aria-hidden="true"><span>${esc(T('colProgram'))}</span><span>${esc(T('colCost'))}</span><span>${esc(T('colTopik'))}</span><span>${esc(T('colChecked'))}</span><span></span></div>
${groups.map((g) => `    <h3 class="mn-grp">${esc(g.label)}</h3>
    <ul class="mn-list">
${g.rows.join('\n')}
    </ul>`).join('\n')}
    </div>
    <p class="mn-note">${esc(T('costNote'))}${all.some(({ p }) => p.level === 'undergraduate') ? ` ${esc(T('listTuitionNote'))}` : ''}</p>
    ${rateNote(rate, rateRaw, ctx.mntDays, { source: true })}
    <a class="mn-week" href="${WEEK_ROUTE}"><span><b>${esc(T('weekLinkTitle'))}</b><span>${esc(T('weekLinkSub'))}</span></span><i aria-hidden="true">→</i></a>
  </div>
</section>
${tail(shell)}`;
}

// ── 이번 주 쪽 ──
function fieldText(key, v, fmt) {
  if (v === null || v === undefined) return T('valueNone');
  switch (key) {
    case 'tuition': case 'dorm': case 'living': return fmt.won(v);
    case 'oneTimeCosts': return v.length ? v.map((x) => `${fmt.kind(x.kind)} ${fmt.won(x.won)}`).join(', ') : T('valueNone');
    case 'semestersPerYear': return T('semesters', { n: v });
    case 'topik': return fmt.topik(v);
    case 'education': return fmt.edu(v);
    case 'gradePct': return fmt.grade(v);
    case 'visa': return fmt.visa(v);
    case 'applyOpens': return String(v);
    case 'applyRounds': return fmt.rounds(v);
    case 'accreditation': return fmt.accShort(v);
    default: return fail(`견주는 칸 ${key}의 글 꼴이 없습니다.`);
  }
}
function fieldLabel(key, fmt) {
  return {
    tuition: fmt.it('tuition'), dorm: fmt.it('dorm'), living: T('living'), oneTimeCosts: T('fOneTime'), semestersPerYear: T('fSemesters'),
    topik: T('fTopik'), education: T('reqEdu'), gradePct: T('fGrade'), visa: T('fVisa'), applyOpens: T('fApplyOpens'),
    applyRounds: T('fApplyRounds'), accreditation: T('fAccredit'),
  }[key] || fail(`견주는 칸 ${key}의 몽골어 이름이 없습니다.`);
}

function weekPage(all, week, ctx) {
  const { fmt, rate, rateRaw, shell, assets, built } = ctx;
  const byId = new Map(all.map((x) => [x.p.id, x]));
  const changed = week.programs.filter((c) => byId.has(c.id));
  const latest = all.reduce((m, { p }) => (p.checkedAt && p.checkedAt > m ? p.checkedAt : m), '');
  const blocks = [];
  if (week.rate) {
    blocks.push(`<article class="mn-change"><h3>${esc(T('rateTitle'))}</h3><p class="when">${TH('changedOn', { date: week.rate.changedOn })}</p><dl class="mn-rows two"><div><dt>${esc(T('srcRate'))}</dt><dd>${esc(T('rateChange', { before: week.rate.before, after: week.rate.after }))}</dd></div></dl></article>`);
  }
  for (const c of changed) {
    const { p, n } = byId.get(c.id);
    const rows = c.fields.map((f) => `<div><dt>${esc(fieldLabel(f.key, fmt))}</dt><dd><s>${esc(fieldText(f.key, f.before, fmt))}</s> → ${esc(fieldText(f.key, f.after, fmt))}</dd></div>`).join('');
    blocks.push(`<article class="mn-change"><h3><a href="${routeOf(p.id)}">${esc(n.name.mn)}</a></h3><p class="when">${esc(fmt.level(p.level))}. ${TH('changedOn', { date: c.changedOn })}</p>${rows ? `<dl class="mn-rows two">${rows}</dl>` : ''}${c.notesChanged ? `<p class="mn-note">${esc(T('noteChanged'))}</p>` : ''}${guideLink(p.source.url)}</article>`);
  }
  const graph = [crumbsLd([[T('crumbList'), LIST_ROUTE], [T('crumbWeek'), WEEK_ROUTE]])];
  return `${head({ title: T('weekTitleTag'), description: T('weekDescription'), route: WEEK_ROUTE, shell, assets, graph, ogType: 'article', built, base: { commit: week.base, date: week.baseDate } })}
<section class="say page short mn-hero" aria-labelledby="mn-t">
  ${shell.header}
  <div class="mn-in">
  ${crumbNav([[T('crumbList'), LIST_ROUTE], [T('crumbWeek'), WEEK_ROUTE]])}
  <h1 id="mn-t"><span class="l2">${esc(T('weekH1'))}</span></h1>
  <p class="sub">${TH('weekSub', { from: week.from, to: week.to }).replace('</span> – <span class="nw">', ' – ')}</p>
  </div>
</section>

<section class="guide-sec wh mn-sec" aria-labelledby="week-t">
  <div class="mn-grid">
    <h2 id="week-t">${esc(T('crumbWeek'))}</h2>
    <div>
    ${blocks.length ? blocks.join('\n    ') : `<p class="mn-empty">${esc(T('none'))}</p><p class="mn-note">${TH('lastChecked', { date: latest })}</p>`}
    ${rateNote(rate, rateRaw, ctx.mntDays, { source: true })}
    <a class="tlink" href="${LIST_ROUTE}">${esc(T('allPrograms'))} <i aria-hidden="true">→</i></a>
    </div>
  </div>
</section>

<section class="mn-band" aria-label="${esc(T('cta'))}">
  <div class="mn-in">
  ${act()}
  ${notice()}
  </div>
</section>
${tail(shell)}`;
}

/**
 * 쓸 파일 전부를 { 절대경로: 글 } 로 만든다. 7일 전 판을 못 읽는 등 하나라도 막히면 던진다(아무것도 쓰지 않는다).
 * @returns {Promise<{ files: Map, routes: string[], missing: string[], noteOnly: string[], week }>}
 */
async function render(opts = {}) {
  const root = opts.root || ROOT;
  const dataRel = opts.dataRel || DATA_REL;
  const outDir = opts.outDir || OUT_DIR;
  const assetDir = opts.assetDir || ASSET_DIR;
  const built = opts.date || kstDay(Date.now());
  if (!isDay(built)) fail(`짓는 날 꼴이 아닙니다: ${built}`);
  const { data, core, i18n } = await loadModules({ root, dataRel, checkApp: opts.checkApp });
  const programs = (data.PROGRAMS || []).filter((p) => p && p.example === false);
  const { ok: all, missing } = pairNames(programs, opts.namesFile);
  const rateRaw = data.MNT_RATE;
  const rate = data.mntRateAt(rateRaw, new Date(`${built}T03:00:00Z`));
  const shell = loadShell(opts.shellFile);
  const assets = { font: asset(FONT, assetDir), action: asset(ACTION_JS, assetDir), share: asset(SHARE_IMAGE, assetDir) };
  const fmt = makeFmt({ core, i18n, rate });
  const ctx = { fmt, rate, rateRaw, shell, assets, built, mntDays: data.MNT_STALE_DAYS };
  const week = await weekChanges({ root, dataRel, buildDate: built, now: data, base: opts.base || null, head: opts.head || 'HEAD' });
  const files = new Map();
  files.set(path.join(outDir, 'index.html'), listPage(all, ctx));
  for (const x of all) files.set(path.join(outDir, x.p.id, 'index.html'), coursePage(x, all, ctx));
  files.set(path.join(outDir, WEEK_ID, 'index.html'), weekPage(all, week, ctx));
  const routes = [LIST_ROUTE, ...all.map((x) => routeOf(x.p.id)), WEEK_ROUTE];
  const noteOnly = week.programs.filter((c) => c.noteOnly && all.some((x) => x.p.id === c.id)).map((c) => c.id);
  return { files, routes, missing, noteOnly, week, built };
}

/** 지은 이번 주 쪽에 남은 짓는 날과 기준 커밋 */
function recorded(outDir = OUT_DIR) {
  const f = path.join(outDir, WEEK_ID, 'index.html');
  if (!fs.existsSync(f)) return null;
  const html = fs.readFileSync(f, 'utf8');
  const built = html.match(/<main id="main" data-built="(\d{4}-\d{2}-\d{2})"/);
  const base = html.match(/ data-base="([0-9a-f]{40})"/);
  return built && base ? { date: built[1], base: base[1] } : { date: null, base: null };
}

function existingPages(outDir = OUT_DIR) {
  if (!fs.existsSync(outDir)) return [];
  const found = [];
  for (const d of fs.readdirSync(outDir, { withFileTypes: true })) {
    if (d.isDirectory()) { if (d.name !== 'assets') found.push(path.join(outDir, d.name, 'index.html')); }
    else found.push(path.join(outDir, d.name));
  }
  return found;
}

/** 검문 파일: 한국어 원문 블록 / --- / 몽골어 블록(번호를 맞춘다) */
function checkFileText(namesFile = NAMES) {
  const names = JSON.parse(fs.readFileSync(namesFile, 'utf8')).programs;
  const pairs = [];
  for (const [id, n] of Object.entries(names)) for (const f of ['name', 'place', 'source', 'feeSource', 'costBasis']) if (n[f]) pairs.push([`${id}.${f}`, n[f]]);
  for (const [k, v] of Object.entries(TEXT)) pairs.push([k, v]);
  const ko = pairs.map(([, v], i) => `${i + 1}. ${v.ko}`);
  const mn = pairs.map(([, v], i) => `${i + 1}. ${v.mn}`);
  return `${ko.join('\n')}\n---\n${mn.join('\n')}\n`;
}

const builtOf = (html) => (String(html).match(/<main id="main" data-built="(\d{4}-\d{2}-\d{2})"/) || [])[1] || null;
const sameText = (html) => String(html).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

/**
 * 저장소 판과 라이브 판을 대 본다. pages는 [{ route, local, live }]이고 live가 null이면 못 읽은 쪽이다.
 * 응답 시각(Last-Modified)은 다른 쪽을 공개해도 바뀌므로 보지 않고 본문만 견준다(12-18~20에 공개가 사흘 밀린 것을 놓친 까닭).
 */
function liveState(pages) {
  const unread = pages.filter((p) => p.live === null || !builtOf(p.live));
  const differ = pages.filter((p) => !unread.includes(p) && sameText(p.live) !== sameText(p.local));
  const newer = differ.filter((p) => builtOf(p.live) > builtOf(p.local));
  const state = !pages.length || unread.length ? '못읽음' : newer.length ? '라이브가새것' : differ.length ? '밀림' : '같음';
  return { state, code: { 같음: 0, 밀림: 3, 못읽음: 4, 라이브가새것: 5 }[state], unread, differ, newer };
}

/** 라이브 본문 한 쪽. 없는 쪽(404)도 아직 공개하지 않은 것이지만, 이 폴더는 이미 공개돼 있으니 못 읽은 것으로 알린다 */
async function fetchLive(route, { get = fetch, site = SITE, tries = 2, timeoutMs = 15000 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await get(`${site}${route}?t=${Date.now()}`, { signal: AbortSignal.timeout(timeoutMs), headers: { 'cache-control': 'no-cache' } });
      if (res.ok) return await res.text();
    } catch { /* 한 번 더 읽는다 */ }
  }
  return null;
}

async function checkLive({ outDir = OUT_DIR, ...net } = {}) {
  const pages = await Promise.all(existingPages(outDir).map(async (f) => {
    const dir = path.relative(outDir, path.dirname(f)).replace(/\\/g, '/');
    const route = dir ? `${LIST_ROUTE}${dir}/` : LIST_ROUTE;
    return { route, local: fs.readFileSync(f, 'utf8'), live: await fetchLive(route, net) };
  }));
  return { ...liveState(pages), pages };
}

async function main(argv) {
  if (argv.includes('--라이브')) {
    const r = await checkLive();
    const days = (key) => [...new Set(r.pages.map((p) => (p[key] === null ? '못 읽음' : builtOf(p[key]) || '날짜 없음')))].sort().join(', ');
    const line = `저장소 판 ${days('local')} · 라이브 판 ${days('live')}`;
    if (r.state === '같음') console.log(`몽골어 유학 쪽 ${r.pages.length}개가 라이브와 같습니다(${line}).`);
    else if (r.state === '밀림') console.log(`몽골어 유학 쪽 공개 밀림 ${r.differ.length}개(${line}). 이 폴더를 공개하세요.`);
    else if (r.state === '라이브가새것') console.log(`라이브가 더 새 판입니다(${line}). 이 사본으로 올리지 마세요.`);
    else console.log(`라이브를 읽지 못했습니다 ${r.unread.length}개(${line}). 공개가 밀렸는지 알 수 없습니다.`);
    for (const p of r.state === '못읽음' ? r.unread : r.differ) console.log('  ' + p.route);
    process.exitCode = r.code;
    return;
  }
  const at = argv.indexOf('--날짜');
  const date = at >= 0 ? argv[at + 1] : undefined;
  if (argv.includes('--검문파일')) {
    fs.writeFileSync(CHECK_FILE, checkFileText());
    console.log(`검문 파일을 ${path.relative(ROOT, CHECK_FILE)}에 썼습니다. node tools/몽골어대조.js --파일 ${path.relative(ROOT, CHECK_FILE).replace(/\\/g, '/')} --구독`);
    return;
  }
  if (argv.includes('--check')) {
    const rec = recorded();
    const r = await render({ date: date || rec?.date || undefined, base: rec?.base || undefined });
    const bad = [];
    for (const [f, text] of r.files) {
      const now = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : null;
      if (now !== text) bad.push(path.relative(ROOT, f) + (now === null ? ' (없음)' : ' (다름)'));
    }
    for (const f of existingPages()) if (!r.files.has(f)) bad.push(path.relative(ROOT, f) + ' (자료에 없는 쪽)');
    if (bad.length) {
      console.error(`몽골어 유학 쪽이 자료와 다릅니다 ${bad.length}건. node tools/build-path-mn-pages.js로 다시 지으세요.`);
      for (const b of bad.slice(0, 20)) console.error('  ' + b);
      process.exit(1);
    }
    console.log(`몽골어 유학 쪽 ${r.files.size}개가 자료와 같습니다(지은 날 ${r.built}).`);
    return;
  }
  const r = await render({ date });
  for (const id of r.missing) console.warn(`몽골어 이름 없음: ${id}`);
  for (const id of r.noteOnly) console.log(`안내 글만 바뀐 과정: ${id}`);
  for (const f of existingPages()) if (!r.files.has(f)) fs.rmSync(path.dirname(f) === OUT_DIR ? f : path.dirname(f), { recursive: true, force: true });
  for (const [f, text] of r.files) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  console.log(`몽골어 유학 쪽 ${r.files.size}개를 ${path.relative(ROOT, OUT_DIR)}에 지었습니다(지은 날 ${r.built}, 7일 전 기준 ${r.week.base.slice(0, 10)} ${r.week.baseDate}).`);
}

module.exports = { TEXT, LIST_ROUTE, WEEK_ROUTE, OUT_DIR, ASSET_DIR, SHARE_IMAGE, CHECK_FILE, NAMES, CHECK_URL, routeOf, render, recorded, existingPages, liveState, fetchLive, checkLive, checkFileText, pairNames, loadShell, fieldText, FIELDS };

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
