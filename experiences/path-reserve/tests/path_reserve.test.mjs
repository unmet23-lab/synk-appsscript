// SYNK PATH 사전예약 쪽(experiences/path-reserve/) 시험. 실행: node --test experiences/path-reserve/tests/path_reserve.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FORM, INTERESTS, LANGS, COPY, ko, en } from '../copy.mjs';
import {
  validEmail, fromKey, pickLang, validate, buildBody, buildPayload, shareUrl, doneText, pickedInterests, MIN_FILL_MS,
} from '../app.mjs';
import { websiteInquiryRegistration } from '../../../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(DIR, '..', '..');
const read = (rel) => fs.readFileSync(path.join(DIR, rel), 'utf8');
const html = read('index.html');
const css = read('style.css');
const appSrc = read('app.mjs');
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const BANNED = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급'];
const AI_TOOLS = /\b(?:ChatGPT|GPT-\d|OpenAI|Claude|Anthropic|Gemini|Grok|Copilot|Midjourney|ElevenLabs)\b/i;
// 화면 글 가운데 app.mjs가 그때그때 넣는 키(정적 HTML에는 data-t가 없다).
const DYNAMIC = ['htmlLang', 'record', 'sending', 'errInterest', 'errEmail', 'errConsent', 'errTooFast', 'errSend', 'doneBody', 'copied', 'shareText'];

function htmlKeys() {
  const keys = new Set();
  for (const m of html.matchAll(/data-t="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-t-attr="([^"]+)"/g)) {
    for (const pair of m[1].split(';')) keys.add(pair.split(':')[1].trim());
  }
  return keys;
}
function visibleHtmlText() {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<meta http-equiv[^>]*>/g, ' ')
    .replace(/<link [^>]*>/g, ' ')
    .replace(/<[^>]+>/g, (tag) => [...tag.matchAll(/(?:alt|aria-label|placeholder|content|title)="([^"]*)"/g)].map((m) => ` ${m[1]} `).join(''));
}

test('FORM 고정값이 홈페이지 문의 구글 폼 규격과 같다', () => {
  assert.deepEqual({ ...FORM }, {
    action: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse',
    email: 'emailAddress',
    type: 'entry.1425474537',
    body: 'entry.1372278933',
    consent: 'entry.1000387687',
    typeValue: '출시 소식 문의',
    consentValue: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
    marker: '[SYNK 사전예약]',
  });
  assert.ok(Object.isFrozen(FORM));
  assert.deepEqual(INTERESTS.map((i) => [i.id, i.record]), [['study', '유학'], ['job', '취업']]);
  assert.deepEqual([...LANGS], ['ko', 'en']);
});

test('보낸 본문을 회사 서버 집계(app-reserve)가 사전예약 대기로 읽는다', () => {
  const read = (v, type = FORM.typeValue) => websiteInquiryRegistration({ type, message: buildBody(v) });
  for (const [interests, lang, language] of [[['study', 'job'], 'ko', 'ko'], [['study'], 'en', 'en'], [['job'], 'ko', 'ko']]) {
    const r = read({ interests, from: 'path-workday', lang, email: 'a@b.co' });
    assert.ok(r, `${interests} 읽힘`);
    assert.equal(r.productId, 'app-reserve');
    assert.equal(r.source, 'path-workday');
    assert.equal(r.language, language);
    assert.equal(r.waitlistOnly, true, `${interests} ${lang}은 사람 손 없이 대기로 들어간다`);
    assert.equal(r.manualReviewRequired, false);
  }
  const again = read({ interests: ['job'], from: 'path-reserve', lang: 'ko', resubmit: true, prevEmail: 'old@b.co', email: 'new@b.co' });
  assert.equal(again.productId, 'app-reserve');
  assert.equal(again.resubmitted, true);
  // 관심 줄은 받는 쪽 정규식과 그대로 맞는다.
  const src = fs.readFileSync(path.join(ROOT, 'docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs'), 'utf8');
  const m = /id:'app-reserve'[\s\S]*?관심:(\/\^[\s\S]*?\$\/)\}/.exec(src);
  assert.ok(m, 'app-reserve 관심 정규식을 찾음');
  const re = new Function(`return ${m[1]}`)();
  for (const ids of [['study', 'job'], ['study'], ['job']]) {
    const line = buildBody({ interests: ids, from: 'x', lang: 'ko' }).split('\n')[1];
    assert.ok(re.test(line.slice('관심: '.length)), line);
  }
  assert.match(src, /marker:'\[SYNK 사전예약\]',types:\['출시 소식 문의'\]/);
});

test('ko와 en은 같은 키를 갖고, 모든 키가 index.html 또는 app.mjs 동작과 1:1로 이어진다', () => {
  assert.deepEqual(Object.keys(ko).sort(), Object.keys(en).sort());
  assert.deepEqual(Object.keys(COPY), ['ko', 'en']);
  const inHtml = htmlKeys();
  for (const k of inHtml) assert.ok(k in ko, `index.html의 ${k}가 copy에 없다`);
  for (const k of Object.keys(ko)) {
    if (DYNAMIC.includes(k)) {
      assert.ok(!inHtml.has(k), `${k}는 동적 키인데 HTML에도 있다`);
      if (!['htmlLang', 'record', 'doneBody'].includes(k)) assert.ok(appSrc.includes(k), `app.mjs가 ${k}를 쓰지 않는다`);
    } else {
      assert.ok(inHtml.has(k), `${k}가 index.html data-t/data-t-attr에 없다`);
    }
  }
  for (const k of Object.keys(ko)) {
    assert.equal(typeof ko[k], 'string');
    assert.ok(ko[k].trim() && en[k].trim(), `${k}가 비었다`);
  }
  // HTML 기본 글은 한국어 문구표와 같다.
  for (const m of html.matchAll(/data-t="([^"]+)"[^>]*>([^<]*)</g)) {
    assert.equal(m[2].replace(/&amp;/g, '&'), ko[m[1]], `${m[1]} 기본 글`);
  }
});

