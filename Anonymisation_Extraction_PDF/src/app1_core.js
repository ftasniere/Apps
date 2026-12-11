'use strict';
/* =========================================================================
   Anonymisation & Extraction PDF — application locale (protocole file://)
   - Aucun serveur, aucune base de données, aucune requête réseau (CSP connect-src 'none').
   - Données partagées : fichiers JSON dans un dossier OneDrive synchronisé (File System Access API).
   - Le handle du dossier est mémorisé dans IndexedDB (store « settings », clé « dataDirHandle »).
   - PDF.js est embarqué dans ce fichier ; Tesseract.js (OCR) est embarqué aussi (worker blob:, aucun fichier annexe).
   ========================================================================= */

/* ====== Configuration ====== */
const APP = {id:'ANON_EXTRACT', name:'Anonymisation & Extraction PDF', version:'2.3.0'};
const CFG = {idleMs:15*60e3, absMs:8*3600e3, reauthMs:5*60e3, iter:600000, minPwd:12, maxPwd:128, keepBackups:10,
  scanMinChars:25,   // en dessous : page considérée comme scannée (pas de texte extractible)
  ocrMode:'auto',    // 'raw' | 'deskew' | 'clean' | 'auto' (redressement, puis nettoyage si la confiance est faible)
  ocrWarnConf:70,    // confiance OCR (%) sous laquelle une page est signalée comme peu fiable
  ocrRetryConf:80,   // confiance OCR (%) sous laquelle la seconde passe est tentée
  ocrScale:2.5,      // résolution du rendu envoyé à l'OCR (≈ 180 dpi)
  ocrTimeoutMs:120000};
const PROFILES = {USER:'Utilisateur', MANAGER:'Gestionnaire', ADMIN:'Administrateur'};
const PROFILE_IC = {USER:'user', MANAGER:'brief', ADMIN:'shield'};
/* Catalogue des droits. Les droits effectifs sont lus dans rights.json (modifiable). */
const PERM_DEFS = [
  ['process.run','Utiliser les modules (anonymisation, traitement par lot)'],
  ['models.read','Consulter les modèles partagés'],
  ['models.write','Créer, modifier et supprimer les modèles partagés'],
  ['rules.write','Modifier les règles de détection des DCP'],
  ['rights.user','Ajuster les droits du profil Utilisateur'],
  ['rights.manage','Gérer tous les droits'],
  ['accounts.manage','Gérer les comptes'],
  ['audit.read','Consulter le journal d’audit'],
  ['folder.manage','Gérer le dossier de données et les sauvegardes']];
const DEFAULT_RIGHTS = [
  {profile:'USER', perms:['process.run','models.read']},
  {profile:'MANAGER', perms:['process.run','models.read','models.write','rules.write','rights.user']},
  {profile:'ADMIN', perms:['process.run','models.read','rights.manage','accounts.manage','audit.read','folder.manage']}];
const LOCKED = {ADMIN:['rights.manage','accounts.manage','folder.manage']}; // jamais retirables (anti-verrouillage)
/* Un fichier JSON par domaine, format { version:1, updatedAt, data:[...] } */
const FILES = {users:'users.json', rights:'rights.json', models:'models.json', rules:'dcp-rules.json'};
const NS = 'http://www.w3.org/2000/svg';

/* ====== État applicatif (mémoire uniquement) ====== */
const S = {scan:null,handle:null, env:null, access:'NONE', error:null,
  docs:{users:null, rights:null, models:null, rules:null}, meta:{},
  profile:'USER', account:null, authAt:0, startAt:0, activity:Date.now(), sessionId:crypto.randomUUID(),
  view:'anon', failCount:0, blockedUntil:0, sessionModels:[], auditSK:null};

