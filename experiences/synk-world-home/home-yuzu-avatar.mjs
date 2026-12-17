import * as THREE from './scene-assets/three.module.js';
import {TAU,clamp,ease,pulse,seeded,mottle,loft,sheet,tube,frontAt,surfaceFuzz,reliefMaps} from './home-avatar-shapes.mjs';

// 유주(Yuzu) — 유자색 굵은 골지 니트 망토를 뒤집어쓴 원뿔 모양 요정. 뾰족한 후드 안은 어두운 그늘이고, 꿀빛 초승달 눈 둘만 은은하게 빛난다.
// 비율은 정본 3면도(docs/캐릭터/오리지널5종_화보_20261208/기준시트/yuzu-turnaround.webp)에서 후드 끝까지의 키를 1로 놓고 잰 값이다.
// 후드 안에 얼굴 · 입 · 코를 만들지 않고 소매 끝도 손 없이 막는다(정본 금지 항목). 정본 사진은 생김새를 재는 데만 쓰고 니트 결은 모두 여기서 짠다.
const YARN={ridge:'#f5ce78',valley:'#d9ad62',shade:'#6b4a22'},CAVE={rim:'#4a2e15',deep:'#1c130c'},HONEY='#FFD479';
const YARN_FUZZ=['#ebcf86','#f2dca0','#dcb75c','#f6e6b8'];

// [높이, 반폭, 앞 깊이, 뒤 깊이, 가로 중심, 앞뒤 중심] — 아래로 갈수록 퍼지는 망토. 목은 후드 속에서 닫힌다.
const CLOAK=[[0,0,0,0,0,0],[.005,.258,.208,.206,0,0],[.015,.289,.235,.232,0,0],[.045,.291,.236,.234,0,0],[.090,.280,.230,.230,0,0],[.150,.264,.217,.217,0,.004],[.220,.252,.204,.203,0,.006],[.300,.241,.191,.190,0,.008],[.380,.228,.179,.179,0,.008],[.445,.215,.170,.170,0,.007],[.495,.200,.162,.163,0,.007],[.530,.180,.153,.155,0,.006],[.552,.150,.136,.138,0,.004],[.566,0,0,0,0,.004]];
// 후드는 세 줄에서 편다: 얼굴 구멍 단의 가운데 줄(rim), 옆판의 가운데 줄(side), 뒤판과 만나는 솔기(seam). 꼭대기에서 오른쪽 아래로 [x, y, z].
const HOOD={
 rim:[[0,.817,.212],[.060,.808,.207],[.112,.781,.197],[.148,.736,.185],[.161,.688,.176],[.149,.640,.170],[.111,.598,.166],[.060,.565,.163],[.012,.540,.160]],
 side:[[0,.948,.026],[.052,.930,.034],[.112,.880,.052],[.166,.805,.072],[.196,.715,.082],[.196,.634,.080],[.172,.570,.072],[.150,.530,.066]],
 seam:[[0,.998,-.100],[.030,.990,-.100],[.049,.972,-.098],[.064,.946,-.093],[.098,.902,-.084],[.140,.850,-.073],[.168,.795,-.064],[.193,.715,-.056],[.193,.632,-.050],[.168,.568,-.045],[.150,.530,-.044]],
 back:[[.530,-.150],[.565,-.166],[.605,-.180],[.655,-.189],[.712,-.193],[.780,-.187],[.832,-.177],[.900,-.168],[.950,-.156],[.978,-.142],[.998,-.112]]
};
const EYE={x:.0592,y:.684,z:.108,width:.0262,bow:.0165,thick:.0056};
const NECK=[0,.545,.004],RIBS={cloak:30,side:28,back:15,sleeve:9},ROW=.0265,RIM_R=.0295;

