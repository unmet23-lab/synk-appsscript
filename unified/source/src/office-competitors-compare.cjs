'use strict';

const {changeSentence, places, particle} = require('./office-competitors-model.mjs');
// Lasting reasons give the same result when retried. "robots" is only a real Disallow (office-page-fetch).
const permanent = new Set(['blocked', 'login', 'robots', 'script_only', 'list_page']);
const numbers = [
  {field: 'price', group: 'priceNumbers', value: f => f.price?.value},
  {field: 'shipping.freeOver', group: 'shipNumbers', value: f => f.shipping?.freeOver},
  {field: 'shipping.fee', group: 'shipNumbers', value: f => f.shipping?.fee}
];

function record(row) {
  // Allowlist the evidence that can be written. Full HTML, prompts and candidate labels stay in memory.
  const {owner, page, key, kind, status, http, finalUrl, textHash, fields = {}} = row;
  const saved = {owner, page, key, kind, status, http, finalUrl, textHash, fields, baseline: null};
  if (row.reason === 'SECRET_DETECTED') {
    saved.reason = row.reason;
    if (row.status === 'ok') saved.partialComparison = true;
  }
  for (const k of ['priceNumbers', 'shipNumbers']) {
    const all = row[k] || [];
    saved[k] = all.slice(0, 300);
    saved[k + 'Truncated'] = all.length > 300 || Boolean(row[k + 'Truncated']);
  }
  return saved;
}

function previousEvidence(last, field, group) {
  if (last?.evidence?.[field]) return last.evidence[field];
  if (!last) return null;
  const values = last[group];
  // A legacy list at its limit cannot prove that a number was absent.
  return {readId: last.readId, numbers: values || [], truncated: !Array.isArray(values) || (last[group + 'Truncated'] ?? values.length >= 300)};
}

// Some storefronts reuse one detail path for their whole catalogue. Keep the page key stable
// and compare the storefront's product number separately from tracking and campaign parameters.
function productNumber(finalUrl) {
  if (!URL.canParse(finalUrl)) return null;
  const url = new URL(finalUrl);
  const parts = [];
  for (const [name, value] of url.searchParams) {
    const key = name.toLowerCase();
    if (key !== 'product_no' && key !== 'goodsno' && !(key === 'idx' && /\/shop_view\/?$/i.test(url.pathname))) continue;
    if (/^\d+$/.test(value)) parts.push(key + '=' + value);
  }
  return parts.length ? parts.sort().join('&') : null;
}

