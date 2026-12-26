#!/usr/bin/env node
'use strict';
/**
 * synk.im 방문자 분석 — 하루 한 번 모아 솔리오가 읽는 요약 한 장을 쓴다(설계: docs/마케팅/사이트방문_분석/설계.md).
 *
 *   node tools/사이트방문/모으기.js 돌리기 [--강제] [--AI강제] [--건너뛰기 방문,목적,검색,AI]
 *   node tools/사이트방문/모으기.js 보기                 지금 요약을 사람이 읽는 글로
 *   node tools/사이트방문/모으기.js 행동보기 --경로 /korean/idioms/ [--날 YYYY-MM-DD]
 *   node tools/사이트방문/모으기.js AI재기 [--질문 K01,B01] [--서비스 Claude,Gemini]   한 회차만(장부에 남기지 않는 시험은 --시험)
 *   node tools/사이트방문/모으기.js 보는계정 [--받기 <번호> | --버리기]   솔리오에서 볼 수 있는 SYNK 계정. PC 앱이 남긴 viewer-pending.json(물은 계정의
 *                                                     번호와 이름, 계정마다 한 줄)을 유호님께 보여 맞다고 하신 줄의 번호로 viewers.json에 옮긴다(설계 검토 1차 P1-2 · 2차 P1).
 *                                                     둘 다 요약과 같은 폴더(저장소 밖). 받으면 대기 파일은 지운다. --버리기는 대기 파일만 지운다.
 *   node tools/사이트방문/모으기.js 급증 [--풀기]      남은 급증(장부의 급증.json)을 보인다. 시트에서 확인한 뒤 --풀기로 푼다(설계 검토 3차 P2).
 *
 * 단계: 방문 기록(시트) → 홈 방문 목적(시트) → 서치콘솔 → AI 재기(6.5일마다) → 요약.
 * 한 단계가 막혀도 나머지는 돌고, 그 칸만 까닭과 함께 「못 읽음」이 된다(3일 안의 앞 값이 있으면 낡음 표시로 이어 쓴다).
 * 23시간 안에 돌았으면 건너뛴다(예약 「SYNK 반응 리포트 랜딩 받기」가 3시간마다 깨워 부른다).
 * 장부와 원자료는 <공용 작업본>/.tmp/사이트방문/(git 밖), 요약은 %LOCALAPPDATA%\synk\site-visits\summary.json.
 */
const fs = require('fs');
const path = require('path');
const { 공용작업본 } = require('../lib/공용작업본.js');
const 셈 = require('./방문셈.js');
const 구글 = require('./구글.js');
const AI = require('./AI재기.js');
const 요약 = require('./요약.js');
const { 범위읽기, 행동수집범위, 앞행동수집범위, 유효행동하한 } = require('./측정범위.js');
const 보는쪽 = require('../../desktop/src/site-visits.cjs'); // 대기 파일을 읽는 법과 계정 번호 꼴을 PC 앱과 하나로 쓴다

const 저장소 = path.resolve(__dirname, '..', '..');
const 장부폴더 = () => process.env.SYNK_SITE_VISITS_LEDGER || path.join(공용작업본(저장소), '.tmp', '사이트방문');
const 설정읽기 = () => JSON.parse(fs.readFileSync(path.join(__dirname, '설정.json'), 'utf8'));
const 하루 = 24 * 60 * 60 * 1000;

