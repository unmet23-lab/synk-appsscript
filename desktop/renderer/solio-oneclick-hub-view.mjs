/* 솔리오 「원클릭」 통합 허브와 전역 명령 팔레트(Ctrl+K)의 화면(docs/디자인/솔리오_로비리디자인_20261206/설계.md 4절).
   장면은 solio-oneclick-hub.mjs가 짓고, 이 모듈은 그리기와 자판만 맡는다. 실행은 send({ act: 'run', run })로 컨트롤러의 oneclick-run에 간다.
   허브: 지갑 카드 한 장(뒤 카드 띠 하나) 안에 큰 제목, 대상 부서 고르기, 찾기 칸, 세 묶음의 1px 선 목록.
   팔레트: 가운데 모달 하나. 입력칸에 초점, 위아래 화살표로 고르고 Enter로 실행, Esc나 바깥 누름으로 닫고 연 자리로 초점을 돌린다 */
import { filterOneclickHub, buildCommandPalette, ONECLICK_EMPTY } from './solio-oneclick-hub.mjs';

const SEARCH_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="M11 11l3.5 3.5"/></svg>';

function mk(doc, tag, cls, txt) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined && txt !== null) n.textContent = txt;
  return n;
}
const setText = (n, t) => { if (n && n.textContent !== t) n.textContent = t; };

