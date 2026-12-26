import { supabase } from './supabase-client.js?v=1.0.1';

const state=document.querySelector('#adminState');
const content=document.querySelector('#adminContent');
const list=document.querySelector('#memberList');
const form=document.querySelector('#addUserForm');
const baseUrl=location.href.replace(/admin\\.html(?:\\?.*)?$/,'');

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const moneyUsd=value=>'$'+Number(value||0).toFixed(6);

const sectionButtons=[...document.querySelectorAll('[data-admin-section]')];
const sectionPanels={users:document.querySelector('#adminUsersPanel'),backup:document.querySelector('#adminBackupPanel'),aiUsage:document.querySelector('#adminAiUsagePanel')};
const showAdminSection=key=>{
  Object.entries(sectionPanels).forEach(([name,panel])=>{if(panel)panel.hidden=name!==key});
  sectionButtons.forEach(button=>{
    const active=button.dataset.adminSection===key;
    button.classList.toggle('active',active);
    button.setAttribute('aria-selected',active?'true':'false');
  });
};
sectionButtons.forEach(button=>button.addEventListener('click',()=>{
  showAdminSection(button.dataset.adminSection);
  if(button.dataset.adminSection==='aiUsage')loadAiUsage();
}));

async function getOwner(){
  const{data:{session}}=await supabase.auth.getSession();
  if(!session){location.href=baseUrl;return null}
  const{data:member,error}=await supabase.from('cc_members').select('id,display_name,role,active').eq('auth_user_id',session.user.id).maybeSingle();
  if(error||!member||member.role!=='owner'||!member.active){
    state.textContent=error?.message||'Administrator access required.';
    await supabase.auth.signOut();
    return null;
  }
  return session;
}

async function loadMembers(){
  const{data,error}=await supabase.from('cc_members').select('id,email,display_name,role,active,auth_user_id').order('id');
  if(error){window.ccShowError?.(error.message,'Could not load users');return}
  list.innerHTML=`<div style="overflow:auto"><table class="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>${(data||[]).map(m=>{
    const status=!m.active?'off':(m.auth_user_id?'active':'pending');
    const label=!m.active?'Inactive':(m.auth_user_id?'Active':'Pending sign-in');
    return `<tr>
      <td><strong>${esc(m.display_name||'—')}</strong></td>
      <td>${esc(m.email||'—')}</td>
      <td>${esc(m.role)}</td>
      <td><span class="status ${status}">${label}</span></td>
      <td><div class="member-actions">${m.role==='member'?(
        (m.auth_user_id?`<button class="secondary" data-toggle="${m.id}" data-active="${m.active?'1':'0'}">${m.active?'Deactivate':'Activate'}</button>`:
        `<button class="secondary" data-invite="${m.id}" data-email="${esc(m.email)}">${m.active?'Send sign-in link':'Activate & send link'}</button>`)
      ):''}</div></td>
    </tr>`;
  }).join('')}</tbody></table></div>`;
  list.querySelectorAll('[data-toggle]').forEach(btn=>btn.onclick=async()=>{
    const id=Number(btn.dataset.toggle),active=btn.dataset.active!=='1';
    const memberName=btn.closest('tr')?.querySelector('td strong')?.textContent||'this member';
    if(!await window.ccConfirm((active?'Activate ':'Deactivate ')+memberName+'?',active?'Activate member':'Deactivate member',{confirmLabel:active?'Activate':'Deactivate',danger:!active}))return;
    const{error}=await supabase.from('cc_members').update({active}).eq('id',id);
    if(error)window.ccShowError(error.message,'Could not update member');
    else{await loadMembers();window.ccShowMessage(active?'Member activated.':'Member deactivated.','Member updated','success')}
  });
  list.querySelectorAll('[data-invite]').forEach(btn=>btn.onclick=async()=>{
    btn.disabled=true;btn.textContent='Sending…';
    const{error}=await supabase.auth.signInWithOtp({email:btn.dataset.email,options:{emailRedirectTo:baseUrl,shouldCreateUser:true}});
    if(error)window.ccShowError(error.message,'Could not send sign-in link');
    else window.ccShowMessage('Sign-in link sent to '+btn.dataset.email,'Sign-in link sent','success');
    btn.disabled=false;btn.textContent='Send sign-in link';
    await loadMembers();
  });
}

