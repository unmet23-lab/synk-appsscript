'use strict';
// 예외 판단(tools/lib/예외판단.js) · 예외적기(tools/예외적기.js) — 12-04 경량화 ③. 기존 칸이 늘 이기고, 통합 칸 「판단」은 보태기만 한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 예외 = require('../tools/lib/예외판단.js');
const 적기 = require('../tools/예외적기.js');

const env바꿔 = (k, v, fn) => {
  const 옛 = process.env[k];
  if (v === undefined) delete process.env[k]; else process.env[k] = v;
  try { return fn(); } finally { if (옛 === undefined) delete process.env[k]; else process.env[k] = 옛; }
};

test('판단값: 기존 칸이 있으면 그대로 이기고, 없을 때만 통합 칸 「판단」을 읽는다', () => {
  // 글 분야
  assert.equal(예외.판단값({ 음악꺼짐판단: '옛 까닭', 판단: { 음악꺼짐: '새 까닭이다' } }, '음악꺼짐'), '옛 까닭');
  assert.equal(예외.판단값({ 판단: { 음악꺼짐: '새 까닭이다' } }, '음악꺼짐'), '새 까닭이다');
  assert.equal(예외.판단값({ 음악꺼짐판단: '  ', 판단: { 음악꺼짐: '새 까닭이다' } }, '음악꺼짐'), '  ', '빈 기존 칸도 운영자가 둔 값 — 통합 칸이 덮지 않는다(P1-11)');
  for (const 분야 of ['바탕소리', '오디오청취', '목소리속도']) assert.equal(예외.판단값({ 판단: { [분야]: '일부러 둔 소리' } }, 분야), '일부러 둔 소리', 분야);
  // 표 분야 — 열쇠마다 보태고 같은 열쇠는 기존 칸
  assert.deepEqual(예외.판단값({ 최종본판단: { '같은판@5.5': '옛' }, 판단: { 최종본: { '같은판@5.5': '새', '굳음@3': '사진 속 인물' } } }, '최종본'), { '같은판@5.5': '옛', '굳음@3': '사진 속 인물' });
  assert.deepEqual(예외.판단값({ 판단: { 화면글: { '머묾@9.5': '끝 카드라 일부러' } } }, '화면글'), { '머묾@9.5': '끝 카드라 일부러' });
  const 옛표 = { 'x@1': '까닭' };
  assert.equal(예외.판단값({ 최종본판단: 옛표 }, '최종본'), 옛표, '통합 칸이 없으면 기존 객체 그대로(같은 참조)');
  // 구간 분야 — 기존 칸이 있으면(꼴이 틀려도) 기존 칸 그대로 — 꼴 오류 알림을 지금처럼 낸다
  assert.deepEqual(예외.판단값({ 한구성판단: 'x', 판단: { 한구성: { 까닭: '끝 로고', 구간: [[1, 2]] } } }, '한구성'), 'x');
  assert.deepEqual(예외.판단값({ 판단: { 한구성: { 까닭: '끝 로고가 선다', 구간: [[56, 61]] } } }, '한구성'), { 까닭: '끝 로고가 선다', 구간: [[56, 61]] });
  assert.equal(예외.판단값({}, '한구성'), undefined);
  assert.throws(() => 예외.판단값({}, '없는분야'), /모르는 분야/);
});

test('판단값: 컷별 칸에 자유 서술 글 한 줄 · 목록 · 와일드카드 열쇠는 무시한다(편 전체 면제 없음)', () => {
  assert.equal(예외.판단값({ 판단: { 최종본: '전부 일부러 그렇게 뒀다' } }, '최종본'), undefined);
  assert.equal(예외.판단값({ 판단: { 화면글: ['머묾@9.5'] } }, '화면글'), undefined);
  assert.equal(예외.판단값({ 판단: { 한구성: '전부 일부러 그렇게 뒀다' } }, '한구성'), undefined);
  assert.equal(예외.판단값({ 판단: { 한구성: { 까닭: '구간이 없다' } } }, '한구성'), undefined);
  assert.equal(예외.판단값({ 판단: { 최종본: { '*': '다', all: '다', 전체: '다' } } }, '최종본'), undefined);
  assert.deepEqual(예외.판단값({ 판단: { 최종본: { '*': '다', '굳음@3': '사진' } } }, '최종본'), { '굳음@3': '사진' });
  assert.equal(예외.판단값({ 판단: { 음악꺼짐: { 판: 'abc' } } }, '음악꺼짐'), undefined, '까닭 없는 객체');
  assert.equal(예외.판단값({ 판단: '전부 면제' }, '음악꺼짐'), undefined, '「판단」 자체가 글이면 읽지 않는다');
});

