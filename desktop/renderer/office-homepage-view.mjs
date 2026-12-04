/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면 그리기. 겉은 솔리오 검정 방 정본(orb-face.css .oss)과 office-feature-kit의 결이다.
   짜임: 위 줄(← 사무실, 홈페이지 제작, 가게와 사업 정보 입력 ›, 초안 다시 만들기), 큰 결론 문장, 지금 쓰는 브랜드 한 줄, 초안 A · B와 보는 폭 젤리 탭, 왼쪽 문구와 빠진 정보 · 오른쪽 미리보기, 꽉 찬 흰 단추 하나.
   미리보기는 sandbox가 빈 iframe의 srcdoc으로만 보인다. 스크립트 · 폼 · 새 창 · 같은 출처 접근이 모두 막힌다. 그 밖의 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { HOMEPAGE_WIDTHS } from './office-homepage-model.mjs';

export function createHomepageView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, jelly, say, top, link, liveSpot } = K;
  let watch = null;

  function header(sc) {
    const right = sc.stage === 'loading' || sc.stage === 'error' ? [] : [
      sc.stage === 'broken' ? null : link(sc.settingsOpen ? '초안으로 돌아가기' : '가게와 사업 정보 입력', 'hp-settings', '', !!sc.busy),
      sc.canAgain && !sc.settingsOpen ? btn('초안 다시 만들기', 'hp-generate', '', 'oss-ghost', !!sc.busy) : null,
    ];
    return top('hp-close', '홈페이지 제작', '', right);
  }
  function brandLine(b) {
    const p = el('p', 'hp-brand');
    if (b.colors.length) {
      const dots = el('span', 'hp-dots'); dots.setAttribute('aria-hidden', 'true');
      for (const c of b.colors) { const i = el('i'); i.style.setProperty('--hp-c', c); dots.append(i); }
      p.append(dots);
    }
    p.append(el('span', '', b.text));
    return p;
  }
  function field(label, key, value, max, { hint = '', rows = 0, lock = false } = {}) {
    const w = el('div', 'oss-field'), fid = key + '-in', lab = el('label', '', label); lab.htmlFor = fid;
    const t = el(rows ? 'textarea' : 'input', rows ? 'oss-ta' : 'fx-in'); t.id = fid; t.dataset.fxF = key; t.maxLength = max; t.value = value; t.placeholder = hint; t.disabled = lock;
    if (rows) t.rows = rows; else t.type = 'text';
    w.append(lab, t);
    return w;
  }
  function settings(sc) {
    const s = sc.settings, sec = el('section', 'fx-panel hp-settings'), lock = sc.busy === 'facts-save';
    sec.append(el('h3', 'fx-h', '가게와 사업 정보'), el('p', 'oss-note', '비워 둔 정보는 지어내지 않고 홈페이지에 빈자리로 남깁니다. 알게 되면 여기에 적어 주세요.'));
    const f = el('div', 'oss-fields hp-fields');
    f.append(field('상호', 'hp-brandName', s.facts.brandName, 60, { lock }), field('한 줄 소개', 'hp-tagline', s.facts.tagline, 120, { lock }), field('하는 일 소개', 'hp-summary', s.facts.summary, 600, { rows: 3, lock }),
      field('메뉴와 상품', 'hp-offerItems', s.facts.offerItems, 800, { rows: 4, hint: '한 줄에 하나씩, 여섯 줄까지', lock }), field('영업시간', 'hp-hours', s.facts.hours, 200, { lock }), field('주소', 'hp-address', s.facts.address, 200, { lock }),
      field('연락 링크', 'hp-contactLink', s.facts.contactLink, 400, { hint: '전화번호, 메일 주소, https 예약 주소 가운데 하나', lock }), field('연락 단추 글', 'hp-contactLabel', s.facts.contactLabel, 40, { hint: '비우면 연락 방법에 맞게 정합니다', lock }));
    const use = el('label', 'hp-use'), c = el('input'); c.type = 'checkbox'; c.dataset.fxF = 'hp-useBrand'; c.checked = s.useBrandGuide; c.disabled = lock;
    use.append(c, el('span', '', '확정한 브랜드의 색과 글꼴 쓰기'));
    const row = el('div', 'oss-row'); row.append(btn('정보 저장', 'hp-facts-save', '', 'oss-pill', !!sc.busy));
    sec.append(f, use, row);
    return sec;
  }
  function edit(sc) {
    const sec = el('section', 'hp-edit'), lock = ['refine', 'generate', 'select'].includes(sc.busy); sec.setAttribute('aria-label', '문구와 빠진 정보');
    const f = el('div', 'oss-fields');
    f.append(field('제목', 'hp-copy-headline', sc.copy.headline, 120, { lock }), field('소개', 'hp-copy-intro', sc.copy.intro, 600, { rows: 4, lock }), field('연락 단추 글', 'hp-copy-action', sc.copy.action, 40, { hint: '연락 링크가 있을 때 보입니다', lock }));
    const row = el('div', 'oss-row'); row.append(btn('미리보기에 적용', 'hp-refine', '', 'oss-ghost', !!sc.busy));
    sec.append(f, row, el('h3', 'fx-h', sc.missing.length ? '아직 알려 주지 않으신 정보' : '빠진 정보가 없습니다'));
    if (sc.missing.length) {
      const ul = el('ul', 'hp-missing');
      for (const m of sc.missing) ul.append(el('li', '', m));
      sec.append(ul, link('정보 적으러 가기', 'hp-settings', 'missing', !!sc.busy));
    }
    return sec;
  }
  function preview(sc) {
    const box = el('div', 'hp-stage hp-' + sc.width), frame = el('iframe', 'hp-frame');
    frame.setAttribute('sandbox', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('title', sc.preview.title);
    frame.setAttribute('srcdoc', sc.preview.html);
    box.append(frame);
    // PC 폭(1280)은 자리에 맞게 줄여 보인다
    const Obs = doc.defaultView?.ResizeObserver;
    watch?.disconnect(); watch = null;
    if (Obs && sc.width === 'pc') { watch = new Obs(() => box.style.setProperty('--hp-s', String(Math.min(1, (box.clientWidth || 1280) / 1280)))); watch.observe(box); }
    return box;
  }
  function body(sc) {
    const out = el('div', 'hp-body'), bar = el('div', 'oss-bar');
    bar.append(jelly('초안', sc.tabs.map(t => [t.label, t.id, null, !!sc.busy]), sc.tab, 'hp-tab'), jelly('보는 폭', HOMEPAGE_WIDTHS.map(([k, w, n]) => [`${w} ${n}`, k]), sc.width, 'hp-width'));
    const grid = el('div', 'hp-grid');
    grid.append(edit(sc), preview(sc));
    const acts = el('div', 'oss-acts hp-acts');
    acts.append(btn('index.html 파일로 저장', 'hp-export', '', 'oss-pill', !!sc.busy), el('p', 'oss-note', '저장한 파일을 두 번 누르면 인터넷 없이도 열립니다.'));
    out.append(bar, grid, acts);
    return out;
  }
  const retry = sc => { const r = el('div', 'oss-row'); r.append(btn('다시 불러오기', 'hp-retry', '', 'oss-pill', !!sc.busy)); return r; };
  function build(sc) {
    if (watch) { watch.disconnect(); watch = null; }
    const parts = [header(sc), say(sc.say)];
    if (sc.stage === 'loading' || sc.stage === 'error') return [...parts, liveSpot(), sc.retry ? retry(sc) : null];
    if (sc.brand) parts.push(brandLine(sc.brand));
    parts.push(liveSpot());
    if (sc.settingsOpen) return [...parts, settings(sc)];
    if (sc.stage === 'ready') { const r = el('div', 'oss-row hp-go'); r.append(btn('초안 두 가지 만들기', 'hp-generate', '', 'oss-pill', !!sc.busy)); return [...parts, r]; }
    return [...parts, body(sc)];
  }
  const stopWatch = () => { watch?.disconnect(); watch = null; };
  return { render: sc => { if (!sc) stopWatch(); K.render(sc, build, 'fx hp'); }, focusHead: K.focusHead, dispose: stopWatch };
}
