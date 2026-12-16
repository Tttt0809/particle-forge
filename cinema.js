'use strict';
// 主视图完成后，读取当前帧的副本。只对自然地貌做影调与光晕处理，教学模式保留数值颜色。
window.Lens=class Lens{
  constructor(gl,program){
    this.gl=gl; this.color=gl.createTexture();
    gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D,this.color);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    for(const side of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,side,gl.CLAMP_TO_EDGE);
    this.draw=program(Shaders.skyVs,`#version 300 es
precision highp float;
in vec2 ndc;
out vec4 outColor;
uniform vec2 pixels;
uniform float day,dusk;
uniform sampler2D picture;
const vec3 W=vec3(.2126,.7152,.0722);
// 逐级采样已过滤的高光，避免暗处产生泛白的灰雾。
vec3 glow(vec2 uv,float level){
  vec3 c=textureLod(picture,uv,level).rgb;
  return smoothstep(.57,.94,max(c.r,max(c.g,c.b)))*c;
}
void main(){
  vec2 uv=ndc*.5+.5;
  vec3 col=textureLod(picture,uv,0.).rgb;
  vec3 soft=textureLod(picture,uv,1.35).rgb;
  float lum=dot(col,W);
  vec3 bloom=glow(uv,2.6)*.24+glow(uv,4.15)*.39+glow(uv,5.8)*.37;
  // 局部对比度只恢复细小纹理，强反差处限制锐化，保护天空轮廓。
  col+=clamp(col-soft,-.075,.075)*.26;
  col+=bloom*(1.-col)*(.205+.18*dusk);
  float shadow=1.-smoothstep(.08,.50,lum);
  vec3 cool=vec3(.928,.997,1.044);
  vec3 warm=vec3(1.052,1.017,.964);
  col*=mix(vec3(1.),mix(warm,cool,shadow),day);
  col=clamp(col,0.,1.);
  col=mix(col,col*col*(3.-2.*col),.255*day);
  col+=vec3(.015,.024,.033)*shadow;
  col=mix(vec3(dot(col,W)),col,1.025);
  col*=1.-.105*smoothstep(.30,2.2,dot(ndc,ndc));
  col+=.0034*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5);
  outColor=vec4(col,1.);
}`);
  }
  finish(u,w,h){
    const gl=this.gl;
    gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D,this.color);
    if(this.w!==w||this.h!==h){
      this.w=w;this.h=h;
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB8,w,h,0,gl.RGB,gl.UNSIGNED_BYTE,null);
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST);
    this.draw({...u,picture:10});
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);
  }
};
