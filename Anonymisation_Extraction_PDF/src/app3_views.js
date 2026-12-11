
/* =========================================================================
   ÉTATS DES MODULES (mémoire uniquement, effacés à la fermeture de l'onglet)
   ========================================================================= */
const M1={file:null,busy:false,cancel:false,pages:null,entities:[],filter:'',preview:'marked',mode:'label',format:'md',validated:false,forceOcr:false,pdfQ:'std',pdfCheck:false,pdfBusy:false,out:null};
const ME={model:null,dirty:false,ref:null,page:1,test:null,loading:false};
const MB={files:[],skipped:0,modelKey:'',busy:false,cancel:false,results:[],report:null,ocr:true};
const D={};
const slug=s=>fold(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'modele';

/* =========================================================================
   MODULE 1 — ANALYSE ET ANONYMISATION
   ========================================================================= */
async function anonAnalyze(){
  need('process.run');
  const file=M1.file;if(!file)return;
  Object.assign(M1,{busy:true,cancel:false,pages:null,entities:[],validated:false,out:null});
  OCR.reset();
  render();
  const st=(r,t)=>setProgress('anon-prog',r,t);
  try{
    const pages=[];
    if(/\.txt$/i.test(file.name)||file.type==='text/plain'){
      pages.push({n:1,method:'texte',text:await file.text(),conf:null});
    }else{
      st(null,'Ouverture du PDF…');
      const doc=await PDF.open(new Uint8Array(await file.arrayBuffer()));
      try{
        for(let n=1;n<=doc.numPages;n++){
          if(M1.cancel)throw new AppError('APP-CANCELLED','Annulé','Analyse annulée.');
          st((n-1)/doc.numPages,`Page ${n} / ${doc.numPages}…`);
          const c=await pageContent(doc,n,{forceOcr:M1.forceOcr,onStatus:t=>st((n-1)/doc.numPages,t)});
          pages.push({n,method:c.method,text:c.text||'',conf:c.conf,error:c.error,lay:c.lay||[],width:c.width,height:c.height,ocrMode:c.ocrMode,angle:c.angle});
          await sleep(0);
        }
      }finally{PDF.close(doc);}
    }
    st(1,'Détection des données personnelles…');
    M1.pages=pages;
    M1.entities=detectEntities(pages,effectiveRules());
    assignLabels(M1.entities,pages);
    M1.entities=M1.entities.filter(e=>e.occ>0);
    const ocrKo=pages.filter(p=>p.method==='ocr-indisponible').length;
    notify(`Analyse terminée : ${pages.length} page(s), ${M1.entities.length} donnée(s) détectée(s).`);
    if(ocrKo)notify(`${ocrKo} page(s) scannée(s) n’ont pas pu être lues : ${OCR.error?OCR.error.message+' '+OCR.error.action:'OCR indisponible.'}`,'warn');
    audit('ANON_ANALYZE',`${pages.length} pages`);
  }catch(e){if(toAppError(e).code==='APP-CANCELLED')notify('Analyse annulée.','warn');else fail(e);M1.pages=M1.pages||null;}
  finally{M1.busy=false;render();}
}
function anonRefresh(){assignLabels(M1.entities,M1.pages);M1.validated=false;render();}
async function anonAddEntity(value){
  const r=await formDialog({title:'Ajouter une donnée à anonymiser',intro:'Toutes les occurrences de cette valeur seront remplacées.',
    fields:[{name:'value',label:'Valeur exacte',required:true,value:value||'',max:200},{name:'type',label:'Type',type:'select',value:'PERSONNE',options:Object.entries(DCP_TYPES)}],submit:'Ajouter',
    onSubmit:async v=>{
      if(cleanVal(v.value).length<2)return 'Valeur trop courte.';
      if(!M1.pages.some(p=>spansFor(p.text,[{value:cleanVal(v.value),checked:true}],true).length))return 'Cette valeur n’apparaît pas dans le document.';
      if(M1.entities.some(e=>fold(e.value)===fold(cleanVal(v.value))&&e.type===v.type))return 'Cette donnée est déjà dans la liste.';
    }});
  if(!r)return;
  M1.entities.push({id:uid(),type:r.type,value:cleanVal(r.value),source:'Ajout manuel',checked:true,groupOf:null,manual:true});
  anonRefresh();
}
function anonPreviewNodes(){
  const out=[];let total=0;const LIMIT=400000;
  for(const p of M1.pages){
    out.push(h('span',{class:'pg'},`Page ${p.n}${p.method==='ocr'?' (OCR)':p.method==='ocr-indisponible'?' (scannée — non lue)':''}`));
    if(total>LIMIT){out.push(h('span',{class:'muted'},'… aperçu tronqué (export complet).'));break;}
    total+=p.text.length;
    if(M1.preview==='anon'){out.push(anonymizeText(p.text,M1.entities,M1.mode));continue;}
    let pos=0;
    for(const s of spansFor(p.text,M1.entities,false)){
      out.push(p.text.slice(pos,s.start));
      out.push(h('mark',{class:'dcp'+(s.e.checked?'':' off'),title:`${DCP_TYPES[s.e.type]||s.e.type} → [${s.e.label}] — cliquer pour ${s.e.checked?'conserver':'anonymiser'}`,
        onclick:()=>{s.e.checked=!s.e.checked;M1.validated=false;render();}},p.text.slice(s.start,s.end)));
      pos=s.end;
    }
    out.push(p.text.slice(pos));
  }
  return out;
}
function anonBuild(){
  let count=0;
  const parts=M1.pages.map(p=>{count+=spansFor(p.text,M1.entities,true).length;return {n:p.n,text:anonymizeText(p.text,M1.entities,M1.mode)};});
  return {parts,count};
}
async function anonExport(){
  need('process.run');
  if(!M1.validated){notify('Cochez d’abord « J’ai vérifié les données détectées ».','warn');return;}
  const {parts,count}=anonBuild();
  // Contrôle final : nouvelle détection sur le résultat (hors étiquettes de remplacement)
  const resid=detectEntities(parts,effectiveRules()).filter(e=>!/^\[[A-Z_0-9]+\]$/.test(e.value)&&!/^█+$/.test(e.value));
  if(resid.length){
    const byType={};resid.forEach(e=>byType[DCP_TYPES[e.type]||e.type]=(byType[DCP_TYPES[e.type]||e.type]||0)+1);
    const ok=await confirmDialog('Détections résiduelles',`Le contrôle final trouve encore ${resid.length} élément(s) potentiellement personnel(s) : ${Object.entries(byType).map(([k,v])=>`${k} (${v})`).join(', ')}. Ils correspondent à des données que vous avez choisi de conserver. Exporter quand même ?`,false,'Exporter');
    if(!ok)return;
  }
  if(M1.format==='pdf'){await anonPdfBuild(count);return;}
  const date=new Date().toLocaleString('fr-FR');
  let content,ext=M1.format;
  if(ext==='md'){
    content=`# Document anonymisé\n\n- Date de production : ${date}\n- Pages : ${parts.length}\n- Remplacements : ${count}\n- Mode : ${{label:'étiquettes numérotées',type:'type de donnée',mask:'masquage'}[M1.mode]}\n\n`+
      parts.map(p=>`## Page ${p.n}\n\n${p.text.trim()}\n`).join('\n');
  }else{
    content=parts.map(p=>`===== Page ${p.n} =====\n${p.text.trim()}\n`).join('\n');
  }
  download(`document-anonymise-${stamp()}.${ext}`,content,ext==='md'?'text/markdown;charset=utf-8':'text/plain;charset=utf-8');
  audit('ANON_EXPORT',`${count} remplacements`);
  notify(`Document anonymisé exporté (${count} remplacement(s)).`);
}
/* Signature de ce qui sera caviardé : le PDF généré n'est téléchargeable que s'il correspond exactement à l'état validé. */
const anonSig=()=>M1.entities.filter(e=>e.checked).map(e=>e.id+e.type+e.value).join('|')+'#'+M1.mode+M1.pdfQ+M1.pdfCheck;
async function anonPdfBuild(count){
  if(!M1.file||/\.txt$/i.test(M1.file.name)){notify('Le caviardage graphique nécessite un fichier PDF.','warn');return;}
  Object.assign(M1,{pdfBusy:true,out:null,cancel:false});render();
  try{
    const out=await REDACT.build(M1.file,M1.pages,M1.entities,{dpi:REDACT.dpi[M1.pdfQ],mode:M1.mode,check:M1.pdfCheck,cancelled:()=>M1.cancel,
      onStatus:(n,t,s)=>setProgress('anon-pdf-prog',(n-1)/t,`Page ${n} / ${t} : ${s}…`)});
    out.sig=anonSig();out.count=count;M1.out=out;
    audit('ANON_PDF_BUILD',`${out.thumbs.length} pages, ${out.nBoxes} zones`);
    notify(out.issues.length?`PDF caviardé généré avec ${out.issues.length} point(s) d’attention : vérifiez-les avant de télécharger.`:`PDF caviardé généré (${out.nBoxes} zone(s) noircie(s)) : vérifiez l’aperçu puis téléchargez.`,out.issues.length?'warn':'ok');
  }catch(e){if(toAppError(e).code==='APP-CANCELLED')notify('Génération annulée.','warn');else fail(e);}
  finally{M1.pdfBusy=false;render();}
}
async function anonPdfDownload(){
  need('process.run');
  const o=M1.out;
  if(!M1.validated||!o||o.sig!==anonSig()){notify('Le PDF ne correspond plus à la sélection : régénérez-le.','warn');return;}
  if(o.unlocated||o.residual||o.lowConf){
    if(!await confirmDialog('Points d’attention non résolus',`${o.unlocated} occurrence(s) non localisée(s) sur la page, ${o.residual} donnée(s) encore lisibles par OCR après caviardage, ${o.lowConf} page(s) à lecture OCR peu fiable : le PDF peut encore contenir des données personnelles. ${o.issues.join(' ; ')}`,true,'Télécharger quand même'))return;
  }
  download(`document-anonymise-${stamp()}.pdf`,new Blob([o.bytes],{type:'application/pdf'}));
  audit('ANON_EXPORT',`pdf ${o.nBoxes} zones`);
  notify('PDF caviardé exporté.');
}
async function anonJournal(fmt){
  if(!await confirmDialog('Exporter le journal des remplacements','Le journal contient les données personnelles D’ORIGINE et leur correspondance. Conservez-le séparément du document anonymisé, dans un emplacement protégé.',true,'Exporter le journal'))return;
  const list=M1.entities.slice().sort((a,b)=>(a.label||'').localeCompare(b.label||'',undefined,{numeric:true}));
  if(fmt==='csv'){
    download(`journal-remplacements-${stamp()}.csv`,toCsv([['Remplacement','Type','Valeur d’origine','Occurrences','Pages','Statut','Source'],
      ...list.map(e=>[replacement(e,M1.mode),DCP_TYPES[e.type]||e.type,e.value,e.occ,[...e.pages].join(' '),e.checked?'anonymisé':'conservé',e.source])]),'text/csv;charset=utf-8');
  }else{
    download(`journal-remplacements-${stamp()}.json`,JSON.stringify({type:'journal-remplacements',version:1,generatedAt:now(),mode:M1.mode,
      entries:list.map(e=>({replacement:replacement(e,M1.mode),type:e.type,original:e.value,occurrences:e.occ,pages:[...e.pages],anonymized:e.checked,source:e.source}))},null,2),'application/json');
  }
  audit('ANON_JOURNAL',fmt);
}
function anonClear(){Object.assign(M1,{file:null,busy:false,cancel:false,pages:null,entities:[],validated:false,out:null,pdfBusy:false});render();notify('Données de l’analyse effacées de la mémoire.');}

function viewAnon(){
  const fileIn=h('input',{type:'file',id:'anon-file',accept:'.pdf,.txt,application/pdf,text/plain',disabled:M1.busy,
    onchange:e=>{M1.file=e.target.files[0]||null;M1.pages=null;M1.entities=[];M1.validated=false;M1.out=null;render();}});
  const src=h('div',{class:'card'},h('h2',null,icon('file'),'1. Document source'),
    h('div',{class:'fld'},h('label',{for:'anon-file'},'PDF scanné ou natif (ou fichier .txt)'),fileIn,
      M1.file?h('span',{class:'hint'},`Sélectionné : ${M1.file.name} (${Math.round(M1.file.size/1024)} Ko) — lu localement, jamais téléversé.`):null),
    h('div',{class:'fld chk'},h('input',{type:'checkbox',id:'anon-force',checked:M1.forceOcr,disabled:M1.busy,onchange:e=>{M1.forceOcr=e.target.checked;}}),h('label',{for:'anon-force'},'Forcer l’OCR sur toutes les pages (sinon : uniquement les pages sans texte)')),
    h('div',{class:'bar'},
      btn('Analyser','play',run(anonAnalyze),'primary',{disabled:!M1.file||M1.busy}),
      M1.busy?btn('Annuler','stop',()=>{M1.cancel=true;},'danger'):null,
      M1.pages&&!M1.busy?btn('Effacer','trash',anonClear):null),
    M1.busy?progressBox('anon-prog','Progression de l’analyse'):null);
  if(!M1.pages)return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Analyse et anonymisation d’un PDF'),src,
    h('p',{class:'hint'},'Traitement entièrement local : PDF.js pour la lecture, Tesseract.js pour l’OCR des pages scannées, règles de détection exécutées dans le navigateur. Rien n’est conservé après fermeture de l’onglet, sauf export explicite.'));

  const pagesTbl=h('div',{class:'tw'},h('table',null,h('caption',null,`${M1.pages.length} page(s) analysée(s)`),
    h('thead',null,h('tr',null,['Page','Méthode','Caractères','Confiance OCR','Traitement de l’image'].map(t=>h('th',{scope:'col'},t)))),
    h('tbody',null,M1.pages.map(p=>h('tr',null,h('td',null,p.n),h('td',null,{texte:'Texte natif',ocr:'OCR','ocr-indisponible':h('span',{class:'st-err'},`Scannée — non lue (${p.error||'OCR indisponible'})`)}[p.method]),h('td',{class:'num'},p.text.replace(/\s/g,'').length),h('td',{class:'num'},p.conf!=null?h('span',{class:p.conf<CFG.ocrWarnConf?'st-err':p.conf<CFG.ocrRetryConf?'st-warn':''},Math.round(p.conf)+' %'+(p.conf<CFG.ocrWarnConf?' — peu fiable : relire la page':'')):'—'),
      h('td',{class:'small muted'},p.method==='ocr'?[p.angle?`redressée de ${String(p.angle).replace('.',',')}°`:null,p.ocrMode==='clean'?'image nettoyée':null].filter(Boolean).join(', ')||'—':'—'))))));

  const types=[...new Set(M1.entities.map(e=>e.type))];
  const list=M1.entities.filter(e=>!M1.filter||e.type===M1.filter).sort((a,b)=>(a.label||'').localeCompare(b.label||'',undefined,{numeric:true}));
  const ents=h('div',{class:'card'},h('h2',null,icon('eye'),'2. Données personnelles détectées'),
    h('p',{class:'hint'},'Vérifiez chaque ligne : décochez les faux positifs, corrigez le type, ajoutez les oublis (bouton ou sélection dans l’aperçu). Un clic sur un passage surligné l’ajoute ou le retire.'),
    h('div',{class:'bar'},
      h('label',{for:'anon-filter'},'Type : '),h('select',{id:'anon-filter',class:'inp',onchange:e=>{M1.filter=e.target.value;render();}},h('option',{value:''},'Tous'),types.map(t=>h('option',{value:t,selected:M1.filter===t},DCP_TYPES[t]||t))),
      btn('Tout cocher','check',()=>{list.forEach(e=>e.checked=true);M1.validated=false;render();},'sm'),
      btn('Tout décocher','x',()=>{list.forEach(e=>e.checked=false);M1.validated=false;render();},'sm'),
      btn('Ajouter une donnée','plus',run(()=>anonAddEntity('')),'sm'),
      btn('Ajouter la sélection','plus',run(()=>{const s=String(getSelection()||'').trim();if(!s){notify('Sélectionnez d’abord un passage dans l’aperçu.','warn');return;}return anonAddEntity(s);}),'sm')),
    h('div',{class:'tw scroll','data-keep':'ents'},h('table',null,h('caption',null,`${M1.entities.filter(e=>e.checked).length} / ${M1.entities.length} donnée(s) à anonymiser`),
      h('thead',null,h('tr',null,['Anonymiser','Type','Valeur détectée','Occ.','Pages','Remplacement','Origine',''].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',null,list.length?list.map(e=>{const cid='e'+e.id;return h('tr',null,
        h('td',null,h('input',{type:'checkbox',id:cid,checked:e.checked,'aria-label':`Anonymiser ${e.value}`,onchange:ev=>{e.checked=ev.target.checked;M1.validated=false;render();}})),
        h('td',null,h('select',{class:'inp','aria-label':`Type de ${e.value}`,onchange:ev=>{e.type=ev.target.value;e.groupOf=null;anonRefresh();}},Object.entries(DCP_TYPES).map(([k,l])=>h('option',{value:k,selected:e.type===k},l)))),
        h('td',null,h('label',{for:cid},e.value)),h('td',{class:'num'},e.occ),h('td',null,[...e.pages].join(', ')),
        h('td',null,h('code',null,replacement(e,M1.mode))),h('td',{class:'small muted'},e.source),
        h('td',{class:'act'},e.manual?iconBtn(`Retirer ${e.value}`,'trash',()=>{M1.entities=M1.entities.filter(x=>x!==e);anonRefresh();}):null));})
        :h('tr',null,h('td',{colspan:8},'Aucune donnée détectée. Ajoutez manuellement les éléments à masquer si nécessaire.'))))));

  const prev=h('div',{class:'card'},h('h2',null,icon('file'),'3. Aperçu'),
    h('div',{class:'bar',role:'group','aria-label':'Mode d’aperçu'},
      h('button',{type:'button',class:'btn sm','aria-pressed':String(M1.preview==='marked'),onclick:()=>{M1.preview='marked';render();}},'Texte avec détections'),
      h('button',{type:'button',class:'btn sm','aria-pressed':String(M1.preview==='anon'),onclick:()=>{M1.preview='anon';render();}},'Résultat anonymisé')),
    h('div',{class:'preview',id:'anon-preview','data-keep':'prev',tabindex:'0','aria-label':'Aperçu du texte'},anonPreviewNodes()));

  const isPdf=!!M1.file&&!/\.txt$/i.test(M1.file.name)&&M1.file.type!=='text/plain';
  if(!isPdf&&M1.format==='pdf')M1.format='md';
  const exp=h('div',{class:'card'},h('h2',null,icon('down'),'4. Validation et export'),
    h('div',{class:'row'},
      h('div',{class:'fld'},h('label',{for:'anon-mode'},'Remplacement'),h('select',{id:'anon-mode',onchange:e=>{M1.mode=e.target.value;render();}},
        [['label','Étiquettes numérotées ([PERSONNE_1])'],['type','Type seul ([PERSONNE])'],['mask','Masquage (█████)']].map(o=>h('option',{value:o[0],selected:M1.mode===o[0]},o[1])))),
      h('div',{class:'fld'},h('label',{for:'anon-fmt'},'Format'),h('select',{id:'anon-fmt',onchange:e=>{M1.format=e.target.value;M1.out=null;render();}},
        [['md','Markdown (.md)'],['txt','Texte (.txt)'],...(isPdf?[['pdf','PDF caviardé (image, sans texte)']]:[])].map(o=>h('option',{value:o[0],selected:M1.format===o[0]},o[1]))))),
    M1.format==='pdf'?h('div',{class:'row'},
      h('div',{class:'fld'},h('label',{for:'anon-q'},'Résolution de l’image'),h('select',{id:'anon-q',onchange:e=>{M1.pdfQ=e.target.value;M1.out=null;render();}},
        [['low','100 dpi (léger)'],['std','150 dpi (standard)'],['high','200 dpi (net)']].map(o=>h('option',{value:o[0],selected:M1.pdfQ===o[0]},o[1])))),
      h('div',{class:'fld chk'},h('input',{type:'checkbox',id:'anon-chk',checked:M1.pdfCheck,onchange:e=>{M1.pdfCheck=e.target.checked;M1.out=null;render();}}),
        h('label',{for:'anon-chk'},'Contrôle par OCR du résultat (plus lent, recommandé)'))):null,
    M1.format==='pdf'?h('p',{class:'hint'},'Le PDF produit ne contient que des images : le texte masqué est détruit, mais le document n’est plus sélectionnable ni lisible par un lecteur d’écran. Un nouveau PDF est construit : métadonnées, signets et pièces jointes d’origine ne sont pas repris.'):null,
    h('div',{class:'fld chk'},h('input',{type:'checkbox',id:'anon-ok',checked:M1.validated,onchange:e=>{M1.validated=e.target.checked;render();}}),h('label',{for:'anon-ok'},'J’ai vérifié les données détectées (validation manuelle)')),
    h('div',{class:'bar'},
      btn(M1.format==='pdf'?'Générer le PDF caviardé':'Télécharger le document anonymisé',M1.format==='pdf'?'play':'down',run(anonExport),'primary',{disabled:!M1.validated||M1.pdfBusy}),
      M1.pdfBusy?btn('Annuler','stop',()=>{M1.cancel=true;},'danger'):null,
      btn('Journal des remplacements (CSV)','list',run(()=>anonJournal('csv'))),
      btn('Journal (JSON)','list',run(()=>anonJournal('json'))),
      btn('Effacer tout','trash',anonClear,'danger')));
  const outCard=M1.pdfBusy?h('div',{class:'card'},h('h2',null,icon('file'),'5. Génération du PDF caviardé'),progressBox('anon-pdf-prog','Progression du caviardage')):
    (M1.out&&M1.format==='pdf')?h('div',{class:'card'},h('h2',null,icon('eye'),'5. Vérification du PDF caviardé'),
      M1.out.sig!==anonSig()||!M1.validated?h('p',{class:'banner warn',role:'status'},'La sélection a changé depuis la génération : régénérez le PDF.'):null,
      h('p',null,`${M1.out.thumbs.length} page(s), ${M1.out.nBoxes} zone(s) noircie(s), ${Math.round(M1.out.bytes.length/1024)} Ko.`),
      M1.out.issues.length?h('div',{class:'banner warn',role:'alert'},icon('alert'),h('div',null,h('strong',null,'Points d’attention'),h('ul',null,M1.out.issues.map(t=>h('li',null,t))))):
        h('p',{class:'st-ok'},M1.pdfCheck?'Contrôle OCR : aucune donnée à anonymiser n’est encore lisible.':'Toutes les occurrences ont été localisées sur les pages.'),
      h('div',{class:'thumbs'},M1.out.thumbs.map(t=>h('figure',null,h('img',{src:t.url,alt:`Page ${t.n} après caviardage (${t.boxes} zone(s))`}),h('figcaption',{class:'small muted'},`Page ${t.n} — ${t.boxes} zone(s)`)))),
      h('p',{class:'hint'},'Contrôlez visuellement les pages (agrandissez la fenêtre si besoin) : aucune partie d’une donnée personnelle ne doit rester visible autour des rectangles noirs.'),
      h('div',{class:'bar'},btn('Télécharger le PDF caviardé','down',run(anonPdfDownload),'primary',{disabled:!M1.validated||M1.out.sig!==anonSig()}))):null;
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Analyse et anonymisation d’un PDF'),src,pagesTbl,ents,prev,exp,outCard);
}

