import { supabase } from './auth-client.js?v=1.0.2';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s??'').trim();
let recipes=[],dialog=null,state={prompt:'',menu:null,history:[],busy:false};

function addStyles(){
 if(document.querySelector('#ccAiMenuStyles'))return;
 const style=document.createElement('style');style.id='ccAiMenuStyles';style.textContent=`
 #ccAiMenuDialog{width:min(900px,96vw);max-width:900px;max-height:94vh;border:0;border-radius:16px;padding:0;background:var(--card);color:var(--ink);box-shadow:0 20px 70px #0003}
 #ccAiMenuDialog::backdrop{background:#211a16a6}
 .cc-ai-menu-shell{padding:26px 30px;max-height:94vh;overflow:auto}
 .cc-ai-menu-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
 .cc-ai-menu-head h2{margin:3px 0 8px;font:normal 30px Georgia,serif}
 .cc-ai-menu-close{border:0;background:transparent;font-size:25px;cursor:pointer;color:var(--muted)}
 .cc-ai-menu-prompt{width:100%;min-height:105px;border:1px solid var(--line);border-radius:11px;padding:13px;font:15px/1.5 Arial;resize:vertical;background:#fff;color:#29231e}
 .cc-ai-menu-meta{display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px;margin:12px 0}
 .cc-ai-menu-meta label{font:12px Arial;color:var(--muted)}
 .cc-ai-menu-meta input{display:block;width:100%;margin-top:5px;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;padding:10px;font:14px Arial;background:#fff;color:#29231e}
 .cc-ai-menu-controls{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:12px 0 18px}
 .cc-ai-menu-controls button{min-height:40px}
 .cc-ai-menu-result{border:1px solid var(--line);border-radius:12px;padding:16px;margin:14px 0;background:#fff}
 .cc-ai-menu-course{font:700 12px Arial;letter-spacing:1px;text-transform:uppercase;color:var(--accent);margin:0 0 10px;text-align:center}
 .cc-ai-menu-dish{padding:11px 0;border-top:1px solid #eee8df}
 .cc-ai-menu-dish:first-of-type{border-top:0}
 .cc-ai-menu-dish strong{font:600 16px Georgia,serif}
 .cc-ai-menu-dish-title{display:flex;align-items:baseline;justify-content:space-between;gap:14px}
 .cc-ai-menu-dish-title strong{min-width:0}
 .cc-ai-menu-cuisine{flex:0 0 auto;color:#81776b;font:10px Arial;letter-spacing:.5px;text-transform:uppercase;text-align:right}
 .cc-ai-menu-tags{display:flex;gap:5px;flex-wrap:wrap;margin:6px 0 2px}
 .cc-ai-menu-diet-tag{display:inline-block;font:10px Arial;letter-spacing:.5px;text-transform:uppercase;padding:4px 7px;border-radius:20px;margin:0 5px 4px 0;background:#f2eee7;color:#655b50}
 .cc-ai-menu-dish p{margin:5px 0;color:#6d655d;font:13px/1.45 Arial}
 .cc-ai-menu-chat{display:grid;gap:8px;margin-top:14px}
 .cc-ai-menu-chat-row{padding:9px 11px;border-radius:9px;background:#f6f2eb;font:13px/1.45 Arial}
 .cc-ai-menu-chat-row.user{background:#f4e9e3}
 .cc-ai-menu-hint{font:12px/1.45 Arial;color:var(--muted);margin:8px 0}
 .cc-ai-menu-status{font:13px Arial;color:var(--muted);min-height:18px}
 @media(max-width:650px){.cc-ai-menu-shell{padding:20px 15px}.cc-ai-menu-meta{grid-template-columns:1fr 1fr}.cc-ai-menu-meta label:first-child{grid-column:1/-1}.cc-ai-menu-head h2{font-size:25px}}
 `;document.head.appendChild(style);
}

function renderDialog(){
 dialog=document.querySelector('#ccAiMenuDialog');
 if(!dialog){dialog=document.createElement('dialog');dialog.id='ccAiMenuDialog';document.body.appendChild(dialog)}
 dialog.innerHTML=`<div class="cc-ai-menu-shell">
  <div class="cc-ai-menu-head"><div><p class="eyebrow">COOKING CONFIDENTIAL · MENU BUILDER</p><h2>Build a menu</h2><p class="small-note"></p></div><button class="cc-ai-menu-close" type="button" aria-label="Close">×</button></div>
  <label for="ccAiMenuPrompt"><strong>What would you like to serve?</strong></label>
  <textarea id="ccAiMenuPrompt" class="cc-ai-menu-prompt" placeholder="e.g. 1 starter, 2 mains (one vegetarian and one non-vegetarian), and 1 dessert. Indian cuisine."></textarea>
  <div class="cc-ai-menu-meta">
   <label>Menu name<input id="ccAiMenuName" placeholder="Suggested after menu is built"></label>
   <label>Date<input id="ccAiMenuDate" type="date"></label>
   <label>Guests<input id="ccAiMenuGuests" type="number" min="1" max="100" placeholder="Optional"></label>
  </div>
  <div class="cc-ai-menu-controls"><button class="primary" id="ccAiMenuGenerate" type="button">Build menu</button><span class="cc-ai-menu-status" id="ccAiMenuStatus"></span></div>
  <div id="ccAiMenuOutput"></div>
  <div id="ccAiMenuRefine" hidden>
   <label for="ccAiMenuFollowup"><strong>Refine this menu</strong></label>
   <textarea id="ccAiMenuFollowup" class="cc-ai-menu-prompt" style="min-height:68px" placeholder="e.g. Replace the starter with another recipe from my collection."></textarea>
   <div class="cc-ai-menu-controls"><button class="secondary" id="ccAiMenuRevise" type="button">Update menu</button><button class="primary" id="ccAiMenuSave" type="button">Save menu to CC</button></div>
  </div>
  <div id="ccAiMenuChat" class="cc-ai-menu-chat"></div>
 </div>`;
 dialog.querySelector('.cc-ai-menu-close').onclick=()=>dialog.close();
 dialog.querySelector('#ccAiMenuGenerate').onclick=()=>generate(false);
 dialog.querySelector('#ccAiMenuRevise').onclick=()=>generate(true);
 dialog.querySelector('#ccAiMenuSave').onclick=saveMenu;
 dialog.querySelector('#ccAiMenuPrompt').value=state.prompt;
 dialog.querySelector('#ccAiMenuName').value=state.menu?.name||'';
 dialog.querySelector('#ccAiMenuDate').value=state.menu?.date||'';
 dialog.querySelector('#ccAiMenuGuests').value=state.menu?.guest_count||'';
 if(state.menu)renderMenu();
 if(!dialog.open)dialog.showModal();
}

