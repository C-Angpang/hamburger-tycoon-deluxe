(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.BurgerRecipe=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function normalize(value,stock){if(!Number.isSafeInteger(stock)||stock<0)return null;const n=Number(value);return Math.min(stock,Math.max(0,Number.isFinite(n)?Math.floor(n):0));}
function adjust(value,delta,stock){const n=normalize(value,stock);return n===null?null:normalize(n+delta,stock);}
return {normalize,adjust};
});
