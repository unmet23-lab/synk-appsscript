// PULSE 손님 편의 굽기 전 관문(tools/lib/손님승인.py · 2026-12-19) — 꾸러미 짓기부터 내기 직전까지 진짜 도구로 돈다.
// 지키는 것: 손님이 제작 시작으로 승인한 그림과 말 그대로만 굽는다, 대조를 못 돌리면 통과가 아니라 멈춤이다, --걸림무시로 넘기지 못한다,
//   앞 판을 기다리는 사이 결제 · 승인 · 파일이 바뀌면 뒤 판을 내지 않는다, 손님 편의 파일이 편 폴더 밖으로 나가거나 다른 손님 것이 섞이지 않는다.
// 회사 서버는 합성(임시 폴더), 영상 엔진 쪽 함수는 가짜다. 크레딧을 쓰는 길은 막혀 있다.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { 합성회사, 그림 } from './fixtures/PULSE합성회사.mjs';

const 도구 = createRequire(import.meta.url)('../tools/PULSE컷표.js');
const 뿌리 = path.resolve(import.meta.dirname, '..');
const 시험기 = path.join(import.meta.dirname, 'fixtures', 'PULSE굽기전_시험.py'), 굽기전기 = path.join(import.meta.dirname, 'fixtures', '컷연속성검사', '굽기전_시험.py');
const 보관 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-bake-orders-')));
process.env.SYNK_PULSE_ORDERS = 보관; process.env.SYNK_검사이력 = '끔';
const 파이썬 = spawnSync(process.env.SYNK_PYTHON || 'python', ['-I', '-X', 'utf8', '-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout?.trim() || '';
const 시험들 = [], 시험 = (이름, fn) => 시험들.push([이름, fn]); // 끝에서 나란히 돌린다(주문과 편이 시험마다 따로라 서로 건드리지 않는다)
const 정리 = []; let 회사약속 = null;
// 한 서버를 시험들이 함께 쓰되, 하루 의뢰 접수 한도에 닿기 전에 새 서버로 바꾼다
const 회사 = async () => { if (!회사약속 || (await 회사약속).주문수() >= 5) 회사약속 = 합성회사({ after: (할일) => 정리.push(할일) }); return 회사약속; };
after(async () => { for (const 할일 of 정리) await 할일(); fs.rmSync(보관, { recursive: true, force: true }); });
const 읽기 = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const 쓰기 = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.isBuffer(v) ? v : typeof v === 'string' ? v : JSON.stringify(v, null, 2)); };

// 서버가 이 프로세스 안에 있으니 도구는 늘 비동기로 띄운다
const 환경 = (f, 더 = {}) => ({ ...process.env, SYNK_PULSE_COMPANY_ORIGIN: f.base, SYNK_WORKSPACE_SESSION: f.ws().headers().cookie, ...더 });
function 돌림(env, 인자, 입력, 프로그램 = '') {
  return new Promise((풀림) => {
    const p = 프로그램 ? spawn(프로그램, 인자, { env, windowsHide: true }) : spawn(파이썬, ['-I', '-X', 'utf8', ...인자], { env, windowsHide: true }); let out = '', err = '';
    p.stdout.setEncoding('utf8').on('data', (d) => { out += d; }); p.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    p.on('close', (코드) => 풀림({ 코드, out, err, 글: out + err })); p.stdin.end(입력 || '');
  });
}
const 노드 = (env, 인자) => 돌림(env, [path.join(뿌리, 'tools', 'PULSE컷표.js'), ...인자], '', process.execPath);
async function 꾸러미(env, 편, ...더) {
  const r = await 돌림(env, [path.join(뿌리, 'tools', '꾸러미만들기.py'), 편, ...더, '--json']); let 결과 = null; try { 결과 = JSON.parse(r.out); } catch { /* 멈춤 글은 stderr */ }
  return { ...r, 결과, 손님줄: (결과?.검사?.줄 || []).filter((x) => x.항목 === '손님승인'), 걸림글: [...(결과?.걸림 || []), ...(결과?.검사?.줄 || []).filter((x) => x.등급 === '걸림')].map((x) => JSON.stringify(x)).join('\n') };
}
const 굽기전 = (env, 꾸러미폴더, ...더) => 돌림(env, [굽기전기, '함수', 꾸러미폴더, '--무시', '모두: 시험', ...더]);

// 예시 컷표(컷표_틀.json) 네 컷에 손님 글을 붙인 편 — 자사 광고와 같은 검사를 지난다
const 틀 = 읽기(path.join(뿌리, 'docs', '마케팅', '제작양식', '영상양식', '컷표_틀.json'));
const 색감 = 읽기(path.join(뿌리, 'docs', '마케팅', '제작양식', '영상양식', '색감이름.json')).이름.find((x) => x.이름 === 틀.색감).영상뼈대;
const 꼬리 = [`LOOK: ${틀.장면.부엌밤.빛} ${색감} The light and colour stay exactly like this to the last frame. No new people, no new text.`, 'Indoors: the air is clear and still, nothing falls or drifts anywhere.', 'SOUND: No sound.'];
const 머리 = ['@이미지 1 is the exact first frame of this video.', 'ONE SINGLE CONTINUOUS SHOT.'], 사람 = 'WHO: the same woman as in the start image, in the same hoodie.';
const 지시문 = {
  C1: [...머리, 사람, 'ACTION: at about 0.4 s she sets the pot on the stove and lets go of the handle; at about 1.6 s her shoulders drop once as she breathes out; at about 2.6 s her eyes go from the pot to the empty table.', 'CAMERA: a slow push-in of 4% from 0 s to 4.0 s.', ...꼬리].join('\n'),
  C2: [...머리, 사람, 'ACTION: at about 0.8 s she turns her head toward the front door, her eyebrows lifting slightly; at about 1.8 s her lips part and close again and she blinks once.', 'CAMERA: a very slow push-in of 2% from 0 s to 3.5 s.', ...꼬리].join('\n'),
  C3: [...머리, "WHO: the same woman and the same neighbour's hand as in the start image, in the same sleeves.", "ACTION: at about 0.5 s the neighbour's hand holds the empty bowl out and her hand hesitates, then takes its rim; at about 2.0 s she draws the bowl toward herself with both hands and her fingers relax.", 'CAMERA: the camera follows the hands toward the right of the frame by 6% from 0 s to 3.9 s.', ...꼬리].join('\n'),
  C4: [...머리, 'MOTION: steam rises steadily from the two bowls from the first frame to the last.', 'CAMERA: from 0 s to 2.5 s the camera pulls back by 12%, then the frame stays exactly where it is to the last frame. No push-in, no zoom, no pan, no shake.', ...꼬리, 'PHYSICS: the two bowls stay exactly where they stand on the table.'].join('\n'),
};
const 손님글 = { C1: '늦은 밤, 혼자 라면 물을 올립니다.', C2: '초인종 소리에 문 쪽을 돌아봅니다.', C3: '옆집이 내민 빈 그릇을 받습니다.', C4: '식탁에 두 그릇이 나란히 놓입니다.' };
function 콘티쓰기(편, 그림번호 = 0) {
  const p = path.join(편, '컷표.json'), 앞 = 읽기(p), 새 = structuredClone(틀), c3 = 새.detail.find((d) => d.cut === 'C3');
  delete c3.감정자리; delete c3.감정부위;
  for (const d of 새.detail) d.손님글 = 손님글[d.cut];
  새.detail[0].화면밖소리 = true;
  새.글자 = [{ 글: '두 번 톡.', 종류: '끝로고', 컷: 'C4', 어디: 'C4 2.0초부터 끝까지', 만드는법: '그린 글자', 시안없음: '시험' }];
  새.소리 = { ...새.소리, 목소리: '화면 밖 여자 목소리', 원고: [['C1', 0.5, '오늘은 혼자 끓입니다.'], ['C4', 0.5, '두 그릇이 되었습니다.']], 원고시험: { 누가: '시험', 날짜: '2026-12-19', 줄: ['오늘은 혼자 끓입니다.', '두 그릇이 되었습니다.'].map((글) => ({ 글, 판정: '바로', 판정들: ['바로', '바로', '바로'], 뜻: 글 })) } };
  쓰기(p, { ...새, 의뢰: 앞.의뢰 });
  for (const [i, 컷] of ['C1', 'C2', 'C3', 'C4'].entries()) { 쓰기(path.join(편, '정지', `${컷}.png`), 그림(그림번호 + 300 + i)); 쓰기(path.join(편, '영상지시문', `${컷}.txt`), 지시문[컷]); }
}
/** 만들기 → 콘티 → 그림까지 올리기(실제 컷표 검사) → 결제 → 손님 승인 → 대조 → 꾸러미 */
async function 굽을편(f, { 꾸러미까지 = true } = {}) {
  const ws = f.ws(), o = await f.주문(), { 편 } = await 도구.만들기(ws, o.번호, { 실행: true }); 콘티쓰기(편);
  await 도구.올리기(ws, 편, { 그림: true, 실행: true });
  await o.직원({ action: 'payment_confirm' }, '대표'); await o.판보내기(); await o.손님동작({ action: 'approve_draft', round: 1, terms: true });
  assert.deepEqual((await 도구.대조(ws, 편)).항목, []);
  const env = 환경(f), 폴더 = path.join(편, '꾸러미');
  if (꾸러미까지) { const r = await 꾸러미(env, 편, '--실행'); assert.deepEqual(r.손님줄.filter((x) => x.등급 === '걸림'), [], r.글.slice(-2000)); assert.ok(fs.existsSync(path.join(폴더, '_순서.json')), r.글.slice(-2000)); }
  return { ws, o, 편, env, 폴더 };
}

