/* 솔리오 「내 PC 보안 · 시작 앱 진단」 구역. 원클릭 방과 내 PC 진단 방의 맨 아래에 같은 것을 세운다.
   읽기만 한다. 고칠 곳은 정해진 Windows 설정 화면을 열어 손님이 직접 고친다. 결과는 회원이 바뀌면 바로 비운다 */
import { createFeatureKit, safeCall } from './office-feature-kit.mjs';
import { auditScene, codeSay } from './pc-audit-model.mjs';

export function mountPcAudit(host, api) {
  if (!host) return { show() {}, dispose() {} };
  let owner = '', gen = 0, seq = 0, snap = null, off = null, disposed = false, ui = {};
  const kit = createFeatureKit(host, e => act(e)), { el, btn } = kit;
  host.classList.add('oss-host', 'fx-host');
  host.setAttribute('role', 'region');
  host.setAttribute('aria-label', '내 PC 보안과 시작 앱 진단');

  function rowNode(name, say, where = '', cls = '') {
    const li = el('li', 'pa-row' + (cls ? ' ' + cls : '')), text = el('div', 'pa-text');
    text.append(el('b', '', name));
    if (say) text.append(el('p', '', say));
    if (where) text.append(el('small', '', where));
    li.append(text);
    return li;
  }
  function groupNode(g) {
    const box = el('section', 'pa-group'), head = btn('', 'group', g.id, 'pa-gh');
    head.setAttribute('aria-expanded', String(g.open));
    head.append(el('span', { caution: 'block', heavy: 'gold' }[g.id] || '', g.label), kit.num(g.count), el('span', 'pa-ch', g.open ? '접기' : '열기'));
    box.append(head);
    if (g.open) {
      // 그룹이 같은 설명을 가지면 머리말 아래 한 줄로만 둔다(무거운 앱)
      if (g.note) box.append(el('p', 'pa-gnote', g.note));
      const list = el('ul', 'pa-list');
      list.append(...g.items.map(i => rowNode(i.name, i.say, i.where)));
      box.append(list);
    }
    return box;
  }
  function build(sc) {
    // 꽉 찬 흰 단추는 화면에 하나다. 첫 진단 전에는 진단하기, 결과가 나오면 다시 진단은 선 단추로 물러난다
    const runCls = sc.done ? 'oss-ghost pa-run pa-again' : 'oss-pill pa-run';
    const runText = sc.busy ? '진단하는 중' : sc.done ? '다시 진단하기' : '내 PC 보안과 시작 앱 진단하기';
    const out = [kit.say([sc.say, sc.then]), btn(runText, 'run', '', runCls, sc.busy), kit.liveSpot()];
    if (!sc.done) return out;
    out.push(kit.jelly('진단 결과', [['보안 점검', 'security', sc.checks.length], ['시작 프로그램', 'startup', sc.total]], sc.tab, 'tab'));
    if (sc.tab === 'security') {
      const list = el('ul', 'pa-list');
      for (const c of sc.checks) {
        const li = rowNode(c.title, c.say, '', 'pa-check');
        li.append(el('span', 'pa-word ' + c.tone, c.word));
        // 설정 단추가 없는 행도 같은 열을 비워 둬 상태 글이 매 행 같은 세로축에 선다
        li.append(c.open ? btn(c.open[1], 'open', c.open[0], 'oss-ghost pa-open' + (c.tone === 'block' ? ' pa-hot' : '')) : el('span', 'pa-open pa-none'));
        list.append(li);
      }
      out.push(sc.hasSecurity ? list : el('p', 'pa-note', '보안 점검을 마치지 못했습니다. 다시 진단하세요.'));
      if (sc.win) out.push(el('p', 'pa-note', '설정 화면만 열고, 설정을 자동으로 바꾸지 않습니다.'));
      return out;
    }
    out.push(...sc.groups.map(groupNode));
    if (!sc.groups.length) out.push(el('p', 'pa-note', sc.hasStartup ? '확인된 시작 프로그램이 없습니다.' : '시작 프로그램을 확인하지 못했습니다. 다시 진단하세요.'));
    if (sc.win) {
      const foot = el('div', 'pa-foot');
      foot.append(el('p', 'pa-note', '작업 관리자의 시작 앱에서도 켜고 끌 수 있습니다. 자동으로 바꾸지 않습니다.'),
        btn('Windows 시작 앱 열기', 'open', 'startupapps', sc.startupPrimary ? 'oss-pill pa-primary' : 'oss-ghost'));
      out.push(foot);
    }
    return out;
  }
  const paint = () => { if (owner && !disposed) kit.render(auditScene(snap, ui), build, 'pa'); };
  async function load() {
    const g = gen, n = ++seq, r = await safeCall(api, 'snapshot');
    if (g !== gen || n !== seq || ui.busy) return;
    snap = r?.ok ? r : null;
    // 다시 읽기가 성공하면 앞서 남은 실패 안내를 비운다(R2B1-P2-3)
    ui.live = r?.ok ? '' : codeSay(r?.code);
    paint();
  }
  async function act({ act: a, arg }) {
    if (disposed || !owner) return;
    const held = gen;
    if (a === 'tab') { ui.tab = arg; return paint(); }
    if (a === 'group') { ui.groups = { ...ui.groups, [arg]: !auditScene(snap, ui).groups.find(g => g.id === arg)?.open }; return paint(); }
    if (a === 'open') {
      const r = await safeCall(api, 'openSetting', arg);
      if (held === gen) { ui.live = r?.ok ? '' : codeSay(r?.code); paint(); }
      return;
    }
    if (a !== 'run' || ui.busy) return;
    ui.busy = true; ui.live = ''; paint();
    const r = await safeCall(api, 'run', { scope: 'all' });
    if (held !== gen) return;
    ui.busy = false; seq++;
    // 한쪽만 실패하면 본체가 나머지 결과를 함께 준다
    if (r && 'security' in r) snap = r;
    else if (r?.code === 'SIGN_IN_REQUIRED' || r?.code === 'AUTH_CHANGED') snap = null;
    ui.live = r?.ok ? '' : codeSay(r?.code);
    paint();
  }
  function clear() { gen++; owner = ''; snap = null; ui = {}; off?.(); off = null; kit.render(null); }
  clear();
  return {
    show(next) {
      const key = !disposed && typeof api?.snapshot === 'function' && next ? String(next) : '';
      if (key === owner) return Promise.resolve();
      clear();
      if (!key) return Promise.resolve();
      owner = key;
      off = typeof api.onChanged === 'function' ? api.onChanged(() => { if (!ui.busy) void load(); }) : null;
      paint();
      return load();
    },
    dispose() { if (disposed) return; clear(); disposed = true; },
  };
}
