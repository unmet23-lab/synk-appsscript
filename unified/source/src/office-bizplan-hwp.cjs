'use strict';

// HWP 5 FileHeader and BodyText, Hancom file format 5.0 §§3.2 and 4.3.
// Only directory, allocation and selected document streams are read (MS-CFB §§2.2–2.6).
const {inflateRawSync}=require('node:zlib');
const {crc32}=require('./office-ooxml.cjs');

const FREE=0xffffffff, END=0xfffffffe, FAT=0xfffffffd, DIFAT=0xfffffffc;
const SIGNATURE=Buffer.from('d0cf11e0a1b11ae1','hex');
const UTF16=new TextDecoder('utf-16le',{fatal:true,ignoreBOM:true});
const PARA=66,TEXT=67,CTRL=71;
// Printable controls that can own paragraph lists, in stored byte order.
const visibleControls=new Set([' lbt',' osg','daeh','toof','  nf','  ne','dces']);
const BYTE_LIMIT=10*1024*1024, EXPANDED_LIMIT=32*1024*1024;
const invalid=(code='HWP_INVALID')=>{throw Object.assign(new Error(code),{code});};
function decodeUtf16(bytes){
  try{return UTF16.decode(bytes);}catch{invalid('HWP_ENCODING');}
}

function compound(buf){
  if(buf.length<512||!buf.subarray(0,8).equals(SIGNATURE))invalid();
  const major=buf.readUInt16LE(26),shift=buf.readUInt16LE(30);
  if(!(major===3&&shift===9||major===4&&shift===12)||buf.readUInt16LE(28)!==0xfffe||
    buf.readUInt16LE(32)!==6||buf.readUInt32LE(56)!==4096)invalid();
  const size=2**shift, count=buf.length/size-1, words=size/4;
  if(!Number.isInteger(count)||count<1)invalid();
  const claimed=new Set();
  function claim(id){
    if(id>=count||claimed.has(id))invalid();
    claimed.add(id);
  }
  const sector=id=>buf.subarray((id+1)*size,(id+2)*size);
  const fatCount=buf.readUInt32LE(44),difatCount=buf.readUInt32LE(72);
  if(fatCount<Math.ceil(count/words)||fatCount>count||difatCount>count)invalid();
  const fatIds=[],difatIds=[];
  function collect(bytes,start,end){
    for(let at=start;at<end;at+=4){
      const id=bytes.readUInt32LE(at);
      if(id===FREE)continue;
      if(fatIds.length>=fatCount)invalid();
      claim(id);
      fatIds.push(id);
    }
  }
  collect(buf,76,512);
  let next=buf.readUInt32LE(68);
  for(let i=0;i<difatCount;i++){
    claim(next);
    difatIds.push(next);
    const d=sector(next);
    collect(d,0,size-4);
    next=d.readUInt32LE(size-4);
  }
  if(next!==END||fatIds.length!==fatCount)invalid();
  const fat=id=>sector(fatIds[Math.floor(id/words)]).readUInt32LE((id%words)*4);
  for(const id of fatIds)if(fat(id)!==FAT)invalid();
  for(const id of difatIds)if(fat(id)!==DIFAT)invalid();

  // claim is shared by all selected streams: a repeated sector, even in a
  // different chain, is rejected before any concatenation or decompression.
  function regular(first,expectedSectors){
    const blocks=[];
    for(let id=first;id!==END;id=fat(id)){
      if(expectedSectors!==undefined&&blocks.length>=expectedSectors)invalid();
      claim(id);
      blocks.push(sector(id));
    }
    if(expectedSectors!==undefined&&blocks.length!==expectedSectors)invalid();
    return Buffer.concat(blocks);
  }
  const dirCount=buf.readUInt32LE(40);
  if(major===3&&dirCount!==0)invalid();
  const dir=regular(buf.readUInt32LE(48),major===4?dirCount:undefined);
  const directorySeen=new Set();
  function entry(id){
    if(id>=dir.length/128||directorySeen.has(id))invalid();
    directorySeen.add(id);
    const at=id*128,len=dir.readUInt16LE(at+64),type=dir[at+66];
    if(len<2||len>64||len%2||dir.readUInt16LE(at+len-2)!==0||![1,2,5].includes(type))invalid();
    const name=decodeUtf16(dir.subarray(at,at+len-2)).toLowerCase();
    if(!name||/[\0/\\:!]/.test(name))invalid();
    const streamSize=dir.readUInt32LE(at+120);
    // Some older CFB v3 writers leave the unused high DWORD uninitialized.
    if(type!==1&&((major===4&&dir.readUInt32LE(at+124)!==0)||streamSize>buf.length))invalid();
    return {name,type,size:streamSize,start:dir.readUInt32LE(at+116),left:dir.readUInt32LE(at+68),
      right:dir.readUInt32LE(at+72),child:dir.readUInt32LE(at+76)};
  }
  function children(parent){
    const found=new Map(),pending=[parent.child];
    while(pending.length){
      const id=pending.pop();
      if(id===FREE)continue;
      const e=entry(id);
      if(e.type===5||found.has(e.name)||(e.type===2&&e.child!==FREE))invalid();
      found.set(e.name,e);
      pending.push(e.left,e.right);
    }
    return found;
  }
  const root=entry(0);
  if(root.type!==5||root.name!=='root entry'||root.left!==FREE||root.right!==FREE)invalid();
  const rootEntries=children(root);
  const miniFat=regular(buf.readUInt32LE(60),buf.readUInt32LE(64));
  const miniStream=regular(root.start,Math.ceil(root.size/size)).subarray(0,root.size);
  const miniClaimed=new Set();
  function stream(e){
    if(!e||e.type!==2)invalid();
    if(e.size>=4096)return regular(e.start,Math.ceil(e.size/size)).subarray(0,e.size);
    const blocks=[];
    let id=e.start;
    for(let at=0;at<e.size;at+=64){
      if((id+1)*4>miniFat.length||(id+1)*64>miniStream.length||miniClaimed.has(id))invalid();
      miniClaimed.add(id);
      blocks.push(miniStream.subarray(id*64,(id+1)*64));
      id=miniFat.readUInt32LE(id*4);
    }
    if(id!==END)invalid();
    return Buffer.concat(blocks,e.size);
  }
  return {rootEntries,children,stream};
}

