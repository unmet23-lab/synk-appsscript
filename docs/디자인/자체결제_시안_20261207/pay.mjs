// 자체결제 시안 세 벌(a, b, c)이 함께 쓰는 결제 체험 논리.
// 겉(짜임, 색, 움직임)은 각 시안이 정하고, 여기서는 상태와 문구와 시험 표식(data-qa)만 맞춘다.
// 실제 결제는 일어나지 않는다. 연동 계약은 README.md의 「결제 연동 계약」을 본다.

export const PLANS = {
  s1: { name: '12주 주간 업데이트 포함', sub: '매주 월요일 AI 도구 추천 웹북 12주간 열람', price: 39000 },
  s12: { name: '24주 주간 업데이트 포함', sub: '매주 월요일 AI 도구 추천 웹북 24주간 열람 <span class="ck-opt-save">(12주 추가, 19,000원 절약)</span>', price: 59000 },
};
export const METHODS = [
  { v: 'card', name: '신용·체크카드' },
  { v: 'toss', name: '토스페이' },
  { v: 'kakao', name: '카카오페이' },
  { v: 'naver', name: '네이버페이' },
  { v: 'bank', name: '계좌이체' },
];
export const ORDER_NO = 'SYNK-202702-0041';
export const DEMO_CODE = 'SYNK-DEMO-2027';
export const KIT_FILE = 'AI_작업폴더_11종_개정1.3.zip';

const q = new URLSearchParams(location.search);
export const ctx = {
  mode: q.get('mode') === 'app' ? 'app' : 'web',
  step: ['checkout', 'done'].includes(q.get('step')) ? q.get('step') : '',
  clean: q.get('clean') === '1',
  page: (location.pathname.split('/').pop() || 'a.html').replace('.html', ''),
};

export const won = (n) => n.toLocaleString('ko-KR') + '원';
export const split = (price) => { const supply = Math.round(price / 1.1); return { supply, vat: price - supply }; };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const state = { plan: 's1', method: 'card', email: 'reader@example.com', proof: 'cash', proofNo: '' };

/* ---------- 시안 전환 도크 ---------- */
export function mountDock() {
  if (ctx.clean) return;
  const names = { a: '시안 A 스위스 아틀리에', b: '시안 B 옵시디언 스튜디오', c: '시안 C 토스 원시트' };
  const link = (page, mode) => `${page}.html?mode=${mode}`;
  const nav = document.createElement('nav');
  nav.className = 'dock';
  nav.dataset.qa = 'dock';
  nav.setAttribute('aria-label', '시안 전환');
  nav.innerHTML = `
    <span class="dock-name">${names[ctx.page] || ''}</span><span class="dock-sep"></span>
    <span class="dock-grp">
      <a href="${link(ctx.page, 'web')}" aria-current="${ctx.mode === 'web'}">홈페이지 결제</a>
      <a href="${link(ctx.page, 'app')}" aria-current="${ctx.mode === 'app'}">솔리오 앱 결제</a>
    </span><span class="dock-sep"></span>
    <span class="dock-grp">${['a', 'b', 'c'].map((p) => `<a href="${link(p, ctx.mode)}" aria-current="${p === ctx.page}">${p.toUpperCase()}</a>`).join('')}</span>
    <span class="dock-note" data-qa="dock-note">디자인 시안입니다. 실제 결제는 일어나지 않고 가격은 예시입니다.</span>
    <a class="dock-hub" href="index.html">비교 허브</a>`;
  document.body.prepend(nav);
}

/* ---------- 토스트 ---------- */
let toastEl;
let toastT;
export function toast(msg) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl); }
  toastEl.textContent = msg;
  toastEl.dataset.on = '1';
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.dataset.on = '0'; }, 2200);
}

