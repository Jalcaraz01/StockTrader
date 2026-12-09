// GUI and the full pipeline: load -> features -> split -> normalise -> train -> evaluate -> sentiment -> rank -> allocate -> plan -> explain
let NEWS=null,NEWS_FILE=null,TYPED={M:{},n:0,bad:[]};
const escH=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
function refreshNews(){TYPED=parseTyped($('typed').value||'');NEWS=mergeNews(NEWS_FILE,TYPED)}
// Headlines scored on the final date: published on/after fromS and strictly before asof (the day after the last bar).
function newsWindow(){const L=new Date(DATA.mx+'T00:00:00Z');L.setUTCDate(L.getUTCDate()+1);const asof=L.toISOString().slice(0,10),f=new Date(L);f.setUTCDate(f.getUTCDate()-31);return{asof,fromS:f.toISOString().slice(0,10)}}
// Which news symbols match the price file, which do not, and how many headlines fall in the scoring window.
function newsMatch(){const r={un:[],unN:0,hit:0,inWin:0};if(!NEWS||!DATA)return r;const w=newsWindow();
 for(const k in NEWS.M){const a=NEWS.M[k];if(DATA.st[k]){r.hit++;r.inWin+=a.filter(h=>h.d<w.asof&&h.d>=w.fromS).length}else{r.un.push(k);r.unN+=a.length}}return r}
const f3=x=>x.toFixed(3),sg3=x=>(x>=0?'+':'')+x.toFixed(3),tbl=(h,r)=>`<div class="sc"><table><thead><tr>${h.map((x,i)=>`<th${i?' class="n"':''}>${x}</th>`).join('')}</tr></thead><tbody>${r.map(c=>'<tr>'+c.map((x,i)=>`<td${i?' class="n"':''}>${x}</td>`).join('')+'</tr>').join('')}</tbody></table></div>`;
const sec=(id,t,h)=>{$(id).innerHTML=`<div class="sl">${t}</div>`+h};
function showInfo(){let h=DATA?`<b>${DATA.n}</b> stocks · <b>${DATA.rows.toLocaleString()}</b> price rows · ${DATA.mn} → ${DATA.mx}`:'No prices loaded.';
 h+='<br>'+(NEWS?`<b>${NEWS.n.toLocaleString()}</b> headlines · <b>${NEWS.syms}</b> symbols · ${NEWS.mn} → ${NEWS.mx}`+(TYPED.n?` (${TYPED.n} typed)`:''):'No news loaded: sentiment will be 0.');
 if(TYPED.bad.length)h+=`<div class="msg bad" style="margin:8px 0 0">Typed line${TYPED.bad.length>1?'s':''} ${TYPED.bad.slice(0,10).join(', ')}${TYPED.bad.length>10?'…':''} could not be read. Use: SYMBOL, date, headline</div>`;
 if(NEWS&&DATA){const m=newsMatch(),w=newsWindow();
  if(m.un.length)h+=`<div class="msg bad" style="margin:8px 0 0">${m.unN.toLocaleString()} headline${m.unN===1?'':'s'} for ${m.un.length} symbol${m.un.length===1?'':'s'} not in the price file will be ignored: ${m.un.slice(0,12).map(escH).join(', ')}${m.un.length>12?', …':''}. Use the same tickers as the price file (upper/lower case does not matter).</div>`;
  h+=`<br>${m.hit} of ${DATA.n} stocks have headlines · <b>${m.inWin.toLocaleString()}</b> fall in the window scored for the final date (${w.fromS} up to, not including, ${w.asof}).`}
 $('info').innerHTML=h}
