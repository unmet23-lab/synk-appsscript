// 복구 코드 · 비상 복구 파일 · 비밀 열쇠 금고 · 토큰 제외 이어 하기 화면(RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md).
// screen-view.js와 같은 검정 클라이언트 말씨이고, DOM을 만지지 않는 순수 함수다. screen-view.js가 이 파일을 부르므로 이 파일은 그쪽을 부르지 않는다
// (서로 부르면 처음 읽힐 때 이름이 비어 있다) — 아래 작은 도우미 몇 개는 그래서 따로 둔다.
// 창이 기억하는 것(app.js의 vt): codeTab · keep · aioOk · draft · saved · resealError · kit · extOk · openError · scan · scanError · picks · picked ·
// pickRejected · removalOk · tab · list · listError · snap · reason · target · lostOk · result · resultError · cont · running · show
// 복구 코드 입력 칸의 글은 이 그림에 넣지 않는다(app.js가 다시 그린 칸에 직접 넣고, 제출하거나 화면을 떠나면 비운다).

import { count, dayKo, size, timeKo, whenKo } from './ko-format.js';
import { vaultKindKo, vaultRejectKo, vaultResultKo, vaultStaleCounts, CONTINUITY_STAGE_KO } from './screen-model.js';
import { failureText } from './state-store.js';
import { EX } from './fake-screens.js';

const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const RARR = '<svg class="la" viewBox="0 0 44 16" aria-hidden="true"><path d="M1 8h41M35 1l7 7-7 7"/></svg>';
function act(a) {
  const dis = a.disabled ? ' aria-disabled="true"' : '';
  if (a.kind === 'link') return `<button class="lnk" type="button" data-act="${h(a.id)}"${dis}>${h(a.label)} ${RARR}</button>`;
  return `<button class="pill${a.kind === 'main' ? ' main' : ''}" type="button" data-act="${h(a.id)}"${dis}>${h(a.label)}</button>`;
}
const kick = (t) => `<p class="kick rise"><i class="dot" aria-hidden="true"></i>${t}</p>`;
const say = (main, soft = '') => `<h1 class="say rise i1">${main}${soft ? `<br><span class="soft">${soft}</span>` : ''}</h1>`;
const then = (t) => (t ? `<p class="then rise i2">${t}</p>` : '');
const notes = (list) => (list && list.length ? `<div class="notes rise i3">${list.map((t) => `<p class="note">${t}</p>`).join('')}</div>` : '');
const box = (title, text, extra = '') => `<div class="box rise i3"><b>${h(title)}</b>${h(text)}${extra}</div>`;
/** 할 일을 알리는 경고 상자 — 아래 설명보다 먼저 눈에 들어오게 왼쪽 선과 글을 밝힌다 */
const warnBox = (title, text, extra = '') => `<div class="box warn rise i3"><b>${h(title)}</b>${h(text)}${extra}</div>`;
const acts = (list, extra = '') => `<div class="act rise i5">${list.filter(Boolean).map(act).join('')}${extra}</div>`;
/** 단추 줄 — 알약(주 행동 쌍)은 한 줄, 밑줄 글자는 그 아래 따로 한 줄에 모은다 */
function actsSplit(list, extra = '') {
  const xs = list.filter(Boolean), pills = xs.filter((a) => a.kind !== 'link'), links = xs.filter((a) => a.kind === 'link');
  return `<div class="act rise i5">${pills.map(act).join('')}${links.length ? `<div class="lrow">${links.map(act).join('')}</div>` : ''}${extra}</div>`;
}
/** 고르는 칸 묶음 위의 작은 소제목(1. 코드 만들기 · 2. 보관 방식) */
const vgroup = (t) => `<p class="vgroup rise i3">${h(t)}</p>`;
const panel = (title, meta, body, aria = title) => `<section class="panel rise i4" aria-label="${h(aria)}"><div class="panel-h"><h2>${h(title)}</h2>${meta ? `<p>${meta}</p>` : ''}</div>${body}</section>`;
const flow = (l, r) => `<div class="flow"><div class="l">${l}</div><div class="r">${r}</div></div>`;
const row = (k, v, w = '') => `<div class="row"><span class="k">${k}</span><span class="v">${v}</span><span class="w">${w}</span></div>`;
const small = (id, label, extra = '', dis = false) => `<button class="lnk sm" type="button" data-act="${h(id)}"${extra}${dis ? ' aria-disabled="true"' : ''}>${h(label)}</button>`;
const dayOnly = (t) => dayKo(t).replace(/ [일월화수목금토]$/, '');
const atKo = (t) => (t && Number.isFinite(Date.parse(t)) ? `${dayOnly(t)} ${timeKo(t)}` : '모름');
const TOP = [{ id: 'home', label: '닫기' }];
/** 고르는 칸 하나(role=radio). 값은 「묶음:값」 꼴이라 app.js가 묶음 안에서만 화살표로 옮긴다 */
const pick = (group, value, on, title, text) => `<div class="pick" role="radio" tabindex="${on ? 0 : -1}" aria-checked="${on}" data-pick="${h(`${group}:${value}`)}"><div class="ph"><h4>${title}</h4><span class="o" aria-hidden="true"></span></div><p>${text}</p></div>`;
const picks = (label, list) => `<div class="picks two rise i3" role="radiogroup" aria-label="${h(label)}">${list.join('')}</div>`;
/** 확인 칸 — 진짜 체크박스. 누르면 app.js가 창 기억을 바꾸고 다시 그린다 */
const check = (id, on, text, dis = false) => `<label class="chk rise i3"><input type="checkbox" data-act="${h(id)}"${on ? ' checked' : ''}${dis ? ' disabled' : ''}><span>${text}</span></label>`;
/** 복구 코드 입력 칸 — 자동 완성 · 맞춤법 검사를 끄고 기본으로 가린다 */
function codeIn(id, label, show, hint = '대문자와 소문자, 빈칸, 하이픈은 저절로 정리합니다.') {
  return `<div class="cin rise i3"><label for="${h(id)}">${h(label)}</label><div class="cin-row"><input id="${h(id)}" class="code-in" type="${show ? 'text' : 'password'}" autocomplete="off" spellcheck="false" autocapitalize="off" autocorrect="off" maxlength="120" placeholder="SYNK-RK1-로 시작하는 코드">`
    + `${small('code-show', show ? '글자 가리기' : '글자 보기', ` data-for="${h(id)}" aria-controls="${h(id)}" aria-pressed="${show}" aria-label="복구 코드 표시"`)}</div>${hint ? `<p class="meta">${h(hint)}</p>` : ''}</div>`;
}
const busy = (vt, id) => vt?.running === id;
const runAny = (vt) => !!vt?.running;
/** 금고 · 복구 코드 화면의 오류 글 — INVALID는 Google 로그인 말이 아니라 파일이나 금고 내용을 다시 보라고 말한다(F7) */
export const vaultFailureText = (code) => (code === 'INVALID' ? '파일이나 금고 내용을 확인하지 못했습니다. 다시 확인해 주세요.' : failureText(code));
const errBox = (code, title = '마치지 못했습니다') => (code ? box(title, vaultFailureText(code)) : '');
/** 4글자 묶음 격자 — 처음에는 가려 둔다(글자 보기) */
function grid(groups) {
  const rows = Array.from({ length: Math.ceil(groups.length / 4) }, (_, r) => `<i>${r + 1}</i>${groups.slice(r * 4, r * 4 + 4).map((g) => `<span>${h(g)}</span>`).join('')}`).join('');
  return `<div class="selbar"><span>가려 둠 · 옆에 다른 사람이 없을 때만 펼쳐 보세요</span><button class="lnk sm" type="button" data-act="reveal" aria-controls="cg" aria-expanded="false">글자 보기</button></div>
    <div class="cg hide" id="cg" role="group" aria-label="복구 코드" aria-hidden="true">${rows}</div>`;
}
const PRINT_NOTE = 'PDF로 저장하거나 동기화 폴더에 저장하지 말고, 실제 종이로만 인쇄해 주세요.';

