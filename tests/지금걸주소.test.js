'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { 지금걸주소, 원고주소적용, 주소붙이기 } = require('../tools/lib/지금걸주소.js');
const { load, plates } = require('../tools/lib/게시묶음.js');

const 한국어쪽 = 'https://synk.im/korean/idioms/';
const 업무쪽 = 'https://synk.im/shift/ai-one-task/';
const 영어판 = { 브랜드: 'LAB', 채널: 'youtube', 언어: 'en-US' };
const 기본행 = { brand: 'lab', channels: ['youtube'], languages: ['en', 'mn'],
  url: 한국어쪽, active: true, expiresOn: null, messageKey: 'try_here' };
const 빈결과 = { 주소: '', 끝줄: '' };

function 시험파일(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-current-link-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 파일 = path.join(폴더, '지금걸주소.json');
  return { 폴더, 파일, 쓰기: (...links) => fs.writeFileSync(파일, JSON.stringify({ version: 1, links })) };
}

test('동봉 설정의 각 브랜드와 채널은 활성화하면 허용된 주소와 해당 언어의 끝줄을 낸다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  const 설정 = require('../docs/오리진/지금걸주소.json');
  assert.equal(설정.version, 1);
  assert.deepEqual(new Set(설정.links.map(행 => 행.brand)), new Set(['lab', 'synkbrief', 'yuhobuilds', 'shift_blog']));
  쓰기(...설정.links.map(행 => ({ ...행, active: true, expiresOn: null })));
  for (const 행 of 설정.links) {
    assert.ok(행.channels.length && 행.languages.length);
    for (const 채널 of 행.channels) {
      for (const 언어 of 행.languages) {
        const { 주소, 끝줄 } = 지금걸주소({ 브랜드: 행.brand, 언어, 채널 }, { 파일 });
        assert.equal(주소, 행.url);
        assert.ok(끝줄.endsWith(' ' + 주소));
      }
    }
  }
});

test('같은 브랜드라도 선택한 채널과 언어의 주소 한 줄만 받는다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  쓰기(기본행, { ...기본행, channels: ['instagram'], url: 업무쪽 });
  assert.deepEqual(지금걸주소(영어판, { 파일 }), { 주소: 한국어쪽, 끝줄: 'Try it here ' + 한국어쪽 });
  assert.equal(지금걸주소({ ...영어판, 언어: 'mn', 채널: 'instagram' }, { 파일 }).끝줄, 'Энд туршаарай ' + 업무쪽);
  for (const 바꿈 of [{ 언어: 'ja' }, { 브랜드: 'synkbrief' }, { 채널: 'facebook' }, { 언어: 'en\n' }]) {
    assert.deepEqual(지금걸주소({ ...영어판, ...바꿈 }, { 파일 }), 빈결과);
  }
  쓰기(기본행, { ...기본행, active: false });
  assert.deepEqual(지금걸주소(영어판, { 파일 }), 빈결과);
});

test('외부와 변형 URL, 안내 키로 삽입한 새 줄을 반환하지 않는다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  for (const url of ['https://else.invalid/korean/idioms/', 'https://synk.im.evil.invalid/korean/idioms/',
    'http://synk.im/korean/idioms/', 'https://user@synk.im/korean/idioms/', 'https://synk.im:443/korean/idioms/',
    한국어쪽 + '?utm_source=post', 한국어쪽 + '#go', 한국어쪽 + '\n다른 줄', 한국어쪽 + '\u2028다른 줄',
    'https://synk.im/other/', 'https://synk.im/studio/../korean/idioms/', 'https://synk.im/korean/%69dioms/']) {
    쓰기({ ...기본행, url });
    assert.deepEqual(지금걸주소(영어판, { 파일 }), 빈결과, JSON.stringify(url));
  }
  for (const messageKey of ['try_here\r\nhttps://else.invalid', '__proto__', '다른 줄', ['try_here']]) {
    쓰기({ ...기본행, messageKey });
    assert.deepEqual(지금걸주소(영어판, { 파일 }), 빈결과);
  }
});

test('파일 부재와 파손, 비활성, 잘못된 날짜는 비우고 만료일은 한국 날짜 전체를 포함한다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  assert.deepEqual(지금걸주소(영어판, { 파일 }), 빈결과);
  for (const 내용 of ['{', 'null', '{"version":2,"links":[]}', '{"version":1,"links":{}}']) {
    fs.writeFileSync(파일, 내용);
    assert.equal(주소붙이기('원래 캡션', 영어판, { 파일 }), '원래 캡션');
  }
  for (const 바꿈 of [{ active: false }, { active: 'true' }, { expiresOn: '2026-02-30' }, { expiresOn: undefined }]) {
    쓰기({ ...기본행, ...바꿈 });
    assert.deepEqual(지금걸주소(영어판, { 파일, 지금: new Date('2026-01-01T00:00:00Z') }), 빈결과);
  }
  쓰기({ ...기본행, expiresOn: '2026-12-02' });
  assert.equal(지금걸주소(영어판, { 파일, 지금: new Date('2026-12-02T14:59:59.999Z') }).주소, 한국어쪽);
  assert.deepEqual(지금걸주소(영어판, { 파일, 지금: new Date('2026-12-02T15:00:00Z') }), 빈결과);
});