test('판단값: {까닭, 판}은 지금 영상 지문과 같을 때만 — 다시 렌더하면 만료, 지문을 모르거나 못 재면 만료(fail-closed), 옛 단순 글은 지문을 안 본다', () => {
  const prep = { 판단: { 바탕소리: { 까닭: '빗소리 장면', 판: 'aaaaaaaaaaaa' }, 최종본: { '굳음@3': { 까닭: '사진 속 인물', 판: 'aaaaaaaaaaaa' } } } };
  assert.equal(예외.판단값(prep, '바탕소리', { 지문: 'aaaaaaaaaaaa' }), '빗소리 장면');
  assert.equal(예외.판단값(prep, '바탕소리', { 지문: () => 'aaaaaaaaaaaa' }), '빗소리 장면');
  assert.equal(예외.판단값(prep, '바탕소리', { 지문: 'bbbbbbbbbbbb' }), undefined, '만료');
  assert.equal(예외.판단값(prep, '바탕소리', { 지문: () => 'bbbbbbbbbbbb' }), undefined, '함수 지문');
  // P1-9 · P2-6 — 지문이 없거나 비었거나 못 재면 판에 묶인 까닭은 만료
  assert.equal(예외.판단값(prep, '바탕소리'), undefined, '지문을 모르면 만료');
  assert.equal(예외.판단값(prep, '바탕소리', { 지문: '' }), undefined, '빈 지문');
  assert.equal(예외.판단값(prep, '바탕소리', { 지문: () => '  ' }), undefined, '빈 글을 돌려주는 함수');
  assert.equal(예외.판단값(prep, '바탕소리', { 지문: () => { throw new Error('x'); } }), undefined, '지문을 못 재면 만료');
  assert.equal(예외.판단값(prep, '최종본'), undefined, '표 꼴도 같다');
  assert.equal(예외.까닭of({ 까닭: '빗소리 장면', 판: 'aaaaaaaaaaaa' }, null), '');
  assert.deepEqual(예외.판단값(prep, '최종본', { 지문: 'aaaaaaaaaaaa' }), { '굳음@3': '사진 속 인물' });
  assert.equal(예외.판단값(prep, '최종본', { 지문: 'bbbbbbbbbbbb' }), undefined);
  assert.equal(예외.판단값({ 판단: { 바탕소리: '빗소리 장면' } }, '바탕소리', { 지문: 'bbbbbbbbbbbb' }), '빗소리 장면', '단순 글은 지문 검사 없음');
  assert.equal(예외.판단값({ 바탕소리판단: '빗소리 장면' }, '바탕소리', { 지문: 'bbbbbbbbbbbb' }), '빗소리 장면');
  const 구간 = { 판단: { 한구성: { 까닭: '끝 로고', 구간: [[56, 61]], 판: 'aaaaaaaaaaaa' } } };
  assert.equal(예외.판단값(구간, '한구성', { 지문: 'bbbbbbbbbbbb' }), undefined);
  assert.deepEqual(예외.판단값(구간, '한구성', { 지문: 'aaaaaaaaaaaa' }), { 까닭: '끝 로고', 구간: [[56, 61]] });
});

test('판단값(P1-11): 기존 키가 있으면 빈 글 ""이어도 이긴다 — 글 · 구간 · 표 열쇠 모두', () => {
  for (const 분야 of ['음악꺼짐', '바탕소리', '오디오청취', '목소리속도']) {
    const 키 = 예외.분야표[분야].키;
    assert.equal(예외.판단값({ [키]: '', 판단: { [분야]: '통합 칸 까닭이다' } }, 분야), '', 분야);
  }
  assert.equal(예외.판단값({ 한구성판단: '', 판단: { 한구성: { 까닭: '끝 로고가 선다', 구간: [[56, 61]] } } }, '한구성'), '');
  assert.deepEqual(예외.판단값({ 최종본판단: { 'a@1': '' }, 판단: { 최종본: { 'a@1': '통합 까닭', 'b@2': '사진 속' } } }, '최종본'), { 'b@2': '사진 속', 'a@1': '' });
  assert.equal(예외.펼침({ 음악꺼짐판단: '', 판단: { 음악꺼짐: '통합 칸 까닭이다' } }).음악꺼짐판단, '');
  // 키가 없거나 undefined면 통합 칸을 읽는다
  assert.equal(예외.판단값({ 음악꺼짐판단: undefined, 판단: { 음악꺼짐: '통합 칸 까닭이다' } }, '음악꺼짐'), '통합 칸 까닭이다');
});

test('판단값(P1-10 · P2-26): 상속 키 분야 · 와일드카드 값 · * 든 열쇠는 무시한다', () => {
  for (const 분야 of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) assert.throws(() => 예외.판단값({}, 분야), /모르는 분야/, 분야);
  for (const v of ['*', 'all', 'ALL', '전체', ' * ', { 까닭: 'All' }]) assert.equal(예외.판단값({ 판단: { 음악꺼짐: v } }, '음악꺼짐'), undefined, JSON.stringify(v));
  assert.equal(예외.판단값({ 판단: { 한구성: { 까닭: '*', 구간: [[1, 2]] } } }, '한구성'), undefined);
  assert.equal(예외.판단값({ 판단: { 최종본: { '컷*': '여러 컷 일부러', 'a*b': '까닭이다', ALL: '다' } } }, '최종본'), undefined);
  assert.deepEqual(예외.판단값({ 판단: { 최종본: { '컷*': '여러 컷', '굳음@3': '사진 속' } } }, '최종본'), { '굳음@3': '사진 속' });
  assert.equal(예외.판단값({ 판단: Object.create({ 음악꺼짐: '상속된 까닭이다' }) }, '음악꺼짐'), undefined, '「판단」의 상속 키는 읽지 않는다');
});

test('화면글관문 시험전검사(P1-9): 통합 칸을 펼칠 때 편의 판 지문을 넘긴다', () => {
  const 원본 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '화면글관문.js'), 'utf8');
  assert.match(원본, /예외\.펼침\(JSON\.parse\([^\n]*\), 판지문\)/);
  assert.match(원본, /영상판지문\(편\)/);
});

test('펼침 · SYNK_통합판단=끔: 통합 칸이 없거나 끄면 받은 객체 그대로(하위 호환), 켜면 기존 칸 자리로 펼친 사본', () => {
  const 옛 = { 브랜드: 'LAB', 최종본판단: { 'a@1': '까닭' } };
  assert.equal(예외.펼침(옛), 옛);
  assert.equal(예외.펼침(null), null);
  const 새 = { 브랜드: 'LAB', 판단: { 음악꺼짐: '얼음 장면이다', 최종본: { 'b@2': '사진 속' } }, 최종본판단: { 'a@1': '까닭' } };
  const 펼 = 예외.펼침(새);
  assert.notEqual(펼, 새);
  assert.equal(펼.음악꺼짐판단, '얼음 장면이다');
  assert.deepEqual(펼.최종본판단, { 'b@2': '사진 속', 'a@1': '까닭' });
  assert.equal(새.음악꺼짐판단, undefined, '원본은 바꾸지 않는다');
  env바꿔('SYNK_통합판단', '끔', () => {
    assert.equal(예외.펼침(새), 새);
    assert.equal(예외.판단값(새, '음악꺼짐'), undefined);
    assert.deepEqual(예외.판단값(새, '최종본'), { 'a@1': '까닭' });
  });
});

