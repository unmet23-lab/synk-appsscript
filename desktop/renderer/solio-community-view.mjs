/* 솔리오 「커뮤니티」 방 그리기(상태는 solio-community-room.mjs, 겉은 solio-community.css).
   솔리오 검정 방 정본(#0B0B0D 바탕, office-feature-kit의 .oss 결) 위에 차분한 다크 목록: 1px 헤어라인 줄, 젤리 알약 전환, 꽉 찬 흰 알약은 한 화면에 하나.
   글쓰기 중의 비밀값 경고와 ●●● 가림 미리 보기는 다시 그리지 않고 이 화면이 바로 고친다(입력 중 글자 자리를 지킨다). 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { composePreview, commentPreview, CREDIT_COPY, REPLY_LABELS, walletLabel, escrowLabel } from './solio-community-room.mjs';

export function createSolioCommunityView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, num, jelly, say, mini, liveSpot } = K;
  let cur = null;

  /* 위 줄: 돌아가기 · 이름 · 지갑 배지 · 웹에서 열기 · 새 글 쓰기 · 솔리오에게 먼저 진단받기(꽉 찬 흰 알약은 이것 하나) */
  function header(sc) {
    const t = el('div', 'oss-top cm-top');
    t.append(btn('돌아가기', 'cm-close', '', 'oss-back'));
    const w = el('span', 'oss-who'); w.append(mini(), el('b', '', '솔리오 커뮤니티'));
    t.append(w, el('span', 'oss-sp'));
    if (sc.wallet) {
      const wb = btn('', 'cm-wallet', '', 'cm-wallet'); wb.setAttribute('aria-haspopup', 'dialog');
      wb.append(el('span', 'cm-wallet-n', walletLabel(sc.wallet.available)));
      if (sc.wallet.escrowed > 0) wb.append(el('span', 'cm-wallet-esc', escrowLabel(sc.wallet.escrowed)));
      t.append(wb);
    }
    const web = btn('웹에서 열기', 'cm-web', sc.view === 'post' && sc.post?.canWeb ? sc.post.id : '', 'oss-link cm-web'); web.append(el('span', 'oss-ch', '›'));
    t.append(web);
    if (sc.view !== 'compose' && sc.view !== 'diagnose') {
      t.append(btn('새 글 쓰기', 'cm-new', '', 'oss-ghost cm-new', !!sc.busy));
      // 비공개 진단 상세는 해결 확인이 주 행동이라 진단받기를 조용한 단추로 둔다
      t.append(btn(CREDIT_COPY.diagnoseCta, 'cm-diagnose', '', sc.view === 'diagnostic' ? 'oss-ghost cm-diagnose' : 'oss-pill cm-diagnose', !!sc.busy));
    }
    return t;
  }
  function tabs(sc) {
    const tr = jelly('커뮤니티 보기', [['글 둘러보기', 'feed'], ['내 진단 요청', 'diagnostics'], ['내가 쓴 글', 'mine']], sc.tab, 'cm-tab');
    tr.className = 'oss-track cm-tabs';
    return tr;
  }
  const errorLine = (text, retry = true) => {
    const p = el('div', 'cm-err'); p.setAttribute('role', 'alert'); p.append(el('span', '', text));
    if (retry) p.append(btn('다시 불러오기', 'cm-reload', '', 'oss-ghost'));
    return p;
  };
  const tag = (text, cls = '') => el('span', 'cm-tag' + (cls ? ' ' + cls : ''), text);
  const facts = parts => { const p = el('p', 'cm-facts'); for (const x of parts.filter(Boolean)) p.append(typeof x === 'string' ? el('span', '', x) : x); return p; };
  const badgeTag = b => (b ? tag(b.text, 'cm-credit' + (b.tone ? ' ' + b.tone : '')) : null);
  const errBox = text => { const e = el('div', 'cm-err'); e.setAttribute('role', 'alert'); e.append(el('span', '', text)); return e; };
  /* 대화 칸의 실패 글 자리. 칸이 가운데 맞춤이라 글 상자가 그때 새로 서면 칸이 커지며 단추가 내려갔다. 단추로 일을 시키는 칸은 글이 없어도
     단추 줄 바로 위에 이 자리를 두어 한 줄 높이를 지킨다(CSS의 .cm-err-slot, 12-17). extra는 글 상자 안에 함께 둘 단추다 */
  const faultSlot = (text, extra = null) => {
    const s = el('div', 'cm-err-slot'); s.dataset.cmFault = '';
    if (text) { const e = errBox(text); if (extra) e.append(extra); s.append(e); }
    return s;
  };
  /* 체크 칸: 값은 방이 들고, 누르면 data-fx-act로 방에 알린 뒤 장면대로 다시 그린다 */
  const check = (text, act, on, disabled = false, cls = 'cm-check') => {
    const l = el('label', cls), i = el('input');
    i.type = 'checkbox'; i.dataset.fxAct = act; i.dataset.fxArg = ''; i.checked = !!on;
    if (on) i.setAttribute('checked', ''); if (disabled) { i.disabled = true; i.setAttribute('aria-disabled', 'true'); }
    l.append(i, el('span', '', text));
    return l;
  };
  /* 진단 카드: 확정 항목명 여섯 칸을 정의 목록으로. 글 목록은 줄마다 한 항목이다 */
  function diagCard(rows, heading = '솔리오 진단서') {
    const sec = el('section', 'cm-dcard'); sec.setAttribute('aria-label', heading);
    sec.append(el('h4', 'cm-h', heading));
    const dl = el('dl', 'cm-dl');
    for (const [k, v] of rows) {
      const dd = el('dd', 'cm-dd');
      if (Array.isArray(v)) { if (v.length) { const ul = el('ul', 'cm-dlist'); for (const x of v) ul.append(el('li', '', x)); dd.append(ul); } else dd.textContent = '없음'; }
      else dd.textContent = v || '없음';
      dl.append(el('dt', 'cm-dt', k), dd);
    }
    sec.append(dl);
    return sec;
  }
  /* 해결 감사 크레딧 고르기(질문 글쓰기와 1차 진단이 같이 쓴다) */
  function bountyBlock(b, busy) {
    const box = el('div', 'cm-bounty');
    box.append(el('p', 'cm-label', b.label));
    const j = jelly(b.label, b.presets.map(([t, v]) => [t, v, null, busy]), b.pick, 'cm-bounty'); j.classList.add('cm-bounty-pick'); box.append(j);
    if (b.pick === 'custom') {
      const i = el('input', 'fx-in cm-bounty-in'); i.type = 'text'; i.inputMode = 'numeric'; i.dataset.fxF = 'cm-bounty-custom'; i.value = b.custom || ''; i.maxLength = 4;
      i.placeholder = '10에서 2000 사이'; i.setAttribute('aria-label', '직접 입력할 해결 감사 크레딧'); box.append(i);
    }
    box.append(el('p', 'oss-note', b.note));
    if (b.available != null) box.append(facts([walletLabel(b.available)]));
    return box;
  }

  function list(sc) {
    const out = [];
    if (sc.feed.welcome) { const w = el('p', 'cm-welcome', sc.feed.welcome); w.setAttribute('role', 'status'); out.push(w); }
    const boards = jelly('게시판', sc.boards, sc.board, 'cm-board'); boards.classList.add('cm-boards'); out.push(boards);
    const tools = el('div', 'cm-tools');
    const q = el('input', 'fx-in cm-q'); q.type = 'search'; q.dataset.fxF = 'cm-q'; q.value = sc.q || ''; q.placeholder = '글 찾기'; q.setAttribute('aria-label', '커뮤니티 글 찾기'); q.maxLength = 100;
    tools.append(q, btn('찾기', 'cm-search', '', 'oss-ghost'));
    if (sc.q) tools.append(btn(`「${sc.q}」 찾기 지우기`, 'cm-search-clear', '', 'oss-link'));
    const sorts = jelly('정렬', sc.sorts, sc.sort, 'cm-sort'); sorts.classList.add('cm-sorts');
    tools.append(sorts);
    out.push(tools, check(CREDIT_COPY.filterDiag, 'cm-filter-diag', sc.hasDiagnostic, !!sc.busy, 'cm-check cm-filter'));
    const fd = sc.feed;
    if (fd.error) out.push(errorLine(fd.error));
    const ul = el('ul', 'cm-list'); ul.setAttribute('aria-label', '글 목록'); ul.setAttribute('aria-busy', String(!!fd.loading));
    for (const i of fd.items) {
      const li = el('li');
      const b = btn('', 'cm-open', i.id, 'cm-row');
      b.append(el('span', 'cm-board-name', i.boardName), el('span', 'cm-title', i.title));
      if (i.excerpt) b.append(el('span', 'cm-excerpt', i.excerpt));
      b.append(facts([i.authorName, i.when, num(`공감 ${i.reactionCount}`, i.reacted ? 'on' : ''), num(`댓글 ${i.commentCount}`), i.answered ? tag('답변 채택됨', 'ok') : null,
        badgeTag(i.bounty), i.hasDiagnostic ? tag('솔리오 진단서 포함', 'cm-diag-tag') : null]));
      li.append(b); ul.append(li);
    }
    out.push(ul);
    if (fd.loading) out.push(el('p', 'oss-note cm-busy fx-breath', '글을 불러오는 중입니다.'));
    if (fd.empty) out.push(el('p', 'fx-empty cm-empty', fd.empty));
    if (fd.more && !fd.loading) out.push(btn('글 더 보기', 'cm-more', '', 'oss-ghost cm-more'));
    return out;
  }
  function blocks(post) {
    const box = el('div', 'cm-body');
    let code = 0;
    for (const b of post.blocks) {
      if (b.type === 'code') {
        const fig = el('figure', 'cm-code');
        const cap = el('figcaption', 'cm-code-h'), idx = String(code++);
        cap.append(el('span', '', post.board === 'rules' ? '규칙과 지시문 원문' : '원문'));
        const acts = el('span', 'cm-code-acts');
        // 규칙 글의 원문은 앱 안에서 바로 내 부서에 넣는다(직원 규칙 다리가 있을 때만)
        if (post.board === 'rules' && post.canImport) { const go = btn('내 부서에 넣기', 'cm-import', idx, 'oss-ghost cm-import'); go.dataset.cmImport = idx; acts.append(go); }
        acts.append(btn('원문 복사', 'cm-copy', idx, 'oss-ghost cm-copy'));
        cap.append(acts);
        const pre = el('pre'); pre.textContent = b.text;
        fig.append(cap, pre); box.append(fig);
      } else for (const para of b.text.split(/\n{2,}/)) box.append(el('p', 'cm-p', para));
    }
    return box;
  }
  const reactBtn = (target, n, on, busy) => { const b = btn(`공감 ${n}`, 'cm-react', target, 'oss-ghost cm-react', busy); b.setAttribute('aria-pressed', String(!!on)); return b; };
  function postView(sc) {
    const out = [btn('← 목록으로', 'cm-back', '', 'oss-link cm-back')];
    const p = sc.post;
    if (p.loading) return [...out, el('p', 'oss-note cm-busy fx-breath', '글을 불러오는 중입니다.')];
    if (p.error) return [...out, errorLine(p.error)];
    const busy = !!sc.busy;
    const art = el('article', 'cm-post');
    art.append(el('p', 'cm-board-name', p.boardName));
    if (p.placeholder) {
      art.classList.add('is-deleted');
      art.append(el('p', 'cm-gone', '작성자가 지운 글입니다.'), el('p', 'oss-note', '남아 있는 댓글만 보여 드립니다.'));
    } else {
      const h = el('h3', 'cm-post-title', p.title); art.append(h);
      art.append(facts([p.authorName, p.when, p.edited ? '고침' : null, badgeTag(p.bounty)]));
      if (p.meta.length) { const m = el('p', 'cm-meta'); for (const [k, v] of p.meta) m.append(tag(`${k} ${v}`)); art.append(m); }
      art.append(blocks(p));
      if (p.diagnostic) art.append(diagCard(p.diagnostic));
      const row = el('div', 'oss-row cm-acts');
      row.append(reactBtn('post:' + p.id, p.reactionCount, p.reacted, busy));
      if (p.mine) {
        row.append(btn('고치기', 'cm-edit', '', 'oss-ghost', busy), btn('지우기', 'cm-delete', 'post:' + p.id, 'oss-ghost cm-danger', busy));
        if (p.canCancelBounty) row.append(btn(CREDIT_COPY.cancelBounty, 'cm-bounty-cancel', '', 'oss-ghost cm-bounty-cancel', busy));
      } else {
        row.append(btn('신고', 'cm-report', 'post:' + p.id, 'oss-link cm-report', busy));
      }
      art.append(row);
    }
    out.push(art);
    const sec = el('section', 'cm-comments'); sec.setAttribute('aria-label', '댓글');
    sec.append(el('h4', 'cm-h', `댓글 ${sc.comments.length}개`));
    const ul = el('ul', 'cm-clist');
    for (const c of sc.comments) {
      const li = el('li', 'cm-comment' + (c.accepted ? ' accepted' : ''));
      li.append(facts([el('b', '', c.authorName), c.badge ? tag(c.badge, 'cm-badge') : null, c.when, c.accepted ? tag('도움된 답', 'ok') : null]), el('p', 'cm-p', c.body));
      const row = el('div', 'cm-cacts');
      row.append(reactBtn('comment:' + c.id, c.reactionCount, c.reacted, busy));
      if (c.canAccept) row.append(btn(c.acceptLabel, 'cm-accept', c.id, 'oss-ghost cm-accept', busy));
      if (c.canRequestReview) row.append(btn(CREDIT_COPY.requestReview, 'cm-bounty-review', '', 'oss-ghost cm-bounty-review', busy));
      if (c.mine) row.append(btn('지우기', 'cm-delete', 'comment:' + c.id, 'oss-link cm-danger', busy));
      else row.append(btn('신고', 'cm-report', 'comment:' + c.id, 'oss-link cm-report', busy));
      li.append(row); ul.append(li);
    }
    if (!sc.comments.length) ul.append(el('li', 'fx-empty', '아직 댓글이 없습니다.'));
    sec.append(ul);
    if (sc.canComment) {
      const form = el('div', 'cm-cform');
      const lab = el('label', 'sr', '댓글 쓰기'); lab.htmlFor = 'cm-comment-in';
      const t = el('textarea', 'oss-ta cm-cin'); t.id = 'cm-comment-in'; t.dataset.fxF = 'cm-comment'; t.rows = 3; t.maxLength = 4000; t.placeholder = '도움이 될 만한 경험을 나눠 주세요';
      const cbox = el('div', 'cm-cpreview'); cbox.dataset.cmCommentPreview = ''; cbox.setAttribute('aria-live', 'polite'); cbox.hidden = true;
      const go = btn('댓글 달기', 'cm-comment', '', 'oss-ghost', busy); go.dataset.cmCommentSubmit = '';
      form.append(lab, t, cbox, el('p', 'oss-note', '댓글은 고칠 수 없습니다. 지우고 다시 써 주세요. 메일 주소와 전화번호는 가린 채로 올라갑니다.'), go);
      sec.append(form);
    }
    out.push(sec);
    return out;
  }
  /* 미리 보기 자리: 비밀값 경고, 가린 항목, 가린 뒤의 글. 쓰는 동안 sync가 같은 함수로 다시 채운다 */
  function previewNodes(pv) {
    const box = el('section', 'cm-preview'); box.dataset.cmPreview = ''; box.setAttribute('aria-label', '올라갈 글 미리 보기');
    fillPreview(box, pv);
    return box;
  }
  function fillPreview(box, pv) {
    const kids = [];
    if (pv.blocked) {
      const w = el('div', 'cm-block'); w.setAttribute('role', 'alert');
      w.append(el('b', '', '비밀값으로 보이는 글자가 있어 올릴 수 없습니다.'),
        el('span', '', `${pv.secretLabels.join(', ')}${pv.secretWhere.length ? ' (' + [...new Set(pv.secretWhere.map(s => `${s.field} ${s.line}번째 줄`))].join(', ') + ')' : ''}을 지운 뒤 올려 주세요.`));
      kids.push(w);
    }
    if (pv.maskTotal) kids.push(el('p', 'cm-mask', `${pv.maskLabels.join(', ')} ${pv.maskTotal}곳을 ●●●로 가린 채로 올립니다.`));
    if (pv.nameContact) kids.push(el('p', 'oss-note', '다른 분의 이름과 연락처가 함께 보여, 올린 뒤 운영자가 한 번 더 살펴봅니다.'));
    if (pv.links) kids.push(el('p', 'oss-note', '바깥 링크가 있습니다. 가입한 지 7일이 지나지 않았으면 운영자가 확인한 뒤에 보입니다.'));
    if (!pv.blocked && !pv.maskTotal) kids.push(el('p', 'oss-note', '비밀값과 개인정보로 보이는 글자가 없습니다. 아래 그대로 올라갑니다.'));
    const final = el('div', 'cm-final');
    final.append(el('p', 'cm-final-h', '올라갈 글'), el('p', 'cm-final-t', pv.masked.title || '제목 없음'));
    const pre = el('pre', 'cm-final-b'); pre.textContent = pv.masked.body || ''; final.append(pre);
    kids.push(final);
    box.replaceChildren(...kids);
  }
  /* 댓글 입력 중: 비밀값이면 경고하고 댓글 달기를 잠그며, 개인정보는 ●●●로 가린 뒤의 댓글을 바로 보인다 */
  function fillCommentPreview(box, pv) {
    const kids = [];
    if (pv.blocked) {
      const w = el('div', 'cm-block'); w.setAttribute('role', 'alert');
      w.append(el('b', '', '비밀값으로 보이는 글자가 있어 댓글을 달 수 없습니다.'),
        el('span', '', `${pv.secretLabels.join(', ')}${pv.secretLines.length ? ' (' + pv.secretLines.map(n => `${n}번째 줄`).join(', ') + ')' : ''}을 지운 뒤 달아 주세요.`));
      kids.push(w);
    } else if (pv.maskTotal) {
      kids.push(el('p', 'cm-mask', `${pv.maskLabels.join(', ')} ${pv.maskTotal}곳을 ●●●로 가린 채로 올립니다.`));
      const pre = el('pre', 'cm-final-b'); pre.textContent = pv.masked; kids.push(pre);
    }
    box.replaceChildren(...kids);
    box.hidden = !kids.length;
  }
  const fieldRow = (label, input, id) => { const r = el('div', 'cm-field'); const l = el('label', 'cm-label', label); l.htmlFor = id; input.id = id; r.append(l, input); return r; };
  // 진단의 「관련 기능」 값은 본체 점검표 열쇠(solio-community-diagnose.cjs)라 그대로 두고 보이는 이름만 새 이름으로 쓴다
  const featureName = v => (v === '사무실' ? 'AI 직원' : v);
  const select = (name, options, value, empty, label = v => v) => {
    const s = el('select', 'fx-in cm-select'); s.dataset.fxF = name;
    const o0 = el('option', '', empty); o0.value = ''; s.append(o0);
    for (const v of options) { const o = el('option', '', label(v)); o.value = v; if (v === value) o.selected = true; s.append(o); }
    s.value = value || '';
    return s;
  };
  function composeView(sc) {
    const c = sc.compose, out = [];
    if (c.mode === 'new') { const b = jelly('게시판', c.boards, c.board, 'cm-draft-board'); b.classList.add('cm-boards'); out.push(b); }
    else out.push(el('p', 'cm-board-name', c.boardName));
    if (c.hint) out.push(el('p', 'oss-note', c.hint));
    const form = el('div', 'cm-form');
    const title = el('input', 'fx-in cm-title-in'); title.type = 'text'; title.dataset.fxF = 'cm-title'; title.value = c.title; title.maxLength = 120; title.placeholder = '한 줄로 무엇에 관한 글인지 적어 주세요';
    form.append(fieldRow('제목', title, 'cm-title-in'));
    const metas = el('div', 'cm-metas');
    metas.append(fieldRow('업종', select('cm-industry', c.industries, c.meta.industry, '고르지 않음'), 'cm-industry-in'), fieldRow('관련 기능', select('cm-feature', c.features, c.meta.feature, '고르지 않음', featureName), 'cm-feature-in'));
    if (c.board === 'rules') { const d = el('input', 'fx-in'); d.type = 'text'; d.dataset.fxF = 'cm-department'; d.value = c.meta.department; d.maxLength = 40; d.placeholder = '예: 손님 응대'; metas.append(fieldRow('쓰는 부서', d, 'cm-department-in')); }
    form.append(metas);
    const body = el('textarea', 'oss-ta cm-body-in'); body.dataset.fxF = 'cm-body'; body.value = c.body; body.rows = 12; body.maxLength = 20000;
    body.placeholder = c.board === 'qna' ? '어디에서 막히셨나요?' : c.board === 'rules' ? '규칙이나 지시문 원문을 붙여 넣어 주세요' : '어떤 일을 맡겼고, 전과 후가 어떻게 달라졌나요?';
    form.append(fieldRow('본문', body, 'cm-body-in'));
    if (c.bounty) form.append(bountyBlock(c.bounty, !!sc.busy));
    out.push(form, previewNodes(c.preview));
    if (c.error) { const e = el('div', 'cm-err'); e.setAttribute('role', 'alert'); e.append(el('span', '', c.error)); out.push(e); }
    const row = el('div', 'oss-row cm-save');
    const ok = btn(c.mode === 'edit' ? '고친 글 올리기' : '올리기', 'cm-submit', '', 'oss-pill', !!sc.busy || c.preview.blocked || !c.title.trim() || !c.body.trim()); ok.dataset.cmSubmit = '';
    row.append(ok, btn('쓰기 그만두기', 'cm-draft-cancel', '', 'oss-ghost', !!sc.busy));
    out.push(row, el('p', 'oss-note', '올리기를 눌러야 올라갑니다. 비밀값은 앱과 서버에서 한 번 더 확인합니다.'));
    return out;
  }
  function mineView(sc) {
    const m = sc.mine, out = [el('p', 'oss-note', '검토 중이거나 지운 글은 제목과 본문 없이 상태만 보여 드립니다.')];
    if (m.error) out.push(errorLine(m.error));
    const ul = el('ul', 'cm-list cm-mine');
    for (const i of m.items) {
      const li = el('li', 'cm-mine-row');
      const f = facts([el('b', '', i.kindName), tag(i.stateLabel, i.state === 'visible' ? 'ok' : i.state === 'deleted' ? '' : 'warn'), i.when, i.reason ? '사유 ' + i.reason : null]);
      const row = el('div', 'cm-cacts');
      if (i.canOpen) row.append(btn('글 보기', 'cm-open', i.id, 'oss-ghost'));
      if (i.appealable) row.append(btn('이의 신청', 'cm-appeal', i.targetType + ':' + i.id, 'oss-ghost'));
      else if (i.appealed) row.append(el('span', 'oss-note', '이의 신청을 보냈습니다'));
      li.append(f, row); ul.append(li);
    }
    if (!m.loading && !m.error && !m.items.length) ul.append(el('li', 'fx-empty', '아직 쓴 글이 없습니다.'));
    out.push(ul);
    if (m.loading) out.push(el('p', 'oss-note cm-busy fx-breath', '불러오는 중입니다.'));
    return out;
  }
  const area = (name, value, rows, max, placeholder = '') => { const t = el('textarea', 'oss-ta'); t.dataset.fxF = name; t.value = value || ''; t.rows = rows; t.maxLength = max; if (placeholder) t.placeholder = placeholder; return t; };
  /* 솔리오 1차 진단: 입력 → 정리 중 → 결과(셀프 점검, 진단서 다듬기, 전달 방식, 감사 크레딧, 최종 미리보기와 동의) */
  function diagnoseView(sc) {
    const g = sc.diagnose, busy = !!sc.busy, out = [btn('← 목록으로', 'cm-back', '', 'oss-link cm-back')];
    if (g.step === 'running') {
      const box = el('div', 'cm-diag-run'); box.setAttribute('aria-live', 'polite');
      if (g.byokRun) box.append(el('p', 'cm-notice', CREDIT_COPY.byokRun));
      box.append(el('p', 'oss-note cm-busy fx-breath', CREDIT_COPY.running));
      out.push(box);
      return out;
    }
    if (g.step === 'input' || !g.result) {
      out.push(el('p', 'cm-notice', CREDIT_COPY.aiNotice));
      const form = el('div', 'cm-form');
      form.append(fieldRow(CREDIT_COPY.featureLabel, select('dg-in-feature', g.features, g.feature, '기능을 골라 주세요', featureName), 'dg-in-feature-in'));
      form.append(fieldRow(CREDIT_COPY.symptomLabel, area('dg-in-symptom', g.symptom, 5, 2000, CREDIT_COPY.symptomHint), 'dg-in-symptom-in'));
      form.append(el('p', 'oss-note', '증상은 최소 10자 이상 적어 주세요.'));
      form.append(fieldRow(CREDIT_COPY.triedLabel, area('dg-in-tried', g.tried, 3, 500), 'dg-in-tried-in'));
      out.push(form);
      if (g.error) out.push(errBox(g.error));
      const row = el('div', 'oss-row cm-save');
      row.append(btn(CREDIT_COPY.start, 'cm-diag-start', '', 'oss-pill', busy));
      out.push(row);
      return out;
    }
    const r = g.result;
    if (r.notice) out.push(el('p', 'cm-notice', r.notice));
    if (r.byok) out.push(btn(CREDIT_COPY.byokBtn, 'cm-diag-byok', '', 'oss-ghost cm-byok', busy));
    if (r.preMasked) out.push(el('p', 'cm-mask', '입력하신 내용 중 개인정보로 보이는 부분은 ●●●로 가린 뒤 정리했습니다.'));
    const self = el('section', 'cm-self'); self.setAttribute('aria-label', CREDIT_COPY.selfTitle);
    self.append(el('h3', 'cm-sec-h', CREDIT_COPY.selfTitle));
    const ol = el('ol', 'cm-steps'); for (const s of r.selfChecks) ol.append(el('li', '', s)); self.append(ol);
    const selfRow = el('div', 'oss-row');
    selfRow.append(btn(CREDIT_COPY.selfDone, 'cm-diag-solved', '', 'oss-ghost cm-solved', busy), btn('다른 문제 새로 진단하기', 'cm-diag-reset', '', 'oss-link', busy));
    self.append(selfRow);
    out.push(self);
    const human = el('section', 'cm-human'); human.setAttribute('aria-label', CREDIT_COPY.humanTitle);
    human.append(el('h3', 'cm-sec-h', CREDIT_COPY.humanTitle));
    const card = el('div', 'cm-form cm-dform');
    card.append(fieldRow('관련 기능', select('dg-feature', r.features, r.card.feature, '기능을 골라 주세요', featureName), 'dg-feature-in'));
    card.append(fieldRow('증상 요약', area('dg-symptom', r.card.symptom, 4, 2000), 'dg-symptom-in'));
    const env = el('div', 'cm-field'); env.append(el('p', 'cm-label', '확인된 환경'), el('p', 'cm-env', r.environment || '없음')); card.append(env);
    card.append(fieldRow('시도해 본 조치', area('dg-tried', r.card.tried, 3, 3300), 'dg-tried-in'));
    card.append(fieldRow('의심되는 원인', area('dg-causes', r.card.causes, 3, 3300), 'dg-causes-in'));
    card.append(el('p', 'oss-note', '시도해 본 조치와 의심되는 원인은 한 줄에 하나씩 적어 주세요.'));
    card.append(fieldRow('사람에게 확인할 질문', area('dg-ask', r.card.ask, 3, 1000), 'dg-ask-in'));
    human.append(card);
    const routes = el('div', 'cm-routes'); routes.setAttribute('role', 'group'); routes.setAttribute('aria-label', '전달 방식');
    for (const [id, name, note] of [['public', CREDIT_COPY.routePublic, CREDIT_COPY.routePublicNote], ['private', CREDIT_COPY.routePrivate, CREDIT_COPY.routePrivateNote]]) {
      const b = btn('', 'cm-diag-route', id, 'cm-route', busy); b.setAttribute('aria-pressed', String(r.route === id));
      b.append(el('b', '', name), el('span', '', note)); routes.append(b);
    }
    human.append(routes);
    if (r.route === 'public') {
      const t = el('input', 'fx-in'); t.type = 'text'; t.dataset.fxF = 'dg-title'; t.value = r.title; t.maxLength = 120; t.placeholder = '한 줄로 무엇에 관한 질문인지 적어 주세요';
      human.append(fieldRow('제목', t, 'dg-title-in'));
    }
    human.append(bountyBlock(r.bounty, busy));
    out.push(human);
    if (g.error) out.push(errBox(g.error));
    if (!r.consent) {
      const row = el('div', 'oss-row cm-save');
      row.append(btn('최종 미리보기', 'cm-diag-preview', '', 'oss-pill', !r.canPreview));
      out.push(row);
      return out;
    }
    const c = r.consent, pv = el('section', 'cm-preview cm-consent'); pv.dataset.cmConsent = ''; pv.setAttribute('aria-label', '최종 미리보기');
    pv.append(el('h3', 'cm-sec-h', '최종 미리보기'), el('p', 'oss-note', CREDIT_COPY.maskNotice));
    if (c.masked) pv.append(el('p', 'cm-mask', '개인정보로 보이는 부분은 ●●●로 가린 채로 전달합니다.'));
    if (c.route === 'public') {
      const final = el('div', 'cm-final'); final.append(el('p', 'cm-final-h', '올라갈 글'), el('p', 'cm-final-t', c.title));
      const pre = el('pre', 'cm-final-b'); pre.textContent = c.body; final.append(pre); pv.append(final);
    }
    pv.append(diagCard(c.rows), el('p', 'cm-facts', c.bountyCredits > 0 ? `해결 감사 크레딧 ${c.bountyCredits}` : '해결 감사 크레딧 없음'));
    pv.append(check(r.agreeText, 'cm-diag-agree', r.agree, busy, 'cm-check cm-agree'));
    const row = el('div', 'oss-row cm-save');
    const go = btn(r.sending ? '보내는 중입니다' : '동의하고 보내기', 'cm-diag-send', '', 'oss-pill', !r.canSend); go.dataset.cmDiagSend = '';
    row.append(go);
    pv.append(row);
    out.push(pv);
    return out;
  }
  function diagnosticsView(sc) {
    const g = sc.diagnostics, out = [];
    if (g.error) out.push(errorLine(g.error));
    const ul = el('ul', 'cm-list cm-diags'); ul.setAttribute('aria-label', g.title); ul.setAttribute('aria-busy', String(!!g.loading));
    for (const i of g.items) {
      const li = el('li');
      const head = [el('span', 'cm-board-name', i.feature || '관련 기능 없음'), el('span', 'cm-title', i.summary || '증상 요약 없음')];
      const f = facts([tag(i.stateLabel, i.state === 'answered' ? 'warn' : i.state === 'resolved' ? 'ok' : ''), badgeTag(i.bounty), i.when, i.purge]);
      if (i.canOpen) { const b = btn('', 'cm-diag-open', i.id, 'cm-row'); b.append(...head, f); li.append(b); }
      else { const d = el('div', 'cm-row is-gone'); d.append(...head, f); li.append(d); }
      ul.append(li);
    }
    out.push(ul);
    if (g.loading) out.push(el('p', 'oss-note cm-busy fx-breath', '불러오는 중입니다.'));
    if (g.empty) out.push(el('p', 'fx-empty cm-empty', g.empty));
    return out;
  }
  function diagnosticView(sc) {
    const x = sc.diagnostic, busy = !!sc.busy, out = [btn('← 목록으로', 'cm-back', '', 'oss-link cm-back')];
    if (x.loading) return [...out, el('p', 'oss-note cm-busy fx-breath', '진단 요청을 불러오는 중입니다.')];
    if (x.error) return [...out, errorLine(x.error)];
    const art = el('article', 'cm-post cm-diag-detail');
    art.append(el('p', 'cm-board-name', CREDIT_COPY.diagsTitle));
    art.append(facts([tag(x.stateLabel, x.state === 'answered' ? 'warn' : x.state === 'resolved' ? 'ok' : ''), badgeTag(x.bounty), x.when, x.purge, x.mentor ? `담당 ${x.mentor}` : null]));
    art.append(diagCard(x.rows));
    const row = el('div', 'oss-row cm-acts');
    if (x.canResolve) row.append(btn(x.resolveLabel, 'cm-diag-resolve', '', 'oss-pill', busy));
    if (x.canPublish) row.append(btn(CREDIT_COPY.share, 'cm-diag-publish', '', x.canResolve ? 'oss-ghost' : 'oss-pill', busy));
    if (x.canDelete) row.append(btn(CREDIT_COPY.deleteNow, 'cm-diag-delete', '', 'oss-ghost cm-danger', busy));
    if (row.childNodes.length) art.append(row);
    out.push(art);
    const sec = el('section', 'cm-comments cm-replies'); sec.setAttribute('aria-label', '받은 답변');
    sec.append(el('h4', 'cm-h', `받은 답변 ${x.replies.filter(r => r.staff).length}개`));
    const ul = el('ul', 'cm-clist');
    for (const r of x.replies) {
      const li = el('li', 'cm-comment cm-reply' + (r.staff ? '' : ' is-mine'));
      li.append(facts([tag(r.role, r.staff ? 'cm-badge' : ''), r.alias ? el('b', '', r.alias) : null, r.when]));
      if (!r.staff) { li.append(el('p', 'cm-p', r.summary)); ul.append(li); continue; }
      const dl = el('dl', 'cm-dl');
      if (r.summary) dl.append(el('dt', 'cm-dt', REPLY_LABELS.summary), el('dd', 'cm-dd', r.summary));
      if (r.steps.length) { const dd = el('dd', 'cm-dd'), o = el('ol', 'cm-steps'); for (const s of r.steps) o.append(el('li', '', s)); dd.append(o); dl.append(el('dt', 'cm-dt', REPLY_LABELS.steps), dd); }
      if (r.prevention) dl.append(el('dt', 'cm-dt', REPLY_LABELS.prevention), el('dd', 'cm-dd', r.prevention));
      if (r.suggestedRule) { const dd = el('dd', 'cm-dd'), pre = el('pre', 'cm-final-b'); pre.textContent = r.suggestedRule; dd.append(pre); dl.append(el('dt', 'cm-dt', REPLY_LABELS.suggestedRule), dd); }
      li.append(dl); ul.append(li);
    }
    if (!x.replies.length) ul.append(el('li', 'fx-empty', '아직 받은 답변이 없습니다. 멘토나 운영팀이 확인하면 이곳에 보입니다.'));
    sec.append(ul);
    if (x.canFollowup) {
      const form = el('div', 'cm-cform');
      const lab = el('label', 'sr', '보충 설명 쓰기'); lab.htmlFor = 'cm-diag-followup-in';
      const t = area('cm-diag-followup', x.followupDraft || '', 3, 2000, '담당자에게 덧붙일 내용을 적어 주세요'); t.id = 'cm-diag-followup-in';
      form.append(lab, t, el('p', 'oss-note', `보충 설명은 ${x.followupLeft}번 더 보낼 수 있습니다. 메일 주소와 전화번호는 가린 채로 보냅니다.`), btn('보충 설명 보내기', 'cm-diag-followup', '', 'oss-ghost', busy));
      sec.append(form);
    }
    out.push(sec);
    return out;
  }
  /* 지갑, 크레딧 채택 확인, 지급 검토 요청, 비공개 진단 지우기, 커뮤니티 공유 창 */
  function creditCard(m, busy) {
    const card = el('div', 'cm-card' + (m.kind === 'publish' || m.kind === 'wallet' ? ' cm-import-card' : ''));
    const h = el('h3', 'cm-modal-h', m.title); h.id = 'cm-modal-h'; h.tabIndex = -1; card.append(h);
    const row = el('div', 'oss-row');
    const close = btn('닫기', 'cm-modal-close', '', 'oss-ghost');
    if (m.kind === 'wallet') {
      if (m.loading) card.append(el('p', 'oss-note cm-busy fx-breath', '크레딧을 불러오는 중입니다.'));
      if (m.error) card.append(errBox(m.error));
      if (m.frozen) card.append(errBox(m.frozen));
      const dl = el('dl', 'cm-dl cm-wallet-sum');
      for (const [k, v] of [['사용할 수 있는 크레딧', m.available], ['예치 중', m.escrowed], ['지금까지 받은 크레딧', m.earned], ['지금까지 쓴 크레딧', m.spent]]) dl.append(el('dt', 'cm-dt', k), el('dd', 'cm-dd fx-num', String(v)));
      card.append(dl, el('p', 'oss-note', m.about), el('p', 'cm-label', '최근 크레딧 기록'));
      const ul = el('ul', 'cm-ledger');
      for (const e of m.ledger) { const li = el('li'); li.append(el('span', '', e.label), num(e.delta, e.plus ? 'on' : ''), el('span', 'cm-when', e.when)); ul.append(li); }
      if (!m.loading && !m.error && !m.ledger.length) ul.append(el('li', 'fx-empty', '아직 크레딧 기록이 없습니다.'));
      card.append(ul);
      row.append(close);
    } else if (m.kind === 'accept') {
      row.append(btn(m.confirm, 'cm-accept-yes', '', 'oss-pill', busy), close);
    } else if (m.kind === 'review') {
      card.append(el('p', 'oss-note', m.note));
      const t = area('cm-modal-text', m.reason, 3, 1000, '운영팀에 덧붙일 말이 있으면 적어 주세요(비워 둬도 됩니다)'); t.setAttribute('aria-label', '덧붙일 말'); card.append(t);
      row.append(btn('검토 요청 보내기', 'cm-bounty-review-send', '', 'oss-pill', busy), close);
    } else if (m.kind === 'diag-delete') {
      card.append(el('p', m.unsettled ? 'cm-mask' : 'oss-note', m.note));
      if (m.unsettled) {
        if (m.canResolve) row.append(btn(m.resolveLabel, 'cm-diag-delete-resolve', '', 'oss-pill', busy));
        row.append(btn('환불 검토 요청 후 본문 먼저 지우기', 'cm-diag-delete-yes', 'review', 'oss-ghost cm-danger', busy), close);
      } else row.append(btn(CREDIT_COPY.deleteNow, 'cm-diag-delete-yes', '', 'oss-pill', busy), close);
    } else if (m.kind === 'publish') {
      const t = el('input', 'fx-in'); t.type = 'text'; t.dataset.fxF = 'cm-pub-title'; t.value = m.postTitle; t.maxLength = 120;
      card.append(fieldRow('제목', t, 'cm-pub-title-in'), fieldRow('본문', area('cm-pub-body', m.body, 5, 20000), 'cm-pub-body-in'));
      if (m.canInclude) card.append(check('멘토와 운영팀 답변도 함께 올리기', 'cm-pub-include', m.includeReply, busy));
      else if (m.notShareable) card.append(el('p', 'oss-note', '답변 작성자가 비공개 전용으로 보낸 답변이라 질문과 진단서만 공유할 수 있습니다.'));
      card.append(el('p', 'oss-note', CREDIT_COPY.maskNotice));
      if (!m.preview) row.append(btn('미리보기 만들기', 'cm-pub-preview', '', 'oss-pill', !m.canPreview), close);
      else {
        const box = el('div', 'cm-final cm-import-final'); box.dataset.cmPubPreview = '';
        box.append(el('p', 'cm-final-h', '올라갈 글'), el('p', 'cm-final-t', m.preview.title));
        const pre = el('pre', 'cm-final-b'); pre.textContent = m.preview.body; box.append(pre);
        if (m.preview.masked) box.append(el('p', 'cm-mask', '개인정보로 보이는 부분은 ●●●로 가린 채로 올립니다.'));
        card.append(box, diagCard(m.preview.rows));
        if (m.preview.replyBody) { const rb = el('div', 'cm-final'); rb.append(el('p', 'cm-final-h', '함께 올라갈 답변')); const p2 = el('pre', 'cm-final-b'); p2.textContent = m.preview.replyBody; rb.append(p2); card.append(rb); }
        card.append(check(m.agreeText, 'cm-pub-agree', m.agree, busy, 'cm-check cm-agree'));
        row.append(btn('커뮤니티에 공유하기', 'cm-pub-send', '', 'oss-pill', !m.canSend), close);
      }
    }
    // 단추로 일을 시키는 칸(채택, 검토 요청, 진단 지우기, 공유)은 실패 글 자리를 단추 줄 바로 위에 둔다. 공유 칸은 미리 보기가 길어
    // 칸 안에서 내려 보므로, 글이 미리 보기 위가 아니라 누른 단추 바로 위에 서야 보인다. 지갑 칸은 닫기만 있어 그때 끼운다(12-17)
    if (m.kind !== 'wallet') card.append(faultSlot(m.error));
    card.append(row);
    return card;
  }
  /* 「내 부서에 넣기」 창: 부서, 넣을 자리, 넣는 방법, 적용 뒤 모습. 꽉 찬 흰 알약은 주 행동 하나다 */
  function importCard(m, busy) {
    const card = el('div', 'cm-card cm-import-card');
    const h = el('h3', 'cm-modal-h', m.title); h.id = 'cm-modal-h'; h.tabIndex = -1; card.append(h);
    const row = el('div', 'oss-row cm-import-acts');
    if (m.done) {
      card.append(el('p', 'oss-note', `${m.done.deptName}의 ${m.done.targetLabel}에 넣었습니다. 다음 일부터 이 규칙을 따릅니다.`));
      if (m.done.hadMask) card.append(el('p', 'cm-mask', '공유할 때 가려진 ●●● 자리가 있습니다. 부서 규칙에서 우리 가게 정보로 바꿔 써 주세요.'));
      card.append(faultSlot(m.error));
      row.append(btn(busy ? '여는 중…' : '부서 규칙에서 확인하기', 'cm-import-open-rules', '', 'oss-pill', busy), btn('커뮤니티 계속 보기', 'cm-modal-close', '', 'oss-ghost', busy));
      card.append(row);
      return card;
    }
    if (m.postTitle) card.append(el('p', 'cm-import-from', `「${m.postTitle}」의 원문을 넣습니다.`));
    if (m.deptsLoading) { card.append(el('p', 'oss-note cm-busy fx-breath', '부서 목록을 불러오는 중입니다.')); row.append(btn('닫기', 'cm-modal-close', '', 'oss-ghost')); card.append(row); return card; }
    if (m.deptsError) {
      const e = el('div', 'cm-err'); e.setAttribute('role', 'alert'); e.append(el('span', '', m.deptsError));
      card.append(e);
      row.append(btn('다시 불러오기', 'cm-import-reload', '', 'oss-pill'), btn('닫기', 'cm-modal-close', '', 'oss-ghost'));
      card.append(row);
      return card;
    }
    if (m.noDepts) {
      card.append(el('p', 'oss-note', '아직 규칙을 넣을 부서가 없습니다. AI 직원에서 부서를 먼저 만든 뒤 다시 넣어 주세요.'));
      card.append(faultSlot(m.error));
      row.append(btn(busy ? '여는 중…' : '부서 만들러 가기', 'cm-import-add-dept', '', 'oss-pill', busy), btn('닫기', 'cm-modal-close', '', 'oss-ghost', busy));
      card.append(row);
      return card;
    }
    const s = el('select', 'fx-in cm-select cm-import-dept'); s.dataset.fxF = 'cm-import-dept'; s.id = 'cm-import-dept-in';
    for (const [name, id] of m.departments) { const o = el('option', '', name); o.value = id; if (id === m.deptId) o.selected = true; s.append(o); }
    s.value = m.deptId || '';
    if (busy) s.disabled = true;
    card.append(fieldRow('넣을 부서', s, 'cm-import-dept-in'));
    const into = jelly('넣을 자리', m.targets.map(([t, v]) => [t, v, null, busy]), m.into, 'cm-import-target'); into.classList.add('cm-import-into');
    card.append(el('p', 'cm-label', '넣을 자리'), into);
    const how = jelly('기존 내용이 있을 때 넣는 방법', m.modes.map(([t, v]) => [t, v, null, busy]), m.mode, 'cm-import-mode'); how.classList.add('cm-import-mode');
    card.append(el('p', 'cm-label', '기존 내용이 있을 때 넣는 방법'), how);
    if (m.replaceWarn) card.append(el('p', 'cm-mask', '지금 적혀 있는 내용을 지우고 이 규칙으로 바꿉니다.'));
    else if (m.emptyNote) card.append(el('p', 'oss-note', '지금 비어 있어 새 내용으로 바로 들어갑니다.'));
    if (m.hadMask) card.append(el('p', 'cm-mask', '공유할 때 가려진 ●●● 자리가 있습니다. 적용한 뒤 부서 규칙에서 우리 가게 정보로 바꿔 써 주세요.'));
    if (m.snapLoading) card.append(el('p', 'oss-note cm-busy fx-breath', '이 부서의 규칙을 불러오는 중입니다.'));
    const fault = m.error || m.snapError || (m.plan && !m.plan.ok ? m.plan.text : '');
    if (m.preview && !m.snapLoading) {
      const box = el('div', 'cm-final cm-import-final'); box.dataset.cmImportPreview = '';
      box.append(el('p', 'cm-final-h', '적용 후 모습'), el('p', 'cm-final-t', m.preview.summary));
      if (m.preview.kind === 'role') {
        box.append(el('p', 'cm-final-h', '부서 역할'));
        const pre = el('pre', 'cm-final-b'); pre.textContent = m.preview.role || '적지 않음'; box.append(pre);
        box.append(el('p', 'cm-final-h', '금지 사항'));
        if (m.preview.bans.length) { const ul = el('ul', 'cm-import-bans'); for (const b of m.preview.bans) ul.append(el('li', '', b)); box.append(ul); } else box.append(el('p', 'oss-note', '없음'));
        if (m.preview.skipped) box.append(el('p', 'oss-note', `이미 있는 금지 사항 ${m.preview.skipped}건은 빼고 넣습니다.`));
      } else { const pre = el('pre', 'cm-final-b'); pre.textContent = m.preview.text; box.append(pre); }
      card.append(box);
    }
    card.append(faultSlot(fault, fault && (m.conflict || m.snapError) ? btn(m.conflict ? '최신 내용 다시 불러오기' : '다시 불러오기', 'cm-import-reload', '', 'oss-ghost', busy) : null));
    const go = btn(m.busy ? '넣는 중입니다' : '내 부서에 적용', 'cm-import-apply', '', 'oss-pill', !m.canApply); go.dataset.cmImportApply = '';
    row.append(go, btn('닫기', 'cm-modal-close', '', 'oss-ghost', busy));
    card.append(row);
    return card;
  }
  function modalView(sc) {
    const m = sc.modal, busy = !!sc.busy;
    if (m.kind === 'import') {
      const wrap = el('div', 'cm-modal'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'cm-modal-h'); wrap.dataset.cmModal = 'import';
      wrap.append(importCard(m, busy));
      return wrap;
    }
    const wrap = el('div', 'cm-modal'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'cm-modal-h'); wrap.dataset.cmModal = m.kind;
    if (['wallet', 'accept', 'review', 'diag-delete', 'publish'].includes(m.kind)) { wrap.append(creditCard(m, busy)); return wrap; }
    const card = el('div', 'cm-card');
    const h = el('h3', 'cm-modal-h', m.title); h.id = 'cm-modal-h'; h.tabIndex = -1; card.append(h);
    if (m.kind === 'report') {
      const r = jelly('신고 사유', m.reasons, m.pick, 'cm-report-reason'); r.classList.add('cm-reasons'); card.append(r);
      const t = el('textarea', 'oss-ta'); t.dataset.fxF = 'cm-modal-text'; t.rows = 3; t.maxLength = 500; t.value = m.note || ''; t.placeholder = '덧붙일 말이 있으면 적어 주세요(고르기만 해도 됩니다)'; t.setAttribute('aria-label', '덧붙일 말');
      card.append(t, el('p', 'oss-note', '신고한 분은 운영자에게만 보입니다. 한 글은 한 번만 신고할 수 있습니다.'));
    } else if (m.kind === 'appeal') {
      card.append(el('p', 'oss-note', '운영자가 지운 이유: ' + m.reasonLabel));
      const t = el('textarea', 'oss-ta'); t.dataset.fxF = 'cm-modal-text'; t.rows = 5; t.maxLength = 1000; t.placeholder = '어떤 점이 잘못 판단되었다고 보시는지 적어 주세요'; t.setAttribute('aria-label', '이의 내용');
      card.append(t, el('p', 'oss-note', '이의 신청은 한 글에 한 번만 보낼 수 있습니다.'));
    } else card.append(el('p', 'oss-note', m.note));
    card.append(faultSlot(m.error));
    const row = el('div', 'oss-row');
    const go = m.kind === 'report' ? btn('신고 보내기', 'cm-report-send', '', 'oss-pill', busy) : m.kind === 'appeal' ? btn('이의 신청 보내기', 'cm-appeal-send', '', 'oss-pill', busy) : btn('지우기', 'cm-delete-yes', '', 'oss-pill', busy);
    row.append(go, btn('닫기', 'cm-modal-close', '', 'oss-ghost'));
    card.append(row); wrap.append(card);
    return wrap;
  }
  function headline(sc) {
    if (sc.view === 'compose') return [sc.compose.mode === 'edit' ? '글 고치기' : '새 글 쓰기', '올리기 전에 비밀값은 막고, 메일 주소와 전화번호 같은 개인정보는 가려서 보여 드립니다.'];
    if (sc.view === 'mine') return ['내가 쓴 글', '글과 댓글이 지금 어떤 상태인지 보여 드립니다.'];
    if (sc.view === 'diagnose') return [CREDIT_COPY.diagnoseCta, CREDIT_COPY.diagnoseSub];
    if (sc.view === 'diagnostics') return [CREDIT_COPY.diagsTitle, '멘토와 운영팀에만 보낸 진단서와 받은 답변을 모아 봅니다.'];
    if (sc.view === 'post' || sc.view === 'diagnostic') return [''];
    return ['다른 가게는 AI 직원을 이렇게 씁니다.', '잘 먹힌 규칙과 지시문, 막힌 곳과 해결을 서로 나눕니다.'];
  }
  function build(sc) {
    cur = sc;
    const parts = [header(sc)];
    const hl = headline(sc);
    if (hl[0]) parts.push(say(hl)); else { const h = say(['']); h.classList.add('sr'); h.textContent = sc.view === 'diagnostic' ? '비공개 진단 요청 보기' : '글 보기'; parts.push(h); }
    if (sc.view !== 'compose' && sc.view !== 'diagnose') parts.push(tabs(sc));
    if (sc.view === 'compose') parts.push(...composeView(sc));
    else if (sc.view === 'diagnose' && sc.diagnose) parts.push(...diagnoseView(sc));
    else if (sc.view === 'post') parts.push(...postView(sc));
    else if (sc.view === 'mine') parts.push(...mineView(sc));
    else if (sc.view === 'diagnostics' && sc.diagnostics) parts.push(...diagnosticsView(sc));
    else if (sc.view === 'diagnostic' && sc.diagnostic) parts.push(...diagnosticView(sc));
    else parts.push(...list(sc));
    parts.push(liveSpot());
    if (sc.modal) parts.push(modalView(sc));
    return parts;
  }
  /* 쓰는 동안: 미리 보기와 올리기 단추만 바로 고치고, 쓴 글은 방에 받아 둔다(다시 그리지 않는다) */
  function sync() {
    if (cur?.view === 'post') {
      const area = host.querySelector('[data-fx-f="cm-comment"]'), box = host.querySelector('[data-cm-comment-preview]');
      if (!area || !box) return;
      const pv = commentPreview(area.value);
      fillCommentPreview(box, pv);
      const s = host.querySelector('[data-cm-comment-submit]');
      if (s) { const off = !!cur.busy || pv.blocked; s.disabled = off; if (off) s.setAttribute('aria-disabled', 'true'); else s.removeAttribute('aria-disabled'); }
      return;
    }
    if (!cur || cur.view !== 'compose') return;
    const v = name => host.querySelector(`[data-fx-f="${name}"]`)?.value ?? '';
    const board = cur.compose.board, meta = {};
    if (v('cm-industry')) meta.industry = v('cm-industry');
    if (v('cm-feature')) meta.feature = v('cm-feature');
    if (board === 'rules' && v('cm-department').trim()) meta.department = v('cm-department').trim();
    const pv = composePreview({ title: v('cm-title').trim(), body: v('cm-body').trim(), meta });
    const box = host.querySelector('[data-cm-preview]'); if (box) fillPreview(box, pv);
    const s = host.querySelector('[data-cm-submit]');
    if (s) { const off = !!cur.busy || pv.blocked || !v('cm-title').trim() || !v('cm-body').trim(); s.disabled = off; if (off) s.setAttribute('aria-disabled', 'true'); else s.removeAttribute('aria-disabled'); }
  }
  const onInput = e => {
    if (!cur || !host.contains(e.target) || !e.target?.dataset?.fxF) return;
    const fields = {};
    host.querySelectorAll('[data-fx-f]').forEach(n => { fields[n.dataset.fxF] = n.value; });
    // 넣을 부서를 고르면 곧바로 그 부서의 규칙을 다시 읽는다
    if (e.target.dataset.fxF === 'cm-import-dept') { if (e.type === 'change') send({ act: 'cm-import-dept', arg: e.target.value, fields }); return; }
    sync();
    send({ act: 'cm-input', arg: '', fields });
  };
  /* 찾기 칸에서 Enter를 누르면 찾는다 */
  const onKey = e => {
    if (e.key !== 'Enter' || e.isComposing || e.target?.dataset?.fxF !== 'cm-q') return;
    e.preventDefault();
    send({ act: 'cm-search', arg: '', fields: { 'cm-q': e.target.value } });
  };
  host.addEventListener('input', onInput);
  host.addEventListener('change', onInput);
  host.addEventListener('keydown', onKey);
  let modalWas = '';
  return {
    render(sc) {
      if (!sc) { cur = null; modalWas = ''; K.render(null); return; }
      K.render(sc, build, 'fx cm');
      // K.render는 build(sc) 결과를 host 직계 자식(.fx.cm) 안에 그린다. 모달의 형제 요소만 inert로 잠그고 모달 자체는 절대 잠그지 않는다
      const modalEl = sc.modal ? host.querySelector('[data-cm-modal]') : null;
      const container = modalEl ? modalEl.parentNode : host.firstElementChild;
      for (const ch of [...host.children]) { ch.inert = false; ch.removeAttribute('aria-hidden'); }
      if (container && container !== host) {
        for (const ch of [...container.children]) {
          const lock = Boolean(modalEl && ch !== modalEl);
          ch.inert = lock;
          if (lock) ch.setAttribute('aria-hidden', 'true'); else ch.removeAttribute('aria-hidden');
        }
      }
      if (sc.view === 'compose') sync();
      // 모달이 새로 서거나 완료 화면(:done)으로 전환되면 모달 제목으로 초점을 옮긴다(GA2)
      const mk = sc.modal ? `${sc.modal.kind}:${sc.modal.modalId ?? ''}:${sc.modal.target}` : '';
      if (mk && mk !== modalWas) { try { host.querySelector('#cm-modal-h')?.focus(); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
      modalWas = mk;
    },
    focusHead: K.focusHead,
    modalOpen: () => !!cur?.modal,
    dispose() { host.removeEventListener('input', onInput); host.removeEventListener('change', onInput); host.removeEventListener('keydown', onKey); cur = null; },
  };
}
