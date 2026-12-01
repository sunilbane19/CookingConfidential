import { supabase } from './supabase-client.js?v=1.0.1';

const card=document.querySelector('#ccBackupRestoreCard');
const progress=document.querySelector('#ccBackupProgress');
const downloadButton=document.querySelector('#ccDownloadBackup');
const fileInput=document.querySelector('#ccBackupFile');
const fileInfo=document.querySelector('#ccBackupFileInfo');
const ack=document.querySelector('#ccRestoreAck');
const restoreButton=document.querySelector('#ccRestoreBackup');
const singleFileInput=document.querySelector('#ccSingleRecipeFile');
const singleImportButton=document.querySelector('#ccImportSingleRecipe');
const singleRecipeInfo=document.querySelector('#ccSingleRecipeInfo');
const baseUrl=location.href.replace(/admin\.html(?:\?.*)?$/,'');
const bucket='cooking-confidential';
const format='cooking-confidential-backup';
const schemaVersion=1;
const tables={
  recipes:'cc_recipes',
  recipe_sources:'cc_recipe_sources',
  menus:'cc_menus',
  menu_items:'cc_menu_items',
  imports:'cc_imports',
  import_items:'cc_import_items'
};
let selectedRestore=null;
let safetyBackupReady=false;
let JSZip=null;
const loadJSZip=async()=>{
  if(JSZip)return JSZip;
  let lastError;
  for(const url of ['https://esm.sh/jszip@3.10.1','https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm']){
    try{
      const module=await import(url);
      JSZip=module.default||module.JSZip||module;
      if(typeof JSZip.loadAsync!=='function')throw new Error('ZIP library loaded without loadAsync');
      return JSZip;
    }catch(error){lastError=error}
  }
  throw new Error('Could not load the ZIP library. Check your internet connection or browser content blocker. '+(lastError?.message||''));
};

