'use strict';
/*
 * 오픈소스 조사의 모으기 · 거르기 · README · 확인(조사관_오픈소스_설계.md 4절, 5절, 6.2, 6.4). AI를 부르지 않는다.
 * - 울타리(4.2): 호스트 넷(github.com, api.github.com, raw.githubusercontent.com, huggingface.co), GET 하나, 쿠키와 로그인 없음,
 *   node https(앱 세션과 프록시를 타지 않는다), 요청 하나에 15초, 2MB, 넘겨주기는 넷 안에서 세 번까지. 403 · 429를 받은 호스트는 그 조사에서 다시 부르지 않는다.
 * - GitHub 한도(4.3): 한 번 조사에 API 40번. 검색 1, 저장소 상세 20, 새 저장소 주인 8, 짧은 목록 주인 6, README 대체 5.
 *   마지막 응답의 남은 수와 다시 차는 때를 cache.json에 적고, 남은 수가 몫보다 적으면 남은 수까지만 부른다. 저장소 상세와 계정은 사흘 기억한다.
 * - README 본문은 메모리에만 둔다. 결과 파일에는 인용, 숫자, 본문 지문만 남긴다.
 * 후보 꼴과 거름은 우리 도구(tools/수집/오픈소스조사.js)와 같다. 같은 입력에 같은 것이 빠지는지 tests/oss-collect.test.cjs가 본다.
 */
const https = require('node:https');
const { createHash } = require('node:crypto');
const F = require('./oss-filter.cjs');

const HOSTS = new Set(['github.com', 'api.github.com', 'raw.githubusercontent.com', 'huggingface.co']);
const UA = 'SolioOffice/1.0 (+https://synk.im)';
const REQUEST_MS = 15_000, MAX_BYTES = 2 * 1024 * 1024, MAX_REDIRECTS = 3;
const DAY = 86400e3, CACHE_MS = 3 * DAY;
const BUDGET = Object.freeze({ total: 40, search: 1, details: 20, newOwners: 8, shortOwners: 6, readmeApi: 5 });
const SOURCES = Object.freeze({ weekly: 'GitHub 뜨는 목록(주간)', daily: 'GitHub 뜨는 목록(일간)', new: 'GitHub 새 저장소', 'hf-model': '허깅페이스 모델', 'hf-space': '허깅페이스 Space' });
const README_CHARS = 5000, YOUNG_DAYS = 30;
/* 후보 id. 이름 첫 글자는 점이 아니다(「gh:../etc」를 받지 않는다). preload의 OFFICE_OSS_ID와 같다 */
const ID = /^(?:gh:[\w-][\w.-]{0,99}\/[\w-][\w.-]{0,99}|hf:(?:model|space):[\w-][\w.-]{0,99}\/[\w-][\w.-]{0,99})$/;
const fail = (code, detail) => Object.assign(new Error(code), { code, ...(detail ? { detail } : {}) });

const clip = (v, n = 220) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = s => { const n = Number(String(s ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? n : 0; };
const dayOf = s => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '');
const sha = s => createHash('sha256').update(String(s), 'utf8').digest('hex');

// ───────────── 울타리 ─────────────

/** GET 하나 → { status, headers, text }. 호스트 넷 밖이면 HOST. 시험은 get을 바꿔 끼운다 */
function httpGet(url, { accept = '*/*', signal } = {}) {
  return new Promise((resolve, reject) => {
    let hops = 0, done = false;
    const finish = (err, v) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); err ? reject(err) : resolve(v); };
    const timer = setTimeout(() => { req?.destroy(); finish(fail('TIMEOUT')); }, REQUEST_MS);
    const onAbort = () => { req?.destroy(); finish(fail('CANCELLED')); };
    if (signal?.aborted) return finish(fail('CANCELLED'));
    signal?.addEventListener('abort', onAbort, { once: true });
    let req;
    const go = target => {
      let u;
      try { u = new URL(target); } catch { return finish(fail('HOST')); }
      if (u.protocol !== 'https:' || !HOSTS.has(u.hostname) || u.username || u.password || (u.port && u.port !== '443')) return finish(fail('HOST'));
      req = https.request(u, { method: 'GET', agent: false, headers: { 'User-Agent': UA, Accept: accept, 'Accept-Encoding': 'identity' } }, res => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          if (++hops > MAX_REDIRECTS) return finish(fail('REDIRECTS'));
          let next;
          try { next = new URL(res.headers.location, u).href; } catch { return finish(fail('HOST')); }
          return go(next);
        }
        const parts = []; let size = 0;
        res.on('data', c => { size += c.length; if (size > MAX_BYTES) { res.destroy(); finish(fail('TOO_BIG')); return; } parts.push(c); });
        res.on('end', () => finish(null, { status, headers: res.headers, text: Buffer.concat(parts).toString('utf8') }));
        res.on('error', e => finish(fail('NET', e.code)));
      });
      req.on('error', e => finish(fail('NET', e.code)));
      req.end();
    };
    go(url);
  });
}

