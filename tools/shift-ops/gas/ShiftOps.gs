/**
 * SYNK SHIFT 출강 운영 자동화 (Google Apps Script)
 *
 * 쓰는 법은 같은 폴더의 README.md에 있습니다.
 *  1) 구글 시트에서 [확장 프로그램] → [Apps Script]를 열고 이 파일 내용을 그대로 붙여 넣습니다.
 *  2) setupShiftOps()를 한 번 실행합니다(시트 4장과 구글 폼 3개를 만듭니다).
 *  3) installDailyTrigger()를 한 번 실행합니다(매일 오전 9시 한국 시간).
 *  4) 처음에는 SEND_MODE = 'DRAFT'라 메일이 Gmail 임시보관함에만 쌓입니다.
 *     내용을 확인한 뒤에만 'SEND'로 바꿉니다.
 *
 * 지키는 것: 바깥 주소를 부르는 기능을 쓰지 않습니다. 상태가 「확정」이면 네 단계를, 「완료」면 수업 뒤
 * 두 단계(D+1, D+14)만 처리하고 「문의」 · 「취소」는 건너뜁니다. 보낸 단계는 sent_* 칸에
 * 「초안(강의일) 시각」 또는 「보냄(강의일) 시각」을 적고, 스크립트 속성에도 같은 기록을 남겨
 * 시트 기록이 실패해도 다시 보내지 않습니다. 한 줄의 오류와 확인할 일은 상태메모 칸에 모아 남깁니다.
 *
 * 단일 상태 규칙: 새 메일(또는 새 초안)은 발송 칸이 완전히 비어 있을 때만 만듭니다.
 *  - 같은 강의일의 「보냄(강의일)」만 끝난 단계입니다(직접 보냈다면 운영자도 「보냄(2027-03-02)」처럼 강의일을 적습니다).
 *    날짜 없는 「보냄」은 강의일이 바뀌어도 조용히 끝난 것으로 잡히지 않도록 확인필요로 알립니다.
 *  - SEND로 바꾼 뒤 「초안(강의일)」 칸은, 저장해 둔 초안이 아직 있고 받는 사람 · 과정 · 강의일 · 기관 · 대상 · 인원이
 *    그대로이며 초안의 받는 사람이 그 주소 하나뿐일 때만 운영자가 고친 그 초안을 보냅니다.
 *    그 밖의 값이 있으면 절대 새로 보내지 않고 상태메모에 「확인필요」를 남깁니다.
 *  - 보낼 기간이 지난 빈 칸은 「기한지남(강의일)」로 적고, 이미 차 있는 칸은 덮어쓰지 않습니다.
 *  - 한 줄의 단계를 모두 처리하고 남길 메모가 없으면, 예전에 남긴 「확인필요」 · 「초안」 · 「오류」 메모를 지웁니다.
 * 메일 제목과 첫 문장은 「내일」 · 「어제」 대신 강의일(절대 날짜)로 써서 언제 보내도 틀리지 않습니다.
 * 같은 일정ID가 두 줄이면 어느 줄도 보내지 않습니다.
 */

var SEND_MODE = 'DRAFT'; // 'DRAFT' = 임시보관함에만 쌓기(기본), 'SEND' = 실제로 보내기
var SENDER_NAME = 'SYNK SHIFT 양유호';
var TIMEZONE = 'Asia/Seoul';
var LINK_LECTURES = 'https://synk.im/shift/lectures/';
var LINK_ONE_TASK = 'https://synk.im/shift/ai-one-task/';

var SHEET_SCHEDULE = '일정';
var SHEET_INTAKE = '사전점검_응답';
var SHEET_REVIEW = '직후후기_응답';
var SHEET_D14 = 'D14적용도_응답';

var SCHEDULE_HEADERS = ['상태', '기관', '담당자', '담당자_이메일', '과정', '대상', '시간', '인원', '강의일', '메모',
  'sent_d7', 'sent_d1', 'sent_d1_followup', 'sent_d14', '일정ID', '상태메모'];
var REF_COL = 18; // R열부터 참고 영역(폼 주소와 응답 시트 이름)

// from~to: 강의일 기준 보낼 수 있는 날(포함). 9시 트리거가 하루 이틀 빠져도 창 안이면 따라잡는다.
var STAGES = [
  { stage: 'D-7', from: -7, to: -2, column: 'sent_d7', afterClass: false },
  { stage: 'D-1', from: -1, to: 0, column: 'sent_d1', afterClass: false },
  { stage: 'D+1', from: 1, to: 7, column: 'sent_d1_followup', afterClass: true },
  { stage: 'D+14', from: 14, to: 28, column: 'sent_d14', afterClass: true }
];

