// 나라장터의 공고 첨부만 구별한다. 내려받기 주소를 제안서 접수처로 쓰지 않는다.
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import attachment from '../lib/공고첨부.cjs';

const base='https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do';
const fields={bidPbancNo:/^R\d{2}[A-Z]{2}\d{8}$/,bidPbancOrd:/^\d{3}$/,fileType:/^$/,fileSeq:/^[1-9]\d?$/,prcmBsneSeCd:/^\d\d$/};
export function noticeUrl(raw){
  if(typeof raw!=='string'||!raw.startsWith(base+'?')||raw.includes('#')||raw.length>320)return '';
  const q=new URL(raw).searchParams;
  if(q.size!==Object.keys(fields).length)return '';
  const result=new URL(base);
  for(const [name,pattern] of Object.entries(fields)){
    if(q.getAll(name).length!==1||!pattern.test(q.get(name)))return '';
    result.searchParams.set(name,q.get(name));
  }
  return result.href;
}

// 압축을 풀어 디스크에 쓰지 않는다. 문서 본문에서 보이는 글만 읽고 관계, 그림, 매크로는 실행하지 않는다.
const word=String.raw`import sys, io, zipfile, xml.etree.ElementTree as ET
b=sys.stdin.buffer.read(12*1024*1024+1)
if len(b)>12*1024*1024: raise ValueError()
with zipfile.ZipFile(io.BytesIO(b)) as z:
    entries=[f for f in z.infolist() if f.filename=="word/document.xml"]
    if len(entries)!=1 or entries[0].file_size>6*1024*1024: raise ValueError()
    with z.open(entries[0]) as f: xml=f.read(6*1024*1024+1)
    if len(xml)>6*1024*1024 or b"<!DOCTYPE" in xml or b"<!ENTITY" in xml or b"\x00" in xml: raise ValueError()
    root=ET.fromstring(xml)
    ns="{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    print("\n".join("".join(t.text or "" for t in p.iter(ns+"t")) for p in root.iter(ns+"p")))`;
export async function extract(body){
  const type=attachment.형식가리기(body);
  if(['pdf','hwpx','hwp'].includes(type))return attachment.파일글(body,type,{시한:36000});
  if(!Buffer.isBuffer(body)||body.subarray(0,2).toString()!=='PK')return '';
  const r=spawnSync(process.env.SYNK_PYTHON||(process.platform==='win32'?'python':'python3'),
    ['-I','-X','utf8','-c',word],{input:body,encoding:'utf8',cwd:tmpdir(),windowsHide:true,timeout:9000,maxBuffer:6*1024*1024});
  return r.status===0?r.stdout:'';
}
const fold=s=>s.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
export async function noticeEvidence(c,read,parse=extract){
  const hold={...c,watch:true,attachment:true,status:'원문 미확인'};
  if(!noticeUrl(c.url))return hold;
  try{
    const page=await read(c.url,{받을형식:['*/*'],최대넘김:0,최대바이트:12*1024*1024,전체시한:20000,시한:16000});
    if(!page?.됨||page.잘림||noticeUrl(page.끝주소)!==noticeUrl(c.url)||!page.몸?.length||page.몸.length>12*1024*1024)return hold;
    const s=await parse(page.몸);
    if(!s)return hold;
    const quote=fold(c.evidence),doc=fold(s);
    if(quote.length<8||!doc.includes(quote))return {...hold,status:'인용 불일치'};
    const issuer=fold(c.org).replace(/기아/g,'kia');
    if(issuer.length<2||!doc.replace(/기아/g,'kia').includes(issuer))return {...hold,status:'발주처 대조 필요'};
    const dates=[...s.matchAll(/(20\d\d)\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})(?!\d)/g)]
      .map(m=>m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'));
    return {...hold,status:'근거 일치',dateMentioned:!!c.deadline&&dates.includes(c.deadline),
      deskReview:/방문|우편|직접\s*제출/.test(s),bid:/나라장터|전자입찰|G2B/i.test(s)};
  }catch{return hold;}
}
