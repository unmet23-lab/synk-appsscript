'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { instagramUrl } = require('./sns-dm');
const { resultFileFor, sha256File, dmPublicationHandoff, MEDIA_FALLBACK_ROOT } = require('./sns-publisher');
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

function pending(reason, planFile, extra = {}) {
  return { state: 'needs_reconciliation', reason, ...(planFile ? { planFile } : {}), ...extra };
}
// GA6 — 승인 기록도 게시 영수증도 없는 미실행 계획이 원고 · DM 설정만 다를 때만 「새 계획으로 바꿀 수 있는 불일치」로 표시한다
const replaceable = (item, receipt) => (item && !item.approval && !receipt ? { replaceableDraftMismatch: true } : {});

// 플랜 파일이 놓인 저장소 뿌리 — 계획 속 상대 경로와 게시결과 후속에 적힌 계획 경로의 기준이다
function ownerRoot(planFile, roots) {
  return roots.find(root => {
    const relative = path.relative(root, planFile);
    return relative && !relative.startsWith('..') && !path.isAbsolute(relative);
  }) || roots[0];
}

// 개별 예약은 .tmp/<작업>/계획.json에 한 항목을 준비했다. 새 자동화의 비공개 장부는 별도다.
// 운영 사본에서 돌면 과거 .tmp/dm-* 등록본은 git 밖이라 공용 작업본(mediaFallbackRoot)에만 있다 — 두 곳을 합쳐 읽는다(GB1 · 중복 제거).
function historyFiles(repo, knownPlans, roots = [repo]) {
  // 실제 경로로 중복을 걸러 같은 계획을 두 번 세지 않는다(장부의 known 표시는 유지)
  const byReal = new Map();
  const realKey = file => { try { return fs.realpathSync(file); } catch { return path.resolve(file); } };
  const add = (planFile, known) => {
    const key = realKey(planFile), previous = byReal.get(key);
    byReal.set(key, { planFile: previous?.planFile || planFile, known: Boolean(previous?.known || known) });
  };
  for (const file of knownPlans) {
    if (!path.isAbsolute(file) || !/\.json$/i.test(file)) throw new Error('장부의 DM 계획은 절대 경로여야 합니다.');
    add(path.resolve(file), true);
  }
  for (const base of roots) {
    const root = path.join(base, '.tmp');
    for (const dir of fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }) : []) {
      if (!dir.isDirectory() || !/^(?:dm|sns[-_]dm|comment[-_]dm)(?:[-_]|$)/i.test(dir.name)) continue;
      for (const name of ['계획.json', 'plan.json']) add(path.join(root, dir.name, name), false);
    }
  }
  const files = [];
  for (const { planFile, known } of byReal.values()) {
    const plan = optionalJson(planFile);
    const result = optionalJson(resultFileFor(planFile));
    if (plan?.schema === 'synk-sns-publish-plan/v1' || result?.schema === 'synk-sns-publish-result/v1') {
      files.push({ planFile, plan, result, known, root: ownerRoot(planFile, roots) });
    }
  }
  return files;
}

function privatePrefix(root, planFile, item) {
  // 기존 sns-dm-registration.js가 경로·항목으로 상태/잠금 파일을 고른다.
  const key = createHash('sha256').update(JSON.stringify({ itemId: item.id, planFile })).digest('hex');
  return path.join(root, key);
}

