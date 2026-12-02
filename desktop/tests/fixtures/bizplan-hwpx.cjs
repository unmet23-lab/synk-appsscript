'use strict';

const {crc32, escape, writeZip} = require('../../src/office-ooxml.cjs');
const paragraphNS = 'http://www.hancom.co.kr/hwpml/2011/paragraph';
const sectionNS = 'http://www.hancom.co.kr/hwpml/2011/section';
const opfNS = 'http://www.idpf.org/2007/opf/';
const section = body => '<hs:sec xmlns:hs="' + sectionNS + '" xmlns:hp="' + paragraphNS + '">' + body + '</hs:sec>';
const para = text => '<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
  '<hp:run charPrIDRef="0"><hp:t>' + escape(text) + '</hp:t></hp:run></hp:p>';
const container = '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>' +
  '<rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></rootfiles></container>';
function manifest(names) {
  return '<opf:package xmlns:opf="' + opfNS + '"><opf:manifest>' +
    names.map((n, i) => '<opf:item id="s' + i + '" href="' + n + '" media-type="application/xml"/>').join('') +
    '</opf:manifest><opf:spine>' + names.map((_, i) => '<opf:itemref idref="s' + i + '"/>').join('') + '</opf:spine></opf:package>';
}
function fromParts(parts) {
  const raw = Buffer.from('application/hwp+zip');
  const entries = [{name:'mimetype', raw, size:raw.length, compSize:raw.length, crc:crc32(raw), method:0, flags:0},
    ...Object.keys(parts).map(name => ({name, flags:0}))];
  return writeZip({entries}, new Map(Object.entries(parts)));
}
function makeParts(xml) {
  return {'META-INF/container.xml':container, 'Contents/content.hpf':manifest(['Contents/section0.xml']),
    'Contents/section0.xml':xml};
}
function makeHwpx(texts) { return fromParts(makeParts(section(texts.map(para).join('')))); }
module.exports = {makeHwpx, makeParts, fromParts, section, para, manifest, paragraphNS};
