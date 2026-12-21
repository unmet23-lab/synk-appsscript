'use strict';
const {createHash}=require('node:crypto');
const path=require('node:path');
const os=require('node:os');
const {fsp}=require('./write-guard.cjs');
const {readRegular}=require('./solio-member-file.cjs');
const {FONT_FILE,wrapLines,textWidth}=require('./solio-shortform-planner.cjs');
const MAX=8*1024*1024;

function jpeg(b){
  if(!Buffer.isBuffer(b)||b.length>MAX||b[0]!==255||b[1]!==216)return false;
  for(let i=2;i+10<b.length;){
    if(b[i++]!==255)return false;
    while(b[i]===255)i++;
    if(i+3>b.length||b[i]===218||b[i]===217)return false;
    const marker=b[i++],len=b.readUInt16BE(i);
    if(len<2||i+len>b.length)return false;
    if(marker===192||marker===193||marker===194){
      if(len<8)return false;
      const w=b.readUInt16BE(i+5),h=b.readUInt16BE(i+3);
      return w>=320&&h>=320&&w*h<=24000000;
    }
    i+=len;
  }
  return false;
}

// Draw only approved lines, never interpolate user data into filter expressions.
async function render(ff,photo,lines,signal){
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'solio-promo-'));
  const opts={cwd:dir,signal,timeoutMs:100000};
  const outputs=[];
  const input=['-protocol_whitelist','file','-f','image2','-pattern_type','none'];
  const write=(name,bytes)=>fsp.writeFile(path.join(dir,name),bytes,{flag:'wx',mode:0o600});
  try{
    const codec=await ff.encoder();
    await write('photo.jpg',photo);
    await write('font.otf',await fsp.readFile(FONT_FILE));
    for(const [i,line] of lines.entries()){
      const wrapped=wrapLines(line,14,4);
      if(!wrapped)throw Error('caption');
      const size=Math.min(72,Math.floor(896/Math.max(...wrapped.map(t=>textWidth(t,1)))));
      if(size<36)throw Error('width');
      await write('line'+i+'.txt',wrapped.join('\n'));
      const fg=i===1?'black':'white',bg=i===1?'white':'black';
      const filter=['scale=1080:1190:force_original_aspect_ratio=increase','crop=1080:1190','setsar=1',
        'pad=1080:1920:0:0:'+bg,
        'drawtext=fontfile=font.otf:textfile=line'+i+'.txt:expansion=none:fontsize='+size+':line_spacing=16:fontcolor='+fg+':x=76:y=1280',
        'drawtext=fontfile=font.otf:text=0'+(i+1)+'/03:fontsize=32:fontcolor='+fg+':x=76:y=1670'].join(',');
      const name='slide'+i+'.jpg';
      await ff.ffmpeg([...input,'-c:v','mjpeg','-i','photo.jpg','-vf',filter,'-frames:v','1','-map_metadata','-1','-q:v','2','-update','1',name],opts);
      const slide=await readRegular(fsp,dir,path.join(dir,name),MAX);
      outputs.push({name:'카드뉴스 '+(i+1)+'.jpg',bytes:slide.bytes});
    }
    await ff.ffmpeg(['-protocol_whitelist','file','-f','image2','-framerate','1/5','-i','slide%d.jpg',
      '-vf','fps=30,format=yuv420p','-frames:v','450','-c:v',codec,'-threads','2','-b:v','3500k','-map_metadata','-1','-an','-movflags','+faststart','draft.mp4'],opts);
    const video=await readRegular(fsp,dir,path.join(dir,'draft.mp4'),32*1024*1024);
    return [...outputs,{name:'15초 무음 시안.mp4',bytes:video.bytes}];
  }finally{
    await fsp.rm(dir,{recursive:true,force:true,maxRetries:3});
  }
}
function content(ctx,{address,clean,selected}){
  const card={kind:'work',id:'order-promo-copy',title:'홍보물 준비'};
  const rows=ctx.tables.홍보소재||[];
  if(!rows.length)return [{...card,detail:'홍보소재에 공개할 상품, 질문, 설명, 행동을 한 줄로 적으세요. 사진은 선택입니다.'}];
  const products=new Set(ctx.canon.products?.split(/[,，/]/).map(x=>x.trim()));
  if(rows.some(r=>![r.상품,r.질문,r.설명,r.행동].every(x=>clean(x,42))||!products.has(r.상품)||
    r.주소&&!address(r.주소)||r.사진&&r.사진!=='대표.jpg'))
    return [{...card,blocked:true,detail:'사업계획서의 상품명과 공개 문구를 각 42자 이내로 적으세요. 연락처나 개인 정보는 빼고 공개 주소는 https로 시작하세요. 사진은 대표.jpg만 쓸 수 있습니다.'}];
  if(rows.length>1&&!selected)return [{...card,blocked:true,detail:'여러 소재를 편성하려면 상품별로 질문을 다르게 적고 공개 주소를 확인하세요.'}];
  const r=selected||rows[0],lines=[r.질문,r.설명,r.행동];
  const matches=rows.some(x=>x.사진)?ctx.files.filter(f=>f.name.normalize('NFKC').toUpperCase()==='원본/홍보/대표.JPG'):[];
  const image=matches.length===1&&matches[0].bytes;
  if(rows.some(x=>x.사진)&&!jpeg(image))return [{...card,blocked:true,detail:'원본/홍보/대표.jpg를 확인하세요. 가로와 세로 320픽셀 이상, 2400만 화소 이하, 8MB 이하의 JPG 한 장을 사용하세요.'}];
  const photo=r.사진&&image;
  const stamp=createHash('sha256').update(JSON.stringify([ctx.canon.brandName,r])).update(photo||'').digest('hex');
  const approved=ctx.state.marketingCopy===stamp;
  const ending=[r.행동,r.주소].filter(Boolean).join('\n');
  const sns=[r.질문,r.설명,ending].join('\n\n');
  const blog=['# '+r.상품+'  '+r.질문,r.설명,ending].join('\n\n');
  const board=lines.map((s,i)=>i*5+'~'+(i+1)*5+'초  '+s).join('\n');
  const drafts=[{name:'SNS.txt',bytes:sns},{name:'블로그.txt',bytes:blog},{name:'카드뉴스와 숏폼 구성.txt',bytes:board}];
  const item={...card,title:r.상품+' 홍보물 '+(approved?'저장하기':'확인하기'),detail:[
    '공개해도 되는 문구인지 확인하세요. 저장해도 게시되지 않습니다.',
    photo?'원본/홍보/대표.jpg를 직접 열어 사용 허락과 인물 노출을 확인하세요. 카드 3장과 15초 무음 영상 시안에 쓰입니다.':'사진 없이 문안과 영상 구성을 저장합니다.',
    sns,board].join('\n\n'),choices:[{id:approved?'undo':'approve',key:'marketingCopy',value:approved?null:stamp,
      label:approved?'처음부터 다시 검토하기':photo?'사진과 문구를 확인했어요':'문구를 확인했어요'}]};
  if(approved){
    item.label='홍보물 시안 저장';
    item.make=async()=>{
      if(!photo)return drafts;
      try{return [...drafts,...await render(ctx.marketingVideo(),photo,lines,ctx.signal)];}
      catch(e){
        if(ctx.signal?.aborted)throw e;
        const message=['caption','width'].includes(e.message)?'질문, 설명, 행동을 더 짧게 줄인 뒤 다시 확인하세요.':
          !ctx.marketingVideo||e.code==='SHORTFORM_FFMPEG_MISSING'?'앱의 영상 도구를 찾을 수 없습니다. 사진 칸을 비우면 문안만 저장합니다.':
          /TIMEOUT/.test(e.code||'')?'영상 제작 시간이 초과됐습니다. 더 작은 사진으로 다시 시도하세요.':
          '홍보 시안을 만들지 못했습니다. 사진 형식을 확인하거나 사진 칸을 비워 문안만 저장하세요.';
        throw Object.assign(Error(message),{ops:true,code:'PROMO_MEDIA'});
      }
    };
  }
  return [item];
}
module.exports={content,render,jpeg};
