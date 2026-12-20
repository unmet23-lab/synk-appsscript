// 원장.json은 영업 보관함의 entries 또는 날짜별 수치 배열을 받는다.
// 문의.json은 CRM 내보내기 배열이나 { inquiries: [...] }. 본문은 출처 줄만 읽는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { 기본보관폴더 } from '../영업자동화/lib/원장.mjs';

export const 길들 = Object.freeze(['out-shift', 'out-list', 'dm-ig', 'dm-mn', 'bid', 'geo-kr', 'geo-en', 'sns-bio', 'radar']);
const 하루 = 86400000;
const 기본폴더 = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'marketing-scoreboard');
const 날짜이동 = (날, 일) => new Date(Date.parse(날) + 일 * 하루).toISOString().slice(0, 10);
function 날짜(값) {
  if (typeof 값 === 'string' && /^\d{4}-\d\d-\d\d$/.test(값)) {
    return Number.isFinite(Date.parse(값)) && 날짜이동(값, 0) === 값 ? 값 : null;
  }
  if (typeof 값 === 'string' && (!/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(값) || !날짜(값.slice(0, 10)))) return null;
  if (typeof 값 !== 'string' && typeof 값 !== 'number' && !(값 instanceof Date)) return null;
  if (typeof 값 === 'string' && !/(Z|[+-]\d\d:?\d\d)$/i.test(값)) 값 += '+09:00';
  const ms = 값 == null ? NaN : new Date(값).getTime();
  return Number.isFinite(ms) ? new Date(ms + 9 * 3600000).toISOString().slice(0, 10) : null;
}
function 기준날(값) {
  const 날 = 날짜(값);
  if (!날) throw new Error('기준 날짜를 확인하세요.');
  return 날;
}

// 자유 입력 대신 짧은 일련번호, 기존 LIST 해시, 레이더 발행일만 쓴다.
function 카드가능(play, card) {
  if (!길들.includes(play) || typeof card !== 'string') return false;
  if (/^(?:[a-z]|card-?)?\d{1,4}$/.test(card)) return true;
  if (play === 'out-list' && /^(?=.*[a-f])[a-f0-9]{8}$/.test(card)) return true;
  return play === 'radar' && /^20\d{6}$/.test(card) && !!날짜(card.replace(/^(....)(..)(..)$/, '$1-$2-$3'));
}

export function makePlayLink(baseUrl, { play, card, followup } = {}) {
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' || url.username || url.password || !카드가능(play, card) ||
      (followup != null && !['f1', 'f2'].includes(followup))) throw new Error('길과 카드 번호, 팔로업 또는 링크 형식을 확인하세요.');
  url.searchParams.set('from', [play, card, followup].filter(Boolean).join('-'));
  return url.href;
}

export function parsePlaySource(rawSourceOrMessage) {
  if (typeof rawSourceOrMessage !== 'string') return null;
  let raw = rawSourceOrMessage.trim();
  const 줄 = raw.split(/\r?\n/).filter(s => s.startsWith('들어온 곳:'));
  if (줄.length > 1) return null;
  if (줄.length) raw = 줄[0].replace(/^들어온 곳:\s*/, '').replace(/ · 화면 언어 (한국어|몽골어|영어)$/, '');
  if (raw.includes('?') || raw.startsWith('from=')) {
    const query = raw.split('#')[0].replace(/^[^?]*\?/, '');
    const 값들 = new URLSearchParams(query).getAll('from');
    if (값들.length !== 1) return null;
    raw = 값들[0];
  }
  const play = 길들.find(p => raw.startsWith(p + '-'));
  if (!play) return null;
  const followup = raw.match(/-(f[12])$/)?.[1] ?? null;
  const card = raw.slice(play.length + 1, followup ? -3 : undefined);
  return 카드가능(play, card) ? { play, card, followup } : null;
}

function 문의길(행) {
  for (const 값 of [행.registration?.source, 행.source, 행.from, 행.message, 행.url]) {
    const 길 = parsePlaySource(값)?.play;
    if (길) return 길;
  }
  return null;
}
const 유효시각 = (...값들) => 값들.find(값 => 날짜(값));
const 기록일 = 행 => 유효시각(행.날짜, 행.date, 행.createdAt, 행.created_at, 행.receivedAt, 행.at);
function 최신시각(값들) {
  let 최근 = null, 최근날 = '';
  for (const 값 of 값들) {
    const 날 = 날짜(값);
    if (!날 || 날 < 최근날) continue;
    if (날 === 최근날 && new Date(값) <= new Date(최근)) continue;
    최근 = 값;
    최근날 = 날;
  }
  return 최근;
}
function 수치(값) {
  if (typeof 값 === 'boolean') return Number(값);
  return Number.isSafeInteger(값) && 값 >= 0 ? 값 : null;
}
function* 원장행(입력) {
  if (Array.isArray(입력)) {
    for (const 항목 of 입력) yield* 원장행(항목);
  } else if (입력?.entries && typeof 입력.entries === 'object') {
    for (const [id, 행] of Object.entries(입력.entries)) yield { id, ...행 };
  } else if (입력 && typeof 입력 === 'object') yield 입력;
  else throw new Error('원장 형식을 확인하세요.');
}

