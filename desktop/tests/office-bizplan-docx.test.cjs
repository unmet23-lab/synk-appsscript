'use strict';
/* 지은 계획서를 Word(.docx)로 짓기(사업계획서_설계.md 14.4 「내보내기의 약속(4c)」) */
const test=require('node:test');
const assert=require('node:assert/strict');
const ox=require('../src/office-ooxml.cjs');
const {buildDocx}=require('../src/office-bizplan-docx.cjs');

const page=(o={})=>({part:'기',name:'왜 필요한가',title:'아침을 거르는 직장인',head:'바쁜 직장인은 아침을 거릅니다.',lead:'시중 그래놀라는 설탕이 많습니다.',body:[],
  nums:[],tables:[],gaps:[],end:'',why:['까닭은 싣지 않는다'],cites:[{field:'head',kind:'plan',n:1,quote:'근거도 싣지 않는다'}],empty:false,...o});

test('요약본: 쪽 머리 · 작은 제목 · 큰 줄 · 첫 줄 · 큰 숫자 · 표 · 채울 곳 · 끝 줄을 화면 차례로 싣고, 다시 열면 글이 같다', () => {
  const pages=[
    page({nums:[{value:'62%',label:'아침을 거르는 비율',calc:null},{value:'5,700원',label:'한 봉지에 남는 돈',calc:{a:'9,800원',op:'-',b:'4,100원'}}],
      tables:[{caption:'한 봉지 셈',cols:['항목','금액'],rows:[['파는 값','9,800원'],['배송']]}],gaps:[{label:'불편을 겪는 사람 수',hint:'몇 명인지 넣어 주세요.'}],end:'그래서 & <매일> 먹을 그래놀라가 필요합니다.'}),
    page({part:'승',failed:true}),
    page({part:'전',head:'',lead:'',empty:true}),
    page({part:'결',name:'누가 하고',title:'누가 하고',head:'대표가 직접 굽습니다.',lead:''}),
  ];
  const r=buildDocx(pages,{use:'summary'});
  assert.deepEqual([r.shown,r.skipped],[2,2],'짓지 못한 쪽과 빈 쪽은 뺀다');
  const doc=ox.docxDocument(r.buf);
  assert.equal(ox.wellFormed(doc.xml),true);
  const texts=doc.paragraphs.map(p=>p.text);
  assert.deepEqual(texts,r.texts);
  assert.deepEqual(texts,['01 · 기 · 왜 필요한가','아침을 거르는 직장인','바쁜 직장인은 아침을 거릅니다.','시중 그래놀라는 설탕이 많습니다.',
    '62%','아침을 거르는 비율','5,700원','한 봉지에 남는 돈','셈: 9,800원 - 4,100원','한 봉지 셈','항목','금액','파는 값','9,800원','배송','—','',
    '채울 곳 · 불편을 겪는 사람 수','몇 명인지 넣어 주세요.','그래서 & <매일> 먹을 그래놀라가 필요합니다.',
    '04 · 결 · 누가 하고','대표가 직접 굽습니다.'],'쪽 번호는 화면의 번호 그대로, 같은 이름의 작은 제목은 한 번');
  assert.doesNotMatch(doc.xml,/까닭은 싣지|근거도 싣지/);
  // 둘째로 실은 쪽은 쪽을 넘겨 시작한다
  assert.equal((doc.xml.match(/<w:pageBreakBefore\/>/g)||[]).length,1);
  assert.doesNotMatch(doc.xml,/<w:background/,'흰 종이에는 바탕색이 없다');
  // 큰 줄은 문서 구조(탐색 창)에 잡힌다
  assert.match(doc.zip.text('word/styles.xml'),/w:styleId="SolioHead">[\s\S]*?<w:outlineLvl w:val="0"\/>/);
  // 테두리 요소는 스키마 차례(top · left · bottom · right)다
  const ORDER=['top','left','bottom','right','between','bar'];
  for(const m of doc.zip.text('word/styles.xml').matchAll(/<w:(?:pBdr|tblBorders)>([\s\S]*?)<\/w:(?:pBdr|tblBorders)>/g)){
    const seen=[...m[1].matchAll(/<w:(\w+) /g)].map(x=>x[1]).filter(x=>ORDER.includes(x)).map(x=>ORDER.indexOf(x));
    assert.deepEqual(seen,[...seen].sort((a,b)=>a-b),m[0]);
  }
  assert.deepEqual(doc.zip.names().sort(),['[Content_Types].xml','_rels/.rels','word/_rels/document.xml.rels','word/document.xml','word/settings.xml','word/styles.xml']);
});