function comparePage(row, saved, oldPage, readId, changes) {
  const product = row.kind === 'product';
  const number = product ? productNumber(row.finalUrl) : null;
  // An older product baseline with no marker cannot identify which product it measured.
  const same = oldPage && oldPage.key === row.key && (!product || oldPage.productNumber === number);
  const old = same ? oldPage.lastGood : null;
  const current = row.fields || {}, prior = old?.fields || {};
  const merged = {...prior, ...current};
  if (current.shipping) merged.shipping = {...prior.shipping, ...current.shipping};
  const good = {...old, readId, fields: merged, evidence: {}};
  saved.baseline = old?.readId || null;

  for (const {field, group, value} of numbers) {
    const now = value(current), was = value(prior);
    const previous = previousEvidence(old, field, group);
    if (old && Number.isSafeInteger(was) !== Number.isSafeInteger(now)) saved.partialComparison = true;
    if (now === undefined) {
      // A successful price reading need not contain a usable shipping quote (and conversely).
      if (Number.isSafeInteger(was) && previous) good.evidence[field] = previous;
      continue;
    }
    if (!previous || !Number.isSafeInteger(was) || was === now || row.owner === 'own') continue;
    const beforeGone = Array.isArray(row[group]) && !row[group + 'Truncated'] && !row[group].includes(was);
    const afterNew = !previous.truncated && !previous.numbers.includes(now);
    if (beforeGone || afterNew) {
      const source = field === 'price' ? current.price : current.shipping;
      changes.push({owner: row.owner, page: row.page, field, was, now, quote: source.quote || '', baseline: previous.readId});
    }
  }
  for (const k of ['priceNumbers', 'shipNumbers']) {
    good[k] = saved[k];
    good[k + 'Truncated'] = saved[k + 'Truncated'];
  }
  const oldSeen = new Set(same ? oldPage.seenPosts || [] : []);
  if (prior.posts && !current.posts) saved.partialComparison = true;
  if (current.posts) {
    // The feed and the model see different sets of links. When the path changes (a feed failed once,
    // or came back), restart the baseline from what is visible now instead of reporting new posts.
    const sameSource = prior.posts?.source === current.posts.source &&
      (prior.posts.keyVersion ?? 1) === (current.posts.keyVersion ?? 1);
    if (old && !sameSource) saved.partialComparison = true;
    if (!sameSource) oldSeen.clear();
    const added = current.posts.items.filter(p => !oldSeen.has(p.key));
    if (prior.posts && sameSource && row.owner !== 'own' && added.length) {
      changes.push({owner: row.owner, page: row.page, field: 'posts', count: added.length,
        items: added.slice(0, 3), more: Math.max(0, added.length - 3), baseline: old.readId});
    }
    // Remember all visible candidate URLs. Alternating AI selections on a static board are not new posts.
    const visible = [...new Set([...(row.candidateKeys || []), ...current.posts.items.map(p => p.key)])];
    for (const key of visible.reverse()) {
      oldSeen.delete(key);
      oldSeen.add(key);
    }
  }
  // The kind decided on the first good reading is kept so later readings use it (design 4.1).
  return {...oldPage, key: row.key, kind: row.kind, ...(product ? {productNumber:number} : {}), lastGood: good, seenPosts: [...oldSeen].slice(-500)};
}

function summaryOf(list, pages, counted, changes, retryPlanned) {
  if (!counted) return retryPlanned ? '이번에는 페이지를 읽지 못했습니다. 30분 뒤에 다시 읽습니다.' :
    '이번에는 페이지를 읽지 못했습니다. 지금 읽기를 눌러 다시 읽을 수 있습니다.';
  const rivals = list?.rivals || [], ok = pages.filter(p => p.status === 'ok');
  if (!ok.length) return '등록한 페이지를 읽지 못했습니다.';
  const changedShops = new Set(changes.map(c => c.owner));
  const same = rivals.filter(r => !changedShops.has(r.id) && r.pages?.length &&
    r.pages.every(p => ok.some(row => row.page === p.id && row.owner === r.id && row.baseline && !row.partialComparison)));
  const sentences = changes.map(c => changeSentence(c, list));
  if (same.length && same.length === rivals.length) return places(same.length) + ' 모두 지난번과 같습니다.';
  if (same.length > 0) {
    const joined = same.map((r, i) => i === same.length - 2 ? particle(r.name, '과', '와') : r.name)
      .map((s, i) => i < same.length - 2 ? s + ',' : s).join(' ');
    sentences.push(particle(joined, '은', '는') + ' 지난번과 같습니다.');
  }
  if (ok.some(row => row.owner !== 'own' && row.partialComparison))
    sentences.push('일부 항목은 지난 값과 비교할 수 없습니다.');
  if (!sentences.length) sentences.push(ok.some(p => !p.baseline) ? '처음 읽었습니다.' : '읽은 페이지에서 바뀐 값을 찾지 못했습니다.');
  return sentences.join(' ');
}

function compareRead({list, state = {}, pages, readId, retryPlanned = false}) {
  const eligible = pages.filter(row => !permanent.has(row.status));
  const missed = eligible.filter(row => row.status !== 'ok');
  const counted = Boolean(pages.length) && missed.length <= eligible.length / 2;
  const nextPages = {...state.pages}, records = [], changes = [];
  for (const row of pages) {
    const saved = record(row);
    records.push(saved);
    if (counted && row.status === 'ok')
      nextPages[row.page] = comparePage(row, saved, nextPages[row.page], readId, changes);
  }
  return {counted, pages: records, changes, nextPages, summary: summaryOf(list, records, counted, changes, retryPlanned), alert: changes.length > 0};
}

module.exports = {compareRead};
