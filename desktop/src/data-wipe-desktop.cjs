'use strict';
// 「이 PC의 내 자료 지우기」의 본체 쪽(솔리오 통합 합류 설계 5-1절 「삭제 입구」). 지우는 차례는 data-wipe.cjs가 돌리고, 여기서는 사람에게 묻는 창, 메인 창 새로고침, 결과 알림을 맡는다.
// 화면이 건네는 것은 칸 이름뿐이다. 누구의 자료인지는 본체의 계정 열쇠에서 읽는다.
const {createDataWipe} = require('./data-wipe.cjs');

const NAMES = Object.freeze({
  chief: '솔리오 치프', shortform: '가게 숏폼', pick: 'Solio Pick', motif: '내 모티프', egress: 'AI 전송 동의 기록',
  office: '사무실과 맡긴 일', bizplan: '사업계획서', canon: '사업계획서 정본', design: '디자인실', mail: '메일 연결과 읽은 기록', handoff: '책상 정리 기록', idea: '아이디어 회의 기록',
  mentor: '멘토 피드백', prefs: '솔리오 설정', bots: '지원사업 찾기', std: '점검과 봇 설정', workflow: '협업 흐름 설정', ops: '사업 자료 연결과 처리 기록', 'site-probe': '내 사이트 점검', calls: '통화에서 받아쓴 손님 질문', billing: '결제 비서', chatgpt: 'ChatGPT 연결', estimate: '견적 비서', draft: '쓰던 메모', care: '알림 설정',
});
const BOTH = ['chief', 'pick', 'motif', 'egress'];
const COMPANY = ['office', 'shortform', 'bizplan', 'canon', 'design', 'mail', 'handoff', 'idea'];
const MEMBER = ['mentor', 'prefs', 'bots', 'std', 'workflow', 'ops', 'site-probe', 'billing', 'chatgpt', 'estimate', 'draft', 'care'];
const nameOf = product => NAMES[product] || product;
const listed = products => products.map(nameOf).join(', ');

