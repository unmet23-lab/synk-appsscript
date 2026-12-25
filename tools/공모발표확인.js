#!/usr/bin/env node
'use strict';
/**
 * 공모 발표 매일 확인(2026-12-19).
 *
 * 왜: 12-18 트랙을 훑어 보니 발표일이 지난 공모 여덟 줄에 결과가 적혀 있지 않았다. 사람이 발표일을 기억해야만 결과가 장부에 들어왔다.
 *   유호님 12-18 「자동화로 해야해」(한 번 보는 확인도 매일 도는 예약이나 아침 점검 한 줄로).
 *   서버 메일 훑기(mail-sweep)는 중요 메일을 알리기만 하고 장부를 고치지 않으며, 게시판에만 뜨는 결과(12-18 경륜 참가상)는 못 본다.
 *   공모 멈춤 감시(synk-contest-stall-watch)는 마감 전 준비 중인 공모만 본다. 이 도구는 그 뒤, 낸 공모의 발표를 맡는다.
 *
 * 쓰기(Windows 예약 「SYNK 클로드예약 synk-contest-result-watch」가 매일 10:10에 부른다):
 *   node tools/공모발표확인.js [--json]                      오늘 볼 줄을 JSON으로 낸다(읽기만).
 *   node tools/공모발표확인.js --작업 <id> --저장소 <폴더> --json
 *                                                          L0 판정. 볼 줄이 없으면 끝 코드 0(l0_completed), 있으면 4(escalate → 워커).
 *   node tools/공모발표확인.js --기록 <결과.json> [--알림없이]  워커가 확인한 결과를 장부(json · md)에 적고,
 *                                                          선정 · 수상 · 서류 요구가 있는 줄만 무음 텔레그램 한 통으로 알린다.
 *   --보관함 <폴더> · --지금 <YYYY-MM-DD>는 시험용이다. 시험에서는 SYNK_TG_DRYRUN_DIR로 텔레그램 대신 파일에 쓴다.
 *
 * 볼 줄: 보관함 신청현황.json(신청현황.md 표의 기계 판, 공모 지도도 이것을 그린다)에서
 *   1) 발표확인.다음이 오늘이거나 지난 줄(단계와 상관없이 — 선정 뒤 계약 서류, 지원금 입금 안내, 주최 측 답 같은 회신 기다림).
 *   2) 단계가 「결과 기다림」이고 발표일이 지났으며 발표 뒤 21일 안쪽인 줄. 발표일은 result.date → 발표 낱말이 든 next_event.date →
 *      result.text와 next의 「12월 초 · 중 · 하순 · 말」, 「M월 D일 … 발표」 순서로 읽는다.
 *   3) 발표 뒤 21일이 지났는데 이 도구가 한 번도 보지 않은 줄(밀린 줄)은 하루 세 줄씩 최근 것부터.
 *   단계가 다섯 이름(공모지도.js의 단계들) 밖이어도 상태 글이 「제출 · 접수 · 출품」을 마쳤다고 하면 결과를 기다리는 줄로 본다
 *   (12-25: 춘천MBC 공모가 「제출 완료」로 적혀 발표일이 여드레 지나도록 한 번도 확인되지 않았다). 기록할 때 이름을 「결과 기다림」으로 바로잡는다.
 *   한 회차는 모두 여덟 줄까지(정한 확인일 → 발표가 가까운 줄 → 밀린 줄 차례). 남은 줄은 다음 날 다시 나온다.
 * 기록 파일: { "줄": [{ "id", "결과": "선정"|"안 됨"|"아직"|"서류 요구"|"끝", "글", "근거", "다음"?: "YYYY-MM-DD", "볼것"? }] }
 *   선정 · 안 됨은 단계와 result를 고치고 이 줄 확인을 끝낸다(선정에 다음을 주면 그날 다시 본다).
 *   아직은 다음 확인일을 정한다(발표 뒤 사흘 안은 다음 날, 그 뒤는 사흘 뒤, 발표확인.간격이 있으면 그 날수 뒤). 발표 뒤 21일이 지나도록 아직이면 「안 됨(통보 없음)」으로 닫는다.
 *   서류 요구는 단계를 그대로 두고 다음 날 다시 본다. 끝은 회신 기다림 줄의 확인을 마친다.
 *   결과가 바뀐 줄은 신청현황.md 끝 「매일 발표 확인 기록」에 한 줄씩 남는다. 아직인 줄은 json 발표확인 칸에만 남는다.
 * 보관함은 공개 저장소 밖이다. 이 도구는 밖으로 메일이나 제출을 보내지 않는다(회신 · 제출은 유호님 말씀 뒤에만).
 * 시험: node --test tests/공모발표확인.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const 기본보관함 = 'C:/Users/q1212/Documents/SYNK-보관함/지원사업';
const 장부JSON = '신청현황.json';
const 장부MD = '신청현황.md';
const 칸 = '발표확인';
const 창일 = 21;
const 밀린줄한도 = 3;
const 하루한도 = 8;
const 기록절 = '## 매일 발표 확인 기록';
const 결과들 = new Set(['선정', '안 됨', '아직', '서류 요구', '끝']);
const 단계들 = new Set(['준비 중', '결과 기다림', '선정', '안 됨', '접음']);
const 텔레그램대상 = 'telegram:6017495834';

const 읽기JSON = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function 쓰기글(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

/** 한국 날짜(YYYY-MM-DD). */
function 오늘(지금 = new Date()) {
  return new Date(지금.getTime() + 9 * 36e5).toISOString().slice(0, 10);
}
const 날 = s => (/^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? String(s).slice(0, 10) : null);
const 일수 = d => Date.parse(`${d}T00:00:00Z`) / 864e5;
const 날차 = (앞, 뒤) => Math.round(일수(뒤) - 일수(앞));
const 날더하기 = (d, n) => new Date((일수(d) + n) * 864e5).toISOString().slice(0, 10);
const 두자리 = n => String(n).padStart(2, '0');

