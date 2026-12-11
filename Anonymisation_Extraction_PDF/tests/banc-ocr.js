// Usage : node tests/banc-ocr.js '[{"dpi":200,"skew":3,"noise":40,"blur":0.6,"q":0.6,"ocrMode":"auto"}]'
// Banc d'essai OCR : pages natives (vérité terrain connue) -> dégradations de scan -> OCR -> détection -> rectangles -> couverture des zones réelles
const { chromium } = require('playwright'); const fs=require('fs');
const X=require('path').resolve(__dirname,'..');
const LINES=[
 ['COMPTE RENDU DE SUIVI SOCIAL',16,'B'],['Dossier n° 2024-0457 - Service d’accompagnement',10],['',10],
 ['Patient : Jean-Pierre DUPONT, né le 14/07/1975 à Lyon',11],['Adresse : 12 rue de la Paix, 75002 Paris',11],
 ['Téléphone : 06 12 34 56 78   Courriel : jean.dupont@example.fr',11],['N° de sécurité sociale : 1 75 07 69 123 456 78',11],
 ['IBAN : FR76 3000 6000 0112 3456 7890 189',11],['',10],
 ['Mme Claire MOREAU, assistante sociale, a rencontré M. Dupont le 3 mars pour un entretien de suivi.',10],
 ['Sa fille Léa et son voisin Karim Benzema étaient présents lors de la visite à domicile.',10],
 ['Personne à prévenir : Sophie Bernard, joignable au 07 98 76 54 32 ou sophie.bernard@exemple.org.',10],
 ['Le véhicule immatriculé AB-123-CD est stationné devant le 8 bd Victor Hugo, 69003 Lyon.',10],
 ['Carte bancaire utilisée : 4970 1012 3456 7893. Connexion depuis 192.168.1.20.',10],['',10],
 ['Le service rappelle que la procédure de recours doit être engagée dans un délai de deux mois.',9],
 ['Les pièces justificatives sont conservées au dossier et peuvent être consultées sur demande.',9],
 ['Fait à Lyon, signé par Marie-Hélène Durand-Lefèvre, responsable du pôle.',10]];