/* ── 복구 코드 · 비상 복구 파일 만들기 ─────────────────── */
/** 비상 복구 파일의 지금 상태(recoveryKitStatus) — 오른쪽 패널 */
function kitPanel(s) {
  const k = s?.recoveryKitStatus || null, kit = k?.kit || null;
  if (!kit) return panel('지금 비상 복구 파일', '아직 없음', `<p class="empty">아직 만들지 않았습니다. 종이 코드와 USB 파일을 함께 만들어 두면 Google 계정에 들어갈 수 없을 때도 백업과 비밀 열쇠를 엽니다.</p>`);
  const state = { envelope_stale: '다시 만들어야 함', vault_key_mismatch: '금고와 코드가 다름', unverified: '최신 여부 확인 전', fresh: '최신' }[k.status] || '확인 전';
  const why = k.status === 'envelope_stale' ? `복구 정보가 바뀌어 지금 파일로는 열리지 않을 수 있습니다. 기존 종이 코드로 USB 파일만 다시 만들면 됩니다.${k.vaultKeyMismatch ? ' 비밀 열쇠 금고도 다른 복구 코드로 잠겨 있으니, 금고를 잠근 코드로 만들어 주세요.' : ''}`
    : k.status === 'vault_key_mismatch' ? '비밀 열쇠 금고가 다른 복구 코드로 잠겨 있습니다. 지금 코드로 금고를 다시 잠가 주세요.'
    : k.status === 'unverified' ? 'Google 계정에 연결되면 이 파일이 최신인지 확인합니다.' : '';
  return panel('지금 비상 복구 파일', h(state), `<div class="rows">${row('만든 날', h(atKo(kit.createdAt)))}${row('보관 방식', kit.mode === 'all-in-one' ? '한 파일에 함께 보관' : '나눠 보관')}${row('상태', h(state))}</div>${why ? `<p class="foot">${h(why)}</p>` : ''}`);
}
function codeExample(s) {
  const l = `${kick('되찾는 길 · 첫 주 안에 한 번')}${say('복구 코드를', '종이와 USB에 나눠 두세요.')}${then('Google 계정에 들어갈 수 없을 때, 종이에 적은 복구 코드와 USB의 비상 복구 파일을 함께 써서 백업을 엽니다.')}
    ${box('둘 다 있어야 열립니다', '종이 코드만으로도, USB 파일만으로도 열리지 않습니다. 종이는 금고나 서랍처럼 PC와 떨어진 곳에, USB는 다른 곳에 따로 두세요. 백업하는 폴더나 동기화 폴더 안에는 저장할 수 없습니다.')}
    ${acts([{ id: 'code-print', label: '인쇄', kind: 'main' }, { id: 'code-save', label: 'USB에 비상 파일 저장', kind: 'line' }, { id: 'home', label: '다음에 하기', kind: 'link' }], '<span class="hint">건너뛰면 설정 › 복구 코드에서 언제든 만들 수 있습니다.</span>')}`;
  const r = `<div class="print-area">${panel('업무 백업 · 복구 코드', `만든 날 2026. 11. 13. · ${h(s?.device || EX.device)} · ${h(s?.account?.email || EX.account)}`, `<div class="code">${grid(EX.codeGroups)}
    <p class="foot">새 PC에서 업무 백업을 깔고 첫 화면의 <b>「복구 코드로 되살리기」</b>를 누른 뒤, USB의 비상 복구 파일을 고르고 이 글자를 넣으세요. Google 계정 없이 열립니다.</p>
    <p class="foot">분실 신고나 사고 되돌리기를 하면 이 코드는 쓸 수 없게 되고, 새 코드를 다시 권해 드립니다.</p>
    <p class="foot print-note">${h(PRINT_NOTE)}</p></div>`)}</div>`;
  return { kind: 'flow', tone: 'ok', here: '복구 코드', top: TOP, back: 'home', html: flow(l, r), acts: { home: { id: 'home', to: 'home' } } };
}
/** 복구 코드 화면의 할 일 — 고르지 않았으면 복구 정보가 바뀐 PC는 「기존 코드로 USB 파일만」, 아니면 「새 코드」 */
export const codeTabOf = (s, vt) => (vt?.codeTab === 'new' || vt?.codeTab === 'existing' ? vt.codeTab : s?.recoveryKitStatus?.status === 'envelope_stale' ? 'existing' : 'new');
export function codeScreen(s, vt = {}, fake = false) {
  if (fake && !vt?.real) return codeExample(s);
  const k = s?.recoveryKitStatus || null, vaulted = !!s?.lastSecretVault?.id;
  const tab = codeTabOf(s, vt);
  const keep = vt?.keep === 'all-in-one' ? 'all-in-one' : 'split', aio = keep === 'all-in-one';
  const draft = tab === 'new' ? vt?.draft || null : null, saved = vt?.saved || null, run = runAny(vt);
  const canSave = (tab === 'existing' || !!draft) && (!aio || vt?.aioOk === true) && !run;
  // 새 코드로 USB 파일을 저장했는데 금고가 옛 코드로 잠겨 있으면, 같은 화면에서 바로 금고를 다시 잠근다(저장 결과의 needsVaultReseal).
  // 그동안은 이미 끝난 고르기와 저장 단추를 숨기고, 다음 걸음 상자와 그 단추만 첫 화면에 보인다.
  const resealing = !!saved?.needsVaultReseal;
  const reseal = resealing ? (() => {
    const refused = ['AUTO_RESEAL_REFUSED', 'VAULT_SOURCE_CHANGED', 'AI_LOGIN_FORBIDDEN'].includes(vt?.resealError);
    // 초안이 닫혔으면(10분이 지났거나 창을 다시 열었음) 이 화면에서는 잠글 수 없으니 금고 화면에서 코드를 넣어 잠근다
    const expired = vt?.resealError === 'DRAFT_EXPIRED' || !saved.draftId;
    const main = refused ? { id: 'code-to-vault', label: '비밀 열쇠 금고에서 파일 다시 고르기', kind: 'main' }
      : expired ? { id: 'code-to-vault', label: '비밀 열쇠 금고에서 다시 잠그기', kind: 'main' }
      : { id: 'code-reseal', label: '방금 만든 코드로 금고 다시 잠그기', kind: 'main', disabled: run };
    return `<div class="box warn rise i3"><b>다음 걸음: 비밀 열쇠 금고도 다시 잠가 주세요</b>새 복구 코드로 비상 파일을 저장했습니다. 지금 바로 비밀 열쇠 금고도 이 새 코드로 다시 잠가 주세요.${vt?.resealError ? `<br>${h(vaultFailureText(vt.resealError))}` : ''}</div>
      ${actsSplit([main, { id: 'home', label: '다음에 하기', kind: 'link' }])}`;
  })() : '';
  const done = saved && !resealing ? box('비상 복구 파일을 저장했습니다', saved.resealed ? '비밀 열쇠 금고도 새 코드로 다시 잠갔습니다. 종이 코드와 USB를 서로 다른 곳에 보관해 주세요.' : aio ? '이 USB 파일 하나로 백업을 열 수 있습니다. 잃어버리면 바로 분실 신고를 해 주세요.' : '종이 코드와 USB를 서로 다른 곳에 보관해 주세요. 둘 다 있어야 백업이 열립니다.') : '';
  // USB 파일은 저장했는데 이 PC 설정에 적지 못했을 때 — 새 코드를 버리지 않게 먼저 알린다
  // 「설정 기록 다시 저장」은 USB 파일을 다시 쓰지 않고 이 PC 설정에 적는 일만 다시 한다(GA3 · Q3)
  const recordWarn = vt?.recordError ? `<div class="box warn rise i3"><b>이 PC 설정에 기록하지 못했습니다</b>비상 복구 파일은 USB에 저장했지만 이 PC 설정에 기록하지 못했습니다. 방금 만든 복구 코드는 버리지 마세요. 「설정 기록 다시 저장」을 누르면 USB 파일은 그대로 두고 이 PC 설정에만 다시 적습니다.${vt?.recordRetryError ? `<br>${h(vaultFailureText(vt.recordRetryError))}` : ''}<div class="act">${small('code-record-retry', '설정 기록 다시 저장', '', run)}</div></div>` : '';
  const stale = k?.status === 'vault_key_mismatch' && !resealing ? warnBox('금고와 복구 코드가 다릅니다', '비밀 열쇠 금고가 다른 코드로 잠겨 있습니다. 금고를 잠근 코드로 USB 파일을 만들거나, 지금 코드로 금고를 다시 잠가 주세요.') : '';
  const recommendExisting = tab === 'existing' && k?.status === 'envelope_stale';
  const choose = resealing ? '' : `${vgroup('1. 코드 만들기')}
    ${picks('코드 만들기', [pick('ct', 'new', tab === 'new', '새 복구 코드 만들기', '새 코드를 만들어 종이에 적고 USB 파일도 새로 만듭니다.'),
      pick('ct', 'existing', tab === 'existing', '기존 코드로 USB 파일만 다시 만들기', recommendExisting ? '지금은 이쪽을 권합니다. 새 코드를 만들지 않고 종이에 적어 둔 코드로 최신 비상 파일만 만듭니다.'
        : tab === 'new' ? '종이에 적어 둔 코드가 이미 있으면 새 코드 없이 비상 파일만 갱신합니다.' : '새 코드를 만들지 않고 종이에 적어 둔 코드로 최신 비상 파일만 만듭니다.')])}
    ${vgroup('2. 보관 방식')}
    ${picks('보관 방식', [pick('ck', 'split', !aio, '나눠 보관(권장)', '종이 복구 코드와 USB 비상 파일을 따로 둡니다. 둘 다 있어야 백업이 열립니다.'),
      pick('ck', 'all-in-one', aio, '한 파일에 함께 보관(주의)', 'USB 파일 하나에 코드까지 함께 담습니다. 그 파일만 있으면 누구나 백업을 엽니다.')])}
    ${aio ? check('code-aio-ok', vt?.aioOk === true, '이 USB 파일 하나로 모든 백업과 비밀 열쇠를 열 수 있으므로 분실 시 즉시 분실 신고가 필요합니다') : ''}
    ${tab === 'existing' ? codeIn('code-exist', '종이에 적어 둔 복구 코드', !!vt?.show?.['code-exist']) : ''}`;
  // F3: 저장을 마친 초안은 종이에 적고 인쇄할 수 있게 남기되, 같은 초안으로 다시 저장하는 단추는 보이지 않는다
  const spent = !!draft && !!saved && !vt?.recordError;
  const bottom = resealing ? '' : actsSplit([tab === 'new' && !draft ? { id: 'code-draft', label: '새 코드 만들기', kind: 'main', disabled: run }
      : spent ? { id: 'code-print', label: '인쇄', kind: 'main', disabled: run }
      : { id: 'code-save', label: 'USB에 비상 파일 저장', kind: 'main', disabled: !canSave },
    draft && !spent ? { id: 'code-print', label: '인쇄', kind: 'line', disabled: run } : null,
    draft ? { id: 'code-redraft', label: '코드 다시 만들기', kind: 'link', disabled: run } : null,
    { id: 'home', label: '다음에 하기', kind: 'link' }], `<span class="hint">${tab !== 'new' ? '종이 코드는 그대로 두고, 지금 백업에 맞는 비상 파일만 새로 만듭니다.'
    : aio ? '이 창에 표시된 초안은 10분 뒤 지워집니다. 저장한 USB 파일에는 코드가 함께 들어갑니다.' : '이 창에 표시된 초안은 10분 뒤 지워지며 이 PC에는 저장하지 않습니다.'}</span>`);
  const l = `${kick(`${h(s?.device || '이 PC')} · 되찾는 길`)}${say('복구 코드를', '종이와 USB에 나눠 두세요.')}
    ${then('Google 계정에 들어갈 수 없을 때, 종이에 적은 복구 코드와 USB의 비상 복구 파일로 백업과 비밀 열쇠 금고(SSH 열쇠 · .env 파일)를 엽니다.')}
    ${recordWarn}${stale}${errBox(vt?.codeError)}
    ${choose}
    ${done}${reseal}
    ${bottom}`;
  const codePanel = draft ? `<div class="print-area">${panel('업무 백업 · 복구 코드', `만든 날 ${h(atKo(draft.createdAt))} · 백업 확인 번호 <span class="num">${h(draft.repositoryShort || '')}</span>`, `<div class="code">${grid(Array.isArray(draft.groups) ? draft.groups : [])}
    <p class="foot">맨 앞의 <b>SYNK-RK1</b>도 함께 적어 두세요. 새 PC 첫 화면의 <b>「복구 코드로 되살리기」</b>에서 USB 파일을 고른 뒤 이 글자를 넣습니다.</p>
    <p class="foot print-note">${h(PRINT_NOTE)}</p></div>`)}</div>` : '';
  const r = `${codePanel}${kitPanel(s)}`;
  return { kind: 'flow', tone: k?.status === 'envelope_stale' || k?.status === 'vault_key_mismatch' ? 'warn' : 'ok', here: '복구 코드', top: TOP, back: 'home', html: flow(l, r), acts: { home: { id: 'home', to: 'home' } } };
}

/* ── 복구 코드로 되살리기(Google 없이 열기) ─────────────────── */
export function codeOpenScreen(s, vt = {}) {
  const kit = vt?.kit || null, run = runAny(vt), ok = vt?.extOk === true;
  const how = kit ? (kit.mode === 'all-in-one' ? '한 파일에 함께 보관' : '나눠 보관') : '';
  const st = (n, done, now) => (done ? 'done' : now ? 'now' : 'wait');
  const step = (n, cls, title, body) => `<div class="step ${cls}"><span class="n">${n}</span><div><h4>${title}</h4>${body}</div></div>`;
  const codeStep = !kit ? '<p>나눠 보관한 파일이면 종이에 적은 복구 코드를 함께 넣습니다.</p>'
    : kit.needsCode ? codeIn('code-open-in', '종이에 적어 둔 복구 코드', !!vt?.show?.['code-open-in']) : '<p>이 파일에는 코드가 함께 들어 있어 따로 넣지 않습니다.</p>';
  const l = `${kick('Google 계정 없이 열기')}${say('복구 코드로', '백업을 엽니다.')}
    ${then('USB에 저장해 둔 비상 복구 파일을 고르고, 나눠 보관했다면 종이에 적은 복구 코드를 함께 넣으세요. 이 PC는 파일을 되살리기만 하는 연결로 열립니다.')}
    ${errBox(vt?.openError, '열지 못했습니다')}
    <div class="steps rise i3">
      ${step(1, st(1, !!kit, !kit), '비상 복구 파일 고르기', `${kit ? `<p>${kit.mode === 'all-in-one' ? '파일 고름 · 한 파일에 함께 보관' : '파일 고름 · 나눠 보관'}</p>` : '<p>USB에 저장한 비상 복구 파일을 고릅니다.</p>'}<div class="lk">${small('open-pick', kit ? '다른 파일 고르기' : '파일 고르기', '', run)}</div>`)}
      ${step(2, st(2, ok, !!kit && !ok), '직접 만든 파일인지 확인', check('open-ok', ok, 'Google 계정 대조 없이 외부 복구 파일로 엽니다. 본인이 직접 만든 파일임을 확인했습니다.', !kit))}
      ${step(3, st(3, false, !!kit && ok), kit && !kit.needsCode ? '코드는 파일에 함께 있음' : '복구 코드 넣기', codeStep)}
    </div>
    ${acts([{ id: 'open-go', label: '백업 열기', kind: 'main', disabled: !kit || !ok || run }, { id: 'home', label: '돌아가기', kind: 'link' }])}`;
  const info = kit ? `<div class="rows">${row('보관 방식', h(how))}${row('만든 날', h(atKo(kit.createdAt)))}${row('백업 확인 번호', `<span class="num">${h(kit.repositoryShort || '')}</span>`)}</div>` : '<p class="empty">아직 고른 파일이 없습니다.</p>';
  const r = panel('고른 비상 복구 파일', kit ? h(how) : '', `${info}
    <h3>알아 두세요</h3><div class="notes">${[
      'Google 계정을 거치지 않고 이 파일과 코드만으로 엽니다. 남이 건넨 파일은 열지 마세요.',
      '열린 뒤에는 일반 파일 되살리기와 비밀 열쇠 금고(SSH 열쇠 · .env 파일)에서 자료를 꺼낼 수 있습니다. 이어서 백업하려면 Google 로그인이 필요합니다.',
      ...(kit?.hasWarning || kit?.mode === 'all-in-one' ? ['코드까지 함께 담긴 파일입니다. 연 뒤에는 그 USB를 안전한 곳에 두거나 분실 신고를 검토해 주세요.'] : []),
    ].map((t) => `<p class="note">${h(t)}</p>`).join('')}</div>`);
  return { kind: 'flow', tone: vt?.openError ? 'warn' : 'setup', here: '복구 코드로 되살리기', top: TOP, back: 'home', html: flow(l, r), acts: { home: { id: 'home', to: 'home' } } };
}