/** 접수 해와 달을 기준으로 「M월 D일」의 해를 정한다(접수 달보다 앞 달이면 다음 해). */
function 해붙이기(기준, 월, 일) {
  const 해 = Number((기준 || '').slice(0, 4)) || new Date().getUTCFullYear();
  const 기준월 = Number((기준 || '').slice(5, 7)) || 1;
  return `${월 < 기준월 ? 해 + 1 : 해}-${두자리(월)}-${두자리(일)}`;
}

/** 발표 글에서 날짜를 읽는다. 「12월 초 · 중 · 하순 · 말」은 그 무렵의 늦은 날로 본다(일찍 보면 헛걸음만 늘어난다). */
function 글날짜(글, 기준) {
  const t = String(글 || '');
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/(\d{1,2})월\s*(\d{1,2})일/) || t.match(/(?<![\d.])(\d{1,2})[/.-](\d{1,2})(?![\d/.-])/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12 && Number(m[2]) >= 1 && Number(m[2]) <= 31) return 해붙이기(기준, Number(m[1]), Number(m[2]));
  m = t.match(/(\d{1,2})월\s*(초|중순|중|하순|말)/);
  if (m) {
    const 월 = Number(m[1]);
    const 일 = { 초: 10, 중: 20, 중순: 20, 하순: 28, 말: 28 }[m[2]];
    return 해붙이기(기준, 월, 일);
  }
  return null;
}

/** next 글에서 「발표 · 결과 · 통보」와 붙어 있는 날짜만 읽는다(접수 · 시상식 날짜를 발표일로 잡지 않게). */
function 다음글발표일(글, 기준) {
  const t = String(글 || '');
  const 날꼴 = '(\\d{1,2}월\\s*\\d{1,2}일|\\d{1,2}월\\s*(?:초|중순|중|하순|말)|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2})';
  const 낱말 = '(?:결과|발표|통보|연락|당선|선정)';
  const 앞 = new RegExp(`${낱말}[^.。\\n]{0,14}?${날꼴}`).exec(t);
  const 뒤 = new RegExp(`${날꼴}[^.。\\n]{0,10}?${낱말}`).exec(t);
  const 고른 = [앞, 뒤].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  return 고른 ? 글날짜(고른[1], 기준) : null;
}

