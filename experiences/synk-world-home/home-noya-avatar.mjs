import * as THREE from './scene-assets/three.module.js';
import {TAU,clamp,ease,pulse,seeded,mottle,blend,carve,egg,openness,sculpt,sectionAt,tube,strokeNap,surfaceFuzz} from './home-avatar-shapes.mjs';

// 노야(Noya) — 밤빛 남보라 벨벳으로 지은 앉은 고양이. 두툼한 눈꺼풀 아래 반쯤 감긴 호박색 유리 눈, 앞발을 감싸고 말려 올라간 크림색 꼬리 끝.
// 비율은 정본 3면도(docs/캐릭터/오리지널5종_화보_20261208/기준시트/noya-turnaround.webp)에서 귀 끝까지의 키를 1로 놓고 잰 값이다.
// 귀 · 눈꺼풀 · 목은 한 덩어리로 이어 빚는다. 입 · 코 · 수염은 없다(정본 금지 항목). 정본 사진은 생김새를 재는 데만 쓰고 겉면은 모두 여기서 만든다.
const INDIGO={deep:'#16172e',lit:'#484a70',sheen:'#8a8cb8',fuzz:['#2f3259','#3b3e69','#474a77','#262948','#525585']};
const CREAM={deep:'#cbbfa9',lit:'#fffaf0',fuzz:['#efe8d8','#f9f4ea','#ddd3bf','#e8dfcf']};

// [높이, 반폭, 앞 깊이, 뒤 깊이, 가로 중심, 앞뒤 중심] — 아래가 둥글고 목으로 갈수록 가늘어지는 병 모양. 뒤는 뒤통수까지 한 줄로 이어지고, 목 위쪽은 갸웃한 고개를 따라 조금 왼쪽으로 간다.
const BODY=[[-.02,.180,.180,.184,0,0],[.03,.201,.200,.204,0,0],[.07,.215,.214,.217,0,0],[.13,.228,.228,.231,0,0],[.20,.237,.237,.240,0,0],[.265,.236,.236,.241,0,0],[.325,.222,.221,.230,0,0],[.373,.203,.199,.212,0,0],[.41,.186,.180,.197,0,0],[.446,.168,.158,.178,0,0],[.50,.147,.131,.158,0,0],[.55,.135,.115,.146,0,0],[.585,.130,.108,.140,-.003,0],[.62,.128,.107,.136,-.009,0],[.66,.124,.106,.130,-.018,0],[.72,.112,.096,.114,-.026,0]];
const BODY_TOP=.70,SEAM=.590;
const NECK=[0,.62,-.012],TILT={x:.045,y:-.13,z:.220},SKULL=[-.014,.751,.036];
// 머리 안 자리(머리 중심에서 잰 값). 좌우가 같아 오른쪽만 적는다.
const EYE={x:.0885,y:-.034,z:.099,r:.052,slant:.27,edge:.0085,shut:1.46};
const EAR={base:[.096,.082],tip:[.145,.214],across:[-.7595,.650],half:.071,thick:.056,yaw:.58,z:-.010};
// 꼬리: 엉덩이 뒤에서 나와 오른쪽을 돌아 앞발 앞을 지나고, 크림색 끝이 앞 왼쪽에서 말려 올라간다.
const TAIL=[[0,.098,-.180],[.085,.060,-.248],[.195,.047,-.216],[.268,.045,-.090],[.275,.045,.060],[.206,.045,.196],[.075,.045,.273],[-.065,.045,.280],[-.170,.046,.256],[-.240,.056,.222],[-.272,.086,.196],[-.258,.120,.182],[-.222,.132,.180],[-.190,.122,.184]];
const TAIL_R=.0435,TAIL_SPLIT=.735,CREAM_FROM=.790;

