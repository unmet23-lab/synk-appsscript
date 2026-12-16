'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {capture,register,cancel,view,reminders}=require('../src/office-mail-events.cjs');
const {randomUUID}=require('node:crypto');
const at=Date.parse('2026-12-16T08:00:00+09:00');
const meeting='2026년 12월 18일 오후 3시에 미팅이 가능할까요? 답장 부탁드립니다.';
function sample(original=meeting,extra={}){
  const rows=[original].flat().map((text,n)=>({provider:'gmail',sourceId:'private'+n,id:randomUUID(),thread:'t'+n,
    subject:'진행 확인',folder:'inbox',date:new Date(at-3600000).toISOString(),original:text,...extra}));
  const items=rows.map(r=>({id:r.id,source:{provider:r.provider,sourceId:r.sourceId},subject:r.subject,status:'답장 필요'}));
  const state={work:[],report:{weekScope:true,at,originals:{total:items.length,read:items.length},items}};
  const run=()=>capture(state,[{items:rows}],at);
  run();
  const list=()=>view(state,at).proposals;
  return {s:state,rows,list,run,p:list()[0]};
}
test('날짜와 시간은 서울 기준이고 상대 날짜는 수신일 기준이다',()=>{
  for(const [text,kind,day,time] of [
    [meeting,'meeting','2026-12-18','15:00'],
    ['내일 오전 12시 반까지 제출해 주세요.','submit','2026-12-17','00:30'],
    ['2026-12-25까지 결제 바랍니다.','pay','2026-12-25',''],
    ['Meeting on December 18, 2026 at 4:15 pm.','meeting','2026-12-18','16:15'],
    ['Please submit by Dec 23, 2026 12:00.','submit','2026-12-23','12:00'],
    ['Payment due tomorrow at 2 pm.','pay','2026-12-17','14:00'],
    ['1월 4일 17시까지 납부 바랍니다.','pay','2027-01-04','17:00']
  ]){
    const {p}=sample(text);
    assert.deepEqual([p?.kind,p?.day,p?.time],[kind,day,time],text);
    assert.doesNotMatch(JSON.stringify(p),/private|sourceId/);
  }
  const {p}=sample('내일 16:00 회의입니다.',{date:'2026-12-15T14:59:00Z'});
  assert.equal(p.day,'2026-12-16');
});
test('불명확한 시각이나 날짜, 시간대와 여러 후보는 선택하도록 남긴다',()=>{
  for(const text of ['내일이나 모레 회의','회의는 12/19에 합니다.','12월 20일 15:00~16:00 회의',
    '2026-12-28 09:00 UTC 미팅','2026-12-28 09:00 PST 미팅','다음 주에 회의','2026-02-31 09:00 미팅',
    '회의 내일 3시','Meeting on December 18, 2026 between 10 am and 2 pm','회의 내일 25:30']){
    const {p}=sample(text);assert.equal(p?.time,'',text);
    if(text!=='회의 내일 3시')assert.equal(p?.day,'',text);
  }
});
test('취소와 과거, 인용, 광고, 옛 수신, 서명, 불완전한 요청은 제안하지 않는다',()=>{
  for(const text of [meeting+' 취소입니다.', '2026-11-10 회의', '오늘 오전 7시 회의', '내일은 회의가 없습니다.',
    '확인\n> '+meeting,'안내\n-- \n'+meeting,'자료\nOn Tue wrote:\n'+meeting,'결제 완료. 내일 반영 예정',
    '참고 https://example.test/2026-12-20/meeting','Meeting tomorrow cancelled.','Please do not submit tomorrow.']){
    assert.equal(sample(text).p,undefined,text);
  }
  for(const extra of [{missingContext:true},{bulk:true},{folder:'sent'},{autoReply:true},{files:{review:1}},
    {subject:'[SOLIO TEST ABC123] meeting'},{subject:'(광고) 미팅'}])assert.equal(sample(meeting,extra).p,undefined);
  const {s,rows,list,run}=sample();
  rows.push({...rows[0],date:new Date(at).toISOString(),sourceId:'late',original:'취소합니다.'});
  run();assert.deepEqual(list(),[]);
  rows.pop();run();
  s.report.partial=true;
  assert.deepEqual(list(),[]);
});
test('원문과 보고가 유효해야 등록하고 같은 일정 또는 겹친 시각은 거절한다',()=>{
  const {s,rows,p,list,run}=sample([meeting,'내일 자료를 제출해 주세요.']);
  const second=list()[1];
  const add=(opts={})=>register(s,{id:p.id,day:p.day,time:p.time,...opts},at);
  for(const opts of [{day:'2026-02-31'},{day:'2026-12-14'},{time:''},{time:'27:59'}])
    assert.throws(()=>add(opts),{code:'VALUE'});
  for(const change of [x=>x.error='FAILED',x=>x.report.weekScope=false,x=>x.report.partial=true,x=>x.report.originals.read=0,
    x=>x.report.items[0].correction='note',x=>x.report.items[0].source.sourceId='other']){
    const t=structuredClone(s);change(t);
    assert.throws(()=>register(t,p,at),{code:'MAIL_CHANGED'});
  }
  add();
  assert.throws(()=>add(),{code:'MAIL_CHANGED'});
  assert.throws(()=>add({id:second.id,time:'15:29'}),{code:'VALUE'});
  add({id:second.id,time:'15:30'});
  assert.deepEqual(list(),[]);
  s.report.items[0].id=rows[0].id=randomUUID();run();
  assert.deepEqual(list(),[]);
  const back=JSON.parse(JSON.stringify(s));
  const {events}=view(back,at);
  assert.equal(events.length,2);
  assert.equal(events[0].mailId,rows[0].id);
  assert.doesNotMatch(JSON.stringify(events),/private|sourceId/);
  cancel(back,events[0].id,at);
  assert.equal(view(back,at).proposals.length,1);
  assert.throws(()=>cancel(back,events[0].id,at),{code:'MAIL_CHANGED'});
  assert.deepEqual(s.work,[]);
});
test('날짜만 있는 마감도 당일 한 번만 알리고 30일 경과 후 정리한다',()=>{
  const {s,p}=sample('내일까지 결제해 주세요.');
  register(s,p,at);
  const day=86400000;
  assert.equal(reminders(s,at),0);
  assert.equal(reminders(s,at+day),1);
  assert.equal(reminders(structuredClone(s),at+day),0);
  capture(s,[],at+day*32);
  assert.equal(s.mailEvents.length,0);
});

