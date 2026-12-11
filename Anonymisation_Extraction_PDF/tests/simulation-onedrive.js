const { chromium } = require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const srv=http.createServer((q,r)=>{r.setHeader('Content-Type','text/html; charset=utf-8');fs.createReadStream(path.resolve(__dirname,'..','index.html')).pipe(r);}).listen(0,'127.0.0.1');   // http : OPFS exige un contexte sécurisé
const URL=()=>'http://127.0.0.1:'+srv.address().port+'/index.html', PWD='phrase-de-passe-longue';
// Simulation de dossier OneDrive (OPFS) avec pannes injectées : fichiers tronqués/vides/verrouillés, copies de conflit, dossier pas encore synchronisé.
const ok=(c,m)=>console.log((c?'  OK   ':'  ECHEC')+' '+m); let fails=0; const chk=(c,m)=>{if(!c)fails++;ok(c,m);};
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext();
  await ctx.addInitScript(()=>{
    window.showDirectoryPicker = async()=>{ const r=await navigator.storage.getDirectory(); return await r.getDirectoryHandle('data',{create:true}); };
    // Injection de pannes de type OneDrive (prototype des vrais handles)
    window.__f={trunc:0,truncAlways:false,empty:false,lockW:0,lockAlways:false,corruptWrite:false,only:'users.json'};
    const gf=FileSystemFileHandle.prototype.getFile;
    FileSystemFileHandle.prototype.getFile=async function(){
      const f=await gf.call(this); const F=window.__f;
      if(this.name===F.only){
        if(F.empty)return new File([],this.name,{lastModified:f.lastModified});
        if(F.trunc>0||F.truncAlways){ if(F.trunc>0)F.trunc--; const t=await f.text(); return new File([t.slice(0,Math.floor(t.length/2))],this.name,{lastModified:f.lastModified}); }
      }
      return f;
    };
    const cw=FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable=async function(...a){
      const F=window.__f;
      if(this.name==='models.json'&&(F.lockW>0||F.lockAlways)){ if(F.lockW>0)F.lockW--; throw new DOMException('verrouillé par OneDrive','NoModificationAllowedError'); }
      const w=await cw.apply(this,a);
      if(this.name==='models.json'&&F.corruptWrite){const wr=w.write.bind(w);w.write=d=>wr(String(d).slice(0,-5));}
      return w;
    };
  });
  const errs=[]; const A = await ctx.newPage(); A.on('pageerror',e=>errs.push(e.message));
  await A.goto(URL()); await A.waitForTimeout(800);
  // dossier OPFS propre
  const wipe=()=>A.evaluate(async()=>{const r=await navigator.storage.getDirectory();try{await r.removeEntry('data',{recursive:true});}catch(e){} await r.getDirectoryHandle('data',{create:true});});
  const put=(name,txt)=>A.evaluate(async([n,t])=>{const r=await navigator.storage.getDirectory();const d=await r.getDirectoryHandle('data',{create:true});const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(t);await w.close();},[name,txt]);
  const tryConnect=async()=>A.evaluate(async()=>{try{await connectFolder(false);return 'ok';}catch(e){return e.code+' | '+e.title+' | '+e.message.slice(0,90);}});

  console.log('1. Garde-fous de création (dossier OneDrive pas encore synchronisé)');
  await wipe(); await put('users-DESKTOP-PC2.json','{}');
  let r=await tryConnect(); chk(r.startsWith('DATA-CONFLICT'),'copie de conflit sans users.json -> création refusée : '+r.slice(0,70));
  await wipe(); await put('users.json.tmp','x');
  r=await tryConnect(); chk(r.startsWith('DATA-SYNCING'),'fichier temporaire de synchronisation -> création refusée : '+r.slice(0,60));
  await wipe(); await put('notes.txt','x');
  r=await tryConnect(); chk(r.startsWith('DATA-NOT_EMPTY'),'dossier non vide sans users.json -> refusé');
  await wipe();
  // dossier vide : le nom doit être retapé
  const p=A.evaluate(()=>connectFolder(false).then(()=>'ok',e=>e.code));
  await A.waitForSelector('input[name=confirm]',{timeout:15000});
  await A.fill('input[name=confirm]','mauvais'); await A.fill('input[name=login]','admin'); await A.fill('input[name=name]','Admin'); await A.fill('input[name=pwd]',PWD); await A.fill('input[name=pwd2]',PWD);
  await A.getByRole('button',{name:'Créer les données'}).click(); await A.waitForTimeout(600);
  chk(await A.locator('.err,[role=alert]').filter({hasText:'ne correspond pas'}).count()>0,'nom de dossier erroné -> création refusée');
  // pendant que la fenêtre est ouverte, des données arrivent de OneDrive : dernier contrôle avant écriture
  await put('users-AUTRE-PC.json','{}');
  await A.fill('input[name=confirm]','data'); await A.getByRole('button',{name:'Créer les données'}).click(); await A.waitForTimeout(800);
  chk(await A.locator('.err,[role=alert]').filter({hasText:/conflit|Copies de conflit/i}).count()>0,'fichier arrivé pendant la saisie -> écriture annulée');
  chk(!(await A.evaluate(async()=>{const r=await navigator.storage.getDirectory();const d=await r.getDirectoryHandle('data');try{await d.getFileHandle('users.json');return true;}catch(e){return false;}})),'aucun users.json créé');
  await A.evaluate(async()=>{document.querySelectorAll('dialog:has(input[name=confirm])').forEach(d=>d.remove());});
  await wipe();
  // création nominale
  console.log('contenu après wipe:',await A.evaluate(async()=>{const r=await navigator.storage.getDirectory();const d=await r.getDirectoryHandle('data');const o=[];for await(const [n] of d.entries())o.push(n);return o;}));
  const p2=A.evaluate(()=>connectFolder(false).then(()=>'ok',e=>e.code));
  await A.waitForSelector('input[name=confirm]',{timeout:15000});
  await A.fill('input[name=confirm]','data'); await A.fill('input[name=login]','admin'); await A.fill('input[name=name]','Admin'); await A.fill('input[name=pwd]',PWD); await A.fill('input[name=pwd2]',PWD);
  await A.getByRole('button',{name:'Créer les données'}).click(); const r2=await p2; chk(r2==='ok','création nominale dans un dossier vide ('+r2+')');
  await A.waitForTimeout(500);

  console.log('2. Lectures pendant une synchronisation (fichier tronqué, vide, verrouillé)');
  const load=()=>A.evaluate(async()=>{const t=Date.now();try{await loadAll();return 'ok '+(Date.now()-t)+'ms';}catch(e){return e.code+' | '+e.message.slice(0,80)+' ('+(Date.now()-t)+'ms)';}});
  await A.evaluate(()=>{__f.only='users.json';__f.trunc=2;}); r=await load(); chk(r.startsWith('ok'),'users.json tronqué 2 fois puis complet -> chargé après nouvelle tentative : '+r);
  await A.evaluate(()=>{__f.trunc=0;__f.empty=true;}); await A.evaluate(()=>setTimeout(()=>{__f.empty=false;},1500)); r=await load(); chk(r.startsWith('ok'),'fichier vide 1,5 s puis complet -> chargé : '+r);
  await A.evaluate(()=>{__f.truncAlways=true;}); r=await load(); chk(r.startsWith('DATA-SYNC'),'fichier toujours tronqué -> erreur explicite de synchronisation : '+r);
  await A.evaluate(()=>{__f.truncAlways=false;__f.empty=true;}); r=await load(); chk(r.startsWith('DATA-SYNC'),'fichier toujours vide -> erreur explicite : '+r.slice(0,70));
  await A.evaluate(()=>{__f.empty=false;}); r=await load(); chk(r.startsWith('ok'),'retour à la normale -> ok');

  console.log('3. Écritures : verrouillage, vérification, conflit d’un autre poste');
  const save=()=>A.evaluate(async()=>{const t=Date.now();try{await saveDoc('models',[]);return 'ok '+(Date.now()-t)+'ms';}catch(e){return e.code+' | '+e.message.slice(0,70);}});
  await A.evaluate(()=>{__f.lockW=2;}); r=await save(); chk(r.startsWith('ok'),'fichier verrouillé 2 fois par OneDrive puis libre -> écrit : '+r);
  await A.evaluate(()=>{__f.lockAlways=true;}); r=await save(); chk(r.startsWith('DATA-LOCKED'),'verrou permanent -> erreur claire : '+r.slice(0,60));
  await A.evaluate(()=>{__f.lockAlways=false;__f.corruptWrite=true;}); r=await save(); chk(r.startsWith('DATA-WRITE_VERIFY'),'écriture altérée par la synchronisation -> détectée à la relecture : '+r.slice(0,70));
  await A.evaluate(()=>{__f.corruptWrite=false;});
  await A.evaluate(()=>reload()); await A.waitForTimeout(300);
  await put('models.json',JSON.stringify({version:1,updatedAt:'x',data:[]})); // un autre poste a écrit
  r=await save(); chk(r.startsWith('WRITE-CONFLICT'),'modification par un autre poste détectée : '+r.slice(0,60));
  await A.evaluate(()=>{const d=document.querySelector('dialog[open]');if(d)d.remove();});

  console.log('4. Copies de conflit OneDrive sur une base existante');
  await A.evaluate(()=>reload()); await A.waitForTimeout(300);
  chk(await A.evaluate(()=>S.scan.conflicts.length===0),'aucune copie de conflit au départ');
  await put('users-DESKTOP-PC2.json','{}'); await put('models (1).json','{}'); await put('notes.txt','x'); await put('rights.json.tmp','x');
  await A.evaluate(()=>reload()); await A.waitForTimeout(500);
  const sc=await A.evaluate(()=>S.scan); chk(sc.conflicts.length===2&&sc.temps.length===1&&sc.other.includes('notes.txt'),'copies de conflit : '+sc.conflicts.join(', ')+' | temporaires : '+sc.temps.join(', '));
  chk(await A.locator('.banner.warn').filter({hasText:'conflit'}).count()>0,'bannière d’alerte affichée');
  console.log('\n'+(fails?fails+' ÉCHEC(S)':'TOUT OK'),'| erreurs JS:',errs); await b.close(); srv.close(); process.exit(fails?1:0);
})();
