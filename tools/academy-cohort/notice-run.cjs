'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const A = require('../../experiences/academy-cohort/core.js');
const {prepare,deliver}=require('../../experiences/academy-cohort/notices.cjs');
const dir=path.join(os.homedir(),'Documents','SYNK-보관함','SHIFT','교육자양성_20261214','알림');
const historyDir=path.join(dir,'기록');
const disk=name=>fs.readFileSync(path.join(dir,name),'utf8').replace(/^\uFEFF/,'');
let phase='회사 문의함 연결';
async function run() {
  const {발송기록}=await import('../문의답장/실행.mjs');
  const ws=await require('../작업실예약.js').connect();
  const r=await ws.get('/api/website-inquiries');
  const sent=await 발송기록(ws);
  const now=Date.now();
  const latest=Date.parse(r.run?.lastSuccessAt);
  if(!(r.schedulerEnabled && r.settings.enabled && r.run.status==='ready' && r.run.lastCollectionStatus==='ready' &&
       now-latest>=0 && now-latest<900000 && Array.isArray(r.items)))throw Error('수집 상태 확인 필요');
  phase='연결.json과 수업.json 형식';
  const controls=JSON.parse(disk('연결.json'));
  const rows=A.load(disk('수업.json'));
  phase='발송 기록과 신청 번호 중복';
  fs.mkdirSync(historyDir,{recursive:true});
  const history=fs.readdirSync(historyDir).filter(f=>/^[a-f0-9]{64}\.json$/.test(f))
    .map(f=>JSON.parse(disk('기록/'+f))).sort((a,b)=>(a.at??Infinity)-(b.at??Infinity));
  const {cards,pending}=prepare({items:r.items,rows,controls,sent,history,now});
  const args=process.argv.slice(2);
  if(args.length) {
    phase='승인 번호와 안내 내용 변경';
    if(args.length!==2||args[0]!=='--한건발송승인'||!process.stdin.isTTY)throw Error('승인 조건 불일치');
    const chosen=cards.find(x=>x.token===args[1]);
    if(!chosen)throw Error('안내 변경');
    // 같은 날, 같은 수신처와 같은 원본의 미리 본 한 건만 발송한다.
    phase='발송 결과 미확인. 재시도 전에 문의함과 기록 대조';
    await deliver(chosen,historyDir,ws);
    console.log(chosen.id,'회사 발신함에서 전송을 확인했습니다.');
    return;
  }
  phase='안내 파일 쓰기';
  const text=['검사 시각 '+new Date(now).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}),
    '승인 대기 '+cards.length+'건, 확인 필요 '+pending.length+'건. 자동 발송은 하지 않습니다.',
    ...pending,...cards.map(c=>[c.id+' 문의 '+c.inquiry,c.subject,c.body,'한 건 승인 번호 '+c.token].join('\n'))].join('\n\n');
  fs.writeFileSync(path.join(dir,'현재 안내.txt'),text,{mode:0o600});
  // 예약에서는 이 출력이 기록 파일로 남는다. 안내 본문과 승인 번호는 위 비공개 파일에만 두고 건수만 찍는다.
  console.log(process.stdout.isTTY?text:text.split('\n\n',2).join('\n'));
}
run().catch(()=>{
  if(process.argv.length===2)fs.writeFileSync(path.join(dir,'현재 안내.txt'),phase+' 확인 필요. 이전 알림은 승인하지 마세요.');
  console.error(phase+' 확인 필요');
  process.exitCode=1;
});