/** 줄의 발표일. 모르면 null. */
function 발표일(o) {
  const 기준 = 날(o.date) || 날(o.verified_at) || '';
  if (o.result && 날(o.result.date)) return 날(o.result.date);
  if (o.next_event && 날(o.next_event.date) && /발표|결과|통보|연락|선정|당선|심사/.test(o.next_event.text || '')) return 날(o.next_event.date);
  if (o.result && o.result.text) {
    // 결과 글에도 접수 날짜가 섞이므로(「12월 중 결과 발표 예정. 11월 30일 접수 회신」) 발표 낱말 곁의 날짜를 먼저 본다.
    const d = 다음글발표일(o.result.text, 기준) || 글날짜(o.result.text, 기준);
    if (d) return d;
  }
  return 다음글발표일(o.next, 기준);
}

/** 어느 메일 계정으로 냈는지 글에서 짐작한다. 없으면 기본 두 계정이다. */
function 계정들(o) {
  const 글 = [o.state, o.next, o.evidence, o.owner].map(x => (typeof x === 'string' ? x : JSON.stringify(x || ''))).join(' ');
  const 찾은 = [...new Set((글.match(/unmet2\d|77yuhbs|77unmet|yuhobuilds|synk\.yuh|founder@synk\.im/g) || []))];
  return 찾은.length ? 찾은 : ['unmet23', '77yuhbs'];
}

function 줄요약(o, 오늘날, 까닭) {
  const h = o[칸] || {};
  const d = 발표일(o);
  return {
    id: o.id,
    이름: o.name,
    단계: o.stage,
    발표일: d,
    지난날: d ? 날차(d, 오늘날) : null,
    까닭,
    볼것: h.볼것 || (결과기다림(o) ? '발표 결과(주최 측 게시판의 수상 명단과 접수 계정 메일)' : '회신'),
    계정: 계정들(o),
    지난확인: h.마지막 || null,
    다음행동: String(o.next || '').slice(0, 400),
    결과글: o.result && o.result.text ? String(o.result.text).slice(0, 200) : null,
  };
}

/** 낸 뒤 결과를 기다리는 줄인가. 다섯 이름 밖의 단계(「제출 완료」, 빈 칸)는 상태 글이 낸 것으로 읽힐 때만 그렇다고 본다. */
function 결과기다림(o) {
  if (o.stage === '결과 기다림') return true;
  if (단계들.has(o.stage)) return false;
  return /(제출|접수|출품|응모)[^.\n]{0,6}(완료|마침|했다|함)|결과\s*(기다|대기)/.test(`${o.stage || ''} ${o.state || ''}`);
}

