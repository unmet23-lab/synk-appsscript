/* 가게 숏폼 제작 방(/solio/shortform/)의 순수 모델. DOM이 없다.
   본체 스냅샷과 화면 안 상태(local)에서 8개 화면 상태 가운데 하나와 그릴 글을 만든다.
   화면 글은 이 파일의 고정 문구만 쓴다. 가운뎃점 · 줄표 · 내부 기술 낱말은 쓰지 않는다(SF_BANNED 시험으로 0건을 본다) */

export const SF_BANNED = /[·—–]|Claude\s*Code|C2PA|BT\.709|LUFS|매니페스트|Brand\s*Kit|벤치마크|렌더|프리셋/u;
export const SF_STATES = Object.freeze(['loading', 'first_setup', 'insufficient', 'ready', 'progress', 'editing', 'disclosure_pending', 'export_failed']);

export const SF_TEXT = Object.freeze({
  title: '가게 숏폼 제작',
  lead: '가게 마스코트와 매장 사진으로 15초 세로 홍보 영상을 만듭니다.',
  close: '닫기',
  loading: '가게 자료를 불러오는 중입니다.',
  storeLabel: '어느 가게의 영상인가요',
  assetsTitle: '마스코트와 가게 자료',
  assetsLead: '내 가게 마스코트와 직접 찍은 매장 사진만 씁니다. 다른 가게나 예시 그림은 넣지 않습니다.',
  firstLead: '먼저 마스코트 그림 1장과 매장 사진 1장을 넣어 주세요.',
  insufficientLead: '영상을 만들려면 아래 자료가 더 필요합니다.',
  needMascot: '마스코트 그림 1장',
  needPhoto: '직접 찍은 매장이나 메뉴 사진 1장',
  needFacts: '메뉴 이름, 가격, 가게 자랑 가운데 두 가지',
  addMascot: '마스코트 넣기',
  addPhoto: '매장 사진 넣기',
  addMusic: '배경 음악 넣기',
  mascots: '마스코트',
  photos: '매장 사진',
  music: '배경 음악',
  remove: '빼기',
  removeConfirm: '이 자료만 빼기',
  removeCancel: '그대로 두기',
  removeAsk: '이 자료 하나만 뺍니다. 이미 저장한 영상은 그대로 남습니다.',
  declareTitle: '넣기 전에 알려 주세요',
  rights: '이 자료를 쓸 권리가 있습니다',
  aiAsk: 'AI로 만든 자료인가요',
  aiYes: '예', aiNo: '아니요', aiUnknown: '잘 모르겠습니다',
  styleAsk: '어떤 그림인가요',
  styleCharacter: '캐릭터 그림', stylePhoto: '실제 사진', styleSynthetic: '사진처럼 만든 AI 그림',
  faceAsk: '사람 얼굴이 보입니다',
  realAsk: '실제처럼 보이나요',
  mascotName: '마스코트 이름',
  pickFile: '파일 고르기',
  presetTitle: '어떤 홍보인가요',
  presetCafe: '신메뉴 홍보', presetLunch: '점심과 특가 안내', presetEvent: '시즌 이벤트',
  briefLabel: '한 줄 소개',
  briefHint: '예: 겨울 한정 딸기 라떼가 나왔습니다',
  menuName: '메뉴 이름', price: '가격', feature: '가게 자랑',
  brandTitle: '가게 이름과 색',
  brandName: '가게 이름', colorMain: '대표 색', colorSub: '보조 색',
  brandFromKit: '확정한 브랜드 색과 가게 이름을 씁니다.',
  aiCopy: 'AI 문구 다듬기',
  aiCopyHint: '켜면 가게 글만 AI에게 보내 문장을 다듬습니다. 사진은 보내지 않습니다.',
  make: '영상 만들기',
  newVideo: '새 영상 만들기',
  backToResult: '완성한 영상으로 돌아가기',
  backToRoom: '돌아가기',
  progressTitle: '영상을 만드는 중입니다',
  progressLead: '보통 1분 안에 끝납니다. 이 컴퓨터 안에서만 만듭니다.',
  stop: '그만두기',
  resultTitle: '완성한 영상',
  stripLabel: '장면 미리보기',
  playerLabel: '영상 재생',
  editTitle: '글자 고치기',
  editLead: '자막과 마지막 문구, 강조 색만 바꿀 수 있습니다. 몇 번을 고쳐도 비용이 들지 않습니다.',
  lastPhrase: '마지막 문구',
  accent: '강조 색',
  remake: '고친 글자로 다시 만들기',
  disclosureTitle: '올릴 때 꼭 켜세요',
  noAi: 'AI 생성 자료 없음 (별도 AI 표시 불필요)',
  confirmAi: '올릴 때 표시를 켜겠다고 확인했습니다',
  unconfirmed: '아직 확인하지 않았습니다. 저장은 할 수 있지만 올리기 전에 꼭 확인해 주세요.',
  confirmed: '확인했습니다. 이 영상 파일에 맞춰 기록해 두었습니다.',
  aiInFile: '파일에 AI 제작 정보가 들어 있어 별도 확인이 필요하지 않습니다.',
  saveVideo: '영상 저장',
  saveDraft: '성능 측정 초안 저장',
  saveDraftHint: '고급 기능: 제작 시간과 비용을 비교용 파일로 남깁니다.',
  saved: '저장했습니다. 영상과 짝 파일을 함께 저장했습니다.',
  savedDraft: '성능 측정 초안을 저장했습니다.',
  exportFailedTitle: '저장하지 못했습니다',
  keptTitle: '보존된 파일 안내',
  retry: '다시 저장하기',
  kept: '이미 만든 파일은 지우지 않고 그대로 두었습니다. 새 이름으로 다시 저장해 주세요.',
  keptVolumeUnsupported: '이미 만든 파일은 지우지 않고 그대로 두었습니다. 이 컴퓨터 안의 다른 폴더를 골라 다시 저장해 주세요.',
  keptConfirmed: '이 앱이 만들다 멈춘 파일',
  keptUnknown: '이 앱이 만든 파일인지 확인할 수 없는 파일',
  noticeTitle: '끝까지 저장되지 못한 파일이 있습니다',
  lockNoticeTitle: '저장한 파일에 잠금이 남아 있을 수 있습니다',
  dismissNotice: '안내 닫기',
  dismissNoticeDone: '안내를 닫았습니다.',
  keptLockOnly: '이미 저장을 마친 파일은 그대로 두었습니다. 다시 저장할 필요는 없으며 수정이나 삭제가 안 될 때만 잠금을 해제해 주세요.',
  keptCompletedLock: '저장을 마친 완성 파일',
  keptLockHint: '잠금이 남아 있을 수 있습니다. Mac Finder에서 파일 정보 가져오기를 열어 잠금 체크를 해제해 주세요.',
  newName: '새 이름 예시',
  wipeTitle: '이 가게 자료 모두 지우기',
  wipeLead: '마스코트, 사진, 만든 영상을 이 앱에서 모두 지웁니다. 이미 내 폴더에 저장한 영상은 지워지지 않습니다.',
  wipeConfirm: '모두 지우기',
  wipeCancel: '그대로 두기',
  wiped: '이 가게 자료를 모두 지웠습니다. 내 폴더에 저장한 영상은 그대로 있습니다.',
  visits: '최근 14일 방문',
  exportsDone: '최근 14일 저장',
});

