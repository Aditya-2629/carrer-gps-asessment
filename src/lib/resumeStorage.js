/**
 * IndexedDB helper for persisting raw resume File objects across page reloads.
 * Avoids the localStorage JSON serialization trap where File becomes { name, size, type }.
 */

const DB_NAME = 'crafture_resume_store'
const DB_VERSION = 1
const STORE_NAME = 'files'
const RESUME_KEY = 'uploaded_resume'
// Same-tab session flag: reload keeps sessionStorage, a new browser
// session does not, so a previous candidate's file is never reused.
const SESSION_FLAG = 'cgps_resume_file_in_session'
const MAX_AGE_MS = 24 * 60 * 60 * 1000 // Round19: resume file device par hamesha nahi rahega
const CLOCK_SKEW_MS = 5 * 60 * 1000
// Round41: future savedAt (clock skew/tamper) par age negative hota tha,
// expiry kabhi lagti hi nahi thi — purane candidate ka resume device par
// hamesha. Non-finite/string savedAt bhi expired maano, guess nahi.
export function isResumeExpired(savedAt, now = Date.now()) {
  return typeof savedAt !== 'number' || !Number.isFinite(savedAt) ||
    savedAt > now + CLOCK_SKEW_MS || now - savedAt > MAX_AGE_MS
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return resolve(null)
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = (e) => {
        const db = e.target.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null) // Round41: dusri tab upgrade rok de to hang nahi
    } catch (_e) {
      resolve(null)
    }
  })
}

export async function saveResumeFileToStorage(file) {
  if (!file || !(file instanceof Blob)) return
  try { sessionStorage.setItem(SESSION_FLAG, file.name || 'resume') } catch (_e) {}
  try {
    const db = await openDB()
    if (!db) return
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.put({ file, savedAt: Date.now(), name: file.name || 'resume.pdf', type: file.type || 'application/pdf' }, RESUME_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve() // Round41: quota/abort par promise hang -> refresh atakta tha
    })
  } catch (err) {
    console.warn('[ResumeStorage] Failed to save file to IndexedDB:', err)
  }
}

export async function getResumeFileFromStorage() {
  try {
    // Legacy sessions uploaded before the flag existed: a live form
    // draft in this tab proves it is the same candidate session.
    if (!sessionStorage.getItem(SESSION_FLAG) && !sessionStorage.getItem('career_gps_form_data')) { clearResumeFileFromStorage(); return null } // Round19 purane candidate ka file device se saaf
    const db = await openDB()
    if (!db) return null
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const req = store.get(RESUME_KEY)
      req.onsuccess = () => {
        const val = req.result
        // Round19 expiry: 24h se purana wrapped file delete + null.
        // Legacy unwrapped File (purana deploy) same-session mein ek baar
        // accept, phir wrapped re-save taaki expiry lage.
        if (val && !(val instanceof Blob) && val.file instanceof Blob) {
          if (isResumeExpired(val.savedAt)) {
            clearResumeFileFromStorage().finally(() => resolve(null))
            return
          }
          const f = val.file instanceof File ? val.file : new File([val.file], val.name || 'resume.pdf', { type: val.type || 'application/pdf' })
          resolve(f)
        } else if (val instanceof File) {
          saveResumeFileToStorage(val).finally(() => resolve(val))
        } else if (val instanceof Blob) {
          // Re-wrap Blob if needed
          const reconstructed = new File([val], val.name || 'resume.pdf', {
            type: val.type || 'application/pdf',
          })
          // Round41: plain Blob legacy kabhi re-wrap nahi hota tha, expiry
          // kabhi lagti hi nahi thi. Ek baar accept + wrapped re-save.
          saveResumeFileToStorage(reconstructed).finally(() => resolve(reconstructed))
        } else {
          resolve(null)
        }
      }
      req.onerror = () => resolve(null)
    })
  } catch (err) {
    console.warn('[ResumeStorage] Failed to read file from IndexedDB:', err)
    return null
  }
}

export async function clearResumeFileFromStorage() {
  try { sessionStorage.removeItem(SESSION_FLAG) } catch (_e) {}
  try {
    const db = await openDB()
    if (!db) return
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.delete(RESUME_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve() // Round41: quota/abort par promise hang -> refresh atakta tha
    })
  } catch (_e) {}
}
