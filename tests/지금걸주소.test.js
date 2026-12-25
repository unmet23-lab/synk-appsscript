'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { 지금걸주소, 원고주소적용, 주소붙이기, 남은낱말줄, 끝줄기록없음 } = require('../tools/lib/지금걸주소.js');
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
  // 낱말 줄(comment_word)은 계정 낱말 파일의 상태를 따른다. 이 시험은 파일이 없을 때의 주소 줄만 본다.
  const 낱말파일 = path.join(path.dirname(파일), '없는-낱말.json');
  for (const 행 of 설정.links) {
    assert.ok(행.channels.length && 행.languages.length);
    for (const 채널 of 행.channels) {
      for (const 언어 of 행.languages) {
        const { 주소, 끝줄 } = 지금걸주소({ 브랜드: 행.brand, 언어, 채널 }, { 파일, 낱말파일 });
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

test('체험 주소의 수집 끄기 매개변수(nocount)는 지워 집계되는 정식 주소로 되돌리고 알린다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  쓰기({ ...기본행, url: 업무쪽 });
  const 바꾸기 = 글 => {
    const 알림 = [];
    const 결과 = 원고주소적용(글, 영어판, { 파일, 알림: 말 => 알림.push(말) });
    return { ...결과, 알림 };
  };
  for (const [링크, 정리] of [
    [업무쪽 + '?nocount=1', 업무쪽],
    [업무쪽 + '?a=1&nocount=true', 업무쪽 + '?a=1'],
    [업무쪽 + '?NoCount=0#go', 업무쪽 + '#go'],
    [업무쪽 + '?from=post&nocount=1#top', 업무쪽 + '?from=post#top'],
    [업무쪽 + '?nocount=1&from=post', 업무쪽 + '?from=post'],
    ['synk.im/shift/ai-one-task?nocount', 'synk.im/shift/ai-one-task'],
    ['[해 보기](' + 업무쪽 + '?nocount=1)', '[해 보기](' + 업무쪽 + ')'],
    [업무쪽 + '?a=1&amp;nocount=1', 업무쪽 + '?a=1'],
    [업무쪽 + '?no%63ount=1', 업무쪽],
    [업무쪽 + '?nocount=1에서', 업무쪽 + '에서'],
    [업무쪽 + '?nocount=1.', 업무쪽 + '.'],
  ]) {
    const 결과 = 바꾸기('오늘의 일 ' + 링크);
    assert.equal(결과.본문, '오늘의 일 ' + 정리, 링크);
    assert.doesNotMatch(결과.본문, /nocount|no%63ount/i, 링크);
    // 정식 주소가 본문에 살아 있으니 끝줄을 또 붙이지 않는다.
    assert.equal(결과.자동끝줄, null, 링크);
    assert.deepEqual(결과.알림, ['체험 주소에서 수집 끄기 매개변수(nocount)를 제거했습니다.'], 링크);
  }
  // 수집 끄기와 정식 주소가 함께 있어도 끄기 링크만 정리한다.
  const 둘다 = 바꾸기('끄기 ' + 업무쪽 + '?nocount=1 정식 ' + 업무쪽);
  assert.equal(둘다.본문, '끄기 ' + 업무쪽 + ' 정식 ' + 업무쪽);
  assert.equal(둘다.알림.length, 1);
  // 남의 사이트와 다른 매개변수는 건드리지 않는다.
  const 남의사이트 = 바꾸기('참고 https://example.com/?nocount=1');
  assert.equal(남의사이트.본문, '참고 https://example.com/?nocount=1\n\nTry it here ' + 업무쪽);
  assert.deepEqual(남의사이트.알림, []);
  for (const 링크 of [업무쪽 + '?from=post', 업무쪽 + '?nocounter=1', 업무쪽 + '#nocount=1']) {
    const 결과 = 바꾸기('오늘 ' + 링크);
    assert.equal(결과.본문, '오늘 ' + 링크, 링크);
    assert.deepEqual(결과.알림, [], 링크);
  }
});

test('표 칸, 굵게, 따옴표로 감싼 체험 주소와 쿼리 안의 한글·작은따옴표를 주소 경계에 맞게 정리한다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  쓰기({ ...기본행, url: 업무쪽 });
  const 바꾸기 = 글 => {
    const 알림 = [];
    return { ...원고주소적용(글, 영어판, { 파일, 알림: 말 => 알림.push(말) }), 알림 };
  };
  for (const [글, 정리] of [
    // 표 구분자 | 뒤의 칸은 주소가 아니다.
    ['|체험|' + 업무쪽 + '?nocount=1|안내|', '|체험|' + 업무쪽 + '|안내|'],
    // 닫는 강조 기호는 같은 줄 앞에 여는 짝이 있을 때만 주소 밖으로 뗀다.
    ['**' + 업무쪽 + '?nocount=1**', '**' + 업무쪽 + '**'],
    ['**체험: ' + 업무쪽 + '?nocount=1**', '**체험: ' + 업무쪽 + '**'],
    ['~~' + 업무쪽 + '?nocount=1~~', '~~' + 업무쪽 + '~~'],
    ['__' + 업무쪽 + '?nocount=1__', '__' + 업무쪽 + '__'],
    // 쿼리의 한글 키와 값은 주소의 일부라 경로로 옮기지 않는다.
    [업무쪽 + '?nocount=1&미리보기', 업무쪽 + '?미리보기'],
    [업무쪽 + '?nocount=1&도', 업무쪽 + '?도'],
    [업무쪽 + '?q=미리보기&nocount=1', 업무쪽 + '?q=미리보기'],
    // 작은따옴표는 주소 안의 글자이고, 바깥을 감싼 따옴표만 주소 밖이다.
    [업무쪽 + "?utm_content=team's-pick&nocount=1", 업무쪽 + "?utm_content=team's-pick"],
    ["'" + 업무쪽 + "?utm_content=team's-pick&nocount=1'", "'" + 업무쪽 + "?utm_content=team's-pick'"],
    // 끝 매개변수 nocount의 값 바로 뒤에 붙은 조사는 문장의 일부다.
    [업무쪽 + '?nocount=1에서', 업무쪽 + '에서'],
    ['**' + 업무쪽 + '?nocount=1**에서', '**' + 업무쪽 + '**에서'],
    ["'" + 업무쪽 + "?nocount=1'에서", "'" + 업무쪽 + "'에서"],
  ]) {
    const 결과 = 바꾸기('오늘의 일 ' + 글);
    assert.equal(결과.본문, '오늘의 일 ' + 정리, 글);
    assert.equal(결과.자동끝줄, null, 글);
    assert.deepEqual(결과.알림, ['체험 주소에서 수집 끄기 매개변수(nocount)를 제거했습니다.'], 글);
  }
  // 이미 굵게, 따옴표, 표 칸으로 감싼 정식 주소는 기존 주소로 보고 끝줄을 더하지 않는다.
  for (const 글 of ['**' + 업무쪽 + '**', '**' + 업무쪽 + '**에서', "'" + 업무쪽 + "'", '|체험|' + 업무쪽 + '|안내|', 업무쪽 + '에서는']) {
    const 결과 = 바꾸기('오늘 ' + 글);
    assert.equal(결과.본문, '오늘 ' + 글, 글);
    assert.equal(결과.자동끝줄, null, 글);
    assert.deepEqual(결과.알림, [], 글);
  }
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

test('nocount 값 뒤에 꼬리로 못 뗀 글자는 지우지 않고, 끝 칸이 아니면 링크를 그대로 두고 끝줄을 붙인다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  const 바꾸기 = (주소, 글) => {
    쓰기({ ...기본행, url: 주소 });
    const 알림 = [];
    return { ...원고주소적용(글, 영어판, { 파일, 알림: 말 => 알림.push(말) }), 알림 };
  };
  for (const [주소, 글, 정리] of [
    [업무쪽, 업무쪽 + '?nocount=1입니다.', 업무쪽 + '입니다.'],
    [업무쪽, 업무쪽 + '?nocount=1이라는 주소', 업무쪽 + '이라는 주소'],
    [업무쪽, 업무쪽 + '?nocount=1로부터 시작', 업무쪽 + '로부터 시작'],
    [업무쪽, '「' + 업무쪽 + '?nocount=1」에서 해 보세요', '「' + 업무쪽 + '」에서 해 보세요'],
    [업무쪽, '여기 ' + 업무쪽 + '?nocount=1👈', '여기 ' + 업무쪽 + '👈'],
    [업무쪽, 업무쪽 + '?a=1&nocount=1、다음', 업무쪽 + '?a=1、다음'],
    [한국어쪽, "Don't miss it: '" + 한국어쪽 + "?nocount=1'", "Don't miss it: '" + 한국어쪽 + "'"],
    [업무쪽, 업무쪽 + '?nocount=1**', 업무쪽 + '**'],
    [업무쪽, 업무쪽 + '?nocount입니다.', 업무쪽 + '입니다.'],
    [업무쪽, '_' + 업무쪽 + '?nocount=1_', '_' + 업무쪽 + '_'],
    [업무쪽, 업무쪽 + '?utm_source=blog&nocount=qa_preview', 업무쪽 + '?utm_source=blog'],
    [업무쪽, 업무쪽 + '?utm_source=blog&nocount=qa_preview_', 업무쪽 + '?utm_source=blog'],
    [업무쪽, 업무쪽 + '?utm_content=team(kr)&nocount=1', 업무쪽 + '?utm_content=team(kr)'],
    [업무쪽, '(' + 업무쪽 + '?utm_content=team(kr)&nocount=1)', '(' + 업무쪽 + '?utm_content=team(kr))'],
    [업무쪽, '[체험](' + 업무쪽 + '?utm_content=team(kr)&nocount=1)', '[체험](' + 업무쪽 + '?utm_content=team(kr))'],
    [업무쪽, '<' + 업무쪽 + '?utm_content=team(a(b(c)))&nocount=1>', '<' + 업무쪽 + '?utm_content=team(a(b(c)))>'],
    [업무쪽, 업무쪽 + '?utm_content=team(a(b(c)))&nocount=1', 업무쪽 + '?utm_content=team(a(b(c)))'],
    [업무쪽, '<' + 업무쪽 + '?nocount=1>', '<' + 업무쪽 + '>'],
  ]) {
    const 결과 = 바꾸기(주소, 글);
    assert.equal(결과.본문, 정리, 글);
    assert.equal(결과.자동끝줄, null, 글);
    assert.deepEqual(결과.알림, ['체험 주소에서 수집 끄기 매개변수(nocount)를 제거했습니다.'], 글);
  }
  // 중간 칸, 해시, 마크다운 대상 안에서 남은 글자가 생기거나 비표준 ASCII 값이 남으면 원문을 보존하고 누를 수 있는 끝줄만 더한다.
  for (const 글 of [업무쪽 + '?nocount=1입니다&b=2', 업무쪽 + '?nocount=1입니다#top', '[해 보기](' + 업무쪽 + '?nocount=1입니다)', 업무쪽 + '?utm_source=blog&nocount=1=2']) {
    const 결과 = 바꾸기(업무쪽, 글);
    assert.equal(결과.본문, 글 + '\n\nTry it here ' + 업무쪽, 글);
    assert.deepEqual(결과.알림, [], 글);
  }
  // nocounter, nocount_x, nocount메모, nocount이벤트는 다른 매개변수다.
  for (const 글 of [업무쪽 + '?nocounter=1', 업무쪽 + '?nocount_x=1', 업무쪽 + '?nocount메모=1', 업무쪽 + '?nocount메모', 업무쪽 + '?nocount이벤트']) {
    const 결과 = 바꾸기(업무쪽, 글);
    assert.equal(결과.본문, 글, 글);
    assert.deepEqual(결과.알림, [], 글);
  }
  // 닫히지 않은 '('가 긴 UTM 값에 있어도 역추적 없이 선형 시간에 끝난다(GA1).
  const 긴열림 = '<' + 업무쪽 + '?utm_content=team(community-newsletter-december-' + 'a'.repeat(200) + '>';
  const 시작ms = Date.now();
  assert.equal(바꾸기(업무쪽, 긴열림).본문, 긴열림);
  assert.ok(Date.now() - 시작ms < 200, '긴 미닫힘 괄호도 선형 시간 안에 끝나야 한다');
});

test('닫는 기호, 이모지, 한글이 붙은 정식 경로와 기울임·아포스트로피 문장 속 주소는 기존 주소로 보고, 스킴필수면 https만 인정한다', t => {
  const { 쓰기, 파일 } = 시험파일(t);
  const 확인 = (주소, 글, 옵션) => {
    쓰기({ ...기본행, url: 주소 });
    return 원고주소적용(글, 영어판, { 파일, ...옵션 });
  };
  for (const [주소, 글] of [
    [업무쪽, '「' + 업무쪽 + '」에서'],
    [업무쪽, '여기 ' + 업무쪽 + '👈'],
    [업무쪽, 업무쪽 + '입니다'],
    [한국어쪽, "Don't miss it: '" + 한국어쪽 + "'"],
    [업무쪽, '_' + 업무쪽 + '_'],
  ]) {
    assert.deepEqual(확인(주소, 글), { 본문: 글, 자동끝줄: null }, 글);
  }
  // 명시된 <…> 주소(따옴표 포함)나 다른 한글 하위 경로(/후기)는 정식 체험 주소와 다른 경로로 본다.
  for (const 다른경로 of ['<' + 업무쪽 + '후기>', '<' + 업무쪽 + '도‘후기’>', 업무쪽 + '후기']) {
    assert.equal(확인(업무쪽, 다른경로).본문, 다른경로 + '\n\nTry it here ' + 업무쪽, 다른경로);
  }
  // 앞 글자에 붙은 밑줄은 기울임이 아니다.
  const 붙음 = 'a_' + 업무쪽;
  assert.equal(확인(업무쪽, 붙음).본문, 붙음 + '\n\nTry it here ' + 업무쪽);
  const 스킴없음 = '오늘 synk.im/shift/ai-one-task/ 에서';
  assert.deepEqual(확인(업무쪽, 스킴없음), { 본문: 스킴없음, 자동끝줄: null });
  assert.equal(확인(업무쪽, 스킴없음, { 스킴필수: true }).본문, 스킴없음 + '\n\nTry it here ' + 업무쪽);
  assert.equal(확인(업무쪽, '오늘 ' + 업무쪽, { 스킴필수: true }).자동끝줄, null);
});

// ───────── 계정 낱말 줄(comment_word, 12-18 장 261214-MARKETING-mn-comment-dm-doors) ─────────

const 모의쪽 = 'https://synk.im/korean/topik-mock/';
const 몽골주소줄 = 'Энд туршаарай ' + 모의쪽;
const 인스타몽골 = { 브랜드: 'lab', 언어: 'mn', 채널: 'instagram' };
const 낱말끝 = 'Сэтгэгдлээр ТЕСТ гэж бичээрэй.';
const 켜진낱말 = { id: 'L0001', accountKeys: ['lab-instagram', 'lab-facebook'], captionFor: [{ brand: 'lab', channel: 'instagram', lang: 'mn' }],
  word: 'ТЕСТ', lang: 'mn', link: 모의쪽 + '#mn', dmText: 'Туршаарай.\n' + 모의쪽 + '#mn', publicReply: 'Чатаа шалгаарай.', captionLine: 낱말끝,
  approvedOn: '2026-12-18', automationOn: '2026-12-18', automationOff: null, liveWord: 'ТЕСТ', captionOn: true, captionUntil: '2027-01-17', liveCaptionLine: 낱말끝,
  liveHash: require('../tools/lib/댓글DM계정낱말.js').등록지문({ word: 'ТЕСТ', dmText: 'Туршаарай.\n' + 모의쪽 + '#mn', publicReply: 'Чатаа шалгаарай.' }) };
const 기한안 = new Date('2026-12-20T01:00:00Z');
// 고치기 전(12-18 아침) 동봉 설정. LAB 몽골어 네 채널이 한 줄이었다.
const 고치기전설정 = { version: 1, links: [
  { brand: 'lab', channels: ['youtube', 'instagram', 'facebook', 'tiktok'], languages: ['en'], url: 한국어쪽, active: true, expiresOn: null, messageKey: 'try_here' },
  { brand: 'lab', channels: ['youtube', 'instagram', 'facebook', 'tiktok'], languages: ['mn'], url: 모의쪽, active: true, expiresOn: null, messageKey: 'try_here' },
  { brand: 'lab', channels: ['telegram'], languages: ['en'], url: 한국어쪽, active: true, expiresOn: null, messageKey: 'try_here' },
  { brand: 'lab', channels: ['telegram'], languages: ['mn'], url: 'https://synk.im/study-abroad/check/', active: true, expiresOn: null, messageKey: 'try_here' },
  { brand: 'synkbrief', channels: ['youtube', 'instagram', 'tiktok'], languages: ['ko'], url: 업무쪽, active: true, expiresOn: null, messageKey: 'try_here' },
  { brand: 'yuhobuilds', channels: ['youtube', 'instagram'], languages: ['ko'], url: 업무쪽, active: true, expiresOn: null, messageKey: 'try_here' },
  { brand: 'shift_blog', channels: ['naver-blog'], languages: ['ko'], url: 업무쪽, active: true, expiresOn: null, messageKey: 'try_here' },
] };

function 낱말마당(t, 줄 = 켜진낱말) {
  const 마당 = 시험파일(t);
  const 낱말파일 = path.join(마당.폴더, '계정낱말.json');
  const 낱말쓰기 = (...rows) => fs.writeFileSync(낱말파일, JSON.stringify({ version: 1, rows }));
  마당.쓰기(
    { brand: 'lab', channels: ['instagram'], languages: ['mn'], url: 모의쪽, active: true, expiresOn: null, messageKey: 'comment_word' },
    { brand: 'lab', channels: ['youtube', 'facebook', 'tiktok'], languages: ['mn'], url: 모의쪽, active: true, expiresOn: null, messageKey: 'try_here' });
  낱말쓰기(줄);
  const 알림 = [];
  const 옵션 = (더 = {}) => ({ 파일: 마당.파일, 낱말파일, 지금: 기한안, 알림: 말 => 알림.push(말), ...더 });
  return { ...마당, 낱말파일, 낱말쓰기, 알림, 옵션 };
}

test('끝줄 켜짐이고 게시 예정 시각이 기한 안이면 LAB 몽골어 인스타그램 끝줄만 주소 없는 낱말 줄로 나온다', t => {
  const { 옵션, 알림 } = 낱말마당(t);
  assert.deepEqual(지금걸주소(인스타몽골, 옵션()), { 주소: 모의쪽, 끝줄: 낱말끝, 낱말: true });
  for (const 채널 of ['youtube', 'facebook', 'tiktok']) {
    assert.deepEqual(지금걸주소({ ...인스타몽골, 채널 }, 옵션()), { 주소: 모의쪽, 끝줄: 몽골주소줄 }, 채널);
  }
  // 끝줄 끝나는 날(한국 날짜)이 끝나기 직전까지 낱말 줄이다.
  assert.equal(지금걸주소(인스타몽골, 옵션({ 지금: new Date('2027-01-17T14:59:59.999Z') })).끝줄, 낱말끝);
  assert.deepEqual(알림, []);
});

test('꺼졌거나 기한이 지났거나 게시 시각이 없으면 주소 줄, 파일이 없거나 깨졌으면 주소 줄과 경고다', t => {
  const { 옵션, 알림, 낱말쓰기, 낱말파일 } = 낱말마당(t);
  const 주소줄 = { 주소: 모의쪽, 끝줄: 몽골주소줄 };
  const 확인 = (더, 경고) => {
    알림.length = 0;
    assert.deepEqual(지금걸주소(인스타몽골, 옵션(더)), 주소줄, JSON.stringify(더));
    if (경고) assert.match(알림.join('\n'), 경고, JSON.stringify(더));
    else assert.deepEqual(알림, [], JSON.stringify(더));
  };
  확인({ 지금: new Date('2027-01-17T15:00:00Z') }, /끝줄 끝나는 날이 지나/);
  확인({ 게시시각미정: true }, /게시 시각이 정해지지 않아/);
  낱말쓰기({ ...켜진낱말, captionOn: false });
  확인({});
  낱말쓰기({ ...켜진낱말, automationOff: '2026-12-19' });
  확인({}, /자동화가 꺼졌거나/);
  낱말쓰기({ ...켜진낱말, captionFor: [{ brand: 'lab', channel: 'youtube', lang: 'mn' }] });
  확인({}, /맞는 계정 낱말 줄이 하나가 아니어서/);
  낱말쓰기({ ...켜진낱말, link: 한국어쪽 + '#mn', dmText: 'Туршаарай.\n' + 한국어쪽 + '#mn' });
  확인({}, /언어나 링크가 주소 설정과 달라/);
  낱말쓰기({ ...켜진낱말, dmText: 'Т'.repeat(130) + '\n' + 모의쪽 + '#mn' });
  확인({}, /계정 낱말 파일을 읽지 못해 주소 줄로 냅니다/);
  fs.writeFileSync(낱말파일, '{');
  확인({}, /계정 낱말 파일을 읽지 못해 주소 줄로 냅니다\(JSON이 깨졌다\)/);
  fs.rmSync(낱말파일);
  확인({}, /계정 낱말 파일을 읽지 못해 주소 줄로 냅니다\(파일 없음\)/);
});

test('12-18 아스트라 GA7 · GA2: 게시 시각을 넘기지 않으면 낱말 줄을 내지 않고, 낼 수 없는 옛 낱말 줄이 원고에 남았는지 알려 준다', t => {
  const { 옵션, 낱말쓰기 } = 낱말마당(t);
  const { 지금: _, ...시각없는 } = 옵션();
  assert.deepEqual(지금걸주소(인스타몽골, 시각없는), { 주소: 모의쪽, 끝줄: 몽골주소줄 });
  const 남은 = 'Өнөөдрийн үг\n\n' + 낱말끝;
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션()), null, '지금 낼 수 있는 줄은 남은 줄이 아니다');
  assert.equal(남은낱말줄('Өнөөдрийн үг', 인스타몽골, 옵션({ 게시시각미정: true })), null, '줄이 없으면 null');
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션({ 게시시각미정: true })), 낱말끝);
  낱말쓰기({ ...켜진낱말, automationOff: '2026-12-19' });
  assert.equal(남은낱말줄(남은.replace(/\n/g, '\r\n'), 인스타몽골, 옵션()), 낱말끝);
  assert.equal(남은낱말줄(남은, { ...인스타몽골, 채널: 'youtube' }, 옵션()), null, '낱말 줄이 없는 판');
  // 12-18 아스트라 재검수 GA3: 끝줄 문구를 고친 뒤에도 옛 낱말 줄을 알아본다.
  낱말쓰기({ ...켜진낱말, automationOff: '2026-12-19', captionLine: 낱말끝.replace(/\.$/, '!') });
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션()), 낱말끝, '문장부호만 다르다');
  // 문구를 바꿨으면 옛 문구를 retiredCaptionLines에 옮겨 두고, 그 줄도 알아본다.
  낱말쓰기({ ...켜진낱말, automationOff: '2026-12-19', captionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.', retiredCaptionLines: [낱말끝] });
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션()), 낱말끝, '물린 끝줄');
  // 12-18 아스트라 넷째 판 GA1: 낸 끝줄을 물린 목록에 옮기지 않고 문구만 바꾸면 파일이 틀린 것이고, 그래도 옛 줄은 알아본다.
  낱말쓰기({ ...켜진낱말, automationOff: '2026-12-19', captionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.' });
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션()), 낱말끝);
  assert.equal(남은낱말줄('Өнөөдөр тест бэлдье.', 인스타몽골, 옵션()), null);
  // 12-18 아스트라 다섯째 판 GA1 · GA2: 두 기록(liveCaptionLine · retiredCaptionLines)이 모두 지워진 채 문구를 바꾼 파일이면 옛 끝줄을 알아볼 수 없으니
  // 낱말이 든 줄이 있든 없든 멈춘다. 한 번도 걸지 않은 줄은 낸 끝줄이 없으니 그대로다.
  const { liveCaptionLine: _l, ...기록없는 } = 켜진낱말;
  낱말쓰기({ ...기록없는, automationOff: '2026-12-19', captionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.' });
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션()), 끝줄기록없음);
  assert.equal(남은낱말줄('Өнөөдрийн үг', 인스타몽골, 옵션()), 끝줄기록없음);
  assert.deepEqual(지금걸주소(인스타몽골, 옵션()), { 주소: 모의쪽, 끝줄: 몽골주소줄 }, '주소 줄 판정은 그대로(파일이 틀리면 주소 줄과 경고)');
  낱말쓰기({ ...기록없는, automationOn: null, liveWord: null, liveHash: null, captionOn: false, captionUntil: null, captionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.' });
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션()), null, '한 번도 걸지 않은 줄');
  // 12-18 Fable 설계 검토: 낱말 줄을 낼 수 있을 때도 물린 끝줄이 남은 원고는 멈춘다(옛 줄과 새 줄이 함께 나가지 않게).
  낱말쓰기({ ...켜진낱말, captionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.', liveCaptionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.', retiredCaptionLines: [낱말끝] });
  assert.equal(지금걸주소(인스타몽골, 옵션()).낱말, true);
  assert.equal(남은낱말줄(남은, 인스타몽골, 옵션()), 낱말끝);
  assert.equal(남은낱말줄('Өнөөдрийн үг\n\nТЕСТ гэж бичвэл холбоос ирнэ.', 인스타몽골, 옵션()), null, '지금 끝줄은 낼 수 있으면 남은 줄이 아니다');
  // 12-18 아스트라 셋째 판 GA1: 낱말이 들어 있기만 한 본문 줄은 막지 않는다.
  for (const 본문 of ['Өнөөдөр тест бэлдье.', 'Өнөөдөр ТЕСТ бэлдье.\n\nДараа нь.', 'ТЕСТ']) {
    assert.equal(남은낱말줄(본문, 인스타몽골, 옵션()), null, 본문);
  }
});

