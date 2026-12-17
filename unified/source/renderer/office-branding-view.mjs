/* 「브랜딩 시안」(유료 5, 12-04) 작업 화면 그리기. 겉은 솔리오 검정 방 정본(orb-face.css .oss)과 office-feature-kit의 결이다.
   짜임(realtimecolors.com의 다섯 색과 실시간 미리보기, radix-ui.com/colors의 대비비 표를 참고): 위 줄, 큰 결론 문장, 시안 밑줄 탭, 어두운 무대 안의 시편 둘, 색 다섯, 확정과 내보내기, 대비비 표, 글꼴과 말투.
   꽉 찬 흰 알약은 한 화면에 하나다. 글은 모두 textContent로, 색은 확인한 여섯 자리 값만 CSS 변수로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { BRAND_COLORS, BRAND_LIMIT, HEX, brandContrastSay, brandInk } from './office-branding-model.mjs';
import { handoffPanel } from './office-maker-kit.mjs';
import { PICK_COPY } from './solio-pick-model.mjs';

export function createBrandingView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, num, jelly, say, top, link, liveSpot } = K;
  const paint = (node, k, v) => { if (HEX.test(v)) node.style.setProperty('--b-' + k, v); };

  /* 색 고르기와 여섯 자리 칸을 서로 맞추고, 고르는 동안 무대의 시편에만 바로 입힌다. 아래 다섯 색(.br-dock)은 저장된 값을 보이고 그 값을 복사한다 */
  host.addEventListener('input', e => {
    const key = e.target?.dataset?.brColor;
    if (!key) return;
    const v = String(e.target.value || '').trim(), other = [...host.querySelectorAll(`[data-br-color="${key}"]`)].find(n => n !== e.target);
    if (!HEX.test(v)) return;
    if (other) other.value = e.target.type === 'color' ? v.toUpperCase() : v.toLowerCase();
    // 주색이 바뀌면 그 위의 글자색도 함께 고른다(버튼과 모노그램이 바탕에 묻히지 않게)
    host.querySelectorAll('.br-stage').forEach(n => { paint(n, key, v); if (key === 'primary') paint(n, 'btn-ink', brandInk(v)); });
  });

  function header(sc) {
    return top('br-close', '브랜딩 시안', '', sc.stage !== 'ready' ? [] : [
      link(sc.settingsOpen ? '시안으로 돌아가기' : '브랜드 정보 설정', 'br-settings', '', !!sc.busy),
      sc.hasRead && !sc.settingsOpen ? btn(sc.running ? '만드는 중' : '시안 다시 만들기', 'br-generate', '', 'oss-ghost', !!sc.busy || sc.running || sc.needAbout) : null]);
  }
  function settings(sc) {
    const locked = sc.busy === 'about-save';
    const sec = el('section', 'br-settings'), grid = el('div', 'br-form');
    sec.setAttribute('aria-label', '브랜드 정보 설정');
    for (const f of sc.settings) {
      const w = el('div', 'oss-field'), id = 'br-a-' + f.key, lab = el('label', '', f.label), area = f.key !== 'brandName' && f.key !== 'avoidColors';
      lab.htmlFor = id;
      const n = el(area ? 'textarea' : 'input', area ? 'oss-ta' : 'fx-in');
      n.id = id; n.dataset.fxF = id;
      if (area) n.rows = 2; else n.type = 'text';
      n.value = f.value; n.placeholder = f.hint; n.maxLength = f.max * 2;
      if (locked) { n.readOnly = true; n.setAttribute('aria-readonly', 'true'); }
      w.append(lab, n); grid.append(w);
    }
    const row = el('div', 'oss-row');
    row.append(btn(sc.busy === 'about-save' ? '저장하는 중' : '브랜드 정보 저장', 'br-about-save', '', 'oss-pill', !!sc.busy));
    sec.append(grid, row, liveSpot());
    return sec;
  }
  const badge = p => el('p', 'br-plan' + (p.on ? ' on' : ''), p.text);
  function tabs(sc, v) {
    const t = jelly('시안 고르기', sc.tabs.map(x => [x.label, x.key]), v.key, 'br-tab');
    t.className = 'oss-track br-tabs';
    sc.tabs.forEach((x, i) => { if (x.chosen) t.children[i].append(el('span', 'br-on', '선택됨')); });
    return t;
  }
  /* 무대: 어두운 테두리 안에 고른 시안의 색을 실제로 입힌 시편 둘 */
  function stage(v) {
    const st = el('div', 'br-stage');
    st.setAttribute('role', 'group'); st.setAttribute('aria-label', `${v.name} 미리보기`);
    for (const [k] of BRAND_COLORS) paint(st, k, v.palette[k]);
    paint(st, 'on', v.buttonText);
    for (const k of ['heading', 'body', 'numeral']) if (v.typography[k]) st.style.setProperty('--b-f-' + k, `"${v.typography[k]}"`);
    const web = el('div', 'br-web'), bar = el('div', 'br-wbar'), chips = el('div', 'br-chips');
    bar.append(el('b', '', v.brandName || v.name), el('span', 'br-wline'));
    for (const k of v.keywords.slice(0, 4)) chips.append(el('span', '', k));
    web.append(bar, el('p', 'br-wh', v.hero.headline), el('p', 'br-ws', v.hero.subline), el('span', 'br-wcta', v.hero.cta), chips);
    const card = el('div', 'br-card'), strip = el('div', 'br-strip'), name = v.brandName || v.name, head = el('div', 'br-chead'), mono = el('span', 'br-mono', [...name.trim()][0]?.toUpperCase() || ''), keys = el('div', 'br-ckeys'), mid = el('div', 'br-cmid');
    mono.setAttribute('aria-hidden', 'true');
    head.append(mono, el('p', 'br-cname', name), el('span', 'br-cbar'));
    for (const k of v.keywords.slice(0, 2)) keys.append(el('span', '', k));
    mid.append(el('p', 'br-ctag', v.tagline));
    if (keys.children.length) mid.append(keys);
    strip.setAttribute('aria-hidden', 'true');
    for (const [k] of BRAND_COLORS) { const i = el('i'); i.style.setProperty('background', `var(--b-${k})`); strip.append(i); }
    // 소개 한 줄: 슬로건을 풀어 쓴 첫 화면 설명. 없으면 슬로건이다
    card.append(head, mid, el('p', 'br-cintro', v.hero.subline || v.tagline), strip);
    const fig = (node, text) => { const f = el('figure', 'br-fig'); f.append(node, el('figcaption', '', text)); return f; };
    st.append(fig(web, '홈페이지 첫 화면'), fig(card, '명함과 SNS 카드'));
    return st;
  }
  function dock(v) {
    const ul = el('ul', 'br-dock');
    ul.setAttribute('aria-label', '다섯 색');
    for (const [k, label, use] of BRAND_COLORS) {
      paint(ul, k, v.palette[k]);
      const li = el('li'), b = btn('', 'br-hex', v.palette[k], 'br-sw'), chip = el('span', 'br-chip'), t = el('span', 'br-swt');
      chip.style.setProperty('background', `var(--b-${k})`);
      b.setAttribute('aria-label', `${label} ${v.palette[k]} 복사`);
      t.append(el('b', '', label), num(v.palette[k], 'br-hex'), el('span', 'br-use', use));
      b.append(chip, t); li.append(b); ul.append(li);
    }
    return ul;
  }
  function contrast(v) {
    const sec = el('section', 'br-sec'), table = el('table', 'br-table'), th = el('thead'), head = el('tr'), body = el('tbody');
    for (const t of ['어디에', '보기', '대비비', '등급']) { const c = el('th', '', t); c.setAttribute('scope', 'col'); head.append(c); }
    th.append(head);
    for (const c of v.contrast) {
      const r = el('tr'), name = el('th', '', c.label), see = el('td'), s = el('span', 'br-see', '가나 Aa'), ratio = el('td'), grade = el('td');
      name.setAttribute('scope', 'row');
      s.style.setProperty('color', c.fg); s.style.setProperty('background', c.bg);
      see.append(s); ratio.append(num(c.ratio)); grade.append(el('span', 'br-grade' + (c.tone ? ' ' + c.tone : ''), c.grade));
      r.append(name, see, ratio, grade); body.append(r);
    }
    table.append(th, body);
    sec.append(el('h3', 'br-h', '글이 잘 읽히는 정도'), table, el('p', 'oss-note br-gap', brandContrastSay(v.contrast)));
    return sec;
  }
  function list(title, rows, cls) {
    const sec = el('section', 'br-sec'), ul = el('ul', 'br-list ' + cls);
    for (const x of rows) ul.append(el('li', '', x));
    sec.append(el('h3', 'br-h', title), ul);
    return sec;
  }
  function guide(v) {
    const g = el('div', 'br-guide'), type = el('section', 'br-sec'), dl = el('dl', 'br-type');
    for (const [k, label] of [['heading', '제목 글꼴'], ['body', '본문 글꼴'], ['numeral', '숫자 글꼴']]) if (v.typography[k]) dl.append(el('dt', '', label), el('dd', '', v.typography[k]));
    dl.append(el('dt', '', '말투'), el('dd', '', v.voice));
    type.append(el('h3', 'br-h', '글꼴과 말투'), dl);
    if (v.typography.note) type.append(el('p', 'oss-note br-gap', v.typography.note));
    type.append(el('p', 'oss-note br-gap', '이 PC에 없는 글꼴은 미리보기에서 기본 글꼴로 보입니다.'));
    g.append(contrast(v), type, list('이렇게 쓰면 좋습니다', v.doList, 'do'), list('이것은 피해 주세요', v.dontList, 'dont'));
    return g;
  }
  function tune(sc) {
    const t = sc.tune, sec = el('section', 'br-tune'), colors = el('div', 'br-colors'), words = el('div', 'br-form'), row = el('div', 'oss-row'), locked = sc.busy === 'customize';
    sec.setAttribute('aria-label', '색과 문구 미세 조정');
    for (const c of t.colors) {
      const w = el('div', 'br-cfield'), pick = el('input', 'br-cpick'), hex = el('input', 'fx-in fx-num'), id = 'br-h-' + c.key, lab = el('label', '', c.label);
      lab.htmlFor = id;
      // 색 고르기에는 칸 이름을 달지 않는다. 보내는 값은 여섯 자리 칸 하나다
      pick.type = 'color'; pick.value = HEX.test(c.value) ? c.value.toLowerCase() : '#000000'; pick.dataset.brColor = c.key; pick.setAttribute('aria-label', `${c.label} 고르기`);
      hex.type = 'text'; hex.id = id; hex.dataset.fxF = id; hex.dataset.brColor = c.key; hex.value = c.value; hex.maxLength = 7; hex.spellcheck = false;
      if (locked) { pick.disabled = true; hex.readOnly = true; }
      w.append(lab, pick, hex); colors.append(w);
    }
    for (const [k, label] of [['brandName', '브랜드 이름'], ['tagline', '슬로건'], ['voice', '말투']]) {
      const w = el('div', 'oss-field'), id = 'br-e-' + k, lab = el('label', '', label), n = el('input', 'fx-in');
      lab.htmlFor = id; n.type = 'text'; n.id = id; n.dataset.fxF = id; n.value = t[k]; n.maxLength = BRAND_LIMIT[k] * 2;
      if (locked) n.readOnly = true;
      w.append(lab, n); words.append(w);
    }
    row.append(btn(locked ? '저장하는 중' : '조정한 내용 저장', 'br-tune-save', '', 'oss-pill', !!sc.busy), btn('접기', 'br-tune', '', 'oss-link', locked));
    sec.append(colors, words, row, liveSpot());
    return sec;
  }
  function actions(sc, v) {
    const box = el('section', 'br-go'), row = el('div', 'oss-row');
    box.setAttribute('aria-label', '확정과 내보내기');
    if (!v.chosen) {
      row.append(btn(sc.busy === 'select' ? '확정하는 중' : '이 시안으로 브랜드 확정하기', 'br-select', v.key, 'oss-pill', !!sc.busy));
      if (v.loses) row.append(el('span', 'oss-note', '확정하면 지금까지 조정한 색과 문구 대신 이 시안을 씁니다.'));
      box.append(row, liveSpot());
      return [box];
    }
    if (sc.tune) return [tune(sc)];
    const tg = btn('색과 문구 미세 조정', 'br-tune', '', 'oss-ghost', !!sc.busy);
    tg.setAttribute('aria-expanded', 'false');
    // 왼쪽은 이 화면에서 바로 쓰는 일, 오른쪽은 다른 부서로 보내는 일
    const main = el('div', 'br-main'), hand = el('div', 'br-hand');
    main.append(btn('색 코드 복사', 'br-css', '', sc.handoff ? 'oss-ghost' : 'oss-pill', !!sc.busy), tg);
    if (sc.canSave) main.append(btn('웹 색 파일 저장', 'br-save', 'css', 'oss-link', !!sc.busy), btn('브랜드 요약 저장', 'br-save', 'md', 'oss-link', !!sc.busy));
    hand.setAttribute('role', 'group'); hand.setAttribute('aria-label', '부서에 넘기기');
    hand.append(el('span', 'br-handname', '부서에 넘기기'));
    // 넘길 글을 펼친 부서의 단추는 숨긴다(고치던 글을 덮지 않게)
    for (const [to, label] of [['marketing', '마케팅부'], ['development', '개발부']]) if (sc.handoff?.to !== to) { const b = btn(label, 'br-handoff', to, 'oss-ghost', !!sc.busy); b.setAttribute('aria-label', label + '에 넘기기'); hand.append(b); }
    row.className = 'oss-row br-acts';
    row.append(main, hand);
    box.append(row, liveSpot());
    return sc.handoff ? [box, handoffPanel(K, sc, 'br')] : [box];
  }
  function build(sc) {
    const parts = [header(sc), say(sc.say)];
    if (sc.stage !== 'ready') return [...parts, liveSpot()];
    if (sc.error) { const e = el('p', 'br-err', sc.error); e.setAttribute('role', 'note'); parts.push(e); }
    parts.push(badge(sc.plan));
    if (sc.settingsOpen) return [...parts, settings(sc)];
    const v = sc.view;
    if (!v) {
      if (sc.running) parts.push(el('p', 'fx-wait fx-breath', '색과 글꼴, 첫 화면 문구까지 함께 고르고 있습니다.'));
      else {
        const row = el('div', 'oss-row br-first');
        row.append(sc.needAbout ? btn('브랜드 정보 적기', 'br-settings', 'first', 'oss-pill', !!sc.busy) : btn('브랜드 시안 3개 만들기', 'br-generate', '', 'oss-pill', !!sc.busy));
        parts.push(row);
      }
      return [...parts, liveSpot()];
    }
    if (sc.running) parts.push(el('p', 'fx-wait fx-breath', '새 시안 3개를 만들고 있습니다. 끝나면 여기에 바로 섭니다.'));
    const head = el('div', 'br-intro');
    head.append(el('h3', 'br-name', v.name), el('p', 'br-sum', v.summary));
    // Solio Pick(12-09): 시안이 둘 이상이면 탭 위에 블라인드 비교 진입 단추를 둔다(기존 탭과 확정 단추는 그대로)
    if (sc.blind) { const row = el('div', 'oss-row br-blind'); row.append(btn(PICK_COPY.entry, 'br-pick', '', 'oss-ghost', !!sc.busy || !!sc.running)); parts.push(row); }
    return [...parts, tabs(sc, v), head, stage(v), dock(v), ...actions(sc, v), guide(v)];
  }
  return { render: sc => K.render(sc, build, 'fx br'), focusHead: K.focusHead };
}
