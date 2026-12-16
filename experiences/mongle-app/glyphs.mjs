// 미리 서울 — 펠트 글자를 그리는 도구 (2026-12-10)
// 승인된 첫 시안(docs/디자인/몽글앱_첫시안_20261204/원고.html)의 글자 그리기를 그대로 옮겼다. SUIT 글꼴이 실린 뒤에 부른다.
/* ── 글자 그리기: SUIT로 캔버스에 그리고 잉크 자리를 잰다 ── */
export const DPR=2;
export function glyph(ch,px,color,box,h=box){
  const c=document.createElement('canvas');c.width=Math.round(box*DPR);c.height=Math.round(h*DPR);c.style.width=box+'px';c.style.height=h+'px';
  const g=c.getContext('2d');g.scale(DPR,DPR);g.font=`760 ${px}px "SUIT Variable"`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=color;
  g.fillText(ch,box/2,h/2+px*.03);return c;
}
export function ink(c,x0=0,x1=c.width){
  const g=c.getContext('2d'),W=c.width,H=c.height,d=g.getImageData(0,0,W,H).data;
  const col=new Uint16Array(W);let y0=H,y1=-1,xa=W,xb=-1;
  for(let y=0;y<H;y++)for(let x=x0;x<x1;x++){if(d[(y*W+x)*4+3]>60){col[x]++;if(y<y0)y0=y;if(y>y1)y1=y;if(x<xa)xa=x;if(x>xb)xb=x}}
  return{col,box:[xa/DPR,y0/DPR,(xb+1)/DPR,(y1+1)/DPR]};
}
export function stemRight(c){const{col}=ink(c);const m=Math.max(...col);let last=0;for(let x=0;x<col.length;x++)if(col[x]>m*.6)last=x;return(last+1)/DPR}
/* 배우는 글자에 몽글과 같은 펠트 결을 입힌다(몽글 몸통 털에서 뜬 밝기 결을 겹침). 모양과 잉크 자리는 그대로.
   작은 글자는 결을 잘고 옅게 해 얼룩이 획 모양을 덮지 않게 하고, 가장자리에는 같은 결의 보풀을 살짝 둘러
   매끈한 재단선 대신 펠트 끝처럼 보이게 한다(3판 맹검 「획 안 얼룩」 · 「재단선에서 결이 뚝 끊긴다」, 12-04). */
let FELT=null,FUZZ=null;
export const loadFelt=url=>new Promise(res=>{const im=new Image();im.onload=()=>{FELT=im;
  // 보풀 가림막: 결에서 밝은 올만 남긴 알파
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);
  const d=g.getImageData(0,0,c.width,c.height),a=d.data;for(let i=0;i<a.length;i+=4){a[i+3]=Math.max(0,Math.min(255,(a[i]-138)*5));a[i]=a[i+1]=a[i+2]=0}
  g.putImageData(d,0,0);FUZZ=c;res()};im.onerror=()=>res();im.src=url});
/* 획의 바깥 모서리를 둥글린다(글꼴을 그대로 오려 얹은 것처럼 날카로웠다, 셋째 날 미학 맹검, 12-05). 곧은 변의 자리는 그대로다 */
// 결의 세기 s는 캔버스 너비로 잰다. 한 줄 글자는 ink.mjs가 글자 크기에 맞춘 s를 따로 준다(긴 줄의 작은 글자에서 가로획이 사라지지 않게, 12-16)
export const felS=c=>Math.max(.42,Math.min(1,c.width/(260*DPR)));
function soften(c,s=felS(c)){const W=c.width,H=c.height,m=document.createElement('canvas');m.width=W;m.height=H;const g=m.getContext('2d');
  g.filter=`blur(${(2.3*DPR*s).toFixed(2)}px)`;g.drawImage(c,0,0);g.filter='none';
  const d=g.getImageData(0,0,W,H),a=d.data;for(let i=3;i<a.length;i+=4)a[i]=a[i]<100?0:a[i]>156?255:(a[i]-100)*4.55;g.putImageData(d,0,0);
  const q=c.getContext('2d');q.save();q.setTransform(1,0,0,1,0,0);q.globalCompositeOperation='destination-in';q.drawImage(m,0,0);q.restore();return c}
