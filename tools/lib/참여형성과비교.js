'use strict';

const { median } = require('./평소배수.js');

const platforms = ['instagram', 'facebook', 'tiktok', 'youtube'];
const points = ['24h', '72h', '7d'];
const kinds = ['참여그래픽', '댓글참여', '손글씨이름'];
const languages = ['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en'];
const clean = v => typeof v === 'string' ? v.trim() : '';

function 포맷키(folder, prep = {}) {
  if (typeof folder !== 'string' || !folder) return null;
  const [brand, kind, token] = folder.split('_');
  const prefix = brand === 'LAB' && kinds.includes(kind) && token ? kind : null;
  if (!prefix && !kinds.includes(prep.형식)) return null;
  if ((prefix || prep.형식) === '손글씨이름') return '손글씨이름';

  const topic = languages.includes(token) || /^\d+$/.test(token) ? '' : token;
  const declared = clean(prep.참여포맷) || clean(prep.포맷);
  // 참여그래픽은 서로 다른 주제에 같은 '조합표참여'가 쓰인다. 댓글참여의 셋째 칸은 개별 사연이다.
  const name = (prefix === '참여그래픽' && topic) || declared || topic || prefix || prep.형식;
  return name.replace(/\d+$/, '').trim() || name;
}

function languageOf(folder, prep) {
  return clean(prep.언어) || folder.split('_').find(t => languages.includes(t)) || 'mn';
}

function channelOf(line) {
  const metric = key => Number.isFinite(line.metrics?.[key]) ? line.metrics[key] : null;
  return {
    account: line.account, platform: line.platform, point: line.point,
    views: metric('views'), comments: metric('comments'), shares: metric('shares'),
    saves: metric('saves'), likes: metric('likes'),
    ratio: Number.isFinite(line.multiple?.value) ? line.multiple.value : null,
    verdict: line.verdict || '자료 부족',
  };
}

