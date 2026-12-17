/* 솔리오 「원클릭」 콕핏의 화면(2026-12-06 유호님 최종 지시, 시안 A 2열 콕핏 + 기존 솔리오 순흑 옵시디언 톤).
   장면은 solio-oneclick-hub.mjs의 buildOneclickCockpit이 짓고, 이 모듈은 그리기와 움직임만 맡는다.
   왼쪽: 스위스 계기판 같은 SVG 원형 게이지(가는 기준 원, 눈금 넷, 1.5px 트랙, 2.4px 진행 원호와 선두 빛점), 가운데 새틴 검정 솔리오 구와 점 눈,
         Inter Tight 가는 숫자 카운터, 큰 제목, 보조 한 줄, 단 하나의 아이보리 알약 단추와 조용한 한 줄.
   오른쪽: 1px 헤어라인으로만 나뉜 3~5줄. 점검실 원클릭(scene.kind checkup)은 PC, 백업, 구독과 정산, AI 도구, 최신 유지이고,
         사무실 원클릭(scene.kind office)은 그 계정이 볼 수 있는 사무실 영역이다. 줄을 누르면 그 방이 열린다.
   카드 상자, 색 배지 알약, 두꺼운 막대, 번지는 글로우는 쓰지 않는다. 움직임 줄이기면 모든 움직임이 즉시 정착한다.
   send({ act: 'sweep', kind })는 그 콕핏의 한 번에 점검(최신화), send({ act: 'run', run })는 컨트롤러의 oneclick-run으로 간다. 화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */

const NS = 'http://www.w3.org/2000/svg';
/* 계기판 그림의 좌표(viewBox 0 0 400 400). 트랙 반지름 166, 바깥 기준 원 190 */
export const DIAL = Object.freeze({ size: 400, c: 200, track: 166, ref: 190, tick: 7, sweepDeg: 34 });
const CIRC = 2 * Math.PI * DIAL.track;
/* 원호가 차오르는 시간(ms)과 완료 파동 */
export const COCKPIT_MOTION = Object.freeze({ fill: 900, pulse: 900, blink: 260 });
/* 점검 중인 줄을 향하는 눈의 자리(구 반지름에 대한 비). 첫 줄에서 끝 줄로 내려가며 오른쪽을 본다.
   줄 수가 3~5개로 바뀌므로 y는 첫 줄 -0.22에서 끝 줄 +0.24까지 줄 수에 맞춰 고르게 나눈다(설계 0절 P1-2). rows는 다섯 줄 판의 예전 이름이다 */
const EYE_Y = Object.freeze([-0.22, 0.24]);
export function eyeLookFor(index, total) {
  const n = Math.max(1, Math.floor(Number(total) || 1)), i = Math.max(0, Math.min(n - 1, Math.floor(Number(index) || 0)));
  const k = n === 1 ? 0.5 : i / (n - 1);
  const y = EYE_Y[0] + (EYE_Y[1] - EYE_Y[0]) * k;
  // 가운데 줄일수록 조금 더 오른쪽(줄 글 쪽)을 본다
  const x = 0.3 + 0.02 * (1 - Math.abs(2 * k - 1));
  return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
}
export const EYE_LOOK = Object.freeze({ idle: [0.06, 0.02], rows: Object.freeze([0, 1, 2, 3, 4].map(i => Object.freeze(eyeLookFor(i, 5)))), done: [0, 0] });

const easeOut = t => 1 - Math.pow(1 - t, 3);
function mk(doc, tag, cls, txt) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined && txt !== null) n.textContent = txt;
  return n;
}
function sv(doc, tag, attrs = {}) {
  const n = doc.createElementNS ? doc.createElementNS(NS, tag) : doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}
