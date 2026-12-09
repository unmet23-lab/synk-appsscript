// 자막 · 화면 글 검사(tools/자막검사.py) — 렌더 앞에서 잡아야 하는 것들.
// 왜 있나: 11-13 서울로 애니에서 자막을 세 번 렌더(11분씩)한 뒤에야 ① 강조가 조사 · 어미 앞에서 끊긴 것(맥락 없는 시험관 둘이 따로 「노래방 자막」이라 했다)
//   ② 가장 긴 줄이 한쪽으로 쏠린 것 ③ 실제 화면(640×120 LED)에서 몇 화소인지 재지 않은 것을 알았다. 모두 글자 그림 단계에서 걸린다.
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 도구 = path.join(__dirname, '..', 'tools', '자막검사.py');
const 파이썬 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'print(1)'], { encoding: 'utf8' }).status === 0;

const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), 'synk-자막검사-'));
function 돌리기(글들, 더 = []) {
  const dir = 임시();
  const p = path.join(dir, '자막글.json');
  fs.writeFileSync(p, JSON.stringify(Array.isArray(글들) ? 글들 : 글들), 'utf8');
  const r = spawnSync('python', ['-I', '-X', 'utf8', 도구, p, '--json', ...더], { encoding: 'utf8' });
  assert.ok(r.stdout, r.stderr);
  return { ...JSON.parse(r.stdout), 끝코드: r.status, dir };
}
const 등급 = (항목, 화면) => 항목.filter((x) => x.화면 === String(화면)).map((x) => x.등급);

test('강조는 어절 경계에서만 — 조사 · 어미 앞에서 끊기면 걸림, 통째로 묶으면 통과(점검표 61)', { skip: !파이썬 && '파이썬 없음' }, () => {
  // 11-13 서울로 실제 자막 — 왼쪽이 고치기 전, 오른쪽이 고친 판
  const 나쁨 = ['이번엔, <i>누구나 걷는 길</i>로', '이 다리는 다 <i>기억</i>하고 있을 거야', '그해 <i>크리스마스</i>에', '너도 이 <i>이야기</i>를 들려주렴', '<i>스무 살</i>이었어'];
  const 좋음 = ['이번엔, <i>누구나 걷는 길로</i>', '이 다리는 다 <i>기억하고</i> 있을 거야', '그해 <i>크리스마스에</i>', '너도 이 <i>이야기를</i> 들려주렴', '얘야, <i>옛날이야기</i> 하나 해 줄까?'];
  const a = 돌리기(나쁨);
  assert.equal(a.걸림, 5, JSON.stringify(a.항목));
  assert.ok(a.항목.filter((x) => x.등급 === '걸림').every((x) => x.글.includes('어절 중간')), JSON.stringify(a.항목));
  assert.equal(a.끝코드, 1);
  const b = 돌리기(좋음);
  assert.equal(b.걸림, 0, JSON.stringify(b.항목));
  // 끝코드는 보지 않는다 — 이 시험은 어절 경계만 맡고, 갈래 · 무늬 「확인」은 아래 규칙 시험이 본다
});

test('강조가 어절 중간에서 시작해도 걸림 · 본문에 없는 강조도 걸림', { skip: !파이썬 && '파이썬 없음' }, () => {
  const r = 돌리기(['할머니<i>도 그해</i>', '<i>없는말</i>이 여기 있다'.replace('<i>없는말</i>', '여기')]);
  assert.deepEqual(등급(r.항목, 1), ['걸림']);
  assert.ok(r.항목[0].글.includes('어절 중간에서 시작'));
});

