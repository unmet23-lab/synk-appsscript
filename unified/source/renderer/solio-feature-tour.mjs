/* 솔리오 기본 6(12-04): 보고 스타일 · 실행 권한의 말과 예시, 기능별 첫 진입 안내 한 장.
   - 위쪽 절반은 DOM이 없다: 기능 열하나의 안내 글, 보고 스타일 예시, 실행 권한 설명, 안내 장면(featureTourScene)과 회원 설정을 들고 있는 문지기(createFeatureTourGate).
   - 문지기는 solioPrefs.snapshot()의 featureTutorialsSeen에 그 기능이 없으면 안내 장면을 준다. 「이해하고 시작하기」를 눌러 markFeatureSeen이 저장되면 바로 본 화면이 열리고,
     이미 본 기능은 다시 서지 않는다. 계정이 바뀌면 세대(gen)가 올라 앞 계정의 늦은 답을 버린다.
   - mountFeatureTour(host, { send })는 안내 한 장을 그린다(linear.app/method와 resend의 번호 목차 결, 솔리오 검정 방). 건너뛰기 단추는 없다.
   화면 글에는 가운뎃점과 줄표, 개발자 말을 쓰지 않는다. 시험: desktop/tests/solio-feature-tour.test.mjs */

export const REPORT_STYLES = Object.freeze([['detailed', '상세하게'], ['brief', '간략하게'], ['ultrabrief', '더 간략하게']]);
export const PERMISSION_MODES = Object.freeze([['readonly', '보고만 받기'], ['confirm', '실행 전 확인'], ['auto_scoped', '정한 범위 자동 실행']]);
export const PREFS_DEFAULT = Object.freeze({ reportStyle: 'brief', permissionMode: 'confirm' });
export const reportWord = id => (REPORT_STYLES.find(([k]) => k === id) || REPORT_STYLES[1])[1];
export const permissionWord = id => (PERMISSION_MODES.find(([k]) => k === id) || PERMISSION_MODES[1])[1];
export const isReportStyle = v => REPORT_STYLES.some(([k]) => k === v);
export const isPermissionMode = v => PERMISSION_MODES.some(([k]) => k === v);

/* 보고 스타일을 고를 때마다 바로 바뀌어 보이는 실제 보고 예시 한 줄 */
export const REPORT_EXAMPLES = Object.freeze({
  detailed: '공모전 3건을 찾았습니다. 가장 맞는 건은 적합 92점에 12월 18일 마감이고, 지원 자격 세 가지 가운데 두 가지를 이미 갖췄습니다. 남은 하나는 사업자 등록증 사본입니다.',
  brief: '공모전 3건을 찾았습니다. 가장 맞는 건은 92점이고 12월 18일에 마감합니다.',
  ultrabrief: '공모전 3건, 가장 맞는 건 92점.',
});
export const PERMISSION_NOTES = Object.freeze({
  readonly: '파일을 고치거나 밖으로 보내지 않고 제안과 보고만 드립니다.',
  confirm: '파일을 고치거나 밖으로 보내기 전에 무엇을 할지 먼저 묻습니다.',
  auto_scoped: '부서 폴더 안의 일은 묻지 않고 하고, 그 밖의 일은 먼저 묻습니다.',
});
export const PREFS_CHANGE_NOTE = '튜토리얼 이후에도 앱 설정에서 언제든 바꿀 수 있습니다.';

