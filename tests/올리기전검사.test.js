'use strict';
// 올리기 전 검사(10-21)의 판단 부분 — 게시글 규칙, 준비.json 읽기, 끝 화면·정지 셈, 글자 인식 결과의 안전 영역 — 을 본다.
// 영상·글자 인식·네트워크는 부르지 않는다. 임시 폴더의 가짜 편 폴더만 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 규칙 = require('../tools/lib/게시글규칙.js');
const 묶음 = require('../tools/lib/게시묶음.js');
const 정지 = require('../tools/정지구간.js');
const 검사 = require('../tools/올리기전검사.js');

const codes = (list) => list.map((f) => `${f.level}:${f.code}`);

test('첫 125자 안의 해시태그·링크·인사는 고칠 것, 뒤쪽은 괜찮다', () => {
  const long = '42초짜리 쇼츠를 재 보니, 24초가 멈춰 있었어요. ' + '가'.repeat(120);
  assert.deepEqual(codes(규칙.checkPlate({ caption: `${long}\n#쇼츠만들기 https://synk.im/builds/` }, { brand: 'yuhobuilds', language: 'ko', platform: 'instagram' })), []);
  const bad = 규칙.checkPlate({ caption: '#AI활용 오늘의 팁 synk.im/brief/ 를 보세요' }, { brand: 'synkbrief', language: 'ko', platform: 'instagram' });
  assert.ok(codes(bad).includes('고칠 것:first125-hashtag'));
  assert.ok(codes(bad).includes('고칠 것:first125-link'));
  assert.ok(codes(bad).includes('고칠 것:relative-date'), '「오늘」');
  assert.ok(codes(규칙.checkPlate({ caption: '안녕하세요! 오늘은…' }, { brand: 'synkbrief', language: 'ko', platform: 'instagram' })).includes('고칠 것:first125-greeting'));
});

test('페이스북 본문에는 우리 주소를 두고, 다른 사이트 주소는 12월 12일 편부터 막는다', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-url-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tools'));
  const mkt = path.join(root, 'docs', '마케팅');
  fs.mkdirSync(mkt, { recursive: true });
  fs.writeFileSync(path.join(mkt, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-facebook': { platform: 'facebook' } } }));
  const url = 'https://example.com/brief/', own = 'synk.im/reserve/?from=lab-facebook';
  const caption = '가'.repeat(130) + '\n' + url;
  const opts = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipVisualDiversity: true, skipResourcePdf: true, skipMusicAuto: true };
  for (const [name, extra, expected] of [
    ['LAB_기준일_20261212', {}, 규칙.FIX],
    ['LAB_이전_20261211', {}, 규칙.LOOK],
    ['LAB_예외_20261213', { 외부링크판단: '신청 주소를 본문에 남긴다' }, 규칙.LOOK],
    ['LAB_슬롯기준', {}, 규칙.FIX],
  ]) {
    const dir = 편만들기(root, name, {
      브랜드: 'LAB', 슬롯: '2026-12-13', ...extra,
      판: [{ 계정: 'lab-facebook', 파일: '게시/01/video.mp4', 시각: '2026-12-13T14:00:00+09:00', 게시글: '게시/01/캡션.txt' }],
    }, { '게시/01/캡션.txt': caption });
    const { findings } = await 검사.run(dir, opts);
    const hits = findings.filter((f) => f.code === 'fb-external-url');
    assert.deepEqual(hits.map((f) => f.level), [expected], name);
    assert.ok(hits[0].message.includes(url));
  }
  // 우리 주소: 본문에 있으면 지나고, 12월 23일 편 폴더부터 첫 댓글 파일에만 있거나, 본문에 우리 주소 없이 링크를 첫 댓글로 미루면 막는다. 그 전에 만든 편은 그대로 둔다.
  const 긴글 = '가'.repeat(130), 물음 = 'Танд ямар солонгос нэр гарсан бэ?', 시험 = 'https://synk.im/korean/topik-mock/?from=lab-facebook';
  for (const [name, body, comment, expected] of [
    ['LAB_본문주소_20261223', `${긴글}\n📣 Урьдчилан бүртгүүлэх: ${own}`, 물음, []],
    ['LAB_본문과댓글_20261223', `${긴글}\n${own}`, `${물음}\n${own}`, []],
    ['LAB_물음만_20261223', 긴글, 물음, []],
    ['LAB_댓글에만_20261223', 긴글, `${물음}\n${own}`, ['고칠 것:fb-link-in-comment']],
    ['LAB_하나는댓글에만_20261223', `${긴글}\n${시험}`, `${own}\n${시험}`, ['고칠 것:fb-link-in-comment']],
    ['LAB_댓글약속_20261223', `${긴글}\n📣 Урьдчилан бүртгүүлэх линк эхний сэтгэгдэлд бий 👇`, 물음, ['고칠 것:fb-link-in-comment']],
    ['LAB_먼저만든편_20261222', 긴글, `${물음}\n${own}`, []],
    ['LAB_댓글자리가폴더_20261223', 긴글, null, []],
  ]) {
    const dir = 편만들기(root, name, {
      브랜드: 'LAB', 슬롯: '2026-12-25',
      판: [{ 계정: 'lab-facebook', 파일: '게시/01/video.mp4', 시각: '2026-12-25T21:00:00+09:00', 게시글: '게시/01/캡션.txt', 첫댓글: comment === null ? '게시/01' : '게시/01/첫댓글.txt' }],
    }, { '게시/01/캡션.txt': body, ...(comment === null ? {} : { '게시/01/첫댓글.txt': comment }) });
    const { findings } = await 검사.run(dir, opts);
    assert.deepEqual(codes(findings.filter((f) => /^fb-/.test(f.code))), expected, name);
  }
  // 우리 주소처럼 생긴 남의 주소는 남의 것으로, 조사가 붙은 우리 주소는 우리 것으로 본다. 「첫 댓글을 남겨 주세요」는 링크 약속이 아니다.
  const 새편 = { platform: 'facebook', dateYmd: '20261223' }, 걸림 = (글) => codes(규칙.checkPlate({ caption: `${긴글}\n${글}` }, 새편)).filter((c) => /fb-/.test(c));
  for (const 남 of ['https://notsynk.im/a', 'https://synk.im.example.com/a', 'https://example.com/?u=synk.im', 'https://synk.im:443@example.com/a', 'synk.im.info/a', 'synk.im.한국/a', 'synk.im-shop.info']) assert.deepEqual(걸림(남), ['고칠 것:fb-external-url'], 남);
  for (const 우리 of ['https://synk.im/korean/topik-mock/?from=lab-facebook', 'www.synk.im/name', 'synk.im/name', 'synk.im-ээр орно уу', 'Дэлгэрэнгүйг synk.im-ээс.', 'synk.im에서 봐요', ...['', '.', '!', '~', ':', ';', '…', '👇'].map((끝) => `https://synk.im에서${끝}`), '“https://synk.im”', '첫 댓글을 남겨 주세요', `본문 링크를 확인하고 첫 번째 댓글에 정답을 남겨 주세요.\n${own}`]) assert.deepEqual(걸림(우리), [], 우리);
  for (const 약속 of ['Бүртгэлийн холбоос эхний сэтгэгдэлд бий 👇', 'Линкийг эхний сэтгэгдлээс аваарай', '링크는 첫 댓글에 있어요', '링크는 첫 번째 댓글에 있어요', '링크는\n첫 댓글에 있어요', '첫 댓글에 링크를 남겼어요', 'Link to the U.S. visa guide in the first comment', '링크는 첫 댓글에 있어요. 문의 help@synk.im']) assert.deepEqual(걸림(약속), ['고칠 것:fb-link-in-comment'], 약속);
  assert.deepEqual(codes(규칙.checkPlate({ caption: 긴글, firstComment: '자세한 내용은 synk.im에서.' }, 새편)), ['고칠 것:fb-link-in-comment']);
  // 본문과 첫 댓글의 같은 쪽은 www · 꼬리표(from) · 뒤에 붙은 조사나 따옴표가 달라도 같은 주소로 본다.
  for (const firstComment of ['“https://www.synk.im/name/”', 'synk.im/name?from=lab-mn']) assert.deepEqual(codes(규칙.checkPlate({ caption: `${긴글}\nsynk.im/name-ээр орно уу`, firstComment }, 새편)), [], firstComment);
  const ctx = { platform: 'facebook', dateYmd: '20261212' };
  assert.deepEqual(codes(규칙.checkPlate({ caption: '본문', firstComment: url }, ctx)), []);
  assert.deepEqual(codes(규칙.checkPlate({ caption }, { ...ctx, platform: 'instagram' })), []);
  assert.ok(codes(규칙.checkPlate({ caption: url }, { ...ctx, allowFbExternalUrl: true })).includes('고칠 것:first125-link'));
});

test('몽골 네 계정의 본문에는 그 계정의 사전예약 주소가 있어야 한다 — 12월 23일 편부터 2027년 2월 출시까지', async (t) => {
  const 긴글 = '가'.repeat(130), 줄 = (key) => `📣 SYNK 2027 оны 2-р сард албан ёсоор нээгдэнэ. Урьдчилан бүртгүүлэх: synk.im/reserve/?from=${key}`;
  const 걸림 = (caption, ctx, 더 = {}) => codes(규칙.checkPlate({ title: '제목', caption, ...더 }, { dateYmd: '20261223', time: '2026-12-26T21:00:00+09:00', ...ctx })).filter((c) => /reserve-line/.test(c));
  for (const platform of ['instagram', 'facebook', 'youtube', 'tiktok']) {
    const account = `lab-${platform}`, ctx = { account, platform };
    // 틱톡 이야기 편은 문장을 줄여 쓴다. 문장이 달라도 주소와 꼬리표가 맞으면 지나간다.
    for (const 맞음 of [`${줄(account)}\n#солонгосхэл`, `📣 SYNK 2027 оны 2-р сард нээгдэнэ: synk.im/reserve/?from=${account}`, `Https://www.synk.im/reserve?utm_source=a&from=${account}❤️`, `«synk.im/reserve/?from=${account}»`, `(synk.im/reserve/?from=${account})에서 봐요`])
      assert.deepEqual(걸림(`${긴글}\n${맞음}`, ctx), [], `${account} ${맞음}`);
    for (const 틀림 of ['', 줄('lab-mn'), 줄('lab-uz-instagram'), 줄(`${account}2`), 줄(`${account}-аар орно уу`), 줄(`${account}에서`), '📣 synk.im/reserve/', `synk.im/korean/topik-mock/?from=${account}`, `https://synk.im.example.com/reserve/?from=${account}`])
      assert.deepEqual(걸림(`${긴글}\n${틀림}`, ctx), ['고칠 것:reserve-line'], `${account} ${틀림}`);
    assert.deepEqual(걸림(긴글, ctx, { firstComment: 줄(account) }), ['고칠 것:reserve-line'], `${account} 첫 댓글에만`);
    assert.deepEqual(걸림('', ctx), [], '글이 없으면 no-caption 하나로 알린다');
  }
  // 다른 나라 계정과 12월 22일까지 만든 편은 보지 않는다. 출시하는 달에는 알리기만 하고 그다음 달부터는 보지 않는다.
  const 틱톡 = { account: 'lab-tiktok', platform: 'tiktok' };
  assert.deepEqual(걸림(긴글, { account: 'lab-uz-instagram', platform: 'instagram' }), []);
  for (const [ctx, expected] of [
    [{ dateYmd: '20261222' }, []], [{ dateYmd: null }, ['고칠 것:reserve-line']],
    // 시간대까지 갖춘 온전한 시각이 아니면 언제 올릴지 모르는 판으로 보고 막는다.
    ...[undefined, '', '미정', '202701', '2027-3-10', '2027-03-05', '2027-03-05 (미정)', '2027-03-05T21:00:00+09:00 (미정)', '2027-13-01T21:00:00+09:00', '2027-02-30T21:00:00+09:00', '2027-03-05T99:00:00+09:00']
      .map((time) => [{ time }, ['고칠 것:reserve-line']]),
    [{ time: '2027-01-31T21:00:00+09:00' }, ['고칠 것:reserve-line']], [{ time: '2027-01-31T15:00:00Z' }, ['확인할 것:reserve-line']],
    [{ time: '2027-02-28T21:00:00+09:00' }, ['확인할 것:reserve-line']], [{ time: '2027-03-01T13:00:00+09:00' }, []],
  ]) assert.deepEqual(걸림(긴글, { ...틱톡, ...ctx }), expected, JSON.stringify(ctx));

  // 편 폴더째 돌려도 빠진 판만 짚고, 판의 시각까지 넘어간다.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reserve-line-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tools'));
  fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-instagram': { platform: 'instagram' }, 'lab-tiktok': { platform: 'tiktok' } } }));
  const opts = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipVisualDiversity: true, skipResourcePdf: true, skipMusicAuto: true };
  for (const [name, 시각, expected] of [
    ['LAB_사전예약_20261223', '2026-12-25T21:00:00+09:00', ['고칠 것:lab-tiktok 캡션']], ['LAB_먼저만든편_20261222', '2026-12-25T21:00:00+09:00', []],
    ['LAB_여는달_20270201', '2027-02-05T21:00:00+09:00', ['확인할 것:lab-tiktok 캡션']], ['LAB_연뒤_20270301', '2027-03-05T21:00:00+09:00', []],
  ]) {
    const dir = 편만들기(root, name, {
      브랜드: 'LAB', 슬롯: 시각.slice(0, 10),
      판: ['instagram', 'tiktok'].map((p) => ({ 계정: `lab-${p}`, 파일: '게시/01/video.mp4', 시각, 게시글: `게시/01/${p}.txt` })),
    }, { '게시/01/instagram.txt': `${긴글}\n${줄('lab-instagram')}`, '게시/01/tiktok.txt': 긴글 });
    const { findings } = await 검사.run(dir, opts);
    assert.deepEqual(findings.filter((f) => f.code === 'reserve-line').map((f) => `${f.level}:${f.where}`), expected, name);
  }
});

test('인스타 해시태그는 캡션과 첫 댓글을 합쳐 다섯까지, 숫자만인 #5는 해시태그가 아니다', () => {
  const ok = 규칙.checkPlate({ caption: '훅 문장\n\n#가 #나 #다', firstComment: '질문? #라 #마' }, { brand: 'yuhobuilds', language: 'ko', platform: 'instagram' });
  assert.ok(!codes(ok).includes('고칠 것:hashtag-count'));
  const over = 규칙.checkPlate({ caption: '훅 문장\n\n#가 #나 #다 #바', firstComment: '#라 #마' }, { brand: 'yuhobuilds', language: 'ko', platform: 'instagram' });
  assert.ok(codes(over).includes('고칠 것:hashtag-count'));
  assert.deepEqual(규칙.hashtags('IDIOM QUIZ #5 · C# · #learnkorean'), ['#learnkorean']);
  assert.deepEqual(규칙.hashtags('#잡음제거 https://synk.im/prompts/#isolate-voice-from-noise #AI활용'), ['#잡음제거', '#AI활용']);
  // 주소 뒤 구분 글자 다음의 #과 마침표가 든 해시태그는 진짜 해시태그다. 주소에 붙은 #조각만 뺀다.
  assert.deepEqual(규칙.hashtags('https://synk.im/x/,#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('https://synk.im/x/!#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('https://synk.im/x/.#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('https://synk.im/x/👉#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('https://synk.im/x/1\uFE0F\u20E3#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('synk.im/x/1\uFE0F\u20E3#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('https://synk.im/x/\u2139\uFE0F#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('《https://synk.im/x/》#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('https://synk.im/x/#조각!#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('(https://synk.im/x/#조각)#태그'), ['#태그']);
  assert.deepEqual(규칙.hashtags('#学习，网址：https://synk.im/#a'), ['#学习']);
  assert.deepEqual(규칙.hashtags('#태그(https://synk.im/#a)'), ['#태그']);
  assert.deepEqual(규칙.hashtags('https://synk.im/#a,https://synk.im/#b'), []);
  assert.deepEqual(규칙.hashtags('#one.community'), ['#one']);
  assert.deepEqual(규칙.hashtags('#AI.app'), ['#AI']);
  assert.deepEqual(규칙.hashtags('#생활AI.app/#태그'), ['#생활AI', '#태그']);
  assert.deepEqual(규칙.hashtags('#한국synk.im/#태그'), ['#한국synk', '#태그']);
  assert.deepEqual(규칙.hashtags('#생활AI.app#태그'), ['#생활AI']);
  assert.equal(규칙.hashtags('#हिन्दीAI.app/#태그').length, 2);
  assert.equal(규칙.hashtags('#မြန်မာsynk.im/#태그').length, 2);
  assert.equal(규칙.hashtags('#हिन्दीभारतAI.app/#태그').length, 2);
  assert.equal(규칙.hashtags('#ශ්\u200Dරීලංකාsynk.im/#태그').length, 2);
  assert.equal(규칙.hashtags('#می\u200CخواهمAI.app/#태그').length, 2);
  assert.deepEqual(규칙.hashtags('synk.im#태그'), []);
  assert.deepEqual(규칙.hashtags('주소: synk.im/#a synk.im:3000/#b example.ai/#c'), []);
  assert.deepEqual(규칙.hashtags('synk.im/prompts/#isolate-voice-from-noise #태그'), ['#태그']);
});

test('유튜브 제목은 100자·꺾쇠 금지, 설명은 5,000바이트', () => {
  const r = 규칙.checkPlate({ title: '<b>제목</b>', caption: '설명 첫 줄' }, { brand: 'synkbrief', language: 'ko', platform: 'youtube' });
  assert.ok(codes(r).includes('고칠 것:title-angle'));
  assert.ok(codes(규칙.checkPlate({ title: 'ㄱ'.repeat(101), caption: 'x' }, { brand: 'synkbrief', language: 'ko', platform: 'youtube' })).includes('고칠 것:title-length'));
  assert.ok(codes(규칙.checkPlate({ title: '제목', caption: '가'.repeat(1700) }, { brand: 'synkbrief', language: 'ko', platform: 'youtube' })).includes('고칠 것:description-length'));
  assert.ok(codes(규칙.checkPlate({ caption: '설명' }, { brand: 'synkbrief', language: 'ko', platform: 'youtube' })).includes('고칠 것:no-title'));
});

test('상대 날짜는 그 판의 언어로 본다 — LAB 외국어판의 한국어 낱말은 교재 내용이라 넘긴다', () => {
  const en = 규칙.checkText('Learn this today: 오늘 날씨가 좋아요', { where: '설명', brand: 'LAB', language: 'en', platform: 'youtube' });
  assert.deepEqual(en.map((f) => f.message.match(/「(.+?)」/)[1]), ['today']);
  const mn = 규칙.checkText('Өнөөдөр 3 хэлц үг · 내일 봐요', { where: '캡션', brand: 'LAB', language: 'mn', platform: 'instagram' });
  assert.deepEqual(mn.map((f) => f.code), ['relative-date']);
  assert.match(mn[0].message, /өнөөдөр/);
  assert.deepEqual(규칙.checkText('10월 23일 21시에 공개', { where: '캡션', brand: 'synkbrief', language: 'ko', platform: 'instagram' }), []);
});

test('상대 날짜 — 나라 판본의 말(21개 언어)과 꼬리 붙은 언어 코드(11-11: 「화날때」 판본 고정 댓글의 esta semana · 今週가 그냥 지나갔다)', () => {
  const hit = (text, language) => 규칙.checkText(text, { where: '고정 댓글', brand: 'LAB', language, platform: 'youtube' })
    .filter((f) => f.code === 'relative-date').map((f) => f.message.match(/「(.+?)」/)[1]);
  // 실제로 걸린 줄들
  assert.deepEqual(hit('¿Cuál de las cuatro usaste esta semana? 짜증 나 · 열받아 👇', 'es'), ['esta semana']);
  assert.deepEqual(hit('Qual das quatro você mais precisou essa semana?', 'pt-BR'), ['essa semana'], '언어 코드는 앞 토막으로(pt-BR → pt)');
  assert.deepEqual(hit('Alin sa apat ang nagamit mo ngayong linggo?', 'fil'), ['ngayong linggo']);
  assert.deepEqual(hit('今週いちばん使ったのはどれ？', 'ja'), ['今週']);
  assert.deepEqual(hit('สัปดาห์นี้คุณใช้คำไหน', 'th'), ['สัปดาห์นี้']);
  assert.deepEqual(hit('इस हफ़्ते आपने कौन सा बोला?', 'hi'), ['इस हफ़्ते']);
  assert.deepEqual(hit('На этой неделе какое слово?', 'ru'), ['на этой неделе']);
  assert.deepEqual(hit('Minggu ini kamu pakai yang mana?', 'id'), ['minggu ini']);
  assert.deepEqual(hit('Tuần này bạn dùng câu nào?', 'vi'), ['tuần này']);
  // 한자는 간체 · 번체 계정 둘 다(zh-Hans · zh-Hant → zh), 번체 꼴도 무늬에 있다
  assert.deepEqual(hit('今天学一句', 'zh-Hans'), ['今天']);
  assert.deepEqual(hit('這週你最需要哪一句？', 'zh-Hant'), ['這週']);
  // 입말 꼴(11-14 판본 회차 — 「화날때」 대만판 這禮拜 · 말레이시아판 minggu ni가 그냥 지나갔다)
  assert.deepEqual(hit('這禮拜你最需要哪一句？', 'zh-Hant'), ['這禮拜']);
  assert.deepEqual(hit('Yang mana paling korang perlukan minggu ni?', 'ms'), ['minggu ni']);
  assert.deepEqual(hit('Antara empat ni, yang mana paling korang perlukan?', 'ms'), [], '「empat ni」(이 넷)는 날짜가 아니다');
  // 잘못 잡지 않을 것 — 낱말 속 · 다른 뜻 · 다른 언어의 낱말 · 교재로 든 한국어
  assert.deepEqual(hit('¿El vecino pone música a las 3 de la mañana? Un hoyo en la calle', 'es'), [], 'mañana(아침) · hoyo 속 hoy');
  assert.deepEqual(hit('आज़ादी और आजकल', 'hi'), [], '낱말 속 आज');
  assert.deepEqual(hit('Bukas ang tindahan ngayon', 'fil'), [], 'bukas(열린) · ngayon(지금)은 넣지 않았다');
  assert.deepEqual(hit('かんこくごを べんきょうしよう · きょうしつで', 'ja'), [], '가나 꼴은 넣지 않았다(べんきょう · きょうしつ 속 きょう)');
  assert.deepEqual(hit('Xayrli kecha! 안녕히 주무세요', 'uz'), [], 'kecha(밤)는 넣지 않았다');
  assert.deepEqual(hit('Эртең менен эмне дейсиң? Завтрак', 'ky'), [], 'эртең менен(아침에)');
  assert.deepEqual(hit('Завтрак в 8 · таңертең', 'ru'), [], '낱말 속(завтрак 속 завтра)');
  assert.deepEqual(hit('today is fine · 오늘 날씨가 좋아요', 'es'), [], '그 판의 언어만 본다');
  assert.deepEqual(hit('¿Cuál de las cuatro usarías más?', 'es'), []);
  // 둘째 무늬(11-11 P3-2) — 다른 뜻도 흔한 낱말은 「확인할 것」으로만 보인다(고칠 것이 아니라 판본을 돌림에서 빼지 않는다). hoy en día(요즘)는 날짜가 아니다
  const maybe = (text, language) => 규칙.checkText(text, { where: '고정 댓글', brand: 'LAB', language, platform: 'youtube' }).map((f) => `${f.level}:${f.code}:${f.message.match(/「(.+?)」/)[1]}`);
  assert.deepEqual(maybe('Mañana subimos otro', 'es'), ['확인할 것:relative-date-maybe:mañana']);
  assert.deepEqual(maybe('¿Música a todo volumen a las 3 de la mañana? Por la mañana no.', 'es'), [], '아침(de la · por la mañana)은 날짜가 아니다');
  assert.deepEqual(maybe('Nos vemos mañana por la mañana', 'es'), ['확인할 것:relative-date-maybe:mañana'], '앞의 mañana(내일)는 남는다');
  assert.deepEqual(maybe('Bukas ulit! Ngayon na', 'fil'), ['확인할 것:relative-date-maybe:bukas·ngayon']);
  assert.deepEqual(maybe('きょうも いっしょに べんきょう', 'ja'), ['확인할 것:relative-date-maybe:きょう']);
  assert.deepEqual(maybe('Hoy en día todos dicen 대박', 'es'), [], 'hoy en día(요즘)');
  assert.deepEqual(maybe('¿Qué dijiste hoy?', 'es'), ['고칠 것:relative-date:hoy']);
  assert.deepEqual(maybe('Xayrli kecha', 'uz'), ['확인할 것:relative-date-maybe:kecha']);
});

test('내부 번호·만든 도구 이름·LAB의 AI 이름', () => {
  const r = 규칙.checkText('v6 판은 Typecast 목소리 · docs/마케팅/a.md 참고 · 장부 S17', { where: '캡션', brand: 'synkbrief', language: 'ko', platform: 'instagram' });
  assert.deepEqual(codes(r).sort(), ['고칠 것:internal-code', '고칠 것:internal-code', '고칠 것:internal-code', '고칠 것:maker-tool', '확인할 것:internal-code-maybe'].sort());
  assert.deepEqual(규칙.checkText('ChatGPT 대화 잠그는 법', { where: '캡션', brand: 'synkbrief', language: 'ko', platform: 'instagram' }), []);
  assert.deepEqual(codes(규칙.checkText('ChatGPT로 공부해요', { where: '캡션', brand: 'LAB', language: 'ko', platform: 'instagram' })), ['고칠 것:ai-name']);
  assert.deepEqual(규칙.checkText('ffmpeg -i 내영상.mp4 로 잽니다', { where: '캡션', brand: 'yuhobuilds', language: 'ko', platform: 'instagram' }), [], '따라 하는 법의 파일 이름은 둔다');
  const blog = 규칙.checkText('Remotion으로 만든 과정 · tools/정지구간.js', { where: '블로그', brand: 'yuhobuilds', language: 'ko', platform: 'blog', article: true });
  assert.deepEqual(codes(blog).sort(), ['확인할 것:internal-code', '확인할 것:maker-tool']);
});

test('숫자 대조: 조사가 붙은 단위, 한국어 숫자말, 옛 숫자를 찾는다', () => {
  assert.deepEqual(규칙.numbers('가로 270픽셀로 줄이고 24초가 2.5초(6%)가 됐어요'), ['270px', '24초', '2.5초', '6%']);
  assert.deepEqual(규칙.spelledNumbers('사십이 초 쇼츠를 재 보니, 이십사 초가 · 이 점 오 초 · 육 퍼센트'), ['42초', '24초', '2.5초', '6%']);
  assert.equal(규칙.sinoToNumber('천이백삼십사'), 1234);
  const found = 규칙.compareNumbers([{ name: '블로그 티스토리.md', text: '24초가 2초(5%)가 됐습니다. 기준은 15%.' }], ['24초 → 2.5초(6%), 기준 15% 이하']);
  assert.equal(found.length, 1);
  assert.match(found[0].message, /2초 · 5%/);
  assert.equal(found[0].level, '확인할 것');
});

function 편만들기(root, name, prep, files = {}) {
  const dir = path.join(root, 'docs', '마케팅', name);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep));
  return dir;
}