test('강조를 고르는 규칙 — 장면 글이 말한 연도를 또 칠하면 걸림, 갈래가 섞이면 확인, 한 갈래면 통과(점검표 61)', { skip: !파이썬 && '파이썬 없음' }, () => {
  // 11-14 유호님 「흰색으로 통일」 — 어절 경계를 맞춘 뒤에도 맥락 없는 맹검 둘이 따로 「노래방 자막처럼 읽힌다」고 했다.
  //   까닭은 끊김이 아니라 칠하는 규칙이었다: 때(1970년 여름에) · 사람(할머니도) · 주제(누구나 걷는 길로)를 한 색으로 섞었고,
  //   연도 셋은 장면 안 현수막이 이미 다른 색으로 말하고 있었다. 아홉 줄 모두에 색이 있어 강조가 무늬가 됐다.
  const 장면 = ['--장면글', '1970 처음 열린 찻길;2015 차가 멈춘 날'];
  const 섞임 = 돌리기(['<i>1970년 여름에,</i> 이 다리가 처음 생겼지', '<i>할머니도</i> 그해', '이번엔, <i>누구나 걷는 길로</i>'], 장면);
  assert.ok(섞임.항목.some((x) => x.등급 === '걸림' && x.글.includes('또 칠했다')), '장면 글이 말한 연도를 자막에서 또 칠하면 걸림');
  assert.ok(섞임.항목.some((x) => x.등급 === '확인' && x.글.includes('갈래가 섞였다')), '때 · 사람 · 주제를 섞으면 확인');
  // 한 갈래(주제)로만 칠하고 장면 글과 겹치지 않으면 깨끗하다
  const 한갈래 = 돌리기(['얘야, <i>옛날이야기</i> 하나 해 줄까?', '이번엔, <i>누구나 걷는 길로</i>', '너도 이 <i>이야기를</i> 들려주렴', '그해 크리스마스에', '밤이 가면, 다리에는 또 아침이 온단다', '그러면 또 누군가'], 장면);
  assert.equal(한갈래.걸림, 0, JSON.stringify(한갈래.항목));
  assert.ok(!한갈래.항목.some((x) => x.글.includes('갈래가 섞였다')), '한 갈래면 갈래 지적 없음');
  assert.ok(!한갈래.항목.some((x) => x.글.includes('무늬가')), '절반 아래로 칠하면 무늬 지적 없음');
  // 줄마다 칠하면 강조가 아니라 무늬
  const 무늬 = 돌리기(['<i>하나</i>인 줄', '<i>둘</i>인 줄', '<i>셋</i>인 줄']);
  assert.ok(무늬.항목.some((x) => x.글.includes('무늬가')), '절반 넘게 칠하면 확인');
});

test('마침표는 확인 · 겹친 빈칸은 걸림(점검표 6)', { skip: !파이썬 && '파이썬 없음' }, () => {
  const r = 돌리기(['저 바닷가.', '두  칸 빈칸', '깨끗한 줄']);
  assert.deepEqual(등급(r.항목, 1), ['확인']);
  assert.deepEqual(등급(r.항목, 2), ['걸림']);
  assert.deepEqual(등급(r.항목, 3), []);
});

test('장면 안 글(현수막)과 자막이 같은 연도를 함께 말하면 확인', { skip: !파이썬 && '파이썬 없음' }, () => {
  // 11-13 두 시험관이 따로 짚었다 — 「2015 차가 멈춘 날」 현수막 아래 「2015년 겨울…」 자막이 6초 동안 함께 떴다
  const r = 돌리기(['2015년 겨울, 다리는 마지막 차를 보냈어', '텅 빈 다리에, 눈이 소복소복 내렸지'], ['--장면글', '2015 차가 멈춘 날;2017 걷는 길이 된 날']);
  assert.deepEqual(등급(r.항목, 1), ['확인']);
  assert.deepEqual(등급(r.항목, 2), []);
  assert.equal(r.끝코드, 2, '걸림 없이 확인만 있으면 끝코드 2 — 통과로 치지 않는다');
});

test('규정 글자 크기(pt)에 못 미치면 걸림', { skip: !파이썬 && '파이썬 없음' }, () => {
  // 서울로미디어캔버스 공고: 「영상에 글자 사용 시 서울서체 70pt 이상」 → 70pt = 93.3px
  assert.equal(돌리기(['한 줄'], ['--크기', '90', '--pt', '70']).걸림, 1);
  assert.equal(돌리기(['한 줄'], ['--크기', '108', '--pt', '70']).걸림, 0);
});

