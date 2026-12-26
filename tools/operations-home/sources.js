'use strict';
// Navigation and source selection only. Business text remains in its owning document.
const doc = (id, title, file, section) => ({ id, title, file, ...(section ? { section } : {}) });
const panels = [
  { id: 'brand', title: '브랜드 킷', subtitle: '지금 쓰는 로고와 표현', group: '기준과 자산', match: '브랜드|로고|디자인|자산|폰트', sources: [doc('design','제작 기준','DESIGN.md'),doc('logos','로고 선택과 적용','docs/디자인/브랜드로고_정본_20261209/README.md'),doc('fonts','서체','docs/브랜드_폰트_정본.md'),doc('quality','완성도 기준','docs/명품_기준_v1.md')] },
  { id: 'philosophy', title: 'SYNK 철학', subtitle: '회사가 지키는 판단 기준', group: '기준과 자산', match: '철학|이해|목적', sources: [doc('philosophy','철학 전문','docs/SYNK_철학.md'),doc('vision','SYNK 비전','docs/비전_정본.md','SYNK'),doc('reality','기록된 실물 현황','docs/철학_실물현황.md')] },
  { id: 'engines', title: '엔진', subtitle: '여덟 엔진의 역할과 연결', group: '기준과 자산', match: '엔진|재설계|앱|발음|복습|상담|시트', sources: [doc('engines','엔진 설계','docs/엔진8종_상향설계_v3.md'),doc('engine-map','여덟 엔진의 역할','docs/엔진8종_상향설계_v3.md','§0-2. 여덟 엔진의 역할'),doc('reality','기록된 실물 현황','docs/철학_실물현황.md'),doc('product','제품 방향','docs/제품방향.md')] },
  { id: 'marketing', title: '온라인 마케팅', subtitle: '전략에서 게시, 고객 반응까지', group: '사업과 실행', match: '홍보|마케팅|채널|콘텐츠|게시|영상|SNS|홈페이지', sources: [doc('marketing','마케팅 전략','docs/마케팅_정본.md'),doc('channels','채널과 발행 방식','docs/마케팅/채널과_발행.md'),doc('promises','현재 약속과 확인할 것','docs/마케팅/약속과_실행.md'),doc('channel-results','채널 성과','docs/마케팅/채널성과.md')] },
  // 두 사업부(12-14 조직 정본). 부서 한 줄은 비전 정본, 부서가 맡는 일은 조직 정본의 표가 원문이다.
  ...[['entertainment','SYNK 엔터테인먼트','STUDIOS, PULSE, LIFE, EXPERIENCE','STUDIOS|PULSE|LIFE|EXPERIENCE|LAB(?!S)|엔터|아티스트|아이돌|음악|작품|광고|유학|어학|한국어|정착'],['shift','SYNK SHIFT','PRODUCTS, LABS, ACADEMY','SHIFT|시프트|PRODUCTS|LABS|ACADEMY|솔리오|기업|법인|교육|강의|출강']].map(([id,title,subtitle,match]) => ({id,title,subtitle,group:'두 사업부',match,sources:[doc(id+'-vision','비전','docs/비전_정본.md',title),doc('org-roles','부서가 맡는 일','docs/오리진/조직과_홈페이지_20261213.md','누가 무엇을 맡나'),doc(id+'-marketing','고객과 제공 경험','docs/마케팅_정본.md'),doc('product','제품 방향','docs/제품방향.md')]})),
  { id:'business',title:'사업 BM',subtitle:'고객, 제공물, 가격과 수익',group:'사업과 실행',match:'판매|가격|사업|수익|지원|개원|법인|SHIFT',sources:[doc('business-offers','사업별 고객과 제공물','docs/마케팅_정본.md','0. 처음에는 이 한 장'),doc('promises','가격·약속의 확정 범위','docs/마케팅/약속과_실행.md'),doc('sales','BM 목록','docs/BM_목록.md'),doc('lineage','두 사업부와 홈페이지','docs/오리진/조직과_홈페이지_20261213.md'),doc('sales-list','영업 명단','docs/영업_명단.md'),doc('course-terms','수강 약관 초안','docs/수강약관_초안_v1.md')] },
  { id:'workflow',title:'워크플로우',subtitle:'누가 만들고 누가 확인하는지',group:'사업과 실행',match:'AI|스택|모델|검수|크레딧|워크플로|원본',sources:[doc('operations','작업 역할과 공통 기준','docs/AI_운영원칙.md')] },
  { id:'mascots',title:'마스코트',subtitle:'몽글, 솔리오, 노야, 유주, 비토, 모루',group:'기준과 자산',match:'마스코트|캐릭터|몽글|솔리오|노야|유주|비토|모루|의상',sources:[doc('mascots','여섯 친구','docs/캐릭터/여섯친구_20261219/README.md'),doc('dimensions','치수와 비율','docs/캐릭터/마스코트_치수_정본_v1.md'),doc('clothes','의상 제작','docs/캐릭터/의상제작_정본.md'),doc('expression','표정과 생명감','docs/캐릭터/캐릭터_생명감_설계.md')] },
];
const { 지금, 기다림, 후속 } = require('../lib/트랙파일.js');
const extra = [doc('track','지금 손댈 일 원문',지금),doc('track-waiting','기다리는 일 원문',기다림),doc('track-later','나중에 할 일 원문',후속)];
module.exports = { panels, documents: [...new Map([...panels.flatMap(p=>p.sources),...extra].map(d=>[d.id,d])).values()] };
