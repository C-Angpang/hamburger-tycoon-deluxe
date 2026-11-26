'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const Engine=require('../js/engine.js');
function appHarness(mode='realtime'){
  const elements=new Map();
  function element(id){
    if(elements.has(id))return elements.get(id);
    const el={id,innerHTML:'',textContent:'',value:'1',open:false,disabled:false,hidden:false,listeners:{},attributes:{},
      classList:{add(){},remove(){}},addEventListener(type,fn){this.listeners[type]=fn;},
      showModal(){this.open=true;},close(){this.open=false;},
      setAttribute(name,value){this.attributes[name]=value;},getAttribute(name){return this.attributes[name]??null;},
      querySelector(){return null;},focus(){},setPointerCapture(){},hasPointerCapture(){return false;},releasePointerCapture(){},
      getScreenCTM(){return {inverse(){return {};}};}};
    elements.set(id,el); return el;
  }
  let currentGame,frame;
  class ObservableGame extends Engine.Game { constructor(options){super({...options,ai:false});currentGame=this;} }
  const document={activeElement:null,getElementById:element,querySelectorAll(){return [];},querySelector(){return [...elements.values()].find(e=>e.open)||null;},addEventListener(){}};
  const context={document,window:{BurgerGame:{...Engine,Game:ObservableGame},BurgerRecipe:require('../js/recipe-controls.js'),BurgerFlags:require('../js/flags.js'),addEventListener(){}},performance:{now:()=>0},requestAnimationFrame(fn){frame=fn;},DOMPoint:class{constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8'),context);
  element('difficulty').value='normal';element('game-mode').value=mode;element('start-button').listeners.click();
  return {element,get game(){return currentGame;},frame(time){frame(time);}};
}
test('drag release remains usable when production adds a unit between paints',()=>{
  const h=appHarness(),g=h.game;g.resources[1]=[1,1,1];h.frame(9950);
  const board=h.element('board');
  const event=(x,y)=>({button:0,clientX:x,clientY:y,pointerId:1,shiftKey:false,target:{closest(){return null;}},preventDefault(){}});
  board.listeners.pointerdown(event(0,240));board.listeners.pointermove(event(300,400));g.produceUnit(1,[1,1,1]);h.frame(10005);
  assert.equal(g.units.length,3);
  assert.doesNotThrow(()=>board.listeners.pointerup(event(300,400)));
  assert.equal(h.element('selected-count').textContent,'1기');
  board.listeners.pointerdown(event(0,240));board.listeners.pointerup(event(0,240));
  assert.equal(h.element('selected-count').textContent,'0기');
});

function groupMarkup(h,kind,id){
  const key=kind==='unit'?'data-unit':'data-tile';
  const found=h.element('board').innerHTML.match(new RegExp('<g[^>]*'+key+'="'+id+'"[^>]*>([\\s\\S]*?)</g>'));
  assert.ok(found,`${kind} ${id} must be visible`);return found[0];
}
function attributes(markup,tag){
  const found=markup.match(new RegExp('<'+tag+'\\b[^>]*>'));assert.ok(found,tag+' must be rendered');
  return Object.fromEntries([...found[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],Number.isNaN(Number(m[2]))?m[2]:Number(m[2])]));
}
function pointerEvent(x,y){return {button:0,clientX:x,clientY:y,pointerId:1,shiftKey:false,target:{closest(){return null;}},preventDefault(){}};}
function dragBox(h,x0,y0,x1,y1){const board=h.element('board');board.listeners.pointerdown(pointerEvent(x0,y0));board.listeners.pointermove(pointerEvent(x1,y1));board.listeners.pointerup(pointerEvent(x1,y1));}
test('adjacent tiles have visible connecting roads without changing the map graph',()=>{
  const h=appHarness(),g=h.game;
  const edges=[...h.element('board').innerHTML.matchAll(/data-road="(\d+)-(\d+)"/g)].map(m=>[Number(m[1]),Number(m[2])]);
  assert.ok(edges.length>0,'connecting roads must be rendered');
  assert.equal(new Set(edges.map(pair=>pair.join('-'))).size,edges.length);
  for(const [a,b] of edges)assert.ok(g.neighbors(a).includes(b));
  assert.equal(edges.length,g.tiles.reduce((n,t)=>n+g.neighbors(t.id).length,0)/2);
});
test('a moving flag is on the road between its tiles while its logical tile remains the source',()=>{
  const h=appHarness(),u=h.game.units[0];h.game.command([u.id],15);h.frame(2500);
  const pole=attributes(groupMarkup(h,'unit',u.id),'line');
  assert.ok(Math.abs(pole.x2-161)<.01,'halfway flag must be centered on the A-B road');
  assert.ok(Math.abs(pole.y2-391)<.01,'flag pole must touch its road');
  assert.equal(u.tile,14);assert.deepEqual(u.path,[15]);
});
test('same-edge moving units keep separate flags within the road corridor',()=>{
  const h=appHarness(),g=h.game;const a=g.units[0],b=g.spawnUnit(0,14,[1,1,1]),c=g.spawnUnit(0,14,[1,1,1]);
  g.command([a.id,b.id,c.id],15);h.frame(2500);
  const poles=[a,b,c].map(u=>attributes(groupMarkup(h,'unit',u.id),'line'));
  for(const p of poles){assert.ok(p.x2>137&&p.x2<185);assert.ok(Math.abs(p.y2-391)<=23);}
  assert.equal(new Set(poles.map(p=>`${p.x2},${p.y2}`)).size,3);
});
test('dragging the source tile does not select a flag visibly moving on its road',()=>{
  const h=appHarness(),u=h.game.units[0];h.game.command([u.id],15);h.frame(2500);
  const tile=attributes(groupMarkup(h,'tile',14),'rect'),cx=tile.x+tile.width/2,cy=tile.y+tile.height/2;
  dragBox(h,cx-15,cy-15,cx+15,cy+15);assert.equal(h.element('selected-count').textContent,'0기');
});
test('a moving flag can be selected directly by dragging its visible road position',()=>{
  const h=appHarness(),u=h.game.units[0];h.game.command([u.id],15);h.frame(2500);
  const body=attributes(groupMarkup(h,'unit',u.id),'rect');
  dragBox(h,body.x-2,body.y-2,body.x+body.width+2,body.y+body.height+2);
  assert.equal(h.element('selected-count').textContent,'1기');
});
test('opposite-direction moving flags stay visually separated when passing on one road',()=>{
  const h=appHarness(),g=h.game,a=g.units[0];g.units=g.units.filter(u=>u.side===0);
  const b=g.spawnUnit(1,15,[1,1,1]);g.command([a.id],15);g.command([b.id],14);h.frame(2500);
  const pa=attributes(groupMarkup(h,'unit',a.id),'rect'),pb=attributes(groupMarkup(h,'unit',b.id),'rect');
  const separated=pa.x+pa.width<=pb.x||pb.x+pb.width<=pa.x||pa.y+pa.height<=pb.y||pb.y+pb.height<=pa.y;
  assert.ok(separated,'opposite traffic must keep individually selectable, nonoverlapping flags');
  assert.equal(a.tile,14);assert.equal(b.tile,15);assert.equal(a.hp,60);assert.equal(b.hp,60);
});

test('turn UI freezes planning time and presents an enabled end-turn button',()=>{
 const h=appHarness('turn');assert.equal(h.game.mode,'turn');h.frame(60000);assert.equal(h.game.time,0);assert.equal(h.element('end-turn-button').hidden,false);assert.equal(h.element('end-turn-button').disabled,false);
});
test('end-turn UI hands control to AI then automatically returns to the player',()=>{
 const h=appHarness('turn');assert.equal(typeof h.element('end-turn-button').listeners.click,'function');h.element('end-turn-button').listeners.click();assert.equal(h.game.activeSide,1);assert.equal(h.element('end-turn-button').disabled,true);
 h.frame(500);assert.equal(h.game.activeSide,0);assert.equal(h.game.turnNumber,3);assert.equal(h.element('end-turn-button').disabled,false);h.frame(60000);assert.equal(h.game.turnNumber,3);
});
test('turn mode keeps planned units on their tile until end-turn resolves movement',()=>{
 const h=appHarness('turn');assert.equal(h.game.mode,'turn');const u=h.game.units[0];const before=attributes(groupMarkup(h,'unit',u.id),'rect');h.game.command([u.id],16);h.frame(2500);const after=attributes(groupMarkup(h,'unit',u.id),'rect');assert.equal(after.x,before.x);assert.equal(after.y,before.y);assert.equal(u.tile,14);
});
test('realtime UI keeps the turn button hidden and still advances with wall time',()=>{
 const h=appHarness();assert.equal(h.element('end-turn-button').hidden,true);h.frame(1000);assert.equal(h.game.time,1);
});

test('turn tile guidance explains next-own-turn capture for bases and neutral destinations',()=>{
 const h=appHarness('turn');assert.match(h.element('tile-info').innerHTML,/다음 자기 턴 시작/);
 h.element('board').listeners.keydown({key:'Enter',preventDefault(){},target:{closest(selector){return selector==='[data-tile]'?{dataset:{tile:'15'}}:null;}}});
 assert.match(h.element('tile-info').innerHTML,/다음 자기 턴 시작/);
});
test('victory help shows half-second exception only for realtime mode',()=>{
 const turn=appHarness('turn');assert.match(turn.element('help-result-rules').textContent,/턴 시작/);assert.doesNotMatch(turn.element('help-result-rules').textContent,/0\.5/);
 const realtime=appHarness();assert.match(realtime.element('help-result-rules').textContent,/0\.5/);
});


test('all three comparison modes are selectable in the entry HTML',()=>{const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');for(const mode of ['realtime','turn','hq-turn'])assert.ok(html.includes('value="'+mode+'"'));});
test('HQ UI offers a production action independent of tile selection and hides factory actions',()=>{const h=appHarness('hq-turn');assert.equal(h.game.mode,'hq-turn');assert.equal(h.element('hq-production-panel').hidden,false);assert.equal(h.element('produce-button').disabled,false);assert.equal(h.element('build-button').hidden,true);assert.match(h.element('production-count').textContent,/0.*3/);assert.equal(h.element('end-turn-button').hidden,false);});
test('HQ production dialog immediately produces exactly one selected movable unit and shows its cost',()=>{const h=appHarness('hq-turn');h.element('produce-button').listeners.click();assert.equal(h.element('factory-dialog').open,true);assert.equal(h.element('confirm-factory').textContent,'생산 완료 · 1기');assert.match(h.element('factory-timing-note').textContent,/즉시/);h.element('confirm-factory').listeners.click();assert.equal(h.game.units.filter(u=>u.side===0).length,2);assert.equal(h.element('factory-dialog').open,false);assert.deepEqual(h.game.resources[0],[0,0,0]);assert.match(h.element('unit-info').innerHTML,/아군 #3/);assert.match(h.element('unit-info').innerHTML,/남은 이동력/);assert.match(h.element('production-count').textContent,/1.*3/);});
test('HQ production UI disables a fourth production and reenables on the next own turn',()=>{const h=appHarness('hq-turn');h.game.resources[0]=[9,9,9];for(let i=0;i<3;i++){h.element('produce-button').listeners.click();h.element('confirm-factory').listeners.click();}assert.equal(h.element('produce-button').disabled,true);assert.match(h.element('production-count').textContent,/3.*3/);h.element('end-turn-button').listeners.click();h.frame(500);assert.equal(h.element('produce-button').disabled,false);assert.match(h.element('production-count').textContent,/0.*3/);});
test('HQ right-click moves immediately and displays the reduced remaining budget on info and flag',()=>{const h=appHarness('hq-turn'),u=h.game.units[0];h.element('board').listeners.contextmenu({clientX:200,clientY:380,preventDefault(){},target:{closest(){return null;}}});assert.equal(u.tile,15);assert.equal(u.moveRemaining,1);assert.match(h.element('unit-info').innerHTML,/남은 이동력.*1 [/] 2/s);assert.match(groupMarkup(h,'unit',u.id),/남은 이동력 1[/]2/);assert.doesNotMatch(h.element('toast').textContent,/예약/);assert.equal(h.game.turnNumber,1);});
test('HQ help and start descriptions explain manual capped production without old bonus copy',()=>{const h=appHarness('hq-turn');h.element('game-mode').listeners.change();assert.match(h.element('mode-description').textContent,/본진/);assert.match(h.element('help-turn-rules').textContent,/즉시/);assert.match(h.element('help-production-description').textContent,/3기/);assert.doesNotMatch(h.element('help-result-rules').textContent,/붉은 공장/);assert.doesNotMatch(h.element('mode-description').textContent,/보너스/);});
test('factory comparison modes keep HQ production controls hidden and have no bonus help',()=>{for(const mode of ['turn']){const h=appHarness(mode);h.element('game-mode').listeners.change();assert.equal(h.element('hq-production-panel').hidden,true);assert.doesNotMatch(h.element('mode-description').textContent,/보너스/);assert.doesNotMatch(h.element('help-turn-rules').textContent,/보너스/);}});


test('HQ renders home forts as separate fixed icons and shows 10/200 tile stats',()=>{
 const h=appHarness('hq-turn');assert.equal(h.game.forts.length,2);assert.equal([...h.element('board').innerHTML.matchAll(/data-fort=/g)].length,2);assert.match(h.element('tile-info').innerHTML,/요새/);assert.match(h.element('tile-info').innerHTML,/200 [/] 200/);assert.match(h.element('tile-info').innerHTML,/공격력 10/);assert.equal([...h.element('board').innerHTML.matchAll(/data-unit=/g)].length,h.game.units.length);
});
test('captured resource tile displays one 10/200 fort independently of mobile flags',()=>{
 const h=appHarness('hq-turn'),g=h.game;g.command([g.units[0].id],15);g.endTurn(0);g.endTurn(1);h.frame(1000);const f=g.forts.find(f=>f.tile===15);assert.ok(f);assert.ok(h.element('board').innerHTML.includes('data-fort="'+f.id+'"'));assert.equal([...h.element('board').innerHTML.matchAll(/data-unit=/g)].length,g.units.length);
 h.element('board').listeners.keydown({key:'Enter',preventDefault(){},target:{closest(selector){return selector==='[data-tile]'?{dataset:{tile:'15'}}:null;}}});assert.match(h.element('tile-info').innerHTML,/200 [/] 200/);assert.match(h.element('unit-info').innerHTML,/아군 #1/);
});
test('HQ unit detail exposes remaining attacks and battle stays visible after its two attacks',()=>{
 const h=appHarness('hq-turn'),g=h.game,u=g.units[0];assert.match(h.element('unit-info').innerHTML,/남은 공격.*2 [/] 2/s);g.units=[u];const enemy=g.spawnUnit(1,15,[0,0,100]);g.command([u.id],16);h.frame(1000);assert.equal(u.hp,60);assert.equal(enemy.hp,3986);assert.match(h.element('unit-info').innerHTML,/남은 공격.*0 [/] 2/s);assert.match(groupMarkup(h,'tile',15),/교전 중/);assert.equal(u.tile,15);
});
test('HQ help explains active-side attacks, fresh reinforcement and fixed fort rebuilding rules',()=>{
 const h=appHarness('hq-turn');assert.match(h.element('help-turn-rules').textContent,/현재.*진영/);assert.match(h.element('help-turn-rules').textContent,/2회/);assert.match(h.element('help-turn-rules').textContent,/증원/);assert.match(h.element('help-turn-rules').textContent,/요새/);assert.doesNotMatch(h.element('help-turn-rules').textContent,/공격 교환/);
});
test('factory modes show no fort icons and retain original complete exchange battles',()=>{
 for(const mode of ['turn']){const h=appHarness(mode);assert.doesNotMatch(h.element('board').innerHTML,/data-fort=/);assert.doesNotMatch(h.element('unit-info').innerHTML,/남은 공격/);}
});


test('realtime offers unlimited HQ production and no factory actions after its first income',()=>{const h=appHarness();assert.equal(h.element('hq-production-panel').hidden,false);assert.equal(h.element('produce-button').disabled,true);h.frame(10000);assert.equal(h.element('produce-button').disabled,false);assert.match(h.element('production-count').textContent,/제한 없음/);assert.equal(h.element('build-button').hidden,true);h.element('produce-button').listeners.click();assert.match(h.element('factory-timing-note').textContent,/즉시/);});
test('recipe window shows stock and +5 clamps at stock while external +/- can reach zero',()=>{const h=appHarness('hq-turn');h.game.resources[0]=[9,9,4];h.element('produce-button').listeners.click();assert.match(h.element('recipe-stock-2').textContent,/4/);h.element('recipe-add5-2').listeners.click();assert.equal(h.element('recipe-2').value,'4');assert.equal(h.element('recipe-up-2').disabled,true);h.element('recipe-down-2').listeners.click();assert.equal(h.element('recipe-2').value,'3');for(let i=0;i<9;i++)h.element('recipe-down-2').listeners.click();assert.equal(h.element('recipe-2').value,'0');h.element('recipe-0').value='99';h.element('recipe-0').listeners.input();assert.equal(h.element('recipe-0').value,'9');});
test('only one stocked resource disables production',()=>{const h=appHarness('hq-turn');h.game.resources[0]=[9,0,0];h.frame(1000);assert.equal(h.element('produce-button').disabled,true);});
test('production window no longer has presets and has external vertical adjustment buttons',()=>{const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');assert.doesNotMatch(html,/data-preset/);for(let i=0;i<3;i++){assert.ok(html.indexOf('id="recipe-up-'+i+'"')<html.indexOf('id="recipe-'+i+'"'));assert.ok(html.indexOf('id="recipe-down-'+i+'"')>html.indexOf('id="recipe-'+i+'"'));assert.ok(html.includes('id="recipe-add5-'+i+'"'));}});
test('rendered flags use four distinct shapes and increasing bounding sizes',()=>{const h=appHarness('hq-turn'),g=h.game;g.units=[];for(const r of [[1,1,1],[2,1,1],[7,1,1],[14,1,1]])g.spawnUnit(0,14,r);h.frame(1000);const shapes=['triangle','square','pentagon','star'];g.units.forEach((u,i)=>{const markup=groupMarkup(h,'unit',u.id);assert.ok(markup.includes('data-shape="'+shapes[i]+'"'));assert.equal(attributes(markup,'rect').width,[18,23,28,34][i]);assert.match(markup,/clip-path/);});});

test('large and small opposite-direction flags remain separately selectable',()=>{const h=appHarness(),g=h.game;g.units=[];const a=g.spawnUnit(0,14,[14,1,1]),b=g.spawnUnit(1,15,[1,1,1]);g.command([a.id],15);g.command([b.id],14);h.frame(1250);const pa=attributes(groupMarkup(h,'unit',a.id),'rect'),pb=attributes(groupMarkup(h,'unit',b.id),'rect');assert.ok(pa.x+pa.width<=pb.x||pb.x+pb.width<=pa.x||pa.y+pa.height<=pb.y||pb.y+pb.height<=pa.y);});

test('realtime guidance mentions HQ production and current growing base income without factory advice',()=>{const h=appHarness(),g=h.game;g.time=240;g._ticks=4800;h.element('board').listeners.keydown({key:'Enter',preventDefault(){},target:{closest(selector){return selector==='[data-tile]'?{dataset:{tile:'14'}}:null;}}});assert.match(h.element('tile-info').innerHTML,/3 [/] 3 [/] 3/);assert.doesNotMatch(h.element('help-result-rules').textContent,/붉은 공장/);g.tiles[15].owner=0;h.element('board').listeners.keydown({key:'Enter',preventDefault(){},target:{closest(selector){return selector==='[data-tile]'?{dataset:{tile:'15'}}:null;}}});assert.doesNotMatch(h.element('tile-info').innerHTML,/공장을 건설/);assert.match(h.element('tile-info').innerHTML,/본진/);});

test('four large moving flags have disjoint hit boxes on horizontal and diagonal roads',()=>{for(const target of [15,7]){const h=appHarness(),g=h.game;g.units=[];const units=Array.from({length:4},()=>g.spawnUnit(0,14,[14,1,1]));g.command(units.map(u=>u.id),target);h.frame(1250);const boxes=units.map(u=>attributes(groupMarkup(h,'unit',u.id),'rect'));for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,'road '+target+' flags '+i+'/'+j+' overlap');}}});

test('friendly travel flag now uses the normal crossing time',()=>{const h=appHarness(),g=h.game,u=g.units[0];g.tiles[15].owner=0;g.command([u.id],15);h.frame(2500);const pole=attributes(groupMarkup(h,'unit',u.id),'line');assert.ok(Math.abs(pole.x2-161)<.01);assert.equal(u.tile,14);h.frame(5000);assert.equal(u.tile,15);});

test('two stocked ingredients open production with a visible zero third and can produce',()=>{const h=appHarness('hq-turn');h.game.resources[0]=[3,3,0];h.frame(1000);assert.equal(h.element('produce-button').disabled,false);h.element('produce-button').listeners.click();assert.equal(h.element('recipe-2').value,'0');assert.equal(h.element('confirm-factory').disabled,false);h.element('confirm-factory').listeners.click();assert.deepEqual(Array.from(h.game.units.find(u=>u.id===3).recipe),[1,1,0]);});
test('decreasing a material to zero is allowed but a one-kind recipe cannot be confirmed',()=>{const h=appHarness('hq-turn');h.element('produce-button').listeners.click();h.element('recipe-down-2').listeners.click();assert.equal(h.element('recipe-2').value,'0');assert.equal(h.element('confirm-factory').disabled,false);h.element('recipe-down-1').listeners.click();assert.equal(h.element('confirm-factory').disabled,true);h.element('recipe-add5-1').listeners.click();assert.equal(h.element('confirm-factory').disabled,false);});
test('UI preview uses bread quantity bonus and strict one-third tank threshold',()=>{const h=appHarness('hq-turn');h.game.resources[0]=[6,60,10];h.element('produce-button').listeners.click();h.element('recipe-0').value='6';h.element('recipe-1').value='60';h.element('recipe-2').value='0';h.element('recipe-0').listeners.input();assert.match(h.element('recipe-preview').innerHTML,/이동력<b>3/);h.element('recipe-0').value='2';h.element('recipe-1').value='2';h.element('recipe-2').value='3';h.element('recipe-0').listeners.input();assert.match(h.element('recipe-preview').innerHTML,/탱커/);});

test('an open recipe dialog stays within changing stock and allows restoring a second ingredient',()=>{const h=appHarness('hq-turn'),g=h.game;g.resources[0]=[3,3,0];h.element('produce-button').listeners.click();h.element('recipe-0').value='3';h.element('recipe-0').listeners.input();g.resources[0]=[1,3,2];h.frame(1000);assert.equal(h.element('recipe-0').value,'1');assert.equal(h.element('recipe-2').value,'0');assert.equal(h.element('confirm-factory').disabled,false);g.resources[0]=[0,3,0];h.frame(2000);assert.equal(h.element('recipe-0').value,'0');assert.equal(h.element('confirm-factory').disabled,true);g.resources[0]=[2,3,0];h.frame(3000);h.element('recipe-up-0').listeners.click();assert.equal(h.element('recipe-0').value,'1');assert.equal(h.element('confirm-factory').disabled,false);});