/* =========================================================================
   MODULE 2 — MODÈLES D'EXTRACTION
   ========================================================================= */
function allModels(){
  const out=[];
  if(S.access==='READY'&&can('models.read')&&S.docs.models)for(const m of S.docs.models.data)out.push({m,src:'shared',key:'s:'+m.id});
  for(const m of S.sessionModels)out.push({m,src:'session',key:'l:'+m.id});
  return out;
}
const findModel=key=>allModels().find(x=>x.key===key);
function newModel(){return {id:uid(),name:'Nouveau modèle',description:'',schema:1,revision:0,createdAt:now(),updatedAt:now(),reference:null,fields:[]};}
function openEditor(model){ME.model=structuredClone(model);ME.dirty=false;ME.ref=null;ME.page=1;ME.test=null;S.view='models';render();}
async function closeEditor(){
  if(ME.dirty&&!await confirmDialog('Quitter sans enregistrer ?','Les modifications non enregistrées du modèle seront perdues.',true,'Quitter'))return;
  if(ME.ref&&ME.ref.doc)PDF.close(ME.ref.doc);
  Object.assign(ME,{model:null,ref:null,dirty:false,test:null});render();
}
async function loadReference(file){
  if(!file)return;
  if(ME.ref&&ME.ref.doc)PDF.close(ME.ref.doc);
  ME.loading=true;render();
  try{
    const doc=await PDF.open(new Uint8Array(await file.arrayBuffer()));
    ME.ref={doc,name:file.name,numPages:doc.numPages,contents:[],canvases:new Map()};
    ME.page=1;ME.test=null;
    const first=await refPage(1);
    ME.model.reference={fileName:file.name,pages:doc.numPages,width:Math.round(first.width),height:Math.round(first.height)};
    if(first.method!=='texte')notify('La page 1 ne contient pas de texte natif : un PDF natif est recommandé comme référence.','warn');
    ME.dirty=true;
  }catch(e){fail(e);ME.ref=null;}
  finally{ME.loading=false;render();}
}
async function refPage(n){
  const R=ME.ref;
  if(!R.contents[n-1])R.contents[n-1]=await pageContent(R.doc,n,{noOcr:!OCR.present()});
  return R.contents[n-1];
}
async function refCanvas(n){
  const R=ME.ref;if(R.canvases.has(n))return R.canvases.get(n);
  const c=await refPage(n);
  const page=await R.doc.getPage(n);
  const scale=Math.min(3,Math.max(1,900/c.width)*(window.devicePixelRatio||1));
  const cv=await PDF.render(page,scale);cv.setAttribute('aria-hidden','true');
  R.canvases.set(n,cv);return cv;
}
async function fieldDialog(f,preset){
  const m=ME.model,isNew=!f;
  const base=f?structuredClone(f):{id:uid(),name:'',label:'',type:'text',method:preset?'zone':'anchor',page:preset?preset.page:1,zone:preset?preset.zone:null,anchor:'',regex:'',required:false};
  let prevTxt='';
  if(ME.ref&&base.method==='zone'&&base.zone){const c=ME.ref.contents[(base.page||1)-1];if(c)prevTxt=textInZone(c.items,base.zone);}
  const z=base.zone||{x:'',y:'',w:'',h:''};
  const intro=h('div',null,
    base.method==='zone'&&ME.ref?h('p',null,'Texte dans la zone : ',h('strong',null,prevTxt?`« ${prevTxt} »`:'(aucun texte natif)')):null,
    h('p',{class:'hint'},'Zone : coordonnées en points PDF (1 pt = 1/72 pouce), origine en haut à gauche. Ancrage : la valeur est lue après le libellé, sur la même ligne (ou la suivante). Expression régulière : le groupe capturant 1 est retenu ; utilisée aussi pour affiner une zone ou un ancrage.'));
  const r=await formDialog({title:isNew?'Nouveau champ':'Modifier le champ',intro,wide:true,
    fields:[
      {name:'name',label:'Nom technique',required:true,value:base.name,max:40,pattern:'[A-Za-z][A-Za-z0-9_]*',hint:'Lettres, chiffres, _ (colonne du CSV)',row:true},
      {name:'label',label:'Libellé',value:base.label,max:80,row:true},
      {name:'type',label:'Type',type:'select',value:base.type,options:Object.entries(FIELD_TYPES),row:true},
      {name:'method',label:'Méthode',type:'select',value:base.method,options:Object.entries(METHODS),row:true},
      {name:'page',label:'Page (0 = toutes)',type:'number',min:0,step:1,value:base.page,row:true},
      {name:'required',label:'Obligatoire',type:'checkbox',value:base.required},
      {name:'x',label:'Zone x',type:'number',value:z.x,row:true},{name:'y',label:'Zone y',type:'number',value:z.y,row:true},
      {name:'w',label:'Largeur',type:'number',value:z.w,row:true},{name:'h',label:'Hauteur',type:'number',value:z.h,row:true},
      {name:'anchor',label:'Libellé d’ancrage (méthode « après un libellé »)',value:base.anchor,max:100},
      {name:'regex',label:'Expression régulière (optionnelle sauf méthode regex)',value:base.regex,max:300}],
    submit:isNew?'Ajouter le champ':'Enregistrer',
    onSubmit:async v=>{
      if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(v.name))return 'Nom technique invalide.';
      if(m.fields.some(x=>x.id!==base.id&&x.name.toLowerCase()===v.name.toLowerCase()))return 'Ce nom de champ existe déjà dans le modèle.';
      const page=Math.max(0,Math.round(v.page||0));
      if(v.method==='zone'){
        if(![v.x,v.y,v.w,v.h].every(Number.isFinite)||v.w<=0||v.h<=0)return 'Zone incomplète : x, y, largeur et hauteur sont requis.';
        if(!page)return 'Une zone doit être rattachée à une page (≥ 1).';
      }
      if(v.method==='anchor'&&!v.anchor)return 'Indiquez le libellé d’ancrage.';
      if(v.method==='regex'&&!v.regex)return 'Indiquez l’expression régulière.';
      if(v.regex){try{new RegExp(v.regex,'iu');}catch(e){return 'Expression régulière invalide : '+e.message;}}
      const rd=x=>Math.round(x*10)/10;
      Object.assign(base,{name:v.name,label:v.label||v.name,type:v.type,method:v.method,page,required:v.required,anchor:v.anchor,regex:v.regex,
        zone:v.method==='zone'?{x:rd(v.x),y:rd(v.y),w:rd(v.w),h:rd(v.h)}:(base.zone||null)});
    }});
  if(!r)return;
  const i=m.fields.findIndex(x=>x.id===base.id);
  if(i<0)m.fields.push(base);else m.fields[i]=base;
  ME.dirty=true;ME.test=null;render();
}
async function testModel(){
  if(!ME.ref){notify('Chargez le PDF de référence pour tester.','warn');return;}
  const pages=neededPages(ME.model,ME.ref.numPages)||Array.from({length:ME.ref.numPages},(_,i)=>i+1);
  for(const n of pages)await refPage(n);
  ME.test={};for(const f of ME.model.fields)ME.test[f.id]=extractField(f,ME.ref.contents);
  render();
}
function modelForSave(){
  const m=structuredClone(ME.model);
  m.name=(m.name||'').trim();
  const errs=validateModel(m);
  if(!m.fields.length)errs.push('Le modèle ne contient aucun champ.');
  if(errs.length)throw new AppError('MODEL-INVALID','Modèle incomplet',errs.join(' '),'Corriger le modèle.');
  m.updatedAt=now();m.revision=(m.revision||0)+1;
  return m;
}
async function saveModelShared(){
  need('models.write',true);
  const m=modelForSave();
  const data=structuredClone(S.docs.models?S.docs.models.data:[]);
  const i=data.findIndex(x=>x.id===m.id);if(i<0)data.push(m);else data[i]=m;
  await saveDoc('models',data);
  S.sessionModels=S.sessionModels.filter(x=>x.id!==m.id);
  ME.model=structuredClone(m);ME.dirty=false;
  audit('MODEL_SAVE',m.id);notify('Modèle enregistré dans les données partagées.');render();
}
function saveModelSession(){
  const m=modelForSave();
  const i=S.sessionModels.findIndex(x=>x.id===m.id);if(i<0)S.sessionModels.push(m);else S.sessionModels[i]=m;
  ME.model=structuredClone(m);ME.dirty=false;notify('Modèle conservé pour cette session (pensez à l’exporter en JSON).');render();
}
function exportModel(m){
  const errs=validateModel(m);if(errs.length){notify('Modèle incomplet : '+errs.join(' '),'warn');return;}
  download(`modele-${slug(m.name)}.json`,JSON.stringify({type:'modele-extraction',version:1,exportedAt:now(),app:APP.id,data:m},null,2),'application/json');
}
async function importModels(file){
  if(!file)return;
  let o;try{o=JSON.parse(await file.text());}catch(e){throw new AppError('MODEL-IMPORT','Import impossible','Le fichier n’est pas un JSON valide.');}
  let list=[];
  if(o&&o.type==='modele-extraction'&&o.data)list=[o.data];
  else if(o&&Array.isArray(o.data))list=o.data;
  else if(Array.isArray(o))list=o;
  else if(o&&Array.isArray(o.fields))list=[o];
  if(!list.length)throw new AppError('MODEL-IMPORT','Import impossible','Aucun modèle reconnu dans le fichier.');
  let n=0;const errs=[];
  for(const m of list){
    const e=validateModel(m);if(e.length){errs.push(`${m&&m.name||'?'} : ${e.join(' ')}`);continue;}
    const c=structuredClone(m);c.id=c.id||uid();c.fields.forEach(f=>{f.id=f.id||uid();});
    const i=S.sessionModels.findIndex(x=>x.id===c.id);if(i<0)S.sessionModels.push(c);else S.sessionModels[i]=c;n++;
  }
  if(n)notify(`${n} modèle(s) importé(s) pour cette session.`);
  if(errs.length)notify('Modèles ignorés : '+errs.join(' | '),'error');
  render();
}
async function deleteShared(m){
  need('models.write',true);
  if(!await confirmDialog('Supprimer le modèle ?',`« ${m.name} » sera retiré des données partagées pour tous les postes.`,true,'Supprimer'))return;
  await saveDoc('models',S.docs.models.data.filter(x=>x.id!==m.id));
  audit('MODEL_DELETE',m.id);notify('Modèle supprimé.');render();
}
async function publishSession(m){
  need('models.write',true);
  const data=structuredClone(S.docs.models?S.docs.models.data:[]);
  const i=data.findIndex(x=>x.id===m.id);
  if(i>=0&&!await confirmDialog('Remplacer le modèle partagé ?',`Un modèle partagé porte le même identifiant (« ${data[i].name} »). Le remplacer ?`,true,'Remplacer'))return;
  const c={...structuredClone(m),updatedAt:now(),revision:(i>=0?(data[i].revision||0):0)+1};
  if(i<0)data.push(c);else data[i]=c;
  await saveDoc('models',data);S.sessionModels=S.sessionModels.filter(x=>x.id!==m.id);
  audit('MODEL_SAVE',m.id);notify('Modèle publié dans les données partagées.');render();
}
function viewModels(){
  if(ME.model)return viewModelEditor();
  const items=allModels(),canW=canData('models.write');
  const imp=h('input',{type:'file',id:'mdl-imp',accept:'.json,application/json',class:'sr',onchange:run(async e=>{await importModels(e.target.files[0]);e.target.value='';})});
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Modèles d’extraction'),
    h('div',{class:'bar'},
      btn('Nouveau modèle','plus',()=>openEditor(newModel()),'primary'),
      h('label',{for:'mdl-imp',class:'btn'},icon('up'),h('span',null,'Importer un modèle (JSON)')),imp),
    h('p',{class:'hint'},canW?'Les modèles enregistrés dans les données partagées (models.json) sont disponibles sur tous les postes.':
      (S.access==='READY'?'Lecture seule : vous pouvez créer ou importer un modèle pour la session et l’exporter en JSON ; seul un gestionnaire peut l’enregistrer dans les données partagées.':'Données partagées non connectées : les modèles sont gérés par import / export JSON pour la session.')),
    h('div',{class:'tw'},h('table',null,h('caption',null,`${items.length} modèle(s)`),
      h('thead',null,h('tr',null,['Nom','Champs','Révision','Mis à jour','Origine','Actions'].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',null,items.length?items.map(({m,src,key})=>h('tr',null,
        h('td',null,h('strong',null,m.name),m.description?h('div',{class:'small muted'},m.description):null),
        h('td',{class:'num'},m.fields.length),h('td',{class:'num'},m.revision||'—'),h('td',null,fmtTs(m.updatedAt)),
        h('td',null,h('span',{class:'pill'},src==='shared'?'Partagé':'Session')),
        h('td',{class:'act'},
          btn(src==='shared'&&!canW?'Consulter':'Modifier','edit',()=>openEditor(m),'sm'),' ',
          btn('Lot','layers',()=>{MB.modelKey=key;S.view='batch';render();},'sm'),' ',
          iconBtn(`Exporter ${m.name} en JSON`,'down',()=>exportModel(m)),' ',
          src==='session'&&canW?iconBtn(`Publier ${m.name} dans les données partagées`,'save',run(()=>publishSession(m))):null,
          src==='shared'&&canW?iconBtn(`Supprimer ${m.name}`,'trash',run(()=>deleteShared(m)),'danger'):null,
          src==='session'?iconBtn(`Retirer ${m.name} de la session`,'x',()=>{S.sessionModels=S.sessionModels.filter(x=>x!==m);render();}):null)))
        :h('tr',null,h('td',{colspan:6},'Aucun modèle. Créez-en un à partir d’un PDF natif de référence, ou importez un fichier JSON.'))))));
}
function stageView(){
  const R=ME.ref,m=ME.model;
  if(ME.loading)return h('div',{class:'card'},'Chargement du PDF de référence…');
  if(!R)return h('div',{class:'card'},h('p',null,'Chargez le PDF de référence pour afficher les pages et dessiner les zones à la souris.'),h('p',{class:'hint'},'Sans PDF, vous pouvez saisir les zones par leurs coordonnées, ou utiliser les méthodes « après un libellé » et « expression régulière ».'));
  const n=ME.page,c=R.contents[n-1],cv=R.canvases.get(n);
  const pager=h('div',{class:'bar'},
    iconBtn('Page précédente','left',()=>{if(ME.page>1){ME.page--;render();}}),
    h('span',null,`Page ${n} / ${R.numPages}`),
    iconBtn('Page suivante','right',()=>{if(ME.page<R.numPages){ME.page++;render();}}),
    c?h('span',{class:'small muted'},c.method==='texte'?'texte natif':c.method==='ocr'?'texte OCR':'sans texte (OCR indisponible)'):null);
  if(!cv||!c){
    refCanvas(n).then(()=>render()).catch(fail);
    return h('div',null,pager,h('div',{class:'card'},'Rendu de la page…'));
  }
  const W=c.width,H=c.height;
  const ov=svg('svg',{class:'ov',viewBox:`0 0 ${W} ${H}`,preserveAspectRatio:'none',role:'img','aria-label':'Zones des champs ; glisser pour dessiner une nouvelle zone'});
  for(const f of m.fields.filter(f=>f.method==='zone'&&f.zone&&f.page===n)){
    const g=svg('g');const t=svg('title');t.textContent=f.label||f.name;g.append(t);
    g.append(svg('rect',{class:'zone',x:f.zone.x,y:f.zone.y,width:f.zone.w,height:f.zone.h}));
    const tx=svg('text',{class:'zlabel',x:f.zone.x+1,y:Math.max(8,f.zone.y-2)});tx.textContent=f.name;g.append(tx);
    ov.append(g);
  }
  let start=null,tmp=null;
  const toPt=ev=>{const r=ov.getBoundingClientRect();return {x:Math.max(0,Math.min(W,(ev.clientX-r.left)*W/r.width)),y:Math.max(0,Math.min(H,(ev.clientY-r.top)*H/r.height))};};
  ov.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;ov.setPointerCapture(ev.pointerId);start=toPt(ev);tmp=svg('rect',{class:'zone tmp',x:start.x,y:start.y,width:0,height:0});ov.append(tmp);});
  ov.addEventListener('pointermove',ev=>{if(!start)return;const p=toPt(ev);tmp.setAttribute('x',Math.min(p.x,start.x));tmp.setAttribute('y',Math.min(p.y,start.y));tmp.setAttribute('width',Math.abs(p.x-start.x));tmp.setAttribute('height',Math.abs(p.y-start.y));});
  ov.addEventListener('pointerup',ev=>{if(!start)return;const p=toPt(ev);const z={x:Math.min(p.x,start.x),y:Math.min(p.y,start.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y)};start=null;
    if(z.w<3||z.h<3){tmp.remove();return;}
    fieldDialog(null,{page:n,zone:z}).then(()=>{if(tmp)tmp.remove();}).catch(fail);});
  return h('div',null,pager,h('div',{class:'stage'},cv,ov),h('p',{class:'hint'},'Glissez sur la page pour délimiter une zone : la fenêtre du champ s’ouvre avec le texte détecté.'));
}
function viewModelEditor(){
  const m=ME.model,ro=!canData('models.write')&&findModel('s:'+m.id)&&!S.sessionModels.some(x=>x.id===m.id);
  const refIn=h('input',{type:'file',id:'mdl-ref',accept:'.pdf,application/pdf',onchange:e=>loadReference(e.target.files[0])});
  const t=ME.test;
  return h('section',null,
    h('div',{class:'bar'},btn('Retour à la liste','left',run(closeEditor)),h('h1',{tabindex:'-1',id:'vt',style:'margin:0'},`Modèle : ${m.name||'sans nom'}`),ME.dirty?h('span',{class:'pill st-warn'},'non enregistré'):null),
    h('div',{class:'card'},
      h('div',{class:'row'},
        h('div',{class:'fld'},h('label',{for:'mdl-name'},'Nom du modèle *'),h('input',{id:'mdl-name',type:'text',maxlength:80,value:m.name,oninput:e=>{m.name=e.target.value;ME.dirty=true;}})),
        h('div',{class:'fld',style:'flex:2 1 300px'},h('label',{for:'mdl-desc'},'Description'),h('input',{id:'mdl-desc',type:'text',maxlength:300,value:m.description||'',oninput:e=>{m.description=e.target.value;ME.dirty=true;}}))),
      h('div',{class:'fld'},h('label',{for:'mdl-ref'},'PDF natif de référence'),refIn,
        h('span',{class:'hint'},ME.ref?`Chargé : ${ME.ref.name} (${ME.ref.numPages} page(s))`:(m.reference?`Référence d’origine : ${m.reference.fileName} — rechargez-la pour dessiner ou tester.`:'Aucun PDF chargé.')))),
    h('div',{class:'editor',style:'margin-top:14px'},
      h('div',null,stageView()),
      h('div',{class:'card'},h('h2',null,icon('list'),`Champs (${m.fields.length})`),
        h('div',{class:'bar'},btn('Ajouter un champ','plus',run(()=>fieldDialog(null,null)),'sm'),btn('Tester sur la référence','play',run(testModel),'sm',{disabled:!ME.ref||!m.fields.length})),
        h('div',{class:'tw'},h('table',null,
          h('thead',null,h('tr',null,['Champ','Méthode','Valeur (référence)',''].map(x=>h('th',{scope:'col'},x)))),
          h('tbody',null,m.fields.length?m.fields.map((f,i)=>{const r=t&&t[f.id];return h('tr',null,
            h('td',null,h('strong',null,f.name),h('div',{class:'small muted'},`${f.label||''} · ${FIELD_TYPES[f.type]}${f.required?' · obligatoire':''}`)),
            h('td',{class:'small'},METHODS[f.method],h('div',{class:'muted'},f.method==='zone'?`p. ${f.page} — ${f.zone.x}, ${f.zone.y}, ${f.zone.w}×${f.zone.h}`:f.method==='anchor'?`« ${f.anchor} »${f.page?' p. '+f.page:''}`:h('code',null,f.regex))),
            h('td',{class:'small'},r?h('span',{class:r.ok?'st-ok':'st-warn',title:r.msg||''},r.value||'(vide)'):'—'),
            h('td',{class:'act'},
              iconBtn(`Monter ${f.name}`,'chevup',()=>{if(i>0){[m.fields[i-1],m.fields[i]]=[m.fields[i],m.fields[i-1]];ME.dirty=true;render();}}),
              iconBtn(`Modifier ${f.name}`,'edit',run(()=>fieldDialog(f))),
              iconBtn(`Supprimer ${f.name}`,'trash',()=>{m.fields.splice(i,1);ME.dirty=true;ME.test=null;render();},'danger')));})
            :h('tr',null,h('td',{colspan:4},'Aucun champ : dessinez une zone sur la page ou ajoutez un champ.'))))))),
    h('div',{class:'card'},h('h2',null,icon('save'),'Enregistrement'),
      ro?h('p',{class:'hint'},'Modèle partagé en lecture seule pour votre profil : vous pouvez l’exporter ou le garder pour la session.'):null,
      h('div',{class:'bar'},
        canData('models.write')?btn('Enregistrer dans les données partagées','save',run(saveModelShared),'primary'):null,
        btn('Garder pour cette session','check',run(async()=>saveModelSession())),
        btn('Exporter en JSON','down',()=>exportModel(m)))));
}

