// 첫 화면의 문에 거는 서린 창을 찍는다. 저장소 뿌리에서 부른다(서버는 스스로 켰다가 끈다).
//   node door.cjs still <찍은 것을 둘 폴더> [ph pc]   글씨 없는 온 창(방으로 넓어질 그림)
//   node door.cjs film  <찍은 것을 둘 폴더> [ph pc]   「휴」를 적고 다시 서리는 되풀이의 낱장
//   node door.cjs look  <찍은 것을 둘 폴더> [ph pc]   다 적힌 창 한 장만(자리 잡아 볼 때)
const path = require('path'), http = require('http'), fs = require('fs');
const ROOT = path.resolve(__dirname, '../../../../..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools/lib/화면시험.cjs'));
const T = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.webp': 'image/webp' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const PLAN = JSON.parse(fs.readFileSync(path.join(__dirname, 'door.json'), 'utf8'));
화면시험({ 초: 170 }, async () => {
  const [what, out, ...only] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
  try {
    await Promise.all((only.length ? only : ['ph', 'pc']).map(async (art) => {
      const { w, h, still, box, film, word } = PLAN[art];
      const p = await b.newPage({ viewport: { width: 400, height: 300 } }); p.on('pageerror', (e) => console.log('[탈]', String(e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error') console.log('[콘솔]', m.text().slice(0, 300)); });
      await p.goto(`http://127.0.0.1:${server.address().port}/${path.relative(ROOT, path.join(__dirname, 'door.html')).split(path.sep).map(encodeURIComponent).join('/')}`); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
      const dpr = what === 'still' ? still[0] / w : film[0] / box[2] * 1.5;
      await p.evaluate((o) => open_(o), { w, h, art, dpr });
      const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));
      if (what === 'still') { save(`window-${art}.png`, await p.evaluate(([w, h, s]) => { blank(); return cut([0, 0, w, h], s); }, [w, h, still])); console.log(art, still.join('x')); await p.close(); return; }
      const about = await p.evaluate((o) => script(o), word);
      if (what === 'look') { save(`look-${art}.png`, await p.evaluate(([w, h, s]) => { frame(75); return cut([0, 0, w, h], s); }, [w, h, still])); console.log(art, JSON.stringify(about)); await p.close(); return; }
      const dir = path.join(out, art); fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(dir)) if (/^\d+\.png$/.test(f)) fs.unlinkSync(path.join(dir, f));
      const n = Math.round(about.total * 30) + 12; // 꼬리를 머리에 겹칠 몫까지
      for (let i = 0; i < n; i += 30) { const got = await p.evaluate(([i, m, box, film]) => Array.from({ length: m }, (_, k) => { frame(i + k); return cut(box, film); }), [i, Math.min(30, n - i), box, film]); got.forEach((u, k) => save(`${art}/${String(i + k).padStart(5, '0')}.png`, u)); }
      console.log(art, n, '장', JSON.stringify(about)); await p.close();
    }));
  } finally { await 닫기(b); server.close(); }
});