test('관문 연동: 최종본 글자 까닭 · 바탕 소리 · 목소리 속도 · 한 구성이 통합 칸을 읽는다(기존 칸 판정은 그대로)', async () => {
  const { 글자까닭올림 } = require('../tools/lib/최종본관문.js');
  const 켬 = { 켬: true, 미흡: new Set() };
  const 목록 = [{ level: '확인할 것', code: 'text-right', where: '판', message: '글자가 오른쪽 안전 구역 밖 3군데' }];
  assert.equal(글자까닭올림(목록, {}, 켬)[0].level, '고칠 것');
  assert.equal(글자까닭올림(목록, { 판단: { 최종본: { 'text-right@3': '화면 캡처 속 이름표' } } }, 켬)[0].level, '확인할 것');
  assert.equal(글자까닭올림(목록, { 판단: { 최종본: { 'text-right@3': { 까닭: '화면 캡처 속 이름표', 판: 'aaaaaaaaaaaa' } } } }, 켬, { 지문: 'bbbbbbbbbbbb' })[0].level, '고칠 것', '만료');
  assert.equal(글자까닭올림(목록, { 판단: { 최종본: '전부 일부러' } }, 켬)[0].level, '고칠 것', '글 한 줄은 면제하지 않는다');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), '예외관문-'));
  try {
    const dir = path.join(root, 'LAB_바탕_20261204');
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    const video = path.join(dir, '게시', 'video.mp4');
    fs.writeFileSync(video, 'x');
    const { bedNoiseFindings } = require('../tools/lib/바탕소리관문.js');
    const run = () => [{ 파일: video, 초수: 10, 잡음초비율: 0.5, 평탄도: 0.3 }];
    const 등급 = (prep, extra = {}) => bedNoiseFindings({ dir, name: path.basename(dir), prep, ...extra }, [video], { run }).map((f) => f.level);
    assert.deepEqual(등급({ 브랜드: 'LAB' }), ['고칠 것']);
    assert.deepEqual(등급({ 브랜드: 'LAB', 판단: { 바탕소리: '빗소리 장면이라 일부러' } }), ['확인할 것']);
    assert.deepEqual(등급({ 브랜드: 'LAB', 판단: { 바탕소리: { 까닭: '빗소리 장면', 판: 'aaaaaaaaaaaa' } } }, { 판지문: 'bbbbbbbbbbbb' }), ['고칠 것']);
    env바꿔('SYNK_통합판단', '끔', () => assert.deepEqual(등급({ 브랜드: 'LAB', 판단: { 바탕소리: '빗소리 장면이라 일부러' } }), ['고칠 것']));

    const 검사 = require('../tools/올리기전검사.js');
    fs.mkdirSync(path.join(dir, '음성'), { recursive: true });
    fs.writeFileSync(path.join(dir, '음성', '계획.json'), JSON.stringify({ lines: [{ id: 'p1', text: '천천히', speed: 0.8 }] }));
    const 목소리 = async (prep) => (await 검사.voiceFindings({ dir, name: path.basename(dir), prep }, [video], { files: [] })).findings.find((f) => f.code === 'voice-slowdown');
    assert.equal((await 목소리({ 브랜드: 'LAB' })).level, '고칠 것');
    assert.equal((await 목소리({ 브랜드: 'LAB', 판단: { 목소리속도: '로봇 역이라 일부러' } })).level, '확인할 것');
    assert.match((await 목소리({ 브랜드: 'LAB', 목소리속도판단: '옛 칸', 판단: { 목소리속도: '새 칸이다' } })).message, /「목소리속도판단」: 옛 칸$/);
    assert.deepEqual(검사.compositionRanges(예외.펼침({ 판단: { 한구성: { 까닭: '끝 로고', 구간: [[56, 61]] } } })), { ranges: [[56, 61]], 까닭: '끝 로고', error: null });
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// ── tools/예외적기.js ──
function 편(prep = { 브랜드: 'LAB' }, { crlf = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '예외적기-'));
  const dir = path.join(root, 'LAB_적기_20261204');
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  const file = path.join(dir, '게시', '준비.json');
  let 글 = `${JSON.stringify(prep, null, 2)}\n`;
  if (crlf) 글 = 글.replace(/\n/g, '\r\n');
  fs.writeFileSync(file, 글);
  const 검사 = path.join(root, '검사.json');
  const 읽기 = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  return { root, dir, file, 검사, 읽기, 지우기: () => fs.rmSync(root, { recursive: true, force: true }) };
}
function 돌리기(argv) {
  const out = [];
  const err = [];
  const 코드 = 적기.main(argv, { 찍기: (x) => out.push(x), 오류: (x) => err.push(x) });
  return { 코드, out: out.join('\n'), err: err.join('\n') };
}

