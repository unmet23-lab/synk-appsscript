'use strict';

const {createHash} = require('node:crypto');
const {createInflate} = require('node:zlib');
const {Readable} = require('node:stream');
const path = require('node:path').posix;
const {writeZip, readZip, crc32, wellFormed, docxDocument, tags, attr} = require('./office-ooxml.cjs');
const {imageDimensions, isValidWebp} = require('./solio-design-images.cjs');
const {readBankWorkbook} = require('./card-statement-xlsx.cjs');
const {hwpxDocument} = require('./office-bizplan-hwpx.cjs');
const {hwpDocument} = require('./office-bizplan-hwp.cjs');

const hash = value => createHash('sha256').update(value).digest('hex');
const key = value => (value || '').normalize('NFKC').toUpperCase();
const ext = value => path.extname(value).toLowerCase().replace(/^\.jpeg$/, '.jpg');
const utf8 = new TextDecoder('utf-8', {fatal:true});
const fail = () => { throw new Error('PACK_INVALID'); };

// 압축을 푸는 PC에서도 같은 이름으로 겹치거나 폴더 밖으로 나갈 수 없게 한다.
function safe(name) {
  return !!name && name.length <= 220 && name.split('/').every(part => {
    const s = key(part);
    return !!s && !/^[.\s]|[.\s]$|[<>:"/\\|?*\p{Cc}\p{Cf}]|^(?:CON|PRN|AUX|NUL|COM\d|LPT\d)(?:\.|$)/u.test(s);
  });
}

function indexFiles(files) {
  const byName = Map.groupBy(files, file => key(file.name));
  const hashes = new Map();
  return name => {
    if (!safe(name)) return {error:'파일 경로를 확인해 주세요.'};
    const matches = byName.get(key(name)) || [];
    if (matches.length > 1) return {error:'이름이 겹치는 파일이 있습니다.'};
    const file = matches[0];
    if (!file || file.name.normalize('NFC') !== name.normalize('NFC')) return {error:'파일을 찾지 못했습니다.'};
    if (!Buffer.isBuffer(file.bytes) || !file.bytes.length) return {error:'파일이 비어 있습니다.'};
    if (!hashes.has(file)) hashes.set(file, hash(file.bytes));
    return {name, bytes:file.bytes, digest:hashes.get(file)};
  };
}

// 미디어를 동기 재압축하지 않는다. 승인한 바이트와 ZIP을 다시 열어 읽은 바이트 모두 검사한다.
function archive(entries) {
  const names = new Set(entries.map(e => key(e.name)));
  if (names.size !== entries.length || !entries.length || entries.length >= 65535) fail();
  const date = new Date();
  const records = entries.map(({name, bytes, digest}) => {
    if (!safe(name) || hash(bytes) !== digest) fail();
    for (let dir = path.dirname(name); dir !== '.'; dir = path.dirname(dir)) if (names.has(key(dir))) fail();
    return {name, raw:bytes, method:0, size:bytes.length, compSize:bytes.length, crc:crc32(bytes),
      date:((date.getFullYear()-1980)<<9) | ((date.getMonth()+1)<<5) | date.getDate(),
      time:(date.getHours()<<11) | (date.getMinutes()<<5) | (date.getSeconds()>>1)};
  });
  const zip = writeZip({entries:records}, new Map());
  const opened = readZip(zip, {entries:entries.length, entryBytes:128*1024**2, totalBytes:256*1024**2});
  for (const entry of entries) if (!opened.read(entry.name).equals(entry.bytes)) fail();
  return zip;
}

// 휴대폰은 EOI 다음에 촬영 정보나 모션 포토를 덧붙인다. 메타데이터 안의 미리보기 EOI는 건너뛴다.
function checkJpeg(bytes) {
  let scanning=false, pixels=false;
  for (let p=2; p<bytes.length;) {
    if (scanning) {
      const next = bytes.indexOf(0xff,p);
      if (next<0) fail();
      pixels ||= next>p;
      p=next;
    }
    if (bytes[p++]!==0xff) fail();
    while (bytes[p]===0xff) p++;
    const marker = bytes[p++];
    if (scanning && (marker===0 || marker>=0xd0 && marker<=0xd7)) {
      pixels ||= marker===0;
      continue;
    }
    if (marker===0xd9 && pixels) return;
    if (!marker || marker===0xd8 || marker===0xd9) fail();
    const length = bytes.readUInt16BE(p);
    scanning = marker===0xda;
    if (length < (scanning?8:2) || p+length>bytes.length) fail();
    p+=length;
  }
  fail();
}

// 화소 형식과 Adam7 패스별 폭으로 필요한 행 바이트만 허용한다. 해제한 데이터는 쌓지 않는다.
async function checkPngData(bytes, {width,height}, chunks, signal) {
  const depth=bytes[24], type=bytes[25], channels=[1,0,3,1,2,0,4][type];
  if (bytes.readUInt32BE(8)!==13 || !channels || ![1,2,4,8,16].includes(depth) ||
      (depth<8 && type!==0 && type!==3) || (type===3 && depth===16) || bytes[26] || bytes[27] || bytes[28]>1) fail();
  const passes = bytes[28] ? [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]] : [[0,0,1,1]];
  let remaining=0;
  for (const [x,y,dx,dy] of passes) {
    if (x>=width || y>=height) continue;
    const row = Math.ceil(Math.ceil((width-x)/dx)*depth*channels/8)+1;
    remaining += row * Math.ceil((height-y)/dy);
  }
  const stream = Readable.from(chunks).pipe(createInflate({chunkSize:65536,signal}));
  for await (const block of stream) {
    remaining -= block.length;
    if (remaining<0) fail();
  }
  if (remaining) fail();
}