test('준비.json 판을 한 모양으로 — 원고.json 판, md 코드 블록 판, 사본만 적힌 판의 원본 짐작, 편 머리의 AI·아동용·언어', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-'));
  fs.mkdirSync(path.join(root, 'tools'));
  try {
    fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
      'lab-youtube': { platform: 'youtube', madeForKids: false }, 'lab-instagram': { platform: 'instagram' },
      'yuhobuilds-instagram': { platform: 'instagram' }, 'yuhobuilds-youtube': { platform: 'youtube' }, 'shift-tistory': { platform: 'tistory' } } }));
    const lab = 편만들기(root, 'LAB_시험', { 브랜드: 'LAB', 슬롯: '2026-10-23', 판: [
      { 계정: 'lab-youtube', 파일: '게시/01-youtube-en/video.mp4', 게시글: '게시/01-youtube-en/게시문안.txt' },
      { 계정: 'lab-instagram', 파일: '게시/02-mn/upload_10MB.mp4', 원본: '게시/02-mn/video.mp4', 게시글: '게시/02-mn/캡션_mn.txt' },
    ] }, {
      '게시/01-youtube-en/video.mp4': 'x', '게시/01-youtube-en/원고.json': JSON.stringify({ title: 'Quiz', caption: 'Guess!', language: 'en', audioLanguage: 'ko', alteredContent: false, madeForKids: false, pinnedComment: 'Score?' }),
      '게시/01-youtube-en/게시문안.txt': '[제목]\nQuiz\n\n[설명]\nGuess!', '게시/02-mn/video.mp4': 'x', '게시/02-mn/upload_10MB.mp4': 'x',
      '게시/02-mn/원고.json': JSON.stringify({ caption: 'Таагаарай!', firstComment: 'synk.im', language: 'mn' }), '게시/02-mn/캡션_mn.txt': 'Таагаарай!',
    });
    const [yt, ig] = 묶음.plates(묶음.load(lab));
    assert.equal(yt.platform, 'youtube');
    assert.deepEqual([yt.texts.title, yt.texts.caption, yt.texts.pinnedComment, yt.language, yt.audioLanguage, yt.ai, yt.kids], ['Quiz', 'Guess!', 'Score?', 'en', 'ko', false, false]);
    assert.equal(path.basename(ig.video.path), 'video.mp4');
    assert.equal(ig.video.from, '원본');
    assert.deepEqual([ig.texts.caption, ig.texts.firstComment, ig.language, ig.ai], ['Таагаарай!', 'synk.im', 'mn', null]);

    const md = ['# 게시 묶음', '## 인스타 릴스(@yuhobuilds)', '', '**캡션**', '', '```', '훅 문장', '#가', '```', '', '**첫 댓글(질문)**', '', '```', '몇 %예요? #나', '```',
      '', '## 유튜브 쇼츠(@yuhobuilds)', '', '**제목**', '', '```', '제목입니다', '```', '', '**설명란**', '', '```', '설명입니다', '```', '', '**고정 댓글**', '', '```', '고정', '```'].join('\n');
    const yuho = 편만들기(root, 'yuhobuilds_시험', { 브랜드: 'yuhobuilds', 슬롯: '2026-10-23', 'AI 표시': '켬(내레이션 AI 음성)', 아동용: '아님', '유튜브 언어': 'ko', 판: [
      { 계정: 'yuhobuilds-instagram', 파일: 'remotion/out/a_upload.mp4', 게시글: '게시/게시글.md' },
      { 계정: 'yuhobuilds-youtube', 파일: 'remotion/out/a_final.mp4', 게시글: '게시/게시글.md' },
      { 계정: 'shift-tistory', 파일: '게시/티스토리.md' },
    ] }, { 'remotion/out/a_upload.mp4': 'x', 'remotion/out/a_final.mp4': 'x', '게시/게시글.md': md, '게시/티스토리.md': '> 메모 준비.json\n\n**제목**\n\n글 제목\n\n**본문**\n\n24초' });
    const b = 묶음.load(yuho);
    const [yi, yy, tistory] = 묶음.plates(b);
    assert.deepEqual([yi.texts.caption, yi.texts.firstComment, yi.ai, yi.language], ['훅 문장\n#가', '몇 %예요? #나', true, 'ko']);
    assert.deepEqual([path.basename(yi.video.path), yi.video.from, yi.video.reduced], ['a_final.mp4', '추정', false]);
    assert.deepEqual([yy.texts.title, yy.texts.caption, yy.texts.pinnedComment, yy.kids, yy.language], ['제목입니다', '설명입니다', '고정', false, 'ko']);
    assert.equal(tistory.blog, true);
    const [doc] = 묶음.companionTexts(b);
    assert.equal(doc.scheduled, true);
    assert.doesNotMatch(doc.text, /준비\.json/, '맨 위 메모는 올라가는 글이 아니다');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('틱톡 판(10-26) — 캡션 4,000자 · DM 약속은 고칠 것, 짝 틱톡 판이 없거나 끝 말이 DM · 고정 댓글 판과 같은 영상이면 확인할 것', () => {
  const tt = (caption) => codes(규칙.checkPlate({ caption }, { brand: 'yuhobuilds', language: 'ko', platform: 'tiktok' }));
  assert.ok(tt('훅 문장\n\n댓글에 「한줄」이라고 남겨 주시면 DM으로 보내 드려요').includes('고칠 것:tiktok-dm'));
  assert.ok(tt('훅 문장\n\n메시지로 보내 드릴게요').includes('고칠 것:tiktok-dm'));
  assert.ok(!tt('훅 문장\n\n한 줄 전문은 아래에 — 친구에게 보내 주세요').includes('고칠 것:tiktok-dm'), '친구에게 보내기는 DM 약속이 아니다');
  assert.ok(tt('가'.repeat(4001)).includes('고칠 것:caption-length'));
  assert.ok(!tt('가'.repeat(2500)).includes('고칠 것:caption-length'), '인스타 한도 2,200자보다 길어도 된다');
  // 매일 판 글 플랫폼(10-26): X는 한글 두 칸 · 주소 23칸으로 280칸, 스레드 500 · 링크드인 3,000 · 텔레그램 영상 설명 1,024자
  const len = (caption, platform) => codes(규칙.checkPlate({ caption }, { brand: 'yuhobuilds', language: 'ko', platform })).includes('고칠 것:caption-length');
  assert.deepEqual([규칙.xWeight('abc'), 규칙.xWeight('한글'), 규칙.xWeight('보기 https://synk.im/prompts')], [3, 4, 28]);
  assert.deepEqual([len('가'.repeat(140), 'x'), len('가'.repeat(141), 'x'), len('a'.repeat(280), 'x')], [false, true, false]);
  assert.deepEqual([len('가'.repeat(500), 'threads'), len('가'.repeat(501), 'threads'), len('가'.repeat(3001), 'linkedin'), len('가'.repeat(1025), 'telegram')], [false, true, true, true]);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-'));
  fs.mkdirSync(path.join(root, 'tools'));
  try {
    fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
      'yuhobuilds-instagram': { platform: 'instagram' }, 'yuhobuilds-youtube': { platform: 'youtube' }, 'yuhobuilds-tiktok': { platform: 'tiktok' },
      'lab-instagram': { platform: 'instagram' }, 'lab-facebook': { platform: 'facebook' }, 'lab-tiktok': { platform: 'tiktok' } } }));
    const files = {
      'out/ig.mp4': 'x', 'out/yt.mp4': 'x', 'out/tt.mp4': 'x',
      '게시/01-ig/원고.json': JSON.stringify({ caption: '훅', dm: { keyword: '한줄' } }),
      '게시/02-yt/원고.json': JSON.stringify({ title: '제목', caption: '설명', pinnedComment: '한 줄 전문' }),
      '게시/03-tt/원고.json': JSON.stringify({ caption: '훅 · 한 줄 전문' }),
    };
    const ig = { 계정: 'yuhobuilds-instagram', 파일: 'out/ig.mp4', 원고: '게시/01-ig/원고.json' };
    const yt = { 계정: 'yuhobuilds-youtube', 파일: 'out/yt.mp4', 원고: '게시/02-yt/원고.json' };
    const run = (name, 판, more = {}) => {
      const prep = { 브랜드: 'yuhobuilds', 슬롯: '2026-10-27', 판, ...more };
      return 검사.tiktokFindings(묶음.plates(묶음.load(편만들기(root, name, prep, files))), prep).map((f) => `${f.code}:${f.where}`);
    };
    assert.deepEqual(run('짝없음', [ig, yt]), ['tiktok-plate:yuhobuilds-instagram']);
    assert.deepEqual(run('까닭', [ig, yt], { 틱톡없음: '여러 장 편' }), []);
    assert.deepEqual(run('끝말판', [ig, yt, { 계정: 'yuhobuilds-tiktok', 파일: 'out/tt.mp4', 원고: '게시/03-tt/원고.json' }]), [], '끝 말만 바꾼 틱톡판');
    assert.deepEqual(run('인스타같음', [ig, yt, { 계정: 'yuhobuilds-tiktok', 파일: 'out/ig.mp4', 원고: '게시/03-tt/원고.json' }]), ['tiktok-ending:yuhobuilds-tiktok']);
    assert.deepEqual(run('유튜브같음', [ig, yt, { 계정: 'yuhobuilds-tiktok', 파일: 'out/yt.mp4', 원고: '게시/03-tt/원고.json' }]), ['tiktok-ending:yuhobuilds-tiktok']);
    // LAB 몽골 화면 글 편은 인스타 · 페북 · 틱톡이 같은 영상 · 같은 캡션이어도 된다(DM · 고정 댓글이 없다).
    const mn = { '게시/01-mn/video.mp4': 'x', '게시/01-mn/캡션_mn.txt': 'Таагаарай!' };
    const labPrep = (판) => ({ 브랜드: 'LAB', 슬롯: '2026-10-27', 판 });
    const labPlate = (계정) => ({ 계정, 파일: '게시/01-mn/video.mp4', 게시글: '게시/01-mn/캡션_mn.txt' });
    const labRun = (name, 판) => 검사.tiktokFindings(묶음.plates(묶음.load(편만들기(root, name, labPrep(판), mn))), labPrep(판)).map((f) => `${f.code}:${f.where}`);
    assert.deepEqual(labRun('LAB_짝없음', [labPlate('lab-instagram'), labPlate('lab-facebook')]), ['tiktok-plate:lab-instagram']);
    assert.deepEqual(labRun('LAB_짝', [labPlate('lab-instagram'), labPlate('lab-facebook'), labPlate('lab-tiktok')]), []);
    const [, , ttPlate] = 묶음.plates(묶음.load(편만들기(root, 'yuho_말', { 브랜드: 'yuhobuilds', 슬롯: '2026-10-27', 판: [ig, yt, { 계정: 'yuhobuilds-tiktok', 파일: 'out/tt.mp4', 원고: '게시/03-tt/원고.json' }] }, files)));
    assert.equal(ttPlate.language, 'ko', 'synkbrief · yuhobuilds 틱톡 판은 한국어로 본다');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('⑩ 매일 판 — 판 계정의 줄에서 빠진 계정은 확인할 것, 「빠진판」 · 「틱톡없음」 · 막힌 계정은 넘어가고, 짝 틱톡이 매일 판이면 ⑨는 말하지 않는다', () => {
  const known = {
    'lab-instagram': { platform: 'instagram', dailyLine: 'LAB 몽골' }, 'lab-facebook': { platform: 'facebook', dailyLine: 'LAB 몽골' },
    'lab-tiktok': { platform: 'tiktok', dailyLine: 'LAB 몽골' }, 'lab-telegram': { platform: 'telegram', dailyLine: 'LAB 몽골' },
    'lab-youtube': { platform: 'youtube', dailyLine: 'LAB 영어' },
    'yuhobuilds-instagram': { platform: 'instagram', dailyLine: 'yuhobuilds' }, 'yuhobuilds-x': { platform: 'x', dailyLine: 'yuhobuilds', dailyBlocked: '로그인' },
    'lab-us-youtube': { platform: 'youtube', dailyOff: '나라별' } };
  const plates = (...accounts) => accounts.map((account) => ({ account, video: { path: 'v.mp4' }, texts: {} }));
  const codes = (list, prep = {}) => 검사.dailyFindings(list, prep, known).map((f) => `${f.code}:${f.where}`);
  assert.deepEqual(codes(plates('lab-instagram', 'lab-facebook')), ['daily-plate:lab-tiktok', 'daily-plate:lab-telegram']);
  assert.deepEqual(codes(plates('lab-instagram', 'lab-facebook'), { 빠진판: { 'lab-tiktok': '여러 장 편', 'lab-telegram': '그날 다른 편' } }), []);
  assert.deepEqual(codes(plates('lab-instagram', 'lab-facebook', 'lab-telegram'), { 틱톡없음: '여러 장 편' }), [], '옛 「틱톡없음」도 받는다');
  assert.deepEqual(codes(plates('lab-instagram', 'lab-facebook'), { 빠진판: { 'lab-tiktok': ' ' } }), ['daily-plate:lab-tiktok', 'daily-plate:lab-telegram'], '빈 까닭은 까닭이 아니다');
  assert.deepEqual(codes(plates('yuhobuilds-instagram')), [], '막힌 계정은 판이 없어도 된다');
  // 막힌 계정의 판(blocked-plate)은 게시결과를 보고 세 갈래로 낸다(11-11 밤 P1-넷6) — closedFindings. 하루 칸(dailyTimes)이 없는 계정도 본다
  const blocked = (posted = null) => 검사.closedFindings({ accounts: known }, plates('yuhobuilds-instagram', 'yuhobuilds-x'), { posted }).map((f) => `${f.level}:${f.code}:${f.where}`);
  assert.deepEqual(blocked(), ['고칠 것:blocked-plate:yuhobuilds-x'], '막힌 계정에 안 건 판이 있으면 고칠 것(11-01 틱톡 쉼)');
  assert.deepEqual(blocked(new Map([['yuhobuilds-x', '실패']])), ['고칠 것:blocked-plate:yuhobuilds-x'], '실패로 닫힌 판은 안 건 판');
  assert.deepEqual(blocked(new Map([['yuhobuilds-x', '보류']])), ['고칠 것:blocked-plate:yuhobuilds-x'], '거둔 판도 안 건 판');
  assert.deepEqual(blocked(new Map([['yuhobuilds-x', '예약됨']])), ['확인할 것:blocked-plate-booked:yuhobuilds-x'], '걸린 판은 확인할 것 — 고칠 것이면 그 편의 다른 계정 판까지 못 걸린다');
  assert.deepEqual(blocked(new Map([['yuhobuilds-x', '거는 중']])), ['확인할 것:blocked-plate-booked:yuhobuilds-x']);
  // 「걸린 판」은 플랫폼에 실제로 걸린 상태(예약됨 · 거는 중)뿐이다(11-12 다시 검수 3 P1-막1) — 작업실 「승인 대기」 · 「확인 필요」 · 스레드 「대기」 · 「놓침」 ·
  // 「손으로」는 아직 안 걸린 판이라 고칠 것이다(확인할 것으로 내려가 편이 통과하면 승인 · 게시가 그대로 간다)
  for (const st of ['승인 대기', '확인 필요', '대기', '놓침', '손으로']) {
    assert.deepEqual(blocked(new Map([['yuhobuilds-x', st]])), ['고칠 것:blocked-plate:yuhobuilds-x'], `막힌 계정의 「${st}」 판은 고칠 것`);
  }
  const 글 = (st) => 검사.closedFindings({ accounts: known }, plates('yuhobuilds-x'), { posted: new Map([['yuhobuilds-x', st]]) })[0].message;
  assert.match(글('승인 대기'), /「승인 대기」 상태다\(아직 플랫폼에 걸리지 않았다\) — 승인하지 말고 작업실에서 취소한다/);
  // 걸린 판의 문구는 14시 게시 지시문과 같은 쪽이다(B-2) — 스스로 거두지 않고 보고 맨 위에
  assert.match(글('예약됨'), /스스로 거두지 않는다 — 보고 맨 위에 계정 · 편 · 공개 시각과 막힌 까닭을 적는다/);
  assert.doesNotMatch(글('예약됨'), /플랫폼 경고면 거둔다/);
  assert.deepEqual(blocked(new Map([['yuhobuilds-x', '게시됨']])), [], '이미 나간 판은 보지 않는다 — 계정을 멈춘 뒤에도 그 계정이 받은 원본이 묶이지 않는다');
  assert.deepEqual(검사.dailyFindings(plates('yuhobuilds-instagram', 'yuhobuilds-x'), {}, known).map((f) => f.code), [], 'dailyFindings는 더는 blocked-plate를 내지 않는다(한 판에 두 번 뜨지 않게)');
  assert.deepEqual(codes(plates('lab-youtube', 'lab-us-youtube')), [], '줄 하나에 계정 하나 · 매일 판 밖 계정은 줄을 만들지 않는다');
  assert.deepEqual(검사.tiktokFindings(plates('lab-instagram'), {}, known).filter((f) => f.code === 'tiktok-plate'), [], '짝 틱톡이 매일 판이면 ⑩이 본다');
  assert.equal(검사.tiktokFindings(plates('lab-instagram'), {}, {}).filter((f) => f.code === 'tiktok-plate').length, 1, '계정 표에 줄이 없으면 ⑨가 그대로 본다');
});

test('판 시각과 슬롯은 그 계정의 현지 날짜로 견준다(11-21 — @synklabusa 영어 편은 현지 21:00 -05:00, 한국 날짜로는 다음 날)', () => {
  const accounts = {
    'lab-us-youtube': { platform: 'youtube', timeZone: 'America/New_York', dailyLine: 'LAB 영어' },
    'lab-youtube': { platform: 'youtube', timeZone: 'Asia/Ulaanbaatar', dailyLine: 'LAB 몽골' },
    'lab-mm-tiktok': { platform: 'tiktok', timeZone: 'Asia/Yangon', dailyLine: 'LAB 두 채널' },
    'yuhobuilds-youtube': { platform: 'youtube' },
  };
  const p = (account, time, raw = {}) => ({ account, time, raw });
  const prep = { 슬롯: '2026-11-22' };
  assert.equal(검사.slotDayProblem(p('lab-us-youtube', '2026-11-22T21:00:00-05:00'), prep, accounts), null, '현지 11-22 21:00 = 한국 11-23 11:00 — 슬롯 날이다');
  assert.match(검사.slotDayProblem(p('lab-us-youtube', '2026-11-23T21:00:00-05:00'), prep, accounts), /슬롯 2026-11-22 날이 아니다/);
  assert.equal(검사.slotDayProblem(p('lab-youtube', '2026-11-22T21:00:00+09:00'), prep, accounts), null, '몽골 편은 한국 시각으로 적어도 같은 날(울란바토르 20:00)');
  assert.equal(검사.slotDayProblem(p('yuhobuilds-youtube', '2026-11-22T21:00:00+09:00'), prep, accounts), null, '시간대가 없는 계정은 한국 날짜');
  assert.match(검사.slotDayProblem(p('yuhobuilds-youtube', '2026-11-22T21:00:00-05:00'), prep, accounts), /날이 아니다/, '시간대가 없으면 한국 날짜로 본다(옛 셈 그대로)');
  assert.equal(검사.slotDayProblem(p('lab-mm-tiktok', '2026-11-24T23:30:00+09:00'), prep, accounts), null, '두 채널 판은 날이 달라도 된다');
  assert.equal(검사.slotDayProblem(p('lab-us-youtube', '2026-11-25T13:00:00-05:00', { 돌림: true }), prep, accounts), null, '돌림 판은 날이 달라도 된다');
  assert.equal(검사.slotDayProblem(p('lab-us-youtube', '2026-11-22T21:00:00-05:00'), {}, accounts), null, '슬롯이 없으면 이 검사는 말하지 않는다(「slot」 고칠 것이 따로 뜬다)');
});

test('⑫ 한 편의 같은 플랫폼 판 둘이 20시간 안이면 고칠 것 — 버마어 판을 다음 날로 두면 통과(10-26 유호님 · 11-10 20시간)', () => {
  const tt = (account, time) => ({ account, platform: 'tiktok', time });
  const xhs = { account: 'lab-cn-xiaohongshu', platform: 'xiaohongshu', time: '2026-10-30T22:00:00+09:00' };
  const same = 검사.tiktokDayFindings([tt('lab-tiktok', '2026-10-30T21:00:00+09:00'), tt('lab-mm-tiktok', '2026-10-30T22:30:00+09:00'), xhs]);
  assert.deepEqual(same.map((f) => `${f.level}:${f.code}:${f.where}`), ['고칠 것:tiktok-same-day:lab-tiktok · lab-mm-tiktok']);
  assert.deepEqual(검사.tiktokDayFindings([tt('lab-tiktok', '2026-10-30T21:00:00+09:00'), tt('lab-mm-tiktok', '2026-10-31T22:30:00+09:00'), xhs]), [], '다음 날이면 된다 · 샤오훙수는 같은 날이어도 된다');
  // 11-10부터 한국 날짜로 나누지 않는다 — 10-30 23:30 KST와 10-31 00:30 KST는 한 시간 차이라 고칠 것(옛 셈은 다른 날로 넘겼다)
  assert.equal(검사.tiktokDayFindings([tt('lab-tiktok', '2026-10-30T14:30:00Z'), tt('lab-mm-tiktok', '2026-10-30T15:30:00Z')]).length, 1);
  // 멕시코 저녁(한국 다음 날 12:00)과 몽골 다음 날 저녁(한국 21:00)은 9시간 — 고칠 것, 21시간이면 통과
  assert.equal(검사.samePlatformFindings([tt('lab-mx-tiktok', '2026-11-20T21:00:00-06:00'), tt('lab-tiktok', '2026-11-21T21:00:00+09:00')]).length, 1);
  assert.deepEqual(검사.samePlatformFindings([tt('lab-kz-tiktok', '2026-11-20T13:00:00+05:00'), tt('lab-tiktok', '2026-11-21T13:00:00+09:00')]), []);
  // 틱톡 말고 같은 플랫폼도 — 페북 둘이 같은 날, 유튜브는 같은 언어끼리만
  const fb = 검사.samePlatformFindings([{ account: 'lab-np-facebook', platform: 'facebook', time: '2026-11-20T13:00:00+05:45' }, { account: 'lab-kh-facebook', platform: 'facebook', time: '2026-11-20T13:00:00+07:00' }]);
  assert.deepEqual(fb.map((f) => f.code), ['same-platform-close']);
  const yt = (account, language, time) => ({ account, platform: 'youtube', language, time });
  assert.deepEqual(검사.samePlatformFindings([yt('lab-th-youtube', 'th', '2026-11-20T21:00:00+07:00'), yt('lab-jp-youtube', 'ja', '2026-11-20T21:00:00+09:00')]), [], '언어가 다른 유튜브 판은 같은 날 된다');
  assert.equal(검사.samePlatformFindings([yt('lab-us-youtube', 'en', '2026-11-20T21:00:00-05:00'), yt('lab-ca-youtube', 'en', '2026-11-20T21:00:00-05:00')]).length, 1, '같은 언어 유튜브 판은 안 된다');
});

