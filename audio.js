// 不依赖网络音频。用户点击声音开关后才申请音频上下文。
(function(){
  'use strict';
  const clamp=x=>Math.max(0,Math.min(1,x));
  const TAU=2*Math.PI;
  class NatureAudio {
    constructor(){
      this.enabled=false;
      this.nextBird=0;this.nextNote=0;this.nextInsect=0;this.index=0;
    }
    async toggle(){
      if(this.changing)return this.enabled;
      this.changing=true;
      try{
        if(!this.context){
          const Context=window.AudioContext||window.webkitAudioContext;
          if(!Context)return false;
          this.context=new Context();
          this.init();
        }
        const ctx=this.context;
        if(this.enabled){
          this.master.gain.setTargetAtTime(0,ctx.currentTime,.022);
          this.enabled=false;
          await new Promise(resolve=>setTimeout(resolve,130));
          await ctx.suspend();
        }else{
          await ctx.resume();
          this.enabled=ctx.state==='running';
          this.master.gain.setTargetAtTime(this.enabled ? .52 : 0,ctx.currentTime,.07);
        }
        return this.enabled;
      }catch{
        // 浏览器禁止播放或设备无可用音频输出时，仍能继续浏览三维场景。
        this.enabled=false;return false;
      }finally{this.changing=false}
    }
    init(){
      const ctx=this.context;
      this.master=ctx.createGain();
      this.master.gain.value=0;
      this.master.connect(ctx.destination);
      this.music=ctx.createGain();this.music.gain.value=0;this.music.connect(this.master);
      // 两条独立的循环白噪声经过不同频段的滤波，低沉的是风，高频轻响的是水。
      const texture=(seconds,freq,q)=>{
        const samples=ctx.createBuffer(1,Math.round(ctx.sampleRate*seconds),ctx.sampleRate);
        const data=samples.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
        source.buffer=samples;source.loop=true;filter.type='bandpass';
        filter.frequency.value=freq;filter.Q.value=q;gain.gain.value=0;
        source.connect(filter);filter.connect(gain);gain.connect(this.master);source.start();
        return {filter,gain};
      };
      this.air=texture(4.1,285,.65);
      this.surf=texture(3.7,1150,.74);
    }
    // 一个有起音和衰减的正弦音。鸣叫用扫频，音乐使用稳定的音高。
    tone(at,f0,f1,duration,amp,bus=this.master){
      if(amp<.0005)return;
      const ctx=this.context,o=ctx.createOscillator(),g=ctx.createGain();
      o.frequency.setValueAtTime(f0,at);
      o.frequency.exponentialRampToValueAtTime(f1,at+duration*.8);
      g.gain.setValueAtTime(.00001,at);
      g.gain.linearRampToValueAtTime(amp,at+duration*.18);
      g.gain.exponentialRampToValueAtTime(.00001,at+duration);
      o.connect(g);g.connect(bus);
      o.start(at);o.stop(at+duration+.02);
      o.onended=()=>{o.disconnect();g.disconnect()};
    }
    update(dt,cam,terrain,s){
      if(!this.enabled||!terrain)return;
      const t=this.context.currentTime,[x,y,z]=cam.pos;
      const h=terrain.heightAt(x,z);
      const high=clamp((y/s.maxHeight-.43)*1.65);
      // 检查脚下以及周围一小圈地形，湖岸也应听得到水。高度越大，水声越弱。
      const d=22;
      const shore=Math.min(h,terrain.heightAt(x+d,z),terrain.heightAt(x-d,z),
                           terrain.heightAt(x,z+d),terrain.heightAt(x,z-d));
      const lake=clamp(1-(shore-s.water)/12)*Math.exp(-Math.abs(y-s.water)/24);
      const ground=Math.exp(-Math.max(0,y-h)/75)*(1-high)*(1-lake);
      const day=clamp(.5+2.7*Math.sin(TAU*(s.time-6)/24));
      const dawn=Math.exp(-Math.pow((s.time-6.8)/1.4,2));
      const gust=.84+.09*Math.sin(.87*t)+.07*Math.sin(.23*t);
      const wave=.72+.2*Math.sin(1.58*t)+.08*Math.cos(2.8*t);
      this.air.filter.frequency.setTargetAtTime((245+230*high)*gust,t,.22);
      this.air.gain.gain.setTargetAtTime((.1+.24*high+.035*(1-day))*gust,t,.45);
      this.surf.gain.gain.setTargetAtTime(.18*lake*wave,t,.34);
      if(t>=this.nextBird){
        const f=1850+Math.random()*850;
        const strength=.038*ground*day*(.55+.78*dawn);
        this.tone(t,f,f*1.43,.19,strength);
        this.tone(t+.16,f*1.3,f*.85,.21,strength*.9);
        this.nextBird=t+(2.6+Math.random()*5)/(1+1.6*dawn);
      }
      if(t>=this.nextInsect){
        const vol=.009*(1-day)*ground;
        for(let j=0;j<4;j++)this.tone(t+j*.082,3900,4120,.069,vol);
        this.nextInsect=t+.85+Math.random()*.6;
      }
      // 航拍时用五声音阶写成缓慢的旋律，每四拍叠加低声部。
      const musicTarget=cam.tour?1:0;
      this.music.gain.setTargetAtTime(musicTarget,t,.38);
      if(cam.tour&&t>=this.nextNote){
        const phrase=[0,7,12,16,14,9,7,4,2,7,9,14,12,7,4,2];
        const i=this.index++%phrase.length, f=196*Math.pow(2,phrase[i]/12);
        this.tone(t,f,f,2.7,.065,this.music);
        this.tone(t,f*2,f*2,1.25,.013,this.music);
        if(i%4===0){
          const bass=[98,73.42,82.41,65.41][i/4];
          this.tone(t,bass,bass,5.1,.102,this.music);
          this.tone(t,bass*1.5,bass*1.5,4.4,.042,this.music);
        }
        this.nextNote=t+.93;
      }
    }
  }
  if(typeof window!=='undefined')window.NatureAudio=NatureAudio;
  if(typeof module!=='undefined'&&module.exports)module.exports=NatureAudio;
})();