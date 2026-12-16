'use strict';
(()=>{
const $=id=>document.getElementById(id);
const paths={
  projector:'M2 4h20M4 4v12h16V4m-8 12v5M8 22l4-3 4 3M8 12l3-3 2 2 3-3',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  home:'m3 10 9-7 9 7v11h-6v-7H9v7H3z',
  map:'m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  mute:'M3 9h4l5-5v16l-5-5H3zm13 1 5 5m0-5-5 5',
  sound:'M3 9h4l5-5v16l-5-5H3zm13-1q4 4 0 8m3-11q6 7 0 14',
  keyboard:'M2 5h20v14H2zM5 9h.1m3.4 0h.1M12 9h.1m3.4 0h.1M19 9h.1M5 12h.1m3.4 0h.1M12 12h.1m3.4 0h.1M19 12h.1M8 15h8',
  sliders:'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h5m4 0h9M7 4h4v4H7zM14 10h4v4h-4zM8 16h4v4H8z',
  fold:'m6 6 6 6-6 6m7-12 6 6-6 6',
  save:'M4 3h13l4 4v14H3V3zm3 0v6h9V3M7 21v-8h10v8',
  folder:'M2 8V5h7l3 3h9v2M2 9v10h17l3-8H5l-3 8',
  up:'m6 15 6-6 6 6',
  shuffle:'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-3m4-6c1-2 2-3 4-3h3m-3-3 3 3-3 3',
  mountain:'m2 20 8-16 6 12 3-6 4 10ZM7 10l3 2 3-2',
  plane:'M3 10 22 2l-8 20-3-9zM11 13 22 2',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  reset:'M4 11a8 8 0 1 1 1 6M4 5v6h6',
  camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  close:'M5 5l14 14M5 19 19 5',
  layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  box:'m3 7 9-5 9 5v10l-9 5-9-5zm0 0 9 5 9-5m-9 5v10'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
function hour(value){
  const v=Math.round(value*60)%1440;
  return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
}
// 每个参数只定义一次，复用范围生成控件和验证读入的参数文件。
const groups=[
 ['mountain','地形生成',[
  ['seed','随机种子','number'],['resolution','网格精度',[129,257,513]],['size','地形范围',[512,1024,1536,2048]],
  ['maxHeight','地形高度',50,400,1],['frequency','噪声频率',.001,.018,.0001],['octaves','噪声层数',1,9,1],
  ['persistence','振幅衰减',.15,.85,.01],['lacunarity','频率增长',1.1,3,.05],['ridge','山脊强度',0,1,.01],['warp','域扭曲',0,1,.01]]],
 ['layers','地貌与材质',[
  ['water','海平面',0,300,1],['grass','草地高度',.1,.9,.01],['rock','岩石高度',.15,1,.01],['snow','雪线高度',.25,1.1,.01],
  ['slopePower','坡度影响',0,2,.05],['forest','混交林']]],
 ['sun','光照与天空',[
  ['lighting','Phong 光照'],['shadows','动态阴影'],['time','当前时间',0,23.99,.01],['rate','时间流速',.1,5,.1],
  ['azimuth','太阳方向',-180,180,1],['ambient','环境光',0,1.5,.01],['diffuse','漫反射',0,1.8,.01],
  ['specular','镜面反射',0,2,.05],['shine','光泽度',2,128,1],['clouds','云层密度',0,1,.01],
  ['fogDensity','雾浓度',0,.004,.00005],['fogColor','雾颜色','color'],['fogStart','起雾距离',0,800,5],
  ['valley','低空山谷雾'],['lowFog','山谷雾强度',0,1,.01]]],
 ['box','渲染设置',[
  ['mode','显示模式',['自然地貌','高度热力图','坡度可视化','顶点法线','三角形线框']],['waterOn','动态水面'],['reflections','实时倒影'],
  ['cycle','昼夜循环'],['culling','视锥裁剪'],['lod','LOD 优化']]]
];
const schema=groups.flatMap(g=>g[2]);
const controls=new Set(groups[0][2].map(d=>d[0]));
const miniValues=['time','rate','cycle'];
function field([id,label,t,max,step],prefix=''){
  let input;
  const attr='id="'+prefix+id+'" data-param="'+id+'"';
  if(Array.isArray(t))input='<select '+attr+'>'+t.map((v,i)=>'<option value="'+(id==='mode'?i:v)+'">'+(typeof v==='number'?v+' × '+v:v)+'</option>').join('')+'</select>';
  else if(typeof t==='number')input='<input '+attr+' type="range" min="'+t+'" max="'+max+'" step="'+step+'"><output></output>';
  else input='<input '+attr+' type="'+(t||'checkbox')+'"'+(t==='number'?' step="1" required':'')+'>';
  return '<label class="row"><span>'+label+'</span>'+input+'</label>';
}
function refresh(input,s){
  const id=input.dataset.param,v=s[id];
  if(input.type==='checkbox')input.checked=v;
  else if(input.type==='range'){
    input.value=v;
    input.style.setProperty('--pct',100*(v-input.min)/(input.max-input.min)+'%');
    input.nextElementSibling.textContent=id==='time'?hour(v):id==='azimuth'?v+'°':id==='rate'?v+'×':Number(v.toFixed(5));
  }else input.value=v;
}
class WorldUI{
  constructor(app){
    const {cam,s,audio}=this.app=app;
    $('controls').innerHTML=groups.map(([k,title,items],i)=>'<details name="section" '+(i===0?'open':'')+'><summary>'+icon(k)+title+'</summary><div class="fields">'+items.map(d=>field(d)).join('')+'</div></details>').join('');
    document.querySelectorAll('[data-icon]').forEach(e=>{
      e.innerHTML=icon(e.dataset.icon);if(e.title)e.setAttribute('aria-label',e.title);
    });
    this.lesson=new Classroom(this);
    this.small=matchMedia('(max-width:850px)').matches;
    $('hud').classList.add('folded');
    const click=(id,fn)=>$(id).onclick=fn;
    click('random',()=>this.action(()=>app.random()));
    click('reset',()=>this.action(()=>app.choose(0)));
    click('home',()=>{this.flush();this.action(()=>cam.reset())});
    click('overview',()=>{this.flush();this.action(()=>cam.overview())});
    click('sound',async()=>{
      await audio.toggle();
      $('sound').innerHTML=icon(audio.enabled?'sound':'mute');
      $('sound').title=audio.enabled?'关闭环境音':'开启环境音';
      $('sound').setAttribute('aria-label',$('sound').title);
      $('sound').setAttribute('aria-pressed',audio.enabled);
      this.toast(audio.enabled?'环境音已开启':'环境音已关闭');
    });
    click('photo',()=>{this.flush();app.capture()});
    click('tour',()=>{
      this.flush();this.close();cam.toggleTour();this.updateTour();
      if(cam.tour)this.toast('自动航拍 · 按 F 退出，按 H 隐藏界面');
    });
    click('performance',()=>$('numbers').hidden=!$('numbers').hidden);
    for(const id of ['toggle','fold'])click(id,()=>{
      this.close();$('hud').classList.toggle('folded');
    });
    click('save',()=>{
      this.flush();this.download(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}),'山海之间-'+s.seed+'.json');
    });
    click('load',()=>$('file').click());
    $('file').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;
      try{this.import(JSON.parse(await file.text()))}catch{this.toast('参数文件无效，请选择本项目保存的 JSON 文件')}
      e.target.value='';
    };
    click('close',()=>this.close());
    click('help',()=>this.popup('help','操作指南',
      '<p>单击画面锁定鼠标，移动鼠标环视，Esc 释放。也可以按住左键拖动。</p><p>W / A / S / D　前后左右飞行<br>空格上升 · Shift 下降 · Ctrl 加速<br>滚轮调整速度 · F 自动航拍</p><p>R 生成新世界 · T 昼夜循环<br>H 隐藏或恢复界面 · P 保存截图</p><p>K 进入课堂演示，再按 K 返回原场景。按 1–7 跳转章节，按 ← 或 → 逐步对照。课堂里也可以按 H 隐藏界面。</p><p>点击右下角 FPS 展开实时统计。更换显示模式时会隐藏水面与植被，方便观察网格。</p>'));
    click('presets',()=>{
      this.popup('presets','地貌预设','<div class="choices">'+app.names.map((v,i)=>'<button data-preset="'+i+'" class="'+(i===s.preset?'active':'')+'"><small>0'+(i+1)+'</small>'+v+'</button>').join('')+'</div>');
      document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>this.action(()=>app.choose(+b.dataset.preset)));
    });
    click('clock',()=>{
      this.popup('clock','时间控制',miniValues.map(id=>field(schema.find(d=>d[0]===id),'quick-')).join('')+
        '<div class="choices">'+['日出','正午','日落','星空'].map((name,i)=>'<button data-hour="'+[6.3,12,18.3,23][i]+'">'+name+'</button>').join('')+'</div>');
      document.querySelectorAll('[data-hour]').forEach(b=>b.onclick=()=>{
        if(cam.tour)cam.toggleTour();s.cycle=false;s.time=+b.dataset.hour;this.sync();
      });
      this.sync();
    });
    $('hud').addEventListener('input',e=>{
      if(e.target.dataset.param&&e.target.type!=='number')this.edit(e.target);
    });
    $('seed').onchange=()=>this.edit($('seed'));
    $('seed').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
    window.addEventListener('keydown',e=>{
      if(e.code==='Escape')this.close();
      if(e.altKey||e.metaKey||e.ctrlKey||e.repeat||e.target.type==='number')return;
      const id={KeyF:'tour',KeyR:'random',KeyP:'photo'}[e.code];
      if(id)$(id).click();
      if(e.code==='KeyT'){
        if(cam.tour)cam.toggleTour();
        s.cycle=!s.cycle;this.sync();this.toast(s.cycle?'昼夜循环已开启':'时间已暂停');
      }
      if(e.code==='KeyH')$('hud').hidden=!$('hud').hidden;
    });
    this.buffer=document.createElement('canvas');this.buffer.width=this.buffer.height=256;
    this.map();this.sync();this.lastUI=0;
  }
  flush(){if(this.timer){clearTimeout(this.timer);this.timer=null;this.app.regenerate(false)}}
  action(fn){
    this.close();clearTimeout(this.timer);this.timer=null;fn();this.sync();
  }
  edit(input){
    const {s,cam,renderer,terrain}=this.app;
    const k=input.dataset.param;
    const v=input.type==='checkbox'?input.checked:input.type==='color'?input.value:Number(input.value);
    if(k==='seed'&&(!input.value||!Number.isSafeInteger(v))){input.value=s.seed;return this.toast('请输入有效整数种子')}
    if(k==='time'||k==='cycle'||k==='water'||controls.has(k)){
      if(cam.tour)cam.toggleTour();
      if(k==='time')s.cycle=false;
    }
    s[k]=v;
    if(controls.has(k)){
      clearTimeout(this.timer);
      if(input.type==='range'){
        // 生成计算合并到停止拖动后，开始飞行及保存时会先执行 flush。
        this.timer=setTimeout(()=>{this.timer=null;this.app.regenerate(false)},115);
      }else{
        this.timer=null;
        this.app.regenerate(k==='seed'||k==='size');
      }
    }else if(['water','snow','rock'].includes(k)){
      renderer.forest(terrain,s);this.map();
    }
    this.sync();
  }
  import(data){
    const d={...this.app.defaults};
    if(!Number.isInteger(data.preset)||!this.app.names[data.preset])throw Error();
    d.preset=data.preset;
    for(const [id,,type,max] of schema){
      const v=data[id];
      if(typeof v!==typeof d[id])throw Error();
      if(typeof type==='number'&&(!Number.isFinite(v)||v<type||v>(id==='time'?24:max)))throw Error();
      if(Array.isArray(type)&&!(id==='mode'?Number.isInteger(v)&&v>=0&&v<5:type.includes(v)))throw Error();
      if(id==='fogColor'&&!/^#[0-9a-f]{6}$/i.test(v))throw Error();
      if((id==='seed'||id==='octaves')&&!Number.isSafeInteger(v))throw Error();
      d[id]=v;
    }
    this.action(()=>{Object.assign(this.app.s,d);this.app.regenerate()});
    this.toast('世界参数已加载');
  }
  sync(){
    const {s,names}=this.app;
    $('world').textContent=names[s.preset];
    $('seedLabel').textContent='种子 '+s.seed;
    document.querySelectorAll('[data-param]').forEach(i=>refresh(i,s));
    this.updateTour();
  }
  updateTour(){
    const {cam}=this.app;
    if(this.playing===cam.tour)return;
    if(cam.tour){this.before=$('hud').classList.contains('folded');$('hud').classList.add('folded')}
    else if(this.playing)$('hud').classList.toggle('folded',this.before);
    this.playing=cam.tour;$('tourText').textContent=cam.tour?'退出航拍':'自动飞行';$('tour').setAttribute('aria-pressed',cam.tour);
  }
  map(){
    const {terrain:t,s}=this.app;
    const ctx=this.buffer.getContext('2d'),image=ctx.createImageData(256,256);
    for(let i=0;i<65536;i++){
      const h=t.heightAt(((i%256)/255-.5)*t.size,(Math.floor(i/256)/255-.5)*t.size);
      const f=h/s.maxHeight;
      const base=h<s.water?[50,133,153]:f>s.snow?[224,232,227]:f>s.rock?[151,154,139]:[89,140,107];
      const contour=h>s.water&&((f*16)%1)<.12?.7:1;
      for(let c=0;c<3;c++)image.data[i*4+c]=base[c]*(.73+f*.52)*contour;
      image.data[i*4+3]=255;
    }
    ctx.putImageData(image,0,0);
  }
  frame(now){
    this.updateTour();
    if(now-this.lastUI<85||$('hud').hidden)return;
    this.lastUI=now;
    this.lesson.frame();
    const {s,cam,stats,terrain:t,fps,elapsed}=this.app;
    document.querySelectorAll('[data-param="time"]').forEach(i=>refresh(i,s));
    $('timeText').textContent=hour(s.time);$('clock').title='时间控制 · '+hour(s.time);
    $('fps').textContent=fps??'—';$('alt').textContent='海拔 '+Math.round(cam.pos[1])+' m';
    if(!$('numbers').hidden){
      const entries={'地形顶点':(t.n*t.n).toLocaleString(),'主视图地形三角形':stats.triangles.toLocaleString(),'区块总数':stats.total,
        '可见区块':stats.visible,'裁剪区块':stats.total-stats.visible,'生成与上传':elapsed.toFixed(1)+' ms','种子':s.seed};
      $('numbers').innerHTML=Object.entries(entries).map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('');
    }
    const ctx=$('minimap').getContext('2d');
    ctx.drawImage(this.buffer,0,0);ctx.save();
    let x=cam.pos[0]*256/t.size,z=cam.pos[2]*256/t.size;
    const r=Math.max(1,Math.hypot(x,z)/104);
    ctx.translate(128+x/r,128+z/r);ctx.rotate(cam.yaw);
    ctx.beginPath();ctx.moveTo(0,-19);ctx.lineTo(-12,13);ctx.lineTo(0,7);ctx.lineTo(12,13);ctx.closePath();
    ctx.lineWidth=5;ctx.strokeStyle='#0b3848';ctx.stroke();ctx.fillStyle='white';ctx.fill();ctx.restore();
  }
  popup(id,title,html){
    if(this.current===id)return this.close();
    this.close();this.current=id;$(id).classList.add('active');
    $('popupTitle').textContent=title;$('popupBody').innerHTML=html;$('popup').hidden=false;
    if(this.small)$('hud').classList.add('folded');
  }
  close(){
    if(this.current)$(this.current).classList.remove('active');
    this.current=null;$('popup').hidden=true;$('popupBody').replaceChildren();
  }
  toast(text){
    clearTimeout(this.tt);$('toast').textContent=text;$('toast').hidden=false;
    this.tt=setTimeout(()=>$('toast').hidden=true,2100);
  }
  download(blob,name){
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
}
window.WorldUI=WorldUI;
})();