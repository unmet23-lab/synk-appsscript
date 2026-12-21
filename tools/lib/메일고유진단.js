'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { 자문통계저장소, 기본통계경로, maxRecordedKeys, maxStatsBytes } = require('./관문고유진단.js');

const task = 'motif.mail_triage.verdict';
const choices = Object.freeze(['review', 'skip']);
const schema = 'synk-motif-mail-advisory/v1';
const filename = 'motif-mail-advisory.json';
const fallback = (reason = 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK') => ({ ok: false, fallback: true, reason });

async function 메일고유예측(options = {}) {
  try {
    const { env = process.env, 연결 = require('./판단모델연결.js'), sovereignManifest, sovereignPack, nowMs } = options;
    const category = require('./고유학습포집.js').closedToken('category', options.category);
    if (!category) return fallback('INVALID_FEATURES');
    const base = { category, urgent: Boolean(options.urgent), structured: Boolean(options.structured) };
    const full = { ...base, hasUnsubscribe: options.hasUnsubscribe === true,
      autoSubmitted: options.autoSubmitted === true, isBulk: options.isBulk === true };
    // 포집과 같은 여섯 특징을 먼저 조회하고 구판 규칙만 세 특징으로 찾는다.
    for (const [matchedVariant, features] of [['full', full], ['base', base]]) {
      const answer = await 연결.tryDecideChoice({
        provider: 'synk-sovereign', dataClass: 'public_non_pii', allowPaid: false, env, choices,
        instructions: '메일 분류의 구조 특징에 일치하는 로컬 규칙을 대조한다.',
        sovereignState: { task, ...features },
        ...(sovereignManifest && { sovereignManifest }), ...(sovereignPack && { sovereignPack }),
        ...(nowMs !== undefined && { nowMs }),
      });
      if (!answer?.ok) continue;
      const { choice, confidence } = answer.answers?.decision ?? answer;
      if (answer.ok !== true || answer.provider !== 'synk-sovereign' || !choices.includes(choice) ||
          !Number.isFinite(confidence) || confidence <= 0 || confidence > 1) return fallback();
      return { ok: true, provider: answer.provider, task, verdict: choice, confidence, matchedVariant, features };
    }
  } catch { /* 메일 판정과 독립적이다. */ }
  return fallback();
}

function 통계경로(statsFile, env = process.env) {
  if (statsFile || env.SYNK_MAIL_ADVISORY_STATS) return path.resolve(statsFile || env.SYNK_MAIL_ADVISORY_STATS);
  if (env.SYNK_MAIL_STATE_DIR) return path.resolve(env.SYNK_MAIL_STATE_DIR, filename);
  if (process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT) return null;
  if (process.platform === 'linux') {
    const dir = '/srv/synk-auto/state/mail';
    try {
      fs.accessSync(dir, fs.constants.W_OK);
      if (fs.lstatSync(dir).isDirectory()) return path.join(dir, filename);
    } catch { /* 개인 PC 경로를 쓴다. */ }
  }
  return 기본통계경로(filename, env);
}

function 서버수신통계경로(statsFile, env = process.env) {
  if (statsFile || env.SYNK_MAIL_ADVISORY_SERVER_STATS) return path.resolve(statsFile || env.SYNK_MAIL_ADVISORY_SERVER_STATS);
  if (process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT) return null;
  return 기본통계경로('motif-mail-advisory-server.json', env);
}

const store = 자문통계저장소({ schema, choices }, 통계경로);
module.exports = {
  task, choices, schema, filename, maxRecordedKeys, maxStatsBytes, 메일고유예측, 통계경로, 서버수신통계경로,
  기록메일자문통계: store.기록, 읽기메일자문통계: store.읽기, 요약메일자문통계: store.요약, 검증메일자문통계: store.검증,
};
