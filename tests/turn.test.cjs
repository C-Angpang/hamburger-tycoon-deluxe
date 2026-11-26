'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Game}=require('../js/engine.js');require('../js/ai.js');
function turn(options={}){const g=new Game({mode:'turn',ai:false,rng:()=>.999,...options});assert.equal(g.mode,'turn','turn mode must be implemented');return g;}
function round(g){assert.equal(g.endTurn(0),true);if(!g.result)assert.equal(g.endTurn(1),true);}
test('turn mode starts with player income and no AI second-player bonus',()=>{
 const g=turn();assert.equal(g.activeSide,0);assert.equal(g.turnNumber,1);assert.deepEqual(g.resources,[[1,1,1],[0,0,0]]);
 round(g);assert.deepEqual(g.resources,[[2,2,2],[1,1,1]]);round(g);assert.deepEqual(g.resources,[[3,3,3],[2,2,2]]);
});
test('thinking time does not advance movement income production or AI',()=>{
 const g=turn({ai:true}),u=g.units[0];g.command([u.id],16);g.step(1000);
 assert.equal(g.time,0);assert.equal(u.tile,14);assert.deepEqual(g.resources,[[1,1,1],[0,0,0]]);assert.equal(g.units[1].path.length,0);
});
test('only the active side can issue commands construct or end the turn',()=>{
 const g=turn();g.tiles[19].owner=1;g.resources[1]=[9,9,9];
 assert.equal(g.command([g.units[1].id],19),0);assert.equal(g.buildFactory(1,19,[1,1,1]),null);assert.equal(g.endTurn(1),false);assert.equal(g.turnNumber,1);
});
test('player ends ten seconds of movement then AI receives its own start income',()=>{
 const g=turn(),u=g.units[0];g.command([u.id],16);assert.equal(u.tile,14);g.endTurn(0);
 assert.equal(u.tile,16);assert.equal(g.units[1].tile,20);assert.equal(g.activeSide,1);assert.equal(g.time,10);assert.deepEqual(g.resources,[[1,1,1],[1,1,1]]);
});
test('inactive armies do not move on the opponents turn',()=>{
 const g=turn(),enemy=g.units[1];g.endTurn(0);g.command([enemy.id],14);g.endTurn(1);assert.equal(enemy.tile,18);
 const old=enemy.tile;g.endTurn(0);assert.equal(enemy.tile,old);
});
test('arrival captures on the next own turn start before that turns income',()=>{
 const g=turn(),u=g.units[0];g.command([u.id],15);g.endTurn(0);assert.equal(g.tiles[15].owner,null);
 g.endTurn(1);assert.equal(g.tiles[15].owner,0);assert.deepEqual(g.resources[0],[2,3,2]);
});
test('passing through intermediate tiles does not capture them on a later start',()=>{
 const g=turn(),u=g.units[0];g.command([u.id],18);round(g);assert.equal(u.tile,16);assert.equal(g.tiles[15].owner,null);assert.equal(g.tiles[16].owner,null);
});
test('factory supplies its first unit next own start and never during the other side',()=>{
 const g=turn();g.tiles[17].owner=0;const f=g.buildFactory(0,17,[1,1,1]);assert.ok(f);assert.deepEqual(g.resources[0],[0,0,0]);
 g.endTurn(0);assert.equal(g.units.filter(u=>u.side===0).length,1);assert.equal(f.progress,0);g.endTurn(1);
 assert.equal(g.units.filter(u=>u.side===0).length,2);assert.equal(f.progress,0);
});
test('funding a waiting factory starts production and does not instantly finish another unit',()=>{
 const g=turn();g.tiles[17].owner=0;g.resources[0]=[2,2,2];const f=g.buildFactory(0,17,[2,2,2]);round(g);
 assert.equal(g.units.filter(u=>u.side===0).length,2);assert.equal(f.progress,null);round(g);
 assert.equal(g.units.filter(u=>u.side===0).length,2);assert.equal(f.progress,0);round(g);assert.equal(g.units.filter(u=>u.side===0).length,3);
});
test('turn combat resolves completely and victors use remaining movement toward their target',()=>{
 const g=turn(),u=g.units[0];g.units=g.units.filter(v=>v.side===0);g.spawnUnit(1,15,[1,0,0]);g.command([u.id],16);g.endTurn(0);
 assert.equal(g.units.filter(v=>v.side===1).length,0);assert.equal(u.hp,56);assert.equal(u.tile,16);assert.equal(u.path.length,0);assert.ok(g.tiles.every(t=>!t.battle));
});
test('a defeated moving unit cannot pass through the battle to its destination',()=>{
 const g=turn(),u=g.units[0];g.units=g.units.filter(v=>v.side===0);const guard=g.spawnUnit(1,15,[0,0,100]);g.command([u.id],16);g.endTurn(0);
 assert.ok(!g.units.includes(u));assert.equal(guard.hp,3993);assert.equal(guard.tile,15);
});
test('equal opposing units can both die within the same turn battle',()=>{
 const g=turn(),u=g.units[0];g.units=g.units.filter(v=>v.side===0);g.spawnUnit(1,15,[1,1,1]);g.command([u.id],16);g.endTurn(0);assert.equal(g.units.length,0);
});
test('units arriving at the same event join combat together in entry order',()=>{
 const g=turn();g.units=[];const a=g.spawnUnit(0,16,[0,3,2]),b=g.spawnUnit(0,16,[0,1,2]);g.spawnUnit(1,17,[1,1,1]);g.spawnUnit(1,17,[5,0,0]);
 g.command([a.id,b.id],17);g.endTurn(0);assert.equal(g.units.filter(u=>u.side===1).length,0);assert.ok(g.units.includes(a));assert.equal(a.hp,110);assert.equal(b.hp,9);assert.ok(g.units.includes(b));
});
test('AI gets one planning opportunity at its turn and then returns control to the player',()=>{
 const g=turn({ai:true});assert.equal(g.units[1].path.length,0);g.endTurn(0);assert.equal(g.activeSide,1);assert.ok(g.units[1].path.length>0);
 g.endTurn(1);assert.equal(g.activeSide,0);assert.equal(g.turnNumber,3);assert.equal(g.units[1].tile,12);
});
test('turn HQ capture ends the game at start without a realtime half-second grace window',()=>{
 const g=turn();g.units=[];g.spawnUnit(1,14,[1,1,1]);g.endTurn(0);assert.equal(g.result?.winner,1);
});
test('easy turn income pays AI every second own turn without an opening bonus',()=>{
 const g=turn({difficulty:'easy'});assert.deepEqual(g.resources[1],[0,0,0]);g.endTurn(0);assert.deepEqual(g.resources[1],[0,0,0]);g.endTurn(1);g.endTurn(0);assert.deepEqual(g.resources[1],[1,1,1]);
});
test('realtime defaults have no turn-opening income or second-player compensation',()=>{
 const g=new Game({ai:false});assert.equal(g.mode,'realtime');assert.deepEqual(g.resources,[[0,0,0],[0,0,0]]);g.step(10);assert.deepEqual(g.resources,[[1,1,1],[1,1,1]]);
});
