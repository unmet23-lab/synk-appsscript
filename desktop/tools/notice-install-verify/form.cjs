'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dst=path.join(process.env.RUNNER_TEMP,'notice-qa','signup');
fs.mkdirSync(dst,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({serviceWorkers:'block'});
  let form=false,complete=false;
  const stages=[];
  await page.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.pathname==='/auth/v1/signup' && req.method()==='POST'){
      if(!form||req.postDataJSON().email!=='solio-qa@example.invalid')return r.abort();
      complete=true;
      return r.fulfill({status:200,json:{id:'20000000-0000-4000-8000-000000000002',aud:'authenticated',email:'solio-qa@example.invalid',identities:[{provider:'email'}],user_metadata:{}}});
    }
    if(url.pathname==='/auth/v1/settings')return r.fulfill({json:{external:{email:true,google:true},disable_signup:false}});
    if(!form&&req.method()==='GET'&&url.origin==='https://synk.im'&&/^(?:\/id\/|\/assets\/)/.test(url.pathname))return r.continue();
    return r.abort();
  });
  try{
    await page.goto('https://synk.im/id/?view=signup',{waitUntil:'domcontentloaded',timeout:35000});
    await page.locator('#email-method').click({timeout:14000});
    await page.locator('#email').waitFor({timeout:4000});
    assert.ok((await page.locator('#auth-heading').innerText()).includes('가입'));
    await page.screenshot({path:path.join(dst,'signup.png')});
    form=true;
    stages.push('signup form visible');
    await page.fill('#email','solio-qa@example.invalid');
    await page.fill('#password',require('node:crypto').randomUUID()+'Qa!');
    if(await page.isVisible('#password-confirm'))await page.fill('#password-confirm',await page.inputValue('#password'));
    for(const key of ['signup-age'])if(await page.isVisible('#'+key)&&!await page.isChecked('#'+key))await page.check('#'+key);
    await page.click('#auth-submit',{timeout:5000});
    await page.waitForTimeout(2400);
    assert.ok(complete,'isolated signup request');
    const feedback=await page.locator('body').innerText();
    assert.match(feedback,/가입 확인 메일을 요청|메일.{0,25}(인증|확인|보냈|보내)|인증.{0,25}메일/);
    stages.push('synthetic signup accepted','email confirmation prompted');
    await page.screenshot({path:path.join(dst,'confirmation.png')});
    fs.writeFileSync(path.join(dst,'report.json'),JSON.stringify({ok:true,stages,server:'synthetic, no outgoing form data'}));
    console.log(stages);
  }catch(e){console.log((await page.locator('body').innerText()).slice(0,465)); throw e}
 } finally {await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