function* records(raw,budget){
  for(let at=0;at<raw.length;){
    if(at+4>raw.length||++budget.records>200000)invalid();
    const h=raw.readUInt32LE(at),tag=h&1023,level=h>>>10&1023;
    at+=4;
    let size=h>>>20;
    if(size===4095){
      if(at+4>raw.length)invalid();
      size=raw.readUInt32LE(at);
      at+=4;
    }
    if(level>64||at+size>raw.length)invalid();
    yield {tag,level,data:raw.subarray(at,at+size)};
    at+=size;
  }
}
function sectionTree(raw,budget){
  const root={children:[]},stack=[root];
  for(const {tag,level,data} of records(raw,budget)){
    if(level>=stack.length)invalid();
    const node={tag,data,children:[]};
    stack.length=level+1;
    if(tag===TEXT&&(stack[level].tag!==PARA||data.length%2))invalid(data.length%2?'HWP_ENCODING':'HWP_INVALID');
    if(tag===PARA&&data.length<22||tag===CTRL&&data.length<4)invalid();
    stack[level].children.push(node);
    stack.push(node);
  }
  if(!root.children.some(n=>n.tag===PARA))invalid();
  return root;
}

// Run data is UTF-16LE. Inline and extended controls occupy eight code units,
// including an opaque 12-byte payload that must never be decoded as text.
function readRuns(bytes,onText,onControl){
  let start=0;
  for(let at=0;at<bytes.length;){
    const code=bytes.readUInt16LE(at);
    if(code>=32){at+=2;continue;}
    if(at>start)onText(decodeUtf16(bytes.subarray(start,at)));
    const wide=code>0&&code<24&&code!==10&&code!==13;
    if(wide){
      if(at+16>bytes.length||bytes.readUInt16LE(at+14)!==code)invalid();
      if(code===9)onText('\t');
      else onControl(bytes.readUInt32LE(at+2));
      at+=16;
    }else{
      if(code===10)onText('\n');
      if(code===24)onText('-');
      if(code===30||code===31)onText(' ');
      at+=2;
    }
    start=at;
  }
  if(start<bytes.length)onText(decodeUtf16(bytes.subarray(start)));
}

