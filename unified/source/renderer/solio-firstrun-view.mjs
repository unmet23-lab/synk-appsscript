/* 솔리오 「처음 안내」 카드의 화면(장면은 solio-firstrun.mjs, 겉은 solio-firstrun.css).
   첫 화면 카드 더미(orb-face-view.mjs의 「한 번에 처리」) 맨 앞에 앞 카드 대신 선다. 로비(라이트 또는 다크) 위의 카드 한 장, 꽉 찬 단추 하나다.
   단추는 data-orb-act="firstrun"과 낱말(data-orb-arg)만 넘기고, 누름은 얼굴 화면의 클릭 한 곳이 컨트롤러로 보낸다.
   끌어 놓은 계획서 파일만 onDrop으로 넘긴다(경로는 preload가 그 파일에서 읽는다, solio-bizplan-view.mjs와 같다).
   고르는 줄은 젤리 알약이다: 회색 홈 하나 안에 고른 칸만 흰 알약이고, 고르면 앞쪽 끝이 먼저 닿으며 옮겨 간다(유호님 11-27). 움직임을 줄이면 바로 옮긴다 */

function h(doc, tag, attrs = {}, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
  return el;
}
const act = (doc, id, label, cls, extra = {}) => h(doc, 'button', { type: 'button', class: cls, 'data-orb-act': 'firstrun', 'data-orb-arg': id, ...extra }, label);

/* 저장하는 동안 눌러도 듣지 않는 단추는 눌리지 않게 잠근다 */
const lock = on => (on ? { disabled: true, 'aria-disabled': 'true' } : {});

function pickOf(doc, p, saving = false) {
  const on = p.options.find(o => o.on) || p.options[0];
  return h(doc, 'div', { class: 'fr-pick', role: 'radiogroup', 'aria-label': p.label, 'data-fr-pick': p.label },
    h(doc, 'span', { class: 'fr-jelly', 'aria-hidden': 'true' }),
    ...p.options.map(o => h(doc, 'button', { type: 'button', role: 'radio', 'aria-checked': String(o === on), tabindex: o === on ? '0' : '-1', 'data-orb-act': 'firstrun', 'data-orb-arg': o.id, ...lock(saving) },
      o.label, o.rec ? [' ', h(doc, 'small', {}, '추천')] : null)));
}

/* 사업계획서를 놓는 자리(12-06, 카본 맹검 K47). 점선 상자 하나에 파일 그림, 한 줄 안내, 「파일 고르기」가 같이 선다. 끌어 올리면 카드의 dragging이 상자를 또렷하게 한다 */
/* 받는 형식은 사업계획서 판별기(desktop/src/office-feature-bizplan.cjs PLAN_EXTENSIONS)와 같다. 옛 워드(.doc)는 받지 않으므로 「워드」라고 넓게 말하지 않는다(GPT 검수 GA5) */
export const FIRSTRUN_DROP = Object.freeze({ say: '계획서 파일을 여기에 끌어다 놓으세요', kinds: 'HWP, HWPX, DOCX, PDF 파일을 읽습니다' });
function stepOf(doc, s, saving = false) {
  // 단추 이름이 이미 단계 이름으로 시작하면(「사업계획서 열기」) 겹쳐 읽지 않는다(검수 A6). 읽는 동안은 자리와 초점을 지키고 누름만 막는다
  const link = s.act ? act(doc, s.act.id, s.act.label, 'fr-link', { 'aria-label': s.act.label.startsWith(s.name) ? s.act.label : s.name + ' ' + s.act.label, 'aria-disabled': s.act.off ? 'true' : null }) : null;
  const drop = s.id === 'plan' && !!s.drop;
  return h(doc, 'li', { class: 'fr-step' + (s.img ? ' has-img' : '') + (drop ? ' has-drop' : '') + (s.busy ? ' busy' : ''), 'data-step': s.id },
    h(doc, 'span', { class: 'fr-no', 'aria-hidden': 'true' }, s.no),
    h(doc, 'div', { class: 'fr-body' },
      h(doc, 'p', { class: 'fr-name' }, s.name),
      h(doc, 'p', { class: 'fr-value' }, s.value),
      s.note ? h(doc, 'p', { class: 'fr-note' }, s.note) : null,
      drop ? h(doc, 'div', { class: 'fr-drop', 'data-fr-drop': '' },
        h(doc, 'span', { class: 'fr-drop-ic', 'aria-hidden': 'true' }),
        h(doc, 'p', { class: 'fr-drop-t' }, FIRSTRUN_DROP.say, h(doc, 'span', {}, FIRSTRUN_DROP.kinds)),
        link) : null,
      s.pick ? pickOf(doc, s.pick, saving) : null),
    s.img ? h(doc, 'img', { class: 'fr-img', src: s.img.src, alt: s.img.alt, width: '120', height: '80', decoding: 'async', draggable: 'false' }) : null,
    drop ? null : link);
}