/* 기능 열하나의 첫 진입 안내 한 장 */
/* tags: 세 줄이 무엇에 관한 것인지 짧게 알리는 이름. 차례대로 하는 절차가 아니라 핵심 특징 셋으로 읽히게 한다 */
const tour = (title, does, tags, points) => Object.freeze({ title, does, tags: Object.freeze(tags), points: Object.freeze(points) });
export const FEATURE_TOURS = Object.freeze({
  contests: tour('공모전 조사관', '공개 공고를 읽고 우리 사업에 맞는 공모전과 지원사업을 마감일과 함께 골라 드립니다.', ['준비', '깊이', '연계'], [
    '공고 출처 주소와 우리 사업 요약을 먼저 넣습니다. 사업계획서가 있으면 요약은 저절로 채워집니다.',
    '1단계는 빠르게 훑고, 3단계는 심사 기준별 공략과 준비 일정까지 씁니다.',
    '마음에 드는 공모전은 AI 직원의 기획부에 지원 준비를 바로 맡길 수 있습니다.']),
  competitors: tour('경쟁사 조사관', '경쟁 가게의 값과 배송 조건, 새 글을 읽고 지난번과 달라진 것만 알려 드립니다.', ['준비', '비교', '연계'], [
    '경쟁 가게와 우리 가게의 페이지 주소를 넣습니다.',
    '지난 값과 지금 값을 나란히 놓고 우리 가게와 비교합니다.',
    '대응이 필요하면 마케팅부에 바로 맡깁니다.']),
  'market-demand': tour('시장 수요 조사관', '사업계획서의 상품을 나라별 수요에 대어 어디에서 잘 팔릴지 알려 드립니다.', ['준비', '비교', '연계'], [
    '사업계획서를 먼저 넣으면 상품을 저절로 읽습니다.',
    '나라를 고르면 그 나라의 관심과 판매 흐름을 비교합니다.',
    '결과는 기획부 일감으로 이어 쓸 수 있습니다.']),
  'harness-clean': tour('안 쓰는 코드 정리', '프로젝트 폴더에서 오래 쓰지 않은 것으로 보이는 파일을 찾아 정리를 돕습니다.', ['준비', '근거', '안전'], [
    '정리할 프로젝트 폴더를 고릅니다.',
    '지우기 전에 후보 목록과 그렇게 본 이유를 먼저 보여 드립니다.',
    '직접 확인하고 고른 것만 정리합니다.']),
  'auto-reply': tour('자동 답장 비서', '받은 메일과 SNS 댓글에 공손한 답장 초안을 써 드립니다.', ['준비', '확인', '안전'], [
    '말투와 서명, 하지 말아야 할 것을 한 번 정해 두면 다음 초안부터 그대로 따릅니다.',
    '받은 글을 붙여 넣으면 초안이 서고, 고친 뒤 복사하거나 메일 앱에서 엽니다.',
    '직접 보내기 전에는 아무것도 나가지 않고, 확인되지 않은 약속은 붉게 알려 드립니다.']),
  branding: tour('브랜딩 시안', '사업계획서를 바탕으로 결이 다른 브랜드 시안 세 개를 색과 글꼴, 말투까지 만들어 드립니다.', ['준비', '비교', '연계'], [
    '사업계획서가 있으면 하는 일과 고객이 저절로 채워집니다.',
    '세 시안을 홈페이지 첫 화면과 명함에 입혀 보고, 글이 잘 읽히는지 숫자로 확인합니다.',
    '하나를 확정해 다듬으면 홈페이지 제작에서 그 색을 바로 쓰고 다른 부서에도 넘길 수 있습니다.']),
  homepage: tour('홈페이지 제작', '마음에 드는 디자인 사이트를 읽고 홈페이지 초안 두 개를 만들어 함께 고쳐 갑니다.', ['준비', '비교', '완성'], [
    '참고할 사이트를 네 곳까지 고르면 구성과 색의 쓰임을 실제로 읽어 옵니다.',
    '초안 두 개를 나란히 보고 하나를 고릅니다. 사업계획서와 확정한 브랜드가 함께 들어갑니다.',
    '고칠 점을 말로 적으면 새 판이 서고, 언제든 앞 판으로 돌아갈 수 있습니다.']),
  workflows: tour('AI 협업 흐름', '작성, 검수, 수집을 어느 AI 모델이 맡는지 한 장의 지도로 보고 한 번에 바꿉니다.', ['원칙', '선택', '추천'], [
    '작성과 1차 검수는 서로 다른 회사 모델에 맡길수록 놓친 문제를 잘 찾습니다.',
    '지도에서 단계를 누르고 아래에서 모델을 한 번 누르면 바로 바뀝니다.',
    '추천 구성을 누르면 여섯 단계를 한 번에 바꿉니다.']),
  'employee-rules': tour('직원 특징과 규칙', '부서 직원이 일할 때 따르는 규칙을 적용 순서대로 보고 직접 고칩니다.', ['순서', '수정', '안전'], [
    '공통 기준이 먼저, 이 부서 규칙이 다음, 폴더 지침 파일이 마지막으로 적용됩니다.',
    '부서 역할과 금지 사항을 고쳐 저장하면 다음 일부터 따릅니다.',
    '비밀번호나 로그인 키로 보이는 글은 저장하지 않습니다.']),
  'pc-audit': tour('내 PC 진단', '이 PC의 프로세서와 메모리, 저장 공간을 읽고 솔리오를 이 PC에 맞춥니다.', ['안심', '해결', '반복'], [
    '읽은 값은 이 PC 밖으로 보내지 않습니다.',
    '빠듯한 곳이 있으면 고칠 방법을 함께 보여 드립니다.',
    '언제든 다시 잴 수 있습니다.']),
  export: tour('작업 지침 내보내기', '솔리오에 맞춰 둔 업무 방식을 다른 AI 도구도 읽는 지침 파일로 내보냅니다.', ['확인', '저장', '안전'], [
    '내보낼 내용을 먼저 미리 봅니다.',
    '저장할 폴더를 고르면 파일로 만듭니다.',
    '비밀번호나 로그인 키는 넣지 않습니다.']),
});
export const TOUR_FEATURES = Object.freeze(Object.keys(FEATURE_TOURS));

