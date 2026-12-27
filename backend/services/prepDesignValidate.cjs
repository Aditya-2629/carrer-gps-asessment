'use strict';
// Validates prep JSON before rendering. Second line of defence after upstream metric guard.
const BANNED = ['band','anchor','claude','critic','pipeline','stand-in','standin','usp','tod-phod','todphod','floor form','optics','clash fix','harness','template score','judge-rejected','llm','prompt'];
const MISMATCH = [ // [resumeTool, bannedResourceWord]
  ['oracle','postgresql'],['oracle','postgres'],['power bi','mongodb'],['tableau','mongodb'],
  ['mysql','postgresql'],['sql server','oracle'],
];
function allText(d){ return JSON.stringify(d).toLowerCase(); }
function validatePrep(d){
  const errors=[], warnings=[];
  const text=allText(d).replace(/prompt engineering/g,'prompt-engineering-skill');
  for(const w of BANNED){ const re=new RegExp('\\b'+w.replace('-','\\-')+'\\b'); if(re.test(text)) errors.push(`internal term leak: ${w}`); }
  if(!d.name||!d.role) errors.push('name/role missing');
  if((d.strongest||[]).length!==3) errors.push('strongest must be 3');
  if((d.topRisks||[]).length!==3) errors.push('topRisks must be 3');
  if(/\bverified\b/i.test(text)) errors.push('verified claim language: suggested numbers are never presented as verified');
  const metrics=d.metrics||[];
  const claimCount=(d.claims||[]).length;
  if(metrics.length<4||metrics.length>10) errors.push(`metrics count ${metrics.length} outside 4-10`);
  metrics.forEach((m,i)=>{
    if(!/\d/.test(m.value||'')) errors.push(`metric ${i} has no digit (fragment?): ${m.value}`);
    for(const f of ['where','source','basis','math','defence','swap','verify'])
      if(!m[f]||String(m[f]).trim().length<8) errors.push(`metric ${i} (${m.value}) missing/short ${f}`);
    if(m.source && !/Suggested by Crafture|Already in your resume/.test(m.source)) errors.push(`metric ${i} bad source label: ${m.source}`);
    // basis must mention metric scope: share a content word with value/where
    const scopeWords=String(m.value).toLowerCase().match(/[a-z]{4,}/g)||[];
    const basis=String(m.basis||'').toLowerCase();
    if(scopeWords.length && !scopeWords.some(w=>basis.includes(w))) errors.push(`metric ${i} basis does not mention its scope`);
    // basis must be arithmetic, not plausibility: math line carries a calculation, basis carries no plausibility filler
    if(m.math && !/[0-9]/.test(m.math)) errors.push(`metric ${i} math line has no number`);
    if(m.math && !/(=|×|÷|→|per |each |add up|sum)/i.test(m.math)) errors.push(`metric ${i} math line shows no calculation`);
    const plaus=/\b(believable|plausibly|plausible|commonly|usually|naturally|modest|realistic pace|fits beside)\b/i;
    if(plaus.test(m.basis||'')) errors.push(`metric ${i} basis is plausibility, not arithmetic: ${(m.basis.match(plaus)||[])[0]}`);
    // USP weave: a suggested number must surface in its related claim card(s) and,
    // when that claim is in the top 5, beside the 30-second answer. Link is explicit
    // data (relatedClaims = claim indices), never guessed by the renderer.
    if(/Suggested/.test(m.source||'')){
      if(!Array.isArray(m.relatedClaims)) errors.push(`metric ${i} suggested but relatedClaims missing (USP weave link required)`);
      else if(m.relatedClaims.length===0 && !(m.noClaimReason&&String(m.noClaimReason).trim().length>=20))
        errors.push(`metric ${i} suggested with no related claim and no noClaimReason`);
    }
    if(Array.isArray(m.relatedClaims)) for(const ci of m.relatedClaims)
      if(!Number.isInteger(ci)||ci<0||ci>=claimCount) errors.push(`metric ${i} relatedClaims index ${ci} outside 0-${claimCount-1}`);
  });
  const claims=d.claims||[];
  if(claims.length<6||claims.length>10) errors.push(`claims count ${claims.length} outside 6-10`);
  let qCount=0;
  claims.forEach((c,i)=>{
    for(const f of ['title','evidence','probe']) if(!c[f]) errors.push(`claim ${i} missing ${f}`);
    if((c.answerSkeleton||[]).length!==3) errors.push(`claim ${i} answerSkeleton must be 3 points`);
    const qs=c.questions||[]; qCount+=qs.length;
    if(qs.length!==3) errors.push(`claim ${i} must have 3 questions`);
    const levels=qs.map(q=>q.level).join(',');
    if(levels!=='Warm-up,Core,Stretch') errors.push(`claim ${i} question levels not easy->hard: ${levels}`);
    qs.forEach((q,j)=>{ if(!q.q||!q.why) errors.push(`claim ${i} q${j} missing q/why`); });
  });
  if(qCount<18||qCount>30) errors.push(`question count ${qCount} outside 18-30`);
  const gaps=d.knowledgeGaps||[];
  if(gaps.length<4||gaps.length>7) errors.push(`knowledgeGaps ${gaps.length} outside 4-7`);
  const totalMin=gaps.reduce((s,g)=>s+(g.minutes||0),0);
  if(totalMin<90||totalMin>240) warnings.push(`core plan minutes ${totalMin} outside 90-240`);
  // duplicate sentence check (repetition padding)
  const strings=[]; (function walk(v){ if(typeof v==='string')strings.push(v);
    else if(Array.isArray(v))v.forEach(walk); else if(v&&typeof v==='object')Object.values(v).forEach(walk); })(d);
  const sentences=strings.flatMap(t=>t.toLowerCase().split(/[.!?]\s+/))
    .map(s=>s.replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim()).filter(s=>s.split(' ').length>=8);
  const seen={}, dups=[];
  for(const s of sentences){ if(seen[s]) dups.push(s.slice(0,60)); seen[s]=1; }
  if(dups.length) errors.push(`duplicate sentences (${dups.length}): ${dups.slice(0,3).join(' | ')}`);
  // resource mismatch: if candidate text mentions tool, resource must not be for wrong tool
  for(const r of (d.resources||[])){
    const rt=(r.title+' '+r.for+' '+r.url).toLowerCase();
    for(const [tool,bad] of MISMATCH) if(text.includes(tool)&&rt.includes(bad)) errors.push(`resource mismatch: ${r.title} (${bad}) for ${tool} candidate`);
    if(!/^https:\/\//.test(r.url||'')) errors.push(`resource url not https: ${r.url}`);
  }
  const sug=metrics.filter(m=>/Suggested/.test(m.source||''));
  const woven=sug.filter(m=>Array.isArray(m.relatedClaims)&&m.relatedClaims.length>0).length;
  return {ok:errors.length===0, errors, warnings, stats:{metrics:metrics.length,suggested:sug.length,wovenSuggested:woven,orphanSuggested:sug.length-woven,claims:claims.length,questions:qCount,gaps:gaps.length,coreMinutes:totalMin,duplicateSentences:dups.length}};
}
module.exports={validatePrep,BANNED};
if(require.main===module){ const d=require(process.argv[2]); const r=validatePrep(d); console.log(JSON.stringify(r,null,1)); process.exit(r.ok?0:1); }
