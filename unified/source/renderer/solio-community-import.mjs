/* 솔리오 커뮤니티 2단계(설계 커뮤니티_사람멘토_설계.md 1.2 · 1.5): 「규칙과 지시문 공유」 글의 원문을 내 부서에 넣는 계산. DOM이 없다.
   원문을 부서 역할 · 금지 사항으로 나누고, 넣을 부서와 자리를 먼저 골라 두며, 덧붙이기(기본)와 바꾸기의 결과를 저장 전에 본체(office-employee-rules.cjs)와 같은 한도로 본다.
   저장은 기존 officeRules 다리(saveDepartmentRules · saveMarkdown)가 하고, 이 모듈은 보낼 값과 거절 까닭만 정한다. 시험: desktop/tests/solio-community.test.mjs */
import { RULES_MD_FILES, RULES_ROLE_MAX, RULES_BAN_MAX, RULES_MD_MAX, looksSecret, charCount, roleOver, banOver, normText, eolOf, withEol, mdBytes, mdBlock, mdFileOf, rulesCodeSay, sizeWord } from './office-employee-rules-model.mjs';
import { scanWithLabels } from './solio-community-scanner.mjs';

/* 본체가 역할에서 VALUE로 거절하는 글자(탭 · 줄바꿈은 둔다). office-employee-rules.cjs ROLE_CONTROL · preload.cjs와 같은 범위 */
export const ROLE_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/* 본체가 금지 사항 한 줄에서 거절하는 글자(solio-member-file.cjs CONTROL · office-store.cjs HIDDEN과 같은 범위) */
export const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/* 남이 쓴 커뮤니티 글에서 눈에 보이지 않는 태그 · 변형 선택자 · 채움 · C1 제어 글자까지 추가로 거른다(CA3) */
export const IMPORT_HIDDEN = /[\u0080-\u009f\u00ad\u180e\u3164\ufe00-\ufe0f\u{e0000}-\u{e007f}]/gu;
export const MASK_MARK = '●●●';

export const cleanRoleText = text => normText(String(text ?? '')).replace(ROLE_CONTROL, '').replace(IMPORT_HIDDEN, '').normalize('NFC').trim();
/* 금지 사항 한 줄: 탭은 띄어쓰기로, 나머지 숨은 글자는 지운다 */
export const cleanBanText = text => String(text ?? '').replace(/\t/g, ' ').replace(CONTROL, '').replace(IMPORT_HIDDEN, '').normalize('NFC').replace(/ {2,}/g, ' ').trim();

export const hasMaskedPlaceholder = text => typeof text === 'string' && text.includes(MASK_MARK);

/* 비밀값 모양: 규칙 화면의 모양(looksSecret)과 커뮤니티 공용 검사기(JWT 따위)를 함께 본다 */
export function detectImportSecrets(text) {
  const t = String(text ?? '');
  const scan = scanWithLabels(t), mine = looksSecret(t);
  const blocked = mine || scan.blocked === true;
  const labels = [...new Set([...(scan.secretLabels || []), ...(mine && !(scan.secretLabels || []).length ? ['로그인 키'] : [])])];
  return { blocked, labels: blocked ? labels : [] };
}

