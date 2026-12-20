// 운전석의 두 친구, 노야와 유주. 비율은 정본 3면도(docs/캐릭터/오리지널5종_화보_20261208/기준시트)에서 잰
// WORLD 우리 방 모델(experiences/synk-world-home/home-noya-avatar.mjs · home-yuzu-avatar.mjs)과 같다.
// 이 폴더는 따로 공개되므로 그 모듈을 불러오지 않고, 운전석에 앉은 모양으로 가볍게 다시 빚는다.
// 몸의 단위는 우리 방과 같이 「귀 끝(잎 끝)까지의 키 = 1」이고, 운전석 크기는 rig.scale 하나로 맞춘다.
// 입 · 코 · 수염은 두 친구 모두 없다(정본 금지 항목). 정본 사진은 생김새를 재는 데만 쓴다.
// Geometry faces local +Z. The origin is the seated pelvis, not the feet.
export const DRIVER_FELT_URL = './assets/felt/driver-felt.webp';
export const DRIVER_SPECS = Object.freeze({
  yuzu: Object.freeze({label:'유주',forward:[0,0,1],yarn:0xf7d886,eyes:0x74431f,eyeMaterial:'thread'}),
  noya: Object.freeze({label:'노야',forward:[0,0,1],body:0x1c1c38,iris:0xe8a033,tail:0xf4eee2,eyeMaterial:'glass'})
});
// 앞서 저장된 옛 운전자 이름은 그 자리를 이어받은 친구로 읽는다.
const LEGACY_DRIVERS = Object.freeze({kkamong:'noya',marin:'yuzu',marine:'yuzu'});
/** 운전자 이름을 지금 이름으로 바꾼다. 모르는 이름이면 null. */
export function driverId(value) {
  if(typeof value!=='string')return null;
  if(Object.hasOwn(DRIVER_SPECS,value))return value;
  return Object.hasOwn(LEGACY_DRIVERS,value)?LEGACY_DRIVERS[value]:null;
}

