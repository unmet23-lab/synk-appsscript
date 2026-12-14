/* 솔리오 「내 PC 보안 · 시작 앱 진단」의 화면 자료(본체는 src/pc-audit-desktop.cjs). DOM을 모른다.
   확인하지 못한 것을 양호로 세지 않는다. 시작 프로그램의 설명은 본체의 판정 값으로 여기서 쓴다 */
const SETTING = { firewall: ['firewall', 'Windows 보안 열기'], ports: ['windowsdefender', 'Windows 보안 열기'], encryption: ['deviceencryption', '디스크 보호 설정 열기'],
  updates: ['windowsupdate', '업데이트 열기'], screenLock: ['lockscreen', '잠금 설정 열기'], sleep: ['powersleep', '절전 설정 열기'] };
const RANK = { risk: 0, warn: 1, unknown: 2, ok: 3 };
const SCRIPT = /^(?:indirect-target|script-)/;
const GROUPS = [['caution', '주의 필요'], ['heavy', '무거운 앱'], ['normal', '일반 앱'], ['system', '시스템 보호']];
const CODE = { SIGN_IN_REQUIRED: '로그인한 뒤 다시 시도하세요.', AUTH_CHANGED: '계정이 바뀌어 진단을 멈췄습니다.', AUDIT_FAILED: '일부 항목을 진단하지 못했습니다. 다시 진단하세요.',
  UNSUPPORTED: '이 운영체제에서는 설정 화면을 바로 열 수 없습니다.', OPEN_FAILED: '설정 화면을 열지 못했습니다.' };
export const codeSay = code => CODE[code] || '처리하지 못했습니다. 잠시 후 다시 시도하세요.';

export function startupGroup(i) {
  if (i.status === 'risk' || i.status === 'warn' || i.signature === 'unsigned' || i.signature === 'invalid' || SCRIPT.test(i.reason || '')) return 'caution';
  if (i.protected || i.impact === 'protected') return 'system';
  return i.impact === 'high' && i.enabled !== false ? 'heavy' : 'normal';
}
export function startupSay(i) {
  const guard = i.protected || i.impact === 'protected';
  if (guard && i.enabled === false) return '꺼져 있는 보호 프로그램입니다. 그 프로그램에서 현재 설정을 확인하세요.';
  if (i.pathState === 'missing' || i.scriptExecutable === 'missing') return '실행할 파일을 찾지 못했습니다. 지운 앱이 남긴 항목인지 확인하세요.';
  if (i.signature === 'invalid' || i.scriptExecutable === 'invalid-signature') return '파일 서명이 맞지 않습니다. 앱을 열기 전에 만든 곳에 확인하세요.';
  if (i.signature === 'unsigned') return '서명이 없어 만든 곳을 확인할 수 없습니다.';
  if (SCRIPT.test(i.reason || '')) return '다른 파일이나 명령을 함께 실행할 수 있습니다. 아는 프로그램인지 확인하세요.';
  if (guard) return '운영체제나 장치를 보호합니다. 켜 둔 채로 쓰세요.';
  if (i.enabled === false) return '로그인할 때 시작하지 않습니다.';
  if (i.impact === 'high') return '로그인할 때 시간이 더 걸릴 수 있습니다. 매번 필요한 앱인지 살펴보세요.';
  return i.status === 'ok' ? '서명이 확인된 앱입니다.' : '일부 정보를 확인하지 못했습니다.';
}

