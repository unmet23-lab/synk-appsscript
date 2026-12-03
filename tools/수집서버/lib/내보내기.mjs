// 내보내기(설계 6-11): PC가 받아 갈 파일을 지금 읽는 곳의 꼴 그대로 exports/에 둔다. PC 받기는 새 파일만 읽어 간다.
//  - 공모: exports/contest/report-<YYYYMMDD-HHmm>-server-<누가>.json(synk-grok-contests-v1, tools/수집/공모찾기.js 보고서로와 같은 꼴)
//  - PATH · 콘텐츠: exports/<칸>/<날짜>/서버_<일 id>-<HHmm>.md(함께 도는 동안 이름 앞에 서버_를 붙여 PC 결과를 덮지 않는다)
// 내보내기는 90일 보관한다. 남의 재료는 담지 않는다: 보고서 글, 원본 링크, 300자 안의 근거 인용만.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { 원자쓰기, 폴더, 서울날, 서울때, 회차표, 누가이름, 하루 } from './바탕.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

/** 보고서를 낸 AI 이름(공모 지도의 finder 꼴: 소문자 영문). GPT 수집은 PC Sol 찾기와 같은 모델이라 sol이다. */
export const 찾은이 = Object.freeze({ gpt: 'sol', grok: 'grok', gemini: 'gemini' });
const 글 = (v, n = 220) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, n) : '');
const 사실 = (card, 이름) => card.facts?.find((f) => f.name === 이름) || null;
const 칸 = (f) => ({ url: 글(f?.sourceUrl, 600), quote: 글(f?.quote, 240) });

/** 공모전만 지도로 간다(정부 지원사업 · 입찰 · 액셀러레이터 · 크레딧은 워크스페이스에만). 갈래가 없으면 공모전으로 본다.
 *  「정부 지원사업 공모」처럼 공모라는 말이 함께 붙어도 워크스페이스 전용 갈래면 먼저 뺀다. */
const 지도밖갈래 = /지원\s*사업|지원금|입찰|용역|액셀러레이터|엑셀러레이터|크레딧|accelerator|credit|grant|tender/i;
export const 공모전인가 = (card) => {
  const 갈래 = 사실(card, '갈래')?.value || '';
  return !갈래 || (!지도밖갈래.test(갈래) && /공모|대회|영화제|contest|competition|award|festival/i.test(갈래));
};

/** 원문 하나(공모) → synk-grok-contests-v1 보고서. */
export function 공모보고서(raw) {
  const slot = Date.parse(raw.slot);
  const finder = 찾은이[raw.who];
  const items = [];
  for (const card of raw.cards || []) {
    if (items.length >= 100 || !공모전인가(card)) continue;
    const 공식 = 그록.주소(card.officialUrl || ''), 찾음 = 그록.주소(card.url || '');
    const title = 글(card.title);
    if (!title || (!공식 && !찾음)) continue;
    const 마감 = 사실(card, '마감'), ai = 사실(card, 'AI 조항'), 제출 = 사실(card, '제출물'), 영상 = 사실(card, '영상');
    const date = 그록.날짜(card.deadline || '');
    const kst = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\+09:00$/.test(마감?.value || '') ? 그록.한국마감(마감.value, date) : '';
    const 영상값 = 글(영상?.value || '', 20);
    items.push({
      title, organizer: 글(card.organizer || ''), edition: 글(card.round || '', 80), noticeId: 글(사실(card, '공고번호')?.value || '', 80),
      video: /^(예|네|yes|true|영상)/i.test(영상값) ? true : /^(아니|no|false)/i.test(영상값) ? false : null,
      discoveryUrl: 찾음 || 공식, officialUrl: 공식,
      ai: { status: ['allowed', 'conditional', 'prohibited', 'unconfirmed'].includes(card.aiClause) ? card.aiClause : 'unconfirmed', ...칸(ai) },
      deadline: { date, kst, ...칸(마감) },
      deliverables: { items: (제출?.value || '').split(/[,·;/]|\s및\s/).map((x) => 글(x, 180)).filter(Boolean).slice(0, 8), ...칸(제출) },
      rights: 글(사실(card, '권리')?.value || '', 300),
    });
  }
  const 첫줄들 = String(raw.text || '').split(/\r?\n/).map((x) => 글(x, 200)).filter(Boolean).slice(0, 40);
  return {
    schema: 'synk-grok-contests-v1',
    reportId: `${서울날(slot)}_${서울때(slot).replace(':', '')}-${finder}`,
    finder,
    reports: 첫줄들.length ? 첫줄들 : [`수집 서버 ${raw.job} ${서울날(slot)} ${서울때(slot)}`],
    // 공모 지도는 회차 시각이 같은 보고서를 importedAt으로 줄 세운다(grok-contests.cjs 보고서읽기). PC 받기는 이 본문을 그대로
    // report-<sha256>.json으로 두므로 여기서 채운다. 같은 원문은 늘 같은 값(끝난 시각, 없으면 회차)이라 다시 내보내도 본문 해시가 같다.
    importedAt: new Date(Number.isFinite(Date.parse(raw.finishedAt || '')) ? Date.parse(raw.finishedAt) : Number.isFinite(slot) ? slot : 0).toISOString(),
    items,
  };
}