/* 프록시를 거쳐 나가는 PC인지(9.3 「모으지 못함(프록시)」). 값은 읽지 않고 있는지만 본다 */
const proxyEnv = (env = process.env) => ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy', 'all_proxy'].some(k => typeof env[k] === 'string' && env[k].trim());

/**
 * 한 번 조사의 부르개. 호스트 막힘, GitHub API 몫과 남은 수, 사흘 캐시를 맡는다.
 * cache: { repos: {이름: {at, v}}, users: {이름: {at, v}}, rate: {left, reset, at}, searchRate?: {left, reset, at} } — 부르는 쪽이 cache.json에서 읽어 넘기고 끝나면 쓴다.
 */
function createFetcher({ get = httpGet, cache = {}, now = Date.now, signal } = {}) {
  const c = { repos: {}, users: {}, rate: null, ...(cache && typeof cache === 'object' ? cache : {}) };
  for (const k of ['repos', 'users']) if (!c[k] || typeof c[k] !== 'object' || Array.isArray(c[k])) c[k] = {};
  const blocked = new Set();
  const used = { total: 0, search: 0, details: 0, newOwners: 0, shortOwners: 0, readmeApi: 0 };
  const rateOk = r => r && Number.isFinite(r.left) && Number.isFinite(r.reset);
  // 남은 수가 이번 몫보다 적으면 남은 수까지만 부른다. 다시 찰 때가 지났으면 몫 그대로다
  const start = rateOk(c.rate) && c.rate.reset * 1000 > now() ? Math.max(0, Math.min(BUDGET.total, c.rate.left)) : BUDGET.total;
  let allowed = start, limitedUntil = null, limited = false;
  const future = t => Number.isFinite(t) && t * 1000 > now();
  // 한도로 멈췄다고 적는다. 다시 차는 때는 아는 것 가운데 가장 늦은 것이고, 지난 시각은 쓰지 않는다(Fable 설계 검토 H)
  const markLimited = reset => { limited = true; if (future(reset)) limitedUntil = Math.max(limitedUntil || 0, reset); };
  async function raw(url, opts = {}) {
    const host = new URL(url).hostname;
    if (blocked.has(host)) throw fail('BLOCKED');
    const r = await get(url, { ...opts, signal });
    if (r.status === 403 || r.status === 429) {
      const h = r.headers || {};
      // 검색 한도만 다 쓴 403은 검색 갈래만 막는다. 같은 호스트의 상세와 계정은 core 한도라 그대로 부른다(설계 4.2의 예외)
      const searchOnly = String(h['x-ratelimit-resource'] || '') === 'search' && Number(h['x-ratelimit-remaining']) === 0;
      if (!searchOnly) blocked.add(host);
      throw Object.assign(fail('BLOCKED', String(r.status)), { headers: h, searchOnly });
    }
    return r;
  }
  /* GitHub API 한 번. 몫이 없으면 부르지 않고 null. core 한도와 검색 한도의 남은 수를 따로 적는다 */
  async function api(path, kind, { accept = 'application/vnd.github+json' } = {}) {
    // 갈래 몫(상세 20번 따위)에 닿은 것은 설계한 멈춤이라 한도로 알리지 않는다. GitHub가 준 남은 수가 모자랄 때만 다시 차는 때를 적는다
    if (used.total >= allowed) { if (allowed < BUDGET.total) markLimited(rateOk(c.rate) ? c.rate.reset : null); return { skipped: true }; }
    if (used[kind] >= BUDGET[kind]) return { skipped: true };
    // 검색 한도는 core와 따로 센다. 다 썼다는 답을 받았으면 다시 찰 때까지 검색을 부르지 않는다(GPT 다시 검수 GA8)
    if (kind === 'search' && rateOk(c.searchRate) && c.searchRate.left <= 0 && future(c.searchRate.reset)) { markLimited(c.searchRate.reset); return { skipped: true }; }
    used.total += 1; used[kind] += 1;
    let r;
    try { r = await raw('https://api.github.com' + path, { accept }); }
    catch (e) {
      // 막힌 답에도 남은 수 0과 다시 차는 때가 온다. 적어 두어야 다음 조사가 그 전에 다시 부르지 않는다(GPT 검수 GA7)
      if (e.code === 'BLOCKED') {
        if (!e.searchOnly) allowed = used.total;
        const h = e.headers || {}, left = Number(h['x-ratelimit-remaining']), reset = Number(h['x-ratelimit-reset']);
        const res = String(h['x-ratelimit-resource'] || 'core');
        if (Number.isFinite(left) && Number.isFinite(reset)) {
          if (res === 'core') c.rate = { left, reset, at: now() };
          else if (res === 'search') c.searchRate = { left, reset, at: now() };
        }
        // 다시 차는 때는 갈래와 상관없이 막힌 답이 준 것을 쓴다. 답에 없으면 캐시의 core 시각이 아직 앞일 때만 쓴다
        markLimited(Number.isFinite(reset) ? reset : rateOk(c.rate) ? c.rate.reset : null);
      }
      throw e;
    }
    const left = Number(r.headers['x-ratelimit-remaining']), reset = Number(r.headers['x-ratelimit-reset']);
    const resource = String(r.headers['x-ratelimit-resource'] || 'core');
    if (resource === 'core' && Number.isFinite(left) && Number.isFinite(reset)) {
      c.rate = { left, reset, at: now() };
      if (left <= 0) { allowed = used.total; markLimited(reset); }
    } else if (resource === 'search' && Number.isFinite(left) && Number.isFinite(reset)) c.searchRate = { left, reset, at: now() };
    return r;
  }
  const fresh = e => e && typeof e === 'object' && Number.isFinite(e.at) && now() - e.at < CACHE_MS && e.at <= now() + 5 * 60000;
  async function cached(bag, key, path, kind) {
    if (fresh(c[bag][key])) return c[bag][key].v;
    const r = await api(path, kind);
    if (r.skipped) return null;
    if (r.status !== 200) return null;
    let v; try { v = JSON.parse(r.text); } catch { return null; }
    c[bag][key] = { at: now(), v };
    return v;
  }
  /* 저장소 상세와 계정은 필요한 칸만 기억한다 */
  const repo = name => cached('repos', name, `/repos/${name}`, 'details').then(v => (v ? pickRepo(v) : null));
  const user = (name, kind) => cached('users', name, `/users/${name}`, kind).then(v => (v ? { created_at: v.created_at, public_repos: v.public_repos, followers: v.followers, type: v.type } : null));
  /* 캐시에 넣을 때 칸을 줄인다(cache.json이 커지지 않게) */
  function prune() {
    const cut = now() - CACHE_MS;
    for (const bag of ['repos', 'users']) for (const [k, e] of Object.entries(c[bag])) if (!e || !(e.at > cut)) delete c[bag][k];
    for (const [k, e] of Object.entries(c.repos)) c.repos[k] = { at: e.at, v: pickRepo(e.v) };
    for (const [k, e] of Object.entries(c.users)) c.users[k] = { at: e.at, v: e.v && { created_at: e.v.created_at, public_repos: e.v.public_repos, followers: e.v.followers, type: e.v.type } };
    if (c.searchRate && !(rateOk(c.searchRate) && c.searchRate.reset * 1000 > now())) delete c.searchRate;
    return c;
  }
  return {
    raw, api, repo, user, prune, blocked,
    get githubLeft() { return Math.max(0, allowed - used.total); },
    get used() { return { ...used }; },
    get limitedUntil() { return future(limitedUntil) ? limitedUntil : null; }, // 결과를 쓰는 때에 이미 지났으면 남기지 않는다(GPT 4차 GA4)
    get githubLimited() { return limited; },
    cache: c,
  };
}

