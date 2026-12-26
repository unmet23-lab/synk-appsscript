// PULSE 그림에서 볼 곳 찾기(2026-12-25). 문은 세로(9:16)라 가로 그림은 가운데만 보이는데, 제품이나 사람이 옆으로 비켜 있으면 반쯤 잘린다.
// 작은 사본에서 윤곽이 뚜렷한 세로줄을 세어, 문 폭만큼의 칸이 가장 많이 담는 자리를 고른다.
// 눈 갈 곳이 한 칸에 뚜렷이 모인 그림만 옮긴다(열에 일곱 이상). 공장이나 거리처럼 곳곳이 촘촘한 그림은 짐작하지 않고 가운데를 보인다.
const WIDE=64,TALL=40;

// data는 RGBA(가로 w, 세로 h), part는 보이는 폭의 몫(0~1). 돌려주는 값은 보일 칸의 가운데 자리(0~1).
export function focusOf(data,w,h,part){
  if(!(part>0&&part<.94)||!(w>4&&h>4))return .5;
  const at=(x,y,c)=>data[(y*w+x)*4+c],luma=(x,y)=>.299*at(x,y,0)+.587*at(x,y,1)+.114*at(x,y,2),warm=(x,y)=>at(x,y,0)-at(x,y,2),cols=new Array(w).fill(0);
  for(let x=1;x<w-1;x++)for(let y=1;y<h-1;y++){
    const edge=Math.abs(luma(x+1,y)-luma(x-1,y))+Math.abs(luma(x,y+1)-luma(x,y-1))+.5*(Math.abs(warm(x+1,y)-warm(x-1,y))+Math.abs(warm(x,y+1)-warm(x,y-1)));
    if(edge>26)cols[x]+=edge-26; // 천의 결과 빛의 번짐은 세지 않는다
  }
  const calm=[...cols].sort((a,b)=>a-b)[Math.floor(w*.3)],strong=cols.map(value=>Math.max(0,value-calm)),whole=strong.reduce((sum,value)=>sum+value,0);if(!(whole>0))return .5;
  const wide=Math.max(2,Math.round(part*w)),last=w-wide,score=from=>{let sum=0,lean=0;for(let i=0;i<wide;i++){const value=strong[from+i];sum+=value;lean+=value*(i+.5);}const off=sum?Math.abs(lean/sum/wide-.5):0;return sum/whole-off*.22-Math.abs((from+wide/2)/w-.5)*.06;};
  const middle=Math.round(last/2),share=from=>strong.slice(from,from+wide).reduce((sum,value)=>sum+value,0)/whole;
  let best=middle,top=score(middle);for(let from=0;from<=last;from++){const now=score(from);if(now>top){top=now;best=from;}}
  return share(best)>=.7&&share(best)-share(middle)>=.15?(best+wide/2)/w:.5;
}
// 다 받은 그림(img)에서 볼 곳. 읽지 못하면 가운데다.
export function focusIn(img,part){
  try{
    const canvas=img.ownerDocument.createElement('canvas');canvas.width=WIDE;canvas.height=TALL;const pen=canvas.getContext('2d',{willReadFrequently:true});
    pen.drawImage(img,0,0,WIDE,TALL);return focusOf(pen.getImageData(0,0,WIDE,TALL).data,WIDE,TALL,part);
  }catch{return .5;}
}
