/* CROWNFALL v234 «كل شيء جديد» — deep FPS overhaul: clearer districts/landmarks/objectives,
   smoother movement+weapon feel, fairer flanking/cover AI, wet-ground lighting, adaptive quality.
   Save shape + one-time rewards unchanged from v233. WebGL 3D open world (photorealistic textures,
   merged geometry, lighting/fog) + v221 loadout/clash/domination gameplay.
   Automatic fallback to the 2D raycaster if WebGL is unavailable. */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
function clamp(v,a,b){return v<a?a:v>b?b:v}
function dist2(ax,ay,bx,by){var dx=ax-bx,dy=ay-by;return dx*dx+dy*dy}
function normAng(a){while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a}
function fpsSave(){
  if(typeof s==='undefined')return {done:{},best:{}};
  if(!s.fps||typeof s.fps!=='object'||Array.isArray(s.fps))s.fps={done:{},best:{}};
  if(!s.fps.done||typeof s.fps.done!=='object')s.fps.done={};
  if(!s.fps.best||typeof s.fps.best!=='object')s.fps.best={};
  if(!(s.fps.crystals>=0))s.fps.crystals=0;
  if(typeof s.fps.tut!=='boolean')s.fps.tut=false;
  if(!s.fps.loadout||typeof s.fps.loadout!=='object'||Array.isArray(s.fps.loadout))s.fps.loadout={};
  if(['rifle','smg','sniper'].indexOf(s.fps.loadout.primary)<0)s.fps.loadout.primary='rifle';
  if(['speed','armor','ammo'].indexOf(s.fps.loadout.perk)<0)s.fps.loadout.perk='speed';
  if(['roam','clash','dom'].indexOf(s.fps.mode)<0)s.fps.mode='roam';
  if(['easy','normal','hard'].indexOf(s.fps.difficulty)<0)s.fps.difficulty='normal';
  if(!(s.fps.fov>=70&&s.fps.fov<=110))s.fps.fov=92;
  return s.fps;
}
function cfg(){
  if(window.__cfSettings)return window.__cfSettings();
  return {sens:1,quality:'high',hand:'right',vibrate:true};
}
function vib(ms){if(window.__cfVibrate)window.__cfVibrate(ms)}
/* ================= OPEN WORLD MAP (64x48) =================
   Human scale: 1 tile ~ 2.2m. Avenues 3 tiles (~6.6m) wide, alleys 2,
   doors/windows in textures sized to a ~1.8m person, walls ~2 tiles tall.
   Districts: gate NW, tower N, castle NE, barracks W, plaza center,
   generator E, market SW, forge SE, docks S, gardens NW-center. */
var WW=64,WH=48;
var BLOCKS=(function(){
  var b=[];
  function R(x,y,w,h,t){b.push([x,y,w,h,t])}
  /* building bands between avenues x:11-13,23-25,35-37,47-49 and streets y:10-12,20-22,30-32,40-42 */
  var cols=[[1,9],[14,8],[26,8],[38,8],[50,13]];
  var rows=[[1,8],[13,6],[23,6],[33,6],[43,4]];
  var texCycle=[2,1,2,6,1,2,5,1,6,2];
  var n=0;
  rows.forEach(function(rw,ri){
    cols.forEach(function(cl,ci){
      if(ri===2&&ci===2)return; /* central plaza open */
      var t=texCycle[(n++)%texCycle.length];
      if(ri===0&&ci===0)t=4;              /* gate fort NW */
      if(ri===0&&ci===4)t=5;              /* castle NE */
      if(ci===4&&ri>=1&&ri<=3)t=6;        /* industrial east */
      if(ri===4&&ci===2)return;           /* south spawn square */
      /* split some blocks with a 2-wide alley */
      if((ri+ci)%3===0&&cl[1]>=8){
        R(cl[0],rw[0],3,rw[1],t);
        R(cl[0]+5,rw[0],cl[1]-5,rw[1],t===5?5:((ri+ci)%2?1:2));
      }else R(cl[0],rw[0],cl[1],rw[1],t);
    });
  });
  /* pillars / statues in plazas */
  [[18,16],[30,16],[42,16],[18,26],[42,26],[18,36],[30,36],[42,36],[6,26],[55,36]]
    .forEach(function(p){R(p[0],p[1],1,1,3)});
  /* low crates/barriers (tex 7): cover + vaultable */
  [[12,16,1,3],[24,27,3,1],[36,16,1,3],[48,27,3,1],[12,36,3,1],[30,21,1,2],
   [44,11,3,1],[18,31,1,2],[54,21,1,3],[6,41,3,1],[40,41,3,1],[24,6,1,3]]
    .forEach(function(c){R(c[0],c[1],c[2],c[3],7)});
  return b;
})();
var DISTRICTS=[
 {name:'🏰 القلعة الملكية',x:50,y:0,w:14,h:12},
 {name:'🚪 بوابة التاج',x:0,y:0,w:14,h:12},
 {name:'🗼 برج الأثير',x:26,y:0,w:12,h:12},
 {name:'🌿 حدائق البخار',x:14,y:0,w:12,h:12},
 {name:'🎖 الثكنة',x:0,y:12,w:14,h:11},
 {name:'⛲ ساحة التاج',x:23,y:20,w:18,h:13},
 {name:'⚙ حي مولد البخار',x:47,y:20,w:17,h:13},
 {name:'🛍 السوق الملكي',x:0,y:32,w:16,h:16},
 {name:'🔥 حي المسبك',x:47,y:32,w:17,h:16},
 {name:'⚓ أرصفة القناة',x:16,y:40,w:31,h:8},
 {name:'🏙 الأحياء القديمة',x:14,y:12,w:33,h:20}
];
var OBJECTIVES={
 gate:{id:'m1',name:'تطهير بوابة التاج',x:12.5,y:5.5,reward:{gold:600,steam:200,gems:3,xp:120}},
 gen:{id:'m2',name:'الدفاع عن مولد البخار',x:53.5,y:26.5,reward:{gold:900,steam:450,gems:5,xp:180}},
 castle:{id:'m3',name:'اقتحام القلعة وهزيمة زعيم الظل',x:55.5,y:11.5,reward:{gold:1500,steam:700,gems:10,xp:300}},
 observatory:{id:'m4',name:'تحرير مرصد الأثير من أشباح الفسفور',x:32.5,y:6.5,reward:{gold:1100,steam:520,gems:7,xp:240}}
};
var DOM_POINTS=[
 {id:'A',name:'أ',label:'بوابة التاج',x:12.5,y:5.5},
 {id:'B',name:'ب',label:'ساحة التاج',x:32.5,y:26.5},
 {id:'C',name:'ج',label:'القلعة الملكية',x:55.5,y:11.5}];
var ETYPES={
 E:{img:'art/barbarian.webp',hp:70,speed:1.7,dmg:9,range:1.15,rate:0.9,scale:0.88,name:'جندي ظل',score:100},
 R:{img:'art/guard.webp',hp:60,speed:1.15,dmg:6,range:11,rate:1.85,scale:0.86,name:'رامي ظل',score:150,shooter:true},
 B:{img:'art/barbarian.webp',hp:240,speed:0.85,dmg:22,range:1.35,rate:1.4,scale:1.12,name:'ضخم الظل',score:300},
 W:{img:'art/mage.webp',hp:90,speed:2.35,dmg:11,range:10,rate:1.45,scale:0.9,name:'شبح الفسفور',score:260,shooter:true,wraith:true},
 Z:{img:'art/barbarian.webp',hp:850,speed:0.98,dmg:30,range:1.6,rate:1.2,scale:1.32,name:'زعيم الظل',score:1000,boss:true}
};
var ALLY_TYPES=[
 {img:'art/guard.webp',name:'الحارس رامي',hp:135,dmg:12,rate:1.1,speed:1.9,scale:0.87},
 {img:'art/archer.webp',name:'الرامية ليلى',hp:115,dmg:16,rate:1.45,speed:2.05,scale:0.85},
 {img:'art/mage.webp',name:'المخترع سليم',hp:120,dmg:13,rate:1.3,speed:1.8,scale:0.88},
 {img:'art/merchant.webp',name:'التاجرة نور',hp:105,dmg:10,rate:1.05,speed:2.0,scale:0.85}];
var WEAPON_DEFS={
 rifle:{id:'rifle',name:'بندقية البخار الفسفورية',dmg:26,rate:0.14,mag:24,reserve:240,reload:1.35,spread:0.018,kick:0.012,auto:true,color:'#63ddea',img:'art/weapon-rifle.webp',range:26,adsZoom:0.82,stats:{dmg:55,rng:70,spd:60}},
 smg:{id:'smg',name:'رشاش الأثير السريع',dmg:15,rate:0.075,mag:36,reserve:324,reload:1.15,spread:0.034,kick:0.007,auto:true,color:'#7dff3a',proc:'smg',range:17,adsZoom:0.9,stats:{dmg:38,rng:42,spd:96}},
 sniper:{id:'sniper',name:'قناصة التاج البعيدة',dmg:120,rate:1.25,mag:5,reserve:45,reload:2.4,spread:0.0015,kick:0.055,auto:false,color:'#ffe16e',proc:'sniper',range:42,adsZoom:0.34,scope:true,stats:{dmg:98,rng:100,spd:22}},
 cannon:{id:'cannon',name:'مدفع اليد الثقيل',dmg:95,rate:0.85,mag:5,reserve:40,reload:2.3,spread:0.006,kick:0.05,auto:false,color:'#ff9de2',img:'art/weapon-cannon.webp',range:22,adsZoom:0.8,stats:{dmg:88,rng:55,spd:30}}
};
var PERKS={
 speed:{name:'⚡ خفة الحركة',desc:'سرعة حركة +12% وانزلاق أطول'},
 armor:{name:'🛡 درع الأثير',desc:'درع بداية 80 وتجدد أسرع'},
 ammo:{name:'🎒 ذخيرة وفيرة',desc:'ذخيرة +50% وقنبلة إضافية'}};
function diffMul(){
  var d=fpsSave().difficulty;
  return d==='easy'?{hp:0.85,dmg:0.7}:d==='hard'?{hp:1.2,dmg:1.35}:{hp:1,dmg:1};
}
function buildWorld(){
  var walls=[],y,x;
  for(y=0;y<WH;y++){walls.push([]);for(x=0;x<WW;x++)
    walls[y].push((x===0||y===0||x===WW-1||y===WH-1)?1:0)}
  BLOCKS.forEach(function(b){
    for(var j=b[1];j<b[1]+b[3];j++)for(var i=b[0];i<b[0]+b[2];i++)
      if(i>0&&j>0&&i<WW-1&&j<WH-1)walls[j][i]=b[4];
  });
  return walls;
}
function makeEnemy(type,x,y,group){
  var t=ETYPES[type],dm=diffMul();
  return {type:type,x:x,y:y,hx:x,hy:y,hp:Math.round(t.hp*dm.hp),max:Math.round(t.hp*dm.hp),
   dmgMul:dm.dmg,state:'patrol',tx:x,ty:y,alert:0,lastX:x,lastY:y,lastT:-9,strafe:(Math.random()<.5?-1:1),strafeT:1+Math.random()*2,burst:0,coverX:null,coverY:null,coverT:0,windup:0,flank:(Math.random()<.5?-1:1),
   wait:Math.random()*2,atkCd:0,flash:0,dead:0,phase:Math.random()*9,group:group||'patrol',respawnT:0};
}
function makeAlly(i,x,y){
  var t=ALLY_TYPES[i%ALLY_TYPES.length];
  return {ally:true,ai:i,img:t.img,name:t.name,x:x,y:y,hx:x,hy:y,hp:t.hp,max:t.hp,
   dmg:t.dmg,rate:t.rate,speed:t.speed,scale:t.scale,atkCd:Math.random(),flash:0,dead:0,
   phase:Math.random()*9,respawnT:0,tx:x,ty:y,wait:0,strafe:(Math.random()<.5?-1:1),strafeT:1+Math.random()*2,lastHurt:-9};
}
function spawnPopulation(){
  var e=[];
  e.push(makeEnemy('E',4.5,4.5,'gate'),makeEnemy('E',12.5,6.5,'gate'),
         makeEnemy('R',12.5,3.5,'gate'),makeEnemy('E',4.5,7.5,'gate'),
         makeEnemy('B',12.5,5.5,'gate'));
  e.push(makeEnemy('Z',55.5,11.5,'castle'),makeEnemy('R',52.5,11.5,'castle'),
         makeEnemy('R',58.5,11.5,'castle'),makeEnemy('B',55.5,13.5,'castle'));
  e.push(makeEnemy('W',30.5,5.5,'observatory'),makeEnemy('W',34.5,7.5,'observatory'),makeEnemy('R',32.5,3.5,'observatory'));
  [[6.5,16.5],[18.5,15.5],[30.5,6.5],[42.5,15.5],[18.5,26.5],[44.5,36.5],
   [8.5,36.5],[24.5,44.5],[40.5,44.5],[54.5,36.5],[12.5,26.5],[36.5,26.5]]
   .forEach(function(p,i){e.push(makeEnemy(i%3===1?'R':'E',p[0],p[1]))});
  return e;
}
var PICKUPS_DEF=[
 ['hp',32.5,26.5],['ammo',12.5,26.5],['hp',53.5,36.5],['ammo',32.5,11.5],
 ['hp',18.5,11.5],['ammo',56.5,26.5],['hp',36.5,21.5],['ammo',24.5,36.5],
 ['hp',6.5,44.5],['ammo',48.5,11.5],['hp',44.5,44.5],['ammo',18.5,44.5]];
var CRYSTALS_DEF=[
 [6.5,11.5],[18.5,6.5],[32.5,6.5],[60.5,11.5],[8.5,44.5],[24.5,26.5],
 [42.5,26.5],[56.5,44.5],[18.5,44.5],[48.5,6.5]];
var LANDMARKS=[
 {img:'art/building-tower.webp',x:31.5,y:4.5,s:2.7,name:'🗼 برج الأثير'},
 {img:'art/building-royal.webp',x:56.5,y:4.5,s:2.9,name:'🏰 القلعة الملكية'},
 {img:'art/building-hq.webp',x:32.5,y:23.5,s:1.65,name:'⛲ ساحة التاج'},
 {img:'art/building-cannon.webp',x:6.5,y:16.5,s:2.0,name:'🎖 الثكنة'},
 {img:'art/building-pump.webp',x:53.5,y:26.5,s:2.4,name:'⚙ مولد البخار'},
 {img:'art/building-forge.webp',x:55.5,y:36.5,s:2.2,name:'🔥 المسبك'},
 {img:'art/building-barracks.webp',x:6.5,y:26.5,s:2.1,name:'🏯 بوابة التاج'}];
var LAMPS=[[12.5,11.5],[24.5,11.5],[36.5,11.5],[48.5,11.5],[12.5,21.5],[24.5,21.5],
 [36.5,21.5],[48.5,21.5],[12.5,31.5],[24.5,31.5],[36.5,31.5],[48.5,31.5],
 [12.5,41.5],[24.5,41.5],[36.5,41.5],[48.5,41.5],[32.5,26.5],[6.5,26.5]];