시험('지시문 뽑기: 할 말은 DIALOGUE 줄에서만 읽고, 글자 지시는 따옴표 글로만 받는다', async () => {
  const 글 = {
    말: 'ACTION: she lifts the bottle.\nVOICE: warm, low female voice\nDIALOGUE: "첫 모금이에요." (0.5-1.8s), then "톡, 톡." from 2.0 s to 2.6 s', 섞임: 'DIALOGUE: "오늘만 할인"에 이어 무료 배송이라고 말한다', 맨글: 'DIALOGUE: 첫 모금이에요',
    없음: 'VOICE: none\nDIALOGUE: none\nSOUND: No sound.', 말지시: 'ACTION: She speaks softly to the camera.', 목소리만: 'VOICE: warm, low female voice', 딴말: 'ACTION: She says "두 모금이에요" to the camera.\nDIALOGUE: "첫 모금이에요."',
    목소리줄: 'VOICE: a warm voice says "두 모금"', 간판: 'ACTION: the neon sign reads "OPEN" behind her.', 표시: 'ACTION: 병 옆에 오늘만 할인이라고 표시한다.', 읽힘: 'ACTION: the sign on the wall reads OPEN.', 칸: 'TEXT: big white SALE letters', 빈칸: 'TEXT: none\nSIGN: no new text', 그대로: 'TEXT: exactly as in the start image',
    꺾쇠: 'DIALOGUE: <"오늘만 반값">', 꺾쇠말: 'VOICE: <"두 모금">', 긴단위: 'DIALOGUE: "첫 모금" from 2 seconds to 3 seconds', 작은짝: "ACTION: 벽에 '오늘만 할인 글자가 보인다.", 굽은짝: 'ACTION: 벽에 ‘오늘만 할인 글자가 보인다.', 줄임표: "ACTION: the neighbours' hands; she's smiling in a '90s kitchen.",
    할수: 'ACTION: Keep the label sharp so the viewer can read it.', 쓴이: 'ACTION: a letter written by her mother lies on the desk.', 깡통: 'ACTION: the can reads SALE', 안넣음: 'TEXT: 화면에 글자를 넣지 않는다', 표시없음: 'TEXT: 자막 표시 없음\nACTION: 자막 표시 없이 인물을 비춘다. 화면에 문구가 적혀 있지 않다.', 딴부정: 'ACTION: 오늘만 할인이라고 표시하고 흔들지 않는다.', 한쪽만: 'TEXT: 오늘만 할인 글자, 다른 글자는 없음',
    라벨: 'ACTION: 제품 라벨이 정면을 향한다.\nCAMERA: the logo stays in frame.\nNOT: no text, nothing written on the wall.', 금지: 'ACTION: she walks past, without any sign that reads anything.', 짝없음: 'ACTION: 벽에 "오늘만 할인 글자가 보인다.', 한글: 'ACTION: 병에 「두 번 톡.」이라고 적혀 있다.',
  };
  const r = await 돌림(process.env, [시험기, '뽑기'], JSON.stringify(글)); assert.equal(r.코드, 0, r.err); const 뽑은 = JSON.parse(r.out);
  assert.deepEqual([뽑은.말.발화, 뽑은.말.탈, 뽑은.말.말지시], [['첫 모금이에요.', '톡, 톡.'], [], true]);
  for (const 이름 of ['섞임', '맨글']) assert.match(뽑은[이름].탈.join(), /DIALOGUE 줄에는/, 이름);
  for (const 이름 of ['없음', '라벨', '금지', '빈칸', '그대로', '줄임표', '할수', '쓴이', '안넣음', '표시없음']) assert.deepEqual([뽑은[이름].발화, 뽑은[이름].따옴표글, 뽑은[이름].발성따옴표, 뽑은[이름].탈, 뽑은[이름].말지시], [[], [], [], [], false], 이름);
  assert.equal(뽑은.말지시.말지시, true); assert.equal(뽑은.목소리만.말지시, true); assert.deepEqual([뽑은.딴말.발화, 뽑은.딴말.발성따옴표], [['첫 모금이에요.'], ['두 모금이에요']]); assert.deepEqual(뽑은.목소리줄.발성따옴표, ['두 모금']);
  assert.deepEqual([뽑은.간판.따옴표글, 뽑은.간판.탈], [['OPEN'], []]); assert.deepEqual([뽑은.한글.따옴표글, 뽑은.한글.탈], [['두 번 톡.'], []]);
  for (const 이름 of ['표시', '읽힘', '칸', '깡통', '딴부정', '한쪽만']) assert.match(뽑은[이름].탈.join(), /따옴표로 적혀 있지 않다/, 이름);
  for (const 이름 of ['짝없음', '작은짝', '굽은짝']) assert.match(뽑은[이름].탈.join(), /닫히지 않는다/, 이름);
  assert.deepEqual([뽑은.꺾쇠.발화, 뽑은.꺾쇠말.발성따옴표, 뽑은.긴단위.발화, 뽑은.긴단위.탈], [['오늘만 반값'], ['두 모금'], ['첫 모금'], []], '따옴표가 있으면 빈칸으로 넘기지 않는다');
});