const 유효단계 = new Set(['미팅', '만남', '견적 요청', '견적요청', '강사 등록 진행', '강사등록진행', '유효의뢰', '계약', 'qualified', 'won']);
export function 집계({ 원장들 = [], 문의들, 기간일수 = 7, 기준일 = Date.now() } = {}) {
  if (![7, 14].includes(기간일수)) throw new Error('일수는 7 또는 14입니다.');
  기준일 = 기준날(기준일);
  const 시작일 = 날짜이동(기준일, 1 - 기간일수);
  const 길별 = Object.fromEntries(길들.map(길 => [길, {
    보낸10건당유효의뢰: null, 보냄: null, 답장: null, 문의: 문의들 == null ? null : 0, 유효의뢰: null, 계약: null, 금액: null,
  }]));
  // 한 행에서 여러 수치의 날짜가 빠져도 누락 행은 한 번만 센다.
  let 날짜미상 = 0;
  function 세기(행, 문의) {
    const 표시 = 행.play ?? 행.길;
    const 길 = 문의길(행) ?? (문의 ? null : 표시 ?? parsePlaySource('out-' + String(행.id).toLowerCase())?.play);
    if (!길들.includes(길)) return;
    const 줄 = 길별[길];
    const 상태 = 행.status ?? 행.상태;
    const 때 = 기록일(행);
    let 날짜누락 = false;
    function 더하기(칸, 값, 때) {
      const 수 = 수치(값);
      if (수 === null) return;
      const 날 = 날짜(때);
      if (!날) { 날짜누락 = true; return; }
      if (날 >= 시작일 && 날 <= 기준일) 줄[칸] = (줄[칸] ?? 0) + 수;
    }
    const 발송들 = ['initial', 'followup1', 'followup2'].map(단계 => 행.sentStages?.[단계]?.at).filter(at => at != null);
    const 회신들 = (행.replyLog ?? []).map(r => 유효시각(r?.date, r?.at, r?.repliedAt, r));
    const 발송기록 = 최신시각([행.lastSentAt, ...발송들]);
    const 보낸때 = 유효시각(행.sentAt, 행.firstSentAt, 행.보낸날, 발송기록, 때);
    const 답한때 = 유효시각(행.repliedAt, 행.답장일, 최신시각(회신들), 발송기록, 때, 보낸때);
    if (문의) 더하기('문의', 1, 때);
    else {
      if (발송들.length) {
        for (const at of 발송들) 더하기('보냄', 1, at);
      } else {
        const 발송수 = 행.sent ?? 행.보냄 ?? (행.sentAt || 행.firstSentAt || 행.보낸날 || 행.lastSentAt || ['연락함', '보냄', 'sent'].includes(상태) ? 1 : null);
        더하기('보냄', 발송수, 보낸때);
      }
    }
    if (회신들.length) {
      for (const at of 회신들) 더하기('답장', 1, at);
    } else {
      // 초기 원장의 replyCount 기본값 0은 발송 뒤 동기화한 경우에만 측정값이다.
      const 마지막발송 = 발송기록 ?? 보낸때;
      const 확인됨 = 행.lastCheckedAt && 마지막발송 && Date.parse(행.lastCheckedAt) >= Date.parse(마지막발송);
      const 회신 = 행.replied ?? 행.답장 ?? (행.replyCount > 0 ? 행.replyCount :
        행.repliedAt || ['답 옴', '답장', 'replied'].includes(상태) ? 1 :
        상태 === '무응답' || (확인됨 && 행.replyCount === 0) ? 0 : null);
      더하기('답장', 회신, 회신 === 0 ? 마지막발송 : 답한때);
    }
    // 미분류 문의는 유효 0건으로 간주하지 않는다. 판정된 필드만 사용한다.
    const 계약 = 행.won ?? 행.계약 ?? (행.wonAt || ['계약', 'won'].includes(상태) ? 1 : null);
    const 분류 = 행.qualified ?? 행.유효의뢰;
    const 유효 = 유효단계.has(분류) ? 1 : 분류 ?? (행.qualifiedAt || 유효단계.has(상태) ? 1 : null);
    더하기('유효의뢰', 유효, 유효시각(행.qualifiedAt, 답한때, 행.wonAt));
    더하기('계약', 계약, 유효시각(행.wonAt, 답한때));
    더하기('금액', 행.revenue ?? 행.금액, 유효시각(행.revenueAt, 행.wonAt, 답한때));
    if (날짜누락) 날짜미상++;
  }
  for (const 행 of 원장행(원장들)) 세기(행, false);
  for (const 행 of 문의들 ?? []) 세기(행, true);
  for (const 줄 of Object.values(길별)) {
    if (줄.보냄 > 0 && 줄.답장 === 0 && 줄.유효의뢰 === null) 줄.유효의뢰 = 0;
    if (줄.보냄 > 0 && 줄.유효의뢰 !== null) 줄.보낸10건당유효의뢰 = Number((10 * 줄.유효의뢰 / 줄.보냄).toFixed(2));
  }
  return { 시작일, 기준일, 기간일수, 길별, 날짜미상 };
}

