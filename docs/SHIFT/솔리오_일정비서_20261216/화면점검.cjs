const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge'});
try{
 const path=require('node:path');
 const output=path.resolve(__dirname,'../../../.tmp/solio-agenda-1216');
 const url=require('node:url').pathToFileURL(path.join(output,'index.html')).href;
 for(const [width,height] of [[1440,900],[390,844],[1280,720]]){
  const errors=[];
  const page=await browser.newPage({viewport:{width,height},hasTouch:width===390});
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,120))});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(req.url()!==url && !req.url().startsWith('data:'))errors.push(req.url())});
  page.setDefaultTimeout(6000);
  const buttons=()=>page.locator('button:visible');
  const button=text=>(['자료 요청','연락 사양','일정 취소'].includes(text)
    ? page.locator('#pane-detail .outcome-btn:visible') : buttons()).filter({hasText:text}).first();
  async function click(text){
    const target=button(text);
    if(width===390)await target.tap();else await target.click();
    await check();
  }
  const detail=()=>page.locator('#pane-detail').innerText();
  const display=()=>page.locator('body').innerText();
  const check=async()=>{
   const bad=await page.evaluate(()=>['html','body','.workspace','#pane-detail','#pane-list'].filter(s=>{
      const el=document.querySelector(s);return el && el.scrollWidth>el.clientWidth+2;
    }));
   assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
  };
  try{
   await page.goto(url);
   await page.evaluate(()=>document.fonts.ready);
   assert.match(await detail(),/다온상점/);
   await check();
   await page.screenshot({path:output+'/screen'+width+'.png'});
   await click('메뉴');
   await page.locator('[role="menu"]').waitFor();
   await page.keyboard.press('Escape');
   await click('순서 바꾸기');
   const selected=page.locator('.option-card[aria-checked="true"]');
   assert.match(await selected.innerText(),/10:00/);
   await selected.focus();
   await page.keyboard.press('ArrowLeft');
   assert.match(await selected.innerText(),/16:30/);
   assert.equal(await selected.evaluate(el=>el===document.activeElement),true);
   await click('오후 후보');
   await click('이 시간으로 준비하기');
   assert.match(await display(),/16:00/);
   await click('10:00 변경');
   await page.locator('[role="dialog"] .btn-primary').click();
   assert.match(await display(),/09:30/);
   await click('되돌리기');
   assert.match(await display(),/16:00/);
   if(width===390){await page.locator('#tab-list').tap();await page.locator('#tab-detail').tap()}
   await page.keyboard.press('Control+k');
   await page.locator('[role="dialog"]').waitFor();
   await page.keyboard.press('Tab');
   assert.equal(await page.locator('.goto-item.is-active:focus').count(),1);
   await page.keyboard.press('Escape');
   if(width!==390){
    await page.locator('.step-btn').filter({hasText:'거래처 미팅'}).click({button:'right'});
    const menu=page.locator('[role="menu"]');
    assert.ok(await menu.getByRole('menuitem',{name:'이전 일정'}).isEnabled());
    assert.ok(await menu.getByRole('menuitem',{name:'다음 일정'}).isDisabled());
    await page.keyboard.press('Escape');
   }
   await page.locator('#pane-detail h1').click({button:'right'});
   await page.locator('[role="menu"]').waitFor();
   await page.keyboard.press('Escape');
   await click('다음 일정');
   assert.match(await detail(),/360,000원/);
   await page.screenshot({path:output+'/quote'+width+'.png'});
   await click('다음 일정');
   await click('다음 일정');
   assert.doesNotMatch(await detail(),/담당자님/);
   await click('연락 사양');
   await click('연락 사양');
   await click('되돌리기');
   assert.doesNotMatch(await page.locator('#status-left').innerText(),/연락 사양/);
   await click('연락 사양');
   assert.doesNotMatch(await detail(),/담당자님/);
   await click('일정 취소');
   await click('일정 취소 확인');
   assert.match(await display(),/중지/);
   assert.doesNotMatch(await page.locator('#status-left').innerText(),/확정|출발/);
   await click('취소 되돌리기');
   assert.match(await page.locator('#status-left').innerText(),/연락 사양/);
   await click('자료 요청');
   await click('일정 취소');
   await click('일정 취소 확인');
   await click('10:00 변경');
   await page.locator('[role="dialog"] .btn-primary').click();
   await click('되돌리기');
   await click('취소 되돌리기');
   assert.match(await page.locator('#status-left').innerText(),/자료 요청/);
   await click('연락 사양');
   await click('자료 요청');
   await click('자료 요청');
   await click('다음 일정 (후속 초안 열기)');
   assert.match(await detail(),/다온상점 담당자님/);
   await page.screenshot({path:output+'/draft'+width+'.png'});
   await click('되돌리기');
   assert.doesNotMatch(await detail(),/다온상점 담당자님/);
   assert.match(await detail(),/거래처 미팅/);
   await click('다시 시작');
   assert.match(await detail(),/기존 일정과 겹칩니다/);
   console.log(width,'OK');
  }catch(e){console.error(width,e.stack.slice(0,420),errors,(await buttons().allTextContents()).map(x=>x.trim().slice(0,22)));process.exitCode=1}
  await page.close();
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