test('거절과 제안을 구분하고 인사 뒤에 있는 요청과 시각을 보존한다',()=>{
  for(const text of ['내일 오후 3시 반드시 제출해 주세요.','내일 오후 3시 반영 요청서 제출',
    'Meeting on December 18, 2026 at 3:00 p.m.','제안해 주신 12월 18일 오후 3시 미팅 가능합니다.',
    '감사합니다.\n내일 오후 3시 미팅 때 뵙겠습니다.','안녕하세요.\n감사합니다. 자료 확인했습니다.\n12월 20일 오후 3시까지 제출해 주세요.']){
    assert.equal(sample(text).p?.time,'15:00',text);
  }
  for(const text of ['내일 오후 3시 미팅은 참석이 어렵습니다.',"I can't attend the meeting tomorrow at 3 pm.",
    "I cannot attend tomorrow's meeting.",'내일 회의 못 갑니다.','내일 회의 참석이 힘듭니다.'])assert.equal(sample(text).p,undefined,text);
});
test('한 문장의 날짜를 다른 일에 붙이지 않고 시간대나 연도가 모호한 요청은 직접 선택으로 남긴다',()=>{
  for(const text of ['오늘 상품 문의드립니다. 결제 방법 알려주세요.','12월 20일까지 배송 부탁드립니다. 결제는 카드로 하겠습니다.',
    'Meeting on December 18 at 4 pm.','오후 3시에 미팅 가능할까요?','내일 밤 9:00 회의','내일 2:30 미팅 어떠세요?',
    '중국 시간 12월 18일 오후 3시 미팅 부탁드립니다.',...['SGT','HKT','ICT'].map(zone=>'2026-12-28 09:00 '+zone+' 미팅')]){
    const {p}=sample(text);
    assert.equal(p?.time,'',text);
    if(!text.includes('2:30'))assert.equal(p?.day,'',text);
  }
  const {list}=sample('내일 오후 3시 회의 전까지 자료를 제출해 주세요.');
  assert.deepEqual(list().map(p=>[p.kind,p.day,p.time]),[['meeting','',''],['submit','','']]);
});