const TAU = Math.PI * 2;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const pulse=(t,start,length)=>t>start&&t<start+length?Math.sin((t-start)/length*Math.PI):0;
function seeded(seed) {
  let n=seed>>>0;
  return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
}
function part(T,parent,geometry,material,name,position=[0,0,0],scale=[1,1,1],rotation=[0,0,0]) {
  const mesh=new T.Mesh(geometry,material);mesh.name=`driver-${name}`;
  mesh.position.set(...position);mesh.scale.set(...scale);mesh.rotation.set(...rotation);
  mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function wool(T,color,texture,extra={}) {
  // 받은 펠트 사진은 높이 그림으로만 쓴다. 그 분홍빛이 친구의 색을 바꾸지 않는다.
  return new T.MeshPhysicalMaterial({color,metalness:0,roughness:.97,
    sheen:.72,sheenColor:new T.Color(color).multiplyScalar(1.1),sheenRoughness:1,
    bumpMap:texture||null,bumpScale:.0045,envMapIntensity:.46,...extra});
}
function fibres(T,parent,material,name,surface,count,seed,length=.016) {
  // 실제로 휜 털 한 올씩을 한 번에 그린다. 얼굴을 카메라로 돌리는 판이나 빛을 받지 않는 재질은 쓰지 않는다.
  const geometry=new T.BufferGeometry(),vertices=[],uv=[],indices=[],steps=3;
  for(let i=0;i<=steps;i++){
    const t=i/steps,width=.0007*(1-t*.88),bend=Math.sin(t*Math.PI)*length*.18;
    vertices.push(-width+t*length*.19,t*length,bend,width+t*length*.19,t*length,bend);
    uv.push(0,t,1,t);
    if(i<steps){const k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  const hairMaterial=material.clone();hairMaterial.side=T.DoubleSide;hairMaterial.bumpMap=null;hairMaterial.vertexColors=false;
  const strands=new T.InstancedMesh(geometry,hairMaterial,count),random=seeded(seed),transform=new T.Object3D(),up=new T.Vector3(0,1,0);
  strands.name=`driver-${name}`;strands.castShadow=false;strands.receiveShadow=true;
  for(let i=0;i<count;i++){
    const {point,normal}=surface(random,i);
    transform.position.copy(point);transform.quaternion.setFromUnitVectors(up,normal);
    transform.rotateY(random()*TAU);transform.scale.setScalar(.55+random()*.60);transform.updateMatrix();
    strands.setMatrixAt(i,transform.matrix);strands.setColorAt(i,new T.Color().setScalar(.88+random()*.22));
  }
  strands.instanceMatrix.needsUpdate=true;strands.computeBoundingBox();strands.computeBoundingSphere();parent.add(strands);return strands;
}
/** 그물의 점 하나를 골라 털이 설 자리(점과 법선)로 쓴다. skip이 참인 자리는 다시 고른다. */
function onSurface(T,geometry,skip=()=>false) {
  const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
  return random=>{
    for(let tries=0;;tries++){
      const i=Math.floor(random()*position.count),point=new T.Vector3().fromBufferAttribute(position,i);
      if(tries<40&&skip(point))continue;
      return {point,normal:new T.Vector3().fromBufferAttribute(normal,i).normalize()};
    }
  };
}

// ── 빚기 ── 부드럽게 이어 붙인 덩어리를 거리 함수로 적고 그물 하나로 뜬다(우리 방 모델과 같은 방식).
const blend=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;};
const carve=(a,b,k)=>-blend(-a,-b,k);
const egg=(x,y,z,a,b,c)=>{const u=x/a,v=y/b,w=z/c,k=Math.hypot(u,v,w),g=Math.hypot(u/a,v/b,w/c);return g<1e-9?-Math.min(a,b,c):k*(k-1)/g;};
function openness(distance,x,y,z,n,reach) {
  let sum=0,weight=0;
  for(let i=1;i<=4;i++){const h=reach*i/4,w=1/i;sum+=w*clamp(distance(x+n[0]*h,y+n[1]*h,z+n[2]*h)/h,0,1);weight+=w;}
  return sum/weight;
}
/** 단면 줄 [높이, …]을 균일 3차 B-스플라인으로 이어 높이 y의 단면을 돌려준다. */
function rowsAt(rows) {
  const controls=[rows[0],rows[0],...rows,rows.at(-1),rows.at(-1)],spans=controls.length-3,width=rows[0].length;
  const at=u=>{
    const s=clamp(u,0,1)*spans,i=Math.min(spans-1,Math.floor(s)),t=s-i,w=[(1-t)**3/6,(3*t**3-6*t*t+4)/6,(-3*t**3+3*t*t+3*t+1)/6,t**3/6],out=[];
    for(let c=0;c<width;c++)out.push(w[0]*controls[i][c]+w[1]*controls[i+1][c]+w[2]*controls[i+2][c]+w[3]*controls[i+3][c]);return out;
  };
  return y=>{let lo=0,hi=1;for(let k=0;k<22;k++){const mid=(lo+hi)/2;if(at(mid)[0]<y)lo=mid;else hi=mid;}const out=at((lo+hi)/2);out[0]=y;return out;};
}
/** 거리 함수의 겉면을 칸마다 점 하나로 뜬다(surface nets). 법선은 skin(나누기 전 덩어리)의 기울기로 구해
 *  두 그물로 나눈 자리의 가장자리도 꺾이지 않는다. uv는 둘레 각도와 높이이고, 뒤 가운데의 이음 자리는 점을 둘로 나눈다. */
function sculpt(T,distance,{min,max,cell,skin=distance,shade=null}) {
  const [nx,ny,nz]=[0,1,2].map(i=>Math.ceil((max[i]-min[i])/cell)+1),field=new Float32Array(nx*ny*nz);
  for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)field[(z*ny+y)*nx+x]=distance(min[0]+x*cell,min[1]+y*cell,min[2]+z*cell);
  const corner=[0,1,nx,nx+1,nx*ny,nx*ny+1,nx*ny+nx,nx*ny+nx+1],edges=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const ids=new Int32Array(nx*ny*nz).fill(-1),points=[];
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    const i=(z*ny+y)*nx+x;let inside=0;for(const c of corner)if(field[i+c]<0)inside++;if(inside===0||inside===8)continue;
    let px=0,py=0,pz=0,count=0;
    for(const [a,b] of edges){const da=field[i+corner[a]],db=field[i+corner[b]];if(da<0===db<0)continue;const t=da/(da-db);px+=(a&1)+((b&1)-(a&1))*t;py+=(a>>1&1)+((b>>1&1)-(a>>1&1))*t;pz+=(a>>2)+((b>>2)-(a>>2))*t;count++;}
    ids[i]=points.length/3;points.push(min[0]+(x+px/count)*cell,min[1]+(y+py/count)*cell,min[2]+(z+pz/count)*cell);
  }
  const total=points.length/3,normals=[],step=cell*.22,g=[0,0,0];
  const slope=(f,x,y,z)=>{const a=f(x+step,y-step,z-step),b=f(x-step,y-step,z+step),c=f(x-step,y+step,z-step),d=f(x+step,y+step,z+step);g[0]=(a-b-c+d)/(4*step);g[1]=(-a-b+c+d)/(4*step);g[2]=(-a+b-c+d)/(4*step);return g[0]*g[0]+g[1]*g[1]+g[2]*g[2];};
  for(let i=0;i<total;i++){
    const k=i*3;
    for(let pass=0;pass<2;pass++){const size=slope(distance,points[k],points[k+1],points[k+2]),move=size>1e-6?clamp(distance(points[k],points[k+1],points[k+2])/size,-cell,cell):0;points[k]-=g[0]*move;points[k+1]-=g[1]*move;points[k+2]-=g[2]*move;}
    const length=Math.sqrt(slope(skin,points[k],points[k+1],points[k+2]));
    if(length>1e-6)normals.push(g[0]/length,g[1]/length,g[2]/length);else normals.push(0,1,0);
  }
  const indices=[],gap=(p,q)=>(points[p*3]-points[q*3])**2+(points[p*3+1]-points[q*3+1])**2+(points[p*3+2]-points[q*3+2])**2;
  const quad=(a,b,c,d,flip)=>{if(a<0||b<0||c<0||d<0)return;if(flip)[b,d]=[d,b];if(gap(a,c)<=gap(b,d))indices.push(a,b,c,a,c,d);else indices.push(b,c,d,b,d,a);};
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    const i=(z*ny+y)*nx+x,here=field[i]<0;
    if(y&&z&&here!==field[i+1]<0)quad(ids[i-nx-nx*ny],ids[i-nx*ny],ids[i],ids[i-nx],!here);
    if(x&&z&&here!==field[i+nx]<0)quad(ids[i-nx*ny-1],ids[i-1],ids[i],ids[i-nx*ny],!here);
    if(x&&y&&here!==field[i+nx*ny]<0)quad(ids[i-1-nx],ids[i-nx],ids[i],ids[i-1],!here);
  }
  // 펠트 결은 둘레를 두 바퀴(텍스처 반복의 정수배)로 감아, 뒤 가운데에서 결이 어긋나지 않는다.
  const uvs=[];for(let i=0;i<total;i++)uvs.push(Math.atan2(points[i*3],points[i*3+2])/Math.PI,points[i*3+1]*1.5);
  const copies=new Map();
  for(let f=0;f<indices.length;f+=3){
    const u=[0,1,2].map(k=>uvs[indices[f+k]*2]);if(Math.max(...u)-Math.min(...u)<1)continue;
    for(let k=0;k<3;k++){
      const i=indices[f+k];if(uvs[i*2]>=0)continue;
      let copy=copies.get(i);
      if(copy===undefined){copy=points.length/3;points.push(points[i*3],points[i*3+1],points[i*3+2]);normals.push(normals[i*3],normals[i*3+1],normals[i*3+2]);uvs.push(uvs[i*2]+2,uvs[i*2+1]);copies.set(i,copy);}
      indices[f+k]=copy;
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);
  if(shade){const colours=[];for(let i=0;i<points.length/3;i++){const c=shade(points[i*3],points[i*3+1],points[i*3+2],[normals[i*3],normals[i*3+1],normals[i*3+2]]);colours.push(c,c,c);}geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));}
  geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
