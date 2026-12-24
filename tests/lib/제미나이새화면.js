'use strict';
/**
 * 시험용 새 Gemini 화면 — 2026-12-16 밤 a · e 줄에서 뜬 실물 구조(단추 이름 · data-test-id · 메뉴 글)를 그대로 옮긴 가짜 화면이다.
 * tools/아르곤웹.mjs 같은 페이지 스크립트를 이 화면에서 처음부터 끝까지 돌려, 누르는 자리 이름이 실물과 맞는지까지 본다 —
 * 맞는 요소가 없으면 누르기가 실물처럼 시간 초과로 던진다. 저장소에 jsdom이 없어 스크립트가 쓰는 만큼만 하는 작은 DOM을 함께 둔다.
 * 모르는 고르개는 「없음」으로 넘기지 않고 던진다(넘기면 스크립트가 틀려도 시험이 통과한다).
 */

// ── 작은 DOM ──
const 조각꼴 = [
  ['태그', /^(?:\*|[a-zA-Z][\w-]*)/], ['클래스', /^\.([\w-]+)/], ['꺼짐', /^:disabled/],
  ['속성', /^\[([\w-]+)(?:([~^$*|]?=)(?:"([^"]*)"|'([^']*)'|([^\]"']*)))?\]/],
];
const 고르개들 = new Map();
/** 'a > b[c^="d"], e f' → [[{ 사이, 조각들 }…]…]. 사이는 앞 조각과의 관계('' 처음 · ' ' 자손 · '>' 바로 아래) */
function 고르개(글) {
  if (고르개들.has(글)) return 고르개들.get(글);
  const 모두 = [[]];
  let 남은 = 글.trim(), 사이 = '';
  let 지금 = null;
  const 닫기 = () => { if (지금) { 모두[모두.length - 1].push(지금); 지금 = null; } };
  while (남은) {
    let m;
    if ((m = /^\s*,\s*/.exec(남은))) { 닫기(); 모두.push([]); 사이 = ''; 남은 = 남은.slice(m[0].length); continue; }
    if ((m = /^\s*>\s*/.exec(남은))) { 닫기(); 사이 = '>'; 남은 = 남은.slice(m[0].length); continue; }
    if ((m = /^\s+/.exec(남은))) { 닫기(); 사이 = ' '; 남은 = 남은.slice(m[0].length); continue; }
    const 꼴 = 조각꼴.map(([이름, re]) => [이름, re.exec(남은)]).find(([, x]) => x);
    if (!꼴) throw new Error(`이 시험 화면이 모르는 고르개: ${글} — 「${남은.slice(0, 30)}」부터`);
    if (!지금) { 지금 = { 사이, 조각들: [] }; 사이 = ''; }
    const [이름, x] = 꼴;
    지금.조각들.push(이름 === '속성' ? { 이름, 키: x[1], 셈: x[2] || '', 값: x[3] ?? x[4] ?? x[5] ?? '' } : { 이름, 값: x[1] || x[0] });
    남은 = 남은.slice(x[0].length);
  }
  닫기();
  고르개들.set(글, 모두);
  return 모두;
}
const 조각맞나 = (e, c) => {
  if (c.이름 === '태그') return c.값 === '*' || e.tagName.toLowerCase() === c.값.toLowerCase();
  if (c.이름 === '클래스') return String(e.속성.class || '').split(/\s+/).includes(c.값);
  if (c.이름 === '꺼짐') return !!e.disabled;
  const v = e.getAttribute(c.키);
  if (v === null) return false;
  if (!c.셈) return true;
  return c.셈 === '=' ? v === c.값 : c.셈 === '^=' ? v.startsWith(c.값) : c.셈 === '$=' ? v.endsWith(c.값) : c.셈 === '*=' ? v.includes(c.값) : v.split(/\s+/).includes(c.값);
};
const 맞나 = (e, 글) => 고르개(글).some((마디) => {
  const 본다 = (el, i) => {
    if (!마디[i].조각들.every((c) => 조각맞나(el, c))) return false;
    if (!i) return true;
    if (마디[i].사이 === '>') return !!el.parentElement && 본다(el.parentElement, i - 1);
    for (let p = el.parentElement; p; p = p.parentElement) if (본다(p, i - 1)) return true;
    return false;
  };
  return 마디.length > 0 && 본다(e, 마디.length - 1);
});
const 덩이 = /^(?:DIV|P|UL|OL|LI|PRE|MAIN|FORM|NAV|H1|H2|H3|SECTION|TABLE|TR)$/;
class 요소 {
  constructor(이름, 속성 = {}, 자식 = []) {
    this.tagName = 이름.toUpperCase(); this.nodeType = 1; this.속성 = {}; this.style = { display: '' }; this.parentElement = null; this.childNodes = []; this.disabled = false;
    for (const [k, v] of Object.entries(속성)) { if (k === '누르면') this.누르면 = v; else if (k === '올리면') this.올리면 = v; else this.속성[k] = String(v); }
    자식.flat().forEach((c) => this.붙임(c));
  }
  붙임(c) { if (c instanceof 요소) { c.parentElement = this; this.childNodes.push(c); } else if (c !== null && c !== undefined) this.childNodes.push({ nodeType: 3, textContent: String(c) }); return this; }
  빼기() { const p = this.parentElement; if (p) p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentElement = null; }
  비우기() { this.childNodes = []; }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get className() { return this.속성.class || ''; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  get 보임() { for (let e = this; e; e = e.parentElement) if (e.style.display === 'none' || 'hidden' in e.속성) return false; return true; }
  get innerText() {
    const 글 = (e) => (e.style.display === 'none' || 'hidden' in e.속성 ? '' : e.tagName === 'BR' ? '\n'
      : e.childNodes.map((c) => (c.nodeType === 3 ? c.textContent : 덩이.test(c.tagName) ? `\n${글(c)}\n` : 글(c))).join(''));
    return 글(this).replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  }
  getAttribute(k) { return k in this.속성 ? this.속성[k] : null; }
  get href() { return this.속성.href || ''; }
  setAttribute(k, v) { this.속성[k] = String(v); }
  removeAttribute(k) { delete this.속성[k]; }
  getBoundingClientRect() { const n = this.보임 ? (this.tagName === 'IMG' ? 110 : 40) : 0; return { x: 0, y: 0, width: n, height: n }; }
  getClientRects() { return this.보임 ? [this.getBoundingClientRect()] : []; }
  contains(e) { for (let p = e; p; p = p.parentElement) if (p === this) return true; return false; }
  closest(글) { for (let p = this; p; p = p.parentElement) if (맞나(p, 글)) return p; return null; }
  querySelectorAll(글) { 고르개(글); const 온 = []; const 걷기 = (e) => { for (const c of e.children) { if (맞나(c, 글)) 온.push(c); 걷기(c); } }; 걷기(this); return 온; }
  querySelector(글) { return this.querySelectorAll(글)[0] || null; }
  scrollIntoView() {}
}
const h = (이름, 속성 = {}, ...자식) => new 요소(이름, 속성, 자식);
/** 단추 그림 — 새 화면은 글꼴 글자를 aria-hidden 칸에 넣는다 */
const 그림 = (이름) => h('span', { 'aria-hidden': 'true' }, 이름);

// ── 새 Gemini 화면 ──
const 더하기이름 = '입력 메뉴를 열고 도구 및 업로드 유형을 선택합니다';
/**
 * 답 = 답 요소의 자식들(h로 지은 것). 답늦음 = 보낸 뒤 몇 번째 기다림에서 답이 끝나나(Infinity면 멈춤 단추만 뜬 채 멈춘 창). 대화들 = [{ id, 제목, 물음, 답 }](사이드바).
 * 이름바꿈 = { 입력창, 더하기 }를 주면 그 자리 이름이 또 바뀐 화면이고(다음 개편 흉내), 올리기 = [글, 이름]은 올리기 메뉴 항목의 이름이다(12-24에 「파일」로 바뀜). 중지숨김 = 생각하는 동안 멈춤 단추가 안 보이는 화면.
 */
function 새화면({ u = 9, 계정 = 'acct', 답 = [h('p', {}, '답')], 답늦음 = 4, 대화들 = [], 이름바꿈 = {}, 모델 = '카본', 수준 = '낮음', 중지숨김 = false } = {}) {
  const 화 = { 주소: 'about:blank', 누름: [], 모델, 수준, 올린것: [], 보낸글: '', 보낸뒤: -1, 닫힘: false, 고르기: null, 마지막초점: null, 전체: false, 이동: [] };
  const 첫주소 = `https://gemini.google.com/u/${u}/app`;
  const body = h('body');
  const doc = { body, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s) };
  const 메뉴칸 = h('div', {}), 대화칸 = h('div', { 'data-test-id': 'chat-container' });
  const 모드단추 = h('button', { 'aria-expanded': 'false', 'data-test-id': 'bard-mode-menu-button', 누르면: () => 모드메뉴() });
  const 모드그리기 = () => { 모드단추.비우기(); 모드단추.setAttribute('aria-label', `선택한 모델: ${화.모델}${화.수준 === '낮음' ? '' : ` ${화.수준}`}`); 모드단추.붙임(h('span', {}, h('bdi', {}, 화.모델), h('bdi', {}, 화.수준 === '낮음' ? '' : 화.수준))).붙임(그림('keyboard_arrow_down')); };
  const 편집 = h('div', { 'aria-label': 이름바꿈.입력창 || 'Gemini에게 물어보기', role: 'textbox', contenteditable: 'true', 'data-test-id': 이름바꿈.입력창 ? 'composer' : 'prompt-input', 누르면: () => { 화.마지막초점 = 편집; } });
  const 첨부목록 = h('ul', { 'aria-label': '첨부된 파일' });
  const 입력틀 = h('form', {}, h('div', {}, 편집), h('button', { 'aria-label': 이름바꿈.더하기 || 더하기이름, type: 'button', 누르면: () => 더하기메뉴() }, 그림('plus')), 모드단추, h('button', { 'aria-label': '음성기록' }, 그림('mic')));
  const 보내기단추 = h('button', { 'aria-label': '메시지 보내기', 'data-test-id': 'send-button', type: 'submit', 누르면: () => 보내기() }, 그림('arrow_upward'));
  const 중지단추 = h('button', { 'aria-label': '대답 생성 중지', 'data-test-id': 'stop-button' }, 그림('stop'));
  const 단추맞추기 = () => { const 있어야 = 화.보낸뒤 < 0 && (편집.textContent || 첨부목록.children.length); if (있어야 && !보내기단추.parentElement) 입력틀.붙임(보내기단추); if (!있어야) 보내기단추.빼기(); };
  const 메뉴닫기 = () => 메뉴칸.비우기();
  const 항목 = (글, 속성 = {}, 누르면 = () => 메뉴닫기()) => h('div', { role: 'menuitem', 누르면, ...속성 }, ...글);
  const 더하기메뉴 = () => {
    메뉴닫기();
    메뉴칸.붙임(h('div', { role: 'menu' },
      항목([h('div', {}, 그림('attach_file'), h('span', {}, (이름바꿈.올리기 || ['파일 업로드'])[0]))], { 'aria-label': (이름바꿈.올리기 || [])[1] || 'Upload files. Documents, data, code files' }, () => { 메뉴닫기(); if (화.고르기) 화.고르기(); }),
      항목([h('div', {}, 그림('drive'), h('span', {}, 'Drive에서 파일 추가'))], { 'aria-label': 'Drive에서 파일 추가. Sheets, Docs, Slides' }),
      항목([h('div', {}, 그림('more_horiz'), h('span', {}, '업로드 더보기'), 그림('keyboard_arrow_right'))], { 'aria-haspopup': 'menu' }),
      항목([h('div', {}, 그림('image_create'), h('span', {}, '이미지 생성하기'))], { role: 'menuitemcheckbox' }),
      항목([h('div', {}, 그림('more_horiz'), h('span', {}, '도구 더보기'), 그림('keyboard_arrow_right'))], { 'aria-haspopup': 'menu' })));
  };
  const 모드메뉴 = () => {
    메뉴닫기();
    const 모델항목 = (설명, 이름, 값) => 항목([...(화.모델 === 값 ? [그림('check_small')] : []), h('div', {}, 설명), h('div', {}, 이름)], { role: 'menuitemradio' }, () => { 화.모델 = 값; 화.수준 = '낮음'; 모드그리기(); 메뉴닫기(); });
    메뉴칸.붙임(h('div', { role: 'menu' },
      모델항목('일상생활 지원', '4 Hydrogen', 'Hydrogen'), 모델항목('심층 분석', '4 Neon', 'Neon'), 모델항목('코드 및 복잡한 작업', '4 카본', '카본'),
      항목([h('div', {}, '사고 수준'), h('div', {}, 화.수준), 그림('keyboard_arrow_right')], { 'aria-haspopup': 'menu' }, () => {
        메뉴칸.붙임(h('div', { role: 'menu' }, ...['낮음', '보통', '높음'].map((x) => 항목([h('div', {}, x)], { role: 'menuitemradio' }, () => { 화.수준 = x; 모드그리기(); 메뉴닫기(); }))));
      })));
  };
  // 첨부 칸 — 사진은 미리보기 그림, 글 파일은 종류와 이름, 영상은 그림 없이 이름만(미리보기가 늦게 뜬 판). 올리는 동안 progressbar가 하나 있다
  const 첨부 = (경로) => {
    const 이름 = 경로.split(/[\\/]/).pop(), 사진 = /\.(jpe?g|png|webp)$/i.test(이름), 글 = /\.(txt|md|json|js)$/i.test(이름);
    화.올린것.push(이름);
    첨부목록.붙임(h('li', {}, h('div', {}, ...(사진 ? [h('img', { src: 'blob:https://gemini.google.com/0a1b' }), h('button', { 'aria-label': 이름 })] : [h('span', {}, 글 ? 이름.split('.').pop().toUpperCase() : 'VIDEO')]),
      h('button', { 'aria-label': `${이름} 삭제` }, 그림('close')), ...(글 ? [h('span', {}, 이름)] : []), h('div', { role: 'progressbar', 'aria-label': `${이름} 업로드 중` }, 그림('progress_activity')))));
  };
  const 대화그리기 = (물음, 파일들, 답칸) => {
    대화칸.비우기();
    const 긴물음 = h('div', { 'data-test-id': 'user-query' },
      h('div', {}, ...파일들.map((f) => h('button', { 'aria-label': `${f} ${/\.(jpe?g|png|webp)$/i.test(f) ? '이미지' : '파일'} 보기` }, /\.(jpe?g|png|webp)$/i.test(f) ? h('img', { src: 'https://lh3.googleusercontent.com/x' }) : h('span', {}, f)))),
      h('div', {}, ...물음.split('\n').map((l) => h('p', {}, l))), h('button', { 'aria-label': '펼치기' }, 그림('keyboard_arrow_down')), h('button', { 'aria-label': '프롬프트 복사' }, 그림('content_copy')), h('button', { 'aria-label': '프롬프트 수정' }, 그림('edit')));
    const 답요소 = h('div', { 'data-test-id': 'model-response', 'data-turn-status': 답칸 ? 'settled' : 'pending' }, ...(답칸 ? [...답칸, h('div', {}, ...[['대답이 마음에 들어요', 'thumb_up'], ['대답이 마음에 들지 않아요', 'thumb_down'], ['다시 실행', 'refresh'], ['대답 복사', 'content_copy'], ['옵션 더보기', 'more_horiz']].map(([l, i]) => h('button', { 'aria-label': l }, 그림(i))))] : [h('div', { role: 'status', 'data-testid': 'chat-turn-thinking' }, h('span', {}, '생각하는 중…'))]));
    대화칸.붙임(긴물음).붙임(답요소);
  };
  const 보내기 = () => {
    화.보낸글 = 편집.textContent; 화.보낸뒤 = 0;
    대화그리기(화.보낸글, 화.올린것, null);
    편집.비우기(); 첨부목록.비우기(); 첨부목록.빼기(); 단추맞추기(); if (!중지숨김) 입력틀.붙임(중지단추);
    화.주소 = `${첫주소}/ab12cd34ef56`;
  };
  const 첫화면 = () => { 대화칸.비우기(); 편집.비우기(); 첨부목록.비우기(); 첨부목록.빼기(); 중지단추.빼기(); 화.보낸뒤 = -1; 화.올린것 = []; 단추맞추기(); };
  const 대화열기 = (d) => { 첫화면(); 화.주소 = `${첫주소}/${d.id}`; 대화그리기(d.물음, d.파일 || [], d.답); };
  모드그리기();
  body.붙임(h('nav', {}, h('button', { 'aria-label': '사이드바 닫기', 'aria-expanded': 'true' }, 그림('side_nav')),
    ...대화들.flatMap((d) => [h('a', { href: `/u/${u}/app/${d.id}`, 누르면: () => 대화열기(d) }, d.제목), h('button', { 'aria-label': `${d.제목} 옵션 더보기` }, 그림('more_vert'))]),
    h('a', { href: 'https://accounts.google.com/x', 'aria-label': `Google 계정: 이름 (${계정}@example.test)` }, '이름')));
  body.붙임(h('main', {}, 대화칸, 입력틀)).붙임(메뉴칸);
  const 찾기 = (자리) => { const s = 자리.replace(/^loc=css:/, ''); const e = body.querySelectorAll(s).find((x) => x.보임); if (!e) throw new Error(`Timeout 15000ms exceeded — ${s}`); return e; };
  const page = {
    label: 'p1', targetId: 'T1', url: async () => 화.주소, info: async () => ({}), cdp: async () => ({ windowId: 1, bounds: { windowState: 'normal' } }), screenshot: async () => {},
    close: async () => { 화.닫힘 = true; },
    goto: async (주소) => { 화.이동.push(주소); 화.주소 = 주소; const d = 대화들.find((x) => 주소.endsWith(`/app/${x.id}`)); if (d) 대화열기(d); else 첫화면(); },
    waitForTimeout: async () => {
      첨부목록.querySelectorAll('[role=progressbar]').forEach((e) => { e.남음 = (e.남음 ?? 3) - 1; if (e.남음 <= 0) e.빼기(); });
      if (화.보낸뒤 >= 0 && (화.보낸뒤 += 1) === 답늦음) { 대화그리기(화.보낸글, 화.올린것, 답); 중지단추.빼기(); }
    },
    click: async (자리) => { const e = 찾기(자리); 화.누름.push(e.getAttribute('aria-label') || e.innerText.replace(/\s+/g, ' ').trim()); for (let p = e; p; p = p.parentElement) if (p.누르면) { p.누르면(); return; } },
    waitForFileChooser: () => new Promise((resolve) => { 화.고르기 = () => { 화.고르기 = null; resolve({ setFiles: async (들) => { if (!첨부목록.parentElement) 입력틀.붙임(첨부목록); 들.forEach(첨부); 단추맞추기(); } }); }; }),
    keyboard: {
      insertText: async (x) => { if (화.마지막초점 !== 편집) throw new Error('입력창을 누르지 않고 글을 넣음'); 편집.붙임(x); 단추맞추기(); },
      press: async (k) => { if (k === 'Escape') 메뉴닫기(); if (k === 'ControlOrMeta+a') 화.전체 = true; if (k === 'Backspace' && 화.전체) { 편집.비우기(); 화.전체 = false; 단추맞추기(); } },
    },
    evaluate: async (fn, arg) => new Function('document', 'location', 'getComputedStyle', 'arg', `return (${fn.toString()})(arg);`)(doc, { href: 화.주소, pathname: new URL(화.주소).pathname, host: 'gemini.google.com' }, (e) => ({ visibility: e.보임 ? 'visible' : 'hidden', display: e.style.display || 'block' }), arg),
  };
  return { 화, page, doc, h, 편집, 첨부목록 };
}

// ── 새 화면의 딥리서치 대화 ──
/**
 * 2026-12-17 a · e 줄에서 조사 중인 대화와 끝난 대화를 떠서 옮긴 화면이다.
 * 때 = '계획중'(답 칸에 「생각하는 중…」) · '계획'(「연구 시작」 단추가 눌린다) · '조사중'(카드가 aria-busy) · '끝남'. 「연구 시작」을 누르면 '조사중'으로 넘어간다.
 * 본문 = 보고서 본문 자리(data-inline-copy-host)에 들 요소들. 판은 카드를 눌러야 열리고, 판늦음만큼 기다려야 본문이 찬다. 단추켜짐 = 시작한 뒤에도 「연구 시작」이 눌리는 채 남은 화면.
 */
function 새조사화면({ u = 2, 계정 = 'acct', 때 = '끝남', 제목 = '새 조사', 지시문 = '지시문', 본문 = [], 판늦음 = 0, 단추켜짐 = false } = {}) {
  const 화 = { 때, 주소: 'about:blank', 누름: [], 닫힘: false, 판: false, 남음: 판늦음 };
  const body = h('body');
  const 그리기 = () => {
    body.비우기();
    const 시작됨 = 화.때 === '조사중' || 화.때 === '끝남', 조사중 = 화.때 === '조사중';
    const 답 = (상태, 이름, ...속) => h('section', { 'aria-label': 이름, 'data-test-id': 'model-response', 'data-turn-status': 상태 }, ...속);
    const 시작단추 = h('button', { 'data-test-id': 'confirm-button', ...(시작됨 && !단추켜짐 ? { 'aria-disabled': 'true' } : {}), 누르면: () => { if (시작됨) return; 화.때 = '조사중'; 그리기(); } }, '연구 시작');
    시작단추.disabled = 시작됨 && !단추켜짐;
    const 계획 = h('div', {}, h('p', {}, '연구 계획을 짜봤어요. 어떤 식으로든 업데이트가 필요하면 알려 주세요.'), h('section', { 'data-test-id': 'deep-research-confirmation' }, h('h3', { 'data-test-id': 'title' }, 제목),
      h('div', { 'data-test-id': 'research-steps' }, h('div', {}, 그림('select_window_2'), '연구 웹사이트'), h('div', {}, '(1) 자료를 찾는다.')), h('button', { 'data-test-id': 'edit-button' }, '계획 수정'), 시작단추));
    // 카드 — 판이 닫혀 있으면 눌리는 단추, 열려 있으면 눌리지 않는 칸
    const 카드 = h(화.판 ? 'div' : 'button', { 'data-test-id': 'canvas-artifact-card', 'aria-label': 화.판 ? `${제목}, 보는 중` : `Canvas에서 ${제목} 열기`, ...(조사중 ? { 'aria-busy': 'true' } : {}), ...(화.판 ? { role: 'group' } : { 누르면: () => { 화.판 = true; 그리기(); } }) },
      h('span', { 'aria-hidden': 'true' }, 그림(조사중 ? 'progress_activity' : 'article')), h('span', { 'data-test-id': 'canvas-artifact-title' }, h('bdi', {}, 제목)),
      ...(조사중 ? [h('div', { 'data-test-id': 'canvas-artifact-subtitle' }, '웹사이트 183개 조사 중...')] : []), h('span', { 'data-test-id': 'canvas-artifact-status' }, 조사중 ? '만드는 중…' : 화.판 ? '보는 중' : '열기'));
    const 대화 = h('div', { 'data-test-id': 'chat-container' }, h('div', { 'data-test-id': 'user-query' }, h('p', {}, 지시문)),
      화.때 === '계획중' ? 답('pending', 'Gemini', h('div', { role: 'status' }, '생각하는 중…')) : 답('settled', 'Gemini', 계획),
      ...(시작됨 ? [h('div', { 'data-test-id': 'user-query' }, h('p', {}, '연구 시작')), 답(조사중 ? 'pending' : 'settled', 'Gemini(2턴)', h('p', {}, 조사중 ? '착수할게요. 연구가 완료되면 알려 드릴게요. 그러는 동안 이 대화에서 나가셔도 됩니다.' : "I've completed your research. Feel free to ask me follow-up questions or request changes."), 카드)] : []));
    const 판 = h('aside', { 'aria-label': 제목 }, h('header', { 'data-testid': 'deep-research-toolbar' }, 그림('deep_research'), h('bdi', {}, 제목), h('button', { 'data-testid': 'copy-report-button' }, 그림('content_copy'), '복사')),
      h('div', { 'data-testid': 'side-panel-deep-research-content' }, h('h1', { 'data-testid': 'deep-research-report-title' }, 제목),
        ...(조사중 ? [h('div', { 'data-testid': 'deep-research-in-progress-banner', role: 'status' }, 그림('progress_activity'), '보고서 생성 중...')] : 화.남음 > 0 ? [] : [h('div', { 'data-inline-copy-host': '' }, ...본문)]),
        h('div', { 'data-testid': 'thought-accordion' }, h('button', {}, 그림('search'), 'Research Process (33 steps)'), h('div', { 'data-testid': 'deep-research-thought-step' }, '모든 내용을 심층 분석하고 정리하고 있습니다. '.repeat(150))),
        h('div', { id: 'research-sources' }, h('h2', {}, '소스 및 참조 자료(51개)'), h('a', { 'data-testid': 'source-card-0', href: 'https://source.example/1' }, '출처 하나'))));
    body.붙임(h('nav', {}, h('a', { href: `/u/${u}/app/ab12` }, 제목), h('a', { href: 'https://accounts.google.com/x', 'aria-label': `Google 계정: 이름 (${계정}@example.test)` }, '이름')));
    body.붙임(h('main', {}, 대화, ...(화.판 ? [판] : [])));
  };
  그리기();
  const doc = { body, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s) };
  const page = {
    label: 'p1', url: async () => 화.주소, cdp: async () => ({}), screenshot: async () => {}, close: async () => { 화.닫힘 = true; }, goto: async (주소) => { 화.주소 = 주소; },
    waitForTimeout: async () => { if (화.판 && 화.남음 > 0) { 화.남음 -= 1; 그리기(); } },
    click: async (자리) => { const s = 자리.replace(/^loc=css:/, ''); const e = body.querySelectorAll(s).find((x) => x.보임 && !x.disabled); if (!e) throw new Error(`Timeout 15000ms exceeded — ${s}`); 화.누름.push(e.getAttribute('aria-label') || e.innerText.trim()); for (let p = e; p; p = p.parentElement) if (p.누르면) { p.누르면(); return; } },
    evaluate: async (fn, arg) => new Function('document', 'getComputedStyle', 'arg', `return (${fn.toString()})(arg);`)(doc, (e) => ({ visibility: e.보임 ? 'visible' : 'hidden', display: e.style.display || 'block' }), arg),
  };
  return { 화, page, doc };
}

module.exports = { 새화면, 새조사화면, h, 그림, 요소, 고르개 };
