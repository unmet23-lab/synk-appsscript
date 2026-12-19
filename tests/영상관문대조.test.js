'use strict';
// 영상 관문 대조(tools/영상관문대조.js, 2026-11-17) — 다시 검수 결과를 그 앞 결과 파일들의 사슬과 맞대어,
//   검수자가 옮겨 적은 지난 등급 · 번호 때문에 컷 판정이 틀어진 줄과, 열려 있던 P0 · P1이 확인 없이 사라진 자리를 찾는다.
//   워크플로(.claude/workflows/video-gate.js)가 파일을 못 읽어 생기는 틈을 막는 기계 검사다. 읽기만 한다.
//   11-17 두 편의 다시 검수 세 번(100줄)에서 실제로 나온 꼴을 임시 결과 파일로 다시 만들어 본다:
//   P2를 P1로 올려 적음(유스업 0422 F37) · P1을 P2로 낮춰 적음(유스업 0544 F6) · 지난 결과의 다시결과에서 온 지적을 「지난 」 없이 적음(0544) · 차이 없음(전북 0543).
//   그리고 GPT 검수가 짚은 길 셋: 옛 꼴 결과가 이어진 사슬 · 보고서에서만 바로잡은 뒤의 회차들 · 가벼운 「유지」.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 실행, 대조, 사슬읽기, 풀기, 직시청지문 } = require('../tools/영상관문대조.js');

const 지적 = (id, 컷, 등급, 상태, 고칠곳 = '영상만') => ({ id, 컷, 등급, 상태, 고칠곳, 무엇: `${id} 본 것`, 근거: [] });
// 고친 워크플로가 내는 다시결과 줄 꼴(「번호」 · 「컷판정에」가 있다)
const 다시본 = (지난, 컷, 등급, 상태, 덧 = {}) => ({
  번호: `지난 ${지난}`, 지난, 컷, 등급, 상태, 고칠곳: '영상만', 무엇: '본 것', 근거: [], 관점: '고친 컷 1',
  ...(상태 === '그대로' ? { 컷판정에: 등급 === 'P0' || 등급 === 'P1' ? '들어감' : '안 들어감' } : {}), ...덧,
});
// 11-17 전 워크플로가 내던 꼴(「번호」 · 「컷판정에」가 없다)
const 옛 = (지난, 컷, 등급, 상태) => ({ 지난, 컷, 등급, 상태, 고칠곳: '영상만', 무엇: '본 것', 근거: [], 관점: '고친 컷 1' });
const 컷들 = (...cs) => cs.map(cut => ({ cut }));

function 사슬() {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '영상관문대조-'));
  const 자리 = 이름 => path.join(폴더, 이름, '결과.json').split(path.sep).join('/');
  const 쓰기 = (이름, 앞, 내용) => {
    fs.mkdirSync(path.dirname(자리(이름)), { recursive: true });
    fs.writeFileSync(자리(이름), JSON.stringify({ 관문: '마감', 다시: !!앞, 앞결과: 앞 ? 자리(앞) : '', 지적: [], 다시결과: [], ...내용 }));
  };
  // 첫 관문
  쓰기('첫', '', { 지적: [지적('F1', 'C1', 'P1', '유지'), 지적('F2', 'C2', 'P2', '반박 안 함'), 지적('F3', 'C3', 'P1', '기각'), 지적('F4', 'C4', 'P1', '유지'), 지적('F5', 'C6', 'P1', '유지')] });
  // 둘째 관문(다시) — 첫 관문의 F1 · F5는 그대로, F4는 고쳐짐. 새 지적 F1(C5, P1 유지) · F2(C7, P2) · F3(C8, 기각)이 나왔다. 번호가 첫 관문과 겹친다
  쓰기('둘', '첫', { 컷별: 컷들('C1', 'C4', 'C5', 'C6', 'C7', 'C8'), 지적: [지적('F1', 'C5', 'P1', '유지'), 지적('F2', 'C7', 'P2', '반박 안 함'), 지적('F3', 'C8', 'P1', '기각')], 다시결과: [
    다시본('F1', 'C1', 'P1', '그대로'), 다시본('F4', 'C4', 'P1', '고쳐짐'), 다시본('F5', 'C6', 'P1', '그대로'),
  ] });
  return { 폴더, 자리, 쓰기, 치우기: () => fs.rmSync(폴더, { recursive: true, force: true }) };
}
// 둘째 관문에서 열린 것을 모두 맞게 다시 본 셋째 관문의 줄
const 다본것 = () => [다시본('F1', 'C5', 'P1', '그대로'), 다시본('지난 F1', 'C1', 'P1', '그대로'), 다시본('지난 F5', 'C6', 'P1', '그대로')];

test('차이가 없으면 끝 코드 0이고, 첫 관문 결과는 대조할 것이 없다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    쓰기('셋', '둘', { 컷별: 컷들('C1', 'C5', 'C6', 'C7'), 다시결과: [...다본것(), 다시본('F2', 'C7', 'P2', '그대로')] });
    const r = 실행([자리('셋')]);
    assert.equal(r.코드, 0, r.줄.join('\n'));
    assert.match(r.줄.join('\n'), /다시결과 4줄을 앞 결과 2개와 대조했다/);
    assert.match(r.줄.join('\n'), /컷 판정을 바꿀 차이는 없다/);
    const 첫 = 실행([자리('첫')]);
    assert.equal(첫.코드, 0);
    assert.match(첫.줄.join('\n'), /첫 관문 결과라/);
  } finally { 치우기(); }
});

test('낮춰 적혀 컷 판정에서 빠진 열린 P1은 「넣을 것」으로, 올려 적혀 반박 없이 들어간 것 · 기각했던 것은 「따져 볼 것」으로 알린다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    쓰기('셋', '둘', { 컷별: 컷들('C1', 'C4', 'C5', 'C6', 'C7', 'C8'), 다시결과: [
      다시본('F1', 'C5', 'P2', '그대로'), // 둘째 관문 F1은 P1 유지인데 P2로 낮춰 적었다 → 컷 판정에서 빠졌다
      다시본('지난 F5', 'C6', 'P2', '그대로'), // 첫 관문 F5(P1 유지)가 두 번 넘어오며 P2가 됐다 → 사슬을 거슬러 올라가 P1을 읽는다
      다시본('F2', 'C7', 'P1', '그대로'), // 둘째 관문 F2는 P2(반박 안 함)인데 P1로 올려 적었다
      다시본('F3', 'C8', 'P1', '그대로'), // 둘째 관문에서 기각한 지적
      다시본('지난 F1', 'C1', 'P1', '그대로'), // 맞게 옮긴 줄
      다시본('지난 F4', 'C4', 'P3', '고쳐짐'), // 고쳐진 줄은 등급이 달라도 알리지 않는다
    ] });
    const r = 실행([자리('셋')]);
    assert.equal(r.코드, 2);
    const d = r.대조;
    assert.deepEqual(d.넣을것.map(x => [x.번호, x.컷, x.적힌등급, x.지난등급]), [['지난 F1', 'C5', 'P2', 'P1'], ['지난 지난 F5', 'C6', 'P2', 'P1']]);
    assert.deepEqual(d.따져볼것.map(x => [x.번호, x.적힌등급, x.지난등급, x.지난상태]), [['지난 F2', 'P1', 'P2', '반박 안 함'], ['지난 F3', 'P1', 'P1', '기각']]);
    assert.match(d.따져볼것[1].까닭, /기각/);
    assert.deepEqual([d.번호확인, d.안본것, d.판밖열림, d.참고], [[], [], [], []], '고쳐진 줄 · 맞게 옮긴 줄은 알리지 않는다');
    assert.match(r.줄.join('\n'), /넣을 것 2줄/);
    assert.match(r.줄.join('\n'), /따져 볼 것 2줄/);
  } finally { 치우기(); }
});

test('지난 결과에 없는 번호와, 다시결과에서 온 지적을 「지난 」 없이 적은 줄을 알린다 — 옛 꼴 결과(「번호」 · 「컷판정에」 칸 없음)도 대조한다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    쓰기('셋', '둘', { 컷별: 컷들('C5', 'C6', 'C9'), 다시결과: [
      옛('F99', 'C9', 'P1', '그대로'), // 없는 번호
      옛('F5', 'C6', 'P1', '그대로'), // 첫 관문의 F5 — 둘째 관문 「지적」에는 F5가 없고 「다시결과」에 있다
      옛('F1', 'C5', 'P2', '그대로'), // 둘째 관문의 새 F1(P1 유지)을 P2로 낮춰 적었다 — 옛 꼴이라 등급으로 들어감을 가린다
    ] });
    const d = 대조(자리('셋'));
    assert.deepEqual(d.번호확인.map(x => [x.번호, x.컷]), [['지난 F99', 'C9'], ['지난 F5', 'C6']]);
    assert.match(d.번호확인[0].까닭, /이 번호의 지적이 없다/);
    assert.match(d.번호확인[1].까닭, /「지난 F5」로 적혀야 한다/);
    assert.deepEqual(d.넣을것.map(x => x.번호), ['지난 F1']);
    assert.deepEqual(d.안본것, [], '「지난 」 없이 적었어도 첫 관문의 F5는 다시 본 것으로 센다(둘째 관문의 새 지적에 F5가 없다)');
    assert.equal(실행([자리('셋')]).코드, 2);
  } finally { 치우기(); }
});

test('워크플로가 센 등급으로 바꿔 적은 줄은 검수자가 적은 값(옮겨적은등급)과 견주고, 이미 컷 판정에 들어가 있으면 넣을 것이 아니다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    쓰기('셋', '둘', { 컷별: 컷들('C5'), 다시결과: [...다본것().slice(1), 다시본('F1', 'C5', 'P1', '그대로', { 옮겨적은등급: 'P2' })] });
    const d = 대조(자리('셋'));
    assert.deepEqual([d.넣을것, d.따져볼것, d.번호확인, d.안본것], [[], [], [], []]);
    assert.deepEqual(d.참고.map(x => [x.번호, x.적힌등급, x.지난등급]), [['지난 F1', 'P2', 'P1']]);
    assert.equal(실행([자리('셋')]).코드, 0);
  } finally { 치우기(); }
});

test('옛 꼴 결과가 이어진 사슬도 처음 나온 관문까지 거슬러 올라간다(GPT 검수) — 둘째 · 셋째가 「지난 」 없이 적은 F5의 뿌리는 첫 관문의 P1이다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    // 첫 관문 F5 = P1 유지(C6). 둘째 · 셋째는 옛 꼴로 「지난」에 F5만 적고 등급을 P2로 낮춰 적었다. 넷째가 「지난 F5」 · P2 · 안 들어감으로 넘겨받았다
    쓰기('둘', '첫', { 컷별: 컷들('C6'), 다시결과: [옛('F5', 'C6', 'P2', '그대로')] });
    쓰기('셋', '둘', { 컷별: 컷들('C6'), 다시결과: [옛('F5', 'C6', 'P2', '그대로')] });
    쓰기('넷', '셋', { 컷별: 컷들('C6'), 다시결과: [다시본('지난 F5', 'C6', 'P2', '그대로')] });
    const { 회차 } = 사슬읽기(자리('넷'));
    assert.equal(회차.length, 4);
    assert.deepEqual(풀기(회차, 2, '지난 F5'), { 열쇠: '0#F5', 꼴다름: true }, '셋째 → 둘째 → 첫 관문까지 닿아야 한다');
    const d = 대조(자리('넷'));
    assert.deepEqual(d.넣을것.map(x => [x.번호, x.적힌등급, x.지난등급]), [['지난 지난 F5', 'P2', 'P1']]);
    assert.equal(실행([자리('넷')]).코드, 2);
  } finally { 치우기(); }
});

test('열린 P0 · P1은 「고쳐짐」 줄이 생길 때까지 열려 있다(GPT 검수) — 낮춰 적힌 회차 뒤에 아무도 다시 보지 않아도 회차마다 알린다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    // 셋째: 둘째 관문의 새 F1(P1 유지, C5)을 P2로 낮춰 적어 결과.json에 「안 들어감」으로 남았다. 대조는 「넣을 것」으로 알렸지만 보고서에서만 바로잡았다
    쓰기('셋', '둘', { 컷별: 컷들('C5'), 다시결과: [다시본('F1', 'C5', 'P2', '그대로')] });
    assert.deepEqual(대조(자리('셋')).넣을것.map(x => x.번호), ['지난 F1']);
    // 넷째: 검수자는 셋째 결과의 「들어감」 줄만 넘겨받아 그 지적을 다시 보지 않았다
    쓰기('넷', '셋', { 컷별: 컷들('C5'), 다시결과: [] });
    assert.deepEqual(대조(자리('넷')).안본것.map(x => [x.번호, x.컷, x.등급]), [['지난 지난 F1', 'C5', 'P1']]);
    // 다섯째: 넷째 결과에는 그 지적의 줄이 아예 없다. 그래도 사슬에서 마지막으로 확인된 상태가 「그대로」라 여전히 열린 지적이다
    쓰기('다섯', '넷', { 컷별: 컷들('C5'), 다시결과: [] });
    const r = 실행([자리('다섯')]);
    assert.equal(r.코드, 2);
    assert.deepEqual(r.대조.안본것.map(x => [x.번호, x.컷, x.등급]), [['지난 지난 지난 F1', 'C5', 'P1']]);
    assert.match(r.줄.join('\n'), /다시 보지 않은 것 1줄/);
    // 다섯째에서 다시 보고 「고쳐짐」이라 했으면 닫힌다 — 여섯째에는 나오지 않는다
    쓰기('다섯', '넷', { 컷별: 컷들('C5'), 다시결과: [다시본('지난 지난 F1', 'C5', 'P1', '고쳐짐')] });
    assert.deepEqual(대조(자리('다섯')).안본것, []);
    쓰기('여섯', '다섯', { 컷별: 컷들('C5'), 다시결과: [] });
    assert.deepEqual(대조(자리('여섯')).안본것, []);
    // 한 관점은 「고쳐짐」, 다른 관점은 「그대로」면 닫히지 않는다
    쓰기('다섯', '넷', { 컷별: 컷들('C5'), 다시결과: [다시본('지난 지난 F1', 'C5', 'P1', '고쳐짐'), 다시본('지난 지난 F1', 'C5', 'P1', '그대로', { 관점: '얼굴' })] });
    assert.deepEqual(대조(자리('여섯')).안본것.map(x => x.번호), ['지난 지난 지난 지난 F1']);
  } finally { 치우기(); }
});