test('예외적기 --목록: 검사.json에서 까닭을 적을 줄마다 <분야>:<열쇠> · 상태 · 준비.json 칸', () => {
  const p = 편({ 브랜드: 'LAB', 바탕소리판단: '빗소리 장면이다' });
  try {
    fs.writeFileSync(p.검사, JSON.stringify({ 시각: '2026-12-04 10:00', 항목: [
      { level: '고칠 것', code: 'final-cut-같은판', where: '최종본 v.mp4', message: '5.5초 같은 판 — 고친다. 사진 · 화면 속 인물처럼 일부러 둔 자리면 준비.json 「최종본판단」 {"같은판@5.5": "까닭"}' },
      { level: '고칠 것', code: 'text-right', where: '판', message: '글자 3군데 — 최종 확인 전에 고치거나, 일부러 둔 자리면 준비.json 「최종본판단」 {"text-right@3": "까닭"}에 적는다(점검표 5)' },
      { level: '고칠 것', code: 'screen-text-머묾', where: '화면 글', message: '짧다. 일부러 둔 자리면 준비.json 「화면글판단」 {"머묾@9.5": "까닭", "머묾@10.1": "까닭"}' },
      { level: '고칠 것', code: 'music-layer-drop', where: '배경음 층', message: '음악이 꺼진다 — 그래도 둘 까닭은 준비.json 「음악꺼짐판단」' },
      { level: '확인할 것', code: 'bed-noise', where: '바탕 소리', message: '잡음 · 「바탕소리판단」: 빗소리' },
      { level: '고칠 것', code: 'voice-slowdown', where: '목소리', message: '감속 — 일부러 둔 속도면 준비.json 「목소리속도판단」에 까닭' },
      { level: '고칠 것', code: 'one-composition', where: 'v.mp4', message: '56.0~61.0초 한 구성 5.0초 — 줄인다' },
      { level: '확인할 것', code: 'stage-similar', where: '지난 편', message: '닮았다' },
      { level: '통과', code: 'x', where: 'x', message: 'x' },
    ] }));
    const r = 돌리기([p.dir, '--목록', '--json', '--검사', p.검사]);
    assert.equal(r.코드, 0, r.err);
    const j = JSON.parse(r.out);
    assert.deepEqual(j.항목.map((x) => [x.항목, x.상태, x.칸]), [
      ['최종본:같은판@5.5', '없음', '최종본판단'],
      ['최종본:text-right@3', '없음', '최종본판단'],
      ['화면글:머묾@9.5', '없음', '화면글판단'],
      ['화면글:머묾@10.1', '없음', '화면글판단'],
      ['음악꺼짐', '없음', '음악꺼짐판단'],
      ['바탕소리', '적힘', '바탕소리판단'],
      ['목소리속도', '없음', '목소리속도판단'],
      ['한구성:56.0~61.0', '없음', '한구성판단'],
    ]);
    const 글 = 돌리기([p.dir, '--목록', '--검사', p.검사]);
    assert.equal(글.코드, 0);
    assert.match(글.out, /^까닭을 적을 수 있는 줄 8/);
    assert.match(글.out, /\[고칠 것\] 최종본:같은판@5\.5 — 없음 → 준비\.json 「최종본판단」\(통합: 「판단\.최종본」\)/);
    assert.equal(돌리기([p.dir, '--목록', '--검사', path.join(p.root, '없음.json')]).코드, 2, '검사 기록이 없으면 2');
  } finally { p.지우기(); }
});

test('예외적기 쓰기: 기본은 정본 칸에 컷별로, --통합은 「판단」, --영상묶음은 {까닭, 판} — 원자 쓰기 · 줄끝 유지', () => {
  const p = 편({ 브랜드: 'LAB', 최종본판단: { '굳음@1': '옛 까닭' } }, { crlf: true });
  try {
    let r = 돌리기([p.dir, '--항목', '최종본:같은판@5.5', '--까닭', '사진 속 인물이라 움직이지 않는다']);
    assert.equal(r.코드, 0, r.err);
    assert.deepEqual(p.읽기().최종본판단, { '굳음@1': '옛 까닭', '같은판@5.5': '사진 속 인물이라 움직이지 않는다' });
    assert.ok(fs.readFileSync(p.file, 'utf8').includes('\r\n'), '줄끝(CRLF) 유지');
    r = 돌리기([p.dir, '--항목', '음악꺼짐', '--까닭', '얼음 장면 — 바람 소리를 깔았다']);
    assert.equal(r.코드, 0, r.err);
    assert.equal(p.읽기().음악꺼짐판단, '얼음 장면 — 바람 소리를 깔았다');
    r = 돌리기([p.dir, '--항목', '한구성:56~61', '--까닭', '끝 로고가 2.5초 넘게 선다']);
    r = 돌리기([p.dir, '--항목', '한구성:0~2', '--까닭', '첫 장면 제목 카드']);
    assert.equal(r.코드, 0, r.err);
    assert.deepEqual(p.읽기().한구성판단, { 까닭: '끝 로고가 2.5초 넘게 선다 · 첫 장면 제목 카드', 구간: [[56, 61], [0, 2]] });
    r = 돌리기([p.dir, '--항목', '화면글:머묾@9.5', '--까닭', '끝 카드라 일부러 짧다', '--통합']);
    assert.equal(r.코드, 0, r.err);
    assert.deepEqual(p.읽기().판단, { 화면글: { '머묾@9.5': '끝 카드라 일부러 짧다' } });
    r = 돌리기([p.dir, '--항목', '바탕소리', '--까닭', '빗소리 장면이라 일부러', '--통합', '--영상묶음', '--판', 'aaaaaaaaaaaa']);
    assert.equal(r.코드, 0, r.err);
    assert.match(r.out, /영상 지문 aaaaaaaaaaaa — 다시 렌더하면 만료/);
    const prep = p.읽기();
    assert.deepEqual(prep.판단.바탕소리, { 까닭: '빗소리 장면이라 일부러', 판: 'aaaaaaaaaaaa' });
    assert.equal(예외.판단값(prep, '바탕소리', { 지문: 'aaaaaaaaaaaa' }), '빗소리 장면이라 일부러');
    assert.equal(예외.판단값(prep, '바탕소리', { 지문: 'bbbbbbbbbbbb' }), undefined);
    assert.equal(prep.브랜드, 'LAB', '다른 칸은 그대로');
    assert.deepEqual(fs.readdirSync(path.dirname(p.file)).filter((f) => /\.tmp$/.test(f)), [], '임시 파일이 남지 않는다');
  } finally { p.지우기(); }
});

