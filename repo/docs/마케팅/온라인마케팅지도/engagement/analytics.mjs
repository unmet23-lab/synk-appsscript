export const METRICS = [
  { key: 'views', label: '조회수' }, { key: 'likes', label: '좋아요' },
  { key: 'comments', label: '댓글' }, { key: 'shares', label: '공유' },
  { key: 'saves', label: '저장' }, { key: 'reach', label: '도달' },
  { key: 'followers', label: '팔로워·구독자' }
];
export function shiftDate(date, offset) {
  const value = new Date(date + 'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(value.getTime())||value.toISOString().slice(0,10)!==date)throw Object.assign(new Error('실제 달력 날짜를 선택해 주세요.'),{status:400});
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}
export function dateRange(start, end) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) throw Object.assign(new Error('집계 시작일과 종료일을 확인해 주세요.'),{status:400});
  if ([start, end].some(date => !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) throw Object.assign(new Error('실제 달력 날짜를 선택해 주세요.'),{status:400});
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  if (!Number.isFinite(days) || days < 1 || days > 366) throw Object.assign(new Error('집계 기간은 최대 366일로 선택해 주세요.'),{status:400});
  return Array.from({ length: days }, (_, i) => shiftDate(start, i));
}
const known = value => typeof value === 'number' && Number.isFinite(value);
const sum = values => values.length ? values.reduce((a, b) => a + b, 0) : null;
function indexRows(rows, idKey) {
  const index = new Map();
  for (const row of rows) {
    if (!index.has(row[idKey])) index.set(row[idKey], new Map());
    index.get(row[idKey]).set(row.date, row);
  }
  return index;
}
function emptyPoint() {
  return { total: null, latest: null, count: 0, latestCount: 0, stale: 0, eligible: 0, oldest: null, newest: null };
}
function addPoint(result, key, date, recent) {
  result.eligible++;
  if (!recent) return;
  result.latest = (result.latest ?? 0) + recent[key];
  result.latestCount++;
  if (result.oldest === null || recent.date < result.oldest) result.oldest = recent.date;
  if (result.newest === null || recent.date > result.newest) result.newest = recent.date;
  if (recent.date === date) {
    result.total = (result.total ?? 0) + recent[key];
    result.count++;
  } else result.stale++;
}
function point(src, key, date) {
  const result = emptyPoint();
  for (const entity of src.entities) {
    if (src.isPost && !(entity.publishedDate <= date)) continue;
    let recent;
    if (src.endDate === date && src.latestAtEnd) recent = src.latestAtEnd.get(entity.id)?.[key];
    else for (const row of src.index.get(entity.id)?.values() || []) {
      if (row.date <= date && known(row[key]) && (!recent || row.date > recent.date)) recent = row;
    }
    addPoint(result, key, date, recent);
  }
  return result;
}
// The company server builds a large report in short slices so that other requests can pass in between.
// Every *Steps generator below yields between small pieces of work; finish() runs one to its end in a single call.
export function finish(steps) { let next; do next = steps.next(); while (!next.done); return next.value; }
// Walk each entity's dated observations once. A missing metric leaves its own last observation intact.
function* collectPoints(src, keys, dates, points) {
  const latestAtEnd = new Map(), end = dates.at(-1);
  let walked = 0;
  for (const entity of src.entities) {
    if (++walked % 16 === 0) yield;
    const history = [...(src.index.get(entity.id)?.values() || [])].filter(row => row.date <= end)
      .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    const latest = {};
    let next = 0;
    for (let day = 0; day < dates.length; day++) {
      const date = dates[day];
      if (src.isPost && !(entity.publishedDate <= date)) continue;
      while (next < history.length && history[next].date <= date) {
        const row = history[next++];
        for (const key of keys) if (known(row[key])) latest[key] = row;
      }
      if (points) for (const key of keys) addPoint(points[day][key], key, date, latest[key]);
    }
    latestAtEnd.set(entity.id, latest);
  }
  return latestAtEnd;
}
function compare(src, key, baseDate, endDate) {
  const entities = src.entities.filter(row => !src.isPost || row.publishedDate <= endDate);
  let baseline = 0, change = 0, count = 0, newCount = 0, newValue = 0, increases = 0, decreases = 0;
  for (const entity of entities) {
    const rows = src.index.get(entity.id);
    const end = rows?.get(endDate)?.[key];
    if (!known(end)) continue;
    const isNew = src.isPost && entity.publishedDate > baseDate && !entity.requiresRecordedBaseline;
    const base = isNew ? 0 : rows?.get(baseDate)?.[key];
    if (!known(base)) continue;
    // A company attribution report must not bridge a different owner's interval.
    if (!isNew && rows?.get(baseDate)?.comparisonGroup !== rows?.get(endDate)?.comparisonGroup) continue;
    baseline += base; change += end - base; count++;
    increases += Math.max(0, end - base); decreases += Math.min(0, end - base);
    if (isNew) { newCount++; newValue += end; }
  }
  return { delta: count ? change : null, rate: count && baseline > 0 ? change / baseline * 100 : null,
    baseline: count ? baseline : null, count, eligible: entities.length, newCount, newValue: newCount ? newValue : null,
    complete: entities.length > 0 && count === entities.length, baseDate, endDate,
    increases: count ? increases : null, decreases: count ? decreases : null };
}
function stats(src, key, { end, dayBase, baseline, previousBase }) {
  return { ...point(src, key, end), day: compare(src, key, dayBase, end),
    period: compare(src, key, baseline, end), previousPeriod: compare(src, key, previousBase, baseline),
    periodComparison: comparePeriods(src, key, previousBase, baseline, end) };
}
// Both periods use exactly the same population and all three boundaries. A
// missing observation is never a zero; only a not-yet-published post is zero.
// period.rate above is growth over a cumulative baseline, NOT week over week.
export function comparePeriods(src, key, previousBaseDate, baseDate, endDate) {
  const entities = src.entities.filter(row => !src.isPost || row.publishedDate <= endDate);
  let current = 0, previous = 0, count = 0;
  for (const entity of entities) {
    const rows = src.index.get(entity.id);
    const dates = [previousBaseDate, baseDate, endDate];
    const samples = dates.map(date => src.isPost && entity.publishedDate > date && !entity.requiresRecordedBaseline
      ? { value: 0, synthetic: true } : { value: rows?.get(date)?.[key], group: rows?.get(date)?.comparisonGroup });
    if (samples.some(sample => !known(sample.value))) continue;
    const recorded = samples.filter(sample => !sample.synthetic);
    if (recorded.some(sample => sample.group !== recorded[0]?.group)) continue;
    previous += samples[1].value - samples[0].value;
    current += samples[2].value - samples[1].value;
    count++;
  }
  const complete = entities.length > 0 && count === entities.length;
  const reason = !count ? 'missing-baseline' : !complete ? 'partial-coverage' : previous < 0 || current < 0 ? 'counter-correction' : previous === 0 ? 'zero-previous' : null;
  return { current: count ? current : null, previous: count ? previous : null,
    delta: count ? current - previous : null, rate: reason === null ? (current - previous) / previous * 100 : null,
    matchedRate: count && previous > 0 && current >= 0 ? (current - previous) / previous * 100 : null,
    count, eligible: entities.length, complete, reason, previousBaseDate, baseDate, endDate };
}
export function analyze(records, catalog, options, extra) { return finish(analyzeSteps(records, catalog, options, extra)); }
export function* analyzeSteps(records, catalog, options, { summaryOnly = false } = {}) {
  const { start, end, brand = '', business = '', channel = '', platform = '', country = '' } = options;
  const dates = dateRange(start, end);
  const channels = catalog.channels.filter(row => row.ready && (!brand || row.brand === brand) && (!channel || row.id === channel)
    && (!platform || row.platform === platform) && (!country || row.country === country) && (!business || row.business === business));
  const channelIds = new Set(channels.map(row => row.id));
  const posts = records.posts.filter(row => channelIds.has(row.channelId) && row.publishedDate <= end);
  yield;
  const postIndex = indexRows(records.snapshots, 'postId');
  yield;
  const accountIndex = indexRows(records.channelSnapshots, 'channelId');
  yield;
  const postSource = { entities: posts, index: postIndex, isPost: true, endDate: end };
  const accountSource = { entities: channels, index: accountIndex, isPost: false, endDate: end };
  const pointDates = summaryOnly ? [end] : dates;
  const points = summaryOnly ? null : dates.map(() => Object.fromEntries(METRICS.map(({key}) => [key, emptyPoint()])));
  const postKeys = METRICS.map(metric => metric.key).filter(key => key !== 'followers');
  postSource.latestAtEnd = yield* collectPoints(postSource, postKeys, pointDates, points);
  accountSource.latestAtEnd = yield* collectPoints(accountSource, ['followers'], pointDates, points);
  const boundaries = { end, dayBase: shiftDate(end, -1), baseline: shiftDate(start, -1), previousBase: shiftDate(start, -dates.length - 1) };
  const metricOf = (selectedPosts, accounts, key) =>
    stats(key === 'followers' ? { ...accountSource, entities: accounts } : { ...postSource, entities: selectedPosts }, key, boundaries);
  const aggregate = (selectedPosts, accounts) => Object.fromEntries(METRICS.map(({ key }) => [key, metricOf(selectedPosts, accounts, key)]));
  const metrics = {};
  for (const { key } of METRICS) { metrics[key] = metricOf(posts, channels, key); yield; }
  const newPosts = posts.filter(row => row.publishedDate >= start).length;
  if (summaryOnly) return { channels, posts, metrics, newPosts };
  const daily = [];
  for (const [day, date] of dates.entries()) {
    const previous = day ? dates[day - 1] : boundaries.baseline;
    for (const {key} of METRICS) { points[day][key].change = compare(key === 'followers' ? accountSource : postSource, key, previous, date); yield; }
    daily.push({date, newPosts: posts.filter(row => row.publishedDate === date).length, metrics: points[day]});
  }
  const byPost = [];
  for (const post of posts) {
    byPost.push({ ...post, account: channels.find(row => row.id === post.channelId), metrics: aggregate([post], []) });
    if (byPost.length % 8 === 0) yield;
  }
  function* groupSteps(dimension) {
    const grouped = new Map();
    for (const account of channels) {
      const id = dimension === 'channel' ? account.id : account[dimension] || '미지정';
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id).push(account);
    }
    const result = [];
    for (const [id, accounts] of grouped) {
      const ids = new Set(accounts.map(row => row.id));
      const selectedPosts = posts.filter(row => ids.has(row.channelId));
      result.push({ id, label: dimension === 'channel' ? [accounts[0].brand, accounts[0].country, accounts[0].platform, accounts[0].handle].filter(Boolean).join(' · ') : id,
        postCount: selectedPosts.length, channelCount: accounts.length, metrics: aggregate(selectedPosts, accounts) });
      yield;
    }
    return result;
  }
  const groups = dimension => finish(groupSteps(dimension));
  return { start, end, dates, channels, posts, metrics, daily, byPost, groups, groupSteps,
    scope: { brand, business, channel, platform, country },
    newPosts };
}
export function analyticsCsv(report, dimension) { return finish(analyticsCsvSteps(report, dimension)); }
export function* analyticsCsvSteps(report, dimension = 'channel') {
  const rows = [
    ['집계 시작일', report.start, '종료일', report.end],
    ['브랜드', report.scope.brand || '전체', '채널', report.scope.channel || '전체', '플랫폼', report.scope.platform || '전체', '국가', report.scope.country || '전체'],
    ['정의', '최근 기록 합계는 종료일까지 지표별 마지막 확인값의 합. 날짜별 누적값을 여러 날에 걸쳐 더하지 않음.'],
    ['증가량', '종료일과 기준일에 모두 기록한 동일 대상의 차이. 새 게시물은 게시 전 0을 기준으로 포함. 기존 게시물의 첫 관측은 제외.'],
    ['증가율', '비교 대상 증가량 합 / 같은 대상 기준일 합 * 100. 기준 0 또는 비교 없음은 빈칸. 미기록은 0이 아님.'],
    ['단위', '도달과 팔로워는 중복 제거한 사람이 아닌 게시물 또는 계정별 보고값 합계.'],
    ['범위', '관리 종료 게시물 포함. 기록 검색과 관리 기간 체크는 성장 집계에 적용하지 않음.'],
    [], ['구분', '대상', '날짜', '지표', '최근 기록 합계', '당일 기록 합계', '당일 확인 대상', '전체 대상', '이전 날짜 기록 포함', '하루 증가량', '하루 증가율(%)', '하루 비교 대상', '신규 게시물 포함 수', '기간 증가량', '기간 증가율(%)', '기간 비교 대상', '기간 기준일']
  ];
  const add = (type, label, date, key, metric, daily = false) => {
    const change = daily ? metric.change : metric.day;
    rows.push([type, label, date, key, metric.latest, metric.total, metric.count, metric.eligible, metric.stale,
      change.delta, change.rate, change.count, change.newCount,
      daily ? null : metric.period.delta, daily ? null : metric.period.rate, daily ? null : metric.period.count, daily ? null : metric.period.baseDate]);
  };
  for (const { key, label } of METRICS) add('전체', '선택 범위', report.end, label, report.metrics[key]);
  for (const day of report.daily) for (const { key, label } of METRICS) add('일별', '선택 범위', day.date, label, day.metrics[key], true);
  for (const group of yield* report.groupSteps(dimension)) for (const { key, label } of METRICS) add(dimension, group.label, report.end, label, group.metrics[key]);
  for (const post of report.byPost) for (const { key, label } of METRICS.filter(row => row.key !== 'followers')) add('게시물', post.title + ' | ' + post.url, report.end, label, post.metrics[key]);
  const escape = value => {
    let str = value === null || value === undefined ? '' : String(value);
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(str)) str = "'" + str;
    return '"' + str.replaceAll('"', '""') + '"';
  };
  const lines = [];
  for (const row of rows) { lines.push(row.map(escape).join(',')); if (lines.length % 128 === 0) yield; }
  return '\uFEFF' + lines.join('\r\n');
}