function matchesPrivateHandoff(planRepo, planFile, item, status, mediaFallbackRoot = null) {
  try {
    // 계획의 영상·원고 상대 경로와 계정 설정은 그 계획이 놓인 저장소(planRepo) 기준이다(GB3). git 밖 미디어만 보조 저장소에서 찾는다.
    const handoff = dmPublicationHandoff(planFile, item.id, { repoRoot: planRepo, mediaFallbackRoot });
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

function statusFor(repo, root, planFile, item, receipt, mediaFallbackRoot = null) {
  const prefix = privatePrefix(root, planFile, item);
  if (fs.existsSync(prefix + '.lock')) return pending('기존 계획의 등록 잠금이 남아 있습니다.', planFile);
  const status = optionalJson(prefix + '.status.json');
  const journal = optionalJson(prefix + '.journal.json');
  if (status?.state === 'registered' && /^D\d{4,}$/.test(status.routing_code) && journal?.stage === 'complete' &&
      receipt && matchesPrivateHandoff(repo, planFile, item, status, mediaFallbackRoot)) {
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

function readHistory(repo, registrationRoot = path.join(os.homedir(), 'SYNK_보안', 'sns-dm-publications'), knownPlans = [],
  { mediaFallbackRoot = MEDIA_FALLBACK_ROOT } = {}) {
  repo = path.resolve(repo);
  const fallback = mediaFallbackRoot && path.resolve(mediaFallbackRoot) !== repo ? path.resolve(mediaFallbackRoot) : null;
  const files = historyFiles(repo, knownPlans, fallback ? [repo, fallback] : [repo]);
  // GB3 — 계획은 그 계획 파일이 놓인 저장소(planRepo)의 계정 설정 · 원고 · 상대 경로로 검증한다. 데이터 저장소(repo)의 계획만
  // git 밖 미디어를 보조 저장소에서 찾고, 보조 저장소(공용 작업본)의 과거 계획은 그 저장소 하나만으로 본다.
  const planFallback = planRepo => (path.resolve(planRepo) === repo ? fallback : null);
  // 같은 자료함(library_root)에는 여러 게시물을 둘 수 있다. manifest를 실제 확인한 게시물 폴더만 비교한다.
  const occupied = new Map();
  function folderInUse(folder, url) {
    if (!occupied.has(folder)) {
      const posts = new Set();
      for (const { planFile, plan, result, root } of files) {
        for (const item of plan?.items || []) {
          if (item.dm?.resource?.folder_id !== folder) continue;
          const receipt = result?.items?.[item.id], post = canonical(receipt?.url);
          if (!post || receipt.state !== 'browser-published') continue;
          const prefix = privatePrefix(registrationRoot, planFile, item);
          const status = optionalJson(prefix + '.status.json'), journal = optionalJson(prefix + '.journal.json');
          const registered = status?.state === 'registered' && /^D\d{4,}$/.test(status.routing_code) && journal?.stage === 'complete';
          if ((registered || (status?.state === 'needs_reconciliation' && existingManifest(journal))) &&
              matchesPrivateHandoff(root, planFile, item, status, planFallback(root))) posts.add(post);
        }
      }
      occupied.set(folder, posts);
    }
    return [...occupied.get(folder)].some(post => post !== url);
  }
  // 12-15 — 키워드가 다른 릴스의 계획이 같은 자료 폴더를 가리킨 적이 있으면 공용 자료 폴더로 본다. 그 폴더의 등록 파일 주인을
  // 이력이 찾지 못해도(주인 계획이 치워졌거나 영상이 원본창고로 옮겨져 지문 대조가 안 될 때) 같은 폴더에 두 번째 등록 파일을 올리면
  // Talk가 manifest_already_exists로 막아, 전용 폴더 준비 없이 계획만 되풀이하다 「대조 필요」로 굳는다(PDF합치기 · 받아쓰기 · 가계부엑셀)
  // 12-15 2차 — 옛 계획을 정리하고 나면 계획만으로는 공용 폴더였다는 흔적이 사라진다. 다른 릴스가 「점유된 폴더」 판정으로
  // 전용 폴더로 옮겨 가며 남긴 곁 파일(dm-폴더.json)의 previous_folder_id도 그 폴더가 이미 쓰이고 있다는 근거로 본다
  let movedOff = null;
  // 예전 이력 조회가 읽던 폴더 링크와 Windows 정션의 점유 근거도 유지한다.
  const directory = (parent, entry) => entry.isDirectory() ||
    (entry.isSymbolicLink() && fs.statSync(path.join(parent, entry.name), { throwIfNoEntry: false })?.isDirectory());
  const movedOffFolders = () => {
    if (movedOff) return movedOff;
    const found = new Set();
    const marketing = path.join(repo, 'docs', '마케팅');
    for (const episode of fs.existsSync(marketing) ? fs.readdirSync(marketing, { withFileTypes: true }) : []) {
      if (!directory(marketing, episode)) continue;
      const posts = path.join(marketing, episode.name, '게시');
      let items;
      try { items = fs.readdirSync(posts, { withFileTypes: true }); } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') continue;
        throw error;
      }
      for (const item of items) {
        // 게시결과.json 등 일반 파일 아래를 읽으면 Linux에서는 ENOTDIR가 난다.
        if (!directory(posts, item)) continue;
        const side = optionalJson(path.join(posts, item.name, 'dm-폴더.json'));
        if (side?.schema === 'synk-reels-dm-folder/v1' && typeof side.previous_folder_id === 'string' &&
            side.previous_folder_id !== side.folder_id) found.add(side.previous_folder_id);
      }
    }
    // 도중에 읽기 실패한 결과로 다음 편의 폴더 점유를 판단하지 않는다.
    movedOff = found;
    return movedOff;
  };
  const sharedFolder = (folder, keyword) => files.some(({ plan }) =>
    (plan?.items || []).some(item => item?.dm?.resource?.folder_id === folder && item.dm.keyword !== keyword)) ||
    movedOffFolders().has(folder);
  const folderTaken = (candidate, url) =>
    folderInUse(candidate.draft.dm.resource.folder_id, url) || sharedFolder(candidate.draft.dm.resource.folder_id, candidate.keyword);
  return candidate => {
    const url = canonical(candidate.url);
    if (!url) return pending('게시물 주소를 대조해야 합니다.');
    const ledger = optionalJson(path.join(repo, 'docs', '마케팅', path.basename(candidate.episode), '게시', '게시결과.json'));
    const rows = resultRows(ledger).filter(row => row?.계정 === candidate.account && canonical(row.주소) === url);
    const notes = rows.flatMap(row => Array.isArray(row.후속) ? row.후속 : []);
    const sourceHash = candidate.videoHash || rows.find(row => row.지문)?.지문;
    const caption = candidate.draft.caption.trim();
    const matches = [];
    for (const { planFile, plan, result, known, root } of files) {
      const receipts = Object.entries(result?.items || {}).filter(([, r]) => canonical(r?.url) === url);
      const item = plan?.items?.find(i => i?.id === candidate.itemId);
      const relativePlan = path.relative(root, planFile).split(path.sep).join('/');
      const namedPlan = notes.some(line => typeof line === 'string' && line.includes(relativePlan));
      if (!receipts.length && !namedPlan && (!item?.dm || item.accountKey !== candidate.account || item.text !== caption)) continue;
      const receipt = result?.items?.[candidate.itemId];
      if (receipt?.url && canonical(receipt.url) && canonical(receipt.url) !== url && !receipts.length) continue;
      if (!item?.dm || item.accountKey !== candidate.account || item.account !== candidate.draft.account || item.text !== caption) {
        matches.push(pending('기존 게시 기록과 이번 원고가 다릅니다.', planFile, replaceable(item, receipt)));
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
        matches.push(pending('기존 계획과 이번 원고의 키워드, 자료 또는 DM 설정을 대조해야 합니다.', planFile, replaceable(item, receipt)));
        continue;
      }
      const status = statusFor(root, registrationRoot, planFile, item, receipt, planFallback(root));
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
      return folderTaken(candidate, url)
        ? { state: 'resource_folder_in_use', reason: '기존 DM 등록본이 있는 폴더입니다. 이 편의 전용 자료 폴더를 확인해 주세요.' }
        : null;
    }
    if (trace && (trace.state !== existing.state || (trace.code && trace.code !== existing.code))) {
      return pending('편의 등록 흔적과 기존 계획의 상태를 함께 대조해야 합니다.', existing.planFile);
    }
    // GA6 — 게시결과 등록 흔적이 있으면 원고 불일치라도 바꿀 수 있는 미실행 계획으로 보지 않는다
    if (trace && existing.replaceableDraftMismatch) {
      const { replaceableDraftMismatch: _drop, ...rest } = existing;
      return rest;
    }
    // GA2 — 미실행 옛 계획과만 다르더라도, 지금 후보의 자료 폴더를 기존 등록본이 쓰고 있으면(예: dm-폴더.json이 지워져 공용 폴더로 돌아감)
    // 교체 가능으로 보지 않고 폴더 점유로 알린다 → 자동화가 전용 폴더 준비부터 다시 한다
    if (existing.replaceableDraftMismatch && folderTaken(candidate, url)) {
      return { state: 'resource_folder_in_use', reason: '기존 DM 등록본이 있는 폴더입니다. 이 편의 전용 자료 폴더를 확인해 주세요.' };
    }
    return existing;
  };
}

module.exports = { readHistory };