test('⑩ 돌림 판(11-10) — 「LAB 나라별」은 모든 계정을 요구하지 않고, 판마다 칸 형식 · 판본 파일 · 판본 검수 지문 · 계정 준비를 본다', () => {
  const crypto = require('node:crypto');
  const 장부 = require('../tools/게시장부.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-돌림-'));
  try {
    const dir = path.join(root, 'docs', '마케팅', 'LAB_가_mn_20261101');
    fs.mkdirSync(path.join(dir, '게시', '판본', 'TH'), { recursive: true });
    const video = path.join(dir, '게시', '판본', 'TH', 'video.mp4');
    const text = path.join(dir, '게시', '판본', 'TH', '글.json');
    fs.writeFileSync(video, 'th-video');
    fs.writeFileSync(text, '{"줄":["th"]}');
    const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    const known = {
      'lab-th-youtube': { platform: 'youtube', dailyLine: 'LAB 나라별', countryCode: 'TH', timeZone: 'Asia/Bangkok', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'], publicProfileComplete: true, postRouteVerified: true },
      'lab-th-tiktok': { platform: 'tiktok', dailyLine: 'LAB 나라별', countryCode: 'TH', timeZone: 'Asia/Bangkok', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'], publicProfileComplete: false, postRouteVerified: true },
      'lab-vn-tiktok': { platform: 'tiktok', dailyLine: 'LAB 나라별', countryCode: 'VN', timeZone: 'Asia/Ho_Chi_Minh', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'], dailyFrom: '미정' },
      'lab-telegram': { platform: 'telegram', dailyLine: 'LAB 몽골', countryCode: 'MN', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['20:00'], dailyFormats: ['퀴즈'], rotationSeed: true },
      'lab-instagram': { platform: 'instagram', dailyLine: 'LAB 몽골', countryCode: 'MN', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '퀴즈'], rotationSeed: true },
    };
    const 판본 = { TH: { 언어: 'th', 파일: '게시/판본/TH/video.mp4', 글: '게시/판본/TH/글.json', 검수: { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) }, 현지어: { 결과: '통과', 지문: sha(text) } } } };
    const prep = { 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본 } };
    const bundle = { dir, repo: root, prep, accounts: known };
    const plate = (account, time, raw = {}) => ({ account, platform: known[account].platform, time, raw: { 계정: account, 파일: '게시/판본/TH/video.mp4', 시각: time, 돌림: true, ...raw } });
    const codes = (list) => 검사.rotationFindings(bundle, list, { ledger: { labRotation: { 판본검수: ['뜻', '글자'] } } }).map((f) => `${f.code}:${f.where}`);
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')]), []);
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), ['rotation-slot:lab-th-youtube'], '21:00은 퀴즈 칸');
    // 11-10 밤: 21:00 칸은 노래 — 형식 「노래」 원본의 판은 노래 칸에 걸리고, 모르는 형식은 고칠 것
    known['lab-th-youtube'].dailyFormats = ['이야기', '노래'];
    prep.돌림.형식 = '노래';
    // 쓸날(11-12) — 쓸날 없는 노래 원본의 돌림 판 · 쓸날 전 날짜의 돌림 판은 고칠 것, 걸린 판이면 확인할 것(걸기도 같은 셈으로 거절한다)
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), ['rotation-ready-day:lab-th-youtube'], '쓸날 없는 노래 원본');
    prep.돌림.쓸날 = '미정';
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), ['rotation-ready-day:lab-th-youtube'], '쓸날 「미정」');
    prep.돌림.쓸날 = '2026-11-21';
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), ['rotation-ready-day:lab-th-youtube'], '쓸날 전 날짜(현지 11-20 < 11-21)');
    assert.deepEqual(검사.rotationFindings(bundle, [plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')], { ledger: { labRotation: { 판본검수: ['뜻', '글자'] } }, results: [{ 계정: 'lab-th-youtube', 상태: '예약됨' }] })
      .map((f) => `${f.level}:${f.code}`), ['확인할 것:rotation-ready-day-booked'], '이미 걸린 판은 확인할 것');
    prep.돌림.쓸날 = '2026-11-20';
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), []);
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')]), ['rotation-slot:lab-th-youtube'], '13:00은 이야기 칸');
    prep.돌림.형식 = '춤';
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), ['rotation-format:준비.json']);
    prep.돌림.형식 = '이야기';
    known['lab-th-youtube'].dailyFormats = ['이야기', '퀴즈'];
    // 첫 판 시험(postRouteVerified 「첫판」)은 걸 수 있는 계정으로 본다 — 판 하나 한도는 돌림 셈 · 게시 장부가 지킨다. false면 고칠 것
    known['lab-th-youtube'].postRouteVerified = '첫판';
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')]), []);
    known['lab-th-youtube'].postRouteVerified = false;
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')]), ['rotation-ready:lab-th-youtube']);
    known['lab-th-youtube'].postRouteVerified = true;
    // 뜻 검사에서 둘 이상이 짚은 줄을 판정으로 내린 판본은 확인할 것으로 보인다(막지는 않는다)
    판본.TH.검수.뜻.판정줄 = [{ 줄: 'rule', 갈래: '원본', 까닭: '팻말 장면은 동결한 원본의 박자', 짚은수: 2 }];
    const verdict = 검사.rotationFindings(bundle, [plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')], { ledger: { labRotation: { 판본검수: ['뜻', '글자'] } } });
    assert.deepEqual(verdict.map((f) => f.level + ':' + f.code), ['확인할 것:rotation-verdict']);
    assert.ok(verdict[0].message.includes('rule(원본)'));
    delete 판본.TH.검수.뜻.판정줄;
    // 현지어 대조 기록(11-11 P2-4): 판본검수에 「현지어」가 없는 동안에는 기록이 없거나 · 통과가 아니거나 · 글이 바뀐 판본을 확인할 것으로 보인다.
    // 판본검수에 들면 versionState가 고칠 것으로 막는다(확인할 것과 겹치지 않는다). 사람 판정으로 넘긴 줄은 어느 쪽이든 보인다
    const 현지어 = 판본.TH.검수.현지어;
    const lv = (cfg = ['뜻', '글자']) => 검사.rotationFindings(bundle, [plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')], { ledger: { labRotation: { 판본검수: cfg } } }).map((f) => `${f.level}:${f.code}`);
    delete 판본.TH.검수.현지어;
    assert.deepEqual(lv(), ['확인할 것:rotation-local']);
    assert.deepEqual(lv(['뜻', '글자', '현지어']), ['고칠 것:rotation-version-check'], '판본검수에 들면 막는다');
    판본.TH.검수.현지어 = { 결과: '검수 필요', 지문: sha(text) };
    assert.deepEqual(lv(), ['확인할 것:rotation-local']);
    판본.TH.검수.현지어 = { 결과: '통과', 지문: 'old' };
    assert.deepEqual(lv(), ['확인할 것:rotation-local'], '대조 뒤 글이 바뀜');
    assert.deepEqual(lv(['뜻', '글자', '현지어']), ['고칠 것:rotation-version-check']);
    판본.TH.검수.현지어 = { ...현지어, 판정줄: [{ 줄: '게시글.youtube.본문.2', 까닭: '현지 구어에서 흔한 어순이라 그대로 둔다' }] };
    assert.deepEqual(lv(), ['확인할 것:rotation-verdict-local']);
    assert.deepEqual(lv(['뜻', '글자', '현지어']), ['확인할 것:rotation-verdict-local']);
    판본.TH.검수.현지어 = 현지어;
    // 이미 걸린 판(11-11): 걸린 뒤 판본 검수가 무효가 되면 고칠 것이 아니라 확인할 것(rotation-version-booked) — 고칠 것은 그 편의 다른 계정 판까지 막는데
    // 걸린 판은 다시 걸 수 없다(플랫폼 예약부터 내린다 — 예약큐 경고가 알린다). 이미 나간 판은 안 보고, 거둔 예약은 안 걸린 판이다.
    const booked = (rows) => 검사.rotationFindings(bundle, [plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')], { ledger: { labRotation: { 판본검수: ['뜻', '글자'] } }, results: rows }).map((f) => f.level + ':' + f.code);
    const 뜻 = 판본.TH.검수.뜻;
    판본.TH.검수.뜻 = { 결과: '고칠 것', 지문: sha(text) };
    assert.deepEqual(booked([]), ['고칠 것:rotation-version-check'], '안 걸린 판은 고칠 것');
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '예약됨', 지문: sha(video) }]), ['확인할 것:rotation-version-booked']);
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '게시됨', 지문: sha(video) }]), [], '이미 나간 판');
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '예약됨' }, { 계정: 'lab-th-youtube', 상태: '보류' }]), ['고칠 것:rotation-version-check'], '거둔 예약은 안 걸린 판');
    판본.TH.검수.뜻 = 뜻;
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '예약됨', 지문: 'old-sha' }]), ['확인할 것:rotation-version-booked'], '건 뒤 다시 구운 판');
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '예약됨', 지문: sha(video) }]), []);
    // 걸린 뒤 게시글만 고친 판(11-11 밤 P1-팔1): 판본 검수는 서 있고 영상도 그대로인데 예약에는 걸 때의 옛 글이 걸려 있다 — 걸 때 줄에 적은
    // 「게시글지문」과 지금 게시글이 다르면 확인할 것. 걸 때 지문을 안 적은 옛 줄은 견줄 것이 없어 조용하다(그 줄은 영상 지문만 본다)
    const 원고 = path.join(dir, '게시', '판본', 'TH', '원고_youtube.json');
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 판: [{ 계정: 'lab-th-youtube', 파일: '게시/판본/TH/video.mp4', 원고: '게시/판본/TH/원고_youtube.json', 시각: '2026-11-20T13:00:00+07:00', 돌림: true }] }));
    fs.writeFileSync(원고, JSON.stringify({ title: 'อย่ากินนะ', caption: 'คำนี้แปลว่าอะไร' }));
    const 걸때 = 장부.postTextSha(dir, 'lab-th-youtube');
    assert.match(걸때, /^[0-9a-f]{64}$/);
    const 걸린줄 = [{ 계정: 'lab-th-youtube', 상태: '예약됨', 지문: sha(video), 게시글지문: 걸때 }];
    assert.deepEqual(booked(걸린줄), [], '게시글이 걸 때 그대로');
    fs.writeFileSync(원고, JSON.stringify({ title: 'อย่ากินนะ', caption: 'คำนี้แปลว่าอะไร', _원문: { title: '먹지 마' } }));
    assert.deepEqual(booked(걸린줄), [], '플랫폼에 적지 않는 칸(_원문)만 바뀐 것은 게시글이 바뀐 것이 아니다');
    fs.writeFileSync(원고, JSON.stringify({ title: 'อย่ากินนะ!', caption: 'คำนี้แปลว่าอะไร' }));
    const 글고침 = 검사.rotationFindings(bundle, [plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')], { ledger: { labRotation: { 판본검수: ['뜻', '글자'] } }, results: 걸린줄 });
    assert.deepEqual(글고침.map((f) => f.level + ':' + f.code), ['확인할 것:rotation-version-booked']);
    assert.match(글고침[0].message, /건 뒤에 게시글\(제목 · 본문 · 댓글\)을 고쳤다\(예약에는 옛 글이 걸려 있다\)/);
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '예약됨', 지문: sha(video) }]), [], '걸 때 게시글 지문을 안 적은 옛 줄');
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '게시됨', 지문: sha(video), 게시글지문: 걸때 }]), [], '이미 나간 판은 안 본다');
    // 못 읽어 견줄 수 없는 것은 「바뀜」과 다른 코드다(11-12 다시 검수 3 P1-지1) — 내리라고 하지 않고 못 읽은 파일을 보인다
    fs.writeFileSync(원고, '<<<<<<< HEAD\n{"title": "อย่ากินนะ"}');
    const 못읽음 = 검사.rotationFindings(bundle, [plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')], { ledger: { labRotation: { 판본검수: ['뜻', '글자'] } }, results: 걸린줄 });
    assert.deepEqual(못읽음.map((f) => f.level + ':' + f.code), ['확인할 것:rotation-booked-unreadable']);
    assert.match(못읽음[0].message, /못 읽은 파일 게시\/판본\/TH\/원고_youtube\.json — /);
    assert.match(못읽음[0].message, /예약은 내리지 않는다/);
    assert.doesNotMatch(못읽음[0].message, /예약을 내리고/);
    fs.rmSync(원고);
    assert.deepEqual(booked(걸린줄), ['확인할 것:rotation-version-booked'], '걸 때 있던 게시글이 없어졌다');
    fs.rmSync(path.join(dir, '게시', '준비.json'));
    // 시험관 수(11-11 P1-넷1): 넷이어야 할 때 시험관 둘로 통과한 판본 — 안 걸린 판은 고칠 것(걸리지 않게 막는다), 걸린 판은 확인할 것(내리라고 알린다),
    // 넷으로 통과했으면 조용하다. 「확인할 것 rotation-examiners」로만 보이던 동안 14시 회차가 그런 판 여섯을 걸었다(셋이 넷 시험에서 떨어짐)
    const 시험관둘 = { ...뜻, 시험관: ['sonnet', 'haiku'], 시각: '2026-11-10T18:00:00+09:00', 언어: 'th', 틀: '이야기' };
    판본.TH.검수.뜻 = 시험관둘;
    const 둘 = 검사.rotationFindings(bundle, [plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')], { ledger: { labRotation: { 판본검수: ['뜻', '글자'] } }, results: [] });
    assert.deepEqual(둘.map((f) => f.level + ':' + f.code), ['고칠 것:rotation-version-check']);
    assert.match(둘[0].message, /시험관 2명\(sonnet · haiku\)으로 통과 — 넷이어야 한다\(새 언어/);
    assert.ok(!둘.some((f) => f.code === 'rotation-examiners'), '확인할 것으로 따로 내지 않는다 — 판본 상태가 닫는다');
    assert.deepEqual(booked([{ 계정: 'lab-th-youtube', 상태: '예약됨', 지문: sha(video) }]), ['확인할 것:rotation-version-booked'], '걸린 판은 내리라고 알린다');
    판본.TH.검수.뜻 = { ...시험관둘, 시험관: ['sonnet', 'haiku', 'opus', 'gpt'] };
    assert.deepEqual(booked([]), []);
    판본.TH.검수.뜻 = 뜻;
    assert.deepEqual(codes([plate('lab-th-tiktok', '2026-11-20T13:00:00+07:00')]), ['rotation-ready:lab-th-tiktok'], '프로필 빈 계정은 채운 뒤에만');
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T13:00:00+07:00', { 파일: '게시/다른.mp4' })]), ['rotation-version-file:lab-th-youtube']);
    fs.writeFileSync(text, '{"줄":["고친 글"]}');
    assert.deepEqual(codes([plate('lab-th-youtube', '2026-11-20T13:00:00+07:00')]), ['rotation-version-check:lab-th-youtube'], '글을 고치면 뜻 검수 무효');
    // 닫힌 계정 · 닫힌 칸(11-11 P2-8): 안 연 계정의 판은 손으로 단 판도 고칠 것, 닫힌 칸의 돌림 판도 고칠 것. 이미 걸린 판은 확인할 것, 게시된 판은 안 본다
    fs.writeFileSync(text, '{"줄":["th"]}');
    const closed = (list, posted = null) => 검사.closedFindings(bundle, list, { posted }).map((f) => `${f.level}:${f.code}:${f.where}`);
    const hand = (account, time) => ({ account, platform: known[account].platform, time, raw: { 계정: account, 파일: 'x.mp4', 시각: time } });
    assert.deepEqual(closed([plate('lab-th-youtube', '2026-11-20T13:00:00+07:00'), hand('lab-instagram', '2026-11-20T12:00:00+08:00')]), []);
    assert.deepEqual(closed([plate('lab-vn-tiktok', '2026-11-20T13:00:00+07:00'), hand('lab-vn-tiktok', '2026-11-21T13:00:00+07:00')]), ['고칠 것:closed-cell:lab-vn-tiktok', '고칠 것:closed-cell:lab-vn-tiktok']);
    known['lab-th-youtube'].dailyFormatsFrom = { 퀴즈: '미정' };
    assert.deepEqual(closed([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), ['고칠 것:closed-cell:lab-th-youtube'], '닫아 둔 21:00 칸의 돌림 판');
    assert.deepEqual(closed([hand('lab-th-youtube', '2026-11-20T21:00:00+07:00')]), [], '손으로 단 판은 닫힌 칸까지는 안 가린다');
    assert.deepEqual(closed([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')], new Map([['lab-th-youtube', '예약됨']])), ['확인할 것:closed-cell-booked:lab-th-youtube']);
    assert.deepEqual(closed([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')], new Map([['lab-th-youtube', '게시됨']])), []);
    assert.deepEqual(closed([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')], new Map([['lab-th-youtube', '취소됨']])), ['고칠 것:closed-cell:lab-th-youtube']);
    // 닫힌 계정 · 칸도 같다(11-12 P1-막1) — 승인 대기 · 대기 판은 걸린 판이 아니라 고칠 것, 거는 중은 걸린 판
    for (const st of ['승인 대기', '대기', '놓침']) assert.deepEqual(closed([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')], new Map([['lab-th-youtube', st]])), ['고칠 것:closed-cell:lab-th-youtube'], st);
    assert.deepEqual(closed([plate('lab-th-youtube', '2026-11-20T21:00:00+07:00')], new Map([['lab-th-youtube', '거는 중']])), ['확인할 것:closed-cell-booked:lab-th-youtube']);
    delete known['lab-th-youtube'].dailyFormatsFrom;
    fs.writeFileSync(text, '{"줄":["고친 글"]}');
    // ⑩ 줄 셈: 이야기 편은 텔레그램(퀴즈뿐)을 요구하지 않고, 「LAB 나라별」 · 시작 전 계정도 요구하지 않는다
    const own = [{ account: 'lab-instagram', video: { path: 'v.mp4' }, texts: {} }];
    assert.deepEqual(검사.dailyFindings(own, prep, known).map((f) => f.code), []);
    assert.deepEqual(검사.dailyFindings(own, { 브랜드: 'LAB' }, known).map((f) => `${f.code}:${f.where}`), ['daily-plate:lab-telegram'], '「돌림」 없는 옛 편은 그대로');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('영상 이름표는 편 폴더 기준 — 워크트리에서 돌려 영상이 공용 작업본에 있어도 같다', () => {
  const repo = path.join(os.tmpdir(), 'wt'), main = path.join(os.tmpdir(), 'main');
  const bundle = { repo, mediaRoot: main, dir: path.join(repo, 'docs', '마케팅', 'LAB_시험') };
  assert.equal(검사.labelOf(bundle, path.join(main, 'docs', '마케팅', 'LAB_시험', '게시', '01-mn', 'video.mp4')), '게시/01-mn/video.mp4');
  assert.equal(검사.labelOf(bundle, path.join(repo, 'docs', '마케팅', 'LAB_시험', 'remotion', 'out', 'a.mp4')), 'remotion/out/a.mp4');
});

test('참·거짓 칸 읽기', () => {
  assert.deepEqual(['켬(AI 음성)', '아님', true, 'false', '끔', '예', 'no', null, '모름'].map(묶음.yesNo), [true, false, true, false, false, true, false, null, null]);
});

test('끝 화면은 마지막 12초 안의 마지막 전체 컷부터 끝까지, 정지 기준은 그대로', () => {
  const frames = [];
  for (let i = 0; i <= 300; i++) {
    const t = i / 30;
    frames.push([t, t < 6 ? 2 : 0.05]); // 6초까지 계속 움직이고, 그 뒤 끝 화면 4초는 거의 멈춤
  }
  frames[180][1] = 25;
  const r = 정지.analyzeFrames(frames);
  assert.equal(Math.round(r.end.start * 10) / 10, 6);
  assert.ok(Math.abs(r.end.length - 4.03) < 0.05, String(r.end.length));
  assert.equal(r.pass, false, '끝 화면이 길이의 40%라 15% 기준을 넘는다');
  assert.equal(r.runs.length, 1);
  assert.equal(r.runs[0].endCard, true);
  const none = 정지.analyzeFrames(Array.from({ length: 200 }, (_, i) => [i / 30, 2]));
  assert.equal(none.end, null);
  assert.equal(none.pass, true);
});

test('글자 인식 줄의 안전 영역과 작은 글자 — 1080×1920 기준으로 늘려 본다', () => {
  const image = { width: 540, height: 960, lines: [
    { text: '제목 줄', words: [{ x: 40, y: 200, w: 300, h: 40 }] },
    { text: '오른쪽 끝 글', words: [{ x: 300, y: 300, w: 200, h: 20 }] },
    { text: '작은 글자', words: [{ x: 60, y: 400, w: 100, h: 6 }] },
    { text: '毳鸞詹畚', words: [{ x: 60, y: 500, w: 100, h: 20 }] },
  ] };
  const lines = 검사.linesOf(image);
  assert.deepEqual(lines.map((l) => l.text), ['제목 줄', '오른쪽 끝 글', '작은 글자'], '드문 한자 줄은 무늬로 본다');
  assert.deepEqual(검사.problemsOf(lines[0]).map((p) => p.kind), []);
  assert.deepEqual(검사.problemsOf(lines[1]).map((p) => p.kind), ['right']);
  assert.deepEqual(검사.problemsOf(lines[2]).map((p) => p.kind), ['small']);
  assert.equal(검사.linesOf(image, { allowHan: true }).length, 4, '중국어판은 한자 줄을 둔다');
});

test('아르곤 검수(10-22)에서 나온 오탐 — 낱말 속 상대 날짜, 단위 뒤 다른 낱말, 띄움 없는 숫자말, 코드 블록 안 제목', () => {
  const ko = (s) => 규칙.checkText(s, { where: '캡션', brand: 'synkbrief', language: 'ko', platform: 'instagram' }).map((f) => f.code);
  for (const s of ['오늘날 AI는', '그제서야 알았다', '내일배움카드로', '자체 제작일 경우', '지원금일 때', '좋은 시작일 수 있다']) assert.deepEqual(ko(s), [], s);
  for (const s of ['오늘 배운 것', '어제 나온 기능', '이번 주에 바뀜']) assert.deepEqual(ko(s), ['relative-date'], s);
  assert.deepEqual(규칙.numbers('1원칙 · 1분기 · 2분할 · 1명령 · 24초가 · 3초간 · 270픽셀로 · 3명이'), ['24초', '3초', '270px', '3명']);
  assert.deepEqual(규칙.spelledNumbers('구분에 따라 · 이분법 · 사십이 초'), ['42초']);
  const md = ['## 인스타 릴스', '', '**캡션**', '', '```', '# 이건 캡션 속 주석', '본문', '```', '', '## 유튜브'].join('\n');
  assert.deepEqual(묶음.parseMarkdown(md, 'instagram'), { caption: '# 이건 캡션 속 주석\n본문' });
});

test('가져갈 프롬프트(10-22) — yuhobuilds 편만, 칸이 없으면 확인할 것, 있으면 항목·공개 페이지를 본다', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-프롬프트-'));
  try {
    const data = path.join(root, 'docs', '마케팅', '맞춤도구', 'prompts');
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(data, '프롬프트.json'), JSON.stringify({ 항목: [{ id: 'still-time' }] }));
    const page = (status, body) => async () => ({ status, text: async () => body });
    const ok = { 브랜드: 'yuhobuilds', 슬롯: '2026-10-25', 프롬프트: { id: 'still-time', 주소: 'https://synk.im/prompts/#still-time' } };
    const run = (prep, fetchImpl, more = {}) => 검사.promptFindings(prep, { repo: root, fetchImpl, ...more }).then(codes);

    assert.deepEqual(await run({ 브랜드: 'LAB' }, page(200, '')), [], 'yuhobuilds 편만 본다');
    assert.deepEqual(await run({ 브랜드: 'yuhobuilds', 슬롯: '2026-10-25' }, page(200, '')), ['확인할 것:prompt-missing']);
    assert.deepEqual(await run({ 브랜드: 'yuhobuilds', 슬롯: '2026-10-22' }, page(200, '')), [], '10-23 슬롯 전 편은 짚지 않는다');
    assert.deepEqual(await run(ok, page(200, '<article class="item" id="still-time">')), []);
    assert.deepEqual(await run(ok, page(200, '<article id="other">')), ['고칠 것:prompt-unpublished'], '200이어도 그 항목이 공개본에 없으면 고친다');
    assert.deepEqual(await run(ok, page(404, '')), ['고칠 것:prompt-page']);
    assert.deepEqual(await run(ok, async () => { throw Object.assign(new Error('끊김'), { name: 'TypeError' }); }), ['확인할 것:prompt-unknown']);
    assert.deepEqual(await run({ 브랜드: 'yuhobuilds', 슬롯: '2026-10-25', 프롬프트: { id: 'nope', 주소: 'https://synk.im/prompts/#nope' } }, page(200, 'id="nope"')), ['고칠 것:prompt-item']);
    assert.deepEqual(await run({ 브랜드: 'yuhobuilds', 슬롯: '2026-10-25', 프롬프트: { id: 'still-time', 주소: 'synk.im/prompts' } }, page(200, 'id="still-time"')), ['고칠 것:prompt-url']);
    assert.deepEqual(await run(ok, page(404, ''), { skipLinks: true }), [], '--링크건너뛰기면 공개 페이지는 열지 않는다');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// ── 10-28 관문 넓히기(유호님 「반영해」) — 흰 기본 글자 · 목소리 ──
function 회색판(w, h, 바탕) {
  const g = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) g[y * w + x] = 바탕(x, y);
  return g;
}
// 글자 줄 상자(1080 기준 x 100~1000 · y 400~520 → 540 폭 회색 칸 50~500 · 200~260) 안에 세로 획을 5칸 간격으로 긋는다(흰 칸 약 20%)
function 획긋기(g, w, { 외곽선 = false } = {}) {
  for (let y = 205; y < 255; y += 1) for (let x = 52; x < 498; x += 5) {
    g[y * w + x] = 250;
    if (외곽선) for (const dx of [-2, -1, 1, 2]) if (g[y * w + x + dx] !== 250) g[y * w + x + dx] = 20;
  }
  return g;
}
const 줄상자 = { x0: 100, x1: 1000, y0: 400, y1: 520 };

test('흰 기본 글자 — 판 · 테두리 없이 얼룩진 그림 위 흰 글자만 잡는다(10-28 LAB E8 끝 화면)', () => {
  const w = 540, h = 960;
  const 그림 = (x, y) => 90 + ((x * 7 + y * 13) % 5) * 22; // 얼룩진 중간 밝기 그림(표준편차 30 남짓)
  assert.equal(검사.plainWhite(획긋기(회색판(w, h, 그림), w), w, h, 줄상자).plain, true, '그림 위 흰 글자');
  assert.equal(검사.plainWhite(획긋기(회색판(w, h, () => 30), w), w, h, 줄상자).plain, false, '어두운 판 위 흰 글자는 바탕이 고르다');
  assert.equal(검사.plainWhite(획긋기(회색판(w, h, 그림), w, { 외곽선: true }), w, h, 줄상자).plain, false, '외곽선 · 그림자가 있으면 읽힌다');
  assert.equal(검사.plainWhite(회색판(w, h, (x, y) => (y > 200 && y < 260 && x % 9 ? 245 : 60)), w, h, 줄상자).plain, false, '흰 칸이 42% 넘으면 흰 판 · 도장이다');
  assert.equal(검사.plainWhite(회색판(w, h, 그림), w, h, 줄상자).plain, false, '흰 글자가 없으면 아니다');
  // 11-15 LAB M52 간체 판 — 크림색 말풍선(245) 위 굵은 빨간 한자(회색 100 언저리, 획이 빽빽해 상자 안 종이 칸이 35% 남짓)
  // 획 다섯 칸 · 종이 세 칸이 번갈아(굵은 획 — 획 가운데는 흰 칸에서 세 칸 떨어져 「둘레」 밖 바탕으로 세어진다)
  const 말풍선 = (x, y) => (x >= 40 && x < 510 && y >= 185 && y < 275 ? (y > 200 && y < 260 && x % 8 < 5 ? 95 + ((x * 7 + y * 13) % 5) * 22 : 245) : 그림(x, y));
  const 빨간줄 = 검사.plainWhite(회색판(w, h, 말풍선), w, h, 줄상자);
  assert.ok(빨간줄.frac >= 0.05 && 빨간줄.frac <= 0.42, `상자 안 흰 칸이 판 없는 흰 글자와 같은 범위다(${빨간줄.frac})`);
  assert.equal(빨간줄.plain, false, '줄 상자 둘레가 밝은 판이면 판 위 글자다');
  const 그림위 = 검사.plainWhite(획긋기(회색판(w, h, 그림), w), w, h, 줄상자);
  assert.ok(그림위.panel < 0.6, `그림 위 흰 글자의 둘레는 그림이다(${그림위.panel})`);
});

test('⑤-3 화면 캡처 속 흰 글자 — 준비.json 「화면캡처」 구간 안에서만 보인 줄만 확인할 것으로 내린다(11-01 Y29)', () => {
  assert.deepEqual(검사.shotRanges({}), { ranges: [], 까닭: '', error: null }, '칸이 없으면 그대로');
  const ok = 검사.shotRanges({ 화면캡처: { 까닭: 'AI가 만든 홈페이지 캡처', 구간: [[0, 3.5], [17.5, 23]] } });
  assert.equal(ok.error, null);
  assert.equal(검사.inShot([18, 18.5, 19], ok.ranges), true, '구간 안에서만 보였다');
  assert.equal(검사.inShot([17, 17.5, 18], ok.ranges), false, '구간 밖에서 한 번이라도 보이면 그대로 고칠 것');
  assert.equal(검사.inShot([], ok.ranges), false);
  for (const bad of [{ 구간: [[0, 3]] }, { 까닭: '캡처', 구간: [] }, { 까닭: '캡처', 구간: [[3, 1]] }, { 까닭: '캡처', 구간: [[0, '3']] }, '캡처', null]) {
    const r = 검사.shotRanges({ 화면캡처: bad });
    assert.ok(r.error, `틀린 꼴은 알리고 쓰지 않는다: ${JSON.stringify(bad)}`);
    assert.deepEqual(r.ranges, []);
  }
});

test('가로판 · 한구성판단(11-19) — 까닭을 적은 16:9 판과 구간 안 한 구성만 확인할 것으로 내린다(PULSE 영어 첫 편)', () => {
  assert.equal(검사.landscapeReason({}), '', '칸이 없으면 그대로 고칠 것');
  assert.equal(검사.landscapeReason({ 가로판: '  ' }), '', '빈 까닭은 쓰지 않는다');
  assert.equal(검사.landscapeReason({ 가로판: '원본 비율 16:9 그대로' }), '원본 비율 16:9 그대로');
  assert.equal(검사.isLandscape(1920, 1080), true);
  assert.equal(검사.isLandscape(1080, 1080), false, '정사각은 「가로판」으로 내리지 않는다');
  assert.deepEqual(검사.compositionRanges({}), { ranges: [], 까닭: '', error: null });
  const ok = 검사.compositionRanges({ 한구성판단: { 까닭: '끝 로고가 2.5초 넘게 선다', 구간: [[56, 61]] } });
  assert.equal(ok.error, null);
  assert.equal(검사.inComposition({ start: 56.0, end: 60.8 }, ok.ranges), true, '구간 안');
  assert.equal(검사.inComposition({ start: 55.9, end: 61.2 }, ok.ranges), true, '0.25초 여유');
  assert.equal(검사.inComposition({ start: 50, end: 57 }, ok.ranges), false, '구간 밖에서 시작하면 그대로 고칠 것');
  for (const bad of [{ 구간: [[0, 3]] }, { 까닭: '로고', 구간: [] }, { 까닭: '로고', 구간: [[3, 1]] }, '로고', null]) {
    const r = 검사.compositionRanges({ 한구성판단: bad });
    assert.ok(r.error, `틀린 꼴은 알리고 쓰지 않는다: ${JSON.stringify(bad)}`);
    assert.deepEqual(r.ranges, []);
  }
});

// 16비트 모노 wav(48kHz)
function wav(file, samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(48000, 24);
  head.writeUInt32LE(96000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([head, data]));
}
const 사인 = (hz, 크기 = 0.5, 초 = 0.6) => Array.from({ length: 48000 * 초 }, (_, i) => 크기 * Math.sin((2 * Math.PI * hz * i) / 48000));

test('⑭ 목소리 — 렌더에 쓰는 줄 파일만 찾고, 560Hz 넘음 · 원본 잘림 · 영상보다 나중에 만든 줄은 고칠 것(10-28)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-목소리-'));
  try {
    const 편 = path.join(root, 'docs', '마케팅', 'LAB_시험_20261028');
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(편, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 슬롯: '2026-11-01', 판: [] }));
    const vo = path.join(편, 'remotion', 'public', 'vo');
    wav(path.join(vo, 'n1.wav'), 사인(650)); // 「Nope!」처럼 뒤집히는 높이
    wav(path.join(vo, 'b1.wav'), 사인(180)); // 범수 높이
    wav(path.join(vo, 'b2.wav'), 사인(200, 1.4)); // 꽉 차게 잘린 원본
    const video = path.join(편, '게시', 'video.mp4');
    fs.writeFileSync(video, 'x');
    const 렌더 = Date.parse('2026-10-28T01:00:00Z');
    fs.utimesSync(video, 렌더 / 1000, 렌더 / 1000);
    fs.writeFileSync(path.join(vo, 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', made: '2026-10-28T03:00:00Z',
      lines: [{ id: 'n1', src: 'n1.wav' }, { id: 'b1', src: 'b1.wav' }, { id: 'b2', src: 'b2.wav' }] }));
    wav(path.join(편, '음성', '억양시험', 'x1.wav'), 사인(700)); // 시험 폴더는 렌더에 안 들어간다
    fs.writeFileSync(path.join(편, '음성', '억양시험', 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', made: '2026-10-28T03:00:00Z', lines: [{ id: 'x1', src: 'x1.wav' }] }));
    const bundle = 묶음.load(편);
    assert.deepEqual(검사.voiceFiles(bundle).map((v) => v.id).sort(), ['b1', 'b2', 'n1']);
    const r = await 검사.voiceFindings(bundle, [video]);
    const by = Object.fromEntries(r.findings.map((f) => [f.code, f]));
    assert.equal(by['voice-pitch'].level, '고칠 것');
    assert.match(by['voice-pitch'].message, /n1 65\dHz/);
    assert.doesNotMatch(by['voice-pitch'].message, /b1/);
    assert.match(by['voice-clipped'].message, /b2 \d+표본/);
    assert.match(by['voice-newer'].message, /3개/, 'vo.json 만든 때가 영상보다 늦으면 다시 산 목소리가 안 들어간 것');
    assert.equal(r.summary.줄, 3);
    // 영상이 줄보다 나중이면 「영상보다 나중」은 없다 — wav 수정 시각이 아니라 vo.json 만든 때로 본다
    fs.utimesSync(video, (렌더 + 6 * 3600e3) / 1000, (렌더 + 6 * 3600e3) / 1000);
    assert.equal((await 검사.voiceFindings(bundle, [video])).findings.some((f) => f.code === 'voice-newer'), false);
    // 준비.json 「목소리」에 적으면 그 폴더만 본다
    bundle.prep.목소리 = ['음성/억양시험'];
    assert.deepEqual(검사.voiceFiles(bundle).map((v) => v.id), ['x1']);
    // 줄 파일이 없는데 대본이 있으면 확인할 것
    const none = await 검사.voiceFindings(bundle, [video], { files: [], scriptText: '말이 있다' });
    assert.deepEqual(none.findings.map((f) => `${f.level}:${f.code}`), ['확인할 것:voice-none']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('⑭ 목소리 — 목소리 폴더(음성/범수)에서 다시 산 줄이 렌더가 읽는 public/vo와 다르면 고칠 것, 같으면 없다(12-05 쿠키사진)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-목소리옮김-'));
  try {
    const 편 = path.join(root, 'docs', '마케팅', 'synkbrief_시험_20261205');
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(편, '게시', '준비.json'), JSON.stringify({ 브랜드: 'synkbrief', 슬롯: '2026-12-09', 목소리: 'docs/마케팅/synkbrief_시험_20261205/음성/범수', 판: [] }));
    const 범수 = path.join(편, '음성', '범수');
    const vo = path.join(편, 'remotion', 'public', 'vo');
    wav(path.join(범수, 'N1.wav'), 사인(180)); wav(path.join(vo, 'N1.wav'), 사인(180)); // 옮긴 줄 — 같다
    wav(path.join(범수, 'N7.wav'), 사인(190)); wav(path.join(vo, 'N7.wav'), 사인(185)); // 다시 산 줄을 안 옮김 — 옛 판
    fs.writeFileSync(path.join(범수, 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', made: '2026-12-04T22:00:00Z', lines: [{ id: 'N1', src: 'N1.wav' }, { id: 'N7', src: 'N7.wav' }] }));
    const video = path.join(편, '최종.mp4');
    fs.writeFileSync(video, 'x');
    const 렌더 = Date.parse('2026-12-05T00:00:00Z'); // 영상은 줄보다 나중이라 「영상보다 나중」은 안 걸린다
    fs.utimesSync(video, 렌더 / 1000, 렌더 / 1000);
    const bundle = 묶음.load(편);
    const r = await 검사.voiceFindings(bundle, [video]);
    const by = Object.fromEntries(r.findings.map((f) => [f.code, f]));
    assert.equal(by['voice-newer'], undefined);
    assert.equal(by['voice-public-stale']?.level, '고칠 것');
    assert.match(by['voice-public-stale'].message, /1개 — N7/);
    wav(path.join(vo, 'N7.wav'), 사인(190)); // 옮기면 없다
    assert.equal((await 검사.voiceFindings(bundle, [video])).findings.some((f) => f.code === 'voice-public-stale'), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('⑭ 목소리 엉킴 — 목소리마다 프레임 가중 평균, 기본음 165Hz 이상인 목소리만 15%를 넘으면 고칠 것(남자 목소리는 결함 없이도 높다)', () => {
  const out = [
    'C:/e/vo/n1.wav\t엉킨 프레임   5.9% · 최악 3프레임 0.39 · 중앙 0.02 · 프레임 34 · 최고 음높이 594Hz ⚠ 높아 뒤집힐 수 있음 · 중앙 기본음 470Hz',
    'C:/e/vo/n3.wav\t엉킨 프레임  28.6% · 최악 3프레임 0.53 · 중앙 0.13 · 프레임 28 · 최고 음높이 617Hz ⚠ 높아 뒤집힐 수 있음 · 중앙 기본음 480Hz',
    'C:/e/vo/b1.wav\t엉킨 프레임  57.4% · 최악 3프레임 0.52 · 중앙 0.38 · 프레임 54 · 최고 음높이 178Hz · 중앙 기본음 120Hz',
    'C:/e/vo/s1.wav\t엉킨 프레임   0.0% · 최악 3프레임 0.10 · 중앙 0.01 · 프레임 40 · 최고 음높이 498Hz · 중앙 기본음 300Hz',
    'C:/e/vo/x.wav\t모음 없음',
  ].join('\n');
  const m = 검사.parseTangle(out);
  assert.deepEqual(m[path.resolve('C:/e/vo/n3.wav')], { pct: 28.6, frames: 28, f0: 480 });
  assert.equal(m[path.resolve('C:/e/vo/x.wav')], undefined);
  const files = [{ wav: 'C:/e/vo/n1.wav', voice: '하나' }, { wav: 'C:/e/vo/n3.wav', voice: '하나' }, { wav: 'C:/e/vo/b1.wav', voice: '범수' }, { wav: 'C:/e/vo/s1.wav', voice: '소진' }];
  assert.deepEqual(검사.tangledVoices(files, m), [{ voice: '하나', pct: 16.2, f0: 480, lines: 2 }], '범수 57%는 남자 목소리라 넘기고, 소진 0%는 깨끗하다');
});

test('⑭ 목소리 엉킴 — 기본음이 높게 잡히는 남자 목소리(일레븐 v4 Taehyung)는 이름으로 빼고, vo.json 「voice」 이름으로 묶는다(11-27 「키읔」)', (t) => {
  const out = [
    'C:/k/vo/f2.wav\t엉킨 프레임  49.4% · 최악 3프레임 0.60 · 중앙 0.35 · 프레임 77 · 최고 음높이 - · 중앙 기본음 308Hz',
    'C:/k/vo/f4.wav\t엉킨 프레임  47.8% · 최악 3프레임 0.65 · 중앙 0.34 · 프레임 67 · 최고 음높이 - · 중앙 기본음 271Hz',
    'C:/k/vo/n1.wav\t엉킨 프레임  28.6% · 최악 3프레임 0.53 · 중앙 0.13 · 프레임 28 · 최고 음높이 517Hz · 중앙 기본음 480Hz',
  ].join('\n');
  const m = 검사.parseTangle(out);
  const files = [
    { wav: 'C:/k/vo/f2.wav', voice: 'ElevenLabs v4 Taehyung' },
    { wav: 'C:/k/vo/f4.wav', voice: '모르' },
    { wav: 'C:/k/vo/n1.wav', voice: '하나' },
  ];
  assert.deepEqual(검사.tangledVoices(files, m), [{ voice: '하나', pct: 28.6, f0: 480, lines: 1 }], 'Taehyung · 모르(남자 캐릭터)는 넘기고, 하나는 그대로 걸린다');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '목소리이름-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const vo = path.join(dir, 'remotion', 'public', 'vo');
  fs.mkdirSync(vo, { recursive: true });
  for (const f of ['m1.wav', 'f1.wav']) fs.writeFileSync(path.join(vo, f), 'RIFF');
  fs.writeFileSync(path.join(vo, 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [{ id: 'm1', src: 'm1.wav' }, { id: 'f1', src: 'f1.wav', voice: 'ElevenLabs v4 Taehyung' }] }));
  const got = 검사.voiceFiles({ dir, repo: dir, prep: {} });
  assert.equal(got.find((v) => v.id === 'f1').declared, 'ElevenLabs v4 Taehyung');
  assert.equal(got.find((v) => v.id === 'm1').declared, undefined);
});

test('⑰ 소리 빈자리 — 합계 · 최장이 다 넘으면 고칠 것, 하나만 넘으면 확인할 것, 말 사이 쉼은 넘긴다(10-31 M19 · E17)', () => {
  const { gaps, judge } = require('../tools/소리빈자리.js');
  const 판정 = (runs, duration) => judge(gaps(runs.map(([start, end]) => ({ start, end })), duration));
  const 화날때 = 검사.gapFinding(판정([[5.85, 6.5], [7.22, 8.6], [8.67, 9.6], [12.05, 12.6], [12.68, 14.41], [17.19, 17.5], [17.9, 19.55], [22.23, 22.5], [25.07, 27.5]], 28.61));
  assert.equal(`${화날때.level}:${화날때.code}`, '고칠 것:audio-gap');
  assert.match(화날때.message, /합 9\.9초 · 최장 2\.4초\(5\.8~6\.5 · 7\.2~8\.6 · 8\.7~9\.6 · 12\.1~12\.6 · 12\.7~14\.4 · 17\.2~17\.5초 외 3곳\)/);
  assert.match(화날때.message, /영상 길이만큼 이어 깔고/);
  const 와요 = 검사.gapFinding(판정([[17.97, 19.61]], 20.01));
  assert.equal(`${와요.level}:${와요.code}`, '확인할 것:audio-gap');
  assert.match(와요.message, /일부러 둔 정적인지/);
  assert.equal(검사.gapFinding(판정([[1.16, 1.92], [7.48, 7.84], [13.86, 14.74], [15.39, 16.3]], 19.9)), null, '내 말투로 2.9 · 0.91은 넘긴다');
  assert.equal(검사.gapFinding(판정([], 20)), null);
});

test('⑱ 미학 맹검(11-08 · 11-10 설계 18): 모든 편은 결과가 있어야 하고, 기각 · 빠짐 · 맹검 뒤 바뀐 영상은 고칠 것, 기각의 「맹검판단」은 확인할 것, 답 빠짐은 막힌 증거 + 대체 눈 결과가 있어야 확인할 것', (t) => {
  // 11-12부터 ⑱ 기본은 권고(tools/lib/미학관문.js) — 이 시험은 옛 막음 판정을 보므로 SYNK_미학관문=막음을 켜고 끝나면 되돌린다
  const 앞스위치 = process.env.SYNK_미학관문;
  process.env.SYNK_미학관문 = '막음';
  t.after(() => { if (앞스위치 === undefined) delete process.env.SYNK_미학관문; else process.env.SYNK_미학관문 = 앞스위치; });
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'aesthetic-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 편 = (name, prep = {}) => { const dir = path.join(뿌리, name); fs.mkdirSync(path.join(dir, '게시'), { recursive: true }); return { name, dir, prep }; };
  const 결과쓰기 = (b, body) => fs.writeFileSync(path.join(b.dir, '게시', '미학맹검.json'), JSON.stringify(body));
  const 레벨 = (list) => list.map((f) => `${f.level}:${f.code}`);

  assert.deepEqual(레벨(검사.aestheticFindings(편('synkbrief_옛편_20261104'), [])), ['고칠 것:aesthetic-missing'], '이미 만들어 둔 비축 편도 묻는다(11-08 「그냥 지금부터 걸어」)');
  assert.deepEqual(레벨(검사.aestheticFindings(편('synkbrief_날짜없는편'), [])), ['고칠 것:aesthetic-missing']);
  assert.deepEqual(레벨(검사.aestheticFindings(편('synkbrief_새편_20261109'), [])), ['고칠 것:aesthetic-missing']);
  assert.deepEqual(레벨(검사.aestheticFindings(편('synkbrief_막힘_20261109', { 맹검못함: '아르곤 한도' }), [])), ['고칠 것:aesthetic-unverified'], '11-10 설계 18 — 「맹검못함」 글만으로는 못 넘는다(11-09 LAB 세 편)');

  const 기각편 = 편('synkbrief_기각_20261110');
  결과쓰기(기각편, { 만든때: new Date(Date.now() + 60_000).toISOString(), 낱장: [{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['[K7] 글자'] }, { 번호: '02', 판정: '고쳐서 냄', 점수: 6, 약점: ['끝'] }], 빠짐: ['03'] });
  assert.deepEqual(레벨(검사.aestheticFindings(기각편, [])), ['고칠 것:aesthetic-incomplete', '고칠 것:aesthetic-reject', '확인할 것:aesthetic-fix']);
  기각편.prep.맹검판단 = '빈 날 없음 — 가장 나은 판';
  assert.deepEqual(레벨(검사.aestheticFindings(기각편, [])), ['고칠 것:aesthetic-incomplete', '확인할 것:aesthetic-reject', '확인할 것:aesthetic-fix'], '「맹검판단」은 아르곤이 본 기각만 내린다 — 답 빠짐은 막힌 증거가 없으면 그대로 고칠 것');

  const 늦은편 = 편('synkbrief_늦음_20261110');
  결과쓰기(늦은편, { 만든때: new Date(Date.now() - 3_600_000).toISOString(), 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  const 영상 = path.join(늦은편.dir, '최종.mp4'); fs.writeFileSync(영상, 'x');
  assert.deepEqual(레벨(검사.aestheticFindings(늦은편, [영상])), ['고칠 것:aesthetic-stale'], '맹검 뒤 다시 렌더한 영상');
  assert.deepEqual(레벨(검사.aestheticFindings(늦은편, [])), [], '그대로 냄뿐이면 조용하다');

  // 11-10: 아르곤이 막혀 모든 화면 답이 빠진 결과가 남은 편 — 설계 18부터 「맹검판단」 · 「맹검못함」 글만으로는 안 넘는다. 다시 렌더한 판은
  // 다시 맹검하고(막히면 tools/미학맹검.js가 막힌 증거를 남긴다), 막힌 증거 + 대체 눈(GPT → Opus) 결과가 있어야 확인할 것
  const 빈편 = 편('LAB_빈결과_20261113');
  결과쓰기(빈편, { 만든때: new Date(Date.now() - 3_600_000).toISOString(), 낱장: [], 빠짐: ['01', '02', '03'] });
  const 새판 = path.join(빈편.dir, '최종.mp4'); fs.writeFileSync(새판, 'x');
  const 옛판 = path.join(빈편.dir, '옛판.mp4'); fs.writeFileSync(옛판, 'x'); fs.utimesSync(옛판, new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000));
  const 같이 = (prep, 영상) => 레벨(검사.aestheticFindings({ ...빈편, prep }, 영상));
  assert.deepEqual(같이({}, [새판]), ['고칠 것:aesthetic-stale']);
  assert.deepEqual(같이({ 맹검판단: '아르곤 줄 막힘' }, [새판]), ['고칠 것:aesthetic-stale'], '옛 판의 「맹검판단」은 다시 렌더한 판에 안 통한다');
  assert.deepEqual(같이({ 맹검못함: '아르곤 줄 막힘' }, [새판]), ['고칠 것:aesthetic-stale'], '다시 렌더한 판은 다시 맹검 — 막혀도 증거가 남아 대체 눈으로 넘어간다');
  assert.deepEqual(같이({}, [옛판]), ['고칠 것:aesthetic-incomplete']);
  assert.deepEqual(같이({ 맹검판단: '아르곤 줄 막힘' }, [옛판]), ['고칠 것:aesthetic-incomplete'], '막힌 증거가 없는 옛 결과 — 글만으로는 못 넘는다');
  assert.deepEqual(같이({ 맹검못함: '아르곤 줄 막힘' }, [옛판]), ['고칠 것:aesthetic-incomplete']);
  // 막힌 증거(미학맹검.js 「막힘」) + 대체 눈 결과(게시/미학맹검_대체.json)가 있으면 확인할 것
  const 막힌편 = 편('LAB_막힘대체_20261113', { 맹검못함: '11-09 아르곤 거절' });
  결과쓰기(막힌편, { 만든때: new Date(Date.now() - 60_000).toISOString(), 화면: [{ 번호: '01', 컷: '순간@1.20' }], 낱장: [], 빠짐: ['01'], 막힘: [{ 묶음: 1, 화면: ['01'], 꼴: '거절', 보낸때: '2026-11-09 17:36:24', 첫줄: '저는 그런 것을 하도록 프로그램되지 않았습니다.' }] });
  assert.deepEqual(레벨(검사.aestheticFindings(막힌편, [])), ['고칠 것:aesthetic-unverified']);
  fs.writeFileSync(path.join(막힌편.dir, '게시', '미학맹검_대체.json'), JSON.stringify({ 만든때: new Date().toISOString(), 눈: 'gpt', 적중: { 기각: '5/8' }, 화면: [{ 번호: '01', 컷: '순간@1.20' }], 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 7 }], 빠짐: [] }));
  assert.deepEqual(레벨(검사.aestheticFindings(막힌편, [])), ['확인할 것:aesthetic-substitute']);
  assert.deepEqual(레벨(검사.aestheticFindings(편('LAB_판단만_20261113', { 맹검판단: '빈 날 없음' }), [])), ['고칠 것:aesthetic-missing'], '결과가 아예 없으면 「맹검판단」만으로는 못 넘는다(그대로)');
  const { aestheticBlock } = require('../tools/lib/미학관문.js');
  assert.equal(aestheticBlock({ ...빈편, prep: { 맹검못함: '막힘' } }, [새판]), '맹검 뒤 영상 바뀜', '예약 큐 · 14시 게시도 같은 판정');
  assert.equal(aestheticBlock(막힌편, []), null);
  assert.equal(aestheticBlock({ ...빈편, prep: { 맹검판단: '막힘' } }, [새판]), '맹검 뒤 영상 바뀜');

  // 11-10 지마: 씨앗이 나간 뒤 원본 그림을 고쳐 나라 판본을 다시 렌더했다 — 맹검은 고친 그림의 판본 영상으로 다시 받는다. 그 기록의 「영상」이
  // 판본 영상이면(판본영상으로 넘김) 받고, 판본 영상이 맹검 뒤에 또 바뀌면 다시 맹검, 판본영상으로 안 넘기면 예전처럼 「다른 영상」
  const 돌림편 = 편('LAB_돌림고침_20261031');
  fs.mkdirSync(path.join(돌림편.dir, '게시', '판본', 'MN'), { recursive: true });
  const 씨앗판 = path.join(돌림편.dir, '게시', '01-mn', 'video.mp4');
  fs.mkdirSync(path.dirname(씨앗판), { recursive: true }); fs.writeFileSync(씨앗판, 'old'); fs.utimesSync(씨앗판, new Date(Date.now() - 86_400_000), new Date(Date.now() - 86_400_000));
  const 판본판 = path.join(돌림편.dir, '게시', '판본', 'MN', 'video.mp4');
  fs.writeFileSync(판본판, 'fixed'); fs.utimesSync(판본판, new Date(Date.now() - 600_000), new Date(Date.now() - 600_000));
  결과쓰기(돌림편, { 만든때: new Date(Date.now() - 60_000).toISOString(), 영상: [{ 파일: 'LAB_돌림고침_20261031/게시/판본/MN/video.mp4', 이름: 'video.mp4', 크기: 5 }],
    낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['[K26] 멈춘 그림'] }], 빠짐: [] });
  const 판단 = { 맹검판단: '맹은 고침 — 남은 지적은 LAB 그림체 틀' };
  assert.deepEqual(레벨(검사.aestheticFindings({ ...돌림편, prep: 판단 }, [씨앗판])), ['고칠 것:aesthetic-stale', '확인할 것:aesthetic-reject'], '판본영상을 안 넘기면 판본 맹검은 다른 영상');
  assert.deepEqual(레벨(검사.aestheticFindings({ ...돌림편, prep: 판단 }, [씨앗판], { 판본영상: [판본판] })), ['확인할 것:aesthetic-reject'], '고친 판본으로 받은 맹검 — 기각은 「맹검판단」으로 확인할 것');
  assert.deepEqual(레벨(검사.aestheticFindings({ ...돌림편, prep: {} }, [씨앗판], { 판본영상: [판본판] })), ['고칠 것:aesthetic-reject']);
  fs.utimesSync(판본판, new Date(), new Date(Date.now() + 5_000));
  assert.deepEqual(레벨(검사.aestheticFindings({ ...돌림편, prep: 판단 }, [씨앗판], { 판본영상: [판본판] })), ['고칠 것:aesthetic-stale', '확인할 것:aesthetic-reject'], '맹검한 판본 영상이 맹검 뒤 또 바뀌면 다시 맹검');
  assert.equal(aestheticBlock({ ...돌림편, prep: 판단 }, [씨앗판], { 판본영상: [판본판] }), '맹검 뒤 영상 바뀜', '예약 큐 · 14시 게시도 같은 판정');
});

// ── 같은 언어 묶음(11-10 — 돌림 ⑥ · ⑫ · ⑫-2) ──
test('⑫ 같은 언어 묶음 — 유튜브 같은 말은 24시간, 원장 languageGroup으로 묶고, 다른 플랫폼도 같은 말 두 계정은 24시간', () => {
  const yt = (account, language, time) => ({ account, platform: 'youtube', language, time });
  // 시드니 13:00 → 다음 날 오클랜드 13:00은 22시간: 예전 20시간 셈은 넘겼다
  const close = [yt('lab-au-youtube', 'en', '2026-11-20T13:00:00+11:00'), yt('lab-nz-youtube', 'en', '2026-11-21T13:00:00+13:00')];
  assert.deepEqual(검사.samePlatformFindings(close).map((f) => `${f.code}:${f.where}`), ['same-platform-close:lab-au-youtube · lab-nz-youtube']);
  assert.match(검사.samePlatformFindings(close)[0].message, /24시간 넘게 띄운다/);
  assert.deepEqual(검사.samePlatformFindings([close[0], yt('lab-nz-youtube', 'en', '2026-11-22T13:00:00+13:00')]), []);
  // 필리핀: 판은 필리핀어여도 원장 languageGroup en이면 영어 묶음과 함께 본다
  const ph = [yt('lab-us-youtube', 'en', '2026-11-20T13:00:00-05:00'), yt('lab-ph-youtube', 'fil', '2026-11-21T13:00:00+08:00')];
  assert.deepEqual(검사.samePlatformFindings(ph), [], '원장을 안 주면 판 언어로만 묶는다');
  assert.equal(검사.samePlatformFindings(ph, { accounts: { 'lab-ph-youtube': { language: 'fil', languageGroup: 'en' }, 'lab-us-youtube': { language: 'en' } } }).length, 1);
  // 유튜브 밖: 플랫폼 전체 20시간은 넘겼지만(22시간) 같은 말 두 계정
  const fb = (account, language, time) => ({ account, platform: 'facebook', language, time });
  const same = 검사.samePlatformFindings([fb('lab-a-facebook', 'es', '2026-11-20T13:00:00+00:00'), fb('lab-b-facebook', 'es', '2026-11-21T11:00:00+00:00')]);
  assert.deepEqual(same.map((f) => `${f.level}:${f.code}:${f.where}`), ['고칠 것:same-language-close:lab-a-facebook · lab-b-facebook']);
  assert.deepEqual(검사.samePlatformFindings([fb('lab-a-facebook', 'es', '2026-11-20T13:00:00+00:00'), fb('lab-b-facebook', 'ne', '2026-11-21T11:00:00+00:00')]), [], '말이 다르면 20시간이면 된다');
});

test('⑫-2 같은 언어 묶음의 같은 파일 — 같은 영상 지문 · 같은 표지 · 같은 첫 카드 · 끝 질문이면 고칠 것, 견줄 칸이 없으면 확인할 것', () => {
  const crypto = require('node:crypto');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-같은언어-'));
  try {
    const dir = path.join(root, 'docs', '마케팅', 'LAB_가_mn_20261101');
    const known = {
      'lab-us-youtube': { platform: 'youtube', countryCode: 'US', language: 'en', timeZone: 'America/New_York' },
      'lab-ca-youtube': { platform: 'youtube', countryCode: 'CA', language: 'en', timeZone: 'America/Toronto' },
      'lab-ph-youtube': { platform: 'youtube', countryCode: 'PH', language: 'fil', languageGroup: 'en', timeZone: 'Asia/Manila' },
      'lab-th-youtube': { platform: 'youtube', countryCode: 'TH', language: 'th', timeZone: 'Asia/Bangkok' },
    };
    const 줄 = (key, over = {}) => ({ 꼴: '판본글/1', 언어: 'en', 줄: [
      // 나라마다 낱말이 다른 글(11-11: 「Hello US!」 · 「Hello CA!」처럼 한 낱말만 바꾼 꼴은 이제 「바꿔 말한 꼴」 확인할 것이다)
      { id: 'h', 칸: '머리', 글: over.머리 || `${key}one ${key}two opening!` }, { id: 'q', 칸: '질문', 글: 'What does it mean?' },
      { id: 'e', 칸: '예문', 글: over.예문 || `An example in ${key}` }, { id: 'z', 칸: '끝질문', 글: over.끝질문 || `${key}three ${key}four ending?` }, { id: 'p', 칸: '게시글', 글: over.게시글 || `Caption ${key}` }] });
    const put = (key, { video = `${key}-video`, cover = `${key}-cover`, text = 줄(key), caption = `${key} caption` } = {}) => {
      const base = path.join(dir, '게시', '판본', key);
      fs.mkdirSync(base, { recursive: true });
      fs.writeFileSync(path.join(base, 'video.mp4'), video);
      fs.writeFileSync(path.join(base, 'cover.png'), cover);
      fs.writeFileSync(path.join(base, '글.json'), JSON.stringify(text));
      fs.writeFileSync(path.join(base, '원고.json'), caption);
      return { 언어: 'en', 파일: `게시/판본/${key}/video.mp4`, 표지: `게시/판본/${key}/cover.png`, 글: `게시/판본/${key}/글.json`, 원고: { youtube: `게시/판본/${key}/원고.json` } };
    };
    const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex');
    const 판본 = {};
    const bundle = { dir, repo: root, prep: { 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본 } }, accounts: known };
    const plate = (account, key, time) => ({ account, platform: 'youtube', language: known[account].language, time, raw: { 계정: account, 파일: 판본[key].파일, 시각: time, 돌림: true, 지문: sha(판본[key].파일) } });
    const codes = (list) => 검사.sameLanguageFindings(bundle, list).map((f) => `${f.level}:${f.code}:${f.where}`);
    const us = () => plate('lab-us-youtube', 'US', '2026-11-20T13:00:00-05:00');
    const ca = () => plate('lab-ca-youtube', 'CA', '2026-11-22T13:00:00-05:00');
    // 나라마다 다 다르면 통과
    판본.US = put('US'); 판본.CA = put('CA'); 판본.PH = put('PH'); 판본.TH = put('TH');
    assert.deepEqual(codes([us(), ca(), plate('lab-ph-youtube', 'PH', '2026-11-24T13:00:00+08:00'), plate('lab-th-youtube', 'TH', '2026-11-20T13:00:00+07:00')]), []);
    // 똑같은 영상 파일 — 미국 판본을 그대로 캐나다에
    판본.CA = put('CA', { video: 'US-video' });
    assert.deepEqual(codes([us(), ca()]), ['고칠 것:same-language-same-file:lab-us-youtube · lab-ca-youtube']);
    // 필리핀(판 fil · 묶음 en)에 미국 파일을 걸어도 잡는다. 태국(다른 말)은 같은 파일이어도 이 검사가 보지 않는다
    판본.CA = put('CA'); 판본.PH = put('PH', { video: 'US-video' }); 판본.TH = put('TH', { video: 'US-video' });
    assert.deepEqual(codes([us(), plate('lab-ph-youtube', 'PH', '2026-11-24T13:00:00+08:00'), plate('lab-th-youtube', 'TH', '2026-11-20T13:00:00+07:00')]), ['고칠 것:same-language-same-file:lab-us-youtube · lab-ph-youtube']);
    // 영상은 다른데 첫 카드 · 끝 질문 · 표지가 같다(지문만 다르게 만든 판)
    판본.CA = put('CA', { cover: 'US-cover', text: 줄('CA', { 머리: 'USone UStwo opening!', 끝질문: 'USthree USfour ending?' }) });
    const lines = 검사.sameLanguageFindings(bundle, [us(), ca()]);
    assert.deepEqual(lines.map((f) => `${f.level}:${f.code}`), ['고칠 것:same-language-same-lines']);
    assert.match(lines[0].message, /표지 · 첫 카드 · 끝 질문이\(가\) 같다/);
    // 표기만 다른 꼴(대소문자 · 문장부호 · 이모지 · 띄어쓰기)도 같은 글이다(11-11 P3-3)
    판본.CA = put('CA', { text: 줄('CA', { 머리: 'usone  ustwo — OPENING 😤' }) });
    const plain = 검사.sameLanguageFindings(bundle, [us(), ca()]);
    assert.deepEqual(plain.map((f) => `${f.level}:${f.code}`), ['고칠 것:same-language-same-lines']);
    assert.match(plain[0].message, /첫 카드이\(가\) 같다/);
    // 바꿔 말한 꼴(낱말 겹침이 절반 넘음)은 확인할 것 — 첫 카드 · 끝 질문만 보고, 가르치는 줄이 같은 예문 · 게시글은 겹침으로 가르지 않는다
    판본.US = put('US', { text: 줄('US', { 머리: 'He always told me “don’t”…', 예문: 'Last slice of pizza? 먹지 마! means do not eat', 끝질문: 'Who says this to you?' }) });
    판본.CA = put('CA', { text: 줄('CA', { 머리: 'He only ever told me “don’t”…', 예문: 'Last slice of poutine? 먹지 마! means do not eat', 끝질문: 'Tag a friend who never listens' }) });
    const para = 검사.sameLanguageFindings(bundle, [us(), ca()]);
    assert.deepEqual(para.map((f) => `${f.level}:${f.code}`), ['확인할 것:same-language-similar']);
    assert.match(para[0].message, /첫 카드\(낱말 겹침 \d+% — 「He always told me/);
    assert.doesNotMatch(para[0].message, /예문|끝 질문/);
    판본.US = put('US');
    // 판본 글에 견줄 칸이 없으면 눈으로 본다
    판본.CA = put('CA', { text: { 줄: ['캐나다'] } });
    assert.deepEqual(codes([us(), ca()]), ['확인할 것:same-language-unchecked:lab-us-youtube · lab-ca-youtube']);
    // LAB 편이 아니면 보지 않는다
    assert.deepEqual(검사.sameLanguageFindings({ ...bundle, prep: { 브랜드: 'PULSE' } }, [us(), ca()]), []);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('⑩-2 칸 시각 — 손으로 단 LAB 판이 그 계정 현지 칸에서 30분 넘게 벗어나면 확인할 것(이미 건 판 · 돌림 판 · 다른 브랜드는 안 본다)', () => {
  const acc = { 'lab-mm-tiktok': { platform: 'tiktok', timeZone: 'Asia/Yangon', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'] },
    'lab-instagram': { platform: 'instagram', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '퀴즈'] }, 'lab-old': { platform: 'tiktok' } };
  const bundle = { prep: { 브랜드: 'LAB' }, accounts: acc };
  const p = (account, time, raw = {}) => ({ account, platform: acc[account].platform, time, raw });
  const codes = (list, opts) => 검사.slotTimeFindings(bundle, list, opts).map((f) => f.level + ':' + f.code + ':' + f.where);
  // 한국 22:30 = 양곤 20:00 — 칸은 21:00
  assert.deepEqual(codes([p('lab-mm-tiktok', '2026-11-14T22:30:00+09:00')]), ['확인할 것:slot-time:lab-mm-tiktok']);
  assert.deepEqual(codes([p('lab-mm-tiktok', '2026-11-14T23:30:00+09:00'), p('lab-instagram', '2026-11-14T21:00:00+09:00'), p('lab-instagram', '2026-11-14T13:00:00+09:00')]), []);
  assert.deepEqual(codes([p('lab-mm-tiktok', '2026-11-14T22:30:00+09:00', { 돌림: true }), p('lab-old', '2026-11-14T22:30:00+09:00')]), [], '돌림 판은 rotation-slot이 보고, 칸이 없는 옛 계정은 안 본다');
  assert.deepEqual(codes([p('lab-mm-tiktok', '2026-11-14T22:30:00+09:00')], { posted: new Set(['lab-mm-tiktok']) }), [], '이미 건 판은 옮기지 않는다');
  assert.deepEqual(검사.slotTimeFindings({ prep: { 브랜드: 'PULSE' }, accounts: acc }, [p('lab-mm-tiktok', '2026-11-14T22:30:00+09:00')]), []);
});

// ⑭ 목소리 감속(12-02) — 줄 기록 · 음성/계획.json · 음성/*.py의 speed < 1 · tempo < 0.8 · atempo 0.x를 막는다
function 감속편(root, { voJson = {}, plan = null, py = null, prep = {} } = {}) {
  const 편 = path.join(root, 'docs', '마케팅', 'LAB_감속_20261202');
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(편, '게시'), { recursive: true });
  fs.writeFileSync(path.join(편, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 슬롯: '2026-12-06', 판: [], ...prep }));
  const vo = path.join(편, 'remotion', 'public', 'vo');
  const ids = Object.keys(voJson);
  for (const id of ids) {
    wav(path.join(vo, `${id}.wav`), 사인(220, 0.3, 0.3));
    fs.writeFileSync(path.join(vo, `${id}.json`), JSON.stringify(voJson[id]));
  }
  fs.writeFileSync(path.join(vo, 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', made: '2026-12-02T00:00:00Z', lines: ids.map((id) => ({ id, src: `${id}.wav` })) }));
  if (plan) { fs.mkdirSync(path.join(편, '음성'), { recursive: true }); fs.writeFileSync(path.join(편, '음성', '계획.json'), JSON.stringify(plan)); }
  if (py) { fs.mkdirSync(path.join(편, '음성'), { recursive: true }); fs.writeFileSync(path.join(편, '음성', '일레븐.py'), py); }
  return 묶음.load(편);
}

test('⑭ 목소리 감속 — 줄 기록 speed 0.72 · tempo 0.75, 음성/계획.json speed 0.8, 일레븐.py SPEED 0.75 + atempo는 고칠 것(voice-slowdown, 12-02)', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-감속-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const py = [
    '# 12-01: atempo=0.5로 늦췄다가 되돌림 — 주석은 세지 않는다',
    "SPEED = {'f2': 0.75, 'f3': 1.0}",
    'import subprocess',
    "af = 'loudnorm' + (',atempo=%s' % SPEED[k] if k in SPEED else '')  # atempo=0.6 주석도 세지 않는다",
  ].join('\n');
  const bundle = 감속편(root, {
    voJson: {
      a1: { source: { speed: 0.72, settings: { tempo: 1 } } },
      a2: { source: { speed: 1, settings: { tempo: 0.75 } } },
      a3: { tempo: 0.7 },
      a4: { source: { speed: 1, settings: { tempo: 0.9 } } },
    },
    plan: { defaults: { tempo: 1 }, lines: [{ id: 'p1', text: '천천히', speed: 0.8 }, { id: 'a1', text: '중복', speed: 0.72 }, { id: 'p2', text: '보통', tempo: 0.85 }] },
    py,
  });
  const video = path.join(bundle.dir, '게시', 'video.mp4');
  fs.writeFileSync(video, 'x');
  const r = await 검사.voiceFindings(bundle, [video]);
  const slow = r.findings.filter((f) => f.code === 'voice-slowdown');
  assert.equal(slow.length, 1);
  assert.equal(slow[0].level, '고칠 것');
  const m = slow[0].message;
  assert.match(m, /^목소리 과감속\/atempo 감속 — /);
  assert.match(m, /ffmpeg atempo 감속 2줄: a1\(speed 0\.72\) · p1\(speed 0\.8\)/, '같은 id(a1)는 계획 줄에서 다시 세지 않는다');
  assert.match(m, /Typecast tempo 0\.8 미만 2줄: a2\(tempo 0\.75\) · a3\(tempo 0\.7\)/);
  assert.match(m, /별도 음성 스크립트 감속: 일레븐\.py:f2=0\.75/);
  assert.doesNotMatch(m, /a4|p2|f3|0\.5|0\.6\b/, '정상 줄 · 1.0 · 주석 속 atempo는 세지 않는다');
  assert.match(m, /speed를 빼고 Typecast tempo 0\.8~1\.0으로 다시 굽는다/);
  assert.match(m, /일부러 둔 속도면 준비\.json 「목소리속도판단」에 까닭$/);
  // 「목소리속도판단」이 있으면 확인할 것
  bundle.prep.목소리속도판단 = '로봇 역이라 일부러 늦췄다';
  const 판단 = (await 검사.voiceFindings(bundle, [video])).findings.find((f) => f.code === 'voice-slowdown');
  assert.equal(판단.level, '확인할 것');
  assert.match(판단.message, / · 「목소리속도판단」: 로봇 역이라 일부러 늦췄다$/);
});

test('⑭ 목소리 감속 — 별도 스크립트의 atempo=0.x 직접 값도 잡고, 정상(tempo 0.85 · speed 1 · SPEED = {})은 걸지 않는다', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-감속정상-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bundle = 감속편(root, {
    voJson: { m1: { source: { speed: 1, settings: { tempo: 0.85 } } }, m2: { source: { speed: 1.1, settings: { tempo: 1 } } } },
    plan: { defaults: { tempo: 1 }, lines: [{ id: 'm1', text: '천천히', tempo: 0.85, speed: 1 }, { id: 'm2', text: '보통', speed: 1.1 }] },
    py: ['# 12-02: atempo 감속 금지(유호님 지시) — 원래 속도 그대로 쓴다', 'SPEED = {}', "af = 'loudnorm' + (',atempo=%s' % SPEED[k] if k in SPEED else '')"].join('\n'),
  });
  const video = path.join(bundle.dir, '게시', 'video.mp4');
  fs.writeFileSync(video, 'x');
  const r = await 검사.voiceFindings(bundle, [video]);
  assert.equal(r.findings.some((f) => f.code === 'voice-slowdown'), false, JSON.stringify(r.findings));
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), []);
  // 직접 적은 atempo=0.66은 SPEED 표 없이도 걸린다
  fs.writeFileSync(path.join(bundle.dir, '음성', '느리게.py'), "subprocess.run(['ffmpeg', '-af', 'atempo=0.66', out])\nok = 'atempo=1.1'\n");
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), ['느리게.py:atempo=0.66']);
  // atempo를 안 쓰는 스크립트의 SPEED 표는 감속이 아니다
  fs.writeFileSync(path.join(bundle.dir, '음성', '느리게.py'), "SPEED = {'x': 0.5}\nprint(SPEED)\n");
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), []);
  // 계획의 defaults tempo가 0.8 밑이면 tempo를 안 적은 줄도 걸린다(나레이션굽기와 같은 물려받기)
  fs.writeFileSync(path.join(bundle.dir, '음성', '계획.json'), JSON.stringify({ defaults: { tempo: 0.75 }, lines: [{ id: 'q1', text: '가' }, { id: 'q2', text: '나', tempo: 0.9 }] }));
  assert.deepEqual(검사.planSlowdown(bundle.dir).tempo, ['q1(tempo 0.75)']);
  // 「줄」 배열 · versions 꼴도 읽는다
  fs.writeFileSync(path.join(bundle.dir, '음성', '계획.json'), JSON.stringify({ versions: { a: { lines: [{ id: 'v1', speed: 0.9 }] }, b: { lines: [{ id: 'v1', speed: 0.9 }] } } }));
  assert.deepEqual(검사.planSlowdown(bundle.dir).speed, ['v1(speed 0.9)']);
  fs.writeFileSync(path.join(bundle.dir, '음성', '계획.json'), JSON.stringify({ 줄: [{ id: 'k1', tempo: '0.7' }] }));
  assert.deepEqual(검사.planSlowdown(bundle.dir).tempo, ['k1(tempo 0.7)']);
});

test('⑭ 목소리 감속 — 일레븐.py 문자열 속 #(take#1.wav) 뒤의 atempo=0.66을 놓치지 않고, 문자열 밖 # 주석 속 atempo · SPEED는 여전히 세지 않는다', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-감속샵-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const py = 'import subprocess\nsubprocess.run(["ffmpeg", "-i", "take#1.wav", "-af", "atempo=0.66", out])\n';
  const bundle = 감속편(root, { voJson: { m1: { source: { speed: 1, settings: { tempo: 0.9 } } } }, py });
  const video = path.join(bundle.dir, '게시', 'video.mp4');
  fs.writeFileSync(video, 'x');
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), ['일레븐.py:atempo=0.66'], '문자열 속 #가 같은 줄 뒤의 감속을 지우지 않는다');
  const slow = (await 검사.voiceFindings(bundle, [video])).findings.filter((f) => f.code === 'voice-slowdown');
  assert.equal(slow.length, 1);
  assert.equal(slow[0].level, '고칠 것');
  assert.match(slow[0].message, /별도 음성 스크립트 감속: 일레븐\.py:atempo=0\.66/);
  const py파일 = path.join(bundle.dir, '음성', '일레븐.py');
  // 문자열 밖 # 주석 속 atempo=0.66 · SPEED 표는 세지 않는다(줄 전체 주석 · 줄 끝 주석 · 따옴표가 든 주석 모두)
  fs.writeFileSync(py파일, [
    'import subprocess',
    "# SPEED = {'m1': 0.7}",
    "subprocess.run(['ffmpeg', '-i', 'take#1.wav', out])  # atempo=0.66 은 쓰지 않는다",
    "af = 'loudnorm'  # don't: atempo=0.5 · SPEED = {'m2': 0.6}",
  ].join('\n'));
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), []);
  assert.equal((await 검사.voiceFindings(bundle, [video])).findings.some((f) => f.code === 'voice-slowdown'), false);
  // 역슬래시로 닫히지 않은 따옴표 · 세 따옴표 안의 홑따옴표와 #도 문자열로 남긴다
  fs.writeFileSync(py파일, "label = 'it\\'s take #2'; af = 'atempo=0.7'\n");
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), ['일레븐.py:atempo=0.7']);
  fs.writeFileSync(py파일, "af = '''-i take '#4' -af atempo=0.75'''\n");
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), ['일레븐.py:atempo=0.75']);
  fs.writeFileSync(py파일, 'DOC = """여러 줄\n# 문자열 안 #\n"""\naf = "x" # atempo=0.5\n');
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), [], '여러 줄 문자열이 끝난 뒤의 주석은 걷는다');
  // stripPythonComments — 문자열은 그대로, 문자열 밖 주석만 걷고 줄바꿈은 남긴다
  assert.equal(검사.stripPythonComments('a = "x#y"  # 주석\n# 줄 주석\nb = \'#\'\n'), 'a = "x#y"  \n\nb = \'#\'\n');
  assert.equal(검사.stripPythonComments("s = 'a\\'#b' # c"), "s = 'a\\'#b' ");
  assert.equal(검사.stripPythonComments('t = """x\n#y\n""" # z\r\nu = 1'), 't = """x\n#y\n""" \r\nu = 1');
});

