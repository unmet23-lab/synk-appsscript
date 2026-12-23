const {bundle}=require('@remotion/bundler'),{renderStill,selectComposition,openBrowser}=require('@remotion/renderer');
const path=require('path');
(async()=>{
 const serveUrl=await bundle({entryPoint:path.resolve('src/index.ts')});
 const browser=await openBrowser('chrome');
 try {
 const opt={serveUrl,puppeteerInstance:browser};
 const composition=await selectComposition({...opt,id:'SpringTag'});
 for (const frame of [0,12,23,24,30,45,60,75,89,90,113,137,138,180,185,186,270,275,276,293,294,317,318,359,360,386,387,443,444,509,510,540,599,600,650,659,660,694]){
 await renderStill({...opt,composition,frame,output:'../시안/F'+frame+'.png',imageFormat:'png'});
 console.log(frame);}
 }finally{await browser.close({silent:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
