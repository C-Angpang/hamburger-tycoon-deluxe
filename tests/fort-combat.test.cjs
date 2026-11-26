'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Game}=require('../js/engine.js');require('../js/ai.js');
const game=()=>new Game({mode:'hq-turn',ai:false,rng:()=>.999});
function fortAt(g,side,id){g.tiles[id].owner=side;return g._createFort(side,id);}
function round(g){g.endTurn(0);if(!g.result)g.endTurn(1);}

test('HQ begins with two independent immobile 5/100 home forts without production costs',()=>{
 const g=game();assert.equal(g.forts.length,2);assert.equal(g.units.length,2);assert.deepEqual(g.resources,[[1,1,1],[0,0,0]]);
 for(const f of g.forts){assert.equal(f.attack,5);assert.equal(f.hp,100);assert.equal(f.maxHp,100);assert.equal(f.moveRemaining,0);assert.equal(f.speed,0);assert.ok(g.at(f.tile).includes(f));assert.equal(g.command([f.id],15),0);}
});
test('neither comparison factory mode has forts',()=>{for(const mode of ['turn','realtime']){const g=new Game({mode,ai:false});assert.deepEqual(g.forts,[]);}});
test('capture auto-creates one 5/20 fort and remaining friendly never creates a second',()=>{
 const g=game(),u=g.units[0];g.command([u.id],15);assert.equal(g.forts.length,2);round(g);
 const f=g.forts.find(f=>f.tile===15);assert.ok(f);assert.equal(f.side,0);assert.equal(f.hp,20);assert.equal(f.attack,5);assert.equal(g._createFort(0,15),null);round(g);assert.equal(g.forts.filter(f=>f.tile===15).length,1);
});
test('destroyed fort stays destroyed for its owner and a new fort appears only after capture',()=>{
 const g=game();g.units=[];const f=fortAt(g,1,15),u=g.spawnUnit(0,14,[0,10,0]);g.command([u.id],15);
 assert.ok(!g.forts.includes(f));assert.equal(g.tiles[15].owner,1);assert.equal(g._createFort(1,15),null);
 g.endTurn(0);assert.ok(!g.forts.some(f=>f.tile===15));g.endTurn(1);
 const replacement=g.forts.find(f=>f.tile===15);assert.ok(replacement);assert.equal(replacement.side,0);assert.equal(replacement.hp,20);assert.notEqual(replacement.id,f.id);
});
test('ownership can change again and provide the retaking faction one fresh fort',()=>{
 const g=game();g.units=[];const f=fortAt(g,1,15),u=g.spawnUnit(0,14,[0,10,0]);g.command([u.id],15);round(g);const first=g.forts.find(f=>f.tile===15);
 g.units=[];g.endTurn(0);const enemy=g.spawnUnit(1,16,[0,10,0]);g.command([enemy.id],15);g.endTurn(1);g.endTurn(0);
 const retaken=g.forts.find(f=>f.tile===15);assert.ok(retaken);assert.equal(retaken.side,1);assert.equal(retaken.hp,20);assert.notEqual(retaken.id,first.id);assert.notEqual(retaken.id,f.id);
});
test('arriving army attacks twice with no defender retaliation and persistent combat',()=>{
 const g=game();g.units=[];const a=g.spawnUnit(0,14,[0,0,10]),b=g.spawnUnit(1,15,[0,0,10]);g.command([a.id],16);
 assert.equal(a.tile,15);assert.equal(a.hp,60);assert.equal(b.hp,40);assert.equal(a.attackRemaining,0);assert.equal(b.attackRemaining,2);assert.ok(g.tiles[15].battle);assert.equal(g.command([a.id],14),0);
});
test('only the side beginning its turn attacks and does not receive a counterattack',()=>{
 const g=game();g.units=[];const a=g.spawnUnit(0,14,[0,0,10]),b=g.spawnUnit(1,15,[0,0,10]);g.command([a.id],15);
 g.endTurn(0);assert.equal(a.hp,40);assert.equal(b.hp,40);assert.equal(b.attackRemaining,0);assert.equal(a.attackRemaining,0);
 g.endTurn(1);assert.equal(a.hp,40);assert.equal(b.hp,20);assert.equal(a.attackRemaining,0);assert.ok(g.tiles[15].battle);
});
test('reinforcements attack only for themselves without refreshing existing army or defenders',()=>{
 const g=game();g.units=[];const a=g.spawnUnit(0,14,[0,0,10]),b=g.spawnUnit(1,15,[0,0,100]),c=g.spawnUnit(0,14,[0,0,10]);
 g.command([a.id],15);assert.equal(b.hp,580);g.command([c.id],15);assert.equal(b.hp,560);assert.equal(a.attackRemaining,0);assert.equal(c.attackRemaining,0);assert.equal(a.hp,60);assert.equal(c.hp,60);assert.equal(b.attackRemaining,2);
 const d=g.spawnUnit(0,7,[1,1,1]);g.command([d.id],0);assert.equal(b.hp,560);
});
test('one units two attacks are shared across multiple battles in one turn',()=>{
 const g=game();g.units=[];const a=g.spawnUnit(0,14,[3,1,0]);for(const tile of [15,16,17])g.spawnUnit(1,tile,[1,0,0]);
 g.command([a.id],17);assert.equal(a.tile,17);assert.equal(a.attackRemaining,0);assert.equal(a.moveRemaining,1);assert.equal(g.at(17).filter(u=>u.side===1).length,1);assert.equal(g.command([a.id],18),0);
});
test('fort attacks only on its own turn, is damaged independently, and can hold a line',()=>{
 const g=game();g.units=[];const f=fortAt(g,1,15),a=g.spawnUnit(0,14,[1,0,2]);g.command([a.id],16);
 assert.equal(f.hp,14);assert.equal(a.hp,14);assert.equal(a.tile,15);g.endTurn(0);assert.equal(a.hp,4);assert.equal(f.hp,14);assert.equal(f.attackRemaining,0);
 g.endTurn(1);assert.equal(f.hp,8);assert.equal(a.hp,4);g.endTurn(0);assert.ok(!g.units.includes(a));assert.equal(f.hp,8);
});
test('defending units and fort each get their own two attacks on their turn',()=>{
 const g=game();g.units=[];const f=fortAt(g,1,15),guard=g.spawnUnit(1,15,[0,0,10]),a=g.spawnUnit(0,14,[0,0,20]);g.command([a.id],15);
 assert.equal(a.hp,120);g.endTurn(0);assert.equal(a.hp,90);assert.equal(f.attackRemaining,0);assert.equal(guard.attackRemaining,0);
});
test('fort blocks capture and resource production while both armies remain',()=>{
 const g=game();g.units=[];const f=fortAt(g,1,15),a=g.spawnUnit(0,14,[1,0,0]);a.hp=a.maxHp=100;g.command([a.id],15);round(g);
 assert.equal(g.tiles[15].owner,1);assert.ok(f.hp>0);assert.equal(g.getIncome(1)[1],1);assert.equal(g.tiles[15].capture,null);
});
test('start-of-turn victory in a battle does not retroactively grant capture time for that contested interval',()=>{
 const g=game();g.units=[];const a=g.spawnUnit(0,14,[0,0,10]),b=g.spawnUnit(1,15,[0,0,5]);g.command([a.id],15);assert.equal(b.hp,10);round(g);
 assert.ok(!g.units.includes(b));assert.equal(g.tiles[15].owner,null);round(g);assert.equal(g.tiles[15].owner,0);
});
test('two attack rounds retain tank priority and discard overkill instead of spilling damage',()=>{
 const g=game();g.units=[];const a=g.spawnUnit(0,14,[0,10,0]),regular=g.spawnUnit(1,15,[1,0,0]),tank=g.spawnUnit(1,15,[0,0,1]),last=g.spawnUnit(1,15,[2,0,0]);g.command([a.id],15);
 assert.ok(!g.units.includes(tank));assert.ok(!g.units.includes(regular));assert.equal(last.hp,4);assert.equal(a.attackRemaining,0);
});
test('simultaneous arrivals get two attacks each and surviving opponents keep the tile blocked',()=>{
 const g=game();g.units=[];const a=g.spawnUnit(0,14,[0,0,10]),b=g.spawnUnit(0,14,[0,0,10]),enemy=g.spawnUnit(1,15,[0,0,100]);g.command([a.id,b.id],16);
 assert.equal(enemy.hp,560);assert.equal(a.hp,60);assert.equal(b.hp,60);assert.equal(a.tile,15);assert.equal(b.tile,15);assert.ok(g.tiles[15].battle);
});
test('inactive newly spawned units and forts never attack from commands on the other side',()=>{
 const g=game();g.units=[];const f=fortAt(g,1,15),a=g.spawnUnit(0,14,[1,0,2]),b=g.spawnUnit(1,15,[0,0,10]);assert.equal(g.command([b.id],14),0);g.command([a.id],15);assert.equal(a.hp,14);assert.equal(f.hp,20);assert.equal(b.hp,54);
});


