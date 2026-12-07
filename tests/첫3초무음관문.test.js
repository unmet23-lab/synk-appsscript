'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 관문 = require('../tools/lib/첫3초무음관문.js');
const { 무음첫3초만들기, 무음질문만들기, 자료링크점검, 안내 } = 관문;

const ffmpeg있음 = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;
const LIB = path.join(__dirname, '..', 'tools', 'lib', '첫3초무음관문.js');

function 임시(t, 이름 = '첫3초-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 이름));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// 합성 영상 — 색 칸들을 이어 붙인다(세로 180×320, 24fps)
function 영상만들기(file, 칸들) {
  const args = ['-y', '-v', 'error'];
  for (const [c, d] of 칸들) args.push('-f', 'lavfi', '-i', `color=c=${c}:s=180x320:d=${d}:r=24`);
  args.push('-filter_complex', `${칸들.map((_, i) => `[${i}]`).join('')}concat=n=${칸들.length}:v=1:a=0`, '-pix_fmt', 'yuv420p', file);
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return file;
}

test('무음첫3초만들기 — 검정 1초 뒤 밝은 색으로 바뀌는 영상은 변화가 크고 어두운 시작 경고가 뜬다, 정지 화면은 정지 의심', (t) => {
  const dir = 임시(t);
  const 바뀜 = 영상만들기(path.join(dir, '바뀜.mp4'), [['black', 1], ['yellow', 3]]);
  const out = path.join(dir, '바뀜밖');
  const r = 무음첫3초만들기(바뀜, out);
  for (const f of ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg', '첫3초_진단.json']) assert.ok(fs.statSync(path.join(out, f)).size > 0, f);
  // 무음 클립: 소리 없음 · 길이 3초 · yuv420p
  const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,pix_fmt,codec_name:format=duration', '-of', 'json', path.join(out, '첫3초_무음.mp4')], { encoding: 'utf8' });
  const info = JSON.parse(p.stdout);
  assert.deepEqual(info.streams.map((s) => s.codec_type), ['video'], '오디오 트랙이 없다');
  assert.equal(info.streams[0].codec_name, 'h264');
  assert.equal(info.streams[0].pix_fmt, 'yuv420p');
  assert.ok(Math.abs(Number(info.format.duration) - 3) < 0.15, `길이 ${info.format.duration}`);
  // 진단
  assert.ok(r.변화0_2 > 0.9, `변화0_2 ${r.변화0_2}`);
  assert.ok(r.변화0_3 > 0.9, `변화0_3 ${r.변화0_3}`);
  assert.equal(r.어두움의심, true);
  assert.equal(r.정지의심, false);
  assert.equal(r.시점.length, 7);
  assert.ok(r.밝기['0.0s'] < 10 && r.밝기['2.0s'] > 150, JSON.stringify(r.밝기));
  assert.ok(typeof r.대비['0.0s'] === 'number');
  const 저장 = JSON.parse(fs.readFileSync(path.join(out, '첫3초_진단.json'), 'utf8'));
  assert.equal(저장.안내, '화소 변화량은 설명용 진단 수치이며, 실제 이해 여부는 기획을 모르는 무음 이해 질문 답으로 판정한다');
  assert.equal(저장.안내, 안내);
  assert.equal(저장.변화0_2, r.변화0_2);
  assert.ok(!('합격' in 저장) && !('통과' in 저장), '진단 수치로 합격을 매기지 않는다');

  const 정지 = 영상만들기(path.join(dir, '정지.mp4'), [['gray', 4]]);
  const s = 무음첫3초만들기(정지, path.join(dir, '정지밖'));
  assert.equal(s.정지의심, true);
  assert.equal(s.어두움의심, false);
  assert.ok(s.변화0_1 < 0.01 && s.변화0_2 < 0.01);
  assert.ok(s.경고.some((x) => /거의 멈춘 시작/.test(x)));
});

test('무음첫3초만들기 — 3초보다 짧은 영상은 영상 길이까지만 찍는다', (t) => {
  const dir = 임시(t);
  const v = 영상만들기(path.join(dir, '짧음.mp4'), [['red', 0.8], ['blue', 1.2]]);
  const r = 무음첫3초만들기(v, path.join(dir, '밖'));
  assert.ok(r.끝 <= 2.05 && r.끝 >= 1.9, `끝 ${r.끝}`);
  assert.deepEqual(r.시점.map((x) => x.초), [0, 0.5, 1, 1.5, 2]);
  assert.ok(r.변화0_1 > 0.5);
  assert.equal(r.변화0_3, r.변화0_2, '3초가 없으면 끝 프레임과 견준다');
});

test('무음질문만들기 — 그림 두 장만 열게 하고 다섯 물음을 묻는다, 대본 · 기획 · 정답은 받을 길도 넣을 길도 없다', () => {
  const q = 무음질문만들기({ brand: 'synkbrief', sheet: 'C:/o/첫3초_무음_시트.jpg', smallSheet: 'C:/o/첫3초_작은화면.jpg', durationSec: 30.7,
    speech: 'C:/o/말.txt', 기획: '한 문장: 아이 그림 사진을 동화책 그림으로', 정답: '선과 색은 그대로' });
  assert.match(q, /: 첫3초_무음_시트\.jpg — /);
  assert.match(q, /: 첫3초_작은화면\.jpg — /);
  assert.doesNotMatch(q, /C:\/o/, '절대 경로는 질문에 적지 않는다(12-07 교차 검수 P1)');
  assert.match(q, /이 질문 파일과 같은 폴더\(무음블라인드\)에 있는 아래 그림 두 장만/);
  assert.match(q, /위 폴더나 다른 파일/);
  assert.match(q, /소리 · 대본 · 설명은 주지 않는다/);
  assert.match(q, /^1\. 소리 없이 이 첫 3초만 보고, 화면에서 무엇이 어떻게 바뀌었는지.*「모름」/m);
  assert.match(q, /^2\. .*「충분함」 \/ 「작음」 \/ 「글자만 보임」/m);
  assert.match(q, /^3\. 작은 화면 묶음에서 .*「읽힘」 \/ 「작거나 어두워 안 읽힘」/m);
  assert.match(q, /^4\. .*「멈춤」 \/ 「넘김」/m);
  assert.match(q, /^5\. 이 첫 3초만 보고 떠오른 기대/m);
  assert.doesNotMatch(q, /^6\. /m);
  // 블라인드 — 말.txt 경로 · 기획 · 정답이 새지 않는다
  assert.doesNotMatch(q, /말\.txt/);
  assert.doesNotMatch(q, /동화책/);
  assert.doesNotMatch(q, /그대로\./);
  assert.doesNotMatch(q, /기획\.md|한 문장:/);
});

// ---------------- 자료 링크 점검 ----------------

function 편만들기(root, name, { 준비 = null, 원고 = null, 원고판 = null, 자료 = undefined, 게시글 = null, 기획 = null } = {}) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  if (준비) fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(준비));
  if (원고) fs.writeFileSync(path.join(dir, '게시', '원고.json'), JSON.stringify(원고));
  if (원고판) {
    fs.mkdirSync(path.join(dir, '게시', '01-synkbrief-instagram'));
    fs.writeFileSync(path.join(dir, '게시', '01-synkbrief-instagram', '원고.json'), JSON.stringify(원고판));
  }
  if (자료 !== undefined) fs.writeFileSync(path.join(dir, '게시', '자료.json'), typeof 자료 === 'string' ? 자료 : JSON.stringify(자료));
  if (게시글) fs.writeFileSync(path.join(dir, '게시', '게시글.md'), 게시글);
  if (기획) fs.writeFileSync(path.join(dir, '기획.md'), 기획);
  return dir;
}
const 좋은자료 = { 채널: 'synkbrief', 편이름: '아이그림', 제목: '아이 그림을 동화책 그림으로', 단계: [{ 문장: '사진을 붙여요' }] };

