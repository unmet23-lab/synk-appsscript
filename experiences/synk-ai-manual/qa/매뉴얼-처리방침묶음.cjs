'use strict';
// AI 매뉴얼(synk.im/ai/manual/) 시즌 1 사전예약과 독자 전용 웹북의 synk.im/privacy 공개 재료(2026-12-07).
// 공개본 HTML의 「기업 홈페이지 웹 문의」 절(id="website-contact")에 이 일의 줄만 정확히 한 번씩 얹고, 공개본 /site-visit-scope.json의
// measured 끝에 /ai/manual/을 더하고, 웹북 빌드(dist/ai/manual)를 함께 담은 두 폴더(base · new)를 만든다. 세 대상(ai/manual,
// site-visit-scope.json, privacy/index.html)은 한 후보로 한 번에 올린다: 웹북이 방문 통계를 보내기 시작하는 순간 고지와 적용 목록이 같이 바뀐다(GA1).
// 매번 mkdtemp로 고유한 새 폴더를 만들고 그 안에 base · new를 배타 생성하므로, 같은 날 두 번 돌리거나 동시에 돌려도 앞 실행의 재료를 덮지 않는다(GA2).
// 선례는 experiences/school-front/qa/받아쓰기-처리방침묶음.cjs다. 공개본이 원고보다 앞서므로 원고에서 다시 그리지 않고,
// 절 머리의 날짜 줄만 고치며 맨 위 「이번 개정」 날짜는 그대로 둔다.
// 문장의 근거:
//   사전예약 — src/preorder.js buildBody(표시 · 동의 줄 · 들어온 곳 세 줄)와 buildPayload(이메일 · 문의 유형 · 동의), 같은 구글 폼(copy.js FORM).
//     이메일은 브라우저에 남기지 않는다(preorder.js 머리글).
//   웹북 — src/copy.js STORE의 세 열쇠, src/manual.js SAVED_MAX = 6, 실습 칸(「내 업무에 바로 적용하기」)의 「입력 내용과 저장한 프롬프트 모두 지우기」(copy.js labWipe), 점검표의 「이 목록 초기화」(copy.js reset).
//   방문 통계 — src/index.html이 싣는 /assets/v10/visit-count.js. 공개본의 #site-visits 절과 /site-visit-scope.json을 가리킨다.
//   node experiences/synk-ai-manual/qa/매뉴얼-처리방침묶음.cjs [개정일 YYYY-MM-DD, 기본 2026-12-07] --웹북기준 <공개본 커밋 SHA> [--웹북 <dist 폴더, 기본 experiences/synk-ai-manual/dist>]
// 처리방침 · 적용 목록은 fetch 직후 고정한 공개본 SHA에서, ai/manual의 base는 웹북을 고치기 전 공개본 커밋(--웹북기준)에서만 읽는다(GA1 · GA3).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');

const 영월들 = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// 공개본에서 정확히 한 번 있어야 하는 앵커들. 이미 얹은 판에 다시 걸면 날짜 줄 앵커가 사라져(뒤가 바뀌므로) 멈춘다.
const 날짜줄 = '<p class="doc-sub">적용일: 2026년 9월 15일 · 유입 경로 선택 항목 추가: 2026년 11월 30일</p>';
const 끝문단 = '<p>출시 소식 문의는 방문자가 요청한 후속 연락입니다. 이 양식의 제출을 유료 예약·수강 등록·계약 체결·정기 광고 수신 동의로 처리하지 않습니다.</p>';
const 절머리 = '<section class="doc" id="website-contact" aria-labelledby="website-contact-title">';

function 횟수(html, 앵커) { return html.split(앵커).length - 1; }

// 더하는 문단이 가리키는 공개본의 방문 통계 절. 한 · 영 각각 정확히 한 번 있어야 링크가 살아 있다(CA2).
// 이 절은 website-contact 절 아래에 있으므로 문단은 「아래」 · 「below」로 가리킨다.
const 방문절 = ['id="site-visits"', 'id="site-visits-en"'];

