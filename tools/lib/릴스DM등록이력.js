'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { instagramUrl } = require('./sns-dm');
const { resultFileFor, sha256File, dmPublicationHandoff } = require('./sns-publisher');
const { resultRows } = require('./게시성과연결');
const { normalizedDirectDm } = require('./릴스DM계획');

function optionalJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error('기존 DM 기록을 읽을 수 없습니다: ' + path.basename(file), { cause: error });
  }
}

function canonical(url) {
  try { return instagramUrl(url); } catch { return null; }
}

function pending(reason, planFile) {
  return { state: 'needs_reconciliation', reason, ...(planFile ? { planFile } : {}) };
}

// 개별 예약은 .tmp/<작업>/계획.json에 한 항목을 준비했다. 새 자동화의 비공개 장부는 별도다.
function historyFiles(repo, knownPlans) {
  const root = path.join(repo, '.tmp');
  const paths = new Map();
  for (const file of knownPlans) {
    if (!path.isAbsolute(file) || !/\.json$/i.test(file)) throw new Error('장부의 DM 계획은 절대 경로여야 합니다.');
    paths.set(path.resolve(file), true);
  }
  for (const dir of fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }) : []) {
    if (!dir.isDirectory() || !/^(?:dm|sns[-_]dm|comment[-_]dm)(?:[-_]|$)/i.test(dir.name)) continue;
    for (const name of ['계획.json', 'plan.json']) {
      const planFile = path.join(root, dir.name, name);
      if (!paths.has(planFile)) paths.set(planFile, false);
    }
  }
  const files = [];
  for (const [planFile, known] of paths) {
    const plan = optionalJson(planFile);
    const result = optionalJson(resultFileFor(planFile));
    if (plan?.schema === 'synk-sns-publish-plan/v1' || result?.schema === 'synk-sns-publish-result/v1') {
      files.push({ planFile, plan, result, known });
    }
  }
  return files;
}

function privatePrefix(root, planFile, item) {
  // 기존 sns-dm-registration.js가 경로·항목으로 상태/잠금 파일을 고른다.
  const key = createHash('sha256').update(JSON.stringify({ itemId: item.id, planFile })).digest('hex');
  return path.join(root, key);
}

function matchesPrivateHandoff(planFile, item, status) {
  try {
    const handoff = dmPublicationHandoff(planFile, item.id);
    // private status.fingerprint는 승인한 원고·자료·공개 주소·확인 시각을 정렬해 계산한 지문이다.
    const sortKeys = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value;
    const fingerprint = createHash('sha256').update(JSON.stringify(handoff, sortKeys)).digest('hex');
    return fingerprint === status?.fingerprint;
  } catch { return false; }
}

function existingManifest(journal) {
  return journal?.stage === 'needs_reconciliation' && journal.reason === 'manifest_upload_not_confirmed' &&
    journal.error === 'manifest_already_exists';
}

function statusFor(root, planFile, item, receipt) {
  const prefix = privatePrefix(root, planFile, item);
  if (fs.existsSync(prefix + '.lock')) return pending('기존 계획의 등록 잠금이 남아 있습니다.', planFile);
  const status = optionalJson(prefix + '.status.json');
  const journal = optionalJson(prefix + '.journal.json');
  if (status?.state === 'registered' && /^D\d{4,}$/.test(status.routing_code) && journal?.stage === 'complete' &&
      receipt && matchesPrivateHandoff(planFile, item, status)) {
    return { state: 'registered', planFile, code: status.routing_code };
  }
  if (status || journal) {
    const reason = existingManifest(journal)
      ? '기존 등록본이 있어 업로드 결과 대조가 필요합니다.' : '기존 계획의 등록 기록을 대조해야 합니다.';
    return pending(reason, planFile);
  }
  if (item.approval && !(item.approval.version === 2 && item.approval.contentHash === item.contentHash && item.approval.publicationHash)) {
    return pending('기존 승인의 지문을 확인해야 합니다.', planFile);
  }
  return { state: item.approval || receipt ? 'approved' : 'previously_prepared', planFile };
}

