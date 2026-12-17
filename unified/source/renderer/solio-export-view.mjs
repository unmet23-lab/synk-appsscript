/* 「솔리오 없이 이어 하기」 창. 피드백 창(solio-feedback-view.mjs)과 같이 body에 붙는 <dialog>라 얼굴 화면의 Esc · Tab 처리가 손대지 않는다.
   폴더는 본체의 고르기 창으로만 고르고, 화면은 폴더 이름과 파일 이름만 안다 */
import { createFeatureKit, safeCall } from './office-feature-kit.mjs';
import { codeSay, exportScene, SECTIONS, toggleTool } from './solio-export-model.mjs';

export function mountSolioExport({ doc = globalThis.document, api = null, onClose = () => {} } = {}) {
  const dialog = doc.createElement('dialog'), card = doc.createElement('div');
  dialog.className = 'sx'; card.className = 'sx-card';
  dialog.setAttribute('aria-label', '솔리오 없이 이어 하기');
  dialog.append(card);
  let on = false, gen = 0, st = {}, back = null;
  const kit = createFeatureKit(card, e => act(e), doc), { el, btn } = kit;

  function doneNodes(sc, close) {
    const list = el('ul', 'sx-list'), acts = el('div', 'sx-acts');
    for (const f of sc.files) {
      const li = el('li', 'sx-row');
      li.append(kit.num(f.name), el('span', 'sx-dim', f.tools));
      list.append(li);
    }
    // 실패 안내는 아래 고정 줄 안, 단추 바로 위에 둔다. 목록이 길어도 바로 보인다(R2B1-P2-2)
    acts.append(kit.liveSpot());
    if (sc.verified) acts.append(btn('내보낸 폴더 열기', 'open', '', 'sx-pill'));
    acts.append(btn('다시 내보내기', 'again', '', 'sx-ghost'), close);
    const note = (sc.verified ? '모든 파일의 검증을 통과했습니다.' : '다른 폴더로 다시 내보내세요.') + (sc.masked ? ` API 키와 로그인 정보 ${sc.masked}건을 가렸습니다.` : '');
    return [kit.say([sc.say, sc.folder + ' 폴더']), el('p', sc.verified ? 'sx-note' : 'sx-note block', note), list, acts];
  }
  function sectionNode(s, busy) {
    const li = el('li', 'sx-row'), c = btn('', 'section', s.key, 'sx-check', busy), mark = el('i');
    c.setAttribute('role', 'checkbox'); c.setAttribute('aria-checked', String(s.on));
    mark.setAttribute('aria-hidden', 'true');
    c.append(mark, el('span', '', s.title));
    li.append(c);
    if (s.count != null) {
      // 펼치기 · 접기는 읽기만 하는 화면 토글이라 내보내는 중에도 그대로 동작한다(R2B1-P1)
      const word = s.text == null ? '내용 보기' : '접기', p = btn(word, 'peek', s.key, 'sx-link');
      p.setAttribute('aria-expanded', String(s.text != null)); p.setAttribute('aria-label', `${s.title} ${word}`);
      li.append(kit.num(s.count + '건', 'sx-dim'), p);
    }
    if (s.text != null) li.append(el('pre', 'sx-text', s.text));
    return li;
  }
  function build(sc) {
    const close = btn('닫기', 'close', '', 'sx-ghost', !!sc.busy);
    if (sc.phase === 'done') return doneNodes(sc, close);
    const list = el('ul', 'sx-list'), acts = el('div', 'sx-acts');
    list.append(...sc.sections.map(s => sectionNode(s, sc.busy)));
    // 개인정보 안내는 아래 고정 줄의 맨 위에 둔다. 좁은 폭에서도 고정 줄이 안내 문장을 반쯤 가리지 않는다
    // 쓰기 실패 안내(live)는 고정 줄 안, 단추 바로 위에 둔다. 목록을 길게 펼쳐 두어도 바로 보인다(R2B1-P2-2)
    acts.append(el('p', 'sx-note sx-privacy', sc.privacy), kit.liveSpot(), btn(sc.busy ? '내보내는 중' : '폴더 골라서 내보내기', 'run', '', 'sx-pill', !sc.can), close);
    return [kit.say([sc.say, sc.then]), kit.jelly('내보낼 도구', sc.tools.map(t => [t.label, t.id, null, sc.busy]), new Set(sc.picked), 'tool', { many: true }),
      el('p', 'sx-note sx-files', sc.fileHint),
      sc.fail ? el('p', 'sx-note block', sc.fail) : null, sc.fail ? btn('다시 읽기', 'reload', '', 'sx-ghost') : null,
      sc.loading ? el('p', 'sx-note', '담을 내용을 불러오는 중입니다.') : null,
      list, acts];
  }
  const paint = () => { if (on) kit.render(exportScene(st), build, 'sx-in'); };
  async function load() {
    const g = gen;
    st.fail = ''; st.preview = null; paint();
    const r = await safeCall(api, 'preview');
    if (g !== gen) return;
    if (r?.ok) st.preview = r; else st.fail = codeSay(r);
    paint();
  }
  async function act({ act: a, arg }) {
    if (!on || (st.busy && a !== 'peek')) return;
    const g = gen;
    st.live = '';
    if (a === 'close') { close(); return; }
    if (a === 'reload' || a === 'again') { st.result = null; return load(); }
    if (a === 'tool') st.tools = toggleTool(st.tools, arg);
    if (a === 'section') st.sections = SECTIONS.map(s => s[0]).filter(k => st.sections.includes(k) !== (k === arg));
    if (a === 'peek') st.peek = st.peek === arg ? null : arg;
    if (a === 'open') {
      const r = await safeCall(api, 'openLastFolder');
      if (g !== gen) return;
      if (!r?.ok) st.live = codeSay(r);
    }
    if (a === 'run') {
      st.busy = true; paint();
      const r = await safeCall(api, 'exportBundle', { targets: [...st.tools], sections: [...st.sections] });
      if (g !== gen) return;
      st.busy = false;
      if (r?.ok) st.result = r; else st.live = codeSay(r);
    }
    paint();
  }
  /* 앱 창에는 윈도우 틀이 없다. 이 창이 덮는 창 단추를 같은 자리에 다시 둔다(피드백 창과 같다) */
  /* 창을 연 채 최대화 · 복원하면 원본 단추의 data-maximized가 바뀐다. 복제본도 그 값을 따라가게 지켜본다(B1-P2-2) */
  let watchers = [];
  const unwatch = () => { for (const w of watchers) { try { w.disconnect(); } catch { /* 이미 끊겼다 */ } } watchers = []; };
  function windowButtons() {
    unwatch();
    dialog.querySelector('.sx-win')?.remove();
    const from = [...doc.querySelectorAll('#portal-entry .portal-window-actions button[data-window]')].filter(b => b.offsetWidth > 0 && !b.disabled);
    if (!from.length) return;
    const box = el('div', 'sx-win');
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', '창 조절');
    const Watch = doc.defaultView?.MutationObserver || globalThis.MutationObserver;
    for (const b of from) {
      const copy = b.cloneNode(true);
      copy.addEventListener('click', () => b.click());
      box.append(copy);
      if (typeof Watch === 'function') {
        const sync = () => {
          const v = b.getAttribute('data-maximized');
          if (v == null) copy.removeAttribute('data-maximized'); else if (copy.getAttribute('data-maximized') !== v) copy.setAttribute('data-maximized', v);
          const label = b.getAttribute('aria-label');
          if (label != null && copy.getAttribute('aria-label') !== label) copy.setAttribute('aria-label', label);
        };
        const w = new Watch(sync);
        w.observe(b, { attributes: true, attributeFilter: ['data-maximized', 'aria-label'] });
        watchers.push(w);
      }
    }
    dialog.append(box);
  }
  function close() {
    if (!on) return false;
    on = false; gen++; st = {};
    unwatch();
    kit.render(null);
    if (dialog.open) dialog.close();
    const to = back; back = null;
    if (to?.isConnected) { try { to.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
    onClose();
    return true;
  }
  function open() {
    if (on || typeof api?.preview !== 'function') return false;
    if (!dialog.isConnected) doc.body.append(dialog);
    windowButtons();
    const a = doc.activeElement;
    try { dialog.showModal(); } catch { return false; }
    back = a && a !== doc.body ? a : null;
    on = true; gen++;
    st = { tools: ['claude'], sections: SECTIONS.map(s => s[0]) };
    void load();
    kit.focusHead();
    return true;
  }
  const onCancel = e => { e.preventDefault(); if (!st.busy) close(); };
  dialog.addEventListener('cancel', onCancel);
  return { open, close, isOpen: () => on, dispose() { back = null; close(); unwatch(); dialog.removeEventListener('cancel', onCancel); dialog.remove(); } };
}
