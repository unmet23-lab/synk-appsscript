'use strict';
/**
 * 릴스 DM 항목별 Drive 전용 폴더 준비(2026-12-06, 설계 정본 docs/설계_자동화_3대파이프라인_20261206.md 3.1 ③ — CA11 · CA12 반영).
 *
 * 기존 DM 등록본이 있는 공용 자료 폴더(resource_folder_in_use)에 걸린 릴스를 위해, 자료함(library_root)의 `02_배포본` 아래에
 * 항목 하나만 쓰는 비공개 폴더 `${episode}__${itemId}`를 확보하고, 원고.json은 건드리지 않은 채 곁 파일 dm-폴더.json에 그 폴더를 적는다
 * (12-06 3차 GA10 — 원고.json은 사람 소유, 곁 파일은 DM 파이프라인 소유. 읽는 쪽은 원고DM자료적용 하나로 해석한다).
 *
 *   await 전용폴더확보({ episode, itemId, postId, libraryRoot, previousFolderId, registry, bindingFile, fetchImpl, now, ownerEmail })
 *     → { ok: true, folderId, folderName, reused, deployRootId } · 실패는 폴더준비오류(code: deploy_root_missing · deploy_root_ambiguous ·
 *       deploy_root_shared · folder_not_private · ambiguous_item_folder · folder_not_empty · library_root_invalid · drive_owner_mismatch ·
 *       drive_scope_missing · drive_list_truncated …)를 던진다
 *   원고폴더갱신({ repo, episode, itemId, folderId, expectedLibraryRoot, expectedPreviousFolderId })
 *     → { changed: false } · { changed: true, filePath, relPath(dm-폴더.json), previousFolderId } — 원고.json에는 1바이트도 쓰지 않는다
 *   원고DM자료적용(repo, episode, itemId, draft) → { draft(곁 파일 적용 사본), override | null }
 *
 * 지키는 것(12-06 교차 검수 GA1~GA8 · CA1 · CA2 반영)
 * - 자료 종류가 url인 원고만 전용 폴더로 옮긴다. Drive 파일 자료(kind drive · file_id)는 Talk가 파일의 부모 폴더를 folder_id와 맞춰 보므로
 *   폴더 ID만 바꾸면 깨진다 — drive_file_resource_unsupported로 멈춘다(GA1).
 * - 12-14부터 전용 폴더는 Drive 전체 권한 열쇠(~/.synk-drive-unmet23/drive-oauth.json, SYNK_REELS_DM_FOLDER_OAUTH로 바꿈)가 있으면 그것으로 만든다.
 *   등록 파일도 같은 전용 앱 열쇠로 올린다(sns-dm-registration.js). 서버가 전용 앱의 읽기 전용 열쇠라 어느 앱이 만든 파일이든 읽는다(폴더연결고르기).
 * - 열쇠 파일이 없을 때 Drive 연결은 tools/company-messenger/data/drive-storage.json(공용 작업본)에서 자료함 소유 계정(ownerEmail, 기본 unmet23@gmail.com)과
 *   이메일이 같은 연결 정확히 하나만 쓴다. activeConnectionId(메신저 파일 저장 계정)는 따르지 않는다(GA2, Talk synkbrief-publication과 같은 기준).
 *   토큰 응답에 drive 스코프가 있는지(drive.file만으로는 Drive 화면에서 만든 02_배포본을 못 볼 수 있다, GA4), about.user.emailAddress가
 *   연결 계정과 같은지, 자료함이 그 계정 소유의 비휴지통 폴더인지 먼저 본다.
 * - 02_배포본과 전용 폴더는 비공개(ownedByMe, shared가 아님, 소유자 말고 권한 없음)여야 한다. 하위 폴더는 부모 공유를 물려받으므로
 *   02_배포본이 공유돼 있으면 deploy_root_shared, 전용 폴더가 비공개가 아니면 folder_not_private로 멈춘다. 만든 직후에도 다시 본다(GA3).
 * - 장부의 기존 배정을 다시 쓸 때도 02_배포본을 매번 Drive에서 다시 확인한다(GA5). 목록이 20쪽을 넘으면 drive_list_truncated로 멈춘다(GA8).
 * - 모든 요청은 redirect: 'error', 시간 제한, 응답 바이트 상한을 둔다. 폴더 생성은 files.create 한 번뿐이고 permissions API는 부르지 않는다.
 * - 같은 이름 폴더가 둘 이상이면, 또는 이미 파일이 든 폴더면(비공개 바인딩 장부에 같은 게시물로 적힌 폴더가 아니면) 멈춘다(fail-closed).
 * - 바인딩 장부 ~/SYNK_보안/릴스DM승인요청/폴더배정.json(0600, OS 잠금 폴더배정.lock.sqlite)에 먼저 적어, 끊긴 뒤 다시 돌아도 폴더를 또 만들지 않는다.
 * 시험: node --test tests/릴스DM자동연결.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const { 공용임시 } = require('./공용임시.js');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { OS잠금 } = require('./OS잠금.js');
const { 공용작업본 } = require('./공용작업본.js');

const 뿌리 = path.resolve(__dirname, '..', '..');
const API = 'https://www.googleapis.com/drive/v3';
const TOKEN = 'https://oauth2.googleapis.com/token';
const 폴더형식 = 'application/vnd.google-apps.folder';
const 배포폴더이름 = '02_배포본';
// Talk(synkbrief-publication)와 같은 기준 — drive.file만으로는 Drive 화면에서 만든 02_배포본을 조회하지 못할 수 있다(GA4)
const 허용스코프 = ['https://www.googleapis.com/auth/drive'];
const 기본소유계정 = 'unmet23@gmail.com';
const 응답상한 = 256 * 1024;
const 장부상한 = 4 * 1024 * 1024;
const 연결상한 = 1024 * 1024;
const 요청시간ms = 30_000;
const 잠금기다림ms = 30_000;
const 아이디식 = /^[A-Za-z0-9_-]{10,200}$/;
const 항목식 = /^\d{2}-[a-z0-9_-]{1,80}$/i;
const 게시물식 = /^[A-Za-z0-9_-]{1,100}$/;

class 폴더준비오류 extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}
const 요구 = (조건, code, message) => { if (!조건) throw new 폴더준비오류(code, message); };

const 기본연결파일 = () => path.join(공용작업본(뿌리), 'tools', 'company-messenger', 'data', 'drive-storage.json');
const 기본장부파일 = () => path.join(os.homedir(), 'SYNK_보안', '릴스DM승인요청', '폴더배정.json');
const 장부잠금경로 = (장부) => path.join(path.dirname(장부), `${path.basename(장부).replace(/\.json$/i, '')}.lock.sqlite`);

// ── 입력 검증 ────────────────────────────────────────────────────────────────

/** 편 폴더 이름 — 경로 구분자 · 제어 문자 · 따옴표 · 역슬래시가 없는 한 단계 이름(릴스DM후보와 같은 글자 범위) */
function 편검사(episode) {
  요구(typeof episode === 'string' && episode.length <= 120 && /^[\p{L}\p{N}_. -]+$/u.test(episode)
    && !/^\.+$/.test(episode) && episode === episode.trim() && path.basename(episode) === episode, 'invalid_episode', '편 폴더 이름을 확인해 주세요.');
  return episode;
}
function 항목검사(itemId) {
  요구(typeof itemId === 'string' && 항목식.test(itemId), 'invalid_item', '원고 항목 ID를 확인해 주세요.');
  return itemId;
}
function 아이디검사(id, code = 'invalid_drive_id') {
  요구(typeof id === 'string' && 아이디식.test(id), code, 'Drive ID를 확인해 주세요.');
  return id;
}
const 폴더이름 = (episode, itemId) => `${편검사(episode)}__${항목검사(itemId)}`;
/** Drive 검색어의 작은따옴표 문자열 — 역슬래시와 작은따옴표를 이스케이프한다(입력 검증과 이중으로 막는다) */
const 검색글 = (v) => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// ── 원자 쓰기 ────────────────────────────────────────────────────────────────

