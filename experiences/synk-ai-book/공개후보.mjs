// 책 판매 쪽 공개 후보: node experiences/synk-ai-book/build.mjs && node experiences/synk-ai-book/공개후보.mjs <새 폴더>
//   라이브 book.mjs에는 tools/SNS전환/공개본.cjs가 덧댄 유입 측정이 있고 저장소 원천에는 없다. dist를 그대로 올리면 측정이 지워진다.
//   그래서 라이브에서 덧댄 부분만 옮겨 싣고, 바뀐 book.mjs에 맞춰 세 언어 쪽의 ?v=를 다시 적는다. 라이브의 꼴이 다르면 멈춘다.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const LANDING = 'try{if(new URL(window.location.href).searchParams.has("from"))snsOrigin1219("land")}catch{}\n';
const ORDER = 'const made = parseOrderResponse(await deps.client.createOrder(body));';
const CAPTURE = '\n  void snsCapture1219.order(made.order);';
const count = (s, x) => s.split(x).length - 1;

/** 라이브 book.mjs의 유입 측정을 새 원천에 옮긴다. */
export function carry(live, source) {
  if (source.includes('snsOrigin1219')) throw new Error('원천에 이미 유입 측정이 있습니다');
  if (!live.startsWith('function snsOrigin1219(') || count(live, LANDING) !== 1 || count(live, ORDER + CAPTURE) !== 1) throw new Error('라이브 book.mjs의 유입 측정 꼴이 다릅니다. tools/SNS전환/공개본.cjs를 먼저 확인해 주세요');
  if (count(source, ORDER) !== 1) throw new Error('원천에서 주문 자리를 찾지 못했습니다');
  const head = live.slice(0, live.indexOf(LANDING) + LANDING.length);
  return head + source.replace(ORDER, () => ORDER + CAPTURE);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] && path.resolve(process.argv[2]);
  if (!out || fs.existsSync(out)) { console.error('아직 없는 새 폴더를 적어 주세요'); process.exit(1); }
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.text(); };
  const SITE = 'https://synk.im/ai/book/';
  const ref = (await get(SITE)).match(/book\.mjs\?v=[0-9a-f]+/)[0];
  fs.cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist', 'ai', 'book'), out, { recursive: true });
  const at = path.join(out, 'book.mjs');
  const text = carry(await get(SITE + ref), fs.readFileSync(at, 'utf8').replace(/\r\n/g, '\n'));
  fs.writeFileSync(at, text);
  const v = createHash('sha256').update(text).digest('hex').slice(0, 10);
  for (const f of ['index.html', 'en/index.html', 'mn/index.html']) {
    const p = path.join(out, f), html = fs.readFileSync(p, 'utf8');
    if (count(html, 'book.mjs?v=') !== 1) throw new Error(`${f}에서 book.mjs 주소를 하나로 찾지 못했습니다`);
    fs.writeFileSync(p, html.replace(/book\.mjs\?v=[0-9a-f]+/, `book.mjs?v=${v}`));
  }
  console.log(`공개 후보: ${out} (book.mjs?v=${v})`);
}