/* ====== Utilitaires ====== */
class AppError extends Error{constructor(code,title,msg,action){super(msg);this.code=code;this.title=title;this.action=action||'';}}
function toAppError(e){
  if(e instanceof AppError)return e;
  if(e&&e.name==='NotAllowedError')return new AppError('FS-PERMISSION_DENIED','Accès refusé','Le navigateur a refusé l’accès au dossier.','Autoriser l’accès ou sélectionner à nouveau le dossier.');
  if(e&&e.name==='SecurityError')return new AppError('FS-SECURITY','Accès refusé par le navigateur','Le navigateur interdit l’accès à ce dossier (dossier système ou protégé).','Choisir un dossier OneDrive ordinaire.');
  if(e&&e.name==='NotFoundError')return new AppError('FS-NOT_FOUND','Dossier ou fichier introuvable','Un élément attendu est absent (dossier déplacé, fichier non synchronisé par OneDrive ?).','Vérifier OneDrive puis réessayer.');
  if(e instanceof SyntaxError)return new AppError('DATA-JSON_INVALID','Fichier JSON illisible',e.message,'Vérifier le fichier ou restaurer une sauvegarde.');
  if(e&&e.name==='PasswordException')return new AppError('PDF-ENCRYPTED','PDF protégé','Ce PDF est protégé par un mot de passe.','Retirer la protection puis réessayer.');
  if(e&&e.name==='InvalidPDFException')return new AppError('PDF-INVALID','PDF invalide','Le fichier n’est pas un PDF lisible.','Vérifier le fichier.');
  return new AppError('APP-UNKNOWN','Erreur technique',(e&&e.message)||String(e),'Réessayer ; si le problème persiste, contacter l’administrateur.');
}
const now=()=>new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
const fmtTs=t=>{if(!t)return '—';try{return new Date(t).toLocaleString('fr-FR');}catch(e){return t;}};
const uid=()=>crypto.randomUUID();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* Normalisation pour comparaisons : minuscules, sans accents (longueur conservée pour le latin) */
const fold=s=>String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
const escRe=s=>String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function h(tag,attrs,...kids){
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(v==null||v===false)continue;
    if(k.startsWith('on'))e.addEventListener(k.slice(2),v);
    else if(k==='class')e.className=v;
    else if(k==='value')e.value=v;
    else if(k==='checked')e.checked=!!v;
    else if(v===true)e.setAttribute(k,'');
    else e.setAttribute(k,v);
  }
  for(const c of kids.flat(Infinity)){if(c==null||c===false)continue;e.append(c.nodeType?c:document.createTextNode(String(c)));}
  return e;
}
function svg(tag,attrs){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs||{}))if(v!=null)e.setAttribute(k,v);return e;}
function icon(n){const s=svg('svg',{class:'ic','aria-hidden':'true',focusable:'false'});s.append(svg('use',{href:'#i-'+n}));return s;}
function btn(label,ic,onclick,cls,extra){return h('button',{type:'button',class:'btn '+(cls||''),onclick,...(extra||{})},ic?icon(ic):null,label?h('span',null,label):null);}
function iconBtn(label,ic,onclick,cls){return h('button',{type:'button',class:'btn sm '+(cls||''),'aria-label':label,title:label,onclick},icon(ic));}
function notify(msg,type){
  const t=h('div',{class:'toast '+(type||'')},msg);
  document.getElementById('toasts').append(t);
  if(type==='error'){t.addEventListener('click',()=>t.remove());t.title='Cliquer pour fermer';setTimeout(()=>t.remove(),20000);}else setTimeout(()=>t.remove(),6000);
}
function fail(e){
  const ae=toAppError(e);
  if(ae.code==='APP-CANCELLED'||ae.code==='WRITE-CONFLICT')return; // annulation / conflit déjà affiché en modale
  console.warn(e);
  notify(`${ae.code} — ${ae.title} : ${ae.message}${ae.action?' '+ae.action:''}`,'error');
}
const run=fn=>async(...a)=>{try{await fn(...a);}catch(e){fail(e);}};
function download(name,content,type){
  const blob=content instanceof Blob?content:new Blob([content],{type:type||'text/plain;charset=utf-8'});
  const a=h('a',{href:URL.createObjectURL(blob),download:name});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function csvCell(v){let s=String(v==null?'':v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
const toCsv=rows=>'﻿'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
const stamp=()=>now().replace(/[-:]/g,'').replace('T','-').slice(0,13);
function setProgress(id,ratio,text){
  const el=document.getElementById(id);if(!el)return;
  const p=el.querySelector('progress'),t=el.querySelector('.ptext');
  if(p){if(ratio==null)p.removeAttribute('value');else p.value=Math.round(ratio*100);}
  if(t)t.textContent=text||'';
}
const progressBox=(id,label)=>h('div',{class:'prog',id},h('progress',{max:100,value:0,'aria-label':label}),h('span',{class:'ptext small muted','aria-live':'polite'}));

/* ====== Droits ====== */
function rightsData(){return (S.docs.rights&&Array.isArray(S.docs.rights.data)&&S.docs.rights.data.length)?S.docs.rights.data:DEFAULT_RIGHTS;}
function permsOf(p){const r=rightsData().find(x=>x.profile===p);const l=r?r.perms.slice():[];for(const x of LOCKED[p]||[])if(!l.includes(x))l.push(x);return l;}
const can=p=>permsOf(S.profile).includes(p);
const canData=p=>S.access==='READY'&&can(p);                 // action sur les données partagées
function need(p,data){if(!(data?canData(p):can(p)))throw new AppError('AUTH-FORBIDDEN','Action non autorisée','Votre profil ne permet pas cette action.','Changer de profil.');}

/* ====== Crypto : PBKDF2-SHA256, sel aléatoire par compte (Web Crypto) ====== */
const enc=new TextEncoder();
const b64e=u=>{let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode(...u.subarray(i,i+0x8000));return btoa(s);};
const b64d=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pwd,salt,iter){
  const k=await crypto.subtle.importKey('raw',enc.encode(pwd),'PBKDF2',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:iter},k,256));
}
async function makeCred(pwd){const salt=crypto.getRandomValues(new Uint8Array(16));return {salt:b64e(salt),hash:b64e(await derive(pwd,salt,CFG.iter)),iterations:CFG.iter,algo:'PBKDF2-SHA256'};}
function eq(a,b){if(a.length!==b.length)return false;let r=0;for(let i=0;i<a.length;i++)r|=a[i]^b[i];return r===0;}
const hex=u=>[...u].map(x=>x.toString(16).padStart(2,'0')).join('');
async function sha256(s){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))));}
async function hmacHex(sk,s){const k=await crypto.subtle.importKey('raw',sk,{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(s))));}
/* Clé d'audit (32 octets aléatoires) : jamais stockée en clair. Chaque administrateur en détient une copie chiffrée (AES-256-GCM)
   par une clé dérivée de SON mot de passe (PBKDF2, sel distinct de celui du hachage de connexion). Elle sert à signer les scellés. */
async function wrapAuditKey(sk,pwd){
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const k=await crypto.subtle.importKey('raw',await derive(pwd,salt,CFG.iter),'AES-GCM',false,['encrypt']);
  return {salt:b64e(salt),iv:b64e(iv),data:b64e(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,sk))),iterations:CFG.iter,algo:'PBKDF2-SHA256+AES-256-GCM'};
}
async function unwrapAuditKey(w,pwd){
  try{
    const k=await crypto.subtle.importKey('raw',await derive(pwd,b64d(w.salt),w.iterations),'AES-GCM',false,['decrypt']);
    return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64d(w.iv)},k,b64d(w.data)));
  }catch(e){return null;}
}
const DUMMY_SALT=new Uint8Array(16);
async function verifyLogin(accounts,login,pwd,profile){
  const l=String(login).trim().toLowerCase();
  const acc=accounts.find(a=>a.login.toLowerCase()===l);
  const hh=await derive(pwd,acc?b64d(acc.salt):DUMMY_SALT,acc?acc.iterations:CFG.iter); // temps constant même si compte inconnu
  return (acc&&acc.active&&acc.profiles.includes(profile)&&eq(hh,b64d(acc.hash)))?acc:null;
}
function pwdError(p,p2){
  if(p.length<CFG.minPwd)return `Le mot de passe doit contenir au moins ${CFG.minPwd} caractères.`;
  if(p.length>CFG.maxPwd)return `Le mot de passe ne doit pas dépasser ${CFG.maxPwd} caractères.`;
  if(p2!==undefined&&p!==p2)return 'Les deux mots de passe sont différents.';
  return null;
}

/* ====== IndexedDB : un seul object store « settings », clé « dataDirHandle » (R8) ====== */
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open('anon_extract',1);r.onupgradeneeded=()=>r.result.createObjectStore('settings');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function idbGet(k){const d=await idb();return new Promise((res,rej)=>{const q=d.transaction('settings').objectStore('settings').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});}
async function idbSet(k,v){const d=await idb();return new Promise((res,rej)=>{const t=d.transaction('settings','readwrite');t.objectStore('settings').put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);});}
async function idbDel(k){const d=await idb();return new Promise((res,rej)=>{const t=d.transaction('settings','readwrite');t.objectStore('settings').delete(k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);});}

/* ====== Fichiers JSON (File System Access API) ====== */
async function dirAt(root,parts,create){let d=root;for(const p of parts)d=await d.getDirectoryHandle(p,{create});return d;}
async function getFile(path,root){
  const parts=path.split('/');const name=parts.pop();
  try{const d=await dirAt(root||S.handle,parts,false);return await (await d.getFileHandle(name)).getFile();}
  catch(e){if(e.name==='NotFoundError'||e.name==='TypeMismatchError')return null;throw e;}
}
/* Lecture. opts.retry : nouvel essai si le fichier est vide, tronqué ou verrouillé — cas typique d'un fichier OneDrive en cours de synchronisation
   (placeholder « à la demande », téléchargement partiel, écriture d'un autre poste en cours). */
