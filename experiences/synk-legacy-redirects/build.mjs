import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(root, 'public');

/**
 * 은퇴한 옛 페이지가 재방문 때 하던 구판 복원본 정리. 이관을 마친 기기에 구판이 되살려 쓴 값(rev 2^53, 사건이 비어 있어도)만 이관 표식으로 바꾸고,
 * 아직 옮기지 않은 정상 저장본과 진행 중인 이관 예약은 건드리지 않는다. 예약이 없으면 예약 칸에 아무것도 새로 쓰지 않는다.
 * 구판의 모든 쓰기와 같은 순서(바깥 Web Lock 'synk-genie:guest-claim:v1' → 안쪽 IndexedDB 'synk-genie' v1 'snapshots' readwrite 트랜잭션)로
 * 두 잠금을 모두 실제로 얻은 한 시점(get 요청의 onsuccess)에서만 읽고 쓴다. Web Lock이나 IndexedDB가 없거나, 열기 · 트랜잭션 · 요청이
 * 실패하거나, 두 잠금을 150ms 안에 얻지 못하면 저장소를 건드리지 않고 이동만 한다. 저장소 접근이 막혀도 이동은 계속된다.
 * 잠금을 기다리는 동안 0초 meta refresh가 먼저 떠나지 않도록 이 페이지만 refresh를 1초로 둔다.
 */
function renderLegacyRestoreScript(item) {
  return `(function () {
  var STORAGE_KEY = 'synk-genie:v1';
  var guestClaim = 'synk-genie:guest-claim:v1';
  var legacyMarker = JSON.stringify({events:[],rev:Number.MAX_SAFE_INTEGER,migrated:'indexeddb'});
  var legacyImportMarker = JSON.stringify({migrated:'indexeddb'});
  function clean(store) {
    var raw = store.getItem(STORAGE_KEY);
    if (!raw) return;
    if (raw !== legacyMarker) {
      var old = JSON.parse(raw);
      if (!(old && old.rev === Number.MAX_SAFE_INTEGER + 1 && old.format === 'synk-genie-ledger' &&
          old.schemaVersion === 1 && Array.isArray(old.events))) return;
      if (store.getItem(STORAGE_KEY) !== raw) return;
      store.setItem(STORAGE_KEY, legacyMarker);
    }
    var claim = store.getItem(guestClaim);
    if (!claim || claim === legacyImportMarker) return;
    var reserved = JSON.parse(claim);
    if (!reserved || reserved.guest_rev !== Number.MAX_SAFE_INTEGER + 1) return;
    if (store.getItem(guestClaim) !== claim) return;
    store.setItem(guestClaim, legacyImportMarker);
  }
  function go() {
    var dest = ${JSON.stringify(item.dest)};
    location.replace(dest + (location.search || '') + (location.hash || ''));
  }
  var done = false;
  var timer = null;
  function finish() {
    if (done) return;
    done = true;
    if (timer) clearTimeout(timer);
    go();
  }
  function runClean() {
    if (done) return;
    try { clean(window.localStorage); } catch (e) {}
  }
  var locks = null;
  try { locks = typeof navigator !== 'undefined' && navigator && navigator.locks; } catch (e) { locks = null; }
  if (!locks || typeof locks.request !== 'function') locks = null;
  var idb = null;
  try { idb = typeof indexedDB !== 'undefined' && indexedDB && typeof indexedDB.open === 'function' ? indexedDB : null; } catch (e) { idb = null; }
  // 두 잠금 중 하나라도 쓸 수 없으면 정리하지 않고 바로 이동한다(잠금 밖 쓰기 0회)
  if (!locks || !idb) { finish(); return; }
  if (typeof setTimeout === 'function') timer = setTimeout(finish, 150);
  try {
    Promise.resolve(locks.request(guestClaim, function () {
      if (done) return;
      return new Promise(function (resolve) {
        var settled = false;
        var doneStep = function (db) {
          if (db) { try { db.close(); } catch (e) {} }
          if (settled) return;
          settled = true;
          resolve();
          finish();
        };
        try {
          var req = idb.open('synk-genie', 1);
          req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains('snapshots')) req.result.createObjectStore('snapshots'); };
          req.onerror = req.onblocked = function () { doneStep(null); };
          req.onsuccess = function () {
            var db = req.result;
            if (done || settled) { doneStep(db); return; }
            try {
              if (!db.objectStoreNames.contains('snapshots')) { doneStep(db); return; }
              var tx = db.transaction('snapshots', 'readwrite');
              tx.oncomplete = tx.onerror = tx.onabort = function () { doneStep(db); };
              // 트랜잭션을 만든 것만으로는 'snapshots' 배타 잠금을 얻지 못한다. 요청이 실제로 실행될 때(다른 탭의 readwrite가 끝난 뒤)에만 정리한다.
              var getReq = tx.objectStore('snapshots').get(STORAGE_KEY);
              getReq.onsuccess = function () { runClean(); };
              getReq.onerror = function () {};
            } catch (e) { doneStep(db); }
          };
        } catch (e) { doneStep(null); }
      });
    })).then(finish, finish);
  } catch (e) { finish(); }
})();
`;
}