function nativePdf(){ // PDF une page, Helvetica, texte WinAnsi
  const esc=s=>s.replace(/[\\()]/g,'\\$&').replace(/[^\x00-\x7f]/g,c=>'\\'+({'é':'351','è':'350','à':'340','ê':'352','ô':'364','î':'356','ç':'347','É':'311','’':'222','°':'260','û':'373','ï':'357','ù':'371'}[c]||'077'));
  let y=800,c='BT\n';const W=595,H=842;
  for(const [t,fs,b] of LINES){ c+=`/${b?'F2':'F1'} ${fs} Tf 1 0 0 1 56 ${y} Tm (${esc(t)}) Tj\n`; y-=fs*1.9+(t?0:2); }
  c+='ET';
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',`<< /Length ${c.length} >>\nstream\n${c}\nendstream`];
  let out='%PDF-1.4\n',offs=[];objs.forEach((o,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${o}\nendobj\n`;});
  const xr=out.length;out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offs.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`;
  return Buffer.from(out,'latin1');
}
module.exports={nativePdf};
if(require.main===module)(async()=>{
  const cfgs=JSON.parse(process.argv[2]||'[]');
  const b=await chromium.launch();const p=await (await b.newContext()).newPage();p.on('pageerror',e=>console.log('ERR',e.message));
  await p.goto('file://'+X+'/index.html');await p.waitForTimeout(800);
  const pdf=nativePdf().toString('base64');
  const res=await p.evaluate(async([pdf,cfgs])=>{
    const bytes=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0));
    const doc=await PDF.open(bytes);
    const nat=await pageContent(doc,1,{noOcr:true});
    const natPage={...nat,n:1};
    const ents=detectEntities([natPage],effectiveRules());assignLabels(ents,[natPage]);
    const mctx=document.createElement('canvas').getContext('2d');
    const gt=REDACT.pageBoxes(natPage,ents,mctx);   // zones réelles à couvrir (points)
    const gtVals=ents.map(e=>({v:e.value,t:e.type}));
    const page=await doc.getPage(1);
    const rnd=(()=>{let s=12345;return()=>((s=s*1664525+1013904223>>>0)/4294967296);})();
    const out=[];
    for(const c of cfgs){
      // 1. rendu à la résolution du « scanner » + dégradations
      const sc=c.dpi/72;const base=await PDF.render(page,sc);
      const W=base.width,H=base.height;const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d');
      g.fillStyle='#fff';g.fillRect(0,0,W,H);
      g.save();g.translate(W/2,H/2);g.rotate(c.skew*Math.PI/180);g.translate(-W/2,-H/2);
      g.filter=`blur(${c.blur||0}px) contrast(${c.contrast||1}) brightness(${c.bright||1})`;g.drawImage(base,0,0);g.restore();
      if(c.noise){const im=g.getImageData(0,0,W,H),d=im.data;for(let i=0;i<d.length;i+=4){const n=(rnd()-0.5)*2*c.noise;d[i]+=n;d[i+1]+=n;d[i+2]+=n;}g.putImageData(im,0,0);}
      let blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',c.q||0.8));
      const jpg=new Uint8Array(await blob.arrayBuffer());
      const scanPdf=REDACT.writePdf([{w:nat.width,h:nat.height,pw:W,ph:H,jpg}],'scan');
      // 2. chaîne de l'application
      const sdoc=await PDF.open(scanPdf);
      if(c.ocrScale)CFG.ocrScale=c.ocrScale;CFG.ocrMode=c.ocrMode||'raw';
      const t0=performance.now();
      const pc=await pageContent(sdoc,1,{forceOcr:true});
      const t1=performance.now();
      const pg={...pc,n:1};
      const e2=detectEntities([pg],effectiveRules());assignLabels(e2,[pg]);
      // 3. rappel des entités (valeurs normalisées)
      const nf=s=>fold(s).replace(/[\s.\-]/g,'');
      const found=gtVals.map(x=>({...x,ok:e2.some(y=>nf(y.value)===nf(x.v))||e2.some(y=>nf(y.value).includes(nf(x.v)))}));
      // 4. couverture géométrique : zones réelles transformées par la rotation, couvertes par les rectangles produits
      const R=REDACT.pageBoxes(pg,e2,mctx);
      const cx=nat.width/2,cy=nat.height/2,th=c.skew*Math.PI/180,cs=Math.cos(th),sn=Math.sin(th);
      const rot=(x,y)=>[cx+(x-cx)*cs-(y-cy)*sn,cy+(x-cx)*sn+(y-cy)*cs];
      let cov=0,full=0;const miss=[];
      gt.boxes.forEach(b=>{
        // points échantillonnés dans le rectangle d'encre d'origine, puis tournés comme la page scannée
        let tot=0,hit=0;const st=0.7;
        for(let y=b.y+b.h*0.2;y<b.y+b.h*0.72;y+=st)for(let x=b.x+0.5;x<b.x+b.w-0.5;x+=st){
          const [rx,ry]=rot(x,y);tot++;if(R.boxes.some(r=>rx>=r.x&&rx<=r.x+r.w&&ry>=r.y&&ry<=r.y+r.h))hit++;}
        const f=tot?hit/tot:1;cov+=f;if(f>=0.995)full++;else miss.push((b.e.value+' '+Math.round(f*100)+'%'));
      });
      out.push({c,ms:Math.round(t1-t0),conf:Math.round(pc.conf),chars:pc.text.length,ents:e2.length,recall:found.filter(x=>x.ok).length+'/'+found.length,
        missingEnt:found.filter(x=>!x.ok).map(x=>x.v),zones:gt.boxes.length,full,meanCov:Math.round(cov/gt.boxes.length*1000)/10,miss,extra:R.boxes.length-gt.boxes.length});
    }
    return {nEnt:ents.length,nBox:gt.boxes.length,out};
  },[pdf,cfgs]);
  console.log('Vérité terrain :',res.nEnt,'entités,',res.nBox,'zones');
  for(const r of res.out)console.log(JSON.stringify(r.c),`\n   OCR ${r.ms} ms conf ${r.conf} % | entités retrouvées ${r.recall} | zones entièrement noircies ${r.full}/${r.zones} (couverture moyenne ${r.meanCov} %) | zones en trop ${r.extra}\n   non retrouvées : ${r.missingEnt.join(' ; ')||'-'}\n   zones incomplètes : ${r.miss.join(' ; ')||'-'}`);
  await b.close();
})();
