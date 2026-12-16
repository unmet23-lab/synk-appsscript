// synk.im /ai/ 출강 과정과 커리큘럼. 과정 데이터는 라이브 /ai/ 정본을 그대로 옮겼다.
// 대상 단추로 과정을 거르고, 과정을 고르면 상세 판을 바꾸고, 고른 과정을 #ask 문의 메일에 잇는다.
(() => {
const C = [
{"id":"talk","no":"01","cat":"AI 특강","aud":["company","public"],"title":"비개발자를 위한 실전 AI 업무 활용","worry":"AI를 써 봤지만 정작 일하는 시간은 줄지 않을 때","who":"기업과 기관의 전 직원","time":"2시간","cap":"30명 이내","out":["메일, 회의록, 자료 요약 중 내 업무 1건 완성","실무에 바로 꺼내 쓰는 프롬프트 템플릿"],"steps":[[15,"실제 사무 업무를 AI로 처리하는 실시간 시연"],[20,"같은 업무를 맡겨 보고 AI 도구별 강점 비교"],[45,"보안 수칙 확인 후 내 업무 1건 실습과 결과물 다듬기"],[20,"틀린 숫자와 거짓 정보를 걸러내는 사실 확인 실습"],[20,"실무에 바로 쓸 과제 정리와 질의응답"]],"prep":"무료 AI 계정 1개와 노트북 또는 스마트폰. 31명 이상은 강사 시연 중심으로 진행합니다."},
{"id":"report","no":"02","cat":"문서 실습","aud":["company","public"],"title":"AI 문서와 보고서","worry":"보고서와 공문 초안 작성에 매번 시간을 뺏길 때","who":"매주 보고서와 공문, 업무 메일을 쓰는 사무직과 공무원","time":"2~4시간","cap":"20명 이내","out":["우리 조직 양식에 맞춘 1페이지 보고서 초안","문서마다 바로 꺼내 쓰는 프롬프트 템플릿","수치와 사실 오류를 잡아내는 문서 검수표"],"steps":[[15,"다듬기 전후 보고서 문장과 구성 비교"],[25,"메모와 회의록으로 보고서 목차와 뼈대 잡기"],[35,"우리 조직의 양식과 문체에 맞춰 초안 완성"],[25,"원본 자료와 숫자, 날짜, 고유명사 대조 검수"],[20,"완성한 보고서를 공유 메일과 요약본으로 변환"]],"prep":"무료 AI 계정 1개와 빈 보고서 양식. 내부 자료 대신 강사가 준비한 예제 자료로 안전하게 실습합니다."},
{"id":"automation","no":"03","cat":"자동화 워크숍","aud":["company","shop"],"title":"AI 업무 자동화 입문","worry":"매주 똑같이 반복하는 단순 업무를 줄이고 싶을 때","who":"반복 업무가 많은 실무자와 팀장, 1인 창업가, 소상공인","time":"4시간","cap":"12명 이내","out":["매주 쓰는 반복 업무 전용 프롬프트","일정에 맞춰 돌아가는 업무 자동화 설계안","오류 시 멈춤 기준과 담당자 점검 매뉴얼"],"steps":[[35,"실제 자동화 사례 확인과 내 반복 업무 1건 고르기"],[45,"AI로 직접 실행해 본 뒤 결과물 양식 고정하기"],[45,"멈춤 조건과 금지 사항을 담은 자동화 규칙 세우기"],[35,"정기 실행 일정이나 반복 알림 연결하기"],[45,"오류 데이터로 멈춤 작동을 시험하고 운영 매뉴얼 정리"],[15,"완성한 자동화 흐름 공유와 실무 적용 계획 정리"]],"prep":"무료 AI 계정 1개와 매주 반복하는 업무 목록. 기본적인 AI 사용 경험이 있는 분께 권합니다."},
{"id":"maker","no":"04","cat":"바이브코딩","aud":["company","shop"],"title":"코딩 없이 내 도구 만들기","worry":"개발자 없이 실무에 바로 쓸 맞춤 도구가 필요할 때","who":"코딩 경험이 없는 직장인, 기획자, 1인 창업가, 소상공인","time":"4시간","cap":"12명 이내","out":["공유 링크나 HTML 파일로 바로 열어 쓰는 실무 웹 도구 1종","오류를 고치고 기능을 더하는 프롬프트 가이드","새 도구를 혼자 만들 때 쓰는 설계 프롬프트"],"steps":[[20,"짧은 요청과 구체적인 기능 설명의 결과물 비교"],[35,"만들 도구의 핵심 기능과 정상 작동 점검 항목 정리"],[25,"설치 없이 웹 화면에서 첫 작동 버전 만들기"],[60,"실행 오류를 잡고 쓰기 편하게 다듬기 3회 반복"],[10,"공유 링크 만들기와 HTML 파일 저장"],[50,"참여자끼리 써 보며 막히는 부분 즉시 고치기"],[20,"설계 프롬프트 정리와 다른 업무 응용법 안내"]],"prep":"노트북과 무료 AI 계정 1개. 로그인이나 결제 연동 없이 바로 쓰는 단일 화면 도구를 만듭니다."},
{"id":"video","no":"05","cat":"영상 워크숍","aud":["shop"],"title":"AI 브랜드 광고 영상 제작","worry":"AI 영상이 어색해 실제 홍보에 쓰기 망설여질 때","who":"만 18세 이상 소상공인, 1인 마케터, 예비 창업가, 입문자","time":"4시간","cap":"6~8명","out":["15초 세로형 브랜드 광고 영상 1편(4컷 구성)","게시 전 영상 완성도 점검표"],"steps":[[null,"브랜드 매력을 살리는 15초 세로 광고 4컷 기획"],[null,"웹 이미지 도구로 색감과 분위기를 맞춘 4컷 제작"],[null,"웹 영상 도구로 각 장면에 자연스러운 움직임 연출"],[null,"컷 연결과 자막 배치로 15초 세로형 광고 완성"],[null,"함께 보며 가장 어색한 한 컷을 다시 제작해 보완"]],"prep":"무료 웹 이미지 및 영상 도구 계정과 홍보할 제품 자료를 준비합니다. AI 가상인물 표기와 저작권 원칙을 준수합니다."},
{"id":"promo","no":"06","cat":"소상공인 실습","aud":["shop","public"],"title":"소상공인 AI 마케팅 콘텐츠 제작","worry":"매장 홍보글 작성과 고객 리뷰 응대를 혼자 해내기 벅찰 때","who":"소상공인, 1인 사업자, 지자체 및 소상공인 지원기관","time":"2시간","cap":"20명 이내","out":["포털 매장 및 브랜드 소개글","바로 쓰는 SNS 홍보 게시글 3편","제품 사진을 살린 홍보 이미지 1장","상황별 리뷰 응대 문구와 프롬프트 모음"],"steps":[[20,"우리 매장만의 강점 한 문장 정리와 기존 소개글 점검"],[10,"AI 활용 표기 기준과 고객 개인정보 보호 원칙 안내"],[25,"포털 매장 소개글 작성과 자연스러운 말투 다듬기"],[15,"완성한 소개글을 바탕으로 SNS 홍보글 3편 작성"],[20,"제품 사진 보정과 실물 대비 과장 여부 점검"],[12,"칭찬 리뷰와 아쉬운 리뷰별 맞춤 답글 양식 작성"],[8,"전용 프롬프트 저장과 다음 주 홍보글 게시 일정 확정"]],"prep":"스마트폰과 제품 사진 5장, 대표 메뉴와 가격표를 준비합니다. 지자체 및 소상공인 지원기관 교육으로도 운영합니다."},
];
const F = ['단일 특별강의', '실무 집중 워크숍', '하루 마스터 과정', '기관 맞춤 및 4주 과정'];
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const MAIL = 'hello@synk.im';
// note: 60초 진단에서 이어받은 조건 한 줄(개인정보 없음). 비어 있으면 예전과 1바이트도 다르지 않다
function mailHref(sel, note) {
  const base = '대상:\r\n희망 시간:\r\n예상 인원:\r\n일정:\r\n';
  const subject = sel ? 'AI 출강 문의: ' + sel.label : 'AI 출강 문의';
  const plain = sel ? '선택한 ' + sel.kind + ': ' + sel.label + '\r\n\r\n' + base : base;
  const body = note ? plain + '\r\n' + note : plain;
  return 'mailto:' + MAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}
const askHref = (kind, label) => '?askKind=' + encodeURIComponent(kind) + '&askLabel=' + encodeURIComponent(label) + '#ask';
function stageHTML(c) {
  const hasMin = c.steps.some((s) => s[0] != null);
  return '<p class="cur-meta"><span class="cur-no">' + esc(c.no) + '</span><span>' + esc(c.cat) + '</span></p>'
    + '<h3 id="curStageTitle">' + esc(c.title) + '</h3>'
    + '<p class="cur-worry">' + esc(c.worry) + '</p>'
    + '<dl class="cur-spec">'
    + '<div><dt>교육 대상</dt><dd>' + esc(c.who) + '</dd></div>'
    + '<div><dt>소요 시간</dt><dd>' + esc(c.time) + '</dd></div>'
    + '<div><dt>권장 정원</dt><dd>' + esc(c.cap) + '</dd></div>'
    + '</dl>'
    + '<div class="cur-out"><h4>실습 결과물</h4><ul>' + c.out.map((o) => '<li>' + esc(o) + '</li>').join('') + '</ul></div>'
    + '<details class="cur-more"><summary>세부 진행 순서와 준비사항</summary>'
    + '<ol class="cur-steps' + (hasMin ? '' : ' no-min') + '">'
    + c.steps.map((s) => '<li><span>' + esc(s[1]) + '</span>' + (s[0] != null ? '<span class="cur-min">' + s[0] + '분</span>' : '') + '</li>').join('')
    + '</ol>'
    + '<p class="cur-prep"><b>준비사항</b><span>' + esc(c.prep) + '</span></p>'
    + '</details>'
    + '<a class="cur-go" href="' + esc(askHref('과정', c.title)) + '" data-ask-kind="과정" data-ask-label="' + esc(c.title) + '">이 과정으로 문의하기 <span aria-hidden="true">→</span></a>';
}
if (typeof document === 'undefined') { if (typeof module !== 'undefined') module.exports = { C, F, stageHTML, mailHref, askHref }; return; }

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// 출강 문의(#ask): 고른 과정을 표시 바와 메일 제목, 본문에 잇는다
const ctx = $('#mailCtx'), ctxTxt = $('#mailCtxText'), mbtn = $('#mailBtn'), askEl = $('#ask');
const validAsk = (k, l) => (k === '출강 과정' && F.includes(l)) || (k === '과정' && C.some((c) => c.title === l));
let askSel = null, diagNote = '';
const setCtx = (sel) => {
  askSel = sel;
  if (mbtn) mbtn.href = mailHref(sel, diagNote);
  if (!ctx || !ctxTxt) return;
  if (sel) { ctxTxt.textContent = '선택한 ' + sel.kind + ': ' + sel.label; ctx.hidden = false; }
  else { ctxTxt.textContent = ''; ctx.hidden = true; }
};
const syncFromUrl = () => {
  const p = new URLSearchParams(location.search);
  setCtx(validAsk(p.get('askKind'), p.get('askLabel')) ? { kind: p.get('askKind'), label: p.get('askLabel') } : null);
};
syncFromUrl();
addEventListener('popstate', syncFromUrl);
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('[data-ask-label]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (!validAsk(a.dataset.askKind, a.dataset.askLabel)) return;
  e.preventDefault();
  setCtx({ kind: a.dataset.askKind, label: a.dataset.askLabel });
  const next = a.getAttribute('href');
  if (next && location.search + location.hash !== next) { try { history.pushState(null, '', next); } catch { /* 주소만 못 바꾼다 */ } }
  if (askEl) { askEl.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); askEl.focus({ preventScroll: true }); }
});
const clr = $('#mailCtxClear');
if (clr) clr.addEventListener('click', () => {
  setCtx(null);
  if (location.search) { try { history.pushState(null, '', location.pathname + '#ask'); } catch { /* 그대로 둔다 */ } }
  if (mbtn) mbtn.focus({ preventScroll: true }); else if (askEl) askEl.focus({ preventScroll: true });
});

