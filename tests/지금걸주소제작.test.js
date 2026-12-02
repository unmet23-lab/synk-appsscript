'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { load, plates } = require('../tools/lib/게시묶음.js');

const 한국어 = 'https://synk.im/korean/idioms/';
const 업무 = 'https://synk.im/shift/ai-one-task/';
const CLI = require.resolve('../tools/원고주소.js');
const 네이버 = require.resolve('../tools/블로그붙여넣기.js');
const 판본 = (brand, channel, language, url) => ({ brand, channels: [channel], languages: [language],
  url, active: true, expiresOn: null, messageKey: 'try_here' });

function 마당(t) {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-link-production-'));
  t.after(() => fs.rmSync(편, { recursive: true, force: true }));
  const 게시 = path.join(편, '게시');
  fs.mkdirSync(게시);
  const 설정 = path.join(편, '설정.json');
  const 주소설정 = (...links) => fs.writeFileSync(설정, JSON.stringify({ version: 1, links }));
  const 초안 = (이름, 내용) => {
    const 파일 = path.join(편, 이름);
    fs.writeFileSync(파일, 내용);
    return 파일;
  };
  const 생성 = (입력, 출력, 브랜드, 채널, 언어, ...추가) => spawnSync(process.execPath,
    [CLI, 입력, 출력, '--브랜드', 브랜드, '--채널', 채널, '--언어', 언어, '--설정', 설정, ...추가], { encoding: 'utf8' });
  const 읽을판 = (브랜드, 판) => {
    fs.writeFileSync(path.join(게시, '준비.json'), JSON.stringify({ 브랜드, 판 }));
    return plates(load(편));
  };
  return { 편, 게시, 설정, 초안, 생성, 주소설정, 읽을판 };
}

test('하나의 LAB 초안에서 계정별 캡션을 확정하고 제목, 해시태그와 고정 댓글을 보존한다', t => {
  const { 게시, 초안, 생성, 주소설정, 읽을판 } = 마당(t);
  주소설정(판본('lab', 'youtube', 'mn', 한국어), 판본('lab', 'facebook', 'mn', 업무));
  const 원문 = '\uFEFF[제목]\r\n제목\r\n\r\n[설명]\r\n연습해요\r\n\r\n[해시태그]\r\n#한국어\r\n[고정 댓글]\r\n질문\r\n';
  const 입력 = 초안('공통.txt', 원문);
  const 유튜브 = path.join(게시, 'youtube.txt'), 페북 = path.join(게시, 'facebook.txt');
  for (const [채널, 출력, url] of [['youtube', 유튜브, 한국어], ['facebook', 페북, 업무]]) {
    const 결과 = 생성(입력, 출력, 'LAB', 채널, 'mn');
    assert.equal(결과.status, 0, 결과.stderr);
    assert.equal(fs.readFileSync(출력, 'utf8'), 원문.replace('연습해요', '연습해요\r\n\r\nЭнд туршаарай ' + url));
  }
  const 판들 = 읽을판('LAB', [{ 계정: 'lab-youtube', 게시글: 유튜브 }, { 계정: 'lab-facebook', 게시글: 페북 }]);
  assert.equal(판들[0].texts.title, '제목');
  assert.equal(판들[1].texts.pinnedComment, '질문');
  assert.ok(판들[0].texts.caption.includes(한국어));
  assert.ok(판들[1].texts.caption.includes(업무));
  assert.equal(fs.readFileSync(입력, 'utf8'), 원문);
});

