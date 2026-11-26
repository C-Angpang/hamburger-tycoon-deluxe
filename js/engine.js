(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BurgerGame = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const DT = 0.05, EPS = 1e-7;
  const TYPES = ['bread', 'meat', 'vegetable'];
  const round = value => Math.round(value * 1e6) / 1e6;
  function validRecipe(recipe) {
    return Array.isArray(recipe) && recipe.length === 3 && recipe.every(n => Number.isSafeInteger(n) && n >= 0) && Number.isSafeInteger(recipe.reduce((a,b) => a+b, 0)) && recipe.reduce((a,b) => a+b, 0) > 0;
  }
  function validProductionRecipe(recipe) { return validRecipe(recipe) && recipe.filter(n=>n>0).length>=2; }
  function stats(recipe) {
    if (!validRecipe(recipe)) throw new RangeError('재료는 0 이상의 정수이며 합계는 1 이상이어야 합니다.');
    const [b,m,v] = recipe, total = b+m+v;
    return { attack:2*b+4*m+v, maxHp:10*b+10*m+40*v, speed:Math.min(4,1+Math.floor(4*b/total)+Math.floor(b/3)), tank:v>total/3 };
  }
  const targetOrder=(a,b)=>Number(a.kind==='fort')-Number(b.kind==='fort') || Number(b.tank)-Number(a.tank) || a.arrival-b.arrival;
  const recipeKey = recipe => recipe.join('/');
  function neighbors(col, row) {
    const shift = row % 2 ? 1 : -1;
    return [[col-1,row],[col+1,row],[col,row-1],[col+shift,row-1],[col,row+1],[col+shift,row+1]]
      .filter(([c,r]) => c>=0 && c<7 && r>=0 && r<5).map(([c,r]) => r*7+c);
  }
  function shuffle(values, rng) {
    const result=values.slice();
    for (let i=result.length-1;i>0;i--) { const j=Math.min(i,Math.floor(rng()*(i+1))); [result[i],result[j]]=[result[j],result[i]]; }
    return result;
  }
  class Game {
    constructor(options={}) {
      this.rng=options.rng || Math.random;
      this.mode=['turn','hq-turn'].includes(options.mode)?options.mode:'realtime';
      this.isTurnBased=this.mode!=='realtime'; this.producedThisTurn=[0,0]; this.productionWindow=0;
      this.activeSide=0; this.turnNumber=1; this.sideTurns=[0,0];
      this.difficulty=options.difficulty==='easy' ? 'easy' : 'normal';
      this.ai=options.ai!==false;
      this.time=0; this._ticks=0; this._accumulator=0;
      this.resources=[[0,0,0],[0,0,0]]; this.nextIncome=[10,this.difficulty==='easy'?20:10];
      this.units=[]; this.forts=[]; this.nextFort=1; this.nextUnit=1; this.nextFactory=1; this.nextArrival=1;
      this.symbols=new Map(); this.symbolShapes=shuffle(['◆','●','▲','✚','✦','■','✿','✖','◎','✳','⬟','★'],this.rng);
      this.baseCaptures=[null,null]; this.result=null; this.lastError=''; this.events=[]; this.transactions=[]; this._blockedDuringTick=[new Set(),new Set()]; this._nextAi=1;
      const fixed=new Map([[14,'base'],[20,'base'],[7,'bread'],[15,'meat'],[21,'vegetable'],[12,'bread'],[19,'meat'],[26,'vegetable']]);
      const pool=shuffle(TYPES.flatMap(type=>Array(9).fill(type)),this.rng);
      this.tiles=Array.from({length:35},(_,id)=>({id,col:id%7,row:Math.floor(id/7),type:fixed.get(id)||pool.pop(),owner:id===14?0:id===20?1:null,baseSide:id===14?0:id===20?1:null,factory:null,capture:null,battle:null,fortBuilt:false}));
      this.spawnUnit(0,14,[1,1,1]); this.spawnUnit(1,20,[1,1,1]);
      if (this.mode!=='turn') { this._createFort(0,14); this._createFort(1,20); }
      if (this.isTurnBased) this._beginTurn(0);
    }
    log(message) { this.events.unshift({time:this.time,message}); this.events=this.events.slice(0,30); }
    neighbors(id) { const t=this.tiles[id]; return t ? neighbors(t.col,t.row) : []; }
    at(id) { return [...this.units,...this.forts].filter(u=>u.tile===id && u.hp>0); }
    hostile(id,side) { return this.at(id).some(u=>u.side!==side); }
    inCombat(unit) { return this.hostile(unit.tile,unit.side); }
    getIncome(side) {
      const total=[0,0,0];
      for (const t of this.tiles) if (t.owner===side && !this.hostile(t.id,side)) {
        if (t.type==='base') total.forEach((_,i)=>total[i]+=this.mode==='realtime'?1+Math.floor((this.time+EPS)/120):1);
        else total[TYPES.indexOf(t.type)]++;
      }
      return total;
    }
    getExpense(side) {
      const total=[0,0,0];
      for (const t of this.tiles) if (t.factory?.side===side && !this.hostile(t.id,side)) t.factory.recipe.forEach((n,i)=>total[i]+=n);
      return total;
    }
    recordFlow(side,kind,amount) {
      this.transactions=this.transactions.filter(tx=>tx.time>this.time-10-EPS);
      this.transactions.push({side,kind,amount:amount.slice(),time:this.time});
    }
    getResourceFlow(side) {
      const flow={earned:[0,0,0],spent:[0,0,0]};
      for (const tx of this.transactions) if (tx.side===side && tx.time>this.time-10+EPS) tx.amount.forEach((n,i)=>flow[tx.kind][i]+=n);
      return flow;
    }
    canPay(side,recipe) { return validRecipe(recipe) && recipe.every((n,i)=>this.resources[side][i]>=n); }
    pay(side,recipe) { recipe.forEach((n,i)=>this.resources[side][i]-=n); this.recordFlow(side,'spent',recipe); }
    symbolFor(recipe) {
      const key=recipeKey(recipe);
      if (!this.symbols.has(key)) { const n=this.symbols.size; this.symbols.set(key,this.symbolShapes[n%this.symbolShapes.length]+(n>=this.symbolShapes.length?String(Math.floor(n/this.symbolShapes.length)+1):'')); }
      return this.symbols.get(key);
    }
    spawnUnit(side,tile,recipe,symbol=null) {
      const values=stats(recipe);
      const unit={id:this.nextUnit++,side,tile,recipe:recipe.slice(),...values,hp:values.maxHp,moveRemaining:values.speed,attackRemaining:2,symbol,arrival:this.nextArrival++,arrivedAt:this.time,path:[],moveProgress:0,destination:tile,nextAttack:0,aiCommit:null};
      this.units.push(unit); return unit;
    }
    _createFort(side,id) {
      const tile=this.tiles[id];
      if (this.mode==='turn' || !tile || tile.owner!==side || tile.fortBuilt) return null;
      const maxHp=200;
      const fort={id:'fort-'+this.nextFort++,kind:'fort',side,tile:id,attack:10,maxHp,hp:maxHp,speed:0,moveRemaining:0,attackRemaining:2,tank:false,arrival:this.nextArrival++,arrivedAt:this.time,path:[],nextAttack:0};
      tile.fortBuilt=true; this.forts.push(fort); return fort;
    }
    productionLimit(side) { return this.mode==='hq-turn'?3:this.mode==='realtime'?(side===1?3:Infinity):0; }
    _refreshProductionWindow() {
      if (this.mode!=='realtime') return;
      const window=Math.floor((this.time+EPS)/10);
      if (window!==this.productionWindow) { this.productionWindow=window; this.producedThisTurn=[0,0]; }
    }
    produceUnit(side,recipe) {
      this._refreshProductionWindow();
      if (this.mode==='turn' || ![0,1].includes(side) || (this.isTurnBased && side!==this.activeSide) || this.result) { this.lastError='본진 생산 모드에서 자기 차례에 생산할 수 있습니다.'; return null; }
      const home=this.tiles.find(t=>t.baseSide===side);
      if (!home || home.owner!==side || this.hostile(home.id,side)) { this.lastError='안전한 아군 본진에서만 생산할 수 있습니다.'; return null; }
      if (this.producedThisTurn[side]>=this.productionLimit(side)) { this.lastError='이번 생산 구간에는 최대 3기까지 생산할 수 있습니다.'; return null; }
      if (!validProductionRecipe(recipe)) { this.lastError='두 종류 이상의 재료를 각각 1개 이상 넣으세요.'; return null; }
      if (side===1 && recipe.reduce((a,b)=>a+b,0)>15) { this.lastError='AI 유닛의 재료 합은 15개 이하여야 합니다.'; return null; }
      if (!this.canPay(side,recipe)) { this.lastError='유닛 생산에 필요한 자원이 부족합니다.'; return null; }
      this.pay(side,recipe);
      const unit=this.spawnUnit(side,home.id,recipe,this.symbolFor(recipe));
      this.producedThisTurn[side]++; this.lastError='';
      this.log((side===0?'아군':'적')+' 본진 생산 · '+recipeKey(recipe)+(this.mode==='hq-turn'?' · 이번 턴 '+this.producedThisTurn[side]+'/3':''));
      return unit;
    }
    buildFactory(side,id,recipe) {
      if (this.mode!=='turn') { this.lastError='공장 건설은 공장 턴제에서만 가능합니다.'; return null; }
      const t=this.tiles[id];
      if (this.isTurnBased && side!==this.activeSide) { this.lastError='자기 턴에만 건설할 수 있습니다.'; return null; }
      if (this.result) { this.lastError='종료된 게임입니다.'; return null; }
      if (!validProductionRecipe(recipe)) { this.lastError='두 종류 이상의 재료를 각각 1개 이상 넣으세요.'; return null; }
      if (side===1 && recipe.reduce((a,b)=>a+b,0)>15) { this.lastError='AI 유닛의 재료 합은 15개 이하여야 합니다.'; return null; }
      if (!t || t.type==='base' || t.owner!==side || t.factory || this.hostile(id,side)) { this.lastError='안전한 아군 자원 타일의 빈 공간에 건설할 수 있습니다.'; return null; }
      if (!this.canPay(side,recipe)) { this.lastError='공장 설치에 필요한 자원이 부족합니다.'; return null; }
      this.pay(side,recipe);
      const f={id:this.nextFactory++,side,recipe:recipe.slice(),symbol:this.symbolFor(recipe),progress:0,createdAt:this.time};
      t.factory=f; this.lastError=''; this.log(`${side===0?'아군':'적'} 공장 건설 · ${recipeKey(recipe)} ${f.symbol}`); return f;
    }
    demolishFactory(side,id) {
      const t=this.tiles[id]; if (!t?.factory || t.factory.side!==side || this.result || (this.isTurnBased && side!==this.activeSide)) return false;
      t.factory=null; this.log('공장 철거 · 이미 사용한 자원은 환급되지 않습니다.'); return true;
    }
    findPath(from,to) {
      if (!this.tiles[from] || !this.tiles[to]) return [];
      const prev=new Map([[from,null]]), queue=[from];
      for (let i=0;i<queue.length && !prev.has(to);i++) for (const n of this.neighbors(queue[i])) if (!prev.has(n)) { prev.set(n,queue[i]); queue.push(n); }
      if (!prev.has(to)) return [];
      const result=[]; for (let n=to;n!==from;n=prev.get(n)) result.push(n); return result.reverse();
    }
    distance(from,to) { return from===to?0:this.findPath(from,to).length; }
    command(ids,target) {
      if (this.result || !this.tiles[target]) return 0;
      const chosen=new Set(ids); let count=0;
      for (const u of this.units) if (chosen.has(u.id) && !this.inCombat(u) && (!this.isTurnBased || u.side===this.activeSide)) {
        // Preserve a crossing already in progress when its first step is unchanged.
        const path=this.findPath(u.tile,target);
        if (path[0]!==u.path[0]) u.moveProgress=0;
        u.path=path; u.destination=target; count++;
      }
      if (this.mode==='hq-turn' && count) this._resolveTurnMoves(this.activeSide,chosen);
      return count;
    }
    step(seconds) {
      if (!Number.isFinite(seconds) || seconds<0) throw new RangeError('시간은 0 이상의 유한수여야 합니다.');
      if (this.result || this.isTurnBased) return;
      this._accumulator+=seconds;
      while (this._accumulator+EPS>=DT && !this.result) { this._accumulator=round(this._accumulator-DT); this._tick(); }
      if (this.result) this._accumulator=0;
    }
    _beginTurn(side) {
      this.activeSide=side; this.sideTurns[side]++;
      this._blockedDuringTick=[new Set(),new Set()];
      if (this.mode==='hq-turn') {
        // A contested interval cannot retroactively count as peaceful occupation.
        this._blockedDuringTick[side]=new Set(this.tiles.filter(t=>this.hostile(t.id,side)).map(t=>t.id));
        [...this.units,...this.forts].filter(u=>u.side===side).forEach(u=>u.attackRemaining=2);
        this._hqCombat(side);
      }
      this._capture(10,side); this._victory();
      if (this.result) return;
      const pays=side===0 || this.difficulty!=='easy' || this.sideTurns[side]%2===0;
      if (pays) { const income=this.getIncome(side); income.forEach((n,i)=>this.resources[side][i]+=n); this.recordFlow(side,'earned',income); }
      if (this.mode!=='hq-turn') this._production(10,side);
      this.producedThisTurn[side]=0;
      this.units.filter(u=>u.side===side).forEach(u=>u.moveRemaining=u.speed);
      this.log((side===0?'유저':'AI')+' 턴 시작 · '+this.sideTurns[side]+'번째');
      if (side===1 && this.ai) root.BurgerAI?.update(this,1);
    }
    _resolveTurnMoves(side,chosen=null) {
      const start=this.time, limit=start+10;
      if (this.mode==='hq-turn') this._syncBattles(); else this._combat(true);
      const participants=new Set(this.units.filter(u=>u.side===side && u.path.length && u.moveRemaining>0 && (!chosen || chosen.has(u.id))).map(u=>u.id));
      let queue=this.units.filter(u=>u.side===side && u.path.length && u.moveRemaining>0 && (this.mode!=='hq-turn' || !this.inCombat(u)) && (!chosen || chosen.has(u.id)))
        .map(u=>({id:u.id,due:start+(u.speed-u.moveRemaining+1)*10/u.speed}));
      // Group arrivals for one command; movement already spent cannot be reused.
      while (queue.length) {
        queue=queue.filter(e=>this.units.some(u=>u.id===e.id && u.path.length && u.moveRemaining>0 && (this.mode!=='hq-turn' || !this.inCombat(u))));
        if (!queue.length) break;
        const due=Math.min(...queue.map(e=>e.due));
        if (due>limit+EPS) break;
        if (this.mode==='turn') this.time=round(due);
        const batch=queue.filter(e=>Math.abs(e.due-due)<EPS); queue=queue.filter(e=>Math.abs(e.due-due)>=EPS);
        for (const event of batch) {
          const u=this.units.find(v=>v.id===event.id); if (!u) continue;
          const origin=this.tiles[u.tile];
          u.tile=u.path.shift(); u.moveProgress=0; u.moveRemaining--; u.arrival=this.nextArrival++; u.arrivedAt=this.time;
          if (origin.capture && !this.at(origin.id).some(v=>v.side===origin.capture.side)) origin.capture=null;
        }
        if (this.mode==='hq-turn') this._hqCombat(side,new Set(batch.map(e=>e.id))); else this._combat(true);
        if (this.mode==='hq-turn') {
          // Reinforcements can unblock an earlier member of the same move order.
          const queued=new Set(queue.map(e=>e.id));
          for (const u of this.units) if (participants.has(u.id) && !queued.has(u.id) && u.path.length && u.moveRemaining>0 && !this.inCombat(u)) {
            queue.push({id:u.id,due:Math.max(due,start+(u.speed-u.moveRemaining+1)*10/u.speed)});
          }
        } else for (const event of batch) {
          const u=this.units.find(v=>v.id===event.id);
          if (u && u.path.length && u.moveRemaining>0) queue.push({id:u.id,due:due+10/u.speed});
        }
      }
    }
    endTurn(side=this.activeSide) {
      if (!this.isTurnBased || this.result || side!==this.activeSide) return false;
      const limit=this.time+10;
      this._resolveTurnMoves(side);
      this.time=round(limit); this._ticks=Math.round(this.time/DT); this._accumulator=0;
      this.turnNumber++; this._beginTurn(1-side); return true;
    }
    _tick() {
      this._blockedDuringTick=[new Set(),new Set()];
      for (const t of this.tiles) for (let side=0;side<2;side++) if (this.hostile(t.id,side)) this._blockedDuringTick[side].add(t.id);
      this.time=round(++this._ticks*DT); this._refreshProductionWindow();
      this._move(); this._combat(); this._capture(); this._income(); this._production();
      if (this.ai && this.time+EPS>=this._nextAi) { root.BurgerAI?.update(this,1); this._nextAi=round(this.time+1); }
      this._victory();
    }
    moveDuration(unit,target=unit.path[0]) {
      return 10/unit.speed;
    }
    _move() {
      // Snapshot blocked origins so simultaneous departures cannot escape a fight.
      const blocked=new Set(this.tiles.filter(t=>this.at(t.id).some(u=>u.side===0)&&this.at(t.id).some(u=>u.side===1)).map(t=>t.id));
      for (const u of this.units) {
        if (!u.path.length || blocked.has(u.tile)) continue;
        const duration=this.moveDuration(u);
        u.moveProgress=round(u.moveProgress+DT);
        if (u.moveProgress+EPS>=duration) { u.tile=u.path.shift(); u.moveProgress=u.path.length?round(Math.max(0,u.moveProgress-duration)):0; u.arrival=this.nextArrival++; u.arrivedAt=this.time; }
      }
    }
    _prepareBattle(tile,groups) {
        if (!tile.battle) {
          tile.battle={order:groups.map(group=>{
            const existing=group.filter(u=>u.arrivedAt<this.time-EPS);
            const arrivals=group.filter(u=>u.arrivedAt>=this.time-EPS).sort((a,b)=>a.arrival-b.arrival);
            return [...shuffle(existing,this.rng),...arrivals].map(u=>u.id);
          })};
          groups.flat().forEach(u=>u.nextAttack=this.time);
        } else for (let side=0;side<2;side++) for (const u of groups[side].sort((a,b)=>a.arrival-b.arrival)) if (!tile.battle.order[side].includes(u.id)) { tile.battle.order[side].push(u.id); u.nextAttack=this.time; }
    }
    _syncBattles() {
      for (const tile of this.tiles) {
        const occupants=this.at(tile.id), groups=[0,1].map(side=>occupants.filter(u=>u.side===side));
        if (groups.every(g=>g.length)) this._prepareBattle(tile,groups); else tile.battle=null;
      }
    }
    _hqCombat(side,chosen=null) {
      if (this.mode!=='hq-turn' || side!==this.activeSide || this.result) return;
      this._syncBattles();
      for (const tile of this.tiles.filter(t=>t.battle)) {
        let attacks=0;
        // Only newly arriving participants attack on entry; defenders never retaliate.
        for (let round=0;round<2;round++) {
          const attackers=this.at(tile.id).filter(u=>u.side===side && u.attackRemaining>0 && (!chosen || chosen.has(u.id)))
            .sort((a,b)=>tile.battle.order[side].indexOf(a.id)-tile.battle.order[side].indexOf(b.id));
          for (const u of attackers) {
            const target=this.at(tile.id).filter(v=>v.side!==side).sort((a,b)=>targetOrder(a,b))[0];
            if (!target) break;
            target.hp-=u.attack; u.attackRemaining--; attacks++;
          }
        }
        if (attacks) this.log((side===0?'아군':'적')+' 공격 · '+(tile.id+1)+'번 · 총 '+attacks+'회 · '+(this.hostile(tile.id,side)?'교전 계속':'적 제거'));
      }
      for (const f of this.forts.filter(f=>f.hp<=0)) this.log((f.side===0?'아군':'적')+' 요새 파괴 · '+(f.tile+1)+'번');
      this.units=this.units.filter(u=>u.hp>0); this.forts=this.forts.filter(f=>f.hp>0);
      this._syncBattles();
    }
    _combat(instant=false) {
      if (this.mode==='hq-turn') { this._hqCombat(this.activeSide); return; }
      if (!instant) { this._combatRound(); return; }
      const battles=this.tiles.filter(t=>this.at(t.id).some(u=>u.side===0)&&this.at(t.id).some(u=>u.side===1)).map(t=>({id:t.id,before:[0,1].map(side=>this.at(t.id).filter(u=>u.side===side).length)}));
      while (this.tiles.some(t=>this.at(t.id).some(u=>u.side===0) && this.at(t.id).some(u=>u.side===1))) this._combatRound(true);
      for (const battle of battles) {
        const left=[0,1].map(side=>this.at(battle.id).filter(u=>u.side===side).length);
        const outcome=left[0]?'아군 승리':left[1]?'적 승리':'양측 전멸';
        this.log('턴 전투 · '+(battle.id+1)+'번 · '+outcome+' · 손실 아군 '+(battle.before[0]-left[0])+' / 적 '+(battle.before[1]-left[1]));
      }
    }
    _combatRound(instant=false) {
      const dead=new Set();
      for (const tile of this.tiles) {
        const groups=[this.at(tile.id).filter(u=>u.side===0),this.at(tile.id).filter(u=>u.side===1)];
        if (!groups[0].length || !groups[1].length) { tile.battle=null; continue; }
        this._prepareBattle(tile,groups);
        const damage=new Map();
        // Both sides calculate against the same pre-attack health snapshot.
        for (let side=0;side<2;side++) {
          const targets=groups[1-side].slice().sort((a,b)=>targetOrder(a,b));
          const attackers=groups[side].slice().sort((a,b)=>tile.battle.order[side].indexOf(a.id)-tile.battle.order[side].indexOf(b.id));
          for (const u of attackers) if (instant || u.nextAttack<=this.time+EPS) {
            const target=targets.find(v=>v.hp-(damage.get(v.id)||0)>0);
            if (target) damage.set(target.id,(damage.get(target.id)||0)+u.attack);
            u.nextAttack=round(this.time+5);
          }
        }
        for (const u of groups.flat()) { u.hp-=damage.get(u.id)||0; if (u.hp<=0) dead.add(u.id); }
      }
      if (dead.size) { this.units=this.units.filter(u=>!dead.has(u.id)); this.forts=this.forts.filter(f=>!dead.has(f.id)); }
      for (const tile of this.tiles) if (tile.battle && (!this.at(tile.id).some(u=>u.side===0) || !this.at(tile.id).some(u=>u.side===1))) tile.battle=null;
    }
    _capture(amount=DT,sideFilter=null) {
      for (const tile of this.tiles) {
        const occupants=this.at(tile.id), sides=[0,1].filter(side=>occupants.some(u=>u.side===side));
        if (tile.capture && !occupants.some(u=>u.side===tile.capture.side)) tile.capture=null;
        if (sides.length!==1) continue;
        const side=sides[0];
        if (sideFilter!==null && side!==sideFilter) continue;
        if (tile.owner===side) { tile.capture=null; continue; }
        const stationed=occupants.some(u=>u.kind!=='fort' && u.side===side && u.path.length===0);
        if (!stationed || this._blockedDuringTick[side].has(tile.id)) continue;
        if (!tile.capture || tile.capture.side!==side) tile.capture={side,progress:0};
        if (occupants.some(u=>u.kind!=='fort' && u.side===side && u.path.length===0 && u.arrivedAt<this.time-EPS)) tile.capture.progress=round(tile.capture.progress+amount);
        if (tile.capture.progress+EPS>=10) {
          tile.owner=side; tile.factory=null; tile.capture=null;
          if (this.mode!=='turn') { tile.fortBuilt=false; this._createFort(side,tile.id); }
          if (tile.type==='base' && tile.baseSide!==side && this.baseCaptures[side]===null) this.baseCaptures[side]=this.time;
          this.log(`${side===0?'아군':'적'} ${tile.type==='base'?'본진':'타일'} 점령 · ${tile.id+1}번`);
        }
      }
    }
    _income() {
      for (let side=0;side<2;side++) if (this.time+EPS>=this.nextIncome[side]) {
        const income=this.getIncome(side);
        income.forEach((n,i)=>this.resources[side][i]+=n); this.recordFlow(side,'earned',income);
        this.nextIncome[side]=round(this.nextIncome[side]+(side===1 && this.difficulty==='easy'?20:10));
      }
    }
    _production(amount=DT,sideFilter=null) {
      if (this.mode!=='turn') return;
      const factories=this.tiles.filter(t=>t.factory && (sideFilter===null || t.factory.side===sideFilter)).sort((a,b)=>a.factory.id-b.factory.id);
      for (const tile of factories) {
        const f=tile.factory;
        if (this.hostile(tile.id,f.side) || this._blockedDuringTick[f.side].has(tile.id) || f.progress===null) continue;
        f.progress=round(f.progress+amount);
        if (f.progress+EPS>=10) { this.spawnUnit(f.side,tile.id,f.recipe,f.symbol); f.progress=null; }
      }
      // Reserving after completions also gives older waiting factories first claim.
      for (const tile of factories) {
        const f=tile.factory;
        if (f.progress===null && !this.hostile(tile.id,f.side) && this.canPay(f.side,f.recipe)) { this.pay(f.side,f.recipe); f.progress=0; }
      }
    }
    _victory() {
      const [player,enemy]=this.baseCaptures;
      if (this.isTurnBased) {
        if (player!==null || enemy!==null) this.result={winner:player!==null && (enemy===null || player<=enemy)?0:1,time:this.time,simultaneous:false};
        return;
      }
      if (player!==null && (enemy===null || player-enemy<=0.5+EPS)) this.result={winner:0,time:this.time,simultaneous:enemy!==null&&Math.abs(player-enemy)<=0.5+EPS};
      else if (enemy!==null && this.time-enemy>=0.5-EPS) this.result={winner:1,time:this.time,simultaneous:false};
    }
  }
  return {Game,stats,validRecipe,validProductionRecipe,recipeKey,neighbors,TYPES,DT};
});




