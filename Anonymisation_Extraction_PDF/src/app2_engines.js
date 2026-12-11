
/* =========================================================================
   MOTEURS : PDF (PDF.js embarqué), OCR (Tesseract.js local), détection DCP, extraction
   ========================================================================= */

/* ---- Ressources binaires embarquées pour PDF.js (décodeurs JBIG2, JPEG 2000, ICC en WebAssembly).
   PDF.js les demande via cette fabrique : aucun fetch(), donc compatible file://. ---- */
const _wasmCache={};
class EmbeddedDataFactory{
  constructor(opts){this.opts=opts||{};}
  async fetch({kind,filename}){
    const src=window.EMBEDDED_WASM||{};
    if(kind==='wasmUrl'&&src[filename]){return _wasmCache[filename]||(_wasmCache[filename]=b64d(src[filename]));}
    throw new Error(`Ressource non embarquée : ${kind}/${filename}`);
  }
}
const PDF={
  ok:()=>!!(window.pdfjsLib&&window.pdfjsWorker&&window.pdfjsWorker.WorkerMessageHandler),
  version:()=>window.pdfjsLib?pdfjsLib.version:null,
  async open(bytes){
    if(!PDF.ok())throw new AppError('PDF-ENGINE','Moteur PDF absent','La bibliothèque PDF.js n’est pas chargée.','Utiliser le fichier index.html complet livré.');
    // Le « worker » PDF.js tourne dans le thread principal (window.pdfjsWorker) : pas de Web Worker requis en file://
    const task=pdfjsLib.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false,BinaryDataFactory:EmbeddedDataFactory,
      wasmUrl:'embedded:/',useSystemFonts:true,enableXfa:false,verbosity:0,stopAtErrors:false});
    const doc=await task.promise;doc.__task=task;return doc;
  },
  close(doc){try{(doc.loadingTask||doc.__task).destroy();}catch(e){}},
  /* Texte natif d'une page, en coordonnées « points », origine en haut à gauche (rotation appliquée). */
  async pageText(doc,n){
    const page=await doc.getPage(n);
    const vp=page.getViewport({scale:1});
    const tc=await page.getTextContent();
    const items=[];
    for(const it of tc.items){
      if(!it.str)continue;
      const [a,b,c,d,e,f]=it.transform;
      const hgt=Math.hypot(c,d)||Math.hypot(a,b)||10;
      const [x,y]=vp.convertToViewportPoint(e,f);
      const w=Math.abs(it.width)||it.str.length*hgt*0.5;
      items.push({str:it.str,x,y:y-hgt,w,h:hgt});
    }
    const text=linesToText(toLines(items));
    return {page,width:vp.width,height:vp.height,items,text,chars:text.replace(/\s/g,'').length};
  },
  async render(page,scale){
    const vp=page.getViewport({scale});
    const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
    const ctx=cv.getContext('2d',{willReadFrequently:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
    await page.render({canvasContext:ctx,canvas:cv,viewport:vp}).promise;
    return cv;
  }
};

/* ---- Regroupement des fragments de texte en lignes (texte natif ou mots OCR) ---- */
function toLines(items){
  const arr=items.filter(i=>i.str&&i.str.trim()).slice().sort((a,b)=>(a.y+a.h/2)-(b.y+b.h/2)||a.x-b.x);
  const lines=[];
  for(const it of arr){
    const cy=it.y+it.h/2,L=lines[lines.length-1];
    if(L&&Math.abs(cy-L.cy)<=Math.max(2,Math.min(it.h,L.h)*0.5))L.items.push(it);
    else lines.push({cy,h:it.h,items:[it]});
  }
  return lines.map(L=>{
    L.items.sort((a,b)=>a.x-b.x);
    let s='',end=null;
    for(const it of L.items){
      if(end!==null){const gap=it.x-end;if(gap>it.h*0.18&&!/\s$/.test(s)&&!/^\s/.test(it.str))s+=gap>it.h*2.5?'   ':' ';}
      s+=it.str;end=it.x+it.w;
    }
    return {y:L.cy,h:L.h,text:s.replace(/\s+$/,''),items:L.items};
  });
}
const linesToText=lines=>lines.map(l=>l.text).join('\n');

/* ---- OCR : Tesseract.js exécuté localement (WebAssembly), entièrement embarqué dans index.html.
   Compatible file:// sans aucune option de navigateur : le cœur wasm et le worker sont fusionnés dans UN SEUL script
   exécuté par un Worker blob: (un worker blob: ne peut pas importScripts un autre blob:), et le modèle français est
   transmis en octets (aucun fetch, aucune lecture de fichier). Le Worker hérite de la CSP : réseau impossible. ---- */
const wasmSimd=()=>{try{return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));}catch(e){return false;}};
const ocrBlock=id=>{const el=document.getElementById(id);return el?el.textContent:'';};
const OCR={
  worker:null,error:null,blobUrl:null,
  present:()=>!!(window.Tesseract&&Tesseract.createWorker&&document.getElementById('ocr-core')),
  async init(onLog){
    if(this.worker)return this.worker;
    if(this.error)throw this.error;
    if(!this.present())throw (this.error=new AppError('OCR-MISSING','OCR absent','Les composants OCR ne sont pas présents dans ce fichier.','Utiliser le fichier index.html complet livré.'));
    if(!wasmSimd())throw (this.error=new AppError('OCR-SIMD','OCR non pris en charge','Ce navigateur ne gère pas WebAssembly SIMD, requis par le moteur OCR.','Mettre à jour Chrome ou Edge.'));
    try{
      const code=ocrBlock('ocr-core')+'\n;'+ocrBlock('ocr-worker'); // cœur + worker : aucun importScripts
      this.blobUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      const fra=b64d(ocrBlock('ocr-fra').trim());
      const p=Tesseract.createWorker([{code:'fra',data:fra}],1,{workerPath:this.blobUrl,workerBlobURL:false,corePath:'blob:inline.js',
        cacheMethod:'none',gzip:true,logger:m=>{if(onLog)onLog(m);}});
      this.worker=await Promise.race([p,sleep(CFG.ocrTimeoutMs).then(()=>{throw new Error('délai dépassé');})]);
      return this.worker;
    }catch(e){
      this.worker=null;this.freeBlob();
      this.error=new AppError('OCR-BLOCKED','OCR impossible à démarrer',`Le moteur OCR n’a pas pu démarrer (${(e&&e.message)||e}). Les Web Workers sont peut-être désactivés par la stratégie du poste.`,'Contacter l’administrateur du poste ; les PDF natifs restent traitables.');
      throw this.error;
    }
  },
  freeBlob(){if(this.blobUrl){try{URL.revokeObjectURL(this.blobUrl);}catch(e){}this.blobUrl=null;}},
  /* Renvoie le texte et les mots avec leur boîte, convertis en points PDF. */
  async recognize(canvas,scale,onLog){
    const w=await this.init(onLog);
    const {data}=await w.recognize(canvas,{},{text:true,blocks:true});
    const words=[];
    const push=wd=>{if(wd&&wd.text&&wd.bbox)words.push({str:wd.text,x:wd.bbox.x0/scale,y:wd.bbox.y0/scale,w:(wd.bbox.x1-wd.bbox.x0)/scale,h:Math.max(1,(wd.bbox.y1-wd.bbox.y0)/scale),conf:wd.confidence});};
    if(Array.isArray(data.words)&&data.words.length)data.words.forEach(push);
    else for(const b of data.blocks||[])for(const p of b.paragraphs||[])for(const l of p.lines||[])for(const wd of l.words||[])push(wd);
    return {text:data.text||linesToText(toLines(words)),words,conf:data.confidence};
  },
  async terminate(){if(this.worker){try{await this.worker.terminate();}catch(e){}this.worker=null;}this.freeBlob();},
  reset(){this.error=null;}
};

