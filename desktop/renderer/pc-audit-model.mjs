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
