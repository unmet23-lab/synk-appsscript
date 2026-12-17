/* 개발부 「안 쓰는 코드 정리」 화면의 줄 자료(하네스_비우기_설계.md, 화면 연결 12-03). DOM이 없다.
   본체 판(office-feature-harness-clean-host.cjs snapshot): { folderName, rootId, source, checks, busy, scan:{counts, orphans, uncertainties, issues}|null,
   verified:{passed, files, paths, at}|null, canChoose, canSave }.
   검증 명령은 본체가 정한 이름(preload OFFICE_CLEAN_CHECKS)에서만 고른다. 화면은 명령을 적지 않는다.
   화면 글에는 가운뎃점과 줄표, 개발자 은어(고아, 지문 이름 같은)를 쓰지 않는다(미학 맹검 12-04) */

export const CLEAN_FEATURE = 'harness-clean';
export const attachesHarnessClean = dept => String(dept?.name || '') === '개발부';
/* 고정 허용 목록. preload의 OFFICE_CLEAN_CHECKS와 같은 차례다 */
export const CLEAN_CHECKS = Object.freeze([['npm-test', 'npm test'], ['npm-build', 'npm run build'], ['npm-lint', 'npm run lint'], ['node-test', 'node --test']]);
export const checkWord = id => (CLEAN_CHECKS.find(([k]) => k === id) || [id, id])[1];
/* 분류 탭. 본체 분류(harness-clean-scan.cjs grade)를 손님 말로 */
export const CLEAN_TABS = Object.freeze([
  ['orphan', '어디서도 안 씀', '어디서도 불러오지 않는 파일입니다. 복사본에서 지워 보고 검증이 모두 통과해야 정리 파일로 저장합니다.'],
  ['test-only', '시험에서만 씀', '시험 파일에서만 불러옵니다. 시험을 지키려고 이번 정리에서는 그대로 둡니다.'],
  ['dynamic', '확실하지 않아 보호', '글자로 이름을 만들어 불러오는 코드가 있어 확실하지 않습니다. 지우지 않고 보호합니다.'],
  ['reachable', '사용 중', '앱이 시작하는 곳에서 이어지는 파일입니다. 지우지 않습니다.'],
  ['config', '설정이라 보호', '설정 파일이나 설정에서 가리키는 파일입니다. 지우지 않습니다.'],
]);
export const CLEAN_CODE_SAY = Object.freeze({
  SCAN_FIRST: '먼저 검사해 주세요.', VERIFY_FIRST: '먼저 복사본에서 검증해 주세요.', NOT_ORPHAN: '고른 파일 가운데 지금은 쓰이는 파일이 있습니다. 다시 검사해 주세요.',
  SCAN_FAILED: '이 폴더를 검사하지 못했습니다.', FOLDER: '부서 폴더를 찾지 못했습니다. 폴더를 골라 주세요.', BUSY: '이미 검사나 검증을 하고 있습니다.',
  ROLLBACK_EXISTS: '같은 이름의 다른 백업 파일이 있어 저장하지 않았습니다. 다른 이름으로 저장해 주세요.', AUTH_CHANGED: '계정이 바뀌어 멈췄습니다.',
  VERIFY_STALE: '검증한 뒤 고른 파일이 바뀌었습니다. 다시 검증한 다음 저장해 주세요.',
  UNSAFE_PATH: '그 자리에는 저장할 수 없습니다. 바로가기가 아닌 보통 폴더를 골라 주세요.',
  NOT_AVAILABLE: '이 판에서는 쓸 수 없습니다.', NOT_ALLOWED: '이 계정에서는 쓸 수 없습니다.', VALUE: '고른 값을 확인해 주세요.',
});
export const cleanCodeSay = code => (code && Object.hasOwn(CLEAN_CODE_SAY, code) ? CLEAN_CODE_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');
export const shortSha = v => (typeof v === 'string' && /^[0-9a-f]{8,}$/i.test(v) ? v.slice(0, 8) : '');
/* 긴 경로가 파일 이름을 가리지 않게 이름과 상위 폴더를 나눈다 */
export function splitPath(p) {
  const text = String(p || ''), i = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'));
  return i < 0 ? { name: text, dir: '' } : { name: text.slice(i + 1), dir: text.slice(0, i) };
}
/* 검증한 파일 목록과 지금 고른 파일 목록이 같은가(차례는 보지 않는다) */
export function samePaths(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const x = [...a].sort(), y = [...b].sort();
  return x.every((v, i) => v === y[i]);
}

/* 세 단계: 1 검사, 2 복사본 검증, 3 정리 파일 저장 */
export function cleanSteps({ scanned = false, verified = false, saved = false, failed = false } = {}) {
  const at = !scanned ? 0 : !verified ? 1 : !saved ? 2 : 3;
  return [['1. 검사', 0], ['2. 복사본 검증', 1], ['3. 정리 파일 저장', 2]].map(([text, i]) => ({ text, state: i < at ? 'done' : i === at ? (failed && i === 1 ? 'fail' : 'now') : 'next' }));
}
/* 검증 결과 표: 명령마다 기준 사본(baseline)과 정리 사본(cleaned)의 통과 */
export function cleanVerifyRows(result, checks) {
  const rows = Array.isArray(result?.checks) ? result.checks : [];
  return (Array.isArray(checks) ? checks : []).map((id, index) => {
    const of = phase => { const r = rows.find(c => c.phase === phase && c.index === index); return r ? (r.passed ? 'pass' : 'fail') : 'skip'; };
    return { id, label: checkWord(id), baseline: of('baseline'), cleaned: of('cleaned') };
  });
}
export const CLEAN_RESULT_WORD = Object.freeze({ pass: '통과', fail: '실패', skip: '돌리지 않음' });
/* 부서 줄의 기능 줄 */
export function cleanTaskLine() { return { line: '어디서도 쓰지 않는 파일을 찾아 복사본에서 검증한 뒤 정리 파일로 드립니다', when: '열어 보기' }; }