/* ---- Contenu d'une page : texte natif, sinon OCR (uniquement si la page n'a pas de texte extractible) ---- */
async function pageContent(doc,n,opt){
  opt=opt||{};
  const info=await PDF.pageText(doc,n);
  const base={n,width:info.width,height:info.height};
  const scanned=info.chars<CFG.scanMinChars;
  if(!scanned&&!opt.forceOcr){info.page.cleanup();return {...base,method:'texte',items:info.items,text:info.text,conf:null};}
  if(opt.noOcr||(OCR.error&&!OCR.worker)){
    info.page.cleanup();
    return {...base,method:'ocr-indisponible',items:info.items,text:info.text,conf:null,error:OCR.error?OCR.error.title:'OCR désactivé'};
  }
  try{
    if(opt.onStatus)opt.onStatus(`Page ${n} : rendu pour OCR…`);
    const cv=await PDF.render(info.page,CFG.ocrScale);
    if(opt.onStatus)opt.onStatus(`Page ${n} : reconnaissance OCR…`);
    const r=await OCR.recognize(cv,CFG.ocrScale,m=>{if(opt.onStatus&&m&&m.status)opt.onStatus(`Page ${n} : ${ocrStatus(m)}`);});
    cv.width=cv.height=0;info.page.cleanup();
    return {...base,method:'ocr',items:r.words,text:r.text,conf:r.conf};
  }catch(e){
    info.page.cleanup();
    return {...base,method:'ocr-indisponible',items:info.items,text:info.text,conf:null,error:toAppError(e).title};
  }
}
function ocrStatus(m){
  const map={'loading tesseract core':'chargement du moteur','initializing tesseract':'initialisation','loading language traineddata':'chargement du français','initializing api':'initialisation','recognizing text':'reconnaissance'};
  return (map[m.status]||m.status)+(m.progress?` ${Math.round(m.progress*100)} %`:'');
}

