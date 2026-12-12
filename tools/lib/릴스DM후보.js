'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { instagramUrl, normalizeDm } = require('./sns-dm.js');
const { readJson, sha256File, loadAccounts, MEDIA_FALLBACK_ROOT } = require('./sns-publisher.js');
const { resultRows } = require('./게시성과연결.js');
const { SITE, pdfOf, pdfHref } = require('../../docs/마케팅/맞춤도구/prompts/page.js');
const { 원고DM자료적용 } = require('./릴스DM폴더준비.js');

function requireMatch(condition, message) {
  if (!condition) throw new Error(message);
}

function episodeFile(repo, folder, name) {
  requireMatch(typeof name === 'string' && name.trim(), '편 파일 경로가 비었습니다.');
  const file = path.resolve(repo, name);
  const relative = path.relative(folder, file);
  requireMatch(relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative),
    '준비표가 다른 편의 파일을 가리킵니다.');
  if (fs.existsSync(file)) {
    const actual = path.relative(fs.realpathSync(folder), fs.realpathSync(file));
    requireMatch(actual && actual !== '..' && !actual.startsWith('..' + path.sep) && !path.isAbsolute(actual),
      '편 파일의 실제 위치가 다른 폴더입니다.');
  }
  return file;
}

/**
 * repo에 없는 git 밖 파일(최종.mp4 · 배포 원본)을 읽기 전용 보조 저장소(mediaFallbackRoot)의 같은 상대 경로에서 찾는다(GB1).
 * 링크 · 정션 · 중간 폴더 링크로 실제 위치가 기대 경로와 다르면 쓰지 않는다. 못 찾으면 받은 repo 쪽 경로 그대로.
 */
function withFallback(repo, mediaFallbackRoot, file) {
  if (!mediaFallbackRoot || fs.existsSync(file)) return file;
  const root = path.resolve(mediaFallbackRoot);
  if (root === path.resolve(repo)) return file;
  const relative = path.relative(path.resolve(repo), file);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return file;
  const alt = path.join(root, relative);
  try {
    const stat = fs.lstatSync(alt);
    if (!stat.isFile() || stat.isSymbolicLink()) return file;
    const real = fs.realpathSync(alt);
    return real === path.join(fs.realpathSync(root), relative) ? real : file;
  } catch { return file; }
}

function observedTime(value, now) {
  const match = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  const millis = Date.parse(value);
  requireMatch(match && Number.isFinite(millis) && millis <= now, '실제 게시 관측 시각을 확인해야 합니다.');
  const day = Date.parse(match[1] + 'T00:00:00Z');
  requireMatch(Number.isFinite(day) && new Date(day).toISOString().startsWith(match[1] + 'T'),
    '게시 관측 날짜가 올바르지 않습니다.');
  return value;
}