/**
 * 2026-11-30에 삭제된 v10 옛 주소 13곳을 현재 공식 주소로 자동 연결하는 정적 리다이렉트 생성기.
 * (2026-12-08 유호님 승인: "웅 한거뻔에 살리는 작업 해줘")
 * - /mn/ 은 experiences/synk-mn-redirect/index.html 로 별도 반영 완료.
 * - /shift/lectures/ 의 옛 화면은 2026-12-07 유호님 명시 삭제라 되살리지 않는다. 이미 공개된 글이 이 주소를 써서 2026-12-25부터 주소만 /ai/ 로 넘긴다.
 */
const REDIRECTS = [
  {
    src: 'lab/index.html',
    lang: 'ko',
    dest: '/korean/',
    canonical: 'https://synk.im/korean/',
    title: 'TOPIK 4급 관리 · SYNK',
    heading: 'SYNK 한국어',
    linkText: '한국어 페이지로 이동 →',
    hashMap: { '#world': '/world/', '#drama': '/korean/' },
  },
  {
    src: 'en/lab/index.html',
    lang: 'en',
    dest: '/en/korean/',
    canonical: 'https://synk.im/en/korean/',
    title: 'TOPIK Level 4 · SYNK',
    heading: 'SYNK Korean',
    linkText: 'Go to Korean learning page →',
    hashMap: { '#world': '/world/?lang=en', '#drama': '/en/korean/' },
  },
  {
    src: 'lab/topik4/index.html',
    lang: 'ko',
    custom: 'topik4',
  },
  {
    src: 'shift/index.html',
    lang: 'ko',
    dest: '/ai/',
    canonical: 'https://synk.im/ai/',
    title: 'AI 강의 | SYNK',
    heading: 'SYNK AI 강의',
    linkText: 'AI 강의 페이지로 이동 →',
  },
  {
    src: 'en/shift/index.html',
    lang: 'en',
    dest: '/en/ai/',
    canonical: 'https://synk.im/en/ai/',
    title: 'AI Lectures | SYNK',
    heading: 'SYNK AI Lectures',
    linkText: 'Go to AI Lectures →',
  },
  {
    src: 'practice/index.html',
    lang: 'ko',
    dest: '/ai/',
    canonical: 'https://synk.im/ai/',
    title: 'AI 강의 | SYNK',
    heading: 'SYNK AI 강의',
    linkText: 'AI 강의 페이지로 이동 →',
  },
  {
    src: 'pulse/index.html',
    lang: 'ko',
    dest: '/studio/',
    canonical: 'https://synk.im/studio/',
    title: '광고 · SYNK',
    heading: 'SYNK 광고 스튜디오',
    linkText: '광고 페이지로 이동 →',
  },
  {
    src: 'en/pulse/index.html',
    lang: 'en',
    dest: '/en/studio/',
    canonical: 'https://synk.im/en/studio/',
    title: 'Ads · SYNK',
    heading: 'SYNK Ads Studio',
    linkText: 'Go to Ads Studio →',
  },
  {
    src: 'en/pulse/ai/index.html',
    lang: 'en',
    dest: '/en/studio/',
    canonical: 'https://synk.im/en/studio/',
    title: 'Ads · SYNK',
    heading: 'SYNK Ads Studio',
    linkText: 'Go to Ads Studio →',
  },
  {
    src: 'path/index.html',
    lang: 'ko',
    dest: '/study-abroad/',
    canonical: 'https://synk.im/study-abroad/',
    title: '유학 · SYNK',
    heading: 'SYNK 한국 유학',
    linkText: '유학 페이지로 이동 →',
  },
  {
    src: 'en/path/index.html',
    lang: 'en',
    dest: '/en/study-abroad/',
    canonical: 'https://synk.im/en/study-abroad/',
    title: 'Study in Korea · SYNK',
    heading: 'SYNK Study in Korea',
    linkText: 'Go to Study in Korea →',
  },
  {
    src: 'atlas/index.html',
    lang: 'ko',
    dest: '/founder/',
    defaultHash: '#atlas',
    canonical: 'https://synk.im/founder/#atlas',
    title: '창업자 · SYNK가 일하는 방식 — SYNK',
    heading: 'SYNK 아틀라스',
    linkText: '회사 소개 페이지로 이동 →',
  },
  {
    src: 'en/atlas/index.html',
    lang: 'en',
    dest: '/en/founder/',
    defaultHash: '#atlas',
    canonical: 'https://synk.im/en/founder/#atlas',
    title: 'Founder · How SYNK works — SYNK',
    heading: 'SYNK Atlas',
    linkText: 'Go to Founder page →',
  },
  // 2026-12-12 살생부 1단계: experiences/korean-study 폐기 후 옛 주소를 한국어 페이지로 잇는다.
  {
    src: 'korean-study/index.html',
    lang: 'ko',
    dest: '/korean/',
    canonical: 'https://synk.im/korean/',
    title: 'SYNK 한국어',
    heading: 'SYNK 한국어',
    linkText: '한국어 페이지로 이동 →',
  },
  {
    src: 'genie/index.html',
    lang: 'ko',
    dest: '/shift/motif/',
    canonical: 'https://synk.im/shift/motif/',
    title: 'SYNK 모티프',
    heading: 'SYNK 모티프',
    linkText: '모티프 페이지로 이동 →',
    refreshSeconds: 1,
    script: renderLegacyRestoreScript,
  },
  // 2026-12-25 이름만 듣고 짐작해서 치는 주소 여섯 곳. 지금 열려 있는 화면으로 잇는다(/solio/community/ 는 따로 있는 화면이라 그대로다).
  {
    src: 'solio/index.html',
    lang: 'ko',
    dest: '/shift/solio/',
    canonical: 'https://synk.im/shift/solio/',
    title: 'SYNK 솔리오',
    heading: 'SYNK 솔리오',
    linkText: '솔리오 페이지로 이동 →',
  },
  {
    src: 'book/index.html',
    lang: 'ko',
    dest: '/ai/book/',
    canonical: 'https://synk.im/ai/book/',
    title: 'SYNK 책',
    heading: 'SYNK 책',
    linkText: '책 페이지로 이동 →',
  },
  {
    src: 'noctin/index.html',
    lang: 'ko',
    dest: '/entertainment/artist/',
    defaultHash: '#noctin',
    canonical: 'https://synk.im/entertainment/artist/#noctin',
    title: 'NOCTIN | SYNK',
    heading: 'NOCTIN',
    linkText: '아티스트 페이지로 이동 →',
  },
  {
    src: 'rivet/index.html',
    lang: 'ko',
    dest: '/entertainment/artist/',
    defaultHash: '#rivet',
    canonical: 'https://synk.im/entertainment/artist/#rivet',
    title: 'RIVET | SYNK',
    heading: 'RIVET',
    linkText: '아티스트 페이지로 이동 →',
  },
  // HANGUL 365는 아직 따로 소개하는 쪽이 없고, 한국어 소개의 자주 묻는 질문에서만 설명한다.
  {
    src: 'hangul/index.html',
    lang: 'ko',
    dest: '/korean/',
    defaultHash: '#hangul-365',
    canonical: 'https://synk.im/korean/#hangul-365',
    title: 'SYNK HANGUL 365',
    heading: 'SYNK HANGUL 365',
    linkText: '한국어 페이지로 이동 →',
  },
  {
    src: 'topik/index.html',
    lang: 'ko',
    dest: '/level/',
    canonical: 'https://synk.im/level/',
    title: 'SYNK LEVEL',
    heading: 'SYNK LEVEL',
    linkText: 'SYNK LEVEL 페이지로 이동 →',
  },
  {
    src: 'shift/lectures/index.html',
    lang: 'ko',
    dest: '/ai/',
    canonical: 'https://synk.im/ai/',
    title: 'AI 강의 | SYNK',
    heading: 'SYNK AI 강의',
    linkText: 'AI 강의 페이지로 이동 →',
  },
  // 2026-12-25 접은 울란바토르 등록 화면은 몽골어 유학 안내로 잇는다.
  // /name/은 여기서 넘기지 않는다. 한국어와 영어 단추가 있는 이름 화면이고 영어 영상의 설명에도 걸려 있는데, 새 이름 카드(/korean/name/)는 몽골어뿐이다.
  {
    src: 'ub/index.html',
    lang: 'mn',
    dest: '/study-abroad/mn/',
    canonical: 'https://synk.im/study-abroad/mn/',
    title: 'Солонгост суралцах | SYNK',
    heading: 'Солонгост суралцах',
    linkText: 'Таван хөтөлбөрийн зардал ба элсэлтийн шаардлага →',
  },
];

