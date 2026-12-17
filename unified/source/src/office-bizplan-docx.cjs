'use strict';
/* 지은 계획서를 Word(.docx)로 짓는다(사업계획서_설계.md 14.4 「내보내기의 약속(4c)」). 순수 함수다.
   새 의존성 없이 office-ooxml.cjs의 ZIP 쓰기를 쓴다. 솔리오의 까닭, 근거, 「고침」 표시는 싣지 않는다.
   읽기 좋은 짜임(설계 14.8): 요약 쪽은 네 물음의 이름표와 함께, 출처는 칸 끝의 「[출처 n]」과 끝의 「출처」 쪽으로 싣는다 */
const ox=require('./office-ooxml.cjs');
/* 요약 쪽 칸의 이름표(office-bizplan-compose.cjs의 BRIEF_LABELS와 같다) */
const BRIEF_LABELS={head:'무엇을 하는 사업인가',body:'어떻게 돈을 버는가',end:'왜 우리가 해내는가',nums:'지금까지 검증한 것'};

const NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
// 바탕마다의 색. 흰 종이가 기본이다(설계 14.7 「내보내는 파일 바탕」)
const PAPER={
  white:{bg:null,ink:'111111',soft:'3F3F3F',dim:'6E6E6E',line:'CFCFCF',fill:'F3F1EC'},
  dark:{bg:'0B0B0C',ink:'F3F1EC',soft:'D3D1CC',dim:'9C9A95',line:'3A3936',fill:'1E1E1D'},
};
const FONT='Malgun Gothic';
// A4(11906 × 16838 twip)에서 좌우 여백 1304를 뺀 글 너비
const TEXT_W=11906-1304*2;

// 제어 문자와 외톨이 대리 문자를 먼저 걸러 내고 공백을 한 칸으로 접는다
const one=t=>ox.clean(String(t??'')).replace(/\s+/g,' ').trim();
const esc=t=>ox.escape(one(t));
const run=t=>t?`<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`:'';
const calcText=c=>c&&c.op?`셈: ${c.a} ${c.op==='%'?'÷':c.op} ${c.b}${c.op==='%'?' × 100':''}`:'';

/* 싣지 않는 쪽: 짓지 못한 쪽, 빈 쪽, 큰 줄 · 첫 줄 · 본문 · 큰 숫자 · 표가 없는 쪽 */
const leftOut=p=>!!(p.failed||p.empty||!(p.head||p.lead||(p.body||[]).length||(p.nums||[]).length||(p.tables||[]).length||p.brief&&p.end));
/* 한 쪽의 칸 이름을 화면과 Word에 보이는 차례로 늘어놓는다. 제목, 큰 줄, 첫 줄, 본문, 요약 쪽의 끝 줄, 큰 숫자, 표(표 다음에 그 표의 줄), 요약 쪽이 아닌 쪽의 끝 줄.
   제출본 쪽과 요약 쪽은 제목을 따로 싣지 않으므로 제목을 넣지 않는다. 보이지 않는 칸(없는 줄 · 빈 본문)도 넣지 않는다 */