test('예외적기 거절(끝 코드 2): 다섯 글자 아래 · 되풀이 · 와일드카드 · 꼴 다른 칸 · 열쇠 빠짐 — 준비.json은 그대로', () => {
  const p = 편({ 브랜드: 'LAB', 화면글판단: '편 전체 일부러' });
  try {
    const 전 = fs.readFileSync(p.file, 'utf8');
    const 거절 = (argv, re) => { const r = 돌리기([p.dir, ...argv]); assert.equal(r.코드, 2, `${argv.join(' ')}: ${r.out}`); if (re) assert.match(r.err, re); };
    거절(['--항목', '음악꺼짐', '--까닭', '그냥'], /다섯 글자/);
    거절(['--항목', '음악꺼짐', '--까닭', '   '], /다섯 글자/);
    거절(['--항목', '음악꺼짐'], /다섯 글자/);
    거절(['--항목', '음악꺼짐', '--까닭', 'ㅋㅋㅋㅋㅋㅋ'], /되풀이/);
    거절(['--항목', '음악꺼짐', '--까닭', '!!!...???'], /글자 없는/);
    거절(['--항목', '음악꺼짐', '--까닭', '*'], /와일드카드/);
    거절(['--항목', '음악꺼짐', '--까닭', ' all '], /와일드카드/);
    거절(['--항목', '음악꺼짐', '--까닭', '전체'], /와일드카드/);
    거절(['--항목', '음악꺼짐', '--까닭', '얼음장면'], /다섯 글자 이상/);
    거절(['--항목', '최종본:컷*', '--까닭', '전부 일부러 둔 자리다'], /와일드카드/);
    거절(['--항목', 'toString', '--까닭', '얼음 장면이라 일부러'], /분야는/);
    거절(['--항목', 'constructor:a', '--까닭', '얼음 장면이라 일부러'], /분야는/);
    거절(['--항목', '음악꺼짐', '--까닭', '얼음 장면이라 일부러', '--판', 'aaaaaaaaaaaa'], /--영상묶음과 함께/);
    거절(['--항목', '바탕소리', '--까닭', '빗소리 장면이라 일부러', '--통합', '--영상묶음', '--판', '   '], /--판 지문이 비었다/);
    거절(['--항목', '바탕소리', '--까닭', '빗소리 장면이라 일부러', '--통합', '--영상묶음', '--판'], /--판 뒤에 값이 없다/);    거절(['--항목', '최종본:*', '--까닭', '전부 일부러 둔 자리다'], /와일드카드/);
    거절(['--항목', '최종본:all', '--까닭', '전부 일부러 둔 자리다'], /와일드카드/);
    거절(['--항목', '최종본:전체', '--까닭', '전부 일부러 둔 자리다'], /와일드카드/);
    거절(['--항목', '최종본', '--까닭', '전부 일부러 둔 자리다'], /열쇠가 있어야/);
    거절(['--항목', '한구성', '--까닭', '끝 로고가 오래 선다'], /구간 열쇠/);
    거절(['--항목', '한구성:5~2', '--까닭', '끝 로고가 오래 선다'], /구간 열쇠/);
    거절(['--항목', '음악꺼짐:3', '--까닭', '얼음 장면이라 일부러'], /열쇠 없이/);
    거절(['--항목', '모름', '--까닭', '얼음 장면이라 일부러'], /분야는/);
    거절(['--항목', '화면글:머묾@9.5', '--까닭', '끝 카드라 일부러 짧다'], /꼴이 아니다/);
    거절(['--항목', '바탕소리', '--까닭', '빗소리 장면이라 일부러', '--영상묶음', '--판', 'aaa'], /--통합과 함께/);
    거절(['--모름'], /모르는 인자/);
    거절([], null);
    assert.equal(fs.readFileSync(p.file, 'utf8'), 전, '거절하면 준비.json을 건드리지 않는다');
    assert.equal(돌리기([path.join(p.root, '없는편'), '--항목', '음악꺼짐', '--까닭', '얼음 장면이라 일부러']).코드, 2);
  } finally { p.지우기(); }
});

test('예외적기 까닭(P2-23 · P3-17): 까닭 속 * 는 받고(3*3 격자), 다섯 글자 이상이면 받는다', () => {
  assert.equal(적기.까닭거절('3*3 격자라 일부러 같은 구도'), '');
  assert.equal(적기.까닭거절('얼음장면임'), '', '정확히 다섯 글자');
  assert.match(적기.까닭거절('얼음장면'), /다섯 글자 이상/);
  const p = 편();
  try {
    const r = 돌리기([p.dir, '--항목', '최종본:같은판@5.5', '--까닭', '3*3 격자라 일부러 같은 구도']);
    assert.equal(r.코드, 0, r.err);
    assert.equal(p.읽기().최종본판단['같은판@5.5'], '3*3 격자라 일부러 같은 구도');
  } finally { p.지우기(); }
});