시험('대조의 답: 확인했다는 표시와 꼴이 맞지 않으면 통과로 읽지 않는다', async () => {
  const 편 = fs.mkdtempSync(path.join(보관, '답-')), 좋음 = { 도구: 'PULSE컷표 대조', 서버확인: true, 판확인: true, 항목: [] }, 답들 = [
    { 끝코드: 0, 답: 좋음, 낼것: true }, { 끝코드: 0, 답: { ...좋음, 판확인: false } }, { 끝코드: 0, 답: { ...좋음, 서버확인: false }, 봐줌: true },
    { 끝코드: 0, 답: { ...좋음, 서버확인: 'false' } }, { 끝코드: 0, 답: { ...좋음, 판확인: false }, 낼것: true }, { 끝코드: 0, 답: { ...좋음, 판확인: undefined }, 낼것: true, 봐줌: true }, { 끝코드: 0, 답: { ...좋음, 항목: {} } }, { 끝코드: 0, 답: { ...좋음, 항목: '' } },
    { 끝코드: 1, 답: 좋음 }, { 끝코드: 0, 답: { ...좋음, 항목: [{ 컷: 'C1', 등급: '걸림', 글: '다름' }] } }, { 끝코드: 0, 답: { ...좋음, 항목: [{ 컷: 'C1', 등급: '모름', 글: '' }] } }, { 끝코드: 0, 답: '[]' }, { 끝코드: 0, 답: '' },
  ];
  const r = await 돌림(process.env, [시험기, '답', 편], JSON.stringify(답들)); assert.equal(r.코드, 0, r.err); const 나옴 = JSON.parse(r.out); assert.deepEqual(나옴.slice(0, 3), [[], [], []]);
  for (const [i, 줄] of 나옴.slice(3, 답들.length).entries()) assert.match(줄.map((x) => `${x[1]} ${x[2]}`).join(), /걸림 손님이 승인한 판과 견주지 못했다/, JSON.stringify(답들[i + 3]));
  assert.match(나옴.at(-2).join(), /컷표를 찾지 못했다/); assert.deepEqual(나옴.at(-1).map((x) => x[1]), ['걸림']); assert.deepEqual(fs.readdirSync(편), []); fs.rmdirSync(편);
});

시험('끝까지: 의뢰서에서 편을 짓고, 글 콘티와 그림을 차례로 보내고, 고쳐 승인받은 판을 꾸러미로 굽기 전까지 지난다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문();
  const { 편 } = await 도구.만들기(ws, o.번호, { 실행: true }); 콘티쓰기(편);
  // 글 콘티(그림 파일이 아직 없다, 컷표 검사는 진짜) → 손님 의견 → 컷표 고침. 「시작그림」 칸까지 비면 검사가 걸리고 아무것도 올리지 않는다
  const 정지 = path.join(편, '정지'), 온표 = fs.readFileSync(path.join(편, '컷표.json')), 빈표 = 읽기(path.join(편, '컷표.json')); fs.renameSync(정지, `${정지}_나중`); for (const d of 빈표.detail) delete d.시작그림; 쓰기(path.join(편, '컷표.json'), 빈표);
  await assert.rejects(도구.올리기(ws, 편, { 실행: true }), /컷표 검사에 걸림[\s\S]*시작그림/); assert.equal((await o.읽기()).studio.scenes.length, 0); fs.writeFileSync(path.join(편, '컷표.json'), 온표);
  assert.match(fs.readFileSync(path.join(편, '의뢰근거.md'), 'utf8'), /「시작그림」에는 쓸 그림의 길/); assert.deepEqual((await 도구.올리기(ws, 편, { 실행: true })).멈춤, []); fs.renameSync(`${정지}_나중`, 정지);
  await o.직원({ action: 'payment_confirm' }, '대표'); const 첫판 = await o.판보내기(); assert.equal(첫판.scenes.length, 4);
  await o.손님동작({ action: 'submit_draft_review', round: 1, items: 첫판.scenes.map((s, i) => ({ sceneId: s.id, status: i === 1 ? 'changes' : 'confirmed', text: i === 1 ? '돌아보는 얼굴이 놀란 얼굴이면 좋겠어요' : '' })) });
  assert.deepEqual((await 도구.의견(ws, 편)).판들[0].컷.filter((x) => x.상태 === 'changes').map((x) => [x.컷, x.글]), [['C2', '돌아보는 얼굴이 놀란 얼굴이면 좋겠어요']]);
  const 표 = 읽기(path.join(편, '컷표.json')); 표.detail[1].손님글 = '초인종 소리에 놀라 문 쪽을 돌아봅니다.'; 쓰기(path.join(편, '컷표.json'), 표);
  const env = 환경(f), 명령 = await 노드(env, ['올리기', 편, '--그림', '--실행']); assert.equal(명령.코드, 0, 명령.글.slice(-2000)); assert.equal((await o.읽기()).studio.scenes.every((s) => s.assetId), true); await o.판보내기();
  const 이른 = await 꾸러미(env, 편); assert.equal(이른.코드, 1); assert.match(이른.걸림글, /손님승인\.json이 없음/, '승인 전에는 꾸러미 검사가 걸린다');
  await o.손님동작({ action: 'approve_draft', round: 2, terms: true });
  const 굳힘 = await 도구.대조(ws, 편); assert.deepEqual([굳힘.항목, 굳힘.판, 굳힘.굳힘], [[], 2, true]);
  const r = await 꾸러미(env, 편, '--실행'); assert.equal(r.걸림글, '', r.글.slice(-3000)); assert.notEqual(r.코드, 1);
  assert.deepEqual(r.손님줄.filter((x) => x.등급 !== '주의' && x.등급 !== '알림'), []);
  const g = await 굽기전(env, path.join(편, '꾸러미')); assert.equal(g.코드, 0, g.글.slice(-2000)); assert.match(g.out, /편집에서 넣을 말.*오늘은 혼자 끓입니다/);
});