test('단어 속 상대 날짜나 일자를 시각으로 읽지 않고 앞에 오는 AM과 PM도 구분한다',()=>{
  for(const text of ['입금일 확인 부탁드립니다.','사내일정 회의 요청드립니다.','회의 안내일 확인 부탁드립니다.'])
    assert.equal(sample(text).p?.day||'','',text);
  assert.equal(sample('입금일은 2026-12-25입니다.').p.day,'2026-12-25');
  assert.equal(sample('2026-12-18 시안 제출 부탁드립니다.').p.time,'');
  assert.equal(sample('2026-12-18 PM 미팅 가능할까요?').p.time,'');
  assert.equal(sample('내일 PM 3:00에 미팅 가능할까요?').p.time,'15:00');
  assert.equal(sample('내일 AM 12:30까지 제출').p.time,'00:30');
  assert.equal(sample('2026년 12월 18일 PM 02:30 회의').p.time,'14:30');
  for(const text of ['12월 15일 화요일 오후 3시 회의','2026-12-15 14:00~15:00 미팅']){
    assert.equal(sample(text,{date:'2026-12-14T04:15:00Z'}).p,undefined);
  }
  const {list,rows,run}=sample();rows.unshift({...rows[0],sourceId:'bad',date:'bad date'});run();
  assert.equal(list().length,1);
});

test('조사와 형식에 따른 오전과 오후의 혼동, 반과 반드시, 다른 숫자와 붙은 시각을 구별한다',()=>{
  for(const [text,time] of [
    ['회의는 내일 오후 3시 반입니다.','15:30'],
    ['미팅은 12월 18일 오후 3시입니다.','15:00'],
    ['미팅 시간은 12월 18일 오후 3시로 부탁드립니다.','15:00'],
    ['내일 3 PM 2층 회의실에서 미팅 부탁드립니다.','15:00'],
    ['Meeting tomorrow at 3 pm 1 hour','15:00'],
    ['Meeting on December 18, 2026 at 02:30 p.m., please confirm.','14:30'],
    ['내일 03:00 p.m.에 회의','15:00'],
    ['내일 오후 3시 ZOOM 미팅 부탁드립니다.','15:00'],
    ['내일 오후 3시 회의입니다. 참석이 어려우시면 미리 알려주세요.','15:00'],
    ['내일 오후 3시 회의입니다. 참석이 어려우신 경우 연락 부탁드립니다.','15:00'],
    ['내일 오후 3시 미팅 부탁드립니다.\n감사합니다.\n홍길동 드림\n본 메일을 열람할 권한이 없는 분은 삭제해 주세요.','15:00'],
    ['내일 오후 3시 미팅 부탁드립니다.\n감사합니다.\n결제팀 홍길동 드림','15:00']]){
    assert.equal(sample(text).p?.time,time,text);
  }
  assert.equal(sample('회의는 내일입니다.').p?.day,'2026-12-17');
  assert.equal(sample('12월 20일까지 PDF 제출 부탁드립니다.').p?.day,'2026-12-20');
  for(const phrase of ['미뤄야 할 것 같습니다','미루겠습니다','미루고 싶습니다'])
    assert.equal(sample('내일 오후 3시 미팅은 '+phrase).p,undefined);
  assert.equal(sample('12월 15일~18일 중 미팅 가능하신 날을 알려주세요.').p?.day,'');
  assert.equal(sample('12월 11일~14일 중 미팅 가능하신 날을 알려주세요.').p,undefined);
});