const COURSE_ALIASES={
 starter:['starter','starters','appetizer','appetiser'],
 main:['main','mains','main course','entree','entrée'],
 dessert:['dessert','desserts','sweet','pudding'],
 side:['side','sides','accompaniment'],soup:['soup'],salad:['salad'],bread:['bread'],snack:['snack'],breakfast:['breakfast'],brunch:['brunch']
};
function normCourse(v){
 const x=String(v||'').toLowerCase().trim();
 for(const [key,aliases] of Object.entries(COURSE_ALIASES))if(aliases.includes(x)||aliases.some(a=>x.includes(a)))return key;
 return x;
}
function courseLabel(key){return ({starter:'Starter',main:'Main',dessert:'Dessert',side:'Side',soup:'Soup',salad:'Salad',bread:'Bread',snack:'Snack',breakfast:'Breakfast',brunch:'Brunch'})[key]||key.charAt(0).toUpperCase()+key.slice(1)}
function tagList(r){
 const vals=[r.diet,r.dietary_tags].flatMap(v=>Array.isArray(v)?v:(v?[v]:[]));
 return [...new Set(vals.map(x=>String(x??'').trim()).filter(Boolean))];
}
function tagsOf(r){return tagList(r).join(' ').toLowerCase()}
function dietClass(r){
 const t=tagsOf(r),s=[r.name,r.description,r.ingredients,r.method].map(x=>Array.isArray(x)?x.join(' '):String(x||'')).join(' ').toLowerCase();
 if(/non.?veg|pescatarian|fish|shellfish|chicken|beef|pork|lamb|mutton|prawn|shrimp|meat/.test(t+' '+s))return 'nonveg';
 if(/vegan|vegetarian/.test(t))return 'veg';
 if(/chicken|beef|pork|lamb|mutton|prawn|shrimp|fish|seafood|bacon|sausage|meat/.test(s))return 'nonveg';
 return 'unknown';
}
function parseCount(prompt,key){
 const p=prompt.toLowerCase(), aliases=COURSE_ALIASES[key]||[key];
 for(const a of aliases){
  const re=new RegExp('(?:^|[^a-z])([0-9]+|one|two|three|four|five|six)\\s+'+a+'\\b','i');
  const m=p.match(re);if(m)return ({one:1,two:2,three:3,four:4,five:5,six:6}[m[1]]??Number(m[1]));
 }
 return 0;
}
function requestedCourses(prompt){
 const keys=Object.keys(COURSE_ALIASES).filter(k=>parseCount(prompt,k)>0);
 return keys.map(key=>({key,count:parseCount(prompt,key)}));
}
function plainText(value){
 let raw=String(value??'');
 if(!raw)return '';
 // Remove valid HTML tags and common malformed closing/opening fragments left by imported recipe text.
 raw=raw.replace(/<\/?[a-z][^>]*>/gi,' ')
        .replace(/(?:^|\s)(?:div|span|p|b|strong|i|em|a)\s*>/gi,' ')
        .replace(/^\s*[a-z]{1,8}\s*>/i,' ');
 const node=document.createElement('div');
 node.innerHTML=raw;
 return clean(node.textContent||node.innerText||'').replace(/\s+/g,' ').trim();
}
function detectCuisine(prompt){
 const p=String(prompt||'').toLowerCase();
 return ['middle eastern','mediterranean','indian','italian','thai','chinese','mexican','french','japanese','korean','goan','continental','spanish','greek'].find(x=>p.includes(x))||'';
}
function scoreRecipe(r,prompt,cuisine){
 const text=[r.name,r.cuisine,r.country,r.region,r.course,r.recipe_type,plainText(r.description)].join(' ').toLowerCase();
 let score=0;
 if(cuisine){
  const wanted=cuisine.toLowerCase();
  const metadata=[r.cuisine,r.country,r.region].join(' ').toLowerCase();
  if(metadata.includes(wanted)||text.includes(wanted))score+=30;else score-=12;
 }
 const terms=(prompt.toLowerCase().match(/[a-z]{4,}/g)||[]).filter(t=>!['menu','with','from','that','this','have','would','like','serve','course','starter','starters','mains','main','dessert','desserts','guests','guest','vegetarian','nonvegetarian','indian','spanish','cuisine','please','make'].includes(t));
 for(const term of terms)if(text.includes(term))score+=3;
 return score;
}
function chooseDishes(course, count, prompt, cuisine, used, dietNeeds=[]){
 const pool=recipes.filter(r=>normCourse(r.course||r.recipe_type)===course&&!used.has(Number(r.id)));
 const selected=[];
 for(const required of dietNeeds){
  const ranked=pool.filter(r=>!selected.some(x=>Number(x.id)===Number(r.id))).filter(r=>required==='veg'?dietClass(r)==='veg':required==='nonveg'?dietClass(r)==='nonveg':true).sort((a,b)=>scoreRecipe(b,prompt,cuisine)-scoreRecipe(a,prompt,cuisine)||String(a.name).localeCompare(String(b.name)));
  if(ranked[0])selected.push(ranked[0]);
 }
 while(selected.length<count){
  const ranked=pool.filter(r=>!selected.some(x=>Number(x.id)===Number(r.id))).sort((a,b)=>scoreRecipe(b,prompt,cuisine)-scoreRecipe(a,prompt,cuisine)||String(a.name).localeCompare(String(b.name)));
  if(!ranked.length)break;selected.push(ranked[0]);
 }
 return selected.slice(0,count);
}
function inferMenuRequest(prompt){
 const p=String(prompt||'').toLowerCase();
 let courses=requestedCourses(p);
 const cuisine=detectCuisine(p);
 const guestMatch=p.match(/\b(?:for|serves?|serving)\s+(\d{1,2})\s*(?:guests?|people|persons?)?\b/)||p.match(/\b(\d{1,2})\s*(?:guests?|people|persons?)\b/);
 const guests=guestMatch?Number(guestMatch[1]):Number(dialog.querySelector('#ccAiMenuGuests').value)||null;
 if(!courses.length){
  if(/\btapas\b/.test(p))courses=[{key:'starter',count:1}];
  else if(/\b(?:dinner|supper|evening meal)\b/.test(p))courses=[{key:'starter',count:1},{key:'main',count:1},{key:'dessert',count:1}];
  else if(/\b(?:lunch|midday meal)\b/.test(p))courses=[{key:'starter',count:1},{key:'main',count:1}];
  else if(/\b(?:breakfast)\b/.test(p))courses=[{key:'breakfast',count:1}];
  else if(/\b(?:brunch)\b/.test(p))courses=[{key:'brunch',count:1}];
  else if(cuisine&&/\bmenu\b/.test(p))courses=[{key:'starter',count:1},{key:'main',count:1},{key:'dessert',count:1}];
 }
 if(!courses.length)throw new Error('I understand the cuisine or occasion, but need a little more detail. Try “Spanish tapas”, “Italian dinner”, “Greek vegetarian lunch”, or specify course quantities.');
 return {courses,cuisine,guests,vegetarian:/\b(?:vegetarian|veggie|meat.?free)\b/.test(p)&&! /\bnon.?vegetarian|non.?veg\b/.test(p),nonVegetarian:/\bnon.?vegetarian|non.?veg\b/.test(p)};
}
async function buildMenu(prompt){
 const {data,error}=await supabase.functions.invoke('cc-menu-builder',{body:{mode:'interpret',prompt}});
 if(error)throw new Error(data?.error||error.context?.error||error.message||'The menu interpreter is temporarily unavailable. Please try again.');
 if(data?.error)throw new Error(data.error);
 const intent=data?.intent;
 if(!intent||!Array.isArray(intent.courses)||!intent.courses.length)throw new Error('I could not determine the courses you want. Please rephrase your request.');
 if(intent.needs_clarification)throw new Error(intent.clarification_question||'Could you clarify what kind of menu you would like?');
 const cuisine=String(intent.cuisine||'').toLowerCase();
 const alternateCuisines=intent.allow_cuisine_fallback?(intent.alternate_cuisines||[]).map(x=>String(x).toLowerCase()):[];
 let usedFallbackCuisine=false;
 const used=new Set(),sections=[];
 const includes=(intent.include_dietary||[]).map(x=>String(x).toLowerCase());
 const excludes=(intent.exclude_dietary||[]).map(x=>String(x).toLowerCase());
 const constraints=(intent.constraints||[]).join(' ').toLowerCase();
 const promptLower=String(prompt||'').toLowerCase();
 const hasVegRequest=promptLower.includes('vegetarian')||promptLower.includes('veg');
 const hasNonVegRequest=promptLower.includes('non-vegetarian')||promptLower.includes('non vegetarian')||promptLower.includes('non-veg')||promptLower.includes('non veg');
 const wantsBothMainTypes=(constraints.includes('vegetarian')&&constraints.includes('non-vegetarian'))||(hasVegRequest&&hasNonVegRequest);
 const cuisineAliases={
  spanish:['spanish','spain','español'],greek:['greek','greece','hellenic'],
  indian:['indian','india'],italian:['italian','italy'],french:['french','france'],
  mexican:['mexican','mexico'],thai:['thai','thailand'],chinese:['chinese','china'],
  japanese:['japanese','japan'],korean:['korean','korea'],portuguese:['portuguese','portugal'],
  turkish:['turkish','turkey'],moroccan:['moroccan','morocco'],lebanese:['lebanese','lebanon'],
  goan:['goan','goa'],mediterranean:['mediterranean']
 };
 const cuisineMatch=(r,term)=>{
  const aliases=cuisineAliases[term]||[term];
  const meta=[r.cuisine,r.country,r.region].map(v=>String(v||'').toLowerCase()).join(' ');
  return aliases.some(a=>meta.includes(a));
 };
 const dietaryMatch=r=>{
  const tags=tagsOf(r),cls=dietClass(r);
  const includeOk=includes.every(pref=>{
   if(pref.includes('vegan'))return /\bvegan\b/.test(tags);
   if(pref.includes('vegetarian'))return wantsBothMainTypes?true:cls==='veg';
   if(pref.includes('pescatarian'))return /\bpescatarian\b/.test(tags);
   if(pref.includes('seafood'))return /(fish|shellfish|seafood|pescatarian)/.test(tags);
   return tags.includes(pref);
  });
  if(!includeOk)return false;
  const txt=[r.name,r.description,JSON.stringify(r.ingredients||[])].join(' ').toLowerCase();
  return !excludes.some(pref=>{
   if(pref.includes('shellfish'))return /shellfish|prawn|shrimp|crab|lobster|mussel|clam|oyster|scallop/.test(tags+' '+txt);
   if(pref.includes('meat'))return cls==='nonveg';
   if(pref.includes('fish')||pref.includes('seafood'))return /fish|seafood|pescatarian|prawn|shrimp|crab|lobster|mussel|clam|oyster|scallop/.test(tags+' '+txt);
   return tags.includes(pref)||txt.includes(pref);
  });
 };
 for(const item of intent.courses){
  const courseName=String(item.course||''),key=normCourse(courseName);
  let count=Math.max(1,Math.min(20,Number(item.count)||1));
  const pluralOnly=/\b(?:starters|appetizers|appetisers|tapas|mains|main courses|desserts|soups|salads|sides)\s+only\b|\b(?:only|just)\s+(?:starters|appetizers|appetisers|tapas|mains|main courses|desserts|soups|salads|sides)\b/.test(promptLower);
  const explicitCount=new RegExp('\\b(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:'+(key==='starter'?'starters?|appetizers?|appetisers?|tapas':key==='main'?'mains?|main courses?':key+'s?')+')\\b','i').test(promptLower);
  if(intent.only_courses&&pluralOnly&&!explicitCount&&count===1)count=3;
  const basePool=recipes.filter(r=>normCourse(r.course||r.recipe_type)===key&&!used.has(Number(r.id)));
  const primary= cuisine?basePool.filter(r=>cuisineMatch(r,cuisine)&&dietaryMatch(r)):basePool.filter(dietaryMatch);
  const rankedPrimary=primary.sort((a,b)=>scoreRecipe(b,prompt,cuisine)-scoreRecipe(a,prompt,cuisine)||String(a.name).localeCompare(String(b.name)));
  const chosen=[...rankedPrimary.slice(0,count)];
  let remaining=count-chosen.length;
  if(remaining>0&&alternateCuisines.length){
   for(const alt of alternateCuisines){
    if(remaining<=0)break;
    const fallback=basePool.filter(r=>!chosen.some(x=>Number(x.id)===Number(r.id))&&cuisineMatch(r,alt)&&dietaryMatch(r))
     .sort((a,b)=>scoreRecipe(b,prompt,alt)-scoreRecipe(a,prompt,alt)||String(a.name).localeCompare(String(b.name)));
    const add=fallback.slice(0,remaining);
    if(add.length){chosen.push(...add);remaining-=add.length;usedFallbackCuisine=true;}
   }
  }
  if(remaining>0){
   const requested=courseName.toLowerCase();
   const foundPrimary=rankedPrimary.length,foundTotal=chosen.length;
   throw new Error('Your CC collection has '+foundPrimary+' matching '+(cuisine?cuisine+' ':'')+requested+' recipe(s) and '+foundTotal+' including permitted alternatives; '+count+' requested. No other courses have been added and your collection is unchanged.');
  }
  if(key==='main'&&wantsBothMainTypes&&count>=2){
   const eligible=basePool.filter(dietaryMatch);
   const veg=eligible.filter(r=>dietClass(r)==='veg'&&(!cuisine||cuisineMatch(r,cuisine))).sort((a,b)=>scoreRecipe(b,prompt,cuisine)-scoreRecipe(a,prompt,cuisine)||String(a.name).localeCompare(String(b.name)))[0];
   const nonveg=eligible.filter(r=>dietClass(r)==='nonveg'&&(!cuisine||cuisineMatch(r,cuisine))).sort((a,b)=>scoreRecipe(b,prompt,cuisine)-scoreRecipe(a,prompt,cuisine)||String(a.name).localeCompare(String(b.name)))[0];
   if(!veg||!nonveg)throw new Error('Your CC collection does not have both a matching vegetarian and non-vegetarian main for this request. '+(!veg?'No suitable vegetarian main was found. ':'')+(!nonveg?'No suitable non-vegetarian main was found. ':'')+'The menu has not been changed.');
   chosen.splice(0,chosen.length,veg,nonveg,...chosen.filter(r=>Number(r.id)!==Number(veg.id)&&Number(r.id)!==Number(nonveg.id)));
  }
  chosen.forEach(r=>used.add(Number(r.id)));
  sections.push({course:courseName,dishes:chosen.map(r=>({name:r.name,source:'library',recipe_id:Number(r.id),cuisine:clean(r.cuisine||r.country||r.region),dietary_tags:tagList(r),description:plainText(r.description)}))});
 }
 const name=dialog.querySelector('#ccAiMenuName').value.trim()||(cuisine?cuisine.charAt(0).toUpperCase()+cuisine.slice(1)+' ':'')+'Menu';
 return {name,cuisine:usedFallbackCuisine?'mixed':cuisine,occasion:intent.occasion||null,notes:'All dishes are selected from your Cooking Confidential recipe collection.',guest_count:Number(intent.guest_count)||Number(dialog.querySelector('#ccAiMenuGuests').value)||null,sections};
}

