// Ads + web-portal integration for ACHOTA DRIVES.
// One small wrapper so the game code never talks to a portal SDK directly.
//
// Which provider is used:
//   window.ACHOTA_PORTAL = 'crazygames' | 'poki' | 'playgama' | 'gamedistribution' | 'itch'
//                           (set by the portal build, see tools/build-portal.mjs; 'itch' = portal mode without ads)
//   window.ACHOTA_GD_ID   = GameDistribution game id (from the GD control panel)
//   window.ACHOTA_ADSENSE = 'ca-pub-XXXXXXXXXXXXXXXX' (your own site, once Google approves H5 Games Ads)
//   ?portal=mock in the URL                           (shows a fake 3-second ad, for testing)
// With none of these, every call is a harmless no-op and rewarded ads are simply not offered.
//
// Game-side contract:
//   ads.hooks.mute(true|false)  -> the game mutes/unmutes all sound and pauses while an ad plays
//   ads.gameplayStart()/gameplayStop() around actual driving
//   await ads.interstitial('race_end')  at natural breaks only
//   if(await ads.rewarded('test_drive')) grantReward()   only after the player chooses to watch

const MIN_GAP=120000;   // never ask for more than one interstitial every 2 minutes ourselves (portals add their own cooldown)
const qs=new URLSearchParams(location.search);
const pick=()=>{const p=(qs.get('portal')||window.ACHOTA_PORTAL||'').toLowerCase();
  if(['crazygames','poki','playgama','gamedistribution','mock'].includes(p))return p;
  if(window.ACHOTA_ADSENSE)return'adsense';
  return'none'};

const loadScript=(src,attrs={})=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.async=true;
  Object.entries(attrs).forEach(([k,v])=>s.setAttribute(k,v));s.onload=ok;s.onerror=()=>no(new Error('blocked: '+src));document.head.append(s)});

let playing=false,lastAd=Date.now(),busy=false,sdk=null,rewardsOff=false,noAds=false;   // rewardsOff: ads disabled/blocked -> never show a rewarded button that does nothing
const P={};   // provider implementations

// ---- CrazyGames (SDK v3) ----
P.crazygames={
  async init(){if(!window.CrazyGames?.SDK)await loadScript('https://sdk.crazygames.com/crazygames-sdk-v3.js');sdk=window.CrazyGames.SDK;
    if(sdk.environment==='uninitialized')await(window.ACHOTA_SDK_READY||sdk.init());   // the CrazyGames build starts the SDK before the game so saved data is ready
    if(sdk.environment==='disabled')throw new Error('CrazyGames SDK disabled on this domain');
    try{ads.device=sdk.user.systemInfo?.device?.type||null}catch{}           // 'desktop' | 'tablet' | 'mobile' (CrazyGames wants this, not touch detection)
    try{if(await sdk.ad.hasAdblock())rewardsOff=true}catch{}},
  loadingStart(){sdk.game.loadingStart()},loadingStop(){sdk.game.loadingStop()},
  start(){sdk.game.gameplayStart()},stop(){sdk.game.gameplayStop()},happy(){sdk.game.happytime()},
  show(type){return new Promise(ok=>{let started=false;
    sdk.ad.requestAd(type==='reward'?'rewarded':'midgame',{
      adStarted:()=>{started=true;ads.hooks.mute(true)},
      adFinished:()=>{if(started)ads.hooks.mute(false);ok(true)},
      adError:e=>{if(started)ads.hooks.mute(false);if(['adsDisabled','adsDisabledBasicLaunch','adblock'].includes(e?.code))rewardsOff=true;ok(false)}})})}
};

// ---- Poki (SDK v2) ----
P.poki={
  async init(){await loadScript('https://game-cdn.poki.com/scripts/v2/poki-sdk.js');sdk=window.PokiSDK;await sdk.init()},
  loadingStart(){},loadingStop(){sdk.gameLoadingFinished()},
  start(){sdk.gameplayStart()},stop(){sdk.gameplayStop()},happy(){},
  async show(type){
    if(type==='reward')return!!(await sdk.rewardedBreak(()=>ads.hooks.mute(true)).finally(()=>ads.hooks.mute(false)));
    await sdk.commercialBreak(()=>ads.hooks.mute(true)).finally(()=>ads.hooks.mute(false));return true}
};

// ---- Playgama Bridge (one SDK for Playgama + 25 partner platforms) ----
P.playgama={
  async init(){await loadScript('https://bridge.playgama.com/v2/stable/playgama-bridge.js');sdk=window.bridge;await sdk.initialize();
    try{sdk.platform.on(sdk.EVENT_NAME.PAUSE_STATE_CHANGED,p=>ads.hooks.mute(!!p));sdk.platform.on(sdk.EVENT_NAME.AUDIO_STATE_CHANGED,on=>ads.hooks.mute(!on))}catch{}
    try{if(!sdk.advertisement.isRewardedSupported)rewardsOff=true}catch{}},
  loadingStart(){},loadingStop(){try{sdk.platform.sendMessage('game_ready')}catch{}},
  start(){},stop(){},happy(){},
  show(type,name){return new Promise(ok=>{const A=sdk.advertisement,rw=type==='reward',ev=rw?sdk.EVENT_NAME.REWARDED_STATE_CHANGED:sdk.EVENT_NAME.INTERSTITIAL_STATE_CHANGED;
    let got=false,open=false,done=false;
    const h=st=>{if(done)return;if(st==='opened'){open=true;ads.hooks.mute(true)}else if(st==='rewarded')got=true;
      else if(st==='closed'||st==='failed'){done=true;if(open)ads.hooks.mute(false);try{A.off(ev,h)}catch{}ok(rw?got:st==='closed')}};
    A.on(ev,h);rw?A.showRewarded(name):A.showInterstitial(name)})}
};