function shownFields(p){
  const f=[];
  if(!p.brief&&p.title&&p.title!==p.name)f.push('title');
  if(p.head)f.push('head');
  if(p.lead)f.push('lead');
  (Array.isArray(p.body)?p.body:[]).forEach((b,k)=>{if(one(b))f.push('body.'+k);});
  if(p.brief&&p.end)f.push('end');
  (Array.isArray(p.nums)?p.nums:[]).forEach((x,k)=>{if(one(x?.value))f.push('nums.'+k);});
  (Array.isArray(p.tables)?p.tables:[]).forEach((t,k)=>{f.push('tables.'+k);(Array.isArray(t?.rows)?t.rows:[]).forEach((_,r)=>f.push(`tables.${k}.r${r}`));});
  if(!p.brief&&p.end)f.push('end');
  return f;
}
/* 출처 번호(설계 14.8 「출처 모음」): 출처는 칸 인용의 src다. 싣는 쪽의 출처를 판에서 나온 차례로 세고, 같은 글은 같은 번호다.
   {list:[출처 글], marks:[쪽마다 {칸 이름: ' [출처 1][출처 3]'}]}. 칸 이름은 title · head · lead · end · body.0 · nums.0 · tables.0 · tables.0.r1이다.
   표의 줄 인용은 그 줄 이름 그대로 두어 그 줄 첫 칸 끝에 단다. 표 이름(tables.0)에는 표 인용의 출처만 둔다.
   한 줄의 출처를 표 제목에 달면 출처 없는 줄의 숫자까지 그 출처에서 온 것으로 읽힌다(화면 최종 검수 P1).
   번호는 인용이 온 차례가 아니라 쪽마다 칸을 보이는 차례로 늘어놓은 뒤 매긴다(화면 최종 검수 P3). 한 칸 안에서는 인용 차례다.
   번호는 본체가 달아 칸 글의 숫자 확인을 지나지 않는다. 화면도 이 번호를 받아 쓴다 */
function sourceList(pages){
  const list=[],ix=new Map();
  const marks=(Array.isArray(pages)?pages:[]).map(p=>{
    const m={};
    if(!p||leftOut(p))return m;
    const cites=(Array.isArray(p.cites)?p.cites:[]).filter(c=>c&&typeof c.field==='string'&&one(c.src));
    for(const at of shownFields(p))for(const c of cites){
      if(c.field!==at)continue;
      const t=one(c.src);
      if(!ix.has(t)){list.push(t);ix.set(t,list.length);}
      const tag=` [출처 ${ix.get(t)}]`;
      if(!(m[at]||'').includes(tag))m[at]=(m[at]||'')+tag;
    }
    return m;
  });
  return {list,marks};
}
/* 쪽들을 문단 목록으로. texts는 다시 열었을 때 같아야 할 문단 글의 차례다(표 칸 포함) */
function body(pages,use){
  const xml=[],texts=[];
  let first=true,shown=0,skipped=0;
  const para=(style,text,brk=false)=>{
    xml.push(`<w:p><w:pPr><w:pStyle w:val="${style}"/>${brk?'<w:pageBreakBefore/>':''}</w:pPr>${run(text)}</w:p>`);
    texts.push(one(text));
  };
  const src=sourceList(pages);
  pages.forEach((p,i)=>{
    if(leftOut(p)){skipped++;return;}
    shown++;
    const no=String(i+1).padStart(2,'0'),mark=src.marks[i]||{};
    const label=[no,use==='submit'?'':p.part,p.name||p.title].filter(Boolean).join(' · ');
    para('SolioPage',label,!first);first=false;
    const brief=p.brief===true,bodies=(p.body||[]).filter(b=>one(b)),nums=(p.nums||[]).filter(x=>one(x.value));
    // 쪽 제목에 실린 숫자의 출처도 제목 끝에 번호를 단다(GPT 검수 GA13 · r2 GA4)
    if(use!=='submit'&&!brief&&p.title&&p.title!==p.name)para('SolioTitle',p.title+(mark.title||''));
    // 요약 쪽은 네 물음이 정해진 차례로 선다: 무엇을 하는 사업인가, 어떻게 돈을 버는가, 왜 우리가 해내는가, 지금까지 검증한 것
    if(brief&&(p.head||p.lead))para('SolioAsk',BRIEF_LABELS.head);
    if(p.head)para('SolioHead',p.head+(mark.head||''));
    if(p.lead)para('SolioLead',p.lead+(mark.lead||''));
    if(brief&&bodies.length)para('SolioAsk',BRIEF_LABELS.body);
    // 돈 버는 길의 번호는 자리로 매긴다. 같은 글이 두 줄이어도 1. 2.다(GPT 검수 v2 GA20)
    let way=0;
    (p.body||[]).forEach((b,k)=>{if(one(b))para('SolioBody',(brief?`${++way}. `:'')+one(b)+(mark['body.'+k]||''));});
    if(brief&&p.end){para('SolioAsk',BRIEF_LABELS.end);para('SolioBody',p.end+(mark.end||''));}
    if(brief&&nums.length)para('SolioAsk',BRIEF_LABELS.nums);
    (p.nums||[]).forEach((x,k)=>{
      if(!one(x.value))return;
      const last=mark['nums.'+k]||'';
      para('SolioNum',x.value);
      if(one(x.label)||last)para('SolioNumLabel',one(x.label)+last);
      const c=calcText(x.calc);if(c)para('SolioCalc',c);
    });
    const tables=p.tables||[];
    tables.forEach((t,k)=>{
      // 표 제목에는 표 인용의 번호만, 줄 인용의 번호는 그 줄 첫 칸 끝에 단다(화면 최종 검수 P1)
      const last=mark['tables.'+k]||'';
      if(one(t.caption)||last)para('SolioCaption',one(t.caption)+last);
      table(t,xml,texts,(t.rows||[]).map((_,r)=>mark[`tables.${k}.r${r}`]||''));
      para('SolioAfter','');
    });
    for(const g of p.gaps||[]){
      if(!one(g.label))continue;
      para('SolioGap',`채울 곳 · ${one(g.label)}`);
      if(one(g.hint))para('SolioGapHint',g.hint);
    }
    if(p.end&&!brief)para('SolioEnd',p.end+(mark.end||''));
  });
  // 출처는 끝에 모은다
  if(shown&&src.list.length){
    para('SolioPage','출처',true);
    src.list.forEach((t,k)=>para('SolioBody',`${k+1}. ${t}`));
  }
  return {xml,texts,shown,skipped};
}
/* Word 표. 열 머리는 굵게, 첫 줄은 쪽을 넘기면 다시 선다. 빈 칸은 화면처럼 「—」다.
   marks는 줄마다 그 줄 첫 칸 끝에 붙일 「 [출처 n]」이다(화면 최종 검수 P1) */