export const PRESETS = Object.freeze([
  Object.freeze({ id: 'sf-cafe-15s', label: SF_TEXT.presetCafe }),
  Object.freeze({ id: 'sf-lunch-15s', label: SF_TEXT.presetLunch }),
  Object.freeze({ id: 'sf-event-15s', label: SF_TEXT.presetEvent }),
]);

/* 본체 오류 낱말 → 사장님께 보일 한 줄. 모르는 낱말은 일반 안내로 바꾼다 */
export const SF_CODE_TEXT = Object.freeze({
  AUTH_CHANGED: '로그인이 바뀌었습니다. 다시 열어 주세요.',
  VALUE: '입력한 내용을 다시 확인해 주세요.',
  NOT_FOUND: '자료를 찾지 못했습니다. 최신 상태를 확인한 뒤 다시 눌러 주세요.',
  NOT_ALLOWED: '이 가게 자료를 열 권한이 없습니다.',
  STORAGE: '이 컴퓨터에 저장하지 못했습니다. 남은 공간을 확인해 주세요.',
  SHORTFORM_WIPED: '가게 자료를 지우는 중이라 멈췄습니다. 아무것도 저장하지 않았습니다.',
  SHORTFORM_BUSY: '다른 영상을 만드는 중입니다. 끝난 뒤 다시 눌러 주세요.',
  SHORTFORM_STORAGE_FULL: '보관 공간 2GB를 다 썼습니다. 쓰지 않는 자료를 빼거나 이 가게 자료를 비운 뒤 다시 시도해 주세요.',
  FORBIDDEN_ASSET_SOURCE: '이 앱 폴더나 바로가기 파일은 넣을 수 없습니다. 내 폴더의 원본 파일을 골라 주세요.',
  SHORTFORM_FILE_TYPE: 'PNG, JPG, WebP 그림이나 WAV, MP3, M4A 음악만 넣을 수 있습니다.',
  SHORTFORM_IMAGE_TOO_LARGE: '그림이 너무 큽니다. 10MB 이하, 가로세로 4096 이하로 줄여 주세요.',
  SHORTFORM_IMAGE_TOO_SMALL: '그림이 너무 작습니다. 가로세로 256 이상인 그림을 골라 주세요.',
  SHORTFORM_IMAGE_ANIMATED: '움직이는 그림은 넣을 수 없습니다. 멈춘 그림을 골라 주세요.',
  SHORTFORM_AUDIO_TOO_LARGE: '음악 파일은 20MB 이하만 넣을 수 있습니다.',
  SHORTFORM_AUDIO_TOO_LONG: '음악은 60초 이하만 넣을 수 있습니다.',
  SHORTFORM_DECLARATION_CONFLICT: '사진처럼 만든 AI 그림이라면 AI로 만든 자료에 예를 골라 주세요.',
  SHORTFORM_RIGHTS_REQUIRED: '쓸 권리가 있는 자료만 넣을 수 있습니다.',
  SHORTFORM_ASSET_LIMIT: '마스코트는 10개, 마스코트마다 그림 4장까지 넣을 수 있습니다.',
  SHORTFORM_IMPORT_CANCELLED: '파일을 고르지 않았습니다.',
  SHORTFORM_CONFIRM_TOKEN_INVALID: '확인 시간이 지났습니다. 다시 눌러 주세요.',
  SHORTFORM_ASSET_DELETED: '이 영상에 쓴 자료를 뺐습니다. 저장은 할 수 있지만 글자를 고치려면 새 영상을 만들어 주세요.',
  SHORTFORM_ASSET_CHANGED: '자료 파일이 바뀌었습니다. 다시 넣어 주세요.',
  INSUFFICIENT_STORE_ASSETS: '직접 찍은 매장 사진 1장과 메뉴 이름, 가격, 가게 자랑 가운데 두 가지가 필요합니다.',
  SHORTFORM_MASCOT_REQUIRED: '마스코트 그림을 먼저 넣어 주세요.',
  SHORTFORM_BRAND_REQUIRED: '가게 이름과 색 두 가지를 적어 주세요.',
  SHORTFORM_DUPLICATE_STORYBOARD: '최근 만든 영상과 장면과 자막이 같습니다. 소개나 사진을 바꿔 주세요.',
  SHORTFORM_UNVERIFIED_FACT: '적지 않은 숫자나 가격이 들어갔습니다. 메뉴 이름, 가격, 가게 자랑에 적은 숫자만 쓸 수 있습니다.',
  SHORTFORM_SUBTITLE_OVERFLOW: '자막이 화면에 다 들어가지 않습니다. 조금 더 짧게 적어 주세요.',
  SHORTFORM_STATIC_FREEZE: '같은 화면이 너무 오래 멈춰 있습니다. 사진을 하나 더 넣어 주세요.',
  SHORTFORM_PLAN_INVALID: '장면을 짜지 못했습니다. 사진을 하나 더 넣어 주세요.',
  SHORTFORM_PLAN_IMPOSSIBLE: '장면을 짜지 못했습니다. 자막을 조금 줄여 주세요.',
  SHORTFORM_COST_LIMIT: '이 영상의 비용 한도 2.5달러를 넘어 멈췄습니다.',
  ADAPTER_DISABLED: '지금은 이 컴퓨터 안에서 만드는 방식만 쓸 수 있습니다.',
  SECRET_IN_BRIEF: '비밀번호나 열쇠처럼 보이는 글이 있습니다. 지우고 다시 적어 주세요.',
  SHORTFORM_FFMPEG_MISSING: '영상 도구가 설치되지 않았습니다. 앱을 다시 설치해 주세요.',
  RESOURCE_LIMIT: '임시 공간이 모자라 멈췄습니다.',
  RENDER_TIMEOUT: '시간이 너무 걸려 멈췄습니다. 다시 눌러 주세요.',
  RENDER_FAILED: '영상을 만들지 못했습니다. 다시 눌러 주세요.',
  RENDER_VERIFY_FAILED: '만든 영상이 규격에 맞지 않아 버렸습니다. 다시 눌러 주세요.',
  RENDER_LOUDNESS: '배경 음악 크기를 맞추지 못했습니다. 다른 음악을 골라 주세요.',
  SHORTFORM_CANCELLED: '그만두었습니다.',
  SHORTFORM_NOT_READY: '아직 영상이 준비되지 않았습니다.',
  SHORTFORM_NOT_CANCELLABLE: '이미 끝난 영상은 그만둘 수 없습니다.',
  STALE_VERSION: '그 사이 영상이 바뀌었습니다. 새 영상을 확인한 뒤 다시 저장해 주세요.',
  SHORTFORM_MANIFEST_STALE: '그 사이 표시 확인 내용이 바뀌었습니다. 최신 상태를 확인한 뒤 다시 저장해 주세요.',
  EXPORT_LOCK_UNSUPPORTED: '안전 저장 기능을 켜지 못해 저장하지 않았습니다. 다시 눌러 보고, 계속 안 되면 앱을 다시 설치해 주세요.',
  EXPORT_VOLUME_UNSUPPORTED: '고른 드라이브나 폴더에서는 안전 저장을 쓸 수 없어 저장하지 않았습니다. USB나 네트워크 폴더 대신 내 문서나 바탕 화면처럼 이 컴퓨터 안의 폴더를 골라 다시 저장해 주세요.',
  EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE: '고른 드라이브나 폴더에서는 안전 저장을 끝까지 마칠 수 없어 중단했습니다. USB나 네트워크 폴더 대신 내 문서나 바탕 화면처럼 이 컴퓨터 안의 폴더를 골라 다시 저장해 주세요.',
  SHORTFORM_EXPORT_BUSY: '같은 영상을 저장하는 중입니다. 끝난 뒤 다시 눌러 주세요.',
  FORBIDDEN_EXPORT_DESTINATION: '앱 폴더 안에는 저장할 수 없습니다. 내 문서나 바탕 화면 같은 다른 폴더를 골라 주세요.',
  EXPORT_TARGET_EXISTS: '같은 이름의 파일이 이미 있습니다. 기존 파일은 그대로 두었으니 새 이름으로 저장해 주세요.',
  EXPORT_IO_ERROR: '그 폴더에 파일을 만들 수 없습니다. 다른 폴더를 골라 주세요.',
  EXPORT_INCOMPLETE: '저장이 끝까지 되지 않았습니다.',
  EXPORT_COMMITTED_METRICS_PENDING: '영상과 짝 파일은 저장했습니다. 기록은 공간이 생기면 자동으로 남깁니다.',
  SHORTFORM_EXPORT_CANCELLED: '저장 위치를 고르지 않았습니다.',
  SHORTFORM_FONT_MISSING: '글꼴 파일이 없습니다. 앱을 다시 설치해 주세요.',
  NOT_AVAILABLE: '지금은 쓸 수 없습니다. 잠시 뒤 다시 시도해 주세요.',
  LAUNCHER_ONLY: '솔리오 앱에서만 쓸 수 있습니다.',
  SIGN_IN_REQUIRED: '로그인한 뒤 쓸 수 있습니다.',
});
export const sfCodeSay = code => SF_CODE_TEXT[code] || SF_CODE_TEXT.NOT_AVAILABLE;