/** 공개본 privacy/index.html에 AI 매뉴얼 사전예약 · 웹북 안내를 얹는다. dateStr은 YYYY-MM-DD. 순수 함수. */
function patchPrivacyHtml(liveHtml, dateStr) {
  if (typeof liveHtml !== 'string') throw TypeError('공개본 HTML 글이 필요하다');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) throw Error('개정일은 YYYY-MM-DD로 준다');
  const [y, m, d] = dateStr.split('-').map(Number);
  // 달력에 없는 날(2027-02-29, 2026-04-31 같은)도 거부한다
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw Error('개정일이 맞지 않다: ' + dateStr);
  const 영월 = 영월들[m - 1];
  if (/id="ai-manual-(preorder|webbook)(-en)?"/.test(liveHtml)) throw Error('이미 AI 매뉴얼 안내가 들어 있다(두 번 얹지 않는다)');
  for (const 앵커 of [절머리, 날짜줄, 끝문단, ...방문절]) {
    const n = 횟수(liveHtml, 앵커);
    if (n !== 1) throw Error(`공개본에 정확히 한 번 있어야 한다(지금 ${n}번): ${앵커.slice(0, 70)}`);
  }
  // 날짜 줄과 끝 문단이 website-contact 절 안에 있는지 본다(다른 절의 같은 글에 얹지 않게).
  const 시작 = liveHtml.indexOf(절머리), 끝 = liveHtml.indexOf('</section>', 시작);
  for (const 앵커 of [날짜줄, 끝문단]) {
    const at = liveHtml.indexOf(앵커);
    if (at < 시작 || at > 끝) throw Error('앵커가 website-contact 절 밖에 있다: ' + 앵커.slice(0, 50));
  }
  for (const id of 방문절) if (liveHtml.indexOf(id) < 끝) throw Error(`방문 통계 절(${id})이 website-contact 절 아래에 있지 않다(문단의 「아래」가 틀린다)`);

  const 더할문단 = [
    '',
    '    <p id="ai-manual-preorder"><strong>AI 매뉴얼 시즌 1 사전예약(synk.im/ai/manual/):</strong> 출시 전 사전예약 양식은 위 SYNK 출시 소식 문의 양식(Google Forms)으로 접수합니다. 모으는 정보는 이메일, 사전예약 표시([AI 매뉴얼 시즌 1 사전예약]), 동의 기록, 이 쪽에 들어온 링크 표시(?from)와 제출 시각이며, 책 출시와 시즌 1(12주) 시작 소식을 회신하는 데만 씁니다. 광고 메일은 보내지 않으며, 이메일을 브라우저 저장소에 남기지 않습니다. 보관 기간, 열람·삭제·동의 철회 요청(hello@synk.im)과 Google Forms 이용 안내는 위 웹 문의 기준을 따릅니다. 이 쪽(synk.im/ai/manual/)도 아래 <a href="#site-visits">사이트 방문 통계</a> 대상이며(<a href="/site-visit-scope.json">방문 통계 적용 목록</a> 기준), 보내는 항목에 이름·이메일·IP 주소·쿠키를 넣지 않고 Google Forms로 익명 집계합니다. 브라우저의 전역 개인정보 신호(GPC)가 켜져 있거나 주소에 ?nocount=1을 붙여 연 브라우저에서는 보내지 않습니다.</p>',
    '    <p id="ai-manual-webbook"><strong>AI 매뉴얼 독자 전용 웹북(synk.im/ai/manual/):</strong> 책 출시 후 독자 전용 웹북을 열면, 다시 묻지 않기 위한 열람 코드 해시(<code>synk.ai-manual.reader.v1</code>), 작업 전후 점검표 체크 상태(<code>synk.ai-manual.checklist.v1</code>), 「내 업무에 바로 적용하기」 실습 칸의 입력·저장본(<code>synk.ai-manual.lab.v1</code>, 최대 6건)을 방문자의 브라우저 로컬 저장소(localStorage)에만 저장합니다. 이 정보는 SYNK 서버나 외부로 전송되지 않습니다. 실습 입력과 저장본은 실습 칸의 「입력 내용과 저장한 프롬프트 모두 지우기」로, 점검표 체크는 「이 목록 초기화」로 지울 수 있으며, 열람 코드 해시를 포함한 세 항목 모두 브라우저의 사이트 데이터 삭제로 언제든 지울 수 있습니다. 이 쪽(synk.im/ai/manual/)도 아래 <a href="#site-visits">사이트 방문 통계</a> 대상이며(<a href="/site-visit-scope.json">방문 통계 적용 목록</a> 기준), 보내는 항목에 이름·이메일·IP 주소·쿠키를 넣지 않고 Google Forms로 익명 집계합니다. 브라우저의 전역 개인정보 신호(GPC)가 켜져 있거나 주소에 ?nocount=1을 붙여 연 브라우저에서는 보내지 않습니다.</p>',
    '    <details lang="en"><summary>AI Manual pre-order &amp; reader webbook notice · English</summary>',
    '      <p id="ai-manual-preorder-en"><strong>AI Manual Season 1 pre-order (synk.im/ai/manual/):</strong> Pre-orders before launch are received through the SYNK launch news inquiry form (Google Forms) described above. We collect your email address, the pre-order label ([AI 매뉴얼 시즌 1 사전예약]), your consent record, the link tag that brought you to the page (?from) and the time of submission, and use them only to let you know when the book launches and when Season 1 (12 weeks) starts. We do not send advertising emails, and your email address is not kept in your browser’s storage. Retention, requests to access or delete your information or withdraw consent (hello@synk.im), and the use of Google Forms follow the website inquiry terms above. This page (synk.im/ai/manual/) is also covered by the <a href="#site-visits-en">site visit statistics</a> described below (see the <a href="/site-visit-scope.json">list of measured pages</a>): the records carry no name, email, IP address or cookie and are counted anonymously through Google Forms, and nothing is sent when your browser’s Global Privacy Control (GPC) signal is on or after you open the page with ?nocount=1.</p>',
    '      <p id="ai-manual-webbook-en"><strong>AI Manual reader-only webbook (synk.im/ai/manual/):</strong> After the book launches, opening the reader-only webbook saves the following only in your browser’s local storage (localStorage): a hash of your access code so you are not asked again (<code>synk.ai-manual.reader.v1</code>), the ticks on the before-and-after work checklist (<code>synk.ai-manual.checklist.v1</code>), and what you type and save in the “Apply directly to your work” practice area (<code>synk.ai-manual.lab.v1</code>, up to 6 saved entries). This information is not sent to SYNK servers or anywhere else. You can clear your practice entries and saved items with “Clear all inputs and saved prompts” in the practice area, clear checklist ticks with “Reset this list”, and remove all three items (including the saved access code hash) at any time by clearing site data in your browser. This page (synk.im/ai/manual/) is also covered by the <a href="#site-visits-en">site visit statistics</a> described below (see the <a href="/site-visit-scope.json">list of measured pages</a>): the records carry no name, email, IP address or cookie and are counted anonymously through Google Forms, and nothing is sent when your browser’s Global Privacy Control (GPC) signal is on or after you open the page with ?nocount=1.</p>',
    `      <p>Added ${d} ${영월} ${y}.</p>`,
    '    </details>',
  ].join('\n');

  let html = liveHtml.replace(날짜줄, () => 날짜줄.replace('</p>', ` · AI 매뉴얼 시즌 1 사전예약 및 웹북 안내 추가: ${y}년 ${m}월 ${d}일</p>`));
  html = html.replace(끝문단, () => 끝문단 + 더할문단);
  return html;
}

