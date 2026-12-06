// 일터 체험 현장 데이터의 채용공고 수집기.
//   node tools/path일터현장/collect-jds.mjs --job hotel-front|trade-office|pilot [--limit 40] [--out .tmp/path-reality]
// 사람인 공개 검색 목록과 공고 상세, 원티드 공개 공고를 읽어 원자료를 --out 폴더(git 밖)에 두고,
// 직종 틀(profiles.mjs)의 신호별 건수와 비율을 요약 JSON으로 찍는다.
// 원자료에는 상호가 남으니 저장소 안으로 옮기지 않는다. reality/*.json에는 비율과 재창작한 문장만 쓴다.
// aggregateJds와 parseSaraminListHtml은 네트워크 없이 시험할 수 있는 순수 함수다.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JOB_PROFILES, PILOT_JOBS, sanitizeSnippet } from './profiles.mjs';

/** 본문이 이 길이보다 짧으면 「본문 확보」로 세지 않는다(목록 한 줄만 받은 공고). */
export const TEXT_RICH_MIN = 200;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const decode = (value) => value
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
/** 태그를 걷어 내고 공백을 한 칸으로 모은 글. 줄바꿈이 필요한 본문은 htmlToText를 쓴다. */
const strip = (html) => decode(String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
export function htmlToText(html) {
  const blocky = String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h\d)[^>]*>/gi, '\n');
  return decode(blocky.replace(/<[^>]*>/g, ' ')).split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

/**
 * 사람인 검색 결과 쪽(HTML)에서 공고 줄을 뽑는다.
 * 돌려주는 줄: { source: 'saramin', id, title, company, condition, sector }. 상호(company)는 원자료에만 쓰고 공개 글에 옮기지 않는다.
 */
