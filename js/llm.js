// The LLM handles words only. It never sees a price to compute with, never does arithmetic, never gets a date to work out.
// Any failure (toggle off, no key, network error, bad JSON, spending cap reached) falls back to score 0 / "offline" and the app keeps running.

// US$ per million tokens [input, output]. An unknown model is priced high so the spending cap stays on the safe side.
const PRICE={'claude-haiku-5-5':[.1,.5],'claude-haiku-4-5':[1,5],'claude-sonnet-5-5':[2,10],'claude-sonnet-5':[2,10],'claude-sonnet-4-6':[3,15],'claude-opus-5-5':[4,20],'claude-opus-5':[5,25],'claude-fable-5-2':[8,40]};
const priceOf=m=>PRICE[m]||[10,50];
const LLM={used:{in:0,out:0,calls:0,usd:0},capUSD:Infinity,reset(cap){this.used={in:0,out:0,calls:0,usd:0};this.capUSD=cap>0?cap:Infinity},
 on(){return $('llm').checked&&!!$('key').value.trim()},
 async call(prompt,max){const k=$('key').value.trim(),m=$('model').value.trim();if(!$('llm').checked||!k)throw new Error('offline');
  if(this.used.usd>=this.capUSD)throw new Error('cap');
  // Low effort: these are short classification and summary jobs. Older models reject the field, so retry once without it.
  const send=lo=>fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':k,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
   body:JSON.stringify({model:m,max_tokens:max,...(lo?{output_config:{effort:'low'}}:{}),messages:[{role:'user',content:prompt}]})});
  let r=await send(true);if(r.status===400)r=await send(false);
  if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json(),u=j.usage||{},p=priceOf(m);
  this.used.in+=u.input_tokens||0;this.used.out+=u.output_tokens||0;this.used.calls++;this.used.usd+=((u.input_tokens||0)*p[0]+(u.output_tokens||0)*p[1])/1e6;
  if(j.stop_reason==='refusal')throw new Error('refusal');
  return(j.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('')}};

// Score cache in the browser (localStorage), so a rerun with the same model and headlines costs nothing.
const SCache={k:(m,s,h)=>'sc|'+m+'|'+s+'|'+h,
 get(m,s,h){try{const v=localStorage.getItem(this.k(m,s,h));return v==null?null:+v}catch(e){return null}},
 set(m,s,h,v){try{localStorage.setItem(this.k(m,s,h),String(v))}catch(e){}}};

// Historical headline scoring for the 7th network input: ~25 headlines per call, one number each.
const BATCH=25;
function batchPrompt(items){return`Rate each news headline for the company named by its ticker, from -1 (clearly bad news for that company) to +1 (clearly good news). Use 0 if it is neutral or not about that company. Judge only the wording of the headline; do not use anything you know about later events.\n\n`
 +items.map((x,i)=>`${i+1}. [${x.s}] ${x.h}`).join('\n')+`\n\nReturn JSON only: an array of exactly ${items.length} numbers in the same order, for example [0.4, -0.2, 0].`}
async function scoreBatch(items){const t=await LLM.call(batchPrompt(items),1500),a=JSON.parse(t.match(/\[[\s\S]*\]/)[0]);
 if(!Array.isArray(a)||a.length!==items.length)throw new Error('wrong length');return a.map(v=>{v=+v;return isFinite(v)?Math.max(-1,Math.min(1,v)):0})}
// Rough cost before running: ~18 tokens per headline line + ~110 of instructions in; ~6 per score + ~250 of short thinking out.
function estimateCost(nH,model){const calls=Math.ceil(nH/BATCH),tin=calls*110+nH*18,tout=calls*250+nH*6,p=priceOf(model);return{calls,tin,tout,usd:(tin*p[0]+tout*p[1])/1e6}}

// Per-stock summary on the final date (score + short reason), shown in stage 7.
function sentPrompt(sym,hs,asof){return`You score financial news sentiment.\nStock: ${sym}\nHeadlines (all published before ${asof}):\n`+hs.map((h,i)=>` ${i+1}. "${h.h}"`).join('\n')+`\nReturn JSON only:\n{"score": <-1.0 to 1.0>, "reason": "<12 words max>"}`}
async function scoreSent(sym,hs,asof){if(!hs.length)return{score:0,reason:'No headlines in window',llm:false,n:0};
 const m=$('model').value.trim(),key='sum|'+asof+'|'+hs.map(h=>h.h).join('|');
 if(LLM.on())try{const c=localStorage.getItem(SCache.k(m,sym,key));if(c)return{...JSON.parse(c),llm:true,cached:true,n:hs.length}}catch(e){}
 try{const t=await LLM.call(sentPrompt(sym,hs,asof),1000),j=JSON.parse(t.match(/\{[\s\S]*\}/)[0]),s=Math.max(-1,Math.min(1,+j.score));if(!isFinite(s))throw 0;
  const out={score:s,reason:String(j.reason||'').slice(0,120)};try{localStorage.setItem(SCache.k(m,sym,key),JSON.stringify(out))}catch(e){}
  return{...out,llm:true,n:hs.length}}catch(e){return{score:0,reason:e&&e.message==='cap'?'spending cap reached':'offline',llm:false,n:hs.length}}}
async function explain(facts,template){const prompt=`You explain a stock trade plan to a non-expert in one short paragraph (at most 120 words). Use ONLY the numbers given below. Do not add, compute or recall any other figure, price or date.\n\n${facts}`;
 const once=async()=>{const t=(await LLM.call(prompt,2000)).trim();if(!t)throw new Error('empty reply');return t};
 try{return{prompt,text:await once(),llm:true}}catch(e){
  // One retry for busy/rate-limit/network errors; offline and spending cap are final.
  if(!['offline','cap'].includes(e.message)){await new Promise(r=>setTimeout(r,3000));try{return{prompt,text:await once(),llm:true}}catch(e2){e=e2}}
  return{prompt,text:template,llm:false,why:e.message==='offline'?'LLM switched off or no API key':e.message==='cap'?'spending cap reached':'the call failed ('+(e.message||'network error')+')'}}}
