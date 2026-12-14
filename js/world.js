'use strict';
// 每关使用固定种子，装饰物的位置在重试时保持一致。
function buildWorld(g){
  const m=new Mesh();
  let seed=317+g.level;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const choice=a=>a[Math.floor(rnd()*a.length)];
  const theme=[
    ['#7697bd','#34496d','#477198','#328f85','#1f6170','#63eaff'],
    ['#a480a2','#513d66','#86658c','#bd6161','#733c59','#ff9690'],
    ['#8290d0','#424477','#6361a7','#6556b1','#454078','#c692ff']
  ][g.level];
  const [floor,stone,tile,moss,leaf,gem]=theme;
  function crystal(x,y,z,s){
    m.group(Mat.create(x,y,z,rnd()*TAU),()=>{
      for(let j=-1;j<=1;j++){
        const h=(j===0?.86:.52)*s;
        m.group(Mat.create(j*s*.15,0,0,0,0,-j*.38),()=>{
          m.cone(0,h*.39,0,.1*s,.145*s,h*.78,tint(gem,.74),5);
          m.cone(0,h*.89,0,.145*s,0,h*.22,gem,5,1);
        });
      }
      m.glow(0,s*.55,0,1.65*s,gem,.72);
    });
  }
  function pine(x,y,z,s){
    m.cone(x,y+.31*s,z,.12*s,.09*s,.62*s,'#2e2941',6);
    for(let j=0;j<3;j++)
      m.cone(x,y+(.77+.32*j)*s,z,(.58-.098*j)*s,.012*s,(1-.09*j)*s,tint(leaf,.67+.2*j),7);
  }
  const W=g.w,H=g.h;
  // 悬崖侧壁、漂浮的岩石与林带。
  m.box((W-1)/2,-.72,(H-1)/2,W-.14,1.2,H-.14,'#23365a',.16);
  for(let z=0;z<H;z++)for(let x=0;x<W;x++){
    const edge=x===0||z===0||x===W-1||z===H-1;
    const corner=(x===0||x===W-1)&&(z===0||z===H-1);
    if(edge){
      const h=.92+rnd()*1.24;
      m.box(x,-h*.5-.19,z,.98,h,.98,tint(stone,.66+rnd()*.28),.075);
      m.box(x,-.34,z,1.016,.075,1.016,'#8595bd',.012);
      if((x+z)%3===0)m.box(x,-.44,z,1.02,.05,1.02,gem,0,1);
    }
    if(!g.isWall(x,z)){
      m.box(x,-.092,z,.988,.184,.988,tint(floor,.9+rnd()*.155),.036);
      if(rnd()<.58){
        const a=x-.29+rnd()*.55,b=z-.31+rnd()*.55;
        m.box(a,.001,b,.11,.005,.045,tint(floor,.81));
        m.box(a+.095,.001,b+.055,.055,.005,.031,tint(floor,1.04));
      }
      continue;
    }
    const high=corner?.94:edge?.50:.58;
    m.box(x,high*.45-.12,z,.972,high*.90+.13,.972,tint(stone,.94+rnd()*.14),.028);
    m.box(x,high*.43,z,.98,.046,.98,tint(tile,.91));
    m.box(x,high-.03,z,.994,.195,.994,tint(tile,.91+rnd()*.15),.055);
    if(corner){
      m.box(x,1.05,z,.76,.18,.76,'#26304a',.06);
      m.box(x,1.16,z,.57,.1,.57,'#d68d40',.03);
      m.box(x,1.35,z,.38,.33,.38,'#ffdf83',.03,1);
      for(let a of [-1,1])for(let b of [-1,1])
        m.box(x+a*.205,1.35,z+b*.205,.052,.34,.052,'#763c29');
      m.cone(x,1.59,z,.49,.12,.22,'#435276',4);
      m.cone(x,1.76,z,.102,0,.17,'#fec764',5);
      m.glow(x,1.34,z,2.58,'#ff8737',1.14);
    }else if(rnd()<.55){
      const k=tint(moss,.92+rnd()*.26);
      m.box(x,high+.076,z,.955,.089,.95,k,.035);
      for(let j=0;j<3;j++){
        let a=x-.3+rnd()*.6,b=z-.3+rnd()*.6,s=.075+rnd()*.095;
        m.cone(a,high+.14,b,s,s*.36,.10+rnd()*.12,tint(k,.83+rnd()*.56),6);
      }
      if(rnd()<.38)m.box(x-.27,high-.024,z+.502,.16,.22,.028,leaf,.01);
      if(edge&&z!==H-1&&rnd()<.27)crystal(x,high+.12,z,.65);
    }else if(rnd()<.38){
      m.group(Mat.create(x,high+.069,z,Math.PI/4),()=>{
        m.box(0,0,0,.29,.012,.29,tint(stone,1.04));
        m.box(0,.009,0,.17,.012,.17,tile);
      });
    }
  }
  // 边缘的树故意退到地面以下，避免挡住可以行走的地砖。
  for(let i=0;i<104;i++){
    const side=i%4,sign=side===0||side===2?-1:1;
    const depth=.55+rnd()*3.7;
    const x=side<2?(W-1)/2+sign*(W*.5+depth):-3+rnd()*(W+5);
    const z=side<2?-2+rnd()*(H+3):(H-1)/2+sign*(H*.5+depth);
    const y=-.55-depth*.5-rnd()*.68-(side===3?1:0);
    const size=.5+rnd()*.82;
    m.cone(x,y-1.24,z,size*.65,size,2.5,tint(stone,.54+rnd()*.39),6);
    m.cone(x,y+.036,z,size,size*.92,.1,tint(leaf,.82),6);
    if(i%7===0)crystal(x,y+.09,z,.8+rnd()*.8);
    else pine(x,y+.05,z,.68+rnd()*(side===3?.67:1.15));
    if(i%3===1)pine(x+.36,y,z+.42,.6+rnd()*.52);
  }
  return m;
}