test('⑭ 목소리 감속 — 일레븐.py의 파이썬 숫자 리터럴 전체를 읽어 .7 · 7e-1은 감속으로 잡고, 0.2e1(=2.0) · 1.2 · 1.0 · 0은 감속으로 보지 않는다', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-감속수-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const 쓰기 = (...줄) => fs.writeFileSync(path.join(bundle.dir, '음성', '일레븐.py'), 줄.join('\n') + '\n');
  const 사용 = "af = 'loudnorm' + (',atempo=%s' % SPEED[k] if k in SPEED else '')";
  const bundle = 감속편(root, { voJson: { m1: { source: { speed: 1, settings: { tempo: 0.9 } } } }, py: [`SPEED = {'m1': .7, 'm2': 7e-1}`, 사용].join('\n') });
  const video = path.join(bundle.dir, '게시', 'video.mp4');
  fs.writeFileSync(video, 'x');
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), ['일레븐.py:m1=.7', '일레븐.py:m2=7e-1'], '앞 0 없는 소수 · 지수 표기 감속을 놓치지 않는다');
  const slow = (await 검사.voiceFindings(bundle, [video])).findings.filter((f) => f.code === 'voice-slowdown');
  assert.equal(slow.length, 1);
  assert.match(slow[0].message, /별도 음성 스크립트 감속: 일레븐\.py:m1=\.7 · 일레븐\.py:m2=7e-1/);
  // 0.2e1은 2.0(가속) — 앞 0.2만 읽어 감속으로 오탐하지 않는다
  쓰기(`SPEED = {'m3': 0.2e1, 'm4': 1.2}`, 사용, "subprocess.run(['ffmpeg', '-af', 'atempo=0.2e1', out])");
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), []);
  assert.equal((await 검사.voiceFindings(bundle, [video])).findings.some((f) => f.code === 'voice-slowdown'), false);
  // 1.0 · 1. · 0 · 0.0은 감속이 아니고, atempo=.5 · 5E-1 · 0.66은 감속이다
  쓰기(`SPEED = {'a': 1.0, 'b': 1., 'c': 0, 'd': 0.0}`, 사용, "x = 'atempo=1.0'", "y = 'atempo=0'");
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), []);
  쓰기("x = 'atempo=.5'", "y = 'atempo=5E-1'", "z = 'atempo=0.66'");
  assert.deepEqual(검사.scanVoiceScriptSlowdown(bundle.dir), ['일레븐.py:atempo=.5', '일레븐.py:atempo=5E-1', '일레븐.py:atempo=0.66']);
});

