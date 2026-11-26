(function () {
  'use strict';
  const {Game,stats,validProductionRecipe}=window.BurgerGame;
  const {normalize,adjust}=window.BurgerRecipe, {describe:flagStyle}=window.BurgerFlags;
  const $=id=>document.getElementById(id);
  const board=$('board');
  const labels={base:'본진',bread:'빵',meat:'고기',vegetable:'야채'};
  const resourceColors={bread:'#e6ba70',meat:'#ee9691',vegetable:'#8fcca5',base:'#ccd9e6'};
  const teamColors=['#54b8f3','#f18290'];
  let game=new Game(), selected=new Set(), selectedTile=14, started=false, lastTime=performance.now(), lastPaint=0, resultShown=false;
  let pointer=null, drag=null, factoryTile=null, toastUntil=0, flagPositions=new Map(), aiPendingAt=0;
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clock=seconds=>`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
  const position=tile=>({x:25+tile.col*160+(tile.row%2)*80,y:65+tile.row*140});
  function toast(message) { $('toast').textContent=message; $('toast').classList.add('visible'); toastUntil=performance.now()+3000; }
  function replaceHTML(element,html) { if (element.innerHTML!==html) element.innerHTML=html; }
  function selectUnit(id,add=false) {
    const u=game.units.find(unit=>unit.id===id); if (!u) return;
    if (!add) selected.clear();
    if (add && selected.has(id)) selected.delete(id); else selected.add(id);
    selectedTile=u.tile; render();
  }
  function tileAt(point) {
    return game.tiles.find(t=>{const p=position(t); return point.x>=p.x && point.x<=p.x+112 && point.y>=p.y && point.y<=p.y+92;});
  }
  function localPoint(event) {
    const matrix=board.getScreenCTM();
    return new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  }
  function roadBetween(from,to) {
    const a=position(game.tiles[from]), b=position(game.tiles[to]);
    const ax=a.x+56, ay=a.y+46, bx=b.x+56, by=b.y+46;
    const length=Math.hypot(bx-ax,by-ay), ux=(bx-ax)/length, uy=(by-ay)/length;
    const edge=Math.min(56/Math.max(Math.abs(ux),1e-9),46/Math.max(Math.abs(uy),1e-9));
    return {ax,ay,bx,by,ux,uy,startX:ax+ux*(edge+9),startY:ay+uy*(edge+9),endX:bx-ux*(edge+9),endY:by-uy*(edge+9)};
  }
  function unitPoint(unit,index) {
    const p=position(game.tiles[unit.tile]), style=flagStyle(unit.recipe);
    const stationary=game.at(unit.tile).filter(u=>u.kind!=='fort'), maxSize=Math.max(...stationary.map(u=>flagStyle(u.recipe).width)), slots=Math.max(1,Math.floor(112/(maxSize+3)));
    if (game.isTurnBased || !unit.path.length || game.inCombat(unit)) return {x:p.x+5+(index%slots)*(maxSize+3),y:p.y-style.height-5-Math.floor(index/slots)*(maxSize+12),moving:false};
    const next=unit.path[0], road=roadBetween(unit.tile,next);
    const peers=game.at(unit.tile).filter(u=>u.path[0]===next && !game.inCombat(u)).sort((a,b)=>a.arrival-b.arrival);
    const slot=peers.findIndex(u=>u.id===unit.id), columns=Math.min(3,peers.length), rows=Math.ceil(peers.length/columns), spacingWidth=Math.max(...peers.map(u=>flagStyle(u.recipe).width),...game.at(next).filter(u=>u.kind!=='fort'&&u.path[0]===unit.tile).map(u=>flagStyle(u.recipe).width))+4;
    const along=Math.hypot(road.endX-road.startX,road.endY-road.startY);
    const spacing=spacingWidth*(Math.abs(road.ux)+Math.abs(road.uy));
    const progress=Math.min(1,Math.max(0,unit.moveProgress/game.moveDuration(unit)));
    const center=along*progress;
    const distance=center+(Math.floor(slot/columns)-(rows-1)/2)*spacing;
    const opposite=game.at(next).some(u=>u.path[0]===unit.tile && !game.inCombat(u));
    const directionOffset=opposite?spacing/2+1+(columns-1)*spacing/2:0;
    const lane=directionOffset+(slot%columns-(columns-1)/2)*spacing;
    const x=road.startX+road.ux*distance-road.uy*lane, y=road.startY+road.uy*distance+road.ux*lane;
    // The pole touches the road; logical occupancy still belongs to the source tile.
    return {x:x-style.width/2,y:y-style.height-5,moving:true,ux:road.ux,uy:road.uy};
  }
  function renderBoard() {
    const focusUnit=document.activeElement?.getAttribute('data-unit');
    const focusTile=document.activeElement?.getAttribute('data-tile');
    let html='<defs><pattern id="blocked" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M-2 2L2-2M0 8L8 0M6 10L10 6" stroke="#f18290" stroke-opacity=".15" stroke-width="2"/></pattern></defs>';
    for (const tile of game.tiles) for (const other of game.neighbors(tile.id)) if (tile.id<other) {
      const r=roadBetween(tile.id,other);
      const traffic=game.units.some(u=>u.path.length && !game.inCombat(u) && ((u.tile===tile.id && u.path[0]===other)||(u.tile===other && u.path[0]===tile.id)));
      html+=`<g class="road" data-road="${tile.id}-${other}" pointer-events="none"><line x1="${r.ax}" y1="${r.ay}" x2="${r.bx}" y2="${r.by}" stroke="#0c1520" stroke-width="17" stroke-linecap="round"/><line x1="${r.ax}" y1="${r.ay}" x2="${r.bx}" y2="${r.by}" stroke="${traffic?'#8da4bb':'#50657a'}" stroke-width="9" stroke-linecap="round"/><line x1="${r.ax}" y1="${r.ay}" x2="${r.bx}" y2="${r.by}" stroke="#243649" stroke-width="2" stroke-dasharray="4 6"/></g>`;
    }
    for (const u of game.units) if (selected.has(u.id) && u.path.length) {
      const points=[u.tile,...u.path].map(id=>{const p=position(game.tiles[id]); return `${p.x+56},${p.y+46}`;}).join(' ');
      const target=position(game.tiles[u.destination]);
      html+=`<polyline points="${points}" fill="none" stroke="${teamColors[u.side]}" stroke-width="5" stroke-dasharray="8 5" opacity=".95"/><circle cx="${target.x+56}" cy="${target.y+45}" r="11" stroke="${teamColors[u.side]}" stroke-width="2" fill="none"/>`;
    }
    for (const tile of game.tiles) {
      const {x,y}=position(tile), color=tile.owner===null?'#4b5b6b':teamColors[tile.owner];
      const fill=tile.owner===0?'#183449':tile.owner===1?'#3e2938':'#1d2937';
      const fort=game.forts.find(f=>f.tile===tile.id);
      const name=tile.type==='base'?(tile.baseSide===0?'아군 본진':'적 본진'):labels[tile.type];
      html+=`<g class="tile" role="button" tabindex="0" data-tile="${tile.id}" aria-label="${tile.id+1}번 ${name} 타일, ${tile.owner===null?'중립':tile.owner===0?'아군':'적'} 소유"><title>${tile.id+1}번 ${name} · ${tile.owner===null?'중립':tile.owner===0?'아군':'적'}</title><rect class="tile-shape" x="${x}" y="${y}" width="112" height="92" rx="7" fill="${fill}" stroke="${color}" stroke-width="${tile.owner===null?1.5:2}"/>`;
      if (tile.battle) html+=`<rect x="${x+2}" y="${y+2}" width="108" height="88" rx="6" fill="url(#blocked)"/><text x="${x+56}" y="${y+21}" text-anchor="middle" fill="#ffd2d7" font-size="14" font-weight="700">교전 중</text>`;
      else html+=`<text x="${x+10}" y="${y+19}" fill="#8599ad" font-size="12">${String(tile.id+1).padStart(2,'0')}</text>`;
      if (tile.type==='base') {
        html+=`${game.mode!=='turn'?'':`<path d="M${x+39} ${y+43}h34v16h-34zM${x+35} ${y+42}l21-16 21 16z" fill="${teamColors[tile.baseSide]}" opacity=".9"/>`}<text x="${x+56}" y="${y+79}" text-anchor="middle" fill="#ecf4fc" font-size="14" font-weight="700">${name}</text>`;
      } else {
        html+=`<circle cx="${x+42}" cy="${y+74}" r="5" fill="${resourceColors[tile.type]}"/><text x="${x+53}" y="${y+79}" fill="${resourceColors[tile.type]}" font-size="15" font-weight="700">${name}</text>`;
        if (tile.factory) {
          const f=tile.factory, producing=f.progress!==null && !game.hostile(tile.id,f.side), fColor=producing?teamColors[f.side]:'#f16e80';
          html+=`<rect x="${x+12}" y="${y+28}" width="88" height="28" rx="4" fill="#101c29" stroke="${fColor}" stroke-width="${producing?1.5:2.5}"/><text x="${x+56}" y="${y+47}" text-anchor="middle" fill="${fColor}" font-size="14">${escape(f.symbol)} ${f.progress===null?'대기':game.isTurnBased?'다음 턴':f.progress.toFixed(1)+'초'}</text>`;
          if (f.progress!==null) html+=`<rect x="${x+13}" y="${y+55}" width="${86*f.progress/10}" height="3" fill="${fColor}"/>`;
        }
      }
      if (fort) {
        const fColor=teamColors[fort.side];
        html+=`<path data-fort="${fort.id}" role="img" aria-label="${fort.side===0?'아군':'적'} 요새, 공격력 ${fort.attack}, 체력 ${fort.hp}/${fort.maxHp}, 이동 불가" d="M${x+29} ${y+55}V${y+28}h10v9h10v-9h14v9h10v-9h10v27Z" fill="${fColor}" stroke="#d6e9f6" stroke-width="1.2"><title>${fort.side===0?'아군':'적'} 요새 · 공격력 ${fort.attack} · 체력 ${fort.hp}/${fort.maxHp} · 이동 불가 · 남은 공격 ${fort.attackRemaining}/2</title></path><path d="M${x+51} ${y+55}v-11h10v11" fill="#111c28"/><text x="${x+56}" y="${y+67}" text-anchor="middle" fill="${fColor}" font-size="11">${fort.hp}/${fort.maxHp}</text>`;
      } else if (game.mode!=='turn' && tile.fortBuilt) html+=`<text x="${x+56}" y="${y+51}" text-anchor="middle" fill="#8c98a7" font-size="11">요새 파괴</text>`;
      if (tile.capture) {
        html+=`<rect x="${x+4}" y="${y+85}" width="104" height="4" rx="2" fill="#0e1822"/><rect x="${x+4}" y="${y+85}" width="${104*tile.capture.progress/10}" height="4" rx="2" fill="${teamColors[tile.capture.side]}"/><text x="${x+107}" y="${y+19}" text-anchor="end" fill="${teamColors[tile.capture.side]}" font-size="12">${Math.floor(tile.capture.progress*10)}%</text>`;
      }
      if (tile.id===selectedTile) html+=`<rect x="${x-4}" y="${y-4}" width="120" height="100" rx="10" fill="none" stroke="#edbd62" stroke-width="2" stroke-dasharray="5 4"/>`;
      html+='</g>';
    }
    flagPositions=new Map(); let minY=0;
    for (const tile of game.tiles) {
      const occupants=game.at(tile.id).filter(u=>u.kind!=='fort').sort((a,b)=>a.side-b.side||a.arrival-b.arrival);
      occupants.forEach((u,index)=>{
        const p=unitPoint(u,index), health=Math.max(0,u.hp/u.maxHp), color=teamColors[u.side], chosen=selected.has(u.id);
        const shape=flagStyle(u.recipe),w=shape.width,h=shape.height,cx=p.x+w/2,cy=p.y+h/2,poleX=p.x+(p.moving?w/2:0),poleBottom=p.y+h+5;
        minY=Math.min(minY,p.y-12); flagPositions.set(u.id,{x:cx,y:cy});
        const points=shape.points.map(([x,y])=>(p.x+x)+','+(p.y+y)).join(' '),clip='health-'+u.id;
        html+=`<g class="unit${p.moving?' moving':''}" tabindex="0" role="button" data-unit="${u.id}" data-shape="${shape.shape}" aria-label="${u.side===0?'아군':'적'} 유닛 ${u.id}, 배합 ${u.recipe.join('/')}, 체력 ${u.hp}/${u.maxHp}${game.isTurnBased?', 남은 이동력 '+u.moveRemaining+'/'+u.speed:''}"><title>${u.side===0?'아군':'적'} #${u.id} · ${u.recipe.join('/')} · 공격 ${u.attack} · 체력 ${u.hp}/${u.maxHp} · 이동 ${u.speed}${game.mode==='hq-turn'?' · 남은 공격 '+u.attackRemaining+'/2':''}</title><line x1="${poleX}" y1="${p.y-2}" x2="${poleX}" y2="${poleBottom}" stroke="${chosen?'#edbd62':color}" stroke-width="2"/><rect x="${p.x}" y="${p.y}" width="${w}" height="${h}" fill="transparent"/><clipPath id="${clip}"><rect x="${p.x}" y="${p.y+h*(1-health)}" width="${w}" height="${h*health}"/></clipPath><polygon points="${points}" fill="#0b141f"/><polygon points="${points}" fill="${color}" clip-path="url(#${clip})"/><polygon class="flag-outline" points="${points}" fill="none" stroke="${chosen?'#ffe0a0':color}" stroke-width="${chosen?3:1.4}"/><text x="${cx-(shape.tier===1?2:0)}" y="${p.y+h*.67}" text-anchor="middle" fill="#0c1925" stroke="#d5e4ef" stroke-width=".25" font-size="${u.symbol?.length>1?9:11}" font-weight="900">${escape(u.symbol||'')}</text>${game.isTurnBased?`<text x="${cx}" y="${p.y-5}" text-anchor="middle" fill="${color}" stroke="#0b141f" stroke-width="2" paint-order="stroke" font-size="9">${u.moveRemaining}/${u.speed}</text>`:''}${chosen&&!game.isTurnBased?`<circle cx="${cx}" cy="${p.y-7}" r="3" fill="#edbd62"/>`:''}${p.moving?`<path d="M-5 -4L5 0L-5 4Z" transform="translate(${cx+p.ux*11} ${poleBottom+p.uy*11}) rotate(${Math.atan2(p.uy,p.ux)*180/Math.PI})" fill="${color}"/>`:''}</g>`;

      });
    }
    if (drag) html+=`<rect x="${Math.min(drag.x0,drag.x1)}" y="${Math.min(drag.y0,drag.y1)}" width="${Math.abs(drag.x1-drag.x0)}" height="${Math.abs(drag.y1-drag.y0)}" fill="#54b8f326" stroke="#8bd4ff" stroke-width="1.5"/>`;
    board.setAttribute('viewBox',`0 ${Math.floor(minY)} 1200 ${760-Math.floor(minY)}`);
    replaceHTML(board,html);
    if (focusUnit) board.querySelector(`[data-unit="${focusUnit}"]`)?.focus({preventScroll:true});
    else if (focusTile) board.querySelector(`[data-tile="${focusTile}"]`)?.focus({preventScroll:true});
  }
  function renderTileInfo() {
    const tile=game.tiles[selectedTile];
    if (!tile) return;
    const owner=tile.owner===null?'중립':tile.owner===0?'아군':'적';
    let html=`<div class="tile-title">${selectedTile+1}번 · ${labels[tile.type]}</div><div class="tile-meta"><span class="pill ${tile.owner===1?'enemy':tile.owner===null?'neutral':''}">${owner} 영토</span>${tile.capture?`<span class="subtle">점령 ${tile.capture.progress.toFixed(1)} / 10초</span>`:''}</div>`;
    const fort=game.forts.find(f=>f.tile===selectedTile);
    if (fort) html+=`<div class="production-label"><b>${fort.side===0?'아군':'적'} 요새 · 이동 불가</b><br>공격력 ${fort.attack} · 체력 ${fort.hp} / ${fort.maxHp}<br>${game.mode==='hq-turn'?'남은 공격 '+fort.attackRemaining+' / 2':'5초마다 공격'}</div><p class="subtle">파괴되면 같은 소유권에서는 다시 지어지지 않습니다.</p>`;
    else if (game.mode!=='turn' && tile.fortBuilt) html+='<p class="subtle">요새 파괴 · 소유권이 바뀌어 다시 점령될 때 새 요새가 생깁니다.</p>';
    if (tile.factory) {
      const f=tile.factory, active=f.progress!==null&&!game.hostile(tile.id,f.side);
      html+=`<div class="production-label"><b>${escape(f.symbol)} 공장 · ${f.recipe.join(' / ')}</b><br>${f.progress===null?'자원 확보 대기':active?(game.isTurnBased?'다음 자기 턴 시작에 완성':'생산 중 · '+f.progress.toFixed(1)+' / 10초'):'생산 정지 · '+f.progress.toFixed(1)+' / 10초'}</div><div class="tiny-progress"><i style="width:${(f.progress||0)*10}%"></i></div><p class="subtle">다음 생산비 · ${f.recipe.join(' / ')}</p>`;
    } else if (tile.type==='base') html+=game.isTurnBased?'<p class="empty-message">자기 턴 시작에 빵·고기·야채를 각 1개씩 제공합니다. 적이 머물면 적의 다음 자기 턴 시작에 본진이 점령되어 즉시 승패가 결정됩니다.</p>':`<p class="empty-message">현재 본진 수입 · ${Array(3).fill(1+Math.floor(game.time/120)).join(' / ')} (10초 기준). 2분마다 각 1개씩 증가합니다. 적이 10초 점령하면 승패가 결정됩니다.</p>`;
    else html+=`<p class="empty-message">${tile.owner===0?(game.mode!=='turn'?'안전한 점령지에서 자원을 얻습니다. 유닛은 본진에서 직접 생산합니다.':'안전한 점령지에서 자원을 얻고<br>공장을 건설할 수 있습니다.'):game.isTurnBased?'목적지에 머물면 다음 자기 턴 시작에 점령합니다.':'유닛이 10초 머무르면 점령합니다.'}</p>`;
    replaceHTML($('tile-info'),html);
    $('build-button').hidden=game.mode!=='turn' || Boolean(tile.factory) || tile.type==='base';
    $('build-button').disabled=!started || Boolean(game.result) || (game.isTurnBased && game.activeSide!==0) || tile.owner!==0 || game.hostile(tile.id,0);
    $('demolish-button').hidden=!tile.factory || tile.factory.side!==0;
    $('demolish-button').disabled=Boolean(game.result) || (game.isTurnBased && game.activeSide!==0);
  }
  function renderUnits() {
    const units=game.units.filter(u=>selected.has(u.id));
    selected=new Set(units.map(u=>u.id)); $('selected-count').textContent=`${units.length}기`;
    let html='';
    if (units.length===1) {
      const u=units[0];
      html=`<p class="unit-recipe">${u.side===0?'아군':'적'} #${u.id} ${escape(u.symbol||'빈 깃발')} · 빵/고기/야채 ${u.recipe.join('/')}</p><div class="stat-grid"><div><span>공격력</span><strong>${u.attack}</strong></div><div><span>체력</span><strong>${u.hp} / ${u.maxHp}</strong></div><div><span>${game.isTurnBased?'남은 이동력':'이동력'}</span><strong>${game.isTurnBased?u.moveRemaining+' / '+u.speed:u.speed}</strong></div><div><span>분류</span><strong>${u.tank?'탱커':'일반'}</strong></div>${game.mode==='hq-turn'?`<div><span>남은 공격</span><strong>${u.attackRemaining} / 2</strong></div>`:''}</div>`;
    } else if (units.length>1) html=`<div class="unit-list">${units.map(u=>`<button data-select-unit="${u.id}">${u.side===0?'아군':'적'} #${u.id} · ${escape(u.symbol||'빈 깃발')} · ${u.recipe.join('/')}${game.isTurnBased?' · 이동 '+u.moveRemaining+'/'+u.speed:''}${game.mode==='hq-turn'?' · 공격 '+u.attackRemaining+'/2':''}</button>`).join('')}</div>`;
    else {
      const local=game.at(selectedTile).filter(u=>u.side===0 && u.kind!=='fort');
      html=local.length?`<p class="subtle">이 타일의 아군을 선택하세요.</p><div class="unit-list">${local.map(u=>`<button data-select-unit="${u.id}">아군 #${u.id} · ${escape(u.symbol||'빈 깃발')} · ${u.recipe.join('/')}${game.isTurnBased?' · 이동 '+u.moveRemaining+'/'+u.speed:''}${game.mode==='hq-turn'?' · 공격 '+u.attackRemaining+'/2':''}</button>`).join('')}</div>`:'<p class="empty-message">깃발 클릭 또는 드래그로 유닛을 선택하세요.</p>';
    }
    replaceHTML($('unit-info'),html);
    const friendly=units.filter(u=>u.side===0).length;
    $('selection-caption').textContent=units.length?`아군 ${friendly}기${units.length>friendly?' · 적 '+(units.length-friendly)+'기':''} 선택됨`:'아군 깃발을 클릭해 유닛을 선택하세요.';
  }
  function recipe() { return [0,1,2].map(i=>$(`recipe-${i}`).value.trim()===''?NaN:Number($(`recipe-${i}`).value)); }
  function updateFactoryDialog() {
    if (!$('factory-dialog').open) return;
    for(let i=0;i<3;i++) {
      const stock=game.resources[0][i],input=$('recipe-'+i),wasDisabled=input.disabled;
      $('recipe-stock-'+i).textContent=String(stock);input.disabled=stock<1;input.setAttribute('min','0');input.setAttribute('max',String(stock));
      if(stock<1)input.value='0';else if(wasDisabled || input.value.trim()!=='')input.value=String(normalize(input.value,stock));
      const n=Number(input.value);$('recipe-up-'+i).disabled=stock<1 || n>=stock;$('recipe-add5-'+i).disabled=stock<1 || n>=stock;$('recipe-down-'+i).disabled=stock<1 || n<=0;
    }
    const r=recipe(), valid=validProductionRecipe(r), tile=game.tiles[factoryTile], manual=game.mode!=='turn';
    $('confirm-factory').textContent=manual?'생산 완료 · 1기':'공장 건설';
    $('factory-timing-note').textContent=manual?'재료 1회분을 지불해 본진에 1기를 즉시 생산하고 바로 이동할 수 있습니다.':game.isTurnBased?'설치비는 배합 1회분입니다. 첫 유닛은 추가 비용 없이 다음 자기 턴 시작에 완성됩니다.':'설치비는 배합 1회분입니다. 첫 유닛은 추가 비용 없이 10초 뒤 완성됩니다.';
    $('factory-clock-note').textContent=game.isTurnBased?'배합을 생각하는 동안에는 턴이 진행되지 않습니다.':'이 창을 열어도 전장과 자원 수입은 계속 진행됩니다.';
    if (valid) { const s=stats(r); $('recipe-preview').innerHTML=`<span>공격력<b>${s.attack}</b></span><span>체력<b>${s.maxHp}</b></span><span>이동력<b>${s.speed}</b></span><span>분류<b>${s.tank?'탱커':'일반'}</b></span>`; }
    else $('recipe-preview').textContent='두 종류 이상의 재료를 넣으세요. 한 재료는 0개로 둘 수 있습니다.';
    const safe=tile?.owner===0 && (manual?tile.baseSide===0:!tile.factory && tile.type!=='base') && !game.hostile(factoryTile,0) && !game.result && (!game.isTurnBased || game.activeSide===0);
    const available=game.mode!=='hq-turn' || game.producedThisTurn[0]<3;
    const affordable=valid && game.canPay(0,r);
    $('confirm-factory').disabled=!safe || !affordable || !available;
    $('factory-feedback').textContent=!available?'이번 턴 생산 한도 3기를 모두 사용했습니다.':!safe?(manual?'현재 본진에서 생산할 수 없습니다.':'현재 이 타일에는 건설할 수 없습니다.'):!valid?'유효한 재료 수량을 입력하세요.':!affordable?`자원 부족 · 현재 ${game.resources[0].join(' / ')}`:` ${manual?'생산비':'설치비'} ${r.join(' / ')} · 합계 ${r.reduce((a,b)=>a+b,0)}개${game.mode==='hq-turn'?' · 남은 '+(3-game.producedThisTurn[0])+'회':''}`.trim();
  }
  function render() {
    const income=game.getIncome(0), expense=game.getExpense(0), flow=game.getResourceFlow(0);
    for (let i=0;i<3;i++) { $(`stock-${i}`).textContent=game.resources[0][i]; $(`flow-${i}`).textContent=`${game.isTurnBased?'이번 내 턴':'최근10초'} +${flow.earned[i]} / −${flow.spent[i]} · 순 ${flow.earned[i]-flow.spent[i]>=0?'+':''}${flow.earned[i]-flow.spent[i]}\n예정 +${income[i]}${game.mode!=='turn'?' · 수동 생산':' / 생산 수요 −'+expense[i]}`; }
    $('clock').textContent=game.isTurnBased?game.turnNumber+'턴':clock(game.time);
    $('mode-label').textContent=game.mode==='hq-turn'?'본진 생산 턴제':game.isTurnBased?'공장 턴제':'실시간';
    $('hq-production-panel').hidden=game.mode==='turn';
    $('production-count').textContent=game.mode==='realtime'?'유저 생산 제한 없음':game.producedThisTurn[0]+' / 3기';
    $('produce-button').textContent=game.mode==='realtime'?'유닛 생산':'유닛 생산 · 남은 '+(3-game.producedThisTurn[0])+'회';
    $('produce-button').disabled=!started || Boolean(game.result) || (game.isTurnBased && game.activeSide!==0) || (game.mode==='hq-turn'&&game.producedThisTurn[0]>=3) || game.resources[0].filter(n=>n>0).length<2 || game.tiles[14].owner!==0 || game.hostile(14,0);
    $('turn-label').hidden=!game.isTurnBased; $('turn-label').textContent=game.activeSide===0?'유저 차례':'AI 차례';
    $('end-turn-button').hidden=!game.isTurnBased; $('end-turn-button').disabled=!started || Boolean(game.result) || game.activeSide!==0;
    $('end-turn-button').textContent=game.activeSide===0?'턴 종료':'AI 진행 중…';
    $('income-heading').textContent='다음 자원 수입';
    $('income-note').textContent=game.isTurnBased?'자기 턴 시작에 경제 진행':'실제 수입·지출은 최근 10초';
    $('help-result-rules').textContent=game.isTurnBased?(game.mode==='hq-turn'?'':'붉은 공장 테두리: 생산하지 않는 상태. ')+'본진에 머문 뒤 해당 진영 턴 시작에 점령되면 즉시 승패가 결정됩니다.':'양측 본진 점령 차이 0.5초 이내는 유저 승리입니다.';
    $('help-production-title').textContent=game.mode!=='turn'?'본진 유닛 생산':'공장 건설';
    $('help-production-description').textContent=game.mode==='realtime'?'본진에서 배합 후 즉시 1기 생산. 유저 생산 제한 없음, AI는 10초마다 최대 3기. 두 종류 이상 배합, 한 재료는 0개 가능.':game.mode==='hq-turn'?'유닛 생산 버튼 → 매번 재료 배분 → 생산 완료. 본진에 즉시 1기, 자기 턴당 최대 3기. 자동 생산 없음.':'점령한 안전한 자원 타일 클릭 후 공장 건설';
    $('help-recipe-description').textContent=(game.mode!=='turn'?'생산할 때마다 배합을 새로 지정합니다.':'기존 공장을 철거하고 새 배합으로 건설')+' 두 종류 이상의 재료가 필요합니다. 야채가 1/3 초과이면 탱커, 빵 3개마다 이동력 +1(최대 4). AI 배합 합계는 최대 15입니다.';
    $('help-turn-rules').textContent=game.mode==='hq-turn'?'본진 생산 턴제: 우클릭 즉시 이동하고 적이 남으면 그 타일에서 멈춥니다. 현재 턴 진영만 유닛별 최대 2회 공격하며 상대는 반격하지 않습니다. 증원은 새로 온 유닛만 공격하고 기존 병력의 횟수는 늘어나지 않습니다. 다음 자기 턴 시작에 교전 중인 아군과 요새가 각자 2회 공격합니다. 점령 시 일반 요새 10/200, 본진 요새 10/200이 생깁니다. 요새는 이동할 수 없고 파괴 후 같은 소유권에서는 재건하지 않습니다. 남은 이동력·공격 횟수는 정보창에서 확인하세요. 자기 턴 시작에 자원·점령을 반영합니다.':game.isTurnBased?'공장 턴제: 이동을 예약하고 턴 종료로 실행합니다. 자기 턴 시작에 자원·공장 생산·점령을 반영합니다. 전투는 해당 턴에 끝나며 승자는 남은 이동을 계속합니다.':'실시간: 본진 즉시 생산·점령 요새. 즉시 첫 공격 후 5초마다 양측이 공격합니다. 요새는 모든 병력 뒤에 마지막으로 피격됩니다. 본진 수입은 2분마다 각 1개씩 증가합니다.';
    $('victory-hint').textContent=game.isTurnBased?'본진에 머물러 다음 자기 턴 시작에 점령':'적 본진 10초 점령 · 승리';
    $('income-countdown').textContent=game.isTurnBased?'다음 내 턴':Math.max(0,game.nextIncome[0]-game.time).toFixed(1)+'초';
    $('difficulty-label').textContent=game.difficulty==='easy'?'이지':'일반';
    const army=[0,1].map(side=>game.units.filter(u=>u.side===side).length);
    const forts=[0,1].map(side=>game.forts.filter(f=>f.side===side).length);
    const land=[0,1].map(side=>game.tiles.filter(t=>t.owner===side).length);
    $('board-summary').textContent=`아군 ${army[0]}기 · 영토 ${land[0]}칸${game.mode!=='turn'?' · 요새 '+forts[0]+'개':''} / 적 ${army[1]}기 · 영토 ${land[1]}칸${game.mode!=='turn'?' · 요새 '+forts[1]+'개':''}`;
    renderBoard(); renderTileInfo(); renderUnits(); updateFactoryDialog();
    replaceHTML($('event-log'),game.events.slice(0,8).map(e=>`<li><span class="event-time">${clock(e.time)}</span>${escape(e.message)}</li>`).join('')||'<li class="subtle">첫 영토를 확보하세요.</li>');
    if (game.result && !resultShown) {
      resultShown=true; $('factory-dialog').close(); $('help-dialog').close(); $('start-dialog').close();
      $('result-title').textContent=game.result.winner===0?'승리했습니다!':'본진을 빼앗겼습니다.';
      $('result-title').className=game.result.winner===0?'win-title':'lose-title';
      $('result-description').textContent=game.result.simultaneous?'양측 본진 점령 시각의 차이가 0.5초 이내이므로 유저 승리입니다.':game.result.winner===0?'적 본진 점령에 성공했습니다.':'적이 아군 본진을 점령했습니다.';
      $('result-dialog').showModal();
    }
  }
  function begin() {
    game=new Game({difficulty:$('difficulty').value,mode:$('game-mode').value}); aiPendingAt=0; started=true; resultShown=false; selected=new Set([game.units[0].id]); selectedTile=14; drag=null; pointer=null;
    $('start-dialog').close(); $('result-dialog').close(); game.log('게임 시작 · 아군 깃발을 선택하고 자원 타일을 우클릭하세요.');
    lastTime=performance.now(); render();
  }
  function updateModeDescription() {
    const mode=$('game-mode').value, turn=mode!=='realtime', manual=mode!=='turn';
    $('mode-description').textContent=mode==='realtime'?'본진 즉시 생산 · 점령 요새 · 5초 공격 · 2분마다 본진 수입 증가':manual?'본진에서 배합해 즉시 생산 · 턴당 최대 3기 · 점령 요새 · 자기 진영만 각자 2회 공격':turn?'공장 자동 생산 · 이동 예약 후 턴 종료로 실행 · 유저 선턴':'양측이 실시간으로 이동·생산·전투합니다.';
    $('start-capture-tip').textContent=turn?'2. 도착해 머물면 다음 자기 턴 시작에 점령합니다.':'2. 도착 후 10초 머무르면 내 영토가 됩니다.';
    $('start-production-tip').textContent=manual?'3. 유닛 생산 버튼에서 재료를 배분하고 생산 완료를 누르세요.':'3. 점령한 타일을 클릭해 공장을 건설하세요.';
  }
  function openStart() { if ($('result-dialog').open) $('result-dialog').close(); $('start-dialog').showModal(); }
  $('start-button').addEventListener('click',begin);
  $('game-mode').addEventListener('change',updateModeDescription);
  $('end-turn-button').addEventListener('click',()=>{
    if (!started || game.result || !game.isTurnBased || game.activeSide!==0) return;
    game.endTurn(0); aiPendingAt=performance.now()+400; render();
  });
  $('new-game-button').addEventListener('click',openStart);
  $('start-dialog').addEventListener('cancel',event=>{if(!started) event.preventDefault();});
  $('help-button').addEventListener('click',()=>$('help-dialog').showModal());
  $('close-help').addEventListener('click',()=>$('help-dialog').close());
  $('replay-button').addEventListener('click',openStart);
  $('view-board-button').addEventListener('click',()=>$('result-dialog').close());
  $('build-button').addEventListener('click',()=>{
    factoryTile=selectedTile; $('factory-location').textContent=`${factoryTile+1}번 타일 · 공장 건설`;
    [0,1,2].forEach(i=>$(`recipe-${i}`).value='1'); $('factory-dialog').showModal(); updateFactoryDialog();
  });
  $('produce-button').addEventListener('click',()=>{
    if(game.mode==='turn' || $('produce-button').disabled)return;
    factoryTile=14; $('factory-location').textContent='아군 본진 · 유닛 생산';
    [0,1,2].forEach(i=>$(`recipe-${i}`).value='1'); $('factory-dialog').showModal(); updateFactoryDialog();
  });
  $('close-factory').addEventListener('click',()=>$('factory-dialog').close());
  [0,1,2].forEach(i=>{
    const input=$('recipe-'+i);
    const change=delta=>{const value=adjust(input.value,delta,game.resources[0][i]);input.value=value===null?'':String(value);updateFactoryDialog();};
    $('recipe-up-'+i).addEventListener('click',()=>change(1));$('recipe-down-'+i).addEventListener('click',()=>change(-1));$('recipe-add5-'+i).addEventListener('click',()=>change(5));
    input.addEventListener('input',updateFactoryDialog);input.addEventListener('change',()=>{const value=normalize(input.value,game.resources[0][i]);input.value=value===null?'':String(value);updateFactoryDialog();});
  });
  $('confirm-factory').addEventListener('click',()=>{
    if(game.mode!=='turn') {
      const unit=game.produceUnit(0,recipe());
      if(unit){$('factory-dialog').close();selectUnit(unit.id);toast('본진에서 1기를 생산했습니다. 즉시 이동할 수 있습니다.');}else toast(game.lastError);
    } else if(game.buildFactory(0,factoryTile,recipe())){$('factory-dialog').close();toast(game.isTurnBased?'공장을 건설했습니다. 다음 내 턴 시작에 첫 유닛이 완성됩니다.':'공장을 건설했습니다. 10초 뒤 첫 유닛이 완성됩니다.');}else toast(game.lastError);
    render();
  });
  $('demolish-button').addEventListener('click',()=>{if(game.demolishFactory(0,selectedTile))toast('공장을 철거했습니다. 사용한 자원은 환급되지 않습니다.');render();});
  $('unit-info').addEventListener('click',event=>{const button=event.target.closest('[data-select-unit]');if(button)selectUnit(Number(button.dataset.selectUnit),event.shiftKey);});
  board.addEventListener('pointerdown',event=>{
    if(event.button!==0 || !started || document.querySelector('dialog[open]'))return;
    const p=localPoint(event), unit=event.target.closest('[data-unit]'), tile=event.target.closest('[data-tile]');
    pointer={x:p.x,y:p.y,clientX:event.clientX,clientY:event.clientY,unit:unit?Number(unit.dataset.unit):null,tile:tile?Number(tile.dataset.tile):null,shift:event.shiftKey};
    board.setPointerCapture(event.pointerId); event.preventDefault();
  });
  board.addEventListener('pointermove',event=>{
    if(!pointer)return; const p=localPoint(event);
    if(!drag && Math.hypot(event.clientX-pointer.clientX,event.clientY-pointer.clientY)>5)drag={x0:pointer.x,y0:pointer.y,x1:p.x,y1:p.y};
    if(drag){drag.x1=p.x;drag.y1=p.y;renderBoard();}
  });
  board.addEventListener('pointerup',event=>{
    if(!pointer || event.button!==0)return;
    if(drag){
      const rect={left:Math.min(drag.x0,drag.x1),right:Math.max(drag.x0,drag.x1),top:Math.min(drag.y0,drag.y1),bottom:Math.max(drag.y0,drag.y1)};
      const within=p=>Boolean(p)&&p.x>=rect.left&&p.x<=rect.right&&p.y>=rect.top&&p.y<=rect.bottom;
      if(!pointer.shift)selected.clear();
      for(const u of game.units.filter(u=>u.side===0)){const p=position(game.tiles[u.tile]), flag=flagPositions.get(u.id);if(flag&&(within(flag)||((game.isTurnBased||!u.path.length||game.inCombat(u))&&within({x:p.x+56,y:p.y+46}))))selected.add(u.id);}
      const first=game.units.find(u=>selected.has(u.id));if(first)selectedTile=first.tile;
    }else if(pointer.unit!==null)selectUnit(pointer.unit,pointer.shift);
    else {if(!pointer.shift)selected.clear();if(pointer.tile!==null)selectedTile=pointer.tile;}
    pointer=null;drag=null;if(board.hasPointerCapture(event.pointerId))board.releasePointerCapture(event.pointerId);render();
  });
  board.addEventListener('pointercancel',()=>{pointer=null;drag=null;render();});
  board.addEventListener('contextmenu',event=>{
    event.preventDefault();if(!started||game.result)return;
    if(game.isTurnBased&&game.activeSide!==0){toast('AI 턴입니다. 잠시 기다려 주세요.');return;}
    const tile=tileAt(localPoint(event))||game.tiles[game.units.find(u=>u.id===Number(event.target.closest('[data-unit]')?.dataset.unit))?.tile];
    if(!tile)return;
    const ids=game.units.filter(u=>u.side===0&&selected.has(u.id)).map(u=>u.id);
    if(!ids.length){toast('이동할 아군 깃발을 먼저 선택하세요.');return;}
    const count=game.command(ids,tile.id);
    toast(count?`${count}기 · ${tile.id+1}번 타일로 ${game.mode==='turn'?'이동 예약':game.mode==='hq-turn'?'남은 이동력만큼 이동':'이동합니다'}.`:'교전 중인 유닛은 후퇴할 수 없습니다.');render();
  });
  board.addEventListener('keydown',event=>{
    if(event.key!=='Enter'&&event.key!==' ')return;event.preventDefault();
    const unit=event.target.closest('[data-unit]'), tile=event.target.closest('[data-tile]');
    if(unit)selectUnit(Number(unit.dataset.unit),event.shiftKey);
    else if(tile){selectedTile=Number(tile.dataset.tile);selected.clear();render();}
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector('dialog[open]')){selected.clear();render();}});
  function frame(now){
    if(started&&!game.result){
      if(game.mode==='realtime')game.step(Math.max(0,(now-lastTime)/1000));
      else if(game.activeSide===1){
        if(!aiPendingAt)aiPendingAt=now+400;
        else if(now>=aiPendingAt){game.endTurn(1);aiPendingAt=0;render();}
      }
    }
    lastTime=now;
    if(now-lastPaint>=100){render();lastPaint=now;}
    if(toastUntil&&now>toastUntil){$('toast').classList.remove('visible');toastUntil=0;}
    requestAnimationFrame(frame);
  }
  window.addEventListener('error',event=>{toast('실행 오류: '+event.message);});
  updateModeDescription();render();$('start-dialog').showModal();requestAnimationFrame(frame);
})();




