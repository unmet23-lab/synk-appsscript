// 웹 플랫폼 SYNK SOLIO 판(2026-11-13): 솔리오 · 내 계정 · 맞춤 정보 주소, 옛 회원 혜택 주소 이음, 솔리오 화면 글, 홈 칸, 둘러보기 묶음, 프로필 메뉴.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { solioLegacyHash, solioPage, solioHomeItem, solioDiscoverSection, solioAccountPage, solioInsightPage } from '../src/platform-solio.mjs';
import { platformRoute } from '../src/platform-home.mjs';
import { memberBenefit } from '../../../desktop/renderer/benefits.mjs';
import { targetFor } from '../../learning-hub/server.mjs';
import { PLATFORM_ALLOWED_HASHES } from '../src/platform-login-return.mjs';

const source = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

test('SOLIO and account routes resolve, and the two old benefit addresses move to their new places', () => {
  assert.deepEqual(['#solio', '#solio/design', '#solio/backup', '#solio/subscriptions', '#account', '#account/insight'].map(hash => [platformRoute(hash).page, platformRoute(hash).id ?? null]),
    [['solio', null], ['solio', 'design'], ['solio', 'backup'], ['solio', 'subscriptions'], ['account', null], ['account', 'insight']]);
  // 로그인 뒤 돌아올 수 있는 주소에도 네 탭이 모두 있다
  for (const hash of ['#solio', '#solio/design', '#solio/subscriptions', '#solio/backup']) assert.ok(PLATFORM_ALLOWED_HASHES.includes(hash), hash);
  assert.equal(solioLegacyHash('#benefits/insight'), '#account/insight');
  assert.equal(solioLegacyHash('#benefits/subscriptions'), '#solio/subscriptions');
  assert.equal(solioLegacyHash('#benefits/subscriptions?from=old'), '#solio/subscriptions');
  for (const hash of ['#benefits', '#benefits/care', '#benefits/__proto__', '#benefits/hasOwnProperty', '#home', '', '#solio/subscriptions']) assert.equal(solioLegacyHash(hash), null, hash);
  // 첫 그림 전과 주소가 바뀔 때 기록을 더하지 않고 바꿔 적는다(뒤로 가기 한 번에 앞 쪽).
  const platform = source('../src/platform.mjs');
  assert.match(platform, /function solioFollowLegacy\(\)\{const moved=solioLegacyHash\(location\.hash\);if\(moved\)window\.history\.replaceState\(/);
  assert.match(platform, /window\.addEventListener\('hashchange',\(\)=>\{solioFollowLegacy\(\);/);
  const initialLegacy = /(?:^|\n)solioFollowLegacy\(\);/.exec(platform);
  const mountLibrary = /(?:^|\n)continuity=mountPlatformLibrary\(/.exec(platform);
  assert.ok(initialLegacy && mountLibrary && initialLegacy.index < mountLibrary.index);
});

test('the SOLIO page: underline tabs, home with what works now, backup only in preparation, and a web intro that never reads PC usage', () => {
  const home = solioPage();
  assert.match(home, /<p class="solio-kicker">SYNK SOLIO<\/p>/);
  assert.deepEqual([...home.matchAll(/<a class="tab" href="([^"]+)"( aria-current="page")?>([^<]+)<\/a>/g)].map(m => [m[1], !!m[2], m[3]]), [['#solio', true, '홈'], ['#solio/design', false, '디자인실'], ['#solio/subscriptions', false, 'AI 구독 관리'], ['#solio/backup', false, '백업·복구']]);
  assert.match(home, /<h1 id="solio-title">솔리오<\/h1>/);assert.match(home, /AI 1인기업을 위한 통합 업무 앱/);
  assert.match(home, /AI 구독 관리<\/a><span class="solio-state">[^]*?PC 앱에서 써요/);assert.match(home, /백업·복구<\/a><span class="solio-state">[^]*?준비 중/);
  const backup = solioPage('backup');
  assert.match(backup, /aria-current="page">백업·복구/);assert.match(backup, /설치 파일과 요금은 아직 공개하지 않았어요/);
  // 준비 중인 것에는 설치 · 다운로드 · 신청 · 결제 단추가 없다(탭 링크만).
  assert.doesNotMatch(backup.replace(/<header class="solio-head">[^]*?<\/header>/, ''), /<a |<button|sb-btn/);
  const subs = solioPage('subscriptions');
  assert.match(subs, /<h1 id="solio-title">AI 구독 관리<\/h1>/);assert.match(subs, /<a class="sb-btn" href="#downloads">PC 앱 받기/);
  assert.match(subs, /PC 앱 위 메뉴 「솔리오」 → 「AI 구독 관리」에서 열어요\. 이전 판에서는 「회원 혜택」 → 「AI 구독 계정판」에서 열어요\./);
  assert.match(subs, /기록은 이 PC에만 저장해요/);
  assert.doesNotMatch(subs, /usedPercent|남은 양 \d|%<|data-subs/);
  assert.equal(solioPage('unknown'), solioPage());
});

test('the SOLIO home lists SYNK Calm as a public app that opens synk.im/calm in a new window without the account launch path', () => {
  const home = solioPage();
  const row = /<li class="row"><a class="row-main" href="([^"]+)"([^>]*)>SYNK Calm ↗<\/a><span class="solio-state">([^]*?)<\/span><p class="solio-row-text">([^<]+)<\/p><\/li><\/ul>/.exec(home);
  assert.ok(row, 'Calm row closes the list');
  assert.equal(row[1], 'https://synk.im/calm/');
  assert.match(row[2], /target="_blank"/);assert.match(row[2], /rel="noopener noreferrer"/);
  // data-web은 계정 확인 · 열기 기록 길이다. 계정이 필요 없는 Calm에는 붙이지 않는다
  assert.doesNotMatch(row[2], /data-web/);
  assert.match(row[3], /data-tone="ok"[^]*로그인 없이 무료$/);
  assert.equal(row[4], '숨 곡선으로 들숨과 날숨을 안내하고 소리를 섞어 들려줘요.');
  // 앞의 두 줄(AI 구독 관리 → 백업·복구)은 그대로이고 Calm은 그 뒤다
  assert.ok(home.indexOf('AI 구독 관리</a>') < home.indexOf('백업·복구</a><span') && home.indexOf('백업·복구</a><span') < home.indexOf('SYNK Calm ↗'));
  for (const word of ['명상', '호흡', 'calm', '수면']) assert.match(solioDiscoverSection(word), /<a class="row-main" href="#solio">SYNK Calm<\/a>/, word);
  // 증상 이름으로는 Calm을 찾지 않는다(2026-12-18, 앱 소개서 「약속하지 않는 것」)
  for (const word of ['두통', '피로']) assert.doesNotMatch(solioDiscoverSection(word), /SYNK Calm/, word);
});

test('home and discover: SOLIO has one home cell, and search finds the moved places by their old names', () => {
  const cell = solioHomeItem(true);
  assert.match(cell, /^<li class="shelf-item big home-item solio-item" data-shortcut="solio"><a class="shelf-link" href="#solio">/);
  assert.match(cell, /src="\.\/assets\/member\/solio-object\.webp"/);
  const plain = solioDiscoverSection('', { care: memberBenefit('care') });
  assert.match(plain, /<h2 id="discover-solio-title">솔리오와 회원 혜택<\/h2>/);assert.match(plain, /data-shortcut="solio"/);assert.match(plain, /data-benefit="care"/);
  assert.doesNotMatch(plain, /세 가지/);
  const found = solioDiscoverSection('계정판');
  assert.match(found, /<a class="row-main" href="#solio\/subscriptions">AI 구독 관리<\/a>/);
  assert.match(solioDiscoverSection('성향'), /href="#account\/insight">내 성향</);
  assert.match(solioDiscoverSection('경조사'), /href="#benefits\/care">플레저</);
  assert.match(solioDiscoverSection('<img src=x onerror=1>'), /검색어에 맞는 솔리오 · 회원 혜택이 없어요/);
  // 웹 홈(카드 한 벌, 2026-11-28): 최근 · 즐겨찾기(셋까지) → 솔리오 → PATH → WORLD → 회사 공간. 인사 문장은 맨 앞 장의 이름을 부른다.
  const platform = source('../src/platform.mjs');
  assert.match(platform, /cards\.push\(deckSolio\(\)\);if\(mineCount<3&&!mineIds\.includes\('path'\)\)/);
  assert.match(platform, /<b data-deck-current><\/b>부터 열까요\./);
  assert.match(platform, /맨 앞 장이 지금 열 곳이에요\. 다른 장을 누르면 앞으로 와요\./);
  assert.doesNotMatch(platform, /'insight','subscriptions'\]|세 가지 회원 혜택|설치 없이 열 수 있는 것부터 모았어요/);
});

test('my account and 맞춤 정보: signed-in shows the insight row, signed-out points to sign-in and benefits, insight keeps its screen', () => {
  const signed = solioAccountPage({ status: 'signed-in', name: '합성 <회원>' });
  assert.match(signed, /<h1 id="account-title">내 계정<\/h1>/);assert.match(signed, /합성 &lt;회원&gt; 님/);
  assert.match(signed, /<h2 id="account-personal">맞춤 정보<\/h2>[^]*<strong>내 성향<\/strong>[^]*href="#account\/insight"/);
  assert.match(signed, /href="\.\/client\.html\?product=platform">SYNK ID 관리 ↗/);
  assert.doesNotMatch(signed, /솔리오|진단|성격/);
  const out = solioAccountPage({ status: 'signed-out' });
  assert.match(out, /로그인하면 맞춤 정보를 볼 수 있어요/);assert.match(out, /href="#benefits">회원 혜택 보기/);assert.doesNotMatch(out, /account-personal/);
  assert.match(solioAccountPage({ status: 'loading' }), /로그인 상태를 확인하고 있어요/);
  const insight = solioInsightPage({ status: 'loading' }, { signedIn: true });
  assert.match(insight, /<span class="mi2-eyebrow">맞춤 정보<\/span>/);assert.match(insight, /<a class="mi2-back" href="#account">/);
  // 내 성향을 보일 때만 불러오는 조건은 새 주소로 옮겼다.
  const platform = source('../src/platform.mjs');
  assert.match(platform, /memberInsight\.setVisible\(!portalActive&&pageActive&&!document\.hidden&&route\(\)\.page==='account'&&route\(\)\.id==='insight'\)/);
  assert.match(platform, /onChange: \(\) => \{ if \(route\(\)\.page === 'account' && route\(\)\.id === 'insight'\) render\(\); \}/);
});

test('the profile menu opens only for a signed-in account, closes on Escape, focus leaving, outside click and navigation, and the menus moved', () => {
  const html = source('../platform.html'), platform = source('../src/platform.mjs');
  assert.match(html, /<a class="account-entry" href="\.\/client\.html\?product=platform">[^]*?<\/a><div id="profile-menu" class="profile-menu" hidden><p class="profile-menu-who" id="profile-menu-who"><\/p><a href="#account">내 계정<\/a><a href="#benefits">회원 혜택<\/a>/);
  assert.match(html, /<a href="#solio" data-route="solio">솔리오<\/a>/);
  assert.match(html, /<footer class="launcher-footer">[^]*<a href="#benefits">회원 혜택<\/a>/);
  assert.doesNotMatch(html + platform, /aria-haspopup/);
  assert.match(platform, /solioProfileEntry\.setAttribute\('role','button'\);solioProfileEntry\.setAttribute\('aria-expanded',String\(open\)\);solioProfileEntry\.setAttribute\('aria-controls','profile-menu'\);/);
  assert.match(platform, /solioProfileEntry\?\.addEventListener\('click',event=>\{if\(signedIn\(\)\)\{event\.preventDefault\(\);solioProfileSet\(solioProfileMenu\.hidden\);return;\}/);
  assert.match(platform, /document\.addEventListener\('focusout',event=>\{const next=event\.relatedTarget;if\(solioProfileMenu&&!solioProfileMenu\.hidden&&\(solioProfileMenu\.contains\(event\.target\)\|\|solioProfileEntry\?\.contains\(event\.target\)\)&&next&&!solioProfileMenu\.contains\(next\)&&!solioProfileEntry\?\.contains\(next\)\)solioProfileSet\(false\);\}/);
  assert.match(platform, /if\(event\.key==='Escape'&&solioProfileMenu&&!solioProfileMenu\.hidden\)\{solioProfileSet\(false\);solioProfileEntry\?\.focus\(\);\}/);
  assert.match(platform, /window\.addEventListener\('hashchange',\(\)=>\{solioFollowLegacy\(\);solioProfileSet\(false\);/);
  // 로그인 전에는 role · aria-expanded · aria-controls를 지워 계정 칩이 지금처럼 로그인 링크다.
  assert.match(platform, /for\(const key of \['role','aria-expanded','aria-controls'\]\)solioProfileEntry\.removeAttribute\(key\)/);
});

test('every new top-level name in the SOLIO module starts with solio (the live patch adds this module without renaming others)', () => {
  const text = source('../src/platform-solio.mjs');
  const names = [...text.matchAll(/^(?:export )?(?:const|let|function) ([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
  assert.ok(names.length >= 8);
  for (const name of names) assert.match(name, /^solio/i, name);
  assert.ok(targetFor('/synk-account/assets/member/solio-object.webp'));
  assert.ok(fs.existsSync(new URL('../assets/member/solio-object.webp', import.meta.url)));
});

test('디자인실 on the web: first row of the SOLIO home and an intro page with the PC app path only, never PC state', () => {
  const home = solioPage();
  assert.match(home, /<li class="row"><a class="row-main" href="#solio\/design">디자인실<\/a><span class="solio-state"><span class="dot solio-dot" data-tone="ok" aria-hidden="true"><\/span>PC 앱에서 써요<\/span><p class="solio-row-text">사업계획서 정본을 바탕으로 브랜드 키트와 화면 시안을 만들어요\.<\/p><\/li>/);
  // 들어 있는 것: 디자인실 → AI 구독 관리 → 백업·복구 → SYNK Calm
  const rows = [...home.matchAll(/<li class="row"><a class="row-main" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(rows, ['#solio/design', '#solio/subscriptions', '#solio/backup', 'https://synk.im/calm/']);
  assert.match(home, /<div class="acts"><a class="sb-btn" href="https:\/\/synk\.im\/shift\/solio\/">솔리오 소개 보기 <span aria-hidden="true">→<\/span><\/a><a class="sb-btn soft" href="#solio\/subscriptions">AI 구독 관리 보기 <span aria-hidden="true">→<\/span><\/a><\/div>/);
  assert.match(home, /<p class="state"><span class="dot solio-dot" data-tone="ok" aria-hidden="true"><\/span>솔리오는 PC 앱에서 회원 무료로 써요\.<\/p>/);
  assert.match(home, /지금은 오늘 할 일과 사무실, 내 가게를 쓸 수 있고, 백업과 복구는 준비하고 있어요\./);

  const design = solioPage('design');
  assert.match(design, /<a class="tab" href="#solio\/design" aria-current="page">디자인실<\/a>/);
  assert.match(design, /<div class="detail solio-detail solio-design">/);
  assert.match(design, /<p class="aud">솔리오, 사업계획서 정본과 시안 제작<\/p><h1 id="solio-title">디자인실<\/h1>/);
  assert.match(design, /<a class="sb-btn" href="#downloads">PC 앱 받기 <span aria-hidden="true">→<\/span><\/a>/);
  assert.match(design, /PC 앱 회원 무료<\/p>/);
  assert.match(design, /사업계획서 정본/);assert.match(design, /공식 AI 프로그램에 연결하거나 본인 API 키를 등록해 실행하며, 작업 기록은 이 PC에만 저장해요/);
  assert.match(design, /PC 앱 위 메뉴 「디자인실」에서 바로 열어요/);
  assert.match(design, /<h2>이렇게 써요<\/h2><ol class="steps">/);
  assert.equal([...design.matchAll(/<span class="step-number">0\d<\/span>/g)].length, 3);
  assert.match(design, /alt="계기판과 자물쇠 구름, 연필이 꽂힌 청금석 펠트 공구 바구니"/);
  // 웹은 PC 안의 시안 · 기록 · 사용량을 읽지 않는다
  assert.doesNotMatch(design, /usedPercent|data-subs|data-design|revisionId|runId|slopScore|\d+%|시안 \d+|\d+개 시안|남은 양 \d/);
  const designBody = design.replace(/<header class="solio-head">[^]*?<\/header>/, '');
  assert.doesNotMatch(designBody, /[·—]|Claude Code/);

  const found = solioDiscoverSection('디자인실');
  assert.match(found, /<a class="row-main" href="#solio\/design">디자인실<\/a><span class="tag">솔리오 · PC 앱 · 회원 무료<\/span>/);
  assert.match(solioDiscoverSection('사업계획서 정본'), /<a class="row-main" href="#solio\/design">사업계획서 정본<\/a><span class="tag">솔리오 디자인실 · PC 앱<\/span>/);
  assert.match(solioDiscoverSection('브랜드 키트'), /href="#solio\/design"/);
  assert.match(solioDiscoverSection('mcp'), /href="#solio\/design"/);
});