시험('자리: 손님 편의 자리를 Node와 파이썬이 똑같이 본다', async () => {
  const 집 = path.join(보관, 'P-7777-AAAA'), 편 = path.join(집, '편_20261219'), 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-place-')), 놓기 = (폴더) => { 쓰기(path.join(폴더, '컷표.json'), { 의뢰: { 번호: 'P-7777-AAAA', 프로젝트: '00000000-0000-4000-8000-000000000000' } }); return 폴더; };
  const 잇기 = (자리, 가리킴) => { fs.mkdirSync(path.dirname(자리), { recursive: true }); fs.symlinkSync(가리킴, 자리, 'junction'); return 자리; }; 놓기(편); const 링크들 = [];
  try {
    const 표 = [['편 폴더', 편, true], ['끝 빗금', `${편}${path.sep}`, true], ['편 이름이 짧음', 놓기(path.join(집, '편_2026121')), false], ['다른 이름', 놓기(path.join(집, '시험편')), false], ['편 안의 폴더', 놓기(path.join(편, '꾸러미')), false],
      ['번호 폴더 없음', 놓기(path.join(보관, '편_20261218')), false], ['번호의 꼴이 다름', 놓기(path.join(보관, '시험주문', '편_20261219')), false], ['보관 폴더 밖', 놓기(path.join(밖, 'P-7777-AAAA', '편_20261219')), false], ['없는 드라이브', path.join('Q:\\', 'P-7777-AAAA', '편_20261219'), false],
      ['번호 마디가 링크', path.join(잇기(path.join(보관, 'P-7777-BBBB'), 집), '편_20261219'), false], ['편 마디가 링크', 잇기(path.join(보관, 'P-7777-CCCC', '편_20261219'), 편), false], ['보관 폴더 위가 링크', path.join(잇기(path.join(밖, '보관링크'), 보관), 'P-7777-AAAA', '편_20261219'), true]];
    링크들.push(path.join(보관, 'P-7777-BBBB'), path.join(보관, 'P-7777-CCCC', '편_20261219'), path.join(밖, '보관링크'));
    const 노드쪽 = 표.map(([, 길]) => { try { 도구.편열기(길); return true; } catch { return false; } }), r = await 돌림({ ...process.env }, [시험기, '자리', ...표.map(([, 길]) => 길)]); assert.equal(r.코드, 0, r.글);
    const 기대 = 표.map(([이름, , 됨]) => [이름, 됨]); assert.deepEqual(표.map(([이름], i) => [이름, 노드쪽[i]]), 기대, 'Node'); assert.deepEqual(표.map(([이름], i) => [이름, JSON.parse(r.out)[i]]), 기대, '파이썬');
    // 보관 폴더가 다른 git 작업본 안이거나, 편 안의 폴더 하나가 다른 주문을 가리키는 링크면 둘 다 열지 않는다
    const 둘다 = async (길, 보관길) => { const 앞 = process.env.SYNK_PULSE_ORDERS; let 노드 = true; process.env.SYNK_PULSE_ORDERS = 보관길; try { 도구.편열기(길); } catch { 노드 = false; } finally { process.env.SYNK_PULSE_ORDERS = 앞; } return [노드, JSON.parse((await 돌림({ ...process.env, SYNK_PULSE_ORDERS: 보관길 }, [시험기, '자리', 길])).out)[0]]; }; // 함께 도는 시험이 이 보관 폴더를 보지 않게 기다리기 전에 되돌린다
    const 작업본안 = 놓기(path.join(밖, '작업본', 'P-7777-AAAA', '편_20261219')); assert.deepEqual(await 둘다(작업본안, path.join(밖, '작업본')), [true, true]); fs.writeFileSync(path.join(밖, '작업본', '.git'), 'gitdir: x'); assert.deepEqual(await 둘다(작업본안, path.join(밖, '작업본')), [false, false]);
    for (const 안 of [['꾸러미', '001_C1'], ['생성본', '꾸러미', '002_C2', '안', '더안']]) { const 안링크 = 잇기(path.join(편, ...안), 밖); assert.deepEqual(await 둘다(편, 보관), [false, false]); fs.unlinkSync(안링크); assert.deepEqual(await 둘다(편, 보관), [true, true]); } // 얼마나 깊든 본다
    쓰기(path.join(편, '딴받음', '.git'), 'gitdir: x'); assert.deepEqual(await 둘다(편, 보관), [false, false]); fs.unlinkSync(path.join(편, '딴받음', '.git')); // 편 안에 둔 작업본에 손님 영상을 받지 않는다
  } finally { for (const p of 링크들) try { fs.unlinkSync(p); } catch { /* 만들기 전에 멈췄다 */ } for (const p of [집, 밖, path.join(보관, '편_20261218'), path.join(보관, '시험주문'), path.join(보관, 'P-7777-CCCC')]) fs.rmSync(p, { recursive: true, force: true }); }
});