const setStatus=(message,type='')=>{
  progress.textContent=message;
  progress.className='cc-backup-progress'+(type?' '+type:'');
  progress.style.display='block';
  progress.style.minHeight='22px';
  progress.style.padding='8px 10px';
  progress.style.marginTop='8px';
  progress.style.borderRadius='8px';
  progress.style.background='rgba(255,255,255,.75)';
  progress.style.whiteSpace='normal';
};
const bytesLabel=n=>{
  if(n<1024)return n+' B';
  if(n<1024*1024)return (n/1024).toFixed(1)+' KB';
  return (n/1024/1024).toFixed(1)+' MB';
};
const timestamp=()=>{
  const d=new Date();
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')+'_'+
    [String(d.getHours()).padStart(2,'0'),String(d.getMinutes()).padStart(2,'0'),String(d.getSeconds()).padStart(2,'0')].join('-');
};
const htmlToPlain=value=>{
  if(value==null)return '';
  if(typeof value!=='string')return String(value);
  const doc=new DOMParser().parseFromString(value.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<\/(p|div|li|h[1-6])>/gi,'\n'),'text/html');
  return (doc.body.textContent||'').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
};
const recipeSlug=(name,id)=>String(name||'Recipe').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||('recipe-'+id);
const recipeJson=(recipe)=>({format:'cooking-confidential-recipe',schema_version:1,recipe});
const recipeText=value=>{
  if(value==null)return '';
  if(typeof value==='string')return htmlToPlain(value);
  if(typeof value==='object'){
    if(typeof value.html==='string')return htmlToPlain(value.html);
    return Object.entries(value).map(([k,v])=>k+': '+(typeof v==='string'?htmlToPlain(v):JSON.stringify(v))).join('\n');
  }
  return String(value);
};
const makeRecipeDocx=async recipes=>{
  const {Document,Packer,Paragraph,TextRun,HeadingLevel}=await import('https://esm.sh/docx@9.5.1');
  const children=[
    new Paragraph({text:'Cooking Confidential',heading:HeadingLevel.TITLE}),
    new Paragraph({text:'Recipe Collection',heading:HeadingLevel.HEADING_1}),
    new Paragraph({text:'Exported '+new Date().toLocaleString()})
  ];
  recipes.forEach((recipe,index)=>{
    if(index)children.push(new Paragraph({text:'',pageBreakBefore:true}));
    children.push(new Paragraph({text:recipe.name||('Recipe '+recipe.id),heading:HeadingLevel.HEADING_1}));
    const description=htmlToPlain(recipe.description);
    if(description)children.push(new Paragraph({children:[new TextRun({text:description})]}));
    children.push(new Paragraph({text:'Ingredients',heading:HeadingLevel.HEADING_2}));
    const ingredients=recipeText(recipe.ingredients);
    (ingredients?ingredients.split(/\r?\n/):['']).forEach(line=>children.push(new Paragraph({text:line.trim()})));
    children.push(new Paragraph({text:'Method',heading:HeadingLevel.HEADING_2}));
    const method=htmlToPlain(recipe.method);
    (method?method.split(/\r?\n/):['']).forEach(line=>children.push(new Paragraph({text:line.trim()})));
    if(recipe.personal_notes){
      children.push(new Paragraph({text:'Notes',heading:HeadingLevel.HEADING_2}));
      htmlToPlain(recipe.personal_notes).split(/\r?\n/).forEach(line=>children.push(new Paragraph({text:line.trim()})));
    }
    const meta=[recipe.cuisine,recipe.course,recipe.servings].filter(Boolean).join(' · ');
    if(meta)children.push(new Paragraph({text:meta,style:'Caption'}));
  });
  const doc=new Document({sections:[{properties:{},children}]});
  return Packer.toBlob(doc);
};
const downloadBlob=(blob,name)=>{
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
};
const fetchAll=async table=>{
  const rows=[];let from=0;
  while(true){
    const{data,error}=await supabase.from(table).select('*').order('id').range(from,from+999);
    if(error)throw new Error('Could not read '+table+': '+error.message);
    rows.push(...(data||[]));
    if(!data||data.length<1000)break;
    from+=data.length;
  }
  return rows;
};
const listObjects=async(prefix='')=>{
  const result=[];let offset=0;
  while(true){
    const{data,error}=await supabase.storage.from(bucket).list(prefix,{limit:1000,offset,sortBy:{column:'name',order:'asc'}});
    if(error)throw new Error('Could not list storage folder '+(prefix||'/')+': '+error.message);
    const items=data||[];
    for(const item of items){
      const path=prefix?prefix+'/'+item.name:item.name;
      if(item.id==null&&item.metadata==null){
        result.push(...await listObjects(path));
      }else{
        result.push({path,contentType:item.metadata?.mimetype||item.metadata?.contentType||'application/octet-stream',size:Number(item.metadata?.size||0)});
      }
    }
    if(items.length<1000)break;
    offset+=items.length;
  }
  return result;
};
const createBackup=async()=>{
  downloadButton.disabled=true;
  let docxWarning='';
  try{
    setStatus('Starting backup… loading ZIP library.');
    await loadJSZip();
    setStatus('Reading Cooking Confidential data…');
    const data={};
    for(const[key,table]of Object.entries(tables)){
      data[key]=await fetchAll(table);
      setStatus('Reading data… '+table+' ('+data[key].length+' rows)');
    }
    const assets=await listObjects();
    const zip=new JSZip();
    const manifest={
      format,schema_version:schemaVersion,app:'Cooking Confidential',
      created_at:new Date().toISOString(),storage_bucket:bucket,
      includes:['recipes (individual JSON files)','complete recipe collection (Word DOCX)','database restore file','recipe_sources','menus','menu_items','imports','import_items','private storage objects'],
      counts:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.length])),
      assets
    };
    zip.file('manifest.json',JSON.stringify(manifest,null,2));
    zip.file('database.json',JSON.stringify({format,schema_version:schemaVersion,data},null,2));
    const recipeFolder=zip.folder('recipes');
    data.recipes.forEach(recipe=>{
      const fileName=String(recipe.id).padStart(5,'0')+'-'+recipeSlug(recipe.name,recipe.id)+'.json';
      recipeFolder.file(fileName,JSON.stringify(recipeJson(recipe),null,2));
    });
    try{
      const collectionDocx=await makeRecipeDocx(data.recipes);
      zip.file('Cooking_Confidential_Recipe_Collection.docx',collectionDocx);
      setStatus('Added '+data.recipes.length+' individual recipe files and the Word collection.');
    }catch(docxError){
      docxWarning=docxError.message;
      manifest.docx_export_warning='Word collection could not be generated: '+docxWarning;
      zip.file('manifest.json',JSON.stringify(manifest,null,2));
      setStatus('Word export unavailable; continuing with individual recipe files and full backup. '+docxError.message);
    }
    let completed=0;
    for(let i=0;i<assets.length;i+=4){
      const batch=assets.slice(i,i+4);
      await Promise.all(batch.map(async asset=>{
        const{data:blob,error}=await supabase.storage.from(bucket).download(asset.path);
        if(error||!blob)throw new Error('Could not download storage file '+asset.path+': '+(error?.message||'No file returned'));
        zip.file('storage/'+bucket+'/'+asset.path,blob);
      }));
      completed+=batch.length;
      setStatus('Backing up uploaded files… '+completed+' / '+assets.length);
    }
    const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:3}},meta=>{
      setStatus('Creating backup ZIP… '+Math.round(meta.percent)+'%');
    });
    const name='Cooking_Confidential_Backup_'+timestamp()+'.zip';
    downloadBlob(blob,name);
    setStatus('Backup ready: '+name+' ('+bytesLabel(blob.size)+'). Keep this file in a safe place.'+(docxWarning?' Word document was not included: '+docxWarning:''),'success');
    return{name,blob,manifest};
  }finally{
    downloadButton.disabled=false;
  }
};
const isValidPayload=payload=>{
  if(!payload||payload.format!==format||payload.schema_version!==schemaVersion||!payload.data)return false;
  return Object.keys(tables).every(key=>Array.isArray(payload.data[key]));
};
const inspectBackup=async file=>{
  if(!file)throw new Error('Choose a backup ZIP file first.');
  await loadJSZip();
  const zip=await JSZip.loadAsync(file);
  const manifestFile=zip.file('manifest.json');
  const databaseFile=zip.file('database.json');
  if(!manifestFile||!databaseFile)throw new Error('This ZIP does not contain a Cooking Confidential backup.');
  const manifest=JSON.parse(await manifestFile.async('string'));
  const database=JSON.parse(await databaseFile.async('string'));
  if(manifest.format!==format||manifest.schema_version!==schemaVersion||manifest.storage_bucket!==bucket||!isValidPayload(database)){
    throw new Error('Backup format, version, or required data sections are not supported.');
  }
  if(!Array.isArray(manifest.assets))throw new Error('Backup asset manifest is missing.');
  for(const asset of manifest.assets){
    if(typeof asset.path!=='string'||!asset.path||asset.path.split('/').some(part=>part==='..'||part==='')){
      throw new Error('Backup contains an invalid storage path.');
    }
    if(!zip.file('storage/'+bucket+'/'+asset.path))throw new Error('Backup is missing storage file: '+asset.path);
  }
  return{zip,manifest,database};
};
const refreshRestoreButton=()=>{
  restoreButton.disabled=!selectedRestore||!ack.checked;
};
fileInput.addEventListener('change',async()=>{
  ack.checked=false;
  selectedRestore=null;safetyBackupReady=false;restoreButton.textContent='Create safety backup & prepare restore';refreshRestoreButton();
  const file=fileInput.files?.[0];if(!file){fileInfo.textContent='Choose a Cooking Confidential backup ZIP to inspect it.';return}
  restoreButton.disabled=true;fileInfo.textContent='Checking backup file…';
  try{
    const parsed=await inspectBackup(file);selectedRestore=parsed;
    const counts=parsed.manifest.counts||{};
    fileInfo.textContent='Backup date: '+(parsed.manifest.created_at||'unknown')+' · '+bytesLabel(file.size)+' · '+
      (counts.recipes??'?')+' recipes · '+(counts.menus??'?')+' menus · '+parsed.manifest.assets.length+' stored files. Restore replaces the current CC library and import queue.';
    refreshRestoreButton();
  }catch(error){fileInfo.textContent='Could not use this backup: '+error.message;setStatus(error.message,'error')}
});
ack.addEventListener('change',refreshRestoreButton);
let selectedSingleRecipe=null;
singleFileInput?.addEventListener('change',async()=>{
  selectedSingleRecipe=null;singleImportButton.disabled=true;
  const file=singleFileInput.files?.[0];if(!file){singleRecipeInfo.textContent='Choose an individual recipe JSON file from a Cooking Confidential backup.';return}
  try{
    const parsed=JSON.parse(await file.text());
    if(parsed?.format!=='cooking-confidential-recipe'||parsed?.schema_version!==1||!parsed.recipe||typeof parsed.recipe.name!=='string'||!parsed.recipe.name.trim())throw new Error('This is not a supported individual Cooking Confidential recipe file.');
    selectedSingleRecipe=parsed.recipe;
    singleRecipeInfo.textContent='Ready to import: '+parsed.recipe.name;
    singleImportButton.disabled=false;
  }catch(error){singleRecipeInfo.textContent='Could not read recipe: '+error.message}
});
singleImportButton?.addEventListener('click',async()=>{
  if(!selectedSingleRecipe)return;
  singleImportButton.disabled=true;
  try{
    const{data:{session},error:sessionError}=await supabase.auth.getSession();
    if(sessionError||!session)throw new Error('Please sign in again before importing.');
    const recipe=selectedSingleRecipe;
    const{data:duplicate,error:lookupError}=await supabase.from('cc_recipes').select('id').ilike('name',recipe.name).limit(1);
    if(lookupError)throw lookupError;
    if(duplicate?.length&&!confirm('A recipe named "'+recipe.name+'" already exists. Import another copy anyway?')){singleImportButton.disabled=false;return}
    const allowed=['name','description','cuisine','country','region','course','ingredients','method','preparation_time_minutes','cooking_time_minutes','servings','difficulty','occasion','dietary_tags','rating','personal_notes','source_type','source_url','source_title','is_favourite','recipe_type','image_url','diet','free_from','lifestyle'];
    const row={};
    allowed.forEach(key=>{if(Object.prototype.hasOwnProperty.call(recipe,key))row[key]=recipe[key]});
    row.created_by=session.user.id;
    row.visibility='private';
    row.original_file_path=null;row.original_file_name=null;row.original_mime_type=null;
    const{data:inserted,error}=await supabase.from('cc_recipes').insert(row).select('id,name').single();
    if(error)throw error;
    singleRecipeInfo.textContent='Imported "'+inserted.name+'" as a new private recipe (ID '+inserted.id+').';
    setStatus('Individual recipe imported successfully.','success');
    selectedSingleRecipe=null;singleFileInput.value='';
  }catch(error){singleRecipeInfo.textContent='Import failed: '+error.message;singleImportButton.disabled=false}
});
downloadButton.addEventListener('click',async event=>{
  event.preventDefault();
  if(downloadButton.dataset.running==='true')return;
  downloadButton.dataset.running='true';
  downloadButton.disabled=true;
  setStatus('Backup requested. Starting…');
  try{await createBackup()}catch(error){setStatus('Backup failed: '+(error?.message||String(error)),'error')}
  finally{downloadButton.dataset.running='false';downloadButton.disabled=false}
});
window.addEventListener('error',event=>{
  if(event.filename&&event.filename.includes('cc-backup.js'))setStatus('Backup module error: '+event.message,'error');
});
window.addEventListener('unhandledrejection',event=>{
  const reason=event.reason;
  setStatus('Backup module error: '+(reason?.message||String(reason)),'error');
});
setStatus('Backup and restore tools loaded. Click Download backup to create a ZIP.');
restoreButton.addEventListener('click',async()=>{
  if(!selectedRestore||!ack.checked)return;
  if(!safetyBackupReady){
    restoreButton.disabled=true;
    try{
      await createBackup();
      safetyBackupReady=true;
      restoreButton.textContent='Apply full restore';
      fileInfo.textContent+=' Safety backup download has started. Check that it is saved, then click Apply full restore.';
      setStatus('Safety backup downloaded. Restore is prepared but has not been applied.','success');
      restoreButton.disabled=false;
    }catch(error){setStatus('Safety backup failed; restore was not started. '+error.message,'error');restoreButton.disabled=false}
    return;
  }
  const confirmFn=window.ccConfirm;
  const ok=confirmFn?await confirmFn('This will replace the current Cooking Confidential recipes, menus and import queue with the selected backup. The safety backup has been downloaded. Continue?', 'Restore Cooking Confidential backup',{confirmLabel:'Restore backup',danger:true}):confirm('Replace the current Cooking Confidential library with this backup?');
  if(!ok)return;
  restoreButton.disabled=true;
  try{
    const{zip,manifest,database}=selectedRestore;
    const assets=manifest.assets;
    const current=await listObjects();
    let uploaded=0;
    for(let i=0;i<assets.length;i+=3){
      const batch=assets.slice(i,i+3);
      await Promise.all(batch.map(async asset=>{
        const entry=zip.file('storage/'+bucket+'/'+asset.path);
        const blob=await entry.async('blob');
        const{error}=await supabase.storage.from(bucket).upload(asset.path,blob,{upsert:true,contentType:asset.contentType||blob.type||'application/octet-stream',cacheControl:'3600'});
        if(error)throw new Error('Could not restore file '+asset.path+': '+error.message);
      }));
      uploaded+=batch.length;
      setStatus('Restoring uploaded files… '+uploaded+' / '+assets.length);
    }
    setStatus('Restoring recipe and menu data…');
    const{data:restoreResult,error}=await supabase.rpc('cc_restore_backup',{p_payload:database});
    if(error)throw new Error('Database restore failed: '+error.message);
    const backedPaths=new Set(assets.map(x=>x.path));
    const extras=current.filter(x=>!backedPaths.has(x.path)).map(x=>x.path);
    let cleanupWarning='';
    for(let i=0;i<extras.length;i+=100){
      const{error:removeError}=await supabase.storage.from(bucket).remove(extras.slice(i,i+100));
      if(removeError){cleanupWarning=' Data restored, but some files not present in the backup could not be removed: '+removeError.message;break}
    }
    const counts=restoreResult?.restored||{};
    setStatus('Restore complete. '+(counts.recipes??'?')+' recipes and '+(counts.menus??'?')+' menus restored.'+cleanupWarning,'success');
    window.ccShowMessage?.('Cooking Confidential backup restored.','Restore complete','success');
    setTimeout(()=>{location.href=baseUrl},1800);
  }catch(error){
    setStatus('Restore did not complete: '+error.message+' Your downloaded safety backup can be used to recover the previous CC data.','error');
    restoreButton.disabled=false;
  }
});

(async()=>{
  try{
    const{data:{session}}=await supabase.auth.getSession();
    if(!session){card.hidden=true;return}
    const{data:member,error}=await supabase.from('cc_members').select('role,active').eq('auth_user_id',session.user.id).maybeSingle();
    if(error||!member||member.role!=='owner'||!member.active){card.hidden=true;return}
  }catch{card.hidden=true}
})();
