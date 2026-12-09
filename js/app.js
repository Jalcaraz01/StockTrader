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
 $('info').innerHTML=h;showEst()}
function setDates(){$('teststart').value=DATA.all[Math.floor(DATA.all.length*.8)];$('valstart').value=DATA.all[Math.floor(DATA.all.length*.64)]}
const bad=e=>{$('info').innerHTML='<span style="color:var(--sell)">'+e.message+'</span>'};
$('file').onchange=async e=>{try{DATA=loadCSV(await e.target.files[0].text());setDates();showInfo()}catch(x){bad(x)}};
$('newsfile').onchange=async e=>{try{NEWS_FILE=loadNews(await e.target.files[0].text());refreshNews();showInfo()}catch(x){bad(x)}};
$('typed').oninput=()=>{refreshNews();showInfo()};
$('sample').onclick=()=>{SAMPLE=SAMPLE||makeSample();DATA=loadCSV(SAMPLE);NEWS_FILE=loadNews(makeNews(DATA));refreshNews();setDates();$('hold').value='SYN03,100\nSYN11,50';showInfo()};
// Loss chart: train and validation loss per epoch, the "predict the average" reference (epoch 0) as a dashed line,
// y-axis values, epoch ticks, and a marker at the epoch whose weights were kept.
// zoom=true draws only validation against the reference, so a small gap between them is visible.
function lossChart(h,bi,zoom){const W=640,H=zoom?170:230,L=64,Rm=12,T=36,B=30,ref=h.v0,all=zoom?[...h.va,ref]:[...h.tr,...h.va,ref],a0=Math.min(...all),b0=Math.max(...all),pd=(b0-a0)*.08||b0*.01,lo=Math.max(0,a0-pd),hi=b0+pd,n=Math.max(h.tr.length,2);
 const X=i=>L+i*(W-L-Rm)/(n-1),Yv=v=>T+(hi-v)/(hi-lo)*(H-T-B),pt=a=>a.map((v,i)=>`${X(i).toFixed(1)},${Yv(v).toFixed(1)}`).join(' ');
 let g=`<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="Training and validation loss by epoch">`;
 for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4,y=Yv(v).toFixed(1);g+=`<line x1="${L}" x2="${W-Rm}" y1="${y}" y2="${y}" stroke="var(--bd)" stroke-width="1"/><text x="${L-6}" y="${+y+3}" font-size="10" fill="var(--dim)" text-anchor="end">${v.toFixed(5)}</text>`}
 const tk=[...new Set([0,Math.round((h.tr.length-1)/2),h.tr.length-1])].filter(i=>i>=0);
 for(const i of tk)g+=`<text x="${X(i).toFixed(1)}" y="${H-12}" font-size="10" fill="var(--dim)" text-anchor="middle">${i+1}</text>`;
 g+=`<text x="${W-Rm}" y="${H-1}" font-size="10" fill="var(--dim)" text-anchor="end">epoch</text><text x="4" y="12" font-size="10" fill="var(--dim)">MSE</text>`;
 const yr=Yv(ref).toFixed(1);g+=`<line x1="${L}" x2="${W-Rm}" y1="${yr}" y2="${yr}" stroke="var(--dim)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
 if(bi>0)g+=`<line x1="${X(bi-1).toFixed(1)}" x2="${X(bi-1).toFixed(1)}" y1="${T}" y2="${H-B}" stroke="var(--buy)" stroke-width="1" stroke-dasharray="2 3"/><text x="${(X(bi-1)+4).toFixed(1)}" y="${T-6}" font-size="10" fill="var(--buy)">kept: epoch ${bi}</text>`;
 if(h.tr.length)g+=(zoom?'':`<polyline fill="none" stroke="var(--gold)" stroke-width="2" points="${pt(h.tr)}"/>`)+`<polyline fill="none" stroke="var(--cta)" stroke-width="2" points="${pt(h.va)}"/>`;
 const lx=zoom?L+4:L+50;g+=(zoom?`<text x="${W-Rm}" y="14" font-size="11" fill="var(--dim)" text-anchor="end">zoomed: validation only</text>`:`<text x="${L+4}" y="14" font-size="11" fill="var(--gold)">train</text>`)
  +`<text x="${lx}" y="14" font-size="11" fill="var(--cta)">validation</text><text x="${lx+76}" y="14" font-size="11" fill="var(--dim)">- - predict the average (validation)</text></svg>`;
 return g}
function dirTop(te,R,score,thr){let ok=0;for(const i of te)if((score[i]>thr?1:0)===(R[i].y>0?1:0))ok++;const s=[...te].sort((a,b)=>score[b]-score[a]),q=Math.max(1,Math.floor(s.length/5));return{acc:ok/te.length,top:s.slice(0,q).reduce((a,i)=>a+R[i].fw,0)/q}}
// Stage 1 extras: headlines per stock, and a split check (an unadjusted 7-for-1 split looks like an 85% crash).
function s1extra(){let h='';
 if(NEWS){const L=Object.keys(DATA.st).sort().map(s=>[s,(NEWS.M[s]||[]).length]);
  h+=`<div class="note"><b>Headlines per stock:</b> ${L.map(([s,n])=>`${s} ${n.toLocaleString()}`).join(' · ')}</div>`}
 const mv=[];for(const s in DATA.st){const c=DATA.st[s].c,d=DATA.st[s].d;for(let i=1;i<c.length;i++)mv.push([c[i]/c[i-1]-1,s,d[i]])}
 mv.sort((a,b)=>Math.abs(b[0])-Math.abs(a[0]));const sus=mv.filter(m=>Math.abs(m[0])>.4);
 h+=`<div class="note"><b>Split check:</b> largest one-day moves ${mv.slice(0,3).map(([m,s,d])=>`${s} ${(m>=0?'+':'')+(100*m).toFixed(1)}% on ${d}`).join(', ')}. `
  +(sus.length?'</div><div class="msg bad">'+sus.length+' one-day move'+(sus.length>1?'s':'')+' above 40% ('+sus.slice(0,5).map(([m,s,d])=>`${s} ${d}`).join(', ')+'). These may be unadjusted stock splits, which the features would read as crashes. Use split-adjusted prices.</div>'
   :'None above 40%, so the prices look split-adjusted.</div>');
 return h}
// ---- Sentiment as the 7th network input ----
const back31=d=>{const t=new Date(d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()-31);return t.toISOString().slice(0,10)};
// Which headlines get scored, under the cap. Per stock: its last 8 headlines before the final decision date (the live window),
// then an even spread across the months of its history. Headlines that already carry a score from the file are always used, free.
function pickHeadlines(cap){const out=[];if(!NEWS||!DATA||!(cap>0))return out;const{asof,fromS}=newsWindow(),first=back31(DATA.mn);
 const syms=Object.keys(DATA.st).filter(s=>NEWS.M[s]),live={},older={};if(!syms.length)return out;
 let lk=8;for(;;){let nl=0;for(const s of syms){const a=NEWS.M[s].filter(h=>h.d<asof&&h.d>=first&&h.sc==null);live[s]=a.filter(h=>h.d>=fromS).slice(-lk);older[s]=a.filter(h=>h.d<fromS);nl+=live[s].length}
  if(nl<=cap||lk===0)break;lk=Math.floor(cap/syms.length)}
 const nl=syms.reduce((a,s)=>a+live[s].length,0),k=Math.max(0,Math.floor((cap-nl)/syms.length));
 for(const s of syms){for(const h of live[s])out.push({s,h});const byM={};for(const h of older[s])(byM[h.d.slice(0,7)]??=[]).push(h);const ms=Object.keys(byM).sort();
  for(let r=0,got=0;got<k;r++){const av=ms.filter(m=>byM[m].length>r);if(!av.length)break;const need=k-got,pk=av.length<=need?av:Array.from({length:need},(_,j)=>av[Math.floor((j+.5)*av.length/need)]);
   for(const m of pk){const L=byM[m];out.push({s,h:L[L.length-1-r]});got++}}}
 return out}
function sentPlan(){const cap=+$('hcap').value||0,m=$('model').value.trim(),items=pickHeadlines(cap);let cached=0;
 if(LLM.on())for(const x of items)if(SCache.get(m,x.s,x.h.h)!=null)cached++;
 const pre=NEWS?Object.values(NEWS.M).reduce((a,L)=>a+L.filter(h=>h.sc!=null).length,0):0;return{cap,items,cached,pre,m,est:estimateCost(items.length-cached,m)}}
function showEst(){const e=$('est');if(!e)return;if(!DATA||!NEWS){e.innerHTML='Load prices and headlines to see the cost estimate.';return}
 const p=sentPlan(),pr=priceOf(p.m),P=Math.min(DATA.n,Math.max(20,3*(+$('topn').value||8))),sum=P*(250*pr[0]+300*pr[1])/1e6,cap=+$('usdcap').value;
 e.innerHTML=`Sentiment input: <b>${p.items.length.toLocaleString()}</b> headlines picked (cap ${p.cap.toLocaleString()})${p.cached?`, ${p.cached.toLocaleString()} already scored in this browser`:''}${p.pre?`, plus ${p.pre.toLocaleString()} pre-scored in the file (free)`:''}. `
  +(LLM.on()?`About <b>${p.est.calls}</b> calls ≈ <b>$${p.est.usd.toFixed(2)}</b>, plus up to ${P} per-stock summaries ≈ $${sum.toFixed(2)}, with ${escH(p.m)}${PRICE[p.m]?'':' (price unknown: assumed $10 / $50 per million tokens)'}. Calls stop once $${(cap>0?cap:0).toFixed(2)} is spent.`
   :'LLM off: nothing is sent and nothing is charged.')}
['hcap','usdcap','model','key','topn'].forEach(i=>$(i).addEventListener('input',showEst));$('llm').addEventListener('change',showEst);

const ids=['s1','s2','s3','s3b','s4','s5','s5b','s6','s7','s8','s9','s10'];
$('run').onclick=async()=>{const O=$('out'),btn=$('run');
 try{if(!DATA)throw new Error('Load prices (or the demo data) first.');
  const vs=$('valstart').value,ts=$('teststart').value,hid=$('hidden').value.split(',').map(Number).filter(x=>x>0),lr=+$('lr').value,epochs=+$('epochs').value,cash=+$('cash').value,fee=+$('fee').value,N=+$('topn').value,w=+$('sw').value;
  if(!vs||!ts||vs>=ts)throw new Error('Validation must start before the test block.');if(!hid.length||!(lr>0)||!(epochs>=1)||!(cash>0)||!(fee>=0)||!(N>=1)||!(w>=0))throw new Error('Check the network size, learning rate, epochs, cash, fee, picks and weight.');
  refreshNews();btn.disabled=true;$('prog').style.display='block';$('prog').removeAttribute('value');O.innerHTML='<h2>Pipeline</h2>'+ids.map(i=>`<div id="${i}"></div>`).join('');
  const st=t=>{$('status').textContent=t};st('Building features…');await tick();
  // 1 data
  sec('s1','1 · Data loaded',`<table><tr><td>Prices</td><td class="n">${DATA.n} stocks · ${DATA.rows.toLocaleString()} rows · ${DATA.mn} → ${DATA.mx}</td></tr><tr><td>News</td><td class="n">${NEWS?(m=>`${NEWS.n.toLocaleString()} headlines${TYPED.n?` (${TYPED.n} typed)`:''} · ${NEWS.syms} symbols (${(NEWS.n/Math.max(1,NEWS.syms)).toFixed(1)} per symbol) · ${m.hit} of ${DATA.n} stocks matched${m.un.length?`, ${m.unN} headlines for unknown symbols ignored`:''}`)(newsMatch())+` · ${NEWS.mn} → ${NEWS.mx}`:'none loaded'}</td></tr></table>`+s1extra());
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
  // 3b sentiment scores -> 7th input: mean score of the stock's scored headlines from 31 days before the row's decision date up to (not including) it
  const{asof,fromS}=newsWindow();LLM.reset(+$('usdcap').value);
  const SP=sentPlan(),m=SP.m,scored=new Map(),todo=[];let fromCache=0,fail=0,capHit=0;
  for(const L of Object.values(NEWS?NEWS.M:{}))for(const h of L)if(h.sc!=null)scored.set(h,h.sc);
  if(LLM.on())for(const x of SP.items){const c=SCache.get(m,x.s,x.h.h);if(c!=null){scored.set(x.h,c);fromCache++}else todo.push(x)}
  if(todo.length){st(`Scoring ${todo.length} headlines…`);$('prog').max=todo.length;$('prog').value=0;const Bs=[];for(let k=0;k<todo.length;k+=BATCH)Bs.push(todo.slice(k,k+BATCH));let done=0;
   for(let k=0;k<Bs.length;k+=4)await Promise.all(Bs.slice(k,k+4).map(async b=>{try{const q=b.map(x=>({s:x.s,h:x.h.h})),a=await scoreBatch(q).catch(e=>{if(e.message==='cap')throw e;return scoreBatch(q)});b.forEach((x,j)=>{scored.set(x.h,a[j]);SCache.set(m,x.s,x.h.h,a[j])})}
    catch(e){if(e.message==='cap')capHit+=b.length;else fail+=b.length}done+=b.length;$('prog').value=done;st(`Scoring headlines: ${done} of ${todo.length} · spent $${LLM.used.usd.toFixed(3)}`)}))}
  const SL={};if(NEWS)for(const s in NEWS.M)for(const h of NEWS.M[s])if(scored.has(h))(SL[s]??=[]).push([h.d,scored.get(h)]);
  for(const s in SL){SL[s].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);const P=[0];for(const x of SL[s])P.push(P[P.length-1]+x[1]);SL[s].P=P}
  const lb=(A,d)=>{let lo=0,hi=A.length;while(lo<hi){const md=(lo+hi)>>1;if(A[md][0]<d)lo=md+1;else hi=md}return lo};
  const S7=new Float64Array(R.length),N7=new Int32Array(R.length);
  R.forEach((r,i)=>{const A=SL[r.s];if(!A)return;const dd=r.live?asof:r.dd,a=lb(A,back31(dd)),b=lb(A,dd);if(b>a){if(A[b-1][0]>=dd)throw new Error('Future headline reached the sentiment input for '+r.s+' on '+dd);S7[i]=(A.P[b]-A.P[a])/(b-a);N7[i]=b-a}}); // assert: every headline used is dated before the decision date // b: first headline dated on/after dd, so only earlier ones count
  const cov=a=>a.length?a.filter(i=>N7[i]>0).length/a.length:0,avS=a=>{const c=a.filter(i=>N7[i]>0);return c.length?c.reduce((x,i)=>x+S7[i],0)/c.length:0};
  const has7=cov(tr)>0;
  sec('s3b','3b · Headline sentiment (the 7th network input)',
   tbl(['Source of scores','Headlines'],[['Pre-scored in the headline file',SP.pre.toLocaleString()],['Picked under the cap ('+SP.cap.toLocaleString()+')'+(LLM.on()?'':' — LLM off, none sent'),SP.items.length.toLocaleString()],['  …already scored in this browser (free)',fromCache.toLocaleString()],['  …scored now by the LLM',(todo.length-fail-capHit).toLocaleString()],...(fail?[['  …failed (left unscored)',fail.toLocaleString()]]:[]),...(capHit?[['  …skipped: spending cap reached',capHit.toLocaleString()]]:[]),['Total with a score',scored.size.toLocaleString()]])
   +(LLM.used.calls?`<div class="note">This run: ${LLM.used.calls} API call${LLM.used.calls===1?'':'s'}, ${LLM.used.in.toLocaleString()} input + ${LLM.used.out.toLocaleString()} output tokens ≈ $${LLM.used.usd.toFixed(3)} with ${escH(m)} (cap $${(+$('usdcap').value||0).toFixed(2)}).</div>`:'')
   +tbl(['Block','Rows with ≥1 scored headline in the 31 days before','Mean sentiment of those rows'],[['Train',tr],['Validation',va],['Test',te]].map(([n,a])=>[n,pct(cov(a)),avS(a).toFixed(3)]))
   +`<div class="note">Each row’s sentiment = average score of that stock’s scored headlines dated from 31 days before its decision date up to, not including, the decision date. Rows with no scored headline get 0 (neutral). The model only sees the headline text, never a price or a date; it may still know how a company did later, so a gain here can be partly look-ahead.</div>`
   +(has7?`<button class="go" id="dlsc" type="button" style="width:auto;padding:8px 14px;margin-top:8px">Download scored headlines (CSV)</button><div class="note">Load that file as the headline file next time (it has a score column) to rerun with the same scores and no API key.</div>`
    :`<div class="msg neu">No headline has a sentiment score (LLM off or no key, and no score column in the file), so the 7th input would be 0 for every row. The network is trained once, on the 6 price features.</div>`));
  if(has7)$('dlsc').onclick=()=>{let c='symbol,timestamp,headline,score\n';for(const s in NEWS.M)for(const h of NEWS.M[s])if(scored.has(h))c+=`${s},${h.t},"${h.h.replace(/"/g,'""')}",${scored.get(h).toFixed(3)}\n`;saveFile('scored-headlines.csv',c,'text/csv')};
  // 4 normalise on training rows only
  const mu=[],sd=[];for(let f=0;f<NF;f++){let s=0;for(const i of tr)s+=R[i].f[f];const m=s/tr.length;let q=0;for(const i of tr)q+=(R[i].f[f]-m)**2;mu.push(m);sd.push(Math.sqrt(q/tr.length)||1)}
  {let s=0;for(const i of tr)s+=S7[i];const m7=s/tr.length;let q=0;for(const i of tr)q+=(S7[i]-m7)**2;mu.push(m7);sd.push(Math.sqrt(q/tr.length)||1)}
  const K=NF+1,X=new Float64Array(R.length*NF),X7=new Float64Array(R.length*K),Y=new Float64Array(R.length);
  R.forEach((r,i)=>{for(let f=0;f<NF;f++){const z=(r.f[f]-mu[f])/sd[f];X[i*NF+f]=z;X7[i*K+f]=z}X7[i*K+NF]=(S7[i]-mu[NF])/sd[NF];Y[i]=r.fw??0});
  const zm=(a,f)=>a.reduce((x,i)=>x+X7[i*K+f],0)/a.length;
  sec('s4','4 · Normalisation (statistics from the training rows only)',tbl(['Feature','Train mean','Train std dev','Validation mean after scaling','Test mean after scaling'],[...FN.slice(0,NF),...(has7?['sentiment (LLM)']:[])].map((n,f)=>[n,mu[f].toFixed(5),sd[f].toFixed(5),zm(va,f).toFixed(3),zm(te,f).toFixed(3)]))
   +`<div class="note">Validation, test and live rows were scaled with exactly these training means and std devs, never refit. After scaling, the training rows average 0 by construction; validation and test land near 0 but not exactly, which shows the training numbers were reused.</div>`);
  // 5 train: A = 6 price features; B = the same plus sentiment (same seed, same settings)
  const ytr=tr.reduce((a,i)=>a+Y[i],0)/tr.length;
  const trainOne=async(XX,k,id,title)=>{st('Training network…');$('prog').max=epochs;$('prog').value=0;const rng=rngf(11),net=mkNet([k,...hid,1],rng,ytr);
   const res=await trainNet(net,tr,va,XX,Y,{rng,epochs,lr,batch:+$('batch').value||256,patience:+$('pat').value||10,cap:+$('cap').value||20000},(h,ep)=>{$('prog').value=ep;st(`${title}: epoch ${ep}/${epochs}  train ${h.tr[ep-1].toFixed(5)}  val ${h.va[ep-1].toFixed(5)}`);sec(id,title,lossChart(h,0)+lossChart(h,0,true))});
   sec(id,title,lossChart(res.h,res.bi)+lossChart(res.h,res.bi,true)+`<div class="note">Architecture ${[k,...hid,1].join('→')}, ReLU, linear output, MSE, Adam (lr ${lr}). The network starts out predicting the training-average return (${pct(ytr)}) for every row: validation loss ${res.h.v0.toFixed(5)}, the dashed line. ${res.h.tr.length} epoch${res.h.tr.length===1?'':'s'} run.</div>`
    +(res.bi===0?`<div class="msg neu">The network never beat predicting the average: no epoch got validation loss below ${res.h.v0.toFixed(5)}. The inputs carry little usable signal here, so the weights were reset to the starting point and every stock gets the same predicted return (${pct(ytr)}); the network cannot rank them. A smaller network or a lower learning rate may do better. Report this as it is.</div>`
    :`<div class="note">Best validation loss ${res.best.toFixed(5)} at epoch ${res.bi}, ${(100*(1-res.best/res.h.v0)).toFixed(2)}% below predicting the average; weights restored to that epoch.</div>`));return{net,res}};
  const A6=await trainOne(X,NF,'s5','5 · Network A: 6 price features (sentiment left out)');
  const B7=has7?await trainOne(X7,K,'s5b','5b · Network B: 6 price features + LLM sentiment (7 inputs)'):null;
  if(!has7)sec('s5b','5b · Network B: 6 price features + LLM sentiment (7 inputs)','<div class="msg neu">Not trained: every sentiment value is 0 (offline), so network B would be network A with a dead input. Turn the LLM on with a key, or load a headline file with a score column, to get the with/without comparison.</div>');
  const net=A6.net,res=A6.res;
  // 6 evaluate on test (touched once)
  st('Evaluating, training comparison forest…');$('prog').removeAttribute('value');await tick();
  const pn=new Float64Array(R.length),p7=new Float64Array(R.length);for(const i of te){pn[i]=fwd(net,row(X,i,NF));if(B7)p7[i]=fwd(B7.net,row(X7,i,K))}
  const maj=tr.reduce((a,i)=>a+(R[i].y>0?1:0),0)*2>=tr.length?1:0,base=te.filter(i=>(R[i].y>0?1:0)===maj).length/te.length;
  const fo={trees:+$('ftrees').value||100,depth:+$('fdepth').value||5};$('prog').max=fo.trees;$('prog').value=0;
  const FA=await forestA2(R,tr,te,fo,(t,n)=>{$('prog').value=t;st(`Training Assignment 2 forest: tree ${t} of ${n}…`)});
  const pf=FA.pf,mF=dirTop(te,R,pf,.5),mS=dirTop(te,R,FA.ps,.5),mN=dirTop(te,R,pn,0);
  const reg=p=>{let se=0,sb=0,ae=0,ab=0;for(const i of te){const e=p[i]-R[i].fw,b=ytr-R[i].fw;se+=e*e;sb+=b*b;ae+=Math.abs(e);ab+=Math.abs(b)}return{mae:ae/te.length,maeB:ab/te.length,r2:1-se/sb}};
  const gN=reg(pn),maeN=gN.mae*te.length,maeB=gN.maeB*te.length,r2=gN.r2,m7=B7?dirTop(te,R,p7,0):null,g7=B7?reg(p7):null;
  const allAvg=te.reduce((a,i)=>a+R[i].fw,0)/te.length;
  sec('s6','6 · Model comparison on the test block',tbl(['Model','Direction accuracy','vs baseline','Mean abs. error','R² vs train-mean','Top-fifth avg return'],[
   [`Baseline (always “${maj?'up':'down'}”, train-mean return)`,pct(base),'–',f3(maeB/te.length),'0 (reference)','–'],
   [`Assignment 2 forest (your forest.js: ${fo.trees} trees, depth ${fo.depth})`,pct(mF.acc),((mF.acc-base)*100).toFixed(1)+' pts','n/a (classifier)','n/a (classifier)',pct(mF.top)],
   ['Assignment 2 single tree (no depth limit)',pct(mS.acc),((mS.acc-base)*100).toFixed(1)+' pts','n/a (classifier)','n/a (classifier)',pct(mS.top)],
   [`ANN, 6 features (${[NF,...hid,1].join('→')})`,pct(mN.acc),((mN.acc-base)*100).toFixed(1)+' pts',f3(maeN/te.length),r2.toFixed(4),pct(mN.top)],
   B7?[`ANN + LLM sentiment (${[K,...hid,1].join('→')})`,pct(m7.acc),((m7.acc-base)*100).toFixed(1)+' pts',f3(g7.mae),g7.r2.toFixed(4),pct(m7.top)]
     :['ANN + LLM sentiment','same as the 6-feature network (offline: sentiment is 0 everywhere)','','','','']])
   +(B7?`<div class="note"><b>With vs without sentiment</b> (same seed, settings and rows): direction accuracy ${((m7.acc-mN.acc)*100>=0?'+':'')+((m7.acc-mN.acc)*100).toFixed(1)} pts, R² ${(g7.r2-r2>=0?'+':'')+(g7.r2-r2).toFixed(4)}, top-fifth return ${(m7.top-mN.top>=0?'+':'')+((m7.top-mN.top)*100).toFixed(2)} pts. ${pct(cov(te))} of test rows had at least one scored headline in the 31 days before; the rest had sentiment 0.${B7.res.bi===0?' Note: network B never beat predicting the average on validation, so its row is the predict-the-average model. Any gap here comes from network A, not from sentiment adding information.':''}${res.bi===0?' Note: network A never beat predicting the average on validation, so its row is the predict-the-average model.':''}</div>`:'')
   +`<div class="note">Both models use the same ${NF} features (${FN.slice(0,NF).join(', ')}), the same training rows and the same test rows. Forest training accuracy ${pct(FA.trainAcc)}; most important features: ${FA.importance.map((v,f)=>[FN[f],v]).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([n,v])=>n+' '+v.toFixed(3)).join(', ')}. The forest votes up/down, so it has no return estimate to score with error or R²; it is compared on direction accuracy and top-fifth return. All test rows average ${pct(allAvg)} over 20 days. Top-fifth = realised return of the rows each model ranked highest.</div>`
   +(mN.acc>.8||mF.acc>.8||r2>.5?'<div class="msg bad">Accuracy above 80% or R² this high almost certainly means a leak. Do not trust this run.</div>':(mN.acc-base< -.01?`<div class="msg neu">The 6-feature network is ${((base-mN.acc)*100).toFixed(1)} points below the baseline on test: what it learned on the training and validation years did not carry over to the test period. Report that as it is.</div>`:mN.acc-base<.01?'<div class="msg neu">The network is within about a point of the baseline: it found almost nothing. Report that as it is.</div>':'')));
  // 7 predictions + sentiment (live rows: as of the final bar)
  // Live ranking uses whichever network had the lower validation loss (never the test block). Ties go to A, the simpler one.
  const useB=!!B7&&B7.res.best<A6.res.best;
  const live=lv.map(i=>{const p6=fwd(net,row(X,i,NF)),p7=B7?fwd(B7.net,row(X7,i,K)):p6;return{s:R[i].s,px:R[i].px,p6,p7,pred:useB?p7:p6,s7:S7[i]}}).sort((a,b)=>b.pred-a.pred),P=Math.min(live.length,Math.max(20,3*N)),pool=live.slice(0,P);
  st('Scoring sentiment…');
  const hl=s=>((NEWS&&NEWS.M[s])||[]).filter(h=>h.d<asof&&h.d>=fromS).slice(-8);
  pool.forEach(c=>{c.hs=hl(c.s);if(c.hs.some(h=>h.d>=asof))throw new Error('Future headline reached the prompt for '+c.s)});
  for(let k=0;k<pool.length;k+=4)await Promise.all(pool.slice(k,k+4).map(async c=>{const r=await scoreSent(c.s,c.hs,asof);c.sent=r.score;c.reason=r.reason;c.llm=r.llm}));
  pool.forEach(c=>c.fin=c.pred+w*c.sent);const ranked=[...pool].sort((a,b)=>b.fin-a.fin);
  const nLLM=pool.filter(c=>c.llm).length;
  sec('s7',`7 · Per-stock predictions and sentiment (as of ${DATA.mx} close; decision date ${asof})`,tbl(['#','Stock',...(B7?[`Pred. A (6 inputs)${useB?'':' ✓'}`,'Sentiment input',`Pred. B (7 inputs)${useB?' ✓':''}`]:['Predicted 20d return']),'Headlines','Summary sentiment','Reason','Final score'],ranked.map((c,i)=>[i+1,c.s,...(B7?[sg3(c.p6),c.s7.toFixed(2),sg3(c.p7)]:[sg3(c.pred)]),c.hs.length,c.sent.toFixed(2),escH(c.reason),sg3(c.fin)]))
   +`<div class="note">${nLLM?`${nLLM} of ${pool.length} stocks scored by the LLM.`:'Offline: every sentiment is 0.00, so the ranking is the network’s alone.'} ${B7?`Ranking uses network ${useB?'B (with sentiment)':'A (without sentiment)'} (✓): its validation loss was lower (A ${A6.res.best.toFixed(5)}, B ${B7.res.best.toFixed(5)}). Sentiment input = 31-day average of scored headlines, used only by B. Summary sentiment is a separate one-call-per-stock score with a reason; final score = prediction + weight × summary sentiment.`:'Predictions come from network A (6 price features); no historical sentiment was available, so sentiment enters only through the weight.'} Headlines shown to the model: published on or after ${fromS} and strictly before ${asof}.</div>`);
  // 8 allocate (budget = cash + value of holdings, minus a small reserve for fees if needed), 9 plan
  const hold={},lastPx={};live.forEach(c=>lastPx[c.s]=c.px);
  ($('hold').value||'').split(/\r?\n/).forEach(l=>{const p=l.split(',').map(x=>x.trim());if(!p[0])return;const s=p[0].toUpperCase(),q=parseInt(p[1]);if(!DATA.st[s]||!(q>=0))throw new Error(`Holding “${l}” is not a known stock with a share count.`);hold[s]=q;lastPx[s]=lastPx[s]??DATA.st[s].c[DATA.st[s].c.length-1]});
  const total=cash+Object.keys(hold).reduce((a,s)=>a+hold[s]*lastPx[s],0);
  const noSent=[...live].sort((a,b)=>b.p6-a.p6).slice(0,N).map(c=>c.s),tiedA=live.every(c=>Math.abs(c.p6-live[0].p6)<1e-9);
  let plan=null,picks=null,hair=0,why='';const alim=+$('alim').value||200000,px={};for(const s in lastPx)px[s]=Math.round(lastPx[s]*100);
  st('Planning trades with the Assignment 1 A* search…');$('prog').removeAttribute('value');
  for(let k=0;k<=20&&!plan;k++){const bud=total*(1-k*.01)/N,pk=[];for(const c of ranked){if(pk.length>=N)break;const sh=Math.floor(bud/c.px);if(sh>=1)pk.push({...c,sh})}
   const goal={};pk.forEach(p=>goal[p.s]=p.sh);
   const r=await planA1(hold,goal,px,Math.round(cash*100),Math.round(fee*100),alim);
   if(r.steps){plan={...r,method:'astar'};picks=pk;hair=k}
   else if(r.limit){const pl=planTrades(hold,goal,px,Math.round(cash*100),Math.round(fee*100));if(pl){plan={...pl,method:'backup'};picks=pk;hair=k}}
   else why=r.infeasible[0]}
  if(!plan)throw new Error('No legal trade sequence reaches an affordable portfolio. '+(why||'Check cash, fee and holdings.'));
  const spent=picks.reduce((a,p)=>a+p.sh*p.px,0),csv='Symbol,Target Shares,Price ($)\n'+picks.map(p=>`${p.s},${p.sh},${p.px.toFixed(2)}`).join('\n');
  const chg=picks.filter(p=>!noSent.includes(p.s)).length;
  sec('s8','8 · Goal portfolio',`<div class="note">Budget = cash + current holdings = ${usd(total)}${hair?`, reduced ${hair}% to leave room for fees`:''}; equal dollars (${usd(total*(1-hair*.01)/N)}) across the top ${picks.length}. ${tiedA?'Without sentiment every stock has the same predicted return, so there is no ranking to compare against.':`Without sentiment (network A alone) the top ${N} would be ${noSent.join(', ')}; sentiment changed ${chg} pick${chg===1?'':'s'}.`}</div>`
   +tbl(['Stock','Shares','Price','Value','Predicted','Sentiment'],picks.map(p=>[p.s,p.sh.toLocaleString(),usd(p.px),usd(p.sh*p.px),sg3(p.pred),p.sent.toFixed(2)]))+`<div class="note">Goal portfolio value ${usd(spent)} · assignment 1 format below.</div><textarea rows="${Math.min(10,picks.length+2)}" readonly>${csv}</textarea><div class="row" style="margin-top:8px"><div><button id="dl" type="button">Download CSV</button></div></div>`);
  $('dl').onclick=()=>saveFile('goal-portfolio.csv',csv,'text/csv');
  const cashEnd=plan.steps.length?plan.steps[plan.steps.length-1].cashAfter:Math.round(cash*100);
  sec('s9','9 · Planned trade sequence',(plan.method==='astar'?`<div class="msg ok">${plan.steps.length} trade${plan.steps.length===1?'':'s'}, total fees ${usd(plan.fees/100)}. Planned by your Assignment 1 A* search with heuristic h2. h2 never overestimates, so this is the fewest trades possible (ties broken toward the most cash left). A* expanded ${plan.expansions.toLocaleString()} states in ${Math.round(plan.ms)} ms; h2's first estimate was ${plan.h0} trades.</div>`
   :`<div class="msg neu">${plan.steps.length} trade${plan.steps.length===1?'':'s'}, total fees ${usd(plan.fees/100)}. A* stopped at its ${alim.toLocaleString()}-state limit, so the backup planner made this plan: legal, cash never below zero, ${plan.optimal?'and it matches the per-stock lower bound, so it is still the fewest trades.':`within ${plan.steps.length-plan.lower} trade(s) of the lower bound of ${plan.lower}.`} Raise the A* state limit to let A* search further.</div>`)
   +tbl(['#','Side','Stock','Qty','Price','Value','Fee','Cash after'],plan.steps.map((t,i)=>[i+1,`<b style="color:var(--${t.dir==='BUY'?'buy':'sell'})">${t.dir}</b>`,t.sym,t.lot,usd(lastPx[t.sym]),usd(t.lot*lastPx[t.sym]),usd(fee),usd(t.cashAfter/100)]))+`<div class="note">Cash never goes below zero: the lowest balance after any trade is ${usd(Math.min(...plan.steps.map(t=>t.cashAfter),Math.round(cash*100))/100)}. Cash at the end: ${usd(cashEnd/100)}.</div>`);
  // 10 explain
  st('Writing explanation…');
  const nets=Object.keys(plan.net).filter(s=>plan.net[s]).map(s=>`${plan.net[s]>0?'buy':'sell'} ${Math.abs(plan.net[s])} shares of ${s}`);
  const facts=`Cash entered: ${usd(cash)}. Fee per trade: ${usd(fee)}.\nRanking network: ${useB?'7 inputs, with headline sentiment':'6 price features only'}.\nTarget portfolio:\n`+picks.map(p=>`- ${p.s}: ${p.sh} shares at ${usd(p.px)}, predicted return ${pct(p.pred)}, sentiment ${p.sent.toFixed(2)} (${p.reason})`).join('\n')+`\nNet moves: ${nets.join('; ')||'none'}.\nTrades: ${plan.steps.length}. Total fees: ${usd(plan.fees/100)}. Cash left: ${usd(cashEnd/100)}.`;
  const tpl=`This plan aims for ${picks.length} stocks the network ranked highest for the next 20 days: ${picks.map(p=>p.s).join(', ')}. ${nLLM?'News sentiment adjusted the ranking.':'News sentiment was offline, so the ranking is the network’s alone.'} It takes ${plan.steps.length} trades costing ${usd(plan.fees/100)} in fees and leaves ${usd(cashEnd/100)} in cash. Predictions are estimates, not promises.`;
  const ex=await explain(facts,tpl),nums=s=>(s.match(/\d[\d,]*(?:\.\d+)?/g)||[]).map(x=>parseFloat(x.replace(/,/g,''))),known=new Set(nums(ex.prompt)),extra=ex.llm?[...new Set(nums(ex.text).filter(x=>!known.has(x)))]:[];
  const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  sec('s10','10 · Written plan',(ex.llm?'':`<div class="${ex.why&&ex.why.startsWith('LLM switched')?'note':'msg bad'}">Offline template: ${ex.why||'no LLM call'}.</div>`)+`<div class="msg neu" style="white-space:pre-wrap">${esc(ex.text)}</div>`+(ex.llm?(extra.length?`<div class="msg bad">Numbers in the explanation that were not in the prompt: ${extra.join(', ')}. The model invented them.</div>`:'<div class="note">Every number in the explanation appears in the prompt.</div>'):'')+`<details${ex.llm?' open':''}><summary>Raw prompt sent</summary><div class="pre">${esc(ex.prompt)}</div></details>`);
  st('Done.')
 }catch(e){const x=$('s10')?'':'';O.insertAdjacentHTML('beforeend','<div class="msg bad">'+e.message+'</div>');$('status').textContent=''}
 finally{btn.disabled=false;$('prog').style.display='none'}};
