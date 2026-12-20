import * as THREE from './scene-assets/three.module.js';
import {TAU,clamp,ease,pulse,seeded,mottle,loft,sheet,tube,surfaceFuzz,reliefMaps} from './home-avatar-shapes.mjs';

// 유주(Yuzu) — 초록 잎이 달린 동그란 유자 모양 니트 후드를 쓴 작은 친구. 연한 레몬빛 골지 니트 원피스, 크림색 니트 얼굴, 갈색 실로 수놓은 웃는 반달눈.
// 비율은 2026-12-19 앞뒤 모습 시트(docs/캐릭터/오리지널5종_화보_20261208/기준시트/yuzu-turnaround.webp)에서 잎 끝까지의 키를 1로 놓고 잰 값이다.
// 입과 코를 만들지 않고 팔 끝도 손 없이 막는다(정본 금지 항목). 정본 사진은 생김새를 재는 데만 쓰고 니트 결은 모두 여기서 짠다.
const YARN={ridge:'#ffec9f',valley:'#ffd778',shade:'#a8752e'},CREAM={ridge:'#fff6e6',valley:'#f4e2c8',shade:'#c9a179'},LEAF={ridge:'#8fbf45',valley:'#5f932c',shade:'#2f5214'},THREAD={ridge:'#7c4d2b',valley:'#5c351a',shade:'#33190a'};
const YARN_FUZZ=['#f6e2a4','#fbeec4','#eccf86','#fdf4d8'];

// [높이, 반폭, 앞 깊이, 뒤 깊이, 가로 중심, 앞뒤 중심] — 아래가 도톰한 종 모양 원피스. 목은 유자 속에서 닫힌다.
const DRESS=[[0,0,0,0,0,0],[.004,.216,.196,.196,0,0],[.020,.246,.222,.222,0,0],[.055,.252,.228,.228,0,0],[.100,.244,.221,.221,0,0],[.150,.226,.205,.205,0,0],[.200,.203,.185,.185,0,0],[.240,.181,.166,.166,0,0],[.275,.158,.146,.146,0,0],[.310,.128,.120,.120,0,0],[.336,0,0,0,0,0]];
// 유자: 위아래가 살짝 눌린 공. 꼭지 둘레는 안으로 살짝 들어간다.
const BALL=[[.262,0,0,0,0,0],[.268,.1072,.0897,.1092,0,0],[.29,.1716,.1462,.1658,0,0],[.33,.234,.1999,.2203,0,0],[.385,.2828,.2398,.2613,0,0],[.45,.3091,.2613,.2828,0,0],[.53,.3179,.2652,.2905,0,0],[.605,.3081,.2555,.2828,0,0],[.675,.2798,.232,.2574,0,0],[.735,.2311,.193,.2145,0,0],[.78,.1677,.1423,.158,0,0],[.806,.1014,.0877,.0955,0,0],[.815,0,0,0,0,0]];
// 얼굴 구멍(테두리 단의 가운데 줄)은 옆으로 넓은 타원이고, 크림색 얼굴은 그 안에서 앞으로 살짝 부푼다.
const FACE={y:.446,a:.206,b:.168,bulge:.050,rim:.0240};
const EYE={x:.103,y:.440,width:.060,bow:.046,thick:.0088};
const NECK=[0,.292,0],RIBS={dress:30,ball:38,arm:9},ROW=.0235;
const rimZ=(x,y)=>.204+.11*(y-FACE.y)-.80*x*x;
const faceZ=(x,y)=>{const r=clamp(Math.hypot(x/FACE.a,(y-FACE.y)/FACE.b),0,1);return rimZ(x,y)-.010+FACE.bulge*(1-r*r);};

/** 골지 한 줄: 겉코는 둥글게 솟고 안코는 좁게 들어간다. 돌려주는 값은 -1(골)에서 1(마루). t는 줄 번호(가운데가 마루). */
const rib=t=>{const c=-Math.cos(TAU*t);return 2*Math.pow((c+1)/2,.60)-1;};

