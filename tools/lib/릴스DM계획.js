'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { loadAccounts, CODE_ROOT, DEFAULT_ACCOUNTS, MEDIA_FALLBACK_ROOT } = require('./sns-publisher.js');
const { instagramUrl, normalizeDm } = require('./sns-dm.js');
const { 원고DM자료적용 } = require('./릴스DM폴더준비.js');

// CA6 — 구형 계획 호환용 역할 이름. 예전 계획은 곁 파일(dm-폴더.json)을 이 역할의 의존 파일로 실었지만, 새 계획에는 싣지 않는다.
// verifyDependencies는 이 역할을 바이트 비교에서 빼고, 자료 폴더 일치는 릴스DM자동연결.js의 폴더 대조 · 재평가가 맡는다(GA4)
const DM_FOLDER_OVERRIDE_ROLE = 'dm-folder-override';

// SYNK-talk의 바로 전달 본문은 자료 뒤에 중단 안내를 붙인다(11-27 받아쓰기 편).
const oldOptOut = "\n자동으로 보낸 메시지예요. 그만 받으려면 '중단'이라고 보내 주세요.";

function normalizedDirectDm(raw) {
  const dm = normalizeDm(raw);
  // 기존 등록기의 구형 원고 기본값은 text이다. 준비 CLI의 기본값(resource)과 다르다.
  if (dm) dm.opening_mode ??= 'text';
  if (dm?.public_reply_text === null) delete dm.public_reply_text;
  if (dm?.opening_mode === 'resource' && dm.message.endsWith(oldOptOut)) {
    dm.message = dm.message.slice(0, -oldOptOut.length);
  }
  return dm;
}