/** 줄과 칸으로 짠 겉면. point(i,j)는 [x,y,z], 첫 칸과 끝 칸은 같은 자리라 그 법선을 하나로 맞춘다. */
function grid(T,rows,columns,point,{uv,colour,keep=null}={}) {
  const positions=[],uvs=[],colours=[],indices=[];
  for(let i=0;i<=rows;i++)for(let j=0;j<=columns;j++){
    positions.push(...point(i,j));if(uv)uvs.push(...uv(i,j));if(colour)colours.push(...colour(i,j));
  }
  const at=(i,j)=>i*(columns+1)+j;
  for(let i=0;i<rows;i++)for(let j=0;j<columns;j++){
    if(keep&&!keep(i,j))continue;
    indices.push(at(i,j),at(i,j+1),at(i+1,j+1),at(i,j),at(i+1,j+1),at(i+1,j));
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  if(uv)geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));if(colour)geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const normal=geometry.getAttribute('normal'),v=new T.Vector3(),w=new T.Vector3();
  for(let i=0;i<=rows;i++){
    v.fromBufferAttribute(normal,at(i,0)).add(w.fromBufferAttribute(normal,at(i,columns)));
    if(v.lengthSq()<1e-12)v.set(0,i<rows/2?-1:1,0);v.normalize();normal.setXYZ(at(i,0),v.x,v.y,v.z);normal.setXYZ(at(i,columns),v.x,v.y,v.z);
  }
  // 닿는 면이 모두 넓이 0인 점(끝이 모인 꼭지)은 위아래 방향으로 둔다.
  for(let k=0;k<normal.count;k++){v.fromBufferAttribute(normal,k);if(v.lengthSq()<.5){v.set(0,positions[k*3+1]>.5?1:-1,0);normal.setXYZ(k,v.x,v.y,v.z);}}
  geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
/** 곡선을 따라 굵기가 바뀌는 관. closeEnd면 끝을 둥글게 오므린다. from · to는 곡선 위의 구간이다. */
function pathTube(T,curve,{from=0,to=1,radius,segments,radial,closeEnd=false,closeStart=false,close=.12}) {
  const points=[];for(let i=0;i<=24;i++)points.push(curve.getPointAt(from+(to-from)*i/24));
  const piece=new T.CatmullRomCurve3(points,false,'centripetal'),geometry=new T.TubeGeometry(piece,segments,1,radial,false),position=geometry.getAttribute('position');
  for(let s=0;s<=segments;s++){
    const t=s/segments,centre=piece.getPointAt(t),r=Math.max(.0015,radius(from+(to-from)*t)*(closeEnd?Math.sqrt(Math.min(1,(1-t)/close)):1)*(closeStart?Math.sqrt(Math.min(1,t/close)):1));
    for(let j=0;j<=radial;j++){const i=s*(radial+1)+j;position.setXYZ(i,centre.x+(position.getX(i)-centre.x)*r,centre.y+(position.getY(i)-centre.y)*r,centre.z+(position.getZ(i)-centre.z)*r);}
  }
  geometry.computeVertexNormals();return geometry;
}

