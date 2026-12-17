/* 솔리오 「내 PC 보안 · 시작 앱 진단」 구역. 업무 백업 방과 내 PC 진단 방의 맨 아래에 같은 것을 세운다.
   읽기만 한다. 고칠 곳은 정해진 Windows 설정 화면을 열어 손님이 직접 고친다. 결과는 회원이 바뀌면 바로 비운다.
   inspect(점검실 본체 점검, 2026-12-07)를 받으면 그 아래에 「비밀키 유출 위생과 AI 캐시」 구역이 더 선다(내 PC 진단 곁방) */
import { createFeatureKit, safeCall } from './office-feature-kit.mjs';
import { auditScene, codeSay, hygieneScene } from './pc-audit-model.mjs';

export function mountPcAudit(host, api, { inspect = null } = {}) {
  if (!host) return { show() {}, dispose() {} };
  let owner = '', gen = 0, seq = 0, snap = null, off = null, disposed = false, ui = {};
  // 비밀키 위생과 AI 캐시: 본체 점검 판과 그 구역의 화면 상태. 진단 다리가 없는 PC에서도 이 구역만은 선다
  const hyOn = !!inspect && typeof inspect.snapshot === 'function';
  const auditOn = typeof api?.snapshot === 'function';
  let hySnap = null, hySeq = 0, hyOff = null, hyUi = {};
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
  /* 비밀키 유출 위생과 AI 캐시 구역. 1px 헤어라인 줄만 쓰고, 꽉 찬 단추는 진단 쪽에 하나뿐이라 여기는 선 단추다 */
  function hygieneNode(h) {
    const box = el('section', 'pa-hy');
    box.setAttribute('aria-labelledby', 'pa-hy-h');
    const head = el('h3', 'pa-hy-h', '비밀키 유출 위생과 AI 캐시');
    head.id = 'pa-hy-h';
    const say = el('p', 'pa-hy-say ' + h.tone, h.say);
    box.append(head, say);
    if (h.then) box.append(el('p', 'pa-note pa-hy-then', h.then));
    box.append(btn(h.run, 'hy-run', '', 'oss-ghost pa-run pa-hy-run', h.running));
    if (h.items.length) {
      const list = el('ul', 'pa-list pa-hy-list');
      list.setAttribute('aria-label', '비밀키처럼 보이는 파일');
      for (const i of h.items) {
        const li = rowNode(i.file, `${i.repo ? i.repo + ' 저장소, ' : ''}${i.type}`, '', 'pa-hy-row');
        li.append(el('span', 'pa-word ' + (i.hot ? 'block' : 'gold'), i.kind));
        list.append(li);
      }
      box.append(list);
    }
    if (h.more) box.append(el('p', 'pa-note', h.more));
    if (h.cacheSay) {
      const cache = el('div', 'pa-hy-cache');
      cache.append(el('h4', 'pa-hy-sub', 'AI 캐시 실측'));
      if (h.caches.length) {
        const list = el('ul', 'pa-list pa-hy-list');
        list.setAttribute('aria-label', 'AI 캐시 크기');
        for (const c of h.caches) { const li = rowNode(c.label, '', '', 'pa-hy-row'); li.append(el('span', 'pa-word paper pa-hy-size', c.size)); list.append(li); }
        cache.append(list);
      }
      cache.append(el('p', 'pa-note', h.cacheSay + (h.caches.length ? '. 지우거나 옮기지 않고 크기만 쟀습니다.' : '')));
      box.append(cache);
    }
    if (h.live) { const p = el('p', 'pa-note pa-hy-live', h.live); p.setAttribute('role', 'status'); box.append(p); }
    return box;
  }
  function build(sc) {
    if (sc.hyOnly) return [hygieneNode(sc.hy)];
    const out = buildAudit(sc);
    if (sc.hy) out.push(hygieneNode(sc.hy));
    return out;
  }
  function buildAudit(sc) {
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
  const paint = () => {
    if (!owner || disposed) return;
    kit.render(auditOn ? { ...auditScene(snap, ui), ...(hyOn ? { hy: hygieneScene(hySnap, hyUi) } : {}) } : { hyOnly: true, hy: hygieneScene(hySnap, hyUi) }, build, 'pa');
  };
  async function loadHy() {
    if (!hyOn) return;
    const g = gen, n = ++hySeq, r = await safeCall(inspect, 'snapshot');
    if (g !== gen || n !== hySeq || hyUi.busy) return;
    if (r && r.ok !== false && 'pcHygiene' in r) hySnap = r;
    else if (r?.code === 'SIGN_IN_REQUIRED' || r?.code === 'AUTH_CHANGED') hySnap = null;
    paint();
  }
  async function load() {
    if (!auditOn) return;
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
    if (a === 'hy-run') {
      if (!hyOn || hyUi.busy) return;
      hyUi = { busy: true }; paint();
      const r = await safeCall(inspect, 'run', { scope: 'pc-hygiene' });
      if (held !== gen) return;
      hySeq++;
      if (r && 'pcHygiene' in r) hySnap = r;
      hyUi = { live: r && 'pcHygiene' in r ? (r.ok === false ? '일부를 확인하지 못했습니다. 다시 점검해 주세요.' : '') : '살피지 못했습니다. 잠시 뒤 다시 눌러 주세요.' };
      paint();
      return;
    }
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
  function clear() { gen++; owner = ''; snap = null; ui = {}; off?.(); off = null; hySnap = null; hyUi = {}; try { hyOff?.(); } catch { /* 무시 */ } hyOff = null; kit.render(null); }
  clear();
  return {
    show(next) {
      const key = !disposed && (auditOn || hyOn) && next ? String(next) : '';
      if (key === owner) return Promise.resolve();
      clear();
      if (!key) return Promise.resolve();
      owner = key;
      off = auditOn && typeof api.onChanged === 'function' ? api.onChanged(() => { if (!ui.busy) void load(); }) : null;
      if (hyOn && typeof inspect.onChanged === 'function') { try { const o = inspect.onChanged(() => { if (!hyUi.busy) void loadHy(); }); hyOff = typeof o === 'function' ? o : null; } catch { hyOff = null; } }
      paint();
      return Promise.all([load(), loadHy()]).then(() => {});
    },
    dispose() { if (disposed) return; clear(); disposed = true; },
  };
}
