#!/usr/bin/env node
// 고객 사례 — 공개에 동의한 고객 후기와 전후 숫자를 synk.im/cases/ 쪽으로 짓는다(2026-12-14, 유호님 「응, 2번 해」).
// 후기는 이미 두 곳에서 모인다: PULSE 고객 앱(수령 확인 직후 세 문항과 공개 범위, 직원 마감 카드의 「후기 초안」)과
// SHIFT 출강 도구(tools/shift-ops report의 「공개후기_*.md」). 이 도구는 그 초안을 사례 파일(JSON)로 옮기고,
// 사람이 개인정보와 원문을 확인한 파일만 가이드 쪽과 같은 틀(머리, 메뉴, 꼬리, 표)로 짓는다. 새 CSS는 없다.
// 사례 파일 원본은 공개 저장소 밖(SYNK-보관함/고객사례/)에 둔다. 공개 동의를 받은 글만 쪽이 되어 저장소에 들어온다.
//
//   node tools/고객사례.mjs 가져오기 pulse <후기 초안.txt> --id <영문-쪽-이름> [--날짜 YYYY-MM-DD] [--out <사례.json>]
//   node tools/고객사례.mjs 가져오기 shift <공개후기_….md> --id <영문-쪽-이름> --고객 "<업종과 규모>" [--out <사례.json>]
//   node tools/고객사례.mjs 점검 <사례 폴더 또는 파일…>
//   node tools/고객사례.mjs 짓기 <사례 폴더> [--out <공개 폴더>] [--목록] [--시험] [--내림]
//   node tools/고객사례.mjs 내리기 [--out <공개 폴더>]   사례가 0건이 되면 /cases/ 전체를 내린다
//     --out 기본은 experiences/synk-home-v2/public. 가상 예시는 --시험이고 --out이 공개 폴더가 아닐 때만 짓는다.
//     --목록이면 sitemap.xml, llms.txt, site-visit-scope.json에 새 쪽을 한 번씩만 더한다.
//     사례 폴더는 바로 아래 *.json과 하위 폴더의 사례.json을 읽는다. 공개일이 빈 사례는 공개하지 않는다.
//     예전에 지었는데 이번에 빠진 사례(동의 철회, 공개일 비움)가 있으면 아무것도 바꾸지 않고 멈춘다. 내리려는 것이 맞으면 --내림 --목록으로
//     다시 짓는다. 내린 쪽은 지우지 않고 고객 내용이 없는 넘김 쪽(noindex, 방문 측정 제외)으로 바꾼다. 공개 도구는 지운 파일을 라이브에서
//     지우지 않지만 바뀐 파일은 올리므로, 평소처럼 공개만 해도 라이브의 후기가 내려간다. 방문 측정은 retiredMeasured로 옮겨 기록을 지킨다.
// 문구는 docs/마케팅/고객사례/화면문구.json(카본 작성, 네온 검수)에서 읽는다. 허브 소개의 {팀목록}은 실제로 실린 사례의 팀만 채운다.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = path.join(ROOT, 'experiences/synk-home-v2/public');
export const COPY_FILE = path.join(ROOT, 'docs/마케팅/고객사례/화면문구.json');
const SHELL_PAGE = 'guides/ai-video-ad-cost/index.html';
const SITE = 'https://synk.im';

// 부서 이름표는 최신 조직 정본(docs/오리진/조직과_홈페이지_20261213.md)과 홈페이지 부서 설명을 따른다.
export const TEAMS = Object.freeze({
  PULSE: { kick: 'PULSE', hub: '광고 제작(PULSE)', service: '광고 제작 PULSE', serviceUrl: '/studio/', tool: '60초 광고 견적 진단', toolUrl: '/studio/fit/', guide: 'AI 모델 광고 비용과 제작 절차', guideUrl: '/guides/ai-video-ad-cost/', og: '/assets/v13/og/studio-ko.jpg' },
  ACADEMY: { kick: 'ACADEMY', hub: 'AI 실무 교육(ACADEMY)', service: 'AI 실무 교육 ACADEMY', serviceUrl: '/ai/', tool: '내 업무 3분 웹 실습', toolUrl: '/shift/ai-one-task/', guide: '기업과 기관 AI 실무 출강', guideUrl: '/guides/company-ai-training/', og: '/assets/v13/og/ai-one-task.jpg' },
  LIFE: { kick: 'LIFE', hub: '한국 유학과 어학 준비(LIFE)', service: '한국 유학과 어학 준비 LIFE', serviceUrl: '/korean/', tool: '오늘의 관용구 세 문제', toolUrl: '/korean/idioms/', guide: 'TOPIK 4급 공부 순서와 드라마 회화', guideUrl: '/guides/topik-4-study-roadmap/', og: '/assets/v13/og/korean-idioms.jpg' },
  PRODUCTS: { kick: 'PRODUCTS', hub: '1인 사업자 PC 앱 솔리오(PRODUCTS)', service: '1인 사업자 PC 앱 솔리오', serviceUrl: '/shift/solio/', tool: '내 업무 3분 웹 실습', toolUrl: '/shift/ai-one-task/', guide: '1인 사업자 AI 업무 자동화', guideUrl: '/guides/solo-ai-automation/', og: '/assets/v13/og/shift-ko.jpg' },
});
export const CONSENTS = Object.freeze({ anonymous: '업종과 익명 공개', named: '브랜드명 공개' });
// 강의 후기는 기관 공개와 별개로 수강생마다 익명과 실명 공개를 따로 고른다(고객의말[].공개범위).
export const PERSON_CONSENTS = Object.freeze({ anonymous: '직무만 밝히는 익명 공개', named: '이름과 직무 공개', mixed: '답한 분마다 익명 또는 이름 공개' });
export function 동의표기(c) {
  const 각자 = [...new Set((c.고객의말 || []).map((p) => p.공개범위).filter(Boolean))];
  if (!각자.length) return CONSENTS[c.공개범위];
  return 각자.length === 1 ? PERSON_CONSENTS[각자[0]] : PERSON_CONSENTS.mixed;
}