/* 안내 한 장의 장면. 모르는 기능이면 null */
export function featureTourScene(featureId, prefs = null, { busy = false, error = '' } = {}) {
  const t = Object.hasOwn(FEATURE_TOURS, featureId) ? FEATURE_TOURS[featureId] : null;
  if (!t) return null;
  const p = prefs && typeof prefs === 'object' ? prefs : PREFS_DEFAULT;
  return {
    featureId, meta: '처음 한 번만 보는 안내', title: t.title, does: t.does,
    points: t.points.map((text, i) => ({ no: String(i + 1).padStart(2, '0'), tag: t.tags[i] || '', text })),
    prefs: [{ name: '보고 스타일', value: reportWord(p.reportStyle) }, { name: '실행 권한', value: permissionWord(p.permissionMode) }],
    note: '설정에서 언제든 바꿀 수 있습니다.',
    main: { label: busy ? '저장하는 중' : '이해하고 시작하기', arg: featureId, off: !!busy },
    error: String(error || ''),
  };
}

/* 회원 설정을 들고 있는 문지기. api: window.synkDesktop.solioPrefs
   gen: 계정이 바뀔 때마다 오른다. opGen: 안내를 되돌릴 때마다 올라, 되돌리기 전에 보낸 「이해하고 시작하기」의 늦은 답이 안내를 다시 「봤음」으로 만들지 못한다 */