/* 가장자리 안쪽에 위는 밝고 아래는 어두운 결을 주어 도톰하게 보인다 */
function plump(c,s=felS(c)){const W=c.width,H=c.height,q=c.getContext('2d');
  for(const[col,x,y,o]of[['#ffd9b4',1,1.5,.17],['#1a0603',-1,-1.6,.34]]){const e=document.createElement('canvas');e.width=W;e.height=H;const g=e.getContext('2d');
    g.filter=`blur(${(1.1*DPR*s).toFixed(2)}px)`;g.fillStyle=col;g.fillRect(-9,-9,W+18,H+18);g.globalCompositeOperation='destination-out';g.drawImage(c,x*DPR*s,y*DPR*s);
    q.save();q.setTransform(1,0,0,1,0,0);q.globalCompositeOperation='source-atop';q.globalAlpha=o;q.drawImage(e,0,0);q.restore()}
  return c}
export function felted(c,k=.62,s=felS(c)){if(!FELT)return c;const W=c.width,H=c.height;soften(c,s);
  const pat=(g,src)=>{const p=g.createPattern(src,'repeat');p.setTransform(new DOMMatrix().scale(s));return p};
  const t=document.createElement('canvas');t.width=W;t.height=H;const g=t.getContext('2d');
  g.fillStyle=pat(g,FELT);g.fillRect(0,0,W,H);g.globalCompositeOperation='destination-in';g.drawImage(c,0,0);
  const f=document.createElement('canvas');f.width=W;f.height=H;const fg=f.getContext('2d');
  fg.filter=`blur(${(.9*DPR*s).toFixed(2)}px)`;fg.drawImage(c,0,0);fg.filter='none';
  if(FUZZ){fg.globalCompositeOperation='destination-in';fg.fillStyle=pat(fg,FUZZ);fg.fillRect(0,0,W,H)}
  const cg=c.getContext('2d');cg.save();cg.setTransform(1,0,0,1,0,0);
  cg.globalAlpha=k*(.65+.35*s);cg.globalCompositeOperation='overlay';cg.drawImage(t,0,0);plump(c,s);
  cg.globalAlpha=1;cg.globalCompositeOperation='destination-over';cg.drawImage(f,0,0);cg.restore();return c}
/* 잉크 위의 한 점(무게중심에서 가장 가까운 획의 가운데): 손가락 시범이 빈 곳이 아니라 조각 위를 누르게 */
export function inkPoint(c){const W=c.width,H=c.height,d=c.getContext('2d').getImageData(0,0,W,H).data,A=(x,y)=>d[(y*W+x)*4+3];let sx=0,sy=0,n=0;
  for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2)if(A(x,y)>120){sx+=x;sy+=y;n++}
  if(!n)return[W/2/DPR,H/2/DPR];const cx=sx/n,cy=sy/n;let best=1e12,bx=cx,by=cy;
  for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2)if(A(x,y)>200){const q=(x-cx)**2+(y-cy)**2;if(q<best){best=q;bx=x;by=y}}
  const dx=bx-cx,dy=by-cy,L=Math.hypot(dx,dy)||1;let e=0;
  while(e<80){const x=Math.round(bx+dx/L*(e+2)),y=Math.round(by+dy/L*(e+2));if(x<0||y<0||x>=W||y>=H||A(x,y)<=200)break;e+=2}
  return[(bx+dx/L*e/2)/DPR,(by+dy/L*e/2)/DPR]}