// 메일 주소 복사
const copy = $('#copyBtn');
if (copy) {
  const idle = copy.textContent;
  let t = 0;
  copy.addEventListener('click', async () => {
    let ok = false;
    try { await Promise.race([navigator.clipboard.writeText(MAIL), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 1200))]); ok = true; } catch {
      const ta = document.createElement('textarea');
      ta.value = MAIL; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { /* 직접 복사 안내 */ }
      ta.remove();
    }
    copy.textContent = ok ? '복사했습니다' : '직접 복사: ' + MAIL;
    clearTimeout(t);
    t = setTimeout(() => { copy.textContent = idle; }, ok ? 2200 : 3200);
  });
}

// 60초 진단 이어받기(diag-handoff.js)가 부르는 훅: 탭과 과정 고르기, 문의 메일 끝의 진단 조건 한 줄, 과정 문의로 바로 가기
const cur = { selectCourse: null };
window.__synkAi = {
  selectCourse(tabId, courseId) { if (cur.selectCourse) cur.selectCourse(tabId, courseId); },
  setDiagNote(text) {
    diagNote = typeof text === 'string' ? text : '';
    if (mbtn) mbtn.href = mailHref(askSel, diagNote);
  },
  askCourse(title) {
    if (!validAsk('과정', title)) return;
    setCtx({ kind: '과정', label: title });
    if (askEl) { askEl.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); askEl.focus({ preventScroll: true }); }
  },
};

