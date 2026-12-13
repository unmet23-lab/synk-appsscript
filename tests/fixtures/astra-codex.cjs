'use strict';
// 실제 Codex와 같은 stdin, -i, -o, JSONL 경계를 거치는 자식 프로세스용.
const fs = require('node:fs');
const path = require('node:path');

function event(tool, args, result = {}) {
  return { type: 'item.completed', item: { type: 'mcp_tool_call', server: 'codex_apps',
    tool: 'video_understanding.' + tool, arguments: args, result, status: 'completed', error: null } };
}

function watch(name, modalities = ['frames', 'audio']) {
  const source_ref = 'sediment://' + name;
  return [event('get_metadata', { path: name }, { structuredContent: { source_ref } }),
    event('video_view', { source_ref, modalities })];
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const input = fs.readFileSync(0, 'utf8');
  const videos = fs.readdirSync('.').filter(f => f.endsWith('.mp4')).sort();
  const images = args.flatMap((a, i) => a === '-i' ? [path.basename(args[i + 1])] : []);
  if (process.env.ASTRA_TEST_LOG) fs.writeFileSync(process.env.ASTRA_TEST_LOG, JSON.stringify({ videos, images, input, args }));
  if (process.env.ASTRA_TEST_LOG_JSONL) fs.appendFileSync(process.env.ASTRA_TEST_LOG_JSONL, JSON.stringify({ videos, images, input, cwd: process.cwd(), files: fs.readdirSync('.') }) + '\n');
  for (const name of videos) for (const row of watch(name)) console.log(JSON.stringify(row));
  fs.writeFileSync(args[args.indexOf('-o') + 1], process.env.ASTRA_TEST_REPLY || '시청 완료');
}
module.exports = { event, watch };
