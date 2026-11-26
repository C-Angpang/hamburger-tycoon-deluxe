(function (root, factory) {
  'use strict';
  const api=factory(); if (typeof module==='object' && module.exports) module.exports=api; root.BurgerAI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function () {
  'use strict';
  function choose(list,rng) { return list[Math.min(list.length-1,Math.floor(rng()*list.length))]; }
  function capRecipe(recipe,limit) {
    const total=recipe.reduce((a,b)=>a+b,0);
    if (total<=limit) return recipe;
    const result=recipe.map(n=>n>0?1:0),slots=limit-result.reduce((a,b)=>a+b,0);
    const weights=recipe.map((n,i)=>n-result[i]),sum=weights.reduce((a,b)=>a+b,0);
    const shares=weights.map(n=>n*slots/sum);
    shares.forEach((n,i)=>result[i]+=Math.floor(n));
    const order=[0,1,2].sort((a,b)=>(shares[b]%1)-(shares[a]%1));
    let extra=limit-result.reduce((a,b)=>a+b,0);
    for (const i of order) if (extra>0 && result[i]<recipe[i]) { result[i]++; extra--; }
    return result;
  }
  function recipesFor(stock,maximum,limit,rng) {
    const remaining=stock.slice(),total=remaining.reduce((a,b)=>a+b,0);
    const pairs=Math.min(Math.floor(total/2),total-Math.max(...remaining));
    const capacity=Math.min(maximum,pairs); if (capacity<1) return [];
    const count=1+Math.min(capacity-1,Math.floor(rng()*capacity)),recipes=[];
    for(let left=count;left>0;left--) {
      if(remaining.filter(n=>n>0).length<2)break;
      const desired=remaining.map(n=>Math.floor(n/left));
      const order=[0,1,2].sort((a,b)=>remaining[b]-remaining[a]);
      for(const i of order)if(desired.filter(n=>n>0).length<2 && desired[i]===0 && remaining[i]>0)desired[i]=1;
      const recipe=capRecipe(desired,limit); recipes.push(recipe);
      recipe.forEach((n,i)=>remaining[i]-=n);
    }
    return recipes;
  }
  function build(game,side) {
    const free=game.tiles.filter(t=>t.owner===side && t.type!=='base' && !t.factory && !game.hostile(t.id,side));
    if (!free.length) return;
    const cycle=side===1 && game.difficulty==='easy'?20:10;
    const income=game.getIncome(side).map(n=>Math.floor(n*10/cycle)),expense=game.getExpense(side);
    const demand=income.map((n,i)=>Math.max(0,n-expense[i]));
    for(const recipe of recipesFor(demand,free.length,side===1?15:Infinity,game.rng)) {
      const site=choose(free,game.rng);
      if(game.canPay(side,recipe) && game.buildFactory(side,site.id,recipe))free.splice(free.indexOf(site),1);
    }
  }
  function recruit(game,side) {
    game._refreshProductionWindow();
    const maximum=Math.min(3,game.productionLimit(side)-game.producedThisTurn[side]);
    if(maximum<1)return;
    for(const recipe of recipesFor(game.resources[side],maximum,side===1?15:Infinity,game.rng))if(!game.produceUnit(side,recipe))break;
  }
  function move(game,side) {
    const units=game.units.filter(u=>u.side===side);
    const threats=game.tiles.filter(t=>t.owner===side && game.hostile(t.id,side));
    const assigned=new Map();
    for (const u of units) if (u.path.length) assigned.set(u.destination,(assigned.get(u.destination)||0)+1);
    const home=side===0?14:20;
    for (const u of units) {
      if (game.inCombat(u)) continue;
      if (u.aiCommit!==null) {
        if (game.hostile(u.aiCommit,side)) continue;
        u.aiCommit=null;
      }
      const danger=threats.filter(t=>game.distance(u.tile,t.id)<=3).sort((a,b)=>game.distance(u.tile,a.id)-game.distance(u.tile,b.id));
      if (danger.length) { game.command([u.id],danger[0].id); u.aiCommit=danger[0].id; continue; }
      if (u.path.length) continue;
      const current=game.tiles[u.tile];
      if (current.owner!==side && current.capture?.side===side) continue;
      // The first AI tick can happen before a new arrival starts capturing.
      if (current.owner!==side && !game.hostile(u.tile,side)) continue;
      const candidates=game.tiles.filter(t=>t.owner!==side && t.id!==u.tile);
      candidates.sort((a,b)=> {
        const score=t=>game.distance(home,t.id)*3+game.distance(u.tile,t.id)+(assigned.get(t.id)||0)*5;
        return score(a)-score(b);
      });
      if (!candidates.length) continue;
      const target=candidates[0];
      game.command([u.id],target.id); assigned.set(target.id,(assigned.get(target.id)||0)+1);
      if (game.hostile(target.id,side)) u.aiCommit=target.id;
    }
  }
  function update(game,side=1) { if (game.result || (game.isTurnBased && side!==game.activeSide)) return; if(game.mode!=='turn') recruit(game,side); else build(game,side); move(game,side); }
  return {update};
});

