'use strict';
// Owner-initiated, one quote, private Wi-Fi only. HTTP is not a secure
// transport on shared networks. No discovery, forwarding or public listener.
const os=require('node:os'),http=require('node:http');
const {randomBytes,randomInt}=require('node:crypto');
const {error}=require('./solio-ops-files.cjs');
const mobile=require('./solio-daily-mobile.cjs');
const local=ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const addresses=()=>Object.values(os.networkInterfaces()).flat().filter(n=>!n.internal&&n.family==='IPv4'&&local(n.address)).map(n=>n.address);
const secret=()=>randomBytes(24).toString('hex');
const invalid=()=>error('PAIR','연결이 끝났습니다. 같은 Wi-Fi에서 QR을 다시 만들어 주세요.');
function landing(){
  const msg=document.querySelector('p'),invite=location.hash.slice(1);
  history.replaceState(null,'','/');
  const ask=async(path,token)=>{
    const r=await fetch(path,{method:'POST',headers:{'X-Pair':token},cache:'no-store',redirect:'error'});
    if(!r.ok)throw Error();
    return r.json();
  };
  async function connect(){
    const {key,pin}=await ask('/join',invite);
    msg.textContent='PC에 이 번호를 입력하세요. 다른 사람에게 알려주지 마세요.';
    document.querySelector('strong').textContent=pin;
    for(;;){
      await new Promise(ok=>setTimeout(ok,1300));
      const {html}=await ask('/open',key);
      if(html){document.open();document.write(html);document.close();return;}
    }
  }
  connect().catch(()=>{msg.textContent='연결이 끝났습니다. PC에서 새 QR을 만드세요.';document.querySelector('strong').textContent='';});
}
function create(){
  let live;
  function stop(s=live){
    if(!s)return;
    if(live===s)live=null;
    clearInterval(s.timer);s.server.close();s.server.closeAllConnections();
    s.reply=s.html=s.ticket=null;
  }
  function valid(s){
    try{s.guard();}catch{return false;}
    return live===s&&s.expires>Date.now()&&s.ping>Date.now()-30000;
  }
  async function start({address,approved,revision,order,guard}){
    if(approved!==true||!addresses().includes(address)||!mobile.available(order,Date.now()))throw invalid();
    stop();
    const expires=Math.min(Date.now()+5*60000,order.expires);
    const s={invite:secret(),ref:secret(),expires,revision,guard,ping:Date.now(),stage:'scan',count:0,
      ticket:{version:order.version,nonce:secret(),expires},id:order.id};
    const server=s.server=http.createServer({maxHeaderSize:4096,requestTimeout:12000,headersTimeout:6000},async(req,res)=>{
      const send=(code,data='')=>{res.writeHead(code,{'Content-Type':typeof data==='string'?'text/html; charset=utf-8':'application/json',
        'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        'Connection':'close'});res.end(typeof data==='string'?data:JSON.stringify(data));};
      try{
        if(!valid(s)||!local(req.socket.remoteAddress)||req.headers.host!==s.host||++s.count>500)return send(403);
        if(req.url==='/'&&req.method==='GET'&&s.stage==='scan')return send(200,
          '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>솔리오 연결</title><body style="background:#0a0a0a;color:#fff;padding:8vw;font:18px/1.6 system-ui"><h1>내 PC 연결</h1><p>연결 중입니다.</p><strong style="font-size:46px;letter-spacing:.1em"></strong><script>('+landing.toString()+')()</script>');
        if(req.method!=='POST'||req.headers.origin!=='http://'+s.host)return send(403);
        const key=req.headers['x-pair'];
        if(req.url==='/join'&&s.stage==='scan'&&key===s.invite){
          s.invite=null;s.key=secret();s.pin=String(randomInt(100000,1000000));s.stage='verify';
          return send(200,{key:s.key,pin:s.pin});
        }
        if(!s.key||s.key!==key)return send(403);
        if(req.url==='/open'&&s.stage==='verify')return send(200,{});
        if(req.url==='/open'&&s.stage==='paired')return send(200,{html:s.html});
        if(req.url!=='/answer'||s.stage!=='paired'||req.headers['content-type']!=='application/json')return send(403);
        const size=Number(req.headers['content-length']);
        if(!Number.isInteger(size)||size<=0||size>3100000)return send(413);
        const chunks=[];let length=0;
        for await(const buf of req){length+=buf.length;if(length>size)throw invalid();chunks.push(buf);}
        const {decision,image,amount}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(!valid(s)||s.stage!=='paired'||!['approve','revise'].includes(decision)||
          !(amount===null||Number.isSafeInteger(amount)&&amount>0&&amount<1e12)||
          typeof image!=='string'||image.length>3000000||image&&!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(image))return send(400);
        s.reply={type:'solio-review-1',id:s.id,...s.ticket,decision,image,amount};
        s.stage='received';s.key=s.html=null;send(200,{ok:true});
      }catch{if(!res.headersSent)send(400);}
    });
    server.maxConnections=5;server.setTimeout(12000,socket=>socket.destroy());
    live=s;
    try{
      await new Promise((ok,no)=>{server.once('error',no);server.listen(0,address,ok);});
      server.on('error',()=>stop(s));server.unref();
      if(!valid(s))throw invalid();
      s.host=address+':'+server.address().port;
      s.timer=setInterval(()=>{if(!valid(s))stop(s);},1000);s.timer.unref();
      s.htmlFor=()=>mobile.page(order,{...s.ticket,live:s.key});
      const qr=require('./solio-daily-qr.cjs');
      return {ref:s.ref,expires,grid:qr('http://'+s.host+'/#'+s.invite)};
    }catch{stop(s);throw invalid();}
  }
  function command(v,revision){
    const s=live;
    if(!s||!valid(s)||s.ref!==v.ref||s.revision!==revision)throw invalid();
    if(v.op==='stop'){stop(s);return {};}
    if(v.op==='approve'&&s.stage==='verify'){
      if(s.pin!==v.pin){stop(s);throw invalid();}
      s.stage='paired';s.html=s.htmlFor();
    }else if(v.op!=='poll')throw invalid();
    s.ping=Date.now();
    return {stage:s.stage,reply:v.ack?undefined:s.reply};
  }
  function match(v,revision){
    const s=live;
    if(!s||!valid(s)||s.revision!==revision||s.stage!=='received'||s.ref!==v.ref||
      v.id!==s.id||v.version!==s.ticket.version||v.decision!==s.reply.decision||v.nonce!==s.ticket.nonce)throw invalid();
    return s.ticket;
  }
  return {start,command,match,stop:()=>stop()};
}
module.exports={create,addresses};
