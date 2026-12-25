'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { 읽기: 공개쪽읽기, 주소정리 } = require('./공개쪽읽기.js');

const schema = 'synk-grok-contests-v1';
const 폴더이름 = '그록공모전';
const 보고서이름 = /^report-[0-9a-f]{64}\.json$/;
const 모음사이트 = /(^|\.)(contestkorea\.com|wevity\.com|linkareer\.com|thinkcontest\.com|thinkyou\.co\.kr|all-con\.co\.kr|detizen\.com|cobrand\.co\.kr|jungle\.co\.kr|todaktodak\.app|iddqd\.kr)$/i;
const AI판정 = new Set(['allowed', 'conditional', 'prohibited', 'unconfirmed']);

function 글(value, limit = 220) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, limit) : '';
}

function 주소(value) {
  try {
    const parsed = 주소정리(글(value, 2000));
    if (!['https:', 'http:'].includes(parsed.protocol)) return '';
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|ref_src|mc_eid)$/i.test(key)) parsed.searchParams.delete(key);
    }
    parsed.searchParams.sort();
    return parsed.href;
  } catch {
    return '';
  }
}

function 사이트(url) {
  return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
}

function 비교글(value, limit) {
  return 글(value, limit).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function 날짜(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const time = new Date(value);
  return Number.isFinite(+time) && time.toISOString().slice(0, 10) === value ? value : '';
}

function 한국마감(value, date) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d\+09:00$/.test(value)
    && value.slice(0, 10) === date ? value : '';
}

function 보고서(input) {
  if (!input || input.schema !== schema || !글(input.reportId, 100) || !Array.isArray(input.reports) ||
      !input.reports.length || !input.reports.every((item) => typeof item === 'string' && item.trim()) ||
      !Array.isArray(input.items) || input.items.length > 100) {
    throw new Error('그록 공모 보고서의 출처나 형식을 확인할 수 없습니다.');
  }
  for (const item of input.items) {
    if (!글(item?.title) || (!주소(item.officialUrl) && !주소(item.discoveryUrl))) {
      throw new Error('그록 공모 보고서에 제목이나 출처가 빠졌습니다.');
    }
  }
  return input;
}

function 본문(value) {
  return String(value || '')
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (all, number) => {
      const code = /^x/i.test(number) ? parseInt(number.slice(1), 16) : Number(number);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/&(nbsp|amp|quot|apos|lt|gt);/gi, (_, name) => ({
      nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
    })[name.toLowerCase()]).normalize('NFKC').replace(/\s+/g, ' ').trim();
}

async function 공고확인(raw, getPage) {
  const official = 주소(raw.officialUrl);
  const discovery = 주소(raw.discoveryUrl) || official;
  const officialHome = official && !모음사이트.test(사이트(official)) ? official : '';
  const head = officialHome ? await getPage(officialHome) : null;
  const final = head?.됨 ? 주소(head.끝주소 || officialHome) : '';
  const officialHost = final && !모음사이트.test(사이트(final)) ? 사이트(final) : '';

  async function 근거(field) {
    const url = 주소(field?.url);
    const quote = 글(field?.quote, 240);
    if (!officialHost || !url || quote.length < 5) return null;
    const listed = head.글.includes(url) || head.글.includes(url.replace(/&/g, '&amp;'));
    if (사이트(url) !== officialHost && url !== officialHome && !listed) return null;
    const page = url === officialHome ? head : await getPage(url);
    const end = page?.됨 && 주소(page.끝주소 || url);
    if (!end || 모음사이트.test(사이트(end)) || !본문(page.글).includes(본문(quote))) return null;
    return { url: end, quote };
  }

  const [ai, deadline, deliverables] = await Promise.all([
    근거(raw.ai), 근거(raw.deadline), 근거(raw.deliverables),
  ]);
  const status = ai && /\bAI\b|인공지능|人工知能|人工智能|artificial intelligence/i.test(ai.quote) && AI판정.has(raw.ai?.status) ? raw.ai.status : 'unconfirmed';
  const date = deadline ? 날짜(raw.deadline?.date) : '';
  const list = deliverables && Array.isArray(raw.deliverables?.items)
    ? [...new Set(raw.deliverables.items.map((item) => 글(item, 180)).filter(Boolean))].slice(0, 8) : [];
  const track = ['shift', 'video', 'general'].includes(raw.track) ? raw.track : undefined;
  const accepting = typeof raw.accepting === 'boolean' ? raw.accepting : undefined;
  return {
    title: 글(raw.title),
    organizer: 글(raw.organizer),
    edition: 글(raw.edition, 80),
    noticeId: 글(raw.noticeId, 80),
    video: raw.video === true ? true : raw.video === false ? false : null,
    ...(track !== undefined && { track }),
    ...(accepting !== undefined && { accepting }),
    discoveryUrl: discovery,
    officialUrl: officialHost ? final : '',
    ai: { status, ...(status !== 'unconfirmed' && ai) },
    deadline: { date, kst: 한국마감(raw.deadline?.kst, date), ...(date && deadline) },
    deliverables: { items: list, ...(list.length && deliverables) },
  };
}

