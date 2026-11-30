#!/usr/bin/env node
'use strict';

// Windows 또는 비공개 작업 서버에서 같은 영수증을 쓴다. 이미 등록한 카드 없는 무인 작업 키만 사용한다.
// 시작 <편 절대경로> <작업ID> / 회수 <편 절대경로> <작업ID>. 입력: <편>/클라우드기획요청.md.
// 공고마다 안정된 작업ID와 공유하는 비공개 편 한 곳을 지정한다. 시작이 끝난 뒤에는 PC가 없어도 세션이 계속된다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const credits = require('./lib/클로드키.js');
const { 부르기 } = require('./클로드클라우드.js');
const { acquireLock, atomicJson } = require('./lib/backup-primitives.cjs');
const plan = require('./lib/contest-production-agent.cjs');

// docs/AI_계정과_크레딧.md: 결제 수단 없이 무인 작업에 등록한 조직. 운영 전용·카드 연결 키는 제외한다.
const accounts = new Set(['77unmet', 'unmet22', 'yuhobuilds', 'founder', 'unmet25', 'unmet27', 'synk.yuh']);
const budgetCents = 100;
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const digest = text => crypto.createHash('sha256').update(text).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';

// 임시 파일을 끝까지 쓴 뒤 이름을 독점한다. 다른 실행의 요청이나 결과를 덮어쓰지 않는다.
function put(file, contents) {
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, contents, { flag: 'wx', mode: 0o600, flush: true });
    try { fs.linkSync(temp, file); return true; }
    catch (error) { if (error.code === 'EEXIST') return false; throw error; }
  } finally { fs.rmSync(temp, { force: true }); }
}

