// Round36 verify: nested-list spacing + regex quadratic + KB txt/mime/paid sniff
import assert from 'node:assert'
const { DOCXParser } = await import('../services/documentParser/docxParser.js')
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const list=DOCXParser.htmlToStructuredText('<ul><li>Parent bullet<ul><li>Child bullet</li></ul></li><li>Second</li></ul>')
ok(list.includes('• Parent bullet')&&list.includes('• Child bullet')&&!list.includes('bulletChild'),'nested list spacing natural: '+JSON.stringify(list))
const tbl=DOCXParser.htmlToStructuredText('<table><tr><td><p>Outer Name SQL</p><table><tr><td><p>Inner Python</p></td></tr></table><p>After LinkedIn</p></td><td><p>Right Cell</p></td></tr></table>')
ok(['Outer Name SQL','Inner Python','After LinkedIn','Right Cell'].every(x=>tbl.includes(x)),'nested table text salamat')
const normal=DOCXParser.htmlToStructuredText('<h1>Alekya Maddu</h1><p>Data Analyst</p><ul><li>Built <strong>SQL</strong> dashboards</li></ul><p><a href="https://www.linkedin.com/in/x">LinkedIn</a></p>')
ok(normal.includes('## Alekya Maddu')&&normal.includes('• Built SQL dashboards')&&normal.includes('LinkedIn (https://www.linkedin.com/in/x)'),'asal resume html extraction salamat')
let t=Date.now(); DOCXParser.htmlToStructuredText('<p>abc'.repeat(40000)); const ms1=Date.now()-t
t=Date.now(); DOCXParser.htmlToStructuredText('<a href="https://example.com">link '.repeat(20000)); const ms2=Date.now()-t
ok(ms1<1000&&ms2<1000,`unclosed-tag regex linear-class p=${ms1}ms a=${ms2}ms (pehle 6053/9059ms)`)
const kb=await import('../controllers/knowledgeBaseController.js')
const big=Buffer.from('Knowledge paragraph visa metrics. '.repeat(220000))
const out=await kb.extractTextFromBuffer(big,'text/plain','big.txt')
ok(out.length===2000000,'KB txt 2M cap (pehle 14.96M chars / 31429 chunks)')
const spoof=await kb.extractTextFromBuffer(Buffer.from('%PDF-1.4 binary '.repeat(100)),'text/plain','resume.pdf')
ok(!spoof.includes('%PDF'),'mime-spoof pdf-as-text band')
const garbage=await kb.extractTextFromBuffer(Buffer.from('not a document at all '.repeat(100)),'application/pdf','fake.pdf')
ok(garbage==='','renamed garbage paid Gemini lane tak nahi, honest khaali')
const small=await kb.extractTextFromBuffer(Buffer.from('# KB\nVisa sponsorship notes here.'),'text/markdown','kb.md')
ok(small.includes('Visa sponsorship'),'asal KB md salamat')
console.log(`ROUND36 ${n}/${n} PASS`)
