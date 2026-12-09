// Loading price history: CSV parsing and synthetic demo data
const iso=s=>{s=s.replace(/"/g,'').trim();if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);if(/^\d{5}(\.\d+)?$/.test(s))return new Date(Date.UTC(1899,11,30)+Math.floor(+s)*864e5).toISOString().slice(0,10);const d=new Date(s);return isNaN(d)?null:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function loadCSV(txt){
 const L=txt.split(/\r?\n/),hd=L[0].split(',').map(s=>s.replace(/"/g,'').trim().toLowerCase()),ix=a=>hd.findIndex(h=>a.includes(h));
 const di=ix(['date','datetime','timestamp','day']),si=ix(['symbol','ticker','name','stock','code']),ci=ix(['close','adj close','adj_close','adjclose','close_price','price']),vi=ix(['volume','vol']);
 if([di,si,ci,vi].some(i=>i<0))throw new Error('Header must contain date, symbol (or ticker/name), close and volume columns.');
 const S={};for(let i=1;i<L.length;i++){const l=L[i];if(!l)continue;const p=l.includes('"')?l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/):l.split(',');
  const c=parseFloat(p[ci]),v=parseFloat(p[vi]),d=iso(p[di]||'');if(!(c>0)||isNaN(v)||!d)continue;(S[p[si].replace(/"/g,'').trim().toUpperCase()]??=[]).push([d,c,v])}
 const st={};let rows=0,mn='9',mx='0';
 for(const k in S){const a=S[k].sort((x,y)=>x[0]<y[0]?-1:x[0]>y[0]?1:0);if(a.length<50+H+30)continue;st[k]={d:a.map(x=>x[0]),c:a.map(x=>x[1]),v:a.map(x=>x[2])};rows+=a.length;
  if(a[0][0]<mn)mn=a[0][0];if(a[a.length-1][0]>mx)mx=a[a.length-1][0]}
 const n=Object.keys(st).length;if(!n)throw new Error('No stock has enough history (need at least '+(50+H+30)+' rows).');
 const all=[...new Set(Object.values(st).flatMap(s=>s.d))].sort();
 return{st,n,rows,mn,mx,all,R:null}}
function makeSample(){const r=rngf(7),g=()=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(6.2832*r());let out='date,symbol,close,volume\n';
 const days=[];const d=new Date(Date.UTC(2019,0,2));while(days.length<1500){if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()+1)}
 const mk=days.map(()=>.0003+.008*g()),P=[];for(let s=0;s<40;s++){let p=20+r()*280,dr=0,beta=.6+r()*.8,vb=1e5+r()*2e6;const sym='SYN'+String(s+1).padStart(2,'0');
  for(let t=0;t<days.length;t++){dr=.97*dr+.0006*g();const ret=beta*mk[t]+dr+.012*g();p*=1+ret;out+=`${days[t]},${sym},${p.toFixed(2)},${Math.round(vb*Math.exp(.3*g())*(1+8*Math.abs(ret)))}\n`}}return out}

// ---- news: CSV with symbol, timestamp (or date), headline ----
function loadNews(txt){const L=txt.split(/\r?\n/),hd=L[0].split(',').map(s=>s.replace(/"/g,'').trim().toLowerCase()),ix=a=>hd.findIndex(h=>a.includes(h));
 const si=ix(['symbol','ticker','name','stock']),ti=ix(['timestamp','date','datetime','time','published']),hi=ix(['headline','title','text']),ci=ix(['score','sentiment']);
 if([si,ti,hi].some(i=>i<0))throw new Error('News file needs symbol, timestamp (or date) and headline columns.');
 const M={};let n=0,mn='9',mx='0';
 for(let i=1;i<L.length;i++){const l=L[i];if(!l)continue;const p=l.includes('"')?l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/):l.split(',');const d=iso(p[ti]||'');if(!d||!p[hi])continue;
  const o={d,t:p[ti].replace(/"/g,'').trim(),h:p[hi].replace(/"/g,'').trim()},v=ci<0?NaN:parseFloat(p[ci]);if(isFinite(v))o.sc=Math.max(-1,Math.min(1,v)); // optional pre-scored column
  (M[p[si].replace(/"/g,'').trim().toUpperCase()]??=[]).push(o);n++;if(d<mn)mn=d;if(d>mx)mx=d}
 for(const k in M)M[k].sort((a,b)=>a.t<b.t?-1:a.t>b.t?1:0);return{M,n,syms:Object.keys(M).length,mn,mx}}
// Typed/pasted headlines: one per line "SYMBOL, date or timestamp, headline". The headline may contain commas.
function parseTyped(txt){const M={},bad=[];let n=0;
 txt.split(/\r?\n/).forEach((l,k)=>{if(!l.trim())return;const a=l.indexOf(','),b=a<0?-1:l.indexOf(',',a+1);
  const s=a<0?'':l.slice(0,a).replace(/"/g,'').trim().toUpperCase(),t=b<0?'':l.slice(a+1,b).replace(/"/g,'').trim(),h=b<0?'':l.slice(b+1).trim().replace(/^"|"$/g,'').trim();
  const d=/^\d{4}-\d{2}-\d{2}/.test(t)||/[a-z]/i.test(t)||/\d+[\/.-]\d+[\/.-]\d+/.test(t)?iso(t):null;
  if(!s||!d||!h){bad.push(k+1);return}(M[s]??=[]).push({d,t,h});n++});return{M,n,bad}}
// File headlines + typed headlines in one store, same shape as loadNews returns.
function mergeNews(file,typed){if(!typed.n)return file;const M={};
 for(const src of[file?file.M:{},typed.M])for(const k in src)(M[k]??=[]).push(...src[k]);
 let n=0,mn='9',mx='0';for(const k in M){M[k].sort((a,b)=>a.t<b.t?-1:a.t>b.t?1:0);n+=M[k].length;for(const h of M[k]){if(h.d<mn)mn=h.d;if(h.d>mx)mx=h.d}}
 return{M,n,syms:Object.keys(M).length,mn,mx}}
// Fictional demo headlines for the synthetic demo tickers. Random: carries no information about returns.
function makeNews(D){const r=rngf(3),P=['raises full-year outlook','beats quarterly earnings estimates','announces share buyback','wins large new contract'],N=['cuts full-year outlook','misses quarterly earnings estimates','faces regulatory investigation','announces product recall'],U=['names new chief financial officer','schedules annual shareholder meeting'];
 let out='symbol,timestamp,headline\n';const all=D.all,last=all.length;
 for(const s in D.st){for(let i=60;i<last;i+=Math.floor(15+r()*10)){const x=r(),ph=x<.35?P[Math.floor(r()*4)]:x<.7?N[Math.floor(r()*4)]:U[Math.floor(r()*2)];out+=`${s},${all[i]} 09:00,"${s} ${ph}"\n`}
  if(r()<.8){const i=last-1-Math.floor(r()*15);out+=`${s},${all[i]} 09:00,"${s} ${(r()<.5?P:N)[Math.floor(r()*4)]}"\n`}}return out}