// ── 노야 ── 밤빛 남보라 벨벳의 날씬한 앉은 고양이. 두 뾰족귀, 반쯤 감긴 호박색 유리 눈, 크림색 꼬리 끝.
// 몸 단면 [높이, 반폭, 앞 깊이, 뒤 깊이, 가로 중심]과 머리 · 귀 · 눈은 우리 방 노야와 같은 값이다.
const NOYA={
  body:[[-.02,.180,.180,.184,0],[.03,.201,.200,.204,0],[.07,.215,.214,.217,0],[.13,.228,.228,.231,0],[.20,.237,.237,.240,0],[.265,.236,.236,.241,0],[.325,.222,.221,.230,0],[.373,.203,.199,.212,0],[.41,.186,.180,.197,0],[.446,.168,.158,.178,0],[.50,.147,.131,.158,0],[.55,.135,.115,.146,0],[.585,.130,.108,.140,-.003],[.62,.128,.107,.136,-.009],[.66,.124,.106,.130,-.018],[.72,.112,.096,.114,-.026]],
  top:.70,seam:.590,neck:[0,.62,-.012],tilt:[.045,-.13,.220],skull:[-.014,.751,.036],
  eye:{x:.0885,y:-.034,z:.099,r:.052,slant:.27,edge:.0085},
  ear:{base:[.096,.082],tip:[.145,.214],across:[-.7595,.650],half:.071,thick:.056,yaw:.58,z:-.010},
  // 운전석에서는 꼬리를 앞발에 두르지 않고 엉덩이 뒤에서 등받이 너머로 세운다(게임용 자세). 크림색 끝이 추적 카메라에 보인다.
  tail:[[.02,.10,-.15],[.11,.13,-.24],[.20,.21,-.32],[.27,.34,-.38],[.30,.48,-.40],[.28,.59,-.37],[.22,.65,-.32],[.16,.64,-.28]],
  tailRadius:.040,cream:.76,scale:1.0,lift:.05
};
function noyaField(T) {
  const N=NOYA,section=rowsAt(N.body),steps=120,table=new Float32Array((steps+1)*5);
  for(let i=0;i<=steps;i++){const y=i/steps*N.top,p=section(y),q=section(Math.min(N.top,y+.004));table.set([p[1],p[2],p[3],1/Math.hypot(1,(q[1]-p[1])/.004),p[4]],i*5);}
  const turn=new T.Matrix4().makeRotationFromEuler(new T.Euler(...N.tilt)).transpose().elements,[nx,ny,nz]=N.neck,[sx,sy,sz]=N.skull,E=N.eye,A=N.ear;
  const body=(x,y,z)=>{
    const t=clamp(y/N.top,0,1)*steps,i=Math.min(steps-1,Math.floor(t)),f=t-i,k=i*5,w=table[k]+(table[k+5]-table[k])*f,o=z>=0?1:2,d=table[k+o]+(table[k+5+o]-table[k+o])*f,u=(x-table[k+4])/w,v=z/d,l=Math.hypot(u,v),g=Math.hypot(u/w,v/d);
    return carve(carve((g<1e-6?-Math.min(w,d):l*(l-1)/g)*table[k+3],-y,.040),y-N.top,.06);
  };
  const ec=Math.cos(A.yaw),es=Math.sin(A.yaw),[ux,uy]=A.across,ax=(A.tip[0]-A.base[0])/ec,ay=A.tip[1]-A.base[1],det=ax*uy-ux*ay,axis=Math.hypot(ax,ay),sl=Math.sin(E.slant),cl=Math.cos(E.slant);
  const flat=(u,p,c,e)=>{const i=u/c,j=p/e,l=Math.hypot(i,j),g=Math.hypot(i/c,j/e);return g<1e-6?-Math.min(c,e):l*(l-1)/g;};
  const ear=(x,y,z)=>{
    const q=x-A.base[0],r=z-A.z,h=q*ec-r*es,v=y-A.base[1],a=(h*uy-ux*v)/det,b=(ax*v-ay*h)/det,n=q*es+r*ec-.020*a;
    if(a<-1.2||a>2)return .08;
    // 밑은 넓고 끝은 둥근 삼각 귀. 앞쪽은 속이 오목하다.
    const s=clamp(a,0,1),w=A.half*Math.pow(1-s,.74)+.0120,t=A.thick*Math.pow(1-s,.74)+.0105;
    let d=carve(carve(flat(b,n,w,t)*.82,(a-1)*axis,.006),(-.22-a)*axis,.03);
    d=blend(d,Math.hypot(h-ax,v-ay,q*es+r*ec-.020)-.0125,.010);
    const cup=carve(carve(flat(b,n-t*1.14,w*.64,t*1.40)*.8,(a-.74)*axis,.045),(.02-a)*axis,.03);return carve(d,-cup,.012);
  };
  const head=(x0,y0,z0)=>{
    const px=x0-nx,py=y0-ny,pz=z0-nz,x=turn[0]*px+turn[4]*py+turn[8]*pz+nx-sx,y=turn[1]*px+turn[5]*py+turn[9]*pz+ny-sy,z=turn[2]*px+turn[6]*py+turn[10]*pz+nz-sz,side=Math.abs(x);
    let d=egg(side,y,z,.173,.146,.165);if(d>.16)return d-.06;
    d=blend(d,egg(side,y+.068,z-.058,.116,.074,.098),.040);d=blend(d,egg(side,y+.059,z-.124,.047,.035,.060),.040);
    const ex=side-E.x,ey=y-E.y,ez=z-E.z,ball=Math.hypot(ex,ey,ez);
    if(ball<.15){
      // 눈 앞을 얕게 파고, 두툼한 윗눈꺼풀을 얹고, 유리구슬이 앉을 자리를 비운다.
      d=carve(d,-egg(ex,ey-.011,ez-.054,.063,.052,.060),.027);
      const lid=carve(egg(ex,ey-.001,ez,.0700,.0630,.0655),E.edge-(ey*cl-ex*sl),.0065);
      d=blend(d,lid,.012);d=carve(d,.0525-ball,.0030);
    }
    return blend(d,ear(side,y,z),.016);
  };
  return {body,head,all:(x,y,z)=>blend(body(x,y,z),head(x,y,z),.034)};
}
function addNoya(T,rig,texture) {
  const N=NOYA,S=DRIVER_SPECS.noya,field=noyaField(T),seat=new T.Group();seat.name='driver-noya-seat';seat.position.y=-N.lift;rig.add(seat);
  // 짧은 벨벳은 윤기가 넓고 부드럽게 퍼진다. 반짝이는 점 같은 반사는 없다.
  const velvet={roughness:1,sheen:.6,sheenRoughness:.85,sheenColor:new T.Color(0x5d5f86),specularIntensity:.25};
  const coat=wool(T,S.body,texture,{...velvet,vertexColors:true,envMapIntensity:.55});
  const plain=wool(T,S.body,null,{sheen:.3,sheenRoughness:.85,sheenColor:new T.Color(0x4a4c70),specularIntensity:.2});
  const curve=new T.CatmullRomCurve3(N.tail.map(p=>new T.Vector3(...p)),false,'centripetal');
  const around=(x,y,z)=>Math.min(field.all(x,y,z),y+.004);
  // 목 아래와 귀 사이처럼 막힌 자리는 어둡고, 트인 자리는 밝다.
  const shade=(x,y,z,n)=>(.40+.60*openness(around,x,y,z,n,.10))*(.95+.05*Math.sin(x*91+y*57+z*73));
  // 몸과 머리를 한 덩어리로 빚어 목의 곧은 자리에서 나눈다. 고개를 조금 돌려도 이음새가 벌어지지 않는다.
  const bodyGeometry=sculpt(T,(x,y,z)=>Math.max(field.all(x,y,z)+.003*ease(N.seam-.012,N.seam+.006,y),y-N.seam-.014),{min:[-.262,-.012,-.262],max:[.262,N.seam+.03,.262],cell:.021,skin:field.all,shade});
  const body=part(T,seat,bodyGeometry,coat,'noya-velvet-body');
  const head=new T.Group();head.name='driver-noya-head';head.position.set(...N.neck);seat.add(head);
  const headGeometry=sculpt(T,(x,y,z)=>Math.max(field.all(x,y,z),N.seam-.010-y),{min:[-.300,N.seam-.03,-.172],max:[.212,1.03,.252],cell:.0118,skin:field.all,shade});
  headGeometry.translate(-N.neck[0],-N.neck[1],-N.neck[2]);part(T,head,headGeometry,coat,'noya-head');
  // 호박색 유리 눈: 속에서 은은하게 빛나는 구슬에 세로로 선 눈동자와 눈빛 점 하나. 위 절반은 빚어 둔 눈꺼풀이 덮는다.
  const face=new T.Group();face.name='driver-noya-face';face.rotation.set(...N.tilt);head.add(face);
  const amber=new T.MeshPhysicalMaterial({color:S.iris,emissive:S.iris,emissiveIntensity:.30,metalness:0,roughness:.12,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:.9});
  const slit=new T.MeshPhysicalMaterial({color:0x1a0c04,metalness:0,roughness:.10,clearcoat:1,clearcoatRoughness:.05});
  const glint=new T.MeshStandardMaterial({color:0xfff4dc,emissive:0xfff4dc,emissiveIntensity:.9,roughness:.3,metalness:0});
  const eyes=[],E=N.eye;
  for(const side of [-1,1]){
    const eye=new T.Group();eye.name=`driver-noya-eye-${side}`;eye.position.set(side*E.x+N.skull[0]-N.neck[0],E.y+N.skull[1]-N.neck[1],E.z+N.skull[2]-N.neck[2]);face.add(eye);
    // 성근 그물에서도 빚은 눈꺼풀이 구슬 위쪽을 덮도록, 구슬은 조금 작게 조금 안쪽에 둔다.
    const r=E.r*.95,ball=new T.Group();ball.name='driver-noya-eyeball';ball.position.z=-.002;eye.add(ball);
    ellipsoid(T,ball,amber,'noya-amber-glass',[0,0,0],[r,r,r],28,20);
    ellipsoid(T,ball,slit,'noya-pupil',[side*.004,-.006,r-.0035],[.0082,.031,.0045],16,12).rotation.z=-side*.10;
    ellipsoid(T,ball,glint,'noya-eye-glint',[-.016,-.014,r-.0012],[.0042,.0034,.0016],10,8);
    eye.userData.baseScaleY=1;eyes.push(eye);
  }
  // 꼬리: 남보라 몸통 쪽과 크림색 끝. 끝은 마디를 축으로 느긋하게 까딱인다.
  const radius=t=>N.tailRadius*(1+.22*ease(N.cream-.04,N.cream+.12,t)-.05*ease(.15,0,t));
  // 남보라 쪽 끝은 크림색 끝 속에서 오므려, 맞닿는 자리에 남보라가 비치지 않는다.
  part(T,seat,pathTube(T,curve,{to:N.cream+.02,radius,segments:44,radial:10,closeEnd:true,close:.05}),wool(T,S.body,texture,velvet),'noya-tail');
  const hinge=curve.getPointAt(N.cream-.02),tip=new T.Group();tip.name='driver-noya-tail-tip';tip.position.copy(hinge);seat.add(tip);
  tip.userData.axis=new T.Vector3().crossVectors(curve.getTangentAt(N.cream-.02),new T.Vector3(0,1,0)).normalize();
  const tipGeometry=pathTube(T,curve,{from:N.cream-.03,radius:t=>radius(t)*1.05,segments:26,radial:10,closeEnd:true,close:.28});tipGeometry.translate(-hinge.x,-hinge.y,-hinge.z);
  const cream=wool(T,S.tail,texture,{sheen:.6,sheenColor:new T.Color(0xd8cdb8)}),creamTip=part(T,tip,tipGeometry,cream,'noya-cream-tail-tip');
  // 짧은 벨벳 솜털. 눈 위에는 세우지 않는다. 크림색 끝은 털이 조금 더 길다.
  const eyeAt=[-1,1].map(side=>new T.Vector3(side*E.x+N.skull[0]-N.neck[0],E.y+N.skull[1]-N.neck[1],E.z+N.skull[2]-N.neck[2]).applyEuler(face.rotation));
  fibres(T,seat,plain,'noya-body-fibres',onSurface(T,bodyGeometry,p=>p.y<.03),420,913,.0045);
  fibres(T,head,plain,'noya-head-fibres',onSurface(T,headGeometry,p=>eyeAt.some(e=>p.distanceTo(e)<.088)),240,517,.0040);
  fibres(T,tip,wool(T,S.tail,null,{sheen:.5}),'noya-tail-tuft',onSurface(T,creamTip.geometry),160,131,.011);
  rig.scale.setScalar(N.scale);
  return {head,eyes,arms:[],tail:tip,torso:body};
}