const setText = (n, t) => { if (n && n.textContent !== t) n.textContent = t; };
const setAttr = (n, k, v) => { if (n && n.getAttribute(k) !== v) n.setAttribute(k, v); };
/* 원 위의 점(12시가 0도, 시계 방향) */
export function dialPoint(deg, r = DIAL.track) {
  const a = (deg - 90) * Math.PI / 180;
  return { x: DIAL.c + r * Math.cos(a), y: DIAL.c + r * Math.sin(a) };
}
/* 0~1 진행을 원호의 dashoffset으로 */
export const dialOffset = p => CIRC * (1 - Math.max(0, Math.min(1, p)));
function arcPath(fromDeg, toDeg, r = DIAL.track) {
  const a = dialPoint(fromDeg, r), b = dialPoint(toDeg, r), large = toDeg - fromDeg > 180 ? 1 : 0;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

export function createOneclickCockpitView(host, send, doc, { reduced = () => false } = {}) {
  if (!host || !doc) return { render() {}, focusHead() {}, dispose() {} };
  const win = doc.defaultView || globalThis;
  host.replaceChildren();
  const ck = mk(doc, 'div', 'ck');
  ck.dataset.ck = '';

  /* ── 왼쪽 무대 ── */
  const stage = mk(doc, 'section', 'ck-stage');
  stage.setAttribute('aria-labelledby', 'orb-oc-title');
  const dial = mk(doc, 'div', 'ck-dial');
  dial.dataset.ckDial = '';
  const svg = sv(doc, 'svg', { class: 'ck-svg', viewBox: `0 0 ${DIAL.size} ${DIAL.size}`, 'aria-hidden': 'true', focusable: 'false' });
  const defs = sv(doc, 'defs');
  const grad = sv(doc, 'linearGradient', { id: 'ck-arc-grad', x1: '0', y1: '0', x2: '1', y2: '1' });
  grad.append(sv(doc, 'stop', { offset: '0', 'stop-color': '#F3F1EC', 'stop-opacity': '0.42' }), sv(doc, 'stop', { offset: '1', 'stop-color': '#FFFFFF', 'stop-opacity': '1' }));
  const sgrad = sv(doc, 'linearGradient', { id: 'ck-sweep-grad', gradientUnits: 'userSpaceOnUse', x1: String(dialPoint(-DIAL.sweepDeg).x), y1: String(dialPoint(-DIAL.sweepDeg).y), x2: String(dialPoint(0).x), y2: String(dialPoint(0).y) });
  sgrad.append(sv(doc, 'stop', { offset: '0', 'stop-color': '#F3F1EC', 'stop-opacity': '0' }), sv(doc, 'stop', { offset: '1', 'stop-color': '#FFFFFF', 'stop-opacity': '1' }));
  defs.append(grad, sgrad);
  const ref = sv(doc, 'circle', { class: 'ck-ref', cx: DIAL.c, cy: DIAL.c, r: DIAL.ref });
  const ticks = sv(doc, 'g', { class: 'ck-ticks' });
  for (const deg of [0, 90, 180, 270]) {
    const a = dialPoint(deg, DIAL.ref), b = dialPoint(deg, DIAL.ref - DIAL.tick);
    ticks.append(sv(doc, 'line', { x1: a.x.toFixed(2), y1: a.y.toFixed(2), x2: b.x.toFixed(2), y2: b.y.toFixed(2) }));
  }
  const track = sv(doc, 'circle', { class: 'ck-track', cx: DIAL.c, cy: DIAL.c, r: DIAL.track });
  const arc = sv(doc, 'circle', { class: 'ck-arc', cx: DIAL.c, cy: DIAL.c, r: DIAL.track, transform: `rotate(-90 ${DIAL.c} ${DIAL.c})`, 'stroke-dasharray': CIRC.toFixed(2), 'stroke-dashoffset': CIRC.toFixed(2) });
  const sweepG = sv(doc, 'g', { class: 'ck-sweep' });
  sweepG.append(sv(doc, 'path', { d: arcPath(-DIAL.sweepDeg, 0) }));
  const pulse = sv(doc, 'circle', { class: 'ck-pulse', cx: DIAL.c, cy: DIAL.c, r: DIAL.track });
  const head = sv(doc, 'circle', { class: 'ck-head', cx: DIAL.c, cy: DIAL.c - DIAL.track, r: '2.4' });
  svg.append(defs, ref, ticks, track, arc, sweepG, pulse, head);
  const orb = mk(doc, 'div', 'ck-orb');
  orb.dataset.ckOrb = '';
  orb.setAttribute('aria-hidden', 'true');
  const eyes = mk(doc, 'span', 'ck-eyes');
  eyes.append(mk(doc, 'i', 'ck-eye'), mk(doc, 'i', 'ck-eye'));
  orb.append(eyes);
  const read = mk(doc, 'div', 'ck-read');
  const pct = mk(doc, 'p', 'ck-pct');
  pct.dataset.ckPct = '';
  const pctN = mk(doc, 'span', 'ck-pct-n', '0'), pctU = mk(doc, 'span', 'ck-pct-u', '%');
  pct.append(pctN, pctU);
  const stageWord = mk(doc, 'p', 'ck-stage-w');
  stageWord.dataset.ckStage = '';
  read.append(pct, stageWord);
  dial.append(svg, orb, read);
  dial.setAttribute('role', 'img');

  const copy = mk(doc, 'div', 'ck-copy');
  const title = mk(doc, 'h1', 'ck-title');
  title.id = 'orb-oc-title';
  title.tabIndex = -1;
  title.dataset.ocTitle = '';
  const lead = mk(doc, 'p', 'ck-lead');
  const cta = mk(doc, 'button', 'ck-cta');
  cta.type = 'button';
  cta.dataset.ckRun = '';
  const ctaFill = mk(doc, 'span', 'ck-cta-fill');
  ctaFill.setAttribute('aria-hidden', 'true');
  const ctaText = mk(doc, 'span', 'ck-cta-t');
  cta.append(ctaFill, ctaText);
  const foot = mk(doc, 'p', 'ck-foot');
  foot.setAttribute('role', 'status');
  foot.setAttribute('aria-live', 'polite');
  const footText = mk(doc, 'span', 'ck-foot-t');
  foot.append(footText);
  copy.append(title, lead, cta, foot);
  stage.append(dial, copy);

  /* ── 오른쪽 네 영역 ── */
  const areas = mk(doc, 'section', 'ck-areas');
  areas.setAttribute('aria-labelledby', 'orb-ck-areas-h');
  const areasH = mk(doc, 'header', 'ck-areas-h');
  const areasT = mk(doc, 'h2', '', '함께 점검하는 영역');
  areasT.id = 'orb-ck-areas-h';
  areasH.append(areasT, mk(doc, 'span', '', '눌러서 자세히 보기'));
  const list = mk(doc, 'ol', 'ck-rows');
  list.dataset.ckRows = '';
  const links = mk(doc, 'p', 'ck-links');
  links.dataset.ckLinks = '';
  areas.append(areasH, list, links);
  ck.append(stage, areas);
  host.append(ck);

  let scene = null, rowsKey = '', linksKey = '', shownP = 0, targetP = 0, raf = 0, animFrom = 0, animStart = 0, lastPhase = null, blinkTimer = 0, lastKind = null;
  const runs = new Map();
  const motionOff = () => { try { return reduced() === true; } catch { return false; } };

  /* 원호 · 선두 빛점 · 스윕 · 숫자를 shownP(0~1)에 맞춘다 */
  function paintDial(p) {
    setAttr(arc, 'stroke-dashoffset', dialOffset(p).toFixed(2));
    const deg = 360 * p, at = dialPoint(deg);
    setAttr(head, 'cx', at.x.toFixed(2));
    setAttr(head, 'cy', at.y.toFixed(2));
    setAttr(sweepG, 'transform', `rotate(${deg.toFixed(2)} ${DIAL.c} ${DIAL.c})`);
    head.classList.toggle('on', p > 0.001);
    arc.classList.toggle('on', p > 0.001);
    setText(pctN, String(Math.round(p * 100)));
  }
  function tick(t) {
    raf = 0;
    const k = Math.min(1, (t - animStart) / COCKPIT_MOTION.fill);
    shownP = animFrom + (targetP - animFrom) * easeOut(k);
    paintDial(shownP);
    if (k < 1) raf = win.requestAnimationFrame?.(tick) || 0;
  }
  /* 창이 가려져 화면 프레임이 멈추면(최소화, 숨은 창) 원호가 중간에 멈추지 않게 차오름이 끝날 때 마지막 값으로 정착한다 */
  let settleTimer = 0;
  function settleLater() {
    if (settleTimer) win.clearTimeout?.(settleTimer);
    settleTimer = win.setTimeout?.(() => { settleTimer = 0; if (raf) { win.cancelAnimationFrame?.(raf); raf = 0; } if (shownP !== targetP) { shownP = targetP; paintDial(shownP); } }, COCKPIT_MOTION.fill + 120) || 0;
  }
  function moveTo(p) {
    targetP = p;
    if (raf) { win.cancelAnimationFrame?.(raf); raf = 0; }
    if (motionOff() || typeof win.requestAnimationFrame !== 'function' || Math.abs(p - shownP) < 0.0005) { shownP = p; paintDial(p); return; }
    animFrom = shownP;
    animStart = win.performance?.now?.() ?? Date.now();
    raf = win.requestAnimationFrame(tick);
    settleLater();
  }
  /* 완료 순간 한 번: 링에서 얇은 은빛 파동이 퍼지고, 구가 한 번 깜빡인다 */
  function celebrate() {
    if (motionOff()) return;
    try { pulse.animate?.([{ opacity: 0.5, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.085)' }], { duration: COCKPIT_MOTION.pulse, easing: 'cubic-bezier(.16,1,.3,1)' }); } catch { /* 움직임 없이 정착한다 */ }
    orb.classList.add('blink');
    if (blinkTimer) win.clearTimeout?.(blinkTimer);
    blinkTimer = win.setTimeout?.(() => { blinkTimer = 0; orb.classList.remove('blink'); }, COCKPIT_MOTION.blink + 40) || 0;
  }
  /* 지금 도는 줄의 순번. 배열 순번이 아니라 stepKey로 찾는다(설계 0절 P1-2) */
  const nowIndex = sc => (sc.phase === 'running' && sc.stepKey ? (sc.rows || []).findIndex(r => r.key === sc.stepKey) : -1);
  function look(sc) {
    const i = nowIndex(sc);
    const [x, y] = i >= 0 ? eyeLookFor(i, sc.rows.length) : sc.phase === 'done' ? EYE_LOOK.done : EYE_LOOK.idle;
    orb.style.setProperty('--ex', String(x));
    orb.style.setProperty('--ey', String(y));
  }

  function gaugeNode(g, row) {
    if (!g) return null;
    if (g.kind === 'line') {
      const box = mk(doc, 'span', 'ck-gauge');
      const line = mk(doc, 'span', 'oc-line-gauge');
      const fill = mk(doc, 'i', 'fill');
      fill.style.width = Math.max(0, Math.min(100, g.pct)) + '%';
      line.append(fill);
      if (typeof g.mark === 'number') { const m = mk(doc, 'i', 'tick'); m.style.left = Math.max(0, Math.min(100, g.mark)) + '%'; line.append(m); }
      box.append(line, mk(doc, 'em', 'ck-gauge-l', g.label || ''));
      box.setAttribute('aria-hidden', 'true');
      return box;
    }
    if (g.kind === 'bars') {
      const box = mk(doc, 'span', 'ck-bars');
      box.setAttribute('aria-hidden', 'true');
      for (const it of g.items || []) {
        const one = mk(doc, 'span', 'ck-bar' + (it.relogin ? ' fix' : it.low ? ' low' : ''));
        const line = mk(doc, 'span', 'oc-line-gauge');
        const fill = mk(doc, 'i', 'fill');
        fill.style.width = (typeof it.pct === 'number' ? Math.max(0, Math.min(100, it.pct)) : 0) + '%';
        line.append(fill);
        one.append(mk(doc, 'em', 'ck-bar-n', it.name), line, mk(doc, 'b', 'ck-bar-v', it.relogin ? '재로그인' : it.credit ? (typeof it.credits === 'number' ? `${Math.max(0, Math.round(it.credits)).toLocaleString('ko-KR')} 크레딧` : '크레딧 부족') : typeof it.pct === 'number' ? `${it.multiLow ? '최저 ' : ''}${Math.round(it.pct)}%` : '확인 전'));
        box.append(one);
      }
      return box;
    }
    return null;
  }
  function paintRows(rows, nowKey) {
    // 누를 대상(r.open)의 내용 전체를 열쇠에 넣는다. 부서만 바뀐 줄도 다시 그린다(GPT 검수 GA7)
    const key = JSON.stringify(rows.map(r => [r.key, r.no, r.title, r.tone, r.word, r.value, r.unit, r.line, r.gauge, r.open || null, r.checked, r.aria]));
    // 같은 판이어도 누를 대상은 늘 이번 장면의 것으로 맞춘다
    runs.clear();
    for (const r of rows) if (r.open) runs.set(r.key, r.open);
    if (key !== rowsKey) {
      const fa = doc.activeElement, had = fa && list.contains(fa) ? fa.dataset.ckOpen : null;
      rowsKey = key;
      list.replaceChildren(...rows.map(r => {
        const li = mk(doc, 'li', 'ck-li');
        const b = mk(doc, 'button', 'ck-row');
        b.type = 'button';
        b.dataset.ckOpen = r.key;
        b.dataset.tone = r.tone;
        if (!r.open) b.setAttribute('aria-disabled', 'true');
        const no = mk(doc, 'span', 'ck-no', r.no);
        const mid = mk(doc, 'span', 'ck-mid');
        mid.append(mk(doc, 'span', 'ck-t', r.title), mk(doc, 'span', 'ck-line', r.line));
        const g = gaugeNode(r.gauge, r);
        if (g) mid.append(g);
        const end = mk(doc, 'span', 'ck-end');
        const val = mk(doc, 'span', 'ck-val');
        if (r.value) { val.append(mk(doc, 'b', '', r.value)); if (r.unit) val.append(mk(doc, 'small', '', r.unit)); }
        const word = mk(doc, 'span', 'ck-word', r.word);
        end.append(val, word);
        const chev = mk(doc, 'span', 'ck-chev', '›');
        chev.setAttribute('aria-hidden', 'true');
        b.append(no, mid, end, chev);
        b.setAttribute('aria-label', r.aria || r.title);
        li.append(b);
        return li;
      }));
      if (had) list.querySelector(`[data-ck-open="${had}"]`)?.focus?.({ preventScroll: true });
    }
    for (const b of list.querySelectorAll('[data-ck-open]')) b.classList.toggle('now', !!nowKey && nowKey === b.dataset.ckOpen);
  }
  function paintLinks(items) {
    const key = JSON.stringify(items.map(i => [i.key, i.label, i.kbd || '']));
    if (key === linksKey) return;
    linksKey = key;
    links.replaceChildren(...items.map(i => {
      const b = mk(doc, 'button', 'ck-link');
      b.type = 'button';
      b.dataset.ckLink = i.key;
      b.append(mk(doc, 'span', '', i.label));
      if (i.kbd) b.append(mk(doc, 'kbd', '', i.kbd));
      return b;
    }));
    links.hidden = items.length === 0;
  }

  const onClick = event => {
    const t = event.target;
    if (t?.closest?.('[data-ck-run]') && host.contains(t)) {
      event.preventDefault(); event.stopPropagation();
      if (cta.getAttribute('aria-disabled') === 'true') return;
      send({ act: 'sweep', kind: scene?.kind === 'office' ? 'office' : 'checkup' });
      return;
    }
    const row = t?.closest?.('[data-ck-open]');
    if (row && host.contains(row)) {
      event.preventDefault(); event.stopPropagation();
      const run = runs.get(row.dataset.ckOpen);
      if (run) send({ act: 'run', run });
      return;
    }
    const link = t?.closest?.('[data-ck-link]');
    if (link && host.contains(link)) {
      event.preventDefault(); event.stopPropagation();
      // 링크 목록은 다시 그릴 때 runs를 비우므로 같은 판에서 다시 찾는다
      const it = (scene?.links || []).find(i => i.key === link.dataset.ckLink);
      if (it) send({ act: 'run', run: it.run });
    }
  };
  const onKey = event => {
    if (event.isComposing) return;
    const items = [...list.querySelectorAll('[data-ck-open]')];
    const i = items.indexOf(event.target);
    if (i < 0 || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    const j = Math.max(0, Math.min(items.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1)));
    items[j]?.focus?.();
  };
  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKey);

  return {
    render(next) {
      scene = next && next.visible ? next : null;
      if (!scene) {
        // 숨는 동안 움직임을 멈춘다. 다시 서면 지금 값에서 시작한다
        if (raf) { win.cancelAnimationFrame?.(raf); raf = 0; shownP = targetP; paintDial(shownP); }
        lastPhase = null;
        return;
      }
      ck.dataset.phase = scene.phase;
      const kind = scene.kind === 'office' ? 'office' : 'checkup';
      ck.dataset.kind = kind;
      // 두 콕핏 모두 같은 제목을 쓴다(유호님 요청과 설계 머리말, GPT 검수 GA14)
      setText(areasT, '함께 점검하는 영역');
      // 다른 콕핏으로 바뀌면 원호를 그 콕핏의 진행에서 바로 시작한다. 앞 콕핏의 값에서 거꾸로 내려가는 움직임을 그리지 않는다
      if (lastKind !== null && lastKind !== kind) {
        if (raf) { win.cancelAnimationFrame?.(raf); raf = 0; }
        shownP = scene.progress; targetP = scene.progress; paintDial(shownP); lastPhase = scene.phase;
      }
      lastKind = kind;
      setText(title, scene.headline);
      setText(lead, scene.lead);
      setText(stageWord, scene.stage);
      setText(ctaText, scene.cta.label);
      setAttr(cta, 'aria-disabled', scene.cta.disabled ? 'true' : 'false');
      cta.classList.toggle('busy', !!scene.cta.busy);
      ctaFill.style.transform = `scaleX(${scene.cta.busy ? Math.max(0.02, scene.progress) : 0})`;
      // 조용한 한 줄은 앞 문장이 있다가 바뀔 때만 위로 살짝 떠오른다. 첫 렌더(빈 글자에서 첫 문장)는 흐리게 시작하지 않고 바로 보인다(F5)
      if (footText.textContent !== scene.foot) {
        const hadText = Boolean(footText.textContent);
        footText.textContent = scene.foot;
        if (!hadText) footText.style.opacity = '1';
        if (hadText && !motionOff()) { try { footText.animate?.([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' }); } catch { /* 그대로 둔다 */ } }
      }
      setAttr(dial, 'aria-label', `${scene.stage}, ${scene.percent}%`);
      look(scene);
      paintRows(scene.rows, nowIndex(scene) >= 0 ? scene.stepKey : null);
      paintLinks(scene.links || []);
      const finished = lastPhase === 'running' && scene.phase === 'done';
      // 끝난 점검(100%)을 다시 시작하면 새 회차다. 원호를 거꾸로 내리지 않고 0에서 바로 다시 차오른다(GPT 검수 GA8)
      if (lastPhase !== 'running' && scene.phase === 'running' && scene.progress < shownP) {
        if (raf) { win.cancelAnimationFrame?.(raf); raf = 0; }
        shownP = 0; targetP = 0; paintDial(0);
      }
      lastPhase = scene.phase;
      moveTo(scene.progress);
      if (finished) celebrate();
    },
    focusHead() { try { title.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } },
    dispose() {
      if (raf) { win.cancelAnimationFrame?.(raf); raf = 0; }
      if (blinkTimer) { win.clearTimeout?.(blinkTimer); blinkTimer = 0; }
      if (settleTimer) { win.clearTimeout?.(settleTimer); settleTimer = 0; }
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKey);
    },
  };
}
