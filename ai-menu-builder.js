import { supabase } from './auth-client.js?v=1.0.2';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s??'').trim();
let recipes=[],dialog=null,state={prompt:'',menu:null,history:[],busy:false,baseMenu:null};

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
  <div class="cc-ai-menu-head"><div><p class="eyebrow">COOKING CONFIDENTIAL · MENU BUILDER</p><h2>${state.baseMenu?`Add to ${esc(state.baseMenu.name)}`:"Build a menu"}</h2><p class="small-note"></p></div><button class="cc-ai-menu-close" type="button" aria-label="Close">×</button></div>
  <label for="ccAiMenuPrompt"><strong>What would you like to serve?</strong></label>
  <textarea id="ccAiMenuPrompt" class="cc-ai-menu-prompt" placeholder="${state.baseMenu?"e.g. Add 2 more starters and 1 dessert. Keep the existing menu unchanged.":"e.g. 1 starter, 2 mains (one vegetarian and one non-vegetarian), and 1 dessert. Indian cuisine."}"></textarea>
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
   <div class="cc-ai-menu-controls"><button class="secondary" id="ccAiMenuRevise" type="button">Update menu</button><button class="primary" id="ccAiMenuSave" type="button">${state.baseMenu?"Append to existing menu":"Save menu to CC"}</button></div>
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
 const {data,error}=await supabase.functions.invoke('cc-menu-builder',{body:{mode:'interpret',prompt,feature:state.baseMenu?'menu_builder_append':'menu_builder'}});
 if(error)throw new Error(data?.error||error.context?.error||error.message||'The menu interpreter is temporarily unavailable. Please try again.');
 if(data?.error)throw new Error(data.error);
 const intent=data?.intent;
 if(!intent||!Array.isArray(intent.courses)||!intent.courses.length)throw new Error('I could not determine the courses you want. Please rephrase your request.');
 if(intent.needs_clarification)throw new Error(intent.clarification_question||'Could you clarify what kind of menu you would like?');
 const cuisine=String(intent.cuisine||'').toLowerCase();
 const alternateCuisines=intent.allow_cuisine_fallback?(intent.alternate_cuisines||[]).map(x=>String(x).toLowerCase()):[];
 let usedFallbackCuisine=false;
 const used=new Set((state.baseMenu?.recipeIds||[]).map(Number)),sections=[];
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
   // Mixed vegetarian/non-vegetarian mains require both classes, not a vegetarian-only pool.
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
 const name=state.baseMenu?.name||dialog.querySelector('#ccAiMenuName').value.trim()||(cuisine?cuisine.charAt(0).toUpperCase()+cuisine.slice(1)+' ':'')+'Menu';
 return {name,cuisine:usedFallbackCuisine?'mixed':cuisine,occasion:intent.occasion||null,notes:'All dishes are selected from your Cooking Confidential recipe collection.',guest_count:Number(state.baseMenu?.guest_count)||Number(intent.guest_count)||Number(dialog.querySelector('#ccAiMenuGuests').value)||null,sections};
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

