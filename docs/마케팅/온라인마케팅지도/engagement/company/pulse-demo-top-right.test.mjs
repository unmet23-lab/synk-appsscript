import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 예시 프로젝트(?demo=film) 안 의뢰서의 오른쪽 위 줄(「적은 내용」 · 「나중에 이어서」)이 예시 막대에 가리지 않는다(12-17).
// 하늘 판 의뢰서는 film.css의 `.sx-q[data-act] .sx-q-top-right`가 높이를 더 좁게 집어, film-legacy.css의 예시용
// `html.has-demo-nav .sx-q-top-right`를 이겼다. 그래서 넓은 화면은 반쯤, 좁은 화면은 통째로 막대 뒤에 숨었다(12-04부터).
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8').replace(/\r\n/g,'\n');
const NARROW='@media (max-width:820px),(max-aspect-ratio:1/1){';

// 맨 바깥(미디어 질의 밖)과 좁은 화면 질의 블록 안의 글을 따로 꺼낸다. 블록 끝은 중괄호 짝으로 찾는다.
function split(css){
  const outer=[],narrow=[];let i=0;
  while(i<css.length){
    const at=css.indexOf('@media',i);
    if(at<0){outer.push(css.slice(i));break;}
    outer.push(css.slice(i,at));
    const open=css.indexOf('{',at);let depth=1,j=open+1;
    while(depth&&j<css.length){if(css[j]==='{')depth++;else if(css[j]==='}')depth--;j++;}
    if(css.slice(at,open+1)===NARROW)narrow.push(css.slice(open+1,j-1));
    i=j;
  }
  return {outer:outer.join(''),narrow:narrow.join('\n')};
}
const topOf=(text,selector)=>{
  const at=text.lastIndexOf(selector+'{');
  if(at<0)return null;
  const m=/top:([^;}]+)/.exec(text.slice(at,text.indexOf('}',at)));
  return m?m[1].trim():null;
};

test('예시 안 하늘 판 의뢰서의 오른쪽 위 줄은 하늘 판 높이에 예시 막대 높이를 더한 자리에 선다', () => {
  const film=split(read('film.css')),legacy=split(read('film-legacy.css'));
  const act='.sx-q[data-act] .sx-q-top-right',demo='html.has-demo-nav .sx-q[data-act] .sx-q-top-right';
  const wide=topOf(film.outer,act),narrow=topOf(film.narrow,act);
  assert.ok(wide&&narrow,'film.css에 하늘 판 오른쪽 위 줄의 넓은 · 좁은 화면 높이가 있다');
  assert.equal(topOf(legacy.outer,demo),`calc(var(--demo-bar) + ${wide})`,'넓은 화면: 하늘 판 높이 + 예시 막대');
  assert.equal(topOf(legacy.narrow,demo),`calc(var(--demo-bar) + ${narrow})`,'좁은 화면: 하늘 판 높이 + 예시 막대');
});

test('예시용 규칙이 하늘 판 규칙보다 한 칸 더 좁고, 좁은 화면 규칙이 넓은 화면 규칙 뒤에 온다', () => {
  // 하늘 판 규칙(클래스 둘 + 속성 하나)보다 특이성이 높아야 film-legacy.css가 이긴다: html 요소 하나가 더 붙는다.
  const raw=read('film-legacy.css');
  const wideAt=raw.indexOf('\nhtml.has-demo-nav .sx-q[data-act] .sx-q-top-right{'),narrowAt=raw.indexOf('\n  html.has-demo-nav .sx-q[data-act] .sx-q-top-right{');
  assert.ok(wideAt>0&&narrowAt>wideAt,'같은 특이성이라 좁은 화면 규칙이 뒤에 있어야 좁은 화면에서 이긴다');
  // 예시 밖 손님 의뢰서는 그대로다: 예시용 규칙은 모두 html.has-demo-nav 아래에만 있다.
  for(const line of raw.split('\n').filter(l=>l.includes('.sx-q[data-act] .sx-q-top-right')))assert.match(line,/^\s*html\.has-demo-nav /);
});
