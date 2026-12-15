'use strict';
(()=>{
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const normalize=a=>{const d=Math.hypot(...a)||1;return a.map(v=>v/d)};
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const mix=(a,b,t)=>a.map((f,i)=>f+(b[i]-f)*t);
const smooth=(a,b,x)=>{let u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u)};
const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
function mul(a,b){
  const c=new Float32Array(16);
  for(let j=0;j<16;j+=4)for(let i=0;i<4;i++)
    c[j+i]=a[i]*b[j]+a[i+4]*b[j+1]+a[i+8]*b[j+2]+a[i+12]*b[j+3];
  return c;
}
// 日出和日落前后的光色连续变化，太阳和月亮从相反方向照射。
function sunlight(s){
  const angle=Math.PI*(s.time-6.3)/12,azi=s.azimuth*Math.PI/180;
  const x=-Math.cos(angle),z=-.62*Math.sin(angle);
  const sun=normalize([x*Math.cos(azi)-z*Math.sin(azi),.785*Math.sin(angle),z*Math.cos(azi)+x*Math.sin(azi)]);
  const day=smooth(-.215,.175,sun[1]),dusk=1-smooth(.025,.29,Math.abs(sun[1]));
  const moon=1-smooth(-.29,-.09,sun[1]);
  const lightDir=sun[1]<-.09?sun.map(v=>-v):sun;
  const zenith=mix(mix([.009,.027,.094],[.075,.323,.617],day),[.22,.173,.38],dusk*.71);
  const horizon=mix(mix([.053,.114,.196],[.797,.89,.96],day),[1.,.511,.266],dusk*.94);
  const sunTint=mix([1.26,.52,.205],[1.085,1.02,.92],smooth(-.02,.59,sun[1])).map(v=>v*smooth(-.096,.102,sun[1]));
  const tint=[1,3,5].map(i=>parseInt(s.fogColor.slice(i,i+2),16)/255);
  const skyFog=mix(horizon,tint,.45*day);
  return {sun,day,dusk,moon,lightDir,zenith,horizon,sunTint,skyFog};
}
// 正交光源相机。深度随光线方向增加，矩阵覆盖整张地形。
function sunMatrix(dir,s){
  const r=normalize(cross([0,1,0],dir)),u=cross(dir,r);
  const radius=Math.hypot(.72*s.size,s.maxHeight*.5);
  const m=new Float32Array(16);
  for(let i=0;i<3;i++){m[i*4]=r[i]/radius;m[i*4+1]=u[i]/radius;m[i*4+2]=-dir[i]/radius}
  for(let i=0;i<3;i++)m[12+i]=-m[4+i]*s.maxHeight*.5;
  m[15]=1;return m;
}
// 程序化针叶林。每棵松树用三组交叉的立面，枝冠边缘在片元阶段裁出。
const pineVS='#version 300 es\n'+Shaders.common+`
layout(location=0) in vec4 root;
out vec2 uv;
out vec3 p;
out float tone;
void main(){
  const vec2 quad[6]=vec2[6](vec2(-1,0),vec2(1,0),vec2(1,1),vec2(1,1),vec2(-1,1),vec2(-1,0));
  uv=quad[gl_VertexID%6];
  tone=fract(root.w*17.);
  float a=float(gl_VertexID/6)*1.0472+tone*6.28;
  p=root.xyz+vec3(cos(a)*uv.x*.28,uv.y,sin(a)*uv.x*.28)*root.w;
  gl_Position=vp*vec4(p,1.);
}`;
const pineFS='#version 300 es\n'+Shaders.common+`
in vec2 uv;
in vec3 p;
in float tone;
uniform float snow;
out vec4 col;
void main(){
  float x=abs(uv.x),y=uv.y;
  float branch=fract(y*9.+.17*uv.x+tone);
  float width=pow(max(0.,1.-y),.74)*(.93-.35*branch+.13*sin(y*109.+tone));
  if((x>width||y<.11)&&x>.052)discard;
  vec3 c=mix(vec3(.026,.102,.086),vec3(.22,.321,.168),tone*.66+.34*y);
  c=mix(c,vec3(.78,.85,.87),smoothstep(snow-.1,snow,p.y/peak)*y);
  c*=mix(vec3(.06,.11,.24),vec3(1.),day)*(.86+.28*uv.x*lightDir.x);
  col=vec4(air(c,p),1.);
}`;
class LandscapeRenderer{
  constructor(canvas){
    const gl=this.gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:false});
    if(!gl)throw Error('当前浏览器未开启 WebGL 2.0，请使用启用图形加速的 Edge 或 Chrome。');
    function program(v,f){
      const p=gl.createProgram();
      for(const [type,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
        const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(p,shader);gl.deleteShader(shader);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      const uniforms=[];
      for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
        const {name,type}=gl.getActiveUniform(p,i);
        const fn=type===gl.FLOAT?'uniform1f':type===gl.FLOAT_VEC3?'uniform3fv':type===gl.FLOAT_VEC2?'uniform2fv':type===gl.FLOAT_MAT4?'uniformMatrix4fv':'uniform1i';
        uniforms.push([name,fn,gl.getUniformLocation(p,name)]);
      }
      return values=>{
        gl.useProgram(p);
        for(const [key,fn,loc] of uniforms){
          if(values[key]===undefined)throw Error('缺少着色器参数 '+key);
          if(fn==='uniformMatrix4fv')gl.uniformMatrix4fv(loc,false,values[key]);
          else gl[fn](loc,values[key]);
        }
      };
    }
    this.land=program(Shaders.landVs,Shaders.landFs);
    this.sky=program(Shaders.skyVs,Shaders.skyFs);
    this.water=program(Shaders.waterVs,Shaders.waterFs);
    this.depth=program(Shaders.shadowVs,Shaders.shadowFs);
    this.pines=program(pineVS,pineFS);
    const texture=(unit,filter,wrap=gl.CLAMP_TO_EDGE)=>{
      gl.activeTexture(gl.TEXTURE0+unit);
      const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
      for(const param of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,filter);
      for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,wrap);
      return t;
    };
    const random=new Uint8Array(256*256);
    let state=19;
    for(let i=0;i<random.length;i++){state=(Math.imul(state,1664525)+1013904223)>>>0;random[i]=state>>>24}
    texture(0,gl.LINEAR,gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,random);
    this.shadowFBO=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFBO);
    const depthTex=texture(1,gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,1536,1536);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depthTex,0);
    gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);this.checkFBO();
    this.reflectionFBO=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.reflectionFBO);
    this.mirrorTex=texture(2,gl.LINEAR);
    this.zBuffer=gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER,this.zBuffer);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.zBuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.mirrorTex,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    this.heightTex=texture(3,gl.NEAREST);
    this.treeVAO=gl.createVertexArray();gl.bindVertexArray(this.treeVAO);
    this.treeBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.treeBuffer);
    gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(0);gl.vertexAttribDivisor(0,1);
    gl.bindVertexArray(null);
  }
  checkFBO(){
    if(this.gl.checkFramebufferStatus(this.gl.FRAMEBUFFER)!==this.gl.FRAMEBUFFER_COMPLETE)
      throw Error('当前设备无法建立离屏帧缓冲');
  }
  resize(scale=1){
    const gl=this.gl,c=gl.canvas;
    const ratio=scale*Math.min(devicePixelRatio,1.6,2200/Math.max(innerWidth,innerHeight));
    const w=Math.max(1,Math.round(c.clientWidth*ratio)),h=Math.max(1,Math.round(c.clientHeight*ratio));
    if(this.rw&&w===c.width&&h===c.height)return;
    c.width=w;c.height=h;this.rw=Math.max(1,w>>1);this.rh=Math.max(1,h>>1);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.mirrorTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,this.rw,this.rh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindRenderbuffer(gl.RENDERBUFFER,this.zBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,this.rw,this.rh);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.reflectionFBO);this.checkFBO();gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  setWorld(t,s){
    const gl=this.gl;
    if(this.gpu)this.gpu.dispose();
    this.gpu=new TerrainGPU(gl,t);
    this.shadowKey=null;this.prevMirror=null;
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,this.heightTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,t.n,t.n,0,gl.RED,gl.FLOAT,t.heights);
    this.forest(t,s);
  }
  forest(t,s){
    const data=[],gl=this.gl;
    let seed=Number(s.seed)>>>0;
    const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
    for(let i=0;i<25500;i++){
      const x=(rand()-.5)*t.size,z=(rand()-.5)*t.size,y=t.heightAt(x,z);
      const height=2.6+rand()*6.1,k=rand();
      const coverage=.52+.25*Math.sin(x*.041+Math.sin(z*.085))+.3*Math.sin(z*.071+x*.021)+.16*Math.sin(x*.18-z*.15);
      if(k>coverage*(s.preset===1 ? .12 : s.preset===5 ? .16 : 1)||y<s.water+1.1||y>Math.min(s.snow-.07,s.rock-.04)*s.maxHeight)continue;
      if(Math.hypot(t.heightAt(x+2,z)-y,t.heightAt(x,z+2)-y)>1.5)continue;
      data.push(x,y-.66,z,height);
    }
    this.treeCount=data.length/4;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.treeBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
  }
  pass(u,s,mirror){
    const gl=this.gl;
    gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(null);
    if(s.mode===4){gl.clearColor(.022,.055,.084,1);gl.clear(gl.COLOR_BUFFER_BIT)}
    else{this.sky(u);gl.drawArrays(gl.TRIANGLES,0,3)}
    gl.enable(gl.DEPTH_TEST);this.land(u);
    if(s.mode===4){
      // 先只写深度，防止近山遮挡的背面网格透出来干扰课堂观察。
      gl.colorMask(false,false,false,false);
      gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);
      this.gpu.draw(u.vp,u.eye,s.culling,s.lod,false);
      gl.disable(gl.POLYGON_OFFSET_FILL);gl.colorMask(true,true,true,true);
    }
    const stats=this.gpu.draw(u.vp,u.eye,s.culling,s.lod,s.mode===4);
    if(s.mode===0&&s.forest&&this.treeCount){
      this.pines(u);gl.bindVertexArray(this.treeVAO);
      gl.drawArraysInstanced(gl.TRIANGLES,0,18,this.treeCount);gl.bindVertexArray(null);
    }
    return stats;
  }
  render(s,cam,clockSec){
    const pose=[...cam.pos,cam.yaw,cam.pitch].join(',');
    if(this.pose!==pose)this.motionTime=clockSec;
    this.pose=pose;
    const motion=cam.tour||s.cycle||clockSec-this.motionTime<.4;
    this.resize(!this.captureFull&&this.slow&&motion ? .58 : 1);
    const gl=this.gl,w=gl.canvas.width,h=gl.canvas.height;
    const view=cam.view(),projection=cam.projection(w/h),vp=mul(projection,view);
    const light=sunlight(s),lightVP=sunMatrix(light.lightDir,s);
    const u={...s,...light,lightVP,clockSec,view,projection,vp,model:identity,mirror:identity,eye:cam.pos,
      forwardV:[-view[2],-view[6],-view[10]],rightV:[view[0]/projection[0],view[4]/projection[0],view[8]/projection[0]],
      upV:[view[1]/projection[5],view[5]/projection[5],view[9]/projection[5]],extent:s.size,peak:s.maxHeight,
      lowFog:s.valley?s.lowFog:0,ice:s.preset===5?1:0,ocean:s.preset===4?1:0,reflectOn:+s.reflections,shadows:+(s.shadows&&s.lighting),
      pixels:[w,h],reflection:0,grain:0,depths:1,mirrored:2,heightTex:3};
    // 地形和太阳未变化时，阴影直接复用，省去额外的深度绘制。
    const key=s.time.toFixed(2)+'/'+s.azimuth;
    if(u.shadows&&s.mode===0&&this.shadowKey!==key){
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFBO);gl.viewport(0,0,1536,1536);
      gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.clear(gl.DEPTH_BUFFER_BIT);
      this.depth(u);this.gpu.draw(lightVP,cam.pos,false,false,false);
      this.shadowKey=key;
    }
    // 相机静止时只需低频刷新云的倒影，水波仍按每帧扰动。
    const reflectedKey=pose+'|'+w+'x'+h+'|'+JSON.stringify(s);
    if(s.waterOn&&s.reflections&&s.mode===0&&
       (reflectedKey!==this.prevMirror||clockSec-this.mirrorTime>.16)){
      this.prevMirror=reflectedKey;this.mirrorTime=clockSec;
      // 将世界绕水平面镜像。镜像相机只绘制水面以上的几何体。
      const mirror=identity.slice();mirror[5]=-1;mirror[13]=2*s.water;
      const eye=[cam.pos[0],2*s.water-cam.pos[1],cam.pos[2]];
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.reflectionFBO);gl.viewport(0,0,this.rw,this.rh);
      this.pass({...u,eye,mirror,vp:mul(vp,mirror),reflection:1},s,true);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);
    const stats=this.pass(u,s,false);
    if(s.waterOn&&s.mode===0){
      this.water(u);gl.bindVertexArray(null);gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES,0,120*120*6);gl.disable(gl.BLEND);
    }
    return stats;
  }
}
window.LandscapeRenderer=LandscapeRenderer;
})();