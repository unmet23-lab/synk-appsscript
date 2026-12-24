// 구 곁의 펼침과 다가가 머무는 판정.
// 조립: ../orb-face-view.mjs
import { fanR, HOME_R } from '../orb-stage.mjs';
import { isNode, NEAR } from './view-markup.mjs';

export function installViewFan(core) {
  const { root, onAction, doc, win, $, stageEl, app } = core;

  /* ── 구 곁의 펼침(2단계 첫 조각 설계 1.3절, 시안 layoutFan · nearStep) ── */
  const fanShown = () => stageEl.dataset.fan === '1';
  function renderFan(s) {
    const f = s.fan, names = f ? f.names : [], foot = f ? f.foot : [], places = f?.rooms || [];
    // 1분마다 오는 장면이 같은 목록이면 DOM을 그대로 둔다(초점과 가리킴이 풀리지 않게, 설계 검토 1차 14)
    const key = JSON.stringify([names.map(n => [n.space, n.label, n.desc, n.current]), places.map(r => [r.key, r.label, r.desc, r.current]), foot.map(x => [x.action, x.label])]);
    // 펼침 안에 초점이 있는 채로 단추가 꺼지거나(「다시 확인」 조회 중) 다시 지어지면, 일이 끝난 뒤 같은 단추나 지금 공간으로 초점을 돌려놓는다(fix-all 화면 Fable F2, 0.5.4 후보 카본 B1)
    const had = fanShown() && app.fan.contains(doc.activeElement) ? doc.activeElement : null;
    const hadKey = had ? (had.dataset?.go ? `go:${had.dataset.go}` : had.dataset?.foot ? `foot:${had.dataset.foot}` : had.dataset?.orbAct === 'room-go' ? `room:${had.dataset.orbArg}` : '') : '';
    if (key !== core.fanKey) {
      core.fanKey = key;
      let k = 0;
      const nodes = [];
      for (const n of names) {
        const b = core.el('button', 'fan-go');
        b.type = 'button';
        b.dataset.go = n.space;
        b.style.setProperty('--k', String(k++));
        b.setAttribute('aria-current', String(n.current));
        b.append(core.el('span', 'fan-n', n.label), core.el('span', 'fan-d', n.desc), core.el('span', 'fan-now', '지금 여기'));
        nodes.push(b);
        // 솔리오 아래에 그 방들이 선다(「SOLIO ⌄」 방 목록, 솔리오_첫화면_20261201)
        if (n.space === 'solio' && places.length) {
          const box = core.el('div', 'fan-rooms');
          box.setAttribute('role', 'group');
          box.setAttribute('aria-label', '솔리오의 방');
          box.style.setProperty('--k', String(k++));
          box.append(...places.map(r => {
            const rb = core.button('fan-room', '', { 'data-orb-act': 'room-go', 'data-orb-arg': r.go || r.key });
            rb.setAttribute('aria-current', r.current ? 'page' : 'false');
            rb.replaceChildren(core.el('span', 'fan-rn', r.label), core.el('span', 'fan-rd', r.current ? '지금 여기' : r.desc || ''));
            return rb;
          }));
          nodes.push(box);
        }
      }
      const p = core.el('p', 'fan-foot');
      p.style.setProperty('--k', String(k));
      p.append(...foot.map(x => core.button('quiet', x.label, { 'data-orb-act': 'foot', 'data-foot': x.action })));
      // 오류 줄(role=alert)과 까닭 줄(role=status)은 떼지 않고 그 뒤만 바꾼다. 알림 영역을 떼었다 붙이면 낭독기가 새 글을 놓친다(카본 A1)
      if (app.fan.firstElementChild !== app.fanError || app.fanError.nextElementSibling !== app.fanLead) app.fan.prepend(app.fanError, app.fanLead);
      while (app.fanLead.nextSibling) app.fanLead.nextSibling.remove();
      app.fan.append(...nodes, ...(foot.length ? [p] : []));
    }
    core.setText(app.fanError, f?.error || '');
    // 배정 조회 까닭 한 줄(PC 검수 F1). 「다시 확인」은 아래 발치 줄에 선다
    core.setText(app.fanLead, f?.lead || '');
    const open = Boolean(f?.open) && s.layer === 'app' && s.mode === 'app';
    if (open) { if (stageEl.dataset.fan !== '1') stageEl.dataset.fan = '1'; } else if ('fan' in stageEl.dataset) delete stageEl.dataset.fan;
    core.syncLobby();
    for (const b of [app.orbBtn, app.nameBtn]) if (b.getAttribute('aria-expanded') !== String(open)) b.setAttribute('aria-expanded', String(open));
    app.fan.inert = !open;
    // 펼친 동안 물러난 이름 단추와 오브제 줄, 흐린 방은 Tab 차례에서도 빠진다. 그 안에 있던 초점은 보이는 구 단추로 먼저 옮긴다(검수 A1)
    // 「한 번에 처리」의 머리 줄 단추와 카드도 같다(물러난 단추를 Tab이 밟지 않게)
    const back = [app.nameBtn, app.rail, app.seg, app.solio, app.backup, app.visits, app.health, app.workflows, app.office, core.bizRoom, app.space, core.frEl, ...Object.values(app.asides).map(a => a.room)].filter(Boolean); // 사무실 방도(공간 지도 검수 c FA1), 젤리 홈과 끝낸 일 목록도
    // 시스템 건강 방(12-02)도 펼친 동안 Tab 차례에서 빠진다
    if (app.rsi) back.push(app.rsi);
    const rtSubsEl = $('[data-runtime-bar="subs"]');
    if (rtSubsEl) back.push(rtSubsEl);
    back.push(core.ibBtn, core.ibEl, core.cmBtn, core.cmEl, core.ocEl, core.cuEl, core.dsEl, core.moreRoom, core.shopRoom, core.ledgerRoom, core.workEl, core.subnavEl, core.pkBtn, core.setBtn, core.placesEl);
    // 알림함이 서 있으면 가려진 방들도 Tab 차례와 낭독기에서 빠진다(머리 줄은 그대로 쓴다. 자리 탭을 누르면 알림함이 닫히고 그 자리로 간다, GPT 검수 GA4)
    core.ibCovered = 'inbox' in stageEl.dataset ? back.filter(x => x !== core.ibBtn && x !== core.ibEl && x !== core.cmBtn && x !== core.setBtn && x !== core.pkBtn && x !== core.placesEl && x !== core.subnavEl && ![app.nameBtn, app.rail, app.seg].includes(x)) : [];
    // 다가가 머물러 연(고정하지 않은) 펼침이면 옮기기 전 자리를 기억해 두고, 닫을 때 초점이 구에 그대로 있으면 그 자리로 돌려놓는다(최종 검수 F5)
    if (open) { const a = doc.activeElement; if (a && back.some(x => x.contains(a))) { core.fanReturn = f.pin ? null : a; app.orbBtn.focus?.({ preventScroll: true }); } }
    if (open && f.pin) core.fanReturn = null;
    for (const x of back) { const off = open || core.ibCovered.includes(x); if (x.inert !== off) x.inert = off; }
    for (const b of app.fan.querySelectorAll('button')) b.disabled = s.busy;
    if (had && hadKey && (s.busy || !had.isConnected)) core.fanRefocus = hadKey;
    if (!open) core.fanRefocus = null;
    else if (core.fanRefocus && !s.busy) {
      const want = core.fanRefocus;
      core.fanRefocus = null;
      const a = doc.activeElement;
      // 초점이 body로 빠졌을 때만 돌려놓는다. 그사이 사람이 다른 단추로 옮겼으면 그대로 둔다(pc-fan-followups Fable F2).
      // 꺼졌던 단추에 초점이 남았으면 바로 위에서 다시 켜져 그대로 초점을 가지므로 따로 보지 않는다(pc-fan-p3 Fable F2)
      if (!a || a === doc.body) {
        const [kind, value] = [want.slice(0, want.indexOf(':')), want.slice(want.indexOf(':') + 1)];
        const same = [...app.fan.querySelectorAll(kind === 'go' ? '.fan-go' : kind === 'room' ? '.fan-room' : '[data-foot]')].find(b => (kind === 'go' ? b.dataset.go : kind === 'room' ? b.dataset.orbArg : b.dataset.foot) === value);
        const target = same || app.fan.querySelector('.fan-go[aria-current="true"]') || app.fan.querySelector('.fan-go');
        // 돌려놓는 초점은 가리킨 것이 아니다. 펼침의 톡 소리와 가리킴 모습을 내지 않는다(pc-fan-followups Fable F3)
        core.fanRestoring = true;
        try { target?.focus?.({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } finally { core.fanRestoring = false; }
      }
    }
    if (open && !core.fanWasOpen) {
      // 펼칠 때 오브제와 줄의 머묾 타이머를 지운다. 흐린 방 위에서 걸려 있던 머묾이 펼친 뒤에 열리지 않게 한다(설계 검토 1차 4)
      clearTimeout(core.fanTimer); core.fanTimer = 0; clearTimeout(core.fanLeave); core.fanLeave = 0;
      clearTimeout(core.progTimer); clearTimeout(core.subTimer); clearTimeout(core.visTimer);
      app.rail.classList.remove('near');
      layoutFan();
    }
    if (!open && core.fanWasOpen) {
      clearTimeout(core.fanLeave); core.fanLeave = 0;
      core.stage.setHot(null); core.stage.setFace(null);
      for (const b of app.fan.querySelectorAll('.fan-go')) b.classList.remove('hot');
      // 접힌 펼침에 초점이 남지 않게 구 단추로 돌려놓는다(body로 빠지지 않게)
      const a = doc.activeElement;
      if (a && app.fan.contains(a)) app.orbBtn.focus?.({ preventScroll: true });
      const back0 = core.fanReturn; core.fanReturn = null;
      if (back0 && back0.isConnected && doc.activeElement === app.orbBtn && !back0.closest?.('[inert],[hidden]')) {
        core.restoringVis = true;
        try { back0.focus?.({ preventScroll: true }); } catch {} finally { core.restoringVis = false; }
      }
    }
    core.fanWasOpen = open;
  }
  /* 끌기 띠의 끌기 칸이 왼쪽 위 묶음 뒤에서 시작하게 그 폭을 뿌리에 적는다. 오브제 이름이 펼쳐질 자리(약 260px)까지 비운다(설계 검토 1차 3나).
     옛 화면에서는 오브제 줄이 없고 「돌아가기」까지가 그 묶음이다(OS 마우스 확인 11-19) */
  core.dragGapKey = '';
  function syncDragGap(legacy = false) {
    // 창 폭 · 갈래 · 오브제 줄 · 닫기 단추 · 젤리 홈 표시 상태 · 머리 글이 지난번과 같고 그사이 크기가 바뀌지 않았으면 다시 재지 않는다
    const hereEl = root.querySelector('.here');
    const segVis = app.segBtns.map(b => (b.hidden ? '0' : '1')).join('');
    const key = [
      core.sizeGen, win.innerWidth, legacy, app.rail.hidden,
      app.seg.hidden, segVis,
      Boolean(app.bandClose?.hidden), Boolean(app.legacyBack?.hidden),
      stageEl.dataset.band || '',
      hereEl?.textContent || '',
    ].join('|');
    if (key === core.dragGapKey) return;
    const r = root.getBoundingClientRect?.(), h = hereEl?.getBoundingClientRect?.();
    if (!r || !h || !r.width || !h.width) return;
    core.dragGapKey = key;
    const gap = Math.max(0, Math.min(r.width - 220, Math.round(h.right - r.left + (legacy || app.rail.hidden ? 0 : 260) - 8)));
    const v = gap + 'px';
    if (root.style.getPropertyValue('--orb-here-w') !== v) root.style.setProperty('--orb-here-w', v);
  }
  /* 펼침의 자리는 앱이 실제로 그리는 작은 구(반지름 13)의 왼쪽 위에서 잡는다. 시안의 16을 옮기지 않는다(설계 검토 1차 ①) */
  function layoutFan() {
    core.rectCache.delete('fan');
    const s = stageEl.getBoundingClientRect(), hp = core.homePoint(), W = s.width || 1, H = s.height || 1, fr = fanR(H);
    const ox = hp.x - HOME_R, oy = hp.y - HOME_R, side = W >= 560;
    const top = Math.round(side ? oy + 2 : oy + fr * 2 + 16);
    app.fan.style.left = Math.round(side ? ox + fr * 2 + 26 : ox + 4) + 'px';
    app.fan.style.top = top + 'px';
    // 창보다 길면 펼침 안에서 내린다(시안 11-18)
    app.fan.style.maxHeight = Math.max(72, H - top - 8) + 'px';
  }
  const nearBox = (r, x, y, pad) => x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  /* 돌아가기 줄은 구 바로 아래에, 자리 탭은 이름 바로 옆에 선다. 그 위에 손을 둔 것은 그것을 누르려는 것이지 구에 다가간 것이 아니다.
     구의 둘레(NEAR.orb)가 돌아가기 단추까지 닿아, 거기 머물면 펼침이 열리며 줄을 숨겼다(12-13 실화면 점검 16) */
  function nearOrb(x, y) {
    if (!core.placesEl.hidden && nearBox(core.rectOf('places', core.placesEl), x, y, 0)) return false;
    if (!core.subnavEl.hidden && nearBox(core.rectOf('subnav', core.subnavEl), x, y, 0)) return false;
    return nearBox(core.rectOf('orb', app.orbBtn), x, y, NEAR.orb) || nearBox(core.rectOf('name', app.nameBtn), x, y, NEAR.name);
  }
  /* 펼친 뒤에 머물 수 있는 넓이: 자란 구와 펼침, 그리고 둘레 */
  function fanZone(x, y) {
    const st = core.stage.state(), s = core.rectOf('stage', stageEl);
    return Math.hypot(x - s.left - st.cx, y - s.top - (st.top + st.r)) < st.r + NEAR.zone || nearBox(core.rectOf('fan', app.fan), x, y, NEAR.zone);
  }
  /* 다가가 머물면 열고(빠르게 다가오면 조금 더 기다린다), 다가가서 연 것은 구역을 벗어나 머물면 닫는다. 옛 화면이 열린 동안은 다가가서 열지 않는다(설계 검토 1차 2) */
  /* 머묾이 다 차도 구가 아직 움직이는 중(접히며 돌아오는 중)이면 버리지 않고 움직임이 끝날 때까지 조금씩 미룬다. 손이 그대로 있는데 열리지 않는 일이 없게 한다 */
  function armFan(ms) {
    core.fanTimer = setTimeout(() => {
      core.fanTimer = 0;
      if (core.disposed || core.scene?.fan?.open || !nearOrb(core.ptrPx.x, core.ptrPx.y)) return;
      if (core.stage.moving) { armFan(60); return; }
      onAction('fan-near');
    }, ms);
  }
  function fanStep(x, y) {
    // 띠에 있을 때도(창 안의 PULSE) 다가가서 열지 않는다. 띠를 지날 때마다 PULSE가 숨었다 나타나지 않게 한다(3단계 구현 설계 4.3)
    if (!core.scene || core.scene.layer !== 'app' || core.scene.mode !== 'app' || core.scene.band || core.scene.busy || !core.canHover() || stageEl.classList.contains('still')) { clearTimeout(core.fanTimer); core.fanTimer = 0; return; }
    if (!core.scene.fan?.open) {
      if (!nearOrb(x, y)) { clearTimeout(core.fanTimer); core.fanTimer = 0; }
      else if (!core.fanTimer) armFan(core.ptrPx.v > 1.4 ? NEAR.fast : NEAR.open);
    } else if (!core.scene.fan.pin && fanShown()) {
      if (fanZone(x, y)) { clearTimeout(core.fanLeave); core.fanLeave = 0; }
      else if (!core.fanLeave) core.fanLeave = setTimeout(() => { core.fanLeave = 0; if (!core.disposed && fanShown() && !core.scene?.fan?.pin && !fanZone(core.ptrPx.x, core.ptrPx.y)) onAction('fan-leave'); }, NEAR.close);
    }
  }
  /* 다가가기와 구역 판정은 무대가 아니라 맨 위 끌기 띠까지 덮는 뿌리에서 듣는다. 띠는 무대의 형제라, 무대에서 들으면 띠 위를 지날 때 판정이 끊긴다(설계 검토 1차 3가) */
  const onRootMove = event => {
    const t = core.clock(), dt = t - core.ptrPx.t;
    // 앞 움직임과 0.2초 넘게 떨어졌으면 멈췄다 다시 움직인 것이라 속도를 0으로 둔다. 예전 값이 남아 0.26초를 기다리지 않게 한다(최종 검수 F6, 시안 nearStep)
    core.ptrPx.v = core.ptrPx.t && dt > 0 && dt < 200 ? Math.hypot(event.clientX - core.ptrPx.x, event.clientY - core.ptrPx.y) / dt : 0;
    core.ptrPx.x = event.clientX; core.ptrPx.y = event.clientY; core.ptrPx.t = t;
    const r = core.rectOf('stage', stageEl);
    if (r.width && r.height && !core.reduced() && !(isNode(event.target) && stageEl.contains(event.target))) core.stagePointer((event.clientX - r.left) / r.width, (event.clientY - r.top) / r.height);
    if (event.pointerType !== 'touch') fanStep(event.clientX, event.clientY);
  };
  const onRootLeave = () => { core.ptrPx.x = core.ptrPx.y = -1e4; core.ptrPx.t = 0; fanStep(-1e4, -1e4); };
  /* 눌러서 연 펼침은 바깥을 누르면 닫힌다. 펼친 동안 방은 눌리지 않으므로 그 자리의 줄이 같이 눌리지 않는다 */
  const onRootDown = event => {
    if (!fanShown() || !core.scene?.fan?.pin) return;
    if (event.target?.closest?.('.here-orb,.here-name')) return;
    if (!fanZone(event.clientX, event.clientY)) onAction('close-switch');
  };
  /* 이름을 가리키면 그 공간의 별이 밝아지고 톡 소리가 한 번 난다(시안 pointAt) */
  const onFanPoint = event => {
    if (core.fanRestoring) return;
    const b = event.target?.closest?.('.fan-go[data-go]');
    const on = event.type === 'pointerover' || event.type === 'focusin';
    if (b && on) { if (!b.classList.contains('hot')) core.sound.key(); core.stage.setHot(b.dataset.go); core.stage.setFace(b.dataset.go); for (const x of app.fan.querySelectorAll('.fan-go')) x.classList.toggle('hot', x === b); }
    else if (!on && (!b || !b.contains(event.relatedTarget))) { core.stage.setHot(null); core.stage.setFace(null); for (const x of app.fan.querySelectorAll('.fan-go')) x.classList.remove('hot'); }
  };

  function setUnavailable(button, off) {
    button.disabled = false;
    if (off) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled');
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, { fanShown, renderFan, syncDragGap, layoutFan, onRootMove, onRootLeave, onRootDown, onFanPoint, setUnavailable });
}
