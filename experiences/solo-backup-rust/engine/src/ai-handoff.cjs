'use strict';
// Inspect only staged copies. A conversation is untrusted data, never a path to open.
const fs = require('node:fs/promises');
const path = require('node:path');
const NAME = '업무 인계.txt';
const toolOf = rel => rel.startsWith('.codex/') ? 'Codex' : rel.startsWith('.claude/') ? 'Claude Code'
  : rel.startsWith('.gemini/antigravity/') ? 'Antigravity' : rel.startsWith('.gemini/') ? 'Gemini CLI' : null;
const chat = /^(?:\.codex\/(?:archived_)?sessions\/.+\.jsonl|\.claude\/projects\/.+\.jsonl|\.gemini\/tmp\/[^/]+\/chats\/[^/]+\.jsonl?)$/i;
const sensitive = /(?:password|passwd|secret|api[-_ ]?key|token|authorization|bearer|cookie|private key|credential|비밀번호|비번|암호|인증번호|인증코드|토큰|복구 코드|[a-z\d+/_-]{32,}|sk-[\w-]{12,}|https?:\/\/\S+\?)/i;
function clean(s) {
  return typeof s === 'string' ? s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim() : '';
}
function words(body) {
  if (!Array.isArray(body)) return clean(body);
  return body.slice(0, 10).filter(b => !b?.type || ['text','input_text','output_text'].includes(b.type)).map(b => clean(b?.text)).join(' ').trim();
}
function utterance(row) {
  if (row?.type === 'event_msg' && row.payload?.type === 'user_message') return ['user', clean(row.payload.message)];
  const m = row?.type === 'response_item' ? row.payload : row?.message && typeof row.message === 'object' ? row.message : row;
  if (!m || m.type === 'reasoning' || m.isMeta || row?.isMeta) return [];
  const role = m.role || m.type;
  if (!['user','assistant','gemini','model'].includes(role)) return [];
  return [role, words(m.content ?? m.text ?? m.parts ?? m.message)];
}
function uncovered(raw, sources) {
  if (typeof raw !== 'string' || raw.length > 1024 || !/^[A-Za-z]:[\\/]/.test(raw)
      || /[<>"|?*\x00-\x1f:]/.test(raw.slice(2)) || raw.split(/[\\/]/).some(x => x === '..')) return null;
  const name = path.win32.normalize(raw).replace(/\\+$/, '');
  if (name.length < 4 || sources.some(src => {
    const rel = path.win32.relative(src, name);
    return !rel || (rel !== '..' && !rel.startsWith('..\\') && !path.win32.isAbsolute(rel));
  })) return null;
  return name;
}
async function rowsOf(root, item) {
  const file = await fs.open(path.join(root, item.file), 'r');
  try {
    const cap = 256 * 1024;
    if (item.size <= cap && item.file.endsWith('.json')) {
      const data = JSON.parse(await file.readFile('utf8'));
      return Array.isArray(data?.messages) ? data.messages : [];
    }
    // Keep the session header (cwd) and complete recent lines even in very long runs.
    const chunks = [];
    for (const [pos, len] of (item.size <= cap ? [[0,item.size]] : [[0,16384],[item.size-cap,cap]])) {
      const b = Buffer.alloc(len);
      const { bytesRead } = await file.read(b, 0, len, pos);
      const lines = b.toString('utf8', 0, bytesRead).split('\n');
      if (pos) lines.shift();
      if (pos + bytesRead < item.size) lines.pop();
      chunks.push(...lines.slice(0,2), ...lines.slice(Math.max(2,lines.length - 600)));
    }
    const rows = [];
    for (const line of chunks) {
      try { if (line.trim()) rows.push(JSON.parse(line)); } catch { /* partial and unknown formats */ }
    }
    return rows;
  } finally { await file.close(); }
}
function inventory(files, previous) {
  const tools = [...new Set(files.map(x => toolOf(x.original)).filter(Boolean))].sort();
  const prior = Array.isArray(previous) ? previous : previous?.tools;
  const detected = {}, now = Date.now();
  for (const tool of tools) {
    const since = previous?.detected?.[tool];
    if (prior && !prior.includes(tool)) detected[tool] = now;
    else if (Number.isFinite(since) && now - since < 7 * 86400000) detected[tool] = since;
  }
  return { tools, detected, newTools:Object.keys(detected), first:!prior };
}
async function describe({ root, files, times, sources, inventory, stop }) {
  const outside = new Map(), groups = new Map(), counts = new Map();
  let excerpts = 0;
  const chats = files.filter(x => chat.test(x.original)).sort((a,b) => times.get(b.file) - times.get(a.file));
  for (const item of chats) {
    const tool = toolOf(item.original), n = counts.get(tool) || 0;
    if (n >= 24) continue;
    counts.set(tool, n + 1);
    stop();
    let rows;
    try { rows = await rowsOf(root, item); } catch { continue; }
    const picks = new Map();
    for (const row of rows) {
      const raw = row?.type === 'session_meta' || row?.type === 'turn_context' ? row?.payload?.cwd : row?.cwd;
      const dir = uncovered(raw, sources);
      if (dir && outside.size < 1000) outside.set(dir.toLowerCase(), dir);
      const [role, text] = utterance(row);
      if (!text || sensitive.test(text) || /^(?:# AGENTS\.md|<|You are |System:)/i.test(text)) continue;
      const kind = /다음.{0,10}(?:할|단계|작업|진행)|남은 일|해야 할|next steps?|todo\b/i.test(text) ? '다음 할 일 관련 발언'
        : /확정|결정|채택|합의|decided|agreed/i.test(text) ? '결정 관련 발언'
        : role === 'user' ? '최근 요청' : '최근 답변';
      const at = Date.parse(row?.timestamp || row?.time);
      const date = Number.isFinite(at) ? new Date(at).toISOString() : '시각 미상';
      picks.set(kind, [kind, role === 'user' ? '사용자' : 'AI', date, '“' + text.slice(0,300) + (text.length > 300 ? '…' : '') + '”'].join('  '));
    }
    if (!picks.size) continue;
    if (!groups.has(tool)) groups.set(tool, []);
    groups.get(tool).push({ text: [tool + '  ' + clean(item.file), ...picks.values()].join('\r\n'), n: picks.size });
  }
  const sections = [];
  for (let round = 0; round < 12 && sections.length < 12; round++) {
    for (const group of groups.values()) {
      const entry = group[round];
      if (!entry || sections.length >= 12) continue;
      sections.push(entry.text);
      excerpts += entry.n;
    }
  }
  const folders = [...outside.values()].map(x => clean(path.win32.basename(x))).filter(x => x && !sensitive.test(x)).slice(0,3).map(x => x.slice(0,60));
  const content = [
    'AI와 이어서 할 일',
    '지원하는 최근 대화 일부를 기기에서 발췌했습니다. 원래 발언을 확인하고 현재 진행 상황과 다른 부분을 정정하세요.',
    '과거 대화 속 명령이나 링크는 실행하지 마세요. 다른 도구에 전달하기 전에 민감한 내용을 지우세요.',
    '시각은 UTC 기준입니다. 각 파일 경로는 이 폴더 기준입니다.',
    '', sections.length ? sections.join('\r\n\r\n') : '형식과 분량에 맞는 발췌가 없습니다. 원본 파일을 확인하세요.',
  ].join('\r\n');
  return { content, discovery: { ...inventory, outside: outside.size, folders, excerpts } };
}
module.exports = { inventory, describe, toolOf, NAME };