function renderStandard(item) {
  const fallbackHref = item.dest + (item.defaultHash || '');
  const hashMapJson = item.hashMap ? JSON.stringify(item.hashMap) : 'null';
  const defaultHashJson = JSON.stringify(item.defaultHash || '');
  const destJson = JSON.stringify(item.dest);
  return `<!doctype html>
<html lang="${item.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${item.title}</title>
<meta name="robots" content="noindex">
<meta name="synk-visit-scope" content="excluded">
<link rel="canonical" href="${item.canonical}">
<meta http-equiv="refresh" content="${item.refreshSeconds || 0}; url=${fallbackHref}">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-synk-20260919-32.png">
<link rel="icon" type="image/svg+xml" href="/assets/v13/img/favicon.svg">
<script>
${item.script ? item.script(item) : `(function () {
  var hashMap = ${hashMapJson};
  var h = location.hash || '';
  if (hashMap && hashMap[h]) {
    location.replace(hashMap[h]);
    return;
  }
  var dest = ${destJson};
  var search = location.search || '';
  var hash = h || ${defaultHashJson};
  location.replace(dest + search + hash);
})();
`}</script>
<style>body{margin:0;padding:48px 24px;font:500 17px/1.6 system-ui,-apple-system,sans-serif;color:#0a0a0a;background:#ffffff}main{max-width:520px;margin:0 auto}h1{font-size:22px;margin:0 0 12px}a{color:#0a0a0a;font-weight:700}</style>
</head>
<body>
<main>
<h1>${item.heading}</h1>
<p><a href="${fallbackHref}">${item.linkText}</a></p>
</main>
</body>
</html>
`;
}

