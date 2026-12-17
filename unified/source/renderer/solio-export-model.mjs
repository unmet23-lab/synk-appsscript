/* 「솔리오 없이 이어 하기」의 화면 자료(본체는 src/solio-export-desktop.cjs). DOM을 모른다.
   본체는 한 폴더에 한 꼴만 쓴다. Claude Code는 CLAUDE.md, 나머지 셋은 AGENTS.md 하나를 함께 읽는다 */
export const TOOLS = Object.freeze([['claude', 'Claude Code', 'CLAUDE.md'], ['codex', 'Codex', 'AGENTS.md'], ['cursor', 'Cursor', 'AGENTS.md'], ['windsurf', 'Windsurf', 'AGENTS.md']]);
export const SECTIONS = Object.freeze([['businessPlan', '사업계획서 요약'], ['departments', '부서별 역할과 일하는 방식'], ['prohibitions', '금지 사항'],
  ['activeTasks', '진행 중인 일감'], ['recentDecisions', '최근 결정'], ['folders', '자주 쓰는 폴더 구조']]);
const CODE = { SIGN_IN_REQUIRED: '로그인한 뒤 다시 시도하세요.', AUTH_CHANGED: '계정이 바뀌어 멈췄습니다.', BUSY: '이미 내보내는 중입니다.', CANCELLED: '폴더를 고르지 않아 내보내지 않았습니다.',
  ONE_LAYOUT: '한 폴더에는 한 종류만 담습니다. Claude Code와 나머지 도구는 폴더를 나눠 내보내세요.',
  EXPORT_FAILED: '이 폴더에 파일을 쓰지 못했습니다. 다른 폴더를 골라 주세요.', NOT_FOUND: '내보낸 폴더를 찾지 못했습니다.', OPEN_FAILED: '폴더를 열지 못했습니다.' };
export function codeSay(r) {
  if (r?.code === 'MARKER_CONFLICT') return '이 폴더의 기존 지침 파일과 합치지 못했습니다.' + (r.backups?.length ? ` 원본은 ${r.backups.join(', ')} 파일에 남아 있습니다.` : '');
  return CODE[r?.code] || '처리하지 못했습니다. 잠시 후 다시 시도하세요.';
}
const fileOf = id => TOOLS.find(t => t[0] === id)?.[2];
/* 도구를 누르면 켜고 끈다. 다른 꼴의 도구를 고르면 그 꼴로 옮겨 간다. 하나는 늘 남긴다 */
export function toggleTool(picked, id) {
  if (!fileOf(id)) return picked;
  const same = picked.filter(t => fileOf(t) === fileOf(id));
  if (!same.includes(id)) return [...same, id];
  return same.length > 1 ? same.filter(t => t !== id) : same;
}
/* 제목은 지금 할 일을, 보조 문장은 얻는 이득을 말한다 */
export const EXPORT_SAY = Object.freeze(['지금 AI 설정을 다른 도구용 파일로 내보냅니다.', '솔리오를 지워도 Claude Code나 Codex에서 지금 규칙 그대로 이어서 일할 수 있습니다.']);
export const EXPORT_PRIVACY = 'API 키와 로그인 정보는 자동으로 가려서 저장합니다.';
/* 도구 이름이 주인공이다. 만들 파일 이름은 고른 도구 아래 한 줄 안내로만 말한다 */
export function fileHint(picked = []) {
  const claude = picked.includes('claude');
  return claude ? 'Claude Code용으로 CLAUDE.md 파일을 만듭니다. Codex, Cursor, Windsurf는 폴더를 따로 골라 내보내세요.'
    : 'Codex, Cursor, Windsurf가 함께 읽는 AGENTS.md 파일 하나를 만듭니다. Claude Code는 폴더를 따로 골라 내보내세요.';
}
export function exportScene({ preview = null, tools = ['claude'], sections = SECTIONS.map(s => s[0]), peek = null, busy = false, result = null, fail = '', live = '' } = {}) {
  if (result) {
    const names = TOOLS.filter(t => tools.includes(t[0])).map(t => t[1]).join(', ');
    return { phase: 'done', say: result.verified ? '내보냈습니다.' : '파일은 썼지만 검증을 통과하지 못했습니다.', folder: result.folderName, verified: !!result.verified, masked: result.maskedCount || 0, live,
      files: result.files.map(name => ({ name, tools: name === 'export-manifest.json' ? '파일 검증용 목록' : names })) };
  }
  return { phase: 'pick', say: EXPORT_SAY[0], then: EXPORT_SAY[1], privacy: EXPORT_PRIVACY, busy, fail, loading: !preview && !fail, live, picked: tools,
    tools: TOOLS.map(([id, name]) => ({ id, label: name })), fileHint: fileHint(tools), can: !!preview && !busy && sections.length > 0,
    sections: SECTIONS.map(([key, title]) => {
      const s = preview?.sections?.find(x => x.key === key);
      return { key, title, on: sections.includes(key), count: s?.count ?? null, text: peek === key ? s?.text || '담을 내용이 없습니다.' : null };
    }) };
}
/* 설정 방의 줄 하나. 줄 짜임은 처음 안내 줄(solio-firstrun.mjs)과 같다 */
export function exportSettingsRow() {
  const nm = '솔리오 없이 이어 하기', mid = '지금 세팅을 다른 도구로 내보냅니다';
  return { key: 'export', nm, mid, val: '', when: '', label: `${nm}, ${mid}. 자세한 내용은 이 줄 아래에 펼쳐집니다.`, more: [
    ['note', '사업계획서 요약과 부서 역할, 진행 중인 일감을 Claude Code, Codex, Cursor, Windsurf가 읽는 파일로 만듭니다.'],
    ['acts', [['내보내기 창 열기', 'export-open', '', '']]],
    ['live', ''],
  ] };
}
