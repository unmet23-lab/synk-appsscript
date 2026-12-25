/* 「자동 답장 비서」(무료 1 · 2, 12-04) 작업 화면 그리기. 겉은 솔리오 검정 방 정본(orb-face.css .oss)과 office-feature-kit의 결이다.
   짜임(plain.com의 유입 목록과 초안, front.com의 채널 나누기를 참고): 위 줄, 큰 결론 문장, 채널 밑줄 탭, 요약 줄, 새 글 붙여 넣기, 왼쪽 목록(J K로 옮김)과 오른쪽 초안.
   꽉 찬 흰 알약은 한 화면에 하나다(붙여 넣기가 열려 있으면 초안 쓰기, 닫혀 있으면 답장 복사, 설정에서는 저장). 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { REPLY_LIMIT, REPLY_PLATFORMS, REPLY_SECRET, REPLY_UNCERTAIN, REPLY_WARN, looksSecret } from './office-auto-reply-model.mjs';
import { mailBriefParts } from './office-mail-brief-view.mjs';

export function createAutoReplyView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc, {
    keys: (k, sc) => (sc.stage !== 'ready' || sc.briefOnly || sc.brief?.only === true || sc.settingsOpen || (sc.tab === 'mail' && sc.brief && sc.briefOpen) || !sc.items?.length ? null : k === 'j' ? ['ar-next'] : k === 'k' ? ['ar-prev'] : null),
  });
  const { el, btn, num, jelly, say, top, link, liveSpot } = K;

  /* 답장 칸에 비밀값 모양이 보이면 쓰는 동안 바로 알리고 저장 · 복사를 막는다 */
  function guard() {
    const t = host.querySelector('.ar-reply');
    if (!t) return;
    const bad = looksSecret(t.value), p = host.querySelector('.ar-secret'), c = host.querySelector('.ar-count');
    if (p) p.hidden = !bad;
    host.querySelectorAll('[data-ar-guard]').forEach(b => { const off = bad || b.dataset.arGuard === 'off'; b.disabled = off; b.setAttribute('aria-disabled', String(off)); });
    if (c) c.textContent = `${[...t.value].length} / ${REPLY_LIMIT.reply}`;
  }
  host.addEventListener('input', e => { if (e.target?.classList?.contains('ar-reply')) guard(); });

  function header(sc) {
    const only = Boolean(sc.briefOnly || sc.brief?.only === true);
    return top('ar-close', only ? '메일 비서' : '자동 답장 비서', '', sc.stage !== 'ready' || only ? [] : [
      link(sc.settingsOpen ? '초안으로 돌아가기' : '말투와 주기 설정', 'ar-settings', '', !!sc.busy),
      btn(sc.busy === 'check-now' ? '확인하는 중' : '지금 확인하기', 'ar-check', '', 'oss-ghost', !!sc.busy),
    ]);
  }
  function tabs(sc) {
    const t = jelly('채널', sc.tabs.map(x => [x.label, x.id, x.count]), sc.tab, 'ar-tab');
    t.className = 'oss-track ar-tabs';
    return t;
  }
  function summary(sc) {
    const s = sc.summary, box = el('div', 'ar-sum'), dl = el('dl', 'ar-sumrow');
    for (const [k, v] of [['자동 확인', s.check], ['말투', s.tone], ...(s.last ? [['마지막 확인', s.last]] : [])]) { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); dl.append(d); }
    box.append(dl);
    if (s.note) box.append(el('p', 'oss-note ar-sumnote', s.note));
    const send = sendRow(sc);
    if (send) box.append(send);
    return box;
  }
  /* 메일 탭의 공식 발송 연결 줄. 연결은 링크 단추로만 둔다(꽉 찬 흰 단추는 한 화면에 하나).
     연결마다 상태 배지(연결됨 · 다시 연결 필요)와 단추(다시 연결 · 연결 해제)를 보이고, 연결하지 않은 메일은 연결 링크를 둔다 */
  function sendRow(sc) {
    const m = sc.mailSend;
    if (!m) return null;
    const row = el('div', 'ar-sendrow'), usable = m.connections.filter(c => !c.reconnect);
    row.setAttribute('aria-label', '공식 메일 발송');
    for (const c of m.connections) {
      const line = el('span', 'ar-sendacct');
      if (c.reconnect) {
        const b = el('span', 'ar-badge block ar-sendbadge', '다시 연결 필요');
        const again = btn(sc.busy === 'channel-connect' ? '연결하는 중' : '다시 연결', 'ar-send-connect', c.provider, 'oss-link ar-sendagain', !!sc.busy);
        again.setAttribute('aria-label', `${c.name} 공식 발송 다시 연결`);
        line.append(el('span', 'ar-sendoff', `${c.name} 발송 연결을 다시 해야 합니다 (${c.address})`), b, again);
      } else line.append(el('span', 'ar-sendon', `공식 발송 연결됨 (${c.name}, ${c.address})`));
      const x = btn('연결 해제', 'ar-send-disconnect', c.provider, 'oss-link', !!sc.busy);
      x.setAttribute('aria-label', `${c.name} 공식 발송 연결 해제`);
      line.append(x);
      row.append(line);
    }
    const rest = [['gmail', 'Gmail'], ['outlook', 'Outlook']].filter(([p]) => !m.connections.some(c => c.provider === p));
    if (rest.length) {
      row.append(el('span', 'ar-sendlab', usable.length ? '다른 메일로도 보내려면' : '공식 메일로 바로 보내려면'));
      for (const [p, name] of rest) row.append(btn(sc.busy === 'channel-connect' ? '연결하는 중' : `${name} 발송 연결`, 'ar-send-connect', p, 'oss-link', !!sc.busy));
    }
    return row;
  }
  /* 보냈는지 모르는 답장. 손님이 보낸편지함을 본 뒤 둘 가운데 하나를 고른다 */
  function uncertainBox(sc, d, pill) {
    const s = d.send, box = el('section', 'ar-sentbox ar-unsure'), dl = el('dl', 'ar-sumrow');
    box.setAttribute('aria-label', '발송 결과 확인');
    const q = el('p', 'ar-warn ar-unsureline', REPLY_UNCERTAIN); q.setAttribute('role', 'alert');
    box.append(q);
    for (const [k, v] of [['보내려던 시각', s.when], ['보내는 계정', s.provider && s.from ? `${s.provider} (${s.from})` : s.provider], ['받는 사람', s.to]]) if (v) { const r = el('div'); r.append(el('dt', '', k), el('dd', '', v)); dl.append(r); }
    box.append(dl);
    const row = el('div', 'oss-row ar-sendacts');
    row.append(btn('보낸편지함에서 확인함 (발송 완료 처리)', 'ar-uncertain-sent', d.id, pill ? 'oss-pill' : 'oss-ghost', !!sc.busy),
      btn('보내지 않았음을 확인함 (다시 확인함 상태로)', 'ar-uncertain-reopen', d.id, 'oss-ghost', !!sc.busy));
    box.append(row);
    return box;
  }
  /* 지금 공식 메일로 보내는 중인 답장. 끝날 때까지 메일 앱 열기 · 고치기 · 정리 단추를 두지 않는다 */
  function sendingBox(d) {
    const s = d.send, box = el('section', 'ar-sentbox ar-sendingbox'), dl = el('dl', 'ar-sumrow');
    box.setAttribute('aria-label', '공식 메일 보내는 중');
    const q = el('p', 'ar-sentline fx-breath', '공식 메일로 보내는 중입니다. 끝나면 결과를 알려 드립니다.'); q.setAttribute('role', 'status');
    box.append(q);
    for (const [k, v] of [['보내는 계정', s.provider && s.from ? `${s.provider} (${s.from})` : s.provider], ['받는 사람', s.to]]) if (v) { const r = el('div'); r.append(el('dt', '', k), el('dd', '', v)); dl.append(r); }
    if (dl.childNodes.length) box.append(dl);
    return box;
  }
  /* 확인함 초안을 공식 메일로 보내는 칸. 보내는 동안과 확인 단계에서는 칸을 잠근다 */
  function sendForm(sc, d, pill) {
    const s = d.send, sec = el('section', 'ar-sendform'), locked = s.state === 'confirm' || sc.busy === 'draft-send';
    sec.setAttribute('aria-label', '공식 메일로 보내기');
    sec.append(el('h4', 'ar-h', s.via ? `공식 메일로 보내기 (${s.via})` : '공식 메일로 보내기'));
    const grid = el('div', 'ar-form');
    const input = (label, cls, name, value, max) => {
      const w = el('div', 'oss-field'), id = 'ar-f-' + cls, lab = el('label', '', label); lab.htmlFor = id;
      const n = el('input', 'fx-in ' + cls); n.id = id; n.type = cls === 'ar-send-to' ? 'email' : 'text'; n.dataset.fxF = name; n.value = value; n.maxLength = max;
      if (locked) { n.readOnly = true; n.setAttribute('aria-readonly', 'true'); }
      w.append(lab, n); return w;
    };
    // 보내는 계정: 둘 다 연결돼 있으면 확인 전에 고르고, 확인 창을 연 뒤에는 그 계정으로 고정해 보인다
    if (s.state === 'form' && s.accounts?.length > 1) {
      const w = el('div', 'oss-field'), id = 'ar-f-ar-send-via', lab = el('label', '', '보내는 계정'); lab.htmlFor = id;
      const n = el('select', 'fx-in ar-send-via'); n.id = id; n.dataset.fxF = 'ar-send-via:' + d.id;
      for (const a of s.accounts) { const o = el('option', '', a.label); o.value = a.provider; if (a.provider === s.provider) o.selected = true; n.append(o); }
      if (sc.busy) n.disabled = true;
      w.append(lab, n); grid.append(w);
    } else if (s.from) grid.append(el('p', 'oss-note ar-sendfrom', `보내는 계정: ${s.via} (${s.from})`));
    grid.append(input('받는 사람 메일 주소', 'ar-send-to', 'ar-send-to:' + d.id, s.to, 254), input('메일 제목', 'ar-send-subject', 'ar-send-subject:' + d.id, s.subject, REPLY_LIMIT.subject * 2));
    sec.append(grid);
    if (s.block) { const w = el('p', 'ar-warn ar-sendblock', s.block); w.setAttribute('role', 'note'); sec.append(w); }
    const row = el('div', 'oss-row ar-sendacts');
    if (s.state === 'confirm') {
      const q = el('p', 'ar-confirm', `${s.via} (${s.from}) 계정에서 ${s.to} 주소로 보냅니다. 보낸 뒤에는 되돌릴 수 없습니다.`); q.setAttribute('role', 'alert');
      const dl = el('dl', 'ar-sumrow ar-confirmlist');
      for (const [k, v] of [['보내는 계정', `${s.via} (${s.from})`], ['받는 사람', s.to], ['제목', s.subject], ['본문', s.summary]]) if (v) { const r = el('div'); r.append(el('dt', '', k), el('dd', '', v)); dl.append(r); }
      sec.append(q, dl);
      row.append(btn(sc.busy === 'draft-send' ? '보내는 중' : '보내기 확인', 'ar-send-confirm', d.id, pill ? 'oss-pill' : 'oss-ghost', !!sc.busy), btn('취소', 'ar-send-cancel', d.id, 'oss-link', !!sc.busy));
    } else row.append(btn('공식 메일로 보내기', 'ar-send', d.id, pill ? 'oss-pill' : 'oss-ghost', !!sc.busy || !!s.block));
    sec.append(row);
    return sec;
  }
  /* 공식 메일로 보낸 영수증. 읽기만 한다 */
  function sentBox(d) {
    const s = d.send, box = el('section', 'ar-sentbox'), dl = el('dl', 'ar-sumrow');
    box.setAttribute('aria-label', '공식 메일로 보낸 기록');
    box.append(el('p', 'ar-sentline', '공식 메일로 보냄'));
    for (const [k, v] of [['보낸 시각', s.when], ['보낸 곳', s.provider], ['받는 사람', s.to]]) if (v) { const r = el('div'); r.append(el('dt', '', k), el('dd', '', v)); dl.append(r); }
    box.append(dl);
    return box;
  }
  function field(label, name, value, { area = false, max, hint = '', locked = false } = {}) {
    const w = el('div', 'oss-field'), id = 'ar-f-' + name, lab = el('label', '', label); lab.htmlFor = id;
    const n = el(area ? 'textarea' : 'input', area ? 'oss-ta' : 'fx-in');
    n.id = id; n.dataset.fxF = name;
    if (area) n.rows = 4; else n.type = 'text';
    // 한도는 방이 글자 수로 센다. 칸은 이모지도 한도까지 들어가게 넉넉히 둔다
    n.value = value; n.placeholder = hint; n.maxLength = max * 2;
    if (locked) { n.readOnly = true; n.setAttribute('aria-readonly', 'true'); }
    w.append(lab, n);
    return w;
  }
  function select(label, name, options, value, locked = false) {
    const w = el('div', 'oss-field'), id = 'ar-f-' + name, lab = el('label', '', label); lab.htmlFor = id;
    const n = el('select', 'fx-in'); n.id = id; n.dataset.fxF = name;
    for (const [v, text] of options) { const o = el('option', '', text); o.value = v; if (v === value) o.selected = true; n.append(o); }
    if (locked) n.disabled = true;
    w.append(lab, n);
    return w;
  }
  function compose(sc) {
    if (sc.showHidden) return null;
    const c = sc.compose, mail = sc.tab === 'mail', sec = el('section', 'ar-compose');
    if (!c.open) { sec.append(btn(mail ? '+ 받은 메일 붙여 넣기' : '+ 받은 댓글 붙여 넣기', 'ar-compose', 'open', 'oss-ghost')); return sec; }
    sec.setAttribute('aria-label', mail ? '받은 메일 붙여 넣기' : '받은 댓글 붙여 넣기');
    const locked = sc.busy === 'draft-create', grid = el('div', 'ar-form');
    grid.append(field(mail ? '보낸 사람' : '댓글 작성자', 'ar-sender-' + sc.tab, c.sender, { max: REPLY_LIMIT.sender, hint: mail ? '이름이나 메일 주소' : '@이름', locked }));
    grid.append(mail ? field('제목', 'ar-subject-mail', c.subject, { max: REPLY_LIMIT.subject, hint: '비워도 됩니다', locked })
      : select('댓글이 달린 페이지', 'ar-page-sns', [['', c.pages.length ? '고르지 않음' : '등록한 페이지 없음'], ...c.pages.map(p => [p.id, p.label])], c.page, locked));
    const body = field('받은 글', 'ar-incoming-' + sc.tab, c.incoming, { area: true, max: REPLY_LIMIT.incoming, hint: mail ? '받은 메일 내용을 그대로 붙여 넣어 주세요' : '받은 댓글을 그대로 붙여 넣어 주세요', locked });
    body.className = 'oss-field ar-wide';
    grid.append(body);
    const row = el('div', 'oss-row');
    row.append(btn(locked ? '답장 초안을 쓰는 중' : '공손한 답장 초안 쓰기', 'ar-create', '', 'oss-pill', !!sc.busy));
    if (sc.items.length) row.append(btn('접기', 'ar-compose', 'close', 'oss-link', locked));
    sec.append(grid, row);
    return sec;
  }
  const badge = b => el('span', 'ar-badge' + (b.tone ? ' ' + b.tone : ''), b.label);
  function list(sc) {
    const nav = el('nav', 'oss-list ar-list'); nav.setAttribute('aria-label', sc.showHidden ? '숨긴 글 목록' : '답장 초안 목록');
    if (sc.items.length > 1) nav.append(el('p', 'oss-hint ar-keys', 'J는 아래로, K는 위로 목록을 옮깁니다'));
    for (const it of sc.items) {
      const b = btn('', 'ar-pick', it.id, 'oss-item ar-item');
      b.setAttribute('aria-current', String(it.current)); b.dataset.fxCurrent = String(it.current);
      const head = el('span', 'ar-ihead');
      head.append(el('span', 'ar-isender', it.sender), badge(it.badge));
      b.append(head, el('span', 'ar-iline', it.line), el('span', 'ar-iwhere', it.where));
      nav.append(b);
    }
    if (!sc.items.length) nav.append(el('p', 'fx-empty', sc.showHidden ? '숨긴 글이 없습니다.' : '아직 답장 초안이 없습니다.'));
    if (sc.hiddenCount || sc.showHidden) nav.append(btn(sc.showHidden ? '초안 목록으로' : `숨긴 글 ${sc.hiddenCount}건 보기`, 'ar-hidden', '', 'oss-link ar-hiddenbtn'));
    return nav;
  }
  function detail(sc, d) {
    const sec = el('section', 'oss-detail ar-detail'); sec.setAttribute('aria-label', d.sender);
    const src = el('div', 'oss-src ar-src');
    src.append(el('span', '', d.where), num(d.when, 'ar-when'), badge(d.badge));
    sec.append(src, el('h3', 'ar-title', d.sender));
    const box = el('blockquote', 'ar-in'); box.setAttribute('aria-label', '받은 글');
    if (d.subject) box.append(el('b', 'ar-subject', d.subject));
    box.append(el('p', 'ar-intext', d.incoming));
    sec.append(box);
    const acts = el('div', 'oss-acts ar-acts');
    if (d.status === 'writing') {
      acts.append(btn('숨기기', 'ar-hide', d.id, 'oss-link', !!sc.busy));
      sec.append(el('p', 'fx-wait fx-breath', '답장 초안을 쓰고 있습니다. 다른 화면에 다녀와도 이어집니다.'), acts);
      return sec;
    }
    if (d.status === 'failed' || (d.status === 'dismissed' && !d.reply)) {
      sec.append(el('p', 'ar-warn', '이 글의 답장 초안이 없습니다.'));
      if (d.status === 'dismissed') acts.append(btn('다시 꺼내기', 'ar-unhide', d.id, 'oss-pill', !!sc.busy));
      if (d.status === 'failed') acts.append(btn('다시 쓰기', 'ar-retry', d.id, 'oss-ghost', !!sc.busy), btn('숨기기', 'ar-hide', d.id, 'oss-link', !!sc.busy));
      else acts.append(btn('완전히 지우기', 'ar-remove', d.id, 'oss-link', !!sc.busy));
      sec.append(acts, liveSpot());
      return sec;
    }
    if (d.warning) { const w = el('p', 'ar-warn ar-safety', REPLY_WARN); w.setAttribute('role', 'note'); sec.append(w); }
    if (d.note) { const n = el('p', 'ar-warn ar-soft', d.note); n.setAttribute('role', 'note'); sec.append(n); }
    const id = 'ar-reply-text', lab = el('label', 'ar-lab', d.status === 'sent' ? '보낸 답장' : d.editable ? '답장 초안 (바로 고칠 수 있습니다)' : '답장 초안'); lab.htmlFor = id;
    const t = el('textarea', 'oss-ta ar-reply'); t.id = id; t.dataset.fxF = 'ar-reply:' + d.id; t.value = d.text; t.rows = 5; t.maxLength = REPLY_LIMIT.reply * 2; t.spellcheck = false;
    // 저장하는 동안 덧쓴 글은 사라지므로 잠근다
    // 보내는 중이거나 보내기 확인을 받는 동안에는 답장도 잠근다. 확인한 글과 나가는 글이 같아야 한다
    const sending = d.send && ['form', 'confirm'].includes(d.send.state) && (d.send.state === 'confirm' || sc.busy === 'draft-send');
    if (!d.editable || sending || ['draft-edit', 'draft-status', 'draft-mailto', 'copy', 'draft-send'].includes(sc.busy)) { t.readOnly = true; t.setAttribute('aria-readonly', 'true'); }
    const secret = el('p', 'ar-warn ar-secret', REPLY_SECRET); secret.setAttribute('role', 'alert'); secret.hidden = true;
    const labs = el('div', 'ar-labrow'); labs.append(lab, num('', 'ar-count'));
    sec.append(labs, t, secret);
    // 공식 메일로 보낼 수 있는 초안이면 보내기가 이 화면의 흰 단추이고, 복사는 테두리 단추가 된다
    const official = d.send && ['form', 'confirm'].includes(d.send.state), unsure = d.send?.state === 'uncertain', flying = d.send?.state === 'sending' || d.sending === true;
    if (d.send?.state === 'sent') sec.append(sentBox(d));
    else if (flying) sec.append(sendingBox(d));
    else if (unsure) sec.append(uncertainBox(sc, d, !sc.compose.open));
    else if (official) sec.append(sendForm(sc, d, !sc.compose.open));
    const guarded = (text, act, cls) => { const b = btn(text, act, d.id, cls, !!sc.busy); b.dataset.arGuard = sc.busy ? 'off' : 'on'; return b; };
    if (d.status === 'dismissed') acts.append(btn('다시 꺼내기', 'ar-unhide', d.id, 'oss-pill', !!sc.busy), btn('완전히 지우기', 'ar-remove', d.id, 'oss-link', !!sc.busy));
    // 보내는 중인 답장은 끝날 때까지, 보냈는지 모르는 답장은 정리하기 전까지 복사만 된다(메일 앱 열기 단추를 두지 않는다)
    else if (unsure || flying) acts.append(guarded('답장 복사', 'ar-copy', 'oss-ghost'));
    else {
      acts.append(guarded('답장 복사', 'ar-copy', sc.compose.open || official ? 'oss-ghost' : 'oss-pill'));
      if (d.editable) {
        acts.append(guarded('초안 저장', 'ar-save', 'oss-ghost'));
        if (d.mailto && !d.sending && !d.uncertain) acts.append(guarded('메일 앱에서 열기', 'ar-mail', 'oss-ghost'));
        acts.append(guarded('보냄으로 표시', 'ar-sent', 'oss-ghost'));
        if (d.status === 'pending') acts.append(guarded('확인함으로 표시', 'ar-ok', 'oss-link'));
      }
      acts.append(btn('숨기기', 'ar-hide', d.id, 'oss-link', !!sc.busy));
    }
    sec.append(acts, liveSpot());
    return sec;
  }
  function settings(sc) {
    const s = sc.settings, mail = sc.tab === 'mail', out = el('div', 'ar-settings');
    const a = el('section', 'fx-panel');
    a.append(el('h3', 'fx-h', '자동 확인'));
    a.append(jelly('자동 확인 켜고 끄기', [['켜짐', 'on'], ['꺼짐', 'off']], s.on ? 'on' : 'off', 'ar-on'));
    a.append(el('h4', 'ar-h', '확인 주기'), jelly('확인 주기', [['1시간마다', '60'], ['30분마다', '30'], ['3시간마다', '180'], ['직접 입력', 'custom']], s.every, 'ar-every'));
    if (s.every === 'custom') {
      const w = el('label', 'ar-min'), n = el('input', 'fx-in fx-num');
      n.type = 'number'; n.min = String(REPLY_LIMIT.min); n.max = String(REPLY_LIMIT.max); n.step = '1'; n.value = s.minutes; n.dataset.fxF = 'ar-minutes-' + sc.tab;
      n.setAttribute('aria-label', '확인 주기, 15분에서 1440분');
      w.append(n, el('span', '', '분마다'));
      a.append(w);
    }
    if (sc.summary.note) a.append(el('p', 'oss-note ar-gap', sc.summary.note));
    a.append(el('h4', 'ar-h', '말투'), jelly('말투', s.tones.map(t => [t.name, t.id]), s.tone, 'ar-tone'));
    const td = el('p', 'ar-tdesc', s.toneDesc); td.setAttribute('aria-live', 'polite'); a.append(td);
    const b = el('section', 'fx-panel');
    if (mail) b.append(field('끝맺음 서명', 'ar-signature', s.signature, { max: REPLY_LIMIT.signature, hint: '예: 고맙습니다. 김하나 드림' }));
    b.append(el('h3', 'fx-h', '하지 말아야 할 것과 주의할 점'));
    const ul = el('ul', 'ar-rules');
    s.rules.forEach((r, i) => {
      const li = el('li'), x = btn('빼기', 'ar-rule-remove', String(i), 'oss-link'); x.setAttribute('aria-label', r + ' 빼기');
      li.append(num(String(i + 1).padStart(2, '0'), 'ar-no'), el('span', '', r), x); ul.append(li);
    });
    if (!s.rules.length) ul.append(el('li', 'fx-empty', '아직 적은 줄이 없습니다.'));
    const r = el('div', 'ar-addrow'), ri = el('input', 'fx-in');
    ri.type = 'text'; ri.dataset.fxF = 'ar-rule-' + sc.tab; ri.value = s.rule; ri.maxLength = REPLY_LIMIT.rule * 2; ri.placeholder = '예: 할인이나 환불을 약속하지 않기'; ri.setAttribute('aria-label', '지킬 점 한 줄');
    r.append(ri, btn('줄 더하기', 'ar-rule-add', '', 'oss-ghost'));
    b.append(ul, r);
    out.append(a, b);
    if (!mail) {
      const c = el('section', 'fx-panel ar-pagesec');
      c.append(el('h3', 'fx-h', '댓글을 관리할 페이지'));
      const pl = el('ul', 'ar-pages');
      for (const p of s.pages) {
        const li = el('li'), name = el('span', 'ar-pname'); name.append(el('b', '', p.label), el('span', 'ar-phandle', `${p.platform} ${p.handle}`));
        const tg = btn(p.active ? '켜짐' : '꺼짐', 'ar-page-toggle', p.id, 'oss-ghost ar-ptoggle', !!sc.busy); tg.setAttribute('aria-pressed', String(p.active)); tg.setAttribute('aria-label', p.label + (p.active ? ' 끄기' : ' 켜기'));
        const rm = btn('삭제', 'ar-page-remove', p.id, 'oss-link', !!sc.busy); rm.setAttribute('aria-label', p.label + ' 삭제');
        li.append(name, tg, rm); pl.append(li);
      }
      if (!s.pages.length) pl.append(el('li', 'fx-empty', '아직 등록한 페이지가 없습니다.'));
      // 등록 답을 기다리는 동안 고친 글이 지워지지 않게 세 칸을 잠근다
      const form = el('div', 'ar-form'), locked = sc.busy === 'sns-page-add';
      form.append(select('서비스', 'ar-page-platform', REPLY_PLATFORMS, s.page.platform, locked), field('페이지 이름', 'ar-page-label', s.page.label, { max: REPLY_LIMIT.label, hint: '예: 우리 가게 공식', locked }),
        field('계정', 'ar-page-handle', s.page.handle, { max: REPLY_LIMIT.handle, hint: '@이름', locked }));
      const pr = el('div', 'oss-row'); pr.append(btn('페이지 등록', 'ar-page-add', '', 'oss-ghost', !!sc.busy));
      c.append(pl, form, pr);
      out.append(c);
    }
    const row = el('div', 'oss-row ar-setsave');
    row.append(btn(mail ? '메일 설정 저장' : 'SNS 설정 저장', 'ar-set-save', '', 'oss-pill', !!sc.busy), liveSpot());
    out.append(row);
    return out;
  }
  /* ── 메일 비서 일하는 창(2026-12-16) ──
     보고 조각(office-mail-brief-view.mjs)이 지은 마디를 그대로 받아 자리만 옮긴다. 위 줄(돌아가기, 제목과 연결, 조회 칸), 알림 띠,
     왼쪽 목록(분류와 메일 줄), 가운데 자세히, 오른쪽 보고 칸, 아래 상태줄(결과 글과 보고 단추)이다. 단추와 칸의 이름, 보내는 동작은 그대로다.
     글자, 선, 단추 값은 오늘 한 목록(solio-today-list.css)을 따른다. 참고: Linear 받은편지함의 목록과 오른쪽 속성 칸, Front의 줄마다 상태 */
  const briefOpen = sc => sc?.stage === 'ready' && Boolean((Boolean(sc.briefOnly || sc.brief?.only === true) && sc.brief) || (!sc.settingsOpen && sc.tab === 'mail' && sc.brief && sc.briefOpen));
  // 보고 조각이 마디마다 붙인 인라인 겉(테두리, 여백)을 걷어 낸다. 숨김(display:none)만 남긴다. 겉은 office-auto-reply.css가 맡는다
  function plainStyles(root) {
    for (const n of [root, ...root.querySelectorAll('[style]')]) {
      if (!n.getAttribute?.('style')) continue;
      const hide = n.style.display === 'none', gone = n.style.visibility === 'hidden';
      n.removeAttribute('style');
      if (hide) n.style.display = 'none';
      if (gone) n.style.visibility = 'hidden';
    }
  }
  const BRIEF_NOTE = ['ar-brief-alert', 'ar-brief-discbox'];
  const BRIEF_VIEWS = new Set(['', '치프 할 일', '영업 비서', '후속 연락', '완료한 일']);
  function briefFrame(sc, parts) {
    const sec = parts.find(n => n?.classList?.contains('ar-brief'));
    const bar = el('header', 'arc-bar'), back = btn('← 사무실', 'ar-close', '', 'oss-back arc-back');
    if (!sec) { bar.append(back); return [bar, ...parts]; }
    plainStyles(sec);
    const has = (n, c) => n.classList.contains(c);
    const note = el('div', 'arc-note'), lead = el('div', 'arc-lead'), main = [], side = [], tail = [];
    let head = null, acts = null, query = null, live = null, filters = null, listWrap = null, detail = null, jump = null, empty = null, accounts = null, reportHead = null;
    for (const n of [...sec.children]) {
      if (has(n, 'ar-brief-head')) { head = n.querySelector('.ar-brief-titlebox'); acts = n.querySelector('.ar-brief-headacts'); }
      else if (has(n, 'ar-brief-accounts')) accounts = n;
      else if (has(n, 'ar-brief-query')) {
        query = n.querySelector('.ar-brief-qrow'); live = n.querySelector('[data-fx-live]');
        const rest = [...n.children].filter(c => c !== query && c !== live);
        if (rest.length) { const q = el('div', 'arc-sec arc-ask'); q.append(...rest); tail.push(q); }
      } else if (has(n, 'ar-brief-clearbox') || BRIEF_NOTE.some(c => has(n, c))) note.append(n);
      else if (has(n, 'ar-brief-filters')) filters = n;
      else if (has(n, 'ar-brief-grid')) {
        for (const c of [...n.children]) {
          if (has(c, 'ar-brief-listwrap')) listWrap = c;
          else if (has(c, 'ar-brief-detail')) detail = c;
          else if (has(c, 'ar-brief-jumpbar')) jump = c;
          else main.push(c);
        }
      } else if (has(n, 'ar-brief-empty')) empty = n;
      else if (has(n, 'ar-brief-jumpbar')) jump = n;
      else if (has(n, 'ar-brief-reporthead')) reportHead = n;
      // 분류 바로 아래의 안내 한 줄은 목록을 밀어 내리지 않게 보고 칸 끝으로 보낸다
      else if (has(n, 'ar-brief-privacy') && filters) tail.push(n);
      else side.push(n);
    }
    bar.append(back);
    if (head) { head.classList.add('arc-title'); bar.append(head); }
    if (query) { query.classList.add('arc-query'); bar.append(query); }
    const foot = el('footer', 'arc-foot');
    if (!live) live = liveSpot();
    live.classList.add('arc-live');
    // 조회 결과와 처리 알림은 조회 칸 바로 아래 한 줄에 둔다(목록보다 앞, 글이 없으면 접힌다)
    const liveBar = el('div', 'arc-livebar');
    liveBar.append(live);
    const keys = el('p', 'arc-keys');
    keys.setAttribute('aria-hidden', 'true');
    if (listWrap) keys.append(el('kbd', '', '↑ ↓'), ' 고르기 ', el('kbd', '', 'Enter'), ' 답장 칸 ', el('kbd', '', '오른쪽 클릭'), ' 할 일');
    foot.append(keys);
    if (acts) { acts.classList.add('arc-acts'); foot.append(acts); }
    const out = [bar, liveBar];
    if (note.children.length) out.push(note);
    // 보고가 아직 없으면(연결 전, 첫 조회 전) 한 줄 판으로 연결과 조회만 세운다
    if (!listWrap && !filters && !reportHead) {
      const start = el('section', 'arc-start');
      start.setAttribute('aria-label', '메일 비서 시작');
      // 「위에서 메일함을 연결해 주세요」 안내는 메일함 줄 바로 아래에 둬야 말이 맞는다
      const ask = [...note.children].filter(n => n.classList.contains('ar-brief-alert') && !n.classList.contains('is-err'));
      start.append(...[empty, accounts, ...ask, ...side, ...main, ...tail].filter(Boolean));
      // 처음부터 빈 안내 칸은 넣지 않았으므로 자리가 있을 때만 뺀다(빼는 자리가 -1이면 조회 결과 줄이 사라진다)
      const noteAt = out.indexOf(note);
      if (noteAt >= 0 && !note.children.length) out.splice(noteAt, 1);
      out.push(start, foot);
      return out;
    }
    const body = el('div', 'arc-body'), listPane = el('section', 'arc-list'), detailPane = el('section', 'arc-detail'), sidePane = el('aside', 'arc-side');
    listPane.setAttribute('aria-label', '메일 목록');
    detailPane.setAttribute('aria-label', '고른 메일');
    sidePane.setAttribute('aria-label', '이번 보고');
    if (filters) {
      // 보기 다섯(전체, 치프 할 일, 영업 비서, 후속 연락, 완료한 일)은 첫 줄, 상태별 분류는 둘째 줄에 둔다. 단추는 그대로 옮긴다
      const states = el('div', 'arc-states');
      states.setAttribute('role', 'group');
      states.setAttribute('aria-label', '상태');
      for (const b of [...filters.children]) if (!BRIEF_VIEWS.has(b.dataset?.fxArg ?? '')) states.append(b);
      filters.classList.add('arc-filters');
      const head = el('div', 'arc-filterbox');
      head.append(filters);
      if (states.children.length) head.append(states);
      listPane.append(head);
    }
    if (jump) listPane.append(jump);
    if (listWrap) listPane.append(listWrap);
    else if (empty) listPane.append(empty);
    if (detail) detailPane.append(detail);
    detailPane.append(...main);
    sidePane.append(...[reportHead, ...side, accounts, ...tail].filter(Boolean));
    body.append(listPane);
    if (detailPane.children.length) body.append(detailPane); else body.classList.add('arc-nodetail');
    body.append(sidePane);
    out.push(body, foot);
    return out;
  }

  /* 일하는 창의 손: 칸마다 스크롤 자리를 지키고, 위아래 글쇠로 메일을 고르고, 오른쪽 클릭으로 고른 메일의 할 일을 띄우고,
     완료로 표시하면 되돌리기 알림을 세운다. 모두 이미 있는 단추를 누르거나 같은 동작(ar-brief-reopen)을 보낸다 */
  const PANES = ['.arc-list .ar-brief-listwrap', '.arc-list', '.arc-detail', '.arc-side', '.arc-start'];
  let menu = null, toast = null, toastTimer = 0, undoId = '', doneAsk = '', menuAt = null;
  const frameOn = () => host.querySelector('.ar-client');
  const fieldsNow = () => { const f = {}; host.querySelectorAll('[data-fx-f]').forEach(n => { f[n.dataset.fxF] = n.type === 'checkbox' ? (n.checked ? 'on' : '') : n.value; }); return f; };
  const rows = () => [...host.querySelectorAll('.arc-list .ar-brief-row')];
  const activeRow = () => host.querySelector('.arc-list .ar-brief-row.is-active');
  function keepScroll() {
    const at = {};
    for (const s of PANES) { const n = host.querySelector(s); if (n) at[s] = n.scrollTop; }
    return { at, room: host.scrollTop || 0, id: activeRow()?.dataset.fxArg || '' };
  }
  function putScroll(was) {
    if (!frameOn() || !was) return;
    const id = activeRow()?.dataset.fxArg || '';
    for (const [s, top] of Object.entries(was.at)) {
      const n = host.querySelector(s);
      if (!n) continue;
      n.scrollTop = s === '.arc-detail' && id !== was.id ? 0 : top;
    }
    // 좁은 창은 방 전체가 스크롤하니 보던 자리를 되돌린다
    if (was.room) host.scrollTop = was.room;
    // 고른 메일이 그대로면 사람이 넘겨 둔 목록 자리를 지킨다
    if (id !== was.id) seeRow(activeRow());
  }
  // 고른 줄이 목록 칸 밖에 있으면 그 칸만 움직여 보이게 한다(창 전체는 움직이지 않는다)
  function seeRow(row) {
    const pane = row?.closest?.('.ar-brief-listwrap');
    if (!pane || typeof row.getBoundingClientRect !== 'function') return;
    const r = row.getBoundingClientRect(), p = pane.getBoundingClientRect();
    if (r.top < p.top) pane.scrollTop -= p.top - r.top + 8;
    else if (r.bottom > p.bottom) pane.scrollTop += r.bottom - p.bottom + 8;
  }
  function stepRow(dir) {
    const all = rows();
    if (!all.length) return false;
    const cur = all.indexOf(activeRow()), next = all[cur < 0 ? 0 : Math.max(0, Math.min(all.length - 1, cur + dir))];
    if (!next) return false;
    next.focus?.({ preventScroll: true });
    // 누르면 좁은 창에서 자세히로 내려가므로, 글쇠로 훑을 때는 고르기만 보낸다(자세히로 가는 것은 Enter)
    if (!next.classList.contains('is-active')) send({ act: next.dataset.fxAct, arg: next.dataset.fxArg || '', fields: fieldsNow() });
    seeRow(next);
    return true;
  }
  function toDetail() {
    const d = host.querySelector('.arc-detail');
    const t = d?.querySelector('textarea:not([disabled])') || d?.querySelector('.ar-brief-detacts button:not([disabled])') || d?.querySelector('button:not([disabled])');
    if (t) { t.focus(); return true; }
    return false;
  }
  host.addEventListener('keydown', e => {
    if (!frameOn() || e.defaultPrevented) return;
    const t = e.target, typing = /^(?:TEXTAREA|INPUT|SELECT)$/.test(t?.tagName || '') || t?.isContentEditable;
    if (e.key === 'Escape' && menu) { e.preventDefault(); closeMenu(true); return; }
    if (menu) return; // 차림표가 떠 있으면 글쇠는 차림표만 움직인다
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'z' && !typing && toast) { e.preventDefault(); undo(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Escape' && t?.closest?.('.arc-detail')) { e.preventDefault(); activeRow()?.focus(); }
      return;
    }
    const k = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : String(e.key || '');
    if (k === 'ArrowDown' || k === 'j' || k === 'ArrowUp' || k === 'k') {
      if (!t?.closest?.('.arc-list') && (k === 'ArrowDown' || k === 'ArrowUp')) return;
      if (stepRow(k === 'ArrowDown' || k === 'j' ? 1 : -1)) { e.preventDefault(); e.stopPropagation(); }
    } else if (k === 'Enter' && t?.classList?.contains('ar-brief-row') && t.classList.contains('is-active')) {
      if (toDetail()) e.preventDefault();
    } else if (k === 'Escape' && t?.closest?.('.arc-detail')) { e.preventDefault(); activeRow()?.focus(); }
  }, true);

  /* 오른쪽 클릭 차림표: 고른 메일의 자세히에 이미 있는 할 일 단추를 그대로 옮겨 보인다. 누르면 그 단추를 누른다 */
  function closeMenu(back) { if (!menu) return; menu.remove(); menu = null; if (back) activeRow()?.focus(); }
  function openMenu(x, y) {
    closeMenu(false);
    const src = [...host.querySelectorAll('.arc-detail .ar-brief-detacts button, .arc-detail .ar-brief-compacts button')].filter(b => !b.disabled && b.dataset.fxAct && b.getClientRects().length);
    if (!src.length) return;
    menu = el('div', 'arc-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '고른 메일 할 일');
    for (const b of src) {
      const m = el('button', 'arc-mi', b.textContent.trim());
      m.type = 'button'; m.setAttribute('role', 'menuitem');
      m.addEventListener('click', () => { const live = [...host.querySelectorAll('.arc-detail [data-fx-act]')].find(n => n.dataset.fxAct === b.dataset.fxAct && n.dataset.fxArg === b.dataset.fxArg && !n.disabled); closeMenu(false); live?.click(); });
      menu.append(m);
    }
    host.append(menu);
    const r = host.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    // 좁은 창에서는 방 전체가 스크롤하니 넘긴 만큼 더해 누른 자리에 띄운다
    const sx = host.scrollLeft || 0, sy = host.scrollTop || 0;
    menu.style.left = sx + Math.max(8, Math.min(x - r.left, r.width - w - 8)) + 'px';
    menu.style.top = sy + Math.max(8, Math.min(y - r.top, r.height - h - 8)) + 'px';
    menu.querySelector('button')?.focus();
  }
  host.addEventListener('contextmenu', e => {
    const row = e.target?.closest?.('.arc-list .ar-brief-row');
    if (!row || !frameOn()) return;
    e.preventDefault();
    if (row.classList.contains('is-active')) { openMenu(e.clientX, e.clientY); return; }
    menuAt = { x: e.clientX, y: e.clientY, id: row.dataset.fxArg };
    row.focus?.({ preventScroll: true });
    // 왼쪽으로 누르면 좁은 창에서 자세히로 내려가므로, 오른쪽 클릭은 고르기만 보낸다
    send({ act: row.dataset.fxAct, arg: row.dataset.fxArg || '', fields: fieldsNow() });
  });
  host.addEventListener('keydown', e => {
    if (!menu || !menu.contains(e.target)) return;
    const items = [...menu.querySelectorAll('button')], i = items.indexOf(e.target);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
    else if (e.key === 'Tab') closeMenu(false);
  });
  doc.addEventListener?.('pointerdown', e => { if (menu && !menu.contains(e.target)) closeMenu(false); }, true);

  /* 되돌리기 알림: 완료로 표시가 끝났다는 답(장면의 결과 글)이 오면 띄우고, 같은 메일을 다시 할 일에 넣는 동작을 보낸다 */
  host.addEventListener('click', e => {
    const b = e.target?.closest?.('[data-fx-act="ar-brief-done"]');
    if (b && !b.disabled && frameOn()) doneAsk = b.dataset.fxArg || '';
  }, true);
  const timers = doc.defaultView || globalThis;
  function hideToast() { if (toastTimer) timers.clearTimeout(toastTimer); toastTimer = 0; toast?.remove(); toast = null; undoId = ''; }
  function undo() {
    const id = undoId;
    hideToast();
    if (id) send({ act: 'ar-brief-reopen', arg: id, fields: fieldsNow() });
  }
  function showToast(id) {
    hideToast();
    undoId = id;
    toast = el('div', 'arc-toast');
    toast.setAttribute('role', 'status');
    const u = el('button', 'arc-undo', '되돌리기');
    u.type = 'button';
    u.addEventListener('click', undo);
    toast.append(el('span', '', '완료로 옮겼습니다.'), u, el('span', 'arc-tkey', 'Ctrl Z'));
    host.append(toast);
    toastTimer = timers.setTimeout(hideToast, 7000);
  }
  function afterRender(sc) {
    const done = sc?.live === '완료로 표시했습니다.';
    if (!briefOpen(sc)) { closeMenu(false); hideToast(); host.removeAttribute?.('data-live-said'); return; }
    // 되돌리기 알림이 말한 완료 글만 위 알림 줄에서 접는다 — 다른 글이 오면 바로 다시 보인다
    if (!done) host.removeAttribute?.('data-live-said');
    if (doneAsk && done) { showToast(doneAsk); doneAsk = ''; host.setAttribute?.('data-live-said', ''); }
    else if (doneAsk && sc.live && !sc.busy) doneAsk = '';
    if (menuAt) { const want = menuAt; menuAt = null; if (activeRow()?.dataset.fxArg === want.id) openMenu(want.x, want.y); }
  }

  function build(sc) {
    // 메일 비서 보고가 열려 있으면 오해를 낳는 상단 문구와 설정, 탭을 빼고 보고만 일하는 창으로 그린다
    if (briefOpen(sc)) return briefFrame(sc, mailBriefParts(K, sc));
    const only = Boolean(sc.briefOnly || sc.brief?.only === true);
    const parts = [header(sc), say(sc.say)];
    if (sc.stage !== 'ready' || only) return [...parts, liveSpot()];
    parts.push(tabs(sc));
    if (sc.settingsOpen && sc.settings) return [...parts, settings(sc)];
    if (sc.tab === 'mail') parts.push(...mailBriefParts(K, sc));
    parts.push(summary(sc), compose(sc), liveSpot());
    if (!sc.items.length && !sc.hiddenCount && !sc.showHidden) return parts;
    const grid = el('div', 'oss-grid ar-grid');
    grid.append(list(sc), sc.detail ? detail(sc, sc.detail) : el('section', 'oss-detail fx-empty', '왼쪽에서 글을 고르면 답장 초안을 봅니다.'));
    return [...parts, grid];
  }
  return {
    render: sc => {
      const was = frameOn() ? keepScroll() : null;
      K.render(sc, build, briefOpen(sc) ? 'fx ar ar-client' : 'fx ar');
      guard();
      putScroll(was);
      afterRender(sc);
    },
    focusHead: K.focusHead,
  };
}