test('JSON의 다른 제작 자료는 보존하고 설정 교체는 이후 확정하는 판에만 적용한다', t => {
  const { 게시, 초안, 생성, 주소설정, 읽을판 } = 마당(t);
  for (const 브랜드 of ['synkbrief', 'yuhobuilds']) {
    const 행 = 판본(브랜드, 'instagram', 'ko', 업무);
    주소설정(행);
    const 원고 = { brand: 브랜드, platform: 'instagram', caption: '직접 따라 해요', title: '방법', dm: { keyword: 'PDF' } };
    const 입력 = 초안(브랜드 + '.json', JSON.stringify(원고));
    const 첫편 = path.join(게시, 브랜드 + '-첫편.json'), 다음편 = path.join(게시, 브랜드 + '-다음편.json');
    const 첫결과 = 생성(입력, 첫편, 브랜드, 'instagram', 'ko');
    assert.equal(첫결과.status, 0, 첫결과.stderr);
    const 확정본 = fs.readFileSync(첫편, 'utf8');
    const 첫자료 = JSON.parse(확정본);
    assert.deepEqual(첫자료.dm, 원고.dm);
    assert.equal(첫자료.자동끝줄.문단, '직접 해보기 ' + 업무);
    주소설정({ ...행, url: 한국어 });
    assert.notEqual(생성(입력, 첫편, 브랜드, 'instagram', 'ko').status, 0);
    assert.equal(fs.readFileSync(첫편, 'utf8'), 확정본);
    const 재사용 = 생성(첫편, 다음편, 브랜드, 'instagram', 'ko');
    assert.equal(재사용.status, 0, 재사용.stderr);
    const [첫판, 다음판] = 읽을판(브랜드, [첫편, 다음편].map(원고 => ({ 계정: 브랜드 + '-instagram', 원고 })));
    assert.equal(첫판.texts.caption, '직접 따라 해요\n\n직접 해보기 ' + 업무);
    assert.equal(다음판.texts.caption, '직접 따라 해요\n\n직접 해보기 ' + 한국어);
  }
});

test('네이버 원본 본문의 마지막 문단이 직접 게시 원고와 붙여넣기 HTML 양쪽에 남는다', t => {
  const { 편, 게시, 초안, 생성, 주소설정, 읽을판 } = 마당(t);
  주소설정(판본('shift_blog', 'naver-blog', 'ko', 업무));
  const 원문 = '> 편집자 안내\r\n\r\n**제목**\r\n오늘의 일\r\n\r\n**본문**\r\n\r\n해 볼까요?\r\n\r\n---\r\n\r\n**태그**\r\n업무, 초보\r\n';
  const 입력 = 초안('네이버.md', 원문), 출력 = path.join(게시, '원고.md');
  const 결과 = 생성(입력, 출력, 'shift_blog', 'naver-blog', 'ko');
  assert.equal(결과.status, 0, 결과.stderr);
  const [판] = 읽을판('synkbrief', [{ 계정: 'shift-naverblog', 파일: 출력, 게시글: 출력 }]);
  assert.equal(fs.readFileSync(판.article, 'utf8'), 원문.replace('해 볼까요?', '해 볼까요?\r\n\r\n직접 해보기 ' + 업무));
  const html파일 = path.join(편, '붙여넣기.html');
  const html결과 = spawnSync(process.execPath, [네이버, 판.article, '--출력', html파일], { encoding: 'utf8' });
  assert.equal(html결과.status, 0, html결과.stderr);
  const 본문 = fs.readFileSync(html파일, 'utf8').match(/id="body">([\s\S]*?)<\/div>/)[1];
  assert.ok(본문.trimEnd().endsWith('<p>직접 해보기 <a href="' + 업무 + '">' + 업무 + '</a></p>'));
});

