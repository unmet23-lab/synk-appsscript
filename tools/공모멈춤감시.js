#!/usr/bin/env node
'use strict';
/**
 * 공모 마감 직전 멈춘 작업 감시(2026-11-20).
 *
 * 왜: 11-18~19에 공모를 맡은 곁 세션 셋이 마감을 앞두고 멈췄는데 아무도 몰랐다.
 *   용산 편은 10시간, YOUTH UP 편은 12시간(기다리기 감시가 앱 재시작으로 꺼짐), 빠졌쏭 편은 9시간(유호님께 묻는 창이 끊김) 멈췄다.
 *   유호님 11-20 「다섯 개 다 해」 가운데 첫째.
 *
 * 쓰기(Claude 앱 예약 작업 「공모 멈춤 감시」가 매시 부른다):
 *   node tools/공모멈춤감시.js                  볼 공고와 주인 세션을 JSON으로 낸다. 볼 것이 없으면 볼것이 빈 배열이다.
 *   node tools/공모멈춤감시.js --관찰 <파일>    예약 작업이 본 세션 상태를 받아 세션마다 할 일을 정한다.
 *   node tools/공모멈춤감시.js --깨움 <세션id>   깨운 시각을 적는다. --알림 <세션id>는 유호님께 알린 시각을 적는다.
 *   --보관함 <폴더> · --지금 <ISO 시각>은 시험용이다.
 *
 * 볼 공고: 신청현황.json에서 단계가 「준비 중」 · 「제작 중」이고 마감이 7일 안쪽(또는 지난 지 하루 안)인 항목.
 *   영상 공모는 굽기에 며칠이 걸려, 48시간 안쪽만 보면 사용 한도로 멈춘 세션을 너무 늦게 안다(11-20 매경 편이 마감 열흘 앞에서 Fable 한도로 멈춤).
 *   주인 세션은 항목의 owner_session(local_ id 하나나 배열)이다. 없으면 주인없음으로 낸다.
 * 관찰 파일: [{ session_id, 상태: 'running'|'idle', 끝글: 마지막 대화 몇 줄, 판단: '일함'|'답기다림'|'한도'|'멈춤'|'끝남' }]
 *   판단은 예약 작업이 끝글을 읽고 정한다. 답기다림은 유호님 답 · 승인을 기다리는 경우, 한도는 사용 한도(「hit your … limit」)로 멈춘 경우,
 *   끝남은 제출 · 마무리를 마친 경우다. 한도로 멈춘 세션은 깨워도 못 하므로 유호님께 알린다(모델을 바꾸거나 다른 세션이 이어야 한다).
 * 판정: 쉬고 있는(idle) 세션의 끝글이 문턱 넘게 그대로면 멈춘 것이다.
 *   문턱은 마감 12시간 안쪽 60분, 48시간 안쪽 120분, 그 밖 720분이다. 앱 재시작이 모든 세션의 마지막 활동 시각을 바꾸므로 끝글로 잰다.
 *   멈춤 → 깨우기(마지막으로 깨운 뒤 문턱이 지났을 때만). 답기다림 · 한도 → 알리기(6시간에 한 번).
 *   끝남인데 단계가 그대로 → 알리기(장부를 고쳐야 한다). 주인 세션이 없고 마감이 24시간 안쪽 → 알리기.
 *   알리기 가운데 마감이 48시간 안쪽이면 텔레그램 칸이 참이다. 예약 작업이 그 줄을 유호님 텔레그램으로도 보낸다(11-23).
 *
 * 주인 없는 급한 공고(2026-11-23, 유호님 「이거 왜 체크가 자동으로 안되지?」 → 「지금 고쳐」):
 *   그록 · 조사가 찾은 공고는 지도와 자격 확인까지만 자동이었다. 세라믹 · 광명역 · SVAIFF처럼 자격이 되는 AI 영상 공고가
 *   마감 이틀 안쪽이 되도록 아무도 유호님께 말하지 않았다. 그래서 공모 지도의 열린 영상 공모(신청현황에 없고 자격 「안 됨」이 아닌 것) 가운데
 *   AI 영상이고 마감이 7일 안쪽인 공고를 텔레그램으로 알린다. 공고마다 7일 · 3일 · 1일 안쪽에 들어설 때 한 번씩 알린다.
 *   node tools/공모멈춤감시.js --급한공고알림   알릴 공고를 한 통으로 보내고, 보낸 공고의 알린 단계를 적는다.
 *   시험에서는 SYNK_TG_DRYRUN_DIR로 텔레그램 대신 파일에 쓴다.
 *
 * 누가 언제 알리나(2026-12-25, 유호님 「웅 좋아」):
 *   같은 급한 공고를 서버와 PC가 저마다 세어 두 번씩 알렸고, 새 단계에 드는 공고가 생길 때마다 하루 여덟 통까지 나갔다.
 *   급한 공고: 서버(synk-auto-1)의 --알림회차만 보낸다. 하루 한 통으로 모아 아침 9시가 지난 첫 회차에 소리 없이 보내고, 그 뒤에 찾은 공고가
 *   다음 날 낮 12시 전에 닫히면 그날 한 통만 더 보낸다. 서버가 멈춰도 PC가 대신 보내지 않는다(이어받으면 같은 통이 다시 겹친다). 멈춘 것은
 *   아침 점검이 받기의 연속 실패로 알리고, 서버가 돌아오면 아직 열린 공고를 한 통으로 보낸다.
 *   접수 여유(24 · 6 · 2시간): 때가 중요해 모으지 않고 서버가 바로 보낸다. 놓치면 안 되므로 PC가 받친다. 받기.cjs가 한 시간마다 가져온 서버의
 *   알린 기록(멈춤감시_서버.json)이 세 시간 넘게 묵었거나, 서버가 신청 장부를 받지 못했거나, 서버가 모르는 공모면 PC가 대신 보낸다.
 *   접수점검 기록은 PC에만 있어 새로 확인한 「본인 확인 · 누락」도 PC가 보낸다.
 * 상태는 비공개 보관함의 멈춤감시.json에 둔다.
 * 시험: node --test tests/공모멈춤감시.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { resolveHiddenRunAction } = require('./lib/숨김실행찾기.cjs');

const 기본보관함 = 'C:/Users/q1212/Documents/SYNK-보관함/지원사업';
const 상태파일 = '멈춤감시.json';
const 볼단계 = ['준비 중', '제작 중'];
const 창시간 = 7 * 24;
const 알림간격분 = 360;

const 읽기JSON = (file, 없으면) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) : 없으면);
function 쓰기JSON(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

/** 장부의 마감 글(「2026-11-23T23:59」, 「2026-11-30」)을 시각으로 읽는다. 시간대가 없으면 한국 시각이다. */
function 마감시각(글) {
  const t = String(글 || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(t)) return NaN;
  const 본 = /T\d{2}:\d{2}/.test(t) ? t : `${t.slice(0, 10)}T23:59`;
  return Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(본) ? 본 : `${본}+09:00`);
}