function publicTrace(candidate, rows) {
  const lines = rows.flatMap(row => Array.isArray(row.후속) ? row.후속 : []);
  const note = candidate.draft?._첫DM?.등록;
  if (typeof note === 'string' && /\bD\d{4,}\b/.test(note)) {
    const urls = note.match(/https:\/\/(?:www\.)?instagram\.com\/(?:p|reel)\/[\w-]+\//g) || [];
    if (!urls.length || !urls.every(url => canonical(url) === canonical(candidate.url))) {
      return pending('원고에 남은 DM 등록 코드의 게시물 주소를 대조해야 합니다.');
    }
    lines.push(note);
  }
  const mentioned = new Set(lines.flatMap(line => typeof line === 'string' ? line.match(/\bD\d{4,}\b/g) || [] : []));
  if (mentioned.size > 1) return pending('이 게시물의 기록에 등록 코드가 여럿입니다.');
  for (const line of lines) {
    const code = typeof line === 'string' && line.match(/\bD\d{4,}\b/)?.[0];
    if (!code) continue;
    if (/\bregistered\b/.test(line) && /catchup_verified[\s:="`]+true\b/.test(line)) {
      return { state: 'registered', code, reason: '게시물의 기존 등록 완료 기록' };
    }
  }
  if (lines.some(line => typeof line === 'string' && /\bD\d{4,}\b/.test(line))) {
    return pending('이 게시물에 남은 DM 등록 코드를 확인해야 합니다.');
  }
  return null;
}

function readHistory(repo, registrationRoot = path.join(os.homedir(), 'SYNK_보안', 'sns-dm-publications'), knownPlans = []) {
  repo = path.resolve(repo);
  const files = historyFiles(repo, knownPlans);
  // 같은 자료함(library_root)에는 여러 게시물을 둘 수 있다. manifest를 실제 확인한 게시물 폴더만 비교한다.
  const occupied = new Map();
  function folderInUse(folder, url) {
    if (!occupied.has(folder)) {
      const posts = new Set();
      for (const { planFile, plan, result } of files) {
        for (const item of plan?.items || []) {
          if (item.dm?.resource?.folder_id !== folder) continue;
          const receipt = result?.items?.[item.id], post = canonical(receipt?.url);
          if (!post || receipt.state !== 'browser-published') continue;
          const prefix = privatePrefix(registrationRoot, planFile, item);
          const status = optionalJson(prefix + '.status.json'), journal = optionalJson(prefix + '.journal.json');
          const registered = status?.state === 'registered' && /^D\d{4,}$/.test(status.routing_code) && journal?.stage === 'complete';
          if ((registered || (status?.state === 'needs_reconciliation' && existingManifest(journal))) &&
              matchesPrivateHandoff(planFile, item, status)) posts.add(post);
        }
      }
      occupied.set(folder, posts);
    }
    return [...occupied.get(folder)].some(post => post !== url);
  }
  return candidate => {
    const url = canonical(candidate.url);
    if (!url) return pending('게시물 주소를 대조해야 합니다.');
    const ledger = optionalJson(path.join(repo, 'docs', '마케팅', path.basename(candidate.episode), '게시', '게시결과.json'));
    const rows = resultRows(ledger).filter(row => row?.계정 === candidate.account && canonical(row.주소) === url);
    const notes = rows.flatMap(row => Array.isArray(row.후속) ? row.후속 : []);
    const sourceHash = candidate.videoHash || rows.find(row => row.지문)?.지문;
    const caption = candidate.draft.caption.trim();
    const matches = [];
    for (const { planFile, plan, result, known } of files) {
      const receipts = Object.entries(result?.items || {}).filter(([, r]) => canonical(r?.url) === url);
      const item = plan?.items?.find(i => i?.id === candidate.itemId);
      const relativePlan = path.relative(repo, planFile).split(path.sep).join('/');
      const namedPlan = notes.some(line => typeof line === 'string' && line.includes(relativePlan));
      if (!receipts.length && !namedPlan && (!item?.dm || item.accountKey !== candidate.account || item.text !== caption)) continue;
      const receipt = result?.items?.[candidate.itemId];
      if (receipt?.url && canonical(receipt.url) && canonical(receipt.url) !== url && !receipts.length) continue;
      if (!item?.dm || item.accountKey !== candidate.account || item.account !== candidate.draft.account || item.text !== caption) {
        matches.push(pending('기존 게시 기록과 이번 원고가 다릅니다.', planFile));
        continue;
      }
      if (receipts.length) {
        if (receipts.length !== 1 || receipts[0][0] !== item.id || receipt.account !== item.account ||
            receipt.state !== 'browser-published' || receipt.contentHash !== item.contentHash ||
            !item.approval?.publicationHash || receipt.publicationHash !== item.approval.publicationHash) {
          matches.push(pending('기존 승인과 게시 영수증을 대조해야 합니다.', planFile));
          continue;
        }
      } else {
        const video = item.dependencies?.find(d => d.role === 'video')?.sha256;
        const actual = sourceHash ||
          (candidate.videoFile && fs.existsSync(candidate.videoFile) ? sha256File(candidate.videoFile) : null);
        if (!namedPlan && video && actual && video !== actual) continue;
        if (receipt || (!namedPlan && (!video || !actual)) || (video && actual && video !== actual)) {
          matches.push(pending('기존 계획의 게시물과 영상을 대조해야 합니다.', planFile));
          continue;
        }
      }
      let sameDm = false;
      try {
        sameDm = item.dm.keyword === candidate.keyword &&
          isDeepStrictEqual(normalizedDirectDm(item.dm), normalizedDirectDm(candidate.draft.dm));
      } catch { /* 만료되거나 읽을 수 없는 설정을 새 요청으로 바꾸지 않는다. */ }
      if (!sameDm) {
        matches.push(pending('기존 계획과 이번 원고의 키워드, 자료 또는 DM 설정을 대조해야 합니다.', planFile));
        continue;
      }
      const status = statusFor(registrationRoot, planFile, item, receipt);
      if (!known || status.state !== 'previously_prepared') matches.push(status);
    }
    // 게시 전 시범 묶음과 게시 뒤 승인한 개별 예약 묶음이 함께 남기도 한다.
    const started = matches.filter(m => m.state !== 'previously_prepared');
    const relevant = started.length ? started : matches;
    if (relevant.length > 1) return pending('이 게시물을 가리키는 기존 DM 계획이 여럿입니다.');
    const trace = publicTrace(candidate, rows);
    const [existing] = relevant;
    if (!existing) {
      if (trace) return trace;
      return folderInUse(candidate.draft.dm.resource.folder_id, url)
        ? { state: 'resource_folder_in_use', reason: '기존 DM 등록본이 있는 폴더입니다. 이 편의 전용 자료 폴더를 확인해 주세요.' }
        : null;
    }
    if (trace && (trace.state !== existing.state || (trace.code && trace.code !== existing.code))) {
      return pending('편의 등록 흔적과 기존 계획의 상태를 함께 대조해야 합니다.', existing.planFile);
    }
    return existing;
  };
}

module.exports = { readHistory };