test('예외적기 --통합 가림(P2-26): 정본 칸이 이미 있어 통합 값이 가려지면 거절(끝 코드 2), 가려지지 않는 열쇠는 적는다', () => {
  const p = 편({ 브랜드: 'LAB', 음악꺼짐판단: '', 최종본판단: { 'a@1': '옛 까닭이다' }, 한구성판단: { 까닭: '끝 로고', 구간: [[1, 2]] } });
  try {
    const 전 = fs.readFileSync(p.file, 'utf8');
    for (const 항목 of ['음악꺼짐', '최종본:a@1', '한구성:56~61']) {
      const r = 돌리기([p.dir, '--항목', 항목, '--까닭', '일부러 둔 자리라서', '--통합']);
      assert.equal(r.코드, 2, 항목);
      assert.match(r.err, /우선이라 통합 칸이 가려진다 — --통합 없이 정본 칸을 고치거나 기존 키를 먼저 비운다/, 항목);
    }
    assert.equal(fs.readFileSync(p.file, 'utf8'), 전);
    const ok = 돌리기([p.dir, '--항목', '최종본:b@2', '--까닭', '사진 속 인물이다', '--통합']);
    assert.equal(ok.코드, 0, ok.err);
    assert.deepEqual(p.읽기().판단, { 최종본: { 'b@2': '사진 속 인물이다' } });
    assert.deepEqual(예외.판단값(p.읽기(), '최종본'), { 'b@2': '사진 속 인물이다', 'a@1': '옛 까닭이다' });
  } finally { p.지우기(); }
});

test('예외적기 한구성 지문 혼용(P1-12 · P1-3): 판이 다르면(한쪽만 있어도) 옛 구간 · 까닭을 합치지 않고 바꾼다', () => {
  const p = 편();
  try {
    let r = 돌리기([p.dir, '--항목', '한구성:56~61', '--까닭', '끝 로고가 오래 선다', '--통합', '--영상묶음', '--판', 'aaaaaaaaaaaa']);
    assert.equal(r.코드, 0, r.err);
    r = 돌리기([p.dir, '--항목', '한구성:0~2', '--까닭', '첫 장면 제목 카드', '--통합', '--영상묶음', '--판', 'aaaaaaaaaaaa']);
    assert.deepEqual(p.읽기().판단.한구성, { 까닭: '끝 로고가 오래 선다 · 첫 장면 제목 카드', 구간: [[56, 61], [0, 2]], 판: 'aaaaaaaaaaaa' }, '같은 판이면 합친다');
    r = 돌리기([p.dir, '--항목', '한구성:10~15', '--까닭', '다시 렌더한 뒤 표 장면', '--통합', '--영상묶음', '--판', 'bbbbbbbbbbbb']);
    assert.equal(r.코드, 0, r.err);
    assert.deepEqual(p.읽기().판단.한구성, { 까닭: '다시 렌더한 뒤 표 장면', 구간: [[10, 15]], 판: 'bbbbbbbbbbbb' }, '만료된 옛 구간이 새 지문으로 되살아나지 않는다');
    r = 돌리기([p.dir, '--항목', '한구성:20~25', '--까닭', '판 없이 적은 까닭이다', '--통합']);
    assert.deepEqual(p.읽기().판단.한구성, { 까닭: '판 없이 적은 까닭이다', 구간: [[20, 25]] }, '새 쓰기에 판이 없으면 옛 판 · 구간을 남기지 않는다');
    r = 돌리기([p.dir, '--항목', '한구성:30~35', '--까닭', '다시 판에 묶은 까닭', '--통합', '--영상묶음', '--판', 'cccccccccccc']);
    assert.deepEqual(p.읽기().판단.한구성, { 까닭: '다시 판에 묶은 까닭', 구간: [[30, 35]], 판: 'cccccccccccc' }, '옛 값에 판이 없고 새 쓰기에 판이 있어도 바꾼다');
  } finally { p.지우기(); }
});

test('예외적기 BOM · CRLF 보존(P2-24)', () => {
  const p = 편({ 브랜드: 'LAB' }, { crlf: true });
  try {
    fs.writeFileSync(p.file, `\uFEFF${fs.readFileSync(p.file, 'utf8')}`);
    const r = 돌리기([p.dir, '--항목', '음악꺼짐', '--까닭', '얼음 장면이라 일부러']);
    assert.equal(r.코드, 0, r.err);
    const 글 = fs.readFileSync(p.file, 'utf8');
    assert.ok(글.startsWith('\uFEFF'), 'BOM 유지');
    assert.ok(글.includes('\r\n') && !/[^\r]\n/.test(글), 'CRLF 유지');
    assert.equal(JSON.parse(글.slice(1)).음악꺼짐판단, '얼음 장면이라 일부러');
  } finally { p.지우기(); }
});

test('예외적기 잠금(P0-1): 여러 프로세스가 동시에 다른 컷 까닭을 써도 하나도 잃지 않고, 남의 잠금이 있으면 기다리다 끝 코드 2', async () => {
  const { spawn } = require('node:child_process');
  const 도구 = path.join(__dirname, '..', 'tools', '예외적기.js');
  const p = 편();
  try {
    const 열쇠들 = Array.from({ length: 8 }, (_, i) => `컷${i + 1}@${i}.5`);
    const 하나 = (k) => new Promise((res) => {
      const c = spawn(process.execPath, [도구, p.dir, '--항목', `최종본:${k}`, '--까닭', `동시에 적은 ${k} 까닭`], { windowsHide: true, env: { ...process.env, SYNK_예외잠금ms: '20000' } });
      let err = '';
      c.stderr.on('data', (d) => { err += d; });
      c.on('close', (code) => res({ code, err }));
    });
    const 결과 = await Promise.all(열쇠들.map(하나));
    for (const x of 결과) assert.equal(x.code, 0, x.err);
    assert.deepEqual(Object.keys(p.읽기().최종본판단).sort(), [...열쇠들].sort(), '유실 없음');
    assert.equal(fs.existsSync(`${p.file}.lock`), false, '잠금을 풀었다');
    // 남의 잠금 — 짧게 기다리다 거절, 준비.json은 그대로 · 남의 잠금은 지우지 않는다
    fs.writeFileSync(`${p.file}.lock`, '남의-잠금');
    const 전 = fs.readFileSync(p.file, 'utf8');
    const 옛 = process.env.SYNK_예외잠금ms;
    process.env.SYNK_예외잠금ms = '150';
    try {
      const r = 돌리기([p.dir, '--항목', '음악꺼짐', '--까닭', '얼음 장면이라 일부러']);
      assert.equal(r.코드, 2);
      assert.match(r.err, /잠금\(준비\.json\.lock\)을 .*잡지 못했다 — 주인 남의-잠금/);
    } finally { if (옛 === undefined) delete process.env.SYNK_예외잠금ms; else process.env.SYNK_예외잠금ms = 옛; }
    assert.equal(fs.readFileSync(p.file, 'utf8'), 전);
    assert.equal(fs.readFileSync(`${p.file}.lock`, 'utf8'), '남의-잠금');
  } finally { p.지우기(); }
});