test('구운 PNG — 글자가 가운데가 아니면 걸림, 실제 화면 화소에서 너무 작아도 걸림', { skip: !파이썬 && '파이썬 없음' }, () => {
  const dir = 임시();
  const 그림 = path.join(dir, '글자');
  const 만들기 = `
import sys
from PIL import Image, ImageDraw
root = sys.argv[1]
import os
for name, (x0, x1), h in [("S01_1", (900, 1100), 108), ("S02_1", (1400, 1900), 108), ("S03_1", (960, 1040), 20)]:
    d = os.path.join(root, name); os.makedirs(d, exist_ok=True)
    for i in (1, 2, 3):
        im = Image.new("RGBA", (2000, 550), (0, 0, 0, 0))
        ImageDraw.Draw(im).rectangle((x0, 300, x1, 300 + h), fill=(255, 243, 220, 255))
        im.save(os.path.join(d, f"{i:04d}.png"))
`;
  const mk = spawnSync('python', ['-I', '-X', 'utf8', '-c', 만들기, 그림], { encoding: 'utf8' });
  assert.equal(mk.status, 0, mk.stderr);
  const p = path.join(dir, '자막글.json');
  fs.writeFileSync(p, JSON.stringify({ 줄: { 1: { 화면: ['가운데'] }, 2: { 화면: ['오른쪽으로 쏠린 줄'] }, 3: { 화면: ['아주 작은 글'] } } }), 'utf8');
  const r = spawnSync('python', ['-I', '-X', 'utf8', 도구, p, '--json', '--그림', 그림, '--화면', '640x120'], { encoding: 'utf8' });
  const o = JSON.parse(r.stdout);
  assert.deepEqual(등급(o.항목, '1_1'), [], '가운데 있는 글자는 통과');
  assert.ok(등급(o.항목, '2_1').includes('걸림'), '한쪽으로 쏠린 글자는 걸림');
  assert.ok(o.항목.find((x) => x.화면 === '2_1').글.includes('가운데'));
  assert.ok(등급(o.항목, '3_1').includes('걸림'), '실제 화면에서 너무 작은 글자는 걸림');
  assert.ok(o.항목.find((x) => x.화면 === '3_1').글.includes('640×120'));
});