const SYNC_DELAYS=[400,1200,2500];
const TRANSIENT=['NotReadableError','InvalidStateError','UnknownError','NoModificationAllowedError'];
async function readDoc(path,root,opts){
  const tries=opts&&opts.retry?SYNC_DELAYS.length+1:1;let last=null;
  for(let i=0;i<tries;i++){
    try{
      const f=await getFile(path,root);if(!f)return null;
      if(f.size===0)last=new AppError('DATA-SYNC','Fichier vide',`${path} est vide : synchronisation OneDrive incomplète ou écriture en cours sur un autre poste.`,'Attendre la fin de la synchronisation (icône OneDrive verte) puis réessayer ; sinon restaurer une sauvegarde.');
      else{
        const txt=await f.text();
        try{return {doc:JSON.parse(txt),lastModified:f.lastModified};}
        catch(e){last=new AppError('DATA-SYNC','Fichier incomplet',`${path} est tronqué ou illisible (${e.message}) : synchronisation OneDrive probablement en cours.`,'Attendre la fin de la synchronisation puis réessayer ; si le problème persiste, restaurer une sauvegarde.');}
      }
    }catch(e){
      if(!TRANSIENT.includes(e&&e.name))throw e;
      last=new AppError('DATA-LOCKED','Fichier inaccessible',`${path} ne peut pas être lu pour le moment (${e.name}) : verrouillé ou non téléchargé par OneDrive.`,'Attendre la fin de la synchronisation puis réessayer.');
    }
    if(i<tries-1)await sleep(SYNC_DELAYS[i]);
  }
  throw last;
}
/* Écriture en une seule opération : createWritable → write → close (fichier temporaire validé à la fermeture). */
async function writeRaw(path,obj,root){
  root=root||S.handle;const parts=path.split('/');const name=parts.pop();
  const payload=JSON.stringify(obj,null,2);
  /* Fichier verrouillé (OneDrive, antivirus, autre processus) : trois nouvelles tentatives ; puis relecture pour vérifier ce qui a réellement été écrit. */
  for(let i=0;;i++){
    try{
      const d=await dirAt(root,parts,true);const fh=await d.getFileHandle(name,{create:true});
      const w=await fh.createWritable();
      await w.write(payload);await w.close();
      const f=await fh.getFile();
      if((await f.text())!==payload)throw new AppError('DATA-WRITE_VERIFY','Écriture non vérifiée',`Le contenu relu de ${path} diffère de ce qui a été écrit.`,'Réessayer ; vérifier l’état de la synchronisation OneDrive.');
      return f.lastModified;
    }catch(e){
      if(!TRANSIENT.includes(e&&e.name))throw e;
      if(i>=SYNC_DELAYS.length)throw new AppError('DATA-LOCKED','Fichier verrouillé',`${path} est utilisé par un autre processus (synchronisation OneDrive, antivirus…).`,'Réessayer dans quelques secondes.');
      await sleep(SYNC_DELAYS[i]);
    }
  }
}
const envelope=data=>({version:1,updatedAt:now(),data});
/* ====== État du dossier de données : copies de conflit OneDrive, fichiers temporaires, dossier vide ======
   OneDrive crée « users-NOMDEPC.json » ou « users (1).json » quand deux postes modifient (ou créent) le même fichier en même temps. */
const BASE_FILES=['users.json','rights.json','models.json','dcp-rules.json'];
const CONFLICT_RE=/^(?:users|rights|models|dcp-rules)(?:[-_ ].+| \(\d+\)|\s*[-–]\s*(?:copie|copy).*)\.json$/i;
const TEMP_RE=/(?:\.(?:tmp|temp|crswap|partial|part|download|lock)|~)$|^~\$|^\.~lock|\.tmp\./i;
const HIDDEN_RE=/^(\.|desktop\.ini$|thumbs\.db$)/i;
async function scanRoot(root){
  root=root||S.handle;
  const r={files:[],dirs:[],base:[],conflicts:[],temps:[],other:[],visible:0};
  for await(const [name,hd] of root.entries()){
    if(HIDDEN_RE.test(name)&&!TEMP_RE.test(name))continue;
    r.visible++;
    if(hd.kind==='directory'){r.dirs.push(name);continue;}
    r.files.push(name);
    if(BASE_FILES.includes(name))r.base.push(name);
    else if(CONFLICT_RE.test(name))r.conflicts.push(name);
    else if(TEMP_RE.test(name))r.temps.push(name);
    else r.other.push(name);
  }
  return r;
}
/* Contrôle de conflit : la date de modification doit être celle lue au chargement (sinon OneDrive / autre poste a écrit). */
async function saveDoc(key,data){
  const path=FILES[key];
  const f=await getFile(path);
  const cur=f?f.lastModified:null;
  if(cur!==(S.meta[key]??null)){
    conflictDialog(path);
    throw new AppError('WRITE-CONFLICT','Conflit de modification',`Le fichier ${path} a été modifié ailleurs (autre poste ou synchronisation OneDrive) depuis son chargement.`,'Recharger les données puis refaire la modification.');
  }
  const doc=envelope(data);
  S.meta[key]=await writeRaw(path,doc);S.docs[key]=doc;
  return doc;
}
function conflictDialog(path){
  const dlg=h('dialog',{'aria-labelledby':'cft',class:''},
    h('h2',{id:'cft'},icon('alert'),'Conflit de synchronisation'),
    h('p',null,`Le fichier « ${path} » a changé depuis son chargement (modification sur un autre poste ou synchronisation OneDrive). Votre modification n’a pas été enregistrée.`),
    h('p',null,'Rechargez les données pour repartir de la version à jour, puis refaites votre modification.'),
    h('div',{class:'dlgbtns'},btn('Plus tard',null,()=>dlg.close()),btn('Recharger les données','refresh',async()=>{dlg.close();await reload();notify('Données rechargées.');},'primary')));
  dlg.addEventListener('close',()=>dlg.remove());document.body.append(dlg);dlg.showModal();
}

/* ====== Validation des fichiers ====== */
function checkEnvelope(path,o){
  if(!o||typeof o!=='object'||!Array.isArray(o.data))throw new AppError('DATA-SCHEMA','Fichier invalide',`${path} ne respecte pas le format { version, updatedAt, data:[...] }.`,'Restaurer une sauvegarde.');
  if(o.version!==1)throw new AppError('DATA-VERSION','Version de fichier incompatible',`${path} est en version ${o.version}, l’application attend la version 1.`,'Utiliser la version d’application correspondante.');
}
function validateDoc(key,o){
  checkEnvelope(FILES[key],o);
  const bad=()=>{throw new AppError('DATA-SCHEMA','Fichier invalide',`${FILES[key]} contient des entrées non conformes.`,'Restaurer une sauvegarde.');};
  if(key==='users'&&!o.data.every(a=>a&&typeof a.id==='string'&&typeof a.login==='string'&&Array.isArray(a.profiles)&&typeof a.salt==='string'&&typeof a.hash==='string'&&Number.isInteger(a.iterations)&&typeof a.active==='boolean'))bad();
  if(key==='rights'&&!o.data.every(r=>r&&PROFILES[r.profile]&&Array.isArray(r.perms)))bad();
  if(key==='models'&&!o.data.every(m=>m&&typeof m.id==='string'&&typeof m.name==='string'&&Array.isArray(m.fields)))bad();
  if(key==='rules'&&!o.data.every(r=>r&&typeof r.id==='string'))bad();
}

