import { supabase } from './auth-client.js?v=1.0.2';

const style = document.createElement('style');
style.textContent = `
#ccCookingHelpdeskLauncher{position:fixed;right:24px;bottom:86px;z-index:1200;border:0;border-radius:999px;background:var(--accent,#9b4637);color:#fff;padding:14px 19px;font:600 14px Arial,sans-serif;box-shadow:0 5px 22px #0002;cursor:pointer}
#ccCookingHelpdesk{position:fixed;right:24px;bottom:150px;width:min(520px,calc(100vw - 28px));height:min(720px,calc(100dvh - 150px));z-index:1201;background:var(--paper,#fffdf8);color:var(--ink,#28231f);border:1px solid var(--line,#ddd5ca);border-radius:18px;box-shadow:0 12px 45px #0003;display:none;overflow:hidden;grid-template-rows:auto 1fr auto}
#ccCookingHelpdesk.open{display:grid}
#ccCookingHelpdesk .cc-help-head{padding:16px 18px;border-bottom:1px solid var(--line,#ddd5ca);display:flex;align-items:center;justify-content:space-between;gap:12px}
#ccCookingHelpdesk .cc-help-title{font:24px Georgia,serif;margin:0}
#ccCookingHelpdesk .cc-help-sub{font:12px Arial,sans-serif;color:var(--muted,#766f67);margin:5px 0 0}
#ccCookingHelpdesk .cc-help-close{border:0;background:transparent;font-size:25px;cursor:pointer;color:inherit}
#ccCookingHelpdesk .cc-help-tools{display:flex;align-items:center;gap:8px}
#ccCookingHelpdesk .cc-help-tool{border:1px solid var(--line,#ddd5ca);border-radius:8px;background:#fffaf3;color:var(--ink,#28231f);padding:7px 9px;font:12px Arial,sans-serif;cursor:pointer}
#ccCookingHelpdesk .cc-help-copy{display:block;margin:8px 0 0 auto;border:1px solid var(--line,#ddd5ca);border-radius:7px;background:#fffaf3;color:var(--muted,#766f67);padding:4px 8px;font:11px Arial,sans-serif;cursor:pointer}
#ccCookingHelpdesk .cc-help-copy:focus,#ccCookingHelpdesk .cc-help-tool:focus{outline:2px solid var(--accent,#9b4637);outline-offset:2px}
#ccCookingHelpdesk .cc-help-messages{overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px}
#ccCookingHelpdesk .cc-help-msg{max-width:92%;padding:11px 13px;border-radius:13px;font:14px/1.5 Arial,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere}
#ccCookingHelpdesk .cc-help-msg.user{align-self:flex-end;background:#efe4db}
#ccCookingHelpdesk .cc-help-msg.assistant{align-self:flex-start;background:#f2eee7}
#ccCookingHelpdesk .cc-help-msg.assistant p{margin:0 0 7px}#ccCookingHelpdesk .cc-help-msg.assistant p:last-child{margin-bottom:0}#ccCookingHelpdesk .cc-help-answer-bullet,#ccCookingHelpdesk .cc-help-answer-step{margin:4px 0;padding-left:2px}#ccCookingHelpdesk .cc-help-msg.assistant strong{font-weight:700}#ccCookingHelpdesk .cc-help-msg.assistant code{font:12px Consolas,monospace;background:#e8e2d9;padding:1px 4px;border-radius:4px}
#ccCookingHelpdesk .cc-help-msg.system{align-self:stretch;background:transparent;color:var(--muted,#766f67);font-size:12px;padding:0}
#ccCookingHelpdesk .cc-help-current{font:12px Arial,sans-serif;color:var(--muted,#766f67);padding:9px 16px;border-top:1px solid var(--line,#ddd5ca)}
#ccCookingHelpdesk .cc-help-compose{padding:12px 14px;display:grid;grid-template-columns:1fr auto;gap:8px;border-top:1px solid var(--line,#ddd5ca)}
#ccCookingHelpdesk textarea{resize:none;min-height:48px;max-height:110px;border:1px solid var(--line,#ddd5ca);border-radius:10px;padding:11px;font:14px Arial,sans-serif;background:#fff;color:#28231f}
#ccCookingHelpdesk .cc-help-send{border:0;border-radius:10px;padding:0 16px;background:var(--accent,#9b4637);color:white;font-weight:600;cursor:pointer}
#ccCookingHelpdesk .cc-help-send:disabled{opacity:.55;cursor:wait}
#ccCookingHelpdesk .cc-help-reset{font:12px Arial,sans-serif;color:var(--muted,#766f67);background:transparent;border:0;text-decoration:underline;cursor:pointer}
@media(max-width:600px){#ccCookingHelpdesk{right:8px;bottom:78px;width:calc(100vw - 16px);height:min(78dvh,700px)}#ccCookingHelpdeskLauncher{right:14px;bottom:78px}}
`;
style.textContent += "\n#ccCookingHelpdesk .cc-help-history-select{max-width:112px;min-width:92px;border:1px solid var(--line,#ddd5ca);border-radius:8px;background:#fffaf3;color:var(--ink,#28231f);padding:6px 5px;font:11px Arial,sans-serif}\n#ccCookingHelpdesk .cc-help-save{margin-left:8px;color:var(--accent,#9b4637)}\n#ccCookingHelpdesk .cc-help-tools{flex-wrap:wrap}\n@media(max-width:600px){#ccCookingHelpdesk .cc-help-history-select{max-width:90px}}\n";
document.head.append(style);

