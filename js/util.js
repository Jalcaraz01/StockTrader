// Constants, formatting helpers, seeded RNG, file saving
const H=20,NB=64,FN=['ret5','ret20','px/ma50','ma20/ma50','vol/avg20','volat20','ret10','px/high20'],F=FN.length,NF=6; // NF: features fed to BOTH the forest and the network (first six of FN)
const $=i=>document.getElementById(i);let DATA=null,SAMPLE='';
const pct=x=>(100*x).toFixed(1)+'%',usd=x=>'$'+x.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const rngf=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
async function saveFile(name,text,mime){try{const dl=window.claude?await window.claude.use('downloads'):null,b=new Blob([text],{type:mime});
 if(dl)await dl.save({filename:name,data:b});else{const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000)}}
 catch(e){if(!e||e.code!=='declined')alert('Could not save the file. Copy the text from the box instead.')}}
const tick=()=>new Promise(r=>setTimeout(r,0));
