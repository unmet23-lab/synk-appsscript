'use strict';
// 한 줄이 쪽 폭을 정확히 채우도록 글자의 실제 잉크 폭을 잰다. 결과는 맞춤.json(글자 크기 1 기준).
// 사용: node 맞춤재기.cjs  (줄 목록은 아래 표에 둔다)
const path=require('path'),fs=require('fs'); const { chromium } = require(path.join(__dirname, '../../../../node_modules/playwright')); const {pathToFileURL}=require('url');
const T=JSON.parse(fs.readFileSync(path.join(__dirname,'문구.json'),'utf8')); const 두=(k)=>[[T[k].큰말[0]+' ',300],[T[k].큰말[1],800]];
const 표={ p1:두('p1'), p5:두('p5'), p6:두('p6'), p7:두('p7'), p8:두('p8'), p9:두('p9'), p10:두('p10'), 값:[['15초 세로 광고 ',300],['29만 원',800]], 주소:[['workspace.synk.im/pulse-app',800]], 다리:[['다리가 기억하는 것',800]], 잠:[['잠',800]], 깐:[['깐',800]], 잠깐:[['잠깐',800]] };
const 자간=-0.055;
(async()=>{ const b=await chromium.launch({channel:'chrome'}); try{ const p=await b.newPage(); fs.writeFileSync(path.join(__dirname,'_재기.html'),`<!doctype html><meta charset=utf-8><style>@font-face{font-family:'Inter Tight';src:url('글꼴/InterTight-Variable.woff2') format('woff2');font-weight:100 900}@font-face{font-family:'SUIT';src:url('글꼴/SUIT.woff2') format('woff2');font-weight:100 900}</style><p style="font:300 20px 'Inter Tight','SUIT'">가A1</p><p style="font:800 20px 'Inter Tight','SUIT'">가A1</p>`);
  await p.goto(pathToFileURL(path.join(__dirname,'_재기.html')).href); await p.evaluate(()=>document.fonts.ready);
  const r=await p.evaluate(({표,자간})=>{ const c=document.createElement('canvas').getContext('2d'),S=400,out={}; for(const [k,부] of Object.entries(표)){ let x=0,l=1e9,rr=-1e9,up=0,dn=0; for(const [t,w] of 부){ c.font=`${w} ${S}px 'Inter Tight','SUIT'`; c.letterSpacing=(자간*S)+'px'; const m=c.measureText(t); l=Math.min(l,x-m.actualBoundingBoxLeft); rr=Math.max(rr,x+m.actualBoundingBoxRight); up=Math.max(up,m.actualBoundingBoxAscent); dn=Math.max(dn,m.actualBoundingBoxDescent); x+=m.width; } out[k]={부,왼:l/S,폭:(rr-l)/S,위:up/S,아래:dn/S}; } return out; },{표,자간});
  fs.writeFileSync(path.join(__dirname,'맞춤.json'),JSON.stringify(r,null,1)); fs.unlinkSync(path.join(__dirname,'_재기.html'));
  for(const [k,v] of Object.entries(r)) console.log(k,v.부.map(x=>x[0]).join('|'),'1216px에 맞춘 크기',(1216/v.폭).toFixed(1),'글자 높이',((v.위+v.아래)*1216/v.폭).toFixed(0));
} finally { await b.close(); } })();
