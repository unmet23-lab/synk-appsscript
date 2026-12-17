'use strict';
// Only plain text leaves the disposable reader. Never open an Office application,
// resolve a relationship on disk, or run a formula, script or embedded document.
const office=require('./office-ooxml.cjs');
const types=new Map([
  ['application/msword','doc'],['application/vnd.ms-excel','xls'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document','docx'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','xlsx'],
  ['application/vnd.hancom.hwp','hwp'],['application/haansofthwp','hwp'],
  ['application/x-hwp','hwp'],['application/hwp','hwp'],['application/x-hwpx','hwpx'],
  ['application/haansofthwpx','hwpx'],['application/vnd.hancom.hwpx','hwpx'],
  ['application/hwp+zip','hwpx'],['application/hwpx','hwpx']
]);
function kindOf(mime,filename){
  const type=String(mime||'').split(';')[0].trim().toLowerCase();
  const expected=types.get(type);
  const ext=/\.([a-z0-9]+)$/i.exec(String(filename||''))?.[1].toLowerCase();
  if(expected)return !filename||ext===expected?expected:'';
  if(!['','application/octet-stream','binary/octet-stream','application/zip'].includes(type))return '';
  return ext&&/^(?:hwp|doc|xls)x?$/.test(ext)&&(!type.endsWith('/zip')||ext.endsWith('x'))?ext:'';
}
function check(test){if(!test)throw Error('Unsupported document');}
const xmlText=(zip,name)=>{
  const text=new TextDecoder('utf-8',{fatal:true}).decode(zip.read(name));
  check(!/<!DOCTYPE|<!ENTITY/i.test(text)&&office.wellFormed(text));
  return text;
};
function packageText(bytes,kind){
  check(bytes.readUInt32LE()===0x04034b50);
  const zip=office.readZip(bytes,{entries:480,entryBytes:4*1024*1024,totalBytes:12*1024*1024});
  const names=zip.names();
  const seen=new Set();
  for(const name of names){
    // Ignore the inert default Hancom entries. They are never opened or executed.
    if(kind==='hwpx'&&['Scripts/','Scripts/headerScripts','Scripts/sourceScripts'].includes(name))continue;
    // A saved external reference is metadata. No URL is ever followed.
    if(/(?:^|\/)externalLinks(?:\/|$)/i.test(name))check(kind==='xlsx'&&
      /^xl\/externalLinks\/(?:_rels\/(?:externalLink\d+\.xml\.rels)?|externalLink\d+\.xml)?$/i.test(name));
    check(name.length<=512&&!seen.has(name.toLowerCase())&&!/(?:^\/|\\|:|[\x00-\x1f]|(?:^|\/)\.{1,2}(?:\/|$)|(?:^|\/)(?:scripts|macros|activex|embeddings|vba[^/]*)\/?|\.(?:zip|jar|exe|doc[mx]|xls[mx]|hwp[x]?|js|vbs)$)/i.test(name));
    seen.add(name.toLowerCase());
    if(/\.(?:xml|rels|hpf)$/i.test(name)){
      const xml=xmlText(zip,name);
      check(!/<[^<>]*(?:macroEnabled|vbaProject)|<(?:(?:\w+):)?(?:oleObject|altChunk|encryption-data)\b/i.test(xml));
    }
  }
  if(kind==='docx'){
    check(zip.has('word/document.xml')&&!zip.has('xl/workbook.xml'));
    return office.docxDocument(bytes).paragraphs.map(p=>p.text).join('\n');
  }
  if(kind==='xlsx'){
    check(zip.has('xl/workbook.xml')&&!zip.has('word/document.xml'));
    return office.xlsxLines(bytes,{maxLines:600}).join('\n');
  }
  check(kind==='hwpx'&&(!zip.has('mimetype')||zip.text('mimetype').trim()==='application/hwp+zip'));
  const parts=names.filter(n=>/^Contents\/section\d+\.xml$/.test(n)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  check(parts.length>0&&parts.length<=64);
  const lines=[];
  let used=0;
  const append=s=>{lines.push(s);used+=s.length;};
  for(const [n,name] of parts.entries()){
    check(name==='Contents/section'+n+'.xml');
    const xml=zip.text(name);
    let start=-1;
    for(const t of office.tags(xml)){
      const local=t.name.split(':').at(-1);
      if(local==='t'&&!t.self){
        if(t.close&&start>=0){append(office.decode(xml.slice(start,t.start).replace(/<[^>]*>/g,' ')));start=-1;}
        else if(!t.close)start=t.end;
      }else if(t.close&&(local==='p'||local==='tr'||local==='tc'))append('\n');
      if(used>=8000||lines.length>=60000)return lines.join('');
    }
  }
  return lines.join('');
}
function parse(bytes,kind){
  check(Buffer.isBuffer(bytes)&&bytes.length>=8&&bytes.length<=4194304);
  let text;
  if(['doc','xls','hwp'].includes(kind)){
    check(bytes.subarray(0,8).toString('hex')==='d0cf11e0a1b11ae1');
    check(!/(?:_VBA_PROJECT|VBA|Macros|EncryptedPackage|EncryptionInfo)\x00/i.test(bytes.toString('utf16le')));
    text=kind==='hwp'?require('./office-bizplan-hwp.cjs').hwpDocument(bytes,{maxChars:150000}).paragraphs.map(p=>p.text).join('\n'):
      require('./office-mail-legacy.cjs').legacy(bytes,kind).text;
  }else text=packageText(bytes,kind);
  text=text.replace(/[\u0000-\u0008\u000b-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu,' ').trim();
  check(text);
  // Layout, non-text graphics and calculated cells always need confirmation.
  return {text:text.slice(0,8000),review:true};
}
module.exports={parse,kindOf};