export const REACTION_KEYS = ['likes', 'comments', 'shares', 'saves'];
export { point as metricPoint, compare as compareMetric, indexRows as metricIndex };
export function companyOverview(records, catalog, end) { return finish(companyOverviewSteps(records, catalog, end)); }
export function* companyOverviewSteps(records, catalog, end) {
  // The company overview always covers every ready channel, independently of detail filters.
  const report = yield* analyzeSteps(records, catalog, { start: end, end }, { summaryOnly: true });
  const parts = REACTION_KEYS.map(key => report.metrics[key]);
  const sumKnown = values => sum(values.filter(known));
  const add = key => parts.reduce((total, part) => total + part[key], 0);
  const dayParts = parts.map(part => part.day);
  const delta = sumKnown(dayParts.map(part => part.delta));
  const baseline = sumKnown(dayParts.map(part => part.baseline));
  const dayCount = dayParts.reduce((total, part) => total + part.count, 0);
  const eligible = add('eligible');
  const reactions = {
    latest: sumKnown(parts.map(part => part.latest)), total: sumKnown(parts.map(part => part.total)),
    count: add('count'), latestCount: add('latestCount'), stale: add('stale'), eligible,
    day: { delta, baseline, rate: baseline > 0 && delta !== null ? delta / baseline * 100 : null,
      count: dayCount, eligible, complete: eligible > 0 && dayCount === eligible }
  };
  return { end, channelCount: report.channels.length, postCount: report.posts.length,
    newPosts: report.newPosts, metrics: report.metrics, reactions };
}
