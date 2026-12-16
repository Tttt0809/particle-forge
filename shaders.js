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
// 用随风移动的云量场调制地面直射光，让山谷中明暗随云层缓慢移动。
float cloudLight(vec3 p){
  vec2 q=(p.xz+sun.xz*(peak-p.y)*.72)*.007+vec2(.017,.011)*clockSec;
  float rho=detail(q)+clouds*.39;
  return 1.-day*clouds*.64*smoothstep(.46,.84,rho);
}
float mist(vec3 p){
  float d=length(p-eye);
  float altitude=(p.y-water)/peak;
  float roll=noise2(p.xz*.012+clockSec*.006)-.5;
  float valley=lowFog*(1.-smoothstep(-.05,.38,altitude-roll*.16));
  // 水面上方的薄雾随风游动。沿视线的两处采样让山脚雾带保持视差。
  vec3 a=mix(eye,p,.70);
  vec2 drift=vec2(.006,.002)*clockSec;
  float wisp=detail(p.xz*vec2(.009,.016)+drift);
  float shelf=1.-smoothstep(.013,.084,abs(altitude-.079-roll*.087));
  float haze=1.-smoothstep(.012,.097,abs((a.y-water)/peak-.108+.087*(wisp-.5)));
  float vapor=valley*(.243+.13*roll+shelf*wisp*.42+haze*noise2(a.xz*.014+drift)*.3)*smoothstep(34.,218.,d);
  // 沿视线的空气透视随距离增长，上方山尖比谷底通透。
  float density=fogDensity*max(d-fogStart,0.)*(1.+1.6*valley);
  return clamp(1.-exp(-density*(.79+.63*smoothstep(340.,950.,d)))+vapor,0.,1.);
}
vec3 air(vec3 col,vec3 p){
  vec3 ray=normalize(p-eye);
  float hemi=pow(max(0.,dot(ray,sun)),8.);
  vec3 fog=skyFog+sunTint*(.028+.12*hemi);
  float amount=mist(p);
  return mix(col,fog,amount)+sunTint*hemi*.027*(1.-amount);
}
`;
const atmosphere=`
// 在云层内沿射线积分消光。朝太阳偏移采样，可以区分云底、透光的边缘与云顶。
float vaporAt(vec3 pos){
  vec3 q=pos*vec3(1.,1.36,1.);
  float n=.45*grain3(q)+.255*grain3(q*2.04+15.)+.15*grain3(q*4.19)+.084*grain3(q*8.53)+.043*grain3(q*17.3)+.018*grain3(q*36.7);
  float bank=grain3(q*.49+vec3(5.,.6,2.));
  float top=abs(pos.y+.07);
  return n+.24*(bank-.5)-.779+.54*clouds-.61*top*top;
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
    vec2 dir=r.xz/(y+.13);
    float haze=detail(dir*vec2(2.9,4.8)+vec2(.017*clockSec,3.));
    col+=vec3(1.,.85,.71)*smoothstep(.49,.91,haze)*.145*clouds*day;
    // 沿云层底面到顶面步进，同一个场景的天空和水面倒影共享噪声坐标。
    vec2 wind=vec2(clockSec*.025,clockSec*.008);
    vec3 scatter=vec3(0.);
    float trans=1.;
    for(int i=0;i<14;i++){
      float h=(float(i)+.5)/14.-.5;
      vec2 q=dir*(2.81+h*.81)+vec2(5.,7.)+wind+eye.xz*.003;
      vec3 pos=vec3(q.x,h,q.y);
      float rho=vaporAt(pos);
      if(rho>0.){
        float lit=clamp(.57+3.82*(rho-vaporAt(pos+sun*.36))-rho*.98+h*.39,.08,1.);
        lit+=.32*pow(ds,17.)*exp(-5.2*rho);
        vec3 ink=mix(vec3(.052,.08,.146),vec3(.47,.55,.685),day);
        ink=mix(ink,vec3(.323,.21,.287),.54*dusk);
        vec3 edge=sunTint*(.69+.32*pow(ds,13.)+.15*dusk);
        vec3 c=ink+edge*lit;
        float alpha=1.-exp(-rho*2.72);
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
uniform highp sampler2DArray surface;
// 三平面投影让陡崖也能看到正确比例的岩纹。世界坐标锁定纹理，镜头移动时不会滑动。
// 用岩石局部坐标旋转层理走向，将贴图的切线法线还原成世界空间扰动。
vec3 matAt(vec2 uv,float layer){
  return texture(surface,vec3(uv.x,-uv.y,layer)).rgb;
}
vec4 cliffAt(vec3 q,vec3 weight,float layer){
  vec3 a=matAt(q.zy,layer),b=matAt(q.xz,layer),c=matAt(q.xy,layer);
  float l=dot(a*weight.x+b*weight.y+c*weight.z,vec3(.36,.52,.12));
  vec2 x=matAt(q.zy,layer+1.).xy*2.-1.;
  vec2 y=matAt(q.xz,layer+1.).xy*2.-1.;
  vec2 z=matAt(q.xy,layer+1.).xy*2.-1.;
  vec3 f=weight.x*vec3(0.,x.y,x.x)+weight.y*vec3(y.x,0.,y.y)+weight.z*vec3(z,0.);
  return vec4(f,l);
}
// 沿眼睛与山壁之间的射线查询阴影，受光的微尘形成透过山口的光带。
float scattered(vec3 target){
  if(shadows==0||reflection==1||day<.01||fogDensity==0.)return 0.;
  vec3 start=(lightVP*vec4(eye,1.)).xyz*.5+.5;
  vec3 finish=(lightVP*vec4(target,1.)).xyz*.5+.5;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  float lit=0.;
  for(int i=0;i<9;i++){
    float t=(float(i)+jitter)/9.;
    vec3 uv=mix(start,finish,t);
    lit+=texture(depths,uv)*t;
  }
  return lit/4.5;
}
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
  // 岩体按两种实际尺寸采样。远处由大块断层主导，贴近崖壁能看到颗粒和碎石。
  const mat3 bedding=mat3(.906,.423,0.,-.423,.906,0.,0.,0.,1.);
  vec3 weights=pow(abs(bedding*n),vec3(4.));
  weights/=max(.0001,dot(weights,vec3(1.)));
  vec3 stratum=bedding*p;
  vec4 large=cliffAt(stratum*vec3(.021,.029,.021)+vec3(macro,coarse,macro)*.043,weights,0.);
  vec4 small=cliffAt(stratum*.161+vec3(.34,.54,.73),weights,2.);
  float strata=clamp((large.a-.303)*4.9,-.64,.68);
  float chips=clamp((small.a-.615)*2.7,-.54,.63);
  vec3 pasture=matAt(p.xz*.061,4.);
  float turf=matAt(p.xz*.061,5.).r-.54;
  float e=h+strata*.034+macro*.105+fine*.021;
  float cliff=smoothstep(.09,.39,slope*slopePower+macro*.24+coarse*.20+strata*.125+chips*.13);
  float stone=max(cliff,smoothstep(rock-.065,rock+.09,e));
  // 雪会积在山脊和沟壑，陡峭朝阳的岩石仍然裸露。
  float shelter=dot(n,vec3(-.032,.12,.032))-.105;
  float snowLine=snow-.079+slopePower*(.148*slope-.7*shelter);
  // 狭长的积雪沟顺坡延伸，保留断续的风化岩层。
  float chute=ridges3(p*vec3(.18,.042,.17)+vec3(.12*p.y,0.,0.))-.5;
  float drift=clamp(strata*.146+chips*.083,-.155,.18)+macro*.226+coarse*.146+layer*.067+crag*.038+chute*.33;
  // 深色岩层在陡壁形成纵向风化裂隙，较平缓的槽中保留断续积雪。
  vec3 face=vec3(p.x+.17*p.y,p.y*.31,p.z-.26*p.y);
  float seam=ridges3(face*.178+vec3(macro*.92,0.,macro*.77));
  float crevice=1.-smoothstep(.01,.068,abs(seam-.42));
  float flakes=smoothstep(.72,.94,e)*clamp(.075+.4*(.5-n.y),0.,.2);
  float cap=smoothstep(snowLine-.051,snowLine+.012,e+drift+flakes*(seam-.55))*smoothstep(snow-.32,snow-.19,h);
  cap*=1.-smoothstep(.36,.71,slope*slopePower+coarse*.47+layer*.29+chute*.20-.16*strata);
  vec3 meadow=mix(vec3(.17,.315,.125),vec3(.59,.56,.238),smoothstep(grass-.17,grass+.11,e+macro*.30));
  meadow*=1.+macro*.68+coarse*.26+fine*.32+grit*.10;
  meadow*=clamp(.99+(pasture.g-.378)*2.9+turf*1.35,.4,1.58);
  meadow=mix(meadow,vec3(.274,.265,.204),smoothstep(.22,.57,pasture.b)*.57);
  float beach=1.-smoothstep(water+.05,water+peak*(ocean==1?.062:.024),p.y+macro*3.);
  meadow=mix(meadow,mix(vec3(.465,.414,.32),vec3(.87,.787,.599),float(ocean)),beach);
  vec3 rockColor=mix(vec3(.175,.188,.215),vec3(.635,.598,.54),
    clamp(.37+macro*1.22+coarse*.59+layer*.39+band*.16+fine*.52+crag*.16+grit*.12,.025,1.));
  rockColor*=clamp(1.+strata*.83+chips*.64,.36,1.61);
  float wet=1.-smoothstep(-.4,1.55,p.y-water+.73*macro+.44*strata);
  rockColor*=1.-.38*wet;
  rockColor*=1.-.39*crevice*smoothstep(.13,.61,slope);
  cap*=1.-crevice*smoothstep(.14,.77,slope)*smoothstep(.04,.19,.95-h)*.63;
  vec3 albedo=mix(meadow,rockColor,stone);
  albedo=mix(albedo,vec3(.848,.898,.965)+fine*.065+vec3(.145*(seam-.5)),cap);
  albedo=mix(albedo,vec3(.065,.294,.326),smoothstep(.0,peak*.095,water-p.y));
  albedo*=vertexColor;
  // 表面梯度扰动仅用于着色，法线教学模式保留由高度差分得到的法线。
  float micro=coarse*.94+layer*.22+crag*.093+fine*.062+grit*.008;
  float relief=mix(.18,1.35,stone)*(1.-.66*cap);
  vec3 dp1=dFdx(p),dp2=dFdy(p),a=cross(dp2,n),b=cross(n,dp1);
  float det=dot(dp1,a);
  vec3 grad=(a*dFdx(micro)+b*dFdy(micro))*sign(det)/max(.00004,abs(det));
  vec3 surfaceDetail=transpose(bedding)*(large.rgb*1.24+small.rgb*(.72+1.45*nearDetail));
  surfaceDetail-=dot(surfaceDetail,n)*n;
  vec3 sn=normalize(n-grad*relief*.75+surfaceDetail*stone*(1.-.81*cap));
  vec3 result=albedo;
  if(lighting==1){
    // 分开处理蓝色天光、暖色直射光和接触阴影，避免背光山坡变成纯黑色。
    float kd=max(0.,dot(sn,lightDir));
    float ks=kd>.0?pow(max(0.,dot(reflect(-lightDir,sn),v)),shine):0.;
    vec3 fill=mix(vec3(.249,.373,.607),vec3(.555,.731,.958),day);
    vec3 key=sunTint+moon*vec3(.241,.35,.515);
    float shadow=visibility(p,max(0.,dot(n,lightDir)))*cloudLight(p);
    float occlusion=1.-.61*texture(shoreAO,p.xz/extent+.5).r;
    if(forest==1)occlusion*=1.-.57*texture(canopyAO,p.xz/extent+.5).r;
    float rough=mix(.02,.16,stone)+cap*.068+wet*.33;
    float sky=.59+.41*sn.y;
    vec3 indirect=ambient*fill*sky+day*vec3(.025,.044,.053);
    result=albedo*indirect*occlusion+shadow*key*(albedo*diffuse*kd+specular*ks*rough)*mix(1.,occlusion,.42);
    result+=vec3(.17,.091,.028)*day*pow(max(0.,dot(v,-sun)),6.)*(1.-n.y);
    // 透过斜照层的暖光刻画山脊轮廓，渐入背阴雪坡的冷色环境光。
    float rim=pow(clamp(1.-dot(n,v),0.,1.),4.);
    result+=sunTint*rim*max(0.,dot(n,sun))*(.13+.23*cap)*shadow;
    result*=1.+.28*coarse;
    result=whereBright(result);
  }
  vec3 shaded=air(result,p);
  if(lighting==1){
    float scatter=scattered(p);
    float beams=(scatter-.57)*smoothstep(.0,.68,mist(p))*(.108+.34*pow(max(0.,dot(-v,sun)),5.));
    shaded+=sunTint*beams;
  }
  outColor=vec4(shaded,1.);
}`;
return {common,shade,atmosphere,ridgeVs,ridgeFs,skyVs,skyFs,landVs,landFs,shadowVs,shadowFs};
})();
