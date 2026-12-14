'use strict';
// 三维坐标与模型矩阵。矩阵按列存储，右乘子节点的局部变换。
const V3 = {
  sub:(a,b)=>a.map((x,i)=>x-b[i]),
  cross:([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x],
  dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  unit:v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d)}
};
const TAU=Math.PI*2;
const Mat = {
  create(x=0,y=0,z=0,ry=0,rx=0,rz=0){
    const a=Math.cos(ry),b=Math.sin(ry),c=Math.cos(rx),d=Math.sin(rx),e=Math.cos(rz),f=Math.sin(rz);
    return [a*e+b*d*f,c*f,a*d*f-b*e,0, b*d*e-a*f,c*e,b*f+a*d*e,0, b*c,-d,a*c,0, x,y,z,1];
  },
  mul(a,b){
    const m=[];
    for(let j=0;j<16;j+=4) for(let i=0;i<4;i++)
      m.push(a[i]*b[j]+a[i+4]*b[j+1]+a[i+8]*b[j+2]+a[i+12]*b[j+3]);
    return m;
  },
  point:(m,[x,y,z])=>[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]
};
const colors=new Map();
function color(c){
  if(Array.isArray(c)) return c;
  if(!colors.has(c)) colors.set(c,[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255));
  return colors.get(c);
}
function tint(c,t){return color(c).map(v=>v*t)}
// 一个 Mesh 合并许多物体的三角形，静态场景只需上传一次。
class Mesh{
  constructor(){this.m=Mat.create();this.data=[];this.lights=[]}
  group(m,draw){
    const parent=this.m;
    this.m=Mat.mul(parent,m);
    draw();
    this.m=parent;
  }
  face(points,c,unlit=0){
    const a=points.map(p=>Mat.point(this.m,p));
    const normal=V3.unit(V3.cross(V3.sub(a[1],a[0]),V3.sub(a[2],a[0])));
    const rgb=color(c);
    for(let i=1;i<a.length-1;i++) for(const p of [a[0],a[i],a[i+1]])
      this.data.push(...p,...normal,...rgb,unlit);
  }
  // 沿竖直方向把各层轮廓连成封闭立体，顶面从上方观察按逆时针排列。
  loft(rings,c,lit=0){
    const first=rings[0],last=rings[rings.length-1];
    this.face(first.slice().reverse(),c,lit);
    for(let k=1;k<rings.length;k++){
      const lo=rings[k-1],hi=rings[k];
      for(let i=0;i<lo.length;i++){
        const j=(i+1)%lo.length;
        this.face([lo[i],lo[j],hi[j],hi[i]],c,lit);
      }
    }
    this.face(last,c,lit);
  }
  box(x,y,z,w,h,d,c,b=0,lit=0){
    const u=w/2,v=d/2,r=Math.min(b,u*.85,v*.85,h*.44);
    const ring=(dy,i)=> {
      const a=u-i,q=v-i,s=r*.75;
      return (r?[[a,q-s],[a,-q+s],[a-s,-q],[-a+s,-q],[-a,-q+s],[-a,q-s],[-a+s,q],[a-s,q]]:
        [[a,q],[a,-q],[-a,-q],[-a,q]]).map(([p,t])=>[x+p,y+dy,z+t]);
    };
    this.loft(r?[ring(-h/2,0),ring(h/2-r,0),ring(h/2,r)]:[ring(-h/2,0),ring(h/2,0)],c,lit);
  }
  cone(x,y,z,base,top,h,c,n=8,lit=0){
    const ring=(dy,r)=>Array.from({length:n},(_,i)=>[x+Math.cos(i*TAU/n)*r,y+dy,z-Math.sin(i*TAU/n)*r]);
    this.loft([ring(-h/2,base),ring(h/2,Math.max(top,.0001))],c,lit);
  }
  disc(x,y,z,r,c,n=20){
    this.face(Array.from({length:n},(_,i)=>[x+Math.cos(i*TAU/n)*r,y,z-Math.sin(i*TAU/n)*r]),c,1);
  }
  ring(x,y,z,r,s,c,n=32,lit=1){
    const pt=(i,d)=>[x+d*Math.cos(i*TAU/n),y,z-d*Math.sin(i*TAU/n)];
    for(let i=0;i<n;i++)this.face([pt(i,r),pt(i+1,r),pt(i+1,s),pt(i,s)],c,lit);
  }
  glow(x,y,z,r,c,power=.6){
    this.lights.push(...Mat.point(this.m,[x,y,z]),r,...color(c),power);
  }
}