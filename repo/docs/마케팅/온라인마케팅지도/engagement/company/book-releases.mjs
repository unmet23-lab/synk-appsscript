import { createHash, randomUUID } from 'node:crypto';
import { linkSync, lstatSync } from 'node:fs';
import { mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';

export const MAX_RELEASE_BYTES = 20 * 1024 * 1024;
const SHA256 = /^[0-9a-f]{64}$/;
const FILES = ['pdf', 'kit'];
export const MAGIC = { pdf: Buffer.from('%PDF-'), kit: Buffer.from('PK\x03\x04') };
const korea = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
export const koreanDay = iso => korea.format(new Date(iso));

export function isCalendarDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const validRelease = (lang, version) => ['ko', 'en'].includes(lang) && typeof version === 'string' && /^\d{1,3}(\.\d{1,3}){1,2}$/.test(version);
export const validChanges = changes => Array.isArray(changes) && changes.length >= 1 && changes.length <= 8
  && changes.every(line => typeof line === 'string' && line.trim() && [...line].length <= 160);
const validHash = value => typeof value === 'string' && SHA256.test(value);

// 같은 날에는 판 번호를 마디별 숫자로 비교한다.
function newestFirst(a, b) {
  const date = (b.releasedOn || '').localeCompare(a.releasedOn || '');
  if (date) return date;
  const left = a.version.split('.').map(Number), right = b.version.split('.').map(Number);
  return right[0] - left[0] || right[1] - left[1] || (right[2] ?? -1) - (left[2] ?? -1);
}

function fileName({ lang, version }, kind) {
  if (lang === 'en') return kind === 'pdf' ? 'SYNK_Practical_AI_Vibe_Coding_Manual_v' + version + '_EN.pdf' : 'AI_Workspace_Kit_v' + version + '_EN.zip';
  return kind === 'pdf' ? 'SYNK_AI_Vibe_Coding_Manual_v' + version + '.pdf' : 'SYNK_AI_Workspace_Kit_v' + version + '.zip';
}

export function createBookReleases({ store, env, kind, fault }) {
  const directory = env?.SYNK_BOOK_FILES_DIR || join(store.directory, 'book-files');
  const notReady = () => fault(404, 'RELEASE_NOT_READY', '아직 파일을 받을 수 없어요.');
  const published = () => fault(409, 'RELEASE_PUBLISHED', '이미 공개한 판은 바꿀 수 없어요.');
  const invalid = () => fault(400, 'INVALID_INPUT', '판 정보와 파일을 확인해 주세요.');
  function releaseId(lang, version) {
    if (!validRelease(lang, version)) throw invalid();
    return lang + ':' + version;
  }
  function diskFile(file) {
    if (!validHash(file?.sha256)) throw notReady();
    const path = join(directory, file.sha256);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size || stat.size !== file.size) throw notReady();
    return path;
  }
  function draft(lang, version) {
    const id = releaseId(lang, version), row = store.get(kind, id);
    if (row && row.status !== 'draft') throw published();
    return row || { id, lang, version, status: 'draft', files: {} };
  }

  // 스트림이 여러 조각으로 나뉘어도 파일 앞부분만 모아 형식을 확인한다.
  async function receive(req, target, type, expected) {
    const hash = createHash('sha256'), magic = MAGIC[type];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      if (size + chunk.length > MAX_RELEASE_BYTES) throw fault(413, 'BODY_TOO_LARGE');
      if (size < magic.length) {
        const length = Math.min(magic.length - size, chunk.length);
        if (!magic.subarray(size, size + length).equals(chunk.subarray(0, length))) throw fault(400, 'RELEASE_FILE_INVALID');
      }
      size += chunk.length;
      hash.update(chunk);
      await target.writeFile(chunk);
    }
    if (size < magic.length) throw fault(400, 'RELEASE_FILE_INVALID');
    const sha256 = hash.digest('hex');
    if (sha256 !== expected) throw fault(400, 'RELEASE_HASH_MISMATCH');
    return { size, sha256 };
  }

  async function upload(lang, version, type, req, { authorize, onCommit }) {
    draft(lang, version);
    const expected = req.headers['x-content-sha256'];
    if (!FILES.includes(type) || !validHash(expected)) throw invalid();
    if (Number(req.headers['content-length']) > MAX_RELEASE_BYTES) throw fault(413, 'BODY_TOO_LARGE');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = join(directory, '.' + randomUUID() + '.tmp');
    const target = await open(temporary, 'wx', 0o600);
    try {
      let file;
      try { file = await receive(req, target, type, expected); }
      finally { await target.close(); }
      // 본문을 받는 동안 관리자 권한이나 초안 상태가 바뀌었을 수 있다.
      authorize();
      return store.transaction(() => {
        const row = draft(lang, version);
        const release = { ...row, files: { ...row.files, [type]: file } };
        store.put(kind, row.id, release);
        onCommit(row.id);
        // 완성된 파일만 한 번에 붙인다. 같은 해시의 파일을 덮어쓰지 않는다.
        try { linkSync(temporary, join(directory, file.sha256)); }
        catch (error) {
          if (error.code !== 'EEXIST') throw error;
          diskFile(file);
        }
        return release;
      });
    } finally { await unlink(temporary); }
  }

  function publish(lang, version, input, { now, onCommit }) {
    const id = releaseId(lang, version), { releasedOn, changes, files } = input;
    // 아직 오지 않은 날로 공개하면 기간이 남은 독자에게 미리 나가고 날짜도 틀린다
    if (Object.keys(input).length !== 3 || !isCalendarDay(releasedOn) || releasedOn > koreanDay(now) || !validChanges(changes) || !files || Object.keys(files).length !== 2
      || !FILES.every(type => validHash(files[type]))) throw invalid();
    return store.transaction(() => {
      const row = store.get(kind, id);
      if (!row) throw notReady();
      const sameFiles = FILES.every(type => row.files[type]?.sha256 === files[type]);
      if (row.status !== 'draft') {
        if (row.status === 'published' && sameFiles && row.releasedOn === releasedOn && JSON.stringify(row.changes) === JSON.stringify(changes)) {
          return { release: row, duplicate: true };
        }
        throw published();
      }
      if (!sameFiles) throw fault(409, 'RELEASE_HASH_MISMATCH');
      for (const type of FILES) diskFile(row.files[type]);
      const release = { ...row, status: 'published', releasedOn, changes, publishedAt: now };
      store.put(kind, id, release);
      onCommit(id);
      return { release, duplicate: false };
    });
  }

  function withdraw(lang, version, { now, onCommit }) {
    const id = releaseId(lang, version);
    return store.transaction(() => {
      const row = store.get(kind, id);
      if (!row) throw notReady();
      if (row.status === 'withdrawn') return { release: row, duplicate: true };
      if (row.status !== 'published') throw fault(409, 'RELEASE_NOT_PUBLISHED');
      const release = { ...row, status: 'withdrawn', withdrawnAt: now };
      store.put(kind, id, release);
      onCommit(id);
      return { release, duplicate: false };
    });
  }

  const list = () => store.all(kind).sort(newestFirst);
  function publicReleases(lang) {
    return store.all(kind).filter(row => row.lang === lang && row.status === 'published').sort(newestFirst);
  }
  function view(lang, until) {
    const rows = publicReleases(lang), end = koreanDay(until);
    const allowed = rows.filter(row => row.releasedOn <= end), current = allowed[0];
    return {
      current: current ? { version: current.version, releasedOn: current.releasedOn, files: {
        pdf: { size: current.files.pdf.size }, kit: { size: current.files.kit.size },
      } } : null,
      releases: allowed.map(({ version, releasedOn, changes }) => ({ version, releasedOn, changes })),
      newest: rows[0]?.version || null,
    };
  }
  // 링크 발급 뒤 새 판이 나와도 서명한 판만 보낸다. 기간이 끝나도 마지막 판은 다시 받을 수 있다.
  function file(lang, until, type, id) {
    const end = koreanDay(until);
    const row = id ? store.get(kind, id) : publicReleases(lang).find(item => item.releasedOn <= end);
    if (!row || row.status !== 'published' || row.lang !== lang || row.releasedOn > end || !validRelease(lang, row.version)) throw notReady();
    const path = diskFile(row.files[type]);
    return { id: row.id, path, fileName: fileName(row, type), size: row.files[type].size, releaseVersion: row.version };
  }
  return { list, upload, publish, withdraw, view, file };
}
