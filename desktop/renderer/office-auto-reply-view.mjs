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
  function build(sc) {
    const only = Boolean(sc.briefOnly || sc.brief?.only === true);
    // 메일 비서 보고가 열려 있으면 오해를 낳는 상단 문구와 설정, 탭을 빼고 보고만 그린다
    if (sc.stage === 'ready' && ((only && sc.brief) || (!sc.settingsOpen && sc.tab === 'mail' && sc.brief && sc.briefOpen))) {
      const nav = el('div', 'oss-top ar-brief-nav');
      nav.append(btn('← 사무실', 'ar-close', '', 'oss-back'));
      return [nav, ...mailBriefParts(K, sc)];
    }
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
  return { render: sc => { K.render(sc, build, 'fx ar'); guard(); }, focusHead: K.focusHead };
}