test('빈 설정과 비활성·만료 때 초안 바이트를 보존하고, 불완전한 요청은 판 파일을 남기지 않는다', t => {
  const { 게시, 초안, 생성, 주소설정 } = 마당(t);
  const 텍스트 = '\uFEFF제목: A\r\n설명:\r\n본문\r\n고정 댓글:\r\n댓글\r\n';
  const 제이슨 = '\uFEFF{\r\n  "caption" : "X", "dm": {}\r\n}\r\n';
  const 글 = '**제목**\n제목\n**본문**\n글\n---\n**태그**\n태그\n';
  const 대상들 = [판본('lab', 'youtube', 'en', 한국어), 판본('shift_blog', 'naver-blog', 'ko', 업무)];
  for (const [i, 설정하기] of [() => {}, () => 주소설정(...대상들.map(행 => ({ ...행, active: false }))),
    () => 주소설정(...대상들.map(행 => ({ ...행, expiresOn: '2026-12-01' })))].entries()) {
    설정하기();
    for (const [이름, 원문, 브랜드, 채널, 언어] of [['x.txt', 텍스트, 'lab', 'youtube', 'en'],
      ['x.json', 제이슨, 'lab', 'youtube', 'en'], ['x.md', 글, 'shift_blog', 'naver-blog', 'ko']]) {
      const 입력 = 초안(이름, 원문), 출력 = path.join(게시, i + 이름);
      const 결과 = 생성(입력, 출력, 브랜드, 채널, 언어, '--시각', '2026-12-02T00:00:00+09:00');
      assert.equal(결과.status, 0, 결과.stderr);
      assert.deepEqual(fs.readFileSync(출력), fs.readFileSync(입력));
    }
  }
  const 입력 = 초안('유효.json', '{"caption":"글"}'), 출력 = path.join(게시, '실패.json');
  for (const [결과, 문구] of [[생성(입력, 출력, 'lab', 'youtube', ''), /--언어/],
    [생성(초안('불완전.json', '{}'), 출력, 'lab', 'youtube', 'en'), /caption/],
    ...['내일', '2026-11-31T00:00:00+09:00', '2026-02-30T00:00:00Z', '2026-11-30T24:00:00Z'].map(
      시각 => [생성(입력, 출력, 'lab', 'youtube', 'en', '--시각', 시각), /실제 존재하는 ISO 날짜/])]) {
    assert.notEqual(결과.status, 0);
    assert.match(결과.stderr, 문구);
    assert.equal(fs.existsSync(출력), false);
  }
});

test('게시 시각 기준 만료와 시각 미정, 원고에 남은 자동 문단 제거를 구분한다', t => {
  const { 게시, 초안, 생성, 주소설정 } = 마당(t);
  const 입력 = 초안('유효.json', '{"caption":"원문"}');
  const 판 = 판본('lab', 'youtube', 'en', 한국어);
  주소설정({ ...판, expiresOn: '2099-06-30' });
  const 이름 = s => path.join(게시, s + '.json');
  const 제작 = (입력경로, 출력, ...시각) => 생성(입력경로, 이름(출력), 'lab', 'youtube', 'en', ...시각);
  const 읽기 = 판 => JSON.parse(fs.readFileSync(이름(판), 'utf8'));
  const 미정 = 제작(입력, '미정');
  assert.equal(미정.status, 0, 미정.stderr);
  assert.match(미정.stderr, /게시 시각이 정해지지 않아/);
  assert.equal(읽기('미정').caption, '원문');
  assert.equal(제작(입력, '전', '--시각', '2099-06-30T14:59:59.999Z').status, 0);
  assert.ok(읽기('전').caption.endsWith(한국어));
  assert.equal(제작(이름('전'), '만료', '--시각', '2099-06-30T15:00:00Z').status, 0);
  assert.deepEqual(읽기('만료'), { caption: '원문' });
  주소설정({ ...판, expiresOn: '2000-06-30' });
  assert.equal(제작(입력, '과거', '--시각', '2000-06-30T23:59:00+09:00').status, 0);
  assert.ok(읽기('과거').caption.endsWith(한국어));
});