/** 원문 하나 → 사람이 읽는 md(PATH · 콘텐츠 원천이 받아 간다). */
export function 보고서md(raw) {
  const slot = Date.parse(raw.slot);
  const 줄 = [
    `# 서버 수집 ${raw.job} ${서울날(slot)} ${서울때(slot)}`,
    '',
    `- 누가: ${누가이름[raw.who] || raw.who}${raw.model ? ` (${raw.model})` : ''}`,
    `- 회차: ${서울날(slot)} ${서울때(slot)}(한국 시각), 끝 ${raw.finishedAt || '모름'}`,
    `- 결과: ${raw.status}${raw.code ? ` (${raw.code})` : ''}, 카드 ${raw.cards?.length || 0}장, 가린 개인정보 꼴 ${raw.redacted || 0}곳`,
    '',
    '## 보고',
    '',
    raw.text || '(보고 글 없음)',
    '',
    '## 카드',
  ];
  (raw.cards || []).forEach((c, i) => {
    줄.push('', `### ${i + 1}. ${c.title}`);
    if (c.officialUrl) 줄.push(`- 공식 원문: ${c.officialUrl}`);
    if (c.url && c.url !== c.officialUrl) 줄.push(`- 찾은 곳: ${c.url}`);
    if (c.organizer) 줄.push(`- 주최 · 기관 · 브랜드: ${c.organizer}`);
    if (c.round) 줄.push(`- 회차: ${c.round}`);
    if (c.deadline) 줄.push(`- 마감: ${c.deadline}`);
    if (c.eligibility) 줄.push(`- 대상 · 자격: ${c.eligibility}`);
    if (c.summary) 줄.push(`- 요약: ${c.summary.replace(/\s*\n\s*/g, ' ')}`);
    for (const f of c.facts || []) 줄.push(`- ${f.name}: ${f.value ?? '확인 못 함'}${f.sourceUrl ? ` — ${f.sourceUrl}` : ''}${f.quote ? ` 「${f.quote}」` : ''}`);
    if (c.whyUs) 줄.push(`- 우리에게: ${c.whyUs.replace(/\s*\n\s*/g, ' ')}`);
  });
  return 줄.join('\n') + '\n';
}

/** 원문 하나를 그 일의 꼴로 내보낸다 → 쓴 파일 경로(없으면 null). 같은 회차를 다시 받으면 뒤에 -2, -3을 붙인다. */
export function 내보내기(뿌리, raw, job) {
  if (!job || job.export === 'none' || raw.status === 'failed') return null;
  const slot = Date.parse(raw.slot);
  const 시분 = 서울때(slot).replace(':', '');
  let dir, name, body;
  if (job.export === 'contest-report') {
    dir = path.join(뿌리, 'exports', 'contest');
    name = `report-${회차표(slot).replace('T', '-')}-server-${찾은이[raw.who]}`;
    body = JSON.stringify(공모보고서(raw), null, 2) + '\n';
    name += '.json';
  } else {
    dir = path.join(뿌리, 'exports', job.section, 서울날(slot));
    name = `서버_${job.id}-${시분}.md`;
    body = 보고서md(raw);
  }
  폴더(dir);
  let file = path.join(dir, name);
  for (let n = 2; fs.existsSync(file); n += 1) file = path.join(dir, name.replace(/(\.\w+)$/, `-${n}$1`));
  원자쓰기(file, body);
  return file;
}

/** 90일 지난 내보내기를 지운다. */
export function 내보내기정리(뿌리, now, 보관일 = 90) {
  const 기준 = now - 보관일 * 하루;
  const 걷기 = (dir) => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { 걷기(p); try { if (!fs.readdirSync(p).length) fs.rmdirSync(p); } catch { /* 남김 */ } }
      else if (e.isFile()) { try { if (fs.statSync(p).mtimeMs < 기준) fs.rmSync(p, { force: true }); } catch { /* 남김 */ } }
    }
  };
  걷기(path.join(뿌리, 'exports'));
}
