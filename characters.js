// Shared by browser and server (no DOM): characters, combat abilities, levels, achievements.
export const CHARS={
 shadow: {name:'SHADOW', lvl:1,col:'#8b5cf6',visor:'#22d3ee',ab:'CLOAK',        dur:5,  cd:24,desc:'Untargetable: EMP, Shockwave and Overload miss you for 5 s.',bio:'A street racer nobody has ever seen without the helmet.'},
 blaze:  {name:'BLAZE',  lvl:1,col:'#ff6a00',visor:'#ffd23f',ab:'INFERNO BOOST',dur:3.5,cd:26,desc:'+25% top speed and double acceleration for 3.5 s.',bio:'Ex-drag racer who only knows one pedal.'},
 titan:  {name:'TITAN',  lvl:1,col:'#eab308',visor:'#111827',ab:'BULWARK',      dur:5,  cd:28,desc:'Shield blocks attacks and wall damage for 5 s.',bio:'Former rally mechanic built like a roll cage.'},
 volt:   {name:'VOLT',   lvl:1,col:'#22d3ee',visor:'#fff700',ab:'OVERLOAD',     dur:.6, cd:30,eff:2.5,range:35,desc:'Shuts down the abilities and nitro of rivals within 35 m for 2.5 s.',bio:'Electronics hacker who wires her own ECUs.'},
 phantom:{name:'PHANTOM',lvl:2,col:'#e5e7eb',visor:'#b14dff',ab:'PHASE',        dur:3,  cd:24,desc:'Sharper steering, more grip, and drive through barriers for 3 s.',bio:'Touge legend who takes lines nobody else sees.'},
 storm:  {name:'STORM',  lvl:3,col:'#60a5fa',visor:'#e0f2fe',ab:'STORM RIDER',  dur:8,  cd:22,desc:'Ignores weather grip loss and sees through fog for 8 s.',bio:'Ice-road trucker turned racer.'}
};
export const COMBAT={
 emp:{name:'EMP PULSE',    key:'Q',cd:18,dur:3,  range:70,desc:'Hits the nearest rival ahead (70 m): no abilities or nitro for 3 s.'},
 shk:{name:'SHOCKWAVE',    key:'F',cd:16,dur:1.8,range:18,desc:'Slows every rival within 18 m for 1.8 s.'},
 shd:{name:'ENERGY SHIELD',key:'R',cd:20,dur:4,desc:'Blocks attacks and wall damage for 4 s.'},
 rep:{name:'REPAIR',       key:'C',cd:25,amt:35,desc:'Restores 35% vehicle condition.'}
};
export const MODES={classic:'Classic Racing',combat:'Combat Racing',trial:'Time Trial',arena:'Battle Arena',team:'Team Battle',survival:'Survival Race'};
export const COMBAT_MODES=['combat','arena','team'];                 // modes where abilities + weapons are active
export const RECORD_MODES=['classic','trial'];                       // modes whose times count for world records
export const ARENA={time:150,dmg:{emp:15,slow:20,overload:15},ko:3}; // Battle Arena: 150 s, damage per hit, points per KO
export const SURVIVAL={first:15,every:20};                           // Survival: first elimination at 15 s, then every 20 s
export const TEAM_PTS=[10,8,6,5,4,3];                                  // Team Battle: points by finishing position
export const HELMETS={std:{name:'Team colours',lvl:1},carbon:{name:'Carbon',col:'#2b2b2b',lvl:2},gold:{name:'Gold',col:'#f5c542',lvl:4},chrome:{name:'Chrome',col:'#dfe6ee',lvl:6},inferno:{name:'Inferno',col:'#ff3b1a',lvl:8}};
export const tierOf=r=>r>=1500?'Diamond':r>=1300?'Platinum':r>=1150?'Gold':r>=1000?'Silver':'Bronze';
// Career: beat the target time (seconds) to complete an event. Targets = measured AI time + ~12%. Each event unlocks the next. "car" = loaned car for that event.
export const CAREER=[
 {id:'c1',name:'First Steps',map:'sunset',mode:'trial',car:'comet',bots:0,time:41,xp:100,desc:'Learn Sunset Coast in the Comet.'},
 {id:'c2',name:'Coastal Cruise',map:'coastal',mode:'classic',bots:2,diff:'easy',time:64,xp:120,desc:'Race two rookies along the cliffs.'},
 {id:'c3',name:'Canyon Sprint',map:'canyon',mode:'trial',car:'sprite',bots:0,time:105,xp:150,desc:'Light car, tight canyon.'},
 {id:'c4',name:'Winter Muscle',map:'snow',mode:'classic',car:'rhino',bots:3,time:119,xp:170,desc:'Off-road grip on snow.'},
 {id:'c5',name:'Sand Brawl',map:'desert',mode:'combat',bots:3,time:115,xp:200,desc:'Fight through the sandstorm.'},
 {id:'c6',name:'Neon Drift',map:'neon',mode:'trial',car:'kaze',tod:'night',bots:0,time:163,xp:230,desc:'Drift car, city lights, rain.'},
 {id:'c7',name:'Hypercar Test',map:'sunset',mode:'trial',car:'apex',bots:0,time:41,xp:250,desc:'A loaned Apex. Don\'t waste it.'},
 {id:'c8',name:'Steel Town',map:'industrial',mode:'classic',bots:4,diff:'hard',time:217,xp:300,desc:'Four hard rivals through the fog.'},
 {id:'c9',name:'Sunset Bruiser',map:'coastal',mode:'trial',car:'bulldog',tod:'sunset',bots:0,time:67,xp:300,desc:'Heavy muscle car on a fast coast.'},
 {id:'c10',name:'The Mountain',map:'mountain',mode:'trial',car:'comet',bots:0,time:277,xp:400,desc:'10 km. The final exam.'}
];
// Daily + weekly challenges. Progress is counted by the server from validated race results.
export const CHALLENGES={
 daily:[{id:'d_fin',txt:'Finish 3 races',stat:'finish',goal:3,xp:60},{id:'d_hits',txt:'Land 5 combat hits',stat:'hits',goal:5,xp:60},{id:'d_km',txt:'Drive 10 km',stat:'km',goal:10,xp:60},
   {id:'d_onl',txt:'Finish an online race',stat:'online',goal:1,xp:80},{id:'d_drift',txt:'Score 2,000 drift points',stat:'drift',goal:2000,xp:70},{id:'d_cmb',txt:'Finish 2 combat races',stat:'combat',goal:2,xp:60}],
 weekly:[{id:'w_fin',txt:'Finish 15 races',stat:'finish',goal:15,xp:250},{id:'w_km',txt:'Drive 60 km',stat:'km',goal:60,xp:250},{id:'w_win',txt:'Win 3 online races',stat:'win',goal:3,xp:300},
   {id:'w_hits',txt:'Land 40 combat hits',stat:'hits',goal:40,xp:250},{id:'w_drift',txt:'Score 20,000 drift points',stat:'drift',goal:20000,xp:250},{id:'w_onl',txt:'Finish 8 online races',stat:'online',goal:8,xp:250}]
};
export function activeChallenges(now=Date.now()){const day=Math.floor(now/864e5),week=Math.floor((day+3)/7),pick=(list,k,n)=>[0,1,2].map(i=>list[(k*n+i*(n+1))%list.length]).filter((c,i,a)=>a.indexOf(c)===i);
  return{dayKey:day,weekKey:week,daily:pick(CHALLENGES.daily,day,1),weekly:pick(CHALLENGES.weekly,week,1)}}
export const levelOf=xp=>Math.floor(Math.sqrt((xp||0)/120))+1;
export const xpFor=l=>120*(l-1)**2;
export const ACH={first_finish:'First Finish',first_win:'First Online Win',races10:'10 Races',world_record:'World Record Holder',combat_ace:'Combat Ace (25 hits)',level5:'Reached Level 5',globetrotter:'Finished on every map'};
