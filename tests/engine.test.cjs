'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const enginePath = path.join(__dirname, '../js/engine.js');
const E = fs.existsSync(enginePath) ? require(enginePath) : {};
function game(options = {}) {
  assert.equal(typeof E.Game, 'function', 'Game simulation must be implemented');
  return new E.Game({ ai: false, rng: () => 0.999, ...options });
}
function empty(options) { const g = game(options); g.units = []; return g; }
function owned(g, id = 17, side = 0) { const t = g.tiles[id]; t.owner = side; return t; }
function close(actual, expected) { assert.ok(Math.abs(actual - expected) < 0.00001, `${actual} != ${expected}`); }

test('preset units derive attack, health, movement and tank classification', () => {
  assert.equal(typeof E.stats, 'function', 'stats must be implemented');
  for (const [recipe, expected] of [
    [[1,1,1], {attack:5,maxHp:10,speed:2,tank:false}],
    [[3,1,1], {attack:7,maxHp:14,speed:3,tank:false}],
    [[1,3,1], {attack:11,maxHp:14,speed:1,tank:false}],
    [[1,1,3], {attack:7,maxHp:22,speed:1,tank:true}]
  ]) assert.deepEqual(E.stats(recipe), expected);
});
test('movement and tank boundaries include exact quarter and half ratios', () => {
  game();
  for (const [recipe, speed] of [[[0,1,0],1],[[1,4,0],1],[[1,3,0],2],[[2,2,0],3],[[3,1,0],4],[[1,0,0],4]]) assert.equal(E.stats(recipe).speed, speed);
  assert.equal(E.stats([1,0,1]).tank,true);
  assert.equal(E.stats([2,0,1]).tank,false);
});
test('invalid and empty recipes cannot create factories or corrupt resources', () => {
  const g=empty(); owned(g); g.resources[0]=[100,100,100];
  for (const r of [[0,0,0],[-1,2,1],[1.5,1,1],[NaN,1,1],[Infinity,1,1],['1',1,1]]) assert.equal(g.buildFactory(0,17,r),null);
  assert.deepEqual(g.resources[0],[100,100,100]);
});
test('map has 35 cells, two bases, eleven of each resource and reciprocal six-way interiors', () => {
  const g=game(); assert.equal(g.tiles.length,35);
  for (const kind of ['bread','meat','vegetable']) assert.equal(g.tiles.filter(t=>t.type===kind).length,11);
  assert.equal(g.tiles.filter(t=>t.type==='base').length,2);
  for (const t of g.tiles) for (const id of g.neighbors(t.id)) assert.ok(g.neighbors(id).includes(t.id));
  assert.equal(g.neighbors(17).length,6);
  for (const ids of [[7,15,21],[12,19,26]]) assert.deepEqual(ids.map(id=>g.tiles[id].type).sort(),['bread','meat','vegetable']);
});
test('initial resources are zero, resource tiles neutral and one blank-flag unit per side', () => {
  const g=game(); assert.deepEqual(g.resources,[[0,0,0],[0,0,0]]);
  assert.equal(g.units.length,2);
  for (const u of g.units) { assert.deepEqual(u.recipe,[1,1,1]); assert.equal(u.symbol,null); }
  assert.ok(g.tiles.filter(t=>t.type!=='base').every(t=>t.owner===null));
});
test('normal base income arrives at ten seconds, never before', () => {
  const g=empty(); g.step(9.95); assert.deepEqual(g.resources[0],[0,0,0]); g.step(.05); assert.deepEqual(g.resources,[[1,1,1],[1,1,1]]);
});
test('easy slows only AI income to twenty seconds', () => {
  const g=empty({difficulty:'easy'}); g.step(10); assert.deepEqual(g.resources,[[1,1,1],[0,0,0]]); g.step(10); assert.deepEqual(g.resources,[[2,2,2],[1,1,1]]);
});
test('safe isolated owned tiles earn income but hostile occupancy blocks it before capture', () => {
  const g=empty(); owned(g,17); g.tiles[17].type='bread';
  assert.deepEqual(g.getIncome(0),[2,1,1]); g.spawnUnit(1,17,[0,0,1]); assert.deepEqual(g.getIncome(0),[1,1,1]);
});
test('factory installation pays once and supplies the first unit only after ten seconds', () => {
  const g=empty(); owned(g); g.resources[0]=[1,1,1];
  const f=g.buildFactory(0,17,[1,1,1]); assert.ok(f); assert.deepEqual(g.resources[0],[0,0,0]);
  g.step(9.95); assert.equal(g.units.length,0); g.step(.05);
  assert.equal(g.units.filter(u=>u.tile===17).length,1);
});
test('second production prepays immediately after completion without charging first unit twice', () => {
  const g=empty(); owned(g); g.nextIncome=[1000,1000]; g.resources[0]=[2,2,2]; g.buildFactory(0,17,[1,1,1]);
  g.step(10); assert.deepEqual(g.resources[0],[0,0,0]);
  assert.equal(g.units.length,1); close(g.tiles[17].factory.progress,0);
});
test('unaffordable installation fails, as do neutral, occupied and already built tiles', () => {
  const g=empty(); g.resources[0]=[10,10,10]; assert.equal(g.buildFactory(0,17,[1,1,1]),null);
  owned(g); g.spawnUnit(1,17,[0,0,10]); assert.equal(g.buildFactory(0,17,[1,1,1]),null);
  g.units=[]; assert.ok(g.buildFactory(0,17,[1,1,1])); assert.equal(g.buildFactory(0,17,[1,1,1]),null);
  owned(g,18); assert.equal(g.buildFactory(0,18,[20,20,20]),null);
});
test('waiting factory starts at funding time and waits a full ten seconds', () => {
  const g=empty(); owned(g); g.resources[0]=[2,2,2]; const f=g.buildFactory(0,17,[2,2,2]); g.resources[0]=[0,0,0];
  g.step(10); assert.equal(g.units.length,1); assert.equal(f.progress,null);
  g.step(2); g.resources[0]=[2,2,2]; g.step(.05); close(f.progress,0);
  g.step(9.95); assert.equal(g.units.length,1); g.step(.05); assert.equal(g.units.length,2);
});
test('blocked factory keeps six seconds of progress and finishes four seconds after safety returns', () => {
  const g=empty(); owned(g); g.resources[0]=[1,1,1]; const f=g.buildFactory(0,17,[1,1,1]); g.step(6);
  g.spawnUnit(1,17,[0,0,100]); g.step(3); close(f.progress,6);
  g.units=[]; g.step(4); assert.equal(g.units.length,1);
});
test('unaffordable earlier factory does not starve later affordable factory', () => {
  const g=empty(); owned(g,17); owned(g,18); g.resources[0]=[12,12,12];
  const a=g.buildFactory(0,17,[10,10,10]); const b=g.buildFactory(0,18,[2,2,2]); a.progress=null; b.progress=null;
  g.resources[0]=[2,2,2]; g.step(.05); assert.equal(a.progress,null); close(b.progress,0); assert.deepEqual(g.resources[0],[0,0,0]);
});
test('same recipe shares symbol across factories while different quantities never share it', () => {
  const g=empty(); g.resources[0]=[10,10,10]; [17,18,19].forEach(id=>owned(g,id));
  const a=g.buildFactory(0,17,[1,1,1]), b=g.buildFactory(0,18,[1,1,1]), c=g.buildFactory(0,19,[2,2,2]);
  assert.equal(a.symbol,b.symbol); assert.notEqual(a.symbol,c.symbol);
});
test('demolition discards prepaid material and preserves recipe symbol identity', () => {
  const g=empty(); owned(g); g.resources[0]=[2,2,2]; const first=g.buildFactory(0,17,[1,1,1]);
  assert.equal(g.demolishFactory(0,17),true); assert.deepEqual(g.resources[0],[1,1,1]);
  const next=g.buildFactory(0,17,[1,1,1]); assert.equal(first.symbol,next.symbol);
});
test('capture needs ten seconds and destroys the former owners factory', () => {
  const g=empty(); owned(g,17,1); g.resources[1]=[1,1,1]; g.buildFactory(1,17,[1,1,1]); g.spawnUnit(0,17,[1,1,1]);
  g.step(9.95); assert.equal(g.tiles[17].owner,1); g.step(.05); assert.equal(g.tiles[17].owner,0); assert.equal(g.tiles[17].factory,null);
});
test('capture pauses during battle and resumes from prior progress', () => {
  const g=empty(); g.spawnUnit(0,17,[0,0,100]); g.step(4); close(g.tiles[17].capture.progress,4);
  g.spawnUnit(1,17,[0,0,100]); g.step(2); close(g.tiles[17].capture.progress,4);
  g.units=g.units.filter(u=>u.side===0); g.step(6); assert.equal(g.tiles[17].owner,0);
});
test('capture progress resets when the capturing side has no units left', () => {
  const g=empty(); g.spawnUnit(0,17,[0,0,1]); g.step(4); g.units=[]; g.step(.05); assert.equal(g.tiles[17].capture,null);
  g.spawnUnit(1,17,[0,0,1]); g.step(1); close(g.tiles[17].capture.progress,1);
});
test('units can cross neutral intermediate tiles without capturing them', () => {
  const g=empty(); const u=g.spawnUnit(0,14,[1,1,1]); assert.equal(g.command([u.id],16),1);
  g.step(5); assert.equal(u.tile,15); assert.equal(g.tiles[15].owner,null);
  g.step(5); assert.equal(u.tile,16); assert.equal(g.tiles[15].owner,null);
});
test('combat attacks immediately, then five seconds later with simultaneous deaths', () => {
  const g=empty(); g.spawnUnit(0,17,[1,1,1]); g.spawnUnit(1,17,[1,1,1]);
  g.step(.05); assert.deepEqual(g.units.map(u=>u.hp),[5,5]); g.step(4.95); assert.equal(g.units.length,2); g.step(.05); assert.equal(g.units.length,0);
});
test('tanks take damage before earlier non-tank arrivals', () => {
  const g=empty(); g.spawnUnit(0,17,[1,0,10]); const normal=g.spawnUnit(1,17,[1,1,0]); const tank=g.spawnUnit(1,17,[1,0,3]);
  g.step(.05); assert.equal(normal.hp,4); assert.equal(tank.hp,9);
});
test('same-side attacks retarget after a kill but never carry overflow damage', () => {
  const g=empty(); g.spawnUnit(0,17,[2,3,0]); g.spawnUnit(0,17,[2,1,0]);
  g.spawnUnit(1,17,[1,1,1]); const second=g.spawnUnit(1,17,[5,0,0]); g.step(.05);
  assert.equal(second.hp,5); assert.equal(g.units.filter(u=>u.side===0).length,1);
});
test('combat prevents retreat commands', () => {
  const g=empty(); const u=g.spawnUnit(0,17,[0,0,10]); g.spawnUnit(1,17,[0,0,10]); assert.equal(g.command([u.id],18),0);
});
test('two bases within exactly half a second award the player victory', () => {
  const g=empty(); g.spawnUnit(1,14,[0,0,1]); g.spawnUnit(0,20,[0,0,1]);
  g.tiles[14].capture={side:1,progress:9.9}; g.tiles[20].capture={side:0,progress:9.4};
  g.step(.6); assert.equal(g.result?.winner,0);
});
test('more than half a second between base captures is a player defeat', () => {
  const g=empty(); g.spawnUnit(1,14,[0,0,1]); g.spawnUnit(0,20,[0,0,1]);
  g.tiles[14].capture={side:1,progress:9.9}; g.tiles[20].capture={side:0,progress:9.35};
  g.step(.65); assert.equal(g.result?.winner,1);
});
test('player loss is held for the entire simultaneous-capture window', () => {
  const g=empty(); g.spawnUnit(1,14,[0,0,1]); g.step(10.45); assert.equal(g.result,null); g.step(.05); assert.equal(g.result?.winner,1);
});


