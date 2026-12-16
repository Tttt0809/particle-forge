'use strict';
// 课堂演示复用当前的 WebGL 渲染器。每一步都从同一组参数出发，保证对照时恢复可复现的比较视角。
(()=>{
const $=id=>document.getElementById(id);
const chapters=['种子','网格','坡度','光照','湖面','性能','航拍'];
const steps=[
  [1,'种子 2026','记住主峰和湖岸的位置。用 A、D 横移，观察近树和远山的视差。',{}],
  [1,'换一颗种子','只把种子改成 1049。比较同一机位下的山脊和水岸。',{seed:1049}],
  [1,'回到 2026','相同种子和参数能复现山形。云和波纹仍随时间移动。',{}],
  [2,'三角形线框','每格沿对角线分成两个三角形，相邻方格共用边上的顶点。',{mode:4,lod:false}],
  [2,'高度场','每个格点记录一个高度。蓝色代表低谷，红色代表高峰。',{mode:1,lod:false}],
  [3,'坡度','陡坡偏红，缓坡偏蓝。比较同一高度的山脊与崖壁。',{mode:2}],
  [3,'顶点法线','颜色表示坡面朝向。平地的法线朝上，颜色偏绿。',{mode:3}],
  [3,'地表着色','比较山腰的草甸和裸岩。海拔接近时，陡坡更容易露出岩石。',{}],
  [4,'关闭光照','暂时关闭地形的 Phong 光照，观察山脊两侧。',{lighting:false}],
  [4,'开启光照','漫反射取决于坡面朝向，阴影还取决于前方有没有遮挡。',{}],
  [4,'减去雾气','关闭距离雾和山谷雾，记住远峰的轮廓。',{fogDensity:0,valley:false}],
  [4,'恢复雾气','回到同一机位。近处清晰，远山渐渐融入天空。',{}],
  [5,'正午 · 天空反射','只计算天空反射。观察山和树下方的水面。',{time:12,reflections:false}],
  [5,'正午 · 环境倒影','把相机移到水面下方的对称位置，再画一次山和树。波纹让倒影轻微晃动。',{time:12}],
  [5,'傍晚','改变太阳角度和颜色，比较雪峰的受光面和水面反光。',{time:16.9,azimuth:-68}],
  [5,'深夜','太阳落下，天空、山谷与湖面的亮度一起变化。',{time:23}],
  [6,'完整网格','',{culling:false,lod:false}],
  [6,'只开视锥裁剪','',{culling:true,lod:false}],
  [6,'再开 LOD','',{culling:true,lod:true}],
  [7,'自动航拍','六个镜头循环播放。按 H 纯净观看，按 K 退出课堂。',{}]
];
class Classroom {
  constructor(ui){
    this.ui=ui;
    this.app=ui.app;
    this.active=false;
    this.index=0;
    const panel=$('lesson');
    $('lessonChapters').innerHTML=chapters.map((name,i)=>
      '<button type="button" data-chapter="'+(i+1)+'" title="按 '+(i+1)+' 跳至'+name+'"><small>'+(i+1)+'</small>'+name+'</button>').join('');
    $('classroom').onclick=()=>this.toggle();
    $('lessonPrev').onclick=()=>this.move(-1);
    $('lessonNext').onclick=()=>this.move(1);
    panel.querySelectorAll('[data-chapter]').forEach(button=>button.onclick=()=>this.jump(+button.dataset.chapter));
    // 飞行相机也监听方向键。在捕获阶段单独拦截课堂翻页，避免比较过程中改变相机位置。
    window.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||e.target.isContentEditable||
        e.target.matches?.('input,textarea,select'))return;
      const key=e.code;
      if(key==='KeyK'){
        e.preventDefault();
        if(!e.repeat)this.toggle();
        return;
      }
      if(!this.active)return;
      if(key==='KeyR'||key==='KeyT'){
        if(!e.repeat)this.toggle();
        return;
      }
      if(!/^(ArrowLeft|ArrowRight|Digit[1-7]|Numpad[1-7]|KeyF)$/.test(key))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat)return;
      if(key==='ArrowLeft'||key==='ArrowRight')this.move(key==='ArrowRight'?1:-1);
      else if(key==='KeyF'){
        if(this.app.cam.tour){this.app.cam.stop();this.ui.updateTour();this.reveal()}
        else this.jump(7);
      }else this.jump(+key.slice(-1));
    },true);
    // 航拍时暂隐讲解条。移动鼠标或触屏即可找回入口，H 的显隐始终独立。
    window.addEventListener('pointermove',()=>{if(this.active&&this.app.cam.tour)this.reveal()});
    window.addEventListener('pointerdown',()=>{if(this.active&&this.app.cam.tour)this.reveal()});
  }
  reveal(){
    clearTimeout(this.timer);
    $('hud').classList.remove('silent');
    if(this.active&&this.app.cam.tour)this.timer=setTimeout(()=>{
      if(this.active&&this.app.cam.tour)$('hud').classList.add('silent');
    },3000);
  }
  toggle(){
    const {s,cam}=this.app,hud=$('hud');
    this.ui.flush();this.ui.close();
    if(document.pointerLockElement)document.exitPointerLock();
    document.activeElement?.blur?.();
    clearTimeout(this.ui.tt);$('toast').hidden=true;
    this.active=!this.active;
    $('classroom').setAttribute('aria-pressed',String(this.active));
    $('classroom').title=this.active?'退出课堂并恢复场景 (K)':'课堂演示 (K)';
    $('classroom').setAttribute('aria-label',$('classroom').title);
    hud.classList.toggle('teaching',this.active);
    $('lesson').hidden=!this.active;
    if(this.active){
      // 保存参数和相机。课堂始终从默认雪山开始，退出时可返回自定义世界或续播原航线。
      this.saved={settings:{...s},pos:[...cam.pos],yaw:cam.yaw,pitch:cam.pitch,speed:cam.speed,
        tour:cam.tour,elapsed:cam.elapsed,before:this.ui.before,folded:hud.classList.contains('folded'),hidden:hud.hidden};
      hud.hidden=false;
      this.show(0,true);
    }else{
      const saved=this.saved;
      cam.stop();this.reveal();
      Object.assign(s,saved.settings);
      this.app.regenerate();
      Object.assign(cam,{pos:saved.pos,yaw:saved.yaw,pitch:saved.pitch,speed:saved.speed});
      if(saved.tour){cam.toggleTour();cam.elapsed=saved.elapsed;cam.follow()}
      this.ui.sync();
      if(saved.tour)this.ui.before=saved.before;
      hud.classList.toggle('folded',saved.folded);
      hud.hidden=saved.hidden;this.saved=null;
    }
  }
  jump(chapter){
    this.show(steps.findIndex(row=>row[0]===chapter));
  }
  move(delta){
    if(this.index===steps.length-1&&delta>0)return this.toggle();
    if(this.index+delta>=0)this.show(this.index+delta);
  }
  show(index,first=false){
    this.index=index;
    const [chapter,title,caption,overrides]=steps[index];
    const {s,cam,defaults}=this.app;
    const next={...defaults,...overrides};
    const rebuild=first||s.seed!==next.seed;
    cam.stop();
    Object.assign(s,next);
    if(rebuild)this.app.regenerate();
    else cam.reset();
    // 湖面一组沿用同一个低机位。先过地形与水面约束，避免镜头进入岸石或水下。
    if(chapter===5){
      cam.pos=[0,s.water+8.5,188];cam.yaw=0;cam.pitch=.04;
      cam.constrain();
    }
    if(chapter===7)cam.toggleTour();
    this.ui.sync();this.reveal();
    $('lessonTitle').textContent=title;
    $('lessonCaption').textContent=caption;
    $('lessonCount').textContent=String(index+1).padStart(2,'0')+' / '+steps.length;
    $('lessonPrev').disabled=index===0;
    $('lessonNext').title=chapter===7?'退出课堂 (K)':'下一步 (→)';
    $('lessonNext').setAttribute('aria-label',$('lessonNext').title);
    $('lessonNext').classList.toggle('finish',chapter===7);
    document.querySelectorAll('[data-chapter]').forEach(button=>{
      button.setAttribute('aria-pressed',String(+button.dataset.chapter===chapter));
    });
  }
  frame(){
    if(!this.active)return;
    const [chapter]=steps[this.index];
    if(chapter===6){
      // 数字直接来自上一轮主视图的区块提交结果，避免更换视口后显示过期的测试值。
      const {visible,total,triangles}=this.app.stats;
      const label='主地图提交 '+visible+' / '+total+' 个区块，绘制 '+triangles.toLocaleString()+' 个三角形。';
      if($('lessonCaption').textContent!==label)$('lessonCaption').textContent=label;
    }
    if(chapter===7){
      const {cam}=this.app;
      if(!cam.tour&&$('hud').classList.contains('silent'))this.reveal();
      const label=cam.tour?'实时航拍 · '+cam.shot+' / 6':'自由飞行';
      if($('lessonTitle').textContent!==label){
        $('lessonTitle').textContent=label;
        $('lessonCaption').textContent=cam.tour?steps[this.index][2]:'按 F 重新航拍，按 K 返回原场景。';
      }
    }
  }
}
window.Classroom=Classroom;
})();