test('낱말 줄과 주소 줄 사이를 오가며 다시 만든 원고에는 끝줄이 하나뿐이다', t => {
  const { 옵션, 낱말쓰기 } = 낱말마당(t);
  const 본문 = 'Өнөөдрийн үг\nhttps://example.org/a';
  const 끝줄수 = 글 => 글.split('\n').filter(줄 => 줄 === 낱말끝 || 줄 === 몽골주소줄).length;
  const 첫판 = 원고주소적용(본문, 인스타몽골, 옵션());
  assert.equal(첫판.본문, 본문 + '\n\n' + 낱말끝);
  assert.equal(첫판.자동끝줄.열쇠, 'comment_word');
  const 저장 = JSON.parse(JSON.stringify(첫판));
  낱말쓰기({ ...켜진낱말, captionOn: false });
  const 둘째 = 원고주소적용(저장.본문, 인스타몽골, 옵션({ 이전끝줄: 저장.자동끝줄 }));
  assert.equal(둘째.본문, 본문 + '\n\n' + 몽골주소줄);
  assert.equal(둘째.자동끝줄.열쇠, undefined);
  낱말쓰기(켜진낱말);
  const 셋째 = 원고주소적용(둘째.본문, 인스타몽골, 옵션({ 이전끝줄: 둘째.자동끝줄 }));
  assert.deepEqual(셋째, 첫판);
  for (const 판 of [첫판, 둘째, 셋째]) assert.equal(끝줄수(판.본문), 1);
  // 같은 낱말 줄을 다시 켜도 한 번만 붙는다. 사람이 고친 원고(해시 다름)의 낱말 줄은 지우지 않는다.
  assert.deepEqual(원고주소적용(첫판.본문, 인스타몽골, 옵션({ 이전끝줄: 첫판.자동끝줄 })), 첫판);
  const 사람이고침 = 첫판.본문.replace('Өнөөдрийн', 'Маргаашийн');
  assert.equal(주소붙이기(사람이고침, 인스타몽골, 옵션({ 이전끝줄: 첫판.자동끝줄 })), 사람이고침);
  // 주소가 든 줄이나 여러 줄은 낱말 줄 기록이라 해도 지우지 않는다.
  const 가짜 = 본문 + '\n\nhttps://synk.im/x';
  assert.equal(원고주소적용(가짜, 인스타몽골, 옵션({ 이전끝줄: { 문단: 'https://synk.im/x', 원고해시: 첫판.자동끝줄.원고해시, 열쇠: 'comment_word' } })).본문,
    가짜 + '\n\n' + 낱말끝);
});