async function refineMenu(prompt){
 const {data,error}=await supabase.functions.invoke('cc-menu-builder',{body:{mode:'refine_interpret',prompt,current_menu:state.menu,history:state.history,feature:state.baseMenu?'menu_builder_append':'menu_builder'}});
 if(error)throw new Error(data?.error||error.context?.error||error.message||'The menu interpreter is temporarily unavailable.');
 if(data?.error)throw new Error(data.error);
 if(data?.needs_clarification)throw new Error(data.clarification_question||'Could you clarify the change you want?');
 const operations=data?.operations;
 if(!Array.isArray(operations)||!operations.length)throw new Error('I could not identify a clear menu change. Please rephrase.');
 const revised=JSON.parse(JSON.stringify(state.menu));
 const usedIds=()=>new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>Number(d.recipe_id)).filter(Boolean)));
 const toDish=r=>({name:r.name,source:'library',recipe_id:Number(r.id),cuisine:clean(r.cuisine||r.country||r.region),dietary_tags:tagList(r),description:plainText(r.description)});
 const courseKey=v=>normCourse(v||'main');
 const getSection=(course,create=false)=>{const key=courseKey(course);let s=revised.sections.find(x=>courseKey(x.course)===key);if(!s&&create){s={course:courseLabel(key),dishes:[]};revised.sections.push(s);}return s;};
 const cuisineAliases={spanish:['spanish','spain'],greek:['greek','greece'],indian:['indian','india'],italian:['italian','italy'],french:['french','france'],mexican:['mexican','mexico'],thai:['thai','thailand'],chinese:['chinese','china'],japanese:['japanese','japan'],korean:['korean','korea'],portuguese:['portuguese','portugal'],turkish:['turkish','turkey'],moroccan:['moroccan','morocco'],lebanese:['lebanese','lebanon'],goan:['goan','goa'],mediterranean:['mediterranean']};
 const cuisineOK=(r,c)=>!c||[r.cuisine,r.country,r.region].some(v=>(cuisineAliases[String(c).toLowerCase()]||[String(c).toLowerCase()]).some(t=>String(v||'').toLowerCase().includes(t)));
 const dietOK=(r,d)=>{const cls=dietClass(r);if(d==='vegetarian')return cls==='veg';if(d==='non-vegetarian')return cls==='nonveg';if(d==='vegan')return /\\bvegan\\b/i.test(tagsOf(r));return true;};
 const pickRecipes=(course,count,cuisine,dietary)=>{const ids=usedIds();return recipes.filter(r=>courseKey(r.course||r.recipe_type)===courseKey(course)&&!ids.has(Number(r.id))&&cuisineOK(r,cuisine)&&dietOK(r,dietary)).sort((a,b)=>scoreRecipe(b,prompt,cuisine||'')-scoreRecipe(a,prompt,cuisine||'')||String(a.name).localeCompare(String(b.name))).slice(0,count);};
 const messages=[];
 const executionOperations=[...operations].sort((a,b)=>{
  const priority=o=>(o.action==='remove_course'||(o.action==='remove'&&!o.target&&o.course))?0:1;
  return priority(a)-priority(b);
 });
 for(const op of executionOperations){
  const action=op.action,course=op.course||'Main';
  if(action==='rename'){if(!op.name)throw new Error('Please specify the new menu name.');revised.name=op.name;continue;}
  if(action==='add'){
   const qty=Math.max(1,Number(op.count)||1),section=getSection(course,true);
   // When cuisine is not explicitly requested for this addition, inherit the most recently used cuisine in the current menu.
   // If that cuisine cannot supply the requested number, complete the selection from the wider CC recipe collection.
   const menuDishes=revised.sections.flatMap(s=>s.dishes||[]);
   const inferredCuisine=[...menuDishes].reverse().map(d=>clean(d.cuisine)).find(Boolean)||null;
   const requestedCuisine=op.cuisine||inferredCuisine;
   let picks=pickRecipes(course,qty,requestedCuisine,op.dietary);
   if(picks.length<qty&&!op.cuisine){
    const pickedIds=new Set(picks.map(r=>Number(r.id)));
    const remaining=recipes.filter(r=>courseKey(r.course||r.recipe_type)===courseKey(course)&&!usedIds().has(Number(r.id))&&!pickedIds.has(Number(r.id))&&dietOK(r,op.dietary)).sort((a,b)=>scoreRecipe(b,prompt,'')-scoreRecipe(a,prompt,'')||String(a.name).localeCompare(String(b.name))).slice(0,qty-picks.length);
    picks=[...picks,...remaining];
   }
   if(picks.length<qty)throw new Error('I found only '+picks.length+' unused matching '+course.toLowerCase()+' recipes in your CC collection; '+qty+' requested. Nothing has been changed.');
   section.dishes.push(...picks.map(toDish));
   const usedOtherCuisine=picks.some(r=>!cuisineOK(r,requestedCuisine));
   messages.push('Added '+qty+' '+(op.dietary?op.dietary+' ':'')+course.toLowerCase()+' recipe(s).'+(usedOtherCuisine?' Some selections use other cuisines because there were not enough unused '+requestedCuisine+' recipes.':''));
   continue;
  }
  if(action==='remove_course'||(action==='remove'&&!op.target&&op.course)){
   const section=getSection(course);
   if(!section)throw new Error('There is no '+course.toLowerCase()+' course to remove.');
   revised.sections=revised.sections.filter(s=>s!==section);
   messages.push('Removed the '+course.toLowerCase()+' course.');continue;
  }
  if(action==='remove'){
   if(!op.target)throw new Error('Which dish would you like removed?');
   const target=op.target.toLowerCase(),matches=[];
   revised.sections.forEach(s=>(s.dishes||[]).forEach((d,i)=>{if(d.name.toLowerCase()===target||d.name.toLowerCase().includes(target))matches.push({s,i,d});}));
   if(matches.length!==1)throw new Error(matches.length?'More than one dish matches “'+op.target+'”. Please specify its full name.':'I could not find “'+op.target+'” in this menu. Nothing has been changed.');
   matches[0].s.dishes.splice(matches[0].i,1);messages.push('Removed '+matches[0].d.name+'.');continue;
  }
  if(action==='replace'){
   const section=getSection(course);if(!section)throw new Error('There is no '+course.toLowerCase()+' section to replace.');
   const ids=usedIds();
   if(op.target){
    const target=String(op.target).toLowerCase().trim();
    const matches=section.dishes.map((d,i)=>({d,i})).filter(x=>x.d.name.toLowerCase()===target||x.d.name.toLowerCase().includes(target)||target.includes(x.d.name.toLowerCase()));
    if(matches.length!==1)throw new Error(matches.length?'More than one dish matches “'+op.target+'”. Please specify its full name.':'I could not find “'+op.target+'” in the '+course.toLowerCase()+' section. Nothing has been changed.');
    const {d:oldDish,i}=matches[0];
    // Keep the old recipe ID excluded: replacement must never select the dish being replaced again.
    // An explicit cuisine in the user's wording takes precedence over the old dish's cuisine,
    // even if the language model omitted the cuisine field in its operation.
    const promptCuisine=detectCuisine(prompt);
    const explicitCuisine=Object.keys(cuisineAliases).find(c=>new RegExp('\\\\b'+c+'\\\\b','i').test(prompt))||promptCuisine;
    const enforceCuisine=Boolean(explicitCuisine);
    const wantedCuisine=enforceCuisine?(op.cuisine||explicitCuisine):(op.cuisine||oldDish.cuisine||null);
    const coursePool=recipes.filter(r=>courseKey(r.course||r.recipe_type)===courseKey(course)&&!ids.has(Number(r.id))&&dietOK(r,op.dietary));
    let picks=coursePool.filter(r=>!wantedCuisine||cuisineOK(r,wantedCuisine))
     .sort((a,b)=>scoreRecipe(b,prompt,wantedCuisine||'')-scoreRecipe(a,prompt,wantedCuisine||'')||String(a.name).localeCompare(String(b.name))).slice(0,1);
    let usedCuisineFallback=false;
    if(!picks.length&&!enforceCuisine&&wantedCuisine){
     picks=coursePool.sort((a,b)=>scoreRecipe(b,prompt,'')-scoreRecipe(a,prompt,'')||String(a.name).localeCompare(String(b.name))).slice(0,1);
     usedCuisineFallback=picks.length>0;
    }
    if(!picks.length)throw new Error('I could not find an unused '+(wantedCuisine?wantedCuisine+' ':'')+course.toLowerCase()+' recipe in your CC collection to replace '+oldDish.name+'. The menu has not been changed.');
    section.dishes.splice(i,1,toDish(picks[0]));
    messages.push('Replaced '+oldDish.name+' with '+picks[0].name+'.'+(usedCuisineFallback?' No unused '+wantedCuisine+' recipe was available, so a suitable recipe from '+(picks[0].cuisine||picks[0].country||picks[0].region||'another cuisine')+' was selected.':''));
    continue;
   }
   const qty=Math.max(1,Number(op.count)||section.dishes.length||1),old=section.dishes.slice();old.forEach(d=>{if(d.recipe_id)ids.delete(Number(d.recipe_id));});
   const picks=recipes.filter(r=>courseKey(r.course||r.recipe_type)===courseKey(course)&&!ids.has(Number(r.id))&&cuisineOK(r,op.cuisine)&&dietOK(r,op.dietary)).sort((a,b)=>scoreRecipe(b,prompt,op.cuisine||'')-scoreRecipe(a,prompt,op.cuisine||'')||String(a.name).localeCompare(String(b.name))).slice(0,qty);
   if(picks.length<qty)throw new Error('I found only '+picks.length+' matching replacement recipes; '+qty+' required. The menu has not been changed.');
   section.dishes=picks.map(toDish);messages.push('Replaced the '+course.toLowerCase()+' section.');continue;
  }
  if(action==='change_quantity'){
   const section=getSection(course);if(!section)throw new Error('There is no '+course.toLowerCase()+' section to adjust.');
   const desired=Math.max(0,Number(op.count)||0),current=section.dishes.length;
   if(desired<current)section.dishes=section.dishes.slice(0,desired);
   else if(desired>current){const picks=pickRecipes(course,desired-current,op.cuisine,op.dietary);if(picks.length<desired-current)throw new Error('Not enough unused '+course.toLowerCase()+' recipes to reach '+desired+'.');section.dishes.push(...picks.map(toDish));}
   messages.push('Set '+course.toLowerCase()+' count to '+desired+'.');continue;
  }
  if(action==='change_cuisine'){
   const sections=op.course?[getSection(course)]:revised.sections.slice();if(sections.some(x=>!x))throw new Error('The requested course is not in this menu.');
   for(const section of sections){const key=courseKey(section.course),qty=section.dishes.length,ids=usedIds();section.dishes.forEach(d=>{if(d.recipe_id)ids.delete(Number(d.recipe_id));});const picks=recipes.filter(r=>courseKey(r.course||r.recipe_type)===key&&!ids.has(Number(r.id))&&cuisineOK(r,op.cuisine)&&dietOK(r,op.dietary)).sort((a,b)=>scoreRecipe(b,prompt,op.cuisine)-scoreRecipe(a,prompt,op.cuisine)||String(a.name).localeCompare(String(b.name))).slice(0,qty);if(picks.length<qty)throw new Error('Not enough '+op.cuisine+' '+section.course.toLowerCase()+' recipes in your CC collection.');section.dishes=picks.map(toDish);}
   revised.cuisine=op.course?revised.cuisine:op.cuisine;messages.push('Changed cuisine to '+op.cuisine+'.');continue;
  }
  if(action==='change_dietary'){
   const sections=op.course?[getSection(course)]:revised.sections.slice();if(sections.some(x=>!x))throw new Error('The requested course is not in this menu.');
   for(const section of sections){const key=courseKey(section.course),qty=section.dishes.length,ids=usedIds();section.dishes.forEach(d=>{if(d.recipe_id)ids.delete(Number(d.recipe_id));});const picks=recipes.filter(r=>courseKey(r.course||r.recipe_type)===key&&!ids.has(Number(r.id))&&dietOK(r,op.dietary)).sort((a,b)=>scoreRecipe(b,prompt,'')-scoreRecipe(a,prompt,'')||String(a.name).localeCompare(String(b.name))).slice(0,qty);if(picks.length<qty)throw new Error('Not enough '+op.dietary+' '+section.course.toLowerCase()+' recipes in your CC collection.');section.dishes=picks.map(toDish);}
   messages.push('Updated dietary preference to '+op.dietary+'.');continue;
  }
  if(action==='reorder'){
   const section=getSection(course);if(!section||!op.target)throw new Error('Please identify the dish and course to reorder.');
   const i=section.dishes.findIndex(d=>d.name.toLowerCase()===op.target.toLowerCase());if(i<0)throw new Error('Could not find '+op.target+' in '+course+'.');
   const [dish]=section.dishes.splice(i,1);section.dishes.splice(Math.min(section.dishes.length,Number(op.position)||0),0,dish);continue;
  }
 }
 const allCuisines=new Set(revised.sections.flatMap(s=>(s.dishes||[]).map(d=>clean(d.cuisine).toLowerCase()).filter(Boolean)));
 if(allCuisines.size>1)revised.cuisine='mixed';else if(allCuisines.size===1)revised.cuisine=[...allCuisines][0];
 revised.notes=messages.join(' ')||'Menu updated from your Cooking Confidential collection.';
 return revised;
}