/* ── 비밀 열쇠 금고 ─────────────────── */
/** 고른 파일인지 — 창이 바꾼 고름이 없으면, 사라진 채 금고에만 남은 파일 말고는 모두 고른다 */
export function vaultPicked(c, picks) {
  if (picks && Object.hasOwn(picks, c.id)) return picks[c.id] === true;
  return !(c.inVault && c.stale && !c.mtime);
}
export function vaultCandidates(vt) {
  const seen = new Set(), out = [];
  for (const c of [...(Array.isArray(vt?.scan?.candidates) ? vt.scan.candidates : []), ...(Array.isArray(vt?.picked) ? vt.picked : [])]) if (c && typeof c.id === 'string' && !seen.has(c.id)) { seen.add(c.id); out.push(c); }
  return out;
}
const REJECT_GROUP = (list) => {
  const by = {};
  for (const r of list) { const k = r?.reason || 'other'; (by[k] ||= []).push(r); }
  return Object.entries(by).map(([reason, xs]) => `<div class="fl plain"><span class="nm">${h(xs.slice(0, 3).map((x) => x?.name || '이름 없음').join(', '))}${xs.length > 3 ? ` 외 ${h(count(xs.length - 3))}개` : ''}</span><span class="vl">${h(count(xs.length))}개</span><span class="ds">${h(vaultRejectKo(reason))}</span></div>`).join('');
};
const kitMismatch = (s) => s?.recoveryKitStatus?.status === 'vault_key_mismatch' || s?.recoveryKitStatus?.vaultKeyMismatch === true;
function statusBoxes(s) {
  const out = [];
  // F1: 새 코드로 비상 복구 파일을 만들었는데 금고는 아직 예전 코드로 잠겨 있다 — 새 코드로 다시 잠그라고 먼저 말한다
  if (kitMismatch(s)) out.push(warnBox('비상 복구 파일과 금고의 복구 코드가 다릅니다', '지금 비상 복구 파일을 만든 새 복구 코드로 금고를 다시 잠가 주세요. 예전 코드로 잠그면 새 비상 복구 파일과 계속 어긋납니다.'));
  if (!s.lastSecretVault?.id) out.push(warnBox('첫 금고를 잠가 주세요', '첫 금고를 잠그면 일반 백업이 이어집니다. 그때까지는 백업을 쉽니다.'));
  if (s.secretVaultMissing) out.push(warnBox('보관된 금고를 찾지 못했습니다', '보관된 금고를 찾지 못했습니다. 복구 코드로 다시 잠가 주세요.'));
  if (s.secretVaultStale) {
    // 바뀐 파일과 확인하지 못한 파일은 따로 말한다 — 읽지 못한 파일을 바뀌었다고 하지 않는다
    const { changed, unread } = vaultStaleCounts(s);
    const e = s.lastSecretVaultError?.auto ? s.lastSecretVaultError : null;
    const text = `${changed > 0 ? `바뀐 파일 ${count(changed)}개가 금고 속 내용과 다릅니다. ` : ''}${unread > 0 ? `파일 ${count(unread)}개는 상태를 확인하지 못했습니다. ` : ''}${changed > 0 ? '복구 코드로 다시 잠가 주세요.' : '파일이 그 자리에 있는지 확인한 뒤 「다시 찾기」를 눌러 주세요.'}${e ? ` 저절로 다시 잠그지 못한 까닭: ${failureText(e.code)}` : ''}`;
    out.push(warnBox(changed > 0 ? '잠근 뒤 바뀐 파일이 있습니다' : '금고 파일 상태를 확인하지 못했습니다', text));
  }
  const pp = s.secretVaultPriorPlain;
  if (pp) {
    const parts = [pp.priorSnapshotsRemain ? '금고를 켜기 전에 만든 백업이 아직 남아 있어, 그 안의 예전 .env와 SSH 열쇠를 읽을 수 있습니다.' : '금고를 켜기 전에 만든 백업은 목록에서 지웠습니다.',
      pp.packResiduePossible ? '지운 뒤에도 조각이 한동안 남을 수 있습니다.' : '', pp.keysRotated ? '열쇠는 이미 새로 바꾸셨습니다.' : '지금 쓰는 SSH 열쇠와 연결 열쇠를 새로 발급해 바꿔 두시길 권합니다.'].filter(Boolean).join(' ');
    const ppTitle = pp.priorSnapshotsRemain ? '금고 전 백업에 예전 열쇠가 남아 있습니다' : pp.packResiduePossible ? '금고 전 백업 조각이 남아 있을 수 있습니다' : '금고 전 백업 목록은 지웠습니다';
    out.push(`<div class="box warn rise i3"><b>${h(ppTitle)}</b>${h(parts)}${pp.keysRotated ? '' : `<div class="act">${small('vault-rotated', '열쇠 교체 완료')}</div>`}</div>`);
  }
  return out.join('');
}
function sealPanel(s, vt) {
  const list = vaultCandidates(vt), run = runAny(vt);
  const tools = `<div class="selbar"><span>${list.length ? `<b>${count(list.filter((c) => vaultPicked(c, vt?.picks)).length)}개</b> 고름 · ${count(list.length)}개 찾음` : ' '}</span><span>${small('vault-rescan', '다시 찾기', '', run || vt?.scan === undefined)} ${small('vault-pick', '다른 파일 고르기', '', run)}</span></div>`;
  let body;
  if (vt?.scanError) body = `<p class="empty">${h(vaultFailureText(vt.scanError))} 「다시 찾기」를 눌러 주세요.</p>`;
  else if (vt?.scan === undefined) body = '<p class="empty">이 PC의 SSH 열쇠와 백업하는 폴더의 .env 파일을 찾는 중입니다.</p>';
  else if (!list.length) body = '<p class="empty">담을 파일을 찾지 못했습니다. 「다른 파일 고르기」로 직접 골라 주세요.</p>';
  else body = `<div class="files vfiles" role="group" aria-label="금고에 담을 파일">${list.map((c) => {
    const on = vaultPicked(c, vt?.picks), tags = [c.inVault ? '잠김' : '', c.stale ? '바뀜' : ''].filter(Boolean).join(' · ');
    return `<div class="fl vf"><label class="vchk"><input type="checkbox" data-act="vault-cand" data-cand="${h(c.id)}"${on ? ' checked' : ''}${run ? ' disabled' : ''}><span class="nm">${h(c.name || '이름 없음')}</span></label><span class="vl">${h(tags)}</span>`
      + `<span class="ds">${h(vaultKindKo(c.kind))}${Number.isFinite(c.size) ? ` · ${h(size(c.size))}` : ''} · ${h(c.folder || '')}</span></div>`;
  }).join('')}</div>`;
  const rej = [...(Array.isArray(vt?.scan?.rejected) ? vt.scan.rejected : []), ...(Array.isArray(vt?.pickRejected) ? vt.pickRejected : [])];
  const rejHtml = rej.length ? `<h3>담지 않는 파일</h3><div class="files">${REJECT_GROUP(rej)}</div>${rej.some((r) => r?.reason === 'ai_login_token') ? '<p class="foot">AI 구독 로그인 파일은 어떤 경우에도 금고에 담지 않습니다. 새 PC에서 다시 로그인해 주세요.</p>' : ''}` : '';
  const more = vt?.scan?.truncated ? '<p class="foot">.env 파일이 많아 200개까지만 찾았습니다. 더 필요하면 「다른 파일 고르기」로 직접 골라 주세요.</p>' : '';
  return panel('금고에 담을 파일', '값은 화면에 보이지 않습니다', `${tools}${body}${more}${rejHtml}`);
}
/** 보관된 금고 목록 · 되살린 결과(복구 전용 PC는 이것만, 백업하는 PC는 「보관된 금고 확인 · 되살리기」 쪽) */
function listPanel(s, vt) {
  const run = runAny(vt), list = Array.isArray(vt?.list) ? vt.list : null, kitKey = s?.recoveryKitStatus?.kit?.keyId || null;
  const head = `<div class="selbar"><span>${list ? `${count(list.length)}개` : ' '}</span><span>${small('vault-list', list ? '다시 불러오기' : '보관된 금고 불러오기', '', run)}</span></div>`;
  let body;
  if (vt?.listError) body = `<p class="empty">${h(vaultFailureText(vt.listError))}</p>`;
  else if (busy(vt, 'vault-list')) body = '<p class="empty">보관된 금고를 불러오는 중입니다.</p>';
  else if (!list) body = '<p class="empty">「보관된 금고 불러오기」를 누르면 이 백업에 보관된 금고 판을 보여 드립니다.</p>';
  else if (!list.length) body = '<p class="empty">보관된 금고가 없습니다.</p>';
  else {
    // 고른 판 하나만 Tab으로 들어오고(없으면 첫 판), 판 사이는 화살표로 옮긴다(app.js)
    const hasSelected = list.some((x) => x.id === vt?.snap);
    body = `<div class="files" role="radiogroup" aria-label="보관된 금고">${list.map((x, idx) => {
    const on = vt?.snap === x.id, who = x.hostname || (x.deviceId ? `기기 ${x.deviceId.slice(0, 6)}` : '기기 모름');
    return `<button class="fl" type="button" role="radio" aria-checked="${on}" tabindex="${on || (!hasSelected && idx === 0) ? 0 : -1}" data-act="vault-snap" data-snap="${h(x.id)}"${run ? ' aria-disabled="true"' : ''}><span class="cb" aria-hidden="true"></span><span class="nm">${h(atKo(x.at))}</span><span class="vl">${h(who)}</span>`
      + `<span class="ds">열쇠 번호 <span class="num">${h(String(x.keyId || '').slice(0, 8) || '모름')}</span>${kitKey && x.keyId === kitKey ? ' · 지금 비상 복구 파일과 같은 코드' : ''}</span></button>`;
  }).join('')}</div>`;
  }
  return `${panel('보관된 금고', '', `${head}${body}`)}${resultPanel(vt)}`;
}
function inspectHtml(info) {
  if (!info || typeof info !== 'object') return '';
  const pubs = Array.isArray(info.sshPublicKeys) ? info.sshPublicKeys : [], hosts = Array.isArray(info.sshHosts) ? info.sshHosts : [];
  const envs = Array.isArray(info.envFiles) ? info.envFiles : [], others = Array.isArray(info.otherFiles) ? info.otherFiles : [];
  const sec = (title, items) => `<h3>${h(title)}</h3>${items.length ? `<div class="files">${items.join('')}</div>` : '<p class="foot">없음</p>'}`;
  return sec('SSH 공개 열쇠 지문', pubs.map((p) => `<div class="fl plain"><span class="nm">${h(String(p?.relPath || '').split('/').pop() || '이름 없음')}</span><span class="vl"></span><span class="ds num">${p?.fingerprint ? `지문 ${h(String(p.fingerprint).replace(/^[A-Z0-9-]+:/i, ''))}` : '지문을 읽지 못함'}</span></div>`))
    + sec('SSH 접속 호스트', hosts.map((x) => `<div class="fl plain"><span class="nm">${h(x)}</span><span class="vl"></span></div>`))
    + sec('.env 파일', envs.map((x) => `<div class="fl plain"><span class="nm">${h(String(x || '').split(/[\\/]/).pop())}</span><span class="vl"></span><span class="ds">${h(x)}</span></div>`))
    + sec('그 밖의 파일', others.map((x) => `<div class="fl plain"><span class="nm">${h(String(x?.relPath || '').split(/[\\/]/).pop() || '이름 없음')}</span><span class="vl">${h(vaultKindKo(x?.kind))}</span><span class="ds">${h(x?.relPath || '')}</span></div>`));
}
function resultPanel(vt) {
  if (vt?.resultError) return panel('결과', '', `<p class="empty">${h(vaultFailureText(vt.resultError))}</p>`);
  const res = vt?.result;
  if (!res) return '';
  const v = res.value || {};
  if (res.kind === 'inspect' || v.blocked) {
    const info = res.kind === 'inspect' ? v : v.inspect;
    // 잃어버린 PC일 때만 「폐기할 목록」이다. 고장 · 교체로 먼저 본 목록은 금고에 담긴 것을 보여 줄 뿐이다
    if (v.blocked || res.reason === 'lost_or_stolen') return panel('폐기할 열쇠 목록', '디스크에 쓰지 않음', `<p class="foot">이 PC에는 아무것도 쓰지 않았습니다. 아래 열쇠는 잃어버린 PC에도 있으니, 쓰는 곳에서 폐기하고 새로 발급해 주세요.</p>${inspectHtml(info)}`);
    return panel('금고에 담긴 열쇠 목록', '디스크에 쓰지 않음', `<p class="foot">이 PC에는 아무것도 쓰지 않고 금고에 담긴 목록만 먼저 확인했습니다.</p>${inspectHtml(info)}`);
  }
  const results = Array.isArray(v.results) ? v.results : [];
  const skipped = results.filter((x) => x?.status && x.status !== 'restored');
  const pairs = Array.isArray(v.pairs) ? v.pairs.filter((p) => p?.status === 'partial' || p?.status === 'partial_concurrent') : [];
  const rows = results.map((x) => `<div class="fl plain"><span class="nm">${h(String(x?.relPath || '').split(/[\\/]/).pop() || '이름 없음')}</span><span class="vl">${h(vaultResultKo(x?.status))}</span><span class="ds">${h(vaultKindKo(x?.kind))}${x?.target ? ` · ${h(x.target)}` : ''}</span></div>`).join('');
  const out = skipped.length && res.target === 'mapped_projects'
    ? `<div class="act">${small('vault-skipped-out', '건너뛴 파일 별도 안전 폴더로 꺼내기')}</div><p class="foot">복구 코드를 다시 넣은 뒤 누르면, 건너뛴 파일 ${h(count(skipped.length))}개만 고른 안전 폴더에 꺼냅니다.</p>${vt?.skippedError ? `<p class="foot">꺼내지 못했습니다. ${h(vaultFailureText(vt.skippedError))}</p>` : ''}` : '';
  return panel('되살린 결과', `되살림 ${h(count(Number(v.restored) || 0))}개 · 모두 ${h(count(results.length))}개`, `${pairs.length ? '<p class="foot">SSH 열쇠 쌍 가운데 한쪽만 놓였습니다. 그 열쇠는 쓰기 전에 짝이 맞는지 확인해 주세요.</p>' : ''}${rows ? `<div class="files">${rows}</div>` : '<p class="empty">놓은 파일이 없습니다.</p>'}${out}`);
}
function restoreLeft(s, vt, inBackup) {
  const run = runAny(vt), reason = vt?.reason === 'lost_or_stolen' ? 'lost_or_stolen' : 'broken_or_replaced', lost = reason === 'lost_or_stolen', lostOk = vt?.lostOk === true;
  const target = vt?.target === 'mapped_projects' ? 'mapped_projects' : 'safe_folder', can = !!vt?.snap && !run;
  return `${picks('되살리는 까닭', [pick('vr', 'broken_or_replaced', !lost, 'PC 고장 또는 교체', '새 PC에 열쇠를 되살립니다.'),
      pick('vr', 'lost_or_stolen', lost, 'PC 분실 또는 도난', '디스크에 쓰지 않고 폐기하고 바꿀 열쇠 목록만 먼저 확인합니다.')])}
    ${lost ? check('vault-lost-ok', lostOk, '분실한 PC의 열쇠를 폐기하고 교체해야 함을 이해했으며 이 PC에 복원합니다') : ''}
    ${lost && !lostOk ? notes(['체크하지 않으면 디스크에는 아무것도 쓰지 않고, 폐기할 열쇠 목록만 보여 드립니다.']) : ''}
    ${!lost || lostOk ? picks('놓을 자리', [pick('vt', 'safe_folder', target === 'safe_folder', '별도 안전 폴더로 꺼내기(권장)', '동기화 폴더와 백업하는 폴더 밖의 폴더를 골라 꺼냅니다.'),
      pick('vt', 'mapped_projects', target === 'mapped_projects', '옮겨 온 프로젝트 자리에 놓기', '건너뛴 파일은 결과에서 바로 안전 폴더로 꺼낼 수 있습니다.')]) : ''}
    ${codeIn('vault-rcode', '금고를 잠근 복구 코드', !!vt?.show?.['vault-rcode'])}
    ${acts([{ id: 'vault-restore', label: lost && !lostOk ? '폐기할 목록 받기' : '비밀 열쇠 되살리기', kind: 'main', disabled: !can }, !lost || lostOk ? { id: 'vault-inspect', label: lost ? '폐기할 목록 먼저 보기' : '담긴 목록 먼저 보기', kind: 'line', disabled: !can } : null,
      inBackup ? { id: 'vault-tab-seal', label: '금고 잠그기로 돌아가기', kind: 'link' } : { id: 'home', label: '돌아가기', kind: 'link' }],
      `<span class="hint">${vt?.snap ? '고른 금고 판을 이 코드로 엽니다.' : '오른쪽에서 보관된 금고 판을 먼저 골라 주세요.'}</span>`)}`;
}
export function vaultScreen(s, vt = {}, now = Date.now()) {
  const st = s || {}, device = h(st.device || '이 PC'), run = runAny(vt);
  const base = { kind: 'flow', here: '비밀 열쇠 금고', top: TOP, back: 'home', acts: { home: { id: 'home', to: 'home' } } };
  // 복구 전용 연결(복구 코드로 연 PC · 되살리기만 하는 PC)은 보관된 금고를 확인하고 되살리기만 한다
  if (st.mode === 'restore') {
    const l = `${kick(`${device} · 되살리기만 하는 연결`)}${say('보관된 금고에서', '비밀 열쇠를 꺼냅니다.')}
      ${then('SSH 열쇠와 .env 파일은 복구 코드로 잠근 금고에 따로 있습니다. 같은 복구 코드로 열어 이 PC에 되살리거나, 잃어버린 PC에서 폐기할 열쇠를 확인합니다.')}
      ${restoreLeft(st, vt, false)}`;
    return { ...base, tone: 'moved', html: flow(l, listPanel(st, vt)) };
  }
  if (st.secretVaultEnabled !== true) {
    const l = `${kick(`${device} · 비밀 열쇠 금고 꺼짐`)}${say('SSH 열쇠와 .env 파일을', '복구 코드로 따로 잠급니다.')}
      ${then('켜면 SSH 열쇠(서버·Git 접속 열쇠)와 .env 설정 파일은 일반 백업에 담지 않고, 복구 코드로만 열리는 금고에 따로 둡니다. Google 계정만으로는 이 금고를 열 수 없습니다.')}
      ${notes(['켠 뒤에는 첫 금고를 잠글 때까지 백업을 쉽니다.', '복구 코드를 잃어버리면 금고를 열 수 없습니다. 먼저 복구 코드와 비상 복구 파일을 만들어 두세요.'])}
      ${errBox(vt?.vaultError)}
      ${acts([{ id: 'vault-enable', label: '비밀 열쇠 금고 켜기', kind: 'main', disabled: run }, { id: 'code', label: '복구 코드 만들기', kind: 'link' }])}`;
    const r = panel('켜면 달라지는 것', '', `<div class="rows">${row('SSH 열쇠', '일반 백업에서 빼고 금고에 잠금')}${row('.env 파일', '일반 백업에서 빼고 금고에 잠금')}${row('여는 방법', '복구 코드')}${row('AI 구독 로그인', '어디에도 담지 않음')}</div>`);
    return { ...base, tone: 'ok', html: flow(l, r), acts: { ...base.acts, code: { id: 'code', to: 'code' } } };
  }
  const tab = vt?.tab === 'restore' ? 'restore' : 'seal';
  const tabs = `<div class="mvopt vtabs rise i2" role="group" aria-label="금고에서 할 일"><button type="button" data-act="vault-tab-seal" aria-pressed="${tab === 'seal'}">금고 잠그기</button><button type="button" data-act="vault-tab-restore" aria-pressed="${tab === 'restore'}">보관된 금고 확인 · 되살리기</button></div>`;
  const tone = !st.lastSecretVault?.id || st.secretVaultMissing || st.secretVaultStale || st.secretVaultPriorPlain?.actionRequired ? 'warn' : 'ok';
  if (tab === 'restore') {
    const l = `${kick(`${device} · 비밀 열쇠 금고`)}${say('보관된 금고에서', '비밀 열쇠를 꺼냅니다.')}${tabs}${restoreLeft(st, vt, true)}`;
    return { ...base, tone, html: flow(l, listPanel(st, vt)) };
  }
  const list = vaultCandidates(vt), chosen = list.filter((c) => vaultPicked(c, vt?.picks));
  const removing = list.some((c) => c.inVault && !vaultPicked(c, vt?.picks)), auto = st.secretVaultAutoReseal !== false;
  const l = `${kick(`${device} · 비밀 열쇠 금고`)}${say('비밀 열쇠를', '복구 코드로 잠급니다.')}${tabs}
    ${then('SSH 열쇠(서버·Git 접속 열쇠)와 .env 설정 파일은 일반 백업에 담지 않고, 복구 코드로 잠근 금고에만 따로 둡니다.')}
    ${statusBoxes(st)}${errBox(vt?.vaultError)}
    <div class="rows tight rise i3">${row('이 PC 자동 갱신', auto ? '켜짐' : '꺼짐', small('vault-auto', auto ? '끄기' : '켜기', ` aria-label="${auto ? '자동 갱신 끄기' : '자동 갱신 켜기'}"`, run))}</div>
    <p class="foot rise i3">${auto ? '잠근 파일이 바뀌면 저절로 다시 잠급니다. 금고 열쇠는 이 PC 보안 보관소에만 따로 두고 클라우드에는 보내지 않습니다.' : '자동 갱신이 꺼져 있습니다. 잠근 파일이 바뀌면 이 화면에서 복구 코드로 직접 다시 잠가 주세요.'}</p>
    ${removing ? check('vault-removal-ok', vt?.removalOk === true, '이미 잠근 파일을 금고에서 빼는 것을 확인했습니다') : ''}
    ${vt?.resealDraft ? box('방금 만든 새 복구 코드로 잠급니다', '복구 코드 화면에서 만든 새 코드로 잠그므로 코드를 다시 넣지 않아도 됩니다. 이 화면을 떠나면 새 코드는 닫힙니다.')
      : codeIn('vault-code', '복구 코드', !!vt?.show?.['vault-code'], !st.lastSecretVault?.id ? '앞서 만들어 둔 복구 코드를 넣어 주세요. 아직 없다면 복구 코드 화면에서 먼저 만듭니다.' : kitMismatch(st) ? '지금 비상 복구 파일을 만든 새 복구 코드를 넣어 주세요.' : '금고를 잠근 코드와 같은 코드를 넣어 주세요. 새 코드로 바꾸려면 복구 코드 화면에서 먼저 만듭니다.')}
    ${acts([{ id: 'vault-seal', label: '복구 코드로 금고 잠그기', kind: 'main', disabled: run || !chosen.length || (removing && vt?.removalOk !== true) }, { id: 'code', label: '복구 코드 화면', kind: 'link' }],
      `<span class="hint">${chosen.length ? `고른 파일 ${count(chosen.length)}개를 잠급니다.` : '잠글 파일을 하나 이상 골라 주세요.'}${st.lastSecretVault?.at ? ` 마지막으로 잠근 때 ${h(whenKo(st.lastSecretVault.at, now))}.` : ''}</span>`)}`;
  return { ...base, tone, html: flow(l, sealPanel(st, vt)), acts: { ...base.acts, code: { id: 'code', to: 'code' } } };
}