function readSection(raw,budget,paragraphs){
  function visit(node,inTable){
    if(node.tag!==PARA){
      const table=inTable||(node.tag===CTRL&&node.data.toString('latin1',0,4)===' lbt');
      for(const child of node.children)visit(child,table);
      return;
    }
    // The payload embeds a control id at its text position. Its child records
    // are serialized later, so walking record order alone moves inline tables.
    const byId=new Map(),rendered=new Set();
    for(const child of node.children){
      if(child.tag!==CTRL)continue;
      const id=child.data.readUInt32LE(0);
      if(!byId.has(id))byId.set(id,{nodes:[],next:0});
      byId.get(id).nodes.push(child);
    }
    let parts=[],emitted=false;
    function append(value){
      budget.chars+=value.length;
      if(budget.chars>budget.maxChars)invalid('PLAN_TOO_LONG');
      parts.push(value);
    }
    function flush(){
      if(!parts.length)return;
      paragraphs.push({text:parts.join(''),inTable,level:null,toc:false});
      parts=[];
      emitted=true;
    }
    function renderControl(control){
      // Only controls containing other paragraphs interrupt the visible text.
      if(!control.containsParagraph||!visibleControls.has(control.data.toString('latin1',0,4)))return;
      flush();
      visit(control,inTable);
      emitted=true;
    }
    const runs=node.children.filter(child=>child.tag===TEXT),textRecord=runs[0];
    const units=node.data.readUInt32LE(0)&0x7fffffff;
    // A single paragraph-break may be implicit when the TEXT record is absent.
    if(runs.length>1||(textRecord?units!==textRecord.data.length/2:units>1))invalid();
    if(textRecord){
      readRuns(textRecord.data,append,id=>{
        const group=byId.get(id);
        if(!group||group.next===group.nodes.length)return;
        const child=group.nodes[group.next++];
        rendered.add(child);
        renderControl(child);
      });
    }
    flush();
    for(const child of node.children)if(child.tag===CTRL&&!rendered.has(child))renderControl(child);
    if(!emitted)paragraphs.push({text:'',inTable,level:null,toc:false});
  }
  const root=sectionTree(raw,budget);
  function mark(node){
    let contains=false;
    for(const child of node.children)if(mark(child))contains=true;
    node.containsParagraph=contains;
    return contains||node.tag===PARA;
  }
  mark(root);
  // Later sections may carry detached memo records alongside the body paragraphs.
  for(const node of root.children)if(node.tag===PARA)visit(node,false);
}

function hwpDocument(buf,{maxChars=200000}={}){
  if(!Buffer.isBuffer(buf))invalid();
  if(buf.length>BYTE_LIMIT)invalid('TOO_BIG');
  const file=compound(buf),entries=file.rootEntries;
  const head=file.stream(entries.get('fileheader'));
  if(head.length!==256||head.toString('latin1',0,32)!=='HWP Document File'.padEnd(32,'\0')||head[35]!==5)invalid();
  const flags=head.readUInt32LE(36);
  // Password, DRM, certificate encryption/DRM, or protected personal data.
  if(flags&(2|16|256|1024|8192))invalid('HWP_ENCRYPTED');
  if(flags&4||entries.has('viewtext'))invalid('HWP_DISTRIBUTION');
  const body=entries.get('bodytext');
  if(!body||body.type!==1)invalid();
  const sections=file.children(body);
  const budget={remaining:EXPANDED_LIMIT,chars:0,maxChars,records:0};
  function unpack(entry){
    const packed=file.stream(entry);
    if(budget.remaining<=0)invalid();
    let raw=packed;
    if(flags&1){
      let result;
      try{result=inflateRawSync(packed,{maxOutputLength:budget.remaining,info:true});}catch{invalid();}
      raw=result.buffer;
      // Hancom writers can append the gzip trailer to the raw DEFLATE stream.
      const trailer=packed.subarray(result.engine.bytesWritten);
      if(trailer.length&&(trailer.length!==8||trailer.readUInt32LE(0)!==crc32(raw)||trailer.readUInt32LE(4)!==raw.length))invalid();
    }
    budget.remaining-=raw.length;
    if(budget.remaining<0)invalid();
    return raw;
  }
  let count=0,previous=-1;
  for(const rec of records(unpack(entries.get('docinfo')),budget)){
    if(previous===-1){
      if(rec.tag!==16||rec.level!==0||rec.data.length<26)invalid();
      count=rec.data.readUInt16LE(0);
    }
    if(rec.level>previous+1)invalid();
    previous=rec.level;
  }
  if(count===0||count!==sections.size)invalid();
  const paragraphs=[];
  for(let i=0;i<count;i++)readSection(unpack(sections.get('section'+i)),budget,paragraphs);
  return {paragraphs,guides:[]};
}
module.exports={hwpDocument,compound};