export function 기준선(문의들, 기준전 = '2026-12-14') {
  기준전 = 기준날(기준전);
  if (문의들 == null) return { 기준전, 문의수: null, 출처별: null };
  const 출처별 = {};
  let 문의수 = 0, 날짜누락 = false;
  for (const 행 of 문의들) {
    const 날 = 날짜(기록일(행));
    if (!날) { 날짜누락 = true; continue; }
    if (날 >= 기준전) continue;
    const 출처 = 행.registration?.source ?? 행.source;
    const 길 = 문의길(행) ?? (['direct', 'friend'].includes(출처) ? 출처 : '기타');
    출처별[길] = (출처별[길] ?? 0) + 1;
    문의수++;
  }
  if (날짜누락) throw new Error('기준선을 재려면 모든 문의에 날짜가 있어야 합니다.');
  return { 기준전, 문의수, 출처별 };
}

const 표시 = 값 => 값 ?? '안 잼';
function 성적줄(요약) {
  const 줄들 = 길들.map(길 => {
    const 줄 = 요약.길별[길];
    return 길 + '  ' + Object.values(줄).map(표시).join(' / ');
  });
  if (요약.날짜미상) 줄들.push('날짜 미상 ' + 요약.날짜미상 + '행');
  return 줄들.join('\n');
}
const 머리 = '10건당 유효 의뢰 / 보냄 / 답장 / 문의 / 유효 의뢰 / 계약 / 금액(원)';
export function 배분메모짓기(요약, { 기준일 = 요약.기준일 } = {}) {
  const 후보 = 길들.filter(길 => 요약.길별[길].보냄 >= 10 && 요약.길별[길].보낸10건당유효의뢰 != null);
  const 최고 = Math.max(...후보.map(길 => 요약.길별[길].보낸10건당유효의뢰));
  const 분류 = { '더 실을 길': [], '줄일 길': [], '표본 부족': [] };
  for (const 길 of 길들) {
    const { 보냄, 유효의뢰, 보낸10건당유효의뢰: 비율 } = 요약.길별[길];
    const 묶음 = !후보.includes(길) ? '표본 부족' : 비율 === 최고 && 비율 > 0 ? '더 실을 길' : '줄일 길';
    분류[묶음].push('- ' + 길 + '  10건당 ' + 표시(비율) + ', 보냄 ' + 표시(보냄) + ', 유효 의뢰 ' + 표시(유효의뢰));
  }
  return ['# 2주 마케팅 배분 메모  ' + 기준날(기준일), '',
    '보낸 수가 10건 이상인 길에서 10건당 유효 의뢰가 가장 많은 길에 더 싣습니다. 0건이거나 최고치보다 낮으면 줄입니다.',
    '보낸 수가 10건 미만이거나 재지 않은 길은 더 모은 뒤 판단합니다.',
    ...Object.entries(분류).flatMap(([제목, 줄들]) => ['', '## ' + 제목, ...(줄들.length ? 줄들 : ['- 없음'])]), ''].join('\n');
}