시험('꾸러미: 승인한 그림 · 말과 다르거나 편 밖의 것을 쓰면 지나가지 못한다', async () => {
  const f = await 회사(), { 편, env, 폴더 } = await 굽을편(f, { 꾸러미까지: false }), 컷표 = path.join(편, '컷표.json'), 원본 = fs.readFileSync(컷표), 판표 = path.join(편, '영상지시문', '_판.json');
  const 되돌림 = () => { fs.writeFileSync(컷표, 원본); fs.rmSync(판표, { force: true }); for (const 컷 of Object.keys(지시문)) 쓰기(path.join(편, '영상지시문', `${컷}.txt`), 지시문[컷]); };
  const 막힘 = async (글, 준비, ...더) => { 준비(); const r = await 꾸러미(env, 편, ...더); 되돌림(); assert.equal(r.코드, 1, r.글.slice(-1500)); assert.match(r.걸림글 + r.err, 글); return r; };
  const 바꿈 = (컷, 고침) => () => 쓰기(path.join(편, '영상지시문', `${컷}.txt`), 고침(지시문[컷]));
  await 막힘(/시작 그림이 손님이 승인한 C1 그림과 다릅니다/, () => 쓰기(판표, { C1: { 시작그림: '정지/C3.png' } }));
  await 막힘(/C4.*말이 손님이 승인한/, 바꿈('C4', (글) => `${글.replace('SOUND: No sound.', 'SOUND: only the voice.')}\nVOICE: warm off-screen narrator\nDIALOGUE: "세 그릇이 되었습니다." (0.5-2.0s)`));
  await 막힘(/화면 글자에 없습니다/, 바꿈('C4', (글) => `${글}\nACTION: the sign reads "세 번 톡."`));
  await 막힘(/설명이 손님이 승인한 것과 다릅니다/, () => { const v = 읽기(컷표); v.detail[0].손님글 = '다른 장면입니다.'; 쓰기(컷표, v); });
  await 막힘(/「의뢰」 칸이 없거나/, () => { const v = 읽기(컷표); delete v.의뢰; 쓰기(컷표, v); });
  // 다른 손님의 그림, 편 밖 꾸러미, 다른 편의 표는 첫 파일을 쓰기 전에 멈춘다
  const 남 = path.join(보관, 'P-1111-AAAA', '편_20261111', '정지', 'X.png'); 쓰기(남, 그림(999));
  await 막힘(/저장소 밖의 파일은 담지 않는다/, () => { const v = 읽기(컷표); v.detail[0].참고그림 = [남]; 쓰기(컷표, v); }, '--실행'); assert.equal(fs.existsSync(폴더), false);
  const 밖 = path.join(보관, 'P-1111-AAAA', '꾸러미'); await 막힘(/이 편 폴더 밖에 있다/, () => {}, '--꾸러미', 밖, '--실행'); assert.equal(fs.existsSync(밖), false);
  const 자사 = path.join(보관, '자사_컷표.json'); 쓰기(자사, 틀); await 막힘(/컷표\.json만 쓴다|편 폴더 밖/, () => {}, '--컷표', 자사, '--실행'); assert.equal(fs.existsSync(폴더), false);
  // 자사 편이 손님 편의 그림이나 지시문을 끌어다 쓰지 못한다
  const 우리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-own-'));
  try {
    for (const 컷 of Object.keys(지시문)) { 쓰기(path.join(우리, '정지', `${컷}.png`), 그림(1)); 쓰기(path.join(우리, '영상지시문', `${컷}.txt`), 지시문[컷]); } const 우리표 = path.join(우리, '컷표.json'), 우리쓰기 = (고침) => { const v = structuredClone(틀); 고침(v); 쓰기(우리표, v); };
    우리쓰기((v) => { v.detail[0].참고그림 = [path.join(편, '정지', 'C1.png')]; }); const 끌림 = await 꾸러미(env, 우리, '--실행'); assert.equal(끌림.코드, 1); assert.match(끌림.걸림글, /손님 편이 아닌데 주문 보관 폴더의 파일/); assert.equal(fs.existsSync(path.join(우리, '꾸러미')), false);
    우리쓰기(() => {}); const 글끌림 = await 꾸러미(env, 우리, '--지시문', path.join(편, '영상지시문'), '--실행'); assert.equal(글끌림.코드, 1); assert.match(글끌림.err, /편 폴더\(<번호>\/편_<YYYYMMDD>\) 안에 있지 않다/); assert.equal(fs.existsSync(path.join(우리, '꾸러미')), false);
  } finally { fs.rmSync(우리, { recursive: true, force: true }); }
  // 편 폴더를 주문 폴더 밑 다른 이름으로 옮겨도 첫 파일을 쓰기 전에 멈춘다
  const 딴이름 = path.join(path.dirname(편), '시험편'); fs.cpSync(편, 딴이름, { recursive: true }); const 딴 = await 꾸러미(env, 딴이름, '--실행'); assert.equal(딴.코드, 1); assert.match(딴.err, /안에 있지 않다/); assert.equal(fs.existsSync(path.join(딴이름, '꾸러미')), false); fs.rmSync(딴이름, { recursive: true });
  // 주문 폴더 아래의 링크는 풀기 전에 본다 — 이 주문을 가리켜도, 우리 편을 가리켜도 쓰지 않는다
  const 우리편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-own-')); 쓰기(path.join(우리편, '컷표.json'), 틀); fs.mkdirSync(path.join(편, '지시문원본'));
  try {
    for (const [링크, 가리킴, ...인자] of [[path.join(보관, 'P-9999-ZZZZ', '편_20261219'), 편], [path.join(보관, 'P-9999-ZZZZ', '편_20261220'), 우리편], [path.join(편, '꾸러미링크'), path.join(편, '지시문원본'), '--꾸러미'], [path.join(편, '지시문링크'), path.join(편, '영상지시문'), '--지시문']]) {
      fs.mkdirSync(path.dirname(링크), { recursive: true }); fs.symlinkSync(가리킴, 링크, 'junction');
      const r = await (인자.length ? 꾸러미(env, 편, ...인자, 링크, '--실행') : 꾸러미(env, 링크, '--실행')); fs.unlinkSync(링크); assert.equal(r.코드, 1, r.글.slice(-1500)); assert.match(r.err, /보관 폴더 아래에 링크가 있다/);
    }
    assert.equal(fs.existsSync(폴더) || fs.existsSync(path.join(우리편, '꾸러미')), false); assert.deepEqual(fs.readdirSync(path.join(편, '지시문원본')), []);
  } finally { fs.rmSync(우리편, { recursive: true, force: true }); fs.rmdirSync(path.join(편, '지시문원본')); }
  // 검사기가 끝까지 돌았다고 볼 수 있는 답만 쓰고, 미리 보기의 임시 폴더도 편 폴더 안에만 둔다
  const 답본 = await 돌림(env, [시험기, '꾸러미답', 편]); assert.equal(답본.코드, 0, 답본.글.slice(-2000)); const 답 = JSON.parse(답본.out.trim().split('\n').at(-1)); assert.deepEqual(답.좋음, [[], [], ['빈 칸'], ['빈 칸']]);
  for (const 줄 of 답.나쁨) assert.match(줄.join(), /끝까지 돌지 못했다|돌리지 못했다/); assert.equal(답.임시['자사는 밖'], 1); assert.equal(답.임시.손님.length, 2); assert.deepEqual(답.임시.남음, []);
  // 고친 것이 없으면 미리 보기도 손님 승인까지 지나고, 편 폴더에 남기는 것이 없다
  const 앞 = fs.readdirSync(편).sort(), 봄 = await 꾸러미(env, 편); assert.equal(봄.걸림글, '', 봄.글.slice(-2000)); assert.notEqual(봄.코드, 1); assert.ok(봄.결과.검사); assert.deepEqual(fs.readdirSync(편).sort(), 앞);
  // 서버에 못 닿으면 꾸러미는 짓되 주의를 단다
  const 끊김 = await 꾸러미({ ...env, SYNK_PULSE_COMPANY_ORIGIN: 'http://127.0.0.1:9' }, 편); assert.notEqual(끊김.코드, 1, 끊김.글.slice(-1500)); assert.ok(끊김.손님줄.some((x) => x.등급 === '주의' && /서버 확인 못 함/.test(x.글)));
});

