/**
 * Navegadores que bloqueiam o armazenamento lançam erro ao simplesmente acessá-lo, o
 * que derrubava a loja inteira. Este trecho roda antes dos pacotes da página e troca
 * o armazenamento inacessível por um em memória, que dura até a página ser recarregada.
 * Onde o armazenamento funciona, nada muda.
 */
export const STORAGE_FALLBACK_SCRIPT = `(function(){["localStorage","sessionStorage"].forEach(function(name){
try{window[name].getItem("bs_probe")}catch(e){var data=Object.create(null);
var memory={getItem:function(k){return k in data?data[k]:null},setItem:function(k,v){data[k]=String(v)},
removeItem:function(k){delete data[k]},clear:function(){data=Object.create(null)},
key:function(i){return Object.keys(data)[i]||null},get length(){return Object.keys(data).length}};
try{Object.defineProperty(window,name,{configurable:true,value:memory})}catch(ignored){}}})})();`;