test('--적기: 검수 세션이 직접 본 것을 결과.json에 남긴다 — 「그대로」는 다음 검수자가 넘겨받는 줄이 되고 「고쳐짐」은 그 지적을 닫는다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  const 줄들 = 이름 => JSON.parse(fs.readFileSync(자리(이름), 'utf8')).다시결과;
  try {
    // 셋째: 둘째 관문의 새 F1(P1 유지, C5)이 P2로 낮춰 적혀 「넣을 것」으로 나왔다. 검수 세션이 그림을 보고 그대로라고 적는다
    쓰기('셋', '둘', { 컷별: 컷들('C1', 'C5', 'C6'), 다시결과: [다시본('F1', 'C5', 'P2', '그대로'), ...다본것().slice(1)] });
    assert.deepEqual(대조(자리('셋')).넣을것.map(x => x.번호), ['지난 F1']);
    const r = 실행([자리('셋'), '--적기', '지난 F1=그대로:C5를 열어 봤다. 손가락이 여전히 여섯이다']);
    assert.equal(r.코드, 0, r.줄.join('\n'));
    assert.match(r.줄[0], /검수 세션이 본 것 1줄을 적었다: 지난 F1 그대로/);
    assert.deepEqual(r.대조.넣을것, [], '세션이 컷 판정에 들어간 줄로 적었으니 더는 넣을 것이 아니다');
    const 적힌 = 줄들('셋').at(-1);
    assert.deepEqual(적힌, { 번호: '지난 F1', 지난: 'F1', 컷: 'C5', 등급: 'P1', 상태: '그대로', 무엇: 'C5를 열어 봤다. 손가락이 여전히 여섯이다', 근거: [], 고칠곳: '영상만', 관점: '검수 세션(대조)', 컷판정에: '들어감' });
    assert.equal(줄들('셋').length, 4, '검수자가 적은 줄은 그대로 둔다');
    // 같은 지적에 다시 적으면 세션 줄만 바뀐다
    실행([자리('셋'), '--적기', '지난 F1=그대로:다시 봤다']);
    assert.equal(줄들('셋').length, 4);
    assert.equal(줄들('셋').at(-1).무엇, '다시 봤다');

    // 넷째: 검수자가 그 지적에 답하지 않아 「다시 보지 않은 것」으로 나왔다. 세션이 보고 고쳐졌다고 적으면 닫힌다
    쓰기('넷', '셋', { 컷별: 컷들('C5'), 다시결과: [] });
    assert.deepEqual(대조(자리('넷')).안본것.map(x => x.번호), ['지난 지난 F1']);
    const 닫음 = 실행([자리('넷'), '--적기', '지난 지난 F1=고쳐짐:C5를 열어 봤다. 손가락이 다섯이다']);
    assert.deepEqual(닫음.대조.안본것, []);
    assert.equal(줄들('넷')[0].상태, '고쳐짐');
    assert.ok(!('컷판정에' in 줄들('넷')[0]));
    쓰기('다섯', '넷', { 컷별: 컷들('C5'), 다시결과: [] });
    assert.deepEqual(대조(자리('다섯')).안본것, [], '닫힌 지적은 뒤 회차에 다시 나오지 않는다');

    // 적을 수 없는 것 — 꼴이 틀림 · 본 것이 빔 · 열린 P0 · P1이 아님(가벼운 지적, 없는 번호) · 첫 관문 결과. 파일은 그대로다
    const 앞바이트 = fs.readFileSync(자리('넷'), 'utf8');
    for (const 글 of ['지난 지난 F1', '지난 지난 F1=고쳐짐', '지난 지난 F1=고쳐짐:  ', '지난 지난 F1=모름:봤다', 'F1=고쳐짐:봤다', '지난 지난 F2=고쳐짐:봤다', '지난 F99=그대로:봤다']) {
      const 틀림 = 실행([자리('넷'), '--적기', 글]);
      assert.equal(틀림.코드, 1, 글);
    }
    assert.equal(실행([자리('넷'), '--적기']).코드, 1);
    assert.equal(fs.readFileSync(자리('넷'), 'utf8'), 앞바이트, '틀린 --적기는 파일을 바꾸지 않는다');
    assert.equal(실행([자리('첫'), '--적기', '지난 F1=고쳐짐:봤다']).코드, 1);
    // --앞결과로 다른 사슬을 주고 적으면 저장된 사슬의 다른 지적을 닫게 된다(GPT 검수) — 함께 쓰지 못한다
    쓰기('다섯', '넷', { 컷별: 컷들('C1'), 다시결과: [] });
    const 다섯앞 = fs.readFileSync(자리('다섯'), 'utf8');
    const 섞음 = 실행([자리('다섯'), '--앞결과', 자리('둘'), '--적기', '지난 지난 F1=고쳐짐:봤다']);
    assert.equal(섞음.코드, 1);
    assert.match(섞음.줄.join(' '), /--앞결과와 함께 쓰지 않는다/);
    assert.equal(fs.readFileSync(자리('다섯'), 'utf8'), 다섯앞);
  } finally { 치우기(); }
});

test('「다시 보지 않은 것」은 이번 판의 컷에 걸린 열린 P0 · P1만이다 — 판에 없는 컷은 남은 일로 따로 보이고, 가벼운 지적 · 기각 · 고쳐진 지적은 아니다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    // 둘째 관문 뒤에 열린 것: 새 F1(C5) · 지난 F1(C1) · 지난 F5(C6). 새 F2(C7)는 P2, 새 F3(C8)은 기각, 지난 F4(C4)는 고쳐짐
    쓰기('셋', '둘', { 컷별: 컷들('C1', 'C4', 'C5', 'C7', 'C8'), 다시결과: [다시본('F1', 'C5', 'P1', '고쳐짐')] });
    const r = 실행([자리('셋')]);
    assert.deepEqual(r.대조.안본것.map(x => [x.번호, x.컷]), [['지난 지난 F1', 'C1']]);
    assert.deepEqual(r.대조.판밖열림.map(x => [x.번호, x.컷]), [['지난 지난 F5', 'C6']], 'C6은 이번 판에 없다 — 틀린 것이 아니라 남은 일이다');
    assert.equal(r.코드, 2);
    assert.match(r.줄.join('\n'), /이번 판에 없는 열린 지적 1줄/);
    // 판 밖에만 남았으면 끝 코드는 0이다
    쓰기('셋', '둘', { 컷별: 컷들('C1', 'C5'), 다시결과: [다시본('F1', 'C5', 'P1', '고쳐짐'), 다시본('지난 F1', 'C1', 'P1', '고쳐짐')] });
    assert.equal(실행([자리('셋')]).코드, 0);
    // 그 컷이 뒤 회차의 판에 들어오면 그때 「다시 보지 않은 것」이 된다 — 컷을 나눠 다시 검수해도 잃지 않는다
    쓰기('넷', '셋', { 컷별: 컷들('C6'), 다시결과: [] });
    assert.deepEqual(대조(자리('넷')).안본것.map(x => [x.번호, x.컷]), [['지난 지난 지난 F5', 'C6']]);
  } finally { 치우기(); }
});

test('여러 컷에 걸린 지적은 쉼표나 공백으로 나눠 보고, 「유지」여도 P2 · P3은 열린 지적으로 세지 않는다(GPT 검수)', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    쓰기('둘', '첫', { 컷별: 컷들('C2', 'C3', 'C5', 'C7'), 지적: [지적('F8', 'C2 C5', 'P1', '유지', '편집'), 지적('F9', 'C3, C7', 'P0', '확인', '편집'), 지적('F10', 'C5', 'P2', '유지', '편집')], 다시결과: [
      다시본('F1', 'C1', 'P1', '고쳐짐'), 다시본('F4', 'C4', 'P1', '고쳐짐'), 다시본('F5', 'C6', 'P1', '고쳐짐'),
    ] });
    쓰기('셋', '둘', { 컷별: 컷들('C5', 'C7'), 다시결과: [] });
    const d = 대조(자리('셋'));
    assert.deepEqual(d.안본것.map(x => x.번호), ['지난 F8', '지난 F9'], '반박에서 P2로 내려간 「유지」 F10은 다시 보라고 하지 않는다');
    assert.deepEqual(d.판밖열림, []);
  } finally { 치우기(); }
});

test('사슬이 끊기면(첫 관문 파일이 없다) 읽은 데까지를 장부로 쓰고, 통과로 치지 않는다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    fs.rmSync(path.dirname(자리('첫')), { recursive: true, force: true });
    쓰기('셋', '둘', { 컷별: 컷들('C1', 'C5', 'C6'), 다시결과: [다시본('F1', 'C5', 'P1', '그대로'), 다시본('지난 F5', 'C6', 'P2', '그대로')] });
    const r = 실행([자리('셋')]);
    assert.match(r.대조.끊김, /결과 파일을 읽지 못했다/);
    assert.match(r.줄.join(' '), /첫 관문까지 읽지 못했다/);
    assert.match(r.줄.join(' '), /통과로 치지 않는다/);
    // 둘째 결과의 다시결과에서 컷 판정에 들어갔던 「지난 F1」(C1) · 「지난 F5」(C6)를 뿌리로 삼는다
    assert.deepEqual(r.대조.넣을것.map(x => [x.번호, x.지난등급]), [['지난 지난 F5', 'P1']]);
    assert.deepEqual(r.대조.안본것.map(x => [x.번호, x.컷]), [['지난 지난 F1', 'C1']]);
    // 볼 것이 하나도 없어도 끊긴 사슬은 끝 코드 2다 — 못 읽은 앞쪽에 열린 P0 · P1이 있었을 수 있다
    쓰기('셋', '둘', { 컷별: 컷들('C1', 'C5', 'C6'), 다시결과: [다시본('F1', 'C5', 'P1', '고쳐짐'), 다시본('지난 F1', 'C1', 'P1', '고쳐짐'), 다시본('지난 F5', 'C6', 'P1', '고쳐짐')] });
    const 깨끗 = 실행([자리('셋')]);
    assert.deepEqual([깨끗.대조.넣을것, 깨끗.대조.따져볼것, 깨끗.대조.번호확인, 깨끗.대조.안본것], [[], [], [], []]);
    assert.equal(깨끗.코드, 2);
    assert.doesNotMatch(깨끗.줄.join(' '), /컷 판정을 바꿀 차이는 없다/);
    // 끊긴 사슬에는 --적기를 받지 않는다
    assert.equal(실행([자리('셋'), '--적기', '지난 지난 F1=고쳐짐:봤다']).코드, 1);
    // 「앞결과」가 자기 자신으로 되돌아와도 끊긴 것이다
    쓰기('돌', '돌', { 컷별: 컷들('C1'), 다시결과: [] });
    쓰기('끝', '돌', { 컷별: 컷들('C1'), 다시결과: [] });
    const 돈 = 실행([자리('끝')]);
    assert.equal(돈.코드, 2);
    assert.match(돈.대조.끊김, /되돌아온다/);
  } finally { 치우기(); }
});

test('회차 수에 한도가 없다(GPT 검수) — 다시 검수를 서른 번 거듭하며 아무도 답하지 않아도 첫 관문의 열린 P1을 알린다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    let 앞 = '첫';
    for (let i = 1; i <= 30; i += 1) { 쓰기(`회${i}`, 앞, { 컷별: 컷들('C1'), 다시결과: [] }); 앞 = `회${i}`; }
    const r = 실행([자리('회30')]);
    assert.equal(r.대조.사슬, 31);
    assert.equal(r.대조.끊김, '');
    assert.deepEqual(r.대조.안본것.map(x => [x.번호, x.컷, x.등급]), [[`${'지난 '.repeat(30)}F1`, 'C1', 'P1']]);
    assert.equal(r.코드, 2);
  } finally { 치우기(); }
});

test('입력이 틀리면 끝 코드 1이다 — 인자 없음 · 없는 파일 · 바로 앞 결과를 못 읽음', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    assert.equal(실행([]).코드, 1);
    assert.equal(실행([자리('없는것')]).코드, 1);
    쓰기('셋', '없음', {});
    const r = 실행([자리('셋')]);
    assert.equal(r.코드, 1);
    assert.match(r.줄.join('\n'), /결과 파일을 읽지 못했다/);
    // 다른 자리의 지난 결과를 직접 준다 — 둘째에서 열린 것이 이번 판(컷별 없음)에 없으니 남은 일로만 보인다
    const 준것 = 실행([자리('셋'), '--앞결과', 자리('둘')]);
    assert.equal(준것.코드, 0);
    assert.equal(준것.대조.판밖열림.length, 3);
    assert.equal(실행([자리('셋'), '--앞결과']).코드, 1);
  } finally { 치우기(); }
});

test('스킬 문서와 워크플로의 다시 검수 보고서가 이 도구를 가리킨다', () => {
  const 뿌리 = path.join(__dirname, '..');
  const 스킬 = fs.readFileSync(path.join(뿌리, '.claude/skills/굽기전검수/SKILL.md'), 'utf8');
  assert.ok(스킬.includes('node tools/영상관문대조.js'), '굽기전검수 스킬의 다시 검수 절에 대조 명령이 없다');
  const 워크플로 = fs.readFileSync(path.join(뿌리, '.claude/workflows/video-gate.js'), 'utf8');
  assert.ok(워크플로.includes('node tools/영상관문대조.js'), '다시 검수 보고서 틀에 대조 명령이 없다');
});

// ───────── 견줌 · 귀 덧붙임(12-05 오리진 장 261205-ALL-video-gate-hear-and-compare) ─────────
// 견줌 파일 · 결과의 「견줌」 칸 · 귀 파일이 없으면 출력과 끝 코드가 고치기 전과 같고, 있으면 끝에 서 있는 컷과 귀의 수를 찍으며
// 채점 전 · 견줌 파일 없음 · 정하지 않은 확인 · 이번 다시 회차에 넘겨받은 유지 줄이 있으면 끝 코드 2. 편 · 창고는 지어낸 임시 폴더다.
const 나무 = require('./fixtures/견줌나무/나무.js');
const 고치기전출력 = require('./fixtures/견줌나무/고치기전출력.json');
const 관문본보기 = require('../tools/관문본보기.js');
const 감정 = '감정 자리';

function 견줌뿌리() {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '영상관문대조-견줌-'));
  return { 뿌리, 창고: path.join(뿌리, '창고'), 치우기: () => fs.rmSync(뿌리, { recursive: true, force: true }) };
}
const 결과파일 = (폴더) => path.join(폴더, '결과.json');
const 글 = (r) => r.줄.join('\n');

test('견줌 · 귀 파일이 없는 편은 출력과 끝 코드가 고치기 전(커밋 9df3633669)과 글자까지 같다', () => {
  const { 뿌리, 치우기 } = 견줌뿌리();
  try {
    const 나무들 = 나무.견줌없는대조나무(뿌리);
    // 고치기 전 출력을 뜰 때와 같게 경로의 뿌리를 <뿌리>로, 역빗금(JSON 안이면 두 개)을 /로 바꿔 견준다
    const 가림 = (s) => s.split(뿌리).join('<뿌리>').split(JSON.stringify(뿌리).slice(1, -1)).join('<뿌리>').replace(/\\\\/g, '/').replace(/\\/g, '/');
    const 지금 = {};
    for (const [k, f] of Object.entries(나무들)) {
      for (const json of [false, true]) {
        const r = 실행(json ? [f, '--json'] : [f]);
        지금[`${k}${json ? ' json' : ''}`] = { 코드: r.코드, 줄: r.줄.map(가림) };
      }
    }
    assert.deepEqual(지금, 고치기전출력.대조);
  } finally { 치우기(); }
});