/* 허브. host는 [data-room="solio-oneclick"] 방이다 */
export function createOneclickHubView(host, send, doc) {
  if (!host || !doc) return { render() {}, focusHead() {}, focusSearch() {}, dispose() {} };
  host.replaceChildren();
  const deck = mk(doc, 'div', 'oc-deck');
  const back = mk(doc, 'button', 'oc-back');
  back.type = 'button';
  back.dataset.ocNext = '';
  back.hidden = true;
  const backNo = mk(doc, 'b', '', '01'), backSay = mk(doc, 'span', ''), backWhere = mk(doc, 'em', '', '오늘 탭에 있습니다');
  back.append(backNo, backSay, backWhere);
  const card = mk(doc, 'article', 'oc-card');
  card.setAttribute('aria-labelledby', 'orb-oc-title');
  const body = mk(doc, 'div', 'oc-body');
  const headRow = mk(doc, 'div', 'oc-headrow');
  const headText = mk(doc, 'div', 'oc-headtext');
  const meta = mk(doc, 'p', 'oc-meta');
  const metaLead = mk(doc, 'span', '');
  meta.append(doc.createTextNode('원클릭 '), metaLead);
  const title = mk(doc, 'h1', 'oc-title');
  title.id = 'orb-oc-title';
  title.tabIndex = -1;
  title.dataset.ocTitle = '';
  headText.append(meta, title);
  const deptBox = mk(doc, 'div', 'oc-dept');
  const deptLabel = mk(doc, 'label', 'oc-dept-l');
  const deptName = mk(doc, 'span', 'oc-dept-n', '대상 부서');
  const deptSel = mk(doc, 'select', 'oc-dept-s');
  deptSel.dataset.ocDept = '';
  deptLabel.append(deptName, deptSel);
  const deptAdd = mk(doc, 'button', 'oc-dept-add', '부서 만들기');
  deptAdd.type = 'button';
  deptAdd.dataset.ocDeptAdd = '';
  deptBox.append(deptLabel, deptAdd);
  headRow.append(headText, deptBox);
  const search = mk(doc, 'label', 'oc-search');
  search.innerHTML = SEARCH_ICON;
  const sr = mk(doc, 'span', 'sr', '원클릭 찾기');
  const input = mk(doc, 'input', '');
  input.type = 'search';
  input.placeholder = '무엇을 해 둘까요? 예: 백업, 공모전';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.dataset.ocSearch = '';
  // 찾기 칸 안에는 단축키 표시를 두지 않는다. 바로 위 머리 오른쪽 「찾기 Ctrl K」와 겹친다(카본 맹검 V2-a)
  search.append(sr, input);
  const groupsEl = mk(doc, 'div', 'oc-groups');
  groupsEl.dataset.ocGroups = '';
  const empty = mk(doc, 'p', 'oc-empty', ONECLICK_EMPTY);
  empty.hidden = true;
  empty.setAttribute('role', 'status');
  body.append(headRow, search, groupsEl, empty);
  card.append(body);
  deck.append(back, card);
  host.append(deck);

  let hub = null, query = '', groupsKey = '', deptKey = '';
  const runs = new Map();

  function paintGroups() {
    const shown = hub ? filterOneclickHub(hub, query) : null;
    const groups = shown?.groups || [];
    const key = JSON.stringify(groups.map(g => [g.key, g.items.map(i => [i.key, i.name, i.desc, i.status, i.deptName || '', JSON.stringify(i.run)])]));
    if (key !== groupsKey) {
      const fa = doc.activeElement, had = fa && groupsEl.contains(fa) ? fa.dataset.ocRun : null;
      groupsKey = key;
      runs.clear();
      groupsEl.replaceChildren(...groups.map(g => {
        const sec = mk(doc, 'section', 'oc-group');
        sec.dataset.ocGroup = g.key;
        const h = mk(doc, 'h3', 'oc-gh', g.label);
        const n = mk(doc, 'b', '', String(g.items.length));
        h.append(n);
        const ul = mk(doc, 'ul', 'oc-list');
        for (const it of g.items) {
          runs.set(it.key, it.run);
          const li = mk(doc, 'li', '');
          const b = mk(doc, 'button', 'oc-item');
          b.type = 'button';
          b.dataset.ocRun = it.key;
          const nm = mk(doc, 'span', 'oc-nm');
          const open = mk(doc, 'span', 'oc-open', '열기 ›');
          open.setAttribute('aria-hidden', 'true');
          nm.append(mk(doc, 'span', 'oc-nm-t', it.name), open);
          const ds = mk(doc, 'span', 'oc-ds', it.desc);
          b.append(nm, ds);
          // 부서가 고른 채인 부서 기능은 상태 줄을 비운다(같은 「개발부에서 엽니다」가 여덟 번 서지 않게, 카본 맹검 V2-c). 읽는 이름에는 부서를 넣는다
          if (it.status) b.append(mk(doc, 'span', 'oc-st' + (it.needsDept ? ' warn' : ''), it.status));
          b.setAttribute('aria-label', [it.name, it.desc, it.status, it.deptName ? `${it.deptName}에서 엽니다` : ''].filter(Boolean).join(', '));
          li.append(b);
          ul.append(li);
        }
        sec.append(h, ul);
        return sec;
      }));
      if (had) groupsEl.querySelector(`[data-oc-run="${had}"]`)?.focus?.({ preventScroll: true });
    }
    empty.hidden = !(hub && groups.length === 0);
  }
  function paintDept() {
    const list = hub?.departments || [];
    const key = JSON.stringify([list.map(d => [d.id, d.name]), hub?.activeDeptId || '', !!hub?.deptNeeded, !!hub?.officeOn]);
    if (key === deptKey) return;
    deptKey = key;
    deptLabel.hidden = list.length === 0;
    deptAdd.hidden = !hub?.deptNeeded;
    deptBox.hidden = deptLabel.hidden && deptAdd.hidden;
    deptSel.replaceChildren(...list.map(d => { const o = mk(doc, 'option', '', d.name); o.value = d.id; return o; }));
    if (hub?.activeDeptId) deptSel.value = hub.activeDeptId;
  }

  const onClick = event => {
    const t = event.target;
    const item = t?.closest?.('[data-oc-run]');
    if (item && host.contains(item)) { event.preventDefault(); event.stopPropagation(); const run = runs.get(item.dataset.ocRun); if (run) send({ act: 'run', run }); return; }
    if (t?.closest?.('[data-oc-dept-add]')) { event.preventDefault(); event.stopPropagation(); send({ act: 'run', run: { kind: 'office-add' } }); return; }
    if (t?.closest?.('[data-oc-next]')) { event.preventDefault(); event.stopPropagation(); send({ act: 'run', run: { kind: 'nav', target: 'work' } }); }
  };
  const onChange = event => { if (event.target === deptSel) send({ act: 'dept', id: deptSel.value }); };
  const onInput = event => { if (event.target === input) { query = input.value; paintGroups(); } };
  const onKey = event => {
    if (event.isComposing) return;
    const items = [...groupsEl.querySelectorAll('[data-oc-run]')];
    if (event.target === input) {
      if (event.key === 'Enter') { event.preventDefault(); const first = items[0]; if (first) { const run = runs.get(first.dataset.ocRun); if (run) send({ act: 'run', run }); } return; }
      if (event.key === 'ArrowDown' && items[0]) { event.preventDefault(); items[0].focus({ preventScroll: false }); return; }
      if (event.key === 'Escape' && input.value) { event.preventDefault(); event.stopPropagation(); input.value = ''; query = ''; paintGroups(); }
      return;
    }
    const i = items.indexOf(event.target);
    if (i < 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const j = i + (event.key === 'ArrowDown' ? 1 : -1);
      if (j < 0) input.focus(); else items[Math.min(items.length - 1, j)].focus();
    }
  };
  host.addEventListener('click', onClick);
  host.addEventListener('change', onChange);
  host.addEventListener('input', onInput);
  host.addEventListener('keydown', onKey);

  return {
    render(next) {
      hub = next && next.visible ? next : null;
      if (!hub) return;
      setText(title, hub.title);
      setText(metaLead, hub.lead || '');
      back.hidden = !hub.next;
      setText(backSay, hub.next || '');
      back.setAttribute('aria-label', hub.next ? `오늘 1순위 일: ${hub.next}. 오늘 탭으로 가기` : '오늘 탭으로 가기');
      paintDept();
      paintGroups();
    },
    focusHead() { try { title.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } },
    focusSearch() { try { input.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } },
    dispose() {
      host.removeEventListener('click', onClick);
      host.removeEventListener('change', onChange);
      host.removeEventListener('input', onInput);
      host.removeEventListener('keydown', onKey);
    },
  };
}

