/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면 그리기. 겉은 솔리오 검정 방 정본(orb-face.css .oss)과 office-feature-kit의 결이다.
   짜임(v0.app의 초안 갤러리와 기기 전환, framer.com의 검정 무대와 아래 대화 줄을 참고): 위 줄, 큰 결론 문장, 세 단계 줄, 단계마다의 화면.
   초안의 HTML은 iframe의 srcdoc으로만 보인다. sandbox를 비워 두어 스크립트, 양식, 창 열기, 이 앱의 자료가 모두 막힌다. 나머지 글은 모두 textContent로 넣는다.
   꽉 찬 흰 알약은 한 화면에 하나를 넘지 않는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { HOME_CHIPS, HOME_DEVICES, HOME_LIMIT, HOME_TYPES } from './office-homepage-model.mjs';
import { handoffPanel } from './office-maker-kit.mjs';

export function createHomepageView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, num, jelly, say, top, link, outLink, liveSpot } = K;

  /* 빠른 제안은 화면을 다시 그리지 않고 칸에만 채운다(미리보기가 다시 열리지 않게) */
  host.addEventListener('click', e => {
    const c = e.target?.closest?.('[data-hp-chip]'), t = host.querySelector('[data-fx-f="hp-instruction"]');
    if (!c || c.disabled || !t || t.readOnly) return;
    // 이미 적은 글은 지우지 않고 다음 줄에 덧붙인다. 같은 제안은 한 번만 넣는다
    const cur = t.value.trimEnd(), add = c.textContent;
    if (!cur.includes(add)) t.value = cur ? cur + '\n' + add : add;
    t.focus(); typing(t);
  });
  /* 쓰는 동안 방에 알린다. 뒤에서 새 초안이나 새 판이 와도 쓰던 화면과 글을 지킨다 */
  const TYPED = ['hp-goal', 'hp-pagesNote', 'hp-url', 'hp-label', 'hp-instruction'];
  const typing = n => { if (TYPED.includes(n?.dataset?.fxF)) send({ act: 'hp-typing', arg: '', fields: { [n.dataset.fxF]: n.value } }); };
  host.addEventListener('input', e => typing(e.target));

  /* 미리보기 한 장. sandbox를 먼저 걸고 글을 넣는다 */
  function preview(html, title, device, { mini = false } = {}) {
    const box = el('div', 'hp-frame ' + (device === 'mobile' ? 'phone' : 'desk') + (mini ? ' mini' : '')), f = el('iframe');
    f.setAttribute('sandbox', '');
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.setAttribute('title', title);
    if (mini) f.setAttribute('tabindex', '-1');
    f.setAttribute('srcdoc', html);
    box.append(f);
    return box;
  }
  const devices = value => jelly('기기 미리보기', HOME_DEVICES.map(([k, label]) => [label, k]), value, 'hp-device');

  function header(sc) {
    const busy = !!sc.busy || !!sc.doing;
    return top('hp-close', '홈페이지 제작', '', sc.stage !== 'ready' ? [] : [
      sc.view === 'start' && !sc.hasDrafts ? null : link(sc.view === 'start' ? '초안으로 돌아가기' : '참고 사이트와 목적 설정', 'hp-settings', '', false),
      sc.hasDrafts && sc.view !== 'start' ? btn(sc.doing === 'generate' ? '만드는 중' : '초안 2개 다시 만들기', 'hp-generate', '', 'oss-ghost', busy) : null]);
  }
  function steps(sc) {
    const ol = el('ol', 'hp-steps');
    ol.setAttribute('aria-label', '만드는 차례');
    for (const s of sc.steps) {
      const li = el('li'), b = btn('', 'hp-step', s.key, 'hp-step', s.off);
      if (s.now) b.setAttribute('aria-current', 'step');
      b.append(num(s.no, 'hp-no'), el('span', '', s.label)); li.append(b); ol.append(li);
    }
    return ol;
  }
  function field(label, name, value, { area = false, max, hint = '', locked = false }) {
    const w = el('div', 'oss-field'), id = 'hp-f-' + name, lab = el('label', '', label), n = el(area ? 'textarea' : 'input', area ? 'oss-ta' : 'fx-in');
    lab.htmlFor = id; n.id = id; n.dataset.fxF = name;
    if (area) n.rows = 2; else n.type = 'text';
    n.value = value; n.placeholder = hint; n.maxLength = max;
    if (locked) { n.readOnly = true; n.setAttribute('aria-readonly', 'true'); }
    w.append(lab, n);
    return w;
  }

  /* 1단계 */
  function start(sc) {
    const s = sc.start, out = [], busy = !!sc.busy || !!sc.doing, saving = sc.busy === 'about-save' || sc.busy === 'generate', adding = sc.busy === 'source-add';
    const tie = el('dl', 'hp-tie'), row = (k, ...v) => { const d = el('div'), dd = el('dd'); dd.append(...v); d.append(el('dt', '', k), dd); tie.append(d); };
    row('사업계획서', el('span', s.plan ? 'hp-gold' : '', s.plan ? '하는 일, 고객, 차별점을 자동으로 이어 씁니다' : '이어진 사업계획서가 없습니다'));
    if (s.brand) {
      const chips = el('span', 'hp-colors');
      for (const c of s.brand.colors) { const i = el('i'); i.style.setProperty('background', c); chips.append(i); }
      chips.setAttribute('aria-hidden', 'true');
      row('브랜드', el('span', 'hp-gold', `${s.brand.name}의 색과 슬로건을 이어 씁니다`), chips);
    } else row('브랜드', el('span', '', '브랜딩 시안을 먼저 고르면 색과 슬로건이 자동으로 이어집니다'));
    out.push(tie);

    const a = el('section', 'fx-panel'), form = el('div', 'hp-form'), ar = el('div', 'oss-row');
    form.append(field('목표', 'hp-goal', s.goal, { max: HOME_LIMIT.goal * 2, hint: '예: 공방 수업 예약을 늘리고 싶습니다', locked: saving }),
      field('원하는 구성', 'hp-pagesNote', s.pagesNote, { max: HOME_LIMIT.pagesNote * 2, hint: '예: 첫 화면, 수업 안내, 가격, 오시는 길', locked: saving }));
    ar.append(btn(sc.busy === 'about-save' ? '저장하는 중' : '목적 저장', 'hp-about-save', '', 'oss-ghost', busy));
    a.append(el('h3', 'fx-h', '어떤 홈페이지인가요'), jelly('사이트 성격', HOME_TYPES.map(([k, label]) => [label, k, null, sc.busy === 'generate']), s.siteType, 'hp-type'), form, ar);
    out.push(a);

    const b = el('section', 'fx-panel'), h = el('h3', 'fx-h hp-refh', '참고할 디자인'), packs = el('div', 'hp-packs');
    h.append(num(`${s.count} / ${HOME_LIMIT.selected}`, 'hp-count'));
    for (const p of s.presets) {
      const c = el('article', 'hp-pack' + (p.on ? ' on' : '')), ul = el('ul', 'hp-refs');
      for (const x of p.sources) ul.append(ref(x, busy));
      c.append(el('h4', 'hp-packname', p.name), el('p', 'hp-packdesc', p.description), ul, btn(p.on ? '고른 꾸러미' : '이 꾸러미 고르기', 'hp-pack', p.id, 'oss-ghost hp-packgo', busy || p.on));
      packs.append(c);
    }
    b.append(h, packs);
    if (s.own.length) {
      const ul = el('ul', 'hp-refs hp-own');
      for (const x of s.own) { const li = ref(x, busy), rm = btn('빼기', 'hp-source-remove', x.key, 'oss-link', busy); rm.setAttribute('aria-label', x.label + ' 빼기'); li.append(outLink(x.url, x.url, 'oss-link hp-url'), rm); ul.append(li); }
      b.append(ul);
    }
    const add = el('div', 'hp-add');
    add.append(field('직접 넣을 홈페이지 주소', 'hp-url', s.url, { max: 2048, hint: 'https://', locked: adding }), field('이름', 'hp-label', s.label, { max: HOME_LIMIT.label * 2, hint: '비워도 됩니다', locked: adding }), btn('참고 사이트 넣기', 'hp-source-add', '', 'oss-ghost', busy));
    b.append(add);
    out.push(b);

    if (s.failed.length) out.push(misses(s.failed));
    if (sc.doing === 'generate') out.push(el('p', 'fx-wait fx-breath', s.plainRun ? '입력하신 목적을 바탕으로 초안 2개를 만들고 있습니다.' : '고른 사이트를 하나씩 읽고 구성과 색의 쓰임을 정리해 초안 2개를 그립니다.'));
    const go = el('div', 'oss-row hp-go');
    go.append(btn(sc.doing === 'generate' ? '초안 2개 만드는 중' : '디자인 사이트 읽고 초안 2개 만들기', 'hp-generate', '', 'oss-pill', busy || !s.count));
    if (s.plain) go.append(btn('참고 사이트 없이 초안 2개 만들기', 'hp-generate-plain', '', 'oss-ghost', busy));
    out.push(go, liveSpot());
    return out;
  }
  function ref(x, busy) {
    const li = el('li'), b = btn('', 'hp-ref', x.key, 'hp-ref', busy);
    b.setAttribute('aria-pressed', String(x.on));
    b.append(el('span', 'hp-tick'), el('span', '', x.label));
    li.append(b);
    return li;
  }
  function misses(rows) {
    const ul = el('ul', 'hp-miss');
    for (const m of rows) ul.append(el('li', '', `${m.label}: ${m.why}`));
    return ul;
  }

  /* 2단계 */
  function info(d, concept = true) {
    const box = el('div', 'hp-info'), ul = el('ul', 'hp-strong'), dl = el('dl', 'hp-meta');
    for (const x of d.strengths) ul.append(el('li', '', x));
    if (d.layout) dl.append(el('dt', '', '배치'), el('dd', '', d.layout));
    if (d.inspired.length) dl.append(el('dt', '', '참고'), el('dd', '', d.inspired.join(', ')));
    dl.append(el('dt', '', '구성'), el('dd', '', d.sections.join(', ')));
    if (concept) box.append(el('p', 'hp-concept', d.concept));
    box.append(ul, dl);
    return box;
  }
  const pickBtn = (sc, d, cls) => btn(sc.busy === 'select' ? '여는 중' : `초안 ${d.id}로 계속 만들기`, 'hp-select', d.id, cls, !!sc.busy || !!sc.doing);
  function choose(sc) {
    const c = sc.choose, bar = el('div', 'hp-bar');
    bar.append(jelly('보기', [['나란히', ''], ['초안 A 크게', 'A'], ['초안 B 크게', 'B']], c.zoom || '', 'hp-zoom'));
    if (c.zoom) bar.append(devices(c.device));
    bar.append(el('span', 'oss-sp'), el('p', 'hp-crawl', c.line));
    const out = [bar];
    if (c.failed.length) out.push(misses(c.failed));
    const big = c.zoom && c.drafts.find(d => d.id === c.zoom);
    if (big) {
      const stage = el('div', 'hp-stage'), foot = el('div', 'oss-row hp-go');
      stage.append(preview(big.html, `초안 ${big.id} ${big.name} 미리보기`, c.device));
      foot.append(pickBtn(sc, big, 'oss-pill'));
      const h = el('h3', 'hp-dname'); h.append(el('span', 'hp-gold', `초안 ${big.id}`), el('span', '', big.name));
      return [...out, h, stage, info(big), foot, liveSpot()];
    }
    const grid = el('div', 'hp-compare');
    for (const d of c.drafts) {
      const card = el('article', 'hp-draft'), h = el('h3', 'hp-dname'), shot = el('div', 'hp-shot'), open = btn('', 'hp-zoom', d.id, 'hp-open'), foot = el('div', 'oss-row hp-dfoot');
      card.setAttribute('aria-label', `초안 ${d.id} ${d.name}`);
      h.append(el('span', 'hp-gold', `초안 ${d.id}`), el('span', '', d.name));
      open.setAttribute('aria-label', `초안 ${d.id} 크게 보기`);
      open.append(el('span', '', '크게 보기'));
      shot.append(preview(d.html, `초안 ${d.id} ${d.name} 작은 미리보기`, 'desktop', { mini: true }), open);
      // 두 초안을 똑같이 보인다. 이미 고르던 초안이 있을 때만 그쪽이 흰 알약이다
      foot.append(pickBtn(sc, d, c.chosen === d.id ? 'oss-pill' : 'oss-ghost hp-pick'));
      if (c.chosen === d.id) foot.append(el('span', 'hp-gold hp-now', '지금 고치는 초안'));
      // 확정 단추가 첫 화면에 서도록 의도 두 줄 다음에 두고, 강점과 구성은 그 아래에 편다
      card.append(h, shot, el('p', 'hp-concept two', d.concept), foot, info(d, false)); grid.append(card);
    }
    return [...out, grid, liveSpot()];
  }

  /* 3단계 */
  function revise(sc) {
    const r = sc.revise, busy = !!sc.busy || !!sc.doing, bar = el('div', 'hp-bar'), sp = el('span', 'oss-sp');
    bar.append(devices(r.device), jelly('판 고르기', r.revisions.map(x => [`${x.n}판`, x.id, null, busy]), r.id, 'hp-revert'), sp);
    if (r.canSave) bar.append(btn('홈페이지 파일 저장', 'hp-export', '', 'oss-ghost', busy));
    // 넘길 글을 펼친 동안에는 숨긴다(고치던 글을 덮지 않게)
    if (!sc.handoff) bar.append(btn('개발부에 넘기기', 'hp-handoff', '', 'oss-ghost', busy));
    const stage = el('div', 'hp-stage work' + (r.locked ? ' wait' : '')), note = el('div', 'hp-change');
    stage.append(preview(r.html, `${r.name} ${r.n}판 미리보기`, r.device));
    note.append(num(`${r.n}판`, 'hp-gold'), el('span', '', r.summary || '고른 초안의 첫 판입니다.'));
    const out = [bar, stage, note];
    if (sc.handoff) return [...out, handoffPanel(K, sc, 'hp')];
    if (r.locked) out.push(el('p', 'fx-wait fx-breath', '말씀하신 곳을 고치고 있습니다. 다른 화면에 다녀와도 이어집니다.'));
    const box = el('section', 'hp-talk'), chips = el('div', 'hp-chips'), line = el('div', 'hp-line'), t = el('textarea', 'hp-ask');
    box.setAttribute('aria-label', '같이 계속 만들기');
    for (const c of HOME_CHIPS) { const b = el('button', 'hp-chip', c); b.type = 'button'; b.dataset.hpChip = ''; if (busy) b.disabled = true; chips.append(b); }
    t.dataset.fxF = 'hp-instruction'; t.rows = 1; t.maxLength = HOME_LIMIT.instruction * 2; t.value = r.request; t.placeholder = '예: 첫 화면에 예약 단추를 크게 넣어 주세요'; t.setAttribute('aria-label', '고치고 싶은 점');
    if (r.locked) { t.readOnly = true; t.setAttribute('aria-readonly', 'true'); }
    line.append(t, btn(r.locked ? '고치는 중' : '이대로 고쳐 보기', 'hp-revise', '', 'oss-pill', busy));
    box.append(chips, line);
    return [...out, liveSpot(), box];
  }
  function build(sc) {
    const parts = [header(sc), say(sc.say)];
    if (sc.stage !== 'ready') return [...parts, liveSpot()];
    parts.push(steps(sc));
    if (sc.error) { const e = el('p', 'hp-err', sc.error); e.setAttribute('role', 'note'); parts.push(e); }
    if (sc.view !== 'start' && sc.doing === 'generate') parts.push(el('p', 'fx-wait fx-breath', '새 초안 2개를 만들고 있습니다. 끝나면 초안 비교로 바로 갑니다.'));
    return [...parts, ...(sc.view === 'start' ? start(sc) : sc.view === 'choose' ? choose(sc) : revise(sc))];
  }
  return { render: sc => K.render(sc, build, 'fx hp'), focusHead: K.focusHead };
}
