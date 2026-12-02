'use strict';
// Small in-memory CFB v3/v4 containers with real mini streams, FAT and HWP records.
const {deflateRawSync}=require('node:zlib');
const FREE=0xffffffff, END=0xfffffffe, FAT=0xfffffffd, DIFAT=0xfffffffc;

function record(tag,level,data){
  const header=Buffer.alloc(data.length>=4095?8:4);
  header.writeUInt32LE((Math.min(data.length,4095)*0x100000)+(level<<10)+tag);
  if(header.length===8)header.writeUInt32LE(data.length,4);
  return Buffer.concat([header,data]);
}
function paragraph(text,level=0){
  const data=Buffer.isBuffer(text)?text:Buffer.from(text+'\r','utf16le');
  const head=Buffer.alloc(24);
  head.writeUInt32LE(Math.floor(data.length/2),0);
  return Buffer.concat([record(66,level,head),record(67,level+1,data)]);
}
function control(code,id){
  const data=Buffer.alloc(16);
  data.writeUInt16LE(code);
  data.write(id,2,'latin1');
  data.writeUInt16LE(code,14);
  return data;
}
function tableSection(){
  const tableText=Buffer.concat([Buffer.from('비용 ','utf16le'),control(11,' lbt'),Buffer.from(' 확인\r','utf16le')]);
  const dimensions=Buffer.alloc(32);
  dimensions.writeUInt16LE(2,4);
  dimensions.writeUInt16LE(2,6);
  const records=[paragraph(tableText),record(71,1,Buffer.from(' lbt')),record(77,2,dimensions)];
  for(const [row,column,text] of [[0,0,'항목'],[0,1,'단가'],[1,0,'총 30원']]){
    const cell=Buffer.alloc(47);
    cell.writeUInt16LE(1);
    cell.writeUInt16LE(column,8);
    cell.writeUInt16LE(row,10);
    cell.writeUInt16LE(row===1?2:1,12);
    cell.writeUInt16LE(1,14);
    records.push(record(72,2,cell),paragraph(text,2));
  }
  return Buffer.concat(records);
}