const ROLE_HEAD = /^(#{1,2})[ \t]*부서[ \t]*역할[ \t]*:?[ \t]*$/;
const BAN_HEAD = /^(#{1,2})[ \t]*금지[ \t]*사항[ \t]*:?[ \t]*$/;
const OTHER_HEAD = /^[ \t]*#{1,6}[ \t]+\S/;
const BANS_MARKER = /^[ \t]*<!--\s*synk-rule:bans\s*-->[ \t]*$/;
const BULLET = /^[ \t]*(?:[-*•]|\d{1,3}[.)])[ \t]+/;
const HOWTO_MD = /^쓰는[ \t]*법[ \t]*:.*\b(CLAUDE\.md|AGENTS\.md)\b/im;
const HOWTO_ROLE = /^쓰는[ \t]*법[ \t]*:.*역할과[ \t]*금지[ \t]*사항/m;

/* CommonMark 코드 펜스 열기 · 닫기. 펜스 안의 예시는 역할 · 금지 사항 제목이나 문서 제목으로 오해하지 않는다 */
function fenceOpen(line) {
  const m = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!m) return null;
  const ch = m[1][0];
  if (ch === '`' && m[2].includes('`')) return null;
  return { ch, len: m[1].length };
}
function fenceClose(line, fence) {
  const m = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return !!m && m[1][0] === fence.ch && m[1].length >= fence.len;
}
/* 코드 펜스 바깥 줄만 골라낸다(제목 개수 · 본문의 「쓰는 법:」 안내 판별용) */
function linesOutsideFences(text) {
  const out = [];
  let fence = null;
  for (const line of normText(String(text ?? '')).split('\n')) {
    if (fence) { if (fenceClose(line, fence)) fence = null; continue; }
    const op = fenceOpen(line);
    if (op) { fence = op; continue; }
    out.push(line);
  }
  return out;
}
function mdFileName(v) {
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'agents.md' ? 'AGENTS.md' : s === 'claude.md' ? 'CLAUDE.md' : '';
}

/* 원문 해석. 앱이 공유할 때 넣은 경계 표식(<!-- synk-rule:bans -->)이 있으면 그 자리에서만 나누고,
   없으면 코드 펜스 바깥의 같은 급 제목(# 부서 역할 / # 금지 사항)만 경계로 본다. 금지 구역 뒤의 다른 제목(# 보고 형식 등)은 금지 사항에 섞지 않는다 */
export function parseRuleBlock(text) {
  const normalized = normText(String(text ?? '')).trim();
  const lines = normalized.split('\n');
  const outside = linesOutsideFences(normalized);
  const hasMarker = outside.some(l => BANS_MARKER.test(l));
  const structured = hasMarker || outside.some(l => ROLE_HEAD.test(l) || BAN_HEAD.test(l));
  let role = '', bans = [], hasOtherHeadings = false;
  if (hasMarker) {
    // 역할 본문 안에 표식 글자가 인용됐더라도 앱이 맨 뒤에 붙인 마지막 펜스 밖 표식을 경계로 삼는다
    let markerLine = -1, scanFence = null;
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      if (scanFence) { if (fenceClose(line, scanFence)) scanFence = null; continue; }
      const op = fenceOpen(line);
      if (op) { scanFence = op; continue; }
      if (BANS_MARKER.test(line)) markerLine = idx;
    }
    const roleLines = [], banLines = [];
    let at = 'role', fence = null, skipFirstBanHead = false;
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      if (idx === markerLine) { at = 'bans'; fence = null; skipFirstBanHead = true; continue; }
      if (fence) {
        if (at === 'role') roleLines.push(line);
        if (fenceClose(line, fence)) fence = null;
        continue;
      }
      const op = fenceOpen(line);
      if (op) {
        fence = op;
        if (at === 'role') roleLines.push(line);
        continue;
      }
      if (at === 'role' && !roleLines.length && ROLE_HEAD.test(line)) continue;
      if (at === 'bans' && skipFirstBanHead) {
        skipFirstBanHead = false;
        if (BAN_HEAD.test(line)) continue;
      }
      if (at === 'bans' && OTHER_HEAD.test(line)) { at = 'other'; hasOtherHeadings = true; roleLines.push(line); continue; }
      if (at === 'role' || at === 'other') roleLines.push(line);
      else if (line.trim()) banLines.push(line.replace(BULLET, ''));
    }
    role = cleanRoleText(roleLines.join('\n').replace(/\n{3,}/g, '\n\n'));
    bans = [...new Set(banLines.map(cleanBanText).filter(Boolean))];
  } else if (structured) {
    const roleLines = [], banLines = [];
    let at = 'role', fence = null, headLevel = 0;
    for (const line of lines) {
      if (fence) {
        if (at === 'role' || at === 'other') roleLines.push(line);
        if (fenceClose(line, fence)) fence = null;
        continue;
      }
      const op = fenceOpen(line);
      if (op) {
        fence = op;
        if (at === 'role' || at === 'other') roleLines.push(line);
        continue;
      }
      const rm = ROLE_HEAD.exec(line);
      if (rm && (!headLevel || rm[1].length === headLevel)) { headLevel = headLevel || rm[1].length; at = 'role'; continue; }
      const bm = BAN_HEAD.exec(line);
      if (bm && (!headLevel || bm[1].length === headLevel)) { headLevel = headLevel || bm[1].length; at = 'bans'; continue; }
      if (at === 'bans' && OTHER_HEAD.test(line)) { at = 'other'; hasOtherHeadings = true; roleLines.push(line); continue; }
      if (at === 'role' || at === 'other') roleLines.push(line);
      else if (line.trim()) banLines.push(line.replace(BULLET, ''));
    }
    role = cleanRoleText(roleLines.join('\n').replace(/\n{3,}/g, '\n\n'));
    bans = [...new Set(banLines.map(cleanBanText).filter(Boolean))];
  } else role = cleanRoleText(normalized);
  const empty = !role && !bans.length;
  return { structured, hasOtherHeadings, role, bans, normalized, empty, ...(empty ? { code: 'EMPTY' } : {}) };
}

