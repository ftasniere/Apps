// Usage : node tests/caviardage-pdf.js anonymiser.pdf [check]   (fichier de exemples/ ; « check » active le contrôle OCR du résultat)
const { chromium } = require('playwright'); const fs=require('fs');
const X=require('path').resolve(__dirname,'..');
const file=process.argv[2]||'anonymiser.pdf', check=process.argv[3]==='check';
(async () => {
  const b = await chromium.launch(); const ctx=await b.newContext({acceptDownloads:true,viewport:{width:1300,height:1000}}); const p = await ctx.newPage(); const errs=[];
  p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
  await p.goto('file://'+X+'/index.html'); await p.waitForTimeout(800);
  await p.getByRole('button',{name:'Continuer sans les données'}).click();
  await p.setInputFiles('#anon-file', X+'/exemples/'+file);
  await p.getByRole('button',{name:'Analyser'}).click();
  await p.waitForSelector('#anon-ok',{timeout:180000}); await p.waitForTimeout(500);
  const ents=await p.evaluate(()=>M1.entities.map(e=>e.type+':'+e.value));
  console.log('entités',ents.length, ents.join(' | '));
  await p.locator('#anon-ok').check();
  await p.selectOption('#anon-fmt','pdf');
  if(check) await p.locator('#anon-chk').check();
  await p.getByRole('button',{name:'Générer le PDF caviardé'}).click();
  const t0=Date.now();
  await p.waitForTimeout(1500); const dlg=p.locator('dialog[open]:has-text("résiduelles")'); if(await dlg.count()){console.log('DIALOGUE:',(await dlg.innerText()).replace(/\n+/g,' ').slice(0,500)); await dlg.getByRole('button').last().click();}
  await p.waitForSelector('text=Vérification du PDF caviardé',{timeout:240000}).catch(async e=>{console.log('TIMEOUT; notifs:',await p.evaluate(()=>[...document.querySelectorAll('[role=status],[role=alert],.toast')].map(x=>x.textContent.slice(0,200)))); console.log(await p.evaluate(()=>document.querySelector('#anon-pdf-prog')?.textContent)); throw e;});
  console.log('génération',Date.now()-t0,'ms');
  const info=await p.evaluate(()=>({n:M1.out.nBoxes,un:M1.out.unlocated,res:M1.out.residual,issues:M1.out.issues,size:M1.out.bytes.length}));
  console.log('sortie',JSON.stringify(info));
  const [dl]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Télécharger le PDF caviardé'}).click()]);
  const out=require('os').tmpdir()+'/out-'+file; await dl.saveAs(out); console.log('fichier',out,fs.statSync(out).size);
  await p.screenshot({path:require('os').tmpdir()+'/red-ui.png',fullPage:false});
  // Contrôle du PDF produit avec PDF.js : aucune couche de texte, pages rendues
  const b64=fs.readFileSync(out).toString('base64');
  const r=await p.evaluate(async b64=>{const by=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const doc=await PDF.open(by);const res=[];
    for(let n=1;n<=doc.numPages;n++){const pg=await doc.getPage(n);const tc=await pg.getTextContent();const cv=await PDF.render(pg,1.5);res.push({n,chars:tc.items.map(i=>i.str).join('').length,w:cv.width,h:cv.height});
      if(n===1)window.__png=cv.toDataURL('image/png');}
    return {pages:doc.numPages,res};},b64);
  console.log('PDF produit',JSON.stringify(r));
  const png=await p.evaluate(()=>window.__png);fs.writeFileSync(require('os').tmpdir()+'/red-p1.png',Buffer.from(png.split(',')[1],'base64'));
  const raw=fs.readFileSync(out).toString('latin1');
  console.log('contient /Font ?',/\/Font/.test(raw),'| /Subtype /Link ?',/\/Link/.test(raw),'| texte source ?',ents.slice(0,3).some(e=>raw.includes(e.split(':')[1])));
  console.log('erreurs',errs); await b.close();
})();
