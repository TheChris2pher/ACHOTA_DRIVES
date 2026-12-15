// Shared by browser and server (no DOM). Ratings are 1-5:
// s=top speed  a=acceleration  h=handling  b=braking  d=drifting  u=durability.  lvl = player level needed to unlock.
// Every car has the same total (19) so no car is simply "best"; each trades strengths for weaknesses.
export const CARS={
 comet:  {name:'COMET',  cls:'Supercar',    s:5,a:3,h:3,b:3,d:2,u:3,lvl:1,color:0xff3b3b,stripe:0xffffff,wave:'sawtooth',pitch:1,  sc:[1,1,1]},
 bulldog:{name:'BULLDOG',cls:'Muscle Car',  s:4,a:3,h:2,b:2,d:3,u:5,lvl:1,color:0xe8a317,stripe:0x333333,wave:'square',  pitch:.6, sc:[1.15,1.12,1],kit:'bull'},
 sprite: {name:'SPRITE', cls:'Lightweight', s:3,a:5,h:5,b:4,d:1,u:1,lvl:1,color:0x22d3ee,stripe:0xfff700,wave:'sine',    pitch:1.6,sc:[.92,.9,.96],kit:'volt'},
 kaze:   {name:'KAZE',   cls:'Drift Car',   s:3,a:3,h:4,b:2,d:5,u:2,lvl:2,color:0x7c3aed,stripe:0xffffff,wave:'sawtooth',pitch:1.15,sc:[.98,.95,1],kit:'wing'},
 rhino:  {name:'RHINO',  cls:'Off-road SUV',s:3,a:3,h:3,b:3,d:2,u:5,lvl:3,color:0x4d7c0f,stripe:0x111111,wave:'square',  pitch:.7, sc:[1.12,1.3,1.02],kit:'suv',offroad:true},
 apex:   {name:'APEX',   cls:'Hypercar',    s:5,a:5,h:3,b:3,d:2,u:1,lvl:5,color:0xf2f2f2,stripe:0xff6a00,wave:'sawtooth',pitch:1.3,sc:[1.04,.88,1.08],kit:'wing'}
};
// Turns ratings into physics numbers (metres, seconds).
export const carCfg=c=>({vmax:36+c.s*3,acc:14+c.a*3,grip:5+c.h,brk:28+c.b*6,
  driftGrip:2.6-c.d*.22,driftSteer:1.25+c.d*.07,driftNit:8+c.d*3,dmg:1.36-c.u*.12,offroad:!!c.offroad});
