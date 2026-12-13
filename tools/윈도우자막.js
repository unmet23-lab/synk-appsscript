#!/usr/bin/env node
'use strict';

// 글꼴 파일은 보내지 않는다. 입력은 정적인 단색 한 줄 자막 목록이고, 결과는 새 PNG 한 장이다.
const fs=require('node:fs');
const path=require('node:path');
const {자막규격,글꼴값}=require('./lib/자막띠.cjs');

async function 만들기(프로젝트,설정,출력) {
  const spec=자막규격(설정);
  if (process.platform!=='win32' || process.arch!=='x64') throw new Error('기준 PC의 Windows x64 환경에서 실행하세요');
  if (!/\.png$/i.test(출력) || fs.existsSync(출력)) throw new Error('새 PNG 경로가 필요합니다');
  const executablePath=path.resolve(프로젝트,'node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe');
  if (!fs.existsSync(executablePath)) throw new Error('편에서 쓰는 Remotion 브라우저가 없습니다');
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath,args:['--font-render-hinting=none','--force-color-profile=srgb','--hide-scrollbars']});
  try {
    const page=await browser.newPage({viewport:{width:spec.폭,height:spec.높이*spec.줄.length},deviceScaleFactor:1,offline:true});
    await page.evaluate(async ({배경,색,크기,글꼴,줄,높이})=>{
      Object.assign(document.body.style,{margin:'0',backgroundColor:배경,color:색,fontSize:크기+'px',fontFamily:글꼴});
      if (!document.body.style.fontFamily) throw new Error('글꼴 이름을 적용할 수 없습니다');
      for (const text of 줄) {
        const el=document.createElement('div');
        Object.assign(el.style,{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',height:높이+'px',whiteSpace:'nowrap',overflow:'hidden'});
        el.textContent=text;
        document.body.append(el);
      }
      await document.fonts.ready;
      for (const el of document.body.children) {
        const range=document.createRange();
        range.selectNodeContents(el);
        const r=range.getBoundingClientRect(), box=el.getBoundingClientRect();
        if (!r.width || r.left<box.left || r.right>box.right || r.top<box.top || r.bottom>box.bottom)
          throw new Error('글자가 칸을 벗어납니다');
      }
    },{...spec,글꼴:글꼴값(spec.글꼴)});
    const bytes=await page.screenshot({type:'png'});
    fs.writeFileSync(출력,bytes,{flag:'wx'});
    return {줄수:spec.줄.length,폭:spec.폭,높이:spec.높이,브라우저:browser.version()};
  } finally { await browser.close(); }
}
if (require.main===module) {
  (async()=>{
    const [폴더,설정,출력]=process.argv.slice(2);
    if (!출력 || process.argv.length!==5) throw new Error('사용법 node tools/윈도우자막.js 리모션폴더 자막.json 새파일.png');
    console.log(JSON.stringify(await 만들기(폴더,JSON.parse(fs.readFileSync(설정,'utf8')),출력)));
  })().catch(e=>{ console.error(e.message);process.exitCode=1; });
}
module.exports={만들기};