function 원자쓰기(파일, 글, mode) {
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(임시, 글, { flag: 'wx', ...(mode ? { mode } : {}) });
  try {
    for (let 차례 = 0; ; 차례++) {
      try { fs.renameSync(임시, 파일); return; } catch (e) {
        if (차례 >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (차례 + 1));
      }
    }
  } finally { try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ } }
}

// ── Drive 연결 ───────────────────────────────────────────────────────────────

/**
 * drive-storage.json → 자료함 소유 계정 연결 하나 { email, credentials }. 비밀값은 밖으로 내보내지 않는다.
 * activeConnectionId는 메신저의 파일 저장 계정이라 따르지 않고, 자료함 소유 계정(ownerEmail)과 이메일이 같은 연결이 정확히 하나여야 한다(GA2).
 */
function 연결읽기(registry = 기본연결파일(), { ownerEmail = 기본소유계정 } = {}) {
  let 바이트;
  try { 바이트 = fs.readFileSync(registry); } catch { throw new 폴더준비오류('drive_registry_missing', 'Drive 연결 설정을 읽지 못했어요.'); }
  요구(바이트.length <= 연결상한, 'drive_registry_invalid', 'Drive 연결 설정 파일이 너무 커요.');
  let 판;
  try { 판 = JSON.parse(바이트.toString('utf8').replace(/^﻿/, '')); } catch { throw new 폴더준비오류('drive_registry_invalid', 'Drive 연결 설정 파일이 깨졌어요.'); }
  요구(판 && 판.version === 1 && Array.isArray(판.connections), 'drive_registry_invalid', 'Drive 연결 설정의 형식이 달라요.');
  const 온전 = (c) => c && typeof c.email === 'string' && c.email.includes('@') && c.credentials
    && ['client_id', 'client_secret', 'refresh_token'].every((k) => typeof c.credentials[k] === 'string' && c.credentials[k].length > 0);
  const 주인 = String(ownerEmail || '').trim().toLowerCase();
  요구(주인.includes('@'), 'drive_connection_missing', '자료함 소유 계정을 확인해 주세요.');
  const 같은계정 = 판.connections.filter((c) => c && typeof c.email === 'string' && c.email.trim().toLowerCase() === 주인);
  요구(같은계정.length > 0, 'drive_connection_missing', '자료함 소유 계정의 Drive 연결이 없어요.');
  요구(같은계정.length === 1, 'drive_connection_ambiguous', '자료함 소유 계정의 Drive 연결이 여럿이라 하나로 정할 수 없어요.');
  const [고른] = 같은계정;
  요구(온전(고른), 'drive_connection_missing', '자료함 소유 계정의 Drive 연결(client_id · client_secret · refresh_token)이 없어요.');
  return { email: 고른.email, credentials: { client_id: 고른.credentials.client_id, client_secret: 고른.credentials.client_secret, refresh_token: 고른.credentials.refresh_token } };
}