/** 몸과 머리를 한 덩어리로 잇는 거리 함수. 몸은 잰 단면을, 머리는 둥근 덩어리들을 쓴다. */
function shapeField(){
 const steps=180,table=new Float32Array((steps+1)*5);
 for(let i=0;i<=steps;i++){const y=i/steps*BODY_TOP,p=sectionAt(BODY,y),q=sectionAt(BODY,Math.min(BODY_TOP,y+.004));table.set([p[1],p[2],p[3],1/Math.hypot(1,(q[1]-p[1])/.004),p[4]],i*5);}
 const turn=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(TILT.x,TILT.y,TILT.z)).transpose().elements;
 const body=(x,y,z)=>{
  const t=clamp(y/BODY_TOP,0,1)*steps,i=Math.min(steps-1,Math.floor(t)),f=t-i,k=i*5,w=table[k]+(table[k+5]-table[k])*f,o=z>=0?1:2,d=table[k+o]+(table[k+5+o]-table[k+o])*f,u=(x-table[k+4])/w,v=z/d,l=Math.hypot(u,v),g=Math.hypot(u/w,v/d);
  return carve(carve((g<1e-6?-Math.min(w,d):l*(l-1)/g)*table[k+3],-y,.040),y-BODY_TOP,.06);
 };
 const ec=Math.cos(EAR.yaw),es=Math.sin(EAR.yaw),[ux,uy]=EAR.across,ax=(EAR.tip[0]-EAR.base[0])/ec,ay=EAR.tip[1]-EAR.base[1],det=ax*uy-ux*ay,axis=Math.hypot(ax,ay),sl=Math.sin(EYE.slant),cl=Math.cos(EYE.slant);
 const ear=(x,y,z)=>{
  const q=x-EAR.base[0],r=z-EAR.z,h=q*ec-r*es,v=y-EAR.base[1],a=(h*uy-ux*v)/det,b=(ax*v-ay*h)/det,n=q*es+r*ec-.020*a;
  if(a<-1.2||a>2)return .08;
  // 밑은 넓고 끝은 둥근 삼각 귀. 앞쪽은 속이 오목하다.
  const s=clamp(a,0,1),w=EAR.half*Math.pow(1-s,.74)+.0120,t=EAR.thick*Math.pow(1-s,.74)+.0105,flat=(u,p,c,e)=>{const i=u/c,j=p/e,l=Math.hypot(i,j),g=Math.hypot(i/c,j/e);return g<1e-6?-Math.min(c,e):l*(l-1)/g;};
  let d=carve(carve(flat(b,n,w,t)*.82,(a-1)*axis,.006),(-.22-a)*axis,.03);
  d=blend(d,Math.hypot(h-ax,v-ay,q*es+r*ec-.020)-.0125,.010);
  const cup=carve(carve(flat(b,n-t*1.14,w*.64,t*1.40)*.8,(a-.74)*axis,.045),(.02-a)*axis,.03);return carve(d,-cup,.012);
 };
 const head=(x0,y0,z0)=>{
  const px=x0-NECK[0],py=y0-NECK[1],pz=z0-NECK[2],x=turn[0]*px+turn[4]*py+turn[8]*pz+NECK[0]-SKULL[0],y=turn[1]*px+turn[5]*py+turn[9]*pz+NECK[1]-SKULL[1],z=turn[2]*px+turn[6]*py+turn[10]*pz+NECK[2]-SKULL[2],side=Math.abs(x);
  let d=egg(side,y,z,.173,.146,.165);if(d>.16)return d-.06;
  d=blend(d,egg(side,y+.068,z-.058,.116,.074,.098),.040);d=blend(d,egg(side,y+.059,z-.124,.047,.035,.060),.040);
  const ex=side-EYE.x,ey=y-EYE.y,ez=z-EYE.z,ball=Math.hypot(ex,ey,ez);
  if(ball<.15){
   // 눈 앞을 얕게 파고, 두툼한 눈꺼풀을 얹고, 유리구슬이 앉을 자리를 비운다.
   d=carve(d,-egg(ex,ey-.011,ez-.054,.063,.052,.060),.027);
   const lid=carve(egg(ex,ey-.001,ez,.0700,.0630,.0655),EYE.edge-(ey*cl-ex*sl),.0065);
   d=blend(d,lid,.012);d=carve(d,.0525-ball,.0030);
  }
  return blend(d,ear(side,y,z),.016);
 };
 return {body,head,all:(x,y,z)=>blend(body(x,y,z),head(x,y,z),.034)};
}