/* 넣을 자리 기본값: 공유 meta(fileName · ruleSource) → 본문 「쓰는 법:」의 명시적 자리 → 제목의 단일 지침 파일 → 나뉜 역할 · 금지 사항 → 긴 지침 문서는 그 부서 도구의 파일 */
export function pickDefaultTarget({ rawText = '', meta = null, title = '', body = '', department = null } = {}) {
  const fromMeta = mdFileName(meta?.fileName);
  if (fromMeta) return fromMeta;
  if (String(meta?.ruleSource ?? '').trim().toLowerCase() === 'role') return 'role';
  if (body) {
    const outside = linesOutsideFences(body).join('\n');
    const hm = HOWTO_MD.exec(outside);
    if (hm) return mdFileName(hm[1]);
    if (HOWTO_ROLE.test(outside)) return 'role';
  }
  const t = String(title || '');
  const hasAgents = /\bAGENTS\.md\b/i.test(t), hasClaude = /\bCLAUDE\.md\b/i.test(t);
  if (hasAgents && !hasClaude) return 'AGENTS.md';
  if (hasClaude && !hasAgents) return 'CLAUDE.md';
  const p = parseRuleBlock(rawText);
  if (p.structured && !p.hasOtherHeadings && !roleOver(p.role) && p.bans.length <= RULES_BAN_MAX && !p.bans.some(banOver)) return 'role';
  const heads = linesOutsideFences(rawText).filter(l => /^#{1,3} /.test(l)).length;
  if (charCount(rawText) > RULES_ROLE_MAX || heads >= 2) return department?.tool === 'codex' ? 'AGENTS.md' : 'CLAUDE.md';
  return 'role';
}

const nameKey = s => String(s ?? '').trim().toLowerCase();
/* 넣을 부서 기본값: 글의 「쓰는 부서」와 이름이 같은 부서, 없으면 첫 부서 */
export function pickDefaultDepartment(departments, metaDept) {
  const list = Array.isArray(departments) ? departments.filter(d => d && typeof d.id === 'string' && d.id) : [];
  if (!list.length) return '';
  const want = nameKey(metaDept);
  return (want && list.find(d => nameKey(d.name) === want)?.id) || list[0].id;
}

const IMPORT_SAY = Object.freeze({
  NO_CHANGE: '이 부서에 이미 같은 내용이 들어 있습니다.',
  EMPTY: '넣을 내용이 없습니다. 원문을 확인해 주세요.',
  ROLE_TOO_LONG: '부서 역할은 1000자까지입니다. CLAUDE.md나 AGENTS.md로 넣어 보세요.',
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 글이 있어 부서에 넣을 수 없습니다.',
  LIMIT: '금지 사항은 20개까지 넣을 수 있습니다. 바꾸기를 고르거나 부서 규칙에서 줄인 뒤 넣어 주세요.',
  TOO_LARGE: '넣은 뒤 파일이 64KB를 넘습니다. 바꾸기를 고르거나 지침을 줄여 주세요.',
  CONFLICT: '미리 보기 뒤 부서 규칙이나 파일이 바뀌어 저장하지 않았습니다. 최신 내용을 다시 불러와 확인한 뒤 적용해 주세요.',
});
export const importSay = code => (Object.hasOwn(IMPORT_SAY, code) ? IMPORT_SAY[code] : rulesCodeSay(code));
const refuse = (code, extra = {}) => ({ ok: false, code, text: importSay(code), ...extra });

const paragraphs = s => s.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
/* 역할 중복 확인: 여러 문단을 덧붙일 때도 문장 중간 일부가 아니라 온전한 문단 경계가 연속으로 같을 때만 중복으로 본다 */
function roleHas(current, add) {
  const c = current.trim(), a = add.trim();
  if (!c || !a) return false;
  if (c === a) return true;
  const cp = paragraphs(c), ap = paragraphs(a);
  if (!ap.length || ap.length > cp.length) return false;
  for (let i = 0; i <= cp.length - ap.length; i += 1) {
    let same = true;
    for (let j = 0; j < ap.length; j += 1) {
      if (cp[i + j] !== ap[j]) { same = false; break; }
    }
    if (same) return true;
  }
  return false;
}
/* MD 중복 확인: 문장 중간 부분 일치가 아니라 전체 · 문단 · 온전한 줄 경계로 이미 들어 있을 때만 같은 내용으로 본다 */
function mdHas(current, add) {
  const c = current.trim();
  if (!c || !add) return false;
  if (c === add || paragraphs(c).includes(add)) return true;
  let at = 0;
  while ((at = c.indexOf(add, at)) !== -1) {
    const beforeOk = at === 0 || c[at - 1] === '\n';
    const end = at + add.length;
    const afterOk = end === c.length || c[end] === '\n';
    if (beforeOk && afterOk) return true;
    at += 1;
  }
  return false;
}

/* 부서 역할과 금지 사항에 넣을 결과 */
export function buildRoleImport({ snap = null, rawText = '', mode = 'append' } = {}) {
  const how = mode === 'replace' ? 'replace' : 'append';
  const currentRole = normText(snap?.department?.role || '');
  const currentBans = Array.isArray(snap?.department?.prohibitions) ? snap.department.prohibitions.map(s => String(s).trim()).filter(Boolean) : [];
  const secret = detectImportSecrets(rawText);
  if (secret.blocked) return refuse('SECRET_DETECTED', { labels: secret.labels });
  const p = parseRuleBlock(rawText), inRole = p.role, inBans = p.bans;
  if (!inRole && !inBans.length) return refuse('EMPTY');
  let nextRole, nextBans, added = 0, skipped = 0;
  if (how === 'append') {
    nextRole = inRole && !roleHas(currentRole, inRole) ? (currentRole.trim() ? currentRole.trimEnd() + '\n\n' + inRole : inRole) : currentRole;
    nextBans = [...currentBans];
    for (const b of inBans) { if (nextBans.includes(b)) skipped += 1; else { nextBans.push(b); added += 1; } }
  } else {
    nextRole = inRole || currentRole;
    nextBans = inBans.length ? [...new Set(inBans)] : [...currentBans];
    added = inBans.filter(b => !currentBans.includes(b)).length;
  }
  const roleChanged = nextRole !== currentRole, bansChanged = JSON.stringify(nextBans) !== JSON.stringify(currentBans);
  if (!roleChanged && !bansChanged) return refuse('NO_CHANGE');
  if (roleChanged && roleOver(nextRole)) return refuse('ROLE_TOO_LONG', { roleLength: charCount(nextRole), roleMax: RULES_ROLE_MAX });
  if (bansChanged && nextBans.length > RULES_BAN_MAX) return refuse('LIMIT', { banCount: nextBans.length, banMax: RULES_BAN_MAX });
  if (bansChanged && nextBans.some(banOver)) return refuse('BAN_TOO_LONG');
  // 정리하고 합친 실제 저장값도 커뮤니티 공용 검사기(JWT 포함)로 다시 확인한다
  if (roleChanged) { const s = detectImportSecrets(nextRole); if (s.blocked) return refuse('SECRET_DETECTED', { labels: s.labels }); }
  if (bansChanged) { for (const b of nextBans) { const s = detectImportSecrets(b); if (s.blocked) return refuse('SECRET_DETECTED', { labels: s.labels }); } }
  return { ok: true, target: 'role', mode: how, role: nextRole, bans: nextBans, roleChanged, bansChanged, hasExisting: Boolean(currentRole.trim() || currentBans.length),
    addedBansCount: added, skippedDupBansCount: skipped, roleLength: charCount(nextRole), roleMax: RULES_ROLE_MAX, banCount: nextBans.length, banMax: RULES_BAN_MAX, hadMask: hasMaskedPlaceholder(rawText) };
}

/* CLAUDE.md · AGENTS.md에 넣을 결과. 덧붙이기에서는 기존 파일 내용(BOM · 줄끝 · 끝 공백)을 한 바이트도 고치지 않고, 새 원문은 숨은 제어 · 방향 뒤집기 글자를 거른 뒤 붙인다 */
export function buildMarkdownImport({ snap = null, fileName = '', rawText = '', mode = 'append' } = {}) {
  if (!RULES_MD_FILES.includes(fileName)) return refuse('VALUE');
  const how = mode === 'replace' ? 'replace' : 'append';
  const f = mdFileOf(snap, fileName), block = mdBlock(snap, f);
  if (block) return { ok: false, code: block, text: rulesCodeSay(block) };
  const secret = detectImportSecrets(rawText);
  if (secret.blocked) return refuse('SECRET_DETECTED', { labels: secret.labels });
  const cleaned = cleanRoleText(rawText);
  if (!cleaned) return refuse('EMPTY');
  const cleanSecret = detectImportSecrets(cleaned);
  if (cleanSecret.blocked) return refuse('SECRET_DETECTED', { labels: cleanSecret.labels });
  const currentRaw = f.readable ? String(f.content ?? '') : '', eol = f.readable ? eolOf(currentRaw) : '\n', current = normText(currentRaw);
  const hasExisting = Boolean(f.exists && current.trim());
  const hasRawBytes = Boolean(f.exists && f.readable && currentRaw.length > 0);
  let contentToSave;
  if (how === 'append' && hasRawBytes) {
    if (hasExisting && mdHas(current, cleaned)) return refuse('NO_CHANGE');
    const tail = /(?:\r\n|\r|\n)*$/.exec(currentRaw)[0];
    const tailBreaks = (tail.match(/\r\n|\r|\n/g) || []).length;
    const sep = !hasExisting ? (currentRaw === '\ufeff' || tailBreaks >= 1 ? '' : eol) : (tailBreaks >= 2 ? '' : tailBreaks === 1 ? eol : eol + eol);
    contentToSave = currentRaw + sep + withEol(cleaned + '\n', eol);
  } else {
    contentToSave = withEol(cleaned + '\n', eol);
    if (f.exists && current === cleaned + '\n') return refuse('NO_CHANGE');
  }
  const nextText = normText(contentToSave);
  const bytes = new TextEncoder().encode(contentToSave).length;
  if (bytes > RULES_MD_MAX) return refuse('TOO_LARGE', { bytes, maxBytes: RULES_MD_MAX });
  const finalSecret = detectImportSecrets(nextText);
  if (finalSecret.blocked) return refuse('SECRET_DETECTED', { labels: finalSecret.labels });
  return { ok: true, target: fileName, mode: how, text: nextText, contentToSave, eol, bytes, sizeText: sizeWord(bytes), maxSizeText: sizeWord(RULES_MD_MAX),
    exists: Boolean(f.exists), hasExisting, expectedSha256: f.readable ? f.sha256 : null, expectedFolderToken: snap?.folderToken || null, hadMask: hasMaskedPlaceholder(rawText) };
}

/* 고른 자리에 지금 적힌 내용이 있는지(바꾸기 경고와 「비어 있어 바로 들어갑니다」 안내) */
export function importHasExisting(snap, target) {
  if (!snap) return false;
  if (target === 'role') {
    const d = snap.department || {};
    return Boolean(normText(d.role || '').trim() || (Array.isArray(d.prohibitions) && d.prohibitions.some(s => String(s).trim())));
  }
  const f = mdFileOf(snap, target);
  return Boolean(f.exists && (!f.readable || normText(String(f.content ?? '')).trim()));
}