test('기존 네이버 게시기가 다른 구간으로 읽을 초안은 파일을 확정하지 않는다', t => {
  const { 게시, 초안, 생성, 주소설정 } = 마당(t);
  주소설정(판본('shift_blog', 'naver-blog', 'ko', 업무));
  const 출력 = path.join(게시, '원고.md');
  for (const 글 of ['**제목**\n**본문**\n본문만',
    '**제목**:\n**본문**\n본문만', '**제목:**   :   \n**본문**\n본문만',
    '**제목**\n시험\n**본문**\n앞\n```md\n**제목**\n예시\n```\n진짜 마지막\n**태그**\n업무',
    '**제목**\n시험\n**본문**\n~~~md\n**태그**\n~~~\n진짜 마지막',
    '**본문**\n설명\n~~~md\n**제목:** 예시 제목\n~~~\n**태그**\n업무',
    '**제목**\n```md\n예시 제목\n```\n**본문**\n글',
    '**제목**\n    예시 제목\n**본문**\n글',
    '**본문**\n설명\n\n- 예시\n\n    ~~~md\n    **제목**\n    예시 제목\n    ~~~\n\n**태그**\n업무',
    '**제목**\n시험\n**본문**\n````md\n```\n**태그**\n````\n진짜 마지막',
    '**제목**\n시험\n**본문**\n앞\n```md\n닫히지 않은 예시']) {
    const 결과 = 생성(초안('네이버.md', 글), 출력, 'shift_blog', 'naver-blog', 'ko');
    assert.notEqual(결과.status, 0);
    assert.match(결과.stderr, /제목|코드 블록|구역 표지/);
    assert.equal(fs.existsSync(출력), false);
  }
  const 들여씀 = '**제목**\n시험\n**본문**\n물결표 문법 예시\n\n    ~~~markdown\n\n**태그**\n업무';
  const 통과 = 생성(초안('들여쓰기.md', 들여씀), 출력, 'shift_blog', 'naver-blog', 'ko');
  assert.equal(통과.status, 0, 통과.stderr);
  assert.ok(fs.readFileSync(출력, 'utf8').includes('    ~~~markdown\n\n직접 해보기 ' + 업무 + '\n\n**태그**'));
  const 목록 = '**제목**\n시험\n**본문**\n- 예시\n\n  ~~~md\n  코드\n    ~~~\n\n**태그**\n업무';
  const 목록출력 = path.join(게시, '목록.md');
  const 목록결과 = 생성(초안('목록초안.md', 목록), 목록출력, 'shift_blog', 'naver-blog', 'ko');
  assert.equal(목록결과.status, 0, 목록결과.stderr);
  assert.equal(fs.readFileSync(목록출력, 'utf8'), 목록.replace('\n\n**태그**', '\n\n직접 해보기 ' + 업무 + '\n\n**태그**'));
});

test('설정고정은 명시한 정본, 기본 정본, 같은 파일의 다른 이름을 확정 사본으로 재사용하지 않는다', t => {
  const { 편, 설정, 주소설정 } = 마당(t);
  주소설정(판본('lab', 'youtube', 'en', 한국어));
  const 별칭 = path.join(편, '정본의-다른-이름.json');
  fs.linkSync(설정, 별칭);
  const 기본 = require('../tools/lib/지금걸주소.js').기본파일;
  const 시작 = fs.readFileSync(설정);
  const 기본시작 = fs.readFileSync(기본);
  for (const 인자 of [[설정, '--설정', 설정], [별칭, '--설정', 설정], [기본], [기본, '--설정', 설정]]) {
    const 결과 = spawnSync(process.execPath, [CLI, '설정고정', ...인자], { encoding: 'utf8' });
    assert.notEqual(결과.status, 0);
    assert.match(결과.stderr, /정본과 다른 파일/);
  }
  assert.deepEqual(fs.readFileSync(기본), 기본시작);
  assert.deepEqual(fs.readFileSync(설정), 시작);
});

test('정본 심볼릭 링크가 아직 없는 출력을 가리키면 편 사본을 만들지 않는다', t => {
  const { 편 } = 마당(t);
  const 원본 = path.join(편, '정본.json'), 출력 = path.join(편, '없는편.json');
  try { fs.symlinkSync(path.basename(출력), 원본, 'file'); }
  catch (오류) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(오류.code)) return t.skip('파일 심볼릭 링크를 만들 수 없는 환경');
    throw 오류;
  }
  const 결과 = spawnSync(process.execPath, [CLI, '설정고정', 출력, '--설정', 원본], { encoding: 'utf8' });
  assert.notEqual(결과.status, 0);
  assert.match(결과.stderr, /정본과 다른 파일/);
  assert.equal(fs.existsSync(출력), false);
  assert.ok(fs.lstatSync(원본).isSymbolicLink());
});

