'use strict';
// 山地混交林。枝叶纹理、近处的三维枝冠和四个仰角的远景图集均在本地一次生成。
(()=>{
const TAU=2*Math.PI;
function random(seed){
  let x=seed|0;
  return ()=>{x=(Math.imul(1664525,x)+1013904223)|0;return (x>>>0)/4294967296};
}
function smooth(a,b,x){
  x=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return x*x*(3-2*x);
}

// 枝条从左向右生长。红通道保存枝叶的明度，绿通道区分木质部与叶片。
function twigs(){
  const canvas=document.createElement('canvas'),r=random(8705);
  canvas.width=512;canvas.height=1024;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  c.lineCap='round';
  function line(x,y,u,v,w,g,wood=0){
    c.strokeStyle='rgb('+Math.floor(g)+','+wood+',0)';
    c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  }
  for(let i=0;i<4;i++){
    const birch=i===3;
    c.save();c.translate(0,i*256+128);c.beginPath();c.rect(0,-127,512,254);c.clip();
    // 裸露的枝根、渐细的主枝，以及带随机弯曲的二级枝。
    let x=2,y=0;
    for(let j=1;j<=24;j++){
      const nx=j*19+2,ny=10*Math.sin(j*.26)+5*r();
      line(x,y,nx,ny,7-j*.24,128+30*r(),252);x=nx;y=ny;
    }
    // 控制分枝之间的空隙。即使缩至几个像素，也能看出互相错开的轮廓。
    const shoots=birch?14:17;
    for(let j=0;j<shoots;j++){
      const t=(j+r()*.88)/shoots,sign=(j%2)*2-1;
      const x=(birch?104:41)+(birch?332:389)*t,y=10*Math.sin((x-2)*.26/19);
      const reach=(.54+.46*r())*(1.-.69*t*t);
      const dx=28+(birch?66:54)*reach,dy=sign*(13+82*reach);
      const base=82+43*t+28*r();
      const bend=(r()-.5)*14;
      for(let k=0;k<4;k++){
        const u=k*.25,v=u+.25;
        line(x+u*dx,y+u*dy+bend*Math.sin(u*Math.PI),
             x+v*dx,y+v*dy+bend*Math.sin(v*Math.PI),2.5-u*1.7,base,238);
      }
      if(birch){
        // 侧脉末端的小叶分别向两侧展开，叶片朝向、大小与透光率彼此独立。
        for(let k=0;k<10;k++){
          const f=(k+.45+.55*r())*.10;
          const tx=x+dx*f,ty=y+dy*f+bend*Math.sin(f*Math.PI);
          const a=Math.atan2(dy,dx)+(k%2?1:-1)*(.68+.71*r());
          const b=9+14*r(),px=tx+Math.cos(a)*b,py=ty+Math.sin(a)*b;
          line(tx,ty,px,py,1.3,base,201);
          for(let h=0;h<3;h++){
            const angle=a+(h-1)*(.42+1.52*r()),g=base*.63+28*f+115*r();
            const size=4+5.5*r();
            c.save();c.translate(px,py);c.rotate(angle);c.beginPath();
            c.moveTo(0,0);c.bezierCurveTo(1,-size*.75,size,-size*.91,1.8*size,0);
            c.bezierCurveTo(size,size*.76,1,size*.83,0,0);
            c.fillStyle='rgb('+Math.floor(g)+',0,0)';c.fill();c.restore();
          }
        }
      }else{
        // 针束沿细枝两侧生长，内暗外亮。缩短靠近主枝的针，避免整片糊成扇面。
        for(let k=0;k<11;k++){
          const f=(k+r()*.75)/11,tx=x+dx*f,ty=y+dy*f+bend*Math.sin(f*Math.PI);
          const l=(11+29*r())*(1-.23*f);
          const angle=Math.atan2(dy,dx)+(k%2?1:-1)*(.36+.74*r());
          const ax=Math.cos(angle)*l,ay=Math.sin(angle)*l,bright=base+41*f+36*r();
          line(tx,ty,tx+ax,ty+ay,2.25,bright*.69);
          for(let n=0;n<8;n++){
            const h=(n+r())/8,px=tx+h*ax,py=ty+h*ay;
            const a=angle+(n%2===1?1:-1)*(.41+.88*r()),len=5+r()*11;
            line(px,py,px+Math.cos(a)*len,py+Math.sin(a)*len,1.52+.96*r(),bright+42*r());
          }
        }
      }
    }
    c.restore();
  }
  // 预乘后再生成多级纹理，缩小时透明边缘不会渗黑。
  const pixels=c.getImageData(0,0,512,1024).data;
  for(let i=0;i<pixels.length;i+=4){
    pixels[i]*=pixels[i+3]/255;pixels[i+1]*=pixels[i+3]/255;
  }
  return new Uint8Array(pixels.buffer);
}

// 以整株高度为一个单位。真实锥形树干，主枝按轮生规律绕轴展开，
// 每根枝上各有两束不同倾角的侧枝，使俯看和贴地仰视都有枝叶厚度。
function specimen(type){
  const r=random(571+type*337),birch=type>=4,fir=type>=2&&!birch;
  const vertices=[],indices=[];
  const vertex=(x,y,z,u,v,k)=>vertices.push(x,y,z,u,v,k);
  function quad(start){
    indices.push(start,start+1,start+2,start+2,start+1,start+3);
  }
  const lean=(r()-.5)*(birch?.14:.035);
  function stem(y){return lean*y*y+.003*Math.sin(y*10)}
  const base=birch?.0085:.012;
  for(let i=0;i<10;i++){
    const y=i===0?-.17:(i-1)/8,rad=base*(1-y*.98)*(i===1?1.17:1);
    for(let j=0;j<=9;j++){
      const a=j*TAU/9,x=Math.cos(a),z=Math.sin(a);
      const start=vertices.length/6;
      vertex(stem(y)+x*rad,y,z*rad,-1,j/9,.7+.08*r());
      if(i<9&&j<9){
        indices.push(start,start+1,start+10,start+10,start+1,start+11);
      }
    }
  }
  function spray(x,y,z,a,l,tip,width,angle){
    const dx=Math.cos(a),dz=Math.sin(a),s=Math.sin(angle),c=Math.cos(angle);
    const k=(birch?.38+.72*r():.64+.49*r())*(.71+.29*y),tile=birch?3:Math.floor(r()*3);
    const start=vertices.length/6;
    // 主枝中部受重力轻微下垂，末梢翘起，沿长度分两段构造弧形。
    for(let u=0;u<=1;u+=.5)for(let v=0;v<=1;v++){
      const w=(2*v-1)*(.75+.37*u)*width;
      const sag=(birch?.17:-.104)*4*u*(1-u)*l;
      vertex(x+dx*l*u-dz*w*c,y+tip*u+w*s+sag,z+dz*l*u+dx*w*c,
        u,(tile+v)/4,k*(.74+.26*u));
    }
    quad(start);quad(start+2);
  }
  if(birch){
    // 白桦的主枝向斜上方分叉，向外再分出疏密不同、末梢下垂的叶簇。
    const start=.21+.087*r();
    let a=r()*TAU;
    for(let i=0;i<49;i++){
      const t=(i+r())/49,y=start+(.95-start)*t;
      const length=(.116+.068*r())*Math.pow(Math.sin(.75+t*2.33),.71);
      const tip=Math.min((1-y)*.87,(.096+.103*r())*(1-.44*t));
      a+=2.4+(r()-.5)*.92;
      spray(stem(y),y,0,a,length,tip,.064,.61);
      for(let j=0;j<4;j++){
        const f=.36+.62*r(),x=stem(y)+Math.cos(a)*length*f,z=Math.sin(a)*length*f;
        const yy=y+tip*f;
        const l=(.058+.079*r())*(1-.4*t),side=a+(j%2===0?-1:1)*(.36+1.09*r());
        // 小枝越过树冠边缘后自然下垂。缩短单簇长度，避免在逆光下连成整排亮条。
        const bend=(r()-.72)*.112+.029*t;
        spray(x,yy,z,side,l*.85,bend,l*.47,(-.5+r())*2.92);
      }
    }
  }else{
    const rings=fir?21:19;
    const skirt=fir?.105:.156+type*.104;
    let spin=r()*TAU;
    for(let i=0;i<rings;i++){
      const t=(i+.47*r())/rings,y=skirt+(.995-skirt)*t;
      const rad=(fir?.16:.201)*Math.pow(1-t,fir?.68:.57)*(.81+.19*Math.sin(.17+t*3.6));
      const count=7+Math.floor(r()*3)-(t>.84?2:0);
      spin+=2.4+r();
      for(let j=0;j<count;j++){
        if(r()<.081)continue;
        const a=spin+(j+.61*r())*TAU/count,yy=y+(r()-.5)*.058;
        const l=rad*(.53+.75*r());
        const tip=(.63*t-.55+.51*r())*l+.005;
        spray(stem(yy),yy,0,a,l,tip,l*.35,.24+1.04*r());
        spray(stem(yy),yy,0,a-.15+.3*r(),l*(.78+.26*r()),tip+.019*(r()-.5),l*.37,-.23-1.14*r());
      }
    }
  }
  return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices)};
}