test('예외적기 --목록(P2-21 · P2-22): 한구성판단 JSON 힌트는 구간으로 뽑고, 상태는 지금 준비.json 기준(적고 바로 「적힘」)', () => {
  const 항목 = 적기.줄항목({ code: 'one-composition', message: '56~61초 한 구성 5초 — 일부러 둔 자리면 준비.json 「한구성판단」 {"까닭": "…", "구간": [[56, 61]]}' });
  assert.deepEqual(항목, [{ 분야: '한구성', 열쇠: '56~61' }]);
  assert.deepEqual(적기.줄항목({ code: 'x', message: '12.5~15초 한 구성 — 「한구성판단」 {"까닭": "…", "구간": [[시작초, 끝초]]}' }), [{ 분야: '한구성', 열쇠: '12.5~15' }]);
  const p = 편();
  try {
    fs.writeFileSync(p.검사, JSON.stringify({ 시각: '2026-12-04 10:00', 항목: [
      { level: '고칠 것', code: 'one-composition', where: 'v.mp4', message: '56~61초 한 구성 5초 — 「한구성판단」 {"까닭": "…", "구간": [[56, 61]]}' },
      { level: '고칠 것', code: 'music-layer-drop', where: '배경음 층', message: '음악이 꺼진다 · 「음악꺼짐판단」: 옛 검사 때 적힌 글' },
      { level: '고칠 것', code: 'final-cut-같은판', where: '최종본', message: '「최종본판단」 {"같은판@5.5": "까닭"}' },
    ] }));
    const 목록 = () => JSON.parse(돌리기([p.dir, '--목록', '--json', '--검사', p.검사]).out).항목.map((x) => [x.항목, x.상태]);
    assert.deepEqual(목록(), [['한구성:56~61', '없음'], ['음악꺼짐', '없음'], ['최종본:같은판@5.5', '없음']], '검사 글에 「…판단」: 이 있어도 지금 준비.json에 없으면 없음');
    assert.equal(돌리기([p.dir, '--항목', '한구성:56~61', '--까닭', '끝 로고가 오래 선다']).코드, 0);
    assert.equal(돌리기([p.dir, '--항목', '음악꺼짐', '--까닭', '얼음 장면이라 일부러', '--통합']).코드, 0);
    assert.equal(돌리기([p.dir, '--항목', '최종본:같은판@5.5', '--까닭', '사진 속 인물이다', '--통합', '--영상묶음', '--판', 'aaaaaaaaaaaa']).코드, 0);
    const 지금 = (지문) => 적기.목록만들기(JSON.parse(fs.readFileSync(p.검사, 'utf8')), p.읽기(), 지문).map((x) => [x.항목, x.상태]);
    assert.deepEqual(지금('aaaaaaaaaaaa'), [['한구성:56~61', '적힘'], ['음악꺼짐', '적힘'], ['최종본:같은판@5.5', '적힘']]);
    assert.deepEqual(지금('bbbbbbbbbbbb'), [['한구성:56~61', '적힘'], ['음악꺼짐', '적힘'], ['최종본:같은판@5.5', '없음']], '판이 바뀌면 만료');
    const 원본 = fs.readFileSync(path.join(__dirname, '..', 'tools', '예외적기.js'), 'utf8');
    assert.match(원본, /const \{ FIX, LOOK \} = require\('\.\/lib\/게시글규칙\.js'\)/);
    assert.match(원본, /f\.level !== FIX && f\.level !== LOOK/);
  } finally { p.지우기(); }
});

test('2차 교차 검수 — 까닭of: 「판」 열쇠가 있으면 비었거나 글이 아니어도 판이 묶인 것으로 보고 만료(fail-closed)', () => {
  for (const 판 of ['', ' ', 123, null, false, {}]) {
    assert.equal(예외.까닭of({ 까닭: '빗소리 장면이다', 판 }, 'aaaaaaaaaaaa'), '', JSON.stringify(판));
    assert.equal(예외.판단값({ 판단: { 바탕소리: { 까닭: '빗소리 장면이다', 판 } } }, '바탕소리', { 지문: 'aaaaaaaaaaaa' }), undefined, JSON.stringify(판));
  }
  assert.equal(예외.까닭of({ 까닭: '빗소리 장면이다', 판: ' aaaaaaaaaaaa ' }, 'aaaaaaaaaaaa'), '빗소리 장면이다', '앞뒤 빈칸은 걷고 견준다');
  assert.equal(예외.까닭of({ 까닭: '빗소리 장면이다' }, null), '빗소리 장면이다', '「판」 열쇠가 없으면 지문을 안 본다');
});

test('2차 교차 검수 — 판단값 표 분야: 기존 키가 객체가 아니면("" · null · 목록) 통합 표로 바꾸지 않고 그대로 돌려준다', () => {
  const 통합 = { 최종본: { 'b@2': '사진 속 인물이다' }, 화면글: { '머묾@9.5': '끝 카드라 일부러' } };
  for (const 옛 of ['', '편 전체 일부러', null, ['a@1']]) {
    assert.deepEqual(예외.판단값({ 최종본판단: 옛, 판단: 통합 }, '최종본'), 옛, JSON.stringify(옛));
    assert.deepEqual(예외.판단값({ 화면글판단: 옛, 판단: 통합 }, '화면글'), 옛, JSON.stringify(옛));
    assert.deepEqual(예외.펼침({ 최종본판단: 옛, 판단: 통합 }).최종본판단, 옛);
  }
  // 기존 키가 없거나 undefined면 통합 표를 읽는다
  assert.deepEqual(예외.판단값({ 최종본판단: undefined, 판단: 통합 }, '최종본'), { 'b@2': '사진 속 인물이다' });
});