/* ====== Chargement des données partagées ====== */
async function loadAll(root){
  root=root||S.handle;
  const u=await readDoc(FILES.users,root,{retry:true});
  if(!u){
    let sc=null;try{sc=await scanRoot(root);}catch(e){}
    const hint=sc&&sc.conflicts.length?` Des copies de conflit OneDrive sont présentes (${sc.conflicts.slice(0,3).join(', ')}) : un autre poste a probablement créé ou modifié ce fichier en même temps.`:
      sc&&!sc.visible?' Le dossier est vide : la synchronisation OneDrive n’est peut-être pas terminée sur ce poste, ou le dossier a été vidé.':sc&&sc.temps.length?' Des fichiers temporaires sont présents : une synchronisation est en cours.':'';
    throw new AppError('DATA-USERS_MISSING','Données introuvables','Le fichier users.json est absent du dossier sélectionné.'+hint,'Vérifier que OneDrive a terminé de se synchroniser (icône verte), puis réessayer ; sinon sélectionner le bon dossier (administrateur). Ne PAS recréer de données si elles existent déjà sur un autre poste.');
  }
  validateDoc('users',u.doc);
  const docs={users:u.doc},meta={users:u.lastModified};
  for(const k of ['rights','models','rules']){
    const r=await readDoc(FILES[k],root,{retry:true});
    if(r)validateDoc(k,r.doc);
    docs[k]=r?r.doc:null;meta[k]=r?r.lastModified:null;
  }
  S.docs=docs;S.meta=meta;
  try{S.scan=await scanRoot(root);}catch(e){S.scan=null;}
  if(S.account){const a=docs.users.data.find(x=>x.id===S.account.id);if(!a||!a.active||!a.profiles.includes(S.profile)){logout('Votre compte a été modifié : retour au profil Utilisateur.');return;}S.account=a;}
}
async function reload(){
  if(!S.handle)return;
  try{await loadAll();S.access='READY';S.error=null;}catch(e){S.access='ERROR';S.error=toAppError(e);}
  render();
}

/* ====== Audit (UTC, minimisé : jamais de DCP ni de nom de fichier) ======
   Écriture : UN FICHIER PAR SESSION (audit/AAAA-MM/s-<session>.json), écrit par cette seule session → aucun écrasement entre postes.
   Chaque fichier est une chaîne d'empreintes (prevHash + numéro d'ordre) : détecte une modification ou une suppression au milieu.
   Intégrité : des SCELLÉS (audit/seals/*.json) signés en HMAC-SHA256 avec la clé d'audit, que seul un administrateur peut déverrouiller.
   Un scellé fige, pour chaque fichier, le nombre d'événements et la dernière empreinte : une chaîne recalculée par quelqu'un qui n'a pas
   la clé ne correspond plus. Limite : les événements postérieurs au dernier scellé ne sont pas encore protégés. */
const AUDIT_DIR='audit',SEAL_DIR='audit/seals';
let auditQ=Promise.resolve();
const AU={ref:null,doc:null,path:null,text:null};   // fichier de CETTE session
function audit(action,resource,result){
  if(!S.handle||S.access!=='READY')return;
  const ctx={accountId:S.account?S.account.id:null,profile:S.profile},handle=S.handle;
  auditQ=auditQ.then(()=>auditWrite(handle,ctx,action,resource,result)).catch(e=>console.warn('Audit non écrit',e));
}
async function auditWrite(handle,ctx,action,resource,result){
  if(AU.ref!==handle)Object.assign(AU,{ref:handle,doc:null,path:null,text:null});
  const push=async(a,r,res)=>{
    const d=AU.doc;
    const ev={eventId:uid(),timestampUtc:now(),sessionId:S.sessionId,seq:d.data.length+1,accountId:ctx.accountId,profile:ctx.profile,action:a,resource:String(r||'').slice(0,80),result:res||'OK',appVersion:APP.version,prevHash:d.lastHash||''};
    ev.hash=await sha256(ev.prevHash+JSON.stringify(ev));
    d.data.push(ev);d.lastHash=ev.hash;d.updatedAt=now();
  };
  if(!AU.doc){
    AU.path=`${AUDIT_DIR}/${now().slice(0,7)}/s-${S.sessionId}.json`;
    AU.doc={version:2,type:'audit-session',sessionId:S.sessionId,startedAt:now(),updatedAt:now(),lastHash:'',data:[]};
  }else if(AU.text!=null){ // le fichier de cette session ne doit être modifié que par cette session
    const f=await getFile(AU.path,handle);
    if((f?await f.text():null)!==AU.text)await push('AUDIT_FILE_ALTERED',AU.path.slice(-40),'ALERT');
  }
  await push(action,resource,result);
  try{await writeRaw(AU.path,AU.doc,handle);AU.text=JSON.stringify(AU.doc,null,2);}catch(e){AU.text=null;throw e;}
}
/* Liste des fichiers d'audit : par session (audit/AAAA-MM/*.json) et anciens fichiers mensuels v2.0 (audit/audit-AAAA-MM.json) */
async function auditList(root){
  const out=[];let d;
  try{d=await dirAt(root,[AUDIT_DIR],false);}catch(e){if(e.name==='NotFoundError')return out;throw e;}
  for await(const [name,hd] of d.entries()){
    if(hd.kind==='directory'&&/^\d{4}-\d{2}$/.test(name)){for await(const [n2,h2] of hd.entries())if(h2.kind==='file'&&/\.json$/.test(n2))out.push({path:`${AUDIT_DIR}/${name}/${n2}`,month:name,kind:'session'});}
    else if(hd.kind==='file'&&/^audit-\d{4}-\d{2}\.json$/.test(name))out.push({path:`${AUDIT_DIR}/${name}`,month:name.slice(6,13),kind:'legacy'});
  }
  return out.sort((a,b)=>a.path.localeCompare(b.path));
}
/* Vérifie la chaîne d'un fichier. count = nombre d'événements valides consécutifs depuis le début. */
async function auditChain(doc){
  const d=doc&&Array.isArray(doc.data)?doc.data:null;
  if(!d)return {ok:false,msg:'format invalide',count:0,lastHash:''};
  let prev='';
  for(let i=0;i<d.length;i++){
    const {hash,...rest}=d[i]||{};
    if(rest.prevHash!==prev)return {ok:false,msg:`chaîne rompue à l’événement ${i+1} (événement supprimé, inséré ou déplacé)`,count:i,lastHash:prev};
    if(await sha256(rest.prevHash+JSON.stringify(rest))!==hash)return {ok:false,msg:`événement ${i+1} modifié`,count:i,lastHash:prev};
    if(doc.version>=2&&rest.seq!==i+1)return {ok:false,msg:`numérotation incohérente à l’événement ${i+1}`,count:i,lastHash:prev};
    prev=hash;
  }
  return {ok:true,msg:'',count:d.length,lastHash:prev};
}
/* Scellés */
const sealBody=d=>({createdAt:d.createdAt,by:d.by,entries:d.entries});
async function loadSeals(root,sk){
  const out=[];let d;
  try{d=await dirAt(root,SEAL_DIR.split('/'),false);}catch(e){if(e.name==='NotFoundError')return out;throw e;}
  for await(const [name,hd] of d.entries()){
    if(hd.kind!=='file'||!/\.json$/.test(name))continue;
    try{
      const doc=JSON.parse(await (await hd.getFile()).text());
      const wellFormed=doc&&doc.type==='audit-seal'&&Array.isArray(doc.entries)&&typeof doc.hmac==='string';
      out.push({name,doc,valid:!wellFormed?false:(sk?(await hmacHex(sk,JSON.stringify(sealBody(doc)))===doc.hmac):null)});
    }catch(e){out.push({name,doc:null,valid:false});}
  }
  return out;
}
/* Scelle les événements non encore scellés. Relit seulement les fichiers récents (mois courant et précédent) et les fichiers inconnus des scellés.
   Un fichier dont la chaîne est rompue ou qui contredit un scellé précédent n'est JAMAIS scellé : il est signalé. */