const header='#version 300 es\nprecision highp float;\nprecision highp int;\n';
const modelInputs=`
layout(location=0) in vec3 pos;
layout(location=1) in vec3 tex;
out vec3 leaf;
`;
const leaves=`
uniform sampler2D twigs;
in vec3 leaf;
vec4 branch(){
  if(leaf.x<0.)return vec4(leaf.z,1.,0.,1.);
  vec4 t=texture(twigs,leaf.xy,-.36);
  // 细针缩到像素以下时，逐渐补偿多级过滤带来的透明度损失。
  float dist=smoothstep(.002,.026,fwidth(leaf.x)+fwidth(leaf.y));
  float alpha=t.a*(1.+.36*dist);
  if(alpha<.204)discard;
  return vec4(t.r*leaf.z/t.a,t.g/t.a,0.,alpha);
}
`;
// 图集中同时保存明暗、材质和沿视线方向的深度。远景的法线和受光位置
// 由这些信息还原，因此光照随太阳移动，空中俯视也能看到完整的树冠。
const bakeVs=header+modelInputs+`
uniform vec2 tilt;
out float depth;
void main(){
  leaf=tex;
  vec3 p=pos-vec3(0.,.5,0.);
  float y=dot(p.yz,vec2(tilt.x,-tilt.y));
  depth=dot(p.yz,tilt.yx);
  gl_Position=vec4(p.x/.39,y/.605,-depth,1.);
}
`;
const bakeFs=header+leaves+`
in float depth;
out vec4 col;
void main(){
  vec4 t=branch();
  col=vec4(t.rg,.5+.8*depth,1.);
}
`;