// 커리큘럼(#curriculum): 대상 단추로 거르고, 과정을 고르면 상세 판이 바뀐다
const sec = $('#curriculum');
if (!sec) return;
const tabs = $$('[role=tab]', sec), rows = $$('.cur-row', sec), stage = $('#curStage', sec), panel = $('#curPanel', sec);
if (!tabs.length || !rows.length || !stage) return;
let sel = (rows.find((r) => r.getAttribute('aria-current') === 'true') || rows[0]).dataset.id;
const show = (id) => {
  const c = C.find((x) => x.id === id);
  if (!c) return;
  sel = id;
  rows.forEach((r) => {
    if (r.dataset.id === id) r.setAttribute('aria-current', 'true');
    else r.removeAttribute('aria-current');
  });
  stage.innerHTML = stageHTML(c);
};
const pick = (b, focus) => {
  const aud = b.dataset.aud;
  tabs.forEach((t) => { const on = t === b; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  if (panel) panel.setAttribute('aria-labelledby', b.id);
  rows.forEach((r) => { const c = C.find((x) => x.id === r.dataset.id); r.parentNode.hidden = !!aud && !c.aud.includes(aud); });
  const vis = rows.filter((r) => !r.parentNode.hidden);
  if (vis.length && !vis.some((r) => r.dataset.id === sel)) show(vis[0].dataset.id);
  if (focus) b.focus();
};
tabs.forEach((b, i) => {
  b.addEventListener('click', () => pick(b));
  b.addEventListener('keydown', (e) => {
    const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(tabs[e.key === 'Home' ? 0 : tabs.length - 1], true); return; }
    if (k) { e.preventDefault(); pick(tabs[(i + k + tabs.length) % tabs.length], true); }
  });
});
cur.selectCourse = (tabId, courseId) => {
  const b = tabs.find((t) => t.id === tabId);
  if (b) pick(b);
  const row = rows.find((r) => r.dataset.id === courseId);
  if (row && !row.parentNode.hidden) show(courseId);
};
rows.forEach((r) => r.addEventListener('click', () => {
  show(r.dataset.id);
  if (innerWidth <= 860) stage.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
}));
})();

