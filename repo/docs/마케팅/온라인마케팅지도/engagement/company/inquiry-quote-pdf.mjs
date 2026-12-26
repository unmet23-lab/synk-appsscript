import {customerCopy} from './inquiry-acceptance-copy.mjs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {checkQuote,quoteAmounts,quoteHash} from './inquiry-quote.mjs';

// 고객 문안은 고정된 네 언어만 쓴다. PDF에는 글꼴이 지원하는 한국어와 영어를 쓴다.
const copy={
  "ko": {
    "quote": "견적서",
    "total": "견적 금액",
    "scope": "제공 범위",
    "notes": "별도 협의",
    "name": "맞춤 한글 이름 선물",
    "giftBody": "이름 한 건마다 맞춤 한글 포스터와 따라 쓰기 연습지로 구성된 총 두 쪽 PDF를 제공합니다.",
    "giftLimit": "인쇄, 배송, 추가 디자인은 별도 협의로 진행합니다.",
    "hotel": "호텔 프런트 온라인 교육",
    "hotelBody": "호텔 한 지점 프런트 팀을 대상으로 미니바 오류 청구 정정과 공항버스 안내 두 실습을 온라인 1회로 진행합니다.",
    "hotelLimit": "출장, 통역, 추가 회차는 별도 협의로 진행합니다.",
    "terms": "기재된 제공 범위를 기준으로 안내드리는 원화 견적이며 세부 사항은 회신으로 함께 조율합니다.",
    "contact": "궁금한 점이나 조정하고 싶은 내용이 있으시면 편하게 회신해 주시기 바랍니다.",
    "attachment": "안내드린 내용을 담은 견적서 PDF 한 부를 함께 첨부해 드립니다.",
    "unitNames": "이름 {n}건",
    "training": "온라인 1회, {m}분, {n}명",
    "trainingMax": "온라인 1회, {m}분, 최대 10명"
  },
  "en": {
    "quote": "Quote",
    "total": "Quoted Amount",
    "scope": "Included Scope",
    "notes": "Separate Discussion",
    "name": "Custom Hangul Name Gift",
    "giftBody": "For each name, we provide a two-page PDF featuring a custom Hangul poster and a handwriting practice sheet.",
    "giftLimit": "Printing, shipping, and additional design work are arranged separately.",
    "hotel": "Hotel Front Desk Online Training",
    "hotelBody": "We run one online session for one hotel branch front desk team covering two practical drills on minibar billing error correction and airport bus guidance.",
    "hotelLimit": "On-site travel, interpretation, and additional sessions are arranged separately.",
    "terms": "This KRW quote covers the listed scope, and we are glad to refine the details together by reply.",
    "contact": "Please feel free to reply if you have any questions or would like to adjust anything.",
    "attachment": "We have attached one quote PDF summarizing these details for you.",
    "unitNames": "{n} names",
    "training": "1 online session, {m} min, {n} participants",
    "trainingMax": "1 online session, {m} min, up to 10 participants"
  },
  "mn": {
    "quote": "Үнийн санал",
    "total": "Үнийн саналын дүн",
    "scope": "Хамрах хүрээ",
    "notes": "Тусдаа тохиролцох",
    "name": "Захиалгаар хийх хангыль нэрийн бэлэг",
    "giftBody": "Нэр тус бүрд хоёр хуудас бэлтгэж, PDF файлаар илгээнэ. Нэг хуудас нь нэрийг хангыль үсгээр томоор бичсэн постер, нөгөө нь тэр нэрийг дагаж бичих дасгалын хуудас юм.",
    "giftLimit": "Хэвлэлт, хүргэлт, нэмэлт дизайн энэ үнэд багтаагүй. Хэрэгтэй бол тусад нь тохиролцоно.",
    "hotel": "Зочид буудлын угтах багийн онлайн дадлага",
    "hotelBody": "Зочид буудлын нэг салбарын угтах багт зориулан минибарын буруу нэхэмжлэл залруулах болон нисэх буудлын автобус зааварлах хоёр дадлагыг онлайнаар нэг удаа явуулна.",
    "hotelLimit": "Томилолт, орчуулга болон нэмэлт хичээлийг тусдаа тохиролцон гүйцэтгэнэ.",
    "terms": "Энэхүү воноор гаргасан үнийн санал нь дурдсан хамрах хүрээнд үндэслэсэн бөгөөд нарийвчилсан зүйлсийг хариугаар хамтран тохирно.",
    "contact": "Асуух эсвэл өөрчлөх зүйл байвал энэ имэйлд хариу бичнэ үү.",
    "attachment": "Дээрх үнийн саналыг PDF файлаар хавсаргалаа.",
    "unitNames": "{n} нэр",
    "training": "Онлайн 1 удаа, {m} минут, {n} хүн",
    "trainingMax": "Онлайн 1 удаа, {m} минут, дээд тал нь 10 хүн"
  },
  "ru": {
    "quote": "Ценовое предложение",
    "total": "Сумма предложения",
    "scope": "Состав услуги",
    "notes": "Отдельное согласование",
    "name": "Именной подарок на хангыле",
    "giftBody": "Для каждого имени мы подготовим PDF на две страницы с именным постером на хангыле и прописью для тренировки.",
    "giftLimit": "Печать, доставка и дополнительный дизайн обсуждаются отдельно.",
    "hotel": "Онлайн-практикум для стойки регистрации отеля",
    "hotelBody": "Мы проведем одну онлайн-сессию для команды стойки регистрации одного филиала отеля с двумя практикумами по исправлению ошибочного начисления за мини-бар и консультации по автобусу в аэропорт.",
    "hotelLimit": "Выезд, устный перевод и дополнительные сессии обсуждаются отдельно.",
    "terms": "Предложение в корейских вонах относится к указанному составу услуги, а детали мы с радостью уточним вместе в ответной переписке.",
    "contact": "Если у вас появятся вопросы или пожелания по изменениям, будем рады вашему ответу.",
    "attachment": "Мы приложили один PDF-файл с ценовым предложением по указанным условиям.",
    "unitNames": "Имена, {n} шт.",
    "training": "Онлайн 1 раз, {m} мин, {n} чел.",
    "trainingMax": "Онлайн 1 раз, {m} мин, до 10 чел."
  }
};
const price=value=>'KRW '+value.toLocaleString('en-US');
function describe(line,amount,lang){
  const c=copy[lang],gift=line.kind==='name';
  const qty=gift?(line.qty||1):line.people;
  const pattern=gift?(lang==='en'&&qty===1?'1 name':c.unitNames):
    qty&&qty<=10?c.training:c.trainingMax;
  const scope=pattern.replace('{n}',String(qty)).replace('{m}',String(line.minutes||60));
  return {title:c[line.kind],scope,price:price(amount),body:gift?c.giftBody:c.hotelBody,limit:gift?c.giftLimit:c.hotelLimit};
}
function sheet(q,amounts,lang){
  const lines=q.lines.map((line,i)=>describe(line,amounts[i],lang));
  const c=copy[lang],total=price(amounts.reduce((a,b)=>a+b,0));
  const appendix=[c.quote+' '+q.number, ...lines.map((l,i)=>(i+1)+'. '+l.title+' ('+l.scope+')  '+l.price),
    ...(lines.length>1?[c.total+'  '+total]:[]),c.attachment,c.contact].join('\n');
  return {c,lines,total,appendix};
}