/* ── 토큰 제외 이어 하기 ─────────────────── */
const STAGES = ['env', 'ai', 'sessions', 'git'];
/** .env 이름 — 테두리 없이 고정폭 글자로 쉼표를 이어 한 덩어리로 적는다 */
const keyList = (keys, max = 40) => `<span class="env-keys">${h(keys.slice(0, max).join(', '))}</span>${keys.length > max
  ? `<details class="env-more"><summary>나머지 ${h(count(keys.length - max))}개 더 보기</summary><span class="env-keys">${h(keys.slice(max).join(', '))}</span></details>` : ''}`;
function contPanels(r, counts) {
  const env = Array.isArray(r?.env) ? r.env : [], mem = Array.isArray(r?.memories) ? r.memories : [], skills = Array.isArray(r?.skills) ? r.skills : [];
  const git = Array.isArray(r?.git) ? r.git : [], c = counts || r?.counts || {}, cut = r?.truncated || {};
  const p1 = panel('환경 변수 이름 목록', `.env ${count(Number(c.envFiles) || env.length)}개 · 이름 ${count(Number(c.envKeys) || 0)}개`, `<p class="foot">이름만 적었습니다. 값은 담지 않았으니 새 PC에서 다시 채워 주세요.</p>${env.length ? `<div class="files">${env.map((f) => {
    const odd = f?.dialectConflict ? (Number.isFinite(f.uncertainKeys) ? `확인 못 한 이름 ${count(f.uncertainKeys)}개` : '확인 못 한 이름 있음') : f?.skipped ? (f.skipped === 'too_large' ? '너무 커서 건너뜀' : '읽지 못함') : '';
    return `<div class="fl plain env"><span class="nm">${h(String(f?.path || '').split(/[\\/]/).pop())}</span><span class="vl${f?.dialectConflict ? ' warn' : ''}">${h(odd || `${count(Array.isArray(f?.keys) ? f.keys.length : 0)}개`)}</span><span class="ds">${h(f?.path || '')}</span>${Array.isArray(f?.keys) && f.keys.length ? keyList(f.keys) : ''}</div>`;
  }).join('')}</div>` : '<p class="empty">찾은 .env 파일이 없습니다.</p>'}${cut.env ? '<p class="foot">많아서 앞의 200개만 보입니다.</p>' : ''}`);
  const p2 = panel('AI 기억과 스킬 참고 사본', `기억 ${count(Number(c.memories) || mem.length)}개 · 스킬 ${count(Number(c.skills) || skills.length)}개`, `<h3>Claude 프로젝트 기억</h3>${mem.length ? `<div class="files">${mem.map((m) => `<div class="fl plain"><span class="nm">${h(m?.name || '이름 없음')}</span><span class="vl">${Number.isFinite(m?.size) ? h(size(m.size)) : ''}</span><span class="ds">${h(m?.originalProjectPath || m?.project || '')}</span></div>`).join('')}</div>` : '<p class="foot">없음</p>'}
    <h3>AI 스킬</h3><p class="foot">참고 사본 전용입니다. 자동으로 실행되는 자리에는 놓지 않습니다.</p>${skills.length ? `<div class="files">${skills.map((x) => `<div class="fl plain"><span class="nm">${h(String(x?.relPath || '').split(/[\\/]/).filter(Boolean).slice(-2).join(' › ') || '이름 없음')}</span><span class="vl${x?.hasHooks ? ' warn' : ''}">${x?.hasHooks ? '훅(자동 실행 명령) 포함 · 직접 확인 필요' : ''}</span><span class="ds">${h(x?.root || '')}</span></div>`).join('')}</div>` : '<p class="foot">없음</p>'}`);
  const p3 = panel('최근 14일 AI 대화 기록', '', `<div class="rows">${row('대상 파일', `${h(count(Number(c.sessions) || 0))}개`)}${row('모두 합한 크기', h(size(Number(c.sessionBytes) || 0)))}${row('민감한 정보 의심으로 뺀 파일', `${h(count(Number(c.excludedSecrets) || 0))}개`)}</div>`);
  const p4 = panel('Git 작업 폴더 상태', `${count(Number(c.gitRepos) || git.length)}곳 · 커밋하지 않은 파일 ${count(Number(c.gitDirty) || 0)}개`, `${git.length ? `<div class="files">${git.map((g) => {
    const remotes = Array.isArray(g?.remotes) ? g.remotes.filter((x) => x && x.url).map((x) => `${x.name}: ${x.url}`) : [];
    const filt = g?.trackedScanSkipped || (Array.isArray(g?.filters) && g.filters.length);
    return `<div class="fl plain git"><span class="nm">${h(String(g?.path || '').split(/[\\/]/).pop())}</span><span class="vl">${g?.detached ? '브랜치 밖' : h(g?.branch || '브랜치 모름')}</span><span class="ds">${h(g?.path || '')}</span>`
      + `<span class="ds">${remotes.length ? h(remotes.join(' · ')) : '원격 주소 없음'} · ${filt ? `스테이징했거나 새로 만든 파일 ${h(count(Number(g?.dirty) || 0))}개 · 고친 추적 파일은 직접 확인` : `커밋하지 않은 파일 ${h(count(Number(g?.dirty) || 0))}개`}${g?.statusError ? ' · 상태를 다 읽지 못함' : ''}</span>${filt ? '<span class="why">필터가 설정된 폴더는 추적 파일 비교를 건너뛰었습니다.</span>' : ''}</div>`;
  }).join('')}</div><p class="foot">원격 주소에 들어 있던 로그인 정보는 지우고 보여 드립니다.</p>` : '<p class="empty">찾은 Git 작업 폴더가 없습니다.</p>'}`);
  return `${p1}${p2}${p3}${p4}`;
}
const aiCountKo = (n) => {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  const c = count(v);
  return String(c).endsWith('개') ? String(c) : `${c}개`;
};
const aiWhenKo = (at, now) => {
  if (!at) return '';
  return String(whenKo(at, now) || '')
    .replace(/(\d{1,2}):(\d{2})/g, '$1시 $2분')
    .replace(/[:;·#]/g, ' ');
};
const aiItemBox = (title, text) => `<div class="box"><b>${h(title)}</b>${h(text)}</div>`;
const aiActBox = (title, text, btnList = [], warn = false, extraHtml = '') => {
  const btns = btnList.filter(Boolean);
  return `<div class="box${warn ? ' warn' : ''}"><b>${h(title)}</b>${h(text)}${extraHtml}${btns.length ? `<div class="act">${btns.map(act).join('')}</div>` : ''}</div>`;
};
const aiFullTimeKo = (at) => {
  if (at === null || at === undefined || at === '') return '';
  const raw = typeof at === 'string' && /^\d+$/.test(at.trim()) ? Number(at.trim()) : at;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(at).replace(/[:;·#—–―-]/g, ' ');
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hr24 = d.getHours();
  const ampm = hr24 < 12 ? '오전' : '오후';
  const hr = hr24 % 12 || 12;
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${y}년 ${m}월 ${day}일 ${ampm} ${hr}시 ${min}분 ${sec}초`;
};
const AI_RUN_IDS = ['ai-accept', 'ai-off', 'ai-now', 'ai-drill', 'ai-preview', 'ai-apply', 'ai-history', 'ai-restore'];

function buildAiResumePanel({ ai, isRestore, isBackup, enabled, last, where, hasRestore, runningId, running, busy, vt, ready }) {
  const curReadyId = ready ? ready.id : null;
  const disc = last && last.discovery && typeof last.discovery === 'object' ? last.discovery : null;
  const showDrill = Boolean(!isRestore && isBackup && enabled);
  const drill = showDrill && ai.drill && typeof ai.drill === 'object' ? ai.drill : null;
  const resumePreview = ready && vt?.aiResume && vt.aiResume.context === ai.context && vt.aiResume.readyId === ready.id && vt.aiResume.preview
    ? vt.aiResume.preview
    : null;
  const resumeApplied = vt?.aiApplied && vt.aiApplied.context === ai.context && (!ready || vt.aiApplied.readyId === ready.id)
    ? vt.aiApplied
    : null;
  const rawHist = vt?.aiHistory && vt.aiHistory.context === ai.context ? vt.aiHistory : null;
  const hist = rawHist
    ? (rawHist.selected && rawHist.readyId !== curReadyId ? { ...rawHist, selected: null } : rawHist)
    : null;

  let applyBlock = '';
  if (ready && resumePreview) {
    const avail = Math.max(0, Number(resumePreview.available) || 0);
    const conf = Math.max(0, Number(resumePreview.conflicts) || 0);
    const man = Math.max(0, Number(resumePreview.manual) || 0);
    const pTools = Array.isArray(resumePreview.tools) ? resumePreview.tools.filter(Boolean).map(String) : [];
    const readyAtText = ready.at ? `복원 시점 ${aiFullTimeKo(ready.at)} 기준 미리보기 결과입니다. ` : '';
    const toolPart = pTools.length ? `, 확인된 도구 ${pTools.join(', ')}` : '';
    const emptyPart = avail > 0 ? '' : ' 현재 새로 추가할 수 있는 항목이 없어 자동 적용을 실행하지 않습니다.';
    applyBlock = aiActBox(
      'AI 작업 자료 적용',
      `${readyAtText}포함 가능 ${aiCountKo(avail)}, 충돌 제외 ${aiCountKo(conf)}, 수동 확인 ${aiCountKo(man)}${toolPart}입니다. 이 미리보기는 10분 안에 한 번만 유효합니다. 기존 파일을 덮지 않고 현재 사용자 홈의 앱 원래 위치에 새 지원 대화, 기억, 메모, 계획 파일, 생성 이미지만 추가하며 예전 기억과 대화를 AI가 읽어 이후 응답과 행동에 영향을 줄 수 있습니다. 스크립트, 데이터베이스, 로그인 파일, 실행 설정 이동과 원래 계정 자동 로그인, 앱 내 세션 재개는 지원하지 않습니다. 전역 지침이나 실행 설정은 직접 확인하고 AI 작업/업무 인계.txt는 되살린 새 폴더에서 확인해 주세요.${emptyPart}`,
      [
        avail > 0 ? { id: 'ai-apply', label: runningId === 'ai-apply' ? '적용하는 중' : 'AI 작업 자료 적용', kind: 'main', disabled: running || busy } : null,
        { id: 'ai-resume-cancel', label: '취소', disabled: running },
      ],
      true
    );
  } else if (resumeApplied) {
    const added = Math.max(0, Number(resumeApplied.added) || 0);
    const conf = Math.max(0, Number(resumeApplied.conflicts) || 0);
    const failed = Math.max(0, Number(resumeApplied.failed) || 0);
    const man = Math.max(0, Number(resumeApplied.manual) || 0);
    const lead = failed > 0
      ? '일부 항목을 적용하지 못했습니다.'
      : added > 0
        ? '기존 파일을 덮지 않고 새 AI 작업 자료 반영을 마쳤습니다.'
        : '새로 추가된 파일 없이 확인을 마쳤습니다.';
    applyBlock = aiActBox(
      'AI 작업 자료 적용',
      `${lead} 추가 ${aiCountKo(added)}, 충돌 건너뜀 ${aiCountKo(conf)}, 실패 ${aiCountKo(failed)}, 수동 안내 ${aiCountKo(man)}입니다. 충돌하거나 실패한 항목과 AI 작업/업무 인계.txt는 되살린 새 폴더에서 확인하고 전역 지침이나 실행 설정은 직접 확인해 주세요. 원래 계정 자동 로그인, 실행 설정 이동, 앱 내 세션 재개는 지원하지 않으므로 각 도구에 다시 로그인해 주세요.${ready ? ' 결과 닫기를 누르면 다시 미리보기 할 수 있습니다.' : ''}`,
      [{ id: 'ai-resume-cancel', label: '결과 닫기', disabled: running }],
      failed > 0
    );
  } else if (ready) {
    const readyAtText = ready.at ? `${aiFullTimeKo(ready.at)} 기준 전체 복원 자료가 준비되었습니다. ` : '';
    applyBlock = aiActBox(
      'AI 작업 자료 적용',
      `${readyAtText}복구한 지원 대화, 기억, 메모, 계획 파일, 생성 이미지의 포함, 충돌, 제외 건수를 미리보기 후 기존 파일을 덮지 않고 현재 사용자 홈의 앱 원래 위치에 추가합니다. 스크립트, 데이터베이스, 로그인 제외 원칙에 따라 원래 계정 자동 로그인, 실행 설정 이동, 앱 내 세션 재개는 지원하지 않으며 전역 지침이나 실행 설정은 직접 확인하고 AI 작업/업무 인계.txt는 새 폴더에서 확인합니다. 이 준비 상태는 이번 실행에서만 유지됩니다.`,
      [{ id: 'ai-preview', label: runningId === 'ai-preview' ? '미리보는 중' : '미리보기 후 적용', kind: 'main', disabled: running || busy }],
      true
    );
  } else {
    applyBlock = aiActBox(
      'AI 작업 자료 적용',
      '전체 복원을 마친 직후 이번 실행 동안 복구한 대화, 기억, 메모, 계획 파일, 생성 이미지의 포함, 충돌, 제외 건수를 미리보기 후 기존 파일을 덮지 않고 적용합니다. 원래 계정 자동 로그인, 실행 설정 이동, 앱 내 세션 재개는 지원하지 않으며 전역 지침이나 실행 설정은 직접 확인하고 AI 작업/업무 인계.txt는 되살린 새 폴더에서 확인합니다.',
      hasRestore ? [{ id: 'restore', label: '파일 되살리기', kind: 'link', disabled: running }] : []
    );
  }

  let handoffCopy = '';
  if (disc) {
    const excerpts = Math.max(0, Number(disc.excerpts) || 0);
    handoffCopy = excerpts > 0
      ? `동의한 지원 형식 대화에서 최근 요청, 결정, 다음 할 일 ${aiCountKo(excerpts)}를 기기에서 발췌해 업무 인계.txt로 정리하고 선택한 백업 위치에 암호화해 담았습니다. 외부 AI 호출이나 명령 실행은 하지 않으며 민감한 내용을 모두 걸러내지 못할 수 있습니다. 전체 복원 뒤 새 폴더의 AI 작업/업무 인계.txt에서 확인합니다.`
      : '이번 백업의 인계서 발췌는 0개입니다. 지원 형식 대화가 없거나 업무 인계.txt가 생성되지 않은 경우입니다. 지원 대화가 있으면 기기에서 발췌해 선택한 백업 위치에 암호화해 담으며 외부 AI 호출이나 명령 실행은 하지 않고 민감한 내용을 모두 걸러내지 못할 수 있습니다. 새 폴더의 AI 작업/업무 인계.txt에서 확인합니다.';
  } else {
    handoffCopy = '동의한 지원 형식 대화에서 최근 요청, 결정, 다음 할 일을 기기에서 발췌해 업무 인계.txt로 정리하고 선택한 백업 위치에 암호화해 담습니다. 발췌가 0개이면 지원 대화가 없거나 인계 생성이 안 된 경우입니다. 외부 AI 호출이나 명령 실행은 하지 않으며 민감한 내용을 모두 걸러내지 못할 수 있습니다. 새 폴더의 AI 작업/업무 인계.txt에서 확인합니다.';
  }
  const handoffBlock = aiItemBox('업무 인계서 만들기', handoffCopy);

  let discBlock = '';
  if (disc) {
    const tools = Array.isArray(disc.tools) ? disc.tools.filter(Boolean).map(String) : [];
    const newTools = Array.isArray(disc.newTools) ? disc.newTools.filter(Boolean).map(String) : [];
    const outside = Math.max(0, Number(disc.outside) || 0);
    const folders = Array.isArray(disc.folders) ? disc.folders.filter(Boolean).map(String).slice(0, 3) : [];
    const firstTools = tools.length > 0 ? tools : newTools;
    const toolCopy = disc.first === true && firstTools.length > 0
      ? `최초 발견 도구는 ${firstTools.join(', ')}입니다.`
      : newTools.length > 0 && tools.length > 0
        ? `확인된 도구 ${tools.join(', ')} 중 새 도구는 ${newTools.join(', ')}입니다.`
        : newTools.length > 0
          ? `새 도구는 ${newTools.join(', ')}입니다.`
          : tools.length > 0
            ? `확인된 도구는 ${tools.join(', ')}입니다.`
            : '감지된 AI 도구가 없습니다.';
    const outsideCopy = outside > 0
      ? `백업 밖 후보 폴더 ${aiCountKo(outside)}를 찾았습니다.${folders.length ? ` 후보는 ${folders.join(', ')}입니다.` : ''}`
      : '백업 밖 후보 폴더는 없습니다.';
    discBlock = aiActBox(
      '백업 밖 폴더 알림',
      `${toolCopy} ${outsideCopy} 기기 전체나 다른 사용자 폴더는 찾지 않으며 직접 선택하기 전에는 백업에 자동 추가하지 않습니다.`,
      [],
      outside > 0 || newTools.length > 0
    );
  } else {
    discBlock = aiItemBox(
      '백업 밖 폴더 알림',
      'AI 백업 중 최초 발견, 새 도구 감지, 미선택 경고를 구별해 개수와 후보 폴더 이름 최대 3개만 로컬에 알립니다. 근거가 있는 작업 폴더 누락 후보만 찾고 기기 전체나 다른 사용자 폴더는 찾지 않으며 직접 선택하기 전에는 백업에 자동 추가하지 않습니다.'
    );
  }

  let drillBlock = '';
  if (showDrill) {
    if (drill) {
      const resKo = drill.result === 'passed' ? '성공' : drill.result === 'failed' ? '실패' : '검사 불가';
      const snapKo = drill.snapshotAt ? aiFullTimeKo(drill.snapshotAt) : '확인 전';
      const atKo = drill.at ? aiFullTimeKo(drill.at) : '확인 전';
      const filesKo = aiCountKo(drill.files);
      drillBlock = aiActBox(
        '주간 AI 파일 표본 확인',
        `검사 결과는 ${resKo}이며 대상 시점은 ${snapKo}, 검사 시각은 ${atKo}, 대조한 표본 파일은 ${filesKo}입니다. 일주일마다 백업할 때 백업 위치에서 AI 파일 최대 3개만 확인해 원본과 대조하며 전체 검사가 아닙니다. 검사에 실패해도 정상 백업은 유지됩니다.`,
        [{ id: 'ai-drill', label: runningId === 'ai-drill' ? '확인 시작 중' : '지금 다시 확인', disabled: running || busy }],
        drill.result === 'failed'
      );
    } else {
      drillBlock = aiActBox(
        '주간 AI 파일 표본 확인',
        '아직 표본 확인 기록이 없습니다. 일주일마다 백업할 때 백업 위치에서 AI 파일 최대 3개만 확인해 원본과 대조하며 전체 검사가 아닙니다. 대상 시점, 검사 시각과 성공, 실패, 검사 불가를 따로 표시하며 검사에 실패해도 정상 백업은 유지됩니다.',
        [{ id: 'ai-drill', label: runningId === 'ai-drill' ? '확인 시작 중' : '지금 다시 확인', disabled: running || busy }]
      );
    }
  }

  let historyExtra = '';
  let historyBtns = [];
  if (!hist) {
    historyBtns = [{ id: 'ai-history', label: runningId === 'ai-history' ? '불러오는 중' : '완료 시점 목록 열기', disabled: running || busy }];
  } else {
    const items = Array.isArray(hist.items) ? hist.items.slice(0, 5) : [];
    const itemHtml = items.length
      ? items.map((pt, idx) => {
        const isSel = Boolean(hist.selected && hist.selected.id === pt.id);
        const ptTime = pt.at ? aiFullTimeKo(pt.at) : '시각 정보 없음';
        const ptCopy = pt.ai
          ? 'AI 작업 사본이 포함된 검증 완료 시점입니다.'
          : 'AI 작업 사본이 없는 시점이며 AI 파일이 필요하면 그 전 완료판을 골라 쓸 수 있습니다.';
        return aiActBox(
          ptTime,
          ptCopy,
          [{ id: `ai-point-${idx}`, label: isSel ? '선택됨' : '이 시점 선택', kind: isSel ? 'main' : undefined, disabled: running || busy }],
          isSel
        );
      }).join('')
      : aiItemBox('완료 시점 없음', '보관 중인 검증된 완료 시점이 없습니다.');
    const sel = hist.selected;
    const selHtml = sel
      ? aiActBox(
        '선택한 완료 시점 확인',
        `${sel.at ? aiFullTimeKo(sel.at) : '선택한 시점'} 기준으로 새 폴더로 되살립니다. 선택한 시점에 없던 폴더는 그보다 앞선 완료본에서 함께 복구될 수 있으며 선택한 시점 이후 자료는 제외됩니다. ${sel.ai ? '이 시점에는 AI 작업 사본이 들어 있으며 다른 시점에 AI가 없으면 그 전 완료판을 쓸 수 있습니다.' : '이 시점에는 AI 작업 사본이 없으므로 AI 파일까지 되살리려면 AI가 포함된 그 전 완료판을 골라 쓸 수 있습니다.'} 확인 후 복구를 누르면 저장할 새 폴더를 고르며 기존 원본은 그대로 유지됩니다.`,
        [
          { id: 'ai-restore', label: runningId === 'ai-restore' ? '복구 시작 중' : '선택한 시점 복구', kind: 'main', disabled: running || busy },
          { id: 'ai-point-clear', label: '선택 취소', disabled: running },
        ],
        true
      )
      : '';
    historyExtra = `${itemHtml}${selHtml}`;
    historyBtns = [
      hist.offset > 0 ? { id: 'ai-history-prev', label: '이전 5개', disabled: running || busy } : null,
      hist.more ? { id: 'ai-history-next', label: '다음 5개', disabled: running || busy } : null,
      { id: 'ai-history', label: runningId === 'ai-history' ? '불러오는 중' : '목록 새로고침', disabled: running || busy },
    ];
  }
  const historyBlock = aiActBox(
    '과거 완료 시점 복구',
    '보관 중인 검증된 완료 시점을 골라 그 시점 기준으로 새 폴더로 되살립니다. 선택한 시점에 없던 폴더는 그보다 앞선 완료본에서 함께 복구될 수 있으며 선택한 시점 이후 자료는 제외됩니다. 기존 원본과 자동 백업 기준은 건드리지 않으며 삭제된 시점은 중단되고 복구 시점 사이의 미저장 변경은 포함되지 않습니다.',
    historyBtns,
    false,
    historyExtra
  );

  const commonBlock = aiItemBox(
    '공통 안내',
    '기기에서 발췌해 선택한 백업 위치에 암호화해 담으며 외부 AI는 호출하지 않습니다. 기존 동의 범위 안에서만 동작하고 복구 모드에서도 과거 시점 복구와 적용을 지원합니다. 업무 인계서 발췌는 최근 기록 일부를 살핀 과거 발언이므로 현재 상황과 다를 수 있습니다. 백업 밖 후보 폴더는 최근 대화에서 찾았고 실제 존재나 사용 여부는 확인하지 않았습니다.'
  );

  return panel(
    '작업 이어가기',
    h(isRestore ? '복구와 적용' : where),
    `${applyBlock}${handoffBlock}${discBlock}${drillBlock}${historyBlock}${commonBlock}`
  );
}

export function aiWorkScreen(s, vt = {}, now = Date.now()) {
  const ai = s?.aiWork || { scope: null, enabled: false, last: null, issue: null };
  const isRestore = s?.mode === 'restore';
  const isBackup = s?.mode === 'backup';
  const enabled = Boolean(ai.enabled);
  const last = ai.last && typeof ai.last === 'object' ? ai.last : null;
  const issue = isRestore ? null : (ai.issue || null);
  const where = s?.profile === 'local' ? '연결 드라이브' : s?.profile === 'b2' ? '클라우드' : '백업 공간';
  const automatic = Boolean(s?.automatic ?? s?.schedule?.automatic);
  const mins = Number(s?.intervalMinutes) || 0;
  const hasRestore = Boolean(s?.lastBackup);
  const hasContext = Boolean(typeof ai.context === 'string' && ai.context);
  const ready = hasContext && ai.ready && typeof ai.ready === 'object' && typeof ai.ready.id === 'string' && ai.ready.id ? ai.ready : null;
  const resumeApplied = vt?.aiApplied && vt.aiApplied.context === ai.context && (!ready || vt.aiApplied.readyId === ready.id)
    ? vt.aiApplied
    : null;
  const runningId = vt?.running || null;
  const running = Boolean(runningId && AI_RUN_IDS.includes(runningId));
  const busy = Boolean(s?.job);
  const asking = Boolean(!isRestore && isBackup && !enabled && ai.scope && vt?.aiConsent && vt.aiConsent === ai.scope);
  const errText = vt?.aiErr ? String(vt.aiErr).replace(/[:;·#—–―]/g, ' ') : '';

  const kickText = isRestore
    ? (ready ? 'AI 작업 자료 적용 준비됨' : '새 PC 복구 전용 안내')
    : asking
      ? 'AI 작업 백업 동의 확인'
      : running
        ? 'AI 작업 백업 처리 중'
        : issue === 'failed'
          ? 'AI 작업 백업 점검 필요'
          : issue === 'cleanup'
            ? 'AI 작업 임시 파일 정리 재시도'
            : ready
              ? 'AI 작업 자료 적용 준비됨'
              : enabled
                ? `${where}에 AI 작업 백업 켜짐`
                : `${where} AI 작업 백업`;

  let head = '';
  let sub = '';
  let desc = '';

  if (isRestore) {
    if (ready) {
      head = '복원된 AI 작업 자료 적용이 준비되었습니다';
      sub = resumeApplied ? '작업 이어가기에서 결과 닫기를 누르면 다시 미리보기 할 수 있습니다' : '작업 이어가기에서 미리보기 후 적용할 수 있습니다';
      desc = '전체 복원 자료가 준비되어 기존 파일을 덮지 않고 지원 대화, 기억, 메모, 계획 파일, 생성 이미지를 추가할 수 있습니다.';
    } else {
      head = hasContext ? '완료 시점 목록에서 해당 판의 AI 사본 유무를 확인할 수 있습니다' : '이전 PC의 AI 사본 유무는 전체 복구 뒤 확인합니다';
      sub = hasContext
        ? (s?.readOnly ? '읽기 전용인 새 PC에서도 과거 시점 복구와 자료 적용을 지원합니다' : '작업 이어가기에서 과거 시점 복구와 AI 작업 자료 적용을 지원합니다')
        : (s?.readOnly ? '읽기 전용인 새 PC에서는 복구만 할 수 있습니다' : '현재 이 화면에서는 복구 안내만 보여 줍니다');
      desc = hasContext
        ? (hasRestore
          ? `완료 시점 목록에서 해당 판에 AI 사본이 있는지 확인하고 ${where}의 전체 사본을 새 폴더로 되살린 뒤 AI 작업 폴더가 있다면 그 안의 먼저 읽기.txt에서 실제로 받은 파일과 시각을 확인해 주세요.`
          : '완료 시점 목록에서 해당 판에 AI 사본이 있는지 확인할 수 있으며 실제로 받은 파일과 시각은 전체 복구 후 AI 작업 폴더가 있다면 그 안의 먼저 읽기.txt에서 확인해 주세요.')
        : (hasRestore
          ? `${where}의 전체 사본을 새 폴더로 되살린 뒤 AI 작업 폴더가 있다면 그 안의 먼저 읽기.txt에서 AI 사본 유무와 시각을 판단해 주세요.`
          : '되살릴 전체 사본이 준비되면 새 폴더로 되살린 뒤 AI 작업 폴더 유무와 그 안의 먼저 읽기.txt를 확인해 주세요.');
    }
  } else if (asking) {
    head = '대화에 적은 내용도 함께 담길 수 있습니다';
    sub = '범위와 주의 사항을 확인한 뒤 동의해 주세요';
    desc = `동의하면 선택한 작업 폴더에 기본 위치의 AI 자료를 추가해 ${where}에 백업합니다. 사용 중 끄면 새 수집은 멈추고 기존 백업은 보관 기간까지 남습니다.`;
  } else if (enabled) {
    if (issue === 'failed') {
      head = '최근 AI 작업 백업을 마치지 못했습니다';
      sub = last ? '이전에 성공한 사본은 남아 있지만 최신 변경은 담기지 않았습니다' : '아직 보관된 AI 작업 사본이 없습니다';
    } else if (issue === 'empty') {
      head = 'AI 작업 백업이 켜져 있습니다';
      sub = '기본 위치에서 아직 담을 AI 작업 파일을 찾지 못했습니다';
    } else if (issue === 'partial') {
      head = '일반 작업 폴더를 포함한 백업이 일부만 저장되었습니다';
      sub = '이번 AI 사본은 확인되지 않았습니다';
    } else if (issue === 'pending') {
      head = 'AI 작업 백업이 켜져 있습니다';
      sub = '다음 백업 차례를 기다리고 있습니다';
    } else if (issue === 'cleanup') {
      head = '이 PC의 임시 파일 정리가 남았습니다';
      sub = '임시 파일 정리에 실패해 다음 백업 때 다시 시도합니다';
    } else {
      head = 'AI 작업 파일을 함께 백업하고 있습니다';
      sub = last ? `최신 사본은 ${aiWhenKo(last.at, now)}에 담았습니다` : `${where}에 첫 사본을 담을 준비가 되었습니다`;
    }
    desc = '사용 중 백업을 끄면 새 수집은 멈추고 기존 백업은 보관 기간까지 남습니다.';
  } else if (issue === 'cleanup') {
    head = 'AI 작업 백업을 껐지만 임시 파일 정리가 남았습니다';
    sub = '이 PC의 임시 파일 정리에 실패해 다음 백업 때 다시 시도합니다';
    desc = '이미 백업한 사본을 삭제하는 것이 아니며 새 수집은 멈추고 기존 백업은 보관 기간까지 남습니다.';
  } else {
    head = '쓰던 AI 대화와 지침을 함께 챙겨 둡니다';
    sub = '선택한 작업 폴더에 기본 위치의 AI 자료를 추가합니다';
    desc = last
      ? `새 수집은 멈췄으며 이미 ${where}에 백업한 사본은 보관 기간까지 남습니다.`
      : `켜 두면 ${where} 백업에 AI 자료를 추가하며 사용 중 끄면 새 수집은 멈추고 기존 백업은 보관 기간까지 남습니다.`;
  }

  const notices = [];
  if (errText) notices.push(warnBox('처리를 완료하지 못했습니다', errText));
  if (ready) {
    notices.push(warnBox(
      '전체 복원 직후 AI 작업 자료 적용 안내',
      resumeApplied
        ? `${ready.at ? `${aiFullTimeKo(ready.at)} 완료 시점의 ` : ''}전체 복원 자료가 준비되었습니다. 작업 이어가기 패널에서 결과 닫기를 누르면 기존 파일을 덮지 않고 지원 대화, 기억, 메모, 계획 파일, 생성 이미지를 다시 미리보기 할 수 있으며 이번 실행에서만 유지됩니다.`
        : `${ready.at ? `${aiFullTimeKo(ready.at)} 완료 시점의 ` : ''}전체 복원 자료가 준비되었습니다. 작업 이어가기 패널에서 미리보기 후 적용을 누르면 기존 파일을 덮지 않고 지원 대화, 기억, 메모, 계획 파일, 생성 이미지를 추가할 수 있으며 이번 실행에서만 유지됩니다.`
    ));
  }
  if (hasContext && !isRestore && isBackup && !enabled) {
    notices.push(box(
      '업무 인계서와 작업 폴더 누락 후보 고지',
      '백업 동의 뒤 실행하면 기기에서 최근 지원 형식 대화 일부를 발췌해 업무 인계.txt를 정리하고 근거가 있는 작업 폴더 누락 후보를 찾습니다. 외부 AI 호출이나 명령 실행 없이 선택한 백업 위치에 암호화해 담으며 민감한 내용을 모두 걸러내지 못할 수 있습니다.'
    ));
  }
  if (asking) {
    notices.push(warnBox(
      '동의 전 꼭 확인해 주세요',
      '로그인 파일은 자동 수집에서 제외되므로 새 PC에서는 각 도구에 다시 로그인해야 하며 웹이나 브라우저 로그인 상태는 복제되지 않습니다. 외부 AI를 호출하지 않고 기기에서 발췌해 선택한 백업 위치에 암호화해 담지만 Codex, Claude Code, Gemini CLI, Antigravity 대화의 민감한 내용을 모두 걸러내지 못해 함께 백업될 수 있습니다. 일반 작업 폴더에는 영향이 없습니다.'
    ));
  }
  if (!isRestore && s?.profile === 'local') {
    notices.push(warnBox(
      '연결 드라이브 분실 주의',
      '연결 드라이브만 쓰는 경우 장치를 분실하거나 고장 나면 백업 사본까지 함께 잃을 수 있습니다.'
    ));
  }
  if (issue === 'failed') {
    notices.push(warnBox(
      '최신 백업 실패와 이전 사본 안내',
      last
        ? `가장 최근 AI 작업 백업은 실패하여 최신 변경 사항이 반영되지 않았습니다. 현재 보관된 사본은 최신 사본이 아니라 이전에 성공한 ${aiWhenKo(last.at, now)} 기준 사본이며 담긴 AI 파일은 ${aiCountKo(last.count)}, 제외된 항목은 ${aiCountKo(last.excluded)}입니다.`
        : '가장 최근 AI 작업 백업이 실패했고 이전에 성공해 둔 사본도 아직 없습니다. 연결 상태와 남은 공간을 확인한 뒤 지금 백업으로 다시 시도해 주세요.'
    ));
  } else if (issue === 'partial') {
    notices.push(warnBox(
      '이번 AI 사본 확인 필요',
      last
        ? `일반 작업 폴더를 포함한 이번 전체 백업이 일부만 저장되어 이번 AI 사본은 확인되지 않았습니다. 마지막으로 완료한 AI 사본은 ${aiWhenKo(last.at, now)} 기준 AI 파일 ${aiCountKo(last.count)}이며 정책상 제외 항목은 ${aiCountKo(last.excluded)}입니다.`
        : '일반 작업 폴더를 포함한 이번 전체 백업이 일부만 저장되어 이번 AI 사본은 확인되지 않았으며 마지막으로 완료한 AI 사본도 아직 없습니다.'
    ));
  } else if (issue === 'empty') {
    notices.push(box(
      '담을 AI 작업 파일이 아직 없습니다',
      'Codex, Claude Code, Gemini CLI, Antigravity의 기본 위치에 저장된 파일이 생기면 다음 백업 때 함께 담깁니다. 직접 선택한 일반 폴더 백업에는 영향이 없습니다.'
    ));
  } else if (issue === 'pending') {
    notices.push(box(
      '백업 차례를 기다리고 있습니다',
      last
        ? `새 변경 사항이 아직 반영되기 전이며 보관 중인 이전 사본은 ${aiWhenKo(last.at, now)} 기준 AI 파일 ${aiCountKo(last.count)}, 제외된 항목 ${aiCountKo(last.excluded)}입니다.`
        : '아직 첫 사본을 만들기 전입니다. 지금 백업을 누르면 바로 담아 둡니다.'
    ));
  } else if (issue === 'cleanup') {
    notices.push(box(
      '이 PC 임시 파일 정리 재시도 안내',
      '이미 백업한 사본은 삭제되지 않습니다. 이 PC에 남은 임시 파일만 다음 백업 때 다시 정리합니다.'
    ));
  }

  if (!isRestore && isBackup && busy) {
    notices.push(box(
      '백업이 진행 중입니다',
      enabled
        ? '진행 중인 백업이 끝난 뒤 지금 백업을 실행하거나 AI 작업 백업을 끌 수 있습니다.'
        : '진행 중인 백업이 끝난 뒤 AI 작업 백업을 켤 수 있습니다.'
    ));
  }
  if (!isRestore && isBackup && !enabled && !asking && !ai.scope) {
    notices.push(box('동의 대상을 확인하고 있습니다', '기본 위치의 AI 작업 구성을 확인한 뒤 백업을 켤 수 있습니다.'));
  }

  let btnList = [];
  if (isRestore) {
    btnList = hasRestore
      ? [{ id: 'restore', label: '파일 되살리기', kind: 'main' }, { id: 'home', label: '홈으로' }]
      : [{ id: 'home', label: '홈으로', kind: 'main' }];
  } else if (asking) {
    btnList = [
      { id: 'ai-accept', label: runningId === 'ai-accept' ? '켜는 중' : '동의하고 켜기', kind: 'main', disabled: running || busy },
      { id: 'ai-cancel', label: '취소', disabled: running },
      hasRestore ? { id: 'restore', label: '파일 되살리기', kind: 'link', disabled: running } : null,
    ];
  } else if (isBackup && enabled) {
    btnList = [
      { id: 'ai-now', label: runningId === 'ai-now' ? '백업하는 중' : '지금 백업', kind: 'main', disabled: running || busy },
      { id: 'ai-off', label: runningId === 'ai-off' ? '끄는 중' : 'AI 작업 백업 끄기', disabled: running || busy },
      hasRestore ? { id: 'restore', label: '파일 되살리기', kind: 'link', disabled: running } : null,
    ];
  } else if (isBackup) {
    btnList = [
      { id: 'ai-ask', label: 'AI 작업 백업 켜기', kind: 'main', disabled: running || busy || !ai.scope },
      hasRestore ? { id: 'restore', label: '파일 되살리기', kind: 'link', disabled: running } : null,
    ];
  } else {
    btnList = [
      hasRestore ? { id: 'restore', label: '파일 되살리기', kind: 'main' } : null,
      { id: 'home', label: '홈으로', kind: hasRestore ? undefined : 'main' },
    ];
  }

  const l = `${kick(h(kickText))}${say(h(head), h(sub))}${then(h(desc))}${notices.join('')}${acts(btnList)}`;

  const statusCopy = issue === 'failed'
    ? (last
      ? `최신 백업 시도는 실패하여 반영되지 않았고 이전에 성공한 사본은 ${aiWhenKo(last.at, now)} 기준 AI 파일 ${aiCountKo(last.count)}, 제외 ${aiCountKo(last.excluded)}입니다.`
      : '최신 백업 시도가 실패했고 아직 보관된 이전 사본이 없습니다.')
    : issue === 'partial'
      ? (last
        ? `이번 전체 백업이 일부만 저장되어 이번 AI 사본은 확인되지 않았습니다. 마지막으로 완료한 AI 사본은 ${aiWhenKo(last.at, now)} 기준 AI 파일 ${aiCountKo(last.count)}이며 정책상 제외 항목은 ${aiCountKo(last.excluded)}입니다.`
        : '이번 전체 백업이 일부만 저장되어 이번 AI 사본은 확인되지 않았으며 마지막으로 완료한 AI 사본도 아직 없습니다.')
    : last
      ? (enabled
        ? `최신 사본은 ${aiWhenKo(last.at, now)} 기준이며 담긴 AI 파일은 ${aiCountKo(last.count)}, 제외된 항목은 ${aiCountKo(last.excluded)}입니다.`
        : `백업이 꺼져 새 수집은 멈췄고 기존 사본은 보관 기간까지 남습니다. 마지막 사본은 ${aiWhenKo(last.at, now)} 기준 AI 파일 ${aiCountKo(last.count)}, 제외 ${aiCountKo(last.excluded)}입니다.`)
      : issue === 'cleanup'
        ? `${enabled ? '아직 첫 사본을 만들기 전이며' : '현재 AI 작업 백업이 꺼져 있으며'} 이 PC의 임시 파일 정리를 다음 백업 때 다시 시도합니다.`
        : enabled
          ? '켜져 있으며 아직 첫 사본을 만들기 전입니다.'
          : '현재 AI 작업 백업이 꺼져 있습니다.';

  const autoCopy = `${automatic ? (mins > 0 ? `자동 백업이 켜져 있어 ${mins}분마다 실행되며 주기는 이 화면에서 바뀌지 않습니다.` : '자동 백업이 켜져 있으며 주기는 이 화면에서 바뀌지 않습니다.') : '자동 백업이 꺼져 있어 직접 백업할 때 실행됩니다.'} 선택한 작업 폴더에 AI 자료를 추가하며 실제 프로젝트 원본 폴더는 따로 선택해야 합니다.`;

  const statusPanelBody = isRestore
    ? `${ready ? '' : aiItemBox('사본 확인 방법', hasContext ? '완료 시점 목록에서 해당 판에 AI 사본이 있는지 복구 전에 확인할 수 있으며 실제로 받은 파일과 시각은 전체 복구 후 AI 작업 폴더가 있다면 그 안의 먼저 읽기.txt에서 확인합니다.' : '이 화면에서는 복구 전에 이전 PC의 AI 사본 유무를 알 수 없으며 전체를 새 폴더로 되살린 뒤 AI 작업 폴더가 있다면 그 안의 먼저 읽기.txt에서 판단합니다.')}${aiItemBox('시점 차이 참고', 'AI 사본은 일반 작업 폴더보다 오래되었을 수 있습니다.')}`
    : `${aiItemBox('사본과 파일 수', statusCopy)}${aiItemBox('자동 주기와 작업 폴더', autoCopy)}`;

  const resumePanel = hasContext
    ? buildAiResumePanel({ ai, isRestore, isBackup, enabled, last, where, hasRestore, runningId, running, busy, vt, ready })
    : '';

  const r = [
    resumePanel,
    panel(
      'AI 작업 사본 현황',
      h(where),
      statusPanelBody
    ),
    panel(
      'AI 작업 폴더에 담기는 범위',
      h('기본 위치 기준'),
      `${aiItemBox('포함되는 항목', 'Codex, Claude Code, Gemini CLI, Antigravity의 기본 위치에 저장한 대화 파일, 지침, 기억, 스킬, Codex 생성 그림을 담습니다.')}${aiItemBox('민감한 내용과 로그인 제외', '로그인 파일은 자동 수집에서 제외되어 담기지 않으며 웹 로그인 상태도 복제되지 않습니다. 다만 직접 입력한 대화 자체에는 민감한 정보가 포함될 수 있어 함께 백업될 수 있습니다.')}`
    ),
    panel(
      '새 PC에서 복구하는 순서',
      h('새 폴더와 먼저 읽기'),
      `${aiItemBox('자동 복구 범위와 한계', '지원 대화, 기억, 메모, 계획 파일, 생성 이미지는 작업 이어가기에서 미리보기 후 기존 파일을 덮지 않고 원래 앱 위치에 자동 적용할 수 있습니다. 지침과 스킬 등 수동 자료는 자동 적용되지 않으며 각 도구에는 계정 재로그인이 필요합니다.')}${aiItemBox('새 폴더에서 먼저 읽기 안내', '파일 되살리기에서 전체를 새 폴더에 되살린 뒤 지원 자료는 작업 이어가기에서 미리보기 후 적용하고, 자동 적용에서 제외된 수동 자료는 되살린 AI 작업 폴더 안의 먼저 읽기 안내를 따라 필요한 파일을 확인하고 옮겨 주세요.')}`
    ),
  ].join('');

  const tone = running ? 'run' : (asking || errText || issue === 'failed' || issue === 'partial') ? 'warn' : 'ok';
  return {
    kind: 'flow',
    tone,
    here: 'AI 작업 백업',
    top: TOP,
    back: 'home',
    html: flow(l, r),
    acts: { home: { id: 'home', to: 'home' }, restore: { id: 'restore', to: 'restore' } },
  };
}

export function continuityScreen(s, vt = {}, now = Date.now()) {
  const sum = s?.continuity || {}, full = vt?.cont || null, status = sum.status || full?.status || 'idle', running = status === 'running';
  const stage = sum.stage || full?.stage || null, idx = STAGES.indexOf(stage);
  const prog = running ? `<div class="steps rise i3">${STAGES.map((k, i) => `<div class="step ${i < idx ? 'done' : i === idx ? 'now' : 'wait'}"><span class="n">${i + 1}</span><div><h4>${h(CONTINUITY_STAGE_KO[k])}</h4></div></div>`).join('')}</div>` : '';
  const said = status === 'canceled' ? '훑기를 그만두었습니다. 「다시 훑기」로 처음부터 다시 훑습니다.' : status === 'failed' ? failureText(sum.error || full?.error || 'CONTINUITY_FAILED')
    : status === 'done' && (sum.at || full?.at) ? `${whenKo(sum.at || full.at, now)}에 훑은 목록입니다.` : '';
  const l = `${kick('토큰 제외 이어 하기')}${say('새 PC로 옮길 때', '다시 채울 목록을 훑습니다.')}
    ${then('비밀번호와 로그인 토큰은 담지 않고, .env 이름, AI 기억과 스킬, 최근 대화, Git 작업 폴더 상태만 점검표로 정리합니다.')}
    ${prog}${said ? notes([h(said)]) : ''}
    ${running ? acts([{ id: 'cont-cancel', label: '그만두기', kind: 'line' }, { id: 'home', label: '돌아가기', kind: 'link' }], '<span class="hint">훑는 동안에도 다른 화면으로 옮기거나 설정을 열 수 있습니다.</span>')
      : acts([{ id: 'cont-rescan', label: status === 'idle' ? '훑기' : '다시 훑기', kind: 'main', disabled: busy(vt, 'cont-rescan') }, { id: 'vault', label: '비밀 열쇠 금고 열기', kind: 'link' }])}`;
  const r = full?.result ? contPanels(full.result, sum.counts) : panel('이어 할 목록', '', `<p class="empty">${running ? '훑는 중입니다. 끝나면 여기에 목록이 보입니다.' : status === 'done' ? '목록을 읽는 중입니다.'
    : status === 'canceled' ? '훑기를 그만두어 목록을 만들지 않았습니다.' : status === 'failed' ? '목록을 훑지 못했습니다. 「다시 훑기」로 다시 시도해 주세요.' : '아직 훑지 않았습니다.'}</p>`);
  return { kind: 'flow', tone: running ? 'run' : status === 'failed' ? 'warn' : 'ok', here: '토큰 제외 이어 하기', top: TOP, back: 'home', html: flow(l, r),
    acts: { home: { id: 'home', to: 'home' }, vault: { id: 'vault', to: 'vault' } } };
}
