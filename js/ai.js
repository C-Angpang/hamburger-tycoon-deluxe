(function (root, factory) {
  'use strict';
  const api=factory(); if (typeof module==='object' && module.exports) module.exports=api; root.BurgerAI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function () {
  'use strict';
  function choose(list,rng) { return list[Math.min(list.length-1,Math.floor(rng()*list.length))]; }
  function build(game,side) {
    const free=game.tiles.filter(t=>t.owner===side && t.type!=='base' && !t.factory && !game.hostile(t.id,side));
    if (!free.length) return;
    const cycle=side===1 && game.difficulty==='easy'?20:10;
    const income=game.getIncome(side).map(n=>Math.floor(n*10/cycle)), expense=game.getExpense(side);
    const demand=income.map((n,i)=>Math.max(0,n-expense[i]));
    const total=demand.reduce((a,b)=>a+b,0); if (!total) return;
    const recipes=[];
    // Equal income usually yields equal recipes; unequal income can be split freely.
    if (demand.every(n=>n===demand[0]) && demand[0]>0 && game.rng()<0.7) {
      const count=1+Math.floor(game.rng()*Math.min(free.length,demand[0]));
      const shares=Array(count).fill(0);
      for (let i=0;i<demand[0];i++) shares[i<count?i:Math.floor(game.rng()*count)]++;
      recipes.push(...shares.map(n=>[n,n,n]));
    } else {
      const count=1+Math.floor(game.rng()*Math.min(free.length,total));
      const tokens=demand.flatMap((n,i)=>Array(n).fill(i));
      for (let i=tokens.length-1;i>0;i--) { const j=Math.floor(game.rng()*(i+1)); [tokens[i],tokens[j]]=[tokens[j],tokens[i]]; }
      for (let i=0;i<count;i++) recipes.push([0,0,0]);
      tokens.forEach((kind,i)=>recipes[i<count?i:Math.floor(game.rng()*count)][kind]++);
    }
    const sites=free.slice();
    for (const recipe of recipes) {
      if (!sites.length) break;
      const site=choose(sites,game.rng);
      if (game.canPay(side,recipe) && game.buildFactory(side,site.id,recipe)) sites.splice(sites.indexOf(site),1);
    }
  }
  function recruit(game,side) {
    const stock=game.resources[side], positive=stock.filter(n=>n>0);
    if (!positive.length || game.producedThisTurn[side]>=3) return;
    const maximum=Math.min(3-game.producedThisTurn[side],...positive);
    const count=1+Math.min(maximum-1,Math.floor(game.rng()*maximum));
    for (let left=count;left>0;left--) {
      const recipe=game.resources[side].map(n=>Math.floor(n/left));
      if (!game.produceUnit(side,recipe)) break;
    }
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
  function update(game,side=1) { if (game.result || (game.isTurnBased && side!==game.activeSide)) return; if(game.mode==='hq-turn') recruit(game,side); else build(game,side); move(game,side); }
  return {update};
});

