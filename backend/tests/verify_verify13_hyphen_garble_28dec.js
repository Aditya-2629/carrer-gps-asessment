// Verify13: AWS strip from "AWS-hosted" shipped "an -hosted MERN".
import assert from 'node:assert'
import { stripSkillMention, stripNoSenseWeaves } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { neighbourGrammarIssues, repairFinalTenseBullet } from '../agents/resume/validation/dictionaryRepair.js'
let n=0; const eq=(a,b,m)=>{assert.strictEqual(a,b,m);n++}; const ok=(v,m)=>{assert.ok(v,m);n++}
// exact verify13 bullet
eq(stripSkillMention('Delivered HIPAA-compliant workflows to 10K+ users by developing a large-scale Healthcare Management System on an AWS-hosted MERN stack (MongoDB, Express.js, React, Node.js) with Next.js.','AWS'),
'Delivered HIPAA-compliant workflows to 10K+ users by developing a large-scale Healthcare Management System on a MERN stack (MongoDB, Express.js, React, Node.js) with Next.js.')
// tod-phod compounds
eq(stripSkillMention('Built an AWS-based API for internal teams.','AWS'),'Built an API for internal teams.')
eq(stripSkillMention('Built a GCP-hosted dashboard for reporting teams.','GCP'),'Built a dashboard for reporting teams.')
eq(stripSkillMention('Shipped Azure-powered services for payment flows.','Azure'),'Shipped services for payment flows.')
eq(stripSkillMention('Built services on AWS hosted infrastructure for teams.','AWS'),'Built services on infrastructure for teams.')
eq(stripSkillMention("Used AWS's services for deployment pipelines.",'AWS'),'Used services for deployment pipelines.')
ok(!/-hosted|an -/.test(stripSkillMention('Deployed on an AWS-hosted platform for users.','AWS')||''))
// two-skill compound keeps second skill (no clean cut -> null or keeps Redux)
const rr=stripSkillMention('Built React-Redux dashboards for reporting teams.','React')
ok(rr===null||rr.includes('Redux'), String(rr))
// stripNoSenseWeaves end-to-end
const out=stripNoSenseWeaves([{bulletId:'b1',original:'Developed a Healthcare Management System on a MERN stack with Next.js.',rewritten:'Delivered workflows on an AWS-hosted MERN stack with Next.js.',addedKeywords:['AWS']}])
ok(out.bullets[0].rewritten.includes('a MERN stack'), out.bullets[0].rewritten)
ok(!out.bullets[0].rewritten.includes('-hosted'))
// garble guard flags + repair deletes
ok(neighbourGrammarIssues('Delivered workflows on an -hosted MERN stack.').some(i=>i.subtype==='dangling_hyphen_garble'))
const rep=repairFinalTenseBullet('Delivered workflows on an -hosted MERN stack.')
ok(!rep.text.includes('-hosted')&&rep.text.includes('a MERN'), rep.text)
// negatives: legit hyphen compounds untouched by guard
ok(!neighbourGrammarIssues('Delivered HIPAA-compliant workflows for 10K+ users.').some(i=>i.subtype==='dangling_hyphen_garble'))
ok(!neighbourGrammarIssues('Built large-scale systems for internal teams.').some(i=>i.subtype==='dangling_hyphen_garble'))
console.log(`verify13 hyphen garble ${n}/${n} pass`)
// other strip sites (child audit)
const { removeSkillMention } = await import('../agents/resume/bulletEngine/claimCalibration.js')
const { stripSkillPhrase } = await import('../services/confirmationRecord.js')
const { stripSuggestedMetrics } = await import('../services/docxGate.js')
const { stripKhaaliPhrases } = await import('../agents/resume/synthesis/summaryVoice27Dec.js')
const { cleanStripGarble, hasStripGarble } = await import('../utils/stripGarble.js')
ok(!hasStripGarble(removeSkillMention('Built APIs on an AWS-hosted MERN stack for users.','AWS')))
ok(!hasStripGarble(removeSkillMention("Built APIs on AWS's platform for users.",'AWS')))
ok(!hasStripGarble(stripSkillPhrase('Built APIs on an AWS-hosted MERN stack for users.','AWS')))
ok(stripSkillPhrase('Built APIs on an AWS stack for users.','AWS').includes('a stack'))
const sm=stripSuggestedMetrics('Cut query time with 40%-faster queries for users.',['40%'])
ok(sm===null||!hasStripGarble(sm), String(sm))
ok(!hasStripGarble(stripKhaaliPhrases('Senior developer building a robust API for healthcare users with measurable delivery outcomes across teams.').text))
eq(cleanStripGarble('Built on an –hosted MERN stack.'),'Built on a MERN stack.')
console.log('verify13 other-sites garble pass')