const glsl='#version 300 es\n'+Shaders.common;
const roots=`
layout(location=2) in vec4 base;
layout(location=3) in vec4 traits;
`;
const surfaceOut=`
out vec3 p;
flat out vec4 tree;
flat out vec2 species;
`;
const nearVs=glsl+modelInputs+roots+surfaceOut+`
void main(){
  tree=base;
  species=traits.xy;
  leaf=tex;
  float a=traits.z;
  vec2 offset=mat2(cos(a),sin(a),-sin(a),cos(a))*pos.xz*traits.w;
  p=base.xyz+base.w*vec3(offset.x,pos.y,offset.y);
  gl_Position=vp*vec4(p,1.);
}
`;
const cardVs=roots+`
out vec2 uv;
void main(){
  const vec2 corners[4]=vec2[4](vec2(0.),vec2(1.,0.),vec2(0.,1.),vec2(1.));
  vec2 corner=corners[gl_VertexID];
  vec3 center=base.xyz+vec3(0.,.5*base.w,0.);
#ifdef CAST
  vec3 dir=lightDir;
#else
  vec3 dir=normalize(eye-center);
  tree=base;
  species=traits.xy;
#endif
  vec2 f=normalize(dir.xz+vec2(.00001,0.));
  float pitch=asin(clamp(dir.y,0.,1.));
  float view=floor(pitch*1.9098593+.5);
  float a=view*.5235988;
  vec3 side=vec3(f.y,0.,-f.x);
  vec3 up=vec3(-sin(a)*f.x,cos(a),-sin(a)*f.y);
  vec2 coords=(corner-.5)*vec2(.78*traits.w,1.21);
  uv=(corner+vec2(view,traits.x))/vec2(4.,6.);
  // 逐株左右镜像，林线不会出现相同的缺口。
  if(traits.z>3.14159265)coords.x=-coords.x;
  vec3 point=center+(coords.x*side+coords.y*up)*base.w;
#ifdef CAST
  gl_Position=lightVP*vec4(point,1.);
#else
  p=point;
  gl_Position=vp*vec4(point,1.);
#endif
}
`;
const cardFs=`
in vec2 uv;
uniform sampler2D crowns;
vec4 sampleCrown(){
  vec4 t=texture(crowns,uv,-.26);
  if(t.a<.24)discard;
  return vec4(t.rgb/t.a,t.a);
}
`;
const lightFs=`
in vec3 p;
flat in vec4 tree;
flat in vec2 species;
uniform float ambient,diffuse,snow;
uniform int lighting,coverage;
out vec4 col;
void main(){
  vec3 point=p;
#ifdef CLOSE
  vec4 t=branch();
#else
  vec4 t=sampleCrown();
  point+=normalize(eye-p)*((t.b-.5)*1.25*tree.w);
#endif
  if(point.y<water-.05)discard;
  vec3 local=(point-tree.xyz)/tree.w;
  float y=clamp(local.y,0.,1.);
  float birch=step(3.5,species.x);
  float warmth=species.y;
  float edge=clamp(t.r*1.36,0.,1.);
  // 林冠内部遮光偏冷，针叶外梢和初秋的桦叶透出暖色。
  vec3 pine=mix(vec3(.077,.168,.142),vec3(.259,.34,.158),warmth);
  pine=mix(pine,pine*vec3(1.34,1.24,.93),edge*edge);
  vec3 gold=mix(vec3(.503,.276,.088),vec3(.814,.694,.18),warmth);
  vec3 bark=mix(vec3(.216,.161,.136),vec3(.65,.625,.566),birch);
#ifdef CLOSE
  float grainB=detail(point.xz*18.+point.y*vec2(.36,2.));
  float stripes=noise2(point.xz*2.8+point.y*vec2(.61,19.));
  bark*=.36+.89*grainB+.27*stripes;
  bark*=1.-birch*.75*smoothstep(.64,.79,stripes);
#endif
  vec3 color=mix(mix(pine,gold,birch),bark,t.g);
  float frost=smoothstep(snow-.16,snow+.01,point.y/peak+.045*edge);
  color=mix(color,vec3(.84,.89,.91),frost*edge*(1.-t.g));
  vec3 n=normalize(vec3(local.x,.032+.071*edge+.057*y,local.z));
  float exposure=(.34+.71*edge)*(.59+.41*sqrt(y));
  if(lighting==1){
    float nl=dot(n,lightDir);
    float key=max(0.,nl*.73+.27);
    float transmit=pow(max(0.,dot(normalize(point-eye),lightDir)),3.)*edge*(1.-t.g);
    float shadow=visibility(point+.021*tree.w*lightDir,key);
    vec3 direct=sunTint+moon*vec3(.19,.28,.43);
    vec3 fill=mix(vec3(.154,.242,.41),vec3(.79,.92,1.12),day);
    vec3 through=mix(vec3(.34,.31,.085),vec3(.57,.338,.073),birch);
    exposure*=mix(1.,.66+.42*edge,birch);
    color=color*exposure*(.065+ambient*fill)+direct*diffuse*shadow*
      (color*key*exposure*1.24+through*transmit*(.14+.69*edge));
  }else color*=exposure;
  // 高亮的桦叶逐渐压暗，保留逆光边缘的橙金色和细节。
  color/=1.+birch*.83*max(0.,max(color.r,color.g)-.47);
  color.g+=birch*color.r*.11*(1.-t.g);
  float opacity=coverage==1?smoothstep(.17,.595,t.a):1.;
  col=vec4(air(color,point),opacity);
}
`;

