/* 솔리오 「방문자와 사이트」 방 맨 위의 내 사이트와 공개 링크 생존 점검 패널(2026-12-07 설계 0절 P1-8 · 9 · 11 · 12, P2-3).
   본체(desktop/src/site-probe.cjs)가 회원마다 공개 주소를 10개까지 저장하고, 정해진 시간 안에 주소마다 응답 코드, 응답 시간, 보안 인증서 남은 날을 잰다.
   이 화면은 주소를 더하고 지우고, 「지금 모두 점검」을 누르고, 결과를 1px 헤어라인 줄로 보인다. 카드 상자와 색 배지는 쓰지 않는다.
   방문자 분석(siteVisits)을 볼 수 없는 회원에게도 이 패널은 선다. 모든 글은 textContent로 넣는다. 회원이 바뀌면 바로 비운다 */
import { cleanText, agoWords } from './solio-oneclick-hub.mjs';

export const SITE_PROBE_LIMIT = 10;
/* 본체가 답하는 거절 코드의 사람 말 */
const CODE_SAY = Object.freeze({
  VALUE: '주소 형식을 확인해 주세요. https로 시작하는 공개 주소만 받습니다.',
  BLOCKED: '내부망이나 이 PC의 주소, 기본이 아닌 포트는 확인하지 않습니다.',
  SECRET_IN_URL: '토큰이나 비밀번호처럼 보이는 값이 든 주소는 저장하지 않습니다.',
  DUPLICATE: '이미 등록한 주소입니다.',
  LIMIT: `주소는 ${SITE_PROBE_LIMIT}개까지 등록할 수 있습니다.`,
  NOT_FOUND: '이미 지운 주소입니다.',
  BUSY: '다른 점검이 도는 중입니다. 잠시 뒤 다시 눌러 주세요.',
  SIGN_IN_REQUIRED: '로그인을 다시 확인한 뒤 해 주세요.',
  AUTH_CHANGED: '계정이 바뀌어 하지 않았습니다.',
  STORAGE: '저장한 주소 목록을 읽거나 쓰지 못했습니다.',
  // 손상된 목록은 덮어쓰지 않고 지킨다. 본체도 변경을 멈춘다(GPT 검수 GB18)
  BROKEN: '저장한 주소 목록이 손상되어 불러오지 못했습니다. 기존 목록을 보호하기 위해 변경을 멈췄습니다.',
});
export const siteProbeCodeSay = code => CODE_SAY[code] || '하지 못했습니다. 잠시 뒤 다시 해 주세요.';
/* 결과 한 줄의 낱말과 색 역할(ok 세이지 점, fix 주황 글, dim 흐린 글) */
export function siteProbeWord(result) {
  if (!result || typeof result !== 'object') return { word: '확인 전', tone: 'idle' };
  const reason = cleanText(result.reasonText || '');
  if (result.status === 'ok') return { word: '정상', tone: 'ok' };
  if (result.status === 'warn') return { word: reason || '확인 필요', tone: 'warn' };
  if (result.status === 'error') return { word: reason || '접속 오류', tone: 'warn' };
  return { word: reason ? `확인 못함, ${reason}` : '확인 못함', tone: 'idle' };
}
/* 사람이 적은 주소를 보내기 전에 다듬는다. 앞뒤 빈칸을 지우고, 방식이 없으면 https를 붙인다. 로컬 경로는 그대로 두어 본체가 거절하게 한다.
   한글 도메인(내사이트.com)처럼 유니코드 이름도 도메인 꼴이면 https를 붙인다(GPT 검수 GB10). 「example.com:8080」의 앞부분은 방식이 아니라 주소다 */