async function generate(isRevision){
 const prompt=clean(dialog.querySelector(isRevision?'#ccAiMenuFollowup':'#ccAiMenuPrompt').value);
 if(!prompt)return dialog.querySelector(isRevision?'#ccAiMenuFollowup':'#ccAiMenuPrompt').focus();
 if(!isRevision){state.history=[];state.menu=null;state.prompt=prompt}
 state.history.push({role:'user',content:prompt});
 setBusy(true,isRevision?'Updating your menu from your collection…':'Selecting recipes from your CC collection…');
 try{
  if(!recipes.length)await loadRecipes();
  const result=isRevision?await refineMenu(prompt):await buildMenu(prompt);
  state.menu=result;state.history.push({role:'assistant',content:JSON.stringify(result)});
  renderMenu();dialog.querySelector('#ccAiMenuFollowup').value='';
  dialog.querySelector('#ccAiMenuChat').innerHTML=state.history.filter(x=>x.role==='user').map(x=>'<div class="cc-ai-menu-chat-row user"><strong>You:</strong> '+esc(x.content)+'</div>').join('');
  setBusy(false,'Menu ready to review.');
 }catch(error){state.history.pop();setBusy(false,error.message||'Could not build menu.')}
}
function mergeMenuBlocks(existingBlocks, additions){
 const order={breakfast:5,brunch:6,starter:10,soup:20,salad:30,main:40,side:50,bread:60,snack:70,dessert:90};
 const headingKey=block=>{
  const node=document.createElement('div');node.innerHTML=String(block?.html||'');
  const text=(node.textContent||'').replace(/\\s+/g,' ').trim().toLowerCase();
  if(!text||node.querySelector('a'))return null;
  const aliases={starter:['starter','starters','appetizer','appetisers','appetizers'],main:['main','mains','main course','main courses','entree','entrée'],dessert:['dessert','desserts','sweet','sweets','pudding'],soup:['soup','soups'],salad:['salad','salads'],side:['side','sides','accompaniment'],bread:['bread'],snack:['snack','snacks'],breakfast:['breakfast'],brunch:['brunch']};
  return Object.entries(aliases).find(([key,values])=>key===normCourse(text)||values.includes(text))?.[0]||null;
 };
 // Repair earlier literal appends: collapse repeated course headings into one section,
 // retaining every content block and sorting the sections into standard menu order.
 const preamble=[],sections=new Map();let active=null;
 for(const block of (Array.isArray(existingBlocks)?existingBlocks:[])){
  const key=headingKey(block);
  if(key){if(!sections.has(key))sections.set(key,[]);active=key;continue;}
  if(active)sections.get(active).push(block);else preamble.push(block);
 }
 const blocks=[...preamble];
 for(const [key,items] of [...sections.entries()].sort((a,b)=>(order[a[0]]??80)-(order[b[0]]??80))){
  blocks.push({type:'line',html:'<h3>'+esc(courseLabel(key))+'</h3>'},...items);
 }
 const headingAt=index=>{
  const html=String(blocks[index]?.html||'');
  const node=document.createElement('div');node.innerHTML=html;
  // Existing manual headings are often bold/strong paragraphs rather than H-tags.
  // Treat a block as a course heading only when its entire visible text is an exact course label.
  const text=(node.textContent||'').replace(/\\s+/g,' ').trim().toLowerCase();
  if(!text||node.querySelector('a'))return null;
  const key=normCourse(text);
  const aliases={starter:['starter','starters','appetizer','appetisers','appetizers'],main:['main','mains','main course','main courses','entree','entrée'],dessert:['dessert','desserts','sweet','sweets','pudding'],soup:['soup','soups'],salad:['salad','salads'],side:['side','sides','accompaniment'],bread:['bread'],snack:['snack','snacks'],breakfast:['breakfast'],brunch:['brunch']};
  return Object.entries(aliases).find(([k,values])=>k===key||values.includes(text))?.[0]||null;
 };
 const rank=key=>order[key]??80;
 for(const addition of [...additions].sort((a,b)=>rank(normCourse(a.course))-rank(normCourse(b.course)))){
  const key=normCourse(addition.course);
  let start=-1;
  for(let i=0;i<blocks.length;i++)if(headingAt(i)===key){start=i;break;}
  if(start>=0){
   let end=blocks.length;
   for(let i=start+1;i<blocks.length;i++){if(headingAt(i)){end=i;break;}}
   // Insert before the next course heading, keeping all existing content in this course together.
   blocks.splice(end,0,...addition.blocks);
  }else{
   let insertAt=blocks.length;
   for(let i=0;i<blocks.length;i++){
    const existing=headingAt(i);
    if(existing&&rank(existing)>rank(key)){insertAt=i;break;}
   }
   blocks.splice(insertAt,0,{type:'line',html:'<h3>'+esc(courseLabel(key))+'</h3>'},...addition.blocks);
  }
 }
 return {version:1,blocks};
}

