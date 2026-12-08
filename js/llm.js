// The LLM handles words only. It never sees a price to compute with, never does arithmetic, never gets a date to work out.
// Any failure (toggle off, no key, network error, bad JSON) falls back to score 0 / "offline" and the app keeps running.
const LLM={async call(prompt,max){const k=$('key').value.trim();if(!$('llm').checked||!k)throw new Error('offline');
 const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':k,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
  body:JSON.stringify({model:$('model').value.trim(),max_tokens:max,messages:[{role:'user',content:prompt}]})});
 if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();return(j.content||[]).map(c=>c.text||'').join('')}};
function sentPrompt(sym,hs,asof){return`You score financial news sentiment.\nStock: ${sym}\nHeadlines (all published before ${asof}):\n`+hs.map((h,i)=>` ${i+1}. "${h.h}"`).join('\n')+`\nReturn JSON only:\n{"score": <-1.0 to 1.0>, "reason": "<12 words max>"}`}
async function scoreSent(sym,hs,asof){if(!hs.length)return{score:0,reason:'No headlines in window',llm:false,n:0};
 try{const t=await LLM.call(sentPrompt(sym,hs,asof),120),j=JSON.parse(t.match(/\{[\s\S]*\}/)[0]),s=Math.max(-1,Math.min(1,+j.score));if(!isFinite(s))throw 0;
  return{score:s,reason:String(j.reason||'').slice(0,120),llm:true,n:hs.length}}catch(e){return{score:0,reason:'offline',llm:false,n:hs.length}}}
async function explain(facts,template){const prompt=`You explain a stock trade plan to a non-expert in one short paragraph (at most 120 words). Use ONLY the numbers given below. Do not add, compute or recall any other figure, price or date.\n\n${facts}`;
 try{return{prompt,text:(await LLM.call(prompt,400)).trim(),llm:true}}catch(e){return{prompt,text:template,llm:false}}}