async function pdfOf(q,amounts){
  const {default:PDFDocument}=await import('./vendor/completion-pdf/pdfkit.cjs');
  const font=fileURLToPath(new URL('./vendor/completion-pdf/SUIT-Regular.otf',import.meta.url));
  const {c,lines,total}=sheet(q,amounts,q.lang==='ko'?'ko':'en');
  const date=new Date(q.date+'T00:00:00Z');
  const doc=new PDFDocument({size:'A4',autoFirstPage:false,font,margin:0,info:{
    Title:c.quote+' '+q.number,Author:'SYNK',Creator:'SYNK',CreationDate:date,ModDate:date}});
  const chunks=[];
  const result=new Promise((resolve,reject)=>{
    doc.on('data',chunk=>chunks.push(chunk)).on('end',()=>resolve(Buffer.concat(chunks))).on('error',reject);
  });
  const ink='#162333',accent='#C43F27',muted='#445569',w=483;
  const str=(s,x,y,size=11,color=ink,width=w,align='left')=>{
    doc.fontSize(size).fillColor(color).text(s,x,y,{width,align,lineGap:3});
  };
  const rule=(y,color='#CAD3DB',weight=0.7)=>doc.strokeColor(color).lineWidth(weight).moveTo(56,y).lineTo(539,y).stroke();
  const pages=Math.ceil(lines.length/2);
  for(let page=0;page<pages;page++){
    doc.addPage();
    str('SYNK',56,51,19,ink,130);
    str(q.number+'     /     '+q.date,205,57,10,muted,334,'right');
    rule(90,accent,2);
    str(c.quote,56,114,30);
    str(c.total,56,178,12,muted,145);
    str(total,195,165,24,ink,344,'right');
    rule(209,ink);
    const pageLines=lines.slice(page*2,page*2+2);
    for(const [index,l] of pageLines.entries()){
      const y=234+index*201;
      str(String(page*2+index+1).padStart(2,'0'),56,y+2,12,accent,34);
      str(l.title,90,y,15,ink,290);
      str(l.price,369,y+2,12,ink,170,'right');
      str(l.scope,90,y+34,12,accent,449);
      str(l.body,90,y+62,11,ink,449);
      str(l.limit,90,y+119,10,muted,449);
      if(index+1<pageLines.length)rule(y+175);
    }
    const tail=pageLines.length===1?461:650;
    rule(tail);
    str(c.terms,56,tail+19,10,muted);
    str(c.contact,56,tail+59,10,muted);
    rule(758);
    str('SYNK',56,777,10,muted,250);
    str((page+1)+' / '+pages,415,777,10,muted,124,'right');
  }
  doc.end();
  const pdf=await result;
  if(pdf.length>524288||pdf.subarray(0,5).toString()!=='%PDF-'||!pdf.subarray(-16).toString().trim().endsWith('%%EOF'))throw Error('QUOTE_PDF');
  return pdf;
}