// 받지 못한 수치는 0과 구분한다. 모든 채널에서 비어 있는 칸은 평균의 분모에서도 뺀다.
function sum(values) {
  const known = values.filter(Number.isFinite);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

function formatSummary(episodes) {
  const channels = episodes.flatMap(e => e.channels);
  const ratios = channels.map(c => c.ratio).filter(Number.isFinite);
  const rated = channels.filter(c => ['상위 25%', '보통', '하위 25%'].includes(c.verdict));
  const best = episodes.reduce((a, b) => (b.views ?? -1) > (a.views ?? -1) ? b : a);
  const views = episodes.map(e => e.views).filter(Number.isFinite);
  const comments = episodes.map(e => e.comments).filter(Number.isFinite);
  const totalViews = sum(views), totalComments = sum(comments);
  return {
    language: best.language, format: best.format, episodeCount: episodes.length, channelCount: channels.length,
    totalViews, avgViews: views.length ? totalViews / views.length : null,
    totalComments, avgComments: comments.length ? totalComments / comments.length : null,
    sharesAndSaves: sum(episodes.map(e => e.sharesAndSaves)),
    medianRatio: median(ratios), maxRatio: ratios.length ? Math.max(...ratios) : null,
    ratedCount: rated.length,
    top25Rate: rated.length ? rated.filter(c => c.verdict === '상위 25%').length / rated.length : null,
    bestFolder: best.views === null ? null : best.folder,
  };
}

/** 게시성과.js에서 편 연결과 제외 처리를 마친 최신 판정들을 받는다. */
function summarizeInteractive({ judgments, index, language = 'all' }) {
  const folders = new Map();
  for (const line of judgments) {
    const { folder, account, platform, point } = line;
    if (!folder || !account || !platforms.includes(platform) || !points.includes(point)) continue;
    const prep = index?.folders?.get(folder)?.prep || {};
    const format = 포맷키(folder, prep);
    if (!format) continue;
    const lang = languageOf(folder, prep);
    if (language !== 'all' && language !== lang) continue;
    if (!folders.has(folder)) folders.set(folder, { folder, format, language: lang, accounts: new Map() });
    const { accounts } = folders.get(folder);
    const prev = accounts.get(account);
    if (!prev || points.indexOf(point) > points.indexOf(prev.point)
        || (point === prev.point && String(line.at || '') >= String(prev.at || ''))) {
      accounts.set(account, line);
    }
  }

  const episodes = [];
  for (const { folder, format, language, accounts } of folders.values()) {
    const rows = [...accounts.values()];
    const channels = rows.map(channelOf);
    const times = rows.map(l => Date.parse(l.publishedAt)).filter(Number.isFinite);
    const latestTime = times.length ? Math.max(...times) : null;
    const publishedAt = latestTime === null ? null : new Date(latestTime).toISOString();
    const date = latestTime !== null ? new Date(latestTime + 9 * 3600_000).toISOString().slice(0, 10)
      : folder.match(/_(\d{4})(\d{2})(\d{2})$/)?.slice(1).join('-') || null;
    episodes.push({
      folder, format, language, date, publishedAt, channels,
      views: sum(channels.map(c => c.views)), comments: sum(channels.map(c => c.comments)),
      sharesAndSaves: sum(channels.flatMap(c => [c.shares, c.saves])),
    });
  }
  episodes.sort((a, b) => (b.date || '').localeCompare(a.date || '')
    || (b.publishedAt || '').localeCompare(a.publishedAt || '') || a.folder.localeCompare(b.folder, 'ko'));
  const groups = new Map();
  for (const e of episodes) {
    const key = `${e.language}|${e.format}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const formats = [...groups.values()].map(formatSummary).sort((a, b) =>
    Number(b.language === 'mn') - Number(a.language === 'mn') || a.language.localeCompare(b.language)
    || (b.avgViews ?? -1) - (a.avgViews ?? -1) || (b.avgComments ?? -1) - (a.avgComments ?? -1)
    || a.format.localeCompare(b.format, 'ko'));
  return { formats, episodes };
}

const cell = value => String(value ?? '-').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
const row = values => `| ${values.map(cell).join(' | ')} |`;
const number = value => value == null ? '-' : value.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const multiple = value => value == null ? '-' : number(value) + '배';

function renderInteractiveComparison({ formats, episodes }) {
  if (!episodes.length) return '';
  return [
    '## 참여형 포맷별 4채널 성과 비교',
    '',
    '### 포맷별 요약',
    '',
    '평소 대비는 채널별 배수의 중앙값과 최댓값입니다. 상위 25% 비율은 상위, 보통, 하위로 판정된 건만 셉니다.',
    '',
    '| 언어 | 포맷 | 편수 | 편당 조회 | 편당 댓글 | 공유+저장 | 평소 대비 | 상위 25% | 대표 편 |',
    '|---|---|---:|---:|---:|---:|---|---:|---|',
    ...formats.map(f => row([f.language, f.format, f.episodeCount, number(f.avgViews), number(f.avgComments),
      number(f.sharesAndSaves), f.medianRatio == null ? '-' : `${multiple(f.medianRatio)} / ${multiple(f.maxRatio)}`,
      f.top25Rate == null ? '-' : number(f.top25Rate * 100) + '%', f.bestFolder])),
    '',
    '### 최근 참여형 편별 4채널 성적',
    '',
    '최근 20편의 채널별 조회/댓글과 측정 시점입니다. 계정마다 7일, 72시간, 24시간 순으로 한 번만 셉니다.',
    '',
    '| 날짜 | 편 | 포맷 | 인스타 | 페북 | 틱톡 | 유튜브 | 합계 조회/댓글 |',
    '|---|---|---|---:|---:|---:|---:|---:|',
    ...episodes.slice(0, 20).map(e => row([e.date, e.folder, e.format,
      ...platforms.map(p => e.channels.filter(c => c.platform === p)
        .map(c => `${number(c.views)}/${number(c.comments)} (${c.point})`).join(', ') || '-'),
      `${number(e.views)}/${number(e.comments)}`])),
  ].join('\n');
}

module.exports = { 포맷키, summarizeInteractive, renderInteractiveComparison };
