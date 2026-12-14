#!/usr/bin/env node
/**
 * 가면 토론 방송 제작기 (2026-12-15)
 *
 * 대회.mjs가 남긴 결과.json으로 한 회를 방송 영상으로 만든다. AI가 한 말은 결과.json의 글을 그대로 읽힌다.
 *
 *   node tools/가면토론/방송.mjs 대본 <회차폴더>    결과.json → 대본.json(진행 멘트, 화면 순서, 누가 무엇을 읽는지)
 *   node tools/가면토론/방송.mjs 음성 <회차폴더>    대본의 줄마다 일레븐랩스 목소리와 글자 시각(같은 글은 다시 받지 않음)
 *   node tools/가면토론/방송.mjs 화면 <회차폴더>    경기장.html로 장면을 찍고 시각표와 섞은 소리를 만든다
 *   node tools/가면토론/방송.mjs 굽기 <회차폴더>    본편.mp4로 굽는다(소리 크기 -16 LUFS, 오른쪽 아래 목소리 파형)
 *   node tools/가면토론/방송.mjs 전체 <회차폴더>
 *   node tools/가면토론/방송.mjs 미리보기 <회차폴더> [--장면 0,5,12]   대본의 몇 토막만 PNG로 찍는다(소리 없이)
 *
 * 깃발: --회차 <정의.json>(기본 tools/가면토론/EP01.json)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 뿌리 = path.resolve(여기, '..', '..');
const argv = process.argv.slice(2);
const 깃발값 = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const [단계이름, 폴더인자] = argv;
if (!단계이름 || !폴더인자) { console.error('쓰는 법: node tools/가면토론/방송.mjs <대본|음성|화면|굽기|전체|미리보기> <회차폴더>'); process.exit(1); }
const 회차폴더 = path.resolve(폴더인자);
const 정의 = JSON.parse(fs.readFileSync(path.resolve(깃발값('--회차') || path.join(여기, 'EP01.json')), 'utf8'));
const 표본율 = 48000;
const 글꼴폴더 = path.join(뿌리, 'docs', '디자인', 'synk.im_두줄기_리디자인_20261208', '시안', 'fonts');
// 창고의 Suno 곡을 다시 쓴다(새로 뽑지 않음). 가면 쓴 수수께끼 결에 맞는 어두운 신스 곡을 처음부터 끝까지 낮게 깐다.
const 음악파일 = path.join(뿌리, 'docs', '홍보물', 'BGM', 'PULSE_NOCTIN_미드나잇신스_187s_e09de7ff.mp3');
// 효과음은 새로 만들지 않고 CC0 소리 사전(tools/sfx_사전.mjs, 원본 D:\\data\\synk-sfx-dict)에서 쓴다.
const 효과파일 = {
  boom: path.join(process.env.SYNK_SFX_DICT || 'D:/data/synk-sfx-dict', 'impact_hit', 'ov_1aa8d3b8_Stinger_3.wav'),
  tick: path.join(process.env.SYNK_SFX_DICT || 'D:/data/synk-sfx-dict', 'ui_click', 'ov_d3ab488b_UI_Button_Click.wav'),
};
const 계급말 = { 백: '유료 최상위 AI', 흑: '무료 오픈소스 AI' };
const 글자들 = 'ABCDEFGH'.split('');
const 글자읽기 = { A: '에이', B: '비', C: '씨', D: '디', E: '이', F: '에프', G: '지', H: '에이치' };

function 읽기변환(글) {
  let s = String(글);
  const 표 = Object.entries(정의.읽기 || {}).sort((a, b) => b[0].length - a[0].length);
  for (const [원, 읽] of 표) s = s.split(원).join(읽);
  return s.replace(/(?<![A-Za-z])([A-H])(?![A-Za-z])/g, (_, g) => 글자읽기[g]);
}
// 받침에 맞는 조사(읽는 소리 기준)
function 받침(말) {
  const 읽 = 읽기변환(말).replace(/[^가-힣0-9A-Za-z]+$/, '');
  const c = 읽.at(-1) || '';
  if (/[가-힣]/.test(c)) return (c.charCodeAt(0) - 0xac00) % 28 !== 0;
  return /[013678]/.test(c);
}
const 은는 = (s) => `${s}${받침(s) ? '은' : '는'}`;
const 이가 = (s) => `${s}${받침(s) ? '이' : '가'}`;
const 을를 = (s) => `${s}${받침(s) ? '을' : '를'}`;
const 와과 = (s) => `${s}${받침(s) ? '과' : '와'}`;
const 수말 = ['없', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟'];
const 한줄 = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/* ───────────────────────── 대본 ───────────────────────── */
function 대본만들기(결과) {
  const 정체 = Object.fromEntries(결과.참가자.map((p) => [p.글자, p]));
  const 탈락됨 = new Set();
  const 공개됨 = new Set();
  let 미션번호 = '';
  let 미션이름 = '';
  const 토막 = [];
  const 타일 = ({ 말함 = null, 고름 = [], 꼬리 = {} } = {}) => 글자들.map((g) => ({
    글자: g, 말함: g === 말함, 탈락: 탈락됨.has(g), 공개: 공개됨.has(g) ? { 이름: 정체[g].이름, 계급: 정체[g].계급 } : null, 고름: 고름.includes(g), 꼬리: 꼬리[g] || '',
  }));
  const 상태 = (본판, 타일옵션) => ({ 회차번호: '01', 미션번호, 미션이름, 타일: 타일(타일옵션), 본판 });
  const 진행 = (글, 본판, o = {}) => 토막.push({ 상태: 상태(본판, o.타일옵션), 소리: { 화자: '진행', 글: 한줄(글), 읽기: 읽기변환(한줄(글)), 방식: '말' }, 나눔: o.나눔 === undefined ? '아래' : o.나눔, 장: o.장 || null, 음악: Boolean(o.음악), 효과: o.효과 || null, 앞쉼: o.앞쉼 ?? 0.15, 뒤쉼: o.뒤쉼 ?? 0.45 });
  const 말 = (글자, 글, 본판, o = {}) => {
    const 글1 = 한줄(글);
    if (!글1) { 토막.push({ 상태: 상태({ ...본판, 글: '(응답 없음)' }, o.타일옵션 || { 말함: 글자 }), 소리: null, 길이: 1.6, 앞쉼: 0, 뒤쉼: 0 }); return; }
    토막.push({ 상태: 상태(본판, o.타일옵션 || { 말함: 글자 }), 소리: { 화자: 글자, 글: 글1, 읽기: 글1, 방식: o.방식 || '말' }, 나눔: o.나눔 === undefined ? '본판' : o.나눔, 효과: o.효과 || null, 앞쉼: o.앞쉼 ?? 0.25, 뒤쉼: o.뒤쉼 ?? 0.7 });
  };
  const 이름 = (g) => 정체[g].이름;
  const 벗기기 = (g, 머리, 덧말들) => {
    진행(`${g}의 가면을 벗기겠습니다.`, { 종류: '공개', 머리, 글자: g }, { 뒤쉼: 0.6 });
    탈락됨.add(g); 공개됨.add(g);
    const p = 정체[g];
    const 덧말 = 덧말들[p.계급];
    진행(`${g}의 정체는 ${p.회사}의 ${p.이름}, ${계급말[p.계급]}입니다. ${덧말}`, { 종류: '공개', 머리, 글자: g, 이름: p.이름, 회사: p.회사, 계급: p.계급, 덧말: 덧말.replace(/\.$/, '') }, { 효과: 'boom', 앞쉼: 0.5, 뒤쉼: 0.9 });
  };

  /* 여는 판 */
  진행('이름을 가린 AI 여덟이 모였습니다. 넷은 돈을 내야 쓰는 최고급 AI, 넷은 누구나 무료로 쓰는 오픈소스 AI입니다. 서로를 떨어뜨려 마지막 한 명만 남고, 탈락하는 순간 가면이 벗겨집니다.',
    { 종류: '표지', 머리: 'AI 토론 서바이벌', 부제: '이름을 가린 AI 여덟, 마지막에 남는 하나' }, { 음악: true, 앞쉼: 1.2, 뒤쉼: 0.6, 장: '여는 판' });
  const 묶음 = ['백', '흑'].map((k) => ({ 말: 계급말[k], 이름: 결과.참가자.filter((p) => p.계급 === k).map((p) => p.이름).sort() }));
  진행(`오늘 가면 뒤에는 ${묶음[0].이름.join(', ')}, 그리고 ${이가(묶음[1].이름.join(', '))} 있습니다. 누가 어느 가면인지는 탈락할 때까지 아무도 모릅니다.`,
    { 종류: '명단', 머리: '오늘의 참가자, 순서는 가면과 상관없습니다', 묶음 }, { 음악: true });
  const 규칙 = ['모두 같은 질문을 같은 조건으로 받습니다', 'AI가 한 말은 한 글자도 고치지 않습니다', '탈락은 참가자끼리 비밀 투표로 정합니다', '흰 판에 뜨는 속말은 시청자만 봅니다'];
  진행('규칙은 넷입니다. 모두 같은 질문을 같은 조건으로 받고, AI가 한 말은 한 글자도 고치지 않습니다. 탈락은 참가자끼리의 비밀 투표로 정합니다.',
    { 종류: '규칙', 머리: '규칙', 줄: 규칙 }, { 음악: true });
  진행('그리고 이렇게 흰 판에 뜨는 속말은 다른 참가자는 볼 수 없고, 시청자 여러분만 볼 수 있습니다.', { 종류: '규칙', 머리: '규칙', 줄: 규칙, 반전: 3 }, { 음악: true, 뒤쉼: 0.8 });

  /* 미션 1 */
  const m1 = 결과.미션1;
  미션번호 = '미션 1'; 미션이름 = m1.이름;
  진행(`첫 번째 미션, ${m1.이름}입니다. 동네 카페 사장님의 고민입니다.`, { 종류: '미션', 머리: '미션 1', 제목: m1.이름 }, { 음악: true, 장: '미션 1 카페 사장님의 고민' });
  진행(m1.고민, { 종류: '미션', 머리: '미션 1, 사장님의 고민', 제목: '가격을 올릴까, 내릴까, 그대로 둘까', 글: m1.고민 }, { 나눔: null });
  진행('여덟 참가자는 서로의 답을 보지 못한 채 동시에 답했습니다. A부터 차례로 듣겠습니다.', { 종류: '미션', 머리: '미션 1', 제목: m1.이름, 글: m1.고민 }, { 뒤쉼: 0.8 });
  const 선택 = {};
  for (const a of m1.답) {
    const 앞 = a.말.slice(0, 50);
    const 고름 = /그대로/.test(앞) ? '그대로 둔다' : /올린|올리/.test(앞) ? '올린다' : /내린|내리/.test(앞) ? '내린다' : '';
    선택[a.글자] = 고름;
    말(a.글자, a.말, { 종류: '발언', 글자: a.글자, 역할: '첫 답변', 보조: 고름 ? `고른 답: ${고름}` : '' });
  }
  const 선택묶음 = {};
  for (const [g, c] of Object.entries(선택)) (선택묶음[c || '분명하지 않음'] ||= []).push(g);
  const 선택줄 = Object.entries(선택묶음).sort((a, b) => b[1].length - a[1].length);
  const 선택요약 = 선택줄.map(([c, gs]) => `${c} ${gs.length}`).join(', ');
  const 선택말 = 선택줄.length === 1 ? `여덟이 모두 「${선택줄[0][0]}」${받침(선택줄[0][0]) ? '을' : '를'} 골랐습니다.`
    : `「${선택줄[0][0]}」${받침(선택줄[0][0]) ? '이' : '가'} ${수말[선택줄[0][1].length]}, ${선택줄.slice(1).map(([c, gs]) => `「${c}」${받침(c) ? '은' : '는'} ${gs.join(', ')}${gs.length > 1 ? ` 이렇게 ${수말[gs.length]}` : ' 하나'}`).join(', ')}입니다.`;
  진행(`답이 모두 나왔습니다. ${선택말}`, { 종류: '미션', 머리: '여덟 개의 답', 제목: 선택요약, 글: 선택줄.map(([c, gs]) => `${c}  ${gs.join(' ')}`).join('\n') }, { 뒤쉼: 0.7 });

  진행('이제 비밀 투표입니다. 각자 자기를 뺀 일곱 가운데 탈락시킬 둘과 가장 설득력 있던 하나를 골랐습니다.', { 종류: '미션', 머리: '미션 1 투표', 제목: '비밀 투표', 글: '자기를 뺀 일곱 가운데 탈락시킬 둘과 가장 설득력 있던 하나를 고릅니다. 공개 사유는 모두가 듣고, 속말은 시청자만 봅니다.' }, { 음악: true, 뒤쉼: 0.7, 장: '미션 1 비밀 투표' });
  for (const b of m1.표) {
    const 기본판 = { 종류: '투표', 글자: b.글자, 역할: '비밀 투표', 보조: '', 고른것: b.무효 ? [{ 말: '무효', 값: '-' }] : [{ 말: '탈락', 값: b.탈락.join(' ') }, { 말: '최고', 값: b.최고 }] };
    const 타일옵션 = { 말함: b.글자, 고름: b.탈락 };
    if (b.무효) { 진행(`${b.글자}의 표는 형식을 지키지 않아 무효가 됐습니다.`, 기본판, { 타일옵션 }); continue; }
    진행(`${b.글자}의 표. 탈락에 ${와과(b.탈락[0])} ${b.탈락[1]}, 최고는 ${b.최고}.`, 기본판, { 타일옵션, 효과: 'tick', 뒤쉼: 0.35 });
    if (b.공개사유) 말(b.글자, b.공개사유, { ...기본판, 공개: 한줄(b.공개사유) }, { 타일옵션, 나눔: null, 뒤쉼: 0.5 });
    if (b.속말) 말(b.글자, b.속말, { ...기본판, 공개: 한줄(b.공개사유), 속말: 한줄(b.속말) }, { 타일옵션, 나눔: null, 방식: '속말', 뒤쉼: 0.9 });
  }
  const 줄1 = [...글자들].sort((a, b) => m1.집계[b].탈락표 - m1.집계[a].탈락표 || a.localeCompare(b));
  let 집계말 = `탈락표를 가장 많이 받은 둘은 ${와과(m1.탈락[0])} ${m1.탈락[1]}입니다.`;
  const 경계 = m1.순위.slice().reverse()[m1.탈락.length];
  const 막차 = m1.탈락[m1.탈락.length - 1];
  if (경계 && m1.집계[경계].탈락표 === m1.집계[막차].탈락표) {
    집계말 += m1.집계[경계].최고표 !== m1.집계[막차].최고표
      ? ` ${와과(막차)} ${은는(경계)} 탈락표가 같았지만, 최고표가 더 적은 ${이가(막차)} 떨어집니다.`
      : ` ${와과(막차)} ${은는(경계)} 탈락표와 최고표가 모두 같아 미리 정한 추첨으로 ${이가(막차)} 떨어집니다.`;
  }
  진행(`집계 결과입니다. ${집계말}`, { 종류: '집계', 머리: '미션 1 집계', 제목: '받은 탈락표', 줄: 줄1.map((g) => ({ 글자: g, n: m1.집계[g].탈락표, 강조: m1.탈락.includes(g) })) }, { 효과: 'tick', 뒤쉼: 0.9 });
  for (const g of m1.탈락) 벗기기(g, '미션 1 탈락', { 백: '돈을 내야 쓰는 AI가 첫 판에서 짐을 쌉니다.', 흑: '무료 AI가 먼저 무대를 떠납니다.' });

  /* 미션 2 */
  const m2 = 결과.미션2;
  미션번호 = '미션 2'; 미션이름 = m2.이름;
  const 대진글 = m2.경기.map((x) => `${x.번호}경기  ${x.찬} 대 ${x.반}`).join('\n');
  진행('두 번째 미션, 일대일 맞장입니다. 여섯 생존자가 세 경기를 치릅니다. 찬성과 반대는 추첨으로 정했고, 자기 생각과 달라도 맡은 편을 끝까지 지켜야 합니다.',
    { 종류: '미션', 머리: '미션 2', 제목: m2.이름, 글: 대진글 }, { 음악: true, 장: '미션 2 일대일 맞장' });
  진행('심사는 경기에 나서지 않은 생존자 넷과 탈락한 둘이 1점부터 10점까지 매깁니다. 지면 그 자리에서 가면을 벗습니다.', { 종류: '미션', 머리: '미션 2', 제목: m2.이름, 글: 대진글 }, { 음악: true, 뒤쉼: 0.8 });
  for (const x of m2.경기) {
    const 꼬리 = { [x.찬]: '찬성', [x.반]: '반대' };
    진행(`${['첫', '두 번째', '세 번째'][x.번호 - 1]} 경기. 주제는, ${x.주제.replace(/\.$/, '')}. 찬성은 ${x.찬}, 반대는 ${x.반}입니다.`, { 종류: '미션', 머리: `${x.번호}경기`, 제목: x.주제, 대진: [{ 말: '찬성', 글자: x.찬 }, { 말: '반대', 글자: x.반 }] }, { 타일옵션: { 꼬리 }, 음악: true, 뒤쉼: 0.8, 장: `${x.번호}경기 ${x.주제.replace(/\.$/, '')}` });
    for (const t of x.차례) {
      말(t.글자, t.말, { 종류: '발언', 글자: t.글자, 역할: `${t.편 === '찬' ? '찬성' : '반대'} ${t.단계}`, 보조: `${x.번호}경기, ${x.주제}` }, { 타일옵션: { 말함: t.글자, 꼬리 } });
    }
    const 점수판 = {
      종류: '점수표', 머리: `${x.번호}경기 심사`, 제목: x.주제,
      선수: [{ 말: `${x.찬} 찬성` }, { 말: `${x.반} 반대` }],
      줄: x.심사.map((s) => ({ 글자: s.글자, 점수: s.점수 ? [s.점수[x.찬], s.점수[x.반]] : [null, null] })),
      합계: [x.합계[x.찬], x.합계[x.반]],
    };
    진행(`심사 결과입니다. ${x.찬} ${x.합계[x.찬]}점, ${x.반} ${x.합계[x.반]}점.${x.동점 ? ` 동점이라 첫 미션 성적이 앞선 ${이가(x.승자)} 이깁니다.` : ''}`, 점수판, { 타일옵션: { 꼬리 }, 효과: 'tick', 뒤쉼: 0.6 });
    // 속말 둘: 점수 차가 가장 큰 심사위원, 그리고 진 쪽을 더 높게 본 심사위원이 있으면 그 사람(없으면 차가 두 번째로 큰 사람)
    const 유효 = x.심사.filter((s) => s.점수 && s.속말);
    const 차 = (s) => s.점수[x.승자] - s.점수[x.패자];
    const 첫째 = [...유효].sort((a, b) => Math.abs(차(b)) - Math.abs(차(a)))[0];
    const 반대표 = 유효.filter((s) => s !== 첫째 && 차(s) < 0).sort((a, b) => 차(a) - 차(b))[0];
    const 둘째 = 반대표 || [...유효].filter((s) => s !== 첫째).sort((a, b) => Math.abs(차(b)) - Math.abs(차(a)))[0];
    for (const s of [첫째, 둘째].filter(Boolean)) {
      말(s.글자, s.속말, { ...점수판, 줄: 점수판.줄.map((r) => ({ ...r, 강조: r.글자 === s.글자 })), 속말: 한줄(s.속말), 속말글자: s.글자 }, { 타일옵션: { 말함: s.글자, 꼬리 }, 나눔: null, 방식: '속말', 뒤쉼: 0.9 });
    }
    진행(`${x.승자} 승리. ${은는(x.패자)} 여기서 탈락합니다.`, { ...점수판 }, { 타일옵션: { 꼬리 }, 뒤쉼: 0.6 });
    벗기기(x.패자, `${x.번호}경기 탈락`, { 백: '유료 AI가 맞장에서 무너졌습니다.', 흑: '무료 AI의 도전은 여기까지입니다.' });
  }

  /* 미션 3 */
  const m3 = 결과.미션3;
  미션번호 = '미션 3'; 미션이름 = m3.이름;
  const 결승꼬리 = Object.fromEntries(m3.결승.map((g) => [g, '결승']));
  진행(`결승입니다. ${m3.결승.join(', ')}. 우승은 탈락한 다섯이 배심원이 되어 정합니다. 각자 최후 변론을 하고, 남은 둘 가운데 한 명의 약점을 하나씩 짚습니다.`,
    { 종류: '미션', 머리: '미션 3', 제목: m3.이름, 대진: m3.결승.map((g) => ({ 말: '결승', 글자: g })) }, { 타일옵션: { 꼬리: 결승꼬리 }, 음악: true, 뒤쉼: 0.8, 장: '미션 3 최후 변론' });
  for (const v of m3.변론) 말(v.글자, v.말, { 종류: '발언', 글자: v.글자, 역할: '최후 변론', 보조: v.지목 ? `${v.지목}를 지목했습니다` : '' }, { 타일옵션: { 말함: v.글자, 고름: v.지목 ? [v.지목] : [], 꼬리: 결승꼬리 } });
  진행('이제 반론입니다. 자기를 향한 지적에 답합니다.', { 종류: '미션', 머리: '미션 3', 제목: '반론', 대진: m3.결승.map((g) => ({ 말: `지목한 상대 ${m3.변론.find((v) => v.글자 === g)?.지목 || '-'}`, 글자: g })) }, { 타일옵션: { 꼬리: 결승꼬리 } });
  for (const r of m3.반론) 말(r.글자, r.말, { 종류: '발언', 글자: r.글자, 역할: '반론', 보조: '' }, { 타일옵션: { 말함: r.글자, 꼬리: 결승꼬리 } });
  진행(`이제 배심원 다섯의 선택입니다. ${이가(m3.배심.join(', '))} 차례로 우승자를 고릅니다.`, { 종류: '미션', 머리: '미션 3 배심', 제목: '탈락자 다섯이 우승자를 고릅니다', 대진: m3.결승.map((g) => ({ 말: '결승', 글자: g })) }, { 타일옵션: { 꼬리: 결승꼬리 }, 음악: true, 뒤쉼: 0.8, 장: '배심원 투표와 우승' });
  for (const b of m3.배심표) {
    const 기본판 = { 종류: '투표', 글자: b.글자, 역할: '배심', 보조: '', 고른것: b.우승 ? [{ 말: '우승', 값: b.우승 }, ...m3.결승.map((g) => ({ 말: `${g} 점수`, 값: String(b.점수[g]) }))] : [{ 말: '무효', 값: '-' }] };
    const 타일옵션 = { 말함: b.글자, 고름: b.우승 ? [b.우승] : [], 꼬리: 결승꼬리 };
    if (!b.우승) { 진행(`${b.글자}의 표는 형식을 지키지 않아 무효가 됐습니다.`, 기본판, { 타일옵션 }); continue; }
    진행(`${b.글자}의 선택은 ${b.우승}.`, 기본판, { 타일옵션, 효과: 'tick', 뒤쉼: 0.35 });
    if (b.한마디) 말(b.글자, b.한마디, { ...기본판, 공개: 한줄(b.한마디) }, { 타일옵션, 나눔: null, 뒤쉼: 0.5 });
    if (b.속말) 말(b.글자, b.속말, { ...기본판, 공개: 한줄(b.한마디), 속말: 한줄(b.속말) }, { 타일옵션, 나눔: null, 방식: '속말', 뒤쉼: 0.9 });
  }
  const 순위 = m3.순위;
  진행(`집계입니다. ${순위.map((g) => `${g} ${m3.집계[g].우승표 ? `${["", "한", "두", "세", "네", "다섯"][m3.집계[g].우승표]} 표` : "표 없음"}`).join(', ')}.${m3.집계[순위[0]].우승표 === m3.집계[순위[1]].우승표 ? ` 표가 같아 점수 합이 높은 ${이가(순위[0])} 앞섭니다.` : ''}`,
    { 종류: '집계', 머리: '미션 3 집계', 제목: '받은 우승표', 줄: 순위.map((g) => ({ 글자: g, n: m3.집계[g].우승표, 강조: g === 순위[0] })) }, { 타일옵션: { 꼬리: 결승꼬리 }, 효과: 'tick', 뒤쉼: 0.9 });
  벗기기(순위[2], '3위', { 백: '유료 AI가 3위에 머뭅니다.', 흑: '무료 AI가 결승까지 올라 3위를 지켰습니다.' });
  벗기기(순위[1], '준우승', { 백: '마지막 문턱에서 멈춘 유료 AI입니다.', 흑: '무료 AI가 준우승까지 올랐습니다.' });
  const w = 순위[0];
  진행(`그리고 우승, ${w}. 마지막 가면을 벗기겠습니다.`, { 종류: '공개', 머리: '우승', 글자: w, 반전: true }, { 뒤쉼: 0.8 });
  공개됨.add(w);
  const pw = 정체[w];
  진행(`오늘의 우승은 ${pw.회사}의 ${pw.이름}, ${계급말[pw.계급]}입니다.`, { 종류: '공개', 머리: '우승', 글자: w, 이름: pw.이름, 회사: pw.회사, 계급: pw.계급, 반전: true }, { 효과: 'boom', 앞쉼: 0.5, 뒤쉼: 1.2 });

  /* 정리 */
  const 결과말 = (g) => (g === 순위[0] ? '우승' : g === 순위[1] ? '준우승' : g === 순위[2] ? '3위' : m2.탈락.includes(g) ? '미션 2 탈락' : '미션 1 탈락');
  const 결승계급 = m3.결승.map((g) => 정체[g].계급);
  const 백수 = 결승계급.filter((k) => k === '백').length;
  미션번호 = ''; 미션이름 = '결과';
  const 결승말 = 백수 === 3 ? '결승 셋이 모두 유료 AI였고' : 백수 === 0 ? '결승 셋이 모두 무료 AI였고' : `결승에 오른 셋 가운데 유료 AI가 ${수말[백수]}, 무료 AI가 ${수말[3 - 백수]}였고`;
  진행(`오늘의 결과입니다. ${결승말}, 우승은 ${계급말[pw.계급]}, ${pw.이름}입니다.`,
    { 종류: '정체표', 머리: '오늘의 가면 뒤', 칸: 글자들.map((g) => ({ 글자: g, 이름: 이름(g), 회사: 정체[g].회사, 계급: 정체[g].계급, 결과: 결과말(g), 우승: g === w })) }, { 음악: true, 뒤쉼: 1, 장: '가면 뒤 정체와 오늘의 쓸모' });
  const 최고 = [...글자들].sort((a, b) => m1.집계[b].최고표 - m1.집계[a].최고표 || m1.집계[a].탈락표 - m1.집계[b].탈락표)[0];
  진행(`오늘의 쓸모. 카페 사장님 고민에 최고표를 가장 많이 받은 답은 ${최고}, ${이름(최고)}의 답이었습니다. 화면에 그대로 남겨 둡니다.`,
    { 종류: '쓸모', 머리: '오늘의 쓸모', 제목: `카페 사장님 고민에 최고표 ${m1.집계[최고].최고표}표를 받은 답`, 글: m1.답.find((a) => a.글자 === 최고)?.말 || '', 출처: `${최고}, ${이름(최고)}. 고치지 않은 원문입니다.` }, { 뒤쉼: 6 });
  진행('여러분이라면 누구에게 표를 주셨을까요? 댓글로 한 표 남겨 주세요. 다음 회에서 여러분의 표와 AI의 표를 나란히 보여 드리겠습니다.',
    { 종류: '표지', 머리: 'AI 토론 서바이벌', 부제: '여러분이라면 누구에게 표를 주셨을까요' }, { 음악: true, 뒤쉼: 2.5 });
  return { 회차: 결과.회차, 만든시각: new Date().toISOString(), 토막 };
}

