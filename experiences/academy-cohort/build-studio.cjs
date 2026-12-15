'use strict';
const fs=require('node:fs'),path=require('node:path');
const {심겼나}=require('../../tools/lib/브랜드폰트.js');
function build(dir){
  const dest=path.resolve(dir),read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
  const site=path.resolve(__dirname,'../synk-home-v2/public');
  function checked(file){
    // 아직 없는 폴더라면 존재하는 부모까지 거슬러 올라가 연결 경로를 확인한다.
    function real(f){
      const entry=fs.lstatSync(f,{throwIfNoEntry:false});
      if(entry)return fs.realpathSync.native(f);
      if(path.dirname(f)===f)throw Error('대상 폴더를 확인하세요.');
      return path.join(real(path.dirname(f)),path.basename(f));
    }
    for(const [root,target] of [[site,file],[real(site),real(file)]]){
      const rel=path.relative(root.toLowerCase(),target.toLowerCase());
      if(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep))
        throw Error('운영 도구는 비공개 폴더에만 배부하세요.');
    }
  }
  checked(dest);
  let page=require('../../tools/lib/브랜드폰트.js').심기(read('studio.html')).html;
  if(!심겼나(page))throw Error('서체를 확인하세요.');
  for(const f of ['core.js','growth.js','studio.js']){
    const src=read(f),tag='<script src="./'+f+'"></script>';
    if(page.split(tag).length!==2||/<\/script/i.test(src))throw Error(f);
    page=page.replace(tag,()=>'<script>'+src+'</script>');
  }
  fs.mkdirSync(dest,{recursive:true});
  const name=path.join(dest,'교육성과와_수익관리.html');
  const entry=fs.lstatSync(name,{throwIfNoEntry:false});
  if(entry&&(!entry.isFile()||entry.isSymbolicLink()||entry.nlink!==1))throw Error('연결된 파일은 변경하지 않습니다.');
  checked(name);
  const temp=name+'.'+require('node:crypto').randomUUID()+'.tmp';
  const fd=fs.openSync(temp,'wx',0o600);
  try{
    try{fs.writeFileSync(fd,page);}finally{fs.closeSync(fd);}
    fs.renameSync(temp,name);
  }catch(e){fs.rmSync(temp,{force:true});throw e;}
  return name;
}
if(require.main===module){
  if(!process.argv[2])throw Error('비공개 배부 폴더를 지정하세요.');
  console.log(build(process.argv[2]));
}
module.exports=build;