test('상위 디렉터리에 별칭이 있어도 상대 심볼릭 링크의 실제 정본만 보호한다', t => {
  const { 편 } = 마당(t);
  const 실제 = path.join(편, 'real'), 하위 = path.join(실제, 'sub'), 별칭 = path.join(편, 'alias');
  const 진짜 = path.join(실제, '편.json'), 사본 = path.join(편, '편.json');
  const 정본 = path.join(별칭, '정본.json');
  fs.mkdirSync(하위, { recursive: true });
  try {
    fs.symlinkSync(하위, 별칭, process.platform === 'win32' ? 'junction' : 'dir');
    fs.symlinkSync(path.join('..', '편.json'), path.join(하위, '정본.json'), 'file');
  } catch (오류) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(오류.code)) return t.skip('심볼릭 링크를 만들 수 없는 환경');
    throw 오류;
  }
  const 고정 = 출력 => spawnSync(process.execPath, [CLI, '설정고정', 출력, '--설정', 정본], { encoding: 'utf8' });
  assert.notEqual(고정(진짜).status, 0);
  assert.equal(fs.existsSync(진짜), false);
  const 설정 = { version: 1, links: [판본('lab', 'youtube', 'en', 한국어)] };
  fs.writeFileSync(진짜, JSON.stringify(설정));
  const 결과 = 고정(사본);
  assert.equal(결과.status, 0, 결과.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(사본, 'utf8')), 설정);
  assert.deepEqual(require('../tools/lib/지금걸주소.js').주소설정읽기(정본), 설정);
  assert.notEqual(고정(진짜).status, 0);
});

test('같은 편의 JSON과 TXT는 주소 변경 전 설정을 공유하고 다음 편만 새 설정을 쓴다', t => {
  const { 편, 게시, 설정, 초안, 주소설정 } = 마당(t);
  const CLI실행 = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  const 첫설정 = path.join(편, '첫설정.json'), 다음설정 = path.join(편, '다음설정.json');
  const 고정 = 파일 => CLI실행('설정고정', 파일, '--설정', 설정);
  const 첫판 = 판본('lab', 'youtube', 'en', 한국어);
  주소설정(첫판);
  assert.equal(고정(첫설정).status, 0);
  const 판확정 = (원천, 새이름, 사본) => {
    const 출력 = path.join(게시, 새이름);
    const 결과 = CLI실행(원천, 출력, '--브랜드', 'lab', '--언어', 'en', '--채널', 'youtube', '--설정', 사본);
    assert.equal(결과.status, 0, 결과.stderr);
    return fs.readFileSync(출력, 'utf8');
  };
  assert.ok(JSON.parse(판확정(초안('초안.json', '{"caption":"글"}'), '원고.json', 첫설정)).caption.endsWith(한국어));
  주소설정({ ...첫판, url: 업무 });
  assert.equal(고정(첫설정).status, 0);
  assert.ok(판확정(초안('초안.txt', '글'), '첫.txt', 첫설정).endsWith(한국어));
  assert.equal(고정(다음설정).status, 0);
  assert.ok(판확정(초안('초안.txt', '글'), '다음.txt', 다음설정).endsWith(업무));
  fs.writeFileSync(설정, '{');
  const 빈설정 = path.join(편, '빈설정.json');
  assert.equal(고정(빈설정).status, 0);
  assert.equal(판확정(초안('초안.txt', '글'), '빈주소.txt', 빈설정), '글');
});