// <SHIFT_LECTURES:BEGIN> data.mjs에서 만든 칸입니다. 손으로 고치지 마세요.
var SHIFT_LECTURES = {
  "talk": {
    "name": "1번 「비개발자가 AI 셋과 일하는 법」",
    "capacity": 30,
    "scalable": true,
    "studentsOnly": false,
    "hostPrepare": [
      "강사 화면을 띄울 빔 프로젝터나 큰 화면",
      "인터넷과 전원",
      "조직에서 쓸 수 있는 AI 도구인지 확인"
    ],
    "attendeePrepare": [
      "노트북이나 휴대폰",
      "로그인한 AI 계정 하나",
      "요즘 가장 번거로운 업무 한 가지"
    ],
    "boundaries": [
      "고객 개인정보, 공개 전 계약과 재무 자료, 사내 기밀은 AI에 입력하지 않습니다.",
      "회사가 허용한 AI 도구가 있으면 그 도구로 실습합니다."
    ],
    "demoBoundaries": [
      "고객 개인정보, 공개 전 계약과 재무 자료, 사내 기밀은 AI에 입력하지 않습니다.",
      "회사가 허용한 AI 도구가 있으면 그 도구로 시연합니다."
    ]
  },
  "report": {
    "name": "2번 「AI 문서와 보고서」",
    "capacity": 20,
    "scalable": false,
    "studentsOnly": false,
    "hostPrepare": [
      "강사 화면을 띄울 빔 프로젝터나 큰 화면",
      "인터넷과 전원",
      "조직에서 쓸 수 있는 AI 도구인지 확인"
    ],
    "attendeePrepare": [
      "비어 있는 조직 보고서 양식",
      "로그인한 AI 계정 하나"
    ],
    "boundaries": [
      "고객 개인정보, 공개 전 계약과 재무 자료, 사내 기밀은 AI에 입력하지 않습니다.",
      "실제 업무 자료 대신 강사가 준비한 가상 자료로 실습합니다."
    ],
    "demoBoundaries": null
  },
  "automation": {
    "name": "3번 「AI 업무 자동화 입문」",
    "capacity": 12,
    "scalable": false,
    "studentsOnly": false,
    "hostPrepare": [
      "강사 화면을 띄울 빔 프로젝터나 큰 화면",
      "인터넷과 전원",
      "회사 자료를 AI와 연결해도 되는지 확인"
    ],
    "attendeePrepare": [
      "매주 반복하는 업무 세 가지",
      "로그인한 AI 계정 하나"
    ],
    "boundaries": [
      "고객 개인정보, 공개 전 계약과 재무 자료, 사내 기밀은 AI에 입력하지 않습니다.",
      "수강생이 직접 하나를 만드는 과정입니다. 자동화를 대신 구축하는 상품이 아닙니다.",
      "무료 계정에서는 휴대폰 알림이 울릴 때 사람이 한 번 실행하는 방식으로 진행합니다."
    ],
    "demoBoundaries": null
  },
  "maker": {
    "name": "4번 「코딩 없이 내 도구 만들기」",
    "capacity": 12,
    "scalable": false,
    "studentsOnly": false,
    "hostPrepare": [
      "강사 화면을 띄울 빔 프로젝터나 큰 화면",
      "인터넷과 전원",
      "조직에서 쓸 수 있는 AI 도구인지 확인"
    ],
    "attendeePrepare": [
      "노트북",
      "AI 계정 하나",
      "있으면 좋겠다고 생각한 작은 도구 한 가지"
    ],
    "boundaries": [
      "로그인, 결제, 개인정보 저장이 없는 한 화면 도구만 만듭니다.",
      "공유 주소는 주소를 아는 누구나 열 수 있다는 점을 먼저 안내합니다.",
      "고객 개인정보, 공개 전 계약과 재무 자료, 사내 기밀은 AI에 입력하지 않습니다."
    ],
    "demoBoundaries": null
  },
  "video": {
    "name": "5번 「AI 영상, 싸 보이지 않게」",
    "capacity": 8,
    "scalable": false,
    "studentsOnly": false,
    "hostPrepare": [
      "강사 화면을 띄울 빔 프로젝터나 큰 화면",
      "인터넷과 전원"
    ],
    "attendeePrepare": [
      "수업 안내에 적힌 계정 하나",
      "광고할 내 가게나 제품 한 가지",
      "수업 전날과 당일 아침에는 무료 영상 제작 횟수를 쓰지 않기"
    ],
    "boundaries": [
      "AI 인물이 나오는 광고에는 「가상인물」을 표시합니다.",
      "꾸민 후기를 만들지 않습니다.",
      "다른 사람의 얼굴 사진과 상표를 쓰지 않습니다."
    ],
    "demoBoundaries": null
  },
  "promo": {
    "name": "6번 「AI로 가게 홍보물 한 벌」",
    "capacity": 20,
    "scalable": false,
    "studentsOnly": false,
    "hostPrepare": [
      "강사 화면을 띄울 빔 프로젝터나 큰 화면",
      "인터넷과 전원"
    ],
    "attendeePrepare": [
      "휴대폰",
      "가게 사진 다섯 장",
      "대표 메뉴나 상품의 이름과 가격"
    ],
    "boundaries": [
      "AI를 활용한 이미지와 인물에는 표시를 남깁니다.",
      "실제로 받지 않은 후기를 만들지 않습니다.",
      "손님 얼굴이 찍힌 사진과 리뷰 작성자 이름은 AI에 입력하지 않습니다."
    ],
    "demoBoundaries": null
  },
  "literacy": {
    "name": "7번 「AI 리터러시와 진로」",
    "capacity": null,
    "scalable": true,
    "studentsOnly": false,
    "hostPrepare": [
      "인쇄한 활동지나 점검표",
      "강사 화면을 띄울 빔 프로젝터나 큰 화면"
    ],
    "attendeePrepare": [],
    "boundaries": [
      "학생 계정 없이 강사 화면과 종이 활동지로 진행합니다.",
      "만 14세 미만이고 학교 계정이 없으면 학생이 AI를 직접 쓰지 않습니다.",
      "학교 수업 뒤 질문은 담당 교사를 통해서만 받습니다."
    ],
    "demoBoundaries": null
  },
  "pilot": {
    "name": "「중고등 직접 창작 90분」",
    "capacity": 8,
    "scalable": false,
    "studentsOnly": true,
    "hostPrepare": [
      "학교 관리 계정 또는 나이 조건을 확인한 계정",
      "학교에서 쓸 수 있는 기기와 인터넷"
    ],
    "attendeePrepare": [],
    "boundaries": [
      "학교 계정과 나이 조건을 수업 전에 확인합니다.",
      "얼굴 사진이나 개인정보를 입력하지 않습니다."
    ],
    "demoBoundaries": null
  }
};
// <SHIFT_LECTURES:END>

/* ── 설치 ─────────────────────────────────────────────────────────── */

function setupShiftOps() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();

  var schedule = ss.getSheetByName(SHEET_SCHEDULE) || ss.insertSheet(SHEET_SCHEDULE);
  if (schedule.getLastRow() === 0) {
    schedule.getRange(1, 1, 1, SCHEDULE_HEADERS.length).setValues([SCHEDULE_HEADERS]).setFontWeight('bold');
    schedule.setFrozenRows(1);
    var statusRule = SpreadsheetApp.newDataValidation().requireValueInList(['문의', '확정', '취소', '완료'], true).build();
    schedule.getRange(2, 1, 500, 1).setDataValidation(statusRule);
    schedule.getRange(2, 5, 500, 1).setNote('과정 id: ' + Object.keys(SHIFT_LECTURES).join(', '));
    schedule.getRange(2, 9, 500, 1).setNumberFormat('yyyy-mm-dd');
  } else {
    ensureScheduleColumns_(schedule);
  }

  var forms = [
    { key: 'intake', sheet: SHEET_INTAKE, title: '사전 환경 점검', build: buildIntakeForm_ },
    { key: 'review', sheet: SHEET_REVIEW, title: '수업 직후 3문항 후기', build: buildReviewForm_ },
    { key: 'followup', sheet: SHEET_D14, title: '2주 뒤 현업 적용도 체크', build: buildFollowupForm_ }
  ];
  var urls = {};
  var sheetNames = {};
  forms.forEach(function (f) {
    var formId = props.getProperty('form_' + f.key);
    var form = null;
    if (formId) {
      try { form = FormApp.openById(formId); } catch (e) { form = null; }
    }
    if (!form) {
      form = FormApp.create('SYNK SHIFT ' + f.title);
      form.setCollectEmail(false);
      f.build(form);
      form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
      SpreadsheetApp.flush();
      var linked = linkResponseSheet_(ss, form, f.sheet);
      if (linked) props.setProperty('sheet_' + f.key, linked);
      props.setProperty('form_' + f.key, form.getId());
    }
    // 예전 판으로 만든 폼도 다시 설치할 때 빠진 문항(강의일 필수, 과정, 학교 계정)을 한 번만 채운다.
    ensureFormItems_(form, f.key);
    urls[f.key] = form.getPublishedUrl();
    // 운영자가 응답 시트 이름을 바꿨어도 지금 실제로 이어진 시트 이름을 적는다.
    var actual = findLinkedSheetName_(ss, form);
    if (actual) {
      sheetNames[f.key] = actual;
      props.setProperty('sheet_' + f.key, actual);
    } else {
      sheetNames[f.key] = props.getProperty('sheet_' + f.key) || f.sheet;
    }
    props.setProperty('url_' + f.key, urls[f.key]);
  });

  var ref = [
    ['참고: 폼 주소', ''],
    ['사전 환경 점검', urls.intake],
    ['수업 직후 3문항 후기', urls.review],
    ['2주 뒤 현업 적용도 체크', urls.followup],
    ['보내기 방식', SEND_MODE === 'SEND' ? '실제 발송' : '임시보관함(DRAFT)'],
    ['응답 시트: 사전 환경 점검', sheetNames.intake],
    ['응답 시트: 수업 직후 후기', sheetNames.review],
    ['응답 시트: 2주 뒤 적용도', sheetNames.followup]
  ];
  var refCol = findRefCol_(schedule);
  schedule.getRange(1, refCol, ref.length, 2).setValues(ref);
  schedule.getRange(1, refCol).setFontWeight('bold');
  return urls;
}

