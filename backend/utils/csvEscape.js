// Round9: CSV formula injection — candidate-controlled cell (=cmd, +cmd,
// -cmd, @cmd, tab/CR prefix) Excel/Sheets mein formula ban jaata tha jab
// Aditya admin export kholta. Quote karna kaafi nahi; ' prefix neutral karta
// hai, asal value dikhta rehta hai.
export function csvCell(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object' && !(v instanceof Date)) return '' // Round47: [object Object] export cell
  let s = String(v)
  // Round26: leading space/BOM ke baad formula (" =cmd") Sheets/Excel trim
  // karke formula bana deta tha — sirf pehla char check kaafi nahi tha.
  if (/^[\s\uFEFF]*[=+\-@|]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export default csvCell