test('캡션과 블로그 본문에 이미 있는 주소를 두 번 붙이지 않는다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  쓰기(기본행);
  const 끝낸글 = 주소붙이기('Caption', 영어판, { 파일 });
  assert.equal(끝낸글, 'Caption\n\nTry it here ' + 한국어쪽);
  assert.equal(주소붙이기('Try it here ' + 한국어쪽, 영어판, { 파일 }), 'Try it here ' + 한국어쪽);
  for (const 글 of [끝낸글, '여기서 연습해요. synk.im/korean/idioms.', 'http://synk.im/korean/idioms/',
    '[바로 가기](' + 한국어쪽 + ')', '[연습](HTTPS://SYNK.IM/korean/idioms/)', 한국어쪽 + '에서 확인해요.', 한국어쪽 + '를 눌러요.',
    'synk.im/korean/idioms?from=post', 한국어쪽 + '#intro', '', null]) {
    assert.equal(주소붙이기(글, 영어판, { 파일 }), 글);
  }
  for (const 글 of ['https://else.invalid/synk.im/korean/idioms/', 'https://else.invalid/?next=' + 한국어쪽,
    'HTTPS://SYNK.IM/KOREAN/idioms/', 한국어쪽 + 'archive/#intro', 한국어쪽 + '자료/',
    '[연습](' + 한국어쪽 + '에서)', '[연습]( <' + 한국어쪽 + '도>)']) {
    assert.equal(주소붙이기(글, 영어판, { 파일 }), 글 + '\n\nTry it here ' + 한국어쪽);
  }
  쓰기({ ...기본행, url: 업무쪽 });
  assert.equal(주소붙이기(끝낸글, 영어판, { 파일 }), 끝낸글 + '\n\nTry it here ' + 업무쪽);
  const 한줄원고 = 'Try it here ' + 한국어쪽;
  assert.equal(주소붙이기(한줄원고, 영어판, { 파일 }), 한줄원고 + '\n\nTry it here ' + 업무쪽);
  const 다른본문 = '관련 자료 ' + 한국어쪽;
  assert.equal(주소붙이기(다른본문, 영어판, { 파일 }), 다른본문 + '\n\nTry it here ' + 업무쪽);
  쓰기({ ...기본행, active: false });
  assert.equal(주소붙이기(한줄원고, 영어판, { 파일 }), 한줄원고);
  assert.equal(주소붙이기('직접 적은 글\n' + 한줄원고, 영어판, { 파일 }), '직접 적은 글\n' + 한줄원고);
});

test('복제한 초안의 자동 끝줄만 새 채널에 맞게 교체하고 같은 모양의 수동 문단은 보존한다', t => {
  const { 쓰기, 파일, 폴더 } = 시험파일(t);
  const 인스타 = { 브랜드: 'lab', 언어: 'mn', 채널: 'instagram' };
  const 인스타행 = { ...기본행, channels: ['instagram'], url: 업무쪽 };
  쓰기(기본행, 인스타행);
  const 본문 = '다른 자료 https://example.org/resource  ';
  const 영어끝 = 'Try it here ' + 한국어쪽;
  const 몽골끝 = 'Энд туршаарай ' + 업무쪽;
  const 사람원고 = 본문 + '\n\n' + 영어끝;
  const 첫편 = path.join(폴더, '유튜브.json');
  const 자동원고 = 원고주소적용(본문, 영어판, { 파일 });
  assert.equal(자동원고.본문, 사람원고);
  assert.equal(자동원고.자동끝줄.문단, 영어끝);
  assert.match(자동원고.자동끝줄.원고해시, /^[a-f0-9]{64}$/);
  fs.writeFileSync(첫편, JSON.stringify(자동원고));
  const 저장 = JSON.parse(fs.readFileSync(첫편, 'utf8'));
  const 복제옵션 = { 파일, 이전끝줄: 저장.자동끝줄 };
  const 인스타복제 = 원고주소적용(저장.본문, 인스타, 복제옵션);
  assert.equal(인스타복제.본문, 본문 + '\n\n' + 몽골끝);
  assert.equal(인스타복제.자동끝줄.문단, 몽골끝);
  assert.notEqual(인스타복제.자동끝줄.원고해시, 저장.자동끝줄.원고해시);
  const 마크다운 = 저장.본문.replace(/\n/g, '\r\n') + '\r\n';
  assert.deepEqual(원고주소적용(마크다운, 인스타, 복제옵션), 인스타복제);
  assert.deepEqual(원고주소적용(사람원고, 영어판, { 파일 }), { 본문: 사람원고, 자동끝줄: null });
  const 수동복제 = 원고주소적용(사람원고, 인스타, { 파일 });
  assert.equal(수동복제.본문, 사람원고 + '\n\n' + 몽골끝);
  assert.equal(수동복제.자동끝줄.문단, 몽골끝);
  쓰기(기본행, { ...인스타행, active: false });
  assert.deepEqual(원고주소적용(저장.본문, 인스타, 복제옵션), { 본문, 자동끝줄: null });
  assert.equal(주소붙이기(사람원고, 인스타, { 파일 }), 사람원고);
  for (const 수정글 of ['수정한 본문\n\n' + 영어끝, 저장.본문 + '!', 저장.본문 + '  ', 저장.본문 + '\n작성자의 새 문단']) {
    assert.equal(주소붙이기(수정글, 인스타, 복제옵션), 수정글);
  }
  assert.equal(주소붙이기(사람원고, 인스타, { 파일, 이전끝줄: { ...저장.자동끝줄, 문단: 몽골끝 } }), 사람원고);
  fs.writeFileSync(파일, '{');
  assert.equal(주소붙이기(저장.본문, 인스타, 복제옵션), 본문);
  assert.equal(주소붙이기(사람원고, 인스타, { 파일 }), 사람원고);
  assert.deepEqual(JSON.parse(fs.readFileSync(첫편, 'utf8')), 자동원고);
});

