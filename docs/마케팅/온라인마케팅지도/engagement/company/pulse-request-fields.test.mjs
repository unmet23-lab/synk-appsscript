import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SLOTS,slotsFor,emptyAnswers,briefRows} from './public/pulse-app/request-data.mjs';
import en from './public/pulse-app/i18n/en.mjs';

// 의뢰서 칸 정리(유호님 11-21 「의뢰서 칸은 최대한 퀄리티있게 반영해줘. … 조잡함이 더 심해질것같으면 안해도 돼」).
// 저장 칸과 서버는 그대로 두고, 같은 것을 두 번 묻지 않게 · 드문 칸은 접어 두고 · 내용물 사진은 있던 칸의 이름으로 받는다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
const flow=read('request-flow.mjs');
const view=name=>{const from=flow.indexOf(`  ${name}(a,step,i,n`);assert.ok(from>0,name);return flow.slice(from,flow.indexOf('\n  },',from));};

test('words to avoid are asked once and the feel to avoid once, both on the finishing screen',()=>{
  // 세 막(11-26): 말 · 글자 · 느낌 화면이 「나머지는 추천대로」 한 화면(more)이 됐다. 직접 고르면 열리고, 옛 칸은 「더 알려 주실 것」 안에 그대로 있다.
  const more=view('more');
  assert.equal(more.match(/bind:'avoidNote'/g).length,1);
  assert.match(more,/bind:'avoidNote',label:t\('그 밖에 쓰면 안 되는 말'\),value:a\.avoidNote,placeholder:t\('예\) 경쟁사 이름, 이제 쓰지 않는 제품 이름'\)/);
  assert.equal(more.match(/bind:'avoidFeel'/g).length,1);
  assert.match(more,/bind:'avoidFeel',label:t\('이런 느낌은 피해 주세요 · 선택'\),value:a\.avoidFeel,placeholder:t\('예\) 홈쇼핑 같은 느낌, 과한 표정'\)/);
});