/** 오늘 볼 줄. 볼: 오늘 볼 줄, 밀린: 그 가운데 밀린 줄(한도 안), 밀린남음: 한도 밖에 남은 밀린 줄 수, 날짜모름: 발표일을 못 읽은 결과 기다림 줄 수. */
function 볼것(현황, 오늘날) {
  const 볼 = [];
  const 밀린후보 = [];
  let 날짜모름 = 0;
  for (const o of 현황.items || []) {
    const h = o[칸] || {};
    if (h.끝) continue;
    if (날(h.다음)) {
      if (h.다음 <= 오늘날) 볼.push(줄요약(o, 오늘날, h.다음 === 오늘날 ? '정한 확인일' : `정한 확인일(${h.다음})이 지남`));
      continue;
    }
    if (!결과기다림(o)) continue;
    const d = 발표일(o);
    if (!d) { 날짜모름 += 1; continue; }
    if (d > 오늘날) continue;
    const 지난 = 날차(d, 오늘날);
    if (지난 <= 창일 || h.마지막) {
      const 간격 = 지난 <= 3 ? 1 : 3;
      if (!h.마지막 || 날차(h.마지막, 오늘날) >= 간격) 볼.push(줄요약(o, 오늘날, `발표일 ${d}에서 ${지난}일 지남`));
      continue;
    }
    밀린후보.push(줄요약(o, 오늘날, `발표일 ${d}에서 ${지난}일 지남(이 도구가 아직 안 본 줄)`));
  }
  // 한 회차는 하루한도 줄까지만 본다(브라우저로 게시판과 메일을 보는 데 줄마다 몇 분씩 걸린다).
  // 정한 확인일 줄(회신 · 서류) → 발표가 가까운 줄 → 밀린 줄 차례다. 못 본 줄은 다음 날 그대로 다시 나온다.
  const 차례 = x => (x.까닭.startsWith('정한 확인일') ? -1 : x.지난날 ?? 0);
  볼.sort((a, b) => 차례(a) - 차례(b));
  밀린후보.sort((a, b) => (a.발표일 < b.발표일 ? 1 : a.발표일 > b.발표일 ? -1 : 0));
  const 오늘볼 = 볼.slice(0, 하루한도);
  const 밀린 = 밀린후보.slice(0, Math.min(밀린줄한도, 하루한도 - 오늘볼.length));
  return { 날짜: 오늘날, 볼: [...오늘볼, ...밀린], 밀린: 밀린.map(x => x.id), 다음날로: 볼.length - 오늘볼.length, 밀린남음: 밀린후보.length - 밀린.length, 날짜모름 };
}

/** 확인 결과 한 줄을 장부 항목에 적는다. 돌려줌: { 기록줄?, 알림줄? } */
function 결과적기(o, 줄, 오늘날) {
  const h = { ...(o[칸] || {}) };
  const 글 = String(줄.글 || '').trim();
  const 근거 = String(줄.근거 || '').trim();
  h.마지막 = 오늘날;
  if (근거) h.근거 = 근거;
  const 다음 = 날(줄.다음);
  const out = {};
  const 기다리던줄 = 결과기다림(o);
  if (기다리던줄) o.stage = '결과 기다림';
  switch (줄.결과) {
    case '선정':
      o.stage = '선정';
      o.state = `선정(${오늘날} 발표 확인)`;
      o.result = { date: 오늘날, text: 글 || '선정' };
      h.결과 = '선정';
      if (다음) { h.다음 = 다음; h.볼것 = 줄.볼것 || '선정 뒤 안내(서류 · 시상식 · 지원금)'; delete h.끝; } else { h.다음 = null; h.끝 = true; }
      out.알림 = true;
      break;
    case '안 됨':
      o.stage = '안 됨';
      o.state = `안 됨(${오늘날} 발표 확인)`;
      o.result = { date: 오늘날, text: 글 || '선정되지 않음' };
      o.next = '끝.';
      h.결과 = '안 됨';
      h.다음 = null;
      h.끝 = true;
      break;
    case '서류 요구':
      h.결과 = '서류 요구';
      h.요구 = 글;
      h.다음 = 다음 || 날더하기(오늘날, 1);
      h.볼것 = 줄.볼것 || h.볼것 || '서류 요구에 대한 유호님 회신 여부와 새 안내';
      delete h.끝;
      out.알림 = true;
      break;
    case '끝':
      h.결과 = '끝';
      h.다음 = null;
      h.끝 = true;
      if (글) o.next = 글;
      break;
    case '아직': {
      const d = 발표일(o);
      const 지난 = d ? 날차(d, 오늘날) : 0;
      if (기다리던줄 && d && 지난 >= 창일) {
        o.stage = '안 됨';
        o.state = `안 됨(통보 없음, ${오늘날} 자동 닫음)`;
        o.result = { date: 오늘날, text: `발표 예정일(${d})부터 ${지난}일 동안 개별 통보도 공개 명단도 없어 닫았다.${글 ? ` ${글}` : ''}` };
        o.next = '끝.';
        h.결과 = '안 됨(통보 없음)';
        h.다음 = null;
        h.끝 = true;
        break;
      }
      h.결과 = '아직';
      if (글) h.메모 = 글;
      h.다음 = 다음 || 날더하기(오늘날, Number.isInteger(h.간격) && h.간격 > 0 ? h.간격 : d && 지난 > 3 ? 3 : 1);
      if (줄.볼것) h.볼것 = 줄.볼것;
      break;
    }
    default:
      throw new Error(`${o.id}: 모르는 결과 「${줄.결과}」`);
  }
  o[칸] = h;
  o.verified_at = 오늘날;
  if (h.결과 !== '아직') out.기록줄 = `- ${오늘날} · ${o.name} · **${h.결과}**${글 ? ` — ${글}` : ''}${근거 ? ` · 근거: ${근거}` : ''}`;
  if (out.알림) {
    const 열쇠 = createHash('sha256').update(`${h.결과}\n${글}`).digest('hex').slice(0, 16);
    if (h.알린것 === 열쇠) out.알림 = false;
    else { h.알린것 = 열쇠; out.알림줄 = `· ${o.name}: ${h.결과}${글 ? ` — ${글}` : ''}`; }
  }
  return out;
}