const 주인들 = o => [].concat(o.owner_session || []).filter(x => /^local_[0-9a-f-]{8,}$/i.test(String(x)));
const 문턱분 = 남은ms => (남은ms <= 12 * 36e5 ? 60 : 남은ms <= 48 * 36e5 ? 120 : 720);

/** 지금 볼 공고. */
function 볼것(현황, 지금) {
  const out = [];
  for (const o of 현황.items || []) {
    if (!볼단계.includes(o.stage)) continue;
    const 끝 = 마감시각(o.deadline);
    if (!Number.isFinite(끝)) continue;
    const 남은 = 끝 - +지금;
    if (남은 > 창시간 * 36e5 || 남은 < -24 * 36e5) continue;
    out.push({ id: o.id, 이름: o.name, 마감: o.deadline, 남은시간: Math.round(남은 / 36e5 * 10) / 10, 단계: o.stage, 주인: o.owner || '', 주인세션: 주인들(o), 문턱분: 문턱분(남은) });
  }
  return out.sort((a, b) => a.남은시간 - b.남은시간);
}

const 고른글 = t => String(t || '').replace(/\s+/g, ' ').trim().slice(-400);
const 분지남 = (때, 지금) => (때 ? (+지금 - Date.parse(때)) / 6e4 : Infinity);

/**
 * 관찰을 상태에 반영하고 세션마다 할 일을 정한다.
 * → [{ session_id, 할일: '깨우기'|'알리기'|'기다리기', 까닭, 공고: [이름…] }]
 */
function 판정(상태, 관찰, 볼, 지금) {
  상태.sessions ||= {};
  const 결과 = [];
  const 지금글 = new Date(지금).toISOString();
  for (const 본 of 관찰) {
    const sid = 본.session_id;
    const 공고 = 볼.filter(x => x.주인세션.includes(sid));
    if (!공고.length) continue;
    const 문턱 = Math.min(...공고.map(x => x.문턱분));
    const 남은 = Math.min(...공고.map(x => x.남은시간));
    const s = 상태.sessions[sid] ||= {};
    const 글 = 고른글(본.끝글);
    if (s.끝글 !== 글 || 본.상태 === 'running') { s.끝글 = 글; s.같은글부터 = 지금글; }
    const 그대로분 = 분지남(s.같은글부터, 지금);
    const 이름 = 공고.map(x => x.이름);
    let 할일 = '기다리기', 까닭 = '';
    if (본.상태 === 'running' || 본.판단 === '일함') 까닭 = '일하는 중';
    else if (본.판단 === '끝남') {
      if (공고.some(x => 볼단계.includes(x.단계)) && 분지남(s.알린때, 지금) >= 알림간격분) { 할일 = '알리기'; 까닭 = '세션은 마쳤는데 신청현황 단계가 그대로다'; }
      else 까닭 = '마침';
    } else if (그대로분 < 문턱) 까닭 = `쉰 지 ${Math.round(그대로분)}분(문턱 ${문턱}분)`;
    else if (본.판단 === '답기다림' || 본.판단 === '한도') {
      if (분지남(s.알린때, 지금) >= 알림간격분) {
        할일 = '알리기';
        까닭 = 본.판단 === '한도' ? `사용 한도로 ${Math.round(그대로분)}분째 멈췄다(모델을 바꾸거나 다른 세션이 이어야 한다). 마감까지 ${남은}시간`
          : `유호님 답을 ${Math.round(그대로분)}분째 기다린다. 마감까지 ${남은}시간`;
      }
      else 까닭 = '이미 알림';
    } else if (분지남(s.깨운때, 지금) >= 문턱) { 할일 = '깨우기'; 까닭 = `${Math.round(그대로분)}분째 멈춤. 마감까지 ${남은}시간`; }
    else 까닭 = `깨운 지 ${Math.round(분지남(s.깨운때, 지금))}분`;
    결과.push({ session_id: sid, 할일, 까닭, 공고: 이름, 텔레그램: 할일 === '알리기' && 남은 <= 48 });
  }
  for (const x of 볼) {
    if (x.주인세션.length || x.남은시간 > 24) continue;
    const k = `주인없음:${x.id}`;
    const s = 상태.sessions[k] ||= {};
    if (분지남(s.알린때, 지금) < 알림간격분) continue;
    결과.push({ session_id: k, 할일: '알리기', 까닭: `맡은 세션이 장부에 없다. 마감까지 ${x.남은시간}시간`, 공고: [x.이름], 텔레그램: true });
  }
  return 결과;
}

const 급한단계 = [['7일', 7 * 24], ['3일', 72], ['1일', 24]];
const 단계순위 = 이름 => 급한단계.findIndex(([n]) => n === 이름);
const 같은마감시간 = 48; // 한 공모를 다룬 글끼리 마감을 하루 이틀 다르게 적기도 한다. 이만큼 안쪽이면 같은 마감으로 본다.
const 급한통 = '급한공고통'; // 상태 파일에서 하루 한 통을 셈하는 칸: { 아침: 'YYYY-MM-DD', 덧: 'YYYY-MM-DD' }(한국 날짜)
const 아침시 = 9;

const 한국날 = 지금 => new Date(+지금 + 9 * 36e5).toISOString().slice(0, 10);
/** 다음 날 낮 12시(한국). 이 앞에 닫히는 공고는 내일 아침 통에 실으면 늦어 오늘 알린다. */
const 다음낮 = 지금 => Date.parse(`${한국날(지금)}T12:00:00+09:00`) + 24 * 36e5;

/**
 * 급한 공고 가운데 지금 보낼 것 → { 보낼, 칸 }. 칸은 보낸 뒤 상태의 급한통에 적는다.
 * 아침 9시가 지난 첫 회차에 모두 보낸다(보낼 것이 없어도 그날 아침 몫은 끝난 것으로 적는다). 그 뒤로는 다음 날 낮 12시 전에 닫히는 새 공고가
 * 있을 때만 그것들로 하루 한 번 더 보낸다. 자정부터 아침 9시까지는 보내지 않는다.
 */
function 오늘보낼것(목록, 상태, 지금) {
  const 한국 = new Date(+지금 + 9 * 36e5);
  const 오늘 = 한국날(지금);
  const 통 = 상태.sessions?.[급한통] || {};
  if (한국.getUTCHours() < 아침시) return { 보낼: [], 칸: null };
  if (통.아침 !== 오늘) return { 보낼: 목록, 칸: { 아침: 오늘 } };
  const 급 = 통.덧 === 오늘 ? [] : 목록.filter(x => Date.parse(x.마감시각) < 다음낮(지금));
  return 급.length ? { 보낼: 급, 칸: { 덧: 오늘 } } : { 보낼: [], 칸: null };
}