const launcher=document.createElement('button');
launcher.id='ccCookingHelpdeskLauncher';launcher.type='button';launcher.textContent='✦ Cooking Assistant';
launcher.setAttribute('aria-label','Open Cooking Assistant');
const panel=document.createElement('section');panel.id='ccCookingHelpdesk';panel.setAttribute('aria-label','Cooking Assistant');
panel.innerHTML=`
 <header class="cc-help-head"><div><h2 class="cc-help-title">Cooking Assistant</h2><p class="cc-help-sub">Ask anything about cooking</p></div><div class="cc-help-tools"><button type="button" class="cc-help-tool" id="ccHelpHistory">History</button><button type="button" class="cc-help-tool" id="ccHelpExport" title="Download this conversation">Export chat</button><button type="button" class="cc-help-reset" id="ccHelpReset">New chat</button><button type="button" class="cc-help-close" id="ccHelpClose" aria-label="Close">×</button></div></header>
 <div class="cc-help-messages" id="ccHelpMessages" aria-live="polite"><div class="cc-help-msg assistant">Hello! I can help with cooking techniques, ingredients, substitutions and troubleshooting. Open a recipe and ask me about it, or ask a general cooking question.</div></div>
 <div><div class="cc-help-current" id="ccHelpCurrent">No recipe selected — general cooking help is ready.</div><form class="cc-help-compose" id="ccHelpForm"><textarea id="ccHelpInput" rows="2" maxlength="3000" placeholder="Ask a cooking question…" required></textarea><button class="cc-help-send" id="ccHelpSend" type="submit">Send</button></form></div>`;
document.body.append(launcher,panel);
const messages=panel.querySelector('#ccHelpMessages'),input=panel.querySelector('#ccHelpInput'),form=panel.querySelector('#ccHelpForm'),send=panel.querySelector('#ccHelpSend'),currentLabel=panel.querySelector('#ccHelpCurrent');
let history=[],busy=false,lastRecipeId=null;
const chatStoreKey=()=>`cc_cooking_assistant_history_v1_${window.ccCurrentUserId||'guest'}`;
let chats=[],activeChatId=null;
function persistChats(){try{localStorage.setItem(chatStoreKey(),JSON.stringify(chats.slice(0,40)));}catch(error){console.warn('Could not save Cooking Assistant history',error);}}
function newChatRecord(){const c={id:crypto.randomUUID(),title:'New conversation',updatedAt:Date.now(),messages:[]};chats.unshift(c);activeChatId=c.id;history=[];persistChats();renderHistoryOptions();return c;}
function renderHistoryOptions(){let select=panel.querySelector('#ccHelpHistorySelect');if(!select){select=document.createElement('select');select.id='ccHelpHistorySelect';select.className='cc-help-history-select';select.setAttribute('aria-label','Choose a previous chat');panel.querySelector('#ccHelpHistory').after(select);select.addEventListener('change',()=>{const c=chats.find(x=>x.id===select.value);if(c)renderSavedChat(c);});}select.innerHTML='<option value="">Recent chats</option>'+chats.map(c=>`<option value="${String(c.id).replace(/[^a-zA-Z0-9-]/g,'')}">${escapeAssistantHtml(c.title||'Conversation')}</option>`).join('');select.value=activeChatId||'';}
function saveCurrentChat(){const c=chats.find(x=>x.id===activeChatId);if(!c)return;c.messages=history.map(m=>({...m}));const first=c.messages.find(m=>m.role==='user')?.content||'New conversation';c.title=String(first).trim().slice(0,48)||'New conversation';c.updatedAt=Date.now();chats=chats.filter(x=>x.id!==c.id);chats.unshift(c);persistChats();renderHistoryOptions();}
function renderSavedChat(c){activeChatId=c.id;history=(c.messages||[]).map(m=>({...m}));messages.innerHTML='';if(!history.length)addMessage('assistant','New conversation.');else history.forEach(m=>addMessage(m.role==='user'?'user':'assistant',m.content));renderHistoryOptions();syncRecipe();}
function loadChatStore(){try{const parsed=JSON.parse(localStorage.getItem(chatStoreKey())||'[]');chats=Array.isArray(parsed)?parsed.filter(c=>c&&Array.isArray(c.messages)):[];}catch{chats=[];}if(!chats.length)newChatRecord();else renderSavedChat(chats[0]);renderHistoryOptions();}