test('견줌 — 첫 회차에도 끝에 서 있는 컷을 찍고, 정하지 않은 확인 · 채점 전 · 견줌 파일 없음이 있으면 끝 코드 2와 검수 세션이 칠 명령을 낸다. 모두 닫히면 0', () => {
  const { 뿌리, 창고, 치우기 } = 견줌뿌리();
  try {
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2', 'C3', 'C4'] });
    const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정) });
    const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
    나무.답쓰기(f1, s1.열쇠, { [감정]: { C1: ['나쁨', '나쁨'] } });
    assert.equal(관문본보기.채점({ 출력: f1, 창고 }).코드, 0);
    const r = 실행([결과파일(f1)]);
    assert.equal(r.코드, 2, 글(r));
    assert.match(글(r), /첫 관문 결과라/);
    assert.match(글(r), /\n\n견줌\(굽기전, 결과가 있는 회차 1개\): 서 있는 컷 1 — C1\(확인\)\n  정하지 않은 확인 1줄 — /);
    assert.ok(글(r).includes(`    node tools/관문본보기.js 정하기 "${f1}" 견줌-감정자리-C1 유지|기각`), 글(r));
    const j = JSON.parse(실행([결과파일(f1), '--json']).줄[0]);
    assert.deepEqual([j.견줌.서있는컷, j.견줌.확인, j.견줌.채점전, j.견줌.파일없음, j.견줌.유지넘겨받음], [[{ 컷: 'C1', 까닭: '확인' }], ['C1'], [], [], []]);
    assert.equal('귀' in j, false);
    관문본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
    const 닫힘 = 실행([결과파일(f1)]);
    assert.equal(닫힘.코드, 0, 글(닫힘));
    assert.match(글(닫힘), /견줌\(굽기전, 결과가 있는 회차 1개\): 서 있는 컷 없음$/);
    // 다시 회차가 C3을 싣고 채점하지 않았다 — 채점 전
    const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 앞결과: 결과파일(f1), 컷별: ['C3'], 견줌칸: 나무.견줌칸(감정) });
    나무.싣기(f2, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C3' }] }]);
    const 채점전 = 실행([결과파일(f2)]);
    assert.equal(채점전.코드, 2, 글(채점전));
    assert.ok(글(채점전).includes(`  채점 전 1컷: C3 — 검수 세션(메모와 열쇠가 있는 사본)이 node tools/관문본보기.js 채점 "${f2}"를 돌리거나, 그 장을 열어 정하기로 정한다`), 글(채점전));
    // 그 뒤 회차는 견줌실림.json이 빠졌다 — 견줌 파일 없음
    const f3 = 나무.회차(편, { 이름: '굽기전_20261205-1400', 다시: true, 앞결과: 결과파일(f2), 컷별: ['C4'], 견줌칸: 나무.견줌칸(감정) });
    const 없음 = 실행([결과파일(f3)]);
    assert.equal(없음.코드, 2);
    assert.match(글(없음), /서 있는 컷 2 — C3\(채점 전\) · C4\(견줌 파일 없음\)/);
    assert.ok(글(없음).includes('  견줌 파일 없음 1컷: C4 — 그 회차(굽기전_20261205-1400)의 견줌실림.json을 되살리거나 다시 검수한다'), 글(없음));
    관문본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C3', 상태: '기각' });
    관문본보기.정하기({ 출력: f3, 줄이름: '견줌-감정자리-C4', 상태: '기각' });
    assert.equal(실행([결과파일(f3)]).코드, 0);
    // 결과의 「견줌」이 빈 목록(검수자 없이 잇기만 한 회차)인데 실림이 빠졌어도 견줌 파일 없음
    const f4 = 나무.회차(편, { 이름: '굽기전_20261205-1600', 다시: true, 앞결과: 결과파일(f3), 컷별: ['C2'], 견줌칸: [] });
    const 빈목록 = 실행([결과파일(f4)]);
    assert.equal(빈목록.코드, 2);
    assert.match(글(빈목록), /서 있는 컷 1 — C2\(견줌 파일 없음\)/);
    assert.equal(fs.existsSync(path.join(f4, '견줌결과.json')), false, '대조는 읽기만 한다');
  } finally { 치우기(); }
});

test('견줌 — 이번 다시 회차가 고친 컷으로 넘겨받은 유지 줄은 「고쳐진 것으로 보임」이어도 검수 세션이 고쳐짐을 적기 전까지 끝 코드 2(넘겨받지 않은 유지 줄은 막지 않는다)', () => {
  const { 뿌리, 창고, 치우기 } = 견줌뿌리();
  try {
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
    const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정) });
    const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
    나무.답쓰기(f1, s1.열쇠, { [감정]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
    관문본보기.채점({ 출력: f1, 창고 });
    const 유지 = { 상태: '유지', 고칠곳: '얼굴 크기', 고칠법: '가슴 위로 다가간다', 본것: '인물이 화면 아래에 작다' };
    관문본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', ...유지 });
    관문본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', ...유지 });
    assert.equal(실행([결과파일(f1)]).코드, 0, '첫 회차의 유지 줄은 고칠 일이라 대조를 막지 않는다');
    나무.그림바꾸기(편, 'C1');
    const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 앞결과: 결과파일(f1), 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정) });
    const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }] }]);
    나무.답쓰기(f2, s2.열쇠, {});
    관문본보기.채점({ 출력: f2, 창고 });
    const r = 실행([결과파일(f2)]);
    assert.equal(r.코드, 2, 글(r));
    assert.ok(글(r).includes('  이번 다시 회차에 고친 컷으로 넘겨받은 유지 줄 1: C1(고쳐진 것으로 보임) — 검수 세션이 새 장을 열어 고쳐졌으면 이 회차에 정하기로 고쳐짐을 적는다:'), 글(r));
    assert.ok(글(r).includes(`    node tools/관문본보기.js 정하기 "${f2}" 견줌-감정자리-C1 고쳐짐`), 글(r));
    assert.match(글(r), /서 있는 컷 2 — C1\(유지\) · C2\(유지\)/);
    관문본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C1', 상태: '고쳐짐' });
    const 됨 = 실행([결과파일(f2)]);
    assert.equal(됨.코드, 0, 글(됨));
    assert.match(글(됨), /서 있는 컷 1 — C2\(유지\)/);
  } finally { 치우기(); }
});

test('귀 — 마감 편은 가장 최근 귀결과의 걸림 · 먼저 들어 보실 자리 · 다시 듣지 못한 줄을 찍고, 판/귀.json만 있고 귀결과가 없는 뒤 회차는 「싣기 전」으로 알린다(귀만으로는 끝 코드를 바꾸지 않는다)', () => {
  const { 뿌리, 치우기 } = 견줌뿌리();
  try {
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
    const 아직 = 나무.회차(편, { 이름: '마감_20261205-0900', 컷별: ['C1'] });
    fs.mkdirSync(path.join(아직, '판'), { recursive: true });
    fs.writeFileSync(path.join(아직, '판', '귀.json'), '{}');
    const 처음 = 실행([결과파일(아직)]);
    assert.equal(처음.코드, 0, 글(처음));
    assert.match(글(처음), /\n\n귀: 귀결과\.json이 아직 없다\.\n  싣기 전: 마감_20261205-0900 — 판\/귀\.json은 있는데 귀결과\.json이 없다\. 검수 세션이 node tools\/마감귀\.js 싣기 <검수 폴더>를 돌린다$/);
    fs.writeFileSync(path.join(아직, '귀결과.json'), JSON.stringify({ 상태: '다시 들음', 수: { 걸림: 1, 다시재지못함: 1, 먼저들어보실자리: 2, 다시듣지못함: 3 } }));
    const f2 = 나무.회차(편, { 이름: '마감_20261205-1100', 컷별: ['C1'] });
    fs.mkdirSync(path.join(f2, '판'), { recursive: true });
    fs.writeFileSync(path.join(f2, '판', '귀.json'), '{}');
    const r = 실행([결과파일(f2)]);
    assert.equal(r.코드, 0, 글(r));
    assert.ok(글(r).includes('귀(가장 최근 귀결과: 마감_20261205-0900, 상태 다시 들음): 걸림 2 · 먼저 들어 보실 자리 2 · 다시 듣지 못한 줄 3'), 글(r));
    assert.ok(글(r).includes('  싣기 전: 마감_20261205-1100 — '), 글(r));
    assert.ok(!/견줌\(/.test(글(r)), '견줌 파일이 없으면 견줌 절은 없다');
    const j = JSON.parse(실행([결과파일(f2), '--json']).줄[0]);
    assert.deepEqual(j.귀, { 최근: { 폴더: '마감_20261205-0900', 상태: '다시 들음', 걸림: 2, 먼저들어보실자리: 2, 다시듣지못함: 3 }, 싣기전: ['마감_20261205-1100'] });
    assert.equal('견줌' in j, false);
    // 굽기 전 결과에는 귀를 찍지 않는다
    const 굽 = 나무.회차(편, { 이름: '굽기전_20261205-0800', 컷별: ['C1'] });
    assert.ok(!/귀/.test(글(실행([결과파일(굽)]))));
  } finally { 치우기(); }
});

test('같은 판의 P2 승급만 분리하고 실제로 본 컷을 회차마다 한 번 센다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    for (const 관문 of ['마감', '굽기전']) {
      const 컷 = ['동일', '변경', '누락', '여러판'];
      const 지문쓰기 = (회, c, 값들) => {
        const dir = path.dirname(자리(회));
        if (관문 === '굽기전') {
          const f = path.join(dir, '그림지문.json');
          const data = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : { 컷: {} };
          data.컷[c] = Object.fromEntries(값들.map((v, i) => [i, String(v).repeat(16)]));
          fs.writeFileSync(f, JSON.stringify(data));
        } else {
          const 판 = path.join(dir, '판');
          fs.mkdirSync(판, { recursive: true });
          const f = path.join(판, '판목록.json');
          const data = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : { 컷: [] };
          const 그림 = 값들.map((v, i) => {
            const p = path.join(판, c + i + '.jpg');
            fs.writeFileSync(p, Buffer.from([v]));
            return p;
          });
          data.컷.push({ cut: c, 그림 });
          fs.writeFileSync(f, JSON.stringify(data));
        }
      };
      const 앞 = 관문 + '1', 뒤 = 관문 + '2', 끝 = 관문 + '3';
      쓰기(앞, '', { 관문, 컷별: 컷들(...컷, '첫판만'), 지적: 컷.map((c, i) => 지적('F' + i, c, 'P2', '유지')) });
      쓰기(뒤, 앞, { 관문, 판폴더: path.join(path.dirname(자리(뒤)), '판'), 컷별: 컷들(...컷, '동일'),
        다시결과: 컷.map((c, i) => 다시본('F' + i, c, 'P1', '그대로')) });
      for (const c of 컷) {
        지문쓰기(앞, c, [1, 2]);
        if (c !== '누락') 지문쓰기(뒤, c, c === '변경' ? [2, 3] : c === '여러판' ? [1, 3] : [1, 2]);
      }
      const report = 실행([자리(뒤), '--json']);
      const json = JSON.parse(report.줄[0]);
      assert.equal(report.코드, 2);
      assert.deepEqual(json.같은화면승급.map(x => x.컷), ['동일']);
      assert.equal(json.따져볼것.length, 4);
      assert.deepEqual(json.컷별회차수, { 동일: 2, 변경: 2, 누락: 2, 여러판: 2, 첫판만: 1 });
      assert.match(실행([자리(뒤)]).줄.join('\n'), /같은 화면에서 P2 → P1: 동일/);
      쓰기(끝, 뒤, { 관문, 컷별: 컷들('동일'), 다시결과: [다시본('지난 F0', '동일', 'P1', '그대로')] });
      지문쓰기(끝, '동일', [1, 2]);
      const legacy = JSON.parse(실행([자리(끝), '--순환', '--json']).줄[0]);
      assert.deepEqual(legacy.같은화면승급, []);
      assert.equal(legacy.컷별회차수.동일, 3);
    }
  } finally { 치우기(); }
});

// ── GPT 백엔드 검수(origin-261205-video-gate-b) 회귀 — GE3 · GE4 ──

test('GE3 — 대조는 결과.json에 적힌 컷표로 열린 줄을 거른다(다른 사본의 절대 경로면 편 폴더의 같은 이름 표, 그것도 없으면 통과로 치지 않는다)', () => {
  const { 뿌리, 창고, 치우기 } = 견줌뿌리();
  try {
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
    const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정) });
    const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
    나무.답쓰기(f1, s1.열쇠, { [감정]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
    관문본보기.채점({ 출력: f1, 창고 });
    관문본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
    const 표 = path.join(편, '짧은컷표.json');
    fs.writeFileSync(표, JSON.stringify({ 틀: 2, detail: [{ cut: 'C1' }] }));
    const 결과 = JSON.parse(fs.readFileSync(결과파일(f1), 'utf8'));
    const 적기 = (컷표) => fs.writeFileSync(결과파일(f1), JSON.stringify({ ...결과, 컷표 }, null, 1));
    assert.equal(실행([결과파일(f1)]).코드, 2, '컷표를 적지 않은 결과는 편의 컷표.json(C2 포함)으로 거른다');
    적기(표);
    const r = 실행([결과파일(f1)]);
    assert.equal(r.코드, 0, 글(r));
    assert.match(글(r), /서 있는 컷 없음/);
    적기('Z:/다른PC/편/짧은컷표.json');
    assert.equal(실행([결과파일(f1)]).코드, 0, '다른 사본의 절대 경로면 편 폴더의 같은 이름 표를 쓴다');
    적기('Z:/다른PC/편/없는표.json');
    const 못 = 실행([결과파일(f1)]);
    assert.equal(못.코드, 2, '적힌 표를 못 찾으면 기본 컷표로 조용히 바꾸지 않는다');
    assert.match(글(못), /견줌 줄을 읽지 못했다 — 컷표를 읽지 못했다/);
  } finally { 치우기(); }
});

