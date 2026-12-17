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

function 동일공고(a, b, { 지도대조 = false } = {}) {
  const 주최 = (value) => 비교글(글(value).replace(/^\((?:주|사|재)\)\s*/, '').replace(/\s+[（(].*$/, ''));
  const hostA = 주최(a.organizer), hostB = 주최(b.organizer);
  const editionA = 비교글(a.edition), editionB = 비교글(b.edition);
  if (editionA && editionB && editionA !== editionB) return false;
  const idA = 비교글(a.noticeId), idB = 비교글(b.noticeId);
  if (idA && idB && idA !== idB) return false;
  const urls = (item) => [item.officialUrl, item.discoveryUrl, ...(item.urls || [])].map(주소).filter(url => {
    if (!url) return false;
    const page = new URL(url);
    const last = page.pathname.split('/').filter(Boolean).at(-1) || '';
    if (last && !/^(?:(?:bbs|board|notice|contest|article|post|news)?list|index|search|bbs|board|notices?|contests?)(?:\.[a-z0-9]+)?$/i.test(last)) return true;
    // 게시판, 검색, 페이지 번호는 공고 하나를 식별하지 못한다.
    return [...page.searchParams].some(([key, value]) => value && /^(?:article_?(?:no|id|sn)|ntt_?(?:id|sn)|wr_id|post_?id|idx|bbscttSn|doc_?id)$/i.test(key) ||
      /^(?:id|p|no|seq|sn)$/i.test(key) && /\d/.test(value));
  });
  const left = urls(a);
  // 한 모음 기사에서 소개한 서로 다른 대회를 합치지 않는다. 주소 단독 일치는 공식 상세 주소에만 쓴다.
  const official = [주소(a.officialUrl), 주소(b.officialUrl)].filter(Boolean);
  if (urls(b).some((url) => left.includes(url) && official.includes(url))) return true;
  if (hostA && hostB && hostA !== hostB) return false;
  if (idA && idB) return !!(hostA || hostB);
  const title = 비교글(a.title), otherTitle = 비교글(b.title);
  if (title.length >= 6 && title === otherTitle) return true;
  if (!지도대조 || !지도연도별칭(a.title, b.title)) return false;
  return official.some(url => {
    const page = new URL(url);
    if (page.pathname !== '/' || page.search || 모음사이트.test(사이트(url))) return false;
    return [a, b].every(item => [item.officialUrl, ...(item.urls || [])].some(value => 주소(value) === url));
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

/** 강사 · 인력풀 모집 공고인가. 12-17 유호님 「일단 강사 모집 지원은 없애자」로 수집 갈래를 걷었고,
 *  그 전에 받아 둔 보고서의 강사 모집 카드도 공모 지도와 마감 알림에 오르지 않게 읽을 때 뺀다(영상 출품 카드는 건드리지 않는다). */
const 강사모집제목 = /강사\s*(?:모집|풀|인력\s*풀|위촉|등록)|인력\s*풀|(?:전문가|컨설턴트|멘토)\s*(?:풀|모집|위촉)|운영\s*기관\s*모집/;
const 강사모집카드 = (item) => item?.video !== true && 강사모집제목.test(item?.title || '');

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

module.exports = { 가져오기, 보고서읽기, 강사모집카드, 합치기, 기존공고, 동일공고, 비교글, 주소, 사이트, 모음사이트, 본문, 날짜, 한국마감, 회차시각, 찾은곳 };