export function parseSaraminListHtml(html) {
  const out = [], seen = new Set();
  const chunks = String(html || '').split(/<div\s+class="item_recruit"/).slice(1);
  for (const chunk of chunks) {
    const id = (chunk.match(/^[^>]*\bvalue="(\d+)"/) || [])[1];
    if (!id || seen.has(id)) continue;
    const titleTag = chunk.match(/<h2[^>]*class="job_tit"[^>]*>[\s\S]*?<a\b([^>]*)>([\s\S]*?)<\/a>/);
    const title = titleTag ? decode(((titleTag[1].match(/\btitle="([^"]*)"/) || [])[1]) || strip(titleTag[2])).trim() : '';
    const company = strip((chunk.match(/<strong[^>]*class="corp_name"[^>]*>([\s\S]*?)<\/strong>/) || [])[1]);
    const condition = strip((chunk.match(/<div[^>]*class="job_condition"[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
    const sector = strip((chunk.match(/<div[^>]*class="job_sector"[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
    if (!title) continue;
    seen.add(id);
    out.push({ source: 'saramin', id, title, company, condition, sector });
  }
  return out;
}

/**
 * 공고 줄을 직종 틀의 신호로 센다. 비율의 분모는 본문을 확보한 공고(text가 TEXT_RICH_MIN자 이상)다.
 * rows: [{ text, title?, condition? }], patterns: [{ id, label, re }].
 * 돌려주는 값: { fetched, textRich, stats: { <id>: { label, count, pct } } }.
 */
export function aggregateJds(rows, patterns) {
  const list = Array.isArray(rows) ? rows : [];
  const rich = list.filter((row) => typeof row?.text === 'string' && row.text.trim().length >= TEXT_RICH_MIN);
  const stats = {};
  for (const { id, label, re } of patterns || []) {
    const test = new RegExp(re.source, re.flags.replace(/g/g, ''));
    const count = rich.filter((row) => test.test([row.title, row.condition, row.text].filter(Boolean).join('\n'))).length;
    stats[id] = { label, count, pct: rich.length ? Math.round((count / rich.length) * 100) : 0 };
  }
  return { fetched: list.length, textRich: rich.length, stats };
}

/** 줄마다 신호에 걸린 짧은 대목을 비식별해 모은다. 문장을 다시 쓸 때 참고하는 용도이고, 그대로 옮겨 싣지 않는다. */
export function signalSnippets(rows, patterns, { perSignal = 5 } = {}) {
  const out = {};
  for (const { id, re } of patterns || []) {
    const test = new RegExp(re.source, re.flags.replace(/g/g, ''));
    out[id] = [];
    for (const row of rows || []) {
      if (out[id].length >= perSignal || typeof row?.text !== 'string') break;
      const line = row.text.split('\n').find((part) => test.test(part));
      if (line) out[id].push(sanitizeSnippet(line, { names: [row.company], maxLength: 120 }));
    }
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function getText(url) {
  const response = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/json' } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

async function collectSaramin(query, limit, gap) {
  const rows = [];
  for (let page = 1; rows.length < limit && page <= 5; page += 1) {
    const url = `https://www.saramin.co.kr/zf_user/search/recruit?searchword=${encodeURIComponent(query)}&recruitPage=${page}&recruitPageCount=40`;
    const found = parseSaraminListHtml(await getText(url));
    if (!found.length) break;
    rows.push(...found);
    await sleep(gap);
  }
  const picked = rows.slice(0, limit);
  for (const row of picked) {
    try {
      const detail = await getText(`https://www.saramin.co.kr/zf_user/jobs/relay/view-detail?rec_idx=${row.id}&rec_seq=0`);
      row.text = htmlToText(detail);
    } catch (error) { row.text = ''; row.error = String(error.message || error); }
    row.detailLen = row.text.length;
    await sleep(gap);
  }
  return picked;
}

// 원티드는 공개 API가 자주 막힌다(2026-12-06 curl은 403). 막히면 경고만 남기고 사람인 자료로 센다.
async function collectWanted(query, limit, gap) {
  const rows = [];
  try {
    const list = JSON.parse(await getText(`https://www.wanted.co.kr/api/v4/jobs?country=kr&job_sort=job.latest_order&locations=all&years=-1&limit=${Math.min(limit, 100)}&offset=0&query=${encodeURIComponent(query)}`));
    for (const item of (list.data || []).slice(0, limit)) {
      await sleep(gap);
      try {
        const job = JSON.parse(await getText(`https://www.wanted.co.kr/api/v4/jobs/${item.id}`)).job || {};
        const detail = job.detail || {};
        const text = [detail.intro, detail.main_tasks, detail.requirements, detail.preferred_points].filter(Boolean).join('\n');
        rows.push({ source: 'wanted', id: String(item.id), title: item.position || job.position || '', company: item.company?.name || '', condition: '', sector: '', text, detailLen: text.length });
      } catch (error) { rows.push({ source: 'wanted', id: String(item.id), title: item.position || '', company: '', text: '', error: String(error.message || error) }); }
    }
  } catch (error) { console.warn(`원티드 「${query}」를 읽지 못했어요(${error.message}). 사람인 자료로만 셉니다.`); }
  return rows;
}

export async function collectJob(profile, { limit = 40, gap = 1200 } = {}) {
  // --limit은 직종 하나의 전체 건수다. 검색어마다 고르게 나누고, 겹친 공고를 뺀 뒤 limit으로 자른다.
  const rows = [], seen = new Set();
  const perQuery = Math.max(1, Math.ceil(limit / Math.max(1, profile.queries.saramin.length + profile.queries.wanted.length)));
  for (const query of profile.queries.saramin) for (const row of await collectSaramin(query, perQuery, gap)) if (!seen.has(`s${row.id}`)) { seen.add(`s${row.id}`); rows.push(row); }
  for (const query of profile.queries.wanted) for (const row of await collectWanted(query, perQuery, gap)) if (!seen.has(`w${row.id}`)) { seen.add(`w${row.id}`); rows.push(row); }
  return rows.slice(0, limit);
}

function parseArgs(argv) {
  const args = { job: '', limit: 40, out: '.tmp/path-reality' };
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index], value = argv[index + 1];
    if (key === '--job') { args.job = value; index += 1; }
    else if (key === '--limit') { args.limit = Number(value); index += 1; }
    else if (key === '--out') { args.out = value; index += 1; }
    else throw new Error(`모르는 인자예요: ${key}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const ids = args.job === 'pilot' ? PILOT_JOBS : [args.job];
  if (!ids.length || ids.some((id) => !JOB_PROFILES[id])) throw new Error(`--job은 ${[...Object.keys(JOB_PROFILES), 'pilot'].join(' | ')} 가운데 하나예요.`);
  if (!(Number.isInteger(args.limit) && args.limit > 0 && args.limit <= 200)) throw new Error('--limit은 1~200 사이 정수예요.');
  const out = path.resolve(args.out);
  if (!/[\\/]\.tmp[\\/]/.test(`${out}${path.sep}`)) throw new Error('--out은 저장소 밖으로 나가지 않는 .tmp 아래 폴더여야 해요(원자료에 상호가 남아요).');
  await mkdir(out, { recursive: true });
  const summary = { collectedAt: new Date().toISOString(), jobs: {} };
  for (const id of ids) {
    const profile = JOB_PROFILES[id];
    console.error(`${id}: 공고를 모으는 중이에요(최대 ${args.limit}건)…`);
    const rows = await collectJob(profile, { limit: args.limit });
    await writeFile(path.join(out, `${id}-raw.json`), `${JSON.stringify(rows, null, 1)}\n`);
    summary.jobs[id] = { ...aggregateJds(rows, profile.signals), snippets: signalSnippets(rows, profile.signals) };
  }
  await writeFile(path.join(out, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, (key, value) => (key === 'snippets' ? undefined : value), 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message || error); process.exit(1); });
}