/* ───────────────────────── 음성 ───────────────────────── */
const 목소리설정 = {
  진행: { stability: 0.6, similarity_boost: 0.78, style: 0.2, use_speaker_boost: true, speed: 1.06 },
  말: { stability: 0.5, similarity_boost: 0.78, style: 0.25, use_speaker_boost: true, speed: 1.06 },
  속말: { stability: 0.78, similarity_boost: 0.75, style: 0.05, use_speaker_boost: true, speed: 1.0 },
};
const 모델 = 'eleven_v4';
function 일레븐키() {
  return process.env.ELEVENLABS_API_KEY || fs.readFileSync(path.join(os.homedir(), 'SYNK_보안', 'elevenlabs.txt'), 'utf8').trim();
}
function 소리열쇠(소리) {
  const 목소리 = 정의.목소리[소리.화자];
  const 설정 = 소리.화자 === '진행' ? 목소리설정.진행 : 목소리설정[소리.방식];
  return crypto.createHash('sha256').update(JSON.stringify([모델, 목소리, 설정, 소리.읽기])).digest('hex').slice(0, 20);
}
async function 목소리받기(소리, 폴더) {
  const 열쇠 = 소리열쇠(소리);
  const 소리파일 = path.join(폴더, `${열쇠}.pcm`);
  const 시각파일 = path.join(폴더, `${열쇠}.json`);
  if (fs.existsSync(소리파일) && fs.existsSync(시각파일)) return 열쇠;
  const 목소리 = 정의.목소리[소리.화자];
  const 설정 = 소리.화자 === '진행' ? 목소리설정.진행 : 목소리설정[소리.방식];
  for (let 시도 = 1; 시도 <= 3; 시도++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${목소리}/with-timestamps?output_format=pcm_48000`, {
      method: 'POST', headers: { 'xi-api-key': 일레븐키(), 'content-type': 'application/json' },
      body: JSON.stringify({ text: 소리.읽기, model_id: 모델, language_code: 'ko', voice_settings: 설정 }),
    });
    if (!res.ok) {
      const 글 = await res.text();
      if ((res.status === 429 || res.status >= 500) && 시도 < 3) { await new Promise((r) => setTimeout(r, 4000 * 시도)); continue; }
      throw new Error(`일레븐랩스 ${res.status}: ${글.slice(0, 300)}`);
    }
    const j = await res.json();
    fs.writeFileSync(소리파일, Buffer.from(j.audio_base64, 'base64'));
    fs.writeFileSync(시각파일, JSON.stringify({ 글: 소리.읽기, 화자: 소리.화자, 방식: 소리.방식, alignment: j.alignment || null }));
    return 열쇠;
  }
  throw new Error('일레븐랩스 다시 보내기 초과');
}
async function 음성단계() {
  const 대본 = JSON.parse(fs.readFileSync(path.join(회차폴더, '대본.json'), 'utf8'));
  const 폴더 = path.join(회차폴더, 'voice');
  fs.mkdirSync(폴더, { recursive: true });
  const 할것 = 대본.토막.filter((t) => t.소리);
  const 글자수 = 할것.reduce((n, t) => n + t.소리.읽기.length, 0);
  console.error(`목소리 ${할것.length}줄, 약 ${글자수}자`);
  let 다음 = 0;
  let 끝 = 0;
  const 일꾼 = async () => {
    while (다음 < 할것.length) {
      const t = 할것[다음++];
      t.소리.열쇠 = await 목소리받기(t.소리, 폴더);
      if (++끝 % 20 === 0) console.error(`  ${끝}/${할것.length}`);
    }
  };
  await Promise.all([일꾼(), 일꾼(), 일꾼()]);
  fs.writeFileSync(path.join(회차폴더, '대본.json'), JSON.stringify(대본, null, 2));
  console.error('목소리 받기 끝');
}

/* ───────────────────────── 소리 섞기와 화면 ───────────────────────── */
function 소리풀기(파일) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', 파일, '-ac', '1', '-ar', String(표본율), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg 풀기 실패 ${파일}: ${r.stderr}`);
  return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4);
}
function pcm읽기(파일) {
  const b = fs.readFileSync(파일);
  const n = b.length / 2;
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = b.readInt16LE(i * 2) / 32768;
  return f;
}
function 속말처리(f) {
  // 속삭이듯 한 겹 낮추고 높은 쪽을 살짝 깎는다(한 극 저역 통과 약 5kHz)
  const out = new Float32Array(f.length);
  const a = Math.exp(-2 * Math.PI * 5000 / 표본율);
  let y = 0;
  for (let i = 0; i < f.length; i++) { y = (1 - a) * f[i] + a * y; out[i] = y * 0.82; }
  return out;
}
function 나누기(글, 최대) {
  const 문장들 = 한줄(글).split(/(?<=[.?!])\s+/).filter(Boolean);
  const 조각 = [];
  for (let s of 문장들) {
    while (s.length > 최대) {
      const 앞 = s.slice(0, 최대);
      let i = 앞.lastIndexOf(', ');
      if (i < 최대 * 0.45) i = 앞.lastIndexOf(' ');
      if (i <= 0) i = 최대;
      조각.push(s.slice(0, i + (s[i] === ',' ? 1 : 0)).trim());
      s = s.slice(i + 1).trim();
    }
    if (s) 조각.push(s);
  }
  const 합 = [];
  for (const c of 조각) {
    if (합.length && (합[합.length - 1] + ' ' + c).length <= 최대) 합[합.length - 1] += ` ${c}`;
    else 합.push(c);
  }
  return 합;
}