const mirrored=half=>new THREE.CatmullRomCurve3([...half.slice(1).reverse().map(([x,y,z])=>new THREE.Vector3(-x,y,z)),...half.map(p=>new THREE.Vector3(...p))],false,'centripetal');
function lerpTable(table,y){if(y<=table[0][0])return table[0][1];for(let i=1;i<table.length;i++)if(y<=table[i][0]){const [a,b]=[table[i-1],table[i]],t=(y-a[0])/(b[0]-a[0]);return a[1]+(b[1]-a[1])*t;}return table.at(-1)[1];}
/** 골지 한 줄: 겉코는 둥글게 솟고 안코는 좁게 들어간다. 돌려주는 값은 -1(골)에서 1(마루). t는 줄 번호(가운데가 마루). */
const rib=t=>{const c=-Math.cos(TAU*t);return 2*Math.pow((c+1)/2,.60)-1;};

export function createYuzuHomeAvatar({low=false,grounded=false,onInvalidate=()=>{},surface='fur'}={}){
 const group=new THREE.Group();group.name='living-home-yuzu';group.userData.characterContract='yuzu-canon-turnaround-v1';
 const ownedGeometry=new Set(),ownedMaterials=new Set(),ownedTextures=new Set(),lineGeometries=new Set(),meshes=[],fuzz=[],step=low?4:6;
 let disposed=false,quality=low?'low':'balanced',currentSurface='fur',fuzzCount=0;
 const own=material=>{ownedMaterials.add(material);return material;};

 // ── 털실 ── 골지(겉코 한 줄과 안코 골)와 메리야스(겉코만) 두 무늬를 높이로 짜고, 거기서 색과 요철을 만든다. 코 사이는 따뜻한 갈색 그늘이다.
 const tone={strength:low?3.6:4.8,low:[.69,.55,.37],high:[1,1,1]},weaves={rib:reliefMaps(knitHeights(256,2,4,true),256,tone),plain:reliefMaps(knitHeights(256,3,4,false),256,tone)};
 for(const weave of Object.values(weaves)){ownedTextures.add(weave.map);ownedTextures.add(weave.normalMap);}
 function yarn(weave,{normal=1,shift=0}={}){
  const maps={};for(const key of ['map','normalMap']){const t=weaves[weave][key].clone();t.offset.x=shift;t.needsUpdate=true;ownedTextures.add(t);maps[key]=t;}
  const value=own(new THREE.MeshPhysicalMaterial({color:'#ffffff',...maps,normalScale:new THREE.Vector2(normal,normal),roughness:.97,metalness:0,sheen:.45,sheenColor:new THREE.Color('#ffe9b0'),sheenRoughness:.65,specularIntensity:.4,vertexColors:true,envMapIntensity:.75}));
  // 코 사이 깊은 골은 천의 윤기도 받지 않는다.
  value.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n#ifdef USE_SHEEN\n material.sheenColor*=smoothstep(.04,.42,diffuseColor.g);\n#endif');};
  value.customProgramCacheKey=()=>'yuzu-knit';return value;
 }
 const clay=own(new THREE.MeshStandardMaterial({color:'#aaa398',roughness:.88})),silhouette=own(new THREE.MeshBasicMaterial({color:'#131313',side:THREE.DoubleSide}));
 const fuzzMaterial=own(new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.28,depthWrite:false}));
 const ridge=new THREE.Color(YARN.ridge),valley=new THREE.Color(YARN.valley),under=new THREE.Color(YARN.shade),mix=new THREE.Color();
 /** 골(-1)에서 마루(1)로, 그늘(shadow 0..1)까지 얹은 털실 색. */
 function dye(height,shadow=0,p=null){mix.copy(valley).lerp(ridge,ease(-1,.35,height));if(shadow>0)mix.lerp(under,clamp(shadow,0,1)*.80);if(p)mix.multiplyScalar(.95+.10*mottle(p.x*17,p.y*17,p.z*17));return [mix.r,mix.g,mix.b];}

 function attach(geometry,material,parent,name,{eye=false}={}){
  ownedGeometry.add(geometry);const object=new THREE.Mesh(geometry,material);object.name=`yuzu-${name}`;object.castShadow=object.receiveShadow=true;parent.add(object);meshes.push({object,original:material,eye});return object;
 }
 function fur(mesh,options){
  const geometry=surfaceFuzz(mesh.geometry,{palette:YARN_FUZZ,length:[.002,.0100],lean:1,...options});ownedGeometry.add(geometry);lineGeometries.add(geometry);fuzzCount+=geometry.getAttribute('position').count/4;
  const lines=new THREE.LineSegments(geometry,fuzzMaterial);lines.name=`${mesh.name}-fuzz`;lines.userData.decorativeFur=true;lines.raycast=()=>{};lines.frustumCulled=false;mesh.parent.add(lines);fuzz.push(lines);return lines;
 }

 // ── 망토 ── 세로 골이 아래로 갈수록 벌어지며 느슨하게 접힌다. 오른쪽 앞자락이 왼쪽 위로 살짝 겹친다.
 const ribKnit=yarn('rib'),plainKnit=yarn('plain'),cord=yarn('plain',{normal:.9,shift:.5/3}),cloakTop=CLOAK.at(-1)[0];
 const drape=(angle,y)=>ease(.46,.04,y)*(.0075*Math.cos(6*angle+.9)+.0045*Math.cos(11*angle-.6)),lap=(angle,y)=>(angle>0?.0085*ease(1.0,.02,angle):-.0035*ease(-.8,-.02,angle))*ease(.0,.05,y)*ease(.56,.50,y);
 const sway=(angle,y)=>angle+.030*Math.sin(3*angle+y*5)*ease(.56,.2,y);
 const cloak=attach(loft(CLOAK,{radial:RIBS.cloak*step,rows:low?32:48,uv:[RIBS.cloak/2,cloakTop/(ROW*4)],
  shape:(p,{angle,y,section})=>{if(section[1]<=0)return;const a=sway(angle,y),d=(.0085+.0050*ease(.50,.05,y))*rib(RIBS.cloak*(angle+Math.PI)/TAU)*ease(0,.014,y)*ease(.566,.50,y)+drape(angle,y)+lap(angle,y),base=section[1]*Math.sin(a),deep=(Math.cos(a)>=0?section[2]:section[3])*Math.cos(a);p.x=section[4]+base+Math.sin(a)*d;p.z=section[5]+deep+Math.cos(a)*d;},
  shade:(p,{angle,y})=>dye(rib(RIBS.cloak*(angle+Math.PI)/TAU),.85*ease(.478,.545,y)+.40*ease(.045,0,y)+.30*ease(.16,.0,Math.abs(angle+.10))*(angle<0?1:0),p)}),ribKnit,group,'cloak');
 fur(cloak,{count:low?1600:5200,seed:23,skip:p=>grounded&&p.y<.016||p.y>.52});
 const frontLine=y=>frontAt(CLOAK,0,Math.max(.018,y))+drape(0,y)+.006;
 // 밑단은 굵게 감아 마무리한 단이다.
 const hemPoints=Array.from({length:60},(_,i)=>{const a=i/60*TAU-Math.PI,p=frontAt(CLOAK,0,.02),w=.287+drape(a,.02)+lap(a,.03)*.6,d=p+drape(a,.02)+lap(a,.03)*.6-.003;return new THREE.Vector3(Math.sin(a)*w,.0150+.0022*Math.cos(a*RIBS.cloak/2),Math.cos(a)*d);});
 const hem=tube(new THREE.CatmullRomCurve3(hemPoints,true,'centripetal'),()=>.0150,{segments:low?130:240,radial:low?7:10,caps:'none',closed:true,uv:[1,11],shade:(p,t,angle)=>dye(.7,.30*ease(.012,.002,p.y),p)});attach(hem.geometry,cord,group,'hem-band');
 // 앞섶: 후드 단에서 이어져 내려와 두 자락이 만나는 자리를 덮는 뜨개 끈.
 const bandPoints=Array.from({length:22},(_,i)=>{const t=i/21,y=.556-t*.541;return new THREE.Vector3(.012*(1-ease(0,.16,t))-.006*Math.sin(t*Math.PI)-.004,y,frontLine(y)+.004+.010*(1-ease(0,.12,t)));});
 const band=tube(bandPoints,t=>.0165+.0075*(1-ease(0,.16,t)),{segments:low?64:120,radial:low?10:16,caps:'both',up:new THREE.Vector3(0,0,1),uv:[1,3.6],shade:(p,t,angle)=>dye(.75,.55*ease(.2,-.9,Math.cos(angle)),p)});fur(attach(band.geometry,cord,group,'front-band'),{count:low?120:300,seed:29});

 // ── 소매 ── 어깨에서 흘러내려 끝으로 갈수록 넓어지는 소매 둘. 손은 없고 끝은 뜨개로 막혀 있다.
 for(const side of [-1,1]){
  const path=[[.088,.514,.010],[.140,.418,.026],[.186,.318,.044],[.231,.208,.058]].map(([x,y,z])=>new THREE.Vector3(side*x,y,z)),wide=t=>.056+.022*ease(0,.92,t),oval=angle=>1/Math.hypot(Math.sin(angle),Math.cos(angle)/.80);
  const sleeve=tube(path,(t,angle)=>wide(t)*oval(angle)+.0062*rib(RIBS.sleeve*angle/TAU)*ease(1,.94,t),{segments:low?20:32,radial:RIBS.sleeve*step,caps:'end',up:new THREE.Vector3(0,0,1),uv:[RIBS.sleeve/2,.31/(ROW*4)],shade:(p,t,angle)=>dye(rib(RIBS.sleeve*angle/TAU),.60*ease(.30,.02,t)+.75*ease(.935,.985,t),p)});
  fur(attach(sleeve.geometry,ribKnit,group,side<0?'left-sleeve':'right-sleeve'),{count:low?220:520,seed:61+side});
  const at=sleeve.curve.getPointAt(.945),way=sleeve.curve.getTangentAt(.945),across=new THREE.Vector3().crossVectors(way,new THREE.Vector3(0,0,1)).normalize(),depth=new THREE.Vector3().crossVectors(across,way).normalize();
  const ring=Array.from({length:28},(_,i)=>{const a=i/28*TAU,r=wide(.945)*oval(a)*1.00;return at.clone().addScaledVector(depth,Math.cos(a)*r).addScaledVector(across,Math.sin(a)*r);});
  const cuff=tube(new THREE.CatmullRomCurve3(ring,true,'centripetal'),()=>.0140,{segments:low?44:84,radial:low?8:10,caps:'none',closed:true,uv:[1,3],shade:p=>dye(.7,.12,p)});attach(cuff.geometry,cord,group,side<0?'left-cuff':'right-cuff');
 }

 // ── 후드 ── 목을 축으로 함께 갸웃한다. 옆판의 골은 얼굴 구멍에서 뒤로 흐르고, 뒤판은 꼭대기로 모이는 세로 코다.
 const hood=new THREE.Group();hood.name='yuzu-hood-group';hood.position.set(...NECK);group.add(hood);
 const toHood=geometry=>{geometry.translate(-NECK[0],-NECK[1],-NECK[2]);geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;};
 const rimCurve=mirrored(HOOD.rim),sideCurve=mirrored(HOOD.side),seamCurve=mirrored(HOOD.seam),sideColumns=RIBS.side*step,lines=[rimCurve,sideCurve,seamCurve].map(curve=>{const at=[],along=[];for(let i=0;i<=sideColumns;i++){const u=i/sideColumns;at.push(curve.getPointAt(u));along.push(curve.getPointAt(Math.min(1,u+.004)).sub(curve.getPointAt(Math.max(0,u-.004))));}return {at,along};});
 const du=new THREE.Vector3(),dv=new THREE.Vector3(),normal=new THREE.Vector3(),MID=.44;
 const panel=sheet((u,v,p)=>{
  // 세 줄을 지나는 매끈한 천. 골의 높이는 천의 법선을 따라 얹는다.
  const i=Math.round(u*sideColumns),w=[(v-MID)*(v-1)/MID,v*(v-1)/(MID*(MID-1)),v*(v-MID)/(1-MID)],s=[(2*v-1-MID)/MID,(2*v-1)/(MID*(MID-1)),(2*v-MID)/(1-MID)];
  p.set(0,0,0);du.set(0,0,0);dv.set(0,0,0);for(let k=0;k<3;k++){p.addScaledVector(lines[k].at[i],w[k]);du.addScaledVector(lines[k].along[i],w[k]);dv.addScaledVector(lines[k].at[i],s[k]);}
  normal.crossVectors(dv,du).normalize();p.addScaledVector(normal,-.0058*rib(RIBS.side*u)*(1-.85*ease(.45,.95,v))*ease(.0,.04,Math.min(u,1-u)));
 },{columns:sideColumns,rows:low?14:24,uv:[RIBS.side/2,3.1],outward:p=>new THREE.Vector3(p.x,p.y-.66,p.z),shade:(p,u,v)=>dye(rib(RIBS.side*u),.45*ease(.16,.05,v)+.75*ease(.590,.545,p.y),p)});
 fur(attach(toHood(panel),ribKnit,hood,'hood-sides'),{count:low?1100:3400,seed:37,skip:p=>p.y+NECK[1]<.560});
 const backColumns=RIBS.back*step,seamAt=new THREE.Vector3();
 const back=sheet((u,v,p)=>{seamCurve.getPointAt(1-.5*v,seamAt);const a=(u-.5)*Math.PI,deep=Math.max(.004,seamAt.z-lerpTable(HOOD.back,seamAt.y)),r=.0036*rib(RIBS.back*u)*ease(1,.9,v)*ease(0,.06,Math.min(u,1-u));p.set(Math.abs(seamAt.x)*Math.sin(a)+Math.sin(a)*r,seamAt.y,seamAt.z-deep*Math.cos(a)-Math.cos(a)*r);},
  {columns:backColumns,rows:low?24:38,uv:[RIBS.back/3,.52/(ROW*4)],outward:p=>new THREE.Vector3(p.x,0,p.z),shade:(p,u)=>dye(.35+.65*rib(RIBS.back*u),.75*ease(.590,.545,p.y)+.18*ease(.08,.0,Math.min(u,1-u)),p)});
 fur(attach(toHood(back),plainKnit,hood,'hood-back'),{count:low?700:2200,seed:41,skip:p=>p.y+NECK[1]<.560});
 // 얼굴 구멍 둘레의 굵은 단. 왼쪽 끝은 속으로 들어가고 오른쪽 끝이 그 위를 덮어 앞섶으로 이어진다.
 const rimPath=[new THREE.Vector3(.016,.535,.138),...Array.from({length:37},(_,i)=>rimCurve.getPointAt(.025+.950*i/36).add(new THREE.Vector3(0,0,.004+.010*ease(26,36,i)))),new THREE.Vector3(-.004,.532,.176)];
 const rim=tube(rimPath.map(p=>p.sub(new THREE.Vector3(...NECK))),t=>RIM_R*(1-.16*ease(.94,1,t)-.2*ease(.06,0,t)),{segments:low?96:180,radial:low?12:18,caps:'both',up:new THREE.Vector3(0,0,1),uv:[1,6.4],shade:(p,t,angle)=>dye(.8,.34*ease(.0,-.9,Math.cos(angle)),p)});
 fur(attach(rim.geometry,cord,hood,'hood-rim'),{count:low?520:1500,seed:53});

 // ── 그늘 ── 얼굴은 없다. 단 바로 안쪽만 털실 빛이 조금 남고 곧 깊은 갈색으로 어두워지는 주머니.
 const caveRim=new THREE.Color(CAVE.rim),caveDeep=new THREE.Color(CAVE.deep),middle=new THREE.Vector3(0,.676,.050),edge=new THREE.Vector3();
 const cave=sheet((u,v,p)=>{rimCurve.getPointAt(Math.min(1,u/.97),edge);if(u>.97)edge.lerp(rimCurve.getPointAt(0),(u-.97)/.03);edge.x*=.91;edge.y+=(middle.y-edge.y)*.09;edge.z-=.006;const r=1-v;p.lerpVectors(middle,edge,r);p.z=middle.z+(edge.z-middle.z)*Math.pow(r,3.2);},
  {columns:low?48:80,rows:low?10:16,outward:()=>new THREE.Vector3(0,0,1),shade:(p,u,v)=>{mix.copy(caveRim).lerp(caveDeep,ease(0,.34,v));return [mix.r,mix.g,mix.b];}});
 const shadow=own(new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false})),pocket=attach(toHood(cave),shadow,hood,'hood-shadow',{eye:true});pocket.castShadow=pocket.receiveShadow=false;

 // ── 눈 ── 그늘 속에 뜬 꿀빛 초승달. 스스로 빛나고, 둘레에 아주 옅은 온기만 번진다.
 const honey=own(new THREE.MeshBasicMaterial({color:HONEY,toneMapped:false})),haloMap=haloTexture();ownedTextures.add(haloMap);
 const halo=own(new THREE.MeshBasicMaterial({map:haloMap,color:'#ff9a30',transparent:true,opacity:.62,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false})),eyes=[];
 for(const side of [-1,1]){
  const eye=new THREE.Group();eye.name=side<0?'yuzu-left-crescent':'yuzu-right-crescent';eye.position.set(side*EYE.x-NECK[0],EYE.y-NECK[1],EYE.z-NECK[2]);eye.rotation.y=side*.06;hood.add(eye);eyes.push(eye);
  const arc=Array.from({length:17},(_,i)=>{const u=i/8-1;return new THREE.Vector3(u*EYE.width,EYE.bow*(1-u*u)-EYE.bow*.60,-.003*u*u);});
  const crescent=tube(arc,t=>EYE.thick*(.22+.78*Math.pow(Math.sin(Math.PI*clamp(t,0,1)),.75)),{segments:low?22:40,radial:low?8:12,caps:'both'}),mesh=attach(crescent.geometry,honey,eye,side<0?'left-crescent-eye':'right-crescent-eye',{eye:true});mesh.castShadow=mesh.receiveShadow=false;
  const warm=attach(new THREE.PlaneGeometry(.124,.096),halo,eye,side<0?'left-eye-warmth':'right-eye-warmth',{eye:true});warm.position.z=-.008;warm.castShadow=warm.receiveShadow=false;warm.renderOrder=1;
 }

 function applySurface(){
  for(const {object,original,eye} of meshes){const warmth=object.name.endsWith('warmth');object.visible=!(warmth&&currentSurface!=='fur');object.material=currentSurface==='silhouette'?silhouette:currentSurface==='clay'&&!eye?clay:original;}
  for(const item of fuzz)item.visible=currentSurface==='fur';
 }
 function setSurface(mode){if(disposed)return currentSurface;currentSurface=['fur','clay','silhouette'].includes(mode)?mode:'fur';applySurface();onInvalidate();return currentSurface;}
 // 그물과 올의 촘촘함은 지을 때 한 번 정한다(낮은 화질은 덜 촘촘하다). 화질을 바꿔도 겉모습이 튀지 않는다.
 function setQuality(level){if(disposed)return quality;quality=['low','balanced','high','detail'].includes(level)?level:'balanced';onInvalidate();return quality;}

 /** 후드 끝이 살짝 흔들릴 만큼만 갸웃하고, 초승달 눈을 천천히 깜빡인다. */
 function update(seconds=0,{reducedMotion=false,greeting=-1}={}){
  if(disposed)return;const still=reducedMotion,hello=!still&&greeting>=0&&greeting<1.25?greeting:-1;
  group.scale.set(1,still?1:1+Math.sin(seconds*1.25+1.4)*.0020,1);
  const idle=still?0:.034*pulse((seconds+8)%12.6,0,2.4),nod=hello<0?0:.060*Math.sin(hello/1.25*Math.PI);
  hood.rotation.set(still?0:nod*.45,0,idle+nod);
  const shut=still?0:Math.max(pulse((seconds+3.4)%6.3,0,.56),hello<0?0:pulse(hello,.25,.75));
  for(const eye of eyes)eye.scale.y=1-.86*Math.sin(shut*Math.PI/2);
 }
 group.updateMatrixWorld(true);
 const bounds=new THREE.Box3();for(const {object} of meshes)bounds.expandByObject(object);
 const size={min:bounds.min.toArray(),max:bounds.max.toArray(),groundY:0,height:bounds.max.y};
 function metrics(){
  let geometryBytes=0,fuzzBytes=0;for(const geometry of ownedGeometry){let bytes=geometry.index?.array.byteLength||0;for(const attribute of Object.values(geometry.attributes))bytes+=attribute.array.byteLength;geometryBytes+=bytes;if(lineGeometries.has(geometry))fuzzBytes+=bytes;}
  const triangles=meshes.reduce((sum,{object})=>sum+Math.floor((object.geometry.index?.count||object.geometry.getAttribute('position').count)/3),0);
  return {id:'yuzu',label:'유주',actual3D:true,productionAsset:false,contract:'yuzu-canon-turnaround-v1',revision:2,quality,surface:currentSurface,pose:grounded?'floor-stand':'reference',relativeHeight:1.18,bodyBounds:{...size},proportions:{hemWidth:.588,hoodWidth:.390,openingWidth:.262,openingHeight:.248,eyeSpacing:EYE.x*2,eyeFromGround:EYE.y},eyes:{kind:'honey-crescent',glow:true},mouth:false,nose:false,hands:false,fur:{stage:'chunky rib knit with a fine cashmere halo',ribs:{...RIBS},fuzzFibres:fuzzCount,geometryBytes:fuzzBytes,lowAllocation:low},geometryBytes,triangles,lineSegments:fuzzCount*2,disposed};
 }
 function dispose(){if(disposed)return;disposed=true;group.removeFromParent();ownedGeometry.forEach(g=>g.dispose());ownedMaterials.forEach(m=>m.dispose());ownedTextures.forEach(t=>t.dispose());group.clear();}
 currentSurface=['fur','clay','silhouette'].includes(surface)?surface:'fur';applySurface();update(0,{reducedMotion:true});
 return {group,update,setQuality,setSurface,metrics,dispose};
}

