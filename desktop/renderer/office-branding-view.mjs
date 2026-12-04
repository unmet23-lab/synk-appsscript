/* 「브랜딩」(유료 5, 12-04) 작업 화면 그리기. 겉은 솔리오 검정 방 정본(orb-face.css .oss)과 office-feature-kit의 결이다.
   짜임: 위 줄(← 사무실, 브랜딩, 사업 요약 설정 ›, 다시 제안받기), 큰 결론 문장, 시안 A · B 젤리 탭, 네 색 견본(누르면 바꾼다), 이름과 슬로건, 1px 표(글꼴 · 지킬 것 · 피할 것), 꽉 찬 흰 단추 하나.
   글은 모두 textContent로 넣는다. 색 견본의 색은 여섯 자리 색 값으로 확인한 것만 style에 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { brandHex, typedHex } from './office-branding-model.mjs';

export function createBrandingView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, jelly, say, top, link, liveSpot } = K;

  function header(sc) {
    const right = sc.stage === 'loading' || sc.stage === 'error' ? [] : [
      sc.stage === 'about' || sc.stage === 'broken' ? null : link(sc.settingsOpen ? '시안으로 돌아가기' : '사업 요약 설정', 'br-settings', '', !!sc.busy),
      sc.canAgain && !sc.settingsOpen ? btn('다시 제안받기', 'br-again', '', 'oss-ghost', !!sc.busy) : null,
    ];
    return top('br-close', '브랜딩', '', right);
  }
  function field(label, key, value, max, { hint = '', rows = 0, lock = false } = {}) {
    const w = el('div', 'oss-field'), fid = key + '-in', lab = el('label', '', label); lab.htmlFor = fid;
    const t = el(rows ? 'textarea' : 'input', rows ? 'oss-ta' : 'fx-in'); t.id = fid; t.dataset.fxF = key; t.maxLength = max; t.value = value; t.placeholder = hint; t.disabled = lock;
    if (rows) t.rows = rows; else t.type = 'text';
    w.append(lab, t);
    return w;
  }
  function settings(sc) {
    const s = sc.settings, sec = el('section', 'fx-panel br-settings'), lock = sc.busy === 'about-save';
    sec.append(el('h3', 'fx-h', '우리 사업 요약'), el('p', 'oss-note', s.fromPlan ? '사업계획서에서 읽은 내용으로 채웠습니다. 직접 고쳐 쓰면 그 글이 먼저입니다.' : '사업계획서를 넣으면 저절로 채워집니다. 지금은 직접 적어 주세요.'));
    const f = el('div', 'oss-fields br-fields');
    f.append(field('브랜드 이름', 'br-about-name', s.about.name, 60, { hint: '아직 없으면 비워 두세요', lock }), field('하는 일과 상품', 'br-about-work', s.about.work, 400, { hint: '예: 반려동물 수제 간식 온라인 판매', rows: 2, lock }),
      field('목표 고객', 'br-about-target', s.about.target, 400, { hint: '예: 30대 반려인', rows: 2, lock }), field('차별점', 'br-about-strength', s.about.strength, 400, { hint: '예: 국내산 원료와 당일 생산', rows: 2, lock }),
      field('바라는 느낌', 'br-about-toneHint', s.about.toneHint, 120, { hint: '예: 따뜻한, 담백한', lock }));
    const row = el('div', 'oss-row'); row.append(btn('요약 저장', 'br-about-save', '', 'oss-pill', !!sc.busy));
    sec.append(f, row);
    return sec;
  }
  /* 색 견본 하나: 색 고르기 칸(견본 자체)과 색 값 칸이 서로 따라간다 */
  function swatch(p, i, lock) {
    const w = el('div', 'br-swatch'), hex = brandHex(p.hex) || '#000000';
    const pick = el('input', 'br-color'); pick.type = 'color'; pick.value = hex.toLowerCase(); pick.setAttribute('aria-label', `${p.role} 고르기`);
    const text = el('input', 'br-hex fx-num'); text.type = 'text'; text.dataset.fxF = 'br-hex-' + i; text.value = hex; text.maxLength = 7; text.spellcheck = false; text.setAttribute('aria-label', `${p.role} 값`);
    pick.disabled = lock; text.disabled = lock;
    const paint = v => w.style.setProperty('--br-c', v);
    paint(hex);
    pick.addEventListener('input', () => { const v = brandHex(pick.value); if (v) { text.value = v; text.removeAttribute('aria-invalid'); paint(v); } });
    text.addEventListener('input', () => { const v = typedHex(text.value); if (v) { pick.value = v.toLowerCase(); text.removeAttribute('aria-invalid'); paint(v); } else text.setAttribute('aria-invalid', 'true'); });
    const cap = el('div', 'br-cap'); cap.append(el('span', 'br-role', p.role), el('span', 'br-cname', p.name), text);
    w.append(pick, cap);
    return w;
  }
  function table(o) {
    const dl = el('dl', 'br-table');
    const row = (k, node) => { const dd = el('dd'); dd.append(node); dl.append(el('dt', '', k), dd); };
    const lines = rows => { const ul = el('ul', 'br-lines'); for (const r of rows) ul.append(el('li', '', r)); return ul; };
    row('말의 느낌', el('span', '', o.toneWords.join(', ')));
    row('제목 글꼴', el('span', '', o.fonts.display));
    row('본문 글꼴', el('span', '', o.fonts.body));
    row('슬로건', lines(o.slogans));
    row('지킬 것', lines(o.doList));
    row('피할 것', lines(o.dontList));
    return dl;
  }
  function option(sc) {
    const o = sc.option, lock = ['customize', 'select', 'generate'].includes(sc.busy), out = el('div', 'br-body'), bar = el('div', 'oss-bar');
    bar.append(jelly('시안', sc.tabs.map(t => [t.label, t.id, null, !!sc.busy]), sc.tab, 'br-tab'));
    const sec = el('section', 'br-option'); sec.setAttribute('aria-label', o.label);
    sec.append(el('p', 'br-concept', o.concept), el('p', 'oss-note', o.ai ? 'AI가 사업 요약을 읽고 만든 시안입니다.' : '사업 요약으로 만든 시안입니다. 다시 제안받기를 누르면 AI가 새로 그립니다.'));
    const pal = el('div', 'br-palette'); pal.setAttribute('role', 'group'); pal.setAttribute('aria-label', '브랜드 색');
    o.palette.forEach((p, i) => pal.append(swatch(p, i, lock)));
    const edit = el('div', 'oss-fields br-edit');
    edit.append(field('브랜드 이름', 'br-name', o.name, 60, { hint: '이름을 알려 주세요', lock }), field('슬로건', 'br-slogan', o.slogan, 120, { lock }));
    const acts = el('div', 'oss-acts br-acts');
    if (sc.confirmed) acts.append(btn('홈페이지 제작에 넘기기', 'br-homepage', '', 'oss-pill', !!sc.busy), btn('브랜드 가이드 저장', 'br-export', 'md', 'oss-ghost', !!sc.busy), btn('다듬은 값 저장', 'br-customize', '', 'oss-ghost', !!sc.busy));
    else acts.append(btn('이 시안으로 확정하기', 'br-select', '', 'oss-pill', !!sc.busy), sc.hasGuide ? btn('확정한 가이드 저장', 'br-export', 'md', 'oss-ghost', !!sc.busy) : '');
    sec.append(pal, edit, acts, table(o));
    out.append(bar, sec);
    return out;
  }
  const retry = sc => { const r = el('div', 'oss-row'); r.append(btn('다시 불러오기', 'br-retry', '', 'oss-pill', !!sc.busy)); return r; };
  function build(sc) {
    const parts = [header(sc), say(sc.say)];
    if (sc.stage === 'loading' || sc.stage === 'error') return [...parts, liveSpot(), sc.retry ? retry(sc) : null];
    parts.push(liveSpot());
    if (sc.settingsOpen) return [...parts, settings(sc)];
    if (sc.stage === 'running') return [...parts, el('p', 'fx-wait fx-breath', '사업 요약을 읽고 색과 문구를 고르고 있습니다. 다른 화면에 다녀와도 이어집니다.')];
    if (sc.stage === 'ready') { const r = el('div', 'oss-row br-go'); r.append(btn('시안 두 가지 만들기', 'br-draft', '', 'oss-pill', !!sc.busy)); return [...parts, r]; }
    return [...parts, option(sc)];
  }
  /* 다시 그릴 때 쓰던 색 값이 남았으면 견본도 그 색으로 맞춘다 */
  function render(sc) {
    K.render(sc, build, 'fx br');
    for (const w of host.querySelectorAll('.br-swatch')) { const v = typedHex(w.querySelector('.br-hex').value); if (v) { w.querySelector('.br-color').value = v.toLowerCase(); w.style.setProperty('--br-c', v); } }
  }
  return { render, focusHead: K.focusHead };
}
