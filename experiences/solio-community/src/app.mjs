// 솔리오 커뮤니티 화면. 사용자 글은 textContent(텍스트 노드)로만 그린다.
import { createH } from './dom.mjs';
import { scanPost, scanText } from './scanner.mjs';
import { CommunityError } from './api.mjs';
import {
  BOARDS, WRITABLE_BOARDS, SORTS, REPORT_REASONS, STATE_LABELS, REASON_LABELS, INDUSTRIES, FEATURES,
  BOUNTY_PRESETS, UNSETTLED_BOUNTY_STATUSES,
  boardName, formatDate, appealable, secretMessages, maskSummary, splitBody, metaChips, metaEntries, postRow, META_LABELS,
  bountyBadgeInfo, authorBadgeLabel, diagnosticCard,
} from './views.mjs';

const asError = e => (e instanceof CommunityError ? e : new CommunityError('UNKNOWN'));
export const PENDING_MESSAGE = '새 계정의 링크가 들어간 글은 운영 확인 뒤에 공개됩니다.';
const EDITOR_META_KEYS = ['industry', 'feature', 'department'];

/** 데스크톱 「웹에서 열기」가 여는 ?post=<id>를 #/p/<id>와 같게 본다. 다른 쿼리(mock 등)는 그대로 둔다. */
export function deepLinkHash(search, hash) {
  const params = new URLSearchParams(search || '');
  const id = params.get('post');
  if (!id) return null;
  params.delete('post');
  const rest = params.toString();
  const current = String(hash || '').replace(/^#/, '');
  if (!/^[0-9A-Za-z_-]{1,64}$/.test(id) || (current && current !== '/')) return { hash: null, search: rest ? '?' + rest : '' };
  return { hash: '#/p/' + encodeURIComponent(id), search: rest ? '?' + rest : '' };
}

/** 글을 고칠 때 편집기에 없는 meta 칸(before, after, ruleSource, fileName 등)은 그대로 두고, 편집기 칸만 덮거나 비운다. */
export function mergeEditedMeta(originalMeta, edited) {
  const base = originalMeta && typeof originalMeta === 'object' && !Array.isArray(originalMeta) ? { ...originalMeta } : {};
  for (const [k, v] of Object.entries(edited)) {
    const value = typeof v === 'string' ? v.trim() : v;
    if (value) base[k] = value; else delete base[k];
  }
  return base;
}

export function mountCommunity({ doc = document, win = window, api, auth }) {
  const h = createH(doc);
  const $ = id => doc.getElementById(id);
  const main = $('main'), nav = $('board-nav'), account = $('account'), notice = $('notice'), aside = $('aside');
  const search = $('search'), searchForm = $('search-form'), writeButton = $('write');
  const state = { board: 'all', sort: 'latest', q: '', hasDiagnostic: false, items: [], cursor: null, feedStatus: 'idle', feedError: null, ticket: 0, asideTicket: 0, wallet: null, walletLedger: [], welcomeBanner: false, walletLoadedFor: null };
  const signedIn = () => auth.status === 'authenticated';
  /** 지금 계정. 글쓰기, 수정, 신고, 이의 신청 창은 연 계정과 보낼 때 계정이 같아야 보낸다. */
  const ownerKey = () => (signedIn() ? String(auth.userId || 'signed-in') : null);
  /** 요청에 붙이는 기대 계정 ID. SDK 세션의 계정이 이와 다르면 토큰을 내주지 않는다. */
  const ownerId = () => (signedIn() && auth.userId ? String(auth.userId) : undefined);
  let lastOwner = ownerKey();

  // ── 알림 ──
  let noticeTimer;
  function say(text, tone = 'ok', ms = 4200) {
    clearTimeout(noticeTimer);
    notice.className = 'notice ' + tone;
    notice.textContent = text;
    notice.hidden = false;
    noticeTimer = win.setTimeout(() => { notice.hidden = true; }, ms);
  }

  function closeDialogs() {
    doc.querySelectorAll('dialog[open]').forEach(d => d.close());
  }

  // ── 창 ──
  function dialog({ title, body, actions, label, tone }) {
    const box = h('dialog', { class: 'modal' + (tone ? ' ' + tone : ''), 'aria-labelledby': 'modal-title' });
    const opener = doc.activeElement;
    const close = () => { box.close(); };
    box.addEventListener('close', () => { box.remove(); opener?.focus?.(); });
    box.append(
      h('div', { class: 'modal-head' },
        h('h2', { id: 'modal-title', class: 'modal-title' }, title),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': (label || title) + ' 닫기', onclick: close }, '×')),
      h('div', { class: 'modal-body' }, body),
      actions ? h('div', { class: 'modal-foot' }, actions(close)) : null);
    doc.body.append(box);
    box.showModal();
    return { box, close };
  }

  /** force: 이 창은 로그인 상태라고 알고 있지만 서버가 로그인이 풀렸다고(SIGN_IN_REQUIRED) 답한 경우. 그래도 다시 로그인 안내를 띄운다. */
  function requireSignIn({ force = false } = {}) {
    if (signedIn() && !force) return true;
    if (force) auth.refresh?.();
    dialog({
      title: force ? '다시 로그인해 주세요' : '로그인하면 함께할 수 있습니다',
      body: force ? [
        h('p', {}, '로그인이 끝나 이번 요청을 보내지 못했습니다. SYNK ID로 다시 로그인하시면 이어서 하실 수 있습니다.'),
        h('p', { class: 'sub' }, '새 창에서 로그인을 마치고 이 창으로 돌아와 다시 눌러 주세요.'),
      ] : [
        h('p', {}, '글쓰기, 댓글, 공감, 신고, 내가 쓴 글 보기는 SYNK ID로 로그인한 뒤 하실 수 있습니다.'),
        h('p', { class: 'sub' }, '읽기는 로그인 없이 지금처럼 하실 수 있습니다. 새 창에서 로그인을 마치고 이 창으로 돌아오시면 바로 이어집니다.'),
      ],
      actions: close => [
        h('button', { type: 'button', class: 'pill line', onclick: close }, '닫기'),
        h('button', { type: 'button', class: 'pill primary', onclick: () => { close(); auth.signIn(); } }, 'SYNK ID로 로그인'),
      ],
    });
    return false;
  }

  function handleError(error, fallback) {
    const e = asError(error);
    if (e.code === 'SIGN_IN_REQUIRED') { requireSignIn({ force: true }); return e; }
    say(e.userMessage || fallback, 'danger');
    return e;
  }

  // ── 머리와 왼쪽 길잡이 ──
  // 오른쪽 위에는 계정 상태만 둔다. 「내가 쓴 글」은 왼쪽 길잡이 한 곳에만 있다.
  function renderAccount() {
    if (!signedIn()) {
      account.replaceChildren(h('button', { type: 'button', class: 'text-btn account-login', onclick: () => auth.signIn() }, '로그인'));
      return;
    }
    const w = state.wallet;
    const avail = w ? Number(w.available) || 0 : null;
    const esc = w ? Number(w.escrowed) || 0 : 0;
    const walletBtn = avail !== null
      ? h('button', { type: 'button', class: 'wallet-chip', onclick: openWalletModal },
        h('span', { class: 'wallet-avail' }, `내 크레딧 ${avail}`),
        esc > 0 ? h('span', { class: 'wallet-esc' }, `예치 중 ${esc}`) : null)
      : null;
    account.replaceChildren(...[
      walletBtn,
      h('span', { class: 'account-state', role: 'status' }, h('span', { class: 'account-dot', 'aria-hidden': 'true' }), h('span', { class: 'account-text' }, '로그인됨')),
    ].filter(Boolean));
  }

  async function refreshWallet({ silent = true } = {}) {
    if (!signedIn() || typeof api.wallet !== 'function') return false;
    const owner = ownerKey();
    try {
      const r = await api.wallet({ owner: ownerId() });
      if (ownerKey() !== owner) return false;
      if (r?.wallet) {
        state.wallet = r.wallet;
        state.walletLedger = Array.isArray(r.ledger) ? r.ledger : [];
        if (r.welcomeJustGranted === true) state.welcomeBanner = true;
        state.walletLoadedFor = owner;
        renderAccount();
        if (state.welcomeBanner && currentRoute().view === 'feed') renderFeed();
        return true;
      }
      return false;
    } catch (e) { if (!silent) handleError(e); return false; }
  }

  const LEDGER_KIND_LABELS = {
    welcome: '처음 오신 기념 크레딧',
    bounty_lock: '크레딧 의뢰 예치',
    bounty_release: '답변 채택으로 전달',
    bounty_earn: '답변 채택으로 받음',
    bounty_refund_cancel: '의뢰 취소로 돌려받음',
    bounty_refund_expired: '기간이 지나 돌려받음',
    bounty_refund_admin: '운영팀 환불',
    bounty_forfeit: '운영팀 회수',
    diag_lock: '비공개 진단 예치',
    diag_release: '진단 해결로 전달',
    diag_earn: '진단 답변으로 받음',
    diag_refund: '비공개 진단 환불',
    diag_forfeit: '비공개 진단 회수',
    admin_grant: '운영팀 지급',
    admin_revoke: '운영팀 회수',
  };

  async function openWalletModal() {
    if (!requireSignIn()) return;
    const ok = await refreshWallet({ silent: false });
    if (!ok && !state.wallet) {
      dialog({
        title: '내 솔리오 크레딧',
        body: h('p', { class: 'sub' }, '크레딧 지갑을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),
        actions: close => [
          h('button', { type: 'button', class: 'pill line', onclick: () => { close(); void openWalletModal(); } }, '다시 시도'),
          h('button', { type: 'button', class: 'pill primary', onclick: close }, '닫기'),
        ],
      });
      return;
    }
    const w = state.wallet;
    const ledger = Array.isArray(state.walletLedger) ? state.walletLedger : [];
    const body = h('div', { class: 'stack' },
      h('div', { class: 'wallet-summary' },
        h('div', { class: 'wallet-stat' }, h('span', { class: 'sub small' }, '사용 가능'), h('strong', { class: 'num' }, `${w.available} 크레딧`)),
        h('div', { class: 'wallet-stat' }, h('span', { class: 'sub small' }, '예치 중'), h('strong', { class: 'num' }, `${w.escrowed} 크레딧`))),
      h('p', { class: 'sub small' }, '솔리오 크레딧은 커뮤니티에서 도움을 주고받을 때 쓰는 전용 크레딧입니다. 현금으로 바꾸거나 외부로 옮길 수 없습니다.'),
      ledger.length
        ? h('ul', { class: 'wallet-ledger' }, ledger.slice(0, 15).map(row => {
          const da = Number(row.deltaAvailable) || 0;
          const de = Number(row.deltaEscrowed) || 0;
          const amountText = da !== 0 ? `${da > 0 ? '+' : ''}${da}` : de !== 0 ? `예치 ${de > 0 ? '+' : ''}${de}` : '0';
          return h('li', { class: 'wallet-row' },
            h('span', { class: 'wallet-row-note' }, row.note || LEDGER_KIND_LABELS[row.kind] || '크레딧 변동'),
            h('span', { class: 'num' }, amountText),
            h('time', { class: 'sub small', datetime: row.createdAt }, formatDate(row.createdAt)));
        }))
        : h('p', { class: 'sub small' }, '아직 크레딧 내역이 없습니다.'));
    dialog({ title: '내 솔리오 크레딧', body, actions: close => [h('button', { type: 'button', class: 'pill line', onclick: close }, '닫기')] });
  }

  function renderNav(route) {
    nav.replaceChildren(h('ul', { class: 'nav-list' },
      BOARDS.map(b => h('li', {}, h('a', {
        class: 'nav-item', href: b.id === 'all' ? '#/' : '#/b/' + b.id, dataset: { board: b.id },
        'aria-current': route.view === 'feed' && state.board === b.id ? 'page' : undefined,
      }, b.name))),
      h('li', { class: 'nav-gap' }, h('a', { class: 'nav-item', href: '#/mine', 'aria-current': route.view === 'mine' ? 'page' : undefined }, '내가 쓴 글'))));
  }

  // ── 정렬 젤리 알약 ──
  let placeJelly = null;
  function sortTabs() {
    const jelly = h('span', { class: 'jelly', 'aria-hidden': 'true' });
    const tabs = SORTS.map(s => h('button', {
      type: 'button', role: 'tab', class: 'sort-tab', 'aria-selected': String(state.sort === s.id), dataset: { sort: s.id },
      onclick: () => { if (state.sort !== s.id) { state.sort = s.id; place(); loadFeed(); } },
    }, s.name));
    const wrap = h('div', { class: 'sort', role: 'tablist', 'aria-label': '정렬' }, jelly, tabs);
    function place() {
      for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.sort === state.sort));
      const active = tabs.find(t => t.dataset.sort === state.sort);
      if (!active || !active.offsetWidth) return;
      jelly.style.width = active.offsetWidth + 'px';
      jelly.style.transform = `translateX(${active.offsetLeft - 4}px)`;
    }
    placeJelly = place;
    win.requestAnimationFrame(() => { place(); win.requestAnimationFrame(() => wrap.classList.add('ready')); });
    return wrap;
  }

  // ── 피드 ──
  function feedBody() {
    if (state.feedStatus === 'loading' && !state.items.length) {
      return h('ol', { class: 'feed skeleton', 'aria-busy': 'true', 'aria-label': '글을 불러오는 중' }, [1, 2, 3].map(() => h('li', { class: 'row' }, h('span', { class: 'bone wide' }), h('span', { class: 'bone' }))));
    }
    if (state.feedStatus === 'error' && !state.items.length) {
      return h('div', { class: 'state', role: 'alert' },
        h('p', { class: 'state-title' }, '글을 불러오지 못했습니다.'),
        h('p', { class: 'sub' }, state.feedError?.userMessage || ''),
        h('button', { type: 'button', class: 'pill line', onclick: () => loadFeed() }, '다시 시도'));
    }
    if (!state.items.length) {
      return h('div', { class: 'state' },
        h('p', { class: 'state-title' }, state.q ? `「${state.q}」에 맞는 글을 찾지 못했습니다.` : state.sort === 'unanswered' ? '답을 기다리는 질문이 없습니다.' : '아직 글이 없습니다.'),
        h('p', { class: 'sub' }, state.q ? '다른 낱말로 찾아보시거나, 궁금한 점을 직접 물어보세요.' : '첫 글을 남겨 주시면 다른 사장님들이 바로 따라 해 볼 수 있습니다.'));
    }
    const now = Date.now();
    return [
      h('ol', { class: 'feed' }, state.items.map(item => postRow(h, item, now))),
      state.cursor ? h('div', { class: 'more' }, h('button', {
        type: 'button', class: 'pill line', disabled: state.feedStatus === 'loading',
        onclick: () => loadFeed({ append: true }),
      }, state.feedStatus === 'loading' ? '불러오는 중' : '글 더 보기')) : null,
      state.feedStatus === 'error' ? h('p', { class: 'sub center', role: 'alert' }, state.feedError?.userMessage || '') : null,
    ];
  }

  let feedList = null;
  function renderFeed() {
    const board = BOARDS.find(b => b.id === state.board);
    feedList = h('div', { class: 'feed-wrap', 'aria-live': 'polite' }, feedBody());
    const diagFilter = h('label', { class: 'filter-check' },
      h('input', {
        type: 'checkbox', checked: state.hasDiagnostic,
        onchange: event => { state.hasDiagnostic = event.currentTarget.checked; loadFeed(); },
      }),
      h('span', {}, '솔리오 진단서 포함만 보기'));
    const welcome = state.welcomeBanner
      ? h('div', { class: 'welcome-banner', role: 'status' },
        h('p', {}, '처음 오신 기념으로 200 솔리오 크레딧을 드렸습니다. 막힌 문제가 있을 때 해결 감사 크레딧으로 걸어 보세요.'),
        h('button', { type: 'button', class: 'text-btn', onclick: () => { state.welcomeBanner = false; renderFeed(); } }, '닫기'))
      : null;
    main.replaceChildren(...[
      welcome,
      h('div', { class: 'page-head' },
        h('h1', { class: 'page-title' }, state.board === 'all' ? 'AI 직원 활용 노트' : board.name),
        state.board === 'all' ? h('p', { class: 'sub' }, '다른 가게는 AI 직원을 어떻게 쓰는지 보고, 잘 먹힌 규칙과 지시문을 그대로 가져가세요.') : null),
      h('div', { class: 'feed-tools' }, sortTabs(), diagFilter, state.q ? h('button', {
        type: 'button', class: 'pill line small clear-q', title: `「${state.q}」 찾기 지우기`,
        onclick: () => { state.q = ''; search.value = ''; renderFeed(); loadFeed(); },
      }, h('span', { class: 'clear-q-text' }, `「${state.q}」 찾기 지우기`)) : null),
      feedList,
    ].filter(Boolean));
    renderAsideFeed();
  }

  // ── 오른쪽 보조 칸(1200px 이상에서만 보인다): 회색 상자 없이 가는 선으로만 나누는 편집 칼럼 ──
  function asideSection(...children) { return h('section', { class: 'aside-section' }, children); }

  function safetyList(lines) {
    return h('ul', { class: 'promise' }, lines.map(line => h('li', {}, line)));
  }

  function renderAsideFeed() {
    if (!aside) return;
    const ticket = ++state.asideTicket;
    const promise = asideSection(
      h('h2', { class: 'aside-title' }, '안심하고 나누세요'),
      safetyList([
        '비밀번호나 로그인 키는 올리기 전에 자동으로 막습니다.',
        ['전화번호와 메일 같은 개인정보는 ', h('span', { class: 'mask-sample' }, '●●●'), '로 자동으로 가립니다.'],
        '신고하신 글은 운영자가 바로 살피고, 필요하면 곧바로 숨깁니다.',
      ]));
    const who = h('div', { class: 'aside-who' });
    if (signedIn()) {
      who.append(asideSection(h('h2', { class: 'aside-title' }, '내 글 한눈에'), h('p', { class: 'sub small' }, '불러오는 중')));
      api.myPosts({ owner: ownerId() }).then(reply => {
        if (ticket !== state.asideTicket) return;
        const items = Array.isArray(reply?.items) ? reply.items : [];
        const count = s => items.filter(i => i.state === s).length;
        who.replaceChildren(asideSection(
          h('h2', { class: 'aside-title' }, '내 글 한눈에'),
          h('dl', { class: 'aside-facts' },
            [['공개 중', count('visible')], ['검토 중', count('blinded')], ['운영자 삭제', count('deleted_by_admin')]].map(([k, n]) =>
              h('div', { class: 'fact' }, h('dt', {}, k), h('dd', { class: 'num' }, String(n))))),
          h('a', { class: 'aside-link', href: '#/mine' }, '상태 자세히 보기')));
      }).catch(() => { if (ticket === state.asideTicket) who.replaceChildren(); });
    } else {
      who.append(asideSection(
        h('h2', { class: 'aside-title' }, 'SYNK ID 로그인'),
        h('p', { class: 'sub small' }, '읽기는 로그인 없이 하실 수 있고, 글쓰기와 댓글, 공감은 로그인하면 바로 됩니다.'),
        h('button', { type: 'button', class: 'aside-link as-btn', onclick: () => auth.signIn() }, 'SYNK ID로 로그인')));
    }
    aside.replaceChildren(promise, who);
  }

  /** 글 상세와 그 밖의 화면: 본문을 되풀이하지 않고 조용한 안전 안내 세 줄만 둔다. */
  function renderAsideQuiet() {
    if (!aside) return;
    ++state.asideTicket;
    aside.replaceChildren(asideSection(
      h('h2', { class: 'aside-title' }, '안심하고 나누세요'),
      safetyList([
        '비밀번호나 로그인 키는 올리기 전에 자동으로 막습니다.',
        ['개인정보는 ', h('span', { class: 'mask-sample' }, '●●●'), '로 자동으로 가립니다.'],
        '운영자가 지운 글은 30일 안에 이의 신청을 하실 수 있습니다.',
      ])));
  }

  const listHash = () => (state.board === 'all' ? '#/' : '#/b/' + state.board);

  async function loadFeed({ append = false } = {}) {
    const ticket = ++state.ticket;
    state.feedStatus = 'loading';
    if (!append) { state.items = []; state.cursor = null; }
    if (feedList) feedList.replaceChildren(...[feedBody()].flat().filter(Boolean));
    try {
      const reply = await api.read({ board: state.board, sort: state.sort, q: state.q || undefined, page: append ? state.cursor : undefined, hasDiagnostic: state.hasDiagnostic || undefined });
      if (ticket !== state.ticket) return;
      if (reply.viewer?.creditBalance) {
        state.wallet = { ...(state.wallet || {}), available: reply.viewer.creditBalance.available, escrowed: reply.viewer.creditBalance.escrowed };
        renderAccount();
      }
      const items = Array.isArray(reply.items) ? reply.items : [];
      state.items = append ? [...state.items, ...items] : items;
      state.cursor = reply.nextPage || null;
      state.feedStatus = 'ready';
    } catch (error) {
      if (ticket !== state.ticket) return;
      state.feedStatus = 'error';
      state.feedError = asError(error);
    }
    if (feedList && currentRoute().view === 'feed') feedList.replaceChildren(...[feedBody()].flat().filter(Boolean));
  }

  // ── 글 상세 ──
  function copyButton(text) {
    const button = h('button', { type: 'button', class: 'pill line small copy' }, '복사');
    button.addEventListener('click', async () => {
      try { await win.navigator.clipboard.writeText(text); button.textContent = '복사했습니다'; }
      catch { button.textContent = '복사하지 못했습니다'; }
      win.setTimeout(() => { button.textContent = '복사'; }, 1600);
    });
    return button;
  }

  function bodyBlocks(text, board) {
    return splitBody(text, board).map(block => block.type === 'code'
      ? h('figure', { class: 'rule-block' },
        h('figcaption', { class: 'rule-head' }, h('span', {}, board === 'rules' ? '규칙과 지시문 원문' : '원문'), copyButton(block.text)),
        h('pre', { class: 'rule-text' }, h('code', {}, block.text)))
      : h('p', { class: 'para' }, block.text));
  }

  function reactButton(target, type) {
    const count = h('span', { class: 'num' }, String(target.reactionCount || 0));
    const button = h('button', { type: 'button', class: 'react', 'aria-pressed': String(Boolean(target.reacted)) }, h('span', { class: 'react-mark', 'aria-hidden': 'true' }), '공감', count);
    button.addEventListener('click', async () => {
      if (!requireSignIn() || button.disabled) return;
      button.disabled = true;
      try {
        const reply = await api.react({ targetType: type, targetId: target.id }, { owner: ownerId() });
        target.reacted = Boolean(reply.reacted);
        target.reactionCount = Number(reply.count) || 0;
        button.setAttribute('aria-pressed', String(target.reacted));
        count.textContent = String(target.reactionCount);
        button.classList.remove('pop');
        void button.offsetWidth;
        button.classList.add('pop');
      } catch (error) { handleError(error); }
      button.disabled = false;
    });
    return button;
  }

  function reportButton(type, id, after) {
    return h('button', { type: 'button', class: 'text-btn', onclick: () => { if (requireSignIn()) openReport(type, id, after); } }, '신고');
  }

  /** 신고로 바로 숨겨지면(blinded) 화면에서도 곧바로 뺀다. 글은 목록으로 돌아가 새로 읽고, 댓글은 지금 상세에서 지운 뒤 다시 읽는다. */
  function reportAfter(type, id, reload) {
    return blinded => {
      if (!blinded) return;
      if (type === 'post') {
        state.items = state.items.filter(item => item.id !== id);
        feedList = null;
        if (location.hash === listHash()) route(); else location.hash = listHash();
        return;
      }
      [...main.querySelectorAll('[data-comment-id]')].find(node => node.dataset.commentId === String(id))?.remove();
      reload?.();
    };
  }

  function scanPanels(result, { compact, blockedTitle = '비밀번호나 로그인 키로 보이는 글자가 있어 올릴 수 없습니다.', field, verb = '올릴' } = {}) {
    const out = [];
    if (result.blocked) {
      out.push(h('div', { class: 'scan danger', role: 'alert' },
        h('p', { class: 'scan-title' }, blockedTitle),
        h('ul', {}, secretMessages(field ? result.secrets.map(x => ({ ...x, field })) : result.secrets).map(m => h('li', {}, m))),
        h('p', { class: 'sub' }, `그 부분을 지우시면 바로 ${verb} 수 있습니다. 비밀번호나 로그인 키가 한 번 공개되면 다른 사람이 계정을 쓸 수 있습니다.`)));
    }
    if (result.maskTotal) {
      out.push(h('div', { class: 'scan amber', role: 'status' },
        h('p', { class: 'scan-title' }, '개인정보가 자동으로 가려집니다'),
        h('p', { class: 'scan-text' }, maskSummary(result.maskCounts)),
        compact ? h('pre', { class: 'preview-text mask-preview' }, result.masked) : null));
    }
    if (result.nameContact) out.push(h('p', { class: 'scan-note' }, '다른 분의 이름과 연락처가 함께 있는 것 같습니다. 가린 채로 올라가고, 운영자가 한 번 더 확인합니다.'));
    if (result.links.length) out.push(h('p', { class: 'scan-note' }, '바깥 링크가 있습니다. 가입한 지 7일이 지나지 않은 계정의 글은 운영자가 확인한 뒤 보입니다.'));
    return out;
  }

  function commentForm(post, reload) {
    if (!signedIn()) {
      return h('div', { class: 'comment-gate' }, h('p', { class: 'sub' }, '로그인하면 댓글을 달 수 있습니다.'), h('button', { type: 'button', class: 'pill line small', onclick: requireSignIn }, '로그인하고 댓글 달기'));
    }
    const area = h('textarea', { id: 'comment-body', class: 'field', rows: '3', maxlength: '5000', placeholder: '도움이 될 만한 경험을 나눠 주세요' });
    const panels = h('div', { class: 'scan-wrap' });
    const submit = h('button', { type: 'submit', class: 'pill line' }, '댓글 달기');
    const update = () => {
      const r = scanText(area.value);
      panels.replaceChildren(...scanPanels(r, { compact: true }));
      submit.disabled = r.blocked || !area.value.trim();
      return r;
    };
    area.addEventListener('input', update);
    update();
    return h('form', {
      class: 'comment-form', onsubmit: async event => {
        event.preventDefault();
        const r = update();
        if (r.blocked || !area.value.trim()) return;
        submit.disabled = true;
        const owner = ownerKey();
        try {
          const reply = await api.comment({ postId: post.id, body: r.masked.trim() }, { owner: ownerId() });
          if (ownerKey() !== owner) return;
          // 새 계정의 링크 댓글은 운영 확인 뒤 보인다. 글은 그대로 있으니 이 상세에 머물고 안내만 한다.
          if (reply?.pendingReview === true) say(PENDING_MESSAGE, 'ok', 6000);
          else say(r.maskTotal ? '개인정보를 가린 채로 댓글을 달았습니다.' : '댓글을 달았습니다.');
          await reload();
        } catch (error) { handleError(error); submit.disabled = false; }
      },
    }, h('label', { class: 'label', for: 'comment-body' }, '댓글 쓰기'), area, panels, h('div', { class: 'form-end' }, h('span', { class: 'sub small' }, '댓글은 고칠 수 없습니다. 지우고 다시 쓰실 수 있습니다.'), submit));
  }

  function confirmAcceptBounty(comment, amount, reload) {
    if (!requireSignIn()) return;
    const owner = ownerId();
    dialog({
      title: '해결 답변 채택 확인',
      body: h('p', {}, `이 답변을 해결로 채택하고 ${amount} 솔리오 크레딧을 전달할까요? 한 번 전달된 크레딧은 되돌릴 수 없습니다.`),
      actions: close => [
        h('button', { type: 'button', class: 'pill line', onclick: close }, '취소'),
        h('button', {
          type: 'button', class: 'pill primary', onclick: async event => {
            event.currentTarget.disabled = true;
            try {
              const r = await api.accept({ commentId: comment.id }, { owner });
              close();
              if (r?.bountyStatus === 'review_requested') {
                say('자동 한도 확인이 필요해 답변은 채택하고 크레딧 지급은 운영팀 검토로 넘겼습니다. 확인이 끝나는 대로 바로 지급됩니다.', 'ok', 6500);
              } else {
                say(`해결 답변을 채택하고 ${amount} 솔리오 크레딧을 전달했습니다.`);
              }
              await refreshWallet();
              await reload();
            } catch (error) { close(); handleError(error); }
          },
        }, `해결로 채택하고 ${amount} 크레딧 전달`),
      ],
    });
  }

  function openReviewRequest(postId, reload) {
    if (!requireSignIn()) return;
    const owner = ownerId();
    const area = h('textarea', { id: 'review-reason', class: 'field', rows: '3', maxlength: '500', required: true, placeholder: '답변 내용과 경과를 간단히 적어 주세요' });
    const send = h('button', { type: 'submit', class: 'pill primary', form: 'bounty-review-form' }, '운영팀에 지급 검토 요청하기');
    const form = h('form', { id: 'bounty-review-form', class: 'stack' },
      h('label', { class: 'label', for: 'review-reason' }, '검토 요청 사유'), area);
    const { close } = dialog({ title: '운영팀에 지급 검토 요청하기', body: form, actions: closeFn => [h('button', { type: 'button', class: 'pill line', onclick: closeFn }, '닫기'), send] });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const reason = area.value.trim();
      if ([...reason].length < 2) { say('사유를 2자 이상 적어 주세요.', 'danger'); return; }
      send.disabled = true;
      try { await api.requestBountyReview({ postId, reason }, { owner }); close(); say('운영팀에 지급 검토를 요청했습니다.'); await reload(); }
      catch (error) { send.disabled = false; handleError(error); }
    });
  }

  function commentItem(c, post, reload) {
    const bounty = post.bounty;
    const hasUnsettledBounty = Boolean(bounty && Number(bounty.amount) > 0 && UNSETTLED_BOUNTY_STATUSES.includes(bounty.status));
    const bountyLocked = Boolean(bounty && (bounty.status === 'awarded' || (bounty.status === 'review_requested' && bounty.winnerCommentId)));
    const canAccept = post.mine && post.board === 'qna' && !c.mine && !post.deletedPlaceholder && !bountyLocked && !(hasUnsettledBounty && c.accepted);
    const badgeLabel = authorBadgeLabel(c.authorBadge);
    const commentAgeMs = c.createdAt ? Date.now() - Date.parse(c.createdAt) : 0;
    const canRequestReview = Boolean(c.mine && !post.mine && bounty?.status === 'open' && commentAgeMs >= 72 * 3600_000 && typeof api.requestBountyReview === 'function');
    return h('li', { class: 'comment' + (c.accepted ? ' is-accepted' : ''), dataset: { commentId: String(c.id) } },
      h('div', { class: 'comment-meta' },
        h('span', { class: 'author' }, c.authorName || ''),
        badgeLabel ? h('span', { class: 'badge role-' + c.authorBadge }, badgeLabel) : null,
        h('time', { class: 'num', datetime: c.createdAt }, formatDate(c.createdAt)),
        c.accepted ? h('span', { class: 'badge accepted' }, '도움이 된 답') : null),
      h('p', { class: 'comment-body' }, c.body || ''),
      h('div', { class: 'actions' },
        reactButton(c, 'comment'),
        canAccept ? h('button', {
          type: 'button', class: 'text-btn accept', onclick: async () => {
            if (hasUnsettledBounty) { confirmAcceptBounty(c, Number(bounty.amount), reload); return; }
            try { await api.accept({ commentId: c.id }, { owner: ownerId() }); say(c.accepted ? '도움이 된 답 고르기를 취소했습니다.' : '도움이 된 답으로 골랐습니다.'); await reload(); }
            catch (error) { handleError(error); }
          },
        }, hasUnsettledBounty ? `해결로 채택하고 ${bounty.amount} 크레딧 전달` : (c.accepted ? '고르기 취소' : '도움이 된 답으로 고르기')) : null,
        canRequestReview ? h('button', { type: 'button', class: 'text-btn', onclick: () => openReviewRequest(post.id, reload) }, '운영팀에 지급 검토 요청하기') : null,
        c.mine ? h('button', { type: 'button', class: 'text-btn danger', onclick: () => confirmDelete('comment', c.id, reload) }, '지우기') : reportButton('comment', c.id, reportAfter('comment', c.id, reload))));
  }

  async function renderPost(id) {
    const ticket = ++state.ticket;
    renderAsideQuiet();
    if (!id) {
      // 깨진 주소(#/p/%E0%A4 같은 퍼센트 인코딩)는 오류 대신 「찾을 수 없음」으로 떨어진다.
      main.replaceChildren(backLink(), h('div', { class: 'state', role: 'alert' },
        h('p', { class: 'state-title' }, '글을 찾을 수 없습니다.'),
        h('p', { class: 'sub' }, '주소가 바르지 않습니다. 목록에서 다시 골라 주세요.')));
      return;
    }
    main.replaceChildren(backLink(), h('div', { class: 'state', 'aria-busy': 'true' }, h('span', { class: 'bone wide' }), h('span', { class: 'bone' })));
    let reply;
    try { reply = await api.read({ postId: id }); }
    catch (error) {
      if (ticket !== state.ticket) return;
      const e = asError(error);
      main.replaceChildren(backLink(), h('div', { class: 'state', role: 'alert' },
        h('p', { class: 'state-title' }, e.code === 'NOT_FOUND' ? '글을 찾지 못했습니다.' : '글을 불러오지 못했습니다.'),
        h('p', { class: 'sub' }, e.userMessage),
        e.code === 'NOT_FOUND' ? null : h('button', { type: 'button', class: 'pill line', onclick: () => renderPost(id) }, '다시 시도')));
      return;
    }
    if (ticket !== state.ticket) return;
    const post = reply.post || {};
    const comments = Array.isArray(reply.comments) ? reply.comments : [];
    const reload = () => renderPost(id);
    const placeholder = Boolean(post.deletedPlaceholder || post.state === 'deleted');
    const bounty = bountyBadgeInfo(post.bounty);
    const otherAnswers = comments.filter(c => !c.mine).length;
    const canCancelBounty = Boolean(!placeholder && post.mine && post.bounty && UNSETTLED_BOUNTY_STATUSES.includes(post.bounty.status) && otherAnswers === 0 && typeof api.cancelBounty === 'function');
    const article = placeholder
      ? h('article', { class: 'post is-deleted', dataset: { board: post.board } },
        h('p', { class: 'row-board' }, h('span', { class: 'board-dot', 'aria-hidden': 'true' }), boardName(post.board)),
        h('div', { class: 'placeholder' }, h('p', { class: 'state-title' }, '작성자가 지운 글입니다'), h('p', { class: 'sub' }, '글은 지워졌지만, 남아 있는 댓글은 그대로 보실 수 있습니다.')))
      : h('article', { class: 'post', dataset: { board: post.board } },
        h('p', { class: 'row-board' },
          h('span', { class: 'board-dot', 'aria-hidden': 'true' }),
          boardName(post.board),
          bounty ? h('span', { class: bounty.cls }, bounty.text) : null),
        h('h1', { class: 'post-title' }, post.title || ''),
        h('div', { class: 'post-meta' },
          h('span', { class: 'author' }, post.authorName || ''),
          h('time', { class: 'num', datetime: post.createdAt }, formatDate(post.createdAt)),
          post.editedAt ? h('span', { class: 'sub' }, '고친 글') : null),
        metaChips(h, post.meta),
        post.diagnostic ? diagnosticCard(h, post.diagnostic) : null,
        h('div', { class: 'post-body' }, bodyBlocks(post.body, post.board)),
        h('div', { class: 'actions post-actions' },
          reactButton(post, 'post'),
          canCancelBounty ? h('button', {
            type: 'button', class: 'text-btn', onclick: async event => {
              const btn = event.currentTarget;
              btn.disabled = true;
              try {
                await api.cancelBounty({ postId: post.id }, { owner: ownerId() });
                say('크레딧 의뢰를 취소하고 전액 돌려드렸습니다.');
                await refreshWallet();
                await reload();
              } catch (error) { handleError(error); btn.disabled = false; }
            },
          }, '크레딧 의뢰 취소하고 돌려받기') : null,
          post.mine ? [
            h('button', { type: 'button', class: 'text-btn', onclick: () => openComposer(post) }, '고치기'),
            h('button', { type: 'button', class: 'text-btn danger', onclick: () => confirmDelete('post', post.id, () => { location.hash = '#/'; }) }, '지우기'),
          ] : reportButton('post', post.id, reportAfter('post', post.id))));
    renderAsideQuiet();
    main.replaceChildren(backLink(), article,
      h('section', { class: 'comments', 'aria-labelledby': 'comments-title' },
        h('h2', { id: 'comments-title', class: 'section-title' }, '댓글 ', h('span', { class: 'num' }, String(comments.length))),
        comments.length ? h('ol', { class: 'comment-list' }, comments.map(c => commentItem(c, post, reload))) : h('p', { class: 'sub' }, '아직 댓글이 없습니다. 첫 댓글을 남겨 주세요.'),
        placeholder ? null : commentForm(post, reload)));
    main.querySelector('h1, .placeholder .state-title')?.setAttribute('tabindex', '-1');
  }

  function backLink() {
    return h('a', { class: 'back', href: listHash() }, '← 목록으로');
  }

  function confirmDelete(type, id, after) {
    if (!requireSignIn()) return;
    const owner = ownerId();
    dialog({
      title: type === 'post' ? '이 글을 지울까요?' : '이 댓글을 지울까요?', tone: 'danger',
      body: h('p', {}, type === 'post' ? '목록과 검색에서 바로 빠집니다. 댓글이 달린 글은 「작성자가 지운 글입니다」로 바뀌고 댓글은 남습니다.' : '지운 댓글은 되살릴 수 없습니다.'),
      actions: close => [
        h('button', { type: 'button', class: 'pill line', onclick: close }, '그대로 두기'),
        h('button', {
          type: 'button', class: 'pill danger', onclick: async event => {
            event.currentTarget.disabled = true;
            try { await api.remove({ targetType: type, targetId: id }, { owner }); close(); say(type === 'post' ? '글을 지웠습니다.' : '댓글을 지웠습니다.'); await after(); }
            catch (error) { close(); handleError(error); }
          },
        }, '지우기'),
      ],
    });
  }

  function openReport(type, id, after) {
    const owner = ownerKey(), ownerAtOpen = ownerId();
    const name = 'report-reason';
    const radios = REPORT_REASONS.map((r, i) => h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: r.id, required: true, checked: i === 0 }), h('span', {}, r.name)));
    const note = h('textarea', { class: 'field', id: 'report-note', rows: '3', maxlength: '500', placeholder: '운영자가 알아야 할 점이 있으면 적어 주세요 (선택)' });
    const panels = h('div', { class: 'scan-wrap', 'aria-live': 'polite' });
    const send = h('button', { type: 'submit', class: 'pill danger', form: 'report-form' }, '신고 보내기');
    const form = h('form', { class: 'stack', id: 'report-form' },
      h('fieldset', { class: 'choices' }, h('legend', { class: 'label' }, '신고하는 이유'), radios),
      h('div', { class: 'field-row' }, h('label', { class: 'label', for: 'report-note' }, '메모'), note), panels,
      h('p', { class: 'sub small' }, '신고하신 분은 운영자에게만 보입니다. 한 글은 한 번만 신고할 수 있습니다.'));
    // 메모에 비밀번호나 로그인 키가 있으면 서버로 보내지 않는다. 개인정보는 가린 글만 보낸다.
    const check = () => {
      const memo = scanText(note.value.trim());
      panels.replaceChildren(...scanPanels(memo, { compact: true, blockedTitle: '메모에 비밀번호나 로그인 키로 보이는 글자가 있어 신고를 보낼 수 없습니다.', field: 'memo', verb: '보낼' }));
      send.disabled = memo.blocked;
      return memo;
    };
    note.addEventListener('input', check);
    const { close } = dialog({
      title: type === 'post' ? '이 글 신고하기' : '이 댓글 신고하기', tone: 'danger', body: form,
      actions: closeFn => [
        h('button', { type: 'button', class: 'pill line', onclick: closeFn }, '취소'),
        send,
      ],
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const reason = form.querySelector(`input[name="${name}"]:checked`)?.value;
      const memo = check();
      if (memo.blocked) { note.focus(); return; }
      if (ownerKey() !== owner) { close(); return; }
      send.disabled = true;
      try {
        const reply = await api.report({ targetType: type, targetId: id, reason, note: memo.masked || undefined }, { owner: ownerAtOpen });
        close();
        say(reply.blinded ? '신고를 받았습니다. 운영자가 확인할 때까지 숨겨 둡니다.' : '신고를 받았습니다. 운영자가 확인하겠습니다.');
        after?.(reply.blinded === true);
      } catch (error) { close(); handleError(error); }
    });
  }

  // ── 글 쓰기와 고치기 ──
  function openComposer(post) {
    if (!requireSignIn()) return;
    const editing = Boolean(post);
    let board = editing ? post.board : (WRITABLE_BOARDS.some(b => b.id === state.board) ? state.board : 'cases');
    const title = h('input', { class: 'field', id: 'compose-title', maxlength: '120', required: true, autocomplete: 'off', placeholder: '무엇을 맡겨 무엇이 나아졌는지 한 줄로' });
    const body = h('textarea', { class: 'field compose-body', id: 'compose-body', rows: '4', maxlength: '20000', required: true });
    const select = (id, options, value) => h('select', { class: 'field', id }, h('option', { value: '' }, '고르지 않음'), options.map(o => h('option', { value: o, selected: o === value }, o)));
    const industry = select('compose-industry', INDUSTRIES, post?.meta?.industry);
    const feature = select('compose-feature', FEATURES, post?.meta?.feature);
    const department = h('input', { class: 'field', id: 'compose-department', maxlength: '40', placeholder: '예: 손님 응대' });
    const deptRow = h('div', { class: 'field-row' }, h('label', { class: 'label', for: 'compose-department' }, '쓰는 부서'), department);
    let bountyMode = '0', bountyCredits = 0;
    const composeRequestId = typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID() : null;
    const customBounty = h('input', { type: 'number', id: 'compose-bounty-custom', class: 'field bounty-custom', min: '10', max: '2000', step: '1', placeholder: '10~2000', 'aria-label': '직접 입력할 크레딧', hidden: true, disabled: true });
    const parseCustomBounty = () => {
      const raw = String(customBounty.value || '').trim();
      return /^\d+$/.test(raw) ? Number(raw) : NaN;
    };
    const bountyButtons = [
      ...BOUNTY_PRESETS.map(v => ({ key: String(v), label: v === 0 ? '무료' : String(v), amount: v })),
      { key: 'custom', label: '직접 입력', amount: null },
    ];
    const bountyChips = bountyButtons.map(opt => h('button', {
      type: 'button', class: 'bounty-chip', 'aria-pressed': String(bountyMode === opt.key),
      onclick: () => {
        bountyMode = opt.key;
        if (opt.key === 'custom') { customBounty.hidden = false; customBounty.disabled = board !== 'qna'; bountyCredits = parseCustomBounty(); customBounty.focus(); }
        else { customBounty.hidden = true; customBounty.disabled = true; bountyCredits = opt.amount; }
        for (let i = 0; i < bountyChips.length; i++) bountyChips[i].setAttribute('aria-pressed', String(bountyButtons[i].key === bountyMode));
        update();
      },
    }, opt.label));
    customBounty.addEventListener('input', () => { bountyCredits = parseCustomBounty(); update(); });
    const bountyErr = h('p', { class: 'sub small', role: 'alert', hidden: true }, '직접 입력할 크레딧은 10에서 2,000 사이의 정수로 적어 주세요.');
    const bountyRow = editing ? null : h('div', { class: 'field-row bounty-box' },
      h('span', { class: 'label', id: 'compose-bounty-label' }, '해결 감사 크레딧 걸기 (선택)'),
      h('div', { class: 'bounty-picks', role: 'group', 'aria-labelledby': 'compose-bounty-label' }, bountyChips, customBounty),
      bountyErr,
      h('p', { class: 'sub small' }, '답변을 채택하면 걸어 둔 크레딧이 도와주신 분께 바로 전달됩니다. 14일 동안 다른 회원의 답변이 없으면 자동으로 돌려드립니다.'));
    if (editing) { title.value = post.title || ''; body.value = post.body || ''; department.value = post.meta?.department || ''; }
    const panels = h('div', { class: 'scan-wrap', 'aria-live': 'polite' });
    const preview = h('section', { class: 'preview', hidden: true, 'aria-label': '실제로 올라갈 글' });
    const submit = h('button', { type: 'submit', class: 'pill primary', form: 'compose-form' }, editing ? '고친 글 올리기' : '올리기');
    const owner = ownerKey(), ownerAtOpen = ownerId();
    const boardPicker = editing ? null : h('fieldset', { class: 'board-pick' }, h('legend', { class: 'label' }, '게시판'),
      h('div', { class: 'board-seg' },
        WRITABLE_BOARDS.map(b => h('label', { class: 'board-choice', dataset: { board: b.id } },
          h('input', { type: 'radio', name: 'compose-board', value: b.id, checked: b.id === board, onchange: () => { board = b.id; update(); } }),
          h('span', { class: 'board-dot', 'aria-hidden': 'true' }), h('span', {}, b.name)))));
    const hint = h('p', { class: 'sub small hint' });
    function payload() {
      const edited = { industry: industry.value, feature: feature.value };
      if (board === 'rules') edited.department = department.value.trim();
      // 고칠 때는 편집기에 없는 기존 meta 칸을 지우지 않는다.
      const meta = mergeEditedMeta(editing ? post.meta : null, edited);
      return { title: title.value.trim(), body: body.value.trim(), meta };
    }
    function update() {
      hint.textContent = BOARDS.find(b => b.id === board)?.hint || '';
      body.placeholder = board === 'qna' ? '어디에서 막히셨나요?' : board === 'rules' ? '규칙이나 지시문 원문을 붙여 넣어 주세요' : '어떤 일을 맡겼고, 전과 후가 어떻게 달라졌나요?';
      deptRow.hidden = board !== 'rules';
      if (bountyRow) bountyRow.hidden = board !== 'qna';
      customBounty.disabled = editing || board !== 'qna' || bountyMode !== 'custom';
      const bountyInvalid = !editing && board === 'qna' && bountyMode === 'custom' && !(Number.isInteger(bountyCredits) && bountyCredits >= 10 && bountyCredits <= 2000);
      bountyErr.hidden = !bountyInvalid;
      const p = payload();
      const r = scanPost(p);
      panels.replaceChildren(...scanPanels(r));
      if (r.maskTotal) {
        preview.hidden = false;
        const dept = board === 'rules' && typeof r.masked.meta?.department === 'string' && r.masked.meta.department ? r.masked.meta.department : '';
        preview.replaceChildren(...[h('p', { class: 'preview-label' }, '실제로 올라갈 글'), h('p', { class: 'preview-title' }, r.masked.title),
          dept ? h('p', { class: 'preview-meta' }, h('span', { class: 'sub' }, '쓰는 부서 '), dept) : null,
          h('pre', { class: 'preview-text' }, r.masked.body)].filter(Boolean));
      } else { preview.hidden = true; preview.replaceChildren(); }
      submit.disabled = r.blocked || !p.title || !p.body || bountyInvalid;
      return { p, r };
    }
    const form = h('form', { class: 'stack composer', id: 'compose-form' },
      boardPicker,
      h('div', { class: 'field-row' }, h('label', { class: 'label', for: 'compose-title' }, '제목'), title),
      h('div', { class: 'field-row' }, h('label', { class: 'label', for: 'compose-body' }, '본문'), hint, body),
      bountyRow,
      h('div', { class: 'tags' },
        h('div', { class: 'field-row' }, h('label', { class: 'label', for: 'compose-industry' }, '업종'), industry),
        h('div', { class: 'field-row' }, h('label', { class: 'label', for: 'compose-feature' }, '관련 기능'), feature)),
      deptRow, panels, preview);
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    update();
    const { close } = dialog({
      title: editing ? '글 고치기' : '새 글 쓰기', body: form,
      actions: closeFn => [h('span', { class: 'sub small grow' }, '올리기 전에 비밀번호나 로그인 키와 개인정보를 한 번 더 살핍니다.'), h('button', { type: 'button', class: 'pill line', onclick: closeFn }, '닫기'), submit],
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const { p, r } = update();
      if (r.blocked || !p.title || !p.body) return;
      // 창을 연 뒤 계정이 바뀌었으면 이전 계정의 초안을 보내지 않는다.
      if (ownerKey() !== owner) { close(); return; }
      submit.disabled = true;
      // 가린 글만 보낸다. 원래 개인정보는 이 컴퓨터 밖으로 나가지 않는다.
      const send = { title: r.masked.title, body: r.masked.body, meta: r.masked.meta };
      try {
        if (editing) {
          const reply = await api.editPost({ postId: post.id, ...send }, { owner: ownerAtOpen });
          close();
          if (reply?.pendingReview === true) { say(PENDING_MESSAGE, 'ok', 6000); location.hash = '#/mine'; return; }
          say('글을 고쳤습니다.');
          renderPost(post.id);
        } else {
          const bountyAmount = board === 'qna' && Number.isInteger(bountyCredits) && bountyCredits >= 10 && bountyCredits <= 2000 ? bountyCredits : 0;
          const reply = await api.post({ board, ...send, ...(bountyAmount ? { bountyCredits: bountyAmount, ...(composeRequestId ? { requestId: composeRequestId } : {}) } : {}) }, { owner: ownerAtOpen });
          close();
          if (bountyAmount) void refreshWallet();
          // 운영 확인 전 글은 공개 상세가 없으니, 상세로 가지 않고 내가 쓴 글에서 상태를 보여 드린다.
          if (reply?.pendingReview === true) { say(PENDING_MESSAGE, 'ok', 6000); location.hash = '#/mine'; return; }
          if (!reply?.id) { say('글을 올렸습니다.'); location.hash = '#/mine'; return; }
          say(r.maskTotal ? '개인정보를 가린 채로 글을 올렸습니다.' : '글을 올렸습니다.');
          location.hash = '#/p/' + encodeURIComponent(reply.id);
        }
      } catch (error) {
        const e = asError(error);
        if (e.code === 'SECRET_DETECTED') panels.prepend(h('div', { class: 'scan danger', role: 'alert' }, h('p', { class: 'scan-title' }, e.userMessage)));
        else if (e.code === 'ACCOUNT_CHANGED') { close(); say(e.userMessage, 'danger', 6000); return; }
        else if (e.code === 'SIGN_IN_REQUIRED') {
          // 서버가 로그인이 풀렸다고 답했다. 초안은 이 창에 그대로 두고, 창 안에서 다시 로그인을 안내한다.
          auth.refresh?.();
          panels.querySelector('.relogin')?.remove();
          panels.prepend(h('div', { class: 'scan danger relogin', role: 'alert' },
            h('p', { class: 'scan-title' }, '로그인이 끝나 아직 올리지 못했습니다.'),
            h('p', {}, '쓰신 글은 이 창에 그대로 있습니다. 새 창에서 다시 로그인한 뒤 돌아와 한 번 더 눌러 주세요.'),
            h('button', { type: 'button', class: 'pill line small', onclick: () => auth.signIn() }, 'SYNK ID로 다시 로그인')));
        }
        else panels.prepend(h('div', { class: 'scan danger', role: 'alert' }, h('p', {}, e.userMessage)));
        submit.disabled = false;
      }
    });
    title.focus();
  }

  // ── 내가 쓴 글 ──
  async function renderMine() {
    const ticket = ++state.ticket;
    renderAsideQuiet();
    const head = h('div', { class: 'page-head' }, h('h1', { class: 'page-title' }, '내가 쓴 글'), h('p', { class: 'sub' }, '내 글과 댓글이 지금 어떤 상태인지 보여 드립니다. 본문은 안전을 위해 여기에 다시 띄우지 않습니다.'));
    if (!signedIn()) {
      main.replaceChildren(head, h('div', { class: 'state' }, h('p', { class: 'state-title' }, '로그인하면 내가 쓴 글을 볼 수 있습니다.'), h('button', { type: 'button', class: 'pill line', onclick: requireSignIn }, '로그인')));
      return;
    }
    main.replaceChildren(head, h('div', { class: 'state', 'aria-busy': 'true' }, h('span', { class: 'bone wide' }), h('span', { class: 'bone' })));
    let reply;
    try { reply = await api.myPosts({ owner: ownerId() }); }
    catch (error) {
      if (ticket !== state.ticket) return;
      const e = asError(error);
      if (e.code === 'SIGN_IN_REQUIRED') { requireSignIn({ force: true }); return; }
      main.replaceChildren(head, h('div', { class: 'state', role: 'alert' }, h('p', { class: 'state-title' }, '목록을 불러오지 못했습니다.'), h('p', { class: 'sub' }, e.userMessage), h('button', { type: 'button', class: 'pill line', onclick: renderMine }, '다시 시도')));
      return;
    }
    if (ticket !== state.ticket) return;
    const items = Array.isArray(reply.items) ? reply.items : [];
    const now = Date.now();
    main.replaceChildren(head, items.length
      ? h('ol', { class: 'mine' }, items.map(item => h('li', { class: 'mine-row', dataset: { state: item.state } },
        h('span', { class: 'mine-type' }, item.targetType === 'comment' ? '댓글' : '글'),
        h('span', { class: 'mine-main' },
          h('span', { class: 'badge state-' + item.state }, STATE_LABELS[item.state] || '확인 중'),
          item.blind_reason && item.state !== 'visible' && item.state !== 'deleted' ? h('span', { class: 'mine-reason' }, '사유: ' + (REASON_LABELS[item.blind_reason] || '운영 규칙 확인')) : null,
          item.appealed ? h('span', { class: 'sub small' }, '이의 신청을 보냈습니다') : null),
        h('time', { class: 'num', datetime: item.created_at }, formatDate(item.created_at, now)),
        h('span', { class: 'mine-act' },
          item.state === 'visible' && item.targetType === 'post' ? h('a', { class: 'text-btn', href: '#/p/' + encodeURIComponent(item.id) }, '글 보기') : null,
          appealable(item, now) ? h('button', { type: 'button', class: 'pill line small', onclick: () => openAppeal(item) }, '이의 신청하기') : null))))
      : h('div', { class: 'state' }, h('p', { class: 'state-title' }, '아직 쓴 글이 없습니다.'), h('p', { class: 'sub' }, '첫 글을 남겨 보세요.')));
  }

  function openAppeal(item) {
    const owner = ownerKey(), ownerAtOpen = ownerId();
    const reason = h('textarea', { class: 'field', id: 'appeal-reason', rows: '5', maxlength: '2000', required: true, placeholder: '어떤 점이 잘못 판단되었다고 보시는지 적어 주세요' });
    const form = h('form', { class: 'stack', id: 'appeal-form' },
      h('p', {}, '운영자가 지운 이유: ' + (REASON_LABELS[item.blind_reason] || '운영 규칙 확인')),
      h('label', { class: 'label', for: 'appeal-reason' }, '이의 내용'), reason,
      h('p', { class: 'sub small' }, '이의 신청은 한 건에 한 번만 보낼 수 있습니다. 운영자가 다시 살펴 결과를 알려 드립니다.'));
    const send = h('button', { type: 'submit', class: 'pill primary', form: 'appeal-form' }, '이의 신청 보내기');
    const { close } = dialog({ title: '이의 신청하기', body: form, actions: closeFn => [h('button', { type: 'button', class: 'pill line', onclick: closeFn }, '닫기'), send] });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const text = scanText(reason.value.trim());
      if (!reason.value.trim() || text.blocked) { say(text.blocked ? '비밀번호나 로그인 키로 보이는 글자를 지운 뒤 보내 주세요.' : '이의 내용을 적어 주세요.', 'danger'); return; }
      if (ownerKey() !== owner) { close(); return; }
      send.disabled = true;
      try { await api.appeal({ targetType: item.targetType, targetId: item.id, reason: text.masked }, { owner: ownerAtOpen }); close(); say('이의 신청을 보냈습니다.'); renderMine(); }
      catch (error) { close(); handleError(error); renderMine(); }
    });
  }

  // ── 길 ──
  function currentRoute() {
    const hash = location.hash.replace(/^#/, '');
    let m;
    if ((m = hash.match(/^\/p\/([^/?#]+)$/))) {
      let id = null;
      try { id = decodeURIComponent(m[1]); } catch { id = null; }
      return { view: 'post', id };
    }
    if (hash === '/mine') return { view: 'mine' };
    if ((m = hash.match(/^\/b\/(cases|qna|rules)$/))) return { view: 'feed', board: m[1] };
    return { view: 'feed', board: 'all' };
  }

  function route() {
    const r = currentRoute();
    closeDialogs();
    if (r.view === 'feed') {
      const changed = state.board !== r.board || !feedList || !main.contains(feedList);
      state.board = r.board;
      renderNav(r);
      if (changed) { renderFeed(); loadFeed(); }
    } else {
      renderNav(r);
      if (r.view === 'post') renderPost(r.id); else renderMine();
    }
    win.scrollTo?.(0, 0);
  }

  // ── 시작 ──
  writeButton.addEventListener('click', () => openComposer());
  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    state.q = search.value.trim().slice(0, 80);
    if (currentRoute().view !== 'feed') location.hash = state.board === 'all' ? '#/' : '#/b/' + state.board;
    else { renderFeed(); loadFeed(); }
  });
  doc.addEventListener('keydown', event => {
    const t = event.target;
    const typing = t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
    if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !doc.querySelector('dialog[open]')) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });
  win.addEventListener('hashchange', route);
  win.addEventListener('focus', () => auth.refresh?.());
  win.addEventListener('resize', () => placeJelly?.());
  auth.subscribe(() => {
    // 계정이 바뀌면(로그아웃, 다른 계정 로그인) 열려 있던 글쓰기, 수정, 신고, 이의 신청 창과 그 초안을 버린다.
    const owner = ownerKey();
    if (owner !== lastOwner) {
      closeDialogs();
      lastOwner = owner;
      state.wallet = null;
      state.walletLedger = [];
      state.welcomeBanner = false;
      state.walletLoadedFor = null;
    }
    renderAccount();
    if (signedIn()) void refreshWallet();
    const r = currentRoute();
    if (r.view === 'feed') { renderFeed(); loadFeed(); } else route();
  });
  // ?post=<id> 딥링크를 #/p/<id>로 바꿔 연다(주소 막대에는 한 길만 남긴다).
  const link = deepLinkHash(location.search, location.hash);
  if (link) {
    const next = location.pathname + link.search + (link.hash || location.hash || '');
    try { win.history?.replaceState?.(win.history.state, '', next); } catch { /* 못 바꿔도 아래에서 길을 맞춘다 */ }
    if (link.hash && location.hash !== link.hash) location.hash = link.hash;
  }
  renderAccount();
  if (signedIn()) void refreshWallet();
  route();
  return { state, route };
}