/** 공모 지도 열린 영상 공모의 마감 시각. 마감글(「2026-11-23 17:00 KST」)에 시각이 있으면 그 시각, 없으면 마감 날 23:59 한국 시각. */
function 열린마감시각(o) {
  const m = /(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(String(o.마감글 || ''));
  if (m && m[1] === o.마감) return 마감시각(m[2] ? `${m[1]}T${m[2]}` : m[1]);
  return 마감시각(o.마감);
}

/** 이 마감을 두고 알린 기록인가. */
const 이마감기록 = (s, 끝) => Boolean(s?.알린단계) && (!s.알린단계마감 || Math.abs(Date.parse(s.알린단계마감) - 끝) <= 같은마감시간 * 36e5);

/**
 * 이미 알린 공고에 새로 묶인 글의 번호에도 그 기록을 잇는다 → [[상태 칸 이름, 칸]]. 먼저 알린 글이 목록에서 빠지고 나중 글만 남으면 같은 단계를
 * 또 알리던 것이다(12-25 검수). 제 기록이 있는 번호는 다른 공모의 것일 수 있어 그대로 둔다.
 */
function 알림잇기(열린, 상태) {
  return (열린 || []).flatMap(o => {
    const 끝 = 열린마감시각(o), 키들 = [o.id, ...(o.같은공고 || [])].map(id => `급한공고:${id}`);
    if (!Number.isFinite(끝)) return [];
    const 앞 = 키들.map(키 => 상태.sessions?.[키]).filter(s => 이마감기록(s, 끝)).sort((a, b) => 단계순위(b.알린단계) - 단계순위(a.알린단계))[0];
    return 앞 ? 키들.filter(키 => !상태.sessions[키]?.알린단계).map(키 => [키, { 알린단계마감: new Date(끝).toISOString(), ...앞 }]) : [];
  });
}

/**
 * 맡은 세션 없이 마감이 7일 안쪽인 AI 영상 · SHIFT 커리어 공고 가운데 이번에 알릴 것.
 * 열린: 공모지도.열린영상()의 결과(신청현황에 있는 공고와 자격 「안 됨」은 이미 빠져 있다).
 * 공고마다 7일 · 3일 · 1일 안쪽에 들어설 때 한 번씩만 낸다. 한 번에 두 단계를 건너뛰었으면 지금 단계 하나로 낸다.
 */
function 급한공고(열린, 상태, 지금) {
  const out = [];
  for (const o of 열린 || []) {
    if (o.값 !== 'AI 영상' && o.값 !== 'SHIFT · AI') continue;
    // 참가비 · 지정 유료 도구 결제가 필수인 공고는 자동 마감 임박 알림에서 뺀다(12-08). 지도에는 「유료 결제 필수」로 남는다.
    if (o.공고조건?.유료툴필수 === true) continue;
    const 끝 = 열린마감시각(o);
    if (!Number.isFinite(끝)) continue;
    const 남은 = (끝 - +지금) / 36e5;
    if (남은 <= 0 || 남은 > 급한단계[0][1]) continue;
    // 다음 날 낮 12시 전에 닫히면 24시간이 넘게 남았어도 마지막 단계로 본다. 아침 통에 미리 실어 두어야 한두 시간 뒤 같은 공고가 또 나가며
    // 하루 한 번뿐인 덧 통을 써 버리지 않는다(12-25 검수).
    const 단계 = 끝 < 다음낮(지금) ? 급한단계.at(-1)[0] : [...급한단계].reverse().find(([, 시간]) => 남은 <= 시간)[0];
    // 한 공고를 다룬 글이 여럿이면 지도가 앞세우는 글이 날마다 바뀔 수 있다. 묶인 글 어느 번호로든 이 단계를 알렸으면 다시 알리지 않는다(12-25 검수).
    // 주소가 같아 함께 묶인 다른 공모이거나 마감이 늘어난 공고일 수 있으므로, 알릴 때의 마감이 지금 마감과 다르면 알리지 않은 것으로 본다. 앞선 공모의
    // 「1일」이 묶인 번호에 남아 뒤의 공모를 한 번도 알리지 않던 것이다(12-25 검수). 마감을 적지 않은 옛 기록은 같은 마감으로 본다.
    const 같은공고 = o.같은공고 || [];
    if ([o.id, ...같은공고].map(id => 상태.sessions?.[`급한공고:${id}`]).some(s => 이마감기록(s, 끝) && 단계순위(s.알린단계) >= 단계순위(단계))) continue;
    const g = o.공고조건 || {};
    out.push({
      id: o.id, 같은공고, 갈래: o.값, 이름: o.전체이름 || o.이름, 마감: o.마감, 마감시각: new Date(끝).toISOString(), 남은시간: Math.round(남은 * 10) / 10, 단계,
      자격: o.자격 || '확인 전', 주소: o.주소 || '', 상금만원: g.상금합계만원 || null, 작품수: g.작품수상한 || null, 현장참석: !!g.현장참석,
      수상편수: g.수상편수 || null, 참가보상: !!g.참가보상,
      // 「조건부 허용」에는 AI 그림 · 영상을 막고 소리만 허용하거나, 글쓰기에서 AI 대필을 금지하고 직접 작성만 허용하는 공고가 포함된다.
      AI조건부: o.AI허용 === '조건부 허용',
    });
  }
  return out.sort((a, b) => a.남은시간 - b.남은시간);
}

const 요일 = ['일', '월', '화', '수', '목', '금', '토'];
function 한국때(iso) {
  const d = new Date(Date.parse(iso) + 9 * 36e5);
  return `${d.getUTCMonth() + 1}-${String(d.getUTCDate()).padStart(2, '0')}(${요일[d.getUTCDay()]}) ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
const 남은글 = h => (h < 1 ? '1시간 안' : h < 48 ? `${Math.floor(h)}시간 남음` : `${Math.floor(h / 24)}일 남음`);

/** 텔레그램 한 통. 처음 읽는 사람이 무엇을 정하면 되는지 알게 쓴다. 12건이나 3,500자가 넘으면 나머지는 지도로 넘긴다(보내는 쪽이 3,900자에서 자른다). */
function 급한글(목록, 지도주소 = '') {
  const 시프트있음 = 목록.some(x => x.갈래 === 'SHIFT · AI');
  const 영상있음 = 목록.some(x => x.갈래 !== 'SHIFT · AI');
  const 머리 = 시프트있음
    ? (영상있음
      ? `맡은 세션 없이 마감이 다가온 공모(AI 영상 · SHIFT)가 ${목록.length}건 있습니다. 낼지 정해 주세요.`
      : `맡은 세션 없이 마감이 다가온 SHIFT 커리어 공모가 ${목록.length}건 있습니다. 낼지 정해 주세요.`)
    : `맡은 세션 없이 마감이 다가온 AI 영상 공모가 ${목록.length}건 있습니다. 낼지 정해 주세요.`;
  const 줄 = [머리];
  let 실은 = 0;
  for (const x of 목록) {
    const 덧 = [x.갈래 === 'SHIFT · AI' && 'SHIFT', x.상금만원 && `총상금 ${x.상금만원.toLocaleString('ko-KR')}만 원`, x.작품수 && `1인 ${x.작품수}작품`,
      x.수상편수 && '수상 ' + x.수상편수 + '편', x.참가보상 && '참가 전원 보상', x.현장참석 && '현장 참석',
      x.AI조건부 && 'AI는 조건부 허용이라 조건 확인 필요', x.자격 !== '됨' && '자격 확인 필요'].filter(Boolean);
    const 칸 = ['', `• ${한국때(x.마감시각)} 마감 · ${남은글(x.남은시간)}`, `  ${x.이름}${덧.length ? ` (${덧.join(', ')})` : ''}`, ...(x.주소 ? [`  ${x.주소}`] : [])];
    if (실은 === 12 || (실은 && [...줄, ...칸].join('\n').length > 3500)) break;
    줄.push(...칸);
    실은 += 1;
  }
  if (목록.length > 실은) 줄.push('', `나머지 ${목록.length - 실은}건은 공모 지도에 있습니다.`);
  if (지도주소) 줄.push('', `공모 지도: ${지도주소}`);
  return 줄.join('\n');
}

/*
 * 접수 여유(2026-11-23, 유호님 「응, 만들어」):
 *   11-23에 세라믹(17:00 마감)과 국세청 숏폼(18:00 마감)은 영상을 다 만들고도 내지 못했다. 신청서에 유호님 손이 필요한 칸
 *   (가입 · 로그인 · 성명 · 연락처 · 동의)이 마감 몇 분 전까지 남았고, 여쭐 때 마감까지 남은 시간을 함께 말씀드리지 않았다.
 *   그래서 준비 중인 공모가 마감 24시간 · 6시간 · 2시간 안쪽에 들어설 때, 접수 준비가 끝났다는 기록이 없으면
 *   유호님 텔레그램과 맡은 세션에 단계마다 한 번씩 알린다.
 *   node tools/공모멈춤감시.js --접수여유알림        알릴 공모를 한 통으로 보내고, 맡은 세션에 보낼 글(세션글)을 낸다.
 *   node tools/공모멈춤감시.js --접수준비끝 <공고 id>  유호님 칸까지 끝나 「내」만 남았거나 유호님 손이 필요 없으면 적는다.
 *
 * AI 없는 알림 회차(2026-11-29, 유호님 「옮겨」):
 *   11-27 06시부터 앱 예약이 동시 실행 상한과 월 사용 한도에 걸려 매시 감시가 이틀 넘게 돌지 못했다. 그동안 마감 24시간 안쪽
 *   공모와 급한 공고 열두 건의 텔레그램이 나가지 않았다. 텔레그램 두 가지는 AI 판단이 필요 없으므로 Windows 예약
 *   「SYNK 공모 알림」이 30분마다 운영 사본에서 따로 보낸다.
 *   node tools/공모멈춤감시.js --알림회차            급한 공고와 접수 여유를 텔레그램으로만 보낸다.
 *   node tools/공모멈춤감시.js 예약등록 [--실행]      그 Windows 예약을 건다. --실행이 없으면 미리 보기만 한다.
 *   맡은 세션에 보내는 글은 AI가 있어야 보낼 수 있다. 그래서 이 회차는 텔레그램 단계(알린단계)만 적는다.
 *   매시 감시가 --접수여유알림을 돌리면, 아직 세션에 넘기지 않은 단계(세션글단계)의 글을 그때 낸다.
 */
const 접수단계 = [['24시간', 24], ['6시간', 6], ['2시간', 2]];
const 접수순위 = 이름 => 접수단계.findIndex(([n]) => n === 이름);
const 접수지금단계 = 남은 => [...접수단계].reverse().find(([, h]) => 남은 <= h)?.[0];
/**
 * 이 마감에 이미 지난 단계(칸은 알린단계나 세션글단계). 주최가 마감을 늘려 장부의 마감이 바뀌었으면 새 마감의 24, 6, 2시간을 처음부터 다시 센다.
 * 앞 마감의 「2시간」이 남아 새 마감에는 한 번도 알리지 않던 것이다(12-25 검수). 마감을 적지 않은 옛 기록은 같은 마감으로 본다.
 */
const 지난단계 = (s, 칸, 마감) => (!s?.[`${칸}마감`] || s[`${칸}마감`] === 마감 ? s?.[칸] : undefined);
/** 앞서 알리지 않은 「본인 확인 · 누락」이 있나. */
const 새조치있나 = (x, 상태) => x.조치.some(칸 => !(상태.sessions?.[`접수:${x.id}`]?.알린점검 || []).includes(칸));

/** 볼것() 가운데 접수 준비 기록 없이 마감 24시간 안쪽에 든 공모. 공모마다 24시간 · 6시간 · 2시간 단계에 한 번씩만 낸다. */
function 접수여유(볼, 상태, 지금, 점검불러오기) {
  const out = [];
  for (const x of 볼) {
    const 끝 = 마감시각(x.마감);
    const 남은 = (끝 - +지금) / 36e5;
    if (!(남은 > 0) || 남은 > 접수단계[0][1]) continue;
    const s = 상태.sessions?.[`접수:${x.id}`] || {};
    if (s.준비끝) continue;
    const 단계 = 접수지금단계(남은), 끝시각 = new Date(끝).toISOString();
    const 기록 = 점검불러오기 ? 점검불러오기(x, s) : null;
    const 점검 = 기록?.남은 || 기록;
    const 조치 = 기록?.조치 || (점검 || []).filter(칸 => / (본인 확인|누락)$/.test(칸));
    if (접수순위(지난단계(s, '알린단계', 끝시각)) >= 접수순위(단계) &&
        !조치.some(칸 => !(s.알린점검 || []).includes(칸))) continue;
    out.push({ ...x, 남은시간: Math.round(남은 * 10) / 10, 마감시각: 끝시각, 단계, 점검, 조치 });
  }
  return out.sort((a, b) => a.남은시간 - b.남은시간);
}

/**
 * 텔레그램은 나갔는데 맡은 세션에 아직 넘기지 않은 접수 여유. 맡은 세션이 없거나, 준비가 끝났거나, 마감이 지났으면 뺀다.
 * 서버가 텔레그램을 맡은 동안(서버맡음)에는 서버 기록을 기다리지 않고 지금 단계의 글을 바로 넘긴다(기록은 한 시간에 한 번 온다).
 */
function 세션글대기(볼, 상태, 지금, 서버맡음 = false) {
  const out = [];
  for (const x of 볼) {
    const s = 상태.sessions?.[`접수:${x.id}`] || {};
    if (s.준비끝 || !x.주인세션.length) continue;
    const 끝 = 마감시각(x.마감);
    const 남은 = (끝 - +지금) / 36e5;
    if (!(남은 > 0)) continue;
    const 끝시각 = new Date(끝).toISOString();
    const 단계 = 서버맡음 ? 접수지금단계(남은) : 지난단계(s, '알린단계', 끝시각);
    if (!단계 || 접수순위(지난단계(s, '세션글단계', 끝시각)) >= 접수순위(단계)) continue;
    out.push({ ...x, 남은시간: Math.round(남은 * 10) / 10, 마감시각: 끝시각, 단계 });
  }
  return out.sort((a, b) => a.남은시간 - b.남은시간);
}

const 점검항목 = new Set(['신청서', '필수 칸', '서명', '동의서', '첨부서류', '작품 파일', '파일 이름', '영상 길이', '화면 비율', '해상도', '파일 형식', '파일 용량', '로고', '공개 링크', '원본 링크', '신청 자격', '요강', '작품 선택', '제출 후보']);
const 점검상태 = new Set(['확인됨', '누락', '수정 중', '확인 중', '본인 확인']);
const 작품항목 = new Set(['작품 파일', '파일 이름', '영상 길이', '화면 비율', '해상도', '파일 형식', '파일 용량', '로고', '제출 후보']);
const 접수서류 = new Set(['신청서', '참가신청서', '동의서', '개인정보 동의서', '초상권 동의서', '저작권 동의서', '서약서', '확약서', '확인서', '위임장']);

function 같은파일판(파일, 판, 보관함, 작업폴더) {
  if (!파일) return true;
  if (typeof 파일 !== 'string' || !path.isAbsolute(파일) || /^[\\/]{2}/.test(파일) || !판) return false;
  try {
    const 원본 = fs.realpathSync(파일);
    const 폴더들 = [보관함, 작업폴더].filter(곳 => typeof 곳 === 'string' && path.isAbsolute(곳) && !/^[\\/]{2}/.test(곳));
    if (!폴더들.some(곳 => {
      if (!fs.existsSync(곳)) return false;
      const 상대 = path.relative(fs.realpathSync(곳), 원본);
      return 상대 && 상대 !== '..' && !상대.startsWith('..'+path.sep) && !path.isAbsolute(상대);
    })) return false;
    const 현재 = fs.statSync(파일, {bigint:true});
    return 현재.isFile() && String(현재.size) === String(판.size) && String(현재.mtimeNs) === 판.mtimeNs;
  } catch { return false; }
}

function 점검읽기(보관함, x, 지금) {
  if (typeof x.id !== 'string' || !x.id) return null;
  const 이름 = createHash('sha256').update(x.id).digest('hex') + '.json';
  try {
    const 기록 = 읽기JSON(path.join(보관함, '접수점검', 이름), null);
    if (!기록 || 기록.id !== x.id || 기록.deadline !== x.마감 || !Array.isArray(기록.items) || !기록.items.length) return null;
    const 나이 = +지금 - Date.parse(기록.checkedAt);
    if (!(나이 >= 0 && 나이 <= 6 * 36e5)) return null;
    const 요강일치 = 같은파일판(기록.evidence?.rules, 기록.rulesVersion, 보관함, 기록.folder);
    const 작품일치 = 같은파일판(기록.candidate, 기록.fileVersion, 보관함, 기록.folder);
    const 읽은 = 기록.items.filter(r => r && 점검항목.has(r.field) && 점검상태.has(r.status));
    if (!읽은.length) return null;
    // 개인 폴더·접수 링크·원문을 알림에 옮기지 않는다. 정해 둔 항목과 판정만 쓴다.
    const 항목들 = 읽은.map(r => {
      const 이름 = 접수서류.has(r.document) && r.document !== r.field ? r.document + ' ' + r.field : r.field;
      const 고정값 = typeof r.itemId === 'string' ? r.itemId.trim() : '';
      const 키 = 고정값 ? '칸-' + createHash('sha256').update(JSON.stringify([r.field,고정값])).digest('hex') : 이름;
      return {r,이름,키};
    });
    const 같은키 = new Map(), 옛이름 = new Map();
    for (const {r,이름,키} of 항목들) {
      같은키.set(키,(같은키.get(키) || 0) + 1);
      for (const 별명 of new Set([r.field,이름])) {
        if (!옛이름.has(별명)) 옛이름.set(별명,new Set());
        옛이름.get(별명).add(키);
      }
    }
    const 완료 = new Set(), 조치 = [], 남은 = [];
    for (const {r,이름,키} of 항목들) {
      const 근거부족 = 같은키.get(키) > 1 || !요강일치 || (!작품일치 && 작품항목.has(r.field)) ||
        (r.status === '본인 확인' && !기록.evidence?.rules);
      const 상태 = 근거부족 ? '확인 중' : r.status;
      if (상태 === '확인됨') 완료.add(키);
      else 남은.push(이름 + ' ' + 상태);
      if (상태 === '본인 확인' || 상태 === '누락') 조치.push(키 + ' ' + 상태);
    }
    if (!x.주인세션?.length && !['신청서','서명','동의서'].every(칸 => 읽은.some(r => r.field === 칸))) {
      남은.push('자동 점검이 공식 요강을 다시 열어 접수 서류와 필수 서명·동의 여부를 확인합니다.');
    }
    if (읽은.length !== 기록.items.length) 남은.push('일부 항목 확인 중');
    return {남은,조치,완료,옛이름};
  } catch { return null; }
}

/** 점검있음: 이 보관함에 접수점검 기록이 있나. 서버에는 없으므로, 서버는 점검을 말하지 않는다(PC에서 점검을 마친 공모도 기록이 없다고 나가던 것, 12-25 검수). */
function 접수글(목록, 점검있음 = true) {
  const 줄 = [`마감이 다가온 공모 ${목록.length}건에 접수 준비가 끝났다는 기록이 없습니다.`];
  for (const x of 목록) {
    줄.push('', `• ${한국때(x.마감시각)} 마감 · ${남은글(x.남은시간)}`, `  ${x.이름}${x.주인세션.length ? '' : ' (맡은 세션 없음)'}`);
    if (!x.점검 && !점검있음) { if (!x.주인세션.length) 줄.push('  접수 서류와 필수 서명, 동의 여부를 확인해야 해요.'); }
    else if (!x.점검) 줄.push(x.주인세션.length ? '  최근 제출물 점검 기록을 확인하지 못했어요.' :
      '  최근 점검 기록이 없어요. 접수 서류와 필수 서명·동의 여부를 확인해야 해요.');
    else 줄.push(x.점검.length ? '  ' + x.점검.join(', ') : '  점검한 항목은 모두 충족했어요. 최종 접수 상태를 확인하고 있습니다.');
  }
  return 줄.join('\n');
}

function 접수세션글(x) {
  return `공모 멈춤 감시입니다. 「${x.이름}」 마감은 ${한국때(x.마감시각)}이고 ${남은글(x.남은시간)}입니다. 그런데 접수 준비가 끝났다는 기록이 없습니다. `
    + '접수 화면과 제출 서식을 열고, 사용이 승인된 성명과 연락처 등 이미 확인한 값은 작성본에 채워 두세요. '
    + '주최사가 직접 요구하는 본인 인증, 동의, 서명처럼 본인만 할 수 있는 칸이 남으면 한 번에 여쭙고, 질문에 마감 시각, 남은 시간, 답을 받은 뒤 접수까지 드는 시간을 넣어 주세요. '
    + '마감 6시간 안쪽이면 다듬기보다 접수를 먼저 합니다. '
    + `유호님 칸까지 끝나 「내」만 남았거나 유호님 손이 필요 없으면 node C:/Users/q1212/Documents/SYNK-appsscript/tools/공모멈춤감시.js --접수준비끝 ${x.id} 를 돌려 주세요.`;
}

function 값(argv, 옵션) {
  if (!argv.includes(옵션)) return '';
  const v = argv[argv.indexOf(옵션) + 1];
  if (!v || v.startsWith('--')) throw Error(옵션 + ' 다음에 값을 적어 주세요.');
  return v;
}

/** 공모 지도와 같은 자료로 열린 영상 공모를 만든다. 통합목록이 없으면(시험 보관함) 빈 목록이다. */
function 열린목록(보관함, 지금) {
  if (!fs.existsSync(path.join(보관함, '통합목록.json'))) return { 열린: [], 지도주소: '' };
  const 지도 = require('./공모지도.js');
  const { 현황, 통합, 설정, 자격판정 } = 지도.읽기(보관함);
  return { 열린: 지도.열린영상(통합, 현황, 지도.오늘(지금), 지금, 자격판정), 지도주소: 설정.artifact_url || '' };
}

const 보내기 = (글, 무음 = false) => require('./텔레그램승인.js').예약알림보내기(글, process.env, { 한도ms: 150000, 무음 });

const 서버기록파일 = '멈춤감시_서버.json';
const 서버맡음시간 = 3;
const 장부가는시간 = 2; // 받기는 한 시간마다 장부를 올리고 서버는 30분마다 알린다

/**
 * 받기.cjs가 서버에서 가져온 알린 기록 → { 있음, 맡음, at, 장부때, sessions }. 서버의 보관함에는 이 파일이 없으므로, 있음은 여기가 급한 공고를 서버에
 * 맡긴 PC라는 뜻이다. 맡음은 서버가 PC의 신청 장부를 받아(ledger에 그 지문이 있다) 세 시간 안에 알림 회차를 잘 돌았다는 뜻이고, 아니면 접수 여유는 PC가 보낸다.
 */
function 서버기록(보관함, 지금) {
  const 자리 = path.join(보관함, 서버기록파일), 장부 = path.join(보관함, '신청현황.json');
  let 기록 = null;
  try { 기록 = 읽기JSON(자리, null); } catch { /* 깨진 기록은 없는 것으로 본다 */ }
  const at = Date.parse(기록?.at), 나이 = (+지금 - at) / 36e5;
  return { 있음: fs.existsSync(자리), 맡음: 나이 > -1 && 나이 <= 서버맡음시간 && Boolean(기록.ledger), at, 장부때: fs.existsSync(장부) ? fs.statSync(장부).mtimeMs : 0,
    sessions: 기록?.sessions && typeof 기록.sessions === 'object' ? 기록.sessions : {} };
}

/** 서버가 이미 알린 접수 단계를 이 상태에 얹는다. 두 쪽이 다르면 나중에 알린 것을 남긴다. 같은 마감이면 그쪽이 더 급한 단계고, 마감이 늘었으면 새 마감의 단계다. */
function 서버기록얹기(상태, sessions) {
  for (const [키, 칸] of Object.entries(sessions)) {
    if (!키.startsWith('접수:') || !칸?.알린단계 || !(Date.parse(칸.알린때) > (Date.parse(상태.sessions[키]?.알린때) || 0))) continue;
    const { 알린단계, 알린단계마감, 알린때 } = 칸;
    Object.assign(상태.sessions[키] ||= {}, { 알린단계, 알린단계마감, 알린때 });
  }
}

/**
 * 접수 여유 가운데 이 회차가 보낼 것인가. 서버가 맡은 동안 PC는 두 가지만 보낸다. 접수점검에서 새로 나온 「본인 확인 · 누락」, 그리고 서버가 모르는
 * 공모다. 새로 맡은 공모를 적은 장부가 서버에 닿지 못하면 어느 쪽도 알리지 않는다(12-25 검수). 그래서 마감 24시간 안쪽에 들고 장부를 고친 지
 * 두 시간이 지난 서버 기록에도 그 공모를 알린 자취가 없으면 서버가 모르는 것으로 본다.
 */
function 내몫인가(x, 상태, 서버) {
  if (!서버.맡음 || 새조치있나(x, 상태)) return true;
  const 알릴때 = Math.max(Date.parse(x.마감시각) - 24 * 36e5, 서버.장부때);
  return !지난단계(서버.sessions[`접수:${x.id}`], '알린단계', x.마감시각) && 서버.at >= 알릴때 + 장부가는시간 * 36e5;
}

/** 바꾼 칸만 지금 파일에 다시 얹어 쓴다. 텔레그램을 보내는 몇 분 사이에 다른 회차가 같은 파일을 고쳤어도 그 칸을 지우지 않는다. */
function 상태반영(상태경로, 고침) {
  if (!고침.length) return;
  const 새 = 읽기JSON(상태경로, { schema: 'synk-contest-stall-v1', sessions: {} });
  for (const [키, 칸] of 고침) Object.assign((새.sessions ||= {})[키] ||= {}, 칸);
  쓰기JSON(상태경로, 새);
}

function 적기(상태, 고침, 키, 칸) {
  Object.assign(상태.sessions[키] ||= {}, 칸);
  고침.push([키, 칸]);
}

// 공모 지도 artifact 주소가 없을 때 --알림회차가 넘기는 기본 주소(12-08, 서버 contest-map이 워크스페이스에 올린다).
const 기본지도주소 = 'https://workspace.synk.im';

function 급한공고보내기(보관함, 상태, 지금, 고침, { 빈주소 = '', 서버에맡김 = false } = {}) {
  if (서버에맡김) return { 보냄: 0, 맡음: '서버' };
  const 목록 = 열린목록(보관함, 지금);
  for (const [키, 칸] of 알림잇기(목록.열린, 상태)) 적기(상태, 고침, 키, 칸);
  const 새것 = 급한공고(목록.열린, 상태, 지금);
  const { 보낼: 낼것, 칸 } = 오늘보낼것(새것, 상태, 지금);
  const 기다림 = 새것.length - 낼것.length;
  if (!낼것.length) {
    if (칸) 적기(상태, 고침, 급한통, 칸);
    return { 보냄: 0, 기다림 };
  }
  // 보내지 못하면 하루 한 통 칸도 적지 않아 다음 회차가 다시 보낸다.
  const 결과 = 보내기(급한글(낼것, 목록.지도주소 || 빈주소), true);
  if (!결과.ok) return { 보냄: 0, 오류: 결과.error || '텔레그램을 보내지 못했다', 공고: 낼것.map(x => x.이름) };
  적기(상태, 고침, 급한통, 칸);
  for (const x of 낼것) for (const id of [x.id, ...x.같은공고]) 적기(상태, 고침, `급한공고:${id}`, { 알린단계: x.단계, 알린단계마감: x.마감시각, 알린때: 지금.toISOString(), 이름: x.이름 });
  return { 보냄: 낼것.length, 기다림, method: 결과.method, 공고: 낼것.map(x => `${x.이름} (${x.단계} 안쪽)`) };
}

/**
 * 새 단계에 든 공모를 텔레그램 한 통으로 보낸다. 세션글낼까가 참이면(매시 감시) 아직 넘기지 않은 세션 글을 내고 넘긴 단계를 적는다.
 * 거짓이면(AI 없는 회차) 세션 글은 남겨 두고 기다리는 공모 이름만 낸다. 텔레그램이 실패해도 앞서 알린 공모의 세션 글은 낸다.
 * 서버가 맡은 동안에는 PC 몫만 보낸다(내몫인가).
 */
function 접수여유보내기(볼, 상태, 지금, 고침, 세션글낼까, 보관함, 서버) {
  const 낼것 = 접수여유(볼, 상태, 지금, (x,s) => {
    const 기록 = 점검읽기(보관함, x, 지금);
    if (!기록) return null;
    const 이전 = s.알린점검 || [];
    const 옮김 = new Set();
    for (const 칸 of 이전) {
      const 꼬리 = 칸.match(/ (본인 확인|누락)$/);
      if (!꼬리) continue;
      const 원래 = 칸.slice(0,-꼬리[0].length);
      const 후보 = 기록.옛이름.get(원래);
      const 키 = 후보?.size === 1 ? [...후보][0] : 원래;
      if (!기록.완료.has(키)) 옮김.add(키 + 꼬리[0]);
    }
    const 남은 = [...옮김];
    if (남은.length !== 이전.length || 남은.some((v,i) => v !== 이전[i])) {
      적기(상태, 고침, `접수:${x.id}`, {알린점검:남은});
    }
    return 기록;
  }).filter(x => 내몫인가(x, 상태, 서버));
  const out = { 보냄: 0, 공모: 낼것.map(x => `${x.이름} (${x.단계} 안쪽)`) };
  if (낼것.length) {
    const 결과 = 보내기(접수글(낼것, fs.existsSync(path.join(보관함, '접수점검'))));
    if (결과.ok) {
      for (const x of 낼것) {
        const 키 = `접수:${x.id}`;
        const 이전 = 상태.sessions?.[키] || {};
        const 이전단계 = 지난단계(이전, '알린단계', x.마감시각);
        const 더급함 = 접수순위(x.단계) > 접수순위(이전단계);
        const 단계 = 더급함 ? x.단계 : 이전단계;
        const 조치 = 더급함 ? x.조치 : [...new Set([...(이전.알린점검 || []), ...x.조치])];
        적기(상태, 고침, 키, { 알린단계: 단계, 알린단계마감: x.마감시각, 알린점검: 조치, 알린때: 지금.toISOString(), 이름: x.이름 });
      }
      Object.assign(out, { 보냄: 낼것.length, method: 결과.method });
    } else out.오류 = 결과.error || '텔레그램을 보내지 못했다';
  }
  const 대기 = 세션글대기(볼, 상태, 지금, 서버.맡음);
  if (!세션글낼까) return { ...out, 세션글대기: 대기.map(x => x.이름) };
  for (const x of 대기) 적기(상태, 고침, `접수:${x.id}`, { 세션글단계: x.단계, 세션글단계마감: x.마감시각 });
  return { ...out, 세션글: 대기.flatMap(x => x.주인세션.map(session_id => ({ session_id, 공모: x.이름, 글: 접수세션글(x) }))) };
}

const 예약이름 = 'SYNK 공모 알림';
const 예약간격분 = 30;

/** 매시 감시(:17 앞뒤)와 겹치지 않게 :05 · :35에 돈다. 운영 사본이 있으면 그 코드를 건다(세션이 고치는 작업본을 예약이 돌리지 않게). */
function 예약명령(지금 = new Date(), { 파이썬, 실행기: hiddenRunExe, env = process.env } = {}) {
  let 자리 = path.resolve(__dirname, '..');
  try {
    const f = require('./운영사본.js').찾기(__dirname);
    자리 = f.운영사본 && fs.existsSync(f.운영사본) ? f.운영사본 : (f.공용작업본 || 자리);
  } catch {}
  const resolved = resolveHiddenRunAction({
    repoRoot: 자리,
    scriptPath: path.join(자리, 'tools', '공모멈춤감시.js'),
    limitSeconds: 600,
    scriptArgs: '--알림회차',
    pythonwPath: 파이썬,
    hiddenRunExe,
    env,
  });
  const 따옴 = s => `'${String(s).replace(/'/g, "''")}'`;
  const 실행 = resolved.execute;
  const 인자 = resolved.arguments;
  const 시작 = new Date(지금); 시작.setSeconds(0, 0);
  do 시작.setMinutes(시작.getMinutes() + 1); while (시작.getMinutes() % 30 !== 5);
  const 두 = n => String(n).padStart(2, '0');
  const 시작글 = `${시작.getFullYear()}-${두(시작.getMonth() + 1)}-${두(시작.getDate())} ${두(시작.getHours())}:${두(시작.getMinutes())}`;
  return {
    자리, 모드: resolved.mode, 실행, 파이썬: 실행, 런처: resolved.launcher, 스크립트: resolved.scriptPath, 인자, 시작글,
    ps: [
      `$a = New-ScheduledTaskAction -Execute ${따옴(실행)} -Argument ${따옴(인자)} -WorkingDirectory ${따옴(자리)}`,
      `$t = New-ScheduledTaskTrigger -Once -At ${따옴(시작글)} -RepetitionInterval (New-TimeSpan -Minutes ${예약간격분})`,
      '$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -MultipleInstances IgnoreNew -Priority 5',
      `Register-ScheduledTask -TaskName ${따옴(예약이름)} -Action $a -Trigger $t -Settings $s -Description ${따옴('맡은 세션 없는 급한 AI 영상 공고와 마감 24 · 6 · 2시간 안쪽 접수 여유를 텔레그램으로 알린다(AI 없음). tools/공모멈춤감시.js --알림회차')} -Force | Out-Null`,
      `(Get-ScheduledTask -TaskName ${따옴(예약이름)}).State`,
    ].join('; '),
  };
}