/* =========================================================================
   MODULE 2 — TRAITEMENT PAR LOT
   ========================================================================= */
function batchSetFiles(list){
  const all=[...list];
  const pdfs=all.filter(f=>/\.pdf$/i.test(f.name)).sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name));
  MB.files=pdfs;MB.skipped=all.length-pdfs.length;MB.results=[];MB.report=null;render();
}
async function batchRun(){
  need('process.run');
  const sel=findModel(MB.modelKey);
  if(!sel){notify('Choisissez un modèle.','warn');return;}
  if(!MB.files.length){notify('Sélectionnez un dossier ou des fichiers PDF.','warn');return;}
  const model=sel.m;
  Object.assign(MB,{busy:true,cancel:false,results:[]});OCR.reset();
  const t0=Date.now(),startedAt=now();
  render();
  const tbody=document.getElementById('batch-tbody');
  for(let i=0;i<MB.files.length;i++){
    if(MB.cancel)break;
    const f=MB.files[i],path=f.webkitRelativePath||f.name,t1=Date.now();
    setProgress('batch-prog',i/MB.files.length,`Fichier ${i+1} / ${MB.files.length} : ${path}`);
    const res={file:path,size:f.size,pages:0,analysed:0,ocrPages:0,failedPages:0,type:'—',values:{},details:{},status:'Erreur',message:'',durationMs:0};
    try{
      const doc=await PDF.open(new Uint8Array(await f.arrayBuffer()));
      try{
        res.pages=doc.numPages;
        const list=neededPages(model,doc.numPages)||Array.from({length:doc.numPages},(_,k)=>k+1);
        const contents=[];let nat=0,scan=0;
        for(const n of list){
          if(MB.cancel)break;
          const c=await pageContent(doc,n,{noOcr:!MB.ocr,onStatus:t=>setProgress('batch-prog',i/MB.files.length,`Fichier ${i+1} / ${MB.files.length} — ${t}`)});
          contents[n-1]=c;res.analysed++;
          if(c.method==='texte')nat++;else{scan++;if(c.method==='ocr')res.ocrPages++;else res.failedPages++;}
          await sleep(0);
        }
        res.type=scan===0?'Natif':nat===0?'Scanné':'Mixte';
        const miss=[];
        for(const fd of model.fields){const r=extractField(fd,contents);res.values[fd.name]=r.value;res.details[fd.name]=r;if(!r.ok)miss.push(`${fd.label||fd.name} : ${r.msg}`);}
        if(res.failedPages){res.status='Erreur';res.message=`${res.failedPages} page(s) scannée(s) non lue(s) : ${OCR.error?OCR.error.title:'OCR désactivé'}. `+miss.join(' ; ');}
        else if(miss.length){res.status='À vérifier';res.message=miss.join(' ; ');}
        else res.status='OK';
      }finally{PDF.close(doc);}
    }catch(e){const ae=toAppError(e);res.message=`${ae.title} : ${ae.message}`;}
    res.durationMs=Date.now()-t1;
    MB.results.push(res);
    if(tbody){tbody.querySelector('.empty')?.remove();tbody.append(batchRow(res,model));}
    await sleep(0);
  }
  const R=MB.results,cnt=s=>R.filter(r=>r.status===s).length;
  MB.report={type:'rapport-traitement',version:1,app:`${APP.name} ${APP.version}`,model:{id:model.id,name:model.name,revision:model.revision||0},
    startedAt,endedAt:now(),durationMs:Date.now()-t0,cancelled:MB.cancel,
    totals:{files:MB.files.length,processed:R.length,ok:cnt('OK'),toCheck:cnt('À vérifier'),errors:cnt('Erreur'),skippedNonPdf:MB.skipped,
      native:R.filter(r=>r.type==='Natif').length,scanned:R.filter(r=>r.type==='Scanné').length,mixed:R.filter(r=>r.type==='Mixte').length,
      pagesAnalysed:R.reduce((a,r)=>a+r.analysed,0),ocrPages:R.reduce((a,r)=>a+r.ocrPages,0)},
    ocr:{installed:OCR.present(),enabled:MB.ocr,error:OCR.error?OCR.error.message:null},
    files:R.map(r=>({file:r.file,size:r.size,pages:r.pages,analysedPages:r.analysed,ocrPages:r.ocrPages,type:r.type,status:r.status,message:r.message,durationMs:r.durationMs}))};
  MB.busy=false;
  audit('BATCH_RUN',`${R.length} fichiers`);
  notify(MB.cancel?'Traitement interrompu.':`Traitement terminé : ${cnt('OK')} OK, ${cnt('À vérifier')} à vérifier, ${cnt('Erreur')} en erreur.`,MB.cancel?'warn':null);
  render();
}
function batchRow(r,model){
  const cls={OK:'st-ok','À vérifier':'st-warn',Erreur:'st-err'}[r.status];
  return h('tr',null,h('td',null,r.file),h('td',null,r.type),h('td',{class:'num'},r.pages),h('td',{class:'num'},r.ocrPages),
    model.fields.map(f=>{const d=r.details[f.name];return h('td',{class:d&&!d.ok?'st-warn':null,title:d&&d.msg?d.msg:null},r.values[f.name]??'');}),
    h('td',{class:cls},h('strong',null,r.status)),h('td',{class:'small'},r.message));
}
function batchExport(kind){
  const sel=findModel(MB.modelKey);const model=sel?sel.m:{fields:[]};
  const fields=model.fields;
  if(kind==='csv')download(`resultats-${slug(model.name||'lot')}-${stamp()}.csv`,toCsv([['Fichier','Type','Pages','Pages OCR',...fields.map(f=>f.label||f.name),'Statut','Message'],
    ...MB.results.map(r=>[r.file,r.type,r.pages,r.ocrPages,...fields.map(f=>r.values[f.name]??''),r.status,r.message])]),'text/csv;charset=utf-8');
  if(kind==='json')download(`resultats-${slug(model.name||'lot')}-${stamp()}.json`,JSON.stringify({type:'resultats-extraction',version:1,generatedAt:now(),model:MB.report.model,
    results:MB.results.map(r=>({file:r.file,type:r.type,pages:r.pages,ocrPages:r.ocrPages,status:r.status,message:r.message,values:r.values}))},null,2),'application/json');
  if(kind==='report-json')download(`rapport-traitement-${stamp()}.json`,JSON.stringify(MB.report,null,2),'application/json');
  if(kind==='report-csv'){const R=MB.report,T=R.totals;
    download(`rapport-traitement-${stamp()}.csv`,toCsv([['Rapport de traitement',R.app],['Modèle',`${R.model.name} (rév. ${R.model.revision})`],['Début',R.startedAt],['Fin',R.endedAt],['Durée (s)',Math.round(R.durationMs/1000)],
      ['Fichiers PDF',T.files],['Traités',T.processed],['OK',T.ok],['À vérifier',T.toCheck],['Erreurs',T.errors],['Fichiers non PDF ignorés',T.skippedNonPdf],
      ['Natifs',T.native],['Scannés',T.scanned],['Mixtes',T.mixed],['Pages analysées',T.pagesAnalysed],['Pages OCR',T.ocrPages],['OCR',R.ocr.error||(R.ocr.installed?'disponible':'non installé')],[],
      ['Fichier','Taille (octets)','Pages','Pages analysées','Pages OCR','Type','Statut','Message','Durée (ms)'],
      ...R.files.map(f=>[f.file,f.size,f.pages,f.analysedPages,f.ocrPages,f.type,f.status,f.message,f.durationMs])]),'text/csv;charset=utf-8');}
  audit('BATCH_EXPORT',kind);
}
function viewBatch(){
  const models=allModels();
  if(!findModel(MB.modelKey))MB.modelKey=models[0]?models[0].key:'';
  const sel=findModel(MB.modelKey);
  const dirIn=h('input',{type:'file',id:'b-dir',webkitdirectory:true,multiple:true,class:'sr',onchange:e=>batchSetFiles(e.target.files)});
  const filesIn=h('input',{type:'file',id:'b-files',multiple:true,accept:'.pdf,application/pdf',class:'sr',onchange:e=>batchSetFiles(e.target.files)});
  const fields=sel?sel.m.fields:[];
  const done=!MB.busy&&MB.results.length>0;
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Traitement par lot'),
    h('div',{class:'card'},
      h('div',{class:'row'},
        h('div',{class:'fld'},h('label',{for:'b-model'},'Modèle d’extraction'),
          h('select',{id:'b-model',disabled:MB.busy,onchange:e=>{MB.modelKey=e.target.value;MB.results=[];MB.report=null;render();}},
            models.length?models.map(x=>h('option',{value:x.key,selected:x.key===MB.modelKey},`${x.m.name} (${x.src==='shared'?'partagé':'session'}, ${x.m.fields.length} champ(s))`)):h('option',{value:''},'Aucun modèle disponible'))),
        h('div',{class:'fld'},h('span',null,'Fichiers à traiter'),h('div',{class:'bar',style:'margin:0'},
          h('label',{for:'b-dir',class:'btn'+(MB.busy?' disabled':'')},icon('folder'),h('span',null,'Choisir un dossier')),dirIn,
          h('label',{for:'b-files',class:'btn'},icon('file'),h('span',null,'Choisir des PDF')),filesIn))),
      h('p',{class:'hint'},MB.files.length?`${MB.files.length} PDF sélectionné(s)${MB.skipped?`, ${MB.skipped} fichier(s) non PDF ignoré(s)`:''}. Les fichiers sont lus localement, un par un.`:'Aucun fichier sélectionné. Le dossier (et ses sous-dossiers) est lu localement : rien n’est copié ni envoyé.'),
      h('div',{class:'fld chk'},h('input',{type:'checkbox',id:'b-ocr',checked:MB.ocr,disabled:MB.busy,onchange:e=>{MB.ocr=e.target.checked;}}),h('label',{for:'b-ocr'},'OCR local pour les pages sans texte extractible')),
      h('div',{class:'bar'},
        btn('Lancer le traitement','play',run(batchRun),'primary',{disabled:MB.busy||!sel||!MB.files.length}),
        MB.busy?btn('Arrêter','stop',()=>{MB.cancel=true;},'danger'):null,
        done?btn('Effacer les résultats','trash',()=>{MB.results=[];MB.report=null;render();}):null),
      MB.busy?progressBox('batch-prog','Progression du traitement par lot'):null),
    done?h('div',{class:'card'},h('h2',null,icon('down'),'Exports'),
      MB.report?h('p',null,`${MB.report.totals.processed} fichier(s) traité(s) en ${Math.round(MB.report.durationMs/1000)} s : `,
        h('span',{class:'st-ok'},`${MB.report.totals.ok} OK`),', ',h('span',{class:'st-warn'},`${MB.report.totals.toCheck} à vérifier`),', ',h('span',{class:'st-err'},`${MB.report.totals.errors} en erreur`),
        ` — ${MB.report.totals.native} natif(s), ${MB.report.totals.scanned} scanné(s), ${MB.report.totals.mixed} mixte(s), ${MB.report.totals.ocrPages} page(s) OCR.`):null,
      h('div',{class:'bar'},btn('Résultats CSV','down',()=>batchExport('csv'),'primary'),btn('Résultats JSON','down',()=>batchExport('json')),
        btn('Rapport de traitement CSV','list',()=>batchExport('report-csv')),btn('Rapport JSON','list',()=>batchExport('report-json')))):null,
    (MB.busy||MB.results.length)&&sel?h('div',{class:'tw scroll','data-keep':'batch'},h('table',null,h('caption',null,'Résultats consolidés'),
      h('thead',null,h('tr',null,['Fichier','Type','Pages','OCR',...fields.map(f=>f.label||f.name),'Statut','Message'].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',{id:'batch-tbody'},MB.results.length?MB.results.map(r=>batchRow(r,sel.m)):h('tr',{class:'empty'},h('td',{colspan:fields.length+6},'Traitement en cours…'))))):null);
}

/* =========================================================================
   RÈGLES DCP
   ========================================================================= */
async function saveRules(mut){
  need('rules.write',true);
  const data=structuredClone((S.docs.rules&&S.docs.rules.data)||BUILTIN_RULES.map(r=>({id:r.id,enabled:r.enabled})));
  mut(data);
  await saveDoc('rules',data);audit('RULES_UPDATE','dcp-rules');render();
}
async function ruleDialog(kind,r){
  const isNew=!r;const base=r?structuredClone(r):{id:uid(),kind,type:'PERSONNE',label:'',enabled:true,pattern:'',flags:'i',terms:[]};
  const fields=[{name:'label',label:'Libellé',required:true,value:base.label,max:80},{name:'type',label:'Type de donnée',type:'select',value:base.type,options:Object.entries(DCP_TYPES)}];
  if(kind==='regex')fields.push({name:'pattern',label:'Expression régulière',required:true,value:base.pattern,max:500,hint:'Syntaxe JavaScript. Si un groupe capturant 1 existe, seul ce groupe est masqué.'},{name:'ci',label:'Insensible à la casse',type:'checkbox',value:(base.flags||'').includes('i')});
  else fields.push({name:'terms',label:'Termes (un par ligne)',type:'textarea',rows:8,required:true,value:(base.terms||[]).join('\n'),max:20000,hint:'Ex. noms de personnes ou d’établissements toujours à masquer.'});
  const v=await formDialog({title:isNew?(kind==='regex'?'Nouvelle règle (expression régulière)':'Nouveau dictionnaire'):'Modifier la règle',fields,submit:'Enregistrer',
    onSubmit:async v=>{if(kind==='regex'){try{new RegExp(v.pattern,'u');}catch(e){return 'Expression invalide : '+e.message;}}}});
  if(!v)return;
  Object.assign(base,{label:v.label,type:v.type});
  if(kind==='regex')Object.assign(base,{pattern:v.pattern,flags:v.ci?'i':''});else base.terms=v.terms.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  await saveRules(d=>{const i=d.findIndex(x=>x.id===base.id);if(i<0)d.push(base);else d[i]=base;});
}
function viewRules(){
  const rules=effectiveRules(),canW=canData('rules.write');
  const toggle=r=>run(async e=>{const on=e.target.checked;await saveRules(d=>{const x=d.find(y=>y.id===r.id);if(x)x.enabled=on;else d.push({id:r.id,enabled:on});});});
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Règles de détection des DCP'),
    h('p',{class:'hint'},canW?'Les règles sont enregistrées dans dcp-rules.json et s’appliquent à tous les postes.':'Lecture seule : seul un gestionnaire (données connectées) peut modifier les règles. '+(S.access!=='READY'?'Données non connectées : règles par défaut.':'')),
    canW?h('div',{class:'bar'},btn('Ajouter une expression régulière','plus',run(()=>ruleDialog('regex'))),btn('Ajouter un dictionnaire','plus',run(()=>ruleDialog('dict')))):null,
    h('div',{class:'tw'},h('table',null,h('caption',null,`${rules.filter(r=>r.enabled).length} règle(s) active(s) sur ${rules.length}`),
      h('thead',null,h('tr',null,['Active','Règle','Type','Méthode',''].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',null,rules.map(r=>{const id='r'+r.id;return h('tr',null,
        h('td',null,h('input',{type:'checkbox',id,checked:r.enabled,disabled:!canW,onchange:toggle(r)})),
        h('td',null,h('label',{for:id},r.label||r.id)),h('td',null,DCP_TYPES[r.type]||r.type),
        h('td',{class:'small'},r.kind==='builtin'?'Intégrée':r.kind==='regex'?h('code',null,r.pattern):`Dictionnaire (${(r.terms||[]).length} terme(s))`),
        h('td',{class:'act'},canW&&r.kind!=='builtin'?[iconBtn(`Modifier ${r.label}`,'edit',run(()=>ruleDialog(r.kind,r))),' ',
          iconBtn(`Supprimer ${r.label}`,'trash',run(async()=>{if(await confirmDialog('Supprimer la règle ?',r.label,true,'Supprimer'))await saveRules(d=>{const i=d.findIndex(x=>x.id===r.id);if(i>=0)d.splice(i,1);});}),'danger')]:null));})))));
}

/* =========================================================================
   DROITS, COMPTES, AUDIT, DONNÉES
   ========================================================================= */
function viewRights(){
  const full=canData('rights.manage'),mgr=canData('rights.user');
  const work=structuredClone(Object.keys(PROFILES).map(p=>({profile:p,perms:permsOf(p)})));
  const editable=(p,perm)=>{
    if(full)return !(LOCKED[p]||[]).includes(perm);
    if(mgr)return p==='USER'&&permsOf('MANAGER').includes(perm)&&!perm.startsWith('rights.');
    return false;
  };
  const save=run(async()=>{
    if(full&&!await requireRecentAuth())return;
    const tbl=document.getElementById('rights-tbl');
    const data=work.map(w=>({profile:w.profile,perms:PERM_DEFS.map(d=>d[0]).filter(perm=>{const c=tbl.querySelector(`input[data-p="${w.profile}"][data-perm="${perm}"]`);return c?c.checked:w.perms.includes(perm);})}));
    if(!full){const cur=rightsData();for(const d of data)if(d.profile!=='USER')d.perms=(cur.find(x=>x.profile===d.profile)||{perms:permsOf(d.profile)}).perms;}
    await saveDoc('rights',data);audit('RIGHTS_UPDATE',full?'all':'USER');notify('Droits enregistrés.');render();
  });
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Droits par profil'),
    h('p',{class:'hint'},full?'Administrateur : tous les droits sont modifiables, sauf ceux qui garantissent l’administration (verrouillés).':'Gestionnaire : vous pouvez ajuster les droits du profil Utilisateur, dans la limite de vos propres droits.'),
    h('div',{class:'tw'},h('table',{id:'rights-tbl'},h('caption',null,'Droits enregistrés dans rights.json'),
      h('thead',null,h('tr',null,h('th',{scope:'col'},'Droit'),Object.values(PROFILES).map(p=>h('th',{scope:'col'},p)))),
      h('tbody',null,PERM_DEFS.map(([perm,label])=>h('tr',null,h('th',{scope:'row',style:'position:static'},label,h('div',{class:'small muted'},perm)),
        work.map(w=>h('td',null,h('input',{type:'checkbox','data-p':w.profile,'data-perm':perm,'aria-label':`${label} — ${PROFILES[w.profile]}`,checked:w.perms.includes(perm),disabled:!editable(w.profile,perm)})))))))),
    h('div',{class:'bar'},btn('Enregistrer les droits','save',save,'primary')));
}
async function saveUsers(mut){
  need('accounts.manage',true);
  const data=structuredClone(S.docs.users.data);mut(data);
  if(!data.some(a=>a.active&&a.profiles.includes('ADMIN')))throw new AppError('AUTH-LAST_ADMIN','Dernier administrateur','Il doit toujours rester au moins un administrateur actif.','Créer ou conserver un autre administrateur.');
  await saveDoc('users',data);
}
async function accountForm(a){
  if(!await requireRecentAuth())return;
  const isNew=!a;
  const fields=[];
  if(isNew)fields.push({name:'login',label:'Identifiant',required:true,max:40,hint:'3 à 40 caractères : lettres, chiffres, . _ -'});
  fields.push({name:'name',label:'Nom affiché',required:true,max:80,value:a?a.displayName:''},
    {name:'mgr',label:'Profil Gestionnaire',type:'checkbox',value:a?a.profiles.includes('MANAGER'):true},{name:'adm',label:'Profil Administrateur',type:'checkbox',value:a?a.profiles.includes('ADMIN'):false});
  if(isNew)fields.push({name:'pwd',label:'Mot de passe temporaire',type:'password',required:true,hint:`${CFG.minPwd} caractères minimum ; à remplacer à la première connexion`,autocomplete:'new-password'});
  const r=await formDialog({title:isNew?'Nouveau compte':`Modifier — ${a.login}`,fields,submit:isNew?'Créer':'Enregistrer',
    onSubmit:async v=>{
      if(!v.mgr&&!v.adm)return 'Choisir au moins un profil.';
      const profiles=[v.mgr&&'MANAGER',v.adm&&'ADMIN'].filter(Boolean);
      if(isNew){
        if(!/^[A-Za-z0-9._-]{3,40}$/.test(v.login))return 'Identifiant invalide.';
        const pe=pwdError(v.pwd);if(pe)return pe;
        if(S.docs.users.data.some(x=>x.login.toLowerCase()===v.login.toLowerCase()))return 'Cet identifiant existe déjà.';
        const cred=await makeCred(v.pwd);
        const ak=(profiles.includes('ADMIN')&&S.auditSK)?{auditKey:await wrapAuditKey(S.auditSK,v.pwd)}:{};
        await saveUsers(d=>d.push({id:uid(),login:v.login,displayName:v.name,profiles,active:true,mustChange:true,...cred,...ak,createdAt:now()}));
      }else{await saveUsers(d=>Object.assign(d.find(x=>x.id===a.id),{displayName:v.name,profiles}));
        if(profiles.includes('ADMIN')&&!a.profiles.includes('ADMIN')&&S.auditSK)notify('Pour donner à ce compte l’accès à la clé d’audit, réinitialisez son mot de passe.','warn');}
    }});
  if(r){audit(isNew?'ACCOUNT_CREATE':'ACCOUNT_UPDATE',isNew?r.login:a.login);notify(isNew?'Compte créé.':'Compte modifié.');if(S.account&&a&&a.id===S.account.id)await reload();else render();}
}
async function toggleAccount(a){
  if(!await requireRecentAuth())return;
  await saveUsers(d=>{const x=d.find(y=>y.id===a.id);x.active=!x.active;});
  audit(a.active?'ACCOUNT_DISABLE':'ACCOUNT_ENABLE',a.login);render();
}
async function resetPassword(a){
  if(!await requireRecentAuth())return;
  const r=await formDialog({title:`Réinitialiser — ${a.login}`,fields:[{name:'pwd',label:'Nouveau mot de passe temporaire',type:'password',required:true,autocomplete:'new-password'}],submit:'Réinitialiser',
    onSubmit:async v=>{const pe=pwdError(v.pwd);if(pe)return pe;const cred=await makeCred(v.pwd);const ak=(a.profiles.includes('ADMIN')&&S.auditSK)?{auditKey:await wrapAuditKey(S.auditSK,v.pwd)}:{};await saveUsers(d=>Object.assign(d.find(y=>y.id===a.id),cred,ak,{mustChange:true}));}});
  if(r){audit('PASSWORD_RESET',a.login);notify('Mot de passe réinitialisé.');}
}
function viewAccounts(){
  const list=S.docs.users.data;
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Comptes'),
    h('div',{class:'bar'},btn('Nouveau compte','plus',run(()=>accountForm()),'primary')),
    h('p',{class:'hint'},'Le profil Utilisateur ne nécessite pas de compte. Mots de passe hachés (PBKDF2-SHA256, sel aléatoire par compte) dans users.json ; aucun mot de passe en clair.'),
    h('div',{class:'tw'},h('table',null,h('caption',null,`${list.length} compte(s)`),
      h('thead',null,h('tr',null,['Identifiant','Nom','Profils','État','Actions'].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',null,list.map(a=>h('tr',null,h('td',null,a.login),h('td',null,a.displayName),h('td',null,a.profiles.map(p=>PROFILES[p]).join(', ')),
        h('td',null,a.active?'Actif':'Désactivé',a.mustChange?h('div',{class:'small muted'},'mot de passe temporaire'):null),
        h('td',{class:'act'},btn('Modifier','edit',run(()=>accountForm(a)),'sm'),' ',btn(a.active?'Désactiver':'Activer',null,run(()=>toggleAccount(a)),'sm'),' ',btn('Réinitialiser le mot de passe','lock',run(()=>resetPassword(a)),'sm'))))))));
}
function viewAudit(){
  const box=h('div',null,h('p',{style:'padding:12px'},'Chargement…'));
  const mon=h('input',{type:'month',id:'am',class:'inp',value:now().slice(0,7)});
  const load=async()=>{
    try{
      box.replaceChildren(h('p',{style:'padding:12px'},'Vérification du journal…'));
      const R=await auditReport(mon.value);
      if(!R.files.length&&!R.findings.length){box.replaceChildren(h('p',{style:'padding:12px'},'Aucun événement pour ce mois.'));return;}
      const chainsOk=R.files.filter(f=>f.chain.ok).length;
      const lines=[
        h('li',null,`${R.events.length} événement(s) dans ${R.files.length} fichier(s) de session — chaînes d’empreintes : `,
          h('span',{class:chainsOk===R.files.length?'st-ok':'st-err'},chainsOk===R.files.length?'toutes cohérentes':`${R.files.length-chainsOk} rompue(s)`)),
        h('li',null,`Scellés : ${R.seals.total} (${R.seals.valid} valide(s)${R.seals.invalid?`, ${R.seals.invalid} invalide(s)`:''}) — `,
          R.keyed?h('span',{class:R.findings.length?'st-err':'st-ok'},R.findings.length?'anomalies détectées':'vérification de la signature : OK')
            :h('span',{class:'st-warn'},'signature non vérifiable : clé d’audit non déverrouillée (se connecter avec le compte administrateur qui la détient)')),
        R.keyed?h('li',null,R.unsealed?`${R.unsealed} événement(s) non encore scellé(s) (dans ${R.unsealedFiles} fichier(s)) : ils ne sont pas encore protégés contre une modification.`:'Tous les événements sont scellés.'):null];
      const bad=R.findings.length?h('div',{class:'banner error',role:'alert'},icon('alert'),h('div',{class:'grow'},h('strong',null,'Anomalies :'),h('ul',null,R.findings.map(f=>h('li',null,f.text))))):null;
      const rows=R.events.sort((x,y)=>String(y.timestampUtc).localeCompare(String(x.timestampUtc))).slice(0,500);
      box.replaceChildren(h('ul',{style:'margin:8px 0 12px'},lines),bad,
        h('div',{class:'tw scroll'},h('table',null,h('caption',null,`${R.events.length} événement(s)${R.events.length>500?' — 500 plus récents affichés':''}`),
          h('thead',null,h('tr',null,['Date','Profil','Action','Ressource','Résultat','Session'].map(t=>h('th',{scope:'col'},t)))),
          h('tbody',null,rows.map(e=>h('tr',null,h('td',null,fmtTs(e.timestampUtc)),h('td',null,PROFILES[e.profile]||e.profile),h('td',null,e.action),h('td',null,e.resource),
            h('td',{class:e.result==='ALERT'||e.result==='FAILED'?'st-err':null},e.result),h('td',{class:'small muted'},String(e.sessionId||'').slice(0,8))))))));
    }catch(e){fail(e);}
  };
  const seal=run(async()=>{
    const r=await sealAudit(S.auditSK,{by:S.account?S.account.id:null});
    audit('AUDIT_SEAL',r?`${r.sealed} fichier(s)`:'-',r&&r.alerts.length?'ALERT':'OK');
    notify(r&&r.alerts.length?`${r.alerts.length} anomalie(s) : les fichiers concernés n’ont pas été scellés.`:(r&&r.sealed?`Journal scellé (${r.sealed} fichier(s)).`:'Rien de nouveau à sceller.'),r&&r.alerts.length?'error':null);
    await auditQ;await load();
  });
  mon.addEventListener('change',load);setTimeout(load,0);
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Journal d’audit'),
    h('p',{class:'hint'},'Événements minimisés : aucune donnée personnelle ni nom de document. Un fichier par session ; chaîne d’empreintes ; scellés signés avec une clé que seul un administrateur peut déverrouiller. Les scellés sont créés à chaque connexion et déconnexion d’un administrateur.'),
    h('div',{class:'bar'},h('label',{for:'am'},'Mois : '),mon,btn('Vérifier à nouveau','refresh',load,'sm'),S.auditSK?btn('Sceller maintenant','lock',seal,'sm'):null),box);
}
async function doBackup(){
  need('folder.manage',true);
  const st=stamp();let n=0;
  for(const k of Object.keys(FILES)){const r=await readDoc(FILES[k]);if(r){await writeRaw(`backups/${st}/${FILES[k]}`,r.doc);n++;}}
  const bd=await dirAt(S.handle,['backups'],false);const names=[];
  for await(const [nm,hd] of bd.entries())if(hd.kind==='directory')names.push(nm);
  names.sort();
  for(const nm of names.slice(0,Math.max(0,names.length-CFG.keepBackups)))await bd.removeEntry(nm,{recursive:true});
  audit('BACKUP',st);notify(`Sauvegarde créée (${n} fichier(s), ${st}).`);
}
async function changeFolder(){need('folder.manage',true);if(!await requireRecentAuth())return;accessModal('change');}
async function forgetFolder(){
  if(!await confirmDialog('Désassocier ce poste ?','Le navigateur oubliera le dossier de données. Les fichiers ne sont pas supprimés. Il faudra sélectionner à nouveau le dossier.',true,'Désassocier'))return;
  audit('FOLDER_FORGET','-');await auditQ;
  await idbDel('dataDirHandle');
  Object.assign(S,{handle:null,env:null,access:'NO_FOLDER',docs:{users:null,rights:null,models:null,rules:null},meta:{}});
  logout('Poste désassocié du dossier de données.');
}
function viewData(){
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Données'),
    h('div',{class:'card'},h('dl',{class:'kv'},h('dt',null,'Dossier'),h('dd',null,S.env.label),
      ...Object.entries(FILES).flatMap(([k,f])=>[h('dt',null,f),h('dd',null,S.docs[k]?`version ${S.docs[k].version} — mis à jour ${fmtTs(S.docs[k].updatedAt)} — ${S.docs[k].data.length} entrée(s)`:'absent (valeurs par défaut)')]))),
    h('div',{class:'bar'},btn('Recharger','refresh',run(async()=>{await reload();notify('Données rechargées.');})),btn('Créer une sauvegarde','db',run(doBackup),'primary'),btn('Changer de dossier','folder',run(changeFolder)),btn('Désassocier ce poste','x',run(forgetFolder),'danger')),
    h('p',{class:'hint'},'Limite : une application locale ne peut pas empêcher une personne ayant accès au dossier OneDrive de modifier les fichiers JSON. Les droits OneDrive / SharePoint du dossier restent la barrière essentielle.'));
}