// 메일 명세와 같은 변환을 쓴다. 추천 단가와 원래의 문의는 응답에 섞지 않는다.
export function customerQuote(grant){
  const q=checkQuote(grant.fingerprint,grant.quote);
  const {lines,total}=sheet(q,quoteAmounts(q,grant.amounts),q.lang);
  return {lang:q.lang,number:q.number,date:q.date,lines,total};
}

export const quoteLinkPrefix='https://workspace.synk.im/quote/#';
export function withQuoteLink(body,token){
  const pos=body.lastIndexOf('\n[');
  if(pos<0||!body.endsWith(']')||!/^[0-9a-f]{64}$/.test(token))throw new Error('Invalid quote invitation');
  return body.slice(0,pos+1)+quoteLinkPrefix+token;
}

export async function quoteOutput(fp,quote,input){
  const data=checkQuote(fp,quote),amounts=quoteAmounts(data,input);
  const c=customerCopy[data.lang];
  const appendix=sheet(data,amounts,data.lang).appendix+'\n\n'+c.invitation+'\n['+c.linkLabel+']';
  const pdf=await pdfOf(data,amounts);
  const digest=createHash('sha256').update(pdf).digest('hex');
  const quoteProof=quoteHash([fp,amounts,appendix,quoteLinkPrefix,digest]);
  return {pdf,quoteProof,appendix,quoteAmounts:amounts};
}