/* 플랫폼별 한 줄: 파일에서 확인한 사실과 올릴 때 켤 표시. anyAiGenerated는 본체 기록과 같은 값이다 */
export function disclosureView(d) {
  if (!d || d.anyAiGenerated !== true) return { mode: 'none', title: SF_TEXT.noAi, rows: [] };
  const tiktokFact = d.validAiClaim ? '파일 확인: AI로 만들었다는 정보가 파일에 들어 있습니다.' : '파일 확인: AI로 만들었다는 정보가 파일에 없습니다.';
  const instaFact = d.realisticSynthetic ? '파일 확인: 실제처럼 보이는 AI 자료가 있습니다.' : '파일 확인: AI로 만든 자료나 문구가 들어 있습니다.';
  return {
    mode: 'ai', title: SF_TEXT.disclosureTitle, state: d.manualToggleState || 'required', compliant: d.c2paAiLabelCompliant === true,
    rows: [
      { platform: 'YouTube', fact: '파일 확인: AI로 만든 자료나 문구가 들어 있습니다.', action: '올릴 때: 변경되거나 합성된 콘텐츠 항목을 예로 고르세요.' },
      { platform: 'TikTok', fact: tiktokFact, action: '올릴 때: AI 생성 콘텐츠 표시를 직접 켜세요.' },
      { platform: 'Instagram', fact: instaFact, action: '올릴 때: AI 정보 표시를 켜세요.' },
    ],
  };
}
/* 경로의 마지막 파일 이름만 꺼낸다(POSIX / 와 Windows \ 모두, 끝 구분자는 버린다). 화면 읽기 이름표에 폴더 경로를 싣지 않는다 */
export function noticeFileName(path) {
  if (typeof path !== 'string') return '';
  const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/);
  return (parts[parts.length - 1] || '').trim();
}
/* 보존 안내(고객 폴더의 파일은 지우지 않는다) */
export function keptView(list) {
  // 내부 코드(unlockPendingReason, lockCode)는 화면 글에 섞지 않는다. 완성 파일에는 다시 저장 이름 예시를 붙이지 않는다
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.path === 'string').map(x => {
    const completed = x.classification === 'exported_completed_lock_pending';
    const lockMayRemain = completed || x.lockMayRemain === true;
    const kind = completed ? SF_TEXT.keptCompletedLock : x.classification === 'confirmed_incomplete_artifact' ? SF_TEXT.keptConfirmed : SF_TEXT.keptUnknown;
    const newName = completed ? '' : (typeof x.suggestedName === 'string' ? x.suggestedName : '');
    const lockHint = lockMayRemain ? SF_TEXT.keptLockHint : '';
    const noticeId = typeof x.noticeId === 'string' && /^[a-f0-9]{16}$/.test(x.noticeId) ? x.noticeId : '';
    return { path: x.path, kind, newName, completed, lockMayRemain, lockHint, noticeId };
  });
}

