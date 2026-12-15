w.setBackgroundThrottling(false);
const selector="document.querySelector('[data-orb-act=signup]')";
for(let i=0;i<120;i++){if(await run(selector+'?.getClientRects().length'))break;await wait(100)}
await wait(900);
await shot('welcome');
check('signup visible',await run(selector+'?.getClientRects().length'));
await run(selector+'.click()');
for(let i=0;i<50&&!links.length;i++)await wait(100);
check('signup handoff',links[0]==='https://synk.im/id/?view=signup');
const status=await new Promise((ok,fail)=>require('node:https').get(links[0],r=>{r.resume();ok(r.statusCode)}).on('error',fail));
check('signup page responds',status===200);
return {status};
