// 카본 문구를 시안 다섯 쪽의 data-k 칸에 넣는다 (2026-12-12)
// 실행: node "docs/디자인/synk.im_상세쪽_시안_20261212/문구/넣기.mjs"
// 순서: 카본_1차_정리.json 위에 카본_2차.json(있으면)의 「P1.단계.1.풀이」 같은 칸을 덮어쓴다.
// 큰글(예: 「90일 전」)은 숫자와 단위를 나눠 <small>로 감싼다. 칸이 없으면 이름을 알리고 그대로 둔다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, '..');
const PAGES = ['p1-yuhak.html', 'p2-artist.html', 'p3-contents.html', 'p4-marketing.html', 'p5-solio.html'];

const readJson = f => {
  const raw = fs.readFileSync(f, 'utf8');
  let j;
  try { j = JSON.parse(raw); } catch { const m = raw.match(/\{[\s\S]*\}/); j = JSON.parse(m[0]); }
  // 호출 도구가 {text: "<답>", modelVersion…}로 감싸 둔 경우 안쪽 답을 꺼낸다
  if (j && typeof j.text === 'string' && j.modelVersion) { const m = j.text.match(/\{[\s\S]*\}/); j = JSON.parse(m ? m[0] : j.text); }
  return j;
};
const copy = readJson(path.join(HERE, '카본_1차_정리.json'));
const setPath = (obj, key, v) => {
  const ks = key.split('.');
  let o = obj;
  ks.slice(0, -1).forEach(k => { if (o[k] == null) o[k] = {}; o = o[k]; });
  o[ks[ks.length - 1]] = v;
};
for (const extra of ['카본_2차.json', '카본_3차.json']) {
  const f = path.join(HERE, extra);
  if (!fs.existsSync(f)) continue;
  const o = readJson(f);
  // 한 문장짜리 받침(첫 화면 설명 줄)은 다른 쪽과 맞춰 끝 마침표를 뗀다
  for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v.trim()) {
    let t = v.trim();
    if (/받침$/.test(k) && !/[.!?]\s/.test(t)) t = t.replace(/\.$/, '');
    setPath(copy, k, t);
  }
}
const get = key => key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), copy);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const missing = [];
let count = 0;
for (const page of PAGES) {
  const file = path.join(DIR, page);
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(/<([a-z0-9]+)((?:\s[^>]*?)?)\sdata-k="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, a, key, b) => {
    const v = get(key);
    if (typeof v !== 'string') { missing.push(`${page} ${key}`); return m; }
    // 「AI 모델」, 「PC 앱」처럼 짧은 영문 약어가 줄 끝에 홀로 남지 않게 뒤 낱말과 붙여 둔다
    let out = esc(v).replace(/\b(AI|PC|SNS|TOPIK|SYNK|PATH) (?=\S)/g, '$1&nbsp;');
    if (/큰글$/.test(key)) {
      const mm = v.match(/^([\d.,]+)\s*(.*)$/);
      if (mm) out = esc(mm[1]) + (mm[2] ? `<small>${esc(mm[2])}</small>` : '');
    }
    count++;
    return `<${tag}${a} data-k="${key}"${b}>${out}</${tag}>`;
  });
  fs.writeFileSync(file, html);
}
fs.writeFileSync(path.join(HERE, '넣은_문구.json'), JSON.stringify(copy, null, 1));
console.log(`넣은 칸 ${count}개`);
if (missing.length) console.log('문구 없는 칸:\n' + missing.join('\n'));
