'use strict';
// 솔리오 사무실 갈아입히기 확인 화면. 저장과 고르기는 앱의 진짜 코드(solio-user-prefs.cjs, solio-room-sets.mjs)를 그대로 쓴다.
// node serve.cjs [포트]   ?guest=1을 붙이면 빵집을 사지 않은 손님의 화면이 된다
const http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const APP = process.env.SYNK_APP || path.join(__dirname, '../../../../desktop'), PORT = Number(process.argv[2] || 5871);
// 그림은 곁의 office-mini, 파는 그림만 따로 둔 곳, 앱 폴더 차례로 찾는다
const ART = [path.join(__dirname, 'office-mini'), path.join(__dirname, '../파는것_빵집'), path.join(APP, 'assets/office-mini')];
const USER = path.join(os.tmpdir(), 'solio-room-sets-preview');
const { createSolioUserPrefs } = require(path.join(APP, 'src/solio-user-prefs.cjs'));
const make = (id, owned) => createSolioUserPrefs({ userData: USER, getAuthState: () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: id } }), ownedSets: () => owned });
fs.mkdirSync(USER, { recursive: true });
// 빵집 그림은 저장소에 없다. 그림이 있는 곳에서만 가진 사람으로 본다. 없는데 고르면 빈 사무실이 된다
const SOLD = ART.some(dir => fs.existsSync(path.join(dir, 'room_bakery.webp'))) ? ['bakery'] : [];
const PREFS = { owner: make('preview-owner-123456', SOLD), guest: make('preview-guest-123456', []) };
const TYPE = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.webm': 'video/webm', '.woff2': 'font/woff2' };
const ROOTS = [['/renderer/', path.join(APP, 'renderer')], ['/assets/launcher/', path.join(APP, 'assets/launcher')], ['/', __dirname]];
const json = (res, v) => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/prefs') {
    const prefs = PREFS[u.searchParams.get('guest') ? 'guest' : 'owner'];
    if (req.method === 'GET') return void prefs.snapshot().then(v => json(res, v));
    let body = '';
    req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); });
    return void req.on('end', () => { let v = null; try { v = JSON.parse(body); } catch {} prefs.update(v).then(r => json(res, r)); });
  }
  const p = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname), art = /^\/office-mini\/([a-z0-9_.]+)$/.exec(p);
  const [head, root] = art ? ['/office-mini/', ART.find(dir => fs.existsSync(path.join(dir, art[1]))) || ART[0]] : ROOTS.find(([h]) => p.startsWith(h));
  const file = path.resolve(root, p.slice(head.length));
  if (!file.startsWith(path.resolve(root) + path.sep)) { res.writeHead(404); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
    const base = { 'content-type': TYPE[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes', 'last-modified': st.mtime.toUTCString() };
    const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (r) {
      const a = Number(r[1]), b = r[2] ? Math.min(Number(r[2]), st.size - 1) : st.size - 1;
      if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...base, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
      return void fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { ...base, 'content-length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, '127.0.0.1', () => console.log('open http://127.0.0.1:' + PORT + '/'));