// ───────────── 후보 꼴 ─────────────

/** GitHub 뜨는 목록 페이지의 HTML → [{ name, desc, lang, stars, gain }]. 공식 API가 없어 페이지를 읽는다. 꼴이 바뀌면 빈 줄이다 */
const entity = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const untag = s => entity(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
function parseTrending(html) {
  const rows = [];
  for (const part of String(html || '').split('<article class="Box-row">').slice(1)) {
    const name = /<h2 class="h3 lh-condensed">[\s\S]*?href="\/([\w.-]+\/[\w.-]+)"/.exec(part)?.[1];
    if (!name) continue;
    const starCell = part.split(`href="/${name}/stargazers"`)[1];
    rows.push({
      name,
      desc: untag(/<p class="col-9[^"]*">([\s\S]*?)<\/p>/.exec(part)?.[1]),
      lang: untag(/itemprop="programmingLanguage">([^<]*)</.exec(part)?.[1]),
      stars: starCell ? num(untag(starCell.slice(starCell.indexOf('>') + 1, starCell.indexOf('</a>')))) : 0,
      gain: num(/([\d,]+)\s+stars?\s+(?:today|this week|this month)/.exec(part)?.[1]),
    });
  }
  return rows;
}

/** GitHub 저장소 API 답 → 후보 칸. 라이선스는 spdx 이름(NOASSERTION은 「따로 적은 라이선스」) */
function pickRepo(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.full_name === undefined && r.desc !== undefined) return r; // 이미 줄인 값
  return {
    desc: clip(r.description || '', 300), lang: r.language || '', stars: Number(r.stargazers_count) || 0,
    license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : (r.license ? '따로 적은 라이선스' : ''),
    created: dayOf(r.created_at), createdAt: typeof r.created_at === 'string' ? r.created_at : '', pushed: dayOf(r.pushed_at), archived: r.archived === true, fork: r.fork === true,
    ghId: Number.isInteger(r.id) ? r.id : null,
    topics: Array.isArray(r.topics) ? r.topics.slice(0, 8).map(String) : [], owner: r.owner?.login || '', ownerType: r.owner?.type || '',
  };
}
const hfLicense = tags => (Array.isArray(tags) ? tags.find(t => /^license:/.test(t))?.slice(8) || '' : '');
function modelCandidate(m) {
  const tags = Array.isArray(m.tags) ? m.tags : [];
  const base = tags.find(t => /^base_model:(?!quantized:|finetune:|adapter:|merge:)/.test(t))?.slice(11) || '';
  const bases = [...new Set(tags.filter(t => /^base_model:/.test(t)).map(t => t.replace(/^base_model:(?:quantized:|finetune:|adapter:|merge:)?/, '')).filter(b => b && b !== m.id))];
  return {
    id: `hf:model:${m.id}`, source: 'hf-model', name: m.id, url: `https://huggingface.co/${m.id}`,
    task: m.pipeline_tag || '', library: m.library_name || '', base: base !== m.id ? base : '',
    likes: Number(m.likes) || 0, downloads: Number(m.downloads) || 0, trending: Number(m.trendingScore) || 0,
    license: hfLicense(tags), created: dayOf(m.createdAt), createdAt: typeof m.createdAt === 'string' ? m.createdAt : '', from: ['hf-model'], bases,
  };
}
function spaceCandidate(s) {
  const card = s.cardData && typeof s.cardData === 'object' ? s.cardData : {};
  return {
    id: `hf:space:${s.id}`, source: 'hf-space', name: s.id, url: `https://huggingface.co/spaces/${s.id}`,
    desc: [clip(card.title, 80), clip(card.short_description, 200)].filter(Boolean).join(' — '),
    sdk: s.sdk || '', mcp: Array.isArray(s.tags) && s.tags.includes('mcp-server'),
    likes: Number(s.likes) || 0, trending: Number(s.trendingScore) || 0,
    license: clip(card.license, 40) || hfLicense(s.tags), created: dayOf(s.createdAt), createdAt: typeof s.createdAt === 'string' ? s.createdAt : '', from: ['hf-space'],
  };
}
/* 여러 줄을 한 줄씩 번갈아 섞는다 — 뒤를 자를 때 한쪽만 남지 않게 */
function interleave(...lists) {
  const out = [];
  for (let i = 0; i < Math.max(0, ...lists.map(l => l.length)); i += 1) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}