export function createFeatureTourGate({ api = null, changed = () => {} } = {}) {
  const has = name => !!api && typeof api[name] === 'function';
  let gen = 0, opGen = 0, seq = 0, account = null, prefs = null, loading = false, failed = false, busy = new Set(), errors = new Map(), off = null, pending = null, seenHere = new Set();
  const call = (name, ...a) => { try { return Promise.resolve(api[name](...a)).catch(() => null); } catch { return Promise.resolve(null); } };
  const take = res => { if (res && res.ok === true && res.preferences && typeof res.preferences === 'object') { prefs = { ...res.preferences, featureTutorialsSeen: Array.isArray(res.preferences.featureTutorialsSeen) ? [...res.preferences.featureTutorialsSeen] : [] }; return true; } return false; };
  function load() {
    if (!has('snapshot') || !account) return Promise.resolve(null);
    const my = gen, n = ++seq;
    loading = true; failed = false;
    pending = call('snapshot').then(res => {
      if (my !== gen || n !== seq) return null;
      loading = false;
      failed = !take(res);
      changed();
      return prefs;
    });
    return pending;
  }
  /* 안내를 본 기록은 합친다. 먼저 보낸 저장의 답이 늦게 와도, 그 뒤에 본 안내를 지우지 못한다 */
  const union = (...lists) => [...new Set(lists.flatMap(l => (Array.isArray(l) ? l : [])))];
  /* 저장 답을 받아들였다. 그보다 먼저 떠난 조회의 옛 답이 덮지 않게 다시 읽는다 */
  const fresher = () => { failed = false; if (loading) void load(); };
  const clearOps = () => { opGen += 1; seenHere = new Set(); busy = new Set(); errors = new Map(); };
  function listen() {
    if (off || !has('onChanged')) return;
    try { const o = api.onChanged(() => { if (account) void load(); }); off = typeof o === 'function' ? o : null; } catch { off = null; }
  }
  return {
    get available() { return has('snapshot'); },
    /* 계정이 바뀌면 앞 계정의 값을 버리고 새로 읽는다. 로그아웃이면 null */
    sync(accountKey) {
      const next = accountKey || null;
      if (next === account) return;
      gen += 1; account = next; prefs = null; loading = false; failed = false; clearOps();
      if (next) { listen(); void load(); }
    },
    reload: () => load(),
    prefs: () => prefs,
    loaded: () => !!prefs,
    loading: () => loading,
    /* 회원 설정을 읽지 못했다(다시 불러오기를 권한다) */
    failed: () => failed && !prefs,
    account: () => account,
    /* 회원 설정을 다 읽을 때까지 기다린다(읽지 못했으면 한 번 다시 읽는다). 계정이 바뀌면 거짓, 읽기를 마쳤으면(실패 포함) 참 */
    async ensureLoaded() {
      const my = gen;
      if (!account || !has('snapshot')) return false;
      if (!prefs && !loading) void load();
      // 기다리는 사이 다시 읽기가 떠났으면 그 답까지 기다린다
      while (my === gen && !prefs && loading) await pending;
      return my === gen;
    },
    /* 이 기능을 처음 여는가. 설정을 아직 모르면(읽는 중 · 실패) 막지 않는다 */
    needs(featureId) { return !!prefs && Object.hasOwn(FEATURE_TOURS, featureId) && !seenHere.has(featureId) && !prefs.featureTutorialsSeen.includes(featureId); },
    scene(featureId) { return this.needs(featureId) ? featureTourScene(featureId, prefs, { busy: busy.has(featureId), error: errors.get(featureId) || '' }) : null; },
    /* 「이해하고 시작하기」: 저장이 되면 본 기능으로 적고 참을 돌려준다 */
    async complete(featureId) {
      if (!this.needs(featureId) || busy.has(featureId) || !has('markFeatureSeen')) return false;
      const my = gen, op = opGen;
      busy.add(featureId); errors.delete(featureId); changed();
      const res = await call('markFeatureSeen', featureId);
      if (my !== gen || op !== opGen) return false;
      busy.delete(featureId);
      if (res && res.ok === true) {
        fresher();
        // 이 답에서 새로 아는 것은 「본 안내」뿐이다. 나머지 설정은 늦은 답으로 덮지 않는다
        if (prefs) prefs = { ...prefs, featureTutorialsSeen: union(prefs.featureTutorialsSeen, res.preferences?.featureTutorialsSeen, [featureId]) };
        changed();
        return true;
      }
      // 본체가 아직 모르는 기능(VALUE)이면 저장할 자리가 없다. 안내에 갇히지 않게 이번 로그인 동안만 본 것으로 친다
      if (res?.code === 'VALUE') { seenHere.add(featureId); changed(); return true; }
      errors.set(featureId, res?.code === 'AUTH_CHANGED' ? '로그인이 바뀌어 저장하지 않았습니다.' : '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
      changed();
      return false;
    },
    /* 다른 곳(설정 방, 처음 안내)에서 저장한 답을 받는다. 그 답을 부탁한 계정(expectedAccount)이 지금 계정이 아니면 버린다.
       reset: 안내를 모두 되돌린 답이다. 진행 중이던 「이해하고 시작하기」의 답을 모두 무효로 한다 */
    accept(res, expectedAccount, { reset = false } = {}) {
      if (!account || (expectedAccount !== undefined && expectedAccount !== account)) return false;
      if (!(res && res.ok === true)) return false;
      if (reset) clearOps();
      const seen = reset ? [] : prefs?.featureTutorialsSeen;
      if (!take(res)) { if (reset) void load(); return false; }
      prefs.featureTutorialsSeen = union(seen, prefs.featureTutorialsSeen);
      fresher();
      changed();
      return true;
    },
    /* 진행 중인 완료 답을 모두 버리고 다시 읽는다 */
    reset() { clearOps(); if (account) void load(); changed(); },
    dispose() { gen += 1; opGen += 1; try { off?.(); } catch { /* 무시 */ } off = null; account = null; prefs = null; },
  };
}

/* 안내 한 장 그리기. send({ act: 'tour-done', arg: 기능 }) */
let tourUid = 0;
export function mountFeatureTour(host, { doc = host.ownerDocument || globalThis.document, send = () => {} } = {}) {
  // 안내 자리가 여럿 함께 서도 제목의 id가 겹치지 않게 자리마다 새 번호를 쓴다
  const titleId = `ftour-title-${++tourUid}`;
  let key = '';
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = String(text); return n; };
  /* 초점을 쥔 안내가 사라졌으면 참. 부른 쪽이 초점을 새 화면의 제목으로 옮긴다 */
  function render(sc) {
    if (!sc) { const lost = !!key && !!doc.activeElement && host.contains(doc.activeElement); if (!host.hidden) host.hidden = true; if (key) { host.replaceChildren(); key = ''; } return lost; }
    host.hidden = false;
    const k = JSON.stringify(sc);
    if (k === key) return false;
    const wasIn = !!doc.activeElement && host.contains(doc.activeElement);
    key = k;
    const box = el('section', 'ftour'); box.setAttribute('aria-labelledby', titleId);
    box.append(el('p', 'ftour-meta', sc.meta));
    const h = el('h2', 'ftour-title', sc.title); h.id = titleId; h.tabIndex = -1; h.dataset.tourHead = '';
    box.append(h, el('p', 'ftour-does', sc.does));
    const ol = el('ol', 'ftour-points');
    for (const p of sc.points) { const li = el('li'); const text = el('span', 'ftour-text'); if (p.tag) text.append(el('b', 'ftour-tag', p.tag)); text.append(el('span', '', p.text)); li.append(el('span', 'ftour-no', p.no), text); ol.append(li); }
    box.append(ol);
    const dl = el('dl', 'ftour-prefs');
    for (const p of sc.prefs) dl.append(el('dt', '', p.name), el('dd', '', p.value));
    box.append(dl, el('p', 'ftour-note', sc.note));
    if (sc.error) { const e = el('p', 'ftour-err', sc.error); e.setAttribute('role', 'alert'); box.append(e); }
    const b = el('button', 'oss-pill ftour-main', sc.main.label); b.type = 'button'; b.dataset.tourAct = 'tour-done'; b.dataset.tourArg = sc.main.arg;
    if (sc.main.off) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    box.append(b);
    host.replaceChildren(box);
    if (wasIn) (host.querySelector('.ftour-main:not([disabled])') || h).focus?.();
    return false;
  }
  const onClick = e => {
    const b = e.target?.closest?.('[data-tour-act]');
    if (!b || !host.contains(b) || b.disabled) return;
    e.preventDefault();
    send({ act: b.dataset.tourAct, arg: b.dataset.tourArg || '' });
  };
  host.addEventListener('click', onClick);
  return {
    render,
    titleId,
    focusHead: () => host.querySelector('[data-tour-head]')?.focus?.(),
    dispose() { host.removeEventListener('click', onClick); host.replaceChildren(); key = ''; },
  };
}