// 참고 표 왼쪽 열 2~8행의 라벨(setupShiftOps의 ref와 같은 순서).
var REF_LABELS = ['사전 환경 점검', '수업 직후 3문항 후기', '2주 뒤 현업 적용도 체크', '보내기 방식',
  '응답 시트: 사전 환경 점검', '응답 시트: 수업 직후 후기', '응답 시트: 2주 뒤 적용도'];
var REF_MODES = ['실제 발송', '임시보관함(DRAFT)'];

/** 참고 표 오른쪽 열 k행(2~8)에 있어도 되는 값인지: 빈칸, 폼 주소(2~4행), 보내기 방식(5행), 시트 이름(6~8행). */
function isOurRefValue_(k, v) {
  if (v === '') return true;
  if (k <= 4) return /^https?:\/\//.test(v);
  if (k === 5) return REF_MODES.indexOf(v) >= 0;
  if ([SHEET_INTAKE, SHEET_REVIEW, SHEET_D14].indexOf(v) >= 0) return true;
  try {
    var props = PropertiesService.getScriptProperties();
    if (['sheet_intake', 'sheet_review', 'sheet_followup'].some(function (p) { return props.getProperty(p) === v; })) return true;
    return !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(v);
  } catch (e) {
    return false;
  }
}

/**
 * 참고 표를 쓸 열(1부터). 1행을 끝까지 훑어 「참고: 폼 주소」인 열을 모두 본다(첫 열에서 멈추지 않는다).
 * 참고 표 높이(8행) 전체를 보고, 왼쪽 열 2~8행이 우리 라벨이거나 비어 있고 오른쪽 열 1행이 비어 있으며
 * 오른쪽 열 2~8행이 우리 값(폼 주소 · 보내기 방식 · 시트 이름)이거나 비어 있을 때만 그 자리를 다시 쓴다.
 * 없으면 맨 오른쪽에서 한 칸 띄운 곳(최소 R열)에 쓴다. 운영자가 옆이나 아래에 둔 값은 덮어쓰지 않고,
 * 몇 번을 다시 돌려도 참고 표가 오른쪽에 계속 늘어나지 않는다.
 */
function findRefCol_(sheet) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var refLen = REF_LABELS.length + 1;
  var header = sheet.getRange(1, 1, 1, width + 1).getValues()[0].map(function (h) { return String(h == null ? '' : h).trim(); });
  for (var c = 0; c < width; c++) {
    if (header[c] !== '참고: 폼 주소') continue;
    var block = sheet.getRange(1, c + 1, refLen, 2).getValues().map(function (r) {
      return [String(r[0] == null ? '' : r[0]).trim(), String(r[1] == null ? '' : r[1]).trim()];
    });
    if (block[0][1] !== '') continue;
    var ours = true;
    for (var k = 2; k <= refLen && ours; k++) {
      var label = block[k - 1][0];
      if (label !== '' && label !== REF_LABELS[k - 2]) ours = false;
      else if (!isOurRefValue_(k, block[k - 1][1])) ours = false;
    }
    if (ours) return c + 1;
  }
  return Math.max(REF_COL, sheet.getLastColumn() + 2);
}

/** 이 폼의 응답이 실제로 쌓이는 시트 이름(못 찾으면 ''). */
function findLinkedSheetName_(ss, form) {
  var id = form.getId();
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var url = typeof sheets[i].getFormUrl === 'function' ? sheets[i].getFormUrl() : '';
    if (url && url.indexOf(id) >= 0) return sheets[i].getName();
  }
  return '';
}

var FORM_DATE_TITLE = '강의일';
var FORM_COURSE_TITLE = '과정';
var FORM_SESSION_TITLE = '회차 (예: 오전반, 같은 날 여러 반일 때만)';
var FORM_SCHOOL_TITLE = '학교 관리 계정이 준비되어 있나요? (학교 수업만 해당)';
var FORM_PRIVACY_NOTE = '이름, 전화번호, 이메일과 다른 사람 이름은 적지 마세요.';

/** 과정 드롭다운 보기: 「talk · 1번 「…」」처럼 과정 id를 맨 앞에 둔다(집계 도구가 id로 맞춘다). */
function courseChoices_() {
  return Object.keys(SHIFT_LECTURES).map(function (id) { return id + ' · ' + SHIFT_LECTURES[id].name; });
}

/** 세 폼이 함께 쓰는 강의일(달력, 필수) · 과정(드롭다운) · 회차(짧은 글) 문항. */
function addSessionItems_(form) {
  form.addDateItem().setTitle(FORM_DATE_TITLE).setRequired(true);
  form.addListItem().setTitle(FORM_COURSE_TITLE).setChoiceValues(courseChoices_());
  form.addTextItem().setTitle(FORM_SESSION_TITLE);
}

/**
 * 이미 있던 폼에 빠진 문항만 채운다. 몇 번을 다시 돌려도 같은 문항을 두 번 넣지 않는다.
 * 과정 드롭다운이 있으면 보기를 지금 과정 목록으로 고친다. 예전 판의 글 문항(강의일 · 과정)은 응답 시트 열이
 * 갈라지지 않도록 지우지 않고 그대로 둔다(강의일 글 문항은 필수로만 바꾼다).
 */
