'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {briefPlan,buildReport}=require('../src/office-mail-brief.cjs');
const {searchMailbox}=require('../src/office-mail-api.cjs');
const now=+new Date(2026,11,14,17);
const msg=(folder,snippet,offset=0,extra={})=>({
  provider:'gmail',id:String(offset),sourceId:String(offset),thread:'1',folder,
  from:folder==='sent'?'민하나 Hana Min <owner@example.test>':'Buyer <buyer@example.test>',
  to:folder==='sent'?'buyer@example.test':'owner@example.test',
  subject:folder==='sent'?'Re: More details':'More details',
  date:new Date(now-30000+offset*1000).toISOString(),snippet,...extra
});
const incoming=msg('inbox','We still need additional information before approval.');
const sig='Bright 민하나 Hana Min 대표이사 / Founder & CEO, Bright | Bright Studio owner@example.test | example.test';
const report=(items,q='',error)=>buildReport(briefPlan(q,now),[{provider:'gmail',folder:'inbox',items,error}],now);
test('빈 내용, 자동 회신, 한글과 영문 서명만 보냈으면 문의를 계속 보여 준다',()=>{
  const roles=['Senior software engineer at Example','Customer success specialist at Example','QA Engineer at Example','Executive Assistant to the CEO','Director of the Marketing Department','Partner at Example LLP','Engineer at Example','Attorney at Law','Chairman of the Board','Director of the Board','Marketing department','Managing partner','Certified public accountant'];
  for(const s of [
    'Jane Doe\nChief of staff.', 'Jane Doe, chief of staff.', 'Jane Doe\nChief of staff.\nEmail: jane@example.test', 'Jane Doe\nThe marketing group.\nEmail: jane@example.test', 'The marketing company.', 'The Example LLC.',
    '예시상사 마케팅팀 홍길동','경영지원팀 홍길동 주임','예시상사 홍길동 대표','경영지원팀 홍길동 주임.',
    'Jane Doe\nSenior recruiter', 'Jane Doe, product owner.', '김수정 과장', '김수정 드림', '감사합니다\n김수정 과장','김수정', '오늘의집 홍길동 매니저','내일투어 홍길동','홍길동 예약 담당','김수정 고객지원팀','김수정 | 예약 담당','고객지원팀 김수정','홍길동 배송 담당자',
    'Thanks, Will', 'Will Smith.', 'Will Smith | Sales Director | www.example.test', 'Jane Doe, Paid Media Manager', 'Jane Doe, Call Center Manager',
    '영업팀 김수정 과장','김수정 | 영업팀 과장 | 02-1234-5678','영업팀 김예정 과장',
    'Will Smith, CEO','John I. Smith | Sales Director | www.example.test','John I. Smith, CEO','Will Smith\nSales Director\nWork: 02-1234-5678',
    '마케팅팀 홍길동 책임','운영부 김민수 상무','영업본부 박지훈 본부장','(주)브라이트 홍길동 대표','감사합니다.\n마케팅부 홍길동 대표','마케팅팀 홍길동 책임\n010.1234.5678',
    'Many thanks, Jane Doe','Thanks again, Jane Doe','Thanks so much,\nJane Doe','Warmest regards, Jane Doe',
    'Thanks, will smith.', 'Will Smith Director Email: will@example.test','John I. Smith. Director Email: john@example.test',
    'Miss Jane Doe.', 'Thanks, Miss Jane Doe.', 'Ping Wang.', 'Bill Smith, CEO.', 'Bill Smith, Director.', 'Chase Morgan, Director.', 'Bill M. Smith.', 'Thanks, bill smith.', 'Bill M. Smith. Director Email: bill@example.test',
    'Will Smith Director Tel: 02-1234-5678 Email: will@example.test','Will Smith Head of Sales','Jane Doe Head of Paid Media','Jane Doe Head of Call Center Operations',
    'Will Smith Senior Sales Director Example Corp', 'Jane Doe Marketing Director Tel: 02-1234-5678 Email: jane@example.test','Jane Doe Marketing Director Example Co., Ltd.',
    'Thank you very much,\nJane Doe','Thank you very much.','Thank you again, Jane Doe','Thanks very much, Jane Doe','Thank you kindly, Jane',
    '예약 담당 홍길동 실장','홍길동 예약 실장','홍길동 예약 책임','영업부 김수정 본부장',
    'Bill Smith Head of Sales.', 'Chase Morgan Head of Marketing.', 'Thanks, Will Jones.',
    '홍길동 과장\n제1개발팀','제1개발팀 홍길동 책임','제1개발팀 홍길동 드림',
    '영업팀 홍길동 과장\n경기도 성남시 판교로 255 분당스퀘어','홍길동 과장\n서울시 영등포구 여의대로 24 일신빌딩',
    'I. Smith, Sales Director','I. Smith | Sales Director | www.example.test','Will Smith at Example','Will Smith, Head of Sales, Example Inc.','Will Smith, Ph.D.','John I. Smith, Ph.D.',
    'Bill Smith, Founder & CEO.', 'Chase Morgan, Founder & CEO.', 'Thanks, miss jane doe.', 'Miss Jane Doe, product owner.', 'Bill M. Smith, product owner.',
    'Jane Doe\nManaging editor.', 'Jane Doe\nManaging editor.\nEmail: jane@example.test','Jane Doe\nDepartment of Marketing.\nEmail: jane@example.test','Jane Doe\nBank of America.\nEmail: jane@example.test','Jane Doe\nMember of the Board.\nEmail: jane@example.test',
    '홍길동 예약 담당 드림','예약 담당 홍길동 드림','예약 관리팀 홍길동 부장','취소 환불팀 김민수 차장',
    'Jane Doe. Director of Paid Media. Email: jane@example.test','Jane Doe. Head of Call Center. Email: jane@example.test','Jane Doe\nDirector of Paid Media\nWork: 02-1234-5678','Jane Doe, Director of Paid Media, Example Inc.','Jane Doe, Manager of Call Center, Example Inc.', 'You-Jin Kim, Sales Director',
    'Ms. Kim, Sales Manager','Dr. Lee | Bright | 02-1234-5678','Mr. James Park\nDirector\nTel: 02-1234-5678','Miss Kim','Ms Teams','Dr Lee Approved',
    'Thanks, john smith.', 'Thanks, jane doe.', '김은해.', '박다해.', '박믿음.', '영업팀 김은해.', '브라이트 김은해.', '김은해.\n영업팀 과장\nEmail: eunhae@example.test',
    'Jane Doe\nApplied Materials.\nEmail: jane@example.test', 'Jane Doe\nUnited Parcel Service.\nEmail: jane@example.test',
    'Jane Doe\nAdvanced Micro Devices.\nEmail: jane@example.test', 'Jane Doe\nAllied Health.\nEmail: jane@example.test', 'Sayed Khan.', 'Siegfried Muller.', 'Thanks, mary-jane watson.',
    '영업팀 남궁민지.', '브라이트 남궁민지.', '영업팀 서아.', '메가 김은해.', '아틀리에 박다해.', '브라이트 채민지.', '삼성전자 엄민지.',
    ...['Help Desk','Call Center','Contact Center','Booking Holdings','Check Point Software','Consulting Services','Editor in Chief','The Managing Partner'].map(t=>'Jane Doe\n'+t+'.\nEmail: jane@example.test'),
    'Jane Doe, editor in chief.', 'Editor in chief.', 'The General Counsel.',
    ...['영업팀','브라이트','영업팀 과장'].flatMap(t=>['김하음','이하음','김민다','김선다','채민지','김은해','남궁민지','서아'].map(name=>t+' '+name+'.')),
    '영업팀 김하음.', '브라이트 이하음.', '영업팀 과장 김하음.', '영업팀 과장 김민다.', '영업팀 김민다.',
    'Bill Smith.', 'Thanks, Bill Smith.', 'Bill Smith.\nDirector\nEmail: bill@example.test',
    'Jane Doe\nSenior Director\nBooking Group.\nEmail: jane@example.test','Jane Doe, Director\nBooking Group.\nEmail: jane@example.test','Jane Doe\nBooking Group.','Jane Doe\nSelect Media.',
    'Alfred Smith.','Jane Doe\nGeneral counsel.', 'Jane Doe, senior software engineer.', 'Senior software engineer.', '브라이트 박민지.',
    ...roles.flatMap(title=>['Email: jane@example.test','Tel: 02-1234-5678','Web: www.example.test'].map(contact=>'Jane Doe\n'+title+'\n'+contact)),
    'Jane Doe\nHead of marketing.', 'Jane Doe\nHead of marketing\nEmail: jane@example.test',
    'Jane Doe\nSenior software engineer\nEmail: jane@example.test','Jane Doe\nCustomer success specialist\nTel: 02-1234-5678','Jane Doe\nSenior account executive\nWeb: www.example.test',
    'Jane Doe at Bright','jane doe.','Marketing Director at Example Inc.','Jane Doe, sales director.', '김현아 과장', '민하나 드림', '영업팀 박민지.',
    'The marketing team.', 'Jane Doe, Director of Marketing.', 'Founder at Example', 'Marketing manager.', 'Director of marketing.', '김지은 과장','감사합니다\n김지은 과장','경영지원팀 김지은 대리','예시상사 김지은','고객지원팀 대리 김지은','김지은 과장 | 본 메일은 수신인 전용입니다.','김지은 Jieun Kim','박가을 과장',
    'Jane Doe\nSales Director\nEmail: it@example.test','Jane Doe\nSales Director\nEmail: jane@company.us','Jane Doe\nWeb: www.example.test/about-us','Regards, joe bloggs.','Jane Doe\nDirector of marketing.',
    'Sent from my iPhone. Please excuse typos.','Sent from my iPhone > On Tue, Buyer wrote: Hello','나의 iPhone에서 보냄 > 2026. 12. 14. 9:00 작성: 질문',
    sig,'-- 홍길동 | 이사 | 02-1234-1234','홍길동 드림','Regards, Alex Lee','Sent from my iPhone','Best regards, Jane Doe, CEO | Example Inc.','민하나 Hana Min','\u200b\u00a0','',null,'On Tue, Buyer wrote: Please reply','> 기존 문의','감사합니다. 민하나 드림','John Smith | Sales Director | www.example.test','Alex Lee, CEO','서명만 보냄','홍길동','Best regards, Jane Doe','감사합니다. 홍길동',
    '2026년 12월 14일 (월) 오전 9:00, Buyer <buyer@example.test>님이 작성: 견적 가능할까요?',
    '연락처 홍길동 | 고객지원 | www.example.test 2026년 12월 14일 (월) 오전 9:00, Buyer님이 작성: Please advise?',
    'Best regards, Jane Doe | CEO | We can help you.','--','—','Regards, joe bloggs','홍길동 드림. 010-1234-5678','Acme Corp. | Jane Doe','홍길동 드림 > 견적 가능할까요?',
    '안드로이드에서 보냈습니다.','네이버 메일에서 보냈습니다.','갤럭시에서 보냈습니다.','나의 갤럭시에서 보냄','스마트폰에서 발송','Sent from my iPad','Thanks, Alex.','홍길동.','홍길동 드림~','Sent from Yahoo Mail for iPhone','홍길동 과장 | 본 메일은 수신인 전용입니다.',
    '감사합니다\n민하나 드림','감사합니다\r\n홍길동','감사합니다\n홍길동 과장','감사합니다~ 민하나 드림','문의 감사합니다. 민하나 드림','홍길동 대표','홍길동 상무','홍길동 책임','Sent from my Samsung Galaxy smartphone.','Sent from my phone','Sent from my mobile',
    'Sent from Samsung Mobile','Sent from Proton Mail','Windows용 메일에서 보냄','휴대폰에서 보냈습니다.', 'Sent via BlueMail for Android',
    'Jane Doe\nSales Director\nWork: 02-1234-5678\njane@example.test','홍길동 드림\nWork: 02-1234-5678',
    'Jane Doe, AM\njane@example.test','홍길동 | IT Manager','Jane Doe | Work: 02-1234-5678','Yahoo 메일에서 보냄','Sent from my Galaxy S23',
    '경영지원팀 홍길동 대리','Sales Team | Jane Doe', 'Acme Corp. | Finance Team','예시상사 홍길동','jane doe','Jane Doe, VP of Sales','홍길동 과장','영업팀 홍길동 드림','Jane Doe, Sales Lead','Thanks, Alex','Jane Doe, Ph.D.','Alex | Support Team','--\nExample Sales','나의 Galaxy에서 보냄','iPad에서 보냄','Android용 Outlook에서 보냄','Sent from Outlook for iOS','고객지원팀 대리 김민수','이름 회사 팀장','Bright Studio | We believe in you.']){
    const sent=msg('sent',s,1,s==='서명만 보냄'?{autoReply:true}:{});
    const r=report([sent,incoming]);
    assert.deepEqual([r.received,r.sent,r.items.length],[1,1,1]);assert.notEqual(r.items[0].status,'처리',s);
    assert.equal(r.items[0].id,incoming.id,s);assert.equal(r.items[0].status,'답장 필요',s);assert.match(r.items[0].reason,/서명|자동|본문/);
    assert.equal(report([incoming,sent],'답장이 필요한 메일').items.length,1);
  }
});
test('본문 뒤 서명, 실질적인 단문 답변, 나중에 추가한 서명을 순서대로 구별한다',()=>{
  for(const body of ['네','네네','수락','좋아','Perfect','Sure','가능합니다.','확인했습니다.','Yes','Approved.','We can do Friday. '+sig,'금요일 가능합니다. 민하나 드림','OK, thanks!','자료 보내드립니다. https://example.test/file',
    'Thursday works for me. John Smith / Sales Director / www.example.test','금요일로 하시죠. '+sig,
    '문의 감사합니다. 2026-12-20 납품 가능합니다.','문의 주셔서 감사합니다. 자료를 보내드립니다. '+sig,'감사합니다. 일요일에 보내드립니다. '+sig,'Thanks, we can do Friday. '+sig,'Tomorrow works for me. Regards, John Smith, Director','12월 15일 오후 3시 가능. '+sig,
    '네 2026년 12월 14일 (월) 오전 9:00, Buyer님이 작성: 견적 가능할까요?', '내일 가능', '자료 첨부', 'Approved', '2026-12-18','담당자 연락처는 010-1234-5678입니다.','Our manager will call you tomorrow.','안녕하세요, 주식회사 예시입니다. 요청하신 자료 보내드립니다.',
    'The director approved it.','설정 > 계정 > 정보에서 바꾸실 수 있습니다.','메일은 cs@example.test로 보내세요.',
    '10만원','다음주 수요일','Friday at noon','내일 뵙죠.','전송 완료','Received.','The price is $30.','Hi John, thanks for reaching out. We can deliver by Friday.',
    'Hi John,\n\nWe can deliver by Friday.','메일 감사합니다. 금요일까지 보내드리겠습니다.','바로 보낼게요.','좋네요.','그렇게 하죠.',
    '이미 보냈는데요.', 'Sounds good.',"I'll call you back.",'We accept your offer.','Sent via DHL this morning.','Sent from our warehouse.','확인했습니다\n홍길동 드림','요청하신 자료 보내드립니다\r\n민하나 드림',
    '금요일 가능합니다 민하나 드림','We can do Friday\n민하나 드림','확인했습니다\n홍길동 과장','자료 보내드립니다~','안 돼요.','검토해 볼게요.',
    '안녕하세요,\r\n\r\n요청하신 자료 보내드립니다.', '홍길동 과장님께,\n\n가능합니다.','Thanks, best price is $50.',
    'Invoice sent with the updated price.', 'Understood.','확인함.','전달함.','특이사항 없음.','김 과장님, 넵!','Our team checked everything.', 'Thanks, got it.', 'All set.', 'Good to go.', 'Already took care of it.', 'They signed the contract.',
    '자료 첨부함.', '검토 완료함.', '어제 택배 보냈어.', '담당자한테 넘겼어.', '첨부함.', '완료함.', '수령함.', '검토함.',
    '대리점 출고 물량 배정까지 전부 끝남.', '본사 사원증 재발급 절차까지 모두 끝남.', 'Our support team handled all client requests yesterday.', 'Our team handles this.', '팀장 결재 대기 중', '대리점 통해 진행 예정',
    'Got it.\n민하나 드림','Makes sense.\nJane Doe, Director','Go ahead.','Got it.', 'Please contact the sales team.',
    'Our team looked at this last night. '+sig,'앞으로 진행 예정입니다. '+sig,
    'Sent via email.', 'Sent via registered mail.', 'Sent via airmail.', 'Sent from my work email.', 'Sent via email on Monday.',
    '회사 메일에서 보냈습니다.','방금 대표 메일에서 보냈습니다.','담당자 개인 메일에서 보냈습니다.','고객지원팀 메일 계정에서 보냈습니다.',
    '처리됨.','접수됨.','계약 체결됨.','서류 접수됨.','요청사항 반영됨.','메일 드렸음.','샘플 부쳤음.','반영 완료됨.', '접수 처리됨.', '자료 올렸어.', '방금 받았어.', '발주 넣었어.',
    '출고 완료됨.\n홍길동 과장','자료 다 받았어.\n민하나 드림','Spoke with John earlier.\nJane Doe, Director','Well, makes sense.\nJane Doe, Director','Order 1234 went out.\nJane Doe, Director',
    'Called Sarah on her mobile.', 'Spoke with the sales team.','Forwarded to the sales team.', 'Talked to the manager.', 'Emailed Sarah on her mobile.', 'Talked to John yesterday.\nJane Doe, Director',
    'Not yet.', 'Of course.', 'Still pending.', 'Checking with the team now.', 'Waiting on the team lead now.', 'Asking the manager for approval.',
    'Emailed John.', 'The client contacted support.', 'The buyer notified legal counsel.', "John called Sarah's manager.", 'Call customer support.', 'Phoned customer support.', 'Asking support for approval.', "Helped Sarah's team with onboarding.",
    "Thanked John.\nJane Doe, Director", "Copied Sarah.\nJane Doe, Director", "Added John.\nJane Doe, Director",
    '이따가 나갈게.', '메모 남길게.', '메모 남겨줘.', '결과 나온다.', '결과 나오네.', '자료 전달해.', '파일 전송해.', '일정 조율해.',
    "이따가 나갈게.\n민하나 드림", "담당 과장 지금 나간다.", "그대로 진행해.\n홍길동 과장", "메모 남겨줘.\n민하나 드림",
    'Thanks, package came.', 'Thanks, shipment left.', 'Thanks, much better.', 'Thanks, offer stands.', 'package came.', 'shipment left.', 'much better.', 'offer stands.',
    '그대로 진행해.', '일단 정리해.', '바로 주문해.', '그렇게 조치해.', '미리 전화해.', '지금 나간다.', '바로 고칠게.', '그대로 진행해.\n민하나 드림',
    'Waiting for support.', 'Looping in support.', 'Phoned support.', 'Go ahead, team.', 'Pinged the team.', 'Briefed counsel.', 'Going through support.',
    '일정 괜찮지.', '자료 보내지.', '조건 다르지.', '배송 빠르지.', '전화 못받아.', '일정 괜찮지.\n민하나 드림', '자료 보내지.\n홍길동 과장',
    '이따 나가지.', '조건 나쁘지.', '연락 안닿아.', '이따 나가지.\n민하나 드림', '담당 과장 지금 나가지.',
    'Answered John.\nJane Doe, Director', 'Hired Sarah.\nJane Doe, Director', 'Wired John.\nJane Doe, Director', 'Found John.\nJane Doe, Director', 'Ask Sarah.\nJane Doe, Director', 'Meeting Sarah.\nJane Doe, Director',
    'The client told support.', 'The client met legal counsel.', "John met Sarah's manager.", "John told Sarah's manager.", 'Calling customer support.', 'Contact customer support.', 'John brought in support.', 'The client came in for support.',
    'Thanks, running late.', 'running late.', 'Thanks, closing early.', 'Thanks, fixed yesterday.', 'fixed yesterday.', 'Thanks, nearly there.', 'Thanks, fully operational.',
    'Thanks, running late.\nJane Doe, Director', 'Thanks, seems reasonable.', 'Thanks, much easier.', 'Thanks, much cheaper.', 'Thanks, budget allows.', 'Thanks, problem gone.', 'Thanks, price fell.',
    '문자 남겨줘.', '택배 배송돼.', '잔금 송금해.', '오타 고쳐줘.', '출고 안되네.', '문자 남겨줘.\n민하나 드림', '샘플 배송해.\n홍길동 과장', '담당 과장 내일 정산해.', '담당 과장 거래처 전화해.', '샘플 나오지.', '기한 지나지.', '거래처 안닿아.',
    'Assist Sarah.\nJane Doe, Director', 'Assisting Sarah.\nJane Doe, Director', 'Taught Sarah.\nJane Doe, Director',
    'Refunded John.\nJane Doe, Director', 'Invoiced Sarah.\nJane Doe, Director', 'Billed John.\nJane Doe, Director', 'Reimbursed Sarah.\nJane Doe, Director',
    'Ask customer support.', 'Email customer support.', 'Notify legal counsel.', 'Emailing customer support.', "Meeting Sarah's manager.", "Helping Sarah's team.", "John saw Sarah's manager.", 'John left customer support.',
    'Thanks, terms apply.', 'Thanks, budget permits.', 'Thanks, far easier.', 'Thanks, way cheaper.', 'Thanks, pretty easy.', 'Thanks, sales grew.', 'Thanks, terms apply.\nJane Doe, Director',
    '파일 열어봐.', '자료 올려줘.', '출고 안돼.', '수량 충분해.', '조건 확실해.', '시간 걸리네.', '일정 밀리네.', '재고 남아.', '자료 올려줘.\n민하나 드림', '시간 걸리네.\n홍길동 과장', '담당 과장 파일 열어봐.',
    ...['Missed John.', 'Chased Sarah.', 'Credited John.', 'Onboarded Sarah.', 'Rang Sarah.'].map(x=>x+'\nJane Doe, Director'),
    ...['The client contacted the support team.', 'The buyer met the sales team.', "The client knows Sarah's team.", 'The vendor emailed the finance group.'].flatMap(s=>[s,s+'\nJane Doe, Director']),
    'Will do.', 'Will send.', '자료 보냈어 홍길동 과장','I Will Call You.',
    'Will revert.', 'Will fix.', 'Will arrange.', 'Bill paid.', 'Bill attached.', '대표 승인', '팀장 확인', '내일 담당자 방문', 'Yes, Monday.', 'Order Confirmed.', 'Payment Received.', 'Sure.', 'Perfect.', 'Today.', 'Paid.',
    '입금완료','수정본 재발송','금요일까지 회신예정','내일까지 송부',
    'Dear John, 확인했습니다.', 'Dear John, 자료 보냈습니다.\n홍길동 드림', 'Dear John, received the signed contract.', 'Dear John, Please check the attached file.','Dear John, We confirmed the schedule.', 'John Smith, 확인했습니다.',
    '오후에 담당자 보낼게요.','내일 김민수 과장 만나요.','다음 주 본사 이사 확정.', '확인할게요 영업팀 홍길동 과장','일정 괜찮아요 김민수 팀장',
    ...['Perfect!','Sure.','Ready.','Payment Received.','Order Shipped.','It Works!','All Set!','Will Do!','Works.', 'Here.'].map(s=>s+'\nJane Doe, Director'),
    'The client trusts her team.', 'The client chose Example Group.', 'The vendor brought his team.',
    ...['MS 워드 파일로 보내드렸습니다.', 'MS Teams works for us.', 'Miss Kim will call you tomorrow.','Dr Lee approved the contract.', 'Mr Kim called today.', 'I. Smith approved the contract.', 'Dr. Lee received the contract.'].flatMap(s=>[s,s+'\n홍길동 드림',s+'\nJane Doe, Director']),
    'Ms Han 확인했습니다.', 'MS Office 설치 완료.', 'Miss Kim, 확인했습니다.\n홍길동 드림',
    ...['Miss Kim confirmed the schedule.', 'Ms Lee sent the invoice.', 'Mr Kim will call tomorrow.', 'Dr Park approved the request.', 'I. Smith confirmed the schedule.'].flatMap(s=>[s,s+'\n홍길동 드림',s+'\nJane Doe, Director']),
    '오후에 담당자 보낼게.', '내일 김민수 부장 가능.', '내일 담당 실장 회신예정.', '김민수 부장 괜찮아.', '첨부 파일 확인 완료 홍길동 드림', '내일 3시 미팅 가능 홍길동 드림', '자료 보냄 홍길동 드림', '일정 확인함, 홍길동 과장', '입금완료 영업팀 홍길동 과장',
    'Installed new software.', 'Restarted core systems.', 'Restored cloud services.', 'Email service center.', 'The vendor upgraded billing software.',
    "The client knows Sarah's manager.", 'The client trusts legal counsel.', 'The client rang customer support.', "The client knew Sarah's manager.", "John knows Sarah's manager.", "John heard Sarah's manager.", 'Ring customer support.', "Chasing Sarah's manager.",
    'Thanks, payment clears.', 'Thanks, figures match.', 'Thanks, lease expires.', 'Thanks, costs rose.', 'Thanks, link broke.', 'Thanks, so easy.', 'Thanks, payment clears.\nJane Doe, Director',
    'Told John.', 'Talked to John yesterday\nJane Doe, Director', '가능해.', 'A manager phoned earlier.', 'A manager stopped by.', 'Sales team finished early.', 'Support team responded quickly.',
    "She'll follow up soon.\nJane Doe, Director", "42 units cleared customs.\nJane Doe, Director", "Order #1234 cleared customs.\nJane Doe, Director", "Visited John.\nJane Doe, Director", "Sarah's manager signed off.",
    "문제 없어.\n민하나 드림", "일정 맞아.\n홍길동 과장", "이따가 갈게.\n민하나 드림", "담당 과장 지금 간다.",
    "Everything's fine.", "Nothing's changed.", "She's away.", "Follow-up completed.", 'Thanks, talk soon.', 'Thanks, fair enough.', 'Sales doubled.', 'Support responded.',
    '특이사항 없어.', '별문제 없다.', '계약조건 좋아.', '계약조건 좋네.', '계약조건 좋음.', '이따가 갈게.', '계약서 줄게.', '담당자가 간다.',
    'All good.', 'Fair enough.', 'Talk soon.', 'Good point.', 'Right away.', 'Issue fixed.', 'Much appreciated.', 'Payment cleared.',
    '바로 보낼게.', '다시 연락할게.', '자료 보낸다.', '일정 괜찮아.', '조건 괜찮네.', '일정 괜찮음.',
    'A courier came by earlier.\nJane Doe, Director', 'Met with John earlier.\nJane Doe, Director', 'Shipment 42 left the port.\nJane Doe, Director', 'For now, hold off on shipping.\nJane Doe, Director', 'Issue fixed.\nJane Doe, Director',
    'A manager came by earlier.', 'My manager gave final approval.', 'Left a message on her mobile.', 'The sales team met with Sarah yesterday.',
    '바로 연락할게.\n민하나 드림', '가격 조건 괜찮아.\n홍길동 과장', '담당 과장 휴가라 다시 연락할게.', '영업팀 직접 방문해 설명할게.',
    'Spoke with the sales team, all clear.', 'A manager called back.', '담당 팀장 외근 중.',
    'Sent from headquarters this morning.', 'Sent from Seoul warehouse today.', 'Sent from Korea via DHL.', 'Sent from billing@company.com.',
    '물류센터에서 보냄.', '오늘 오전 본사에서 보냄.', 'Best price is $500.','Best option would be Monday.','가격 · 납기 모두 가능합니다.',
    'Hello, thank you for your inquiry. The price is $30.','https://example.com/catalog 에서 자료를 받으실 수 있습니다.']){
    const reply=msg('sent',body,2);
    const r=report([incoming,msg('sent',sig,1),reply,msg('sent',sig,3)]);
    assert.equal(r.items[0].status,'처리',body);assert.equal(r.items[0].id,reply.id);
  }
  for(const note of ['자료 첨부함.', '어제 택배 보냈어.', 'All set.', 'They signed the contract.', 'Makes sense.','Go ahead.', 'Got it.', 'Looks good to me.',"That won't work for us.",'Should be ready soon.','Hi Jane, sounds good.',"I'll check and get back to you.","We'll send it shortly.","I'm looking into this.",'I agree.']){
    for(const ending of [sig,'\n민하나 드림','\nJane Doe, Director','\nme@example.test']){
      const answer=msg('sent',note+' '+ending,2);
      assert.equal(report([incoming,answer]).items[0].status,'처리',note+ending);
    }
  }
  for(const tail of ['Thanks, Alex', '홍길동', 'Jane Doe, Ph.D.', 'Sent from Yahoo Mail for iPhone']){
    const answer=msg('sent','금요일 가능합니다.',2);
    const row=report([incoming,answer,msg('sent',tail,3)]).items[0];
    assert.equal(row.id,answer.id);assert.equal(row.status,'처리');
  }
  assert.equal(report([incoming,msg('sent','첨부 파일 확인 부탁드려요 홍길동 과장',1)]).items[0].status,'회신 대기');
  assert.equal(report([incoming,msg('sent','견적서 발송완료',1)]).items[0].status,'회신 대기');
  const maybe=report([incoming,msg('sent','Morgan',1)]).items[0];
  assert.equal(maybe.status,'답장 필요');assert.match(maybe.reason,/짧은 본문/);
  // 견적이 유효하다고 알린 발신은 견적 회신 대기에 남긴다.
  for(const text of ['견적 유효해.','견적서 나오네.']){
    const valid=msg('sent',text,2);
    const quoted=report([incoming,valid]).items[0];
    assert.equal(quoted.id,valid.id);assert.equal(quoted.status,'회신 대기');
  }
  const check=msg('sent','https://example.com/quote 에서 견적서를 확인해 주세요.',2);
  assert.equal(report([incoming,check]).items[0].id,check.id);
  assert.equal(report([incoming,check]).items[0].status,'회신 대기');
  assert.notEqual(report([incoming,msg('sent',sig,3),msg('inbox','안내 부탁드립니다.',4)]).items[0].status,'처리');
});
test('견적 전달과 기한, 보류, 자동 안내는 서명으로 대체하지 않는다',()=>{
  const follow=msg('sent',sig,6,{subject:'Re: 견적서'});
  const price=msg('sent','견적서를 첨부해 보내드립니다.',3);
  const tied=msg('sent',sig,0,{subject:'Re: 견적 문의',sourceId:'echo'});
  for(const list of [[incoming,tied],[tied,incoming]])assert.equal(report(list,'미회신 견적').items.length,0);
  const urgent=msg('inbox','오늘까지 확인 부탁드립니다.');
  assert.equal(report([urgent,follow]).items[0].status,'긴급');
  assert.equal(report([price,follow],'미회신 견적').items[0].id,price.id);
  for(const s of [follow,msg('sent','',3,{subject:'견적서'})]){
    for(const query of ['미회신 견적','회신 대기'])assert.equal(report([s],query).items[0]?.status,'판단 보류');
  }
  assert.equal(report([incoming,follow],'미회신 견적').items.length,0);
  for(const text of ['More information needed','Could we have further details','Please share more information','We need a bit more details about your project','Your answer contained only your signature.']){
    assert.equal(report([msg('inbox',text)]).items[0]?.status,'답장 필요',text);
  }
  assert.notEqual(report([incoming,follow],'','MAIL_LIMIT').items[0].status,'처리');
  assert.equal(report([msg('inbox','뉴스레터'),follow]).items[0].status,'참고');
  assert.equal(report([msg('inbox','Thanks, your reply came through with just the signature.')]).items[0].status,'답장 필요');
});
test('Gmail 메타데이터의 자동 응답 표식은 보고용 보낸편지에서만 요청한다',async()=>{
  const id='1234abcd';let headers;
  const fetch=async url=>{
    const u=new URL(url);let row;
    if(u.pathname.endsWith('/messages'))row={messages:[{id}]};
    else if(u.searchParams.get('format')==='metadata'){
      headers=u.searchParams.getAll('metadataHeaders');row={id,payload:{headers:[{name:'Auto-Submitted',value:'auto-replied; vacation'},{name:'From',value:'me@example.test'}]}};
    }else row={id,threadId:'aaaa',internalDate:String(now-1000),snippet:'Not here this week.'};
    return new Response(JSON.stringify(row),{status:200});
  };
  const collect=(brief,folder)=>searchMailbox({provider:'gmail',address:'me@example.test',access:'test',fetch,brief,asOf:new Date(now).toISOString(),plan:{folder,terms:[],from:'',after:'2026-12-08',before:'',provider:'all',attachment:''}});
  const r=await collect(true,'sent');
  assert.ok(headers.includes('Auto-Submitted'));assert.equal(r.items[0].autoReply,true);
  for(const [brief,folder] of [[true,'inbox'],[false,'sent'],[false,'inbox']]){
    headers=null;const other=await collect(brief,folder);
    assert.equal(headers.includes('Auto-Submitted'),false);
    assert.equal(other.items[0].autoReply,undefined);
  }
});