// ── 같은 영상을 함께 쓰는 돌림 아닌 판과 돌림 판(12-03) ──
// lab-cn-xiaohongshu(돌림 아닌 판)와 돌림 판 lab-cn-douyin이 게시/판본/CN/video.mp4 하나를 쓴다. 고치기 전에는 무거운 검사가 돌림 아닌 판만
// 보고 「판」에 돌림 판을 빠뜨려 예약큐가 방금 검사한 판을 「검사 뒤 판이 더해짐」으로 헛막았고, 돌림 아닌 판만 나갔으면 두 쪽이 서로 미뤄
// 그 영상이 검사에서 아예 빠졌다. 영상 · 글자 인식은 부르지 않고 run과 같은 차례(videoGroups → videoChecks)만 본다.
const 공유지금 = Date.parse('2026-12-03T12:00:00+09:00');
function 공유편(t, { 지난판 = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-공유-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tools'));
  fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
  const cn = { brand: 'LAB', language: 'zh-Hans', timeZone: 'Asia/Shanghai', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'] };
  fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-cn-xiaohongshu': { ...cn, platform: 'xiaohongshu', dailyLine: 'LAB 두 채널', rotationSeed: true },
    'lab-cn-douyin': { ...cn, platform: 'douyin', dailyLine: 'LAB 나라별' } } }));
  // 나간 판은 지난 시각 · 게시됨, 나머지는 아직 안 온 시각
  const 시각 = (account) => (지난판.includes(account) ? '2026-12-01T13:00:00+08:00' : '2026-12-05T13:00:00+08:00');
  const dir = 편만들기(root, 'LAB_공유_cn_20261201', { 브랜드: 'LAB', 슬롯: '2026-12-01', 판: [
    { 계정: 'lab-cn-xiaohongshu', 파일: '게시/판본/CN/video.mp4', 시각: 시각('lab-cn-xiaohongshu') },
    { 계정: 'lab-cn-douyin', 파일: '게시/판본/CN/video.mp4', 시각: 시각('lab-cn-douyin'), 돌림: true },
  ] }, { '게시/판본/CN/video.mp4': 'cn-video' });
  if (지난판.length) fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: 지난판.map((계정) => ({ 계정, 상태: '게시됨' })) }));
  const bundle = 묶음.load(dir);
  const posted = new Map(지난판.map((계정) => [계정, '게시됨']));
  return { root, dir, bundle, video: path.join(dir, '게시', '판본', 'CN', 'video.mp4'),
    jobs: 검사.videoChecks(검사.videoGroups(묶음.plates(bundle)), { posted, now: 공유지금 }) };
}
// run이 「검사」.파일에 남기는 꼴(경로 · 판 · 크기 · 수정 · 지문 · 오디오 실측)
const 공유기록 = (bundle, jobs) => jobs.map((job) => {
  const st = fs.statSync(job.file);
  return { 경로: 묶음.rel(bundle, job.file), 판: job.판, 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(),
    sha256: require('node:crypto').createHash('sha256').update(fs.readFileSync(job.file)).digest('hex'), 오디오비트레이트: [{ channels: 2, actualBps: 333421 }] };
});
// 그 기록을 준비.json 「검사」에 적고 tools/예약큐.js가 이 편에서 「검사 뒤 판이 더해짐」으로 본 계정을 돌려준다
function 예약큐더해짐(root, dir, 파일) {
  const file = path.join(dir, '게시', '준비.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), 검사: { 결과: '통과', 파일 } }));
  const r = require('node:child_process').spawnSync(process.execPath, [path.resolve(__dirname, '..', 'tools', '예약큐.js'),
    '--폴더', path.join(root, 'docs', '마케팅'), '--지금', '2026-12-03T12:00+09:00', '--json'],
  { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(root, '큐상태'), SYNK_HERMES_EXE: 'file:' + path.join(root, '보낸글.txt') } });
  assert.equal(r.status, 0, r.stderr);
  const rows = [];
  const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.folder === path.basename(dir)) rows.push(v); Object.values(v).forEach(walk); } };
  walk(JSON.parse(r.stdout));
  assert.ok(rows.length, '예약큐 결과에 이 편 줄이 있다');
  assert.ok(rows.every((x) => !x.added === !/검사 뒤 .*판이 더해짐/.test(x.checkWhy || '')));
  return [...new Set(rows.flatMap((x) => x.added || []))];
}

test('같은 영상을 쓰는 돌림 아닌 판과 돌림 판 ① — 파일은 한 번만 재고 「판」에 두 계정을 다 남겨, 예약큐가 방금 검사한 돌림 판을 「검사 뒤 판이 더해짐」으로 헛막지 않는다', (t) => {
  const { root, dir, bundle, video, jobs } = 공유편(t);
  assert.deepEqual(jobs.map((j) => [j.file, j.light, j.allowHan, j.판]), [[video, false, true, ['lab-cn-xiaohongshu', 'lab-cn-douyin']]]);
  assert.deepEqual(예약큐더해짐(root, dir, 공유기록(bundle, jobs)), []);
  assert.deepEqual(예약큐더해짐(root, dir, 공유기록(bundle, jobs.map((j) => ({ ...j, 판: ['lab-cn-xiaohongshu'] })))), ['lab-cn-douyin'], '고치기 전 기록(돌림 아닌 판만)은 헛막혔다');
  // 한자 허용도 두 쪽 판을 합쳐 본다 — 돌림 아닌 판이 한자 판이 아니어도 같은 파일을 쓰는 돌림 판이 중국어면 화면 한자를 글자로 읽는다
  const hand = (account, language, 돌림) => ({ account, platform: 'youtube', language, time: '2026-12-05T13:00:00+08:00', raw: { 돌림 }, video: { path: video, exists: true } });
  const mixed = 검사.videoChecks(검사.videoGroups([hand('lab-th-youtube', 'th', false), hand('lab-tw-youtube', 'zh-Hant', true)]), { now: 공유지금 });
  assert.deepEqual(mixed.map((j) => [j.light, j.allowHan, j.판]), [[false, true, ['lab-th-youtube', 'lab-tw-youtube']]]);
});

test('같은 영상을 쓰는 돌림 아닌 판과 돌림 판 ② — 돌림 아닌 판은 이미 나갔고 돌림 판은 아직이면 그 영상을 건너뛰지 않고 재며 「판」에 돌림 판이 든다', (t) => {
  const { root, dir, bundle, video, jobs } = 공유편(t, { 지난판: ['lab-cn-xiaohongshu'] });
  assert.deepEqual(jobs.map((j) => [j.file, j.light, j.판]), [[video, false, ['lab-cn-xiaohongshu', 'lab-cn-douyin']]]);
  assert.deepEqual(예약큐더해짐(root, dir, 공유기록(bundle, jobs)), []);
  assert.deepEqual(예약큐더해짐(root, dir, []), ['lab-cn-douyin'], '고치기 전에는 두 쪽이 서로 미뤄 기록이 비었고 아직 걸 돌림 판이 검사 밖이었다');
  // 거꾸로 돌림 판만 나갔어도 아직 걸 돌림 아닌 판이 있으니 잰다
  assert.deepEqual(공유편(t, { 지난판: ['lab-cn-douyin'] }).jobs.map((j) => j.판), [['lab-cn-xiaohongshu', 'lab-cn-douyin']]);
});

test('같은 영상을 쓰는 돌림 아닌 판과 돌림 판 ③ — 두 판이 다 나갔으면 전처럼 다시 재지 않는다', (t) => {
  assert.deepEqual(공유편(t, { 지난판: ['lab-cn-xiaohongshu', 'lab-cn-douyin'] }).jobs, []);
});

// ── 12-03 교차 검수(lab-automation-4tracks-20261203) GB1 · GB5 — 두 채널 자동 판(「두채널자동」) ──
// 두 채널 자동 판은 「돌림」이 없는 나라 판본 판이다(tools/두채널편성.js). LAB 두 채널 계정은 이야기 원본을 21:00 칸(원장 칸 형식은 노래)에 건다.
const 두채널계정 = { brand: 'LAB', platform: 'xiaohongshu', countryCode: 'CN', language: 'zh-Hans', timeZone: 'Asia/Shanghai', dailyTimes: ['13:00', '21:00'],
  dailyFormats: ['이야기', '노래'], dailyTimesFrom: '미정', dailyLine: 'LAB 두 채널', rotationSeed: true, postRouteVerified: true };

test('⑩ 두 채널 자동 판(GB1) — 영상 지문은 그대로인데 CN 판본 뜻 검수가 고칠 것이면 rotation-version-check, 통과면 21:00 이야기 판도 rotation-slot 없이 넘긴다', (t) => {
  const crypto = require('node:crypto');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-두채널-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'docs', '마케팅', 'LAB_물고기_mn_20261101');
  fs.mkdirSync(path.join(dir, '게시', '판본', 'CN'), { recursive: true });
  const video = path.join(dir, '게시', '판본', 'CN', 'video.mp4');
  const text = path.join(dir, '게시', '판본', 'CN', '글.json');
  fs.writeFileSync(video, 'cn-video');
  fs.writeFileSync(text, '{"줄":["鱼"]}');
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const known = { 'lab-cn-xiaohongshu': { ...두채널계정 } };
  const 판본 = { CN: { 언어: 'zh-Hans', 파일: '게시/판본/CN/video.mp4', 글: '게시/판본/CN/글.json',
    검수: { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) }, 현지어: { 결과: '통과', 지문: sha(text) } } } };
  const prep = { 브랜드: 'LAB', 돌림: { 형식: '이야기', 쓸날: '2026-11-01', 판본 } };
  const bundle = { dir, repo: root, prep, accounts: known };
  const time = '2026-12-10T21:00:00+08:00';
  const plate = (raw = {}) => ({ account: 'lab-cn-xiaohongshu', platform: 'xiaohongshu', time,
    raw: { 계정: 'lab-cn-xiaohongshu', 파일: '게시/판본/CN/video.mp4', 시각: time, 지문: sha(video), 두채널자동: true, ...raw } });
  const ledger = { labRotation: { 판본검수: ['뜻', '글자'] } };
  const find = (list, results = []) => 검사.rotationFindings(bundle, list, { ledger, results });

  // 통과 상태 — 21:00 이야기 판이어도 칸 형식(노래)으로 막지 않는다. 같은 자리의 돌림 판은 전처럼 rotation-slot이다
  assert.deepEqual(find([plate()]), [], '통과한 두 채널 자동 판은 조용하다');
  assert.deepEqual(codes(find([plate({ 두채널자동: undefined, 돌림: true })])), ['고칠 것:rotation-slot'], '돌림 판의 칸 셈은 그대로');

  // 영상 지문은 그대로인데 CN 판본 뜻 검수를 「고칠 것」으로 바꿨다
  판본.CN.검수.뜻 = { 결과: '고칠 것', 지문: sha(text) };
  const fix = find([plate()]);
  assert.deepEqual(codes(fix), ['고칠 것:rotation-version-check']);
  assert.match(fix[0].message, /판본 CN: 뜻 검수 고칠 것/);
  // 걸린 판이면 확인할 것(걸린 뒤 판본 무효) — 다시 다는 길은 두 채널 편성이다
  const booked = find([plate()], [{ 계정: 'lab-cn-xiaohongshu', 상태: '예약됨', 지문: sha(video) }]);
  assert.deepEqual(codes(booked), ['확인할 것:rotation-version-booked']);
  assert.match(booked[0].message, /판에서 빼고 node tools\/두채널편성\.js --쓰기/);
  assert.doesNotMatch(booked[0].message, /돌림표\.js/);
  assert.deepEqual(find([plate()], [{ 계정: 'lab-cn-xiaohongshu', 상태: '게시됨', 지문: sha(video) }]), [], '이미 나간 판은 안 본다');
  판본.CN.검수.뜻 = { 결과: '통과', 지문: sha(text) };

  // 걸린 뒤 다시 구운 판 · 쓸날 전 판도 돌림 판과 같이 본다
  assert.deepEqual(codes(find([plate()], [{ 계정: 'lab-cn-xiaohongshu', 상태: '예약됨', 지문: 'old-sha' }])), ['확인할 것:rotation-version-booked']);
  prep.돌림.쓸날 = '2026-12-11';
  const early = find([plate()]);
  assert.deepEqual(codes(early), ['고칠 것:rotation-ready-day']);
  assert.match(early[0].message, /두채널편성\.js --쓰기로 다시 짠다/);
  prep.돌림.쓸날 = '2026-11-01';
  // 판본 파일이 아닌 판 · 판본이 없는 편도 막는다
  assert.deepEqual(codes(find([plate({ 파일: '게시/다른.mp4' })])), ['고칠 것:rotation-version-file']);
  // 두채널자동도 돌림도 아닌 판은 이 검사가 보지 않는다
  assert.deepEqual(find([plate({ 두채널자동: undefined })]), []);
});

test('영상 검사 차례(GB5) — 이미 나간 씨앗 판 + 안 나간 두채널자동 CN 판만 있으면 새 CN 파일만 재고 옛 씨앗 파일은 건너뛴다', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '올리기전검사-씨앗-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tools'));
  fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-instagram': { brand: 'LAB', platform: 'instagram', language: 'mn', timeZone: 'Asia/Ulaanbaatar', dailyLine: 'LAB 몽골', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], rotationSeed: true },
    'lab-cn-xiaohongshu': { ...두채널계정 } } }));
  const 판 = [
    { 계정: 'lab-instagram', 파일: '01-ig-fb-mn/video.mp4', 시각: '2026-11-01T20:00:00+08:00' },
    { 계정: 'lab-cn-xiaohongshu', 파일: '게시/판본/CN/video.mp4', 시각: '2026-12-05T21:00:00+08:00', 두채널자동: true },
  ];
  const dir = 편만들기(root, 'LAB_물고기_mn_20261101', { 브랜드: 'LAB', 슬롯: '2026-11-01', 판 }, { '01-ig-fb-mn/video.mp4': 'seed-video', '게시/판본/CN/video.mp4': 'cn-video' });
  fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-instagram', 상태: '게시됨' }] }));
  const bundle = 묶음.load(dir);
  const groups = 검사.videoGroups(묶음.plates(bundle));
  assert.equal(groups.versionVideos.size, 0, '두채널자동 판은 돌림 판이 아니라 videos에 든다');
  const jobs = 검사.videoChecks(groups, { posted: new Map([['lab-instagram', '게시됨']]), now: 공유지금 });
  assert.deepEqual(jobs.map((j) => [j.file, j.light, j.판]), [[path.join(dir, '게시', '판본', 'CN', 'video.mp4'), false, ['lab-cn-xiaohongshu']]]);

  // 두 판이 다 나갔으면(검사할 새 영상이 없다) 전처럼 둘 다 잰다 — 단일 영상 편을 다시 볼 때의 기존 동작
  const all = 검사.videoChecks(groups, { posted: new Map([['lab-instagram', '게시됨'], ['lab-cn-xiaohongshu', '게시됨']]), now: Date.parse('2026-12-06T00:00:00+09:00') });
  assert.deepEqual(all.map((j) => j.판), [['lab-instagram'], ['lab-cn-xiaohongshu']]);
  // 씨앗 판이 아직 안 나갔으면 씨앗 파일도 잰다
  assert.equal(검사.videoChecks(groups, { posted: new Map(), now: 공유지금 }).length, 2);
});

// ㉗ 소리 박자(12-07 Track D) — 2주 기록 전용: 올리기 전 검사의 결과를 바꾸지 않는다
test('㉗ 소리 박자: soundRhythmFindings를 내보내고, 시험 안에서는 조용히 건너뛰며 고칠 것을 내지 않는다', async () => {
  const 검사 = require('../tools/올리기전검사.js');
  assert.equal(typeof 검사.soundRhythmFindings, 'function');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '소리박자연결-'));
  try {
    fs.mkdirSync(path.join(dir, '게시'));
    const file = path.join(dir, '게시', 'final.mp4');
    fs.writeFileSync(file, 'x');
    const bundle = { dir, name: path.basename(dir), prep: { 브랜드: 'LAB' } };
    assert.deepEqual(await 검사.soundRhythmFindings(bundle, [file], { save: false }), []);
    const 걸림 = await 검사.soundRhythmFindings(bundle, [file], { save: false, 분석: () => ({ 파일: { 오디오있음: true }, 음향: { 최장단조구간초: 9 }, 효과음: { 분석가능: true } }) });
    assert.deepEqual(걸림.map((f) => [f.level, f.code]), [['기록', 'sound-rhythm-monotone']]);
    assert.ok(걸림.every((f) => f.level !== 규칙.FIX && f.level !== 규칙.LOOK));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ㉗ 12-07 교차 검수 회귀 — 기록 전용 관문은 어떤 오류로도 검사를 깨지 않고, 끄기 두 길은 「건너뜀」 기록과 같다
test('㉗ 소리 박자 교차 검수 P1: 관문이 던져도 기록 한 줄만 남기고 검사를 깨지 않는다', async () => {
  const 검사 = require('../tools/올리기전검사.js');
  const r = await 검사.소리박자안전({ dir: os.tmpdir() }, [], {}, async () => { throw Object.assign(new Error('ENOENT: 영상이 사라졌다\n둘째 줄'), { code: 'ENOENT' }); });
  assert.deepEqual(r.map((f) => [f.level, f.code]), [['기록', 'sound-rhythm-failed']]);
  assert.match(r[0].message, /ENOENT: 영상이 사라졌다\)/);
  assert.ok(r.every((f) => f.level !== 규칙.FIX && f.level !== 규칙.LOOK));
  assert.deepEqual(await 검사.소리박자안전({}, [], {}, () => undefined), []);
  const 정상 = [{ level: '기록', code: 'sound-rhythm-monotone' }];
  assert.deepEqual(await 검사.소리박자안전({}, [], {}, async () => 정상), 정상);
});

test('㉗ 소리 박자 교차 검수: SYNK_소리박자=끔도 「건너뜀」에 남고, 둘 다 없으면 그대로다', () => {
  const 검사 = require('../tools/올리기전검사.js');
  const 옛 = process.env.SYNK_소리박자;
  try {
    delete process.env.SYNK_소리박자;
    assert.equal(검사.소리박자끔({}), false);
    assert.deepEqual(검사.건너뜀목록({}), []);
    assert.deepEqual(검사.건너뜀목록({ skipSoundRhythm: true, skipOcr: true }), ['글자 인식', '소리 박자']);
    process.env.SYNK_소리박자 = '끔';
    assert.equal(검사.소리박자끔({}), true);
    assert.deepEqual(검사.건너뜀목록({}), ['소리 박자']);
  } finally { if (옛 === undefined) delete process.env.SYNK_소리박자; else process.env.SYNK_소리박자 = 옛; }
});