/* 무거운 앱의 설명은 그룹 머리말 아래 한 번만 쓴다. 행에는 만든 곳과 위치만 둔다 */
export const HEAVY_NOTE = '로그인할 때 시간이 더 걸릴 수 있습니다. 매번 필요한 앱인지 살펴보세요.';
/* 받침이 있으면 「을」, 없으면 「를」 */
const objectJosa = word => { const c = String(word || '').trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를'; };

export function auditScene(snap, ui = {}) {
  const win = snap?.platform === 'win32', sec = snap?.security, st = snap?.startup, busy = !!ui.busy || !!snap?.running?.length;
  const checks = (sec?.checks || []).map(c => ({ id: c.id, title: c.title, say: c.message, rank: RANK[c.status] ?? 2,
    word: c.status === 'ok' ? '양호' : c.status === 'risk' || c.status === 'warn' ? '확인 필요' : c.reason === 'permission' ? '권한 필요' : '확인 못 함',
    tone: c.status === 'ok' ? 'paper' : c.status === 'risk' || c.status === 'warn' ? 'block' : 'dim', open: (win && SETTING[c.id]) || null })).sort((a, b) => a.rank - b.rank);
  const items = (st?.items || []).map(i => {
    const group = startupGroup(i);
    return { name: i.name, say: group === 'heavy' ? '' : startupSay(i), where: [i.publisher, i.location].filter(Boolean).join(', '), group, unknown: i.status === 'unknown' };
  });
  const n = k => items.filter(i => i.group === k).length;
  const groups = GROUPS.map(([id, label]) => ({ id, label, count: n(id), open: ui.groups?.[id] ?? (id === 'caution' || id === 'heavy'),
    note: id === 'heavy' ? HEAVY_NOTE : '', items: items.filter(i => i.group === id) })).filter(g => g.count);
  const bad = checks.filter(c => c.tone === 'block'), heavy = n('heavy'), caution = n('caution');
  // 확인하지 못한 것: 보안 점검의 미확인, 읽지 못한 시작 프로그램 출처, 상태가 unknown인 시작 프로그램(B1-P1)
  const secBlind = checks.filter(c => c.tone === 'dim').length;
  const stBlind = (st?.sources || []).filter(s => s.status !== 'ok').length + items.filter(i => i.unknown).length;
  const tab = ui.tab === 'startup' ? 'startup' : 'security';
  let say = '보안 설정과 시작 프로그램을 한 번에 확인합니다.', then = '설정은 바꾸지 않고 읽기만 합니다.';
  if (busy) { say = '보안 설정과 시작 프로그램을 확인하고 있습니다.'; then = '잠시 걸립니다. 다른 일을 해도 됩니다.'; }
  else if (tab === 'security' && (sec || st)) {
    const blindLine = secBlind ? `${secBlind}건은 권한이나 응답 문제로 확인하지 못했습니다.` : '';
    if (!sec) { say = '보안 점검을 마치지 못했습니다.'; then = '다시 진단해 주세요.'; }
    else if (bad.length) {
      const names = bad.slice(0, 3).map(c => c.title).join(', ');
      say = `확인할 보안 항목 ${bad.length}건이 있습니다.`;
      then = [`${names}${objectJosa(names)} 먼저 확인해 보세요.`, blindLine].filter(Boolean).join(' ');
    } else if (secBlind) { say = `확인하지 못한 보안 항목이 ${secBlind}건 있습니다.`; then = '권한이나 응답 문제로 읽지 못했습니다. 다시 진단해 보세요.'; }
    else { say = '확인한 보안 항목이 모두 양호합니다.'; then = '설정은 바꾸지 않고 읽기만 했습니다.'; }
  } else if (tab === 'startup' && (sec || st)) {
    const blindLine = stBlind ? `${stBlind}건은 확인하지 못했습니다.` : '';
    if (!st) { say = '시작 프로그램을 확인하지 못했습니다.'; then = '다시 진단해 주세요.'; }
    else if (caution || heavy) {
      // 주의가 필요한 항목을 먼저 말한다
      const parts = [caution ? `주의해서 볼 시작 프로그램 ${caution}건` : '', heavy ? `무거운 앱 ${heavy}건` : ''].filter(Boolean);
      say = parts.join(', ') + '입니다.';
      then = [caution ? '주의 필요 항목부터 아는 프로그램인지 확인해 보세요.' : '매번 필요한 앱인지 살펴보세요.', blindLine].filter(Boolean).join(' ');
    } else if (stBlind) { say = `확인하지 못한 시작 프로그램이 ${stBlind}건 있습니다.`; then = '다시 진단하면 더 읽을 수 있습니다.'; }
    else { say = '확인한 시작 프로그램이 모두 양호합니다.'; then = '설정은 바꾸지 않고 읽기만 했습니다.'; }
  }
  return { say, then, busy, done: !!(sec || st), tab, checks, groups, total: items.length, hasSecurity: !!sec, hasStartup: !!st, win, live: ui.live || '',
    // 시작 프로그램 탭에서 살펴볼 항목이 있으면 「Windows 시작 앱 열기」가 주 행동이다
    startupPrimary: tab === 'startup' && !!st && (caution + heavy) > 0 };
}

/* ── 비밀키 유출 위생과 AI 캐시(2026-12-07 설계 0절 P1-6 · P1-7 · P1-12, P2-3) ──
   본체 점검(oneclickInspect.snapshot의 pcHygiene)을 내 PC 진단 곁방에 한 구역으로 보인다. 파일 내용은 읽지 않고 이름과 크기만 다룬다.
   사무실에 연결한 작업 폴더가 없으면 양호라 하지 않고 그대로 말한다. 캐시 실측이 상한에 닿았으면 「이상」을 붙인다 */
export const HYGIENE_KIND = Object.freeze({ tracked: '추적됨', staged: '스테이징됨', untracked: '추적 안 됨' });
export const HYGIENE_TYPE = Object.freeze({ env: '환경 변수 파일', 'ssh-key': 'SSH 키', 'key-file': '인증서 키 파일', credentials: '자격 증명 파일', 'secret-json': '비밀값 JSON 파일' });
/* 크기 글: 1GB 아래는 MB, 위는 GB(소수 한 자리) */
/* floor가 참이면(상한에 닿은 하한 값) 반올림하지 않고 내려서, 실제로 읽은 크기보다 크게 적지 않는다(GPT 검수 GA12) */
export function sizeWords(bytes, floor = false) {
  const b = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (b >= 1024 ** 3) {
    const g = b / 1024 ** 3;
    // 1e-9는 부동소수 나눗셈이 2.9를 2.8999…로 만드는 것만 막는다
    if (floor) return g >= 100 ? `${Math.floor(g + 1e-9)}GB` : `${(Math.floor(g * 10 + 1e-9) / 10).toFixed(1)}GB`;
    return g >= 100 ? `${Math.round(g)}GB` : `${g.toFixed(1)}GB`;
  }
  const mb = b / 1024 ** 2;
  return `${(floor ? Math.floor(mb + 1e-9) : Math.round(mb)).toLocaleString('ko-KR')}MB`;
}
export function hygieneScene(insp, ui = {}) {
  const h = insp && typeof insp === 'object' && insp.pcHygiene && typeof insp.pcHygiene === 'object' ? insp.pcHygiene : null;
  const checked = Number.isFinite(insp?.checkedAt?.pcHygiene);
  const running = !!ui.busy || (Array.isArray(insp?.running) && insp.running.includes('pcHygiene'));
  const s = h?.secrets && typeof h.secrets === 'object' ? h.secrets : null;
  const c = h?.aiCaches && typeof h.aiCaches === 'object' ? h.aiCaches : null;
  const n = v => (Number.isSafeInteger(v) && v > 0 ? v : 0);
  const risk = n(s?.riskCount), repos = n(s?.reposChecked), failedRepos = n(s?.failedRepos);
  let say, then, tone;
  if (running) { say = '작업 폴더와 캐시를 살피고 있습니다.'; then = '파일 내용은 읽지 않고 이름과 크기만 봅니다.'; tone = 'dim'; }
  else if (!checked || !s) { say = '비밀키 파일과 AI 캐시를 아직 살피지 않았습니다.'; then = 'AI 직원에 연결한 작업 폴더에서 비밀키처럼 보이는 파일 이름과 AI 캐시 크기를 확인합니다. 파일 내용은 읽지 않습니다.'; tone = 'dim'; }
  else if (risk) {
    // 이미 추적 중이거나 커밋을 기다리는 파일은 제외 목록만으로 다음 커밋에서 빠지지 않는다(GPT 검수 GA1)
    const hotKinds = (Array.isArray(s?.items) ? s.items : []).some(i => i && (i.kind === 'staged' || i.kind === 'tracked'));
    say = `비밀키처럼 보이는 파일 ${risk}건이 저장소에 있습니다.`;
    then = hotKinds ? '이미 저장소에 추적 중이거나 커밋을 기다리는 파일은 제외 목록(.gitignore) 추가만으로 빠지지 않습니다. 추적에서 먼저 뺀 뒤 제외 목록에 넣고, 이미 올렸다면 그 키를 새로 바꾸세요.'
      : '저장소에 올라가지 않게 제외 목록(.gitignore)에 넣으세요.';
    tone = 'block';
  }
  else if (s.status === 'idle') { say = 'AI 직원에 연결된 작업 폴더가 없습니다.'; then = 'AI 직원에서 부서 폴더를 연결하면 그 저장소를 살핍니다.'; tone = 'dim'; }
  else if (s.status === 'unknown') { say = '일부 저장소를 확인하지 못했습니다.'; then = s.reason === 'GIT_MISSING' ? '이 PC에서 Git을 찾지 못했습니다. Git을 깔면 다시 살필 수 있습니다.' : `저장소 ${failedRepos}곳을 확인하지 못했습니다. 다시 점검해 주세요.`; tone = 'dim'; }
  else { say = `저장소 ${repos}곳에서 비밀키 파일을 찾지 못했습니다.`; then = '새 키 파일이 생기면 다음 점검 때 여기에 보입니다.'; tone = 'paper'; }
  const items = (Array.isArray(s?.items) ? s.items : []).filter(i => i && typeof i.file === 'string').map(i => ({
    file: i.file, repo: typeof i.repoName === 'string' ? i.repoName : '', kind: HYGIENE_KIND[i.kind] || '확인 필요', type: HYGIENE_TYPE[i.type] || '비밀값 파일', hot: i.kind === 'staged' || i.kind === 'tracked',
  }));
  const more = risk > items.length ? `그 밖에 ${risk - items.length}건이 더 있습니다.` : '';
  const caches = c && Array.isArray(c.items) ? c.items.filter(i => i && typeof i.label === 'string').map(i => ({ id: String(i.id || i.label), label: i.label, size: i.capped ? `${sizeWords(i.bytes, true)} 이상` : sizeWords(i.bytes) })) : [];
  const cacheTotal = c && Number.isFinite(c.totalBytes) ? `AI 캐시 합계 ${c.capped ? `${sizeWords(c.totalBytes, true)} 이상` : sizeWords(c.totalBytes)}` : '';
  const cacheSay = !checked || !c ? '' : caches.length ? cacheTotal : '이 PC에 알려진 AI 캐시 폴더가 없습니다.';
  return { checked, running, say, then, tone, items, more, caches, cacheSay, live: String(ui.live || ''), run: running ? '살피는 중' : checked ? '다시 점검' : '지금 점검' };
}