test('GE4 — 잴 장 상한 때문에 실림에서 빠진 고친 컷(결과의 컷별)의 유지 줄도 넘겨받은 것으로 세어 닫히기 전까지 끝 코드 2다', () => {
  const { 뿌리, 창고, 치우기 } = 견줌뿌리();
  try {
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2', 'C3'] });
    const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2', 'C3'], 견줌칸: 나무.견줌칸(감정) });
    const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }, { 컷: 'C3' }] }]);
    나무.답쓰기(f1, s1.열쇠, { [감정]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'], C3: ['나쁨', '나쁨'] } });
    관문본보기.채점({ 출력: f1, 창고 });
    const 유지 = { 상태: '유지', 고칠곳: '얼굴 크기', 고칠법: '가슴 위로 다가간다', 본것: '인물이 화면 아래에 작다' };
    for (const c of ['C1', 'C2', 'C3']) 관문본보기.정하기({ 출력: f1, 줄이름: `견줌-감정자리-${c}`, ...유지 });
    // 다시 회차 — C1 · C2를 고쳤는데 상한(1)으로 C1만 실렸다. C3은 이번에 고치지 않았다
    for (const c of ['C1', 'C2']) 나무.그림바꾸기(편, c);
    const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 앞결과: 결과파일(f1), 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정) });
    const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }] }]);
    나무.답쓰기(f2, s2.열쇠, {});
    관문본보기.채점({ 출력: f2, 창고 });
    관문본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C1', 상태: '고쳐짐' });
    const r = 실행([결과파일(f2)]);
    assert.equal(r.코드, 2, 글(r));
    assert.ok(글(r).includes('  이번 다시 회차에 고친 컷으로 넘겨받은 유지 줄 1: C2 — '), 글(r));
    const j = JSON.parse(실행([결과파일(f2), '--json']).줄[0]);
    assert.deepEqual(j.견줌.유지넘겨받음, ['C2'], 'C3(이번에 고치지 않은 컷)은 넘겨받지 않았다');
    관문본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C2', 상태: '고쳐짐' });
    assert.equal(실행([결과파일(f2)]).코드, 0);
  } finally { 치우기(); }
});

// ── GPT 6.2 재검수(origin-261205-video-gate-c) 회귀 — GC5 ──

test('GC5(재검수) — 결과.json에 적힌 상대 경로 컷표가 없으면 편의 같은 이름 표나 기본 컷표.json으로 조용히 바꾸지 않고 막는다(다른 사본의 절대 경로만 이 편의 같은 자리로 옮겨 찾는다)', () => {
  const { 뿌리, 창고, 치우기 } = 견줌뿌리();
  try {
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
    const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정) });
    const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
    나무.답쓰기(f1, s1.열쇠, { [감정]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
    관문본보기.채점({ 출력: f1, 창고 });
    관문본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
    // 편 폴더의 기본 컷표.json(C1 · C2)과 같은 이름의 표가 편에 있다 — 적힌 상대 경로(편 밖의 대체 표)는 없다
    const 결과 = JSON.parse(fs.readFileSync(결과파일(f1), 'utf8'));
    const 적기 = (컷표) => fs.writeFileSync(결과파일(f1), JSON.stringify({ ...결과, 컷표 }, null, 1));
    적기('../../대체/컷표.json');
    const 못 = 실행([결과파일(f1)]);
    assert.equal(못.코드, 2, '적힌 상대 경로 표가 없으면 볼 것이 남는다');
    assert.match(글(못), /견줌 줄을 읽지 못했다 — 컷표를 읽지 못했다/);
    // 상대 경로 표가 그 자리에 있으면 그 표로 거른다(C1만 — 기각으로 닫혀 서 있는 컷 없음)
    const 대체 = path.join(편, '대체');
    fs.mkdirSync(대체, { recursive: true });
    fs.writeFileSync(path.join(대체, '컷표.json'), JSON.stringify({ 틀: 2, detail: [{ cut: 'C1' }] }));
    적기('../../대체/컷표.json');
    const 됨 = 실행([결과파일(f1)]);
    assert.equal(됨.코드, 0, 글(됨));
    // 다른 사본의 절대 경로는 이 편의 같은 자리(<편>/대체/컷표.json)로 옮겨 찾는다
    적기(`Z:/다른PC/${path.basename(편)}/대체/컷표.json`);
    assert.equal(실행([결과파일(f1)]).코드, 0);
    // 편 밖을 가리키던 절대 경로라 이 편에 그 자리가 없으면 기본 컷표.json으로 바꾸지 않는다
    적기('Z:/다른PC/엉뚱한곳/컷표.json');
    assert.equal(실행([결과파일(f1)]).코드, 2);
  } finally { 치우기(); }
});

// ── GPT 검수(origin-261205-video-gate-e) 회귀 — GD3 ──

test('GD3(e) — 결과.json의 컷표가 이 기계에 있는 다른 사본의 절대 경로여도, 이 편 폴더에 같은 이름 표가 있으면 이 편의 표를 먼저 고른다', () => {
  const { 뿌리, 창고, 치우기 } = 견줌뿌리();
  try {
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
    const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정) });
    const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
    나무.답쓰기(f1, s1.열쇠, { [감정]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
    관문본보기.채점({ 출력: f1, 창고 });
    관문본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
    // 다른 사본의 표(C1 · C2 — C2가 열려 있다)가 이 기계에 있고, 이 편의 같은 이름 표는 C1뿐이다
    const 다른사본 = path.join(뿌리, '다른사본', path.basename(편));
    fs.mkdirSync(다른사본, { recursive: true });
    fs.writeFileSync(path.join(다른사본, '짧은컷표.json'), JSON.stringify({ 틀: 2, detail: [{ cut: 'C1' }, { cut: 'C2' }] }));
    fs.writeFileSync(path.join(편, '짧은컷표.json'), JSON.stringify({ 틀: 2, detail: [{ cut: 'C1' }] }));
    const 결과 = JSON.parse(fs.readFileSync(결과파일(f1), 'utf8'));
    const 적기 = (컷표) => fs.writeFileSync(결과파일(f1), JSON.stringify({ ...결과, 컷표 }, null, 1));
    적기(path.join(다른사본, '짧은컷표.json'));
    const r = 실행([결과파일(f1)]);
    assert.equal(r.코드, 0, 글(r));
    // GA1 — 편 폴더 이름 마디가 없는 바깥 절대 경로는 파일 이름이 같아도 이 편의 표로 바꾸지 않는다
    적기('Z:/다른PC/엉뚱한곳/짧은컷표.json');
    assert.equal(실행([결과파일(f1)]).코드, 2);
    // GA16 — 바깥 사본의 표가 이 기계에 있어도 이 편 폴더에 같은 자리 표가 없으면 바깥 표를 쓰지 않는다
    fs.rmSync(path.join(편, '짧은컷표.json'));
    적기(path.join(다른사본, '짧은컷표.json'));
    const 못 = 실행([결과파일(f1)]);
    assert.equal(못.코드, 2, 글(못));
    assert.match(글(못), /컷표를 읽지 못했다/);
  } finally { 치우기(); }
});

test('GD7(마감 검수) — 결과.json의 「컷」만 있고 컷별 · 다시결과가 비어도 그 컷의 열린 P0 · P1은 「다시 보지 않은 것」이고, --순환 집계도 그 회차를 센다', () => {
  const { 자리, 쓰기, 치우기 } = 사슬();
  try {
    // 둘째 관문 뒤 C6에는 첫 관문 F5(P1 유지)가 열려 있다. 이번 회차는 컷: ["C6"]만 다시 받았다
    쓰기('셋', '둘', { 컷: ['C6'], 다시결과: [] });
    const r = 실행([자리('셋'), '--순환']);
    assert.deepEqual(r.대조.안본것.map(x => x.컷), ['C6'], '받은 컷의 열린 지적은 판 밖이 아니다');
    assert.ok(!r.대조.판밖열림.some(x => x.컷 === 'C6'));
    assert.equal(r.코드, 2);
    // 집계: C6은 첫(지적) · 둘(컷별) · 셋(컷) 세 회차에 걸린다
    assert.equal(r.대조.컷별회차수.C6, 3);
  } finally { 치우기(); }
});

// ── L1: 마감 모션색 · 네이티브 직시청 증거와 납품 후보 MP4 해시 대조 ──
const { createHash: 해시셈 } = require('node:crypto');
const 해시값 = 버퍼 => 해시셈('sha256').update(버퍼).digest('hex');