test('12-18 카본 핵심 A4 — 기록 없는 옛 주소 끝줄이나 본문의 체험 주소가 있으면 낱말 줄을 덧붙이지 않는다', t => {
  const { 옵션 } = 낱말마당(t);
  for (const 본문 of ['Өнөөдрийн үг\n\n' + 몽골주소줄, 'Туршаарай: ' + 모의쪽 + ' энд', 'Үзээрэй ' + 모의쪽 + '#mn']) {
    assert.deepEqual(원고주소적용(본문, 인스타몽골, 옵션()), { 본문, 자동끝줄: null }, 본문);
  }
  // 수집 끄기 주소는 기존 주소로 보지 않고 정식 주소로 고친 뒤 판단한다(주소 모드와 같다).
  assert.equal(원고주소적용('Өнөөдрийн үг', 인스타몽골, 옵션()).본문, 'Өнөөдрийн үг\n\n' + 낱말끝);
});

test('LAB의 다른 채널과 다른 언어, 다른 브랜드의 끝줄은 고치기 전과 글자가 같다', t => {
  const { 폴더, 낱말파일 } = 낱말마당(t);
  const 전파일 = path.join(폴더, '고치기전.json');
  fs.writeFileSync(전파일, JSON.stringify(고치기전설정));
  const 지금파일 = require.resolve('../docs/오리진/지금걸주소.json');
  let 본수 = 0;
  for (const 행 of 고치기전설정.links) {
    for (const 채널 of 행.channels) {
      for (const 언어 of 행.languages) {
        const 선택 = { 브랜드: 행.brand, 언어, 채널 };
        const 전 = 지금걸주소(선택, { 파일: 전파일, 낱말파일, 지금: 기한안 });
        const 뒤 = 지금걸주소(선택, { 파일: 지금파일, 낱말파일, 지금: 기한안 });
        if (행.brand === 'lab' && 채널 === 'instagram' && 언어 === 'mn') {
          assert.deepEqual(뒤, { 주소: 모의쪽, 끝줄: 낱말끝, 낱말: true });
          assert.deepEqual(전, { 주소: 모의쪽, 끝줄: 몽골주소줄 });
        } else assert.deepEqual(뒤, 전, JSON.stringify(선택));
        본수++;
      }
    }
  }
  assert.equal(본수, 16);
});