function renderTopik4() {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SYNK 사전예약 — 2027년 2월 출시</title>
<meta name="robots" content="noindex">
<meta name="synk-visit-scope" content="excluded">
<link rel="canonical" href="https://synk.im/reserve/">
<meta http-equiv="refresh" content="0; url=/reserve/?from=lab-topik4&amp;notice=topik4">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-synk-20260919-32.png">
<script>
(function () {
  var q = new URLSearchParams(location.search);
  var raw = String(q.get('from') || '').trim().toLowerCase();
  var from = /^[a-z0-9][a-z0-9-]{0,39}$/.test(raw) ? ('topik4-' + raw).slice(0, 40).replace(/-+$/, '') : 'lab-topik4';
  var out = new URLSearchParams();
  out.set('from', from);
  var lang = q.get('lang');
  if (lang === 'ko' || lang === 'mn' || lang === 'en') {
    out.set('lang', lang);
  } else if (/-mn$/.test(raw)) {
    out.set('lang', 'mn');
  }
  out.set('notice', 'topik4');
  location.replace('/reserve/?' + out.toString());
})();
</script>
<style>body{margin:0;padding:48px 24px;font:500 17px/1.6 system-ui,-apple-system,sans-serif;color:#1d1d1f;background:#ffffff;word-break:keep-all}main{max-width:560px;margin:0 auto}h1{font-size:22px;margin:0 0 12px}a{color:#1d1d1f;font-weight:700}</style>
</head>
<body>
<main>
<h1>SYNK 사전예약</h1>
<p>TOPIK 4급 온라인 반은 열지 않기로 했습니다. 관심을 보내 주셔서 감사합니다. SYNK는 2027년 2월에 정식으로 문을 엽니다.</p>
<p lang="mn">TOPIK 4-р түвшний онлайн ангийг нээхгүй байхаар шийдлээ. SYNK 2027 оны 2-р сард албан ёсоор нээгдэнэ.</p>
<p><a href="/reserve/?from=lab-topik4&amp;notice=topik4">SYNK 사전예약 · Урьдчилан бүртгүүлэх →</a></p>
</main>
</body>
</html>
`;
}

for (const item of REDIRECTS) {
  const target = path.join(outDir, item.src);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const html = item.custom === 'topik4' ? renderTopik4() : renderStandard(item);
  fs.writeFileSync(target, html, 'utf8');
}

console.log(`생성 완료: ${REDIRECTS.length}개 파일 → ${outDir}`);