test('12-07 교차 검수 GC1 — 몽골 B안 칸 형식: 준비.json 형식과 그 시각 열린 칸 형식이 다르면(09:00 ↔ 14:00 맞바꿈) slot-format-mismatch 고칠 것', () => {
  const 몽골 = { platform: 'instagram', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'],
    dailyTimesFrom: '2026-11-13', dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' },
    dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' }] };
  const accounts = { 'lab-instagram': 몽골 };
  const p = (time, raw = {}) => ({ account: 'lab-instagram', platform: 'instagram', time, raw });
  const codes = (prep, list, opts) => 검사.slotTimeFindings({ prep: { 브랜드: 'LAB', ...prep }, accounts }, list, opts).map((f) => `${f.level}:${f.code}:${f.where}`);
  // 한국 09:00 = 울란바토르 08:00 손글씨이름 칸에 오팔린실사 편, 14:00 = 13:00 오팔린실사 칸에 손글씨이름 편 — 둘 다 고칠 것
  assert.deepEqual(codes({ 형식: '오팔린실사' }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  assert.deepEqual(codes({ 포맷: '손글씨이름' }, [p('2026-12-08T14:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  const 글 = 검사.slotTimeFindings({ prep: { 브랜드: 'LAB', 형식: '오팔린실사' }, accounts }, [p('2026-12-08T09:00:00+09:00')])[0].message;
  assert.match(글, /08:00 손글씨이름 칸/);
  assert.match(글, /오팔린실사 칸\(현지 13:00\)/);
  // 맞는 칸이면 조용하다
  assert.deepEqual(codes({ 형식: '오팔린실사' }, [p('2026-12-08T14:00:00+09:00')]), []);
  assert.deepEqual(codes({ 형식: '손글씨이름' }, [p('2026-12-08T09:00:00+09:00')]), []);
  // 이야기 편이 아침 손글씨이름 칸에 들어도 고칠 것, 21:00 이야기 칸이면 조용하다
  assert.deepEqual(codes({ 형식: '이야기' }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  assert.deepEqual(codes({ 형식: '이야기' }, [p('2026-12-08T21:00:00+09:00')]), []);
  // 전환 앞 날(12-07 옛 12:00 이야기 · 20:00 노래)은 자체 형식이 없는 칸이라 이야기 · 노래끼리는 짚지 않는다(노래 칸은 줄 편 · 이야기 편도 채운다)
  assert.deepEqual(codes({ 형식: '이야기' }, [p('2026-12-07T21:00:00+09:00')]), []);
  // GD1(12-09): 형식을 적지 않은 편은 일반 이야기 편으로 보고 자체 형식(손글씨이름) 칸이면 고칠 것 — 이야기 칸이면 조용하다
  assert.deepEqual(codes({}, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  assert.deepEqual(codes({}, [p('2026-12-08T21:00:00+09:00')]), []);
  // 돌림 판 · 이미 건 판은 보지 않는다
  assert.deepEqual(codes({ 형식: '오팔린실사' }, [p('2026-12-08T09:00:00+09:00', { 돌림: true })]), []);
  assert.deepEqual(codes({ 형식: '오팔린실사' }, [p('2026-12-08T09:00:00+09:00')], { posted: new Set(['lab-instagram']) }), []);
});

// 12-07 v2 확인 검수 GD1 · GD2 · GB1 · CB2 — 칸 시각 확인 · 칸 형식이 같은 칸 셈(T.slotAt 돌아서 · 열린칸만)을 쓰고, 편 형식은 LAB이야기관문 편형식판정으로 고른다
test('12-07 v2 확인 검수 GB1 · CB2 — 준비.json에 형식이 없어도 폴더 이름(LAB_오팔린…)으로 편 형식을 짐작해 slot-format-mismatch, 「포맷: 현지어인사」만으로는 짚지 않는다', () => {
  const 몽골 = { platform: 'instagram', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'],
    dailyTimesFrom: '2026-11-13', dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' },
    dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' }] };
  const accounts = { 'lab-instagram': 몽골 };
  const p = (time) => ({ account: 'lab-instagram', platform: 'instagram', time, raw: {} });
  const codes = (bundle, list) => 검사.slotTimeFindings({ accounts, ...bundle, prep: { 브랜드: 'LAB', ...(bundle.prep || {}) } }, list).map((f) => `${f.level}:${f.code}:${f.where}`);
  // 형식을 적지 않은 오팔린 편(폴더 이름) — 한국 09:00 = 울란바토르 08:00 손글씨이름 칸이면 고칠 것, 14:00(13:00 오팔린실사 칸)이면 조용하다
  assert.deepEqual(codes({ name: 'LAB_오팔린_시험편_20261208' }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  assert.deepEqual(codes({ dir: path.join(os.tmpdir(), 'LAB_OPALIN_test_20261208') }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram'], '편 폴더 경로(dir)로도 짐작');
  assert.deepEqual(codes({ name: 'LAB_오팔린_시험편_20261208' }, [p('2026-12-08T14:00:00+09:00')]), []);
  // 몽골 손글씨이름 편(폴더 이름 _mn_ · 손글씨이름)이 13:00 오팔린실사 칸이면 고칠 것
  assert.deepEqual(codes({ name: 'LAB_손글씨이름_mn_20261208' }, [p('2026-12-08T14:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  // 「포맷: 현지어인사」는 칸 형식이 아니다 — 흔한 폴더 이름이면 일반 이야기 편으로 보고(GD1 — 자체 형식 칸이면 고칠 것, 이야기 칸이면 조용),
  // 「형식」이 따로 있으면 그 형식으로 본다
  assert.deepEqual(codes({ name: 'LAB_인사편_20261208', prep: { 포맷: '현지어인사' } }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  assert.deepEqual(codes({ name: 'LAB_인사편_20261208', prep: { 포맷: '현지어인사' } }, [p('2026-12-08T21:00:00+09:00')]), []);
  assert.deepEqual(codes({ name: 'LAB_인사편_20261208', prep: { 포맷: '현지어인사', 형식: '오팔린실사' } }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  assert.deepEqual(codes({ name: 'LAB_오팔린_시험편_20261208', prep: { 포맷: '현지어인사' } }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram'], '세부 포맷만 있으면 폴더 이름으로');
  // GD1: 형식을 알 길이 없으면(빈 준비 · 흔한 폴더 이름) 일반 이야기 편 — 자체 형식 칸(08:00 손글씨이름)이면 고칠 것, 20:00 이야기 칸이면 조용하다
  assert.deepEqual(codes({ name: 'LAB_보통편_20261208' }, [p('2026-12-08T09:00:00+09:00')]), ['고칠 것:slot-format-mismatch:lab-instagram']);
  assert.deepEqual(codes({ name: 'LAB_보통편_20261208' }, [p('2026-12-08T21:00:00+09:00')]), []);
});

test('12-07 v2 확인 검수 GD1 · GD2 — 자정 넘긴 판(울란바토르 00:10)은 앞 날 칸으로 세고, 글에 실제 현지 날짜 · 시각과 세어지는 칸을 따로 적는다', () => {
  const T = require('../tools/lib/계정시간.js');
  const 몽골 = { platform: 'instagram', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'],
    dailyTimesFrom: '2026-11-13', dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' },
    dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' }] };
  const accounts = { 'lab-instagram': 몽골 };
  const 시각 = '2026-12-08T01:10:00+09:00'; // 울란바토르 12-08 00:10 — 12-07 옛 시간표 20:00 노래 칸(그 현지 날짜의 새 08:00 칸이 아니다)
  const 칸 = T.slotAt(시각, 몽골, { 돌아서: true, 열린칸만: true });
  assert.deepEqual([칸.day, 칸.slot.time, 칸.rawDay, 칸.rawTime], ['2026-12-07', '20:00', '2026-12-08', '00:10']);
  const got = 검사.slotTimeFindings({ prep: { 브랜드: 'LAB', 형식: '오팔린실사' }, accounts }, [{ account: 'lab-instagram', platform: 'instagram', time: 시각, raw: {} }]);
  assert.deepEqual(got.map((f) => f.code), ['slot-time', 'slot-format-mismatch']);
  for (const f of got) {
    assert.match(f.message, /현지 2026-12-08 00:10/, '실제 현지 날짜 · 시각');
    assert.match(f.message, /2026-12-07 20:00/, '세어지는 칸(칸의 현지 날짜 · 칸 시각)');
  }
  assert.match(got[1].message, /2026-12-07 20:00 노래 칸이다/);
  // 칸 시각 확인도 같은 셈 — 20:00 칸 판(한국 21:00)은 조용하고, 그 칸 형식(노래)과 맞는 노래 편이면 둘 다 없다
  assert.deepEqual(검사.slotTimeFindings({ prep: { 브랜드: 'LAB', 형식: '노래' }, accounts }, [{ account: 'lab-instagram', platform: 'instagram', time: '2026-12-07T21:00:00+09:00', raw: {} }]), []);
  // 줄이 열리기 전(dailyFrom 앞)이고 이웃 날 칸도 6시간 밖인 판은 칸이 없어 칸 시각 · 형식을 보지 않는다(닫힌 칸 셈이 본다)
  const 늦게연 = { ...몽골, dailyFrom: '2026-12-09', dailyHistory: undefined };
  assert.deepEqual(검사.slotTimeFindings({ prep: { 브랜드: 'LAB', 형식: '오팔린실사' }, accounts: { 'lab-instagram': 늦게연 } }, [{ account: 'lab-instagram', platform: 'instagram', time: '2026-12-08T09:00:00+09:00', raw: {} }]), []);
});

// 12-07 v3 GE9 — timeZone을 생략한 기본 한국 시각 LAB 계정도 T.tzOf(a)(Asia/Seoul)로 칸을 세어 slot-format-mismatch를 짚는다
test('12-07 v3 GE9 — timeZone 없는(기본 Asia/Seoul) LAB 계정에도 slot-format-mismatch 관문이 돈다', () => {
  const 한국 = { platform: 'instagram', dailyTimes: ['09:00', '14:00'], dailyFormats: ['손글씨이름', '오팔린실사'], dailyTimesFrom: '2026-11-13' };
  const accounts = { 'lab-kr': 한국 };
  const p = (time) => ({ account: 'lab-kr', platform: 'instagram', time, raw: {} });
  const 결과 = (prep, time) => 검사.slotTimeFindings({ prep: { 브랜드: 'LAB', ...prep }, accounts }, [p(time)]);
  const 걸림 = 결과({ 형식: '오팔린실사' }, '2026-12-08T09:00:00+09:00');
  assert.deepEqual(걸림.map((f) => `${f.level}:${f.code}:${f.where}`), ['고칠 것:slot-format-mismatch:lab-kr']);
  assert.match(걸림[0].message, /Asia\/Seoul/);
  assert.deepEqual(결과({ 형식: '오팔린실사' }, '2026-12-08T14:00:00+09:00'), []);
});

// ㉘ 시각 다양성 · ㉙ 자료 PDF(12-07) — ㉗ 바로 아래에 이어 붙고, 끄기 두 길 · 예외 비차단을 ㉗과 같은 꼴로 지킨다
test('㉘ · ㉙ 연결: visualDiversityFindings · resourcePdfFindings를 내보내고, 끄기 두 길이 「건너뜀」에 남는다', () => {
  const 검사 = require('../tools/올리기전검사.js');
  assert.equal(검사.visualDiversityFindings, require('../tools/lib/시각다양성관문.js').visualDiversityFindings);
  assert.equal(검사.resourcePdfFindings, require('../tools/lib/자료PDF관문.js').resourcePdfFindings);
  const 옛 = { 시: process.env.SYNK_시각다양성, 자: process.env.SYNK_자료PDF, 소: process.env.SYNK_소리박자 };
  try {
    delete process.env.SYNK_시각다양성; delete process.env.SYNK_자료PDF; delete process.env.SYNK_소리박자;
    assert.deepEqual(검사.건너뜀목록({}), []);
    assert.deepEqual(검사.건너뜀목록({ skipVisualDiversity: true, skipResourcePdf: true }), ['시각 다양성', '자료 PDF']);
    process.env.SYNK_시각다양성 = '끔';
    process.env.SYNK_자료PDF = '끔';
    assert.equal(검사.시각다양성끔({}), true);
    assert.equal(검사.자료PDF끔({}), true);
    assert.deepEqual(검사.건너뜀목록({}), ['시각 다양성', '자료 PDF']);
    // 꺼져 있으면 관문을 부르지도 않는다
    assert.deepEqual(검사.시각다양성안전({}, {}, () => { throw new Error('불리면 안 된다'); }), []);
    assert.deepEqual(검사.자료PDF안전({}, {}, () => { throw new Error('불리면 안 된다'); }), []);
  } finally {
    for (const [k, v] of [['SYNK_시각다양성', 옛.시], ['SYNK_자료PDF', 옛.자], ['SYNK_소리박자', 옛.소]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('㉘ 시각다양성안전: 관문이 던지면 확인할 것 한 줄 · 관문이 고칠 것을 내도 걸러 게시를 막지 않는다', () => {
  const 검사 = require('../tools/올리기전검사.js');
  const r = 검사.시각다양성안전({}, {}, () => { throw new Error('기획.md를 못 읽었다\n둘째 줄'); });
  assert.deepEqual(r.map((f) => [f.level, f.code]), [[규칙.LOOK, 'visual-diversity-failed']]);
  assert.match(r[0].message, /기획\.md를 못 읽었다\)/);
  const 섞임 = 검사.시각다양성안전({}, {}, () => [{ level: 규칙.FIX, code: 'x' }, { level: 규칙.LOOK, code: 'opalin-member-repeat' }]);
  assert.deepEqual(섞임.map((f) => f.code), ['opalin-member-repeat']);
  assert.deepEqual(검사.시각다양성안전({}, {}, () => undefined), []);
});

test('㉙ 자료PDF안전: 관문이 던지면 확인할 것 한 줄, 정상 결과는 그대로', () => {
  const 검사 = require('../tools/올리기전검사.js');
  const r = 검사.자료PDF안전({}, {}, () => { throw new Error('EACCES'); });
  assert.deepEqual(r.map((f) => [f.level, f.code]), [[규칙.LOOK, 'resource-pdf-failed']]);
  const 정상 = [{ level: 규칙.FIX, code: 'resource-pdf-invalid' }];
  assert.deepEqual(검사.자료PDF안전({}, {}, () => 정상), 정상);
});

test('㉘ · ㉙ run 연결: 오팔린 멤버 잇달음은 확인할 것, 깨진 자료 PDF는 고칠 것으로 결과에 들어가고 --건너뛰기면 빠진다', async () => {
  const 검사 = require('../tools/올리기전검사.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '시각자료연결-'));
  // 가짜 저장소 뿌리(docs/마케팅 + tools)를 세워 묶음.load가 실제 저장소 docs/마케팅을 훑지 않게 격리한다(syntax-check 희소 체크아웃 보호)
  const mkt = path.join(root, 'docs', '마케팅');
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  fs.mkdirSync(mkt, { recursive: true });
  fs.writeFileSync(path.join(mkt, 'sns-계정.json'), JSON.stringify({ accounts: {} }));
  const 편 = (name, prep) => {
    const dir = path.join(mkt, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep, null, 1));
    return dir;
  };
  try {
    편('LAB_오팔린인사_mn_20261207', { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-08', 출연멤버: '윤슬', 오팔린포맷: '현지어인사', 판: [] });
    const dir = 편('LAB_오팔린억양_mn_20261208', { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09', 출연멤버: '윤슬', 오팔린포맷: '한단어억양', 판: [] });
    fs.writeFileSync(path.join(dir, '게시', '자료_시험.pdf'), 'not a pdf');
    const opts = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipMusicAuto: true };
    const { findings } = await 검사.run(dir, opts);
    const 걸림 = codes(findings);
    assert.ok(걸림.includes(`${규칙.LOOK}:opalin-member-repeat`), 걸림.join('\n'));
    assert.ok(!걸림.includes(`${규칙.LOOK}:opalin-format-repeat`));
    assert.ok(걸림.includes(`${규칙.FIX}:resource-pdf-invalid`), 걸림.join('\n'));
    const 꺼짐 = await 검사.run(dir, { ...opts, skipVisualDiversity: true, skipResourcePdf: true });
    const 끔 = codes(꺼짐.findings);
    assert.ok(!끔.some((c) => /opalin-|visual-diversity|resource-pdf/.test(c)), 끔.join('\n'));
    // ㉙만 꺼도 검사 기록 「건너뜀」에 참고로 남는다(조용히 빠지지 않는다)
    const 자료만끔 = await 검사.run(dir, { ...opts, skipResourcePdf: true });
    assert.ok(자료만끔.record.건너뜀.includes('자료 PDF'), JSON.stringify(자료만끔.record.건너뜀));
    assert.ok(!자료만끔.record.건너뜀.includes('시각 다양성'));
    assert.ok(!codes(자료만끔.findings).some((c) => /resource-pdf/.test(c)));
    assert.ok(꺼짐.record.건너뜀.includes('자료 PDF') && 꺼짐.record.건너뜀.includes('시각 다양성'));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('⑦ AI 표시 정책 보강(2026-12-08): 틱톡 누락 2026-12-09부터 고칠 것 · AI표시 false 오기재 교차 검사 · 구조화 AI표시판단 예외 · 1·2차 교차 검수 전수 반영', () => {
  const 경고정리 = require('../tools/lib/경고정리.js');
  const plate = (platform, ai, account = `acc-${platform}`, time = null) => ({ account, platform, blog: false, video: { path: 'v.mp4', exists: true, reduced: false }, ai, time, index: 0 });
  // 1. 날짜 해석(A1 · GA4 · GA6): 단일 날짜·시각만 채택, 범위 문자열(20261208~20261209)은 거절해 다음 출처(슬롯)로 넘김, 미확인 날짜는 fail-closed
  assert.equal(검사.bundleDateYmd({ name: 'LAB_녹틴인사_mn_20261208', prep: { 슬롯: '2026-12-09' } }), '20261208');
  assert.equal(검사.bundleDateYmd({ name: 'LAB_오팔린억양_mn_20261209', prep: { 슬롯: '2026-12-08' } }), '20261209');
  assert.equal(검사.bundleDateYmd({ name: 'promo-20261210', prep: {} }), '20261210');
  assert.equal(검사.bundleDateYmd({ name: 'promo_20261210_v2', prep: {} }), '20261210');
  assert.equal(검사.bundleDateYmd({ name: '20261211_special', prep: {} }), '20261211');
  assert.equal(검사.bundleDateYmd({ name: 'bad_20260230', prep: { 날짜: '2026-12-09 13:00' } }), '20261209');
  assert.equal(검사.bundleDateYmd({ name: 'undated', prep: { 슬롯: '20261210' } }), '20261210');
  // GA6: 날짜 범위(20261208~20261209 · 2026-12-08~2026-12-09)는 시작일로 확정하지 않고 다음 유효 출처(슬롯)로 넘긴다
  assert.equal(검사.bundleDateYmd({ name: 'undated', prep: { 날짜: '20261208~20261209', 슬롯: '2026-12-09' } }), '20261209');
  assert.equal(검사.bundleDateYmd({ name: 'undated', prep: { 날짜: '2026-12-08~2026-12-09', 슬롯: '2026-12-09' } }), '20261209');
  assert.equal(검사.bundleDateYmd({ name: 'undated', prep: { 슬롯: '2026-12-32' } }, [plate('tiktok', null, 'acc-tiktok', '2026-12-12T14:00:00+09:00')]), '20261212');
  assert.equal(검사.bundleDateYmd({ name: 'undated', prep: {} }), null);
  // 날짜 미확인 편도 fail-closed(고칠 것)
  const undatedNull = 검사.aiLabelFindings({ name: 'PULSE_무날짜', prep: { 브랜드: 'PULSE', 슬롯: '2026-12-32' } }, [plate('tiktok', null), plate('youtube', false)]);
  assert.deepEqual(undatedNull.map((f) => `${f.level}:${f.code}:${f.where}`), [
    '고칠 것:ai-label:acc-tiktok',
    '고칠 것:ai-label-mismatch:acc-youtube',
  ]);
  // GA6: 날짜 범위 + 2026-12-09 슬롯 틱톡 누락은 고칠 것
  assert.deepEqual(
    검사.aiLabelFindings({ name: 'undated', prep: { 날짜: '20261208~20261209', 슬롯: '2026-12-09' } }, [plate('tiktok', null)]).map((f) => `${f.level}:${f.code}`),
    ['고칠 것:ai-label'],
  );

  // 2. 틱톡 AI표시 누락: 확인된 구판(<= 2026-12-08)은 확인할 것, 2026-12-09부터는 고칠 것. 유튜브·인스타·페북은 늘 고칠 것, 샤오홍수는 늘 확인할 것
  const oldNull = 검사.aiLabelFindings({ name: 'LAB_시험_20261208', prep: { 브랜드: 'LAB' } }, [
    plate('youtube', null), plate('tiktok', null), plate('xiaohongshu', null),
  ]);
  assert.deepEqual(oldNull.map((f) => `${f.level}:${f.code}:${f.where}`), [
    '고칠 것:ai-label:acc-youtube',
    '확인할 것:ai-label:acc-tiktok',
    '확인할 것:ai-label:acc-xiaohongshu',
  ]);
  const newNull = 검사.aiLabelFindings({ name: 'LAB_시험_20261209', prep: { 브랜드: 'LAB' } }, [
    plate('youtube', null), plate('instagram', null), plate('facebook', null), plate('tiktok', null), plate('xiaohongshu', null),
  ]);
  assert.deepEqual(newNull.map((f) => `${f.level}:${f.code}:${f.where}`), [
    '고칠 것:ai-label:acc-youtube',
    '고칠 것:ai-label:acc-instagram',
    '고칠 것:ai-label:acc-facebook',
    '고칠 것:ai-label:acc-tiktok',
    '확인할 것:ai-label:acc-xiaohongshu',
  ]);
  assert.match(newNull.find((f) => f.where === 'acc-tiktok').message, /C2PA/);
  // CA3: 영상 없는 판(plate.video === null)은 기존 run() 루프의 `if (!plate.video) continue`와 동일하게 건너뛴다
  assert.deepEqual(검사.aiLabelFindings({ name: 'LAB_시험_20261209', prep: { 브랜드: 'LAB' } }, [
    { account: 'acc-ig', platform: 'instagram', blog: false, video: null, ai: null, index: 0 },
  ]), []);

  // 3. 실사 AI 인물(GA2 · A3): LAB은 편형식판정과 통일, 브랜드 공백·대소문자 정규화 및 LAB_ 접두사 폴백
  const realOld = 검사.aiLabelFindings(
    { name: 'LAB_녹틴인사_mn_20261208', prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09' } },
    [plate('youtube', false), plate('tiktok', false)],
  );
  assert.deepEqual(realOld.map((f) => `${f.level}:${f.code}:${f.where}`), [
    '확인할 것:ai-label-mismatch:acc-youtube',
    '확인할 것:ai-label-mismatch:acc-tiktok',
  ]);
  const opalinEn = 검사.aiLabelFindings(
    { name: 'LAB_OPALIN_hello_20261209', prep: { 브랜드: 'LAB' } },
    [plate('youtube', false, 'lab-youtube')],
  );
  assert.deepEqual(opalinEn.map((f) => `${f.level}:${f.code}:${f.where}`), ['고칠 것:ai-label-mismatch:lab-youtube']);
  assert.deepEqual(검사.aiLabelFindings(
    { name: 'LAB_오팔린이름_20261210', prep: { 브랜드: 'LAB', 형식: '손글씨이름' } },
    [plate('youtube', false, 'lab-youtube')],
  ), []);
  assert.deepEqual(검사.aiLabelFindings(
    { name: 'campaign_20261209', prep: { 브랜드: ' pulse ' } },
    [plate('instagram', false)],
  ).map((f) => `${f.level}:${f.code}`), ['고칠 것:ai-label-mismatch']);
  for (const b of [{ name: 'LAB_계란달걀_20261209', prep: { 브랜드: 'lab' } }, { name: 'LAB_계란달걀_20261209', prep: { 브랜드: 'LAB ' } }, { name: 'LAB_계란달걀_20261209', prep: {} }]) {
    assert.deepEqual(검사.aiLabelFindings(b, [plate('youtube', false), plate('tiktok', false)], { voiceList: [{ wav: 'a.wav' }] }), []);
  }
  assert.deepEqual(검사.aiLabelFindings({ name: 'LAB_오팔린틀', prep: { 브랜드: 'LAB' } }, [plate('youtube', false)]), []);
  assert.deepEqual(검사.aiLabelFindings(
    { name: 'LAB_오팔린억양_mn_20261209', prep: { 브랜드: 'LAB', 형식: '오팔린실사' } },
    [plate('youtube', true), plate('tiktok', true)],
  ), []);

  // 4. 비-LAB(synkbrief · yuhobuilds) AI 나레이션 음성 근거
  const sbVoice = 검사.aiLabelFindings(
    { name: 'synkbrief_테스트_20261209', prep: { 브랜드: 'synkbrief' } },
    [plate('instagram', false), plate('tiktok', false)],
    { voiceList: [{ wav: 'n1.wav' }] },
  );
  assert.deepEqual(sbVoice.map((f) => `${f.level}:${f.code}:${f.where}`), [
    '고칠 것:ai-label-mismatch:acc-instagram',
    '고칠 것:ai-label-mismatch:acc-tiktok',
  ]);
  assert.deepEqual(검사.aiLabelFindings(
    { name: 'synkbrief_무음화면녹화_20261209', prep: { 브랜드: 'synkbrief' } },
    [plate('instagram', false)],
    { voiceList: [] },
  ), []);

  // 5. 엄격 열거형 AI표시판단 예외(설계 검토 2C · r1 A2/GA3/GA5 · r2 GA1/GA7 · r3 GA6):
  //   - 자유 문자열, 까닭 키 포함(TTS 자백 문장 포함), 알 수 없는 키, 잘못된 열거형 값, 와일드카드는 모두 거절(GA6 원천 소멸)
  const badReasons = [
    '', '짧음', '*', '전체', '*****', '-----', '가가가가가', '전체 예외입니다', 'all plates exempt', 123,
    '직접 촬영 없이 실사 AI 영상으로 만들었고 사람 목소리 대신 TTS를 사용했다',
    { 근거: { 시각: '직접촬영', 음성: '직접녹음' }, 까닭: '직접 촬영 없이 실사 AI 영상으로 만들었고 사람 목소리 대신 TTS를 사용했다' },
    { 근거: { 시각: '직접촬영' }, 까닭: '직접 촬영한 카메라 원본 영상' },
    { 근거: { 시각: '직접촬영', 기타: 'x' } },
    { 근거: { 시각: ['직접촬영'] } },
    { 근거: { 시각: 'AI영상' } },
    { 근거: {} },
  ];
  for (const bad of badReasons) {
    const rejected = 검사.aiLabelFindings(
      { name: 'PULSE_광고_20261209', prep: { 브랜드: 'PULSE', AI표시판단: bad } },
      [plate('youtube', false)],
    );
    assert.deepEqual(rejected.map((f) => `${f.level}:${f.code}`), [
      '확인할 것:ai-label-reason',
      '고칠 것:ai-label-mismatch',
    ], `bad=${JSON.stringify(bad)}`);
  }
  //   - GA3: 준비.json 명시 AI 표식(AI음성: true 등)은 자기 모순이라 엄격 열거형 AI표시판단으로도 완화 불가
  const hardConflict = 검사.aiLabelFindings(
    { name: 'synkbrief_모순_20261209', prep: { 브랜드: 'synkbrief', AI음성: true, AI표시판단: { 근거: { 시각: '직접촬영', 음성: '직접녹음' } } } },
    [plate('youtube', false)],
  );
  assert.deepEqual(hardConflict.map((f) => `${f.level}:${f.code}`), ['고칠 것:ai-label-mismatch']);
  assert.match(hardConflict[0].message, /모순되어/);
  //   - GA3: 실사 시각 + 음성 근거가 둘 다 있는데 시각 근거만 채우면 음성 근거 미해소로 고칠 것 유지
  const partialReason = 검사.aiLabelFindings(
    { name: 'PULSE_혼합_20261209', prep: { 브랜드: 'PULSE', AI표시판단: { 근거: { 시각: '직접촬영' } } } },
    [plate('youtube', false)],
    { voiceList: [{ wav: 'v.wav' }] },
  );
  assert.deepEqual(partialReason.map((f) => `${f.level}:${f.code}`), ['고칠 것:ai-label-mismatch']);
  assert.match(partialReason[0].message, /AI 나레이션 음성 파일/);
  //   - GA3 · GA5 · GA7 · 2C: 모든 추론 축을 엄격 열거형으로 선언한 판만 완화, 경고 본문은 true 강제 대신 확인 안내 + enum 고정 문구, 경고정리 호환
  const scoped = 검사.aiLabelFindings(
    { name: 'PULSE_실사촬영_20261209', prep: { 브랜드: 'PULSE', AI표시판단: {
      'pulse-yt': { 근거: { 시각: '직접촬영', 음성: '직접녹음' } },
      '*': { 근거: { 시각: '직접촬영', 음성: '직접녹음' } },
    } } },
    [plate('youtube', false, 'pulse-yt'), plate('tiktok', false, 'pulse-tt'), plate('tiktok', null, 'pulse-tt-null')],
    { voiceList: [{ wav: 'v.wav' }] },
  );
  assert.deepEqual(scoped.map((f) => `${f.level}:${f.code}:${f.where}`), [
    '확인할 것:ai-label-reason:준비.json',
    '확인할 것:ai-label-mismatch:pulse-yt',
    '고칠 것:ai-label-mismatch:pulse-tt',
    '고칠 것:ai-label:pulse-tt-null',
  ]);
  const excusedItem = scoped.find((f) => f.where === 'pulse-yt');
  assert.match(excusedItem.message, /현재 AI 표시와 비AI 제작 근거를 확인한다 · 「AI표시판단」: 시각=직접촬영 · 음성=직접녹음$/);
  assert.doesNotMatch(excusedItem.message, /true로 고친다/);
  assert.match(경고정리.이력글(excusedItem), /^「AI표시판단」: 시각=직접촬영 · 음성=직접녹음 · pulse-yt · /);
  const folded = 경고정리.경고분류([excusedItem], new Set());
  assert.equal(folded.접힘.length, 1);
  assert.equal(folded.새로뜸.length, 0);
});

test('⑦ 단일 음성 수집기 · 세 진입점 패리티(설계 검토 1A · r2 A2/GA2/GA5 · r3 GA1/GA2/GA3/GA7 · E1~E5)', async () => {
  const 작업실예약 = require('../tools/작업실예약.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai음성탐색-'));
  const mainRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ai공용본-'));
  try {
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
      'synkbrief-youtube': { platform: 'youtube', madeForKids: false, handle: '@synkbrief' },
    } }));
    const prepBase = (more = {}) => ({
      브랜드: 'synkbrief', 슬롯: '2026-12-09',
      판: [{ 계정: 'synkbrief-youtube', 파일: '게시/01/video.mp4', 시각: '2099-12-09T14:00:00+09:00', 게시글: '게시/01/게시문안.txt', 원고: '게시/01/원고.json', AI표시: false }],
      ...more,
    });
    const baseFiles = {
      '게시/01/video.mp4': 'x',
      '게시/01/원고.json': JSON.stringify({ title: 'T', caption: 'D', language: 'ko', audioLanguage: 'ko', madeForKids: false }),
      '게시/01/게시문안.txt': '[제목]\nT\n\n[설명]\nD',
    };
    const ytChannel = { channels: [{ id: 'ch-sb', name: 'synkbrief', platform: 'youtube', active: true, canPublish: true, capability: { canPublish: true, mode: 'automatic', connection: { profile: 'synkbrief' }, options: ['language', 'audioLanguage', 'madeWithAi'] } }] };
    const runOpts = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipVisualDiversity: true, skipResourcePdf: true, skipMusicAuto: true };

    const checkParity = (dir, { withMain = false, expectBlocked, label }) => {
      const b = withMain ? { ...묶음.load(dir), mediaRoot: mainRoot } : 묶음.load(dir);
      const direct = 검사.aiLabelFindings(b, 묶음.plates(b)).filter((f) => f.level === '고칠 것' && f.code === 'ai-label-mismatch');
      const planned = 작업실예약.planBundle(b, ytChannel)[0];
      const planBlocked = planned.reasons.some((r) => /AI 나레이션 음성 파일/.test(r));
      assert.equal(direct.length > 0, expectBlocked, `[aiLabelFindings] ${label}`);
      assert.equal(planBlocked, expectBlocked, `[작업실예약.planBundle] ${label}`);
      return b;
    };

    // 1. r2 A2-①: 준비.json 「목소리」 오타 경로 뒤에도 remotion/public/vo/*.wav 폴백 검출
    const typoDir = 편만들기(root, 'synkbrief_오타목소리_20261209', prepBase({ 목소리: ['없는폴더/vo'] }), { ...baseFiles, 'remotion/public/vo/n1.wav': 'wav' });
    checkParity(typoDir, { expectBlocked: true, label: 'A2 오타 목소리 폴백' });

    // 2. r2 A2-②: remotion/public/vo/vo.json에 .wav 없이 lines: []만 있으면 오탐 0건
    const emptyVoDir = 편만들기(root, 'synkbrief_빈vo_20261209', prepBase(), { ...baseFiles, 'remotion/public/vo/vo.json': JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [] }) });
    checkParity(emptyVoDir, { expectBlocked: false, label: 'A2 빈 vo.json' });

    // 3. r2 GA5 + 2C: WAV 삭제 후 vo.json(lines 1개 이상)만 남아도 검출되고 나레이션굽기 매니페스트라 AI표시판단으로 완화 불가
    const voOnlyDir = 편만들기(root, 'synkbrief_vo만남김_20261209', prepBase({ AI표시판단: { 근거: { 음성: '직접녹음' } } }), { ...baseFiles, '음성/vo.json': JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [{ id: 'n1', src: 'n1.wav' }] }) });
    assert.equal(검사.voiceFiles(묶음.load(voOnlyDir)).length, 0);
    const voOnlyB = checkParity(voOnlyDir, { expectBlocked: true, label: 'GA5 삭제된 WAV + vo.json(강한 근거)' });
    assert.match(검사.aiLabelFindings(voOnlyB, 묶음.plates(voOnlyB))[0].message, /모순되어/);

    // 4. r3 GA1: 준비.json 「목소리」에 직접 지정한 n1.mp3를 올리기전검사.run과 작업실예약.planBundle 모두 동일 차단
    const mp3Dir = 편만들기(root, 'synkbrief_직접mp3_20261209', prepBase({ 목소리: ['음성/n1.mp3'] }), { ...baseFiles, '음성/n1.mp3': 'mp3' });
    checkParity(mp3Dir, { expectBlocked: true, label: 'GA1 직접 지정 n1.mp3' });
    const mp3Run = await 검사.run(mp3Dir, runOpts);
    assert.ok(mp3Run.findings.some((f) => f.level === '고칠 것' && f.code === 'ai-label-mismatch'));

    // 5. r3 GA2 · GA7 · E4: 깊이 6 경로 remotion/public/vo/ko/voice/v2/n1.wav 및 vo.json 단독 모두 검출
    const deepWavDir = 편만들기(root, 'synkbrief_깊은wav_20261209', prepBase(), { ...baseFiles, 'remotion/public/vo/ko/voice/v2/n1.wav': 'wav' });
    checkParity(deepWavDir, { expectBlocked: true, label: 'GA2 깊이 6 wav' });
    const deepVoDir = 편만들기(root, 'synkbrief_깊은vo_20261209', prepBase(), { ...baseFiles, 'remotion/public/vo/ko/voice/v2/vo.json': JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [{ id: 'n1', src: 'n1.wav' }] }) });
    checkParity(deepVoDir, { expectBlocked: true, label: 'GA7 깊이 6 vo.json' });

    // 6. r2 GA2: 운영 사본에 wav가 없고 공용 작업본(mainRoot)에만 remotion/public/vo/n1.wav가 있으면 차단
    const wtDir = 편만들기(root, 'synkbrief_공용음성_20261209', prepBase(), baseFiles);
    fs.mkdirSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_공용음성_20261209', 'remotion', 'public', 'vo'), { recursive: true });
    fs.writeFileSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_공용음성_20261209', 'remotion', 'public', 'vo', 'n1.wav'), 'wav');
    checkParity(wtDir, { withMain: true, expectBlocked: true, label: 'GA2 공용 작업본 fallback wav' });

    // 7. r3 GA3: 운영 사본의 음성/vo.json이 lines: []이면 공용 작업본(mainRoot)의 옛 음성/vo.json을 섀도우해 오차단하지 않는다
    const shadowDir = 편만들기(root, 'synkbrief_섀도우_20261209', prepBase(), { ...baseFiles, '음성/vo.json': JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [] }) });
    fs.mkdirSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_섀도우_20261209', '음성'), { recursive: true });
    fs.writeFileSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_섀도우_20261209', '음성', 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [{ id: 'old', src: 'old.wav' }] }));
    checkParity(shadowDir, { withMain: true, expectBlocked: false, label: 'GA3 primary 빈 vo.json이 fallback vo.json 섀도우' });

    // 8. E1 매니페스트 권위: 운영 사본의 remotion/public/vo/vo.json이 lines: []이면 공용 작업본의 옛 remotion/public/vo/n1.wav도 억제한다
    const authDir = 편만들기(root, 'synkbrief_매니페스트권위_20261209', prepBase(), { ...baseFiles, 'remotion/public/vo/vo.json': JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [] }) });
    fs.mkdirSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_매니페스트권위_20261209', 'remotion', 'public', 'vo'), { recursive: true });
    fs.writeFileSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_매니페스트권위_20261209', 'remotion', 'public', 'vo', 'n1.wav'), 'old-wav');
    checkParity(authDir, { withMain: true, expectBlocked: false, label: 'E1 빈 vo.json이 fallback 잔여 wav 억제' });

    // 9. E2 fail-closed: 손상된 vo.json은 근거 있음으로 안전 차단
    const corruptDir = 편만들기(root, 'synkbrief_손상vo_20261209', prepBase(), { ...baseFiles, '음성/vo.json': '{broken-json' });
    checkParity(corruptDir, { expectBlocked: true, label: 'E2 손상 vo.json fail-closed' });

    // 10. E3 + E8: remotion/public/sfx/boom.mp3 · bgm/track.mp3 · 빈 음성/계획.json은 과차단하지 않는다
    const cleanDir = 편만들기(root, 'synkbrief_효과음만_20261209', prepBase(), {
      ...baseFiles,
      'remotion/public/sfx/boom.mp3': 'sfx',
      'bgm/track.mp3': 'bgm',
      '음성/계획.json': JSON.stringify({ lines: [] }),
    });
    checkParity(cleanDir, { expectBlocked: false, label: 'E3/E8 sfx·bgm·빈 계획 오탐 없음' });

    // 11. r4 GA1-①: 공용 작업본에만 빈 vo.json과 n1.wav가 함께 있으면 fallback 빈 vo.json이 fallback wav를 억제하지 않는다
    const fbBothDir = 편만들기(root, 'synkbrief_공용빈vo와wav_20261209', prepBase(), baseFiles);
    fs.mkdirSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_공용빈vo와wav_20261209', 'remotion', 'public', 'vo'), { recursive: true });
    fs.writeFileSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_공용빈vo와wav_20261209', 'remotion', 'public', 'vo', 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [] }));
    fs.writeFileSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_공용빈vo와wav_20261209', 'remotion', 'public', 'vo', 'n1.wav'), 'wav');
    checkParity(fbBothDir, { withMain: true, expectBlocked: true, label: 'r4 GA1 fallback 빈 vo.json은 fallback wav 미억제' });

    // 12. r4 GA1-②: 운영 사본 상위 remotion/public/vo/vo.json이 lines: []이면 공용 작업본 하위 ko/vo.json도 억제된다
    const subShadowDir = 편만들기(root, 'synkbrief_상위빈vo하위공용_20261209', prepBase(), { ...baseFiles, 'remotion/public/vo/vo.json': JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [] }) });
    fs.mkdirSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_상위빈vo하위공용_20261209', 'remotion', 'public', 'vo', 'ko'), { recursive: true });
    fs.writeFileSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_상위빈vo하위공용_20261209', 'remotion', 'public', 'vo', 'ko', 'vo.json'), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: [{ id: 'old', src: 'old.wav' }] }));
    checkParity(subShadowDir, { withMain: true, expectBlocked: false, label: 'r4 GA1 상위 primary 빈 vo.json이 하위 fallback vo.json 억제' });

    // 13. r4 GA2: 운영 사본 vo.json에 lines가 문자열이거나 누락되면 손상(fail-closed)으로 처리해 fallback wav를 억제하지 않는다
    const badLinesDir = 편만들기(root, 'synkbrief_손상lines_20261209', prepBase(), { ...baseFiles, 'remotion/public/vo/vo.json': JSON.stringify({ tool: 'tools/나레이션굽기.mjs', lines: 'not-array' }) });
    fs.mkdirSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_손상lines_20261209', 'remotion', 'public', 'vo'), { recursive: true });
    fs.writeFileSync(path.join(mainRoot, 'docs', '마케팅', 'synkbrief_손상lines_20261209', 'remotion', 'public', 'vo', 'n1.wav'), 'wav');
    checkParity(badLinesDir, { withMain: true, expectBlocked: true, label: 'r4 GA2 비배열 lines 손상 fail-closed' });

    // 14. r4 GA3: 음성/계획.json의 배열 versions([{ lines: [...] }])도 나레이션굽기 로더와 동일하게 근거로 검출한다
    const arrVerDir = 편만들기(root, 'synkbrief_배열versions_20261209', prepBase(), {
      ...baseFiles,
      '음성/계획.json': JSON.stringify({ versions: [{ lines: [{ id: 'n1', text: '한 줄 해설입니다.' }] }] }),
    });
    checkParity(arrVerDir, { expectBlocked: true, label: 'r4 GA3 배열 versions 계획.json 검출' });

    // 15. r4 GA4: 공용 작업본에 편 미러 폴더가 없어도 목소리 저장소 기준 공용 경로(docs/shared/n1.wav)를 조회한다
    const sharedDir = 편만들기(root, 'synkbrief_공용직접경로_20261209', prepBase({ 목소리: ['docs/shared/n1.wav'] }), baseFiles);
    fs.mkdirSync(path.join(mainRoot, 'docs', 'shared'), { recursive: true });
    fs.writeFileSync(path.join(mainRoot, 'docs', 'shared', 'n1.wav'), 'shared-wav');
    checkParity(sharedDir, { withMain: true, expectBlocked: true, label: 'r4 GA4 미러 폴더 없는 mediaRoot 저장소 기준 목소리' });

    // 16. r5 GA1: versions를 쓰는 계획.json에서는 사용하지 않는 상위 lines를 읽지 않아 빈 versions가 오차단되지 않는다
    const verOnlyDir = 편만들기(root, 'synkbrief_버전상위무시_20261209', prepBase(), {
      ...baseFiles,
      '음성/계획.json': JSON.stringify({ versions: { ko: { lines: [] } }, lines: [{ id: 'n1', text: '이전 해설' }] }),
    });
    checkParity(verOnlyDir, { expectBlocked: false, label: 'r5 GA1 versions 계획의 미사용 상위 lines 무시' });

    // 17. r5 GA2: 단일 판 계획.json의 배열 variants는 강한 음성 근거(nonEmpty)로 남아 AI표시판단으로 완화할 수 없다
    const arrVarDir = 편만들기(root, 'synkbrief_배열variants_20261209', prepBase({ AI표시판단: { 근거: { 음성: '직접녹음' } } }), {
      ...baseFiles,
      '음성/계획.json': JSON.stringify({ lines: [], variants: [{ text: '한 줄 해설입니다.' }] }),
    });
    const arrVarB = checkParity(arrVarDir, { expectBlocked: true, label: 'r5 GA2 배열 variants 강한 근거 유지' });
    assert.match(검사.aiLabelFindings(arrVarB, 묶음.plates(arrVarB))[0].message, /모순되어/);

    // 18. r5 GA3: versions.en의 미사용 segments 오류가 versions.ko의 확인된 강한 음성 근거를 지우지 않는다
    const multiVerDir = 편만들기(root, 'synkbrief_판혼합오류_20261209', prepBase({ AI표시판단: { 근거: { 음성: '직접녹음' } } }), {
      ...baseFiles,
      '음성/계획.json': JSON.stringify({ versions: { ko: { lines: [{ id: 'n1', text: '한 줄' }] }, en: { lines: [], segments: '이전 계획' } } }),
    });
    const multiVerB = checkParity(multiVerDir, { expectBlocked: true, label: 'r5 GA3 ko 강한 근거 보존' });
    assert.match(검사.aiLabelFindings(multiVerB, 묶음.plates(multiVerB))[0].message, /모순되어/);

    // 19. r6 GA1: {"lines":false}처럼 유효한 lines·segments가 없는 손상 계획.json은 empty가 아니라 unreadable(fail-closed)로 차단한다
    const falseLinesDir = 편만들기(root, 'synkbrief_손상linesFalse_20261209', prepBase(), {
      ...baseFiles,
      '음성/계획.json': JSON.stringify({ lines: false }),
    });
    checkParity(falseLinesDir, { expectBlocked: true, label: 'r6 GA1 lines:false 손상 계획 fail-closed' });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(mainRoot, { recursive: true, force: true });
  }
});

test('⑦ run · 작업실예약 연결(GA1 · GA4 · CA2): 2026-12-09 오팔린실사 편 차단, 잘못된 슬롯 2026-12-32 차단, 검사 후 AI표시 false 변조·누락 시 작업실예약 차단', async () => {
  const 작업실예약 = require('../tools/작업실예약.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai표시정책-'));
  const mkt = path.join(root, 'docs', '마케팅');
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  fs.mkdirSync(mkt, { recursive: true });
  fs.writeFileSync(path.join(mkt, 'sns-계정.json'), JSON.stringify({ accounts: {
    'lab-youtube': { platform: 'youtube', madeForKids: false, handle: '@synkmn' },
    'lab-tiktok': { platform: 'tiktok', handle: '@synkmn' },
  } }));
  try {
    const dir = 편만들기(root, 'LAB_오팔린억양_mn_20261209', {
      브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09', 출연멤버: '세린',
      판: [
        { 계정: 'lab-youtube', 파일: '게시/01-yt/video.mp4', 시각: '2026-12-09T14:00:00+09:00', 게시글: '게시/01-yt/게시문안.txt', 원고: '게시/01-yt/원고.json', AI표시: false },
        { 계정: 'lab-tiktok', 파일: '게시/02-tt/upload_10MB.mp4', 시각: '2026-12-09T14:00:00+09:00', 게시글: '게시/02-tt/캡션.txt' },
      ],
    }, {
      '게시/01-yt/video.mp4': 'x',
      '게시/01-yt/원고.json': JSON.stringify({ title: 'Title', caption: 'Desc', language: 'mn', audioLanguage: 'ko', madeForKids: false }),
      '게시/01-yt/게시문안.txt': '[제목]\nTitle\n\n[설명]\nDesc',
      '게시/02-tt/upload_10MB.mp4': 'x',
      '게시/02-tt/캡션.txt': 'Caption',
    });
    const opts = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipVisualDiversity: true, skipResourcePdf: true, skipMusicAuto: true };
    const { findings } = await 검사.run(dir, opts);
    const list = findings.map((f) => `${f.level}:${f.code}:${f.where}`);
    assert.ok(list.includes('고칠 것:ai-label-mismatch:lab-youtube'), list.join('\n'));
    assert.ok(list.includes('고칠 것:ai-label:lab-tiktok'), list.join('\n'));
    assert.ok(list.includes('확인할 것:reduced-copy:lab-tiktok'), list.join('\n'));

    // GA4: 존재하지 않는 달력 슬롯(2026-12-32)은 slot 고칠 것으로 잡히고 날짜 없는 PULSE 틱톡 판도 고칠 것 유지
    const badSlotDir = 편만들기(root, 'PULSE_잘못된슬롯', {
      브랜드: 'PULSE', 슬롯: '2026-12-32',
      판: [{ 계정: 'lab-tiktok', 파일: '게시/01/video.mp4', 시각: '2026-12-12T14:00:00+09:00', 게시글: '게시/01/캡션.txt' }],
    }, { '게시/01/video.mp4': 'x', '게시/01/캡션.txt': 'Caption' });
    const badSlotRes = await 검사.run(badSlotDir, opts);
    const badList = badSlotRes.findings.map((f) => `${f.level}:${f.code}:${f.where}`);
    assert.ok(badList.includes('고칠 것:slot:준비.json'), badList.join('\n'));
    assert.ok(badList.includes('고칠 것:ai-label:lab-tiktok'), badList.join('\n'));

    // GA1 · CA2: 검사 통과 뒤 AI표시 false 변조와 AI표시 삭제(null) 모두 작업실예약.planBundle이 중복 메시지 없이 차단한다
    const vFile = path.join(dir, '게시', '01-yt', 'video.mp4');
    const st = fs.statSync(vFile);
    const sha = require('node:crypto').createHash('sha256').update(fs.readFileSync(vFile)).digest('hex');
    const prepPath = path.join(dir, '게시', '준비.json');
    const prep = JSON.parse(fs.readFileSync(prepPath, 'utf8'));
    prep.판[0].시각 = '2099-12-09T14:00:00+09:00';
    prep.검사 = {
      도구: 'tools/올리기전검사.js', 시각: '2026-12-08T12:00:00+09:00', 결과: '통과',
      고칠것: [], 확인할것: [],
      파일: [{ 경로: 'docs/마케팅/LAB_오팔린억양_mn_20261209/게시/01-yt/video.mp4', 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(), sha256: sha }],
    };
    fs.writeFileSync(prepPath, JSON.stringify(prep, null, 2));
    const ws = { channels: [{ id: 'ch-yt', name: 'synkmn', platform: 'youtube', active: true, canPublish: true, capability: { canPublish: true, mode: 'automatic', connection: { profile: 'synkmn' }, options: ['language', 'audioLanguage', 'madeWithAi'] } }] };
    const planned = 작업실예약.planBundle(묶음.load(dir), ws);
    const ytRow = planned.find((r) => r.account === 'lab-youtube');
    assert.equal(ytRow.eligible, false);
    assert.ok(ytRow.reasons.some((r) => /「AI표시」가 false지만 AI 생성 근거/.test(r)), ytRow.reasons.join('\n'));

    delete prep.판[0].AI표시;
    fs.writeFileSync(prepPath, JSON.stringify(prep, null, 2));
    const plannedNull = 작업실예약.planBundle(묶음.load(dir), ws).find((r) => r.account === 'lab-youtube');
    assert.equal(plannedNull.eligible, false);
    assert.equal(plannedNull.reasons.filter((r) => /「AI표시」 칸이 없다/.test(r)).length, 1);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// 프레임 끊김(12-08) — Seedance VFR→CFR 오디코드(24fps 12fps 교대 · 48fps 12fps 4장 반복)를 프레임 시각 연속 주기 구간으로 잰다.
const 끊김프레임 = (초들, fps, 값) => {
  const frames = [];
  for (const s of 초들) for (let i = 0; i < fps; i++) frames.push([s + i / fps, 값(i, fps)]);
  return frames;
};
test('프레임 끊김 — 24fps 안 12fps 교대 · 위상 이동(0.5~2.58초) · 48fps 4장 반복 12fps 모두 고칠 것(frame-stutter)', () => {
  const frames = 끊김프레임([0, 1, 2], 24, (i) => (i % 2 ? 0.01 : 2.0));
  const r = 정지.analyzeFrames(frames);
  assert.equal(r.stutter.pass, false);
  assert.ok(r.stutter.seconds >= 2.8, String(r.stutter.seconds));
  assert.equal(r.stutter.worstFps, 12);
  assert.equal(r.stutter.worstDupRatio, 0.5);
  assert.equal(r.stutter.segments.length, 1);
  const f = 검사.stutterFinding(r, { 끊김: '' });
  assert.equal(`${f.level}:${f.code}`, `${규칙.FIX}:frame-stutter`);
  assert.match(f.message, /12fps/);
  assert.match(f.message, /trim=start_frame=<시작>:end_frame=<끝>/);
  assert.match(검사.stutterSummary(r, f), /고칠 것$/);
  // 정수 초 경계를 반 초 비켜 시작한 2.08초 끊김(12..61번 장)도 놓치지 않는다(GPT P1-1)
  const shifted = Array.from({ length: 96 }, (_, i) => [i / 24, (i >= 12 && i <= 61 && i % 2 === 1) ? 0.01 : 2.0]);
  const rShift = 정지.analyzeStutter(shifted);
  assert.equal(rShift.pass, false);
  assert.ok(Math.abs(rShift.seconds - 2.08) < 0.05, String(rShift.seconds));
  // 반대로 1.33초(8..40번 장)를 정수 초 경계 탓에 2초로 과집계하지 않는다
  const shortSpan = Array.from({ length: 72 }, (_, i) => [i / 24, (i >= 8 && i < 40 && i % 2 === 1) ? 0.01 : 2.0]);
  const rShort = 정지.analyzeStutter(shortSpan);
  assert.equal(rShort.pass, true);
  assert.ok(Math.abs(rShort.seconds - 1.33) < 0.05, String(rShort.seconds));
  // 48fps 최종본에 광학 흐름 없이 12fps가 4장씩 반복된 끊김도 잡는다(GPT P1-2)
  const repeat48 = Array.from({ length: 144 }, (_, i) => [i / 48, i % 4 === 0 ? 2.0 : 0.01]);
  const r48 = 정지.analyzeStutter(repeat48);
  assert.equal(r48.pass, false);
  assert.equal(r48.worstFps, 12);
  assert.equal(r48.worstDupRatio, 0.75);
  // 24fps 4주기(1/3초) 끊김 6곳 합 = 정확히 2.0초 — pts_time 소수 6자리 잘림(1.999998초)에도 표시값(2초)과 판정이 일치한다(GPT r2/r3 P1-1)
  const sixThirds = [];
  for (let g = 0; g < 6; g++) {
    const base = g * 24;
    for (let i = 0; i < 9; i++) sixThirds.push([Number(((base + i) / 24).toFixed(6)), i % 2 === 1 ? 0.01 : 2.0]);
    for (let i = 9; i < 24; i++) sixThirds.push([Number(((base + i) / 24).toFixed(6)), 1.5]);
  }
  const rSix = 정지.analyzeStutter(sixThirds);
  assert.equal(rSix.pass, false, '소수 6자리 pts_time 잘림(1.999998초)에서도 2초 끊김을 놓치지 않는다');
  assert.equal(rSix.seconds, 2);
  // 정상 1초 뒤 영상 끝 마지막 96프레임(48fps 4장 반복 = 정확히 2.0초) + 끝에 동일 장 1장 더 붙어도 잡는다(GPT r2/r3 P1-2·P1-3)
  const eof48 = [
    ...Array.from({ length: 48 }, (_, i) => [i / 48, 1.5]),
    ...Array.from({ length: 96 }, (_, i) => [(48 + i) / 48, i % 4 === 0 ? 2.0 : 0.01]),
  ];
  const rEof = 정지.analyzeStutter(eof48);
  assert.equal(rEof.pass, false, '영상 끝 96프레임(정확히 2.0초)도 잡는다');
  assert.equal(rEof.seconds, 2);
  const rEofExtra = 정지.analyzeStutter([...eof48, [144 / 48, 0.01]]);
  assert.equal(rEofExtra.pass, false, '끝에 동일 장 1장이 더 붙어도 보정이 사라지지 않는다');
  assert.equal(rEofExtra.seconds, 2.02);
  const rEofHold = 정지.analyzeStutter([...eof48, [144 / 48, 0.01], [145 / 48, 0.01]]);
  assert.equal(rEofHold.pass, false, '끝에 정지가 더 길게 붙어도 1주기(2.00초)만 세고 과집계하지 않는다');
  assert.equal(rEofHold.seconds, 2);
  // 영상 첫 장부터 48fps 4장 반복 96프레임(2.0초) — 실제 tblend 출력(95개, 1/48초 시작 · index 3 첫 움직임)도 앞 첫 주기까지 세어 잡는다(GPT r4 P1-1)
  const tblendFromZero48 = Array.from({ length: 95 }, (_, idx) => [(idx + 1) / 48, (idx + 1) % 4 === 0 ? 2.0 : 0.01]);
  const rTblendZero = 정지.analyzeFrames(tblendFromZero48);
  assert.equal(rTblendZero.stutter.pass, false, '실제 tblend 출력(95프레임, 0번 장 없음)의 첫 2초 끊김도 잡는다');
  assert.equal(rTblendZero.stutter.seconds, 2);
  assert.equal(rTblendZero.allPass, false, '종합 판정 allPass는 정지·끊김을 함께 반영한다(GPT r4 P2-2)');
  // 끊김 2.0초(1~3초) 직후 0.5초 정지 화면(3.0~3.5초) 뒤 정상 움직임 재개에도 마지막 주기가 빠지지 않는다(GPT r4 P1-2)
  const holdThenMove48 = [
    ...Array.from({ length: 48 }, (_, i) => [i / 48, 1.5]),
    ...Array.from({ length: 96 }, (_, i) => [(48 + i) / 48, i % 4 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 24 }, (_, i) => [(144 + i) / 48, 0.01]),
    ...Array.from({ length: 48 }, (_, i) => [(168 + i) / 48, 1.5]),
  ];
  const rHoldMove = 정지.analyzeStutter(holdThenMove48);
  assert.equal(rHoldMove.pass, false, '끊김 뒤 정지 후 움직임 재개에도 마지막 주기를 잃지 않는다');
  assert.equal(rHoldMove.seconds, 2);
  // 영상 끝 정확히 4주기(24fps 8프레임: 0,2,4,6 움직임 · 관측 간격 3개 + 끝 보정 1개 = 4주기)도 버려지지 않는다(GPT r4 P1-3)
  const sixWithEofFour = [];
  for (let g = 0; g < 5; g++) {
    const base = g * 24;
    for (let i = 0; i < 9; i++) sixWithEofFour.push([Number(((base + i) / 24).toFixed(6)), i % 2 === 1 ? 0.01 : 2.0]);
    for (let i = 9; i < 24; i++) sixWithEofFour.push([Number(((base + i) / 24).toFixed(6)), 1.5]);
  }
  for (let i = 0; i < 8; i++) sixWithEofFour.push([Number(((120 + i) / 24).toFixed(6)), i % 2 === 1 ? 0.01 : 2.0]);
  const rSixEof = 정지.analyzeStutter(sixWithEofFour);
  assert.equal(rSixEof.pass, false, '영상 끝 정확히 4주기(8장) 구간도 minSteps 전 보정으로 잡는다');
  assert.equal(rSixEof.seconds, 2);
  // VFR 긴 정지(1.33초 뒤 마지막 중복 장이 3.0초)는 maxDt 초과라 끊김 시간으로 부풀리지 않는다(GPT r3 P1-4)
  const vfrTailFreeze = [
    ...Array.from({ length: 24 }, (_, i) => [i / 24, 1.5]),
    ...Array.from({ length: 9 }, (_, i) => [1 + i / 24, i % 2 === 1 ? 0.01 : 2.0]),
    [3.0, 0.01],
  ];
  const rVfr = 정지.analyzeStutter(vfrTailFreeze);
  assert.equal(rVfr.pass, true, 'VFR 긴 정지 꼬리를 끊김으로 부풀리지 않는다');
  assert.ok(rVfr.seconds < 0.5, String(rVfr.seconds));
  // 30fps 2-3 풀다운 12fps 60프레임(tblend 59개: 2,5,7,10... 움직임, 정확히 2.00초)도 잡는다(GPT r5 P1-1)
  const pulldown30 = Array.from({ length: 59 }, (_, idx) => {
    const f = idx + 1;
    const isMove = f % 5 === 2 || f % 5 === 0;
    return [f / 30, isMove ? 2.0 : 0.01];
  });
  const rPull = 정지.analyzeStutter(pulldown30);
  assert.equal(rPull.pass, false, '30fps 2-3 풀다운 12fps 2.00초도 잡는다');
  assert.equal(rPull.seconds, 2);
  // 48fps에서 3장 간격 → 5장 간격으로 주기가 바뀔 때 경계 프레임을 두 번 세지 않는다(GPT r5 P1-2)
  const stepJump48 = [
    ...Array.from({ length: 48 }, (_, i) => [i / 48, 1.5]),
    ...Array.from({ length: 45 }, (_, i) => [(48 + i) / 48, i % 3 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 50 }, (_, i) => [(93 + i) / 48, i % 5 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 24 }, (_, i) => [(143 + i) / 48, 1.5]),
  ];
  const rJump = 정지.analyzeStutter(stepJump48);
  assert.equal(rJump.pass, true, '주기 변경 경계 1.98초를 중복 집계해 2.04초로 차단하지 않는다');
  assert.ok(rJump.seconds < 2, String(rJump.seconds));
  // 48fps 끝 미완성 반주기(0,4,8,12 움직임 + 13번 1장 중복 끝)는 온전한 4주기로 올려 집계하지 않는다(GPT r5 P1-3)
  const halfTail48 = [
    ...Array.from({ length: 84 }, (_, i) => [i / 48, i % 4 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 24 }, (_, i) => [(84 + i) / 48, 1.5]),
    ...Array.from({ length: 14 }, (_, i) => [(108 + i) / 48, i % 4 === 0 ? 2.0 : 0.01]),
  ];
  assert.equal(정지.analyzeStutter(halfTail48).pass, true, '끝 미완성 반주기를 4주기로 올려 1.75초를 2.04초로 부풀리지 않는다');
  // 24주기 × 0.0832초 = 1.9968초(실제 2초 미만)는 반올림으로 차단하지 않고 1.99초 통과로 표시한다(GPT r5 P1-4)
  const nearTwo = [];
  for (let i = 0; i < 49; i++) nearTwo.push([i * 0.0416, i % 2 === 0 ? 2.0 : 0.01]);
  const rNear = 정지.analyzeStutter(nearTwo);
  assert.equal(rNear.pass, true, '1.9968초는 2초 미만이라 통과한다');
  assert.equal(rNear.seconds, 1.99, '통과 시 표시값도 2.00으로 올림하지 않는다');
  // 30fps 2-3 풀다운 2.00초 뒤에 정지 화면(60~74)과 정상 움직임(75~)이 이어져도 3프레임 주기를 줄여 세지 않는다(GPT r6 P1-1)
  const pullThenFreeze = [
    ...Array.from({ length: 60 }, (_, f) => [f / 30, (f % 5 === 0 || f % 5 === 2) ? 2.0 : 0.01]),
    ...Array.from({ length: 15 }, (_, i) => [(60 + i) / 30, 0.01]),
    ...Array.from({ length: 20 }, (_, i) => [(75 + i) / 30, 1.5]),
  ];
  const rPullFreeze = 정지.analyzeStutter(pullThenFreeze);
  assert.equal(rPullFreeze.pass, false, '30fps 2-3 풀다운 2초 뒤 정지 화면이 이어져도 2.00초로 차단한다');
  assert.equal(rPullFreeze.seconds, 2);
  // 48fps 2.00초 끊김 뒤 중복 2장(96~97) + 움직임 재개(98~): 버려질 1스텝 후보(92→98)가 앞 구간 끝 보정을 막지 않는다(GPT r6 P1-2)
  const extraTwoDups48 = [
    ...Array.from({ length: 96 }, (_, i) => [i / 48, i % 4 === 0 ? 2.0 : 0.01]),
    [96 / 48, 0.01], [97 / 48, 0.01],
    ...Array.from({ length: 24 }, (_, i) => [(98 + i) / 48, 1.5]),
  ];
  const rExtraTwo = 정지.analyzeStutter(extraTwoDups48);
  assert.equal(rExtraTwo.pass, false, '버려진 1스텝 후보 뒤에서도 앞 구간 마지막 주기를 보존한다');
  assert.equal(rExtraTwo.seconds, 2);
  // 48fps 끝 남은 2장(0.0417초 < minDt 0.0571초)은 4번째 주기로 인정하지 않는다(GPT r6 P1-3)
  const shortTailMinDt = [
    ...Array.from({ length: 87 }, (_, i) => [i / 48, i % 3 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 24 }, (_, i) => [(87 + i) / 48, 1.5]),
    ...Array.from({ length: 11 }, (_, i) => [(111 + i) / 48, i % 3 === 0 ? 2.0 : 0.01]),
  ];
  const rShortTail = 정지.analyzeStutter(shortTailMinDt);
  assert.equal(rShortTail.pass, true, 'minDt 미만의 끝 미완성 주기는 4번째 주기로 인정하지 않는다');
  assert.equal(rShortTail.seconds, 1.81);
  // 50fps 7장 간격(정확히 0.14초) 반복: 부동소수점 0.14000000000000012 오차로 끊김을 놓치지 않는다(GPT r6 P1-4)
  const exactMaxDt50 = Array.from({ length: 140 }, (_, i) => [i / 50, i % 7 === 0 ? 2.0 : 0.01]);
  const rExact50 = 정지.analyzeStutter(exactMaxDt50);
  assert.equal(rExact50.pass, false, '50fps 7장(0.14초) 부동소수 오차에서도 2.80초 끊김을 잡는다');
  assert.equal(rExact50.seconds, 2.8);
  // FFmpeg signalstats %g 지수 표기(YAVG=7.71605e-06)와 pts_time:N/A를 정확히 파싱한다(GPT r6 P1-5)
  const sciLines = [
    'frame:0    pts:0    pts_time:N/A',
    'lavfi.signalstats.YAVG=9.5',
    ...Array.from({ length: 72 }, (_, i) => [
      `frame:${i + 1}    pts:${i}    pts_time:${(i / 24).toFixed(6)}`,
      `lavfi.signalstats.YAVG=${i % 2 === 0 ? '2' : '7.71605e-06'}`,
    ]).flat(),
  ].join('\n');
  const parsedSci = 정지.parseFrameDiffs(sciLines);
  assert.equal(parsedSci.length, 72);
  assert.ok(parsedSci[1][1] < 1e-4, String(parsedSci[1][1]));
  const rSci = 정지.analyzeStutter(parsedSci);
  assert.equal(rSci.pass, false, '지수 표기 YAVG=7.71605e-06을 중복 프레임으로 읽어 3.00초 끊김을 잡는다');
  assert.equal(rSci.seconds, 3);
  // 30fps 안 11fps([..., 3, 3, 2, 3]) 2.00초 뒤 정지 화면이 이어져도 3프레임 마지막 주기를 유지한다(GPT r7 P1-1)
  let prevSrc11 = -1;
  const fps11ThenFreeze = [
    ...Array.from({ length: 60 }, (_, f) => {
      const src = Math.floor((11 * f + 6) / 30);
      const move = src !== prevSrc11;
      prevSrc11 = src;
      return [f / 30, move ? 2.0 : 0.01];
    }),
    ...Array.from({ length: 15 }, (_, i) => [(60 + i) / 30, 0.01]),
    ...Array.from({ length: 20 }, (_, i) => [(75 + i) / 30, 1.5]),
  ];
  const r11Freeze = 정지.analyzeStutter(fps11ThenFreeze);
  assert.equal(r11Freeze.pass, false, '30fps 안 11fps 2초 뒤 정지 화면이 붙어도 2.00초로 차단한다');
  assert.equal(r11Freeze.seconds, 2);
  // 가변 프레임률(48fps 78장 3장 간격 → 30fps 12장 2장 간격 + 정지): 마지막 주기 길이를 끝 프레임 간격으로 재어 2.025초를 잡는다(GPT r7 P1-2)
  const mixedFpsFreeze = [
    ...Array.from({ length: 78 }, (_, i) => [i / 48, i % 3 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 12 }, (_, i) => [78 / 48 + i / 30, i % 2 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 15 }, (_, i) => [78 / 48 + (12 + i) / 30, 0.01]),
    ...Array.from({ length: 15 }, (_, i) => [78 / 48 + (27 + i) / 30, 1.5]),
  ];
  const rMixed = 정지.analyzeStutter(mixedFpsFreeze);
  assert.equal(rMixed.pass, false, '48fps→30fps 가변 프레임률 2.025초 뒤 정지 화면에서도 마지막 주기를 놓치지 않는다');
  assert.equal(rMixed.seconds, 2.03);
  // 24fps 안 10fps([2, 2, 3, 2, 3] × 4 = 48장 2.00초) 뒤 정지: 최장 접미사 주기 예측으로 마지막 3장을 보존한다(GPT r8 P1-1)
  const pat10 = [2, 2, 3, 2, 3];
  const move10 = new Set([0]);
  let acc10 = 0;
  for (let c = 0; c < 4; c++) for (const step of pat10) { acc10 += step; if (acc10 < 48) move10.add(acc10); }
  const fps10Freeze = [
    ...Array.from({ length: 48 }, (_, i) => [i / 24, move10.has(i) ? 2.0 : 0.01]),
    ...Array.from({ length: 12 }, (_, i) => [(48 + i) / 24, 0.01]),
    ...Array.from({ length: 12 }, (_, i) => [(60 + i) / 24, 1.5]),
  ];
  const r10Freeze = 정지.analyzeStutter(fps10Freeze);
  assert.equal(r10Freeze.pass, false, '24fps 안 10fps [2,2,3,2,3]×4 뒤 정지 화면도 2.00초로 차단한다');
  assert.equal(r10Freeze.seconds, 2);
  // 30fps 3장 간격 2초 tblend 출력에서 1번 프레임 시각만 1/48초로 앞당겨도 0번 누락 보정이 유지된다(GPT r8 P1-2)
  const headJitter30 = Array.from({ length: 59 }, (_, idx) => {
    const f = idx + 1;
    return [f === 1 ? 1 / 48 : f / 30, f % 3 === 0 ? 2.0 : 0.01];
  });
  const rHeadJitter = 정지.analyzeStutter(headJitter30);
  assert.equal(rHeadJitter.pass, false, '1번 프레임 시각 흔들림에도 0번 누락 보정으로 2.00초를 잡는다');
  assert.equal(rHeadJitter.seconds, 2);
  // 30fps 3장 간격 2초에서 58번 프레임 시각만 1.95초로 늦추고 60번부터 정지해도 다음 프레임 시각(2.00초)을 보존한다(GPT r8 P1-3)
  const tailJitter30 = [
    ...Array.from({ length: 60 }, (_, f) => [f === 58 ? 1.95 : f / 30, f % 3 === 0 ? 2.0 : 0.01]),
    ...Array.from({ length: 15 }, (_, i) => [(60 + i) / 30, 0.01]),
    ...Array.from({ length: 15 }, (_, i) => [(75 + i) / 30, 1.5]),
  ];
  const rTailJitter = 정지.analyzeStutter(tailJitter30);
  assert.equal(rTailJitter.pass, false, '58번 프레임 시각 흔들림 뒤 정지에서도 60번 시각(2.00초)을 놓치지 않는다');
  assert.equal(rTailJitter.seconds, 2);
  // 30fps 안 11fps 위상 offset=10(주기 11스텝) + 정지: 접미사 상한 32로 마지막 3프레임을 보존한다(GPT r9 P1-1)
  let prev11Phase = -1;
  const fps11Phase10 = [
    ...Array.from({ length: 60 }, (_, f) => {
      const s = Math.floor((11 * f + 10) / 30);
      const m = s !== prev11Phase; prev11Phase = s;
      return [f / 30, m ? 2.0 : 0.01];
    }),
    ...Array.from({ length: 15 }, (_, i) => [(60 + i) / 30, 0.01]),
    ...Array.from({ length: 15 }, (_, i) => [(75 + i) / 30, 1.5]),
  ];
  const r11Phase10 = 정지.analyzeStutter(fps11Phase10);
  assert.equal(r11Phase10.pass, false, '30fps 안 11fps 위상 offset=10 뒤 정지도 2.00초로 차단한다');
  assert.equal(r11Phase10.seconds, 2);
  // 30fps tblend 출력 3번 프레임 시각 흔들림(7/60초)에서도 0초 시작을 복원한다(GPT r9 P1-2)
  const f3Jitter30 = Array.from({ length: 59 }, (_, idx) => {
    const f = idx + 1;
    return [f === 3 ? 7 / 60 : f / 30, f % 3 === 0 ? 2.0 : 0.01];
  });
  const rF3Jitter = 정지.analyzeStutter(f3Jitter30);
  assert.equal(rF3Jitter.pass, false, '3번 프레임 시각 흔들림에도 0초 시작 복원으로 2.00초를 잡는다');
  assert.equal(rF3Jitter.seconds, 2);
  // 30fps 끝 54번 프레임 시각 흔들림(109/60초) + 59번 EOF에서도 마지막 프레임 간격(1/30초)을 유지한다(GPT r9 P1-3)
  const f54JitterEof = Array.from({ length: 60 }, (_, f) => [f === 54 ? 109 / 60 : f / 30, f % 3 === 0 ? 2.0 : 0.01]);
  const rF54Eof = 정지.analyzeStutter(f54JitterEof);
  assert.equal(rF54Eof.pass, false, '54번 프레임 흔들림 EOF에서도 마지막 간격(1/30초)으로 2.00초를 잡는다');
  assert.equal(rF54Eof.seconds, 2);
  // 30fps 4프레임 간격 2초 tblend 출력의 시작 PTS가 +10ms 밀려도 중앙 간격 복원으로 첫 주기를 보존한다(GPT r10 P1-2)
  const ptsOffset30 = Array.from({ length: 59 }, (_, idx) => {
    const f = idx + 1;
    return [0.01 + f / 30, f % 4 === 0 ? 2.0 : 0.01];
  });
  const rPtsOff = 정지.analyzeStutter(ptsOffset30);
  assert.equal(rPtsOff.pass, false, '+10ms 시작 PTS 오프셋에서도 첫 주기를 0.133초로 복원해 2.00초를 잡는다');
  assert.equal(rPtsOff.seconds, 2);
  // 30fps 58번 프레임만 1.95초로 흔들린 59번 EOF에서도 중앙 간격(1/30초)으로 2.00초를 잡는다(GPT r10 P1-3)
  const f58JitterEof = Array.from({ length: 60 }, (_, f) => [f === 58 ? 1.95 : f / 30, f % 3 === 0 ? 2.0 : 0.01]);
  const rF58Eof = 정지.analyzeStutter(f58JitterEof);
  assert.equal(rF58Eof.pass, false, '58번 흔들림 EOF에서도 끝 중앙 간격(1/30초)으로 2.00초를 잡는다');
  assert.equal(rF58Eof.seconds, 2);
});
test('프레임 끊김 — 부드러운 24fps · 48fps · 48fps 안 24fps 2배 반복은 통과', () => {
  for (const fps of [24, 48]) {
    const r = 정지.analyzeFrames(끊김프레임([0, 1, 2, 3], fps, () => 1.5));
    assert.equal(r.stutter.pass, true, `${fps}fps`);
    assert.equal(r.allPass, true, `${fps}fps`);
    assert.equal(r.stutter.seconds, 0, `${fps}fps`);
    assert.equal(r.stutter.worstFps, null);
    assert.equal(검사.stutterFinding(r, null), null);
  }
  const smooth24in48 = Array.from({ length: 144 }, (_, i) => [i / 48, i % 2 === 0 ? 2.0 : 0.01]);
  assert.equal(정지.analyzeStutter(smooth24in48).pass, true, '24fps-in-48fps는 실효 24fps라 통과');
});
test('프레임 끊김 — 초마다 앞 0.5초 멈춤 + 뒤 0.5초 움직임과 UI 타이핑·화면녹화 정지 묶음(30fps)은 끊김이 아니다', () => {
  const r = 정지.analyzeStutter(끊김프레임([0, 1, 2], 24, (i, fps) => (i < fps / 2 ? 0.01 : 2.0)));
  assert.equal(r.pass, true);
  assert.equal(r.seconds, 0);
  // synkbrief 포스트잇인증 · yuhobuilds 방문1039 실측 패턴: 30fps에서 3~4프레임 정지 묶음 뒤 1~2프레임 UI 갱신 반복
  const uiTyping = 끊김프레임([0, 1, 2, 3], 30, (i) => (i % 5 < 3 ? 0.0 : 5.0));
  const rUi = 정지.analyzeStutter(uiTyping);
  assert.equal(rUi.pass, true, 'UI 타이핑·화면녹화 묶음 정지는 오탐하지 않는다');
  assert.equal(rUi.seconds, 0);
});
test('프레임 끊김 — 1초만 단발 끊김은 기록하되 통과 · 요약은 소수 둘째 자리로 표시', () => {
  const frames = [...끊김프레임([0], 24, (i) => (i % 2 ? 0.01 : 2.0)), ...끊김프레임([1, 2], 24, () => 1.5)];
  const r = 정지.analyzeStutter(frames);
  assert.equal(r.pass, true);
  assert.ok(r.seconds > 0.8 && r.seconds < 1.2, String(r.seconds));
  assert.equal(검사.stutterFinding({ stutter: r }, null), null);
  assert.equal(검사.stutterSummary({ stutter: { pass: true, seconds: 1.98 } }, null), '1.98초 통과', '1.98초를 2.0초로 반올림해 모순 표시하지 않는다(GPT r4 P2-1)');
  // 음수 · 유한하지 않은 시각과 너무 짧은 클립(18장 미만)은 무시한다
  assert.equal(정지.analyzeStutter([[-1, 2], [NaN, 0.01], ...끊김프레임([5], 10, (i) => (i % 2 ? 0.01 : 2.0))]).seconds, 0);
  assert.equal(정지.STUTTER.minSeconds, 2.0);
});
test('프레임 끊김 — 「프레임끊김판단」 까닭이 있으면 요약까지 확인할 것으로 일치시키고 와일드카드·NFD+변형선택자·홀로자모·짧은 글은 거절한다', () => {
  assert.equal(검사.stutterReason({ 프레임끊김판단: '  스톱모션 연출  ' }), '스톱모션 연출');
  assert.equal(검사.stutterReason({ 프레임끊김판단: 'สต็อปโมชัน' }), 'สต็อปโมชัน', '정상 외국어 결합 부호는 보존한다(GPT r6 P2)');
  assert.equal(검사.stutterReason({}), '');
  assert.equal(검사.stutterReason(null), '');
  assert.equal(검사.stutterReason({ 프레임끊김판단: 3 }), '');
  const nfdWithZws = '전체'.normalize('NFD').split('').join('\u200B');
  const nfdWithVs16 = '전체'.normalize('NFD').split('').join('\uFE0F');
  for (const bad of ['*', '**', '＊', '컷*', 'all', 'ALL', 'ａｌｌ', '전체', '전체'.normalize('NFD'), nfdWithZws, nfdWithVs16, 'ㄱㄴㄷㄹ', '전체\u200B\u200B', '\u3164'.repeat(4), '\uFEFF\u200B\u200B\u200B\u200B', '???', '짧음', 'ab']) {
    assert.equal(검사.stutterReason({ 프레임끊김판단: bad }), '', bad);
  }
  // 6곳으로 갈린 끊김(중간에 정상 1초 끼움) → 앞 5곳 + 「외 1곳」
  const multi = [];
  for (let g = 0; g < 6; g++) {
    const base = g * 2;
    multi.push(...끊김프레임([base], 24, (i) => (i % 2 ? 0.01 : 2.0)));
    multi.push(...끊김프레임([base + 1], 24, () => 1.5));
  }
  const r = 정지.analyzeFrames(multi);
  assert.equal(r.stutter.pass, false);
  const f = 검사.stutterFinding(r, { 끊김: 검사.stutterReason({ 프레임끊김판단: '스톱모션 연출' }) });
  assert.equal(`${f.level}:${f.code}`, `${규칙.LOOK}:frame-stutter`);
  assert.match(f.message, /「프레임끊김판단」: 스톱모션 연출/);
  assert.match(f.message, / 외 1곳/);
  assert.match(검사.stutterSummary(r, f), /확인할 것$/, '파일 요약도 확인할 것으로 일치한다(GPT P2-1)');
});

test('12-09 교차 검수 GA1·CA4 — PULSE실사 칸과 레거시 오팔린실사 편 호환 및 이야기 편(다시우산) 21시 칸 오탐 방지', () => {
  const accounts = {
    'lab-instagram': {
      brand: 'LAB', platform: 'instagram', timeZone: 'Asia/Ulaanbaatar',
      dailyTimes: ['08:00', '13:00', '20:00'],
      dailyFormats: ['손글씨이름', 'PULSE실사', '이야기'],
      dailyFormatsFrom: { 손글씨이름: '2026-12-08', PULSE실사: '2026-12-08' },
    },
  };
  const okLegacy = 검사.slotTimeFindings(
    { name: 'LAB_리벳인사_mn_20261209', prep: { 브랜드: 'LAB', 형식: '오팔린실사' }, accounts },
    [{ account: 'lab-instagram', time: '2026-12-11T14:00:00+09:00', raw: {} }],
  );
  assert.deepEqual(okLegacy.filter((f) => f.code === 'slot-format-mismatch'), [], '레거시 오팔린실사 편이 PULSE실사 14시 칸에서 통과한다');
  const badSwap = 검사.slotTimeFindings(
    { name: 'LAB_리벳인사_mn_20261209', prep: { 브랜드: 'LAB', 형식: 'PULSE실사' }, accounts },
    [{ account: 'lab-instagram', time: '2026-12-11T09:00:00+09:00', raw: {} }],
  );
  assert.equal(badSwap.filter((f) => f.code === 'slot-format-mismatch').length, 1, 'PULSE실사 편을 손글씨이름 09시 칸에 걸면 차단');
  const storyOk = 검사.slotTimeFindings(
    { name: 'LAB_다시우산을쓴몽글_mn_20261209', prep: { 브랜드: 'LAB' }, accounts },
    [{ account: 'lab-instagram', time: '2026-12-11T21:00:00+09:00', raw: {} }],
  );
  assert.deepEqual(storyOk.filter((f) => f.code === 'slot-format-mismatch'), [], '다시우산(시우 부분 문자열) 이야기 편이 21시 칸에서 막히지 않는다');
});

test('12-09 핵심 등급 GD1 — 형식 미기재 일반 편(LAB_겨울_mn_20261215)을 화요일 21:00(한국) 댓글참여 칸에 걸면 slot-format-mismatch', () => {
  const { 편형식판정 } = require('../tools/lib/LAB이야기관문.js');
  assert.equal(편형식판정('LAB_겨울_mn_20261215', {}), null, '편형식판정의 일반 편 null 계약은 그대로');
  const 몽골 = { brand: 'LAB', platform: 'instagram', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '참여그래픽', '이야기'],
    dailyWeekdayFormats: { tue: ['손글씨이름', 'PULSE실사', '댓글참여'], thu: ['손글씨이름', 'PULSE실사', '댓글참여'], sat: ['손글씨이름', 'PULSE실사', '댓글참여'] } };
  const accounts = { 'lab-instagram': 몽골 };
  const 판 = (time) => [{ account: 'lab-instagram', platform: 'instagram', time, raw: {} }];
  const 짚음 = (name, time, prep = {}) => 검사.slotTimeFindings({ name, prep: { 브랜드: 'LAB', ...prep }, accounts }, 판(time)).filter((f) => f.code === 'slot-format-mismatch');
  // 화요일 한국 21:00 = 울란바토르 20:00 댓글참여 칸
  const 화 = 짚음('LAB_겨울_mn_20261215', '2026-12-15T21:00:00+09:00');
  assert.equal(화.length, 1);
  assert.equal(화[0].level, 규칙.FIX);
  assert.match(화[0].message, /이야기\(형식 미기재 일반 편\) 편인데 .*20:00 댓글참여 칸/);
  // 13:00 PULSE실사 · 08:00 손글씨이름 칸도 자체 형식 칸이라 짚는다
  assert.equal(짚음('LAB_겨울_mn_20261215', '2026-12-15T14:00:00+09:00').length, 1);
  assert.equal(짚음('LAB_겨울_mn_20261215', '2026-12-15T09:00:00+09:00').length, 1);
  // 수요일 20:00은 이야기 칸 — 조용하다
  assert.deepEqual(짚음('LAB_겨울_mn_20261216', '2026-12-16T21:00:00+09:00'), []);
  // 댓글참여 편은 화요일 20:00 칸에서 조용하고, PULSE실사 칸에 레거시 오팔린실사 편도 호환 그대로
  assert.deepEqual(짚음('LAB_댓글참여_mn_20261215', '2026-12-15T21:00:00+09:00'), []);
  assert.deepEqual(짚음('LAB_리벳인사_mn_20261215', '2026-12-15T14:00:00+09:00', { 형식: '오팔린실사' }), []);
  assert.deepEqual(짚음('LAB_리벳인사_mn_20261215', '2026-12-15T14:00:00+09:00', { 형식: 'PULSE실사' }), []);
});

test('기존 수요일 09시 손글씨 예약은 같은 날 울란바토르 12시 손글씨 칸으로 센다', () => {
  const T = require('../tools/lib/계정시간.js');
  const { accounts: 원장 } = require('../docs/마케팅/sns-계정.json');
  const 계정들 = ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube'];
  // 원장 배포 시점과 무관하게 개편 시간표에서 예전 예약을 검사한다. 실제 계정의 현지 시간대는 그대로 쓴다.
  const accounts = Object.fromEntries(계정들.map((계정) => [계정, {
    timeZone: 원장[계정].timeZone, dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '이야기'],
    dailyWeekdayFormats: { wed: ['손글씨이름', '이야기'] },
  }]));
  for (const [name, day] of [['LAB_손글씨이름_테눈_mn_20261209', '2026-12-16'], ['LAB_손글씨이름_미셸_mn_20261212', '2026-12-23']]) {
    const time = day + 'T09:00:00+09:00';
    const plates = 계정들.map((account) => ({ account, time }));
    for (const { account } of plates) {
      // 원장에 개편 전 세 칸이 남은 경우에도 기존 예약의 날짜와 형식은 같아야 한다.
      const 실제 = T.slotAt(time, 원장[account], { 돌아서: true, 열린칸만: true });
      const 옛시간표 = T.allSlots(원장[account], day).length === 3;
      assert.equal(실제.day, day);
      assert.deepEqual(실제.slot, { time: 옛시간표 ? '08:00' : '12:00', format: '손글씨이름' });
      const 칸 = T.slotAt(time, accounts[account], { 돌아서: true, 열린칸만: true });
      assert.equal(칸.day, day);
      assert.deepEqual(칸.slot, { time: '12:00', format: '손글씨이름' });
    }
    const 결과 = 검사.slotTimeFindings({ name, accounts, prep: { 브랜드: 'LAB' } }, plates);
    assert.deepEqual(결과.filter((f) => f.code === 'slot-format-mismatch'), []);
    assert.equal(결과.length, plates.length);
    assert.deepEqual(결과.map((f) => f.where).sort(), plates.map((p) => p.account).sort());
    assert.ok(결과.every((f) => f.level === '확인할 것' && f.code === 'slot-time'));
  }
});

test('12-15 LAB 이야기 원본은 이해 시험 정형 기록이 필요하고 「이야기판단」 사유로 넘기지 못한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audience-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '게시'));
  const 검사결과 = (prep = {}, name = 'LAB_가게_mn_20261215') => codes(검사.audienceTestFindings({ name, dir, prep: { 브랜드: 'LAB', ...prep } }));
  const code = 'lab-story-missing-audience-test';
  const 없음 = ['고칠 것:' + code];
  assert.deepEqual(검사결과(), 없음);
  assert.deepEqual(검사결과({}, 'LAB_가게_mn_20261214'), []);
  assert.deepEqual(검사결과({}, 'LAB_가게_mn_20261214b'), []);
  assert.deepEqual(검사결과({}, 'LAB_가게_mn_20261215b'), 없음);
  assert.deepEqual(검사결과({}, 'LAB_가게_mn_20261215B'), 없음);
  for (const 계정 of ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube', 'lab-us-youtube']) {
    assert.deepEqual(검사결과({ 판: [{ 계정: 'lab-jp-instagram', 두채널자동: true }, { 계정, 돌림: true }] }), 없음, 계정);
    assert.deepEqual(검사결과({ 판: [{ 계정, 두채널자동: true }] }), 없음, 계정);
  }
  assert.deepEqual(검사결과({ 원본편: 'LAB_원본', 판: [{ 계정: 'lab-youtube', 돌림: true }] }), []);
  assert.deepEqual(검사결과({ 판: [{ 계정: 'lab-vn-youtube', 돌림: true }] }), []);
  for (const 형식 of ['노래', '퀴즈', '손글씨이름', '참여그래픽', '댓글참여', 'PULSE실사', '오팔린실사']) assert.deepEqual(검사결과({ 형식 }), [], 형식);
  for (const prep of [{ 브랜드: 'PULSE' }, { 나라판본: true }, { 판: [{ 돌림: true }, { 두채널자동: true }] }]) assert.deepEqual(검사결과(prep), [], JSON.stringify(prep));
  assert.deepEqual(검사결과({ 돌림: { 형식: '이야기', 판본: { US: {} } } }), 없음);
  assert.deepEqual(검사결과({ 판: [{ 돌림: true }, { 계정: 'lab-instagram' }] }), 없음);
  // 12-16 r2 GA1: 「이야기판단」 사유가 있어도 확인할 것으로 낮추지 않는다.
  assert.deepEqual(검사결과({ 이야기판단: { [code]: '짧은사유', 전체: '공통으로 넘기지 않음' } }), 없음);
  assert.deepEqual(검사결과({ 이야기판단: { [code]: '시험을 생략함' } }), 없음);
  const [막힘] = 검사.audienceTestFindings({ name: 'LAB_가게_mn_20261215', dir, prep: { 브랜드: 'LAB', 이야기판단: { [code]: '시험을 생략함' } } });
  assert.equal(막힘.where, '게시/이해시험.json');
  assert.doesNotMatch(막힘.message, /이야기판단/);
});

test('이해 시험은 게시/이해시험.json의 1~5 숫자 점수만 인정하고 명단·자유 문장·기준·미실행은 막는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audience-record-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '게시'));
  const 기록파일 = path.join(dir, '게시', '이해시험.json');
  const 기획파일 = path.join(dir, '기획.md');
  const 판정 = () => codes(검사.audienceTestFindings({ name: 'LAB_가게_mn_20261215', dir, prep: { 브랜드: 'LAB', 형식: '이야기' } }));
  const 파일 = (내용) => {
    fs.rmSync(기획파일, { force: true });
    fs.writeFileSync(기록파일, typeof 내용 === 'string' ? 내용 : JSON.stringify(내용));
    return 판정();
  };
  const 없음 = ['고칠 것:lab-story-missing-audience-test'];

  // 기획.md 자유 문장만 있고 JSON이 없으면 막는다.
  fs.rmSync(기록파일, { force: true });
  for (const 글 of ['## 이해 시험\n- 시험관: sonnet×2, haiku×2', '## 이해 시험\n- 재미 4점', '## 이해 시험\n- 재미: 4\n- 이해: 5', '낯선이시험 결과: 끝까지 시청']) {
    fs.writeFileSync(기획파일, 글);
    assert.deepEqual(판정(), 없음, 글);
  }

  for (const 내용 of [
    '', '{', 'null', '{}', '[]', '"x"', '"재미 4점"', '[{"재미":4,"이해":4}]', '4',
    // 명단·문자열 감상·문자열 점수·범위 밖
    { 시험관: 'sonnet×2, haiku×2' }, { sonnet: { 재미: 4, 이해: 4 } }, { 재미: '4', 이해: '4.5점' },
    { 재미: 0, 이해: 4 }, { 재미: 6, 이해: 4 }, { 재미: 4, 이해: -1 }, '{"재미":NaN,"이해":4}', { 재미: null, 이해: 4 }, { 재미: true, 이해: 4 },
    // 한쪽 점수만
    { 재미: 5 }, { 이해: 4 }, { 평균: 4.3 },
    // A1·GA2~GA5: 허용 밖 키가 하나라도 있으면 막는다
    { 실행: false, 재미: 4, 이해: 4 }, { 예시: true, 재미: 4, 이해: 4 }, { 구분: '미실행', 재미: 4, 이해: 4 },
    { 상태: '예시', 재미: 4, 이해: 4 }, { '재미(미실시)': 4, 이해: 4 }, { '결과 샘플': { 재미: 4, 이해: 4 } },
    { 판정: '통과', 재미: 4, 이해: 4 }, { status: 'done', 재미: 4, 이해: 4 }, { type: 'real', 재미: 4, 이해: 4 },
    { 시험관: 'sonnet', 재미: 4, 이해: 4 }, { todo: true, 재미: 4, 이해: 4 }, { 기준: { 재미: 4 }, 재미: 4, 이해: 4 },
    // 메타 타입
    { 편: true, 재미: 4, 이해: 4 }, { 메모: { 상태: '예시' }, 재미: 4, 이해: 4 }, { 날짜: 20261215, 재미: 4, 이해: 4 },
    { 넘김초: -1, 재미: 4, 이해: 4 }, { 넘김초: '끝까지', 재미: 4, 이해: 4 },
    // 결과 배열 모양
    { 결과: [] }, { 결과: { 재미: 4, 이해: 4 } }, { 결과: [{ 재미: 4 }] }, { 결과: [{ 재미: 4, 이해: 5 }, { 재미: 4 }] },
    { 결과: [{ 모델: 'sonnet', 재미: 4, 이해: 5 }] }, { 결과: [{ 예시: true, 재미: 4, 이해: 5 }] }, { 결과: [{ 상태: '대기', 재미: 4, 이해: 5 }] },
    { 결과: [{ 재미: 4, 이해: 5, 넘김초: -2 }] }, { 결과: [{ 재미: 4, 이해: 5, 한줄: 3 }] }, { 결과: [null] }, { 결과: [[{ 재미: 4, 이해: 5 }]] },
    { 결과: [{ 재미: 4, 이해: 5 }], 재미: 7 }, { 결과: [{ 재미: 4, 이해: 5 }], 상태: '예시' },
  ]) assert.deepEqual(파일(내용), 없음, typeof 내용 === 'string' ? 내용 : JSON.stringify(내용));

  for (const 기록 of [
    { 재미: 4, 이해: 5 }, { 재미: 1, 이해: 4.5, 넘김초: 3.2 }, { 재미: 4, 이해: 4, 넘김초: null },
    { 편: 'LAB_가게_mn_20261215', 영상: 'out/ig.mp4', 시각: '2026-12-15T10:00:00+09:00', 날짜: '2026-12-15', 메모: '시험 전 줄거리를 설명하지 않음', 재미: 4, 이해: 5 },
    // A2·GA6: 「시험 전 …하지 않음」 같은 메모 문장은 오탐하지 않는다
    { 결과: [{ 재미: 4, 이해: 5, 한줄: '반전이 명확함' }], 메모: '시험 전 줄거리를 설명하지 않음, 시험 완료 게시 대기' },
    { 결과: [{ 재미: 4, 이해: 5, 넘김초: null }, { 재미: 3.5, 이해: 4, 넘김초: 2, 메모: '끝까지 봄' }], 재미: 3.8, 이해: 4.5 },
  ]) assert.deepEqual(파일(기록), [], JSON.stringify(기록));
});

test('run()은 LAB 이야기 원본의 이해 시험 기록이 없거나 허용 밖이면 고칠 것, 유효하면 통과시킨다', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audience-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tools'));
  const mkt = path.join(root, 'docs', '마케팅');
  fs.mkdirSync(mkt, { recursive: true });
  fs.writeFileSync(path.join(mkt, 'sns-계정.json'), JSON.stringify({ accounts: { 'lab-instagram': { platform: 'instagram' } } }));
  const opts = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipVisualDiversity: true, skipResourcePdf: true, skipMusicAuto: true };
  const code = 'lab-story-missing-audience-test';
  const 판정 = async (name, 기록, extra = {}) => {
    const dir = 편만들기(root, name, {
      브랜드: 'LAB', 슬롯: '2026-12-16', 형식: '이야기', ...extra,
      판: [{ 계정: 'lab-instagram', 파일: '게시/01/video.mp4', 시각: '2026-12-16T14:00:00+09:00', 게시글: '게시/01/캡션.txt' }],
    }, { '게시/01/캡션.txt': '가게 이야기', ...(기록 === undefined ? {} : { '게시/이해시험.json': JSON.stringify(기록) }) });
    const { findings } = await 검사.run(dir, opts);
    return findings.filter((f) => f.code === code).map((f) => f.level);
  };
  assert.deepEqual(await 판정('LAB_없음_20261215', undefined), [규칙.FIX]);
  assert.deepEqual(await 판정('LAB_사유_20261215', undefined, { 이야기판단: { [code]: '시험을 생략함' } }), [규칙.FIX], 'GA1');
  for (const [i, 기록] of [
    { 실행: false, 재미: 4, 이해: 4 }, { 예시: true, 재미: 4, 이해: 4 }, { 구분: '미실행', 재미: 4, 이해: 4 },
    { 상태: '예시', 재미: 4, 이해: 4 }, { '재미(미실시)': 4, 이해: 4 }, { '결과 샘플': { 재미: 4, 이해: 4 } },
  ].entries()) assert.deepEqual(await 판정(`LAB_우회${i}_20261215`, 기록), [규칙.FIX], JSON.stringify(기록));
  assert.deepEqual(await 판정('LAB_점수_20261215', { 재미: 4, 이해: 5 }), []);
  assert.deepEqual(await 판정('LAB_결과_20261215', { 결과: [{ 재미: 4, 이해: 5, 한줄: '반전이 명확함' }], 메모: '시험 전 줄거리를 설명하지 않음, 시험 완료 게시 대기' }), [], 'A2·GA6·GA7');
});
