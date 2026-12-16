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
      this.pos=alpine?[-73*s,Math.max(.45*h,this.settings.water+29),273*s]:
        [0,Math.max(h*2/3,this.settings.water+44),340*s];
      this.constrain();
      if(alpine&&this.terrain.trees&&this.settings.forest){
        // 任意种子都检查机位前方的树梢，必要时抬高观察点。
        const trees=this.terrain.trees;
        for(let i=0;i<trees.length;i+=8){
          const dx=trees[i]-this.pos[0],dz=this.pos[2]-trees[i+2];
          if(dz>-3&&dz<15&&Math.abs(dx-.165*dz)<.32*Math.max(dz,0)+3)
            this.pos[1]=Math.max(this.pos[1],trees[i+1]+trees[i+3]+1.7);
        }
      }
      this.yaw=alpine?.165:0;
      this.pitch=alpine?Math.atan2(h*.294-this.pos[1],390*s):Math.atan2(Math.max(h*.44,this.settings.water+7)-this.pos[1],440*s);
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
      const t=this.terrain,s=this.settings,w=s.water,m=s.maxHeight;
      const scale=t.size/1024,edge=this.limit/scale,rad=PI/180;
      const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
      // 水平方向统一在 1024 的参考尺度里构图，最后再变回真实世界坐标。
      const h=(x,z)=>this.ground(x*scale,z*scale);
      const peak=t.peak||[0,m,-230*scale];
      const px=peak[0]/scale,pz=peak[2]/scale,py=Math.max(peak[1],w+4);

      // 将渲染器的树木实例按水平坐标分桶，提前检查未来航线，避免视线被树冠突然挡住。
      const tops=new Float32Array(256*256);
      if(s.forest&&t.trees){
        const trees=t.trees;
        for(let i=0;i<trees.length;i+=8){
          const u=Math.floor(trees[i]/scale/4+128),v=Math.floor(trees[i+2]/scale/4+128);
          const k=u+v*256;
          tops[k]=Math.max(tops[k],trees[i+1]+trees[i+3]);
        }
      }
      const crown=(x,z)=>{
        const k=Math.floor(x/4+128)+Math.floor(z/4+128)*256;
        let top=0;
        for(let i=-256;i<=256;i+=256)for(let j=-1;j<=1;j++)top=Math.max(top,tops[k+i+j]);
        return top;
      };
      // 在两岸开阔的草坡上找起飞点，优先选择朝湖面缓降、前方可见山脊的林间空地。
      let start=Infinity,ax=64,az=318;
      for(let x=-156;x<=156;x+=6)for(let z=282;z<=366;z+=6){
        const y=h(x,z);
        let cost=Math.abs(x-68)*.049+Math.abs(z-318)*.035+Math.abs(y-m*.36)*.08;
        if(y<w+4||y>m*((s.rock||.57)-.04))cost+=24;
        for(let d=-16;d<=36;d+=4){
          const u=x-d*x*.004,v=z-d;
          const rise=h(u,v)-y;
          cost+=Math.abs(rise+d*.09)*.16+Math.max(0,rise-.2*Math.abs(d));
          cost+=Math.max(0,crown(u,v)-y-Math.abs(d)*.16)*.38;
        }
        cost+=Math.abs(h(x-4,z)-h(x+4,z))*.54;
        if(cost<start){start=cost;ax=x;az=z}
      }
      // 逐个横截面选低地。上一段位置也参与打分，避免相机在两条支谷间横跳。
      let last=ax*.32;
      function channel(z,prefer){
        let cost=Infinity,x=last;
        for(let i=-148;i<=148;i+=4){
          if(Math.abs(i-last)>44)continue;
          const y=t.heightAt(i*scale,z*scale);
          const test=Math.max(0,y-w+2)*1.7+.098*Math.abs(i-prefer)+.062*Math.abs(i-last)
            +.026*(y-w)+.6*Math.max(0,crown(i,z)-w);
          if(test<cost){x=i;cost=test}
        }
        last=x;return x;
      }
      const track=[];
      // 控制点依次保存位置、偏航角和俯仰角。每段五个样条区间，持续 13 秒。
      function put(x,y,z,yaw,pitch){
        track.push([clamp(x,-edge,edge),y,clamp(z,-edge,edge),yaw*rad,pitch*rad]);
      }
      const dawn=clamp(-ax*.18,-23,23);
      const y0=h(ax,az),rise=Math.max(y0+17,m*.48,w+28);
      // ① 刚越过草尖时略向下看，抬升后让湖汊从林梢后面显现。
      put(ax,y0+3.3,az,dawn,-4);
      put(ax*.9,y0+5,az-19,dawn,-1);
      put(ax*.74,rise,az-48,dawn*.88,-3);
      put(ax*.52,rise+3,az-79,dawn*.79,-5.2);
      put(ax*.29,mix(rise,w,.43),az-111,dawn*.64,-4.4);
      // ② 飞越水面的小岛，③ 贴着湖岸切入狭谷，开始沿山脊抬升。
      const rows=[164,133,101,66,34,5,-21,-48,-72,-94];
      const river=rows.map((z,i)=>channel(z,[6,-7,-15,-20,-12,4,26,45,49,52][i]));
      const exitX=s.preset===2?channel(-178,0):river[9];
      for(let i=0;i<10;i++){
        const j=Math.min(i+3,9),heading=Math.atan2(river[j]-river[i],Math.max(45,rows[i]-rows[j]))/rad;
        const lift=[10,4.8,3.8,4,5,8,13,24,43,62][i];
        const approach=mix([-10,-8,-3,6,18,22,18,8,0,0][i],heading,.32);
        // 狭长峡湾的谷口可能偏向侧面，提前对准出口。
        const yaw=s.preset===2?mix(approach,Math.atan2(exitX-river[i],178+rows[i])/rad,ease(i/9)):approach;
        put(river[i],w+(i<6?lift:lift*m/180),rows[i],yaw,[2.5,5.5,5,3,5,6,7,7,7,5][i]);
      }
      // ④ 从谷内沿最高峰的一侧爬升。转弯前就开始抬头，让出山顶与天空。
      // 峰顶靠近边界时，绕行弧线向地图中心收缩，避免镜头越过边界。
      const side=px<river[9]?1:-1;
      const angle=Math.min(155,Math.acos(clamp((-edge+14-pz)/138,-1,.47))/rad);
      const offset=clamp((river[9]-px)*side,70,145);
      const span=clamp(py-w,48,300);
      const focus=(x,y,z,amount)=>{
        const dx=px-x,dz=z-pz;
        const yaw=Math.atan2(dx,dz)/rad;
        const pitch=Math.atan2(py-y,Math.hypot(dx,dz)*scale)/rad;
        return [yaw,clamp(pitch-9*amount,-26,9)];
      };
      for(let i=0;i<=5;i++){
        const a=i/5,b=(.5-.5*Math.cos(PI*a));
        const theta=mix(90,angle,Math.sin(a*PI*.5))*rad;
        const x=mix(river[9],px+side*mix(offset,138,b)*Math.sin(theta),.13+.87*b);
        const z=mix(-111,pz+138*Math.cos(theta),a);
        const y=w+span*[.59,.83,1.03,1.18,1.27,1.31][i]+3;
        const [yaw,pitch]=focus(x,y,z,.95);
        const k=ease(Math.min(1,(i+1)/3.5));
        put(x,y,z,mix(-side*12,yaw,k),mix(5,pitch,k));
      }
      // ⑤ 越过鞍部回望湖面，山顶保持在画面上半部，再向受光的侧面绕行。
      for(let i=1;i<=5;i++){
        const a=i/5,theta=mix(angle,25,a*(.55+.45*a))*rad;
        const r=138+46*a;
        const x=px+side*r*Math.sin(theta),z=pz+r*Math.cos(theta);
        const y=py+span*[.25,.13,.012,-.11,-.16][i-1]+3;
        put(x,y,z,...focus(x,y,z,1));
      }
      // ⑥ 后退至山谷上空，视线缓缓上移露出银河，次日清晨落回同一片草甸。
      const [ex,ey,ez,eyaw]=track[25];
      for(let i=0;i<4;i++){
        const a=[.22,.58,.87,1][i];
        const x=mix(ex,ax,a),z=mix(ez,az+26,[.31,.66,.93,1][i]);
        const y=mix(ey,y0+10,[.06,.25,.56,.88][i]);
        put(x,y,z,mix(eyaw/rad,dawn,a),[.1,3.1,5.5,1][i]);
      }
      // 将样条离散成安全航线。俯仰与高度分开平滑，飞近峰顶时不会突然掉头。
      const per=32,n=track.length*per,route=[];
      const minimum=new Float32Array(n);
      for(let i=0;i<n;i++){
        const p=sample(track,i/per);
        const x=clamp(p[0],-edge,edge),z=clamp(p[2],-edge,edge);
        let low=Math.max(h(x,z),crown(x,z));
        // 陡峭的喀斯特山峰可能比一个采样间隔更窄，此时按网格尺寸加密检测。
        const next=sample(track,(i+1)/per);
        const count=Math.ceil(Math.hypot(next[0]-x,next[2]-z)/(Math.min(2,(t.step||4)/scale*.25)));
        for(let j=1;j<count;j++){
          const u=mix(x,next[0],j/count),v=mix(z,next[2],j/count);
          low=Math.max(low,h(u,v),crown(u,v));
        }
        // 俯瞰云海时保留云隙与中远景，避免在孤立的石柱间频繁推拉。
        if(s.preset===3)low=Math.max(low,.715*m);
        minimum[i]=low+3.1;
        p[0]=x*scale;p[2]=z*scale;
        if(s.preset===3&&i<15*per)p[4]-=9*rad*Math.sin(i*PI/(15*per));
        route.push(p);
      }
      // 在相机通过前后都保留安全余量，再做加权平滑，越过尖峰时不会突然弹起。
      const half=12;
      for(let i=0;i<n;i++)for(let j=-half;j<=half;j++){
        route[i][1]=Math.max(route[i][1],minimum[(i+j+n)%n]);
      }
      // 双向传播爬升约束，对较陡山坡提前拉升，离开后再缓慢降低。
      for(const dir of [1,-1]){
        for(let i=0;i<2*n;i++){
          const j=(i*dir+2*n)%n,k=(j+dir+n)%n;
          route[k][1]=Math.max(route[k][1],route[j][1]-(j<per*4?.58:1.54));
        }
      }
      const frames=[];
      for(let i=0;i<n;i++){
        const p=route[i];
        let y=0,yaw=0,pitch=0;
        for(let j=-19;j<=19;j++){
          const k=(i+j+n)%n,weight=(20-Math.abs(j))/400;
          if(Math.abs(j)<=half)y+=route[k][1]*(half+1-Math.abs(j))/((half+1)**2);
          yaw+=(p[3]+wrap(route[k][3]-p[3]))*weight;
          pitch+=route[k][4]*weight;
        }
        // 使用单位圆上的方向插值，跨过 ±π 时依然沿短弧旋转。
        frames.push([p[0],y,p[2],Math.sin(yaw),Math.cos(yaw),pitch]);
      }
      return frames;
    }
    follow(){
      const phase=this.elapsed/this.duration;
      const [x,y,z,sinYaw,cosYaw,pitch]=sample(this.route,phase*this.route.length);
      this.pos=[x,y,z];this.constrain();
      const delta=Math.atan2(sinYaw,cosYaw)-this.yaw;
      this.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta));
      this.pitch=clamp(pitch,-1.46,1.46);
      // 各段晨昏变化保留缓入缓出，最后的黎明与第一帧完全衔接。
      const hours=[6.96,8.46,10.8,13.6,16.15,18.25,30.96];
      const k=Math.min(5,Math.floor(phase*6)),d=phase*6-k;
      // 相邻时段共用同一个变化率，落日不会突然变速，跨过午夜后自然回到起点。
      const rate=i=>{
        const a=i===0?hours[5]-24:hours[i-1],b=hours[i],c=i===6?hours[1]+24:hours[i+1];
        return 2*(b-a)*(c-b)/(c-a);
      };
      this.settings.time=(mix(hours[k],hours[k+1],ease(d))+d*(1-d)*((1-d)*rate(k)-d*rate(k+1)))%24;
    }
  }
  if(typeof window!=='undefined')window.FlightCamera=FlightCamera;
  if(typeof module!=='undefined'&&module.exports)module.exports=FlightCamera;
})();
