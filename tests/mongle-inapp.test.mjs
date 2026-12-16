// 미리 서울: 앱 안 브라우저 가리기(lib/inapp.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromeIntentOf, inAppNoticeDue, inAppOf, isAndroid } from '../experiences/mongle-app/lib/inapp.mjs';

// 실제 기기에서 흔히 보이는 사용자 에이전트(앞뒤를 줄였다)
const UA = {
  instagramIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 337.0.3.23.54 (iPhone14,5; iOS 17_5; en_US)',
  instagramAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.6422.165 Mobile Safari/537.36 Instagram 333.0.0.42.91 Android',
  facebookIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0.0.37.104;FBBV/593040424;FBDV/iPhone14,7;FBMD/iPhone;FBSN/iOS;FBSV/17.4;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
  facebookAndroid: 'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.179 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/464.0.0.43.109;]',
  messengerIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/459.0.0.51.110;FBDV/iPhone15,2]',
  tiktokAndroid: 'Mozilla/5.0 (Linux; Android 12; SM-A525F Build/SP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.193 Mobile Safari/537.36 trill_340204 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/34.2.4 ByteLocale/en BytedanceWebview/d8a21c6',
  tiktokIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_34.8.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/MN',
  youtubeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 com.google.ios.youtube/19.22.3 (iPhone14,5; U; CPU iOS 17_5 like Mac OS X; en_US)',
  safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
  chromeDesktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0',
};

test('유튜브, 인스타그램, 페이스북, 틱톡 안의 브라우저를 가린다', () => {
  assert.equal(inAppOf(UA.instagramIos), 'instagram');
  assert.equal(inAppOf(UA.instagramAndroid), 'instagram');
  assert.equal(inAppOf(UA.facebookIos), 'facebook');
  assert.equal(inAppOf(UA.facebookAndroid), 'facebook');
  assert.equal(inAppOf(UA.messengerIos), 'facebook');
  assert.equal(inAppOf(UA.tiktokAndroid), 'tiktok');
  assert.equal(inAppOf(UA.tiktokIos), 'tiktok');
  assert.equal(inAppOf(UA.youtubeIos), 'youtube');
});

test('보통 브라우저에서는 가리지 않는다', () => {
  for (const k of ['safari', 'chromeAndroid', 'chromeDesktop', 'samsung', 'firefoxAndroid']) assert.equal(inAppOf(UA[k]), null, k);
  assert.equal(inAppOf(''), null);
  assert.equal(inAppOf(undefined), null);
});

test('안내는 앱 안 브라우저에서 한 번만 보인다', () => {
  assert.equal(inAppNoticeDue(UA.instagramIos, []), true);
  assert.equal(inAppNoticeDue(UA.instagramIos, ['inapp']), false);
  assert.equal(inAppNoticeDue(UA.safari, []), false);
});

test('안드로이드에서는 크롬으로 여는 주소를 https 쪽에만 만든다', () => {
  assert.equal(isAndroid(UA.facebookAndroid), true);
  assert.equal(isAndroid(UA.facebookIos), false);
  const href = 'https://synk.im/korean/mongle/?from=ig#day1';
  const intent = chromeIntentOf(href);
  assert.match(intent, /^intent:\/\/synk\.im\/korean\/mongle\/\?from=ig#day1#Intent;scheme=https;package=com\.android\.chrome;/);
  assert.ok(intent.includes(`S.browser_fallback_url=${encodeURIComponent(href)}`));
  assert.ok(intent.endsWith(';end'));
  assert.equal(chromeIntentOf('http://127.0.0.1:5439/'), null);
  assert.equal(chromeIntentOf('not a url'), null);
});

test('안드로이드에도 크롬 링크 아래 링크 복사를 두고, 복사가 막히면 알림 대신 안내 칸에 고를 수 있는 주소 칸을 보인다', () => {
  const week = fs.readFileSync(new URL('../experiences/mongle-app/week.mjs', import.meta.url), 'utf8');
  const note = week.slice(week.indexOf('const note = !inapp'), week.indexOf('\n', week.indexOf('const note = !inapp')));
  // 크롬 링크는 안드로이드에만, 링크 복사는 어느 기기에나
  assert.match(note, /\$\{intent \? `<a class="txt" href="\$\{esc\(intent\)\}">\$\{esc\(t\(\)\.inappChrome\)\}<\/a>` : ''\}<button class="txt" data-copy>/);
  const copy = week.slice(week.indexOf('async function copyLink('), week.indexOf('\n}\n', week.indexOf('async function copyLink(')));
  assert.match(copy, /if \(ok\) \{ toast\(t\(\)\.inappCopied\); return; \}/);
  assert.doesNotMatch(copy, /toast\(ok \? t\(\)\.inappCopied : href\)/);
  assert.match(copy, /className: 'inapp-url', readOnly: true, value: href/);
  assert.match(copy, /field\.focus\(\{ preventScroll: true \}\); field\.select\(\);/);
  assert.match(copy, /if \(panel\) growSheet\(panel\);/, '판을 주소 칸만큼 키운다');
  const css = fs.readFileSync(new URL('../experiences/mongle-app/week.css', import.meta.url), 'utf8');
  assert.match(css, /\.inapp-url\{display:block;width:100%;height:44px/);
});

test('안내는 첫 화면에 실제로 붙인 뒤에야 보였다고 적는다(글꼴을 기다리다 닫으면 다음에 다시 뜬다)', () => {
  const week = fs.readFileSync(new URL('../experiences/mongle-app/week.mjs', import.meta.url), 'utf8');
  const body = (head) => { const i = week.indexOf(head); return week.slice(i, week.indexOf('\n}\n', i)); };
  assert.doesNotMatch(body('async function boot()'), /markShown\(state, 'inapp'\)/);
  const title = body('function title()');
  assert.ok(title.indexOf("markShown(state, 'inapp')") > title.indexOf('const n = sheet('), '첫 화면을 붙인 다음에 적는다');
});