export function siteProbeInput(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return '';
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(v) || /^[a-z]:[\\/]/i.test(v) || v.startsWith('\\') || v.startsWith('/')) return v;
  return /^[^\s:/?#\\]+\.[^\s:/?#\\]{2,}(?:[:/?#].*)?$/u.test(v) ? 'https://' + v : v;
}
export const normalizeUrlInput = siteProbeInput;
/* 판 하나의 장면. 화면 글은 이 함수만 짓는다 */
export function siteProbeScene(snap, ui = {}, now = Date.now()) {
  const items = Array.isArray(snap?.items) ? snap.items.filter(i => i && typeof i.id === 'string') : [];
  const rows = items.map(i => {
    const r = i.result && typeof i.result === 'object' ? i.result : null;
    const w = siteProbeWord(r);
    // 남은 날이 0이면 오늘 끝난다. 「만료 임박」 옆에 「만료」가 함께 서지 않게 한다(GPT 검수 GB9)
    const ssl = r && Number.isInteger(r.sslDaysLeft) ? (r.sslDaysLeft > 0 ? `인증서 ${r.sslDaysLeft}일 남음` : r.sslDaysLeft === 0 ? '인증서 오늘 만료' : '인증서 만료') : '';
    return {
      id: i.id, label: cleanText(i.label || ''), url: String(i.url || ''), tone: w.tone, word: w.word,
      http: r && Number.isInteger(r.http) && r.http > 0 ? `HTTP ${r.http}` : '',
      ms: r && Number.isFinite(r.ms) ? `${Math.round(r.ms).toLocaleString('ko-KR')}ms` : '',
      ssl, removing: ui.busy === 'remove:' + i.id,
    };
  });
  const bad = rows.filter(r => r.tone === 'warn').length, good = rows.filter(r => r.tone === 'ok').length;
  const running = ui.busy === 'run' || snap?.running === true;
  const checked = Number.isFinite(snap?.checkedAt) ? agoWords(snap.checkedAt, now) : '';
  const limit = Number.isInteger(snap?.limit) ? snap.limit : SITE_PROBE_LIMIT;
  // 손상된 목록은 빈 목록이 아니다. 손상 안내를 하고 더하기와 점검을 멈춘다(GPT 검수 GB18)
  const broken = snap?.broken === true || snap?.code === 'BROKEN';
  const say = !snap ? '등록한 주소를 불러오는 중입니다.'
    : broken ? CODE_SAY.BROKEN
    : !rows.length ? '아직 등록한 주소가 없습니다.'
      : running ? `등록한 주소 ${rows.length}곳을 확인하고 있습니다.`
        : bad ? `등록한 주소 ${rows.length}곳 가운데 ${bad}곳을 확인해 주세요.`
          : good === rows.length ? `등록한 주소 ${rows.length}곳이 모두 정상입니다.` : `등록한 주소 ${rows.length}곳을 아직 다 확인하지 못했습니다.`;
  const then = broken ? '잠시 뒤 다시 열어 보고, 계속되면 지원팀에 알려 주세요.'
    : !rows.length ? '내 홈페이지나 쇼핑몰, 공개 링크를 등록하면 열리는지, 빠른지, 보안 인증서가 언제 끝나는지 확인합니다.'
    : checked ? `마지막 확인 ${checked}` : '「지금 모두 점검」을 누르면 바로 확인합니다.';
  return { ready: !!snap && !broken, broken, busy: !!ui.busy, say: cleanText(say), then: cleanText(then), rows, count: `${rows.length}/${limit}`, full: rows.length >= limit,
    running, adding: ui.busy === 'add', live: cleanText(ui.live || ''), canRun: rows.length > 0 && !running && !ui.busy && !broken };
}

