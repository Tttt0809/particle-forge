'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const canvas=$('scene'),game=new MazeGame(),held=new Set();
  const names=['月影遗迹','绯叶回廊','星辉神殿'];
  const pose={path:[],walk:0,yaw:.22,sparks:[]};
  let renderer,cam,t=0,stride=0,context,sound=true,notice=0,drag=null,clickTimer=0;
  try{
    renderer=new Renderer(canvas);
    cam=renderer.camera;
    renderer.build(game);
  }catch(e){
    $('heading').textContent='无法启动 3D 画面';
    $('summary').textContent=e.message;
    $('overlay').hidden=false;
    $('continue').textContent='重新加载';
    $('continue').onclick=()=>location.reload();
    $('again').hidden=true;
    console.error(e);return;
  }
  // 测试脚本用它核对真实相机投影和状态，游戏本身不依赖测试。
  window.quest={game,renderer};
  function hint(s){
    $('hint').textContent=s;$('hint').hidden=false;clearTimeout(notice);
    notice=setTimeout(()=>$('hint').hidden=true,1900);
  }
  function beep(notes){
    if(!sound||!window.AudioContext)return;
    context??=new AudioContext();
    if(context.state==='suspended')context.resume();
    notes.forEach((f,i)=>{
      const osc=context.createOscillator(),gain=context.createGain(),time=context.currentTime+i*.092;
      osc.frequency.value=f;
      gain.gain.setValueAtTime(.001,time);gain.gain.exponentialRampToValueAtTime(.075,time+.012);
      gain.gain.exponentialRampToValueAtTime(.001,time+.32);
      osc.connect(gain);gain.connect(context.destination);
      osc.start(time);osc.stop(time+.34);
    });
  }
  function count(){return game.coins.filter(c=>c.taken).length}
  function hud(){
    const left=Math.ceil(game.time),pad=v=>String(v).padStart(2,'0');
    const text=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
    text('time',pad(Math.floor(left/60))+':'+pad(left%60));
    $('time').classList.toggle('urgent',left<=10);
    text('coins',count()+' / '+game.coins.length);
    text('keys',(game.hasKey?'1':'0')+' / 1');
    $('key-stat').classList.toggle('found',game.hasKey);
    text('score',String(game.score).padStart(4,'0'));
    text('goal',game.hasKey?'钥匙已找到，前往绿色传送门':'找到金钥匙，进入传送门');
  }
  function screen(){
    hud();
    const s=game.state,done=s==='won',pause=s==='paused',last=game.level===2;
    $('name').textContent=names[game.level];
    $('number').textContent='0'+(game.level+1)+' / 03';
    document.querySelectorAll('.chapter i').forEach((v,i)=>v.classList.toggle('lit',i<=game.level));
    $('start').hidden=s!=='ready';$('pause-btn').disabled=s!=='playing';
    $('overlay').hidden=s==='ready'||s==='playing';
    $('hint').hidden=true;
    if($('overlay').hidden)return;
    held.clear();$('again').hidden=s==='lost';
    $('eyebrow').textContent=pause?'PAUSED':done?'STAGE CLEAR':'TIME UP';
    $('heading').textContent=pause?'冒险暂停':done?(last?'全部通关':'找到出口'):'时间到了';
    $('summary').textContent=names[game.level]+'  ·  金币 '+count()+' / '+game.coins.length+'  ·  总分 '+game.score+
      (pause?'\n右键拖动调整视角，滚轮缩放\n双击画面恢复默认视角':done&&last?(game.score===2100?'\n满分！已集齐全部金币':'\n已探索三座遗迹，满分为 2100 分'):done&&count()===game.coins.length?'\n本关金币已集齐！':'');
    $('continue').textContent=pause?'继续冒险':done?(last?'再玩一次':'下一关'):'重新挑战';
    $('continue').focus({preventScroll:true});
  }
  function begin(){
    if(game.state!=='ready')return;
    game.start();screen();beep([392,523]);
  }
  function reset(next=false){
    clearTimeout(clickTimer);
    const old=game.level;
    if(next)game.next();else game.restart();
    held.clear();pose.path=[];pose.sparks=[];pose.walk=0;pose.yaw=.22;
    if(old!==game.level)renderer.build(game);
    cam.reset();screen();
  }
  function pause(){
    clearTimeout(clickTimer);
    if(game.state==='playing')game.pause();
    else if(game.state==='paused')game.resume();
    else return;
    screen();
  }
  function proceed(){
    if(game.state==='paused')pause();
    else if(game.state==='won')reset(true);
    else if(game.state==='lost')reset();
    else begin();
  }
  $('start').onclick=begin;
  $('retry').onclick=$('again').onclick=()=>reset();
  $('pause-btn').onclick=pause;
  $('continue').onclick=proceed;
  $('audio').onclick=()=>{
    sound=!sound;
    $('audio').querySelector('use').setAttribute('href',sound?'#sound':'#mute');
    $('audio').title=sound?'关闭音效':'开启音效';
    $('audio').setAttribute('aria-label',$('audio').title);
    if(sound)beep([660]);
  };
  const moves={KeyA:[-1,0],ArrowLeft:[-1,0],KeyD:[1,0],ArrowRight:[1,0],KeyW:[0,-1],ArrowUp:[0,-1],KeyS:[0,1],ArrowDown:[0,1]};
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const c=e.code;
    if(moves[c]){
      e.preventDefault();clearTimeout(clickTimer);begin();
      if(game.state==='playing'){held.add(c);pose.path=[]}
    }else if(!e.repeat){
      if(c==='Escape'||c==='Space'){e.preventDefault();if(game.state==='ready')begin();else pause()}
      else if(c==='KeyR')reset();
      else if(c==='Enter'&&document.activeElement.tagName!=='BUTTON')proceed();
    }
  });
  window.addEventListener('keyup',e=>held.delete(e.code));
  window.addEventListener('blur',()=>held.clear());
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&game.state==='playing')pause()});
  function walkTo(x,y){
    let goal=cam.pick(x,y);
    // 钥匙和传送门有高度，在屏幕上给物体本身也保留拾取区域。
    for(const p of [game.exit,...(game.hasKey?[]:[game.key]),...game.coins.filter(c=>!c.taken)]){
      const rel=V3.sub([p.x,.42,p.z],cam.center);
      const dx=x-cam.w/2-V3.dot(rel,cam.r)*cam.scale;
      const dy=y-cam.cy+V3.dot(rel,cam.u)*cam.scale;
      if(Math.hypot(dx,dy)<cam.scale*.34){goal=p;break}
    }
    if(game.isWall(goal.x,goal.z)){hint('请点击通道里的地砖');return}
    const path=game.pathTo(goal.x,goal.z);
    const x0=Math.round(game.player.x),z0=Math.round(game.player.z);
    if(!path.length&&(x0!==goal.x||z0!==goal.z)){hint('这里无法到达');return}
    if(Math.hypot(x0-game.player.x,z0-game.player.z)>.015)path.unshift({x:x0,z:z0});
    held.clear();pose.path=path;begin();
  }
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,orbit:e.button===2,angle:cam.yaw,pitch:cam.pitch};
  };
  canvas.onpointermove=e=>{
    if(!drag?.orbit)return;
    cam.yaw=Math.max(-.74,Math.min(.74,drag.angle+(e.clientX-drag.x)*.006));
    cam.pitch=Math.max(.69,Math.min(1.31,drag.pitch+(e.clientY-drag.y)*.005));
    hint('双击画面恢复默认视角');
  };
  canvas.onpointercancel=()=>drag=null;
  canvas.onpointerup=e=>{
    if(!drag||!e.isPrimary)return;
    if(!drag.orbit&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<10){
      clearTimeout(clickTimer);
      // 调整过相机时，稍等一下，以区别单击移动和双击还原视角。
      const changed=cam.yaw!==0||cam.pitch!==.98||cam.zoom!==1;
      if(changed)clickTimer=setTimeout(()=>walkTo(e.clientX,e.clientY),240);
      else walkTo(e.clientX,e.clientY);
    }
    drag=null;
  };
  canvas.ondblclick=()=>{clearTimeout(clickTimer);cam.reset();pose.path=[];$('hint').hidden=true};
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();cam.zoom=Math.max(.68,Math.min(1.48,cam.zoom*Math.exp(-e.deltaY*.001)));
    hint('双击画面恢复默认视角');
  },{passive:false});
  function update(dt){
    if(game.state!=='playing')return;
    const old={...game.player};
    let dx=0,dz=0;
    for(const k of held){dx+=moves[k][0];dz+=moves[k][1]}
    // 大时间步也逐个经过拐点，保证自动寻路和键盘使用相同的碰撞规则。
    let remaining=dt;
    while(remaining>0&&pose.path.length&&game.state==='playing'){
      const q=pose.path[0],a=q.x-game.player.x,b=q.z-game.player.z,dist=Math.hypot(a,b);
      if(dist<.001){pose.path.shift();continue}
      const step=Math.min(remaining,dist/game.speed);
      game.update(step,a,b);remaining-=step;
    }
    if(remaining>0)game.update(remaining,dx,dz);
    const x=game.player.x-old.x,z=game.player.z-old.z,len=Math.hypot(x,z);
    if(len>.0001){pose.yaw=Math.atan2(x,z);stride+=len*6.3}
    pose.walk=len>.0001?Math.sin(stride):0;
    for(const ev of game.events){
      if(ev.type==='key'||ev.type==='coin')pose.sparks.push({...ev,start:t});
      if(ev.type==='coin')beep([784,1047]);
      if(ev.type==='key'){beep([523,659,784]);hint('拿到钥匙了！前往绿色传送门')}
      if(ev.type==='locked'){beep([220,165]);hint('传送门尚未开启，请先找到金钥匙')}
      if(ev.type==='win'){beep([523,659,784,1047]);screen()}
      if(ev.type==='lose'){beep([392,294,196]);screen()}
    }
    game.events.length=0;hud();
  }
  let last=performance.now();
  function frame(now){
    const dt=Math.max(0,(now-last)/1000);last=now;
    if(game.state==='playing'||game.state==='ready'){
      t+=dt;update(dt);
      pose.sparks=pose.sparks.filter(f=>t-f.start<.7);
    }
    renderer.paint(game,t,pose);
    requestAnimationFrame(frame);
  }
  screen();requestAnimationFrame(frame);
})();