export function createNoyaHomeAvatar({low=false,grounded=false,onInvalidate=()=>{},surface='fur'}={}){
 const group=new THREE.Group();group.name='living-home-noya';group.userData.characterContract='noya-canon-turnaround-v1';
 const ownedGeometry=new Set(),ownedMaterials=new Set(),ownedTextures=new Set(),lineGeometries=new Set(),meshes=[],fuzz=[];
 let disposed=false,quality=low?'low':'balanced',currentSurface='fur',fuzzCount=0;
 const own=material=>{ownedMaterials.add(material);return material;};

 // ── 벨벳 ── 짧은 털 한 올 한 올의 높이 그림을 세 방향에서 씌운다. 털끝은 밝고 뿌리는 어두우며, 테두리에는 벨벳 윤기(sheen)가 앉는다.
 const nap=strokeNap(256,{seed:731,count:low?5200:9000,length:7.5,width:1.4,spread:.72});ownedTextures.add(nap);
 function velvet({tail=false}={}){
  const value=own(new THREE.MeshPhysicalMaterial({color:'#ffffff',roughness:.95,metalness:0,sheen:1,sheenRoughness:.46,sheenColor:new THREE.Color(INDIGO.sheen),specularIntensity:.35,vertexColors:true,envMapIntensity:.75}));
  value.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{uNap:{value:nap},uDeep:{value:new THREE.Color(INDIGO.deep)},uLit:{value:new THREE.Color(INDIGO.lit)},uCreamDeep:{value:new THREE.Color(CREAM.deep)},uCreamLit:{value:new THREE.Color(CREAM.lit)},uCreamFrom:{value:CREAM_FROM}});
   shader.vertexShader='varying vec3 vPile,vPileN;\n'+(tail?'varying vec2 vTail;\n':'')+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\n vPile=position;vPileN=normal;${tail?'vTail=uv;':''}`);
   shader.fragmentShader=`varying vec3 vPile,vPileN;uniform sampler2D uNap;uniform vec3 uDeep,uLit,uCreamDeep,uCreamLit;uniform float uCreamFrom;
   ${tail?'varying vec2 vTail;':''}
   float pileTone=1.;
   float napAt(vec3 p){vec3 w=pow(abs(vPileN),vec3(4.));w/=w.x+w.y+w.z+1e-5;return texture2D(uNap,p.zy).r*w.x+texture2D(uNap,p.xz).r*w.y+texture2D(uNap,p.xy).r*w.z;}
   `+shader.fragmentShader.replace('#include <color_fragment>',`
    vec3 pileP=vPile*7.2;float pileH=napAt(pileP);
    vec3 pileBase=mix(uDeep,uLit,smoothstep(.10,1.,pileH));
    ${tail?`float tuft=texture2D(uNap,vec2(vTail.x*.62,vTail.y*2.6)).r*.65+texture2D(uNap,vec2(vTail.x*1.5+.3,vTail.y*5.+.2)).r*.35;
    pileTone=smoothstep(-.006,.006,vTail.y-uCreamFrom-(tuft-.5)*.075);
    pileBase=mix(pileBase,mix(uCreamDeep,uCreamLit,smoothstep(.0,.85,pileH)),pileTone);`:'pileTone=0.;'}
    diffuseColor.rgb=pileBase*vColor;`)
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    {vec3 px=dFdx(vPile),py=dFdy(vPile),sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);float size=length(sx)/max(1e-6,length(px))*.0015;
    vec2 dh=vec2(napAt(pileP+px*7.2)-pileH,napAt(pileP+py*7.2)-pileH)*size;vec3 r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1)*faceDirection;
    normal=normalize(abs(det)*normal-sign(det)*(dh.x*r1+dh.y*r2));}`)
   .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
    #ifdef USE_SHEEN
     material.sheenColor=mix(material.sheenColor,vec3(.42,.39,.33),pileTone)*vColor*vColor*(.55+.75*pileH);
    #endif`);
  };
  value.customProgramCacheKey=()=>tail?'noya-velvet-tail':'noya-velvet';return value;
 }
 const coat=velvet(),tailCoat=velvet({tail:true});
 const clay=own(new THREE.MeshStandardMaterial({color:'#aaa398',roughness:.88})),silhouette=own(new THREE.MeshBasicMaterial({color:'#131313'}));
 const fuzzMaterial=own(new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.30,depthWrite:false}));

 function attach(geometry,material,parent,name,{eye=false}={}){
  ownedGeometry.add(geometry);const object=new THREE.Mesh(geometry,material);object.name=`noya-${name}`;object.castShadow=object.receiveShadow=true;parent.add(object);meshes.push({object,original:material,eye});return object;
 }
 function fur(mesh,options){
  const geometry=surfaceFuzz(mesh.geometry,options);ownedGeometry.add(geometry);lineGeometries.add(geometry);fuzzCount+=geometry.getAttribute('position').count/4;
  const lines=new THREE.LineSegments(geometry,fuzzMaterial);lines.name=`${mesh.name}-fuzz`;lines.userData.decorativeFur=true;lines.raycast=()=>{};lines.frustumCulled=false;mesh.parent.add(lines);fuzz.push(lines);return lines;
 }
 function tint(geometry,value){const colours=new Float32Array(geometry.getAttribute('position').count*3).fill(value);geometry.setAttribute('color',new THREE.BufferAttribute(colours,3));return geometry;}

 // ── 몸과 머리 ── 한 덩어리로 빚어 목의 곧은 자리에서 나눈다. 목을 축으로 조금 돌아도 이음새가 벌어지지 않는다.
 const field=shapeField(),path=new THREE.CatmullRomCurve3(TAIL.map(p=>new THREE.Vector3(...p)),false,'centripetal');
 const around=(x,y,z)=>Math.min(field.all(x,y,z),y+.004,Math.hypot(Math.hypot(x,z)-.272,y-.045)-.044);
 const shade=(p,n)=>(.30+.70*openness(around,p,n,.11))*(.92+.13*mottle(p.x*15+3,p.y*15,p.z*15-2));
 const body=attach(sculpt((x,y,z)=>Math.max(field.all(x,y,z)+.0030*ease(SEAM-.012,SEAM+.006,y),y-SEAM-.014),{min:[-.262,-.012,-.262],max:[.262,SEAM+.03,.262],cell:low?.0165:.0115,shade,skin:field.all,keep:p=>p.y<SEAM+.012}),coat,group,'velvet-body');
 fur(body,{count:low?1700:4600,seed:17,palette:INDIGO.fuzz,length:[.0015,.0055],skip:p=>p.y<.02||p.y>SEAM});
 const head=new THREE.Group(),face=new THREE.Group();head.name='noya-head';head.position.set(...NECK);group.add(head);face.name='noya-face';face.rotation.set(TILT.x,TILT.y,TILT.z);head.add(face);
 const eyeAt=side=>new THREE.Vector3(side*EYE.x+SKULL[0]-NECK[0],EYE.y+SKULL[1]-NECK[1],EYE.z+SKULL[2]-NECK[2]),eyeWorld=[-1,1].map(side=>eyeAt(side).applyEuler(face.rotation).add(head.position));
 const skull=attach(sculpt((x,y,z)=>Math.max(field.all(x,y,z),SEAM-.010-y),{min:[-.300,SEAM-.03,-.172],max:[.212,1.03,.252],cell:low?.0108:.0070,shade,skin:field.all,keep:p=>p.y>SEAM-.008&&!eyeWorld.some(e=>p.distanceTo(e)<.0545&&p.z<e.z-.020)}),coat,head,'head');
 skull.geometry.translate(-NECK[0],-NECK[1],-NECK[2]);skull.geometry.computeBoundingBox();skull.geometry.computeBoundingSphere();
 const eyeLocal=eyeWorld.map(e=>e.clone().sub(head.position));
 fur(skull,{count:low?1500:4200,seed:43,palette:INDIGO.fuzz,length:[.0015,.0050],skip:p=>p.y<SEAM-NECK[1]||eyeLocal.some(e=>p.distanceTo(e)<.0605)});

 // ── 눈 ── 속에서 은은하게 빛나는 호박색 유리구슬. 세로로 선 짙은 눈동자까지 한 장에 그린다.
 const iris=irisTexture();ownedTextures.add(iris);
 const glass=own(new THREE.MeshPhysicalMaterial({map:iris,emissive:'#ffffff',emissiveMap:iris,emissiveIntensity:.30,roughness:.10,metalness:0,clearcoat:1,clearcoatRoughness:.04,ior:1.45,envMapIntensity:.7}));
 const glint=own(new THREE.MeshBasicMaterial({color:'#fff4dc'})),eyes=[],lids=[],sparks=[];
 for(const side of [-1,1]){
  const eye=new THREE.Group();eye.name=side<0?'noya-left-eye':'noya-right-eye';eye.position.copy(eyeAt(side));face.add(eye);eyes.push(eye);
  const ballGeometry=new THREE.SphereGeometry(EYE.r,low?28:44,low?20:32),at=ballGeometry.getAttribute('position'),uv=ballGeometry.getAttribute('uv');
  for(let i=0;i<at.count;i++)uv.setXY(i,.5+side*at.getX(i)/EYE.r*.5,.5+at.getY(i)/EYE.r*.5);
  const ball=attach(ballGeometry,glass,eye,side<0?'left-amber-glass':'right-amber-glass',{eye:true});ball.rotation.y=side*.07;ball.castShadow=false;
  for(const [x,y,size] of [[-.0180,-.0050,.0034],[-.0108,-.0035,.0016]]){const spark=attach(new THREE.SphereGeometry(1,10,8),glint,eye,`${side<0?'left':'right'}-glint-${size>.003?'a':'b'}`,{eye:true});spark.scale.set(size,size*.78,.0016);spark.position.set(x,y,Math.sqrt(EYE.r**2-x*x-y*y)-.0004);spark.castShadow=false;sparks.push(spark);}
  // 감는 눈꺼풀: 빚어 둔 윗눈꺼풀 속에 숨어 있다가 유리구슬을 따라 내려온다.
  const lid=new THREE.Group();lid.name=side<0?'noya-left-lid':'noya-right-lid';lid.rotation.order='ZXY';lid.rotation.z=side*EYE.slant;eye.add(lid);lids.push(lid);
  attach(tint(new THREE.SphereGeometry(EYE.r*1.026,low?28:44,low?14:22,0,TAU,0,Math.acos((EYE.edge+.004)/(EYE.r*1.026))),.80),coat,lid,side<0?'left-lid':'right-lid');
 }

 // ── 꼬리 ── 앞부분은 몸에 붙어 있고, 끝은 마디를 축으로 까딱인다. 남보라와 크림이 맞닿는 자리는 털 뭉치가 서로 넘나든다.
 const piece=(from,to,count)=>Array.from({length:count},(_,i)=>path.getPointAt(from+(to-from)*i/(count-1))),thick=t=>TAIL_R*(1+.20*ease(CREAM_FROM-.02,CREAM_FROM+.12,t)-.06*ease(.12,0,t));
 const bodyOnly=(x,y,z)=>Math.min(field.body(x,y,z),y+.004),away=new THREE.Vector3();
 function tailPiece(from,to,options,name,parent,offset){
  const centre=new THREE.Vector3(),shadeTail=(p,t)=>{path.getPointAt(clamp(from+(to-from)*t,0,1),centre);away.subVectors(p,centre).normalize();return (.34+.66*openness(bodyOnly,p,away,.09))*(.93+.11*mottle(p.x*15,p.y*15,p.z*15));};
  const {geometry}=tube(piece(from,to,options.points),t=>thick(from+(to-from)*t)*(options.slim||1),{segments:options.segments,radial:low?16:26,caps:options.caps,shade:shadeTail}),uv=geometry.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setY(i,from+(to-from)*uv.getY(i));if(offset)geometry.translate(-offset.x,-offset.y,-offset.z);geometry.computeBoundingBox();geometry.computeBoundingSphere();return attach(geometry,tailCoat,parent,name);
 }
 const hinge=path.getPointAt(TAIL_SPLIT),tangent=path.getTangentAt(TAIL_SPLIT),tip=new THREE.Group();tip.name='noya-tail-tip';tip.position.copy(hinge);group.add(tip);
 const tailBase=tailPiece(0,TAIL_SPLIT+.012,{points:34,segments:low?52:92,caps:'none'},'tail',group,null);fur(tailBase,{count:low?480:1150,seed:97,palette:INDIGO.fuzz,length:[.0015,.0055],skip:p=>p.y<.012});
 const creamTail=tailPiece(TAIL_SPLIT-.022,1,{points:22,segments:low?40:72,caps:'end',slim:.997},'cream-tail-tip',tip,hinge);
 const creamAt=path.getPointAt(CREAM_FROM+.02).sub(hinge),creamWay=path.getTangentAt(CREAM_FROM+.02);
 fur(creamTail,{count:low?520:1350,seed:131,palette:CREAM.fuzz,length:[.004,.013],lean:.8,skip:p=>p.y+hinge.y<.010||creamWay.dot(away.copy(p).sub(creamAt))<0&&p.x>creamAt.x-.06});
 const lift=new THREE.Vector3().crossVectors(tangent,new THREE.Vector3(0,1,0)).normalize();

 function applySurface(){
  for(const {object,original,eye} of meshes){object.material=currentSurface==='silhouette'?silhouette:currentSurface==='clay'&&!eye?clay:original;object.receiveShadow=currentSurface!=='silhouette';}
  for(const lines of fuzz)lines.visible=currentSurface==='fur';
 }
 function setSurface(mode){if(disposed)return currentSurface;currentSurface=['fur','clay','silhouette'].includes(mode)?mode:'fur';applySurface();onInvalidate();return currentSurface;}
 // 그물과 솜털의 촘촘함은 지을 때 한 번 정한다(낮은 화질은 덜 촘촘하다). 화질을 바꿔도 겉모습이 튀지 않는다.
 function setQuality(level){if(disposed)return quality;quality=['low','balanced','high','detail'].includes(level)?level:'balanced';onInvalidate();return quality;}

 /** 몸은 거의 가만히 있다. 크림색 꼬리 끝을 느긋하게 두 번 까딱이거나, 고개를 조금 돌리고 천천히 눈인사를 한다. */
 function update(seconds=0,{reducedMotion=false,greeting=-1}={}){
  if(disposed)return;const still=reducedMotion,hello=!still&&greeting>=0&&greeting<1.25?greeting:-1;
  group.scale.set(1,still?1:1+Math.sin(seconds*1.18+.5)*.0020,1);
  const beat=(seconds+3.2)%9.6;tip.quaternion.setFromAxisAngle(lift,still?0:.20*pulse(beat,0,.62)+.15*pulse(beat,.86,.62));
  const glance=still?0:.055*pulse((seconds+6.5)%14.2,0,2.6),nod=hello<0?0:Math.sin(hello/1.25*Math.PI);head.rotation.set(nod*.040,glance,nod*.016);
  // 고양이의 느린 눈인사: 반쯤 감긴 눈을 천천히 감았다 다시 뜬다.
  const shut=still?0:Math.max(pulse((seconds+2.6)%7.4,0,.50),hello<0?0:pulse(hello,.15,.85));
  for(const lid of lids)lid.rotation.x=EYE.shut*Math.sin(shut*Math.PI/2);
  // 눈을 거의 감으면 눈빛 점이 눈꺼풀 틈으로 새지 않게 숨긴다.
  for(const spark of sparks)spark.visible=shut<.6;
 }
 group.updateMatrixWorld(true);
 const bounds=new THREE.Box3();for(const {object} of meshes)bounds.expandByObject(object);
 const size={min:bounds.min.toArray(),max:bounds.max.toArray(),groundY:0,height:bounds.max.y};
 function metrics(){
  let geometryBytes=0,fuzzBytes=0;for(const geometry of ownedGeometry){let bytes=geometry.index?.array.byteLength||0;for(const attribute of Object.values(geometry.attributes))bytes+=attribute.array.byteLength;geometryBytes+=bytes;if(lineGeometries.has(geometry))fuzzBytes+=bytes;}
  const triangles=meshes.reduce((sum,{object})=>sum+Math.floor((object.geometry.index?.count||object.geometry.getAttribute('position').count)/3),0);
  return {id:'noya',label:'노야',actual3D:true,productionAsset:false,contract:'noya-canon-turnaround-v1',revision:2,quality,surface:currentSurface,pose:grounded?'floor-sit':'reference',relativeHeight:1.38,bodyBounds:{...size},proportions:{headWidth:.346,neckWidth:.258,bodyWidth:.474,eyeSpacing:EYE.x*2,eyeDiameter:EYE.r*2,eyeFromGround:SKULL[1]+EYE.y},eyes:{kind:'amber-glass',pupil:'vertical',lid:'half-closed'},mouth:false,nose:false,whiskers:false,fur:{stage:'short velvet nap with a fine fuzz halo',fuzzFibres:fuzzCount,geometryBytes:fuzzBytes,lowAllocation:low},geometryBytes,triangles,lineSegments:fuzzCount*2,disposed};
 }
 function dispose(){if(disposed)return;disposed=true;group.removeFromParent();ownedGeometry.forEach(g=>g.dispose());ownedMaterials.forEach(m=>m.dispose());ownedTextures.forEach(t=>t.dispose());group.clear();}
 currentSurface=['fur','clay','silhouette'].includes(surface)?surface:'fur';applySurface();update(0,{reducedMotion:true});
 return {group,update,setQuality,setSurface,metrics,dispose};
}