function 마감회차({ 결과 = {}, 최종내용 = 'mp4-v1', 최종없음 = false, 판목록 = null, 이름 = '마감_20261208-1000' } = {}) {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), '영상관문대조-마감-'));
  const 폴더 = path.join(편, '검수', 이름);
  fs.mkdirSync(폴더, { recursive: true });
  const 최종 = path.join(편, '최종.mp4');
  if (!최종없음) fs.writeFileSync(최종, 최종내용);
  const 파일 = path.join(폴더, '결과.json');
  fs.writeFileSync(파일, JSON.stringify({ 관문: '마감', 다시: false, 앞결과: '', 최종, 지적: [], 다시결과: [], ...결과 }));
  if (판목록) { fs.mkdirSync(path.join(폴더, '판'), { recursive: true }); fs.writeFileSync(path.join(폴더, '판', '판목록.json'), JSON.stringify(판목록)); }
  const 쓰기 = (상대, 값) => { const p = path.join(폴더, 상대); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof 값 === 'string' ? 값 : JSON.stringify(값)); return p; };
  return { 편, 폴더, 파일, 최종, 쓰기, 치우기: () => fs.rmSync(편, { recursive: true, force: true }) };
}
function 마감시험(t, opts = {}) {
  const k = 마감회차({ 이름: '마감_20261217-0000', ...opts });
  t.after(k.치우기);
  for (const key of ['SYNK_고단가마감관문', 'SYNK_천장차단', 'SYNK_VFX차단']) {
    const old = process.env[key];
    delete process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  const 판정 = (...args) => {
    const r = 실행([k.파일, '--json', ...args]);
    assert.doesNotMatch(글(r), /[A-Z]:[\\/]+Users|\/home\//i);
    return { 코드: r.코드, ...JSON.parse(글(r)) };
  };
  const 표 = 편 => k.쓰기('../../컷표.json', { 편 });
  const 해시 = 해시값('mp4-v1');
  const 매니페스트 = {
    schema: 'synk-pulse-finish-manifest/v1', mode: 'blender', profile: 'delivery', readyForReview: false,
    ae: { skipped: false, warningsCount: 1, warnings: ['depth/mask 없음'] }, colorVerified: true,
    files: { deliveryMp4: { file: '영상_납품.mp4', sha256: 'f'.repeat(64) }, publishedVideo: { path: '게시/video.mp4', sha256: 해시 } },
  };
  const 마감쓰기 = (값 = 매니페스트, 폴더 = 'vfx_마감') => k.쓰기('../../' + 폴더 + '/납품_매니페스트.json', 값);
  const 집계 = { schema: 'synk-pairwise-tournament/v1#ranking', bracketId: 'a01', votes: 1, judges: ['카본'], ranking: [{ id: 'our', games: 1, sha256: 해시 }] };
  const 열쇠 = { schema: 'synk-pairwise-tournament/v1#key', bracketId: 'a01', candidates: [{ id: 'our', isReference: false, sha256: 해시 }] };
  const 대결쓰기 = (표 = 집계, 답 = 열쇠, 폴더 = '맞대결_20261217-1220') => {
    k.쓰기('../' + 폴더 + '/집계.json', 표);
    k.쓰기('../' + 폴더 + '/정답열쇠.json', 답);
  };
  return { ...k, 해시, 판정, 표, 매니페스트, 마감쓰기, 집계, 열쇠, 대결쓰기 };
}

test('마감 기준일 전과 날짜 없는 회차는 기존 출력 유지, 차단 옵션은 개별 적용', t => {
  for (const 이름 of ['마감_20261216-2359', '마감_구판']) {
    const k = 마감시험(t, { 이름 });
    const 이전 = k.판정();
    assert.equal(이전.코드, 0);
    assert.equal('천장비교' in 이전 || 'vfx마감' in 이전, false);
    assert.equal('고단가관문건너뜀' in 이전, false);
    assert.deepEqual(이전, k.판정('--고단가관문건너뜀'));
    assert.equal(k.판정('--고단가관문건너뜀', '--vfx차단').고단가관문건너뜀, true);
    const 천장 = k.판정('--천장차단');
    assert.equal(천장.코드, 2);
    assert.equal(천장.천장비교.상태, '누락');
    assert.ok(!천장.vfx마감);
    process.env.SYNK_VFX차단 = '1';
    assert.equal(k.판정().vfx마감.상태, '누락');
    delete process.env.SYNK_VFX차단;
    process.env.SYNK_천장차단 = '1';
    assert.deepEqual(k.판정(), 천장);
    delete process.env.SYNK_천장차단;
    assert.equal(k.판정('--vfx차단').코드, 2);
    // 실제 구판에는 정지 그림 대조와 다른 납품본이 같은 편에 있다. 새 관문으로 소급 차단하지 않는다.
    k.쓰기('../최상급_20261124-2359/정답.json', { 판: { A: { 누구: '우리', 종류: '그림' } } });
    k.쓰기('../최상급_20261124-2359/기록.json', { 통과: false, 눈: [] });
    k.마감쓰기({ ...k.매니페스트, ae: { skipped: true } });
    assert.deepEqual(k.판정(), 이전);
    assert.equal(k.판정('--천장차단').천장비교.상태, '미통과');
    assert.equal(k.판정('--천장차단').vfx마감, undefined);
    assert.equal(k.판정('--vfx차단').vfx마감.상태, 'AE건너뜀');
    assert.equal(k.판정('--vfx차단').천장비교, undefined);
  }
  const 굽기전 = 마감시험(t, { 이름: '굽기전_20261217-1010' });
  assert.equal(굽기전.판정('--천장차단', '--vfx차단').코드, 0);
});

test('신규 마감은 두 증거를 모두 요구하고 비상 해제도 기존 모션색 검사를 끄지 않는다', t => {
  const k = 마감시험(t);
  const r = k.판정();
  assert.equal(r.코드, 2);
  for (const s of [r.천장비교, r.vfx마감]) assert.deepEqual([s.상태, s.볼것], ['누락', 1]);
  const 보고 = 글(실행([k.파일]));
  assert.match(보고, /맞대결심사\.mjs 준비 --편 .* --우리 /);
  assert.match(보고, /마감레일\.mjs --계획초안 /);
  assert.doesNotMatch(보고, /[A-Z]:[\\/]+Users|\/home\//i);
  const 건너뜀 = k.판정('--고단가관문건너뜀');
  assert.deepEqual([건너뜀.코드, 건너뜀.고단가관문건너뜀], [0, true]);
  assert.deepEqual(k.판정('--고단가관문건너뜀', '--천장차단'), 건너뜀);
  const 경고 = '[주의] 고단가 마감 관문(천장 비교 · AE 마감)을 건너뛰었다(--고단가관문건너뜀 / SYNK_고단가마감관문=끔)';
  assert.ok(실행([k.파일, '--고단가관문건너뜀']).줄.includes(경고));
  process.env.SYNK_고단가마감관문 = '끔';
  assert.deepEqual(k.판정(), 건너뜀);
  assert.ok(실행([k.파일]).줄.includes(경고));
  k.쓰기('판/모션색/결과.json', 모션결과('a'.repeat(64)));
  const 차단 = 실행([k.파일]);
  assert.equal(차단.코드, 2);
  assert.match(글(차단), /모션색/);
});

test('신규 마감 직시청 명령은 작업 폴더 안의 결과 파일을 복사 가능한 상대 경로로 안내한다', t => {
  const k = 마감시험(t);
  k.쓰기('직시청_결과.json', 직시청결과(k.해시));
  const cwd = process.cwd();
  try {
    process.chdir(k.편);
    const 보고 = 글(실행([k.파일]));
    assert.ok(보고.includes('node tools/영상관문대조.js "검수/마감_20261217-0000/결과.json" --직시청확인'));
    assert.doesNotMatch(보고, /[A-Z]:[\\/]+Users|\/home\//i);
  } finally {
    process.chdir(cwd);
  }
});

test('예외는 공백을 뺀 5자 이상만 허용하고 이번 회차가 읽은 컷표를 따른다', t => {
  const k = 마감시험(t, { 결과: { 컷표: '../../실제.json' } });
  k.표({ 천장비교제외: '기본표 예외 사유', vfx제외: '기본표 예외 사유' });
  for (const 사유 of ['가 나 다 라', '', 12345, true, ['다섯글자이상']]) {
    k.쓰기('../../실제.json', { 편: { 천장비교제외: 사유, vfx제외: 사유 } });
    const r = k.판정();
    assert.equal(r.코드, 2);
    assert.equal(r.천장비교.상태, '누락');
    assert.equal(r.vfx마감.상태, '누락');
  }
  k.쓰기('../../실제.json', { 편: { 천장비교제외: '내부 확인용', vfx제외: '빠른 검토용' } });
  const r = k.판정();
  assert.equal(r.코드, 0);
  assert.deepEqual([r.천장비교.상태, r.vfx마감.상태, r.vfx마감.볼것], ['예외', '예외', 0]);
  assert.match(글(실행([k.파일])), /내부 확인용/);
});

test('맞대결은 이번 비레퍼런스의 봉인과 실제 경기, 유효 투표가 필요하며 깨진 파일은 예외로 통과하지 않는다', t => {
  const k = 마감시험(t);
  k.표({ 천장비교제외: '비교 면제 사유', vfx제외: '마감 면제 사유' });
  k.대결쓰기();
  assert.equal(k.판정().코드, 0);
  assert.equal(k.판정().천장비교.상태, '확인');
  const 후보 = k.열쇠.candidates[0], 순위 = k.집계.ranking[0];
  for (const [표, 답, 상태] of [
    [{ votes: 0 }, {}, '미통과'], [{ judges: [] }, {}, '미통과'], [{ ranking: [{ ...순위, games: 0 }] }, {}, '미통과'],
    [{ ranking: [] }, {}, '미통과'], [{ votes: '1' }, {}, '깨짐'], [{ schema: 'wrong' }, {}, '깨짐'],
    [{ bracketId: '다른 대진' }, {}, '깨짐'], [{}, { candidates: [{ ...후보, isReference: true }] }, '해시불일치'],
    [{}, { candidates: [{ ...후보, sha256: 'b'.repeat(64), file: k.최종 }] }, '해시불일치'],
    [{ ranking: [{ ...순위, sha256: 'b'.repeat(64) }] }, {}, '해시불일치'],
  ]) {
    k.대결쓰기({ ...k.집계, ...표 }, { ...k.열쇠, ...답 });
    const r = k.판정();
    assert.deepEqual([r.코드, r.천장비교.상태], [2, 상태]);
  }
  k.대결쓰기('{');
  assert.equal(k.판정().천장비교.상태, '깨짐');
  for (const sha256 of [null, undefined]) {
    k.대결쓰기(k.집계, { ...k.열쇠, candidates: [{ ...후보, sha256, file: '../../최종.mp4' }] });
    const r = k.판정();
    assert.deepEqual([r.코드, r.천장비교.상태], [2, '해시불일치']);
  }
  k.대결쓰기();
  fs.writeFileSync(k.최종, '다시 인코딩한 영상');
  assert.equal(k.판정().천장비교.상태, '해시불일치');
});

test('맞대결심사가 생성한 열쇠와 투표 집계로 실제 마감 관문을 통과한다', async t => {
  const { createTournament, recordVote, rankTournament } = await import('../tools/맞대결심사.mjs');
  const k = 마감시험(t);
  k.마감쓰기();
  const outDir = path.join(k.편, '검수', '맞대결_20261217-1100');
  const { matches } = createTournament({ outDir, seed: 'gate', candidates: [
    { id: '우리', file: k.최종 }, { id: '기준', isReference: true, file: k.쓰기('../../기준.mp4', 'reference') },
  ] });
  recordVote({ outDir, matchId: matches[0].matchId, judge: '카본', winnerSymbol: 'A',
    axisWinners: { scrollStop: 'A', opticalRealism: 'B', impactRecall: 'A' },
    weakestMoment: '둘째 컷의 전환', preserveStrength: '첫 프레임의 대비', singleNextUpgrade: '마지막 컷을 줄인다' });
  assert.equal(rankTournament(outDir).votes, 1);
  const r = k.판정();
  assert.deepEqual([r.코드, r.천장비교.상태], [0, '확인']);
});

test('시각순으로 최신 미통과와 깨짐은 차단하고 해시가 다를 때만 이전 회차를 찾는다', t => {
  const k = 마감시험(t);
  k.마감쓰기();
  const 이전 = '맞대결_20261217-1100', 최신 = '최상급_20261217-1300';
  k.대결쓰기(k.집계, k.열쇠, 이전);
  const 확인 = (코드, 상태, 회차) => {
    const r = k.판정();
    assert.deepEqual([r.코드, r.천장비교.상태, r.천장비교.볼것, r.천장비교.회차], [코드, 상태, 코드 ? 1 : 0, 회차]);
  };
  확인(0, '확인', 이전);
  const 정답 = 해시 => k.쓰기('../' + 최신 + '/정답.json', { 판: { A: { 누구: '우리', 종류: '영상', 해시: [해시] } } });
  const 기록 = '../' + 최신 + '/기록.json';
  정답(k.해시);
  k.쓰기(기록, { 통과: false, 눈: [] });
  확인(2, '미통과', 최신);
  k.쓰기(기록, '{');
  확인(2, '깨짐', 최신);
  정답('a'.repeat(64));
  k.쓰기(기록, { 통과: false, 눈: [] });
  확인(0, '확인', 이전);
  fs.writeFileSync(k.최종, '다른 파일');
  확인(2, '해시불일치', 최신);
  // 접두어가 반대여도 더 늦은 맞대결이 먼저다.
  fs.writeFileSync(k.최종, 'mp4-v1');
  정답(k.해시);
  k.대결쓰기(k.집계, k.열쇠, '맞대결_20261217-1400');
  확인(0, '확인', '맞대결_20261217-1400');
});

test('최상급은 우리 영상 SHA-1, 판지문, 독립된 눈 둘의 통과를 대조한다', t => {
  const k = 마감시험(t);
  k.마감쓰기();
  const 정답 = { 판지문: '동일판', 판: {
    A: { 누구: '우리', 종류: '영상', 출처: [k.최종], 해시: [해시셈('sha1').update('mp4-v1').digest('hex')] },
    B: { 누구: '기준1', 종류: '영상', 해시: ['a'.repeat(40)] },
  } };
  const 눈 = (누가, 답, 통과 = true) => ({ 누가, 우리: 'A', 답, 통과 });
  const 기록 = { 판지문: '동일판', 통과: true, 눈: [눈('아스트라', 'A.md'), 눈('카본', 'B.md')] };
  const 쓰기 = (변경 = {}) => {
    k.쓰기('../최상급_20261217-1300/정답.json', 정답);
    k.쓰기('../최상급_20261217-1300/기록.json', { ...기록, ...변경 });
    return k.판정();
  };
  assert.equal(쓰기().코드, 0);
  assert.equal(쓰기().천장비교.방식, '최상급');
  const 원본 = k.쓰기('../../출처.mp4', 'mp4-v1');
  정답.판.A.출처 = [원본];
  fs.unlinkSync(k.최종);
  k.쓰기('판/판목록.json', { 최종지문: k.해시 });
  assert.equal(쓰기().코드, 0);
  k.쓰기('판/판목록.json', { 최종지문: 'c'.repeat(64) });
  assert.equal(쓰기().천장비교.상태, '해시불일치');
  fs.writeFileSync(k.최종, 'mp4-v1');
  for (const 변경 of [{ 통과: false }, { 판지문: '다른판' }, { 눈: [눈('아스트라'), 눈('GPT-6.3')] },
    { 눈: [눈('카본'), 눈('gemini')] }, { 눈: [눈('카본', 'same.md'), 눈('GPT', 'same.md')] },
    { 눈: [눈('카본'), 눈('아스트라', '', false)] }]) assert.equal(쓰기(변경).코드, 2);
  정답.판.A.해시 = [k.해시];
  assert.equal(쓰기().코드, 0);
  fs.writeFileSync(k.최종, '다른 영상');
  assert.equal(쓰기().천장비교.상태, '해시불일치');
});

test('AE 마감은 녹틴 테크노의 경고 있는 매니페스트도 받고 건너뜀, 색 미검증, 다른 MP4는 막는다', t => {
  const k = 마감시험(t);
  k.표({ vfx제외: '빈 마감만 예외' });
  k.대결쓰기();
  k.마감쓰기();
  const r = k.판정();
  assert.equal(r.코드, 0);
  assert.deepEqual([r.vfx마감.상태, r.vfx마감.mode, r.vfx마감.profile, r.vfx마감.볼것], ['확인', 'blender', 'delivery', 0]);
  const 납품 = { ...k.매니페스트, mode: 'ai-direct', files: { deliveryMp4: { sha256: k.해시 } } };
  k.마감쓰기(납품);
  assert.equal(k.판정().vfx마감.mode, 'ai-direct');
  for (const [변경, 상태] of [
    [{ ae: { skipped: true } }, 'AE건너뜀'], [{ ae: {} }, '깨짐'], [{ ae: null }, '깨짐'], [{ schema: 'wrong' }, '깨짐'],
    [{ colorVerified: false }, '색규격미검증'], [{ colorVerified: 'true' }, '색규격미검증'],
    [{ files: { deliveryMp4: { sha256: 'b'.repeat(64) } } }, '해시불일치'],
  ]) {
    k.마감쓰기({ ...납품, ...변경 });
    const 결과 = k.판정();
    assert.deepEqual([결과.코드, 결과.vfx마감.상태, 결과.vfx마감.볼것], [2, 상태, 1]);
  }
  k.마감쓰기('{');
  assert.equal(k.판정().vfx마감.상태, '깨짐');
  assert.equal(k.판정().코드, 2);
});

test('여러 마감은 대상 해시 우선, 같은 해시는 최신 우선이며 편의 지정 폴더가 있으면 그곳만 본다', t => {
  const k = 마감시험(t, { 최종없음: true, 판목록: { 최종지문: 해시값('mp4-v1') } });
  k.대결쓰기();
  k.마감쓰기({ ...k.매니페스트, generatedAt: '2026-12-17T10:00:00Z' });
  k.마감쓰기({ ...k.매니페스트, files: {}, generatedAt: '2026-12-18T10:00:00Z' }, 'vfx_마감_모노');
  assert.equal(k.판정().코드, 0);
  k.마감쓰기({ ...k.매니페스트, ae: { skipped: true }, generatedAt: '2026-12-17T12:00:00Z' }, 'vfx_마감_다시');
  assert.equal(k.판정().vfx마감.상태, 'AE건너뜀');
  k.표({ vfx마감폴더: '별도' });
  assert.equal(k.판정().vfx마감.상태, '누락');
  k.마감쓰기(k.매니페스트, '별도');
  assert.equal(k.판정().코드, 0);
  k.쓰기('판/판목록.json', {});
  const r = k.판정();
  assert.equal(r.코드, 2);
  assert.equal(r.vfx마감.상태, '해시불일치');
  assert.equal(r.천장비교.상태, '해시불일치');
});

const 모션결과 = (해시, 덧 = {}) => ({
  schema: 'synk-motion-color-gate/v1', video: '최종.mp4', videoSha256: 해시, engine: 'numpy-blockmatch',
  summary: { pass: false, motionCount: 1, flickerCount: 0, colorJumpCount: 1, focusWindows: [{ startSec: 1.25, endSec: 2.75, reason: 'color_jump' }, { startSec: 3, endSec: 4, reason: 'direction_reversal' }] }, ...덧,
});
const 걷기P1 = { startSec: 3.1, endSec: 3.9, cutId: 'C2', category: 'walk_direction', severity: 'P1', observedEvidence: '인물이 뒤로 걷는데 발은 앞으로 딛는다' };
const 직시청결과 = (해시, 덧 = {}) => ({
  schema: 'synk-native-watch/v1', video: '최종.mp4', videoSha256: 해시, dryRun: false, watched: true, model: 'gemini-4-carbon',
  findings: [걷기P1, { startSec: 0.5, endSec: 0.6, cutId: 'C1', category: 'color_jump', severity: 'P2', observedEvidence: '한 프레임 번쩍임' }], rejected: [], strippedFields: [], pass: false, ...덧,
});
// GA6 — --직시청확인은 「W<n>@<지적지문 앞 8자리>」 꼴만 받는다
const 태그 = (n, f) => `W${n}@${직시청지문(f).slice(0, 8)}`;
const 차단끔 = () => { const 옛 = process.env.SYNK_직시청차단; delete process.env.SYNK_직시청차단; return () => { if (옛 === undefined) delete process.env.SYNK_직시청차단; else process.env.SYNK_직시청차단 = 옛; }; };

test('마감 모션색 — 판/모션색/결과.json 해시가 지금 최종 MP4와 맞으면 통과(의심 구간 요약), MP4를 재인코딩해 바뀌면 끝 코드 2(해시불일치)', () => {
  const 되돌림 = 차단끔();
  const k = 마감회차();
  try {
    k.쓰기('판/모션색/결과.json', 모션결과(해시값(Buffer.from('mp4-v1'))));
    const 됨 = 실행([k.파일]);
    assert.equal(됨.코드, 0, 글(됨));
    assert.match(글(됨), /모션색\(해시 일치\): 움직임 1 · 플리커 0 · 색 튐 1 · 의심 구간 2/);
    assert.match(글(됨), /1\.25–2\.75초 color_jump/);
    assert.match(글(됨), /3\.00–4\.00초 direction_reversal/);
    const j = JSON.parse(실행([k.파일, '--json']).줄[0]);
    assert.equal(j.모션색.상태, '확인');
    assert.equal(j.모션색.focusWindows.length, 2);
    assert.equal(j.모션색.pass, false);
    assert.ok(!('직시청' in j));
    // 재인코딩 — 같은 자리의 MP4가 다른 바이트가 된다
    fs.writeFileSync(k.최종, 'mp4-v2-reencoded');
    const 틀림 = 실행([k.파일]);
    assert.equal(틀림.코드, 2, 글(틀림));
    assert.match(글(틀림), /최종 MP4가 바뀌어 모션색 계측 해시가 어긋난다 — 다시 계측 필요/);
    assert.equal(JSON.parse(실행([k.파일, '--json']).줄[0]).모션색.상태, '해시불일치');
    // 깨진 JSON · 다른 schema도 통과가 아니다(모션색/결과.json 자리도 읽는다)
    fs.rmSync(path.join(k.폴더, '판'), { recursive: true });
    k.쓰기('모션색/결과.json', '{');
    assert.equal(실행([k.파일]).코드, 2);
    k.쓰기('모션색/결과.json', 모션결과(해시값(Buffer.from('mp4-v2-reencoded')), { schema: 'x' }));
    const 스키마 = 실행([k.파일, '--json']);
    assert.equal(스키마.코드, 2);
    assert.equal(JSON.parse(스키마.줄[0]).모션색.상태, '깨짐');
  } finally { k.치우기(); 되돌림(); }
});

test('마감 모션색 — 최종 파일이 없으면 판/판목록.json 「최종지문」을 기준 해시로 쓰고, 둘 다 없으면 기준해시없음으로 막는다(GC2)', () => {
  const 되돌림 = 차단끔();
  const 해시 = 'c'.repeat(64);
  const k = 마감회차({ 최종없음: true, 판목록: { 최종지문: 해시 } });
  try {
    k.쓰기('판/모션색/결과.json', 모션결과(해시));
    assert.equal(실행([k.파일]).코드, 0);
    k.쓰기('판/모션색/결과.json', 모션결과('d'.repeat(64)));
    assert.equal(실행([k.파일]).코드, 2);
    fs.writeFileSync(path.join(k.폴더, '판', '판목록.json'), JSON.stringify({}));
    // GC2(12-08 GPT 6.2 교차 검수) — 기준 해시가 없으면 해시 일치로 치지 않고 막는다(예전에는 대조 없이 통과였다)
    const 없음 = 실행([k.파일]);
    assert.equal(없음.코드, 2, 글(없음));
    assert.match(글(없음), /모션색: 납품 후보 MP4의 기준 해시가 없다/);
    assert.equal(JSON.parse(실행([k.파일, '--json']).줄[0]).모션색.상태, '기준해시없음');
  } finally { k.치우기(); 되돌림(); }
});

test('마감 직시청 — watched 아님 · 드라이런 · 무효 답 · 해시 불일치 · 깨진 JSON은 모두 끝 코드 2', () => {
  const 되돌림 = 차단끔();
  const k = 마감회차();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  try {
    const 경우 = [
      [직시청결과(해시, { watched: false, findings: [], skippedReason: '집중만 · 선계측 의심 구간 없음' }), '미시청무효', /실제로 시청하지 않았다/],
      [직시청결과(해시, { dryRun: true, watched: undefined }), '미시청무효', /드라이런/],
      [직시청결과(해시, { invalidResponse: true, error: 'bad', findings: [] }), '미시청무효', /시청자 답이 무효다/],
      [직시청결과('e'.repeat(64), { findings: [] }), '해시불일치', /최종 MP4가 교체되어 직시청 해시가 불일치한다 — 재시청 필요/],
      [직시청결과(undefined, { findings: [] }), '깨짐', /videoSha256이 64자리 hex가 아니다/],
      ['{', '깨짐', /직시청 결과를 읽지 못했다/],
      [{ ...직시청결과(해시), schema: 'synk-native-watch-request/v1' }, '깨짐', /schema가 synk-native-watch\/v1가 아니다/],
    ];
    for (const [값, 상태, 말] of 경우) {
      k.쓰기('직시청/직시청_결과.json', 값);
      const r = 실행([k.파일]);
      assert.equal(r.코드, 2, `${상태}: ${글(r)}`);
      assert.match(글(r), 말);
      assert.equal(JSON.parse(실행([k.파일, '--json']).줄[0]).직시청.상태, 상태);
    }
    // 정상(P1 없음)이면 0
    k.쓰기('직시청/직시청_결과.json', 직시청결과(해시, { findings: [], pass: true }));
    assert.equal(실행([k.파일]).코드, 0);
  } finally { k.치우기(); 되돌림(); }
});

test('마감 직시청 — 미확인 P1: 관찰 모드는 [직시청 관찰 경고] + 끝 코드 0, --직시청차단 · SYNK_직시청차단=1은 2, 「확정」은 관찰 모드도 2, 같은 지문의 「기각」만 닫는다(「고쳐짐」 없음)', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  // 임시 경로에 우연히 W2가 들어가도 판정 번호와 구별해야 한다.
  const k = 마감회차({ 이름: '마감_20261208-1000_W2', 결과: { 지적: [지적('F1', 'C2', 'P1', '유지')] } });
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시));
    const 관찰 = 실행([k.파일]);
    assert.equal(관찰.코드, 0, 글(관찰));
    assert.match(글(관찰), /\[직시청 관찰 경고\] 판정하지 않은 직시청 P0 · P1 1건/);
    const W1 = 태그(1, 걷기P1);
    assert.ok(글(관찰).includes(`${W1} 3.10–3.90초 · walk_direction · P1 · C2 · 인물이 뒤로 걷는데 발은 앞으로 딛는다 (기존 검수 열린 P0 · P1과 같은 컷)`), 글(관찰));
    assert.ok(글(관찰).includes(`--직시청확인 "${W1}=확정|기각:<까닭>"`), '안내는 지문 태그 꼴이다');
    assert.ok(글(관찰).includes(k.파일), '안내에는 검사 결과 경로가 들어간다');
    assert.doesNotMatch(글(관찰).replaceAll(k.파일, '<결과 경로>'), /W2/, 'P2는 번호를 붙이지 않는다');
    const 관찰j = JSON.parse(실행([k.파일, '--json']).줄[0]).직시청;
    assert.equal(관찰j.항목.length, 1, 'P2는 판정 목록에 넣지 않는다');
    assert.deepEqual([관찰j.상태, 관찰j.모드, 관찰j.미처리, 관찰j.차단, 관찰j.항목[0].기존검수일치], ['확인', '관찰', ['W1'], [], true]);

    const 차단 = 실행([k.파일, '--직시청차단']);
    assert.equal(차단.코드, 2, 글(차단));
    assert.match(글(차단), /\[직시청 차단\]/);
    process.env.SYNK_직시청차단 = '1';
    assert.equal(실행([k.파일]).코드, 2, 'SYNK_직시청차단=1');
    delete process.env.SYNK_직시청차단;

    const 확정 = 실행([k.파일, '--직시청확인', `${W1}=확정:실제 걷기 역전 확인`]);
    assert.equal(확정.코드, 2, 글(확정));
    assert.ok(글(확정).includes(`결과.json에 직시청 판정 1줄을 적었다: ${W1} 확정`), 글(확정));
    const 적힌 = JSON.parse(fs.readFileSync(k.파일, 'utf8')).직시청확인;
    assert.equal(적힌.length, 1);
    assert.deepEqual({ ...적힌[0], 시각: undefined }, {
      번호: 'W1', 상태: '확정', 까닭: '실제 걷기 역전 확인', 영상해시: 해시, 지적지문: 직시청지문(걷기P1), 시각: undefined,
      항목메타: { 범주: 'walk_direction', 심각도: 'P1', 컷: 'C2', 시작초: 3.1, 끝초: 3.9 },
    });
    assert.ok(!Number.isNaN(Date.parse(적힌[0].시각)), '시각을 남긴다');
    assert.equal(실행([k.파일]).코드, 2, '확정은 관찰 모드에서도 막는다');
    assert.ok(!fs.readdirSync(k.폴더).some(n => n.endsWith('.대조-임시')), '원자 쓰기 — 임시 파일이 남지 않는다');

    // GA9 — 「고쳐짐」은 받지 않는다(같은 MP4의 결함을 손으로 닫는 구멍). 결과.json은 한 바이트도 바뀌지 않는다
    const 고침전 = fs.readFileSync(k.파일);
    const 고침 = 실행([k.파일, '--직시청차단', '--직시청확인', `${W1}=고쳐짐:재렌더 확인`]);
    assert.equal(고침.코드, 1, 글(고침));
    assert.match(글(고침), /「고쳐짐」은 적지 않는다/);
    assert.ok(fs.readFileSync(k.파일).equals(고침전));
    assert.equal(실행([k.파일]).코드, 2, '확정은 그대로 막는다');
    // 같은 지문의 기각은 그 확정 기록을 바꿔 닫는다
    const 기각 = 실행([k.파일, '--직시청차단', '--직시청확인', `${W1}=기각:다시 보니 오탐`]);
    assert.equal(기각.코드, 0, 글(기각));
    assert.equal(JSON.parse(fs.readFileSync(k.파일, 'utf8')).직시청확인.length, 1, '같은 (영상해시 · 지적지문)은 새 줄로 바꾼다');
    assert.ok(글(실행([k.파일])).includes(`${W1} 3.10–3.90초`) && /→ 기각: 다시 보니 오탐/.test(글(실행([k.파일]))));
    // GA6 — 지문 태그 없는 맨 번호는 받지 않는다
    for (const 맨 of ['1=기각:오탐', 'W1=기각:오탐']) {
      const r = 실행([k.파일, '--직시청확인', 맨]);
      assert.equal(r.코드, 1, 맨);
      assert.match(글(r), /지문 태그가 없다: .*"W1@<지문앞8자리>=확정\|기각:<까닭>"/);
    }

    // 틀린 꼴 · 없는 번호는 적지 않고 끝 코드 1
    assert.equal(실행([k.파일, '--직시청확인', 'W2@00000000=확정:없음']).코드, 1);
    assert.equal(실행([k.파일, '--직시청확인', `${W1}=몰라:x`]).코드, 1);
    assert.equal(실행([k.파일, '--직시청확인']).코드, 1);
  } finally { k.치우기(); 되돌림(); }
});

