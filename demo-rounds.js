/* Play-money demo: answers the game's server calls in the page from a sample of rounds in rounds/. Nothing leaves the browser. */
(function(){
'use strict';
var me=document.currentScript,START=+me.getAttribute('data-start'),HOST='play-money.invalid',API=1e6;
var q=new URLSearchParams(location.search);
if(q.get('rgs_url')!==HOST){q.set('sessionID','demo');q.set('rgs_url',HOST);history.replaceState(null,'',location.pathname+'?'+q+location.hash)}
var LV=[100000,200000,400000,600000,800000,1000000,2000000,4000000,6000000,8000000,10000000,20000000,50000000,100000000,1000000000];
var bal=START*API,round=null,n=0,real=window.fetch.bind(window),index=null,bags={};
function rnd(k){var a=new Uint32Array(1);crypto.getRandomValues(a);return Math.floor(a[0]/4294967296*k)}
async function chunk(m){
 var c=rnd(index.modes[m].chunks),r=await real('rounds/'+m+'.'+c+'.gz');if(!r.ok)throw Error('rounds');
 var u=new Uint8Array(await r.arrayBuffer()),t;
 if(u[0]===31&&u[1]===139)t=await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text();else t=new TextDecoder().decode(u);
 return JSON.parse(t)}
async function draw(m){var b=bags[m];if(!b||!b.length)b=bags[m]=await chunk(m);return b.splice(rnd(b.length),1)[0]}
function say(o,s){return new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json'}})}
function err(c){return say({error:c,message:c},400)}
function B(){return{amount:bal,currency:'USD'}}
async function answer(p,d){
 if(!index)index=await(await real('rounds/index.json')).json();
 if(p==='/wallet/authenticate'){var bm={};for(var k in index.modes)bm[k]={cost:index.modes[k].cost};
  return say({balance:B(),config:{gameID:'demo',minBet:LV[0],maxBet:LV[LV.length-1],stepBet:LV[0],defaultBetLevel:LV[5],betLevels:LV,betModes:bm,
   jurisdiction:{socialCasino:false,disabledFullscreen:false,disabledTurbo:false,disabledSuperTurbo:false,disabledAutoplay:false,disabledSlamstop:false,disabledSpacebar:false,disabledBuyFeature:false,displayNetPosition:false,displayRTP:false,displaySessionTimer:false,minimumRoundDuration:0}},round:round&&round.active?round:null})}
 if(p==='/wallet/balance')return say({balance:B()});
 if(p==='/wallet/play'){var m=index.modes[d.mode],a=+d.amount;if(!m||LV.indexOf(a)<0||round&&round.active)return err('ERR_VAL');
  var cost=Math.round(a*m.cost);if(bal<cost)return err('ERR_IPB');var b=await draw(d.mode);bal-=cost;
  round={betID:++n,amount:a,payout:Math.round(b.p/100*a),payoutMultiplier:b.p/100,costMultiplier:m.cost,active:b.p>0,mode:d.mode,event:null,state:b.s};return say({balance:B(),round:round})}
 if(p==='/wallet/end-round'){if(!round||!round.active)return err('ERR_VAL');bal+=round.payout;round.active=false;return say({balance:B()})}
 if(p==='/bet/event')return say({event:String(d.event)});
 return say({error:'NOT_FOUND',message:'NOT_FOUND'},404)}
window.fetch=function(u,o){var s=String(u&&u.url||u);var i=s.indexOf('//'+HOST);if(i<0)return real(u,o);
 return answer(s.slice(i+2+HOST.length).split('?')[0],o&&o.body?JSON.parse(o.body):{}).catch(function(){return err('ERR_GEN')})};
})();