test('서울 시각과 일반 시간 표현, 마침표, 한영 시각 결합을 함께 처리한다',()=>{
  for(const [text,time] of [['회의 시간: 2026-12-18 15:00','15:00'],['내일 오후 3시에 미팅 시간 괜찮으신가요?','15:00'],
    ['Meeting time: December 18, 2026 15:00 Seoul time','15:00'],
    ['내일 PM 3시 반 미팅','15:30'],['내일 PM 3시 10분 미팅','15:10'],
    ['2026.12.18. 15:00 회의 요청드립니다.','15:00'],['Tomorrow at 3:00 p.m. we have a meeting.','15:00'],
    ['Meeting on December 18, 2026 at 3 p.m.','15:00'],
    ['미팅 안내 (담당: Mr. Kim, 일시: 2026-12-18 15:00)','15:00']]){
    assert.equal(sample(text).p?.time,time,text);
  }
  assert.equal(sample('2026.12.20. 제출 마감입니다.').p.day,'2026-12-20');
  assert.equal(sample('2026-12-25까지 VAT 포함 금액 입금 부탁드립니다.').p.day,'2026-12-25');
});
test('이미 끝난 복수 날짜는 제외하고 외국 시간과 열린 범위는 직접 선택한다',()=>{
  const extra={date:'2026-12-14T00:00:00Z'};
  for(const text of ['오늘이나 내일 회의','12월 14일 또는 12월 15일 미팅','2026-12-14~2026-12-15 제출'])
    assert.equal(sample(text,extra).p,undefined,text);
  for(const text of ['12월 15일 이후 미팅 부탁드립니다.','12월 15일부터 제출 가능합니다.','2026-12-15 18:00 PST 미팅','12월 15일~18일 미팅 부탁드립니다.'])
    assert.equal(sample(text,extra).p?.day,'',text);
});

test('시각 바로 뒤의 명사와 반 시간을 구별하고 Team의 am과 시차를 시각으로 읽지 않는다',()=>{
  for(const term of ['반드시','반영','반납','반도체','반입','반일','반인분','반응','반이중']){
    assert.equal(sample('내일 오후 3시 '+term+' 미팅 부탁드립니다.').p?.time,'15:00',term);
  }
  for(const end of ['반입니다','반이에요','반이면 좋겠습니다','반도 좋아요','반인가요','반정도에 뵙겠습니다']){
    assert.equal(sample('미팅은 내일 오후 3시 '+end).p?.time,'15:30',end);
  }
  assert.equal(sample('내일 QA Team 14:00 미팅 부탁드립니다.').p?.time,'14:00');
  assert.equal(sample('내일 QA Team 2:30 미팅 부탁드립니다.').p?.time,'');
  for(const t of ['Meeting on December 18, 2026 at 3 PM CT','내일 오후 3시 시드니 시간 미팅','내일 오후 3시 몽골 시간 미팅','미팅 내일 오후 3시 (SGT)','Meeting tomorrow at 3 pm Manila time']){
    assert.equal(sample(t).p?.day,'',t);
  }
});
test('조건부 참석 안내와 일정 연기는 구별하며 요청 뒤에 일시만 따로 적어도 연결한다',()=>{
  for(const tail of ['어려우시면 말씀해 주세요.','어려우실 경우 미리 알려주세요.','어려울 경우 미리 알려주세요.','불가하실 경우 회신 바랍니다.']){
    assert.equal(sample('내일 오후 3시 회의입니다. 참석이 '+tail).p?.time,'15:00',tail);
  }
  for(const tail of ['미뤘으면 합니다','미룬 일정입니다','미뤘습니다','미룹니다'])
    assert.equal(sample('내일 오후 3시 미팅은 다음으로 '+tail).p,undefined);
  assert.equal(sample('프로젝트 미팅 요청드립니다.\n- 일시: 2026-12-18 15:00').p?.time,'15:00');
  assert.equal(sample('모레가 회의입니다.').p?.day,'2026-12-18');
  assert.equal(sample('내일모레 회의').p?.day,'2026-12-18');
});
test('과거 날짜와 미래 날짜를 이어 쓴 요청은 날짜를 비워서 남긴다',()=>{
  const extra={date:'2026-12-14T00:00:00Z'};
  for(const d of ['12월 15일(화)~18일(금)','12월 15일이나 18일','2026-12-15~18','12월 15일(화) 이후','12월 15일, 18일'])
    assert.equal(sample(d+' 미팅 부탁드립니다.',extra).p?.day,'',d);
});
test('제출 완료 요청과 완료 통보를 구별하며 배송 일시를 제출일로 쓰지 않는다',()=>{
  assert.equal(sample('내일까지 제출 완료해 주세요.').p?.day,'2026-12-17');
  assert.equal(sample('오늘 제출 완료했습니다.').p,undefined);
  assert.equal(sample('제출 안내\n배송 일시: 2026-12-21 09:00').p?.day,'');
});

