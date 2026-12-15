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
  float valley=lowFog*(1.-smoothstep(water,water+.47*peak,p.y));
  float f=1.-exp(-fogDensity*max(d-fogStart,0.)*(1.+2.*valley));
  return clamp(f+valley*.45*smoothstep(20.,240.,d),0.,1.);
}
vec3 air(vec3 col,vec3 p){
  vec3 ray=normalize(p-eye);
  vec3 fog=skyFog+sunTint*pow(max(0.,dot(ray,sun)),7.)*.13;
  return mix(col,fog,mist(p));
}
`;
const atmosphere=`
// 沿观察射线观察太阳、星空和云层，颜色由实际太阳高度连续决定。
vec3 skyColor(vec3 r){
  float y=max(.0,r.y);
  float ds=max(0.,dot(r,sun)),dm=max(0.,dot(r,-sun));
  vec3 col=mix(horizon,zenith,1.-exp(-y*3.65));
  col+=sunTint*(.22*pow(ds,6.)+.52*pow(ds,110.)+1.5*smoothstep(.99975,.99991,ds));
  if(day<.95){
    vec2 sq=r.xz/(.27+abs(r.y));
    float band=exp(-pow(abs(dot(r,normalize(vec3(.7,.23,.43))))*6.,2.));
    float star=noise2(floor(sq*170.));
    float point=1.-smoothstep(.0,.2,length(fract(sq*170.)-.5));
    float galaxy=band*detail(sq*14.)*.27;
    col+=moon*(vec3(.37,.47,.78)*galaxy+vec3(.85,.92,1.)*
      (.12*pow(dm,70.)+smoothstep(.99945,.9996,dm)+step(.978,star)*point*(.84+.16*sin(4.*clockSec+star*60.))));
  }
  if(y>.002 && clouds>.002){
    vec2 uv=r.xz/(y+.085)*1.26+vec2(clockSec*.013,clockSec*.003);
    float n=detail(uv)+.13*detail(uv*10.2);
    float cutoff=.85-.56*clouds;
    float body=smoothstep(cutoff,cutoff+.19,n)*smoothstep(.015,.23,y);
    float shade=detail(uv+sun.xz*.32);
    vec3 c=mix(vec3(.078,.10,.18),vec3(.99,.975,.95),day);
    c=mix(c,vec3(1.,.60,.37),dusk*.62)+sunTint*.21*pow(ds,8.);
    c*=1.15-.38*shade;
    col=mix(col,c,.9*body);
  }
  return mix(horizon,col,smoothstep(-.02,.048,r.y));
}
`;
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
  sc.z-=.00042+.0011*(1.-cosine);
  float s=0.;
  for(int i=0;i<2;i++)for(int j=0;j<2;j++)
    s+=texture(depths,sc+vec3((vec2(i,j)-.5)/1536.,0.));
  return s*.25;
}`;
const landFs='#version 300 es\n'+common+shade+`
in vec3 p,N,vertexColor;
out vec4 outColor;
uniform float grass,rock,snow,slopePower,ambient,diffuse,specular,shine,ice;
uniform int lighting,mode;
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
  // 岩层沿崖壁走向增加颗粒，避免四方重复的图案和水平色带。
  vec2 uv=p.xz+vec2(p.y*.51,-p.y*.28);
  float macro=detail(uv*.048)-.5;
  float fine=detail(uv*1.17)-.5;
  float veins=abs(detail(vec2(p.x*.09+p.z*.15,p.y*.38+macro))-.5);
  float e=h+macro*.09+fine*.021;
  float cliff=smoothstep(.09,.40,slope*slopePower+macro*.15);
  float stone=max(cliff,smoothstep(rock-.045,rock+.065,e));
  float snowLevel=snow+max(0.,slope-.17)*.30*slopePower;
  float cap=smoothstep(snowLevel-.069,snowLevel+.035,e+fine*.056)*(1.-smoothstep(.5,.81,slope));
  vec3 meadow=mix(vec3(.17,.325,.152),vec3(.59,.635,.287),smoothstep(grass-.17,grass+.10,e+macro*.28));
  meadow*=1.+macro*.53+fine*.26;
  float beach=1.-smoothstep(water+.7,water+.055*peak,p.y+macro*4.);
  meadow=mix(meadow,vec3(.73,.657,.485),beach);
  vec3 rockColor=mix(vec3(.255,.253,.25),vec3(.637,.594,.53),.55+macro*1.15+fine*.64-veins*.82);
  vec3 albedo=mix(meadow,rockColor,stone);
  albedo=mix(albedo,vec3(.955,.972,.995)+fine*.055,cap);
  albedo=mix(albedo,vec3(.09,.36,.386),smoothstep(.0,peak*.16,water-p.y));
  albedo*=vertexColor;
  // 在世界空间实现 Phong。草地、石壁和冰雪的镜面反射权重不同。
  vec3 result=albedo;
  if(lighting==1){
    float kd=max(0.,dot(n,lightDir));
    float ks=kd>.0?pow(max(0.,dot(reflect(-lightDir,n),v)),shine):0.;
    vec3 fill=mix(vec3(.144,.248,.43),vec3(.77,.87,1.06),day);
    vec3 key=sunTint+moon*vec3(.19,.28,.43);
    float shadow=visibility(p,kd);
    float rough=mix(.025,.25,stone)+cap*.23;
    result=albedo*ambient*fill*(.62+.38*n.y)+shadow*key*(albedo*diffuse*kd+specular*ks*rough);
    result+=.023*albedo;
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
  vec2 u=p.xz*vec2(.32,1.33);
  float a=detail(u+clockSec*vec2(.41,.38))-.5;
  float b=detail(u.yx*1.45-clockSec*vec2(.54,.19))-.5;
  vec2 slope=vec2(a,b)*.18+vec2(cos(p.z*.22+p.x*.18+clockSec*1.5),cos(p.x*.48-p.z*.14-clockSec))*.014;
  vec3 n=normalize(vec3(slope.x,1.,slope.y));
  vec3 r=reflect(-v,n);
  vec3 refl;
  if(reflectOn==1)refl=texture(mirrored,clamp(gl_FragCoord.xy/pixels+slope*.24,.001,.999)).rgb;
  else refl=skyColor(r);
  float fresnel=.115+.885*pow(1.-max(0.,dot(n,v)),3.8);
  vec3 body=mix(vec3(.32,.76,.70),vec3(.022,.321,.363),1.-exp(-.135*depth));
  body=mix(body,vec3(.47,.77,.87),ice*.46);
  body*=mix(vec3(.06,.17,.265),vec3(1.),day);
  float bright=pow(max(dot(r,lightDir),0.),680.)*4.;
  float foam=1.-smoothstep(.04,1.05,depth+a*1.15);
  float shadow=visibility(p,1.);
  vec3 color=mix(body*(.71+.29*shadow),refl,fresnel)+bright*(sunTint+moon*.19)*shadow+foam*.26*(day+.08);
  outColor=vec4(mix(air(color,p),horizon,farSea),.66+.34*smoothstep(.0,3.2,depth));
}`;
return {common,skyVs,skyFs,landVs,landFs,shadowVs,shadowFs,waterVs,waterFs};
})();