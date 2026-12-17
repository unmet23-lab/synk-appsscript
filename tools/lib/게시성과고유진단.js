'use strict';

const { postRewardFeatures, postRewardFormats } = require('./고유학습포집.js');
const task = 'marketing.post_perf.ad_watch_72h';
const choices = Object.freeze(['poor', 'fair', 'good']);

function 형식쌍(row) {
  const key = row.post || (row.platform === 'naver-blog' ? 'naver-blog:' : undefined);
  const { platform = 'unknown', format = 'other', category, ...cohort } = postRewardFeatures(row, key);
  return { platform, format, ...cohort };
}

async function 예상등급({ platform, format, brand, account, lang, role, horizon = '72h', env = process.env, 연결 = require('./판단모델연결.js') } = {}) {
  const pair = 형식쌍({ platform, format, brand, account, lang, role });
  const fallback = reason => ({ ok: false, fallback: true, reason, ...pair });
  const point = typeof horizon === 'string' && horizon.trim().toLowerCase();
  if (!['72h', 'ad_watch_72h'].includes(point)) return fallback('INVALID_HORIZON');
  pair.horizon = point;
  try {
    const answer = await 연결.tryDecideChoice({
      provider: 'synk-sovereign', dataClass: 'public_non_pii', allowPaid: false, env, choices,
      instructions: '게시 형식에 일치하는 72시간 성과 규칙을 대조한다.',
      sovereignState: { task, ...pair },
    });
    const decision = answer?.answers?.decision ?? answer;
    if (answer?.ok !== true || answer.provider !== 'synk-sovereign' || !choices.includes(decision?.choice)) {
      return fallback(answer?.reason || 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK');
    }
    const { choice, confidence } = decision;
    // 오리진의 같은 게시 성과 대조와 동일한 신뢰 하한을 적용한다.
    if (!Number.isFinite(confidence) || confidence < 0.70 || confidence > 1) return fallback('LOW_CONFIDENCE');
    return { ok: true, provider: 'synk-sovereign', verdict: choice, confidence, ...pair };
  } catch { return fallback('SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK'); }
}

async function 요약고유예측(ledger, { horizon = '72h', env = process.env, 연결, 전체형식 = false } = {}) {
  const pairs = new Map();
  const add = pair => pairs.set([pair.platform, pair.format, pair.brand, pair.lang, pair.role].join('/'), pair);
  for (const row of ledger || []) {
    if ((!row?.platform && !row?.format) || (row.kind && row.kind !== '판정')) continue;
    const pair = 형식쌍(row);
    add(pair);
  }
  if (전체형식) {
    for (const format of postRewardFormats) {
      const platform = format === 'naver-blog-post' ? 'blog' : format.split('-')[0];
      add({ platform, format });
    }
  }
  const items = [];
  for (const key of [...pairs.keys()].sort()) {
    const item = await 예상등급({ ...pairs.get(key), horizon, env, 연결 });
    if (item.ok) items.push(item);
  }
  return { checked: pairs.size, matched: items.length, items };
}

function 고유예측마크다운(summary) {
  if (!summary?.items?.length) return '';
  const extra = [['brand', '브랜드'], ['lang', '언어'], ['role', '역할']].filter(([key]) => summary.items.some(x => x[key]));
  const line = cells => '| ' + cells.join(' | ') + ' |';
  return [
    '## 고유 엔진 형식별 예상 반응 (SYNK-Taste-1)', '',
    line(['플랫폼', '형식', ...extra.map(([, name]) => name), '72시간 예상', '신뢰도']),
    '|' + '---|'.repeat(3 + extra.length) + '---:|',
    ...summary.items.map(item => line([item.platform, item.format, ...extra.map(([key]) => item[key] || ''),
      item.verdict, Math.round(item.confidence * 100) + '%'])),
  ].join('\n');
}

module.exports = { 예상등급, 요약고유예측, 고유예측마크다운 };