function ensureFormItems_(form, key) {
  if (!form || typeof form.getItems !== 'function') return;
  var items = form.getItems() || [];
  var titles = items.map(function (it) { return String(it.getTitle ? it.getTitle() : ''); });
  var typeOf = function (it) { return typeof it.getType === 'function' ? it.getType() : null; };
  var T = FormApp.ItemType || {};
  var dateAt = -1;
  var courseAt = -1;
  for (var i = 0; i < titles.length; i++) {
    if (dateAt < 0 && titles[i].indexOf('강의일') === 0) dateAt = i;
    if (courseAt < 0 && /^과정(\s*[(（]|$)/.test(titles[i])) courseAt = i;
  }
  if (dateAt >= 0) {
    var it = items[dateAt];
    if (typeOf(it) === T.TEXT && typeof it.asTextItem === 'function') it.asTextItem().setRequired(true);
  } else {
    form.addDateItem().setTitle(FORM_DATE_TITLE).setRequired(true);
  }
  if (courseAt >= 0) {
    var ci = items[courseAt];
    if (typeOf(ci) === T.LIST && typeof ci.asListItem === 'function') ci.asListItem().setChoiceValues(courseChoices_());
  } else {
    form.addListItem().setTitle(FORM_COURSE_TITLE).setChoiceValues(courseChoices_());
  }
  if (!titles.some(function (t) { return t.indexOf('회차') === 0; })) form.addTextItem().setTitle(FORM_SESSION_TITLE);
  if (key === 'intake' && !titles.some(function (t) { return t.indexOf('학교 관리 계정') >= 0 || t.indexOf('학교 계정') >= 0; })) {
    form.addMultipleChoiceItem().setTitle(FORM_SCHOOL_TITLE).setChoiceValues(['예', '아니요', '모르겠음', '해당 없음']);
  }
}

/**
 * 폼이 만든 응답 시트를 찾아 정해 둔 이름으로 바꾼다.
 * 같은 이름의 시트가 이미 있으면, 셀이 하나도 없는 완전히 빈 시트일 때만 지운다.
 * 값이 있는 시트는 절대 지우지 않고, 새 응답 시트에 「이름_YYYYMMDD」 같은 다른 이름을 붙인다.
 * @return {string} 실제로 연결된 시트 이름(못 찾으면 '')
 */
function linkResponseSheet_(ss, form, name) {
  var id = form.getId();
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var url = sheets[i].getFormUrl();
    if (url && url.indexOf(id) >= 0) {
      var linked = sheets[i];
      if (linked.getName() === name) return name;
      var old = ss.getSheetByName(name);
      if (old && old.getLastRow() === 0 && old.getLastColumn() === 0 && !old.getFormUrl()) {
        ss.deleteSheet(old);
        old = null;
      }
      var finalName = old ? uniqueSheetName_(ss, name + '_' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd')) : name;
      linked.setName(finalName);
      return finalName;
    }
  }
  return '';
}

function uniqueSheetName_(ss, base) {
  var name = base;
  for (var n = 2; ss.getSheetByName(name); n++) name = base + '_' + n;
  return name;
}

/** 예전 판으로 만든 일정 시트에 일정ID · 상태메모 칸이 없으면 맨 오른쪽 빈 칸에 머리를 붙인다(있는 값은 건드리지 않는다). */
function ensureScheduleColumns_(sheet) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var header = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); });
  var next = width + 1;
  SCHEDULE_HEADERS.forEach(function (h) {
    if (header.indexOf(h) < 0) {
      sheet.getRange(1, next).setValue(h);
      header.push(h);
      next++;
    }
  });
}

function buildIntakeForm_(form) {
  form.setDescription('실습 예시를 우리 조직에 맞추기 위한 2분 점검입니다. ' + FORM_PRIVACY_NOTE + ' 고객 정보도 적지 마세요.');
  form.addTextItem().setTitle('기관 이름').setRequired(true);
  addSessionItems_(form);
  form.addMultipleChoiceItem().setTitle('기기').setChoiceValues(['노트북', '태블릿', '휴대폰만', '가져올 기기 없음']).setRequired(true);
  form.addMultipleChoiceItem().setTitle('AI 계정').setChoiceValues(['있음', '없음', '모르겠음']).setRequired(true);
  form.addMultipleChoiceItem().setTitle('AI 경험').setChoiceValues(['처음이에요', '가끔 써 봤어요', '업무에 자주 활용해요']).setRequired(true);
  form.addParagraphTextItem().setTitle('보안 제한 (사내에서 막힌 AI 도구나 사이트가 있나요?)');
  form.addParagraphTextItem().setTitle('가장 귀찮은 반복 업무 (개인정보 없이 한 줄로)');
  form.addParagraphTextItem().setTitle('실습 기대');
  form.addParagraphTextItem().setTitle('현장 환경 (와이파이, 전원 등)');
  form.addMultipleChoiceItem().setTitle('만 14세 미만인가요?').setChoiceValues(['아니요', '예']);
  form.addMultipleChoiceItem().setTitle(FORM_SCHOOL_TITLE).setChoiceValues(['예', '아니요', '모르겠음', '해당 없음']);
}

// 익명 공개 후기에 자유 입력 직무가 그대로 실리면 이름이 섞일 수 있어, 정해 둔 직군 가운데서만 고르게 한다.
var ROLE_PRESETS = ['경영·기획·인사·총무', '영업·마케팅·홍보', '운영·물류·CS', '재무·회계·법무', '연구·개발·IT', '교사·교육 담당', '대표·임원', '기타 직무'];

function buildReviewForm_(form) {
  form.setDescription('1분이면 됩니다. 공개 여부는 고르신 대로만 쓰고, 고르지 않으면 비공개로 둡니다. ' + FORM_PRIVACY_NOTE);
  form.addTextItem().setTitle('기관 이름').setRequired(true);
  addSessionItems_(form);
  form.addParagraphTextItem().setTitle('처음 걱정 (수업 전에 무엇이 걱정됐나요?)').setRequired(true);
  form.addParagraphTextItem().setTitle('직접 만든 결과물').setRequired(true);
  form.addParagraphTextItem().setTitle('가장 도움이 된 진행').setRequired(true);
  form.addMultipleChoiceItem().setTitle('공개 동의').setChoiceValues(['비공개', '익명 공개', '이름 공개']).setRequired(true);
  form.addTextItem().setTitle('표기 이름 (이름 공개를 고른 경우만)');
  form.addMultipleChoiceItem().setTitle('직무 (익명 공개 때 이 분류로만 표기합니다)').setChoiceValues(ROLE_PRESETS);
}

function buildFollowupForm_(form) {
  form.setDescription('수업 2주 뒤, 배운 것을 실제로 써 봤는지 1분 확인입니다. 시간 기록은 ' + LINK_ONE_TASK + ' 에서도 할 수 있습니다. ' + FORM_PRIVACY_NOTE);
  form.addTextItem().setTitle('기관 이름').setRequired(true);
  addSessionItems_(form);
  form.addTextItem().setTitle('맡긴 업무').setRequired(true);
  form.addTextItem().setTitle('전 분 (AI 쓰기 전 한 번에 걸린 분)');
  form.addTextItem().setTitle('후 분 (AI 쓴 뒤 한 번에 걸린 분)');
  form.addTextItem().setTitle('주당 횟수');
  form.addMultipleChoiceItem().setTitle('지금도 쓰나요').setChoiceValues(['예', '아니요']).setRequired(true);
  form.addParagraphTextItem().setTitle('막힌 점');
}

function installDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runDailyShiftEmails') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runDailyShiftEmails').timeBased().everyDays(1).atHour(9).inTimezone(TIMEZONE).create();
}

/* ── 매일 돌기 ────────────────────────────────────────────────────── */

function runDailyShiftEmails() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { skipped: 'locked' };
  try {
    var result = { done: 0, skipped: 0, expired: 0, errors: [], warnings: [], mode: SEND_MODE };
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_SCHEDULE);
    if (!sheet || sheet.getLastRow() < 2) return result;
    ensureScheduleColumns_(sheet);
    var props = PropertiesService.getScriptProperties();
    var urls = { intake: props.getProperty('url_intake') || '', review: props.getProperty('url_review') || '', followup: props.getProperty('url_followup') || '' };
    var today = ymdKst_(new Date());

    // 빈 일정ID를 붙인다. 처음 읽은 줄 번호에 바로 쓰지 않고, 매번 시트를 다시 읽어 내용이 같은 빈 줄을 찾아 쓴다
    // (그사이 누가 정렬하거나 줄을 끼워 넣어도 남의 줄에 ID를 붙이지 않는다).
    var first = readSchedule_(sheet);
    var pending = [];
    for (var r = 1; r < first.values.length; r++) {
      var v = first.values[r];
      var filled = ['기관', '담당자_이메일', '과정', '강의일'].some(function (h) { return cellStr_(v[first.col[h]]) !== ''; });
      if (filled && !cellStr_(v[first.col['일정ID']])) pending.push(rowSig_(v, first.col));
    }
    // 새 ID를 붙인 줄의 발송 칸이 이미 차 있으면(다른 줄을 복사한 경우) 상태메모로 알린다.
    var idNotes = {};
    pending.forEach(function (sig) {
      var cur = readSchedule_(sheet);
      for (var q = 1; q < cur.values.length; q++) {
        var cv = cur.values[q];
        if (!cellStr_(cv[cur.col['일정ID']]) && rowSig_(cv, cur.col) === sig) {
          var newId = 'S' + Utilities.formatDate(new Date(), TIMEZONE, 'yyMMdd') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
          sheet.getRange(q + 1, cur.col['일정ID'] + 1).setValue(newId);
          var copied = STAGES.some(function (st) { return cur.col[st.column] != null && cellStr_(cv[cur.col[st.column]]) !== ''; });
          if (copied && cur.col['상태메모'] != null) {
            idNotes[newId] = NEW_ID_COPY_NOTE;
            sheet.getRange(q + 1, cur.col['상태메모'] + 1).setValue(NEW_ID_COPY_NOTE);
          }
          SpreadsheetApp.flush();
          return;
        }
      }
    });

    var snap = readSchedule_(sheet);
    var col = snap.col;

    // 같은 일정ID가 두 줄 이상이면(줄을 복사한 경우) 어느 줄도 보내지 않고 각 줄에 알린다.
    var idCount = {};
    for (var c = 1; c < snap.values.length; c++) {
      var id0 = cellStr_(snap.values[c][col['일정ID']]);
      if (id0) idCount[id0] = (idCount[id0] || 0) + 1;
    }

    for (var i = 1; i < snap.values.length; i++) {
      var row = snap.values[i];
      var key = cellStr_(row[col['일정ID']]);
      if (!key) continue;
      var org = cellStr_(row[col['기관']]);
      var rowFp = rowFp_(row, col);
      if (idCount[key] > 1) {
        var dupMsg = dupIdMessage_(key);
        result.errors.push({ id: key, org: org, stage: '', error: dupMsg });
        try { writeDuplicateMemo_(sheet, key, rowFp, '오류 ' + nowText_() + ': ' + dupMsg); } catch (memoErr) { /* errors로만 남긴다 */ }
        continue;
      }
      var status = cellStr_(row[col['상태']]);
      if (status !== '확정' && status !== '완료') continue; // 문의 · 취소 · 빈 칸은 건너뜀
      try {
        var to = rowFp.to;
        if (!isEmail_(to)) throw new Error('담당자 이메일이 비었거나 형식이 맞지 않습니다: ' + to);
        var lectureId = rowFp.lectureId;
        if (!SHIFT_LECTURES[lectureId]) throw new Error('과정 id를 알 수 없습니다: ' + lectureId);
        var date = cellYmd_(row[col['강의일']]);
        if (!date) throw new Error('강의일이 비었거나 실제 날짜가 아닙니다: ' + String(row[col['강의일']]));
        // 한 줄의 네 단계에서 생긴 메모를 모아 마지막에 한 번만 쓴다(뒤 단계가 앞 단계 경고를 지우지 않는다).
        var rowNotes = idNotes[key] ? [idNotes[key]] : [];
        for (var s = 0; s < STAGES.length; s++) {
          var st = STAGES[s];
          if (status === '완료' && !st.afterClass) continue;
          if (today < addDaysYmd_(date, st.from)) continue;
          try {
            processStage_({
              sheet: sheet, props: props, result: result, rowNotes: rowNotes, st: st, key: key, org: org, to: to,
              lectureId: lectureId, date: date, today: today, rowFp: rowFp, urls: urls,
              mark: cellStr_(row[col[st.column]]),
              info: { org: org, contact: cellStr_(row[col['담당자']]), lectureId: lectureId, date: date, audience: cellStr_(row[col['대상']]), people: Number(row[col['인원']]) || null }
            });
          } catch (stageErr) {
            var stageMsg = stageErr && stageErr.message ? stageErr.message : String(stageErr);
            result.errors.push({ id: key, org: org, stage: st.stage, error: stageMsg });
            rowNotes.push('오류 ' + nowText_() + ' ' + st.stage + ': ' + stageMsg);
          }
        }
        if (rowNotes.length) {
          try { writeByKey_(sheet, key, '상태메모', rowNotes.join(' / '), rowFp); } catch (noteErr) { /* errors · 반환값으로만 남긴다 */ }
        } else if (col['상태메모'] != null && isStaleMemo_(cellStr_(row[col['상태메모']]))) {
          // 처리가 끝나 남길 메모가 없으면 묵은 경고를 지워, 막힌 줄과 끝난 줄을 시트에서 바로 가를 수 있게 한다.
          try { writeByKey_(sheet, key, '상태메모', '', rowFp); } catch (clearErr) { /* 다음 실행에서 다시 지운다 */ }
        }
      } catch (rowErr) {
        recordError_(sheet, result, key, org, '', rowErr, rowFp);
      }
    }
    return result;
  } finally {
    lock.releaseLock();
  }
}

