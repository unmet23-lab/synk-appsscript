/* 마케팅부 「경쟁사 조사관」 작업 화면 그리기(검정 방 정본, 화면 연결 12-03).
   짜임: 위 줄(← 사무실 · 조사관 · 경쟁사 · 가게와 주기 설정 › · 지금 읽기), 젤리 탭(바뀐 것 · 전체 가게), 왼쪽 목록(J K로 옮김) · 오른쪽 상세.
   상세는 굵은 가게 이름, 큼직한 숫자 비교(지난 값은 흐리게 → 지금 값은 굵게), 우리 가게 기준 한 줄, 근거 문구와 원문, 「마케팅부에 대응 맡기기」다.
   흰 종이 판을 쓰지 않는다. 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';

export function createCompetitorsView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc, {
    keys: (k, sc) => (sc.stage === 'loading' || sc.settingsOpen || !sc.items?.length ? null : k === 'j' ? ['cmp-next'] : k === 'k' ? ['cmp-prev'] : null),
  });
  const { el, btn, num, jelly, say, top, link, liveSpot } = K;
  const dept = sc => sc.deptName || '마케팅부';

  function header(sc) {
    const right = sc.stage === 'loading' || sc.stage === 'error' ? [] : [
      link('가게와 주기 설정', 'cmp-settings', '', !!sc.busy),
      btn(sc.running ? '읽는 중' : '지금 읽기', 'cmp-read', '', 'oss-ghost', !!sc.busy || sc.running || !sc.canRead),
    ];
    return top('cmp-close', '조사관', '경쟁사', right);
  }
  /* 조사 깊이: 한 번 누르면 바로 바뀌고 그 단계의 설명 한 줄이 따라온다 */
  function levels(sc) {
    const box = el('div', 'cmp-levels');
    box.append(jelly('조사 깊이', sc.levels.map(l => [l.label, String(l.level), null, !!sc.busy || sc.running]), String(sc.level), 'cmp-level'));
    const d = el('p', 'cmp-ldesc', sc.levelDesc); d.setAttribute('aria-live', 'polite');
    box.append(d);
    return box;
  }
  function list(sc) {
    const nav = el('nav', 'oss-list'); nav.setAttribute('aria-label', sc.tab === 'all' ? '전체 가게' : '바뀐 것');
    // 옮기기 글쇠 안내는 목록 바로 위 머리말에 붙여 둔다. 오른쪽 끝에 떠 있지 않는다
    if (sc.items.length > 1) nav.append(el('p', 'oss-hint cmp-keys', 'J와 K로 목록을 옮깁니다'));
    for (const it of sc.items) {
      const b = btn('', 'cmp-pick', it.key, 'oss-item');
      b.setAttribute('aria-current', String(it.current)); b.dataset.fxCurrent = String(it.current);
      const line = el('span', 'oss-in');
      line.append(el('span', 'oss-iname fx-shop', it.name), el('span', 'oss-st' + (it.kind ? ' can' : ''), it.kind || (it.own ? '우리 가게' : '')));
      b.append(line, el('span', 'oss-w', it.line));
      nav.append(b);
    }
    if (!sc.items.length) nav.append(el('p', 'fx-empty', sc.tab === 'all' ? '넣은 가게가 없습니다.' : '지난 읽기와 비교해 바뀐 것이 없습니다.'));
    return nav;
  }
  function changeDetail(sc, c, draft) {
    const sec = el('section', 'oss-detail cmp-detail'); sec.setAttribute('aria-label', c.shop);
    sec.append(el('div', 'oss-src', c.label + ', ' + c.kind), el('h3', 'cmp-shop', c.shop));
    if (c.was && c.now) {
      const cmp = el('p', 'cmp-cmp'); cmp.setAttribute('aria-label', `지난 값 ${c.was}, 지금 값 ${c.now}`);
      const arrow = el('span', 'cmp-arrow', '→'); arrow.setAttribute('aria-hidden', 'true');
      cmp.append(num(c.was, 'cmp-was'), arrow, num(c.now, 'cmp-now' + (c.down ? ' down' : ' up')));
      sec.append(cmp);
    } else if (c.field === 'posts') {
      sec.append(el('p', 'cmp-cmp cmp-posts', `새 글 ${c.count}개`));
      if (c.posts.length) { const ul = el('ul', 'cmp-titles'); for (const t of c.posts) ul.append(el('li', '', t)); sec.append(ul); }
    }
    sec.append(el('p', 'cmp-sentence', c.sentence));
    sec.append(el('p', 'cmp-own', c.own ? '우리 가게는 ' + c.own + '입니다.' : '우리 가게 페이지를 넣으면 나란히 견줄 수 있습니다.'));
    // 원문은 링크가 아니라 단추다. 앱 창은 SYNK 주소만 열어, 본체가 등록한 가게 페이지인지 보고 기본 브라우저로 연다
    if (c.quote || c.canOpen) {
      const slip = el('div', 'cmp-quote');
      if (c.quote) slip.append(el('q', '', c.quote));
      if (c.canOpen) slip.append(link('원문 열기', 'cmp-open', c.key, !!sc.busy));
      sec.append(slip);
      // 원문 열기의 결과는 누른 자리 바로 아래에 보인다(장면의 liveAt이 이 항목일 때만)
      if (sc.liveAt === 'cmp-open|' + c.key) sec.append(liveSpot(true));
    }
    const acts = el('div', 'oss-acts');
    if (!draft) acts.append(btn(`${dept(sc)}에 대응 맡기기`, 'cmp-respond', c.key, 'oss-pill', !!sc.busy));
    sec.append(acts);
    if (draft) {
      const box = el('div', 'cmp-draft'), id = 'cmp-draft-text', lab = el('label', '', '맡길 글'); lab.htmlFor = id;
      const t = el('textarea', 'oss-ta'); t.id = id; t.dataset.fxF = 'cmp-draft'; t.value = draft.text; t.rows = 6; t.maxLength = 2000; t.spellcheck = false;
      box.append(lab, t, el('p', 'oss-note', `${dept(sc)} 직원이 이 글을 받고 대응 셋을 적습니다. 고칠 곳이 있으면 고친 뒤 맡겨 주세요.`));
      const row = el('div', 'oss-row');
      row.append(btn('확인하고 맡기기', 'cmp-respond-send', '', 'oss-pill', !!sc.busy), btn('그만두기', 'cmp-respond-close', '', 'oss-link'));
      box.append(row, liveSpot());
      sec.append(box);
    }
    return sec;
  }
  function shopDetail(sc, s) {
    const sec = el('section', 'oss-detail cmp-detail'); sec.setAttribute('aria-label', s.name);
    sec.append(el('div', 'oss-src', s.own ? '우리 가게' : '경쟁 가게'), el('h3', 'cmp-shop', s.name));
    const ul = el('ul', 'cmp-pages');
    for (const p of s.pages) {
      const li = el('li');
      li.append(el('span', 'cmp-pl', p.label), el('span', 'cmp-ps' + (p.ok ? '' : ' off'), p.status));
      if (p.canOpen) li.append(link('원문', 'cmp-open-page', s.owner + '|' + p.id, !!sc.busy));
      ul.append(li);
    }
    if (!s.pages.length) ul.append(el('li', 'fx-empty', '넣은 페이지가 없습니다.'));
    sec.append(ul);
    if (String(sc.liveAt || '').startsWith('cmp-open-page|' + s.owner + '|')) sec.append(liveSpot(true));
    return sec;
  }
  function settings(sc) {
    const set = sc.settings, out = el('div', 'cmp-settings');
    // 사업계획서에서 경쟁사 주소 불러오기: 먼저 보고, 확인하면 넣는다
    const plan = el('section', 'fx-panel');
    plan.append(el('h3', 'fx-h', '사업계획서에서 불러오기'));
    if (!set.plan) {
      plan.append(el('p', 'oss-note', '계획서에 적은 경쟁사와 주소를 찾아 넣을 목록을 먼저 보여 드립니다.'),
        btn('계획서에서 경쟁사 찾기', 'cmp-plan-draft', '', 'oss-ghost', !!sc.busy));
    } else {
      const ul = el('ul', 'cmp-plan');
      for (const r of set.plan.rows) {
        const li = el('li'); li.append(el('b', '', r.name || '이름 없음'), el('span', 'fx-url', r.url || '주소 없음'));
        if (r.comparison) li.append(el('span', 'oss-note', r.comparison));
        ul.append(li);
      }
      if (!set.plan.rows.length) ul.append(el('li', 'fx-empty', '계획서에서 경쟁사를 찾지 못했습니다.'));
      const row = el('div', 'oss-row');
      if (set.plan.adds.length) row.append(btn(`${set.plan.adds.length}곳 넣기`, 'cmp-plan-fill', '', 'oss-ghost', !!sc.busy));
      row.append(btn('그만두기', 'cmp-plan-cancel', '', 'oss-link'));
      plan.append(ul, row);
    }
    // 주소 더하기 · 빼기
    const add = el('section', 'fx-panel');
    add.append(el('h3', 'fx-h', '가게 주소'));
    for (const s of set.shops) {
      const g = el('div', 'cmp-owner');
      const head = el('div', 'cmp-owner-h'); head.append(el('b', '', s.name));
      if (!s.own) head.append(btn('가게 빼기', 'cmp-owner-remove', s.owner, 'oss-link', !!sc.busy));
      g.append(head);
      for (const p of s.pages) {
        const r = el('div', 'cmp-page'); r.append(el('span', 'cmp-pl', p.label), el('span', 'fx-url', p.url), btn('빼기', 'cmp-page-remove', s.owner + '|' + p.id, 'oss-link', !!sc.busy));
        g.append(r);
      }
      add.append(g);
    }
    const form = el('div', 'cmp-form');
    const u = el('input', 'fx-in'); u.type = 'url'; u.dataset.fxF = 'cmp-url'; u.placeholder = 'https://'; u.maxLength = 2048; u.setAttribute('aria-label', '페이지 주소');
    const n = el('input', 'fx-in'); n.type = 'text'; n.dataset.fxF = 'cmp-name'; n.placeholder = '가게 이름(새 가게일 때)'; n.maxLength = 80; n.setAttribute('aria-label', '가게 이름');
    const sel = el('select', 'fx-in'); sel.dataset.fxF = 'cmp-owner'; sel.setAttribute('aria-label', '어느 가게의 주소인가');
    for (const [label, v] of set.owners) { const o = el('option', '', label); o.value = v; sel.append(o); }
    form.append(u, sel, n, btn('주소 넣기', 'cmp-add', '', 'oss-ghost', !!sc.busy));
    add.append(form, el('p', 'oss-note', '상품 하나의 페이지, 배송 안내, 공지 목록 주소를 넣어 주세요. 경쟁 가게는 다섯 곳까지입니다.'));
    // 자동 확인: 켜고 끄기, 간격, 시각
    const cyc = el('section', 'fx-panel');
    cyc.append(el('h3', 'fx-h', '자동 확인'));
    cyc.append(jelly('켜고 끄기', [['켜짐', 'on', null, !!sc.busy], ['꺼짐', 'off', null, !!sc.busy]], set.weekly.on ? 'on' : 'off', 'cmp-schedule-set'));
    cyc.append(jelly('간격', [['3일마다 (추천)', 'three'], ['매일', 'daily'], ['매주', 'weekly'], ['직접 입력', 'custom']], set.cycle, 'cmp-cycle'));
    if (set.cycle === 'weekly') cyc.append(jelly('요일', set.days.map((d, i) => [d, i]), set.weekly.day, 'cmp-day'));
    const row = el('div', 'oss-row cmp-cycrow');
    if (set.cycle === 'custom') {
      const w = el('label', 'cmp-days'), n = el('input', 'fx-in fx-num');
      n.type = 'number'; n.min = '1'; n.max = '30'; n.step = '1'; n.value = set.interval; n.dataset.fxF = 'cmp-days'; n.setAttribute('aria-label', '며칠마다 읽을지, 1일에서 30일');
      w.append(n, el('span', '', '일마다'));
      row.append(w);
    }
    const hr = el('select', 'fx-in fx-num'); hr.dataset.fxF = 'cmp-hour'; hr.setAttribute('aria-label', '확인 시각');
    for (let h = 0; h < 24; h++) { const o = el('option', '', String(h).padStart(2, '0') + ':00'); o.value = String(h); if (h === set.weekly.hour) o.selected = true; hr.append(o); }
    row.append(hr, btn('이 때로 저장', 'cmp-schedule-save', '', 'oss-ghost', !!sc.busy));
    cyc.append(row, el('p', 'oss-note', set.weekly.on ? set.when + '에 읽습니다.' : '꺼져 있습니다. 켜면 고른 때마다 저절로 읽습니다.'));
    out.append(plan, add, cyc);
    if (!set.first) { const row = el('div', 'oss-row'); row.append(btn('결과로 돌아가기', 'cmp-settings', '', 'oss-link')); out.append(row); }
    return out;
  }
  function inbox(sc) {
    const out = el('div', 'oss-inbox'), bar = el('div', 'oss-bar');
    bar.append(jelly('목록', [['바뀐 것', 'changed', sc.counts.changed], ['전체 가게', 'all', sc.counts.all]], sc.tab, 'cmp-tab'));
    out.append(bar);
    const grid = el('div', 'oss-grid');
    grid.append(list(sc));
    if (sc.detail?.change) grid.append(changeDetail(sc, sc.detail.change, sc.detail.draft));
    else if (sc.detail?.shop) grid.append(shopDetail(sc, sc.detail.shop));
    else grid.append(el('section', 'oss-detail fx-empty', sc.tab === 'all' ? '가게를 고르면 페이지마다 마지막 읽기를 봅니다.' : '바뀐 것이 생기면 여기에 지난 값과 지금 값을 나란히 둡니다.'));
    out.append(grid);
    return out;
  }
  function build(sc) {
    const parts = [header(sc), say(sc.say)];
    if (sc.levels && sc.stage !== 'broken') parts.push(levels(sc));
    // 설정이 열려 있으면 깨진 목록 화면보다 먼저 선다(B2-P1-4)
    if (sc.settingsOpen && sc.settings) return [...parts, settings(sc), liveSpot()];
    if (sc.stage === 'loading' || sc.stage === 'error' || sc.stage === 'broken') return [...parts, liveSpot()];
    return [...parts, liveSpot(), inbox(sc)];
  }
  return { render: sc => K.render(sc, build, 'fx cmp'), focusHead: K.focusHead };
}