// 제작 때 주소를 확정해 실제 소비자가 읽는 원고에 저장한다. 게시 때는 저장한 원고만 읽는다.
function 숏폼원고(폴더, 브랜드, 계정, 옵션) {
  const 편 = path.join(폴더, 브랜드);
  const 판폴더 = path.join(편, '게시', '01');
  fs.mkdirSync(판폴더, { recursive: true });
  const 원고 = path.join(판폴더, 브랜드 === 'LAB' ? '캡션_mn.txt' : '원고.json');
  const 기록 = 글 => fs.writeFileSync(원고, 브랜드 === 'LAB' ? 글 : JSON.stringify({ caption: 글 }));
  const 원고칸 = 브랜드 === 'LAB' ? { 게시글: 원고 } : { 원고 };
  fs.writeFileSync(path.join(편, '게시/준비.json'), JSON.stringify({ 브랜드, 판: [{ 계정, ...원고칸 }] }));
  기록('오늘의 캡션');
  const 묶음 = load(편);
  const [판] = plates(묶음);
  const 언어 = 판.language || 묶음.accounts[판.account]?.language;
  기록(주소붙이기(판.texts.caption, { 브랜드, 언어, 채널: 판.platform }, 옵션));
  return () => plates(load(편))[0].texts.caption;
}

function 블로그원고(폴더, 옵션) {
  const 원고 = path.join(폴더, '원고.md');
  const 본문 = 주소붙이기('오늘 해 본 일', { 브랜드: 'shift_blog', 언어: 'ko', 채널: 'naver-blog' }, 옵션);
  fs.writeFileSync(원고, '**제목**\n오늘의 일\n\n**본문**\n' + 본문 + '\n\n**태그**\n업무\n');
  const html = path.join(폴더, '붙여넣기.html');
  return () => {
    execFileSync(process.execPath, [require.resolve('../tools/블로그붙여넣기.js'), 원고, '--출력', html]);
    return fs.readFileSync(html, 'utf8').match(/id="body">([\s\S]*?)<\/div>/)[1];
  };
}

test('설정 한 파일을 바꾸면 다음 세 브랜드 캡션과 SHIFT 네이버 글 끝에 새 주소가 실린다', t => {
  const { 쓰기, 파일, 폴더 } = 시험파일(t);
  const 브랜드별 = [
    { brand: 'lab', channels: ['instagram'], languages: ['mn'], url: 한국어쪽 },
    { brand: 'synkbrief', channels: ['youtube'], languages: ['ko'], url: 업무쪽 },
    { brand: 'yuhobuilds', channels: ['instagram'], languages: ['ko'], url: 업무쪽 },
    { brand: 'shift_blog', channels: ['naver-blog'], languages: ['ko'], url: 업무쪽 }
  ];
  const 회차 = (이름, 주소들) => {
    쓰기(...브랜드별.map((행, i) => ({ ...기본행, ...행, url: 주소들[i] })));
    const 편 = path.join(폴더, 이름);
    return [숏폼원고(편, 'LAB', 'lab-instagram', { 파일 }), 숏폼원고(편, 'synkbrief', 'synkbrief-youtube', { 파일 }),
      숏폼원고(편, 'yuhobuilds', 'yuhobuilds-instagram', { 파일 }), 블로그원고(편, { 파일 })];
  };
  const 기존주소 = 브랜드별.map(행 => 행.url);
  const 다음주소 = 기존주소.map(주소 => 주소 === 한국어쪽 ? 업무쪽 : 한국어쪽);
  const 앞 = 회차('첫 편', 기존주소), 뒤 = 회차('다음 편', 다음주소);
  for (const [원고, 주소] of [[앞, 기존주소], [뒤, 다음주소]]) {
    assert.equal(원고[0](), '오늘의 캡션\n\nЭнд туршаарай ' + 주소[0]);
    for (const i of [1, 2]) assert.equal(원고[i](), '오늘의 캡션\n\n직접 해보기 ' + 주소[i]);
    assert.ok(원고[3]().trimEnd().endsWith('<p>직접 해보기 <a href="' + 주소[3] + '">' + 주소[3] + '</a></p>'));
  }
});