// ---- GameDistribution (needs the game id from the GD control panel) ----
P.gamedistribution={
  async init(){if(!window.ACHOTA_GD_ID)throw new Error('ACHOTA_GD_ID not set');
    window.GD_OPTIONS={gameId:window.ACHOTA_GD_ID,onEvent(e){
      if(e.name==='SDK_GAME_PAUSE')ads.hooks.mute(true);else if(e.name==='SDK_GAME_START')ads.hooks.mute(false)}};
    await loadScript('https://html5.api.gamedistribution.com/main.min.js');
    for(let i=0;i<100&&!window.gdsdk;i++)await new Promise(r=>setTimeout(r,100));sdk=window.gdsdk;if(!sdk)throw new Error('gdsdk missing')},
  loadingStart(){},loadingStop(){},start(){},stop(){},happy(){},
  async show(type){try{await sdk.showAd(type==='reward'?'rewarded':undefined);return true}catch{return false}finally{ads.hooks.mute(false)}}
};

// ---- Google AdSense H5 Games Ads (own website) ----
P.adsense={
  async init(){window.adsbygoogle=window.adsbygoogle||[];window.adBreak=window.adConfig=function(o){adsbygoogle.push(o)};
    await loadScript('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(window.ACHOTA_ADSENSE),
      {crossorigin:'anonymous','data-ad-frequency-hint':'120s',...(qs.has('adtest')?{'data-adbreak-test':'on'}:{})});
    adConfig({preloadAdBreaks:'on',sound:'on'})},
  loadingStart(){},loadingStop(){},start(){},stop(){},happy(){},
  show(type,name){return new Promise(ok=>{let rewarded=false;
    if(type==='reward')adBreak({type:'reward',name,beforeAd:()=>ads.hooks.mute(true),afterAd:()=>ads.hooks.mute(false),
      beforeReward:showAd=>showAd(),adDismissed:()=>{},adViewed:()=>{rewarded=true},adBreakDone:()=>ok(rewarded)});
    else adBreak({type:'next',name,beforeAd:()=>ads.hooks.mute(true),afterAd:()=>ads.hooks.mute(false),adBreakDone:()=>ok(true)})})}
};

// ---- Mock (testing only): a fake 3-second ad overlay ----
P.mock={
  async init(){},loadingStart(){},loadingStop(){},start(){console.log('[ads] gameplayStart')},stop(){console.log('[ads] gameplayStop')},happy(){},
  show(type,name){return new Promise(ok=>{ads.hooks.mute(true);console.log('[ads] show',type,name);
    const d=document.createElement('div');d.style.cssText='position:fixed;inset:0;z-index:99999;background:#000c;color:#fff;display:grid;place-items:center;font:700 28px sans-serif';
    d.textContent=(type==='reward'?'REWARDED':'INTERSTITIAL')+' AD (test)';document.body.append(d);
    setTimeout(()=>{d.remove();ads.hooks.mute(false);ok(true)},3000)})}
};

export const ads={
  provider:'none',ready:null,device:null,
  hooks:{mute(){}},
  init(){this.provider=pick();const p=P[this.provider];
    if(window.ACHOTA_NOADS)rewardsOff=noAds=true;   // e.g. CrazyGames Basic Launch: SDK events only, no ads allowed
    this.ready=!p?Promise.resolve():p.init().then(()=>{try{p.loadingStart()}catch{}}).catch(e=>{console.warn('[ads]',e.message);this.provider='none'});
    return this.ready},
  get on(){return this.provider!=='none'},
  call(fn,...a){const p=P[this.provider];if(!p)return;try{return p[fn](...a)}catch(e){console.warn('[ads]',fn,e)}},
  loadingStop(){this.ready?.then(()=>this.call('loadingStop'))},
  gameplayStart(){if(playing||!this.on)return;playing=true;this.call('start')},
  gameplayStop(){if(!playing||!this.on)return;playing=false;this.call('stop')},
  happy(){this.call('happy')},
  // true when a rewarded ad can be offered on this platform
  get canReward(){return this.on&&!rewardsOff},
  async interstitial(name='break'){
    if(!this.on||noAds||busy||Date.now()-lastAd<MIN_GAP)return false;
    busy=true;this.gameplayStop();
    try{const r=await P[this.provider].show('next',name);lastAd=Date.now();return r}catch{return false}finally{busy=false}},
  async rewarded(name='reward'){
    if(!this.on||busy)return false;busy=true;this.gameplayStop();
    try{const r=await P[this.provider].show('reward',name);if(r)lastAd=Date.now();return!!r}catch{return false}finally{busy=false}}
};