/** md 끝의 기록 절에 새 줄을 맨 위로 얹는다. 절이 없으면 만든다. */
function md에기록(md, 줄들) {
  if (!줄들.length) return md;
  const 머리 = `${기록절}\n\n\`tools/공모발표확인.js\`가 매일 결과가 바뀐 줄만 위에서부터 적는다. 아직 결과가 없는 줄은 \`신청현황.json\`의 발표확인 칸에만 남는다.\n`;
  let 글 = md.endsWith('\n') ? md : `${md}\n`;
  let i = 글.indexOf(머리);
  if (i >= 0) i += 머리.length;
  else {
    const h = 글.indexOf(`${기록절}\n`);
    if (h < 0) { 글 += `\n${머리}`; i = 글.length; } else i = h + 기록절.length + 1;
  }
  return `${글.slice(0, i)}\n${줄들.join('\n')}\n${글.slice(i).replace(/^\n/, '')}`;
}

function 텔레그램보내기(글, 환경 = process.env) {
  if (환경.SYNK_TG_DRYRUN_DIR) {
    fs.mkdirSync(환경.SYNK_TG_DRYRUN_DIR, { recursive: true });
    const id = `dry-${Date.now()}`;
    fs.writeFileSync(path.join(환경.SYNK_TG_DRYRUN_DIR, `${id}.txt`), 글);
    return { ok: true, message_id: id, method: 'dryrun' };
  }
  return require('./lib/텔레그램보내기.js').보내기동기(텔레그램대상, 글, { silent: true, env: 환경, timeout: 60000 });
}

