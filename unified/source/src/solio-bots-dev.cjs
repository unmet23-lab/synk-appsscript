'use strict';
/* 개발판에서만 봇 여섯의 자세한 소개와 지원하는 기능 목록을 읽어 사무실에 넘긴다(2026-12-17 사무실 설계 7절).
   목록은 저장소에 두지 않고 개발 PC의 git이 올리지 않는 파일 하나에 둔다. 설치판과 출시 Preview는 파일을 찾지도 않는다(packaged가 false가 아니면 null).
   워크트리에서 띄운 개발판은 그 워크트리의 .git 파일이 가리키는 공용 작업본의 같은 자리를 읽는다. 꼴이 틀린 칸은 버리고, 쓸 봇이 하나도 없으면 null이다 */
const fs = require('fs');
const path = require('path');

const DEV_CAPS_REL = Object.freeze(['docs', '_ops', 'NEXT', '솔리오_봇_20261216', '봇기능.json']);
const DEV_CAPS_NAME = DEV_CAPS_REL[DEV_CAPS_REL.length - 1];
const DEV_BOTS = Object.freeze(['guest', 'money', 'mkt', 'design', 'grant', 'guard']);
const MAX_TEXT = 400, MAX_LIST = 80, MAX_FILE = 512 * 1024;

/* 저장소 뿌리에서 공용 작업본 뿌리를 찾는다. .git이 폴더면 그 뿌리이고, 파일이면 gitdir이 가리키는 곳의 commondir 위다 */
function mainRoot(root, read = fs) {
  const dotGit = path.join(root, '.git');
  let st;
  try { st = read.statSync(dotGit); } catch { return null; }
  if (st.isDirectory()) return root;
  let gitdir;
  try { gitdir = /^gitdir:\s*(.+?)\s*$/m.exec(read.readFileSync(dotGit, 'utf8'))?.[1]; } catch { return null; }
  if (!gitdir) return null;
  gitdir = path.resolve(root, gitdir);
  let common = null;
  try { common = path.resolve(gitdir, read.readFileSync(path.join(gitdir, 'commondir'), 'utf8').trim()); } catch {}
  if (!common) { const m = /^(.*)[\\/]worktrees[\\/][^\\/]+[\\/]?$/.exec(gitdir); common = m ? m[1] : null; }
  return common && path.basename(common) === '.git' ? path.dirname(common) : null;
}
/* 찾아볼 자리. 저장소 뿌리의 자리가 먼저이고, 워크트리면 공용 작업본의 같은 자리가 다음이다 */
function devCapsFiles(root, read = fs) {
  if (typeof root !== 'string' || !root) return [];
  const own = path.join(root, ...DEV_CAPS_REL), main = mainRoot(root, read);
  const out = [own];
  if (main) { const other = path.join(main, ...DEV_CAPS_REL); if (path.resolve(other) !== path.resolve(own)) out.push(other); }
  return out;
}

const text = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '');
const texts = (v, n = MAX_LIST) => (Array.isArray(v) ? v.slice(0, n).map(text).filter(Boolean) : []);
/* 기능 한 줄: 이름, 때(한 글이나 업무 강도 하, 중, 상마다 세 글), 지금 쓸 수 있는 곳, 공개판에 이미 있는가 */
function cleanCap(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const name = text(c.name);
  if (!name) return null;
  const when = Array.isArray(c.when) ? (c.when.length === 3 && c.when.every(w => text(w)) ? c.when.map(text) : null) : text(c.when);
  if (!when) return null;
  return Object.freeze({ name, when: Array.isArray(when) ? Object.freeze(when) : when, where: text(c.where), pub: c.pub === true });
}
function cleanBot(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const job = text(b.job);
  if (!job) return null;
  const lv = Array.isArray(b.lv) && b.lv.length === 3 && b.lv.every(x => text(x)) ? Object.freeze(b.lv.map(text)) : null;
  const caps = Array.isArray(b.caps) ? b.caps.slice(0, MAX_LIST).map(cleanCap).filter(Boolean) : [];
  return Object.freeze({ job, reads: Object.freeze(texts(b.reads, 20)), sees: text(b.sees), lv, caps: Object.freeze(caps) });
}
/* 파일 글을 받아 쓸 꼴로 고른다. 봇 열쇠는 여섯만 받는다 */
function cleanDevCaps(raw) {
  let data = raw;
  if (typeof raw === 'string') { try { data = JSON.parse(raw); } catch { return null; } }
  if (!data || typeof data !== 'object' || !data.bots || typeof data.bots !== 'object' || Array.isArray(data.bots)) return null;
  const bots = {};
  for (const k of DEV_BOTS) { const b = cleanBot(data.bots[k]); if (b) bots[k] = b; }
  return Object.keys(bots).length ? Object.freeze({ bots: Object.freeze(bots) }) : null;
}
/* 본체가 IPC로 부른다. packaged는 app.isPackaged, root는 저장소 뿌리(개발판의 앱 폴더 위)다 */
function readDevCaps({ packaged, root, read = fs } = {}) {
  if (packaged !== false) return null;
  for (const file of devCapsFiles(root, read)) {
    let raw;
    try {
      if (read.statSync(file).size > MAX_FILE) continue;
      raw = read.readFileSync(file, 'utf8');
    } catch { continue; }
    const caps = cleanDevCaps(raw);
    if (caps) return caps;
  }
  return null;
}

module.exports = { readDevCaps, devCapsFiles, cleanDevCaps, mainRoot, DEV_CAPS_REL, DEV_CAPS_NAME, DEV_BOTS };
