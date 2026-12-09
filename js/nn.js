// Feed-forward network: inputs -> hidden (ReLU) -> 1 linear output, MSE loss, Adam, early stopping on validation.
function gauss(r){return Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(6.2832*r())}
function mkNet(sz,r,b0){const W=[],B=[];for(let l=0;l<sz.length-1;l++){const i=sz[l],o=sz[l+1],s=Math.sqrt(2/i);W.push(Float64Array.from({length:i*o},()=>gauss(r)*s));B.push(new Float64Array(o))}
 // Output layer starts at zero weights and bias = training-mean return, so before any training the network
 // predicts the average for every row: the reference it has to beat.
 W[W.length-1].fill(0);B[B.length-1][0]=b0;const z=a=>a.map(x=>new Float64Array(x.length));
 return{sz,W,B,acts:sz.map(n=>new Float64Array(n)),dl:sz.map(n=>new Float64Array(n)),gW:z(W),gB:z(B),mW:z(W),vW:z(W),mB:z(B),vB:z(B),t:0}}
function fwd(n,x){const a=n.acts,L=n.W.length;a[0].set(x);
 for(let l=0;l<L;l++){const i=n.sz[l],o=n.sz[l+1],w=n.W[l],b=n.B[l],x0=a[l],y=a[l+1];
  for(let j=0;j<o;j++){let s=b[j];for(let k=0;k<i;k++)s+=w[j*i+k]*x0[k];y[j]=l<L-1&&s<0?0:s}}return a[L][0]}
function bwd(n,err){const L=n.W.length;n.dl[L][0]=err;
 for(let l=L-1;l>=0;l--){const i=n.sz[l],o=n.sz[l+1],a=n.acts[l],d=n.dl[l+1],dp=n.dl[l],w=n.W[l];if(l>0)dp.fill(0);
  for(let j=0;j<o;j++){const dj=d[j];if(dj===0)continue;n.gB[l][j]+=dj;for(let k=0;k<i;k++){n.gW[l][j*i+k]+=dj*a[k];if(l>0)dp[k]+=dj*w[j*i+k]}}
  if(l>0)for(let k=0;k<i;k++)if(a[k]<=0)dp[k]=0}}
function adam(n,lr,bs){n.t++;const b1=.9,b2=.999,c1=1-b1**n.t,c2=1-b2**n.t;
 for(let l=0;l<n.W.length;l++)for(const[P,G,M,V]of[[n.W[l],n.gW[l],n.mW[l],n.vW[l]],[n.B[l],n.gB[l],n.mB[l],n.vB[l]]])
  for(let k=0;k<P.length;k++){const g=G[k]/bs;M[k]=b1*M[k]+(1-b1)*g;V[k]=b2*V[k]+(1-b2)*g*g;P[k]-=lr*(M[k]/c1)/(Math.sqrt(V[k]/c2)+1e-8);G[k]=0}}
const snap=n=>({W:n.W.map(w=>w.slice()),B:n.B.map(b=>b.slice())}),restore=(n,s)=>{s.W.forEach((w,l)=>n.W[l].set(w));s.B.forEach((b,l)=>n.B[l].set(b))};
const row=(X,q,k=NF)=>X.subarray(q*k,q*k+k); // k = inputs per row (6 or 7)
function mse(n,idx,X,Y){let s=0;for(const q of idx){const e=fwd(n,row(X,q,n.sz[0]))-Y[q];s+=e*e}return s/idx.length}
// Epoch 0 (the untrained, predict-the-average network) is scored on validation too and is a valid early-stopping
// choice, so the network handed on is never worse on validation than predicting the average.
async function trainNet(net,tr,va,X,Y,o,onEpoch){const r=o.rng,h={tr:[],va:[],v0:mse(net,va,X,Y)};let best=h.v0,bi=0,bs=snap(net),bad=0;const idx=Int32Array.from(tr);
 for(let ep=1;ep<=o.epochs;ep++){const m=Math.min(idx.length,o.cap);
  for(let i=0;i<m;i++){const j=i+Math.floor(r()*(idx.length-i)),t=idx[i];idx[i]=idx[j];idx[j]=t}
  let se=0;for(let s=0;s<m;s+=o.batch){const e=Math.min(m,s+o.batch);for(let k=s;k<e;k++){const q=idx[k],er=fwd(net,row(X,q,net.sz[0]))-Y[q];se+=er*er;bwd(net,2*er)}adam(net,o.lr,e-s)}
  const vl=mse(net,va,X,Y);h.tr.push(se/m);h.va.push(vl);
  if(vl<best){best=vl;bi=ep;bs=snap(net);bad=0}else bad++;
  onEpoch(h,ep,bad>=o.patience);if(bad>=o.patience)break;await tick()}
 restore(net,bs);return{h,best,bi}}