async function sealAudit(sk,{root,by}={}){
  root=root||S.handle;if(!root||!sk)return null;
  const seals=(await loadSeals(root,sk)).filter(x=>x.valid===true);
  const known=new Map();
  for(const sl of seals)for(const e of sl.doc.entries){const k=known.get(e.path);if(!k||e.count>k.count)known.set(e.path,e);}
  const files=await auditList(root),present=new Set(files.map(f=>f.path));
  const dt=new Date();dt.setUTCDate(1);dt.setUTCMonth(dt.getUTCMonth()-1);const recent=dt.toISOString().slice(0,7);
  const entries=[],alerts=[];
  for(const k of known.keys())if(!present.has(k))alerts.push(`${k} : fichier supprimé`);
  for(const f of files.filter(f=>!known.has(f.path)||f.month>=recent)){
    const r=await readDoc(f.path,root);if(!r)continue;
    const c=await auditChain(r.doc),k=known.get(f.path);
    if(!c.ok){alerts.push(`${f.path} : ${c.msg}`);continue;}
    if(k&&c.count<k.count){alerts.push(`${f.path} : ${k.count-c.count} événement(s) supprimé(s) depuis le dernier scellé`);continue;}
    if(k&&r.doc.data[k.count-1].hash!==k.lastHash){alerts.push(`${f.path} : contenu différent du scellé`);continue;}
    if(c.count>0&&(!k||c.count>k.count))entries.push({path:f.path,count:c.count,lastHash:c.lastHash});
  }
  if(entries.length){
    const body={createdAt:now(),by:by||null,entries};
    await writeRaw(`${SEAL_DIR}/seal-${body.createdAt.replace(/[-:]/g,'')}-${uid().slice(0,8)}.json`,{version:1,type:'audit-seal',...body,hmac:await hmacHex(sk,JSON.stringify(body))},root);
  }
  return {sealed:entries.length,alerts};
}
/* Rapport pour un mois : chaînes, scellés (si la clé est déverrouillée), événements non scellés. */
async function auditReport(month){
  const root=S.handle,all=await auditList(root),sel=all.filter(f=>f.month===month),sk=S.auditSK;
  const files=[],events=[],findings=[];
  for(const f of sel){
    const r=await readDoc(f.path,root);if(!r){continue;}
    const c=await auditChain(r.doc);
    files.push({...f,doc:r.doc,chain:c});
    if(!c.ok)findings.push({level:'err',text:`${f.path} : ${c.msg}`});
    for(const ev of (r.doc.data||[]))events.push({...ev,_file:f.path});
  }
  const seals=await loadSeals(root,sk),keyed=!!sk;
  const bad=seals.filter(x=>x.valid===false);
  for(const x of bad)findings.push({level:'err',text:`scellé ${x.name} : signature invalide ou fichier illisible (falsifié ?)`});
  const known=new Map(),present=new Set(all.map(f=>f.path));
  if(keyed){
    for(const sl of seals.filter(x=>x.valid===true))for(const e of sl.doc.entries){
      const k=known.get(e.path);if(!k||e.count>k.count)known.set(e.path,e);
      if(!present.has(e.path)){if(!findings.some(x=>x.text===`${e.path} : fichier scellé supprimé`))findings.push({level:'err',text:`${e.path} : fichier scellé supprimé`});continue;}
      const f=files.find(x=>x.path===e.path);
      if(f&&f.chain.ok){
        if(f.doc.data.length<e.count)findings.push({level:'err',text:`${e.path} : ${e.count-f.doc.data.length} événement(s) supprimé(s) depuis le scellé du ${fmtTs(sl.doc.createdAt)} (ou synchronisation OneDrive incomplète : réessayer)`});
        else if(f.doc.data[e.count-1].hash!==e.lastHash)findings.push({level:'err',text:`${e.path} : contenu modifié depuis le scellé du ${fmtTs(sl.doc.createdAt)}`});
      }
    }
  }
  let unsealed=0,unsealedFiles=0;
  if(keyed)for(const f of files){const k=known.get(f.path),n=(f.doc.data||[]).length-(k?k.count:0);if(n>0){unsealed+=n;unsealedFiles++;}}
  return {files,events,findings,keyed,seals:{total:seals.length,valid:seals.filter(x=>x.valid===true).length,invalid:bad.length},unsealed,unsealedFiles};
}