/** 뜨개 한 무늬의 높이(가로 columns줄 × 세로 rows단). 겉코는 통통한 두 가닥이 아래에서 만나는 V자이고, 골지의 안코 줄에는 낮은 이랑만 남는다. */
function knitHeights(size,columns,rows,ribbed){
 const heights=new Float32Array(size*size),random=seeded(ribbed?2207:1409),speck=Float32Array.from({length:size*size},()=>random()),wobble=Array.from({length:columns*rows*2},()=>random()-.5);
 const aspect=ribbed?.78:.74,column=ribbed?.335:.5,lean=.36,c=Math.cos(lean),s=Math.sin(lean),long=.60,wide=ribbed?.150:.205;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size*columns,v=(y+.5)/size*rows,ci=Math.floor(u),fu=u-ci-.5,fv=v-Math.floor(v),ri=Math.floor(v);let h=0;
  if(Math.abs(fu)<column+.03)for(let k=-1;k<=1;k++){
   const right=fu>0?1:0,jitter=wobble[(ci*rows+((ri+k+rows)%rows))*2+right],px=Math.abs(fu)-column*.48,py=(fv-.5-k)*aspect,along=px*s+py*c,across=px*c-py*s,a=along/(long*(1+.06*jitter)),b=across/(wide*(1+.10*jitter)),d=a*a+b*b;
   // 위쪽 끝은 다음 코 밑으로 들어가고 아래쪽 끝은 앞 코 위로 나온다.
   if(d<1)h=Math.max(h,Math.sqrt(1-d)*(.80-.20*a)+.060*Math.sin((along*24+across*34))*Math.sqrt(1-d));
  }
  const purl=ribbed?.30*Math.pow(Math.abs(Math.sin((fv+.25)*Math.PI)),2)*ease(column-.02,.49,Math.abs(fu)):0;
  heights[y*size+x]=clamp(Math.max(h,purl)+(speck[y*size+x]-.5)*.13,0,1);
 }
 return heights;
}
/** 눈 둘레에 번지는 온기 한 장. 가운데에서 가장자리로 곧 사라진다. */
function haloTexture(){
 const size=64,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4,d=Math.hypot((x-31.5)/31.5,(y-31.5)/31.5),a=Math.pow(clamp(1-d,0,1),2.2);data[i]=data[i+1]=data[i+2]=255;data[i+3]=a*255;}
 const texture=new THREE.DataTexture(data,size,size);texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;return texture;
}

export default createYuzuHomeAvatar;