function links(text) {
  return [...new Set((String(text || '').match(/https?:\/\/[^\s<>"'「」()]+/giu) || []).map(link => link.replace(/[.,;!?]+$/, '')))];
}

function commentRequests(caption) {
  const requests = /댓글(?:로|에|에다|창에)?\s*["'“‘「『]?([a-z0-9가-힣_-]{1,30}?)["'”’」』]?\s*(?:(?:이?라고|이?라|을|를)\s*)?(?:남[겨기]|적[어으]|달[아면]|써)/gi;
  return [...String(caption || '').matchAll(requests)];
}

function materials(repo, folder, episode, prep, draft, dm, mediaFallbackRoot) {
  const first = draft._첫DM;
  const delivered = links(dm.message);
  if (first) {
    requireMatch(first.키워드 === dm.keyword, '첫 DM과 등록 설정의 키워드가 다릅니다.');
    const firstLinks = links(first.문구);
    requireMatch(firstLinks.length === delivered.length && firstLinks.every(link => delivered.includes(link)),
      '첫 DM과 등록 문구의 자료 주소가 다릅니다.');
  }
  if (dm.resource.kind === 'drive') {
    const source = prep.자료?.원본 || prep.자료?.PDF || prep.시험?.나눌자료;
    const materialFile = withFallback(repo, mediaFallbackRoot, episodeFile(repo, folder, source));
    requireMatch(sha256File(materialFile) === dm.resource.sha256, 'Drive 배포 파일과 이 편의 원본 지문이 다릅니다.');
    if (first?.자료ID || prep.자료?.자료ID) {
      requireMatch([first?.자료ID, prep.자료?.자료ID].filter(Boolean).every(id => id === dm.resource.file_id), 'Drive 파일 ID가 다릅니다.');
    }
    const resource = 'https://drive.google.com/open?id=' + dm.resource.file_id;
    const evidence = [...delivered, first?.자료주소].filter(Boolean);
    for (const link of evidence) {
      const url = new URL(link);
      const id = /^\/file\/d\/([\w-]+)(?:\/|$)/.exec(url.pathname)?.[1] || url.searchParams.get('id');
      requireMatch(url.protocol === 'https:' && url.host === 'drive.google.com' && !url.username && !url.password &&
        id === dm.resource.file_id, 'Drive 자료의 링크와 파일 ID가 다릅니다.');
    }
    return { resources: [resource, 'SHA256 ' + dm.resource.sha256], materialFile };
  }

  const base = dm.resource.url;
  const prompt = prep.프롬프트;
  const expected = new Set();
  if (base === SITE) {
    const catalog = path.join(repo, 'docs/마케팅/맞춤도구/prompts/프롬프트.json');
    requireMatch(prompt && path.resolve(repo, prompt.본문 || '.') === catalog && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(prompt.id),
      '이 편의 프롬프트 원문과 항목 ID가 필요합니다.');
    const items = readJson(catalog).항목.filter(item => item.id === prompt.id);
    const url = SITE + '#' + prompt.id;
    requireMatch(items.length === 1 && items[0].편 === episode && prompt.주소 === url, '프롬프트 원문 항목의 편·자료 주소가 다릅니다.');
    expected.add(url);
    const pdf = pdfOf(repo, episode);
    if (prep.자료?.PDF) {
      requireMatch(pdf && episodeFile(repo, folder, prep.자료.PDF) === pdf, '준비표의 PDF와 프롬프트 항목의 배포 파일이 다릅니다.');
    }
    if (pdf) expected.add(new URL(pdfHref(items[0]), SITE).href);
    const pdfPromised = /PDF(?:로|\s*파일로|를)\s*(?:DM|보내|드[리려릴])/i.test(draft.caption);
    if (pdfPromised || prep.자료?.PDF) {
      requireMatch(pdf && delivered.includes(new URL(pdfHref(items[0]), SITE).href), '보내기로 한 이 편의 PDF 주소가 DM에 없습니다.');
    }
    requireMatch(delivered.length > 0, 'DM에 이 편의 프롬프트 항목 또는 배포 파일 주소가 없습니다.');
    if (first?.자료주소) requireMatch(delivered.includes(first.자료주소), '첫 DM의 자료 주소가 등록 문구와 다릅니다.');
  } else {
    const prepared = [prep['끝 행동 링크'], prep.자료?.주소, first?.자료주소].filter(Boolean);
    requireMatch(prepared.length && prepared.every(link => link === base), '원고와 준비표에서 같은 배포 주소를 확인해야 합니다.');
    expected.add(base);
    if (!delivered.length) return { resources: [base] };
  }
  requireMatch(delivered.every(link => expected.has(link)), 'DM에 이 편의 배포 자료와 다른 주소가 있습니다.');
  return { resources: delivered };
}

function inspectRow(repo, episode, folder, prep, slot, rows, config, now, mediaFallbackRoot) {
  const account = slot.계정;
  const draftFile = episodeFile(repo, folder, slot.원고);
  // GA10 — 자동화가 만든 전용 폴더는 원고.json이 아니라 곁 파일(dm-폴더.json)에 있다. 원고의 자료함 · 자료 폴더가 곁 파일을 쓸 때와 같을 때만 적용한다
  const { draft, override: folderOverride } = 원고DM자료적용(repo, episode, path.basename(path.dirname(draftFile)), readJson(draftFile));
  const requests = commentRequests(draft.caption);
  const promisesDelivery = requests.some(match => {
    const paragraph = match.input.slice(match.index).split(/\n\s*\n/, 1)[0];
    return /(?:보내|보낼|전달|드려요|드릴|받[아으]|DM|디엠)/i.test(paragraph);
  });
  if (!draft.dm && !promisesDelivery) return null;
  const dm = normalizeDm(draft.dm, { now });
  requireMatch(dm && promisesDelivery && requests.every(match => match[1] === dm.keyword), '릴스 캡션의 자료 약속·댓글 키워드와 DM 설정이 일치하지 않습니다.');
  const itemId = draft.id;
  const owner = config.accounts[account];
  requireMatch(typeof itemId === 'string' && itemId.replace(/^\d{2}-/, '') === account &&
    draftFile === path.join(folder, '게시', itemId, '원고.json') &&
    draft.platform === 'instagram' && /^(?:reel|reels)$/i.test(draft.format) &&
    owner?.platform === draft.platform && owner.handle === draft.account,
    '원고 항목·인스타그램 계정·릴스 형식이 준비표와 계정 원장에 일치해야 합니다.');
  const igIds = [owner.igUserId, owner.instagramUserId, owner.ig_user_id, owner.instagram_user_id].filter(id => id != null);
  requireMatch(igIds.every(id => String(id) === dm.account_id), '등록할 Instagram 사용자 ID가 연결 계정과 다릅니다.');
  requireMatch(rows.length === 1, '같은 계정의 게시 결과가 여러 개입니다.');
  const row = rows[0];
  const observedAt = observedTime(row.게시관측시각, now);
  const postId = row.게시물ID;
  requireMatch(row.플랫폼 === 'instagram' && row.편ID === episode && typeof postId === 'string' &&
    instagramUrl(row.주소) === 'https://www.instagram.com/p/' + postId + '/', '게시물 주소·ID·플랫폼·편이 일치하지 않습니다.');
  requireMatch(/^[a-f0-9]{64}$/.test(row.지문), '게시 영상 지문이 없습니다.');
  // 영상(최종.mp4 등)은 git 밖이라 운영 사본에 없을 수 있다 — repo에 먼저, 없으면 읽기 전용 보조 저장소에서 찾는다
  const files = [...new Set([slot.올리기판, slot.파일].filter(Boolean))]
    .map(name => withFallback(repo, mediaFallbackRoot, episodeFile(repo, folder, name)));
  const present = files.filter(file => fs.existsSync(file));
  const videoFile = present.find(file => sha256File(file) === row.지문) || null;
  requireMatch(!present.length || videoFile, '게시한 영상의 지문과 편의 영상이 다릅니다.');
  return { episode, itemId, account, postId, url: row.주소, observedAt, draft, draftFile, videoFile,
    videoHash: row.지문, keyword: dm.keyword, ...(folderOverride ? { folderOverrideFile: folderOverride } : {}),
    ...materials(repo, folder, episode, prep, draft, dm, mediaFallbackRoot) };
}

function inspectEpisode(repo, episode, { now = Date.now(), mediaFallbackRoot = MEDIA_FALLBACK_ROOT } = {}) {
  const candidates = [], issues = [];
  try {
    requireMatch(typeof episode === 'string' && /^[\p{L}\p{N}_. -]+$/u.test(episode) && !/^\.+$/.test(episode), '편 폴더 이름을 확인해 주세요.');
    repo = path.resolve(repo);
    const folder = path.join(repo, 'docs/마케팅', episode);
    const receipt = path.join(folder, '게시', '게시결과.json');
    if (!fs.existsSync(receipt)) return { candidates, issues };
    const result = readJson(receipt);
    // Earlier booking-only records stored channel schedules without a publication receipt.
    if (!result.판 && !result.추가게시 && result.채널) return { candidates, issues };
    requireMatch(Array.isArray(result.판) || Array.isArray(result.추가게시), '게시 결과에 판 목록이 없습니다.');
    const all = resultRows(result);
    const hidden = all.filter(row => row.숨김 || /삭제|비공개|보관|숨김/.test(row.상태));
    const published = all.filter(row => row.상태 === '게시됨' && !row.숨김 &&
      (row.플랫폼 === 'instagram' || /-instagram$/.test(row.계정)) &&
      !hidden.some(other => other.계정 === row.계정 && (other.주소 === row.주소 || (row.게시물ID && other.게시물ID === row.게시물ID))));
    if (!published.length) return { candidates, issues };
    // 준비표 없이 손으로 올린 편(ORIG5 · PULSE 티저처럼 게시결과만 있는 편)은 DM 원고(원고.json) 판이 없어 고를 것이 없다(12-12 —
    // 매 회차 ENOENT를 「⚠ 점검」으로 내 예약큐 회차가 사람 몫으로 끝났다). 준비표가 있는데 판이 안 맞는 경우는 아래에서 그대로 알린다.
    const prepFile = path.join(folder, '게시', '준비.json');
    if (!fs.existsSync(prepFile)) return { candidates, issues };
    const prep = readJson(prepFile);
    requireMatch(Array.isArray(prep.판), '준비표에 판 목록이 없습니다.');
    const config = loadAccounts(path.join(repo, 'docs/마케팅/sns-계정.json'));
    for (const account of new Set(published.map(row => row.계정))) {
      try {
        const slots = prep.판.filter(slot => slot.계정 === account);
        requireMatch(slots.length === 1, '게시 계정에 맞는 준비표의 판을 하나로 확인할 수 없습니다.');
        if (!slots[0].원고?.endsWith('원고.json')) continue;
        const candidate = inspectRow(repo, episode, folder, prep, slots[0], published.filter(row => row.계정 === account), config, now, mediaFallbackRoot);
        if (candidate) candidates.push(candidate);
      } catch (error) {
        issues.push({ episode, account, reason: error.message });
      }
    }
  } catch (error) {
    issues.push({ episode, reason: error.message });
  }
  return { candidates, issues };
}

module.exports = { inspectEpisode, withFallback };
