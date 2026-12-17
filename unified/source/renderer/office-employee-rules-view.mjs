/* 솔리오 유료 3(12-04) 「직원 특징과 규칙」 화면 그리기. 솔리오 검정 방 정본(office-feature-kit의 .oss 결)에 zed · cursor의 편집기 결을 옮긴다.
   짜임: 위 줄(← 사무실, 직원 특징과 규칙, 부서 이름과 폴더 이름), 큰 문장, 왼쪽 340px 적용 순서 01 → 02 → 03, 오른쪽 편집(역할과 금지 사항 · 지침 파일 두 탭).
   쓰는 동안의 글자 수, 수정됨 표시, 저장 단추 막힘, 비밀값 경고는 그리기를 다시 하지 않고 이 화면이 바로 고친다(입력 중 글자 자리를 지킨다).
   꽉 찬 흰 알약은 탭마다 하나(부서 규칙 저장 또는 지침 파일 저장)다. 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { looksSecret, charCount, roleOver, mdOver, mdBytes, mdWord, banOver, sizeWord, normText, rulesCodeSay } from './office-employee-rules-model.mjs';
import { composePreview, charLength, COMMUNITY_BODY_MAX } from './solio-community-room.mjs';
import { shareTooLongSay } from './office-employee-rules-room.mjs';

export function createEmployeeRulesView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, num, jelly, say, top, link, liveSpot } = K;
  let cur = null;

  function header(sc) {
    const where = [sc.deptName, sc.folderName ? sc.folderName + ' 폴더' : ''].filter(Boolean).join(', ');
    return top('er-close', '직원 특징과 규칙', where);
  }
  function layers(sc) {
    const nav = el('ol', 'er-layers'); nav.setAttribute('aria-label', '지금 적용 중인 규칙 순서');
    for (const l of sc.layers) {
      const li = el('li', 'er-layer');
      const h = el('div', 'er-lh'); h.append(num(l.no, 'er-no'), el('b', '', l.title));
      li.append(h);
      if (l.lines) { const ul = el('ul', 'er-lines'); for (const t of l.lines) ul.append(el('li', '', t)); li.append(ul); }
      if (l.files) {
        const ul = el('ul', 'er-files');
        for (const f of l.files) { const r = el('li'); r.append(el('span', 'er-fname', f.name), el('span', 'er-fstate' + (f.tone ? ' ' + f.tone : ''), f.word)); ul.append(r); }
        li.append(ul);
      }
      if (l.note) li.append(el('p', 'oss-note er-lnote', l.note));
      if (l.link) { const go = link(l.link, 'er-settings-go'); go.dataset.orbAct = 'room-go'; go.dataset.orbArg = 'settings'; li.append(go); }
      nav.append(li);
    }
    return nav;
  }
  function errorLine(sc) {
    if (!sc.error) return null;
    const p = el('div', 'er-err'); p.setAttribute('role', 'alert');
    p.append(el('span', '', sc.error.text));
    if (sc.error.conflict) p.append(btn('최신 내용 다시 불러오기', sc.error.file ? 'er-reload-md' : 'er-reload-rules', sc.error.file || '', 'oss-ghost', !!sc.busy));
    return p;
  }
  function roleTab(sc) {
    const box = el('div', 'er-pane');
    const lab = el('label', 'er-label', '부서 역할'); lab.htmlFor = 'er-role-in';
    const t = el('textarea', 'oss-ta er-role'); t.id = 'er-role-in'; t.dataset.fxF = 'er-role'; t.value = sc.role.value; t.rows = 5;
    t.placeholder = '예: 고객 문의에 답하고 주문 상태를 확인합니다. 환불 결정은 하지 않습니다.';
    const count = el('p', 'er-count'); count.dataset.erCount = ''; count.append(num(`${charCount(sc.role.value)} / ${sc.role.max}자`));
    const over = el('p', 'er-warn', rulesCodeSay('ROLE_TOO_LONG')); over.dataset.erOver = ''; over.hidden = !sc.role.over; over.setAttribute('role', 'status');
    box.append(lab, t, count, over);
    box.append(el('h4', 'er-label er-bh', `금지 사항 ${sc.bans.length}건`));
    const ul = el('ul', 'er-bans');
    sc.bans.forEach((b, i) => {
      const li = el('li'), inp = el('input', 'fx-in er-ban'); inp.type = 'text'; inp.value = b; inp.dataset.fxF = 'er-ban-' + i; inp.setAttribute('aria-label', `금지 사항 ${i + 1}`);
      li.append(num(String(i + 1).padStart(2, '0'), 'er-bno'), inp, btn('빼기', 'er-ban-remove', String(i), 'er-remove', !!sc.busy));
      ul.append(li);
    });
    if (!sc.bans.length) ul.append(el('li', 'fx-empty', '아직 금지 사항이 없습니다.'));
    box.append(ul);
    const add = el('div', 'er-add'), ni = el('input', 'fx-in'); ni.type = 'text'; ni.dataset.fxF = 'er-ban-new'; ni.value = sc.newBan || ''; ni.placeholder = '예: 고객에게 할인 약속을 하지 않는다'; ni.setAttribute('aria-label', '새 금지 규칙');
    add.append(ni, btn('금지 규칙 추가', 'er-ban-add', '', 'oss-ghost', !!sc.busy || !sc.canAddBan));
    box.append(add, el('p', 'oss-note', `금지 사항은 ${sc.banMax}개까지, 한 줄에 200자까지입니다. 비밀번호나 로그인 키는 적지 마세요.`));
    const long = el('p', 'er-warn', rulesCodeSay('BAN_TOO_LONG')); long.dataset.erBanOver = ''; long.hidden = !(sc.bans.some(banOver) || banOver(sc.newBan)); long.setAttribute('role', 'status');
    box.append(long);
    const warn = el('p', 'er-warn'); warn.dataset.erWarn = ''; warn.hidden = !(looksSecret(sc.role.value) || sc.bans.some(looksSecret)); warn.textContent = '비밀번호나 로그인 키로 보이는 글이 있습니다. 저장하기 전에 지워 주세요.';
    const row = el('div', 'oss-row er-save');
    const save = btn('부서 규칙 저장', 'er-save-rules', '', 'oss-pill', !!sc.busy || !sc.dirtyRules || sc.role.over || sc.bans.some(banOver)); save.dataset.erSave = 'rules';
    row.append(save);
    shareBtn(sc, row);
    box.append(...[warn, errorLine(sc), row, liveSpot()].filter(Boolean));
    return box;
  }
  /* 저장 단추 옆의 조용한 보조 단추. 누르면 바로 올리지 않고 가림 처리 미리 보기가 선다 */
  function shareBtn(sc, row) {
    if (!sc.canShare) return;
    const b = btn('커뮤니티에 공유', 'er-share', '', 'oss-link er-share', !!sc.busy); b.dataset.erShare = '';
    row.append(b);
  }
  /* 「가림 처리 미리 보기」: 비밀값이면 붉은 경고와 함께 올리기를 잠그고, 가린 항목과 ●●●로 바뀐 최종 글을 보인다 */
  const shareLen = pv => charLength(String(pv.masked.body || '').trim());
  function fillSharePreview(box, pv) {
    const kids = [];
    // 안내문과 펜스까지 붙인 최종 글이 본문 한도를 넘으면 붉은 경고를 먼저 보인다(올리기는 잠긴다)
    const len = shareLen(pv);
    if (len > COMMUNITY_BODY_MAX) { const w = el('div', 'er-share-block'); w.setAttribute('role', 'alert'); w.dataset.erShareTooLong = ''; w.append(el('b', '', '글이 너무 길어 올릴 수 없습니다.'), el('span', '', shareTooLongSay(len))); kids.push(w); }
    if (pv.blocked) {
      const w = el('div', 'er-share-block'); w.setAttribute('role', 'alert'); w.dataset.erShareBlocked = '';
      const where = [...new Set(pv.secretWhere.map(x => `${x.field} ${x.line}번째 줄`))].join(', ');
      w.append(el('b', '', '비밀값으로 보이는 글자가 있어 올릴 수 없습니다.'), el('span', '', `${pv.secretLabels.join(', ')}${where ? ' (' + where + ')' : ''}을 부서 규칙이나 지침 파일에서 지운 뒤 다시 공유해 주세요.`));
      kids.push(w);
    }
    if (pv.maskTotal) { const m = el('p', 'er-share-mask', `${pv.maskLabels.join(', ')} ${pv.maskTotal}곳을 ●●●로 가렸습니다. 아래처럼 가린 채로 올라갑니다.`); m.dataset.erShareMasked = ''; kids.push(m); }
    else if (!pv.blocked) kids.push(el('p', 'oss-note', '개인정보로 보이는 글자가 없어 아래 그대로 올라갑니다.'));
    if (pv.nameContact) kids.push(el('p', 'oss-note', '다른 분의 이름과 연락처가 함께 보여, 올린 뒤 운영자가 한 번 더 살펴봅니다.'));
    const fin = el('div', 'er-share-final');
    fin.append(el('p', 'er-share-cap', '올라갈 글'), el('p', 'er-share-t', pv.masked.title || '제목 없음'));
    const pre = el('pre', 'er-share-b'); pre.textContent = pv.masked.body; pre.dataset.erShareBody = ''; fin.append(pre);
    kids.push(fin);
    box.replaceChildren(...kids);
  }
  function sharePanel(sc) {
    const sh = sc.share;
    const wrap = el('div', 'er-share-wrap'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'er-share-h'); wrap.dataset.erSharePanel = '';
    const card = el('div', 'er-share-card');
    if (sh.done) {
      const h = el('h3', 'er-share-h', sh.done.pending ? '보냈습니다. 운영 확인 뒤에 공개됩니다.' : '커뮤니티에 올렸습니다.'); h.id = 'er-share-h'; h.tabIndex = -1;
      if (sh.done.pending) { const n = el('p', 'oss-note', '새 계정의 링크가 들어간 글은 운영 확인 뒤에 공개됩니다. 공개되면 규칙과 지시문 공유 게시판에서 누구나 읽을 수 있습니다.'); n.dataset.erSharePending = ''; card.append(h, n); }
      else card.append(h, el('p', 'oss-note', sh.done.masked ? '개인정보로 보이는 부분은 가린 채로 올라갔습니다. 규칙과 지시문 공유 게시판에서 누구나 읽을 수 있습니다.' : '규칙과 지시문 공유 게시판에서 누구나 읽을 수 있습니다.'));
      const row = el('div', 'oss-row');
      if (sh.done.postId) { const v = btn('커뮤니티에서 보기', 'er-share-view', sh.done.postId, 'oss-pill'); v.dataset.erShareView = ''; row.append(v); }
      row.append(btn('닫기', 'er-share-close', '', 'oss-ghost'));
      card.append(row); wrap.append(card);
      return wrap;
    }
    const h = el('h3', 'er-share-h', '올리기 전에 가림 처리를 확인해 주세요'); h.id = 'er-share-h'; h.tabIndex = -1;
    card.append(h, el('p', 'oss-note', `${sh.dept || '이 부서'}의 ${sh.sourceName}을 규칙과 지시문 공유 게시판에 올립니다. 아래 「올리기」를 눌러야 올라갑니다.`));
    const lab = el('label', 'er-label', '제목'); lab.htmlFor = 'er-share-title-in';
    const t = el('input', 'fx-in er-share-title'); t.type = 'text'; t.id = 'er-share-title-in'; t.dataset.fxF = 'er-share-title'; t.value = sh.title; t.maxLength = 120;
    const pv = el('section', 'er-share-preview'); pv.dataset.erSharePreview = ''; pv.setAttribute('aria-label', '가림 처리 미리 보기');
    fillSharePreview(pv, sh.preview);
    card.append(lab, t, pv);
    /* 실패 글 자리. 칸이 가운데 맞춤이라 글 상자가 그때 새로 서거나 다시 올리는 동안 지워지면 칸 높이가 바뀌어 「올리기」가 오르내렸다.
       글이 없어도 한 줄 높이를 지킨다(CSS의 .er-err-slot, 12-17) */
    const fault = el('div', 'er-err-slot'); fault.dataset.erShareFault = '';
    if (sh.error) { const e = el('div', 'er-err'); e.setAttribute('role', 'alert'); e.append(el('span', '', sh.error)); fault.append(e); }
    card.append(fault);
    const row = el('div', 'oss-row');
    const go = btn(sh.busy ? '올리는 중' : '올리기', 'er-share-send', '', 'oss-pill', sh.busy || sh.preview.blocked || !!sh.tooLong || !sh.title.trim()); go.dataset.erShareSend = '';
    row.append(go, btn('닫기', 'er-share-close', '', 'oss-ghost', sh.busy));
    card.append(row); wrap.append(card);
    return wrap;
  }
  const tabName = (name, edited) => name + (edited ? ' 수정됨' : '');
  function mdTab(sc) {
    const box = el('div', 'er-pane');
    const files = jelly('지침 파일', sc.files.map(f => [tabName(f.name, f.edited), f.name]), sc.md.name, 'er-file');
    files.className = 'oss-track er-switch';
    box.append(files);
    const meta = el('p', 'er-mdmeta');
    meta.append(el('span', 'er-dirty' + (sc.md.dirty ? ' on' : ''), mdWord(sc.md)));
    const size = num(sc.md.size, 'er-size'); size.hidden = !sc.md.size; meta.append(size);
    box.append(meta);
    if (sc.md.note) box.append(el('p', 'oss-note', sc.md.note));
    const lab = el('label', 'sr', sc.md.name + ' 내용'); lab.htmlFor = 'er-md-in';
    const t = el('textarea', 'er-md'); t.id = 'er-md-in'; t.dataset.fxF = 'er-md'; t.value = sc.md.text; t.spellcheck = false; t.rows = 18;
    if (sc.md.blocked) { t.readOnly = true; t.setAttribute('aria-readonly', 'true'); }
    const over = el('p', 'er-warn', rulesCodeSay('TOO_LARGE')); over.dataset.erOver = ''; over.hidden = sc.md.blocked || !sc.md.over; over.setAttribute('role', 'status');
    box.append(lab, t, over);
    const warn = el('p', 'er-warn'); warn.dataset.erWarn = ''; warn.hidden = !looksSecret(sc.md.text); warn.textContent = '비밀번호나 로그인 키로 보이는 글이 있습니다. 저장하기 전에 지워 주세요.';
    const row = el('div', 'oss-row er-save');
    const save = btn('지침 파일 저장', 'er-save-md', '', 'oss-pill', !!sc.busy || !sc.md.dirty || sc.md.blocked || sc.md.over); save.dataset.erSave = 'md';
    row.append(save);
    shareBtn(sc, row);
    box.append(...[warn, errorLine(sc), row, liveSpot()].filter(Boolean));
    return box;
  }
  function build(sc) {
    cur = sc;
    const parts = [header(sc), say(sc.say)];
    if (sc.stage !== 'ready') return [...parts, liveSpot()];
    const grid = el('div', 'er-grid');
    const side = el('aside', 'er-side'); side.setAttribute('aria-label', '적용 순서');
    side.append(el('p', 'er-cap', '지금 적용 중인 규칙 순서'), layers(sc));
    const main = el('section', 'er-main'); main.setAttribute('aria-label', '직접 수정');
    // 큰 갈래는 밑줄 탭, 그 안의 파일 고르기(er-switch)만 작은 알약이다
    const tabs = jelly('수정할 것', [['역할과 금지 사항', 'role'], ['폴더 지침 파일', 'md']], sc.tab, 'er-tab');
    tabs.className = 'oss-track er-tabs';
    main.append(tabs);
    main.append(sc.tab === 'md' ? mdTab(sc) : roleTab(sc));
    grid.append(side, main);
    return [...parts, grid, sc.share ? sharePanel(sc) : null];
  }
  /* 쓰는 동안: 글자 수 · 수정됨 · 저장 단추 · 비밀값 경고를 바로 고친다 */
  function sync() {
    if (!cur || cur.stage !== 'ready') return;
    if (cur.share && !cur.share.done) {
      const ti = host.querySelector('[data-fx-f="er-share-title"]'), title = ti ? ti.value.trim() : cur.share.title.trim();
      const pv = composePreview({ title, body: cur.share.body, meta: cur.share.meta });
      const box = host.querySelector('[data-er-share-preview]'); if (box) fillSharePreview(box, pv);
      const go = host.querySelector('[data-er-share-send]'); if (go) { const off = cur.share.busy || pv.blocked || shareLen(pv) > COMMUNITY_BODY_MAX || !title; go.disabled = off; if (off) go.setAttribute('aria-disabled', 'true'); else go.removeAttribute('aria-disabled'); }
    }
    const busy = !!cur.busy;
    if (cur.tab === 'md') {
      const t = host.querySelector('[data-fx-f="er-md"]'); if (!t) return;
      const value = normText(t.value), dirty = value !== cur.md.orig, over = mdOver(value, cur.md.eol);
      const d = host.querySelector('.er-dirty'); if (d) { d.textContent = mdWord(cur.md, dirty); d.classList.toggle('on', dirty); }
      const tab = [...host.querySelectorAll('[data-fx-act="er-file"]')].find(b => b.dataset.fxArg === cur.md.name); if (tab) tab.textContent = tabName(cur.md.name, dirty);
      const z = host.querySelector('.er-size'); if (z) { z.textContent = dirty ? sizeWord(mdBytes(value, cur.md.eol)) : cur.md.cleanSize; z.hidden = !z.textContent; }
      const o = host.querySelector('[data-er-over]'); if (o) o.hidden = cur.md.blocked || !over;
      const w = host.querySelector('[data-er-warn]'); if (w) w.hidden = !looksSecret(t.value);
      const s = host.querySelector('[data-er-save="md"]'); if (s) { const off = busy || !dirty || cur.md.blocked || over; s.disabled = off; if (off) s.setAttribute('aria-disabled', 'true'); else s.removeAttribute('aria-disabled'); }
      return;
    }
    const role = host.querySelector('[data-fx-f="er-role"]'), bans = [...host.querySelectorAll('input.er-ban')].map(i => i.value.trim()).filter(Boolean);
    const c = host.querySelector('[data-er-count] .fx-num'); if (c && role) c.textContent = `${charCount(role.value)} / ${cur.role.max}자`;
    const long = roleOver(role ? role.value : cur.role.value);
    const o = host.querySelector('[data-er-over]'); if (o) o.hidden = !long;
    const banLong = bans.some(banOver), bo = host.querySelector('[data-er-ban-over]'); if (bo) bo.hidden = !(banLong || banOver(host.querySelector('[data-fx-f="er-ban-new"]')?.value));
    const dirty = normText(role ? role.value : cur.role.value) !== cur.role.base || bans.length !== cur.baseBans.length || bans.some((b, i) => b !== cur.baseBans[i]);
    const w = host.querySelector('[data-er-warn]'); if (w) w.hidden = !(looksSecret(role?.value || '') || bans.some(looksSecret));
    const s = host.querySelector('[data-er-save="rules"]'); if (s) { const off = busy || !dirty || long || banLong; s.disabled = off; if (off) s.setAttribute('aria-disabled', 'true'); else s.removeAttribute('aria-disabled'); }
  }
  /* 쓰는 대로 방에 알린다. 방은 글만 받아 두므로(er-input) 다시 그리지 않고, 바깥 변경이 와도 손댄 칸의 글과 기준을 지킨다 */
  const onInput = e => {
    if (!host.contains(e.target) || !cur || cur.stage !== 'ready') return;
    sync();
    const fields = {};
    host.querySelectorAll('[data-fx-f]').forEach(n => { fields[n.dataset.fxF] = n.value; });
    send({ act: 'er-input', arg: cur.md.name, fields });
  };
  /* 다시 그려도 쓰던 칸의 커서 자리와 스크롤을 지킨다 */
  function renderKeeping(sc) {
    const a = doc.activeElement, key = a && host.contains(a) ? a.dataset?.fxF : null;
    const at = key ? { s: a.selectionStart, e: a.selectionEnd, top: a.scrollTop, value: a.value } : null;
    K.render(sc, build, 'fx er');
    const b = key ? host.querySelector(`[data-fx-f="${key}"]`) : null;
    if (b && b !== a && b.value === at.value) { try { b.setSelectionRange(at.s, at.e); b.scrollTop = at.top; } catch { /* 커서 자리를 못 지켜도 글은 그대로다 */ } }
  }
  host.addEventListener('input', onInput);
  let shareWas = '';
  return {
    // 다시 그린 뒤에도 칸에 남은 쓰던 글로 저장 단추와 경고를 맞춘다. 미리 보기가 새로 서거나 올린 뒤에는 그 제목으로 초점을 옮긴다
    render: sc => {
      if (!sc) cur = null;
      renderKeeping(sc);
      if (sc) sync();
      const k = sc?.share ? sc.share.seq + (sc.share.done ? ':done' : '') : '';
      if (k && k !== shareWas) { try { host.querySelector('#er-share-h')?.focus(); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
      shareWas = k;
    },
    focusHead: K.focusHead,
    dispose() { host.removeEventListener('input', onInput); cur = null; },
  };
}