test('AI expands from its own base toward nearby unowned cells', () => {
  const g=game(); const aiPath=path.join(__dirname,'../js/ai.js');
  assert.ok(fs.existsSync(aiPath),'AI must be implemented'); const AI=require(aiPath); AI.update(g,1);
  const unit=g.units.find(u=>u.side===1); assert.ok(unit.path.length>0);
  assert.equal(g.distance(20,unit.destination),1);
});
test('AI builds affordable recipes whose summed demand does not exceed income', () => {
  const g=empty(); [12,19,26].forEach(id=>owned(g,id,1)); g.resources[1]=[10,10,10];
  const AI=require('../js/ai.js'); AI.update(g,1);
  const factories=g.tiles.filter(t=>t.factory?.side===1); assert.ok(factories.length>0); assert.ok(factories.length<=3);
  assert.deepEqual(g.getExpense(1),[2,2,2]);
});
test('AI dispatches units within three tiles to a threatened owned tile', () => {
  const g=empty(); owned(g,19,1); const defender=g.spawnUnit(1,20,[1,1,1]); g.spawnUnit(0,19,[0,0,10]);
  const AI=require('../js/ai.js'); AI.update(g,1); assert.equal(defender.destination,19); assert.equal(defender.aiCommit,19);
});
test('AI does not redirect a committed force while the target battle remains unresolved', () => {
  const g=empty(); owned(g,19,1); owned(g,12,1); const defender=g.spawnUnit(1,20,[1,1,1]);
  g.spawnUnit(0,19,[0,0,10]); g.spawnUnit(0,12,[0,0,10]); g.command([defender.id],19); defender.aiCommit=19;
  const AI=require('../js/ai.js'); AI.update(g,1); assert.equal(defender.destination,19);
});
test('arrival does not receive capture time from the preceding movement interval', () => {
  const g=empty(); const u=g.spawnUnit(0,14,[1,1,1]); g.command([u.id],15); g.step(14.95);
  assert.equal(g.tiles[15].owner,null); g.step(.05); assert.equal(g.tiles[15].owner,0);
});