/* ---------- 결제 폼 ---------- */
// look: 'list'(줄 선택) | 'seg'(젤리 세그먼트 트랙)
// methodTrack: 구성은 줄 목록으로 두고 결제 수단만 젤리 트랙으로 띄울 때(시안 A)
export function formHTML({ look = 'list', id = 'f', methodTrack = false } = {}) {
  const seg = look === 'seg';
  const mTrack = seg || methodTrack;
  const opts = Object.entries(PLANS).map(([v, p]) => `
      <button type="button" class="ck-opt" data-qa="opt" data-v="${v}" aria-pressed="${v === state.plan}">
        <span class="ck-opt-name">${p.name}</span>
        <span class="ck-opt-sub">${p.sub}</span>
        <span class="ck-opt-price num">${won(p.price)}</span>
      </button>`).join('');
  const methods = METHODS.map((m) => `
      <button type="button" class="ck-m" data-qa="method" data-v="${m.v}" aria-pressed="${m.v === state.method}">
        <span class="ck-m-ico ck-m-${m.v}" aria-hidden="true"></span><span>${m.name}</span>
      </button>`).join('');
  return `
  <div class="ck ck-${look}" data-qa="checkout">
    <section class="ck-sec">
      <h3 class="ck-lab">구성 선택</h3>
      <p class="ck-common" data-qa="common">공통 포함: 84쪽 전자책 PDF · 바로 쓰는 AI 작업 폴더 11종</p>
      <div class="ck-opts${seg ? ' ck-track' : ''}" role="group" aria-label="구성 선택">${seg ? '<span class="ck-ind" aria-hidden="true"></span>' : ''}${opts}</div>
      <p class="ck-note">부가세 포함 가격입니다. 업데이트 기간이 끝나도 자동으로 결제되지 않습니다.</p>
    </section>
    <section class="ck-sec">
      <h3 class="ck-lab">결제 수단</h3>
      <div class="ck-methods${mTrack ? ' ck-track' : ''}" role="group" aria-label="결제 수단">${mTrack ? '<span class="ck-ind" aria-hidden="true"></span>' : ''}${methods}</div>
    </section>
    <section class="ck-sec ck-mail">
      <label class="ck-lab" for="${id}-email">받을 이메일</label>
      <input class="ck-input" id="${id}-email" data-qa="email" type="email" autocomplete="email" value="${esc(state.email)}">
      <p class="ck-hint">전자책 PDF, 작업 폴더 링크, 전용 웹북 비밀번호, 영수증을 이 메일로 보내 드립니다.</p>
    </section>
    <section class="ck-sec ck-proof">
      <h3 class="ck-lab">증빙</h3>
      <div class="ck-proof-row" role="group" aria-label="증빙 종류">
        <button type="button" class="ck-pf" data-qa="proof" data-v="cash" aria-pressed="${state.proof === 'cash'}">현금영수증</button>
        <button type="button" class="ck-pf" data-qa="proof" data-v="biz" aria-pressed="${state.proof === 'biz'}">사업자 지출증빙</button>
      </div>
      <input class="ck-input ck-proof-no" data-qa="proof-no" inputmode="numeric" aria-label="증빙 번호" placeholder="${state.proof === 'biz' ? '사업자등록번호 10자리' : '휴대폰 번호 (선택)'}">
    </section>
    <dl class="ck-sum">
      <div><dt>공급가액</dt><dd class="num" data-qa="supply"></dd></div>
      <div><dt>부가세</dt><dd class="num" data-qa="vat"></dd></div>
      <div class="ck-total"><dt>결제 금액 <small>부가세 포함</small></dt><dd class="num" data-qa="price"></dd></div>
    </dl>
    <label class="ck-agree"><input type="checkbox" data-qa="agree"><span class="ck-agree-t"><span class="ck-agree-i">PDF를 내려받거나 전용 웹북 비밀번호로 로그인하면 환불이 제한됩니다.</span><span class="ck-agree-i">결제와 발송을 위한 개인정보 수집에 동의합니다.</span></span></label>
    <p class="ck-err" data-qa="err" role="alert" hidden>동의 항목에 체크해 주셔야 결제할 수 있습니다.</p>
    <button type="button" class="ck-pay" data-qa="pay"><span data-qa="pay-label"></span></button>
    <p class="ck-fine">PDF 내려받기와 웹북 로그인 전이라면 결제 후 7일 안에 전액 환불됩니다.</p>
  </div>`;
}

/* ---------- 결제 완료 영수증 ---------- */
export function receiptHTML() {
  const p = PLANS[state.plan];
  const m = METHODS.find((x) => x.v === state.method);
  const { supply, vat } = split(p.price);
  return `
  <div class="rc" data-qa="done" tabindex="-1">
    <div class="rc-head">
      <p class="rc-kick">결제가 끝났습니다</p>
      <h3 class="rc-title">지금 바로 받으실 수 있습니다</h3>
    </div>
    <dl class="rc-rows">
      <div><dt>주문번호</dt><dd class="mono" data-qa="order">${ORDER_NO}</dd></div>
      <div><dt>구성</dt><dd>${p.name}</dd></div>
      <div><dt>결제 수단</dt><dd data-qa="paid-method">${m.name}</dd></div>
      <div><dt>공급가액</dt><dd class="num">${won(supply)}</dd></div>
      <div><dt>부가세</dt><dd class="num">${won(vat)}</dd></div>
      <div class="rc-total"><dt>결제 금액</dt><dd class="num" data-qa="paid-amount">${won(p.price)}</dd></div>
      <div><dt>증빙</dt><dd>${state.proof === 'biz' ? '사업자 지출증빙' : '현금영수증'}</dd></div>
      <div><dt>이메일</dt><dd class="rc-mail">${esc(state.email)}</dd></div>
    </dl>
    <div class="rc-get">
      <a class="rc-dl rc-dl-main" data-qa="dl-pdf" href="#pdf"><span>PDF 정본 받기 (84쪽)</span><span class="rc-arrow" aria-hidden="true">↓</span></a>
      <a class="rc-dl" data-qa="dl-kit" href="#kit"><span>바로 쓰는 AI 작업 폴더 11종 받기<small class="mono">${KIT_FILE}</small></span><span class="rc-arrow" aria-hidden="true">↓</span></a>
      <div class="rc-code">
        <span class="rc-code-lab">전용 웹북 비밀번호<small>매주 월요일 도구 추천 웹북에 로그인할 때 쓰는 비밀번호입니다.</small></span>
        <code class="mono" data-qa="code">${DEMO_CODE}</code>
        <button type="button" class="rc-copy" data-qa="copy">복사</button>
      </div>
      <a class="rc-dl" data-qa="open-web" href="#webbook"><span>독자 웹북 바로 열기</span><span class="rc-arrow" aria-hidden="true">→</span></a>
      <p class="rc-sync" data-qa="synced"><span class="rc-dot" aria-hidden="true"></span>솔리오 앱 서재 연동 완료</p>
    </div>
    <button type="button" class="rc-restart" data-qa="restart">처음으로 돌아가기</button>
    <p class="rc-fine">데모 주문번호입니다.</p>
  </div>`;
}