async function pool(list, n, work) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (next < list.length) { const i = next; next += 1; await work(list[i]); }
  }));
}

// ───────────── 모으기 ─────────────

/**
 * 다섯 곳을 읽어 거르기 전 후보를 만든다 → { candidates, missed: [{source, code}], archived: [id] }.
 * 한 곳을 못 읽어도 나머지로 잇는다. 뜨는 목록에서 온 저장소는 상세를 한 번 더 읽는다(20번까지). 상세를 못 읽은 저장소는 detail:false다.
 */
/* 답 배열 속 빈칸이나 꼴이 어긋난 줄 하나가 다른 곳의 후보까지 지우지 않게 거른다(GPT 검수 GA16) */
const okEntry = m => !!m && typeof m === 'object' && typeof m.id === 'string';

async function collect({ fetcher, now = Date.now }) {
  const missed = [];
  const attempt = async (source, work) => {
    try { return await work(); }
    catch (e) { if (e.code === 'CANCELLED') throw e; missed.push({ source, code: e.code === 'BLOCKED' || e.code === 'LIMIT' ? 'BLOCKED' : e.code === 'FORMAT' ? 'FORMAT' : 'NET' }); return null; }
  };
  const page = async url => { const r = await fetcher.raw(url, { accept: 'text/html' }); if (r.status !== 200) throw fail('NET', String(r.status)); return r.text; };
  const json = async url => { const r = await fetcher.raw(url, { accept: 'application/json' }); if (r.status !== 200) throw fail('NET', String(r.status)); try { return JSON.parse(r.text); } catch { throw fail('FORMAT'); } };
  const since = new Date(now() - 14 * DAY).toISOString().slice(0, 10);
  const [weekly, daily, fresh, models, spaces] = await Promise.all([
    attempt('weekly', () => page('https://github.com/trending?since=weekly')),
    attempt('daily', () => page('https://github.com/trending?since=daily')),
    attempt('new', async () => {
      const r = await fetcher.api(`/search/repositories?q=${encodeURIComponent(`created:>${since} stars:>200`)}&sort=stars&order=desc&per_page=20`, 'search');
      if (r.skipped) throw fail('LIMIT');
      if (r.status !== 200) throw fail('NET', String(r.status));
      try { return JSON.parse(r.text); } catch { throw fail('FORMAT'); }
    }),
    attempt('hf-model', () => json('https://huggingface.co/api/models?sort=trendingScore&limit=25')),
    attempt('hf-space', () => json('https://huggingface.co/api/spaces?sort=trendingScore&limit=25&full=true')),
  ]);
  const gh = new Map();
  const put = (name, values, from) => {
    const id = `gh:${name}`;
    const prev = gh.get(id) || { id, source: 'github', name, url: `https://github.com/${name}`, from: [] };
    gh.set(id, { ...prev, ...Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '' && v !== 0 && v != null)), from: [...new Set([...prev.from, from])] });
  };
  const weekRows = parseTrending(weekly), dayRows = parseTrending(daily);
  if (weekly && !weekRows.length) missed.push({ source: 'weekly', code: 'FORMAT' });
  if (daily && !dayRows.length) missed.push({ source: 'daily', code: 'FORMAT' });
  for (const r of weekRows) put(r.name, { desc: r.desc, lang: r.lang, stars: r.stars, weekStars: r.gain }, 'weekly');
  for (const r of dayRows) put(r.name, { desc: r.desc, lang: r.lang, stars: r.stars, dayStars: r.gain }, 'daily');
  for (const r of (Array.isArray(fresh?.items) ? fresh.items : [])) if (typeof r?.full_name === 'string') put(r.full_name, pickRepo(r), 'new');
  // 뜨는 목록에서 온 저장소는 라이선스 · 마지막 올림 · 보관 여부가 없어 저장소마다 한 번 더 읽는다
  await pool([...gh.values()].filter(c => !c.pushed), 6, async c => {
    let r = null;
    try { r = await fetcher.repo(c.name); } catch (e) { if (e.code === 'CANCELLED') throw e; r = null; }
    if (r) gh.set(c.id, { ...c, ...Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== '' && (k !== 'desc' || !c.desc))) });
  });
  const ghAll = [...gh.values()].map(c => ({ ...c, detail: !!c.pushed }));
  const archived = ghAll.filter(c => c.archived).map(c => c.id);
  const candidates = interleave(ghAll.filter(c => !c.archived), (Array.isArray(models) ? models : []).filter(okEntry).map(modelCandidate), (Array.isArray(spaces) ? spaces : []).filter(okEntry).map(spaceCandidate))
    .filter(c => ID.test(c.id));
  return { candidates, missed, archived };
}