/** 보고서를 낸 AI 이름 — 소문자 영문 2~10자만 받는다(opus · sol · gemini · grok · mail). */
function 찾은곳(value) {
  return typeof value === 'string' && /^[a-z]{2,10}$/.test(value) ? value : '';
}

function sha(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function 가져오기(folder, input, fetchPage = 공개쪽읽기) {
  const source = 보고서(input);
  const key = sha(JSON.stringify(source));
  const dir = path.join(folder, 폴더이름);
  const file = path.join(dir, 'report-' + key + '.json');
  if (fs.existsSync(file)) return { already: true, items: JSON.parse(fs.readFileSync(file, 'utf8')).items };
  const pages = new Map();
  const page = (url) => {
    if (!pages.has(url)) pages.set(url, fetchPage(url, { 전체시한: 12000, 시한: 8000, 최대바이트: 1300000 }));
    return pages.get(url);
  };
  const items = [];
  for (let i = 0; i < source.items.length; i += 4) {
    items.push(...await Promise.all(source.items.slice(i, i + 4).map((item) => 공고확인(item, page))));
  }
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, randomUUID() + '.tmp');
  // 어느 AI가 찾았나(11-25 공모전 찾기 넷 — tools/수집/공모찾기.js). 옛 보고서에는 없고, 없으면 그록으로 친다.
  const finder = 찾은곳(source.finder);
  try {
    fs.writeFileSync(tmp, JSON.stringify({
      schema, reportId: source.reportId, ...(finder && { finder }), reports: source.reports, importedAt: new Date().toISOString(), items,
    }, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return { already: false, items };
}

function 지도대회명(value) {
  // '2026년 도시문학'의 공백과 '[2026] 제3회'의 괄호는 연도 표기가 끝나는 자리다.
  const raw = 글(value, Infinity).normalize('NFKC').replace(/[\s\p{P}\p{S}\p{Cf}]+/gu, ' ').trim();
  const boundary = /^(?: |제 *\d+ *회)/u;
  let name = raw;
  if (/^20\d{2}(?!\p{N})/u.test(raw)) {
    const rest = raw.slice(4);
    if (rest.startsWith('년도')) {
      // '2026년도시문학'은 '년 + 도시문학'과 '년도 + 시문학'을 가를 수 없다.
      name = rest.slice(2);
      if (!boundary.test(name)) return null;
    } else if (rest.startsWith('년')) {
      name = rest.slice(1);
    } else if (boundary.test(rest)) {
      name = rest;
    }
  }
  return { name: 비교글(name, Infinity), hasYear: name !== raw };
}

function 지도연도별칭(left, right) {
  const a = 지도대회명(left), b = 지도대회명(right);
  if (!a || !b || a.hasYear === b.hasYear || a.name !== b.name) return false;
  const withoutEdition = a.name.replace(/제\d+회/gu, '');
  return Boolean(withoutEdition) && withoutEdition !== a.name;
}

/** 견줄 때 쓰는 다듬은 값. 합치기는 한 공고를 수천 번 견주므로 공고 객체마다 한 번만 다듬어 기억한다(12-25, 한 회차 95초의 거의 전부가 이것이었다). */
const 견줄값들 = new WeakMap();
function 견줄값(item) {
  let v = 견줄값들.get(item);
  if (v) return v;
  const 자기주소들 = [item.officialUrl, ...(item.urls || [])].map(주소);
  v = {
    주최: 비교글(글(item.organizer).replace(/^\((?:주|사|재)\)\s*/, '').replace(/\s+[（(].*$/, '')),
    회차: 비교글(item.edition), 번호: 비교글(item.noticeId), 제목: 비교글(item.title), 공식: 자기주소들[0], 자기주소들,
    상세주소들: [자기주소들[0], 주소(item.discoveryUrl), ...자기주소들.slice(1)].filter((url) => {
      if (!url) return false;
      const page = new URL(url);
      const last = page.pathname.split('/').filter(Boolean).at(-1) || '';
      if (last && !/^(?:(?:bbs|board|notice|contest|article|post|news)?list|index|search|bbs|board|notices?|contests?)(?:\.[a-z0-9]+)?$/i.test(last)) return true;
      // 게시판, 검색, 페이지 번호는 공고 하나를 식별하지 못한다.
      return [...page.searchParams].some(([key, value]) => value && /^(?:article_?(?:no|id|sn)|ntt_?(?:id|sn)|wr_id|post_?id|idx|bbscttSn|doc_?id)$/i.test(key) ||
        /^(?:id|p|no|seq|sn)$/i.test(key) && /\d/.test(value));
    }),
  };
  견줄값들.set(item, v);
  return v;
}

function 동일공고(a, b, { 지도대조 = false } = {}) {
  const x = 견줄값(a), y = 견줄값(b);
  if (x.회차 && y.회차 && x.회차 !== y.회차) return false;
  if (x.번호 && y.번호 && x.번호 !== y.번호) return false;
  // 한 모음 기사에서 소개한 서로 다른 대회를 합치지 않는다. 주소 단독 일치는 공식 상세 주소에만 쓴다.
  const official = [x.공식, y.공식].filter(Boolean);
  if (y.상세주소들.some((url) => x.상세주소들.includes(url) && official.includes(url))) return true;
  if (x.주최 && y.주최 && x.주최 !== y.주최) return false;
  if (x.번호 && y.번호) return !!(x.주최 || y.주최);
  if (x.제목.length >= 6 && x.제목 === y.제목) return true;
  if (!지도대조 || !지도연도별칭(a.title, b.title)) return false;
  return official.some(url => {
    const page = new URL(url);
    if (page.pathname !== '/' || page.search || 모음사이트.test(사이트(url))) return false;
    return x.자기주소들.includes(url) && y.자기주소들.includes(url);
  });
}

function 기존공고(item) {
  const record = item.historical_assessment?.record || {};
  const oldGrok = item.grok_20261117 || {};
  return {
    title: item.title,
    organizer: item.organizer || record.organizer || oldGrok.organizer,
    edition: item.edition || record.edition,
    noticeId: item.noticeId || item.notice_id || record.notice_id,
    urls: [
      ...Object.values(item).flatMap((entry) => entry && typeof entry === 'object' && entry.url ? [entry.url] : []),
      ...(Array.isArray(record.links) ? record.links.map((link) => link?.url) : []),
    ],
  };
}

function 갱신(old, entry) {
  if (!old) return entry;
  const next = { ...entry };
  if (typeof next.accepting !== 'boolean') delete next.accepting;
  if (!['shift', 'video', 'general'].includes(next.track)) delete next.track;
  // 후속 정정이 track 없이 video를 바꾼 경우(예: general/false → video:true) 옛 track이 새 video를 가리지 않게 승계하지 않는다.
  const 트랙충돌 = (old.track === 'video' && next.video === false) || (old.track && old.track !== 'video' && next.video === true);
  return {
    ...next,
    ...(next.geminiOnly && !old.geminiOnly && { geminiOnly: false }),
    ...(next.accepting === undefined && typeof old.accepting === 'boolean' && { accepting: old.accepting, ...(old.acceptingAt && { acceptingAt: old.acceptingAt }) }),
    ...(next.track === undefined && ['shift', 'video', 'general'].includes(old.track) && !트랙충돌 && { track: old.track }),
    officialUrl: next.officialUrl || old.officialUrl,
    organizer: next.organizer || old.organizer,
    edition: next.edition || old.edition,
    noticeId: next.noticeId || old.noticeId,
    video: next.video ?? old.video,
    ai: next.ai.status !== 'unconfirmed' ? next.ai : old.ai,
    deadline: next.deadline.date ? next.deadline : old.deadline,
    deliverables: next.deliverables.items.length ? next.deliverables : old.deliverables,
  };
}

function 회차시각(report) {
  const routine = /^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(?:-[a-z]{2,10})?$/.exec(report.reportId);
  if (routine) return Date.parse(routine[1] + 'T' + routine[2] + ':' + routine[3] + '+09:00');
  const bootstrap = /^bootstrap-\d{8}-(\d{4})(\d{2})(\d{2})$/.exec(report.reportId);
  const archive = /^grok-(\d{4}-\d{2}-\d{2})-archive-/.exec(report.reportId);
  const day = bootstrap ? bootstrap.slice(1).join('-') : archive?.[1];
  const time = Date.parse(day + 'T00:00+09:00');
  return Number.isFinite(time) ? time : Date.parse(report.importedAt);
}

/** 사람을 뽑는 글(강사 · 멘토 · 운영 기관 모집, 강사 풀 · 강사은행 등록)인가를 제목으로 가른다. 서버 수집이 공모 보고서를 쓸 때
 *  (tools/수집서버/lib/내보내기.mjs 공모전인가)와 PC 공모 지도가 보고서를 읽을 때(아래 강사모집카드)가 이 한 규칙을 함께 쓴다.
 *  두 곳이 규칙을 따로 들고 있으면 서버가 남긴 진짜 공모전을 PC가 빼는 일이 생긴다(12-18 수집 서버 c 사슬 r2 설계 검토 필수 1).
 *  12-17 유호님 「일단 강사 모집 지원은 없애자」로 공모전 칸의 강사 모집 갈래를 걷었고, 12-18부터 강사 모집은 수집 서버의 lecturer 칸이
 *  따로 모아 워크스페이스에만 보인다. 이 거르기는 공모전 요청문 넷의 제외 줄 뒤에 선 안전망이라 확실한 꼴만 빼고 애매하면 남긴다.
 *  더 실린 강사 모집은 지도에서 사람이 닫지만, 잘못 뺀 공모전은 다음 회차에 「이미 수집한 공고」로 걸러져 다시 오지 않기 때문이다.
 *  - 사람 꼴: 역할 낱말 뒤에 꾸밈말을 건너 모집 낱말이 오거나, 역할 낱말이나 인력 뒤에 풀 · 인재풀 · 은행(제) · 뱅크가 온다
 *    (풀 꼴은 뒤따르는 꾸밈말과 모집 낱말까지 한 꼴이라 「강사 인력풀 구성 공모」의 공모를 작품 낱말로 세지 않는다).
 *    역할 낱말: 강사, 교수자, 튜터, 멘토, 퍼실리테이터, 컨설턴트, 코치, 전문가, 전문 · 강의 · 교육 인력, 운영 · 수행 · 위탁 · 대행 기관.
 *    「비전문가」, 「비전문 인력」처럼 역할을 부정하는 말은 역할로 세지 않는다(「사진 공모전 비전문가 접수」는 공모전, 12-18 수집 서버 d 검수 GPT C).
 *    부정의 「비」는 낱말 첫머리(글 처음이나 한글이 아닌 글자 뒤)일 때만이다. 「정비전문가 · 설비전문가 · 예비전문가」의 「비」는 앞 낱말의 끝이라
 *    역할 그대로다(12-18 수집 서버 d r2 검수 GPT GA3).
 *    인력 뒤의 풀 꼴도 역할 뒤와 같다(인력풀 · 인력은행 · 인력뱅크).
 *    꾸밈말: 을 · 를, 재, 단 · 진, 연중 · 긴급 · 추가 · 공개 · 신규 · 상시 · 수시 · 예비 · 후보 · 후속 · 분야별 · 구성, N차 · N기 · N명 · N인,
 *    「및 ○○」. 모집 낱말: 모집, 채용, 위촉, 선정, 공모(공모전 아님), 등록, 신청, 접수. 가운뎃점이나 쉼표로 이은 역할(「강사·보조강사 1기 모집」)은
 *    끝 역할부터 꼴이 맞으므로 꾸밈말로 따로 두지 않는다.
 *  - 사람 꼴과 작품 낱말(공모전, 공모, 경진대회, 대회, 콘테스트, 챌린지, 어워드, 영화제, 페스티벌, 출품, 해커톤과 영어 contest, competition,
 *    award, festival, hackathon, challenge — 서버 공모전인가의 갈래 낱말과 같은 목록)이 한 제목에 있으면 뒤에 오는 쪽이
 *    갈래다. 한국어 공고 제목은 끝 낱말이 무엇을 하는 글인지 말한다. 「청소년 영상 공모전 사전교육 강사 모집」은 빼고 「AI 교육 강사 모집
 *    홍보영상 공모」는 남긴다. 사람 꼴 안의 「공모」(「강사 공모」, 「강사 인력풀 구성 공모」)는 그 꼴의 끝을 넘지 않으므로 갈래를 뒤집지 않는다
 *    (끝이 같으면 사람 모집으로 본다). 모집 낱말이 잇달아 오면(「운영기관 선정 공모」, 「강사은행 등록 공모」) 모두 한 꼴이다
 *    (12-18 수집 서버 d 검수 카본 C2 · C3).
 *  - 소괄호 · 대괄호 속(40자 안)은 같은 길이의 빈칸으로 비우고 가른다. 괄호 속 덧말은 갈래를 정하지 않는다. 「강사 모집 (공모전 수상 경력 우대)」는
 *    사람 모집이고 「AI 영상 공모전(멘토 모집 병행)」은 공모전이며, 「강사(코딩 분야) 모집」, 「강사 (재)모집」도 사람 모집이다.
 *    짝이 맞는 중첩 괄호는 안쪽부터 비워 바깥까지 비운다. 40자는 바깥 괄호 속 전체(비운 안쪽 포함)로 잰다(「AI 영상 공모전(멘토 모집(선택) 병행)」은
 *    공모전, 「AI 강사 모집(영상 공모전 수상자(대상) 우대)」은 사람 모집, 12-18 수집 서버 d 검수 GPT C).
 *  - 꾸밈말 하나하나는 한 가지로만 맞고, 「및」 뒤 낱말은 12자 안에서 띄어쓰기 · 괄호 · 글 끝 · 모집 낱말 앞에서만 끝난다. 그래서 220자 안의 어떤
 *    제목도 가르기가 곧바로 끝난다(12-18 c 검수 C1: 끝을 정하지 않은 「및」 꼴에서 220자 제목 하나가 2분 넘게 돌았다).
 *  꼴 밖의 표기(「강사 초빙」, 「[모집] AI 교육 강사」, 영어만 쓴 제목, 40자 넘는 괄호)와 「AI 교육 강사 공모전」처럼 제목만으로 가를 수 없는 글은 남긴다.
 *  꼴과 한계는 설계 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 7절 「수집 서버 대화 받기 · 앞 판 옮기기 잣대」의 고칠 것 7과 한계 10 ~ 14다. */
const 역할말 = '(?:강사|교수자|튜터|멘토|퍼실리테이터|컨설턴트|코치|(?<!(?:^|[^가-힣])비)전문가|(?:(?<!(?:^|[^가-힣])비)전문|강의|교육)\\s*인력|(?:운영|수행|위탁|대행)\\s*기관)';
const 모집말 = '(?:모집|채용|위촉|선정|공모(?!전)|등록|신청|접수)';
const 모집말들 = `${모집말}(?:\\s*${모집말})*`;
const 풀말 = '(?:인재\\s*(?:풀|뱅크)|풀|은행제?|뱅크|pool)';
const 꾸밈말 = '(?:\\s*(?:을|를|재|단|진|연중|긴급|추가|공개|신규|상시|수시|예비|후보|후속|분야별|구성|[0-9]+\\s*(?:차|기|명|인)'
  + `|및\\s*[^\\s()\\[\\]]{1,12}(?=[\\s(\\[]|$|${모집말})))*`;
const 사람식원천 = `${역할말}${꾸밈말}\\s*${모집말들}|${역할말}\\s*${풀말}(?:${꾸밈말}\\s*${모집말들})?|인력\\s*${풀말}(?:${꾸밈말}\\s*${모집말들})?`;
const 사람식 = new RegExp(사람식원천, 'i');
const 사람찾기 = new RegExp(사람식원천, 'gi');
const 작품찾기 = /공모전|공모|경진\s*대회|대회|콘테스트|챌린지|어워드|영화제|페스티벌|출품|해커톤|contest|competition|award|festival|hackathon|challenge/gi;
// 안쪽 괄호를 비우면 바깥 괄호 속에 괄호가 없어져 다음 차례에 비워진다. 한 차례마다 괄호 짝이 줄어드니 220자 제목에서 곧바로 끝난다.
const 괄호비우기 = (text) => {
  for (let 앞 = null, 지금 = text; ; ) {
    if (지금 === 앞) return 지금;
    앞 = 지금;
    지금 = 지금.replace(/\([^()]{0,40}\)|\[[^\[\]]{0,40}\]/g, (all) => ' '.repeat(all.length));
  }
};

/** 글에 사람 꼴이 있기만 하면 참. 서버가 카드의 갈래 칸에 쓴다(갈래는 요청문이 일곱 낱말 가운데 하나로 적게 해서 차례를 따지지 않는다). */
function 사람꼴인가(value) {
  return 사람식.test(String(value ?? ''));
}

/** 제목이 사람을 뽑는 글인가: 괄호 속을 비운 제목에 사람 꼴이 있고, 그 뒤에 작품 낱말이 오지 않는다. 제목은 보고서와 같이 220자로 다듬어 본다. */
function 사람모집제목인가(title) {
  const text = 괄호비우기(글(title));
  const 사람끝 = Math.max(-1, ...[...text.matchAll(사람찾기)].map((m) => m.index + m[0].length));
  if (사람끝 < 0) return false;
  const 작품끝 = Math.max(-1, ...[...text.matchAll(작품찾기)].map((m) => m.index + m[0].length));
  return 작품끝 <= 사람끝;
}

/** 강사 · 인력풀 모집 카드인가. 받아 둔 보고서(12-17 전에 공모전 칸이 일부러 모은 강사 모집 포함)의 강사 모집 카드도 공모 지도와 마감 알림에
 *  오르지 않게 읽을 때 뺀다. 영상 여부로 남기지 않는다: 작품을 받는 공모면 뒤에 오는 작품 낱말이 남기고, 강사 모집에 「영상: 예」가 붙어도 지도로 가지 않는다. */
const 강사모집카드 = (item) => 사람모집제목인가(item?.title);

function 보고서읽기(folder) {
  const dir = path.join(folder, 폴더이름);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => 보고서이름.test(name)).map((name) => {
    const record = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    const 읽은 = 보고서(record);
    return { ...읽은, items: 읽은.items.filter((item) => !강사모집카드(item)) };
  }).sort((a, b) => 회차시각(a) - 회차시각(b) || a.importedAt.localeCompare(b.importedAt) || a.reportId.localeCompare(b.reportId, 'en'));
}

function 합치기(통합, reports) {
  const items = (통합.items || []).map((item) => ({ ...item }));
  const existingCount = items.length;
  const keys = items.map(기존공고);
  const 더함 = (a, b) => [...new Set([...(a || []), ...(b || [])])];
  for (const report of reports) {
    const 시각 = 회차시각(report);
    const 시각글 = Number.isFinite(시각) ? new Date(시각).toISOString() : '';
    for (const raw of report.items) {
      const row = {
        ...raw,
        ...(typeof raw.accepting === 'boolean' && 시각글 && !raw.acceptingAt && { acceptingAt: 시각글 }),
        foundBy: [raw.geminiOnly ? 'gemini' : 찾은곳(report.finder) || 'grok'],
      };
      const matching = [];
      for (let i = 0; i < items.length; i++) {
        const current = items[i].grok_contest;
        if ((current && 동일공고(row, current)) || 동일공고(row, keys[i])) matching.push(i);
      }
      const [index, ...duplicates] = matching;
      if (index !== undefined) {
        if (row.onlyExisting && !items[index].grok_contest && !duplicates.some(i => items[i].grok_contest)) continue;
        let evidence = items[index].grok_contest;
        for (const other of duplicates.reverse()) {
          if (other < existingCount) continue;
          const 그쪽 = items[other].grok_contest;
          evidence = evidence ? { ...갱신(그쪽, evidence), foundBy: 더함(그쪽?.foundBy, evidence.foundBy) } : 그쪽;
          items.splice(other, 1);
          keys.splice(other, 1);
        }
        items[index].grok_contest = { ...갱신(evidence, row), foundBy: 더함(evidence?.foundBy, row.foundBy) };
      } else if (!row.onlyExisting) {
        const id = (row.geminiOnly ? 'gemini-contest:' : 'grok-contest:') + sha([row.organizer, row.title, row.edition, row.noticeId, row.officialUrl].join('\n')).slice(0, 20);
        keys.push(row);
        // 처음 받은 회차의 날짜 — 늦게 찾은 공고를 재는 데 쓴다(tools/공모늦음.js, 11-20).
        const 처음 = 회차시각(report);
        items.push({ id, title: row.title, grok_contest: row, ...(Number.isFinite(처음) && { grok_first_seen: new Date(처음 + 9 * 36e5).toISOString().slice(0, 10) }) });
      }
    }
  }
  return { ...통합, items };
}

module.exports = { 가져오기, 보고서읽기, 강사모집카드, 사람모집제목인가, 사람꼴인가, 합치기, 기존공고, 동일공고, 비교글, 주소, 사이트, 모음사이트, 본문, 날짜, 한국마감, 회차시각, 찾은곳 };