function syncTrack(track) {
  if (!track) return;
  const ind = track.querySelector('.ck-ind');
  const on = track.querySelector('[aria-pressed="true"]');
  if (!ind || !on) return;
  ind.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
  ind.style.width = on.offsetWidth + 'px';
  ind.style.height = on.offsetHeight + 'px';
}

function update(root) {
  const p = PLANS[state.plan];
  const { supply, vat } = split(p.price);
  root.querySelector('[data-qa=supply]').textContent = won(supply);
  root.querySelector('[data-qa=vat]').textContent = won(vat);
  root.querySelector('[data-qa=price]').textContent = won(p.price);
  root.querySelector('[data-qa=pay-label]').textContent = `${won(p.price)} 결제하기`;
  root.querySelectorAll('[data-qa=opt]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state.plan)));
  root.querySelectorAll('[data-qa=method]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state.method)));
  root.querySelectorAll('[data-qa=proof]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state.proof)));
  const no = root.querySelector('[data-qa=proof-no]');
  if (no) no.placeholder = state.proof === 'biz' ? '사업자등록번호 10자리' : '휴대폰 번호 (선택)';
  root.querySelectorAll('.ck-track').forEach(syncTrack);
  document.querySelectorAll('[data-live-price]').forEach((el) => { el.textContent = won(p.price); });
}

function bindReceipt(slot) {
  slot.querySelector('[data-qa=copy]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(DEMO_CODE); } catch {
      const t = document.createElement('textarea'); t.value = DEMO_CODE; document.body.append(t); t.select();
      try { document.execCommand('copy'); } catch { /* 미리보기 화면 */ } t.remove();
    }
    b.textContent = '복사됨';
    b.dataset.done = '1';
    clearTimeout(b._t);
    b._t = setTimeout(() => { b.textContent = '복사'; b.dataset.done = '0'; }, 1600);
  });
  slot.querySelectorAll('[data-qa=dl-pdf],[data-qa=dl-kit],[data-qa=open-web]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    toast('미리보기 화면이라 실제 파일과 웹북은 열리지 않습니다.');
  }));
  slot.querySelector('[data-qa=restart]').addEventListener('click', () => {
    const u = new URL(location.href); u.searchParams.delete('step'); location.href = u.toString();
  });
}

export function showReceipt(slot) {
  slot.innerHTML = receiptHTML();
  bindReceipt(slot);
  document.documentElement.dataset.step = 'done';
}

// 폼을 slot에 그리고 묶는다. onPaid(slot)는 영수증을 그린 뒤 부른다.
export function mountCheckout(slot, { look = 'list', methodTrack = false, receiptSlot = slot, onPaying, onPaid, id } = {}) {
  slot.innerHTML = formHTML({ look, methodTrack, id: id || 'f-' + Math.random().toString(36).slice(2, 7) });
  const root = slot.querySelector('[data-qa=checkout]');
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.qa === 'opt') state.plan = b.dataset.v;
    else if (b.dataset.qa === 'method') state.method = b.dataset.v;
    else if (b.dataset.qa === 'proof') state.proof = b.dataset.v;
    else return;
    update(root);
  });
  root.querySelector('[data-qa=email]').addEventListener('input', (e) => { state.email = e.target.value.trim() || 'reader@example.com'; });
  const err = root.querySelector('[data-qa=err]');
  const agree = root.querySelector('[data-qa=agree]');
  agree.addEventListener('change', () => { if (agree.checked) { err.hidden = true; root.dataset.err = '0'; } });
  const pay = root.querySelector('[data-qa=pay]');
  pay.addEventListener('click', () => {
    if (!agree.checked) { err.hidden = false; root.dataset.err = '1'; agree.focus(); return; }
    pay.disabled = true;
    root.dataset.paying = '1';
    root.querySelector('[data-qa=pay-label]').textContent = '결제 확인 중';
    onPaying?.(root);
    setTimeout(() => {
      showReceipt(receiptSlot);
      onPaid?.(receiptSlot);
    }, 600);
  });
  const ro = new ResizeObserver(() => root.querySelectorAll('.ck-track').forEach(syncTrack));
  ro.observe(root);
  update(root);
  return root;
}

