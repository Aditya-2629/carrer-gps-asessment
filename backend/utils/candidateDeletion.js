// Round20: candidate delete adhoora tha — deleteLead sirf User+AgentRun
// hatata tha, ReportJob (semanticProfile = poora PII), FindingFeedback,
// VisitorSession (abandonedDraft name/email/phone), AccessCode
// redeemedByEmail aur R2 par raw resume file reh jaate the. deleteUser/
// bulk bhi VisitorSession/AccessCode/LlmCallLog/R2 miss karte the.
// Ek shared cascade teeno delete raaston par: PII docs delete, cost
// history anonymize (userId null — kharcha bache, pehchaan hate),
// coupon record scrub (status audit bache, email hate), R2 resume delete.
import ReportJob from '../models/ReportJob.js'
import AgentRun from '../models/AgentRun.js'
import FindingFeedback from '../models/FindingFeedback.js'
import VisitorSession from '../models/VisitorSession.js'
import AccessCode from '../models/AccessCode.js'
import LlmCallLog from '../models/LlmCallLog.js'
import PromptExample from '../models/PromptExample.js'
import ErrorEvent from '../models/ErrorEvent.js'
import { deleteFromR2 } from '../services/r2StorageService.js'

export async function cascadeDeleteCandidateData(userIds, resumeR2Keys = [], emails = []) {
  const ids = (Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean)
  if (!ids.length) return { ok: true, failures: 0 }
  // Round21: VisitorSession aksar userId-null hota hai (OTP se pehle ka
  // draft: name/email/phone/LinkedIn) — sirf userId se delete karne par
  // woh draft reh jaata tha. Email se bhi match (anchored, escaped, i).
  const emailRes = [...new Set((Array.isArray(emails) ? emails : [emails])
    .filter((e) => typeof e === 'string' && e.trim())
    .map((e) => e.trim().toLowerCase()))]
    .slice(0, 500)
    .map((e) => new RegExp(`^${e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'))
  const keys = [...new Set((resumeR2Keys || []).filter((k) => typeof k === 'string' && k.trim()))]
  const results = await Promise.allSettled([
    ReportJob.deleteMany({ userId: { $in: ids } }),
    AgentRun.deleteMany({ userId: { $in: ids } }),
    FindingFeedback.deleteMany({ userId: { $in: ids } }),
    VisitorSession.deleteMany(emailRes.length
      ? { $or: [{ userId: { $in: ids } }, { 'abandonedDraft.email': { $in: emailRes } }] }
      : { userId: { $in: ids } }),
    // Round21: PromptExample voter ids + ErrorEvent affected ids bhi
    // pehchaan hain — pull/null (aggregate counts bache, identity hate).
    PromptExample.updateMany(
      { $or: [{ upVoters: { $in: ids } }, { downVoters: { $in: ids } }] },
      { $pull: { upVoters: { $in: ids }, downVoters: { $in: ids } } },
    ),
    ErrorEvent.updateMany(
      { affectedUserIds: { $in: ids } },
      { $pull: { affectedUserIds: { $in: ids } } },
    ),
    ErrorEvent.updateMany(
      { lastUserId: { $in: ids } },
      { $set: { lastUserId: null } },
    ),
    AccessCode.updateMany(
      { redeemedByUserId: { $in: ids } },
      { $set: { redeemedByUserId: null, redeemedByEmail: null } },
    ),
    // sessionId bhi null: woh VisitorSession/PostHog session se jod sakta tha.
    LlmCallLog.updateMany({ userId: { $in: ids } }, { $set: { userId: null, sessionId: null } }),
    ...keys.map((k) => deleteFromR2(k)),
  ])
  const failures = results.filter((r) => r.status === 'rejected').length
  if (failures) console.warn(`[CandidateDeletion] ${failures} cascade step(s) failed for ${ids.length} candidate(s)`)
  return { ok: failures === 0, failures }
}