function makeHwp({paragraphs=['한국어 사업계획서'],compressed=true,flags=0,version=0x05010000,
  sectorSize=512,sections,bodyName='BodyText',streamName='FileHeader',append=[],encodeSection}={}){
  const signature=Buffer.alloc(256);
  signature.write('HWP Document File');
  signature.writeUInt32LE(version,32);
  signature.writeUInt32LE(flags|(compressed?1:0),36);
  const sectionEntries=sections||[['Section0',Buffer.concat(paragraphs.map(text=>paragraph(text)))]];
  const encode=encodeSection||(compressed?deflateRawSync:value=>value);
  const props=Buffer.alloc(26);
  props.writeUInt16LE(sectionEntries.length);
  const entries=[{name:'Root Entry',type:5},{name:streamName,type:2,data:signature,parent:0},{name:bodyName,type:1,parent:0},
    {name:'DocInfo',type:2,data:(compressed?deflateRawSync:v=>v)(record(16,0,props)),parent:0},
    ...sectionEntries.map(([name,data])=>({name,type:2,data:encode(data),parent:2})),...append];

  const miniBlocks=[],miniFat=[],sectors=[],links=[];
  function chain(data,width,blocks,table){
    const first=blocks.length;
    for(let at=0;at<data.length;at+=width){
      const block=Buffer.alloc(width);
      data.copy(block,0,at,at+width);
      blocks.push(block);
      table.push(at+width<data.length?blocks.length:END);
    }
    return blocks.length===first?END:first;
  }
  for(const item of entries.filter(e=>e.type===2)){
    item.size=item.data.length;
    item.start=item.size<4096?chain(item.data,64,miniBlocks,miniFat):chain(item.data,sectorSize,sectors,links);
  }
  const miniStream=Buffer.concat(miniBlocks);
  entries[0].size=miniStream.length;
  entries[0].start=chain(miniStream,sectorSize,sectors,links);
  const miniAllocation=Buffer.alloc(Math.ceil(miniFat.length*4/sectorSize)*sectorSize,255);
  miniFat.forEach((next,i)=>miniAllocation.writeUInt32LE(next,i*4));
  const firstMiniFat=chain(miniAllocation,sectorSize,sectors,links);

  // The CFB sibling tree orders names by length, then uppercase UTF-16.
  function tree(ids){
    if(!ids.length)return FREE;
    const mid=Math.floor(ids.length/2),id=ids[mid];
    entries[id].left=tree(ids.slice(0,mid));
    entries[id].right=tree(ids.slice(mid+1));
    return id;
  }
  entries.forEach((entry,index)=>{
    const children=entries.map((v,i)=>i).filter(i=>entries[i].parent===index);
    children.sort((a,b)=>entries[a].name.length-entries[b].name.length||entries[a].name.toUpperCase().localeCompare(entries[b].name.toUpperCase(),'en'));
    entry.child=tree(children);
  });
  const dir=Buffer.alloc(Math.ceil(entries.length*128/sectorSize)*sectorSize);
  entries.forEach((entry,i)=>{
    const at=i*128,name=Buffer.from(entry.name+'\0','utf16le');
    name.copy(dir,at);
    dir.writeUInt16LE(name.length,at+64);
    dir[at+66]=entry.type;
    dir[at+67]=1;
    [entry.left??FREE,entry.right??FREE,entry.child].forEach((id,k)=>dir.writeUInt32LE(id,at+68+k*4));
    dir.writeUInt32LE(entry.start??0,at+116);
    dir.writeUInt32LE(entry.size??0,at+120);
  });
  const dirId=chain(dir,sectorSize,sectors,links);
  const fatIds=[],difatIds=[],words=sectorSize/4;
  while(fatIds.length*words<sectors.length){
    fatIds.push(sectors.length);
    sectors.push(Buffer.alloc(sectorSize,255));
    links.push(FAT);
    if(fatIds.length>109+difatIds.length*(words-1)){
      difatIds.push(sectors.length);
      sectors.push(Buffer.alloc(sectorSize,255));
      links.push(DIFAT);
    }
  }
  links.forEach((next,i)=>sectors[fatIds[Math.floor(i/words)]].writeUInt32LE(next,(i%words)*4));
  difatIds.forEach((id,i)=>{
    const first=109+i*(words-1);
    fatIds.slice(first,first+words-1).forEach((fatId,j)=>sectors[id].writeUInt32LE(fatId,j*4));
    sectors[id].writeUInt32LE(difatIds[i+1]??END,sectorSize-4);
  });
  const head=Buffer.alloc(sectorSize);
  Buffer.from('d0cf11e0a1b11ae1','hex').copy(head);
  head.writeUInt16LE(0x3e,24);
  head.writeUInt16LE(sectorSize===4096?4:3,26);
  head.writeUInt16LE(0xfffe,28);
  head.writeUInt16LE(Math.log2(sectorSize),30);
  head.writeUInt16LE(6,32);
  head.writeUInt32LE(sectorSize===4096?dir.length/sectorSize:0,40);
  head.writeUInt32LE(fatIds.length,44);
  head.writeUInt32LE(dirId,48);
  head.writeUInt32LE(4096,56);
  head.writeUInt32LE(firstMiniFat,60);
  head.writeUInt32LE(miniAllocation.length/sectorSize,64);
  head.writeUInt32LE(difatIds[0]??END,68);
  head.writeUInt32LE(difatIds.length,72);
  head.fill(255,76,512);
  fatIds.slice(0,109).forEach((id,i)=>head.writeUInt32LE(id,76+i*4));
  return Buffer.concat([head,...sectors]);
}
module.exports={makeHwp,record,paragraph,control,tableSection};
