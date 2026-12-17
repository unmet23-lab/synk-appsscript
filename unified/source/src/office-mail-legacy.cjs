'use strict';
// Reuse the bounded CFB reader. No Office automation, rendering, or formula
// evaluation. Worksheet values are raw and never represent a formatted quote.
const {compound}=require('./office-bizplan-hwp.cjs');
function valid(ok){if(!ok)throw Error('Unsupported legacy document');}
function legacy(bytes,kind){
  valid(Buffer.isBuffer(bytes)&&bytes.length<=4194304&&['doc','xls'].includes(kind));
  const file=compound(bytes),root=file.rootEntries;
  for(const [name,entry] of root){
    valid(!/encrypt|_vba_project|macros|fileheader/i.test(name));
    if(name==='objectpool')valid(entry.type===1&&!file.children(entry).size);
  }
  valid(!(root.has('worddocument')&&root.has('workbook')));
  const stream=name=>file.stream(root.get(name));
  const text=(kind==='doc'?word(stream('worddocument'),stream):excel(stream('workbook'))).trim();
  valid(text);
  return {text:text.slice(0,8000),review:true};
}
// [MS-DOC] §2.4.1 and §3.1. https://learn.microsoft.com/en-us/openspecs/office_file_formats/ms-doc/a30a9a42-cf78-4974-b99f-d559639ee383
function word(doc,stream){
  valid(doc.length>=426&&doc.readUInt16LE()===0xa5ec&&doc.readUInt16LE(2)>=0xc1);
  const flags=doc.readUInt16LE(10),count=doc.readUInt32LE(76);
  valid(!(flags&0x8100)&&count>0&&count<=500000);
  const table=stream(flags&0x200?'1table':'0table');
  let p=doc.readUInt32LE(418);
  const end=p+doc.readUInt32LE(422);
  valid(end<=table.length);
  while(p<end&&table[p]===1){
    valid(p+3<=end);p+=3+table.readUInt16LE(p+1);
  }
  valid(table[p]===2&&p+5<=end);
  const len=table.readUInt32LE(p+1),n=(len-4)/12;
  p+=5;
  valid(n>=1&&Number.isInteger(n)&&n<=16384&&p+len===end&&table.readUInt32LE(p)===0);
  let cp=0,out='';
  for(let i=0;i<n&&cp<count;i++){
    const next=Math.min(count,table.readUInt32LE(p+4*(i+1)));
    const fc=table.readUInt32LE(p+4*(n+1)+8*i+2);
    valid(next>cp&&fc<0x80000000);
    const compressed=!!(fc&0x40000000),off=compressed?(fc&0x3fffffff)/2:fc;
    const last=off+(next-cp)*(compressed?1:2);
    valid(Number.isInteger(off)&&off>=426&&last<=doc.length);
    out+=new TextDecoder(compressed?'windows-1252':'utf-16le',{fatal:true}).decode(doc.subarray(off,last));
    cp=next;
  }
  valid(cp===count);
  // Discard field instructions. A damaged unclosed field cannot turn into text.
  const hidden=[];
  let plain='';
  for(const c of out){
    if(c==='\x13')hidden.push(true);
    else if(c==='\x14'&&hidden.length)hidden[hidden.length-1]=false;
    else if(c==='\x15'&&hidden.length)hidden.pop();
    else if(!hidden.includes(true))plain+=c;
    valid(hidden.length<=32);
  }
  valid(!hidden.length);
  // Track changes and formatting cannot be rendered by this reader. Reject
  // runs flagged as deleted or hidden rather than merging conflicting prices.
  const plc=doc.readUInt32LE(250),length=doc.readUInt32LE(254);
  if(length){
    valid(plc+length<=table.length&&length>=4&&(length-4)%8===0&&length<=65540);
    const pages=(length-4)/8;
    for(let i=0;i<pages;i++){
      const offset=table.readUInt32LE(plc+4*(pages+1+i))*512;
      valid(offset+512<=doc.length);
      const page=doc.subarray(offset,offset+512),runs=page[511];
      valid(runs<=101);
      for(let j=0;j<runs;j++){
        const begin=page[4*(runs+1)+j]*2;
        if(!begin)continue;
        const end=begin+1+page[begin];
        valid(end<=511);
        // [MS-DOC] Sprm. Only inspect operations, never their operand bytes.
        // https://learn.microsoft.com/en-us/openspecs/office_file_formats/ms-doc/099eb99c-a927-4caf-a80c-66254ea83d6a
        for(let k=begin+1;k<end;){
          valid(k+3<=end);
          const sprm=page.readUInt16LE(k),spra=sprm>>>13;
          // Table and paragraph exceptions to variable length are not CHPX.
          valid(sprm!==0xd608&&sprm!==0xc615);
          const size=spra===6?1+page[k+2]:[1,1,2,4,2,2,0,3][spra];
          valid(k+2+size<=end);
          if(sprm===0x0800||sprm===0x083c)valid(page[k+2]===0);
          k+=2+size;
        }
      }
    }
  }
  return plain.replace(/[\r\x07\x0b]/g,'\n').replace(/[\x00-\x08\x0c-\x1f]/g,' ');
}
// [MS-XLS] BIFF8 LabelSst. https://learn.microsoft.com/en-us/openspecs/office_file_formats/ms-xls/3f52609d-816f-44a7-aad1-e0fe2abccebd
function shared(chunks){
  let i=0,p=0;
  const left=()=>chunks[i].length-p;
  function advance(){valid(++i<chunks.length);p=0;}
  function take(n){
    while(!left())advance();
    valid(n<=left());
    const start=p;p+=n;
    return chunks[i].subarray(start,p);
  }
  function skip(n){
    while(n){
      if(!left())advance();
      const length=Math.min(n,left());
      p+=length;n-=length;
    }
  }
  const count=take(8).readUInt32LE(4),strings=[];
  valid(count<=65536);
  for(let j=0;j<count;j++){
    const head=take(3),flags=head[2];
    let size=head.readUInt16LE(),wide=flags&1;
    valid((flags&~13)===0);
    let extra=0,value='';
    if(flags&8)extra+=4*take(2).readUInt16LE();
    if(flags&4)extra+=take(4).readUInt32LE();
    // CONTINUE adds an encoding byte only within the character array.
    while(size){
      if(!left()){
        advance();valid(left()>1);wide=take(1)[0];valid(wide<=1);
      }
      const n=Math.min(size,Math.floor(left()/(wide+1)));
      valid(n>0);
      value+=take(n*(wide+1)).toString(wide?'utf16le':'latin1');
      size-=n;
    }
    strings.push(value);skip(extra);
  }
  return strings;
}
function rk(value){
  let n;
  if(value&2)n=value>>2;
  else{
    const b=Buffer.alloc(8);b.writeInt32LE(value&~3,4);n=b.readDoubleLE();
  }
  return value&1?n/100:n;
}
function excel(book){
  let p=0,records=0,strings=[],sheet=false,globals=false,seen=false,out='',row=-1;
  function add(r,v){
    valid(typeof v==='string'||Number.isFinite(v));
    if(out.length<8000)out+=(r===row?' | ':'\n')+v;
    row=r;
  }
  while(p+4<=book.length){
    const type=book.readUInt16LE(p),len=book.readUInt16LE(p+2);
    if(!type&&!len)break;
    p+=4;valid(len<=8224&&p+len<=book.length&&++records<=120000);
    const d=book.subarray(p,p+len);p+=len;
    valid(![0x2f,0xd3].includes(type)); // FilePass, ObProj
    if(type===0x809){
      valid(len>=4&&d.readUInt16LE(0)===0x600);
      const sub=d.readUInt16LE(2);
      valid(sub===5||sub===0x10||sub===0x20);
      if(sub===5)globals=true;
      sheet=sub===0x10;row=-1;if(sheet)seen=true;
    }else if(type===10)sheet=false;
    else if(type===0xfc){
      const chunks=[d];
      while(p+4<=book.length&&book.readUInt16LE(p)===0x3c){
        const size=book.readUInt16LE(p+2);p+=4;
        valid(size&&size<=8224&&p+size<=book.length&&++records<=120000);
        chunks.push(book.subarray(p,p+size));p+=size;
      }
      strings=shared(chunks);
    }else if(sheet){
      const min={0xfd:10,0x203:14,0x27e:10,6:14,0x204:9,0x205:8}[type];
      if(min)valid(len>=min);
      // A cached calculation can be stale. Never evaluate it or infer a deadline.
      if(type===6)add(d.readUInt16LE(0),'[수식 결과 원본 확인]');
      if(type===0x205)add(d.readUInt16LE(0),d[7]?'[오류]':d[6]?'TRUE':'FALSE');
      if(type===0x204){
        const head=Buffer.alloc(8);head.writeUInt32LE(1,4);
        add(d.readUInt16LE(0),shared([Buffer.concat([head,d.subarray(6)])])[0]);
      }
      if(type===0xfd)add(d.readUInt16LE(0),strings[d.readUInt32LE(6)]);
      if(type===0x203)add(d.readUInt16LE(0),d.readDoubleLE(6));
      if(type===0x27e)add(d.readUInt16LE(0),rk(d.readUInt32LE(6)));
      if(type===0xbd){
        valid(len>=12&&(len-6)%6===0);
        for(let i=4;i<len-2;i+=6)add(d.readUInt16LE(0),rk(d.readUInt32LE(i+2)));
      }
    }
  }
  valid(globals&&seen&&!sheet);
  return out;
}
module.exports={legacy};
