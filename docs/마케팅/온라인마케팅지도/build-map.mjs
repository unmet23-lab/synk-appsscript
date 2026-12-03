import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import accountState from '../../../tools/lib/계정현황.js';
// 줄끝(CRLF/LF)은 체크아웃마다 달라지므로 원자료는 LF로 맞춘 바이트로 잰다(Windows 작업본과 리눅스·CI가 같은 값을 낸다).
const sourceHash = bytes => crypto.createHash('sha256').update(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1').digest('hex');

const dir = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(dir,'../../..');
const accountContext = accountState.loadAccountContext(repo);
const read = name => JSON.parse(fs.readFileSync(path.join(dir,name),'utf8').replace(/^\uFEFF/,''));
const plan = read('inputs/plan.json');
const inventory = read('inputs/existing-accounts.json');
const loginAudit = read('inputs/login-audit.json');
const production = read('inputs/content-status.json');
const contentLines = read('inputs/content-lines.json');
// 2026-11-10 LAB 하루 두 편 업로드 계획(설계 docs/마케팅/LAB_하루두편_설계_20261110/README.md) — 구현 조율 세션이 진행에 맞춰 고친다
const uploadPlan = read('inputs/upload-plan.json');
const proposal = read('account-setup-proposal.json');
const registry = JSON.parse(fs.readFileSync(path.join(repo,'docs/마케팅/sns-계정.json'),'utf8').replace(/^\uFEFF/,''));
const social = read('intl-social/execution-20260920.json');
const youtube = read('intl-youtube/publication.json');
const jpVnYoutube = read('jp-vn-profile/publication.json');
// 2026-10-02 브라질·멕시코 추가(멕시코 YouTube·TikTok, 브라질 Instagram·YouTube). 두 나라의 상태 원장은 개설 기록이다.
const brMxRecordPath = 'docs/마케팅/프로필_클로드판_20261002/개설기록_브라질멕시코.json';
const brMx = JSON.parse(fs.readFileSync(path.join(repo,brMxRecordPath),'utf8').replace(/^\uFEFF/,''));
const brMxYoutube = brMx.channels.filter(row => row.platform === 'youtube' && row.creationVerified);
// 2026-12-03 LAB 5개국 보강 — 네팔 · 우즈베키스탄 YouTube를 77yuhbs 아래 브랜드 채널로 열고 공개 화면을 확인한 기록.
const reinforceRecordPath = 'docs/마케팅/LAB_5개국보강_20261203/개설기록.json';
const reinforce = JSON.parse(fs.readFileSync(path.join(repo,reinforceRecordPath),'utf8').replace(/^﻿/,''));
const reinforceYoutube = reinforce.channels.filter(row => row.platform === 'youtube' && row.creationVerified);
const reinforceIds = new Set(reinforceYoutube.map(row => row.id));
// 같은 기록의 유튜브 밖 계정(12-03 베트남 Instagram)은 가입과 공개 화면 생성만 확인하고 프로필(이름 · 소개 · 사진 · 링크)은 비어 있을 수 있다.
// 기록의 publicChecks로 빈 칸을 그대로 보이고, 원장 publicProfileComplete가 false인 동안 「계정·프로필 확인」으로 올리지 않는다.
// 프로필을 저장한 뒤(profileSaved)에도 publicChecks에 남은 빈 칸(베트남 Instagram은 12-03 저녁 웹사이트만)은 소개 · 다음 할 일에 그대로 적는다.
const reinforceSocial = new Map(reinforce.channels.filter(row => row.platform !== 'youtube' && row.creationVerified).map(row => [row.id,row]));
const publicCheckLabels = {handle:'아이디',name:'이름',bio:'소개',avatar:'사진',website:'링크'};
const original = read('dashboard/src/data.json');
const platformNames = {youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',facebook:'Facebook',telegram:'Telegram',threads:'Threads',linkedin:'LinkedIn',x:'X',behance:'Behance','naver-clip':'Naver Clip',naverclip:'Naver Clip',naverblog:'Naver Blog','naver-blog':'Naver Blog',tistory:'Tistory',pinterest:'Pinterest',kakao:'KakaoTalk','kakao-channel':'KakaoTalk',substack:'Substack',rutube:'RUTUBE',xiaohongshu:'rednote',douyin:'Douyin',vk:'VK'};
const profileLabels = {
  'supplemental-owner-record':'기존 개설·소유자 확인 기록',
  'owner-verified; approved-logo-current-bio-homepage-saved; banner-and-phone-verification-deferred':'로고·소개·홈페이지 확인 · 배너·전화 인증 보류',
  'owner-switch-edit-controls-verified; name-approved-logo-bio-saved; clickable-website-link-requires-mobile':'이름·로고·소개 확인 · 모바일 링크 미확인',
  'page-created-owner-verified; bio-homepage-and-synkpulse-username-saved; linkedin-inspired-felt-logo-v1-saved':'페이지·소개·홈페이지·짧은 주소·새 로고 확인',
  'owner-verified; handle-bio-approved-logo-saved; display-name-locked-until-2026-11-19':'아이디·영어 소개·로고 확인 · 이름은 11-19 뒤',
  // 11-17 PULSE 전환: X @yuhobuilds → @synk_pulse, 링크드인 대표 프로필 PULSE 중심(inputs/existing-accounts.json의 profileStatus)
  'pulse-english-2026-11-17; handle-name-bio-logo-website-saved-profile-reread; name-under-review':'PULSE 아이디·이름·영어 소개·로고·링크 확인 · 이름은 X 검토 중',
  'pulse-centric-2026-11-17; ko-en-headline-about-website-title-featured-saved; public-preview-reread':'PULSE 헤드라인·소개·웹사이트·직함·추천 확인',
  'v6-saved-public-verified':'저장·공개 확인 기록',
  // 11-19 쓰지 않던 티스토리 둘을 PULSE · 솔리오 블로그로 바꿈(docs/마케팅/티스토리_PULSE_솔리오_20261119)
  'tistory-repurposed-2026-11-19':'이름·설명·그림·카테고리 확인 · 11-19 쓰임새 바꿈',
  'v6-saved-editor-verified':'저장·편집화면 확인 기록',
  'v6-saved-settings-verified':'저장·설정화면 확인 기록',
  'v6-saved-profile-verified':'저장·프로필 확인 기록',
  'v6-user-short-copy-public-verified':'사용자 문구·공개 확인 기록',
  'v6-unsaved-deferred-by-user':'미반영 · 게시 때 수정',
  'not-applicable-unconfirmed-account':'개설 미확인',
  'not-applicable-uncreated-account':'개설 보류',
  'excluded-closure-not-performed':'운영 제외 · 삭제 아님'
};
const coverLabels = {
  'v4-public-verified-preserved':'커버 공개 확인 기록',
  'v4-desktop-public-verified-mobile-check-deferred':'PC 확인 · 모바일 보류',
  'v4-desktop-mobile-public-verified-preserved':'PC·모바일 확인 기록',
  'not-in-cover-refresh-scope':'이번 커버 작업 범위 밖',
  'old-yuhobuilds-banner-kept-until-pulse-draft-picked':'옛 yuhobuilds 배너 유지 · PULSE 시안 고르기 전',
  'synk-felt-logo-cover-kept-until-pulse-draft-picked':'SYNK 펠트 로고 커버 유지 · PULSE 시안 고르기 전',
  'not-applicable-unconfirmed-account':'개설 미확인',
  'not-applicable-uncreated-account':'개설 보류',
  'excluded-not-rechecked':'운영 제외 · 미확인'
};
const op = row => ['operating','operating-contact'].includes(row.accountStatus);
const operating = inventory.accounts.filter(op);
const legacyIds = new Set(inventory.accounts.filter(row => row.accountStatus !== 'web-destination').map(row => row.id));
const proposalIds = new Set(proposal.channels.map(row => row.id));
const expansion = Object.entries(registry.accounts).filter(([id]) => !legacyIds.has(id));
const confirmedYouTubeCount = expansion.filter(([,row]) => row.platform === 'youtube').length;
const confirmedSocialCount = expansion.length - confirmedYouTubeCount;
const unconfirmedExpansionCount = proposal.channels.length - expansion.length;
const plannedPlatformSlots = production.countries.reduce((sum,country) => sum + country.platforms.length, 0);
const socialById = new Map(social.channels.map(row => [row.id,row]));
// 09-20 국제 SNS 원장 뒤에 개설된 계정(예: 인도네시아 TikTok 10-19)은 레지스트리의 개설 확인 기록을 근거로 센다.
const ledgerCreated = new Set(social.channels.filter(row => row.created).map(row => row.id));
const laterSocialIds = new Set(expansion.filter(([id,row]) => row.platform !== 'youtube' && !ledgerCreated.has(id)).map(([id]) => id));
const youtubeById = new Map([...youtube.channels,...jpVnYoutube.channels,
  ...brMxYoutube.map(row => ({id:row.id,url:row.publicUrl,verifiedAt:row.verifiedAt,publicVerified:String(row.status).startsWith('complete')})),
  ...reinforceYoutube.map(row => ({id:row.id,url:row.publicUrl,verifiedAt:row.verifiedAt,publicVerified:row.publicVerified === true}))].map(row => [row.id,row]));
const brMxObserved = new Map(brMx.channels.filter(row => row.platform !== 'youtube').map(row => [row.id,row]));
// 지도 목록 행의 apiPageId와 그 확인 기록(apiPageIdVerifiedAt · apiPageIdEvidence)은 아래 카탈로그 externalId에만 쓴다. 현황판 행(data.json)에는 싣지 않는다.
const existing = inventory.accounts.filter(row => row.accountStatus !== 'web-destination').map(({apiPageId, apiPageIdVerifiedAt, apiPageIdEvidence, ...row}) => ({
  ...row,
  sourceBrand:row.brand,
  brand:row.operatingScope === 'YUHO' ? 'YUHO' : row.brand,
  country:row.country || '공통·미분리',
  platform:platformNames[row.platform] || row.platform,
  channelScope:op(row) ? '기존 운영' : row.accountStatus === 'excluded-existing' ? '운영 제외' : '보류·개설 미확인',
  setupStatus:op(row) ? '기존 계정 기록' : row.accountStatus === 'excluded-existing' ? '운영 제외' : '개설 보류·미확인',
  profileStatus:profileLabels[row.profileStatus] || '미확인',
  profileStatusCode:row.profileStatus,
  coverStatus:coverLabels[row.coverStatus] || '미확인',
  priority:row.brand === 'LAB' ? (['lab-youtube','lab-instagram'].includes(row.id) ? '우선 플랫폼' : '기존 추가 채널 유지') : '기존 운영 분류',
  publishStatus:row.publishable ? '새 콘텐츠 게시 미확인' : '공개 발행 대상 아님',
  publicationEvidence:null,
  sharedLabel:(row.sharedBrands || []).join(' · '),
  sourceLabel:row.sourcePaths.join('\n')
}));
const statusText = {
  'blocked-creator-rate-limit':['문자 요청 제한 · 개설 미확인','공식 제한 해소 후 가입 상태 확인'],
  'user-submitted-signup-generic-error':['가입 오류 · 생성 미확인','공식 가입 오류 확인 후 계정 생성 여부 재점검'],
  'blocked-shared-instagram-signup-gate':['개별 가입 미시도','공식 가입 경로 확인 후 개별 계정 시도'],
  'blocked-google-login-allocation-required':['독립 로그인 미배정','로그인 배정 후 국가 계정 개설 확인'],
  'blocked-phone-already-used-user-reported':['기존 번호 충돌 보고 · 생성 미확인','기존 번호 연결 상태 확인'],
  'user-deferred-until-20260922-repeated-code-expiry':['인증 코드 만료 보고 · 생성 미확인','공식 인증 상태와 계정 독립성 확인'],
  'personal-account-confirmed-by-user-screenshot-lab-channel-pending':['개인 계정 확인 · LAB 채널 미확인','LAB 커뮤니티 생성·공개 확인'],
  'app-security-handoff-required-not-created':['앱 보안 확인 필요 · 생성 안 됨','휴대폰 앱에서 보안 확인 후 개설'],
  'account-center-signup-attempt-login-ui-remained-not-created':['계정 센터 가입 시도 · 생성 안 됨','공식 가입 경로로 다시 시도']
};
const newSlots = proposal.channels.map(slot => {
  const account = registry.accounts[slot.id];
  const observed = socialById.get(slot.id) || brMxObserved.get(slot.id);
  const brMxSlot = ['MX','BR'].includes(slot.countryCode);
  const youtubeRecord = youtubeById.get(slot.id);
  const confirmed = Boolean(account);
  const youtubeConfirmed = confirmed && slot.platform === 'YouTube';
  const youtubeUnpublished = youtubeConfirmed && youtubeRecord?.publicVerified === false;
  const rednote = slot.id === 'lab-cn-xiaohongshu';
  const laterSocial = laterSocialIds.has(slot.id);
  const avatarPending = laterSocial && account.publicProfileComplete === false && /avatar-not-uploaded/.test(account.profileStatus || '');
  const reinforceRecord = confirmed && !youtubeConfirmed ? reinforceSocial.get(slot.id) : null;
  const profilePending = Boolean(reinforceRecord && account.publicProfileComplete === false && reinforceRecord.profileSaved !== true);
  const checkNames = ok => Object.entries(reinforceRecord?.publicChecks || {}).filter(([,value]) => value === ok).map(([key]) => publicCheckLabels[key] || key).join('·');
  // 프로필을 저장한 뒤에도 기록에 빈 칸이 남으면(12-03 베트남 Instagram — 인스타 웹이 웹사이트 칸을 못 바꿔 링크만 비었다) 그 칸을 그대로 보인다
  const profileGap = Boolean(reinforceRecord && !profilePending && checkNames(false));
  const pendingProfile = profilePending || profileGap ? [checkNames(true) && `${checkNames(true)} 공개 확인`,checkNames(false) && `${checkNames(false)} 미입력`].filter(Boolean).join(' · ') : null;
  const gapAction = profileGap ? `${account.externalWebsiteLinkStatus === 'not-set-mobile-app-required' ? '휴대폰 앱에서 ' : ''}${checkNames(false)} 입력` + (/^\d{4}-\d{2}-\d{2}$/.test(account.dailyFrom || '') ? ` · ${account.dailyFrom} 첫 판 뒤 공개 화면 확인` : '') : null;
  const [unconfirmedStatus,unconfirmedAction] = statusText[observed?.status] || ['개설·생성 미확인','가입·운영 조건과 실제 계정 확인'];
  const sourcePaths = ['docs/마케팅/온라인마케팅지도/account-setup-proposal.json',
    ...(youtubeConfirmed ? ['docs/마케팅/sns-계정.json',brMxSlot ? brMxRecordPath : reinforceIds.has(slot.id) ? reinforceRecordPath : slot.id === 'lab-jp-youtube' || slot.id === 'lab-vn-youtube' ? 'docs/마케팅/온라인마케팅지도/jp-vn-profile/publication.json' : 'docs/마케팅/온라인마케팅지도/intl-youtube/publication.json'] : []),
    ...(observed ? [brMxSlot ? brMxRecordPath : 'docs/마케팅/온라인마케팅지도/intl-social/execution-20260920.json',...(confirmed ? ['docs/마케팅/sns-계정.json'] : [])] : []),
    ...(reinforceRecord && !observed ? ['docs/마케팅/sns-계정.json',reinforceRecordPath] : [])];
  return {
    id:slot.id,brand:'LAB',sourceBrand:'LAB',country:slot.country,countryCode:slot.countryCode,platform:slot.platform,
    handle:account?.handle || (rednote ? `rednote ID ${account.platformDisplayId}` : null),
    publicUrl:account?.publicUrl || youtubeRecord?.url || null,loginAlias:account?.loginAlias || null,
    accountStatus:confirmed ? 'confirmed-expansion' : 'planned',channelScope:confirmed ? '확장 확보' : '확장 미확인',
    setupStatus:confirmed ? (rednote ? '본인 계정 확인 · LAB 프로필 미완' : youtubeUnpublished ? '채널 생성 확인 · 프로필 미게시' : profilePending ? '계정 생성 확인 · 프로필 미입력' : avatarPending ? '계정 생성 확인 · 프로필 사진 미반영' : '계정·프로필 확인') : unconfirmedStatus,
    profileStatus:confirmed ? (rednote ? 'LAB 소개·사진 미반영' : youtubeUnpublished ? '프로필 게시·공개 미확인' : youtubeConfirmed ? '소개·사진 공개 확인' : profilePending || profileGap ? pendingProfile : avatarPending ? '이름·소개 공개 확인 · 사진 미반영' : '소개·사진 확인 기록') : '계정 미확인',
    coverStatus:confirmed ? (youtubeUnpublished ? '커버 미확인' : youtubeConfirmed ? '커버 공개 확인' : rednote ? '시안 준비 · 미반영' : profilePending ? '프로필 입력 전' : '커버 미확인·미반영') : '계정 미확인',
    avatarStatus:account?.avatarStatus || null,profileStatusCode:account?.profileStatus || observed?.status || null,
    priority:'우선 플랫폼',publishStatus:confirmed ? '새 학습 콘텐츠 게시 미확인' : '계정 미확인',publicationEvidence:null,sharedLabel:'',
    channelRole:'현지 한국어 학습 콘텐츠',
    nextAction:confirmed ? (rednote ? '앱 편집 화면에서 LAB 이름·소개·사진 반영 확인' : youtubeUnpublished ? 'YouTube Studio에서 프로필 게시 후 공개 화면 확인' : profilePending ? '2~3일 워밍업 뒤 프로페셔널 전환하며 앱에서 이름·소개·LAB 로고·웹사이트 입력 · 작업실 Meta 연결 · 그다음 원장에 여는 날을 적고 첫 판' : profileGap ? gapAction : avatarPending ? '프로필 사진을 올린 뒤 공개 화면 확인 · 학습 영상 준비' : youtubeConfirmed ? '원어민 감수와 학습 영상 준비; 게시 시 재확인' : '커버·링크 등 남은 프로필 작업과 학습 콘텐츠 준비') : unconfirmedAction,
    lastEvidenceAt:(laterSocial && (account.publicBioVerifiedAt || account.loginVerifiedAt)) || account?.avatarVerifiedAt || account?.publicUrlVerifiedAt || youtubeRecord?.verifiedAt || (youtubeConfirmed && jpVnYoutube.verifiedAt) || (confirmed ? registry.updatedAt : observed?.lastAccessAttemptAt || null),
    sourceLabel:sourcePaths.join('\n'),sourcePaths,
    verificationScope:rednote ? '로그인된 본인 프로필 확인 · 비로그인 공개 확인 아님' : youtubeUnpublished ? '생성 기록 · 공개 프로필 미확인' : youtubeConfirmed ? '공개 프로필 확인 기록' : profilePending ? '공개 화면 생성 확인 · 프로필 미입력' : profileGap ? `프로필 화면 확인 · ${checkNames(false)} 미입력` : confirmed ? '계정별 점검 기록' : '개설 미확인',
    observedGate:laterSocial ? null : observed?.status || null,
    youtubeProfileVerified:Boolean(youtubeRecord && (youtubeRecord.publicVerified || youtubeRecord.publicReloadVerified))
  };
});
const channels = [...existing,...newSlots].map(row => {
  const login = loginAudit.accounts[row.id];
  if (!login) throw new Error(`로그인 경로 점검 누락: ${row.id}`);
  return accountState.decorateAccount({...row,...login}, accountContext);
});
const longTermPlans = loginAudit.otherPlanned.map(row => ({...row, business: row.brand.startsWith('LAB') ? 'LAB' : 'PULSE', contentTrack: row.brand, state: '장기 계획 · 개설 미확인'}));
// 현지 시각(그날)을 한국 시각으로 — 서머타임은 IANA 시간대가 맡는다
const zonedParts = (ms, timeZone) => Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date(ms)).filter(p => p.type !== 'literal').map(p => [p.type,Number(p.value)]));
const localToKst = (timeZone, hhmm, date = uploadPlan.asOf) => {
  const [y,m,d] = date.split('-').map(Number), [hh,mm] = hhmm.split(':').map(Number), wanted = Date.UTC(y,m-1,d,hh,mm);
  let utc = wanted;
  for (let i = 0; i < 3; i += 1) { const p = zonedParts(utc,timeZone); utc += wanted - Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute); }
  const k = zonedParts(utc,'Asia/Seoul'), dayShift = Math.round((Date.UTC(k.year,k.month-1,k.day) - Date.UTC(y,m-1,d)) / 86400000);
  return `${String(k.hour).padStart(2,'0')}:${String(k.minute).padStart(2,'0')}${dayShift > 0 ? ' 다음 날' : dayShift < 0 ? ' 전날' : ''}`;
};
// 매일 흐름(원장 dailyLine)과 프로필 완성 — 몽골 기존 계정은 원장에 나라 칸이 없어 「LAB 몽골」 줄로 센다
const labLedger = (Array.isArray(registry.accounts) ? registry.accounts : Object.values(registry.accounts)).filter(row => /lab/i.test(String(row.brand || '')));
const ledgerOf = code => labLedger.filter(row => row.countryCode === code || (code === 'MN' && !row.countryCode && row.dailyLine === 'LAB 몽골'));
const slotLabel = code => {
  const zone = uploadPlan.countries[code];
  if (!zone) throw new Error(`업로드 계획에 시간대 없음: ${code}`);
  return uploadPlan.slots.map(slot => `${slot.localTime} ${slot.format}(한국 ${localToKst(zone.timeZone,slot.localTime)})`).join(' · ') + (zone.zoneNote ? ` — ${zone.zoneNote}` : '');
};
const countries = production.countries.map(country => ({
  id:`country-${country.code}`,code:country.code,country:country.name,brand:'LAB',platformsLabel:country.platforms.join(' · '),
  existingCount:channels.filter(row => (row.countryCode === country.code || row.country === country.name) && row.brand === 'LAB' && ['operating','confirmed-expansion'].includes(row.accountStatus)).length,
  existingLabel:country.code === 'MN' ? '기존 5개 · 우선 2 + 추가 3' : `확장 확보 ${newSlots.filter(row => row.countryCode === country.code && row.accountStatus === 'confirmed-expansion').length}/${country.platforms.length}`,
  setupStatus:country.code === 'MN' ? '기존 5개 기록 확인' : `확장 확보 ${newSlots.filter(row => row.countryCode === country.code && row.accountStatus === 'confirmed-expansion').length}/${country.platforms.length}`,
  scriptStatus:'매일 퀴즈 1 · 이야기 1 원본',
  translationStatus:['MN','CN','MM'].includes(country.code) ? '현지어판 운영 중' : '현지화 언어 · 프로필 준비 중',
  localReviewStatus:'역번역 세 겹 + 언어판 뜻 검사(설계 12 · 13항)',
  contentStatus:`현지 ${slotLabel(country.code)}`,
  uploadPlan:uploadPlan.countries[country.code].current || `하루 두 편 준비 중 — ${uploadPlan.bufferDays}일 비축 · 돌림표`,
  publishStatus:(() => { const rows = ledgerOf(country.code), done = rows.filter(row => row.publicProfileComplete === true).length, open = rows.filter(row => row.publicProfileComplete === false).length, stopped = rows.filter(row => row.dailyOff).length, waiting = rows.filter(row => row.dailyLine && row.dailyFrom === '미정').length; return `매일 흐름 ${rows.filter(row => row.dailyLine).length}/${rows.length}곳` + (waiting ? ` · 시작 전 ${waiting}` : '') + (stopped ? ` · 발행 중단 ${stopped}` : '') + ` · 프로필 완성 ${done} · 미완 ${open}` + (rows.length - done - open ? ` · 기록 없음 ${rows.length - done - open}` : ''); })(),
  appStatus:'출시 계획 · 공개 출시 미확인',
  // 발행을 멈춘 계정(원장 dailyOff — 12-03 LAB 재편)은 「줄을 넣으라」는 다음 할 일에서 뺀다. 계정은 원장에 그대로 둔다
  nextAction:(uploadPlan.countries[country.code].current ? `지금: ${uploadPlan.countries[country.code].current}. ` : '') + `계획: 현지 ${slotLabel(country.code)}, ${uploadPlan.bufferDays}일치를 계정마다 순서를 섞어 예약(설계 11-10). ` + (() => { const rows = ledgerOf(country.code), live = rows.filter(row => !row.dailyOff), waiting = live.filter(row => row.dailyLine && row.dailyFrom === '미정'); return (rows.length && !live.length ? '이 나라 계정은 모두 매일 발행을 멈췄다(원장 dailyOff) — 계정은 두고 판을 걸지 않는다.' : live.length && live.every(row => row.dailyLine) ? '계정이 매일 흐름에 들어가 있다 — 현지 시각으로 옮기고 둘째 칸을 더한다.' : '계정 장부에 줄 · 현지 시각 · 시간대 · 언어를 넣고, 빈 프로필을 채운 뒤 현지어판을 건다.')
    // 줄에는 넣었지만 여는 날이 「미정」인 계정은 판을 받지 않는다 — 프로필 · 연결이 끝나야 연다(12-03 베트남 Instagram이 그랬고, 그날 저녁 연결 뒤 12-06으로 열었다)
    + (waiting.length ? ` 시작 전(dailyFrom 미정): ${waiting.map(row => `${platformNames[row.platform] || row.platform} ${row.handle}`).join(' · ')} — 프로필 입력 · 워밍업 · 작업실 연결 뒤 여는 날을 적는다.` : ''); })(),
  condition:country.localConditionsStatus,
  sourceLabel:country.sourceType === 'previous-conversation-plan' ? '2026-09-20 대화의 국가별 2플랫폼 계획 · 수요 순위 아님' : `${country.planStatus} · 수요 순위 아님`
}));
const brandSeed = [...plan.brands.slice(0,3),{id:'YUHO',name:'유호 · 제작 기록',role:'SYNK를 만드는 유호의 제작·협업 기록',market:'한국어 중심 · 여러 브랜드를 다루는 개인 트랙',channelPolicy:'브랜드와 분리한 탐색용 트랙 · 기존 계정 유지',nextAction:'L1·S1 출연 영상은 다른 세션에서 제작',legalEntity:'사람·제작 기록 트랙'},...plan.brands.slice(3)];
brandSeed.push(
  {id:'YUHOKOREAN',name:'yuhokorean',role:'유호 한국어 콘텐츠',market:'글로벌',channelPolicy:'지정 Aside 네 번째 프로필',nextAction:'기존 5개 채널의 대상 계정 확인 후 운영',legalEntity:'기존 콘텐츠 트랙'},
  {id:'POLITICS',name:'몽글몽글',role:'정치 쟁점·제도 콘텐츠',market:'한국',channelPolicy:'11-04 개설 기록 편입 · 새 브랜드 생성 아님',nextAction:'기존 YouTube·Facebook 대상 확인; Instagram·TikTok은 별도 미개설 계획',legalEntity:'기존 콘텐츠 트랙'}
);
const brands = brandSeed.map(brand => ({...brand,brand:brand.id,
  nextAction:brand.id === 'YUHO' ? '연재 1편의 육성·최종 검토 후 게시본 준비' : brand.id === 'SHIFT' ? 'synkbrief 활용법 1편의 음성·자료 전달 경로 검토' : brand.id === 'LAB' ? `${uploadPlan.summary} 지금: ${uploadPlan.status}.` : brand.nextAction,
  ownedCount:existing.filter(row => row.brand === brand.id && row.channelScope === '기존 운영').length,
  securedExpansionCount:brand.id === 'LAB' ? expansion.length : 0,
  sharedCount:operating.filter(row => (row.id === 'lab-youtube' && brand.id === 'PULSE') || (row.id === 'synklab-substack' && ['LAB','SHIFT'].includes(brand.id))).length,
  plannedSlots:brand.id === 'LAB' ? plannedPlatformSlots : null
}));
const tasks = [
  {id:'task-lab-daily',brand:'LAB',country:`LAB ${labLedger.length}계정 · ${countries.length}개국`,title:'하루 두 편 업로드(현지 21:00 노래 · 13:00 이야기)',state:uploadPlan.status,nextAction:`매일 흐름 ${labLedger.filter(row => row.dailyLine).length}/${labLedger.length}곳 · ${uploadPlan.bufferDays}일 비축 · ${uploadPlan.rotation}`},
  ...uploadPlan.bundles.map(bundle => ({id:`task-lab-${bundle.id}`,brand:'LAB',country:`업로드 묶음 ${bundle.id}`,title:bundle.title,state:bundle.state,nextAction:bundle.next})),
  {id:'task-mn',brand:'LAB',country:'몽골',title:'기존 5개 채널 하루 두 편 운영',state:'운영 중 — 13:00 칸 멈춤 기준 11-20 판정',nextAction:uploadPlan.countries.MN.current},
  {id:'task-global',brand:'LAB',country:`몽골 외 ${countries.length-1}개국`,title:`확장 ${unconfirmedExpansionCount}곳 개설·생성 확인`,state:`${expansion.length}곳 확보 · ${unconfirmedExpansionCount}곳 미확인`,nextAction:`개설 미확인 자리는 실제 계정과 분리. 별도 장기 계획 ${longTermPlans.length}곳과 구분하며 즉시 가입 지시가 아님`},
  {id:'task-rednote',brand:'LAB',country:'중국',title:'rednote LAB 프로필',state:'본인 계정 확인 · 프로필 미완',nextAction:'앱 편집 화면에서 이름·소개·까몽 사진 반영 후 확인'},
  {id:'task-access',brand:'공통',country:`등록 항목 ${channels.length}곳`,title:'계정별 현재 근거 확인',state:`최근 로그인 확인 ${channels.filter(r=>r.operations.login.state==='verified').length} · 로그인 필요 관측 ${channels.filter(r=>r.operations.login.state==='login-required').length}`,nextAction:'계정별 확인 시각과 프로필 범위 참조. 오래된 기록·미확인을 로그아웃이나 계정 없음으로 해석하지 않음'},
  {id:'task-clip',brand:'YUHO',country:'한국',title:'Naver Clip 소개 / 블로그 모바일 배경',state:'사용자 보류',nextAction:'각 채널에 콘텐츠를 업로드할 때 처리'},
  {id:'task-videos',brand:'YUHO·SHIFT',country:'한국',title:'yuhobuilds·synkbrief 검토 영상',state:'로컬 제작 · 게시 전',nextAction:'음성·최종 검토 후 채널별 게시 패키지와 실제 게시 확인'},
  {id:'task-face',brand:'LAB·YUHO',country:'다른 세션',title:'기존 출연 영상 L1·S1',state:'제작 결과 미확인',nextAction:'별도 영상의 실제 촬영·편집 결과 확인'},
  {id:'task-app',brand:'LAB',country:`${countries.length}개국`,title:'학습 앱 국가별 출시',state:'계획 · 출시 미확인',nextAction:'SNS 운영과 별도로 스토어·언어·접속·정책 조건 확인'}
];
for (const row of tasks.filter(row => ['task-videos','task-face'].includes(row.id))) Object.assign(row, {title:`과거 제작 기록 · ${row.title}`, state:'2026-09 기록 · 현재 할 일 아님', nextAction:'개별 콘텐츠의 과거 이력. 최근 게시·예약은 계정 운영 상태에서 확인'});
const summary = [
  {id:'existing',label:'기존 운영·확보 대상',value:operating.length,unit:'채널',note:'기존 26곳 + 별도 기록에서 누락된 10곳 · 게시 연결 활성화 아님'},
  {id:'lab-secured',label:'LAB 확장 확보',value:expansion.length,unit:'곳',note:`YouTube ${confirmedYouTubeCount} + 기타 SNS ${confirmedSocialCount} · 게시 수 아님`},
  {id:'lab-pending',label:'LAB 확장 미확인',value:unconfirmedExpansionCount,unit:'곳',note:'개설 또는 브랜드 채널 확인 필요'},
  {id:'lab-world',label:'LAB 대상 국가',value:countries.length,unit:'개국',note:`전체 관리 계획 ${plannedPlatformSlots+3}자리 · 몽골 기존 5 포함`}
];
const destinations=inventory.accounts.filter(row=>row.accountStatus === 'web-destination').map(row=>({...row,handle:row.handle || row.publicUrl?.replace(/^https?:\/\//,''),role:'공식 웹 경로 · SNS 아님',state:'경로 기록 · 이번 작업에서 공개 재검증 안 함'}));
destinations.push({id:'product-talk',brand:'LAB',handle:'SYNK-talk',publicUrl:null,role:'학습·기록 제품 · SNS 아님',state:'별도 앱 제작·출시 트랙'});
const contents = [...production.contents,
  {id:'YB-EP01',brand:'YUHO',title:'yuhobuilds · 6월부터의 제작 여정 1편',format:'세로 영상 검토본',scriptStatus:'실화 기반 원고·자막 57개 준비',productionStatus:'76초 MP4 제작·전체 디코드 확인',publishStatus:'외부 게시 없음 · 직접 청취·최종 승인 전',scopeOwner:'유호 제작 트랙',nextAction:'육성 교체와 최종 검토 후 4개 우선 채널용 게시본 확인',approvalStatus:'unknown',currentExternalStatus:'not-published-in-record',sourcePaths:['docs/마케팅/yuhobuilds_1편_쇼츠수정_20260922/README.md']},
  {id:'SB-EP01',brand:'SHIFT',title:'synkbrief · 회의 메모 활용법 1편',format:'세로 영상·따라 하기 자료 검토본',scriptStatus:'18장면·자막 47개·10쪽 PDF 준비',productionStatus:'140.33초 MP4/WebM 제작·전체 디코드 확인',publishStatus:'SNS 게시 없음 · 직접 청취 품질 승인 전',scopeOwner:'SHIFT 정보 트랙',nextAction:'음성 최종 검토·자료 전달 경로 확인 후 3개 채널 게시본 준비',approvalStatus:'unknown',currentExternalStatus:'not-published-in-record',sourcePaths:['docs/마케팅/synkbrief_회의메모_20260921/video-v12/README.md']}
  ,...contentLines.lines
];
const identities = loginAudit.identities;
for (const row of contents) { row.recordScope='historical'; row.publishStatus=`과거 제작 기록: ${row.publishStatus || '해당 문서 참조'}`; }
const baseFiles=['docs/마케팅/sns-계정.json','docs/마케팅/계정_사업속성.json','docs/마케팅/온라인마케팅지도/inputs/account-observations.json','docs/마케팅/SNS_계정_전체목록_20260919.md','docs/마케팅/프로필최신화_20260919/반영_v6.json','docs/마케팅/프로필최신화_20260919/실행상태.json','docs/마케팅/온라인마케팅지도/inputs/login-audit.json','docs/마케팅/로그인경로_점검_20261109.md'];
const expansionFiles=['docs/마케팅/온라인마케팅지도/account-setup-proposal.json','docs/마케팅/온라인마케팅지도/intl-social/execution-20260920.json','docs/마케팅/온라인마케팅지도/intl-youtube/publication.json','docs/마케팅/온라인마케팅지도/jp-vn-profile/publication.json',brMxRecordPath,reinforceRecordPath];
const generatedAt=new Date().toISOString();
function query(label,rows,files,definitions=[]){return {rows,source:{label,files,executedAt:generatedAt,classification:'로컬 계정·제작 기록 및 확장 계획',filters:[`전체 실시간 SNS 조회 아님 · ${loginAudit.freshVerification}`],metricDefinitions:definitions,caveats:['미확인은 0·미존재·실패가 아니다.','계정 확보·프로필 확인·콘텐츠 제작·게시·성과는 별도 상태다.'],evidenceFlow:[{title:'입력 자료',detail:files.join(' / ')},{title:'대조 방법',detail:`기존 ${existing.length}행과 확장 ${newSlots.length}자리를 ID로 대조하고 확인된 ${expansion.length}곳만 확보로 표시. ${countries.length}개국 계획은 LAB에만 연결.`}]},methods:[{language:'javascript',code:'docs/마케팅/온라인마케팅지도/build-map.mjs — 로컬 계정 레지스트리·실행 원장·제작 기록과 국가 계획을 ID로 대조해 화면 자료를 생성'}]};}
const snapshot={id:original.id,surface:'dashboard',title:'SYNK 온라인 마케팅 지도',generatedAt,status:'reviewed-local-records',buildStatus:process.argv.includes('--complete')?'complete':'updating',exportPreferences:{selected:null,destinations:[]},
  filters:[
    {id:'business',label:'홍보 사업',field:'business',defaultValue:'all',queryIds:['channels']},
    {id:'brand',label:'브랜드·트랙',field:'brand',defaultValue:'all',queryIds:['channels']},
    {id:'country',label:'LAB 국가',field:'country',defaultValue:'all',queryIds:['countries']},
    {id:'channelCountry',label:'국가·범위',field:'country',defaultValue:'all',queryIds:['channels']},
    {id:'channelScope',label:'운영 분류',field:'channelScope',defaultValue:'all',queryIds:['channels']},
    {id:'platform',label:'플랫폼',field:'platform',defaultValue:'all',queryIds:['channels']},
    {id:'loginState',label:'로그인 확인 상태',field:'loginStatusLabel',defaultValue:'all',queryIds:['channels']},
    {id:'contentBrand',label:'콘텐츠 브랜드',field:'brand',defaultValue:'all',queryIds:['contents']}
  ],queries:{
    plans:query('실제 계정과 분리한 장기 개설 계획',longTermPlans,['docs/마케팅/온라인마케팅지도/inputs/login-audit.json']),
    brands:query('회사·브랜드 원문과 확보 계정의 탐색 분류',brands,['docs/마케팅_정본.md',...baseFiles,...expansionFiles],[{label:'기존 운영 채널',definition:'정규화 원장의 기존 운영 36곳을 주 분류에 한 번씩 집계한다. YUHO·yuhokorean·몽글몽글은 탐색용 콘텐츠 트랙이며 새 법인 생성이 아니다.'},{label:'확장 확보',definition:`몽골 외 LAB ${newSlots.length}자리 중 계정 레지스트리에 실재 확인된 ${expansion.length}곳. 게시·성과 수가 아니다.`},{label:'공유 연결',definition:'LAB YouTube의 PULSE 라디오 공유와 SYNK Substack의 LAB·SHIFT 공유만 집계한다.'}]),
    summary:query('기존 운영 대상과 LAB 확장 확인 상태',summary,[...baseFiles,...expansionFiles],[{label:'LAB 전체 계획',definition:`${countries.length}개국 우선 ${plannedPlatformSlots}자리 + 몽골 추가 3자리 = ${plannedPlatformSlots+3}자리. 그중 기존 몽골 5자리, 확장 확보 ${expansion.length}자리, 확장 미확인 ${unconfirmedExpansionCount}자리.`}]),
    countries:query(`LAB ${countries.length}개국별 확보 상태와 제작 계획`,countries,['docs/마케팅/온라인마케팅지도/inputs/content-status.json','docs/마케팅/온라인마케팅지도/inputs/upload-plan.json','docs/마케팅/LAB_하루두편_설계_20261110/README.md',...expansionFiles]),
    channels:query(`기존 ${existing.length}개 등록 항목과 LAB ${newSlots.length}개 확장 자리`,channels,[...baseFiles,...expansionFiles]),
    contents:query('기존 첫 콘텐츠 계획, 2026-09-23까지의 제작 검토본, 2026-09-27 콘텐츠 라인 9개',contents,['docs/마케팅/온라인마케팅지도/inputs/content-status.json','docs/마케팅/온라인마케팅지도/inputs/content-lines.json','docs/마케팅/콘텐츠_운영체계_20260927.md','docs/마케팅/첫콘텐츠_재작성_20260919/원고별_검수와_구성.md','docs/마케팅/yuhobuilds_1편_쇼츠수정_20260922/README.md','docs/마케팅/synkbrief_회의메모_20260921/video-v12/README.md']),
    identities:query('전체 채널의 로그인 연결·방식·확인 범위',identities,['docs/마케팅/온라인마케팅지도/inputs/login-audit.json','docs/마케팅/로그인경로_점검_20261109.md']),
    tasks:query('최신 계정·제작 기록에 따른 남은 작업',tasks,[...expansionFiles,'docs/마케팅/yuhobuilds_1편_쇼츠수정_20260922/README.md','docs/마케팅/synkbrief_회의메모_20260921/video-v12/README.md']),
    destinations:query('SNS와 분리하는 공식 웹·제품 도착지',destinations,['docs/마케팅/SNS_계정_전체목록_20260919.md'])
  }};
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
assert(operating.length===inventory.metadata.counts.operatingAccountsAndChannels,'운영 채널 입력 집계 불일치');
assert(countries.length===production.planCounts.countries && newSlots.length===production.planCounts.newChannelSlotsPlanned && newSlots.length===plannedPlatformSlots-2,'국가/확장 자리 수 오류');
assert(proposalIds.size===newSlots.length && expansion.every(([id])=>proposalIds.has(id)),'확장 확보 원장과 제안 자리 불일치');
assert(social.counts.created+social.counts.notCreated===28 && social.channels.length===28 && ledgerCreated.size===social.counts.created && confirmedSocialCount===social.counts.created+laterSocialIds.size && [...laterSocialIds].every(id=>registry.accounts[id].creationVerified===true),'국제 SNS 원장 집계 불일치');
assert(newSlots.filter(row=>row.accountStatus==='confirmed-expansion').length===expansion.length && newSlots.filter(row=>row.accountStatus==='planned').length===unconfirmedExpansionCount,'확장 확보·미확인 집계 불일치');
assert(channels.filter(row=>row.country==='몽골').length===5,'몽골 기존 5개 보존 실패');
assert(new Set(channels.map(row=>row.id)).size===channels.length,'채널 ID 중복');
for(const id of Object.keys(registry.accounts)){
  accountState.classification(accountContext.assignments,id);
  assert(channels.some(row=>row.id===id),`원장 계정이 지도 입력에서 빠졌습니다: ${id} — 계정 목록·로그인 원장을 함께 갱신하세요.`);
}
assert(contents.length===16+contentLines.lines.length && contentLines.lines.length===9,'콘텐츠 원고·제작 기록 16개 + 콘텐츠 라인 9개 대조 실패');
assert(channels.length===loginAudit.counts.channelRows && channels.length===Object.keys(loginAudit.accounts).length,'로그인 경로 전체 범위 불일치');
assert(new Set(identities.map(row=>row.id)).size===identities.length && channels.every(row=>!row.loginIdentityRef || identities.some(identity=>identity.id===row.loginIdentityRef)),'로그인 연결 누락 또는 중복');
assert(channels.filter(row=>row.accountStatus==='planned').every(row=>row.brand==='LAB' && !row.publicUrl && !row.loginAlias),'미확인 자리를 계정으로 잘못 표시');
assert(newSlots.filter(row=>row.platform==='YouTube' && row.accountStatus==='confirmed-expansion').length===confirmedYouTubeCount && confirmedYouTubeCount===youtube.completionAudit.newChannelsComplete+jpVnYoutube.channels.length+brMxYoutube.length+reinforceYoutube.length,'YouTube 확장 확보 대조 실패');
for(const file of new Set(inventory.accounts.flatMap(row=>row.sourcePaths)))assert(fs.existsSync(path.join(repo,file)),`원자료 없음: ${file}`);
fs.writeFileSync(path.join(dir,'dashboard/src/data.json'),JSON.stringify(snapshot,null,2)+'\n');
// Server-only static catalogue has no credentials or login paths. Live observations
// arrive in the authenticated repo digest and are never written to public assets.
const catalogue = {version:1,generatedAt,sourceAt:registry.updatedAt,accounts:channels.map(row=>({
  id:row.id,business:row.business,secondaryBusinesses:row.secondaryBusinesses,contentTrack:row.contentTrack,purpose:row.purpose,
  classificationBasis:row.classificationBasis,classificationSourcePaths:row.classificationSourcePaths,
  platform:registry.accounts[row.id]?.platform || inventory.accounts.find(a=>a.id===row.id)?.platform || row.platform.toLowerCase(),
  handle:row.handle,publicUrl:row.publicUrl,externalId:registry.accounts[row.id]?.channelId || registry.accounts[row.id]?.expectedChannelId || registry.accounts[row.id]?.profileId || registry.accounts[row.id]?.instagramAccountId /* 작업실 Meta 연결이 받은 인스타 계정 번호(12-03 베트남부터). Business Suite 자산 번호는 쓰지 않는다. */ || registry.accounts[row.id]?.companyId || registry.accounts[row.id]?.apiPageId /* Graph·Business Suite 페이지 번호만 쓴다. 공개 프로필 번호(pageId·expectedPageId)는 쓰지 않는다. */ || inventory.accounts.find(a=>a.id===row.id&&a.platform==='facebook')?.apiPageId /* 원장 밖 기존 Facebook 계정은 지도 목록 행의 apiPageId만 쓴다. publicUrl의 공개 프로필 번호로 채우지 않는다. */ || null,
  country:row.country,countryCode:row.countryCode,accountStatus:row.accountStatus
})),plans:longTermPlans};
fs.writeFileSync(path.join(dir,'engagement/company/account-catalog.json'),JSON.stringify(catalogue,null,2)+'\n');
const currentManaged=channels.filter(row=>['operating','operating-contact','confirmed-expansion'].includes(row.accountStatus));
const manifest={generatedAt,sourceAsOf:{registry:registry.updatedAt,social:social.asOf,latestContent:'2026-09-27',accountObservations:accountContext.observations.updatedAt||null},counts:{operating:operating.length,mongolia:5,plannedCountries:countries.length,prioritySlots:plannedPlatformSlots,newSlots:newSlots.length,expansionConfirmed:expansion.length,expansionUnconfirmed:unconfirmedExpansionCount,channelRows:channels.length,contents:contents.length,identities:identities.length,activeManagedChannels:currentManaged.length,loginStatusCounts:currentManaged.reduce((counts,row)=>{const state=row.operations.login.state;counts[state]=(counts[state]||0)+1;return counts;},{})},files:['inputs/login-audit.json','inputs/account-observations.json','inputs/pulse-targets.json','../계정_사업속성.json','inputs/upload-plan.json','../로그인경로_점검_20261109.md','inputs/plan.json','inputs/existing-accounts.json','inputs/content-status.json','inputs/content-lines.json','../콘텐츠_운영체계_20260927.md','account-setup-proposal.json','../sns-계정.json','../SNS_계정_전체목록_20260919.md','../프로필최신화_20260919/반영_v6.json','intl-social/execution-20260920.json','intl-youtube/publication.json','jp-vn-profile/publication.json','../yuhobuilds_1편_쇼츠수정_20260922/README.md','../synkbrief_회의메모_20260921/video-v12/README.md','../프로필_클로드판_20261002/개설기록_브라질멕시코.json','../LAB_5개국보강_20261203/개설기록.json'].map(file=>({file,sha256:sourceHash(fs.readFileSync(path.join(dir,file)))}))};
fs.writeFileSync(path.join(dir,'verification-data.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest.counts));
// 11-11: 작업실 SNS · 나라 지도 자료(engagement/company/public/marketing-map.json)도 같은 원장으로 다시 쓴다 — 운영에는 화면 묶음 바꿔 끼우기로 싣는다.
const {writeWorkspaceMap}=await import('./world/workspace-data.mjs');
console.log(JSON.stringify({workspaceMap:writeWorkspaceMap().bytes}));
