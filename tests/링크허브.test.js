'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hub = require('../tools/링크허브빌드.js');
const visitScope = require('../tools/lib/사이트방문범위.js');

function loadRealConfig() {
  return JSON.parse(fs.readFileSync(hub.DEFAULT_SRC, 'utf8'));
}

test('links.json 정본 스키마 검증 통과 및 3개 허브 + 인덱스 생성', () => {
  const raw = loadRealConfig();
  const { files, cssHash } = hub.generateArtifacts(raw);
  assert.match(cssHash, /^[a-f0-9]{12}$/);
  assert.deepEqual([...files.keys()].sort(), [
    'brief/index.html',
    'index.html',
    'pulse/index.html',
    'style.css',
    'yuho/index.html',
  ]);
});

test('dist/ 산출물이 links.json 최신 판과 100% 일치한다 (--check)', () => {
  const { files } = hub.generateArtifacts(loadRealConfig());
  const issues = hub.checkDist(files, hub.DEFAULT_DIST);
  assert.deepEqual(issues, []);
});

test('프로필이 연결되는 허브만 방문을 측정하며 noindex와 Clarity는 유지한다', () => {
  const { files } = hub.generateArtifacts(loadRealConfig());
  for (const [rel, content] of files.entries()) {
    if (!rel.endsWith('.html')) continue;
    assert.match(content, /<meta name="robots" content="noindex">/, rel);
    assert.equal(content.includes('<meta name="synk-visit-scope" content="excluded">'), rel === 'index.html', rel);
    assert.match(content, /clarity\.ms\/tag\/"\+i[\s\S]*z67ez8kfp3/, rel);
    assert.equal(content.split('<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>').length - 1, rel === 'index.html' ? 0 : 1, rel);
  }
});

test('모든 생성 HTML이 사이트방문범위(checkCandidate)를 통과한다', () => {
  const { files } = hub.generateArtifacts(loadRealConfig());
  const changed = new Map();
  for (const [rel, content] of files.entries()) {
    changed.set(`go/${rel}`, { 전: null, 후: Buffer.from(content, 'utf8') });
  }
  const fakeScope = JSON.stringify({ version: 1, measured: ['/', '/go/brief/', '/go/yuho/', '/go/pulse/'], excluded: [], retiredMeasured: [] });
  const fakeSitemap = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://synk.im/</loc></url></urlset>';
  const read = (p) => {
    if (p === 'site-visit-scope.json') return fakeScope;
    if (p === 'sitemap.xml') return fakeSitemap;
    if (changed.has(p)) return changed.get(p).후;
    return null;
  };
  const errs = visitScope.checkCandidate({ changed, read, previous: () => null });
  assert.deepEqual(errs, []);
});

test('확정 문구표 핵심 문구와 링크가 각 허브 HTML에 정확히 반영된다', () => {
  const { files } = hub.generateArtifacts(loadRealConfig());

  const brief = files.get('brief/index.html');
  assert.match(brief, /실무에 바로 쓰는 AI 소식/);
  assert.match(brief, /최신호 \(2026\.12\.07\)/);
  assert.match(brief, /주간 AI 레이더 1호 \(24종 전체 정리\)/);
  assert.match(brief, /24종 전체 표와 실무 핵심 8종 요약/);
  assert.match(brief, /https:\/\/blog\.naver\.com\/synkshift\/224508900227/);
  assert.match(brief, /https:\/\/yuhobuilds\.tistory\.com\/50/);
  assert.match(brief, /property="og:image" content="https:\/\/synk\.im\/assets\/v13\/og\/go-brief\.jpg\?v=[0-9a-f]{10}"/);
  assert.match(brief, /body class="theme-light accent-lapis"/);

  const pulse = files.get('pulse/index.html');
  assert.match(pulse, /<html lang="en" class="theme-dark">/);
  assert.match(pulse, /<meta name="theme-color" content="#000000">/);
  assert.match(pulse, /property="og:image" content="https:\/\/synk\.im\/assets\/v13\/og\/studio-en\.jpg\?v=[0-9a-f]{10}"/);
  assert.match(pulse, /AI models can look real\. We make them act\./);
  assert.match(pulse, /Explore the SYNK PULSE Casting Book/);
  assert.match(pulse, /https:\/\/synk\.im\/en\/pulse\/casting\/\?from=go-pulse/);
  assert.match(pulse, /https:\/\/synk\.im\/en\/pulse\/casting\/proposal\/\?from=go-pulse/);
  assert.doesNotMatch(pulse, /https:\/\/www\.youtube\.com\/shorts\/4x502YWbNjs/);
  assert.doesNotMatch(pulse, /https:\/\/www\.youtube\.com\/shorts\/4u3pyr9jSwU/);
  assert.match(pulse, /https:\/\/www\.youtube\.com\/playlist\?list=PLdG-QZFLYrW8/);
  assert.match(pulse, /Six 60fps 3D stop-motion shorts starring Mongle, Solio, Noya, Yuzu, and Bito\. Zero mouths, all eye and body acting\./);
  assert.doesNotMatch(pulse, /unbroken/);
  assert.match(pulse, /href="\/assets\/v13\/fonts\/InterTight-Variable\.woff2"/);
  assert.match(pulse, /https:\/\/synk\.im\/en\/pulse\/casting\/\?from=go-pulse#character/);
  assert.match(pulse, /href="https:\/\/synk\.im\/studio\/fit\/\?from=go-pulse" lang="ko"/);
  assert.match(pulse, /body class="theme-dark accent-coral"/);

  const yuho = files.get('yuho/index.html');
  assert.match(yuho, /AI로 회사와 제품을 만드는 기록/);
  assert.match(yuho, /실전 AI &amp; 바이브 코딩 매뉴얼/);
  assert.match(yuho, /24종 전체 정리와 실무 핵심 8종 요약/);
  assert.match(yuho, /https:\/\/synk\.im\/ai\/book\/\?from=go-yuho/);
  assert.match(yuho, /property="og:image" content="https:\/\/synk\.im\/assets\/v13\/og\/go-yuho\.jpg\?v=[0-9a-f]{10}"/);
  assert.match(yuho, /body class="theme-light accent-black"/);

  const idx = files.get('index.html');
  assert.match(idx, /SYNK 공식 채널 바로가기/);
  assert.match(idx, /SYNK 몽골 \(@synk\.mn\)/);
  assert.doesNotMatch(idx, /몽골어 사전예약/);
  assert.match(idx, /property="og:image" content="https:\/\/synk\.im\/assets\/v13\/og\/home-ko\.jpg\?v=[0-9a-f]{10}"/);
  assert.match(idx, /href="\/go\/brief\/"/);
  assert.match(idx, /href="\/go\/pulse\/"/);
  assert.match(idx, /href="\/go\/yuho\/"/);
  assert.match(idx, /href="\/mn\/"/);
});

test('외부 링크(external: true)는 target="_blank" rel="noopener noreferrer"와 새 탭 스크린리더 안내를 갖는다', () => {
  const { files } = hub.generateArtifacts(loadRealConfig());
  const brief = files.get('brief/index.html');
  assert.match(brief, /href="https:\/\/blog\.naver\.com\/synkshift\/224508900227" target="_blank" rel="noopener noreferrer"/);
  assert.match(brief, /href="https:\/\/yuhobuilds\.tistory\.com\/50" target="_blank" rel="noopener noreferrer"/);
  assert.match(brief, /<span class="sr-only"> \(새 창에서 열림\)<\/span>/);
  assert.doesNotMatch(brief, /href="https:\/\/synk\.im\/\?from=go-brief" target="_blank"/);

  const pulse = files.get('pulse/index.html');
  assert.match(pulse, /<span class="sr-only"> \(opens in a new tab\)<\/span>/);
});

test('위험한 URL 스킴, 스킴-상대 경로, 역슬래시 우회 주소를 차단한다', () => {
  assert.equal(hub.isSafeUrl('https://synk.im/ai/'), true);
  assert.equal(hub.isSafeUrl('/go/brief/'), true);
  assert.equal(hub.isSafeUrl('javascript:alert(1)'), false);
  assert.equal(hub.isSafeUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(hub.isSafeUrl('http://synk.im/'), false);
  assert.equal(hub.isSafeUrl('https:synk.im/ai/'), false);
  assert.equal(hub.isSafeUrl('//evil.example/x'), false);
  assert.equal(hub.isSafeUrl('/\\evil.example/x'), false);
  assert.equal(hub.isSafeUrl('/../etc/passwd'), false);
});

test('slug 경로 탈출과 중복 slug를 거부한다', () => {
  const bad1 = loadRealConfig();
  bad1.hubs[0].slug = '../evil';
  assert.throws(() => hub.validateConfig(bad1), /slug/);

  const bad2 = loadRealConfig();
  bad2.hubs[1].slug = bad2.hubs[0].slug;
  assert.throws(() => hub.validateConfig(bad2), /중복된 hub slug/);
});

test('XSS 특수 문자를 HTML 안전하게 이스케이프한다', () => {
  const cfg = loadRealConfig();
  cfg.hubs[0].headline = '<script>alert("x")</script> & \'test\'';
  const { files } = hub.generateArtifacts(cfg);
  const html = files.get('brief/index.html');
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &#39;test&#39;/);
});

test('출력물에 AI 제작 도구 이름(공백 표기 포함)이 들어가면 빌드가 차단한다', () => {
  const cfg1 = loadRealConfig();
  cfg1.hubs[0].subtitle = 'Made with Seedance video engine';
  assert.throws(() => hub.generateArtifacts(cfg1), /공개 금지어/);

  const cfg2 = loadRealConfig();
  cfg2.hubs[1].subtitle = 'Made with Kling AI engine';
  assert.throws(() => hub.generateArtifacts(cfg2), /공개 금지어/);
});

test('임시 폴더 빌드 후 잔여 파일 제거와 --check 불일치 감지가 동작한다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-go-hub-test-'));
  try {
    const { files } = hub.generateArtifacts(loadRealConfig());
    hub.writeDist(files, tmp);
    assert.deepEqual(hub.checkDist(files, tmp), []);

    fs.writeFileSync(path.join(tmp, 'stale.html'), 'old', 'utf8');
    fs.mkdirSync(path.join(tmp, 'old-slug', 'nested'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'old-slug', 'nested', 'index.html'), 'old', 'utf8');
    const issues1 = hub.checkDist(files, tmp);
    assert.ok(issues1.some((m) => m.includes('잔여 파일')));

    hub.writeDist(files, tmp);
    assert.deepEqual(hub.checkDist(files, tmp), []);
    assert.equal(fs.existsSync(path.join(tmp, 'old-slug')), false);

    fs.writeFileSync(path.join(tmp, 'index.html'), 'tampered', 'utf8');
    const issues2 = hub.checkDist(files, tmp);
    assert.ok(issues2.some((m) => m.includes('내용 불일치')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('단일 <h1>과 prefers-reduced-motion, focus-visible, 조합 테마 안전 스타일을 포함한다', () => {
  const { files } = hub.generateArtifacts(loadRealConfig());
  const css = files.get('style.css');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.sr-only/);
  assert.match(css, /body\.theme-dark\.accent-black/);
  assert.match(css, /body\.theme-light\.accent-coral/);
  assert.match(css, /\/assets\/v13\/fonts\/SUIT\.woff2/);
  assert.match(css, /\/assets\/v13\/fonts\/InterTight-Variable\.woff2/);
  assert.doesNotMatch(css, /\/assets\/v11\//);
  assert.match(css, /@media \(hover: hover\)/);
  for (const [rel, content] of files.entries()) {
    if (!rel.endsWith('.html')) continue;
    const h1Count = (content.match(/<h1[\s>]/g) || []).length;
    assert.equal(h1Count, 1, `${rel}의 h1 개수는 1이어야 한다`);
  }
});

test('checkDist는 잔여 심볼릭 링크를 감지하고 writeDist는 이를 정리한다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-go-hub-sym-'));
  try {
    const { files } = hub.generateArtifacts(loadRealConfig());
    hub.writeDist(files, tmp);
    const linkPath = path.join(tmp, 'rogue-link');
    let created = false;
    try {
      fs.symlinkSync(path.join(tmp, 'index.html'), linkPath, 'file');
      created = true;
    } catch {
      try {
        fs.symlinkSync(path.join(tmp, 'brief'), linkPath, 'junction');
        created = true;
      } catch {
        created = false;
      }
    }
    assert.equal(created, true, '심볼릭 링크 또는 junction 생성이 가능해야 한다');
    const issues = hub.checkDist(files, tmp);
    assert.ok(issues.some((m) => m.includes('rogue-link')), `심볼릭 링크 미감지: ${issues}`);
    hub.writeDist(files, tmp);
    assert.deepEqual(hub.checkDist(files, tmp), []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