// 우리가 쓰는 글(제목, 요약, 한 일, 고객 설명)에만 적용한다. 고객이 남긴 말은 받은 그대로 옮긴다.
const BANNED_MARKS = /[·—–!]/;
const BANNED_WORDS = ['혁신', '압도적', '최고', '완벽', '게임 체인저', '단 하나의'];
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
// 출강 도구 mdText의 역: 마크다운 특수문자 앞 역슬래시를 풀고 &lt; &gt;를 꺾쇠로 되돌린다(받은 문장 그대로).
const md풀기 = (s) => String(s).replace(/\\([\\`*_{}\[\]()#+\-.!|>])/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const hasBatchim = (ch) => { const c = ch.charCodeAt(0) - 0xac00; return c >= 0 && c <= 11171 && c % 28 !== 0; };
// 화면 글에는 가운뎃점을 쓰지 않는다. 「이름 · 직무」처럼 띄운 것은 쉼표로, 「화장품·뷰티」 같은 붙은 업종 이름표는 「화장품과 뷰티」로 푼다.
export const 가운뎃점풀기 = (s) => String(s).replace(/\s+·\s+/g, ', ').replace(/·/g, (m, off, all) => {
  const prev = all.slice(0, off).trim().slice(-1);
  return /[가-힣]/.test(prev) ? (hasBatchim(prev) ? '과 ' : '와 ') : ', ';
});
const ko날짜 = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${y}년 ${m}월 ${dd}일`; };

// ── 가져오기 ──────────────────────────────────────────────

export function pulse초안읽기(text, { id, 날짜 } = {}) {
  const lines = String(text).replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const head = /^\[(.+?) 후기 초안\]$/.exec(lines[0] || '');
  if (!head) throw new Error('PULSE 후기 초안의 첫 줄(「[… 후기 초안]」)이 아닙니다. 직원 마감 카드에서 복사한 글을 그대로 주세요.');
  // 고객이 답에 줄을 바꿔 썼으면 다음 라벨이나 ※ 안내 줄 전까지 이어 읽는다(원문을 자르지 않는다).
  const LABELS = ['처음 걱정', '도움이 된 점', '달라진 점', '공개 동의'];
  const 칸 = {};
  let 지금 = null;
  for (const l of lines.slice(1)) {
    const k = LABELS.find((x) => l.startsWith(x + ':'));
    if (k) { 지금 = k; 칸[k] = l.slice(k.length + 1).trim(); continue; }
    // ※ 안내 줄은 공개 동의 줄 뒤에만 붙는다. 고객의 답 안에 ※로 시작하는 줄이 있으면 답으로 읽는다.
    if (l.startsWith('※') && 칸['공개 동의'] !== undefined) { 지금 = null; continue; }
    if (지금 && 지금 !== '공개 동의') 칸[지금] = 칸[지금] ? `${칸[지금]}\n${l}` : l;
  }
  const pick = (k) => (칸[k] || '').trim();
  const consentLine = pick('공개 동의');
  const consent = /브랜드명/.test(consentLine) ? 'named' : /익명/.test(consentLine) ? 'anonymous' : null;
  if (!consent) throw new Error('공개 동의 줄을 읽지 못했거나 비공개 후기입니다. 비공개 후기는 사례로 만들지 않습니다.');
  const agreed = (/\((\d{4}-\d{2}-\d{2})\)/.exec(consentLine) || [])[1] || '';
  const who = 가운뎃점풀기(head[1]);
  const 이름 = who.replace(/\s*고객님$/, '');
  const 답 = [['처음 걱정', pick('처음 걱정')], ['도움이 된 점', pick('도움이 된 점')], ['달라진 점', pick('달라진 점')]]
    .filter(([, a]) => a).map(([질문, a]) => ({ 질문, 답: a }));
  const 고객 = consent === 'named' ? (이름 || who) : (이름 ? `${이름} 업종 고객` : '익명 고객');
  return 빈사례({ id, 팀: 'PULSE', 공개범위: consent, 고객, 날짜: 날짜 || agreed, 공개동의일: agreed, 고객의말: [{ 누구: who, 답 }] });
}

export function shift후기묶음읽기(md, { id, 고객 } = {}) {
  const text = String(md).replace(/\r/g, '');
  if (/가상 예시/.test(text.split('\n').slice(0, 3).join('\n'))) throw new Error('가상 예시 후기 묶음은 사례로 만들지 않습니다.');
  const date = (/^- 강의일: (\d{4}-\d{2}-\d{2})/m.exec(text) || [])[1] || '';
  const blocks = text.split(/^## \d+\. /m).slice(1);
  const 고객의말 = blocks.map((b) => {
    const [first, ...rest] = b.split('\n');
    const label = md풀기(first.trim());
    const anon = / \(익명\)$/.exec(label);
    const 누구 = anon ? `${가운뎃점풀기(label.slice(0, anon.index).trim())} 수강생` : 가운뎃점풀기(label);
    // 답에 줄바꿈이 있으면 다음 라벨 줄이나 묶음 끝(---) 전까지 이어 읽는다(원문을 자르지 않는다).
    const KEYS = ['처음 걱정', '직접 만든 결과물', '가장 도움이 된 진행'];
    const 칸 = {};
    let 지금 = null;
    for (const x of rest) {
      if (x.trim() === '---') break;
      const k = KEYS.find((kk) => x.startsWith(`- ${kk}: `));
      if (k) { 지금 = k; 칸[k] = x.slice(k.length + 4); continue; }
      if (지금) 칸[지금] += '\n' + x;
    }
    const 답 = KEYS.map((k) => [k, (칸[k] || '').trim()]).filter(([, a]) => a)
      .map(([질문, a]) => ({ 질문, 답: md풀기(a.split('\n').map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n')) }));
    return { 누구, 공개범위: anon ? 'anonymous' : 'named', 답 };
  }).filter((x) => x.답.length);
  if (!고객의말.length) throw new Error('공개에 동의한 후기가 없는 묶음입니다.');
  // 사례의 공개범위는 기관 이름을 밝히는지다. 기관이 이름 공개에 동의했을 때만 사람이 named로 바꾼다.
  return 빈사례({ id, 팀: 'ACADEMY', 공개범위: 'anonymous', 고객: 고객 || '', 날짜: date, 공개동의일: '', 고객의말 });
}

function 빈사례(v) {
  return {
    id: v.id || '', 팀: v.팀, 가상: false, 공개범위: v.공개범위, 고객: v.고객, 날짜: v.날짜, 공개동의일: v.공개동의일,
    공개일: '', 제목: '', 한줄: '', 요약: '', 숫자: [], 고객의말: v.고객의말, 한일: [], 결과물: [],
    확인: { 개인정보: '', 원문대조: '' },
  };
}

// ── 점검 ─────────────────────────────────────────────────

export function 사례점검(c) {
  const 오류 = [], 경고 = [];
  const need = (k, ok, msg) => { if (!ok) 오류.push(`${k}: ${msg}`); };
  need('id', ID_RE.test(c.id || ''), '영문 소문자, 숫자, 붙임표로 된 쪽 이름이 필요합니다');
  need('팀', Object.hasOwn(TEAMS, c.팀), `${Object.keys(TEAMS).join(', ')} 가운데 하나여야 합니다`);
  need('공개범위', Object.hasOwn(CONSENTS, c.공개범위), '업종과 익명(anonymous) 또는 브랜드명(named) 공개 동의가 있어야 합니다');
  for (const k of ['날짜', '공개동의일', '공개일']) need(k, DATE_RE.test(c[k] || ''), 'YYYY-MM-DD 날짜가 필요합니다');
  if (DATE_RE.test(c.공개동의일 || '') && DATE_RE.test(c.공개일 || '') && c.공개일 < c.공개동의일) 오류.push('공개일: 공개 동의일보다 앞설 수 없습니다');
  for (const k of ['고객', '제목', '한줄', '요약']) need(k, typeof c[k] === 'string' && c[k].trim(), '비어 있습니다');
  for (const [i, p] of (c.고객의말 || []).entries()) if (p.공개범위 !== undefined) need(`고객의말 ${i + 1}`, Object.hasOwn(CONSENTS, p.공개범위), '답한 분의 공개범위는 anonymous 또는 named입니다');
  need('고객의말', Array.isArray(c.고객의말) && c.고객의말.length && c.고객의말.every((p) => p.누구 && Array.isArray(p.답) && p.답.length && p.답.every((a) => a.질문 && a.답)), '공개에 동의한 고객의 답이 한 건 이상 있어야 합니다');
  need('한일', Array.isArray(c.한일) && c.한일.length && c.한일.every((s) => s.제목 && s.설명), 'SYNK가 한 일을 한 단계 이상 적습니다(제목과 설명)');
  for (const [i, n] of (c.숫자 || []).entries()) {
    need(`숫자 ${i + 1}`, n.항목 && n.전 !== undefined && n.후 !== undefined && String(n.전).trim() && String(n.후).trim(), '항목, 전, 후가 모두 있어야 합니다');
    need(`숫자 ${i + 1}`, n.출처 && String(n.출처).trim(), '확인한 곳이 없는 숫자는 싣지 않습니다');
  }
  for (const [i, r] of (c.결과물 || []).entries()) need(`결과물 ${i + 1}`, r.이름 && /^(https:\/\/|\/)/.test(r.주소 || ''), '이름과 https:// 또는 /로 시작하는 주소가 필요합니다');
  need('확인.개인정보', c.확인?.개인정보, '이름, 연락처, 가린 정보를 사람이 확인한 날짜와 누가 확인했는지 적습니다');
  need('확인.원문대조', c.확인?.원문대조, '고객의 답이 받은 원문과 같은지 확인한 기록이 필요합니다');
  // 화면에 나오는 글 가운데 고객의 답만 빼고 모두 우리 글이다(답한 분 표기와 질문, 숫자의 전과 후, 결과물 이름, 부제 포함).
  const ours = [c.고객, c.제목, c.한줄, c.요약, c.부제, ...(c.한일 || []).flatMap((s) => [s.제목, s.설명]), ...(c.숫자 || []).flatMap((n) => [n.항목, n.전, n.후, n.출처]),
    ...(c.고객의말 || []).flatMap((p) => [p.누구, ...(p.답 || []).map((a) => a.질문)]), ...(c.결과물 || []).map((r) => r.이름)].filter((x) => x !== undefined && x !== null && x !== '').join('\n');
  if (BANNED_MARKS.test(ours)) 오류.push('글쓰기: 우리가 쓴 글에 가운뎃점, 줄표, 느낌표가 있습니다');
  for (const w of BANNED_WORDS) if (ours.includes(w)) 오류.push(`글쓰기: 과장어 「${w}」`);
  if ((c.고객의말 || []).some((p) => (p.답 || []).some((a) => /\[비공개\]/.test(a?.답)))) 경고.push('고객의 답에 [비공개] 가림 표시가 남아 있습니다. 문장이 어색하면 고객께 다른 표현을 여쭙니다');
  if (c.가상) 경고.push('가상 예시입니다. 공개 폴더에는 짓지 않습니다');
  return { 오류, 경고 };
}

export function 사례읽기(paths) {
  const 폴더읽기 = (p) => fs.readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap((d) =>
    d.isFile() && d.name.endsWith('.json') ? [path.join(p, d.name)] : d.isDirectory() && fs.existsSync(path.join(p, d.name, '사례.json')) ? [path.join(p, d.name, '사례.json')] : []);
  const files = paths.flatMap((p) => fs.statSync(p).isDirectory() ? 폴더읽기(p) : [p]);
  return files.map((f) => ({ 파일: f, 사례: JSON.parse(fs.readFileSync(f, 'utf8')) }));
}

// ── 틀 ──────────────────────────────────────────────────

export function 틀뽑기(html) {
  const at = html.indexOf('<main id="main">'), end = html.indexOf('</main>');
  const h0 = html.indexOf('<header class="top">'), h1 = html.indexOf('</header>', h0);
  const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  if (at < 0 || end < 0 || h0 < 0 || h1 < 0 || !ld) throw new Error('가이드 쪽 틀이 예상과 다릅니다. tools/고객사례.mjs의 틀뽑기를 고쳐 주세요.');
  const org = JSON.parse(ld[1])['@graph'].find((n) => n['@type'] === 'Organization');
  if (!org) throw new Error('가이드 쪽 구조화 데이터에 Organization이 없습니다.');
  const header = html.slice(h0, h1 + '</header>'.length).replace(/href="\/en\/[^"]*"/g, 'href="/en/"');
  return { head: html.slice(0, at), header, foot: html.slice(end), org, eol: html.includes('\r\n') ? '\r\n' : '\n' };
}
const 줄끝맞춤 = (html, eol) => html.replace(/\r?\n/g, eol);

function 머리(shellHead, { title, description, url, type, image, graph }) {
  const rep = (s, re, to) => { if (!re.test(s)) throw new Error('틀 머리에서 못 찾음: ' + re); return s.replace(re, () => to); };
  let h = shellHead;
  h = rep(h, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  h = rep(h, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(description)}">`);
  h = rep(h, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
  h = h.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g, '');
  h = rep(h, /<meta property="og:type" content="[^"]*">/, `<meta property="og:type" content="${type}">`);
  h = rep(h, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`);
  h = rep(h, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(title)}">`);
  h = rep(h, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(description)}">`);
  h = rep(h, /<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${SITE}${image}">`);
  h = rep(h, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${jsonLd({ '@context': 'https://schema.org', '@graph': graph })}</script>`);
  return h;
}

const 빵 = (items) => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + u })) });
const 단추 = (href, label, ghost) => `<a class="btn${ghost ? ' ghost' : ''}" href="${esc(href)}">${esc(label)} <i aria-hidden="true">→</i></a>`;

export function 사례쪽(c, 틀, 문구) {
  const t = TEAMS[c.팀], u = `/cases/${c.id}/`, url = SITE + u;
  const service = { '@type': 'Service', name: t.service, url: SITE + t.serviceUrl, provider: { '@id': 틀.org['@id'] } };
  const reviews = c.고객의말.map((p, i) => ({
    '@type': 'Review', '@id': `${url}#review-${i + 1}`, itemReviewed: service,
    author: { '@type': !p.공개범위 && c.공개범위 === 'named' ? 'Organization' : 'Person', name: p.누구 },
    reviewBody: p.답.map((a) => `${a.질문}: ${a.답}`).join(' '), datePublished: c.공개동의일, inLanguage: 'ko',
  }));
  const graph = [틀.org,
    { '@type': 'Article', '@id': `${url}#article`, url, mainEntityOfPage: url, headline: c.제목, description: c.한줄, image: SITE + t.og, inLanguage: 'ko', datePublished: c.공개일, dateModified: c.공개일, author: { '@id': 틀.org['@id'] }, publisher: { '@id': 틀.org['@id'] }, about: service },
    ...reviews, 빵([['홈', '/'], [문구.허브_h1, '/cases/'], [c.제목, u]])];
  const head = 머리(틀.head, { title: `${c.제목} | ${문구.허브_title}`, description: c.한줄, url, type: 'article', image: t.og, graph });
  const 숫자 = (c.숫자 || []).length ? `
<section class="guide-sec of" id="numbers" aria-labelledby="n-t">
  <div class="wrap">
    <h2 id="n-t">${esc(문구.쪽_숫자_제목)}</h2>
    <div class="guide-table-wrap" role="region" tabindex="0" aria-label="${esc(문구.쪽_숫자_제목)}"><table class="guide-table"><thead><tr>${문구.쪽_숫자_머리.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>
${c.숫자.map((n) => `      <tr><th scope="row">${esc(n.항목)}</th><td>${esc(n.전)}</td><td>${esc(n.후)}</td><td>${esc(n.출처)}</td></tr>`).join('\n')}
    </tbody></table></div>
  </div>
</section>` : '';
  const 안내 = 문구.쪽_고객말_안내.replace('{공개범위}', 동의표기(c)).replace('{동의일}', ko날짜(c.공개동의일));
  // 표는 언제나 [질문, 고객의 답] 두 칸이다. 답한 분이 여럿이면(강의) 질문 칸 아래에 누가 답했는지 작게 적는다.
  // 세 칸으로 나누면 휴대폰에서 고객의 답이 가로 스크롤 밖으로 밀린다(390px 확인). 사이트 표는 최소 520px이라 이 두 칸 표만 min-width를 풀어 답이 화면 안에서 줄바꿈되게 한다.
  // 가이드 CSS는 표 뒤 문단에 여백을 주지 않으므로 안내 문장은 표 앞에 둔다.
  const 여럿 = c.고객의말.length > 1;
  const 머리칸 = 문구.쪽_고객말_머리.map((h) => `<th scope="col">${esc(h)}</th>`).join('');
  const 줄 = c.고객의말.flatMap((p) => p.답.map((a) => `      <tr><th scope="row">${esc(a.질문)}${여럿 ? `<br><small>${esc(p.누구)}</small>` : ''}</th><td>${esc(a.답).replace(/\n/g, '<br>')}</td></tr>`)).join('\n');
  const 말 = `
    <p class="guide-direct">${esc(안내)}</p>
    <div class="guide-table-wrap" role="region" tabindex="0" aria-label="${esc(문구.쪽_고객말_제목)}"><table class="guide-table" style="min-width:0"><thead><tr>${머리칸}</tr></thead><tbody>
${줄}
    </tbody></table></div>`;
  const 결과물 = (c.결과물 || []).length ? `
<section class="guide-sec of" id="work" aria-labelledby="w-t">
  <div class="wrap">
    <h2 id="w-t">${esc(문구.쪽_결과물_제목)}</h2>
    <div class="btns l">${c.결과물.map((r) => 단추(r.주소, r.이름, true)).join('')}</div>
  </div>
</section>` : '';
  const sub = c.부제 || `${c.고객}, ${t.service}, ${c.날짜.slice(0, 4)}년 ${Number(c.날짜.slice(5, 7))}월`;
  const body = `<main id="main">
<section class="say page short" aria-label="${esc(c.제목)}">
  ${틀.header}
  <nav class="crumb" aria-label="현재 위치"><a href="/">홈</a> <span aria-hidden="true">/</span> <a href="/cases/">${esc(문구.허브_h1)}</a> <span aria-hidden="true">/</span> <span aria-current="page">${esc(c.제목)}</span></nav><span class="kick">${t.kick} CASE</span>
  <h1>${esc(c.제목)}</h1>
  <p class="sub">${esc(sub)}</p>
</section>

<section class="guide-sec wh" id="answer" aria-labelledby="qa-t">
  <div class="wrap">
    <div class="qa-box">
      <div><span class="label">${esc(문구.쪽_요약_라벨)}</span><h2 id="qa-t">${esc(c.한줄)}</h2></div>
      <p>${esc(c.요약)}</p>
    </div>
  </div>
</section>
${숫자}
<section class="guide-sec wh" id="voice" aria-labelledby="v-t">
  <div class="wrap">
    <h2 id="v-t">${esc(문구.쪽_고객말_제목)}</h2>${말}
  </div>
</section>

<section class="guide-sec of" id="steps" aria-labelledby="s-t">
  <div class="wrap">
    <h2 id="s-t">${esc(문구.쪽_한일_제목)}</h2>
    <ol class="rows guide-steps">
${c.한일.map((s, i) => `      <li><span class="n">${String(i + 1).padStart(2, '0')}</span> <h3>${esc(s.제목)}</h3> <p>${esc(s.설명)}</p></li>`).join('\n')}
    </ol>
  </div>
</section>
${결과물}
<section class="band wh" id="next" aria-labelledby="x-t">
  <div class="wrap">
    <h2 id="x-t">${esc(문구.쪽_다음_제목)}</h2>
    <div class="btns l">${단추(t.toolUrl, t.tool)}${단추(t.serviceUrl, t.service, true)}${단추(t.guideUrl, t.guide, true)}</div>
    <p class="guide-direct"><small>${esc(문구.쪽_밝힘)}</small></p>
  </div>
</section>

<a class="next guide" href="/cases/">
  <small>SYNK CASES</small>
  <b>${esc(문구.허브_h1)} <i aria-hidden="true">→</i></b>
</a>
`;
  return 줄끝맞춤(head + body + 틀.foot, 틀.eol);
}

export function 허브쪽(cases, 틀, 문구) {
  const url = SITE + '/cases/';
  const sorted = [...cases].sort((a, b) => b.공개일.localeCompare(a.공개일) || a.id.localeCompare(b.id));
  const 팀목록 = Object.keys(TEAMS).filter((k) => cases.some((c) => c.팀 === k)).map((k) => TEAMS[k].hub).join(', ');
  const 설명 = 문구.허브_description.replace('{팀목록}', 팀목록), 소개 = 문구.허브_소개.replace('{팀목록}', 팀목록);
  const graph = [틀.org,
    { '@type': 'CollectionPage', '@id': `${url}#page`, url, name: 문구.허브_h1, description: 설명, inLanguage: 'ko', isPartOf: { '@id': `${SITE}/#website` }, publisher: { '@id': 틀.org['@id'] },
      mainEntity: { '@type': 'ItemList', itemListElement: sorted.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/cases/${c.id}/`, name: c.제목 })) } },
    빵([['홈', '/'], [문구.허브_h1, '/cases/']])];
  const head = 머리(틀.head, { title: 문구.허브_title, description: 설명, url, type: 'website', image: '/assets/v13/og/home-ko.jpg', graph });
  const n = Math.min(3, sorted.length);
  const body = `<main id="main">
<section class="say page short" aria-label="${esc(문구.허브_h1)}">
  ${틀.header}
  <nav class="crumb" aria-label="현재 위치"><a href="/">홈</a> <span aria-hidden="true">/</span> <span aria-current="page">${esc(문구.허브_h1)}</span></nav><span class="kick">SYNK CASES</span>
  <h1>${esc(문구.허브_h1)}</h1>
  <p class="sub">${esc(소개)}</p>
</section>

<section class="band wh" id="list" aria-labelledby="list-t">
  <div class="wrap">
    <h2 id="list-t" class="sr">${esc(문구.허브_h1)}</h2>
    <div class="arch text-only c${n}${n > 1 ? ' span-first' : ''}" style="--c:${n};margin-top:0">
${sorted.map((c) => `      <a href="/cases/${c.id}/"><span class="no">${TEAMS[c.팀].kick} CASE</span><h3>${esc(c.제목)}</h3><p>${esc(c.한줄)}</p><span class="more">${esc(문구.허브_카드_더보기)} <i aria-hidden="true">→</i></span></a>`).join('\n')}
    </div>
  </div>
</section>

<section class="guide-sec of" id="how" aria-labelledby="how-t">
  <div class="wrap">
    <h2 id="how-t">${esc(문구.허브_받는방식_제목)}</h2>
${문구.허브_받는방식.map((s) => `    <p class="guide-direct">${esc(s)}</p>`).join('\n')}
  </div>
</section>
`;
  return 줄끝맞춤(head + body + 틀.foot, 틀.eol);
}

// ── 내린 쪽 ──────────────────────────────────────────────

// 내린 사례와 허브는 고객 내용 없이 다른 쪽으로 넘기는 쪽으로 남긴다. 지우면 공개 도구가 라이브의 옛 쪽을 그대로 두기 때문이다.
const 내림표 = '<meta name="synk-case-retired" content="1">';
export const 내린쪽인가 = (html) => String(html).includes(내림표);
export function 넘김쪽(to, 문구, eol = '\n') {
  return ['<!doctype html>', '<html lang="ko">', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">', '<meta name="synk-visit-scope" content="excluded">', 내림표,
    `<link rel="canonical" href="${SITE}${to}">`, `<meta http-equiv="refresh" content="0; url=${to}">`, `<title>${esc(문구.허브_title)}</title>`,
    '</head>', `<body><a href="${to}">${esc(to === '/cases/' ? 문구.허브_h1 : 'SYNK')}</a></body>`, '</html>', ''].join(eol);
}

// ── 목록(사이트맵, llms.txt, 방문 측정) ───────────────────────

export function 목록반영(publicDir, cases, { 때 = new Date().toISOString() } = {}) {
  const paths = ['/cases/', ...cases.map((c) => `/cases/${c.id}/`)];
  const lastmod = cases.map((c) => c.공개일).sort().at(-1);
  // 작업본의 목록 파일은 CRLF일 수 있다(git autocrlf). LF로 다루고 쓸 때 원래 줄끝으로 돌린다.
  const 읽기 = (f) => { const raw = fs.readFileSync(f, 'utf8'); return { eol: raw.includes('\r\n') ? '\r\n' : '\n', text: raw.replace(/\r\n/g, '\n') }; };
  const 쓰기 = (f, eol, text) => fs.writeFileSync(f, text.replace(/\r?\n/g, eol));
  const sm = path.join(publicDir, 'sitemap.xml');
  const smf = 읽기(sm);
  let x = smf.text;
  // 이번 목록에 없는 /cases/<id>/ 줄은 내린 사례다(동의 철회, 공개일 비움). 사이트맵에서 뺀다.
  x = x.replace(/^[ \t]*<url><loc>https:\/\/synk\.im\/cases\/([a-z0-9-]+)\/<\/loc>[^\n]*<\/url>\n/gm, (line, id) => (paths.includes(`/cases/${id}/`) ? line : ''));
  for (const p of paths) {
    const loc = `<loc>${SITE}${p}</loc>`;
    const mod = p === '/cases/' ? lastmod : cases.find((c) => `/cases/${c.id}/` === p).공개일;
    if (x.includes(loc)) x = x.replace(new RegExp(`<url>${loc.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}<lastmod>[^<]*</lastmod></url>`), `<url>${loc}<lastmod>${mod}</lastmod></url>`);
    else x = x.replace('</urlset>', `  <url>${loc}<lastmod>${mod}</lastmod></url>\n</urlset>`);
  }
  쓰기(sm, smf.eol, x);
  const ll = path.join(publicDir, 'llms.txt');
  const llf = 읽기(ll);
  let t = llf.text;
  const block = ['## 고객 사례 (SYNK Cases)', '', `- 고객 사례 허브: ${SITE}/cases/`, ...cases.map((c) => `- ${c.제목}: ${SITE}/cases/${c.id}/`), ''].join('\n');
  const re = /## 고객 사례 \(SYNK Cases\)\n[\s\S]*?(?=\n## |\s*$)/;
  t = re.test(t) ? t.replace(re, block.trimEnd() + '\n') : t.replace(/\n## 실무 가이드 \(SYNK Guides\)/, `\n${block}\n## 실무 가이드 (SYNK Guides)`);
  if (!t.includes('## 고객 사례 (SYNK Cases)')) t = t.trimEnd() + '\n\n' + block;
  쓰기(ll, llf.eol, t);
  범위반영(publicDir, { 켬: paths, 끔: (m) => /^\/cases\/[a-z0-9-]+\/$/.test(m) && !paths.includes(m), 때 });
  return paths;
}

// 방문 측정 범위: 켤 경로는 measured로(되살린 사례면 excluded와 retiredMeasured에서 뺀다), 끌 경로는 measured에서 빼
// retiredMeasured(종료 시각)와 excluded(넘김 쪽이 남으므로)로 옮긴다. 공개 관문(tools/lib/사이트방문범위.js)의 규칙이다.
function 범위반영(publicDir, { 켬 = [], 끔 = () => false, 때 }) {
  const sc = path.join(publicDir, 'site-visit-scope.json');
  const raw = fs.readFileSync(sc, 'utf8'), eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const scope = JSON.parse(raw);
  scope.retiredMeasured ||= [];
  const 끌것 = scope.measured.filter((m) => 끔(m));
  scope.measured = scope.measured.filter((m) => !끌것.includes(m));
  for (const m of 끌것) {
    if (!scope.retiredMeasured.some((r) => r.path === m)) scope.retiredMeasured.push({ path: m, until: 때 });
    if (!scope.excluded.includes(m)) scope.excluded.push(m);
  }
  for (const p of 켬) {
    scope.excluded = scope.excluded.filter((e) => e !== p);
    scope.retiredMeasured = scope.retiredMeasured.filter((r) => r.path !== p);
    if (!scope.measured.includes(p)) scope.measured.push(p);
  }
  fs.writeFileSync(sc, (JSON.stringify(scope, null, 2) + '\n').replace(/\n/g, eol));
  return 끌것;
}

// ── 짓기 ─────────────────────────────────────────────────

export function 짓기({ cases: 받은, out, publicDir = PUBLIC_DIR, 시험 = false, 목록 = false, 내림: 내림허락 = false, 문구, 때 }) {
  // 공개일은 사람이 켜는 공개 스위치다. 비어 있는 사례(확인 중)는 건너뛰고 나머지만 짓는다.
  const 건너뜀 = 받은.filter((c) => !c.공개일).map((c) => c.id || '(id 없음)');
  const cases = 받은.filter((c) => c.공개일);
  if (!cases.length) {
    const 허브 = path.join(out, 'cases', 'index.html');
    const 있던것 = fs.existsSync(허브) && !내린쪽인가(fs.readFileSync(허브, 'utf8'));
    throw new Error(`지을 사례가 없습니다. 첫 사례가 생기기 전에는 /cases/를 만들지 않습니다.${건너뜀.length ? ` 공개일이 빈 사례 ${건너뜀.length}건은 공개하지 않습니다.` : ''}${있던것 ? ' 이미 지은 /cases/가 남아 있으니 모두 내리려면 내리기를 씁니다.' : ''}`);
  }
  const 공개폴더에 = path.resolve(out) === path.resolve(publicDir);
  const 가상 = cases.filter((c) => c.가상);
  if (가상.length && (!시험 || 공개폴더에)) throw new Error(`가상 예시(${가상.map((c) => c.id).join(', ')})는 --시험으로 공개 폴더 밖에만 짓습니다.`);
  const ids = new Set();
  for (const c of cases) {
    const { 오류 } = 사례점검(c);
    if (오류.length) throw new Error(`${c.id || '(id 없음)'} 점검 걸림:\n- ${오류.join('\n- ')}`);
    if (ids.has(c.id)) throw new Error(`같은 id가 둘입니다: ${c.id}`);
    ids.add(c.id);
  }
  for (const k of ['허브_title', '허브_description', '허브_h1', '허브_소개', '허브_받는방식_제목', '허브_받는방식', '허브_카드_더보기', '쪽_요약_라벨', '쪽_숫자_제목', '쪽_숫자_머리', '쪽_고객말_제목', '쪽_고객말_머리', '쪽_고객말_안내', '쪽_한일_제목', '쪽_결과물_제목', '쪽_다음_제목', '쪽_밝힘']) {
    if (!문구?.[k] || (Array.isArray(문구[k]) && !문구[k].length)) throw new Error(`화면 문구에 ${k}가 없습니다`);
  }
  const 문구글 = Object.values(문구).flat().join('\n');
  if (BANNED_MARKS.test(문구글)) throw new Error('화면 문구에 가운뎃점, 줄표, 느낌표가 있습니다');
  for (const w of BANNED_WORDS) if (문구글.includes(w)) throw new Error(`화면 문구에 과장어 「${w}」가 있습니다`);
  // 예전에 지었는데 이번 목록에 없는 사례 쪽(동의 철회, 공개일 비움, 또는 사례 폴더를 잘못 준 경우)을 먼저 찾는다.
  // 확인 깃발(--내림) 없이는 아무것도 바꾸지 않고 멈추고, 내릴 때는 목록 줄까지 함께 지우도록 --목록을 요구한다.
  const casesDir = path.join(out, 'cases');
  const 살아있음 = (id) => { const f = path.join(casesDir, id, 'index.html'); return fs.existsSync(f) && !내린쪽인가(fs.readFileSync(f, 'utf8')); };
  const 내릴것 = fs.existsSync(casesDir) ? fs.readdirSync(casesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && ID_RE.test(d.name) && !ids.has(d.name) && 살아있음(d.name)).map((d) => d.name).sort() : [];
  if (내릴것.length && !내림허락) throw new Error(`이번 사례 목록에 없는 사례 쪽이 있습니다: ${내릴것.join(', ')}. 동의를 거둔 사례라면 --내림 --목록을 붙여 다시 짓고, 사례 폴더를 잘못 주었다면 보관함 전체 폴더로 다시 지으세요. 아무것도 바꾸지 않았습니다.`);
  if (내릴것.length && !목록) throw new Error('사례를 내릴 때는 --목록도 함께 줍니다. 사이트맵, llms.txt, 방문 측정 줄까지 지워야 내려갑니다. 아무것도 바꾸지 않았습니다.');
  const 틀 = 틀뽑기(fs.readFileSync(path.join(publicDir, SHELL_PAGE), 'utf8'));
  const written = [];
  const put = (rel, html) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); written.push(rel); };
  put('cases/index.html', 허브쪽(cases, 틀, 문구));
  for (const c of cases) put(`cases/${c.id}/index.html`, 사례쪽(c, 틀, 문구));
  // 새 쪽을 모두 쓴 뒤에 내린 사례를 넘김 쪽으로 바꾼다(고객 내용은 남기지 않는다).
  for (const id of 내릴것) {
    fs.rmSync(path.join(casesDir, id), { recursive: true, force: true });
    put(`cases/${id}/index.html`, 넘김쪽('/cases/', 문구, 틀.eol));
  }
  const 내림 = 내릴것;
  const 목록경로 = 목록 ? 목록반영(out, cases, { 때 }) : null;
  return { written, 목록경로, 건너뜀, 내림 };
}

/** 사례가 0건이 되면 /cases/ 전체를 내린다. 쪽은 넘김 쪽(허브는 홈으로, 사례는 허브로)으로 바꾸고 목록 줄을 걷고 방문 측정을 끝낸다. */
export function 내리기({ out = PUBLIC_DIR, 문구 = JSON.parse(fs.readFileSync(COPY_FILE, 'utf8')), 때 = new Date().toISOString() } = {}) {
  const 걷음 = [];
  const casesDir = path.join(out, 'cases');
  const 허브 = path.join(casesDir, 'index.html');
  if (fs.existsSync(허브)) {
    const eol = fs.readFileSync(허브, 'utf8').includes('\r\n') ? '\r\n' : '\n';
    for (const d of fs.readdirSync(casesDir, { withFileTypes: true })) {
      if (!d.isDirectory() || !ID_RE.test(d.name)) continue;
      const f = path.join(casesDir, d.name, 'index.html');
      if (fs.existsSync(f) && 내린쪽인가(fs.readFileSync(f, 'utf8'))) continue;
      fs.rmSync(path.join(casesDir, d.name), { recursive: true, force: true });
      fs.mkdirSync(path.join(casesDir, d.name), { recursive: true });
      fs.writeFileSync(f, 넘김쪽('/cases/', 문구, eol));
      걷음.push(`cases/${d.name}/`);
    }
    if (!내린쪽인가(fs.readFileSync(허브, 'utf8'))) { fs.writeFileSync(허브, 넘김쪽('/', 문구, eol)); 걷음.unshift('cases/'); }
  }
  const 읽기 = (f) => { const raw = fs.readFileSync(f, 'utf8'); return { eol: raw.includes('\r\n') ? '\r\n' : '\n', text: raw.replace(/\r\n/g, '\n') }; };
  const 쓰기 = (f, eol, text) => fs.writeFileSync(f, text.replace(/\r?\n/g, eol));
  const sm = path.join(out, 'sitemap.xml');
  if (fs.existsSync(sm)) { const f = 읽기(sm); const x = f.text.replace(/^[ \t]*<url><loc>https:\/\/synk\.im\/cases\/(?:[a-z0-9-]+\/)?<\/loc>[^\n]*<\/url>\n/gm, ''); if (x !== f.text) { 쓰기(sm, f.eol, x); 걷음.push('sitemap.xml'); } }
  const ll = path.join(out, 'llms.txt');
  if (fs.existsSync(ll)) { const f = 읽기(ll); const x = f.text.replace(/## 고객 사례 \(SYNK Cases\)\n[\s\S]*?(?=## |$)/, ''); if (x !== f.text) { 쓰기(ll, f.eol, x); 걷음.push('llms.txt'); } }
  if (fs.existsSync(path.join(out, 'site-visit-scope.json')) && 범위반영(out, { 끔: (m) => /^\/cases\/(?:[a-z0-9-]+\/)?$/.test(m), 때 }).length) 걷음.push('site-visit-scope.json');
  return 걷음;
}

// ── CLI ─────────────────────────────────────────────────

function opt(args, name) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; }

async function main(argv) {
  const [cmd, ...args] = argv;
  if (cmd === '가져오기') {
    const [kind, file] = args;
    const src = fs.readFileSync(file, 'utf8');
    const c = kind === 'pulse' ? pulse초안읽기(src, { id: opt(args, '--id'), 날짜: opt(args, '--날짜') })
      : kind === 'shift' ? shift후기묶음읽기(src, { id: opt(args, '--id'), 고객: opt(args, '--고객') })
      : (() => { throw new Error('가져오기 종류는 pulse 또는 shift입니다'); })();
    const json = JSON.stringify(c, null, 2) + '\n';
    const out = opt(args, '--out');
    if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, json); console.log(`${out} 씀. 제목, 한줄, 요약, 한일, 숫자는 카본이 쓰고 확인 칸은 사람이 채웁니다.`); } else process.stdout.write(json);
    return 0;
  }
  if (cmd === '점검') {
    let bad = 0;
    for (const { 파일, 사례 } of 사례읽기(args)) {
      const { 오류, 경고 } = 사례점검(사례);
      console.log(`${오류.length ? '걸림' : '통과'}  ${파일}`);
      for (const e of 오류) console.log('  - ' + e);
      for (const w of 경고) console.log('  ! ' + w);
      if (오류.length) bad++;
    }
    return bad ? 1 : 0;
  }
  if (cmd === '짓기') {
    const dir = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--out');
    const out = opt(args, '--out') || PUBLIC_DIR;
    const cases = 사례읽기([dir]).map((x) => x.사례);
    const 문구 = JSON.parse(fs.readFileSync(COPY_FILE, 'utf8'));
    const r = 짓기({ cases, out, 시험: args.includes('--시험'), 목록: args.includes('--목록'), 내림: args.includes('--내림'), 문구 });
    console.log(`지음 ${r.written.length}쪽 → ${out}\n` + r.written.map((w) => '  ' + w).join('\n'));
    if (r.건너뜀.length) console.log(`공개일이 비어 공개하지 않음: ${r.건너뜀.join(', ')}`);
    if (r.내림.length) {
      console.log(`내린 사례: ${r.내림.join(', ')}. 쪽은 고객 내용 없이 /cases/로 넘기는 쪽으로 바꾸고, 사이트맵과 llms.txt에서 빼고, 방문 측정은 종료로 옮겼습니다.`);
      console.log(`평소처럼 cases 폴더와 sitemap.xml, llms.txt, site-visit-scope.json을 공개한 뒤 ${r.내림.map((id) => `${SITE}/cases/${id}/`).join(' ')} 가 고객 사례 목록으로 넘어가는지 확인합니다.`);
    }
    if (r.목록경로) console.log('목록 반영: sitemap.xml, llms.txt, site-visit-scope.json ← ' + r.목록경로.join(' '));
    else if (path.resolve(out) === path.resolve(PUBLIC_DIR)) console.log('공개 전에 --목록으로 사이트맵, llms.txt, 방문 측정 목록도 더하세요.');
    return 0;
  }
  if (cmd === '내리기') {
    const out = opt(args, '--out') || PUBLIC_DIR;
    const 걷음 = 내리기({ out });
    console.log(걷음.length ? `걷음: ${걷음.join(', ')} ← ${out}` : `걷을 사례 쪽이 없습니다 ← ${out}`);
    if (걷음.includes('cases/')) console.log(`평소처럼 cases 폴더와 sitemap.xml, llms.txt, site-visit-scope.json을 공개한 뒤 ${SITE}/cases/ 가 홈으로 넘어가는지 확인합니다.`);
    return 0;
  }
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).slice(0, 19).map((l) => l.slice(3)).join('\n'));
  return cmd ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