function checkImage(bytes, type, signal) {
  const size = imageDimensions(bytes);
  if (!size?.width || !size.height || size.width * size.height > 100000000) fail();
  if (type === '.jpg') {
    if (size.mime !== 'image/jpeg') fail();
    checkJpeg(bytes);
  } else if (type === '.webp') {
    if (!isValidWebp(bytes) || bytes.readUInt32LE(4) + 8 !== bytes.length) fail();
  } else {
    if (bytes.toString('hex',0,8) !== '89504e470d0a1a0a') fail();
    const chunks = [];
    for (let p=8; p<bytes.length;) {
      const end = p + 8 + bytes.readUInt32BE(p), kind = bytes.toString('latin1',p+4,p+8);
      if (end+4 > bytes.length || crc32(bytes.subarray(p+4,end)) !== bytes.readUInt32BE(end)) fail();
      if (kind === 'IDAT') chunks.push(bytes.subarray(p+8,end));
      if (kind === 'IEND') {
        if (end !== p+8 || end+4 !== bytes.length || !chunks.length) fail();
        return checkPngData(bytes,size,chunks,signal);
      }
      p = end+4;
    }
    fail();
  }
}

function checkMovie(bytes) {
  const parts = new Set();
  for (let p=0; p<bytes.length;) {
    const type = bytes.toString('latin1',p+4,p+8), size = bytes.readUInt32BE(p);
    const length = size === 1 ? Number(bytes.readBigUInt64BE(p+8)) : size || bytes.length-p;
    if (length < (size === 1 ? 16 : 8) || p+length > bytes.length) fail();
    if (type === 'moov' && !bytes.subarray(p+8,p+length).includes('trak')) fail();
    if (length > 8) parts.add(type);
    p += length;
  }
  if (!parts.has('ftyp') || !parts.has('moov') || !parts.has('mdat')) fail();
}

function checkPdf(bytes) {
  const end = bytes.lastIndexOf('startxref');
  if (end<0 || end<bytes.length-2048 || !/^%PDF-\d\.\d/.test(bytes.toString('latin1',0,8))) fail();
  const tail = /^startxref\s+(\d+)\s+%%EOF([\s\S]*)$/.exec(bytes.toString('latin1',end));
  if (!tail || /\d+\s+\d+\s+obj\b|\bxref\b/.test(tail[2])) fail();
  const at = Number(tail[1]);
  const head = bytes.toString('latin1',at,Math.min(at+64,end));
  if (!/^(?:xref\s|\d+\s+\d+\s+obj\b)/.test(head)) fail();
  const table = head.startsWith('xref');
  // 선형화 PDF의 startxref는 파일 앞쪽 표를 가리킨다. 저장을 거듭한 PDF는 가장 최근 표를 가리킨다.
  const start = table ? bytes.indexOf('trailer',at) : at;
  if (start<at || start>=end) fail();
  const trailer = bytes.toString('latin1',start,Math.min(end,start+65536)).split(/\b(?:stream|startxref)\b/,1)[0];
  if (!/\/(?:Root|Prev)\s+\d+/.test(trailer) || !/\/Size\s+\d+/.test(trailer) ||
      (!table && !/\/Type\s*\/XRef\b/.test(trailer))) fail();
}

