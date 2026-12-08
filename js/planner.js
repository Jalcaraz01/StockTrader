// Assignment 1 planner, rebuilt as a function that scales: each stock's cheapest trades are worked out on their own
// (signed-digit decomposition over lots 1/10/100), then ordered so shares and cash never go negative.
function minimalTradesForGap(n){let c=Math.abs(n),cost=0;for(let p=0;p<2;p++){const r=c%10,d=r<=5?r:r-10;cost+=Math.abs(d);c=(c-d)/10}return cost+Math.abs(c)}
function signedPlan(n){const sg=n<0?-1:1,out=[];let c=Math.abs(n);const dg=[];
 for(const lot of[1,10]){const r=c%10,d=r<=5?r:r-10;dg.push([lot,d]);c=(c-d)/10}dg.push([100,c]);
 for(const[lot,d]of dg){const dir=d*sg>0?'BUY':'SELL';for(let i=0;i<Math.abs(d);i++)out.push({dir,lot})}return out}
function monoPlan(n){const dir=n<0?'SELL':'BUY',out=[];let c=Math.abs(n);for(const lot of[100,10,1]){const k=Math.floor(c/lot);c-=k*lot;for(let i=0;i<k;i++)out.push({dir,lot})}return out}
function orderTrades(tr,sh0,cash0,px,fee){const rem=tr.map(t=>({...t})),sh={...sh0},out=[];let cash=cash0;
 while(rem.length){let pick=-1,best=-1;
  for(let i=0;i<rem.length;i++){const t=rem[i],v=t.lot*px[t.sym];if(t.dir==='SELL'&&sh[t.sym]>=t.lot&&cash+v-fee>=0&&v>best){best=v;pick=i}}
  if(pick<0)for(let i=0;i<rem.length;i++){const t=rem[i],v=t.lot*px[t.sym];if(t.dir==='BUY'&&cash>=v+fee&&v>best){best=v;pick=i}}
  if(pick<0)return null;
  const t=rem.splice(pick,1)[0],v=t.lot*px[t.sym];if(t.dir==='SELL'){sh[t.sym]-=t.lot;cash+=v-fee}else{sh[t.sym]+=t.lot;cash-=v+fee}out.push({...t,cashAfter:cash})}
 return out}
// hold/goal: {sym: shares}; px in cents; cash0, fee in cents. Returns null if no legal sequence exists.
function planTrades(hold,goal,px,cash0,fee){const syms=[...new Set([...Object.keys(hold),...Object.keys(goal)])],sh0={},net={};
 syms.forEach(s=>{sh0[s]=hold[s]||0;net[s]=(goal[s]||0)-sh0[s]});
 const lower=syms.reduce((a,s)=>a+minimalTradesForGap(net[s]),0);
 const mixed=syms.filter(s=>signedPlan(net[s]).some(t=>t.dir!==(net[s]<0?'SELL':'BUY')));
 for(let k=0;k<=mixed.length;k++){const mono=new Set(mixed.slice(0,k)),tr=[];
  syms.forEach(s=>{if(net[s])(mono.has(s)?monoPlan:signedPlan)(net[s]).forEach(t=>tr.push({...t,sym:s}))});
  const o=orderTrades(tr,sh0,cash0,px,fee);if(o)return{steps:o,lower,optimal:o.length===lower,fees:o.length*fee,net}}
 return null}
