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
  const context={document,window:{BurgerGame:{...Engine,Game:ObservableGame},addEventListener(){}},performance:{now:()=>0},requestAnimationFrame(fn){frame=fn;},DOMPoint:class{constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8'),context);
  element('difficulty').value='normal';element('game-mode').value=mode;element('start-button').listeners.click();
  return {element,get game(){return currentGame;},frame(time){frame(time);}};
}
test('drag release remains usable when production adds a unit between paints',()=>{
  const h=appHarness(),g=h.game;g.tiles[15].owner=0;g.resources[0]=[1,1,1];g.buildFactory(0,15,[1,1,1]);h.frame(9950);
  const board=h.element('board');
  const event=(x,y)=>({button:0,clientX:x,clientY:y,pointerId:1,shiftKey:false,target:{closest(){return null;}},preventDefault(){}});
  board.listeners.pointerdown(event(0,240));board.listeners.pointermove(event(300,400));h.frame(10005);
  assert.equal(g.units.length,3);
  assert.doesNotThrow(()=>board.listeners.pointerup(event(300,400)));
  assert.equal(h.element('selected-count').textContent,'1기');
  board.listeners.pointerdown(event(0,240));board.listeners.pointerup(event(0,240));
  assert.equal(h.element('selected-count').textContent,'0기');
});

function groupMarkup(h,kind,id){
  const key=kind==='unit'?'data-unit':'data-tile';
  const found=h.element('board').innerHTML.match(new RegExp('<g[^>]*'+key+'="'+id+'"[^>]*>([\\s\\S]*?)</g>'));
  assert.ok(found,`${kind} ${id} must be visible`);return found[1];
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
  assert.equal(a.tile,14);assert.equal(b.tile,15);assert.equal(a.hp,10);assert.equal(b.hp,10);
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