async function saveMenu(){
 if(!state.menu)return;
 const name=state.baseMenu?.name||clean(dialog.querySelector('#ccAiMenuName').value)||clean(state.menu.name)||'New menu';
 const date=state.baseMenu?.menu_date||dialog.querySelector('#ccAiMenuDate').value||null;
 const guests=Number(state.baseMenu?.guest_count)||Number(dialog.querySelector('#ccAiMenuGuests').value)||null;
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return window.ccShowError?.('Please sign in again.','Sign-in required');
 setBusy(true,state.baseMenu?'Appending recipes to your existing menu…':'Saving menu…');
 try{
  const additions=[],menuRows=[];let order=0;
  const baseIds=new Set((state.baseMenu?.recipeIds||[]).map(Number));
  for(const section of state.menu.sections){
   const dishes=(section.dishes||[]).filter(d=>!baseIds.has(Number(d.recipe_id)));
   if(!dishes.length)continue;
   const dishBlocks=[];
   for(const dish of dishes){
    const recipeId=Number(dish.recipe_id);
    const recipe=recipes.find(r=>Number(r.id)===recipeId);
    if(!recipeId||!recipe)throw new Error('A menu dish is not linked to a recipe in your CC collection: '+clean(dish.name));
    const cuisine=clean(dish.cuisine||recipe.cuisine||recipe.country||recipe.region);
    const tags=tagList(recipe);
    const meta=[...(cuisine?[cuisine]:[]),...tags].map(v=>'<span style="display:inline-block;background:#f2eee7;color:#655b50;border-radius:20px;padding:3px 8px;font:10px Arial,sans-serif;letter-spacing:.35px;text-transform:uppercase;margin:5px 5px 0 0">'+esc(v)+'</span>').join('');
    const description=plainText(recipe.description||dish.description);
    const html='<p style="display:block;margin:0;line-height:1.5"><a href="#recipe-'+recipeId+'" data-recipe-id="'+recipeId+'" style="color:#29231e;font:600 16px Georgia,serif;text-decoration:none">'+esc(dish.name)+'</a>'+(meta?'<span style="display:block;margin-top:5px">'+meta+'</span>':'')+(description?'<span style="display:block;margin:7px 0 0;color:#6d655d;font:13px/1.45 Arial,sans-serif">'+esc(description)+'</span>':'')+'</p>';
    dishBlocks.push({type:'line',html});
    menuRows.push({recipe_id:recipeId,section:section.course,sort_order:order++,custom_label:null});
   }
   additions.push({course:section.course,blocks:dishBlocks});
  }
  if(!menuRows.length)throw new Error('There are no new recipes to append. Please build at least one additional dish.');
  if(state.baseMenu?.id){
   const menuId=Number(state.baseMenu.id);
   const current=state.baseMenu.document||{version:1,blocks:[]};
   const combined=mergeMenuBlocks(current.blocks,additions);
   const latest=await supabase.from('cc_menu_items').select('sort_order').eq('menu_id',menuId).order('sort_order',{ascending:false}).limit(1);
   if(latest.error)throw new Error('Could not check existing menu order: '+latest.error.message);
   const nextOrder=Number(latest.data?.[0]?.sort_order??-1)+1;
   const links=await supabase.from('cc_menu_items').insert(menuRows.map((r,i)=>({...r,menu_id:menuId,sort_order:nextOrder+i})));
   if(links.error)throw new Error('Could not append recipe links: '+links.error.message);
   const updated=await supabase.from('cc_menus').update({name,menu_date:date,guest_count:guests,occasion:state.baseMenu.occasion||null,document:combined,content:JSON.stringify(combined)}).eq('id',menuId);
   if(updated.error){
    await supabase.from('cc_menu_items').delete().eq('menu_id',menuId).gte('sort_order',nextOrder);
    throw new Error('Recipe links were added but the menu document could not be updated: '+updated.error.message);
   }
   await window.ccReloadMenus?.();dialog.close();
   window.ccMenuEditor?.showMenu?.({id:menuId,name,menu_date:date,occasion:state.baseMenu.occasion||null,guest_count:guests,document:combined,content:JSON.stringify(combined)});
  }else{
   const documentData=mergeMenuBlocks([],additions);
   const menuPayload={name,menu_date:date,guest_count:guests,occasion:clean(state.menu.occasion)||null,notes:clean(state.menu.notes)||null,content:JSON.stringify(documentData),document:documentData,visibility:'private',created_by:user.id,status:'published',menu_type:'recipe'};
   const created=await supabase.from('cc_menus').insert(menuPayload).select('id').single();
   if(created.error)throw new Error('Could not save menu: '+created.error.message);
   const menuId=Number(created.data.id);
   const links=await supabase.from('cc_menu_items').insert(menuRows.map(r=>({...r,menu_id:menuId})));
   if(links.error){await supabase.from('cc_menus').delete().eq('id',menuId);throw new Error('Menu was created but its recipe links could not be saved: '+links.error.message)}
   await window.ccReloadMenus?.();dialog.close();
   window.ccMenuEditor?.showMenu?.({id:menuId,name,menu_date:date,occasion:state.menu.occasion||null,guest_count:guests,document:documentData,content:JSON.stringify(documentData)});
  }
 }catch(error){window.ccShowError?.(error.message||'Could not save menu.','Menu save failed')}
 finally{setBusy(false,'')}
}
window.ccOpenAiMenuBuilder=async(baseMenu=null)=>{state={prompt:'',menu:null,history:[],busy:false,baseMenu:baseMenu?JSON.parse(JSON.stringify(baseMenu)):null};try{await loadRecipes();renderDialog();if(state.baseMenu){dialog.querySelector('#ccAiMenuName').value=state.baseMenu.name||'';dialog.querySelector('#ccAiMenuDate').value=state.baseMenu.menu_date||'';dialog.querySelector('#ccAiMenuGuests').value=state.baseMenu.guest_count||'';dialog.querySelector('#ccAiMenuName').disabled=true;dialog.querySelector('#ccAiMenuDate').disabled=true;dialog.querySelector('#ccAiMenuGuests').disabled=true;}}catch(e){window.ccShowError?.(e.message,'Could not load recipe collection')}};
addStyles();