/* ====== Boîtes de dialogue génériques ====== */
function formDialog({title,intro,fields,submit,onSubmit,danger,persist,wide}){
  return new Promise(resolve=>{
    const tid='t'+Math.random().toString(36).slice(2);
    const err=h('p',{class:'err',role:'alert'});
    const form=h('form',{novalidate:true});
    const dlg=h('dialog',{'aria-labelledby':tid,'data-persist':persist?'1':null,class:wide?'wide':null});
    let result=null;
    form.append(h('h2',{id:tid},title));
    if(intro)form.append(typeof intro==='string'?h('p',null,intro):intro);
    let rowWrap=null;
    for(const f of fields||[]){
      const id='f'+Math.random().toString(36).slice(2),hid=id+'h';let ctl,wrap;
      const common={id,name:f.name,required:f.required,autocomplete:f.autocomplete||'off','aria-describedby':f.hint?hid:null,disabled:f.disabled};
      if(f.type==='select')ctl=h('select',common,f.options.map(o=>h('option',{value:o[0],selected:String(o[0])===String(f.value)},o[1])));
      else if(f.type==='textarea')ctl=h('textarea',{...common,rows:f.rows||4,maxlength:f.max},f.value||'');
      else if(f.type==='checkbox')ctl=h('input',{...common,type:'checkbox',checked:!!f.value});
      else if(f.type==='number')ctl=h('input',{...common,type:'number',step:f.step||'any',min:f.min,value:f.value??''});
      else ctl=h('input',{...common,type:f.type||'text',value:f.value||'',maxlength:f.max,pattern:f.pattern});
      if(f.type==='checkbox')wrap=h('div',{class:'fld chk'},ctl,h('label',{for:id},f.label));
      else wrap=h('div',{class:'fld'},h('label',{for:id},f.label+(f.required?' *':'')),ctl);
      if(f.hint)wrap.append(h('span',{class:'hint',id:hid},f.hint));
      if(f.row){if(!rowWrap){rowWrap=h('div',{class:'row'});form.append(rowWrap);}rowWrap.append(wrap);}
      else{rowWrap=null;form.append(wrap);}
    }
    form.append(err);
    const ok=h('button',{type:'submit',class:'btn '+(danger?'danger':'primary')},submit||'Valider');
    const cancel=persist?null:h('button',{type:'button',class:'btn',onclick:()=>dlg.close()},'Annuler');
    form.append(h('div',{class:'dlgbtns'},cancel,ok));
    form.addEventListener('submit',async ev=>{
      ev.preventDefault();err.textContent='';
      const v={};
      for(const f of fields||[]){const el=form.elements[f.name];
        v[f.name]=f.type==='checkbox'?el.checked:(f.type==='password'?el.value:(f.type==='number'?(el.value===''?null:Number(el.value)):el.value.trim()));
        if(f.required&&(v[f.name]===''||v[f.name]==null)&&f.type!=='checkbox'){err.textContent=`Le champ « ${f.label} » est obligatoire.`;el.focus();return;}}
      ok.disabled=true;
      try{const m=onSubmit?await onSubmit(v):null;if(m){err.textContent=m;ok.disabled=false;return;}}
      catch(e){const ae=toAppError(e);err.textContent=`${ae.code} — ${ae.message} ${ae.action||''}`;ok.disabled=false;return;}
      result=v;dlg.close();
    });
    dlg.addEventListener('cancel',e=>{if(persist)e.preventDefault();});
    dlg.addEventListener('close',()=>{dlg.remove();resolve(result);});
    dlg.append(form);document.body.append(dlg);dlg.showModal();
    const first=form.querySelector('input:not([disabled]),select,textarea,button');if(first)first.focus();
  });
}
const confirmDialog=(title,msg,danger,submit)=>formDialog({title,intro:msg,fields:[],submit:submit||'Confirmer',danger});