test('제출본은 쪽 머리에 기승전결이 없고, 어두운 바탕은 바탕색과 밝은 글이다. 실을 쪽이 없으면 짓지 않는다', () => {
  const sub=buildDocx([page({part:1,name:'1. 문제 인식',title:'1. 문제 인식',body:['문단 하나.','문단 둘.']})],{use:'submit',paper:'dark'});
  const doc=ox.docxDocument(sub.buf);
  assert.deepEqual(doc.paragraphs.map(p=>p.text).slice(0,2),['01 · 1. 문제 인식','바쁜 직장인은 아침을 거릅니다.']);
  assert.match(doc.xml,/<w:background w:color="0B0B0C"\/>/);
  assert.match(doc.zip.text('word/settings.xml'),/<w:displayBackgroundShape\/>/);
  assert.match(doc.zip.text('word/styles.xml'),/<w:rPrDefault><w:rPr><w:rFonts[^>]*\/><w:color w:val="F3F1EC"\/>/);
  assert.deepEqual(buildDocx([page({failed:true})]),{buf:null,texts:[],shown:0,skipped:1});
  assert.equal(buildDocx([page({head:'',lead:'',gaps:[{label:'채울 것',hint:''}]})]).shown,0,'채울 곳만 있는 쪽은 실을 쪽이 아니다');
});

test('출처 번호: 표 제목에는 표 인용의 번호만, 줄 인용의 번호는 그 줄 첫 칸 끝에 단다(화면 최종 검수 P1)', () => {
  const t={caption:'두 구의 구독자',cols:['구','구독자'],rows:[['은하구','120명'],['별빛구','94명']]};
  const src=(field,s)=>({field,kind:'plan',n:1,quote:'은하구 구독자는 120명입니다',src:s});
  const textsOf=pages=>{const r=buildDocx(pages);const texts=ox.docxDocument(r.buf).paragraphs.map(p=>p.text);assert.deepEqual(texts,r.texts);return texts.slice(4);};
  // 한 줄에만 출처가 있으면 그 줄에만 번호가 붙는다. 다른 줄과 표 제목에는 붙지 않는다
  assert.deepEqual(textsOf([page({tables:[t],cites:[src('tables.0.r0','가람통계원 「2025 가구 조사」')]})]),
    ['두 구의 구독자','구','구독자','은하구 [출처 1]','120명','별빛구','94명','','출처','1. 가람통계원 「2025 가구 조사」']);
  // 표 인용의 출처는 표 제목 끝에 단다. 제목이 없으면 번호만으로 제목 줄을 세운다. 번호는 표 인용이 먼저다
  assert.deepEqual(textsOf([page({tables:[{...t,caption:''}],cites:[src('tables.0.r1','가람통계원 「2025 가구 조사」'),src('tables.0','한빛생활연구소 「2025 혼밥 실태 조사」')]})]),
    ['[출처 1]','구','구독자','은하구','120명','별빛구 [출처 2]','94명','','출처','1. 한빛생활연구소 「2025 혼밥 실태 조사」','2. 가람통계원 「2025 가구 조사」']);
  // 제목도 표 인용도 없으면 제목 줄을 만들지 않는다. 빈 첫 칸은 「—」 뒤에 번호를 단다
  assert.deepEqual(textsOf([page({tables:[{caption:'',cols:['구','구독자'],rows:[['','120명']]}],cites:[src('tables.0.r0','가람통계원 「2025 가구 조사」')]})]).slice(0,4),['구','구독자','— [출처 1]','120명']);
});

test('글의 제어 문자와 줄바꿈은 걸러 XML이 깨지지 않는다', () => {
  const r=buildDocx([page({head:'첫 줄\n둘째\u0007 줄',lead:'\uD800 외톨이'})]);
  const doc=ox.docxDocument(r.buf);
  assert.equal(ox.wellFormed(doc.xml),true);
  assert.deepEqual(doc.paragraphs.map(p=>p.text),r.texts);
  assert.deepEqual(r.texts.slice(2,4),['첫 줄 둘째 줄','외톨이']);
});

test('GPT 검수 v2 GA20: 요약 쪽의 돈 버는 길은 같은 글이 두 줄이어도 자리로 번호를 매긴다', () => {
  const brief=page({part:'요',name:'한눈에 보기',title:'한눈에 보기',brief:true,body:['구독료를 받습니다.','','구독료를 받습니다.','반찬을 납품합니다.']});
  const texts=buildDocx([brief],{use:'summary'}).texts;
  assert.deepEqual(texts.filter(t=>/^\d\. /.test(t)),['1. 구독료를 받습니다.','2. 구독료를 받습니다.','3. 반찬을 납품합니다.'],'빈 줄은 세지 않는다');
});
