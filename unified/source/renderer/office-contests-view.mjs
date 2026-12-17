/* 기획부 「공모전 조사관」(유료 1, 12-04) 작업 화면 그리기. 겉은 솔리오 검정 방 정본(orb-face.css .oss)과 office-feature-kit의 결이다.
   짜임: 위 줄(← 사무실, 공모전 조사관, 출처와 사업 요약 설정 ›, 다시 찾아보기), 큰 결론 문장, 1 · 2 · 3단계 젤리 홈과 그 단계의 한 줄 설명,
   분류 탭(맞는 공모전 · 전체 공고 · 숨긴 공고), 왼쪽 목록(J K로 옮김) · 오른쪽 상세(1px 표, 맞는 이유, 자격 요건, 3단계면 심사 공략과 준비 일정).
   꽉 찬 흰 알약은 한 화면에 하나다. 글은 모두 textContent로 넣는다(office-feature-kit) */
import { createFeatureKit } from './office-feature-kit.mjs';

export function createContestsView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc, {
    keys: (k, sc) => (sc.stage !== 'list' || sc.settingsOpen || !sc.items?.length ? null : k === 'j' ? ['ct-next'] : k === 'k' ? ['ct-prev'] : null),
  });
  const { el, btn, num, jelly, say, top, link, liveSpot } = K;

  function header(sc) {
    const right = sc.stage === 'loading' || sc.stage === 'error' ? [] : [
      link('출처와 사업 요약 설정', 'ct-settings', '', !!sc.busy),
      sc.hasResults ? btn(sc.running ? '찾는 중' : '다시 찾아보기', 'ct-scan', '', 'oss-ghost', !!sc.busy || !sc.canScan) : null,
    ];
    return top('ct-close', '공모전 조사관', '', right);
  }
  function levels(sc) {
    const box = el('div', 'ct-levels');
    box.append(jelly('조사 단계', sc.levels.map(l => [l.label, String(l.level), null, !!sc.busy || sc.running]), String(sc.level), 'ct-level'));
    const d = el('p', 'ct-ldesc', sc.levelDesc); d.setAttribute('aria-live', 'polite');
    box.append(d);
    return box;
  }
  function badge(text, tone) { return text ? num(text, 'ct-dday' + (tone ? ' ' + tone : '')) : null; }
  function list(sc) {
    const nav = el('nav', 'oss-list ct-list'); nav.setAttribute('aria-label', '공모전 목록');
    if (sc.items.length > 1) nav.append(el('p', 'oss-hint ct-keys', 'J는 아래로, K는 위로 목록을 옮깁니다'));
    for (const it of sc.items) {
      const b = btn('', 'ct-pick', it.id, 'oss-item ct-item');
      b.setAttribute('aria-current', String(it.current)); b.dataset.fxCurrent = String(it.current);
      const head = el('span', 'ct-ititle', it.title);
      const meta = el('span', 'ct-imeta');
      meta.append(...[badge(it.dday, it.tone), num(`적합 ${it.fit}점`, 'ct-fit'), it.scale ? el('span', 'ct-scale', it.scale) : null].filter(Boolean));
      b.append(head, meta);
      nav.append(b);
    }
    if (!sc.items.length) nav.append(el('p', 'fx-empty', sc.tab === 'hidden' ? '숨긴 공고가 없습니다.' : sc.tab === 'fit' ? '적합 점수 60점을 넘는 공모전이 없습니다. 전체 공고 탭에서 모두 볼 수 있습니다.' : '보일 공고가 없습니다.'));
    return nav;
  }
  function bullets(title, rows, cls = '') {
    if (!rows?.length) return null;
    const sec = el('section', 'ct-sec' + (cls ? ' ' + cls : ''));
    sec.append(el('h4', 'ct-h', title));
    const ul = el('ul', 'ct-check');
    for (const r of rows) ul.append(el('li', '', r));
    sec.append(ul);
    return sec;
  }
  function detail(sc, d) {
    const sec = el('section', 'oss-detail ct-detail'); sec.setAttribute('aria-label', d.title);
    const src = el('div', 'oss-src ct-src'); src.append(el('span', '', `${d.level}단계 결과`), num(`적합 ${d.fit}점`, 'ct-fitbig'));
    sec.append(src, el('h3', 'ct-title', d.title));
    const dl = el('dl', 'ct-table');
    const row = (k, v, node = null) => { const dt = el('dt', '', k), dd = el('dd'); if (node) dd.append(node); else dd.textContent = v; dl.append(dt, dd); };
    const end = el('span', 'ct-when'); end.append(el('span', '', d.deadlineText)); if (d.dday) end.append(badge(d.dday, d.tone));
    row('마감일', '', end);
    row('주최', d.organizer || '공고 원문에서 확인');
    row('지원 규모', d.scale || '공고 원문에서 확인');
    sec.append(dl);
    if (d.why) { const w = el('section', 'ct-sec ct-why'); w.append(el('h4', 'ct-h', '우리 사업에 맞는 이유'), el('p', 'ct-p', d.why)); sec.append(w); }
    sec.append(...[bullets('자격 요건', d.eligibility), bullets('지원 전에 준비할 것', d.checklist)].filter(Boolean));
    if (d.level === 3 && (d.criteria.length || d.strategy || d.schedule.length || d.draftSummary)) {
      const s = el('section', 'ct-sec ct-plan');
      s.append(el('h4', 'ct-h', '심사 공략 전략과 준비 일정'));
      if (d.strategy) s.append(el('p', 'ct-p', d.strategy));
      if (d.criteria.length) {
        const ol = el('ol', 'ct-crit');
        d.criteria.forEach((k, i) => { const li = el('li'); li.append(num(String(i + 1).padStart(2, '0'), 'ct-no'), el('b', '', k.name), el('span', '', k.tip)); ol.append(li); });
        s.append(ol);
      }
      if (d.schedule.length) {
        const ul = el('ul', 'ct-sched');
        for (const k of d.schedule) { const li = el('li'); li.append(el('span', 'ct-swhen', k.when), el('span', '', k.task)); ul.append(li); }
        s.append(ul);
      }
      if (d.draftSummary) s.append(el('p', 'oss-note ct-draftsum', '지원서 초안 요약: ' + d.draftSummary));
      sec.append(s);
    }
    // 원문은 창의 링크로 열리지 않는다(앱 창은 SYNK 주소만 연다). 번호를 보내 본체가 기본 브라우저로 연다
    if (d.open) { const o = el('p', 'ct-out'); o.append(link('공고 원문 열기', 'ct-open', d.id, !!sc.busy)); sec.append(o); }
    const acts = el('div', 'oss-acts ct-acts');
    if (!d.handoff && sc.tab !== 'hidden') acts.append(btn(`${sc.deptName}에 지원 준비 맡기기`, 'ct-prepare', d.id, 'oss-pill', !!sc.busy));
    acts.append(btn(d.hidden ? '다시 보이기' : '관심 없음', d.hidden ? 'ct-unhide' : 'ct-hide', d.id, 'oss-ghost', !!sc.busy));
    sec.append(acts);
    if (d.handoff) {
      const box = el('div', 'ct-draft'), id = 'ct-draft-text', lab = el('label', '', '맡길 지원 준비 글'); lab.htmlFor = id;
      const t = el('textarea', 'oss-ta'); t.id = id; t.dataset.fxF = 'ct-draft'; t.value = d.handoff.text; t.rows = 9; t.maxLength = 7900; t.spellcheck = false;
      // 맡기는 중에 덧쓴 글은 보내지 못하고 사라지므로 잠근다
      const sending = sc.busy === 'handoff';
      if (sending) { t.readOnly = true; t.setAttribute('aria-readonly', 'true'); }
      box.append(lab, t, el('p', 'oss-note', `${sc.deptName} 직원이 이 글을 받아 지원서 준비를 시작합니다. 고칠 곳이 있으면 고친 뒤 맡겨 주세요.`));
      const r = el('div', 'oss-row');
      r.append(btn('확인하고 맡기기', 'ct-handoff', '', 'oss-pill', !!sc.busy), btn('그만두기', 'ct-draft-close', '', 'oss-link', sending));
      box.append(r, liveSpot());
      sec.append(box);
    }
    return sec;
  }
  /* 추천 공고 출처 꾸러미 세 단: 금빛 번호와 영역, 이름, 한 줄 설명, 들어 있는 출처, 꾸러미째 넣는 단추 */
  function packs(sc) {
    const set = sc.settings;
    if (!set.presets.length) return null;
    const sec = el('section', 'ct-packs'); sec.setAttribute('aria-label', '추천 공고 출처');
    sec.append(el('h3', 'fx-h', '추천 공고 출처'));
    const grid = el('div', 'ct-packgrid');
    for (const [i, p] of set.presets.entries()) {
      const card = el('article', 'ct-pack'), head = el('div', 'ct-packh'), mark = el('span', 'ct-packmark');
      mark.append(num(String(i + 1).padStart(2, '0')));
      if (p.field) mark.append(el('span', '', p.field));
      head.append(mark, num(`${p.addedCount} / ${p.total}`, 'ct-packn'));
      const ul = el('ul', 'ct-packlist');
      for (const s of p.sources) {
        const li = el('li'); li.append(el('span', 'ct-srcname', s.label));
        if (s.added) li.append(el('span', 'ct-added', '담김'));
        else { const b = btn('+ 넣기', 'ct-pack-one', s.key, 'ct-one', !!sc.busy); b.setAttribute('aria-label', s.label + ' 넣기'); li.append(b); }
        ul.append(li);
      }
      const b = btn(p.full ? '모두 들어 있음' : '이 꾸러미 넣기', 'ct-pack', p.id, 'oss-ghost ct-packgo', p.full || !!sc.busy);
      b.setAttribute('aria-label', p.name + (p.full ? ' 모두 들어 있음' : ' 이 꾸러미 넣기'));
      card.append(head, el('h4', 'ct-packname', p.name), el('p', 'ct-packdesc', p.description), ul, b);
      grid.append(card);
    }
    sec.append(grid);
    return sec;
  }
  /* 아직 결과가 없을 때의 주 행동. 출처와 사업 요약이 갖춰지면 켜진다 */
  function goRow(sc) {
    if (!sc.settings.go) return null;
    const r = el('div', 'oss-row ct-go');
    r.append(btn('공모전 찾아보기', 'ct-scan', '', 'oss-pill', !!sc.busy || !sc.canScan));
    if (!sc.canScan) r.append(el('p', 'oss-note', sc.settings.needBoth ? '공고 출처를 넣고 아래 우리 사업 요약을 저장하면 찾아볼 수 있습니다.' : sc.settings.needAbout ? '아래 우리 사업 요약을 저장하면 찾아볼 수 있습니다.' : '공고 출처를 하나 이상 넣으면 찾아볼 수 있습니다.'));
    return r;
  }
  function settings(sc) {
    const set = sc.settings, out = el('div', 'ct-settings');
    const src = el('section', 'fx-panel');
    src.append(el('h3', 'fx-h', '공고 출처'));
    const ul = el('ul', 'ct-sources');
    for (const s of set.sources) {
      const li = el('li'); li.append(el('b', '', s.label), el('span', 'fx-url', s.url), btn('빼기', 'ct-source-remove', s.id, 'oss-link', !!sc.busy));
      ul.append(li);
    }
    if (!set.sources.length) ul.append(el('li', 'fx-empty', '아직 넣은 출처가 없습니다.'));
    const form = el('div', 'ct-form');
    const u = el('input', 'fx-in'); u.type = 'url'; u.dataset.fxF = 'ct-url'; u.placeholder = 'https://'; u.maxLength = 2048; u.setAttribute('aria-label', '공고 출처 주소');
    const n = el('input', 'fx-in'); n.type = 'text'; n.dataset.fxF = 'ct-label'; n.placeholder = '출처 이름(비워도 됩니다)'; n.maxLength = 80; n.setAttribute('aria-label', '출처 이름');
    form.append(u, n, btn('출처 넣기', 'ct-source-add', '', 'oss-ghost', !!sc.busy));
    src.append(ul, el('h4', 'ct-h ct-direct', '직접 주소 넣기'), form, el('p', 'oss-note', '공공 지원사업 공고 목록이나 공모전 소식 피드처럼 로그인 없이 열리는 https 주소를 넣어 주세요. 열 곳까지입니다.'));
    const about = el('section', 'fx-panel');
    about.append(el('h3', 'fx-h', '우리 사업 요약'));
    about.append(el('p', 'oss-note', set.fromPlan ? '사업계획서에서 읽은 내용으로 채웠습니다. 직접 고쳐 쓰면 그 글이 먼저입니다.' : '사업계획서를 넣으면 저절로 채워집니다. 지금은 직접 적어 주세요.'));
    const field = (label, key, value, hint) => {
      const w = el('div', 'oss-field'), id = 'ct-' + key + '-in', lab = el('label', '', label); lab.htmlFor = id;
      const t = el('textarea', 'oss-ta'); t.id = id; t.dataset.fxF = 'ct-' + key; t.value = value; t.rows = 2; t.maxLength = 400; t.placeholder = hint;
      w.append(lab, t); return w;
    };
    const fields = el('div', 'oss-fields ct-fields');
    fields.append(field('업종과 상품', 'work', set.about.work, '예: 반려동물 수제 간식 온라인 판매'), field('목표 고객', 'target', set.about.target, '예: 30대 반려인'),
      field('차별점', 'strength', set.about.strength, '예: 국내산 원료와 당일 생산'));
    about.append(fields);
    const row = el('div', 'oss-row'); row.append(btn('요약 저장', 'ct-about-save', '', 'oss-ghost', !!sc.busy));
    if (!set.first && !sc.broken) row.append(btn('결과로 돌아가기', 'ct-settings', '', 'oss-link'));
    about.append(row);
    out.append(src, about);
    return out;
  }
  function body(sc) {
    const out = el('div', 'oss-inbox ct-body');
    if (sc.stage === 'running') { out.append(el('p', 'fx-wait fx-breath', '공고를 읽고 우리 사업과 견주고 있습니다. 다른 화면에 다녀와도 이어집니다.')); return out; }
    if (sc.stage === 'ready' || sc.stage === 'failed' || sc.stage === 'empty') {
      const r = el('div', 'oss-row ct-go'); r.append(btn('공모전 찾아보기', 'ct-scan', '', 'oss-pill', !!sc.busy || !sc.canScan)); out.append(r);
      return out;
    }
    const bar = el('div', 'oss-bar');
    // 조사 단계(캡슐)와 헷갈리지 않게 분류는 밑줄 탭이다
    const tabs = jelly('분류', [['맞는 공모전', 'fit', sc.counts.fit], ['전체 공고', 'all', sc.counts.all], ['숨긴 공고', 'hidden', sc.counts.hidden]], sc.tab, 'ct-tab');
    tabs.className = 'oss-track ct-tabs';
    bar.append(tabs);
    out.append(bar);
    const grid = el('div', 'oss-grid ct-grid');
    grid.append(list(sc));
    grid.append(sc.detail ? detail(sc, sc.detail) : el('section', 'oss-detail fx-empty', '공모전을 고르면 마감일과 맞는 이유를 봅니다.'));
    out.append(grid);
    return out;
  }
  function build(sc) {
    const parts = [header(sc), say(sc.say)];
    if (sc.stage === 'loading' || sc.stage === 'error') return [...parts, liveSpot()];
    parts.push(levels(sc));
    if (sc.settingsOpen && sc.settings) return [...parts, liveSpot(), goRow(sc), packs(sc), settings(sc)];
    const recent = sc.recentFail ? el('p', 'fx-wait ct-recent', sc.recentFail) : null;
    return [...parts, liveSpot(), recent, body(sc)];
  }
  return { render: sc => K.render(sc, build, 'fx ct'), focusHead: K.focusHead };
}