// ───────────── 거르기 ─────────────

const FILTER_KIND = Object.freeze({ word: '해로운 낱말이 든 것', clone: '같은 것을 베낀 무리', newAccount: '갓 만든 빈 계정 무리', archived: '보관된 저장소' });
const ownerOf = c => c.name.split('/')[0];
const restOf = c => c.name.split('/')[1] || c.name;

/**
 * 거름(5절) → { kept, filtered: [{id, kind, reason}], accounts }. 우리 도구의 거르기와 같은 차례다.
 * ① 거름 낱말 ② 복제 무리(곳마다) ③ 갓 만든 빈 계정 무리(「새 저장소」로만 온 GitHub 저장소의 주인 계정). accountOf(주인) → /users 답 또는 null.
 */
async function filterCandidates(candidates, { accountOf = async () => null, archived = [] } = {}) {
  const filtered = archived.map(id => ({ id, kind: 'archived', reason: FILTER_KIND.archived }));
  const drop = (list, why) => list.filter(c => { const r = why(c); if (r) filtered.push({ id: c.id, ...r }); return !r; });
  let kept = drop(candidates, c => {
    const hits = F.blockedWords([c.name, c.desc, ...(c.topics || []), c.task, c.base].filter(Boolean).join(' '));
    return hits.length ? { kind: 'word', reason: `거름 낱말: ${hits[0].group}` } : null;
  });
  const rowsBy = {
    github: c => ({ name: restOf(c), desc: c.desc || '' }),
    'hf-model': c => ({ name: restOf(c), desc: '', bases: (c.bases || []).map(b => `hf:model:${b}`) }),
    'hf-space': c => ({ name: '', desc: c.desc || '' }),
  };
  for (const [source, row] of Object.entries(rowsBy)) {
    const original = F.cloneGroups(kept.filter(c => c.source === source).map(c => ({ key: c.id, owner: ownerOf(c), created: c.created || '', ...row(c) })));
    kept = drop(kept, c => (original.has(c.id) ? { kind: 'clone', reason: `복제 무리: ${original.get(c.id)}와 같은 것` } : null));
  }
  const newOnly = kept.filter(c => c.source === 'github' && c.from.length === 1 && c.from[0] === 'new');
  const accounts = {};
  await pool([...new Set(newOnly.map(ownerOf))], 6, async owner => {
    try { const u = await accountOf(owner); if (u) accounts[owner] = u; } catch { /* 못 읽은 계정은 이 거름을 건너뛴다 */ }
  });
  const empty = F.newAccountGroups(newOnly.map(c => ({ key: c.id, created: c.created, account: F.accountOf(accounts[ownerOf(c)]) })));
  kept = drop(kept, c => (empty.has(c.id) ? { kind: 'newAccount', reason: FILTER_KIND.newAccount } : null));
  return { kept, filtered, accounts };
}