test('마감 직시청 — 다른 MP4를 보고 적은 판정은 새 직시청에 쓰지 않고, 직시청 파일이 사라졌는데 판정만 남으면 끝 코드 2', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차({ 결과: { 직시청확인: [{ 번호: 'W1', 판정: '고쳐짐', 까닭: '옛 판', videoSha256: 'f'.repeat(64) }] } });
  try {
    assert.equal(실행([k.파일]).코드, 2, '판정만 있고 직시청 증거가 없다');
    k.쓰기('직시청_결과.json', 직시청결과(해시));
    assert.equal(실행([k.파일, '--직시청차단']).코드, 2, '다른 해시로 적은 고쳐짐은 이번 W1을 닫지 않는다');
  } finally { k.치우기(); 되돌림(); }
});

// ── GPT 6.2 교차 검수(12-08 video-wiring-final) 회귀 — GB2 · GB3 · GB4 · GC1 · GC2 · GC3 · GC5 · GC6 · GC7 · GC8 ──
const { spawn: 띄우기 } = require('node:child_process');
const 대조도구 = path.join(__dirname, '..', 'tools', '영상관문대조.js');
const 바이트 = 파일 => fs.readFileSync(파일);
const 음성P1 = { startSec: 1.0, endSec: 1.4, cutId: 'C1', category: 'av_sync', severity: 'P1', observedEvidence: '입모양이 소리보다 늦다' };

test('GB2 — 결과.json 「최종」 실물 MP4와 판목록 「최종지문」이 둘 다 있으면 교체된 실물 MP4 해시가 먼저다', () => {
  const 되돌림 = 차단끔();
  const 옛해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차({ 최종내용: 'mp4-v2-교체', 판목록: { 최종지문: 옛해시 } });
  const 새해시 = 해시값(Buffer.from('mp4-v2-교체'));
  try {
    k.쓰기('판/모션색/결과.json', 모션결과(옛해시));
    const 옛 = 실행([k.파일, '--json']);
    assert.equal(옛.코드, 2);
    const 옛j = JSON.parse(옛.줄[0]).모션색;
    assert.deepEqual([옛j.상태, 옛j.대상해시, 옛j.출처], ['해시불일치', 새해시, '최종 파일'], '판목록의 옛 최종지문으로 통과시키지 않는다');
    k.쓰기('판/모션색/결과.json', 모션결과(새해시));
    assert.equal(실행([k.파일]).코드, 0);
  } finally { k.치우기(); 되돌림(); }
});

test('GB3 — 없는 W2를 적으면 끝 코드 1이고 결과.json은 한 바이트도 바뀌지 않는다', () => {
  const 되돌림 = 차단끔();
  const k = 마감회차();
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v1'))));
    const 전 = 바이트(k.파일);
    const r = 실행([k.파일, '--직시청확인', 'W2@00000000=확정:없음']);
    assert.equal(r.코드, 1);
    assert.match(글(r), /「W2」은 직시청 P0 · P1\(1건\) 번호가 아니다/);
    assert.ok(바이트(k.파일).equals(전), '결과.json 바이트가 그대로다');
    assert.ok(!fs.readdirSync(k.폴더).some(n => n.includes('.대조-임시')), '임시 파일이 남지 않는다');
  } finally { k.치우기(); 되돌림(); }
});

