'use strict';
const fs = require('node:fs');
const path = require('node:path');

function candidates(input, date) {
  if (!date || input?.날짜 !== date || !input.결과) return [];
  const known=new Map();
  for (const name of ['lab-en','lab-mn','synkbrief','yuhobuilds']) {
    const group = input.결과[name]?.튄편 || {};
    for (const [id, x] of Object.entries(group)) {
      if (x?.잡은날?.slice?.(0,10)!==date || !Number.isFinite(x.배수) || !Number.isFinite(x.조회)) continue;
      let url;
      if (x.곳==='유튜브' && /^[a-zA-Z0-9_-]{11}$/.test(id)) url='https://www.youtube.com/watch?v='+id;
      else if (x.곳==='틱톡' && /^\d{16,21}$/.test(id) && /^@[\w.]{2,32}$/.test(x.채널)) url='https://www.tiktok.com/'+x.채널+'/video/'+id;
      if (!url) continue;
      if (!known.has(url)) known.set(url,{ url, views:x.조회, ratio:x.배수, channels:[] });
      const r=known.get(url);
      r.channels.push(name);
      r.ratio=Math.max(r.ratio,x.배수);
    }
  }
  return [...known.values()].sort((a,b)=>b.ratio-a.ratio || b.views-a.views);
}
function prepare(root,date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const dir=path.join(root,'.tmp','수요스캔',date);
  const data=JSON.parse(fs.readFileSync(path.join(dir,'기획인계.json'),'utf8'));
  const rows=candidates(data,date);
  if (data.날짜 !== date || !data.결과) return null;
  const file=path.join(dir,'기획검토.md');
  const tmp=file+'.'+process.pid+'.tmp';
  const body=['# '+date+' 기획 검토 자료','','발견한 원본 '+rows.length+'개를 조회 배수순으로 정리했습니다. 동일한 주소는 한 번만 싣고 관련 채널을 함께 적었습니다. 기획 확정과 게시 여부는 별도로 확인합니다.','',
    ...rows.map(r=>'- ['+r.channels.join(', ')+']('+r.url+')  '+r.ratio+'배, 조회 '+r.views+'회')].join('\n')+'\n';
  if (!fs.existsSync(file) || fs.readFileSync(file,'utf8')!==body) {
    fs.writeFileSync(tmp,body,{flag:'wx'});
    fs.renameSync(tmp,file);
  }
  return {file,count:rows.length};
}
module.exports={candidates,prepare};
