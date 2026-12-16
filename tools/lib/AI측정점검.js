'use strict';
/* AI측정점검 — 아침 점검이 부르는 순수 판정(2026-12-16). 서버 주간 작업 site-visits-ai(월 04:15 KST)가 잰 AI 인용 측정이
 * 방문 요약(%LOCALAPPDATA%\synk\site-visits\summary.json의 AI 칸, 「SYNK 서버 자동화 받기」가 가져온다)에 제대로 남았는지 보고,
 * 알릴 문제가 있을 때만 한 줄씩 돌려준다(아침 점검 무음 원칙).
 *
 *   const { AI측정점검 } = require('./lib/AI측정점검.js');
 *   AI측정점검({ 경로, 지금, 최대경과일 = 8, 막힘알림일 = 1 }) → { 상태: '미실행' | '정상' | '문제' | '깨짐', 문제: [글…], 회차날 }
 *
 * 12-14 회차에서 Claude 열쇠가 모두 소진돼 Claude가 한 문항도 답하지 못했는데, 한쪽 서비스만 막힌 회차는 서버 작업이 성공으로
 * 끝나 아무도 몰랐다. 그래서 회차 안에서 답을 하나도 받지 못했거나 중간에 멈춘 서비스와, 회차가 최대경과일보다 오래 없는 것을 문제로 본다.
 * 막힌 서비스는 다음 회차가 다시 재므로, 회차 날과 이튿날(막힘알림일) 아침에만 알리고 일주일 내내 되풀이하지 않는다.
 * 요약 파일이 아직 없으면(받기 전) 미실행 · 문제 없음. 읽거나 풀지 못하면 깨짐 한 줄.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 기본경로 = () => process.env.SYNK_SITE_VISITS_SUMMARY
  || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'site-visits', 'summary.json');

/** 멈춤 까닭에서 키 이름 목록 같은 긴 꼬리를 줄여 한 줄에 들어가게 한다. */
function 까닭줄이기(글) {
  const s = String(글 || '').replace(/\s+/g, ' ').trim();
  const 키없음 = /쓸 수 있는 키가 없다/.test(s);
  if (키없음) return 'Claude API 무료 크레딧 키가 모두 소진';
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
}

function AI측정점검({ 경로 = 기본경로(), 지금 = Date.now(), 최대경과일 = 8, 막힘알림일 = 1 } = {}) {
  let 글;
  try { 글 = fs.readFileSync(경로, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return { 상태: '미실행', 문제: [] };
    return { 상태: '깨짐', 문제: [`AI 인용 측정 요약을 읽지 못했습니다(${e?.code || '오류'})`] };
  }
  let v;
  try { v = JSON.parse(글.replace(/^\uFEFF/, '')); } catch { return { 상태: '깨짐', 문제: ['AI 인용 측정 요약 파일이 깨져 있습니다'] }; }
  const ai = v && typeof v === 'object' ? v.AI : null;
  if (!ai || typeof ai !== 'object') return { 상태: '깨짐', 문제: ['방문 요약에 AI 인용 측정 칸이 없습니다'] };
  if (!ai.회차날) return { 상태: '미실행', 문제: [] };
  const 문제 = [];
  const 지금ms = typeof 지금 === 'number' ? 지금 : Date.parse(지금);
  const 날ms = Date.parse(`${ai.회차날}T00:00:00+09:00`);
  if (!Number.isFinite(날ms)) return { 상태: '깨짐', 문제: ['AI 인용 측정 마지막 회차 날짜를 알 수 없습니다'], 회차날: ai.회차날 };
  const 일 = Math.floor((지금ms - 날ms) / 86_400_000);
  if (일 > 최대경과일) 문제.push(`AI 인용 측정이 ${일}일째 없습니다(마지막 회차 ${ai.회차날})`);
  const 멈춤 = ai.멈춤 && typeof ai.멈춤 === 'object' ? ai.멈춤 : {};
  const 알릴날 = 일 >= 0 && 일 <= 막힘알림일;
  const 서비스들 = (Array.isArray(ai.서비스) ? ai.서비스 : []).filter((s) => s && s.이름);
  for (const s of 알릴날 ? 서비스들 : []) {
    const 물음 = (Number(s.일반질문) || 0) + (Number(s.브랜드질문) || 0);
    const 답 = (Number(s.답받음) || 0) + (Number(s.브랜드답받음) || 0);
    if (답 > 0 && !멈춤[s.이름]) continue;
    const 까닭 = 멈춤[s.이름] ? `: ${까닭줄이기(멈춤[s.이름])}` : '';
    문제.push(답 > 0
      ? `AI 인용 측정 ${ai.회차날} 회차에서 ${s.이름}가 중간에 멈췄습니다(답 ${답}/${물음}${까닭})`
      : `AI 인용 측정 ${ai.회차날} 회차에서 ${s.이름}가 한 문항도 답하지 못했습니다${까닭 ? `(${까닭.slice(2)})` : ''}`);
  }
  // 서비스 칸에는 없고 멈춤에만 남은 서비스
  for (const 이름 of 알릴날 ? Object.keys(멈춤) : []) {
    if (멈춤[이름] && !서비스들.some((s) => s.이름 === 이름)) 문제.push(`AI 인용 측정 ${ai.회차날} 회차에서 ${이름}가 막혔습니다(${까닭줄이기(멈춤[이름])})`);
  }
  return { 상태: 문제.length ? '문제' : '정상', 문제, 회차날: ai.회차날 };
}

module.exports = { AI측정점검, 기본경로 };