function setDates(){$('teststart').value=DATA.all[Math.floor(DATA.all.length*.8)];$('valstart').value=DATA.all[Math.floor(DATA.all.length*.64)]}
const bad=e=>{$('info').innerHTML='<span style="color:var(--sell)">'+e.message+'</span>'};
$('file').onchange=async e=>{try{DATA=loadCSV(await e.target.files[0].text());setDates();showInfo()}catch(x){bad(x)}};
$('newsfile').onchange=async e=>{try{NEWS_FILE=loadNews(await e.target.files[0].text());refreshNews();showInfo()}catch(x){bad(x)}};
$('typed').oninput=()=>{refreshNews();showInfo()};
$('sample').onclick=()=>{SAMPLE=SAMPLE||makeSample();DATA=loadCSV(SAMPLE);NEWS_FILE=loadNews(makeNews(DATA));refreshNews();setDates();$('hold').value='SYN03,100\nSYN11,50';showInfo()};
function lossChart(h){const W=640,H=200,m=Math.max(...h.tr,...h.va),n=Math.max(h.tr.length,2),pt=(a)=>a.map((v,i)=>`${(30+i*(W-40)/(n-1)).toFixed(1)},${(H-20-v/m*(H-40)).toFixed(1)}`).join(' ');
 return`<svg class="ch" viewBox="0 0 ${W} ${H}"><polyline fill="none" stroke="var(--gold)" stroke-width="2" points="${pt(h.tr)}"/><polyline fill="none" stroke="var(--cta)" stroke-width="2" points="${pt(h.va)}"/><text x="34" y="14" font-size="11" fill="var(--gold)">train</text><text x="80" y="14" font-size="11" fill="var(--cta)">validation</text><text x="${W-90}" y="${H-4}" font-size="10" fill="var(--dim)">epoch ${h.tr.length}</text></svg>`}
async function forestProbs(R,tr,te,rng){const edges=[];for(let f=0;f<NF;f++){const v=Float64Array.from(tr,i=>R[i].f[f]).sort(),e=[];for(let b=1;b<NB;b++)e.push(v[Math.floor(b*v.length/NB)]);edges.push(e)}
 const bin=(f,x)=>{const e=edges[f];let lo=0,hi=NB-1;while(lo<hi){const m=(lo+hi)>>1;if(e[m]<x)lo=m+1;else hi=m}return lo};
 const Xb=new Uint8Array(R.length*NF),y=new Uint8Array(R.length);R.forEach((r,i)=>{for(let f=0;f<NF;f++)Xb[i*NF+f]=bin(f,r.f[f]);y[i]=r.y>0?1:0});
 const p=new Float32Array(R.length),imp=new Float64Array(NF),T=100,m=Math.min(tr.length,20000);
 for(let t=0;t<T;t++){const idx=new Int32Array(m);for(let i=0;i<m;i++)idx[i]=tr[Math.floor(rng()*tr.length)];const tree=grow(Xb,y,idx,{depth:8,leaf:20,mtry:3},rng,imp);for(const i of te)p[i]+=walk(tree,Xb,i)/T;if(t%10===9)await tick()}return p}
