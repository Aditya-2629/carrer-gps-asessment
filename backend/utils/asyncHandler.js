/**
 * Round17 async-crash class fix (LOCAL, zero paid).
 *
 * Express 4 async handler/middleware ka throw ya rejected promise
 * khud nahi pakadta — woh unhandledRejection banta hai aur server.js
 * ka crashExit poora process band kar deta hai (ek candidate ka DB
 * hiccup = sab candidate down + restart). Round16 mein SSE stream aur
 * admin login ek-ek karke patch hue the; baaki har handler mein wahi
 * class bachi thi (await try se pehle, catch/finally ke andar throw,
 * ya handler ka apna try hi nahi).
 *
 * wrapRouter(router) / wrapRouter(app) registration ke samay har
 * function argument ko lapet deta hai: sync throw aur async rejection
 * dono next(err) par jaate hain, jahan server.js ka global error
 * handler honest 500 deta hai (stack/DB detail leak nahi). Handler ka
 * apna try/catch aur response shape bilkul nahi badalta — wrapper
 * sirf wohi pakadta hai jo handler se bahar nikal gaya.
 *
 * - 4-argument error middleware kabhi wrap nahi hota (Express use
 *   arity se pehchanta hai).
 * - Headers ja chuke hon (SSE/stream) to next(err) nahi: log + res.end()
 *   ki koshish, taaki aadha stream saaf band ho, process na gire.
 * - Naya handler jo bhi is router/app par lagega, woh bhi apne aap
 *   surakshit hai — class band, ek-ek patch nahi.
 */
const WRAPPED = Symbol.for('crafture.asyncWrapped')
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'all', 'use', 'options', 'head']

export function asyncHandler(fn) {
  if (typeof fn !== 'function' || fn.length >= 4 || fn[WRAPPED]) return fn
  const wrapped = function (req, res, next) {
    const forward = (err) => {
      if (res && (res.headersSent || res.writableEnded)) {
        console.error('[AsyncHandler] stream ke beech throw (process surakshit):', err?.message || err)
        try { if (!res.writableEnded) res.end() } catch { /* client gone */ }
        return
      }
      if (typeof next === 'function') return next(err)
      console.error('[AsyncHandler] next nahi mila:', err?.message || err)
      try {
        return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' })
      } catch { /* client gone */ }
    }
    try {
      const out = fn(req, res, next)
      if (out && typeof out.catch === 'function') out.catch(forward)
      return out
    } catch (err) {
      return forward(err)
    }
  }
  wrapped[WRAPPED] = true
  return wrapped
}

export function wrapRouter(router) {
  if (!router || router[WRAPPED]) return router
  for (const method of METHODS) {
    const original = router[method]
    if (typeof original !== 'function') continue
    router[method] = function (...args) {
      const wrappedArgs = args.map((arg) =>
        Array.isArray(arg) ? arg.map((a) => asyncHandler(a)) : asyncHandler(arg),
      )
      return original.apply(this, wrappedArgs)
    }
  }
  router[WRAPPED] = true
  return router
}

export default wrapRouter