/** 이미 공개된 privacy/index.html의 #ai-manual-webbook · #ai-manual-webbook-en 두 문단 속 옛 실습 칸 · 삭제 단추 이름을 최신 화면과 맞춘다. */
function syncPrivacyWebbookButtons(liveHtml) {
  if (typeof liveHtml !== 'string') throw TypeError('공개본 HTML 글이 필요하다');
  const pairs = [
    ['id="ai-manual-webbook"', '「내 일에 바로 써 보기」', '「내 업무에 바로 적용하기」'],
    ['id="ai-manual-webbook"', '「적은 것 모두 지우기」', '「입력 내용과 저장한 프롬프트 모두 지우기」'],
    ['id="ai-manual-webbook"', '「이 목록 다시 하기」', '「이 목록 초기화」'],
    ['id="ai-manual-webbook-en"', '“Try it on your own work”', '“Apply directly to your work”'],
    ['id="ai-manual-webbook-en"', '“Clear everything I wrote”', '“Clear all inputs and saved prompts”'],
  ];
  for (const id of ['id="ai-manual-webbook"', 'id="ai-manual-webbook-en"']) {
    if (횟수(liveHtml, id) !== 1) throw Error(`공개본에 ${id} 문단이 정확히 한 번 있어야 한다`);
  }
  let html = liveHtml;
  for (const [id, from, to] of pairs) {
    const start = html.indexOf(`<p ${id}>`);
    const end = start >= 0 ? html.indexOf('</p>', start) : -1;
    if (start < 0 || end < 0) throw Error(`${id} 문단을 찾지 못했다`);
    const seg = html.slice(start, end);
    if (seg.includes(to)) continue;
    if (!seg.includes(from)) throw Error(`${id}에 옛 문구도 새 문구도 없다: ${from}`);
    html = html.slice(0, start) + seg.replace(from, to) + html.slice(end);
  }
  return html;
}

