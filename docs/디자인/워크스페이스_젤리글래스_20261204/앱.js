'use strict';
// 워크스페이스 젤리 유리 시안의 흐름과 움직임(2026-12-04).
// 로비 → 사원증 도장 → 사원증이 독 맨 위로 날아가 붙음 → 사무실(인사와 오늘 넘길 카드 장수, 지갑 카드, 끝낸 카드 줄, 방 선반) → 처리 → 다음 카드.
// 움직임마다 사용자가 알게 되는 것을 README.md 「움직임 표」에 적었다. 움직임 줄이기면 모두 끝 모습으로 바로 옮긴다.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const body = document.body;
const params = new URLSearchParams(location.search);
const wait = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── 보기 설정(보기.html이 WS.set으로 바꾼다) ──
const OPT = { bg: params.get('bg') || 'yellow', mat: params.get('mat') || 'clear', motion: params.get('motion') || 'full', sound: params.get('sound') === '1' };
const reduced = () => OPT.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
// 휴대폰 배치인지는 창이 아니라 기기 틀의 너비로 본다(보기 막대가 틀을 휴대폰 크기로 줄일 수 있다)
const isPhone = () => ($('#device')?.clientWidth || innerWidth) <= 760;
// 젤리 오브제 그림: 밤 바탕은 그림자를 검게 다듬은 -n 한 벌을 쓴다.
// Safari와 아이폰은 VP9 알파 영상의 투명한 곳을 검게 그려서, 영상 대신 한 번만 도는 WebP로 움직인다.
const WEBKIT = (() => { const u = navigator.userAgent; return params.get('webkit') === '1' || /iPhone|iPad|iPod/.test(u) || (/Safari\//.test(u) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android/.test(u)); })();
const jsrc = (id, part, ext) => `${A.jelly}${id}${part}${OPT.bg === 'night' ? '-n' : ''}.${ext}`;
// 기기 틀 안의 좌표: 틀이 작게 줄어 있어도 떠오르는 창을 누른 자리에 맞춘다
function localRect(el) {
  const dv = $('#device'), d = dv.getBoundingClientRect(), s = d.width / (dv.offsetWidth || d.width || 1) || 1, r = el.getBoundingClientRect();
  return { left: (r.left - d.left) / s, top: (r.top - d.top) / s, right: (r.right - d.left) / s, bottom: (r.bottom - d.top) / s, width: r.width / s, height: r.height / s };
}
if (params.has('phone')) body.dataset.phone = '';

// 감쇠 스프링을 CSS linear()로 바꾼다. 맑은 유리는 덜 출렁이고, 우윳빛 젤리는 더 출렁인다.
function springCurve(k, c) {
  const dt = 1 / 240; let x = 0, v = 0; const pts = [];
  for (let i = 0; i < 240 * 3; i++) {
    v += (-k * (x - 1) - c * v) * dt; x += v * dt; pts.push(x);
    if (i > 40 && Math.abs(x - 1) < .002 && Math.abs(v) < .03) break;
  }
  const n = 40, out = [];
  for (let i = 0; i <= n; i++) out.push(+pts[Math.round(i / n * (pts.length - 1))].toFixed(4));
  out[0] = 0; out[n] = 1;
  return { ease: `linear(${out.join(',')})`, ms: Math.round(pts.length * dt * 1000) };
}
const SPRING = {};
function makeSprings() {
  const milk = OPT.mat === 'milk';
  SPRING.soft = springCurve(milk ? 200 : 220, milk ? 19 : 24);
  SPRING.jelly = springCurve(milk ? 260 : 300, milk ? 12 : 16);
  if (!CSS.supports('transition-timing-function', 'linear(0, 1)')) { SPRING.soft.ease = 'cubic-bezier(.2,.8,.2,1)'; SPRING.jelly.ease = 'cubic-bezier(.3,1.35,.4,1)'; }
  const s = document.documentElement.style;
  s.setProperty('--sp-soft', SPRING.soft.ease); s.setProperty('--sp-soft-d', SPRING.soft.ms + 'ms');
  s.setProperty('--sp-jelly', SPRING.jelly.ease); s.setProperty('--sp-jelly-d', SPRING.jelly.ms + 'ms');
}
function applyOpt() {
  const night = body.dataset.bg === 'night';
  body.dataset.bg = OPT.bg; body.dataset.mat = OPT.mat; body.dataset.motion = reduced() ? 'reduce' : 'full';
  makeSprings();
  if (night !== (OPT.bg === 'night')) setJelly();
}
applyOpt();

// 젤리 알약: 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다. 늘어나는 동안 두께가 조금 준다.
class Pill {
  constructor(el, axis) { this.el = el; this.axis = axis; this.a = null; this.b = null; this.va = 0; this.vb = 0; this.raf = 0; }
  to(a, b, cross, instant) {
    this.ta = a; this.tb = b; this.cross = cross;
    if (this.a === null || instant || reduced()) { cancelAnimationFrame(this.raf); this.a = a; this.b = b; this.va = this.vb = 0; this.draw(); return; }
    const fwd = (a + b) / 2 > (this.a + this.b) / 2;
    this.ka = fwd ? 150 : 430; this.kb = fwd ? 430 : 150;
    cancelAnimationFrame(this.raf); let last = performance.now();
    const step = now => {
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
      for (let i = 0; i < 4; i++) {
        const h = dt / 4, ca = 2 * Math.sqrt(this.ka) * .8, cb = 2 * Math.sqrt(this.kb) * .8;
        this.va += (-this.ka * (this.a - this.ta) - ca * this.va) * h; this.a += this.va * h;
        this.vb += (-this.kb * (this.b - this.tb) - cb * this.vb) * h; this.b += this.vb * h;
      }
      this.draw();
      if (Math.abs(this.a - this.ta) < .3 && Math.abs(this.b - this.tb) < .3 && Math.abs(this.va) < 3 && Math.abs(this.vb) < 3) { this.a = this.ta; this.b = this.tb; this.draw(); return; }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  draw() {
    const s = this.el.style, len = Math.max(8, this.b - this.a), tl = Math.max(1, this.tb - this.ta);
    const thin = Math.min(.16, Math.max(0, len - tl) / tl * .3), cs = this.cross[1] * (1 - thin), co = this.cross[0] + (this.cross[1] - cs) / 2;
    if (this.axis === 'x') Object.assign(s, { left: this.a + 'px', width: len + 'px', top: co + 'px', height: cs + 'px' });
    else Object.assign(s, { top: this.a + 'px', height: len + 'px', left: co + 'px', width: cs + 'px' });
  }
}
function pillOn(pill, btn, instant) {
  if (!pill || !btn || !btn.offsetParent) return;
  const x = btn.offsetLeft, y = btn.offsetTop, w = btn.offsetWidth, h = btn.offsetHeight;
  if (pill.axis === 'x') pill.to(x, x + w, [y, h], instant); else pill.to(y, y + h, [x, w], instant);
}

// ── 그림 글자(선 아이콘) ──
const IC = {
  home: '<path d="M4 10.4 12 4l8 6.4V19a1.2 1.2 0 0 1-1.2 1.2H15v-5.4H9v5.4H5.2A1.2 1.2 0 0 1 4 19z"/>',
  chat: '<path d="M5.2 5h13.6a1.7 1.7 0 0 1 1.7 1.7v8.1a1.7 1.7 0 0 1-1.7 1.7h-8.2L6 20v-3.5h-.8a1.7 1.7 0 0 1-1.7-1.7V6.7A1.7 1.7 0 0 1 5.2 5z"/>',
  // 글자를 가려도 맞히는 상징으로(12-04 맹검 K57): SNS는 해시태그, 만들기는 촬영 슬레이트. 하트가 뜬 휴대폰은 글자를 가리면 무엇을 여는지 몰랐다(12-04 맹검 4차)
  sns: '<path d="M10 4.5 8.2 19.5M15.8 4.5 14 19.5M5.2 9.2h14M4.8 14.8h14"/>',
  make: '<path d="M4 10h16v8.4a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 18.4z"/><path d="m4 10-.5-2.4a1.2 1.2 0 0 1 .9-1.4L16.7 3.6a1.2 1.2 0 0 1 1.4.9l.5 2.4z"/><path d="m8.4 5.4 1.9 3.6M12.9 4.5l1.9 3.6"/>',
  people: '<circle cx="9" cy="8.6" r="3.1"/><path d="M3.6 19.2c.8-3 3-4.7 5.4-4.7s4.6 1.7 5.4 4.7"/><path d="M15.6 5.7a3 3 0 0 1 0 5.8M17.2 14.8c1.7.5 2.9 1.9 3.3 4.4"/>',
  company: '<path d="M5 20V6.6L12 4l7 2.6V20"/><path d="M3.5 20h17M10 20v-3.6h4V20M9 9.5h1.5M13.5 9.5H15M9 13h1.5M13.5 13H15"/>',
  admin: '<path d="M4 7.5h9.5M17.5 7.5H20M4 16.5h2.5M10.5 16.5H20"/><circle cx="15.5" cy="7.5" r="2"/><circle cx="8.5" cy="16.5" r="2"/>',
  find: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  arrow: '<path d="M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  play: '<path d="M8.6 5.8v12.4a.8.8 0 0 0 1.2.7l9.6-6.2a.8.8 0 0 0 0-1.4L9.8 5.1a.8.8 0 0 0-1.2.7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8.5 6.5v11M15.5 6.5v11"/>',
  out: '<path d="M14 5h4.5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h9"/>',
  card: '<rect x="3.5" y="6" width="17" height="12.5" rx="3"/><path d="M3.5 10h17"/>',
  heart: '<path d="M12 19s-7-4.3-7-9.4A3.9 3.9 0 0 1 12 7.5a3.9 3.9 0 0 1 7 2.1C19 14.7 12 19 12 19z"/>',
  doc: '<path d="M7 3.8h6.5L18 8.3v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.8a1 1 0 0 1 1-1z"/><path d="M13 4v4.5h4.5"/>',
  flow: '<path d="M5 6.5h6M5 12h10M5 17.5h14"/>',
  pulse: '<path d="M3.5 12.5h4l2-5 4 10 2-5h5"/>',
  gear: '<path d="M12 8.6a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8z"/><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.6"/><path d="m4.6 7.2 7.4 5.8 7.4-5.8"/>',
};
const ic = (k, sw = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;

// ── 자리 아이콘(메뉴, 관리): 먹 조각(b) 위에 유리 조각(f)이 겹친다. 겹친 자리는 먹이 유리 너머로 흐려져 비친다. d는 유리 위에 얹는 먹 무늬 ──
// 선 아이콘 한 벌이 어느 앱에나 있는 모습이라 우리 것으로 다시 그렸다(12-04 카본과 GPT 모두 지적)
const LN = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const HEART = '<path d="M16.6 22.3c-.3 0-.5-.1-.7-.2-2.7-1.7-5-3.9-5-6.5a3.3 3.3 0 0 1 5.7-2.3 3.3 3.3 0 0 1 5.7 2.3c0 2.6-2.3 4.8-5 6.5-.2.1-.4.2-.7.2z"/>';
const GI = {
  home: { b: '<path d="M2.3 11c0-.9.4-1.7 1-2.3l5.9-5.3a3.2 3.2 0 0 1 4.3 0l5.9 5.3c.6.6 1 1.4 1 2.3v5.5a3.2 3.2 0 0 1-3.2 3.2H5.5a3.2 3.2 0 0 1-3.2-3.2z"/>', f: '<rect x="11.2" y="11.4" width="10.6" height="10.6" rx="3.4"/>', d: '' },
  chat: { b: '<path d="M12.2 2.6h5.6a3.9 3.9 0 0 1 3.9 3.9v3.6a3.9 3.9 0 0 1-2.4 3.6v2.2c0 .6-.7.9-1.1.5L15.6 14h-3.4a3.9 3.9 0 0 1-3.9-3.9V6.5a3.9 3.9 0 0 1 3.9-3.9z"/>', f: '<path d="M6.4 8h6.8a4.1 4.1 0 0 1 4.1 4.1v2.8a4.1 4.1 0 0 1-4.1 4.1h-2.9l-3 2.6c-.5.4-1.2.1-1.2-.5V19a4.1 4.1 0 0 1-3.8-4.1v-2.8A4.1 4.1 0 0 1 6.4 8z"/>', d: '' },
  sns: { b: `<path d="M9.9 3.6 7.7 18.4M17 3.6l-2.2 14.8M4 8.3h16M3 13.9h16" ${LN} stroke-width="2.6"/>`, f: HEART, d: '' },
  make: { b: '<rect x="2.8" y="9" width="18.4" height="12.2" rx="3.2"/>', f: '<rect x="2.6" y="4.7" width="18.6" height="6.2" rx="2.6" transform="rotate(-11 4 10)"/>', d: `<path d="m8.3 4.9 2 3.9M13.7 3.9l2 3.9" ${LN} stroke-width="1.9"/>` },
  people: { b: '<circle cx="15.8" cy="6.9" r="3.7"/><path d="M9.4 18.3c0-4.2 2.8-6.6 6.4-6.6s6.4 2.4 6.4 6.6c0 .7-.5 1.2-1.2 1.2H10.6c-.7 0-1.2-.5-1.2-1.2z"/>', f: '<circle cx="8.7" cy="9.1" r="3.9"/><path d="M1.8 20.6c0-4.4 3-6.8 6.9-6.8s6.9 2.4 6.9 6.8c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z"/>', d: '' },
  company: { b: '<rect x="9.6" y="2.4" width="11.6" height="18.8" rx="3"/>', f: '<rect x="2.8" y="9.2" width="11" height="12.6" rx="3"/>', d: `<path d="M6.5 13.3h3.6M6.5 17.2h3.6" ${LN} stroke-width="1.9"/>` },
  admin: { b: `<path d="M3.4 7.7h17.2M3.4 16.3h17.2" ${LN} stroke-width="2.6"/>`, f: '<circle cx="15.7" cy="7.7" r="4.1"/><circle cx="8.3" cy="16.3" r="4.1"/>', d: '' },
  find: { b: `<path d="m15.4 15.4 4.8 4.8" ${LN} stroke-width="3.2"/><circle cx="10.6" cy="10.6" r="6.9" fill="none" stroke="currentColor" stroke-width="2.5"/>`, f: '<circle cx="10.6" cy="10.6" r="5.7"/>', d: '' },
  card: { b: '<rect x="6" y="3" width="15.6" height="11.6" rx="3.2"/>', f: '<rect x="2.4" y="8.4" width="16.2" height="12.4" rx="3.4"/>', d: `<path d="M6.2 13h5.4" ${LN} stroke-width="1.9"/>` },
  shield: { b: '<path d="M9.6 2.7a2.6 2.6 0 0 1 1.8 0l5.4 2a2.6 2.6 0 0 1 1.7 2.4v4.1c0 4.3-2.7 7.4-6.9 9.2-.7.3-1.5.3-2.2 0-4.2-1.8-6.9-4.9-6.9-9.2V7.1a2.6 2.6 0 0 1 1.7-2.4z"/>', f: '<circle cx="16.6" cy="16.6" r="5.4"/>', d: `<path d="m14.3 16.7 1.7 1.7 2.9-3.2" ${LN} stroke-width="1.9"/>` },
  heart: { b: '<rect x="2.6" y="2.8" width="15.2" height="15.2" rx="4"/>', f: HEART, d: '' },
  doc: { b: '<rect x="3" y="2.4" width="14" height="18.4" rx="3.4"/>', f: '<path d="M12.4 9.2h6.8c1 0 1.8.8 1.8 1.8v10.3c0 .8-.9 1.2-1.5.7l-3.7-3-3.7 3c-.6.5-1.5.1-1.5-.7V11c0-1 .8-1.8 1.8-1.8z"/>', d: '' },
  flow: { b: `<circle cx="6.6" cy="6.2" r="4"/><path d="M6.6 8v4.8a4 4 0 0 0 4 4H16" ${LN} stroke-width="2.6"/>`, f: '<circle cx="16.8" cy="16.6" r="5"/>', d: '' },
  pulse: { b: `<path d="M2.6 12.4h3.6l3-7 4.8 13.2 2.6-6.2h4.8" ${LN} stroke-width="2.7"/>`, f: '<circle cx="18" cy="12.4" r="4.2"/>', d: '' },
  gear: { b: '<rect x="2" y="6.8" width="19" height="10.4" rx="5.2"/>', f: '<circle cx="16" cy="12" r="6.4"/>', d: '' },
};
let giN = 0;
// f가 여럿이면(사람, 조절 손잡이) 한 덩어리 유리로 본다
function gi(k) {
  const g = GI[k], n = ++giN;
  return `<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><defs><mask id="gm${n}" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><rect x="-2" y="-2" width="28" height="28" fill="#fff"/><g fill="#000">${g.f}</g></mask><clipPath id="gc${n}">${g.f}</clipPath></defs><g fill="currentColor" mask="url(#gm${n})">${g.b}</g><g class="gi-f">${g.f}</g><g clip-path="url(#gc${n})"><g class="gi-b">${g.b}</g><g class="gi-h">${g.f}</g></g>${g.d ? `<g fill="currentColor">${g.d}</g>` : ''}</svg>`;
}
// 방 오브제 미니: 카드 머리와 사람 줄에서 선반의 그 오브제로 방과 회사를 알린다(색 네모만 두니 얼룩처럼 보였다, 12-04 카본)
const CO_OBJ = { LAB: 'lab', SHIFT: 'shift', PULSE: 'pulse', PATH: 'path', SYNK: 'lounge' };
const objIc = id => `<img class="obj-ic" src="${A.jelly}${id}-ic.webp" alt="" width="30" height="30">`;

const TABS = [
  { id: 'home', label: '사무실', ic: 'home' },
  { id: 'messenger', label: '메신저', ic: 'chat', wait: true },
  { id: 'sns', label: 'SNS', ic: 'sns' },
  { id: 'make', label: '만들기', ic: 'make' },
  { id: 'people', label: '사람', ic: 'people' },
  { id: 'company', label: '회사', ic: 'company' },
];
const ADMIN = [
  { id: 'admin', label: '관리자', ic: 'shield' }, { id: 'shared', label: '공유한 게시물', ic: 'heart' }, { id: 'collected', label: '수집 자료', ic: 'doc' },
  { id: 'flow', label: '워크플로우 계기판', ic: 'flow' }, { id: 'health', label: '시스템 건강', ic: 'pulse' }, { id: 'settings', label: '설정', ic: 'gear' },
];
const SOON = '이번 시안은 사무실과 사람까지 지었어요. 이 방도 같은 유리 독, 젤리 단추, 우윳빛 창으로 다시 짓습니다.';

// ── 상태 ──
// 「나중에」는 솔리오에만 둔다(결정 2026-11-25). 워크스페이스에서는 뒤에 보이는 카드를 누르면 그 카드가 앞으로 나온다
const Q = { screen: 'lobby', tab: 'home', done: [], pin: null, room: null, noteFor: '', clockIn: '09:12', toastUndo: false };
const byId = id => ITEMS.find(i => i.id === id);
function queueAll() {
  const left = ITEMS.filter(i => !Q.done.includes(i.id));
  return left.sort((a, b) => ((b.id === Q.pin) - (a.id === Q.pin)) || (a.rank - b.rank) || (ITEMS.indexOf(a) - ITEMS.indexOf(b)));
}
const visible = () => (Q.room ? queueAll().filter(i => i.rooms.includes(Q.room)) : queueAll());
const roomById = id => ROOMS.find(r => r.id === id);
// 카드는 한 방에만 산다. 카드 이름표, 색, 끝낸 일 집계는 모두 그 방으로 부른다(회사 영문은 처음 보는 사람이 모른다, 12-04 맹검 2차)
const roomOf = item => roomById(item.rooms[0]);

// ── 날짜와 시각 ──
const fixedT = params.get('t');
function nowHM() {
  if (fixedT && /^\d{4}$/.test(fixedT)) return fixedT.slice(0, 2) + ':' + fixedT.slice(2);
  const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
// 휴대폰은 바로 위 상태 줄에 시각이 있으니 날짜만 적는다
function paintTime() {
  const d = new Date(), t = `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일${isPhone() ? '' : ' ' + nowHM()}`, el = $('#today');
  if (el.textContent !== t) el.textContent = t;
}
setInterval(() => { if (Q.screen === 'app') paintTime(); $('#sbTime').textContent = nowHM().replace(/^0/, ''); }, 1000);
$('#sbTime').textContent = nowHM().replace(/^0/, '');

// 수 하나를 굴려 바꾼다(끝낸 카드 수)
function roll(el, text) {
  if (!el) return;
  if (el.dataset.v === String(text)) return;
  const first = el.dataset.v == null; el.dataset.v = String(text);
  if (first || reduced()) { el.textContent = text; return; }
  const up = Number(text) > Number(el.textContent);
  el.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${up ? -40 : 40}%)`, opacity: 0 }], { duration: 160, easing: 'ease-in' }).onfinish = () => {
    el.textContent = text;
    el.animate([{ transform: `translateY(${up ? 50 : -50}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: SPRING.jelly.ease });
  };
}

// ── 머리: 두 줄 글이 묻고 큰 수가 답한다. 큰 시계를 세우니 급한 카드보다 시각이 먼저 보였다(12-05) ──
let countR, greetT;
// 바뀐 자리만 옅게 미끄러져 바뀐다. 줄면 위에서, 늘면 아래에서 온다. 「장」은 숫자 폭이 바뀐 만큼 따라 옮긴다
function drawCount(n, calm) {
  const el = $('#countN'), s = String(n), was = el.dataset.v; if (was === s) return;
  el.dataset.v = s; $('#count').dataset.len = s.length;
  if (was == null || calm || reduced() || was.length !== s.length) { el.innerHTML = [...s].map(ch => `<span class="dg"><span>${ch}</span></span>`).join(''); return; }
  const unit = $('#count small'), x0 = unit.offsetLeft, dir = n > Number(was) ? 1 : -1;
  [...s].forEach((ch, i) => {
    const box = el.children[i], old = box.lastElementChild; if (old.textContent === ch) return;
    const nu = document.createElement('span'); nu.textContent = ch; box.appendChild(nu); old.classList.add('off');
    old.animate([{ transform: 'none', opacity: 1, filter: 'blur(0)' }, { transform: `translateY(${-dir * 12}%)`, opacity: 0, filter: 'blur(5px)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).onfinish = () => old.remove();
    nu.animate([{ transform: `translateY(${dir * 14}%)`, opacity: 0, filter: 'blur(5px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], { duration: 460, delay: 90, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  });
  const dx = x0 - unit.offsetLeft; if (dx) unit.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: SPRING.soft.ms, easing: SPRING.soft.ease });
}
// beat를 주면 0부터 세어 올라간다. 카드가 한 장씩 놓이거나 지갑에서 올라오는 때(at)와 박자(step)에 맞춘다. 화면이 밀려도 어긋나지 않게 시각으로 센다
function paintCount(n, beat) {
  cancelAnimationFrame(countR);
  if (!beat || reduced() || n < 2) { drawCount(n); return; }
  drawCount(0, true);
  const run = now => { const v = Math.min(n, Math.max(0, Math.floor((now - beat.at) / beat.step) + 1)); drawCount(v, v < n); if (v < n) countR = requestAnimationFrame(run); };
  countR = requestAnimationFrame(run);
}
function paintGreet(fade = true) {
  clearTimeout(greetT);
  const room = Q.room && roomById(Q.room), n = visible().length, did = Q.done.filter(id => !room || byId(id).rooms.includes(room.id)).length, num = n || did;
  const a = room ? room.name + (n ? '에' : '에서') : USER.name + '님,', b = (room ? '' : '오늘 ') + (n ? (room ? '남은' : '넘길') : '끝낸') + ' 카드는';
  const h = $('#greet'), all = $('#shelfAll'), scope = room ? room.id : 'all', key = scope + (n ? '' : '0'), was = h.dataset.key;
  h.setAttribute('aria-label', `${a} ${b} ${num}장`);
  // 방을 고른 동안에만 큰 수 옆에 「모든 카드 보기」를 둔다(선반 오른쪽 위에 홀로 떠 있었다, 12-04 맹검 2차)
  const swap = beat => { h.innerHTML = `${esc(a)} <br>${esc(b)}`; h.dataset.key = key; all.hidden = !room; paintCount(num, beat); };
  if (was === key) { paintCount(num); return; }
  if (!fade || reduced() || !was) { swap(); return; }
  const turn = beat => h.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(4px)' }], { duration: 150, easing: 'ease-in' }).finished.then(() => {
    if (h.dataset.key === key) return;
    swap(beat); [h, all].forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 50, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
  }, () => {});
  // 마지막 카드를 넘기면 수가 0이 된 뒤, 글이 「끝낸 카드는」으로 바뀌고 지갑에서 올라오는 카드를 세어 올라간다
  if (!n && was === scope && did > 1) { const at = performance.now() + FAN.late + 60; paintCount(0); greetT = setTimeout(() => turn({ at, step: FAN.step }), FAN.late - 130); } else turn();
}
// 지갑에서 카드가 올라오는 때: 방을 골라 볼 때는 바로, 마지막 카드를 막 넘겼을 때는 그 카드가 내려간 뒤
const FAN = { soon: 160, late: 640, step: 70 };

// ── 끝낸 카드 줄: 끝낸 카드마다 회사 색 구슬이 날아와 녹아 붙는다 ──
// 녹아 붙는 모습은 구슬이 닿은 때(land)에만 보인다. 처음 그릴 때도 녹이니 이미 끝낸 조각들이 둥글게 겹쳐 울퉁불퉁했다(12-04 맹검 4차)
function paintMeter(land) {
  const goo = $('#goo'), total = ITEMS.length, seg = goo.clientWidth / total;
  roll($('#doneN'), Q.done.length); $('#doneOf').textContent = `/ ${total}`;
  let fresh = false;
  Q.done.forEach((id, i) => {
    let el = goo.querySelector(`[data-id="${id}"]`);
    if (!el) {
      el = document.createElement('i'); el.dataset.id = id; el.dataset.room = roomOf(byId(id)).id; el.style.setProperty('--c', roomOf(byId(id)).color);
      el.style.left = (i * seg) + 'px'; el.style.width = '12px'; goo.appendChild(el);
      void el.offsetWidth; fresh = true;
    } else el.style.left = (i * seg) + 'px';
  });
  [...goo.children].forEach(el => { if (!Q.done.includes(el.dataset.id)) el.remove(); });
  if (fresh && land && !reduced()) { goo.classList.add('melt'); clearTimeout(goo._t); goo._t = setTimeout(() => { goo.classList.remove('melt'); setSegs(); }, 1100); }
  setSegs();
  // 쉬는 동안은 조각 사이에 2px 틈을 둬 몇 장 찼는지 센다(다 찬 줄에서 조각 경계가 흐렸다, 12-04 맹검 3차)
  function setSegs() { const melt = goo.classList.contains('melt'); [...goo.children].forEach((el, i) => { el.style.width = (melt ? seg + 5 : seg - (i === total - 1 ? 0 : 2)) + 'px'; }); }
  // 다 끝낸 날은 줄이 마지막 구슬을 녹여 붙인 뒤 물러난다. 오른쪽 영수증도 「오늘 끝낸 일」과 큰 장수를 보여 완료의 중심이 둘로 갈렸다(12-04 맹검 4차)
  const m = $('#meter'), end = !queueAll().length;
  $('#home')?.classList.toggle('end', end);
  clearTimeout(m._t);
  if (!end) {
    if (m._a) { m._a.cancel(); m._a = null; m.style.overflow = ''; }
    if (m.hidden) { m.hidden = false; if (!reduced()) m.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }); }
  } else if (!m.hidden) {
    if (!land || reduced()) m.hidden = true;
    else m._t = setTimeout(() => {
      const mt = getComputedStyle(m).marginTop; m.style.overflow = 'hidden';
      const a = m._a = m.animate([{ opacity: 1, height: m.offsetHeight + 'px', marginTop: mt }, { opacity: 0, height: '0px', marginTop: '0px' }], { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      a.finished.then(() => { if (m._a !== a) return; m._a = null; if (!queueAll().length) m.hidden = true; a.cancel(); m.style.overflow = ''; paintMini(); }, () => {});
    }, 1300);
  }
  paintMini();
}
function flyBead(from, color, i, done) {
  const goo = $('#goo'), toMini = $('#mini')?.classList.contains('on');
  if (reduced() || !from || (!toMini && !goo.offsetParent)) { done(); return; }
  // 휴대폰에서 작은 머리 줄이 붙어 있으면 줄은 그 밑에 가려 있으니, 구슬은 머리 줄의 끝낸 일 수로 날아간다
  const gr = (toMini ? $('#miniN') : goo).getBoundingClientRect(), fr = from.getBoundingClientRect(), seg = gr.width / ITEMS.length;
  const x0 = fr.left + fr.width / 2 - 7, y0 = fr.top + fr.height / 2 - 7, x1 = toMini ? gr.left + gr.width / 2 - 7 : gr.left + i * seg, y1 = gr.top + gr.height / 2 - 7;
  const mx = (x0 + x1) / 2, my = Math.min(y0, y1) - Math.min(160, Math.abs(x1 - x0) * .3);
  const b = document.createElement('i'); b.className = 'bead'; b.style.setProperty('--c', color); document.body.appendChild(b);
  const kf = [];
  for (let s = 0; s <= 20; s++) {
    const t = s / 20, x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t * t * x1, y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t * t * y1;
    const sq = t > .9 ? 1 + (t - .9) * 3 : 1;
    kf.push({ transform: `translate(${x}px,${y}px) scale(${(1 + Math.sin(t * Math.PI) * .28) * sq}, ${(1 + Math.sin(t * Math.PI) * .28) / sq})` });
  }
  b.animate(kf, { duration: 700, easing: 'cubic-bezier(.4,.1,.35,1)' }).onfinish = () => { b.remove(); done(); };
}

// ── 지갑 카드 ──
const ARROW = ic('arrow', 1.9);
function picHTML(item) {
  if (item.img) {
    const src = IMG[item.img];
    // 영상 일은 표지 왼쪽 아래에 재생 단추와 길이를 단다(「첫 3초를 보라는데 어디서 트는지 모른다」, 12-04 맹검 3차)
    const play = item.play ? `<button class="play" type="button" data-cover="${item.id}" data-len="${item.play}" aria-label="재생, ${item.play}">${ic('play')}${ic('pause', 2.4)}<b>${item.play}</b></button><span class="prog" aria-hidden="true"><i></i></span>` : '';
    return item.shape === 'tall'
      ? `<figure class="pic tall"><img class="full" src="${src}" alt="${esc(item.title)} 표지">${play}</figure>`
      : `<figure class="pic"><img class="full" src="${src}" alt="${esc(item.title)} 장면">${play}</figure>`;
  }
  return `<figure class="pic big" aria-hidden="true"><b>${esc(item.big)}</b>${item.bigUnit ? `<small>${esc(item.bigUnit)}</small>` : ''}</figure>`;
}
// 표지 재생: 시안에서는 아래 가는 줄이 차고 시간이 흐르며 표지가 아주 천천히 다가온다. 다시 누르면 멈추고, 카드가 앞에서 물러나면 처음으로 돌린다.
const secOf = s => { const [m, x] = String(s).split(':').map(Number); return m * 60 + x; };
const clockOf = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function togglePlay(fig) {
  if (!fig) return;
  const btn = fig.querySelector('.play');
  if (!fig._a) {
    const ms = secOf(btn.dataset.len) * 1000;
    fig._a = [fig.querySelector('.prog i').animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms, fill: 'forwards' })];
    if (!reduced()) fig._a.push(fig.querySelector('img.full').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }], { duration: ms, fill: 'forwards' }));
    fig._a[0].onfinish = () => stopPlay(fig);
    fig.classList.add('started');
  } else fig._a.forEach(a => fig.classList.contains('playing') ? a.pause() : a.play());
  const on = fig.classList.toggle('playing');
  btn.setAttribute('aria-label', on ? '멈춤' : '재생');
  if (on) tickPlay(fig);
}
function tickPlay(fig) {
  if (!fig._a || !fig.classList.contains('playing')) return;
  fig.querySelector('.play b').textContent = clockOf((fig._a[0].currentTime || 0) / 1000);
  requestAnimationFrame(() => tickPlay(fig));
}
function stopPlay(fig) {
  if (!fig || !fig._a) return;
  fig._a.forEach(a => a.cancel()); fig._a = null;
  fig.classList.remove('playing', 'started');
  const btn = fig.querySelector('.play');
  btn.querySelector('b').textContent = btn.dataset.len; btn.setAttribute('aria-label', `재생, ${btn.dataset.len}`);
}
let lastCard = false; // 마지막 카드를 막 넘긴 참인지
function cardEl(item) {
  const el = document.createElement('article');
  el.className = 'card mk' + (item.shape === 'tall' ? ' tall' : ''); el.dataset.id = item.id; el.style.setProperty('--c', roomOf(item).color);
  const acts = item.acts.map(a => `<button class="${a.primary ? 'jb' : 'wb'}" type="button" data-act="${a.k}" data-id="${item.id}">${esc(a.label)}${a.primary ? ARROW : ''}</button>`).join('');
  // 부른 사람 줄은 상태 줄에 같은 이름이 없을 때만 둔다(「김하린」이 제목 위아래에 두 번 나왔다, 12-04 맹검 3차)
  el.innerHTML = `<header class="hd"><span class="n"></span>${objIc(roomOf(item).id)}<span class="co">${esc(roomOf(item).name)}</span><span class="t">${esc(item.title)}</span><span class="d${item.late ? ' late' : ''}">${esc(item.due)}${item.late ? ' 지남' : ''}</span></header>
  <div class="bd">${picHTML(item)}<div class="tx">
    <span class="flag${item.rank < 2 ? '' : ' calm'}"><i></i>${esc(item.why)}<span>${esc(item.kind)}</span></span>
    <h2>${esc(item.title)}</h2>
    ${item.who && !item.why.includes(item.who) ? `<p class="who">${esc(item.who)}</p>` : ''}
    <p class="body">${esc(item.body)}</p>
    <div class="acts">${acts}</div>
    <p class="keys"><kbd>Enter</kbd><span>${esc(item.acts[0].label)}</span></p>
  </div></div>`;
  el.addEventListener('click', e => { if (e.target.closest('button,textarea')) return; if (!el.classList.contains('front')) bringFront(item.id); });
  return el;
}
const cardOf = id => $(`.card[data-id="${id}"]`);
function paintDeck() {
  const deck = $('#deck');
  if (!deck.querySelector('.card')) ITEMS.forEach(i => deck.insertBefore(cardEl(i), $('#deckEmpty')));
  const vis = visible(), all = queueAll();
  // 휴대폰에서는 뒤에 엿보이는 카드 수만큼만 덱 위를 비운다(--pn). 방을 골라 한 장만 남으면 머리 줄 밑에 빈 띠가 남았다(12-04 사무실 4차 뒤 직접 찾음)
  deck.style.setProperty('--pn', String(Math.min(Math.max(vis.length - 1, 0), 3)));
  $$('.card', deck).forEach(el => {
    const id = el.dataset.id, at = vis.findIndex(i => i.id === id);
    el.classList.toggle('front', at === 0);
    if (at !== 0) stopPlay(el.querySelector('.pic'));
    el.classList.toggle('noting', Q.noteFor === id && at === 0);
    if (at < 0) {
      el.style.opacity = '0'; el.style.pointerEvents = 'none'; el.style.zIndex = '1'; el.inert = true;
      el.style.transform = Q.done.includes(id) ? 'translateY(calc(var(--peek) * .8)) scale(.94)' : 'translateY(calc(var(--peek) * .6)) scale(.96)';
      return;
    }
    el.inert = false;
    const k = Math.min(at, 4);
    el.style.zIndex = String(100 - at); el.style.opacity = at > 3 ? '0' : '1'; el.style.pointerEvents = at > 3 ? 'none' : '';
    el.style.transform = `translateY(calc(var(--peek) * ${-k})) scale(${(1 - k * .04).toFixed(3)})`;
    el.style.filter = k ? `brightness(${(1 - k * .015).toFixed(3)})` : '';
    // 순번은 모든 카드를 볼 때만 적는다. 방을 고르면 한 장만 남는데 머리의 「03」이 방 이름보다 먼저 튀었다(12-04 맹검 4차)
    el.querySelector('.n').textContent = Q.room ? '' : String(all.findIndex(i => i.id === id) + 1).padStart(2, '0');
    el.setAttribute('aria-label', `${at + 1}번째 카드, ${byId(id).title}`);
    paintNote(el, id);
  });
  const em = $('#deckEmpty');
  em.classList.toggle('on', !vis.length);
  // 넘길 카드가 없으면 끝낸 카드가 유리 지갑에서 부채로 올라온다. 방별 장수를 줄로 적으니 하루를 마친 순간이 표 한 장으로 끝났다(12-04 카본)
  const ids = vis.length ? [] : Q.done.filter(id => !Q.room || byId(id).rooms.includes(Q.room)), fan = $('#fan');
  em.classList.toggle('wallet', !!ids.length);
  if (!vis.length && fan.dataset.ids !== ids.join()) {
    fan.dataset.ids = ids.join();
    // 카드 위에 손을 올리면 그 카드의 제목을 지갑에 적는다
    const tip = em.querySelector('p'), hint = '카드를 누르면 다시 꺼내요', tell = (t, on) => { tip.textContent = t; tip.classList.toggle('on', on); }; tell(hint, false);
    fan.onpointerover = fan.onfocusin = e => { const b = e.target.closest('[data-back]'); if (b) tell(byId(b.dataset.back).title, true); };
    fan.onpointerleave = fan.onfocusout = () => tell(hint, false);
    fan.style.setProperty('--m', (ids.length - 1) / 2); fan.style.setProperty('--fd', (lastCard ? FAN.late : FAN.soon) + 'ms'); fan.style.setProperty('--fs2', FAN.step + 'ms');
    fan.innerHTML = ids.map((id, i) => { const it = byId(id); return `<li style="--i:${i};--c:${roomOf(it).color}"><button type="button" data-back="${id}" aria-label="${esc(it.title)}, 다시 꺼내기"><img${it.img ? '' : ' class="ob"'} src="${it.img ? IMG[it.img] : `${A.jelly}${roomOf(it).id}-end.webp`}" alt=""></button></li>`; }).join('');
  }
  fitDeck();
}
// 휴대폰에서 카드는 그림과 글 높이만큼만 선다. 고정 높이에서는 단추만 아래로 밀려 가운데가 비었다(12-04 맹검 2차, 넓은 그림 카드까지 12-04 마지막 확인).
// 고칠 점을 적는 동안도 같다. 원래 높이에서는 제목과 적는 칸 사이가 비고 보내기 단추가 탭 막대 뒤로 숨었다.
function fitDeck() {
  const deck = $('#deck'); if (!deck) return;
  const f = deck.querySelector('.card.front');
  if (!isPhone() || !f) { deck.style.removeProperty('--cardH'); return; }
  if (!deck.getClientRects().length) return; // 사무실이 가려져 있을 때는 재지 않는다
  const was = f.style.height; f.style.height = 'auto';
  // 높이는 변형 전 자리로 잰다. 앞으로 나오는 카드는 아직 작게 줄어든 채라 둘레 상자로 재면 단추가 잘렸다(12-04 휴대폰 방 고름)
  let h = f.offsetHeight;
  if (!f.classList.contains('tall')) {
    // 넓은 그림 카드의 글 칸은 제 높이로 크기를 재지 못한다. 원래 높이로 세워 글과 단추 사이의 남는 빈칸만 걷는다
    f.style.minHeight = '452px';
    const a = f.querySelector('.acts'), end = Math.max(...[...a.parentElement.children].filter(e => e !== a).map(e => e.offsetTop + e.offsetHeight));
    h = 452 - Math.max(0, a.offsetTop + parseFloat(getComputedStyle(a).paddingTop) - end - (f.classList.contains('noting') ? 14 : 26));
    f.style.minHeight = '';
  }
  f.style.height = was;
  deck.style.setProperty('--cardH', Math.max(300, Math.min(452, h)) + 'px');
}
function paintNote(el, id) {
  const acts = el.querySelector('.acts'), item = byId(id);
  const want = Q.noteFor === id;
  if (want === !!acts.querySelector('.note')) return;
  if (want) {
    acts.innerHTML = `<div class="note" style="width:100%"><textarea aria-label="고칠 점" placeholder="무엇을 고치면 될까요?"></textarea><div class="row"><button class="jb sm" type="button" data-send-note="${id}">보내기${ARROW}</button><button class="wb sm" type="button" data-note-cancel>취소</button></div></div>`;
    const n = acts.querySelector('.note');
    if (!reduced()) n.animate([{ opacity: 0, transform: 'translateY(10px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: SPRING.jelly.ms, easing: SPRING.jelly.ease });
    setTimeout(() => n.querySelector('textarea').focus(), 60);
  } else {
    acts.innerHTML = item.acts.map(a => `<button class="${a.primary ? 'jb' : 'wb'}" type="button" data-act="${a.k}" data-id="${item.id}">${esc(a.label)}${a.primary ? ARROW : ''}</button>`).join('');
  }
}
function bringFront(id) {
  if (Q.room && !byId(id).rooms.includes(Q.room)) pickRoom(Q.room);
  Q.pin = id; Q.noteFor = ''; paintDeck(); paintGreet();
}

// ── 처리 ──
function act(id, k) {
  const item = byId(id), a = item?.acts.find(x => x.k === k); if (!a) return;
  if (k === 'note') { Q.noteFor = Q.noteFor === id ? '' : id; paintDeck(); return; }
  if (k === 'chat') { goTab('messenger'); return; }
  if (!a.done) { say(k === 'open' ? '자료가 옆 창으로 열려요. 시안에서는 여기까지 지었어요.' : '시안에서는 여기까지 지었어요.', { plain: true }); return; }
  finish(id, a.done);
}
function sendNote(id) {
  const box = cardOf(id)?.querySelector('textarea');
  if (box && !box.value.trim()) { box.focus(); box.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 260 }); say('고칠 점을 한 줄 적어 주세요.', { plain: true }); return; }
  finish(id, byId(id).acts.find(a => a.k === 'note')?.done || '고칠 점을 보냈어요');
}
function finish(id, text) {
  const el = cardOf(id), item = byId(id), from = el?.querySelector('.jb') || el;
  const slot = Q.done.length;
  if (Q.pin === id) Q.pin = null;
  Q.done.push(id); Q.noteFor = '';
  // 카드가 젤리처럼 한 번 눌렸다가 아래로 빠지고, 다음 카드가 스프링으로 앞에 선다
  if (el && !reduced()) {
    el.classList.add('leaving');
    el.animate([{ transform: el.style.transform, opacity: 1 }, { transform: 'translateY(4px) scale(1.012,.972)', opacity: 1, filter: 'blur(0)', offset: .26 }, { transform: 'translateY(44px) scale(.94)', opacity: 0, filter: 'blur(9px)' }], { duration: 460, easing: 'cubic-bezier(.3,.7,.2,1)' }).finished.then(() => el.classList.remove('leaving'), () => el.classList.remove('leaving'));
  }
  flyBead(from, roomOf(item).color, slot, () => { paintMeter(true); chime('done'); });
  const hold = holdDeck();
  lastCard = true; paintDeck(); lastCard = false; paintGreet(); paintRoomCounts(true); hold();
  const left = queueAll().length;
  // 마지막 카드를 넘기면 바로 위 지갑에 「마지막 일 되돌리기」가 있으니, 알림에는 되돌리기를 겹쳐 두지 않는다
  say(left ? text : `${text}. 오늘 카드를 다 넘겼어요`, { undo: !!left });
  if (!left) setTimeout(() => chime('all'), 700);
}
// 휴대폰에서는 덱의 밑변을 붙잡아, 다음 카드의 단추가 방금 누른 자리에 온다.
// 카드 높이가 달라 단추가 90px쯤 오르내렸고, 같은 자리를 또 누르면 선반의 방이 골라지거나 단추가 탭 막대 뒤로 숨었다(12-04 마지막 확인)
function holdDeck() {
  const sc = $('#scroller'), deck = $('#deck');
  if (!isPhone()) return () => {};
  const edge = () => deck.offsetTop + deck.offsetHeight, e0 = edge(), s0 = sc.scrollTop;
  return () => {
    const end = performance.now() + 640; let go = true;
    const stop = () => { go = false; }; // 손가락으로 밀면 놓아 준다
    ['touchmove', 'wheel'].forEach(ev => sc.addEventListener(ev, stop, { once: true, passive: true }));
    const run = () => {
      if (go) sc.scrollTop = s0 + edge() - e0;
      if (go && performance.now() < end) requestAnimationFrame(run);
      else ['touchmove', 'wheel'].forEach(ev => sc.removeEventListener(ev, stop));
    };
    run();
  };
}
// 마지막 일을 되돌리거나(빈손), 지갑에서 고른 카드를 다시 꺼낸다(id)
function undo(id) {
  if (id) Q.done = Q.done.filter(x => x !== id); else id = Q.done.pop();
  if (!id) return;
  Q.pin = id; Q.noteFor = '';
  if (Q.room && !byId(id).rooms.includes(Q.room)) { Q.room = null; paintRoomSel(); }
  paintDeck(); paintGreet(); paintMeter(); paintRoomCounts();
  say('되돌렸어요. 그 카드가 다시 맨 앞에 있어요', { plain: true });
}

// ── 알림 섬 ──
let islandT, islandF = 0;
// keep을 주면 자리 방식(카드 밑 'under' 또는 머리 줄 밑)은 그대로 두고 자리만 다시 잰다
function placeIsland(keep) {
  const el = $('#island');
  // 사무실(PC)에서는 방금 넘긴 카드 바로 밑에 뜬다. 가운데 위에 띄우니 뒤에 쌓인 카드 제목을 가렸다(12-04 마지막 확인)
  const home = Q.screen !== 'lobby' && Q.tab === 'home', phone = isPhone(), box = $('#device'), dv = box.getBoundingClientRect(), dk = $('#deck').getBoundingClientRect(), k = dv.width / (box.offsetWidth || 1) || 1;
  // 카드와 선반 사이 빈틈의 가운데에 선다. 옆 패널 폭에서 알림이 선반의 오브제를 덮었다(12-04 마지막 확인). 휴대폰에서는 카드와 탭 막대 사이가 빈틈이다
  // 휴대폰에서도 선반이 보이면 오브제 윗부분까지를 빈틈으로 셈한다. 탭 막대까지로 셈하니 알림이 가와 노트북의 윗머리를 덮었다(12-05 마지막 확인)
  const objTop = Math.min(...$$('.room .obj').map(o => { const r = o.getBoundingClientRect(); return r.top + r.height * .2; }));
  const tabTop = phone ? $('#tabbar').getBoundingClientRect().top : 0;
  const free = ((phone ? Math.min(tabTop, objTop) : objTop) - dk.bottom) / k;
  // 휴대폰에서도 카드 밑에 뜬다. 맨 위에 띄우니 방금 줄어든 큰 장수를 덮었다(12-05). 카드와 탭 막대 사이가 좁으면 머리 줄 밑에 뜬다.
  // 탭 막대 바로 위에 못 박으니 카드를 줄줄이 넘길 때 다음 카드의 단추를 세 번에 한 번꼴로 가렸다(12-04 마지막 확인)
  const under = keep ? keep === 'under' : home && (!phone || (tabTop - dk.bottom) / k >= 56);
  el.style.left = under ? (dk.left + dk.width / 2 - dv.left) / k + 'px' : '';
  el.style.top = under ? (dk.bottom - dv.top) / k + Math.max(phone ? 4 : -16, Math.min(22, (free - 48) / 2)) + 'px' : '';
  const top = home && !under, m = $('#mini');
  if (top) el.style.top = (parseFloat(getComputedStyle(m).top) || 0) + (m.classList.contains('on') ? m.offsetHeight : 0) + 8 + 'px';
  el.style.bottom = top || under ? 'auto' : '';
  return under ? 'under' : top ? 'top' : '';
}
function say(text, o = {}) {
  const el = $('#island'), mode = placeIsland();
  el.innerHTML = `${o.plain ? '' : `<span class="ok">${ic('check', 2.6)}</span>`}<span><i>${esc(text).replace(/\. /g, '.</i> <i>')}</i></span>${o.undo ? '<button type="button" data-undo>되돌리기</button>' : ''}`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  // 휴대폰에서는 카드를 넘기면 카드 묶음 높이가 0.45초에 걸쳐 바뀐다. 그동안 알림도 카드 밑변을 따라간다.
  // 바뀌기 전 밑변에 한 번만 놓으니 더 긴 다음 카드의 단추를 덮었다(12-05 마지막 확인, 430x932)
  cancelAnimationFrame(islandF);
  if (mode === 'under' && isPhone()) {
    const end = performance.now() + 560, run = () => { placeIsland(mode); if (performance.now() < end) islandF = requestAnimationFrame(run); };
    islandF = requestAnimationFrame(run);
  }
  clearTimeout(islandT); islandT = setTimeout(() => el.classList.remove('on'), o.undo ? 5200 : 3200);
}

// ── 방 선반 ──
function paintRooms() {
  const wrap = $('#rooms');
  wrap.innerHTML = ROOMS.map(r => `<button class="room" type="button" data-room="${r.id}" data-play="rest" style="--c:${r.color}" aria-pressed="false" title="${esc(r.job)}">
    <span class="obj"><img class="rest" alt="" draggable="false">${WEBKIT ? '<img class="anim" alt="" draggable="false">' : '<video muted playsinline preload="auto" aria-hidden="true"></video>'}<img class="end" alt="" draggable="false"></span>
    <span class="lb">${esc(r.name)}<b>0</b></span></button>`).join('');
  $$('.room', wrap).forEach(b => {
    const obj = b.querySelector('.obj'), v = b.querySelector('video');
    // 밤 한 벌이 아직 없으면 낮 그림으로, 그림이 아예 없으면 빈 젤리 칸으로
    $$('img.rest,img.end', obj).forEach(im => im.addEventListener('error', () => {
      if (/-n\.webp$/.test(im.src)) { im.src = im.src.replace(/-n\.webp$/, '.webp'); return; }
      if (im.classList.contains('rest')) { obj.classList.add('blank'); $$('img,video', obj).forEach(x => x.remove()); }
    }));
    if (v) {
      v.addEventListener('error', () => { if (/-n\.webm$/.test(v.src)) { v.src = v.src.replace(/-n\.webm$/, '.webm'); return; } b.dataset.novideo = ''; });
      if (!v.canPlayType('video/webm; codecs="vp09.00.10.08"')) b.dataset.novideo = '';
      v.addEventListener('ended', () => { if (stays(b)) b.dataset.play = 'end'; });
    }
  });
  setJelly();
  paintRoomCounts();
  const si = $('.shelf-in');
  if (si && !si._edge) { si._edge = true; si.addEventListener('scroll', shelfEdge, { passive: true }); new ResizeObserver(shelfEdge).observe(si); }
  shelfEdge();
}
// 휴대폰처럼 선반이 옆으로 밀릴 때는 더 있는 쪽 가장자리만 흐리게 한다(오른쪽 끝에서 비행기와 이름이 뚝 잘렸다, 12-04 맹검 2차)
function shelfEdge() { edgeFade($('.shelf-in')); }
// 옆으로 밀리는 줄(선반, 사람 화면 소속 고르기)은 더 있는 쪽 가장자리만 흐리게 한다
function edgeFade(el) {
  if (!el) return;
  const max = el.scrollWidth - el.clientWidth;
  el.dataset.edge = max <= 2 ? 'none' : el.scrollLeft < 4 ? 'start' : el.scrollLeft > max - 4 ? 'end' : 'mid';
}
// 바탕이 밤으로 바뀌거나 밤에서 돌아오면 그림자 색이 맞는 한 벌로 갈아 끼운다
function setJelly() {
  $$('.room').forEach(b => {
    const id = b.dataset.room, v = b.querySelector('video');
    $$('img.rest,img.end', b).forEach(im => { im.src = jsrc(id, im.classList.contains('rest') ? '-rest' : '-end', 'webp'); });
    if (v) v.src = jsrc(id, '', 'webm');
  });
}
// 남은 카드가 없는 방은 장수를 비운다. 다 끝낸 날 선반의 「0장」 여섯이 영수증의 끝낸 장수와 같은 단위로 읽혀 서로 대조하게 했다(12-04 맹검 사무실 5차)
// 그 방의 마지막 카드를 넘기면 오브제가 제 일을 한 번 하고, 일을 마친 모습으로 남는다. 선반만 봐도 어느 방이 끝났는지 안다
const roomDone = id => !queueAll().some(i => i.rooms.includes(id));
const stays = b => b.classList.contains('sel') || roomDone(b.dataset.room);
function restRoom(b, play) {
  const done = roomDone(b.dataset.room);
  if (done && play && b.dataset.play === 'rest') { playRoom(b); return; }
  if (b.dataset.play === 'play' && done) return;
  b.dataset.play = done ? 'end' : 'rest'; clearTimeout(b._end);
  const v = b.querySelector('video'), an = b.querySelector('.anim');
  if (v) { try { v.pause(); } catch {} } if (an) an.onload = null;
}
function paintRoomCounts(play) {
  const q = queueAll();
  $$('.room:not(.sel)').forEach(b => restRoom(b, play));
  $$('.room').forEach(b => { const r = roomById(b.dataset.room), n = q.filter(i => i.rooms.includes(r.id)).length; b.querySelector('.lb b').textContent = n ? n + '장' : ''; b.setAttribute('aria-label', n ? `${r.name}, 남은 카드 ${n}장` : `${r.name}, 남은 카드 없음`); });
}
function paintRoomSel() {
  $$('.room').forEach(b => { const on = b.dataset.room === Q.room; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); if (!on) restRoom(b); });
  $('#shelf').classList.toggle('picked', !!Q.room);
}
let playN = 0;
function playRoom(b) {
  const obj = b.querySelector('.obj'), v = b.querySelector('video');
  if (reduced()) { b.dataset.play = obj.classList.contains('blank') ? 'rest' : 'end'; return; }
  if (obj.classList.contains('blank')) { obj.classList.remove('boing'); void obj.offsetWidth; obj.classList.add('boing'); return; }
  if (v && !b.hasAttribute('data-novideo')) {
    try { v.currentTime = 0; } catch {}
    b.dataset.play = 'play';
    v.play().catch(() => { b.dataset.play = 'end'; });
    return;
  }
  const an = b.querySelector('.anim');
  if (an && !b.hasAttribute('data-novideo')) {
    // 한 번만 도는 WebP는 주소가 바뀌어야 첫 장부터 다시 돈다. 다 받은 뒤에 쉬는 그림과 바꿔 끼운다
    an.onload = () => { if (!stays(b)) return; b.dataset.play = 'play'; clearTimeout(b._end); b._end = setTimeout(() => { if (stays(b)) b.dataset.play = 'end'; }, 2850); };
    an.onerror = () => { an.onload = an.onerror = null; b.dataset.novideo = ''; playRoom(b); };
    an.src = jsrc(b.dataset.room, '-play', 'webp') + '?r=' + (++playN);
    return;
  }
  obj.animate([{ transform: 'none' }, { transform: 'scale(1.06,.9)', offset: .25 }, { transform: 'scale(.97,1.05)', offset: .55 }, { transform: 'none' }], { duration: 720, easing: 'ease-out' });
  setTimeout(() => { if (stays(b)) b.dataset.play = 'end'; }, 300);
}
function pickRoom(id) {
  Q.room = Q.room === id ? null : id; Q.noteFor = '';
  paintRoomSel();
  if (Q.room) { playRoom($(`.room[data-room="${id}"]`)); chime('room'); }
  paintDeck(); paintGreet(); paintMini();
}

// ── 독과 아래 탭 ──
let dockPill, tabPill;
function paintDock() {
  $('#dock').innerHTML = `<button class="me" type="button" data-pop="me" aria-label="내 사원증, ${esc(USER.name)}"><span class="clip"></span><i>${esc(USER.initial)}</i><span>${esc(USER.name)}</span></button>
    <button class="dock-find" type="button" data-pop="find" aria-label="찾기, 컨트롤 K" title="찾기  Ctrl K">${gi('find')}</button>
    <span class="dock-rule" aria-hidden="true"></span>
    <div class="dock-items"><span class="pill dock-pill" aria-hidden="true"></span>${TABS.map(t => `<button class="dock-it" type="button" data-tab="${t.id}">${gi(t.ic)}<b>${t.label}</b>${t.wait ? '<i class="wait" title="답을 기다리는 사람이 있어요"></i>' : ''}</button>`).join('')}</div>
    <span class="spacer"></span>
    <button class="dock-it" type="button" data-pop="admin" aria-label="관리">${gi('admin')}<b>관리</b></button>`;
  dockPill = new Pill($('.dock-pill'), 'y');
  const mt = ['home', 'messenger', 'sns', 'make', 'people'];
  $('#tabbar').innerHTML = `<span class="pill" aria-hidden="true"></span>` + mt.map(id => { const t = TABS.find(x => x.id === id); return `<button type="button" data-tab="${t.id}">${gi(t.ic)}<b>${t.label}</b>${t.wait ? '<i class="wait"></i>' : ''}</button>`; }).join('');
  tabPill = new Pill($('#tabbar .pill'), 'x');
}
function markTab(instant) {
  $$('[data-tab]').forEach(b => { if (b.dataset.tab === Q.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  pillOn(dockPill, $(`.dock-it[data-tab="${Q.tab}"]`), instant);
  pillOn(tabPill, $(`#tabbar [data-tab="${Q.tab}"]`), instant);
  if (dockPill) dockPill.el.style.opacity = $(`.dock-it[data-tab="${Q.tab}"]`) ? '1' : '0';
  if (tabPill) tabPill.el.style.opacity = $(`#tabbar [data-tab="${Q.tab}"]`) ? '1' : '0';
}
function goTab(id, o = {}) {
  closePop(); closeSheet(true);
  Q.tab = id;
  const scr = id === 'home' ? 'home' : id === 'people' ? 'people' : 'soon';
  if (scr === 'soon') {
    const t = TABS.find(x => x.id === id) || ADMIN.find(x => x.id === id);
    $('#soonT').textContent = t ? t.label : '준비 중'; $('#soonP').textContent = SOON;
  }
  $$('.screen').forEach(s => s.classList.toggle('on', s.dataset.screen === scr));
  markTab(o.instant);
  if (scr === 'people') requestAnimationFrame(() => paintPeople(!o.instant));
  // 알림이 뜬 채로 화면을 옮기면 그 화면의 자리로 옮긴다. 카드 밑 자리에 그대로 남아 사원증 위에 떠 있었다(12-04 마지막 확인)
  placeIsland();
  if (scr === 'home') requestAnimationFrame(() => { paintMeter(); fitDeck(); placeIsland(); });
  if (isPhone()) $('#scroller').scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
  chime('pill'); tell();
}

// ── 떠오르는 창(내 사원증, 찾기, 관리) ──
let popAnchor = null;
// 창이 열리면 뒤를 살짝 흐린다. 창 가장자리에 잘린 큰 글자가 눈에 걸리지 않게 하고, 빈 곳을 누르면 닫힌다
function closePop() { const p = $('#pop'); $('#scrim').classList.remove('on'); if (!p.hidden) { p.hidden = true; p.classList.remove('in'); popAnchor = null; } }
function openPop(kind, anchor) {
  const p = $('#pop');
  if (!p.hidden && popAnchor === anchor) { closePop(); return; }
  popAnchor = anchor;
  if (kind === 'me') {
    // 창 머리에는 얼굴 칸을 두지 않는다. 바로 옆 독의 사원증과 같은 검은 칸이 나란히 서 창 왼쪽 위가 무거웠다(12-04 맹검 4차)
    p.innerHTML = `<div class="badge-big"><div><p class="b-name">${esc(USER.name)}</p><p class="b-role">${esc(CO[USER.co].name)}, ${esc(USER.job)}</p><p class="b-role">출근 ${esc(Q.clockIn)}</p></div></div>
      <div class="line"><span>바탕</span><div class="seg groove sm" id="popBg"></div></div>
      <div class="line"><span>질감</span><div class="seg groove sm" id="popMat"></div></div>
      <div style="height:6px"></div>
      ${isPhone() ? `<h4>더 보기</h4><button class="rowbtn" type="button" data-tab="company">${gi('company')}회사</button>${ADMIN.map(a => `<button class="rowbtn" type="button" data-tab="${a.id}">${gi(a.ic)}${esc(a.label)}</button>`).join('')}<div style="height:6px"></div>` : ''}
      <button class="rowbtn" type="button" data-leave>${ic('out')}퇴근하기</button>`;
    p.style.width = '340px';
  } else if (kind === 'admin') {
    p.innerHTML = `<h4>관리</h4>${ADMIN.map(a => `<button class="rowbtn" type="button" data-tab="${a.id}">${gi(a.ic)}${esc(a.label)}</button>`).join('')}`;
    p.style.width = '280px';
  } else if (kind === 'find') {
    p.innerHTML = `<label class="find-box groove">${ic('find')}<input id="findQ" placeholder="카드, 사람, 화면 찾기" aria-label="찾기" autocomplete="off"></label><div class="find-list" id="findList"></div>`;
    p.style.width = '420px';
  }
  // 뒤를 덮는 정도는 창마다 다르다. 내 정보와 관리 메뉴는 뒤를 흐리지 않고, 찾기 창만 뒤를 덮는다
  p.hidden = false; $('#scrim').dataset.kind = kind; $('#scrim').classList.add('on');
  const ar = localRect(anchor), pw = p.offsetWidth, ph = p.offsetHeight, vw = $('#device').clientWidth, vh = $('#device').clientHeight;
  let x, y;
  if (isPhone()) { x = Math.max(12, Math.min(vw - pw - 12, ar.right - pw)); y = ar.bottom + 10; }
  else { x = ar.right + 18; y = Math.max(16, Math.min(vh - ph - 16, ar.top - 8)); }
  if (kind === 'admin' && !isPhone()) y = Math.max(16, Math.min(vh - ph - 16, ar.bottom - ph + 8));
  Object.assign(p.style, { left: x + 'px', top: y + 'px' });
  p.style.setProperty('--ox', (ar.left + ar.width / 2 - x) + 'px'); p.style.setProperty('--oy', (ar.top + ar.height / 2 - y) + 'px');
  p.classList.remove('in'); void p.offsetWidth; p.classList.add('in');
  if (kind === 'me') {
    makeSeg($('#popBg'), [{ v: 'yellow', label: '노랑' }, { v: 'paper', label: '종이' }, { v: 'night', label: '밤' }], OPT.bg, v => { OPT.bg = v; applyOpt(); tellOpt(); });
    makeSeg($('#popMat'), [{ v: 'clear', label: '맑은 유리' }, { v: 'milk', label: '우윳빛 젤리' }], OPT.mat, v => { OPT.mat = v; applyOpt(); tellOpt(); });
  }
  if (kind === 'find') { const q = $('#findQ'); paintFind(''); q.addEventListener('input', () => paintFind(q.value)); setTimeout(() => q.focus(), 30); }
}
function paintFind(qs) {
  const q = qs.trim();
  const rows = [
    ...queueAll().map(i => ({ k: 'card', id: i.id, label: i.title, sub: roomOf(i).name, ic: 'card' })),
    ...PEOPLE.filter(p => !p.invited).map(p => ({ k: 'person', id: p.id, label: p.name, sub: p.role || '역할 비어 있음', ic: 'people' })),
    ...TABS.map(t => ({ k: 'tab', id: t.id, label: t.label, sub: '화면', ic: t.ic })),
  ].filter(r => !q || (r.label + r.sub).includes(q)).slice(0, 8);
  $('#findList').innerHTML = rows.length ? rows.map((r, i) => `<button class="rowbtn${i ? '' : ' hot'}" type="button" data-find="${r.k}:${r.id}">${gi(r.ic)}${esc(r.label)}<small>${esc(r.sub)}</small></button>`).join('') : '<p style="margin:8px 12px 12px;color:var(--label3);font-size:14px">찾는 것이 없어요</p>';
}
function pickFind(v) {
  const [k, id] = v.split(':'); closePop();
  if (k === 'card') { goTab('home'); bringFront(id); }
  else if (k === 'person') { goTab('people'); setTimeout(() => openSheet(id), 260); }
  else goTab(id);
}

// ── 고르는 줄 ──
function makeSeg(el, opts, cur, onPick) {
  el.innerHTML = `<span class="pill" aria-hidden="true"></span>` + opts.map(o => `<button type="button" role="tab" data-v="${o.v}" aria-selected="${o.v === cur}"${o.title ? ` title="${esc(o.title)}"` : ''}>${o.obj ? objIc(o.obj) : ''}${esc(o.label)}${o.n != null ? `<b>${o.n}</b>` : ''}</button>`).join('');
  const pill = new Pill(el.querySelector('.pill'), 'x');
  el._place = instant => pillOn(pill, el.querySelector('[aria-selected="true"]'), instant);
  requestAnimationFrame(() => el._place(true));
  el.onclick = e => {
    const b = e.target.closest('button[data-v]'); if (!b || b.getAttribute('aria-selected') === 'true') return;
    el.querySelectorAll('button[data-v]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    el._place(false); chime('pill'); onPick(b.dataset.v);
  };
  return el;
}

// ── 사람: 회사 색 창 앞에 동료가 서고, 이름은 유리판에 놓인다 ──
const PV = { co: 'all', q: '', view: 'tag', open: null };
const person = id => PEOPLE.find(p => p.id === id);
const pColor = p => (p.co ? CO[p.co].color : '#8E8B85');
function matchP(p) {
  if (PV.co === 'none' ? p.co : PV.co !== 'all' && p.co !== PV.co) return false;
  if (PV.q && !(p.name + p.role + p.team + p.tasks.join(' ')).includes(PV.q)) return false;
  return true;
}
// 사진: 우리 AI 모델의 배경을 걷은 사진. 사진을 안 올린 사람은 성 한 글자로 보인다
const faceIn = p => (p.invited ? ic('mail', 1.6) : p.face ? `<img src="${A.face}${p.face}.webp" alt="" draggable="false">` : esc(p.name[0]));
const faceHTML = p => `<span class="face${!p.invited && p.face ? ' ph' : ''}" aria-hidden="true">${faceIn(p)}</span>`;
function tagHTML(p) {
  // 회사는 사진 창의 색, 회사 오브제, 맨 아랫줄의 이름 셋이 함께 말한다. 처음 보는 사람도 어느 회사인지 안다
  const pic = `<div class="win${!p.invited && p.face ? '' : ' no'}" aria-hidden="true"><span class="por">${faceIn(p)}</span></div>`;
  const charm = p.co ? `<img class="charm" src="${A.jelly}${CO_OBJ[p.co]}-ic.webp" alt="" draggable="false">` : '';
  const me = p.me ? '<span class="me-tag">나</span>' : '';
  const foot = `<p class="perm"><span>${p.co ? esc(CO[p.co].name) : '소속 없음'}</span><b>${p.invited ? '초대 대기' : esc(p.perm)}</b></p>`;
  const role = p.invited ? `<p class="role sent">${esc(p.invited)}에 초대를 보냈어요</p>` : `<p class="role">${p.role ? `${esc(p.role)}, ${esc(p.team)}` : '<span class="empty">업무 역할이 비어 있어요</span>'}</p>`;
  const tasks = p.invited ? `<button class="wb sm" type="button" data-resend="${p.id}">초대 다시 보내기</button>` : p.tasks.length ? p.tasks.map(t => `<span class="chip">${esc(t)}</span>`).join('') : `<span class="ask">${ic('plus', 2.2)}맡은 일 적기</span>`;
  return `<div class="card2 mk">${pic}${charm}<div class="plate"><h3>${esc(p.name)}${me}</h3>${role}<div class="tasks">${tasks}</div>${foot}</div></div>`;
}
function rowHTML(p) {
  return `<article class="prow mk${p.invited ? ' ghost' : ''}" data-pid="${p.id}" style="--c:${pColor(p)}" tabindex="0">${faceHTML(p)}
    <div><h3>${esc(p.name)}${p.me ? ' <span class="chip" style="height:20px;font-size:11px;padding:0 7px;margin-left:4px">나</span>' : ''}</h3><p>${p.invited ? `${esc(p.invited)}에 초대를 보냈어요` : p.role ? `${esc(p.role)}, ${esc(p.team)}` : '업무 역할이 비어 있어요'}</p></div>
    <span class="co2">${p.co ? `${objIc(CO_OBJ[p.co])}${esc(CO[p.co].name)}` : '소속 없음'}</span>
    <span class="tasks2">${p.tasks.map(t => `<span class="chip">${esc(t)}</span>`).join('') || `<span style="font-size:13px;color:var(--label3)">${p.invited ? '' : '맡은 일이 비어 있어요'}</span>`}</span>
    <span class="pm">${p.invited ? '초대 대기' : esc(p.perm)}</span></article>`;
}
function paintPeople(enter) {
  const wall = $('#wall');
  const empty = PEOPLE.filter(p => !p.invited && (!p.role || !p.tasks.length)).length;
  $('#pSub').innerHTML = `모두 <b>${PEOPLE.length}</b>명, 업무 정보가 빈 사람 <b>${empty}</b>명`;
  if (!$('#pSeg').childElementCount) {
    const cnt = c => PEOPLE.filter(p => (c === 'none' ? !p.co : p.co === c)).length;
    // 소속 고르기는 사원증 위 줄의 하는 일 낱말(한국어, 광고)로 짧게 쓴다. 「PULSE 2」는 무슨 소속인지 몰랐고(12-04 맹검 3차), 회사 이름까지 다 쓰면 사람 창을 연 동안 줄이 넘친다
    makeSeg($('#pSeg'), [{ v: 'all', label: '전체', n: PEOPLE.length }, ...['LAB', 'SHIFT', 'PULSE', 'PATH'].map(c => ({ v: c, label: CO[c].word, n: cnt(c), obj: CO_OBJ[c], title: CO[c].name })), { v: 'none', label: '소속 없음', n: cnt('none') }], PV.co, v => { PV.co = v; layoutTags(true); });
    makeSeg($('#pView'), [{ v: 'tag', label: '사원증' }, { v: 'list', label: '목록' }], PV.view, v => { PV.view = v; wall.classList.toggle('list', v === 'list'); layoutTags(false); });
    $('#pFind').addEventListener('input', e => { PV.q = e.target.value.trim(); layoutTags(true); });
    const ps = $('#pSeg'), pf = () => edgeFade(ps); ps.addEventListener('scroll', pf, { passive: true }); new ResizeObserver(pf).observe(ps);
  } else { $('#pSeg')._place(true); $('#pView')._place(true); }
  edgeFade($('#pSeg'));
  if (!wall.querySelector('.tag')) {
    PEOPLE.forEach(p => {
      const t = document.createElement('article'); t.className = 'tag' + (p.invited ? ' ghost' : ''); t.dataset.pid = p.id; t.tabIndex = 0;
      t.style.setProperty('--c', pColor(p)); t.setAttribute('aria-label', `${p.name}의 사원증`); t.innerHTML = tagHTML(p); wall.appendChild(t);
    });
  }
  wall.classList.toggle('list', PV.view === 'list');
  layoutTags(false, enter);
}
function layoutTags(animate, enter) {
  const wall = $('#wall'), phone = isPhone(), W = wall.clientWidth - (parseFloat(getComputedStyle(wall).paddingLeft) || 0) * 2;
  // PC에서는 벽 폭을 사원증 열에 고루 나눈다. 200px로 못 박으니 사람 창이 열렸을 때 셋째 열과 창 사이에 카드 한 장 가까운 빈 띠가 남았다(12-04 맹검 사람 6차)
  const gap = phone ? 14 : 28, min = W > 1500 ? 240 : 200, per = phone ? 2 : Math.max(1, Math.floor((W + gap) / (min + gap)));
  const bw = phone ? Math.floor((W - gap) / 2) : Math.floor((W - (per - 1) * gap) / per);
  // 찾기 칸이 좁으면 안내 글도 짧게 쓴다(긴 글이 「이…」로 잘렸다)
  const fi = $('#pFind'); fi.placeholder = fi.clientWidth >= 148 ? '이름이나 맡은 일로 찾기' : fi.clientWidth >= 110 ? '이름이나 맡은 일' : '찾기';
  const shown = PEOPLE.filter(matchP);
  // 사원증은 키를 맞춰 밑선과 마지막 줄이 나란히 끝나게 한다. 맡은 일 단추가 든 사원증과 초대 사원증의 밑선이 제각각이었다(12-04 맹검 사람 7차)
  $$('.tag', wall).forEach(t => { t.style.width = bw + 'px'; t.style.setProperty('--ph', Math.round(bw * (phone ? .6 : .65)) + 'px'); t.querySelector('.card2').style.minHeight = ''; });
  const tagH = Math.max(...$$('.tag', wall).map(t => t.offsetHeight), phone ? 150 : 230);
  $$('.tag .card2', wall).forEach(c => { c.style.minHeight = tagH + 'px'; });
  const rowH = tagH + (phone ? 16 : 24);
  $$('.tag', wall).forEach(t => {
    const p = person(t.dataset.pid), i = shown.indexOf(p);
    t.style.width = bw + 'px';
    if (i < 0) { t.classList.add('out'); t.inert = true; return; }
    t.classList.remove('out'); t.inert = false;
    // 남는 몇 픽셀은 열 사이에 나눠, 마지막 열이 위 단추의 오른쪽 끝과 맞는다
    const r = Math.floor(i / per), c = i % per, tr = `translate(${per > 1 ? Math.round(c * (W - bw) / (per - 1)) : 0}px, ${r * rowH + 10}px)`;
    if (!animate || reduced()) { t.style.transition = 'none'; t.style.transform = tr; void t.offsetWidth; t.style.transition = ''; } else t.style.transform = tr;
    if (enter && !reduced()) {
      t.querySelector('.card2').animate([{ transform: 'translateY(12px) scale(.98)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700, delay: 80 + i * 55, easing: SPRING.jelly.ease, fill: 'backwards' });
      // 동료가 창 안으로 들어선다
      t.querySelector('.por img')?.animate([{ transform: 'translateX(-50%) translateY(26px)' }, { transform: 'translateX(-50%)' }], { duration: SPRING.jelly.ms, delay: 130 + i * 55, easing: SPRING.jelly.ease, fill: 'backwards' });
    }
  });
  const rows = Math.ceil(shown.length / per);
  // 사원증은 걸이 장식 없이 벽에 바로 붙인다. 봉, V자 끈, 집게가 줄마다 되풀이되어 동료 이름보다 걸이가 먼저 보였다(12-04 맹검 3~6차)
  let spacer = $('.wall-sp', wall); if (!spacer) { spacer = document.createElement('i'); spacer.className = 'wall-sp'; spacer.style.cssText = 'display:block;width:1px;pointer-events:none'; wall.appendChild(spacer); }
  spacer.style.height = (PV.view === 'list' ? 0 : rows * rowH + 20) + 'px';
  $('#plist').innerHTML = shown.map(rowHTML).join('') || '<p style="color:var(--fg2)">찾는 사람이 없어요</p>';
  $$('.tag,.prow', wall).forEach(t => t.classList.toggle('sel', t.dataset.pid === PV.open));
  return { per, rowH, shown };
}
// 창이 열리고 닫힐 때 벽 너비가 바뀌므로 사원증을 다시 건다. 고른 사원증이 가려져 있으면 그 줄까지 내려 준다
function reflowWall(id) {
  const wall = $('#wall');
  const open = !!PV.open;
  // 휴대폰에서도 창을 연 동안에는 뒤 사원증이 물러난다. 벽이 좁아지는 것은 PC에서만이다
  $('#people').classList.toggle('with-sheet', open);
  // 먹 젤리 단추는 그 순간 할 일 하나에만 쓴다. 창을 연 동안의 할 일은 「저장」이라 「동료 초대」는 흰 단추로 물러난다
  $('#invite').className = open ? 'wb' : 'jb';
  $('#pSeg')._place?.(true);
  const L = layoutTags(true);
  if (!id || PV.view === 'list') return;
  const i = L.shown.findIndex(p => p.id === id); if (i < 0) return;
  const top = Math.floor(i / L.per) * L.rowH;
  if (top < wall.scrollTop || top + L.rowH > wall.scrollTop + wall.clientHeight) wall.scrollTo({ top: Math.max(0, top - 6), behavior: reduced() ? 'auto' : 'smooth' });
}
function openSheet(id) {
  const p = person(id); if (!p) return;
  PV.open = id;
  const sh = $('#sheet'); sh.style.setProperty('--c', pColor(p));
  const t = $(`.tag[data-pid="${id}"]`);
  if (t && !reduced()) { t.classList.remove('press'); void t.offsetWidth; t.classList.add('press'); }
  // 닫는 길은 오른쪽 위 ×와 Esc로 둔다. 아래 「닫기」가 ×와 같은 일을 두 번 보이고 저장 옆에서 도드라졌다(12-04 맹검 5차)
  sh.innerHTML = `<button class="x" type="button" data-close aria-label="닫기">${ic('x', 2)}</button>
    <div class="who2">${faceHTML(p)}<div><h2>${esc(p.name)}</h2><p>${p.co ? esc(CO[p.co].name) : '소속 없음'}${p.team ? ', ' + esc(p.team) : ''}</p></div></div>
    <div class="fs">
      <div class="f"><span>소속 회사</span><div class="seg groove sm" id="sCo"></div></div>
      <label class="f"><span>업무 역할</span><input id="sRole" value="${esc(p.role)}" placeholder="예: 촬영 감독"></label>
      <div class="f"><span>맡은 일</span><div class="chips" id="sTasks"></div></div>
      <div class="f"><span>권한</span><div class="seg groove sm" id="sPerm"></div></div>
    </div>
    <div class="foot"><button class="jb" type="button" id="sSave">저장${ARROW}</button></div>`;
  const draft = { co: p.co, tasks: [...p.tasks], perm: p.perm };
  // 소속 회사는 소속 고르는 줄과 같은 낱말과 색으로 고른다(「LAB」, 「SHIFT」 영문만으로는 처음 고르는 사람이 뜻을 다시 찾아야 했다, 12-04 맹검 4차)
  makeSeg($('#sCo'), ['LAB', 'SHIFT', 'PULSE', 'PATH'].map(c => ({ v: c, label: CO[c].word, obj: CO_OBJ[c], title: CO[c].name })), draft.co, v => { draft.co = v; sh.style.setProperty('--c', CO[v].color); });
  makeSeg($('#sPerm'), ['관리자', '실무자', '보기 전용'].map(v => ({ v, label: v })), draft.perm, v => { draft.perm = v; });
  const paintChips = () => {
    $('#sTasks').innerHTML = draft.tasks.map((t, i) => `<span class="chip">${esc(t)}<button type="button" data-rm="${i}" aria-label="${esc(t)} 빼기">${ic('x', 2.2).replace('<svg', '<svg width="12" height="12"')}</button></span>`).join('') + `<button class="add" type="button" id="sAdd">${ic('plus', 2.2)}맡은 일 더하기</button>`;
    $('#sAdd').onclick = () => {
      const inp = document.createElement('input'); inp.placeholder = '맡은 일'; inp.style.cssText = 'width:150px;height:32px;border-radius:10px;padding:0 12px;font-size:13px';
      $('#sAdd').replaceWith(inp); inp.focus();
      // 칸을 지우는 순간에도 blur가 불리므로, 한 번 끝낸 칸은 blur를 떼고 다시 그린다(같은 일이 두 번 붙거나 그리기가 겹치지 않게)
      const close = add => { inp.onblur = inp.onkeydown = null; if (add && inp.value.trim()) draft.tasks.push(inp.value.trim()); paintChips(); };
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); close(true); } else if (e.key === 'Escape') { e.stopPropagation(); close(false); } };
      inp.onblur = () => close(true);
    };
    $$('#sTasks [data-rm]').forEach(b => b.onclick = () => { draft.tasks.splice(+b.dataset.rm, 1); paintChips(); });
  };
  paintChips();
  $('#sSave').onclick = () => {
    Object.assign(p, { co: draft.co, tasks: draft.tasks, perm: draft.perm, role: $('#sRole').value.trim() });
    if (p.invited && p.co) { /* 초대 대기는 그대로 둔다 */ }
    const tg = $(`.tag[data-pid="${id}"]`); if (tg) { tg.innerHTML = tagHTML(p); tg.style.setProperty('--c', pColor(p)); }
    closeSheet(); paintPeopleCounts(); layoutTags(true);
    if (tg && !reduced()) { tg.classList.remove('press'); void tg.offsetWidth; tg.classList.add('press'); }
    say(`${p.name} 님의 업무 정보를 저장했어요`);
  };
  sh.classList.add('on');
  reflowWall(id);
  setTimeout(() => $('#sRole')?.focus({ preventScroll: true }), 80);
}
function paintPeopleCounts() {
  const empty = PEOPLE.filter(p => !p.invited && (!p.role || !p.tasks.length)).length;
  $('#pSub').innerHTML = `모두 <b>${PEOPLE.length}</b>명, 업무 정보가 빈 사람 <b>${empty}</b>명`;
  const cnt = c => PEOPLE.filter(p => (c === 'none' ? !p.co : c === 'all' ? true : p.co === c)).length;
  $$('#pSeg button[data-v]').forEach(b => { const n = b.querySelector('b'); if (n) n.textContent = cnt(b.dataset.v); });
}
function closeSheet(quiet) {
  const sh = $('#sheet'); if (!sh.classList.contains('on')) return;
  sh.classList.remove('on'); PV.open = null;
  if (quiet) { $('#people').classList.remove('with-sheet'); $$('.tag.sel,.prow.sel').forEach(t => t.classList.remove('sel')); } else reflowWall(null);
}

// ── 들어오기: 로그인 판이 사원증이 되고, 도장이 찍히고, 독 맨 위로 날아가 붙는다 ──
function buildHome() {
  paintDock(); paintDeck(); paintRooms(); paintRoomSel(); paintGreet(false);
  paintTime(); $('#clockin').textContent = `출근 ${Q.clockIn}`;
}
function showApp(entry) {
  Q.screen = 'app'; $('#app').hidden = false; $('#lobby').hidden = true;
  goTab(Q.tab, { instant: true }); paintTime(); paintMeter();
  if (entry && !reduced()) {
    const home = $('#home'), d0 = 120;
    $('#dock').classList.add('arrive');
    ['.when', '.greet', '.count', '.meter', '.plank'].forEach((s, i) => { const el = $(s, home); el.style.setProperty('--i', i); el.style.setProperty('--d0', d0 + 'ms'); el.classList.add('rise'); });
    paintCount(visible().length, { at: performance.now() + d0 + 260, step: FAN.step });
    visible().slice(0, 4).reverse().forEach((it, i) => { const c = cardOf(it.id); c.style.setProperty('--i', i); c.style.setProperty('--d0', d0 + 120 + 'ms'); c.classList.add('deal'); });
    $$('.room', home).forEach((r, i) => { r.style.setProperty('--i', i); r.style.setProperty('--d0', d0 + 380 + 'ms'); r.classList.add('grow'); });
    setTimeout(() => $$('.rise,.deal,.grow,.arrive').forEach(el => el.classList.remove('rise', 'deal', 'grow', 'arrive')), 2200);
  }
}
async function enter() {
  if (Q.screen !== 'lobby') return;
  Q.screen = 'entering';
  Q.clockIn = nowHM(); $('#stampTime').textContent = Q.clockIn;
  buildHome();
  const card = $('#idcard');
  if (reduced()) { card.classList.add('is-badge'); showApp(false); return; }
  $('#enter').classList.add('press'); await wait(110); $('#enter').classList.remove('press');
  // 1) 로그인 판이 사원증으로 바뀐다
  const h0 = card.offsetHeight;
  card.classList.add('is-badge');
  card.animate([{ height: h0 + 'px' }, { height: '284px' }], { duration: SPRING.soft.ms, easing: SPRING.soft.ease, fill: 'forwards' });
  await wait(420);
  $('#stamp').classList.add('on'); chime('stamp');
  card.animate([{ transform: 'none' }, { transform: 'translateY(4px) scale(.995)' }, { transform: 'none' }], { duration: 260, delay: 160, easing: 'ease-out' });
  await wait(820);
  // 2) 끈이 올라가고, 사원증은 독 맨 위 자리로 날아간다
  $('#app').hidden = false; $('#app').style.opacity = '0';
  goTab('home', { instant: true });
  const me = isPhone() ? $('.top-m .me') : $('#dock .me'), r0 = card.getBoundingClientRect(), r1 = me.getBoundingClientRect();
  me.style.opacity = '0';
  const fly = document.createElement('div');
  fly.style.cssText = `position:fixed;z-index:70;left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px;border-radius:26px;overflow:hidden;background:linear-gradient(180deg,#FFFEFA,#F8F4E9);box-shadow:0 30px 60px -30px rgba(90,64,0,.6),0 0 0 .5px rgba(0,0,0,.06)`;
  const face = card.querySelector('.face-badge').cloneNode(true); face.style.cssText = 'position:absolute;inset:0;opacity:1;visibility:visible;padding:30px 30px 24px;display:flex;flex-direction:column';
  fly.appendChild(face); document.body.appendChild(fly);
  $('#hang').style.visibility = 'hidden';
  $$('.strap').forEach(s => s.style.visibility = 'visible');
  const lob = $('#lobby');
  lob.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 160, fill: 'forwards' });
  $('#app').style.opacity = '';
  showApp(true);
  face.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
  const dur = SPRING.soft.ms + 120;
  await fly.animate([
    { left: r0.left + 'px', top: r0.top + 'px', width: r0.width + 'px', height: r0.height + 'px', borderRadius: '26px' },
    { left: r1.left + 'px', top: r1.top + 'px', width: r1.width + 'px', height: r1.height + 'px', borderRadius: '12px' },
  ], { duration: dur, easing: SPRING.soft.ease, fill: 'forwards' }).finished;
  me.style.opacity = '';
  me.animate([{ transform: 'scale(1.08,.92)' }, { transform: 'none' }], { duration: SPRING.jelly.ms, easing: SPRING.jelly.ease });
  fly.remove();
  $('#hang').style.visibility = '';
}
function leave(quiet) {
  closePop(); closeSheet(true);
  Q.screen = 'lobby';
  const card = $('#idcard');
  card.getAnimations().forEach(a => a.cancel());
  card.classList.remove('is-badge'); $('#stamp').classList.remove('on');
  $('#lobby').getAnimations().forEach(a => a.cancel());
  $('#lobby').hidden = false; $('#app').hidden = true;
  if (!reduced()) {
    const H = $('#device').clientHeight;
    $$('.strap').forEach(s => s.animate([{ translate: `0 ${-.7 * H}px` }, { translate: '0 0' }], { duration: SPRING.jelly.ms + 200, easing: SPRING.jelly.ease }));
    $('#hang').animate([{ transform: `translateX(-50%) translateY(${-.6 * H}px)` }, { transform: 'translateX(-50%)' }], { duration: SPRING.jelly.ms + 260, easing: SPRING.jelly.ease });
  }
  if (!quiet) say('퇴근했어요. 오늘도 고생 많으셨어요', { plain: true });
  else $('#island').classList.remove('on');
  tell();
}
function restart(quiet) {
  Object.assign(Q, { screen: 'app', tab: 'home', done: [], pin: null, room: null, noteFor: '' });
  $('#goo').innerHTML = ''; $('#doneN').removeAttribute('data-v');
  if (!$('#dock').childElementCount) buildHome();
  paintRoomSel(); paintDeck(); paintGreet(false); paintMeter(); paintRoomCounts();
  leave(quiet);
}

// ── 소리(기본은 끔) ──
let actx;
function chime(kind) {
  if (!OPT.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime, f = { done: [520, 880], all: [660, 990], room: [440, 560], stamp: [150, 90], pill: [900, 900] }[kind] || [600, 600];
    const o = actx.createOscillator(), g = actx.createGain(); o.type = kind === 'stamp' ? 'triangle' : 'sine';
    o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + (kind === 'pill' ? .03 : .12));
    const peak = kind === 'pill' ? .025 : kind === 'stamp' ? .12 : .07;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + (kind === 'pill' ? .08 : .3));
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .32);
  } catch {}
}

// ── 누름과 열쇠 ──
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-pop],[data-act],[data-cover],[data-send-note],[data-note-cancel],[data-undo],[data-back],[data-room],[data-leave],[data-find],[data-close],[data-resend],#shelfAll,#invite,.tag,.prow');
  if (!t) { if (!e.target.closest('#pop')) closePop(); return; }
  if (t.matches('[data-pop]')) { openPop(t.dataset.pop, t); return; }
  if (!t.closest('#pop') && !t.matches('[data-undo]')) closePop();
  if (t.matches('[data-tab]')) goTab(t.dataset.tab);
  else if (t.matches('[data-act]')) { act(t.dataset.id, t.dataset.act); }
  else if (t.matches('[data-cover]')) { togglePlay(t.closest('.pic')); if (e.detail) t.blur(); } // 눌러서 틀었으면 Enter는 다시 카드 처리로 간다. data-play는 방 오브제의 움직임 상태가 쓰는 이름이라 겹치지 않게 data-cover를 쓴다
  else if (t.matches('[data-send-note]')) sendNote(t.dataset.sendNote);
  else if (t.matches('[data-note-cancel]')) { Q.noteFor = ''; paintDeck(); }
  else if (t.matches('[data-undo]')) { undo(); $('#island').classList.remove('on'); }
  else if (t.matches('[data-back]')) undo(t.dataset.back);
  else if (t.matches('[data-room]')) pickRoom(t.dataset.room);
  else if (t.id === 'shelfAll') { if (Q.room) pickRoom(Q.room); }
  else if (t.matches('[data-leave]')) leave();
  else if (t.matches('[data-find]')) pickFind(t.dataset.find);
  else if (t.matches('[data-close]')) closeSheet();
  else if (t.matches('[data-resend]')) say('초대를 다시 보냈어요');
  else if (t.id === 'invite') say('초대 창이 열려요. 시안에서는 여기까지 지었어요.', { plain: true });
  else if (t.matches('.tag,.prow')) { openSheet(t.dataset.pid); if (e.target.closest('.ask')) setTimeout(() => $('#sAdd')?.click(), 360); } // 「맡은 일 적기」를 누르면 창과 함께 적는 칸이 열린다
});
$('#idcard').addEventListener('submit', e => { e.preventDefault(); enter(); });
$('#mail').addEventListener('input', e => { const ok = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e.target.value.trim()); $('#bFace').textContent = USER.initial; void ok; });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && Q.screen === 'app') { e.preventDefault(); const a = isPhone() ? $('.top-m .me') : $('.dock-find'); openPop('find', a); return; }
  if (e.key === 'Escape') { if (!$('#pop').hidden) closePop(); else if ($('#sheet').classList.contains('on')) closeSheet(); else if (Q.noteFor) { Q.noteFor = ''; paintDeck(); } return; }
  if (!$('#pop').hidden && e.target.id === 'findQ' && e.key === 'Enter') { const h = $('#findList .rowbtn'); if (h) pickFind(h.dataset.find); return; }
  if (Q.screen !== 'app' || Q.tab !== 'home' || e.target.closest('input,textarea,button') || !$('#pop').hidden) return;
  const front = visible()[0]; if (!front) return;
  if (e.key === 'Enter') act(front.id, front.acts[0].k);
});
// 창이 바뀌거나 보기 막대가 틀을 바꾸면 알약, 끝낸 일 줄, 사원증 벽을 다시 맞춘다
let rz;
function relayout() { if (Q.screen !== 'lobby') { paintTime(); markTab(true); paintMeter(); fitDeck(); placeIsland(); if (Q.tab === 'people') layoutTags(false); } $$('.seg').forEach(s => s._place && s._place(true)); }
new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(relayout, 80); }).observe($('#device'));
document.fonts.ready.then(() => fitDeck());
// 글꼴이 늦게 들어오면 글자 폭이 바뀌어 고르는 줄의 흰 알약이 옆 칸으로 밀려 보였다(12-04 마지막 확인)
document.fonts.addEventListener?.('loadingdone', () => { clearTimeout(rz); rz = setTimeout(relayout, 30); });
// 휴대폰에서 내려 읽는 동안에만 상태 줄 밑 흐림을 길게 늘인다. 맨 위에서 늘이면 내 사원증 윗부분까지 흐려진다(12-04 맹검 3차)
// 끝낸 일 줄이 위로 다 올라가면 지금 자리와 끝낸 일 수를 적은 작은 머리 줄이 붙는다. 상태 줄 밑에 이름 없는 막대 끝만 남아 로딩 표시처럼 읽혔다(12-04 맹검 4차)
function paintMini() {
  const sc = $('#scroller'), mini = $('#mini'); if (!sc || !mini) return;
  let on = false;
  if (isPhone() && Q.screen === 'app' && Q.tab === 'home') {
    const m = $('#meter'), a = m.hidden ? $('#greet') : m;
    const edge = sc.getBoundingClientRect().top + (parseFloat(getComputedStyle(mini).top) || 0) + mini.offsetHeight;
    on = a.getBoundingClientRect().bottom < edge + 2;
    const room = Q.room && roomById(Q.room);
    $('#miniT').textContent = room ? room.name : '사무실';
    roll($('#miniN'), Q.done.length); $('#miniOf').textContent = `/ ${ITEMS.length}`;
  }
  // 다 끝낸 날은 머리 줄에 자리 이름만 둔다. 바로 밑 영수증이 끝낸 장수를 크게 보여 준다
  mini.classList.toggle('end', !queueAll().length);
  mini.classList.toggle('on', on); $('.status')?.classList.toggle('solid', on);
}
{ const sc = $('#scroller'); if (sc) sc.addEventListener('scroll', () => { $('.status')?.classList.toggle('lift', sc.scrollTop > 6); paintMini(); }, { passive: true }); }

