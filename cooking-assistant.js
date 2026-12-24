import { supabase } from './auth-client.js?v=1.0.2';

const style = document.createElement('style');
style.textContent = `
#ccCookingHelpdeskLauncher{position:fixed;right:24px;bottom:86px;z-index:1200;border:0;border-radius:999px;background:var(--accent,#9b4637);color:#fff;padding:14px 19px;font:600 14px Arial,sans-serif;box-shadow:0 5px 22px #0002;cursor:pointer}
#ccCookingHelpdesk{position:fixed;right:24px;bottom:150px;width:min(410px,calc(100vw - 28px));height:min(620px,calc(100dvh - 190px));z-index:1201;background:var(--paper,#fffdf8);color:var(--ink,#28231f);border:1px solid var(--line,#ddd5ca);border-radius:18px;box-shadow:0 12px 45px #0003;display:none;overflow:hidden;grid-template-rows:auto 1fr auto}
#ccCookingHelpdesk.open{display:grid}
#ccCookingHelpdesk .cc-help-head{padding:16px 18px;border-bottom:1px solid var(--line,#ddd5ca);display:flex;align-items:center;justify-content:space-between;gap:12px}
#ccCookingHelpdesk .cc-help-title{font:24px Georgia,serif;margin:0}
#ccCookingHelpdesk .cc-help-sub{font:12px Arial,sans-serif;color:var(--muted,#766f67);margin:5px 0 0}
#ccCookingHelpdesk .cc-help-close{border:0;background:transparent;font-size:25px;cursor:pointer;color:inherit}
#ccCookingHelpdesk .cc-help-messages{overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px}
#ccCookingHelpdesk .cc-help-msg{max-width:92%;padding:11px 13px;border-radius:13px;font:14px/1.5 Arial,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere}
#ccCookingHelpdesk .cc-help-msg.user{align-self:flex-end;background:#efe4db}
#ccCookingHelpdesk .cc-help-msg.assistant{align-self:flex-start;background:#f2eee7}
#ccCookingHelpdesk .cc-help-msg.system{align-self:stretch;background:transparent;color:var(--muted,#766f67);font-size:12px;padding:0}
#ccCookingHelpdesk .cc-help-current{font:12px Arial,sans-serif;color:var(--muted,#766f67);padding:9px 16px;border-top:1px solid var(--line,#ddd5ca)}
#ccCookingHelpdesk .cc-help-compose{padding:12px 14px;display:grid;grid-template-columns:1fr auto;gap:8px;border-top:1px solid var(--line,#ddd5ca)}
#ccCookingHelpdesk textarea{resize:none;min-height:48px;max-height:110px;border:1px solid var(--line,#ddd5ca);border-radius:10px;padding:11px;font:14px Arial,sans-serif;background:#fff;color:#28231f}
#ccCookingHelpdesk .cc-help-send{border:0;border-radius:10px;padding:0 16px;background:var(--accent,#9b4637);color:white;font-weight:600;cursor:pointer}
#ccCookingHelpdesk .cc-help-send:disabled{opacity:.55;cursor:wait}
#ccCookingHelpdesk .cc-help-reset{font:12px Arial,sans-serif;color:var(--muted,#766f67);background:transparent;border:0;text-decoration:underline;cursor:pointer}
@media(max-width:600px){#ccCookingHelpdesk{right:8px;bottom:78px;width:calc(100vw - 16px);height:min(72dvh,620px)}#ccCookingHelpdeskLauncher{right:14px;bottom:78px}}
`;
document.head.append(style);