const 개인코드날짜 = [
  [/( · AI 매뉴얼 시즌 1 사전예약 및 웹북 안내 추가: \d{4}년 \d{1,2}월 \d{1,2}일)(<\/p>)/g, (y, m, d) => ` · AI 매뉴얼 개인 코드 안내 추가: ${y}년 ${m}월 ${d}일`],
  [/(<p>Added \d{1,2} [A-Z][a-z]+ \d{4}\.)(<\/p>)/g, (y, m, d) => ` Personal code notice added ${d} ${영월들[m - 1]} ${y}.`],
];
/** 개인 코드(12-19): 공개된 두 웹북 문단에 회사 서버로 가는 것과 네 번째 저장 열쇠를 더하고 날짜 줄에 개정일을 남긴다. 이미 있으면 그대로 돌려준다. */
function addPersonalCodeNotice(liveHtml, dateStr) {
  if (typeof liveHtml !== 'string') throw TypeError('공개본 HTML 글이 필요하다');
  const pairs = [
    ['id="ai-manual-webbook"', '을 방문자의 브라우저 로컬 저장소(localStorage)에만 저장합니다. 이 정보는 SYNK 서버나 외부로 전송되지 않습니다.', '을 방문자의 브라우저 로컬 저장소(localStorage)에만 저장합니다. 이 정보는 SYNK 서버나 외부로 전송되지 않습니다. 다만 한 가지 예외로, 구매 뒤 따로 받은 개인 코드(SYNK-XXXX-XXXX)로 웹북을 열거나 최신판을 받을 때는 그 코드나 열람 확인 값(서버가 개인 코드를 확인한 뒤 내주어 브라우저에 저장되는 값으로, 다음에 다시 열 때 코드를 또 넣지 않아도 되게 합니다)을 SYNK 회사 서버(workspace.synk.im)로 보내 확인합니다. 서버에는 암호화한 코드, 구매한 곳, 업데이트 기간, 코드를 만든 때와 처음 연 때, 원래 번호를 알아볼 수 없게 바꾼 주문 번호를 보관합니다. 이 확인 과정에서는 이름, 이메일, 열람 횟수를 수집하지 않습니다. 다만 개인 코드를 확인하는 서버는 짧은 시간에 지나치게 많은 시도를 막기 위해 접속 주소(IP)별 요청 횟수를 1분 단위로 서버 메모리에서만 세며, 이 횟수는 파일이나 데이터베이스에 저장하지 않습니다. 브라우저에는 개인 코드 원문 대신 <code>synk.ai-manual.personal.v1</code> 이름으로 열람 확인 값, 책의 언어, 업데이트가 끝나는 때, 마지막으로 확인한 날, 받을 수 있는 판의 정보(판 번호, 출시일, 파일 크기, 바뀐 내용)를 저장하며, 저장한 정보는 웹북의 「이 브라우저에서 코드 지우기」 단추로 지울 수 있습니다.', ['책 출시 후 독자 전용 웹북을 열면', '독자 전용 웹북을 열면'], ['세 항목 모두', '네 항목 모두']],
    ['id="ai-manual-webbook-en"', 'This information is not sent to SYNK servers or anywhere else.', 'This information is not sent to SYNK servers or anywhere else. There is one exception: when you open the webbook or get the latest edition with a personal code (SYNK-XXXX-XXXX) received separately after purchase, that code or an access confirmation value (a value issued by the server after verifying your personal code and stored in your browser so you do not have to enter the code again next time you open it) is sent to SYNK’s company server (workspace.synk.im) for verification. The server stores the encrypted code, where it was purchased, the update period, when the code was created and first opened, and an order number transformed so the original cannot be identified. During this verification, SYNK does not collect your name, email address, or open count. However, to prevent excessive attempts in a short time, the server that verifies personal codes counts requests for each IP address per minute in server memory only and does not store these counts in a file or database. Instead of the original personal code, your browser stores the access confirmation value, the book language, the end of the update period, the last checked date, and available edition details (edition number, release date, file size, and changes) under <code>synk.ai-manual.personal.v1</code>, and you can remove this information using the “Remove code from this browser” button in the webbook.', ['After the book launches, opening', 'Opening'], ['all three items', 'all four items']],
  ];
  let html = liveHtml;
  for (const [id, from, to, ...words] of pairs) {
    if (횟수(html, id) !== 1) throw Error(`공개본에 ${id} 문단이 정확히 한 번 있어야 한다`);
    const start = html.indexOf(`<p ${id}>`), end = start >= 0 ? html.indexOf('</p>', start) : -1;
    if (start < 0 || end < 0) throw Error(`${id} 문단을 찾지 못했다`);
    const seg = html.slice(start, end);
    if (seg.includes('synk.ai-manual.personal.v1')) continue;
    if (횟수(seg, from) !== 1) throw Error(`${id} 문단에서 더할 자리를 찾지 못했다`);
    // 입구가 열린 뒤의 말과 열쇠 수로 맞춘다
    const next = words.reduce((text, [old, now]) => {
      if (횟수(text, old) !== 1) throw Error(`${id} 문단에서 「${old}」를 찾지 못했다`);
      return text.replace(old, now);
    }, seg.replace(from, () => to));
    html = html.slice(0, start) + next + html.slice(end);
  }
  if (html === liveHtml) return html;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) throw Error('개정일은 YYYY-MM-DD로 준다');
  const [y, m, d] = dateStr.split('-').map(Number);
  for (const [무늬, 글] of 개인코드날짜) {
    if ([...html.matchAll(무늬)].length !== 1) throw Error('날짜 줄을 정확히 한 번 찾지 못했다: ' + 무늬);
    html = html.replace(무늬, (_, 앞, 뒤) => 앞 + 글(y, m, d) + 뒤);
  }
  return html;
}

