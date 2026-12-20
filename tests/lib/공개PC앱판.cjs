'use strict';
/* PC 앱 판 번호 줄(2026-12-16) 시험의 판이다. 공용 판(공개판.cjs)에 PC 앱 피드와 판 번호 줄이 든 쪽 흉내를 더한다.
 * tests/공개_PC앱판.test.js와 tests/공개_피드.test.js가 쓴다. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { REPO, sha12, 글, 쓰기 } = require('./공개판.cjs');

// PC 앱 공개는 판을 낼 때마다 라이브의 홈 · 내려받기 쪽 · llms.txt의 판 번호 줄을 고친다. 원고(experiences/synk-home-v2/public)는 그대로라
// 원고로 쪽을 다시 올리면 판이 되돌아갔다. 공개.js가 올릴 쪽의 판 번호 줄만 후보 피드에 맞추는지, 실제 planSite로 낸 판 위에서 본다.
const PC공개 = require('../../desktop/tools/publish-platform-release.cjs');
const PC시각 = { '0.5.97': '2026-12-16T03:00:00.000Z', '0.5.98': '2026-12-16T05:16:31.675Z', '0.5.99': '2026-12-17T01:00:00.000Z' };
const PC주소 = (v, 꼬리) => `https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-${v}/SYNK-Platform-Preview-${v}-Signal-${꼬리}`;
const PC태그 = (v) => `https://github.com/unmet23-lab/synk-policy/releases/tag/platform-preview-${v}`;
const PC피드 = (v) => `${JSON.stringify({
  schemaVersion: 1, product: 'platform', channel: 'preview', version: v, buildId: `20261216.${v.split('.')[2]}`, releaseId: `platform-preview-${v}`, publishedAt: PC시각[v],
  artifacts: [['win32', 'x64', 'win-x64.exe'], ['darwin', 'arm64', 'mac-arm64.dmg'], ['darwin', 'x64', 'mac-x64.dmg']]
    .map(([platform, arch, 꼬리]) => ({ platform, arch, url: PC주소(v, 꼬리), bytes: 1, sha256: '0'.repeat(64), asarSHA256: '0'.repeat(64) })),
}, null, 2)}\n`;
const PC클라 = 'window.synkPlatform = 1;\n';
const 점날 = (날) => 날.replace(/-/g, '.');

// 쪽 모양은 원고(synk-home-v2)와 같다: 홈 소식 한 줄, 내려받기 구역, 바닥 기준일, 내려받기 쪽 끝의 client.js. 내 고침과 판 번호 줄 사이에는 빈 줄 둘을 둔다(3방향이 붙은 줄로 겹치지 않게).
const PC홈 = ({ v, 날, 바닥, 제목 = 'SYNK' }) => ['<!doctype html>', '<html lang="ko">', '<head><title>SYNK</title></head>', '<body>', `<h1>${제목}</h1>`, '<p>회사 소개</p>',
  '<section class="band dk" id="news"><div class="now" id="now">',
  `<ol class="news"><li><a href="/shift/solio/#platform"><time datetime="${날}">${점날(날)}</time><span class="who">솔리오</span><b>PC 앱 Preview ${v}</b></a></li><li><a href="/ai/"><time datetime="2026-12-15">2026.12.15</time><b>강의 안내</b></a></li></ol>`,
  '</div></section>', '<p>바닥 앞</p>',
  `<footer class="foot"><div class="foot-bottom"><span>회사 및 사업 안내 기준일 <time class="mono" datetime="${바닥}">${점날(바닥)}</time></span></div></footer>`,
  '</body>', '</html>', ''].join('\n');
const PC솔리오 = ({ v, 바닥, 소개 = '솔리오 소개' }) => ['<!doctype html>', '<html lang="ko">', '<head><title>솔리오</title></head>', '<body>', `<p>${소개}</p>`, '<p>설치 안내</p>', '<h2 id="pf-t">PC 앱</h2>',
  `<section class="get dk" id="platform" data-platform-version="${v}" aria-labelledby="pf-t">`, '<span id="platform-get" class="anchor" aria-hidden="true"></span>',
  `<a href="${PC주소(v, 'win-x64.exe')}">Windows</a> <a href="${PC주소(v, 'mac-arm64.dmg')}">Mac Apple</a> <a href="${PC주소(v, 'mac-x64.dmg')}">Mac Intel</a>`,
  `<a href="${PC태그(v)}">SHA-256</a>`, '</section>', '<p>도움말</p>', '<p>바닥 앞</p>',
  `<footer class="foot"><div class="foot-bottom"><span>회사 및 사업 안내 기준일 <time class="mono" datetime="${바닥}">${점날(바닥)}</time></span></div></footer>`,
  `<script defer src="/desktop/releases/client.js?v=${sha12(글(PC클라))}"></script>`, '</body>', '</html>', ''].join('\n');
const PCllms = ({ v, 덧 = '' }) => ['# SYNK', '', '- 회사: SYNK', `- PRODUCTS: SYNK Platform Preview ${v}`, `- Windows: ${PC주소(v, 'win-x64.exe')}`, `- Mac Apple: ${PC주소(v, 'mac-arm64.dmg')}`,
  `- Mac Intel: ${PC주소(v, 'mac-x64.dmg')}`, `- 판 안내: ${PC태그(v)}`, '- 문의: synk.im', '- 개인정보: synk.im/privacy', ''].join('\n') + 덧;
const PC쪽들 = (v, 날, 바닥) => ({ 'index.html': PC홈({ v, 날, 바닥 }), 'shift/solio/index.html': PC솔리오({ v, 바닥 }), 'llms.txt': PCllms({ v }), [PC공개.FEED]: PC피드(v), 'desktop/releases/client.js': PC클라 });

/** PC 앱 공개 흉내: 지금 공개본 파일을 임시 폴더에 꺼내 실제 planSite로 고친 파일을 남의 공개(피드 + 쪽)로 올린다 */
function PC판내기(공, v) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pc-site-'));
  try {
    for (const p of ['index.html', 'shift/solio/index.html', 'llms.txt', PC공개.FEED, 'desktop/releases/client.js']) if (공.있나(p)) 쓰기(방, p, 공.파일(p));
    const 쓸것 = PC공개.planSite({ publicDir: 방, manifest: JSON.parse(PC피드(v)), clientFile: path.join(방, 'desktop', 'releases', 'client.js') });
    return 공.올림(Object.fromEntries(쓸것.map((w) => [w.relative, w.value])), [], `Publish unified Platform ${v} downloads and update feed`);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
}
const PC항목 = ['index.html', 'shift/solio/index.html', 'llms.txt'];

module.exports = {
  PC공개, PC주소, PC태그, PC피드, PC홈, PC솔리오, PCllms, PC쪽들, PC판내기, PC항목,
};
