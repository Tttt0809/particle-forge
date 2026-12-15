'use strict';
(()=>{
// 近景只使用一个固定尺寸的岸石遮蔽图。岩块、草丛、花茎各共用一份网格。
const AO=2048, TILE=8, RANGE=58, NEAR=21, MAX_ROCKS=4800, MAX_GRASS=18000;
const tau=Math.PI*2, sat=x=>Math.max(0,Math.min(1,x));
function random(seed){
  let k=seed|0;
  return ()=>{k=(Math.imul(1664525,k)+1013904223)>>>0;return k/4294967296};
}
// 和 TerrainGPU 的细网格使用同一条对角线。返回落点的精确高度、坡面的两个偏导数。
function ground(t,x,z,out){
  const u=(x+t.size*.5)/t.step,v=(z+t.size*.5)/t.step,n=t.n;
  const i=Math.floor(u),j=Math.floor(v),k=i+j*n,h=t.heights;
  const a=u-i,b=v-j;
  if(a+b<1){
    out.dx=(h[k+1]-h[k])/t.step;out.dz=(h[k+n]-h[k])/t.step;
    out.y=h[k]+(a*out.dx+b*out.dz)*t.step;
  }else{
    out.dx=(h[k+n+1]-h[k+n])/t.step;out.dz=(h[k+n+1]-h[k+1])/t.step;
    out.y=h[k+n+1]+((a-1)*out.dx+(b-1)*out.dz)*t.step;
  }
}
function stoneMesh(){
  const v=[],idx=[],r=random(946);
  // 偏心的风化棱面，上部磨圆，底部埋入山坡。
  for(const [y,w,offset] of [[-.91,.54,0],[-.29,.98,.17],[.37,.91,-.02],[.79,.58,.23]]){
    for(let i=0;i<9;i++){
      const a=tau*(i+offset+.24*r())/9,k=w*(.86+.26*r());
      v.push(Math.cos(a)*k,y+.24*(r()-.5),Math.sin(a)*k,0);
      const a0=v.length/4-1,b0=a0+(i===8?-8:1);
      if(a0>=9)idx.push(a0,b0,b0-9,b0-9,a0-9,a0);
      if(a0>=27)idx.push(36,b0,a0);
      if(a0<9)idx.push(37,a0,b0);
    }
  }
  v.push(-.14,.93,.03,0,.03,-.99,.1,0);
  return [v,idx];
}
function meadowMesh(bloom){
  const v=[],idx=[],r=random(207);
  // 刀形叶在中部弯折，每片叶子有自己的朝向、色调与弧度。
  for(let i=0;i<(bloom?1:9);i++){
    const angle=i*2.4+r()*.6,c=Math.cos(angle),s=Math.sin(angle);
    const h=bloom?1:.55+.48*r(),width=bloom?.012:.018+.021*r();
    const start=bloom?0:.26*r(),lean=bloom?.13:.16+.47*r(),tone=r();
    const k=v.length/4;
    for(const [t,w] of [[0,-1],[0,1],[.55,-.76],[.55,.76],[1,0]]){
      const d=start+lean*(.26*t+.74*t*t);
      v.push(c*d-s*w*width,h*t,s*d+c*w*width,tone);
    }
    idx.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4);
  }
  if(bloom){
    // 花盘略带倾斜，薄花瓣向上卷起。所有顶点和花茎一起随风运动。
    for(let i=0;i<7;i++){
      const k=v.length/4,a=tau*i/7,c=Math.cos(a),s=Math.sin(a);
      for(const [d,w,h] of [[0,0,0],[.083,-.038,.009],[.122,0,.031],[.083,.038,.009]]){
        const x=c*d-s*w,z=s*d+c*w;
        v.push(.13+x,1+h+.26*x-.31*z,z,2);
      }
      idx.push(k,k+1,k+2,k,k+2,k+3);
      v.push(.13,1.034,0,3,.13+c*.04,1.015,.04*s,3,.13+Math.cos(a+tau/7)*.04,1.015,.04*Math.sin(a+tau/7),3);
      idx.push(k+4,k+5,k+6);
    }
  }
  return [v,idx];
}
const head='#version 300 es\n'+Shaders.common;
const attributes=`
layout(location=0) in vec4 vertex;
layout(location=1) in vec4 anchor;
layout(location=2) in vec4 shape;
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;
const illumination=`
uniform float ambient,diffuse;
uniform int lighting,forest;
uniform sampler2D canopyAO;
float treeLight(vec3 pos){
  return forest==1 ? 1.-.57*textureLod(canopyAO,pos.xz/extent+.5,0.).r : 1.;
}
vec3 fillLight(){return mix(vec3(.135,.23,.39),vec3(.76,.87,1.04),day);}
vec3 keyLight(){return sunTint+moon*vec3(.19,.28,.43);}
`;
const stoneVS=head+attributes+`
out vec3 p,softN;
out float tone,above;
void main(){
  tone=anchor.w;
  vec3 deform=fract(tone*vec3(51.3,18.1,83.5))-.5;
  vec3 q=vertex.xyz;
  q.xz+=q.y*deform.xy*.48+deform.zy*(q.zx*q.zx)*.43;
  q.y+=dot(q.xz,deform.xz)*.44;
  mat2 rotation=turn(shape.w);
  softN=q/shape.xyz;
  softN.xz=rotation*softN.xz;
  float d=distance(anchor.xyz,eye);
  float endDist=min(325.,49.+shape.x*115.);
  float scale=1.-smoothstep(.72*endDist,endDist,d);
  if(reflection==1)scale=1.-smoothstep(.72*endDist,endDist,distance(anchor.xyz,vec3(eye.x,2.*water-eye.y,eye.z)));
  q*=shape.xyz*scale;
  q.xz=rotation*q.xz;
  p=anchor.xyz+q;
  above=q.y/shape.y;
  gl_Position=vp*vec4(p,1.);
}`;
const stoneFS=head+Shaders.shade+illumination+`
in vec3 p,softN;
in float tone,above;
out vec4 outColor;
uniform float snow,specular,shine;
uniform int waterOn;
void main(){
  vec3 v=normalize(eye-p);
  vec3 face=normalize(cross(dFdx(p),dFdy(p)));
  vec3 n=normalize(face*.52+normalize(softN)*.48);
  if(reflection==1&&p.y<water-.08)discard;
  float near=1.-smoothstep(13.,74.,distance(p,eye));
  vec2 q=p.xz+p.y*vec2(.65,-.42);
  float grainA=noise2(q*3.7)-.5,grainB=noise2(p.zy*11.6+p.x*.72)-.5;
  float mineral=noise2(q*.82)+.26*grainA;
  float dust=noise2(q*45.2)-.5;
  float band=abs(noise2(vec2(dot(p.xz,vec2(.42,-.61)),p.y*3.2+p.x*.65+grainA*.22))-.5);
  float vein=(1.-smoothstep(.008,.033,band))*near;
  vec3 color=mix(vec3(.23,.255,.264),vec3(.56,.513,.449),.67*tone+.33*mineral);
  color*=1.+grainA*.37+near*(grainB*.41+dust*.36)+vein*.21;
  // 水位线下颜色更深、反光更集中，背水的潮湿石缝间生长苔藓。
  float wet=waterOn==1 ? 1.-smoothstep(water+.10,water+.66,p.y+grainA*.29) : 0.;
  float moss=smoothstep(.57,.86,mineral+.24*grainB)*smoothstep(.03,.65,n.y);
  color=mix(color,vec3(.25,.31,.14)*(.81+grainA*.45),moss*(1.-wet)*.78);
  color=mix(color,vec3(.89,.93,.96),smoothstep(snow-.055,snow+.016,p.y/peak+grainA*.05)*smoothstep(.33,.8,n.y));
  color*=mix(vec3(1.),vec3(.47,.56,.58),wet);
  if(lighting==1){
    float kd=max(0.,dot(n,lightDir)),vis=visibility(p,kd)*treeLight(p);
    float glint=pow(max(0.,dot(reflect(-lightDir,n),v)),shine*(1.+wet));
    float ao=.42+.58*smoothstep(-.23,.59,above);
    color=color*(ambient*fillLight()*(.66+.34*n.y)+.027)*ao+
      keyLight()*vis*(color*diffuse*kd*(.55+.45*ao)+glint*specular*(.045+.48*wet)*step(.001,kd));
  }
  outColor=vec4(air(color,p),1.);
}`;
const grassVS=head+attributes+`
out vec3 p,blade;
out float occlusion;
uniform float grass;
uniform sampler2D canopyAO;
uniform int forest;
void main(){
  float seed=shape.z;
  mat2 orient=turn(seed*61.13);
  vec2 offset=orient*vertex.xz;
  float dist=length(eye-anchor.xyz);
  float growth=1.-smoothstep(shape.w*.63,shape.w,dist);
  float h=anchor.w*growth;
  // 两个尺度的风场相叠，长波扫过草坡，短波只带动叶梢。
  float y=min(1.,vertex.y);
  float breeze=sin(dot(anchor.xz,vec2(.49,.31))-clockSec*2.38);
  float ripple=sin(dot(anchor.xz,vec2(1.7,-.83))-clockSec*3.67+seed);
  vec2 wind=vec2(.093+.074*breeze+.032*ripple,.041+.036*breeze-.019*ripple)*y*y;
  p=anchor.xyz+vec3(offset.x+wind.x,vertex.y+dot(shape.xy,offset)*(1.-y)-.076,offset.y+wind.y)*h;
  float dry=clamp(.42+(anchor.y/peak-grass)*2.4+seed*.38+vertex.w*.28-.28,0.,1.);
  blade=mix(vec3(.14,.278,.062),vec3(.66,.586,.223),dry);
  blade*=mix(vec3(.47,.56,.45),vec3(1.29,1.28,1.13),y);
  if(vertex.w>1.5){
    float variety=fract(19.47*seed);
    blade=variety<.39?vec3(.97,.91,.72):variety<.73?vec3(.98,.66,.066):vec3(.48,.36,.78);
    if(vertex.w>2.5)blade=vec3(.95,.46,.039);
  }
  vec3 n=normalize(vec3(-shape.x+offset.x*.94,1.,-shape.y+offset.y*.94));
  float light=.16+.84*max(0.,dot(lightDir,n));
  float tree=forest==1?textureLod(canopyAO,anchor.xz/extent+.5,0.).r:0.;
  occlusion=light*(1.-tree*.68);
  gl_Position=vp*vec4(p,1.);
}`;
const grassFS=head+Shaders.shade+illumination+`
in vec3 p,blade;
in float occlusion;
out vec4 outColor;
void main(){
  vec3 c=blade;
  if(lighting==1){
    float direct=occlusion*visibility(p,occlusion);
    float rim=pow(max(0.,dot(normalize(p-eye),lightDir)),5.);
    c*=ambient*fillLight()*.83+.022+keyLight()*diffuse*direct*(.92+.32*rim);
  }
  outColor=vec4(air(c,p),1.);
}`;
const contactVS=head+attributes+`
out vec2 uv;
out float strength;
void main(){
  uv=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  float fade=1.-smoothstep(.55*shape.w,shape.w,distance(anchor.xyz,eye));
  vec2 delta=(uv*.75-.24*lightDir.xz)*anchor.w*fade;
  vec3 p=anchor.xyz+vec3(delta.x,dot(delta,shape.xy)+.012,delta.y);
  strength=.37*fade*(1.-mist(p));
  gl_Position=vp*vec4(p,1.);
}`;
const contactFS=`#version 300 es
precision highp float;
in vec2 uv;
in float strength;
out vec4 outColor;
void main(){
  float f=max(0.,1.-dot(uv,uv));
  outColor=vec4(.012,.018,.019,strength*f*f);
}`;
// 每份实例数据占两个 vec4，静态网格与动态实例分别存储，重建世界时只更新已有缓冲。
function batch(gl,[vertices,indices],cap){
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  const instances=gl.createBuffer(),data=new Float32Array(cap*8);
  gl.bindBuffer(gl.ARRAY_BUFFER,instances);
  gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
  for(let i=1;i<=2;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,(i-1)*16);
    gl.vertexAttribDivisor(i,1);
  }
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER,null);
  return {vao,data,count:0,
    upload(){
      if(!this.count)return;
      gl.bindBuffer(gl.ARRAY_BUFFER,instances);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,this.count*8);
      gl.bindBuffer(gl.ARRAY_BUFFER,null);
    },
    draw(){
      if(!this.count)return;
      gl.bindVertexArray(vao);
      gl.drawElementsInstanced(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0,this.count);
    }
  };
}
// 把接触遮蔽烘焙到地形贴图，在斜坡和不规则岸线上也能紧贴地面。
function imprint(map,size,x,z,rx,rz,angle){
  const scale=AO/size,a=x*scale+AO*.5-.5,b=z*scale+AO*.5-.5;
  const c=Math.cos(angle),s=Math.sin(angle),k=rx*scale;
  const reach=Math.ceil(k*1.62),w=.39+k*1.52,h=.39+rz*scale*1.52;
  const opacity=255*sat(k*1.58);
  for(let j=Math.max(0,Math.floor(b)-reach);j<=Math.min(AO-1,b+reach);j++){
    for(let i=Math.max(0,Math.floor(a)-reach);i<=Math.min(AO-1,a+reach);i++){
      const u=((i-a)*c+(j-b)*s)/w,v=((j-b)*c-(i-a)*s)/h;
      const f=Math.max(0,1-u*u-v*v),idx=j*AO+i;
      map[idx]=Math.max(map[idx],opacity*f*f);
    }
  }
}
function makeStones(t,s,map){
  const r=random(s.seed^0x6c209e1f),data=[],g={},coasts=[];
  const {size,n,heights:h,step}=t,level=s.water,half=size*.5;
  // 直接采样穿过水位的网格边。水湾多时做蓄水池抽样，分布不偏向地图某一侧。
  let seen=0;
  function shore(k,j,x,z,dx,dz){
    if((h[k]>level)===(h[j]>level)||r()>step*.072)return;
    const d=step*(level-h[k])/(h[j]-h[k]);
    const slot=seen<325?seen:Math.floor(r()*(seen+1));
    seen++;
    if(slot<325)coasts[slot]=[x+dx*d,z+dz*d];
  }
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const x=i*step-half,z=j*step-half,k=j*n+i;
    shore(k,k+1,x,z,1,0);shore(k,k+n,x,z,0,1);
  }
  function group(x,z,base,count){
    const turn=tau*r(),hue=r();
    for(let j=0;j<count&&data.length<MAX_ROCKS*8;j++){
      const phi=turn+tau*r(),d=j?base*(.69+2.47*r()):0;
      const px=x+Math.cos(phi)*d,pz=z+Math.sin(phi)*d;
      if(Math.max(Math.abs(px),Math.abs(pz))>half-2)continue;
      ground(t,px,pz,g);
      const rx=j?base*(.083+.57*Math.pow(r(),2.55)):base;
      const rz=rx*(.48+.45*r()),ry=rx*(.37+.55*r());
      if(rx<.105||g.y<level-ry*.67||g.dx*g.dx+g.dz*g.dz>4.5)continue;
      const angle=turn+1.6*(r()-.5)+.25*j;
      data.push(px,g.y-ry*(.02+r()*.35),pz,hue*.55+r()*.45,rx,ry,rz,angle);
      imprint(map,size,px,pz,rx,rz,angle);
    }
  }
  for(const [x,z] of coasts){
    const base=.55+3.18*Math.pow(r(),2.4);
    group(x,z,base,5+Math.floor(r()*11));
  }
  // 离岸处少量散落的冰碛石。草甸稀疏，裸露的山麓与峡湾更加密集。
  for(let i=0;i<572;i++){
    const x=(r()-.5)*size,z=(r()-.5)*size;
    ground(t,x,z,g);
    if(g.y<level+.73||g.y>s.snow*s.maxHeight+1)continue;
    const steep=g.dx*g.dx+g.dz*g.dz;
    if(steep>2.8||r()>(s.preset===1?.10:.24)+Math.min(.43,steep*.55))continue;
    group(x,z,.38+2.94*Math.pow(r(),2.6),2+Math.floor(r()*5));
  }
  return new Float32Array(data);
}
function tileGrass(t,s,tx,tz,close,map){
  const r=random(Math.imul(tx,73856093)^Math.imul(tz,19349663)^s.seed^(close?63911:898783));
  const g={},data=[],flowers=[],field=t.noise,ceiling=(Math.min(s.snow,s.rock)-.025)*s.maxHeight;
  const count=close?665:204;
  for(let i=0;i<count;i++){
    const x=(tx+r())*TILE,z=(tz+r())*TILE;
    ground(t,x,z,g);
    if(g.y<s.water+1.32||g.y>ceiling||g.dx*g.dx+g.dz*g.dz>.56)continue;
    const idx=Math.floor((x/t.size+.5)*AO)+Math.floor((z/t.size+.5)*AO)*AO;
    if(map[idx]>89)continue;
    const patch=field.sample(.073*x+4.3,.073*z+1.7);
    const damp=sat((g.y-s.water-1.32)*.32),cool=sat((ceiling-g.y)*.17);
    const density=sat(.64+patch*.84+field.sample(.42*x,.42*z)*.37);
    if(r()>density*damp*cool*(s.preset===5?.26:1))continue;
    const seed=r(),range=close?NEAR*(.64+.36*r()):RANGE*(.65+.35*r());
    const h=(.27+.39*r()+.085*patch)*(s.preset===1?1.17:1);
    data.push(x,g.y,z,h,g.dx,g.dz,seed,range);
    if(!close&&r()<(s.preset===1?.53:.23)&&field.sample(x*.18-3,z*.18+7)>.14){
      flowers.push(x,g.y,z,Math.min(.87,h*1.14+.11),g.dx,g.dz,seed,Math.min(range,36));
    }
  }
  return {tx,tz,close,data:new Float32Array(data),flowers:new Float32Array(flowers)};
}
function planesFor(vp){
  const planes=[];
  for(let a=0;a<3;a++)for(const sign of [1,-1]){
    const x=vp[3]+sign*vp[a],y=vp[7]+sign*vp[a+4],z=vp[11]+sign*vp[a+8];
    planes.push([x,y,z,vp[15]+sign*vp[a+12],Math.hypot(x,y,z)]);
  }
  return planes;
}
function tileVisible(x,y,z,planes){
  for(const p of planes){
    const pad=5*(Math.abs(p[0])+Math.abs(p[2]))+14*Math.abs(p[1]);
    if(x*p[0]+y*p[1]+z*p[2]+p[3]<-pad)return false;
  }
  return true;
}

function copyInView(batch,src,eye,planes,rocks){
  const dest=batch.data;
  let count=batch.count;
  for(let i=0;i<src.length&&count*8<dest.length;i+=8){
    const x=src[i],y=src[i+1],z=src[i+2];
    const range=rocks?Math.min(325,49+src[i+4]*115):src[i+7];
    if((x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2>=range*range)continue;
    const margin=rocks?src[i+4]*1.6:1;
    let outside=false;
    for(let j=0;j<6;j++){
      const p=planes[j];
      if(x*p[0]+y*p[1]+z*p[2]+p[3]<-margin*p[4]){outside=true;break}
    }
    if(outside)continue;
    for(let a=0;a<8;a++)dest[count*8+a]=src[i+a];
    count++;
  }
  batch.count=count;
}
class AlpineDetail{
  constructor(gl,program){
    this.gl=gl;
    this.stone=program(stoneVS,stoneFS);
    this.grass=program(grassVS,grassFS);
    this.contact=program(contactVS,contactFS);
    this.boulders=batch(gl,stoneMesh(),MAX_ROCKS);
    this.tufts=batch(gl,meadowMesh(false),MAX_GRASS);
    this.flowers=batch(gl,meadowMesh(true),1100);
    this.tiles=new Map();
    this.map=new Uint8Array(AO*AO);
    this.tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.tex);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.R8,AO,AO);
    for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
    for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
  }
  rebuild(t,s){
    this.tiles.clear();
    this.lastVP=null;
    if(this.terrain===t&&this.level===s.water&&this.snow===s.snow)return;
    this.terrain=t;this.level=s.water;this.snow=s.snow;
    this.map.fill(0);
    this.rocks=makeStones(t,s,this.map);
    const gl=this.gl;
    gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,AO,AO,gl.RED,gl.UNSIGNED_BYTE,this.map);
    gl.activeTexture(gl.TEXTURE0);
  }
  prepare(u,s,mirror){
    const t=this.terrain,planes=planesFor(u.vp),eye=u.eye;

    this.boulders.count=this.tufts.count=this.flowers.count=0;
    const camera=mirror?[eye[0],2*s.water-eye[1],eye[2]]:eye;
    copyInView(this.boulders,this.rocks,camera,planes,true);
    this.boulders.upload();
    const x0=Math.floor(eye[0]/TILE),z0=Math.floor(eye[2]/TILE),limit=t.size/(TILE*2);
    const span=Math.ceil(RANGE/TILE);
    // 只保留相机周围的地块。补充的近距离密草有独立的淡出范围，跨区时不会突然跳变。
    for(const [id,tile] of this.tiles){
      const reach=tile.close?5:span+2;
      if(Math.abs(tile.tx-x0)>reach||Math.abs(tile.tz-z0)>reach)this.tiles.delete(id);
    }
    if(eye[1]>s.maxHeight+RANGE||eye[1]<s.water-RANGE)return;
    for(let tz=Math.max(-limit,z0-span);tz<=Math.min(limit-1,z0+span);tz++){
      for(let tx=Math.max(-limit,x0-span);tx<=Math.min(limit-1,x0+span);tx++){
        const x=(tx+.5)*TILE,z=(tz+.5)*TILE;
        const distance=Math.hypot(eye[0]-x,eye[2]-z);
        if(distance>RANGE+6)continue;
        const y=t.heightAt(x,z);

        if(Math.abs(eye[1]-y)>RANGE+14||!tileVisible(x,y,z,planes))continue;
        for(let layer=0;layer<2;layer++){
          if(layer&&(distance>NEAR+6||Math.abs(eye[1]-y)>NEAR+14))continue;
          const id=((tx+128)*256+tz+128)*2+layer;
          let tile=this.tiles.get(id);
          if(!tile){
            tile=tileGrass(t,s,tx,tz,layer,this.map);
            this.tiles.set(id,tile);
          }
          copyInView(this.tufts,tile.data,eye,planes,false);
          copyInView(this.flowers,tile.flowers,eye,planes,false);
        }
      }
    }
    this.tufts.upload();this.flowers.upload();
  }
  draw(u,s,mirror){
    if(s.mode!==0||!this.terrain)return;
    const gl=this.gl;
    if(!this.lastVP||u.vp.some((v,i)=>v!==this.lastVP[i])){
      this.prepare(u,s,mirror);
      this.lastVP=u.vp.slice();
    }
    // pass 入口深度写入开启、混合关闭。接触阴影不占据深度，绘制后恢复。
    if(this.tufts.count&&s.lighting&&!mirror){
      this.contact(u);gl.bindVertexArray(this.tufts.vao);
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,this.tufts.count);
      gl.depthMask(true);gl.disable(gl.BLEND);
    }
    if(this.boulders.count){this.stone(u);this.boulders.draw()}
    if(this.tufts.count||this.flowers.count){
      this.grass(u);this.tufts.draw();this.flowers.draw();
    }
    gl.bindVertexArray(null);
  }
}
window.AlpineDetail=AlpineDetail;
})();
