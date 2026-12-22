// 계정명이 없는 공개 주소와 게시물 본문만 대조한다. 로그인 화면과 추천 글은 원문으로 세지 않는다.
import {plain} from './영상게시판.mjs';
import {DAY} from './선별.mjs';
export function postSite(url){
  if(/^https:\/\/www\.i-boss\.co\.kr\/ab-1958-\d+$/.test(url))return '아이보스';
  if(/^https:\/\/x\.com\/i\/status\/\d+$/.test(url))return 'X';
  if(/^https:\/\/(?:www\.)?threads\.(?:net|com)\/t\/[\w-]+\/?$/.test(url))return 'Threads';
  return '';
}
export function postBody(url,html,day){
  const site=postSite(url);
  const blocks=Array.from(html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi));
  let text='',date;
  if(site==='아이보스'){
    const start=html.search(/<h1\b/i);
    if(start<0)return null;
    text=plain(html.slice(start)).split(/다른 의뢰|다음글|추천 의뢰|이전글|목록으로|관련 의뢰|함께 본/)[0];
    date=text.match(/(20\d\d-\d\d-\d\d)\s+\d\d:\d\d/)?.[1];
    if(!/예산/.test(text)||!/마감/.test(text))return null;
  }else if(site){
    if(!blocks.length)return null;
    const block=blocks[0][1];
    if(blocks.length>1&&!block.includes(new URL(url).pathname.split('/').filter(Boolean).at(-1)))return null;
    date=block.match(/<time\b[^>]*\bdatetime=["'](20\d\d-\d\d-\d\d)/i)?.[1];
    text=plain(block);
  }
  if(!date||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>day||!text||/로그인 후 (?:내용|본문|열람)|로그인해야|비공개 게시물/.test(text))return null;
  return {date,text,old:Date.parse(day)-Date.parse(date)>30*DAY};
}
