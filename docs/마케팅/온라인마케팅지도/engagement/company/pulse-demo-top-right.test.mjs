import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 예시 프로젝트(?demo=film) 안 의뢰서의 오른쪽 위 줄(「적은 내용」 · 「나중에 이어서」)이 예시 막대에 가리지 않는다(12-17).
// 하늘 판 의뢰서는 film.css의 `.sx-q[data-act] .sx-q-top-right`가 높이를 더 좁게 집어, film-legacy.css의 예시용
// `html.has-demo-nav .sx-q-top-right`를 이겼다. 그래서 넓은 화면은 반쯤, 좁은 화면은 통째로 막대 뒤에 숨었다(12-04부터).
// 예시용 높이는 하늘 판 높이를 따라가야 하므로, 이 시험은 두 파일의 규칙을 읽어 서로 맞는지 본다.
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8').replace(/\r\n/g,'\n');
const NARROW='(max-width:820px),(max-aspect-ratio:1/1)';
const WIDE='(min-width:821px) and (min-aspect-ratio:10001/10000)'; // 좁은 화면 질의의 정확한 여집합
const ACT_ROW='.sx-q[data-act] .sx-q-top-right',DEMO_ROW='html.has-demo-nav '+ACT_ROW;
const ACT_CREDITS='.sx-q[data-act] .sx-q-credits',DEMO_CREDITS='html.has-demo-nav '+ACT_CREDITS;
const ACT_TOP='.sx-q[data-act] .sx-q-top';

