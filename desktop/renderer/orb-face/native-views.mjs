// 창 안의 공간 뷰, 화면 공유, 백업 엔진과 계기판 자리, 시스템 건강의 동작.
// 조립: ../orb-face.mjs
import { canonFillOf } from '../solio-today-list.mjs';
import { backupActionNotice } from '../solio-backup-model.mjs';
import { rsiActionNotice, rsiRevertible, parseDecisionArg, RSI_ARM_MS } from '../rsi-health-model.mjs';
import { OFFICE_TIMING } from '../office-room.mjs';
import { BACKUP_POLL, ORB_TIMING, SPACE_NAME, PULSE_BAND, trimmed } from './constants.mjs';

export function installNativeViews(core) {
  const { view, setTimer, clearTimer, setTick, clearTick, now, readApi } = core;

  /* 띠 모양은 들어온 뒤 뷰 자리가 있는 공간(PULSE, Workspace)에 있는 동안이다. 구가 그 공간으로 들어가는 길에서도 미리 서서, 도착한 구가 다시 옮겨 가지 않는다.
   * 뷰가 닫혀 「다시 열기」를 보이는 동안에도 띠 자리를 지킨다. 사람이 하지 않은 일로 작은 구가 옮겨 가지 않게 한다(3단계 설계 검토 R12) */
  function bandOn() { return !!core.slotOf(core.space) && core.clientMode() === 'app'; }
  /* 뷰가 보이는 때: 그 공간이 지금 공간이고, 뷰가 열렸고, 구가 띠 자리에 멈췄고, 펼침과 곁방과 옛 화면과 화면 공유 고르기가 닫혔고,
   * 이 화면이 다른 일(로그아웃 확인 따위)을 하고 있지 않을 때. 그 밖에는 숨기고 구를 이 화면에서 움직인다(3단계 4.2, 설계 검토 R11) */
  function embedVisible(name = core.space) { const slot = core.slotOf(name); return name === core.space && bandOn() && !!slot?.open && !slot.closing && core.orbAt === 'home' && core.orbTarget === 'home' && !core.switchOpen && !core.aside && !core.legacyKind && !core.share && core.busyAction === null && !core.signingOut && !core.isHidden(); }
  function syncEmbed() {
    // 숨길 뷰를 먼저 보내고 보일 뷰를 나중에 보낸다. 공간을 오갈 때 두 뷰가 한꺼번에 서지 않는다
    const order = Object.keys(core.embeds).sort((a, b) => Number(a === core.space) - Number(b === core.space));
    for (const name of order) {
      const slot = core.embeds[name];
      const next = { visible: embedVisible(name), top: PULSE_BAND };
      const key = JSON.stringify(next);
      // 이미 보이는 뷰로 돌아왔으면(트레이 열기 · 「돌아가서 저장」) 자리는 그대로 두고 초점만 보낸다(4단계 화면 카본 A3)
      if (key === slot.sent) { if (next.visible && core.embedFocusNext) { core.embedFocusNext = false; try { void Promise.resolve(slot.embed.focus?.()).catch(() => {}); } catch { /* 초점은 사람이 옮길 수 있다 */ } } continue; }
      slot.sent = key;
      const focusNow = next.visible && core.embedFocusNext;
      if (next.visible) core.embedFocusNext = false;
      // 초점은 본체가 옮기지 않는다. 도착한 뒤와 Esc가 아닌 닫기 뒤에만 이 화면이 뷰로 보낸다(3단계 설계 검토 R3)
      try { void Promise.resolve(slot.embed.place(next)).then(() => { if (focusNow && !core.disposed && embedVisible(name)) return slot.embed.focus?.(); return null; }).catch(() => { slot.sent = ''; }); } catch { slot.sent = ''; }
    }
  }
  /* 본체의 알림. 「돌아가서 저장」을 고르면 그 공간으로 데려가 쓰던 글을 보인다(3단계 3절). 사람이 하지 않은 일이라 구를 들여보내지 않고 그 자리에서 바꾼다(3단계 설계 검토 R12).
   * 펼침을 연 채 받으면 펼침을 닫고 바꾼다. 구가 다른 공간으로 들어가는 중이면 도착한 뒤에 바꾼다(3단계 화면 Fable F1) */
  function revealSpace(name) {
    if (core.disposed || !core.slotOf(name)?.open) return;
    // 옛 화면이 열려 있으면 clientMode()가 'legacy'라 먼저 닫는다(카본 A1)
    if (core.legacyKind && core.clientMode() === 'legacy') core.closeLegacy({ silent: true });
    if (core.clientMode() !== 'app') return;
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; }
    if (core.aside) { core.aside = null; core.rooms.close(); }
    if (core.space !== name) {
      if (!core.assignedFor(core.machine.read()).includes(name)) { core.render(); return; }
      if (core.orbTarget === 'inside') { core.pendingReveal = name; core.render(); return; }
      core.space = name;
      core.feedback.switch = '';
      view.settle?.(name);
    }
    core.embedFocusNext = true;
    core.render();
  }
  /* 본체가 Workspace를 열라고 한다(트레이의 Workspace 줄, 4단계 3.5). 배정에 없으면 까닭을 한 줄 말한다(설계 검토 R17) */
  function openFromMain(name) {
    if (core.disposed) return;
    // 옛 화면이 열려 있으면 먼저 닫는다(revealSpace와 같다, 4단계 화면 카본 A2)
    if (core.legacyKind && core.clientMode() === 'legacy') core.closeLegacy({ silent: true });
    if (core.clientMode() !== 'app' || core.orbTarget === 'inside') { core.pendingMainOpen = name; return; }
    core.pendingMainOpen = null;
    // 다른 일을 하는 동안에는 펼침을 건드리지 않고 그 일이 끝난 뒤에 연다. 그 일의 실패 글이 가려지지 않고 이 요청도 버려지지 않는다(4단계 화면 Fable F3)
    if (core.busyAction !== null) { core.mainOpenAfterBusy = name; return; }
    core.mainOpenAfterBusy = null;
    // 까닭은 펼침에서 말한다. 펼침이 닫혀 있으면 열어서 보인다.
    // 배정 조회를 다 확인하지 못한 계정이면 「배정이 없다」고 단정하지 않는다. 펼침 머리의 까닭과 「다시 확인」이 말한다(4단계 화면 Fable F2)
    if (!core.assignedFor(core.machine.read()).includes(name)) {
      const state = core.machine.read();
      const unsure = core.memberShown(state) && core.assignedCheck && core.assignedAccount === state.accountKey;
      sayInSwitch(unsure ? '' : `이 계정에는 ${SPACE_NAME[name] || name} 배정이 없습니다.`);
      return;
    }
    if (core.space === name && core.slotOf(name)?.open) { revealSpace(name); return; }
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; }
    if (core.aside) { core.aside = null; core.rooms.close(); }
    // 열지 못하면 그 까닭도 펼침에서 말한다(펼침에서 고른 때와 같다, 0.4.95 카본 D2)
    void core.runOpenSpace(name).then(() => { if (!core.disposed && core.feedback.switch && core.space !== name && core.clientMode() === 'app' && !core.switchOpen) sayInSwitch(core.feedback.switch); });
  }
  function sayInSwitch(line) {
    if (core.disposed || core.clientMode() !== 'app') return;
    if (!core.switchOpen) core.openSwitch({ pin: true });
    core.feedback.switch = line;
    core.render();
  }
  function onEmbedEvent(name, value) {
    if (core.disposed || !value || typeof value !== 'object') return;
    if (value.type === 'focus-band' && bandOn() && core.space === name) { core.focus('here'); core.render(); }
    else if (value.type === 'reveal') revealSpace(name);
    else if (value.type === 'open') openFromMain(name);
    // 본체가 스스로 숨겼다(화면 문서를 새로 싣기 시작했다가 그만둔 따위). 보낸 값을 잊고 지금 값을 다시 보낸다(3단계 설계 검토 R13)
    else if (value.type === 'hidden') { const slot = core.slotOf(name); if (slot) slot.sent = ''; core.render(); }
  }
  function onEmbedChange(name, value) {
    if (core.disposed) return;
    const slot = core.slotOf(name);
    if (!slot) return;
    const open = value?.open === true;
    if (open === slot.open) return;
    slot.open = open;
    // 뷰가 사라지면 다음 열림에서 자리를 다시 보낸다. Workspace가 닫히면 묻던 화면 공유 고르기도 거둔다
    if (!open) { slot.sent = ''; if (name === 'workspace' && core.share) answerShare(null); }
    core.render();
  }
  /* 화면 공유 고르기(4단계 4.2). 본체가 보낸 목록을 방 자리에 세우고 뷰를 숨긴다. 빈 목록은 본체가 물음을 거둔 것이다 */
  function onShareAsk(value) {
    if (core.disposed || !value || typeof value !== 'object' || !Number.isInteger(value.id)) return;
    const items = Array.isArray(value.items) ? value.items.slice(0, 24).map(item => { const kind = item?.kind === 'screen' ? 'screen' : 'window'; return { name: trimmed(item?.name) || (kind === 'screen' ? '이름 없는 화면' : '이름 없는 창'), kind, thumb: typeof item?.thumb === 'string' && item.thumb.startsWith('data:image/') ? item.thumb : '' }; }) : [];
    if (!items.length) { if (core.share && core.share.id === value.id) { core.share = null; core.embedFocusNext = true; core.render(); } return; }
    // 묻던 것이 있으면 새 물음이 그것을 갈음한다. 앞 물음은 고르지 않음으로 답한다(4단계 화면 카본 A1)
    if (core.share && core.share.id !== value.id) dropShare();
    // 지금 Workspace 방 자리가 보이지 않으면 고를 수 없다. 바로 거절한다
    if (!shareRoomShown() || core.orbTarget !== 'home') { void Promise.resolve(core.slotOf('workspace')?.embed.answerShare?.({ id: value.id, pick: null })).catch(() => {}); return; }
    core.share = { id: value.id, items };
    core.focus('share');
    core.render();
  }
  /* 고르기가 설 수 있는 때: 들어온 뒤 Workspace 방이고, 뷰가 열려 있고(닫기를 묻는 중이 아니고), 창이 보이고, 펼침 · 곁방 · 옛 화면 · 로그아웃 확인이 없을 때. 벗어나면 고르지 않음으로 답한다(4단계 화면 카본 A1) */
  function shareRoomShown() { return core.clientMode() === 'app' && core.space === 'workspace' && !!core.slotOf('workspace')?.open && !core.slotOf('workspace')?.closing && !core.isHidden() && !core.switchOpen && !core.aside && !core.legacyKind && !core.signingOut; }
  function dropShare() {
    const asked = core.share;
    if (!asked) return;
    core.share = null;
    try { void Promise.resolve(core.slotOf('workspace')?.embed.answerShare?.({ id: asked.id, pick: null })).catch(() => {}); } catch { /* 본체가 시간으로 거절한다 */ }
  }
  function answerShare(pick) {
    const asked = core.share;
    if (!asked) return;
    core.share = null;
    core.embedFocusNext = true;
    try { void Promise.resolve(core.slotOf('workspace')?.embed.answerShare?.({ id: asked.id, pick: Number.isInteger(pick) && pick >= 0 && pick < asked.items.length ? pick : null })).catch(() => {}); } catch { /* 본체가 시간으로 거절한다 */ }
    core.render();
  }
  /* 띠의 닫기 글(「PULSE 닫기」, 「Workspace 닫기」, 3단계 설계 검토 R6). 쓰던 글이 있으면 본체가 묻는다. 닫히면 회원은 솔리오로, 손님은 묻는 화면으로 간다 */
  async function closeSpace(name = core.space) {
    const slot = core.slotOf(name);
    if (core.disposed || !bandOn() || core.space !== name || !slot?.open || slot.closing || core.busyAction !== null || typeof slot.embed.close !== 'function') return;
    slot.closing = true;
    // 손님의 「로그인」은 펼침에서 온다. 묻는 동안 펼침을 닫아 두어야 남기면 그 공간이 곧 다시 보인다
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
    if (core.share) answerShare(null);
    core.render();
    let outcome = 'kept';
    try { outcome = (await slot.embed.close())?.outcome || 'kept'; } catch { outcome = 'kept'; }
    slot.closing = false;
    if (core.disposed) return;
    if (outcome === 'kept' || core.clientMode() !== 'app' || core.space !== name) { if (outcome === 'kept') core.embedFocusNext = true; core.render(); return; }
    if (name === 'pulse' && core.guestPulse && core.machine.read().authStatus !== 'signed-in' && !core.machine.read().accountKey) { core.guestPulse = false; core.leaveToAsk({ status: 'signed-out' }); core.render(); return; }
    core.enterSpace('solio', { fromSwitch: true });
  }
  /* 사무실(구현설계 3.4의 8, 7절). 방이 보이는 동안만 본체의 기록 살피기를 켜고 15초마다 다시 그린다(분 글). 방을 떠나면 끄고 방의 화면 상태를 지운다.
   * 솔리오가 보이고 이 계정이 사무실을 볼 수 있으면 1분마다 판을 다시 읽는다. 다른 프로그램을 보고 있어도 오브제의 느낌표가 맞는다.
   * scene이 null이면(창이 가려짐, 끝냄) 모두 끈다. 창이 가려졌을 뿐이면 사업계획서 작업 화면은 두고, 가려진 동안 방을 떠나면 그때 지운다 */
  function syncOffice(scene) {
    const api = readApi.office;
    const app = !!scene && !core.disposed && scene.mode === 'app' && core.space === 'solio' && !core.isHidden();
    const inRoom = !!scene && !core.disposed && scene.mode === 'app' && core.space === 'solio' && scene.layer === 'app' && scene.room?.prog === 'office' && !core.aside && !core.todo.open;
    const shown = inRoom && !core.isHidden();
    if (api && typeof api.onChanged === 'function' && core.officeOff === null && !core.disposed) {
      try {
        const off = api.onChanged(() => {
          // 바뀜 알림이 몰려 와도 한 번만 다시 읽는다
          if (core.disposed || core.officeChange !== null) return;
          // 처음 권한을 받은 회원도 열린 솔리오에서 본체의 새 판을 읽는다.
          core.officeChange = setTimer(() => {
            core.officeChange = null;
            if (!core.disposed && core.clientMode() === 'app' && core.space === 'solio' && !core.isHidden() && core.solioReadable(core.machine.read())) core.syncRead('office', { again: true });
          }, OFFICE_TIMING.changed);
        });
        core.officeOff = typeof off === 'function' ? off : () => {};
      } catch { core.officeOff = () => {}; }
    }
    if (shown !== core.officeWatching) {
      core.officeWatching = shown;
      core.officeKept = !shown && !core.disposed && (!scene || inRoom);
      if (!shown) core.office.close({ keepFeature: core.officeKept });
      let pending;
      try { pending = typeof api?.watch === 'function' ? Promise.resolve(api.watch(shown)) : null; } catch { pending = null; }
      // 켠 뒤에는 살핀 결과를 한 번 더 읽는다(첫 살피기가 끝난 판)
      if (shown && pending) pending.catch(() => null).then(() => { if (!core.disposed && core.officeWatching) core.syncRead('office', { again: true }); });
    } else if (core.officeKept && scene && !inRoom) { core.officeKept = false; core.office.close(); }
    if (shown && core.officeClock === null && typeof setTick === 'function') core.officeClock = setTick(() => { if (!core.isHidden()) core.render(); }, OFFICE_TIMING.clock);
    else if (!shown && core.officeClock !== null) { clearTick(core.officeClock); core.officeClock = null; }
    const poll = app && core.reads.office.result?.available === true;
    if (poll && core.officePoll === null && typeof setTick === 'function') core.officePoll = setTick(() => { if (!core.isHidden()) core.syncRead('office', { again: true }); }, OFFICE_TIMING.poll);
    else if (!poll && core.officePoll !== null) { clearTick(core.officePoll); core.officePoll = null; }
  }
  /* 백업 방이 보이는 동안만 본체에 다시 묻는다. 설치 단계와 엔진의 상태 파일이 바뀌는 것을 보여 주려는 것이다 */
  function syncBackupPoll(on, busy) {
    const ms = on && !core.disposed ? (busy ? BACKUP_POLL.busy : BACKUP_POLL.idle) : 0;
    if (ms === core.backupPollMs) return;
    if (core.backupPoll !== null) { clearTick(core.backupPoll); core.backupPoll = null; }
    core.backupPollMs = ms;
    if (ms) core.backupPoll = setTick(() => core.syncRead('backup', { again: true, anywhere: core.aside === 'settings' || core.rooms.unifiedUpdating() === true }), ms);
  }
  /* 백업 방의 단추. 본체가 계정과 낱말을 다시 확인한다. 누른 뒤 곧바로 다시 읽어 단계를 보인다 */
  /* 「한 번에 처리」의 카드에서 부를 때(anywhere)는 원클릭 방이 열려 있지 않아도 받고, 설정 방(anySpace)은 솔리오 밖 공간에서도 받는다 */
  function backupAction(name, arg, { anywhere = false, anySpace = false } = {}) {
    const api = readApi.backup;
    if (!api || (core.space !== 'solio' && !anySpace) || (core.prog !== 'backup' && !anywhere) || core.clientMode() !== 'app') return false;
    const reqAccount = core.machine.read().accountKey;
    // 누를 때의 차례와 자리. 답이 오기 전에 다른 단추를 눌렀거나 방을 옮겼으면 늦은 답이 알림과 방을 바꾸지 않는다.
    // 처음 안내(일감 겹창)에서 눌렀으면 안내가 닫히며 서는 오늘이 그 자리다(firstrunLeave)
    const my = anySpace ? 0 : (core.backupActSeq = (core.backupActSeq || 0) + 1);
    const nav = core.navSeq, prog = core.todo.open ? 'oneclick' : core.prog;
    // 카드에서 누른 시작의 표시(부르는 쪽이 바로 앞에서 든다). 답이 오기 전에 자리를 옮겼으면 함께 내린다
    const startAsk = name === 'backup-start' && anywhere ? core.backupStartAsk : null;
    // 한 몸(11-26): 「← 원클릭」(backup-view-close), 업데이트 카드(backup-update), 「백업 창 따로 열기」(backup-window)
    const call = name === 'backup-start' ? api.start?.(arg) : name === 'backup-open' ? api.open?.(arg) : name === 'backup-oneclick' ? api.oneClick?.()
      : name === 'backup-update' ? api.update?.() : name === 'backup-window' ? api.openWindow?.() : name === 'backup-view-close' ? api.closeView?.() : api.dismiss?.();
    if (!anySpace) core.backupNotice = null;
    if (name === 'backup-view-close') { core.doorSent = ''; core.focus('here'); }
    // 부른 쪽도 답의 view를 볼 수 있다. finish가 참이라고 한 답만 그대로 주고, 그 밖의 모든 반환은 view를 거둔다
    const strip = res => (res?.view === true ? { ...res, view: false } : res);
    const finish = result => {
      if (core.disposed) return false;
      // 기다리는 사이 계정이 바뀌었으면 앞 계정의 답으로 새 계정의 알림과 방을 건드리지 않는다
      if (reqAccount && core.machine.read().accountKey !== reqAccount) return false;
      const text = backupActionNotice(result);
      const startedUpdate = name === 'backup-update' && result?.ok === true && reqAccount && core.machine.read().accountKey === reqAccount;
      if (startedUpdate) core.settingsBackupInstall = { account: reqAccount, until: now() + core.SETTINGS_BACKUP_INSTALL_MS, afterSeq: core.reads.backup.seq };
      const here = core.navSeq === nav && core.prog === prog;
      const latest = !anySpace && my === core.backupActSeq, stayed = latest && here;
      if (startAsk && !here && core.backupStartAsk === startAsk) core.backupStartAsk = null;
      if (latest) {
        core.backupNotice = text ? { text, at: now() } : null;
        // 방 안에 화면을 열었으면 원클릭 방으로 간다(「한 번에 처리」 카드 · 다른 방에서 부른 때)
        // 답이 오기 전에 다른 방으로 갔으면 끌고 오지 않는다
        if (result?.view === true && anywhere && stayed && core.prog !== 'backup') core.showProgram('backup');
      }
      core.syncRead('backup', { again: true, anywhere: anySpace });
      if ((latest && text) || (anySpace && startedUpdate)) core.render();
      // 설정 방(anySpace)은 자리를 따지지 않는다. 이 예외는 여기까지 온 답에만 둔다
      return anySpace || stayed;
    };
    const done = Promise.resolve(call).catch(() => ({ ok: false })).then(result => (finish(result) ? result : strip(result)));
    return anywhere ? done : true;
  }
  /* 「시스템 건강」 방의 화면 상태를 모델에 넘긴다. 첫 누름을 받은 되돌리기는 RSI_ARM_MS가 지나면 잊는다. 알림 한 줄은 10초 선다 */
  function rsiUi() {
    if (core.rsi.armed && now() - core.rsi.armed.at >= RSI_ARM_MS) core.rsi.armed = null;
    return { busy: core.rsi.busy, target: core.rsi.target, armed: core.rsi.armed ? core.rsi.armed.commit : '', notice: core.rsi.notice && now() - core.rsi.notice.at < 10000 ? core.rsi.notice.text : '' };
  }
  function rsiResetUi() {
    core.rsi.armed = null; core.rsi.notice = null;
    if (core.rsi.timer !== null) { clearTimer(core.rsi.timer); core.rsi.timer = null; }
  }
  /* 시간이 지나면 확인 중인 단추와 알림 줄을 거두도록 한 번 다시 그린다 */
  function rsiLater(ms) {
    if (core.rsi.timer !== null) clearTimer(core.rsi.timer);
    core.rsi.timer = setTimer(() => { core.rsi.timer = null; if (!core.disposed) core.render(); }, ms);
  }
  /* 「시스템 건강」 방의 단추. 이 방이 열려 있고 볼 계정의 답이 있을 때만 받는다. 본체가 계정 · 인자 · 커밋을 다시 확인한다.
     되돌리기는 두 번 누른다: 첫 누름은 그 커밋을 확인 중으로 두고 단추 이름을 바꾸며, 같은 단추를 RSI_ARM_MS 안에 다시 누를 때만 본체를 부른다.
     지금 읽은 요약에서 되돌릴 수 있는 커밋(올림 · 유지)이 아니면 첫 누름도 받지 않는다. 한 번에 한 동작만 돈다 */
  function rsiAction(name, arg) {
    const api = readApi.rsi, state = core.machine.read(), r = core.reads.rsi;
    if (!api || core.disposed || core.space !== 'solio' || core.prog !== 'rsi' || core.aside || core.clientMode() !== 'app' || !core.memberShown(state) || !state.accountKey) return false;
    if (r.account !== state.accountKey || r.result?.available !== true || core.rsi.busy) return false;
    const account = state.accountKey;
    let call, target = '';
    if (name === 'rsi-refresh') call = () => api.refresh?.();
    else if (name === 'rsi-pause') call = () => api.setPaused?.(true);
    else if (name === 'rsi-resume') call = () => api.setPaused?.(false);
    else if (name === 'rsi-decide') {
      // 인자에는 단추를 그릴 때 화면이 본 결정 때가 실려 있다. 본체가 그사이 바뀐 결정을 덮지 않고 CHANGED와 최신 판으로 답한다
      const d = parseDecisionArg(arg);
      if (!d) return false;
      call = () => api.decide?.({ id: d.id, status: d.status, expectedDecidedAt: d.expectedDecidedAt });
    } else if (name === 'rsi-revert') {
      const commit = typeof arg === 'string' && /^[0-9a-f]{40}$/.test(arg) ? arg : '';
      if (!commit || !rsiRevertible(r.result).has(commit)) return false;
      if (!core.rsi.armed || core.rsi.armed.commit !== commit || now() - core.rsi.armed.at >= RSI_ARM_MS) {
        core.rsi.armed = { commit, at: now() };
        core.rsi.notice = null;
        rsiLater(RSI_ARM_MS + 50);
        core.render();
        return true;
      }
      call = () => api.revert?.({ commit });
      target = commit;
    } else return false;
    if (typeof call !== 'function') return false;
    core.rsi.armed = null;
    core.rsi.notice = null;
    // 이 동작의 표. 사무실 최신화가 남긴 옛 요청이 늦게 끝나도 이 동작의 「재는 중」을 풀지 못한다(GPT 검수 GA2)
    const rsiToken = {};
    core.rsi.busy = name;
    core.rsi.target = target;
    core.rsi.token = rsiToken;
    core.render();
    void Promise.resolve().then(call).catch(() => ({ ok: false })).then(result => {
      if (core.disposed) return;
      if (core.rsi.token === rsiToken) { core.rsi.busy = ''; core.rsi.target = ''; core.rsi.token = null; }
      // 그사이 다른 계정이 들어왔으면 앞 계정의 답을 말하지 않는다
      if (core.machine.read().accountKey !== account) { core.render(); return; }
      // 본체가 답과 함께 보낸 최신 판(판단이 먼저 바뀜 · 되돌리기 시간 초과 뒤의 보호 중인 멈춤 따위)을 다시 읽기를 기다리지 않고 바로 그린다
      const fresh = result?.snapshot;
      if (r.account === account && fresh && typeof fresh === 'object' && fresh.ok === true && fresh.available === true) r.result = fresh;
      const text = rsiActionNotice(name, result);
      core.rsi.notice = text ? { text, at: now() } : null;
      if (text) rsiLater(10050);
      core.syncRead('rsi', { again: true });
      core.render();
    });
    return true;
  }
  /* 로그인 화면 위나 방이 없는 계정의 「백업 창 따로 열기」. 방을 거치지 않고 본체가 비상 창을 띄운다(본체는 synk-solio 낱말을 받은 뒤 30분만 받는다) */
  function backupAlone() {
    const api = readApi.backup;
    if (!api || typeof api.openWindow !== 'function') return false;
    void Promise.resolve(api.openWindow()).catch(() => null).then(result => {
      if (core.disposed) return;
      // 따로 연 창이 그 일을 맡았다. 낱말도 거둔다(로그인한 뒤 방이 또 열리지 않게)
      if (result?.ok === true) { core.aloneAskAt = 0; core.aloneApp = null; core.pendingBackupTopic = null; }
      core.render();
    });
    return true;
  }
  /* 본체가 synk-solio 낱말로 백업 방을 열라고 했다. 들어오기 전이면 들어온 뒤에, 방을 볼 계정인지 읽힌 뒤에 연다 */
  function openBackupFromMain(topic) {
    if (core.disposed || typeof topic !== 'string' || !/^[a-z]{1,16}$/.test(topic)) return;
    core.pendingBackupTopic = topic;
    // 새 낱말마다 로그아웃 화면의 줄을 다시 세운다. 본체도 새 낱말마다 30분을 다시 연다(Fable workbackup-solio-one-ui-20261127 F6)
    core.aloneAskAt = 0;
    drainBackupTopic();
    core.render();
  }
  /* 본체가 웹에서 넣은 견적 한 건을 넘겼다. 들어오기 전이면 들어온 뒤에 오늘을 열고 첫 할 일의 빈 칸에 미리 적는다. 저장은 사람이 누른다 */
  function fillStoreFromMain(quote) {
    const values = core.disposed ? null : canonFillOf(quote);
    if (values) toToday(() => core.listCtl.prefill(values));
  }
  /* 견적 비서에서 「오늘에서 보내기」를 눌렀다. 그 문의의 답장을 펼친다 */
  function openReplyFromMain(card) {
    if (core.disposed || typeof card !== 'string' || !/^inbox-[0-9a-f]{24}$/.test(card)) return;
    toToday(() => { core.listCtl.select('queue:replies', 'ops:' + card); core.deckCtl.pick('queue:replies'); });
  }
  function toToday(run) {
    core.pendingFill = { run, at: now() };
    if (core.legacyKind && core.clientMode() === 'legacy') core.closeLegacy({ silent: true });
    drainStoreFill();
    core.render();
  }
  /* 넘겼거나 솔리오로 돌아오기 시작했으면 true. 기다리는 동안에는 다음 그리기가 다시 부른다 */
  function drainStoreFill() {
    const state = core.machine.read();
    if (core.pendingFill && now() - core.pendingFill.at >= core.BACKUP_ALONE_FOR) core.pendingFill = null;
    if (!core.pendingFill || core.disposed || core.clientMode() !== 'app' || core.orbTarget === 'inside' || !state.accountKey || !core.memberShown(state) || core.busyAction !== null) return false;
    if (core.space !== 'solio') { core.enterSpace('solio', { fromSwitch: true }); return true; }
    if (!core.roomGo('oneclick')) return false;
    const { run } = core.pendingFill;
    core.pendingFill = null;
    run();
    return true;
  }
  /* 방이 없는 계정의 줄: 그 줄을 세운 계정이 지금 들어와 있고, 그 계정의 지금 답도 방이 없다고 할 때만(30분) */
  function aloneAppShown(state) {
    if (!core.aloneApp || !state.accountKey || core.aloneApp.account !== state.accountKey || now() - core.aloneApp.at >= core.BACKUP_ALONE_FOR) return false;
    const r = core.reads.backup;
    return r.account === state.accountKey && !!r.result && r.result.available !== true;
  }
  /* 낱말을 이을 수 있으면 잇는다. 화면이 바뀌었으면 true(그때만 다시 그린다. 로그인을 기다리는 동안 그리기를 되풀이하지 않는다) */
  function drainBackupTopic() {
    const topic = core.pendingBackupTopic;
    if (!topic || core.disposed) return false;
    const state = core.machine.read();
    // 로그아웃: 로그인 화면 위에 한 줄. 낱말은 들고 있다가 로그인해 들어오면 그 방을 연다
    if (core.clientMode() === 'portal') {
      if (!state.accountKey && ['auth', 'error', 'signing-in'].includes(state.phase) && !core.aloneAskAt) { core.aloneAskAt = now(); return true; }
      return false;
    }
    if (core.clientMode() !== 'app' || core.orbTarget === 'inside' || !state.accountKey) return false;
    // 다른 공간(PULSE · Workspace)을 보는 중이면 솔리오로 돌아온다. 낱말은 들고 있다가 들어온 뒤 연다(카본 workbackup-solio-one-ui-20261127 A7)
    if (core.space !== 'solio') { core.enterSpace('solio', { fromSwitch: true }); return true; }
    const r = core.reads.backup;
    // 답이 아직 없으면 읽기를 부탁하되, 읽기가 거듭 실패하는 동안 그리기 · 읽기가 쉬지 않고 돌지 않게 1초에 한 번까지만(Fable workbackup-solio-one-ui-20261127 상한 밖 P3)
    if (r.account !== state.accountKey || !r.result) {
      if (!r.loading && now() - core.drainReadAt >= ORB_TIMING.busyRetry) { core.drainReadAt = now(); core.syncRead('backup', { anywhere: true }); }
      return false;
    }
    core.pendingBackupTopic = null;
    core.aloneAskAt = 0;
    if (r.result.available !== true) { core.aloneApp = { at: now(), account: state.accountKey }; return true; }
    core.aloneApp = null;
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; }
    if (core.aside) { core.aside = null; core.rooms.close(); }
    // update 낱말은 설정 → 업데이트 줄을 펼쳐 연다. PC 앱과 자동 백업을 한곳에서 올린다(2026-12-07). 열 수 없으면 방 안의 그 화면을 연다
    if (topic === 'update' && core.inboxSettings('update', { openRow: true })) return true;
    core.todo.open = false;
    core.showProgram('backup');
    backupAction('backup-open', topic, { anywhere: true });
    return true;
  }
  /* 백업 방 안 엔진 화면의 자리. 백업 방이 화면에 있는지와 길(← 원클릭 › 이름) 아래 높이만 본체에 보낸다.
     엔진 화면은 본체가 화면을 열었고 호스트와 화면 파일이 준비됐을 때만 띄운다. 길이 서 있지 않으면 띄우지 않는다 */
  function syncBackupDoor(scene) {
    const api = readApi.backup;
    if (!api || typeof api.place !== 'function') return;
    core.doorScene = scene || null;
    const roomOn = !!scene && !core.disposed && scene.mode === 'app' && scene.layer === 'app' && core.space === 'solio' && scene.room?.prog === 'backup' && !core.aside && !core.switchOpen && !core.legacyKind && !core.todo.open && !core.inbox.open && !core.talkAs && !core.overlayAs && !core.nativeCovered()
      && core.busyAction === null && !core.isHidden() && core.orbAt === 'home' && core.orbTarget === 'home' && !!scene.room?.backup?.visible;
    const door = roomOn ? scene.room?.backup?.door : null;
    let top = 0;
    if (door) { let at = null; try { at = view.backupDoorTop?.(); } catch { at = null; } if (Number.isFinite(at)) top = Math.max(0, Math.min(160, Math.round(at))); }
    const next = { shown: roomOn && (!door || top > 0), top };
    const key = JSON.stringify(next);
    if (key === core.doorSent) return;
    core.doorSent = key;
    // 본체가 받지 않았으면(토큰 갱신 중 거절, 끊김) 보낸 값을 잊는다. 다음 그리기가 같은 자리를 다시 보낸다(워크플로우 계기판 GA3와 같다)
    const forget = () => { if (core.doorSent === key) core.doorSent = ''; };
    try { void Promise.resolve(api.place(next)).then(answer => { if (answer?.ok !== true) forget(); }, forget); } catch { core.doorSent = ''; }
  }
  /* 워크플로우 방 안 계기판 자리(12-02). 방이 화면에 있는지와 솔리오 머리 줄 아래 높이만 본체에 보낸다. 조건은 백업 방의 자리와 같다.
     다른 프로그램, 펼침, 곁방(설정 따위), 한 번에 처리 카드, PULSE와 Workspace, 옛 화면이 열리거나 창이 가려지면 곧바로 {shown:false}를 보내 계기판이 가리지 않게 한다.
     좁은 창에서 「다음 일」 줄이 창 아래로 내려가 있으면 그 높이(bottom)도 보낸다. 본체가 계기판 자리를 그만큼 줄여 단추를 덮지 않는다(GPT 검수 GA5).
     본체가 자리를 받지 않았으면(거절, 토큰 갱신 중의 SIGN_IN_REQUIRED, 끊김) 보낸 값을 잊는다. 다음 그리기가 같은 자리를 다시 보낸다(GPT 검수 GA3) */
  function syncWorkflowBoardDoor(scene) {
    const api = readApi.workflows;
    if (!api || typeof api.place !== 'function') return;
    core.boardScene = scene || null;
    const roomOn = !!scene && !core.disposed && scene.mode === 'app' && scene.layer === 'app' && core.space === 'solio' && scene.room?.prog === 'workflows' && !core.aside && !core.switchOpen && !core.legacyKind && !core.todo.open && !core.inbox.open && !core.talkAs && !core.overlayAs && !core.nativeCovered()
      && core.busyAction === null && !core.isHidden() && core.orbAt === 'home' && core.orbTarget === 'home' && !!scene.room?.workflows?.visible && scene.room.workflows.tab !== 'map';
    let top = 0, bottom = 0;
    if (roomOn) { let at = null; try { at = view.workflowBoardTop?.(); } catch { at = null; } if (Number.isFinite(at)) top = Math.max(0, Math.min(160, Math.round(at))); }
    if (top > 0) { let low = 0; try { low = view.workflowBoardBottom?.(); } catch { low = 0; } if (Number.isFinite(low)) bottom = Math.max(0, Math.min(160, Math.round(low))); }
    const shown = roomOn && top > 0;
    const next = shown && bottom > 0 ? { shown, top, bottom } : { shown, top: shown ? top : 0 };
    const key = JSON.stringify(next);
    if (key === core.boardSent) return;
    core.boardSent = key;
    const forget = () => { if (core.boardSent === key) core.boardSent = ''; };
    try { void Promise.resolve(api.place(next)).then(answer => { if (answer?.ok !== true) forget(); }, forget); } catch { core.boardSent = ''; }
  }

  function onPhaseChange(state, prev) {
    const { phase } = state;
    if (phase === 'welcome') core.focus('wake');
    else if (phase === 'auth') core.focus(prev === 'invite' ? 'code' : (state.authStatus === 'unconfigured' ? 'code' : 'signin'));
    else if (phase === 'signing-in') core.focus('cancel');
    else if (phase === 'workspace') core.focus('first-name');
    else if (phase === 'error' || phase === 'enter-error') core.focus('retry');
    else if (phase === 'checking' || phase === 'entering' || phase === 'purpose' || phase === 'entered') core.focus('root');
    else if (phase === 'invite') core.focus('cancel');
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    bandOn, embedVisible, syncEmbed, revealSpace, openFromMain, sayInSwitch, onEmbedEvent, onEmbedChange, onShareAsk, shareRoomShown,
    dropShare, answerShare, closeSpace, syncOffice, syncBackupPoll, backupAction, rsiUi, rsiResetUi, rsiAction, backupAlone,
    openBackupFromMain, fillStoreFromMain, openReplyFromMain, toToday, drainStoreFill, aloneAppShown, drainBackupTopic, syncBackupDoor, syncWorkflowBoardDoor,
    onPhaseChange,
  });
}