function inside(root, file) {
  const relative = path.relative(root, file);
  return relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

// GA3 — Windows 환경변수는 대소문자를 가리지 않으므로 대소문자만 다른 상속 키까지 지운 뒤 정한다
function dropEnvKey(env, name) {
  const lower = name.toLowerCase();
  for (const key of Object.keys(env)) if (key.toLowerCase() === lower) delete env[key];
}
function preparationEnv(repo, mediaFallbackRoot = MEDIA_FALLBACK_ROOT, base = process.env) {
  const env = { ...base };
  if (repo) { dropEnvKey(env, 'SYNK_SNS_PUBLISHER_ROOT'); env.SYNK_SNS_PUBLISHER_ROOT = path.resolve(repo); }
  // git 밖 미디어(영상)만 읽기 전용 보조 저장소에서 찾는다(GB1 · GA1)
  dropEnvKey(env, 'SYNK_SNS_MEDIA_FALLBACK_ROOT');
  if (mediaFallbackRoot) env.SYNK_SNS_MEDIA_FALLBACK_ROOT = path.resolve(mediaFallbackRoot);
  return env;
}

function runPreparation(args, failure, repo, mediaFallbackRoot) {
  // 코드는 이 사본(CODE_ROOT)의 도구를 쓰고, 계획에 담는 상대 경로는 데이터 저장소(repo) 기준으로 푼다.
  const env = preparationEnv(repo, mediaFallbackRoot);
  try {
    execFileSync(process.execPath, args, { cwd: CODE_ROOT, env, shell: false, windowsHide: true, stdio: 'ignore' });
  } catch {
    // execFileSync의 기본 오류에는 비공개 원고, 자료 ID 등 전체 인자가 들어 있다.
    throw new Error(failure);
  }
}

function configureDraft(file, output, dm, materialFile, repo, mediaFallbackRoot) {
  if (dm.campaign_id) throw new Error('기존 캠페인 ID는 이 준비 명령으로 바꿀 수 없습니다.');
  const resource = dm.resource;
  const args = ['tools/sns-DM준비.js', '--원고', file, '--계정ID', dm.account_id, '--자료명', dm.title,
    '--키워드', dm.keyword, '--문구', dm.message, '--자료폴더', resource.folder_id, '--자료함', resource.library_root,
    '--전달방식', dm.opening_mode];
  if (resource.kind === 'drive') {
    if (!materialFile || !path.isAbsolute(materialFile)) throw new Error('확인한 Drive 자료의 로컬 원본이 필요합니다.');
    args.push('--자료ID', resource.file_id, '--자료원본', materialFile);
  } else {
    args.push('--자료URL', resource.url);
  }
  if (dm.duration_mode === 'fixed') args.push('--종료', dm.ends_at);
  else args.push('--상시');
  if (dm.public_reply_text != null) args.push('--공개안내', dm.public_reply_text);
  if (dm.conversation_config) {
    const faq = path.join(output, 'FAQ.json');
    fs.writeFileSync(faq, JSON.stringify(dm.conversation_config), { flag: 'wx', mode: 0o600 });
    args.push('--FAQ', faq);
  }
  // 입력 문구가 자식 명령이나 셸 문법으로 해석되지 않게 인자 배열로만 부른다.
  runPreparation(args, '공식 DM 준비 도구가 원고 또는 자료 설정을 확인하지 못했습니다.', repo, mediaFallbackRoot);
  if (!isDeepStrictEqual(readJson(file).dm, dm)) throw new Error('공식 DM 준비 도구의 설정이 원고와 다릅니다.');
}

function preparePlan(repo, directory, candidate, { mediaFallbackRoot = MEDIA_FALLBACK_ROOT } = {}) {
  const { episode, itemId, account, postId, url, draft, videoFile, videoHash, keyword } = candidate;
  const output = fs.realpathSync(directory);
  if (!inside(fs.realpathSync(path.join(repo, '.tmp')), output)) {
    throw new Error('릴스 DM 계획은 공용 작업본 .tmp 아래에 준비합니다.');
  }
  if (!episode || path.basename(episode) !== episode || episode === '.' || episode === '..'
      || !/^\d{2}-[a-z0-9_-]+$/i.test(itemId) || itemId.slice(3) !== account
      || draft.id !== itemId || draft.platform !== 'instagram' || !/^(?:reel|reels)$/i.test(draft.format)
      || instagramUrl(url) !== 'https://www.instagram.com/p/' + postId + '/') {
    throw new Error('게시된 릴스와 원고의 게시물, 계정 또는 항목이 다릅니다.');
  }
  const postRoot = path.join(repo, 'docs', '마케팅', episode, '게시');
  const source = fs.realpathSync(candidate.draftFile || path.join(postRoot, itemId, '원고.json'));
  if (!inside(fs.realpathSync(postRoot), source)) throw new Error('게시 후 확인한 원고와 현재 편 원고가 다릅니다.');
  // 현재 원고에 곁 파일을 같은 규칙으로 적용한 값이 후보와 같고, 곁 파일도 후보가 본 그 바이트일 때만 준비한다
  const resolved = 원고DM자료적용(repo, episode, itemId, readJson(source));
  if (!isDeepStrictEqual(resolved.draft, draft)
      || (candidate.folderOverrideFile && resolved.override?.sha256 !== candidate.folderOverrideFile.sha256)) {
    throw new Error('게시 후 확인한 원고와 현재 편 원고가 다릅니다.');
  }
  const override = resolved.override;
  const accountsFile = path.join(repo, 'docs', '마케팅', 'sns-계정.json');
  const binding = loadAccounts(accountsFile).accounts[account];
  if (!binding || binding.platform !== 'instagram' || !binding.handle || binding.handle !== draft.account) {
    throw new Error('원고의 인스타그램 계정이 SNS 계정 원장과 다릅니다.');
  }
  const dm = normalizedDirectDm(draft.dm);
  if (!dm || dm.keyword !== keyword || !videoFile || !/^[a-f0-9]{64}$/i.test(videoHash)) {
    throw new Error('게시할 때 확인한 영상 지문과 원고의 DM 설정이 필요합니다.');
  }
  const metadata = { ...draft };
  delete metadata.dm;
  delete metadata.audioLanguage;
  delete metadata._비고;
  delete metadata._첫DM;
  if (!metadata.title) {
    metadata.title = readJson(path.join(postRoot, '준비.json')).제목 || draft.caption?.split(/\r?\n/, 1)[0];
  }

  const extension = path.extname(videoFile).toLowerCase();
  if (!['.mp4', '.mov'].includes(extension)) throw new Error('발행 도구가 읽을 수 있는 릴스 영상이 필요합니다.');
  const planFile = path.join(output, '계획.json');
  if (['계획.json', '계획.결과.json', '계획.md'].some(name => fs.existsSync(path.join(output, name)))) {
    throw new Error('이미 준비한 릴스 DM 계획이나 게시 영수증이 있습니다.');
  }
  const bundle = path.join(output, 'bundle');
  fs.mkdirSync(bundle, { mode: 0o700 });
  const itemDir = path.join(bundle, itemId);
  fs.mkdirSync(itemDir, { mode: 0o700 });
  fs.copyFileSync(videoFile, path.join(itemDir, 'video' + extension), fs.constants.COPYFILE_EXCL);
  const file = path.join(itemDir, '원고.json');
  fs.writeFileSync(file, JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  configureDraft(file, output, dm, candidate.materialFile, repo, mediaFallbackRoot);

  const args = ['tools/sns-발행.js', '--준비', '--묶음', bundle, '--출력', planFile];
  if (accountsFile !== DEFAULT_ACCOUNTS) args.push('--계정설정', accountsFile);
  runPreparation(args, '공식 발행 도구가 한 항목의 승인 전 계획을 만들지 못했습니다.', repo, mediaFallbackRoot);
  const plan = readJson(planFile);
  const [item] = plan.items;
  if (plan.items.length !== 1 || item.id !== itemId || item.accountKey !== account || item.account !== draft.account
      || item.approval !== null || item.errors.length || !isDeepStrictEqual(item.dm, dm)
      || item.dependencies.find(entry => entry.role === 'video')?.sha256 !== videoHash.toLowerCase()) {
    throw new Error('준비한 한 항목의 계획이 게시 영상, 원고 또는 DM 설정과 일치하지 않습니다.');
  }
  if (override) {
    // GA10 · GA1 · GA3 · CA3 — 곁 파일은 계획 의존 파일로 싣지 않는다. 준비하는 동안 바뀌지 않았는지만 보고,
    // 승인 뒤 변경 · 삭제는 승인 직전 재평가(현재 원고 + 곁 파일로 다시 만든 후보의 folder_id · 계획 지문 대조)가 잡는다
    const sha = createHash('sha256').update(fs.readFileSync(override.filePath)).digest('hex');
    if (sha !== override.sha256) throw new Error('계획을 준비하는 동안 전용 자료 폴더 기록(dm-폴더.json)이 바뀌었습니다.');
  }
  return planFile;
}

module.exports = { preparePlan, normalizedDirectDm, preparationEnv, DM_FOLDER_OVERRIDE_ROLE };
