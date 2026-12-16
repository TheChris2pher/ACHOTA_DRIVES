// All sound is synthesised with the Web Audio API (no audio files to download).
let ac,eo,eo2,eg,sg,wg,wf,noise,vol=.6,mv=.35,musicI=null;
export const audio={pitch:1,
 init(){if(ac){if(!this.muted)ac.resume?.();return}ac=new(window.AudioContext||window.webkitAudioContext)();
  eo=ac.createOscillator();eo.type=this.w||'sawtooth';eo2=ac.createOscillator();eo2.type='square';
  const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1400;eg=ac.createGain();eg.gain.value=0;
  const g2=ac.createGain();g2.gain.value=.5;eo.connect(lp);eo2.connect(g2).connect(lp);lp.connect(eg).connect(ac.destination);eo.start();eo2.start();
  const b=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;noise=b;
  const n=ac.createBufferSource();n.buffer=b;n.loop=true;const f=ac.createBiquadFilter();f.type='bandpass';f.frequency.value=1800;
  sg=ac.createGain();sg.gain.value=0;n.connect(f).connect(sg).connect(ac.destination);
  wf=ac.createBiquadFilter();wf.type='lowpass';wf.frequency.value=900;wg=ac.createGain();wg.gain.value=0;n.connect(wf).connect(wg).connect(ac.destination);   // rain / wind bed
  n.start();this.startMusic()},
 setVol(v){vol=v},setMusic(v){mv=v},
 mute(on){this.muted=on;if(!ac)return;on?ac.suspend?.():ac.resume?.()},   // used while an ad is playing
 engine(k,on,skid){if(!ac)return;const f=(50+k*160)*this.pitch;eo.frequency.value=f;eo2.frequency.value=f/2;eg.gain.value=on?.06*vol:0;sg.gain.value=on&&skid?.08*vol:0},
 weather(level,type){if(!ac)return;wg.gain.value=level*.07*vol;wf.frequency.value=type==='rain'?2400:type==='sand'?700:500},
 wave(t){this.w=t;if(eo)eo.type=t},
 beep(f,d=.2,type='sine',g=.15){if(!ac)return;const o=ac.createOscillator(),a=ac.createGain(),t=ac.currentTime;o.type=type;o.frequency.value=f;a.gain.setValueAtTime(g*vol,t);a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(ac.destination);o.start();o.stop(t+d)},
 sweep(f0,f1,d,type='sine',g=.15){if(!ac)return;const o=ac.createOscillator(),a=ac.createGain(),t=ac.currentTime;o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+d);
  a.gain.setValueAtTime(g*vol,t);a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(ac.destination);o.start();o.stop(t+d)},
 burst(freq,d,g=.2,type='highpass'){if(!ac)return;const n=ac.createBufferSource(),f=ac.createBiquadFilter(),a=ac.createGain(),t=ac.currentTime;n.buffer=noise;f.type=type;f.frequency.value=freq;
  a.gain.setValueAtTime(g*vol,t);a.gain.exponentialRampToValueAtTime(.001,t+d);n.connect(f).connect(a).connect(ac.destination);n.start();n.stop(t+d)},
 sfx(k){({nitro:()=>this.burst(1500,.5,.18),emp:()=>this.sweep(1800,120,.5,'sawtooth',.12),shk:()=>{this.sweep(180,40,.6,'sine',.4);this.burst(300,.4,.2,'lowpass')},
   shd:()=>this.sweep(300,1200,.35,'triangle',.15),rep:()=>[523,659,784].forEach((f,i)=>setTimeout(()=>this.beep(f,.15,'triangle'),i*80)),
   hit:()=>{this.burst(800,.3,.25,'bandpass');this.beep(110,.3,'square',.12)},blocked:()=>this.beep(1400,.12,'triangle'),ability:()=>this.sweep(400,1600,.3,'square',.08),
   ui:()=>this.beep(660,.06,'square',.05),crash:()=>{this.burst(400,.3,.3,'lowpass');this.beep(90,.3,'square',.1)},record:()=>[523,659,784,1046].forEach((f,i)=>setTimeout(()=>this.beep(f,.25,'triangle',.18),i*120))})[k]?.()},
 crash(){this.sfx('crash')},
 tone(f,d,type,g){if(!ac||!mv)return;const o=ac.createOscillator(),a=ac.createGain(),t=ac.currentTime;o.type=type;o.frequency.value=f;a.gain.setValueAtTime(g*mv,t);a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(ac.destination);o.start();o.stop(t+d)},
 startMusic(){if(musicI)return;let i=0;const f=n=>110*2**(n/12),L=[0,3,7,10,12,10,7,3,0,3,7,12,15,12,10,7],B=[0,0,-5,-5,-3,-3,-7,-7];
  musicI=setInterval(()=>{this.tone(f(L[i%16]+12),.14,'square',.04);if(i%2==0)this.tone(f(B[(i>>1)%8]-12),.28,'triangle',.18);if(i%4==0)this.tone(55,.08,'sine',.25);i++},150)}
};
