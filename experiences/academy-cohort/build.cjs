// 운영자용 HTML은 공개 사이트 밖의 자료 폴더에만 만든다. 신청 자료와 백업은 읽지 않는다.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {심겼나} = require('../../tools/lib/브랜드폰트.js');
const C = require('./core.js');
function build(dir) {
  const root = path.resolve(dir);
  const site = path.resolve(__dirname, '../synk-home-v2/public');
  if (root===site || root.startsWith(site+path.sep)) throw new Error('운영자용 자료는 공개 폴더에 둘 수 없습니다.');
  const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
  const template=read('index.html');
  const core=read('core.js');
  const marker=/<script\s+src=["']\.\/core\.js["']\s*><\/script>/;
  if (!심겼나(template)||!marker.test(template)||/<\/script/i.test(core)) throw new Error('원고와 도구의 연결을 확인하세요.');
  const offline=template.replace(marker,()=>'<script>'+core+'</script>');
  const output=(name,text)=>{
    const file=path.join(root,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,text,'utf8');
  };
  output('1기_수업관리.html',offline);
  for(const shop of C.shops.slice(0,5)) {
    for(const [i,topic] of C.topics.entries()){
      const lesson={...C.empty('맞춤 출강'),shop,primary:topic};
      const key=String(i+1).padStart(2,'0')+'_'+topic.replaceAll(' ','_');
      output('강사전용/'+shop+'/'+key+'.txt','\uFEFF'+C.lesson(lesson)+'\n');
      output('사장님실습지/'+shop+'/'+key+'.txt','\uFEFF'+C.worksheet(lesson)+'\n');
    }
  }
  console.log('운영 화면과 강사용 50종, 사장님용 50종을 만들었습니다.');
}
module.exports=build;
if(require.main===module){
  if(!process.argv[2]) throw new Error('비공개 배부 폴더 경로를 지정하세요.');
  build(process.argv[2]);
}