const FOLDERS = '사무실 부서로 고른 폴더의 파일은 앱 밖에 있어 지우지 않습니다.';
const RELOAD = '지우는 칸에서 만들던 영상과 돌던 일은 멈추고, 이 창을 새로 띄웁니다. 저장하지 않은 글은 사라지고, 지운 자료는 되돌릴 수 없습니다.';
/* added: 등록부가 맡은 제품. 회원의 것은 MEMBER가 이미 말하므로 거른다. 칸만 지우는 창이 남는 자료를 지운다고 말하지 않는다 */
function confirmText(kind, compartment, added = []) {
  const extra = added.filter(product => !MEMBER.includes(product));
  if (kind === 'member') return {
    message: '이 PC에 저장된 내 자료를 모두 지울까요?',
    detail: [`개인 칸과 회사 칸의 자료를 함께 지웁니다.\n${listed([...BOTH, ...COMPANY, ...extra])}`, `이 계정으로 저장한 설정도 지웁니다.\n${listed(MEMBER)}`, '매출 전용 폴더에 넣은 CSV 원본과 내보낸 파일도 함께 지웁니다.', FOLDERS, RELOAD].join('\n\n'),
    button: '모두 지우기',
  };
  if (compartment === 'company') return {
    message: '회사 칸의 자료를 지울까요?',
    detail: [`사무실에 맡긴 일과 결과는 하나도 남기지 않고 모두 지웁니다. 개인 일로 맡긴 것도 함께 지워집니다.`, `함께 지우는 자료\n${listed([...COMPANY, ...BOTH, ...extra])}`, FOLDERS, RELOAD].join('\n\n'),
    button: '회사 칸 지우기',
  };
  return {message: '개인 칸의 자료를 지울까요?', detail: [`지우는 자료\n${listed([...BOTH, ...extra])}`, '회사 칸의 자료와 사무실에 맡긴 일은 그대로 둡니다.', RELOAD].join('\n\n'), button: '개인 칸 지우기'};
}
/* 결과 알림. 보일 것이 없으면 null. 줄여 보인 목록이 있으면 all에 모든 자리를 담는다. 그 자리를 적은 기록은 함께 지워져 다시 볼 곳이 없다 */
function resultText(result) {
  const {kind, scope, failed, leftovers} = result;
  // 확인 토큰이 낡았거나 입력이 어긋나 시작도 못 한 자기 지우기는 그 방이 스스로 알린다
  // 그래도 앱 밖에 남긴 파일의 자리를 받아 왔으면 알린다. 그 자리를 적은 기록은 이미 지워졌을 수 있다
  if (kind === 'product' && !result.preserved?.length && failed.some(f => /TOKEN_INVALID$|^VALUE$|^AUTH_CHANGED$|^SIGN_IN_REQUIRED$/.test(f.code || ''))) return null;
  const what = kind === 'product' ? nameOf(scope.product) + ' 자료' : kind === 'member' ? '이 PC에 저장된 내 자료' : (scope.compartment === 'company' ? '회사' : '개인') + ' 칸의 자료';
  const parts = [], unknown = failed.filter(f => f.path && f.code === 'OWNER_UNKNOWN'), stuck = failed.filter(f => f.path && f.code !== 'OWNER_UNKNOWN');
  const kept = failed.filter(f => f.code === 'NOTICES_UNREAD'), others = [...new Set(failed.filter(f => !f.path && f.product && f.code !== 'NOTICES_UNREAD' && f.code !== 'AUTH_CHANGED').map(f => nameOf(f.product)))];
  const every = [];
  let cut = false;
  const lines = rows => { every.push(...rows); if (rows.length > 8) cut = true; return rows.slice(0, 8).join('\n') + (rows.length > 8 ? `\n그 밖에 ${rows.length - 8}개` : ''); };
  if (stuck.length) parts.push(`다른 프로그램이 쓰고 있어 남은 자료입니다. 그 프로그램을 닫고 다시 지워 주세요.\n${lines(stuck.map(f => f.path))}`);
  if (unknown.length) parts.push(`누구의 자료인지 확인하지 못해 남겨 둔 파일이 있는 폴더입니다.\n${lines(unknown.map(f => f.path))}`);
  if (kept.length) parts.push(`앱 밖에 남긴 파일의 자리를 다 읽지 못해 지우지 않은 기능입니다. 잠시 뒤 다시 지워 주세요. 그때는 읽지 못해도 지우기를 고를 수 있습니다.\n${kept.map(f => nameOf(f.product)).join(', ')}`);
  // 고객 폴더에 만들다 만 파일은 앱이 지우지 않는다. 그 안내를 든 기록은 함께 지워지므로 지금 자리를 알린다
  const left = (Array.isArray(result.preserved) ? result.preserved : []).filter(p => typeof p?.path === 'string');
  // 저장을 마쳤지만 Mac 잠금을 풀지 못한 완성 파일은 따로 알린다. 미완성 파일에 잠금이 남았을 수 있으면 푸는 길을 덧붙인다
  const doneLocked = left.filter(p => p.classification === 'exported_completed_lock_pending');
  const made = left.filter(p => p.classification === 'confirmed_incomplete_artifact');
  const unsure = left.filter(p => p.classification !== 'confirmed_incomplete_artifact' && p.classification !== 'exported_completed_lock_pending');
  if (made.length > 0) parts.push(made.some(p => p.lockMayRemain === true)
    ? `저장하다 멈춘 파일이 남아 있습니다. 앱 밖의 파일이라 지우지 않았으니, 필요 없으면 직접 지워 주세요. 지워지지 않으면 Mac Finder에서 파일 정보 가져오기를 열어 잠금 체크를 해제해 주세요.\n${lines(made.map(p => p.path))}`
    : `저장하다 멈춘 파일이 남아 있습니다. 앱 밖의 파일이라 지우지 않았으니, 필요 없으면 직접 지워 주세요.\n${lines(made.map(p => p.path))}`);
  if (unsure.length > 0) parts.push(unsure.some(p => p.lockMayRemain === true)
    ? `저장하다 멈춘 자리에 있지만 이 앱이 만든 파일인지 확인하지 못했습니다. 열어 보고 정해 주세요. 수정이나 삭제가 안 될 때는 Mac Finder에서 파일 정보 가져오기를 열어 잠금 체크를 해제해 주세요.\n${lines(unsure.map(p => p.path))}`
    : `저장하다 멈춘 자리에 있지만 이 앱이 만든 파일인지 확인하지 못했습니다. 열어 보고 정해 주세요.\n${lines(unsure.map(p => p.path))}`);
  if (doneLocked.length > 0) parts.push(`저장을 마친 완성 파일에 잠금이 남아 있을 수 있습니다. 이미 저장이 끝난 파일이라 다시 저장할 필요는 없으며, 수정이나 삭제가 안 될 때만 Mac Finder에서 파일 정보 가져오기를 열어 잠금 체크를 해제해 주세요.\n${lines(doneLocked.map(p => p.path))}`);
  if (result.unreadable?.length) parts.push(`깨진 기록이 있어, 저장하다 멈춘 파일이 앱 밖에 남았는지 다 확인하지 못했습니다. 영상을 저장하던 폴더를 한번 살펴봐 주세요.\n${result.unreadable.map(nameOf).join(', ')}`);
  if (result.later) parts.push('지운 자료 가운데 다른 프로그램이 쓰고 있던 것은 앱을 다시 켜면 마저 지웁니다.');
  if (failed.some(f => f.step === 'reload')) parts.push('창을 새로 띄우지 못해, 지운 자리를 잠가 두었습니다. 앱을 껐다가 다시 켜 주세요.');
  if (others.length) parts.push(`깨끗이 비우지 못한 기능입니다. 앱을 다시 켜면 새로 시작합니다.\n${others.join(', ')}`);
  if (leftovers?.count) parts.push(`예전 판이 남긴 메일 작업 폴더가 ${leftovers.count}개 있습니다. 누구의 것인지 적혀 있지 않아 지우지 않았습니다. 아래 폴더에서 이름이 ${leftovers.prefix}로 시작하는 것을 찾아 필요 없으면 직접 지워 주세요.\n${leftovers.dir}`);
  return {type: failed.length ? 'warning' : 'info', message: failed.length ? `${what}를 다 지우지 못했습니다.` : `${what}를 지웠습니다.`, detail: parts.join('\n\n'), all: cut ? every.join('\n') : null};
}