test('날짜 다음 줄의 글머리표와 같은 줄의 구분점은 열린 기간이 아니다',()=>{
  const extra={date:'2026-12-14T00:00:00Z'};
  for(const s of ['회의 안내드립니다.\n- 일자: 2026-12-15\n- 장소: 본사 회의실','2026-12-15 - 주간 회의'])
    assert.equal(sample(s,extra).p,undefined,s);
  for(const s of ['회의 안내\n- 회의 일자: 2026-12-18\n- 회의 시각: 15:00','회의 안내\n일자: 2026-12-18\n시각: 15:00'])
    assert.equal(sample(s).p?.time,'15:00',s);
  assert.equal(sample('회의는 모레예요.').p?.day,'2026-12-18');
  assert.equal(sample('모레면 제출 마감입니다.').p?.day,'2026-12-18');
  assert.equal(sample('회의 일자: 2026-12-18\n배송 시간: 15:00').p?.time,'');
});

test('반 시간 뒤 서술어, 붙인 해외 시간대와 조건절의 취소 안내를 구분한다',()=>{
  for(const s of ['반입니다만 참석 가능하신가요?', '반일 것 같습니다.', '반일 듯합니다.', '반일 경우 연락 주세요.'])
    assert.equal(sample('회의는 내일 오후 3시 '+s).p?.time,'15:30',s);
  for(const s of ['영국시간','시드니시간','두바이시간','몽골시각','필리핀시간'])
    assert.equal(sample('내일 '+s+' 오후 3시 미팅 부탁드립니다.').p?.day,'',s);
  for(const s of ['변경','취소'])
    assert.equal(sample('내일 오후 3시 회의입니다. 참석이 어려우시면 일정 '+s+'을 위해 연락 주세요.').p?.time,'15:00',s);
  assert.equal(sample('내일 오후 3시 회의입니다. 참석이 어려우시면 알려 주세요. 회의를 취소합니다.').p,undefined);
});
test('입금 완료 통보의 해와 하여는 부탁하는 내용이 있어야 요청으로 본다',()=>{
  for(const s of ['금일 입금 완료하여 안내드립니다.', '오늘 결제 완료해 드렸습니다.', '오늘 입금 완료해 두었습니다.', '금일 결제 완료했습니다.'])
    assert.equal(sample(s).p,undefined,s);
  for(const s of ['내일 입금 완료하여 주십시오.', '내일까지 결제 완료해 주세요.', '내일 제출 완료해 주시기 바랍니다.'])
    assert.equal(sample(s).p?.day,'2026-12-17',s);
});

test('제목에 있는 완료 요청은 본문과 동일하게 읽고 처리 통보는 제외한다',()=>{
  for(const subject of ['제출 완료해 주세요', '제출 완료 부탁드립니다', '제출 완료하시길 바랍니다'])
    assert.equal(sample('12월 18일까지 서류를 제출해 주세요.',{subject}).p?.day,'2026-12-18',subject);
  assert.equal(sample('12월 18일 마감 서류 제출 완료해 두었습니다.').p,undefined);
  assert.equal(sample('오늘 제출 완료하여 공유드립니다.').p,undefined);
  assert.equal(sample('금일 결제해 주세요.',{subject:'결제 완료해 드렸습니다.'}).p,undefined);
});