// 3판(12-05, 진단 12-03 「같은 질문 세 번」): 「딱 하나만 남긴다면」 칸은 「꼭 들어갈 말」(screenText)에 합쳐 빠졌다.
// 12-18 핵심 세 칸(설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 4절): 기억했으면 하는 한 가지(oneThing) · 믿게 할 사실(facts) ·
// 보고 나서(action)는 제작 설계의 필수 세 칸이라 마무리 장 맨 위(coreBlock)에 추천대로와 직접 고를 때 모두 늘 보이고, 접힌 칸에서는 빠진다.
// 「꼭 들어갈 말」은 화면에 그대로 넣을 글로 따로 남는다. 이름은 요약 줄과 같은 「믿게 할 사실」이다.
test('the three core answers sit on top of the finish step, outside the fold',()=>{
  const more=view('more'),from=flow.indexOf('function coreBlock('),core=flow.slice(from,flow.indexOf('\n}',from));
  assert.match(more,/field\(\{bind:'screenText',label:t\('꼭 들어갈 말'\)/);
  assert.match(core,/field\(\{bind:'oneThing',label:t\('보는 사람이 기억했으면 하는 한 가지'\)/);
  assert.match(core,/field\(\{bind:'facts',label:t\('믿게 할 사실'\)/);
  assert.match(core,/data-do="action"/);
  assert.ok(more.includes('coreBlock(a,ctx)')&&more.includes('coreBlock(a,{...ctx,custom:true})'),'both the recommended and the custom screens');
  const foldAt=more.indexOf('<details class="sx-q-more"');
  assert.ok(foldAt>=0,'the fold is still there');
  assert.ok(more.indexOf('coreBlock(a,ctx)')>=0&&more.indexOf('coreBlock(a,ctx)')<foldAt&&more.indexOf('coreBlock(a,{...ctx,custom:true})')<foldAt,'the core block is called before the fold opens (12-19 review GA4)');
  const fold=more.slice(foldAt);
  assert.equal(fold.includes("bind:'facts'")||fold.includes('data-do="action"'),false,'not asked twice inside the fold');
  // 저장 칸은 그대로라 서버는 바뀌지 않는다. 요약 줄은 칸과 같은 이름으로 그 칸이 선 화면으로 데려간다(Fable F5).
  assert.equal(emptyAnswers().facts,'');
  const row=briefRows({...emptyAnswers(),facts:'누적 12만 개'}).find(item=>item.key==='믿게 할 사실');
  assert.equal(row.step,'more');assert.equal(row.value,'누적 12만 개');
});

test('the two rare file slots fold into one line that opens by itself once they hold a file',()=>{
  // 묶음은 한 함수(slotsArea)가 그리고 자료 장은 그것을 부른다(12-19 설계 검토).
  const files=view('files');assert.match(files,/slotsArea\(a\)\+/);
  const area=flow.slice(flow.indexOf('function slotsArea(a){'),flow.indexOf('function slotView(a,slot){'));
  assert.match(flow,/const RARE_SLOTS=\['label','sound'\];let slotsMoreOpen=false;/);
  assert.match(area,/const main=slots\.filter\(slot=>!RARE_SLOTS\.includes\(slot\.id\)\),more=slots\.filter\(slot=>RARE_SLOTS\.includes\(slot\.id\)\);/);
  assert.match(area,/const open=slotsMoreOpen\|\|more\.some\(slot=>filesOf\(a,slot\.id\)\.length\);/);
  assert.match(area,/<details class="sx-slots-more" data-slots-more data-in\$\{open\?' open':''\}><summary class="sx-small">/);
  // 이름은 안에 든 칸대로 — 사진 상품은 소리 칸이 없어 라벨 칸만 남는다(카본 A1).
  assert.match(area,/\$\{esc\(moreLabel\(more\)\)\}/);
  assert.match(flow,/return label&&sound\?t\('라벨 인쇄 파일이나 브랜드 음악도 있어요'\):label\?t\('라벨 · 패키지 인쇄 파일도 있어요'\):t\('브랜드 음악이나 로고 소리도 있어요'\);/);
  // 손님이 펼친 것은 다른 화면에 다녀와도 기억한다.
  assert.match(flow,/form\.addEventListener\('toggle',event=>\{if\(event\.target\.matches\?\.\('\[data-slots-more\]'\)\)slotsMoreOpen=event\.target\.open;\},true\);/);
  // 칸은 그대로 있다(이미 올린 파일 · 직원 화면 · 서버가 쓰는 id).
  assert.deepEqual(SLOTS.product.map(slot=>slot.id),['front','side','logo','label','use','sound','etc']);
  // 크기 칸은 제품 묶음(음료 · 화장품 · 생활용품)에서 그대로 묻는다 — 칸 배열을 견주지 않고 묶음 이름으로.
  assert.match(files,/\(\(KINDS\.find\(item=>item\.id===a\.kind\)\?\.group\|\|'product'\)==='product'\?field\(\{bind:'size'/);
  assert.doesNotMatch(flow,/group===slotsFor\(/);
});

test('drinks and cosmetics ask for a photo of what is inside through the same use slot',()=>{
  const use=kind=>slotsFor(kind).find(slot=>slot.id==='use');
  assert.equal(use('food').label,'내용물 · 먹는 모습');assert.match(use('food').note,/따르면 색이 진하고/);
  assert.equal(use('beauty').label,'내용물 · 바른 모습');assert.match(use('beauty').note,/손등에 펴 바르면/);
  assert.equal(use('living').label,'쓰는 모습');
  for(const kind of ['food','beauty','living'])assert.deepEqual(slotsFor(kind).map(slot=>slot.id),SLOTS.product.map(slot=>slot.id),kind);
  // 다른 칸의 값은 그대로(받는 파일 · 꼭 여부).
  assert.equal(use('food').accept,SLOTS.product.find(slot=>slot.id==='use').accept);
});

test('the brief form never promises a video to a photo order: the lines a photo order also reads say 「미리」',()=>{
  for(const line of ['두 가지 안으로 미리 제안해요','담당자가 써서 미리 보여 드려요','들어갈 문구와 자리를 미리 넣어 보여 드리고, 최종 문구는 확인을 받아요.'])assert.ok(flow.includes(line),line);
  // 사진 주문의 마무리에는 마지막 화면 · 그 문구가 없다(영상의 끝 화면이다).
  const more=view('more');
  assert.match(more,/const photo=!!pkgOf\(a\)\?\.photo;/);
  assert.match(more,/recList\(a,photo,ctx\)/);
  assert.match(flow,/\.\.\.\(photo\?\[\]:\[\[k\('마지막 화면'\),k\('로고 \+ 한 줄'\)\],\[k\('문구 한 줄'\),k\('담당자가 써서 미리 보여 드려요'\)\]\]\)/);
  assert.match(more,/\(photo\?'':`<div class="sx-sub" data-in><span class="sx-small">\$\{esc\(t\('마지막 화면'\)\)\}/);
});

test('mail typo hints fix only near misses of common addresses, never a real country or company address',async()=>{
  // 세 막(11-26) 메일 오타: 칸을 떠날 때만 보고, 고칠 것은 흔한 주소와 한두 글자 다른 것 · 뒤 주소만 틀린 두 마디 주소뿐이다(카본 B9 · Fable F5 · FA1).
  const {mailSuggest}=await import('./public/pulse-app/request-flow.mjs');
  for(const [mail,fix] of [['a@gmial.com','a@gmail.com'],['a@naver.con','a@naver.com'],['a@hanmail.com','a@hanmail.net'],['a@daum.com','a@daum.net'],['a@naver.co','a@naver.com']])assert.equal(mailSuggest(mail),fix,mail); // 공개허용: 메일 오타 안내 시험의 지어낸 예시 주소(한 글자 a, 실제 사람 아님)
  for(const mail of ['a@gmail.com','a@mail.com','a@nike.com','a@ymail.com','a@email.com','a@yahoo.co.jp','a@hotmail.co.uk','a@outlook.kr','a@yahoo.fr','a@company.co.kr','a@hotmail.ca','a@outlook.cl','a@hotmail.cz'])assert.equal(mailSuggest(mail),'',mail); // 공개허용: 메일 오타 안내 시험의 지어낸 예시 주소(한 글자 a, 실제 사람 아님)
  // 사진 주문의 추천 목록은 두 안이 아니라 첫 장으로 맞춘다(GPT 다시 GA1 · GA2).
  assert.ok(flow.includes("[k('느낌'),win||(photo?k('첫 장을 먼저 보여 드리고 맞춰요'):k('두 가지 안으로 미리 제안해요'))]"));
  // 이미 고른 느낌 · 과감함 · 목소리 · 화면 글자는 추천 목록에 그대로 보인다(메모가 그대로 옮기므로 — Fable 설계 검토).
  assert.ok(flow.includes("...(bold?[[k('과감함'),bold.label]]:[]),...(voice?[[k('목소리'),voice.label]]:[]),...(a.screenText?[[k('화면 글자'),a.screenText.split('\\n')[0],true]]:[]),"));
});

test('every new customer line has its English',()=>{
  // 3판(12-05): 「그 말을 믿게 할 사실 · 선택」은 받쳐 줄 한 줄 칸이 빠져 「믿게 할 사실」이 됐다(아래 gone 목록).
  for(const key of ['그 밖에 쓰면 안 되는 말','예) 경쟁사 이름, 이제 쓰지 않는 제품 이름','믿게 할 사실','예) 홈쇼핑 같은 느낌, 과한 표정','라벨 인쇄 파일이나 브랜드 음악도 있어요','라벨 · 패키지 인쇄 파일도 있어요','브랜드 음악이나 로고 소리도 있어요','내용물 · 먹는 모습','내용물 · 바른 모습',
    '따랐을 때의 색, 거품, 단면처럼 안에 든 모습은 겉 사진으로 알 수 없어요. 찍어 둔 게 없으면 한 줄로 적어 주세요.','예) 따르면 색이 진하고 거품이 올라와요',
    '제형의 색과 질감, 바르는 법은 겉 사진으로 알 수 없어요. 찍어 둔 게 없으면 한 줄로 적어 주세요.','예) 손등에 펴 바르면 투명하게 스며들어요'])assert.ok(Object.hasOwn(en,key),key);
  for(const gone of ['그 밖에 피할 말이나 표현','자랑해도 되는 사실 · 선택','예) 경쟁사 이름, 과한 표정','그 말을 믿게 할 사실 · 선택'])assert.ok(!Object.hasOwn(en,gone),gone);
});

test('상세페이지의 주인공 하나에서 업종, 이름, 값, 사진을 읽는다: 책과 강의 쪽, 딸린 강의가 있는 상품과 앱 쪽(12-20)',async()=>{
  const {pageFacts}=await import('./pulse-request-read.mjs'),audit=await import('./pulse-audit.mjs');
  const book=pageFacts({url:'https://books.example.com/p/1',title:'합성 책 | 합성 출판',text:'웹으로 보는 책',metas:{},ld:[JSON.stringify({'@type':'Book',name:'합성 책',image:'https://books.example.com/c.jpg'})]},'https://books.example.com/p/1');
  assert.equal(book.kind,'digital');assert.equal(book.name,'합성 책');assert.deepEqual(book.images,['https://books.example.com/c.jpg']);
  // 앱과 책 · 강의가 한 쪽에 함께 적혀 있으면 주인공 하나에서 종류 · 이름 · 사진을 모두 가져온다
  const pair=(metas,title='')=>pageFacts({url:'https://books.example.com/p/2',title,text:'',metas,ld:[JSON.stringify({'@graph':[{'@type':'Book',name:'합성 전자책',image:'https://books.example.com/b.jpg'},{'@type':'SoftwareApplication',name:'합성 뷰어',screenshot:'https://books.example.com/v.jpg'}]})]},'https://books.example.com/p/2');
  const asBook=pair({'og:type':'book'});assert.equal(asBook.kind,'digital');assert.equal(asBook.name,'합성 전자책');assert.deepEqual(asBook.images,['https://books.example.com/b.jpg']);
  const titled=pair({},'합성 전자책 | 합성 출판');assert.equal(titled.kind,'digital');assert.equal(titled.name,'합성 전자책');
  const asApp=pair({},'합성 뷰어');assert.equal(asApp.kind,'app');assert.equal(asApp.name,'합성 뷰어');assert.deepEqual(asApp.images,['https://books.example.com/v.jpg']);
  const course=pageFacts({url:'https://app.example.com/',title:'합성 학습 앱',text:'',metas:{},ld:[JSON.stringify([{'@type':'MobileApplication',name:'합성 학습 앱'},{'@type':'Course',name:'부가 강의'}])]},'https://app.example.com/');
  assert.equal(course.kind,'app');assert.equal(course.name,'합성 학습 앱','앱 소개 쪽의 부가 강의가 주인공이 되지 않는다');
  // 이름이 서로 겹치면 제목에 더 길게 맞는 쪽이 주인공이다
  const inName=pageFacts({url:'https://class.example.com/1',title:'포토샵 입문 강의 | 합성 클래스',text:'',metas:{},ld:[JSON.stringify([{'@type':'SoftwareApplication',name:'포토샵',screenshot:'https://class.example.com/app.jpg'},{'@type':'Course',name:'포토샵 입문 강의',image:'https://class.example.com/c.jpg'}])]},'https://class.example.com/1');
  assert.equal(inName.kind,'digital');assert.equal(inName.name,'포토샵 입문 강의');assert.deepEqual(inName.images,['https://class.example.com/c.jpg']);
  // 강의 플랫폼의 앱 이름이 제목에 함께 적혀 있어도(이름이 강의보다 길어도, 제목 맨 앞이어도) 강의가 주인공이다
  for(const [title,metas] of [['파이썬 강의 | 합성 클래스 스튜디오',{}],['합성 클래스 스튜디오 | 파이썬 강의',{'og:site_name':'합성 클래스 스튜디오'}]]){const got=pageFacts({url:'https://class.example.com/2',title,text:'',metas,ld:[JSON.stringify([{'@type':'MobileApplication',name:'합성 클래스 스튜디오',screenshot:'https://class.example.com/app.jpg'},{'@type':'Course',name:'파이썬 강의',image:'https://class.example.com/py.jpg'}])]},'https://class.example.com/2');
    assert.equal(got.kind,'digital',title);assert.equal(got.name,'파이썬 강의');assert.deepEqual(got.images,['https://class.example.com/py.jpg']);}
  // 일반 상품에 딸린 무료 강의는 업종도 사진도 바꾸지 않는다
  const camera=pageFacts({url:'https://shop.example.com/c',title:'미러리스 카메라',text:'',metas:{'og:type':'product'},ld:[JSON.stringify([{'@type':'Product',name:'미러리스 카메라',image:'https://shop.example.com/cam.jpg',offers:{price:'900000',priceCurrency:'KRW'}},{'@type':'Course',name:'무료 촬영 강의',image:'https://shop.example.com/class.jpg'}])]},'https://shop.example.com/c');
  assert.equal(camera.kind,'living');assert.equal(camera.name,'미러리스 카메라');assert.equal(camera.price,'900,000원');assert.deepEqual(camera.images,['https://shop.example.com/cam.jpg']);
  // 다른 항목의 사진은 공유 그림으로 적혀 있어도 빠진다. 서점처럼 같은 이름의 Book과 Product가 함께 있으면 값은 Product에서 온다
  assert.deepEqual(pair({'og:type':'book','og:image':'https://books.example.com/v.jpg'}).images,['https://books.example.com/b.jpg']);
  const store=pageFacts({url:'https://books.example.com/p/9',title:'합성 책 | 합성 서점',text:'',metas:{'og:type':'product','og:image':'https://books.example.com/share.jpg'},ld:[JSON.stringify([{'@type':'Product',name:'합성 책',offers:{price:'27000',priceCurrency:'KRW'}},{'@type':'Book',name:'합성 책',image:'https://books.example.com/c9.jpg'},{'@type':'Store',name:'합성 서점'}])]},'https://books.example.com/p/9');
  assert.equal(store.kind,'digital');assert.equal(store.price,'27,000원');assert.deepEqual(store.images,['https://books.example.com/c9.jpg','https://books.example.com/share.jpg']);
  // 책 쪽에 부록 강의가 앞서 적혀 있어도 책이 주인공이고, 부록의 사진은 공유 그림으로 적혀 있어도 섞이지 않는다(적힌 차례와 상관없이)
  const course2={'@type':'Course',name:'무료 부록',image:'https://books.example.com/extra.jpg'},book2={'@type':'Book',name:'합성 책',image:'https://books.example.com/b2.jpg'};
  for(const ld of [[course2,book2],[book2,course2]])for(const type of ['website','book']){const got=pageFacts({url:'https://books.example.com/p/4',title:'합성 책',text:'',metas:{'og:type':type,'og:image':'https://books.example.com/extra.jpg'},ld:[JSON.stringify(ld)]},'https://books.example.com/p/4');
    assert.equal(got.kind,'digital');assert.equal(got.name,'합성 책');assert.deepEqual(got.images,['https://books.example.com/b2.jpg']);}
  // 사이트 이름과 같은 앱이 함께 있어도 상품의 이름과 값이 그대로다
  const mall=pageFacts({url:'https://shop.example.com/k',title:'미러리스 카메라 | 합성몰',text:'',metas:{'og:type':'product','og:site_name':'합성몰'},ld:[JSON.stringify([{'@type':'MobileApplication',name:'합성몰'},{'@type':'Product',name:'미러리스 카메라 블랙',image:'https://shop.example.com/k.jpg',offers:{price:'900000',priceCurrency:'KRW'}},{'@type':'Course',name:'미러리스 카메라 촬영 입문 강의'}])]},'https://shop.example.com/k');
  assert.equal(mall.name,'미러리스 카메라 블랙');assert.equal(mall.price,'900,000원');assert.equal(mall.kind,'living');assert.deepEqual(mall.images,['https://shop.example.com/k.jpg']);
  // 서점: 구조화 이름이 제목과 조금 달라도 표지와 값을 읽고, 설명이 Product에만 있어도 가져온다
  const revised=pageFacts({url:'https://books.example.com/p/5',title:'합성 책 | 합성 서점',text:'',metas:{'og:type':'product','og:image':'https://books.example.com/b5.jpg'},ld:[JSON.stringify([{'@type':'Store',name:'합성 서점'},{'@type':'Book',name:'합성 책 (개정판)',image:'https://books.example.com/b5.jpg',offers:{price:'18000',priceCurrency:'KRW'}}])]},'https://books.example.com/p/5');
  assert.equal(revised.kind,'digital');assert.equal(revised.name,'합성 책 (개정판)');assert.equal(revised.price,'18,000원');assert.deepEqual(revised.images,['https://books.example.com/b5.jpg']);
  const told=pageFacts({url:'https://books.example.com/p/6',title:'합성 책',text:'',metas:{},ld:[JSON.stringify([{'@type':'Book',name:'합성 책'},{'@type':'Product',name:'합성 책',description:'하루 20분이면 따라 하는 책'}])]},'https://books.example.com/p/6');
  assert.equal(told.description,'하루 20분이면 따라 하는 책');assert.deepEqual(told.feats,['하루 20분이면 따라 하는 책']);
  // 강의 이름에 말머리가 붙어 제목과 조금 달라도 학원 소개로 넘어가지 않는다
  const tagged=pageFacts({url:'https://edu.example.com/w',title:'제과 실기 주말반 | 합성 요리 학원',text:'',metas:{'og:image':'https://edu.example.com/w.jpg'},ld:[JSON.stringify([{'@type':'EducationalOrganization',name:'합성 요리 학원'},{'@type':'Course',name:'[2026] 제과 실기 주말반',image:'https://edu.example.com/w.jpg',offers:{price:'350000',priceCurrency:'KRW'}}])]},'https://edu.example.com/w');
  assert.equal(tagged.kind,'digital');assert.equal(tagged.price,'350,000원');assert.deepEqual(tagged.images,['https://edu.example.com/w.jpg']);
  // 같은 책을 Product와 Book으로 함께 적은 쪽은 이름에 말머리가 붙거나 제목이 아예 달라도 책이다
  for(const title of ['달빛 정원 | 합성 서점','이달의 추천 소설 | 합성 서점'])for(const ld of [[{'@type':'Product',name:'[초판] 달빛 정원',offers:{price:'12000',priceCurrency:'KRW'}},{'@type':'Book',name:'[초판] 달빛 정원'}],[{'@type':['Product','Book'],name:'[초판] 달빛 정원',offers:{price:'12000',priceCurrency:'KRW'}}]]){
    const got=pageFacts({url:'https://books.example.com/m',title,text:'',metas:{'og:type':'product'},ld:[JSON.stringify(ld)]},'https://books.example.com/m');assert.equal(got.kind,'digital',title);assert.equal(got.name,'[초판] 달빛 정원');assert.equal(got.price,'12,000원');}
  // 책 이름이 상품 이름보다 길어도(개정판 표시가 책에만) 한 책이다: 값과 표지를 잃지 않는다
  // (12-22) 이름이 다른 상품 항목의 값은 붙이지 않는다. 쪽에 따로 적힌 공유 그림은 쓴다.
  const longer=pageFacts({url:'https://books.example.com/l',title:'달빛 정원 개정판 | 합성 서점',text:'',metas:{'og:image':'https://books.example.com/l.jpg'},ld:[JSON.stringify([{'@type':'Store',name:'합성 서점'},{'@type':'Book',name:'달빛 정원 개정판'},{'@type':'Product',name:'달빛 정원',image:'https://books.example.com/l.jpg',offers:{price:'15000',priceCurrency:'KRW'}}])]},'https://books.example.com/l');
  assert.equal(longer.kind,'digital');assert.equal(longer.name,'달빛 정원 개정판');assert.equal(longer.price,'');assert.deepEqual(longer.images,['https://books.example.com/l.jpg']);
  // 책 곁에 따로 파는 해설 강의(강의이면서 상품)는 책과 합치지 않는다: 강의 사진과 강의 값이 책의 것이 되지 않는다
  const guide={'@type':['Course','Product'],name:'달빛 정원 해설 강의',image:'https://books.example.com/g.jpg',offers:{price:'99000',priceCurrency:'KRW'}},novel={'@type':'Book',name:'달빛 정원',image:'https://books.example.com/n.jpg'};
  for(const ld of [[novel,guide],[guide,novel]]){const got=pageFacts({url:'https://books.example.com/n',title:'달빛 정원',text:'',metas:{'og:image':'https://books.example.com/g.jpg'},ld:[JSON.stringify(ld)]},'https://books.example.com/n');
    assert.equal(got.name,'달빛 정원');assert.equal(got.price,'');assert.deepEqual(got.images,['https://books.example.com/n.jpg']);}
  // 여러 권을 늘어놓은 출판사 첫 쪽: 업종만 알고 아무 한 권의 이름과 값을 쓰지 않는다
  const shelf=pageFacts({url:'https://books.example.com/',title:'합성 출판',text:'',metas:{'og:site_name':'합성 출판','og:image':'https://books.example.com/all.jpg'},ld:[JSON.stringify([{'@type':'Organization',name:'합성 출판'},...['가','나','다'].map(x=>({'@type':'Book',name:`책 ${x}`,image:`https://books.example.com/${x.charCodeAt(0)}.jpg`,offers:{price:'15000',priceCurrency:'KRW'}}))])]},'https://books.example.com/');
  assert.equal(shelf.kind,'digital');assert.equal(shelf.name,'');assert.equal(shelf.price,'');assert.deepEqual(shelf.images,['https://books.example.com/all.jpg']);
  // 상품과 책을 한 항목에 함께 적은 쪽
  const both=pageFacts({url:'https://books.example.com/p/7',title:'합성 책',text:'',metas:{},ld:[JSON.stringify({'@type':['Product','Book'],name:'합성 책',image:'https://books.example.com/b7.jpg',offers:{price:'9900',priceCurrency:'KRW'}})]},'https://books.example.com/p/7');
  assert.equal(both.kind,'digital');assert.equal(both.price,'9,900원');assert.deepEqual(both.images,['https://books.example.com/b7.jpg']);
  // 앱의 아이콘은 화면 사진으로 쓰지 않고, 학원 소개 쪽에 딸린 강의는 그 쪽을 강의 상품으로 만들지 않는다
  assert.deepEqual(pageFacts({url:'https://app.example.com/',title:'합성 앱',text:'',metas:{},ld:[JSON.stringify({'@type':'MobileApplication',name:'합성 앱',image:'https://app.example.com/icon.png',screenshot:['https://app.example.com/1.png']})]},'https://app.example.com/').images,['https://app.example.com/1.png']);
  const school=pageFacts({url:'https://school.example.com/',title:'합성 요리 학원 본점',text:'',metas:{},ld:[JSON.stringify([{'@type':'EducationalOrganization',name:'합성 요리 학원'},{'@type':'Course',name:'주말 제과 반'}])]},'https://school.example.com/');
  assert.equal(school.kind,'place');assert.equal(school.name,'합성 요리 학원 본점');
  const bare=pageFacts({url:'https://books.example.com/p/3',title:'',text:'',metas:{'og:type':'book','og:title':'이름만 있는 책'},ld:[JSON.stringify({'@type':'SoftwareApplication',name:'합성 뷰어'})]},'https://books.example.com/p/3');
  assert.equal(bare.kind,'digital');assert.equal(bare.name,'이름만 있는 책','책 쪽인데 책 항목이 없으면 쪽 제목을 쓴다');
  // 조심할 표현: 합격 · 수익 보장, 베스트셀러, 평생 이용
  const words=text=>audit.buildProductAudit({industry:'digital',productName:'합성 강의',productText:text}).risks.map(risk=>risk.word);
  for(const line of ['합격 보장 과정','수강생 100% 합격','점수 상승 보장'])assert.ok(words(line).includes('합격 보장'),line);for(const line of ['수익 보장 강의','월 300만 원 벌기','자동 수익 만들기'])assert.ok(words(line).includes('수익 보장'),line);assert.ok(words('분야 베스트셀러').includes('베스트셀러'));assert.ok(words('한 번 사면 평생 소장').includes('평생 이용'));
  assert.equal(audit.auditIndustry('전자책'),'digital');
});

test('책과 상품을 가르는 잣대: 띄어쓰기, 부가 강의, 딸린 굿즈, 통화 빠진 값, 쇼핑몰 앱(12-22)',async()=>{
  const {pageFacts}=await import('./pulse-request-read.mjs'),I=name=>`https://shop.example.com/${name}.jpg`,won=price=>({price,priceCurrency:'KRW'});
  const read=(title,ld,metas={'og:type':'product'})=>pageFacts({url:'https://shop.example.com/1',title,text:'',metas,ld:[JSON.stringify(ld)]},'https://shop.example.com/1');
  const spaced=read('달빛정원',[{'@type':'Store',name:'합성 서점'},{'@type':'Book',name:'달빛 정원',image:I('b'),offers:won('12000')}]);
  assert.equal(spaced.kind,'digital');assert.equal(spaced.name,'달빛 정원');assert.equal(spaced.price,'12,000원');assert.deepEqual(spaced.images,[I('b')]);
  const camera={'@type':'Product',name:'미러리스 카메라 블랙',image:I('k'),offers:won('900000')},lesson={'@type':'Course',name:'미러리스 카메라 입문',image:I('c')};
  for(const ld of [[camera,lesson],[lesson,camera]]){const got=read('미러리스 카메라',ld);assert.equal(got.kind,'living');assert.equal(got.name,'미러리스 카메라 블랙');assert.equal(got.price,'900,000원');assert.deepEqual(got.images,[I('k')]);}
  const novel={'@type':'Book',name:'달빛 정원',image:I('n')},cards={'@type':'Product',name:'달빛 정원 엽서 세트',image:I('e'),offers:won('5000')};
  for(const ld of [[novel,cards],[cards,novel]]){const got=read('달빛 정원',ld);assert.equal(got.kind,'digital');assert.equal(got.name,'달빛 정원');assert.equal(got.price,'');assert.deepEqual(got.images,[I('n')]);}
  const noCurrency=read('달빛 정원',[{'@type':'Book',name:'달빛 정원',offers:{price:'27000'}},{'@type':'Product',name:'달빛 정원',offers:won('27000')}]);assert.equal(noCurrency.price,'27,000원');
  const mallApp={'@type':'MobileApplication',name:'합성몰',screenshot:I('app')};
  for(const type of ['product','website']){const got=read('미러리스 카메라 | 합성몰',[mallApp,camera],{'og:type':type,'og:site_name':'합성몰'});assert.equal(got.kind,'living',type);assert.deepEqual(got.images,[I('k')],type);}
  const own=read('온도 노트',[{'@type':'Product',name:'온도 노트',image:I('icon')},{'@type':'SoftwareApplication',name:'온도 노트',screenshot:I('s')}]);assert.equal(own.kind,'app');assert.deepEqual(own.images,[I('s'),I('icon')],'같은 이름의 앱은 아이콘보다 화면이 먼저다');
  const sub=read('온도 노트',[{'@type':'SoftwareApplication',name:'온도 노트',screenshot:I('s')},{'@type':'Product',name:'프리미엄 구독권'}],{});assert.equal(sub.kind,'app','앱 쪽에 딸린 구독권은 앱을 밀어내지 않는다');
});

test('쪽의 주인공 하나: 나눠 적은 강의, 책 진열, 판 표시, 딸린 구독권과 공유 그림(12-22)',async()=>{
  const {pageFacts}=await import('./pulse-request-read.mjs'),I=name=>`https://shop.example.com/${name}.jpg`,won=price=>({price,priceCurrency:'KRW'});
  const read=(title,ld,metas={})=>pageFacts({url:'https://shop.example.com/1',title,text:'',metas,ld:[JSON.stringify(ld)]},'https://shop.example.com/1');
  // 한 강의를 Course(소개와 사진)와 CourseInstance(분반과 수강료)로 나눠 적은 쪽
  const course={'@type':'Course',name:'파이썬 입문',image:I('py'),description:'처음부터 차근차근 배워요'},klass={'@type':'CourseInstance',name:'파이썬 입문 주말반',offers:won('350000')};
  for(const ld of [[course,klass],[klass,course]]){const got=read('파이썬 입문 주말반',ld,{'og:image':I('py')});assert.equal(got.kind,'digital');assert.equal(got.name,'파이썬 입문 주말반');assert.equal(got.price,'350,000원');assert.equal(got.description,'처음부터 차근차근 배워요');assert.deepEqual(got.images,[I('py')]);}
  // 같은 책을 종이책과 전자책 두 항목으로 적은 쪽
  const forms=read('달빛 정원',[{'@type':'Book',name:'달빛 정원',image:I('b')},{'@type':'EBook',name:'달빛 정원 (전자책)',offers:won('9900')}]);assert.equal(forms.price,'','전자책 값을 종이책 이름에 붙이지 않는다');assert.deepEqual(forms.images,[I('b')]);
  // 책 여러 권을 늘어놓은 쪽은 책마다 상품 표시가 있거나 굿즈가 섞여도 아무 하나를 고르지 않는다
  const shelf=['가','나'].map(x=>({'@type':['Book','Product'],name:`책 ${x}`,image:I('s'+x.charCodeAt(0)),offers:won('15000')})),goods={'@type':'Product',name:'독서대',image:I('g'),offers:won('30000')};
  for(const [ld,metas] of [[shelf,{}],[shelf,{'og:type':'book'}],[[goods,...shelf.map(item=>({...item,'@type':'Book'}))],{'og:type':'book'}]]){const got=read('이달의 신간',ld,metas);assert.equal(got.kind,'digital');assert.equal(got.name,'이달의 신간');assert.equal(got.price,'');assert.deepEqual(got.images,[]);}
  // 통화가 빠진 항목 값은 쪽에 따로 적힌 값을 가리지 않는다
  assert.equal(read('달빛 정원',[{'@type':'Book',name:'달빛 정원',offers:{price:'27000'}}],{'product:price:amount':'27000','product:price:currency':'KRW'}).price,'27,000원');
  // 판 표시만 다른 책이 곁에 있으면 업종은 책으로 알되, 그 책의 값과 표지는 붙이지 않는다
  const revised=read('달빛 정원',[{'@type':'Product',name:'달빛 정원'},{'@type':'Book',name:'달빛 정원 개정판',image:I('r'),offers:won('18000')}]);assert.equal(revised.kind,'digital');assert.equal(revised.price,'');assert.deepEqual(revised.images,[]);
  // 말머리가 붙은 강의는 이름이 짧게 겹친 상품보다 먼저다
  const photoshop=read('포토샵 입문 강의',[{'@type':'Product',name:'포토샵',offers:won('900000')},{'@type':'Course',name:'[2026] 포토샵 입문 강의',offers:won('350000')}]);assert.equal(photoshop.name,'[2026] 포토샵 입문 강의');assert.equal(photoshop.price,'350,000원');
  // 앱 쪽에 딸린 구독권은 이름도 값도 사진도 앱의 것이 되지 않는다(사이트 이름과 앱 이름이 같아도)
  const app={'@type':'SoftwareApplication',name:'온도 노트',screenshot:I('s')},pass={'@type':'Product',name:'프리미엄 구독권',image:I('p'),offers:won('4900')};
  for(const metas of [{},{'og:site_name':'온도 노트'}])for(const ld of [[app,pass],[pass,app]]){const got=read('온도 노트',ld,metas);assert.equal(got.kind,'app');assert.equal(got.name,'온도 노트');assert.equal(got.price,'');assert.deepEqual(got.images,[I('s')]);}
  // 공유 그림이 쇼핑몰 앱 화면이나 부가 강의 사진이어도 상품 사진에 섞이지 않는다
  const camera={'@type':'Product',name:'미러리스 카메라 블랙',image:I('k')};
  assert.deepEqual(read('미러리스 카메라 | 합성몰',[{'@type':'MobileApplication',name:'합성몰',screenshot:I('app')},camera],{'og:site_name':'합성몰','og:image':I('app')}).images,[I('k')]);
  assert.deepEqual(read('미러리스 카메라',[{'@type':'Course',name:'무료 촬영 강의',image:I('c')},camera],{'og:image':I('c')}).images,[I('k')]);
  // 주인공의 사진이 없을 때도 딸린 상품의 사진으로 채우지 않는다. 따로 적힌 공유 그림은 쓴다
  assert.deepEqual(read('달빛 정원',[{'@type':'Book',name:'달빛 정원'},{'@type':'Product',name:'달빛 정원 엽서 세트',image:I('e')}],{'og:image':I('e')}).images,[]);
  assert.deepEqual(read('달빛 정원',[{'@type':'Book',name:'달빛 정원'},{'@type':'Product',name:'달빛 정원 엽서 세트',image:I('e')}],{'og:image':I('share')}).images,[I('share')]);
});
test('쪽의 주인공 하나: 다른 분반, 매장의 소개 도서, 비슷한 이름의 상품, 앱과 상품이 갈리지 않는 쪽(12-22)',async()=>{
  const {pageFacts}=await import('./pulse-request-read.mjs'),I=name=>`https://shop.example.com/${name}.jpg`,won=price=>({price,priceCurrency:'KRW'});
  const read=(title,ld,metas={})=>pageFacts({url:'https://shop.example.com/1',title,text:'',metas,ld:[JSON.stringify(ld)]},'https://shop.example.com/1');
  // 다른 분반의 수강료는 가져오지 않는다. 같은 이름의 상품 항목이 있어도 강의 소개와 사진은 남는다
  const course={'@type':'Course',name:'파이썬 입문',image:I('py'),description:'처음부터 차근차근 배워요'},weekend={'@type':'CourseInstance',name:'파이썬 입문 주말반'};
  const other=read('파이썬 입문 주말반',[course,{'@type':'CourseInstance',name:'파이썬 입문 평일반',offers:won('150000')},weekend]);assert.equal(other.name,'파이썬 입문 주말반');assert.equal(other.price,'');
  const three=read('파이썬 입문 주말반',[course,weekend,{'@type':'Product',name:'파이썬 입문 주말반',offers:won('350000')}]);assert.equal(three.kind,'digital');assert.equal(three.price,'350,000원');assert.equal(three.description,'처음부터 차근차근 배워요');assert.deepEqual(three.images,[I('py')]);
  // 매장 소개 쪽의 추천 도서는 매장을 책으로 바꾸지 않는다
  const store=read('봄서점 성수점',[{'@type':'Store',name:'봄서점 성수점'},{'@type':'Book',name:'달빛 정원',image:I('b')}]);assert.equal(store.kind,'place');assert.equal(store.name,'봄서점 성수점');
  // 이름이 비슷한 다른 상품의 값과 사진을 섞지 않고, 앞에 적힌 추천 상품보다 제목과 같은 상품을 고른다
  const wired=read('충전기',[{'@type':'Product',name:'충전기',image:I('w1')},{'@type':'Product',name:'무선 충전기',image:I('w2'),offers:won('39000')}]);assert.equal(wired.price,'');assert.deepEqual(wired.images,[I('w1')]);
  const bag=read('미러리스 카메라',[{'@type':'Product',name:'전용 가방',image:I('bag'),offers:won('45000')},{'@type':'Product',name:'미러리스 카메라',image:I('cam'),offers:won('900000')}],{'og:image':I('bag')});assert.equal(bag.name,'미러리스 카메라');assert.equal(bag.price,'900,000원');assert.deepEqual(bag.images,[I('cam')]);
  // 상품이나 앱이 여럿이면 적힌 차례가 아니라 제목에 가까운 것을 고른다
  const black=read('미러리스 카메라',[{'@type':'Product',name:'전용 가방',image:I('bag'),offers:won('45000')},{'@type':'Product',name:'미러리스 카메라 블랙',image:I('cam'),offers:won('900000')}]);assert.equal(black.name,'미러리스 카메라 블랙');assert.equal(black.price,'900,000원');
  const second=read('온도 노트',[{'@type':'MobileApplication',name:'합성몰',screenshot:I('m')},{'@type':'MobileApplication',name:'온도 노트',screenshot:I('s')}]);assert.equal(second.name,'온도 노트');assert.deepEqual(second.images,[I('s')]);
  // 이름이 상품을 품은 강의의 사진은 공유 그림으로 적혀 있어도 상품 사진이 되지 않는다
  assert.deepEqual(read('미러리스 카메라',[{'@type':'Product',name:'미러리스 카메라'},{'@type':['Course','Product'],name:'미러리스 카메라 무료 촬영 강의',image:I('c')}],{'og:image':I('c')}).images,[]);
  // 상품 표시가 함께 붙은 쇼핑몰 앱의 화면도 마찬가지다. 상품이 스스로 적은 사진은 공유 그림과 같아도 남는다
  assert.deepEqual(read('합성몰 카메라',[{'@type':'Product',name:'합성몰 카메라'},{'@type':['Product','SoftwareApplication'],name:'합성몰',screenshot:I('m')}],{'og:image':I('m')}).images,[]);
  assert.deepEqual(read('충전기',[{'@type':'Product',name:'충전기',image:I('p')},{'@type':'Product',name:'무선 충전기',image:I('p')}],{'og:image':I('p')}).images,[I('p')]);
  // og:type이 책인데 책을 상품으로만 적은 서점: 앞의 추천 상품이 아니라 제목과 같은 상품을 읽는다
  const shop=read('달빛 정원',[{'@type':'Product',name:'추천 엽서',image:I('e'),offers:won('3000')},{'@type':'Product',name:'달빛 정원',image:I('b'),offers:won('18000')}],{'og:type':'book'});assert.equal(shop.kind,'digital');assert.equal(shop.name,'달빛 정원');assert.equal(shop.price,'18,000원');assert.deepEqual(shop.images,[I('b')]);
  // 제목이 상품 이름을 말하지 않아도, 쇼핑몰 이름과 같은 앱은 쇼핑몰의 앱이다
  const deal=read('오늘의 특가',[{'@type':'MobileApplication',name:'합성몰',screenshot:I('m')},{'@type':'Product',name:'충전기',image:I('c'),offers:won('9000')}],{'og:type':'product','og:site_name':'합성몰'});assert.notEqual(deal.kind,'app');assert.equal(deal.price,'9,000원');assert.deepEqual(deal.images,[I('c')]);
  // 이름이 강의를 품은 패키지의 값과 사진을 분반에 붙이지 않는다. 품는 강의가 여럿이면 가장 가까운 것과 묶는다
  const pack=read('파이썬 입문',[{'@type':'CourseInstance',name:'파이썬 입문'},{'@type':'Course',name:'파이썬 입문 종합 패키지',image:I('pkg'),offers:won('990000')}]);assert.equal(pack.price,'');assert.deepEqual(pack.images,[]);
  assert.deepEqual(read('파이썬 입문 주말반',[{'@type':'Course',name:'파이썬',image:I('far')},{'@type':'Course',name:'파이썬 입문',image:I('near')},{'@type':'CourseInstance',name:'파이썬 입문 주말반',offers:won('350000')}]).images,[I('near')]);
  // 이름이 같은 상품과 앱은 제목이 달라도 한 묶음이다
  const twin=read('신규 회원 혜택',[{'@type':'Product',name:'온도 노트'},{'@type':'SoftwareApplication',name:'온도 노트',description:'하루를 짧게 적어요',offers:won('9900')}]);assert.equal(twin.kind,'app');assert.equal(twin.price,'9,900원');assert.equal(twin.description,'하루를 짧게 적어요');
  // 앱과 상품 표시가 한 항목에 붙은 쪽은 아이콘이라도 남긴다
  const both=read('온도 노트',[{'@type':['Product','SoftwareApplication'],name:'온도 노트',image:I('icon')}]);assert.equal(both.kind,'app');assert.deepEqual(both.images,[I('icon')]);
  // 제목으로 가를 수 없는 쪽은 앱의 값을 상품 이름에 붙이지 않는다
  const mixed=read('신규 회원 혜택',[{'@type':'Product',name:'프리미엄 구독권'},{'@type':'SoftwareApplication',name:'온도 노트',offers:won('9900')}]);assert.equal(mixed.name,'프리미엄 구독권');assert.equal(mixed.price,'');
  // 교재 세트보다 제목에 가까운 강의가 먼저다
  const lesson=read('포토샵 입문 강의',[{'@type':'Product',name:'포토샵 입문 강의 교재 세트',offers:won('30000')},{'@type':'Course',name:'[실습] 포토샵 입문 강의',offers:won('350000')}]);assert.equal(lesson.price,'350,000원');
  assert.equal(read('포토샵 입문 특강',[{'@type':'Product',name:'포토샵 입문 특강 교재 세트',offers:won('30000')},{'@type':'Course',name:'[실습] 포토샵 입문 특강',offers:won('350000')}]).price,'350,000원');
  // 책 진열 쪽은 쪽에 적힌 값과 표지도 첫 책의 것으로 채우지 않는다
  const shelf=read('이달의 신간',['가','나'].map(x=>({'@type':['Book','Product'],name:`책 ${x}`,image:I(x==='가'?'a':'n'),offers:won('15000')})),{'og:image':I('a'),'product:price:amount':'15000','product:price:currency':'KRW'});assert.equal(shelf.price,'');assert.deepEqual(shelf.images,[]);
});

test('무작위 상세페이지 2만 쪽: 이름, 값, 사진은 언제나 이름이 같은 항목에서만 온다(12-22 설계 검토의 잣대)',async()=>{
  const {pageFacts}=await import('./pulse-request-read.mjs');
  let seed=20261222;const r=n=>{seed=seed+0x6D2B79F5|0;let x=Math.imul(seed^seed>>>15,1|seed);x=x+Math.imul(x^x>>>7,61|x)^x;return Math.floor(((x^x>>>14)>>>0)/4294967296*n);},pick=list=>list[r(list.length)];
  const names=['달빛 정원','달빛 정원 개정판','달빛 정원 (전자책)','달빛 정원 엽서 세트','달빛 정원 2026 한정판','파이썬 입문','파이썬 입문 주말반','파이썬 입문 평일반','파이썬 입문 종합 패키지','자바 스프링 주말반','충전기','무선 충전기','온도 노트','온도 노트 Pro','미러리스 카메라'],types=['Book','EBook','Course','CourseInstance','Product','ProductGroup','SoftwareApplication',['Book','Product'],['Course','Product'],['Product','SoftwareApplication']],editions=['달빛 정원','달빛 정원 개정판','달빛 정원 (전자책)','달빛 정원 2026 한정판'];
  const key=value=>String(value).toLowerCase().replace(/[\s\p{P}]+/gu,''),typed=(node,type)=>[].concat(node['@type']).includes(type);
  for(let i=0;i<20000;i++){
    // 항목마다 값과 사진이 달라서, 결과의 값과 사진이 어느 항목의 것인지 알 수 있다
    const offers=n=>{const own={price:String((n+1)*1000),priceCurrency:'KRW'};return pick([own,own,[{price:'',priceCurrency:'KRW'},own],[{price:'문의'},own],[{price:'0',priceCurrency:'KRW'},own],[{price:''},{price:0,priceCurrency:'KRW'},own],[{price:'777'},own]]);};
    const ld=Array.from({length:1+r(4)},(_,n)=>({'@type':pick(types),name:pick(names),...(r(3)?{image:`https://x.test/i${n}.jpg`}:{}),...(r(3)?{offers:offers(n)}:{}),...(r(2)?{screenshot:`https://x.test/s${n}.jpg`}:{})}));
    // 쪽의 공유 그림은 아무 항목의 사진이나 될 수 있다
    const shared=pick([undefined,...ld.flatMap(node=>[node.image,node.screenshot])]);
    const page={url:'https://x.test/p',title:pick([...names,'이달의 추천'])+pick(['',' | 합성몰']),text:'',metas:{'og:type':pick(['','product','book','website']),'og:site_name':pick(['','합성몰']),...(shared?{'og:image':shared}:{})},ld:[JSON.stringify(ld)]},got=pageFacts(page,page.url);
    // 분반 이름이 강의 이름을 품을 때만 한 강의로 본다
    const allowed=node=>key(node.name)===key(got.name)||typed(node,'CourseInstance')&&key(node.name).includes(key(got.name))||typed(node,'Course')&&key(got.name).includes(key(node.name));
    const why=()=>JSON.stringify({page,got:{name:got.name,price:got.price,images:got.images,typed:got.typed}}),isApp=node=>typed(node,'SoftwareApplication');
    // 제목과 이름이 똑같은 항목이 있으면 적힌 차례와 상관없이 그것이 주인공이다
    const exact=ld.find(node=>key(node.name)===key(page.title.split(' | ')[0]));if(exact)assert.equal(key(got.name),key(exact.name),`제목과 똑같은 항목을 고르지 않았다 ${why()}`);
    if(got.price){
      const from=ld[Number(got.price.replace(/\D/g,''))/1000-1];assert.ok(allowed(from),`값이 다른 항목의 것이다 ${why()}`);
      if(got.typed==='app')assert.ok(![].concat(from.offers).some(item=>Number(item.price)===0&&item.price!==''),`무료 앱에 유료 값이 붙었다 ${why()}`);
    }
    for(const url of got.images){
      const at=ld[Number(url.match(/(\d+)\.jpg$/)[1])];
      // 제목이 앱과도 상품과도 맞지 않는 쪽은 앱 광고로 보고 첫 앱의 화면을 쓴다(알고 두는 한계).
      // 판 표시만 다른 책의 표지는 공유 그림으로 적혀 있을 때만 남긴다
      const edition=url===shared&&got.typed==='digital'&&editions.includes(at.name)&&editions.includes(got.name);
      assert.ok(allowed(at)||edition||got.typed==='app'&&at===ld.find(isApp)&&(url===shared||/\/s\d/.test(url)),`사진이 다른 항목의 것이다 ${why()}`);
    }
  }
});

test('앱의 요금제와 대표 그림: 무료 앱에 유료 값을 붙이지 않고, 주인공이 적은 그림은 지우지 않는다(12-22)',async()=>{
  const {pageFacts}=await import('./pulse-request-read.mjs'),won=price=>({price,priceCurrency:'KRW'}),hero='https://x.test/hero.png';
  const read=ld=>pageFacts({url:'https://x.test/',title:'온도 노트 - 팀 노트 앱',text:'',metas:{'og:image':hero},ld:[JSON.stringify(ld)]},'https://x.test/');
  assert.equal(read([{'@type':'WebApplication',name:'온도 노트',offers:[won('0'),won('9900'),won('99000')]}]).price,'');
  assert.equal(read([{'@type':'WebApplication',name:'온도 노트',offers:[won('9900'),won('99000')]}]).price,'9,900원');
  assert.equal(read([{'@type':'WebApplication',name:'온도 노트',offers:[{price:'',priceCurrency:'KRW'},won('9900')]}]).price,'9,900원','빈 값은 무료가 아니다');
  assert.equal(read([{'@type':'WebApplication',name:'온도 노트',offers:[{price:'',priceCurrency:'KRW'},won('0'),won('9900')]}]).price,'','빈 값 뒤의 첫 요금제가 0원이면 무료다');
  const pro=read([{'@type':'SoftwareApplication',name:'온도 노트',image:hero},{'@type':'Product',name:'온도 노트 Pro',image:hero,offers:won('9900')}]);assert.equal(pro.name,'온도 노트');assert.equal(pro.price,'');assert.deepEqual(pro.images,[hero]);
});

test('AI에게 책과 강의 항목도 함께 보낸다: 곁에 적힌 앱만 보고 앱 광고로 고르지 않게(12-20)',async()=>{
  const {createPulseRequestReader}=await import('./pulse-request-read.mjs');let prompt='';
  const ld=JSON.stringify([{'@type':'Book',name:'달빛 정원'},{'@type':'Course',name:'달빛 정원 읽기 수업'},{'@type':'SoftwareApplication',name:'합성 뷰어'}]);
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:'synthetic-key-for-tests-0001'},fetchImpl:async(url,init)=>{prompt=JSON.parse(init.body).messages[0].content;return {ok:false,status:500,json:async()=>({})};},
    fetchPage:async()=>({ok:true,url:'https://books.example.com/p',title:'달빛 정원',text:'',metas:{},ld:[ld]}),fetchImage:async()=>null});
  const {read}=await reader.read({url:'https://books.example.com/p'});
  for(const name of ['"Book"','달빛 정원 읽기 수업','합성 뷰어'])assert.ok(prompt.includes(name),name);
  assert.equal(read.rec.kind,'digital');assert.equal(read.name,'달빛 정원');
});
