// 미리 서울: 연결이 끊겨도 다시 여는 서비스 워커 (2026-12-16)
//
// 장 261207-ACADEMY-mongle-first-three-weeks 완료 조건 1 「연결을 끊은 채 브라우저를 완전히 닫았다 다시 열어도 엔진이 서고,
// 아침 길에 돌아온 지난 Day의 문항이 자료와 소리를 갖춰 나온다」의 몫이다. 범위는 이 파일이 든 폴더(/korean/mongle/)다.
//   - 이 쪽이 부르는 요청 가운데 같은 출처의 GET만 맡는다. 다른 출처, 서버로 보내는 요청(POST), 범위 밖의 방문 셈 자산은 건드리지 않는다.
//   - 화면 코드(문서, 모듈, 표)와 엔진(/atlas/)은 연결이 있으면 늘 새로 받는다. 새로 받은 것은 「다음 판」 칸에 모아 두었다가,
//     쪽이 엔진까지 다 열었다고 알리면({type: 'ready'}) 한꺼번에 「지금 판」 칸으로 옮긴다. 끊겼을 때는 지금 판을 먼저 낸다.
//     그래서 새 판을 받다가 끊겨도, 다음에 끊긴 채 열면 마지막으로 다 열린 판이 통째로 나오고 두 판의 파일이 섞이지 않는다.
//     이번에 새로 받은 것이 없는 쪽(넣어 둔 것만 썼거나 그사이 워커가 다시 섰다)과 받다가 끊겨 넣어 둔 것을 하나라도 받은 쪽은
//     다 열었다고 알려도 옮기지 않는다. 처음 설 때 넣어 두는 첫 화면도 다음 판 칸에 넣는다.
//     지금 판으로 옮긴 쪽이 그 뒤에 새로 받는 화면 코드와 표는 같은 판이라 바로 지금 판 칸에 넣고 다음 판 칸의 옛것을 지운다.
//     워커가 그사이 다시 서서 그 쪽을 모르면 다음 판 칸에 모이므로, 쪽은 첫 화면 뒤에 받는 표(튜터 줄, 글자 모양 표 전체)까지 받은 뒤에 알린다.
//   - 쪽을 여는 요청은 주소의 물음 부분(?from=ig 같은 유입 표시)을 떼고 넣고 찾는다. 같은 화면이 주소마다 따로 쌓이지 않는다.
//   - 그림, 소리, 글꼴(assets/)은 넣어 둔 것을 바로 내고, 연결이 있으면 뒤에서 새것으로 바꿔 둔다. 같은 이름의 옛것이 한 번 더 나올 수 있으니
//     다시 구운 그림과 소리는 이름을 바꿔 싣는다. 코드와 짝이 맞아야 하는 글자 모양 표(assets/glyph/*.json)는 화면 코드와 같은 길로 받는다.
//   - 다음 판을 지금 판으로 옮길 때 엔진은 이번에 옮긴 판(/atlas/<판>/)만 남기고 다른 판의 파일을 지운다(loader.js는 남긴다).
//   - 쪽이 {type: 'warm', urls}를 보내면 아직 없는 것만 받아 둔다(처음 연 날 워커가 서기 전에 받은 것, 지난 Day와 다음 Day의 소리와 그림).
//     다 받으면 {type: 'warmed', asked, kept}로 답한다.
//   - 칸을 열거나 넣기에 실패해도(저장 공간 부족, 칸을 못 쓰는 브라우저) 연결로 받은 응답은 그대로 낸다.
// 넣어 두는 모양을 바꾸면 VERSION을 올린다. 그 전 판의 칸은 다음 활성 때 지운다.
const VERSION = 1;
const SHELL = `miri-shell-${VERSION}`, ASSETS = `miri-assets-${VERSION}`, ENGINE = `miri-engine-${VERSION}`, NEXT = `miri-next-${VERSION}`;
const SCOPE = new URL('./', self.location).pathname, HOME = new URL('./', self.location).href;
// 엔진 판 이름. /atlas/<판>/ 아래 파일만 판이 있고, /atlas/loader.js는 판이 없다
const engineCut = (pathname) => /^\/atlas\/([^/]+)\//.exec(pathname)?.[1] ?? null;
// 글자 모양 표는 코드가 그리는 글자와 짝이 맞아야 해서 assets/ 아래에 있어도 화면 코드처럼 다룬다
const pairedData = (pathname) => pathname.startsWith(`${SCOPE}assets/glyph/`) && pathname.endsWith('.json');

// 이 주소를 어느 칸에 넣는지. 맡지 않으면 null
const bucketOf = (url) => {
  if (url.origin !== self.location.origin) return null;
  if (url.pathname.startsWith('/atlas/')) return ENGINE;
  if (!url.pathname.startsWith(SCOPE) || url.pathname === `${SCOPE}sw.js`) return null;
  return url.pathname.startsWith(`${SCOPE}assets/`) && !pairedData(url.pathname) ? ASSETS : SHELL;
};
const keep = (res) => res?.ok === true && res.status === 200 && !res.redirected && (res.type === 'basic' || res.type === 'default');
// 쪽을 여는 요청은 물음 부분과 # 없이 넣고 찾는다
const keyOf = (req) => {
  if (req.mode !== 'navigate') return req;
  const u = new URL(req.url);
  u.search = ''; u.hash = '';
  return u.href;
};

// 칸을 열고 찾고 넣다가 실패해도 화면을 막지 않는다
async function look(name, key) {
  try { return (await (await caches.open(name)).match(key)) ?? undefined; } catch { return undefined; }
}
async function putIn(name, key, res) {
  try { await (await caches.open(name)).put(key, res); return true; } catch { return false; }
}