function JSON읽기(p, 기본) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return 기본; } }
function JSON쓰기(p, x) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(`${p}.tmp`, JSON.stringify(x, null, 1)); fs.renameSync(`${p}.tmp`, p); }
function 줄덧붙이기(p, x) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.appendFileSync(p, `${JSON.stringify(x)}\n`); }
function 줄들(p) { try { return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }

// 권한이 없는 것은 고장이 아니다 — 「못 읽음」과 나눠 「권한 기다림」으로 둔다(화면은 「측정 전」처럼 차분하게 보인다).
const 권한기다림 = (무엇을) => ({ 상태: '권한 기다림', 까닭: `${무엇을} 읽을 권한을 기다립니다.` });
const 오류칸 = (e, 무엇을) => ({ 오류: true, 까닭: `${무엇을} 읽지 못했습니다(${String(e && e.message || e).slice(0, 80)}).` });

/** 한 번 모은다. 결과 요약과 단계별 한 줄을 돌려준다. 시험은 의존을 갈아 끼운다. */
async function 돌리기({ 지금 = new Date(), 설정 = 설정읽기(), 건너뛰기 = [], AI강제 = false, 의존 = {} } = {}) {
  const 폴더 = 의존.장부폴더 || 장부폴더();
  const 열쇠 = 의존.열쇠 !== undefined ? 의존.열쇠 : 구글.열쇠읽기();
  const fetch기 = 의존.fetch기 || ((...a) => fetch(...a));
  const 앞요약 = 의존.앞요약 !== undefined ? 의존.앞요약 : 요약.요약읽기();
  const 단계 = {}, 알림 = [];
  let 토큰 = null;
  if (열쇠) {
    try { 토큰 = await (의존.접근토큰 || 구글.접근토큰)(열쇠, { fetch기 }); } catch (e) { 알림.push(`구글 토큰: ${e.message}`); }
  }
  const 범위 = await 범위읽기({ 설정, 앞요약, fetch기, 지금, 공개확인: Boolean(토큰) && !건너뛰기.includes('방문') });
  if (범위.상태 !== '공개본 확인') 알림.push(`방문 측정 범위: ${범위.상태}`);
  let 수집범위 = 앞행동수집범위(앞요약, () => 줄들(path.join(폴더, '하루.jsonl')), 지금);

  // 1. 방문 기록
  if (건너뛰기.includes('방문')) 단계.방문 = { 상태: '못 읽음', 까닭: '이번에는 방문 기록을 건너뛰었습니다.' };
  else if (!설정.방문기록?.시트 || !설정.방문기록?.켠날) 단계.방문 = { 상태: '측정 전', 까닭: '사이트 전체 방문 기록을 아직 켜지 않았습니다.' };
  else if (!열쇠) 단계.방문 = 권한기다림('방문 기록 시트를');
  else if (!토큰) 단계.방문 = { 오류: true, 까닭: '구글 토큰을 받지 못했습니다.' };
  else if (!범위.measured.length) 단계.방문 = { 오류: true, 까닭: '승인된 방문 측정 범위를 읽지 못했습니다.' };
  else {
    try {
      const 값 = await 구글.시트읽기({ 시트: 설정.방문기록.시트, 탭: 설정.방문기록.탭, 토큰, fetch기 });
      const 이번범위 = 행동수집범위(범위, 지금.toISOString(), 수집범위);
      const 행동하한 = new Map(Object.entries(이번범위.하한).map(([쪽, 때]) => [쪽, Date.parse(때)]));
      const 앞화면 = Array.isArray(앞요약?.행동?.화면별)
        ? 앞요약.행동.화면별.filter(r => r && 이번범위.하한[r.쪽] === 수집범위?.하한[r.쪽]) : [];
      const 판독 = 셈.마감판독(값, 설정.방문기록, 범위.measured, +지금, 범위.retiredMeasured, 행동하한);
      const { 줄들: 정리, 버림, 버림까닭, 시각미상, 켜기전 } = 판독;
      if (켜기전) 알림.push(`방문 기록: 켜기 전 줄 ${켜기전}개는 세지 않았다`);
      단계.방문 = { 칸: 셈.방문셈(정리, { 지금, 시간대분: 설정.방문기록.시간대분, 켠날: 설정.방문기록.켠날, 버림, 버림까닭, 시각미상 }) };
      const 첫수신 = { ...수집범위?.첫수신 };
      for (const 쪽 of Object.keys(첫수신)) {
        if (이번범위.하한[쪽] !== 수집범위.하한[쪽]) delete 첫수신[쪽];
      }
      단계.방문.칸.행동.화면별 = 셈.화면별행동(판독, 범위, 앞화면, 지금, 행동하한, 첫수신);
      단계.방문.칸.행동.파는쪽 = 셈.파는쪽행동(정리, 범위.measured, 지금);
      이번범위.첫수신 = Object.fromEntries(단계.방문.칸.행동.화면별.filter(r => r.첫집계날).map(r => [r.쪽, r.첫집계날]));
      단계.방문.칸.행동.버림까닭 = 판독.행동버림까닭;
      단계.방문.칸.방문.급증 = 급증이어쓰기(단계.방문.칸.방문.급증, 폴더, 지금);
      if (단계.방문.칸.방문.급증) 알림.push(`방문 기록: 급증 — ${단계.방문.칸.방문.급증.처음날}부터(풀 때까지 결론 첫 문장). 확인은 「급증」 명령`);
      if (버림) 알림.push(`방문 기록: 목록 밖 줄 ${버림}개를 버렸다 (${Object.entries(버림까닭).map(([이유, 수]) => 이유 + ' ' + 수).join(', ')})`);
      알림.push(`방문 기록: 시트 ${Math.max(0, 값.length - 1)}줄 · 셀 줄 ${정리.length}`);
      수집범위 = 이번범위;
    } catch (e) { 단계.방문 = 오류칸(e, '방문 기록 시트를'); 알림.push(`방문 기록: ${e.message}`); }
  }

  // 2. 홈 방문 목적
  if (건너뛰기.includes('목적')) 단계.목적 = { 상태: '못 읽음', 까닭: '이번에는 홈 방문 목적을 건너뛰었습니다.' };
  else if (!열쇠) 단계.목적 = 권한기다림('홈 방문 목적 시트를');
  else if (!토큰) 단계.목적 = { 오류: true, 까닭: '구글 토큰을 받지 못했습니다.' };
  else {
    try {
      const 값 = await 구글.시트읽기({ 시트: 설정.방문목적.시트, 탭: 설정.방문목적.탭, 토큰, fetch기 });
      단계.목적 = { 칸: 셈.목적셈(셈.줄들읽기(값), { 지금, 시간대분: 설정.방문목적.시간대분 }) };
      알림.push(`홈 방문 목적: 시트 ${Math.max(0, 값.length - 1)}줄`);
    } catch (e) { 단계.목적 = 오류칸(e, '홈 방문 목적 시트를'); 알림.push(`홈 방문 목적: ${e.message}`); }
  }

  // 3. 서치콘솔
  const 오늘 = 셈.한국날(+지금);
  if (건너뛰기.includes('검색')) 단계.구글 = { 상태: '못 읽음', 까닭: '이번에는 서치콘솔을 건너뛰었습니다.' };
  else if (!열쇠) 단계.구글 = 권한기다림('구글 서치콘솔을');
  else if (!토큰) 단계.구글 = { 오류: true, 까닭: '구글 토큰을 받지 못했습니다.' };
  else {
    try {
      단계.구글 = { 칸: await 구글.구글칸({ 속성: 설정.서치콘솔.속성, 오늘, 토큰, fetch기 }) };
      알림.push(`서치콘솔: 노출 ${단계.구글.칸.노출} · 클릭 ${단계.구글.칸.클릭}`);
    } catch (e) { 단계.구글 = 오류칸(e, '구글 서치콘솔을'); 알림.push(`서치콘솔: ${e.message}`); }
  }
  단계.네이버 = { 상태: 설정.네이버?.상태 || '확인 안 함', 까닭: 설정.네이버?.까닭 || null };

  // 4. AI 재기(주 1회)
  const AI장부 = path.join(폴더, 'AI재기.jsonl');
  const 회차들 = 줄들(AI장부);
  const 마지막회차 = 회차들[회차들.length - 1] || null;
  const 주기 = (설정.AI재기?.주기일 || 6.5) * 하루;
  const 때됨 = !마지막회차 || +지금 - Date.parse(마지막회차.잰때 || `${마지막회차.날}T00:00:00Z`) >= 주기;
  if (!건너뛰기.includes('AI') && (때됨 || AI강제)) {
    try {
      const 질문들 = (의존.질문세트 || AI.질문세트읽기()).질문;
      const 회차 = await (의존.회차재기 || AI.회차재기)({ 날: 오늘, 질문들, 원문쓰기: 의존.원문쓰기 === undefined ? AI.원문쓰기만들기(오늘) : 의존.원문쓰기 });
      const 줄 = { 잰때: new Date(지금).toISOString(), 날: 회차.날, 서비스: 회차.서비스.map(({ 판정들, ...s }) => s), 멈춤: 회차.멈춤 };
      // 모든 서비스가 답을 하나도 받지 못한 회차(크레딧 · 한도 · 로그인 막힘)는 새 회차로 치지 않는다 — 앞 회차 값을 날짜와 함께 그대로 보인다(검토 P2-11)
      if (줄.서비스.every((s) => !s.답받음)) 알림.push(`AI 재기: 답을 하나도 받지 못해 회차로 남기지 않았다(${Object.keys(줄.멈춤 || {}).join(', ') || '까닭 모름'})`);
      else {
        줄덧붙이기(AI장부, 줄);
        회차들.push(줄);
        알림.push(`AI 재기: ${줄.서비스.map((s) => `${s.이름} 언급 ${s.언급}/${s.답받음}`).join(' · ')}`);
      }
    } catch (e) { 알림.push(`AI 재기: ${e.message}`); }
  }
  const 끝회차 = 회차들[회차들.length - 1] || null;
  // 견줄 앞 회차는 머리 숫자를 내는 서비스(웹 검색을 켠 Claude)가 답을 받은 가장 가까운 회차다. 일부 서비스만 막힌 회차는 남기되,
  // 솔리오는 막힌 서비스를 「못 물음」으로 보이고 0과 견주지 않는다(설계 검토 2차 P2-3).
  const 머리 = (줄) => (줄.서비스 || []).find((s) => s.이름 === 'Claude') || (줄.서비스 || [])[0];
  const 앞들 = 회차들.slice(0, -1);
  const 앞회차 = [...앞들].reverse().find((줄) => 머리(줄)?.답받음 > 0) || 앞들[앞들.length - 1] || null;
  단계.AI = 끝회차 ? { 회차: 끝회차, 앞회차 } : { 상태: '측정 전', 까닭: '첫 회차를 아직 재지 않았습니다.' };

  const 결과 = 요약.요약만들기({ 단계, 앞요약, 지금, 세는쪽: 범위.measured, 안세는쪽: 범위.excluded });
  결과.범위 = 범위;
  if (수집범위) 결과.행동수집범위 = 수집범위;
  return { 요약: 결과, 알림 };
}

/**
 * 급증 장부(<장부폴더>/급증.json, git 밖). 급증을 처음 본 날과 그때의 평소 값을 남기고, 사람이 「급증 --풀기」로 풀기 전까지
 * 요약에 싣는다. 가짜 줄이 여드레 넘게 날마다 이어지면 13일 가운데값이 따라 올라 방문셈만으로는 알림이 꺼지기 때문이다
 * (설계 검토 3차 P2). 평소 값은 처음 본 때의 것을 그대로 쓴다.
 * @param 본것 이번 방문셈의 급증({날,줄,평소}) 또는 null · @returns 요약의 급증({날,줄,평소,처음날}) 또는 null
 */
function 급증이어쓰기(본것, 폴더, 지금 = new Date()) {
  const 자리 = path.join(폴더, '급증.json');
  const 장부 = JSON읽기(자리, null);
  if (장부 && 장부.처음날) {
    return { 날: 본것?.날 || 장부.처음날, 줄: Math.max(본것?.줄 || 0, 장부.줄 || 0), 평소: 장부.평소, 처음날: 장부.처음날 };
  }
  if (!본것) return null;
  JSON쓰기(자리, { 처음날: 본것.날, 줄: 본것.줄, 평소: 본것.평소, 처음본때: new Date(지금).toISOString() });
  return { ...본것, 처음날: 본것.날 };
}

/** 남은 급증을 보이고, --풀기면 풀린 장부(급증_풀림.jsonl)로 옮긴다. 풀면 다음 모으기부터 결론이 급증을 말하지 않는다. */
function 급증(풀기, 폴더 = 장부폴더()) {
  const 자리 = path.join(폴더, '급증.json');
  const 장부 = JSON읽기(자리, null);
  if (!장부) { console.log('남은 급증이 없다.'); return 0; }
  console.log(`급증: ${장부.처음날}부터 · 그날 ${장부.줄}줄 · 평소 하루 ${장부.평소}줄 · ${장부.처음본때}에 처음 봤다.`);
  if (!풀기) { console.log('방문 기록 시트에서 그 날부터의 줄을 본 뒤, 남이 넣은 줄인지 확인했으면 --풀기를 붙여 다시 부른다(시트의 줄은 지우지 않는다).'); return 0; }
  줄덧붙이기(path.join(폴더, '급증_풀림.jsonl'), { ...장부, 풀린때: new Date().toISOString() });
  fs.rmSync(자리, { force: true });
  console.log('풀었다. 다음에 모을 때부터 결론이 이 급증을 말하지 않는다. 새 급증은 다시 잡는다.');
  return 0;
}

function 숫자줄(s) {
  const 날 = 셈.한국날(Date.parse(s.만든때));
  const 범위 = s.행동수집범위;
  const 하한보존 = !s.방문.낡음 && s.방문.상태 === '됨' && s.방문.받은때 === s.만든때 &&
    범위?.받은때 === s.만든때 && 유효행동하한(범위?.하한, s.만든때) &&
    (범위.measured?.length || 범위.retired?.length || Object.keys(범위.하한).length);
  const 화면별 = (Array.isArray(s.행동.화면별) ? s.행동.화면별 : []).flatMap(화면 => {
    const 칸 = Array.isArray(화면?.날마다) && 화면.날마다.find(r => r?.날 === 날);
    return 칸 ? [{ 쪽: 화면.쪽, ...칸 }] : [];
  });
  return {
    날,
    집계때: s.만든때,
    ...(!s.행동.낡음 && 화면별.length ? { 화면별행동: 화면별 } : {}),
    ...(Number.isInteger(s.방문.유효줄) && !s.방문.낡음 ? { 방문원자료줄: s.방문.유효줄 } : {}),
    ...(s.범위?.measured?.length ? { 방문범위: { measured: s.범위.measured, retiredMeasured: s.범위.retiredMeasured || [] } } : {}),
    ...(하한보존 ? { 행동하한: { ...범위.하한 } } : {}),
    ...(s.방문.낡음 ? { 방문낡음: true } : {}),
    사람: s.방문.상태 === '됨' ? s.방문.사람 : null,
    문의: s.행동.상태 === '됨' ? s.행동.문의.합 : null,
    앱받기: s.행동.상태 === '됨' ? s.행동.앱받기.합 : null,
    구글노출: s.검색.구글.상태 === '됨' ? s.검색.구글.노출 : null,
    구글클릭: s.검색.구글.상태 === '됨' ? s.검색.구글.클릭 : null,
    AI언급: s.AI.상태 === '됨' ? s.AI.서비스.reduce((a, x) => a + x.언급, 0) : null,
  };
}

function 보기글(s) {
  if (!s) return '요약이 아직 없다.';
  const 줄 = [`요약 판 ${s.판} · ${s.만든때}`];
  const 칸글 = (이름, c, 몸) => 줄.push(`${이름}: ${c.상태 === '됨' ? 몸() : `${c.상태} — ${c.까닭 || ''}`}${c.낡음 ? ` (${c.까닭})` : ''}`);
  칸글('방문', s.방문, () => `사람 ${s.방문.사람}(앞 ${s.방문.앞사람 ?? '—'}) · ${s.방문.갈래.map((g) => `${g.이름} ${g.수}`).join(' · ')}${s.방문.까닭 && !s.방문.낡음 ? ` · ${s.방문.까닭}` : ''}`);
  칸글('쪽', s.쪽, () => s.쪽.쪽들.map((p) => `${p.이름} ${p.본수}`).join(' · ') || '없음');
  칸글('행동', s.행동, () => `문의 ${s.행동.문의.합} · 앱 받기 ${s.행동.앱받기.합}`);
  if (Array.isArray(s.행동.화면별)) {
    for (const 화면 of s.행동.화면별) if (화면?.쪽) 줄.push(요약.행동보기글(s, 화면.쪽));
  }
  if (s.행동.버림까닭) {
    const 사유 = Object.entries(s.행동.버림까닭).map(([이름, 수]) => `${이름} ${수}건`);
    줄.push(`마지막 수집까지 버린 핵심 행동 행은 ${사유.join(', ') || '0건'}입니다.`);
  }
  칸글('홈 방문 목적', s.목적, () => `방문 ${s.목적.방문} · 고른 방문 ${s.목적.고른방문}`);
  칸글('구글', s.검색.구글, () => `${s.검색.구글.시작}~${s.검색.구글.끝} 노출 ${s.검색.구글.노출} · 클릭 ${s.검색.구글.클릭} · 평균 순위 ${s.검색.구글.평균순위}`);
  줄.push(`네이버: ${s.검색.네이버.상태}`);
  칸글('AI', s.AI, () => `${s.AI.회차날} ${s.AI.서비스.map((x) => `${x.이름} 언급 ${x.언급}/${x.답받음} 인용 ${x.인용}`).join(' · ')}`);
  return 줄.join('\n');
}

/**
 * 솔리오에서 「방문자 분석」을 볼 계정 — 요약 옆의 viewers.json. PC 앱이 남긴 물은 계정(viewer-pending.json, 계정마다 한 줄)을
 * 유호님께 이름과 시각으로 보여 맞다고 하신 줄의 번호를 붙여 받는다. 본 것과 받는 것을 번호로 묶는다 — 그 사이에 다른 계정이
 * 솔리오를 열어도 다른 계정이 들어가지 않는다(설계 검토 2차 P1). 깨진 viewers.json은 덮지 않고 멈춘다.
 * @param 옵션.받기 받을 계정 번호(목록의 줄과 글자까지 같아야 한다) · 옵션.버리기 물은 계정 목록을 지운다
 */
function 보는계정({ 받기 = null, 버리기 = false } = {}, 폴더 = path.dirname(요약.요약자리())) {
  const 목록자리 = path.join(폴더, 'viewers.json'), 물음자리 = path.join(폴더, 'viewer-pending.json');
  let 목록 = { synk_user_ids: [] };
  if (fs.existsSync(목록자리)) {
    목록 = JSON읽기(목록자리, null);
    if (!목록 || !Array.isArray(목록.synk_user_ids) || !목록.synk_user_ids.every((id) => typeof id === 'string' && 보는쪽.ID.test(id))) {
      console.error(`${목록자리}를 읽지 못했다(깨졌거나 꼴이 다르다). 덮어쓰지 않고 멈춘다 — 파일을 고치거나 지운 뒤 다시 부른다. 그동안 솔리오에는 아무에게도 보이지 않는다.`);
      return 1;
    }
  }
  const 보임 = (id) => `${String(id).slice(0, 6)}…`;
  console.log(`볼 수 있는 계정: ${목록.synk_user_ids.length ? 목록.synk_user_ids.map(보임).join(', ') : '없음(아무에게도 보이지 않는다)'}`);
  if (버리기) { fs.rmSync(물음자리, { force: true }); console.log('물은 계정 목록을 지웠다.'); return 0; }
  const 물음 = 보는쪽.pendingEntries(JSON읽기(물음자리, null));
  if (!물음.length) {
    console.log('PC 앱이 남긴 물은 계정이 없다. 요약이 있는 PC에서 로그인한 채 솔리오를 열면 남는다(볼 계정이 정해진 뒤에는 남지 않는다).');
    return 받기 == null ? 0 : 1;
  }
  console.log('물은 계정(오래된 차례):');
  for (const x of 물음) console.log(`  ${x.asked_at} · 이름 「${x.display_name || '이름 없음'}」 · 번호 ${x.synk_user_id}`);
  if (받기 == null) { console.log('유호님께 이름과 시각을 보여 유호님 계정이 맞다고 하시면, 그 줄의 번호를 붙여 「보는계정 --받기 <번호>」로 다시 부른다. 받은 계정에게는 솔리오의 「방문자 분석」과 「계정 건강」이 함께 보인다.'); return 0; }
  const 고른 = 물음.find((x) => x.synk_user_id === 받기);
  if (!고른) { console.error(`위 목록에 번호 「${String(받기).slice(0, 80)}」인 줄이 없다. 옮기지 않았다. 목록의 번호를 글자 그대로 붙인다.`); return 1; }
  const ids = [...new Set([...목록.synk_user_ids, 고른.synk_user_id])];
  JSON쓰기(목록자리, { synk_user_ids: ids, 받은때: new Date().toISOString() });
  // 볼 계정이 정해지면 PC 앱은 대기 줄을 더 쓰지 않는다. 남은 줄(시험 · 시연 계정의 번호와 이름)은 지운다(설계 검토 2차 P3-7).
  fs.rmSync(물음자리, { force: true });
  console.log(`옮겼다 — 「${고른.display_name || '이름 없음'}」(${보임(고른.synk_user_id)}). 볼 수 있는 계정 ${ids.length}개. PC 앱은 솔리오를 다시 열 때 읽는다.`);
  return 0;
}

function 이전실행중(잠금) {
  if (!fs.existsSync(잠금)) return false;
  const 기록 = JSON읽기(잠금, {});
  if (기록?.잠금판 === 2) return false; // 현재 실행이 이미 OS 잠금을 얻었으므로 새 판의 오래된 표시다.
  const 시각 = fs.statSync(잠금).mtimeMs;
  if (Date.now() - 시각 < 2 * 3600 * 1000) return true;
  const pid = 기록?.pid;
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); } catch (e) { return e.code !== 'ESRCH'; }
  // PID가 다른 프로세스에 다시 주어진 경우 그 프로세스는 표시보다 뒤에 시작했다.
  try {
    const exec = require('node:child_process').execFileSync;
    const opts = { encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore','pipe','ignore'] };
    const 시작 = process.platform === 'win32'
      ? Date.parse(exec('powershell.exe', ['-NoProfile','-NonInteractive','-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')`], opts).trim())
      : Date.parse(exec('ps', ['-p', String(pid), '-o', 'lstart='], opts).trim());
    return !Number.isFinite(시작) || 시작 <= 시각;
  } catch { return true; }
}

// 구판이 쓰는 이름에도 완성된 표시를 원자적으로 선점한다. 확인과 쓰기 사이에 구판이 먼저 들어오면 양보한다.
// 오래된 구판 표시를 지웠다가 다시 만드는 사이 구판이 새 주인이 되는 틈을 없앤다.
// Windows 공유 모드로 이 파일의 쓰기와 삭제를 막고, 기존 바이트가 같은 동안만 인수한다.
async function 묵은표시차지(잠금, 표) {
  const 전 = fs.readFileSync(잠금);
  if (process.platform !== 'win32') {
    if (이전실행중(잠금)) return null;
    fs.statSync(잠금);
    throw new Error('오래된 구판 실행 표시를 안전하게 인수하려면 운영 Windows에서 실행해야 합니다.');
  }
  if (이전실행중(잠금)) return null;
  const script = `
$ErrorActionPreference='Stop'
try {
  $f=[IO.File]::Open($env:SYNK_VIS_MARKER,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::Read)
} catch {
  $code=$_.Exception.GetBaseException().HResult -band 65535
  if ($code -in @(2,3)) { [Console]::WriteLine('gone') }
  elseif ($code -in @(32,33)) { [Console]::WriteLine('busy') }
  else { [Console]::WriteLine('error') }
  exit
}
try {
  $memory=New-Object IO.MemoryStream
  $f.CopyTo($memory)
  if ([Convert]::ToBase64String($memory.ToArray()) -cne $env:SYNK_VIS_PRIOR) { [Console]::WriteLine('busy'); exit }
  function WriteMarker([string]$content) {
    $bytes=[Text.Encoding]::UTF8.GetBytes($content)
    $f.Position=0; $f.SetLength(0); $f.Write($bytes,0,$bytes.Length); $f.Flush($true)
  }
  WriteMarker $env:SYNK_VIS_CURRENT
  [Console]::WriteLine('ready'); [Console]::Out.Flush()
  [void][Console]::ReadLine()
  WriteMarker '{"잠금판":2,"시작":"1970-01-01T00:00:00.000Z"}'
} finally { $f.Dispose() }
`;
  const proc = require('node:child_process').spawn('powershell.exe', ['-NoProfile','-NonInteractive','-Command',script], {
    windowsHide: true, stdio: ['pipe','pipe','ignore'], env: {...process.env, SYNK_VIS_MARKER: 잠금, SYNK_VIS_PRIOR: 전.toString('base64'), SYNK_VIS_CURRENT: JSON.stringify(표)}
  });
  const 종료 = new Promise((resolve, reject) => {
    proc.once('error', e => reject(new Error('실행 표시 보호 프로그램을 열 수 없습니다.', {cause:e})));
    proc.once('close', resolve);
  });
  const reply = new Promise(resolve => proc.stdout.once('data', b => resolve(b.toString().trim())));
  const 상태 = await Promise.race([reply, 종료.then(() => 'error')]);
  if (상태 !== 'ready') {
    proc.stdin.end(); await 종료;
    if (상태 === 'gone') { const err = new Error('직전 실행이 종료됐습니다.'); err.code = 'ENOENT'; throw err; }
    if (상태 === 'busy') return null;
    throw new Error('실행 표시의 쓰기 권한을 확인할 수 없습니다.');
  }
  return { 풀기: async () => { proc.stdin.end(); await 종료; }, 보호됨: true, 살아있음: () => proc.exitCode === null && proc.signalCode === null };
}

async function 표시차지(잠금, 표) {
  const 임시 = 잠금 + '.' + 표.고유번호 + '.tmp';
  fs.writeFileSync(임시, JSON.stringify(표), { flag: 'wx' });
  try {
    for (let i=0; i<2; i++) {
      try { fs.linkSync(임시, 잠금); break; }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
      try { return await 묵은표시차지(잠금, 표); }
      catch (e) { if (e.code !== 'ENOENT') throw e; if (i) return null; }
    }
    return { 풀기: async () => { if (JSON읽기(잠금, {})?.고유번호 === 표.고유번호) fs.rmSync(잠금, { force: true }); }, 보호됨: false };
  } finally { fs.unlinkSync(임시); }
}

async function main(argv) {
  const [명령, ...나머지] = argv;
  const 있나 = (f) => 나머지.includes(f);
  const 값 = (f) => { const i = 나머지.indexOf(f); return i >= 0 ? 나머지[i + 1] : null; };
  if (명령 === '보기') { console.log(보기글(요약.요약읽기())); return 0; }
  if (명령 === '행동보기') {
    const 경로 = 값('--경로'), 날 = 값('--날');
    if (!Object.hasOwn(require('./핵심행동목록.json'), 경로) ||
        (있나('--날') && (!/^\d{4}-\d{2}-\d{2}$/.test(날) || !Number.isFinite(Date.parse(날)) ||
          new Date(날).toISOString().slice(0, 10) !== 날))) {
      console.error('행동보기 --경로 <허용된 화면 경로> [--날 YYYY-MM-DD]');
      return 1;
    }
    console.log(요약.행동보기글(요약.요약읽기(), 경로, 날));
    return 0;
  }
  if (명령 === '급증' && !있나('--풀기')) return 급증(false);
  if (명령 === '보는계정') {
    if (있나('--받기') && !/^[A-Za-z0-9_-]{8,80}$/.test(값('--받기') || '')) { console.error('--받기 뒤에 받을 계정의 번호를 붙인다(「보는계정」만 부르면 물은 계정과 번호가 보인다).'); return 1; }
    return 보는계정({ 받기: 있나('--받기') ? 값('--받기') : null, 버리기: 있나('--버리기') });
  }
  if (명령 === 'AI재기') {
    const 세트 = AI.질문세트읽기();
    const 고른 = 값('--질문') ? new Set(값('--질문').split(',')) : null;
    const 서비스 = 값('--서비스') ? Object.fromEntries(Object.entries(AI.서비스들).filter(([k]) => 값('--서비스').split(',').includes(k))) : AI.서비스들;
    const 날 = 셈.한국날(Date.now());
    const 회차 = await AI.회차재기({ 날, 질문들: 세트.질문.filter((q) => !고른 || 고른.has(q.id)), 묻기: 서비스, 원문쓰기: 있나('--시험') ? null : AI.원문쓰기만들기(날) });
    for (const s of 회차.서비스) console.log(`${s.이름}: 일반 ${s.답받음}/${s.일반질문} 답 · 언급 ${s.언급} · 인용 ${s.인용} · 브랜드 인용 ${s.브랜드인용}/${s.브랜드답받음}`);
    if (Object.keys(회차.멈춤).length) console.log('멈춤:', 회차.멈춤);
    return 0;
  }
  if (!['돌리기', '재집계', '급증'].includes(명령)) {
    console.error('사용: node tools/사이트방문/모으기.js 돌리기 [--강제] [--AI강제] [--건너뛰기 방문,목적,검색,AI] | 보기 | 행동보기 --경로 <쪽> [--날 YYYY-MM-DD] | AI재기 [--질문 …] [--서비스 …] [--시험] | 보는계정 [--받기 <번호> | --버리기] | 급증 [--풀기] | 재집계 [--실행]');
    return 1;
  }
  const 폴더 = 장부폴더();
  fs.mkdirSync(폴더, { recursive: true });
  // 운영 예약은 Windows Node 26을 쓴다. OS의 파일 잠금은 프로세스 종료와 재부팅 때 자동으로 풀린다.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, '실행잠금.sqlite'));
  const 잠금 = path.join(폴더, '돌는중.json');
  const 표 = { 잠금판: 2, pid: process.pid, 고유번호: require('node:crypto').randomUUID(), 시작: new Date().toISOString() };
  let 내가씀 = null;
  let 갱신;
  try {
    try { db.exec('BEGIN IMMEDIATE'); } catch (e) {
      if (e.errcode !== 5 && e.errcode !== 6) throw e;
      console.log('건너뜀 — 다른 모으기 또는 재집계가 진행 중입니다.'); return 명령 === '돌리기' ? 0 : 1;
    }
    // 이전 버전이 아직 돌고 있을 때만 기존 2시간 표시를 존중한다.
    내가씀 = await 표시차지(잠금, 표);
    if (!내가씀) {
      console.log('건너뜀 — 이전 버전의 모으기가 진행 중입니다.'); return 명령 === '돌리기' ? 0 : 1;
    }
    let 표시실패 = false;
    const 소유확인 = () => {
      if (표시실패 || (내가씀.보호됨 && !내가씀.살아있음()) || JSON읽기(잠금, {})?.고유번호 !== 표.고유번호) throw new Error('실행 표시를 확인할 수 없어 장부 갱신을 중단했습니다.');
    };
    // 구판은 2시간 넘은 표시를 회수한다. 오래 걸리는 수집 중에도 그 표시가 살아 있음을 알린다.
    if (!내가씀.보호됨) {
      갱신 = setInterval(() => {
        try { 소유확인(); JSON쓰기(잠금, { ...표, 시작: new Date().toISOString() }); } catch { 표시실패 = true; }
      }, 10 * 60000);
      갱신.unref();
    }
    const 교체 = require('./재집계.js').파일;
    교체.중단복원(폴더, 교체.위치(폴더, 요약.요약자리()));
    if (명령 === '급증') return 급증(true, 폴더);
    const 마지막 = JSON읽기(path.join(폴더, '마지막.json'), {});
    if (명령 === '돌리기' && !있나('--강제') && 마지막.돌린때 && Date.now() - Date.parse(마지막.돌린때) < 23 * 3600 * 1000) {
      console.log(`건너뜀 — ${마지막.돌린때}에 돌았다(23시간 안). --강제로 다시 돈다.`);
      return 0;
    }
    if (명령 === '재집계') {
      await require('./재집계.js').실행({ 폴더, 설정: 설정읽기(), 적용: 있나('--실행'), 소유확인 });
      return 0;
    }
    const { 요약: 결과, 알림 } = await 돌리기({ 건너뛰기: (값('--건너뛰기') || '').split(',').filter(Boolean), AI강제: 있나('--AI강제') });
    소유확인();
    const 자리 = 요약.요약쓰기(결과);
    줄덧붙이기(path.join(폴더, '하루.jsonl'), 숫자줄(결과));
    JSON쓰기(path.join(폴더, '마지막.json'), { 돌린때: 결과.만든때 });
    for (const a of 알림) console.log(a);
    console.log(`요약: ${자리}`);
    console.log(보기글(결과));
    return 0;
  } finally {
    clearInterval(갱신);
    try { if (내가씀) await 내가씀.풀기(); } finally { db.close(); }
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(e.stack || e.message); process.exit(1); });
}

module.exports = { 돌리기, 숫자줄, 보기글, 보는계정, 급증이어쓰기, 급증, 표시차지, main };