function crystalTaken(){
  try{return JSON.parse(localStorage.getItem('crownfall_fps_crystals')||'[]')}catch(e){return[]}
}
function crystalMark(i){
  try{var a=crystalTaken();if(a.indexOf(i)<0)a.push(i);
    localStorage.setItem('crownfall_fps_crystals',JSON.stringify(a))}catch(e){}
}
/* ================= DOM ================= */
var root,canvas,ctx,mapCanvas,mapCtx,built=false;
function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e}
function buildDom(){
  if(built)return;built=true;
  root=el('div');root.id='fps';
  glCanvas=el('canvas');glCanvas.id='fpsGl';root.appendChild(glCanvas);
  canvas=el('canvas');canvas.id='fpsCanvas';root.appendChild(canvas);
  ctx=canvas.getContext('2d');
  var grade=el('div');grade.id='fpsGrade';root.appendChild(grade);
  var vig=el('div');vig.id='fpsVig';root.appendChild(vig);
  var top=el('div','fpsHud');top.id='fpsTop';
  top.innerHTML='<div id="fpsObj"></div>';
  mapCanvas=el('canvas');mapCanvas.id='fpsMap';mapCanvas.width=192;mapCanvas.height=144;
  top.appendChild(mapCanvas);root.appendChild(top);mapCtx=mapCanvas.getContext('2d');
  var vit=el('div','fpsHud');vit.id='fpsVitals';
  vit.innerHTML='<div style="font-weight:1000;font-size:13px">❤ <span id="fpsHpT">100</span> &nbsp;🛡 <span id="fpsShT">50</span></div>'+
   '<div class="fpsBar"><i id="fpsHpFill"></i></div><div class="fpsBar"><i id="fpsShFill"></i></div>'+
   '<div class="fpsBar fpsStam"><i id="fpsStFill"></i></div>';
  root.appendChild(vit);
  var ammo=el('div','fpsHud');ammo.id='fpsAmmo';
  ammo.innerHTML='<b id="fpsMag">24</b> <span>/ <span id="fpsRes">240</span></span><small id="fpsWname"></small>';
  root.appendChild(ammo);
  var cross=el('div');cross.id='fpsCross';root.appendChild(cross);
  var hm=el('div');hm.id='fpsHitmark';root.appendChild(hm);
  var dd=el('div');dd.id='fpsDmgDir';dd.innerHTML='<i></i>';root.appendChild(dd);
  var bannerEl=el('div');bannerEl.id='fpsBanner';root.appendChild(bannerEl);
  var feed=el('div');feed.id='fpsFeed';root.appendChild(feed);
  var modeHud=el('div','fpsHud');modeHud.id='fpsModeHud';root.appendChild(modeHud);
  var scope=el('div');scope.id='fpsScope';root.appendChild(scope);
  var streakB=el('button');streakB.id='fpsStreak';streakB.textContent='☄ قصف أثيري جاهز!';
  streakB.style.display='none';root.appendChild(streakB);
  streakB.onclick=function(){useAirstrike()};
  var joy=el('div');joy.id='fpsJoy';joy.innerHTML='<div id="fpsJoyKnob"></div>';root.appendChild(joy);
  function ctl(id,label){var b=el('button','fpsCtl',label);b.id=id;root.appendChild(b);return b}
  ctl('fpsFire','🔥 إطلاق');ctl('fpsAds','🎯 تصويب');ctl('fpsReload','↻ تلقيم');
  ctl('fpsSwap','⇄ سلاح');ctl('fpsCrouch','⬇ انحناء');ctl('fpsRun','⚡ ركض');
  ctl('fpsJump','⬆ قفز');ctl('fpsPause','⏸');
  ctl('fpsGrenade','💣 قنبلة');ctl('fpsMelee','🗡 قريبة');
  var menu=el('div','fpsSheet');menu.id='fpsMenu';
  menu.innerHTML='<div class="fpsPanel fpsPanelWide"><h2>🎖 عمليات التاج — عالم ثلاثي الأبعاد 64×48</h2>'+
   '<p>مدينة-قلعة فكتورية فسفورية بمحرك ثلاثي الأبعاد حقيقي وخامات واقعية: أحياء وشوارع وميادين ومبانٍ وأبراج. اختر الطور وجهّز عتادك، ثم انطلق بحرية كاملة.</p>'+
   '<div class="fpsSec">الطور</div><div class="fpsChips" id="fpsModes"></div>'+
   '<div class="fpsSec">السلاح الرئيسي</div><div class="fpsChips" id="fpsPrimaries"></div>'+
   '<div id="fpsWStats"></div>'+
   '<div class="fpsSec">المهارة</div><div class="fpsChips" id="fpsPerks"></div>'+
   '<div class="fpsSec">الصعوبة ومجال الرؤية</div>'+
   '<div class="fpsChips" id="fpsDiffs"></div>'+
   '<div class="fpsFovRow"><span>👁 مجال الرؤية <b id="fpsFovVal"></b>°</span>'+
   '<input type="range" id="fpsFov" min="70" max="110" step="1"></div>'+
   '<div class="fpsSec">أهداف التجول</div><div class="fpsMissions" id="fpsCards"></div>'+
   '<div class="fpsRow"><button class="fpsBtn" id="fpsEnter">▶ دخول العمليات</button>'+
   '<button class="fpsBtn alt" id="fpsMenuClose">عودة للمدينة</button>'+'<button class="fpsBtn alt" id="fpsMenuSet">⚙ إعدادات</button></div></div>';
  root.appendChild(menu);
  var sheet=el('div','fpsSheet');sheet.id='fpsSheet';
  sheet.innerHTML='<div class="fpsPanel" style="text-align:center"><h2 id="fpsSheetTitle"></h2><p id="fpsSheetBody"></p>'+
   '<div class="fpsRow"><button class="fpsBtn" id="fpsSheetMain"></button>'+
   '<button class="fpsBtn alt" id="fpsSheetAlt"></button></div></div>';
  root.appendChild(sheet);
  var tut=el('div','fpsSheet');tut.id='fpsTut';
  tut.innerHTML='<div class="fpsPanel" style="text-align:center"><h2>🌆 عالم التاج المفتوح</h2>'+
   '<p style="font-size:15px;line-height:2">🕹 العصا للحركة الحرة • اسحب للنظر 360°<br>'+
   '🔥 إطلاق • 🎯 تصويب • 💣 قنبلة • 🗡 ضربة قريبة<br>'+
   '⚡ اركض ثم انحنِ للانزلاق (واقفز أثناءه للاندفاع) • اقفز فوق الحواجز أو تسلّقها<br>'+
   '⬇ انحناء ثم زحف • شريط أخضر = لياقة الركض والانزلاق<br>'+
   '🔥 سلسلة 3 = درع وذخيرة • سلسلة 5 = قصف أثيري</p>'+
   '<div class="fpsRow"><button class="fpsBtn" id="fpsTutOk">▶ ابدأ التجول</button></div></div>';
  root.appendChild(tut);
  document.body.appendChild(root);
  bindControls();
  $('fpsMenuClose').onclick=function(){closeFps()};
  $('fpsEnter').onclick=function(){startWorld(fpsSave().mode)};
  $('fpsFov').oninput=function(e){
    var fs=fpsSave();fs.fov=parseInt(e.target.value,10)||92;
    $('fpsFovVal').textContent=fs.fov;
    if(typeof save==='function')save(true);};
  $('fpsPause').onclick=function(){pauseGame(true)};
  $('fpsMenuSet').onclick=function(){var i=$('infoBtn');if(i)i.click()};
  $('fpsTutOk').onclick=function(){
    $('fpsTut').classList.remove('show');
    var fs=fpsSave();fs.tut=true;if(typeof save==='function')save(true);
    lastT=performance.now();};
}
function addEntryButton(){
  var actions=document.querySelector('.bottom .actions');
  if(!actions||$('fpsBtn'))return;
  var b=el('button',null,'🎯 تصويب');b.id='fpsBtn';b.className='battle';
  b.onclick=function(){openMenu()};
  actions.insertBefore(b,actions.firstChild);
}
/* ================= textures ================= */
var TEX={};
function makeTex(kind){
  var c=document.createElement('canvas');c.width=c.height=128;var g=c.getContext('2d');
  var base={stone:'#3d4257',window:'#343a52',pillar:'#4a3f5c',gate:'#2c2f45',royal:'#46355a'}[kind]||'#3d4257';
  g.fillStyle=base;g.fillRect(0,0,128,128);
  for(var y=0;y<8;y++)for(var x=0;x<4;x++){
    var ox=(y%2)*16;g.fillStyle='rgba(255,255,255,'+(0.03+((x*7+y*13)%5)*0.012)+')';
    g.fillRect(x*32+ox-16,y*16,30,14);
    g.strokeStyle='rgba(0,0,0,.45)';g.strokeRect(x*32+ox-16.5,y*16+.5,30,14);
  }
  g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,112,128,16);
  if(kind==='window'||kind==='royal'){
    var cols=kind==='royal'?['#ff2bd6','#63ddea']:['#63ddea','#7dff3a'];
    for(var i=0;i<2;i++){
      var wx=22+i*52,wy=18;
      var grad=g.createRadialGradient(wx+16,wy+30,4,wx+16,wy+30,44);
      grad.addColorStop(0,cols[i]);grad.addColorStop(1,'rgba(0,0,0,0)');
      g.globalAlpha=.55;g.fillStyle=grad;g.fillRect(wx-22,wy-16,76,96);g.globalAlpha=1;
      g.fillStyle=cols[i];g.beginPath();
      g.moveTo(wx,wy+62);g.lineTo(wx,wy+16);g.quadraticCurveTo(wx+16,wy-6,wx+32,wy+16);
      g.lineTo(wx+32,wy+62);g.closePath();g.fill();
      g.fillStyle='rgba(255,255,255,.75)';g.fillRect(wx+13,wy+8,6,54);
      g.strokeStyle='#151222';g.lineWidth=4;g.stroke();
      g.beginPath();g.moveTo(wx,wy+34);g.lineTo(wx+32,wy+34);g.stroke();
    }
  }
  if(kind==='pillar'){
    g.fillStyle='#5b4a73';g.fillRect(34,0,60,128);
    g.fillStyle='rgba(255,255,255,.14)';g.fillRect(42,0,10,128);
    g.fillStyle='#e7bd5c';g.fillRect(28,8,72,10);g.fillRect(28,110,72,10);
    g.fillStyle='#63ddea';g.shadowColor='#63ddea';g.shadowBlur=14;
    g.beginPath();g.arc(64,64,11,0,7);g.fill();g.shadowBlur=0;
  }
  if(kind==='gate'){
    g.fillStyle='#1d2033';g.fillRect(14,10,100,118);
    g.strokeStyle='#e7bd5c';g.lineWidth=5;g.strokeRect(14,10,100,118);
    g.strokeStyle='rgba(231,189,92,.55)';g.lineWidth=3;
    for(var b2=0;b2<5;b2++){g.beginPath();g.moveTo(30+b2*18,12);g.lineTo(30+b2*18,126);g.stroke()}
    g.fillStyle='#ff2bd6';g.shadowColor='#ff2bd6';g.shadowBlur=16;
    g.beginPath();g.arc(64,58,9,0,7);g.fill();g.shadowBlur=0;
  }
  return c;
}
function imgTex(src,fallback){
  var c=document.createElement('canvas');c.width=c.height=256;
  var g=c.getContext('2d');g.drawImage(fallback,0,0,256,256);
  var im=new Image();
  im.onload=function(){g.drawImage(im,0,0,256,256)};
  im.src=src;
  return c;
}
function ensureTex(){
  if(TEX[1])return;
  TEX[1]=imgTex('art/tex-stone.webp',makeTex('stone'));
  TEX[2]=imgTex('art/tex-royal.webp',makeTex('window'));
  TEX[3]=makeTex('pillar');
  TEX[4]=makeTex('gate');
  TEX[5]=imgTex('art/tex-palace.webp',makeTex('royal'));
  TEX[6]=imgTex('art/tex-industrial.webp',makeTex('stone'));
  TEX[7]=(function(){ /* low crate / barrier */
    var c=document.createElement('canvas');c.width=c.height=128;var g=c.getContext('2d');
    g.fillStyle='#4c3a26';g.fillRect(0,0,128,128);
    for(var i=0;i<4;i++){g.fillStyle=i%2?'#5d472e':'#54402a';g.fillRect(0,i*32,128,30);
      g.strokeStyle='rgba(0,0,0,.6)';g.strokeRect(-2,i*32,132,30)}
    g.strokeStyle='#2c2013';g.lineWidth=10;
    g.beginPath();g.moveTo(4,4);g.lineTo(124,124);g.moveTo(124,4);g.lineTo(4,124);g.stroke();
    g.fillStyle='#63ddea';g.shadowColor='#63ddea';g.shadowBlur=10;
    g.fillRect(0,0,128,5);g.shadowBlur=0;
    return c;
  })();
}
var SPRITES={};
function sprite(src){
  if(!SPRITES[src]){var im=new Image();im.src=src;SPRITES[src]=im}
  return SPRITES[src];
}
/* ================= state ================= */
var G=null,raf=0,lastT=0;
function startWorld(mode){
  buildDom();ensureTex();
  var fs=fpsSave();
  mode=['roam','clash','dom'].indexOf(mode)>=0?mode:fs.mode;
  var primary=WEAPON_DEFS[fs.loadout.primary],side=WEAPON_DEFS.cannon;
  var perk=fs.loadout.perk;
  var ammoMul=perk==='ammo'?1.5:1;
  G={mode:mode,walls:buildWorld(),W:WW,H:WH,
   enemies:mode==='roam'?spawnPopulation():[],
   allies:[],pickups:PICKUPS_DEF.map(function(p){return {kind:p[0],x:p[1],y:p[2],taken:0}}),
   px:36.5,py:45.5,dir:-Math.PI/2,pitch:0,vx:0,vy:0,z:0,vz:0,
   hp:100,shield:(perk==='armor'?80:50)+(window.__cf230?window.__cf230().shield:0),shieldMax:(perk==='armor'?80:50)+(window.__cf230?window.__cf230().shield:0),lastHurt:-9,wi:0,
   loadWeapons:[primary,side],
   mag:[primary.mag,side.mag],
   res:[Math.round(primary.reserve*ammoMul),Math.round(side.reserve*ammoMul)],
   fireCd:0,reloadT:0,ads:false,crouch:false,stance:0,run:false,recoil:0,flash:0,bob:0,
   slideT:0,slideDx:0,slideDy:0,grenades:perk==='ammo'?3:2,grenadeCd:0,meleeCd:0,
   projectiles:[],streak:0,streakReady:false,
   score:0,kills:0,deaths:0,time:0,over:false,paused:false,particles:[],tracers:[],
   joy:{x:0,y:0,id:null},lookId:null,fireHeld:false,keys:{},shake:0,hitmarkT:0,
   district:'',checkpoint:{x:36.5,y:45.5},spawn:{x:36.5,y:45.5},
   teamScore:{ally:0,enemy:0},modeTimer:0,rewarded:false,
   points:DOM_POINTS.map(function(p){return {id:p.id,name:p.name,label:p.label,x:p.x,y:p.y,owner:null,prog:0,progTeam:null,contested:false}}),
   obj:{gate:{done:!!fs.done.m1},gen:{done:!!fs.done.m2,active:false,wave:0,genHp:600},
        castle:{done:!!fs.done.m3},observatory:{done:!!fs.done.m4}},
   fpsCount:0,fpsTime:0,fps:0,scaleMul:1,stepAcc:0,reloadAnim:0,swapAnim:0,adsT:0,bloom:0,recoilP:0,stamina:100,stamWait:0,coyote:0,jumpBuf:0,groundZ:0,eyeH:0.74,landDip:0,slideCd:0,sprintT:0,floaters:[],focusTarget:null,frameMs:16,qTier:2,qHold:0,lowHpBeat:0,
   slowmo:0,crystals:CRYSTALS_DEF.map(function(p,i){return {i:i,x:p[0],y:p[1],taken:crystalTaken().indexOf(i)>=0}})};
  if(mode!=='roam'){
    for(var i=0;i<3;i++)G.allies.push(makeAlly(i,30.5+i*2,45.5));
    spawnModeEnemies(mode==='clash'?6:5,true);
    G.checkpoint={x:32.5,y:44.5};
  }
  root.classList.add('show');document.body.classList.add('fps-on');
  var so=$('storyOverlay');if(so)so.style.display='none';
  $('fpsMenu').classList.remove('show');$('fpsSheet').classList.remove('show');
  $('fpsFeed').innerHTML='';$('fpsStreak').style.display='none';
  applyHand();resize();updateHud();setObjective();
  if(!fs.tut)$('fpsTut').classList.add('show');
  banner(mode==='clash'?'⚔ مواجهة فرق — أول فريق 25 نقطة':
         mode==='dom'?'🚩 سيطرة — النقاط أ / ب / ج':'🌆 أرصفة القناة — تجوّل بحرية');
  addFeed('🎖 '+MODES[mode].name+' • '+primary.name);
  lastT=performance.now();
  cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);
}
function spawnModeEnemies(n,initial){
  var pts=[[12.5,5.5],[18.5,11.5],[32.5,6.5],[44.5,11.5],[55.5,11.5],[24.5,21.5],[42.5,21.5],[32.5,16.5]];
  for(var i=0;i<n;i++){
    var p=pts[(i+(initial?0:Math.floor(Math.random()*pts.length)))%pts.length];
    var type=i%5===4?'B':i%3===1?'R':'E';
    var e=makeEnemy(type,p[0]+(Math.random()-.5)*2,p[1]+(Math.random()-.5)*2,'mode');
    e.state='chase';G.enemies.push(e);
  }
}
function districtAt(x,y){
  for(var i=0;i<DISTRICTS.length;i++){var d=DISTRICTS[i];
    if(x>=d.x&&x<d.x+d.w&&y>=d.y&&y<d.y+d.h)return d.name}
  return '🏙 شوارع المدينة';
}
function setObjective(){
  if(!G)return;
  var lines=[];
  if(G.mode==='clash'){
    lines.push('⚔ مواجهة فرق — أول فريق يصل 25');
    lines.push('🟢 فريقك '+G.teamScore.ally+' • 🔴 الظل '+G.teamScore.enemy);
    lines.push('☠ قتلى '+G.kills+' • 💀 سقوط '+G.deaths+' • 🔥 سلسلة '+G.streak);
  }else if(G.mode==='dom'){
    lines.push('🚩 سيطرة — أول فريق يصل 60');
    lines.push('🟢 فريقك '+G.teamScore.ally+' • 🔴 الظل '+G.teamScore.enemy);
    G.points.forEach(function(p){
      var d=Math.round(Math.sqrt(dist2(G.px,G.py,p.x,p.y))*2.2);
      var rel=normAng(Math.atan2(p.y-G.py,p.x-G.px)-G.dir);
      var arrow=Math.abs(rel)<0.35?'⬆':rel>0?'➡':'⬅';
      lines.push((p.owner==='ally'?'🟢':p.owner==='enemy'?'🔴':'⚪')+' '+p.name+' '+p.label+' '+arrow+
        (p.contested?' ⚔ متنازع':p.prog>0?' '+Math.round(p.prog)+'%':'')+' • '+d+'م');
    });
  }else{
    ['gate','gen','castle','observatory'].forEach(function(k){
      var o=OBJECTIVES[k],st=G.obj[k];
      var d=Math.round(Math.sqrt(dist2(G.px,G.py,o.x,o.y))*2.2);
      var extra=st.done?'':' • '+d+'م';
      if(k==='gate'&&!st.done)extra+=' ('+G.enemies.filter(function(e){return e.group==='gate'&&e.hp>0}).length+' متبقٍ)';
      if(k==='gen'&&st.active&&!st.done)extra=' — موجة '+st.wave+'/3 • مولد '+Math.max(0,Math.ceil(st.genHp));
      if(k==='gen'&&!st.active&&!st.done)extra+=' (اقترب للبدء)';
      lines.push((st.done?'✅ ':'🎯 ')+o.name+extra);
    });
    var near=null,nd=1e9;
    ['gate','gen','castle','observatory'].forEach(function(k){
      if(G.obj[k].done)return;var o=OBJECTIVES[k],dd=dist2(G.px,G.py,o.x,o.y);
      if(dd<nd){nd=dd;near=o}});
    if(near){var rel2=normAng(Math.atan2(near.y-G.py,near.x-G.px)-G.dir);
      lines.push('🧭 الأقرب: '+near.name+' '+(Math.abs(rel2)<0.35?'⬆ أمامك':rel2>0?'➡ يمينك':'⬅ يسارك')+
        ' • '+Math.round(Math.sqrt(nd)*2.2)+'م')}
    lines.push('💎 بلورات الأثير: '+fpsSave().crystals+'/'+CRYSTALS_DEF.length+
      ' • 🔥 سلسلة '+G.streak+' • '+districtAt(G.px,G.py));
  }
  $('fpsObj').innerHTML=lines.join('<br>');
  var mh=$('fpsModeHud');
  if(G.mode==='roam')mh.textContent='';
  else mh.innerHTML='🟢 '+G.teamScore.ally+' <small>—</small> '+G.teamScore.enemy+' 🔴';
}
function banner(txt){
  var b=$('fpsBanner');if(!b)return;b.textContent=txt;b.style.opacity=1;
  clearTimeout(b._t);b._t=setTimeout(function(){b.style.opacity=0},2200);
}
function resize(){
  if(!canvas)return;
  var q=cfg().quality;
  var dpr=Math.min(window.devicePixelRatio||1,q==='high'?1.75:q==='smooth'?1:1.35);
  var base=q==='high'?dpr:q==='smooth'?Math.min(dpr,0.9):Math.min(dpr,1.25);
  var scale=base*(G?G.scaleMul:1);
  canvas.width=Math.max(300,Math.floor(window.innerWidth*scale));
  canvas.height=Math.max(190,Math.floor(window.innerHeight*scale));
}
function applyHand(){
  if(root)root.classList.toggle('hand-left',cfg().hand==='left');
}
window.addEventListener('resize',function(){if(G)resize()});
/* ================= audio ================= */
var AC=null,ACMaster=null,ACNoise=null;
function audio(){
  try{
    if(typeof audioCtx!=='undefined'&&audioCtx)return audioCtx;
    if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();
    if(AC.state==='suspended')AC.resume();
    return AC;
  }catch(e){return null}
}
function audioOut(ac){
  if(ac===AC&&ACMaster)return ACMaster;
  try{
    var comp=ac.createDynamicsCompressor();
    comp.threshold.value=-18;comp.ratio.value=6;
    var g=ac.createGain();g.gain.value=0.9;
    g.connect(comp);comp.connect(ac.destination);
    if(ac===AC)ACMaster=g;
    return g;
  }catch(e){return ac.destination}
}
function noiseBuf(ac){
  if(ACNoise&&ACNoise.sampleRate===ac.sampleRate)return ACNoise;
  var b=ac.createBuffer(1,ac.sampleRate*0.5,ac.sampleRate),d=b.getChannelData(0);
  for(var i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*(1-i/d.length);
  ACNoise=b;return b;
}
function sfx(kind,pan,vol){
  if(typeof s!=='undefined'&&s.soundOn===false)return;
  var ac=audio();if(!ac)return;
  var t=ac.currentTime,out=audioOut(ac);
  var dest=out;
  if(pan&&ac.createStereoPanner){var pn=ac.createStereoPanner();
    pn.pan.value=clamp(pan,-0.85,0.85);pn.connect(out);dest=pn}
  var V=(vol==null?1:clamp(vol,0,1));
  function tone(type,f0,f1,dur,g0){
    var o=ac.createOscillator(),g=ac.createGain();
    o.type=type;o.frequency.setValueAtTime(f0,t);
    if(f1)o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
    g.gain.setValueAtTime(g0*V,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    o.connect(g);g.connect(dest);o.start(t);o.stop(t+dur+.02);
  }
  function noise(dur,g0,fc){
    try{var src=ac.createBufferSource();src.buffer=noiseBuf(ac);
    var f=ac.createBiquadFilter();f.type='lowpass';f.frequency.value=fc||1400;
    var g=ac.createGain();g.gain.setValueAtTime(g0*V,t);
    g.gain.exponentialRampToValueAtTime(.001,t+dur);
    src.connect(f);f.connect(g);g.connect(dest);src.start(t);src.stop(t+dur+.02)}catch(e){}
  }
  if(kind==='shot'){tone('sawtooth',720,90,.13,.11);noise(.09,.14,2600)}
  else if(kind==='boom'){tone('square',160,38,.32,.24);noise(.34,.26,700)}
  else if(kind==='hit'){tone('sine',1180,1180,.07,.06)}
  else if(kind==='headshot'){tone('sine',1560,1560,.09,.08);tone('triangle',2340,2340,.12,.05)}
  else if(kind==='kill'){tone('triangle',660,990,.16,.09);noise(.08,.05,1800)}
  else if(kind==='hurt'){tone('triangle',220,110,.19,.15)}
  else if(kind==='shield'){tone('sine',520,300,.14,.09)}
  else if(kind==='shieldBreak'){tone('square',880,220,.22,.1);noise(.16,.1,3200)}
  else if(kind==='reload'){tone('square',340,340,.08,.045);noise(.05,.04,2000)}
  else if(kind==='reloadDone'){tone('square',520,760,.09,.05)}
  else if(kind==='empty'){tone('square',180,140,.06,.05)}
  else if(kind==='swap'){noise(.09,.06,1600);tone('triangle',300,420,.09,.04)}
  else if(kind==='slide'){noise(.3,.09,900)}
  else if(kind==='jump'){tone('triangle',240,380,.11,.05)}
  else if(kind==='pickup'){tone('sine',660,660,.1,.09);setTimeout(function(){sfx('hit',pan,V)},90)}
  else if(kind==='step'){tone('sine',95,55,.07,.035);noise(.045,.025,600)}
  else if(kind==='crystal'){tone('sine',880,880,.16,.09);tone('sine',1318,1318,.22,.07);tone('sine',1760,1760,.3,.06)}
  else if(kind==='land'){tone('triangle',140,60,.13,.09);noise(.08,.06,500)}
  else if(kind==='capture'){tone('sine',523,523,.18,.1);tone('sine',784,784,.26,.09)}
  else if(kind==='streak'){tone('sawtooth',440,880,.28,.07)}
  else if(kind==='win'){tone('sine',523,523,.2,.11);tone('sine',784,784,.24,.11);tone('sine',1046,1046,.4,.11)}
}
function vibPat(seq){ /* haptic pattern via repeated pulses (host takes ms) */
  if(!seq||!seq.length)return;
  var at=0;
  seq.forEach(function(ms){setTimeout(function(){vib(ms)},at);at+=ms+55});
}
function panFor(x,y){ /* stereo pan + volume falloff for a world source */
  if(!G)return {pan:0,vol:1};
  var dx=x-G.px,dy=y-G.py,d=Math.sqrt(dx*dx+dy*dy);
  var rel=normAng(Math.atan2(dy,dx)-G.dir);
  return {pan:Math.sin(rel),vol:clamp(1.15-d/22,0.12,1)};
}
/* ================= world helpers ================= */
function wallAt(x,y){
  if(!G)return 1;
  var ix=Math.floor(x),iy=Math.floor(y);
  if(ix<0||iy<0||ix>=G.W||iy>=G.H)return 1;
  return G.walls[iy][ix];
}
function solid(x,y){
  if(!G)return true;
  var ix=Math.floor(x),iy=Math.floor(y);
  if(ix<0||iy<0||ix>=G.W||iy>=G.H)return true;
  return G.walls[iy][ix]>0;
}
function moveEntity(e,dx,dy,r){
  r=r||0.22;
  var dist=Math.sqrt(dx*dx+dy*dy);
  var steps=Math.max(1,Math.ceil(dist/0.07)); /* substeps: no tunnelling at speed */
  var sx=dx/steps,sy=dy/steps;
  for(var i=0;i<steps;i++){
    if(!solid(e.x+sx+Math.sign(sx)*r,e.y-r*0.7)&&!solid(e.x+sx+Math.sign(sx)*r,e.y+r*0.7))e.x+=sx;
    if(!solid(e.x-r*0.7,e.y+sy+Math.sign(sy)*r)&&!solid(e.x+r*0.7,e.y+sy+Math.sign(sy)*r))e.y+=sy;
  }
}
function los(ax,ay,bx,by){
  var d=Math.sqrt(dist2(ax,ay,bx,by)),steps=Math.max(1,Math.ceil(d/0.14));
  for(var i=1;i<steps;i++){var t=i/steps;
    if(solid(ax+(bx-ax)*t,ay+(by-ay)*t))return false}
  return true;
}
function rayDist(px,py,ang){
  var dx=Math.cos(ang),dy=Math.sin(ang);
  var ix=Math.floor(px),iy=Math.floor(py);
  var stepX=dx>0?1:-1,stepY=dy>0?1:-1;
  var ddx=Math.abs(1/(dx||1e-9)),ddy=Math.abs(1/(dy||1e-9));
  var sdx=dx>0?(ix+1-px)*ddx:(px-ix)*ddx;
  var sdy=dy>0?(iy+1-py)*ddy:(py-iy)*ddy;
  var side=0,wall=1,guard=0;
  while(guard++<90){
    if(sdx<sdy){sdx+=ddx;ix+=stepX;side=0}else{sdy+=ddy;iy+=stepY;side=1}
    if(ix<0||iy<0||ix>=G.W||iy>=G.H){wall=1;break}
    if(G.walls[iy][ix]>0){wall=G.walls[iy][ix];break}
  }
  var dist=side===0?sdx-ddx:sdy-ddy;
  var hitX=px+dx*dist,hitY=py+dy*dist;
  var u=side===0?hitY-Math.floor(hitY):hitX-Math.floor(hitX);
  return {dist:Math.max(dist,0.0001),side:side,wall:wall,u:u};
}
/* ================= combat ================= */
function curW(){return G.loadWeapons[G.wi]}
function shoot(){
  if(!G||G.over||G.paused||G.reloadT>0||G.fireCd>0)return false;
  var w=curW();
  if(G.mag[G.wi]<=0){sfx('empty');vib(6);reload();return false}
  G.mag[G.wi]--;G.fireCd=w.rate;G.flash=0.07;
  G.recoil=Math.min(1,G.recoil+w.kick*14);G.shake=Math.min(6,G.shake+w.kick*90);
  G.recoilP=Math.min(0.09,(G.recoilP||0)+w.kick*(G.ads?0.55:1));
  G.bloom=Math.min(1,(G.bloom||0)+(w.auto?0.16:0.4));
  if(G.run&&G.stance===0)G.sprintT=Math.max(G.sprintT||0,0.35); /* firing breaks sprint briefly */
  sfx(G.wi===1?'boom':'shot');vib(G.wi===1?22:9);
  /* light aim assist */
  var assistBest=null,assistDiff=0.09;
  G.enemies.forEach(function(e){
    if(e.hp<=0)return;
    var d=Math.sqrt(dist2(e.x,e.y,G.px,G.py));
    if(d>w.range)return;
    var diff=normAng(Math.atan2(e.y-G.py,e.x-G.px)-G.dir);
    if(Math.abs(diff)<assistDiff&&los(G.px,G.py,e.x,e.y)){assistDiff=Math.abs(diff);assistBest=diff}
  });
  if(assistBest!==null)G.dir+=assistBest*0.45;
  var moveMag=Math.sqrt(G.vx*G.vx+G.vy*G.vy);
  var spread=w.spread*(G.ads?0.3:1)*(G.stance===2?0.45:G.crouch?0.62:1)*(1+Math.min(1.2,moveMag*0.2)+G.bloom*1.5)*(w.scope&&!G.ads?14:1)*(G.slideT>0?1.7:1)*(G.z>G.groundZ+0.05?1.6:1)*(G.run?1.35:1);
  var ang=G.dir+(Math.random()*2-1)*spread;
  var wall=rayDist(G.px,G.py,ang);
  var best=null,bestD=1e9,head=false;
  G.enemies.forEach(function(e){
    if(e.hp<=0)return;
    var dx=e.x-G.px,dy=e.y-G.py,d=Math.sqrt(dx*dx+dy*dy);
    if(d>wall.dist+0.3||d>w.range)return;
    var diff=Math.abs(normAng(Math.atan2(dy,dx)-ang));
    var radius=Math.atan2(0.34*ETYPES[e.type].scale,Math.max(d,0.4));
    if(diff<radius&&d<bestD&&los(G.px,G.py,e.x,e.y)){
      best=e;bestD=d;head=diff<radius*0.38&&G.pitch>-0.08;
    }
  });
  var endD=best?bestD:wall.dist;
  G.tracers.push({x1:G.px,y1:G.py,x2:G.px+Math.cos(ang)*endD,
    y2:G.py+Math.sin(ang)*endD,t:0.09,color:w.color});
  G.enemies.forEach(function(e){
    if(e.hp>0&&dist2(e.x,e.y,G.px,G.py)<100)e.state='chase';
  });
  if(best){G.focusTarget=best;damageEnemy(best,w.dmg*(head?2.1:1)*(0.92+Math.random()*0.2),head,true)}
  else spawnParticles(G.px+Math.cos(ang)*wall.dist,G.py+Math.sin(ang)*wall.dist,'#ffd98a',5);
  updateHud();
  if(G.mag[G.wi]===0)reload();
  return true;
}
function damageEnemy(e,dmg,head,byPlayer,byName){
  if(e.hp<=0)return;
  e.hp-=dmg;e.flash=0.16;e.state='chase';
  if(byPlayer)sfx(head?'headshot':'hit');
  spawnParticles(e.x,e.y,head?'#ffe16e':'#ff5470',head?12:8);
  if(byPlayer){
    var hm=$('fpsHitmark');
    hm.textContent=head?'💥 إصابة رأس!':'✕ '+Math.round(dmg);hm.style.opacity=1;G.hitmarkT=0.35;
    hm.className=head?'head':'';
    var cr=$('fpsCross');cr.classList.add('hit');
    setTimeout(function(){var c=$('fpsCross');if(c)c.classList.remove('hit')},110);
    G.floaters.push({x:e.x,y:e.y,z:1.0,t:0.8,txt:''+Math.round(dmg),color:head?'#ffe16e':'#ffffff'});
  }
  if(e.hp<=0&&!e.dead){
    e.dead=0.001;e.respawnT=3.2;
    spawnParticles(e.x,e.y,'#63ddea',18);
    if(byPlayer){
      G.kills++;G.streak++;vibPat([18,26]);sfx('kill');
      var hm2=$('fpsHitmark');hm2.textContent='☠ قتل!';hm2.className='kill';hm2.style.opacity=1;G.hitmarkT=0.55;
      var cr2=$('fpsCross');cr2.classList.add('kill');
      setTimeout(function(){var c=$('fpsCross');if(c)c.classList.remove('kill')},260);
      G.floaters.push({x:e.x,y:e.y,z:1.25,t:1.1,txt:'+'+ETYPES[e.type].score,color:'#63ddea'});
      G.score+=ETYPES[e.type].score+(head?50:0);
      banner(e.type==='Z'?'👑 سقط زعيم الظل!':'☠ سقط '+ETYPES[e.type].name);
      if(G.streak===3){
        G.shield=G.shieldMax;G.res[0]+=60;G.grenades=Math.min(4,G.grenades+1);
        banner('🔥 سلسلة 3 — درع وذخيرة وقنبلة!');addFeed('🔥 أنت • سلسلة قتل ×3','#ffe16e');sfx('streak');vibPat([14,14,22]);
      }
      if(G.streak>=5&&!G.streakReady){
        G.streakReady=true;$('fpsStreak').style.display='block';
        banner('☄ سلسلة 5 — القصف الأثيري جاهز!');addFeed('☄ أنت • قصف أثيري جاهز','#ff9de2');sfx('streak');vibPat([16,16,16,30]);
      }
    }
    addFeed((byPlayer?'🎯 أنت':('🟢 '+(byName||'حليف')))+' ▸ ☠ '+ETYPES[e.type].name,
      byPlayer?'#63ddea':'#2ee6a8');
    if(G.mode!=='roam'){
      G.teamScore.ally++;
      if(G.mode==='clash')checkModeEnd();
    }
    if(e.type==='Z'){G.slowmo=1.0;G.shake=7}
    else if(head&&byPlayer)G.slowmo=Math.max(G.slowmo,0.32);
    checkObjectives();
  }
  setObjective();
}
function damageAlly(a,dmg,byName){
  if(a.hp<=0)return;
  a.hp-=dmg;a.flash=0.16;a.lastHurt=G.time;
  spawnParticles(a.x,a.y,'#2ee6a8',6);
  if(a.hp<=0&&!a.dead){
    a.dead=0.001;a.respawnT=4;
    addFeed('🔴 '+(byName||'الظل')+' ▸ ☠ '+a.name,'#ff5470');
    if(G.mode!=='roam'){G.teamScore.enemy++;if(G.mode==='clash')checkModeEnd()}
    setObjective();
  }
}
function throwGrenade(){
  if(!G||G.over||G.paused||G.grenadeCd>0)return false;
  if(G.grenades<=0){banner('💣 لا قنابل — اجمع ذخيرة');return false}
  G.grenades--;G.grenadeCd=0.7;
  var sp=6.6;
  G.projectiles.push({x:G.px+Math.cos(G.dir)*0.4,y:G.py+Math.sin(G.dir)*0.4,z:0.55,
    vx:Math.cos(G.dir)*sp,vy:Math.sin(G.dir)*sp,vz:2.1-G.pitch*3,t:2.2});
  sfx('reload');vib(12);updateHud();
  return true;
}
function explode(x,y,radius,dmg,byPlayer){
  if(G)G.lastBoom={x:x,y:y,t:G.time};
  spawnParticles(x,y,'#ffb347',26);spawnParticles(x,y,'#ff5470',16);
  sfx('boom');G.shake=Math.min(9,G.shake+4);vib(35);
  G.enemies.forEach(function(e){
    if(e.hp<=0)return;
    var d=Math.sqrt(dist2(e.x,e.y,x,y));
    if(d<radius&&los(x,y,e.x,e.y))
      damageEnemy(e,dmg*(1-d/radius*0.65),false,byPlayer);
  });
  var pd=Math.sqrt(dist2(G.px,G.py,x,y));
  if(pd<radius*0.8)hurtPlayer(dmg*0.32*(1-pd/radius),Math.atan2(y-G.py,x-G.px));
}
function melee(){
  if(!G||G.over||G.paused||G.meleeCd>0)return false;
  G.meleeCd=0.55;G.recoil=Math.min(1,G.recoil+0.35);sfx('reload');vib(14);
  var best=null,bd=1.9;
  G.enemies.forEach(function(e){
    if(e.hp<=0)return;
    var d=Math.sqrt(dist2(e.x,e.y,G.px,G.py));
    var diff=Math.abs(normAng(Math.atan2(e.y-G.py,e.x-G.px)-G.dir));
    if(d<bd&&diff<0.9){best=e;bd=d}
  });
  if(best){damageEnemy(best,58,false,true);banner('🗡 ضربة قريبة!');return true}
  return false;
}
function useAirstrike(){
  if(!G||!G.streakReady)return false;
  G.streakReady=false;$('fpsStreak').style.display='none';
  var targets=G.enemies.filter(function(e){return e.hp>0})
    .sort(function(a,b){return dist2(a.x,a.y,G.px,G.py)-dist2(b.x,b.y,G.px,G.py)})
    .slice(0,5);
  if(!targets.length){banner('☄ لا أهداف قريبة');G.streakReady=true;$('fpsStreak').style.display='block';return false}
  banner('☄ قصف أثيري وارد!');
  targets.forEach(function(e,i){
    setTimeout(function(){
      if(G&&e.hp>0)explode(e.x,e.y,2.6,130,true);
    },350+i*280);
  });
  addFeed('☄ أنت • قصف أثيري','#ff9de2');
  return true;
}
function checkModeEnd(){
  if(!G||G.over||G.mode==='roam')return;
  var target=G.mode==='clash'?25:60;
  if(G.teamScore.ally<target&&G.teamScore.enemy<target)return;
  G.over=true;G.fireHeld=false;
  var win=G.teamScore.ally>=target;
  var fs=fpsSave();
  if(!G.rewarded){
    G.rewarded=true;
    if(typeof s!=='undefined'){
      var gold=win?700:250;
      s.gold+=gold;if(win)s.gems+=4;
      if(typeof addXp==='function')addXp(win?160:60);
    }
    if(!fs.best[G.mode]||G.kills>fs.best[G.mode])fs.best[G.mode]=G.kills;
    if(typeof save==='function')save(true);
    if(typeof window.render==='function')try{window.render()}catch(e){}
  }
  $('fpsSheetTitle').textContent=win?'🏆 انتصار فريق التاج!':'💀 تفوقت قوات الظل';
  $('fpsSheetBody').innerHTML=MODES[G.mode].name+'<br>النتيجة: 🟢 '+G.teamScore.ally+
   ' — '+G.teamScore.enemy+' 🔴<br>قتلى: '+G.kills+' • سقوط: '+G.deaths+
   ' • الوقت: '+Math.floor(G.time)+' ثانية<br>المكافأة: '+(win?'700 ذهب + 4 جواهر':'250 ذهب');
  $('fpsSheetMain').textContent='🔁 العب مجدداً';
  $('fpsSheetAlt').textContent='عودة للمدينة';
  $('fpsSheetMain').onclick=function(){startWorld(G.mode)};
  $('fpsSheetAlt').onclick=function(){closeFps()};
  $('fpsSheet').classList.add('show');
  sfx(win?'win':'hurt');
}
function hurtPlayer(dmg,fromAng){
  if(!G||G.over)return;
  if(window.__cf230)dmg*=window.__cf230().fpsDef;if(G.stance===1)dmg*=0.7;else if(G.stance===2)dmg*=0.5;else if(G.slideT>0)dmg*=0.75;
  G.lastHurt=G.time;
  var hadShield=G.shield>0;
  if(G.shield>0){var ab=Math.min(G.shield,dmg);G.shield-=ab;dmg-=ab}
  if(hadShield&&G.shield<=0){sfx('shieldBreak');banner('🛡 تحطّم الدرع!');vibPat([24,18])}
  else if(hadShield&&dmg<=0)sfx('shield');
  G.hp-=dmg;sfx('hurt');vib(32);G.shake=Math.min(8,G.shake+3);
  var dd=$('fpsDmgDir');
  dd.style.transform='translate(-50%,-50%) rotate('+(-normAng(fromAng-G.dir)*180/Math.PI)+'deg)';
  dd.style.opacity=1;clearTimeout(dd._t);
  dd._t=setTimeout(function(){dd.style.opacity=0},450);
  $('fpsVig').style.opacity=G.hp<35?0.95:0.6;
  setTimeout(function(){if(G&&G.hp>=35)$('fpsVig').style.opacity=0},350);
  updateHud();
  if(G.hp<=0){
    G.score=Math.max(0,G.score-150);G.deaths++;G.streak=0;
    var sp=G.mode==='roam'?G.checkpoint:G.spawn;
    G.px=sp.x;G.py=sp.y;G.hp=100;G.shield=G.shieldMax;G.grenades=Math.max(G.grenades,1);
    if(G.mode==='roam')G.enemies.forEach(function(e){if(e.hp>0)e.state='patrol'});
    else{G.teamScore.enemy++;addFeed('🔴 الظل ▸ ☠ أنت','#ff5470');
      if(G.mode==='clash')checkModeEnd()}
    banner(G.mode==='roam'?'💀 سقطت! عدت إلى نقطة الحفظ':'💀 سقطت! إعادة انتشار عند القاعدة');
    updateHud();setObjective();
  }
}
function reload(){
  if(!G||G.reloadT>0)return;
  var w=curW();
  if(G.mag[G.wi]>=w.mag||G.res[G.wi]<=0)return;
  G.reloadT=w.reload;G.reloadTotal=w.reload;sfx('reload');vib(8);updateHud();
}
function swapWeapon(){
  if(!G)return;
  if(G.reloadT>0)G.reloadT=0; /* swap cancels reload, magazine unchanged */
  G.wi=1-G.wi;G.swapAnim=0.32;G.fireCd=Math.max(G.fireCd,0.3);G.bloom=0;sfx('swap');vib(8);updateHud();
  banner('🔫 '+curW().name);
}
function jump(){
  if(!G||G.paused)return;
  G.jumpBuf=0.14; /* buffered: fires on landing / coyote window */
  tryJump();
}
function tryJump(){
  if(!G||G.paused)return false;
  /* slide-jump: keep momentum, pop up */
  if(G.slideT>0){G.slideT=0;G.stance=0;G.crouch=false;G.vz=3.0;
    G.vx=G.slideDx*6.4;G.vy=G.slideDy*6.4;G.jumpBuf=0;sfx('jump');vib(10);updateHud();return true}
  /* vault a low crate/barrier ahead; climb on top if the far side is blocked */
  var ax=G.px+Math.cos(G.dir)*0.95,ay=G.py+Math.sin(G.dir)*0.95;
  if(wallAt(ax,ay)===7&&G.z<=G.groundZ+0.05){
    var bx=G.px+Math.cos(G.dir)*1.9,by=G.py+Math.sin(G.dir)*1.9;
    if(!solid(bx,by)){G.px=bx;G.py=by;G.z=0.35;G.vz=0.9;G.jumpBuf=0;sfx('land');vib(10);return true}
    G.px=Math.floor(ax)+0.5;G.py=Math.floor(ay)+0.5;G.z=0.52;G.groundZ=0.52;G.vz=0;
    G.stance=0;G.crouch=false;G.jumpBuf=0;sfx('land');vib(12);banner('🧗 تسلّقت الحاجز');updateHud();return true;
  }
  if(G.z<=G.groundZ+0.05||G.coyote>0){
    if(G.stance===2){G.stance=1;G.crouch=true;G.jumpBuf=0;updateHud();return true} /* prone -> crouch */
    if(G.stance===1){G.stance=0;G.crouch=false;G.jumpBuf=0;updateHud();return true} /* crouch -> stand */
    G.vz=3.15;G.coyote=0;G.jumpBuf=0;G.stamina=Math.max(0,G.stamina-6);
    sfx('jump');vib(7);return true;
  }
  return false;
}
function setStance(){
  if(!G)return;
  var moving=Math.sqrt(G.vx*G.vx+G.vy*G.vy);
  if(G.run&&moving>3.4&&G.slideT<=0&&(G.slideCd||0)<=0&&G.stamina>12){
    /* tactical slide along velocity (falls back to facing) */
    var m=moving||1;
    G.slideT=fpsSave().loadout.perk==='speed'?0.72:0.58;
    G.slideDx=G.vx/m;G.slideDy=G.vy/m;
    G.slideCd=0.85;G.stamina=Math.max(0,G.stamina-14);G.stamWait=0.7;
    G.stance=1;G.crouch=true;G.run=false;G.ads=false;
    sfx('slide');vib(16);updateHud();return;
  }
  G.stance=(G.stance+1)%3; /* stand -> crouch -> prone */
  G.crouch=G.stance>0;
  if(G.crouch)G.run=false;
  updateHud();
}
function spawnParticles(x,y,color,n,spread){
  var cap=(G.qTier===0?50:G.qTier===1?110:180);
  if(cfg().quality==='smooth')cap=Math.min(cap,60);
  var sp=spread||1.6;
  for(var i=0;i<n&&G.particles.length<cap;i++)
    G.particles.push({x:x,y:y,vx:(Math.random()-.5)*sp,vy:(Math.random()-.5)*sp,
     z:0.25+Math.random()*0.65,vz:Math.random()*1.1,t:0.45+Math.random()*0.35,color:color});
}
/* ================= objectives ================= */
function completeObjective(key){
  var st=G.obj[key];if(st.done)return;
  st.done=true;
  var o=OBJECTIVES[key],fs=fpsSave(),first=!fs.done[o.id];
  if(first){
    fs.done[o.id]=1;
    if(typeof s!=='undefined'){
      s.gold+=o.reward.gold;s.steam+=o.reward.steam;s.gems+=o.reward.gems;
      if(typeof addXp==='function')addXp(o.reward.xp);else s.xp+=o.reward.xp;
    }
    banner('🏆 '+o.name+' — +'+o.reward.gold+' ذهب');
  }else banner('🏆 '+o.name+' اكتمل');
  sfx('win');G.score+=500;
  if(typeof save==='function')save(true);
  if(typeof window.render==='function')try{window.render()}catch(e){}
  setObjective();
  if(G.obj.gate.done&&G.obj.gen.done&&G.obj.castle.done&&G.obj.observatory.done)worldComplete();
}
function checkObjectives(){
  if(!G||G.over)return;
  if(!G.obj.gate.done&&
     G.enemies.filter(function(e){return e.group==='gate'&&e.hp>0}).length===0)
    completeObjective('gate');
  if(!G.obj.observatory.done&&
     G.enemies.filter(function(e){return e.group==='observatory'&&e.hp>0}).length===0)
    completeObjective('observatory');
  if(!G.obj.castle.done&&
     G.enemies.filter(function(e){return e.type==='Z'&&e.hp>0}).length===0)
    completeObjective('castle');
  if(G.obj.gen.active&&!G.obj.gen.done&&
     G.enemies.filter(function(e){return e.group==='gen'&&e.hp>0}).length===0){
    if(G.obj.gen.wave<3){G.obj.gen.wave++;spawnGenWave(G.obj.gen.wave)}
    else{G.obj.gen.active=false;completeObjective('gen')}
  }
  setObjective();
}
function spawnGenWave(n){
  var pts=[[48.5,21.5],[58.5,21.5],[48.5,31.5],[58.5,31.5],[53.5,20.5],[53.5,32.5]];
  var comp=n===1?['E','E','R','E']:n===2?['E','E','R','E','R','B']:['E','R','E','B','R','E','B'];
  comp.forEach(function(type,i){
    var p=pts[i%pts.length];
    var e=makeEnemy(type,p[0]+(Math.random()-.5),p[1]+(Math.random()-.5),'gen');
    e.state='chase';G.enemies.push(e);
  });
  banner('🌊 موجة '+n+'/3 تهاجم المولد!');
  setObjective();
}
function worldComplete(){
  if(G.over)return;G.over=true;G.fireHeld=false;
  var fs=fpsSave();
  if(!fs.best.world||G.score>fs.best.world)fs.best.world=G.score;
  if(typeof save==='function')save(true);
  $('fpsSheetTitle').textContent='👑 حرّرت مدينة التاج!';
  $('fpsSheetBody').innerHTML='أنجزت الأهداف الأربعة في العالم المفتوح.<br>النقاط: <b>'+G.score+
   '</b> • القتلى: '+G.kills+' • الوقت: '+Math.floor(G.time)+' ثانية';
  $('fpsSheetMain').textContent='🌆 متابعة التجول الحر';
  $('fpsSheetAlt').textContent='عودة للمدينة';
  $('fpsSheetMain').onclick=function(){$('fpsSheet').classList.remove('show');G.over=false;lastT=performance.now()};
  $('fpsSheetAlt').onclick=function(){closeFps()};
  $('fpsSheet').classList.add('show');
}
/* ================= enemy AI ================= */
function pickTarget(e){
  /* scored target: near + wounded + visible; player draws fire while shooting/ADS */
  function score(x,y,hpFrac,isPlayer){
    var d=Math.sqrt(dist2(e.x,e.y,x,y));
    var sc=d-(1-hpFrac)*4.5;
    if(d<15&&los(e.x,e.y,x,y))sc-=3;
    if(isPlayer&&(G.fireHeld||G.ads||G.flash>0))sc-=2.2;
    if(isPlayer&&G.hp<35)sc-=1.6;
    return sc;
  }
  var best={x:G.px,y:G.py,player:true},bs=score(G.px,G.py,G.hp/100,true);
  if(G.mode!=='roam')G.allies.forEach(function(a){
    if(a.hp<=0)return;
    var sc=score(a.x,a.y,a.hp/a.max,false);
    if(sc<bs){bs=sc;best={x:a.x,y:a.y,ally:a}}
  });
  return best;
}
function findCover(e,tx,ty){
  /* sample ring points: prefer spots that break line of sight to the threat */
  var best=null,bs=1e9;
  for(var i=0;i<10;i++){
    var a=i/10*Math.PI*2,r=2.6+((i*37)%3);
    var cx=e.x+Math.cos(a)*r,cy=e.y+Math.sin(a)*r;
    if(solid(cx,cy))continue;
    var sc=Math.sqrt(dist2(e.x,e.y,cx,cy));
    if(los(cx,cy,tx,ty))sc+=9;             /* exposed: heavily penalised */
    sc+=Math.max(0,6-Math.sqrt(dist2(cx,cy,tx,ty)))*0.8; /* too close to threat */
    if(sc<bs){bs=sc;best={x:cx,y:cy}}
  }
  return best;
}
function updateEnemy(e,dt){
  if(e.type==='W'&&e.hp>0){
    e.tpCd=(e.tpCd==null?3.2:e.tpCd)-dt;
    var pdW=Math.sqrt(dist2(e.x,e.y,G.px,G.py));
    if(e.tpCd<=0&&pdW<13&&(!los(e.x,e.y,G.px,G.py)||pdW<2.6||e.hp<e.max*0.35)){
      e.tpCd=3.6;
      spawnParticles(e.x,e.y,'#63ddea',14,2.2); /* phosphor vanish burst */
      var done=false;
      for(var ti=0;ti<8&&!done;ti++){
        var ta=Math.atan2(G.py-e.y,G.px-e.x)+(Math.random()-.5)*2.4;
        var nx2=G.px+Math.cos(ta)*(3.6+Math.random()*1.6),
            ny2=G.py+Math.sin(ta)*(3.6+Math.random()*1.6);
        if(!solid(nx2,ny2)){e.x=nx2;e.y=ny2;done=true}
      }
      if(done){spawnParticles(e.x,e.y,'#7dff3a',14,2.2);
        var pf=panFor(e.x,e.y);sfx('crystal',pf.pan,pf.vol*0.5)}
    }
  }
  if(e.hp<=0){
    if(e.dead>0&&e.dead<1)e.dead=Math.min(1,e.dead+dt*1.6);
    if(G.mode!=='roam'&&e.group==='mode'){
      e.respawnT-=dt;
      if(e.respawnT<=0){
        var pts=[[12.5,5.5],[32.5,6.5],[55.5,11.5],[18.5,11.5],[44.5,11.5]];
        var p=pts[Math.floor(Math.random()*pts.length)];
        e.x=p[0];e.y=p[1];e.hp=e.max;e.dead=0;e.state='chase';
      }
    }
    return;
  }
  var d0=dist2(e.x,e.y,G.px,G.py);
  if(d0>900&&e.state==='patrol'&&G.mode==='roam')return; /* far: sleep (perf) */
  var t=ETYPES[e.type];
  e.flash=Math.max(0,e.flash-dt);e.atkCd-=dt;e.phase+=dt*7;
  e.lunge=Math.max(0,(e.lunge||0)-dt*3);
  e.thinkT=(e.thinkT==null?Math.random()*0.12:e.thinkT)-dt;
  if(e.thinkT<=0||!e._tgt){
    e.thinkT=0.12;
    e._tgt=pickTarget(e);
    var _dx=e._tgt.x-e.x,_dy=e._tgt.y-e.y;
    e._see=Math.sqrt(_dx*_dx+_dy*_dy)<13.5&&los(e.x,e.y,e._tgt.x,e._tgt.y);
    if(e._see){e.lastX=e._tgt.x;e.lastY=e._tgt.y;e.lastT=G.time;e.alert=1}
    else e.alert=Math.max(0,(e.alert||0)-0.12);
    e.strafeT-=0.12;if(e.strafeT<=0){e.strafe*=-1;e.strafeT=0.9+Math.random()*1.6}
  }
  var tgt=e._tgt;
  if(tgt.ally){tgt.x=tgt.ally.x;tgt.y=tgt.ally.y}
  else{tgt.x=G.px;tgt.y=G.py}
  var dx=tgt.x-e.x,dy=tgt.y-e.y,d=Math.sqrt(dx*dx+dy*dy);
  var canSee=e._see&&d<14;
  if(canSee)e.state='chase';
  if(e.state==='chase'&&d>22&&e.group!=='gen'&&G.mode==='roam')e.state='patrol';
  var tx=null,ty=null,speed=t.speed;
  if(e.state==='patrol'&&G.mode==='roam'){
    e.wait-=dt;
    if(e.wait<=0){e.tx=e.hx+(Math.random()*7-3.5);e.ty=e.hy+(Math.random()*7-3.5);e.wait=2+Math.random()*3}
    tx=e.tx;ty=e.ty;speed*=0.45;
    if(dist2(e.x,e.y,tx,ty)<0.25)tx=null;
  }else{
    var want=t.shooter?5.4:t.range*0.85;
    var gen=G.obj.gen;
    /* domination: push nearest point not owned by enemy */
    var domPt=null;
    if(G.mode==='dom'){
      var bd2=1e9;
      G.points.forEach(function(p){
        if(p.owner==='enemy')return;
        var dd=dist2(e.x,e.y,p.x,p.y);
        if(dd<bd2){bd2=dd;domPt=p}
      });
    }
    if(e.group==='gen'&&gen.active&&gen.genHp>0&&d>5){
      tx=OBJECTIVES.gen.x;ty=OBJECTIVES.gen.y;
      if(dist2(e.x,e.y,tx,ty)<3.2){
        if(e.atkCd<=0){e.atkCd=t.rate;gen.genHp-=t.dmg*1.6*e.dmgMul;
          spawnParticles(tx,ty,'#ffb347',6);banner('⚙ المولد يتعرض للهجوم!');setObjective();
          if(gen.genHp<=0){gen.genHp=0;gen.active=false;gen.wave=0;
            G.enemies=G.enemies.filter(function(o){return o.group!=='gen'});
            banner('💥 دُمّر المولد — عد لاحقاً للمحاولة مجدداً');setObjective()}}
        tx=null;
      }
    }else if(domPt&&d>7){tx=domPt.x+(Math.random()-.5)*2;ty=domPt.y+(Math.random()-.5)*2}
    else if(d>want+0.4){
      /* v228 flank: approach on an offset arc, not a straight line */
      if(e.flank==null)e.flank=Math.random()<.5?-1:1;
      var fo=(tgt.player&&G.ads)?3.4:2.0;
      var ux=dx/(d||1),uy=dy/(d||1);
      tx=tgt.x-uy*e.flank*fo;ty=tgt.y+ux*e.flank*fo;
    }
    else if(e.hp<e.max*0.32&&d<8&&e.type!=='Z'&&e.group!=='gen'){
      /* wounded: retreat to real cover, hold briefly, small regen out of sight */
      e.coverT-=dt;
      if(e.coverX==null||e.coverT<=0){
        var cv=findCover(e,tgt.x,tgt.y);
        if(cv){e.coverX=cv.x;e.coverY=cv.y}else{e.coverX=e.hx;e.coverY=e.hy}
        e.coverT=2.4;
      }
      tx=e.coverX;ty=e.coverY;speed*=1.25;
      if(!canSee&&dist2(e.x,e.y,tx,ty)<0.6){
        tx=null;e.hp=Math.min(e.max*0.55,e.hp+dt*7); /* regroup, never full-heal */
      }
    }
    else if(!canSee&&e.alert>0&&G.time-e.lastT<5&&dist2(e.x,e.y,e.lastX,e.lastY)>1.2){
      tx=e.lastX;ty=e.lastY;speed*=1.05; /* investigate last known position */
    }
    else if(t.shooter&&d<3.2){tx=e.x-dx*0.8-dy*0.3*e.strafe;ty=e.y-dy*0.8+dx*0.3*e.strafe;speed*=0.85}
    else if(t.shooter){
      /* strafe between cover-ish arcs while keeping preferred range */
      var ux2=dx/(d||1),uy2=dy/(d||1);
      var radial=d>want+1?0.7:d<want-1?-0.7:0;
      tx=e.x+(ux2*radial-uy2*e.strafe)*2.2;ty=e.y+(uy2*radial+ux2*e.strafe)*2.2;speed*=0.62;
    }
    if(tgt.player&&G.hp<35&&!t.shooter)speed*=1.25;
    if(canSee&&e.atkCd<=0){
      if(t.shooter&&d<t.range){
        /* burst of 3 quick shots, then a real pause to reposition */
        e.burst=(e.burst||0)+1;
        e.atkCd=e.burst>=3?(e.burst=0,t.rate*(1.5+Math.random()*0.7)):0.24;
        var pSpeed=tgt.player?Math.sqrt(G.vx*G.vx+G.vy*G.vy):1.6;
        var hitChance=clamp(0.72-d*0.045-pSpeed*0.035
          -((tgt.player&&G.stance===1)?0.16:0)-((tgt.player&&G.stance===2)?0.26:0)
          -((tgt.player&&G.slideT>0)?0.2:0)-((tgt.player&&G.z>G.groundZ+0.1)?0.12:0)
          -(e.burst===1?0.14:0),0.08,0.74); /* first burst shot is a warning */
        var hit=Math.random()<hitChance;
        var missSpread=hit?0.15:1.5;
        G.tracers.push({x1:e.x,y1:e.y,x2:tgt.x+(Math.random()-.5)*missSpread,
          y2:tgt.y+(Math.random()-.5)*missSpread,t:0.1,color:'#ff5470'});
        var pf2=panFor(e.x,e.y);sfx('shot',pf2.pan,pf2.vol*0.75);
        if(hit){
          var fall=clamp(1.12-d/t.range*0.45,0.55,1.12);
          if(tgt.player)hurtPlayer(t.dmg*e.dmgMul*fall,Math.atan2(e.y-G.py,e.x-G.px));
          else damageAlly(tgt.ally,t.dmg*e.dmgMul*fall,t.name);
        }
      }else if(!t.shooter&&d<t.range+0.3){
        /* melee wind-up telegraph, then strike if still in reach */
        if(e.windup<=0){e.windup=0.34;e.lunge=0.6}
        e.windup-=dt;
        if(e.windup<=0){
          e.atkCd=t.rate;e.lunge=1;
          if(d<t.range+0.55){
            if(tgt.player)hurtPlayer(t.dmg*e.dmgMul,Math.atan2(e.y-G.py,e.x-G.px));
            else damageAlly(tgt.ally,t.dmg*e.dmgMul,t.name);
          }
        }
      }
    }
  }
  if(tx!=null){
    var mx=tx-e.x,my=ty-e.y,md=Math.sqrt(mx*mx+my*my);
    if(md>0.08){
      mx/=md;my/=md;
      G.enemies.forEach(function(o){
        if(o!==e&&o.hp>0){var dd=dist2(e.x,e.y,o.x,o.y);
          if(dd<0.55&&dd>0.0001){var od=Math.sqrt(dd);mx+=(e.x-o.x)/od*0.7;my+=(e.y-o.y)/od*0.7}}
      });
      if(e.state==='chase'&&!t.shooter){
        var px2=-my,py2=mx,zz=Math.sin(e.phase*0.9)*0.38;
        mx+=px2*zz;my+=py2*zz;
      }
      var mm=Math.sqrt(mx*mx+my*my)||1;
      moveEntity(e,mx/mm*speed*dt,my/mm*speed*dt,0.3);
    }
  }
}
function updateAlly(a,dt){
  if(a.hp<=0){
    if(a.dead>0&&a.dead<1)a.dead=Math.min(1,a.dead+dt*1.6);
    a.respawnT-=dt;
    if(a.respawnT<=0){a.x=G.spawn.x+(a.ai-1)*2;a.y=G.spawn.y+1;a.hp=a.max;a.dead=0}
    return;
  }
  a.flash=Math.max(0,a.flash-dt);a.atkCd-=dt;a.phase+=dt*7;
  /* nearest living enemy */
  var best=null,bd=1e9;
  G.enemies.forEach(function(e){
    if(e.hp<=0)return;
    var d=dist2(a.x,a.y,e.x,e.y);
    if(e===G.focusTarget)d*=0.18;      /* focus fire: player's marked target */
    else if(e.flash>0)d*=0.4;
    if(e.hp<e.max*0.3)d*=0.55;         /* finish wounded */
    if(e.type==='Z')d*=0.7;             /* boss priority */
    if(d<bd){bd=d;best=e}
  });
  a.strafeT=(a.strafeT==null?1:a.strafeT)-dt;
  if(a.strafeT<=0){a.strafe=(a.strafe||1)*-1;a.strafeT=1+Math.random()*1.8}
  if(a.hp<a.max&&G.time-(a.lastHurt||-9)>6)
    a.hp=Math.min(a.max,a.hp+dt*6);    /* out-of-combat recovery */
  var tx=null,ty=null;
  if(G.mode==='dom'){
    var pt=null,pd=1e9;
    G.points.forEach(function(p){
      if(p.owner==='ally')return;
      var dd=dist2(a.x,a.y,p.x,p.y);
      if(dd<pd){pd=dd;pt=p}
    });
    if(pt&&(pt.owner==='enemy'||pd<bd)){tx=pt.x+(a.ai-1)*1.4;ty=pt.y+(a.ai%2?1.2:-1.2)}
  }
  if(best){
    var d=Math.sqrt(bd);
    var canSee=d<13&&los(a.x,a.y,best.x,best.y);
    if(canSee&&a.atkCd<=0&&d<11){
      a.atkCd=a.rate*(0.85+Math.random()*0.4);
      G.tracers.push({x1:a.x,y1:a.y,x2:best.x+(Math.random()-.5)*1.2,
        y2:best.y+(Math.random()-.5)*1.2,t:0.1,color:'#2ee6a8'});
      if(Math.random()<clamp(0.74-d*0.035+(best===G.focusTarget?0.1:0),0.16,0.8))
        damageEnemy(best,a.dmg*(0.85+Math.random()*0.4),false,false,a.name);
    }
    if(tx==null){
      if(a.hp<a.max*0.32&&d<8){
        var cv2=findCover(a,best.x,best.y); /* wounded ally breaks line of sight */
        if(cv2){tx=cv2.x;ty=cv2.y}else{tx=G.px+(a.ai-1)*2;ty=G.py+2}
      }
      else if(d>6.2){ /* flank toward target on own side */
        var ux3=(best.x-a.x)/(d||1),uy3=(best.y-a.y)/(d||1);
        tx=best.x-uy3*(a.ai%2?1:-1)*2.4;ty=best.y+ux3*(a.ai%2?1:-1)*2.4;
      }
      else if(d<3.2){tx=a.x-(best.x-a.x)*0.8;ty=a.y-(best.y-a.y)*0.8}
      else{ /* strafe at firing range */
        var ux4=(best.x-a.x)/(d||1),uy4=(best.y-a.y)/(d||1);
        tx=a.x-uy4*(a.strafe||1)*2.0;ty=a.y+ux4*(a.strafe||1)*2.0;
      }
    }
  }else if(tx==null){tx=G.px+(a.ai-1)*2.2;ty=G.py+1.6}
  if(tx!=null){
    var mx=tx-a.x,my=ty-a.y,md=Math.sqrt(mx*mx+my*my);
    if(md>0.35){
      mx/=md;my/=md;
      G.allies.forEach(function(o){
        if(o!==a&&o.hp>0){var dd=dist2(a.x,a.y,o.x,o.y);
          if(dd<0.6&&dd>0.0001){var od=Math.sqrt(dd);mx+=(a.x-o.x)/od*0.7;my+=(a.y-o.y)/od*0.7}}
      });
      var mm=Math.sqrt(mx*mx+my*my)||1;
      moveEntity(a,mx/mm*a.speed*dt,my/mm*a.speed*dt,0.3);
    }
  }
}
/* ================= update ================= */
function update(dt){
  G.time+=dt;
  G.fireCd-=dt;G.flash=Math.max(0,G.flash-dt);G.grenadeCd-=dt;G.meleeCd-=dt;
  G.recoil=Math.max(0,G.recoil-dt*5);G.landDip=Math.max(0,(G.landDip||0)-dt*2.6);G.swapAnim=Math.max(0,G.swapAnim-dt);G.shake=Math.max(0,G.shake-dt*22);
  G.bloom=Math.max(0,(G.bloom||0)-dt*2.4);
  G.recoilP=Math.max(0,(G.recoilP||0)-dt*0.16);
  G.slideCd=Math.max(0,(G.slideCd||0)-dt);G.sprintT=Math.max(0,(G.sprintT||0)-dt);
  G.coyote=Math.max(0,(G.coyote||0)-dt);G.jumpBuf=Math.max(0,(G.jumpBuf||0)-dt);
  /* smooth ADS blend (zoom, speed, spread, sensitivity all follow adsT) */
  var adsTarget=(G.ads&&G.slideT<=0&&!G.run)?1:0;
  G.adsT=clamp((G.adsT||0)+(adsTarget-(G.adsT||0))*Math.min(1,dt*11),0,1);
  if(Math.abs(adsTarget-G.adsT)<0.01)G.adsT=adsTarget;
  /* dynamic crosshair gap = current spread bloom */
  var crEl=$('fpsCross');
  if(crEl)crEl.style.setProperty('--gap',(5+G.bloom*13+(G.adsT>0.5?-2:0))+'px');
  /* low-hp heartbeat vignette */
  if(G.hp<35&&G.hp>0){G.lowHpBeat+=dt*4.6;
    $('fpsVig').style.opacity=0.55+Math.sin(G.lowHpBeat)*0.3}
  else if(G.hp>=35)$('fpsVig').style.opacity=0;
  if(G.hitmarkT>0){G.hitmarkT-=dt;if(G.hitmarkT<=0)$('fpsHitmark').style.opacity=0}
  if(G.reloadT>0){
    G.reloadT-=dt;
    if(G.reloadT<=0){
      var w=curW(),need=w.mag-G.mag[G.wi],take=Math.min(need,G.res[G.wi]);
      G.mag[G.wi]+=take;G.res[G.wi]-=take;sfx('reloadDone');vib(7);updateHud();
    }
  }
  if(G.fireHeld&&curW().auto)shoot();
  /* movement: joystick + keys, acceleration + wall sliding */
  var fwd=-G.joy.y,strafe=G.joy.x;
  if(G.keys['w']||G.keys['arrowup'])fwd+=1;
  if(G.keys['s']||G.keys['arrowdown'])fwd-=1;
  if(G.keys['a'])strafe-=1;
  if(G.keys['d'])strafe+=1;
  if(G.keys['arrowleft'])G.dir-=2.4*dt;
  if(G.keys['arrowright'])G.dir+=2.4*dt;
  var mag=Math.sqrt(fwd*fwd+strafe*strafe);
  if(mag>1){fwd/=mag;strafe/=mag;mag=1}
  var perkMul=fpsSave().loadout.perk==='speed'?1.12:1;
  /* stamina: sprint/slide/jump drain, regen after a pause; exhausted = walk only */
  var wantSprint=G.run&&G.stance===0&&mag>0.25&&G.sprintT<=0&&G.adsT<0.3;
  if(wantSprint&&G.stamina>0){
    G.stamina=Math.max(0,G.stamina-dt*13);G.stamWait=0.8;
    G.sprintRamp=Math.min(1,(G.sprintRamp||0)+dt*2.2);
  }else{
    G.sprintRamp=Math.max(0,(G.sprintRamp||0)-dt*3.2);
    G.stamWait=Math.max(0,(G.stamWait||0)-dt);
    if(G.stamWait<=0)G.stamina=Math.min(100,G.stamina+dt*17);
  }
  var sprinting=wantSprint&&G.stamina>0;
  var speed=(G.stance===2?1.05:G.stance===1?1.85:3.5+2.25*(sprinting?0.45+0.55*G.sprintRamp:0))
    *perkMul*(1-0.45*G.adsT);
  if(G.slideT>0){
    G.slideT-=dt;
    fwd=0;strafe=0;
    var slideSpeed=7.2*perkMul*(0.55+0.45*Math.max(0,G.slideT)/0.6);
    G.vx=G.slideDx*slideSpeed;G.vy=G.slideDy*slideSpeed;
    if(G.slideT<=0){G.stance=1;G.crouch=true;updateHud()}
  }
  var cos=Math.cos(G.dir),sin=Math.sin(G.dir);
  var tvx=(cos*fwd-sin*strafe)*speed,tvy=(sin*fwd+cos*strafe)*speed;
  if(G.slideT<=0){
    var airborne=G.z>G.groundZ+0.05;
    var accel=1-Math.exp(-dt*(airborne?2.1:9.5));
    G.vx+=(tvx-G.vx)*accel;G.vy+=(tvy-G.vy)*accel;
  }
  var holder={x:G.px,y:G.py};
  var steps=Math.max(1,Math.ceil(dt/0.016));
  for(var si2=0;si2<steps;si2++)moveEntity(holder,G.vx*dt/steps,G.vy*dt/steps,0.24);
  G.px=holder.x;G.py=holder.y;
  var moving=Math.sqrt(G.vx*G.vx+G.vy*G.vy);
  if(moving>0.4&&G.z<=0.001){G.bob+=dt*moving*2.1;
    G.stepAcc+=moving*dt;
    if(G.stepAcc>(G.run?2.6:2.0)){G.stepAcc=0;sfx('step')}}
  /* jump physics: ground is crate-top (0.52) when standing on a barrier */
  G.groundZ=wallAt(G.px,G.py)===7?0.52:0;
  if(G.z<=G.groundZ+0.001&&G.vz<=0){G.z=G.groundZ;G.vz=0;G.coyote=0.12}
  if(G.z>G.groundZ||G.vz>0){
    var fallV=G.vz;
    G.z+=G.vz*dt;G.vz-=9.8*dt;
    if(G.z<=G.groundZ&&G.vz<=0){
      G.z=G.groundZ;G.vz=0;
      G.landDip=clamp(-fallV/3.4,0.35,1.25);
      sfx('land');vib(G.landDip>0.8?14:8);
      if(G.jumpBuf>0)tryJump(); /* buffered jump fires on touchdown */
    }
  }
  /* shield regen */
  if(G.time-G.lastHurt>(fpsSave().loadout.perk==='armor'?2.6:4)&&G.shield<G.shieldMax){G.shield=Math.min(G.shieldMax,G.shield+dt*16);updateHud()}
  G.objTick=(G.objTick||0)+dt;
  if(G.objTick>1){G.objTick=0;setObjective()}
  /* district banner + checkpoint */
  var dn=districtAt(G.px,G.py);
  if(dn!==G.district){
    if(G.district)banner(dn);
    G.district=dn;
    if(!solid(G.px,G.py))G.checkpoint={x:G.px,y:G.py};
  }
  /* generator objective trigger */
  var gen=G.obj.gen;
  if(!gen.done&&!gen.active&&dist2(G.px,G.py,OBJECTIVES.gen.x,OBJECTIVES.gen.y)<20){
    gen.active=true;gen.wave=1;gen.genHp=600;
    banner('⚙ دافع عن مولد البخار!');spawnGenWave(1);
  }
  /* pickups */
  G.pickups.forEach(function(p){
    if(p.taken>0){p.taken-=dt;return}
    if(dist2(G.px,G.py,p.x,p.y)<0.55){
      if(p.kind==='hp'){if(G.hp>=100)return;G.hp=Math.min(100,G.hp+45);banner('❤ +45 صحة')}
      else{G.res[0]+=72;G.res[1]+=12;G.grenades=Math.min(4,G.grenades+1);banner('🔫 ذخيرة + قنبلة')}
      p.taken=25;sfx('pickup');updateHud();
    }
  });
  G.crystals.forEach(function(c){
    if(c.taken)return;
    if(dist2(G.px,G.py,c.x,c.y)<0.8){
      c.taken=true;crystalMark(c.i);
      var fs=fpsSave();fs.crystals=Math.min(CRYSTALS_DEF.length,fs.crystals+1);
      if(typeof s!=='undefined'){s.gold+=120;s.gems+=1;
        if(typeof addXp==='function')addXp(25)}
      banner('💎 بلورة أثير! '+fs.crystals+'/'+CRYSTALS_DEF.length+' • +120 ذهب');
      sfx('crystal');vib(20);spawnParticles(c.x,c.y,'#63ddea',16);
      if(typeof save==='function')save(true);
      setObjective();
    }
  });
  G.enemies.forEach(function(e){updateEnemy(e,dt)});
  G.allies.forEach(function(a){updateAlly(a,dt)});
  /* grenade projectiles */
  G.projectiles=G.projectiles.filter(function(p){
    p.t-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vz-=9.5*dt;
    if(p.z<=0||solid(p.x,p.y)||p.t<=0){explode(p.x,p.y,3.1,95,true);return false}
    return true;
  });
  /* domination capture + scoring */
  if(G.mode==='dom'){
    G.points.forEach(function(p){
      var allyIn=dist2(G.px,G.py,p.x,p.y)<7.5||
        G.allies.some(function(a){return a.hp>0&&dist2(a.x,a.y,p.x,p.y)<7.5});
      var enemyIn=G.enemies.some(function(e){return e.hp>0&&dist2(e.x,e.y,p.x,p.y)<7.5});
      var wasContested=p.contested;
      p.contested=!!(allyIn&&enemyIn);
      if(p.contested&&!wasContested){banner('⚔ نقطة '+p.name+' متنازع عليها!');vib(14)}
      if(allyIn&&!enemyIn){
        if(p.owner!=='ally'){
          if(p.progTeam!=='ally'){p.progTeam='ally';p.prog=p.owner==='enemy'?0:p.prog}
          p.prog+=dt*22;
          if(p.prog>=100){p.owner='ally';p.prog=0;banner('🚩 سيطرت على نقطة '+p.name+'!');
            addFeed('🚩 فريقك سيطر على '+p.name+' ('+p.label+')','#2ee6a8');sfx('capture');vibPat([16,22]);G.score+=200}
          setObjective();
        }
      }else if(enemyIn&&!allyIn){
        if(p.owner!=='enemy'){
          if(p.progTeam!=='enemy'){p.progTeam='enemy';p.prog=p.owner==='ally'?0:p.prog}
          p.prog+=dt*20;
          if(p.prog>=100){p.owner='enemy';p.prog=0;banner('🔴 الظل سيطر على نقطة '+p.name);
            addFeed('🔴 الظل سيطر على '+p.name+' ('+p.label+')','#ff5470');sfx('hurt')}
          setObjective();
        }
      }
    });
    G.modeTimer+=dt;
    if(G.modeTimer>=2){
      G.modeTimer=0;
      G.points.forEach(function(p){
        if(p.owner==='ally')G.teamScore.ally++;
        else if(p.owner==='enemy')G.teamScore.enemy++;
      });
      setObjective();checkModeEnd();
    }
  }
  /* clash: keep pressure with reinforcements */
  if(G.mode==='clash'){
    var alive=G.enemies.filter(function(e){return e.hp>0}).length;
    if(alive<3)spawnModeEnemies(3,false);
  }
  G.particles=G.particles.filter(function(p){
    p.t-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
    p.z+=(p.vz||0)*dt;p.vz=(p.vz||0)-2.6*dt;if(p.z<0.03){p.z=0.03;p.vz*=-0.35}
    return p.t>0});
  G.floaters=(G.floaters||[]).filter(function(f){f.t-=dt;f.z+=dt*0.55;return f.t>0});
  G.tracers=G.tracers.filter(function(t){t.t-=dt;return t.t>0});
}
function pauseGame(show){
  if(!G||G.over)return;
  G.paused=!!show;G.fireHeld=false;
  if(show){
    $('fpsSheetTitle').textContent='⏸ إيقاف مؤقت';
    $('fpsSheetBody').innerHTML='🌆 عالم التاج المفتوح<br>طور: '+MODES[G.mode].name+' • امشِ بحرية بين الأحياء. عند السقوط تعود لنقطة الانتشار.';
    $('fpsSheetMain').textContent='▶ استئناف';
    $('fpsSheetAlt').textContent='عودة للمدينة';
    $('fpsSheetMain').onclick=function(){$('fpsSheet').classList.remove('show');G.paused=false;lastT=performance.now()};
    $('fpsSheetAlt').onclick=function(){closeFps()};
    $('fpsSheet').classList.add('show');
  }
}
function releaseFps(){
  /* v223: free all FPS memory so the city gets the renderer back */
  try{
    if(gl){
      Object.keys(glTexCache).forEach(function(k){
        try{gl.deleteTexture(glTexCache[k].tex)}catch(e){}});
      if(glStatic)Object.keys(glStatic).forEach(function(k){
        try{gl.deleteBuffer(glStatic[k].buf)}catch(e){}});
      var lc=gl.getExtension('WEBGL_lose_context');
      if(lc)lc.loseContext();
    }
  }catch(e){}
  gl=null;glOk=false;glTried=false;glStatic=null;glTexCache={};glSkyCache=null;glRetryAt=0;mapStatic=null;
  glProgTex=null;glProgCol=null;
  SPRITES={};TEX={};
  if(canvas){canvas.width=1;canvas.height=1}
  if(glCanvas){glCanvas.width=1;glCanvas.height=1}
  if(root&&root.parentNode)root.parentNode.removeChild(root);
  root=null;canvas=null;ctx=null;mapCanvas=null;mapCtx=null;glCanvas=null;built=false;
}
function closeFps(){
  cancelAnimationFrame(raf);
  if(root)root.classList.remove('show');
  document.body.classList.remove('fps-on');
  G=null;
  releaseFps();
  if(typeof window.render==='function')try{window.render()}catch(e){}
}
var MODES={
 roam:{name:'🌆 تجول ومهام',desc:'عالم مفتوح حر + 3 أهداف بأي ترتيب + بلورات'},
 clash:{name:'⚔ مواجهة فرق',desc:'أنت + 3 حلفاء ضد موجات ظل • أول فريق يصل 25 نقطة'},
 dom:{name:'🚩 سيطرة',desc:'سيطر على النقاط أ/ب/ج • أول فريق يصل 60 نقطة'}};
function chip(parent,label,sel,fn){
  var b=el('button','fpsChip'+(sel?' sel':''),label);
  b.onclick=function(){fn();renderMenu()};
  parent.appendChild(b);return b;
}
function statBar(label,v){
  return '<div class="fpsStat"><span>'+label+'</span><i><b style="width:'+v+'%"></b></i><em>'+v+'</em></div>';
}
function renderMenu(){
  var fs=fpsSave();
  var modes=$('fpsModes');modes.innerHTML='';
  Object.keys(MODES).forEach(function(k){
    chip(modes,'<b>'+MODES[k].name+'</b><small>'+MODES[k].desc+'</small>',fs.mode===k,function(){
      fs.mode=k;if(typeof save==='function')save(true)});
  });
  var prim=$('fpsPrimaries');prim.innerHTML='';
  ['rifle','smg','sniper'].forEach(function(k){
    var w=WEAPON_DEFS[k];
    chip(prim,'<b>'+w.name+'</b><small>ضرر '+w.dmg+' • مخزن '+w.mag+' • '+(w.auto?'آلي':'نصف آلي')+'</small>',
      fs.loadout.primary===k,function(){fs.loadout.primary=k;if(typeof save==='function')save(true)});
  });
  var w=WEAPON_DEFS[fs.loadout.primary];
  $('fpsWStats').innerHTML='<div class="fpsStats">'+statBar('الضرر',w.stats.dmg)+
    statBar('المدى',w.stats.rng)+statBar('سرعة الإطلاق',w.stats.spd)+
    '<small>الجانبي: '+WEAPON_DEFS.cannon.name+' • '+PERKS[fs.loadout.perk].desc+'</small></div>';
  var perks=$('fpsPerks');perks.innerHTML='';
  Object.keys(PERKS).forEach(function(k){
    chip(perks,'<b>'+PERKS[k].name+'</b><small>'+PERKS[k].desc+'</small>',fs.loadout.perk===k,function(){
      fs.loadout.perk=k;if(typeof save==='function')save(true)});
  });
  var diffs=$('fpsDiffs');diffs.innerHTML='';
  [['easy','🌿 سهلة'],['normal','🎖 عادية'],['hard','🔥 صعبة']].forEach(function(d){
    chip(diffs,d[1],fs.difficulty===d[0],function(){
      fs.difficulty=d[0];if(typeof save==='function')save(true)});
  });
  $('fpsFov').value=fs.fov;$('fpsFovVal').textContent=fs.fov;
  var cards=$('fpsCards');cards.innerHTML='';
  ['gate','gen','castle','observatory'].forEach(function(k){
    var o=OBJECTIVES[k],done=!!fs.done[o.id];
    cards.appendChild(el('div','fpsCard'+(done?' done':''),
      '<b>'+(done?'✅ ':'🎯 ')+o.name+'</b><small class="rw">🎁 '+o.reward.gold+
      ' ذهب • '+o.reward.steam+' بخار • '+o.reward.gems+' جواهر</small>'));
  });
}
function openMenu(){
  buildDom();ensureTex();
  cancelAnimationFrame(raf);G=null;
  root.classList.add('show');
  $('fpsSheet').classList.remove('show');
  renderMenu();
  $('fpsMenu').classList.add('show');
}
function addFeed(txt,color){
  var f=$('fpsFeed');if(!f)return;
  var d=el('div','fpsFeedItem',txt);
  if(color)d.style.borderColor=color;
  f.appendChild(d);
  while(f.children.length>5)f.removeChild(f.firstChild);
  setTimeout(function(){d.style.opacity=0;
    setTimeout(function(){if(d.parentNode)d.parentNode.removeChild(d)},400)},3400);
}
function updateHud(){
  if(!G)return;
  $('fpsHpT').textContent=Math.ceil(G.hp);
  $('fpsShT').textContent=Math.ceil(G.shield);
  $('fpsHpFill').style.width=clamp(G.hp,0,100)+'%';
  var stF=$('fpsStFill');if(stF){stF.style.width=clamp(G.stamina,0,100)+'%';if(stF.parentNode&&stF.parentNode.classList)stF.parentNode.classList.toggle('low',G.stamina<25)}
  $('fpsShFill').style.width=clamp(G.shield/G.shieldMax*100,0,100)+'%';
  $('fpsMag').textContent=G.reloadT>0?'↻':G.mag[G.wi];
  $('fpsRes').textContent=G.res[G.wi];
  $('fpsCrouch').classList.toggle('on',G.crouch);
  $('fpsCrouch').textContent=G.slideT>0?'🛝 انزلاق':G.stance===2?'⬇ زحف':G.stance===1?'⬇ انحناء':'⬇ انحناء';
  $('fpsGrenade').textContent='💣 قنبلة ×'+G.grenades;
  $('fpsWname').textContent=curW().name+(G.ads?' • تصويب':'')+(G.stance===2?' • زاحف':G.stance===1?' • منحنٍ':'')+(G.streak>1?' • 🔥×'+G.streak:'');
  $('fpsRun').classList.toggle('on',G.run);
  $('fpsAds').classList.toggle('on',G.ads);
}
/* ================= WebGL 3D engine (v222) =================
   Real 3D: merged building geometry with photorealistic facade/ground
   textures, directional+ambient lighting, emissive windows, fog,
   sky dome, billboard characters with depth. Falls back to the 2D
   raycaster automatically if WebGL is unavailable. */
var glCanvas=null,gl=null,glOk=false,glTried=false,glStatic=null,glTexCache={},glRetryAt=0;
var GL_VS='attribute vec3 aPos;attribute vec2 aUv;attribute vec3 aNorm;attribute vec4 aCol;'+
 'uniform mat4 uMVP;varying vec2 vUv;varying vec3 vNorm;varying vec4 vCol;varying vec3 vWorld;'+
 'void main(){vUv=aUv;vNorm=aNorm;vCol=aCol;vWorld=aPos;gl_Position=uMVP*vec4(aPos,1.0);}';
var GL_FS='precision mediump float;uniform sampler2D uTex;uniform vec3 uCam;uniform vec3 uFog;'+
 'uniform float uFogD;uniform float uAlphaTest;uniform float uSpec;uniform float uEmis;uniform float uTime;'+
 'uniform vec3 uLampPos[6];uniform vec3 uLampCol[6];'+
 'varying vec2 vUv;varying vec3 vNorm;varying vec4 vCol;varying vec3 vWorld;'+
 'void main(){vec4 tx=texture2D(uTex,vUv);if(tx.a*vCol.a<uAlphaTest)discard;'+
 'vec3 n=normalize(vNorm);vec3 L=normalize(vec3(-0.45,0.75,-0.35));'+
 'vec3 V=normalize(uCam-vWorld);'+
 'float dif=max(dot(n,L),0.0);'+
 'vec3 hemi=mix(vec3(0.16,0.12,0.24),vec3(0.34,0.30,0.48),n.y*0.5+0.5);'+
 'vec3 base=tx.rgb*vCol.rgb;'+
 'vec3 col=base*(hemi+vec3(0.62,0.58,0.66)*dif);'+
 'float ao=0.55+0.45*smoothstep(0.0,1.6,vWorld.y);col*=ao;'+
 'float rim=pow(1.0-max(dot(V,n),0.0),3.0);'+
 'col+=vec3(0.30,0.55,0.85)*rim*0.16;'+
 'for(int i=0;i<6;i++){vec3 ld=uLampPos[i]-vWorld;float ldist=length(ld);'+
 'float att=1.0/(1.0+0.16*ldist*ldist);vec3 ln=ld/max(ldist,0.001);'+
 'float ldf=max(dot(n,ln),0.0);'+
 'col+=base*uLampCol[i]*ldf*att*1.35;'+
 'vec3 lr=reflect(-ln,n);'+
 'col+=uLampCol[i]*pow(max(dot(lr,V),0.0),36.0)*att*(0.25+uSpec*1.1);}'+
 'float mx=max(tx.r,max(tx.g,tx.b));float mn=min(tx.r,min(tx.g,tx.b));'+
 'float lum=dot(tx.rgb,vec3(0.299,0.587,0.114));'+
 'float sat=mx-mn;'+
 'float pulse=0.92+0.08*sin(uTime*2.1+vWorld.x*0.7+vWorld.z*0.5);'+
 'col+=tx.rgb*smoothstep(0.25,0.75,sat)*smoothstep(0.35,0.8,lum)*uEmis*0.5*pulse;'+
 'if(uSpec>0.0){vec3 R=reflect(-L,n);'+
 'float sp=pow(max(dot(R,V),0.0),42.0)*uSpec;'+
 'col+=vec3(0.45,0.75,0.95)*sp+vec3(0.35,0.2,0.55)*rim*uSpec*0.8;}'+
 'float fres=pow(1.0-max(dot(V,n),0.0),2.0);'+
 'if(n.y>0.72&&uSpec>0.0){'+
 'float pud=0.5+0.5*sin(vWorld.x*1.7+sin(vWorld.z*2.3)*2.0)*sin(vWorld.z*1.3+sin(vWorld.x*1.9)*2.0);'+
 'vec3 neon=mix(vec3(0.10,0.55,0.75),vec3(0.65,0.16,0.75),0.5+0.5*sin(vWorld.x*0.22+vWorld.z*0.17+uTime*0.15));'+
 'col+=neon*fres*uSpec*(0.16+0.5*smoothstep(0.55,0.95,pud));'+
 'col+=vec3(0.9,0.75,0.45)*fres*uSpec*0.10;}'+
 'float d=length(uCam-vWorld);'+
 'float f=1.0-exp(-uFogD*uFogD*d*d);'+
 'f*=0.72+0.5*exp(-max(vWorld.y,0.0)*0.35);'+ /* height fog: thicker near ground */
 'col=mix(col,uFog,clamp(f,0.0,1.0));'+
 'col=col/(col+0.55)*1.38;gl_FragColor=vec4(min(col,vec3(0.94)),tx.a*vCol.a);}';
var GL_CVS='attribute vec3 aPos;attribute vec4 aCol;uniform mat4 uMVP;uniform float uPoint;uniform vec3 uOffset;'+
 'varying vec4 vCol;varying vec3 vWorld;'+
 'void main(){vCol=aCol;vWorld=aPos+uOffset;vec4 p=uMVP*vec4(aPos+uOffset,1.0);gl_Position=p;'+
 'gl_PointSize=uPoint/max(1.0,-p.z);}';
var GL_CFS='precision mediump float;uniform vec3 uCam;uniform vec3 uFog;uniform float uFogD;'+
 'uniform float uRound;varying vec4 vCol;varying vec3 vWorld;'+
 'void main(){vec4 c=vCol;'+
 'if(uRound>0.5){vec2 q=gl_PointCoord-0.5;float r=length(q)*2.0;'+
 'c.a*=smoothstep(1.0,0.15,r);if(c.a<0.01)discard;}'+
 'float d=length(uCam-vWorld);float f=1.0-exp(-uFogD*uFogD*d*d);'+
 'c.rgb=mix(c.rgb,uFog,clamp(f,0.0,1.0)*0.85);gl_FragColor=c;}';
function glShader(type,src){
  var s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))return null;
  return s;
}
function glProgram(vs,fs){
  var p=gl.createProgram();
  var a=glShader(gl.VERTEX_SHADER,vs),b=glShader(gl.FRAGMENT_SHADER,fs);
  if(!a||!b)return null;
  gl.attachShader(p,a);gl.attachShader(p,b);gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))return null;
  var o={p:p,u:{},at:{}};
  ['uMVP','uTex','uCam','uFog','uFogD','uAlphaTest','uSpec','uEmis','uPoint','uRound','uTime','uOffset','uLampPos[0]','uLampCol[0]']
    .forEach(function(n){o.u[n]=gl.getUniformLocation(p,n)});
  ['aPos','aUv','aNorm','aCol'].forEach(function(n){o.at[n]=gl.getAttribLocation(p,n)});
  return o;
}
var glProgTex=null,glProgCol=null,glSkyCache=null,glMaxAniso=4,glStats={draws:0,tris:0,culled:0,zones:0},glLampPos=new Float32Array(18),glLampCol=new Float32Array(18);
function glInit(){
  if(glTried)return glOk;
  glTried=true;
  try{
    if(!glCanvas)return false;
    gl=glCanvas.getContext('webgl',{antialias:false,alpha:false,depth:true,stencil:false,
        powerPreference:'default',failIfMajorPerformanceCaveat:false,preserveDrawingBuffer:false})
      ||glCanvas.getContext('experimental-webgl');
    if(!gl)return false;
    glProgTex=glProgram(GL_VS,GL_FS);
    glProgCol=glProgram(GL_CVS,GL_CFS);
    if(!glProgTex||!glProgCol){gl=null;return false}
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    var anisoExt=gl.getExtension('EXT_texture_filter_anisotropic');
    if(anisoExt)glMaxAniso=Math.min(8,gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)||4);
    if(!glCanvas._cfCtxBound){glCanvas._cfCtxBound=true;
      var cv=glCanvas; /* capture: a stale canvas must never kill a new session */
      cv.addEventListener('webglcontextlost',function(e){
        e.preventDefault();
        if(glCanvas!==cv)return;
        glOk=false;gl=null;glStatic=null;glTexCache={};glDynBuf=null;
        glProgTex=null;glProgCol=null;glRetryAt=Date.now()+2500;
        cv.style.display='none';
        if(G)banner('⚠ تعذّر الرسم ثلاثي الأبعاد — عارض احتياطي يعمل');
      });
      cv.addEventListener('webglcontextrestored',function(){
        if(glCanvas!==cv)return;
        glOk=false;glTried=false;gl=null;glStatic=null;glTexCache={};glDynBuf=null;
        glProgTex=null;glProgCol=null;glRetryAt=0;
        cv.style.display='';
        if(G)banner('✅ عاد محرك ثلاثي الأبعاد');
      });
    }
    glOk=true;
    return true;
  }catch(e){gl=null;glOk=false;return false}
}
function glTexture(key,src,repeat){
  var t=glTexCache[key];
  if(t&&t.ready)return t.tex;
  if(!t){
    t={tex:gl.createTexture(),ready:false,img:null};
    glTexCache[key]=t;
    gl.bindTexture(gl.TEXTURE_2D,t.tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,
      new Uint8Array([70,60,90,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    if(typeof src==='string'){
      var im=new Image();
      im.onload=function(){t.img=im};
      im.src=src;
    }else t.img=src; /* canvas */
  }
  if(t.img&&(t.img.complete===undefined||t.img.complete)&&
     (t.img.naturalWidth||t.img.width)){
    try{
      gl.bindTexture(gl.TEXTURE_2D,t.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      /* v227: WebGL1 requires power-of-two sizes for REPEAT wrapping and
         mipmaps; the 384px facade/ground textures were NPOT, so the
         texture was incomplete on the phone and sampled white/purple.
         Resample every image onto a POT canvas before upload. */
      var iw=t.img.naturalWidth||t.img.width,ih=t.img.naturalHeight||t.img.height;
      /* STRICT POT: every upload is resampled to 64..512 power-of-two first,
         so REPEAT wrapping + mipmaps are always legal in WebGL1. */
      function pot(v){var n=64;while(n<v&&n<512)n*=2;return n}
      t.pot=pot(iw)+'x'+pot(ih);
      var pc=document.createElement('canvas');
      pc.width=pot(iw);pc.height=pot(ih);
      pc.getContext('2d').drawImage(t.img,0,0,pc.width,pc.height);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pc);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      var aniso=gl.getExtension('EXT_texture_filter_anisotropic');
      if(aniso)gl.texParameteri(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(glMaxAniso,(G&&G.qTier===0)?2:8));
      t.ready=true;
    }catch(e){t.ready=true}
  }
  return t.tex;
}
/* ---- geometry builder (merged static world) ---- */
var GL_GROUND={wet:1,cobble:1,road:1,moss:1};
function GeoBuilder(){this.mats={}}
GeoBuilder.prototype.arr=function(mat,cx,cz){
  var key=mat;
  if(cx!=null&&!GL_GROUND[mat]){
    var zx=clamp(Math.floor(cx/32),0,1),zz=clamp(Math.floor(cz/24),0,1);
    key=mat+'|'+zx+','+zz;
  }
  if(!this.mats[key])this.mats[key]=[];
  return this.mats[key];
};
GeoBuilder.prototype.quad=function(mat,p1,p2,p3,p4,uv,n,tint){
  var a=this.arr(mat,(p1[0]+p3[0])/2,(p1[2]+p3[2])/2),c=tint||[1,1,1,1];
  var pts=[p1,p2,p3,p1,p3,p4];
  var uvs=[[uv[0],uv[1]],[uv[2],uv[1]],[uv[2],uv[3]],[uv[0],uv[1]],[uv[2],uv[3]],[uv[0],uv[3]]];
  for(var i=0;i<6;i++){
    a.push(pts[i][0],pts[i][1],pts[i][2],uvs[i][0],uvs[i][1],n[0],n[1],n[2],c[0],c[1],c[2],c[3]);
  }
};
/* box with facade texture on sides (uv: u per 2 tiles, v per 2.2 height) */
GeoBuilder.prototype.box=function(mat,x0,y0,z0,x1,y1,z1,tint,uvS){
  var s=uvS||0.5,v0=y0/2.2,v1=y1/2.2;
  this.quad(mat,[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[x0*s,v0,x1*s,v1],[0,0,1],tint);
  this.quad(mat,[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[x0*s,v0,x1*s,v1],[0,0,-1],tint);
  this.quad(mat,[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[z0*s,v0,z1*s,v1],[1,0,0],tint);
  this.quad(mat,[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[z0*s,v0,z1*s,v1],[-1,0,0],tint);
};
GeoBuilder.prototype.top=function(mat,x0,y,z0,x1,z1,tint,uvS){
  var s=uvS||0.5;
  this.quad(mat,[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1],[x0*s,z0*s,x1*s,z1*s],[0,1,0],tint);
};
GeoBuilder.prototype.cyl=function(mat,cx,cz,r,y0,y1,seg,tint,uvRep){
  seg=seg||10;var rep=uvRep||2;
  for(var i=0;i<seg;i++){
    var a0=i/seg*Math.PI*2,a1=(i+1)/seg*Math.PI*2;
    var p=function(a,y){return [cx+Math.cos(a)*r,y,cz+Math.sin(a)*r]};
    var nm=[Math.cos((a0+a1)/2),0,Math.sin((a0+a1)/2)];
    this.quad(mat,p(a1,y0),p(a0,y0),p(a0,y1),p(a1,y1),
      [i/seg*rep,y0/2.2,(i+1)/seg*rep,y1/2.2],nm,tint);
  }
  /* cap */
  var a2=this.arr(mat,cx,cz),c=tint||[1,1,1,1];
  for(var j=0;j<seg;j++){
    var b0=j/seg*Math.PI*2,b1=(j+1)/seg*Math.PI*2;
    var pts=[[cx,y1,cz],[cx+Math.cos(b0)*r,y1,cz+Math.sin(b0)*r],[cx+Math.cos(b1)*r,y1,cz+Math.sin(b1)*r]];
    var uvs=[[0.5,0.5],[0.5+Math.cos(b0)*0.5,0.5+Math.sin(b0)*0.5],[0.5+Math.cos(b1)*0.5,0.5+Math.sin(b1)*0.5]];
    for(var k=0;k<3;k++)a2.push(pts[k][0],pts[k][1],pts[k][2],uvs[k][0],uvs[k][1],0,1,0,c[0],c[1],c[2],c[3]);
  }
};
GeoBuilder.prototype.cone=function(mat,cx,cz,r,y0,y1,seg,tint){
  seg=seg||10;var a=this.arr(mat,cx,cz),c=tint||[1,1,1,1];
  for(var i=0;i<seg;i++){
    var a0=i/seg*Math.PI*2,a1=(i+1)/seg*Math.PI*2;
    var pts=[[cx+Math.cos(a0)*r,y0,cz+Math.sin(a0)*r],[cx+Math.cos(a1)*r,y0,cz+Math.sin(a1)*r],[cx,y1,cz]];
    var nm=[Math.cos((a0+a1)/2)*0.7,0.7,Math.sin((a0+a1)/2)*0.7];
    var uvs=[[i/seg*2,0],[(i+1)/seg*2,0],[(i+0.5)/seg*2,1]];
    for(var k=0;k<3;k++)a.push(pts[k][0],pts[k][1],pts[k][2],uvs[k][0],uvs[k][1],nm[0],nm[1],nm[2],c[0],c[1],c[2],c[3]);
  }
};
GeoBuilder.prototype.dome=function(mat,cx,cz,r,y0,tint){
  var seg=14,rings=6,a=this.arr(mat,cx,cz),c=tint||[1,1,1,1];
  for(var j=0;j<rings;j++){
    var t0=j/rings*Math.PI/2,t1=(j+1)/rings*Math.PI/2;
    for(var i=0;i<seg;i++){
      var a0=i/seg*Math.PI*2,a1=(i+1)/seg*Math.PI*2;
      var P=function(t,ang){return [cx+Math.cos(ang)*r*Math.cos(t),y0+r*Math.sin(t),cz+Math.sin(ang)*r*Math.cos(t)]};
      var N=function(t,ang){return [Math.cos(ang)*Math.cos(t),Math.sin(t),Math.sin(ang)*Math.cos(t)]};
      var pts=[P(t0,a1),P(t0,a0),P(t1,a0),P(t0,a1),P(t1,a0),P(t1,a1)];
      var ns=[N(t0,a1),N(t0,a0),N(t1,a0),N(t0,a1),N(t1,a0),N(t1,a1)];
      var uvs=[[i/seg*3,j/rings],[(i+1)/seg*3,j/rings],[(i+1)/seg*3,(j+1)/rings],
               [i/seg*3,j/rings],[(i+1)/seg*3,(j+1)/rings],[i/seg*3,(j+1)/rings]];
      for(var k=0;k<6;k++)a.push(pts[k][0],pts[k][1],pts[k][2],uvs[k][0],uvs[k][1],
        ns[k][0],ns[k][1],ns[k][2],c[0],c[1],c[2],c[3]);
    }
  }
};
GeoBuilder.prototype.prism=function(mat,x0,z0,x1,z1,y0,y1,tint){
  /* pitched roof along x */
  var zm=(z0+z1)/2;
  var n1=[0,0.75,0.66],n2=[0,0.75,-0.66];
  this.quad(mat,[x0,y0,z1],[x1,y0,z1],[x1,y1,zm],[x0,y1,zm],[x0*0.5,0,x1*0.5,1],n1,tint);
  this.quad(mat,[x1,y0,z0],[x0,y0,z0],[x0,y1,zm],[x1,y1,zm],[x0*0.5,0,x1*0.5,1],n2,tint);
  var a=this.arr(mat,(x0+x1)/2,(z0+z1)/2),c=tint||[1,1,1,1];
  [[x0,y0,z0],[x0,y0,z1],[x0,y1,zm]].forEach(function(p,i){
    a.push(p[0],p[1],p[2],[0,1,0.5][i],[0,0,1][i],-1,0,0,c[0],c[1],c[2],c[3])});
  [[x1,y0,z1],[x1,y0,z0],[x1,y1,zm]].forEach(function(p,i){
    a.push(p[0],p[1],p[2],[0,1,0.5][i],[0,0,1][i],1,0,0,c[0],c[1],c[2],c[3])});
};
function seedRand(n){var x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)}
var GL_MATS={
  cyan:{src:'art/real-facade-cyan.webp',repeat:true,emis:1.0},
  royal:{src:'art/real-facade-royal.webp',repeat:true,emis:1.0},
  indust:{src:'art/real-facade-industrial.webp',repeat:true,emis:0.85},
  castle:{src:'art/real-facade-castle.webp',repeat:true,emis:0.9},
  cobble:{src:'art/real-ground-cobble.webp',repeat:true,emis:0.38,spec:0.5},
  wet:{src:'art/real-ground-wet.webp',repeat:true,emis:0.12,spec:0.85},
  road:{src:'art/real-ground-road.webp',repeat:true,emis:0.05,spec:0.6},
  moss:{src:'art/real-ground-moss.webp',repeat:true,emis:0.03,spec:0.25},
  roof:{src:'art/real-ground-wet.webp',repeat:true,emis:0.05,spec:0.35},
  crate:{src:null,repeat:true,emis:0.5},
  pillar:{src:null,repeat:true,emis:0.9}
};
function glBuildStatic(){
  if(glStatic)return glStatic;
  ensureTex();
  var B=new GeoBuilder();
  var dark=[0.55,0.5,0.68,1],roofTint=[0.42,0.36,0.55,1],slate=[0.5,0.42,0.62,1];
  /* ---- ground ---- */
  B.top('wet',-30,0,-30,WW+30,WH+30,[0.62,0.6,0.75,1],0.34);
  /* avenues (vertical) + streets (horizontal): cobble */
  [11,23,35,47].forEach(function(x){B.top('cobble',x,0.02,0,x+3,WH,[0.9,0.92,1,1],0.5)});
  [10,20,30,40].forEach(function(y){B.top('cobble',0,0.025,y,WW,y+3,[0.88,0.9,0.98,1],0.5)});
  /* plaza + spawn square */
  B.top('cobble',26,0.035,23,34,29,[1.05,0.95,1.05,1],0.42);
  B.top('cobble',26,0.035,43,38,48,[0.95,0.92,1,1],0.42);
  /* gardens moss NW + market moss patches */
  B.top('moss',14,0.03,1,22,9,[0.8,0.9,0.8,1],0.4);
  B.top('moss',1,0.03,33,9,42,[0.75,0.85,0.75,1],0.4);
  /* docks road south */
  B.top('road',14,0.03,43,50,47,[0.85,0.85,0.9,1],0.3);
  /* curbs along avenues */
  [11,23,35,47].forEach(function(x){
    B.box('castle',x-0.12,0,0,x,0.09,WH,[0.7,0.7,0.78,1],0.5);
    B.box('castle',x+3,0,0,x+3.12,0.09,WH,[0.7,0.7,0.78,1],0.5);
  });
  /* ---- perimeter walls ---- */
  B.box('castle',0,0,0,WW,2.7,1,[0.9,0.88,0.95,1]);
  B.box('castle',0,0,WH-1,WW,2.7,WH,[0.9,0.88,0.95,1]);
  B.box('castle',0,0,0,1,2.7,WH,[0.9,0.88,0.95,1]);
  B.box('castle',WW-1,0,0,WW,2.7,WH,[0.9,0.88,0.95,1]);
  /* battlements */
  for(var bx=0;bx<WW;bx+=2){
    B.box('castle',bx,2.7,0,bx+1,3.05,0.5,dark);
    B.box('castle',bx,2.7,WH-0.5,bx+1,3.05,WH,dark);
  }
  for(var bz=0;bz<WH;bz+=2){
    B.box('castle',0,2.7,bz,0.5,3.05,bz+1,dark);
    B.box('castle',WW-0.5,2.7,bz,WW,3.05,bz+1,dark);
  }
  /* corner towers */
  [[1.5,1.5],[WW-1.5,1.5],[1.5,WH-1.5],[WW-1.5,WH-1.5],[32,1.5],[32,WH-1.5]].forEach(function(p){
    B.cyl('castle',p[0],p[1],1.15,0,4.4,12,[0.95,0.92,1,1],3);
    B.cone('roof',p[0],p[1],1.45,4.4,6.1,12,slate);
  });
  /* ---- buildings ---- */
  BLOCKS.forEach(function(b,bi){
    var x=b[0],y=b[1],w=b[2],h=b[3],t=b[4],sd=seedRand(bi*3.7+x+y);
    if(t===7){ /* crates / barriers */
      B.box('crate',x+0.04,0,y+0.04,x+w-0.04,0.52,y+h-0.04,[1,1,1,1],0.9);
      B.top('crate',x+0.04,0.52,y+0.04,x+w-0.04,y+h-0.04,[0.85,0.85,0.85,1],0.9);
      return;
    }
    if(t===3){ /* pillar / statue */
      B.box('castle',x+0.18,0,y+0.18,x+0.82,0.35,y+0.82,dark);
      B.cyl('pillar',x+0.5,y+0.5,0.24,0.35,2.5,10,[1,1,1,1],1);
      B.box('castle',x+0.2,2.5,y+0.2,x+0.8,2.72,y+0.8,dark);
      return;
    }
    var mat=t===6?'indust':t===4?'castle':t===5?(sd>0.5?'royal':'cyan'):
            t===2?'royal':'cyan';
    var bh=t===5?6.0+sd*1.8:t===4?4.6:t===6?4.0+sd*1.7:t===2?3.8+sd*2.3:3.2+sd*1.9;
    var tint=[0.92+sd*0.14,0.9+sd*0.1,0.98,1];
    B.box(mat,x+0.03,0,y+0.03,x+w-0.03,bh,y+h-0.03,tint);
    /* cornice + parapet */
    B.box('castle',x-0.06,bh,y-0.06,x+w+0.06,bh+0.22,y+h+0.06,[0.75,0.72,0.85,1]);
    if(sd>0.55&&w>=3&&h>=3){
      B.prism('roof',x+0.15,y+0.15,x+w-0.15,y+h-0.15,bh+0.2,bh+1.15+sd*0.5,slate);
    }else{
      B.top('roof',x+0.1,bh+0.22,y+0.1,x+w-0.1,y+h-0.1,roofTint,0.4);
      /* rooftop boxes / chimneys */
      var nx=1+Math.floor(sd*3);
      for(var i=0;i<nx;i++){
        var rx=x+0.7+seedRand(bi*9+i*3)*(w-1.6),rz=y+0.7+seedRand(bi*5+i*7)*(h-1.6);
        if(t===6)B.cyl('indust',rx,rz,0.22,bh+0.2,bh+1.5,8,[0.8,0.75,0.8,1],1);
        else B.box(mat,rx-0.4,bh+0.2,rz-0.4,rx+0.4,bh+0.95,rz+0.4,tint);
      }
    }
    /* castle / gate towers + dome */
    if(t===5||t===4){
      [[x+0.4,y+0.4],[x+w-0.4,y+0.4],[x+0.4,y+h-0.4],[x+w-0.4,y+h-0.4]].forEach(function(p){
        B.cyl('castle',p[0],p[1],0.85,0,bh+1.1,12,[0.96,0.93,1,1],2.5);
        B.cone('roof',p[0],p[1],1.08,bh+1.1,bh+2.6,12,slate);
      });
      if(t===5){
        B.cyl('royal',x+w/2,y+h/2,Math.min(w,h)*0.3,bh+0.2,bh+1.0,16,[1,1,1,1],4);
        B.dome('cyan',x+w/2,y+h/2,Math.min(w,h)*0.3,bh+1.0,[0.75,0.95,1.05,1]);
        B.cone('roof',x+w/2,y+h/2,0.16,bh+1.0+Math.min(w,h)*0.3,bh+2.2+Math.min(w,h)*0.3,8,[1.1,0.9,0.5,1]);
      }
    }
    /* awnings / shopfront glow strips at street level */
    if(sd>0.35){
      B.box('roof',x+0.2,1.05,y+h-0.02,x+w-0.2,1.16,y+h+0.55,[0.6,0.4,0.7,1]);
    }
  });
  /* ---- arches (gate, plaza, castle approach) ---- */
  function arch(cx,cz,rot){
    var dx=rot?0:1.6,dz=rot?1.6:0;
    B.box('castle',cx-dx-0.3,0,cz-dz-0.3,cx-dx+0.3,2.6,cz-dz+0.3,[0.95,0.92,1,1]);
    B.box('castle',cx+dx-0.3,0,cz+dz-0.3,cx+dx+0.3,2.6,cz+dz+0.3,[0.95,0.92,1,1]);
    B.box('royal',cx-dx-0.45,2.6,cz-dz-0.45,cx+dx+0.45,3.25,cz+dz+0.45,[1,1,1,1]);
    B.cone('roof',cx,cz,0.5,3.25,4.0,8,slate);
  }
  arch(6.5,10.5,false);arch(32,21.5,false);arch(55.5,10.5,false);
  arch(24.5,26,false);arch(39.5,26,false);
  /* ---- machines: generator + forge ---- */
  function machine(cx,cz,glowMat){
    B.box('indust',cx-1.1,0,cz-1.1,cx+1.1,1.5,cz+1.1,[1,1,1,1]);
    B.cyl('indust',cx-0.6,cz,0.42,1.5,3.1,10,[0.9,0.88,0.95,1],2);
    B.cyl('indust',cx+0.6,cz,0.42,1.5,2.6,10,[0.9,0.88,0.95,1],2);
    B.dome(glowMat,cx,cz+0.2,0.55,1.5,[1.15,1.1,1.15,1]);
  }
  machine(53.5,26.5,'cyan');machine(55.5,36.5,'royal');
  /* ---- lamps ---- */
  LAMPS.forEach(function(l){
    B.cyl('castle',l[0],l[1],0.055,0,1.55,6,[0.35,0.35,0.45,1],1);
    B.dome('cyan',l[0],l[1],0.16,1.5,[1.3,1.3,1.2,1]);
  });
  /* ---- distant skyline silhouettes outside walls ---- */
  for(var si=0;si<46;si++){
    var ang=si/46*Math.PI*2,rad=52+seedRand(si*3.3)*26;
    var sx2=WW/2+Math.cos(ang)*rad,sz2=WH/2+Math.sin(ang)*rad*0.8;
    var sw=4+seedRand(si*7)*6,sh=6+seedRand(si*11)*11;
    var sm=si%3===0?'royal':si%3===1?'cyan':'castle';
    B.box(sm,sx2-sw/2,0,sz2-sw/2,sx2+sw/2,sh,sz2+sw/2,[0.5,0.48,0.62,1]);
    if(si%4===0)B.cone('roof',sx2,sz2,sw*0.62,sh,sh+3.2,8,[0.4,0.36,0.52,1]);
  }
  /* upload merged buffers */
  var out={};
  Object.keys(B.mats).forEach(function(key){
    var arr=new Float32Array(B.mats[key]);
    var buf=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);
    var parts=key.split('|'),zone=null;
    if(parts[1]){var zz=parts[1].split(',');
      zone={x:(+zz[0])*32+16,z:(+zz[1])*24+12,r:20};}
    out[key]={buf:buf,count:arr.length/12,mat:parts[0],zone:zone};
  });
  glStatic=out;
  return out;
}
/* ---- matrices ---- */
function matPersp(fovy,aspect,near,far){
  var f=1/Math.tan(fovy/2),nf=1/(near-far);
  return [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0];
}
function matMul(a,b){
  var o=new Array(16);
  for(var c=0;c<4;c++)for(var r=0;r<4;r++){
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  }
  return o;
}
function camBasis(){
  if(G.camDir==null){G.camDir=G.dir;G.camPitch=G.pitch}
  var pitch=G.camPitch*0.92+(G.slideT>0?-0.06:0)+(G.recoilP||0);
  var cp=Math.cos(pitch),sp=Math.sin(pitch);
  var fwd=[cp*Math.cos(G.camDir),sp,cp*Math.sin(G.camDir)];
  var right=[-Math.sin(G.camDir),0,Math.cos(G.camDir)];
  var up=[right[1]*fwd[2]-right[2]*fwd[1],
          right[2]*fwd[0]-right[0]*fwd[2],
          right[0]*fwd[1]-right[1]*fwd[0]];
  var roll=clamp(-(G.joy?G.joy.x:0)*0.028,-0.05,0.05)+
    (G.slideT>0?0.13:0)+(G.stance===2?0.035:0)+Math.sin(G.bob*0.5)*0.006;
  var cr=Math.cos(roll),sr=Math.sin(roll);
  var r2=[right[0]*cr+up[0]*sr,right[1]*cr+up[1]*sr,right[2]*cr+up[2]*sr];
  var u2=[up[0]*cr-right[0]*sr,up[1]*cr-right[1]*sr,up[2]*cr-right[2]*sr];
  var eyeTarget=G.stance===2?0.36:G.stance===1?0.55:G.slideT>0?0.44:0.74;
  G.eyeH=(G.eyeH==null?eyeTarget:G.eyeH+(eyeTarget-G.eyeH)*0.16); /* smooth stance transitions */
  var eyeH=G.eyeH-(G.landDip||0)*0.07;
  eyeH+=G.z*0.85+Math.sin(G.bob)*0.016*(1-G.adsT*0.7);
  var eye=[G.px,eyeH,G.py];
  var view=[
    r2[0],u2[0],-fwd[0],0,
    r2[1],u2[1],-fwd[1],0,
    r2[2],u2[2],-fwd[2],0,
    -(r2[0]*eye[0]+r2[1]*eye[1]+r2[2]*eye[2]),
    -(u2[0]*eye[0]+u2[1]*eye[1]+u2[2]*eye[2]),
    (fwd[0]*eye[0]+fwd[1]*eye[1]+fwd[2]*eye[2]),1];
  return {eye:eye,fwd:fwd,right:r2,up:u2,view:view,pitch:pitch};
}
var glDynBuf=null,glDynArr=new Float32Array(1<<16);
function glDynUpload(verts){
  if(verts.length>glDynArr.length){
    var n=glDynArr.length;while(n<verts.length)n*=2;glDynArr=new Float32Array(n);
  }
  glDynArr.set(verts);
  if(!glDynBuf)glDynBuf=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,glDynBuf);
  gl.bufferData(gl.ARRAY_BUFFER,glDynArr.subarray(0,verts.length),gl.DYNAMIC_DRAW);
}
function glUpdateLamps(){
  var lampN=G.qTier===0?3:G.qTier===1?4:5; /* slot 5 reserved for muzzle/boom */
  var sorted=LAMPS.map(function(l){return {l:l,d:dist2(l[0],l[1],G.px,G.py)}})
    .sort(function(a,b){return a.d-b.d}).slice(0,lampN);
  for(var i=0;i<6;i++){
    var l=sorted[i]?sorted[i].l:null;
    if(l){
      var flick=0.85+Math.sin(G.time*7+l[0]*3)*0.15;
      glLampPos[i*3]=l[0];glLampPos[i*3+1]=1.66;glLampPos[i*3+2]=l[1];
      glLampCol[i*3]=0.35*flick;glLampCol[i*3+1]=0.85*flick;glLampCol[i*3+2]=0.62*flick;
    }else{glLampPos[i*3]=0;glLampPos[i*3+1]=-50;glLampPos[i*3+2]=0;
      glLampCol[i*3]=glLampCol[i*3+1]=glLampCol[i*3+2]=0}
  }
  if(G.flash>0){ /* muzzle flash lights the street */
    var c=hexCol(curW().color);
    glLampPos[15]=G.px+Math.cos(G.dir)*0.7;glLampPos[16]=0.85;glLampPos[17]=G.py+Math.sin(G.dir)*0.7;
    glLampCol[15]=c[0]*2.2;glLampCol[16]=c[1]*2.2;glLampCol[17]=c[2]*2.2;
  }else if(G.lastBoom&&G.time-G.lastBoom.t<0.35){
    var k=1-(G.time-G.lastBoom.t)/0.35;
    glLampPos[15]=G.lastBoom.x;glLampPos[16]=0.9;glLampPos[17]=G.lastBoom.y;
    glLampCol[15]=2.4*k;glLampCol[16]=1.25*k;glLampCol[17]=0.45*k;
  }
}
function glTexUniforms(P,mvp,cam,opts){
  gl.uniformMatrix4fv(P.u.uMVP,false,mvp);
  gl.uniform3fv(P.u.uCam,cam.eye);
  gl.uniform3fv(P.u.uFog,[0.12,0.07,0.19]);
  gl.uniform1f(P.u.uFogD,opts.fogD!=null?opts.fogD:0.0105);
  gl.uniform1f(P.u.uAlphaTest,opts.alphaTest||0);
  gl.uniform1f(P.u.uSpec,opts.spec||0);
  gl.uniform1f(P.u.uEmis,opts.emis!=null?opts.emis:0.9);
  gl.uniform1f(P.u.uTime,G?G.time:0);
  if(P.u['uLampPos[0]'])gl.uniform3fv(P.u['uLampPos[0]'],glLampPos);
  if(P.u['uLampCol[0]'])gl.uniform3fv(P.u['uLampCol[0]'],glLampCol);
}
function glDrawTex(mvp,cam,verts,tex,opts){
  opts=opts||{};
  var P=glProgTex;
  gl.useProgram(P.p);
  glDynUpload(verts);
  gl.enableVertexAttribArray(P.at.aPos);
  gl.enableVertexAttribArray(P.at.aUv);
  gl.enableVertexAttribArray(P.at.aNorm);
  gl.enableVertexAttribArray(P.at.aCol);
  gl.vertexAttribPointer(P.at.aPos,3,gl.FLOAT,false,48,0);
  gl.vertexAttribPointer(P.at.aUv,2,gl.FLOAT,false,48,12);
  gl.vertexAttribPointer(P.at.aNorm,3,gl.FLOAT,false,48,20);
  gl.vertexAttribPointer(P.at.aCol,4,gl.FLOAT,false,48,32);
  glTexUniforms(P,mvp,cam,opts);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.uniform1i(P.u.uTex,0);
  if(opts.noDepthWrite)gl.depthMask(false);
  glStats.draws++;glStats.tris+=verts.length/36;
  gl.drawArrays(gl.TRIANGLES,0,verts.length/12);
  if(opts.noDepthWrite)gl.depthMask(true);
}
function glDrawCol(mvp,cam,verts,mode,opts){
  opts=opts||{};
  var P=glProgCol;
  gl.useProgram(P.p);
  glDynUpload(verts);
  gl.enableVertexAttribArray(P.at.aPos);
  gl.enableVertexAttribArray(P.at.aCol);
  if(P.at.aUv>=0)gl.disableVertexAttribArray(P.at.aUv);
  if(P.at.aNorm>=0)gl.disableVertexAttribArray(P.at.aNorm);
  gl.vertexAttribPointer(P.at.aPos,3,gl.FLOAT,false,28,0);
  gl.vertexAttribPointer(P.at.aCol,4,gl.FLOAT,false,28,12);
  gl.uniformMatrix4fv(P.u.uMVP,false,mvp);
  gl.uniform3fv(P.u.uCam,cam.eye);
  gl.uniform3fv(P.u.uFog,[0.12,0.07,0.19]);
  gl.uniform1f(P.u.uFogD,opts.fogD!=null?opts.fogD:0.0105);
  gl.uniform1f(P.u.uPoint,opts.point||0);
  gl.uniform1f(P.u.uRound,opts.round?1:0);
  gl.uniform3fv(P.u.uOffset,opts.offset||[0,0,0]);
  if(opts.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
  if(opts.noDepthWrite)gl.depthMask(false);
  if(opts.noDepthTest)gl.disable(gl.DEPTH_TEST);
  glStats.draws++;if(mode===gl.TRIANGLES)glStats.tris+=verts.length/21;
  gl.drawArrays(mode,0,verts.length/7);
  if(opts.noDepthTest)gl.enable(gl.DEPTH_TEST);
  if(opts.noDepthWrite)gl.depthMask(true);
  if(opts.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
}
function hexCol(h,a){
  var n=parseInt(h.slice(1),16);
  return [((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255,a==null?1:a];
}
function renderGL(){
  var W=canvas.width,H=canvas.height;
  if(glCanvas.width!==W||glCanvas.height!==H){glCanvas.width=W;glCanvas.height=H}
  gl.viewport(0,0,W,H);
  var baseFov=fpsSave().fov*Math.PI/180;
  var hfov=baseFov*(1-(1-curW().adsZoom)*G.adsT)
    *(1+0.045*(G.sprintRamp||0)+(G.slideT>0?0.05:0));
  var aspect=W/H;
  var vfov=2*Math.atan(Math.tan(hfov/2)/aspect);
  var cam=camBasis();
  var proj=matPersp(vfov,aspect,0.05,320);
  var mvp=matMul(proj,cam.view);
  var shakeX=(Math.random()-.5)*G.shake*0.002,shakeY=(Math.random()-.5)*G.shake*0.002;
  if(G.shake>0.2){mvp=mvp.slice();mvp[12]+=shakeX;mvp[13]+=shakeY}
  glStats.draws=0;glStats.tris=0;glStats.culled=0;
  gl.clearColor(0.09,0.04,0.18,1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  /* ---- sky dome + stars + moon (cached geometry, offset to camera) ---- */
  if(!glSkyCache){
    var verts=[],seg=24,rings=10,R=150;
    function colAt(t){
      var horizon=[0.34,0.16,0.30],mid=[0.14,0.07,0.24],zen=[0.04,0.03,0.13];
      var c;
      if(t<0.12){var k=clamp((t+0.25)/0.37,0,1);
        c=[horizon[0]+(mid[0]-horizon[0])*k,horizon[1]+(mid[1]-horizon[1])*k,horizon[2]+(mid[2]-horizon[2])*k];}
      else{var k2=clamp((t-0.12)/0.7,0,1);
        c=[mid[0]+(zen[0]-mid[0])*k2,mid[1]+(zen[1]-mid[1])*k2,mid[2]+(zen[2]-mid[2])*k2];}
      return [c[0],c[1],c[2],1];
    }
    for(var j=0;j<rings;j++){
      var t0=-0.25+j/rings*1.25,t1=-0.25+(j+1)/rings*1.25;
      var y0=Math.sin(t0*Math.PI/2)*R,y1=Math.sin(t1*Math.PI/2)*R;
      var r0=Math.cos(t0*Math.PI/2)*R,r1=Math.cos(t1*Math.PI/2)*R;
      for(var i=0;i<seg;i++){
        var a0=i/seg*Math.PI*2,a1=(i+1)/seg*Math.PI*2;
        var P=function(r,y,a){return [Math.cos(a)*r,y,Math.sin(a)*r]};
        var pts=[P(r0,y0,a1),P(r0,y0,a0),P(r1,y1,a0),P(r0,y0,a1),P(r1,y1,a0),P(r1,y1,a1)];
        var cols=[colAt(t0),colAt(t0),colAt(t1),colAt(t0),colAt(t1),colAt(t1)];
        for(var k=0;k<6;k++)verts.push(pts[k][0],pts[k][1],pts[k][2],
          cols[k][0],cols[k][1],cols[k][2],1);
      }
    }
    var sv=[];
    for(var s2=0;s2<260;s2++){
      var sa=seedRand(s2*1.3)*Math.PI*2,se=0.18+seedRand(s2*2.7)*1.2;
      var sr=145;
      sv.push(Math.cos(sa)*Math.cos(se)*sr,Math.sin(se)*sr,
        Math.sin(sa)*Math.cos(se)*sr,
        0.85,0.92,1,0.35+seedRand(s2*4.1)*0.6);
    }
    glSkyCache={dome:verts,stars:sv};
  }
  var skyOff=[cam.eye[0],0,cam.eye[2]];
  glDrawCol(mvp,cam,glSkyCache.dome,gl.TRIANGLES,{fogD:0,noDepthWrite:true,noDepthTest:true,offset:skyOff});
  glDrawCol(mvp,cam,glSkyCache.stars,gl.POINTS,{fogD:0,noDepthWrite:true,noDepthTest:true,point:H*0.55,round:true,additive:true,offset:skyOff});
  var ma=-2.2,me=0.62;
  var mx=Math.cos(ma)*Math.cos(me)*140,my=Math.sin(me)*140,
      mz=Math.sin(ma)*Math.cos(me)*140;
  glDrawCol(mvp,cam,[mx,my,mz,0.85,0.9,1,0.8],gl.POINTS,
    {fogD:0,noDepthWrite:true,noDepthTest:true,point:H*2.0,round:true,additive:true,offset:skyOff});
  glDrawCol(mvp,cam,[mx,my,mz,0.4,0.5,0.8,0.16],gl.POINTS,
    {fogD:0,noDepthWrite:true,noDepthTest:true,point:H*5,round:true,additive:true,offset:skyOff});
  /* ---- static world ---- */
  var st=glBuildStatic();
  glUpdateLamps();
  Object.keys(st).forEach(function(key){
    var chunk=st[key],mat=chunk.mat;
    if(chunk.zone){
      var zdx=chunk.zone.x-cam.eye[0],zdz=chunk.zone.z-cam.eye[2];
      var zdist=Math.sqrt(zdx*zdx+zdz*zdz);
      var zdot=(zdx*cam.fwd[0]+zdz*cam.fwd[2])/(zdist||1);
      var cullD=G.qTier===0?62:G.qTier===1?80:96;
      if(zdist>cullD||(zdist>chunk.zone.r&&zdot<0.45-chunk.zone.r/zdist)){glStats.culled++;return}
    }
    var def=GL_MATS[mat]||{};
    var src=def.src;
    if(mat==='crate')src=TEX[7];
    if(mat==='pillar')src=TEX[3];
    var tex=glTexture('mat:'+mat,src,def.repeat);
    var P=glProgTex;
    gl.useProgram(P.p);
    gl.bindBuffer(gl.ARRAY_BUFFER,chunk.buf);
    gl.enableVertexAttribArray(P.at.aPos);
    gl.enableVertexAttribArray(P.at.aUv);
    gl.enableVertexAttribArray(P.at.aNorm);
    gl.enableVertexAttribArray(P.at.aCol);
    gl.vertexAttribPointer(P.at.aPos,3,gl.FLOAT,false,48,0);
    gl.vertexAttribPointer(P.at.aUv,2,gl.FLOAT,false,48,12);
    gl.vertexAttribPointer(P.at.aNorm,3,gl.FLOAT,false,48,20);
    gl.vertexAttribPointer(P.at.aCol,4,gl.FLOAT,false,48,32);
    glTexUniforms(P,mvp,cam,{spec:def.spec||0,emis:def.emis!=null?def.emis:0.9});
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.uniform1i(P.u.uTex,0);
    glStats.draws++;glStats.tris+=chunk.count/3;
    gl.drawArrays(gl.TRIANGLES,0,chunk.count);
  });
  var rightH=[-Math.sin(G.dir),0,Math.cos(G.dir)];
  function billboard(cx,cy,cz,w,h,tint,tilt){
    /* cylindrical billboard, optional fall tilt around base */
    var rx=rightH[0]*w/2,rz=rightH[2]*w/2;
    var up=[0,h,0];
    if(tilt){
      var fx=Math.cos(G.dir),fz=Math.sin(G.dir);
      up=[fx*Math.sin(tilt)*h,Math.cos(tilt)*h,fz*Math.sin(tilt)*h];
    }
    var bl=[cx-rx,cy,cz-rz],br=[cx+rx,cy,cz+rz];
    var tl=[bl[0]+up[0],bl[1]+up[1],bl[2]+up[2]];
    var tr=[br[0]+up[0],br[1]+up[1],br[2]+up[2]];
    var n=[-Math.cos(G.dir),0,-Math.sin(G.dir)];
    var c=tint||[1,1,1,1];
    var pts=[bl,br,tr,bl,tr,tl];
    var uvs=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
    var v=[];
    for(var i=0;i<6;i++)v.push(pts[i][0],pts[i][1],pts[i][2],uvs[i][0],uvs[i][1],
      n[0],n[1],n[2],c[0],c[1],c[2],c[3]);
    return v;
  }
  /* ---- ambient weather: drifting aether motes / embers around player ---- */
  (function(){
    var q=cfg().quality,count=G.qTier===0?40:G.qTier===1?90:q==='smooth'?60:150;
    var pts=[],t=G.time;
    for(var i=0;i<count;i++){
      var seed=i*17.31;
      var mx=G.px+((seedRand(seed)*36-18)+t*(0.22+seedRand(seed+1)*0.3))%36-18+18;
      mx=G.px+(((mx-G.px)%36)+36)%36-18;
      var mz=G.py+seedRand(seed+2)*36-18;
      var my=0.25+seedRand(seed+3)*3.4+Math.sin(t*0.9+i)*0.22;
      var warm=i%5===0;
      pts.push(mx,my,mz,warm?1:0.45,warm?0.72:0.95,warm?0.35:0.85,0.34+0.3*Math.sin(t*2+i*1.7));
    }
    glDrawCol(mvp,cam,pts,gl.POINTS,{point:H*0.34,round:true,additive:true,noDepthWrite:true});
  })();
  /* ---- lamp glows + pillar orbs ---- */
  (function(){
    var pts=[];
    LAMPS.forEach(function(l){
      var d=dist2(l[0],l[1],G.px,G.py);
      if(d>420)return;
      var flick=0.82+Math.sin(G.time*7+l[0]*3)*0.18;
      pts.push(l[0],1.66,l[1],0.55,1,0.8,0.5*flick);
      pts.push(l[0],1.66,l[1],0.9,1,0.95,0.9*flick);
    });
    BLOCKS.forEach(function(b){
      if(b[4]!==3)return;
      pts.push(b[0]+0.5,2.95,b[1]+0.5,0.4,0.9,1,0.65);
    });
    if(pts.length)glDrawCol(mvp,cam,pts,gl.POINTS,
      {point:H*1.4,round:true,additive:true,noDepthWrite:true});
  })();
  /* ---- crystals (rotating octahedra) ---- */
  G.crystals.forEach(function(c){
    if(c.taken)return;
    if(dist2(c.x,c.y,G.px,G.py)>700)return;
    var cy=0.62+Math.sin(G.time*2.4+c.i*1.7)*0.09;
    var rot=G.time*2+c.i,r=0.17;
    var verts=[];
    var top=[c.x,cy+r*1.5,c.y],bot=[c.x,cy-r*1.5,c.y];
    var ring=[];
    for(var i=0;i<4;i++){
      var a=rot+i*Math.PI/2;
      ring.push([c.x+Math.cos(a)*r,cy,c.y+Math.sin(a)*r]);
    }
    var col=[0.35,0.95,1,0.96],col2=[0.15,0.55,0.85,0.96];
    for(var j=0;j<4;j++){
      var p1=ring[j],p2=ring[(j+1)%4];
      [top,p2,p1].forEach(function(p){verts.push(p[0],p[1],p[2],col[0],col[1],col[2],col[3])});
      [bot,p1,p2].forEach(function(p){verts.push(p[0],p[1],p[2],col2[0],col2[1],col2[2],col2[3])});
    }
    glDrawCol(mvp,cam,verts,gl.TRIANGLES,{additive:true,noDepthWrite:true});
    glDrawCol(mvp,cam,[c.x,cy,c.y,0.4,0.9,1,0.4],gl.POINTS,
      {point:H*2.2,round:true,additive:true,noDepthWrite:true});
  });
  /* ---- pickups ---- */
  G.pickups.forEach(function(p){
    if(p.taken>0)return;
    if(dist2(p.x,p.y,G.px,G.py)>500)return;
    var bobY=0.42+Math.sin(G.time*3+p.x)*0.05;
    var col=p.kind==='hp'?[0.2,0.95,0.65,0.95]:[1,0.88,0.4,0.95];
    glDrawCol(mvp,cam,[p.x,bobY,p.y,col[0],col[1],col[2],0.85],gl.POINTS,
      {point:H*1.15,round:true,additive:true,noDepthWrite:true});
    glDrawCol(mvp,cam,[p.x,bobY,p.y,1,1,1,0.95],gl.POINTS,
      {point:H*0.4,round:true,additive:true,noDepthWrite:true});
  });
  /* ---- domination points: pole, orb, beam, ring ---- */
  if(G.mode==='dom')G.points.forEach(function(p){
    var col=p.owner==='ally'?[0.18,0.9,0.65,1]:p.owner==='enemy'?[1,0.33,0.44,1]:[1,0.88,0.43,1];
    var verts=[];
    var seg=20;
    for(var i=0;i<seg;i++){
      var a0=i/seg*Math.PI*2,a1=(i+1)/seg*Math.PI*2;
      var r0=1.7;
      verts.push(p.x+Math.cos(a0)*r0,0.06,p.y+Math.sin(a0)*r0,col[0],col[1],col[2],0.9);
      verts.push(p.x+Math.cos(a1)*r0,0.06,p.y+Math.sin(a1)*r0,col[0],col[1],col[2],0.9);
    }
    glDrawCol(mvp,cam,verts,gl.LINES,{additive:true,noDepthWrite:true});
    glDrawCol(mvp,cam,[p.x,1.9,p.y,col[0],col[1],col[2],0.95],gl.POINTS,
      {point:H*1.6,round:true,additive:true,noDepthWrite:true});
    var beam=[];
    var bw=0.14;
    beam.push(p.x-bw,0,p.y,col[0],col[1],col[2],0.35);
    beam.push(p.x+bw,0,p.y,col[0],col[1],col[2],0.35);
    beam.push(p.x+bw,7,p.y,col[0],col[1],col[2],0.0);
    beam.push(p.x-bw,0,p.y,col[0],col[1],col[2],0.35);
    beam.push(p.x+bw,7,p.y,col[0],col[1],col[2],0.0);
    beam.push(p.x-bw,7,p.y,col[0],col[1],col[2],0.0);
    glDrawCol(mvp,cam,beam,gl.TRIANGLES,{additive:true,noDepthWrite:true});
  });
  /* ---- characters: blob shadows then billboards grouped by image ---- */
  var chars=G.enemies.concat(G.allies)
    .filter(function(e){return e.hp>0||(e.dead>0&&e.dead<1)});
  (function(){
    var sh=[];
    chars.forEach(function(e){
      if(dist2(e.x,e.y,G.px,G.py)>900)return;
      var t=e.ally?{scale:e.scale}:ETYPES[e.type];
      var r=0.34*t.scale;
      var pts=[[e.x-r,0.045,e.y-r],[e.x+r,0.045,e.y-r],[e.x+r,0.045,e.y+r],
               [e.x-r,0.045,e.y-r],[e.x+r,0.045,e.y+r],[e.x-r,0.045,e.y+r]];
      var uvs=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
      for(var i=0;i<6;i++)sh.push(pts[i][0],pts[i][1],pts[i][2],uvs[i][0],uvs[i][1],
        0,1,0,0,0,0,0.5);
    });
    if(sh.length){
      if(!glTexCache.blob){
        var c=document.createElement('canvas');c.width=c.height=128;
        var g2=c.getContext('2d');
        var rg=g2.createRadialGradient(64,64,4,64,64,62);
        rg.addColorStop(0,'rgba(255,255,255,1)');
        rg.addColorStop(0.6,'rgba(255,255,255,.55)');
        rg.addColorStop(1,'rgba(255,255,255,0)');
        g2.fillStyle=rg;g2.fillRect(0,0,128,128);
        glTexCache.blob={tex:gl.createTexture(),ready:false,img:c};
      }
      var bt=glTexture('blob',glTexCache.blob.img,false);
      glDrawTex(mvp,cam,sh,bt,{alphaTest:0.01,emis:0,noDepthWrite:true,fogD:0.02});
    }
  })();
  var byImg={};
  chars.forEach(function(e){
    var d2=dist2(e.x,e.y,G.px,G.py);
    if(d2>1600)return;
    var t=e.ally?{img:e.img,scale:e.scale}:ETYPES[e.type];
    var hgt=0.92*t.scale;
    if(e.lunge>0)hgt*=1+e.lunge*0.1;
    var wid=hgt*0.62;
    var bobE=e.hp>0?Math.abs(Math.sin(e.phase))*0.028:0;
    var tilt=e.hp<=0?Math.min(1,e.dead)*1.35:Math.sin(e.phase)*0.03;
    var tint=[1,1,1,e.hp<=0?1-e.dead*0.55:1];
    if(e.type==='W'&&e.hp>0){ /* phosphor ghost: translucent, flickering, trail */
      var fl=0.68+0.3*Math.sin(G.time*9+e.phase*3);
      tint=[0.55,1.25,0.85,fl];
      if(G.qTier>0&&Math.random()<0.35)
        spawnParticles(e.x,e.y,'#7dff3a',1,0.25);
    }
    if(e.flash>0){
      var f=Math.min(1,e.flash*3.2);
      if(e.ally)tint=[1-f*0.4,1+f*0.7,1-f*0.2,tint[3]];
      else tint=[1+f*1.1,1-f*0.55,1-f*0.35,tint[3]];
    }
    if(!byImg[t.img])byImg[t.img]=[];
    var v=billboard(e.x,bobE,e.y,wid,hgt,tint,tilt);
    for(var i=0;i<v.length;i++)byImg[t.img].push(v[i]);
  });
  Object.keys(byImg).forEach(function(img){
    var tex=glTexture('spr:'+img,img,false);
    glDrawTex(mvp,cam,byImg[img],tex,{alphaTest:0.09,emis:0.25});
  });
  /* ---- projectiles / particles / tracers ---- */
  if(G.projectiles.length){
    var pv=[];
    G.projectiles.forEach(function(p){
      pv.push(p.x,0.25+p.z*0.85,p.y,1,0.85,0.4,0.95);
    });
    glDrawCol(mvp,cam,pv,gl.POINTS,{point:H*0.9,round:true,additive:true,noDepthWrite:true});
  }
  if(G.particles.length){
    var pav=[];
    G.particles.forEach(function(p){
      var c=hexCol(p.color,clamp(p.t*2,0,1));
      pav.push(p.x,0.35+p.z*0.6,p.y,c[0],c[1],c[2],c[3]);
    });
    glDrawCol(mvp,cam,pav,gl.POINTS,{point:H*0.55,round:true,additive:true,noDepthWrite:true});
  }
  if(G.tracers.length){
    var tv=[];
    var mx2=cam.eye[0]+cam.fwd[0]*0.6+rightH[0]*0.16;
    var mz2=cam.eye[2]+cam.fwd[2]*0.6+rightH[2]*0.16;
    G.tracers.forEach(function(t){
      var c=hexCol(t.color,clamp(t.t*9,0,0.9));
      tv.push(mx2,cam.eye[1]-0.14,mz2,c[0],c[1],c[2],c[3]);
      tv.push(t.x2,0.72,t.y2,c[0],c[1],c[2],c[3]*0.25);
    });
    glDrawCol(mvp,cam,tv,gl.LINES,{additive:true,noDepthWrite:true});
  }
  /* ---- 2D overlay: labels, compass, weapon, minimap ---- */
  var g=ctx;
  g.clearRect(0,0,W,H);
  function project3(x,y,z){
    var dx=x-cam.eye[0],dy=y-cam.eye[1],dz=z-cam.eye[2];
    var cx=dx*cam.right[0]+dy*cam.right[1]+dz*cam.right[2];
    var cy=dx*cam.up[0]+dy*cam.up[1]+dz*cam.up[2];
    var cz=dx*cam.fwd[0]+dy*cam.fwd[1]+dz*cam.fwd[2];
    if(cz<0.25)return null;
    var f=(H/2)/Math.tan(vfov/2);
    return {sx:W/2+cx/cz*f,sy:H/2-cy/cz*f,d:cz};
  }
  chars.forEach(function(e){
    if(e.hp<=0)return;
    var d2=dist2(e.x,e.y,G.px,G.py);
    if(d2>230)return;
    var t=e.ally?{scale:e.scale}:ETYPES[e.type];
    var pr=project3(e.x,0.98*t.scale,e.y);
    if(!pr)return;
    var bw=clamp(900/pr.d,26,74);
    g.fillStyle='rgba(0,0,0,.6)';g.fillRect(pr.sx-bw/2,pr.sy-8,bw,6);
    g.fillStyle=e.ally?'#2ee6a8':e.type==='Z'?'#ff2bd6':'#ff5470';
    g.fillRect(pr.sx-bw/2,pr.sy-8,bw*clamp(e.hp/e.max,0,1),6);
    g.textAlign='center';
    if(e.ally){
      g.fillStyle='#b8ffe0';g.font='bold 11px sans-serif';
      g.fillText('🟢 '+e.name,pr.sx,pr.sy-14);
    }
    if(e.type==='Z'){
      g.fillStyle='#ffd7f4';g.font='bold 12px sans-serif';
      g.fillText('👑 زعيم الظل',pr.sx,pr.sy-14);
    }
  });
  if(G.mode==='dom')G.points.forEach(function(p){
    var pr=project3(p.x,2.15,p.y);
    if(!pr)return;
    var col=p.owner==='ally'?'#2ee6a8':p.owner==='enemy'?'#ff5470':'#ffe16e';
    g.fillStyle=col;g.font='bold '+clamp(420/pr.d,12,26)+'px sans-serif';
    g.textAlign='center';g.fillText(p.name,pr.sx,pr.sy);
    if(p.prog>0){
      g.fillStyle='rgba(0,0,0,.6)';g.fillRect(pr.sx-26,pr.sy+6,52,6);
      g.fillStyle=col;g.fillRect(pr.sx-26,pr.sy+6,52*p.prog/100,6);
    }
  });
  /* roam objective markers: diamond + name + distance, clamped to screen edge */
  if(G.mode==='roam')Object.keys(OBJECTIVES).forEach(function(k){
    if(G.obj[k].done)return;
    var o=OBJECTIVES[k];
    var pr=project3(o.x,2.6,o.y);
    var rel=normAng(Math.atan2(o.y-G.py,o.x-G.px)-G.dir);
    var dM=Math.round(Math.sqrt(dist2(G.px,G.py,o.x,o.y))*2.2);
    var sx,sy;
    if(pr&&pr.sx>30&&pr.sx<W-30){sx=pr.sx;sy=clamp(pr.sy,44,H-70)}
    else{sx=rel>0?W-34:34;sy=H*0.42}
    g.save();g.translate(sx,sy);g.rotate(Math.PI/4);
    g.fillStyle='#ffe16e';g.shadowColor='#ffe16e';g.shadowBlur=10;
    g.fillRect(-6,-6,12,12);g.restore();g.shadowBlur=0;
    g.fillStyle='#fff3c4';g.font='bold 11px sans-serif';g.textAlign='center';
    g.fillText(dM+'م',sx,sy+22);
  });
  if(G.mode==='dom')G.points.forEach(function(p){
    var rel=normAng(Math.atan2(p.y-G.py,p.x-G.px)-G.dir);
    if(Math.abs(rel)<1.0)return; /* on-screen label already drawn */
    var sx=rel>0?W-34:34;
    g.fillStyle=p.owner==='ally'?'#2ee6a8':p.owner==='enemy'?'#ff5470':'#ffe16e';
    g.font='bold 17px sans-serif';g.textAlign='center';
    g.fillText(p.name+(rel>0?' ▸':' ◂'),sx,H*0.42);
  });
  /* landmark name labels when reasonably near */
  LANDMARKS.forEach(function(lm){
    if(dist2(lm.x,lm.y,G.px,G.py)>420)return;
    var pr=project3(lm.x,3.1,lm.y);
    if(!pr||pr.sx<40||pr.sx>W-40)return;
    g.fillStyle='rgba(255,233,168,.92)';g.font='bold 12px sans-serif';g.textAlign='center';
    g.shadowColor='#000';g.shadowBlur=5;
    g.fillText(lm.name,pr.sx,clamp(pr.sy,40,H-60));g.shadowBlur=0;
  });
  /* floating damage / score numbers */
  (G.floaters||[]).forEach(function(f){
    var pr=project3(f.x,f.y,f.z);
    if(!pr)return;
    g.globalAlpha=clamp(f.t*1.6,0,1);
    g.fillStyle=f.color;g.font='bold '+clamp(520/pr.d,12,24)+'px sans-serif';
    g.textAlign='center';g.shadowColor='#000';g.shadowBlur=4;
    g.fillText(f.txt,pr.sx,pr.sy);g.shadowBlur=0;g.globalAlpha=1;
  });
  drawCompass(g,W);
  drawWeapon(g,W,H,H*0.5);
  if((G.frame=(G.frame||0)+1)%3===0)drawMinimap();
}

/* ================= render dispatch ================= */
function renderFrame(){
  if(!G)return;
  /* safe retry after context loss / transient GL failure (fallback meanwhile) */
  if(!glOk&&glTried&&glRetryAt&&Date.now()>glRetryAt){glTried=false;glRetryAt=0}
  if(glInit()&&glOk){
    try{
      if(glCanvas.style.display==='none')glCanvas.style.display='';
      renderGL();
      return;
    }catch(e){
      glOk=false;glRetryAt=Date.now()+6000;
      if(glCanvas)glCanvas.style.display='none';
    }
  }
  render2D();
}
/* ================= 2D raycaster fallback ================= */
function render2D(){
  var W=canvas.width,H=canvas.height,g=ctx;
  var baseFov=fpsSave().fov*Math.PI/180;
  var fov=baseFov*(1-(1-curW().adsZoom)*G.adsT)
    *(1+0.045*(G.sprintRamp||0)+(G.slideT>0?0.05:0));
  var horizon=H*0.5+G.pitch*H*0.9+(G.stance===2?H*0.13:G.stance===1?H*0.06:0)+(G.slideT>0?H*0.05:0)-G.z*H*0.16
    +Math.sin(G.bob)*H*0.008+(Math.random()-.5)*G.shake;
  /* sky: phosphorescent dusk + fog glow */
  var sky=g.createLinearGradient(0,0,0,horizon);
  sky.addColorStop(0,'#12082b');sky.addColorStop(0.55,'#3b1450');
  sky.addColorStop(0.85,'#7a2a63');sky.addColorStop(1,'#c75b7a');
  g.fillStyle=sky;g.fillRect(0,0,W,Math.max(0,horizon));
  /* distant castle silhouette parallax */
  var par=((G.dir%(Math.PI*2))+Math.PI*2)%(Math.PI*2)/(Math.PI*2);
  var city=sprite('art/city.webp');
  if(city.complete&&city.naturalWidth){
    g.globalAlpha=0.5;
    var cw=W*1.4,ch=H*0.5,cx=-par*cw*0.4-W*0.1;
    g.drawImage(city,cx,horizon-ch+8,cw,ch);
    g.drawImage(city,cx+cw,horizon-ch+8,cw,ch);
    g.globalAlpha=1;
  }
  /* floor */
  var fl=g.createLinearGradient(0,horizon,0,H);
  fl.addColorStop(0,'#5a3d5e');fl.addColorStop(0.25,'#372b47');fl.addColorStop(1,'#1a1428');
  g.fillStyle=fl;g.fillRect(0,horizon,W,H-horizon);
  /* floor phosphor grid lines (cheap perspective strips) */
  g.strokeStyle='rgba(99,221,234,0.10)';g.lineWidth=1;
  for(var i=1;i<9;i++){
    var yy=horizon+(H-horizon)*Math.pow(i/9,1.8);
    g.beginPath();g.moveTo(0,yy);g.lineTo(W,yy);g.stroke();
  }
  /* walls */
  var step=cfg().quality==='smooth'?4:cfg().quality==='high'?2:3;
  var cols=Math.ceil(W/step),zbuf=new Float32Array(cols);
  var proj=(W/2)/Math.tan(fov/2);
  for(var c=0;c<cols;c++){
    var sx=(c*step)/W*2-1;
    var ang=G.dir+Math.atan(sx*Math.tan(fov/2));
    var hit=rayDist(G.px,G.py,ang);
    var perp=hit.dist*Math.cos(normAng(ang-G.dir));
    zbuf[c]=perp;
    var wallH=proj/Math.max(perp,0.05);
    if(hit.wall===7)wallH*=0.44; /* low crate: cover height */
    var top=horizon+proj/Math.max(perp,0.05)*0.5-wallH;
    var tex=TEX[hit.wall]||TEX[1];
    var tx=Math.floor(hit.u*(tex.width-8));
    g.drawImage(tex,tx,0,8,tex.height,c*step,top,step+1,wallH);
    var shade=clamp(1-perp/34,0.16,1)*(hit.side?0.72:1);
    g.fillStyle='rgba(8,4,24,'+(1-shade)+')';
    g.fillRect(c*step,top,step+1,wallH);
    if(perp>18){ /* fog */
      g.fillStyle='rgba(90,40,110,'+clamp((perp-18)/22,0,0.55)+')';
      g.fillRect(c*step,top,step+1,wallH);
    }
  }
  function project(x,y){
    var dx=x-G.px,dy=y-G.py;
    var d=Math.sqrt(dx*dx+dy*dy);
    var rel=normAng(Math.atan2(dy,dx)-G.dir);
    if(Math.abs(rel)>fov*0.75||d<0.15)return null;
    var perp=d*Math.cos(rel);
    var sx=W/2+Math.tan(rel)*proj;
    return {sx:sx,perp:perp,d:d,rel:rel};
  }
  /* district landmarks */
  LANDMARKS.forEach(function(lm){
    var lp=project(lm.x,lm.y);
    if(!lp||lp.d>44)return;
    var lh=proj/lp.perp*lm.s,lw=lh*0.92;
    var im=sprite(lm.img);
    if(!im.complete||!im.naturalWidth)return;
    var colI=clamp(Math.floor(lp.sx/step),0,cols-1);
    if(lp.perp<zbuf[colI]+1.2)
      g.drawImage(im,lp.sx-lw/2,horizon+proj/lp.perp*0.5-lh,lw,lh);
  });
  /* phosphor lamps */
  LAMPS.forEach(function(l){
    var lp2=project(l[0],l[1]);
    if(!lp2||lp2.d>18)return;
    var colI2=clamp(Math.floor(lp2.sx/step),0,cols-1);
    if(lp2.perp>zbuf[colI2]+0.3)return;
    var ly=horizon+proj/lp2.perp*0.5;
    var lh2=proj/lp2.perp*0.85;
    var flick=0.85+Math.sin(G.time*7+l[0]*3)*0.15;
    var rg=g.createRadialGradient(lp2.sx,ly-lh2,1,lp2.sx,ly-lh2,proj/lp2.perp*0.55);
    rg.addColorStop(0,'rgba(125,255,190,'+(0.5*flick)+')');
    rg.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=rg;g.beginPath();g.arc(lp2.sx,ly-lh2,proj/lp2.perp*0.55,0,7);g.fill();
    g.strokeStyle='rgba(20,16,34,.9)';g.lineWidth=Math.max(1,proj/lp2.perp*0.03);
    g.beginPath();g.moveTo(lp2.sx,ly);g.lineTo(lp2.sx,ly-lh2);g.stroke();
    g.fillStyle='#a8ffd8';g.beginPath();
    g.arc(lp2.sx,ly-lh2,Math.max(1.5,proj/lp2.perp*0.045),0,7);g.fill();
  });
  /* aether crystals */
  G.crystals.forEach(function(c){
    if(c.taken)return;
    var cp=project(c.x,c.y);
    if(!cp||cp.d>22)return;
    var colI3=clamp(Math.floor(cp.sx/step),0,cols-1);
    if(cp.perp>zbuf[colI3]+0.3)return;
    var cs=proj/cp.perp*0.34;
    var cy2=horizon+proj/cp.perp*0.22+Math.sin(G.time*2.4+c.i*1.7)*cs*0.14;
    var rot=Math.sin(G.time*2+c.i)*0.35;
    var cg=g.createRadialGradient(cp.sx,cy2,1,cp.sx,cy2,cs*1.5);
    cg.addColorStop(0,'rgba(99,221,234,.55)');cg.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=cg;g.beginPath();g.arc(cp.sx,cy2,cs*1.5,0,7);g.fill();
    g.save();g.translate(cp.sx,cy2);g.rotate(rot);
    g.fillStyle='#63ddea';g.strokeStyle='#eaffff';g.lineWidth=1.5;
    g.beginPath();g.moveTo(0,-cs);g.lineTo(cs*0.42,0);g.lineTo(0,cs);g.lineTo(-cs*0.42,0);
    g.closePath();g.fill();g.stroke();
    g.fillStyle='rgba(255,255,255,.85)';
    g.beginPath();g.moveTo(0,-cs);g.lineTo(cs*0.42,0);g.lineTo(0,0);g.closePath();g.fill();
    g.restore();
  });
  /* pickups */
  G.pickups.forEach(function(p){
    if(p.taken>0)return;
    var pr=project(p.x,p.y);if(!pr||pr.d>20)return;
    var size=proj/pr.perp*0.32;
    var bobY=Math.sin(G.time*3+p.x)*size*0.08;
    var cy=horizon+proj/pr.perp*0.28+bobY;
    g.fillStyle=p.kind==='hp'?'rgba(46,230,168,.9)':'rgba(255,225,110,.92)';
    g.shadowColor=g.fillStyle;g.shadowBlur=12;
    g.beginPath();g.arc(pr.sx,cy,size*0.32,0,7);g.fill();g.shadowBlur=0;
    g.fillStyle='#08131c';g.font='bold '+Math.max(9,size*0.42)+'px sans-serif';
    g.textAlign='center';g.textBaseline='middle';
    g.fillText(p.kind==='hp'?'+':'▸',pr.sx,cy+1);
  });
  /* enemies sorted far->near, wall-clipped per stripe */
  var sorted=G.enemies.concat(G.allies)
    .filter(function(e){return e.hp>0||e.dead>0&&e.dead<1})
    .map(function(e){return {e:e,d:dist2(e.x,e.y,G.px,G.py)}})
    .sort(function(a,b){return b.d-a.d});
  sorted.forEach(function(it){
    var e=it.e,pr=project(e.x,e.y);
    if(!pr||pr.d>34)return;
    var t=e.ally?{img:e.img,scale:e.scale}:ETYPES[e.type];
    var hgt=proj/pr.perp*0.92*t.scale;
    var wid=hgt*0.62;
    var groundY=horizon+proj/pr.perp*0.5;
    var sink=e.hp<=0?hgt*0.75*e.dead:0;
    var topY=groundY-hgt+sink;
    var img=sprite(t.img);
    if(!img.complete||!img.naturalWidth)return;
    var bobE=e.hp>0?Math.abs(Math.sin(e.phase))*hgt*0.03:0;
    if(e.lunge>0){hgt*=1+e.lunge*0.12;wid*=1+e.lunge*0.12;topY=groundY-hgt+sink}
    g.fillStyle='rgba(0,0,0,.45)';
    g.beginPath();g.ellipse(pr.sx,groundY+2,wid*0.36,Math.max(2,hgt*0.045),0,0,7);g.fill();
    var stripes=14;
    for(var si=0;si<stripes;si++){
      var sx0=pr.sx-wid/2+wid*si/stripes;
      var colI=clamp(Math.floor(sx0/step),0,cols-1);
      if(pr.perp>zbuf[colI]+0.25)continue;
      g.drawImage(img,img.naturalWidth*si/stripes,0,img.naturalWidth/stripes,img.naturalHeight,
        sx0,topY-bobE,wid/stripes+1,hgt);
    }
    if(e.flash>0){
      g.globalAlpha=Math.min(0.65,e.flash*4);g.fillStyle=e.ally?'#2ee6a8':'#ff5470';
      g.fillRect(pr.sx-wid*0.3,topY,wid*0.6,hgt);g.globalAlpha=1;
    }
    if(e.hp>0&&pr.d<15){
      var bw=Math.min(74,wid*0.9);
      g.fillStyle='rgba(0,0,0,.6)';g.fillRect(pr.sx-bw/2,topY-13,bw,6);
      g.fillStyle=e.ally?'#2ee6a8':e.type==='Z'?'#ff2bd6':'#ff5470';
      g.fillRect(pr.sx-bw/2,topY-13,bw*clamp(e.hp/e.max,0,1),6);
      if(e.ally){
        g.fillStyle='#b8ffe0';g.font='bold 11px sans-serif';g.textAlign='center';
        g.fillText('🟢 '+e.name,pr.sx,topY-20);
      }
      if(e.type==='Z'){
        g.fillStyle='#ffd7f4';g.font='bold 12px sans-serif';g.textAlign='center';
        g.fillText('👑 زعيم الظل',pr.sx,topY-20);
      }
    }
  });
  /* domination points */
  if(G.mode==='dom')G.points.forEach(function(p){
    var pr=project(p.x,p.y);if(!pr||pr.d>60)return;
    var colI=clamp(Math.floor(pr.sx/step),0,cols-1);
    var groundY=horizon+proj/pr.perp*0.5;
    var poleH=proj/pr.perp*1.5;
    var col=p.owner==='ally'?'#2ee6a8':p.owner==='enemy'?'#ff5470':'#ffe16e';
    if(pr.perp<zbuf[colI]+2){
      g.strokeStyle='rgba(10,10,20,.9)';g.lineWidth=Math.max(2,proj/pr.perp*0.05);
      g.beginPath();g.moveTo(pr.sx,groundY);g.lineTo(pr.sx,groundY-poleH);g.stroke();
      g.fillStyle=col;g.shadowColor=col;g.shadowBlur=14;
      g.beginPath();g.arc(pr.sx,groundY-poleH,Math.max(4,proj/pr.perp*0.13),0,7);g.fill();
      g.shadowBlur=0;
      g.fillStyle='#fff';g.font='bold '+clamp(proj/pr.perp*0.22,11,26)+'px sans-serif';
      g.textAlign='center';g.fillText(p.name,pr.sx,groundY-poleH-Math.max(10,proj/pr.perp*0.2));
      if(p.prog>0){
        g.fillStyle='rgba(0,0,0,.6)';g.fillRect(pr.sx-26,groundY-poleH+12,52,6);
        g.fillStyle=col;g.fillRect(pr.sx-26,groundY-poleH+12,52*p.prog/100,6);
      }
    }
  });
  /* grenade projectiles */
  G.projectiles.forEach(function(p){
    var pr=project(p.x,p.y);if(!pr)return;
    var py2=horizon+proj/pr.perp*(0.5-p.z*0.85);
    g.fillStyle='#ffe16e';g.shadowColor='#ffb347';g.shadowBlur=12;
    g.beginPath();g.arc(pr.sx,py2,clamp(proj/pr.perp*0.07,2,8),0,7);g.fill();
    g.shadowBlur=0;
  });
  /* particles */
  G.particles.forEach(function(p){
    var pr=project(p.x,p.y);if(!pr)return;
    var size=clamp(proj/pr.perp*0.05,1.5,7);
    g.fillStyle=p.color;g.globalAlpha=clamp(p.t*2,0,1);
    g.beginPath();g.arc(pr.sx,horizon+proj/pr.perp*(0.3-p.z*0.5),size,0,7);g.fill();
    g.globalAlpha=1;
  });
  /* tracers */
  G.tracers.forEach(function(t){
    var pr=project(t.x2,t.y2);if(!pr)return;
    g.strokeStyle=t.color;g.globalAlpha=clamp(t.t*9,0,0.9);g.lineWidth=2;
    g.beginPath();g.moveTo(W*0.56,H*0.86);g.lineTo(pr.sx,horizon);g.stroke();
    g.globalAlpha=1;
  });
  /* cinematic colour grade + vignette */
  if(!G._grade||G._gradeW!==W||G._gradeH!==H){
    G._gradeW=W;G._gradeH=H;
    var gr=g.createRadialGradient(W/2,H/2,H*0.42,W/2,H/2,H*0.95);
    gr.addColorStop(0,'rgba(30,10,60,0)');
    gr.addColorStop(0.75,'rgba(24,8,48,0.10)');
    gr.addColorStop(1,'rgba(6,2,20,0.42)');
    G._grade=gr;
  }
  g.fillStyle=G._grade;g.fillRect(0,0,W,H);
  g.fillStyle='rgba(255,90,200,0.045)';g.fillRect(0,0,W,H*0.5);
  g.fillStyle='rgba(40,200,255,0.04)';g.fillRect(0,H*0.5,W,H*0.5);
  (G.floaters||[]).forEach(function(f){
    var pr=project(f.x,f.y);if(!pr)return;
    g.globalAlpha=clamp(f.t*1.6,0,1);g.fillStyle=f.color;
    g.font='bold '+clamp(proj/pr.perp*0.09,12,24)+'px sans-serif';g.textAlign='center';
    g.fillText(f.txt,pr.sx,horizon-proj/pr.perp*0.35);g.globalAlpha=1;
  });
  if(G.mode==='roam')Object.keys(OBJECTIVES).forEach(function(k){
    if(G.obj[k].done)return;
    var o=OBJECTIVES[k],rel=normAng(Math.atan2(o.y-G.py,o.x-G.px)-G.dir);
    var sx2=clamp(W/2+rel/1.2*W/2,34,W-34);
    g.save();g.translate(sx2,H*0.30);g.rotate(Math.PI/4);
    g.fillStyle='#ffe16e';g.fillRect(-6,-6,12,12);g.restore();
    g.fillStyle='#fff3c4';g.font='bold 11px sans-serif';g.textAlign='center';
    g.fillText(Math.round(Math.sqrt(dist2(G.px,G.py,o.x,o.y))*2.2)+'م',sx2,H*0.30+22);
  });
  drawCompass(g,W);
  drawWeapon(g,W,H,horizon);
  if((G.frame=(G.frame||0)+1)%3===0)drawMinimap();
}
function drawCompass(g,W){
  var cw=Math.min(W*0.42,380),x0=(W-cw)/2,y=6,h=22;
  g.fillStyle='rgba(6,10,24,.62)';
  g.beginPath();g.roundRect(x0,y,cw,h,11);g.fill();
  g.strokeStyle='rgba(231,189,92,.55)';g.lineWidth=1;
  g.beginPath();g.roundRect(x0,y,cw,h,11);g.stroke();
  var dirs=[['ش',-Math.PI/2],['ش ق',-Math.PI/4],['ق',0],['ج ق',Math.PI/4],
            ['ج',Math.PI/2],['ج غ',3*Math.PI/4],['غ',Math.PI],['ش غ',-3*Math.PI/4]];
  g.font='bold 11px sans-serif';g.textAlign='center';g.textBaseline='middle';
  /* minor ticks every 15 degrees */
  g.fillStyle='rgba(223,250,255,.5)';
  for(var ti=0;ti<24;ti++){
    var relT=normAng(ti*Math.PI/12-G.dir);
    if(Math.abs(relT)>1.15)continue;
    g.fillRect(x0+cw/2+relT/1.15*cw/2-0.5,y+h-6,1,4);
  }
  dirs.forEach(function(d){
    var rel=normAng(d[1]-G.dir);
    if(Math.abs(rel)>1.15)return;
    g.fillStyle=d[0]==='ش'?'#ffe16e':'#dffaff';
    g.fillText(d[0],x0+cw/2+rel/1.15*cw/2,y+h/2-1);
  });
  function marker(x,y2,color,label){
    var rel=normAng(Math.atan2(y2-G.py,x-G.px)-G.dir);
    var mx=x0+cw/2+clamp(rel,-1.12,1.12)/1.15*cw/2;
    g.fillStyle=color;
    if(label){g.font='bold 12px sans-serif';g.fillText(label,mx,y+h/2)}
    else{g.save();g.translate(mx,y+h/2);g.rotate(Math.PI/4);g.fillRect(-3.5,-3.5,7,7);g.restore()}
  }
  if(G.mode==='dom')G.points.forEach(function(p){
    marker(p.x,p.y,p.owner==='ally'?'#2ee6a8':p.owner==='enemy'?'#ff5470':'#ffe16e',p.name);
  });
  else Object.keys(OBJECTIVES).forEach(function(k){
    if(!G.obj[k].done)marker(OBJECTIVES[k].x,OBJECTIVES[k].y,'#ffe16e',null);
  });
  g.fillStyle='#63ddea';
  g.beginPath();g.moveTo(x0+cw/2-5,y+1);g.lineTo(x0+cw/2+5,y+1);g.lineTo(x0+cw/2,y+7);
  g.closePath();g.fill();
}
function drawWeapon(g,W,H,horizon){
  var ads=G.adsT||0;
  var swayX=Math.sin(G.bob*0.9)*W*0.009*(1-ads*0.85);
  var swayY=Math.abs(Math.cos(G.bob*0.9))*H*0.014*(1-ads*0.85);
  var img=curW().img?sprite(curW().img):null;
  var reloadP=G.reloadT>0?1-G.reloadT/curW().reload:0;
  var reloadDip=G.reloadT>0?Math.sin(reloadP*Math.PI):0;
  var swapDip=G.swapAnim>0?Math.sin((1-G.swapAnim/0.32)*Math.PI):0;
  if(curW().proc){
    var pw=H*0.62,ph=H*0.5;
    var pcx=W*(0.64-ads*0.14)+swayX;
    var pbase=H*0.95+swayY+G.recoil*H*0.03+reloadDip*H*0.1+swapDip*H*0.22;
    g.save();g.translate(pcx,pbase);g.rotate(-0.32-ads*0.12-G.recoil*0.05+reloadDip*0.4);
    g.shadowColor='rgba(0,0,0,.55)';g.shadowBlur=16;g.shadowOffsetY=8;
    var body=curW().proc==='sniper'?'#3a2c1c':'#24303c';
    g.fillStyle=body;
    g.beginPath();
    g.moveTo(-pw*0.08,0);g.lineTo(pw*0.02,-ph*0.34);g.lineTo(pw*0.30,-ph*0.40);
    g.lineTo(pw*0.34,-ph*0.30);g.lineTo(pw*0.10,-ph*0.18);g.lineTo(pw*0.06,0);
    g.closePath();g.fill();
    g.fillStyle='#151a22';
    var barrelLen=curW().proc==='sniper'?0.62:0.38;
    g.fillRect(pw*0.28,-ph*0.42,pw*barrelLen,ph*0.045);
    g.fillStyle='#c9a24d';g.fillRect(pw*0.28,-ph*0.36,pw*0.3,ph*0.03);
    if(curW().proc==='sniper'){
      g.fillStyle='#10141c';g.fillRect(pw*0.10,-ph*0.52,pw*0.22,ph*0.07);
      g.fillStyle='#63ddea';g.beginPath();g.arc(pw*0.32,-ph*0.485,ph*0.028,0,7);g.fill();
    }else{
      g.fillStyle='#10141c';g.fillRect(pw*0.12,-ph*0.20,pw*0.07,ph*0.16);
    }
    g.fillStyle=curW().color;g.shadowColor=curW().color;g.shadowBlur=16;
    g.beginPath();g.arc(pw*0.08,-ph*0.30,ph*0.055,0,7);g.fill();
    g.shadowBlur=0;
    if(G.flash>0){
      var fx2=pw*(0.28+barrelLen),fy2=-ph*0.40,r2=H*0.09*(0.8+Math.random()*0.5);
      var gr2=g.createRadialGradient(fx2,fy2,2,fx2,fy2,r2);
      gr2.addColorStop(0,'rgba(255,255,225,.98)');
      gr2.addColorStop(0.35,curW().color);gr2.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=gr2;g.beginPath();g.arc(fx2,fy2,r2,0,7);g.fill();
    }
    g.restore();
  }else if(img&&img.complete&&img.naturalWidth){
    var wh=H*(G.wi===0?0.48:0.45)*(1+ads*0.12);
    var ww=wh*img.naturalWidth/img.naturalHeight;
    var cx=W*(0.69-ads*0.17)+swayX;
    var baseY=H+H*0.10+swayY+G.recoil*H*0.03+reloadDip*H*0.10+swapDip*H*0.22+(G.landDip||0)*H*0.045
      +(G.crouch?H*0.015:0);
    g.save();g.translate(cx,baseY);
    g.rotate(-0.30-ads*0.10-G.recoil*0.05+reloadDip*0.42);
    g.shadowColor='rgba(0,0,0,.55)';g.shadowBlur=18;g.shadowOffsetY=8;
    g.drawImage(img,-ww/2,-wh,ww,wh);
    g.shadowBlur=0;g.shadowOffsetY=0;
    if(G.flash>0){
      var fx=ww*0.30,fy=-wh*0.97,r=H*(G.wi===0?0.085:0.13)*(0.8+Math.random()*0.5);
      var grad=g.createRadialGradient(fx,fy,2,fx,fy,r);
      grad.addColorStop(0,'rgba(255,255,225,.98)');
      grad.addColorStop(0.35,curW().color);grad.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=grad;g.beginPath();g.arc(fx,fy,r,0,7);g.fill();
    }
    g.restore();
  }
  var scopeEl=$('fpsScope');
  if(scopeEl)scopeEl.classList.toggle('show',!!(G.adsT>0.75&&curW().scope));
  if(G.adsT>0.4){
    g.strokeStyle=curW().color;g.lineWidth=2;
    g.globalAlpha=0.85;
    g.beginPath();g.arc(W/2,H/2,H*0.045,0,7);g.stroke();
    g.globalAlpha=1;
  }
  if(G.reloadT>0){
    var rp=1-G.reloadT/(G.reloadTotal||curW().reload);
    g.strokeStyle='rgba(0,0,0,.55)';g.lineWidth=5;
    g.beginPath();g.arc(W/2,H*0.60,H*0.045,0,7);g.stroke();
    g.strokeStyle='#ffe16e';
    g.beginPath();g.arc(W/2,H*0.60,H*0.045,-Math.PI/2,-Math.PI/2+rp*Math.PI*2);g.stroke();
    g.fillStyle='rgba(255,225,110,.95)';
    g.font='bold '+Math.max(12,H*0.03)+'px sans-serif';
    g.textAlign='center';g.fillText('↻ تلقيم',W/2,H*0.60+H*0.085);
  }
  if(G.mag[G.wi]===0&&G.reloadT<=0&&G.res[G.wi]>0){
    g.fillStyle='rgba(255,120,140,.95)';
    g.font='bold '+Math.max(13,H*0.032)+'px sans-serif';
    g.textAlign='center';g.fillText('↻ اضغط تلقيم',W/2,H*0.62);
  }
}
var mapStatic=null;
function drawMinimap(){
  if(!mapCtx||!G)return;
  var g=mapCtx,mw=192,mh=144,sx=mw/G.W,sy=mh/G.H;
  if(!mapStatic){
    mapStatic=document.createElement('canvas');mapStatic.width=mw;mapStatic.height=mh;
    var b=mapStatic.getContext('2d');
    b.fillStyle='rgba(6,14,24,.92)';b.fillRect(0,0,mw,mh);
    /* district tints */
    var tints=['rgba(160,74,184,.20)','rgba(199,154,58,.20)','rgba(99,221,234,.16)',
      'rgba(46,230,168,.14)','rgba(120,130,170,.16)','rgba(255,225,110,.13)',
      'rgba(255,140,60,.16)','rgba(255,120,180,.13)','rgba(255,90,60,.16)',
      'rgba(70,160,255,.16)','rgba(140,140,180,.10)'];
    DISTRICTS.forEach(function(d,i){
      b.fillStyle=tints[i%tints.length];
      b.fillRect(d.x*sx,d.y*sy,d.w*sx,d.h*sy);
    });
    /* avenues / streets brighter */
    b.fillStyle='rgba(190,220,255,.20)';
    [11,23,35,47].forEach(function(x){b.fillRect(x*sx,0,3*sx,mh)});
    [10,20,30,40].forEach(function(y){b.fillRect(0,y*sy,mw,3*sy)});
    for(var y=0;y<G.H;y++)for(var x=0;x<G.W;x++){
      var w=G.walls[y][x];if(!w)continue;
      b.fillStyle=w===5?'#a04ab8':w===4?'#c79a3a':w===2?'#2f7d99':w===6?'#7a5a8c':
        w===7?'#8a7a4a':w===3?'#63ddea':'#54678c';
      b.fillRect(x*sx,y*sy,sx+0.5,sy+0.5);
    }
    b.strokeStyle='rgba(231,189,92,.7)';b.lineWidth=2;b.strokeRect(1,1,mw-2,mh-2);
  }
  g.clearRect(0,0,mw,mh);
  g.drawImage(mapStatic,0,0);
  /* crystals + pickups */
  G.crystals.forEach(function(c){
    if(c.taken)return;
    g.fillStyle='#63ddea';g.save();g.translate(c.x*sx,c.y*sy);g.rotate(Math.PI/4);
    g.fillRect(-2,-2,4,4);g.restore();
  });
  /* objectives / domination points with capture ring */
  if(G.mode==='dom')G.points.forEach(function(p){
    var col=p.owner==='ally'?'#2ee6a8':p.owner==='enemy'?'#ff5470':'#ffe16e';
    g.strokeStyle=col;g.lineWidth=1.6;
    g.beginPath();g.arc(p.x*sx,p.y*sy,7.5,0,7);g.stroke();
    if(p.prog>0){g.lineWidth=2.6;g.beginPath();
      g.arc(p.x*sx,p.y*sy,7.5,-Math.PI/2,-Math.PI/2+p.prog/100*Math.PI*2);g.stroke()}
    if(p.contested&&Math.floor(G.time*3)%2===0){
      g.strokeStyle='#fff';g.lineWidth=1;g.beginPath();g.arc(p.x*sx,p.y*sy,10,0,7);g.stroke()}
    g.fillStyle=col;g.font='bold 10px sans-serif';g.textAlign='center';g.textBaseline='middle';
    g.fillText(p.name,p.x*sx,p.y*sy+0.5);
  });
  else Object.keys(OBJECTIVES).forEach(function(k){
    if(G.obj[k].done)return;
    var o=OBJECTIVES[k];
    var pulse=3.4+Math.sin(G.time*4)*0.9;
    g.fillStyle='#ffe16e';g.save();g.translate(o.x*sx,o.y*sy);g.rotate(Math.PI/4);
    g.fillRect(-pulse,-pulse,pulse*2,pulse*2);g.restore();
  });
  G.enemies.forEach(function(e){
    if(e.hp<=0||dist2(e.x,e.y,G.px,G.py)>260)return;
    if(e.state!=='chase'&&dist2(e.x,e.y,G.px,G.py)>90)return; /* only alerted/nearby */
    g.fillStyle=e.type==='Z'?'#ff2bd6':'#ff5470';
    g.beginPath();g.arc(e.x*sx,e.y*sy,e.type==='Z'?3.4:2.2,0,7);g.fill();
  });
  G.allies.forEach(function(a){
    if(a.hp<=0)return;
    g.fillStyle='#2ee6a8';g.beginPath();g.arc(a.x*sx,a.y*sy,2.6,0,7);g.fill();
    g.strokeStyle='#fff';g.lineWidth=0.8;g.stroke();
  });
  LANDMARKS.forEach(function(L){
    g.fillStyle='rgba(255,233,168,.95)';
    g.beginPath();g.arc(L.x*sx,L.y*sy,1.9,0,7);g.fill();
  });
  g.fillStyle='#ffe16e';g.font='bold 10px sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.fillText('ش',mw-9,10);
  /* view cone + player arrow */
  g.save();g.translate(G.px*sx,G.py*sy);g.rotate(G.dir);
  g.fillStyle='rgba(99,221,234,.22)';g.beginPath();g.moveTo(0,0);
  g.arc(0,0,26,-0.6,0.6);g.closePath();g.fill();
  g.strokeStyle='#fff';g.lineWidth=1.6;g.fillStyle='#63ddea';g.beginPath();
  g.moveTo(8,0);g.lineTo(-5,-5);g.lineTo(-2,0);g.lineTo(-5,5);g.closePath();
  g.fill();g.stroke();g.restore();
}
/* ================= loop ================= */
function loop(now){
  if(!G)return;
  raf=requestAnimationFrame(loop);
  var dt=Math.min(0.1,(now-lastT)/1000||0.016);lastT=now;
  if(document.hidden||G.paused)return;
  G.fpsCount++;G.fpsTime+=dt;
  G.frameMs=G.frameMs*0.92+(dt*1000)*0.08;
  if(G.fpsTime>=0.6){G.fps=Math.round(G.fpsCount/G.fpsTime);G.fpsCount=0;G.fpsTime=0;
    var changed=false;
    if(G.frameMs>30){ /* struggling: drop resolution first, then effects tier */
      if(G.scaleMul>0.52){G.scaleMul=Math.max(0.52,G.scaleMul-0.09);changed=true}
      else if(G.qTier>0){G.qTier--;changed=true}
      G.qHold=0;
    }else if(G.frameMs<17.5){
      if(++G.qHold>=3){ /* sustained headroom before stepping back up */
        if(G.qTier<2){G.qTier++;changed=true}
        else if(G.scaleMul<1){G.scaleMul=Math.min(1,G.scaleMul+0.06);changed=true}
        G.qHold=0;
      }
    }else G.qHold=0;
    if(changed)resize();
    updateHud(); /* keeps stamina bar fresh */}
  if(G.slowmo>0){G.slowmo-=dt;dt*=0.34} /* cinematic slow-mo */
  if(!G.over)update(dt);
  if(G.camDir==null){G.camDir=G.dir;G.camPitch=G.pitch}
  var ck=1-Math.exp(-dt*22);
  G.camDir+=normAng(G.dir-G.camDir)*ck;
  G.camPitch+=(G.pitch-G.camPitch)*ck;
  renderFrame();
}
document.addEventListener('visibilitychange',function(){
  if(G)G.fireHeld=false;
});
/* ================= controls ================= */
function bindControls(){
  var joy=$('fpsJoy'),knob=$('fpsJoyKnob');
  function joyMove(t){
    var r=joy.getBoundingClientRect();
    var dx=(t.clientX-(r.left+r.width/2))/(r.width/2);
    var dy=(t.clientY-(r.top+r.height/2))/(r.height/2);
    var m=Math.sqrt(dx*dx+dy*dy);
    if(m>1){dx/=m;dy/=m}
    if(m<0.12){dx=0;dy=0} /* deadzone */
    G.joy.x=dx;G.joy.y=dy;
    knob.style.transform='translate(calc(-50% + '+dx*34+'px),calc(-50% + '+dy*34+'px))';
  }
  joy.addEventListener('touchstart',function(e){
    e.preventDefault();if(!G)return;
    var t=e.changedTouches[0];G.joy.id=t.identifier;joyMove(t);
  },{passive:false});
  joy.addEventListener('touchmove',function(e){
    e.preventDefault();if(!G)return;
    for(var i=0;i<e.changedTouches.length;i++)
      if(e.changedTouches[i].identifier===G.joy.id)joyMove(e.changedTouches[i]);
  },{passive:false});
  function joyEnd(e){
    if(!G)return;
    for(var i=0;i<e.changedTouches.length;i++)
      if(e.changedTouches[i].identifier===G.joy.id){
        G.joy.x=0;G.joy.y=0;G.joy.id=null;
        knob.style.transform='translate(-50%,-50%)';
      }
  }
  joy.addEventListener('touchend',joyEnd);joy.addEventListener('touchcancel',joyEnd);
  /* look drag on canvas */
  var lastLX=0,lastLY=0;
  canvas.addEventListener('touchstart',function(e){
    e.preventDefault();if(!G)return;
    var t=e.changedTouches[0];
    G.lookId=t.identifier;lastLX=t.clientX;lastLY=t.clientY;
  },{passive:false});
  canvas.addEventListener('touchmove',function(e){
    e.preventDefault();if(!G||G.paused)return;
    for(var i=0;i<e.changedTouches.length;i++){
      var t=e.changedTouches[i];
      if(t.identifier!==G.lookId)continue;
      var dxl=t.clientX-lastLX,dyl=t.clientY-lastLY;
      var swipe=Math.sqrt(dxl*dxl+dyl*dyl);
      var sens=(0.0036-(0.0036-0.0021*curW().adsZoom)*G.adsT)*cfg().sens
        *(G.stance===2?0.72:1)*(1+Math.min(0.55,swipe/90)); /* gentle accel on fast swipes */
      G.dir+=dxl*sens;
      G.pitch=clamp(G.pitch-dyl*sens*0.8,-0.55,0.55);
      lastLX=t.clientX;lastLY=t.clientY;
    }
  },{passive:false});
  function lookEnd(e){
    if(!G)return;
    for(var i=0;i<e.changedTouches.length;i++)
      if(e.changedTouches[i].identifier===G.lookId)G.lookId=null;
  }
  canvas.addEventListener('touchend',lookEnd);canvas.addEventListener('touchcancel',lookEnd);
  /* mouse look + fire (desktop/testing) */
  var mouseDown=false,mlx=0,mly=0;
  canvas.addEventListener('mousedown',function(e){
    if(!G||G.paused)return;mouseDown=true;mlx=e.clientX;mly=e.clientY;
  });
  window.addEventListener('mousemove',function(e){
    if(!mouseDown||!G||G.paused||!root.classList.contains('show'))return;
    var sens=(0.0036-(0.0036-0.0021*curW().adsZoom)*G.adsT)*cfg().sens*(G.stance===2?0.72:1);
    G.dir+=(e.clientX-mlx)*sens;
    G.pitch=clamp(G.pitch-(e.clientY-mly)*sens*0.8,-0.55,0.55);
    mlx=e.clientX;mly=e.clientY;
  });
  window.addEventListener('mouseup',function(){mouseDown=false});
  /* buttons */
  function hold(id,on,off){
    var b=$(id);
    b.addEventListener('touchstart',function(e){e.preventDefault();e.stopPropagation();if(G)on()},{passive:false});
    b.addEventListener('touchend',function(e){e.preventDefault();if(G&&off)off()},{passive:false});
    b.addEventListener('mousedown',function(e){e.preventDefault();if(G)on()});
    b.addEventListener('mouseup',function(){if(G&&off)off()});
  }
  hold('fpsFire',function(){G.fireHeld=true;shoot()},function(){G.fireHeld=false});
  hold('fpsAds',function(){G.ads=!G.ads;if(G.ads)G.run=false;sfx('swap',0,0.5);updateHud()});
  hold('fpsReload',function(){reload()});
  hold('fpsSwap',function(){swapWeapon()});
  hold('fpsCrouch',function(){setStance()});
  hold('fpsRun',function(){G.run=!G.run;if(G.run){G.crouch=false;G.stance=0;G.ads=false};updateHud()});
  hold('fpsJump',function(){jump()});
  hold('fpsGrenade',function(){throwGrenade()});
  hold('fpsMelee',function(){melee()});
  /* keyboard */
  window.addEventListener('keydown',function(e){
    if(!G||!root.classList.contains('show'))return;
    var k=e.key.toLowerCase();G.keys[k]=true;
    if(k==='shift')G.run=true;
    if(k==='control'||k==='c'){setStance()}
    if(k===' '){e.preventDefault();jump()}
    if(k==='r')reload();
    if(k==='q')swapWeapon();
    if(k==='f'){G.fireHeld=true;shoot()}
    if(k==='g')throwGrenade();
    if(k==='v')melee();
    if(k==='1'||k==='2'){if(G.wi!==+k-1)swapWeapon()}
    if(k==='escape')pauseGame(true);
  });
  window.addEventListener('keyup',function(e){
    if(!G)return;
    var k=e.key.toLowerCase();G.keys[k]=false;
    if(k==='shift')G.run=false;
    if(k==='x'){G.stance=0;G.crouch=false;updateHud()}
    if(k==='f')G.fireHeld=false;
  });
}
/* Android back: close FPS first */
window.__fpsBack=function(){
  if(!root||!root.classList.contains('show'))return false;
  if(G&&!G.paused&&!G.over){pauseGame(true);return true}
  closeFps();return true;
};
/* test hooks */
window.__fps={
  open:openMenu,start:startWorld,shoot:shoot,reload:reload,swap:swapWeapon,
  grenade:throwGrenade,melee:melee,airstrike:useAirstrike,stance:setStance,
  jump:jump,renderMenu:renderMenu,damageEnemy:damageEnemy,
  state:function(){return G},resize:resize,applyHand:applyHand,cfg:cfg,
  close:closeFps,save:fpsSave,glReset:function(){glTried=false;glOk=false;gl=null;glStatic=null;glTexCache={};glDynBuf=null;glSkyCache=null;if(glCanvas)glCanvas.style.display=''},gl:function(){return {ok:glOk,tried:glTried,staticMats:glStatic?Object.keys(glStatic).length:0}},
  engine:function(){return {draws:glStats.draws,tris:Math.round(glStats.tris),culled:glStats.culled,chunks:glStatic?Object.keys(glStatic).length:0,aniso:glMaxAniso,scale:G?G.scaleMul:1,fps:G?G.fps:0}}
};
function init(){
  try{addEntryButton()}catch(e){}
  /* retry: bottom bar may render after us */
  var tries=0,iv=setInterval(function(){
    addEntryButton();
    if($('fpsBtn')||++tries>20)clearInterval(iv);
  },400);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
else init();
})();