function generate(t,s){
  const rng=random(Number(s.seed)^0x51ac37),n=t.n,hs=t.heights;
  const perlin=t.noise,span=t.size,scale=Math.pow(span/1024,.76),spacing=2.63*scale;
  const grid=Math.floor(span/spacing);
  const line=Math.min(s.snow-.072,s.rock+.008);
  const list=[];
  // 先按有扰动的格网撒种。低频场控制林地和空地，中频场在边缘产生
  // 断续的幼松与桦林。准确使用与地形索引一致的三角形求树根高度。
  for(let j=0;j<grid;j++)for(let i=0;i<grid;i++){
    const x=((i+.12+.76*rng())/grid-.5)*span,z=((j+.12+.76*rng())/grid-.5)*span;
    const u=(x/span+.5)*(n-1),v=(z/span+.5)*(n-1),ix=Math.floor(u),iz=Math.floor(v);
    const k=ix+iz*n,f=u-ix,g=v-iz,upper=f+g>1;
    const dx=upper?hs[k+n+1]-hs[k+n]:hs[k+1]-hs[k];
    const dz=upper?hs[k+n+1]-hs[k+1]:hs[k+n]-hs[k];
    const y=upper?hs[k+n+1]+(f-1)*dx+(g-1)*dz:hs[k]+dx*f+dz*g;
    const h=y/s.maxHeight,slope=Math.sqrt(dx*dx+dz*dz)/t.step;
    if(y<s.water+.86||h>line+.076||slope>1.15)continue;
    const X=x/scale,Z=z/scale;
    const broad=perlin.sample(X*.013+72.8,Z*.013+22.3);
    const clump=perlin.sample(X*.036+9.1,Z*.036-16.5);
    const edge=perlin.sample(X*.093-7.,Z*.093+47.6);
    const field=broad+.50*clump+.21*edge;
    const offset=s.preset===1?.41:s.preset===5?.33:-.013;
    const density=smooth(offset-.18,offset+.19,field);
    const zone=smooth(line+.05,line-.116,h-.069*clump);
    const shore=smooth(s.water+.86,s.water+(s.preset===4?8:4.3),y);
    const cover=(.012+.92*density)*zone*shore*smooth(1.15,.45,slope);
    if(rng()>cover)continue;
    const warmth=perlin.sample(X*.028+51.,Z*.028+81.);
    const birch=s.preset!==5&&rng()<(s.preset===4?.022:.008+.58*smooth(.24,.62,warmth))*zone;
    const type=birch?4:((.25+.53*(1-density)+.33*(1-zone)>rng())?2:0);
    const tone=Math.min(1,Math.max(.02,.39+.32*clump+.62*(rng()-.4)+.15*warmth));
    const mature=(.73+.27*density)*(.7+.3*zone);
    const height=(5.5+6.9*rng()+2.7*broad)*mature*scale*(birch?.875:1);
    const width=.84+.34*rng();
    list.push(x,y-.05*scale,z,height,type+(rng()>.5?1:0),tone,TAU*rng(),width);
  }
  return new Float32Array(list);
}