/* =========================================================================
   DIAGNOSTIC ET RAPPORT DE COMPATIBILITÉ file://
   ========================================================================= */
const TEST_PDF='%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 44>>stream\nBT /F1 18 Tf 20 40 Td (Test PDF OK) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
function diagChecks(){
  const w=window.EMBEDDED_WASM||{};
  return [
    ['Protocole',location.protocol,location.protocol==='file:'?'ok':'info'],
    ['Navigateur',navigator.userAgent,'info'],
    ['File System Access API (dossier OneDrive)',hasFSA()?'disponible':'absente (Firefox/Safari) : données partagées indisponibles',hasFSA()?'ok':'warn'],
    ['Dossier de données',S.access==='READY'&&S.scan?`${S.scan.base.length}/4 fichiers de base, ${S.scan.dirs.length} dossier(s), ${S.scan.conflicts.length} copie(s) de conflit, ${S.scan.temps.length} fichier(s) temporaire(s)`:'non connecté',S.access==='READY'&&S.scan?(S.scan.conflicts.length?'err':S.scan.temps.length?'warn':'ok'):'info'],
    ['IndexedDB',window.indexedDB?'disponible':'absente',window.indexedDB?'ok':'err'],
    ['Web Crypto (PBKDF2)',crypto.subtle?'disponible':'absente',crypto.subtle?'ok':'err'],
    ['WebAssembly',typeof WebAssembly==='object'?'disponible':'absent',typeof WebAssembly==='object'?'ok':'err'],
    ['PDF.js embarqué',PDF.ok()?`version ${PDF.version()} (thread principal)`:'absent',PDF.ok()?'ok':'err'],
    ['Décodeurs PDF embarqués',['jbig2.wasm','openjpeg.wasm','qcms_bg.wasm'].map(k=>`${k.split('.')[0]} ${w[k]?'✓':'✗'}`).join(', '),w['jbig2.wasm']?'ok':'warn'],
    ['OCR Tesseract.js embarqué',OCR.present()?`présent${Tesseract.version?' v'+Tesseract.version:''}${wasmSimd()?' · WebAssembly SIMD disponible':' · SIMD absent (OCR impossible)'}`:'absent',OCR.present()&&wasmSimd()?'ok':'err'],
    ['Blocage réseau (CSP connect-src none)',D.net||'non testé',D.netOk===true?'ok':D.netOk===false?'err':'info'],
    ['Lecture PDF (auto-test)',D.pdf||'non testé',D.pdfOk===true?'ok':D.pdfOk===false?'err':'info'],
    ['Web Worker (blob:)',D.worker||'non testé',D.workerOk===true?'ok':D.workerOk===false?'warn':'info'],
    ['Démarrage OCR',D.ocr||'non testé',D.ocrOk===true?'ok':D.ocrOk===false?'warn':'info'],
    ['Caviardage graphique (PDF image)',D.red||'non testé',D.redOk===true?'ok':D.redOk===false?'err':'info'],
    ['Redressement des scans',D.skew||'non testé',D.skewOk===true?'ok':D.skewOk===false?'warn':'info'],
    ['Expressions régulières avancées, BigInt, structuredClone',D.regexOk===undefined?'non testé':D.regexOk?'disponibles':'absents',D.regexOk===true?'ok':D.regexOk===false?'err':'info'],
    ['Origin Private File System (tests)',navigator.storage&&navigator.storage.getDirectory?'disponible':'absent','info']];
}
async function diagRunAll(){
  try{await fetch('https://example.org/',{mode:'no-cors',cache:'no-store'});D.net='requête NON bloquée';D.netOk=false;}catch(e){D.net='requête bloquée avant envoi';D.netOk=true;}
  try{const doc=await PDF.open(new TextEncoder().encode(TEST_PDF));const t=await PDF.pageText(doc,1);PDF.close(doc);D.pdfOk=/Test PDF OK/.test(t.text);D.pdf=D.pdfOk?'texte natif extrait':'texte non reconnu : '+t.text;}catch(e){D.pdfOk=false;D.pdf=toAppError(e).message;}
  D.workerOk=await new Promise(res=>{try{const u=URL.createObjectURL(new Blob(['postMessage(42)'],{type:'text/javascript'}));const wk=new Worker(u);const t=setTimeout(()=>{wk.terminate();res(false);},3000);wk.onmessage=()=>{clearTimeout(t);wk.terminate();res(true);};wk.onerror=()=>{clearTimeout(t);res(false);};}catch(e){res(false);}});
  D.worker=D.workerOk?'autorisé':'bloqué';
  /* Caviardage graphique : rendu d'une page, rectangle noir, JPEG, écriture d'un PDF puis relecture par PDF.js (aucun texte attendu) */
  try{
    const doc=await PDF.open(new TextEncoder().encode(TEST_PDF)),pg=await doc.getPage(1),cv=await PDF.render(pg,2);
    REDACT.paint(cv,[{x:10,y:10,w:60,h:14,e:{label:'X_1',type:'X',value:'x'}}],2,'mask');
    const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',0.85)),jpg=new Uint8Array(await blob.arrayBuffer());
    const out=REDACT.writePdf([{w:pg.view[2],h:pg.view[3],pw:cv.width,ph:cv.height,jpg}],'test');
    const d2=await PDF.open(out),tc=await (await d2.getPage(1)).getTextContent(),back=await PDF.render(await d2.getPage(1),1);
    const px=back.getContext('2d').getImageData(40,17,1,1).data;
    D.redOk=tc.items.length===0&&px[0]<40;D.red=D.redOk?`PDF image écrit (${Math.round(out.length/1024)} Ko), sans texte, zone noircie vérifiée`:'échec (texte restant ou zone non noircie)';
    PDF.close(doc);PDF.close(d2);
  }catch(e){D.redOk=false;D.red=toAppError(e).message;}
  /* Redressement : texte synthétique incliné de 3°, l'angle estimé doit être proche */
  try{
    const c=document.createElement('canvas');c.width=900;c.height=600;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,900,600);g.fillStyle='#000';g.font='20px sans-serif';
    g.translate(450,300);g.rotate(3*Math.PI/180);g.translate(-450,-300);for(let i=0;i<14;i++)g.fillText('Ligne de texte numéro '+i+' pour mesurer l’inclinaison du scan',40,60+i*34);
    const a=IMG.skew(IMG.binarize(IMG.stretch(IMG.gray(c)),31,0.15));D.skewOk=Math.abs(a-3)<=0.6;D.skew=`inclinaison de 3° mesurée : ${a}°`;
  }catch(e){D.skewOk=false;D.skew=toAppError(e).message;}
  try{D.regexOk=new RegExp('(?<![\\p{L}])é','u').test('é')&&typeof BigInt==='function'&&typeof structuredClone==='function';}catch(e){D.regexOk=false;}
  if(OCR.present()){OCR.reset();try{await OCR.init();D.ocrOk=true;D.ocr='moteur et langue française chargés';}catch(e){D.ocrOk=false;D.ocr=toAppError(e).message+' '+toAppError(e).action;}}
  else{D.ocrOk=false;D.ocr='Composants OCR absents du fichier.';}
  render();
}
function viewDiag(){
  const checks=diagChecks();
  const cls={ok:'st-ok',warn:'st-warn',err:'st-err',info:''};
  return h('section',null,h('h1',{tabindex:'-1',id:'vt'},'Diagnostic du poste'),
    h('p',{class:'hint'},'Vérifie le comportement du navigateur en mode file://. Exportez le rapport pour constituer le rapport de tests de compatibilité (un par navigateur cible).'),
    h('div',{class:'bar'},btn('Lancer les tests','play',run(diagRunAll),'primary'),
      btn('Exporter le rapport de compatibilité','down',()=>download(`compatibilite-${slug(navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d]+/)?.[0]||'navigateur')}-${stamp()}.json`,
        JSON.stringify({type:'rapport-compatibilite',app:`${APP.name} ${APP.version}`,date:now(),userAgent:navigator.userAgent,protocol:location.protocol,checks:diagChecks().map(([n,r,s])=>({test:n,resultat:r,statut:s}))},null,2),'application/json'))),
    h('div',{class:'tw'},h('table',null,h('caption',null,'Résultats'),h('thead',null,h('tr',null,['Test','Résultat'].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',null,checks.map(([n,r,s])=>h('tr',null,h('td',null,n),h('td',{class:cls[s]},r)))))),
    h('div',{class:'card'},h('h2',null,icon('alert'),'Si l’OCR ne démarre pas'),
      h('p',null,'L’OCR est embarqué dans ce fichier et fonctionne sans option de navigateur, sans serveur ni installation : le moteur s’exécute dans un Web Worker créé en mémoire (blob:), sans accès au réseau.'),
      h('p',null,'S’il ne démarre pas, la cause probable est une stratégie du poste qui désactive les Web Workers, ou un navigateur sans WebAssembly SIMD (utiliser une version récente de Chrome ou Edge). La lecture des PDF natifs, l’anonymisation et l’extraction par zone n’ont pas besoin de l’OCR.')));
}

/* =========================================================================
   RENDU
   ========================================================================= */
const TABS=[
  ['anon','Anonymisation','scan',()=>can('process.run')],
  ['models','Modèles','crop',()=>can('process.run')],
  ['batch','Traitement par lot','layers',()=>can('process.run')],
  ['rules','Règles DCP','filter',()=>can('process.run')],
  ['rights','Droits','key',()=>canData('rights.manage')||canData('rights.user')],
  ['accounts','Comptes','users',()=>canData('accounts.manage')],
  ['audit','Audit','clock',()=>canData('audit.read')],
  ['data','Données','db',()=>canData('folder.manage')],
  ['diag','Diagnostic','cpu',()=>true]];
const VIEWS={anon:viewAnon,models:viewModels,batch:viewBatch,rules:viewRules,rights:viewRights,accounts:viewAccounts,audit:viewAudit,data:viewData,diag:viewDiag};
/* Mémorise l'élément focalisé dans #app (par id, sinon par chemin dans l'arbre) pour le retrouver après reconstruction. */
function focusSnapshot(app){
  const el=document.activeElement;
  if(!el||el===document.body||el===app||!app.contains(el))return null;
  if(el.id)return {id:el.id};
  const path=[];
  for(let n=el;n!==app;n=n.parentNode)path.unshift(Array.prototype.indexOf.call(n.parentNode.children,n));
  return {path,tag:el.tagName};
}
function focusRestore(app,snap){
  if(!snap)return;
  let el=null;
  if(snap.id)el=document.getElementById(snap.id);
  else{el=app;for(const i of snap.path){el=el&&el.children[i];}if(el&&el.tagName!==snap.tag)el=null;}
  if(el&&typeof el.focus==='function'&&!el.disabled)el.focus({preventScroll:true});
}
function render(){
  const app=document.getElementById('app');
  const keep={};app.querySelectorAll('[data-keep]').forEach(el=>keep[el.dataset.keep]=el.scrollTop);
  const snap=focusSnapshot(app),sy=window.scrollY;
  const rw=S.access==='READY'&&(can('models.write')||can('rules.write')||can('accounts.manage')||can('rights.manage')||can('rights.user'));
  const header=h('header',null,
    h('div',{class:'brand'},icon('shield'),APP.name,h('small',null,'v'+APP.version)),
    h('div',{class:'tools'},
      h('span',{class:'badge',title:'Dossier de données'},icon('folder'),S.env&&S.access==='READY'?S.env.label:'Données non connectées'),
      S.access==='READY'?h('span',{class:'badge'},rw?'Lecture-écriture':'Lecture seule'):null,
      h('button',{type:'button',class:'btn',onclick:profileDialog,'aria-haspopup':'dialog'},icon(PROFILE_IC[S.profile]),h('span',null,'Profil : '+PROFILES[S.profile]+(S.account?` (${S.account.login})`:''))),
      S.profile!=='USER'&&S.access==='READY'?btn('Mon mot de passe','lock',run(()=>changeOwnPassword(false))):null,
      S.profile!=='USER'?btn('Déconnexion','logout',()=>logout()):null));
  const tabs=TABS.filter(t=>t[3]());
  if(!tabs.some(t=>t[0]===S.view))S.view=tabs[0][0];
  const nav=h('nav',{'aria-label':'Navigation principale'},tabs.map(t=>h('button',{type:'button',class:'btn','aria-current':S.view===t[0]?'page':null,
    onclick:()=>{if(MB.busy&&t[0]!=='batch'){notify('Traitement par lot en cours : arrêtez-le avant de changer d’écran.','warn');return;}S.view=t[0];render();document.getElementById('vt')?.focus();}},icon(t[2]),h('span',null,t[1]))));
  let banner;
  const isAdmin=S.profile==='ADMIN';
  if(S.access==='READY')banner=h('div',{class:'banner ok',role:'status'},icon('check'),h('span',{class:'grow'},`Données connectées : ${S.env.label}.`));
  else if(S.access==='NO_FOLDER')banner=h('div',{class:'banner warn',role:'status'},icon('alert'),
    h('span',{class:'grow'},isAdmin?'Aucun dossier de données n’est associé à ce poste.':'Données non configurées, contactez l’administrateur. Les modules de traitement restent utilisables localement (modèles par import JSON).'),
    isAdmin?btn('Sélectionner le dossier de données','folder',()=>accessModal('select'),'primary'):null);
  else if(S.access==='NEEDS_PERMISSION')banner=h('div',{class:'banner warn',role:'status'},icon('lock'),h('span',{class:'grow'},`Autorisation d’accès au dossier « ${S.env.label} » requise.`),btn('Autoriser l’accès','folder',()=>accessModal('permission'),'primary'));
  else if(S.access==='UNSUPPORTED')banner=h('div',{class:'banner warn',role:'status'},icon('alert'),h('span',{class:'grow'},'Ce navigateur ne permet pas l’accès au dossier de données (File System Access API absente : utilisez Chrome ou Edge). Les modules de traitement restent utilisables en local.'));
  else if(S.access==='ERROR')banner=h('div',{class:'banner error',role:'alert'},icon('alert'),h('span',{class:'grow'},S.error?`${S.error.code} — ${S.error.title}. ${S.error.message} ${S.error.action}`:'Erreur'),
    btn('Réessayer','refresh',()=>{if(S.handle){S.access='NEEDS_PERMISSION';render();accessModal('permission');}else start();}),
    isAdmin||!S.handle?btn('Sélectionner un dossier','folder',()=>accessModal(S.handle?'change':'select')):null);
  else banner=h('div',{class:'banner',role:'status'},h('span',{class:'grow'},'Démarrage…'));
  let main;
  try{main=VIEWS[S.view]();}catch(e){console.error(e);main=h('div',{class:'card'},h('p',{class:'st-err'},'Erreur d’affichage : '+toAppError(e).message));}
  const sc=S.access==='READY'?S.scan:null;
  const syncBanner=sc&&sc.conflicts.length?h('div',{class:'banner warn',role:'alert'},icon('alert'),h('span',{class:'grow'},
      isAdmin?`Copies de conflit OneDrive détectées dans le dossier de données : ${sc.conflicts.join(', ')}. Deux postes ont modifié le même fichier en même temps : comparez-les dans l’Explorateur, conservez la bonne version puis supprimez la copie. Tant que cela n’est pas fait, des comptes, modèles ou règles peuvent manquer.`
        :'Un conflit de synchronisation OneDrive a été détecté sur les données partagées : prévenez l’administrateur.')):null;
  app.replaceChildren(header,nav,banner,...(syncBanner?[syncBanner]:[]),h('main',{id:'main',tabindex:'-1'},main));
  app.querySelectorAll('[data-keep]').forEach(el=>{if(keep[el.dataset.keep])el.scrollTop=keep[el.dataset.keep];});
  focusRestore(app,snap);
  if(window.scrollY!==sy)window.scrollTo(0,sy);
}

/* Effacement des données métier en mémoire à la fermeture de l'onglet */
window.addEventListener('pagehide',()=>{
  Object.assign(M1,{file:null,pages:null,entities:[]});
  if(ME.ref&&ME.ref.doc)try{PDF.close(ME.ref.doc);}catch(e){}
  Object.assign(ME,{model:null,ref:null});Object.assign(MB,{files:[],results:[],report:null});S.sessionModels=[];
  OCR.terminate();
});
window.addEventListener('unhandledrejection',e=>{e.preventDefault();fail(e.reason);});
render();
start();