function adventurer(m,p,t,pose){
  const walk=pose.walk;
  m.disc(p.x,.012,p.z,.30,'#354567');
  m.ring(p.x,.016,p.z,.361,.329,'#fff1a4');
  // 根节点控制位置与朝向，肩膀、腿和头用父节点的局部坐标。
  m.group(Mat.create(p.x,.025+Math.abs(walk)*.045,p.z,pose.yaw),()=>{
    for(let side of [-1,1]){
      m.group(Mat.create(.107*side,.27,0,0,side*walk*.68),()=>{
        m.box(0,-.09,0,.138,.20,.141,'#3e2b42',.02);
        m.box(0,-.195,.025,.173,.135,.222,'#542e24',.026);
      });
      m.group(Mat.create(side*.213,.457,0,0,-side*walk*.82,side*.17),()=>{
        m.box(0,-.077,0,.135,.222,.16,'#d5572d',.026);
        m.box(0,-.207,.006,.114,.112,.121,'#ffc68e',.018);
      });
    }
    m.box(0,.369,0,.35,.329,.265,'#ef662b',.04);
    m.box(0,.32,0,.356,.07,.278,'#7a3826');
    m.box(0,.32,.148,.09,.062,.025,'#ffdf85',0,1);
    m.box(0,.395,-.181,.29,.277,.147,'#9a562a',.04);
    m.box(0,.53,0,.42,.103,.36,'#ffb62e',.028);
    m.group(Mat.create(0,.71+.012*Math.sin(t*3.2),0,0,-.14),()=>{
      m.box(0,0,0,.523,.446,.478,'#ef5127',.095);
      m.box(0,-.016,.152,.446,.326,.244,'#3d2332',.069);
      m.box(0,-.031,.205,.396,.242,.19,'#ffca8b',.054);
      for(let i of [-1,1])m.box(i*.087,-.023,.303,.041,.077,.025,'#221626',.009);
      m.cone(0,.128,0,.396,.394,.079,'#df8b3d',12);
      m.cone(0,.179,0,.37,.259,.052,'#ffdc97',12);
      m.cone(0,.237,0,.253,.213,.13,'#ffe3a6',10);
      m.cone(0,.21,0,.265,.25,.052,'#ad4c26',10);
      m.box(0,.214,.249,.091,.085,.05,'#ffe762',.014,1);
    });
  });
}
function animate(g,t,pose){
  const m=new Mesh();
  for(const c of g.coins){
    if(c.taken)continue;
    const {x,z}=c,q=t*2.5+x+z;
    m.disc(x,.007,z,.186,'#485678');
    m.group(Mat.create(x,.359+.056*Math.sin(q),z,.67*Math.sin(q),.92),()=>{
      m.cone(0,0,0,.217,.217,.087,'#e78b14',12);
      m.cone(0,.05,0,.217,.199,.026,'#ffdf55',12,1);
      m.disc(0,.066,0,.155,'#ec9319',12);
      m.disc(0,.07,0,.111,'#fff58a',4);
    });
    m.glow(x,.34,z,1.16,'#ffab17',.41);
  }
  if(!g.hasKey){
    const {x,z}=g.key;
    m.ring(x,.008,z,.346,.318,'#ffce52');
    m.group(Mat.create(x,.46+.063*Math.sin(3*t),z,.69+.13*Math.sin(t*3)),()=>{
      m.ring(-.186,.076,0,.192,.086,'#fff785',10);
      m.ring(-.186,.021,0,.191,.084,'#db8010',10);
      m.box(.15,.055,0,.423,.095,.097,'#ffda39',.018,1);
      for(let a of [.168,.312])m.box(a,.055,.079,.078,.095,.171,'#ffec73',.012,1);
    });
    m.glow(x,.39,z,1.9,'#ffac17',.58);
    for(let i=0;i<4;i++)m.glow(x+.32*Math.cos(t+i*2),.2+(i*.25+t*.45)%1,z+.27*Math.sin(t+i*2),.14,'#fff79d',2);
  }
  const {x,z}=g.exit,c=g.hasKey?'#62ffda':'#bd8dff';
  m.cone(x,.036,z,.464,.42,.072,'#25314c',10);
  m.ring(x,.076,z,.397,.348,c);
  for(let i of [-1,1]){
    m.box(x+i*.372,.45,z-.1,.18,.816,.221,'#48427e',.029);
    m.box(x+i*.372,.796,z-.1,.22,.182,.251,c,.036,1);
  }
  m.group(Mat.create(x,.52,z-.113,0,.97),()=>{
    m.disc(0,0,0,.413,g.hasKey?'#127e81':'#563a9f');
    m.ring(0,.006,0,.448,.395,c);
    m.ring(0,.01,0,.366,.347,c);
    for(let i=0;i<3;i++)m.ring(0,.015,0,.075+((t*.13+i*.09)%.27),.06+((t*.13+i*.09)%.27),c);
  });
  m.glow(x,.5,z,2,c,.8);
  for(let i=0;i<pose.path.length;i++){
    const v=pose.path[i];
    if(i===pose.path.length-1)m.ring(v.x,.019,v.z,.29,.258,'#aaffef');
    else m.disc(v.x,.014,v.z,.047,'#b6faff',8);
  }
  adventurer(m,g.player,t,pose);
  for(let i=0;i<64;i++){
    const x=(Math.sin(i*84.3)*.86+.5)*g.w+.23*Math.sin(t+i);
    const z=(Math.cos(i*7.8)*.81+.5)*g.h;
    m.glow(x,1+.41*Math.sin(t*.82+i),z,.06+.07*(1+Math.sin(t+i)),i%2?'#72ffe1':'#fff6a5',1.15);
  }
  for(const f of pose.sparks){
    const age=t-f.start;
    for(let i=0;i<12;i++){
      const a=i*TAU/12;
      m.glow(f.x+age*Math.cos(a),.2+age*2.6-age*age*2.9,f.z+age*Math.sin(a),.19,'#ffdb53',Math.max(0,2-age*3));
    }
  }
  return m;
}