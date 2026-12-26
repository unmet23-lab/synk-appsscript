// 손님이 고른 사진을 올리기 전에 어느 화면에나 뜨는 PNG나 JPG로 맞춘다(12-23).
// 쇼핑몰에서 저장한 사진은 WebP가 많고 휴대폰 사진은 HEIC일 수 있다. 서버는 그 파일도 받지만 화면에 띄우는 그림은 PNG와 JPG뿐이라, 올린 사진이 아무 말 없이 보이지 않았다.
// 이 기기가 열지 못하는 그림이거나 오래 걸리면 고른 파일을 그대로 돌려준다. 그때는 화면이 파일 이름으로 받은 것을 알린다.
const PNG_HEAD=[137,80,78,71,13,10,26,10],EXTENSIONS={'image/png':['png'],'image/jpeg':['jpg','jpeg']};
// 이름이나 형식 하나만 그림이라고 말해도 열어 본다(이름은 .jpg인데 속이 WebP인 사진, 형식을 비워 주는 기기). SVG와 AI 같은 로고 원본은 그대로 둔다.
const PICTURE_NAME=/\.(?:webp|hei[cf]|avif|gif|bmp|jfif|jpe?g|png)$/i,VECTOR=/(?:svg|postscript|illustrator|photoshop)/i;
// 아이폰의 캔버스는 1,677만 점까지만 그린다. 넘는 사진은 비율을 지켜 줄인다.
const PIXELS=16_000_000,WAIT=12_000,QUALITY=.95;
const extensionOf=name=>(/\.([A-Za-z0-9]{1,8})$/.exec(String(name||''))?.[1]||'').toLowerCase();
const named=(name,mimeType)=>`${String(name||'').replace(/\.[A-Za-z0-9]{1,8}$/,'')||'photo'}.${EXTENSIONS[mimeType][0]}`;
const remade=(file,parts,mimeType)=>new File(parts,named(file.name,mimeType),{type:mimeType,lastModified:file.lastModified});

const headOf=async file=>new Uint8Array(await file.slice(0,1024).arrayBuffer());
const headType=head=>PNG_HEAD.every((byte,at)=>head[at]===byte)?'image/png':head[0]===255&&head[1]===216&&head[2]===255?'image/jpeg':'';
// 움직이는 그림은 한 장으로 굳히지 않는다(되풀이 표시가 있는 GIF, 움직임 표시가 켜진 WebP).
function moving(head){
  const text=String.fromCharCode(...head);
  return text.startsWith('GIF8')?text.includes('NETSCAPE2.0'):text.startsWith('RIFF')&&text.slice(8,16)==='WEBPVP8X'&&(head[20]&2)!==0;
}
const isPicture=file=>!VECTOR.test(file.type)&&(/^image\//i.test(file.type)||PICTURE_NAME.test(file.name));
const opened=url=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('picture'));image.src=url;});
function drawn(image,limit){
  const width=image.naturalWidth,height=image.naturalHeight;if(!(width>0&&height>0))throw new Error('picture');
  const scale=Math.min(1,Math.sqrt(limit/(width*height))),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.floor(width*scale));canvas.height=Math.max(1,Math.floor(height*scale));
  const context=canvas.getContext('2d');context.imageSmoothingQuality='high';context.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas;
}
// 바탕이 비치는 로고를 JPG로 바꾸면 검은 판이 생긴다. 작게 줄인 그림에 비치는 점이 하나라도 있으면 PNG로 둔다.
function seeThrough(image){
  const small=document.createElement('canvas');small.width=small.height=64;
  const context=small.getContext('2d');context.drawImage(image,0,0,64,64);
  const {data}=context.getImageData(0,0,64,64);for(let at=3;at<data.length;at+=4)if(data[at]<250)return true;
  return false;
}
async function converted(file,url){
  const image=await opened(url),mimeType=seeThrough(image)?'image/png':'image/jpeg',canvas=drawn(image,PIXELS);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,mimeType,QUALITY));
  canvas.width=canvas.height=1;
  return blob?.size&&blob.type===mimeType?remade(file,[blob],mimeType):file;
}
export async function photoReady(file,{wait=WAIT}={}){
  if(typeof File!=='function'||!(file instanceof File)||!file.size)return file;
  let head;try{head=await headOf(file);}catch{return file;}
  const actual=headType(head);
  // 속은 PNG나 JPG인데 이름이나 형식만 다르면(윈도에서 저장한 .jfif) 다시 굽지 않고 이름과 형식만 맞춘다.
  if(actual)return file.type===actual&&EXTENSIONS[actual].includes(extensionOf(file.name))?file:remade(file,[file],actual);
  if(!isPicture(file)||moving(head))return file;
  const url=URL.createObjectURL(file);let timer=0;
  try{return await Promise.race([converted(file,url),new Promise(resolve=>{timer=setTimeout(()=>resolve(file),wait);})]);}
  catch{return file;}
  finally{clearTimeout(timer);URL.revokeObjectURL(url);}
}