test('--단색 기준에서는 강조 태그 · SRT/ASS/CSS 색·노래방 태그를 차단하고 --강조예외·흰색·비색상 WebVTT 클래스는 통과한다(점검표 61 · GA22 · GA23 · GB26~GB29)', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 강조있음 = 돌리기(['아침 햇살 번지는 <i>우리 동네</i> 골목길', '작은 정성 모아 만든 <i>따뜻한 하루</i>'], ['--단색']);
  assert.equal(강조있음.걸림, 1, JSON.stringify(강조있음.항목));
  assert.equal(강조있음.끝코드, 1);
  assert.ok(강조있음.항목.some((x) => x.등급 === '걸림' && x.글.includes('노래방')));

  // GA22 · GA19 · CA7 · GB26: <font color="#FFFF00"> · ASS {\c&H00FFFF&} · <c.yellow> · style="color:#FFD700" · ASS 노래방 {\k30} 모두 차단
  const 색태그 = 돌리기([
    '우리 <font color="#FFFF00">동네</font> 골목길',
    '작은 정성 {\\c&H00FFFF&}따뜻한 하루',
    '<c.yellow>함께</c> 걷는 골목길',
    '<span style="color:#FFD700">따뜻한</span> 햇살',
    '{\\k30}노래방 효과',
  ], ['--단색']);
  assert.equal(색태그.걸림, 1, JSON.stringify(색태그.항목));
  assert.equal(색태그.끝코드, 1);
  assert.ok(색태그.항목.some((x) => x.등급 === '걸림' && x.글.includes('5화면')));

  // CA7 · GB28 · GB29 · B8: 흰색 font, 비색상 화자 <c.speaker>는 통과, </c> 제거로 마침표 확인 유지, 중첩 <i><font> 예외 통과
  const 허용 = 돌리기([
    '<font color="#FFFFFF">깨끗한 흰색 줄</font>',
    '<c.speaker>화자 구분 줄</c>',
  ], ['--단색']);
  assert.equal(허용.걸림, 0, JSON.stringify(허용.항목));

  const 예외검증 = 돌리기([
    '<i><font color="#FFFF00">특별한</font></i> 한 줄',
    '<c.yellow>마침표가</c> 남는 줄.',
  ], ['--단색', '--강조예외', '1,2']);
  assert.equal(예외검증.걸림, 0, JSON.stringify(예외검증.항목));
  assert.ok(예외검증.항목.some((x) => x.등급 === '확인' && x.글.includes('마침표')), `GB29 </c> 제거 뒤 마침표 확인 누락: ${JSON.stringify(예외검증.항목)}`);
  // GA6 · B3 · GB14 · GB15: 예외 화면의 다어절 통강조 차단, 대문자 <I> · 따옴표 없는 style=color:yellow 차단, 본문 리터럴 style= 오탐 방지
  const 다어절예외 = 돌리기(['<c.yellow>문장 전체를 노랗게</c>'], ['--단색', '--강조예외', '1']);
  assert.equal(다어절예외.걸림, 1, `GA6 예외 화면 다어절 통강조 차단 누락: ${JSON.stringify(다어절예외.항목)}`);
  const 대소태그 = 돌리기(['<I>대문자강조</I>', '<span style=color:yellow>따옴없음</span>', '{\\c&h00ffff&}소문자ASS'], ['--단색']);
  assert.ok(대소태그.걸림 >= 1, `B3/GB14/GB15 <I>·style=color:yellow·소문자 ASS 차단 누락: ${JSON.stringify(대소태그.항목)}`);
  const 본문설명 = 돌리기(['style="color:yellow"을 입력해'], ['--단색']);
  assert.equal(본문설명.걸림, 0, `GB14 태그 밖 style 설명 오탐: ${JSON.stringify(본문설명.항목)}`);

  // GA23 · GA14: --강조예외 1은 승인된 1번 줄만 예외 허용하고 2번 줄 미승인 강조만 정확히 차단
  const 예외부분 = 돌리기(['승인된 <font color="#FFFF00">특별한</font> 한 줄', '미승인 <font color="#FFFF00">노란</font> 줄'], ['--단색', '--강조예외', '1']);
  assert.equal(예외부분.걸림, 1, JSON.stringify(예외부분.항목));
  assert.equal(예외부분.항목.find((x) => x.등급 === '걸림').화면, '2', `GA14 1번 면제·2번만 걸림이어야 함: ${JSON.stringify(예외부분.항목)}`);
  assert.ok(예외부분.항목.find((x) => x.등급 === '걸림').글.includes('1화면'), JSON.stringify(예외부분.항목));

  // B6 · CB2 · GB24: 공백 포함 흰색/미색(#FFFFF0), CSS background-color, ASS 흰색(\c/\1c) 및 외곽선·그림자(\3c/\4c) 정상 통과
  const 흰색확장 = 돌리기([
    '<span style="color: white">공백 흰색</span>',
    '<span style="background-color: black; color: #FFFFF0">미색과 배경</span>',
    '<font color= "white">공백 속성 흰색</font>',
    '<font color="#FFFFF0">미색 폰트</font>',
    '{\\1c&HFFFFFF&\\3c&H000000&\\4c&H000000&}외곽선 흰색 ASS',
  ], ['--단색']);
  assert.equal(흰색확장.걸림, 0, `B6/CB2/GB24 흰색·미색·테두리 오탐: ${JSON.stringify(흰색확장.항목)}`);

  // B6 · GB25: WebVTT 다중 클래스(<c.actor.yellow> · <c.bold.yellow>) 및 커스텀 강조(<c.point> · <c.노랑>) 차단
  const 다중클래스 = 돌리기([
    '<c.actor.yellow>화자와 노랑</c>',
    '<c.bold.yellow>굵은 노랑</c>',
    '<c.point>핵심 포인트</c>',
    '<c.노랑>한글 노랑</c>',
  ], ['--단색']);
  assert.equal(다중클래스.걸림, 1, JSON.stringify(다중클래스.항목));
  assert.ok(다중클래스.항목.some((x) => x.등급 === '걸림' && x.글.includes('4화면')), `B6/GB25 다중·커스텀 클래스 누락: ${JSON.stringify(다중클래스.항목)}`);

  // B7: 빈 강조 태그(<i></i> · <i>{\an8}</i>) 오탐 방지 + 중첩 태그 속성 숫자(id="c2025")로 갈래 오분류 방지
  const 빈태그 = 돌리기(['<i></i>깨끗한 한 줄', '<i>{\\an8}</i>또 한 줄'], ['--단색']);
  assert.equal(빈태그.걸림, 0, `B7 빈 <i> 태그 오탐: ${JSON.stringify(빈태그.항목)}`);
  const 속성숫자 = 돌리기(['<i><span id="c2025">우리</span></i> 마을', '<i>아이</i> 웃음']);
  assert.ok(!속성숫자.항목.some((x) => x.글.includes('갈래가 섞였다')), `B7 속성 숫자 c2025 갈래 오분류: ${JSON.stringify(속성숫자.항목)}`);

  // GB23 · Fable r4 P1 #3 & #4 · A3 · GB3: --자막시각 SRT 단색 검사, 원고 줄 번호와 SRT 큐 번호 1:1 매칭(중복 후렴 확산 방지), WebVTT 허용목록 외 <c.lyricA> 차단
  const customCls = 돌리기(['<c.lyricA>커스텀 클래스</c>'], ['--단색']);
  assert.equal(customCls.걸림, 1, `Fable r4 P1 #4 <c.lyricA> 차단 누락: ${JSON.stringify(customCls.항목)}`);
  const srtDir = 임시();
  const txtP = path.join(srtDir, '원고.txt');
  const srtP = path.join(srtDir, '최종.srt');
  fs.writeFileSync(txtP, '첫째\n\n<i>둘째</i>\n둘째\n', 'utf8');
  fs.writeFileSync(srtP, '1\n00:00:00,000 --> 00:00:01,000\n첫째\n\n2\n00:00:01,000 --> 00:00:02,000\n<font color="yellow">둘째</font>\n\n3\n00:00:02,000 --> 00:00:03,000\n<font color="yellow">둘째</font>\n', 'utf8');
  const rSrt = spawnSync('python', ['-I', '-X', 'utf8', 도구, txtP, '--자막시각', srtP, '--단색', '--강조예외', '3', '--json'], { encoding: 'utf8' });
  assert.equal(rSrt.status, 1, rSrt.stdout + rSrt.stderr);
  const oSrt = JSON.parse(rSrt.stdout);
  assert.equal(oSrt.걸림, 1, `A3/GB3 원고 3번 줄(첫 둘째) 면제·중복 큐 3번(둘째 둘째)만 걸림 1건이어야 함: ${rSrt.stdout}`);
  const srtHits = oSrt.항목.filter((x) => x.등급 === '걸림' && x.글.includes('SRT'));
  assert.equal(srtHits.length, 1, `Fable r4 P1 #3 큐 3번만 차단이어야 함: ${rSrt.stdout}`);
  assert.ok(srtHits[0].화면.endsWith('3') && srtHits[0].글.includes('1화면'), `GB3/P1 #3 큐 3번만 걸림이어야 함: ${JSON.stringify(srtHits)}`);

  const 단색 = 돌리기(['아침 햇살 번지는 우리 동네 골목길', '작은 정성 모아 만든 따뜻한 하루'], ['--단색']);
  assert.equal(단색.걸림, 0, JSON.stringify(단색.항목));
  assert.equal(단색.끝코드, 0);
});