test('mixed-speed same-command armies resume together after reinforcement clears their battle',()=>{
 const g=game();g.units=[];const fast=g.spawnUnit(0,14,[3,1,0]),slow=g.spawnUnit(0,14,[1,1,0]);g.spawnUnit(1,15,[1,0,2]);const guard=g.spawnUnit(1,16,[1,0,2]);
 g.command([fast.id,slow.id],16);assert.equal(fast.tile,16);assert.equal(slow.tile,16);assert.equal(fast.attackRemaining,0);assert.equal(slow.attackRemaining,0);assert.equal(guard.hp,10);assert.ok(fast.arrival<slow.arrival);
 g.endTurn(0);assert.equal(fast.hp,2);assert.equal(slow.hp,4);assert.ok(g.units.includes(fast));assert.ok(g.units.includes(slow));
});
test('waiting for a slow reinforcement does not consume the fast units remaining tile budget',()=>{
 const g=game();g.units=[];const fast=g.spawnUnit(0,14,[3,1,0]),slow=g.spawnUnit(0,14,[0,1,0]);g.spawnUnit(1,15,[1,0,2]);g.command([fast.id,slow.id],18);
 assert.equal(fast.tile,18);assert.equal(fast.moveRemaining,0);assert.equal(fast.path.length,0);assert.equal(fast.attackRemaining,0);assert.equal(slow.tile,15);assert.equal(slow.moveRemaining,0);assert.equal(g.time,0);
});


test('home fort must be destroyed before HQ capture and victory can occur',()=>{
 const g=game();g.units=[];const fort=g.forts.find(f=>f.tile===20),u=g.spawnUnit(0,19,[0,0,10]);g.command([u.id],20);
 assert.equal(fort.hp,80);assert.equal(u.hp,60);assert.equal(g.result,null);assert.equal(g.tiles[20].owner,1);
 for(let i=0;i<4;i++){round(g);assert.equal(g.result,null);}
 assert.ok(!g.forts.includes(fort));assert.equal(u.hp,20);assert.equal(g.tiles[20].owner,1);round(g);assert.equal(g.result.winner,0);assert.equal(g.tiles[20].owner,0);assert.equal(g.forts.find(f=>f.tile===20).hp,100);
});