/* 장면 한 장을 그릴 마디들. 맨 위 문장(낭독기가 먼저 읽는다) → 단계 → 「이대로 시작」 · 「바꾸기」와 작은 글.
   마치는 줄은 카드 아래 끝에 붙어 있다가, 창이 낮아 카드가 길면 창 아래에 남는다(solio-firstrun.css의 sticky) */
export function firstrunNodes(doc, sc) {
  return [
    h(doc, 'p', { class: 'fr-meta' }, h(doc, 'b', {}, sc.meta), h(doc, 'span', {}, sc.tag), sc.close ? act(doc, sc.close.id, sc.close.label, 'fr-close', { 'aria-label': '처음 안내 ' + sc.close.label, ...lock(sc.saving) }) : null),
    h(doc, 'p', { class: 'say fr-say', id: 'orb-fr-say', tabindex: '-1', 'data-fr-head': '' }, h(doc, 'span', {}, sc.say), h(doc, 'span', { class: 'then' }, sc.then)),
    h(doc, 'ol', { class: 'fr-steps', 'aria-label': '처음 안내의 단계' }, ...sc.steps.map(s => stepOf(doc, s, !!sc.saving))),
    h(doc, 'div', { class: 'fr-acts' },
      h(doc, 'p', { class: 'fr-btns', role: 'group', 'aria-label': '처음 안내 마치기' },
        act(doc, sc.main.id, sc.main.label, 'todo-main fr-main', { 'data-fr-main': '', 'aria-describedby': 'orb-fr-say', 'aria-disabled': sc.main.off ? 'true' : null }),
        sc.change ? act(doc, sc.change.id, sc.change.label, 'todo-alt fr-change', { 'aria-expanded': String(!!sc.change.open), ...lock(sc.saving) }) : null),
      sc.error ? h(doc, 'p', { class: 'fr-err', role: 'alert' }, sc.error) : null,
      h(doc, 'p', { class: 'fr-fine' }, sc.fine)),
  ];
}