function 읽기(파일, 선택 = false, 기본입력 = false) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) {
    if (선택 && e.code === 'ENOENT') return undefined;
    if (기본입력 && ['EPERM', 'EACCES'].includes(e.code)) {
      console.error('기본 보관함의 ' + path.basename(파일) + ' 읽기 권한이 없어 해당 자료는 안 잼으로 둡니다.');
      return undefined;
    }
    throw new Error('입력 JSON을 읽지 못했습니다.');
  }
}
function 자료({ 보관폴더, 문의파일 = process.env.SYNK_MARKETING_INQUIRIES, 원장포함 = true }) {
  const 폴더 = 보관폴더 ?? 기본보관폴더();
  const 원장들 = 원장포함 ? 읽기(path.join(폴더, '원장.json'), true, !보관폴더) : undefined;
  let 입력;
  try { 입력 = 읽기(문의파일 || path.join(폴더, '문의.json'), !문의파일, !보관폴더 && !문의파일); }
  catch (e) {
    if (!원장포함) throw e;
    console.error('문의 파일을 읽지 못해 문의 수는 안 잼으로 둡니다.');
  }
  const 문의들 = Array.isArray(입력) ? 입력 : 입력?.inquiries ?? 입력?.items ?? 입력?.문의들;
  if (입력 !== undefined && !Array.isArray(문의들)) throw new Error('문의 목록 형식을 확인하세요.');
  return { 원장들, 문의들 };
}
function 쓰기파일(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = 파일 + '.' + process.pid + '.tmp';
  fs.writeFileSync(임시, 글, { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(임시, 파일); } finally { fs.rmSync(임시, { force: true }); }
}
const 메모경로 = (폴더, 날) => path.join(폴더, '배분메모-' + 날 + '.md');

export function 아침점검용({ 지금 = Date.now(), 보관폴더, 문의파일, 상태파일 = path.join(기본폴더(), '상태.json'), 쓰기 = false } = {}) {
  const 오늘 = 기준날(지금);
  if (new Date(오늘).getUTCDay() !== 1) return [];
  const 입력 = 자료({ 보관폴더, 문의파일 });
  const 기준일 = 날짜이동(오늘, -1); // 오늘 진행 중인 수치는 빼고 지난 월~일만 보고한다.
  const 주간 = 집계({ ...입력, 기준일 });
  if (쓰기) {
    const 마지막 = 날짜(읽기(상태파일, true)?.마지막메모);
    if (!마지막 || 날짜이동(마지막, 14) <= 오늘) {
      const 메모 = 배분메모짓기(집계({ ...입력, 기간일수: 14, 기준일 }));
      쓰기파일(메모경로(path.dirname(상태파일), 기준일), 메모);
      쓰기파일(상태파일, JSON.stringify({ 마지막메모: 오늘 }) + '\n');
    }
  }
  return [{ id: 'marketing-play-scoreboard', kind: 'marketing_scoreboard', needs_attention: true, notify: true,
    title: '마케팅 길별 성적표 (' + 주간.시작일 + ' ~ ' + 기준일 + ')',
    detail: 머리 + '\n' + 성적줄(주간) }];
}

function main(args) {
  const 문자 = { type: 'string' }, 깃발 = { type: 'boolean' };
  const { positionals: [명령, 주소, ...남음], values: o } = parseArgs({ args, allowPositionals: true, options: {
    길: 문자, 카드: 문자, 팔로업: 문자, 보관폴더: 문자, 문의파일: 문자, 일수: 문자, 기준일: 문자, 기준전: 문자,
    출력: 문자, 실행: 깃발, 미리보기: 깃발, json: 깃발,
  } });
  if (남음.length || (주소 && 명령 !== '링크') || (o.실행 && o.미리보기)) throw new Error('실행 옵션을 확인하세요.');
  if (명령 === '링크') {
    const 링크 = makePlayLink(주소, { play: o.길, card: o.카드, followup: o.팔로업 });
    return o.json ? JSON.stringify({ 링크 }) : 링크;
  }
  if (!['요약', '기준선', '배분메모'].includes(명령)) throw new Error('요약, 링크, 기준선, 배분메모 중 하나를 선택하세요.');
  const 입력 = 자료({ ...o, 원장포함: 명령 !== '기준선' });
  if (명령 === '기준선') {
    const 결과 = 기준선(입력.문의들, o.기준전);
    const json = JSON.stringify(결과, null, 2);
    if (o.출력 && !o.미리보기) 쓰기파일(o.출력, json + '\n');
    return o.json ? json : 결과.기준전 + ' 전 문의 수 ' + 표시(결과.문의수) + '\n' + JSON.stringify(표시(결과.출처별));
  }
  const 요약 = 집계({ ...입력, 기준일: o.기준일, 기간일수: 명령 === '배분메모' ? 14 : Number(o.일수 ?? 7) });
  if (명령 === '요약') return o.json ? JSON.stringify(요약, null, 2) : 머리 + '\n' + 성적줄(요약);
  const 메모 = 배분메모짓기(요약);
  if (o.실행) 쓰기파일(o.출력 || 메모경로(기본폴더(), 요약.기준일), 메모);
  return o.json ? JSON.stringify({ ...요약, 메모, 저장: !!o.실행 }, null, 2) : 메모;
}
if (import.meta.main) {
  try { console.log(main(process.argv.slice(2))); }
  catch { console.error('성적표 입력을 확인하세요. 길, 카드, 날짜 또는 자료 형식이 맞지 않습니다.'); process.exitCode = 1; }
}