// ── 유주 ── 초록 잎이 달린 동그란 유자 모양 니트 후드. 연한 레몬빛 골지 원피스, 크림색 니트 얼굴, 갈색 실로 수놓은 웃는 반달눈.
// 단면 [높이, 반폭, 앞 깊이, 뒤 깊이]는 우리 방 유주와 같은 값이다.
const YUZU={
  dress:[[0,0,0,0],[.004,.216,.196,.196],[.020,.246,.222,.222],[.055,.252,.228,.228],[.100,.244,.221,.221],[.150,.226,.205,.205],[.200,.203,.185,.185],[.240,.181,.166,.166],[.275,.158,.146,.146],[.310,.128,.120,.120],[.336,.0001,.0001,.0001]],
  ball:[[.262,0,0,0],[.268,.1072,.0897,.1092],[.290,.1716,.1462,.1658],[.330,.234,.1999,.2203],[.385,.2828,.2398,.2613],[.450,.3091,.2613,.2828],[.530,.3179,.2652,.2905],[.605,.3081,.2555,.2828],[.675,.2798,.232,.2574],[.735,.2311,.193,.2145],[.780,.1677,.1423,.158],[.806,.1014,.0877,.0955],[.815,0,0,0]],
  // 얼굴 구멍(테두리 단의 가운데 줄)과 그 안에서 앞으로 살짝 부푼 크림색 얼굴, 반달눈.
  face:{y:.446,a:.206,b:.168,bulge:.050,rim:.024},
  eye:{x:.103,y:.440,width:.060,bow:.046,thick:.0090,sag:.0071},
  // 운전석의 유주는 얼굴이 앞유리 윗테 위로 보이도록 원피스를 raise만큼 길게 앉힌다.
  raise:.245,neck:[0,.292,0],ribs:{dress:30,ball:38,sleeve:9},row:.0235,scale:.86,
  // 소매는 어깨에서 나와 운전대에 닿는다. 끝은 손 없이 둥글게 막혀 있다(운전석 좌표).
  hands:[.145,.228,.258]
};
const rib=t=>{const c=-Math.cos(TAU*t);return 2*Math.pow((c+1)/2,.60)-1;};
const knitTextures=new WeakMap();
/** 겉뜨기 코(V) 한 줄의 높이 그림. 가로 한 칸이 골지 한 줄, 세로 한 칸이 한 단이다. */
function knitTexture(T) {
  if(knitTextures.has(T))return knitTextures.get(T);
  const size=32,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(y+.5)/size;let h=0;
    for(const side of [-1,1]){const c=.5+side*(.07+.17*v),across=(u-c)/.15;h=Math.max(h,Math.exp(-across*across*1.8)*Math.pow(Math.sin(Math.PI*v),.55));}
    const value=Math.round(255*(.12+.88*h)),i=(y*size+x)*4;data[i]=data[i+1]=data[i+2]=value;data[i+3]=255;
  }
  const texture=new T.DataTexture(data,size,size);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;
  knitTextures.set(T,texture);return texture;
}
function addYuzu(T,rig) {
  const Y=YUZU,F=Y.face,S=DRIVER_SPECS.yuzu,seat=new T.Group();seat.name='driver-yuzu-seat';rig.add(seat);
  const knit=knitTexture(T),ridge=[1,1,1],valley=[.94,.78,.52];
  const yarnOf=(color,sheen,extra={})=>new T.MeshPhysicalMaterial({color,metalness:0,roughness:.96,sheen:.5,sheenColor:new T.Color(sheen),sheenRoughness:.7,bumpMap:knit,bumpScale:2.0,vertexColors:true,envMapIntensity:.5,...extra});
  const yarn=yarnOf(S.yarn,0xfff0c0),cream=yarnOf(0xf8e8d2,0xfff6ea,{bumpScale:1.0}),green=yarnOf(0x86b440,0xd6eaa6,{bumpScale:1.4,side:T.DoubleSide});
  const plain=new T.MeshPhysicalMaterial({color:0xf3dc9c,metalness:0,roughness:.96,sheen:.4,sheenColor:new T.Color(0xfff0c0)});
  const knitColour=(t,depth=1)=>{const k=(rib(t)+1)/2;return ridge.map((v,c)=>(valley[c]+(v-valley[c])*k)*depth);};
  // 원피스: 아래가 도톰한 종 모양. 세로 골지가 실제로 솟고 들어간다.
  const top=.336,dressAt=rowsAt(Y.dress),columns=Y.ribs.dress*4,rows=22,tall=(top+Y.raise)/top;
  const dressPoint=(i,j)=>{
    const y=top*Math.pow(i/rows,.95),[,w,f,b]=dressAt(y),theta=j/columns*TAU,k=1+.036*rib(theta/TAU*Y.ribs.dress)*ease(.004,.03,y)*ease(top,.29,y),c=Math.cos(theta);
    // 운전석에서는 등받이에 기대어 앉으므로 원피스 아래쪽의 뒤를 납작하게 눌러 등받이를 뚫지 않게 한다.
    const lean=c>=0?1:.60+.40*ease(.08,.30,y);
    return [w*Math.sin(theta)*k,y*tall,(c>=0?f:b*lean)*c*k];
  };
  const dressGeometry=grid(T,rows,columns,dressPoint,{uv:(i,j)=>[j/columns*Y.ribs.dress,dressPoint(i,j)[1]/Y.row],colour:(i,j)=>{const y=dressPoint(i,j)[1]/tall;return knitColour(j/columns*Y.ribs.dress,(.80+.20*ease(.0,.08,y))*(1-.30*ease(.22,.29,y)));}});
  const dress=part(T,seat,dressGeometry,yarn,'yuzu-knit-dress');
  // 유자 후드: 세로 골이 꼭지로 모이고, 앞은 얼굴 구멍을 따라 납작하게 눌린다.
  const head=new T.Group();head.name='driver-yuzu-head';head.position.set(Y.neck[0],Y.neck[1]+Y.raise,Y.neck[2]);seat.add(head);
  const toHead=g=>{g.translate(-Y.neck[0],-Y.neck[1],-Y.neck[2]);g.computeBoundingBox();g.computeBoundingSphere();return g;};
  const rimZ=(x,y)=>.204+.11*(y-F.y)-.80*x*x,faceZ=(x,y)=>rimZ(x,y)-.010+F.bulge*(1-Math.min(1,(x/F.a)**2+((y-F.y)/F.b)**2));
  const ballAt=rowsAt(Y.ball),ballColumns=Y.ribs.ball*4,ballRows=30,low=Y.ball[0][0],high=Y.ball.at(-1)[0];
  const ballPoint=(i,j)=>{
    const t=(1-Math.cos(Math.PI*i/ballRows))/2;let y=low+(high-low)*t;const [,w,f,b]=ballAt(y),theta=j/ballColumns*TAU,c=Math.cos(theta),k=1+.026*rib(theta/TAU*Y.ribs.ball)*ease(low,low+.05,y)*ease(high,high-.05,y);
    const x=w*Math.sin(theta)*k;let z=(c>=0?f:b)*c*k;
    y-=.020*ease(.085,0,Math.hypot(x,z))*ease(.72,.80,y);
    if(z>0){const away=Math.hypot(x/F.a,(y-F.y)/F.b);if(away<1.62){const goal=rimZ(x,y);z=away<1?goal-.030*ease(1,.82,away):z+(goal-z)*ease(1.62,1.02,away)*ease(0,.13,z);}}
    return [x,y,z];
  };
  const ballGeometry=grid(T,ballRows,ballColumns,ballPoint,{uv:(i,j)=>[j/ballColumns*Y.ribs.ball,i/ballRows*.80/Y.row],colour:(i,j)=>{const [x,y,z]=ballPoint(i,j);return knitColour(j/ballColumns*Y.ribs.ball,(1-.34*ease(.33,.27,y))*(1-.35*ease(.06,.02,Math.hypot(x,z))*ease(.72,.79,y)));}});
  part(T,head,toHead(ballGeometry),yarn,'yuzu-knit-hood');
  // 얼굴: 크림색 겉뜨기 한 장. 입과 코는 만들지 않는다.
  const facePoint=(i,j)=>{const r=i/9,a=j/44*TAU,x=F.a*Math.sin(a)*r,y=F.y+F.b*Math.cos(a)*r;return [x,y,faceZ(x,y)];};
  const faceGeometry=grid(T,9,44,facePoint,{uv:(i,j)=>{const [x,y]=facePoint(i,j);return [x/.0135,y/.0118];},colour:i=>{const v=1-.22*ease(.80,1,i/9);return [v,v*.97,v*.92];}});
  part(T,head,toHead(faceGeometry),cream,'yuzu-knit-face');
  // 얼굴 둘레를 감는 크림색 꼰 단.
  const loop=[];for(let i=0;i<48;i++){const a=i/48*TAU,x=F.a*Math.sin(a),y=F.y+F.b*Math.cos(a);loop.push(new T.Vector3(x,y,rimZ(x,y)+.006).sub(new T.Vector3(...Y.neck)));}
  const rimGeometry=new T.TubeGeometry(new T.CatmullRomCurve3(loop,true,'centripetal'),120,F.rim,9,true),rimUv=rimGeometry.getAttribute('uv'),rimColours=[];
  for(let i=0;i<rimUv.count;i++){const along=rimUv.getX(i),around=rimUv.getY(i),v=.90+.10*Math.sin(TAU*(along*44+around*2));rimColours.push(v,v*.98,v*.94);rimUv.setXY(i,around*2,along*44);}
  rimGeometry.setAttribute('color',new T.Float32BufferAttribute(rimColours,3));
  part(T,head,rimGeometry,cream,'yuzu-hood-rim');
  // 꼭지와 잎: 초록 실로 뜬 짧은 꼭지와 오른쪽 위로 뻗은 잎 한 장.
  const tint=(geometry,at)=>{const list=[],position=geometry.getAttribute('position');for(let i=0;i<position.count;i++){const v=at(i);list.push(v,v,v);}geometry.setAttribute('color',new T.Float32BufferAttribute(list,3));return geometry;};
  const stemCurve=new T.CatmullRomCurve3([[0,.772,0],[-.002,.835,0],[.001,.890,0],[.006,.936,0]].map(v=>new T.Vector3(...v).sub(new T.Vector3(...Y.neck))),false,'centripetal');
  const stem=pathTube(T,stemCurve,{radius:()=>.029,segments:14,radial:14,closeEnd:true,close:.20}),stemUv=stem.getAttribute('uv');
  for(let i=0;i<stemUv.count;i++)stemUv.setXY(i,(i%15)/2,Math.floor(i/15)/14*8);
  part(T,head,tint(stem,i=>.72+.28*ease(0,.4,Math.floor(i/15)/14)),green,'yuzu-leaf-stem');
  const root=new T.Vector3(.026,.896-Y.neck[1],.004),way=new T.Vector3(.955,.235,.185).normalize(),facing=new T.Vector3(-.10,-.22,1).normalize(),up=new T.Vector3().crossVectors(facing,way).normalize();facing.crossVectors(way,up).normalize();
  const leafRows=24,leafColumns=20,leafPoint=(i,j)=>{
    // i는 잎자루에서 끝으로, j는 단면을 한 바퀴 돈다. 가운데 맥이 솟고 코는 맥에서 가장자리로 비스듬히 흐른다.
    const u=i/leafRows,a=j/leafColumns*TAU,q=Math.abs(Math.cos(a)),wide=.073*Math.pow(Math.max(0,Math.sin(Math.PI*Math.pow(u,.92))),.72)+.006*(1-u),edge=ease(.78,.94,q);
    const thick=(.0085+.0040*edge)*Math.sqrt(Math.max(0,1-Math.pow(q,6)))+.0030*Math.sin(TAU*(u*8-q*2))*(1-edge)*ease(.06,.16,q)+.0070*ease(.16,0,q);
    const p=root.clone().addScaledVector(way,u*.232).addScaledVector(up,Math.cos(a)*wide+.008*Math.sin(u*Math.PI)-.010*u*u).addScaledVector(facing,Math.sign(Math.sin(a))*thick*Math.min(1,Math.abs(Math.sin(a))*3)-.018*(1-q*q)*Math.sin(u*Math.PI));
    return p.toArray();
  };
  const leafGeometry=grid(T,leafRows,leafColumns,leafPoint,{uv:(i,j)=>[j/leafColumns*8,i/leafRows*12],colour:(i,j)=>{const q=Math.abs(Math.cos(j/leafColumns*TAU)),v=.70+.30*Math.max(.5+.5*Math.sin(TAU*(i/leafRows*8-q*2)),ease(.78,.94,q),ease(.16,.02,q));return [v,v,v*.9];}});
  const leaf=part(T,head,leafGeometry,green,'yuzu-leaf');leaf.userData.side=1;
  // 반달눈: 갈색 실로 수놓은 웃는 눈. 빛나지 않고 얼굴 면을 따라 휜다.
  const thread=new T.MeshStandardMaterial({color:S.eyes,roughness:.9,metalness:0,envMapIntensity:.3}),E=Y.eye,eyes=[];
  for(const side of [-1,1]){
    const x=side*E.x,arc=new T.CatmullRomCurve3(Array.from({length:11},(_,i)=>{const v=i/10*2-1;return new T.Vector3(v*E.width,E.bow*(1-v*v)-E.bow*.5,-E.sag*v*v);}));
    const crescent=part(T,head,pathTube(T,arc,{radius:()=>E.thick,segments:20,radial:6,closeEnd:true,closeStart:true,close:.12}),thread,`yuzu-crescent-eye-${side}`,[x-Y.neck[0],E.y-Y.neck[1],faceZ(x,E.y)+.007-Y.neck[2]]);
    crescent.rotation.y=Math.atan((1.6+2*F.bulge/F.a**2)*x);crescent.userData.baseScaleY=1;eyes.push(crescent);
  }
  // 소매: 어깨에서 나와 운전대를 잡는 둥근 소매. 골지 아홉 줄이 소매를 따라 돈다.
  const arms=[],hands=Y.hands.map(v=>v/Y.scale),sections=24;
  for(const side of [-1,1]){
    const shoulder=new T.Vector3(side*.128,.262+Y.raise,.055),arm=new T.Group();arm.name=`driver-yuzu-arm-${side}`;arm.position.copy(shoulder);seat.add(arm);arms.push(arm);
    const path=new T.CatmullRomCurve3([[0,0,0],[side*.062,-.046,.070],[side*.074,-.092,.150],[side*hands[0]-shoulder.x,hands[1]-shoulder.y,hands[2]-shoulder.z]].map(p=>new T.Vector3(...p)),false,'centripetal');
    const sleeve=pathTube(T,path,{radius:t=>.047+.007*ease(.1,.7,t),segments:sections,radial:Y.ribs.sleeve*4,closeEnd:true,close:.22}),uv=sleeve.getAttribute('uv'),position=sleeve.getAttribute('position'),length=path.getLength();
    // 골지가 소매 둘레에서 실제로 솟는다(관의 둘레 칸 네 개가 골지 한 줄).
    const ring=Y.ribs.sleeve*4+1,centre=new T.Vector3(),p=new T.Vector3(),colours=[];
    for(let i=0;i<position.count;i++){
      const n=Math.floor(i/ring),j=i%ring,t=n/sections;
      if(j===0){centre.set(0,0,0);for(let k=0;k<ring-1;k++)centre.add(p.fromBufferAttribute(position,n*ring+k));centre.divideScalar(ring-1);}
      p.fromBufferAttribute(position,i).sub(centre).multiplyScalar(1+.05*rib(j/4)*ease(1,.9,t));position.setXYZ(i,centre.x+p.x,centre.y+p.y,centre.z+p.z);
      uv.setXY(i,j/4,t*length/Y.row);colours.push(...knitColour(j/4));
    }
    sleeve.setAttribute('color',new T.Float32BufferAttribute(colours,3));sleeve.computeVertexNormals();
    part(T,arm,sleeve,yarn,`yuzu-knit-sleeve-${side}`);
  }
  // 실 보풀: 원피스와 후드 겉에 짧게 선다. 얼굴 위에는 세우지 않는다.
  fibres(T,seat,plain,'yuzu-dress-fibres',onSurface(T,dressGeometry,p=>p.y<.02||p.y>.42),240,709,.012);
  fibres(T,head,plain,'yuzu-hood-fibres',onSurface(T,ballGeometry,p=>p.y<.02||p.z>0&&Math.hypot(p.x/(F.a+F.rim*1.4),(p.y+Y.neck[1]-F.y)/(F.b+F.rim*1.4))<1),400,307,.012);
  rig.scale.setScalar(Y.scale);
  return {head,eyes,arms,torso:dress};
}
function ellipsoid(T,parent,material,name,position,scale,segments=24,rings=14) {
  return part(T,parent,new T.SphereGeometry(1,segments,rings),material,name,position,scale);
}