function dirTop(te,R,score,thr){let ok=0;for(const i of te)if((score[i]>thr?1:0)===(R[i].y>0?1:0))ok++;const s=[...te].sort((a,b)=>score[b]-score[a]),q=Math.max(1,Math.floor(s.length/5));return{acc:ok/te.length,top:s.slice(0,q).reduce((a,i)=>a+R[i].fw,0)/q}}
const ids=['s1','s2','s3','s4','s5','s6','s7','s8','s9','s10'];
$('run').onclick=async()=>{const O=$('out'),btn=$('run');
 try{if(!DATA)throw new Error('Load prices (or the demo data) first.');
  const vs=$('valstart').value,ts=$('teststart').value,hid=$('hidden').value.split(',').map(Number).filter(x=>x>0),lr=+$('lr').value,epochs=+$('epochs').value,cash=+$('cash').value,fee=+$('fee').value,N=+$('topn').value,w=+$('sw').value;
  if(!vs||!ts||vs>=ts)throw new Error('Validation must start before the test block.');if(!hid.length||!(lr>0)||!(epochs>=1)||!(cash>0)||!(fee>=0)||!(N>=1)||!(w>=0))throw new Error('Check the network size, learning rate, epochs, cash, fee, picks and weight.');
  refreshNews();btn.disabled=true;$('prog').style.display='block';$('prog').removeAttribute('value');O.innerHTML='<h2>Pipeline</h2>'+ids.map(i=>`<div id="${i}"></div>`).join('');
  const st=t=>{$('status').textContent=t};st('Building features…');await tick();
  // 1 data
  sec('s1','1 · Data loaded',`<table><tr><td>Prices</td><td class="n">${DATA.n} stocks · ${DATA.rows.toLocaleString()} rows · ${DATA.mn} → ${DATA.mx}</td></tr><tr><td>News</td><td class="n">${NEWS?(m=>`${NEWS.n.toLocaleString()} headlines${TYPED.n?` (${TYPED.n} typed)`:''} · ${NEWS.syms} symbols (${(NEWS.n/Math.max(1,NEWS.syms)).toFixed(1)} per symbol) · ${m.hit} of ${DATA.n} stocks matched${m.un.length?`, ${m.unN} headlines for unknown symbols ignored`:''}`)(newsMatch())+` · ${NEWS.mn} → ${NEWS.mx}`:'none loaded'}</td></tr></table>`);
  // 2 features
  const R=DATA.R||(DATA.R=buildRows(DATA));
  const tr=[],va=[],te=[],lv=[];let dTV=0,dVT=0;
  R.forEach((r,i)=>{if(r.live&&r.ld===DATA.mx)lv.push(i);if(r.y<0)return;if(r.dd>=ts)te.push(i);else if(r.dd>=vs){if(r.end<ts)va.push(i);else dVT++}else{if(r.end<vs)tr.push(i);else dTV++}});
  if(tr.length<300||va.length<50||te.length<50)throw new Error(`Split leaves ${tr.length} train, ${va.length} validation, ${te.length} test rows. Need at least 300, 50 and 50.`);
  if(!lv.length)throw new Error('No stock has a price on the final date in the file.');
  const prev=tr.filter((_,k)=>k%Math.floor(tr.length/5)===0).slice(0,5);
  sec('s2','2 · Features & label (label = forward 20-day return)',tbl(['Date','Stock',...FN.slice(0,NF),'fwd 20d'],prev.map(i=>[R[i].dd,R[i].s,...R[i].f.slice(0,NF).map(f3),sg3(R[i].fw)])));
  // 3 split
  const rg=a=>R[a[0]].dd+' → '+R[a[a.length-1]].dd;
  sec('s3','3 · Chronological split with embargo',tbl(['Block','Rows','Decision dates'],[['Train',tr.length.toLocaleString(),rg(tr)],['Embargo (dropped: label reaches validation)',dTV.toLocaleString(),'20 trading days'],['Validation',va.length.toLocaleString(),rg(va)],['Embargo (dropped: label reaches test)',dVT.toLocaleString(),'20 trading days'],['Test (used once)',te.length.toLocaleString(),rg(te)]]));
  // 4 normalise on training rows only
  const mu=[],sd=[];for(let f=0;f<NF;f++){let s=0;for(const i of tr)s+=R[i].f[f];const m=s/tr.length;let q=0;for(const i of tr)q+=(R[i].f[f]-m)**2;mu.push(m);sd.push(Math.sqrt(q/tr.length)||1)}
  const X=new Float64Array(R.length*NF),Y=new Float64Array(R.length);R.forEach((r,i)=>{for(let f=0;f<NF;f++)X[i*NF+f]=(r.f[f]-mu[f])/sd[f];Y[i]=r.fw??0});
  sec('s4','4 · Normalisation (statistics from the training rows only)',tbl(['Feature','Train mean','Train std dev'],FN.slice(0,NF).map((n,f)=>[n,mu[f].toFixed(5),sd[f].toFixed(5)]))+`<div class="note">Validation, test and live rows were scaled with exactly these numbers.</div>`);
  // 5 train
  st('Training network…');$('prog').max=epochs;$('prog').value=0;
  const rng=rngf(11),ytr=tr.reduce((a,i)=>a+Y[i],0)/tr.length,net=mkNet([NF,...hid,1],rng,ytr);
  const res=await trainNet(net,tr,va,X,Y,{rng,epochs,lr,batch:+$('batch').value||64,patience:+$('pat').value||10,cap:+$('cap').value||20000},(h,ep,stop)=>{$('prog').value=ep;st(`Epoch ${ep}/${epochs}  train ${h.tr[ep-1].toFixed(5)}  val ${h.va[ep-1].toFixed(5)}`);sec('s5','5 · Network training',lossChart(h))});
  sec('s5','5 · Network training',lossChart(res.h)+`<div class="note">Architecture ${[NF,...hid,1].join('→')}, ReLU, linear output, MSE, Adam (lr ${lr}). Best validation loss ${res.best.toFixed(5)} at epoch ${res.bi} of ${res.h.tr.length} run; weights restored to that epoch.</div>`);
  // 6 evaluate on test (touched once)
  st('Evaluating, training comparison forest…');$('prog').removeAttribute('value');await tick();
  const pn=new Float64Array(R.length);for(const i of te)pn[i]=fwd(net,row(X,i));
  const maj=tr.reduce((a,i)=>a+(R[i].y>0?1:0),0)*2>=tr.length?1:0,base=te.filter(i=>(R[i].y>0?1:0)===maj).length/te.length;
  const pf=await forestProbs(R,tr,te,rngf(5)),mF=dirTop(te,R,pf,.5),mN=dirTop(te,R,pn,0);
  let sseN=0,sseB=0,maeN=0,maeB=0;for(const i of te){const e=pn[i]-R[i].fw,b=ytr-R[i].fw;sseN+=e*e;sseB+=b*b;maeN+=Math.abs(e);maeB+=Math.abs(b)}
  const allAvg=te.reduce((a,i)=>a+R[i].fw,0)/te.length,r2=1-sseN/sseB;
  sec('s6','6 · Model comparison on the test block',tbl(['Model','Direction accuracy','vs baseline','Mean abs. error','R² vs train-mean','Top-fifth avg return'],[
   [`Baseline (always “${maj?'up':'down'}”, train-mean return)`,pct(base),'–',f3(maeB/te.length),'0 (reference)','–'],
   ['Assignment 2 forest (100 trees, depth 8)',pct(mF.acc),((mF.acc-base)*100).toFixed(1)+' pts','n/a (classifier)','n/a (classifier)',pct(mF.top)],
   [`Neural network (${[NF,...hid,1].join('→')})`,pct(mN.acc),((mN.acc-base)*100).toFixed(1)+' pts',f3(maeN/te.length),r2.toFixed(4),pct(mN.top)]])
   +`<div class="note">Both models use the same ${NF} features (${FN.slice(0,NF).join(', ')}), the same training rows and the same test rows. The forest votes up/down, so it has no return estimate to score with error or R²; it is compared on direction accuracy and top-fifth return. All test rows average ${pct(allAvg)} over 20 days. Top-fifth = realised return of the rows each model ranked highest.</div>`
   +(mN.acc>.8||mF.acc>.8||r2>.5?'<div class="msg bad">Accuracy above 80% or R² this high almost certainly means a leak. Do not trust this run.</div>':(mN.acc-base<.01?'<div class="msg neu">The network is within about a point of the baseline: it found almost nothing. Report that as it is.</div>':'')));
  // 7 predictions + sentiment (live rows: as of the final bar)
  const{asof,fromS}=newsWindow();
  const live=lv.map(i=>({s:R[i].s,px:R[i].px,pred:fwd(net,row(X,i))})).sort((a,b)=>b.pred-a.pred),P=Math.min(live.length,Math.max(20,3*N)),pool=live.slice(0,P);
  st('Scoring sentiment…');
  const hl=s=>((NEWS&&NEWS.M[s])||[]).filter(h=>h.d<asof&&h.d>=fromS).slice(-8);
  pool.forEach(c=>{c.hs=hl(c.s);if(c.hs.some(h=>h.d>=asof))throw new Error('Future headline reached the prompt for '+c.s)});
  for(let k=0;k<pool.length;k+=4)await Promise.all(pool.slice(k,k+4).map(async c=>{const r=await scoreSent(c.s,c.hs,asof);c.sent=r.score;c.reason=r.reason;c.llm=r.llm}));
  pool.forEach(c=>c.fin=c.pred+w*c.sent);const ranked=[...pool].sort((a,b)=>b.fin-a.fin);
  const nLLM=pool.filter(c=>c.llm).length;
  sec('s7',`7 · Per-stock predictions and sentiment (as of ${DATA.mx} close; decision date ${asof})`,tbl(['#','Stock','Predicted 20d return','Headlines','Sentiment','Reason','Final score'],ranked.map((c,i)=>[i+1,c.s,sg3(c.pred),c.hs.length,c.sent.toFixed(2),c.reason,sg3(c.fin)]))
   +`<div class="note">${nLLM?`${nLLM} of ${pool.length} stocks scored by the LLM.`:'Offline: every sentiment is 0.00, so the ranking is the network’s alone.'} Sentiment cannot be back-tested here because past headlines were never scored; only the final-date ranking uses it. Headlines shown to the model: published on or after ${fromS} and strictly before ${asof}.</div>`);
  // 8 allocate (budget = cash + value of holdings, minus a small reserve for fees if needed), 9 plan
  const hold={},lastPx={};live.forEach(c=>lastPx[c.s]=c.px);
  ($('hold').value||'').split(/\r?\n/).forEach(l=>{const p=l.split(',').map(x=>x.trim());if(!p[0])return;const s=p[0].toUpperCase(),q=parseInt(p[1]);if(!DATA.st[s]||!(q>=0))throw new Error(`Holding “${l}” is not a known stock with a share count.`);hold[s]=q;lastPx[s]=lastPx[s]??DATA.st[s].c[DATA.st[s].c.length-1]});
  const total=cash+Object.keys(hold).reduce((a,s)=>a+hold[s]*lastPx[s],0);
  const noSent=live.slice(0,N).map(c=>c.s);
  let plan=null,picks=null,hair=0;
  for(let k=0;k<=20&&!plan;k++){const bud=total*(1-k*.01)/N,pk=[];for(const c of ranked){if(pk.length>=N)break;const sh=Math.floor(bud/c.px);if(sh>=1)pk.push({...c,sh})}
   const goal={},px={};pk.forEach(p=>goal[p.s]=p.sh);for(const s in lastPx)px[s]=Math.round(lastPx[s]*100);
   const pl=planTrades(hold,goal,px,Math.round(cash*100),Math.round(fee*100));if(pl){plan=pl;picks=pk;hair=k}}
  if(!plan)throw new Error('No legal trade sequence reaches an affordable portfolio. Check cash, fee and holdings.');
  const spent=picks.reduce((a,p)=>a+p.sh*p.px,0),csv='Symbol,Target Shares,Price ($)\n'+picks.map(p=>`${p.s},${p.sh},${p.px.toFixed(2)}`).join('\n');
  const chg=picks.filter(p=>!noSent.includes(p.s)).length;
  sec('s8','8 · Goal portfolio',`<div class="note">Budget = cash + current holdings = ${usd(total)}${hair?`, reduced ${hair}% to leave room for fees`:''}; equal dollars (${usd(total*(1-hair*.01)/N)}) across the top ${picks.length}. Without sentiment the top ${N} would be ${noSent.join(', ')}; sentiment changed ${chg} pick${chg===1?'':'s'}.</div>`
   +tbl(['Stock','Shares','Price','Value','Predicted','Sentiment'],picks.map(p=>[p.s,p.sh.toLocaleString(),usd(p.px),usd(p.sh*p.px),sg3(p.pred),p.sent.toFixed(2)]))+`<div class="note">Goal portfolio value ${usd(spent)} · assignment 1 format below.</div><textarea rows="${Math.min(10,picks.length+2)}" readonly>${csv}</textarea><div class="row" style="margin-top:8px"><div><button id="dl" type="button">Download CSV</button></div></div>`);
  $('dl').onclick=()=>saveFile('goal-portfolio.csv',csv,'text/csv');
  const cashEnd=plan.steps.length?plan.steps[plan.steps.length-1].cashAfter:Math.round(cash*100);
  sec('s9','9 · Planned trade sequence',`<div class="msg ${plan.optimal?'ok':'neu'}">${plan.steps.length} trade${plan.steps.length===1?'':'s'}, total fees ${usd(plan.fees/100)}. ${plan.optimal?'Provably the fewest trades: it matches the per-stock lower bound.':`Legal, and within ${plan.steps.length-plan.lower} trade(s) of the lower bound of ${plan.lower}; cash limits forced extra moves.`}</div>`
   +tbl(['#','Side','Stock','Qty','Price','Value','Fee','Cash after'],plan.steps.map((t,i)=>[i+1,`<b style="color:var(--${t.dir==='BUY'?'buy':'sell'})">${t.dir}</b>`,t.sym,t.lot,usd(lastPx[t.sym]),usd(t.lot*lastPx[t.sym]),usd(fee),usd(t.cashAfter/100)]))+`<div class="note">Cash never goes below zero: the lowest balance after any trade is ${usd(Math.min(...plan.steps.map(t=>t.cashAfter),Math.round(cash*100))/100)}. Cash at the end: ${usd(cashEnd/100)}.</div>`);
  // 10 explain
  st('Writing explanation…');
  const nets=Object.keys(plan.net).filter(s=>plan.net[s]).map(s=>`${plan.net[s]>0?'buy':'sell'} ${Math.abs(plan.net[s])} shares of ${s}`);
  const facts=`Cash entered: ${usd(cash)}. Fee per trade: ${usd(fee)}.\nTarget portfolio:\n`+picks.map(p=>`- ${p.s}: ${p.sh} shares at ${usd(p.px)}, predicted return ${pct(p.pred)}, sentiment ${p.sent.toFixed(2)} (${p.reason})`).join('\n')+`\nNet moves: ${nets.join('; ')||'none'}.\nTrades: ${plan.steps.length}. Total fees: ${usd(plan.fees/100)}. Cash left: ${usd(cashEnd/100)}.`;
  const tpl=`This plan aims for ${picks.length} stocks the network ranked highest for the next 20 days: ${picks.map(p=>p.s).join(', ')}. ${nLLM?'News sentiment adjusted the ranking.':'News sentiment was offline, so the ranking is the network’s alone.'} It takes ${plan.steps.length} trades costing ${usd(plan.fees/100)} in fees and leaves ${usd(cashEnd/100)} in cash. Predictions are estimates, not promises.`;
  const ex=await explain(facts,tpl),nums=s=>(s.match(/\d[\d,]*(?:\.\d+)?/g)||[]).map(x=>parseFloat(x.replace(/,/g,''))),known=new Set(nums(ex.prompt)),extra=ex.llm?[...new Set(nums(ex.text).filter(x=>!known.has(x)))]:[];
  const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  sec('s10','10 · Written plan',(ex.llm?'':'<div class="note">Offline template (no LLM call).</div>')+`<div class="msg neu" style="white-space:pre-wrap">${esc(ex.text)}</div>`+(ex.llm?(extra.length?`<div class="msg bad">Numbers in the explanation that were not in the prompt: ${extra.join(', ')}. The model invented them.</div>`:'<div class="note">Every number in the explanation appears in the prompt.</div>'):'')+`<details${ex.llm?' open':''}><summary>Raw prompt sent</summary><div class="pre">${esc(ex.prompt)}</div></details>`);
  st('Done.')
 }catch(e){const x=$('s10')?'':'';O.insertAdjacentHTML('beforeend','<div class="msg bad">'+e.message+'</div>');$('status').textContent=''}
 finally{btn.disabled=false;$('prog').style.display='none'}};
