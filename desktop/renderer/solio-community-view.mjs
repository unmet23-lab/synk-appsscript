/* 솔리오 「커뮤니티」 방 그리기(상태는 solio-community-room.mjs, 겉은 solio-community.css).
   솔리오 검정 방 정본(#0B0B0D 바탕, office-feature-kit의 .oss 결) 위에 차분한 다크 목록: 1px 헤어라인 줄, 젤리 알약 전환, 꽉 찬 흰 알약은 한 화면에 하나.
   글쓰기 중의 비밀값 경고와 ●●● 가림 미리 보기는 다시 그리지 않고 이 화면이 바로 고친다(입력 중 글자 자리를 지킨다). 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { composePreview, commentPreview } from './solio-community-room.mjs';

export function createSolioCommunityView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, num, jelly, say, mini, liveSpot } = K;
  let cur = null;

  function header(sc) {
    const t = el('div', 'oss-top cm-top');
    t.append(btn('돌아가기', 'cm-close', '', 'oss-back'));
    const w = el('span', 'oss-who'); w.append(mini(), el('b', '', '솔리오 커뮤니티'));
    const web = btn('웹에서 열기', 'cm-web', sc.view === 'post' && sc.post?.canWeb ? sc.post.id : '', 'oss-link cm-web'); web.append(el('span', 'oss-ch', '›'));
    t.append(w, el('span', 'oss-sp'), web);
    if (sc.view !== 'compose') { const n = btn('새 글 쓰기', 'cm-new', '', 'oss-pill cm-new', !!sc.busy); t.append(n); }
    return t;
  }
  function tabs(sc) {
    const tr = jelly('커뮤니티 보기', [['글 둘러보기', 'feed'], ['내가 쓴 글', 'mine']], sc.tab, 'cm-tab');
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

  function list(sc) {
    const out = [];
    const boards = jelly('게시판', sc.boards, sc.board, 'cm-board'); boards.classList.add('cm-boards'); out.push(boards);
    const tools = el('div', 'cm-tools');
    const q = el('input', 'fx-in cm-q'); q.type = 'search'; q.dataset.fxF = 'cm-q'; q.value = sc.q || ''; q.placeholder = '글 찾기'; q.setAttribute('aria-label', '커뮤니티 글 찾기'); q.maxLength = 100;
    tools.append(q, btn('찾기', 'cm-search', '', 'oss-ghost'));
    if (sc.q) tools.append(btn(`「${sc.q}」 찾기 지우기`, 'cm-search-clear', '', 'oss-link'));
    const sorts = jelly('정렬', sc.sorts, sc.sort, 'cm-sort'); sorts.classList.add('cm-sorts');
    tools.append(sorts);
    out.push(tools);
    const fd = sc.feed;
    if (fd.error) out.push(errorLine(fd.error));
    const ul = el('ul', 'cm-list'); ul.setAttribute('aria-label', '글 목록'); ul.setAttribute('aria-busy', String(!!fd.loading));
    for (const i of fd.items) {
      const li = el('li');
      const b = btn('', 'cm-open', i.id, 'cm-row');
      b.append(el('span', 'cm-board-name', i.boardName), el('span', 'cm-title', i.title));
      if (i.excerpt) b.append(el('span', 'cm-excerpt', i.excerpt));
      b.append(facts([i.authorName, i.when, num(`공감 ${i.reactionCount}`, i.reacted ? 'on' : ''), num(`댓글 ${i.commentCount}`), i.answered ? tag('답변 채택됨', 'ok') : null]));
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
      art.append(facts([p.authorName, p.when, p.edited ? '고침' : null]));
      if (p.meta.length) { const m = el('p', 'cm-meta'); for (const [k, v] of p.meta) m.append(tag(`${k} ${v}`)); art.append(m); }
      art.append(blocks(p));
      const row = el('div', 'oss-row cm-acts');
      row.append(reactBtn('post:' + p.id, p.reactionCount, p.reacted, busy));
      if (p.mine) row.append(btn('고치기', 'cm-edit', '', 'oss-ghost', busy), btn('지우기', 'cm-delete', 'post:' + p.id, 'oss-ghost cm-danger', busy));
      else row.append(btn('신고', 'cm-report', 'post:' + p.id, 'oss-link cm-report', busy));
      art.append(row);
    }
    out.push(art);
    const sec = el('section', 'cm-comments'); sec.setAttribute('aria-label', '댓글');
    sec.append(el('h4', 'cm-h', `댓글 ${sc.comments.length}개`));
    const ul = el('ul', 'cm-clist');
    for (const c of sc.comments) {
      const li = el('li', 'cm-comment' + (c.accepted ? ' accepted' : ''));
      li.append(facts([el('b', '', c.authorName), c.when, c.accepted ? tag('도움된 답', 'ok') : null]), el('p', 'cm-p', c.body));
      const row = el('div', 'cm-cacts');
      row.append(reactBtn('comment:' + c.id, c.reactionCount, c.reacted, busy));
      if (c.canAccept) row.append(btn(c.accepted ? '도움된 답 거두기' : '도움된 답으로 고르기', 'cm-accept', c.id, 'oss-ghost', busy));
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
  const select = (name, options, value, empty) => {
    const s = el('select', 'fx-in cm-select'); s.dataset.fxF = name;
    const o0 = el('option', '', empty); o0.value = ''; s.append(o0);
    for (const v of options) { const o = el('option', '', v); o.value = v; if (v === value) o.selected = true; s.append(o); }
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
    metas.append(fieldRow('업종', select('cm-industry', c.industries, c.meta.industry, '고르지 않음'), 'cm-industry-in'), fieldRow('관련 기능', select('cm-feature', c.features, c.meta.feature, '고르지 않음'), 'cm-feature-in'));
    if (c.board === 'rules') { const d = el('input', 'fx-in'); d.type = 'text'; d.dataset.fxF = 'cm-department'; d.value = c.meta.department; d.maxLength = 40; d.placeholder = '예: 손님 응대'; metas.append(fieldRow('쓰는 부서', d, 'cm-department-in')); }
    form.append(metas);
    const body = el('textarea', 'oss-ta cm-body-in'); body.dataset.fxF = 'cm-body'; body.value = c.body; body.rows = 12; body.maxLength = 20000;
    body.placeholder = c.board === 'qna' ? '어디에서 막히셨나요?' : c.board === 'rules' ? '규칙이나 지시문 원문을 붙여 넣어 주세요' : '어떤 일을 맡겼고, 전과 후가 어떻게 달라졌나요?';
    form.append(fieldRow('본문', body, 'cm-body-in'));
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
      const f = facts([el('b', '', i.kindName), tag(i.stateLabel, i.state === 'visible' ? 'ok' : i.state === 'deleted' ? '' : 'warn'), i.when, i.reason ? '까닭 ' + i.reason : null]);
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
  /* 「내 부서에 넣기」 창: 부서, 넣을 자리, 넣는 방법, 적용 뒤 모습. 꽉 찬 흰 알약은 주 행동 하나다 */
  function importCard(m, busy) {
    const card = el('div', 'cm-card cm-import-card');
    const h = el('h3', 'cm-modal-h', m.title); h.id = 'cm-modal-h'; h.tabIndex = -1; card.append(h);
    const row = el('div', 'oss-row cm-import-acts');
    if (m.done) {
      card.append(el('p', 'oss-note', `${m.done.deptName}의 ${m.done.targetLabel}에 넣었습니다. 다음 일부터 이 규칙을 따릅니다.`));
      if (m.done.hadMask) card.append(el('p', 'cm-mask', '공유할 때 가려진 ●●● 자리가 있습니다. 부서 규칙에서 우리 가게 정보로 바꿔 써 주세요.'));
      if (m.error) { const e = el('div', 'cm-err'); e.setAttribute('role', 'alert'); e.append(el('span', '', m.error)); card.append(e); }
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
      card.append(el('p', 'oss-note', '아직 규칙을 넣을 부서가 없습니다. 사무실에서 부서를 먼저 만든 뒤 다시 넣어 주세요.'));
      if (m.error) { const e = el('div', 'cm-err'); e.setAttribute('role', 'alert'); e.append(el('span', '', m.error)); card.append(e); }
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
    if (fault) {
      const e = el('div', 'cm-err'); e.setAttribute('role', 'alert'); e.append(el('span', '', fault));
      if (m.conflict || m.snapError) e.append(btn(m.conflict ? '최신 내용 다시 불러오기' : '다시 불러오기', 'cm-import-reload', '', 'oss-ghost', busy));
      card.append(e);
    }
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
    const card = el('div', 'cm-card');
    const h = el('h3', 'cm-modal-h', m.title); h.id = 'cm-modal-h'; h.tabIndex = -1; card.append(h);
    if (m.kind === 'report') {
      const r = jelly('신고 까닭', m.reasons, m.pick, 'cm-report-reason'); r.classList.add('cm-reasons'); card.append(r);
      const t = el('textarea', 'oss-ta'); t.dataset.fxF = 'cm-modal-text'; t.rows = 3; t.maxLength = 500; t.value = m.note || ''; t.placeholder = '덧붙일 말이 있으면 적어 주세요(고르기만 해도 됩니다)'; t.setAttribute('aria-label', '덧붙일 말');
      card.append(t, el('p', 'oss-note', '신고한 분은 운영자에게만 보입니다. 한 글은 한 번만 신고할 수 있습니다.'));
    } else if (m.kind === 'appeal') {
      card.append(el('p', 'oss-note', '운영자가 지운 까닭: ' + m.reasonLabel));
      const t = el('textarea', 'oss-ta'); t.dataset.fxF = 'cm-modal-text'; t.rows = 5; t.maxLength = 1000; t.placeholder = '어떤 점이 잘못 판단되었다고 보시는지 적어 주세요'; t.setAttribute('aria-label', '이의 내용');
      card.append(t, el('p', 'oss-note', '이의 신청은 한 글에 한 번만 보낼 수 있습니다.'));
    } else card.append(el('p', 'oss-note', m.note));
    if (m.error) { const e = el('p', 'cm-err'); e.setAttribute('role', 'alert'); e.textContent = m.error; card.append(e); }
    const row = el('div', 'oss-row');
    const go = m.kind === 'report' ? btn('신고 보내기', 'cm-report-send', '', 'oss-pill', busy) : m.kind === 'appeal' ? btn('이의 신청 보내기', 'cm-appeal-send', '', 'oss-pill', busy) : btn('지우기', 'cm-delete-yes', '', 'oss-pill', busy);
    row.append(go, btn('닫기', 'cm-modal-close', '', 'oss-ghost'));
    card.append(row); wrap.append(card);
    return wrap;
  }
  function headline(sc) {
    if (sc.view === 'compose') return [sc.compose.mode === 'edit' ? '글 고치기' : '새 글 쓰기', '올리기 전에 비밀값은 막고, 메일 주소와 전화번호 같은 개인정보는 가려서 보여 드립니다.'];
    if (sc.view === 'mine') return ['내가 쓴 글', '글과 댓글이 지금 어떤 상태인지 보여 드립니다.'];
    if (sc.view === 'post') return [''];
    return ['다른 가게는 AI 직원을 이렇게 씁니다.', '잘 먹힌 규칙과 지시문, 막힌 곳과 해결을 서로 나눕니다.'];
  }
  function build(sc) {
    cur = sc;
    const parts = [header(sc)];
    const hl = headline(sc);
    if (hl[0]) parts.push(say(hl)); else { const h = say(['']); h.classList.add('sr'); h.textContent = '글 보기'; parts.push(h); }
    if (sc.view !== 'compose') parts.push(tabs(sc));
    if (sc.view === 'compose') parts.push(...composeView(sc));
    else if (sc.view === 'post') parts.push(...postView(sc));
    else if (sc.view === 'mine') parts.push(...mineView(sc));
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