export function mountSolioFirstrun(host, { doc = host.ownerDocument || globalThis.document, onDrop = () => {}, reduced = () => false } = {}) {
  const win = doc.defaultView || globalThis;
  let key = '', sc = null, depth = 0;
  const jellyAt = new Map();
  /* 고른 칸 아래에 알약을 놓는다. 앞 자리가 있으면 앞쪽 끝이 먼저 닿으며 옮겨 간다(orb-face-view.mjs placeJelly와 같은 결) */
  function placeJellies() {
    for (const g of host.querySelectorAll('[data-fr-pick]')) {
      const j = g.querySelector('.fr-jelly'), b = g.querySelector('[aria-checked="true"]');
      if (!j || !b || !b.offsetWidth) continue;
      const to = { x: b.offsetLeft, w: b.offsetWidth }, from = jellyAt.get(g.dataset.frPick);
      j.style.transform = `translateX(${to.x}px)`; j.style.width = to.w + 'px';
      if (from && from.x !== to.x && !reduced() && typeof j.animate === 'function') {
        const r = to.x > from.x, L = (a, c, k) => a + (c - a) * k;
        const l = r ? L(from.x, to.x, 0.22) : L(from.x, to.x, 0.78), rr = r ? L(from.x + from.w, to.x + to.w, 0.78) : L(from.x + from.w, to.x + to.w, 0.22);
        try {
          j.animate([{ transform: `translateX(${from.x}px) scaleY(1)`, width: from.w + 'px' }, { transform: `translateX(${l}px) scaleY(.88)`, width: (rr - l) + 'px', offset: 0.45 },
            { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: 0.78 }, { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
        } catch { /* 움직임 없이 옮긴다 */ }
      }
      jellyAt.set(g.dataset.frPick, to);
    }
  }
  function render(next) {
    sc = next || null;
    if (host.hidden !== !sc) host.hidden = !sc;
    // 숨길 때는 그린 것을 그대로 둔다. 「자세히」로 연 판에서 돌아오면 같은 단추로 초점이 돌아온다(새로 그리면 그 단추가 사라진다)
    if (!sc) { jellyAt.clear(); host.classList.remove('dragging'); depth = 0; return false; }
    const k = JSON.stringify(sc);
    if (k === key) return true;
    key = k;
    // 다시 그려도 초점은 같은 단추(없어졌으면 맨 위 문장)에 둔다. 「바꾸기」를 누르면 그 단추가 「접기」로 남는다
    const a = doc.activeElement, inside = a && host.contains(a) ? (a.dataset?.orbArg || (a.hasAttribute?.('data-fr-head') ? '*head' : '')) : null;
    host.classList.toggle('changing', !!sc.change?.open);
    host.classList.toggle('saving', !!sc.saving);
    host.replaceChildren(...firstrunNodes(doc, sc));
    if (inside !== null) {
      const back = inside === '*head' ? null : [...host.querySelectorAll('[data-orb-arg]')].find(b => b.dataset.orbArg === inside);
      try { (back && !back.disabled ? back : host.querySelector('[data-fr-head]'))?.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
    }
    placeJellies();
    // 처음 그릴 때는 글꼴이 아직 자리를 잡지 않았을 수 있어 다음 장에서 한 번 더 놓는다
    win.requestAnimationFrame?.(() => { if (sc) for (const g of host.querySelectorAll('[data-fr-pick]')) jellyAt.delete(g.dataset.frPick); placeJellies(); });
    return true;
  }
  /* 젤리 알약 줄은 방향키로 옮긴다(라디오 묶음의 약속). 옮기면 바로 고른다 */
  const onKey = e => {
    const r = e.target?.closest?.('[role="radio"]');
    if (!r || !host.contains(r) || r.disabled || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const all = [...r.parentElement.querySelectorAll('[role="radio"]')], i = all.indexOf(r);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + all.length) % all.length;
    e.preventDefault();
    if (j !== i) { all[j].focus({ preventScroll: true }); all[j].click(); }
  };
  const files = e => Array.from(e.dataTransfer?.types || []).includes('Files');
  const onEnter = e => { if (!sc?.drop || !files(e)) return; e.preventDefault(); depth += 1; host.classList.add('dragging'); };
  const onOver = e => { if (!sc?.drop || !files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };
  const onLeave = e => { if (!files(e)) return; depth = Math.max(0, depth - 1); if (!depth) host.classList.remove('dragging'); };
  const onDropped = e => { if (!files(e)) return; e.preventDefault(); depth = 0; host.classList.remove('dragging'); if (sc?.drop && e.dataTransfer.files?.length) onDrop(e.dataTransfer.files); };
  host.addEventListener('keydown', onKey);
  host.addEventListener('dragenter', onEnter); host.addEventListener('dragover', onOver); host.addEventListener('dragleave', onLeave); host.addEventListener('drop', onDropped);
  return {
    render,
    shown: () => !host.hidden && !!sc,
    main: () => host.querySelector('[data-fr-main]'),
    head: () => host.querySelector('[data-fr-head]'),
    dispose() { host.removeEventListener('keydown', onKey); host.removeEventListener('dragenter', onEnter); host.removeEventListener('dragover', onOver); host.removeEventListener('dragleave', onLeave); host.removeEventListener('drop', onDropped); host.replaceChildren(); },
  };
}