test('GC1 · GB4 — 같은 MP4를 다시 시청해 W1이 다른 지적(색 튐 → 음성 싱크)이 되면 이전 W1 판정은 새 W1을 닫지 못한다. 지적지문 없는 옛 기록도 쓰지 않는다', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차();
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시));
    assert.equal(실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=기각:오탐`]).코드, 0);
    assert.equal(실행([k.파일, '--직시청차단']).코드, 0, '같은 지적이면 기각이 닫는다');
    const 걷기기록 = JSON.parse(fs.readFileSync(k.파일, 'utf8')).직시청확인[0];
    assert.equal(걷기기록.지적지문, 직시청지문(걷기P1));
    // 재시청 — 같은 해시인데 W1이 음성 싱크 지적이 됐다
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [음성P1] }));
    const 새 = 실행([k.파일, '--직시청차단', '--json']);
    assert.equal(새.코드, 2, '옛 W1 기각이 새 W1을 닫지 않는다');
    const 항목 = JSON.parse(새.줄[0]).직시청.항목;
    assert.deepEqual([항목[0].번호, 항목[0].판정, 항목[0].지적지문], ['W1', '', 직시청지문(음성P1)]);
    assert.notEqual(직시청지문(음성P1), 직시청지문(걷기P1));
    // 지적지문이 없는 옛 꼴 기각 기록(같은 해시 · 같은 번호)도 fail-closed — 지문 있는 걷기 기록은 덮어쓰지 않고 그대로 둔 채 뒤에 붙인다(GA5)
    const r = JSON.parse(fs.readFileSync(k.파일, 'utf8'));
    r.직시청확인 = [...r.직시청확인, { 번호: 'W1', 판정: '기각', 까닭: '옛 꼴', videoSha256: 해시 }, { 번호: 'W1', 상태: '기각', 까닭: '지문 없음', 영상해시: 해시 }];
    fs.writeFileSync(k.파일, JSON.stringify(r));
    assert.equal(실행([k.파일, '--직시청차단']).코드, 2, '지적지문 없는 기각 기록 · 다른 지문의 걷기 기각은 새 W1을 닫지 않는다');
    // 옛 걷기 W1 태그로는 새 W1에 적지 못한다(GA6 — 지문 불일치)
    const 옛태그 = 실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=기각:옛 번호`]);
    assert.equal(옛태그.코드, 1);
    assert.match(글(옛태그), /지문 태그가 지금 W1.*과 맞지 않는다/);
    // 새 음성 W1에 적으면 닫히고, 실제 저장 코드가 다른 지문의 옛 걷기 W1 기록을 지우지 않는다(GA5)
    assert.equal(실행([k.파일, '--직시청확인', `${태그(1, 음성P1)}=기각:싱크 맞음`]).코드, 0);
    assert.equal(실행([k.파일, '--직시청차단']).코드, 0);
    const 남은 = JSON.parse(fs.readFileSync(k.파일, 'utf8')).직시청확인;
    assert.deepEqual(남은[0], 걷기기록, '지문 있는 옛 걷기 W1 기록이 그대로 남는다');
    assert.equal(남은.length, 4, '걷기 · 옛 꼴 둘 · 새 음성');
    assert.equal(남은[3].지적지문, 직시청지문(음성P1));
  } finally { k.치우기(); 되돌림(); }
});

test('GC2 — 기준 해시(최종 파일 · 판목록 최종지문)가 없는데 직시청 증거가 있으면 기준해시없음 · 끝 코드 2이고, --직시청확인도 적지 않는다', () => {
  const 되돌림 = 차단끔();
  const k = 마감회차({ 최종없음: true });
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v1')), { findings: [] }));
    const r = 실행([k.파일, '--json']);
    assert.equal(r.코드, 2);
    assert.equal(JSON.parse(r.줄[0]).직시청.상태, '기준해시없음');
    assert.match(글(실행([k.파일])), /직시청: 납품 후보 MP4의 기준 해시가 없다/);
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v1'))));
    const 전 = 바이트(k.파일);
    const 적기 = 실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=기각:오탐`]);
    assert.equal(적기.코드, 1);
    assert.match(글(적기), /기준 해시가 없다/);
    assert.ok(바이트(k.파일).equals(전));
  } finally { k.치우기(); 되돌림(); }
});

test('GC3 — 모션색 · 직시청 결과의 필수 칸(summary.pass · focusWindows · videoSha256 · findings 배열 · watched)이 깨지면 깨짐 · 끝 코드 2', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차();
  try {
    for (const [값, 말] of [
      [모션결과(해시, { summary: { focusWindows: [] } }), /summary\.pass가 참 · 거짓이 아니다/],
      [모션결과(해시, { summary: { pass: true, focusWindows: {} } }), /summary\.focusWindows가 배열이 아니다/],
      [모션결과(해시, { summary: null }), /summary가 객체가 아니다/],
      [모션결과('abc'), /videoSha256이 64자리 hex가 아니다/],
      [[], /객체가 아니다/],
    ]) {
      k.쓰기('판/모션색/결과.json', 값);
      const r = 실행([k.파일, '--json']);
      assert.equal(r.코드, 2, JSON.stringify(값));
      const m = JSON.parse(r.줄[0]).모션색;
      assert.equal(m.상태, '깨짐');
      assert.match(m.까닭, 말);
    }
    k.쓰기('판/모션색/결과.json', 모션결과(해시.toUpperCase()));
    assert.equal(JSON.parse(실행([k.파일, '--json']).줄[0]).모션색.상태, '확인', '대문자 hex도 같은 해시다');
    fs.rmSync(path.join(k.폴더, '판'), { recursive: true });
    for (const [값, 상태, 말] of [
      [직시청결과(해시, { findings: undefined }), '깨짐', /findings가 배열이 아니다/],
      [직시청결과(해시, { findings: [null] }), '깨짐', /객체가 아닌 항목/],
      [직시청결과(해시, { findings: {} }), '깨짐', /findings가 배열이 아니다/],
      [직시청결과(해시, { watched: 'yes' }), '미시청무효', /실제로 시청하지 않았다/],
    ]) {
      k.쓰기('직시청_결과.json', 값);
      const r = 실행([k.파일, '--json']);
      assert.equal(r.코드, 2, JSON.stringify(값));
      const w = JSON.parse(r.줄[0]).직시청;
      assert.equal(w.상태, 상태);
      assert.match(w.까닭, 말);
    }
  } finally { k.치우기(); 되돌림(); }
});

test('GC5 — --직시청확인은 직시청 결과가 지금 MP4 해시 · 실제 시청 · 정상 모양일 때만 적고, 다른 해시의 기록은 지우지 않는다', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const 옛기록 = { 번호: 'W1', 상태: '확정', 까닭: '옛 MP4', 영상해시: 'f'.repeat(64), 지적지문: 직시청지문(걷기P1), 시각: '2026-12-07T00:00:00.000Z' };
  const k = 마감회차({ 결과: { 직시청확인: [옛기록] } });
  try {
    for (const [값, 말] of [
      [직시청결과('e'.repeat(64)), /영상 해시가 지금 납품 후보 MP4와 달라 적지 않았다/],
      [직시청결과(해시, { dryRun: true }), /시청 증거가 아니라 적지 않았다 — 드라이런/],
      [직시청결과(해시, { watched: false }), /실제로 시청하지 않았다/],
      [직시청결과(해시, { invalidResponse: true }), /시청자 답이 무효다/],
      [직시청결과(해시, { findings: 'x' }), /모양이 깨져 적지 않았다/],
      [{ ...직시청결과(해시), schema: 'x' }, /schema가 synk-native-watch\/v1가 아니다/],
    ]) {
      k.쓰기('직시청_결과.json', 값);
      const 전 = 바이트(k.파일);
      const r = 실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=기각:오탐`]);
      assert.equal(r.코드, 1, JSON.stringify(값).slice(0, 80));
      assert.match(글(r), 말);
      assert.ok(바이트(k.파일).equals(전), '한 바이트도 쓰지 않는다');
    }
    k.쓰기('직시청_결과.json', 직시청결과(해시));
    assert.equal(실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=기각:오탐`]).코드, 0);
    assert.equal(실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=확정:다시 보니 맞다`]).코드, 2);
    const 기록 = JSON.parse(fs.readFileSync(k.파일, 'utf8')).직시청확인;
    assert.deepEqual(기록[0], 옛기록, '다른 영상해시의 기록은 그대로 남는다');
    assert.equal(기록.length, 2, '같은 (영상해시 · 번호 · 지적지문)만 새 줄로 바꾼다');
    assert.deepEqual([기록[1].상태, 기록[1].영상해시], ['확정', 해시]);
  } finally { k.치우기(); 되돌림(); }
});

test('GC7 — 확정 W1은 고친 뒤 재렌더 · 재시청한 MP4에서 결함이 사라지면(findings: [] · 새 해시) 판정 없이 풀리고, 안내도 그 길을 먼저 말한다', () => {
  const 되돌림 = 차단끔();
  const k = 마감회차();
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v1'))));
    const 확정 = 실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=확정:실제 역전`]);
    assert.equal(확정.코드, 2);
    assert.match(글(확정), /고친 뒤 재렌더 · 재시청한 MP4에서 결함이 사라지면 새 직시청 결과\(findings: \[\], 새 videoSha256\)만으로 자동 해소되며, 현재 시청본의 판정만 바꿀 때 --직시청확인 "W1@<지문앞8자리>=확정\|기각:<까닭>"을 쓴다\(「고쳐짐」은 없다\)/);
    // 재렌더 → 새 MP4 · 새 직시청(0건)
    fs.writeFileSync(k.최종, 'mp4-v2-재렌더');
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v2-재렌더')), { findings: [], pass: true }));
    for (const 덧 of [[], ['--직시청차단']]) {
      const r = 실행([k.파일, ...덧]);
      assert.equal(r.코드, 0, `옛 해시의 확정 기록은 새 MP4를 막지 않는다 ${덧}: ${글(r)}`);
    }
    assert.equal(JSON.parse(fs.readFileSync(k.파일, 'utf8')).직시청확인.length, 1, '옛 기록은 지우지 않고 남는다');
    // 같은 MP4로 다시 본 직시청에 같은 결함이 남았으면 옛 MP4의 확정은 이어지지 않지만 미처리로 다시 판정을 받는다
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v2-재렌더'))));
    assert.equal(실행([k.파일, '--직시청차단']).코드, 2);
  } finally { k.치우기(); 되돌림(); }
});

function 다시마감회차() {
  const k = 마감회차();
  const 앞폴더 = path.join(k.편, '검수', '마감_20261207-0900');
  fs.mkdirSync(앞폴더, { recursive: true });
  const 앞파일 = path.join(앞폴더, '결과.json');
  fs.writeFileSync(앞파일, JSON.stringify({ 관문: '마감', 다시: false, 앞결과: '', 지적: [지적('F1', 'C2', 'P1', '유지')], 다시결과: [] }));
  fs.writeFileSync(k.파일, JSON.stringify({ 관문: '마감', 다시: true, 앞결과: 앞파일, 최종: k.최종, 컷: ['C2'], 지적: [], 다시결과: [] }));
  k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v1'))));
  return k;
}

test('GC8 — --적기와 --직시청확인을 함께 주면 둘 다 검증한 뒤 한 번에 쓰고, 어느 쪽이든 실패하면 결과.json은 한 바이트도 바뀌지 않는다', () => {
  const 되돌림 = 차단끔();
  const k = 다시마감회차();
  try {
    const 전 = 바이트(k.파일);
    const 직실패 = 실행([k.파일, '--적기', '지난 F1=고쳐짐:재렌더에서 고쳐짐', '--직시청확인', 'W2@00000000=확정:없음']);
    assert.equal(직실패.코드, 1, 글(직실패));
    assert.ok(바이트(k.파일).equals(전), '--적기가 맞아도 --직시청확인이 틀리면 아무것도 쓰지 않는다');
    const 적실패 = 실행([k.파일, '--적기', '지난 F9=고쳐짐:없는 번호', '--직시청확인', `${태그(1, 걷기P1)}=기각:오탐`]);
    assert.equal(적실패.코드, 1, 글(적실패));
    assert.ok(바이트(k.파일).equals(전), '--직시청확인이 맞아도 --적기가 틀리면 아무것도 쓰지 않는다');
    const 둘다 = 실행([k.파일, '--적기', '지난 F1=고쳐짐:재렌더에서 고쳐짐', '--직시청확인', `${태그(1, 걷기P1)}=기각:오탐`]);
    assert.equal(둘다.코드, 0, 글(둘다));
    assert.match(글(둘다), /검수 세션이 본 것 1줄을 적었다: 지난 F1 고쳐짐/);
    assert.ok(글(둘다).includes(`직시청 판정 1줄을 적었다: ${태그(1, 걷기P1)} 기각`), 글(둘다));
    const r = JSON.parse(fs.readFileSync(k.파일, 'utf8'));
    assert.deepEqual([r.다시결과.length, r.다시결과[0].번호, r.다시결과[0].상태], [1, '지난 F1', '고쳐짐']);
    assert.deepEqual([r.직시청확인.length, r.직시청확인[0].상태], [1, '기각']);
    assert.ok(!fs.readdirSync(k.폴더).some(n => n.includes('.대조-임시')));
  } finally { k.치우기(); 되돌림(); }
});

test('GC6 — 여러 대조 프로세스가 같은 결과.json에 동시에 적어도 OS 잠금 안에서 차례로 읽고 고쳐 한 줄도 잃지 않고, 임시 파일이 남지 않는다', async () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차();
  try {
    const 여럿 = Array.from({ length: 6 }, (_, i) => ({ ...걷기P1, startSec: i + 0.1, endSec: i + 0.9, observedEvidence: `${i}번 장면에서 뒤로 걷는다` }));
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: 여럿 }));
    const 환경 = { ...process.env };
    delete 환경.SYNK_직시청차단;
    const 끝들 = await Promise.all(여럿.map((_, i) => new Promise((풀림, 거절) => {
      const c = 띄우기(process.execPath, [대조도구, k.파일, '--직시청확인', `${태그(i + 1, 여럿[i])}=기각:동시 ${i}`], { env: 환경, stdio: ['ignore', 'pipe', 'pipe'] });
      let 나감 = '';
      c.stdout.on('data', d => { 나감 += d; });
      c.stderr.on('data', d => { 나감 += d; });
      c.on('error', 거절);
      c.on('close', 코드 => 풀림({ 코드, 나감 }));
    })));
    for (const x of 끝들) assert.equal(x.코드, 0, x.나감);
    const 기록 = JSON.parse(fs.readFileSync(k.파일, 'utf8')).직시청확인;
    assert.deepEqual(기록.map(x => x.번호).sort(), ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'], '동시에 적어도 잃어버린 판정이 없다');
    assert.ok(!fs.readdirSync(k.폴더).some(n => n.includes('.대조-임시')), '고유 임시 파일이 남지 않는다');
    assert.equal(실행([k.파일, '--직시청차단']).코드, 0);
  } finally { k.치우기(); 되돌림(); }
});

// ── GPT 6.2 SOL MAX 증분 재검수(12-08 video-wiring-final-r2) 회귀 — GA1 · GA2 · GA6 · GA7 · GA9 ──
test('GA7 — 모션색 focusWindows 원소 · 직시청 findings 원소가 하나라도 깨지면(null · 등급 빠짐 · 구간 거꾸로 · 근거 빈칸) 깨짐 · 끝 코드 2', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차();
  const 창 = { startSec: 1, endSec: 2, reason: 'color_jump' };
  try {
    for (const [창들, 말] of [
      [[null], /focusWindows\[0\]가 객체가 아니다/],
      [[창, []], /focusWindows\[1\]가 객체가 아니다/],
      [[{ ...창, startSec: '1' }], /유한한 수가 아니다/],
      [[{ ...창, endSec: Infinity }], /유한한 수가 아니다/],
      [[{ ...창, startSec: 3, endSec: 2 }], /endSec가 startSec보다 앞이다/],
      [[{ startSec: 1, endSec: 2 }], /reason이 문자열이 아니다/],
    ]) {
      k.쓰기('판/모션색/결과.json', 모션결과(해시, { summary: { pass: false, focusWindows: 창들 } }));
      const r = 실행([k.파일, '--json']);
      assert.equal(r.코드, 2, JSON.stringify(창들));
      const m = JSON.parse(r.줄[0]).모션색;
      assert.equal(m.상태, '깨짐');
      assert.match(m.까닭, 말);
    }
    fs.rmSync(path.join(k.폴더, '판'), { recursive: true });
    const { severity: _없음, ...등급없음 } = 걷기P1;
    for (const [findings, 말] of [
      [[걷기P1, null], /findings\[1\]에 객체가 아닌 항목/],
      [[등급없음], /findings\[0\]의 severity가 P0 · P1 · P2가 아니다/],
      [[{ ...걷기P1, severity: null }], /severity가 P0 · P1 · P2가 아니다/],
      [[{ ...걷기P1, severity: 'P3' }], /severity가 P0 · P1 · P2가 아니다/],
      [[{ ...걷기P1, category: '' }], /category가 비어 있지 않은 문자열이 아니다/],
      [[{ ...걷기P1, startSec: null }], /startSec · endSec가 유한한 수가 아니다/],
      [[{ ...걷기P1, startSec: 4, endSec: 3 }], /endSec가 startSec보다 앞이다/],
      [[{ ...걷기P1, observedEvidence: '  ' }], /observedEvidence가 비어 있지 않은 문자열이 아니다/],
    ]) {
      k.쓰기('직시청_결과.json', 직시청결과(해시, { findings }));
      const r = 실행([k.파일, '--json']);
      assert.equal(r.코드, 2, `관찰 모드여도 깨짐은 2: ${JSON.stringify(findings).slice(0, 80)}`);
      const w = JSON.parse(r.줄[0]).직시청;
      assert.equal(w.상태, '깨짐');
      assert.match(w.까닭, 말);
      // 깨진 직시청에는 판정도 적지 않는다
      const 전 = 바이트(k.파일);
      assert.equal(실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=기각:x`]).코드, 1);
      assert.ok(바이트(k.파일).equals(전));
    }
    // 정상 P2 항목만 있으면 통과
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [{ startSec: 0.5, endSec: 0.6, cutId: 'C1', category: 'color_jump', severity: 'P2', observedEvidence: '한 프레임 번쩍임' }] }));
    assert.equal(실행([k.파일]).코드, 0);
  } finally { k.치우기(); 되돌림(); }
});

