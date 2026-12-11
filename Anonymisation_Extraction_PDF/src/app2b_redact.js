
/* =========================================================================
   CAVIARDAGE GRAPHIQUE : PDF « image » dont les données personnelles sont noircies.
   Chaque page est rendue en image (PDF.js), les rectangles noirs sont dessinés PAR-DESSUS, puis un nouveau PDF est écrit
   à la main (une image JPEG par page, AUCUNE couche de texte, aucune métadonnée du document d'origine) :
   le texte masqué n'existe plus nulle part dans le fichier produit (contrairement à un simple rectangle noir ajouté au PDF d'origine).
   ========================================================================= */
const REDACT={
  dpi:{low:100,std:150,high:200},
  /* Rectangle (points PDF, origine en haut à gauche) couvrant les caractères [a,b[ d'un fragment de texte. */
  itemBox(it,a,b,ctx){
    const len=it.str.length;
    const em=it.ocr?Math.max(1.5,it.h*0.3):1;                            // mots OCR : boîtes serrées sur les lettres, marge plus large (lettre mal mesurée)
    if(it.rot||(a<=0&&b>=len)){                                       // fragment entier (ou texte non horizontal) : boîte complète
      return this.vband(it,it.x-em,it.x+it.w+em);
    }
    let f0=a/len,f1=b/len;
    try{                                                                // largeurs réelles des caractères (police de substitution du navigateur)
      ctx.font=`100px ${it.ff||'sans-serif'}, sans-serif`;
      const W=ctx.measureText(it.str).width;
      if(W>0){f0=ctx.measureText(it.str.slice(0,a)).width/W;f1=ctx.measureText(it.str.slice(0,b)).width/W;}
    }catch(e){}
    const cw=it.w/len;                                                  // largeur moyenne d'un caractère
    const pad=Math.max(1.2,cw*0.45);                                    // marge : on préfère couvrir trop que laisser dépasser une lettre
    const x0=a<=0?it.x-em:it.x+it.w*f0-pad,x1=b>=len?it.x+it.w+em:it.x+it.w*f1+pad;
    return this.vband(it,Math.max(it.x-em,x0),Math.min(it.x+it.w+em,x1));
  },
  vband(it,x0,x1){
    if(it.rot)return {x0,x1,y0:it.y,y1:it.y+it.h,bl:it.y+it.h};
    if(it.ocr)return {x0,x1,y0:it.y-1.5,y1:(it.bl||it.y+it.h)+1.5,bl:it.bl||it.y+it.h};
    return {x0,x1,y0:it.bl-it.h*1.02,y1:it.bl+it.h*0.3,bl:it.bl};     // police de taille h : ascendantes et descendantes comprises
  },
  /* Rectangles d'une page pour toutes les occurrences à anonymiser. Renvoie aussi le nombre d'occurrences non localisées. */
  pageBoxes(page,entities,ctx){
    const boxes=[];let unlocated=0;
    const lay=page.lay||[];
    for(const s of spansFor(page.text,entities,true)){
      const parts=[];
      for(const it of lay){
        const o=it.o,end=o+it.str.length;
        if(end<=s.start)continue;if(o>=s.end)break;
        const a=Math.max(s.start,o)-o,b=Math.min(s.end,end)-o;
        if(b>a)parts.push(this.itemBox(it,a,b,ctx));
      }
      if(!parts.length){unlocated++;continue;}
      /* un seul rectangle par ligne (comble l'espace entre deux mots) */
      parts.sort((p,q)=>p.bl-q.bl||p.x0-q.x0);
      const lines=[];
      for(const p of parts){
        const L=lines[lines.length-1];
        if(L&&Math.abs(p.bl-L.bl)<(L.y1-L.y0)*0.5){L.x0=Math.min(L.x0,p.x0);L.x1=Math.max(L.x1,p.x1);L.y0=Math.min(L.y0,p.y0);L.y1=Math.max(L.y1,p.y1);}
        else lines.push({...p});
      }
      for(const L of lines)boxes.push({x:L.x0,y:L.y0,w:L.x1-L.x0,h:L.y1-L.y0,e:s.e});
    }
    return {boxes,unlocated};
  },
  /* Dessine les rectangles sur le canevas (échelle = pixels par point) ; étiquette en blanc si elle tient dans le rectangle. */
  paint(cv,boxes,scale,mode){
    const ctx=cv.getContext('2d');
    for(const b of boxes){
      const x=Math.floor(b.x*scale),y=Math.floor(b.y*scale),w=Math.ceil(b.w*scale)+1,h=Math.ceil(b.h*scale)+1;
      ctx.fillStyle='#000';ctx.fillRect(x,y,w,h);
      if(mode==='mask')continue;
      const label=replacement(b.e,mode);
      let fs=Math.min(h*0.62,14*scale);if(fs<6)continue;
      ctx.font=`bold ${fs}px sans-serif`;
      while(fs>6&&ctx.measureText(label).width>w-4){fs-=1;ctx.font=`bold ${fs}px sans-serif`;}
      if(ctx.measureText(label).width<=w-4){ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.fillText(label,x+(w-ctx.measureText(label).width)/2,y+h/2);}
    }
  },
  /* PDF minimal : une image JPEG plein cadre par page. */
  writePdf(pages,title){
    const enc=new TextEncoder(),chunks=[],offs=[];let len=0;
    const put=x=>{const b=typeof x==='string'?enc.encode(x):x;chunks.push(b);len+=b.length;};
    const obj=(n,body)=>{offs[n]=len;put(`${n} 0 obj\n`);if(typeof body==='string')put(body);else body.forEach(put);put('\nendobj\n');};
    const nObj=3+pages.length*3+1;
    put(new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x34,0x0a,0x25,0xe2,0xe3,0xcf,0xd3,0x0a]));   // %PDF-1.4 + marqueur binaire
    obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
    obj(2,`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>`${3+i*3} 0 R`).join(' ')}] >>`);
    pages.forEach((p,i)=>{
      const pg=3+i*3,ct=pg+1,im=pg+2,W=p.w.toFixed(2),H=p.h.toFixed(2);
      obj(pg,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
      const c=`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
      obj(ct,`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
      obj(im,[`<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`,p.jpg,'\nendstream']);
    });
    const info=nObj-1;
    obj(info,`<< /Title <${[...('﻿'+title)].map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('')}> /Producer (Anonymisation et extraction PDF) >>`);
    const xref=len;
    put(`xref\n0 ${nObj}\n0000000000 65535 f \n`);
    for(let n=1;n<nObj;n++)put(String(offs[n]).padStart(10,'0')+' 00000 n \n');
    put(`trailer\n<< /Size ${nObj} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out=new Uint8Array(len);let o=0;for(const c of chunks){out.set(c,o);o+=c.length;}
    return out;
  },
  /* Génère le PDF caviardé. opts : {dpi, mode, check (OCR de contrôle sur le résultat), onStatus, cancelled()} */
  async build(file,pages,entities,opts){
    const scale=(opts.dpi||150)/72,res=[],thumbs=[];
    const bad=pages.filter(p=>p.method==='ocr-indisponible');
    if(bad.length)throw new AppError('REDACT-UNREAD','Pages non lues',`${bad.length} page(s) scannée(s) n’ont pas pu être lues par l’OCR (page ${bad.map(p=>p.n).join(', ')}) : elles ne peuvent pas être caviardées.`,'Corriger le problème d’OCR (voir Diagnostic) puis relancer l’analyse.');
    const doc=await PDF.open(new Uint8Array(await file.arrayBuffer()));
    const mctx=document.createElement('canvas').getContext('2d');
    let nBoxes=0,unlocated=0,residual=0,lowConf=0;const issues=[];
    for(const p of pages)if(p.method==='ocr'&&p.conf!=null&&p.conf<CFG.ocrWarnConf){lowConf++;issues.push(`page ${p.n} : lecture OCR peu fiable (confiance ${Math.round(p.conf)} %) — des données ont pu être manquées, relisez la page à l’œil`);}
    try{
      for(const p of pages){
        if(opts.cancelled&&opts.cancelled())throw new AppError('APP-CANCELLED','Annulé','Génération annulée.');
        opts.onStatus&&opts.onStatus(p.n,pages.length,'rendu');
        const page=await doc.getPage(p.n);
        const cv=await PDF.render(page,scale);
        const {boxes,unlocated:u}=this.pageBoxes(p,entities,mctx);
        nBoxes+=boxes.length;unlocated+=u;if(u)issues.push(`page ${p.n} : ${u} occurrence(s) non localisée(s)`);
        this.paint(cv,boxes,scale,opts.mode);
        if(opts.check){
          opts.onStatus&&opts.onStatus(p.n,pages.length,'contrôle OCR');
          try{
            const r=await OCR.recognize(cv,scale);
            const left=spansFor(r.text,entities,true);
            if(left.length){residual+=left.length;issues.push(`page ${p.n} : ${left.length} donnée(s) encore lisible(s) par OCR`);}
          }catch(e){issues.push(`page ${p.n} : contrôle OCR impossible (${toAppError(e).title})`);}
        }
        const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',0.85));
        const jpg=new Uint8Array(await blob.arrayBuffer());
        res.push({w:p.width,h:p.height,pw:cv.width,ph:cv.height,jpg});
        const th=document.createElement('canvas');th.width=180;th.height=Math.round(180*cv.height/cv.width);
        th.getContext('2d').drawImage(cv,0,0,th.width,th.height);thumbs.push({n:p.n,url:th.toDataURL('image/jpeg',0.7),boxes:boxes.length});
        cv.width=cv.height=0;page.cleanup();
        await sleep(0);
      }
    }finally{PDF.close(doc);}
    return {bytes:this.writePdf(res,'Document anonymisé'),thumbs,nBoxes,unlocated,residual,lowConf,issues};
  }
};
