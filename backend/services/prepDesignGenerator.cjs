'use strict';
// Renders candidate-facing prep PDF from validated prep JSON. pdfkit is already a backend dep.
// Design pass 25 Dec: boxed cards, visible source tags, math strip per metric, tables,
// claim cards kept unbroken, page-1 start-here with strongest signals + top-5 + 30s answers.
const fs=require('fs');
const PDFDocument=require('pdfkit');
const GREEN='#15803D', DGREEN='#14532D', INK='#22281F', MUTED='#5B6660', LINE='#D8E2DA',
      SOFT='#EFF6F0', AMBER='#B45309', AMBERBG='#FDF3E0', AMBERLINE='#EAD9AE', WHITE='#FFFFFF';
const ML=38, MT=24, MB=24;
// Adaptive type scale: largest scale that still fits 8 pages with the last page
// at least half full. Sparse documents (Alekya/Haswanth) get larger, easier type
// and a balanced last page instead of a half-empty one; dense ones (Sanjana,
// every number suggested and woven) scale down slightly rather than spilling to 9.
async function buildPrepPdf(d,outPath){
  // [fontScale, lineGapScale] in preference order: bigger type first; for dense
  // documents tighten leading before shrinking type, so card text stays >= ~8.3pt.
  const combos=[[1.09,1],[1.06,1],[1.03,1],[1.0,1],[1.0,0.8],[1.0,0.62],[0.98,0.62],[0.96,0.62],[0.95,0.55],[0.94,0.62]];
  const tmp=outPath+'.tmp.pdf'; const tried=[];
  const slim=t=>({scale:t.scale,lineGap:t.lineGap,pages:t.pages,lastFill:+t.lastFill.toFixed(2)});
  for(const [s,lg] of combos){
    const r=await renderOnce(d,tmp,s,lg); tried.push(r);
    if(r.pages<=8&&r.lastFill>=0.50){ const fin=await renderOnce(d,outPath,s,lg);
      try{fs.unlinkSync(tmp);}catch(e){}
      return {...fin,tried:tried.map(slim)}; }
  }
  const fit=tried.filter(r=>r.pages<=8).sort((a,b)=>Math.abs(a.lastFill-0.8)-Math.abs(b.lastFill-0.8))[0]
    ||tried[tried.length-1];
  const fin=await renderOnce(d,outPath,fit.scale,fit.lineGap);
  try{fs.unlinkSync(tmp);}catch(e){}
  return {...fin,tried:tried.map(slim)};
}
function renderOnce(d,outPath,FS,LG=1){
  return new Promise((resolve,reject)=>{
    const doc=new PDFDocument({size:'A4',bufferPages:true,margins:{top:MT,bottom:MB,left:ML,right:ML},
      info:{Title:`${d.name} — Interview Preparation`,Author:'Crafture'}});
    const origFontSize=doc.fontSize.bind(doc);
    doc.fontSize=s=>{origFontSize(s*FS);return doc;};
    if(LG!==1){ const scaleOpts=args=>{const a=[...args];const o=a[a.length-1];
        if(o&&typeof o==='object'&&o.lineGap)a[a.length-1]={...o,lineGap:o.lineGap*LG};return a;};
      const origText=doc.text.bind(doc); doc.text=(...a)=>origText(...scaleOpts(a));
      const origH=doc.heightOfString.bind(doc); doc.heightOfString=(...a)=>origH(...scaleOpts(a)); }
    const ws=fs.createWriteStream(outPath); doc.pipe(ws);
    const PW=doc.page.width, PH=doc.page.height, W=PW-ML*2, BOTTOM=PH-MB;
    let page=1; doc.on('pageAdded',()=>{page++;});
    const H=(t,font,size,width,lineGap=1.6)=>{doc.font(font).fontSize(size);return doc.heightOfString(String(t),{width,lineGap});};
    const txt=(t,x,y,font,size,color,width,lineGap=1.6)=>{doc.font(font).fontSize(size).fillColor(color)
      .text(String(t),x,y,{width,lineGap});return y+H(t,font,size,width,lineGap);};
    const need=h=>{ if(doc.y+h>BOTTOM) doc.addPage(); };
    const pill=(label,x,y,bg,fg)=>{ doc.font('Helvetica-Bold').fontSize(7.2);
      const w=doc.widthOfString(label)+14;
      doc.roundedRect(x,y,w,13,6.5).fill(bg);
      doc.fillColor(fg).text(label,x,y+3.4,{width:w,align:'center',lineBreak:false}); return w; };
    const pillW=label=>{doc.font('Helvetica-Bold').fontSize(7.2);return doc.widthOfString(label)+14;};
    const circleNum=(n,x,y,r,bg)=>{ doc.circle(x+r,y+r,r).fill(bg);
      doc.font('Helvetica-Bold').fontSize(r>10?10:8.5).fillColor(WHITE)
        .text(String(n),x,y+r-(r>10?5:4.2),{width:r*2,align:'center',lineBreak:false}); };
    let secNo=0;
    const section=(title,sub)=>{ need(52); secNo++;
      const y=doc.y+5; circleNum(secNo,ML,y,9,GREEN);
      doc.font('Helvetica-Bold').fontSize(13).fillColor(INK).text(title,ML+27,y+1,{lineBreak:false});
      doc.moveTo(ML,y+21).lineTo(ML+W,y+21).strokeColor(GREEN).lineWidth(1.4).stroke();
      doc.y=y+24;
      if(sub) doc.y=txt(sub,ML,doc.y,'Helvetica',8.4,MUTED,W,1.35)+3; };
    const miniHead=(title,sub)=>{ need(80); secNo++; const y=doc.y+5; circleNum(secNo,ML,y,8,GREEN);
      doc.font('Helvetica-Bold').fontSize(11.5).fillColor(INK).text(title,ML+22,y,{lineBreak:false});
      doc.y=y+19; if(sub) doc.y=txt(sub,ML,doc.y,'Helvetica',8.4,MUTED,W,1.35)+3; };
    const labelPara=(label,t,x,y,width,size=9.2)=>{
      const ly=txt(label,x,y,'Helvetica-Bold',7.4,GREEN,width,1);
      return txt(t,x,ly+1,'Helvetica',size,INK,width,1.7); };
    const inlineLabel=(label,t,x,y,width,size=8.5)=>{
      doc.font('Helvetica-Bold').fontSize(size-1.2).fillColor(GREEN)
        .text(label+'  ',x,y,{width,lineGap:1.4,continued:true});
      doc.font('Helvetica').fontSize(size).fillColor(INK).text(t,{width,lineGap:1.4});
      return y+H(label+'  '+t,'Helvetica',size,width,1.4); };
    const inlineLabelH=(label,t,width,size=8.5)=>H(label+'  '+t,'Helvetica',size,width,1.4);
    const labelParaH=(label,t,width,size=9.2)=>9+H(t,'Helvetica',size,width,1.7);

    // USP weave: suggested metrics linked to a claim surface beside that claim's
    // 30-second answer (top 5) and inside its claim card, labelled SUGGESTED with
    // a pointer to the basis/swap on the numbered metric card in section 4.
    const weaveFor=ci=>d.metrics.map((m,mi)=>({m,mi}))
      .filter(({m})=>/Suggested/.test(m.source)&&Array.isArray(m.relatedClaims)&&m.relatedClaims.includes(ci));
    const weaveText=ci=>weaveFor(ci).map(({m,mi})=>
      `${m.value} (section 4, card ${mi+1})`).join('; ');
    const suggested=d.metrics.filter(m=>/Suggested/.test(m.source)).length;
    const already=d.metrics.length-suggested;
    const coreMin=d.knowledgeGaps.reduce((s,g)=>s+(g.minutes||0),0);
    const totalMin=coreMin+30, totalH=Math.round(totalMin/60*2)/2;

    // ---------- Page 1: header band ----------
    const headSub=d.headline||'';
    const chips=[{t:`${d.metrics.length} numbers explained`}];
    if(suggested&&already) chips.push({t:`${already} already on resume`});
    chips.push(suggested?{t:`${suggested} suggested by Crafture`,amber:true}:{t:'all already on your resume'});
    chips.push({t:`${d.claims.length} claims probed`},{t:`plan about ${totalH} hours`});
    // Lay chips out in rows that fit the band at the current type scale.
    const chipRows=[[]]; let rowW=0;
    chips.forEach(c=>{ const w=pillW(c.t.toUpperCase());
      if(rowW&&rowW+6+w>W-28){ chipRows.push([]); rowW=0; }
      chipRows[chipRows.length-1].push(c); rowW+=(rowW?6:0)+w; });
    const headH=11+H('CRAFTURE  ·  INTERVIEW PREPARATION','Helvetica-Bold',7.8,W-28,1)+3
      +H(d.name,'Helvetica-Bold',21,W-28,1)+1+H(d.role,'Helvetica',10.5,W-28,1.5)+2
      +(headSub?H(headSub,'Helvetica-Oblique',9.2,W-28,1.5)+3:0)
      +2+chipRows.length*13+(chipRows.length-1)*5+10;
    doc.roundedRect(ML,MT,W,headH,8).fill(SOFT);
    doc.roundedRect(ML,MT,6,headH,3).fill(GREEN);
    let y=MT+11;
    y=txt('CRAFTURE  ·  INTERVIEW PREPARATION',ML+16,y,'Helvetica-Bold',7.8,GREEN,W-28,1)+3;
    y=txt(d.name,ML+16,y,'Helvetica-Bold',21,INK,W-28,1)+1;
    y=txt(d.role,ML+16,y,'Helvetica',10.5,MUTED,W-28,1.5)+2;
    if(headSub) y=txt(headSub,ML+16,y,'Helvetica-Oblique',9.2,MUTED,W-28,1.5)+3;
    chipRows.forEach((row,ri)=>{ let cx=ML+16;
      row.forEach(c=>{ cx+=pill(c.t.toUpperCase(),cx,y+2+ri*18,c.amber?AMBERBG:WHITE,c.amber?AMBER:DGREEN)+6; }); });
    doc.y=MT+headH+4;

    // ---------- Strongest signals: 3 cards ----------
    miniHead('Your strongest signals','Lead with these — each is backed by a number explained in section 4.');
    const sigHs=d.strongest.map(t=>H(t,'Helvetica',8.7,W-52,1.45));
    const sigH=sigHs.reduce((a,b)=>a+b+6,0)+12;
    need(sigH+4); y=doc.y;
    doc.roundedRect(ML,y,W,sigH,7).fill(WHITE).stroke(LINE);
    doc.roundedRect(ML,y,6,sigH,3).fill(GREEN);
    let sy=y+9;
    d.strongest.forEach((t,i)=>{ circleNum(i+1,ML+13,sy,8,GREEN);
      sy=txt(t,ML+34,sy,'Helvetica',8.7,INK,W-52,1.45)+6; });
    doc.y=y+sigH+2;

    // ---------- Top 5 with 30-second answers ----------
    miniHead('Short on time? Start with these five',
      `The five questions most likely to decide the interview for a ${d.role.split(/[—,]/)[0].trim()} role, each with a 30-second answer in your own numbers. Say them out loud once.`);
    d.claims.slice(0,5).forEach((c,i)=>{
      const q=c.questions[1]||c.questions[0];
      const qH=H(q.q+'  Why this may be asked: '+q.why,'Helvetica-Bold',9.4,W-58,1.4), whyH=0;
      const ansH=c.exampleAnswer?H('A strong 30-second answer sounds like: '+c.exampleAnswer,'Helvetica',8.5,W-78,1.4)+12:0;
      const wv=weaveText(i);
      const weaveH=wv?H('SUGGESTED NUMBER IN THIS ANSWER: '+wv+' — basis + swap on that card; your real count wins.','Helvetica',8.2,W-78,1.35)+10:0;
      const cardH=10+qH+(ansH?5+ansH:0)+(weaveH?5+weaveH:0)+7;
      need(cardH+7); y=doc.y;
      doc.roundedRect(ML,y,W,cardH,7).fill(WHITE).stroke(LINE);
      circleNum(i+1,ML+11,y+11,11,DGREEN);
      doc.font('Helvetica-Bold').fontSize(9.4).fillColor(INK)
        .text(q.q+'  ',ML+40,y+9,{width:W-58,lineGap:1.4,continued:true});
      doc.font('Helvetica-Oblique').fontSize(8.2).fillColor(MUTED)
        .text('Why this may be asked: '+q.why,{width:W-58,lineGap:1.4});
      let ty=y+9+qH;
      if(c.exampleAnswer){ const ay=ty+5;
        doc.roundedRect(ML+40,ay,W-58,ansH,6).fill(SOFT);
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(GREEN)
          .text('A strong 30-second answer sounds like: ',ML+50,ay+6,{width:W-78,lineGap:1.4,continued:true});
        doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(c.exampleAnswer,{width:W-78,lineGap:1.4}); }
      if(wv){ const wy2=ty+5+(ansH?ansH+5:0);
        doc.roundedRect(ML+40,wy2,W-58,weaveH,6).fill(AMBERBG).stroke(AMBERLINE);
        doc.font('Helvetica-Bold').fontSize(8.2).fillColor(AMBER)
          .text('SUGGESTED NUMBER IN THIS ANSWER: ',ML+50,wy2+5,{width:W-78,lineGap:1.35,continued:true});
        doc.font('Helvetica').fontSize(8.2).fillColor(INK)
          .text(wv+' — basis + swap on that card; your real count wins.',{width:W-78,lineGap:1.35}); }
      doc.y=y+cardH+5; });
    // ---------- Be ready: tinted box ----------
    miniHead('Be ready to explain','The three places a good interviewer will push. One calm, honest answer each is enough.');
    const riskHs=d.topRisks.map(r=>H(r,'Helvetica',8.7,W-52,1.45));
    const riskH=riskHs.reduce((a,b)=>a+b+5,0)+11;
    need(riskH+4); y=doc.y;
    doc.roundedRect(ML,y,W,riskH,7).fill(AMBERBG).stroke(AMBERLINE);
    let ry=y+9;
    d.topRisks.forEach((r,i)=>{ circleNum('!',ML+11,ry,8,AMBER);
      ry=txt(r,ML+32,ry,'Helvetica',8.7,INK,W-52,1.45)+5; });
    doc.y=y+riskH+2;

    need(30);
    doc.y=txt(`After these five: section 4 explains all ${d.metrics.length} numbers on your resume, section 6 walks through ${d.claims.length} claims question by question, and the plan at the end fits in about ${totalH} hours.`,
      ML,doc.y+2,'Helvetica',8.8,MUTED,W,1.5)+4;

    // ---------- Numbers explained: metric cards ----------
    section('Your numbers, explained',
      suggested===d.metrics.length
        ? `All ${d.metrics.length} numbers below are suggested by Crafture so your work shows its real size. Each card shows the math behind it — if your real number is better or different, swap it in and write it on the card.`
        : suggested
        ? `${already} of these ${d.metrics.length} numbers were already on your resume; ${suggested} ${suggested===1?'is':'are'} suggested by Crafture so your work shows its real size, and ${suggested===1?'it is':'they are'} tagged in amber. Every card shows the math, what to say, and the exact check to run.`
        : `All ${d.metrics.length} numbers below are already on your resume. Every card shows the math behind the size, what to say if asked how you know, and the exact check to run before the interview.`);
    d.metrics.forEach((m,mi)=>{
      const isSug=/Suggested/.test(m.source);
      const tag=isSug?'SUGGESTED BY CRAFTURE':'ALREADY IN YOUR RESUME';
      const valW=W-28-pillW(tag)-10;
      const whereTxt=m.where+((isSug&&Array.isArray(m.relatedClaims)&&m.relatedClaims.length)
        ?` · also in claim ${m.relatedClaims.map(ci=>ci+1).join(', ')} (section 6)`:'');
      const valH=H(`${mi+1}. ${m.value} — ${whereTxt}`,'Helvetica-Bold',10.8,valW,1.4);
      const whereH=0;
      const mathH=m.math?H(m.math,'Courier-Bold',8.4,W-92,1.45)+11:0;
      const halfW=(W-28-14)/2;
      const basisH=inlineLabelH('WHY THIS SIZE FITS',m.basis,halfW);
      const defH=inlineLabelH('IF THEY ASK HOW YOU KNOW, SAY',m.defence,halfW);
      const swapH=inlineLabelH('SWAP IT IF',m.swap,halfW);
      const verH=inlineLabelH('CHECK BEFORE THE INTERVIEW',m.verify,halfW);
      const gridH=Math.max(basisH+5+swapH,defH+5+verH);
      const cardH=9+Math.max(valH,14)+6+(mathH?mathH+6:0)+gridH+7+18;
      need(cardH+8); y=doc.y;
      doc.roundedRect(ML,y,W,cardH,8).fill(WHITE).stroke(isSug?AMBERLINE:LINE);
      doc.roundedRect(ML,y,6,cardH,3).fill(isSug?AMBER:GREEN);
      doc.font('Helvetica-Bold').fontSize(10.8).fillColor(INK)
        .text(`${mi+1}. ${m.value}`,ML+16,y+10,{width:valW,lineGap:1.4,continued:true});
      doc.font('Helvetica').fontSize(8.6).fillColor(MUTED)
        .text(' — '+whereTxt,{width:valW,lineGap:1.4});
      pill(tag,ML+W-14-pillW(tag),y+10,isSug?AMBERBG:SOFT,isSug?AMBER:DGREEN);
      let ty=y+10+Math.max(valH,14)+6;
      if(m.math){ doc.roundedRect(ML+16,ty,W-28,mathH,6).fill(DGREEN);
        txt('THE MATH',ML+26,ty+7,'Helvetica-Bold',7.2,'#A7D7B5',60,1);
        txt(m.math,ML+76,ty+5,'Courier-Bold',8.4,WHITE,W-92,1.45);
        ty+=mathH+8; }
      const colY=ty;
      const leftEnd=inlineLabel('WHY THIS SIZE FITS',m.basis,ML+16,colY,halfW)+5;
      inlineLabel('SWAP IT IF',m.swap,ML+16,leftEnd,halfW);
      const rightEnd=inlineLabel('IF THEY ASK HOW YOU KNOW, SAY',m.defence,ML+16+halfW+14,colY,halfW)+5;
      inlineLabel('CHECK BEFORE THE INTERVIEW',m.verify,ML+16+halfW+14,rightEnd,halfW);
      doc.moveTo(ML+16+halfW+7,colY).lineTo(ML+16+halfW+7,colY+gridH).strokeColor(LINE).lineWidth(0.8).stroke();
      const wy=y+cardH-18;
      doc.rect(ML+16,wy,10,10).stroke(MUTED);
      doc.font('Helvetica').fontSize(9.2).fillColor(INK)
        .text('My real number:',ML+32,wy,{lineBreak:false});
      doc.moveTo(ML+112,wy+11).lineTo(ML+300,wy+11).strokeColor(MUTED).lineWidth(0.8).stroke();
      doc.text('Checked on:',ML+312,wy,{lineBreak:false});
      doc.moveTo(ML+372,wy+11).lineTo(ML+W-16,wy+11).strokeColor(MUTED).lineWidth(0.8).stroke();
      doc.y=y+cardH+6; });

    // ---------- Skills table ----------
    section('Skills to be ready to prove',
      `${d.skills.length} skill areas, one testable question each. Prepare the concrete proof named in every box.`);
    d.skills.forEach((s,i)=>{
      const headH=H(s.skill+' — '+s.status,'Helvetica-Bold',9.0,W-28,1.4);
      const prH=H(s.prove,'Helvetica',8.6,W-28,1.45);
      const rowH=8+headH+2+prH+7;
      need(rowH+4); y=doc.y;
      if(i%2===0) doc.roundedRect(ML,y,W,rowH,6).fill(SOFT);
      doc.font('Helvetica-Bold').fontSize(9.0).fillColor(INK)
        .text(s.skill,ML+14,y+7,{width:W-28,lineGap:1.4,continued:true});
      doc.font('Helvetica-Oblique').fontSize(8.4).fillColor(GREEN)
        .text(' — '+s.status,{width:W-28,lineGap:1.4});
      txt(s.prove,ML+14,y+7+headH+2,'Helvetica',8.6,INK,W-28,1.45);
      doc.y=y+rowH+4; });

    // ---------- Claim cards ----------
    section('Where interviewers will dig deeper',
      `${d.claims.length} claims, ${d.claims.reduce((a,c)=>a+c.questions.length,0)} questions from warm-up to stretch, with what a good answer covers.`);
    const levelStyle={'Warm-up':[SOFT,MUTED],'Core':[GREEN,WHITE],'Stretch':[AMBERBG,AMBER]};
    d.claims.forEach((c,i)=>{
      const pillLabel=`CLAIM ${i+1} OF ${d.claims.length}`;
      const titleW=W-28-pillW(pillLabel)-10;
      const titleH=H(c.title,'Helvetica-Bold',10.2,titleW,1.4);
      const evH=H(c.evidence,'Helvetica-Oblique',8.6,W-44,1.4);
      const wv=weaveText(i);
      const weaveH=wv?H('SUGGESTED BY CRAFTURE IN THIS CLAIM: '+wv+' — basis + swap on that card.','Helvetica',8.3,W-52,1.35)+10:0;
      const probeH=inlineLabelH('THEY WILL PROBE',c.probe,W-28,8.4);
      const skelText=c.answerSkeleton.map((a,j)=>`${j+1}. ${a}`).join('  ');
      const skelH=9+H(skelText,'Helvetica',8.4,W-28,1.4);
      const qHs=c.questions.map(q=>H(q.q+'  Why: '+q.why,'Helvetica-Bold',8.5,W-104,1.3));
      const qsH=qHs.reduce((a,b)=>a+b+5,0);
      const cardH=9+Math.max(titleH,15)+5+evH+6+(weaveH?weaveH+6:0)+probeH+6+skelH+6+qsH+3;
      need(cardH+7); y=doc.y;
      doc.roundedRect(ML,y,W,cardH,8).fill(WHITE).stroke(LINE);
      pill(pillLabel,ML+14,y+10,SOFT,DGREEN);
      let ty=txt(c.title,ML+14+pillW(pillLabel)+10,y+9,'Helvetica-Bold',10.2,INK,titleW,1.4);
      ty=Math.max(ty,y+25)+6;
      doc.roundedRect(ML+14,ty,4,evH,2).fill(GREEN);
      ty=txt(c.evidence,ML+28,ty,'Helvetica-Oblique',8.6,INK,W-44,1.4)+7;
      if(wv){ doc.roundedRect(ML+14,ty,W-28,weaveH,6).fill(AMBERBG).stroke(AMBERLINE);
        doc.font('Helvetica-Bold').fontSize(8.3).fillColor(AMBER)
          .text('SUGGESTED BY CRAFTURE IN THIS CLAIM: ',ML+26,ty+5,{width:W-52,lineGap:1.35,continued:true});
        doc.font('Helvetica').fontSize(8.3).fillColor(INK)
          .text(wv+' — basis + swap on that card.',{width:W-52,lineGap:1.35});
        ty+=weaveH+6; }
      ty=inlineLabel('THEY WILL PROBE',c.probe,ML+14,ty,W-28,8.4)+6;
      ty=txt('A GOOD ANSWER COVERS',ML+14,ty,'Helvetica-Bold',7.4,GREEN,W-28,1)+2;
      ty=txt(skelText,ML+14,ty,'Helvetica',8.4,INK,W-28,1.4)+5;
      doc.moveTo(ML+14,ty-2).lineTo(ML+W-14,ty-2).strokeColor(LINE).lineWidth(0.8).stroke();
      c.questions.forEach((q,j)=>{ const [bg,fg]=levelStyle[q.level]||levelStyle.Core;
        pill(q.level.toUpperCase(),ML+14,ty+2,bg,fg);
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK)
          .text(q.q+'  ',ML+14+74,ty+2,{width:W-104,lineGap:1.35,continued:true});
        doc.font('Helvetica-Oblique').fontSize(8.3).fillColor(MUTED)
          .text('Why: '+q.why,{width:W-104,lineGap:1.35});
        ty+=qHs[j]+5; });
      doc.y=y+cardH+6; });

    // ---------- Knowledge areas ----------
    const maxMin=Math.max(...d.knowledgeGaps.map(g=>g.minutes||0));
    section('Knowledge areas worth revising',
      `The same few topics sit behind several claims, so each is listed once. Start with ${d.knowledgeGaps[0].area} (${d.knowledgeGaps[0].minutes} min). All ${d.knowledgeGaps.length} areas together: ${coreMin} minutes.`);
    const gapColW=(W-8)/2;
    for(let i=0;i<d.knowledgeGaps.length;i+=2){
      const pair=d.knowledgeGaps.slice(i,i+2);
      const hs=pair.map(g=>12+Math.max(H(g.area,'Helvetica-Bold',9.6,gapColW-108,1.45),15)+4+H(g.why,'Helvetica',8.4,gapColW-24,1.4)+3
        +inlineLabelH('PREPARE',g.prepare,gapColW-24,8.4)+12);
      const rowH=Math.max(...hs); need(rowH+6); y=doc.y;
      pair.forEach((g,j)=>{ const x=ML+j*(gapColW+8);
        doc.roundedRect(x,y,gapColW,rowH,7).fill(WHITE).stroke(LINE);
        circleNum(i+j+1,x+10,y+9,8,GREEN);
        pill(`${g.minutes} MIN`,x+gapColW-12-pillW(`${g.minutes} MIN`),y+9,SOFT,DGREEN);
        let ty=Math.max(txt(g.area,x+32,y+9,'Helvetica-Bold',9.6,INK,gapColW-108,1.45),y+24)+4;
        ty=txt(g.why,x+12,ty,'Helvetica',8.4,INK,gapColW-24,1.4)+3;
        ty=inlineLabel('PREPARE',g.prepare,x+12,ty,gapColW-24,8.4)+4;
        const by=y+rowH-9;
        doc.roundedRect(x+12,by,gapColW-24,5,2.5).fill(SOFT);
        doc.roundedRect(x+12,by,(gapColW-24)*(g.minutes/maxMin),5,2.5).fill(GREEN); });
      doc.y=y+rowH+6; }

    // ---------- Plan + resources ----------
    section('Your preparation plan',
      `Two sittings, highest value first. The math: ${coreMin} min revision + 30 min speaking = ${totalMin} min, about ${totalH} hours.`);
    const first=d.knowledgeGaps.slice(0,3), rest=d.knowledgeGaps.slice(3);
    const sit=(title,items,extra,x,w)=>{
      const lines=items.map(g=>`${g.area} — ${g.minutes} min`).concat(extra?[extra]:[]);
      const hs=lines.map(l=>H(l,'Helvetica',8.4,w-40,1.4));
      const h=26+hs.reduce((a,b)=>a+b+3,0)+6;
      return {lines,hs,h,title,x,w}; };
    const half=(W-10)/2;
    const s1=sit('SITTING 1 — REVISE',first,null,ML,half);
    const s2=sit('SITTING 2 — REVISE, THEN SPEAK',rest,'Say the five start-here answers out loud — 30 min',ML+half+10,half);
    const sitH=Math.max(s1.h,s2.h);
    need(sitH+10); y=doc.y;
    [s1,s2].forEach(s=>{ doc.roundedRect(s.x,y,s.w,sitH,7).fill(SOFT).stroke(LINE);
      txt(s.title,s.x+12,y+10,'Helvetica-Bold',7.6,GREEN,s.w-24,1);
      let ly=y+24;
      s.lines.forEach((l,j)=>{ doc.font('Helvetica').fontSize(9).fillColor(GREEN).text('•',s.x+12,ly,{lineBreak:false});
        ly=txt(l,s.x+24,ly,'Helvetica',8.4,INK,s.w-40,1.4)+3; }); });
    doc.y=y+sitH+6;
    need(44);
    doc.y=txt(`Extra time? Work through the ${d.claims.length} stretch questions in section 6, and re-check any swapped number so resume and spoken answer match. Speaking once beats reading three times.`,
      ML,doc.y,'Helvetica',8.9,INK,W,1.5)+5;
    if(d.resources&&d.resources.length){
      need(40);
      doc.y=txt('Official references, matched to your tools',ML,doc.y+1,'Helvetica-Bold',10.2,INK,W,1.4)+3;
      const resColW=(W-8)/2;
      for(let i=0;i<d.resources.length;i+=2){
        const pair=d.resources.slice(i,i+2);
        const hs=pair.map(r=>6+H(`${r.title} — ${r.for}`,'Helvetica',8.4,resColW-24,1.35)+2+10+5);
        const rowH=Math.max(...hs); need(rowH+4); y=doc.y;
        pair.forEach((r,j)=>{ const x=ML+j*(resColW+8);
          doc.roundedRect(x,y,resColW,rowH,6).fill(j===0?SOFT:WHITE).stroke(LINE);
          const ty=txt(`${r.title} — ${r.for}`,x+12,y+5,'Helvetica',8.4,INK,resColW-24,1.35)+2;
          doc.font('Helvetica').fontSize(7.7).fillColor(GREEN).text(r.url,x+12,ty,{width:resColW-24,link:r.url,underline:true}); });
        doc.y=y+rowH+4; } }
    const closeText=`You did the work behind every number in this document, ${d.name.split(' ')[0]}. This just helps you show it clearly and calmly. Good luck.`;
    const closeH=H(closeText,'Helvetica-Bold',8.8,W-32,1.35)+14;
    need(closeH+4);
    const closeY=doc.y+2;
    doc.roundedRect(ML,closeY,W,closeH,7).fill(DGREEN);
    txt(closeText,ML+16,closeY+7,'Helvetica-Bold',8.8,WHITE,W-32,1.35);
    doc.y=closeY+closeH+14;
    const lastFill=(closeY+closeH)/PH;

    // ---------- Footer on every page ----------
    const range=doc.bufferedPageRange();
    for(let i=0;i<range.count;i++){ doc.switchToPage(range.start+i);
      const mb=doc.page.margins.bottom; doc.page.margins.bottom=0;
      doc.fontSize(7.5).fillColor(MUTED).font('Helvetica')
        .text(`Crafture preparation document — ${d.name} · your numbers, explained so you can defend them calmly.`,
          ML,PH-21,{width:W-60,lineBreak:false});
      doc.text(`${i+1} / ${range.count}`,PW-ML-40,PH-21,{width:40,align:'right',lineBreak:false});
      doc.page.margins.bottom=mb; }
    page=range.count;
    doc.end();
    ws.on('finish',()=>resolve({pages:page,outPath,scale:FS,lineGap:LG,lastFill})); ws.on('error',reject);
  });
}
module.exports={buildPrepPdf};
if(require.main===module){ const d=require(process.argv[2]); buildPrepPdf(d,process.argv[3]).then(r=>console.log(JSON.stringify(r))); }
