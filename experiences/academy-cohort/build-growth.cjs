'use strict';
const fs=require('node:fs'),path=require('node:path');
const {심겼나}=require('../../tools/lib/브랜드폰트.js');
function build(dir){
  const dest=path.resolve(dir),read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
  const site=path.resolve(__dirname,'../synk-home-v2/public');
  if(dest===site||dest.startsWith(site+path.sep))throw Error('운영 도구는 비공개 폴더에만 배부하세요.');
  let page=read('growth.html');
  if(!심겼나(page))throw Error('서체를 확인하세요.');
  for(const f of ['core.js','growth.js']){
    const src=read(f),tag='<script src="./'+f+'"></script>';
    if(page.split(tag).length!==2||/<\/script/i.test(src))throw Error(f);
    page=page.replace(tag,()=>'<script>'+src+'</script>');
  }
  fs.mkdirSync(dest,{recursive:true});
  const name=path.join(dest,'1기_시연과_성장기록.html');
  fs.writeFileSync(name,page);
  return name;
}
if(require.main===module){
  if(!process.argv[2])throw Error('비공개 배부 폴더를 지정하세요.');
  console.log(build(process.argv[2]));
}
module.exports=build;