/* ---------- 솔리오 앱 껍데기 ---------- */
export function appHTML({ cover = 'assets/book_obsidian.webp', sheet = '' } = {}) {
  return `
  <div class="sx" data-qa="app">
    <header class="sx-top">
      <span class="sx-brand">SOLIO</span>
      <nav class="sx-tabs" aria-label="앱 메뉴">
        <button type="button" class="sx-tab">홈</button>
        <button type="button" class="sx-tab">사무실</button>
        <button type="button" class="sx-tab" aria-current="page">서재</button>
      </nav>
      <button type="button" class="sx-set">설정</button>
    </header>
    <div class="sx-main">
      <aside class="sx-side">
        <p>서재</p>
        <a href="#" aria-current="true">책<span>1</span></a>
        <a href="#">이번 주 도구 추천<span data-qa="shelf-weekly">0</span></a>
        <a href="#">받은 문서<span>0</span></a>
        <a href="#">상점</a>
      </aside>
      <section class="sx-shelf">
        <h1 class="sx-h">내 서재</h1>
        <p class="sx-lead">구매한 책과 독자 웹북이 이 자리에 모입니다.</p>
        <article class="sx-book" data-qa="shelf-item" data-locked="1">
          <div class="sx-cover"><img class="${cover.includes('obsidian') ? 'obs' : ''}" src="${cover}" alt="실전 AI &amp; 바이브 코딩 매뉴얼 표지" width="900" height="1033"></div>
          <div>
            <h2>실전 AI &amp; 바이브 코딩 매뉴얼</h2>
            <p class="sx-meta">개정 1.3판, 유호 지음. 84쪽 전자책 PDF와 바로 쓰는 AI 작업 폴더 11종, 매주 월요일 업데이트되는 독자 웹북.</p>
            <div class="sx-locked">
              <p class="sx-state">아직 잠겨 있습니다. 구매하면 이 자리에서 바로 열립니다.</p>
              <div class="sx-acts"><button type="button" class="sx-btn" data-qa="app-buy">구매 화면 열기</button></div>
            </div>
            <div data-qa="shelf-actions">
              <p class="sx-state">서재에 들어왔습니다. 오늘부터 읽고 바로 써 보실 수 있습니다.</p>
              <div class="sx-acts">
                <button type="button" class="sx-btn sx-btn-main" data-qa="open-pdf">PDF 열기</button>
                <button type="button" class="sx-btn" data-qa="open-week">이번 주 도구 추천 보기</button>
                <button type="button" class="sx-btn" data-qa="install-kit">AI 작업 폴더 바로 설치</button>
              </div>
            </div>
          </div>
        </article>
        <div class="sx-week">
          <div><b>지금 쓸 도구</b>매주 월요일, 직접 써 보고 지금 쓸 만하다고 고른 도구</div>
          <div><b>지켜볼 도구</b>아직 이르지만 몇 주 안에 다시 볼 도구</div>
          <div><b>돈 아까운 도구</b>구독을 멈춰도 되는 도구와 그 까닭</div>
        </div>
      </section>
    </div>
    ${sheet}
  </div>`;
}

export function unlockShelf(app) {
  const item = app.querySelector('[data-qa=shelf-item]');
  item.dataset.locked = '0';
  const w = app.querySelector('[data-qa=shelf-weekly]');
  if (w) w.textContent = '1';
  app.querySelectorAll('[data-qa=open-pdf],[data-qa=open-week],[data-qa=install-kit]').forEach((b) => {
    b.onclick = () => toast('미리보기 화면이라 실제 파일은 열리지 않습니다.');
  });
}

// 페이지 시작: web 또는 app 뿌리 하나만 남긴다.
export function boot({ web, app }) {
  document.documentElement.dataset.mode = ctx.mode;
  mountDock();
  if (ctx.mode === 'app') app(); else web();
  addEventListener('resize', () => document.querySelectorAll('.ck-track').forEach(syncTrack));
  document.fonts?.ready.then(() => document.querySelectorAll('.ck-track').forEach(syncTrack));
}