test('확정 직후 임시 파일만 정리할 수 없을 때 새 판의 성공을 보존한다', t => {
  const { 게시, 초안, 주소설정, 설정 } = 마당(t);
  const 입력 = 초안('원고.txt', '원래 문구'), 출력 = path.join(게시, '새판.txt');
  주소설정();
  const 경고 = t.mock.method(console, 'warn', () => {});
  const 삭제 = t.mock.method(fs, 'rmSync', () => { throw Object.assign(Error(), { code: 'EBUSY' }); });
  try {
    require('../tools/원고주소.js').실행([입력, 출력, '--브랜드', 'lab', '--채널', 'youtube', '--언어', 'en', '--설정', 설정]);
    assert.equal(fs.readFileSync(출력, 'utf8'), '원래 문구');
    assert.equal(경고.mock.callCount(), 1);
  } finally { 삭제.mock.restore(); }
});

test('편 설정에는 허용된 값만 남기고, 미허용 행과 겹친 채널은 계속 비운다', t => {
  const { 편, 설정, 초안 } = 마당(t);
  const { 지금걸주소 } = require('../tools/lib/지금걸주소.js');
  const 첫판 = 판본('lab', 'youtube', 'en', 한국어);
  const 원본 = { version: 1, 메모: 'private-note', links: [
    { ...첫판, channels: ['youtube', 'instagram', 'private-channel'], languages: ['en', 'private-lang'], 메모: 'private-row' },
    { ...첫판, url: 'https://outside.invalid/?private-id=1' },
    { ...첫판, channels: ['facebook'], url: 한국어 + '?private-id=1' },
    { ...첫판, channels: ['telegram'], messageKey: 'try_here\nprivate-line' },
    { ...첫판, channels: ['tiktok'], expiresOn: '2099-02-30' },
  ] };
  fs.writeFileSync(설정, JSON.stringify(원본));
  const 사본 = path.join(편, '사본.json');
  const 고정 = 파일 => spawnSync(process.execPath, [CLI, '설정고정', 파일, '--설정', 설정], { encoding: 'utf8' });
  const 결과 = 고정(사본);
  assert.equal(결과.status, 0, 결과.stderr);
  const 내용 = fs.readFileSync(사본, 'utf8');
  assert.deepEqual(JSON.parse(내용), { version: 1, links: [{ ...첫판, channels: ['instagram'] }] });
  for (const 채널 of ['youtube', 'instagram', 'facebook', 'telegram', 'tiktok']) {
    const 선택 = { 브랜드: 'lab', 언어: 'en', 채널 };
    assert.deepEqual(지금걸주소(선택, { 파일: 사본 }), 지금걸주소(선택, { 파일: 설정 }));
  }
  assert.equal(고정(사본).status, 0);
  const 잘못된기존 = 초안('기존.json', JSON.stringify(원본));
  assert.notEqual(고정(잘못된기존).status, 0);
  assert.equal(fs.readFileSync(잘못된기존, 'utf8'), JSON.stringify(원본));
});

test('이전 제작기가 여러 채널·언어를 함께 고정한 안전한 사본은 그대로 재사용한다', t => {
  const { 설정, 초안, 주소설정 } = 마당(t);
  const 판 = { ...판본('lab', 'youtube', 'en', 한국어), channels: ['youtube', 'instagram'], languages: ['en', 'mn'] };
  주소설정({ ...판, url: 업무 });
  const 고정 = (...links) => {
    const 원문 = JSON.stringify({ version: 1, links }, null, 4) + '\n';
    const 사본 = 초안('옛편.json', 원문);
    const 결과 = spawnSync(process.execPath, [CLI, '설정고정', 사본, '--설정', 설정], { encoding: 'utf8' });
    assert.equal(fs.readFileSync(사본, 'utf8'), 원문);
    return 결과.status;
  };
  assert.equal(고정(판), 0);
  for (const 변경 of [{ url: 'https://outside.invalid' }, { 설명: '임의 글' },
    { channels: ['youtube', 'instagram\n'] }, { messageKey: 'try_here\n' }]) {
    assert.notEqual(고정({ ...판, ...변경 }), 0);
  }
  assert.notEqual(고정(판, 판), 0);
});