/** Build a driver with genuinely three-dimensional, shadow-casting surfaces.
 *  feltTexture is caller-owned; load DRIVER_FELT_URL once as a repeatable
 *  non-colour texture and pass it to every driver. No network fetch occurs here.
 *  옛 이름(kkamong · marin · marine)은 노야와 유주로 읽는다.
 */
export function buildDriver(THREE,id='yuzu',{feltTexture=null}={}) {
  const key=driverId(id);
  if(!key)throw new RangeError(`Unknown driver: ${id}`);
  const driver=new THREE.Group();driver.name=`driver-${key}`;
  const rig=new THREE.Group();rig.name='driver-seated-rig';driver.add(rig);
  const pose=key==='yuzu'?addYuzu(THREE,rig):addNoya(THREE,rig,feltTexture);
  driver.userData.driverId=key;driver.userData.forward=[0,0,1];driver.userData.seatOrigin='pelvis';driver.userData.pose={rig,...pose};
  driver.userData.feltTextureUrl=DRIVER_FELT_URL;driver.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(driver),size=bounds.getSize(new THREE.Vector3());
  let triangles=0,drawCalls=0;
  driver.traverse(p=>{if(p.isMesh){triangles+=(p.geometry.index?p.geometry.index.count:p.geometry.attributes.position.count)/3*(p.isInstancedMesh?p.count:1);drawCalls++;}});
  driver.userData.modelStats={triangles,drawCalls,width:size.x,height:size.y,depth:size.z};
  return driver;
}