test('2차 교차 검수 — 예외적기 인자: 값을 받는 옵션 바로 뒤가 없거나 --로 시작하면 끝 코드 2(옵션을 값으로 먹지 않는다)', () => {
  const p = 편();
  try {
    const 전 = fs.readFileSync(p.file, 'utf8');
    for (const argv of [
      ['--항목', '바탕소리', '--까닭', '--영상묶음'],
      ['--항목', '바탕소리', '--까닭', '--통합'],
      ['--항목', '--까닭', '빗소리 장면이라 일부러'],
      ['--항목', '바탕소리', '--까닭', '빗소리 장면이라 일부러', '--통합', '--영상묶음', '--판', '--json'],
      ['--목록', '--검사'],
      ['--목록', '--검사', '--json'],
      ['--항목'],
    ]) {
      const r = 돌리기([p.dir, ...argv]);
      assert.equal(r.코드, 2, argv.join(' '));
      assert.match(r.err, /뒤에 값이 없다/, argv.join(' '));
    }
    assert.throws(() => 적기.인자([p.dir, '--까닭', '--영상묶음']), /--까닭 뒤에 값이 없다/);
    assert.equal(fs.readFileSync(p.file, 'utf8'), 전);
  } finally { p.지우기(); }
});

test('2차 교차 검수 — 예외적기 --통합 가림: 표 분야 정본 키가 객체가 아니어도("" · null) 통합 쓰기가 가려지므로 거절', () => {
  for (const 옛 of ['', null, '편 전체 일부러']) {
    const p = 편({ 브랜드: 'LAB', 최종본판단: 옛, 화면글판단: 옛 });
    try {
      const 전 = fs.readFileSync(p.file, 'utf8');
      for (const 항목 of ['최종본:b@2', '화면글:머묾@9.5']) {
        const r = 돌리기([p.dir, '--항목', 항목, '--까닭', '일부러 둔 자리라서', '--통합']);
        assert.equal(r.코드, 2, `${JSON.stringify(옛)} ${항목}`);
        assert.match(r.err, /우선이라 통합 칸이 가려진다/);
      }
      assert.equal(fs.readFileSync(p.file, 'utf8'), 전);
    } finally { p.지우기(); }
  }
});

test('2차 교차 검수 — 지문 메모: 예외적기 --목록 · 화면글 시험전검사는 영상 판 지문을 한 번만 잰다', () => {
  const p = 편({ 브랜드: 'LAB', 판단: {
    바탕소리: { 까닭: '빗소리 장면이라 일부러', 판: 'aaaaaaaaaaaa' },
    오디오청취: { 까닭: '로봇 목소리라 일부러', 판: 'aaaaaaaaaaaa' },
    최종본: { 'a@1': { 까닭: '사진 속 인물이다', 판: 'aaaaaaaaaaaa' }, 'b@2': { 까닭: '사진 속 인물이다', 판: 'aaaaaaaaaaaa' } },
  } });
  try {
    fs.writeFileSync(p.검사, JSON.stringify({ 시각: 'x', 항목: [
      { level: '확인할 것', code: 'bed-noise', where: '바탕 소리', message: '잡음' },
      { level: '확인할 것', code: 'audio-audit', where: '소리', message: '들어 본다' },
      { level: '고칠 것', code: 'final-cut-a', where: '최종본', message: '「최종본판단」 {"a@1": "까닭", "b@2": "까닭"}' },
    ] }));
    let 셈 = 0;
    const out = [];
    const 코드 = 적기.main([p.dir, '--목록', '--json', '--검사', p.검사], { 찍기: (x) => out.push(x), 오류: () => {}, 지문: () => { 셈 += 1; return 'aaaaaaaaaaaa'; } });
    assert.equal(코드, 0);
    assert.ok(JSON.parse(out.join('\n')).항목.every((x) => x.상태 === '적힘'));
    assert.equal(셈, 1, '지문을 한 번만 잰다');
  } finally { p.지우기(); }

  const 화면글 = require('../tools/lib/화면글관문.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '화면글메모-'));
  try {
    const 편폴더 = path.join(root, '마케팅', 'LAB_메모_20261204');
    fs.mkdirSync(path.join(편폴더, '게시'), { recursive: true });
    fs.writeFileSync(path.join(편폴더, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 판단: {
      바탕소리: { 까닭: '빗소리 장면이라 일부러', 판: 'aaaaaaaaaaaa' },
      음악꺼짐: { 까닭: '얼음 장면이라 일부러', 판: 'aaaaaaaaaaaa' },
      화면글: { '머묾@1': { 까닭: '끝 카드라 일부러', 판: 'aaaaaaaaaaaa' } },
    } }));
    let 셈 = 0;
    const r = 화면글.시험전검사(path.join(편폴더, '없는영상.mp4'), { 지문: () => { 셈 += 1; return 'aaaaaaaaaaaa'; } });
    assert.equal(r.대상, true);
    assert.equal(셈, 1, '화면글 시험전검사도 지문을 한 번만 잰다');
    // 지문 재기가 던져도 한 번만 시도하고 만료로 본다
    let 던짐 = 0;
    화면글.시험전검사(path.join(편폴더, '없는영상.mp4'), { 지문: () => { 던짐 += 1; throw new Error('못 잼'); } });
    assert.equal(던짐, 1);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