/** 응답 본문을 상한까지만 읽어 JSON으로 — 상한을 넘으면 멈춘다 */
async function 본문읽기(응답, 상한 = 응답상한) {
  const 길이 = Number(응답.headers?.get?.('content-length'));
  요구(!(길이 > 상한), 'drive_response_too_large', 'Drive 응답이 너무 커요.');
  let 바이트;
  if (응답.body && typeof 응답.body.getReader === 'function') {
    const 읽개 = 응답.body.getReader();
    const 조각 = []; let 합 = 0;
    for (;;) {
      const { done, value } = await 읽개.read();
      if (done) break;
      합 += value.length;
      if (합 > 상한) { try { await 읽개.cancel(); } catch { /* 무시 */ } throw new 폴더준비오류('drive_response_too_large', 'Drive 응답이 너무 커요.'); }
      조각.push(Buffer.from(value));
    }
    바이트 = Buffer.concat(조각);
  } else {
    바이트 = Buffer.from(await 응답.arrayBuffer());
    요구(바이트.length <= 상한, 'drive_response_too_large', 'Drive 응답이 너무 커요.');
  }
  if (!바이트.length) return {};
  try { return JSON.parse(바이트.toString('utf8')); } catch { throw new 폴더준비오류('drive_response_invalid', 'Drive 응답을 읽지 못했어요.'); }
}