const 웹북경로 = '/ai/manual/';

/** 공개본 site-visit-scope.json 글에 /ai/manual/을 measured 끝에 더한 글을 돌려준다. 꼴이 다르거나 이미 어느 목록에든 있으면 멈춘다(GA1). 순수 함수. */
function patchVisitScopeJson(liveScopeText) {
  if (typeof liveScopeText !== 'string') throw TypeError('site-visit-scope.json 글이 필요하다');
  let obj;
  try { obj = JSON.parse(liveScopeText); } catch (e) { throw Error('site-visit-scope.json이 JSON이 아니다: ' + e.message); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('site-visit-scope.json의 꼴이 맞지 않다(객체가 아니다)');
  if (obj.version !== 1) throw Error(`site-visit-scope.json의 version이 1이 아니다: ${JSON.stringify(obj.version)}`);
  for (const k of ['measured', 'excluded', 'retiredMeasured']) if (!Array.isArray(obj[k])) throw Error(`site-visit-scope.json의 ${k}가 배열이 아니다`);
  if (obj.measured.includes(웹북경로)) throw Error(`이미 measured에 ${웹북경로}이 있다(두 번 더하지 않는다)`);
  if (obj.excluded.includes(웹북경로)) throw Error(`${웹북경로}이 excluded에 있다 — 재는 쪽으로 옮기려면 사람이 먼저 정한다`);
  if (obj.retiredMeasured.some((r) => r && r.path === 웹북경로)) throw Error(`${웹북경로}이 retiredMeasured에 있다 — 다시 재려면 사람이 먼저 정한다`);
  obj.measured.push(웹북경로);
  return JSON.stringify(obj, null, 2) + '\n';
}

/**
 * 공개본 site-visit-scope.json에 /ai/manual/이 measured에 들어 있도록 보장한다.
 * 이미 measured에 있으면 바이트 그대로 돌려주고, excluded · retiredMeasured에 있거나 꼴이 틀리면 fail-closed로 멈춘다.
 */
function ensureVisitScopeJson(liveScopeText) {
  if (typeof liveScopeText !== 'string') throw TypeError('site-visit-scope.json 글이 필요하다');
  let obj;
  try { obj = JSON.parse(liveScopeText); } catch (e) { throw Error('site-visit-scope.json이 JSON이 아니다: ' + e.message); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('site-visit-scope.json의 꼴이 맞지 않다(객체가 아니다)');
  if (obj.version !== 1) throw Error(`site-visit-scope.json의 version이 1이 아니다: ${JSON.stringify(obj.version)}`);
  for (const k of ['measured', 'excluded', 'retiredMeasured']) if (!Array.isArray(obj[k])) throw Error(`site-visit-scope.json의 ${k}가 배열이 아니다`);
  if (obj.excluded.includes(웹북경로)) throw Error(`${웹북경로}이 excluded에 있다 — 재는 쪽으로 옮기려면 사람이 먼저 정한다`);
  if (obj.retiredMeasured.some((r) => r && r.path === 웹북경로)) throw Error(`${웹북경로}이 retiredMeasured에 있다 — 다시 재려면 사람이 먼저 정한다`);
  if (obj.measured.includes(웹북경로)) return liveScopeText;
  return patchVisitScopeJson(liveScopeText);
}

/** 공개 상대 경로(/ 구분)인지 본다. 절대 경로 · .. · 빈 마디는 받지 않는다. */
function 상대경로(rel) {
  if (typeof rel !== 'string' || !rel || rel.startsWith('/') || /^[A-Za-z]:/.test(rel) || rel.includes('\\')) throw Error('공개 상대 경로가 아니다: ' + rel);
  if (rel.split('/').some((p) => p === '' || p === '.' || p === '..')) throw Error('공개 상대 경로가 아니다: ' + rel);
  return rel;
}

/**
 * parentDir 아래에 ai-manual-live-<stamp>-XXXXXX 고유 폴더를 새로 만들고, 그 안에 base/ · new/를 만들어 파일을 배타 생성(wx)한다.
 * baseFiles · newFiles는 { '<공개 상대 경로>': string | Buffer }. 이미 있는 폴더나 파일은 덮지도 지우지도 않는다(GA2).
 * 돌려주는 값: { dir, base, new } 절대 경로.
 */
function createAtomicBundle(parentDir, stamp, { baseFiles, newFiles } = {}) {
  if (!/^[0-9A-Za-z_-]+$/.test(String(stamp))) throw Error('stamp는 영숫자 · - · _만 쓴다: ' + stamp);
  for (const [이름, 묶음] of [['baseFiles', baseFiles], ['newFiles', newFiles]]) {
    if (!묶음 || typeof 묶음 !== 'object' || !Object.keys(묶음).length) throw Error(`${이름}에 파일이 하나 이상 있어야 한다`);
    for (const [rel, body] of Object.entries(묶음)) {
      상대경로(rel);
      if (typeof body !== 'string' && !Buffer.isBuffer(body)) throw TypeError(`${이름} ${rel}: 글이나 Buffer여야 한다`);
    }
  }
  fs.mkdirSync(parentDir, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parentDir, `ai-manual-live-${stamp}-`));
  const out = { dir, base: path.join(dir, 'base'), new: path.join(dir, 'new') };
  for (const [뿌리, 묶음] of [[out.base, baseFiles], [out.new, newFiles]]) {
    fs.mkdirSync(뿌리);   // recursive 없이: 이미 있으면 멈춘다
    for (const [rel, body] of Object.entries(묶음)) {
      const file = path.join(뿌리, ...rel.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body, { flag: 'wx' });
    }
  }
  return out;
}

/** 폴더 아래 모든 파일을 { '<앞>/<상대 경로>': Buffer }로 읽는다. */
function 폴더읽기(뿌리, 앞) {
  const 결과 = {};
  const 걷기 = (dir, rel) => {
    for (const n of fs.readdirSync(dir).sort()) {
      const f = path.join(dir, n), r = rel ? `${rel}/${n}` : n;
      if (fs.statSync(f).isDirectory()) 걷기(f, r); else 결과[`${앞}/${r}`] = fs.readFileSync(f);
    }
  };
  걷기(뿌리, '');
  return 결과;
}

/** 태그 하나(<meta ...>)의 속성을 { 소문자 이름: 값 }으로 읽는다. 쌍따옴표 · 홑따옴표 · 따옴표 없음을 모두 받는다. */
function 속성읽기(tag) {
  const 속성 = {};
  const 안 = tag.replace(/^<[A-Za-z][^\s/>]*/, '').replace(/\/?>$/, '');
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (let m; (m = re.exec(안));) {
    const 이름 = m[1].toLowerCase();
    if (!(이름 in 속성)) 속성[이름] = m[2] ?? m[3] ?? m[4] ?? '';   // HTML처럼 처음 나온 같은 이름을 쓴다
  }
  return 속성;
}

/** 웹북 빌드의 index.html이 방문 통계 스크립트를 싣고, 재지 않음 표시가 없는지 본다(GA1 · GA2). */
function checkWebbookCounts(indexHtml) {
  if (typeof indexHtml !== 'string') throw TypeError('웹북 index.html 글이 필요하다');
  if (!/<script\b[^>]*\bsrc="\/assets\/v10\/visit-count\.js(\?[^"]*)?"/.test(indexHtml)) throw Error('웹북 index.html에 /assets/v10/visit-count.js 스크립트가 없다 — 고지와 동작이 어긋난다');
  // 실제 방문 통계 스크립트가 읽는 꼴: <meta name="synk-visit-scope" content="excluded"> (속성 순서 · 따옴표 · 대소문자 · 앞뒤 공백 무관)
  for (const [tag] of indexHtml.matchAll(/<meta\b[^>]*>/gi)) {
    const 속성 = 속성읽기(tag);
    if (String(속성.name ?? '').trim().toLowerCase() === 'synk-visit-scope' && String(속성.content ?? '').trim().toLowerCase() === 'excluded') {
      throw Error('웹북 index.html에 <meta name="synk-visit-scope" content="excluded">가 있다 — 재지 않는 쪽을 measured에 넣을 수 없다');
    }
  }
  // 속성으로 붙인 꼴(<html synk-visit-scope="excluded"> 같은)도 거부한다
  if (/\bsynk-visit-scope\s*=\s*["']?\s*excluded\b/i.test(indexHtml)) throw Error('웹북 index.html에 synk-visit-scope="excluded"가 있다 — 재지 않는 쪽을 measured에 넣을 수 없다');
}

// 움직이는 ref(FETCH_HEAD · HEAD · origin/main · main 같은)는 실행 중에 가리키는 커밋이 바뀔 수 있어 받지 않는다(GA3).
const 커밋해시 = /^[0-9a-f]{7,40}$/i;
const 고정커밋 = /^[0-9a-f]{40}$/;

/** --웹북기준 값을 받아 불변 40자 커밋 SHA로 고정한다. 16진수 커밋 해시(7~40자)만 받는다. */
function resolveWebBaseRef(git, 웹북기준) {
  if (!웹북기준) throw Error('--웹북기준 <공개본 커밋 SHA>가 필요하다(웹북을 고치기 전 공개본 커밋을 주어야 3방향 비교가 남의 변경을 덮지 않는다)');
  if (!커밋해시.test(String(웹북기준))) throw Error(`--웹북기준은 7~40자리 16진수 커밋 해시만 받는다(FETCH_HEAD · HEAD · origin/main 같은 움직이는 이름은 받지 않는다): ${웹북기준}`);
  const sha = git(['rev-parse', '--verify', `${웹북기준}^{commit}`]).toString('utf8').trim();
  // 같은 이름의 가지가 있어도 해시로 풀린 커밋만 받는다
  if (!고정커밋.test(sha) || !sha.startsWith(String(웹북기준).toLowerCase())) throw Error('--웹북기준을 그 해시의 커밋으로 풀지 못했다: ' + 웹북기준);
  return sha;
}

/** 명령줄 인자를 읽는다. --웹북기준이 없으면 멈춘다(fail-closed). */
function parseCliArgs(argv, 기본웹북) {
  let 날 = '2026-12-07', 웹북 = 기본웹북, 웹북기준 = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--웹북') { if (!argv[i + 1]) throw Error('--웹북 뒤에 dist 폴더를 준다'); 웹북 = path.resolve(argv[++i]); }
    else if (argv[i] === '--웹북기준') { if (!argv[i + 1]) throw Error('--웹북기준 뒤에 공개본 커밋 SHA를 준다'); 웹북기준 = argv[++i]; }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(argv[i])) 날 = argv[i];
    else throw Error('모르는 인자: ' + argv[i]);
  }
  if (!웹북기준) throw Error('--웹북기준 <공개본 커밋 SHA>가 필요하다(웹북을 고치기 전 공개본 커밋을 주어야 3방향 비교가 남의 변경을 덮지 않는다)');
  if (!커밋해시.test(웹북기준)) throw Error(`--웹북기준은 7~40자리 16진수 커밋 해시만 받는다(FETCH_HEAD · HEAD · origin/main 같은 움직이는 이름은 받지 않는다): ${웹북기준}`);
  return { 날, 웹북, 웹북기준 };
}