test('moving away pauses existing capture until the last unit actually leaves', () => {
  const g=empty(); const u=g.spawnUnit(0,17,[1,1,1]); g.step(4); g.command([u.id],18); g.step(.05);
  close(g.tiles[17].capture.progress,4); g.command([u.id],17); g.step(6); assert.equal(g.tiles[17].owner,0);
});
test('same-tick arriving attackers retain entry order instead of being shuffled', () => {
  const g=empty({rng:()=>0});
  const a=g.spawnUnit(0,16,[0,3,2]), b=g.spawnUnit(0,16,[0,1,2]);
  g.spawnUnit(1,17,[1,1,1]); const target=g.spawnUnit(1,17,[5,0,0]);
  g.command([a.id,b.id],17); a.moveProgress=10/a.speed-.05; b.moveProgress=10/b.speed-.05; g.step(.05);
  assert.equal(target.hp,5);
});
test('a new battle resets immediate attack even one tick after the preceding battle ended', () => {
  const g=empty(); const guard=g.spawnUnit(0,17,[4,0,1]); g.spawnUnit(1,17,[1,0,0]); g.step(.05);
  const next=g.spawnUnit(1,17,[1,0,0]); g.step(.05); assert.ok(!g.units.includes(next)); assert.equal(guard.hp,12);
});
test('the instant combat ends does not award prior unsafe time to capture', () => {
  const g=empty(); g.spawnUnit(0,17,[1,0,1]); g.step(4); g.spawnUnit(1,17,[0,0,1]);
  g.step(10.05); close(g.tiles[17].capture.progress,4); g.step(5.95); assert.equal(g.tiles[17].owner,null);
  g.step(.05); assert.equal(g.tiles[17].owner,0);
});
test('the instant combat ends does not award prior unsafe time to factory production', () => {
  const g=empty(); owned(g); g.resources[0]=[1,1,1]; const f=g.buildFactory(0,17,[1,1,1]); g.step(6);
  g.spawnUnit(0,17,[1,0,1]); g.spawnUnit(1,17,[0,0,1]); g.step(10.05); close(f.progress,6);
  g.step(3.95); assert.equal(g.units.length,1); g.step(.05); assert.equal(g.units.length,2);
});
test('easy AI compares twenty-second income against ten-second production demand', () => {
  const g=empty({difficulty:'easy'}); owned(g,19,1); g.resources[1]=[10,10,10];
  const AI=require('../js/ai.js'); AI.update(g,1); assert.deepEqual(g.getExpense(1),[0,1,0]);
});
test('resource flow records installation and actual production payments instead of nominal demand', () => {
  const g=empty(); owned(g); g.nextIncome=[1000,1000]; g.resources[0]=[1,1,1];
  assert.equal(typeof g.getResourceFlow,'function'); g.buildFactory(0,17,[1,1,1]);
  assert.deepEqual(g.getResourceFlow(0).spent,[1,1,1]); g.step(10.05);
  assert.deepEqual(g.getResourceFlow(0).spent,[0,0,0]); assert.deepEqual(g.getResourceFlow(0).earned,[0,0,0]);
});
test('actual income and later prepaid production are included in the visible flow window', () => {
  const g=empty(); owned(g,15); g.resources[0]=[1,1,1]; g.buildFactory(0,15,[1,1,1]); g.step(10.05);
  const flow=g.getResourceFlow(0); assert.deepEqual(flow.earned,[1,2,1]); assert.deepEqual(flow.spent,[1,1,1]);
});
test('speed-three movement carries fractional crossing time across a three-tile path', () => {
  const g=empty(); const u=g.spawnUnit(0,14,[3,1,1]); g.command([u.id],17); g.step(10); assert.equal(u.tile,17);
});

test("every valid single ingredient has positive attack and updated health",()=>{for(const [r,a,h] of [[[1,0,0],1,2],[[0,1,0],3,2],[[0,0,1],1,6]]){assert.equal(E.stats(r).attack,a);assert.equal(E.stats(r).maxHp,h);}});