function 드라이브(연결, fetchImpl = fetch) {
  let 토큰 = null;
  async function 부르기(url, options = {}) {
    try {
      return await fetchImpl(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(요청시간ms) });
    } catch {
      throw new 폴더준비오류('drive_unreachable', 'Google에 연결하지 못했어요.');
    }
  }
  async function 토큰받기() {
    if (토큰) return 토큰;
    const 응답 = await 부르기(TOKEN, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...연결.credentials, grant_type: 'refresh_token' }).toString(),
    });
    const 본문 = await 본문읽기(응답, 64 * 1024);
    요구(응답.ok && typeof 본문.access_token === 'string' && 본문.access_token, 'drive_auth_failed', 'Google 계정 인증이 끝났거나 풀렸어요.');
    const 스코프 = String(본문.scope || '').split(/\s+/).filter(Boolean);
    요구(스코프.some((s) => 허용스코프.includes(s)), 'drive_scope_missing', 'Drive 연결에 drive 권한이 없어요(drive.file만으로는 자료함을 확인할 수 없어요).');
    토큰 = 본문.access_token;
    return 토큰;
  }
  async function 요청(경로, options = {}) {
    const 응답 = await 부르기(`${API}${경로}`, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${await 토큰받기()}` } });
    const 본문 = await 본문읽기(응답);
    if (!응답.ok) {
      const code = 응답.status === 404 ? 'drive_not_found' : 응답.status === 401 || 응답.status === 403 ? 'drive_forbidden' : 'drive_error';
      throw new 폴더준비오류(code, `Drive 요청이 끝나지 않았어요(HTTP ${응답.status}).`);
    }
    return 본문;
  }
  // 공유 여부와 권한 목록까지 받아 비공개인지 직접 본다(GA3)
  const 메타필드 = 'id,name,mimeType,parents,trashed,ownedByMe,owners(emailAddress),shared,permissions(id,type,role,emailAddress)';
  return {
    async 소유자확인() {
      const 본문 = await 요청('/about?fields=user(emailAddress)');
      const 메일 = String(본문.user?.emailAddress || '').toLowerCase();
      요구(메일 && 메일 === 연결.email.toLowerCase(), 'drive_owner_mismatch', 'Google 인증 계정이 자료함 소유 계정과 달라요.');
      return 메일;
    },
    메타(id) {
      return 요청(`/files/${encodeURIComponent(아이디검사(id))}?fields=${encodeURIComponent(메타필드)}`);
    },
    async 자식들(부모, { 이름, 폴더만 = false, 최대 = 1000 } = {}) {
      const 조건 = [`${검색글(아이디검사(부모))} in parents`, 'trashed = false'];
      if (이름 !== undefined) 조건.push(`name = ${검색글(이름)}`);
      if (폴더만) 조건.push(`mimeType = ${검색글(폴더형식)}`);
      const 모음 = [];
      let 쪽 = '';
      for (let 차례 = 0; 차례 < 20; 차례++) {
        const q = new URLSearchParams({ q: 조건.join(' and '), fields: `nextPageToken,files(${메타필드})`, pageSize: '100', spaces: 'drive' });
        if (쪽) q.set('pageToken', 쪽);
        const 본문 = await 요청(`/files?${q.toString()}`);
        for (const f of Array.isArray(본문.files) ? 본문.files : []) {
          // 서버 검색을 믿지 않고 이름 · 부모 · 휴지통 · 형식을 다시 본다
          if (!f || f.trashed || !Array.isArray(f.parents) || !f.parents.includes(부모)) continue;
          if (이름 !== undefined && f.name !== 이름) continue;
          if (폴더만 && f.mimeType !== 폴더형식) continue;
          모음.push(f);
        }
        if (모음.length >= 최대 || !본문.nextPageToken) return 모음;
        쪽 = String(본문.nextPageToken);
      }
      // 20쪽을 읽고도 다음 쪽이 남으면 불완전한 목록으로 판단하지 않는다(GA8 · CA1)
      throw new 폴더준비오류('drive_list_truncated', 'Drive 폴더 목록이 너무 길어 끝까지 확인하지 못했어요.');
    },
    async 폴더만들기(이름, 부모) {
      return 요청('/files?fields=id,name,mimeType,parents,trashed,ownedByMe,shared,permissions(id,type,role,emailAddress)', {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ name: 이름, mimeType: 폴더형식, parents: [아이디검사(부모)] }),
      });
    },
  };
}

/** 비공개 — 연결 계정 소유 · 공유 아님 · 권한은 그 계정의 owner 하나뿐(권한 목록이 없으면 확인 못 한 것으로 본다) */
function 비공개인가(f, email) {
  if (!f || f.ownedByMe !== true || f.shared !== false || !Array.isArray(f.permissions) || !f.permissions.length) return false;
  const 주인 = String(email || '').toLowerCase();
  return f.permissions.every((p) => p && p.type === 'user' && p.role === 'owner' && String(p.emailAddress || '').toLowerCase() === 주인);
}

// ── 바인딩 장부 ──────────────────────────────────────────────────────────────

function 장부읽기(파일) {
  let 바이트;
  try { 바이트 = fs.readFileSync(파일); } catch (e) { if (e.code === 'ENOENT') return { version: 1, items: {} }; throw e; }
  요구(바이트.length <= 장부상한, 'binding_ledger_invalid', '폴더 배정 장부가 너무 커요.');
  let v;
  try { v = JSON.parse(바이트.toString('utf8')); } catch { throw new 폴더준비오류('binding_ledger_invalid', '폴더 배정 장부가 깨졌어요.'); }
  요구(v && v.version === 1 && v.items && typeof v.items === 'object' && !Array.isArray(v.items), 'binding_ledger_invalid', '폴더 배정 장부의 형식이 달라요.');
  return v;
}
function 장부쓰기(파일, 판) {
  fs.mkdirSync(path.dirname(파일), { recursive: true, mode: 0o700 });
  원자쓰기(파일, `${JSON.stringify(판, null, 2)}\n`, 0o600);
}

// ── 전용 폴더 확보 ───────────────────────────────────────────────────────────

/** 원고 DM 자료가 전용 폴더로 옮길 수 있는 url 자료인가 — Drive 파일 자료는 폴더 ID만 바꾸면 Talk 검증이 깨진다(GA1) */
function 자료종류검사(resource) {
  요구(resource && typeof resource === 'object' && resource.kind === 'url' && resource.file_id == null, 'drive_file_resource_unsupported',
    'Drive 파일 자료는 전용 폴더로 옮길 수 없어요(파일의 부모 폴더와 자료 폴더가 같아야 해요).');
  return resource;
}

// 2026-12-14 — 전용 폴더 만들기만 Drive 전체 권한(drive) 열쇠로 한다. 등록 파일(manifest.json)은 Talk가 서버와 같은 OAuth 앱인
// 메신저 연결(drive.file + drive.metadata.readonly)로 올려야 서버가 본문을 읽으므로(SYNK-talk docs/synkbrief_DM.md 「등록본 생성·업로드와
// drive.file 읽기 권한」) 메신저 연결은 그대로 두고, 이 열쇠 파일이 있으면 폴더 준비만 이것을 쓴다. 예전 앱도 이 열쇠로 만든 폴더 안에
// 파일을 쓸 수 있음을 12-14에 실제로 확인했다. 열쇠의 계정이 자료함 소유 계정과 다르면 소유자확인에서 drive_owner_mismatch로 멈춘다.
const 기본폴더열쇠파일 = (env = process.env) => env.SYNK_REELS_DM_FOLDER_OAUTH || path.join(os.homedir(), '.synk-drive-unmet23', 'drive-oauth.json');
function 폴더열쇠읽기(file, { ownerEmail = 기본소유계정 } = {}) {
  let 바이트;
  try { 바이트 = fs.readFileSync(file); } catch (e) {
    if (e?.code === 'ENOENT') return null;
    throw new 폴더준비오류('drive_registry_missing', 'Drive 폴더 열쇠를 읽지 못했어요.');
  }
  요구(바이트.length <= 연결상한, 'drive_registry_invalid', 'Drive 폴더 열쇠 파일이 너무 커요.');
  let 값;
  try { 값 = JSON.parse(바이트.toString('utf8').replace(/^﻿/, '')); } catch { throw new 폴더준비오류('drive_registry_invalid', 'Drive 폴더 열쇠 파일이 깨졌어요.'); }
  const 날것 = 값?.tokens?.default || 값;
  const credentials = { client_id: 날것?.client_id, client_secret: 날것?.client_secret, refresh_token: 날것?.refresh_token };
  요구(Object.values(credentials).every((v) => typeof v === 'string' && v.length > 0 && v.length <= 8192),
    'drive_connection_missing', 'Drive 폴더 열쇠에 client_id · client_secret · refresh_token이 없어요.');
  const 주인 = String(ownerEmail || '').trim().toLowerCase();
  요구(주인.includes('@'), 'drive_connection_missing', '자료함 소유 계정을 확인해 주세요.');
  return { email: 주인, credentials };
}
/** 폴더 준비가 쓸 연결 — 열쇠 파일을 따로 주거나(시험 포함) 기본 자리에 있으면 그것, 아니면 메신저 연결(registry) */
function 폴더연결고르기({ registry, folderKeyFile, ownerEmail = 기본소유계정 } = {}) {
  // registry만 따로 준 호출(시험 · 다른 자리)은 기본 열쇠 파일을 보지 않는다 — 실제 PC의 열쇠가 시험에 끼어들지 않게
  const 열쇠파일 = folderKeyFile || (registry ? null : 기본폴더열쇠파일());
  const 열쇠 = 열쇠파일 ? 폴더열쇠읽기(열쇠파일, { ownerEmail }) : null;
  return 열쇠 || 연결읽기(registry || 기본연결파일(), { ownerEmail });
}

async function 전용폴더확보({ episode, itemId, postId, libraryRoot, previousFolderId = null, registry, folderKeyFile, bindingFile, fetchImpl, now = Date.now(), ownerEmail = 기본소유계정 } = {}) {
  편검사(episode); 항목검사(itemId);
  요구(typeof postId === 'string' && 게시물식.test(postId), 'invalid_post', '게시물 ID를 확인해 주세요.');
  아이디검사(libraryRoot, 'invalid_library_root');
  if (previousFolderId != null) 아이디검사(previousFolderId, 'invalid_previous_folder');
  const 이름 = 폴더이름(episode, itemId);
  const 장부 = path.resolve(bindingFile || 기본장부파일());
  const 키 = `${episode}/${itemId}`;
  fs.mkdirSync(path.dirname(장부), { recursive: true, mode: 0o700 });
  const 잠금 = OS잠금(장부잠금경로(장부), { 기다림ms: 잠금기다림ms });
  if (잠금.busy) throw new 폴더준비오류('binding_ledger_busy', '폴더 배정 장부를 다른 회차가 쓰고 있어요.');
  try {
    const 판 = 장부읽기(장부);
    const 앞 = 판.items[키] || null;
    const 연결 = 폴더연결고르기({ registry, folderKeyFile, ownerEmail });
    const d = 드라이브(연결, fetchImpl || fetch);
    await d.소유자확인();

    // ① 자료함 — 연결 계정 소유의 비휴지통 폴더
    const 자료함 = await d.메타(libraryRoot);
    요구(자료함 && 자료함.id === libraryRoot && 자료함.mimeType === 폴더형식 && !자료함.trashed, 'library_root_invalid', '자료함이 휴지통에 있거나 폴더가 아니에요.');
    const 소유 = 자료함.ownedByMe === true
      || (Array.isArray(자료함.owners) && 자료함.owners.some((o) => String(o?.emailAddress || '').toLowerCase() === 연결.email.toLowerCase()));
    요구(소유, 'library_root_not_owned', '자료함이 연결 계정 소유가 아니에요.');

    const 저장 = (folderId, deployRootId, reused) => {
      const 기록 = { episode, itemId, postId, libraryRoot, deployRootId, folderId,
        previousFolderId: 앞?.folderId === folderId ? (앞.previousFolderId ?? previousFolderId) : previousFolderId,
        createdAt: 앞?.folderId === folderId ? 앞.createdAt : new Date(now).toISOString() };
      if (!isDeepStrictEqual(앞, 기록)) { 잠금.지키기(); 판.items[키] = 기록; 장부쓰기(장부, 판); }
      return { ok: true, folderId, folderName: 이름, reused, deployRootId };
    };
    const 비었나 = async (id) => (await d.자식들(id, { 최대: 1 })).length === 0;
    // 02_배포본 확인 — 지금 Drive에서 다시 읽어 자료함 직계 · 이름 · 비휴지통을 보고(아니면 null), 공유돼 있으면 멈춘다(GA3 · GA5)
    const 배포확인 = async (id) => {
      let 메타 = null;
      try { 메타 = await d.메타(id); } catch (e) { if (e.code !== 'drive_not_found') throw e; }
      if (!(메타 && 메타.id === id && 메타.mimeType === 폴더형식 && 메타.trashed === false && 메타.name === 배포폴더이름
        && Array.isArray(메타.parents) && 메타.parents.includes(libraryRoot))) return null;
      요구(비공개인가(메타, 연결.email), 'deploy_root_shared', `${배포폴더이름} 폴더가 공유돼 있어 그 아래 폴더도 함께 열려요. 공유를 끈 뒤 다시 시도해 주세요.`);
      return 메타;
    };
    const 폴더비공개 = (메타) => 요구(비공개인가(메타, 연결.email), 'folder_not_private', `${이름} 폴더가 비공개가 아니에요.`);

    // ② 02_배포본 — 자료함 직계 자식 중 정확히 하나, 그리고 비공개. 장부의 배정을 다시 쓸 때도 먼저 이 목록을 확인한다(GB9 —
    //   그 사이 같은 이름 02_배포본이 하나 더 생겼으면 deploy_root_ambiguous로 멈추고, 장부의 배포 폴더가 지금 그 하나일 때만 재사용한다)
    const 배포 = await d.자식들(libraryRoot, { 이름: 배포폴더이름, 폴더만: true });
    요구(배포.length > 0, 'deploy_root_missing', `자료함에 ${배포폴더이름} 폴더가 없어요.`);
    요구(배포.length === 1, 'deploy_root_ambiguous', `자료함에 ${배포폴더이름} 폴더가 여럿이에요.`);
    const deployRootId = 아이디검사(배포[0].id);
    요구(await 배포확인(deployRootId), 'deploy_root_missing', `자료함의 ${배포폴더이름} 폴더를 다시 확인하지 못했어요.`);

    // ③ 장부에 이미 배정된 폴더 — 지금 유일한 02_배포본(재확인) 아래의 비휴지통 · 비공개 폴더면 다시 쓴다
    if (앞 && 앞.libraryRoot === libraryRoot && 아이디식.test(String(앞.folderId || '')) && 앞.deployRootId === deployRootId) {
      let 메타 = null;
      try { 메타 = await d.메타(앞.folderId); } catch (e) { if (e.code !== 'drive_not_found') throw e; }
      if (메타 && 메타.id === 앞.folderId && 메타.mimeType === 폴더형식 && !메타.trashed && 메타.name === 이름
          && Array.isArray(메타.parents) && 메타.parents.includes(deployRootId)) {
        폴더비공개(메타);
        // 다른 게시물에 배정했던 폴더면 비어 있을 때만(다른 게시물의 등록본 · manifest를 덮지 않게)
        요구(앞.postId === postId || await 비었나(앞.folderId), 'folder_not_empty', '이 폴더에는 다른 게시물의 등록본이 있어요.');
        return 저장(앞.folderId, deployRootId, true);
      }
    }

    // ④ 항목 폴더 — 0개면 만들고, 1개면 비었거나 이 게시물에 배정한 폴더일 때만 쓴다
    const 같은이름 = await d.자식들(deployRootId, { 이름, 폴더만: true });
    요구(같은이름.length <= 1, 'ambiguous_item_folder', `${이름} 폴더가 여럿이에요.`);
    if (같은이름.length === 1) {
      const folderId = 아이디검사(같은이름[0].id);
      폴더비공개(같은이름[0]);
      const 내것 = 앞 && 앞.folderId === folderId && 앞.episode === episode && 앞.itemId === itemId && 앞.postId === postId;
      요구(내것 || await 비었나(folderId), 'folder_not_empty', `${이름} 폴더에 이미 파일이 있어요.`);
      return 저장(folderId, deployRootId, true);
    }
    const 만든 = await d.폴더만들기(이름, deployRootId);
    요구(만든 && 아이디식.test(String(만든.id || '')) && 만든.name === 이름 && 만든.mimeType === 폴더형식 && !만든.trashed
      && Array.isArray(만든.parents) && 만든.parents.includes(deployRootId), 'folder_create_unconfirmed', '만든 폴더를 확인하지 못했어요.');
    요구(만든.id !== libraryRoot, 'folder_create_unconfirmed', '만든 폴더가 자료함과 같아요.');
    // 만든 직후 다시 읽어 공유 · 권한을 확인한다(부모 공유 상속 · 조직 기본 공유가 붙었으면 멈춘다)
    const 다시 = await d.메타(만든.id);
    요구(다시 && 다시.id === 만든.id && 다시.trashed === false && Array.isArray(다시.parents) && 다시.parents.includes(deployRootId),
      'folder_create_unconfirmed', '만든 폴더를 다시 확인하지 못했어요.');
    폴더비공개(다시);
    return 저장(만든.id, deployRootId, false);
  } finally { 잠금.풀기(); }
}

// ── 전용 폴더 연결(곁 파일 dm-폴더.json) ─────────────────────────────────────

const 안쪽 = (뿌리경로, 대상) => {
  const r = path.relative(뿌리경로, 대상);
  return Boolean(r) && !path.isAbsolute(r) && r !== '..' && !r.startsWith(`..${path.sep}`);
};

/**
 * expectedLibraryRoot · expectedPreviousFolderId — 호출부가 Drive 폴더를 준비하기 전에 읽은 값. 그 사이 원고의 자료함 · 자료 폴더가
 * 바뀌었으면 덮어쓰지 않고 draft_changed_during_prepare로 멈춘다(GA7 · GB5).
 */
const 기본원고잠금폴더 = () => path.join(공용임시(), 'synk-reels-dm-locks');
const 실경로 = (p) => { let q; try { q = fs.realpathSync.native(p); } catch { q = path.resolve(p); } return process.platform === 'win32' ? q.toLowerCase() : q; };
/** 편별 원고 잠금 파일 — 저장소 밖(임시 잠금 폴더)에 두어 git 추적 폴더에 잠금 파일이 남지 않게 한다(GB4) */
function 원고잠금경로(repo, episode, 잠금폴더 = 기본원고잠금폴더()) {
  const 키 = crypto.createHash('sha256').update(`${실경로(repo)}\0${episode}`).digest('hex').slice(0, 32);
  return path.join(잠금폴더, `원고-${키}.lock.sqlite`);
}

/**
 * GB4 · GA10 — 편별 OS 잠금(저장소 밖) 안에서 원고를 읽기만 하고 검증한 뒤 곁 파일 dm-폴더.json을 원자 쓰기한다. 원고.json은 덮어쓰지 않으므로
 * 사람이 같은 때 캡션을 저장해도 잃지 않는다. 쓰기 직전 원고의 자료함 · 자료 폴더가 준비 전 값과 다르면 draft_changed_during_prepare로 멈춘다.
 */
function 원고폴더갱신({ repo = 뿌리, episode, itemId, folderId, expectedLibraryRoot, expectedPreviousFolderId, 잠금폴더, 기다림ms = 잠금기다림ms, now = Date.now() } = {}) {
  편검사(episode); 항목검사(itemId); 아이디검사(folderId);
  아이디검사(expectedLibraryRoot, 'invalid_library_root');
  아이디검사(expectedPreviousFolderId, 'invalid_previous_folder');
  repo = path.resolve(repo);
  return 곁파일잠금으로({ repo, episode, 잠금폴더, 기다림ms },
    (잠금) => 원고고쳐쓰기({ repo, episode, itemId, folderId, expectedLibraryRoot, expectedPreviousFolderId, 잠금, now }));
}

/**
 * GA6(r2) — 곁 파일(dm-폴더.json)을 쓰는 것과 같은 편별 OS 잠금(저장소 밖) 안에서 일(동기 함수)을 한다. 일은 잠금 객체를 받는다.
 * 릴스DM자동연결.js가 승인 직전 자료 폴더 재대조 + approvePlan을 이 잠금 안에서 해, 재대조와 승인 기록 사이에 곁 파일이 바뀌지 않게 한다.
 * 잡지 못하면 draft_busy로 멈춘다(일을 하지 않는다).
 */
function 곁파일잠금으로({ repo = 뿌리, episode, 잠금폴더, 기다림ms = 잠금기다림ms } = {}, 일) {
  편검사(episode);
  요구(typeof 일 === 'function', 'invalid_argument', '잠금 안에서 할 일을 함수로 주세요.');
  repo = path.resolve(repo);
  const 폴더 = path.resolve(잠금폴더 || 기본원고잠금폴더());
  const 잠금상대 = path.relative(실경로(repo), 실경로(폴더));
  요구(잠금상대.startsWith('..') || path.isAbsolute(잠금상대), 'lock_inside_repo', '원고 잠금 파일은 저장소 밖에 두어야 해요.');
  fs.mkdirSync(폴더, { recursive: true });
  const 잠금 = OS잠금(원고잠금경로(repo, episode, 폴더), { 기다림ms });
  if (잠금.busy) throw new 폴더준비오류('draft_busy', '이 편 원고를 다른 회차가 고치고 있어요 — 다음 회차에 다시 해요.');
  try { return 일(잠금); }
  finally { 잠금.풀기(); }
}

function 원고고쳐쓰기({ repo, episode, itemId, folderId, expectedLibraryRoot, expectedPreviousFolderId, 잠금, now }) {
  const { 실파일, 실게시 } = 원고위치(repo, episode, itemId);
  // 원고.json은 읽기만 한다(GA10 — 사람이 캡션 · 제목 · DM 문구를 같은 때 저장해도 자동화가 그 파일을 덮지 않는다)
  const 읽기 = () => {
    let 원고;
    try { 원고 = JSON.parse(fs.readFileSync(실파일, 'utf8').replace(/^\uFEFF/, '')); } catch { throw new 폴더준비오류('draft_invalid', '원고.json을 읽지 못했어요.'); }
    const 자료 = 원고?.dm?.resource;
    요구(자료 && typeof 자료 === 'object' && typeof 자료.folder_id === 'string', 'draft_invalid', '원고의 DM 자료 설정이 없어요.');
    자료종류검사(자료);
    요구(자료.library_root === expectedLibraryRoot, 'draft_changed_during_prepare', '폴더를 준비하는 동안 원고의 자료함이 바뀌었어요.');
    return 자료;
  };
  const 자료 = 읽기();
  // 사람이 원고에 이 폴더를 직접 적었으면 곁 파일이 필요 없다
  if (자료.folder_id === folderId) return { changed: false, filePath: 곁파일경로(repo, episode, itemId) };
  요구(자료.folder_id === expectedPreviousFolderId, 'draft_changed_during_prepare', '폴더를 준비하는 동안 원고의 자료 폴더가 바뀌었어요.');
  요구(자료.library_root !== folderId, 'draft_invalid', '전용 폴더가 자료함과 같아요.');

  const 곁 = path.join(실게시, itemId, DM폴더곁파일);
  const relPath = path.relative(repo, path.join(repo, 'docs', '마케팅', episode, '게시', itemId, DM폴더곁파일)).split(path.sep).join('/');
  const 앞곁 = 곁파일읽기(곁, 실게시, itemId);
  if (앞곁 && 앞곁.library_root === expectedLibraryRoot && 앞곁.previous_folder_id === expectedPreviousFolderId && 앞곁.folder_id === folderId) {
    return { changed: false, filePath: 곁, relPath };
  }
  // CA1 — 시각 칸 없이 배정 값만 쓴다(같은 배정이면 어느 사본에서 써도 바이트가 같다)
  const 판 = { schema: DM폴더스키마, library_root: expectedLibraryRoot, previous_folder_id: expectedPreviousFolderId, folder_id: folderId };
  // 쓰기 직전 — 잠금이 살아 있고, 원고의 자료함 · 자료 폴더가 아직 준비 전 값 그대로일 때만 곁 파일을 쓴다(캡션 등 다른 칸은 상관없다)
  잠금.지키기();
  const 다시 = 읽기();
  요구(다시.folder_id === expectedPreviousFolderId, 'draft_changed_during_prepare', '곁 파일을 쓰는 동안 원고의 자료 폴더가 바뀌었어요.');
  원자쓰기(곁, `${JSON.stringify(판, null, 2)}\n`);
  return { changed: true, filePath: 곁, relPath, previousFolderId: expectedPreviousFolderId };
}

// ── 곁 파일(dm-폴더.json) — 원고.json 소유 분리(GA10) ───────────────────────

const DM폴더곁파일 = 'dm-폴더.json';
const DM폴더스키마 = 'synk-reels-dm-folder/v1';
const 곁상한 = 64 * 1024;

/** 편 게시 폴더 · 항목 폴더 · 원고.json이 링크가 아니고 실제 위치가 요청한 편 안쪽인지 보고 실경로를 돌려준다 */
function 원고위치(repo, episode, itemId) {
  const 마케팅 = path.join(repo, 'docs', '마케팅');
  const 편폴더 = path.join(마케팅, episode);
  const 게시 = path.join(편폴더, '게시');
  const 파일 = path.join(게시, itemId, '원고.json');
  // 편 폴더와 게시 폴더 자체가 링크 · 정션이면 멈춘다(GA6 · CA2)
  for (const [폴더, 이름표] of [[편폴더, '편 폴더'], [게시, '게시 폴더']]) {
    let 상태;
    try { 상태 = fs.lstatSync(폴더); } catch { throw new 폴더준비오류('draft_missing', `${이름표}가 없어요.`); }
    요구(상태.isDirectory() && !상태.isSymbolicLink(), 'draft_symlink', `${이름표}가 링크예요.`);
  }
  const 마케팅실경로 = fs.realpathSync(마케팅);
  const 실게시 = fs.realpathSync(게시);
  // 실제 위치가 요청한 편 이름의 게시 폴더와 정확히 같아야 한다(다른 편 폴더로 돌려진 경우까지 막는다)
  요구(실게시 === path.join(마케팅실경로, episode, '게시'), 'draft_outside', '게시 폴더의 실제 위치가 요청한 편이 아니에요.');
  let 항목상태, 파일상태;
  try { 항목상태 = fs.lstatSync(path.dirname(파일)); 파일상태 = fs.lstatSync(파일); } catch { throw new 폴더준비오류('draft_missing', '원고.json이 없어요.'); }
  요구(항목상태.isDirectory() && !항목상태.isSymbolicLink(), 'draft_symlink', '원고 항목 폴더가 링크예요.');
  요구(파일상태.isFile() && !파일상태.isSymbolicLink(), 'draft_symlink', '원고.json이 일반 파일이 아니에요.');
  const 실파일 = fs.realpathSync(파일);
  요구(안쪽(실게시, 실파일) && 실파일 === path.join(실게시, itemId, '원고.json'), 'draft_outside', '원고.json의 실제 위치가 편 게시 폴더 밖이에요.');
  return { 실파일, 실게시 };
}

/** docs/마케팅/<episode>/게시/<itemId>/dm-폴더.json — DM 파이프라인 전용 곁 파일 */
function 곁파일경로(repo, episode, itemId) {
  return path.join(path.resolve(repo), 'docs', '마케팅', 편검사(episode), '게시', 항목검사(itemId), DM폴더곁파일);
}

/** 곁 파일을 읽는다 → 판 · null(없음). 링크 · 경로 이탈 · 깨진 내용은 멈춘다(fail-closed) */
function 곁파일읽기(곁, 실게시, itemId, { 바이트도 = false } = {}) {
  let 상태;
  try { 상태 = fs.lstatSync(곁); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  요구(상태.isFile() && !상태.isSymbolicLink(), 'dm_folder_sidecar_symlink', 'dm-폴더.json이 일반 파일이 아니에요.');
  요구(fs.realpathSync(곁) === path.join(실게시, itemId, DM폴더곁파일), 'dm_folder_sidecar_outside', 'dm-폴더.json의 실제 위치가 원고 항목 폴더 밖이에요.');
  const 바이트 = fs.readFileSync(곁);
  요구(바이트.length <= 곁상한, 'dm_folder_sidecar_invalid', 'dm-폴더.json이 너무 커요.');
  let 판;
  try { 판 = JSON.parse(바이트.toString('utf8').replace(/^\uFEFF/, '')); } catch { throw new 폴더준비오류('dm_folder_sidecar_invalid', 'dm-폴더.json을 읽지 못했어요.'); }
  요구(판 && 판.schema === DM폴더스키마 && [판.library_root, 판.previous_folder_id, 판.folder_id].every((v) => typeof v === 'string' && 아이디식.test(v))
    && 판.folder_id !== 판.library_root, 'dm_folder_sidecar_invalid', 'dm-폴더.json의 형식이 달라요.');
  return 바이트도 ? { 판, 바이트 } : 판;
}

/**
 * 공용 해석(GA10) — 원고(draft)에 곁 파일의 전용 폴더를 적용한 사본을 돌려준다 → { draft, override }
 * 곁 파일은 지금 원고의 자료함 · 자료 폴더가 곁 파일을 쓸 때 본 값(library_root · previous_folder_id)과 같고 url 자료일 때만 적용한다.
 * 사람이 원고의 자료함이나 자료 폴더를 직접 바꾸면 조건이 어긋나 곁 파일을 무시하고 사람이 고친 원고 값을 따른다.
 * override = { filePath, relPath, sha256, folderId, previousFolderId } · 적용하지 않았으면 null. 넘겨받은 draft는 바꾸지 않는다.
 */
function 원고DM자료적용(repo, episode, itemId, draft) {
  const 자료 = draft?.dm?.resource;
  if (!자료 || typeof 자료 !== 'object' || typeof 자료.folder_id !== 'string') return { draft, override: null };
  if (typeof episode !== 'string' || typeof itemId !== 'string' || !항목식.test(itemId)) return { draft, override: null };
  편검사(episode);
  repo = path.resolve(repo);
  const 게시 = path.join(repo, 'docs', '마케팅', episode, '게시');
  const 곁 = path.join(게시, itemId, DM폴더곁파일);
  try { fs.lstatSync(곁); } catch (e) { if (e.code === 'ENOENT') return { draft, override: null }; throw e; }
  const { 실게시 } = 원고위치(repo, episode, itemId);
  const { 판, 바이트 } = 곁파일읽기(곁, 실게시, itemId, { 바이트도: true });
  const 맞음 = 자료.kind === 'url' && 자료.file_id == null
    && 자료.library_root === 판.library_root && 자료.folder_id === 판.previous_folder_id;
  if (!맞음) return { draft, override: null };
  const 다음 = structuredClone(draft);
  다음.dm.resource.folder_id = 판.folder_id;
  return { draft: 다음, override: {
    filePath: path.join(실게시, itemId, DM폴더곁파일),
    relPath: ['docs', '마케팅', episode, '게시', itemId, DM폴더곁파일].join('/'),
    sha256: crypto.createHash('sha256').update(바이트).digest('hex'),
    folderId: 판.folder_id, previousFolderId: 판.previous_folder_id,
  } };
}

module.exports = {
  폴더준비오류, 전용폴더확보, 원고폴더갱신, 곁파일잠금으로, 원고잠금경로, 연결읽기, 폴더이름, 검색글, 장부잠금경로, 자료종류검사, 비공개인가,
  기본연결파일, 기본장부파일, 배포폴더이름, 허용스코프, 기본소유계정, 원고DM자료적용, 곁파일경로, DM폴더곁파일, DM폴더스키마,
  기본폴더열쇠파일, 폴더열쇠읽기, 폴더연결고르기,
};