/** 거른 수 한 줄(9.3). 0개인 갈래는 빼고 쓴다 */
function filteredLine(filtered) {
  if (!filtered.length) return '';
  const n = k => filtered.filter(x => x.kind === k).length;
  const parts = Object.entries(FILTER_KIND).filter(([k]) => n(k)).map(([k, label]) => `${label} ${n(k)}개`);
  return `모으면서 ${filtered.length}개를 걸렀습니다. ${parts.join(', ')}입니다.`;
}

// ───────────── 후보 줄 ─────────────

const thousand = n => (Number.isFinite(n) ? Number(n).toLocaleString('en-US') : '?');
/** 지시문에 넣는 후보 한 줄. id가 맨 앞이다(우리 도구의 후보줄과 같은 꼴) */
function candidateLine(c, descChars = 160) {
  const cells = [c.id];
  if (c.source === 'github') {
    cells.push(c.lang || '언어 모름');
    cells.push([`별 ${thousand(c.stars)}`, c.weekStars ? `이번 주 +${thousand(c.weekStars)}` : '', c.dayStars ? `오늘 +${thousand(c.dayStars)}` : '', c.created ? `만든 날 ${c.created}` : ''].filter(Boolean).join(' · '));
    cells.push(c.license || '라이선스 모름');
    cells.push(clip(c.desc, descChars) || '(설명 없음)');
  } else if (c.source === 'hf-model') {
    cells.push([c.task, c.library].filter(Boolean).join(' · ') || '갈래 모름');
    cells.push(`좋아요 ${thousand(c.likes)} · 내려받기 ${thousand(c.downloads)}${c.created ? ` · 만든 날 ${c.created}` : ''}`);
    cells.push(c.license || '라이선스 모름');
    cells.push(c.base ? `바탕 모델 ${c.base}` : '(설명은 모델 카드에)');
  } else {
    cells.push([c.sdk, c.mcp ? 'MCP 서버' : ''].filter(Boolean).join(' · ') || 'Space');
    cells.push(`좋아요 ${thousand(c.likes)}${c.created ? ` · 만든 날 ${c.created}` : ''}`);
    cells.push(c.license || '라이선스 모름');
    cells.push(clip(c.desc, descChars) || '(설명 없음)');
  }
  return cells.map(x => String(x).replace(/\|/g, '/').replace(/[\r\n]+/g, ' ')).join(' | ');
}

// ───────────── README ─────────────

