// Bridges to the two earlier assignments. Their code is used unchanged:
//   js/a1_solver.js = Assignment 1 solver.js  (A* search with heuristic h2: the trade planner)
//   js/a2_forest.js = Assignment 2 forest.js  (random forest: the model the network has to beat)
// This file only converts this app's data into their formats and back.

// ---------- Assignment 1: plan the trades with A* ----------
// Runs in a background worker, the same way the Assignment 1 page does, so the page stays responsive.
// If a worker cannot start (some browsers block them for local files), it runs here instead.
function runA1(job){return new Promise((resolve,reject)=>{
 const here=()=>setTimeout(()=>{try{resolve(SolverCore().solve(job))}catch(x){reject(x)}},0);let w;
 try{const src=SolverCore.toString()+'\n'+workerMain.toString()+'\nworkerMain();';w=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})))}catch(e){here();return}
 w.onmessage=({data})=>{if(data.type==='progress')return;w.terminate();if(data.type==='error')reject(new Error(data.message));else resolve(data.out)};
 w.onerror=e=>{if(e.preventDefault)e.preventDefault();w.terminate();here()};
 w.postMessage(job)})}

// hold, goal: {symbol: shares}. px: {symbol: price in cents}. cash, fee: cents. limit: A* node limit.
// Returns {steps:[{dir,sym,lot,cashAfter}], fees, net, h0, expansions, ms}
//      or {limit:true} when A* stopped at the node limit, or {infeasible:[reasons]}.
async function planA1(hold,goal,px,cash,fee,limit){
 const syms=[...new Set([...Object.keys(hold),...Object.keys(goal)])].filter(s=>(hold[s]||0)>0||(goal[s]||0)>0),net={};
 syms.forEach(s=>net[s]=(goal[s]||0)-(hold[s]||0));
 if(!syms.length)return{steps:[],fees:0,net,h0:0,expansions:0,ms:0};
 const stocks=syms.map(s=>({symbol:s,priceCents:px[s],curQty:hold[s]||0,lo:goal[s]||0,hi:goal[s]||0,sellOnly:false}));
 const out=await runA1({stocks,cashCents:cash,feeCents:fee,algorithms:[{id:'astar'}],limit,tieBreak:true,prune:{dead:true}});
 if(out.infeasible.length)return{infeasible:out.infeasible};
 const r=out.results[0];
 if(!r.found)return r.reason==='limit'?{limit:true}:{infeasible:['A* searched every reachable portfolio: none reaches the goal with cash never below zero.']};
 let c=cash;const steps=r.steps.map(t=>{const s=stocks[t.i].symbol,v=t.lot*px[s];c+=t.side>0?-v-fee:v-fee;return{dir:t.side>0?'BUY':'SELL',sym:s,lot:t.lot,cashAfter:c}});
 return{steps,fees:steps.length*fee,net,h0:out.h0,expansions:r.expansions,ms:r.timeMs}}

// ---------- Assignment 2: the random forest ----------
// Trained on the same NF features, the same training rows and the same up/down labels the network's rows come from.
// Returns up-probabilities for the test rows (forest vote, and the single unlimited tree Assignment 2 also trains).
async function forestA2(R,tr,te,o,onProgress){
 const x=i=>R[i].f.slice(0,NF),m=await Forest.trainForest(tr.map(i=>({x:x(i),label:R[i].y})),{nTrees:o.trees,maxDepth:o.depth,seed:42},onProgress);
 const pf=new Float64Array(R.length),ps=new Float64Array(R.length);for(const i of te){const v=x(i);pf[i]=m.proba(v);ps[i]=m.singleProba(v)}
 let ok=0;for(const i of tr)if((m.proba(x(i))>.5?1:0)===R[i].y)ok++;
 return{pf,ps,importance:m.importance,trainAcc:ok/tr.length}}
