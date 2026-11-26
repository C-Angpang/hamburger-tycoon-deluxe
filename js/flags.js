(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.BurgerFlags=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function describe(recipe){const total=recipe.reduce((a,b)=>a+b,0),tier=total<=3?1:total<=8?2:total<=15?3:4,width=[18,23,28,34][tier-1],height=width,shape=['triangle','square','pentagon','star'][tier-1];let points;
if(tier===1)points=[[0,0],[width,height/2],[0,height]];
else if(tier===2)points=[[0,0],[width,0],[width,height],[0,height]];
else points=Array.from({length:tier===4?10:5},(_,i)=>{const angle=-Math.PI/2+i*2*Math.PI/(tier===4?10:5),radius=width/2*(tier===4&&i%2?.43:1);return [width/2+Math.cos(angle)*radius,height/2+Math.sin(angle)*radius];});
return {tier,shape,width,height,points};}
return {describe};
});