const launcher=document.createElement('button');
launcher.id='ccCookingHelpdeskLauncher';launcher.type='button';launcher.textContent='✦ Cooking Assistant';
launcher.setAttribute('aria-label','Open Cooking Assistant');
const panel=document.createElement('section');panel.id='ccCookingHelpdesk';panel.setAttribute('aria-label','Cooking Assistant');
panel.innerHTML=`
 <header class="cc-help-head"><div><h2 class="cc-help-title">Cooking Assistant</h2><p class="cc-help-sub">Ask anything about cooking</p></div><div style="display:flex;align-items:center;gap:12px"><button type="button" class="cc-help-reset" id="ccHelpReset">New chat</button><button type="button" class="cc-help-close" id="ccHelpClose" aria-label="Close">×</button></div></header>
 <div class="cc-help-messages" id="ccHelpMessages" aria-live="polite"><div class="cc-help-msg assistant">Hello! I can help with cooking techniques, ingredients, substitutions and troubleshooting. Open a recipe and ask me about it, or ask a general cooking question.</div></div>
 <div><div class="cc-help-current" id="ccHelpCurrent">No recipe selected — general cooking help is ready.</div><form class="cc-help-compose" id="ccHelpForm"><textarea id="ccHelpInput" rows="2" maxlength="3000" placeholder="Ask a cooking question…" required></textarea><button class="cc-help-send" id="ccHelpSend" type="submit">Send</button></form></div>`;
document.body.append(launcher,panel);
const messages=panel.querySelector('#ccHelpMessages'),input=panel.querySelector('#ccHelpInput'),form=panel.querySelector('#ccHelpForm'),send=panel.querySelector('#ccHelpSend'),currentLabel=panel.querySelector('#ccHelpCurrent');
let history=[],busy=false,lastRecipeId=null;
function currentRecipe(){
 const r=window.ccCurrentRecipe;
 if(!r)return null;
 return {id:r.id,name:r.name,cuisine:r.cuisine,course:r.course,description:r.description,ingredients:r.ingredients,method:r.method,personal_notes:r.personal_notes};
}
function syncRecipe(){
 const r=currentRecipe(),id=r?.id??null;
 if(id!==lastRecipeId){lastRecipeId=id;currentLabel.textContent=r?'Using current recipe: '+r.name+' — '+(r.cuisine||r.course||'CC recipe'):'No recipe selected — general cooking help is ready.';}
}
function addMessage(role,content){
 const el=document.createElement('div');el.className='cc-help-msg '+role;el.textContent=content;messages.append(el);messages.scrollTop=messages.scrollHeight;return el;
}
function open(){syncRecipe();panel.classList.add('open');launcher.style.display='none';input.focus();}
function close(){panel.classList.remove('open');launcher.style.display='block';}
launcher.addEventListener('click',open);
panel.querySelector('#ccHelpClose').addEventListener('click',close);
panel.querySelector('#ccHelpReset').addEventListener('click',()=>{history=[];messages.innerHTML='<div class="cc-help-msg assistant">New conversation. What would you like help with?</div>';syncRecipe();});
const appPanel=document.querySelector('#appPanel');
function updateVisibility(){const visible=appPanel&&!appPanel.hidden;launcher.style.display=visible&&!panel.classList.contains('open')?'block':'none';if(!visible)close();}
if(appPanel)new MutationObserver(updateVisibility).observe(appPanel,{attributes:true,attributeFilter:['hidden','style','class']});
new MutationObserver(syncRecipe).observe(document.body,{subtree:true,childList:true});
updateVisibility();
form.addEventListener('submit',async e=>{
 e.preventDefault();const question=input.value.trim();if(!question||busy)return;
 busy=true;send.disabled=true;input.value='';addMessage('user',question);const pending=addMessage('system','Thinking…');
 try{
  const {data,error}=await supabase.functions.invoke('cc-cooking-assistant',{body:{question,history:history.slice(-10),current_recipe:currentRecipe()}});
  if(error)throw error;
  if(!data?.answer)throw new Error(data?.error||'The assistant returned an empty response.');
  pending.remove();addMessage('assistant',data.answer);
  history.push({role:'user',content:question},{role:'assistant',content:data.answer});
  history=history.slice(-12);
 }catch(err){
  pending.remove();addMessage('system',err?.message||'Sorry, I could not reach the Cooking Assistant. Please try again.');
 }finally{busy=false;send.disabled=false;input.focus();}
});
