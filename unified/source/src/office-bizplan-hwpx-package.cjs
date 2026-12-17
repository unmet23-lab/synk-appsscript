'use strict';

const {readZip} = require('./office-ooxml.cjs');
const {SaxesParser} = require('./vendor/hwpx-saxes.cjs');

const zipLimits = {entries: 2048, entryBytes: 24 * 1024 * 1024, totalBytes: 48 * 1024 * 1024};
const invalid = (code = 'HWPX_INVALID') => Object.assign(new Error(code), {code});

function safePath(name, directory = false) {
  const path = directory && name.endsWith('/') ? name.slice(0, -1) : name;
  if (!path || /[\\:\u0000-\u001f]/u.test(path) ||
      path.split('/').some(part => !part || /[ .]$/.test(part) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw invalid('HWPX_UNSAFE');
  return path;
}

function checkExtra(extra) {
  let pos = 0;
  while (pos < extra.length) {
    if (pos + 4 > extra.length) throw invalid();
    const id = extra.readUInt16LE(pos), size = extra.readUInt16LE(pos + 2);
    pos += 4;
    if (pos + size > extra.length) throw invalid();
    // Alternate extraction paths (Unicode Path and ASi Unix/link) could be
    // interpreted differently by the HWPX application that opens this copy.
    if ([0x7075, 0x756e].includes(id)) throw invalid('HWPX_UNSAFE');
    pos += size;
  }
}

// readZip validates the actual inflated size and CRC. Check the local names too:
// consumers may choose either directory when opening the exported archive.
function openZip(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 22) throw invalid();
  if (bytes.length > 10 * 1024 * 1024) throw invalid('TOO_BIG');
  let end = bytes.length - 22;
  const minimum = Math.max(0, end - 65535);
  while (end >= minimum && (bytes.readUInt32LE(end) !== 0x06054b50 ||
      end + 22 + bytes.readUInt16LE(end + 20) !== bytes.length)) end--;
  if (end < minimum) throw invalid();
  const count = bytes.readUInt16LE(end + 10), directory = bytes.readUInt32LE(end + 16);
  if (bytes.readUInt16LE(end + 8) !== count || directory + bytes.readUInt32LE(end + 12) !== end) throw invalid();
  let zip;
  try { zip = readZip(bytes, zipLimits); } catch (err) {
    if (err.code === 'ZIP_TOO_BIG') throw invalid('HWPX_UNSAFE');
    if (err.code === 'ZIP_ENCRYPTED') throw invalid('HWPX_ENCRYPTED');
    throw invalid();
  }
  const names = new Set(), ranges = [];
  let pos = directory;
  for (const entry of zip.entries) {
    const local = bytes.readUInt32LE(pos + 42);
    const localFlags = bytes.readUInt16LE(local + 6), localMethod = bytes.readUInt16LE(local + 8);
    if ((localFlags | entry.flags) & 0x2041) throw invalid('HWPX_ENCRYPTED');
    const rawName = bytes.subarray(local + 30, local + 30 + bytes.readUInt16LE(local + 26));
    if (localFlags !== entry.flags || localMethod !== entry.method || !rawName.equals(entry.nameRaw) ||
        bytes.readUInt16LE(pos + 34) !== 0) throw invalid();
    if (!(entry.flags & 8) && (bytes.readUInt32LE(local + 14) !== entry.crc ||
        bytes.readUInt32LE(local + 18) !== entry.compSize || bytes.readUInt32LE(local + 22) !== entry.size)) throw invalid();
    if (entry.flags & 0x800) new TextDecoder('utf-8', {fatal: true}).decode(rawName);
    checkExtra(entry.extraRaw);
    const localExtra = local + 30 + rawName.length;
    checkExtra(bytes.subarray(localExtra, localExtra + bytes.readUInt16LE(local + 28)));
    const name = safePath(entry.name, true);
    if (/%[a-f\d]{2}/i.test(name)) safePath(decodeURIComponent(name), true);
    const key = name.normalize('NFC').toLowerCase();
    if (names.has(key) || (entry.external >>> 16 & 0xf000) === 0xa000) throw invalid('HWPX_UNSAFE');
    names.add(key);
    ranges.push([local, local + 30 + rawName.length + bytes.readUInt16LE(local + 28) + entry.compSize]);
    pos += 46 + entry.nameRaw.length + entry.extraRaw.length + bytes.readUInt16LE(pos + 32);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  if (zip.entries.length !== count || pos !== end ||
      ranges.some(([start, stop], i) => stop > directory || (i && start < ranges[i-1][1]))) throw invalid();
  return zip;
}

function xmlPart(bytes) {
  if (bytes.length > 8 * 1024 * 1024) throw invalid('HWPX_UNSAFE');
  const marker = bytes.subarray(0, 2).toString('hex');
  const encoding = ({fffe: 'utf-16le', feff: 'utf-16be', '3c00': 'utf-16le', '003c': 'utf-16be'})[marker] || 'utf-8';
  const xml = new TextDecoder(encoding, {fatal: true}).decode(bytes);
  const declared = /^<\?xml\s+[^?]*\bencoding\s*=\s*["']([^"']+)["']/i.exec(xml)?.[1].toLowerCase();
  if (declared && declared !== encoding && !(declared === 'utf-16' && encoding.startsWith('utf-16'))) throw invalid();
  const bom = encoding === 'utf-8' && bytes.subarray(0, 3).equals(Buffer.from([0xef,0xbb,0xbf])) ? bytes.subarray(0, 3) :
    ['fffe', 'feff'].includes(marker) ? bytes.subarray(0, 2) : Buffer.alloc(0);
  return {xml, encode(updated) {
    const data = Buffer.from(updated, encoding === 'utf-8' ? 'utf8' : 'utf16le');
    return Buffer.concat([bom, encoding === 'utf-16be' ? data.swap16() : data]);
  }};
}

// Offsets refer to the original JS string. Only materialize selected XML parts;
// styles, pictures and unknown package XML are still checked before export.
function parseXml(xml, budget, keep) {
  const parser = new SaxesParser({xmlns: true, defaultXMLVersion: '1.0', forceXMLVersion: true});
  const stack = [];
  let root, depth = 0;
  parser.on('doctype', () => { throw invalid('HWPX_UNSAFE'); });
  parser.on('error', () => { throw invalid(); });
  parser.on('opentag', tag => {
    if (++depth > 96 || ++budget.elements > 200000 || Object.keys(tag.attributes).length > 256) throw invalid('HWPX_UNSAFE');
    if (tag.local === 'encryption-data' && tag.uri.includes('opendocument:xmlns:manifest')) throw invalid('HWPX_ENCRYPTED');
    if (tag.local === 'EncryptedData' && tag.uri === 'http://www.w3.org/2001/04/xmlenc#') throw invalid('HWPX_ENCRYPTED');
    if (tag.local === 'Signature' && tag.uri === 'http://www.w3.org/2000/09/xmldsig#') budget.signed = true;
    if (!keep) return;
    const attrs = Object.create(null);
    for (const a of Object.values(tag.attributes)) if (!a.prefix) attrs[a.local] = a.value;
    const node = {local: tag.local, uri: tag.uri, name: tag.name, attrs, children: [],
      start: xml.lastIndexOf('<', parser.position - 1), openEnd: parser.position, self: tag.isSelfClosing};
    if (stack.length) stack.at(-1).children.push(node);
    else root = node;
    stack.push(node);
  });
  parser.on('closetag', () => {
    depth--;
    if (!keep) return;
    const node = stack.pop();
    node.end = parser.position;
    node.closeStart = node.self ? node.end : xml.lastIndexOf('<', node.end - 1);
  });
  parser.write(xml).close();
  return root;
}

module.exports = {openZip, xmlPart, parseXml, safePath, invalid};