/* ====== Accès aux données : modale de validation (R7) puis autorisation navigateur ====== */
const hasFSA=()=>typeof window.showDirectoryPicker==='function';
async function start(){
  if(!window.indexedDB||!crypto.subtle){S.access='UNSUPPORTED';render();return;}
  if(!hasFSA()){S.access='UNSUPPORTED';render();return;}
  let rec=null;try{rec=await idbGet('dataDirHandle');}catch(e){console.warn(e);}
  if(!rec||!rec.handle){S.access='NO_FOLDER';render();accessModal('select');return;} // poste sans handle : sélection unique
  S.handle=rec.handle;S.env=rec;
  let p='prompt';try{p=await S.handle.queryPermission({mode:'readwrite'});}catch(e){console.warn(e);}
  if(p==='granted'){try{await loadAll();S.access='READY';audit('DATA_ACCESS','open');}catch(e){S.access='ERROR';S.error=toAppError(e);}render();return;}
  S.access='NEEDS_PERMISSION';render();accessModal('permission');
}
/* mode : 'select' (aucun dossier sur ce poste) | 'permission' (dossier connu) | 'change' (administrateur) */
function accessModal(mode){
  if(document.getElementById('acc-dlg'))return;
  let busy=false;
  const err=h('p',{class:'err',role:'alert'});
  const label=S.env?S.env.label:'';
  const texts={
    select:['Associer ce poste aux données',
      'Aucun dossier de données n’est encore associé à ce navigateur. Sélectionnez une fois le dossier OneDrive synchronisé qui contient les fichiers de l’application (users.json, models.json…).',
      'Sélectionner le dossier de données'],
    permission:['Accès aux données',
      `L’application doit accéder au dossier « ${label} » pour lire et enregistrer les fichiers JSON partagés.`,
      'Autoriser l’accès aux données'],
    change:['Changer de dossier de données',
      'Vous allez sélectionner un autre dossier OneDrive. S’il contient déjà des données, vous devrez vous authentifier comme administrateur de ces données.',
      'Sélectionner le nouveau dossier']};
  const [title,text,action]=texts[mode];
  const go=h('button',{type:'button',class:'btn primary'},icon('folder'),h('span',null,action));
  const later=h('button',{type:'button',class:'btn'},mode==='change'?'Annuler':'Continuer sans les données');
  const dlg=h('dialog',{id:'acc-dlg','aria-labelledby':'acct','data-persist':'1'},
    h('h2',{id:'acct'},icon('lock'),title),h('p',null,text),
    h('p',{class:'hint'},'Après validation, le navigateur affichera sa propre demande d’autorisation. Les fichiers restent sur ce poste et dans votre OneDrive : rien n’est envoyé sur Internet.'),
    err,h('div',{class:'dlgbtns'},later,go));
  const close=()=>{dlg.close();dlg.remove();};
  dlg.addEventListener('cancel',e=>e.preventDefault());
  later.addEventListener('click',()=>{close();render();});
  go.addEventListener('click',async()=>{
    if(busy)return;busy=true;go.disabled=true;err.textContent='';
    try{
      if(mode==='permission'){
        let p=await S.handle.queryPermission({mode:'readwrite'});
        if(p!=='granted')p=await S.handle.requestPermission({mode:'readwrite'}); // geste utilisateur requis
        if(p!=='granted')throw new AppError('FS-PERMISSION_DENIED','Accès refusé','L’autorisation n’a pas été accordée.','Cliquer à nouveau et accepter.');
        await loadAll();S.access='READY';S.error=null;
        idbSet('dataDirHandle',{...S.env,handle:S.handle,lastAccessUtc:now()}).catch(()=>{});
        audit('DATA_ACCESS','open');close();render();
      }else{
        const ok=await connectFolder(mode==='change');
        if(ok){close();render();}
      }
    }catch(e){
      const ae=toAppError(e);
      err.textContent=`${ae.code} — ${ae.title}. ${ae.message} ${ae.action}`;
      if(mode==='permission'&&ae.code!=='FS-PERMISSION_DENIED'){S.access='ERROR';S.error=ae;close();render();}
    }finally{busy=false;go.disabled=false;}
  });
  document.body.append(dlg);dlg.showModal();go.focus();
}
/* Sélection d'un dossier : base existante (users.json) ou dossier vide (création du premier administrateur). */
async function connectFolder(isChange){
  let dir;
  try{dir=await window.showDirectoryPicker({id:'anon-extract-data',mode:'readwrite'});}
  catch(e){if(e.name==='AbortError')return false;throw e;}
  const u=await readDoc(FILES.users,dir);
  let acc=null;
  if(u){
    validateDoc('users',u.doc);
    if(isChange){ // changement de dossier : authentification admin sur les comptes DE CE dossier
      const r=await formDialog({title:'Authentification administrateur',intro:`Le dossier « ${dir.name} » contient des données. Authentifiez-vous avec un compte administrateur de ces données.`,
        fields:[{name:'login',label:'Identifiant',required:true,autocomplete:'username'},{name:'pwd',label:'Mot de passe',type:'password',required:true,autocomplete:'current-password'}],submit:'Connecter',
        onSubmit:async v=>{const w=throttle();if(w)return w;acc=await verifyLogin(u.doc.data,v.login,v.pwd,'ADMIN');const m=loginResult(acc);if(!m&&acc&&acc.auditKey)pendingSK=await unwrapAuditKey(acc.auditKey,v.pwd);return m;}});
      if(!r)return false;
    }
  }else{
    /* Dossier sans users.json : on ne crée une base que dans un dossier réellement vide, vérifié deux fois à quelques secondes d'écart
       (un dossier OneDrive pas encore synchronisé paraît vide), puis confirmé en retapant son nom. */
    const refuse=sc=>{
      if(sc.conflicts.length)return new AppError('DATA-CONFLICT','Copies de conflit OneDrive',`Le dossier contient des copies de conflit (${sc.conflicts.slice(0,3).join(', ')}) mais pas de users.json : des données existent ou ont existé.`,'Ne rien créer. Ouvrir le dossier dans l’Explorateur, attendre la synchronisation OneDrive et restaurer le bon fichier (par exemple renommer la copie de conflit en users.json).');
      if(sc.temps.length)return new AppError('DATA-SYNCING','Synchronisation en cours',`Des fichiers temporaires sont présents (${sc.temps.slice(0,3).join(', ')}) : OneDrive n’a pas fini de synchroniser ce dossier.`,'Attendre la fin de la synchronisation (icône OneDrive verte) puis réessayer.');
      if(sc.visible)return new AppError('DATA-NOT_EMPTY','Dossier non reconnu','Le dossier contient des fichiers mais pas de users.json.','Choisir le dossier de données existant, ou un dossier vide pour créer de nouvelles données.');
      return null;
    };
    let sc=await scanRoot(dir);let ref=refuse(sc);if(ref)throw ref;
    await sleep(2500);sc=await scanRoot(dir);ref=refuse(sc);if(ref)throw ref;
    if(await readDoc(FILES.users,dir))throw new AppError('DATA-SYNCING','Données apparues pendant la vérification','users.json vient d’apparaître dans le dossier (synchronisation OneDrive en cours).','Réessayer la sélection du dossier.');
    const r=await formDialog({title:'Créer le premier compte administrateur',persist:false,intro:`Le dossier « ${dir.name} » est vide : les fichiers de données vont y être créés (users.json, rights.json, models.json, dcp-rules.json). ATTENTION : si ces données existent déjà sur un autre poste ou dans OneDrive en ligne, ne créez rien — attendez la fin de la synchronisation (icône verte) et sélectionnez le dossier existant : une seconde base créerait des comptes en conflit.`,
      fields:[{name:'confirm',label:`Pour confirmer qu’aucune donnée n’existe déjà, retapez le nom du dossier : ${dir.name}`,required:true,max:200,autocomplete:'off'},{name:'login',label:'Identifiant',required:true,pattern:'[A-Za-z0-9._-]{3,40}',max:40,hint:'3 à 40 caractères : lettres, chiffres, . _ -',autocomplete:'username'},
        {name:'name',label:'Nom affiché',required:true,max:80},
        {name:'pwd',label:'Mot de passe',type:'password',required:true,hint:`${CFG.minPwd} caractères minimum (phrase de passe conseillée)`,autocomplete:'new-password'},
        {name:'pwd2',label:'Confirmer le mot de passe',type:'password',required:true,autocomplete:'new-password'}],submit:'Créer les données',
      onSubmit:async v=>{if(v.confirm.trim()!==dir.name)return 'Le nom retapé ne correspond pas au nom du dossier.';if(!/^[A-Za-z0-9._-]{3,40}$/.test(v.login))return 'Identifiant invalide.';const pe=pwdError(v.pwd,v.pwd2);if(pe)return pe;
        const s2=await scanRoot(dir);const r2=refuse(s2);if(r2)return `${r2.title} : ${r2.message}`;   // dernier contrôle juste avant d'écrire
        acc=await initBase(dir,v);}});
    if(!r)return false;
  }
  await idbSet('dataDirHandle',{handle:dir,label:dir.name,savedAtUtc:now(),lastAccessUtc:now()});
  S.handle=dir;S.env={label:dir.name};
  await loadAll();S.access='READY';S.error=null;
  if(acc){startSession('ADMIN',S.docs.users.data.find(a=>a.id===acc.id)||acc,'data');S.auditSK=pendingSK;pendingSK=null;
    if(S.auditSK){const sk=S.auditSK,by=acc.id;auditQ=auditQ.then(()=>sealAudit(sk,{by})).catch(e=>console.warn('Scellé non écrit',e));}}
  audit('FOLDER_SET',dir.name);
  notify('Dossier de données associé à ce poste.');
  return true;
}
let pendingSK=null;   // clé d'audit du premier administrateur, le temps de démarrer sa session
async function initBase(dir,v){
  const cred=await makeCred(v.pwd);
  const sk=crypto.getRandomValues(new Uint8Array(32));pendingSK=sk;
  const admin={id:uid(),login:v.login,displayName:v.name,profiles:['ADMIN'],active:true,mustChange:false,...cred,auditKey:await wrapAuditKey(sk,v.pwd),createdAt:now()};
  await writeRaw(FILES.rights,envelope(DEFAULT_RIGHTS),dir);
  await writeRaw(FILES.models,envelope([]),dir);
  await writeRaw(FILES.rules,envelope(BUILTIN_RULES.map(r=>({id:r.id,enabled:r.enabled}))),dir);
  await writeRaw(FILES.users,envelope([admin]),dir); // users.json en dernier : marque des données complètes
  return admin;
}

