/* 기획부 「시장 수요 조사관」 작업 화면 그리기(검정 방 정본, 화면 연결 12-03).
   짜임: 위 줄(← 사무실, 시장 수요 조사관, 조사한 날), 사업계획서 연동 줄, 나라 고르기, 나라별 결과 표.
   꽉 찬 흰 주 행동 단추는 옆 칸의 「지금 조사」 하나뿐이다(위 줄에 겹치는 단추를 두지 않는다). 조사 연결이 준비되지 않았으면 단추 대신 준비 안내를 둔다.
   표의 줄은 지표 · 큰 숫자(Inter Tight) · 기준 연도 · 원문/추정 · 변화다. 추정 줄을 누르면 산식과 피연산자 원문 주소가 펼쳐진다.
   읽지 못한 페이지는 「미확인」과 까닭만 쓴다. 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';

export function createMarketDemandView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc);
  const { el, btn, num, jelly, say, top, link, liveSpot } = K;
  const stamp = t => { const d = new Date(t); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  function header(sc) {
    const t = top('mkt-close', '시장 수요 조사관', '', []);
    if (sc.at) { const w = t.querySelector('.oss-who'); w?.append(doc.createTextNode(' '), num(stamp(sc.at) + ' 조사', 'mkt-when')); }
    return t;
  }
  function planBanner(sc) {
    const box = el('div', 'mkt-plan');
    if (sc.plan.ready) {
      const dl = el('dl', 'oss-facts');
      dl.append(el('dt', '', '업종'), el('dd', '', sc.plan.industries.join(', ')), el('dt', '', '목표 고객'), el('dd', '', sc.plan.targets.join(', ')));
      box.append(el('p', 'oss-note', '사업계획서에서 읽은 조사 범위입니다.'), dl);
    } else {
      box.append(el('p', 'oss-note', '사업계획서에서 업종이나 목표 고객을 찾지 못했습니다. 계획서에 두 가지를 적어 넣으면 그 범위로 조사합니다.'));
      // 내 가게의 AI 심사(사업계획서 방)는 솔리오가 연다(data-orb-act)
      const go = link('AI 심사 열기', 'mkt-plan-go'); go.dataset.orbAct = 'room-go'; go.dataset.orbArg = 'bizplan';
      box.append(go);
    }
    return box;
  }
  function picker(sc, { broken = false } = {}) {
    const box = el('div', 'mkt-pick');
    const h = el('h3', 'fx-h', '나라 고르기 '); h.append(num(`${sc.picked}/5`, 'mkt-count')); box.append(h);
    box.append(jelly('조사할 나라', sc.countries.map(c => [c.name, c.code]), new Set(sc.countries.filter(c => c.on).map(c => c.code)), 'mkt-country', { many: true }));
    // 조사 연결이 없으면 누를 수 없는 단추를 세우지 않고, 지금 상태를 그대로 말한다
    if (!sc.ready) { box.append(el('p', 'fx-wait mkt-ready', '숫자를 가져올 공개 통계 연결을 준비하고 있습니다. 고른 나라는 바로 저장해 두었다가 연결되면 조사합니다.')); return box; }
    // 손상 화면의 조사 단추는 위의 「손상 기록 두고 다시 조사」 하나다
    if (broken) { box.append(el('p', 'oss-note', '다시 조사할 나라를 고르세요. 저장된 나라가 없어도 여기서 고를 수 있습니다.')); return box; }
    box.append(el('p', 'oss-note', '고른 나라는 조사할 때 저장합니다. 유료나 로그인이 필요한 페이지는 읽지 않고 미확인으로 남깁니다.'));
    const row = el('div', 'oss-row'); row.append(btn('지금 조사', 'mkt-run', '', 'oss-pill', !sc.canRun)); box.append(row);
    // 조사가 끝났다는 글은 누른 단추 바로 아래에 둔다(방의 liveAt). 맨 위 글자리에 서면 단추가 한 줄 밀린다. 손상 화면의 다시 조사도 같다(build)
    // 「손상 기록 두고 다시 조사」가 성공해 손상 화면이 걷히면 그 단추가 없으니, 같은 조사 단추인 이 단추 아래에 둔다(Fable F4)
    if (sc.liveAt === 'mkt-run' || sc.liveAt === 'mkt-run-recover') box.append(liveSpot(true));
    return box;
  }
  let gapsReady = false, busy = false, nearAt = '';
  // 출처 열기의 결과는 그 지표 줄 안에 줄 전체 폭으로 둔다(계획서 출처 칸 줄과 같은 자리). 산식 원문이면 산식 아래다.
  // 글 모양은 다른 화면의 결과 글과 같게 두어, 열지 못한 까닭이 흐린 보조 안내처럼 묻히지 않는다(Fable 다시 검수 FA2)
  const near = (li, r) => {
    if (!nearAt || (nearAt !== r.key && !nearAt.startsWith(r.key + '#'))) return;
    const p = liveSpot(true); p.style.setProperty('grid-column', '1 / -1'); li.append(p);
  };
  // 출처 페이지는 링크가 아니라 단추다. 앱 창은 SYNK 주소만 열어, 본체가 세계은행 지표 페이지인지 보고 기본 브라우저로 연다
  const source = arg => link('출처 페이지 열기', 'mkt-src', arg, busy);
  function rowOf(r) {
    const li = el('li', 'mkt-row ' + r.status);
    const kind = el('span', 'mkt-kind', r.kind);
    if (r.status !== 'accepted') {
      li.append(kind, el('span', 'mkt-miss', r.tag), el('span', 'mkt-why', r.reason));
      if (r.year) li.append(num(r.year + '년', 'mkt-year'));
      if (r.canOpen) li.append(source(r.key));
      near(li, r);
      return li;
    }
    const value = el('span', 'mkt-val'); value.append(num(r.value, 'mkt-big'), el('span', 'mkt-unit', r.unit));
    const tag = el('span', 'mkt-tag ' + (r.estimate ? 'est' : 'src'), r.tag);
    li.append(kind, value, num(r.year + '년', 'mkt-year'), tag);
    if (r.delta) li.append(num(r.delta, 'mkt-delta'));
    const acts = el('span', 'mkt-acts');
    if (r.estimate) { const b = btn(r.open ? '산식 접기' : '산식 보기', 'mkt-open', r.key, 'oss-link'); b.setAttribute('aria-expanded', String(r.open)); acts.append(b); }
    else if (r.canOpen) acts.append(source(r.key));
    // 계획서에 빈 출처 칸이 있을 때만 대조 단추를 둔다. 없으면 그 상태를 글로 둔다
    if (gapsReady) acts.append(btn('계획서 출처 칸 확인', 'mkt-gap', r.key, 'oss-link'));
    li.append(acts);
    if (r.estimate && r.open) {
      const f = el('div', 'mkt-formula');
      f.append(el('p', 'mkt-calc fx-num', r.formula));
      const ul = el('ul');
      r.operands.forEach((o, i) => { const x = el('li'); x.append(num(`${o.year}년 ${o.value}${o.unit}`)); if (o.canOpen) x.append(source(r.key + '#' + i)); ul.append(x); });
      f.append(ul);
      li.append(f);
    }
    near(li, r);
    if (r.gap) li.append(el('p', 'mkt-gapline' + (r.gap.ok ? '' : ' off'), r.gap.ok ? `계획서 출처 칸에 붙일 수 있습니다. ${r.gap.quote}` : r.gap.none ? '계획서에 출처를 붙일 빈칸이 없습니다.' : '이 수치는 계획서 출처 칸에 그대로 붙일 수 없습니다.'));
    return li;
  }
  function results(sc) {
    const out = el('div', 'mkt-results');
    gapsReady = !!sc.gapsReady; busy = !!sc.busy; nearAt = String(sc.liveAt || '');
    if (sc.diffLine) out.append(el('p', 'oss-note', sc.diffLine));
    if (!gapsReady) out.append(el('p', 'oss-note mkt-nogap', '계획서에 출처를 붙일 빈칸이 없습니다. 계획서를 다시 지으면 이 숫자를 출처 칸과 대조할 수 있습니다.'));
    for (const g of sc.groups) {
      const sec = el('section', 'mkt-group'); sec.setAttribute('aria-label', g.name);
      sec.append(el('h3', 'mkt-country', g.name));
      const ul = el('ul', 'mkt-rows');
      for (const r of g.rows) ul.append(rowOf(r));
      if (!g.rows.length) ul.append(el('li', 'fx-empty', '이 나라에서는 자료를 찾지 못했습니다.'));
      sec.append(ul);
      out.append(sec);
    }
    return out;
  }
  function broken(sc) {
    const row = el('div', 'oss-row');
    row.append(btn('새로 시작', 'mkt-recover', '', 'oss-pill', !!sc.busy));
    if (sc.ready) row.append(btn('손상 기록 두고 다시 조사', 'mkt-run-recover', '', 'oss-ghost', !sc.canRun));
    return row;
  }
  function build(sc) {
    const parts = [header(sc), say(sc.say), liveSpot()];
    if (sc.stage === 'loading' || sc.stage === 'error') return parts;
    if (sc.stage === 'run') { const p = el('p', 'fx-wait fx-breath', '나라마다 시장 규모와 성장률, 수요를 차례로 읽고 있습니다.'); return [...parts, p]; }
    // 손상 화면에서도 나라 고르기를 열어 둔다. 저장된 나라가 없어도 새로 시작하거나 다시 조사할 수 있다(R2B2-P2-1)
    if (sc.stage === 'broken') return [...parts, broken(sc), sc.liveAt === 'mkt-run-recover' ? liveSpot(true) : null, ...(sc.ready ? [] : [el('p', 'fx-wait mkt-ready', '숫자를 가져올 공개 통계 연결을 준비하고 있습니다. 새로 시작은 지금도 할 수 있습니다.')]), planBanner(sc), picker(sc, { broken: true })];
    const grid = el('div', 'mkt-layout');
    const side = el('div', 'oss-side'); side.append(planBanner(sc), picker(sc));
    grid.append(sc.stage === 'result' ? results(sc) : el('div', 'mkt-results fx-empty', '조사하면 나라별로 원문 숫자와 추정을 나누어 여기에 둡니다.'), side);
    return [...parts, grid];
  }
  return { render: sc => K.render(sc, build, 'fx mkt'), focusHead: K.focusHead };
}
