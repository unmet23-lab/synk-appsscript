/* 「자동 답장」(무료 1, 12-04) 작업 화면 그리기. 겉은 솔리오 검정 방 정본(orb-face.css .oss)과 office-feature-kit의 결이다.
   짜임: 위 줄(← 사무실, 자동 답장, 말투와 주기 설정 ›), 큰 결론 문장, 채널 셋의 1px 줄과 켜기 스위치, 말투와 확인 주기 젤리 홈, 왼쪽 시험 문의와 초안 목록 · 오른쪽 초안.
   꽉 찬 흰 단추는 한 화면에 하나다(기다리는 초안을 보고 있으면 승인, 아니면 초안 만들기). 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { REPLY_CADENCES, REPLY_CHANNELS, REPLY_TONES } from './office-autoreply-model.mjs';

export function createAutoreplyView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, num, jelly, say, top, link, liveSpot } = K;

  const header = sc => top('ar-close', '자동 답장', '', sc.stage === 'list' ? [link(sc.settingsOpen ? '초안으로 돌아가기' : '말투와 주기 설정', 'ar-settings', '', !!sc.busy)] : []);
  function channels(sc) {
    const ul = el('ul', 'ar-channels'); ul.setAttribute('aria-label', '답장 채널');
    for (const c of sc.channels) {
      const li = el('li'), words = el('div', 'ar-cwords');
      words.append(el('b', '', c.label), el('span', 'ar-note', c.note));
      const sw = btn('', 'ar-channel', c.id, 'ar-switch', !!sc.busy);
      sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(c.on)); sw.setAttribute('aria-label', `${c.label} 자동 답장`);
      li.append(words, el('span', 'ar-mode', c.mode), sw);
      ul.append(li);
    }
    return ul;
  }
  function voice(sc) {
    const box = el('div', 'ar-voice');
    const group = (label, node) => { const g = el('div', 'ar-group'); g.append(el('span', 'ar-label', label), node); return g; };
    box.append(group('말투', jelly('말투', REPLY_TONES.map(([k, w]) => [w, k, null, !!sc.busy]), sc.tone, 'ar-tone')),
      group('확인 주기', jelly('확인 주기', REPLY_CADENCES.map(([k, w]) => [w, k, null, !!sc.busy]), sc.cadence, 'ar-cadence')),
      el('p', 'oss-note', '확인 주기는 채널의 공식 연결이 열리면 그때부터 씁니다. 지금은 문의를 붙여 넣으면 초안을 만듭니다.'));
    return box;
  }
  function settings(sc) {
    // 저장하는 동안 더 적은 글이 폼과 함께 사라지지 않게 잠근다
    const s = sc.settings, sec = el('section', 'fx-panel ar-settings'), lock = sc.busy === 'config-save';
    sec.append(el('h3', 'fx-h', '답장 설정'));
    const area = (label, key, value, max, rows, hint) => {
      const w = el('div', 'oss-field'), fid = key + '-in', lab = el('label', '', label); lab.htmlFor = fid;
      const t = el('textarea', 'oss-ta'); t.id = fid; t.dataset.fxF = key; t.value = value; t.rows = rows; t.maxLength = max; t.placeholder = hint; t.disabled = lock;
      w.append(lab, t); return w;
    };
    const hourPick = (label, key, value) => {
      const w = el('div', 'oss-field'), fid = key + '-in', lab = el('label', '', label); lab.htmlFor = fid;
      const sel = el('select', 'fx-in fx-num'); sel.id = fid; sel.dataset.fxF = key;
      for (let h = 0; h < 24; h += 1) { const o = el('option', '', `${h}시`); o.value = String(h); if (h === value) o.setAttribute('selected', ''); sel.append(o); }
      sel.value = String(value); sel.disabled = lock;
      w.append(lab, sel); return w;
    };
    const fields = el('div', 'oss-fields ar-fields');
    fields.append(area('서명', 'ar-signature', s.signature, 200, 2, '답장 끝에 붙는 글'), area('금지 주제', 'ar-topics', s.topics, 900, 4, '한 줄에 하나씩. 이 말이 들어간 문의는 사람이 보게 둡니다'));
    const quiet = el('div', 'ar-quiet'), on = el('label', 'ar-check'), c = el('input'); c.type = 'checkbox'; c.dataset.fxF = 'ar-quiet'; c.checked = s.quiet.enabled === true; c.disabled = lock;
    on.append(c, el('span', '', '조용한 시간에는 확인하지 않기'));
    quiet.append(on, hourPick('시작', 'ar-start', s.quiet.startHour), hourPick('끝', 'ar-end', s.quiet.endHour));
    const row = el('div', 'oss-row'); row.append(btn('설정 저장', 'ar-config-save', '', 'oss-pill', !!sc.busy));
    sec.append(fields, quiet, row);
    return sec;
  }
  function tryBox(sc, main) {
    const sec = el('section', 'ar-try'), lab = el('label', 'fx-h', '예시 문의로 말투 시험하기'); lab.htmlFor = 'ar-inquiry-in';
    const t = el('textarea', 'oss-ta'); t.id = 'ar-inquiry-in'; t.dataset.fxF = 'ar-inquiry'; t.rows = 3; t.maxLength = 2000; t.placeholder = '예: 주말에도 예약할 수 있나요?'; t.disabled = sc.busy === 'draft-create';
    const row = el('div', 'oss-row'); row.append(btn('초안 만들기', 'ar-create', '', main ? 'oss-pill' : 'oss-ghost', !!sc.busy));
    sec.append(lab, jelly('문의가 온 곳', REPLY_CHANNELS.map(([k, w]) => [w, k]), sc.testChannel, 'ar-test-channel'), t, row);
    return sec;
  }
  function list(sc) {
    const nav = el('nav', 'ar-list'); nav.setAttribute('aria-label', '초안 목록');
    const h = el('h3', 'fx-h', '초안 '); h.append(num(String(sc.drafts.length))); nav.append(h);
    for (const d of sc.drafts) {
      const b = btn('', 'ar-pick', d.id, 'oss-item ar-item'); b.setAttribute('aria-current', String(d.current)); b.dataset.fxCurrent = String(d.current);
      const meta = el('span', 'ar-meta'); meta.append(el('span', '', d.channel), el('span', 'ar-st ' + d.status, d.statusWord)); if (d.needsHuman) meta.append(el('span', 'ar-warn', '사람 확인 필요'));
      b.append(el('span', 'ar-inq', d.inquiry), meta);
      nav.append(b);
    }
    if (!sc.drafts.length) nav.append(el('p', 'fx-empty', '아직 초안이 없습니다. 문의 하나를 적어 시험해 보세요.'));
    return nav;
  }
  function detail(sc) {
    const d = sc.draft, sec = el('section', 'ar-detail');
    if (!d) { sec.append(el('p', 'fx-empty', '초안을 만들면 여기에서 확인하고 고칩니다.')); return sec; }
    sec.setAttribute('aria-label', '답장 초안');
    sec.append(el('h3', 'fx-h', `${d.channel} 문의`), el('p', 'ar-q', d.inquiry));
    if (d.needsHuman) sec.append(el('p', 'fx-wait ar-alert', `금지 주제가 들어 있습니다: ${d.topics.join(', ')}. 사람이 직접 확인해 주세요.`));
    const lab = el('label', 'fx-h', '답장 초안'); lab.htmlFor = 'ar-reply-in';
    const t = el('textarea', 'oss-ta ar-reply'); t.id = 'ar-reply-in'; t.dataset.fxF = 'ar-reply-' + d.id; t.value = d.reply; t.rows = 8; t.maxLength = 3000;
    if (sc.busy) { t.readOnly = true; t.setAttribute('aria-readonly', 'true'); }
    t.disabled = sc.busy === 'draft-edit';
    sec.append(lab, t);
    if (d.blanks) sec.append(el('p', 'oss-note', `알려 주셔야 하는 빈자리가 ${d.blanks}곳 있습니다. 채운 뒤 승인해 주세요.`));
    if (d.status === 'approved') sec.append(el('p', 'ar-ready', '복사해서 보내기 준비됨'));
    const acts = el('div', 'oss-acts');
    if (d.status === 'pending') acts.append(btn('승인하기', 'ar-approve', d.id, 'oss-pill', !!sc.busy));
    acts.append(btn('초안 복사', 'ar-copy', d.id, 'oss-ghost'), btn('고친 글 저장', 'ar-edit', d.id, 'oss-ghost', !!sc.busy));
    if (d.status === 'pending') acts.append(btn('제외', 'ar-dismiss', d.id, 'oss-link', !!sc.busy));
    else acts.append(btn('지우기', 'ar-delete', d.id, 'oss-link', !!sc.busy));
    sec.append(acts);
    return sec;
  }
  const retry = sc => { const r = el('div', 'oss-row'); r.append(btn('다시 불러오기', 'ar-retry', '', 'oss-pill', !!sc.busy)); return r; };
  function build(sc) {
    const parts = [header(sc), say(sc.say), liveSpot()];
    if (sc.stage === 'loading' || sc.stage === 'error') return [...parts, sc.retry ? retry(sc) : null];
    if (sc.settingsOpen) return [...parts, sc.stage === 'list' ? voice(sc) : null, settings(sc)];
    const grid = el('div', 'ar-grid'), left = el('div', 'ar-left');
    left.append(tryBox(sc, sc.draft?.status !== 'pending'), list(sc));
    grid.append(left, detail(sc));
    return [...parts, channels(sc), voice(sc), grid];
  }
  return { render: sc => K.render(sc, build, 'fx ar'), focusHead: K.focusHead };
}