/**
 * 3방향 비교의 base · new 재료를 조립한다(GA1 · GA3).
 * - privacy/index.html · site-visit-scope.json: base와 변환 입력 모두 같은 불변 liveRef에서 읽는다.
 * - ai/manual/*: base는 웹북을 고치기 전 공개본인 불변 webBaseRef에서만 읽고, new는 로컬 빌드(webbookDir)다.
 *   그래서 webBaseRef 뒤에 남이 고친 파일은 base == new로 건너뛰고, 남이 더한 파일은 base에 없어 지우지 않는다.
 * git(args)는 Buffer를 돌려주는 함수. liveRef · webBaseRef는 이미 풀린 40자 커밋 SHA여야 한다.
 */
function buildAtomicInputs({ git, liveRef, webBaseRef, webbookDir, dateStr }) {
  if (typeof git !== 'function') throw TypeError('git 함수가 필요하다');
  for (const [이름, ref] of [['liveRef', liveRef], ['webBaseRef', webBaseRef]]) {
    if (!고정커밋.test(String(ref))) throw Error(`${이름}는 불변 40자 커밋 SHA여야 한다(움직이는 ref는 받지 않는다): ${ref}`);
  }
  // 웹북 기준은 공개본 역사 안의 커밋이어야 한다(엉뚱한 커밋이면 base가 공개본과 무관해진다).
  try { git(['merge-base', '--is-ancestor', webBaseRef, liveRef], { stdio: 'ignore' }); }
  catch { throw Error(`웹북 기준 ${webBaseRef}이 공개본 ${liveRef}의 조상이 아니다`); }
  const 색인 = path.join(webbookDir, 'index.html');
  if (!fs.existsSync(색인)) throw Error('웹북 빌드가 없다(먼저 node experiences/synk-ai-manual/build.mjs): ' + webbookDir);
  checkWebbookCounts(fs.readFileSync(색인, 'utf8'));

  const 읽기 = (ref, rel) => git(['show', `${ref}:${상대경로(rel)}`]);
  const live = 읽기(liveRef, 'privacy/index.html').toString('utf8');
  const scope = 읽기(liveRef, 'site-visit-scope.json').toString('utf8');
  const 웹북기준본 = {};
  for (const rel of git(['ls-tree', '-r', '--name-only', '-z', webBaseRef, '--', 'ai/manual']).toString('utf8').split('\0').filter(Boolean)) 웹북기준본[rel] = 읽기(webBaseRef, rel);

  const alreadyPatchedPrivacy = /id="ai-manual-(preorder|webbook)(-en)?"/.test(live);
  // 개인 코드 안내까지 더해야 지금 웹북이 하는 일(회사 서버 확인, 네 번째 저장 열쇠)과 맞는다
  const nextPrivacy = addPersonalCodeNotice(alreadyPatchedPrivacy ? syncPrivacyWebbookButtons(live) : patchPrivacyHtml(live, dateStr), dateStr);
  const nextScope = ensureVisitScopeJson(scope);

  return {
    baseFiles: { ...웹북기준본, 'site-visit-scope.json': scope, 'privacy/index.html': live },
    newFiles: { ...폴더읽기(webbookDir, 'ai/manual'), 'site-visit-scope.json': nextScope, 'privacy/index.html': nextPrivacy },
  };
}