// 树根下为窄暗斑，滴水线外逐渐过渡到开阔草地。叠加时限制遮蔽上限。
function occlusion(data,size){
  const n=1024,mask=new Uint8Array(n*n),scale=n/size;
  for(let k=0;k<data.length;k+=8){
    const x=data[k]*scale+n*.5,z=data[k+2]*scale+n*.5;
    const rad=Math.max(1.24,data[k+3]*data[k+7]*.348*scale);
    const x0=Math.max(0,Math.floor(x-rad)),x1=Math.min(n-1,Math.ceil(x+rad));
    const z0=Math.max(0,Math.floor(z-rad)),z1=Math.min(n-1,Math.ceil(z+rad));
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const d=((i+.5-x)**2+(j+.5-z)**2)/(rad*rad);
      if(d>=1)continue;
      const shade=(1-d)**2*(.75+.25*Math.max(0,1-8*d));
      mask[j*n+i]+=(255-mask[j*n+i])*shade;
    }
  }
  return mask;
}

class AlpineForest{
  constructor(gl,program){
    this.gl=gl;
    this.count=0;
    this.msaa=!!gl.getContextAttributes().antialias;
    const bake=program(bakeVs,bakeFs);
    this.near=program(nearVs,glsl+Shaders.shade+'\n#define CLOSE\n'+leaves+lightFs);
    this.far=program(glsl+surfaceOut+cardVs,glsl+Shaders.shade+cardFs+lightFs);
    this.cast=program(glsl+'\n#define CAST\n'+cardVs,header+cardFs+
      'void main(){vec4 t=sampleCrown();if(t.a<.38)discard;}');
    const active=gl.getParameter(gl.ACTIVE_TEXTURE);
    function texture(width,height,levels,format=gl.RGBA8){
      const t=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texStorage2D(gl.TEXTURE_2D,levels,format,width,height);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,levels-1);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      return t;
    }
    gl.activeTexture(gl.TEXTURE7);
    this.ao=texture(1024,1024,11,gl.R8);
    gl.activeTexture(gl.TEXTURE6);
    this.twigs=texture(512,1024,6);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,512,1024,gl.RGBA,gl.UNSIGNED_BYTE,twigs());
    gl.generateMipmap(gl.TEXTURE_2D);
    const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
    if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(2,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.crowns=texture(1024,1536,6);
    const viewport=gl.getParameter(gl.VIEWPORT),fb=gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const fbo=gl.createFramebuffer(),depth=gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,1024,1536);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.crowns,0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error('无法生成针叶林图集');
    gl.bindTexture(gl.TEXTURE_2D,this.twigs);
    gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    this.models=[];
    for(let i=0;i<6;i++){
      const model=specimen(i);
      const batch=this.batch();
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,model.vertices,gl.STATIC_DRAW);
      for(let j=0;j<2;j++){
        gl.enableVertexAttribArray(j);
        gl.vertexAttribPointer(j,3,gl.FLOAT,false,24,j*12);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.STATIC_DRAW);
      batch.indices=model.indices.length;
      for(let j=0;j<4;j++){
        gl.viewport(j*256,i*256,256,256);
        const a=j*Math.PI/6;
        bake({tilt:[Math.cos(a),Math.sin(a)],twigs:6});
        gl.drawElements(gl.TRIANGLES,batch.indices,gl.UNSIGNED_SHORT,0);
      }
      this.models.push(batch);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.deleteRenderbuffer(depth);gl.deleteFramebuffer(fbo);
    gl.bindTexture(gl.TEXTURE_2D,this.crowns);gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(active);
    this.cards=this.batch();
    this.all=this.batch();
    gl.viewport(...viewport);gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
  }
  batch(){
    const gl=this.gl,vao=gl.createVertexArray(),buffer=gl.createBuffer();
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,32,gl.DYNAMIC_DRAW);
    for(let i=0;i<2;i++){
      gl.enableVertexAttribArray(i+2);
      gl.vertexAttribPointer(i+2,4,gl.FLOAT,false,32,i*16);
      gl.vertexAttribDivisor(i+2,1);
    }
    return {vao,buffer,capacity:32,count:0,stream:new Float32Array(0)};
  }
  // 动态实例缓冲仅在容量不足时扩容，重建地形不重新创建 GPU 对象。
  upload(batch,source){
    const gl=this.gl;
    if(!source.length)return;
    gl.bindBuffer(gl.ARRAY_BUFFER,batch.buffer);
    if(source.byteLength>batch.capacity){
      batch.capacity=Math.max(2048,2**Math.ceil(Math.log2(source.byteLength)));
      gl.bufferData(gl.ARRAY_BUFFER,batch.capacity,gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER,0,source);
  }
  rebuild(terrain,s){
    const gl=this.gl,active=gl.getParameter(gl.ACTIVE_TEXTURE);
    const data=this.data=generate(terrain,s);
    this.count=data.length/8;
    this.upload(this.all,data);
    this.cards.stream=new Float32Array(data.length);
    const sizes=new Uint32Array(6);
    for(let i=4;i<data.length;i+=8)sizes[data[i]]++;
    for(let i=0;i<6;i++)this.models[i].stream=new Float32Array(sizes[i]*8);
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,this.ao);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1024,1024,gl.RED,gl.UNSIGNED_BYTE,occlusion(data,terrain.size));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(active);
  }
  shadow(u,s){
    if(!this.count||!s.forest)return;
    const gl=this.gl;
    gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,this.crowns);
    this.cast({...u,crowns:6});
    gl.bindVertexArray(this.all.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,this.count);
    gl.bindVertexArray(null);gl.bindTexture(gl.TEXTURE_2D,null);
    gl.activeTexture(gl.TEXTURE0);
  }
  // 每帧最多六组近景、一次远景。用投影尺寸选细节，倒影使用烘焙的树冠。
  split(u,mirror){
    const data=this.data,eye=u.eye;
    const vp=u.vp,planes=[];
    for(let i=0;i<3;i++)for(const sign of [1,-1]){
      planes.push([vp[3]+sign*vp[i],vp[7]+sign*vp[i+4],vp[11]+sign*vp[i+8],vp[15]+sign*vp[i+12]]);
    }
    for(const p of planes){
      const length=Math.hypot(p[0],p[1],p[2])||1;
      for(let k=0;k<4;k++)p[k]/=length;
    }
    const limit=Math.min(11.5,Math.max(6.5,this.gl.canvas.height*.0115));
    const cards=this.cards;
    cards.count=0;
    for(const model of this.models)model.count=0;
    next:for(let i=0;i<data.length;i+=8){
      const x=data[i],y=data[i+1]+data[i+3]*.5,z=data[i+2],h=data[i+3];
      for(let j=0;j<6;j++){
        const p=planes[j];
        if(p[0]*x+p[1]*y+p[2]*z+p[3]<-.8*h)continue next;
      }
      const d2=(x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2;
      const near=!mirror&&d2<(h*limit)**2;
      const batch=near?this.models[data[i+4]]:cards;
      const dst=batch.stream,k=batch.count++*8;
      for(let j=0;j<8;j++)dst[k+j]=data[i+j];
    }
  }
  draw(u,s,mirror){
    if(!this.count||!s.forest)return;
    const gl=this.gl;
    this.split(u,mirror);
    const coverage=this.msaa&&!mirror;
    if(coverage)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    const params={...u,twigs:6,crowns:6,coverage:+coverage};
    gl.activeTexture(gl.TEXTURE6);
    if(!mirror){
      gl.bindTexture(gl.TEXTURE_2D,this.twigs);
      this.near(params);
      for(const batch of this.models)if(batch.count){
        this.upload(batch,batch.stream.subarray(0,batch.count*8));
        gl.bindVertexArray(batch.vao);
        gl.drawElementsInstanced(gl.TRIANGLES,batch.indices,gl.UNSIGNED_SHORT,0,batch.count);
      }
    }
    const cards=this.cards;
    if(cards.count){
      this.upload(cards,cards.stream.subarray(0,cards.count*8));
      gl.bindTexture(gl.TEXTURE_2D,this.crowns);this.far(params);
      gl.bindVertexArray(cards.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,cards.count);
    }
    if(coverage)gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
  }
}
window.AlpineForest=AlpineForest;
})();