test('자료링크점검 — 이 편 슬러그 · 프롬프트 주소는 통과, 다른 날짜 · 다른 편 이름 · 다른 편이 쓰던 슬러그는 링크불일치', (t) => {
  const root = 임시(t, '자료링크-');
  편만들기(root, 'synkbrief_회의록_20261109', { 원고판: { caption: '자료는 synk.im/brief/meeting/ 에 있어요' } });
  const ok = 편만들기(root, 'synkbrief_아이그림_20261206', {
    준비: { 브랜드: 'synkbrief', 자료: { 공개: '21:10 네이버 블로그(blog.naver.com/synkshift)' } },
    원고판: { caption: '[붙이는 한 줄]\n…\n자세한 순서는 synk.im/brief/아이그림 과 synk.im/prompts/#kid-drawing 에서.' },
    자료: 좋은자료,
  });
  const r = 자료링크점검(ok);
  assert.equal(r.대상, true);
  assert.equal(r.브랜드, 'synkbrief');
  assert.equal(r.상태, '통과', JSON.stringify(r));
  assert.equal(r.자료파일있음, true);
  assert.ok(r.찾은주소.some((x) => x.startsWith('synk.im/brief/아이그림')));
  assert.ok(r.찾은주소.some((x) => x.startsWith('blog.naver.com/synkshift')));
  assert.match(r.요약줄, /통과/);

  // 다른 날짜가 박힌 슬러그
  const 날짜 = 편만들기(root, 'synkbrief_쿠키사진_20261204', { 원고판: { caption: '순서: synk.im/brief/cookie-20261130/' }, 자료: { ...좋은자료, 편이름: '쿠키사진' } });
  const r1 = 자료링크점검(날짜);
  assert.equal(r1.상태, '문제');
  assert.deepEqual(r1.문제.map((x) => x.코드), ['링크불일치']);
  assert.match(r1.문제[0].내용, /20261130.*20261204/);
  assert.equal(r1.문제[0].파일, '게시/01-synkbrief-instagram/원고.json');

  // 다른 편 이름을 가리킴(복사해 붙임)
  const 이름 = 편만들기(root, 'synkbrief_소금대신_20261205', { 준비: { 브랜드: 'synkbrief' }, 게시글: '아래 자료: https://synk.im/brief/%EC%95%84%EC%9D%B4%EA%B7%B8%EB%A6%BC', 자료: { ...좋은자료, 편이름: '소금대신' } });
  const r2 = 자료링크점검(이름);
  assert.equal(r2.상태, '문제');
  assert.match(r2.문제[0].내용, /synkbrief_아이그림_20261206/);

  // 다른 편이 이미 쓰던 슬러그(영문 낱말)
  const 쓰던 = 편만들기(root, 'synkbrief_연말할일_20261202', { 원고: { caption: '정리는 synk.im/brief/meeting 에서' }, 자료: { ...좋은자료, 편이름: '연말할일' } });
  const r3 = 자료링크점검(쓰던);
  assert.equal(r3.상태, '문제');
  assert.match(r3.문제[0].내용, /synkbrief_회의록_20261109.*이미 쓰는 주소/);
  assert.equal(r3.문제[0].파일, '게시/원고.json');

  // 자료.json에 이 편 슬러그를 적어 두면 다른 편과 겹쳐도 이 편 것으로 본다
  const 선언 = 편만들기(root, 'synkbrief_회의정리_20261207', { 원고: { caption: 'synk.im/brief/meeting-2' }, 자료: { ...좋은자료, 슬러그: 'meeting-2' } });
  assert.equal(자료링크점검(선언).상태, '통과');

  // 모르는 새 슬러그는 문제가 아니라 확인
  const 새 = 편만들기(root, 'synkbrief_목도리색_20261201', { 원고: { caption: 'synk.im/brief/scarf' }, 자료: { ...좋은자료, 편이름: '목도리색' } });
  const r4 = 자료링크점검(새);
  assert.equal(r4.상태, '확인');
  assert.deepEqual(r4.확인.map((x) => x.코드), ['링크확인']);

  // 기획.md에서 지난 편을 예로 든 주소는 확인만(사람이 보는 글이 아니다)
  const 기획편 = 편만들기(root, 'synkbrief_처리방침_20261203', { 원고: { caption: 'synk.im/prompts/#privacy' }, 자료: { ...좋은자료, 편이름: '처리방침' }, 기획: '지난 편 synk.im/brief/meeting 처럼' });
  const r5 = 자료링크점검(기획편);
  assert.equal(r5.상태, '확인');
  assert.equal(r5.확인[0].코드, '기획링크확인');

  // 다른 편 살피기를 끄면 다른 편 슬러그로는 잡지 않는다
  assert.equal(자료링크점검(쓰던, { 다른편: false }).상태, '확인');
});

