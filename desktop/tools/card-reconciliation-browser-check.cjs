'use strict';

// 기존 Electron 시험의 실제 구독 방에서 돈장부 판독기·대조 worker를 사용한다. 파일 선택만 합성한다.
const fs = require('node:fs');
const path = require('node:path');
const {ipcMain} = require('electron');
const {createCardReconciliation} = require('../src/card-reconciliation-service.cjs');
const {parseCardFile} = require('../src/card-statement-input.cjs');

module.exports = async ({open,boot,until,wait,capture,check,profile,signedIn,subsRich,owner,before,goRoom}) => {
  const dir = path.join(profile,'card-fixtures');
  fs.mkdirSync(dir);
  const statement = path.join(dir,'synthetic-statement.csv'), receipt = path.join(dir,'synthetic-receipt.csv');
  const header = '거래일,가맹점명,종류,금액,통화,출처,상태,주문번호,원거래일,서비스\n';
  fs.writeFileSync(statement,header+[
    '2026-02-08,합성우루과이,청구,1.0001,UYW,카드명세,청구확정,UYW-QA,,',
    '2026-02-08,합성칠레,청구,1.0001,CLF,카드명세,청구확정,CLF-QA,,',
    '2026-02-03,합성달러,청구,10.50,USD,카드명세,청구확정,USD-Q,,',
    '2026-02-03,합성정밀양수,청구,1.2346,CLF,카드명세,청구확정,CLF-P,,',
    '2026-02-03,합성정밀음수,청구,1.2345,UYW,카드명세,청구확정,UYW-N,,',
    '2026-02-03,합성세자리,청구,2.001,KWD,카드명세,청구확정,KWD-P,,',
    '2026-02-03,합성두자리,청구,10.01,USD,카드명세,청구확정,USD-N,,',
    '2026-02-03,합성영차액,청구,13,JPY,카드명세,청구확정,JPY-Z,,',
    '2026-02-01,합성스튜디오,청구,10500,KRW,카드명세,청구확정,A,,',
    '2026-02-06,합성스튜디오,환불,4000,KRW,카드명세,환불확정,A,2026-02-01,',
    '2026-02-02,합성서점,청구,6000,KRW,카드명세,청구확정,B,,',
  ].join('\n'));
  fs.writeFileSync(receipt,header+[
    '2026-02-08,합성우루과이,청구,1.0000,UYW,영수증,결제완료,UYW-QA,,우루과이 정밀 대조',
    '2026-02-08,합성칠레,청구,1.0000,CLF,영수증,결제완료,CLF-QA,,칠레 정밀 대조',
    '2026-02-03,합성달러,청구,10.00,USD,영수증,결제완료,USD-Q,,달러 구독',
    '2026-02-03,합성정밀양수,청구,1.2345,CLF,영수증,결제완료,CLF-P,,합성정밀양수',
    '2026-02-03,합성정밀음수,청구,1.2346,UYW,영수증,결제완료,UYW-N,,합성정밀음수',
    '2026-02-03,합성세자리,청구,2,KWD,영수증,결제완료,KWD-P,,합성세자리',
    '2026-02-03,합성두자리,청구,10.02,USD,영수증,결제완료,USD-N,,합성두자리',
    '2026-02-03,합성영차액,청구,13,JPY,영수증,결제완료,JPY-Z,,합성영차액',
    '2026-02-01,합성스튜디오,청구,10000,KRW,영수증,결제완료,A,,편집 구독',
    '2026-02-05,합성스튜디오,환불,10000,KRW,영수증,환불완료,A,2026-02-01,',
    '2026-02-02,합성서점,청구,6000,KRW,영수증,결제완료,B,,전자책 구독',
    '2026-02-05,합성서점,환불,6000,KRW,영수증,환불완료,B,2026-02-02,',
  ].join('\n'));

  const invalidWorkbook = path.join(dir,'synthetic-formula.xlsx');
  const {writeZip} = require('../src/office-ooxml.cjs');
  const bankColumns = ['거래일','이용카드','가맹점명','승인번호','금액','매입구분','거래통화','최초결제일자','해외이용금액','취소상태'];
  const headings = bankColumns.map((name,i) => '<c r="'+String.fromCharCode(65+i)+'1" t="inlineStr"><is><t>'+name+'</t></is></c>').join('');
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const parts = new Map([
    ['xl/workbook.xml','<workbook xmlns:r="'+rel+'"><sheets><sheet name="신한" r:id="s"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="s" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml','<worksheet><sheetData><row r="1">'+headings+'</row><row r="2"><c r="E2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>'],
  ]);
  fs.writeFileSync(invalidWorkbook,writeZip({entries:[...parts.keys()].map(name=>({name}))},parts));
  const missingFile = path.join(dir,'absent-statement.csv');
  const originalReceipt = fs.readFileSync(receipt,'utf8');
  const badHeader=path.join(dir,'synthetic-bad-header.csv');
  fs.writeFileSync(badHeader,'형식시험\n합성상점');
  const dateStatement=path.join(dir,'synthetic-date-statement.csv'), dateReceipt=path.join(dir,'synthetic-date-receipt.csv');
  fs.writeFileSync(dateStatement,[
    '거래일,가맹점명,종류,금액,통화,출처,상태',
    '2026-03-01 09:00:06.125,합성정시,청구,5100,KRW,카드명세,청구확정',
    '2026-03-01 08:00:01.345,합성초차이,청구,2200,KRW,카드명세,청구확정',
    '2026-03-01,합성서점,청구,10000,KRW,카드명세,청구확정',
    '2026-03-01,합성 분리,청구,4300,KRW,카드명세,청구확정',
    '2026-03-01 10:00,합성차액,청구,10400,KRW,카드명세,청구확정',
    '2026-03-01 10:00,합성복수,청구,10000,KRW,카드명세,청구확정',
    '2026-03-01 15:00,합성복수,청구,20000,KRW,카드명세,청구확정',
  ].join('\n'));
  fs.writeFileSync(dateReceipt,[
    '거래일,가맹점명,종류,금액,통화',
    '2026-03-01 09:00:06.125,합성정시,청구,5100,KRW',
    '2026-03-01 08:00:02.678,합성초차이,청구,2200,KRW',
    '2026-03-01,합성서점,청구,10000,KRW',
    '2026-03-01,합성분리,청구,4300,KRW',
    '2026-03-01 10:00,합성차액,청구,10000,KRW',
    '2026-03-01 10:00,합성복수,청구,10000,KRW',
  ].join('\n'));

  const visible = "e=>!!e&&!!e.getClientRects().length&&!e.closest('[hidden],[inert]')&&getComputedStyle(e).visibility!=='hidden'";
  const cost = '[data-rows] button.row[data-key="cost"]';
  const action = '[data-room-act^="card-"]';
  const screens = [[1440,900],[390,844]];
  const q = JSON.stringify;
  const queries = [];
  let current, service, picked = [];
  ipcMain.handle('orb-qa-cards', async (event,verb,requested,role) => {
    const result = await service.request(verb,requested,role,()=>event.sender === current?.win.webContents);
    queries.push({verb,role,canceled:result?.canceled,files:[result?.statementFiles,result?.receiptFiles],
      items:result?.report?.items?.map(x=>[x.label,x.chargeDifference,x.refundStatus,x.refundAmount]),code:result?.code});
    return result;
  });

  async function pauseFor(w,script,test,description,timeout=10000) {
    let value;
    for (const start=Date.now(); Date.now()-start<timeout;) {
      value = await w.js(script);
      if (test(value)) return value;
      await wait(100);
    }
    const visibleActions = await w.js("Array.from(document.querySelectorAll('button')).filter("+visible+").slice(0,55).map(x=>[x.dataset.roomAct||x.dataset.key||x.dataset.orbAct||'',x.textContent.trim().slice(0,45)])");
    throw Error(description+' '+JSON.stringify({value,visibleActions,queries:queries.slice(-4)}).slice(0,1800));
  }
  async function click(w,selector,words=null) {
    const lookup = '(()=>Array.from(document.querySelectorAll('+q(selector)+')).filter('+visible+').find(e=>' +
      (words ? 'new RegExp('+q(words)+').test(e.textContent+" "+(e.getAttribute("aria-label")||"")+" "+(e.dataset.roomAct||""))' : 'true')+'))()';
    await pauseFor(w,'!!'+lookup,Boolean,'control missing '+selector+' '+words);
    if (!await w.js('(()=>{const e='+lookup+';if(!e||e.disabled)return false;e.scrollIntoView({block:"center"});e.focus();e.click();return true;})()')) throw Error('disabled '+words);
    await wait(160);
  }
  async function setup(empty, size, input = {}) {
    const [width,height] = size;
    current = await open({width,height,cards:true});
    const w=current;
    service = createCardReconciliation({getBinding:()=>({owner,generation:'qa'}),
      pick:async role=>{
        if (!picked.length) return {canceled:true,filePaths:[]};
        const next=picked.shift();
        if (next.role!==role) throw Error('QA picker role');
        return next.path?{canceled:false,filePaths:[next.path]}:{canceled:true,filePaths:[]};
      }});
    await boot(w,{subs:empty?{...subsRich,rows:[]}:subsRich,...input},{restore:signedIn('none'),fold:true});
    const entered=await until(w,s=>s.mode==='app'&&s.ui==='app',{timeout:22000});
    if(!entered.ok)throw Error('Solio login '+JSON.stringify(entered.state));
    await wait(750);
    // 12-06 최종부터 첫 화면은 원클릭 콕핏이다. 카드 대조 입구가 선 구독 방은 콕핏의 「AI 구독과 남은 한도」 줄로 사람처럼 연다(orb-face-browser-qa.cjs goRoom)
    const g=await goRoom(w,'subs');
    if(!g.ok)throw Error('Solio subscriptions room '+JSON.stringify(g));
    return w;
  }
  async function showCost(w) {
    const details = '[data-room="solio"] [data-details]';
    if (await w.js('(()=>{const e=document.querySelector('+q(details)+');return ('+visible+')(e)&&e.getAttribute("aria-expanded")!=="true";})()')) await click(w,details);
    await click(w,cost);
  }
  async function captureMessage(w, words, name) {
    const find = 'Array.from(document.querySelectorAll(".more:not([inert]) p")).find(e=>e.textContent.includes('+q(words)+'))';
    await pauseFor(w,'!!('+find+')',Boolean,'message missing '+words);
    await w.js('('+find+').scrollIntoView({block:"center",behavior:"instant"})');
    await wait(500);
    const proof=await w.js('(()=>{const e='+find+';const r=e.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {visible:!!hit&&e.contains(hit),hit:hit?.outerHTML?.slice(0,160),ancestors:(()=>{const a=[];for(let n=e;n&&a.length<10;n=n.parentElement){const x=n.getBoundingClientRect();a.push([n.className,x.y,x.height,n.scrollTop,n.clientHeight,n.scrollHeight,getComputedStyle(n).overflowY,getComputedStyle(n).opacity])}return a;})(),x:r.left,y:r.top,width:r.width,height:r.height,text:e.textContent}})()');
    check('message appears in viewport '+name,proof.visible,proof);
    await capture(w,name);
  }
  async function checkHelp(w,empty,width) {
    await click(w,action,'card-help');
    const readExamples = '(' + (() => {
      const nodes = [...document.querySelectorAll('.more:not([inert]) .more-cmd code')]
        .filter(el => el.getClientRects().length);
      const selection = document.getSelection();
      return nodes.map(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        selection.removeAllRanges();
        selection.addRange(range);
        const selected = selection.toString();
        selection.removeAllRanges();
        return {text:selected,selectable:getComputedStyle(node).userSelect === 'text' && selected === node.textContent};
      });
    }).toString() + ')()';
    const examples = await pauseFor(w,readExamples,rows=>rows.length>=2,'CSV examples not available');
    const lines = examples.flatMap(row=>row.text.split(/\r?\n/));
    const headers = lines.flatMap((text,i)=>text.split(',').includes('가맹점명') ? [i] : []);
    const account = empty?'empty':'populated';
    check('help example text can be selected '+account+' '+width,
      examples.every(row=>row.selectable)&&headers.length===2,{lines});
    for (const [i,role] of ['statement','receipt'].entries()) {
      const block=lines.slice(headers[i],headers[i+1]);
      const parsed=parseCardFile({name:'help.csv',role,bytes:Buffer.from(block.join('\n'))});
      check('selected help example parses as '+role+' '+account+' '+width,
        parsed.rows.length>0&&!parsed.pending&&!parsed.invalid,{csv:block,rows:parsed.rows.length});
      await captureMessage(w,block[1],'card-help-'+role+'-'+account+'-'+width);
    }
    const guidance=await w.js("Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>/신한/.test(t)&&/시각|시간/.test(t))");
    if(!guidance)throw Error('Shinhan transaction time guidance not found');
    await captureMessage(w,guidance,'card-help-matching-'+account+'-'+width);
    await click(w,action,'card-help');
  }
  async function checkSubscriptionStates(size) {
    const [width] = size;
    const w = await setup(true,size,{holdSubscriptionRead:true,subs:null});
    const ipcBefore = queries.length;
    const room = '[data-room="solio"]';
    async function captureState(state, expected) {
      const condition = '(()=>{const room=document.querySelector('+q(room)+');const button=room?.querySelector('+q(cost)+');'
        +'const say=room?.querySelector("[data-say]")?.textContent?.trim()||"";'
        +'return {visible:('+visible+')(button),label:button?.textContent,say,page:document.documentElement.scrollWidth,width:innerWidth};})()';
      const shown = await pauseFor(w,condition,proof=>proof.visible&&(expected ? proof.say.includes(expected) : proof.say === ''),'missing card entry '+state);
      check('subscription '+state+' still shows local card entry '+width,
        shown.label.includes('명세·영수증 대조')&&shown.page<=shown.width+1&&queries.length===ipcBefore,shown);
      await capture(w,'card-subscription-'+state+'-'+width);
    }
    try {
      await pauseFor(w,"window.__orbFixture.calls().includes('subs-snapshot')",Boolean,'subscription read did not start');
      await captureState('loading','');
      await w.js('window.__orbFixture.releaseSubscriptionRead()');
      await captureState('read-error','구독 자료를 읽지 못했습니다');
      const errorAuth = {configured:true,status:'error',signedIn:false,sessionGeneration:11,
        error:{code:'NETWORK',retryable:true}};
      await w.js('window.__orbFixture.setAuth('+q(errorAuth)+')');
      await captureState('account-error','계정 연결을 확인하지 못했습니다');
    } finally { service.discard();w.win.destroy();current=null; }
  }
  async function run(empty,size) {
    const [width]=size;
    const w=await setup(empty,size);
    try {
      if(before){await capture(w,'before-subscriptions-'+(empty?'empty':'populated')+'-'+width);return;}
      await capture(w,'card-entry-'+(empty?'empty':'populated')+'-'+width);
      if (!empty) {
        const details = '[data-room="solio"] [data-details]';
        const collapsed = await w.js('(()=>{const e=document.querySelector('+q(details)+');e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {text:e.textContent,collapsed:e.getAttribute("aria-expanded")==="false",visible:e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};})()');
        check('subscriber discovers named feature before expanding details '+width,
          collapsed.collapsed && collapsed.visible && collapsed.text.includes('명세·영수증 대조'),collapsed);
        const readHeight = await w.js('(()=>{const text=document.querySelector("[data-room=solio] [data-read]");return text.getBoundingClientRect().height/parseFloat(getComputedStyle(text).lineHeight);})()');
      check('read timestamp beside feature name stays within two lines '+width,Number.isFinite(readHeight)&&readHeight>=0.9&&readHeight<=2.1,{readHeight});
      await capture(w,'card-discovery-populated-'+width);
        await click(w,details);
        const row = await w.js('(()=>{const e=document.querySelector('+q(cost)+');e.scrollIntoView({block:"center"});return {text:e.textContent,label:e.getAttribute("aria-label"),visible:('+visible+')(e)};})()');
        check('existing fee row names the feature visually and accessibly '+width,row.visible &&
          [row.text,row.label].every(s=>s&&s.includes('명세·영수증 대조')),row);
        await capture(w,'card-cost-entry-populated-'+width);
      }
      if(empty){
        const entry = await w.js('Array.from(document.querySelectorAll('+q(action)+')).some('+visible+')');
        if(!entry) await showCost(w);
      } else await showCost(w);
      await click(w,action,'대조|파일 추가|card-open');
      await checkHelp(w,empty,width);
      const explicit = verb => queries.filter(x=>x.verb===verb).length;
      const waitIpc=async (verb,n)=>{for(let i=0;i<100;i++){if(explicit(verb)>n)return;await wait(100);}throw Error('missing IPC '+verb);};
      const pressed=async (pattern,verb)=>{const n=explicit(verb);await click(w,action,pattern);await waitIpc(verb,n);};
      picked=[{role:'statement'},{role:'statement',path:statement},{role:'receipt',path:receipt}];
      await pressed('명세.*(고르|선택|추가)|card-statement','select');
      check('cancel preserves selection '+width,queries.at(-1).canceled&&queries.at(-1).files.every(n=>n===0),queries.at(-1));
      await pressed('명세.*(고르|선택|추가)|card-statement','select');
      await pressed('영수증.*(고르|선택|추가)|card-receipt','select');
      const items=queries.filter(x=>x.verb==='select').at(-1).items;
      check('native worker returned charge difference and two refunds '+width,items?.some(x=>x[1]===500&&x[2]==='부분 반영'&&x[3]===4000)&&items?.some(x=>x[2]==='미확인'),{items});
      const shown = await pauseFor(w,"document.body.innerText",s=>/500/.test(s)&&/부분/.test(s)&&/미확인|확인되지/.test(s),'report not shown');
      check('customer sees both refund dispositions and difference '+width,/500/.test(shown)&&/부분/.test(shown)&&/미확인|확인되지/.test(shown));
      for (const [merchant,expected,name] of [
        ['합성정밀양수','카드 청구 1.2346 CLF · 영수증 1.2345 CLF · 차액 0.0001 CLF','positive'],
        ['합성정밀음수','카드 청구 1.2345 UYW · 영수증 1.2346 UYW · 차액 -0.0001 UYW','negative'],
        ['합성세자리','카드 청구 2.001 KWD · 영수증 2 KWD · 차액 0.001 KWD'],
        ['합성두자리','카드 청구 10.01 USD · 영수증 10.02 USD · 차액 -0.01 USD'],
        ['합성영차액','카드 청구 13 JPY · 영수증 13 JPY · 차액 0 JPY'],
      ]) {
        const line=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes("+q(merchant)+"))",Boolean,'missing currency '+merchant);
        check('currency precision '+merchant+' '+(empty?'empty':'populated')+' '+width,line.includes(expected),{line});
        if(name) await captureMessage(w,expected,'card-precision-'+name+'-'+(empty?'empty':'populated')+'-'+width);
      }
      const usd=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('달러 구독')&&t.includes('USD'))",Boolean,'USD matched report missing');
      check('customer sees USD charge receipt and difference '+width,usd.includes('카드 청구 10.5 USD')&&usd.includes('영수증 10 USD')&&usd.includes('차액 0.5 USD'),{usd});
      await captureMessage(w,'차액 0.5 USD','card-usd-'+(empty?'empty':'populated')+'-'+width);
      for(const [code,label] of [['CLF','칠레 정밀 대조'],['UYW','우루과이 정밀 대조']]) {
        const search="Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes("+JSON.stringify(label)+")&&t.includes("+JSON.stringify(code)+"))";
        const row=await pauseFor(w,search,Boolean,code+' currency report missing');
        const needle='차액 0.0001 '+code;
        const full=row.includes('카드 청구 1.0001 '+code)&&new RegExp('영수증 1(?:\\.0{1,4})? '+code).test(row)&&row.includes(needle);
        check('four-decimal charge receipt and difference '+code+' '+width,full,{row});
        if(full) await captureMessage(w,needle,'card-four-decimal-'+code+'-'+(empty?'empty':'populated')+'-'+width);
      }
      await captureMessage(w,'차액 500원','card-report-'+(empty?'empty':'populated')+'-'+width);
      const bounds=await w.js("(()=>{const room=[...document.querySelectorAll('[data-room]')].find(x=>!x.hidden&&x.querySelector('[data-room-act^=card-]'));return {viewport:innerWidth,page:document.documentElement.scrollWidth,room:room?.clientWidth,content:room?.scrollWidth,actions:[...document.querySelectorAll('[data-room-act^=card-]')].filter("+visible+").map(x=>{const b=x.getBoundingClientRect();return [x.dataset.roomAct,Math.round(b.left),Math.round(b.right)]})}})()");
      check('card controls fit '+width,bounds.page<=bounds.viewport+1&&bounds.content<=bounds.room+1&&bounds.actions.every(x=>x[1]>=-1&&x[2]<=bounds.viewport+1),bounds);
      picked=[{role:'statement',path:receipt}];
      await pressed('명세.*(고르|선택|추가)|card-statement','select');
      check('invalid selection is rejected '+width,queries.at(-1).code==='CARD_INVALID_ROWS',queries.at(-1));
      const detail=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('형식 도움')&&t.includes('금액'))",Boolean,'invalid rows recovery missing');
      check('invalid input names file role and format recovery '+width,/명세/.test(detail)&&/영수증/.test(detail)&&/날짜/.test(detail),{detail});
      await captureMessage(w,detail,'card-error-'+(empty?'empty':'populated')+'-'+width);
      check('previous report retained after error '+width,await w.js("document.body.innerText.includes('차액 500원')"));
      picked=[{role:'statement',path:invalidWorkbook}];
      await pressed('card-statement','select');
      check('spreadsheet formula row is rejected '+width,queries.at(-1).code==='CARD_INVALID_ROWS',queries.at(-1));
      const workbookHelp=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('수식')&&t.includes('XLSX'))",Boolean,'workbook recovery not shown');
      check('customer can recover from invalid workbook without losing prior rows '+width,
        /오류/.test(workbookHelp)&&/머리줄|머리글|헤더/.test(workbookHelp)&&/원본/.test(workbookHelp)&&await w.js("document.body.innerText.includes('차액 500원')"),{workbookHelp});
      await captureMessage(w,workbookHelp,'card-workbook-recovery-'+(empty?'empty':'populated')+'-'+width);
      picked=[{role:'statement',path:missingFile}];
      await pressed('card-statement','select');
      const readFailure=queries.at(-1);
      check('unreadable file has the general read error '+width,readFailure.code==='CARD_READ',readFailure);
      const readHelp=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('복사')&&t.includes('폴더'))",Boolean,'local copy instructions not shown');
      check('read error offers local copy and selection '+width,/네트워크|공유/.test(readHelp)&&/다시 선택/.test(readHelp),{readHelp});
      await captureMessage(w,readHelp,'card-read-recovery-'+(empty?'empty':'populated')+'-'+width);
      picked=[{role:'statement',path:badHeader}];
      await pressed('card-statement','select');
      const wrongHeader=queries.at(-1);
      check('an unrecognized header is rejected '+width,wrongHeader.code==='CARD_FORMAT',wrongHeader);
      await captureMessage(w,'형식 도움에서 확인해 주세요','card-format-error-'+(empty?'empty':'populated')+'-'+width);
      const guide=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('같은 파일')&&t.includes('다시'))",Boolean,'same-file instructions missing');
      check('source changes require selecting the same file '+width,
        /명세 추가/.test(guide)&&/영수증 추가/.test(guide)&&!await w.js("!!document.querySelector('[data-room-act=card-compare]')"),{guide});
      await captureMessage(w,guide,'card-reselect-guide-'+(empty?'empty':'populated')+'-'+width);
      // 택한 적 있는 파일을 같은 경로에 고쳐 저장한다. 다시 고를 때만 워커가 새 금액을 읽어야 한다.
      const revised=originalReceipt.replace('합성스튜디오,청구,10000,KRW','합성스튜디오,청구,9700,KRW');
      if(revised===originalReceipt)throw Error('Missing original receipt for replacement');
      fs.writeFileSync(receipt,revised);
      try {
        check('editing receipt on disk preserves the previous report until selection '+width,
          await w.js("document.body.innerText.includes('차액 500원')"));
        picked=[{role:'receipt',path:receipt}];
        await pressed('card-receipt','select');
        const replacement=queries.at(-1);
        check('same-path selection replaces one receipt and recalculates immediately '+width,
          replacement.files.every(n=>n===1)&&replacement.items.some(x=>x[1]===800),replacement);
        await captureMessage(w,'차액 800원','card-reselected-'+(empty?'empty':'populated')+'-'+width);
      } finally { fs.writeFileSync(receipt,originalReceipt); }
      await pressed('초기화|비우기|지우기|card-clear','clear');
      check('clear removes both file roles '+width,queries.filter(x=>x.verb==='clear').at(-1)?.files.every(n=>n===0));
      await captureMessage(w,'이번 자료를 비웠습니다','card-cleared-'+(empty?'empty':'populated')+'-'+width);
      picked=[{role:'statement',path:dateStatement},{role:'receipt',path:dateReceipt}];
      await pressed('card-statement','select');
      await pressed('card-receipt','select');
      const candidate=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('합성서점')&&t.includes('청구 후보'))",
        t=>!!t&&t.includes('주문번호')&&/시각|시간/.test(t),'candidate explanation not shown');
      check('date-only source stays a candidate '+(empty?'empty':'populated')+' '+width,
        candidate.includes('10,000원')&&candidate.includes('차액 미확인')&&!candidate.includes('명세 확인액'),{candidate});
      await captureMessage(w,candidate,'card-candidate-'+(empty?'empty':'populated')+'-'+width);
      const unmatched=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('띄어쓰기')&&t.includes('통화'))",Boolean,'unmatched guidance missing');
      const mixed = await w.js("Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes('합성정시')&&t.includes('카드 청구 5,100원'))");
      check('confirmed and unmatched transactions coexist with scoped help '+width,!!mixed&&/명세/.test(unmatched),{mixed,unmatched});
      await captureMessage(w,unmatched,'card-unmatched-help-'+(empty?'empty':'populated')+'-'+width);
      for (const [merchant,kind,detail] of [['합성차액','different','추정 차액 400원'],['합성복수','multiple','카드 청구를 한 거래로 특정할 수 없음']]) {
        const row=await pauseFor(w,"Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes("+q(merchant)+")&&t.includes('청구 후보'))",Boolean,'missing candidate '+merchant);
        check('candidate explains '+kind+' '+(empty?'empty':'populated')+' '+width,
          row.includes(detail)&&row.includes('주문번호')&&row.includes('차액 미확인')&&!/시각|시간/.test(row.split(' · ').at(-1)),{row});
        await captureMessage(w,row,'card-candidate-'+kind+'-'+(empty?'empty':'populated')+'-'+width);
      }
      for (const [name,words,expected] of [
        ['confirmed-time','합성정시',['영수증 거래 시각','카드 청구 시각','09:00:06.125']],
        ['candidate-time','합성초차이',['영수증 거래 시각','08:00:02.678','청구 후보 시각','08:00:01.345','차액 미확인']],
        ['unmatched-time','15:00:00',['미대조','합성복수','2026-03-01 15:00:00']],
      ]) {
        const lookup="Array.from(document.querySelectorAll('.more:not([inert]) p')).map(e=>e.textContent).find(t=>t.includes("+q(words)+")&&t.includes("+q(expected[0])+"))";
        const line=await w.js(lookup);
        if(line) await captureMessage(w,line,'card-'+name+'-'+(empty?'empty':'populated')+'-'+width);
        check('transaction evidence '+name+' '+width,!!line&&expected.every(text=>line.includes(text))&&
          (name!=='candidate-time'||!line.includes('카드 청구 시각')),{line});
      }
    } finally {service.discard();w.win.destroy();current=null;}
  }
  try {
    if(!before) { for (const size of screens) await checkSubscriptionStates(size); }
    for (const size of screens) for (const empty of [false,true]) await run(empty,size);
  } finally {ipcMain.removeHandler('orb-qa-cards');}
};