/*
 * services(): 손 배선 서비스의 대체 수명 함수 목록 [{product, compartments, wipeVolatile}]. 등록부 제품은 registry가 낸다
 * invalidate(scope): 그 범위의 곁창과 작업 표를 무효로 한다
 * block(product): RAM을 비우지 못한 제품
 * onAccount(listener): 계정 상태를 알릴 때마다 listener(false), 메인 창이 그 열쇠를 확인하면 listener(true). 회원이 바뀌면 열린 결과 알림을 닫아 미뤄 두고, 그 회원이 돌아와 화면까지 바뀐 뒤에 보인다
 * settled(): 메인 창이 지금 회원의 화면을 보이고 있는가. 아니면 결과 알림을 listener(true)까지 미룬다
 * republish(): 끝난 뒤 지금 계정 상태를 한 번 더 알린다. 새 화면이 잠금에 걸렸던 조회를 다시 읽고, 새로 만든 서비스가 지금 회원을 안다
 */
function createDesktopDataWipe({userData, dialog, getWindow, readKey, sameKey, services, invalidate, block, republish, seeds, onAccount = null, settled = () => true, copy = null, decrypt = null, extraNames = () => [], create = createDataWipe, loadMs = 10_000, crashMs = 3000}) {
  let reloading = false, loaded = null;
  const waiting = new Map(); // 회원 → 그 회원이 자리를 비운 사이 끝난 지우기의 알림. 앞 회원의 파일 자리를 다음 회원에게 보이지 않는다
  const unread = new Map(); // 회원 → 지난번에 안내를 읽지 못해 남긴 기능. 다음 지우기에서 그래도 지울지 묻는다
  const opened = new Set(); // 떠 있는 결과 알림 {member, close}
  const win = () => { const window = getWindow(); return window && !window.isDestroyed() ? window : null; };
  const box = options => { const window = win(), value = {title: '이 PC의 자료', noLink: true, ...options}; return window ? dialog.showMessageBox(window, value) : dialog.showMessageBox(value); };
  async function tell(member, text) {
    const later = () => waiting.set(member, [...(waiting.get(member) || []), text]);
    // 지금 회원의 것이고 화면도 그 회원의 것일 때만 띄운다. 새 결과와 미뤄 둔 결과가 같은 길을 지난다
    if (readKey().member !== member || !settled()) { later(); return; }
    const row = {member, close: new AbortController()};
    opened.add(row);
    let answer;
    try { answer = await box({signal: row.close.signal, type: text.type, message: text.message, detail: text.detail, buttons: text.all && copy ? ['확인', '모든 경로 복사'] : ['확인'], defaultId: 0, cancelId: 0}); } finally { opened.delete(row); }
    // 보던 중에 회원이 바뀌었으면 누른 것으로 보지 않고 그 회원에게 다시 보인다
    if (row.close.signal.aborted || readKey().member !== member) { later(); return; }
    if (text.all && copy && answer?.response === 1) copy(text.all);
  }
  onAccount?.(shown => {
    const {member} = readKey();
    for (const row of opened) if (row.member !== member) row.close.abort();
    const texts = shown && member ? waiting.get(member) : null;
    if (!texts) return;
    waiting.delete(member);
    void (async () => { for (const text of texts) await tell(member, text); })().catch(() => {});
  });
  const wipe = create({userData, services, seeds, decrypt, hooks: {
    invalidate,
    reload() {
      const window = win();
      if (!window) return;
      const contents = window.webContents;
      reloading = true;
      loaded = new Promise((resolve, reject) => {
        let timer = null, replaced = false;
        const moved = () => { replaced = true; };
        // 새 문서로 바뀐 뒤의 완료만 본다. 새로고침 직전에 끝난 옛 문서의 늦은 완료 소식으로 잠금을 풀지 않는다
        const finished = () => { if (replaced) end(); };
        const end = () => { clearTimeout(timer); reloading = false; contents.removeListener('did-finish-load', finished); contents.removeListener('destroyed', end); contents.removeListener('did-navigate', moved); contents.removeListener('render-process-gone', gone); resolve(); };
        const again = () => { try { contents.reload(); } catch { /* 이미 닫힌 창 */ } };
        const gone = () => { again(); end(); };
        timer = setTimeout(() => {
          // 상한까지 옛 페이지가 그대로면 잠금을 풀기 전에 그 페이지부터 끝낸다. 쓰던 글을 들고 있어 풀린 뒤에 다시 저장할 수 있다
          if (replaced || contents.isDestroyed?.()) { end(); return; }
          // 끝났다는 소식을 듣고 나서 푼다. 그래도 끝나지 않으면 다 지우지 못한 것으로 알리고, 그 범위는 옛 페이지가 사라질 때(released)까지 잠근 채 둔다
          contents.once('render-process-gone', gone);
          timer = setTimeout(() => { if (!replaced) {
            const released = new Promise(free => { for (const name of ['render-process-gone', 'did-navigate', 'destroyed']) contents.once(name, free); });
            reject(Object.assign(new Error('RELOAD_STUCK'), {code: 'RELOAD_STUCK', released}));
            again();
          } end(); }, crashMs);
          try { contents.forcefullyCrashRenderer(); } catch { /* 이미 닫힌 창 */ }
        }, loadMs);
        contents.on('did-finish-load', finished); contents.once('destroyed', end); contents.once('did-navigate', moved);
      });
      loaded.catch(() => {}); // 기다리는 쪽이 늦게 물어도 놓친 거절로 세지 않는다
      contents.reload();
    },
    reloaded: () => loaded,
    blockProduct: block,
    async confirm(kind, scope) {
      const before = readKey(), text = confirmText(kind, scope.compartment, extraNames());
      const left = [...(unread.get(scope.member) || [])].filter(product => scope.compartment !== 'personal' || BOTH.includes(product));
      const detail = left.length ? `지난번에 앱 밖에 남긴 파일의 자리를 읽지 못해 지우지 않은 기능이 있습니다. 「읽지 못해도 지우기」를 고르면 그 자리를 알려 드리지 못하더라도 함께 지웁니다.\n${listed(left)}\n\n${text.detail}` : text.detail;
      const answer = await box({type: 'warning', message: text.message, detail, buttons: ['그만두기', text.button, ...(left.length ? ['읽지 못해도 지우기'] : [])], defaultId: 0, cancelId: 0});
      // 묻는 동안 계정이 바뀌었으면 앞 회원의 답으로 지우지 않는다
      if (!sameKey(before, readKey())) return false;
      return answer.response === 2 && left.length ? 'force' : answer.response === 1;
    },
    async notify(result) {
      republish();
      const {member, compartment} = result.scope, kept = result.failed.filter(f => f.code === 'NOTICES_UNREAD').map(f => f.product);
      // 칸을 나눠 든 기능이 다른 칸에 남긴 것은 그대로 둔다. 회원 전체를 지웠거나 회사 칸만 쓰는 기능이면 이번 결과가 지금 상태다
      if (result.kind !== 'product') { const still = new Set(compartment === 'personal' ? [...(unread.get(member) || []), ...kept] : kept); if (still.size) unread.set(member, still); else unread.delete(member); }
      const text = resultText(result);
      if (text) await tell(result.scope.member, text);
    },
  }});
  const mine = work => { const key = readKey(); return key.member ? work(key.member, key) : {ok: false, code: 'SIGN_IN_REQUIRED'}; };
  return {
    member: async () => mine(member => wipe.member(member)),
    compartment: async id => (id === 'personal' || id === 'company' ? mine(member => wipe.compartment(member, id)) : {ok: false, code: 'VALUE'}),
    /* 치프와 숏폼의 자기 지우기. compartment가 null이면 그 제품의 모든 칸이다.
       ready: 확인 열쇠가 지금 맞는가. 아니면 잠그지 않고 그 제품에 그대로 넘긴다(거절하거나 앞서 지운 답을 다시 줄 뿐 지우지 않는다). 지나간 열쇠로 돌던 일이 끊기지 않는다.
       확인하지 못했거나 그사이 계정이 바뀌었으면 제품도 부르지 않는다 */
    product: async (product, compartment, work, ready = null) => mine(async (member, key) => {
      let go = true;
      try { if (ready) go = await ready() !== false; } catch (error) { return {ok: false, code: typeof error?.code === 'string' ? error.code : 'NOT_AVAILABLE'}; }
      if (!sameKey(key, readKey())) return {ok: false, code: 'AUTH_CHANGED'};
      return go ? wipe.product({member, compartment, product}, work) : work();
    }),
    sweep: () => wipe.sweep(),
    /* 지우느라 새로고침하는 동안에는 「저장하지 않은 메모」를 다시 묻지 않는다. 확인 창에서 이미 밝혔다 */
    reloading: () => reloading,
  };
}

module.exports = {createDesktopDataWipe, confirmText, resultText, NAMES};
