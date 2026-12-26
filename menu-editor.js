import { supabase } from './supabase-client.js?v=1.0.0';
import * as mammoth from 'https://esm.sh/mammoth@1.6.0';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatMenuDate=v=>{
 const s=String(v??'').trim();
 let m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
 if(m)return m[3]+'-'+m[2]+'-'+m[1];
 m=/^(\d{2})[\/-](\d{2})[\/-](\d{4})$/.exec(s);
 return m?m[1]+'-'+m[2]+'-'+m[3]:s;
};
const parseMenuDate=v=>{
 const s=String(v??'').trim();
 if(!s)return null;
 let m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
 let y,d,mo;
 if(m){y=Number(m[1]);mo=Number(m[2]);d=Number(m[3]);}
 else{m=/^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(s);if(!m)return null;d=Number(m[1]);mo=Number(m[2]);y=Number(m[3]);}
 const dt=new Date(Date.UTC(y,mo-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null;
 return y.toString().padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');
};
const cleanHtml=(html='')=>{
  const doc=new DOMParser().parseFromString('<div>'+String(html||'')+'</div>','text/html');
  const allowed=new Set(['DIV','P','BR','B','STRONG','I','EM','U','SPAN','A','UL','OL','LI','FONT','H1','H2','H3','H4','H5','H6','TABLE','THEAD','TBODY','TFOOT','TR','TD','TH']);
  const walk=n=>{
    if(n.nodeType===Node.TEXT_NODE)return document.createTextNode(n.nodeValue||'');
    if(n.nodeType!==Node.ELEMENT_NODE)return document.createTextNode('');
    if(!allowed.has(n.tagName)){const f=document.createDocumentFragment();[...n.childNodes].forEach(x=>f.appendChild(walk(x)));return f}
    const el=document.createElement(n.tagName.toLowerCase());
    if(n.tagName==='A'&&n.getAttribute('href')){el.setAttribute('href',n.getAttribute('href'));el.setAttribute('target','_blank');el.setAttribute('rel','noopener noreferrer');if(n.dataset.recipeId)el.dataset.recipeId=n.dataset.recipeId}
    /* Preserve only the presentation classes used by enriched recipe rows. cleanHtml otherwise strips these classes and collapses the metadata back into inline text. */
    const safeClasses=new Set(['cc-menu-recipe-line','cc-menu-recipe-meta','cc-menu-recipe-description']);
    const keptClasses=String(n.getAttribute('class')||'').split(/\\s+/).filter(x=>safeClasses.has(x));
    if(keptClasses.length)el.setAttribute('class',keptClasses.join(' '));
    if(n.getAttribute('style')){const s=n.getAttribute('style').replace(/position|behavior|content|url\s*\(/gi,'');el.setAttribute('style',s)}
    if(n.tagName==='FONT'){if(n.getAttribute('face'))el.style.fontFamily=n.getAttribute('face');if(n.getAttribute('size')){const map={1:'12px',2:'14px',3:'16px',4:'18px',5:'22px',6:'26px',7:'30px'};el.style.fontSize=map[n.getAttribute('size')]||'16px'}}
    [...n.childNodes].forEach(x=>el.appendChild(walk(x)));return el
  };
  const out=document.createElement('div');[...(doc.body.firstElementChild?.childNodes||[])].forEach(x=>out.appendChild(walk(x)));return out.innerHTML
};
const textToBlocks=text=>String(text||'').replace(/\r/g,'').split('\n').map(x=>x.trim()).filter((x,i,a)=>x||i===0).map(x=>({type:'line',html:esc(x)}));
const htmlToBlocks=html=>{
  const doc=new DOMParser().parseFromString(String(html||''),'text/html');
  const nodes=[...doc.body.children];
  if(!nodes.length)return textToBlocks(doc.body.textContent||'');
  return nodes.map((el,i)=>({type:'line',html:cleanHtml(el.outerHTML)})).filter((b,i)=>b.html||i===0);
};
const docFromMenu=m=>{
  if(Array.isArray(m?.document?.blocks))return m.document;
  if(m?.content){try{const j=JSON.parse(m.content);if(Array.isArray(j?.blocks))return j}catch{}}
  return {version:1,blocks:[]}
};
const normalizeBlocks=blocks=>blocks.map(b=>({...b,html:cleanHtml(b.html||'')}));
const recipeCache=new Map();

function styles(){
 /* menu editor UI refresh 1.9.26: clearer editable lines and selection guidance */
 if(document.querySelector('#ccMenuEditorStyles'))return;
 const s=document.createElement('style');s.id='ccMenuEditorStyles';s.textContent=`
 #ccMenuEditorDialog{max-width:min(1120px,96vw);width:100%;max-height:94vh}
 #ccMenuEditorDialog .dialog-card{max-height:90vh;overflow:auto;padding:30px 36px}
 .cc-menu-toolbar{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line);padding:10px 0 12px;margin-bottom:14px}
 .cc-menu-toolrow{display:flex;flex-wrap:nowrap;gap:5px;align-items:center;overflow-x:auto;overflow-y:hidden;padding-bottom:7px;scrollbar-width:thin;position:relative}.cc-menu-toolrow-wrap{position:relative}.cc-menu-toolrow-wrap::after{content:"↔ swipe";position:absolute;right:5px;bottom:0;background:linear-gradient(90deg,transparent,var(--card) 28%);padding-left:18px;font:600 10px Arial;color:var(--muted);pointer-events:none}
 .cc-menu-toolrow button,.cc-menu-toolrow select,.cc-menu-toolrow input{min-height:36px;flex:0 0 auto;border:1px solid var(--line);border-radius:8px;background:#fff;padding:6px 9px;font:13px Arial;color:var(--ink)}
 .cc-menu-toolrow button{cursor:pointer;font-weight:600}.cc-menu-align{min-width:42px}.cc-menu-align.active{background:var(--accent);color:#fff;border-color:var(--accent)}
 .cc-menu-toolrow .cc-tool-primary{background:var(--paper)}
 .cc-menu-document{background:#fff;border:1px solid var(--line);border-radius:14px;padding:24px;min-height:520px;box-shadow:0 4px 18px rgba(40,30,20,.05)}
 .cc-menu-document .cc-menu-block[contenteditable="true"]{position:relative;min-height:38px;padding:9px 118px 9px 10px;margin:5px 0;border:1px dashed #d5c6b8;border-radius:7px;outline:none;line-height:1.45;font-family:Georgia,"Times New Roman",serif;transition:border-color .12s,background .12s}
 .cc-menu-block:focus{border:1px solid var(--accent);background:#fffdf9;box-shadow:inset 0 0 0 1px rgba(155,63,47,.12)} .cc-menu-block:hover{border-color:#b79b88;background:#fffdf9} .cc-menu-document .cc-menu-block[contenteditable="true"]:has(> br:first-child){min-height:46px} .cc-menu-block h1,.cc-menu-block h2,.cc-menu-block h3,.cc-menu-block h4,.cc-menu-block h5,.cc-menu-block h6{margin:0 0 8px}.cc-menu-block table{border-collapse:collapse;width:100%;margin:6px 0;table-layout:auto}.cc-menu-block th,.cc-menu-block td{border:1px solid var(--line);padding:5px 7px;vertical-align:top;text-align:inherit}
 .cc-menu-block.cc-divider{border-top:1px solid var(--line);height:1px;min-height:1px;padding:0;margin:16px 4px}
 .cc-menu-block .cc-block-controls{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:flex;gap:4px;opacity:.9;z-index:4;align-items:center;white-space:nowrap;background:rgba(255,255,255,.94);padding:2px;border-radius:7px;border:1px solid var(--line)}
 .cc-menu-block.cc-menu-empty .cc-block-controls{top:calc(50% - 10px)}
 .cc-menu-block.cc-menu-empty::before{content:'Click here to type a menu line';display:block;color:#8b8177;font:italic 14px Arial,sans-serif;pointer-events:none;padding:3px 0 5px;border:1px dashed #d5c6b8;border-radius:5px;margin:-2px 0 0;padding-left:8px;min-height:28px}
 .cc-menu-block.cc-menu-empty:focus-within::before{display:none} .cc-menu-document .cc-menu-block[contenteditable="true"]::selection,.cc-menu-document .cc-menu-block[contenteditable="true"] *::selection{background:#f1c9bd;color:#241b17} .cc-menu-editor-hint{font:12px/1.4 Arial,sans-serif;color:var(--muted);margin:0 0 8px;padding:8px 10px;border-left:3px solid var(--accent);background:#f8f3eb}
 .cc-menu-block:hover .cc-block-controls,.cc-menu-block:focus-within .cc-block-controls{opacity:1}
 .cc-block-controls button{border:1px solid #c9bdb0;background:#f8f3eb;color:#352b25;border-radius:5px;width:30px;height:30px;padding:0;font:600 14px Arial;cursor:pointer;box-shadow:0 1px 2px #0001}
 .cc-menu-meta{display:grid;grid-template-columns:2fr 1fr 1fr;gap:12px}
 .cc-menu-meta label{margin:8px 0}
 .cc-menu-meta input{display:block;width:100%;margin-top:6px;padding:10px;border:1px solid var(--line);border-radius:9px;background:#fff;font:14px Arial}\n #ccMenuDate{cursor:pointer;color-scheme:light} #ccMenuDate::-webkit-calendar-picker-indicator{cursor:pointer;opacity:.8}
 .cc-menu-original-note{padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:#f8f5ee;font:13px/1.4 Arial;color:var(--muted);margin:10px 0}
 .cc-menu-linkrow{margin-top:8px;display:flex;flex-wrap:nowrap;gap:7px;align-items:center;overflow-x:auto;overflow-y:hidden;padding-bottom:4px;scrollbar-width:thin;position:relative}.cc-menu-linkrow select{flex:0 0 390px}#ccMenuCuisineFilter{flex:0 0 180px!important}#ccMenuRecipeLink{flex:0 0 300px!important}.cc-menu-linkrow input{flex:0 0 310px}
 .cc-menu-linkrow select,.cc-menu-linkrow input{min-height:38px;width:auto;min-width:0;border:1px solid var(--line);border-radius:8px;background:#fff;padding:7px 10px;font:13px Arial;color:var(--ink)} .cc-menu-linkrow button{min-height:38px;border:1px solid var(--accent);border-radius:8px;background:var(--accent);color:#fff;padding:7px 13px;font:600 13px Arial;cursor:pointer;white-space:nowrap} .cc-menu-upload-list{display:grid;gap:10px;margin-top:14px}.cc-menu-upload-item{border:1px solid var(--line);border-radius:10px;padding:12px;background:#fff;display:flex;align-items:center;justify-content:space-between;gap:12px}.cc-menu-upload-item .meta{font:13px/1.4 Arial;color:var(--muted)}.cc-menu-upload-actions{display:flex;gap:7px;flex-wrap:wrap}.cc-menu-upload-actions button{min-height:36px;border:1px solid var(--line);border-radius:8px;background:var(--paper);padding:7px 12px;font:600 13px Arial;cursor:pointer}.cc-menu-upload-actions .primary-action{background:var(--accent);border-color:var(--accent);color:#fff}
 .cc-menu-actions-grid{display:flex;flex-wrap:nowrap;align-items:center;justify-content:center;gap:9px;margin:18px auto 0;max-width:100%;overflow-x:auto;overflow-y:hidden;padding:2px 0 6px;scrollbar-width:thin}.cc-menu-actions-grid button{white-space:nowrap;flex:1 1 0;min-width:112px;max-width:190px}
 /* Visual treatment shared by manually-authored and AI-added menu lines. */
 .cc-menu-document .cc-menu-block:has(> h3),.cc-menu-document .cc-menu-block:has(> h2){background:#f8f4ed;border:1px solid #e7ded2;border-radius:9px;text-align:center;padding:11px 118px 10px 10px;margin:13px 0 5px;min-height:0}
 .cc-menu-document .cc-menu-block:has(> h3) h3,.cc-menu-document .cc-menu-block:has(> h2) h2{font:700 12px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:var(--accent);margin:0}
 .cc-menu-document .cc-menu-block:has(a[data-recipe-id]){background:#fff;border:1px solid #eee7df;border-radius:9px;padding-top:12px;padding-bottom:12px}
 .cc-menu-document .cc-menu-block a[data-recipe-id]{color:var(--ink);font:600 16px Georgia,"Times New Roman",serif;text-decoration:none}
 .cc-menu-document .cc-menu-block a[data-recipe-id]:hover{text-decoration:underline;color:var(--accent)}
 .cc-menu-recipe-meta{display:inline-flex;gap:6px;flex-wrap:wrap;margin-left:10px;vertical-align:middle}
 .cc-menu-recipe-meta span{display:inline-block;background:#f2eee7;color:#655b50;border-radius:20px;padding:3px 7px;font:10px Arial,sans-serif;letter-spacing:.35px;text-transform:uppercase}
 .cc-menu-recipe-description{display:block;margin:6px 0 0;color:#6d655d;font:13px/1.45 Arial,sans-serif}
 /* Keep recipe name, metadata and description on distinct readable lines. */
 .cc-menu-document .cc-menu-block .cc-menu-recipe-line{display:block;margin:0;line-height:1.5}
 .cc-menu-document .cc-menu-block .cc-menu-recipe-line>a[data-recipe-id]{display:inline-block;color:#8f3e30;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;font-weight:700}
 .cc-menu-document .cc-menu-block .cc-menu-recipe-line>a[data-recipe-id]:hover{color:#63291f}
 .cc-menu-document .cc-menu-block .cc-menu-recipe-meta{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 0;vertical-align:baseline}
 .cc-menu-document .cc-menu-block .cc-menu-recipe-description{display:block;margin:7px 0 0;color:#6d655d;font:13px/1.5 Arial,sans-serif;max-width:100%}
 .cc-menu-view-body .cc-menu-recipe-line{display:block;margin:0 0 14px;line-height:1.5}
 .cc-menu-view-body .cc-menu-recipe-line>a[data-recipe-id]{display:inline-block;color:#8f3e30;text-decoration:underline;text-underline-offset:3px;font-weight:700}
 .cc-menu-view-body .cc-menu-recipe-meta{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 0}
 .cc-menu-view-body .cc-menu-recipe-description{display:block;margin:7px 0 0;color:#6d655d;font:13px/1.5 Arial,sans-serif}
 @media(max-width:760px){.cc-menu-actions-grid{justify-content:flex-start;gap:6px}.cc-menu-actions-grid button{flex:0 0 auto;min-width:94px;max-width:none;padding:9px 8px;font-size:11px}.cc-menu-document .cc-menu-block:has(> h3),.cc-menu-document .cc-menu-block:has(> h2){padding-right:96px}.cc-menu-document .cc-menu-block:has(a[data-recipe-id]){padding-right:96px}}
 #ccMenuConfirmDialog{border:0;border-radius:16px;padding:0;width:min(430px,92vw);background:transparent;box-shadow:0 18px 60px rgba(30,20,10,.22)}
 #ccMenuConfirmDialog::backdrop{background:rgba(35,28,22,.48)}
 .cc-confirm-card{background:var(--card);padding:28px;border:1px solid var(--line);border-radius:16px;text-align:center}
 .cc-confirm-icon{width:38px;height:38px;margin:0 auto 10px;border-radius:50%;background:var(--paper);color:var(--accent);display:grid;place-items:center;font:bold 18px Arial}
 .cc-confirm-card h2{margin:4px 0 10px}.cc-confirm-card p:not(.eyebrow){line-height:1.5;color:var(--muted)}
 .cc-confirm-actions{display:flex;justify-content:center;gap:10px;margin-top:22px}

 .cc-menu-actions-grid .danger{color:var(--accent)}
 .cc-menu-card-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}
 .cc-menu-card-actions button{font:12px Arial;padding:9px 12px;border-radius:10px;min-height:40px}
 .cc-menu-card-preview{font:15px/1.55 Georgia,serif;margin-top:12px;color:var(--ink);white-space:normal}
 .cc-menu-card-preview .more{color:var(--muted);font:12px Arial}
 .cc-menu-original-viewer{max-height:72vh;overflow:auto;background:#e9e5dd;border:1px solid var(--line);border-radius:12px;padding:18px}
 .cc-menu-original-viewer .docx-wrapper{margin:0 auto!important}
 .cc-menu-original-viewer .docx{margin:0 auto}
 .cc-menu-original-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
 .cc-menu-original-actions a{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
 .cc-menu-original-viewer img{max-width:100%;height:auto}

 @media(max-width:760px){
   #ccMenuEditorDialog{max-width:98vw;width:98vw;overflow-x:hidden}
   #ccMenuEditorDialog .dialog-card{padding:18px 14px;overflow-x:hidden}
   .cc-menu-dialog-title{display:block;margin-bottom:14px}.cc-menu-dialog-title .eyebrow{display:block;margin-bottom:4px}.cc-menu-dialog-title h2{font-size:28px;line-height:1.08;max-width:100%;overflow-wrap:anywhere}
   .cc-menu-linkrow{width:100%;box-sizing:border-box;padding-right:34px;scroll-snap-type:x proximity}.cc-menu-linkrow select{flex-basis:390px}.cc-menu-linkrow input{flex-basis:310px}.cc-menu-linkrow button{flex:0 0 auto}.cc-menu-linkrow-wrap{position:relative}.cc-menu-linkrow-wrap::after{content:'↔ swipe';position:absolute;right:8px;bottom:2px;background:var(--card);padding:0 4px;font:10px Arial;color:var(--muted);pointer-events:none}
   .cc-menu-document .cc-menu-block[contenteditable="true"]{padding-right:112px}
   .cc-menu-block .cc-block-controls{right:5px;top:7px;transform:none;opacity:.55;align-items:center;white-space:nowrap}
   .cc-menu-actions-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.cc-menu-actions-grid button{min-width:0;padding:8px 4px;font-size:11px}
   .cc-menu-original-viewer{overflow:hidden;padding:8px}.cc-menu-original-viewer .docx-wrapper{width:100%!important;min-width:0!important;margin:0!important}.cc-menu-original-viewer .docx-wrapper .docx{width:100%!important;min-width:0!important;box-sizing:border-box!important;margin:0!important}.cc-menu-original-viewer .docx-wrapper .docx *{max-width:100%!important;box-sizing:border-box!important}
   
   .cc-menu-meta{grid-template-columns:1fr}
   .cc-menu-document{padding:14px;min-height:420px}
   .cc-menu-toolrow button,.cc-menu-toolrow select{min-height:40px}
   .cc-menu-block{padding-right:34px}
 }
 @media(max-width:760px){
   #ccMenuEditorDialog{max-width:98vw;width:98vw}
   #ccMenuEditorDialog .dialog-card{padding:18px 14px;overflow-x:hidden}
   .cc-menu-dialog-title{display:block;margin-bottom:14px;padding-right:34px}
   .cc-menu-dialog-title .eyebrow{margin:0 0 3px}
   .cc-menu-dialog-title h2{font-size:23px;line-height:1.15;margin:0}
   .cc-menu-meta{grid-template-columns:1fr}
   .cc-menu-document{padding:14px;min-height:420px;overflow-x:hidden}
   .cc-menu-toolrow button,.cc-menu-toolrow select{min-height:40px}
   .cc-menu-block{padding-right:92px!important}
   .cc-menu-block .cc-block-controls{top:7px;right:4px;transform:none}
   .cc-menu-actions-grid{flex-wrap:nowrap;gap:6px}
   .cc-menu-actions-grid button{min-width:0;flex:1 1 0;padding:9px 7px;font-size:12px;white-space:nowrap}
   .cc-menu-original-viewer{overflow:auto;max-width:100%;padding:8px}
   .cc-menu-original-viewer .docx-wrapper,.cc-menu-original-viewer .docx-wrapper>section.docx{width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important}
   .cc-menu-original-viewer .docx{width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important}
   .cc-menu-original-viewer .docx table{max-width:100%!important;width:100%!important;table-layout:fixed!important}
   .cc-menu-original-viewer img{max-width:100%!important;height:auto!important}
 }
 .cc-menu-clear-selection{margin-left:auto}
 body.cc-menu-printing #ccMenuPrintPage{display:block!important}
 #ccMenuPrintPage{display:none}
 .cc-menu-view-dialog{width:min(900px,94vw);max-width:900px;height:min(92vh,900px);max-height:92vh;padding:0;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--ink);box-shadow:0 20px 70px #0003;overflow:hidden;display:flex;flex-direction:column}
 .cc-menu-view-dialog::backdrop{background:rgba(30,25,20,.58)}
 .cc-menu-view-head{padding:28px 34px 20px;border-bottom:1px solid var(--line);position:relative}
 .cc-menu-view-head .eyebrow{font:10px Arial,sans-serif;letter-spacing:2px;color:var(--accent);margin:0 0 8px}
 .cc-menu-view-head h2{font:normal 32px/1.15 Georgia,serif;margin:0 40px 8px 0;color:var(--ink)}
 .cc-menu-view-meta{font:13px/1.5 Georgia,serif;color:var(--muted)}
 .cc-menu-view-body{padding:28px 34px;flex:1 1 auto;min-height:0;max-height:none;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;font:16px/1.6 Georgia,"Times New Roman",serif}
 .cc-menu-view-line{margin:0 0 12px;min-height:0;padding:0;border:0;line-height:1.55}
 .cc-menu-view-course{margin:18px 0 8px;padding:10px 12px;background:#f8f4ed;border:1px solid #e7ded2;border-radius:9px;text-align:center;color:#9b3f2f;font:700 12px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase}
 .cc-menu-view-recipe{padding:13px 15px;margin:0 0 9px;border:1px solid #eee7df;border-radius:9px;background:#fff}
 .cc-menu-view-recipe a[data-recipe-id]{color:#29231e;font:600 17px Georgia,"Times New Roman",serif;text-decoration:none}
 .cc-menu-view-recipe .cc-menu-recipe-meta{display:flex;flex-wrap:wrap;gap:6px;margin:7px 0 0}
 .cc-menu-view-recipe .cc-menu-recipe-meta span{display:inline-block;background:#f2eee7;color:#655b50;border-radius:20px;padding:3px 8px;font:10px Arial,sans-serif;letter-spacing:.35px;text-transform:uppercase}
 .cc-menu-view-recipe .cc-menu-recipe-description{display:block;margin:7px 0 0;color:#6d655d;font:13px/1.45 Arial,sans-serif}
 .cc-menu-view-line h1,.cc-menu-view-line h2,.cc-menu-view-line h3,.cc-menu-view-line h4{font-family:Georgia,serif;line-height:1.2;margin:12px 0 7px;text-align:center}
 .cc-menu-view-line ul,.cc-menu-view-line ol{padding-left:24px;margin:5px 0 12px}
 .cc-menu-view-divider{border:0;border-top:1px solid var(--line);margin:18px 0}
 .cc-menu-view-actions{display:flex;flex:0 0 auto;justify-content:flex-end;flex-wrap:wrap;gap:9px;padding:14px 34px 22px;border-top:1px solid var(--line);background:var(--card)}
 .cc-menu-view-close{position:absolute;right:20px;top:18px;border:1px solid var(--line);background:var(--paper);border-radius:8px;width:34px;height:34px;font-size:20px;cursor:pointer}
 @media(max-width:650px){.cc-menu-view-dialog{height:92vh}.cc-menu-view-head{padding:22px 20px 16px}.cc-menu-view-head h2{font-size:26px}.cc-menu-view-body{padding:20px;max-height:none}.cc-menu-view-actions{padding:12px 20px 18px;justify-content:flex-start}}
 @media print{
   @page{size:A4 portrait;margin:15mm 17mm 25mm}
   body.cc-menu-printing{padding:0!important;margin:0!important;background:#fff!important}
   body.cc-menu-printing>*:not(#ccMenuPrintPage){display:none!important}
   body.cc-menu-printing #ccMenuPrintPage{display:block!important;width:176mm;margin:0 auto;background:#fff;color:#24231f}
   #ccMenuPrintPage .cc-print-page{width:100%;font-family:Georgia,"Times New Roman",serif;color:#24231f}
   #ccMenuPrintPage .cc-menu-print-header{margin:0 0 10mm;padding:0 0 6mm;border-bottom:.35mm solid #ddd6ca;text-align:left;break-inside:avoid}
   #ccMenuPrintPage .cc-menu-print-brand{display:flex;align-items:center;gap:3mm;margin-bottom:7mm;font:10pt Arial,sans-serif;color:#4a4944}
   #ccMenuPrintPage .cc-menu-print-logo{display:inline-flex;align-items:center;justify-content:center;width:10mm;height:10mm;border:.45mm solid #9b3f2f;border-radius:50%;font:bold 8pt Arial,sans-serif;color:#9b3f2f;box-sizing:border-box}
   #ccMenuPrintPage .cc-menu-print-rule{height:.3mm;background:#ddd6ca;flex:1;margin-left:2mm}
   #ccMenuPrintPage .cc-menu-print-label{font:8pt Arial,sans-serif;letter-spacing:2px;color:#9b3f2f}
   #ccMenuPrintPage .cc-menu-print-header h1{font:normal 29pt/1.12 Georgia,serif;letter-spacing:-.3px;margin:0 0 3mm;color:#24231f;overflow-wrap:anywhere}
   #ccMenuPrintPage .cc-menu-print-occasion{font:12pt/1.4 Georgia,serif;margin:0 0 1.5mm;color:#62584d}
   #ccMenuPrintPage .cc-menu-print-date{font:9pt Arial,sans-serif;margin:0;color:#77736a}
   #ccMenuPrintPage .cc-print-document{font:11.5pt/1.5 Georgia,"Times New Roman",serif}
   #ccMenuPrintPage .cc-print-document h1,#ccMenuPrintPage .cc-print-document h2,#ccMenuPrintPage .cc-print-document h3,#ccMenuPrintPage .cc-print-document h4,#ccMenuPrintPage .cc-print-document h5,#ccMenuPrintPage .cc-print-document h6{font-family:Georgia,"Times New Roman",serif;line-height:1.22;margin:5mm 0 2mm;color:#9b3f2f;break-after:avoid}
   #ccMenuPrintPage .cc-print-document h1{font-size:20pt;color:#24231f}
   #ccMenuPrintPage .cc-print-document h2{font-size:16pt}
   #ccMenuPrintPage .cc-print-document h3{font-size:13pt}
   #ccMenuPrintPage .cc-print-document p{margin:0 0 2.5mm;orphans:3;widows:3}
   #ccMenuPrintPage .cc-print-document ul,#ccMenuPrintPage .cc-print-document ol{margin:0 0 3mm;padding-left:7mm}
   #ccMenuPrintPage .cc-print-document li{padding-left:1mm;margin:0 0 1mm}
   #ccMenuPrintPage .cc-print-document .cc-menu-block{padding:0!important;margin:0 0 3mm!important;min-height:0!important;break-inside:avoid}
   #ccMenuPrintPage .cc-print-document .cc-menu-block::before{content:none!important;display:none!important}
   #ccMenuPrintPage .cc-print-document .cc-divider{border:0;border-top:.3mm solid #ddd6ca;height:1px;padding:0!important;margin:4mm 0!important}
   #ccMenuPrintPage .cc-menu-print-footer{position:fixed;left:17mm;right:17mm;bottom:6mm;display:flex;justify-content:center;gap:2mm;margin:0;padding-top:3mm;border-top:.25mm solid #ddd6ca;font:8pt Arial,sans-serif;color:#77736a;background:#fff}
   #ccMenuPrintPage a{color:#9b3f2f;text-decoration:none}
 }
 @media print{
   body:not(.cc-menu-printing)>*:not(#ccMenuEditorDialog){display:none!important}
   #ccMenuEditorDialog{display:block!important;position:static!important;width:auto!important;max-width:none!important;max-height:none!important}
   #ccMenuEditorDialog::backdrop{display:none}
   #ccMenuEditorDialog .dialog-card{box-shadow:none;border:0;max-height:none;overflow:visible}
   .cc-menu-toolbar,.cc-menu-actions-grid,.cc-menu-block-controls,.cc-menu-meta,.cc-menu-original-note,#ccMenuEditorClose{display:none!important}
   .cc-menu-document{border:0;box-shadow:none;padding:0;min-height:0}
 }`;
 document.head.appendChild(s)
}

function ensureDialog(){
 let d=document.querySelector('#ccMenuEditorDialog');
 if(d)return d;
 d=document.createElement('dialog');d.id='ccMenuEditorDialog';d.innerHTML='<div class="dialog-card" id="ccMenuEditorContent"></div>';document.body.appendChild(d);return d
}
async function ccPrompt(message,title='Save As',initialValue=''){
 return new Promise(resolve=>{
  let d=document.querySelector('#ccMenuPromptDialog');
  if(!d){d=document.createElement('dialog');d.id='ccMenuPromptDialog';document.body.appendChild(d)}
  d.innerHTML='<div class="cc-confirm-card"><button class="close" type="button" data-prompt-cancel>×</button><p class="eyebrow">COOKING CONFIDENTIAL</p><h2>'+esc(title)+'</h2><p>'+esc(message)+'</p><label style="text-align:left">Menu name<input id="ccMenuPromptInput" value="'+esc(initialValue)+'" autocomplete="off"></label><div class="cc-confirm-actions"><button type="button" class="secondary" data-prompt-cancel>Cancel</button><button type="button" class="primary" data-prompt-ok>Save copy</button></div></div>';
  const input=d.querySelector('#ccMenuPromptInput');
  const finish=v=>{try{d.close()}catch{};resolve(v)};
  d.querySelectorAll('[data-prompt-cancel]').forEach(b=>b.onclick=()=>finish(null));
  d.querySelector('[data-prompt-ok]').onclick=()=>{const v=String(input.value||'').trim();if(v)finish(v);else input.focus()};
  d.addEventListener('cancel',()=>finish(null),{once:true});
  d.showModal();requestAnimationFrame(()=>{input.focus();input.select()});
 });
}
async function ccConfirm(message,title='Please confirm',confirmLabel='Continue'){
 return new Promise(resolve=>{
  let d=document.querySelector('#ccMenuConfirmDialog');
  if(!d){d=document.createElement('dialog');d.id='ccMenuConfirmDialog';document.body.appendChild(d)}
  d.innerHTML='<div class="cc-confirm-card"><div class="cc-confirm-icon">!</div><p class="eyebrow">COOKING CONFIDENTIAL</p><h2>'+esc(title)+'</h2><p>'+esc(message)+'</p><div class="cc-confirm-actions"><button type="button" class="secondary" data-confirm-cancel>Cancel</button><button type="button" class="primary" data-confirm-ok>'+esc(confirmLabel)+'</button></div></div>';
  const finish=v=>{try{d.close()}catch{};resolve(v)};
  d.querySelector('[data-confirm-cancel]').onclick=()=>finish(false);
  d.querySelector('[data-confirm-ok]').onclick=()=>finish(true);
  d.addEventListener('cancel',()=>finish(false),{once:true});
  d.showModal();
 });
}
async function recipesForLinks(){
 if(recipeCache.size)return [...recipeCache.values()];
 try{
  const q=await supabase.from('cc_recipes').select('id,name,cuisine,course,recipe_type').order('name');
  if(q.error){console.warn('Menu editor recipe lookup failed:',q.error);return []}
  (q.data||[]).forEach(r=>recipeCache.set(Number(r.id),r));
 }catch(error){
  // Recipe-link suggestions must never prevent the editor from opening.
  console.warn('Menu editor recipe lookup could not be parsed; opening without suggestions:',error);
 }
 return [...recipeCache.values()]
}
let lastEditorBlock=null,lastRange=null;
function getSelectionEditor(){const s=getSelection();const n=s?.anchorNode?.parentElement?.closest?.('.cc-menu-block');return n||lastEditorBlock||null}
function rememberSelection(){const s=getSelection();if(!s?.rangeCount)return;const n=s.anchorNode?.parentElement?.closest?.('.cc-menu-block');if(n){lastEditorBlock=n;lastRange=s.getRangeAt(0).cloneRange()}}
function clearSelection(){try{getSelection()?.removeAllRanges()}catch{}lastEditorBlock=null;lastRange=null}
function restoreSelection(){if(!lastRange)return;const s=getSelection();s.removeAllRanges();s.addRange(lastRange)}
function exec(cmd,value=null){restoreSelection();document.execCommand('styleWithCSS',false,true);document.execCommand(cmd,false,value);rememberSelection()}
function sanitizeBlockContent(ed,preferredHref=null){
 if(!ed)return;
 const controls=ed.querySelector('.cc-block-controls');
 if(controls)controls.remove();
 ed.innerHTML=cleanHtml(ed.innerHTML);
 if(controls)ed.appendChild(controls);
 if(preferredHref){
   const anchors=[...ed.querySelectorAll('a')].filter(a=>a.getAttribute('href')===preferredHref);
   const anchor=anchors[anchors.length-1];
   if(anchor){const range=document.createRange();range.setStartAfter(anchor);range.collapse(true);const sel=getSelection();sel.removeAllRanges();sel.addRange(range)}
 }
}
function fontSize(value){
 const map={'12px':1,'14px':2,'16px':3,'18px':4,'22px':5,'26px':6,'30px':7};
 exec('fontSize',map[value]||3);
 const ed=getSelectionEditor();if(ed)sanitizeBlockContent(ed)
}
function addLink(href,recipeId=null,linkText=''){
 const ed=getSelectionEditor();if(!ed)return window.ccShowError('Place the cursor in a menu line first.','Select menu line');
 restoreSelection();
 const sel=getSelection();
 const selectedText=sel?.toString()||'';
 if(selectedText){
   exec('createLink',href);
 }else if(recipeId&&linkText){
   const range=sel?.rangeCount?sel.getRangeAt(0):null;
   if(!range||!ed.contains(range.commonAncestorContainer))return window.ccShowError('Place the cursor in a menu line first.','Select menu line');
   const a=document.createElement('a');
   a.href=href;a.dataset.recipeId=String(recipeId);a.textContent=linkText;
   range.deleteContents();range.insertNode(a);
   range.setStartAfter(a);range.collapse(true);
   sel.removeAllRanges();sel.addRange(range);
 }else{
   return window.ccShowError('Select the text you want to link first.','Select menu text');
 }
 if(recipeId&&ed){
   ed.querySelectorAll('a').forEach(a=>{
     if(a.getAttribute('href')===('#recipe-'+recipeId)||a.getAttribute('href')?.endsWith('#recipe-'+recipeId))a.dataset.recipeId=String(recipeId)
   })
 }
 if(ed)sanitizeBlockContent(ed,href);
 rememberSelection();
}
async function collectDocument(){
 const blocks=[...document.querySelectorAll('#ccMenuDocument .cc-menu-block')].map(el=>{
   if(el.classList.contains('cc-divider'))return {type:'divider',html:''};
   const clone=el.cloneNode(true);clone.querySelectorAll('.cc-block-controls').forEach(x=>x.remove());
   return {type:'line',html:cleanHtml(clone.innerHTML)}
 }).filter((b,i)=>b.type==='divider'||b.html||i===0);
 return {version:1,blocks}
}
async function printMenuDocument(contentOrMenu){
 let content=null,doc,title,occasion,date;
 if(contentOrMenu?.querySelector){content=contentOrMenu;doc=content.querySelector('#ccMenuDocument');title=esc(content.querySelector('#ccMenuName')?.value||'Menu');occasion=esc(content.querySelector('#ccMenuOccasion')?.value||'');date=esc(content.querySelector('#ccMenuDate')?.value||'');}
 else{const menu=contentOrMenu||{},source=docFromMenu(menu);doc=document.createElement('div');doc.id='ccMenuDocument';doc.className='cc-menu-document';doc.innerHTML=(source.blocks||[]).map(blockMarkup).join('');title=esc(menu.name||'Menu');occasion=esc(menu.occasion||'');date=esc(formatMenuDate(menu.menu_date||''));}
 if(!doc)return;
 const previous=document.querySelector('#ccMenuPrintPage');if(previous)previous.remove();
 const sheet=document.createElement('div');sheet.id='ccMenuPrintPage';
 const page=document.createElement('div');page.className='cc-print-page';
 const clone=doc.cloneNode(true);clone.removeAttribute('contenteditable');clone.classList.add('cc-print-document');clone.querySelectorAll('.cc-block-controls,[contenteditable="false"]').forEach(x=>{if(x.classList.contains('cc-block-controls'))x.remove()});clone.querySelectorAll('.cc-menu-block').forEach(el=>{el.classList.remove('cc-menu-empty');const blank=!el.textContent.trim()&&!el.querySelector('img,table');if(blank)el.remove()});
 const header=document.createElement('header');header.className='cc-menu-print-header';
 header.innerHTML='<div class="cc-menu-print-brand"><span class="cc-menu-print-logo">CC</span><span>Cooking Confidential</span><span class="cc-menu-print-rule"></span><span class="cc-menu-print-label">MENU</span></div><h1>'+title+'</h1>'+(occasion?'<p class="cc-menu-print-occasion">'+occasion+'</p>':'')+(date?'<p class="cc-menu-print-date">'+date+'</p>':'');
 const footer=document.createElement('footer');footer.className='cc-menu-print-footer';footer.innerHTML='<span>Cooking Confidential</span><span class="cc-menu-print-separator">|</span><span>Good Food Well Remembered</span>';
 page.appendChild(header);page.appendChild(clone);page.appendChild(footer);sheet.appendChild(page);document.body.appendChild(sheet);document.body.classList.add('cc-menu-printing');
 const cleanup=()=>{document.body.classList.remove('cc-menu-printing');sheet.remove()};window.addEventListener('afterprint',cleanup,{once:true});setTimeout(()=>window.print(),100);setTimeout(()=>{if(document.body.contains(sheet))cleanup()},15000);
}
async function applyDocxParagraphAlignment(html,arrayBuffer){
  try{
    const mod=await import('https://esm.sh/jszip@3.10.1?bundle');
    const JSZip=mod.default||mod;
    const zip=await JSZip.loadAsync(arrayBuffer);
    const xmlFile=zip.file('word/document.xml');
    if(!xmlFile)return html;
    const xml=await xmlFile.async('string');
    const xmlDoc=new DOMParser().parseFromString(xml,'application/xml');
    const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const paragraphs=[...xmlDoc.getElementsByTagNameNS(ns,'p')];
    const alignments=paragraphs.map(p=>{
      const jc=p.getElementsByTagNameNS(ns,'jc')[0];
      const v=jc?.getAttributeNS(ns,'val')||jc?.getAttribute('w:val')||'';
      return ({start:'left',left:'left',center:'center',end:'right',right:'right',both:'justify',distribute:'justify'}[v]||null);
    });
    const doc=new DOMParser().parseFromString(String(html||''),'text/html');
    const targets=[...doc.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li')];
    targets.forEach((el,i)=>{const a=alignments[i];if(a)el.style.textAlign=a});
    return doc.body.innerHTML;
  }catch(e){return html}
}
function blockMarkup(b,i){
 if(b.type==='divider')return '<div class="cc-menu-block cc-divider" data-index="'+i+'" contenteditable="false"><div class="cc-block-controls" contenteditable="false"><button type="button" data-move="-1" title="Move up">↑</button><button type="button" data-move="1" title="Move down">↓</button><button type="button" data-delete="1" title="Delete">×</button></div></div>';
 const cleanedHtml=cleanHtml(String(b.html||'')).replace(/↑\s*↓\s*×/g,''); const empty=!cleanedHtml.trim()||/^<br\s*\/?\s*>$/i.test(cleanedHtml.trim()); const blockHtml=empty?'<br>':cleanedHtml; return '<div class="cc-menu-block'+(empty?' cc-menu-empty':'')+'" data-index="'+i+'" contenteditable="true">'+blockHtml+'<div class="cc-block-controls" contenteditable="false"><button type="button" data-move="-1" title="Move up">↑</button><button type="button" data-move="1" title="Move down">↓</button><button type="button" data-delete="1" title="Delete">×</button></div></div>'
}

async function enrichMenuRecipeBlocks(menu,blocks){
 if(!menu?.id||!Array.isArray(blocks)||!blocks.length)return blocks;
 try{
  const linked=await supabase.from('cc_menu_items').select('sort_order,custom_label,section,recipe_id').eq('menu_id',menu.id).order('sort_order');
  if(linked.error){console.warn('Menu recipe detail lookup failed:',linked.error);return blocks}
  const items=linked.data||[];
  const ids=new Set(items.map(x=>Number(x.recipe_id)).filter(Boolean));
  for(const block of blocks){
   if(block.type==='divider')continue;
   const probe=document.createElement('div');probe.innerHTML=cleanHtml(String(block.html||''));
   const id=Number(probe.querySelector('a[data-recipe-id]')?.dataset.recipeId||((probe.querySelector('a[href*="#recipe-"]')?.getAttribute('href')||'').match(/#recipe-(\d+)/)||[])[1])||0;
   if(id)ids.add(id);
  }
  const recipeIds=[...ids];
  if(!recipeIds.length)return blocks;
  const fetched=await supabase.from('cc_recipes').select('id,name,description,cuisine,country,region,diet,dietary_tags').in('id',recipeIds);
  if(fetched.error){console.warn('Recipe detail lookup failed:',fetched.error);return blocks}
  const recipes=new Map((fetched.data||[]).map(r=>[Number(r.id),r]));
  const tagsOf=r=>{
   const values=[r?.diet,r?.dietary_tags].flatMap(v=>Array.isArray(v)?v:(v?[v]:[]));
   return [...new Set(values.map(v=>String(v||'').trim()).filter(Boolean))];
  };
  const plain=value=>{
   const node=document.createElement('div');node.innerHTML=String(value||'').replace(/<\/?[a-z][^>]*>/gi,' ');
   return (node.textContent||'').replace(/\s+/g,' ').trim();
  };
  const courseLabels=new Set(['starter','starters','appetizer','appetizers','appetiser','appetisers','main','mains','main course','main courses','entree','entrée','dessert','desserts','soup','soups','salad','salads','side','sides','bread','snack','snacks','breakfast','brunch']);
  return blocks.map(block=>{
   if(block.type==='divider')return block;
   const probe=document.createElement('div');probe.innerHTML=cleanHtml(String(block.html||''));
   const visible=(probe.textContent||'').replace(/\s+/g,' ').trim();
   if(!visible||courseLabels.has(visible.toLowerCase()))return block;
   let id=Number(probe.querySelector('a[data-recipe-id]')?.dataset.recipeId||((probe.querySelector('a[href*="#recipe-"]')?.getAttribute('href')||'').match(/#recipe-(\d+)/)||[])[1])||0;
   let item=items.find(x=>Number(x.recipe_id)===id);
   if(!item){
    const lower=visible.toLowerCase();
    item=items.find(x=>{
     const recipe=recipes.get(Number(x.recipe_id));
     const name=String(x.custom_label||recipe?.name||'').trim().toLowerCase();
     return name&&(lower===name||lower.startsWith(name+' ')||lower.startsWith(name+' -')||lower.startsWith(name+' —'));
    });
    if(item)id=Number(item.recipe_id);
   }
   const recipe=recipes.get(id);
   if(!recipe)return block;
   const label=String(item?.custom_label||recipe.name||visible);
   const cuisine=String(recipe.cuisine||recipe.country||recipe.region||'').trim();
   const tags=tagsOf(recipe);
   const meta=[...(cuisine?[cuisine]:[]),...tags].map(v=>'<span>'+esc(v)+'</span>').join('');
   const description=plain(recipe.description);
   return {type:'line',html:'<p class="cc-menu-recipe-line"><a href="#recipe-'+id+'" data-recipe-id="'+id+'">'+esc(label)+'</a>'+(meta?'<span class="cc-menu-recipe-meta">'+meta+'</span>':'')+(description?'<span class="cc-menu-recipe-description">'+esc(description)+'</span>':'')+'</p>'};
  });
 }catch(error){console.warn('Could not enrich menu recipe lines:',error);return blocks}
}

async function openEditor(menu,{blocks=null,sourceLabel='',newMenu=false}={}){
 styles();const d=ensureDialog();let source=blocks?{version:1,blocks}:docFromMenu(menu);
 if(!blocks&&menu.id&&!(source.blocks||[]).length){
  try{
   const legacy=await supabase.from('cc_menu_items').select('sort_order,custom_label,section,recipe_id,cc_recipes(id,name)').eq('menu_id',menu.id).order('sort_order');
   if(!legacy.error&&legacy.data?.length)source={version:1,blocks:legacy.data.map(x=>({type:'line',html:'<a href="#recipe-'+x.recipe_id+'" data-recipe-id="'+x.recipe_id+'">'+esc(x.custom_label||x.cc_recipes?.name||'Recipe')+'</a>'}))};
   else if(legacy.error)console.warn('Menu editor legacy item lookup failed:',legacy.error);
  }catch(error){console.warn('Menu editor legacy item lookup could not be parsed; continuing with saved document:',error)}
 }
 let initial=normalizeBlocks(source.blocks||[]);if(!initial.length)initial.push({type:'line',html:'<br>'});
 const recipes=await recipesForLinks();
 initial=await enrichMenuRecipeBlocks(menu,initial);
 d.querySelector('#ccMenuEditorContent').innerHTML='<button class="close" type="button" id="ccMenuEditorClose">×</button><div class="cc-menu-dialog-title"><p class="eyebrow">'+(newMenu?'NEW MENU':'MENU EDITOR')+'</p><h2>'+(newMenu?'Create a menu':esc(menu.name||'Edit menu'))+'</h2></div><div class="cc-menu-meta"><label style="font-weight:700">Menu name<input id="ccMenuName" value="'+esc(menu.name||'')+'" required></label><label style="font-weight:700">Date<input id="ccMenuDate" type="date" autocomplete="off" value="'+esc(parseMenuDate(formatMenuDate(menu.menu_date||''))||'')+'"></label><label style="font-weight:700">Guests<input id="ccMenuGuests" type="number" min="1" value="'+esc(menu.guest_count??'')+'"></label></div><label class="cc-menu-occasion-label" style="font-weight:700">Occasion<input id="ccMenuOccasion" value="'+esc(menu.occasion||'')+'"></label><div class="cc-menu-toolbar"><div class="cc-menu-toolrow"><button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button><select id="ccMenuFont" title="Font"><option value="Georgia">Georgia</option><option value="Arial">Arial</option><option value="Times New Roman">Times New Roman</option><option value="Verdana">Verdana</option></select><select id="ccMenuSize" title="Font size"><option value="12px">Small</option><option value="14px">14</option><option value="16px" selected>Normal</option><option value="18px">Large</option><option value="22px">Extra large</option><option value="30px">Title</option></select><button type="button" data-block-style="normal">Normal</button><button type="button" data-block-style="heading">Heading</button><button type="button" data-block-style="subheading">Subheading</button><button type="button" class="cc-menu-align" data-align="left" title="Align left">L</button><button type="button" class="cc-menu-align" data-align="center" title="Align center">C</button><button type="button" class="cc-menu-align" data-align="right" title="Align right">R</button><button type="button" id="ccMenuBullet">• List</button><button type="button" id="ccMenuNumber">1. List</button><button type="button" id="ccMenuDivider">Divider</button><button type="button" id="ccMenuAddLine">＋ Line</button></div><div class="cc-menu-linkrow-wrap"><div class="cc-menu-linkrow"><select id="ccMenuCuisineFilter" title="Filter recipes by cuisine"><option value="">All cuisines</option>'+[...new Set(recipes.map(r=>String(r.cuisine||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'})).map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('')+(recipes.some(r=>!String(r.cuisine||'').trim())?'<option value="__uncategorised">No cuisine recorded</option>':'')+'</select><select id="ccMenuRecipeLink"><option value="">Link selected text to a recipe…</option>'+recipes.map(r=>'<option value="'+r.id+'">'+esc(r.name)+'</option>').join('')+'</select><button type="button" id="ccMenuApplyRecipeLink">Link recipe</button><input id="ccMenuUrl" type="url" placeholder="https:// external link"><button type="button" id="ccMenuApplyUrl">Link URL</button><button type="button" class="secondary cc-menu-clear-selection" id="ccMenuClearSelection">Clear selection</button></div></div></div><p class="cc-menu-editor-hint">Click inside a bordered line to type. Use <strong>＋ Line</strong> to add another line after the current line. Select text, then use the formatting or link controls above; your selection is retained while you use the toolbar.</p><div id="ccMenuDocument" class="cc-menu-document" contenteditable="true" spellcheck="true">'+initial.map(blockMarkup).join('')+'</div><div class="cc-menu-actions-grid"><button class="secondary" type="button" id="ccMenuBuildWithAI" >＋ Build Menu</button><button class="secondary" type="button" id="ccMenuShowOriginal">Original</button><button class="secondary" type="button" id="ccMenuSaveAs">Save As</button><button class="secondary danger" type="button" id="ccMenuDelete" '+(newMenu?'disabled':'')+'>Delete</button><button class="primary" type="button" id="ccMenuSave">Save</button></div>';
 d.showModal();
 const content=d.querySelector('#ccMenuEditorContent');
 requestAnimationFrame(()=>{d.scrollTop=0;content.scrollTop=0;});
 lastEditorBlock=null;lastRange=null;
 content.querySelector('#ccMenuDocument').addEventListener('mouseup',rememberSelection);
 content.querySelector('#ccMenuDocument').addEventListener('keyup',rememberSelection);
 content.querySelector('#ccMenuDocument').addEventListener('focusin',e=>{const b=e.target.closest('.cc-menu-block');if(b)lastEditorBlock=b;});
 const selectionListener=()=>rememberSelection();document.addEventListener('selectionchange',selectionListener);d.addEventListener('close',()=>document.removeEventListener('selectionchange',selectionListener),{once:true});
 const dateInput=content.querySelector('#ccMenuDate');
dateInput.addEventListener('change',()=>{if(dateInput.value)dateInput.setCustomValidity('');});
const cuisineFilter=content.querySelector('#ccMenuCuisineFilter'),recipeSelect=content.querySelector('#ccMenuRecipeLink');
const refreshRecipeOptions=()=>{
 const cuisine=cuisineFilter.value,previous=recipeSelect.value;
 const filtered=recipes.filter(r=>cuisine===''||(cuisine==='__uncategorised'?!String(r.cuisine||'').trim():String(r.cuisine||'').trim()===cuisine));
 recipeSelect.innerHTML='<option value="">Link selected text to a recipe…</option>'+filtered.map(r=>'<option value="'+r.id+'">'+esc(r.name)+'</option>').join('');
 if(filtered.some(r=>String(r.id)===previous))recipeSelect.value=previous;
};
cuisineFilter.onchange=refreshRecipeOptions;
content.querySelector('#ccMenuClearSelection').onclick=()=>clearSelection();
content.querySelector('#ccMenuDocument').addEventListener('input',e=>{const block=e.target.closest?.('.cc-menu-block');if(!block)return;const clone=block.cloneNode(true);clone.querySelectorAll('.cc-block-controls').forEach(x=>x.remove());const empty=!clone.textContent.trim()&&!clone.querySelector('img,table');block.classList.toggle('cc-menu-empty',empty)});
content.querySelector('#ccMenuDocument').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();clearSelection()}});
content.querySelector('#ccMenuDocument').addEventListener('click',e=>{if(e.target===e.currentTarget)clearSelection()});
content.querySelector('#ccMenuDocument').addEventListener('click',e=>{
 const block=e.target.closest('.cc-menu-block[contenteditable="true"]');
 if(!block||e.target.closest('.cc-block-controls'))return;
 if(block.textContent.trim())return;
 block.focus();
 const sel=getSelection();
 if(!sel)return;
 const range=document.createRange();
 range.selectNodeContents(block);
 range.collapse(true);
 sel.removeAllRanges();
 sel.addRange(range);
 lastEditorBlock=block;
 lastRange=range.cloneRange();
});
content.querySelector('#ccMenuEditorClose').onclick=()=>d.close();
 const buildWithAI=content.querySelector('#ccMenuBuildWithAI');
 if(newMenu&&buildWithAI)buildWithAI.disabled=true;
 if(buildWithAI){
  buildWithAI.onclick=async()=>{
   try{
    const currentDocument=await collectDocument();
    const existingItems=menu.id?await supabase.from('cc_menu_items').select('recipe_id,sort_order').eq('menu_id',menu.id).order('sort_order'):{data:[],error:null};
    if(existingItems.error)throw new Error('Could not read the existing menu recipes: '+existingItems.error.message);
    const recipeIds=[...(existingItems.data||[]).map(x=>Number(x.recipe_id)),...((currentDocument.blocks||[]).flatMap(b=>[...String(b.html||'').matchAll(/(?:data-recipe-id=[\"']|#recipe-)(\d+)/g)].map(m=>Number(m[1]))))].filter(Boolean);
    const menuContext={id:menu.id||null,name:content.querySelector('#ccMenuName').value||menu.name||'Menu',menu_date:content.querySelector('#ccMenuDate').value||null,guest_count:Number(content.querySelector('#ccMenuGuests').value)||null,occasion:content.querySelector('#ccMenuOccasion').value||null,notes:menu.notes||null,recipeIds,document:currentDocument};
    if(!menuContext.id)return window.ccShowError('Save this menu first, then use Build Menu to append courses.','Save menu first');
    if(typeof window.ccOpenAiMenuBuilder!=='function')throw new Error('The AI Menu Builder has not loaded. Please refresh the page and try again.');
    await window.ccOpenAiMenuBuilder(menuContext);
  }catch(error){window.ccShowError?.(error.message||'Could not open Build Menu.','Build Menu unavailable')}
 };
 }
 const reviewOriginal=content.querySelector('#ccMenuReviewOriginal');if(reviewOriginal)reviewOriginal.onclick=e=>{e.preventDefault();showOriginal(menu)};
 content.querySelectorAll('[data-cmd]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{const ed=getSelectionEditor();if(!ed)return;ed.focus();exec(b.dataset.cmd)}});
 content.querySelector('#ccMenuFont').onmousedown=e=>e.preventDefault();content.querySelector('#ccMenuFont').onchange=e=>{const ed=getSelectionEditor();if(ed){ed.focus();exec('fontName',e.target.value)}};
 content.querySelector('#ccMenuSize').onmousedown=e=>e.preventDefault();content.querySelector('#ccMenuSize').onchange=e=>{const ed=getSelectionEditor();if(ed){ed.focus();fontSize(e.target.value)}};
 content.querySelectorAll('[data-block-style]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{
 const ed=getSelectionEditor();if(!ed)return;ed.focus();restoreSelection();
 const kind=b.dataset.blockStyle;
 const sel=getSelection();const node=sel?.anchorNode?.nodeType===1?sel.anchorNode:sel?.anchorNode?.parentElement;
 const block=node?.closest?.('.cc-menu-block')||ed;
 const current=block.querySelector('h1,h2,h3,h4,h5,h6');
 let tag='DIV';
 if(kind==='heading')tag=current?.tagName==='H3'?'DIV':'H3';
 else if(kind==='subheading')tag=current?.tagName==='H4'?'DIV':'H4';
 document.execCommand('formatBlock',false,tag);rememberSelection()
}});
content.querySelectorAll('[data-align]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{const ed=getSelectionEditor();if(!ed)return;ed.focus();exec(b.dataset.align==='center'?'justifyCenter':b.dataset.align==='right'?'justifyRight':'justifyLeft')}});
 content.querySelector('#ccMenuBullet').onmousedown=e=>e.preventDefault();content.querySelector('#ccMenuBullet').onclick=()=>exec('insertUnorderedList');
 content.querySelector('#ccMenuNumber').onmousedown=e=>e.preventDefault();content.querySelector('#ccMenuNumber').onclick=()=>exec('insertOrderedList');
 content.querySelector('#ccMenuDivider').onclick=()=>{const doc=d.querySelector('#ccMenuDocument');doc.insertAdjacentHTML('beforeend','<div class="cc-menu-block cc-divider" contenteditable="false"><div class="cc-block-controls" contenteditable="false"><button type="button" data-move="-1">↑</button><button type="button" data-move="1">↓</button><button type="button" data-delete="1">×</button></div></div>')};
 content.querySelector('#ccMenuAddLine').onclick=()=>{
 const doc=d.querySelector('#ccMenuDocument');if(!doc)return;
 restoreSelection();
 const s=getSelection(),range=s?.rangeCount?s.getRangeAt(0):null;
 const current=range?.commonAncestorContainer?.nodeType===1?range.commonAncestorContainer:range?.commonAncestorContainer?.parentElement;
 const block=current?.closest?.('.cc-menu-block')||lastEditorBlock||doc.lastElementChild;
 const line=document.createElement('div');line.className='cc-menu-block';line.setAttribute('contenteditable','true');line.innerHTML='<br><div class="cc-block-controls" contenteditable="false"><button type="button" data-move="-1">↑</button><button type="button" data-move="1">↓</button><button type="button" data-delete="1">×</button></div>';
 if(block&&block.parentNode===doc)block.after(line);else doc.appendChild(line);
 const editRange=document.createRange();editRange.selectNodeContents(line);editRange.collapse(true);s?.removeAllRanges();s?.addRange(editRange);lastEditorBlock=line;lastRange=editRange.cloneRange();line.focus();
};
 content.querySelector('#ccMenuApplyRecipeLink').onclick=()=>{const id=content.querySelector('#ccMenuRecipeLink').value;if(!id)return;const r=recipes.find(x=>String(x.id)===String(id));if(!r)return;addLink('#recipe-'+id,id,r.name)};
 content.querySelector('#ccMenuApplyUrl').onclick=()=>{const u=content.querySelector('#ccMenuUrl').value.trim();if(/^https?:\/\//i.test(u))addLink(u)};
 d.querySelector('#ccMenuDocument').addEventListener('click',e=>{
   const del=e.target.closest('[data-delete]'),move=e.target.closest('[data-move]');
   const block=e.target.closest('.cc-menu-block');if(!block)return;
   if(del){block.remove();return}
   if(move){const dir=Number(move.dataset.move);const sib=dir<0?block.previousElementSibling:block.nextElementSibling;if(!sib)return;dir<0?block.parentNode.insertBefore(block,sib):block.parentNode.insertBefore(sib,block)}
   const a=e.target.closest('a[data-recipe-id]');if(a){e.preventDefault();openRecipe(Number(a.dataset.recipeId))}
 });
 const save=async asNew=>{
   const name=String(content.querySelector('#ccMenuName').value||'').trim();if(!name)return window.ccShowError('Please enter a menu name.','Menu name required');
   const documentData=await collectDocument();const {data:{user}}=await supabase.auth.getUser();if(!user)return window.ccShowError('Please sign in again.','Sign-in required');
   const payload={name,menu_date:(()=>{const raw=content.querySelector('#ccMenuDate').value.trim();if(!raw)return null;const iso=parseMenuDate(raw);if(!iso){window.ccShowError('Please enter the date as DD-MM-YYYY.','Invalid date');throw new Error('Invalid menu date')}return iso})(),guest_count:content.querySelector('#ccMenuGuests').value?Number(content.querySelector('#ccMenuGuests').value):null,occasion:String(content.querySelector('#ccMenuOccasion').value||'').trim()||null,content:JSON.stringify(documentData),document:documentData,visibility:'private',created_by:user.id,status:menu.status==='draft'?'published':'published'};
   if(!asNew&&menu.id)payload.id=menu.id;
   if(menu.original_file_path){payload.original_file_path=menu.original_file_path;payload.original_file_name=menu.original_file_name;payload.original_mime_type=menu.original_mime_type}
   const q=asNew||!menu.id?await supabase.from('cc_menus').insert(payload).select().single():await supabase.from('cc_menus').update(payload).eq('id',menu.id).select().single();
   if(q.error)return window.ccShowError(q.error.message,asNew?'Could not save menu as new':'Could not save menu');
   d.close();if(typeof window.ccReloadMenus==='function')await window.ccReloadMenus();
 };
 content.querySelector('#ccMenuSave').onclick=()=>save(false);
 content.querySelector('#ccMenuSaveAs').onclick=async()=>{
   const base=String(content.querySelector('#ccMenuName').value||menu.name||'Menu').trim()||'Menu';
   const name=await ccPrompt('Enter a name for the copy. Your current edits will be saved into the new menu.', 'Save menu as', base+' — Copy');
   if(!name)return;
   content.querySelector('#ccMenuName').value=name;
   await save(true);
 };
 
 content.querySelector('#ccMenuDelete').onclick=async()=>{if(!menu.id||!(await ccConfirm('Delete this menu permanently?','Delete menu','Delete')))return;const q=await supabase.from('cc_menus').delete().eq('id',menu.id);if(q.error)return window.ccShowError(q.error.message,'Could not delete menu');d.close();await window.ccReloadMenus?.()};
 content.querySelector('#ccMenuShowOriginal').onclick=()=>showOriginal(menu);
}
async function openRecipe(id){
 const q=await supabase.from('cc_recipes').select('id,name,description,ingredients,method,cuisine,country,region,diet,dietary_tags').eq('id',id).single();
 if(q.error)return window.ccShowError(q.error.message,'Could not open recipe');
 let d=document.querySelector('#ccRecipeDetailDialog');
 if(!d){d=document.createElement('dialog');d.id='ccRecipeDetailDialog';d.innerHTML='<div class="cc-recipe-detail-card"></div>';document.body.appendChild(d)}
 const r=q.data||{};
 const ingredients=r.ingredients;
 const ingredientHtml=ingredients&&typeof ingredients==='object'&&!Array.isArray(ingredients)&&typeof ingredients.html==='string'
   ?cleanHtml(ingredients.html)
   :Array.isArray(ingredients)?ingredients.map(x=>'<div>'+esc(typeof x==='string'?x:[x?.quantity,x?.unit,x?.name].filter(Boolean).join(' '))+'</div>').join('')
   :esc(ingredients||'');
 const description=cleanHtml(r.description||'');
 const method=cleanHtml(r.method||'');
 const tags=[...(r.cuisine||r.country||r.region?[r.cuisine||r.country||r.region]:[]),...(Array.isArray(r.diet)?r.diet:(r.diet?[r.diet]:[])),...(Array.isArray(r.dietary_tags)?r.dietary_tags:(r.dietary_tags?[r.dietary_tags]:[]))].filter(Boolean);
 d.querySelector('.cc-recipe-detail-card').innerHTML='<button type="button" class="cc-recipe-detail-close" aria-label="Close">×</button><p class="eyebrow">COOKING CONFIDENTIAL · RECIPE</p><h2>'+esc(r.name||'Recipe')+'</h2>'+(tags.length?'<div class="cc-recipe-detail-tags">'+tags.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div>':'')+(description?'<section><h4>Description</h4><div class="cc-recipe-rich">'+description+'</div></section>':'')+'<section><h4>Ingredients</h4><div class="cc-recipe-rich">'+(ingredientHtml||'—')+'</div></section><section><h4>Method</h4><div class="cc-recipe-rich">'+(method||'—')+'</div></section>';
 if(!document.querySelector('#ccRecipeDetailStyles')){const s=document.createElement('style');s.id='ccRecipeDetailStyles';s.textContent='#ccRecipeDetailDialog{width:min(900px,96vw);max-width:96vw;max-height:88vh;border:1px solid var(--line);border-radius:18px;padding:0;background:var(--card);color:var(--ink);box-shadow:0 20px 70px #0004}#ccRecipeDetailDialog::backdrop{background:rgba(35,28,22,.48)}#ccRecipeDetailDialog .cc-recipe-detail-card{position:relative;max-height:88vh;overflow:auto;padding:30px 36px;font-family:Georgia,"Times New Roman",serif;line-height:1.55}#ccRecipeDetailDialog .cc-recipe-detail-close{position:sticky;float:right;top:0;border:1px solid var(--line);border-radius:8px;background:var(--paper);width:36px;height:36px;font-size:23px;cursor:pointer}#ccRecipeDetailDialog h2{font:700 26px Georgia,serif;margin:8px 0 18px}#ccRecipeDetailDialog section{margin:22px 0}#ccRecipeDetailDialog section h4{font:700 11px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:var(--accent);margin:0 0 9px}#ccRecipeDetailDialog .cc-recipe-rich{font:15px/1.6 Georgia,"Times New Roman",serif;white-space:normal}#ccRecipeDetailDialog .cc-recipe-rich p{margin:0 0 9px}#ccRecipeDetailDialog .cc-recipe-rich ul,#ccRecipeDetailDialog .cc-recipe-rich ol{padding-left:24px;margin:6px 0}#ccRecipeDetailDialog .cc-recipe-detail-tags{display:flex;flex-wrap:wrap;gap:6px}#ccRecipeDetailDialog .cc-recipe-detail-tags span{border-radius:20px;background:#f2eee7;padding:3px 8px;font:10px Arial,sans-serif;text-transform:uppercase;color:#655b50}@media(max-width:600px){#ccRecipeDetailDialog .cc-recipe-detail-card{padding:22px 18px}}';document.head.appendChild(s)}
 d.querySelector('.cc-recipe-detail-close').onclick=()=>d.close();
 if(!d.open)d.showModal();
}
async function showOriginal(menu){
 if(!menu.original_file_path)return window.ccShowError('No original upload is attached to this menu.','Original unavailable');
 const name=menu.original_file_name||'Original menu';let url;try{const q=await supabase.storage.from('cooking-confidential').createSignedUrl(menu.original_file_path,900);if(q.error||!q.data?.signedUrl)throw Error(q.error?.message||'Could not open original file');url=q.data.signedUrl}catch(e){return window.ccShowError(e.message,'Could not open original menu')}
 const lower=name.toLowerCase(),d=ensureDialog();
 if(lower.endsWith('.docx')){
   try{
     const blob=await fetch(url).then(r=>r.blob());
     const bytes=await blob.arrayBuffer();
     d.querySelector('#ccMenuEditorContent').innerHTML='<button class="close" id="ccOriginalBack">×</button><div class="cc-menu-dialog-title"><p class="eyebrow">ORIGINAL MENU</p><h2>'+esc(name)+'</h2></div><div class="cc-menu-original-viewer" id="ccDocxOriginalViewer"><p class="small-note">Loading original document…</p></div><div id="ccDocxOriginalStyles" hidden></div><div class="cc-menu-original-actions"><a class="secondary" href="'+esc(url)+'" target="_blank" rel="noopener">Open original file</a></div>';
     if(!d.open)d.showModal();
     const viewer=d.querySelector('#ccDocxOriginalViewer');
     try{
       const mod=await import('https://esm.sh/docx-preview@0.4.1?bundle');
       await mod.renderAsync(bytes,viewer,d.querySelector('#ccDocxOriginalStyles'),{className:'ccDocx',inWrapper:true,breakPages:true,ignoreLastRenderedPageBreak:false});
     }catch(previewError){
       viewer.innerHTML='<p class="small-note">The in-app Word preview could not be rendered. Use <strong>Open original file</strong> above to view the unchanged document.</p>';
     }
     d.querySelector('#ccOriginalBack').onclick=()=>openEditor(menu);
     return;
   }catch(e){return window.ccShowError(e.message||'Could not render the original DOCX.','Could not open original menu')}
 }
 if(/\.(png|jpe?g|webp|gif)$/i.test(name)){d.querySelector('#ccMenuEditorContent').innerHTML='<button class="close" id="ccOriginalBack">×</button><div class="cc-menu-dialog-title"><p class="eyebrow">ORIGINAL MENU</p><h2>'+esc(name)+'</h2></div><div class="original-viewer"><img class="original-image" src="'+esc(url)+'" alt="Original menu"></div>';if(!d.open)d.showModal();d.querySelector('#ccOriginalBack').onclick=()=>openEditor(menu);return}
 if(lower.endsWith('.pdf')){d.querySelector('#ccMenuEditorContent').innerHTML='<button class="close" id="ccOriginalBack">×</button><p class="eyebrow">ORIGINAL MENU</p><h2>'+esc(name)+'</h2></div><iframe class="original-pdf" title="Original menu PDF" src="'+esc(url)+'"></iframe>';if(!d.open)d.showModal();d.querySelector('#ccOriginalBack').onclick=()=>openEditor(menu);return}
 d.querySelector('#ccMenuEditorContent').innerHTML='<button class="close" id="ccOriginalBack">×</button><p class="eyebrow">ORIGINAL MENU</p><h2>'+esc(name)+'</h2><p class="small-note">Original uploaded file — retained unchanged.</p><p><a class="primary" href="'+esc(url)+'" target="_blank" rel="noopener">Open original file</a></p>';d.showModal();d.querySelector('#ccOriginalBack').onclick=()=>openEditor(menu)
}
let menuPdfLibrariesPromise=null;
async function menuPdfLibraries(){
 if(!menuPdfLibrariesPromise){
   menuPdfLibrariesPromise=Promise.all([
     import('https://esm.sh/jspdf@2.5.2?bundle'),
     import('https://esm.sh/html2canvas@1.4.1?bundle')
   ]).then(([pdfMod,canvasMod])=>({jsPDF:pdfMod.jsPDF||pdfMod.default,html2canvas:canvasMod.default||canvasMod}));
 }
 return menuPdfLibrariesPromise;
}
function buildMenuPdfPage(menu,doc){
 const wrap=document.createElement('div');
 wrap.style.cssText='position:fixed;left:-10000px;top:0;width:794px;background:#fff;color:#111;z-index:-1;box-sizing:border-box;padding:38px 42px;font-family:Georgia,"Times New Roman",serif;';
 const header=document.createElement('div');
 header.style.cssText='text-align:center;margin:0 0 24px;';
 const title=document.createElement('div');
 title.textContent=menu?.name||'Menu';
 title.style.cssText='font:700 30px Georgia,"Times New Roman",serif;margin:0 0 7px;';
 header.appendChild(title);
 const meta=[menu?.occasion,formatMenuDate(menu?.menu_date||'')].filter(Boolean).join(' · ');
 if(meta){const m=document.createElement('div');m.textContent=meta;m.style.cssText='font:13px Arial,sans-serif;color:#666;line-height:1.4;';header.appendChild(m)}
 wrap.appendChild(header);
 const body=document.createElement('div');
 body.style.cssText='font:16px/1.45 Georgia,"Times New Roman",serif;';
 body.innerHTML=(doc.blocks||[]).map(blockMarkup).join('');
 body.querySelectorAll('.cc-block-controls').forEach(x=>x.remove());
 body.querySelectorAll('.cc-menu-block').forEach(el=>{
   el.style.position='static';el.style.minHeight='0';el.style.padding='0';el.style.margin='0 0 11px';el.style.borderRadius='0';
 });
 body.querySelectorAll('.cc-divider').forEach(el=>{el.style.borderTop='1px solid #aaa';el.style.height='1px';el.style.margin='16px 0';el.style.padding='0'});
 wrap.appendChild(body);
 document.body.appendChild(wrap);
 return wrap;
}
async function generateMenuPdfFile(menu,content=null){
 const doc=content?.querySelector ? await collectDocument() : docFromMenu(menu);
 const {jsPDF,html2canvas}=await menuPdfLibraries();
 const node=buildMenuPdfPage(menu,doc);
 try{
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const canvas=await html2canvas(node,{backgroundColor:'#fff',scale:2,useCORS:true,logging:false,windowWidth:794});
   const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
   const margin=10, pageW=210, pageH=297, imageW=pageW-margin*2, imageH=pageH-margin*2;
   const slicePx=Math.max(1,Math.floor(canvas.width*(imageH/imageW)));
   let y=0,page=0;
   while(y<canvas.height){
     const h=Math.min(slicePx,canvas.height-y);
     const slice=document.createElement('canvas');slice.width=canvas.width;slice.height=h;
     const ctx=slice.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,slice.width,slice.height);
     ctx.drawImage(canvas,0,y,canvas.width,h,0,0,canvas.width,h);
     if(page)pdf.addPage();
     const renderedH=imageW*(h/canvas.width);
     pdf.addImage(slice.toDataURL('image/jpeg',0.92),'JPEG',margin,margin,imageW,renderedH,undefined,'FAST');
     y+=h;page++;
   }
   const safe=(String(menu?.name||'Menu').replace(/[^a-z0-9]+/gi,'-').replace(/^-+|-+$/g,'')||'Menu');
   return new File([pdf.output('blob')],safe+'.pdf',{type:'application/pdf'});
 }finally{node.remove()}
}
function recipeRichHtml(value){
 if(value==null)return '';
 if(typeof value==='object'&&!Array.isArray(value)){
   if(typeof value.html==='string')return cleanHtml(value.html);
   if(typeof value.text==='string')return '<p>'+esc(value.text)+'</p>';
   return '<p>'+esc(JSON.stringify(value))+'</p>';
 }
 if(Array.isArray(value)){
   return '<ul>'+value.map(item=>{
     const line=typeof item==='string'?item:[item?.quantity,item?.unit,item?.name].filter(Boolean).join(' ');
     return line?'<li>'+esc(line)+'</li>':'';
   }).join('')+'</ul>';
 }
 const raw=String(value);
 if(/<\/?[a-z][^>]*>/i.test(raw))return cleanHtml(raw);
 return raw.split(/\r?\n/).map(line=>line.trim()?'<p>'+esc(line)+'</p>':'').join('');
}
function buildRecipePdfPage(recipe,index,total){
 const page=document.createElement('div');
 page.style.cssText='width:794px;min-height:1123px;box-sizing:border-box;padding:38px 48px 48px;background:#fff;color:#24231f;font-family:Georgia,"Times New Roman",serif;';
 const brand=document.createElement('div');
 brand.style.cssText='display:flex;align-items:center;gap:10px;border-bottom:1px solid #ddd6ca;padding-bottom:14px;font:13px Arial,sans-serif;color:#555;margin-bottom:30px;';
 brand.innerHTML='<span style="width:30px;height:30px;border:1px solid #9b3f2f;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#9b3f2f;font-size:10px;font-weight:bold">CC</span><strong>Cooking Confidential</strong><span style="margin-left:auto;color:#9b3f2f;letter-spacing:2px;font-size:10px">RECIPE '+index+' / '+total+'</span>';
 page.appendChild(brand);
 const h=document.createElement('h1');h.textContent=recipe.name||'Untitled recipe';h.style.cssText='font:normal 34px/1.15 Georgia,serif;margin:0 0 10px;color:#24231f;';page.appendChild(h);
 const meta=[recipe.cuisine,recipe.course,recipe.recipe_type].filter(Boolean).join(' · ');
 if(meta){const m=document.createElement('div');m.textContent=meta;m.style.cssText='font:12px Arial,sans-serif;color:#777;margin-bottom:10px';page.appendChild(m)}
 const tags=[recipe.diet,recipe.dietary_tags,recipe.free_from,recipe.lifestyle].flatMap(v=>Array.isArray(v)?v:(v?[v]:[])).map(v=>String(v||'').trim()).filter(Boolean);
 if(tags.length){const t=document.createElement('div');t.textContent=[...new Set(tags)].join(' · ');t.style.cssText='font:10px Arial,sans-serif;color:#655b50;background:#f2eee7;border-radius:12px;padding:6px 10px;display:inline-block;margin:0 0 20px';page.appendChild(t)}
 const addSection=(label,value)=>{
   const html=recipeRichHtml(value);if(!html.trim())return;
   const section=document.createElement('section');section.style.cssText='margin:18px 0 0;break-inside:auto;';
   const title=document.createElement('h2');title.textContent=label;title.style.cssText='font:700 11px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#9b3f2f;border-bottom:1px solid #eee7df;padding-bottom:7px;margin:0 0 10px;';
   const content=document.createElement('div');content.innerHTML=html;content.style.cssText='font:15px/1.55 Georgia,"Times New Roman",serif;color:#29231e;';
   content.querySelectorAll('p').forEach(p=>{p.style.margin='0 0 8px'});
   content.querySelectorAll('li').forEach(li=>{li.style.marginBottom='5px'});
   content.querySelectorAll('ul,ol').forEach(list=>{list.style.paddingLeft='25px';list.style.margin='5px 0 12px'});
   section.append(title,content);page.appendChild(section);
 };
 addSection('Description',recipe.description);
 addSection('Ingredients',recipe.ingredients);
 addSection('Method',recipe.method);
 addSection('My notes',recipe.personal_notes||recipe.notes);
 const foot=document.createElement('div');foot.textContent='Cooking Confidential · Good Food Well Remembered';foot.style.cssText='margin-top:38px;padding-top:10px;border-top:1px solid #ddd6ca;font:10px Arial,sans-serif;color:#888';page.appendChild(foot);
 // html2canvas clones the live document into an iframe; attach each recipe page first.
 page.style.position='fixed';page.style.left='-10000px';page.style.top='0';page.style.zIndex='-1';
 document.body.appendChild(page);
 return page;
}
async function generateMenuAndRecipesPdfFile(menu,content=null,onStage=()=>{}){
 onStage('Reading the menu');
 if(!menu?.id)throw new Error('The saved menu ID is missing.');
 const docData=content?.querySelector?await collectDocument():docFromMenu(menu);
 if(!Array.isArray(docData?.blocks))throw new Error('The saved menu content could not be read.');
 onStage('Loading linked recipes');
 const linked=await supabase.from('cc_menu_items').select('sort_order,custom_label,section,recipe_id').eq('menu_id',menu.id).order('sort_order');
 if(linked.error)throw new Error('Could not load the recipes linked to this menu: '+linked.error.message);
 const items=linked.data||[];
 const ids=[...new Set(items.map(x=>Number(x.recipe_id)).filter(Number.isFinite))];
 let recipes=[];
 if(ids.length){
   onStage('Loading recipe details');
   const result=await supabase.from('cc_recipes').select('*').in('id',ids);
   if(result.error)throw new Error('Could not load the linked recipe details: '+result.error.message);
   const byId=new Map((result.data||[]).map(r=>[Number(r.id),r]));
   recipes=items.map(item=>{const recipe=byId.get(Number(item.recipe_id));return recipe?{...recipe,name:item.custom_label||recipe.name}:null}).filter(Boolean);
   if(recipes.length!==ids.length)throw new Error('Some linked recipes could not be found. Linked: '+ids.length+'; loaded: '+recipes.length+'.');
 }
 onStage('Preparing PDF tools');
 const {jsPDF,html2canvas}=await menuPdfLibraries();
 if(typeof jsPDF!=='function'||typeof html2canvas!=='function')throw new Error('The PDF libraries did not load correctly. Please check the browser connection and try again.');
 const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 const margin=10,pageW=210,imageW=pageW-margin*2,imageH=277;
 const addCanvas=canvas=>{
   if(!canvas||!canvas.width||!canvas.height)throw new Error('A PDF page was rendered as an empty image.');
   const slicePx=Math.max(1,Math.floor(canvas.width*(imageH/imageW)));
   let y=0,first=true;
   while(y<canvas.height){
     const h=Math.min(slicePx,canvas.height-y);
     const slice=document.createElement('canvas');slice.width=canvas.width;slice.height=h;
     const ctx=slice.getContext('2d');if(!ctx)throw new Error('Could not create the PDF page canvas.');
     ctx.fillStyle='#fff';ctx.fillRect(0,0,slice.width,slice.height);
     ctx.drawImage(canvas,0,y,canvas.width,h,0,0,canvas.width,h);
     if(!first)pdf.addPage();
     const renderedH=imageW*(h/canvas.width);
     pdf.addImage(slice.toDataURL('image/jpeg',0.92),'JPEG',margin,margin,imageW,renderedH,undefined,'FAST');
     first=false;y+=h;
   }
 };
 onStage('Rendering menu pages');
 const menuNode=buildMenuPdfPage(menu,docData);
 try{
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   addCanvas(await html2canvas(menuNode,{backgroundColor:'#fff',scale:2,useCORS:true,logging:false,windowWidth:794}));
 }finally{menuNode.remove()}
 for(let i=0;i<recipes.length;i++){
   onStage('Rendering recipe '+(i+1)+' of '+recipes.length);
   const node=buildRecipePdfPage(recipes[i],i+1,recipes.length);
   try{
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     pdf.addPage();
     addCanvas(await html2canvas(node,{backgroundColor:'#fff',scale:2,useCORS:true,logging:false,windowWidth:794}));
   }finally{node.remove()}
 }
 onStage('Finalising PDF');
 const safe=String(menu?.name||'Menu').replace(/[^a-z0-9]+/gi,'-').replace(/^-+|-+$/g,'')||'Menu';
 return new File([pdf.output('blob')],safe+'-menu-and-recipes.pdf',{type:'application/pdf'});
}
async function shareMenuWithRecipes(menu,content=null){
 let stage='Starting PDF creation';
 try{
   const file=await generateMenuAndRecipesPdfFile(menu,content,value=>{stage=value});
   // Do not invoke the operating-system share sheet. Let the user preview in-browser or download.
   await showMenuShareReady(menu,file);
 }catch(error){
   const detail=error?.message||String(error||'Unknown error');
   const name=error?.name&&error.name!=='Error'?' ('+error.name+')':'';
   console.error('Cooking Confidential menu and recipes PDF failed during '+stage+':',error);
   window.ccShowError('Failed during: '+stage+'. '+detail+name,'PDF creation failed');
 }
}
async function showMenuShareReady(menu,file){
 const existing=document.querySelector('#ccMenuShareDialog');if(existing)existing.remove();
 const url=URL.createObjectURL(file);
 const d=document.createElement('dialog');d.id='ccMenuShareDialog';
 d.style.cssText='width:min(960px,calc(100vw - 28px));max-width:960px;height:min(88vh,900px);max-height:88vh;padding:0;border:0;border-radius:16px;background:#fff;box-shadow:0 18px 60px rgba(30,20,10,.25);';
 d.innerHTML='<div style="height:100%;display:flex;flex-direction:column;background:#fff;border-radius:16px;overflow:hidden"><div style="display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid #ddd6ca;flex-wrap:wrap"><div style="flex:1;min-width:180px"><p class="eyebrow" style="margin:0 0 4px">COOKING CONFIDENTIAL</p><h2 style="font:normal 22px Georgia,serif;margin:0">Menu + Recipes</h2></div><a class="secondary" id="ccMenuPdfOpen" href="'+url+'" target="_blank" rel="noopener" style="text-decoration:none;padding:10px 14px;border-radius:8px">Open in browser tab ↗</a><a class="primary" id="ccMenuPdfDownload" href="'+url+'" download="'+String(file.name).replace(/["<>]/g,'')+'" style="text-decoration:none;padding:10px 14px;border-radius:8px">Download</a><button type="button" id="ccMenuShareClose" aria-label="Close PDF preview" style="display:inline-flex!important;align-items:center;justify-content:center;gap:7px;min-width:112px;height:42px;padding:0 14px;border:1px solid #b9afa3!important;border-radius:8px!important;background:#f3efe8!important;color:#29231f!important;font:600 14px Arial,sans-serif!important;line-height:1!important;opacity:1!important;visibility:visible!important;position:static!important;cursor:pointer;box-shadow:none!important;z-index:2">× <span>Close</span></button></div><iframe title="Menu and linked recipes PDF preview" src="'+url+'" style="display:block;flex:1;width:100%;min-height:300px;border:0;background:#f3f1ed"></iframe></div>';
 document.body.appendChild(d);
 const close=()=>{try{d.close()}catch{};d.remove();setTimeout(()=>URL.revokeObjectURL(url),600000)};
 d.querySelector('#ccMenuShareClose').onclick=close;
 d.addEventListener('cancel',close,{once:true});d.showModal();
}
async function shareMenu(menu,content=null){
 try{
   const file=await generateMenuPdfFile(menu,content);
   if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
     try{await navigator.share({title:menu.name||'Cooking Confidential menu',files:[file]});return}
     catch(e){if(e.name==='AbortError')return}
   }
   await showMenuShareReady(menu,file);
 }catch(e){console.error('Cooking Confidential menu PDF:',e);window.ccShowError(e.message||'Could not create the menu PDF.','Could not share menu')}
}
async function extractMenu(file){
 const name=file.name||'Imported menu';const lower=name.toLowerCase();
 if(lower.endsWith('.docx')){
   const bytes=await file.arrayBuffer();
   const out=await mammoth.convertToHtml({arrayBuffer:bytes});
   const html=await applyDocxParagraphAlignment(out.value,bytes);
   return htmlToBlocks(html)
 }
 if(lower.endsWith('.txt'))return textToBlocks(await file.text());
 if(lower.endsWith('.pdf')){
   try{
     const pdfjs=await import('https://esm.sh/pdfjs-dist@4.4.168/legacy/build/pdf.mjs');
     const data=new Uint8Array(await file.arrayBuffer());const pdf=await pdfjs.getDocument({data}).promise;let text='';
     for(let i=1;i<=pdf.numPages;i++){const p=await pdf.getPage(i);const c=await p.getTextContent();text+=c.items.map(x=>x.str||'').join(' ')+'\\n'}
     return textToBlocks(text)
   }catch(e){return [{type:'line',html:esc('PDF uploaded. The original is preserved; please enter the menu text here if automatic extraction is unavailable.')}]} 
 }
 if(file.type.startsWith('image/'))return [{type:'line',html:esc('Image menu uploaded. The original is preserved; please type or paste the menu text here.')}];
 throw new Error('Please upload a DOCX, PDF, TXT or image menu.');
}
async function uploadExisting(){
 const d=ensureDialog();styles();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return window.ccShowError('Please sign in again.','Sign-in required');
 const renderUploadLibrary=async()=>{
   const pending=await supabase.from('cc_menus').select('id,name,created_at,original_file_path,original_file_name,original_mime_type,status,document,content,menu_date,guest_count,occasion,is_favourite').not('original_file_path','is',null).eq('status','draft').order('created_at',{ascending:false});
   const rows=pending.error?[]:(pending.data||[]);
   const htmlRows=rows.length?rows.map(m=>'<div class="cc-menu-upload-item"><div><strong>'+esc(m.name||m.original_file_name||'Untitled menu')+'</strong><div class="meta">'+esc(m.original_file_name||'Original file')+(m.created_at?' · '+new Date(m.created_at).toLocaleDateString():'')+'</div></div><div class="cc-menu-upload-actions"><button type="button" class="primary-action" data-upload-review="'+m.id+'">Review</button><button type="button" data-upload-delete="'+m.id+'">Delete</button></div></div>').join(''):'<div class="empty compact">No uploaded menus yet.</div>';
   d.querySelector('#ccMenuEditorContent').innerHTML='<button class="close" type="button" id="ccMenuUploadClose">×</button><p class="eyebrow">UPLOAD MENU</p><h2>Uploaded Menus</h2><p class="small-note">Choose a menu file to add it to your library.</p><div class="cc-menu-upload-note"><label class="primary" style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;padding:10px 14px;border-radius:8px">＋ Choose menu file<input id="ccMenuUploadFile" type="file" multiple accept=".docx,.pdf,.txt,.png,.jpg,.jpeg,.webp" style="display:none"></label><span id="ccMenuUploadStatus" class="small-note" style="margin-left:14px"></span></div><h3 style="margin-top:36px;padding-top:8px">Uploaded menus</h3><div class="cc-menu-upload-list" id="ccMenuUploadList">'+htmlRows+'</div>';
   d.showModal();
   d.querySelector('#ccMenuUploadClose').onclick=()=>d.close();
   d.querySelector('#ccMenuUploadFile').onchange=async e=>{
     const files=[...e.target.files||[]];if(!files.length)return;
     const status=d.querySelector('#ccMenuUploadStatus');status.textContent='Uploading…';
     for(const file of files){
       const safeName=file.name.replace(/[^a-zA-Z0-9._-]+/g,'_');
       const path='menu-originals/'+user.id+'/'+Date.now()+'-'+safeName;
       const up=await supabase.storage.from('cooking-confidential').upload(path,file,{contentType:file.type||'application/octet-stream',cacheControl:'86400',upsert:false});
       if(up.error){status.textContent=up.error.message;continue}
       let blocks;try{blocks=await extractMenu(file)}catch(err){await supabase.storage.from('cooking-confidential').remove([path]);status.textContent=err.message;continue}
       const documentData={version:1,blocks};
       const payload={name:file.name.replace(/\.[^.]+$/,''),menu_date:null,guest_count:null,occasion:null,content:JSON.stringify(documentData),document:documentData,original_file_path:path,original_file_name:file.name,original_mime_type:file.type||null,is_favourite:false,visibility:'private',created_by:user.id,status:'draft'};
       const ins=await supabase.from('cc_menus').insert(payload);
       if(ins.error){await supabase.storage.from('cooking-confidential').remove([path]);status.textContent='Could not save '+file.name+': '+ins.error.message;continue}
     }
     status.textContent='Upload complete.';
     await window.ccReloadMenus?.();
     await renderUploadLibrary();
   };
   d.querySelectorAll('[data-upload-review]').forEach(b=>b.onclick=async()=>{const q=await supabase.from('cc_menus').select('*').eq('id',Number(b.dataset.uploadReview)).single();const m=q.data;if(m){d.close();await openEditor(m,{sourceLabel:m.original_file_name||''})}});
   d.querySelectorAll('[data-upload-delete]').forEach(b=>b.onclick=async()=>{const q0=await supabase.from('cc_menus').select('id,original_file_path').eq('id',Number(b.dataset.uploadDelete)).single();const m=q0.data;if(!m||!(await ccConfirm('Delete this uploaded menu?','Delete uploaded menu','Delete')))return;if(m.original_file_path)await supabase.storage.from('cooking-confidential').remove([m.original_file_path]);const q=await supabase.from('cc_menus').delete().eq('id',m.id);if(q.error)return window.ccShowError(q.error.message,'Could not delete menu');await window.ccReloadMenus?.();renderUploadLibrary()});
 };
 renderUploadLibrary();
}
function newBlank(){openEditor({name:'',menu_date:'',guest_count:null,occasion:'',document:{version:1,blocks:[{type:'line',html:''}]},is_favourite:false},{newMenu:true})}
async function showMenu(menu){
 const d=document.querySelector('#ccMenuViewDialog')||document.createElement('dialog');
 d.id='ccMenuViewDialog';d.className='cc-menu-view-dialog';
 const source=docFromMenu(menu);let blocks=Array.isArray(source.blocks)?source.blocks:[];
 // Use the relational menu-item list as the authoritative recipe-link index.
 // This also repairs older/build-generated document lines that contain a name but no anchor.
 let menuItems=[];
 if(menu.id){
   const linked=await supabase.from('cc_menu_items').select('sort_order,custom_label,section,recipe_id').eq('menu_id',menu.id).order('sort_order');
   if(!linked.error)menuItems=linked.data||[];
 }
 const documentRecipeIds=blocks.flatMap(b=>{
   if(b.type==='divider')return [];
   const node=document.createElement('div');node.innerHTML=String(b.html||'');
   return [...node.querySelectorAll('a[data-recipe-id],a[href*="#recipe-"]')].map(a=>Number(a.dataset.recipeId||((a.getAttribute('href')||'').match(/#recipe-(\d+)/)||[])[1])).filter(Boolean);
 });
 for(const id of documentRecipeIds)if(!menuItems.some(x=>Number(x.recipe_id)===id))menuItems.push({recipe_id:id,custom_label:null,section:null,sort_order:menuItems.length});
 const recipeIds=[...new Set(menuItems.map(x=>Number(x.recipe_id)).filter(Boolean))];
 let recipeById=new Map();
 if(recipeIds.length){
   const fetched=await supabase.from('cc_recipes').select('id,name,description,cuisine,country,region,diet,dietary_tags').in('id',recipeIds);
   if(!fetched.error)recipeById=new Map((fetched.data||[]).map(r=>[Number(r.id),r]));
 }
 if(!blocks.length&&menuItems.length){
   blocks=menuItems.map(x=>({type:'line',html:'<a href="#recipe-'+x.recipe_id+'" data-recipe-id="'+x.recipe_id+'">'+esc(x.custom_label||recipeById.get(Number(x.recipe_id))?.name||'Recipe')+'</a>'}));
 }
 const recipeTags=r=>{
   const raw=[r?.diet,r?.dietary_tags].flatMap(v=>Array.isArray(v)?v:(v?[v]:[]));
   return [...new Set(raw.map(x=>String(x||'').trim()).filter(Boolean))];
 };
 const plainDescription=value=>{
   const node=document.createElement('div');node.innerHTML=String(value||'').replace(/<\/?[a-z][^>]*>/gi,' ');
   return (node.textContent||'').replace(/\s+/g,' ').trim();
 };
 const enrichedBlocks=blocks.map(b=>{
   if(b.type==='divider')return b;
   const clean=cleanHtml(String(b.html||''));const probe=document.createElement('div');probe.innerHTML=clean;
   let id=Number(probe.querySelector('a[data-recipe-id]')?.dataset.recipeId||((probe.querySelector('a[href*="#recipe-"]')?.getAttribute('href')||'').match(/#recipe-(\d+)/)||[])[1])||0;
   let item=menuItems.find(x=>Number(x.recipe_id)===id);
   if(!item){
     const visible=(probe.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();
     item=menuItems.find(x=>{
       const name=String(x.custom_label||recipeById.get(Number(x.recipe_id))?.name||'').trim().toLowerCase();
       return name&&(visible===name||visible.startsWith(name+' ')||visible.startsWith(name+' -'));
     });
     if(item)id=Number(item.recipe_id);
   }
   const recipe=recipeById.get(id);if(!item||!recipe)return b;
   const recipeName=String(item.custom_label||recipe.name||'Recipe');
   const cuisine=String(recipe.cuisine||recipe.country||recipe.region||'').trim();
   const tags=recipeTags(recipe);
   const meta=[...(cuisine?[cuisine]:[]),...tags].map(v=>'<span>'+esc(v)+'</span>').join('');
   const description=plainDescription(recipe.description);
   return {type:'line',html:'<p class="cc-menu-recipe-line"><a href="#recipe-'+id+'" data-recipe-id="'+id+'">'+esc(recipeName)+'</a>'+(meta?'<span class="cc-menu-recipe-meta">'+meta+'</span>':'')+(description?'<span class="cc-menu-recipe-description">'+esc(description)+'</span>':'')+'</p>'};
 });
 blocks=enrichedBlocks;
 const body=blocks.map(b=>{
   if(b.type==='divider')return '<hr class="cc-menu-view-divider">';
   const html=cleanHtml(String(b.html||'')).replace(/↑\s*↓\s*×/g,'').trim();
   if(!html||/^<br\s*\/?\s*>$/i.test(html))return '';
   const probe=document.createElement('div');probe.innerHTML=html;
   const label=(probe.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();
   const courseLabels=new Set(['starter','starters','appetizer','appetizers','appetiser','appetisers','main','mains','main course','main courses','entree','entrée','dessert','desserts','soup','soups','salad','salads','side','sides','bread','snack','snacks','breakfast','brunch']);
   const kind=courseLabels.has(label)&&!probe.querySelector('a')?'cc-menu-view-course':(probe.querySelector('a[data-recipe-id]')?'cc-menu-view-recipe':'');
   return '<div class="cc-menu-view-line '+kind+'">'+html+'</div>';
 }).join('');
 const date=formatMenuDate(menu.menu_date||'');
 d.innerHTML='<header class="cc-menu-view-head"><button type="button" class="cc-menu-view-close" aria-label="Close">×</button><p class="eyebrow">COOKING CONFIDENTIAL · MENU</p><h2>'+esc(menu.name||'Menu')+'</h2><div class="cc-menu-view-meta">'+(menu.occasion?esc(menu.occasion):'')+(menu.occasion&&date?' · ':'')+esc(date)+'</div></header><main class="cc-menu-view-body">'+(body||'<p class="small-note">This menu has no saved menu lines.</p>')+'</main><footer class="cc-menu-view-actions"><button type="button" class="secondary cc-favourite-toggle" data-view-fav aria-label="'+(menu.is_favourite?'Remove from favourites':'Add to favourites')+'" title="'+(menu.is_favourite?'Remove from favourites':'Add to favourites')+'">'+(menu.is_favourite?'♥':'♡')+'</button><button type="button" class="secondary" data-view-share aria-label="Share menu" title="Share menu">↗</button><button type="button" class="secondary" data-view-print aria-label="Print menu" title="Print menu">🖨️</button><button type="button" class="primary" data-view-print-recipes>Menu + Recipes</button><button type="button" class="primary" data-view-edit>Edit menu</button></footer>';
 if(!d.isConnected)document.body.appendChild(d);
 d.querySelector('.cc-menu-view-close').onclick=()=>d.close();
 d.querySelector('[data-view-fav]').onclick=async()=>{
   const next=!menu.is_favourite;
   const result=await supabase.from('cc_menus').update({is_favourite:next}).eq('id',menu.id).select('id,is_favourite').single();
   if(result.error)return window.ccShowError?.(result.error.message,'Could not update favourite');
   menu.is_favourite=Boolean(result.data?.is_favourite);
   const cached=(window.ccMenus||[]).find(x=>Number(x.id)===Number(menu.id));
   if(cached)cached.is_favourite=menu.is_favourite;
   d.querySelector('[data-view-fav]').textContent=menu.is_favourite?'♥':'♡';d.querySelector('[data-view-fav]').setAttribute('aria-label',menu.is_favourite?'Remove from favourites':'Add to favourites');d.querySelector('[data-view-fav]').title=menu.is_favourite?'Remove from favourites':'Add to favourites';
   window.ccRenderMenus?.();
 };
 d.querySelector('[data-view-share]').onclick=()=>shareMenu(menu);
 d.querySelector('[data-view-print]').onclick=()=>printMenuDocument(menu);
 d.querySelector('[data-view-print-recipes]').onclick=()=>shareMenuWithRecipes(menu);
 d.querySelector('[data-view-edit]').onclick=()=>{d.close();openEditor(menu)};
 d.querySelector('.cc-menu-view-body').querySelectorAll('a[data-recipe-id]').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const id=Number(link.dataset.recipeId);const recipeTab=window.open('about:blank','_blank');if(!recipeTab){window.ccShowError?.('Please allow pop-ups for Cooking Confidential to open a linked recipe in a new tab.','Pop-up blocked');return}if(window.ccOpenRecipePrintWindow)window.ccOpenRecipePrintWindow(id,recipeTab);else{recipeTab.close();window.ccShowError?.('The recipe viewer is still loading. Please try again.','Recipe viewer unavailable')}}));
 if(!d.open)d.showModal();
}
function menuActions(){
 document.querySelectorAll('.menu-card').forEach(card=>{
   if(card.dataset.ccViewBound)return;
   card.dataset.ccViewBound='1';card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','View menu '+(card.querySelector('h3')?.textContent||''));
   const open=()=>{const id=Number(card.querySelector('[data-menu-action]')?.dataset.id);const menu=(window.ccMenus||[]).find(x=>Number(x.id)===id);if(menu)showMenu(menu)};
   card.addEventListener('click',e=>{if(e.target.closest('button,a,input,select'))return;open()});
   card.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target===card){e.preventDefault();open()}});
 });
 document.querySelectorAll('[data-menu-action]').forEach(b=>{if(b.dataset.ccBound)return;b.dataset.ccBound='1';b.onclick=async e=>{e.preventDefault();e.stopPropagation();const id=Number(b.dataset.id);const m=(window.ccMenus||[]).find(x=>Number(x.id)===id);if(!m)return;if(b.dataset.menuAction==='open'||b.dataset.menuAction==='edit')return openEditor(m);if(b.dataset.menuAction==='original')return showOriginal(m);if(b.dataset.menuAction==='print')return window.ccMenuEditor?.printMenu?.(m);if(b.dataset.menuAction==='share')return window.ccMenuEditor?.shareMenu?.(m);if(b.dataset.menuAction==='saveas')return openEditor(m).then(()=>setTimeout(()=>document.querySelector('#ccMenuSaveAs')?.click(),100));if(b.dataset.menuAction==='fav'){const next=!m.is_favourite;const q=await supabase.from('cc_menus').update({is_favourite:next}).eq('id',m.id).select('id,is_favourite').single();if(q.error)return window.ccShowError(q.error.message,'Could not update favourite');m.is_favourite=Boolean(q.data?.is_favourite);window.ccRenderMenus?.();}if(b.dataset.menuAction==='delete'){if(!confirm('Delete this menu permanently?'))return;const q=await supabase.from('cc_menus').delete().eq('id',m.id);if(q.error)return window.ccShowError(q.error.message,'Could not delete menu');await window.ccReloadMenus?.()}}})
}
function enhance(){
 styles();
 menuActions()
}
window.ccMenuEditor={openEditor,uploadExisting,newBlank,showOriginal,showMenu,printMenu:async menu=>printMenuDocument(menu),shareMenu:async menu=>shareMenu(menu)};
const obs=new MutationObserver(()=>enhance());obs.observe(document.body,{subtree:true,childList:true});enhance();