/** README나 모델 카드 원문 → { text, hash } 또는 null. GitHub는 raw의 이름 넷을 보고, 없으면 API /readme를 한 번 부른다(4.3) */
async function readmeOf(c, fetcher) {
  const tryRaw = async url => {
    try { const r = await fetcher.raw(url, { accept: 'text/plain' }); return r.status === 200 && r.text.trim() ? r.text : null; }
    catch (e) { if (e.code === 'CANCELLED') throw e; return null; }
  };
  let text = null;
  if (c.source === 'github') {
    for (const n of ['README.md', 'readme.md', 'Readme.md', 'README']) { text = await tryRaw(`https://raw.githubusercontent.com/${c.name}/HEAD/${n}`); if (text) break; }
    if (!text) {
      try { const r = await fetcher.api(`/repos/${c.name}/readme`, 'readmeApi', { accept: 'application/vnd.github.raw' }); if (!r.skipped && r.status === 200 && r.text.trim()) text = r.text; }
      catch (e) { if (e.code === 'CANCELLED') throw e; }
    }
  } else if (c.source === 'hf-model') text = await tryRaw(`https://huggingface.co/${c.name}/raw/main/README.md`);
  else if (c.source === 'hf-space') text = await tryRaw(`https://huggingface.co/spaces/${c.name}/raw/main/README.md`);
  return text ? { text, hash: sha(text) } : null;
}

/** 조사관에게 건넬 README(6.2): 머리 YAML, HTML 꼬리표, 그림, 배지 줄을 빼고 고리는 글만 남기고, 코드 덩이는 앞 여덟 줄만. 5천 자까지 */
function shrinkReadme(text, max = README_CHARS) {
  let s = String(text || '').replace(/\r\n?/g, '\n');
  s = s.replace(/^---\n[\s\S]*?\n---\n/, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, body) => { const lines = body.split('\n'); return '```\n' + lines.slice(0, 8).join('\n') + (lines.length > 9 ? '\n…' : '') + '\n```'; });
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  s = s.replace(/<img\b[^>]*>/gi, '').replace(/<\/?[a-z][^>]*>/gi, ' ');
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  // 배지 줄은 그림과 고리를 뺀 뒤 괄호 · 막대만 남는다. 그런 줄을 지운다
  s = s.split('\n').filter(l => !l.trim() || !/^[\s[\]|·•-]*$/.test(l)).join('\n');
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return s.slice(0, max);
}

/* 인용을 견줄 때 쓰는 글자 고르기(6.4). README와 인용 양쪽에 같게 쓴다.
   글자를 지우지 않고 바꾸기만 한다(엔티티, 굽은 따옴표, 공백 접기, 소문자). 마크다운은 해석하지 않는다.
   마크다운을 걷어 내는 규칙은 고칠 때마다 보이는 글자를 지우거나 붙이는 틈이 새로 나왔다(GPT 5 ~ 8차).
   그래서 인용은 README 파일 원문에 그 글자들이 그 차례로 있어야 한다. 줄바꿈만 공백으로 본다.
   링크나 기호를 빼고 베낀 인용은 맞지 않아 그 추천이 빠진다. 놓침 한 방향이다 */