function 일반파일인가(p) {
  try { return Boolean(p) && fs.statSync(p).isFile(); } catch { return false; }
}

function 예약등록(실행, { 명령 = 예약명령(), 실행기호출 } = {}) {
  const m = 명령;
  if (!일반파일인가(m.실행)) { console.error(`실행기를 못 찾았다: ${m.실행}`); return 1; }
  if (!일반파일인가(m.스크립트)) { console.error(`진입 스크립트를 못 찾았다: ${m.스크립트}`); return 1; }
  if (m.모드 === 'python' && !일반파일인가(m.런처)) { console.error(`숨김실행.py를 못 찾았다: ${m.런처}`); return 1; }
  if (!실행) {
    console.log(`[미리 보기] 작업 스케줄러 「${예약이름}」 — ${m.시작글}부터 ${예약간격분}분마다 창 없이\n  ${m.실행} ${m.인자}\n  (작업 폴더 ${m.자리})\n--실행을 붙이면 건다.`);
    return 0;
  }
  const run = 실행기호출 || require('node:child_process').spawnSync;
  const r = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', m.ps], { encoding: 'utf8', windowsHide: true });
  console.log(String(r.stdout || '').trim() || String(r.stderr || '').trim());
  return r.status === 0 ? 0 : 1;
}