test('자료링크점검 — 자료는 있는데 도착지가 없으면 도착지누락, 키워드 DM이 있으면 통과, 블로그 판만 있으면 확인', (t) => {
  const root = 임시(t, '도착지-');
  const 누락 = 편만들기(root, 'yuhobuilds_PDF합치기_20261130', { 준비: { 브랜드: 'yuhobuilds', 판: [{ 계정: 'yuhobuilds-instagram', 훅: '(키워드 DM이 연결돼 있지 않다)' }] },
    원고판: { caption: '[따라 하는 순서]\n1. 파일을 올려요' }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
  const r = 자료링크점검(누락);
  assert.equal(r.브랜드, 'yuhobuilds');
  assert.equal(r.상태, '문제');
  assert.deepEqual(r.문제.map((x) => x.코드), ['도착지누락']);
  assert.equal(r.키워드DM있음, false, '「키워드 DM이 연결돼 있지 않다」는 설정이 아니다');

  const dm = 편만들기(root, 'yuhobuilds_사진3D_20261129', { 준비: { 브랜드: 'yuhobuilds' },
    원고판: { caption: '댓글에 「3D」라고 남기시면 PDF를 DM으로 보내 드려요' }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
  const r2 = 자료링크점검(dm);
  assert.equal(r2.키워드DM있음, true);
  assert.equal(r2.상태, '통과', JSON.stringify(r2));
  const 설정 = 편만들기(root, 'yuhobuilds_배경지우기_20261202', { 준비: { 브랜드: 'yuhobuilds', 키워드DM: { 낱말: '배경', 보낼것: 'PDF' } }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
  assert.equal(자료링크점검(설정).상태, '통과');

  const 블로그 = 편만들기(root, 'synkbrief_경력칸_20261130', { 준비: { 브랜드: 'synkbrief', 판: [{ 계정: 'synkbrief-instagram' }, { 계정: 'shift-naverblog' }] },
    원고판: { caption: '[붙이는 한 줄]\n경력 칸을 채워 줘' }, 자료: 좋은자료 });
  const r3 = 자료링크점검(블로그);
  assert.equal(r3.상태, '확인');
  assert.deepEqual(r3.확인.map((x) => x.코드), ['본문도착지없음']);
});

test('자료링크점검 — 빈손 끝 의심 · 깨진 자료 · 항목 부족 · 대상 아님', (t) => {
  const root = 임시(t, '빈손-');
  const 빈손 = 편만들기(root, 'synkbrief_가짜의사_20261110', { 준비: { 브랜드: 'synkbrief' }, 원고판: { caption: '이런 영상 조심하세요.' } });
  const r = 자료링크점검(빈손);
  assert.equal(r.상태, '확인');
  assert.deepEqual(r.확인.map((x) => x.코드), ['빈손끝의심']);
  assert.equal(r.자료파일있음, false);
  // 나눔 문구가 있으면 빈손이 아니다
  const 나눔 = 편만들기(root, 'synkbrief_공부모드_20261124', { 원고판: { caption: '아래 설명의 한 줄을 저장해 두세요.\n[붙이는 한 줄]\n…' } });
  assert.equal(자료링크점검(나눔).상태, '통과');

  const 깨짐 = 편만들기(root, 'synkbrief_자소서_20261117', { 원고: { caption: 'synk.im/prompts/#cv' }, 자료: '{깨짐' });
  const r2 = 자료링크점검(깨짐);
  assert.equal(r2.상태, '문제');
  assert.deepEqual(r2.문제.map((x) => x.코드), ['자료깨짐']);
  const 부족 = 편만들기(root, 'synkbrief_교재퀴즈_20261127', { 원고: { caption: 'synk.im/prompts/#quiz' }, 자료: { 채널: 'synkbrief', 단계: [] } });
  const r3 = 자료링크점검(부족);
  assert.equal(r3.상태, '확인');
  assert.match(r3.확인[0].내용, /제목 · 단계/);

  const lab = 편만들기(root, 'LAB_눈치_mn_20261116', { 준비: { 브랜드: 'LAB' } });
  assert.deepEqual(자료링크점검(lab), { 대상: false, 편: 'LAB_눈치_mn_20261116', 브랜드: 'LAB', 상태: '대상아님', 문제: [], 확인: [], 요약줄: '자료 링크 점검: LAB_눈치_mn_20261116 — 대상 아님(LAB)' });
  // 브랜드는 인자로 덮을 수 있다
  assert.equal(자료링크점검(lab, { 브랜드: 'synkbrief' }).대상, true);
});

// ---------------- 12-07 교차 검수(GPT 6.2 + Claude) 회귀 ----------------

test('24fps 정확히 3.0초(72장) 영상 — 마지막 시점을 빈 프레임 없이 찍고 무음 재료를 모두 만든다', (t) => {
  const dir = 임시(t);
  const v = path.join(dir, '삼초.mp4');
  const g = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=180x320:r=24', '-frames:v', '72', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', v], { encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const info = 관문.probe(v);
  assert.equal(info.fps, 24);
  assert.ok(Math.abs(info.duration - 3) < 0.01, `길이 ${info.duration}`);
  const r = 무음첫3초만들기(v, path.join(dir, '밖'));
  assert.equal(r.시점.length, 7);
  assert.deepEqual(r.시점.map((x) => x.초), [0, 0.5, 1, 1.5, 2, 2.5, 3]);
  for (const f of ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg', '첫3초_진단.json']) assert.ok(fs.statSync(path.join(dir, '밖', f)).size > 0, f);
  // 시점 셈 — 마지막 프레임(2.958초)보다 앞, 낮은 fps는 1.5장만큼 더 당긴다
  const 끝 = 관문.찍을시점(3, 3, 24).at(-1).at;
  assert.ok(끝 <= 2.958 - 0.03 && 끝 > 2.8, String(끝));
  assert.ok(Math.abs(관문.찍을시점(3, 3, 6).at(-1).at - 2.75) < 1e-9);
  assert.equal(관문.fps풀기('24000/1001').toFixed(3), '23.976');
  assert.equal(관문.fps풀기('0/0'), null);
  // probe가 fps를 못 주는 호출자(옛 info)도 24로 보고 끝까지 만든다
  const 옛 = 무음첫3초만들기(v, path.join(dir, '옛'), { info: { duration: info.duration, landscape: false } });
  assert.equal(옛.시점.length, 7);
});

test('홈 · 편 이름 비노출 — 질문.md와 진단 JSON에 사용자 홈 경로 · 편 폴더 이름이 0바이트, CLI 기본 출력은 저장소 .tmp의 중립 폴더', (t) => {
  const root = 임시(t, '홈노출-');
  const 편이름 = 'synkbrief_비밀편이름_20261207';
  const ep = path.join(root, 'docs', '마케팅', 편이름);
  fs.mkdirSync(ep, { recursive: true });
  const v = 영상만들기(path.join(ep, '최종.mp4'), [['black', 1], ['white', 2.5]]);
  const out = path.join(ep, '밖');
  const r = spawnSync(process.execPath, [LIB, v, '--브랜드', 'synkbrief', '--밖', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const 금지 = [os.homedir(), os.homedir().split(path.sep).join('/'), JSON.stringify(os.homedir()).slice(1, -1), path.basename(os.homedir()), root, 편이름, '비밀편이름']
    .filter((x) => x && x.length >= 3);
  // --편이 없어도 블라인드 재료는 <밖>/무음블라인드/(12-07 3차 교차 검수 P1)
  const 블라인드 = path.join(out, '무음블라인드');
  for (const f of ['첫3초_무음_질문.md', '첫3초_진단.json']) {
    const 글 = fs.readFileSync(path.join(블라인드, f), 'utf8');
    for (const x of 금지) assert.ok(!글.includes(x), `${f}에 「${x}」가 들어 있다`);
  }
  const 진단 = JSON.parse(fs.readFileSync(path.join(블라인드, '첫3초_진단.json'), 'utf8'));
  assert.deepEqual([진단.영상, 진단.클립, 진단.시트, 진단.작은시트], ['영상.mp4', '첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg']);
  assert.ok(!('진단파일' in 진단));
  // 영상 파일 이름이 편 이름이면 그것도 숨긴다
  const 편영상 = path.join(ep, `${편이름}.mp4`);
  fs.copyFileSync(v, 편영상);
  const 반환 = 무음첫3초만들기(편영상, path.join(root, '밖2'));
  assert.equal(반환.영상, path.resolve(편영상), '돌려주는 객체는 전체 경로 그대로(호출자 호환)');
  assert.ok(path.isAbsolute(반환.시트) && path.isAbsolute(반환.진단파일));
  const 저장2 = fs.readFileSync(path.join(root, '밖2', '첫3초_진단.json'), 'utf8');
  assert.ok(!저장2.includes('비밀편이름'), 저장2.slice(0, 200));
  // --밖이 없으면 영상 옆이 아니라 저장소 .tmp/첫3초무음/clip-<sha8>-<stamp>
  const 기본 = 관문.기본밖(v, new Date('2026-12-07T01:02:03Z'));
  assert.equal(path.dirname(기본), path.join(__dirname, '..', '.tmp', '첫3초무음'));
  assert.match(path.basename(기본), /^clip-[0-9a-f]{8}-20261207010203$/);
  assert.ok(!기본.includes('비밀편이름'));
});

test('복사한 전날 준비.json · 자료.json 링크 — 날짜 · 다른 편 검사를 우회하지 못하고 링크불일치(--링크만 끝 코드 1)', (t) => {
  const root = 임시(t, '복사링크-');
  편만들기(root, 'synkbrief_쿠키사진_20261206', { 준비: { 브랜드: 'synkbrief', 자료: { 주소: 'https://synk.im/brief/cookie-20261206' } }, 원고판: { caption: '순서는 synk.im/brief/cookie-20261206 에서' } });
  // 12월 7일 편이 6일 편의 준비.json을 복사해 자료.주소와 원고에 같은 링크를 붙였다
  const 준비복사 = 편만들기(root, 'synkbrief_떡볶이_20261207', {
    준비: { 브랜드: 'synkbrief', 슬러그: 'cookie-20261206', 자료: { 주소: 'https://synk.im/brief/cookie-20261206' } },
    원고판: { caption: '순서는 synk.im/brief/cookie-20261206 에서' }, 자료: { ...좋은자료, 편이름: '떡볶이' },
  });
  const r = 자료링크점검(준비복사);
  assert.equal(r.상태, '문제', JSON.stringify(r));
  assert.ok(r.문제.every((x) => x.코드 === '링크불일치'));
  assert.ok(r.문제.some((x) => x.파일 === '게시/01-synkbrief-instagram/원고.json' && /20261206.*20261207/.test(x.내용)));
  assert.ok(r.문제.some((x) => x.파일 === '게시/준비.json'));
  const cli = spawnSync(process.execPath, [LIB, '--링크만', 준비복사, '--json'], { encoding: 'utf8' });
  assert.equal(cli.status, 1, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).상태, '문제');

  // 자료.json의 주소 · 편이름을 다른 편(날짜 없는 슬러그)에서 복사 — 다른 편이 쓰는 주소라 문제
  편만들기(root, 'synkbrief_회의록_20261109', { 원고판: { caption: '자료는 synk.im/brief/meeting/ 에 있어요' } });
  const 자료복사 = 편만들기(root, 'synkbrief_연말정리_20261207', { 원고: { caption: '정리는 synk.im/brief/meeting 에서' }, 자료: { ...좋은자료, 편이름: '회의록', 주소: 'https://synk.im/brief/meeting' } });
  const r2 = 자료링크점검(자료복사);
  assert.equal(r2.상태, '문제', JSON.stringify(r2));
  assert.ok(r2.문제.some((x) => x.파일 === '게시/원고.json' && /synkbrief_회의록_20261109/.test(x.내용)));
  assert.ok(r2.문제.some((x) => x.파일 === '게시/자료.json'), '자료.json의 주소도 본문 링크처럼 검사한다');

  // 이 편 날짜의 새 슬러그를 자료.json에 적으면 그대로 이 편 것으로 본다
  const 바른 = 편만들기(root, 'synkbrief_김장_20261207', { 원고: { caption: 'synk.im/brief/kimchi-20261207' }, 자료: { ...좋은자료, 편이름: '김장', 주소: 'https://synk.im/brief/kimchi-20261207' } });
  assert.equal(자료링크점검(바른).상태, '통과', JSON.stringify(자료링크점검(바른)));
});

test('빈 키워드DM 설정 · 다른 도메인 경로 안의 synk.im/brief — 도착지로 치지 않는다', (t) => {
  const root = 임시(t, '빈DM-');
  for (const [i, 설정] of [{}, [], { 활성: false }, { 단어: '' }, { 활성: false, 단어: '배경' }, { 단어: '끔' }].entries()) {
    const ep = 편만들기(root, `yuhobuilds_빈설정${i}_20261207`, { 준비: { 브랜드: 'yuhobuilds', 키워드DM: 설정 }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
    const r = 자료링크점검(ep, { 다른편: false });
    assert.equal(r.키워드DM있음, false, JSON.stringify(설정));
    assert.deepEqual(r.문제.map((x) => x.코드), ['도착지누락'], JSON.stringify(설정));
  }
  assert.equal(관문.키워드설정있음({ 키워드DM: { 단어: '배경' } }), true);
  assert.equal(관문.키워드설정있음({ 키워드DM: { 활성: true } }), true);
  assert.equal(관문.키워드설정있음({ 판: [{ keywordDm: ['3D'] }] }), true);

  const 남의길 = 편만들기(root, 'synkbrief_남의길_20261207', { 원고: { caption: '자료: https://example.com/synk.im/brief/남의길 · 또 https://evil.test/r?u=synk.im/brief/남의길 · notsynk.im/brief/남의길' }, 자료: 좋은자료 });
  const r = 자료링크점검(남의길, { 다른편: false });
  assert.deepEqual(r.찾은주소, [], JSON.stringify(r.찾은주소));
  assert.equal(r.상태, '문제');
  assert.deepEqual(r.문제.map((x) => x.코드), ['도착지누락']);
  // 진짜 호스트는 글머리 · 공백 · 따옴표 · 괄호 · https://(www.) 뒤에서 그대로 잡는다
  const 진짜 = 편만들기(root, 'synkbrief_진짜길_20261207', { 원고: { caption: '(https://www.synk.im/brief/진짜길) 「synk.im/prompts/#a」 https://m.blog.naver.com/synkshift/1' }, 자료: { ...좋은자료, 편이름: '진짜길' } });
  const r2 = 자료링크점검(진짜, { 다른편: false });
  assert.equal(r2.상태, '통과', JSON.stringify(r2));
  assert.deepEqual(r2.찾은주소.sort(), ['blog.naver.com/synkshift/1', 'synk.im/brief/진짜길', 'synk.im/prompts/#a'].sort());
});

test('CLI — --링크만은 문제면 끝 코드 1, 영상 모드는 재료 · 질문 · 링크 점검 파일을 만든다', (t) => {
  const root = 임시(t, '첫3초cli-');
  const ep = 편만들기(root, 'synkbrief_쿠키사진_20261204', { 원고판: { caption: 'synk.im/brief/cookie-20261130/' }, 자료: 좋은자료 });
  const only = spawnSync(process.execPath, [LIB, '--링크만', ep, '--json'], { encoding: 'utf8' });
  assert.equal(only.status, 1, only.stderr);
  assert.equal(JSON.parse(only.stdout).문제[0].코드, '링크불일치');

  const v = 영상만들기(path.join(ep, '최종.mp4'), [['black', 1], ['white', 2.5]]);
  const out = path.join(root, '밖');
  const r = spawnSync(process.execPath, [LIB, v, '--편', ep, '--브랜드', 'synkbrief', '--밖', out], { encoding: 'utf8' });
  assert.equal(r.status, 1, '링크 문제가 있으면 1');
  // --편을 주면 블라인드 재료는 <밖>/무음블라인드/, 자료링크_점검.json은 <밖>/(12-07 2차 교차 검수 P1)
  const 블라인드 = path.join(out, '무음블라인드');
  assert.deepEqual(fs.readdirSync(블라인드).sort(), ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_무음_질문.md', '첫3초_작은화면.jpg', '첫3초_진단.json'].sort());
  assert.ok(fs.existsSync(path.join(out, '자료링크_점검.json')));
  for (const f of ['첫3초_무음_질문.md', '첫3초_진단.json']) assert.ok(!fs.existsSync(path.join(out, f)), f);
  assert.match(r.stdout, /진단 수치/);
  const 사용법 = spawnSync(process.execPath, [LIB], { encoding: 'utf8' });
  assert.equal(사용법.status, 2);
});

// ---------------- 12-07 2차 교차 검수(GPT 6.2 R2) 회귀 ----------------

test('영상 트랙(2.75초)이 소리(3.0초)보다 짧은 MP4 — 실패하지 않고 클립 길이 안에서만 찍는다', (t) => {
  const dir = 임시(t);
  const v = path.join(dir, '짧은영상.mp4');
  const 그림 = path.join(dir, 'v.mp4'), 소리 = path.join(dir, 'a.m4a');
  for (const args of [
    ['-f', 'lavfi', '-i', 'color=c=red:s=180x320:r=24', '-frames:v', '66', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 그림],
    ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=3', '-c:a', 'aac', 소리],
    ['-i', 그림, '-i', 소리, '-map', '0:v', '-map', '1:a', '-c', 'copy', v],
  ]) {
    const g = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { encoding: 'utf8' });
    assert.equal(g.status, 0, g.stderr);
  }
  const info = 관문.probe(v);
  assert.ok(info.duration >= 2.95, `형식 길이 ${info.duration}`);
  assert.ok(Math.abs(info.videoDuration - 2.75) < 0.05, `영상 트랙 길이 ${info.videoDuration}`);
  const r = 무음첫3초만들기(v, path.join(dir, '밖'));
  assert.ok(r.끝 <= 2.8 && r.끝 >= 2.7, `끝 ${r.끝}`);
  assert.ok(r.클립길이 <= 2.8, `클립길이 ${r.클립길이}`);
  assert.deepEqual(r.시점.map((x) => x.초), [0, 0.5, 1, 1.5, 2, 2.5]);
  for (const f of ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg', '첫3초_진단.json']) assert.ok(fs.statSync(path.join(dir, '밖', f)).size > 0, f);
});

test('VFR 영상 — 0초 검정 한 장 뒤 4초에야 흰 프레임이 오는 영상에서 3초 이후(흰) 프레임이 시트 · 진단에 새지 않는다', (t) => {
  const dir = 임시(t);
  const 검정 = path.join(dir, 'k.png'), 흰 = path.join(dir, 'w.png');
  for (const [f, c] of [[검정, 'black'], [흰, 'white']]) {
    const g = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=${c}:s=180x320`, '-frames:v', '1', f], { encoding: 'utf8' });
    assert.equal(g.status, 0, g.stderr);
  }
  const 목록 = path.join(dir, '목록.txt');
  fs.writeFileSync(목록, `file '${검정.replace(/\\/g, '/')}'\nduration 4\nfile '${흰.replace(/\\/g, '/')}'\nduration 2\nfile '${흰.replace(/\\/g, '/')}'\n`);
  const v = path.join(dir, 'vfr.mp4');
  const g = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', 목록, '-fps_mode', 'vfr', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', v], { encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const n = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', v], { encoding: 'utf8' });
  assert.ok(Number(n.stdout) <= 4, `드문 프레임 VFR이어야 한다(${n.stdout.trim()}장)`);
  const r = 무음첫3초만들기(v, path.join(dir, '밖'));
  assert.equal(r.시점.length, 7);
  for (const x of r.시점) assert.ok(x.밝기 < 20, `${x.초}초가 ${x.밝기} — 4초 흰 프레임이 새었다`);
  assert.ok(r.변화0_3 < 0.01, `변화0_3 ${r.변화0_3}`);
  // 시트 그림도 검정 칸뿐이다 — 작은 시트를 회색조로 줄여 가장 밝은 화소를 본다(칸 사이 흰 여백은 padding이라 칸 안만 본다)
  const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', path.join(dir, '밖', '첫3초_작은화면.jpg'), '-vf', 'crop=180:320:0:0,format=gray', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 1 << 24 });
  const buf = Buffer.from(raw.stdout);
  let sum = 0; for (const x of buf) sum += x;
  assert.ok(buf.length > 0 && sum / buf.length < 30, `작은 시트 첫 칸 평균 밝기 ${sum / buf.length}`);
});

test('블라인드 진단 — 영상 칸은 파일 이름 길이 · 내용과 상관없이 늘 「영상.mp4」(3글자 편 제목 눈사람.mp4도)', (t) => {
  const dir = 임시(t);
  for (const 이름 of ['눈사람.mp4', '최종.mp4', 'a.mp4', 'synkbrief_긴편이름_20261207.mp4']) {
    const v = 영상만들기(path.join(dir, 이름), [['black', 1], ['white', 1]]);
    const out = path.join(dir, `밖-${이름}`);
    무음첫3초만들기(v, out);
    const 글 = fs.readFileSync(path.join(out, '첫3초_진단.json'), 'utf8');
    assert.equal(JSON.parse(글).영상, '영상.mp4', 이름);
    if (이름 !== 'a.mp4') assert.ok(!글.includes(path.basename(이름, '.mp4')), `${이름}이 진단에 새었다`);
  }
  assert.equal(관문.중립영상이름, '영상.mp4');
});

test('같은 제목의 지난 편이 쓰던 날짜 없는 주소 — 이 편 이름과 같아도 링크불일치, 날짜 든 주소 · 같은 날 편 · 고유 별칭은 통과', (t) => {
  const root = 임시(t, '별칭-');
  편만들기(root, 'synkbrief_이번편_20261206', { 원고: { caption: '정리는 synk.im/brief/이번편 에서' }, 자료: { ...좋은자료, 편이름: '이번편' } });
  const 복사 = 편만들기(root, 'synkbrief_이번편_20261207', { 원고: { caption: '정리는 synk.im/brief/이번편 에서' }, 자료: { ...좋은자료, 편이름: '이번편' } });
  const r = 자료링크점검(복사);
  assert.equal(r.상태, '문제', JSON.stringify(r));
  assert.deepEqual(r.문제.map((x) => x.코드), ['링크불일치']);
  assert.match(r.문제[0].내용, /synkbrief_이번편_20261206/);
  // 이 편 날짜가 든 주소 · 이 편 폴더 이름 그대로인 주소는 통과
  const 날짜든 = 편만들기(root, 'synkbrief_이번편_20261208', { 원고: { caption: 'synk.im/brief/이번편-20261208 · synk.im/brief/synkbrief_이번편_20261208' }, 자료: { ...좋은자료, 편이름: '이번편' } });
  assert.deepEqual(자료링크점검(날짜든).문제, [], JSON.stringify(자료링크점검(날짜든)));
  // 같은 날짜의 다른 편(언어 판 등)이 같은 별칭을 쓰는 것은 정상
  const 같은날root = 임시(t, '별칭같은날-');
  편만들기(같은날root, 'synkbrief_이번편_en_20261207', { 원고: { caption: 'synk.im/brief/이번편' } });
  const 같은날 = 편만들기(같은날root, 'synkbrief_이번편_20261207', { 원고: { caption: 'synk.im/brief/이번편' }, 자료: { ...좋은자료, 편이름: '이번편' } });
  assert.equal(자료링크점검(같은날).상태, '통과', JSON.stringify(자료링크점검(같은날)));
  // 아직 아무 형제도 쓰지 않은 고유 별칭은 통과
  const 고유 = 편만들기(root, 'synkbrief_새편_20261207', { 원고: { caption: 'synk.im/brief/새편' }, 자료: { ...좋은자료, 편이름: '새편' } });
  assert.equal(자료링크점검(고유).상태, '통과');
});

test('형제 편의 자료.json에만 적힌 주소 · 슬러그도 「다른 편이 쓰는 주소」로 잡는다(주소 · url · 슬러그 · slug)', (t) => {
  const root = 임시(t, '형제자료-');
  편만들기(root, 'synkbrief_첫째_20261201', { 자료: { ...좋은자료, 편이름: '첫째', 주소: 'https://synk.im/brief/alpha' } });
  편만들기(root, 'synkbrief_둘째_20261202', { 자료: { ...좋은자료, 편이름: '둘째', url: 'synk.im/brief/beta' } });
  편만들기(root, 'synkbrief_셋째_20261203', { 자료: { ...좋은자료, 편이름: '셋째', 슬러그: 'gamma' } });
  편만들기(root, 'synkbrief_넷째_20261204', { 자료: { ...좋은자료, 편이름: '넷째', slug: 'delta' } });
  for (const [슬러그, 주인] of [['alpha', '첫째'], ['beta', '둘째'], ['gamma', '셋째'], ['delta', '넷째']]) {
    const ep = 편만들기(root, `synkbrief_복사${슬러그}_20261207`, { 원고: { caption: `자료는 synk.im/brief/${슬러그} 에서` }, 자료: { ...좋은자료, 편이름: `복사${슬러그}` } });
    const r = 자료링크점검(ep);
    assert.equal(r.상태, '문제', `${슬러그} ${JSON.stringify(r)}`);
    assert.match(r.문제[0].내용, new RegExp(`synkbrief_${주인}_2026120\\d`));
  }
});

test('키워드DM 「off」 같은 꺼짐 값과 다른 호스트 주소의 쿼리 안 synk.im/brief는 도착지가 아니다', (t) => {
  const root = 임시(t, '꺼짐-');
  for (const [i, 값] of ['off', 'OFF', 'no', '0', '사용안함', '안함', '끔', 'false', '없음'].entries()) {
    const ep = 편만들기(root, `yuhobuilds_꺼짐${i}_20261207`, { 준비: { 브랜드: 'yuhobuilds', 키워드DM: 값 }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
    const r = 자료링크점검(ep, { 다른편: false });
    assert.equal(r.키워드DM있음, false, 값);
    assert.deepEqual(r.문제.map((x) => x.코드), ['도착지누락'], 값);
  }
  assert.equal(관문.키워드설정있음({ 키워드DM: { 활성: 'off', 단어: '배경' } }), false);
  assert.equal(관문.끈값.test('사용안함'), true);
  const 쿼리 = 편만들기(root, 'synkbrief_쿼리_20261207', { 원고: { caption: '자료: https://example.com/?next=(synk.im/brief/이번편) 그리고 https://synk.im.evil.test/brief/x · https://synk.im/briefing/y' }, 자료: { ...좋은자료, 편이름: '쿼리' } });
  const r = 자료링크점검(쿼리, { 다른편: false });
  assert.deepEqual(r.찾은주소, [], JSON.stringify(r.찾은주소));
  assert.deepEqual(r.문제.map((x) => x.코드), ['도착지누락']);
  // 진짜 주소는 호스트를 풀어 그대로 잡는다 — 퍼센트 인코딩 · 끝 문장부호 · 스킴 없는 맨 주소 · 한글 조사
  const 진짜 = 관문.주소찾기('https://synk.im/brief/%EC%95%84%EC%9D%B4, synk.im/prompts/#a. blog.naver.com/shiftclass/2에서 (synk.im/brief에서)');
  assert.deepEqual(진짜.map((a) => [a.갈래, a.본, a.슬러그]), [
    ['brief', 'synk.im/brief/%EC%95%84%EC%9D%B4', '아이'],
    ['prompts', 'synk.im/prompts/#a', ''],
    ['blog', 'blog.naver.com/shiftclass/2에서', ''],
    ['brief', 'synk.im/brief', ''],
  ]);
});

// ---------------- 12-07 3차 교차 검수 회귀 ----------------

test('블라인드폴더준비 — 이 도구가 만든 다섯 파일만 지우고 심사기록.md 같은 사용자 파일 · 하위 폴더는 남긴다', (t) => {
  const out = 임시(t, '블라인드보호-');
  const dir = path.join(out, '무음블라인드');
  fs.mkdirSync(path.join(dir, '내자료'), { recursive: true });
  const 재료 = ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg', '첫3초_무음_질문.md', '첫3초_진단.json'];
  for (const x of 재료) fs.writeFileSync(path.join(dir, x), '옛 재료');
  fs.writeFileSync(path.join(dir, '심사기록.md'), '사람이 쓴 심사 기록');
  fs.writeFileSync(path.join(dir, '내자료', '메모.txt'), '메모');
  assert.equal(관문.블라인드폴더준비(out), dir);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['내자료', '심사기록.md'].sort());
  assert.equal(fs.readFileSync(path.join(dir, '심사기록.md'), 'utf8'), '사람이 쓴 심사 기록');
  assert.equal(fs.readFileSync(path.join(dir, '내자료', '메모.txt'), 'utf8'), '메모');
  // 폴더가 없을 때는 새로 만든다
  const 새밖 = path.join(out, '새밖');
  assert.ok(fs.statSync(관문.블라인드폴더준비(새밖)).isDirectory());
});

test('무음 클립 — 원본 MP4의 title · comment 태그가 첫3초_무음.mp4에 옮겨지지 않는다', (t) => {
  assert.ok(ffmpeg있음, 'ffmpeg · ffprobe가 있어야 한다');
  const dir = 임시(t);
  const 바탕 = 영상만들기(path.join(dir, '바탕.mp4'), [['black', 1], ['white', 2.5]]);
  const v = path.join(dir, '태그.mp4');
  const g = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', 바탕, '-c', 'copy', '-metadata', 'title=synkbrief_비밀편이름_20261207', '-metadata', 'comment=정답은 고양이', v], { encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const 태그 = (file) => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', file], { encoding: 'utf8' }).stdout);
  assert.match(JSON.stringify(태그(v)), /비밀편이름/, '원본에는 태그가 있다');
  const out = path.join(dir, '밖');
  무음첫3초만들기(v, out);
  const 클립태그 = JSON.stringify(태그(path.join(out, '첫3초_무음.mp4')));
  assert.doesNotMatch(클립태그, /비밀편이름|고양이/, 클립태그);
  assert.doesNotMatch(클립태그, /"title"/i, 클립태그);
});

test('CLI — --편 없이도 블라인드 재료는 <밖>/무음블라인드/에 두고, --편을 넣었다 빼도 옛 점검 파일 · 사용자 파일과 섞이지 않는다', (t) => {
  assert.ok(ffmpeg있음, 'ffmpeg · ffprobe가 있어야 한다');
  const root = 임시(t, '첫3초cli2-');
  const ep = 편만들기(root, 'synkbrief_아이그림_20261207', { 원고: { caption: '자료는 synk.im/brief/아이그림 에서' }, 자료: 좋은자료 });
  const v = 영상만들기(path.join(root, '최종.mp4'), [['black', 1], ['white', 2.5]]);
  const out = path.join(root, '밖');
  const 재료 = ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_무음_질문.md', '첫3초_작은화면.jpg', '첫3초_진단.json'].sort();
  const 블라인드 = path.join(out, '무음블라인드');

  const 편있음 = spawnSync(process.execPath, [LIB, v, '--편', ep, '--밖', out], { encoding: 'utf8' });
  assert.equal(편있음.status, 0, 편있음.stderr + 편있음.stdout);
  fs.writeFileSync(path.join(블라인드, '심사기록.md'), '심사 기록');
  assert.deepEqual(fs.readdirSync(out).sort(), ['무음블라인드', '자료링크_점검.json'].sort());

  const 편없음 = spawnSync(process.execPath, [LIB, v, '--밖', out], { encoding: 'utf8' });
  assert.equal(편없음.status, 0, 편없음.stderr);
  assert.match(편없음.stdout, /무음블라인드/);
  // 블라인드 폴더에는 재료 다섯과 사용자 파일만 — 옛 자료링크_점검.json은 바깥에 남아 섞이지 않는다
  assert.deepEqual(fs.readdirSync(블라인드).sort(), [...재료, '심사기록.md'].sort());
  assert.equal(fs.readFileSync(path.join(블라인드, '심사기록.md'), 'utf8'), '심사 기록');
  for (const x of 재료) assert.ok(!fs.existsSync(path.join(out, x)), `${x}가 <밖>/에 바로 생겼다`);

  // 처음부터 --편 없이 돌린 새 폴더도 같은 자리
  const out2 = path.join(root, '밖2');
  const 처음 = spawnSync(process.execPath, [LIB, v, '--밖', out2], { encoding: 'utf8' });
  assert.equal(처음.status, 0, 처음.stderr);
  assert.deepEqual(fs.readdirSync(out2), ['무음블라인드']);
  assert.deepEqual(fs.readdirSync(path.join(out2, '무음블라인드')).sort(), 재료);
});

test('준비.json에서 꺼진 키워드DM 묶음 안의 「댓글키워드」 글은 키워드 DM으로 잡지 않는다', (t) => {
  const root = 임시(t, '꺼진DM-');
  const 꺼짐 = 편만들기(root, 'yuhobuilds_꺼진묶음_20261207', { 준비: { 브랜드: 'yuhobuilds', 키워드DM: { 활성: false, 댓글키워드: '자료' } }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
  const r = 자료링크점검(꺼짐, { 다른편: false });
  assert.equal(r.키워드DM있음, false, JSON.stringify(r));
  assert.deepEqual(r.문제.map((x) => x.코드), ['도착지누락']);
  // 판 안에 깊이 들어 있어도 마찬가지
  const 깊이 = 편만들기(root, 'yuhobuilds_깊은묶음_20261207', { 준비: { 판: [{ 계정: 'instagram', keywordDm: { enabled: 'off', 댓글키워드: '자료' } }] }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
  assert.equal(자료링크점검(깊이, { 다른편: false }).키워드DM있음, false);
  // 켠 설정은 그대로 인정한다
  const 켬 = 편만들기(root, 'yuhobuilds_켠묶음_20261207', { 준비: { 키워드DM: { 활성: true, 댓글키워드: '자료' } }, 자료: { ...좋은자료, 채널: 'yuhobuilds' } });
  const r3 = 자료링크점검(켬, { 다른편: false });
  assert.equal(r3.키워드DM있음, true);
  assert.ok(!r3.문제.some((x) => x.코드 === '도착지누락'), JSON.stringify(r3));
});

test('전체 주소 — 쿼리 안 괄호 · 다른 전체 주소까지 한 덩어리로 풀고, 끝의 짝 없는 괄호 · 문장부호만 벗긴다', () => {
  assert.deepEqual(관문.주소찾기('자료: https://example.com/?note=(자료)&next=https://synk.im/brief/이번편'), []);
  assert.deepEqual(관문.주소찾기('https://example.com/a)b?next=https://synk.im/brief/이번편 끝'), []);
  const 괄호 = 관문.주소찾기('(https://www.synk.im/brief/진짜길). 그리고 https://synk.im/brief/x_(1)?a=1, 끝');
  assert.deepEqual(괄호.map((a) => [a.원문, a.슬러그]), [
    ['https://www.synk.im/brief/진짜길', '진짜길'],
    ['https://synk.im/brief/x_(1)?a=1', 'x_(1)'],
  ]);
});

test('brief 슬러그는 new URL()이 정규화한 경로에서 뽑는다 — /이번편/../지난편_20261206은 지난편 주소다', (t) => {
  const [a] = 관문.주소찾기('https://synk.im/brief/이번편/../지난편_20261206');
  assert.equal(a.갈래, 'brief');
  assert.equal(a.슬러그, '지난편_20261206');
  assert.equal(관문.주소찾기('https://synk.im/brief/./이번편/%2E%2E/저번편?x=1#y')[0].슬러그, '저번편');
  const root = 임시(t, '점점-');
  const ep = 편만들기(root, 'synkbrief_이번편_20261207', { 원고: { caption: '자료: https://synk.im/brief/이번편/../지난편_20261206' }, 자료: { ...좋은자료, 편이름: '이번편' } });
  const r = 자료링크점검(ep, { 다른편: false });
  assert.equal(r.상태, '문제', JSON.stringify(r));
  assert.deepEqual(r.문제.map((x) => x.코드), ['링크불일치']);
  assert.match(r.문제[0].내용, /지난편_20261206/);
});

test('별칭 겹침 — 모델12345678 같은 임의의 8자리 숫자는 날짜로 보지 않아 지난 편이 쓰던 주소면 링크불일치', (t) => {
  const root = 임시(t, '여덟자리-');
  편만들기(root, 'synkbrief_모델12345678_20261206', { 원고: { caption: 'synk.im/brief/모델12345678' }, 자료: { ...좋은자료, 편이름: '모델12345678' } });
  const 복사 = 편만들기(root, 'synkbrief_모델12345678_20261207', { 원고: { caption: 'synk.im/brief/모델12345678' }, 자료: { ...좋은자료, 편이름: '모델12345678' } });
  const r = 자료링크점검(복사);
  assert.equal(r.상태, '문제', JSON.stringify(r));
  assert.deepEqual(r.문제.map((x) => x.코드), ['링크불일치']);
  assert.match(r.문제[0].내용, /synkbrief_모델12345678_20261206/);
  // 실제 연월일이 든 별칭은 날짜 든 주소로 보고 통과
  const 날짜든 = 편만들기(root, 'synkbrief_모델_20261208', { 원고: { caption: 'synk.im/brief/모델-20261208' }, 자료: { ...좋은자료, 편이름: '모델' } });
  assert.deepEqual(자료링크점검(날짜든).문제, [], JSON.stringify(자료링크점검(날짜든)));
});