/* 활성 편집 시간: 60초가 넘는 쉼은 빼고 센다 */
export function createEditClock(now = () => Date.now()) {
  let last = null, total = 0;
  return {
    touch() { const t = now(); if (last !== null) { const gap = (t - last) / 1000; if (gap <= 60) total += gap; } last = t; },
    seconds() { return Math.round(total * 10) / 10; },
    reset() { last = null; total = 0; },
  };
}

const latest = runs => (Array.isArray(runs) ? runs : []).find(r => r.status !== 'cancelled' && r.status !== 'failed') || null;
/* 8개 화면 상태 가운데 하나와 그릴 내용 */
export function buildShortformScene({ snapshot = null, local = {} } = {}) {
  const base = { title: SF_TEXT.title, lead: SF_TEXT.lead };
  if (!snapshot || snapshot.ok !== true) {
    return { ...base, state: 'loading', message: snapshot && snapshot.ok === false ? sfCodeSay(snapshot.code) : SF_TEXT.loading };
  }
  const assets = Array.isArray(snapshot.assets) ? snapshot.assets : [];
  const mascots = assets.filter(a => a.kind === 'mascot'), photos = assets.filter(a => a.kind === 'store_photo'), music = assets.filter(a => a.kind === 'bgm');
  const runs = Array.isArray(snapshot.runs) ? snapshot.runs : [];
  const run = latest(runs);
  const rendering = runs.find(r => r.status === 'rendering') || null;
  const needs = [];
  if (!mascots.length) needs.push(SF_TEXT.needMascot);
  if (!photos.length) needs.push(SF_TEXT.needPhoto);
  if (local.planError === 'INSUFFICIENT_STORE_ASSETS') needs.push(SF_TEXT.needFacts);
  const common = {
    ...base,
    stores: (snapshot.stores || []).map(s => ({ storeId: s.storeId, label: s.name || '내 가게' })), storeId: snapshot.storeId,
    notices: keptView(snapshot.notices), assets: { mascots, photos, music }, needs,
    brand: snapshot.brand || null, presets: PRESETS.map(p => ({ ...p, pressed: p.id === (local.preset || PRESETS[0].id) })),
    aggregates: snapshot.aggregates || { visits14: 0, exported14: 0 }, canExport: snapshot.canExport === true,
    error: local.error ? sfCodeSay(local.error) : '', notice: local.notice || '', kept: keptView(local.kept), wipeTokens: snapshot.wipeTokens || null,
  };
  if (local.exportError) {
    // 파일을 만든 뒤 볼륨이 안전 저장을 끝까지 못 한 경우는 「새 이름으로」 대신 다른 폴더를 고르라고 안내한다
    const keptNote = local.exportError === 'EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE' ? SF_TEXT.keptVolumeUnsupported : SF_TEXT.kept;
    return { ...common, state: 'export_failed', run, exportError: sfCodeSay(local.exportError), exportKind: local.exportKind || 'video', kept: keptView(local.kept), keptNote };
  }
  if (rendering || local.rendering) return { ...common, state: 'progress', run: rendering || run, activeRunId: local.pendingRunId || rendering?.runId || '', step: local.step || '' };
  if (!mascots.length && !photos.length && !runs.length) return { ...common, state: 'first_setup', needs: [SF_TEXT.needMascot, SF_TEXT.needPhoto] };
  if (run && run.status === 'completed' && !local.newDraft) {
    const disclosure = disclosureView(run.disclosure);
    const pending = disclosure.mode === 'ai' && disclosure.state === 'required';
    return { ...common, state: pending ? 'disclosure_pending' : 'editing', run, disclosure, captions: run.captions || [], accentChoices: run.accentChoices || [], accent: run.accent };
  }
  if (needs.length) return { ...common, state: 'insufficient', hasCompletedRun: !!(run && run.status === 'completed') };
  return { ...common, state: 'ready', run, hasCompletedRun: !!(run && run.status === 'completed') };
}

/* 장면에서 화면에 나갈 수 있는 글을 모두 모은다(시험용) */
export function sceneTexts(scene) {
  const out = [];
  const walk = v => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk({ ...scene, assets: null, run: null, stores: null, wipeTokens: null, notices: (scene.notices || []).flatMap(n => [n.kind, n.lockHint]), kept: (scene.kept || []).flatMap(n => [n.kind, n.lockHint]) });
  return out;
}
