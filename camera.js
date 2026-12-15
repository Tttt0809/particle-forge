// 山海之间 · 第一人称相机、观察投影矩阵和地形自适应航拍
(function () {
  'use strict';
  const PI=Math.PI, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const mix=(a,b,t)=>a+(b-a)*t, dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
  const ease=t=>t*t*(3-2*t);
  // Catmull–Rom 样条通过 b 和 c，相邻两段在控制点处共享切线。
  function cubic(a,b,c,d,t) {
    return b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)));
  }
  function sample(track,t) {
    const n=track.length,i=Math.floor(t);
    const at=j=>track[(i+j+n)%n];
    const a=at(-1),b=at(0),c=at(1),d=at(2);
    return b.map((v,k)=>cubic(a[k],v,c[k],d[k],t-i));
  }
  class FlightCamera {
    constructor(canvas) {
      this.canvas=canvas;
      this.keys=new Set();
      this.tour=false;
      this.duration=78;
      this.settings={water:36,maxHeight:180,time:9};
      this.reset();
      if(canvas) this.bind(canvas);
    }
    setWorld(terrain,settings) {
      this.terrain=terrain;this.settings=settings;
      this.size=terrain.size;
      this.limit=this.size*.485;
      this.reset();
    }
    get shot(){return this.tour?Math.min(6,1+Math.floor(this.elapsed/13)):0}
    reset(){
      this.stop();
      this.elapsed=0;this.speed=42;
      const s=(this.size||1024)/1024,h=this.settings.maxHeight||180;
      // 默认机位从山肩俯视湖湾。手动调高水位后同样不会落入水下。
      const alpine=this.settings.preset===0;
      this.pos=alpine?[0,Math.max(.46*h,this.settings.water+29),283*s]:
        [0,Math.max(h*2/3,this.settings.water+44),340*s];
      this.constrain();
      this.yaw=0;
      this.pitch=alpine?Math.atan2(h*.35-this.pos[1],390*s):Math.atan2(Math.max(h*.44,this.settings.water+7)-this.pos[1],440*s);
    }
    overview(){
      this.stop();
      const rect=this.canvas?.getBoundingClientRect?.();
      const aspect=rect&&rect.height?rect.width/rect.height:1;
      this.pos=[0,(this.settings.maxHeight||180)+this.size*1.04/Math.max(.35,Math.min(1,aspect)),this.size*.025];
      this.yaw=0;this.pitch=-PI/2+.025;
      this.constrain();
    }
    stop() {
      this.velocity=[0,0,0];this.keys.clear();this.tour=false;
    }
    input(){
      if(this.tour)this.stop();
      this.onInput?.();
    }
    forward(){
      // 偏航角绕 Y 轴，俯仰角控制视线的垂直分量。
      const c=Math.cos(this.pitch);
      return [Math.sin(this.yaw)*c,Math.sin(this.pitch),-Math.cos(this.yaw)*c];
    }
    view(){
      const f=this.forward();
      const r=[Math.cos(this.yaw),0,Math.sin(this.yaw)];
      // 上向量 = 右向量 × 视线。将世界坐标减相机位置后在新坐标轴上投影。
      const u=[-r[2]*f[1],Math.cos(this.pitch),r[0]*f[1]];
      return new Float32Array([
        r[0],u[0],-f[0],0,
        r[1],u[1],-f[1],0,
        r[2],u[2],-f[2],0,
        -dot(this.pos,r),-dot(this.pos,u),dot(this.pos,f),1
      ]);
    }
    projection(aspect){
      // 前方点在观察空间 z<0。透视除法用 -z 做分母，远处的物体自然缩小。
      const n=.4,f=4200,k=1/Math.tan(28*PI/180);
      return new Float32Array([
        k/Math.max(.01,aspect),0,0,0, 0,k,0,0,
        0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0
      ]);
    }
    ground(x,z){
      const t=this.terrain;
      let y=t.heightAt(x,z);
      // 双线性曲面与三角形平面在陡坡上略有差异。取两种对角线插值的较高值保证安全。
      if(t.heights&&t.n>1){
        const n=t.n,gx=(x/t.size+.5)*(n-1),gz=(z/t.size+.5)*(n-1);
        const i=clamp(Math.floor(gx),0,n-2),j=clamp(Math.floor(gz),0,n-2);
        const u=gx-i,v=gz-j,k=j*n+i,h=t.heights;
        const saddle=h[k]+h[k+n+1]-h[k+1]-h[k+n];
        const uv=saddle>=0?Math.min(u,v):Math.max(0,u+v-1);
        y=Math.max(y,h[k]+(h[k+1]-h[k])*u+(h[k+n]-h[k])*v+saddle*uv);
      }
      return Math.max(y,this.settings.water);
    }
    constrain(){
      if(!this.terrain)return;
      const p=this.pos;
      p[0]=clamp(p[0],-this.limit,this.limit);
      p[2]=clamp(p[2],-this.limit,this.limit);
      const floor=this.ground(p[0],p[2])+2.6;
      p[1]=clamp(p[1],floor,Math.max(3300,floor));
      if(p[1]===floor&&this.velocity[1]<0)this.velocity[1]=0;
      this.pitch=clamp(this.pitch,-PI/2+.018,PI/2-.018);
    }
    update(dt){
      if(!this.terrain||!Number.isFinite(dt)||dt<0)return;
      if(this.tour){
        this.elapsed=(this.elapsed+dt)%this.duration;
        this.follow();return;
      }
      const key=(a,b)=>Number(this.keys.has(a)||this.keys.has(b));
      const f=key('KeyW','ArrowUp')-key('KeyS','ArrowDown');
      const r=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
      const h=key('Space')-key('ShiftLeft','ShiftRight');
      const v=this.forward(),c=Math.cos(this.yaw),s=Math.sin(this.yaw);
      const dir=[f*v[0]+r*c,f*v[1]+h,f*v[2]+r*s];
      const scale=this.speed*(key('ControlLeft','ControlRight')?3:1)/Math.max(1,Math.hypot(...dir));
      // 速度以指数规律向目标趋近，积分得到位移。分短步检查陡坡，避免低帧率时跨过峰顶。
      const count=Math.max(1,Math.ceil(Math.min(dt,1)*Math.max(30,this.speed*1.5)));
      const step=Math.min(dt,1)/count,response=1-Math.exp(-9*step);
      for(let j=0;j<count;j++){
        for(let i=0;i<3;i++){
          const target=dir[i]*scale,delta=target-this.velocity[i];
          this.pos[i]+=target*step-delta*response/9;
          this.velocity[i]+=delta*response;
        }
        this.constrain();
      }
    }
    bind(canvas){
      let drag=null;
      const doc=canvas.ownerDocument,win=doc.defaultView;
      const allowed=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
        'Space','ShiftLeft','ShiftRight','ControlLeft','ControlRight']);
      const clear=()=>{this.keys.clear();this.velocity=[0,0,0];drag=null};
      win.addEventListener('blur',clear);
      doc.addEventListener('visibilitychange',()=>{if(doc.hidden)clear()});
      doc.addEventListener('focusin',e=>{if(e.target.matches?.('input,textarea,select,[contenteditable]'))clear()});
      win.addEventListener('keydown',e=>{
        if(e.code==='Escape'){
          if(this.tour)this.input();
          if(doc.pointerLockElement===canvas)doc.exitPointerLock();
          clear();return;
        }
        if(!allowed.has(e.code)||e.metaKey||e.altKey||e.target.isContentEditable||
          e.target.matches?.('input,select,textarea')||(e.code==='Space'&&e.target.closest?.('button')))return;
        // 加速键可先按下，只有实际移动才会结束自动航拍。
        if(e.code.startsWith('Control')){this.keys.add(e.code);return}
        e.preventDefault();
        if(!e.repeat||this.keys.has(e.code)){
          this.input();this.keys.add(e.code);
          if(e.ctrlKey&&!this.keys.has('ControlRight'))this.keys.add('ControlLeft');
        }
      });
      win.addEventListener('keyup',e=>this.keys.delete(e.code));
      function turn(dx,dy,cam){
        if(!dx&&!dy)return;
        cam.input();
        cam.yaw+=dx*.0035;cam.pitch=clamp(cam.pitch-dy*.0035,-PI/2+.018,PI/2-.018);
      }
      doc.addEventListener('mousemove',e=>{
        if(doc.pointerLockElement===canvas)turn(e.movementX,e.movementY,this);
      });
      doc.addEventListener('pointerlockchange',clear);
      canvas.style.touchAction='none';
      canvas.addEventListener('pointerdown',e=>{
        if(e.button!==0||!e.isPrimary||doc.pointerLockElement===canvas)return;
        if(doc.activeElement!==canvas)doc.activeElement?.blur?.();
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,dist:0};
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove',e=>{
        if(!drag||drag.id!==e.pointerId||doc.pointerLockElement===canvas)return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        drag.x=e.clientX;drag.y=e.clientY;drag.dist+=Math.hypot(dx,dy);
        turn(dx,dy,this);
      });
      canvas.addEventListener('pointercancel',()=>drag=null);
      canvas.addEventListener('pointerup',e=>{
        if(!drag||drag.id!==e.pointerId)return;
        if(drag.dist<=3&&e.pointerType==='mouse'&&canvas.requestPointerLock){
          // 禁止指针锁定的内嵌页面仍然可以拖动画布。
          try{canvas.requestPointerLock()?.catch?.(()=>{})}catch{}
        }
        drag=null;
      });
      canvas.addEventListener('wheel',e=>{
        e.preventDefault();this.input();
        this.speed=clamp(this.speed*Math.exp(-.18*Math.sign(e.deltaY)),6,175);
      },{passive:false});
    }
    toggleTour(){
      if(this.tour){this.stop();return false}
      if(!this.terrain)return false;
      this.stop();
      const doc=this.canvas?.ownerDocument;
      if(doc&&doc.pointerLockElement===this.canvas)doc.exitPointerLock();
      this.route=this.planTour();this.tour=true;this.elapsed=0;this.follow();return true;
    }
    planTour(){
      const terrain=this.terrain,w=this.settings.water,m=this.settings.maxHeight;
      const s=this.size/1024,edge=this.limit;
      const xz=v=>clamp(v,-edge,edge);
      const peak=terrain.peak||[0,m,-270*s];
      // 沿河谷的不同横截面挑选低地，优先接近原有河道并避开陡坡。
      function valley(z,preferred){
        let best=Infinity,x=0;
        for(let i=-150;i<=150;i+=5){
          const h=terrain.heightAt(i*s,z*s);
          const cost=Math.max(0,h-w)*3+.20*(h-w)+.072*Math.abs(i-preferred);
          if(cost<best){x=i*s;best=cost}
        }
        return x;
      }
      const track=[];
      // 轨迹点为 [相机x, 相对陆地或水面的净高, 相机z, 瞄准点x,y,z]。
      const put=(x,h,z,tx,ty,tz)=>track.push([xz(x),h,xz(z),tx,ty,tz]);
      function approach(x,h,z,tx,ty,tz){put(x*s,h,z*s,tx*s,ty,tz*s)}
      // 镜头一，丘陵起飞。每段五个区间，共 30 个控制点。
      const low=Math.max(m*.46,w+12);
      approach(-45,5,300,-36,low,-98);
      approach(-54,14,280,-30,low,-106);
      approach(-67,32,251,-24,low,-113);
      approach(-51,39,218,-16,low,-126);
      approach(-23,20,182,-10,w+16,-132);
      // 镜头二，贴近水面；镜头三，沿谷地穿过两侧山壁。
      const rows=[148,112,76,39,4,-29,-61,-90,-114,-137,-157];
      const river=rows.map((z,i)=>valley(z,[-5,-14,-33,-25,-4,12,16,8,-8,-18,-28][i]));
      for(let i=0;i<10;i++){
        const j=Math.min(10,i+3),height=[7,4.7,4,4,5.2,8,12,14,20,27][i];
        put(river[i],height,rows[i]*s,river[j],w+height*.72,(rows[j]-18)*s);
      }
      // 镜头四，向当前世界最高峰的山脊爬升。靠近边界的峰顶向内偏移环绕中心。
      const radius=122*s,cx=clamp(peak[0],-edge+radius,edge-radius);
      const cz=clamp(peak[2],-edge+radius,edge-radius);
      const side=cx>0?1:-1;
      const focus=[mix(cx,peak[0],.55),Math.max(w+6,peak[1]*.89),mix(cz,peak[2],.55)];
      const orbit=a=>[cx+side*radius*Math.sin(a),cz+radius*Math.cos(a)];
      const first=orbit(1.92);
      for(let i=0;i<5;i++){
        const q=i/5,k=ease(Math.min(1,q*1.7));
        const x=mix(river[10],first[0],q),z=mix(-157*s,first[1],q);
        const clearance=Math.max(28,mix(w+34,peak[1]+36,q)-this.ground(x,z));
        put(x,clearance,z,mix(river[10],focus[0],k),mix(w+26,focus[1],k),mix(-246*s,focus[2],k));
      }
      // 镜头五，太阳西斜，绕峰运行。镜头六，星夜逐渐拉远，然后回到次日清晨。
      for(let i=0;i<6;i++){
        const [x,z]=orbit(1.92-3.3*i/5);
        put(x,Math.max(24,peak[1]+36+i*3-this.ground(x,z)),z,...focus);
      }
      for(const [k,z,h] of [[.19,-42,61],[.55,216,47],[.87,384,-26],[1,350,12]]){
        const px=mix(orbit(-1.38)[0],-38*s,k),pz=z*s;
        put(px,k===1?h:Math.max(12,peak[1]+h-this.ground(px,pz)),pz,
          mix(focus[0],-36*s,k),mix(focus[1],low,k)+m*.25*Math.sin(Math.PI*k),mix(focus[2],-98*s,k));
      }
      // 预采样地表，向前和向后传播必要的最低安全高度，再做平滑。
      // 这样能在高山到来之前抬升，不必每帧跟随每一块碎石上下抖动。
      const per=32,n=track.length*per,route=[];
      for(let i=0;i<n;i++){
        const p=sample(track,i/per);
        p[0]=xz(p[0]);p[2]=xz(p[2]);
        p[1]=this.ground(p[0],p[2])+Math.max(3.5,p[1]);
        route.push(p);
      }
      for(const direction of [1,-1]){
        for(let i=0;i<2*n;i++){
          const j=(i*direction+2*n)%n,k=(j+direction+n)%n;
          route[k][1]=Math.max(route[k][1],route[j][1]-(j>n*.88?3.6:2.15));
        }
      }
      const heights=route.map(p=>p[1]);
      for(let i=0;i<n;i++){
        let y=0;
        for(let j=-9;j<=9;j++)y+=(10-Math.abs(j))*heights[(i+j+n)%n];
        route[i][1]=Math.max(y/100,heights[i]-1.3);
      }
      // 先将相邻视线角展开到同一圈，再在时间窗内平滑方向。
      // 特别是峰顶偏离山脊时，镜头不会因为经过瞄准点而突然掉头。
      const angles=route.map(([x,y,z,tx,ty,tz])=>[
        Math.atan2(tx-x,z-tz),Math.atan2(ty-y,Math.hypot(tx-x,tz-z))
      ]);
      for(let i=0;i<n;i++){
        const p=route[i];
        let yaw=0,pitch=0,total=0,last=angles[(i+n-30)%n][0];
        for(let j=-30;j<=30;j++){
          const [a,b]=angles[(i+j+n)%n],weight=31-Math.abs(j);
          last+=Math.atan2(Math.sin(a-last),Math.cos(a-last));
          yaw+=last*weight;pitch+=b*weight;total+=weight;
        }
        yaw/=total;pitch/=total;
        p[3]=p[0]+100*Math.sin(yaw);
        p[4]=p[1]+100*Math.tan(clamp(pitch,-1.3,1.3));
        p[5]=p[2]-100*Math.cos(yaw);
      }
      return route;
    }
    follow(){
      const phase=this.elapsed/this.duration;
      const [x,y,z,tx,ty,tz]=sample(this.route,phase*this.route.length);
      this.pos=[x,y,z];this.constrain();
      // 以瞄准点构造视线；绕过 ±π 时取较小的转角。
      const dx=tx-x,dz=tz-z,delta=Math.atan2(dx,-dz)-this.yaw;
      this.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta));
      this.pitch=clamp(Math.atan2(ty-this.pos[1],Math.hypot(dx,dz)),-1.46,1.46);
      // 连续插值到次日清晨，最后再把时间映射回 24 小时制。
      const hours=[6.6,8.7,10.8,13,16,18.7,30.6];
      const k=Math.floor(phase*6),deltaHour=phase*6-k;
      this.settings.time=mix(hours[k],hours[k+1],k===5?ease(deltaHour):deltaHour)%24;
    }
  }
  if(typeof window!=='undefined')window.FlightCamera=FlightCamera;
  if(typeof module!=='undefined'&&module.exports)module.exports=FlightCamera;
})();
