import { backup, DatabaseSync } from 'node:sqlite';
import { mkdir, copyFile, writeFile, readFile, access, realpath } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, basename, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workspaceMediaNames, personaMediaNameSet, personaRetainedSha, mediaReadWindow } from './workspace-media.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// copy: studio media bytes inside the backup (default, manual backups and tests).
// both: bytes plus media-manifest.json. manifest: media-manifest.json only; the
// server backup keeps each body (once per sha256) beside its archive in GCS
// (deploy/backup-media.py) and restores fill it back before use.
// Listed backups (both, manifest) also write media-retention.json: the sha256 of
// every body a PULSE persona document owns (2026-11-11 decision ①, 판 4 설계 11-2).
// The server-only Drive copy marks those bodies vault:false in its receipt and the
// PC retention job keeps them out of the unmet23 vault; restores never read it.
export const RETENTION_FILE = 'media-retention.json';
// Studio media cloud (2026-11-16): a body the ledger (studioMediaCloud) says is verified in the media bucket is
// never read from the live volume here (the server may evict it meanwhile). It is listed in media-cloud.json with its
// bucket, object, generation and md5 instead, and no bytes are copied for it. When any such body exists, `both` is
// lowered to `manifest` (bytesIncluded false) so no reader expects bytes that are not there.
export const CLOUD_FILE = 'media-cloud.json';
const CLOUD_BUCKET = /^synk-company-media-[0-9]{6,20}$/, CLOUD_OBJECT = /^studio-media\/[a-f0-9-]{36}\.(?:mp4|webm|png|jpg|mp3|wav|srt|vtt|intake)(?:~[1-9][0-9]{0,3})?$/;
export function cloudLedger(database) {
  const rows = new Map();
  for (const row of database.prepare("SELECT id, body FROM documents WHERE kind='studioMediaCloud'").all()) {
    const body = JSON.parse(row.body);
    if (body?.state !== 'verified') continue;
    if (!CLOUD_BUCKET.test(body.bucket || '') || !CLOUD_OBJECT.test(body.object || '') || !/^[0-9]+$/.test(body.generation || '') || !/^[0-9a-f]{64}$/.test(body.sha256 || '') || !Number.isSafeInteger(body.bytes) || body.bytes < 0 || typeof body.md5 !== 'string') throw new Error('작업실 영상 클라우드 장부를 확인해 주세요.');
    rows.set(row.id, body);
  }
  return rows;
}
export const MEDIA_MODES = Object.freeze(['copy', 'both', 'manifest']);
async function fileDigest(path) {
  const hash = createHash('sha256'); let bytes = 0;
  for await (const chunk of createReadStream(path)) { hash.update(chunk); bytes += chunk.length; }
  return { sha256: hash.digest('hex'), bytes };
}
async function optionalCopy(source, target) {
  try { await copyFile(source, target); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
async function plannedPath(path) {
  try { return await realpath(path); }
  catch (error) { if (error.code !== 'ENOENT' || dirname(path) === path) throw error; return join(await plannedPath(dirname(path)), basename(path)); }
}
// now: the wall clock of the read window (workspace-media.mjs MEDIA_READ_WINDOW_MS); tests pass a fake one.
export async function backupWorkspace({ destination, companyDataDir, messengerDataDir, media = 'copy', now = Date.now } = {}) {
  if (typeof destination !== 'string' || !destination.trim()) throw new Error('백업을 저장할 별도 폴더가 필요합니다.');
  if (!MEDIA_MODES.includes(media)) throw new Error('영상 백업 방식을 확인해 주세요.');
  const company = resolve(companyDataDir || process.env.SYNK_COMPANY_DATA || join(here, 'data'));
  let config = {};
  try { config = JSON.parse(await readFile(join(company, 'workspace-integration.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const messenger = resolve(messengerDataDir || config.messengerDataDir || process.env.MESSENGER_DATA_DIR || (companyDataDir || process.env.SYNK_COMPANY_DATA ? join(company, 'messenger') : join(here, '../../../../../tools/company-messenger/data')));
  await access(join(company, 'company.sqlite'));
  await access(join(company, 'encryption.key'));
  await access(join(messenger, 'messenger.sqlite'));
  const output = await plannedPath(resolve(destination));
  for (const source of [await realpath(company), await realpath(messenger)]) {
    if (output === source || output.startsWith(source + sep)) throw new Error('백업은 운영 데이터 폴더 밖에 저장해 주세요.');
  }
  if ((await readFile(join(company, 'encryption.key'))).length !== 32) throw new Error('원래 회사 암호화 키를 확인해 주세요.');
  const target = join(output, 'synk-workspace-' + new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(join(target, 'company'), { recursive: true, mode: 0o700 });
  await mkdir(join(target, 'messenger'), { mode: 0o700 });
  let mediaCount = 0, attachmentCount = 0;
  const mediaFiles = [];
  let personaNames = new Set(), retained = new Set(), legacyDeleted = 0, effective = media;
  const cloudFiles = [];
  // Starts before the first snapshot. Each live media read, the list time and COMPLETE must fall inside the window,
  // so a file that a delete path removes a day after it left the list is never one this run still has to read.
  const inWindow = mediaReadWindow(now);
  for (const [name, directory, database] of [['company', company, 'company.sqlite'], ['messenger', messenger, 'messenger.sqlite']]) {
    const source = new DatabaseSync(join(directory, database), { readOnly: true });
    try { await backup(source, join(target, name, database)); } finally { source.close(); }
    const snapshot = new DatabaseSync(join(target, name, database), { readOnly: true });
    try {
      if (name === 'company') {
        await copyFile(join(directory, 'encryption.key'), join(target, name, 'encryption.key'));
        if (media !== 'copy') { personaNames = personaMediaNameSet(snapshot); ({ sha: retained, legacy: legacyDeleted } = personaRetainedSha(snapshot)); }
        const ledger = cloudLedger(snapshot), names = workspaceMediaNames(snapshot);
        if (media === 'both' && names.some(diskName => ledger.has(diskName))) effective = 'manifest';
        for (const diskName of names) {
          if (!/^[0-9a-f-]{36}\.(mp4|webm|png|jpg|mp3|wav|srt|vtt|intake)$/i.test(diskName)) throw new Error('검토 파일의 이름이 올바르지 않습니다.');
          const live = join(directory, 'studio-media', diskName), copied = join(target, name, 'studio-media', diskName);
          const cloud = ledger.get(diskName);
          if (cloud) {
            cloudFiles.push({ diskName, sha256: cloud.sha256, bytes: cloud.bytes, bucket: cloud.bucket, object: cloud.object, generation: cloud.generation, md5: cloud.md5 });
            if (media !== 'copy') mediaFiles.push({ diskName, sha256: cloud.sha256, bytes: cloud.bytes });
            mediaCount++;
            continue;
          }
          inWindow();
          if (effective !== 'manifest') {
            await mkdir(join(target, name, 'studio-media'), { recursive: true, mode: 0o700 });
            await copyFile(live, copied);
          }
          // Hash what the backup holds; without bytes, the live file at this snapshot.
          if (media !== 'copy') mediaFiles.push({ diskName, ...await fileDigest(effective === 'both' ? copied : live) });
          mediaCount++;
        }
      } else {
        await optionalCopy(join(directory, 'drive-storage.json'), join(target, name, 'drive-storage.json'));
        for (const row of snapshot.prepare("SELECT disk_name FROM files WHERE storage_provider='local'").all()) {
          if (!/^[a-f0-9-]{36}\.bin$/.test(row.disk_name)) throw new Error('첨부파일의 이름이 올바르지 않습니다.');
          await mkdir(join(target, name, 'uploads'), { recursive: true, mode: 0o700 });
          await copyFile(join(directory, 'uploads', row.disk_name), join(target, name, 'uploads', row.disk_name));
          attachmentCount++;
        }
      }
    } finally { snapshot.close(); }
  }
  inWindow();
  const createdAt = new Date().toISOString();
  // The list sits beside integration-manifest.json, outside company/: a restored
  // company volume never carries it into /data.
  if (media !== 'copy') {
    const list = Buffer.from(JSON.stringify({ schema: 'synk-workspace-media/v1', createdAt, bytesIncluded: effective === 'both', files: mediaFiles }, null, 2));
    await writeFile(join(target, 'media-manifest.json'), list, { mode: 0o600 });
    // Content-based: a body any persona document owns stays out of the vault even when a project file has the same bytes.
    // A deleted persona's tombstone keeps the sha256 of its bodies (written in the same transaction that dropped its names).
    const noVault = [...new Set(mediaFiles.filter(file => personaNames.has(file.diskName) || retained.has(file.sha256)).map(file => file.sha256))].sort();
    await writeFile(join(target, RETENTION_FILE), JSON.stringify({ schema: 'synk-workspace-media-retention/v1', createdAt, manifestSha256: createHash('sha256').update(list).digest('hex'), noVault, legacyDeleted }, null, 2), { mode: 0o600 });
    // Written only when the ledger points at a body: with none, the snapshot stays byte-for-byte what it was before.
    if (cloudFiles.length) await writeFile(join(target, CLOUD_FILE), JSON.stringify({ schema: 'synk-workspace-media-cloud/v1', createdAt, manifestSha256: createHash('sha256').update(list).digest('hex'), files: cloudFiles }, null, 2), { mode: 0o600 });
  } else if (cloudFiles.length) {
    // A copy backup holds the other bodies itself; the ones in the bucket are only listed.
    await writeFile(join(target, CLOUD_FILE), JSON.stringify({ schema: 'synk-workspace-media-cloud/v1', createdAt, manifestSha256: null, files: cloudFiles }, null, 2), { mode: 0o600 });
  }
  const mediaFields = media === 'copy' ? (cloudFiles.length ? { mediaCloud: CLOUD_FILE } : {}) : { mediaManifest: 'media-manifest.json', mediaBytesIncluded: effective === 'both', mediaRetention: RETENTION_FILE, ...(cloudFiles.length ? { mediaCloud: CLOUD_FILE } : {}), ...(effective !== media ? { mediaModeLowered: true } : {}) };
  // Resolve the sibling path when restoring, never leave the old live path in a backup.
  await writeFile(join(target, 'integration-manifest.json'), JSON.stringify({ version: 1, createdAt, company: 'company', messenger: 'messenger', identityLinks: config.identityLinks || [], mediaCount, attachmentCount, ...mediaFields }, null, 2), { mode: 0o600 });
  const cloudNote = cloudFiles.length ? '작업실 영상 ' + cloudFiles.length + '개는 이 폴더에 바이트가 없고 미디어 버킷에 있습니다(' + CLOUD_FILE + '에 버킷 · 객체 · generation · md5). deploy/backup-media.py hydrate가 그 객체를 받아 채웁니다. 버킷의 영상은 30일 안의 백업이 가리키지 않게 되면 지워지므로, 30일 넘게 둘 사본이면 먼저 채워 두세요.\n' : '';
  const mediaNote = cloudNote + (media === 'manifest' || effective === 'manifest' ? '작업실 영상 본문은 이 폴더에 없습니다. 회사 백업 버킷의 <이 폴더 이름>.media-<sha256> 객체(이 압축본의 곁 객체)에 있으니 deploy/backup-media.py hydrate로 company/studio-media를 채운 뒤에 비교·복원하세요.\n' : media === 'both' ? '작업실 영상 본문은 company/studio-media에 있고, 같은 내용이 회사 백업 버킷의 <이 폴더 이름>.media-<sha256> 곁 객체에도 있습니다.\n' : '');
  const retentionNote = media === 'copy' ? '' : RETENTION_FILE + '은 금고 사본을 고를 때만 쓰는 표시(전용 인물 파일의 sha256)라 복원에는 쓰지 않습니다.\n';
  await writeFile(join(target, 'RESTORE.txt'), '싱ㅋ 워크스페이스 백업\n' + mediaNote + retentionNote + '두 DB의 시점을 맞춘 최종 백업은 모든 writer가 중지된 상태에서 실행하세요. 실행 중의 순차 DB 백업은 하나의 동일 시점을 보장하지 않습니다.\n기존 데이터는 덮어쓰지 마세요. workspace-restore-acceptance.mjs로 별도 최신 기준 백업과 비교하고 새 위치에만 복구 후보를 만드세요.\n일반 복구는 company·messenger 형제 폴더이며, --cloud-volume 복구는 회사 DB와 키를 루트에, 메신저를 messenger 하위에 둡니다. 클라우드에서는 SYNK_COMPANY_DATA=/data, MESSENGER_DATA_DIR=/data/messenger를 설정하세요.\n복구 후보의 PREPARATION_INCOMPLETE 표시는 운영 검증 전에 제거하지 마세요. 이 도구는 서버 시작이나 예약 작업을 실행하지 않습니다.\n회사 계정 연결은 SYNK_ID_* 환경변수를 사용합니다. /etc/synk/company.env·Secret Manager 값·로컬 실행기 설정은 백업에 포함하지 않으므로 새 환경에 별도 이관하고 실제 콜백 주소를 검증하세요.\nDrive 파일 본문은 Google Drive에 있으며 이 백업에는 연결 설정과 파일 식별자가 포함됩니다. Drive에서 삭제된 파일은 이 백업만으로 복원할 수 없습니다.\n이 백업 폴더 자체는 암호화되어 있지 않습니다. 원래 DB 암호화 키와 Google 연결 자격증명이 포함되므로 관리자만 접근하게 하고 SSH 전송·암호화된 비공개 외부 저장소에 보관하세요. 원래 키를 바꾸지 마세요.\n', { mode: 0o600 });
  inWindow();
  await writeFile(join(target, 'COMPLETE'), 'ok\n', { mode: 0o600 });
  return target;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const option = process.argv[3], media = option === undefined ? 'copy' : /^--media=(both|manifest)$/.exec(option)?.[1];
    if (!process.argv[2] || process.argv.length > 4 || !media) throw new Error('사용법: node workspace-backup.mjs <백업 폴더> [--media=both|manifest]');
    console.log(await backupWorkspace({ destination: process.argv[2], media }));
  } catch (error) { console.error(error?.code === 'MEDIA_READ_WINDOW' ? 'WORKSPACE_BACKUP_FAILED: 백업이 시작한 지 6시간이 지나 멈췄습니다. 새로 다시 실행해 주세요.' : 'WORKSPACE_BACKUP_FAILED: 백업 원본·설정·별도 저장 위치를 확인해 주세요.'); process.exitCode = 2; }
}