시험('굽기 전: 대조를 못 돌리거나 자리가 어긋나면 「모두」로도 넘지 못한다', async () => {
  const f = await 회사(), { o, 편, env, 폴더 } = await 굽을편(f), 승인 = path.join(편, '손님승인.json'), 컷표 = path.join(편, '컷표.json');
  // 대조는 컷표 검사를 되부르지 않는다 — 검사용 파이썬이 없어도 지나간다
  const 좋음 = await 굽기전({ ...env, SYNK_PYTHON: '없는프로그램' }, 폴더); assert.equal(좋음.코드, 0, 좋음.글.slice(-1500));
  const 막힘 = async (글, 환경값, ...더) => { const r = await 굽기전(환경값 || env, 폴더, ...더); assert.equal(r.코드, 1, r.글.slice(-1500)); assert.match(r.글, 글); assert.match(r.err, /넘기지 못한다/); };
  const 자사 = path.join(보관, '자사2_컷표.json'); 쓰기(자사, 틀); fs.mkdirSync(path.join(보관, '빈길'), { recursive: true });
  const 노드없음 = { ...Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() !== 'PATH')), PATH: path.join(보관, '빈길') };
  await Promise.all([막힘(/서버 확인 못 함/, { ...env, SYNK_PULSE_COMPANY_ORIGIN: 'http://127.0.0.1:9' }), 막힘(/검사기.*못 불러/, null, '--검사기없음'), 막힘(/컷표\.json만 쓴다|편 폴더 밖/, null, '--컷표', 자사), 막힘(/견주지 못했다/, 노드없음)]);
  // 받을 곳이 편 밖이면 잔액을 묻기도 전에 멈춘다
  const 밖 = path.join(보관, '밖받음');
  for (const 인자 of [[굽기전기, '드리미나', 폴더, '--받을곳', 밖], [path.join(뿌리, 'tools', '해피완내기.py'), 폴더, '--받을곳', 밖, '--json', '--키파일', path.join(편, '없음')]]) { const r = await 돌림(env, 인자); assert.notEqual(r.코드, 0); assert.match(r.글, /받을곳가? ?이 편 폴더 밖|받을곳.*편 폴더 밖/); assert.equal(fs.existsSync(밖), false); }
  // 링크를 푼 뒤에 보면 같은 편으로 보인다 — 내기 도구도 적어 준 길 그대로 본다
  const 꾸러미링크 = path.join(편, '꾸러미링크'), 받음링크 = path.join(편, '받음링크'), 해피완 = path.join(뿌리, 'tools', '해피완내기.py'); fs.symlinkSync(폴더, 꾸러미링크, 'junction'); fs.symlinkSync(path.join(편, '정지'), 받음링크, 'junction');
  for (const 인자 of [[굽기전기, '드리미나', 꾸러미링크], [해피완, 꾸러미링크, '--json'], [해피완, 폴더, '--받을곳', 받음링크, '--json']]) { const r = await 돌림(env, 인자); assert.notEqual(r.코드, 0); assert.match(r.글, /보관 폴더 아래에 링크가 있다/); }
  fs.unlinkSync(꾸러미링크); fs.unlinkSync(받음링크);
  const 받음 = path.join(편, '받음'); fs.symlinkSync(path.join(편, '정지'), 받음, 'junction'); // 받을곳을 적지 않아 쓰는 기본 자리가 링크여도 같다
  for (const 인자 of [[굽기전기, '드리미나', 폴더], [해피완, 폴더, '--json']]) { const r = await 돌림(env, 인자); assert.notEqual(r.코드, 0); assert.match(r.글, /보관 폴더 아래에 링크가 있다/); }
  fs.unlinkSync(받음);
  // 드리미나는 이 주문의 캔버스를 적어야 한다 — 기본 캔버스에 다른 손님 것과 섞어 올리지 않는다
  const 캔버스 = await 돌림(env, [굽기전기, '드리미나', 폴더]); assert.notEqual(캔버스.코드, 0); assert.match(캔버스.글, /손님 편은 기본 캔버스에 올리지 않는다/);
  // 손님승인만 골라 돌려도, _순서.json이 없어도 대조는 돈다
  const 검사기 = (폴더들, 항목) => 돌림(env, [path.join(뿌리, 'tools', '컷연속성검사.py'), 컷표, '--지시문', 폴더들, '--항목', 항목, '--출력', path.join(편, '검사'), '--json']), 줄들 = (r) => JSON.parse(r.out).filter((x) => x.항목 === '손님승인');
  const c1 = path.join(폴더, '001_C1', '1_시작.png'), 원그림 = fs.readFileSync(c1), 순서 = path.join(폴더, '_순서.json'), 원순서 = fs.readFileSync(순서);
  fs.writeFileSync(c1, 그림(7)); assert.match(JSON.stringify(줄들(await 검사기(폴더, '손님승인'))), /걸림[\s\S]*C1 그림과 다릅니다/); fs.rmSync(순서); assert.match(JSON.stringify(줄들(await 검사기(폴더, '지시문'))), /걸림[\s\S]*C1 그림과 다릅니다/); fs.writeFileSync(c1, 원그림); fs.writeFileSync(순서, 원순서);
  // 다른 편의 꾸러미를 이 컷표로 보라고 하면 그 글을 읽기 전에 멈춘다
  const 남꾸러미 = path.join(보관, 'P-1111-BBBB', '편_20261111', '꾸러미'); fs.cpSync(폴더, 남꾸러미, { recursive: true }); const 남줄 = 줄들(await 검사기(남꾸러미, '손님승인')); assert.equal(남줄.length, 1, JSON.stringify(남줄)); assert.match(남줄[0].글, /이 편 폴더 밖에 있다/);
  fs.appendFileSync(path.join(남꾸러미, '001_C1', '지시문.txt'), '\nACTION: 남의 손님 글이 움직이지 않는다.'); for (const 항목 of ['지시문', '틀,지시문,손님승인']) { const r = await 검사기(남꾸러미, 항목); assert.doesNotMatch(r.글, /남의 손님/); assert.deepEqual([r.코드, JSON.parse(r.out).filter((x) => x.항목 === '지시문')], [1, []]); }
  // 낼 판은 멀쩡해도 다른 토막의 글이 든 폴더가 다른 손님의 것을 가리키면, 그 글을 읽거나 이 편에 옮기지 않는다
  const 글폴더 = path.join(편, '영상지시문'), 남글 = path.join(보관, 'P-1111-BBBB', '편_20261111', '영상지시문'); fs.mkdirSync(남글, { recursive: true }); 쓰기(path.join(남글, 'C2.txt'), 'DIALOGUE: "남의 손님 말" (0.5-2.0s)'); fs.renameSync(글폴더, `${글폴더}_잠깐`); fs.symlinkSync(남글, 글폴더, 'junction');
  const 링크줄 = await 검사기(폴더, '손님승인'); assert.equal(링크줄.코드, 1); assert.match(JSON.stringify(줄들(링크줄)), /보관 폴더 아래에 링크가 있다/); assert.doesNotMatch(링크줄.글, /남의 손님 말/); fs.unlinkSync(글폴더); fs.renameSync(`${글폴더}_잠깐`, 글폴더);
  // 대조하는 사이 바뀐 글은 내지 않고, 글 검사를 건너뛰는 프리비즈 판도 지문은 남긴다
  const 사이 = await 돌림(env, [시험기, '사이', 폴더]); assert.equal(사이.코드, 0, 사이.글.slice(-2000)); const 본 = JSON.parse(사이.out.trim().split('\n').at(-1)); assert.deepEqual(본.사이, [null, null, '바뀐 글은 내지 않음'], '대조한 것은 검사 때 읽은 글과 그림이다'); assert.match(본.돌아온글, /맞지 않는다/, '대조하는 동안만 승인한 글이었던 판이 지나갔다'); assert.match(본.새승인, /이 판을 보지 않았다/); assert.match(본.걸린판, /이 판을 보지 않았다/); assert.deepEqual(본.다른대안, [['C4b', ['C4'], ['두 그릇이 되었습니다.']]]); assert.match(본.프리비즈, /바뀌었다/); assert.deepEqual(본.잰판, [['C1', 'C1', 'C2'], ['C1', 'C1', 'C2'], ['C2'], ['C1', 'C1']]);
  assert.deepEqual(본.사본, [true, true, true, false], '나가는 사본은 검사한 바이트이고, 편 폴더 안에 잠깐만 있다'); assert.match(본.안본판, /이 판을 보지 않았다/); assert.match(본.안본꾸러미, /굽기 전 검사를 지나지 않은 손님 편/); assert.match(본.안본사본, /이 판을 보지 않았다/); assert.match(본.안본해피완, /굽기 전 검사를 지나지 않은 판/); assert.equal(본.넘긴지문, '그때 읽은 지문'); assert.match(본.두줄, /맞지 않는다/); assert.match(사이.out, /같은 이름의 판이 둘/);
  // 굳힌 것이 없거나 컷표가 없어져도 걸린다
  const 굳힌 = fs.readFileSync(승인); fs.rmSync(승인); await 막힘(/손님승인\.json이 없음/); fs.writeFileSync(승인, 굳힌);
  const 표 = fs.readFileSync(컷표); fs.rmSync(컷표); const 없음 = await 굽기전(env, 폴더); assert.equal(없음.코드, 1); assert.match(없음.글, /컷표를 찾지 못했다/); fs.writeFileSync(컷표, 표);
  await o.직원({ action: 'payment_cancel', note: '시험 취소' }, '대표'); await 막힘(/결제가 확인 상태가/);
});