// ── 보기.html과 주고받기 ──
function tell() {
  paintMini();
  const screen = Q.screen === 'lobby' ? 'lobby' : Q.tab;
  document.dispatchEvent(new CustomEvent('ws:screen', { detail: { screen } }));
  try { if (parent !== window) parent.postMessage({ ws: 'screen', screen }, '*'); } catch {}
}
function tellOpt() {
  document.dispatchEvent(new CustomEvent('ws:opt', { detail: { ...OPT } }));
  try { if (parent !== window) parent.postMessage({ ws: 'opt', opt: { ...OPT } }, '*'); } catch {}
}
const popAnchorFor = kind => kind === 'find' ? (isPhone() ? $('.top-m .me') : $('.dock-find')) : kind === 'admin' && !isPhone() ? $('[data-pop="admin"]') : (isPhone() ? $('.top-m .me') : $('#dock .me'));
window.WS = {
  set(o) { Object.assign(OPT, o); applyOpt(); if ($('#popBg')) { closePop(); } tellOpt(); },
  restart, go: id => goTab(id),
  enter: () => enter(),
  pop: kind => { if (Q.screen !== 'app') return; const a = popAnchorFor(kind); if (a) openPop(kind === 'admin' && isPhone() ? 'me' : kind, a); },
  room: id => { if (Q.screen !== 'app') return; if (Q.tab !== 'home') goTab('home'); if (Q.room !== id) pickRoom(id); else playRoom($(`.room[data-room="${id}"]`)); },
  doFront: () => { if (Q.screen !== 'app') return; if (Q.tab !== 'home') goTab('home'); const f = visible()[0]; if (f) act(f.id, f.acts[0].k); },
  person: id => { if (Q.screen !== 'app') return; goTab('people'); setTimeout(() => openSheet(id), 320); },
  get state() { return { screen: Q.screen === 'lobby' ? 'lobby' : Q.tab, opt: { ...OPT } }; },
};