/* ====== Profils et sessions (R4, R5, R6) ====== */
function throttle(){const d=S.blockedUntil-Date.now();return d>0?`Trop de tentatives. Réessayez dans ${Math.ceil(d/1000)} s.`:null;}
function loginResult(acc){
  if(acc){S.failCount=0;return null;}
  S.failCount++;S.blockedUntil=Date.now()+Math.min(30000,500*2**S.failCount);
  audit('LOGIN','-','FAILED');
  return 'Identifiants incorrects.';
}
/* Clé d'audit à la connexion d'un administrateur : déverrouillée avec son mot de passe ; créée si AUCUN administrateur n'en a encore (base v2.0). */
async function prepareAuditKey(acc,pwd){
  if(acc.auditKey)return {sk:await unwrapAuditKey(acc.auditKey,pwd),wrap:null,problem:'unwrap'};
  if(!S.docs.users.data.some(a=>a.auditKey)){
    /* Jamais de nouvelle clé si des scellés existent déjà : la clé a été supprimée (ou users.json restauré partiellement) et une clé neuve
       rendrait les anciens scellés invérifiables, ce qui permettrait d'effacer des preuves. */
    if((await loadSeals(S.handle,null)).length)return {sk:null,wrap:null,problem:'orphan'};
    const sk=crypto.getRandomValues(new Uint8Array(32));return {sk,wrap:await wrapAuditKey(sk,pwd)};
  }
  return {sk:null,wrap:null,problem:'missing'};
}
async function adminAuditKey(acc,key){
  S.auditSK=key.sk;
  try{
    if(key.wrap){await saveUsers(d=>{d.find(x=>x.id===acc.id).auditKey=key.wrap;});S.account=S.docs.users.data.find(x=>x.id===acc.id)||S.account;audit('AUDIT_KEY_CREATED','-');}
  }catch(e){fail(e);}
  if(key.problem==='orphan'){audit('AUDIT_KEY_MISSING','scellés sans clé','ALERT');notify('Journal d’audit : des scellés existent mais aucune clé d’audit n’est disponible (clé supprimée ou users.json restauré partiellement). Aucune nouvelle clé n’a été créée : restaurez users.json depuis une sauvegarde.','error');return;}
  if(!key.sk){notify(key.problem==='missing'?'Journal d’audit : ce compte n’a pas la clé d’audit. Un autre administrateur doit réinitialiser son mot de passe pour la lui transmettre. La vérification des scellés est indisponible.':'Journal d’audit : la clé d’audit de ce compte est illisible. La vérification des scellés est indisponible.','warn');return;}
  const sk=key.sk,by=acc.id;
  auditQ=auditQ.then(async()=>{
    const r=await sealAudit(sk,{by});
    if(r&&r.alerts.length){notify(`Journal d’audit : ${r.alerts.length} anomalie(s) détectée(s). Ouvrez l’écran Audit.`,'error');await auditWrite(S.handle,{accountId:by,profile:'ADMIN'},'AUDIT_ANOMALY',`${r.alerts.length} anomalie(s)`,'ALERT');}
  }).catch(e=>console.warn('Scellé non écrit',e));
}
function startSession(profile,acc,view){
  S.profile=profile;S.account=acc;S.authAt=S.startAt=S.activity=Date.now();if(view)S.view=view;
  audit('PROFILE_CHANGE',profile);render();
}
function logout(msg){
  if(S.profile!=='USER')audit('LOGOUT',S.profile);
  const sk=S.auditSK,by=S.account?S.account.id:null,root=S.handle;S.auditSK=null;pendingSK=null;
  if(sk&&root)auditQ=auditQ.then(()=>sealAudit(sk,{root,by})).catch(e=>console.warn('Scellé non écrit',e));
  S.profile='USER';S.account=null;S.authAt=0;
  document.querySelectorAll('dialog[open]:not([data-persist])').forEach(d=>d.close());
  render();if(msg)notify(msg,'warn');
}
async function selectProfile(p){
  if(p==='USER'){if(S.profile!=='USER')logout();return;}
  if(S.profile===p)return;
  if(S.access!=='READY'){
    if(S.access==='UNSUPPORTED'){notify('Ce navigateur ne permet pas d’accéder au dossier de données (utilisez Chrome ou Edge).','warn');return;}
    if(p==='ADMIN'&&S.access!=='NEEDS_PERMISSION'){accessModal(S.handle?'change':'select');return;}
    if(S.access==='NEEDS_PERMISSION'){accessModal('permission');return;}
    notify('Données non configurées, contactez l’administrateur.','warn');return;
  }
  let acc=null,key={sk:null,wrap:null};
  const r=await formDialog({title:`Connexion — ${PROFILES[p]}`,
    fields:[{name:'login',label:'Identifiant',required:true,autocomplete:'username'},{name:'pwd',label:'Mot de passe',type:'password',required:true,autocomplete:'current-password'}],submit:'Se connecter',
    onSubmit:async v=>{const w=throttle();if(w)return w;acc=await verifyLogin(S.docs.users.data,v.login,v.pwd,p);const m=loginResult(acc);
      if(!m&&p==='ADMIN')key=await prepareAuditKey(acc,v.pwd);return m;}});
  if(!r||!acc)return;
  startSession(p,acc);audit('LOGIN',p);
  if(p==='ADMIN')await adminAuditKey(acc,key);
  if(acc.mustChange)await changeOwnPassword(true);
}
async function changeOwnPassword(forced){
  const r=await formDialog({title:forced?'Mot de passe à remplacer':'Changer mon mot de passe',intro:forced?'Votre mot de passe est temporaire. Choisissez-en un nouveau pour continuer.':null,
    fields:[{name:'p1',label:'Nouveau mot de passe',type:'password',required:true,hint:`${CFG.minPwd} caractères minimum`,autocomplete:'new-password'},{name:'p2',label:'Confirmer',type:'password',required:true,autocomplete:'new-password'}],submit:'Enregistrer',
    onSubmit:async v=>{const pe=pwdError(v.p1,v.p2);if(pe)return pe;
      const cred=await makeCred(v.p1);const data=structuredClone(S.docs.users.data);const a=data.find(x=>x.id===S.account.id);Object.assign(a,cred,{mustChange:false});
      if(S.auditSK&&a.profiles.includes('ADMIN'))a.auditKey=await wrapAuditKey(S.auditSK,v.p1);
      await saveDoc('users',data);S.account=S.docs.users.data.find(x=>x.id===a.id);}});
  if(r){audit('PASSWORD_CHANGE','self');notify('Mot de passe modifié.');}
  else if(forced)logout('Changement de mot de passe annulé : retour au profil Utilisateur.');
}
async function requireRecentAuth(){
  if(Date.now()-S.authAt<CFG.reauthMs)return true;
  const r=await formDialog({title:'Confirmer votre identité',intro:'Cette action sensible nécessite une authentification récente.',
    fields:[{name:'pwd',label:'Mot de passe',type:'password',required:true,autocomplete:'current-password'}],submit:'Confirmer',
    onSubmit:async v=>{const w=throttle();if(w)return w;const a=await verifyLogin(S.docs.users.data,S.account.login,v.pwd,S.profile);return loginResult(a);}});
  if(r)S.authAt=Date.now();
  return !!r;
}
function profileDialog(){
  const dlg=h('dialog',{'aria-labelledby':'pt'});
  dlg.append(h('h2',{id:'pt'},'Choisir le profil'),
    h('p',{class:'hint'},'Le profil Utilisateur est en accès libre (lecture seule des données partagées). Gestionnaire et Administrateur demandent un identifiant et un mot de passe.'),
    h('div',{class:'profbtn'},Object.keys(PROFILES).map(k=>h('button',{type:'button',class:'btn','aria-pressed':String(S.profile===k),onclick:()=>{dlg.close();selectProfile(k).catch(fail);}},icon(PROFILE_IC[k]),h('span',null,PROFILES[k]+(S.profile===k?' (actif)':''))))),
    h('div',{class:'dlgbtns'},h('button',{type:'button',class:'btn',onclick:()=>dlg.close()},'Fermer')));
  dlg.addEventListener('close',()=>dlg.remove());
  document.body.append(dlg);dlg.showModal();
}
['click','keydown','input','pointerdown'].forEach(ev=>document.addEventListener(ev,()=>{S.activity=Date.now();},true));
setInterval(()=>{
  if(S.profile==='USER')return;const n=Date.now();
  if(n-S.activity>CFG.idleMs)logout('Session fermée après 15 minutes d’inactivité.');
  else if(n-S.startAt>CFG.absMs)logout('Session expirée (8 heures).');
},10000);
