'use strict';
// 正交轨道相机。r,u,n 构成从世界空间到相机空间的正交基。
class Orbit {
  constructor(){this.reset()}
  reset(){this.yaw=0;this.pitch=.98;this.zoom=1}
  fit(w,h,game){
    this.w=w;this.h=h;
    const a=this.yaw,b=this.pitch;
    const s=Math.sin(a),c=Math.cos(a),j=Math.sin(b),k=Math.cos(b);
    this.r=[c,0,-s];this.u=[-s*j,k,-c*j];this.n=[s*k,j,c*k];
    this.center=[(game.w-1)/2,-.14,(game.h-1)/2];
    const wide=w/h>1.43&&w>960,phone=w<=760,short=h<=540&&w>h;
    const top=short?48:phone?Math.min(180,h*.26):wide?76:135;
    const bottom=short?42:phone?92:80;
    this.scale=this.zoom*Math.min(w*(wide?.72:.955)/(game.w+.42),Math.max(h*.48,h-top-bottom)/(game.h*.83+1.26));
    this.cy=(h+top-bottom)*.5;
    // 顶点着色器使用的正交投影和观察矩阵的乘积。
    this.vp=clipMatrix(this.r,this.u,this.n,this.center,this.scale*2/w,this.scale*2/h,1-2*this.cy/h);
  }
  pick(x,y){
    // 正交相机每条拾取射线均平行于 -n，求射线与 y=0 的地面交点。
    const v=(this.cy-y)/this.scale,h=(x-this.w/2)/this.scale;
    const p=this.center.map((f,i)=>f+this.r[i]*h+this.u[i]*v);
    return {x:Math.round(p[0]-this.n[0]*p[1]/this.n[1]),z:Math.round(p[2]-this.n[2]*p[1]/this.n[1])};
  }
}
function clipMatrix(r,u,n,center,sx,sy,y0=0){
  const m=[];
  for(let i=0;i<3;i++)m.push(r[i]*sx,u[i]*sy,-n[i]/48,0);
  m.push(-V3.dot(center,r)*sx,y0-V3.dot(center,u)*sy,V3.dot(center,n)/48,1);
  return new Float32Array(m);
}
const sceneVert=`#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in float emit;
uniform mat4 vp,light;
out vec3 rgb,shadowCoord;
out float y;
void main(){
  gl_Position=vp*vec4(pos,1);
  shadowCoord=(light*vec4(pos,1)).xyz*.5+.5;
  float sun=max(0.,dot(normal,normalize(vec3(-.64,1.,.46))));
  float rim=max(0.,dot(normal,normalize(vec3(.6,.2,-1.))));
  vec3 diffuse=vec3(.53,.58,.76)+normal.y*.13+sun*vec3(.55,.49,.33)+rim*vec3(.08,.18,.32);
  rgb=mix(color*diffuse,color,emit);
  y=pos.y;
  if(emit>.5)shadowCoord.z=-1.;
}`;
const sceneFrag=`#version 300 es
precision highp float;
uniform highp sampler2DShadow depths;
in vec3 rgb,shadowCoord;
in float y;
out vec4 frag;
void main(){
  vec3 sc=shadowCoord;
  float shade=0.;
  if(sc.z>0. && all(lessThan(abs(sc.xy-.5),vec2(.499)))){
    sc.z-=.00038;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
      shade+=1.-texture(depths,sc+vec3(vec2(i,j)/1536.,0.));
  }
  vec3 col=rgb*(vec3(1.)-vec3(.37,.32,.2)*shade/9.);
  col=mix(col,vec3(.055,.12,.23),smoothstep(.36,3.1,-y)*.92);
  frag=vec4(col,1);
}`;
const skyVert=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,.9999,1.);
}`;
const skyFrag=`#version 300 es
precision highp float;
in vec2 uv;
uniform float time;
uniform vec3 tint;
out vec4 frag;
float rand(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43104.5);}
void main(){
  vec2 p=uv-.5;
  float lum=max(0.,1.-length(p*vec2(1.36,1.85)));
  vec3 col=vec3(.025,.06,.14)+tint*lum;
  vec2 v=gl_FragCoord.xy/46.;
  float s=rand(floor(v));
  float d=length(fract(v)-vec2(.17+.66*s,.15+.7*rand(floor(v)-20.)));
  col+=vec3(.48,.78,.98)*(.55+.45*sin(time*1.7+300.*s))*(1.-smoothstep(.0,.036,d))*step(.64,s);
  frag=vec4(col,1.);
}`;
const glowVert=`#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in float size;
layout(location=2) in vec3 col;
layout(location=3) in float energy;
uniform mat4 vp;
uniform float scale;
out vec3 rgb;
void main(){gl_Position=vp*vec4(pos,1);gl_PointSize=scale*size;rgb=col*energy;}`;
const glowFrag=`#version 300 es
precision mediump float;
in vec3 rgb;
out vec4 frag;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float a=max(0.,1.-length(p));
  frag=vec4(rgb*a*a*a,1.);
}`;
class Renderer{
  constructor(canvas){
    const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
    if(!gl)throw new Error('未启用 WebGL 2.0，请使用开启图形加速的 Edge 或 Chrome。');
    this.gl=gl; this.camera=new Orbit();
    const compile=(type,src)=>{
      let shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    function program(v,f){
      const p=gl.createProgram();
      gl.attachShader(p,compile(gl.VERTEX_SHADER,v));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
      const uniforms={};
      for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
        const name=gl.getActiveUniform(p,i).name;uniforms[name]=gl.getUniformLocation(p,name);
      }
      return {p,...uniforms};
    }
    this.sky=program(skyVert,skyFrag);
    this.main=program(sceneVert,sceneFrag);
    this.glow=program(glowVert,glowFrag);
    this.shadow=program(`#version 300 es
      layout(location=0)in vec3 pos;uniform mat4 light;
      void main(){gl_Position=light*vec4(pos,1.);}`,`#version 300 es
      precision mediump float;void main(){}`);
    function buffer(layout){
      const vao=gl.createVertexArray(),vbo=gl.createBuffer();
      gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
      const stride=layout.reduce((s,a)=>s+a,0);
      let start=0;
      layout.forEach((size,i)=>{
        gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,stride*4,start*4);start+=size;
      });
      return {vao,vbo,stride};
    }
    this.stage=buffer([3,3,3,1]);this.actors=buffer([3,3,3,1]);this.halos=buffer([3,1,3,1]);
    this.frame=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);
    this.depth=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.depth);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,1536,1536);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.depth,0);
    gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('阴影贴图初始化失败');
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  upload(obj,data,once=false){
    const gl=this.gl; gl.bindVertexArray(obj.vao);gl.bindBuffer(gl.ARRAY_BUFFER,obj.vbo);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),once?gl.STATIC_DRAW:gl.DYNAMIC_DRAW);
    obj.count=data.length/obj.stride;
  }
  draw(obj,mode=this.gl.TRIANGLES){
    this.gl.bindVertexArray(obj.vao);this.gl.drawArrays(mode,0,obj.count);
  }
  build(game){
    this.camera.reset();
    const gl=this.gl, board=buildWorld(game);
    this.lamps=board.lights;this.upload(this.stage,board.data,true);
    const n=V3.unit([-.64,1,.46]),r=V3.unit(V3.cross([0,1,0],n)),u=V3.cross(n,r);
    this.light=clipMatrix(r,u,n,[(game.w-1)/2,0,(game.h-1)/2],.085,.085);
    // 固定光源与地形只需在关卡变化时渲染一次深度。
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);gl.viewport(0,0,1536,1536);
    gl.enable(gl.DEPTH_TEST);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(this.shadow.p);
    gl.uniformMatrix4fv(this.shadow.light,false,this.light);this.draw(this.stage);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  paint(game,t,motion){
    const gl=this.gl,c=gl.canvas,cam=this.camera,w=c.clientWidth,h=c.clientHeight;
    const ratio=Math.min(devicePixelRatio||1,1.7,2100/Math.max(w,h));
    if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){
      c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);
    }
    cam.fit(w,h,game);
    gl.viewport(0,0,c.width,c.height);gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);gl.useProgram(this.sky.p);
    gl.uniform1f(this.sky.time,t);gl.uniform3fv(this.sky.tint,[[.06,.23,.32],[.2,.14,.32],[.06,.18,.38]][game.level]);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);gl.useProgram(this.main.p);
    gl.uniformMatrix4fv(this.main.vp,false,cam.vp);gl.uniformMatrix4fv(this.main.light,false,this.light);
    this.draw(this.stage);
    const actors=animate(game,t,motion);
    this.upload(this.actors,actors.data);this.draw(this.actors);
    gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
    gl.useProgram(this.glow.p);gl.uniformMatrix4fv(this.glow.vp,false,cam.vp);
    gl.uniform1f(this.glow.scale,cam.scale*ratio);
    this.upload(this.halos,this.lamps.concat(actors.lights));this.draw(this.halos,gl.POINTS);
    gl.disable(gl.BLEND);
  }
}