function table(t,xml,texts,marks=[]){
  const cols=(t.cols||[]).map(one),rows=(t.rows||[]).map(r=>(Array.isArray(r)?r:[]).map(one));
  const n=Math.max(1,cols.length,...rows.map(r=>r.length));
  const w=Math.floor(TEXT_W/n);
  const cell=(text,head,tail='')=>{
    const shown=(text||'—')+tail;
    texts.push(one(shown));
    return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="${head?'SolioCellHead':'SolioCell'}"/></w:pPr>${run(shown)}</w:p></w:tc>`;
  };
  const row=(cells,head,tail='')=>`<w:tr>${head?'<w:trPr><w:tblHeader/></w:trPr>':''}${Array.from({length:n},(_,i)=>cell(cells[i]||'',head,i===0?tail:'')).join('')}</w:tr>`;
  xml.push(`<w:tbl><w:tblPr><w:tblStyle w:val="SolioTable"/><w:tblW w:w="${w*n}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>`+
    `<w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(n)}</w:tblGrid>`+(cols.length?row(cols,true):'')+rows.map((r,k)=>row(r,false,marks[k]||'')).join('')+'</w:tbl>');
}

/* 스타일. 요소 차례는 WordprocessingML 스키마의 차례다(pBdr은 top · left · bottom · right, GPT 4c GA1) */
function styles(c){
  const rpr=(sz,{b=false,color=c.ink}={})=>`<w:rPr>${b?'<w:b/><w:bCs/>':''}<w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>`;
  const ps=(id,name,ppr,r)=>`<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>${ppr}</w:pPr>${r}</w:style>`;
  const sp=(before,after,line=null)=>`<w:spacing w:before="${before}" w:after="${after}"${line?` w:line="${line}" w:lineRule="auto"`:''}/>`;
  const border=(side,val='single')=>`<w:${side} w:val="${val}" w:sz="4" w:space="4" w:color="${c.line}"/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/><w:color w:val="${c.ink}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${sp(0,120,300)}</w:pPr></w:pPrDefault></w:docDefaults>`+
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`+
  ps('SolioPage','솔리오 쪽 머리',`<w:keepNext/>${sp(0,240)}`,rpr(18,{color:c.dim}))+
  ps('SolioTitle','솔리오 작은 제목',`<w:keepNext/>${sp(0,80)}`,rpr(20,{b:true,color:c.soft}))+
  ps('SolioAsk','솔리오 물음',`<w:keepNext/>${sp(240,60)}`,rpr(18,{b:true,color:c.dim}))+
  ps('SolioHead','솔리오 큰 줄',`<w:keepNext/>${sp(0,160,276)}<w:outlineLvl w:val="0"/>`,rpr(44))+
  ps('SolioLead','솔리오 첫 줄',sp(0,200,320),rpr(26,{color:c.soft}))+
  ps('SolioBody','솔리오 본문',sp(0,160,340),rpr(22))+
  ps('SolioNum','솔리오 큰 숫자',`<w:keepNext/>${sp(240,0,240)}`,rpr(72))+
  ps('SolioNumLabel','솔리오 큰 숫자 이름표',`<w:keepNext/>${sp(40,40)}`,rpr(20,{b:true,color:c.soft}))+
  ps('SolioCalc','솔리오 셈',sp(0,160),rpr(18,{color:c.dim}))+
  ps('SolioCaption','솔리오 표 제목',`<w:keepNext/>${sp(240,80)}`,rpr(20,{b:true}))+
  ps('SolioCell','솔리오 표 칸',sp(60,60),rpr(20))+
  ps('SolioCellHead','솔리오 표 머리',sp(60,60),rpr(20,{b:true,color:c.soft}))+
  ps('SolioAfter','솔리오 표 뒤',sp(0,120),rpr(12))+
  ps('SolioGap','솔리오 채울 곳',`<w:keepNext/><w:pBdr>${border('top','dashed')}${border('left','dashed')}${border('right','dashed')}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>${sp(200,0)}`,rpr(20,{b:true}))+
  ps('SolioGapHint','솔리오 채울 곳 도움말',`<w:pBdr>${border('left','dashed')}${border('bottom','dashed')}${border('right','dashed')}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>${sp(0,160)}`,rpr(18,{color:c.dim}))+
  ps('SolioEnd','솔리오 끝 줄',`<w:pBdr>${border('top')}</w:pBdr>${sp(360,160,320)}`,rpr(24,{b:true}))+
  `<w:style w:type="table" w:customStyle="1" w:styleId="SolioTable"><w:name w:val="솔리오 표"/><w:tblPr><w:tblBorders>${border('top')}${border('bottom')}${border('insideH')}</w:tblBorders><w:tblCellMar><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`+
  `</w:styles>`;
}

/* pages: 확인을 거친 판의 쪽들, use: summary · submit, paper: white · dark.
   {buf, texts, shown, skipped}. shown이 0이면 실을 쪽이 없다 */
function buildDocx(pages,{use='summary',paper='white',date=new Date()}={}){
  const c=PAPER[paper]||PAPER.white;
  const b=body(Array.isArray(pages)?pages:[],use==='submit'?'submit':'summary');
  if(!b.shown)return {buf:null,texts:[],shown:0,skipped:b.skipped};
  const doc=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${NS}">${c.bg?`<w:background w:color="${c.bg}"/>`:''}<w:body>${b.xml.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1304" w:bottom="1440" w:left="1304" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const settings=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${NS}">${c.bg?'<w:displayBackgroundShape/>':''}<w:defaultTabStop w:val="800"/><w:characterSpacingControl w:val="compressPunctuation"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const files=[
    ['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>`],
    ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>`],
    ['word/document.xml',doc],
    ['word/styles.xml',styles(c)],
    ['word/settings.xml',settings],
  ];
  return {buf:ox.newZip(files,{date}),texts:b.texts,shown:b.shown,skipped:b.skipped};
}

module.exports={buildDocx,PAPER,sourceList};
