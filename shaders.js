'use strict';
// GLSL ES 3.00。所有光照量、雾和倒影统一使用世界空间。
window.Shaders=(()=>{
const common=`
precision highp float;
precision highp int;
uniform mat4 vp,lightVP;
uniform vec3 eye,sun,lightDir,sunTint,horizon,zenith,skyFog;
uniform float day,dusk,clockSec,clouds,fogDensity,fogStart,water,extent,peak,lowFog,moon;
uniform sampler2D grain;
uniform highp sampler3D volume;
// 体噪声使用三线性滤波的体素值。世界坐标采样避免在陡壁上把二维贴图拉成长条。
float grain3(vec3 p){return textureLod(volume,p/64.,0.).r;}
float ridges3(vec3 p){
  return .52*grain3(p)+.26*grain3(p.yzx*2.13+17.)+.14*grain3(p.zxy*4.47)+.08*grain3(p*9.35);
}
uniform int reflection,ocean;
float noise2(vec2 p){
  vec2 i=floor(p),f=fract(p);
  return textureLod(grain,(i+f*f*(3.-2.*f)+.5)/256.,0.).r;
}
float detail(vec2 p){
  return .52*noise2(p)+.26*noise2(p*2.13+17.)+.14*noise2(p*4.36-8.)+.08*noise2(p*8.92);
}
float mist(vec3 p){
  float d=length(p-eye);
  float altitude=(p.y-water)/peak;
  float roll=noise2(p.xz*.012+clockSec*.006)-.5;
  float valley=lowFog*(1.-smoothstep(-.05,.38,altitude-roll*.16));
  float vapor=valley*(.36+.17*roll)*smoothstep(34.,218.,d);
  // 沿视线的空气透视随距离增长，上方山尖比谷底通透。
  float density=fogDensity*max(d-fogStart,0.)*(1.+1.6*valley);
  return clamp(1.-exp(-density*(.79+.63*smoothstep(340.,950.,d)))+vapor,0.,1.);
}
vec3 air(vec3 col,vec3 p){
  vec3 ray=normalize(p-eye);
  float hemi=pow(max(0.,dot(ray,sun)),8.);
  vec3 fog=skyFog+sunTint*hemi*.16;
  float amount=mist(p);
  return mix(col,fog,amount)+sunTint*hemi*.027*(1.-amount);
}
`;
const atmosphere=`
// 在云层内沿射线积分消光。朝太阳偏移采样，可以区分云底、透光的边缘与云顶。
float vaporAt(vec3 pos){
  vec3 q=pos*vec3(1.,1.36,1.);
  float n=.45*grain3(q)+.255*grain3(q*2.04+15.)+.15*grain3(q*4.19)+.084*grain3(q*8.53)+.043*grain3(q*17.3)+.018*grain3(q*36.7);
  return n-.784+.54*clouds-.31*pow(abs(pos.y)*1.48,2.);
}
vec3 skyColor(vec3 r){
  float y=max(.0,r.y);
  float ds=max(0.,dot(r,sun)),dm=max(0.,dot(r,-sun));
  vec3 col=mix(horizon,zenith,1.-exp(-y*4.65));
  col+=sunTint*(.125*pow(ds,6.)+.19*pow(ds,60.)+.64*pow(ds,920.)+1.42*smoothstep(.99978,.99989,ds));
  if(moon>.001){
    vec2 sq=r.xz/(.27+abs(r.y));
    float axis=dot(r,normalize(vec3(.35,.91,.17)));
    float band=exp(-pow(abs(axis)*6.,2.));
    float star=noise2(floor(sq*157.));
    float point=1.-smoothstep(.0,.215,length(fract(sq*157.)-.5));
    vec2 plane=vec2(r.x+.41*r.z,r.y)*vec2(5.,12.);
    float nebula=detail(plane+detail(plane*2.4)*2.);
    float dust=detail(plane*5.);
    float galaxy=band*(.09+nebula*.36)*smoothstep(.20,.78,nebula*.68+dust*.32);
    float distant=step(.968,noise2(floor(sq*345.)))*(1.-smoothstep(.0,.31,length(fract(sq*345.)-.5)));
    col+=moon*(vec3(.162,.165,.34)*galaxy+vec3(.67,.81,1.)*distant*(.24+band*.52));
    col+=moon*(vec3(.45,.49,.76)*galaxy+vec3(.85,.92,1.)*
      (.14*pow(dm,75.)+smoothstep(.9995,.99963,dm)+step(.979,star)*point*(.84+.16*sin(4.*clockSec+star*60.))));
  }
  if(y>.015&&clouds>.001){
    vec2 dir=r.xz/(y+.09);
    float haze=detail(dir*vec2(2.9,4.8)+vec2(.017*clockSec,3.));
    col+=vec3(1.,.85,.71)*smoothstep(.49,.91,haze)*.145*clouds*day;
    // 沿云层底面到顶面步进，同一个场景的天空和水面倒影共享噪声坐标。
    vec2 wind=vec2(clockSec*.025,clockSec*.008);
    vec3 scatter=vec3(0.);
    float trans=1.;
    for(int i=0;i<14;i++){
      float h=(float(i)+.5)/14.-.5;
      vec2 q=dir*(3.5+h*.62)+vec2(5.,7.)+wind;
      vec3 pos=vec3(q.x,h,q.y);
      float rho=vaporAt(pos);
      if(rho>0.){
        float lit=clamp(.61+3.5*(rho-vaporAt(pos+sun*.34))-rho*1.25+h*.32,.08,1.);
        vec3 ink=mix(vec3(.052,.08,.146),vec3(.61,.689,.778),day);
        ink=mix(ink,vec3(.36,.245,.315),.54*dusk);
        vec3 edge=sunTint*(.51+.32*pow(ds,13.)+.18*dusk);
        vec3 c=ink+edge*lit;
        float alpha=1.-exp(-rho*2.15);
        scatter+=c*alpha*trans;trans*=1.-alpha;
        if(trans<.01)break;
      }
    }
    col=mix(col,col*trans+scatter,smoothstep(.04,.22,y)*.94);
  }
  return mix(horizon,col,smoothstep(-.02,.048,r.y));
}
`;
// 原始高度场以外的远景山带。内圈与地形边界一一共用坐标，高度读自同一张浮点纹理。
// 每个实例是一圈三角带，越外层步长越大。只在自然地貌视图中绘制，地图不扩张。
const ridgeVs='#version 300 es\n'+common+`
uniform highp sampler2D heightTex;
uniform int resolution;
out vec3 p;
out float rim;
void main(){
  int n=resolution-1;
  int i=(gl_VertexID/2)%(4*n);
  int side=i/n,k=i%n;
  ivec2 cell=side==0?ivec2(k,0):side==1?ivec2(n,k):side==2?ivec2(n-k,n):ivec2(0,n-k);
  vec2 q=vec2(cell)/float(n)-.5;
  float d=float(gl_InstanceID+gl_VertexID%2)/36.;
  float shift=d*(.16+1.30*d);
  vec2 pos=q*(1.+2.*shift);
  vec2 warp=vec2(noise2(pos*5.),noise2(pos.yx*4.+8.))-.5;
  float f=detail(pos*vec2(6.,4.7)+warp*1.27);
  float ridge=1.-abs(2.*f-1.);
  float low=detail(pos*2.5+vec2(13.,45.));
  float h=water+peak*(.046+.67*ridge*ridge*(.15+low)*smoothstep(.01,.34,shift)+.14*low);
  float edge=texelFetch(heightTex,cell,0).r;
  h=mix(edge,h,smoothstep(0.,.128,shift));
  p=vec3(pos.x*extent,h,pos.y*extent);
  rim=smoothstep(.0,1.43,shift);
  gl_Position=vp*vec4(p,1.);
}`;
const ridgeFs='#version 300 es\n'+common+`
in vec3 p;
in float rim;
uniform float snow;
out vec4 outColor;
void main(){
  if(reflection==1 && p.y<water)discard;
  // 在世界坐标采样风化岩层，减弱稀疏远景网格的面间明暗跳变。
  vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
  if(facet.y<0.)facet=-facet;
  vec2 q=p.xz/extent*12.;
  float t=detail(q);
  vec3 n=normalize(vec3(t-detail(q+vec2(.13,0)),.23,t-detail(q+vec2(0,.13)))+.19*facet);
  float kd=max(0.,dot(n,lightDir));
  float cap=smoothstep(snow-.17,snow+.03,p.y/peak-.16*(1.-n.y)+(t-.5)*.33);
  vec3 stone=mix(vec3(.152,.203,.195),vec3(.34,.365,.43),smoothstep(.0,.41,(p.y-water)/peak));
  vec3 albedo=mix(stone,vec3(.87,.92,.985),cap);
  vec3 color=albedo*(vec3(.068,.093,.17)+day*vec3(.24,.31,.36)+kd*(sunTint+moon*.24));
  color=air(color,p);
  outColor=vec4(mix(color,horizon,rim),1.);
}`;
const skyVs=`#version 300 es
out vec2 ndc;
void main(){
  ndc=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
  gl_Position=vec4(ndc,.99999,1.);
}`;
const skyFs='#version 300 es\n'+common+atmosphere+`
in vec2 ndc;
uniform vec3 forwardV,rightV,upV;
out vec4 outColor;
void main(){
  vec3 r=normalize(forwardV+rightV*ndc.x+upV*ndc.y);
  if(reflection==1) r.y=-r.y;
  outColor=vec4(skyColor(r),1.);
}`;
const landVs=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
uniform mat4 model,view,projection,mirror;
out vec3 p,N,vertexColor;
void main(){
  vec4 world=model*vec4(position,1.);
  p=world.xyz;
  N=normalize(transpose(inverse(mat3(model)))*normal);
  vertexColor=color;
  gl_Position=projection*view*mirror*world;
}`;
const shadowVs=`#version 300 es
layout(location=0)in vec3 position;
uniform mat4 lightVP;
void main(){gl_Position=lightVP*vec4(position,1.);}`;
const shadowFs=`#version 300 es
precision highp float;
void main(){}`;
const shade=`
uniform highp sampler2DShadow depths;
uniform int shadows;
float visibility(vec3 pos,float cosine){
  if(shadows==0)return 1.;
  vec3 sc=(lightVP*vec4(pos,1.)).xyz*.5+.5;
  if(any(greaterThan(abs(sc-.5),vec3(.499))))return 1.;
  // 根据受光角度调整深度偏移，相邻四个点比较后取平均，减小阴影锯齿。
  sc.z-=.00062+.00072*sqrt(max(0.,1.-cosine*cosine))/max(.18,cosine);
  float s=0.;
  for(int i=0;i<2;i++)for(int j=0;j<2;j++)
    s+=texture(depths,sc+vec3((vec2(i,j)-.5)/1536.,0.));
  return s*.25;
}`;
const landFs='#version 300 es\n'+common+shade+`
in vec3 p,N,vertexColor;
out vec4 outColor;
uniform float grass,rock,snow,slopePower,ambient,diffuse,specular,shine,ice;
uniform int lighting,mode,forest;
uniform sampler2D canopyAO,shoreAO;
// 压缩过亮的雪面高光，在暖色的直射光下保留细节。
vec3 whereBright(vec3 v){
  float m=max(max(v.r,v.g),v.b);
  float top=.77+.23*(1.-exp(-max(0.,m-.77)/.23));
  return v*min(1.,top/max(.001,m));
}
vec3 heat(float x){
  vec3 a=mix(vec3(.03,.1,.4),vec3(.05,.8,.87),smoothstep(0.,.33,x));
  vec3 b=mix(a,vec3(1.,.88,.12),smoothstep(.32,.68,x));
  return mix(b,vec3(.86,.08,.03),smoothstep(.66,1.,x));
}
void main(){
  if(reflection==1 && p.y<water-.09)discard;
  vec3 n=normalize(N),v=normalize(eye-p);
  float slope=1.-clamp(n.y,0.,1.);
  float h=clamp(p.y/peak,0.,1.);
  if(mode!=0){
    vec3 viz=mode==1?heat(h):mode==2?heat(sqrt(slope)):mode==3?n*.5+.5:vec3(.55,.99,.92);
    outColor=vec4(viz,1.);return;
  }
  // 以三维点采样褶皱岩层。离观察者越远，每个像素覆盖的地面越大，逐步滤掉微小凹凸。
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  float nearDetail=1.-smoothstep(.13,1.1,footprint);
  vec3 rockPos=vec3(.84*p.x+.54*p.z,p.y+.42*p.x-.26*p.z,-.54*p.x+.84*p.z);
  float macro=ridges3(p*.069)-.5;
  float coarse=ridges3(rockPos*vec3(.22,.105,.23))-.5;
  float layer=ridges3(rockPos*vec3(.105,.84,.125)+coarse*1.8)-.5;
  float crag=grain3(p*.83)-.5;
  float fine=(ridges3(p*3.75)-.5)*nearDetail;
  float grit=(grain3(p*17.)-.5)*(1.-smoothstep(.02,.16,footprint));
  float fracture=abs(layer+.27*coarse);
  float band=smoothstep(.015,.086,fracture);
  float e=h+macro*.105+fine*.021;
  float cliff=smoothstep(.09,.39,slope*slopePower+macro*.14+coarse*.16);
  float stone=max(cliff,smoothstep(rock-.065,rock+.09,e));
  // 雪会积在山脊和沟壑，陡峭朝阳的岩石仍然裸露。
  float shelter=dot(n,vec3(-.032,.12,.032))-.105;
  float snowLine=snow-.079+slopePower*(.148*slope-.7*shelter);
  // 狭长的积雪沟顺坡延伸，保留断续的风化岩层。
  float chute=ridges3(p*vec3(.18,.042,.17)+vec3(.12*p.y,0.,0.))-.5;
  float drift=macro*.176+coarse*.146+layer*.067+crag*.038+chute*.33;
  float cap=smoothstep(snowLine-.074,snowLine+.001,e+drift);
  cap*=1.-smoothstep(.36,.71,slope*slopePower+coarse*.47+layer*.29+chute*.20);
  vec3 meadow=mix(vec3(.17,.315,.125),vec3(.59,.56,.238),smoothstep(grass-.17,grass+.11,e+macro*.30));
  meadow*=1.+macro*.53+coarse*.24+fine*.32+grit*.10;
  float beach=1.-smoothstep(water+.05,water+peak*(ocean==1?.062:.024),p.y+macro*3.);
  meadow=mix(meadow,mix(vec3(.465,.414,.32),vec3(.87,.787,.599),float(ocean)),beach);
  vec3 rockColor=mix(vec3(.175,.188,.215),vec3(.635,.598,.54),
    clamp(.37+macro*1.42+coarse*.73+layer*.48+band*.16+fine*.52+crag*.16+grit*.12,.025,1.));
  vec3 albedo=mix(meadow,rockColor,stone);
  albedo=mix(albedo,vec3(.876,.915,.969)+fine*.065,cap);
  albedo=mix(albedo,vec3(.065,.294,.326),smoothstep(.0,peak*.095,water-p.y));
  albedo*=vertexColor;
  // 表面梯度扰动仅用于着色，法线教学模式保留由高度差分得到的法线。
  float micro=coarse*.94+layer*.22+crag*.093+fine*.062+grit*.008;
  float relief=mix(.18,1.35,stone)*(1.-.66*cap);
  vec3 dp1=dFdx(p),dp2=dFdy(p),a=cross(dp2,n),b=cross(n,dp1);
  float det=dot(dp1,a);
  vec3 grad=(a*dFdx(micro)+b*dFdy(micro))*sign(det)/max(.00004,abs(det));
  vec3 sn=normalize(n-grad*relief);
  vec3 result=albedo;
  if(lighting==1){
    // 分开处理蓝色天光、暖色直射光和接触阴影，避免背光山坡变成纯黑色。
    float kd=max(0.,dot(sn,lightDir));
    float ks=kd>.0?pow(max(0.,dot(reflect(-lightDir,sn),v)),shine):0.;
    vec3 fill=mix(vec3(.205,.324,.562),vec3(.555,.731,.958),day);
    vec3 key=sunTint+moon*vec3(.19,.28,.43);
    float shadow=visibility(p,max(0.,dot(n,lightDir)));
    float occlusion=1.-.61*texture(shoreAO,p.xz/extent+.5).r;
    if(forest==1)occlusion*=1.-.57*texture(canopyAO,p.xz/extent+.5).r;
    float rough=mix(.02,.128,stone)+cap*.068;
    float sky=.69+.31*sn.y;
    vec3 indirect=ambient*fill*sky+day*vec3(.025,.044,.053);
    result=albedo*indirect*occlusion+shadow*key*(albedo*diffuse*kd+specular*ks*rough)*mix(1.,occlusion,.42);
    result+=vec3(.16,.087,.029)*day*pow(max(0.,dot(v,-sun)),4.)*(1.-n.y);
    result*=1.+.28*coarse;
    result=whereBright(result);
  }
  outColor=vec4(air(result,p),1.);
}`;
const waterVs='#version 300 es\n'+common+`
out vec3 p;
void main(){
  const ivec2 offsets[6]=ivec2[6](ivec2(0,0),ivec2(0,1),ivec2(1,0),ivec2(1,0),ivec2(0,1),ivec2(1,1));
  int i=gl_VertexID/6;
  vec2 q=((vec2(ivec2(i%120,i/120)+offsets[gl_VertexID%6])/120.)-.5)*extent;
  // 海岛外圈的海面逐渐拉伸到远处，湖泊仍精确止于地形边界。
  if(ocean==1)q+=sign(q)*pow(max(vec2(0.),abs(q)/extent-.36)/.14,vec2(3.))*2150.;
  float dh=.082*sin(q.x*.18+q.y*.22+clockSec*1.5)+.05*sin(q.x*.48-q.y*.14-clockSec);
  p=vec3(q.x,water+dh,q.y);gl_Position=vp*vec4(p,1.);
}`;
const waterFs='#version 300 es\n'+common+atmosphere+shade+`
in vec3 p;
uniform sampler2D mirrored;
uniform highp sampler2D heightTex;
uniform int reflectOn;
uniform vec2 pixels;
uniform float ice;
out vec4 outColor;
float bed(vec2 uv){
  ivec2 n=textureSize(heightTex,0)-1;
  vec2 cell=clamp(uv*vec2(n),vec2(0.),vec2(n)-.001);
  ivec2 a=ivec2(floor(cell));
  vec2 f=fract(cell);
  return mix(mix(texelFetch(heightTex,a,0).r,texelFetch(heightTex,a+ivec2(1,0),0).r,f.x),
             mix(texelFetch(heightTex,a+ivec2(0,1),0).r,texelFetch(heightTex,a+1,0).r,f.x),f.y);
}
void main(){
  float depth=max(0.,water-bed(p.xz/extent+.5));
  float farSea=ocean==1?smoothstep(.5,1.7,max(abs(p.x),abs(p.z))/extent):0.;
  vec3 v=normalize(eye-p);
  // 近处有细波，远处以横向的宽缓风纹为主。倒影不会被高频白噪声淹没。
  float dist=length(eye-p);
  float fade=1.-smoothstep(38.,375.,dist);
  vec2 u=p.xz*vec2(.21,1.54);
  float a=detail(u+clockSec*vec2(.37,.46))-.5;
  float b=detail(u.yx*1.55-clockSec*vec2(.38,.30))-.5;
  vec2 slope=vec2(a,b)*(.068+.067*fade)+vec2(cos(p.z*.22+p.x*.18+clockSec*1.5),cos(p.x*.48-p.z*.14-clockSec))*.006;
  slope*=1.+.85*float(ocean);
  vec3 n=normalize(vec3(slope.x,1.,slope.y));
  vec3 r=reflect(-v,n);
  vec3 refl;
  if(reflectOn==1)refl=texture(mirrored,clamp(gl_FragCoord.xy/pixels+slope*vec2(.21,.37),.001,.999)).rgb;
  else refl=skyColor(r);
  float fresnel=.12+.88*pow(1.-max(0.,dot(n,v)),3.45);
  vec3 shallow=mix(vec3(.216,.655,.56),vec3(.27,.82,.742),float(ocean));
  vec3 deep=mix(vec3(.009,.307,.342),vec3(.014,.314,.438),float(ocean));
  vec3 body=mix(shallow,deep,1.-exp(-.165*depth));
  body=mix(body,vec3(.47,.77,.87),ice*.46);
  body*=mix(vec3(.06,.17,.265),vec3(1.),day);
  float highlight=max(dot(r,lightDir),0.);
  float bright=pow(highlight,1120.)*3.5+pow(highlight,88.)*.13;
  float foam=(1.-smoothstep(.0,.77,depth+a*.88))*smoothstep(-.09,.1,b+a);
  float shadow=visibility(p,1.);
  vec3 color=mix(body*(.72+.28*shadow),refl,fresnel)+bright*(sunTint+moon*.19)*shadow+foam*.086*(day+.08);
  outColor=vec4(mix(mix(color,air(color,p),1.-fresnel),horizon,farSea),.36+.64*smoothstep(.0,2.9,depth));
}`;
return {common,shade,ridgeVs,ridgeFs,skyVs,skyFs,landVs,landFs,shadowVs,shadowFs,waterVs,waterFs};
})();