test('설정고정한 편은 굳힌 때의 끝줄 꼴을 따르고, 낱말 글과 켜짐은 다시 만들 때의 낱말 파일에서 읽는다', t => {
  const { 폴더, 낱말파일, 낱말쓰기 } = 낱말마당(t);
  const CLI = require.resolve('../tools/원고주소.js');
  const 돌리기 = (...인자) => execFileSync(process.execPath, [CLI, ...인자],
    { encoding: 'utf8', env: { ...process.env, SYNK_ACCOUNT_WORDS_FILE: 낱말파일 }, stdio: ['ignore', 'pipe', 'pipe'] });
  const 새편 = path.join(폴더, '새편주소.json');
  돌리기('설정고정', 새편, '--설정', require.resolve('../docs/오리진/지금걸주소.json'));
  const 굳힘 = JSON.parse(fs.readFileSync(새편, 'utf8'));
  assert.equal(굳힘.links.find(행 => 행.brand === 'lab' && 행.channels[0] === 'instagram' && 행.languages[0] === 'mn').messageKey, 'comment_word');
  const 옛편 = path.join(폴더, '옛편주소.json');
  fs.writeFileSync(옛편, JSON.stringify({ version: 1, links: [{ brand: 'lab', channels: ['instagram'], languages: ['mn'], url: 모의쪽, active: true, expiresOn: null, messageKey: 'try_here' }] }));
  const 초안 = path.join(폴더, '초안.txt');
  fs.writeFileSync(초안, 'Өнөөдрийн үг');
  const 만들기 = (설정, 이름) => {
    const 출력 = path.join(폴더, 이름);
    돌리기(초안, 출력, '--브랜드', 'lab', '--채널', 'instagram', '--언어', 'mn', '--설정', 설정, '--시각', '2026-12-20T10:00:00+09:00');
    return fs.readFileSync(출력, 'utf8');
  };
  assert.equal(만들기(새편, '새편.txt'), 'Өнөөдрийн үг\n\n' + 낱말끝);
  assert.equal(만들기(옛편, '옛편.txt'), 'Өнөөдрийн үг\n\n' + 몽골주소줄);
  // 굳힌 뒤 낱말 파일에서 끝줄을 끄면, 굳힌 편도 다시 만들 때 주소 줄로 돌아간다.
  낱말쓰기({ ...켜진낱말, captionOn: false });
  assert.equal(만들기(새편, '새편-끔.txt'), 'Өнөөдрийн үг\n\n' + 몽골주소줄);
});