function evenChars(s) {
  return String(s || '').normalize('NFC')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'")
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
/* 낱말 토막 번호. 토막은 글자와 숫자의 이어짐이고, 숫자 사이의 점과 쉼표는 토막 안이다(「3.12」, 「12,000」). 토막 밖은 -1 */
function tokenIds(r) {
  const ids = new Int32Array(r.length).fill(-1), word = /[\p{L}\p{N}]/u, digit = /\p{N}/u;
  let n = 0;
  for (let i = 0; i < r.length;) {
    if (!word.test(r[i])) { i++; continue; }
    let j = i;
    while (j < r.length && (word.test(r[j]) || ((r[j] === '.' || r[j] === ',') && digit.test(r[j - 1] || '') && digit.test(r[j + 1] || '')))) ids[j++] = n;
    n++; i = j;
  }
  return ids;
}
/** 인용이 README 원문에 그대로 있는지 → { ok, reason }. 고른 인용이 20자 이상, 낱말 넷 이상이어야 견준다.
 *  일치 구간의 시작이나 끝이 낱말 토막 안쪽에 떨어지면 끊긴 일치라 받지 않는다(「python 3.」 ⊂ 「python 3.12」, Fable 설계 검토 F) */
function quoteCheck(quote, readme) {
  const q = evenChars(quote);
  if (q.length < 20 || q.split(' ').filter(Boolean).length < 4) return { ok: false, reason: '인용이 너무 짧음' };
  const r = evenChars(readme);
  let ids = null;
  for (let at = r.indexOf(q); at >= 0; at = r.indexOf(q, at + 1)) {
    ids = ids || tokenIds(r);
    const end = at + q.length;
    const cutBefore = at > 0 && ids[at] >= 0 && ids[at - 1] === ids[at];
    const cutAfter = end < r.length && ids[end] >= 0 && ids[end - 1] === ids[end];
    if (!cutBefore && !cutAfter) return { ok: true };
  }
  return { ok: false, reason: '인용을 README에서 찾지 못함' };
}

// ───────────── 라이선스 ─────────────

const COMMERCIAL = new Set(['mit', 'apache-2.0', 'bsd-2-clause', 'bsd-3-clause', 'isc', 'mpl-2.0', 'unlicense', 'cc0-1.0', 'cc-by-4.0', 'zlib', '0bsd']);
const CONDITIONAL = /^(?:a|l)?gpl(?:-|$)|^cc-by-sa(?:-|$)|^busl-1\.1$|^sspl-1\.0$|^elastic-2\.0$|openrail|^llama\d*(?:[.-]|$)|^gemma(?:[.-]|$)|^other$/;
/** 라이선스 이름 → 갈래(6.4). 비상업을 먼저 본다(cc-by-nc가 cc-by로 읽히지 않게). 목록 밖은 모두 확인 필요 */
function licenseKind(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n || ['unknown', 'noassertion', '따로 적은 라이선스'].includes(n)) return '확인 필요';
  if (/(?:^|[^a-z0-9])nc(?:[^a-z0-9]|$)|non[-_ ]?commercial|^cc-by-n[cd]|^cc-by-nc/.test(n)) return '확인 필요';
  if (COMMERCIAL.has(n)) return '상업 이용 됨';
  if (CONDITIONAL.test(n)) return '조건 있음';
  return '확인 필요';
}
/** 후보 → { name, from, label, says }. 출처를 붙인다. GitHub 값은 코드의 라이선스라 모델 가중치와 다를 수 있다 */
function licenseOf(c) {
  const name = clip(c.license || '', 60);
  const from = c.source === 'github' ? 'github' : 'huggingface';
  const label = licenseKind(name);
  const says = `${name || '적힌 라이선스 없음'} · ${from === 'github' ? 'GitHub에 적힌 코드 라이선스' : '허깅페이스에 적힌 라이선스'}`;
  return { name, from, label, says };
}

// ───────────── 주인 계정과 계획 맡기기 ─────────────

/** 짧은 목록 GitHub 저장소의 주인(6.2) → 'ok' | 'new' | 'unknown'. 조직 계정은 ok다 */
function ownerStatus(account, now = Date.now()) {
  if (!account || typeof account !== 'object' || !account.type) return 'unknown';
  if (account.type !== 'User') return 'ok';
  const joined = Date.parse(account.created_at);
  if (!Number.isFinite(joined)) return 'unknown';
  if (now - joined <= YOUNG_DAYS * DAY) return 'new';
  if ((account.public_repos ?? 99) <= 3 && (account.followers ?? 99) <= 3) return 'new';
  return 'ok';
}
const ageDays = (created, now = Date.now()) => { const t = Date.parse(created); return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null; };

/** 계획 맡기기를 세울지(10절) → 'ok' | 'level1' | 'young' | 'owner' | 'license'. 앞의 까닭이 먼저다 */
function planState({ level, candidate, owner, license, now = Date.now() }) {
  if (level === 1) return 'level1';
  if (candidate.source === 'github') {
    // 날짜로 자르지 않은 만든 때로 잰다(GPT 검수 GA8)
    const age = ageDays(candidate.createdAt || candidate.created, now);
    if (age == null || age < YOUNG_DAYS) return 'young';
    if (owner !== 'ok') return 'owner';
  }
  if (license.label === '확인 필요') return 'license';
  return 'ok';
}

/** 카드에 싣는 숫자 한 줄의 값(코드가 읽은 값뿐) */
function numbersOf(c, now = Date.now()) {
  if (c.source === 'github') return { stars: c.stars || 0, weekStars: c.weekStars || 0, dayStars: c.dayStars || 0, pushed: c.pushed || '', created: c.created || '', ageDays: ageDays(c.createdAt || c.created, now) };
  return { likes: c.likes || 0, downloads: c.downloads || 0, created: c.created || '', ageDays: ageDays(c.createdAt || c.created, now) };
}

module.exports = {
  HOSTS, UA, BUDGET, SOURCES, FILTER_KIND, ID, README_CHARS,
  httpGet, proxyEnv, createFetcher, parseTrending, pickRepo, modelCandidate, spaceCandidate, interleave,
  collect, filterCandidates, filteredLine, candidateLine, readmeOf, shrinkReadme, evenChars, quoteCheck,
  licenseKind, licenseOf, ownerStatus, ageDays, planState, numbersOf,
};