/* 전역 명령 팔레트. host는 [data-command-palette] 덮개다. model()은 buildCommandPalette가 받는 칸({ hub, checkupSubnav, officeSubnav, place, theme, … })을 돌려준다.
   onToggle(open)은 열고 닫을 때마다 불린다. 컨트롤러가 네이티브 화면(워크플로우 계기판, 백업 엔진)을 그동안 내린다(GPT 검수 GA3) */
const isNode = n => !!n && typeof n.nodeType === 'number';

export function createCommandPaletteView(host, { doc, model = () => ({}), run = () => false, onToggle = () => {}, reduced = () => false } = {}) {
  if (!host || !doc) return { open: () => false, close: () => false, isOpen: () => false, dispose() {} };
  host.replaceChildren();
  host.hidden = true;
  const panel = mk(doc, 'div', 'cmdk-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', '찾기');
  const box = mk(doc, 'label', 'cmdk-search');
  box.innerHTML = SEARCH_ICON;
  const input = mk(doc, 'input', '');
  input.type = 'text';
  input.dataset.cmdkInput = '';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = '어디든 찾기: 견적, 백업, 설정';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-controls', 'orb-cmdk-list');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-label', '찾을 낱말');
  const esc = mk(doc, 'kbd', 'cmdk-kbd', 'Esc');
  box.append(input, esc);
  const list = mk(doc, 'ul', 'cmdk-list');
  list.id = 'orb-cmdk-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', '찾은 것');
  list.dataset.cmdkList = '';
  const empty = mk(doc, 'p', 'cmdk-empty', ONECLICK_EMPTY);
  empty.hidden = true;
  empty.setAttribute('role', 'status');
  const foot = mk(doc, 'p', 'cmdk-foot');
  foot.append(mk(doc, 'span', '', '↑↓ 고르기'), mk(doc, 'span', '', 'Enter 실행'), mk(doc, 'span', '', 'Esc 닫기'));
  panel.append(box, list, empty, foot);
  host.append(panel);

  // 고른 줄은 자리(sel)와 함께 그 항목의 id(selId)로 기억한다. 도구가 늦게 와 목록이 다시 그려져도 고른 명령이 다른 줄로 튀지 않는다(GPT 검수 GB4)
  let open = false, items = [], sel = 0, selId = null, returnTo = null, every = false;
  const toggled = v => { try { onToggle(v); } catch { /* 네이티브 화면 자리는 다음 그리기가 맞춘다 */ } };
  // 새로 열릴 때 한 번만 덮개와 판을 1px 결로 세운다. 이미 열린 동안 다시 그릴 때는 세우지 않아 타이핑 중 목록이 깜빡이지 않는다
  // 7번째 이후 줄 108ms 지연 + 180ms 재생 = 288ms를 여유 있게 덮는다(카본 A3)
  const ENTER_MS = 300;
  let enterTimer = 0;
  const motionOff = () => { try { return reduced() === true; } catch { return false; } };
  function clearEnter() {
    if (enterTimer) { clearTimeout(enterTimer); enterTimer = 0; }
    if (host.dataset.cmdkEnter !== undefined) delete host.dataset.cmdkEnter;
  }

  function paint() {
    const m = model() || {};
    // 장면이 넘긴 칸을 모두 넘긴다. 사무실 하위 방만 넘기고 나머지를 버리던 옛 길을 바로잡았다(메뉴 정리 1단계 3-7절)
    const p = buildCommandPalette({ ...m, query: input.value, every, theme: m.theme || 'light' });
    items = p.items;
    const kept = selId === null ? -1 : items.findIndex(it => it.id === selId);
    if (kept >= 0) sel = kept;
    else if (sel >= items.length) sel = Math.max(0, items.length - 1);
    selId = items[sel]?.id ?? null;
    let lastSection = '';
    const typed = !!input.value.trim();
    list.replaceChildren(...items.map((it, i) => {
      const li = mk(doc, 'li', 'cmdk-item' + (it.section !== lastSection ? ' first' : ''));
      li.id = 'orb-cmdk-' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === sel));
      li.dataset.cmdkIndex = String(i);
      const heads = it.section !== lastSection;
      if (heads) li.dataset.section = it.section;
      lastSection = it.section;
      // 낱말 없이 볼 때 구역 이름은 그 구역의 첫 줄에만 적는다. 같은 이름이 줄마다 서지 않게
      li.append(mk(doc, 'span', 'cmdk-l', it.label), mk(doc, 'span', 'cmdk-h', it.hint || ''), mk(doc, 'span', 'cmdk-s', typed || heads ? it.section : ''));
      return li;
    }));
    empty.hidden = items.length > 0;
    if (items.length) input.setAttribute('aria-activedescendant', 'orb-cmdk-' + sel); else input.removeAttribute('aria-activedescendant');
  }
  function move(d) {
    if (!items.length) return;
    sel = (sel + d + items.length) % items.length;
    selId = items[sel]?.id ?? null;
    for (const li of list.children) li.setAttribute('aria-selected', String(li.dataset.cmdkIndex === String(sel)));
    input.setAttribute('aria-activedescendant', 'orb-cmdk-' + sel);
    list.children[sel]?.scrollIntoView?.({ block: 'nearest' });
  }
  function choose(i) {
    const it = items[i];
    if (!it) return false;
    // 「모두 보기」는 창을 닫지 않고 그 자리에서 편다. 고른 줄은 새로 나온 첫 줄이다
    if (it.run?.kind === 'every') { every = true; clearEnter(); sel = i; selId = null; paint(); list.children[sel]?.scrollIntoView?.({ block: 'nearest' }); return true; }
    const back = returnTo;
    close({ restore: false });
    // 매출 관리는 닫힐 때 앞서 초점이 있던 곳으로 돌아간다. 사라질 찾기 칸 대신 찾기를 연 자리를 먼저 세워 둔다
    if (back && it.run?.kind === 'revenue') { try { back.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
    const ok = run(it.run);
    // 실패했거나, 화면을 떠나지 않는 명령(테마 바꾸기)이었거나, 실행 뒤 초점이 어디에도 없으면 연 자리로 돌린다(GPT 검수 GB8)
    const lost = !doc.activeElement || doc.activeElement === doc.body || host.contains(doc.activeElement);
    if (back && (!ok || it.run?.kind === 'theme-toggle' || lost)) { try { back.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
    returnTo = null;
    return true;
  }
  function doOpen() {
    if (open) { try { input.focus({ preventScroll: true }); input.select?.(); } catch { /* 무시 */ } return true; }
    const a = doc.activeElement;
    returnTo = a && a !== doc.body && !host.contains(a) ? a : null;
    open = true;
    input.value = '';
    every = false;
    sel = 0;
    selId = null;
    host.hidden = false;
    paint();
    if (!motionOff()) {
      clearEnter();
      void host.offsetWidth;
      host.dataset.cmdkEnter = '1';
      enterTimer = setTimeout(() => { enterTimer = 0; if (host.dataset.cmdkEnter !== undefined) delete host.dataset.cmdkEnter; }, ENTER_MS);
    }
    try { input.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
    toggled(true);
    return true;
  }
  function close({ restore = true } = {}) {
    clearEnter();
    if (!open) return false;
    open = false;
    host.hidden = true;
    if (restore && returnTo) { try { returnTo.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } returnTo = null; }
    toggled(false);
    return true;
  }
  // 열림 결이 끝나기 전에 타이핑해도 다시 그린 목록이 처음부터 다시 켜지지 않게 바로 거둔다(카본 A2)
  const onInput = () => { clearEnter(); sel = 0; selId = null; paint(); };
  const onKey = event => {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); move(event.key === 'ArrowDown' ? 1 : -1); return; }
    if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); choose(sel); return; }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    // 덮개 안에서는 입력칸 하나만 초점을 받는다
    if (event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); }
  };
  // 누름은 왼쪽 단추만 받는다. 줄 위의 mousedown은 입력칸 초점만 지키고, 실제 실행은 click에서 한다(오른쪽 단추 오작동과 끌어서 취소를 막는다, GPT 검수 GB3)
  const leftButton = event => (event.button ?? 0) === 0;
  const onDown = event => {
    if (!leftButton(event)) return;
    const t = isNode(event.target) ? event.target : null;
    const li = t?.closest?.('[data-cmdk-index]');
    if (li && host.contains(li)) { event.preventDefault(); return; }
    // 바깥(덮개)을 누르면 닫는다. Node가 아닌 대상(window로 보낸 합성 이벤트)은 contains에 넘기지 않는다
    if (!t || !panel.contains(t)) { event.preventDefault(); close(); }
  };
  const onClick = event => {
    if (!open || !leftButton(event)) return;
    const t = isNode(event.target) ? event.target : null;
    const li = t?.closest?.('[data-cmdk-index]');
    if (li && host.contains(li)) { event.preventDefault(); choose(Number(li.dataset.cmdkIndex)); }
  };
  // 초점이 덮개 밖에 있어도 열린 동안의 Esc는 팔레트를 닫는다(Electron 화면 검수)
  const onDocKey = event => {
    if (!open || event.isComposing || event.key !== 'Escape') return;
    if (isNode(event.target) && host.contains(event.target)) return;
    event.preventDefault(); event.stopPropagation(); close();
  };
  const onHover = event => {
    const li = event.target?.closest?.('[data-cmdk-index]');
    if (!li) return;
    const i = Number(li.dataset.cmdkIndex);
    if (i !== sel) move(i - sel);
  };
  input.addEventListener('input', onInput);
  host.addEventListener('keydown', onKey);
  host.addEventListener('mousedown', onDown);
  host.addEventListener('click', onClick);
  host.addEventListener('mousemove', onHover);
  doc.addEventListener('keydown', onDocKey);
  return {
    open: doOpen,
    close,
    isOpen: () => open,
    /* 장면이 바뀌면(권한, 테마) 열린 목록을 다시 거른다 */
    refresh() { if (open) { clearEnter(); paint(); } },
    dispose() {
      clearEnter();
      input.removeEventListener('input', onInput);
      host.removeEventListener('keydown', onKey);
      host.removeEventListener('mousedown', onDown);
      host.removeEventListener('click', onClick);
      host.removeEventListener('mousemove', onHover);
      doc.removeEventListener('keydown', onDocKey);
    },
  };
}
