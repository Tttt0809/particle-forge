'use strict';
// 水面与地形共享光源、阴影和天空。每帧只改变波形和着色，无需重新生成地形网格。
(()=>{
  const S=window.Shaders;
  const common='#version 300 es\n'+S.common;
  S.waterVs=common+`
out vec3 p;
void main(){
  // 每六个顶点组成一个方格，绘制 120 × 120 个方格。海岛视图的外圈延伸向地平线。
  const ivec2 corner[6]=ivec2[6](ivec2(0,0),ivec2(0,1),ivec2(1,0),ivec2(1,0),ivec2(0,1),ivec2(1,1));
  int i=gl_VertexID/6;
  vec2 q=(vec2(ivec2(i%120,i/120)+corner[gl_VertexID%6])/120.-.5)*extent;
  if(ocean==1)q+=sign(q)*pow(max(vec2(0.),abs(q)/extent-.36)/.14,vec2(3.))*2150.;
  // 只有比网格间距大得多的长波参与几何起伏，细波在片元中改变法线。
  vec2 x=q*(1024./extent);
  float waves=.061*sin(dot(x,vec2(.041,.087))-1.0*clockSec)
             +.034*sin(dot(x,vec2(-.103,.061))-1.08*clockSec+1.7)
             +.018*sin(dot(x,vec2(.159,.053))-1.28*clockSec+.3);
  float amplitude=mix(.61,2.6,float(ocean));
  p=vec3(q.x,water+amplitude*waves,q.y);
  gl_Position=vp*vec4(p,1.);
}`;

  S.waterFs=common+S.atmosphere+S.shade+`
in vec3 p;
uniform sampler2D mirrored;
uniform highp sampler2D heightTex;
uniform int reflectOn;
uniform vec2 pixels;
uniform vec3 forwardV,rightV,upV;
uniform float ice;
out vec4 outColor;

// 用与地形三角形一致的对角线插值，避免斜坡上出现悬浮的泡沫边线。
float bed(vec2 uv){
  ivec2 n=textureSize(heightTex,0)-1;
  vec2 cell=clamp(uv*vec2(n),vec2(0.),vec2(n)-.001);
  ivec2 a=ivec2(floor(cell));
  vec2 f=fract(cell);
  float h00=texelFetch(heightTex,a,0).r, h10=texelFetch(heightTex,a+ivec2(1,0),0).r;
  float h01=texelFetch(heightTex,a+ivec2(0,1),0).r, h11=texelFetch(heightTex,a+1,0).r;
  return f.x+f.y<=1.?h00+dot(f,vec2(h10,h01)-h00):h11+dot(1.-f,vec2(h01,h10)-h11);
}

// 正弦行波的空间导数给出坡度。角频率按深水波关系 ω² = g|k| 取值。
// 用相位在屏幕相邻像素的变化率逐渐滤掉过小的细波，避免远处闪烁。
vec2 slopeOf(vec2 q,vec2 k,float steepness,float phase){
  float angle=dot(q,k);
  float band=1.-smoothstep(.95,3.14,max(abs(dFdx(angle)),abs(dFdy(angle))));
  return normalize(k)*(steepness*band*cos(angle-sqrt(9.81*length(k))*clockSec+phase));
}
vec2 lakeSlope(vec2 q,float oceanWaves){
  float t=clockSec;
  // 风带随时间缓慢推移，同一片湖面上有平静区域，也有被风吹皱的水域。
  vec2 breeze=vec2(noise2(q*.029-vec2(.035,.063)*t),noise2(q*.064+vec2(.051,.023)*t))-.5;
  vec2 swells=q*(1024./extent);
  vec2 s=.00586*normalize(vec2(.041,.087))*cos(dot(swells,vec2(.041,.087))-t)
        +.00407*normalize(vec2(-.103,.061))*cos(dot(swells,vec2(-.103,.061))-1.08*t+1.7)
        +.00302*normalize(vec2(.159,.053))*cos(dot(swells,vec2(.159,.053))-1.28*t+.3);
  float footprint=max(length(dFdx(q)),length(dFdy(q)));
  s*=mix(.61,2.6,oceanWaves)*(1024./extent)*(1.-smoothstep(3.,15.,footprint));
  vec2 w=q+breeze*1.35;
  // 对大风带和毛细波分别限频，避免远海出现重复等距的亮带。
  vec2 gusts=vec2(noise2(w*.20-t*.27),noise2(w.yx*.19+t*.23))-.5;
  vec2 winds=vec2(noise2(w*.91-t*.43),noise2(w.yx*.71+t*.73))-.5;
  vec2 capillary=vec2(noise2(w*3.2+t*1.1),noise2(w.yx*3.6-t*1.82))-.5;
  vec2 drift=gusts*.026*(1.-smoothstep(1.1,3.8,footprint))
             +winds*.038*(1.-smoothstep(.16,.97,footprint))
             +capillary*.043*(1.-smoothstep(.05,.24,footprint));
  vec2 a=slopeOf(w,vec2(.14,.49),.0067,1.)
        +slopeOf(w,vec2(-.84,.69),.0042,4.)
        +slopeOf(w,vec2(1.14,1.83),.0053,2.)
        +slopeOf(w,vec2(-.52,2.75),.0044,5.);
  vec2 twist=vec2(noise2(w*.44-.46*t),noise2(w.yx*.73+.27*t))-.5;
  vec2 b=w+.38*twist;
  vec2 ripples=slopeOf(b,vec2(1.59,5.21),.0091,2.5)
              +slopeOf(b,vec2(-4.74,5.31),.0074,1.6)
              +slopeOf(b,vec2(-2.55,10.24),.0102,5.3)
              +slopeOf(b,vec2(8.91,12.12),.0084,3.1);
  vec2 d=b+.068*vec2(noise2(1.86*b+.78*t),noise2(1.57*b.yx-.94*t));
  vec2 fine=slopeOf(d,vec2(4.62,19.64),.0126,1.3)
           +slopeOf(d,vec2(-14.93,26.37),.0084,.5)
           +slopeOf(d,vec2(22.65,37.2),.0098,3.1)
           +slopeOf(d,vec2(-4.39,65.19),.0074,3.6)
           +slopeOf(d,vec2(54.15,81.37),.0072,4.4);
  float wind=.36+1.12*smoothstep(-.34,.48,breeze.x+.62*breeze.y);
  return s+(.67*a+(drift+.8*(ripples+fine))*wind)*mix(1.,2.08,oceanWaves);
}

// 将反射方向变换到镜像相机的屏幕坐标。沿着相机的横、纵轴偏移，
// 相机转向后涟漪的方向仍与水面的物理位置一致。近岸收紧采样，减少漏光。
vec3 mirrorColor(vec3 r,float depth,float sea){
  if(reflectOn==0)return skyColor(r);
  vec3 ray=vec3(r.x,-r.y,r.z);
  vec2 basis=vec2(dot(ray,rightV)/dot(rightV,rightV),dot(ray,upV)/dot(upV,upV));
  vec2 uv=gl_FragCoord.xy/pixels;
  vec2 target=.5+.5*basis/max(.1,dot(ray,forwardV));
  float strength=mix(.28,.41,sea)*smoothstep(.01,.75,depth);
  vec2 shift=clamp((target-uv)*strength,vec2(-.046),vec2(.046));
  vec2 edge=min(uv,1.-uv);
  vec2 coord=uv+shift*smoothstep(vec2(.0),vec2(.035),edge);
  coord.y-=1.46*(1.-smoothstep(.0,.19,r.y))/pixels.y;
  return texture(mirrored,clamp(coord,.001,.999)).rgb;
}

// 浅滩的水底颜色受折射方向、碎石和交错的焦散纹影响，深水处平滑衰减。
vec3 shoal(vec3 v,vec3 n,float depth,float sea,float footprint){
  vec3 ray=refract(-v,n,.75);
  vec2 q=p.xz+ray.xz*depth/max(.48,-ray.y);
  float silt=detail(q*.63);
  float grit=noise2(q*8.42)-.5;
  vec3 rock=mix(vec3(.223,.295,.25),vec3(.647,.608,.477),silt);
  vec3 sand=mix(vec3(.54,.692,.64),vec3(.866,.85,.695),silt);
  vec3 base=mix(rock,sand,sea)+grit*.15*(1.-smoothstep(.03,.18,footprint));
  vec2 f=q*.87;
  float u=noise2(f*1.33+clockSec*.49), w=noise2(f.yx*1.94-clockSec*.26);
  float bends=abs(sin(f.x*4.2+4.*w+clockSec*.91)+cos(f.y*3.4+4.2*u+clockSec*.59));
  float glow=exp(-bends*7.4)*(1.-smoothstep(.07,.55,footprint));
  return base+glow*vec3(.22,.315,.259);
}
void main(){
  float sea=float(ocean);
  float depth=max(0.,p.y-bed(p.xz/extent+.5));
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  vec3 v=normalize(eye-p);
  vec2 slope=lakeSlope(p.xz,sea);
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  vec3 r=reflect(-v,n);
  float cosV=clamp(dot(n,v),0.,1.);
  float facing=clamp(v.y,0.,1.);
  float shadow=visibility(p,1.);
  vec3 reflectionColor=mirrorColor(r,depth,sea);

  // 光在水中沿斜线传播。红光衰减快，浅滩偏碧绿，深水偏蓝。
  float path=depth*(1.+.43*(1.-facing));
  float dapple=detail(p.xz*.046)-.5;
  vec3 pool=mix(vec3(.044,.372,.377),vec3(.011,.308,.338),smoothstep(3.,18.,path));
  vec3 oceanBlue=mix(vec3(.027,.594,.616),vec3(.014,.263,.396),smoothstep(4.,29.,path+dapple*6.));
  vec3 body=mix(pool,oceanBlue,sea)*(1.+.16*dapple);
  body=mix(body,vec3(.41,.714,.84),.46*ice);
  vec3 trans=exp(-path*mix(vec3(.407,.212,.154),vec3(.32,.147,.102),sea));
  if(path<40.){
    vec3 bottom=shoal(v,n,depth,sea,footprint);
    body=mix(body,bottom,trans)+vec3(.012,.137,.082)*(trans.g-trans.r)*3.;
  }
  body*=mix(vec3(.108,.219,.355),vec3(1.),day)*(.64+.36*shadow);
  // 用菲涅耳近似在水体和镜像之间过渡。镜像已含大气透视，只给水体补雾。
  float fresnel=.055+.945*pow(1.-cosV,4.1);
  body=air(body,p);
  reflectionColor=mix(body,reflectionColor,smoothstep(.0,.45,depth));
  vec3 color=sqrt(max(vec3(0.),mix(body*body,reflectionColor*reflectionColor,fresnel)));

  // 近水平视线下用半程向量计算闪光，避免整片湖被硬裁成一块白色。
  vec3 halfV=normalize(v+lightDir);
  vec3 difference=halfV-n;
  float spread=mix(.000074,.00072,smoothstep(.084,2.62,footprint))*(1.+sea*.93);
  float theta2=dot(difference,difference);
  float glint=.00081/spread*exp(-theta2/spread)+.198*exp(-theta2*118.);
  vec3 light=sunTint+moon*vec3(.245,.308,.451);
  vec3 gleam=vec3(1.)-exp(-glint*light*shadow);
  color+=gleam*(1.-color);

  float edge=depth*.86+(.5-noise2(p.xz*1.18+clockSec*.42))*.43;
  float foam=(1.-smoothstep(.06,.47+sea*.68,edge))*smoothstep(.39,.71,detail(p.xz*1.81-clockSec*.52));
  color+=foam*mix(.107,.37,sea)*(.18+.82*day);
  float haze=sea*smoothstep(.51,1.84,max(abs(p.x),abs(p.z))/extent);
  float alpha=mix(.22,1.,smoothstep(.0,1.84,depth))+(1.-smoothstep(.0,1.84,depth))*fresnel*.47;
  outColor=vec4(mix(color,horizon,haze),alpha);
}`;
})();