// 강사진 줄: 누르면 그 자리에서 포트폴리오가 펼쳐진다. 한 번에 한 사람만 열린다.
// 위쪽 칸이 접히거나 펼쳐져도 누른 줄이 화면에서 튀지 않게 그 줄의 화면 위치를 그대로 지킨다.
(() => {
  if (typeof document === 'undefined') return;
  const items = [...document.querySelectorAll('.ip-item')];
  if (!items.length) return;
  const set = (target) => items.forEach((it) => {
    const open = it === target;
    it.classList.toggle('is-open', open);
    it.querySelector('.ip-row').setAttribute('aria-expanded', String(open));
    const panel = it.querySelector('.ip-panel');
    panel.hidden = !open;
    if (!open) panel.querySelectorAll('video').forEach((v) => v.pause());
  });
  const keep = (row, change) => {
    const before = row.getBoundingClientRect().top;
    change();
    const after = row.getBoundingClientRect().top;
    if (Math.abs(after - before) > 1) window.scrollBy(0, after - before);
  };
  items.forEach((it) => {
    const row = it.querySelector('.ip-row');
    row.addEventListener('click', () => keep(row, () => set(it.classList.contains('is-open') ? null : it)));
  });
  // 세로 영상은 재생하는 동안 위아래가 잘리지 않게 다 보인다
  document.querySelectorAll('.ip-fig video').forEach((v) => v.addEventListener('play', () => v.classList.add('is-playing')));
  // 주소의 #ip-… 로 들어오거나 주소가 바뀌면 그 강사를 펼친다
  const fromHash = () => {
    const it = items.find((x) => '#' + x.id === location.hash);
    if (it && !it.classList.contains('is-open')) keep(it.querySelector('.ip-row'), () => set(it));
  };
  fromHash();
  window.addEventListener('hashchange', fromHash);
})();