/* 여러 색 글자 한 줄(왼쪽 맞춤): 메모의 「나방」에서 바꿀 글자만 코랄로 */
export function glyphs(parts,px,w,h){const c=document.createElement('canvas');c.width=Math.round(w*DPR);c.height=Math.round(h*DPR);c.style.width=w+'px';c.style.height=h+'px';
  const g=c.getContext('2d');g.scale(DPR,DPR);g.font=`760 ${px}px "SUIT Variable"`;g.textBaseline='middle';let x=0;
  for(const[ch,col,sub]of parts){g.fillStyle=col;g.fillText(ch,x,h/2+px*.03);const adv=g.measureText(ch).width;
    // sub: 그 음절에서 한 덩이(아래 또는 오른쪽 모음)만 다른 색으로 덧칠한다. idx를 주면 chunks() 차례(왼쪽부터, 받침은 맨 끝)의 그 덩이들을 칠한다(면의 ㅕ와 ㄴ)
    // at: 작은 크기에서 낱자끼리 닿아 한 덩이로 잡히는 음절(SUIT의 채 · 책은 ㅊ과 ㅐ가 닿는다)은 그 큰 크기에서 가른 덩이를 줄여 덧칠한다
    // neck: 위 ㅇ과 아래 모음이 어느 크기에서나 붙어 한 덩이로 잡히는 음절(SUIT의 오)은 ㅇ의 구멍이 끝난 뒤 처음 잘록해지는 줄부터 아래만 덧칠한다
    if(sub&&sub.neck){const T=document.createElement('canvas');T.width=c.width;T.height=c.height;const q=T.getContext('2d');q.scale(DPR,DPR);q.font=g.font;q.textBaseline='middle';q.fillStyle=sub.col;q.fillText(ch,x,h/2+px*.03);
      const X0=Math.max(0,Math.floor(x*DPR)),X1=Math.min(T.width,Math.ceil((x+adv)*DPR)),W=X1-X0,d=q.getImageData(X0,0,W,T.height).data,rows=[];
      for(let y=0;y<T.height;y++){let runs=0,n=0,on=false;for(let i=0;i<W;i++){const a=d[(y*W+i)*4+3]>110;if(a){n++;if(!on)runs++}on=a}rows.push([runs,n])}
      let y=rows.findIndex(v=>v[0]>=2);while(y>=0&&y<rows.length&&rows[y][0]>=2)y++;let wide=0;for(let k=0;k<y;k++)wide=Math.max(wide,rows[k][1]);while(y>0&&y<rows.length&&rows[y][1]>wide*.5)y++;
      if(y>0&&y<rows.length){q.clearRect(0,0,w,y/DPR);g.drawImage(T,0,0,w,h)}}
    else if(sub){const S=Math.ceil(px*1.6),R=sub.at?sub.at/px:1,P=chunks(ch,px*R,sub.col,S*R),k=sub.pick==='bottom'?3:2;
      const pk=sub.idx?sub.idx.map(i=>P[i]).filter(Boolean):[P.reduce((a,b)=>b.box[k]>a.box[k]?b:a)];
      if(R===1)pk.forEach(v=>g.drawImage(v.c,x+adv/2-S/2,h/2-S/2,S,S));
      else{const T=document.createElement('canvas');T.width=c.width;T.height=c.height;const q=T.getContext('2d');q.scale(DPR,DPR);
        pk.forEach(v=>[[0,0],[-.5,0],[.5,0],[0,-.5],[0,.5]].forEach(([dx,dy])=>q.drawImage(v.c,x+adv/2-S/2+dx,h/2-S/2+dy,S,S)));
        q.globalCompositeOperation='source-in';q.font=g.font;q.textBaseline='middle';q.fillStyle=sub.col;q.fillText(ch,x,h/2+px*.03);g.drawImage(T,0,0,w,h)}}
    x+=adv}return c}
/* 처음 한 번 동작을 보여 주는 손가락(손끝이 가리키는 점이 기준) */
/* 손은 몽글과 같은 펠트 결의 크림색 손이다. 테두리는 옅은 갈색(4판 맹검: 새하얀 손과 굵은 검정 외곽선이 기성 튜토리얼 스티커 같았다, 12-04) */
let HANDC=null;
export function handEl(){
  if(!HANDC){const c=document.createElement('canvas');c.width=40*DPR;c.height=48*DPR;const g=c.getContext('2d');g.scale(DPR,DPR);
    const rr=(x,y,w,h,r)=>g.roundRect?g.roundRect(x,y,w,h,r):g.rect(x,y,w,h);
    const path=()=>{g.beginPath();for(const[x,y,w,h,r]of[[11,2,9,27,4.5],[19,14,8.5,17,4.25],[26.5,17,8,16,4],[11,21,23.5,22,8]])rr(x,y,w,h,r);
      g.save();g.translate(7.5,31);g.rotate(-32*Math.PI/180);g.translate(-7.5,-31);rr(3,23,9,16,4.5);g.restore()};
    path();g.lineJoin='round';g.lineWidth=3;g.strokeStyle='#86705c';g.stroke();g.fillStyle='#F5ECDF';g.fill();
    HANDC=felted(c,.55)}
  const c=document.createElement('canvas');c.width=HANDC.width;c.height=HANDC.height;c.getContext('2d').drawImage(HANDC,0,0);return c}

