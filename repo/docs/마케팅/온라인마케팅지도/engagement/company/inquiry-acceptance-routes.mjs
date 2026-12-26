import {readFile} from 'node:fs/promises';
import {createAttemptLimiter} from './request-security.mjs';
import {answerQuote} from './inquiry-acceptance.mjs';

const files=new Map([
  ['/quote/',['public/quote-response.html','text/html']],
  ['/quote/response.js',['public/quote-response.js','text/javascript']],
  ['/quote/response.css',['public/quote-response.css','text/css']],
  ['/quote/copy.mjs',['inquiry-acceptance-copy.mjs','text/javascript']]
]);
const policy="default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
function reply(res,status,data,type='application/json'){
  res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
    'X-Robots-Tag':'noindex, nofollow, noarchive','Cross-Origin-Resource-Policy':'same-origin'});
  res.end(res.req?.method==='HEAD'?undefined:type==='application/json'?JSON.stringify(data):data);
}

export function createQuoteResponseRoutes({origin,body,clientAddress,store,websiteInquiries,clock}){
  const attempts=createAttemptLimiter({limit:45,windowMs:60000});
  const scope={store,websiteInquiries,clock};
  return async function handle(req,res,url){
    const path=url.pathname,asset=files.get(path),accept=path==='/api/quote/accept';
    const fail=status=>reply(res,status,{ok:false});
    if(url.search||url.origin!==origin)return fail(400);
    if(asset){
      if(!['GET','HEAD'].includes(req.method))return fail(405);
      try{return reply(res,200,await readFile(new URL('./'+asset[0],import.meta.url)),asset[1]);}
      catch{return fail(503);}
    }
    if(!accept&&path!=='/api/quote/view')return fail(404);
    if(req.method!=='POST')return fail(405);
    if(req.headers.origin!==origin||req.headers['x-synk-demo']==='1'||
      (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return fail(403);
    try{
      attempts.reserve(clientAddress(req));
      const input=await body(req,{maxBytes:768,maxChars:768});
      const result=answerQuote(scope,input,accept);
      return result?reply(res,200,result):fail(404);
    }catch(err){return fail([400,413,429].includes(err?.status)?err.status:503);}
  };
}

