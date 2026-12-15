'use strict';
(()=>{
const canvas=document.getElementById('scene');
const defaults={
  seed:2026,preset:0,size:1024,resolution:257,maxHeight:180,frequency:.004,octaves:6,persistence:.5,lacunarity:2,ridge:.65,warp:.35,
  water:36,grass:.42,rock:.57,snow:.73,slopePower:1,
  time:17.08,rate:1,azimuth:23,ambient:.64,diffuse:1.03,specular:.42,shine:40,clouds:.415,
  fogDensity:.00091,fogStart:60,fogColor:'#91c2e3',valley:true,lowFog:.32,
  mode:0,lighting:true,shadows:true,waterOn:true,reflections:true,cycle:false,culling:true,lod:true,forest:true
};
const names=['阿尔卑斯雪山','新疆高山草原','挪威峡湾','云海仙境','海岛世界','冰封世界'];
const profiles=[
  {},
  {seed:715,maxHeight:145,frequency:.0032,ridge:.29,warp:.38,water:22,grass:.37,rock:.69,snow:.86,clouds:.53,lowFog:.09,fogDensity:.0006,time:10,azimuth:22,ambient:.58},
  {seed:9021,maxHeight:245,frequency:.0046,persistence:.53,ridge:.81,warp:.56,water:58,rock:.50,snow:.88,clouds:.66,lowFog:.42,fogDensity:.00096,time:9,azimuth:-11,ambient:.46},
  {seed:163,maxHeight:290,frequency:.005,ridge:.76,warp:.45,water:46,rock:.57,snow:.9,clouds:.69,lowFog:1,fogDensity:.0015,fogColor:'#ffeada',time:7.25,ambient:.60},
  {seed:396,maxHeight:105,frequency:.0054,octaves:5,ridge:.32,warp:.45,water:35,grass:.62,rock:.90,snow:1.1,slopePower:.38,clouds:.36,valley:false,fogDensity:.00059,time:10.7,azimuth:-37,ambient:.60},
  {seed:427,maxHeight:215,frequency:.0037,ridge:.79,warp:.48,water:44,rock:.38,snow:.49,clouds:.61,lowFog:.39,fogDensity:.00112,fogColor:'#b4ddfa',time:9,azimuth:-32,ambient:.6}
];
const s={...defaults};
function fail(err){
  const node=document.getElementById('warning');node.hidden=false;
  node.textContent='无法显示场景\n'+err.message;console.error(err);
}
try{
  const cam=new FlightCamera(canvas),renderer=new LandscapeRenderer(canvas),audio=new NatureAudio();
  const app=window.beyond={cam,renderer,s,audio,names,defaults,random,regenerate,choose,capture,
    stats:{total:0,visible:0,triangles:0},fps:null,elapsed:0};
  let ui,clockSec=0,last=performance.now(),frames=0,mark=last,shot=false;
  function regenerate(reset=true){
    const start=performance.now();
    const t=new Terrain(s);
    renderer.setWorld(t,s);app.terrain=t;
    if(reset)cam.setWorld(t,s);
    else{
      const pos=[...cam.pos],yaw=cam.yaw,pitch=cam.pitch;
      cam.setWorld(t,s);cam.pos=pos;cam.yaw=yaw;cam.pitch=pitch;cam.update(.001);
    }
    app.elapsed=performance.now()-start;
    ui?.map();ui?.sync();
  }
  function choose(index){
    Object.assign(s,defaults,profiles[index],{preset:index});regenerate();
  }
  function random(){
    const seed=s.seed;
    do{s.seed=crypto.getRandomValues(new Uint32Array(1))[0]}while(s.seed===seed);
    regenerate();
  }
  // 在绘制完成的同一帧截取画布，图中不会带上 HTML 面板。
  function capture(){shot=true}
  function tick(now){
    try{
      const dt=Math.max(0,(now-last)/1000);last=now;
      renderer.captureFull=shot;
      clockSec+=dt;
      if(!cam.tour&&s.cycle)s.time=(s.time+dt*s.rate*24/120)%24;
      cam.update(Math.min(.25,dt));
      app.stats=renderer.render(s,cam,clockSec);
      audio.update(dt,cam,app.terrain,s);
      if(shot){
        shot=false;
        canvas.toBlob(blob=>{if(blob)ui.download(blob,'山海之间-'+s.seed+'.png')},'image/png');
      }
      frames++;
      if(now-mark>=650){app.fps=Math.round(frames*1000/(now-mark));
        // 只在连续低帧率的设备上降低飞行渲染分辨率，静止和截图时保持清晰。
        renderer.slow=app.fps<21||(renderer.slow&&app.fps<36);
        mark=now;frames=0}
      ui.frame(now);
      requestAnimationFrame(tick);
    }catch(e){fail(e)}
  }
  regenerate();
  ui=new WorldUI(app);app.ui=ui;
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ui.toast('显卡上下文暂时丢失，正在等待浏览器恢复')});
  canvas.addEventListener('webglcontextrestored',()=>location.reload());
  document.addEventListener('visibilitychange',()=>{last=mark=performance.now();frames=0});
  requestAnimationFrame(tick);
}catch(e){fail(e)}
})();
