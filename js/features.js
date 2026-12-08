// ---- features & labels (every feature uses bars at index <= a; row is dated d[a+1], the first day it could be acted on) ----
function buildRows(D){const R=[];for(const s in D.st){const{d,c,v}=D.st[s],n=c.length,r=new Float64Array(n);for(let i=1;i<n;i++)r[i]=c[i]/c[i-1]-1;
 for(let a=50;a<n;a++){let s50=0,s20=0,v20=0,hi=0,mu=0,sd=0;for(let k=0;k<50;k++){s50+=c[a-k];if(k<20){s20+=c[a-k];v20+=v[a-k];mu+=r[a-k];if(c[a-k]>hi)hi=c[a-k]}}
  mu/=20;for(let k=0;k<20;k++)sd+=(r[a-k]-mu)**2;sd=Math.sqrt(sd/19);const m50=s50/50,av=v20/20/**/;
  const f=[c[a]/c[a-5]-1,c[a]/c[a-20]-1,c[a]/m50,s20/20/m50,av>0?v[a]/av:1,sd,c[a]/c[a-10]-1,c[a]/hi];if(f.some(x=>!isFinite(x)))continue;
  const lab=a+H<n;R.push({s,dd:a+1<n?d[a+1]:'next session',end:lab?d[a+H]:null,f,y:lab?(c[a+H]>c[a]?1:0):-1,fw:lab?c[a+H]/c[a]-1:null,px:c[a],ld:d[a],live:a===n-1})}}
 R.sort((x,y)=>x.dd<y.dd?-1:x.dd>y.dd?1:0);return R}