function main(argv) {
  if (argv[0] === '예약등록') return 예약등록(argv.includes('--실행'));
  const 보관함 = 값(argv, '--보관함') || 기본보관함;
  const 지금 = 값(argv, '--지금') ? new Date(값(argv, '--지금')) : new Date();
  const 상태경로 = path.join(보관함, 상태파일);
  const 상태 = 읽기JSON(상태경로, { schema: 'synk-contest-stall-v1', sessions: {} });
  상태.sessions ||= {};
  const 서버 = 서버기록(보관함, 지금);
  // 상태를 통째로 적는 명령에는 얹지 않는다. PC가 알린 것처럼 남아, 서버가 알릴 때마다 그대로인 장부를 다시 올리게 된다(12-25 검수).
  if (!['--접수준비끝', '--깨움', '--알림', '--관찰'].some(x => argv.includes(x))) 서버기록얹기(상태, 서버.sessions);
  if (argv.includes('--급한공고알림')) {
    const 고침 = [];
    const r = 급한공고보내기(보관함, 상태, 지금, 고침, { 서버에맡김: 서버.있음 });
    상태반영(상태경로, 고침);
    console.log(JSON.stringify(r));
    return r.오류 ? 1 : 0;
  }
  const 현황 = 읽기JSON(path.join(보관함, '신청현황.json'), { items: [] });
  const 볼 = 볼것(현황, 지금);
  if (argv.includes('--접수준비끝')) {
    const id = 값(argv, '--접수준비끝');
    const o = (현황.items || []).find(x => x.id === id);
    if (!o) throw Error(`신청현황에 id 「${id}」가 없습니다.`);
    Object.assign(상태.sessions[`접수:${id}`] ||= {}, { 준비끝: 지금.toISOString(), 이름: o.name });
    쓰기JSON(상태경로, 상태);
    console.log(`${o.name} 접수 준비 끝 ${지금.toISOString()}`);
    return 0;
  }
  if (argv.includes('--접수여유알림')) {
    const 고침 = [];
    const r = 접수여유보내기(볼, 상태, 지금, 고침, true, 보관함, 서버);
    상태반영(상태경로, 고침);
    console.log(JSON.stringify(r));
    return r.오류 ? 1 : 0;
  }
  if (argv.includes('--알림회차')) {
    const 고침 = [];
    let 급;
    try { 급 = 급한공고보내기(보관함, 상태, 지금, 고침, { 빈주소: 기본지도주소, 서버에맡김: 서버.있음 }); } catch (e) { 급 = { 보냄: 0, 오류: String(e.message || e).slice(0, 300) }; }
    const 접 = 접수여유보내기(볼, 상태, 지금, 고침, false, 보관함, 서버);
    상태반영(상태경로, 고침);
    console.log(JSON.stringify({ 지금: 지금.toISOString(), 급한공고: 급, 접수여유: 접 }));
    return 급.오류 || 접.오류 ? 1 : 0;
  }
  for (const [옵션, 칸] of [['--깨움', '깨운때'], ['--알림', '알린때']]) {
    if (!argv.includes(옵션)) continue;
    const sid = 값(argv, 옵션);
    (상태.sessions[sid] ||= {})[칸] = 지금.toISOString();
    쓰기JSON(상태경로, 상태);
    console.log(`${sid} ${칸} ${지금.toISOString()}`);
    return 0;
  }
  if (argv.includes('--관찰')) {
    const 관찰 = 읽기JSON(값(argv, '--관찰'), null);
    if (!Array.isArray(관찰)) throw Error('관찰 파일은 배열이어야 합니다.');
    const 결과 = 판정(상태, 관찰, 볼, 지금);
    쓰기JSON(상태경로, 상태);
    console.log(JSON.stringify(결과, null, 1));
    return 0;
  }
  const 세션들 = [...new Set(볼.flatMap(x => x.주인세션))];
  // 통합목록을 못 읽어도 멈춤 감시 본래 일(볼것 · 볼세션)은 낸다.
  // 급한공고와 접수여유에는 이 PC가 지금 보낼 것만 싣는다. 급한 공고는 서버가 맡으므로 비고, 접수여유에는 PC 몫만 남는다.
  let 급한 = [], 급한공고오류 = '';
  try { if (!서버.있음) 급한 = 오늘보낼것(급한공고(열린목록(보관함, 지금).열린, 상태, 지금), 상태, 지금).보낼.map(x => `${x.이름} (${x.단계} 안쪽, ${남은글(x.남은시간)})`); }
  catch (e) { 급한공고오류 = String(e.message || e).slice(0, 300); }
  const 접수 = 접수여유(볼, 상태, 지금, x => 점검읽기(보관함, x, 지금)).filter(x => 내몫인가(x, 상태, 서버))
    .map(x => `${x.이름} (${x.단계} 안쪽, ${남은글(x.남은시간)})`);
  const 대기 = 세션글대기(볼, 상태, 지금, 서버.맡음).map(x => `${x.이름} (${x.단계} 알림을 세션에 아직 못 넘김)`);
  console.log(JSON.stringify({ 지금: 지금.toISOString(), 알림맡음: 서버.맡음 ? '서버' : '이 PC', 볼것: 볼, 볼세션: 세션들, 주인없음: 볼.filter(x => !x.주인세션.length).map(x => x.이름), 급한공고: 급한,
    접수여유: 접수, 세션글대기: 대기, ...(급한공고오류 && { 급한공고오류 }) }, null, 1));
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}

module.exports = { 기본지도주소, 마감시각, 볼것, 판정, 문턱분, 급한공고, 오늘보낼것, 서버기록, 급한글, 열린마감시각, 접수여유, 세션글대기, 접수글, 접수세션글, 예약명령, 예약등록, 예약이름, main };