/** 앞에서 본 유리 눈 한 장: 금빛 호박색 결, 세로로 선 짙은 갈색 눈동자, 아래쪽에 고인 빛, 얇은 테두리. */
function irisTexture(){
 const size=256,data=new Uint8Array(size*size*4),random=seeded(515),rays=Array.from({length:96},()=>random()),speck=Float32Array.from({length:48*48},()=>random()),colour=new THREE.Color(),deep=new THREE.Color('#241006');
 const stop=[['#a8630f',0],['#c77d16',.30],['#e8a02c',.58],['#dd9021',.72],['#a8620f',.83],['#5c300a',.91],['#241206',.97],['#160a03',1.5]].map(([c,at])=>[new THREE.Color(c),at]);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const a=(x+.5)/size*2-1,b=(y+.5)/size*2-1,i=(y*size+x)*4,d=Math.hypot(a,b);let k=1;while(k<stop.length-1&&stop[k][1]<d)k++;
  const [from,start]=stop[k-1],[to,end]=stop[k];colour.copy(from).lerp(to,clamp((d-start)/(end-start),0,1));
  const turn=(Math.atan2(b,a)/TAU+1)%1*rays.length,f=turn%1,ray=rays[Math.floor(turn)%rays.length]*(1-f)+rays[(Math.floor(turn)+1)%rays.length]*f,grain=speck[Math.floor((y/size)*48)*48+Math.floor((x/size)*48)];
  // 빛은 아래쪽에 고이고, 비스듬한 눈꺼풀 바로 아래는 그늘진다(바깥쪽이 그림의 오른쪽).
  const under=b*Math.cos(EYE.slant)-a*Math.sin(EYE.slant),light=(.74+.62*ease(-.10,-.80,under)-.36*ease(-.22,.16,under))*(1+.40*(ray-.5)*ease(.22,.5,d)+.12*(grain-.5));colour.multiplyScalar(light);
  const tall=.80,v=clamp(b/tall,-1,1),half=.235*Math.pow(1-v*v,.80),edge=ease(half+.030,half-.020,Math.abs(a))*(Math.abs(b)<tall?1:0);colour.lerp(deep,edge*.97);
  for(const [c,value] of [[0,colour.r],[1,colour.g],[2,colour.b]])data[i+c]=clamp(value,0,1)**(1/2.2)*255;data[i+3]=255;
 }
 const texture=new THREE.DataTexture(data,size,size);texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;texture.anisotropy=4;texture.needsUpdate=true;return texture;
}

export default createNoyaHomeAvatar;