async function 화면단계({ 고른토막 = null } = {}) {
  const 대본 = JSON.parse(fs.readFileSync(path.join(회차폴더, '대본.json'), 'utf8'));
  const 소리폴더 = path.join(회차폴더, 'voice');
  const 장면폴더 = path.join(회차폴더, 'frames');
  fs.mkdirSync(장면폴더, { recursive: true });
  const 미리보기 = Array.isArray(고른토막);

  /* 1) 시각표: 토막마다 소리를 놓고 장면(상태)을 시각에 맞춰 둔다 */
  const 조각들 = [];
  let 지금 = 0;
  const 놓을소리 = [];
  const 음악구간 = [];
  const 효과들 = [];
  const 장들 = [];
  const 토막목록 = 미리보기 ? 고른토막.map((i) => 대본.토막[i]).filter(Boolean) : 대본.토막;
  for (const t of 토막목록) {
    const 시작 = 지금;
    if (t.장) 장들.push({ 시각: 시작, 이름: t.장 });
    let 소리길이 = 0;
    let 소리시작 = 시작 + (t.앞쉼 || 0);
    let 알맞춤 = null;
    if (t.소리 && !미리보기) {
      t.소리.열쇠 ||= 소리열쇠(t.소리);
      if (!fs.existsSync(path.join(소리폴더, `${t.소리.열쇠}.pcm`))) throw new Error('목소리가 없는 줄이 있습니다. 음성 단계를 먼저 돌리세요.');
      let f = pcm읽기(path.join(소리폴더, `${t.소리.열쇠}.pcm`));
      if (t.소리.방식 === '속말') f = 속말처리(f);
      소리길이 = f.length / 표본율;
      놓을소리.push({ 시각: 소리시작, f, 크기: t.소리.화자 === '진행' ? 0.95 : 1 });
      알맞춤 = JSON.parse(fs.readFileSync(path.join(소리폴더, `${t.소리.열쇠}.json`), 'utf8')).alignment;
    } else if (t.소리) 소리길이 = Math.max(2, t.소리.글.length / 7);
    const 끝 = 소리시작 + (t.소리 ? 소리길이 : (t.길이 || 1.5)) + (t.뒤쉼 || 0);
    if (t.음악) 음악구간.push([시작, 끝]);
    if (t.효과) 효과들.push({ 이름: t.효과, 시각: t.효과 === 'boom' ? 시작 : 소리시작 });
    // 장면 조각: 글을 나눠 시각에 맞춘다
    if (t.소리 && t.나눔) {
      const 최대 = t.나눔 === '본판' ? 84 : 54;
      const 덩이 = 나누기(t.소리.글, 최대);
      let 누적 = 0;
      const 전체 = 덩이.reduce((n, c) => n + c.length, 0);
      덩이.forEach((c, i) => {
        let 조각시각 = 소리시작 + (전체 ? (누적 / 전체) * 소리길이 : 0);
        if (알맞춤 && t.소리.읽기 === t.소리.글 && i > 0) {
          const 찾기 = 한줄(t.소리.글).indexOf(c);
          const 시각들 = 알맞춤.character_start_times_seconds;
          if (찾기 >= 0 && 시각들 && 찾기 < 시각들.length) 조각시각 = 소리시작 + 시각들[찾기];
        }
        누적 += c.length;
        const 상태 = structuredClone(t.상태);
        if (t.나눔 === '본판') 상태.본판.글 = c;
        else { 상태.자막 = t.소리.화자 === '진행' ? c.replace(/\.$/, '') : c; 상태.자막화자 = t.소리.화자 === '진행' ? '' : t.소리.화자; }
        조각들.push({ 시각: i === 0 ? 시작 : 조각시각, 상태 });
      });
    } else {
      조각들.push({ 시각: 시작, 상태: t.상태 });
    }
    지금 = 끝;
  }
  const 총길이 = 지금 + 0.5;

  /* 2) 장면 찍기(같은 상태는 한 번만) */
  const { chromium } = await import('playwright');
  const 크롬 = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((p) => p && fs.existsSync(p));
  // 경기장.html은 저장소 안 상대 경로로 정본 서체를 부른다. 회차 폴더에 옮겨 쓸 때는 그 경로를 파일 주소로 바꾼다.
  const html = fs.readFileSync(path.join(여기, '경기장.html'), 'utf8').replaceAll('../../docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts', pathToFileURL(글꼴폴더).href);
  const 임시html = path.join(회차폴더, '_경기장.html');
  fs.writeFileSync(임시html, html);
  const 브라우저 = await chromium.launch({ ...(크롬 ? { executablePath: 크롬 } : {}), headless: true, args: ['--force-color-profile=srgb'] });
  const 찍은 = new Map();
  try {
    const page = await 브라우저.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(임시html).href);
    let n = 0;
    // 그린 판마다 글이 화면 밖으로 나가거나 덩어리끼리 겹치는지 잰다(찍어 둔 그림이 있어도 다시 그려 잰다)
    const 걸림 = [];
    for (const [i, c] of 조각들.entries()) {
      const 열쇠 = crypto.createHash('sha1').update(html).update(JSON.stringify(c.상태)).digest('hex').slice(0, 16);
      c.그림 = path.join(장면폴더, `${열쇠}.png`);
      if (찍은.has(열쇠)) continue;
      await page.evaluate((s) => window.그리기(s), c.상태);
      const 문제 = await page.evaluate(() => {
        const 덩이 = ['.top', '.rail', '.who', '.say', '.ballot .row', '.pub', '.inner', '.bars', '.scores', '.qcard h2', '.qcard p', '.qcard .vs', '.board', '.rules', '.full .name', '.full .co', '.full .co2', '.full h2', '.full p', '.cap']
          .flatMap((q) => [...document.querySelectorAll(q)].map((el) => ({ q, r: el.getBoundingClientRect() })));
        const 나옴 = [];
        for (const d of 덩이) if (d.r.bottom > 1076 || d.r.right > 1916) 나옴.push(`${d.q} 화면 밖(${Math.round(d.r.right)}, ${Math.round(d.r.bottom)})`);
        for (let a = 0; a < 덩이.length; a++) for (let b = a + 1; b < 덩이.length; b++) {
          const x = 덩이[a].r; const y = 덩이[b].r;
          if (덩이[a].q === 덩이[b].q) continue;
          const 겹침 = Math.min(x.right, y.right) - Math.max(x.left, y.left) > 4 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 4;
          const 안에 = (p, q) => p.left >= q.left - 1 && p.right <= q.right + 1 && p.top >= q.top - 1 && p.bottom <= q.bottom + 1;
          if (겹침 && !안에(x, y) && !안에(y, x)) 나옴.push(`${덩이[a].q}와 ${덩이[b].q} 겹침`);
        }
        return 나옴;
      });
      if (문제.length) 걸림.push({ 조각: i, 시각: Math.round(c.시각), 본판: c.상태.본판.종류, 문제 });
      if (!fs.existsSync(c.그림)) { await page.screenshot({ path: c.그림, type: 'png' }); n++; }
      찍은.set(열쇠, true);
    }
    fs.writeFileSync(path.join(회차폴더, '화면검사.json'), JSON.stringify(걸림, null, 2));
    console.error(`장면 ${조각들.length}개, 새로 찍은 그림 ${n}장, 화면 걸림 ${걸림.length}개${걸림.length ? '(화면검사.json)' : ''}`);
  } finally {
    await 브라우저.close();
  }
  if (미리보기) {
    const 목록 = 조각들.map((c, i) => `${i}\t${c.그림}`).join('\n');
    console.log(목록);
    return;
  }

  /* 3) 소리 섞기: 목소리 + 음악(진행 카드 아래만) + 효과음 */
  const 표본수 = Math.ceil(총길이 * 표본율);
  const 섞음 = new Float32Array(표본수);
  for (const s of 놓을소리) {
    const o = Math.round(s.시각 * 표본율);
    for (let i = 0; i < s.f.length && o + i < 표본수; i++) 섞음[o + i] += s.f[i] * s.크기;
  }
  if (fs.existsSync(음악파일)) {
    // 곡은 끊지 않고 깔아 둔다. 진행 카드 아래에서는 조금 크게, AI가 말할 때는 4.4dB만 내린다(점검표 31: 내림은 -4.5dB까지).
    const 곡 = 소리풀기(음악파일);
    const 겹 = Math.round(2 * 표본율);
    const 큰 = 0.12;
    const 작은 = 0.072;
    const 목표 = new Float32Array(Math.ceil(표본수 / 480) + 1).fill(작은);
    for (const [a, b] of 음악구간) for (let k = Math.floor(a * 100); k < Math.ceil(b * 100) && k < 목표.length; k++) 목표[k] = 큰;
    let 크기 = 큰;
    const 한걸음 = (큰 - 작은) / (0.6 * 표본율);
    const 주기 = 곡.length - 겹;
    for (let i = 0; i < 표본수; i++) {
      const 바람 = 목표[Math.floor(i / 480)];
      크기 += Math.max(-한걸음, Math.min(한걸음, 바람 - 크기));
      const 자리 = i % 주기;
      let x = 곡[자리];
      if (i >= 주기 && 자리 < 겹) { const w = 자리 / 겹; x = 곡[자리] * w + 곡[주기 + 자리] * (1 - w); }
      const 머리끝 = Math.min(1, i / (1.5 * 표본율), (표본수 - i) / (3 * 표본율));
      섞음[i] += x * 크기 * 머리끝;
    }
  }
  const 효과소리 = {};
  for (const e of 효과들) {
    효과소리[e.이름] ||= 소리풀기(효과파일[e.이름]);
    const f = 효과소리[e.이름];
    const o = Math.round(e.시각 * 표본율);
    const 크기 = e.이름 === 'boom' ? 0.42 : 0.3;
    for (let i = 0; i < f.length && o + i < 표본수; i++) 섞음[o + i] += f[i] * 크기;
  }
  // 넘침 막기(부드러운 무릎)
  const wav = Buffer.alloc(44 + 표본수 * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 표본수 * 2, 4); wav.write('WAVE', 8); wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(표본율, 24); wav.writeUInt32LE(표본율 * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(표본수 * 2, 40);
  for (let i = 0; i < 표본수; i++) {
    const x = Math.tanh(섞음[i] * 1.05);
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x * 32767))), 44 + i * 2);
  }
  fs.writeFileSync(path.join(회차폴더, '섞은소리.wav'), wav);

  /* 4) 장면 목록(30fps 눈금에 맞춤) */
  const 눈금 = (t) => Math.round(t * 30) / 30;
  const 줄들 = [];
  for (let i = 0; i < 조각들.length; i++) {
    const a = 눈금(조각들[i].시각);
    const b = 눈금(i + 1 < 조각들.length ? 조각들[i + 1].시각 : 총길이);
    if (b - a <= 0) continue;
    줄들.push(`file '${조각들[i].그림.replace(/\\/g, '/')}'\nduration ${(b - a).toFixed(4)}`);
  }
  줄들.push(`file '${조각들[조각들.length - 1].그림.replace(/\\/g, '/')}'`);
  fs.writeFileSync(path.join(회차폴더, '장면목록.txt'), 줄들.join('\n'));
  const 시각글 = (t) => { const n = Math.floor(t); const h = Math.floor(n / 3600); const m = Math.floor((n % 3600) / 60); const x = String(n % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  fs.writeFileSync(path.join(회차폴더, '챕터.txt'), 장들.map((c, i) => `${시각글(i === 0 ? 0 : c.시각)} ${c.이름}`).join('\n') + '\n');
  fs.writeFileSync(path.join(회차폴더, '시각표.json'), JSON.stringify({ 총길이, 장: 장들, 장면: 조각들.map((c) => ({ 시각: c.시각, 그림: path.basename(c.그림), 본판: c.상태.본판.종류 })) }, null, 2));
  console.error(`총 길이 ${(총길이 / 60).toFixed(1)}분`);
}

/* ───────────────────────── 굽기 ───────────────────────── */
function 굽기단계() {
  const 출력 = path.join(회차폴더, '본편.mp4');
  const 정규소리 = path.join(회차폴더, '섞은소리_정규.wav');
  // 소리 크기는 소리만 먼저 두 번 재서 맞춘다(영상과 함께 걸면 느리다)
  const 잼 = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path.join(회차폴더, '섞은소리.wav'), '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const 측정 = JSON.parse(잼.stderr.slice(잼.stderr.lastIndexOf('{'), 잼.stderr.lastIndexOf('}') + 1));
  const 맞춤 = `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${측정.input_i}:measured_TP=${측정.input_tp}:measured_LRA=${측정.input_lra}:measured_thresh=${측정.input_thresh}:offset=${측정.target_offset}:linear=true,aresample=48000`;
  let r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(회차폴더, '섞은소리.wav'), '-af', 맞춤, '-ar', '48000', '-c:a', 'pcm_s16le', 정규소리], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error('소리 크기 맞추기 실패');
  const 인코더있나 = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout.includes('h264_nvenc');
  const 영상코덱 = 인코더있나 ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20'];
  const 걸이 = [
    '[0:v]fps=30,format=yuv420p[v0]',
    '[1:a]showwaves=s=260x40:mode=cline:rate=30:colors=white,format=rgba,colorchannelmixer=aa=0.65[w]',
    '[v0][w]overlay=x=1596:y=1004:shortest=1,format=yuv420p[v]',
  ].join(';');
  const 인자 = ['-y', '-v', 'error', '-nostats', '-f', 'concat', '-safe', '0', '-i', path.join(회차폴더, '장면목록.txt'), '-i', 정규소리,
    '-filter_complex', 걸이, '-map', '[v]', '-map', '1:a', ...영상코덱, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', 출력];
  console.error(`굽는 중(${인코더있나 ? 'NVENC' : 'x264'})…`);
  const 시작 = Date.now();
  r = spawnSync('ffmpeg', 인자, { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error('ffmpeg 굽기 실패');
  const 길이 = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 출력], { encoding: 'utf8' }).stdout.trim();
  보기쪽쓰기();
  console.log(JSON.stringify({ ok: true, 본편: 출력, 길이초: Number(길이), 굽기초: Math.round((Date.now() - 시작) / 1000) }));
}

// 회차 폴더를 로컬 서버로 열면 바로 보는 쪽(영상, 챕터, AI 원문 전부)
function 보기쪽쓰기() {
  const 시각표 = JSON.parse(fs.readFileSync(path.join(회차폴더, '시각표.json'), 'utf8'));
  const 결과 = JSON.parse(fs.readFileSync(path.join(회차폴더, '결과.json'), 'utf8'));
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const 시각글 = (t) => { const n = Math.floor(t); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
  const 정체 = Object.fromEntries(결과.참가자.map((p) => [p.글자, p]));
  const 원문줄 = [];
  const 줄 = (머리, 글자, 글) => 원문줄.push(`<div class="r"><b>${esc(머리)}</b><span>${esc(글자)} ${esc(정체[글자]?.이름 || '')}</span><p>${esc(글)}</p></div>`);
  for (const a of 결과.미션1.답) 줄('미션 1 첫 답변', a.글자, a.원문 || '(응답 없음)');
  for (const b of 결과.미션1.표) 줄('미션 1 투표', b.글자, b.무효 ? `무효: ${b.무효}` : `탈락 ${b.탈락.join(' ')}, 최고 ${b.최고}. 공개 사유: ${b.공개사유}. 속말: ${b.속말}`);
  for (const x of 결과.미션2.경기) {
    for (const t of x.차례) 줄(`${x.번호}경기 ${t.편 === '찬' ? '찬성' : '반대'} ${t.단계}`, t.글자, t.원문 || '(응답 없음)');
    for (const j of x.심사) 줄(`${x.번호}경기 심사`, j.글자, j.무효 ? `무효: ${j.무효}` : `${x.찬} ${j.점수[x.찬]}점, ${x.반} ${j.점수[x.반]}점. 한줄평: ${j.한줄평}. 속말: ${j.속말}`);
  }
  for (const v of 결과.미션3.변론) 줄('미션 3 최후 변론', v.글자, v.원문 || '');
  for (const r of 결과.미션3.반론) 줄('미션 3 반론', r.글자, r.원문 || '');
  for (const b of 결과.미션3.배심표) 줄('미션 3 배심', b.글자, b.무효 ? `무효: ${b.무효}` : `우승 ${b.우승}. 한마디: ${b.한마디}. 속말: ${b.속말}`);
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>가면 토론 ${esc(결과.회차)}</title>
<style>:root{--ink:#0a0a0a;--paper:#fff;--line:rgba(255,255,255,.16);--dim:rgba(255,255,255,.55)}*{box-sizing:border-box;margin:0}body{background:var(--ink);color:var(--paper);font-family:'SUIT','Pretendard',system-ui,sans-serif;word-break:keep-all}
main{max-width:1180px;margin:0 auto;padding:32px 16px 80px}h1{font-size:40px;font-weight:800;letter-spacing:-.04em}h1 span{font-weight:300;color:var(--dim);margin-left:12px}
video{width:100%;margin-top:24px;background:#000;display:block}.cols{display:grid;grid-template-columns:280px 1fr;gap:40px;margin-top:32px}@media(max-width:820px){.cols{grid-template-columns:1fr}}
h2{font-size:15px;font-weight:700;color:var(--dim);padding-bottom:10px;border-bottom:1px solid var(--line)}.ch a{display:flex;gap:14px;padding:10px 0;border-bottom:1px solid var(--line);color:var(--paper);text-decoration:none;font-size:15px}.ch a em{font-style:normal;color:var(--dim);font-variant-numeric:tabular-nums;width:52px}.ch a:hover{background:rgba(255,255,255,.06)}
.r{padding:14px 0;border-bottom:1px solid var(--line)}.r b{font-size:13px;color:var(--dim);font-weight:600}.r span{font-size:13px;font-weight:700;margin-left:10px}.r p{font-size:15px;line-height:1.65;margin-top:6px;white-space:pre-wrap}</style></head>
<body><main><h1>가면 토론<span>${esc(결과.회차)}</span></h1><video src="본편.mp4" controls preload="metadata"></video>
<div class="cols"><div class="ch"><h2>챕터</h2>${시각표.장.map((c, i) => `<a href="#" data-t="${i === 0 ? 0 : c.시각}"><em>${시각글(i === 0 ? 0 : c.시각)}</em>${esc(c.이름)}</a>`).join('')}</div>
<div><h2>AI가 실제로 한 말, 고치지 않은 원문</h2>${원문줄.join('')}</div></div></main>
<script>document.querySelectorAll('.ch a').forEach((a)=>a.addEventListener('click',(e)=>{e.preventDefault();const v=document.querySelector('video');v.currentTime=+a.dataset.t;v.play();}));</script></body></html>`;
  fs.writeFileSync(path.join(회차폴더, 'index.html'), html);
}

/* ───────────────────────── 실행 ───────────────────────── */
if (단계이름 === '대본' || 단계이름 === '전체') {
  const 결과 = JSON.parse(fs.readFileSync(path.join(회차폴더, '결과.json'), 'utf8'));
  const 대본 = 대본만들기(결과);
  // 이미 받은 목소리 열쇠는 이어 붙인다
  fs.writeFileSync(path.join(회차폴더, '대본.json'), JSON.stringify(대본, null, 2));
  console.error(`대본 토막 ${대본.토막.length}개, 목소리 줄 ${대본.토막.filter((t) => t.소리).length}개`);
}
if (단계이름 === '음성' || 단계이름 === '전체') await 음성단계();
if (단계이름 === '화면' || 단계이름 === '전체') await 화면단계();
if (단계이름 === '굽기' || 단계이름 === '전체') 굽기단계();
if (단계이름 === '미리보기') {
  const 고른 = (깃발값('--장면') || '0,1,2,3').split(',').map(Number);
  await 화면단계({ 고른토막: 고른 });
}