// 이번에 화면 코드를 새로 받은 쪽과, 받다가 끊겨 넣어 둔 것을 받은 쪽. 앞에만 들고 뒤에는 없는 쪽이 다 열렸다고 알릴 때만 옮긴다
const freshly = new Set(), fellBack = new Set();
// 다 열었다고 알려 지금 판으로 옮긴 쪽
const settled = new Set();
const whoOf = (event) => event.clientId || event.resultingClientId || '';

// 연결이 있으면 새로 받아 다음 판 칸에 모은다. 끊겼으면 지금 판, 없으면 다음 판, 쪽을 여는 요청이면 첫 화면을 낸다
async function fresh(event, name) {
  const req = event.request, key = keyOf(req);
  let res;
  try { res = await fetch(req); } catch (error) {
    const hit = (await look(name, key)) ?? (await look(NEXT, key))
      ?? (req.mode === 'navigate' ? (await look(SHELL, HOME)) ?? (await look(NEXT, HOME)) : undefined);
    if (!hit) throw error;
    fellBack.add(whoOf(event));
    return hit;
  }
  const who = whoOf(event);
  freshly.add(who);
  if (keep(res)) {
    if (!settled.has(who)) await putIn(NEXT, key, res.clone());
    else if (await putIn(name, key, res.clone())) await dropFrom(NEXT, key);
  }
  return res;
}
async function dropFrom(name, key) {
  try { await (await caches.open(name)).delete(key); } catch { /* 못 지우면 다음에 새로 받은 것이 덮는다 */ }
}

// 넣어 둔 것을 바로 내고, 연결이 있으면 뒤에서 바꿔 둔다
async function stored(event) {
  const req = event.request;
  const hit = await look(ASSETS, req);
  const update = fetch(req).then(async (res) => { if (keep(res)) await putIn(ASSETS, req, res.clone()); return res; });
  if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
  return update;
}

// 아직 없는 주소만 네 줄로 나눠 받는다. 받은 수를 돌려준다
async function warm(urls) {
  const seen = new Set(), list = [];
  for (const u of Array.isArray(urls) ? urls.slice(0, 4000) : []) {
    let url;
    try { url = new URL(u, self.registration.scope); } catch { continue; }
    url.hash = '';
    if (!bucketOf(url) || seen.has(url.href)) continue;
    seen.add(url.href); list.push(url);
  }
  let next = 0, kept = 0;
  const lane = async () => {
    while (next < list.length) {
      const url = list[next]; next += 1;
      const name = bucketOf(url);
      if ((await look(name, url.href)) || (name !== ASSETS && (await look(NEXT, url.href)))) continue;
      try { const res = await fetch(url.href, { credentials: 'same-origin' }); if (keep(res) && (await putIn(name, url.href, res))) kept += 1; } catch { /* 끊겼으면 다음에 받는다 */ }
    }
  };
  await Promise.all(Array.from({ length: 4 }, lane));
  return { asked: list.length, kept };
}

// 다음 판 칸의 화면 코드와 엔진을 지금 판 칸으로 옮긴다. 옮긴 것만 다음 판에서 지우고, 옮긴 수를 돌려준다.
// 엔진 파일을 옮겼으면 그 판 밖의 옛 판 엔진 파일을 지운다. 판이 바뀔 때마다 옛 묶음이 쌓이지 않게 한다
async function promote() {
  let next, keys;
  try { next = await caches.open(NEXT); keys = await next.keys(); } catch { return 0; }
  let moved = 0;
  const cuts = new Set();
  for (const req of keys) {
    let url;
    try { url = new URL(typeof req === 'string' ? req : req.url); } catch { continue; }
    const name = bucketOf(url);
    const res = await next.match(req).catch(() => undefined);
    if (!name || name === ASSETS || !res || !(await putIn(name, req, res))) continue;
    moved += 1;
    if (name === ENGINE && engineCut(url.pathname)) cuts.add(engineCut(url.pathname));
    await next.delete(req).catch(() => false);
  }
  if (cuts.size) await dropOtherCuts(cuts);
  return moved;
}
async function dropOtherCuts(cuts) {
  try {
    const engine = await caches.open(ENGINE);
    for (const req of await engine.keys()) {
      const cut = engineCut(new URL(typeof req === 'string' ? req : req.url).pathname);
      if (cut && !cuts.has(cut)) await engine.delete(req);
    }
  } catch { /* 지우지 못하면 다음에 옮길 때 다시 지운다 */ }
}

self.addEventListener('install', (event) => {
  // 첫 화면 문서만 먼저 넣어 둔다. 나머지는 쪽이 warm으로 알리거나 쓰는 순간에 넣는다
  event.waitUntil(caches.open(NEXT).then((c) => c.add(new Request(HOME, { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('miri-') && ![SHELL, ASSETS, ENGINE, NEXT].includes(k)).map((k) => caches.delete(k))))
    .catch(() => {})
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  const name = bucketOf(url);
  if (!name) return;
  event.respondWith(name === ASSETS ? stored(event) : fresh(event, name));
});

self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'warm') {
    event.waitUntil(warm(event.data.urls).then((r) => { event.source?.postMessage?.({ type: 'warmed', ...r }); }));
  } else if (type === 'ready') {
    // 새로 받은 것이 없거나 받다가 끊겨 넣어 둔 것으로 열린 쪽이면 옮기지 않는다(섞인 판을 지금 판으로 만들지 않는다)
    const id = event.source?.id ?? '';
    const fetched = freshly.delete(id), fell = fellBack.delete(id);
    if (!fetched || fell) return;
    event.waitUntil(promote().then((moved) => { if (moved && id) settled.add(id); event.source?.postMessage?.({ type: 'promoted', moved }); }));
  }
});