function readSchedule_(sheet) {
  var values = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(sheet.getLastColumn(), SCHEDULE_HEADERS.length)).getValues();
  var col = {};
  values[0].forEach(function (h, i) { var k = String(h).trim(); if (k && col[k] == null) col[k] = i; });
  return { values: values, col: col };
}

function cellStr_(v) { return String(v == null ? '' : v).trim(); }

/** 강의일 칸 비교용 글자(날짜 객체도 같은 날이면 같은 글자). */
function dateKey_(v) { return cellYmd_(v) || cellStr_(v); }

/** 한 줄의 지문: 기관, 담당자 이메일, 과정, 강의일. 기록하기 직전 이 줄이 아직 같은 강의인지 확인하는 데 쓴다. */
function rowFp_(row, col) {
  return { org: cellStr_(row[col['기관']]), to: cellStr_(row[col['담당자_이메일']]), lectureId: cellStr_(row[col['과정']]), date: dateKey_(row[col['강의일']]) };
}

function rowMatchesFp_(row, col, fp) {
  var cur = rowFp_(row, col);
  return cur.org === fp.org && cur.to === fp.to && cur.lectureId === fp.lectureId && cur.date === fp.date;
}

/** 일정ID를 붙일 빈 줄을 다시 찾기 위한 내용 표시. */
function rowSig_(row, col) {
  return ['상태', '기관', '담당자', '담당자_이메일', '과정'].map(function (h) { return cellStr_(row[col[h]]); }).join('\u0001') + '\u0001' + dateKey_(row[col['강의일']]);
}

/**
 * 일정ID로 줄을 다시 찾아 칸에 쓴다. 못 찾거나 같은 ID가 두 줄 이상이거나,
 * 지문(expectedFp)이 달라졌으면(줄이 바뀌었으면) 쓰지 않고 오류를 낸다.
 */
function writeByKey_(sheet, key, header, value, expectedFp) {
  var snap = readSchedule_(sheet);
  var c = snap.col[header];
  var k = snap.col['일정ID'];
  if (c == null || k == null) throw new Error('일정 시트에 ' + header + ' 칸이 없습니다.');
  var hits = [];
  for (var r = 1; r < snap.values.length; r++) {
    if (cellStr_(snap.values[r][k]) === key) hits.push(r);
  }
  if (!hits.length) throw new Error('일정ID ' + key + ' 줄을 찾지 못했습니다.');
  if (hits.length > 1) throw new Error(dupIdMessage_(key));
  if (expectedFp && !rowMatchesFp_(snap.values[hits[0]], snap.col, expectedFp)) {
    throw new Error('일정ID ' + key + ' 줄의 기관 · 이메일 · 과정 · 강의일이 실행 중에 바뀌어 기록하지 않았습니다.');
  }
  sheet.getRange(hits[0] + 1, c + 1).setValue(value);
  return hits[0] + 1;
}

/** 겹친 일정ID 줄마다(지문이 맞는 줄에) 상태메모를 적는다. 첫 줄 하나만 덮어쓰지 않는다. */
function writeDuplicateMemo_(sheet, key, fp, memo) {
  var snap = readSchedule_(sheet);
  var c = snap.col['상태메모'];
  var k = snap.col['일정ID'];
  if (c == null || k == null) return 0;
  var n = 0;
  for (var r = 1; r < snap.values.length; r++) {
    var row = snap.values[r];
    if (cellStr_(row[k]) === key && rowMatchesFp_(row, snap.col, fp)) {
      sheet.getRange(r + 1, c + 1).setValue(memo);
      n++;
    }
  }
  return n;
}

