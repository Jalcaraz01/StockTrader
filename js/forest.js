// ---- random forest on binned features ----
function pick(m,rng){const a=[...Array(NF).keys()];for(let i=0;i<m;i++){const j=i+Math.floor(rng()*(NF-i));[a[i],a[j]]=[a[j],a[i]]}return a.slice(0,m)}
function grow(Xb,y,idx,o,rng,imp){const nf=[],nt=[],nl=[],nr=[],np=[],cnt=new Int32Array(NB),pos=new Int32Array(NB);
 function node(lo,hi,dep){const id=nf.length;nf.push(-1);nt.push(0);nl.push(-1);nr.push(-1);const n=hi-lo;let n1=0;for(let i=lo;i<hi;i++)n1+=y[idx[i]];np.push(n1/n);
  if(dep>=o.depth||n<2*o.leaf||n1===0||n1===n)return id;const g0=n*(1-((n1/n)**2+((n-n1)/n)**2));let bf=-1,bt=0,bg=g0-1e-9;
  for(const f of pick(o.mtry,rng)){cnt.fill(0);pos.fill(0);for(let i=lo;i<hi;i++){const q=idx[i],b=Xb[q*NF+f];cnt[b]++;pos[b]+=y[q]}
   let cl=0,pl=0;for(let b=0;b<NB-1;b++){cl+=cnt[b];pl+=pos[b];const cr=n-cl;if(cl<o.leaf||cr<o.leaf)continue;const pr=n1-pl;
    const w=cl*(1-((pl/cl)**2+((cl-pl)/cl)**2))+cr*(1-((pr/cr)**2+((cr-pr)/cr)**2));if(w<bg){bg=w;bf=f;bt=b}}}
  if(bf<0)return id;imp[bf]+=g0-bg;let i=lo,j=hi-1;while(i<=j){if(Xb[idx[i]*NF+bf]<=bt)i++;else{const t=idx[i];idx[i]=idx[j];idx[j]=t;j--}}
  nf[id]=bf;nt[id]=bt;nl[id]=node(lo,i,dep+1);nr[id]=node(i,hi,dep+1);return id}
 node(0,idx.length,0);return{nf,nt,nl,nr,np}}
const walk=(T,Xb,q)=>{let k=0;while(T.nf[k]>=0)k=Xb[q*NF+T.nf[k]]<=T.nt[k]?T.nl[k]:T.nr[k];return T.np[k]};