export function mountSiteProbe(host, api, { doc = host?.ownerDocument || globalThis.document, now = () => Date.now() } = {}) {
  if (!host) return { show() { return Promise.resolve(); }, dispose() {} };
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = String(text); return n; };
  host.classList.add('oss-host', 'fx-host');
  host.setAttribute('role', 'region');
  host.setAttribute('aria-labelledby', 'spv-title');
  let owner = '', gen = 0, seq = 0, snap = null, off = null, disposed = false, ui = {}, key = '';

  /* 짜임은 한 번만 짓고, 바뀌는 글과 목록만 고친다(입력 칸에 쓰던 글과 초점을 지킨다) */
  const head = el('header', 'spv-head');
  const title = el('h2', 'spv-title', '내 사이트와 공개 링크');
  title.id = 'spv-title';
  const say = el('p', 'spv-say'), then = el('p', 'spv-then');
  head.append(title, say, then);
  const form = el('form', 'spv-add');
  form.setAttribute('aria-label', '확인할 주소 더하기');
  form.noValidate = true;
  const urlBox = el('label', 'spv-field spv-url'), nameBox = el('label', 'spv-field spv-name');
  const urlIn = el('input', 'spv-in'), nameIn = el('input', 'spv-in');
  urlIn.type = 'text'; urlIn.name = 'url'; urlIn.inputMode = 'url'; urlIn.autocomplete = 'off'; urlIn.spellcheck = false; urlIn.maxLength = 512; urlIn.placeholder = 'https://내사이트.com';
  nameIn.type = 'text'; nameIn.name = 'label'; nameIn.autocomplete = 'off'; nameIn.maxLength = 60; nameIn.placeholder = '예: 쇼핑몰';
  urlBox.append(el('span', 'spv-lab', '주소'), urlIn);
  nameBox.append(el('span', 'spv-lab', '이름(선택)'), nameIn);
  const addBtn = el('button', 'oss-ghost spv-addbtn', '주소 추가');
  addBtn.type = 'submit';
  form.append(urlBox, nameBox, addBtn);
  const bar = el('div', 'spv-bar');
  const count = el('span', 'spv-count');
  const runBtn = el('button', 'oss-pill spv-run', '지금 모두 점검');
  runBtn.type = 'button';
  bar.append(count, runBtn);
  const live = el('p', 'spv-live');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const list = el('ol', 'spv-list');
  list.setAttribute('aria-label', '등록한 주소');
  host.replaceChildren(head, form, bar, live, list);
  host.hidden = true;

  function paint() {
    if (disposed || !owner) return;
    const sc = siteProbeScene(snap, ui, now());
    host.hidden = false;
    if (say.textContent !== sc.say) say.textContent = sc.say;
    if (then.textContent !== sc.then) then.textContent = sc.then;
    count.textContent = `등록 ${sc.count}`;
    runBtn.textContent = sc.running ? '확인하는 중' : '지금 모두 점검';
    runBtn.disabled = !sc.canRun;
    addBtn.textContent = sc.adding ? '더하는 중' : '주소 추가';
    addBtn.disabled = !sc.ready || sc.full || !!ui.busy;
    urlIn.disabled = !sc.ready || sc.full;
    nameIn.disabled = urlIn.disabled;
    // 등록한 주소가 없으면 주소 추가가 주 단추이고, 있으면 지금 모두 점검이 주 단추다(꽉 찬 단추는 하나)
    addBtn.className = (sc.rows.length ? 'oss-ghost' : 'oss-pill') + ' spv-addbtn';
    runBtn.className = (sc.rows.length ? 'oss-pill' : 'oss-ghost') + ' spv-run';
    bar.hidden = !sc.rows.length;
    if (live.textContent !== sc.live) live.textContent = sc.live;
    // 점검 중과 끝남이 바뀌면 삭제 단추도 바로 따라간다(GPT 검수 GB12)
    const delOff = sc.busy || sc.broken;
    const k = JSON.stringify([sc.rows, delOff]);
    if (k === key) { syncDel(delOff); restoreDelFocus(); return; }
    const focusedDel = doc.activeElement && list.contains(doc.activeElement) ? doc.activeElement.dataset.spvDel : null;
    key = k;
    list.replaceChildren(...sc.rows.map(r => {
      const li = el('li', 'spv-row');
      li.dataset.tone = r.tone;
      const main = el('span', 'spv-main');
      main.append(el('b', 'spv-label', r.label || r.url), el('small', 'spv-urltext', r.url));
      const facts = el('span', 'spv-facts');
      for (const t of [r.http, r.ms, r.ssl]) if (t) facts.append(el('span', 'spv-fact', t));
      const word = el('span', 'spv-word', r.word);
      const del = el('button', 'spv-del', r.removing ? '지우는 중' : '삭제');
      del.type = 'button';
      del.dataset.spvDel = r.id;
      del.disabled = delOff;
      del.setAttribute('aria-label', `${r.label || r.url} 삭제`);
      li.append(main, facts, word, del);
      li.setAttribute('aria-label', [r.label || r.url, r.word, r.http, r.ms, r.ssl].filter(Boolean).join(', '));
      return li;
    }));
    syncDel(delOff);
    if (focusedDel && !delFocus) (list.querySelector(`[data-spv-del="${focusedDel}"]`) || runBtn)?.focus?.({ preventScroll: true });
    restoreDelFocus();
  }
  function syncDel(off) { for (const b of list.querySelectorAll('[data-spv-del]')) b.disabled = !!off; }
  /* 키보드로 지운 뒤 초점이 문서 몸통으로 빠지지 않게 한다. 단추가 다시 켜진 뒤 같은 자리의 다음 줄 삭제 단추로,
     없으면 앞 줄, 목록이 비었으면 주소 칸(쓸 수 없으면 점검 단추)으로 옮긴다(GPT 검수 GB14) */
  let delFocus = null;
  function restoreDelFocus() {
    if (!delFocus || ui.busy) return;
    const at = delFocus.index;
    delFocus = null;
    const dels = [...list.querySelectorAll('[data-spv-del]')];
    const next = dels[Math.min(at, dels.length - 1)] || null;
    const target = next && !next.disabled ? next : !urlIn.disabled ? urlIn : runBtn;
    target?.focus?.({ preventScroll: true });
  }
  const call = (name, ...a) => { try { return typeof api?.[name] === 'function' ? Promise.resolve(api[name](...a)).catch(() => ({ ok: false })) : Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' }); } catch { return Promise.resolve({ ok: false }); } };
  async function load() {
    const g = gen, n = ++seq, r = await call('snapshot');
    if (g !== gen || n !== seq) return;
    // 손상(BROKEN) 답도 판으로 넣어 빈 목록이 아니라 손상 안내를 띄운다
    const broken = !!r && (r.broken === true || r.code === 'BROKEN');
    if (r && (r.ok !== false || broken)) snap = r;
    else if (r?.code === 'SIGN_IN_REQUIRED' || r?.code === 'AUTH_CHANGED') snap = null;
    if (r && r.ok === false && !broken && !ui.busy) ui.live = siteProbeCodeSay(r.code);
    paint();
  }
  /* expectId: 방금 더한 주소. 진행 중이던 앞 점검에 합류해 그 주소가 빠졌으면 한 번 더 점검한다(GPT 검수 GB11) */
  async function runAll(prefix = '', { expectId = '' } = {}) {
    const g = gen;
    ui.busy = 'run'; ui.live = prefix; paint();
    let r = await call('run');
    if (g !== gen) return;
    if (expectId && r && r.ok !== false) {
      const fresh = await call('snapshot');
      if (g !== gen) return;
      const item = Array.isArray(fresh?.items) ? fresh.items.find(i => i && i.id === expectId) : null;
      if (fresh && fresh.ok !== false) snap = fresh;
      if (item && !(item.result && typeof item.result === 'object')) {
        r = await call('run');
        if (g !== gen) return;
      }
    }
    ui.busy = '';
    ui.live = r?.ok === false ? siteProbeCodeSay(r.code) : prefix ? `${prefix} 확인을 마쳤습니다.` : '확인을 마쳤습니다.';
    seq++;
    await load();
  }
  async function add() {
    if (ui.busy || !owner) return;
    const url = siteProbeInput(urlIn.value), label = nameIn.value.trim();
    if (!url) { ui.live = '확인할 주소를 적어 주세요.'; paint(); urlIn.focus?.(); return; }
    const g = gen;
    ui.busy = 'add'; ui.live = ''; paint();
    const r = await call('add', label ? { url, label } : { url });
    if (g !== gen) return;
    ui.busy = '';
    if (!r || r.ok === false) { ui.live = siteProbeCodeSay(r?.code); paint(); urlIn.focus?.(); return; }
    snap = r; seq++;
    urlIn.value = ''; nameIn.value = '';
    // 더한 주소를 바로 확인한다. 본체가 등록한 주소 모두를 한 번에 잰다(10초 안)
    await runAll('주소를 더했습니다.', { expectId: typeof r.added === 'string' ? r.added : '' });
  }
  async function remove(id) {
    if (ui.busy || !owner) return;
    const g = gen;
    // 지우기 전에 그 줄의 자리와 초점이 삭제 단추에 있었는지 기억한다(GPT 검수 GB14)
    const dels = [...list.querySelectorAll('[data-spv-del]')];
    const index = Math.max(0, dels.findIndex(b => b.dataset.spvDel === id));
    const hadFocus = !!doc.activeElement && dels.includes(doc.activeElement);
    ui.busy = 'remove:' + id; ui.live = ''; paint();
    const r = await call('remove', { id });
    if (g !== gen) return;
    ui.busy = '';
    if (r && r.ok !== false) { snap = r; seq++; ui.live = '주소를 지웠습니다.'; } else ui.live = siteProbeCodeSay(r?.code);
    if (hadFocus || doc.activeElement === doc.body || !doc.activeElement) delFocus = { index };
    paint();
  }
  const onSubmit = e => { e.preventDefault(); void add(); };
  const onClick = e => {
    const t = e.target;
    if (t?.closest?.('.spv-run') && host.contains(t)) { e.preventDefault(); if (!ui.busy && owner) void runAll(); return; }
    const d = t?.closest?.('[data-spv-del]');
    if (d && host.contains(d) && !d.disabled) { e.preventDefault(); void remove(d.dataset.spvDel); }
  };
  form.addEventListener('submit', onSubmit);
  host.addEventListener('click', onClick);
  function clear() { gen++; owner = ''; snap = null; ui = {}; key = ''; try { off?.(); } catch { /* 무시 */ } off = null; list.replaceChildren(); urlIn.value = ''; nameIn.value = ''; host.hidden = true; }
  clear();
  return {
    show(next) {
      const k = !disposed && typeof api?.snapshot === 'function' && next ? String(next) : '';
      if (k === owner) return Promise.resolve();
      clear();
      if (!k) return Promise.resolve();
      owner = k;
      try { const o = typeof api.onChanged === 'function' ? api.onChanged(() => { if (!ui.busy) void load(); }) : null; off = typeof o === 'function' ? o : null; } catch { off = null; }
      paint();
      return load();
    },
    dispose() { if (disposed) return; clear(); disposed = true; form.removeEventListener('submit', onSubmit); host.removeEventListener('click', onClick); },
  };
}