test('화면 글에 가운뎃점, 줄표, 금지 낱말, AI 도구 이름, 기기 음성이 없다', () => {
  for (const [lang, t] of Object.entries(COPY)) {
    for (const [k, v] of Object.entries(t)) {
      for (const bad of BANNED) assert.equal(v.includes(bad), false, `${lang}.${k}에 「${bad}」`);
      assert.equal(AI_TOOLS.test(v), false, `${lang}.${k}에 AI 도구 이름`);
    }
  }
  const visible = visibleHtmlText();
  for (const bad of BANNED) assert.equal(visible.includes(bad), false, `index.html 화면 글에 「${bad}」`);
  assert.equal(AI_TOOLS.test(visible), false);
  for (const m of css.matchAll(/content:\s*(['"])(.*?)\1/g)) for (const bad of BANNED) assert.equal(m[2].includes(bad), false, `style.css content에 「${bad}」`);
  const og = read('og.html').replace(/<style>[\s\S]*?<\/style>/, '').replace(/<meta[^>]*>/g, '');
  for (const bad of BANNED) assert.equal(og.includes(bad), false, `og.html에 「${bad}」`);
  for (const f of ['index.html', 'app.mjs', 'copy.mjs', 'og.html', 'style.css']) assert.equal(DEVICE_VOICE.test(read(f)), false, `기기 음성: ${f}`);
});

test('validEmail', () => {
  for (const ok of ['a@b.co', 'name.last+tag@example.com', ' x@sub.domain.org ', 'test@example.xn--3e0b707e', 'user@sub.xn--l1acc']) assert.equal(validEmail(ok), true, ok);
  for (const bad of ['', 'a', 'a@b', 'a@b.c', '.a@b.co', 'a.@b.co', 'a..b@c.co', '한글@b.co', 'a@-b.co', 'a@b.xn--', 'a@b.xn--a', `${'a'.repeat(65)}@b.co`, `a@${'b'.repeat(250)}.co`]) assert.equal(validEmail(bad), false, bad);
});

test('fromKey: 영소문자, 숫자, 하이픈 40자, 아니면 path-reserve', () => {
  assert.equal(fromKey('?from=path-workday'), 'path-workday');
  assert.equal(fromKey('?from=PATH-Workday'), 'path-workday');
  assert.equal(fromKey(''), 'path-reserve');
  assert.equal(fromKey('?from=-x'), 'path-reserve');
  assert.equal(fromKey('?from=a_b'), 'path-reserve');
  assert.equal(fromKey(`?from=${'a'.repeat(40)}`), 'a'.repeat(40));
  assert.equal(fromKey(`?from=${'a'.repeat(41)}`), 'path-reserve');
});

test('pickLang: ?lang이 먼저, 기기 언어 ko면 한국어, 아니면 영어', () => {
  assert.equal(pickLang('?lang=en', ['ko-KR']), 'en');
  assert.equal(pickLang('?lang=ko', ['en-US']), 'ko');
  assert.equal(pickLang('?lang=mn', ['ko-KR']), 'ko');
  assert.equal(pickLang('', ['en-US', 'ko']), 'ko');
  assert.equal(pickLang('', ['mn-MN']), 'en');
  assert.equal(pickLang('', []), 'en');
  assert.equal(pickLang('', undefined), 'en');
});

test('validate: 관심, 이메일, 동의, 2초 봇 막기 차례', () => {
  const base = { interests: ['study'], email: 'a@b.co', consent: true, openedAt: 0, now: MIN_FILL_MS };
  assert.equal(validate(base), null);
  assert.equal(validate({ ...base, interests: [] }), 'errInterest');
  assert.equal(validate({ ...base, interests: ['other'] }), 'errInterest');
  assert.equal(validate({ ...base, email: 'nope' }), 'errEmail');
  assert.equal(validate({ ...base, consent: false }), 'errConsent');
  assert.equal(validate({ ...base, now: MIN_FILL_MS - 1 }), 'errTooFast');
  assert.equal(MIN_FILL_MS, 2000);
  for (const k of ['errInterest', 'errEmail', 'errConsent', 'errTooFast']) assert.ok(ko[k] && en[k]);
});

test('buildBody: 세 줄, 다시 등록 넷째 줄', () => {
  assert.equal(buildBody({ interests: ['job', 'study'], from: 'path-workday', lang: 'ko' }),
    '[SYNK 사전예약]\n관심: 유학 · 취업\n들어온 곳: path-workday · 화면 언어 한국어');
  assert.equal(buildBody({ interests: ['study'], from: 'friend', lang: 'en' }),
    '[SYNK 사전예약]\n관심: 유학\n들어온 곳: friend · 화면 언어 영어');
  assert.equal(buildBody({ interests: ['job'], from: 'BAD FROM', lang: 'ko' }).split('\n')[2], '들어온 곳: path-reserve · 화면 언어 한국어');
  assert.equal(buildBody({ interests: ['job'], from: 'x', lang: 'ko', resubmit: true, prevEmail: 'old@b.co', email: 'new@b.co' }).split('\n')[3],
    '다시 등록: 앞서 old@b.co로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)');
  assert.equal(buildBody({ interests: ['job'], from: 'x', lang: 'ko', resubmit: true, prevEmail: 'A@B.co', email: 'a@b.co' }).split('\n')[3],
    '다시 등록: 앞서 같은 이메일로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)');
  assert.equal(buildBody({ interests: ['job'], from: 'x', lang: 'ko' }).split('\n').length, 3);
  assert.deepEqual(pickedInterests(['job', 'study', 'job']).map((i) => i.id), ['study', 'job']);
});

test('buildPayload: 폼 칸 네 개', () => {
  const p = buildPayload({ interests: ['study', 'job'], email: ' a@b.co ', from: 'path-workday', lang: 'en' });
  assert.ok(p instanceof URLSearchParams);
  assert.deepEqual([...p.keys()].sort(), [FORM.body, FORM.consent, FORM.email, FORM.type].sort());
  assert.equal(p.get(FORM.email), 'a@b.co');
  assert.equal(p.get(FORM.type), '출시 소식 문의');
  assert.equal(p.get(FORM.consent), FORM.consentValue);
  assert.equal(p.get(FORM.body), '[SYNK 사전예약]\n관심: 유학 · 취업\n들어온 곳: path-workday · 화면 언어 영어');
  assert.match(appSrc, /fetch\(FORM\.action, \{ method: 'POST', mode: 'no-cors', body: buildPayload\(v\) \}\)/);
});

test('shareUrl, doneText', () => {
  assert.equal(shareUrl('ko'), 'https://synk.im/reserve/path/?from=friend&lang=ko');
  assert.equal(shareUrl('en'), 'https://synk.im/reserve/path/?from=friend&lang=en');
  assert.equal(shareUrl('xx'), 'https://synk.im/reserve/path/?from=friend&lang=ko');
  assert.deepEqual(doneText('ko'), { before: '2027년 2월 정식 출시 때 ', after: ' 주소로 가장 먼저 알려 드립니다.' });
  assert.deepEqual(doneText('en'), { before: 'We will email ', after: ' first when SYNK PATH officially launches in February 2027.' });
  // 이메일은 textContent로만 넣는다.
  assert.match(appSrc, /span\.className = 'pr-mail';\s*span\.textContent = email;/);
  assert.equal(/innerHTML|insertAdjacentHTML|document\.write/.test(appSrc), false);
});

test('index.html 짜임: 자산, CSP, 방문 집계 제외, main, 폼 칸', () => {
  for (const f of ['assets/SUIT.woff2', 'assets/InterTight.woff2', 'assets/hero.webp', 'assets/og.jpg', 'og.html', 'README.md']) {
    assert.ok(fs.existsSync(path.join(DIR, f)), `${f} 없음`);
  }
  assert.ok(fs.statSync(path.join(DIR, 'assets/hero.webp')).size > 10000);
  assert.ok(fs.statSync(path.join(DIR, 'assets/og.jpg')).size > 10000);
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/reserve\/path\/assets\/og\.jpg"/);
  assert.match(html, /<meta name="synk-visit-scope" content="excluded">/);
  assert.ok(html.includes(`content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://docs.google.com; form-action https://docs.google.com; object-src 'none'; base-uri 'none'"`));
  assert.match(html, /<main id="main">/);
  assert.match(html, /<link rel="icon" href="assets\/brand\/favicon\.svg"/);
  assert.match(html, /id="live"[^>]*aria-live="polite"|aria-live="polite"[^>]*id="live"/);
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/.test(html), false, '인라인 스크립트 없음');
  assert.equal(/\sstyle="/.test(html), false, '인라인 style 없음');
  assert.match(html, /<img class="pr-hero-img" src="assets\/hero\.webp" width="1920" height="1080"/);
  assert.match(css, /\.pr-hero-img\s*\{[^}]*object-position: 72% 28%/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /background: var\(--paper\)/);
  assert.match(css, /--paper: #ffffff/);
  assert.match(css, /--ink: #0a0a0a/);
  assert.match(html, /<div class="pr-lang" role="group"[^>]*>\s*<button type="button" data-lang="ko" aria-pressed="true"[^>]*>한국어<\/button>\s*<button type="button" data-lang="en" aria-pressed="false"[^>]*>English<\/button>/);
  assert.match(html, /<a class="pr-navvr" href="\/path\/vr\/"/);
  assert.match(html, /<input type="checkbox" name="interest" value="study" checked>/);
  assert.match(html, /<input type="checkbox" name="interest" value="job" checked>/);
  assert.match(html, /<input id="f-email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="254"/);
  assert.match(html, /<a href="https:\/\/synk\.im\/privacy\/#website-contact" target="_blank" rel="noopener"/);
  for (const id of ['signup', 'form', 'form-title', 'f-consent', 'f-submit', 'send-error', 'done', 'done-title', 'done-body', 'share', 'again', 'share-state']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /<div id="done" class="pr-done" hidden>/);
  assert.match(html, /<h2 id="done-title" tabindex="-1"/);
  assert.match(html, /<noscript>/);
  for (const href of ['/', '/study-abroad/', '/job/', '/privacy/', '/terms/', 'mailto:hello@synk.im', '/path/app/']) assert.ok(html.includes(`href="${href}"`), href);
  assert.ok(html.includes('&copy; 2026 SYNK'));
  // 다른 폴더를 부르지 않는다.
  for (const f of ['index.html', 'style.css', 'app.mjs', 'og.html']) assert.equal(/\.\.\/|synk-reserve/.test(read(f)), false, `${f}가 폴더 밖을 부른다`);
});

test('og.html: 1200x630 카드에 세 줄', () => {
  const og = read('og.html');
  assert.match(og, /width: 1200px; height: 630px/);
  assert.ok(og.includes("url('assets/SUIT.woff2')"));
  assert.ok(og.includes('src="assets/hero.webp"'));
  for (const s of ['2027년 2월 정식 출시', 'SYNK PATH 사전예약', '한국 유학, 실사 VR 일터 체험, 취업 연계']) assert.ok(og.includes(s), s);
});

test('교차 검수 회귀: aria-invalid 정리, 공유 상태 언어 전환, 대비 테두리, 영문 링크', () => {
  assert.match(appSrc, /form\.querySelectorAll\('\[aria-invalid\]'\)/);
  assert.match(appSrc, /shareOut\.dataset\.mode === 'copied'/);
  assert.match(appSrc, /shareOut\.dataset\.mode === 'url'/);
  assert.match(css, /--input-border:\s*rgba\(10,\s*10,\s*10,\s*0\.36\)/);
  assert.equal(ko.shareText.includes('출시합니다'), false);
  assert.equal(ko.shareText.includes('있어요'), false);
  assert.match(html, /data-href-en="\/en\/study-abroad\/"/);
  assert.match(html, /data-href-en="\/en\/job\/"/);
});

test('일곱 일터 미리 보기: 통합 로비 단추 하나와 호텔 프런트, 해외영업과 무역, 의료 코디네이터, K-뷰티 어드바이저, 카페 바리스타, IT 스타트업 오피스, 인천공항 체크인, 앱 미리 보기 칩이 있고, 안내 글이 일곱 일터를 함께 알린다', () => {
  assert.equal(ko.previewLead, '객관식 설문이 아니라 한국 일터의 말씨로 말을 거는 가상 인물을 마주 보고 음성으로 직접 응대하는 실사 VR 시뮬레이션입니다. 호텔 프런트, 서울 강남 무역 오피스, 국제진료실, 성수 K-뷰티 플래그십, 연남동 스페셜티 카페, 성수 IT 스타트업 오피스, 인천공항 제2여객터미널 체크인까지 7개 일터 실사 VR이 지금 열려 있습니다.');
  assert.equal(en.previewLead, 'Skip multiple-choice quizzes. Come face to face with virtual characters who speak the way people do at Korean workplaces, and answer out loud in Korean. Seven Korean workplaces are open now: a hotel front desk, an export trade office, an international medical clinic, a Seongsu K-Beauty flagship store, a Yeonnam specialty cafe, a Seongsu IT startup office, and an Incheon Airport check-in counter.');
  assert.match(html, /<p class="pr-preview-lead" data-t="previewLead">객관식 설문이 아니라 [^<]*인천공항 제2여객터미널 체크인까지 7개 일터 실사 VR이 지금 열려 있습니다\.<\/p>/);
  assert.equal(ko.previewCta, '일터 실사 VR 로비 열기');
  assert.equal(en.previewCta, 'Explore all live VR shifts');
  assert.equal('previewTradeCta' in ko, false, '옛 두 직무 단추 키는 없앴다');
  const open = html.indexOf('<div class="pr-preview-actions">');
  const actions = html.slice(open, html.indexOf('</nav>', open));
  const cta = /<a class="pr-cta" href="([^"]+)" data-href-ko="([^"]+)" data-href-en="([^"]+)" data-t="previewCta">([^<]+)<\/a>/.exec(actions);
  assert.ok(cta, '주 단추가 통합 로비로 간다');
  assert.deepEqual(cta.slice(1), ['/path/vr/', '/path/vr/', '/path/vr/?lang=en', '일터 실사 VR 로비 열기']);
  assert.ok(actions.indexOf('pr-cta') < actions.indexOf('pr-jobchips'), '칩은 주 단추 아래');
  const chips = [...actions.matchAll(/<a class="(pr-jobchip[^"]*)" href="([^"]+)"[^>]*data-t="([^"]+)">([^<]+)<\/a>/g)].map((m) => ({ cls: m[1], href: m[2], key: m[3], text: m[4] }));
  assert.deepEqual(chips.map((c) => [c.href, c.key, c.text]), [
    ['/path/workday/', 'previewHotelChip', '호텔 프런트'],
    ['/path/trade/', 'previewTradeChip', '해외영업과 무역'],
    ['/path/medical/', 'previewMedicalChip', '의료 코디네이터'],
    ['/path/kbeauty/', 'previewKbeautyChip', 'K-뷰티 어드바이저'],
    ['/path/cafe/', 'previewCafeChip', '카페 바리스타'],
    ['/path/startup/', 'previewStartupChip', 'IT 스타트업 오피스'],
    ['/path/airport/', 'previewAirportChip', '인천공항 체크인'],
    ['/path/app/', 'previewAppLink', 'PATH 앱 미리 보기']
  ]);
  assert.deepEqual([en.previewHotelChip, en.previewTradeChip, en.previewMedicalChip, en.previewKbeautyChip, en.previewCafeChip, en.previewStartupChip, en.previewAirportChip], ['Hotel Front Desk', 'Export Trade', 'Medical Coordinator', 'K-Beauty Advisor', 'Cafe Barista', 'IT Startup Office', 'Incheon Check-in']);
  // 영어 화면에서는 VR 체험 링크에 ?lang=en을 붙여 같은 언어로 이어진다.
  for (const href of ['/path/workday/', '/path/trade/', '/path/medical/', '/path/kbeauty/', '/path/cafe/', '/path/startup/', '/path/airport/']) assert.ok(actions.includes(`href="${href}" data-href-ko="${href}" data-href-en="${href}?lang=en"`), href);
  assert.match(actions, /<nav class="pr-jobchips" data-t-attr="aria-label:previewJobsLabel" aria-label="일터 바로 가기">/);
  for (const l of [cta[4], ...chips.map((c) => c.text)]) for (const bad of BANNED) assert.equal(l.includes(bad), false, `「${l}」에 「${bad}」`);
  // 칩은 감겨 내려가고, 390px 휴대폰에서는 두 개씩 두 줄로 놓인다. 44px 누름 영역.
  assert.match(css, /\.pr-preview-actions \{ display: flex; flex-wrap: wrap;/);
  assert.match(css, /\.pr-preview-actions \.pr-cta \{ flex: 0 1 auto; max-width: 100%; white-space: normal;/);
  assert.match(css, /\.pr-jobchips \{ display: flex; flex-wrap: wrap; gap: 8px; flex: 1 1 100%; min-width: 0; \}/);
  const chip = /\n\.pr-jobchip \{([^}]*)\}/.exec(css)[1];
  assert.match(chip, /min-height: 44px;/);
  const narrow = css.slice(css.indexOf('@media (max-width: 720px)'));
  assert.match(narrow, /\.pr-preview-actions \.pr-cta \{ flex: 1 1 100%; \}/);
  assert.match(narrow, /\.pr-jobchip \{ flex: 1 1 calc\(50% - 4px\);[^}]*white-space: normal;/);
  // 칩 글자 대비: 흰 바탕과 아이보리 바탕 위 먹색 글자가 4.5:1을 넘는다.
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const fg = hex(/color: (#[0-9a-f]{6});/.exec(chip)[1]);
  for (const bg of [hex(/background: (#[0-9a-f]{6});/.exec(chip)[1]), hex('#ffffff')]) assert.ok(ratio(fg, bg) >= 4.5, `칩 대비 ${ratio(fg, bg).toFixed(2)}`);
});

test('머리줄 실사 VR 링크는 통합 로비(/path/vr/)로 가고, 영어 화면에서는 ?lang=en으로 이어진다', () => {
  const m = /<a class="pr-navvr" href="([^"]+)" data-href-ko="([^"]+)" data-href-en="([^"]+)" data-t="navVr">([^<]+)<\/a>/.exec(html);
  assert.ok(m);
  assert.deepEqual(m.slice(1), ['/path/vr/', '/path/vr/', '/path/vr/?lang=en', ko.navVr]);
  assert.equal(/href="\/path\/workday\/" data-t="navVr"/.test(html), false);
  // app.mjs가 data-href-en 링크를 언어에 맞춰 바꾼다.
  assert.match(appSrc, /querySelectorAll\('\[data-href-en\]'\)/);
});