test('한정된 반일 명사 이외의 반일은 정각으로 단정하지 않는다',()=>{
  for(const tail of ['반일 예정입니다.', '반일 겁니다.', '반일 것입니다.'])
    assert.equal(sample('회의는 내일 오후 3시 '+tail).p?.time,'15:30',tail);
  assert.equal(sample('내일 오후 3시 반일 모양입니다. 미팅 안내').p?.time,'');
});
test('감사 인사와 조건부 안내로 원래의 기한과 취소를 가리지 않는다',()=>{
  for(const s of ['오늘 입금 완료해 주셔서 감사합니다.', '오늘 결제 완료하여 주셔서 감사합니다.', '오늘 제출 완료해 주신 점 감사합니다.',
    '내일 오후 3시 회의는 참석이 어려우신 경우가 많아 취소합니다.', '내일 회의 참석이 어려우시면 취소합니다.'])
    assert.equal(sample(s).p,undefined,s);
  assert.equal(sample('금일 결제가 어려우시면 내일까지 입금 부탁드립니다.').p?.day,'');
  assert.equal(sample('내일까지 결제 완료해 주셔야 합니다.').p?.day,'2026-12-17');
});

test('조건 뒤에 이어지는 일정을 보존하고 마침표가 있는 날짜와 감사 어미도 구별한다',()=>{
  for(const s of ['참석이 어려우시면 미리 연락 주시고, 내일 오후 3시 회의에서 뵙겠습니다.',
    '참석이 어려우신 경우 사전에 말씀해 주시기 바라며, 미팅은 12월 18일 오후 3시에 진행합니다.'])
    assert.equal(sample(s).p?.time,'15:00',s);
  for(const s of ['내일 오후 3시 회의 가능하신가요? 참석이 어려우시면 모레 오후 4시도 가능합니다.',
    '내일 오후 3시 회의입니다. 참석이 어려우시면 2026.12.16까지 일정 변경을 알려 주세요.'])
    assert.equal(sample(s).p?.day,'',s);
  for(const tail of ['줘서 고마워요','주셔서 감사합니다','주시어 감사합니다','주셨습니다','주셨기에 안내드립니다'])
    assert.equal(sample('오늘 서류 제출 완료해 '+tail).p,undefined,tail);
  for(const tail of ['줘요','주세요','주시기 바랍니다','주십시오','주셔야 합니다','주시길 바랍니다'])
    assert.equal(sample('내일까지 서류 제출 완료해 '+tail).p?.day,'2026-12-17',tail);
});

test('정중한 요청의 활용과 조사를 허용하고 조건부 일정 조정 안내는 취소 통보와 구분한다',()=>{
  for(const tail of ['부탁드리겠습니다', '부탁드려요', '부탁드리며 확인 바랍니다', '해 주시기를 바랍니다', '하시기를 바랍니다'])
    assert.equal(sample('12월 18일까지 입금 완료'+tail+'.').p?.day,'2026-12-18',tail);
  for(const tail of ['일정 변경 부탁드립니다.', '변경 가능한 일정을 회신해 주세요.', '예약 취소를 원하시면 알려 주세요.'])
    assert.equal(sample('내일 오후 3시 회의입니다. 참석이 어려우시면 '+tail).p?.time,'15:00',tail);
  assert.equal(sample('Meeting tomorrow at 3 pm. If you cannot attend, please let us know so we can reschedule.').p?.time,'15:00');
  for(const tail of ['회의를 취소합니다.','회의 시간이 변경되었습니다.','취소했으니 가능한 시간을 알려 주세요.'])
    assert.equal(sample('내일 오후 3시 회의입니다. 참석이 어려우시면 '+tail).p,undefined,tail);
});
