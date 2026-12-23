// 서버는 고정 게시판의 목록과 숫자 주소만 해석한다. PC는 선별.mjs로 본문을 새로 대조한다.
import {createHash} from 'node:crypto';
export const key=value=>createHash('sha256').update(value).digest('hex').slice(0,16);
export const DAY=86400000;
export const publicUrl=s=>typeof s==='string'&&/^https:\/\/(?:www\.filmmakers\.co\.kr\/(?:crewRecruitingPro|productionrequest)|creativebox\.kr\/recruit)(?:\/\d+|\?page=2)?$/.test(s)?s:'';