function menuMarkup(menu){
 return (menu.sections||[]).map(section=>`<section class="cc-ai-menu-result"><h3 class="cc-ai-menu-course">${esc(section.course)}</h3>${(section.dishes||[]).map(d=>`<div class="cc-ai-menu-dish"><div class="cc-ai-menu-dish-title"><strong>${esc(d.name)}</strong>${d.cuisine?`<span class="cc-ai-menu-cuisine">${esc(d.cuisine)}</span>`:''}</div>${(d.dietary_tags||[]).length?`<div class="cc-ai-menu-tags">${d.dietary_tags.map(tag=>`<span class="cc-ai-menu-diet-tag">${esc(tag)}</span>`).join('')}</div>`:''}${d.description?'<p>'+esc(plainText(d.description))+'</p>':''}</div>`).join('')}</section>`).join('');
}
function renderMenu(){
 const out=dialog.querySelector('#ccAiMenuOutput');if(!out||!state.menu)return;
 const courseOrder={breakfast:5,brunch:6,starter:10,soup:20,salad:30,main:40,side:50,bread:60,snack:70,dessert:90};
 state.menu.sections=(state.menu.sections||[]).map((section,index)=>({...section,_ccOrder:courseOrder[normCourse(section.course)]??80,_ccIndex:index})).sort((a,b)=>a._ccOrder-b._ccOrder||a._ccIndex-b._ccIndex).map(({_ccOrder,_ccIndex,...section})=>section);
 out.innerHTML='<h3 style="font:normal 22px Georgia,serif;margin:18px 0 8px">'+esc(state.menu.name||'Suggested menu')+'</h3>'+menuMarkup(state.menu);
 dialog.querySelector('#ccAiMenuRefine').hidden=false;
 dialog.querySelector('#ccAiMenuName').value=state.menu.name||'';
 dialog.querySelector('#ccAiMenuGuests').value=state.menu.guest_count||dialog.querySelector('#ccAiMenuGuests').value||'';
}
function setBusy(value,message=''){
 state.busy=value;
 dialog.querySelectorAll('#ccAiMenuGenerate,#ccAiMenuRevise,#ccAiMenuSave').forEach(b=>b.disabled=value);
 dialog.querySelector('#ccAiMenuStatus').textContent=message;
}
async function loadRecipes(){
 const {data,error}=await supabase.from('cc_recipes').select('id,name,description,cuisine,country,region,course,recipe_type,servings,diet,dietary_tags,occasion,ingredients,method').order('name').limit(1000);
 if(error)throw new Error(error.message);
 recipes=data||[];
}
function refineMenu(prompt){
 const revised=JSON.parse(JSON.stringify(state.menu));
 const p=prompt.toLowerCase();
 // Handle compound additions and vegan requests in one pass.
 const added=[],usedNow=()=>new Set(revised.sections.flatMap(x=>(x.dishes||[]).map(d=>Number(d.recipe_id)).filter(Boolean)));
 const cuisineAliases={greek:['greek','greece','hellenic'],spanish:['spanish','spain','español'],indian:['indian','india'],italian:['italian','italy'],french:['french','france'],mexican:['mexican','mexico'],thai:['thai','thailand'],chinese:['chinese','china'],japanese:['japanese','japan'],korean:['korean','korea'],portuguese:['portuguese','portugal'],turkish:['turkish','turkey'],moroccan:['moroccan','morocco'],lebanese:['lebanese','lebanon'],goan:['goan','goa'],mediterranean:['mediterranean']};
 const cuisineOK=(r,c)=>!c||[r.cuisine,r.country,r.region].some(v=>(cuisineAliases[c]||[c]).some(t=>String(v||'').toLowerCase().includes(t)));
 const toDish=r=>({name:r.name,source:'library',recipe_id:Number(r.id),cuisine:clean(r.cuisine||r.country||r.region),dietary_tags:tagList(r),description:plainText(r.description)});
 if(/\\badd\\s+(?:a|one|another)\\s+(?:non.?vegetarian|non.?veg)\\s+(?:item|option|dish|recipe)\\b/i.test(prompt)||/\\badd\\s+(?:a|one|another)\\s+(?:item|option|dish|recipe)\\s+that\\s+is\\s+non.?veg/i.test(prompt)){
  const pool=recipes.filter(r=>dietClass(r)==='nonveg'&&!usedNow().has(Number(r.id)));
  const requestedCourse=(prompt.match(/\\b(?:to|in)\\s+(starter|main|dessert|soup|salad|side)\\b/i)||[])[1];
  const preferredKey=requestedCourse?normCourse(requestedCourse):'main';
  let section=revised.sections.find(x=>normCourse(x.course)===preferredKey);
  if(!section&&!requestedCourse)section=revised.sections.find(x=>normCourse(x.course)==='starter');
  if(!section&&!requestedCourse){section={course:'Main',dishes:[]};revised.sections.push(section);}
  if(!section)throw new Error('There is no '+courseLabel(preferredKey).toLowerCase()+' section in this menu. Please specify a course that is already present.');
  const cuisine=detectCuisine(state.prompt)||'';
  const pick=pool.sort((a,b)=>scoreRecipe(b,prompt,cuisine)-scoreRecipe(a,prompt,cuisine)||String(a.name).localeCompare(String(b.name)))[0];
  if(!pick)throw new Error('No unused non-vegetarian recipe was found in your CC collection. The menu has not been changed.');
  section.dishes.push(toDish(pick));
  added.push('Added non-vegetarian option: '+pick.name+'.');
 }
 if(/\\badd\\s+(?:a|one)\\s+vegan\\s+(?:item|option|dish|recipe)\\b/i.test(prompt)){
  const present=revised.sections.some(x=>(x.dishes||[]).some(d=>(d.dietary_tags||[]).some(t=>/vegan/i.test(t))));
  if(present)added.push('A vegan dish already exists in this menu.');
  else{
   const pool=recipes.filter(r=>/\\bvegan\\b/i.test(tagsOf(r))&&!usedNow().has(Number(r.id)));
   let pick=['spanish','greek'].map(c=>pool.filter(r=>cuisineOK(r,c)).sort((a,b)=>String(a.name).localeCompare(String(b.name)))[0]).find(Boolean);
   if(!pick)pick=pool.sort((a,b)=>String(a.name).localeCompare(String(b.name)))[0];
   if(!pick)throw new Error('No unused vegan recipe was found in your CC collection. The menu has not been changed.');
   const section=revised.sections.find(x=>normCourse(x.course)==='starter')||revised.sections[0];
   if(section)section.dishes.push(toDish(pick));else revised.sections.push({course:courseLabel(normCourse(pick.course||pick.recipe_type)),dishes:[toDish(pick)]});
   added.push('Added vegan option: '+pick.name+' ('+(pick.cuisine||pick.country||pick.region||'cuisine not specified')+').');
  }
 }
 const removeMulti=prompt.match(/\bremove\s+(.+?)(?=\s*(?:[.;]|\badd\b|$))/i);
 if(removeMulti){const target=removeMulti[1].replace(/^(the|a|an)\\s+/i,'').trim();let found=false;for(const section of revised.sections)section.dishes=(section.dishes||[]).filter(d=>{const normName=v=>String(v||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();const wanted=normName(target),actual=normName(d.name);const hit=actual===wanted||actual.startsWith(wanted+' ');if(hit)found=true;return !hit;});if(!found)throw new Error('I could not find “'+target+'” in the current menu. Nothing has been changed.');added.push('Removed '+target+'.');}
 const addPattern=/(?:\badd\s+|\band\s+)?(another|a|an|\d+|one|two|three|four|five|six)\s+(?:more\s+)?(?:(greek|spanish|indian|italian|french|mexican|thai|chinese|japanese|korean|portuguese|turkish|moroccan|lebanese|goan|mediterranean)\s+)?(starters?|appetizers?|appetisers?|mains?|main courses?|desserts?|soups?|salads?|sides?)\b/gi;
 const numberWords={one:1,two:2,three:3,four:4,five:5,six:6};
 for(const m of prompt.matchAll(addPattern)){
  const qty=['a','an','another'].includes(m[1].toLowerCase())?1:(Number(m[1])||numberWords[m[1].toLowerCase()]),c=(m[2]||'').toLowerCase(),key=normCourse(m[3]);
  const ids=usedNow(),allMatches=recipes.filter(r=>normCourse(r.course||r.recipe_type)===key&&cuisineOK(r,c)),matches=allMatches.filter(r=>!ids.has(Number(r.id))).sort((a,b)=>String(a.name).localeCompare(String(b.name))).slice(0,qty);
  if(matches.length<qty){const cuisineLabel=c?c+' ':'';let reason=allMatches.length===0?'There are no '+cuisineLabel+courseLabel(key).toLowerCase()+' recipes in your CC collection.':allMatches.every(r=>ids.has(Number(r.id)))?'Your CC collection has '+allMatches.length+' '+cuisineLabel+courseLabel(key).toLowerCase()+' recipe(s), but all are already in this menu.':'Your CC collection has '+allMatches.length+' matching '+cuisineLabel+courseLabel(key).toLowerCase()+' recipe(s), of which only '+matches.length+' are not already in this menu.';throw new Error(reason+' You asked to add '+qty+'. Nothing has been changed.');}
  let section=revised.sections.find(x=>normCourse(x.course)===key);if(!section){section={course:courseLabel(key),dishes:[]};revised.sections.push(section);}
  section.dishes.push(...matches.map(toDish));added.push('Added '+qty+' '+(c?c+' ':'')+courseLabel(key).toLowerCase()+' recipe(s).');
 }
 if(added.length){revised.notes=added.join(' ');return revised;}

 // Explicit remove/add refinement: preserve every untouched dish and apply only named operations.
 const removeMatch=p.match(/\bremove\s+(.+?)(?=\s*(?:[.;,]|\band\s+add\b|$))/i);
 const addSoupMatch=p.match(/\\badd\\s+(one|a|an|\\d+)\\s+(?:(indian|spanish|greek|italian|french|thai|chinese|japanese|mexican|moroccan|lebanese|goan)\\s+)?soups?\\b/i);
 if(removeMatch||addSoupMatch){
  if(removeMatch){
   const target=removeMatch[1].trim().replace(/^(?:the\\s+)/i,'').replace(/[.]+$/,'');
   const norm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
   let removed=false;
   for(const section of revised.sections){
    const before=section.dishes||[];
    section.dishes=before.filter(d=>{const match=norm(d.name)===norm(target);if(match)removed=true;return !match;});
   }
   if(!removed)throw new Error('I could not find “'+target+'” in the current menu. Nothing has been changed.');
  }
  if(addSoupMatch){
   const count=addSoupMatch[1].toLowerCase()==='one'||['a','an'].includes(addSoupMatch[1].toLowerCase())?1:Number(addSoupMatch[1]);
   const cuisine=(addSoupMatch[2]||detectCuisine(prompt)||'').toLowerCase();
   const aliases={indian:['indian','india'],spanish:['spanish','spain'],greek:['greek','greece'],italian:['italian','italy'],french:['french','france'],thai:['thai','thailand'],chinese:['chinese','china'],japanese:['japanese','japan'],mexican:['mexican','mexico'],moroccan:['moroccan','morocco'],lebanese:['lebanese','lebanon'],goan:['goan','goa']};
   const terms=aliases[cuisine]||[cuisine];
   const usedIds=new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>Number(d.recipe_id)).filter(Boolean)));
   const candidates=recipes.filter(r=>normCourse(r.course||r.recipe_type)==='soup'&&!usedIds.has(Number(r.id))&&(!cuisine||[r.cuisine,r.country,r.region].some(v=>terms.some(t=>String(v||'').toLowerCase().includes(t)))));
   const selected=candidates.sort((x,y)=>scoreRecipe(y,prompt,cuisine)-scoreRecipe(x,prompt,cuisine)||String(x.name).localeCompare(String(y.name))).slice(0,count);
   if(selected.length<count)throw new Error('Your CC collection has only '+selected.length+' unused '+(cuisine?cuisine+' ':'')+'soup recipe(s); '+count+' requested. The menu has not been changed.');
   let section=revised.sections.find(s=>normCourse(s.course)==='soup');
   if(!section){section={course:'Soup',dishes:[]};revised.sections.push(section);}
   section.dishes.push(...selected.map(r=>({name:r.name,source:'library',recipe_id:Number(r.id),cuisine:clean(r.cuisine||r.country||r.region),dietary_tags:tagList(r),description:plainText(r.description)})));
  }
  revised.notes='Updated from your Cooking Confidential collection; other menu dishes were preserved.';
  const cuisines=new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>clean(d.cuisine).toLowerCase()).filter(Boolean)));
  revised.cuisine=cuisines.size>1?'mixed':(cuisines.values().next().value||revised.cuisine);
  return revised;
 }
 const requestedCuisine=detectCuisine(prompt);
 const entry=Object.entries(COURSE_ALIASES).find(([key,values])=>values.some(a=>p.includes(a)));
  // Add an exact number of recipes from an explicitly named cuisine to an existing course.
 const addMatch=p.match(/\badd\s+(\d+|one|two|three|four|five|six)\s+more\s+(?:([a-z -]+?)\s+)?(starters?|appetizers?|appetisers?|mains?|desserts?|soups?|salads?|sides?)\b/i);
 if(addMatch){
  const words={one:1,two:2,three:3,four:4,five:5,six:6};
  const addCount=Number(addMatch[1])||words[addMatch[1].toLowerCase()]||0;
  const target=normCourse(addMatch[3]);
  const section=revised.sections.find(s=>normCourse(s.course)===target);
  if(!addCount||!section)throw new Error('I could not identify the course or quantity to add. The menu has not been changed.');
  const requestedCuisine=(addMatch[2]||requestedCuisineFallback()).trim().toLowerCase();
  if(!requestedCuisine)throw new Error('Please specify the cuisine for the additional recipes.');
  const aliases={greek:['greek','greece','hellenic'],spanish:['spanish','spain','español'],indian:['indian','india'],italian:['italian','italy'],french:['french','france'],mexican:['mexican','mexico'],thai:['thai','thailand'],chinese:['chinese','china'],japanese:['japanese','japan'],korean:['korean','korea'],portuguese:['portuguese','portugal'],turkish:['turkish','turkey'],moroccan:['moroccan','morocco'],lebanese:['lebanese','lebanon'],goan:['goan','goa'],mediterranean:['mediterranean']};
  const terms=aliases[requestedCuisine]||[requestedCuisine];
  const usedIds=new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>Number(d.recipe_id)).filter(Boolean)));
  const candidates=recipes.filter(r=>normCourse(r.course||r.recipe_type)===target&&!usedIds.has(Number(r.id))&&[r.cuisine,r.country,r.region].some(v=>terms.some(t=>String(v||'').toLowerCase().includes(t))));
  const selected=candidates.sort((a,b)=>String(a.name).localeCompare(String(b.name))).slice(0,addCount);
  if(selected.length<addCount)throw new Error('Your CC collection has only '+selected.length+' unused '+requestedCuisine+' '+courseLabel(target).toLowerCase()+' recipe(s) available; '+addCount+' requested. The menu has not been changed.');
  section.dishes.push(...selected.map(r=>({name:r.name,source:'library',recipe_id:Number(r.id),cuisine:clean(r.cuisine||r.country||r.region),dietary_tags:tagList(r),description:plainText(r.description)})));
  const allCuisines=new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>clean(d.cuisine).toLowerCase()).filter(Boolean)));
  revised.cuisine=allCuisines.size>1?'mixed':(allCuisines.values().next().value||requestedCuisine);
  revised.notes='All dishes are selected from your Cooking Confidential recipe collection.';
  return revised;
 }
 function requestedCuisineFallback(){return detectCuisine(prompt)||detectCuisine(state.prompt)||'';}

 // Replace every dish in the named course when a cuisine is requested.
 if(entry){
  const target=entry[0],section=revised.sections.find(s=>normCourse(s.course)===target);
  if(!section)throw new Error('That course is not present in the current menu.');
  const requestedCuisine=detectCuisine(prompt)||detectCuisine(state.prompt)||'';
  const count=(section.dishes||[]).length;
  if(!count)throw new Error('There are no dishes in that course to replace.');
  const currentIds=new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>Number(d.recipe_id)).filter(Boolean)));
  const aliases={greek:['greek','greece','hellenic'],spanish:['spanish','spain','español'],indian:['indian','india'],italian:['italian','italy'],french:['french','france'],mexican:['mexican','mexico'],thai:['thai','thailand'],chinese:['chinese','china'],japanese:['japanese','japan'],korean:['korean','korea'],portuguese:['portuguese','portugal'],turkish:['turkish','turkey'],moroccan:['moroccan','morocco'],lebanese:['lebanese','lebanon'],goan:['goan','goa'],mediterranean:['mediterranean']};
  const terms=aliases[requestedCuisine]||[requestedCuisine];
  let pool=recipes.filter(r=>normCourse(r.course||r.recipe_type)===target&&!currentIds.has(Number(r.id)));
  if(requestedCuisine)pool=pool.filter(r=>[r.cuisine,r.country,r.region].some(v=>terms.some(t=>String(v||'').toLowerCase().includes(t))));
  const ranked=pool.sort((a,b)=>scoreRecipe(b,prompt+' '+state.prompt,requestedCuisine)-scoreRecipe(a,prompt+' '+state.prompt,requestedCuisine)||String(a.name).localeCompare(String(b.name)));
  if(ranked.length<count)throw new Error('Your CC collection has only '+ranked.length+' unused '+(requestedCuisine?requestedCuisine+' ':'')+courseLabel(target).toLowerCase()+' recipe(s); '+count+' are required. The menu has not been changed.');
  section.dishes=ranked.slice(0,count).map(r=>({name:r.name,source:'library',recipe_id:Number(r.id),cuisine:clean(r.cuisine||r.country||r.region),dietary_tags:tagList(r),description:plainText(r.description)}));
  const allCuisines=new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>clean(d.cuisine).toLowerCase()).filter(Boolean)));
  revised.cuisine=allCuisines.size>1?'mixed':(allCuisines.values().next().value||requestedCuisine);
  revised.notes='Replaced all '+count+' '+courseLabel(target).toLowerCase()+' dishes with '+(requestedCuisine?requestedCuisine+' ':'')+'recipes from your Cooking Confidential collection.';
  return revised;
 }
 // A cuisine-only request rebuilds all existing courses while preserving their counts.
 if(requestedCuisine){
  const sections=[],used=new Set();
  for(const existing of revised.sections){
   const key=normCourse(existing.course),count=existing.dishes.length;
   const dietNeeds=key==='main'&&count>=2&&/vegetarian/i.test(state.prompt)&&/non.?vegetarian|non.?veg/i.test(state.prompt)?['veg','nonveg']:[];
   const pool=recipes.filter(r=>normCourse(r.course||r.recipe_type)===key&&!used.has(Number(r.id))&&[r.cuisine,r.country,r.region].some(v=>String(v||'').toLowerCase().includes(requestedCuisine)));
   const chosen=[];
   for(const need of dietNeeds){
    const candidate=pool.filter(r=>!chosen.some(x=>Number(x.id)===Number(r.id))&&dietClass(r)===need).sort((a,b)=>String(a.name).localeCompare(String(b.name)))[0];
    if(candidate)chosen.push(candidate);
   }
   while(chosen.length<count){
    const candidate=pool.filter(r=>!chosen.some(x=>Number(x.id)===Number(r.id))).sort((a,b)=>String(a.name).localeCompare(String(b.name)))[0];
    if(!candidate)break;chosen.push(candidate);
   }
   if(dietNeeds.some(need=>!chosen.some(r=>dietClass(r)===need)))throw new Error('Your CC collection does not have a '+requestedCuisine+' '+existing.course.toLowerCase()+' recipe for each requested dietary preference. The menu has not been changed.');
   if(chosen.length<count)throw new Error('Your CC collection has only '+chosen.length+' '+requestedCuisine+' '+existing.course.toLowerCase()+' recipe(s), but '+count+' are required. The menu has not been changed.');
   chosen.forEach(r=>used.add(Number(r.id)));
   sections.push({course:existing.course,dishes:chosen.map(r=>({name:r.name,source:'library',recipe_id:Number(r.id),dietary_tags:tagList(r),description:plainText(r.description)}))});
  }
  revised.sections=sections;revised.cuisine=requestedCuisine;
  revised.name=requestedCuisine.charAt(0).toUpperCase()+requestedCuisine.slice(1)+' Menu';
  revised.notes='All dishes are selected from your Cooking Confidential recipe collection.';
  return revised;
 }
 throw new Error('Please name a course to replace (starter, main or dessert), or specify a cuisine to rebuild the menu.');
}
async function generate(isRevision){
 const prompt=clean(dialog.querySelector(isRevision?'#ccAiMenuFollowup':'#ccAiMenuPrompt').value);
 if(!prompt)return dialog.querySelector(isRevision?'#ccAiMenuFollowup':'#ccAiMenuPrompt').focus();
 if(!isRevision){state.history=[];state.menu=null;state.prompt=prompt}
 state.history.push({role:'user',content:prompt});
 setBusy(true,isRevision?'Updating your menu from your collection…':'Selecting recipes from your CC collection…');
 try{
  if(!recipes.length)await loadRecipes();
  const result=isRevision?refineMenu(prompt):await buildMenu(prompt);
  state.menu=result;state.history.push({role:'assistant',content:JSON.stringify(result)});
  renderMenu();dialog.querySelector('#ccAiMenuFollowup').value='';
  dialog.querySelector('#ccAiMenuChat').innerHTML=state.history.filter(x=>x.role==='user').map(x=>'<div class="cc-ai-menu-chat-row user"><strong>You:</strong> '+esc(x.content)+'</div>').join('');
  setBusy(false,'Menu ready to review.');
 }catch(error){state.history.pop();setBusy(false,error.message||'Could not build menu.')}
}
async function saveMenu(){
 if(!state.menu)return;
 const name=clean(dialog.querySelector('#ccAiMenuName').value)||clean(state.menu.name)||'New menu';
 const date=dialog.querySelector('#ccAiMenuDate').value||null;
 const guests=Number(dialog.querySelector('#ccAiMenuGuests').value)||null;
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return window.ccShowError?.('Please sign in again.','Sign-in required');
 setBusy(true,'Saving menu…');
 try{
  const blocks=[],menuRows=[];let order=0;
  for(const section of state.menu.sections){
   blocks.push({type:'line',html:'<h3>'+esc(section.course)+'</h3>'});
   for(const dish of section.dishes||[]){
    const recipeId=Number(dish.recipe_id);
    if(!recipeId||!recipes.some(r=>Number(r.id)===recipeId))throw new Error('A menu dish is not linked to a recipe in your CC collection: '+clean(dish.name));
    blocks.push({type:'line',html:'<p><a href="#recipe-'+recipeId+'" data-recipe-id="'+recipeId+'">'+esc(dish.name)+'</a></p>'});
    menuRows.push({recipe_id:recipeId,section:section.course,sort_order:order++,custom_label:null});
   }
  }
  const documentData={version:1,blocks};
  const menuPayload={name,menu_date:date,guest_count:guests,occasion:clean(state.menu.occasion)||null,notes:clean(state.menu.notes)||null,content:JSON.stringify(documentData),document:documentData,visibility:'private',created_by:user.id,status:'published',menu_type:'recipe'};
  const created=await supabase.from('cc_menus').insert(menuPayload).select('id').single();
  if(created.error)throw new Error('Could not save menu: '+created.error.message);
  const menuId=Number(created.data.id);
  const links=await supabase.from('cc_menu_items').insert(menuRows.map(r=>({...r,menu_id:menuId})));
  if(links.error){await supabase.from('cc_menus').delete().eq('id',menuId);throw new Error('Menu was created but its recipe links could not be saved: '+links.error.message)}
  await window.ccReloadMenus?.();dialog.close();
  window.ccMenuEditor?.showMenu?.({id:menuId,name,menu_date:date,occasion:state.menu.occasion||null,guest_count:guests,document:documentData,content:JSON.stringify(documentData)});
 }catch(error){window.ccShowError?.(error.message||'Could not save menu.','Menu save failed')}
 finally{setBusy(false,'')}
}
window.ccOpenAiMenuBuilder=async()=>{state={prompt:'',menu:null,history:[],busy:false};try{await loadRecipes();renderDialog()}catch(e){window.ccShowError?.(e.message,'Could not load recipe collection')}};
addStyles();