for (const 이름 of ['크레딧', '드리미나', '해피완']) 시험(`내기 직전(${이름}): 앞 판 뒤에 결제가 취소되거나 새 판이 나가거나 파일이 바뀌면 뒤 판을 내지 않는다`, async () => {
  const f = await 회사(), { ws, o, 편, env, 폴더 } = await 굽을편(f);
  const p = spawn(파이썬, ['-I', '-X', 'utf8', 시험기, '잇달아', 이름, 폴더], { env, windowsHide: true }); let err = '', 다 = ''; p.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
  let 닫힘 = false; const 끝남 = new Promise((r) => p.on('close', r)), 기다림 = [], 받은 = []; createInterface({ input: p.stdout }).on('line', (줄) => { 다 += 줄 + '\n'; if (!/^\{"(준비|판|끝|올리는중)"/.test(줄)) return; const v = JSON.parse(줄); if (기다림.length) 기다림.shift()(v); else 받은.push(v); }).on('close', () => { 닫힘 = true; for (const x of 기다림) x(null); });
  const 다음 = async () => { const v = 받은.length ? 받은.shift() : 닫힘 ? null : await new Promise((r) => 기다림.push(r)); assert.ok(v, `${다}${err}`.slice(-2500)); return v; };
  const 내 = async (판) => { p.stdin.write(판 + '\n'); return 다음(); };
  try {
    await 다음();
    const 첫 = await 내('C1'); assert.equal(첫.냄, 1, 첫.오류 || err);
    await o.직원({ action: 'payment_cancel', note: '시험 취소' }, '대표'); const 취소 = await 내('C2'); assert.deepEqual([취소.냄, 취소.올림], [0, 0], '안 낼 판의 손님 그림을 올렸다'); assert.match(취소.오류, /결제가 확인 상태가/);
    await o.직원({ action: 'payment_confirm' }, '대표');
    if (이름 !== '크레딧') { // 첨부를 따로 올리는 도구 — 올리는 사이 결제가 취소되면 내지 않고, 글이 바뀌면 바뀐 글이 나가지 않는다
      assert.deepEqual(await 내('C2 멈춰'), { 올리는중: 'C2' }); await o.직원({ action: 'payment_cancel', note: '시험 취소' }, '대표'); const 올린뒤 = await 내(''); assert.deepEqual([올린뒤.냄, 올린뒤.올림], [0, 1]); assert.match(올린뒤.오류, /결제가 확인 상태가/); await o.직원({ action: 'payment_confirm' }, '대표');
    }
    // 올리기 바로 앞에서 글과 시작 그림을 바꿔친다 — 사본을 쓰는 두 도구는 검사한 글과 그림을 내고, 해피완은 멈춘다
    const 바꿀 = ['지시문.txt', '1_시작.png'].map((x) => path.join(폴더, '004_C4', x)), 원래 = 바꿀.map((p) => fs.readFileSync(p)); assert.deepEqual(await 내('C4 멈춰'), { 올리는중: 'C4' });
    fs.writeFileSync(바꿀[0], `${원래[0]}\nSWAPPED`); fs.writeFileSync(바꿀[1], 그림(5)); const 바꿔친 = await 내(''); 바꿀.forEach((p, i) => fs.writeFileSync(p, 원래[i]));
    assert.equal(바꿔친.냄, 이름 === '해피완' ? 0 : 1, 바꿔친.오류 || ''); assert.doesNotMatch(바꿔친.글, /SWAPPED/); if (이름 !== '해피완') { assert.match(바꿔친.글, /steam rises/); assert.deepEqual(바꿔친.그림, [createHash('sha256').update(원래[1]).digest('hex')], '검사한 그림이 아닌 것을 보냈다'); }
    const 온그림 = await 내('C2'); assert.deepEqual([온그림.냄, 온그림.그림], [1, [createHash('sha256').update(fs.readFileSync(path.join(폴더, '002_C2', '1_시작.png'))).digest('hex')]], '승인한 그림이 아닌 것을 보냈다'); assert.deepEqual(fs.readdirSync(편).filter((x) => x.startsWith('내는중-')), []);
    쓰기(path.join(폴더, '003_C3', '1_시작.png'), 그림(5)); const 바뀜 = await 내('C3'); assert.deepEqual([바뀜.냄, 바뀜.올림], [0, 0]); assert.match(바뀜.오류, /바뀌었|바뀌어|달라|다릅니다|변경/);
    await o.판보내기('고친 판'); const 새판 = await 내('C4'); assert.deepEqual([새판.냄, 새판.올림], [0, 0]); assert.match(새판.오류, /뒤에 2판/);
    // 그 판을 승인받아 굳혀도, 앞 승인과 견준 꾸러미는 다시 검사하기 전에는 내지 않는다
    await o.손님동작({ action: 'approve_draft', round: 2, terms: true }); assert.equal((await 도구.대조(ws, 편)).굳힘, true); const 옛꾸러미 = await 내('C4'); assert.deepEqual([옛꾸러미.냄, 옛꾸러미.올림], [0, 0]); assert.match(옛꾸러미.오류, /손님승인\.json이 바뀌었다/);
    p.stdin.write('\n'); assert.match((await 다음()).끝, /내지 않았다/);
  } finally { p.stdin.end(); await 끝남; }
});

시험('끝 코드: 내기 직전에 한 판이라도 멈추면 세 도구의 명령이 모두 실패로 끝난다', async () => {
  const f = await 회사(), { o, 편, env, 폴더 } = await 굽을편(f), 집 = path.join(편, '집'), 캔버스집 = path.join(집, '.ai-tools', 'dreamina-canvas'), 판들 = ['C1', 'C2']; fs.mkdirSync(캔버스집, { recursive: true });
  const 띄움 = (이름, ...인자) => {
    const p = spawn(파이썬, ['-I', '-X', 'utf8', 시험기, '끝까지', 이름, 집, ...인자], { env, windowsHide: true }); let out = '', err = '', 됨; const 준비 = new Promise((r) => { 됨 = r; });
    p.stdout.setEncoding('utf8').on('data', (d) => { out += d; if (/^\{"준비"/m.test(out)) 됨(true); }); p.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    const 끝 = new Promise((r) => p.on('close', (코드) => { 됨(false); const 센 = JSON.parse(/^\{"냈다".*$/m.exec(out)?.[0] || '{}'); r({ 코드, 냄: 센.냈다, 올림: 센.올림, 글: out + err }); }));
    return { 준비, 끝: () => { p.stdin.end('\n'); return 끝; } };
  };
  const 명령 = { 크레딧: [폴더, ...판들], 드리미나: [폴더, ...판들, '--캔버스', 'order-1', '--받을곳', path.join(편, '받음드리미나')], 해피완: [폴더, ...판들, '--받을곳', path.join(편, '받음해피완')] };
  const 모두 = async (바꿈) => { const 셋 = Object.entries(명령).map(([이름, 인자]) => [이름, 띄움(이름, ...인자)]); let 끝들; try { for (const [이름, x] of 셋) if (!(await x.준비)) assert.fail(`${이름}: ${(await x.끝()).글.slice(-2500)}`); await 바꿈(); } finally { 끝들 = await Promise.all(셋.map(async ([이름, x]) => [이름, await x.끝()])); } return Object.fromEntries(끝들); }; // 하나가 먼저 죽어도 나머지의 입력을 닫아 끝까지 거둔다
  const 앞영상 = path.join(편, '받음', 'C1__2.mp4'); 쓰기(앞영상, '앞 영상');
  const c2 = path.join(폴더, '002_C2', '지시문.txt'), 글 = fs.readFileSync(c2), 바뀜 = await 모두(() => fs.appendFileSync(c2, '\nchanged')), 없앰 = await 모두(() => fs.rmSync(c2)); fs.writeFileSync(c2, 글);
  for (const [이름, r] of Object.entries(없앰)) assert.deepEqual([r.코드, r.냄], [1, 이름 === '해피완' ? 0 : 1], `${이름}: ${r.글.slice(-1500)}`);
  for (const [이름, r] of Object.entries(바뀜)) { assert.equal(r.코드, 1, `${이름}: ${r.글.slice(-1500)}`); assert.equal(r.냄, 이름 === '해피완' ? 0 : 1, 이름); assert.match(r.글, /바뀌었/, 이름); }
  // 앞 번호가 빠진 자리에 새 이름으로 받고, 있던 영상은 비우지 않는다
  assert.equal(fs.readFileSync(앞영상, 'utf8'), '앞 영상'); assert.equal(fs.readFileSync(path.join(편, '받음', 'C1.mp4'), 'utf8'), 'new');
  // 검사를 지난 뒤 모든 판이 올리기 전에 멈추면 새 캔버스의 주인도 적지 않는다
  명령.드리미나[명령.드리미나.indexOf('order-1')] = 'new-2'; const 취소 = await 모두(() => o.직원({ action: 'payment_cancel', note: '시험 취소' }, '대표')); 명령.드리미나[명령.드리미나.indexOf('new-2')] = 'order-1'; for (const [이름, r] of Object.entries(취소)) { assert.equal(r.코드, 1, `${이름}: ${r.글.slice(-1500)}`); assert.equal(r.냄, 0, 이름); assert.match(r.글, /결제가 확인 상태가/, 이름); }
  await o.직원({ action: 'payment_confirm' }, '대표'); fs.rmSync(path.join(편, '받음해피완'), { recursive: true }); const 좋음 = await 모두(() => {}); for (const [이름, r] of Object.entries(좋음)) assert.deepEqual([r.코드, r.냄], [0, 2], `${이름}: ${r.글.slice(-1500)}`);
  // 캔버스는 주인 하나의 것이다 — 첫 첨부를 올리기 직전에 주인을 적고, 다른 주문 · 기본 캔버스 · 우리 편과 섞이면 아무것도 올리지 않는다
  const 주인들 = path.join(캔버스집, '캔버스주인'), 주인 = (id) => { try { return fs.readFileSync(path.join(주인들, `${id}.txt`), 'utf8'); } catch { return null; } }; assert.equal(주인('order-1'), o.번호); assert.deepEqual(좋음.드리미나.올림, ['order-1', 'order-1']);
  쓰기(path.join(주인들, 'order-2.txt'), 'P-1111-AAAA'); 쓰기(path.join(캔버스집, '캔버스_ultra.txt'), 'base-1\n'); 쓰기(path.join(캔버스집, '캔버스_founder.txt'), 'order-1\n'); const 우리집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-own-')), 우리 = path.join(우리집, '꾸러미'); // 받을 곳이 꾸러미 옆 받음/이라, 임시 폴더 바로 아래에 두면 같은 때 도는 시험끼리 한 잠금을 다툰다
  쓰기(path.join(우리, '_순서.json'), [{ 순서: 1, id: '우리1', 폴더: '001', 파일: [], '빠진 파일': [], '판 수': 1, 길이: 5, 비율: '16:9', 소리: '끔' }]); 쓰기(path.join(우리, '001', '지시문.txt'), 지시문.C4.replace('@이미지 1 is the exact first frame of this video.\n', ''));
  try {
    // 우리 편이 먼저 쓴 전용 캔버스와 기본 캔버스도 주인이 남아, 손님 편이 나중에 들어오지 못한다
    for (const [id, ...인자] of [['own-1', '--캔버스', 'own-1'], ['base-1', '--계정', 'ultra']]) { const r = await 띄움('드리미나', 우리, ...인자).끝(); assert.equal(r.냄, 1, r.글.slice(-1500)); assert.equal(주인(id), '자사'); }
    for (const [까닭, ...인자] of [[/다른 손님 주문\(P-1111-AAAA\)/, 폴더, '--캔버스', 'order-2'], [/기본 캔버스에 올리지 않는다/, 폴더, '--캔버스', 'base-1'], [/우리 편이 쓰던 것/, 폴더, '--캔버스', 'own-1'], [/ID의 꼴이 아니다/, 폴더, '--캔버스', '../order-1'], [/우리 편의 캔버스 ID/, 우리, '--캔버스', 'order-1'], [/우리 편의 캔버스 ID/, 우리, '--계정', 'founder'], [/한 번에 한 주문의 꾸러미만/, 폴더, 우리, '--캔버스', 'order-1'], [/꾸러미에 없는 판/, 폴더, '없는판', '--캔버스', 'new-1'], [/상한/, 폴더, '--캔버스', 'new-1', '--상한', '1']]) { const r = await 띄움('드리미나', ...인자).끝(); assert.deepEqual([r.코드, r.냄, r.올림], [1, 0, []], r.글.slice(-1500)); assert.match(r.글, 까닭); }
    assert.deepEqual([주인('new-1'), 주인('new-2')], [null, null], '한 번도 올리지 않은 캔버스를 차지했다');
  } finally { fs.rmSync(우리집, { recursive: true, force: true }); }
  // 편 폴더를 그대로 꾸러미로 써도 받을 곳은 편 폴더의 받음/이고, 크레딧내기도 받을 곳을 따로 받는다
  for (const x of fs.readdirSync(폴더)) fs.renameSync(path.join(폴더, x), path.join(편, x)); fs.rmSync(path.join(편, '받음'), { recursive: true }); const 받은것 = (자리) => { try { return fs.readdirSync(path.join(편, 자리)).filter((x) => x.endsWith('.mp4')); } catch { return []; } };
  for (const [이름, 자리, ...더] of [['크레딧', '받음'], ['크레딧', '딴받음', '--받을곳', path.join(편, '딴받음')], ['드리미나', '받음', '--캔버스', 'solo-1'], ['해피완', '받음']]) { const 앞 = 받은것(자리).length, r = await 띄움(이름, 편, 'C1', ...더).끝(); assert.deepEqual([r.코드, r.냄], [0, 1], `${이름}: ${r.글.slice(-1500)}`); if (이름 !== '드리미나') assert.equal(받은것(자리).length, 앞 + 1, `${이름}: ${자리}`); }
  for (const [까닭, ...더] of [[/편 폴더 밖/, '--받을곳', path.join(보관, '밖받음')], [/받을 폴더를 적는다/, '--받을곳']]) { const r = await 띄움('크레딧', 편, 'C1', ...더).끝(); assert.deepEqual([r.코드, r.냄], [1, 0], r.글.slice(-1500)); assert.match(r.글, 까닭); } assert.equal(fs.existsSync(path.join(path.dirname(편), '받음')), false);
  쓰기(path.join(편, '딴받음', '.git'), 'gitdir: x'); const 앞수 = 받은것('딴받음').length, 깃받음 = await 띄움('크레딧', 편, 'C1', '--받을곳', path.join(편, '딴받음')).끝(); assert.deepEqual([깃받음.코드, 깃받음.냄, 받은것('딴받음').length], [1, 0, 앞수]); assert.match(깃받음.글, /git 작업본이 있다/);
});

describe('PULSE 굽기 전 관문', { concurrency: 4 }, () => { for (const [이름, fn] of 시험들) test(이름, { skip: !파이썬 && '파이썬 없음' }, fn); });