module.exports = { patchPrivacyHtml, syncPrivacyWebbookButtons, addPersonalCodeNotice, patchVisitScopeJson, ensureVisitScopeJson, createAtomicBundle, checkWebbookCounts, resolveWebBaseRef, parseCliArgs, buildAtomicInputs };

if (require.main === module) {
  const { execFileSync } = require('node:child_process');
  const { 공용작업본 } = require('../../../tools/lib/공용작업본.js');
  const ROOT = path.resolve(__dirname, '../../..');
  const { 날, 웹북, 웹북기준 } = parseCliArgs(process.argv.slice(2), path.join(ROOT, 'experiences', 'synk-ai-manual', 'dist'));
  const 웹북폴더 = path.join(웹북, 'ai', 'manual');
  if (!fs.existsSync(path.join(웹북폴더, 'index.html'))) throw Error('웹북 빌드가 없다(먼저 node experiences/synk-ai-manual/build.mjs): ' + 웹북폴더);
  checkWebbookCounts(fs.readFileSync(path.join(웹북폴더, 'index.html'), 'utf8'));

  const 사본 = path.join(os.homedir(), 'Documents', 'synk-vendor', 'synk-policy-publish.git');
  const git = (args, opt = {}) => execFileSync('git', ['-C', 사본, '-c', 'core.autocrlf=false', ...args], { maxBuffer: 1 << 28, ...opt });
  git(['fetch', '-q', 'origin', 'main'], { stdio: 'ignore' });
  // fetch 직후 한 번만 풀어 불변 SHA로 고정한다. 뒤의 show · ls-tree는 이 SHA만 읽으므로 다른 실행이 FETCH_HEAD를 덮어도 섞이지 않는다(GA3).
  const liveRef = git(['rev-parse', '--verify', 'FETCH_HEAD^{commit}']).toString('utf8').trim();
  const webBaseRef = resolveWebBaseRef(git, 웹북기준);
  const { baseFiles, newFiles } = buildAtomicInputs({ git, liveRef, webBaseRef, webbookDir: 웹북폴더, dateStr: 날 });
  console.error(`공개본 ${liveRef.slice(0, 12)}(처리방침 · 적용 목록) · 웹북 기준 ${webBaseRef.slice(0, 12)}(ai/manual)`);
  const out = createAtomicBundle(path.join(공용작업본(ROOT), '.tmp'), 날.replaceAll('-', ''), { baseFiles, newFiles });
  const posix = (p) => p.replaceAll('\\', '/');
  console.log(['node tools/공개.js 올리기', '--원본', posix(out.new), '--기준폴더', posix(out.base), 'ai/manual', 'site-visit-scope.json', 'privacy/index.html', '--후보폴더', posix(path.join(out.dir, '후보'))].join(' '));
}
