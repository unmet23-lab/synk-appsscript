/* 솔리오 유료 3(12-04) 「직원 특징과 규칙」 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-employee-rules.cjs snapshot)의 판을 적용 순서 01 · 02 · 03으로 옮기고, 역할 · 금지 사항 편집의 바뀜 여부와 오류 문구를 정한다.
   화면에는 절대 경로를 쓰지 않는다(본체도 폴더 이름만 준다). 시험: desktop/tests/office-employee-rules-room.test.mjs */
import { josa } from './solio-today.mjs';

export const RULES_KIND = 'employee-rules';
export const RULES_NAME = '직원 특징과 규칙';
export const RULES_MD_FILES = Object.freeze(['CLAUDE.md', 'AGENTS.md']);
export const RULES_ROLE_MAX = 1000;
export const RULES_BAN_MAX = 20;
export const RULES_BAN_LEN = 200;
export const RULES_MD_MAX = 64 * 1024;

export const REPORT_WORDS = Object.freeze({ detailed: '상세하게', brief: '간략하게', ultrabrief: '더 간략하게' });
export const PERMISSION_WORDS = Object.freeze({ readonly: '보고만 받기', confirm: '실행 전 확인', auto_scoped: '정한 범위 자동 실행' });

const CODE_SAY = Object.freeze({
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 글이 있어 저장하지 않았습니다. 그 부분을 지운 뒤 다시 저장해 주세요.',
  CONFLICT: '그사이 다른 곳에서 이 파일을 고쳤습니다. 최신 내용을 다시 불러온 뒤 고쳐 주세요.',
  SYMLINK: '이 파일은 다른 곳을 가리키는 바로가기라 고치지 않습니다.',
  FOLDER: '부서 폴더를 찾지 못했습니다. AI 직원의 부서 설정에서 폴더를 확인해 주세요.',
  TOO_LARGE: '파일 크기가 64KB를 넘었습니다. 조금 줄인 뒤 저장해 주세요.',
  ENCODING_UNSUPPORTED: 'UTF-8 형식이 아닌 파일이라 글자가 깨질 수 있어 여기서는 수정하지 않습니다.',
  FOLDER_MISSING: '부서 폴더를 찾을 수 없어 지침 파일을 만들 수 없습니다. 부서 설정에서 폴더를 먼저 확인해 주세요.',
  ROLE_TOO_LONG: '부서 역할은 1000자까지입니다. 조금 줄인 뒤 저장해 주세요.',
  BAN_TOO_LONG: '금지 사항은 한 줄에 200자까지입니다. 조금 줄인 뒤 저장해 주세요.',
  RELOAD: '최신 내용을 불러오지 못했습니다. 쓰던 글은 그대로 두었습니다. 잠시 뒤 다시 눌러 주세요.',
  NOT_FOUND: '그 부서를 찾지 못했습니다. AI 직원으로 돌아가 다시 열어 주세요.',
  NOT_ALLOWED: '이 계정에서는 부서 규칙을 고칠 수 없습니다.',
  SIGN_IN_REQUIRED: '로그인을 확인하는 중입니다. 잠시 뒤 다시 해 주세요.',
  AUTH_CHANGED: '로그인이 바뀌어 저장하지 않았습니다.',
  VALUE: '적은 글을 확인해 주세요. 역할은 1000자, 금지 사항은 20개까지입니다.',
  WRITE: '파일을 저장하지 못했습니다. 잠시 뒤 다시 해 주세요.',
  STORAGE: '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.',
  LIMIT: '금지 사항은 20개까지 넣을 수 있습니다.',
});
export const rulesCodeSay = code => (code && Object.hasOwn(CODE_SAY, code) ? CODE_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');

/* 저장 전에 화면이 먼저 알리는 비밀값 모양(본체 solio-member-file.cjs SECRET과 같은 모양). 본체가 다시 막는다 */
const SECRET = /(?:^|[^A-Za-z0-9])(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
export const looksSecret = text => typeof text === 'string' && SECRET.test(text);

/* 크기 글: 1.4KB, 820B */
export function sizeWord(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${Math.round(n)}B`;
  return `${(Math.round(n / 102.4) / 10).toFixed(1).replace(/\.0$/, '')}KB`;
}
/* 글자 수는 본체와 같이 유니코드 글자로 센다(이모지 하나는 한 글자, 풀어 쓴 한글도 모아서 한 글자) */
export const charCount = text => [...String(text ?? '').normalize('NFC')].length;
export const roleOver = text => charCount(text) > RULES_ROLE_MAX;
export const banOver = text => charCount(String(text ?? '').trim()) > RULES_BAN_LEN;
/* 파일에 실제로 쓰일 UTF-8 바이트. eol이 CRLF인 파일은 줄바꿈이 두 바이트다 */
export const normText = raw => String(raw ?? '').replace(/\r\n?/g, '\n');
export const eolOf = raw => (/\r\n/.test(String(raw ?? '')) ? '\r\n' : /\r/.test(String(raw ?? '')) ? '\r' : '\n');
export const withEol = (text, eol) => (eol === '\r\n' || eol === '\r' ? normText(text).replace(/\n/g, eol) : String(text ?? ''));
export const mdBytes = (text, eol = '\n') => new TextEncoder().encode(withEol(text, eol)).length;
export const mdOver = (text, eol = '\n') => mdBytes(text, eol) > RULES_MD_MAX;

/* MD 파일을 이 화면에서 고치지 못하는 까닭 코드. 고칠 수 있으면 null */
export function mdBlock(snap, f) {
  if (snap?.folderState !== 'ok') return 'FOLDER_MISSING';
  if (f?.encodingBlocked) return 'ENCODING_UNSUPPORTED';
  if (f?.symlinkBlocked) return 'SYMLINK';
  if (f?.tooLarge) return 'TOO_LARGE';
  return f?.exists && !f.readable ? 'WRITE' : null;
}
/* 편집기 위 한마디: 수정됨 · 저장된 내용 · 새 파일. 아직 없는 파일에 「저장된 내용」이라고 하지 않는다 */
export const mdWord = (md, dirty = md.dirty) => (dirty ? '수정됨' : md.exists ? '저장된 내용' : md.blocked ? '파일 없음' : '새 파일');
/* MD 파일 하나의 상태 글 */
export function mdState(f) {
  if (!f || !f.exists) return { word: '파일 없음', tone: '' };
  if (f.symlinkBlocked) return { word: '링크라 읽지 않음', tone: 'block' };
  if (f.encodingBlocked) return { word: 'UTF-8 형식이 아니라 읽지 않음', tone: 'block' };
  if (f.tooLarge) return { word: '64KB가 넘어 읽지 않음', tone: 'block' };
  if (!f.readable) return { word: '읽지 못함', tone: 'block' };
  return { word: `적용 중, ${sizeWord(f.bytes)}`, tone: 'gold' };
}
export const mdFileOf = (snap, name) => (Array.isArray(snap?.markdownFiles) ? snap.markdownFiles.find(f => f && f.fileName === name) : null) || { fileName: name, exists: false, readable: false, content: null, sha256: null, bytes: 0 };

/* 부서 규칙 건수: 역할 한 줄 + 금지 사항 */
export const ruleCount = (role, bans) => (String(role || '').trim() ? 1 : 0) + (Array.isArray(bans) ? bans.length : 0);

/* 적용 순서 01 공통 기준 → 02 이 부서 규칙 → 03 폴더 지침 파일 */
export function rulesLayers(snap) {
  const g = snap?.globalRules || {}, d = snap?.department || {};
  const bans = Array.isArray(d.prohibitions) ? d.prohibitions : [];
  const role = String(d.role || '').trim();
  return [
    { no: '01', key: 'global', title: '공통 기준', lines: [`보고 스타일 ${REPORT_WORDS[g.reportStyle] || '간략하게'}`, `실행 권한 ${PERMISSION_WORDS[g.permissionMode] || '실행 전 확인'}`],
      note: g.chosen ? '모든 부서 직원이 먼저 따르는 기준입니다.' : '아직 고르지 않아 기본값을 따릅니다.', link: '앱 설정에서 바꾸기' },
    { no: '02', key: 'department', title: '이 부서 규칙', lines: [role ? role.slice(0, 120) + (role.length > 120 ? '…' : '') : '부서 역할을 아직 적지 않았습니다.', `금지 사항 ${bans.length}건`],
      note: '', applied: !!role || bans.length > 0 },
    { no: '03', key: 'markdown', title: '폴더 지침 파일', files: RULES_MD_FILES.map(name => ({ name, ...mdState(mdFileOf(snap, name)) })),
      note: snap?.folderState === 'symlink' ? '부서 폴더가 바로가기라 지침 파일을 읽지 않습니다.' : snap?.folderState === 'missing' ? '부서 폴더를 찾지 못했습니다.' : '' },
  ];
}

/* 큰 결론 문장 */
export function rulesHeadline(snap) {
  if (!snap) return ['직원 규칙을 읽는 중입니다.', ''];
  if (snap.ok === false) return ['직원 규칙을 읽지 못했습니다.', rulesCodeSay(snap.code)];
  const d = snap.department || {}, name = d.name || '이 부서';
  const n = ruleCount(d.role, d.prohibitions);
  const md = RULES_MD_FILES.filter(f => mdFileOf(snap, f).readable);
  const parts = ['공통 기준', ...(n ? [`부서 규칙 ${n}건`] : []), ...md];
  const list = josa(parts.join(', '), ['을', '를']);
  return [`${name} 직원이 따르는 규칙입니다.`, parts.length > 1 ? `${list} 위에서 아래 순서로 적용합니다.` : `지금은 ${list} 적용합니다.`];
}

export const roleDirty = (base, role) => normText(role) !== normText(base);
export function bansDirty(base, bans) {
  const mine = (bans || []).map(s => String(s).trim()).filter(Boolean);
  return mine.length !== base.length || mine.some((b, i) => b !== base[i]);
}
/* 금지 사항 세 갈래 합치기. rows: 쓰던 줄 [{ text, src }] (src: 그 줄이 출발한 글, 새 줄이면 null). base: 출발한 목록, next: 밖에서 바뀐 최신 목록.
   손대지 않은 줄은 최신을 따르고, 손댄 줄 · 새 줄 · 뺀 줄은 손님의 뜻을 지키며, 밖에서 더한 줄은 잃지 않는다 */
export function mergeBans(rows, base, next) {
  const used = new Set(), fresh = next.filter(t => !base.includes(t)), out = [];
  const touched = r => r.src == null || String(r.text).trim() !== r.src;
  for (const r of rows) {
    if (r.src == null || next.includes(r.src)) { out.push({ ...r }); continue; }
    if (touched(r)) { out.push({ text: r.text, src: null }); continue; }
    // 밖에서 같은 자리의 글을 고쳤으면 그 자리에 새 글을 넣고, 지웠으면 뺀다
    const t = next.length === base.length ? next[base.indexOf(r.src)] : undefined;
    if (t !== undefined && fresh.includes(t) && !used.has(t)) { used.add(t); out.push({ text: t, src: t }); }
  }
  for (const t of fresh) if (!used.has(t) && !out.some(r => String(r.text).trim() === t)) out.push({ text: t, src: t });
  return out;
}
/* 역할 · 금지 사항의 바뀜 여부 */
export function rulesDirty(snap, draft) {
  if (!snap?.department || !draft) return false;
  return roleDirty(normText(snap.department.role || ''), draft.role) || bansDirty(Array.isArray(snap.department.prohibitions) ? snap.department.prohibitions : [], draft.bans);
}
/* 금지 사항 하나 더하기. 빈 글 · 겹침 · 한도는 까닭 코드로 답한다 */
export function addBan(list, text) {
  const t = String(text || '').trim();
  if (!t) return { ok: false, code: 'VALUE' };
  if (banOver(t)) return { ok: false, code: 'BAN_TOO_LONG' };
  if (list.length >= RULES_BAN_MAX) return { ok: false, code: 'LIMIT' };
  if (list.some(b => b.trim() === t)) return { ok: true, list: [...list], same: true };
  return { ok: true, list: [...list, t] };
}

/* 사무실 「이 부서」 칸의 줄 글 */
export function rulesLine(dept) {
  const n = ruleCount(dept?.role, dept?.prohibitions);
  return n ? `역할과 금지 사항 ${n}건, 지침 파일을 봅니다` : '직원이 따르는 규칙과 지침 파일을 보고 고칩니다';
}
