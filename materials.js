'use strict';
// 一张二维纹理数组保存两种岩石的反照率、切线空间法线，以及草甸的反照率与遮蔽度。
// 每层相同大小，每次换种子仍然共用。浏览器解码期间使用中性占位色。
window.AlpineMaterials=class AlpineMaterials{
  constructor(gl){
    const tex=gl.createTexture();
    const bind=()=>{gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D_ARRAY,tex)};
    bind();
    const target=gl.TEXTURE_2D_ARRAY;
    const files=['rock_face_diff','rock_face_nor_gl','rock_boulder_dry_diff','rock_boulder_dry_nor_gl','aerial_grass_rock_diff','aerial_grass_rock_arm'];
    gl.texImage3D(target,0,gl.RGBA8,1,1,6,0,gl.RGBA,gl.UNSIGNED_BYTE,
      new Uint8Array([97,70,49,255,128,128,255,255,168,155,140,255,128,128,255,255,114,97,36,255,137,206,2,255]));
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    const af=gl.getExtension('EXT_texture_filter_anisotropic');
    if(af)gl.texParameterf(target,af.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(af.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.ready=Promise.all(files.map(async name=>{
      const image=new Image(); image.src=window.alpineMaps[name]; await image.decode();
      return image;
    })).then(images=>{
      if(gl.isContextLost())return;
      bind();
      gl.texImage3D(target,0,gl.RGBA8,1024,1024,6,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      // 图像的第一行在顶部。采样时翻转 v，保留 OpenGL 法线贴图的绿色通道方向。
      const conv=gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
      for(let i=0;i<images.length;i++)gl.texSubImage3D(target,0,0,0,i,1024,1024,1,gl.RGBA,gl.UNSIGNED_BYTE,images[i]);
      gl.generateMipmap(target);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,conv);
      gl.activeTexture(gl.TEXTURE0);
      this.loaded=true;
    }).catch(err=>{console.warn('表面贴图未能解码，保留程序化明暗。',err)});
  }
};