test('GA2 — 별도 모션색 결과 파일이 없으면 판/판목록.json 「모션색」 칸을 증거로 대조해 MP4 교체를 해시불일치 · 끝 코드 2로 잡는다', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const 칸 = (h, 덧 = {}) => ({ 결과: '', videoSha256: h, pass: false, engine: 'numpy-blockmatch', motionCount: 1, flickerCount: 0, colorJumpCount: 0, focusWindows: [{ startSec: 3, endSec: 4, reason: 'direction_reversal' }], ...덧 });
  const k = 마감회차({ 판목록: { 모션색: 칸(해시) } });
  try {
    const 됨 = 실행([k.파일, '--json']);
    assert.equal(됨.코드, 0, 됨.줄.join('\n'));
    const m = JSON.parse(됨.줄[0]).모션색;
    assert.deepEqual([m.상태, m.출처칸, m.videoSha256, m.focusWindows.length, m.motionCount], ['확인', '판목록.모션색', 해시, 1, 1]);
    assert.match(글(실행([k.파일])), /모션색\(해시 일치\): 움직임 1 · 플리커 0 · 색 튐 0 · 의심 구간 1/);
    // MP4 교체 — 판목록 「모션색」만 있어도 해시불일치 · 끝 코드 2
    fs.writeFileSync(k.최종, 'mp4-v2-교체');
    const 틀림 = 실행([k.파일, '--json']);
    assert.equal(틀림.코드, 2);
    assert.deepEqual([JSON.parse(틀림.줄[0]).모션색.상태, JSON.parse(틀림.줄[0]).모션색.출처칸], ['해시불일치', '판목록.모션색']);
    fs.writeFileSync(k.최종, 'mp4-v1');
    // 판목록 「모션색」 필수 칸 · 원소 검증
    for (const [값, 말] of [
      [칸(해시, { videoSha256: '' }), /videoSha256이 64자리 hex가 아니다/],
      [칸(해시, { pass: 'no' }), /pass가 참 · 거짓이 아니다/],
      [칸(해시, { focusWindows: null }), /focusWindows가 배열이 아니다/],
      [칸(해시, { focusWindows: [null] }), /focusWindows\[0\]가 객체가 아니다/],
      ['깨짐', /객체가 아니다/],
    ]) {
      k.쓰기('판/판목록.json', { 모션색: 값 });
      const r = 실행([k.파일, '--json']);
      assert.equal(r.코드, 2, JSON.stringify(값));
      assert.equal(JSON.parse(r.줄[0]).모션색.상태, '깨짐');
      assert.match(JSON.parse(r.줄[0]).모션색.까닭, 말);
    }
    // 판목록 「모션색」.결과가 비었는데 옛 결과 파일이 디스크에 남아 있으면 판목록을 앞세운다(옛 파일은 지금 MP4 해시와 맞아도 쓰지 않는다)
    k.쓰기('판/모션색/결과.json', 모션결과(해시));
    k.쓰기('판/판목록.json', { 모션색: 칸('d'.repeat(64)) });
    const 앞섬 = 실행([k.파일, '--json']);
    assert.equal(앞섬.코드, 2);
    assert.deepEqual([JSON.parse(앞섬.줄[0]).모션색.상태, JSON.parse(앞섬.줄[0]).모션색.출처칸], ['해시불일치', '판목록.모션색']);
    // 「결과」가 적혀 있으면(이번 회차가 결과 파일을 썼다) 별도 결과 파일을 읽는다
    k.쓰기('판/판목록.json', { 모션색: 칸('d'.repeat(64), { 결과: path.join(k.폴더, '판', '모션색', '결과.json') }) });
    const 파일 = JSON.parse(실행([k.파일, '--json']).줄[0]).모션색;
    assert.deepEqual([파일.상태, 파일.출처칸], ['확인', undefined]);
  } finally { k.치우기(); 되돌림(); }
});

test('GA6 — 직시청 P0 · P1은 W1@<지문 8자리> 표시번호로 보고 · --json에 싣고, 그 사이 재시청으로 W1이 바뀌었으면 옛 태그는 끝 코드 1로 거부한다', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차();
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [걷기P1, 음성P1] }));
    const j = JSON.parse(실행([k.파일, '--json']).줄[0]).직시청;
    assert.deepEqual(j.항목.map(x => [x.번호, x.지적지문, x.표시번호]), [
      ['W1', 직시청지문(걷기P1), 태그(1, 걷기P1)], ['W2', 직시청지문(음성P1), 태그(2, 음성P1)],
    ]);
    assert.match(j.항목[0].표시번호, /^W1@[0-9a-f]{8}$/);
    const 글자 = 글(실행([k.파일]));
    assert.ok(글자.includes(`${태그(1, 걷기P1)} 3.10–3.90초`) && 글자.includes(`${태그(2, 음성P1)} 1.00–1.40초`), 글자);
    // 대조를 본 뒤 재시청 — W1 · W2 순서가 뒤바뀌었다(같은 MP4)
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [음성P1, 걷기P1] }));
    const 전 = 바이트(k.파일);
    const 낡은 = 실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=기각:걷기 오탐`]);
    assert.equal(낡은.코드, 1, '옛 W1(걷기) 태그는 지금 W1(음성)에 적지 않는다');
    assert.match(글(낡은), /지문 태그가 지금 W1\(W1@[0-9a-f]{8}\)과 맞지 않는다/);
    assert.ok(바이트(k.파일).equals(전), '한 바이트도 쓰지 않는다');
    // 8자리보다 긴 지문 접두사도 받는다 · 대문자 hex도 같다
    const 긴 = `W2@${직시청지문(걷기P1).slice(0, 12).toUpperCase()}=기각:걷기 오탐`;
    assert.equal(실행([k.파일, '--직시청확인', 긴]).코드, 0);
    const 판 = JSON.parse(실행([k.파일, '--json']).줄[0]).직시청.항목;
    assert.deepEqual(판.map(x => [x.표시번호, x.판정]), [[태그(1, 음성P1), ''], [태그(2, 걷기P1), '기각']]);
    // 8자리보다 짧은 태그 · 다른 꼴은 받지 않는다
    for (const 틀림 of [`W1@${직시청지문(음성P1).slice(0, 7)}=기각:x`, `W1@zzzzzzzz=기각:x`, `${태그(1, 음성P1)}=기각:`]) {
      assert.equal(실행([k.파일, '--직시청확인', 틀림]).코드, 1, 틀림);
    }
  } finally { k.치우기(); 되돌림(); }
});

test('GA9 — 「고쳐짐」은 --직시청확인에서 받지 않고, 결과.json에 남은 옛 「고쳐짐」 기록도 같은 MP4의 결함을 닫지 못한다', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차();
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시));
    const 전 = 바이트(k.파일);
    for (const 글귀 of [`${태그(1, 걷기P1)}=고쳐짐:재렌더 확인`, 'W1=고쳐짐:재렌더 확인', '1=고쳐짐:x']) {
      const r = 실행([k.파일, '--직시청확인', 글귀]);
      assert.equal(r.코드, 1, 글귀);
      assert.match(글(r), /「고쳐짐」은 적지 않는다: .*재렌더한 새 MP4를 다시 직시청하면/);
    }
    assert.ok(바이트(k.파일).equals(전));
    // 손으로 넣은 옛 「고쳐짐」 기록(같은 해시 · 같은 지문)은 판정이 없는 것으로 본다(fail-closed)
    const r = JSON.parse(fs.readFileSync(k.파일, 'utf8'));
    r.직시청확인 = [{ 번호: 'W1', 상태: '고쳐짐', 까닭: '손으로 닫음', 영상해시: 해시, 지적지문: 직시청지문(걷기P1) }];
    fs.writeFileSync(k.파일, JSON.stringify(r));
    const 차단 = 실행([k.파일, '--직시청차단', '--json']);
    assert.equal(차단.코드, 2);
    assert.deepEqual(JSON.parse(차단.줄[0]).직시청.미처리, ['W1']);
    // 재렌더 · 재시청(새 해시 · findings: [])으로만 풀린다
    fs.writeFileSync(k.최종, 'mp4-v2');
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v2')), { findings: [], pass: true }));
    assert.equal(실행([k.파일, '--직시청차단']).코드, 0);
  } finally { k.치우기(); 되돌림(); }
});

test('GA1 — 같은 MP4를 다시 시청해 관찰 문구만 달라진 같은 결함은 「확정」을 잇고(끝 코드 2), 기각은 지문이 정확히 같을 때만 닫는다', () => {
  const 되돌림 = 차단끔();
  const 해시 = 해시값(Buffer.from('mp4-v1'));
  const k = 마감회차();
  const 다시본걷기 = { ...걷기P1, startSec: 3.3, endSec: 4.2, observedEvidence: '두 번째 시청: 몸은 뒤로 가는데 발걸음은 앞으로 향한다' };
  try {
    k.쓰기('직시청_결과.json', 직시청결과(해시));
    assert.equal(실행([k.파일, '--직시청확인', `${태그(1, 걷기P1)}=확정:실제 역전`]).코드, 2);
    // 재시청 — 문구 · 구간이 조금 달라져 지문이 바뀌었다
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [다시본걷기] }));
    assert.notEqual(직시청지문(다시본걷기), 직시청지문(걷기P1));
    const 관찰 = 실행([k.파일, '--json']);
    assert.equal(관찰.코드, 2, '관찰 모드에서도 이어진 확정은 막는다');
    const 항목 = JSON.parse(관찰.줄[0]).직시청.항목[0];
    assert.deepEqual([항목.판정, 항목.이어받은확정, 항목.지적지문], ['확정', true, 직시청지문(다시본걷기)]);
    assert.match(글(실행([k.파일])), /→ 확정: 실제 역전 \(같은 MP4의 같은 결함에 적힌 확정을 잇는다\)/);
    // 새 지문에 기각을 적어도 같은 MP4의 이어진 확정이 앞선다(fail-closed)
    assert.equal(실행([k.파일, '--직시청확인', `${태그(1, 다시본걷기)}=기각:이번엔 오탐 같다`]).코드, 2);
    // 범주 · 등급 · 컷이 다르거나 구간이 0.5초 넘게 떨어지면 다른 결함 — 확정을 잇지 않는다
    for (const 다른 of [
      { ...다시본걷기, category: 'freeze' },
      { ...다시본걷기, severity: 'P0' },
      { ...다시본걷기, cutId: 'C3' },
      { ...다시본걷기, startSec: 4.5, endSec: 5.0 },
    ]) {
      k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [다른] }));
      const j = JSON.parse(실행([k.파일, '--json']).줄[0]).직시청.항목[0];
      assert.equal(j.판정, '', JSON.stringify(다른));
    }
    // 0.5초 안으로 떨어진 구간은 같은 결함
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [{ ...다시본걷기, startSec: 4.3, endSec: 4.6 }] }));
    assert.equal(JSON.parse(실행([k.파일, '--json']).줄[0]).직시청.항목[0].판정, '확정');
    // 지적지문 없는 구판 확정 기록(같은 해시 · 같은 번호)도 확정을 잇는다 · 구판 기각은 닫지 못한다
    const r = JSON.parse(fs.readFileSync(k.파일, 'utf8'));
    r.직시청확인 = [{ 번호: 'W1', 상태: '확정', 까닭: '구판 확정', 영상해시: 해시 }];
    fs.writeFileSync(k.파일, JSON.stringify(r));
    k.쓰기('직시청_결과.json', 직시청결과(해시, { findings: [음성P1] }));
    assert.equal(JSON.parse(실행([k.파일, '--json']).줄[0]).직시청.항목[0].판정, '확정');
    assert.equal(실행([k.파일]).코드, 2);
    // 다른 MP4(해시)의 확정은 잇지 않는다 — 재렌더한 새 MP4의 같은 결함은 미처리로 다시 판정을 받는다
    fs.writeFileSync(k.최종, 'mp4-v2');
    k.쓰기('직시청_결과.json', 직시청결과(해시값(Buffer.from('mp4-v2')), { findings: [다시본걷기] }));
    const 새 = JSON.parse(실행([k.파일, '--json']).줄[0]).직시청;
    assert.deepEqual([새.항목[0].판정, 새.미처리], ['', ['W1']]);
  } finally { k.치우기(); 되돌림(); }
});