/* 글자 하나를 이어진 획 덩이로 가른다(가 = ㄱ ㅏ, 방 = ㅂ ㅏ ㅇ, 빵 = ㅂ ㅂ ㅏ ㅇ). 왼쪽부터, 아래 받침은 맨 끝 */
export function chunks(ch,px,color,size){
  const full=glyph(ch,px,color,size),W=full.width,d=full.getContext('2d').getImageData(0,0,W,W).data,lab=new Uint8Array(W*W),out=[];let n=0;
  for(let i=0;i<W*W;i++){if(lab[i]||d[i*4+3]<9)continue;n++;const q=[i];lab[i]=n;let x0=W,y0=W,x1=0,y1=0,c=0;
    while(q.length){const p=q.pop(),x=p%W,y=(p-x)/W;c++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(const o of[x?p-1:-1,x<W-1?p+1:-1,p-W,p+W])if(o>=0&&o<W*W&&!lab[o]&&d[o*4+3]>8){lab[o]=n;q.push(o)}}
    if(c>60)out.push({n,box:[x0/DPR,y0/DPR,(x1+1)/DPR,(y1+1)/DPR]})}
  // 한 덩이에 굵은 세로 줄기가 셋 이상이면(SUIT의 면은 ㅁ과 ㅕ가 붙어 그려진다) 둘째 줄기의 오른쪽 끝에서 가른다
  out.slice().forEach(o=>{const X0=Math.round(o.box[0]*DPR),X1=Math.round(o.box[2]*DPR),Y0=Math.round(o.box[1]*DPR),Y1=Math.round(o.box[3]*DPR),col=[];
    for(let x=X0;x<X1;x++){let c=0;for(let y=Y0;y<Y1;y++){const i=y*W+x;if(lab[i]===o.n&&d[i*4+3]>120)c++}col.push(c)}
    const T=Math.max(...col)*.5,runs=[];let on=false;col.forEach((c,i)=>{if(c>=T){if(on)runs[runs.length-1][1]=i;else{runs.push([i,i]);on=true}}else on=false});
    if(runs.length<3)return;const cut=X0+runs[1][1]+1,m=++n,bb=[[W,W,0,0],[W,W,0,0]];
    for(let y=Y0;y<Y1;y++)for(let x=X0;x<X1;x++){const i=y*W+x;if(lab[i]!==o.n)continue;const k=x>=cut?1:0,b=bb[k];if(k)lab[i]=m;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
    const bx=b=>[b[0]/DPR,b[1]/DPR,(b[2]+1)/DPR,(b[3]+1)/DPR];o.box=bx(bb[0]);out.push({n:m,box:bx(bb[1])})});
  // ㅔ(ㅖ)의 왼쪽 획은 짧은 가로획이 앞 자음 쪽으로 뻗어, SUIT의 케 · 게에서는 ㅋ · ㄱ과 닿아 한 덩이로 그려진다(열두째 날).
  // 그 음절의 덩이에서 오른쪽 끝의 키 큰 기둥을 찾고, 기둥 바로 왼쪽에 잉크가 있는 줄(짧은 획)을 따라 왼쪽으로 가다가 세로 잉크가 획 두께를 넘는 칸(앞 자음이 닿는 곳)에서 멈춘다.
  // 기둥과 그 짧은 획만 떼어 ㅓ 모양 조각으로 가른다. 멈출 칸 없이 덩이 왼쪽 끝까지 가면(메의 ㅓ처럼 이미 따로인 조각) 건드리지 않는다
  {const L=ch.length,lo=Math.min(...out.map(o=>o.box[0])),hi=Math.max(...out.map(o=>o.box[2])),cx=o=>(o.box[0]+o.box[2])/2;
    out.slice().forEach(o=>{const si=Math.min(L-1,Math.max(0,Math.floor((cx(o)-lo)/((hi-lo)/L||1)))),k=ch.charCodeAt(si)-0xAC00;
      if(!(k>=0&&k<11172&&[5,7].includes(Math.floor((k%588)/28))))return;
      const X0=Math.round(o.box[0]*DPR),X1=Math.round(o.box[2]*DPR),Y0=Math.round(o.box[1]*DPR),Y1=Math.round(o.box[3]*DPR),A=i=>lab[i]===o.n&&d[i*4+3]>120,col=[];
      for(let x=X0;x<X1;x++){let c=0;for(let y=Y0;y<Y1;y++)if(A(y*W+x))c++;col.push(c)}
      const m=Math.max(...col);if(m<(Y1-Y0)*.85)return;let s0=X1-1;while(s0>X0&&col[s0-X0]<m*.8)s0--;while(s0>X0&&col[s0-1-X0]>=m*.8)s0--;if(s0<=X0+4)return;
      const band=[];for(let y=Y0;y<Y1;y++)if(A(y*W+s0-3))band.push(y);if(!band.length)return;
      const b0=band[0],b1=band[band.length-1],bh=b1-b0+1;let cut=-1;for(let x=s0-1;x>X0;x--)if(col[x-X0]>bh*1.5+2){cut=x+1;break}
      if(cut<0||cut-X0<(X1-s0))return;const id=++n,bb=[[W,W,0,0],[W,W,0,0]];
      for(let y=Y0;y<Y1;y++)for(let x=X0;x<X1;x++){const i=y*W+x;if(lab[i]!==o.n)continue;const j=x>=cut&&(x>=s0||(y>=b0-3&&y<=b1+3))?1:0,b=bb[j];if(j)lab[i]=id;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
      const bx=b=>[b[0]/DPR,b[1]/DPR,(b[2]+1)/DPR,(b[3]+1)/DPR];o.box=bx(bb[0]);out.push({n:id,box:bx(bb[1])})})}
  // 가로 모음 아래에 받침이 오는 음절(SUIT의 국)은 위 자음, 가로 모음, 받침이 서로 닿아 글자 높이만 한 한 덩이로 그려진다.
  // 그런 덩이에서 줄마다 잉크 폭을 재어 넓은 가로 띠가 셋이면 둘째와 셋째 띠의 위 끝에서 세 조각으로 가른다(ㄹ처럼 띠가 셋인 자음이 홀로 있는 덩이는 글자 높이에 못 미쳐 건드리지 않는다).
  // 띠는 불투명한 줄로만 잰다(흐린 윗변까지 띠로 잡으면 위 조각의 획 끝이 아래 조각에 혹처럼 붙었다). 가르는 줄 바로 위 네 줄에서는 위 조각의 획이 지나는 칸(여섯 줄 위에서 잰 칸)만 위 조각에 남기고,
  // 나머지(아래 띠의 흐린 윗변과 반 픽셀 높은 띠 끝)는 아래 조각에 붙인다. 위 조각에 남으면 조각을 떼어 옮길 때 실선처럼 따라다녔다(열한째 날 굽기 참고 그림)
  {const L=ch.length,lo=Math.min(...out.map(o=>o.box[0])),hi=Math.max(...out.map(o=>o.box[2])),cx=o=>(o.box[0]+o.box[2])/2;
    out.slice().forEach(o=>{const si=Math.min(L-1,Math.max(0,Math.floor((cx(o)-lo)/((hi-lo)/L||1)))),k=ch.charCodeAt(si)-0xAC00;
      if(!(k>=0&&k<11172&&k%28&&[8,12,13,17,18].includes(Math.floor((k%588)/28))&&o.box[3]-o.box[1]>px*.7))return;
      const X0=Math.round(o.box[0]*DPR),X1=Math.round(o.box[2]*DPR),Y0=Math.round(o.box[1]*DPR),Y1=Math.round(o.box[3]*DPR),rw=[];
      for(let y=Y0;y<Y1;y++){let c=0;for(let x=X0;x<X1;x++){const i=y*W+x;if(lab[i]===o.n&&d[i*4+3]>200)c++}rw.push(c)}
      const T=Math.max(...rw)*.6,bands=[];let on=false;rw.forEach((c,i)=>{if(c>T){if(on)bands[bands.length-1][1]=i;else{bands.push([i,i]);on=true}}else on=false});
      if(bands.length!==3)return;const cuts=[Y0+bands[1][0],Y0+bands[2][0]],ids=[o.n,++n,++n],bb=ids.map(()=>[W,W,0,0]),
        legs=cuts.map(c=>{const m=new Uint8Array(W);for(let x=X0;x<X1;x++){const i=(c-6)*W+x;if(lab[i]===o.n&&d[i*4+3]>60)for(let k=Math.max(0,x-2);k<=Math.min(W-1,x+2);k++)m[k]=1}return m});
      for(let y=Y0;y<Y1;y++)for(let x=X0;x<X1;x++){const i=y*W+x;if(lab[i]!==o.n)continue;let j=y>=cuts[1]?2:y>=cuts[0]?1:0;if(j<2&&cuts[j]-y<=4&&!legs[j][x])j++;
        lab[i]=ids[j];const b=bb[j];if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
      const bx=b=>[b[0]/DPR,b[1]/DPR,(b[2]+1)/DPR,(b[3]+1)/DPR];o.box=bx(bb[0]);out.push({n:ids[1],box:bx(bb[1])},{n:ids[2],box:bx(bb[2])})})}
  // ㅎ은 꼭지(가로획에 붙은 짧은 획)와 동그라미가 떨어져 그려지지만 한 글자다. 첫소리가 ㅎ인 글자에서는 꼭지 바로 아래의 동그라미를 꼭지 덩이에 붙인다
  {const L=ch.length,lo=Math.min(...out.map(o=>o.box[0])),hi=Math.max(...out.map(o=>o.box[2])),cx=o=>(o.box[0]+o.box[2])/2;
    [...ch].forEach((s,i)=>{const k=s.charCodeAt(0)-0xAC00;if(s!=='ㅎ'&&!(k>=0&&k<11172&&Math.floor(k/588)===18))return;
      const a0=lo+(hi-lo)*i/L,a1=lo+(hi-lo)*(i+1)/L,A=out.filter(o=>cx(o)>=a0&&cx(o)<=a1&&o.box[3]-o.box[1]<px*.3).sort((a,b)=>a.box[1]-b.box[1])[0];if(!A)return;
      const B=out.find(o=>o!==A&&o.box[1]>=A.box[3]-1&&o.box[1]-A.box[3]<px*.15&&o.box[0]>=A.box[0]-2&&o.box[2]<=A.box[2]+2);if(!B)return;
      for(let j=0;j<W*W;j++)if(lab[j]===B.n)lab[j]=A.n;A.box=[Math.min(A.box[0],B.box[0]),A.box[1],Math.max(A.box[2],B.box[2]),Math.max(A.box[3],B.box[3])];out.splice(out.indexOf(B),1)})}
  out.forEach(o=>{const c=document.createElement('canvas');c.width=c.height=W;c.style.width=c.style.height=size+'px';const g=c.getContext('2d'),im=full.getContext('2d').getImageData(0,0,W,W),a=im.data;
    for(let i=0;i<W*W;i++)if(lab[i]!==o.n)a[i*4+3]=0;g.putImageData(im,0,0);o.c=c});
  // 받침은 끝 글자 자리(가로로 마지막 몫)에서 가장 아래 덩이다(라면의 ㄴ)
  const L=ch.length,my=o=>o.box[1]+o.box[3],cx=o=>(o.box[0]+o.box[2])/2,lo=Math.min(...out.map(o=>o.box[0])),hi=Math.max(...out.map(o=>o.box[2])),
    tail=out.filter(o=>cx(o)>lo+(hi-lo)*(L-1)/L),last=(ch.charCodeAt(L-1)-0xAC00)%28&&tail.length?tail.reduce((a,b)=>my(b)>my(a)?b:a):null,row=out.filter(o=>o!==last).sort((a,b)=>a.box[0]-b.box[0]);
  return last?[...row,last]:row}
/* 조각이 들어갈 빈자리: 판의 천을 눌러 놓은 자국처럼, 같은 모양을 짙은 베이지로 깔고 위쪽 안에 그늘을 준다 */
export function dent(lo,hi){soften(lo);soften(hi);const g=lo.getContext('2d');g.save();g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-atop';g.filter=`blur(${1.6*DPR}px)`;g.drawImage(hi,0,2.4*DPR);g.restore();return lo}
/* 화면을 읽어 주는 도구와 자판으로 쓰는 사람에게 줄 이름과 누르기 */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const DOUBLE = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
export const jamoOf = (ch) => { const n = ch.codePointAt(0) - 0xac00; if (n < 0 || n > 11171) return [ch]; const last = JONG[n % 28].trim(); return [CHO[Math.floor(n / 588)], JUNG[Math.floor((n % 588) / 28)], ...(last ? [last] : [])]; };
// 글자 만들기의 조각 이름. 조각 차례(왼쪽부터, 받침은 맨 끝)가 낱자 차례와 맞을 때만 낱자로 부르고, 아니면 만들 글자로 부른다
export function pieceName(word, idx, total) {
  const split = [...word].flatMap(jamoOf).flatMap((j) => (DOUBLE[j] ? [DOUBLE[j], DOUBLE[j]] : [j]));
  return split.length === total ? idx.map((i) => split[i]).join(' ') : word;
}
export const wordOf = (p) => (typeof p === 'string' ? p : [...p].map((x) => (typeof x === 'string' ? x : x?.ch ?? x?.[0] ?? '')).join(''));
export function pressKey(node, go) {
  node.addEventListener('keydown', (e) => { if (e.target === node && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(); } });
}
