'use strict';
/* 지은 계획서를 Word(.docx)로 짓는다(사업계획서_설계.md 14.4 「내보내기의 약속(4c)」). 순수 함수다.
   새 의존성 없이 office-ooxml.cjs의 ZIP 쓰기를 쓴다. 솔리오의 까닭, 근거, 「고침」 표시는 싣지 않는다 */
const ox=require('./office-ooxml.cjs');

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

/* 쪽들을 문단 목록으로. texts는 다시 열었을 때 같아야 할 문단 글의 차례다(표 칸 포함) */
function body(pages,use){
  const xml=[],texts=[];
  let first=true,shown=0,skipped=0;
  const para=(style,text,brk=false)=>{
    xml.push(`<w:p><w:pPr><w:pStyle w:val="${style}"/>${brk?'<w:pageBreakBefore/>':''}</w:pPr>${run(text)}</w:p>`);
    texts.push(one(text));
  };
  pages.forEach((p,i)=>{
    const has=!!(p.head||p.lead||(p.body||[]).length||(p.nums||[]).length||(p.tables||[]).length);
    if(p.failed||p.empty||!has){skipped++;return;}
    shown++;
    const no=String(i+1).padStart(2,'0');
    const label=[no,use==='submit'?'':p.part,p.name||p.title].filter(Boolean).join(' · ');
    para('SolioPage',label,!first);first=false;
    if(use!=='submit'&&p.title&&p.title!==p.name)para('SolioTitle',p.title);
    if(p.head)para('SolioHead',p.head);
    if(p.lead)para('SolioLead',p.lead);
    for(const b of p.body||[])if(one(b))para('SolioBody',b);
    for(const x of p.nums||[]){
      if(!one(x.value))continue;
      para('SolioNum',x.value);
      if(one(x.label))para('SolioNumLabel',x.label);
      const c=calcText(x.calc);if(c)para('SolioCalc',c);
    }
    for(const t of p.tables||[]){
      if(one(t.caption))para('SolioCaption',t.caption);
      table(t,xml,texts);
      para('SolioAfter','');
    }
    for(const g of p.gaps||[]){
      if(!one(g.label))continue;
      para('SolioGap',`채울 곳 · ${one(g.label)}`);
      if(one(g.hint))para('SolioGapHint',g.hint);
    }
    if(p.end)para('SolioEnd',p.end);
  });
  return {xml,texts,shown,skipped};
}
/* Word 표. 열 머리는 굵게, 첫 줄은 쪽을 넘기면 다시 선다. 빈 칸은 화면처럼 「—」다 */
function table(t,xml,texts){
  const cols=(t.cols||[]).map(one),rows=(t.rows||[]).map(r=>(Array.isArray(r)?r:[]).map(one));
  const n=Math.max(1,cols.length,...rows.map(r=>r.length));
  const w=Math.floor(TEXT_W/n);
  const cell=(text,head)=>{
    const shown=text||'—';
    texts.push(one(shown));
    return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="${head?'SolioCellHead':'SolioCell'}"/></w:pPr>${run(shown)}</w:p></w:tc>`;
  };
  const row=(cells,head)=>`<w:tr>${head?'<w:trPr><w:tblHeader/></w:trPr>':''}${Array.from({length:n},(_,i)=>cell(cells[i]||'',head)).join('')}</w:tr>`;
  xml.push(`<w:tbl><w:tblPr><w:tblStyle w:val="SolioTable"/><w:tblW w:w="${w*n}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>`+
    `<w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(n)}</w:tblGrid>`+(cols.length?row(cols,true):'')+rows.map(r=>row(r,false)).join('')+'</w:tbl>');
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

module.exports={buildDocx,PAPER};
