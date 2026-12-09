// SYNK Proof 글 파일 불러오기(.txt, .md)
// - 파일은 이 브라우저 안에서만 읽어 초안 메모리에 담는다. 서버로 보내거나 저장소에 쓰지 않는다.
// - 이름 끝(.txt, .md, .markdown)과 브라우저가 알려 준 형식을 함께 보고, 바이트를 직접 훑어 글 파일이 아니면 거절한다.
// - 글자 풀기: UTF-8(BOM 있어도 됨)을 엄격 모드로 먼저 읽고, UTF-16은 BOM이 있을 때만 읽는다.
//   UTF-8로 풀리지 않으면 한국어 옛 형식(EUC-KR, CP949)을 엄격 모드로 한 번 더 읽되, 한글 음절이 나올 때만 받는다.
// - 2만 자를 넘는 글은 앞 2만 자만 담고 잘렸다고 알린다(점검 상한과 같다).

import { normalizeDraft, MAX_DRAFT_CHARS } from './segments.mjs';

export const MAX_IMPORT_BYTES = 200 * 1024;
export const IMPORT_EXTENSIONS = Object.freeze(['.txt', '.md', '.markdown']);
/* 브라우저가 형식을 모를 때(빈 글, octet-stream)는 이름 끝과 바이트 검사로 가른다 */
const ALLOWED_TYPES = new Set(['', 'text/plain', 'text/markdown', 'text/x-markdown', 'application/octet-stream']);
export const IMPORT_ACCEPT = '.txt,.md,.markdown,text/plain,text/markdown';

export const IMPORT_ERROR = Object.freeze({
  MULTIPLE: 'MULTIPLE',
  UNSUPPORTED: 'UNSUPPORTED',
  TOO_LARGE: 'TOO_LARGE',
  NOT_TEXT: 'NOT_TEXT',
  EMPTY: 'EMPTY',
  READ_FAILED: 'READ_FAILED',
});

const fail = (code) => ({ ok: false, code });

/** 파일 이름 끝(소문자). 점이 없거나 너무 길면 빈 글 */
export function extensionOf(name) {
  const m = /\.[A-Za-z0-9]{1,10}$/.exec(String(name ?? ''));
  return m ? m[0].toLowerCase() : '';
}

/**
 * 읽기 전 검사: 이름 끝, 형식, 크기.
 * @param {{ name?:string, type?:string, size?:number }} file
 * @returns {{ ok:true, ext:string, markdown:boolean } | { ok:false, code:string }}
 */
export function checkImportFile(file) {
  if (!file || typeof file !== 'object') return fail(IMPORT_ERROR.UNSUPPORTED);
  const ext = extensionOf(file.name);
  if (!IMPORT_EXTENSIONS.includes(ext)) return fail(IMPORT_ERROR.UNSUPPORTED);
  const type = String(file.type ?? '').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_TYPES.has(type)) return fail(IMPORT_ERROR.UNSUPPORTED);
  const size = Number(file.size);
  if (!Number.isFinite(size) || size < 0) return fail(IMPORT_ERROR.READ_FAILED);
  if (size > MAX_IMPORT_BYTES) return fail(IMPORT_ERROR.TOO_LARGE);
  if (size === 0) return fail(IMPORT_ERROR.EMPTY);
  return { ok: true, ext, markdown: ext !== '.txt' };
}

/* 글이 아닌 파일의 머리 바이트(PDF, ZIP·DOCX, PNG, JPEG, GIF, RTF, 옛 오피스 문서, GZIP, WEBP의 RIFF) */
const MAGIC = Object.freeze([
  [0x25, 0x50, 0x44, 0x46],
  [0x50, 0x4b, 0x03, 0x04],
  [0x89, 0x50, 0x4e, 0x47],
  [0xff, 0xd8, 0xff],
  [0x47, 0x49, 0x46, 0x38],
  [0x7b, 0x5c, 0x72, 0x74, 0x66],
  [0xd0, 0xcf, 0x11, 0xe0],
  [0x1f, 0x8b],
  [0x52, 0x49, 0x46, 0x46],
]);

function strictDecode(label, bytes) {
  try {
    return new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f�]/g;
const HANGUL_RE = /[가-힣]/;

/**
 * 읽은 바이트를 초안 글로 푼다.
 * @param {Uint8Array|ArrayBuffer} input
 * @returns {{ ok:true, text:string, truncated:boolean, encoding:string } | { ok:false, code:string }}
 */
export function decodeImportBytes(input) {
  let bytes;
  if (input instanceof Uint8Array) bytes = input;
  else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  else return fail(IMPORT_ERROR.READ_FAILED);
  if (bytes.length > MAX_IMPORT_BYTES) return fail(IMPORT_ERROR.TOO_LARGE);
  if (!bytes.length) return fail(IMPORT_ERROR.EMPTY);
  if (MAGIC.some((sig) => sig.every((b, i) => bytes[i] === b))) return fail(IMPORT_ERROR.NOT_TEXT);

  let text = null;
  let encoding = '';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = strictDecode('utf-16le', bytes.subarray(2));
    encoding = 'utf-16le';
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = strictDecode('utf-16be', bytes.subarray(2));
    encoding = 'utf-16be';
  } else {
    // BOM 없는 글에 NUL 바이트가 있으면 글 파일이 아니다
    if (bytes.includes(0)) return fail(IMPORT_ERROR.NOT_TEXT);
    const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
    text = strictDecode('utf-8', body);
    encoding = 'utf-8';
    if (text === null) {
      const legacy = strictDecode('euc-kr', body);
      if (legacy !== null && HANGUL_RE.test(legacy)) {
        text = legacy;
        encoding = 'euc-kr';
      }
    }
  }
  if (text === null) return fail(IMPORT_ERROR.NOT_TEXT);
  // 제어 문자가 1% 넘게 섞였으면 글이 아닌 것으로 본다(탭, 줄바꿈은 뺀다)
  const controls = (text.match(CONTROL_RE) || []).length;
  if (controls > Math.max(2, text.length * 0.01)) return fail(IMPORT_ERROR.NOT_TEXT);
  const unified = text.replace(/\r\n?/g, '\n').replace(CONTROL_RE, '');
  if (!unified.trim()) return fail(IMPORT_ERROR.EMPTY);
  const truncated = unified.length > MAX_DRAFT_CHARS;
  return { ok: true, text: normalizeDraft(unified), truncated, encoding };
}

/**
 * 파일 하나를 읽어 초안 글로 푼다(브라우저 File 또는 같은 꼴의 객체). 여러 개면 거절한다.
 * @param {ArrayLike<{name:string,type:string,size:number,arrayBuffer:()=>Promise<ArrayBuffer>}>} files
 */
export async function readImportFiles(files) {
  const list = files ? Array.from(files) : [];
  if (!list.length) return fail(IMPORT_ERROR.EMPTY);
  if (list.length > 1) return fail(IMPORT_ERROR.MULTIPLE);
  const file = list[0];
  const pre = checkImportFile(file);
  if (!pre.ok) return pre;
  let buf;
  try {
    buf = await file.arrayBuffer();
  } catch {
    return fail(IMPORT_ERROR.READ_FAILED);
  }
  const decoded = decodeImportBytes(buf);
  if (!decoded.ok) return decoded;
  return { ...decoded, markdown: pre.markdown };
}
