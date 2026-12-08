// 판매처 심사 결과 원장(src/data/channels.json) 점검 · 승인 반영
//   node experiences/synk-ai-manual/qa/채널점검.mjs                              채널별 상태 표와 꼴 검사(틀리면 종료 코드 1)
//   node experiences/synk-ai-manual/qa/채널점검.mjs --승인 <id> --주소 <https://...>  심사 통과한 채널을 approved로 바꾸고 주소와 updatedAt을 적는다
// 원장의 꼴 검사는 src/manual.js validateChannels 하나를 빌드 · 시험과 함께 쓴다. 고친 값이 검사를 통과할 때만 파일에 쓴다.
// SYNK_CHANNELS_FILE=<파일>: 그 파일을 원장으로 본다(시험용).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.SYNK_CHANNELS_FILE ? path.resolve(process.env.SYNK_CHANNELS_FILE) : path.join(HERE, '..', 'src', 'data', 'channels.json');
const M = createRequire(import.meta.url)('../src/manual.js');
const LABEL = { approved: '판매중', pending: '심사대기', preorder: '예약중', planned: '예정', rejected: '반려' };

const fail = msg => { console.error(`[멈춤] ${msg}`); process.exit(1); };
const argv = process.argv.slice(2);
const known = new Set(['--승인', '--주소']);
const opts = new Map();
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (!known.has(arg)) fail(`모르는 인자: ${arg} (쓰는 법: --승인 <id> --주소 <https://...>)`);
  if (opts.has(arg)) fail(`${arg} 인자는 한 번만 적어 주세요`);
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) fail(`${arg} 다음에 값을 적어 주세요`);
  opts.set(arg, v);
  i += 1;
}
const opt = name => opts.get(name);

let data;
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { fail(`원장을 읽지 못했어요: ${FILE} — ${e.message}`); }

const today = () => { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const id = opt('--승인'), url = opt('--주소');
if (id !== undefined || url !== undefined) {
  if (!id || !url) fail('--승인 <id>와 --주소 <https://...>를 함께 적어 주세요');
  if (!M.httpsUrl(url)) fail(`주소는 https://로 시작하는 올바른 주소여야 해요: ${url}`);
  const before = M.validateChannels(data);
  if (before.length) fail('지금 원장의 꼴부터 틀렸어요. 먼저 고쳐 주세요:\n  ' + before.join('\n  '));
  const c = Array.isArray(data.channels) ? data.channels.find(x => x && x.id === id) : null;
  if (!c) fail(`없는 채널이에요: ${id} (있는 것: ${data.channels.map(x => x.id).join(', ')})`);
  const next = JSON.parse(JSON.stringify(data));
  const n = next.channels.find(x => x.id === id);
  const was = n.status;
  n.status = 'approved';
  n.url = url;
  // 갱신 날짜는 뒤로 가지 않는다(원장이 이미 더 늦은 날짜면 그대로 둔다)
  next.updatedAt = [today(), String(data.updatedAt || '')].sort().at(-1);
  const errs = M.validateChannels(next);
  if (errs.length) fail('고친 원장이 꼴 검사를 통과하지 못해 쓰지 않았어요:\n  ' + errs.join('\n  '));
  const tmp = `${FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
  fs.renameSync(tmp, FILE);
  data = next;
  console.log(`반영: ${id} ${LABEL[was] || was} → 판매중, 주소 ${url}, updatedAt ${next.updatedAt}`);
}

const errors = M.validateChannels(data);
const list = data && typeof data === 'object' && Array.isArray(data.channels) ? data.channels : [];
const rows = list.map(c => (c && typeof c === 'object' ? [c.id ?? '-', LABEL[c.status] || `?${c.status}`, c.lang ?? '-', c.label ?? '-', c.url || '-', c.submissionId || '-'] : ['(잘못된 항목)', '-', '-', '-', '-', '-']));
const head = ['id', '상태', '말', '판매처', '주소', '접수 번호'];
const w = s => [...String(s)].reduce((n, ch) => n + (/[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 2 : 1), 0);
const widths = head.map((h, i) => Math.max(w(h), ...rows.map(r => w(r[i]))));
const line = r => r.map((v, i) => String(v) + ' '.repeat(widths[i] - w(v))).join('  ').trimEnd();
const bookId = data && typeof data === 'object' ? data.bookId : '(없음)';
const updatedAt = data && typeof data === 'object' ? data.updatedAt : '(없음)';
const linksOpen = data && typeof data === 'object' && data.webbookBuyLinksOpen === true;
console.log(`판매처 원장 ${path.basename(FILE)} — ${bookId} · 갱신 ${updatedAt} · 웹북 구매처 링크 ${linksOpen ? '켜짐' : '꺼짐'}`);
console.log(line(head));
console.log(widths.map(n => '-'.repeat(n)).join('  '));
for (const r of rows) console.log(line(r));
const count = Object.entries(LABEL).map(([k, v]) => [v, rows.filter(r => r[1] === v).length]).filter(([, n]) => n).map(([v, n]) => `${v} ${n}`).join(', ');
console.log(`합계: ${count}`);
if (errors.length) { console.error('[꼴 오류]\n  ' + errors.join('\n  ')); process.exit(1); }
console.log('꼴 검사: 통과');
