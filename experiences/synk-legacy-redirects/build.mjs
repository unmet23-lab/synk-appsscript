import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(root, 'public');

/**
 * 2026-11-30에 삭제된 v10 옛 주소 13곳을 현재 공식 주소로 자동 연결하는 정적 리다이렉트 생성기.
 * (2026-12-08 유호님 승인: "웅 한거뻔에 살리는 작업 해줘")
 * - /mn/ 은 experiences/synk-mn-redirect/index.html 로 별도 반영 완료.
 * - /shift/lectures/ 는 2026-12-07 유호님 명시 삭제로 제외.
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
    hashMap: { '#world': '/world/', '#drama': '/classroom/' },
  },
  {
    src: 'en/lab/index.html',
    lang: 'en',
    dest: '/en/korean/',
    canonical: 'https://synk.im/en/korean/',
    title: 'TOPIK Level 4 · SYNK',
    heading: 'SYNK Korean',
    linkText: 'Go to Korean learning page →',
    hashMap: { '#world': '/world/?lang=en', '#drama': '/en/classroom/' },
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
<meta http-equiv="refresh" content="0; url=${fallbackHref}">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-synk-20260919-32.png">
<script>
(function () {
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
</script>
<style>body{margin:0;padding:48px 24px;font:500 17px/1.6 system-ui,-apple-system,sans-serif;color:#1d1d1f;background:#ffffff}main{max-width:520px;margin:0 auto}h1{font-size:22px;margin:0 0 12px}a{color:#1d1d1f;font-weight:700}</style>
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