/* =========================================================================
   DÉTECTION DES DONNÉES À CARACTÈRE PERSONNEL (DCP) — règles locales
   ========================================================================= */
const DCP_TYPES={PERSONNE:'Personne',EMAIL:'Courriel',TELEPHONE:'Téléphone',ADRESSE:'Adresse',NIR:'N° sécurité sociale',
  IBAN:'IBAN',CARTE:'Carte bancaire',DATE_NAISSANCE:'Date de naissance',DATE:'Date',IMMAT:'Immatriculation',IP:'Adresse IP',SIRET:'SIREN/SIRET',AUTRE:'Autre'};
const MOIS='janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre';
const UP='A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ',LO='a-zàâäçéèêëîïôöùûüÿœæ';
const NAMEW=`(?:[${UP}][${LO}]+(?:[-'’][${UP}]?[${LO}]+)?|[${UP}]{2,}(?:[-'’][${UP}]{2,})?)`;
/* Libellé insensible à la casse et aux accents, sans rendre le nom lui-même insensible à la casse */
const ciWord=w=>escRe(w).replace(/\p{L}/gu,c=>{const b=fold(c);const set=new Set([c.toLowerCase(),c.toUpperCase(),b,b.toUpperCase()]);return `[${[...set].join('')}]`;}).replace(/ /g,'\\s+');
const LABELS_NOM=['nom de naissance','nom d\'usage','nom et prénoms','nom et prénom','nom','prénoms','prénom','patiente','patient','assurée','assuré','bénéficiaire','souscripteur','titulaire','demandeur','signataire','cliente','client'].map(ciWord).join('|');
function luhn(d){let s=0,alt=false;for(let i=d.length-1;i>=0;i--){let n=+d[i];if(alt){n*=2;if(n>9)n-=9;}s+=n;alt=!alt;}return s%10===0;}
function ibanOk(v){const s=v.replace(/\s/g,'').toUpperCase();if(s.length<15||s.length>34)return false;const r=(s.slice(4)+s.slice(0,4)).replace(/[A-Z]/g,c=>c.charCodeAt(0)-55);let m=0;for(const ch of r)m=(m*10+(+ch))%97;return m===1;}
function nirOk(v){
  const s=v.replace(/\s/g,'').toUpperCase();
  if(s.length===13)return true;
  if(s.length!==15)return false;
  const body=s.slice(0,13).replace('2A','19').replace('2B','18');
  if(!/^\d{13}$/.test(body))return false;
  return 97-Number(BigInt(body)%97n)===Number(s.slice(13));
}
/* ---- Dictionnaire de prénoms (src/vendor/prenoms.txt, bloc <script type="text/plain" id="dict-prenoms"> de index.html) ---- */
const FIRSTNAMES=new Set(),AMBIG_NAMES=new Set();
(()=>{
  const el=document.getElementById('dict-prenoms');if(!el)return;
  for(const line of el.textContent.split(/\r?\n/)){
    if(line.startsWith('#'))continue;
    for(let w of line.split(/\s+/)){if(!w)continue;const amb=w[0]==='~';if(amb)w=w.slice(1);(amb?AMBIG_NAMES:FIRSTNAMES).add(fold(w));}
  }
  for(const a of AMBIG_NAMES)FIRSTNAMES.delete(a);
})();
/* Prénom reconnu : chaque partie d'un prénom composé (Jean-Pierre) est dans la liste ; les prénoms ambigus (Rose, Marine…) sont exclus. */
function isFirstName(tok){
  const parts=fold(tok).split(/[-'’]/).filter(Boolean);
  return parts.length>0&&parts.length<=3&&parts.every(p=>p.length>=2&&FIRSTNAMES.has(p));
}
/* Mots capitalisés qui ne sont jamais un nom de famille (début de phrase, formules, voies, jours, mois…) */
const CAP_STOP=new Set(('le la les l un une des du de d et ou au aux en dans sur sous pour par avec sans chez ce cet cette ces mon ma mes son sa ses notre nos votre vos leur leurs '+
  'il elle ils elles on nous vous je tu qui que quoi dont où mais donc or ni car si comme quand lorsque alors puis ensuite aussi très plus moins bien mal oui non merci bonjour bonsoir '+
  'cordialement salutations madame monsieur mademoiselle docteur maitre cher chere chers cheres objet page rue avenue boulevard place chemin route impasse allee square cours quai '+
  'lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre '+
  'service societe entreprise direction hopital clinique cabinet centre mairie prefecture tribunal ministere saint sainte monsieur et').split(/\s+/));
const NAME_PARTICLES=new Set(['de','du','van','von','der','den','di','da','del','dos','el','al','ben','bin','ter','ten']);
const isCapTok=t=>t.length>=2&&(/^\p{Lu}/u.test(t)||/^d['’]\p{Lu}/u.test(t));
const isUpperTok=t=>t.length>=2&&t===t.toUpperCase()&&t!==t.toLowerCase();
const surnameOk=t=>isCapTok(t)&&!CAP_STOP.has(fold(t))&&!LABEL_WORDS.has(fold(t));
/* Prénom (du dictionnaire) suivi d'un nom, ou NOM suivi d'un prénom, sur une même ligne, SANS civilité ni libellé :
   « Julien Lefèvre », « DUPONT Jean », « Anne-Sophie de La Fontaine ». Un seul nom de famille (plus une particule éventuelle) ;
   dans une ligne entièrement en majuscules (titre), le prénom est suivi d'un seul mot. */
function dictNames(text){
  const out=[];
  for(const line of text.split('\n')){
    if(line.length<4)continue;
    const toks=[],re=/[\p{L}][\p{L}'’-]*/gu;let m;
    while((m=re.exec(line))){const t=m[0].replace(/[-'’]+$/,'');toks.push({t,s:m.index,e:m.index+t.length});}
    const n=toks.length;if(n<2)continue;
    const adj=(a,b)=>/^[ \t]+$/.test(line.slice(toks[a].e,toks[b].s));
    let i=0;
    while(i<n){
      if(!(isCapTok(toks[i].t)&&isFirstName(toks[i].t))){i++;continue;}
      let start=i,end=i,j=i+1,firsts=1,surn=0;
      if(i>0&&adj(i-1,i)&&isUpperTok(toks[i-1].t)&&surnameOk(toks[i-1].t)){start=i-1;surn=1;}   // « DUPONT Jean »
      while(j<n&&adj(j-1,j)){
        const t=toks[j].t,ft=fold(t);
        if(surnameOk(t)){
          if(isFirstName(t)&&surn===0&&firsts<3){firsts++;end=j;j++;continue;}                   // prénom composé « Jean Pierre »
          if(surn<1){surn++;end=j;j++;continue;}
          break;
        }
        if(NAME_PARTICLES.has(ft)&&surn===0){                                                    // « de », « van », « de la » + nom
          let k=j+1;
          if(k<n&&adj(k-1,k)&&['la','le','les'].includes(fold(toks[k].t))&&(ft==='de'||ft==='du')&&k+1<n&&adj(k,k+1))k++;
          if(k<n&&adj(k-1,k)&&surnameOk(toks[k].t)){surn++;end=k;j=k+1;continue;}
        }
        break;
      }
      if(end>start){
        const upperLine=toks.every(x=>x.t===x.t.toUpperCase());
        if(upperLine&&end-start>1+(start<i?1:0)&&start===i)end=i+1;                              // titre en majuscules : prénom + 1 mot
        out.push(line.slice(toks[start].s,toks[end].e));
        i=end+1;
      }else i++;
    }
  }
  return out;
}

/* Règles intégrées : activables / désactivables dans « Règles DCP » (dcp-rules.json). group = groupe capturé à masquer. */
const BUILTIN_RULES=[
  {id:'EMAIL',type:'EMAIL',label:'Adresses électroniques',enabled:true,re:/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu},
  {id:'TEL',type:'TELEPHONE',label:'Téléphones (France)',enabled:true,re:/(?<![\d])(?:(?:\+|00)33[\s.]?(?:\(0\))?[\s.]?[1-9]|0[1-9])(?:[\s.-]?\d{2}){4}(?!\d)/g},
  {id:'NIR',type:'NIR',label:'Numéro de sécurité sociale (NIR)',enabled:true,re:/(?<![\d])[12]\s?\d{2}\s?(?:0[1-9]|1[0-2]|[2-9]\d)\s?(?:\d{2}|2[AB])\s?\d{3}\s?\d{3}(?:\s?\d{2})?(?![\d])/g,check:nirOk},
  {id:'IBAN',type:'IBAN',label:'IBAN (clé contrôlée)',enabled:true,re:/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,3})?\b/g,check:ibanOk},
  {id:'CB',type:'CARTE',label:'Cartes bancaires (contrôle de Luhn)',enabled:true,re:/(?<![\d])(?:\d[ -]?){12,18}\d(?![\d])/g,check:v=>{const d=v.replace(/\D/g,'');return d.length>=13&&d.length<=19&&luhn(d)&&!/^0/.test(d);}},
  {id:'NAISS',type:'DATE_NAISSANCE',label:'Dates de naissance (après « né le », « date de naissance »…)',enabled:true,
    re:new RegExp(`(?:n[ée]e?(?:\\(e\\))?\\s+le|date\\s+de\\s+naissance|n[ée]e?\\s+en)\\s*:?\\s*(\\d{1,2}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{2,4}|\\d{1,2}(?:er)?\\s+(?:${MOIS})\\s+\\d{4})`,'giu'),group:1},
  {id:'CIVIL',type:'PERSONNE',label:'Personnes précédées d’une civilité (M., Mme, Dr…)',enabled:true,
    re:new RegExp(`(?<![\\p{L}])(?:M\\.|Mr\\.?|MM\\.|Mme|Mmes|Mlle|Madame|Monsieur|Mademoiselle|Maître|Me|Dr|Docteur|Pr|Professeur)[ \\t]+(${NAMEW}(?:[ \\t]+${NAMEW}){0,3})`,'gu'),group:1},
  {id:'LIBNOM',type:'PERSONNE',label:'Noms après un libellé (Nom :, Prénom :, Patient :…)',enabled:true,
    re:new RegExp(`(?<![\\p{L}])(?:${LABELS_NOM})\\s*:\\s*(${NAMEW}(?:[ \\t]+${NAMEW}){0,3})`,'gu'),group:1},
  {id:'PRENOM',type:'PERSONNE',label:'Prénom + nom sans civilité (dictionnaire de prénoms)',enabled:true,fn:dictNames},
  {id:'RELATION',type:'PERSONNE',label:'Personnes introduites par une relation (« mon voisin… », « je m’appelle… », « fille de… »)',enabled:true,
    re:new RegExp(`(?<![\\p{L}])(?:${['je m\'appelle','mon nom est','(?:mon|ma|mes|son|sa|ses|notre|nos|votre|leur) (?:voisin|voisine|collègue|ami|amie|cousin|cousine|oncle|tante|frère|sœur|père|mère|fils|fille|mari|épouse|époux|femme|compagnon|compagne|conjoint|conjointe|patron|patronne|médecin|avocat|avocate|témoin|locataire|propriétaire|gendre|beau-père|belle-mère|beau-frère|belle-sœur)','(?:fils|fille|épouse|époux|veuve|veuf|conjoint|conjointe) de','(?:signé|signée|représenté|représentée) par'].map(c=>c.split(/(\\(\\?:[^)]*\\))/).map(x=>x.startsWith('(?:')?x.replace(/[a-zàâäçéèêëîïôöùûüÿœæ]+/g,y=>ciWord(y)):ciWord(x).replace(/'/g,"['’]")).join('')).join('|')})\\s*:?[ \\t]+(${NAMEW}(?:[ \\t]+${NAMEW}){0,2})`,'gu'),group:1},
  {id:'ADR',type:'ADRESSE',label:'Adresses (numéro et voie)',enabled:true,
    re:/(?<![\p{L}\d])\d{1,4}(?:\s?(?:bis|ter|quater|[BbTt]))?,?\s+(?:rue|avenue|av\.|boulevard|bd|chemin|impasse|place|all[ée]e|route|quai|cours|square|r[ée]sidence|lotissement|lieu-dit|chauss[ée]e|passage|voie|sentier|faubourg|hameau|rond-point|esplanade|parvis)\b[^\n,;]{2,60}/giu},
  {id:'CPVILLE',type:'ADRESSE',label:'Code postal et ville',enabled:true,re:new RegExp(`(?<![\\d])(?:F-)?\\d{5}\\s+(${NAMEW}(?:[ \\t-]+(?:${NAMEW}|sur|sous|en|les|la|le|de|du|d['’]))*)`,'gu'),whole:true,check:v=>!/^\d{5}\s+(Euros?|EUR|€)/i.test(v)},
  {id:'IMMAT',type:'IMMAT',label:'Immatriculations (AA-123-AA)',enabled:true,re:/\b[A-HJ-NP-TV-Z]{2}[-\s]?\d{3}[-\s]?[A-HJ-NP-TV-Z]{2}\b/g},
  {id:'IP',type:'IP',label:'Adresses IP',enabled:true,re:/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g},
  {id:'DATE',type:'DATE',label:'Toutes les dates',enabled:false,re:new RegExp(`\\b(?:\\d{1,2}[\\/.]\\d{1,2}[\\/.]\\d{2,4}|\\d{1,2}(?:er)?\\s+(?:${MOIS})\\s+\\d{4})\\b`,'giu')},
  {id:'SIRET',type:'SIRET',label:'SIREN / SIRET (entreprises individuelles)',enabled:false,re:/(?<![\d])\d{3}\s?\d{3}\s?\d{3}(?:\s?\d{5})?(?![\d])/g,check:v=>luhn(v.replace(/\D/g,''))}];
/* Mots jamais propagés seuls (faux positifs fréquents) */
const LABEL_WORDS=new Set(['adresse','patient','patiente','assure','assuree','beneficiaire','souscripteur','titulaire','demandeur','signataire','client','cliente',
  'nom','prenom','prenoms','date','naissance','ne','nee','tel','telephone','mobile','fax','courriel','email','mail','iban','bic','numero','n','sexe','age',
  'profession','objet','motif','observations','diagnostic','signature','fait','lieu','ville','code','postal','reference','dossier','contact','compte','carte','vehicule']);
const STOP=new Set(['monsieur','madame','mademoiselle','docteur','maitre','le','la','les','de','du','des','et','rue','avenue','page','france','paris',...LABEL_WORDS]);
/* Un nom capturé ne doit pas se terminer par un libellé du formulaire (« Martin Adresse » → « Martin »). */
function trimLabelWords(v){
  const t=v.split(/\s+/);
  while(t.length&&(LABEL_WORDS.has(fold(t[t.length-1]))||(typeof CAP_STOP!=='undefined'&&CAP_STOP.has(fold(t[t.length-1])))))t.pop();
  return t.join(' ');
}

/* Règles effectives = règles intégrées (état lu dans dcp-rules.json) + règles personnalisées (regex, dictionnaires). */
function effectiveRules(){
  const saved=(S.docs.rules&&S.docs.rules.data)||[];
  const byId=new Map(saved.map(r=>[r.id,r]));
  const built=BUILTIN_RULES.map(b=>({...b,kind:'builtin',enabled:byId.has(b.id)?!!byId.get(b.id).enabled:b.enabled}));
  const custom=saved.filter(r=>r.kind==='regex'||r.kind==='dict');
  return built.concat(custom);
}
function compileRule(r){
  if(r.kind==='builtin')return r.re;
  if(r.kind==='regex'){try{return new RegExp(r.pattern,(r.flags||'').replace(/[^imsu]/g,'')+'gu');}catch(e){return null;}}
  if(r.kind==='dict'){const t=(r.terms||[]).map(s=>s.trim()).filter(Boolean).sort((a,b)=>b.length-a.length).map(escRe);return t.length?new RegExp(`(?<![\\p{L}\\p{N}])(?:${t.join('|')})(?![\\p{L}\\p{N}])`,'giu'):null;}
  return null;
}
function runRule(r,text){
  if(r.fn){const o=[];for(const v of r.fn(text)){const t=r.type==='PERSONNE'?trimLabelWords(v):v;if(t)o.push(t);}return o;}
  const re=compileRule(r);if(!re)return [];
  const out=[];re.lastIndex=0;let m,guard=0;
  while((m=re.exec(text))&&guard++<20000){
    if(m[0]==='') {re.lastIndex++;continue;}
    let v=(r.group&&!r.whole&&m[r.group])?m[r.group]:(r.kind==='regex'&&m[1]?m[1]:m[0]);
    if(r.type==='PERSONNE'&&r.kind==='builtin'){v=trimLabelWords(v);if(!v)continue;}
    if(r.check&&!r.check(v))continue;
    out.push(v);
  }
  return out;
}
const cleanVal=v=>String(v).replace(/\s+/g,' ').replace(/^[\s,;:.]+|[\s,;:]+$/g,'');
/* Analyse complète : entités uniques (type + valeur), avec propagation des noms de famille. */
function detectEntities(pages,rules){
  const found=new Map();
  const add=(type,value,source,groupOf)=>{
    value=cleanVal(value);if(value.length<2)return null;
    const key=type+'|'+fold(value);
    if(!found.has(key))found.set(key,{id:uid(),type,value,source,checked:true,groupOf:groupOf||null,manual:false,cs:source==='Propagation du nom'});
    return found.get(key);
  };
  for(const p of pages)for(const r of rules){if(r.enabled)for(const v of runRule(r,p.text))add(r.type,v,r.label||r.id);}
  for(const e of [...found.values()]){
    if(e.type!=='PERSONNE')continue;
    const toks=e.value.split(/\s+/);
    if(toks.length<2)continue;
    toks.forEach((t,i)=>{const isUpper=t.length>=3&&t===t.toUpperCase()&&/\p{L}/u.test(t);
      if((isUpper||(i===toks.length-1&&t.length>=3)||(t.length>=3&&isFirstName(t)))&&!STOP.has(fold(t))){
        const x=add('PERSONNE',t,'Propagation du nom',e.id);
        if(x&&x!==e&&!x.groupOf)x.groupOf=e.id; // même étiquette que la personne complète
      }});
  }
  return [...found.values()];
}
/* Recherche de toutes les occurrences des entités dans un texte ; chevauchements résolus (la plus longue gagne). */
function spansFor(text,entities,onlyChecked){
  const spans=[];
  for(const e of entities){
    if(onlyChecked&&!e.checked)continue;
    const v=e.value;if(!v)continue;
    /* Entité propagée (nom de famille, prénom) : sensible à la casse (Dupont, DUPONT) pour ne pas masquer « petit », « marie » ou « rose » en minuscules. */
    const pat=x=>escRe(x).replace(/\s+/g,'\\s+');
    const alts=e.cs?[...new Set([v,v.toUpperCase(),v.toLowerCase().replace(/(^|[-'’\s])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase())])].map(pat).join('|'):pat(v);
    const re=new RegExp(`${/^[\p{L}\p{N}]/u.test(v)?'(?<![\\p{L}\\p{N}])':''}(?:${alts})${/[\p{L}\p{N}]$/u.test(v)?'(?![\\p{L}\\p{N}])':''}`,e.cs?'gu':'giu');
    let m;while((m=re.exec(text)))spans.push({start:m.index,end:m.index+m[0].length,e});
  }
  spans.sort((a,b)=>a.start-b.start||(b.end-b.start)-(a.end-a.start));
  const out=[];let last=-1;
  for(const s of spans)if(s.start>=last){out.push(s);last=s.end;}
  return out;
}
/* Étiquettes cohérentes : même valeur → même étiquette ; nom propagé → étiquette de la personne d'origine. */
function assignLabels(entities,pages){
  const first=new Map();
  pages.forEach((p,pi)=>{for(const s of spansFor(p.text,entities,false))if(!first.has(s.e.id))first.set(s.e.id,pi*1e9+s.start);});
  const order=entities.slice().sort((a,b)=>(first.get(a.id)??9e18)-(first.get(b.id)??9e18));
  const cnt={},byId=new Map(entities.map(e=>[e.id,e]));
  for(const e of order){if(e.groupOf&&byId.has(e.groupOf))continue;cnt[e.type]=(cnt[e.type]||0)+1;e.label=`${e.type}_${cnt[e.type]}`;}
  for(const e of order)if(e.groupOf&&byId.has(e.groupOf))e.label=byId.get(e.groupOf).label;
  for(const e of entities){e.occ=0;e.pages=new Set();}
  pages.forEach(p=>{for(const s of spansFor(p.text,entities,false)){s.e.occ++;s.e.pages.add(p.n);}});
  return order;
}
function replacement(e,mode){
  if(mode==='mask')return '█'.repeat(Math.max(3,Math.min(e.value.length,20)));
  if(mode==='type')return `[${e.type}]`;
  return `[${e.label}]`;
}
function anonymizeText(text,entities,mode){
  let out='',pos=0;
  for(const s of spansFor(text,entities,true)){out+=text.slice(pos,s.start)+replacement(s.e,mode);pos=s.end;}
  return out+text.slice(pos);
}

/* =========================================================================
   EXTRACTION PAR MODÈLE (module 2)
   ========================================================================= */
const FIELD_TYPES={text:'Texte',number:'Nombre',amount:'Montant',date:'Date'};
const METHODS={zone:'Zone sur la page',anchor:'Après un libellé',regex:'Expression régulière'};
/* Texte contenu dans une zone (x,y,w,h en points, origine haut-gauche) ; découpe des fragments au caractère près. */
function textInZone(items,z){
  const sel=[];
  for(const it of items||[]){
    const cy=it.y+it.h/2;
    if(cy<z.y||cy>z.y+z.h||it.x+it.w<z.x||it.x>z.x+z.w)continue;
    const n=it.str.length;if(!n)continue;
    const cw=it.w/n;let first=-1,s='';
    for(let i=0;i<n;i++){const cx=it.x+cw*(i+.5);if(cx>=z.x&&cx<=z.x+z.w){if(first<0)first=i;s+=it.str[i];}}
    if(s.trim())sel.push({...it,str:s,x:it.x+cw*first,w:cw*s.length});
  }
  return toLines(sel).map(l=>l.text.trim()).filter(Boolean).join(' ');
}
function byAnchor(p,anchor){
  if(!p||!anchor)return '';
  const lines=p.lines||(p.lines=toLines(p.items||[]));
  const a=fold(anchor.trim());
  for(let i=0;i<lines.length;i++){
    const idx=fold(lines[i].text).indexOf(a);
    if(idx<0)continue;
    let rest=lines[i].text.slice(idx+a.length).replace(/^[\s:.\-–—°]+/,'').split(/\s{3,}/)[0].trim();
    if(!rest&&lines[i+1])rest=lines[i+1].text.trim().split(/\s{3,}/)[0];
    return rest;
  }
  return '';
}
function parseNumber(raw){
  let s=String(raw).replace(/[\s\u00a0\u202f]/g,'').replace(/(EUR|€|euros?)/ig,'').replace(/[^\d,.\-]/g,'');
  if(!/\d/.test(s))return null;
  const lc=s.lastIndexOf(','),ld=s.lastIndexOf('.');
  if(lc>=0&&ld>=0){if(lc>ld)s=s.replace(/\./g,'').replace(',','.');else s=s.replace(/,/g,'');}
  else if(lc>=0)s=s.replace(/,/g,(m,i)=>i===lc?'.':'');
  else if(ld>=0&&/^\-?\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');
  const n=Number(s);return Number.isFinite(n)?n:null;
}
function parseDate(raw){
  const s=fold(raw);let d,m,y;
  let r=/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s);
  if(r){[d,m,y]=[+r[1],+r[2],+r[3]];}
  else if((r=/(\d{4})-(\d{2})-(\d{2})/.exec(s))){[y,m,d]=[+r[1],+r[2],+r[3]];}
  else if((r=new RegExp(`(\\d{1,2})(?:er)?\\s+(${fold(MOIS)})\\s+(\\d{4})`).exec(s))){
    const mm=['janvier','fevrier','mars','avril','mai','juin','juillet','aout','septembre','octobre','novembre','decembre'];
    [d,m,y]=[+r[1],mm.indexOf(r[2])+1,+r[3]];}
  else return null;
  if(y<100)y+=y<70?2000:1900;
  const dt=new Date(Date.UTC(y,m-1,d));
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
  return `${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}/${y}`;
}
const fmtNum=(n,dec)=>dec==null?String(n).replace('.',','):n.toFixed(dec).replace('.',',');
function normalizeValue(type,raw){
  const t=String(raw||'').replace(/\s+/g,' ').replace(/^[\s:;,.\-–—]+|[\s:;,]+$/g,'').trim(); // ponctuation de libellé retirée
  if(!t)return {value:'',raw:t,ok:false,msg:'vide'};
  if(type==='number'){const n=parseNumber(t);return n==null?{value:t,raw:t,ok:false,msg:'nombre illisible'}:{value:fmtNum(n),raw:t,ok:true};}
  if(type==='amount'){const n=parseNumber(t);return n==null?{value:t,raw:t,ok:false,msg:'montant illisible'}:{value:fmtNum(n,2),raw:t,ok:true};}
  if(type==='date'){const d=parseDate(t);return d?{value:d,raw:t,ok:true}:{value:t,raw:t,ok:false,msg:'date illisible'};}
  return {value:t,raw:t,ok:true};
}
/* contents : tableau des pages (index = n-1), chaque page { items, text } */
function extractField(f,contents){
  let raw='';
  try{
    if(f.method==='zone'){const p=contents[(f.page||1)-1];if(p&&f.zone)raw=textInZone(p.items,f.zone);}
    else if(f.method==='anchor'){const ps=f.page?[contents[f.page-1]]:contents;for(const p of ps){raw=byAnchor(p,f.anchor);if(raw)break;}}
    else if(f.method==='regex'){const txt=(f.page?[contents[f.page-1]]:contents).filter(Boolean).map(p=>p.text).join('\n');const m=new RegExp(f.regex,'iu').exec(txt);raw=m?(m[1]??m[0]):'';}
    if(f.regex&&f.method!=='regex'&&raw){const m=new RegExp(f.regex,'iu').exec(raw);raw=m?(m[1]??m[0]):'';}
  }catch(e){return {value:'',raw:'',ok:false,msg:'règle invalide : '+e.message};}
  const r=normalizeValue(f.type,raw);
  if(!r.ok&&r.msg==='vide'&&!f.required)r.ok=true;
  return r;
}
/* Pages à analyser pour un modèle : uniquement celles utiles (limite l'OCR). null = toutes. */
function neededPages(model,numPages){
  const set=new Set();
  for(const f of model.fields){if(!f.page||f.page<1)return null;set.add(f.page);}
  return [...set].filter(n=>n<=numPages).sort((a,b)=>a-b);
}
function validateModel(m){
  const errs=[];
  if(!m||typeof m!=='object')return ['Fichier sans modèle.'];
  if(typeof m.name!=='string'||!m.name.trim())errs.push('Nom du modèle manquant.');
  if(!Array.isArray(m.fields))errs.push('Liste « fields » manquante.');
  else m.fields.forEach((f,i)=>{
    if(!f.name)errs.push(`Champ ${i+1} : nom manquant.`);
    if(!METHODS[f.method])errs.push(`Champ ${i+1} : méthode inconnue.`);
    if(!FIELD_TYPES[f.type])errs.push(`Champ ${i+1} : type inconnu.`);
    if(f.method==='zone'&&!(f.zone&&[f.zone.x,f.zone.y,f.zone.w,f.zone.h].every(Number.isFinite)))errs.push(`Champ ${i+1} : zone invalide.`);
    if(f.method==='anchor'&&!f.anchor)errs.push(`Champ ${i+1} : libellé d’ancrage manquant.`);
    if((f.method==='regex'||f.regex)&&f.regex){try{new RegExp(f.regex,'iu');}catch(e){errs.push(`Champ ${i+1} : expression régulière invalide.`);}}
    else if(f.method==='regex')errs.push(`Champ ${i+1} : expression régulière manquante.`);
  });
  return errs;
}