// Office는 본문만 열려도 그림 등의 구성 파일이 잘렸거나 연결 대상이 없을 수 있다.
function officeText(bytes, type) {
  const zip = readZip(bytes);
  const main = type === '.xlsx' ? 'xl/workbook.xml' : 'word/document.xml';
  if (!zip.has(main) || !zip.text('[Content_Types].xml').includes('/' + main) ||
      !zip.text('_rels/.rels').includes(main)) fail();
  for (const name of zip.names()) {
    const data = zip.read(name);
    if (!/\.(xml|rels)$/i.test(name)) continue;
    const xml = utf8.decode(data);
    if (!wellFormed(xml) || (name==='[Content_Types].xml' && /macroEnabled|vbaProject/i.test(xml))) fail();
    if (!name.endsWith('.rels')) continue;
    for (const t of tags(xml)) {
      if (t.close || !/(?:^|:)Relationship$/.test(t.name)) continue;
      const target = attr(t.attrs,'Target');
      if (!target) fail();
      const link = /\/hyperlink$/.test(attr(t.attrs,'Type'));
      if (link && target.startsWith('#')) continue;
      if (attr(t.attrs,'TargetMode') === 'External') {
        if (!link || !/^(?:https?:|mailto:|tel:)/i.test(target)) fail();
      } else {
        const base = path.dirname(path.dirname(name));
        const dest = path.resolve('/', base, decodeURIComponent(target.split('#')[0])).slice(1);
        if (!zip.has(dest)) fail();
      }
    }
  }
  if (type === '.xlsx') return readBankWorkbook(bytes).flat(2).join('\n');
  const doc = docxDocument(bytes);
  if (!/<w:document\b/.test(doc.xml) || !/<w:body\b/.test(doc.xml)) fail();
  return [...doc.paragraphs.map(p=>p.text), ...doc.guides].join('\n');
}

// 증빙은 표에 입력한 정보를 대조한다. 이미지나 스캔의 거래 내역을 읽었다고 간주하지 않는다.
async function inspect(file, receipt=false, signal) {
  const {bytes, name} = file, type = ext(name);
  try {
    let text = '';
    if (['.png','.jpg','.webp'].includes(type)) await checkImage(bytes,type,signal);
    else if (type === '.pdf') checkPdf(bytes);
    else if (type === '.txt' || (!receipt && ['.md','.json'].includes(type))) {
      if (bytes.length > 8*1024**2) return {error:'글 파일은 8MB까지 검사합니다. 나누어 저장하거나 직접 확인해 주세요.'};
      text = utf8.decode(bytes);
      if (!text.trim() || /[\0\ufffd]/.test(text)) fail();
      if (type === '.json') JSON.parse(text);
    } else if (!receipt && ['.mp4','.mov'].includes(type)) checkMovie(bytes);
    else if (!receipt && ['.docx','.xlsx'].includes(type)) text = officeText(bytes,type);
    else if (!receipt && ['.hwp','.hwpx'].includes(type)) {
      const doc = type === '.hwp' ? hwpDocument(bytes) : hwpxDocument(bytes);
      text = doc.paragraphs.map(p=>p.text).join('\n');
    } else return {error:'검사할 수 없는 형식입니다. 지원하는 형식으로 저장하거나 직접 확인해 주세요.'};
    return {text};
  } catch {
    return {error:'파일이 손상됐거나 읽을 수 없습니다. 원본에서 다시 저장해 주세요.'};
  }
}

module.exports = {hash, key, safe, ext, indexFiles, archive, inspect};