/** Steering lean stays forward. There is no camera-facing lookAt or billboard.
 *  Idle drivers are still, and reduced motion keeps the resting pose intact.
 *  달리는 동안에만 노야가 크림색 꼬리 끝을 느긋하게 두 번 까딱인다.
 */
export function updateDriverPose(driver,{steer=0,mood='base',time=0,speed=0,motion=true}={}) {
  const pose=driver?.userData?.pose;if(!pose)return;
  const turn=Math.max(-1,Math.min(1,Number.isFinite(steer)?steer:0)),clock=Number.isFinite(time)?time:0;
  const moving=speed>1,cheer=mood==='cheer',live=motion&&moving;
  pose.rig.rotation.z=live?-turn*.055:0;
  pose.head.rotation.y=live?turn*.045:0;
  pose.head.rotation.x=live?(cheer?-.025:.013)*Math.sin(clock*3):0;
  for(const arm of pose.arms)arm.rotation.z=live?-turn*.02:0;
  for(const eye of pose.eyes)eye.scale.y=eye.userData.baseScaleY*(mood==='focus'?.94:cheer?1.035:1);
  if(pose.tail){const beat=((clock%5.6)+5.6)%5.6;pose.tail.quaternion.setFromAxisAngle(pose.tail.userData.axis,live?.16*(pulse(beat,0,.55)+.7*pulse(beat,.75,.55)):0);}
}