function nowText_() { return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm'); }

function recordError_(sheet, result, key, org, stage, err, fp) {
  var msg = err && err.message ? err.message : String(err);
  result.errors.push({ id: key, org: org, stage: stage, error: msg });
  try {
    writeByKey_(sheet, key, '상태메모', '오류 ' + nowText_() + (stage ? ' ' + stage : '') + ': ' + msg, fp);
  } catch (e) { /* 메모도 못 쓰면 반환값의 errors로만 남긴다 */ }
}

/** 오늘이 이 단계의 보낼 창 안인지. */
function inWindow_(st, date, today) {
  return today >= addDaysYmd_(date, st.from) && today <= addDaysYmd_(date, st.to);
}

var NEW_ID_COPY_NOTE = '새 일정ID 부여됨: 기존 줄을 복사했다면 발송 기록(sent_*) 칸도 비워 주세요.';

/** 처리가 끝난 줄에서 지워도 되는 묵은 경고인지(확인필요 · 초안 확인필요 · 오류). */
function isStaleMemo_(memo) {
  return /^(확인필요|초안|오류)/.test(String(memo || ''));
}

function dupIdMessage_(key) {
  return '일정ID가 겹칩니다(' + key + '). 복사한 줄의 일정ID와 발송 기록(sent_*) 칸을 함께 비우고 다시 실행하세요.';
}

/**
 * 이미 끝난 단계인지. 같은 강의일의 「보냄(강의일)」(스크립트 기록이든 운영자가 직접 적었든)만 끝난 것이고,
 * DRAFT 모드에서는 같은 강의일의 「초안(강의일)」도 끝난 것으로 본다. 날짜 없는 「보냄」은 끝난 것으로 보지 않는다
 * (강의일을 옮겨도 조용히 완료로 잡히지 않고, 칸이 차 있으니 새로 보내지도 않고 확인필요로 드러난다).
 */
function alreadyDone_(mark, date) {
  if (!mark) return false;
  if (mark.indexOf('보냄(' + date + ')') === 0) return true;
  if (SEND_MODE !== 'SEND' && mark.indexOf('초안(' + date + ')') === 0) return true;
  return false;
}

function markText_(date) {
  return (SEND_MODE === 'SEND' ? '보냄(' : '초안(') + date + ') ' + nowText_();
}

/**
 * 한 단계를 처리한다(단일 상태 규칙).
 * 1) 끝난 단계 → 건너뜀. 2) 속성에 보낸 기록이 있으면(시트 기록만 실패) → 기록만 채움.
 *    SEND 모드는 SEND 기록만 본다. 시트 칸이 비었고 SEND 기록도 없으면 운영자가 칸을 비워 새로 보내려는 것이므로
 *    예전 DRAFT 기록을 칸 값으로 되살리지 않는다. DRAFT 모드는 DRAFT · SEND 기록을 모두 보고 초안 중복만 막는다.
 * 3) 기간이 지났으면 빈 칸에만 「기한지남(강의일)」. 4) 빈 칸 → 새 메일 또는 새 초안.
 * 5) 칸이 차 있으면 SEND 모드의 「초안(강의일)」이 저장해 둔 초안과 받는 사람 · 과정 · 강의일 · 기관 · 대상 · 인원까지
 *    맞고 초안의 받는 사람이 그 주소 하나뿐일 때만 그 초안을 보낸다. 그 밖에는 절대 새로 보내지 않고 「확인필요」 메모를 남긴다.
 */
function processStage_(c) {
  var st = c.st;
  var mark = c.mark;
  var result = c.result;
  var date = c.date;
  var sentKey = 'sent:' + c.key + ':' + st.stage + ':' + date + ':' + SEND_MODE;
  var draftPropKey = 'draft:' + c.key + ':' + st.stage;
  if (alreadyDone_(mark, date)) { result.skipped++; return; }
  var prior = c.props.getProperty(sentKey) || (SEND_MODE === 'DRAFT' ? c.props.getProperty('sent:' + c.key + ':' + st.stage + ':' + date + ':SEND') : null);
  if (prior) {
    // 보낸 뒤 시트 기록만 실패했던 단계: 다시 보내지 않고 기록만 채운다.
    writeByKey_(c.sheet, c.key, st.column, prior, c.rowFp);
    result.skipped++;
    return;
  }
  if (c.today > addDaysYmd_(date, st.to)) {
    var expiredMark = '기한지남(' + date + ')';
    if (mark === '') {
      writeByKey_(c.sheet, c.key, st.column, expiredMark, c.rowFp);
      c.rowNotes.push('기한지남(미발송): ' + st.stage + ' (' + date + ')');
      result.expired++;
    } else if (mark.indexOf(expiredMark) === 0) {
      result.skipped++;
    } else if (mark.indexOf('초안(') === 0) {
      // 초안이 적힌 칸은 덮어쓰지 않는다. 운영자가 Gmail에서 직접 보냈을 수도 있다.
      c.rowNotes.push('초안 확인필요(기간지남): ' + st.stage + ' (' + date + ') — 직접 보냈다면 보냄(' + date + ')으로 바꿔 주세요');
      result.skipped++;
    } else {
      // 예전 형식 「보냄 2027-03-01」 · 날짜 없는 「보냄」 등: 실제로 보낸 단계일 수 있어 「초안 미발송」으로 적지 않는다.
      c.rowNotes.push('확인필요(기간지남): ' + st.stage + ' (' + date + ') — 기존 기록(' + mark + ')');
      result.skipped++;
    }
    return;
  }
  if (mark === '') {
    var mail = buildEmail_(st.stage, c.info, c.urls);
    if (SEND_MODE === 'SEND') {
      GmailApp.sendEmail(c.to, mail.subject, mail.text, { htmlBody: mail.html, name: SENDER_NAME });
      // 칸을 비워 새로 보냈으니 예전 초안 기록은 쓸모가 없다(다음에 옛 초안을 보내지 않게 지운다).
      try { c.props.deleteProperty(draftPropKey); } catch (e0) { /* 다음 실행에서 정리 */ }
    } else {
      var draft = GmailApp.createDraft(c.to, mail.subject, mail.text, { htmlBody: mail.html, name: SENDER_NAME });
      if (draft && typeof draft.getId === 'function') {
        try {
          c.props.setProperty(draftPropKey, JSON.stringify(draftMetaOf_(c, draft.getId())));
        } catch (e) { /* 초안 기록이 없으면 SEND 때 보내지 않고 확인필요로 멈춘다 */ }
      }
    }
    recordDone_(c, sentKey);
    return;
  }
  if (SEND_MODE === 'SEND' && mark.indexOf('초안(' + date + ')') === 0) {
    var meta = readDraftMeta_(c.props, draftPropKey);
    var existing = null;
    if (meta && meta.draftId && draftMetaMatches_(meta, draftMetaOf_(c, meta.draftId))) {
      try { existing = GmailApp.getDraft(meta.draftId); } catch (e2) { existing = null; }
    }
    if (existing && draftHasRecipient_(existing, c.to)) {
      existing.send();
      try { c.props.deleteProperty(draftPropKey); } catch (e3) { /* 다음 실행에서 정리 */ }
      recordDone_(c, sentKey);
      return;
    }
  }
  c.rowNotes.push('확인필요(' + st.stage + '): 기존 기록(' + mark + ')이 있으나 보낼 초안과 맞지 않아 건너뛰었습니다. 직접 보냈다면 칸에 「보냄(' + date + ')」을 적고, 새로 보내려면 칸을 비워 주세요.');
  result.skipped++;
}

/** 보낸(또는 초안을 만든) 기록을 속성과 시트에 남긴다. 속성 저장이 실패해도 시트 기록은 반드시 한다. */
function recordDone_(c, sentKey) {
  var stamp = markText_(c.date);
  try {
    c.props.setProperty(sentKey, stamp);
  } catch (propErr) {
    c.result.warnings.push({ id: c.key, org: c.org, stage: c.st.stage, warning: '보낸 기록을 스크립트 속성에 남기지 못했습니다: ' + (propErr && propErr.message ? propErr.message : String(propErr)) });
  }
  writeByKey_(c.sheet, c.key, c.st.column, stamp, c.rowFp);
  c.result.done++;
}

/** 초안을 만들 때 기억하는 이 줄의 내용. SEND 때 지금 줄과 하나라도 다르면 옛 초안을 보내지 않는다. */
function draftMetaOf_(c, draftId) {
  return {
    draftId: draftId, to: c.to, lectureId: c.lectureId, date: c.date,
    org: c.info.org || '', audience: c.info.audience || '', people: c.info.people == null ? null : c.info.people
  };
}

/** 저장한 초안 기록과 지금 줄이 받는 사람 · 과정 · 강의일 · 기관 · 대상 · 인원까지 모두 같은지. 예전 판 기록(칸 없음)은 다르다고 본다. */
function draftMetaMatches_(meta, cur) {
  return normEmail_(meta.to) === normEmail_(cur.to) && meta.lectureId === cur.lectureId && meta.date === cur.date &&
    meta.org === cur.org && meta.audience === cur.audience && meta.people === cur.people;
}

/** 저장해 둔 초안 기록({ draftId, to, lectureId, date, org, audience, people }). 예전 판 값이나 JSON이 아니면 null. */
function readDraftMeta_(props, k) {
  var raw = null;
  try { raw = props.getProperty(k); } catch (e) { return null; }
  if (!raw) return null;
  try {
    var meta = JSON.parse(raw);
    return meta && typeof meta === 'object' ? meta : null;
  } catch (e2) {
    return null;
  }
}

function normEmail_(s) { return String(s == null ? '' : s).trim().toLowerCase(); }

/** 「담당 <a@x.com>, b@x.com」 같은 주소 목록에서 주소만 소문자로 뽑는다. */
function extractEmails_(raw) {
  return String(raw == null ? '' : raw).split(/[,;]/).map(function (part) {
    var m = /<([^<>]+)>/.exec(part);
    return normEmail_(m ? m[1] : part);
  }).filter(function (x) { return x !== ''; });
}

/**
 * 초안의 받는 사람이 to 하나뿐이고 참조 · 숨은 참조가 비어 있는지. 다른 주소가 섞였거나
 * 확인할 수 없거나 오류면 false(보내지 않고 확인필요로 멈춘다).
 */
function draftHasRecipient_(draft, to) {
  try {
    var msg = draft.getMessage();
    var want = normEmail_(to);
    if (!want) return false;
    var toList = extractEmails_(msg.getTo());
    if (toList.length !== 1 || toList[0] !== want) return false;
    if (typeof msg.getCc === 'function' && extractEmails_(msg.getCc()).length) return false;
    if (typeof msg.getBcc === 'function' && extractEmails_(msg.getBcc()).length) return false;
    return true;
  } catch (e) {
    return false;
  }
}

/* ── 메일 글 (tools/shift-ops/lib/lifecycle.mjs와 같은 뼈대) ─────────── */

// lifecycle.mjs의 같은 이름 상수와 글자까지 같아야 한다(시험이 대조한다).
var SCHOOL_D1_DIRECT = '학생은 학교 관리 계정이나 나이 조건을 확인한 계정으로 직접 실습합니다(주최 측 확인에 적힌 계정과 기기). 만 14세 미만 학생은 AI를 직접 쓰지 않고 강사 시연과 활동지로 함께합니다.';
var SCHOOL_D1_NO_ACCOUNT = '학생은 개인 계정 없이 강사 화면과 활동지로 진행합니다. 만 14세 미만 학생은 AI를 직접 쓰지 않습니다.';

/**
 * 제목과 첫 문장은 「내일」 · 「어제」 · 「일주일 전」 같은 말 없이 강의일(절대 날짜)로 쓴다.
 * 전날 만든 초안을 다음 날 보내도, 운영자가 Gmail에서 직접 보내도 날짜 표현이 틀리지 않는다.
 * 제목과 첫 문장은 lifecycle.mjs와 글자까지 같다(시험이 대조한다).
 */
function buildEmail_(stage, info, urls) {
  var l = SHIFT_LECTURES[info.lectureId];
  urls = urls || {};
  var lead;
  var school = info.audience === 'school' || l.studentsOnly;
  var demo = !!(info.people && l.capacity && info.people > l.capacity && l.scalable);
  var pending = '(링크는 따로 보내 드립니다)';
  var hello = (info.org || '') + ' ' + (info.contact ? info.contact + ' 담당자님' : '교육 담당자님') + ', 안녕하세요. SYNK SHIFT입니다.';
  var facts = '과정: ' + l.name + '\n강의일: ' + info.date + (info.people ? '\n인원: ' + info.people + '명' : '') +
    (demo ? '\n' + info.people + '명이라 강사 시연으로 진행해요. 수강생 계정과 기기는 필요 없어요.' : '');
  var list = function (a) { return a.map(function (x) { return '- ' + x; }).join('\n'); };
  var bring = demo || !l.attendeePrepare.length ? '따로 준비할 것이 없습니다.' : list(l.attendeePrepare);
  var qna = school ? '학교 수업 뒤 질문은 담당 교사를 통해서만 받습니다.' : '수업 뒤 30일 동안 메일로 질문을 받습니다(수업 내용 범위 안에서 답합니다).';
  var sign = SENDER_NAME + '\n' + LINK_LECTURES;
  var boundaries = demo && l.demoBoundaries ? l.demoBoundaries : l.boundaries;
  var parts;
  var subject;
  if (stage === 'D-7') {
    subject = '[SYNK SHIFT] ' + info.org + ' ' + info.date + ' ' + l.name + ' 사전 안내와 환경 점검 부탁';
    lead = info.date + ' 수업 준비를 위해 미리 확인할 것을 정리해 보내 드립니다.';
    parts = [hello, lead, facts,
      '주최 측에서 준비해 주실 것\n' + list(l.hostPrepare),
      '수강생께 전해 주실 사전 환경 점검(2분)\n' + (urls.intake || pending) + '\n이름과 연락처는 묻지 않습니다.',
      '수업에서 지키는 선\n' + list(boundaries),
      '사내에서 막힌 AI 도구가 있거나 보안 기준이 있으면 회신으로 알려 주세요.', sign];
  } else if (stage === 'D-1') {
    subject = '[SYNK SHIFT] ' + info.date + ' ' + l.name + ' 수업 준비물 안내';
    lead = info.date + ' 수업 전에 마지막으로 확인할 것입니다.';
    parts = [hello, lead, facts,
      '수강생께 전해 주실 준비물\n' + bring, '주최 측 확인\n' + list(l.hostPrepare),
      school ? (l.studentsOnly ? SCHOOL_D1_DIRECT : SCHOOL_D1_NO_ACCOUNT)
        : '고객 개인정보, 공개 전 계약·재무 자료, 사내 비밀은 실습에 쓰지 않습니다.', sign];
  } else if (stage === 'D+1') {
    subject = '[SYNK SHIFT] ' + info.date + ' 수업 고맙습니다. 3문항 후기 부탁드립니다';
    lead = info.date + ' ' + l.name + ' 수업에 함께해 주셔서 고맙습니다.';
    parts = [hello, lead,
      '수강생께 전해 주실 3문항 후기(1분)\n' + (urls.review || pending),
      '후기 공개는 고르신 대로만 합니다. 고르지 않으면 비공개로 둡니다.', qna, sign];
  } else {
    subject = '[SYNK SHIFT] ' + info.date + ' 수업 현업 적용도 1분 체크';
    lead = info.date + ' 수업 뒤 실제 업무에 써 보셨는지 1분만 확인 부탁드립니다.';
    parts = [hello, lead,
      '수강생께 전해 주실 링크\n- 1분 적용도 체크: ' + (urls.followup || pending) + '\n- 업무 하나 시간 기록: ' + LINK_ONE_TASK,
      '모인 응답만으로 1페이지 보고서를 만들어 보내 드립니다.', qna, sign];
  }
  var text = parts.join('\n\n');
  return { subject: subject, text: text, html: toHtml_(text) };
}

/* ── 도우미 ───────────────────────────────────────────────────────── */

function escHtml_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function toHtml_(text) {
  return '<div style="font-size:15px;line-height:1.7">' + text.split('\n\n').map(function (p) {
    return '<p>' + escHtml_(p).replace(/\n/g, '<br>') + '</p>';
  }).join('') + '</div>';
}

function isEmail_(s) { return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s); }

function ymdKst_(d) { return Utilities.formatDate(d, TIMEZONE, 'yyyy-MM-dd'); }

/** 시트 칸의 강의일을 YYYY-MM-DD로. 날짜 객체는 한국 날짜로, 글자는 달력에 실제로 있는 날만(2027-02-29는 거절). */
function cellYmd_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : ymdKst_(v);
  var s = String(v == null ? '' : v).trim();
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return '';
  var y = Number(m[1]); var mo = Number(m[2]); var d = Number(m[3]);
  var t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? s : '';
}

function addDaysYmd_(ymd, days) {
  var p = ymd.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + days));
  return d.toISOString().slice(0, 10);
}