test('12-25 맨 위에 잘못 적은 끄기 설정이나 빠진 계정이 있으면 낱말 안내 대신 주소 줄과 까닭을 낸다', t => {
  const { 옵션, 알림, 낱말쓰기, 낱말파일 } = 낱말마당(t);
  assert.equal(지금걸주소(인스타몽골, 옵션()).낱말, true);
  const 줄 = JSON.parse(fs.readFileSync(낱말파일, 'utf8')).rows[0];
  fs.writeFileSync(낱말파일, JSON.stringify({ version: 1, captionOn: false, rows: [줄] }));
  assert.match(지금걸주소(인스타몽골, 옵션()).끝줄, /https:\/\/synk\.im\//);
  assert.match(알림.at(-1), /맨 위에 모르는 칸\(captionOn\)/);
  for (const 빠진 of ['lab-instagram', 'lab-facebook']) {
    낱말쓰기({ ...줄, accountKeys: ['lab-instagram', 'lab-facebook'].filter(k => k !== 빠진) });
    const 결과 = 지금걸주소(인스타몽골, 옵션());
    assert.equal(결과.낱말, undefined);
    assert.match(결과.끝줄, /https:\/\/synk\.im\//);
    assert.ok(알림.at(-1).includes(빠진), 알림.at(-1));
  }
  // 다른 계정에만 걸었거나 이름을 둘 다 잘못 적은 줄은 이 채널에 DM을 보내지 못한다.
  for (const accountKeys of [['lab-tiktok'], ['lab-instagrm', 'lab-facebok'], ['yuhobuilds-instagram'], ['lab-jp-instagram'], ['lab-vn-instagram', 'lab-np-facebook']]) {
    낱말쓰기({ ...줄, accountKeys });
    assert.equal(지금걸주소(인스타몽골, 옵션()).낱말, undefined, accountKeys.join());
    assert.match(알림.at(-1), /이 채널의 계정\(lab-instagram\)에 건 것이 아니어서/);
  }
  // 같은 브랜드라도 다른 나라 계정으로 나가는 원고에는 약속하지 않는다.
  낱말쓰기(줄);
  assert.equal(지금걸주소({ ...인스타몽골, 계정: 'lab-instagram' }, 옵션()).낱말, true);
  assert.equal(지금걸주소({ ...인스타몽골, 계정: 'lab-jp-instagram' }, 옵션()).낱말, undefined);
  assert.match(알림.at(-1), /lab-jp-instagram/);
  // 줄에 덧적어도 메타 대응표에 없는 계정이면 자동화가 걸리지 않는다.
  낱말쓰기({ ...줄, accountKeys: [...줄.accountKeys, 'lab-jp-instagram'] });
  assert.equal(지금걸주소({ ...인스타몽골, 계정: 'lab-jp-instagram' }, 옵션()).낱말, undefined);
  assert.equal(지금걸주소({ ...인스타몽골, 계정: 'lab-instagram' }, 옵션()).낱말, true);
  // 자동화를 새 줄로 바꾸면 옛 줄이든 새 줄이든 원고에 남은 끝줄을 알아본다.
  const 새끝 = 줄.captionLine.replace('ТЕСТ', 'ТОПИК');
  const 새줄 = { ...줄, id: 'L0002', word: 'ТОПИК', liveWord: 'ТОПИК', captionLine: 새끝, liveCaptionLine: 새끝 };
  for (const rows of [[{ ...줄, captionOn: false, automationOff: '2026-12-22' }, 새줄], [새줄, 줄]]) {
    낱말쓰기(...rows);
    assert.equal(남은낱말줄(`Сайн уу\n${줄.captionLine}`, 인스타몽골, 옵션()), 줄.captionLine);
    assert.equal(남은낱말줄('Сайн уу\nТЕСТ өгсөн.', 인스타몽골, 옵션()), null);
  }
});