export function createYuzuHomeAvatar({low=false,grounded=false,onInvalidate=()=>{},surface='fur'}={}){
 const group=new THREE.Group();group.name='living-home-yuzu';group.userData.characterContract='yuzu-canon-turnaround-v2';
 const ownedGeometry=new Set(),ownedMaterials=new Set(),ownedTextures=new Set(),lineGeometries=new Set(),meshes=[],fuzz=[],step=low?4:6;
 let disposed=false,quality=low?'low':'balanced',currentSurface='fur',fuzzCount=0;
 const own=material=>{ownedMaterials.add(material);return material;};

 // ── 털실 ── 골지(겉코 한 줄과 안코 골)와 메리야스(겉코만) 두 무늬를 높이로 짜고, 거기서 색과 요철을 만든다. 코 사이는 따뜻한 갈색 그늘이다.
 const strength=low?3.6:4.8,gold={strength:strength*.9,low:[.92,.75,.50],high:[1,1,1]},soft={strength:strength*.62,low:[.86,.77,.66],high:[1,1,1]},green={strength:strength*.9,low:[.60,.68,.40],high:[1,1,1]},weaves={rib:reliefMaps(knitHeights(256,2,4,true),256,gold),cream:reliefMaps(knitHeights(256,3,4,false),256,soft),leaf:reliefMaps(knitHeights(256,3,4,false),256,green)};
 for(const weave of Object.values(weaves)){ownedTextures.add(weave.map);ownedTextures.add(weave.normalMap);}
 function yarn(weave,{normal=1,shift=0}={}){
  const maps={};for(const key of ['map','normalMap']){const t=weaves[weave][key].clone();t.offset.x=shift;t.needsUpdate=true;ownedTextures.add(t);maps[key]=t;}
  const value=own(new THREE.MeshPhysicalMaterial({color:'#ffffff',...maps,normalScale:new THREE.Vector2(normal,normal),roughness:.97,metalness:0,sheen:.45,sheenColor:new THREE.Color(weave==='leaf'?'#cfe6a0':'#fff0c8'),sheenRoughness:.65,specularIntensity:.4,vertexColors:true,envMapIntensity:.75}));
  // 코 사이 깊은 골은 천의 윤기도 받지 않는다.
  value.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n#ifdef USE_SHEEN\n material.sheenColor*=smoothstep(.04,.42,diffuseColor.g);\n#endif');};
  value.customProgramCacheKey=()=>'yuzu-knit';return value;
 }
 const clay=own(new THREE.MeshStandardMaterial({color:'#aaa398',roughness:.88})),silhouette=own(new THREE.MeshBasicMaterial({color:'#131313',side:THREE.DoubleSide}));
 const fuzzMaterial=own(new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.28,depthWrite:false}));
 const palettes=Object.fromEntries(Object.entries({YARN,CREAM,LEAF,THREAD}).map(([key,value])=>[key,Object.fromEntries(Object.entries(value).map(([name,hex])=>[name,new THREE.Color(hex)]))])),mix=new THREE.Color();
 /** 골(-1)에서 마루(1)로, 그늘(shadow 0..1)까지 얹은 털실 색. */
 function dye(height,shadow=0,p=null,wool=palettes.YARN){mix.copy(wool.valley).lerp(wool.ridge,ease(-1,.35,height));if(shadow>0)mix.lerp(wool.shade,clamp(shadow,0,1)*.70);if(p)mix.multiplyScalar(.95+.10*mottle(p.x*17,p.y*17,p.z*17));return [mix.r,mix.g,mix.b];}

 function attach(geometry,material,parent,name,{eye=false}={}){
  ownedGeometry.add(geometry);const object=new THREE.Mesh(geometry,material);object.name=`yuzu-${name}`;object.castShadow=object.receiveShadow=true;parent.add(object);meshes.push({object,original:material,eye});return object;
 }
 function fur(mesh,options){
  const geometry=surfaceFuzz(mesh.geometry,{palette:YARN_FUZZ,length:[.002,.0100],lean:1,...options});ownedGeometry.add(geometry);lineGeometries.add(geometry);fuzzCount+=geometry.getAttribute('position').count/4;
  const lines=new THREE.LineSegments(geometry,fuzzMaterial);lines.name=`${mesh.name}-fuzz`;lines.userData.decorativeFur=true;lines.raycast=()=>{};lines.frustumCulled=false;mesh.parent.add(lines);fuzz.push(lines);return lines;
 }

 // ── 원피스 ── 세로 골이 아래로 갈수록 벌어지고 밑단은 둥글게 말려 들어간다.
 const ribKnit=yarn('rib'),cord=yarn('cream',{normal:.9,shift:.5/3}),creamKnit=yarn('cream',{normal:.8}),leafKnit=yarn('leaf'),dressTop=DRESS.at(-1)[0];
 const dress=attach(loft(DRESS,{radial:RIBS.dress*step,rows:low?28:42,uv:[RIBS.dress/2,dressTop/(ROW*4)],
  shape:(p,{angle,y,section})=>{if(section[1]<=0)return;const d=(.0070+.0030*ease(.30,.05,y))*rib(RIBS.dress*(angle+Math.PI)/TAU)*ease(0,.014,y)*ease(.336,.28,y)+ease(.22,.03,y)*.0035*Math.cos(5*angle+.7);p.x+=Math.sin(angle)*d;p.z+=Math.cos(angle)*d;},
  shade:(p,{angle,y})=>dye(rib(RIBS.dress*(angle+Math.PI)/TAU),.80*ease(.235,.300,y)+.34*ease(.040,0,y),p)}),ribKnit,group,'dress');
 fur(dress,{count:low?1100:3400,seed:23,skip:p=>grounded&&p.y<.012||p.y>.275});

 // ── 팔 ── 어깨에서 비스듬히 내려오는 짧은 팔 둘. 손은 없고 끝은 둥글게 막혀 있다.
 for(const side of [-1,1]){
  const path=[[.112,.282,.070],[.150,.238,.112],[.181,.190,.138],[.199,.128,.150]].map(([x,y,z])=>new THREE.Vector3(side*x,y,z)),oval=angle=>1/Math.hypot(Math.sin(angle),Math.cos(angle)/.86);
  const arm=tube(path,(t,angle)=>((.046+.009*ease(0,.6,t))*oval(angle)+.0048*rib(RIBS.arm*angle/TAU)*ease(1,.82,t))*Math.sqrt(Math.max(.0004,1-Math.pow(Math.max(0,(t-.66)/.34),2.3))),{segments:low?24:40,radial:RIBS.arm*step,caps:'both',up:new THREE.Vector3(0,0,1),uv:[RIBS.arm/2,.19/(ROW*4)],shade:(p,t,angle)=>dye(rib(RIBS.arm*angle/TAU),.55*ease(.26,.0,t),p)});
  fur(attach(arm.geometry,ribKnit,group,side<0?'left-arm':'right-arm'),{count:low?200:460,seed:61+side});
 }

 // ── 유자 후드 ── 목을 축으로 함께 갸웃한다. 세로 골이 꼭지로 모이고, 앞은 얼굴 구멍을 따라 납작하게 눌린다.
 const hood=new THREE.Group();hood.name='yuzu-hood-group';hood.position.set(...NECK);group.add(hood);
 const toHood=geometry=>{geometry.translate(-NECK[0],-NECK[1],-NECK[2]);geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;};
 const ballBottom=BALL[0][0],ballTop=BALL.at(-1)[0];
 const ball=loft(BALL,{radial:RIBS.ball*step,rows:low?36:58,uv:[RIBS.ball/2,.80/(ROW*4)],
  shape:(p,{angle,y,section})=>{
   if(section[1]<=0)return;
   const d=.0072*rib(RIBS.ball*(angle+Math.PI)/TAU)*ease(ballBottom,ballBottom+.05,y)*ease(ballTop,ballTop-.05,y);p.x+=Math.sin(angle)*d;p.z+=Math.cos(angle)*d;
   // 꼭지 둘레는 안으로 오목하다.
   p.y-=.020*ease(.085,.0,Math.hypot(p.x,p.z))*ease(.72,.80,y);
   if(p.z<=0)return;const r=Math.hypot(p.x/FACE.a,(p.y-FACE.y)/FACE.b);
   if(r>=1.62)return;const goal=rimZ(p.x,p.y);p.z=r<1?goal-.030*ease(1,.82,r):p.z+(goal-p.z)*ease(1.62,1.02,r)*ease(.0,.13,p.z);
  },
  shade:(p,{angle,y})=>dye(rib(RIBS.ball*(angle+Math.PI)/TAU),.62*ease(.318,.270,y)+.50*ease(.060,.020,Math.hypot(p.x,p.z))*ease(.72,.80,y),p)});
 fur(attach(toHood(ball),ribKnit,hood,'hood-ball'),{count:low?1900:5600,seed:37,skip:p=>{const y=p.y+NECK[1];return y<.285||p.z>0&&Math.hypot(p.x/(FACE.a+FACE.rim),(y-FACE.y)/(FACE.b+FACE.rim))<1;}});

 // ── 얼굴 ── 크림색 겉뜨기 한 장. 입과 코는 없다.
 const face=sheet((u,v,p)=>{const a=u*TAU,r=1-v,x=FACE.a*Math.sin(a)*r,y=FACE.y+FACE.b*Math.cos(a)*r;p.set(x,y,faceZ(x,y));},{columns:low?56:96,rows:low?12:22,outward:()=>new THREE.Vector3(0,0,1),shade:(p,u,v)=>dye(.6,.42*ease(.20,.0,v),p,palettes.CREAM)});
 {const at=face.getAttribute('position'),uv=face.getAttribute('uv');for(let i=0;i<at.count;i++)uv.setXY(i,at.getX(i)/.0405+.5,(at.getY(i)-FACE.y)/.0480);uv.needsUpdate=true;}
 attach(toHood(face),creamKnit,hood,'face',{eye:true});
 // 얼굴 둘레를 감는 크림색 꼰 단.
 const rimPoints=Array.from({length:64},(_,i)=>{const a=i/64*TAU,x=FACE.a*Math.sin(a),y=FACE.y+FACE.b*Math.cos(a);return new THREE.Vector3(x,y,rimZ(x,y)+.006).sub(new THREE.Vector3(...NECK));});
 const rim=tube(new THREE.CatmullRomCurve3(rimPoints,true,'centripetal'),(t,angle)=>FACE.rim*(1+.055*Math.sin(TAU*44*t+2*angle)),{segments:low?150:340,radial:low?12:18,caps:'none',closed:true,uv:[1,19],shade:(p,t,angle)=>dye(.35+.65*Math.sin(TAU*44*t+2*angle),.06,p,palettes.CREAM)});
 fur(attach(rim.geometry,cord,hood,'hood-rim'),{count:low?300:900,seed:53,palette:['#fff4e2','#f6e4cc','#fffaf0','#ecd5b6']});

 // ── 꼭지와 잎 ── 초록 실로 뜬 짧은 꼭지와, 오른쪽 위로 뻗은 잎 한 장.
 const stem=tube([[0,.772,0],[-.002,.835,0],[.001,.890,0],[.006,.936,0]].map(([x,y,z])=>new THREE.Vector3(x-NECK[0],y-NECK[1],z-NECK[2])),(t,angle)=>(.0295+.0020*rib(7*angle/TAU))*Math.sqrt(Math.max(.0004,1-Math.pow(Math.max(0,(t-.82)/.18),2.4))),{segments:low?16:28,radial:low?28:42,caps:'end',uv:[7/3,.175/(ROW*3.1)],shade:(p,t,angle)=>dye(rib(7*angle/TAU),.55*ease(.22,.0,t),p,palettes.LEAF)});
 attach(stem.geometry,leafKnit,hood,'stem');
 const leafRoot=new THREE.Vector3(.026,.896-NECK[1],.004),leafWay=new THREE.Vector3(.955,.235,.185).normalize(),leafFace=new THREE.Vector3(-.10,-.22,1).normalize(),leafUp=new THREE.Vector3().crossVectors(leafFace,leafWay).normalize();leafFace.crossVectors(leafWay,leafUp).normalize();
 const leafColumns=low?40:72,leafRows=low?28:44,leafLong=.232;
 const leaf=sheet((u,v,p)=>{
  // u는 잎자루에서 끝으로, v는 단면을 한 바퀴 돈다. 가운데 맥은 솟고 코는 맥에서 가장자리로 비스듬히 흐른다.
  const a=v*TAU,wide=.073*Math.pow(Math.sin(Math.PI*Math.pow(clamp(u,0,1),.92)),.72)+.006*(1-u),c=Math.cos(a),q=Math.abs(c),front=Math.sin(a),edge=ease(.80,.94,q),stitch=.0034*Math.sin(TAU*(u*8.5-q*2.1))*(1-edge)*ease(.06,.16,q)+.0030*edge*Math.sin(TAU*u*15),vein=.0075*ease(.13,.0,q);
  const thick=(.0085+.0040*edge)*Math.sqrt(Math.max(0,1-Math.pow(q,6)))+stitch+vein,lift=.026*Math.sin(u*Math.PI)*.6-.020*u*u;
  p.copy(leafRoot).addScaledVector(leafWay,u*leafLong).addScaledVector(leafUp,c*wide+lift*.5).addScaledVector(leafFace,Math.sign(front)*thick*Math.min(1,Math.abs(front)*3)-.018*(1-q*q)*Math.sin(u*Math.PI));
 },{columns:leafColumns,rows:leafRows,uv:[5.2,4],shade:(p,u,v)=>{const q=Math.abs(Math.cos(v*TAU)),edge=ease(.80,.94,q);return dye(Math.max(Math.sin(TAU*(u*8.5-q*2.1))*(1-edge),edge*.9,ease(.13,.02,q)),.18*ease(.10,0,u),p,palettes.LEAF);}});
 {const at=leaf.getAttribute('position'),n=leaf.getAttribute('normal'),i=Math.round(leafRows*.25)*(leafColumns+1)+Math.round(leafColumns/2);if(new THREE.Vector3().fromBufferAttribute(n,i).dot(leafFace)<0){const index=leaf.index;for(let k=0;k<index.count;k+=3){const t=index.getX(k+1);index.setX(k+1,index.getX(k+2));index.setX(k+2,t);}leaf.computeVertexNormals();}}
 attach(leaf,leafKnit,hood,'leaf');

 // ── 눈 ── 갈색 실로 수놓은 웃는 반달. 얼굴 면을 따라 휜다.
 const thread=yarn('cream',{normal:.7}),eyes=[];
 for(const side of [-1,1]){
  const eye=new THREE.Group(),cx=side*EYE.x;eye.name=side<0?'yuzu-left-crescent':'yuzu-right-crescent';eye.position.set(cx-NECK[0],EYE.y-NECK[1],-NECK[2]);hood.add(eye);eyes.push(eye);
  const arc=Array.from({length:17},(_,i)=>{const u=i/8-1,x=u*EYE.width,y=EYE.bow*(1-Math.pow(Math.abs(u),2.2))-EYE.bow*.60;return new THREE.Vector3(x,y,faceZ(cx+x,EYE.y+y)+.0045);});
  const crescent=tube(arc,(t,angle)=>EYE.thick*(.82+.18*Math.sin(Math.PI*t))*(1+.10*Math.sin(TAU*9*t+2*angle)),{segments:low?30:64,radial:low?8:12,caps:'both',uv:[1,3],shade:(p,t,angle)=>dye(Math.sin(TAU*9*t+2*angle),0,p,palettes.THREAD)}),mesh=attach(crescent.geometry,thread,eye,side<0?'left-crescent-eye':'right-crescent-eye',{eye:true});mesh.receiveShadow=false;
 }

 function applySurface(){
  for(const {object,original,eye} of meshes){object.material=currentSurface==='silhouette'?silhouette:currentSurface==='clay'&&!eye?clay:original;}
  for(const item of fuzz)item.visible=currentSurface==='fur';
 }
 function setSurface(mode){if(disposed)return currentSurface;currentSurface=['fur','clay','silhouette'].includes(mode)?mode:'fur';applySurface();onInvalidate();return currentSurface;}
 // 그물과 올의 촘촘함은 지을 때 한 번 정한다(낮은 화질은 덜 촘촘하다). 화질을 바꿔도 겉모습이 튀지 않는다.
 function setQuality(level){if(disposed)return quality;quality=['low','balanced','high','detail'].includes(level)?level:'balanced';onInvalidate();return quality;}

 /** 잎이 살짝 흔들릴 만큼만 갸웃하고, 반달눈을 천천히 깜빡인다. */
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
  return {id:'yuzu',label:'유주',actual3D:true,productionAsset:false,contract:'yuzu-canon-turnaround-v2',revision:3,quality,surface:currentSurface,pose:grounded?'floor-stand':'reference',relativeHeight:1.18,bodyBounds:{...size},proportions:{hemWidth:.504,hoodWidth:.652,openingWidth:FACE.a*2,openingHeight:FACE.b*2,eyeSpacing:EYE.x*2,eyeFromGround:EYE.y,leaf:true},eyes:{kind:'stitched-crescent',glow:false},mouth:false,nose:false,hands:false,fur:{stage:'chunky rib knit with a fine cashmere halo',ribs:{...RIBS},fuzzFibres:fuzzCount,geometryBytes:fuzzBytes,lowAllocation:low},geometryBytes,triangles,lineSegments:fuzzCount*2,disposed};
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

export default createYuzuHomeAvatar;