form.onsubmit=async e=>{
  e.preventDefault();
  const name=document.querySelector('#newName').value.trim();
  const email=document.querySelector('#newEmail').value.trim().toLowerCase();
  const{error}=await supabase.from('cc_members').insert({email,display_name:name,role:'member',active:true,auth_user_id:null});
  if(error){window.ccShowError(error.message,'Could not add user');return}
  form.reset();await loadMembers();window.ccShowMessage('The member has been added and can sign in using their email address.','User added','success');
};

async function loadAiUsage(){
  const summary=document.querySelector('#ccAiUsageSummary'),table=document.querySelector('#ccAiUsageTable');
  if(!summary||!table)return;
  summary.textContent='Loading AI usage…';table.innerHTML='';
  const{data,error}=await supabase.from('cc_ai_usage').select('created_at,feature,operation,model,prompt_tokens,completion_tokens,total_tokens,estimated_cost_usd').order('created_at',{ascending:false}).limit(500);
  if(error){summary.textContent='Could not load AI usage: '+error.message;return}
  const rows=data||[],day=Date.now()-86400000,month=new Date();
  month.setDate(1);month.setHours(0,0,0,0);
  const sum=(items,key)=>items.reduce((n,r)=>n+Number(r[key]||0),0);
  const last24=rows.filter(r=>new Date(r.created_at).getTime()>=day);
  const thisMonth=rows.filter(r=>new Date(r.created_at).getTime()>=month.getTime());
  summary.innerHTML='<div style="display:flex;gap:18px;flex-wrap:wrap"><span><strong>'+rows.length+'</strong> recent AI calls</span><span><strong>'+sum(rows,'total_tokens').toLocaleString()+'</strong> tokens recorded</span><span><strong>'+moneyUsd(sum(rows,'estimated_cost_usd'))+'</strong> estimated total</span><span><strong>'+last24.length+'</strong> calls in last 24h</span><span><strong>'+moneyUsd(sum(thisMonth,'estimated_cost_usd'))+'</strong> estimated this month</span></div><p class="admin-note">Showing up to 500 most recent calls. Daily and monthly figures are calculated from the displayed records.</p>';
  if(!rows.length){table.innerHTML='<p class="admin-note">No Groq calls have been recorded yet. New calls will appear here.</p>';return}
  table.innerHTML='<table class="admin-table"><thead><tr><th>Date / time</th><th>Feature</th><th>Operation</th><th>Model</th><th>Input</th><th>Output</th><th>Total</th><th>Est. USD</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+new Date(r.created_at).toLocaleString()+'</td><td>'+esc(r.feature)+'</td><td>'+esc(r.operation)+'</td><td>'+esc(r.model)+'</td><td>'+Number(r.prompt_tokens||0).toLocaleString()+'</td><td>'+Number(r.completion_tokens||0).toLocaleString()+'</td><td>'+Number(r.total_tokens||0).toLocaleString()+'</td><td>'+moneyUsd(r.estimated_cost_usd)+'</td></tr>').join('')+'</tbody></table>';
}
document.querySelector('#ccRefreshAiUsage')?.addEventListener('click',loadAiUsage);
document.querySelector('#adminSignOut').onclick=async()=>{await supabase.auth.signOut();location.href=baseUrl};

(async()=>{
  try{
    const session=await getOwner();
    if(!session)return;
    state.hidden=true;content.hidden=false;
    showAdminSection('users');
    await loadMembers();
  }catch(error){
    state.hidden=false;
    state.textContent='Admin failed to initialize: '+(error?.message||String(error));
    console.error('Cooking Confidential admin initialization failed',error);
  }
})();