function currentRecipe(){
 const r=window.ccCurrentRecipe;
 if(!r)return null;
 return {id:r.id,name:r.name,cuisine:r.cuisine,course:r.course,description:r.description,ingredients:r.ingredients,method:r.method,personal_notes:r.personal_notes};
}
function syncRecipe(){
 const r=currentRecipe(),id=r?.id??null;
 if(id!==lastRecipeId){lastRecipeId=id;currentLabel.textContent=r?'Using current recipe: '+r.name+' — '+(r.cuisine||r.course||'CC recipe'):'No recipe selected — general cooking help is ready.';}
}
function escapeAssistantHtml(value){
 return String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function formatAssistantAnswer(value){
 let safe=escapeAssistantHtml(value).replace(/\r/g,'');
 // Models sometimes return labelled sections in one paragraph, separated by spaced hyphens.
 // Turn those separators into real lines before formatting.
 // Models sometimes flatten Markdown sections into one long line. Split before
 // bold headings and concise "Label:" subsections, including after spaced hyphens.
 safe=safe.replace(/\s+(?=\*\*[^*\n]{2,48}\*\*\s*:)/g,'\n');
 // Also split when the colon is inside the bold label (e.g. **Safe temperature:**).
 safe=safe.replace(/\s+(?=\*\*[^*\n]{2,60}:\*\*)/g,'\n');
 safe=safe.replace(/\s+-\s+(?=(?:\*\*)?[A-Z][A-Za-z0-9 &/()'’-]{1,48}(?:\*\*)?:)/g,'\n');
 safe=safe.replace(/(?<=[.!?])\s+(?=(?:Safe temperature|Pan-sear(?: & finish)?|Oven-bake|Grill|Poach|Air-fry|Tips for juiciness|Storage|To serve|Method|Ingredients|Preparation|Cooking time|Timing|Doneness|Serving):)/gi,'\n');
 const lines=safe.split('\n'),out=[];
 for(let line of lines){
  const trimmed=line.trim();
  if(!trimmed)continue;
  if(/^\|?\s*:?-{3,}/.test(trimmed))continue;
  if(trimmed.startsWith('|')&&trimmed.endsWith('|')){out.push('<p>'+trimmed.slice(1,-1).split('|').map(cell=>cell.trim()).join(' · ')+'</p>');continue}
  let html=trimmed.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\*(.+?)\*/g,'<em>$1</em>').replace(/`([^`]+)`/g,'<code>$1</code>');
  if(/^[-•]\s+/.test(html)){out.push('<div class="cc-help-answer-bullet">• '+html.replace(/^[-•]\s+/,'')+'</div>');continue}
  if(/^\d+[.)]\s+/.test(html)){out.push('<div class="cc-help-answer-step">'+html+'</div>');continue}
  // A short "Label:" at the start of a line is a subsection heading.
  html=html.replace(/^([^:]{2,48}:)\s*/,'<strong>$1</strong> ');
  out.push('<p>'+html+'</p>');
 }
 return out.join('');
}
function addMessage(role,content){
 const el=document.createElement('div');el.className='cc-help-msg '+role;
 if(role==='assistant'){
  el.innerHTML=formatAssistantAnswer(content);
  const copy=document.createElement('button');copy.type='button';copy.className='cc-help-copy';copy.textContent='Copy answer';copy.setAttribute('aria-label','Copy this answer');
  copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(String(content??''));copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy answer',1400);}catch{copy.textContent='Copy unavailable';}});
  el.append(copy);
  const recipe=currentRecipe();
  if(recipe?.id){const save=document.createElement('button');save.type='button';save.className='cc-help-copy cc-help-save';save.textContent='Save to recipe';save.addEventListener('click',async()=>{save.disabled=true;try{const latest=window.ccCurrentRecipe;if(!latest?.id||Number(latest.id)!==Number(recipe.id))throw new Error('Open the recipe you want to save this answer to.');const stamp=new Date().toLocaleString();const addition='<p><strong>Cooking Assistant ('+stamp+')</strong></p>'+String(content??'').split(/\r?\n+/).map(line=>'<p>'+escapeAssistantHtml(line)+'</p>').join('');const notes=String(latest.personal_notes||'');const updated=notes?notes+'<hr>'+addition:addition;const{error}=await supabase.from('cc_recipes').update({personal_notes:updated}).eq('id',latest.id);if(error)throw error;latest.personal_notes=updated;window.ccCurrentRecipe=latest;window.dispatchEvent(new CustomEvent('cc:recipe-notes-updated',{detail:{recipeId:String(latest.id),notes:updated}}));save.textContent='Saved to recipe';}catch(error){save.textContent='Could not save';console.error(error);}finally{save.disabled=false;}});el.append(save);}
 }else el.textContent=content;
 messages.append(el);messages.scrollTop=messages.scrollHeight;return el;
}
function open(){syncRecipe();panel.classList.add('open');launcher.style.display='none';input.focus();}
function close(){panel.classList.remove('open');launcher.style.display='block';}
launcher.addEventListener('click',open);
panel.querySelector('#ccHelpClose').addEventListener('click',close);
panel.querySelector('#ccHelpExport').addEventListener('click',()=>{
 const rows=[...messages.querySelectorAll('.cc-help-msg')].map(el=>{
  const role=el.classList.contains('user')?'You':el.classList.contains('assistant')?'Cooking Assistant':'Note';
  const clean=el.cloneNode(true);const copy=clean.querySelector('.cc-help-copy');if(copy)copy.remove();
  const content=clean.textContent.trim();return content?'### '+role+'\n\n'+content:'';
 }).filter(Boolean);
 const markdown='# Cooking Assistant chat\n\nExported: '+new Date().toLocaleString()+'\n\n'+rows.join('\n\n---\n\n');
 const blob=new Blob([markdown],{type:'text/markdown;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='cooking-assistant-chat-'+new Date().toISOString().slice(0,10)+'.md';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
});
panel.querySelector('#ccHelpHistory').addEventListener('click',()=>panel.querySelector('#ccHelpHistorySelect')?.focus());
panel.querySelector('#ccHelpReset').addEventListener('click',()=>{newChatRecord();messages.innerHTML='<div class="cc-help-msg assistant">New conversation. What would you like help with?</div>';syncRecipe();});
loadChatStore();
const appPanel=document.querySelector('#appPanel');
function updateVisibility(){const visible=appPanel&&!appPanel.hidden;launcher.style.display=visible&&!panel.classList.contains('open')?'block':'none';if(!visible)close();}
// Native recipe dialogs occupy the browser top layer. Keep the assistant in
// that same layer while a recipe is open so it remains visible and usable.
const recipeDialog=document.querySelector('#detailDialog');
function syncAssistantLayer(){if(recipeDialog?.open){if(launcher.parentElement!==recipeDialog)recipeDialog.append(launcher);if(panel.parentElement!==recipeDialog)recipeDialog.append(panel);}else{if(launcher.parentElement!==document.body)document.body.append(launcher);if(panel.parentElement!==document.body)document.body.append(panel);}}
if(recipeDialog)new MutationObserver(syncAssistantLayer).observe(recipeDialog,{attributes:true,attributeFilter:['open']});
if(recipeDialog){recipeDialog.addEventListener('close',()=>setTimeout(syncAssistantLayer,0));recipeDialog.addEventListener('cancel',()=>setTimeout(syncAssistantLayer,0));}syncAssistantLayer();
if(appPanel)new MutationObserver(updateVisibility).observe(appPanel,{attributes:true,attributeFilter:['hidden','style','class']});
new MutationObserver(syncRecipe).observe(document.body,{subtree:true,childList:true});
updateVisibility();
form.addEventListener('submit',async e=>{
 e.preventDefault();const question=input.value.trim();if(!question||busy)return;
 busy=true;send.disabled=true;input.value='';addMessage('user',question);history.push({role:'user',content:question});saveCurrentChat();const pending=addMessage('system','Thinking…');
 try{
  const {data,error}=await supabase.functions.invoke('cc-cooking-assistant',{body:{question,history:history.slice(-10),current_recipe:currentRecipe()}});
  if(error)throw error;
  if(!data?.answer)throw new Error(data?.error||'The assistant returned an empty response.');
  pending.remove();addMessage('assistant',data.answer);
  history.push({role:'assistant',content:data.answer});
  history=history.slice(-20);saveCurrentChat();
 }catch(err){
  pending.remove();addMessage('system',err?.message||'Sorry, I could not reach the Cooking Assistant. Please try again.');
 }finally{busy=false;send.disabled=false;input.focus();}
});