/** 기록 파일을 장부에 적는다. 장부는 쓰기 직전에 다시 읽어 그 사이 다른 회차가 고친 줄을 덮지 않는다. */
function 기록하기({ 보관함 = 기본보관함, 기록, 오늘날, 알림 = true, 환경 = process.env }) {
  const 줄들 = Array.isArray(기록 && 기록.줄) ? 기록.줄 : null;
  if (!줄들) throw new Error('기록 파일에 「줄」 배열이 없다');
  for (const 줄 of 줄들) if (!줄 || !줄.id || !결과들.has(줄.결과)) throw new Error(`기록 줄 형식: ${JSON.stringify(줄).slice(0, 200)}`);
  const jf = path.join(보관함, 장부JSON);
  const mf = path.join(보관함, 장부MD);
  const 현황 = 읽기JSON(jf);
  const 기록줄 = [];
  const 알림줄 = [];
  const 없음 = [];
  for (const 줄 of 줄들) {
    const o = (현황.items || []).find(x => x.id === 줄.id);
    if (!o) { 없음.push(줄.id); continue; }
    const r = 결과적기(o, 줄, 오늘날);
    if (r.기록줄) 기록줄.push(r.기록줄);
    if (r.알림줄) 알림줄.push(r.알림줄);
  }
  현황.updated = 오늘날;
  const out = { 적음: 줄들.length - 없음.length, 없음, 기록줄: 기록줄.length, 알림: null };
  let 보냄 = null;
  if (알림 && 알림줄.length) {
    const 글 = [`공모 발표 확인 (${오늘날.slice(5)})`, ...알림줄, '', '보관함 지원사업/신청현황.md 「매일 발표 확인 기록」에 적었습니다. 회신과 제출은 말씀 주시면 합니다.'].join('\n');
    보냄 = 텔레그램보내기(글, 환경);
    out.알림 = { 줄: 알림줄.length, ok: Boolean(보냄 && 보냄.ok), 방법: 보냄 && 보냄.method, 오류: 보냄 && !보냄.ok ? 보냄.error : undefined };
    if (!보냄 || !보냄.ok) {
      // 못 보낸 알림은 다음 회차가 다시 보내도록 알린것 표시를 지운다.
      for (const 줄 of 줄들) { const o = 현황.items.find(x => x.id === 줄.id); if (o && o[칸]) delete o[칸].알린것; }
    }
  }
  쓰기글(jf, `${JSON.stringify(현황, null, 2)}\n`);
  if (기록줄.length && fs.existsSync(mf)) 쓰기글(mf, md에기록(fs.readFileSync(mf, 'utf8'), 기록줄));
  return out;
}

function 인자읽기(argv) {
  const o = { json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--알림없이') o.알림없이 = true;
    else if (['--보관함', '--지금', '--작업', '--저장소', '--기록'].includes(a)) {
      if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`);
      o[a.slice(2)] = argv[(i += 1)];
    } else throw new Error(`모르는 인자 ${a}`);
  }
  if (o.지금 && !날(o.지금)) throw new Error('--지금은 YYYY-MM-DD');
  return o;
}

function 실행(argv, 환경 = process.env) {
  const o = 인자읽기(argv);
  const 보관함 = o.보관함 || 기본보관함;
  const 오늘날 = o.지금 ? 날(o.지금) : 오늘();
  if (o.기록) {
    const 기록 = 읽기JSON(o.기록);
    const r = 기록하기({ 보관함, 기록, 오늘날, 알림: !o.알림없이, 환경 });
    return { code: r.없음.length || (r.알림 && !r.알림.ok) ? 1 : 0, out: r };
  }
  const 현황 = 읽기JSON(path.join(보관함, 장부JSON));
  const r = 볼것(현황, 오늘날);
  if (o.작업) {
    const 까닭 = r.볼.length ? `볼 줄 ${r.볼.length}(밀린 줄 ${r.밀린.length} 포함)` : '오늘 볼 발표 · 회신 없음';
    const 판정 = r.볼.length
      ? { 판정: 'escalate', 완결: false, 작업: o.작업, 날짜: 오늘날, 까닭, 볼: r.볼.map(x => x.id) }
      : { 판정: 'l0_completed', 완결: true, 작업: o.작업, 날짜: 오늘날, 까닭, 밀린남음: r.밀린남음, 날짜모름: r.날짜모름 };
    return { code: r.볼.length ? 4 : 0, out: 판정 };
  }
  return { code: 0, out: r };
}

module.exports = { 오늘, 글날짜, 다음글발표일, 발표일, 볼것, 결과적기, md에기록, 기록하기, 실행, 창일, 밀린줄한도, 하루한도 };

if (require.main === module) {
  try {
    const { code, out } = 실행(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
    process.exitCode = code;
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exitCode = 2;
  }
}