// 주석을 지우고 규칙을 파일 차례대로 꺼낸다. @media 안은 그 질의를 달고 들어가고, 다른 @규칙(@font-face 등)은 건너뛴다.
const norm=s=>s==null?null:s.replace(/\s+/g,' ').trim();
const flat=s=>s==null?null:s.replace(/\s+/g,'');
function blockEnd(s,open){let depth=1,j=open+1;while(depth&&j<s.length){if(s[j]==='{')depth++;else if(s[j]==='}')depth--;j++;}return j;}
function parse(s,media,out){
  let i=0;
  while(i<s.length){
    const open=s.indexOf('{',i);if(open<0)break;
    const prelude=s.slice(i,open).trim(),end=blockEnd(s,open),body=s.slice(open+1,end-1);
    if(prelude.startsWith('@media'))parse(body,prelude.slice(6).trim(),out);
    else if(!prelude.startsWith('@'))out.push({media,selectors:prelude.split(',').map(norm),body,at:out.length});
    i=end;
  }
  return out;
}
const rules=name=>parse(read(name).replace(/\/\*[\s\S]*?\*\//g,''),null,[]);
const decl=(rule,prop)=>{let value=null;for(const d of rule.body.split(';')){const k=d.indexOf(':');if(k>0&&d.slice(0,k).trim()===prop)value=d.slice(k+1).trim();}return value;};
// 선택자가 정확히 같은 규칙만 고른다(더 좁게 한정한 다른 규칙이 섞이지 않게). media는 null(맨 바깥)이나 질의 글.
const pick=(list,selector,media)=>list.filter(r=>r.selectors.includes(selector)&&flat(r.media)===flat(media));
// 같은 범위에서 그 속성을 마지막으로 정한 규칙(같은 특이성이면 뒤가 이긴다).
const lastRule=(list,selector,media,prop)=>pick(list,selector,media).filter(r=>decl(r,prop)!=null).at(-1)||null;
const value=(list,selector,media,prop)=>{const r=lastRule(list,selector,media,prop);return r?decl(r,prop):null;};
// 단순 선택자의 특이성(아이디, 클래스와 속성과 가상 클래스, 요소)을 한 수로 센다.
function specificity(sel){
  let a=0,b=0,c=0;
  const rest=sel.replace(/::?[\w-]+(\([^)]*\))?/g,m=>{if(m.startsWith('::'))c++;else b++;return ' ';})
    .replace(/\[[^\]]*\]/g,()=>{b++;return ' ';}).replace(/#[\w-]+/g,()=>{a++;return ' ';}).replace(/\.[\w-]+/g,()=>{b++;return ' ';});
  c+=(rest.match(/(^|[\s>+~])[a-z][\w-]*/gi)||[]).length;
  return a*10000+b*100+c;
}

test('예시 안 넓은 화면: 오른쪽 위 줄은 하늘 판 높이에 예시 막대 높이를 더한 자리에 선다', () => {
  const film=rules('film.css'),legacy=rules('film-legacy.css');
  const wide=value(film,ACT_ROW,null,'top');
  assert.ok(wide,'film.css에 하늘 판 오른쪽 위 줄의 넓은 화면 높이가 있다');
  assert.equal(value(legacy,DEMO_ROW,null,'top'),`calc(var(--demo-bar) + ${wide})`);
  assert.ok(specificity(DEMO_ROW)>specificity(ACT_ROW),'예시용 규칙이 하늘 판 규칙보다 특이성이 높아야 film-legacy.css가 이긴다');
});

test('예시 안 좁은 화면: 오른쪽 위 줄은 머리줄을 기준으로 서서 의뢰서를 내려도 자리가 그대로다', () => {
  // 좁은 화면의 하늘 판 머리줄은 position:fixed이고, 내리면 흐림(backdrop-filter)이 붙어 안쪽 고정 요소의 기준이 머리줄로 바뀐다.
  // 예시에서는 머리줄이 막대만큼 내려와 있어, 화면 기준 높이를 주면 내린 뒤 그만큼 더 내려가 단계 글과 겹쳤다(검수 P2-1).
  const film=rules('film.css'),legacy=rules('film-legacy.css');
  const narrow=value(film,ACT_ROW,NARROW,'top');
  assert.ok(narrow,'film.css에 하늘 판 오른쪽 위 줄의 좁은 화면 높이가 있다');
  assert.equal(value(film,ACT_TOP,NARROW,'position'),'fixed','머리줄이 자리를 가진 상자여야 absolute 자식이 머리줄을 기준으로 선다');
  assert.equal(value(legacy,DEMO_ROW,NARROW,'position'),'absolute');
  assert.equal(value(legacy,DEMO_ROW,NARROW,'top'),narrow,'머리줄 기준이라 하늘 판과 같은 높이');
  // 맨 바깥 예시용 규칙과 특이성이 같으므로 좁은 화면 규칙이 파일에서 뒤에 와야 좁은 화면에서 이긴다.
  assert.ok(lastRule(legacy,DEMO_ROW,NARROW,'top').at>lastRule(legacy,DEMO_ROW,null,'top').at);
});

test('예시 안 넓은 화면: 「적은 내용」 판도 같은 만큼 내려 두 단추를 덮지 않고, 좁은 화면의 아래 판은 그대로다', () => {
  const film=rules('film.css'),legacy=rules('film-legacy.css');
  const top=value(film,ACT_CREDITS,null,'top');
  assert.ok(top,'film.css에 넓은 화면 판의 높이가 있다');
  assert.equal(value(film,ACT_CREDITS,NARROW,'top'),'auto','좁은 화면 판은 아래에서 올라온다');
  assert.equal(value(legacy,DEMO_CREDITS,WIDE,'top'),`calc(var(--demo-bar) + ${top})`);
  // 맨 바깥에 두면 특이성이 높아 좁은 화면의 top:auto를 이겨 아래 판이 위로 붙는다(검수 P2-2의 주의).
  assert.equal(pick(legacy,DEMO_CREDITS,null).length,0);
  assert.equal(pick(legacy,DEMO_CREDITS,NARROW).length,0);
});

test('하늘 판 의뢰서를 겨눈 film-legacy.css 규칙은 모두 예시 안에서만 닿는다', () => {
  const act=rules('film-legacy.css').flatMap(r=>r.selectors).filter(s=>s.includes('[data-act]'));
  assert.ok(act.length>=3);
  for(const s of act)assert.match(s,/^html\.has-demo-nav /,`예시 밖 손님 화면은 그대로여야 한다: ${s}`);
});

// 12-19 리허설: 줄 전체를 mask로 지워 남색 바탕까지 투명해지고, 뒤의 흰 첫 화면이 오른쪽 끝에 비쳤다.
test('예시 줄은 끝까지 남색이고, 좁은 화면에서는 「나가기」가 오른쪽 끝에 늘 보인다', () => {
  const list=rules('film-legacy.css'),bar=list.filter(r=>r.selectors.some(s=>s.startsWith('.sx-demo-nav')));
  for(const r of bar)assert.doesNotMatch(r.body,/mask/,r.selectors.join());
  assert.equal(value(list,'.sx-demo-nav',null,'background'),'#0A2040');
  const leave='.sx-demo-nav [data-proto-leave]',narrow='(max-width:820px)';
  assert.equal(value(list,leave,narrow,'position'),'sticky');assert.equal(value(list,leave,narrow,'right'),'calc(-1*var(--sx-m))');
  assert.equal(value(list,leave,narrow,'background'),value(list,'.sx-demo-nav',null,'background'),'밑으로 지나가는 글을 같은 남색으로 가린다');
});