// ── 시작: ?at=home이면 로비를 건너뛴다(캡처용) ──
$('#lobbyLogo').src = LOGO; $('#badgeLogo').src = LOGO; $('#bRole').textContent = USER.role;
$('#stampTime').textContent = nowHM();
if (params.get('at') === 'home' || params.get('tab')) {
  Q.clockIn = (params.get('in') || '0902').replace(/^(\d\d)(\d\d)$/, '$1:$2');
  buildHome();
  const pre = Number(params.get('done') || 0); for (let i = 0; i < pre; i++) Q.done.push(queueAll()[0].id);
  if (params.get('tab')) Q.tab = params.get('tab');
  showApp(false); paintDeck(); paintGreet(false); paintMeter(); paintRoomCounts();
  if (params.get('room')) { setTimeout(() => pickRoom(params.get('room')), 60); }
  if (params.get('view') === 'list') { PV.view = 'list'; }
  if (params.get('sheet')) setTimeout(() => openSheet(params.get('sheet')), 120);
  if (params.get('pop')) setTimeout(() => { const a = params.get('pop') === 'find' ? $('.dock-find') : params.get('pop') === 'admin' ? $('[data-pop="admin"]') : (isPhone() ? $('.top-m .me') : $('#dock .me')); openPop(params.get('pop'), a); }, 120);
  if (params.get('note')) setTimeout(() => { Q.noteFor = visible()[0].id; paintDeck(); }, 60);
}
tell();