function isBelow(root, candidate) {
  const rel = path.relative(path.toNamespacedPath(root), path.toNamespacedPath(candidate));
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

function insideCheckout(candidate) {
  for (let dir = candidate; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return true;
    if (dir === path.dirname(dir)) return false;
  }
}

function privateFolder(parent, child) {
  const target = path.join(parent, child);
  try { fs.mkdirSync(target, { mode: 0o700 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const stat = fs.lstatSync(target);
  if (!stat.isDirectory() || stat.isSymbolicLink() || !isBelow(parent, fs.realpathSync(target))) throw Error('작업 폴더가 비공개 편을 벗어났습니다.');
  return target;
}

function accountSession(entry, keyPaths) {
  // 같은 영수증을 백업 사본에서도 회수할 수 있다. 편 폴더가 달라도 같은 사용 장부·세션에는 잠금 하나를 쓴다.
  const lock = path.join(path.dirname(keyPaths.기록경로), '공모기획_청구잠금', digest(entry.세션) + '.lock');
  const release = acquireLock(lock);
  if (!release) throw Error('같은 클라우드 세션의 사용 장부를 기록 중입니다. 같은 영수증을 다시 회수해 주세요.');
  try {
    let log = '';
    try { log = fs.readFileSync(keyPaths.기록경로, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    let recordedCents = 0;
    for (const line of log.split('\n')) {
      let saved;
      try { saved = JSON.parse(line); } catch { continue; }
      if (saved?.세션 === entry.세션 && saved.키이름 === entry.키이름 && Number.isFinite(saved.추정USD)) recordedCents += Math.round(saved.추정USD * 100);
    }
    const extraCents = Math.round(entry.추정USD * 100) - recordedCents;
    if (extraCents > 0) credits.기록남기기({ ...entry, 추정USD: extraCents / 100 }, keyPaths);
  } finally { release(); }
}

function localCredits() {
  const base = path.join(os.homedir(), 'SYNK_보안');
  // 검수/운영 키 목록 등 셸에 우연히 남은 경로를 받지 않는다.
  const keyPaths = {
    목록경로: path.join(base, '클로드_키목록.json'),
    상태경로: path.join(base, '클로드_키상태.json'),
    기록경로: path.join(base, '클로드_사용기록.jsonl'),
  };
  return {
    select() {
      const candidates = credits.상태보기(keyPaths).filter(k => accounts.has(k.이름) && k.키파일 === '있음' && k.한도USD === null && k.쓰는순서);
      const first = candidates.sort((a, b) => a.쓰는순서 - b.쓰는순서)[0];
      if (!first) throw Error('무인 작업에 등록된 무료 전용 키가 없습니다.');
      return first.이름;
    },
    request(account) {
      const registry = readJSON(keyPaths.목록경로);
      if (!accounts.has(account) || !registry.키.some(k => k.이름 === account && k.한도USD == null)) throw Error('무인 작업의 무료 크레딧 조직에 없는 계정입니다.');
      const { 값 } = credits.키읽기(account, keyPaths);
      if (!값) throw Error('이 작업에 등록한 조직의 키를 사용할 수 없습니다.');
      return (verb, target, body) => 부르기(값, verb, target, body);
    },
    accountUsage: entry => accountSession(entry, keyPaths),
  };
}

async function recover(request, jobId, dispatch) {
  const pages = new Set();
  let page = '';
  do {
    const params = new URLSearchParams({ limit: '100', include_archived: 'true' });
    if (page) params.set('page', page);
    const response = await request('GET', '/v1/sessions?' + params);
    if (!Array.isArray(response?.data)) throw Error('원격 세션 목록을 읽지 못했습니다.');
    const found = response.data.find(s => s.metadata?.synk_contest_plan === jobId &&
      (dispatch.dispatchId ? s.metadata?.synk_contest_dispatch === dispatch.dispatchId : s.environment_id === dispatch.environmentId));
    if (found) return { jobId, sessionId: found.id, model: plan.model, budgetCents: dispatch.budgetCents, outputFormat: dispatch.outputFormat };
    page = response.next_page || '';
    if (page && pages.has(page)) throw Error('세션 목록이 같은 페이지를 반복합니다.');
    pages.add(page);
  } while (page);
  return null;
}

function singleFile(file) {
  if (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()) throw Error('입력·영수증은 실제 파일이어야 합니다.');
  return file;
}

function recordUsage(folder, dispatch, receipt, result, credit) {
  const file = path.join(folder, 'usage.json');
  const release = acquireLock(path.join(folder, 'usage.lock'));
  if (!release) throw Error('다른 회수가 이 세션의 비용을 기록하고 있습니다. 잠시 뒤 같은 작업을 회수해 주세요.');
  try {
    const before = fs.existsSync(file) ? readJSON(singleFile(file)) : null;
    if (before && before.sessionId !== receipt.sessionId) throw Error('기존 사용 영수증의 세션이 다릅니다.');
    const charged = result.costUSD === null ? before?.usd ?? null : Math.max(result.costUSD, before?.usd ?? 0);
    const usage = { model: receipt.model, state: result.state, sessionStatus: result.sessionStatus, stopReason: result.stopReason, sessionId: receipt.sessionId,
      source: 'session.usage.list_cost', usd: charged, costPending: result.costUSD === null };
    if (charged !== null) {
      credit.accountUsage({ 키이름: dispatch.account, 용도: '공모 기획 클라우드', 경로: '크레딧', model: receipt.model, 추정USD: charged, 세션: receipt.sessionId, 작업ID: receipt.jobId });
    }
    // 공유 장부 쓰기 뒤 중단돼도 같은 세션으로 이미 들어간 금액은 accountUsage가 다시 쓰지 않는다.
    atomicJson(file, { ...usage, ledgerUsd: charged });
  } finally { release(); }
}

async function run(action, episodePath, jobId, { grantsRoot, credit = localCredits() } = {}) {
  if (!['시작', '회수'].includes(action) || !path.isAbsolute(episodePath || '') || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(jobId || '')) {
    throw Error('사용: node tools/공모클라우드기획.js 시작|회수 <비공개 편 절대경로> <작업ID(영문 소문자·숫자·_-)>');
  }
  const vault = fs.realpathSync(grantsRoot || process.env.SYNK_GRANTS_DIR || path.join(os.homedir(), 'Documents', 'SYNK-보관함', '지원사업'));
  const episode = fs.realpathSync(episodePath);
  if (!isBelow(vault, episode) || insideCheckout(episode)) throw Error('Git 작업본 밖의 지원사업 비공개 보관함에 편 폴더가 필요합니다.');
  const folder = privateFolder(privateFolder(episode, '클라우드기획'), jobId);
  const intentPath = path.join(folder, 'dispatch.json'), receiptPath = path.join(folder, 'receipt.json');
  let prompt;
  if (action === '시작') {
    const input = singleFile(path.join(episode, '클라우드기획요청.md'));
    if (fs.statSync(input).size > 360000) throw Error('기획 입력 파일이 너무 큽니다.');
    prompt = fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, '');
    if (!prompt.trim() || prompt.length > 90000) throw Error('공고 기획 요청 길이를 확인해 주세요.');
  }
  if (!fs.existsSync(intentPath)) {
    if (action !== '시작') throw Error('저장된 공모 기획 요청이 없습니다.');
    const release = acquireLock(path.join(folder, 'start.lock'));
    if (!release) return { state: 'preparing', jobId };
    try {
      if (fs.existsSync(intentPath)) return { state: 'preparing', jobId };
      const account = credit.select(), request = credit.request(account);
      const setup = await plan.prepare(request);
      const dispatch = { account, dispatchId: crypto.randomUUID(), environmentId: setup.environmentId, budgetCents, outputFormat: 'json', inputSha256: digest(prompt), startedAt: new Date().toISOString() };
      if (!put(intentPath, json(dispatch))) return { state: 'preparing', jobId };
      // 연결이 끊겨도 의도를 보존한다. 해당 세션을 목록에서 찾기 전에는 다시 생성하지 않는다.
      let receipt;
      try { receipt = await plan.start(request, setup, jobId, prompt, budgetCents, dispatch.dispatchId); }
      catch (error) {
        // 요청이 생성 전에 확실하게 거절된 경우만 명시적 '시작'으로 재시도한다. 타임아웃/5xx/응답 손실은 의도를 그대로 둔다.
        if ([400, 401, 403, 404, 413, 422, 429].includes(error.http)) {
          fs.renameSync(intentPath, path.join(folder, 'rejected-' + dispatch.dispatchId + '-http-' + error.http + '.json'));
        }
        throw error;
      }
      put(receiptPath, json(receipt));
      return { state: 'started', jobId, sessionId: receipt.sessionId, budgetCents };
    } finally { release(); }
  }
  const dispatch = readJSON(singleFile(intentPath));
  if (action === '시작' && digest(prompt) !== dispatch.inputSha256) throw Error('이미 보낸 기획의 입력이 바뀌었습니다. 같은 작업으로 중복 발행하지 않습니다.');
  const request = credit.request(dispatch.account);
  let receipt;
  if (fs.existsSync(receiptPath)) receipt = readJSON(singleFile(receiptPath));
  else {
    receipt = await recover(request, jobId, dispatch);
    if (!receipt) return { state: 'dispatch_unconfirmed', jobId };
    put(receiptPath, json(receipt));
  }
  if (receipt.jobId !== jobId) throw Error('편의 영수증에 다른 작업이 기록되어 있습니다.');
  const result = await plan.read(request, receipt);
  // 원격 상태와 비용을 먼저 기록한다. 멈춘 까닭과 제작본의 성립은 서로 다른 판단이다.
  if (!['running', 'rescheduling'].includes(result.sessionStatus)) recordUsage(folder, dispatch, receipt, result, credit);
  if (result.state !== 'completed') return { state: result.state, jobId, sessionId: receipt.sessionId, costUSD: result.costUSD };
  const raw = path.join(folder, '제작기획.md');
  put(raw, result.output.trim() + '\n');
  const draft = plan.parsePlan(result.output, dispatch.outputFormat || receipt.outputFormat);
  const final = path.join(folder, '제작기획.json');
  if (!put(final, json(draft)) && digest(json(readJSON(singleFile(final)))) !== digest(json(draft))) {
    throw Error('이미 회수된 기획과 원격 응답이 다릅니다. 기존 제작 파일을 보존했습니다.');
  }
  return { state: 'completed', jobId, sessionId: receipt.sessionId, output: final, costUSD: result.costUSD, costPending: result.costUSD === null, stoppedAtBudget: result.stoppedAtBudget === true };
}

if (require.main === module) run(...process.argv.slice(2, 5)).then(result => {
  console.log(JSON.stringify(result));
  if (!['preparing', 'started', 'running', 'rescheduling', 'completed'].includes(result.state)) process.exitCode = 2;
}).catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { run, accountSession };
