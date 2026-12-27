/**
 * Mongo connection-pool options (25 Dec 2026 prod-ready pass).
 *
 * Before, server.js connected without options = the Mongoose default
 * maxPoolSize 100 PER INSTANCE. Atlas free (M0) has a total connection
 * limit of ~500 and it is shared with the admin panel, scripts, and other instances
 * — 100/instance means in just a few instances the
 * limit ends and new connections are rejected.
 *
 * Real load: report job queue 4 concurrent reports, OpenRouter
 * concurrency default 4. One report runs only a few DB queries at a time
 * (most time goes in LLM wait, not on DB), plus
 * admin/CRM reads and the market scheduler. So maxPoolSize 15 is more
 * than enough and keeps a safe margin inside the M0 limit.
 *
 * Every value can be overridden from env; a wrong/absurd env value
 * falls to a clamp or the default — pool config will never stop the server
 * from starting.
 */

const intFromEnv = (env, name, fallback, min, max) => {
  const raw = Number.parseInt(String(env?.[name] ?? ''), 10)
  if (!Number.isFinite(raw)) return fallback
  return Math.min(max, Math.max(min, raw))
}

export function mongoConnectOptions(env = process.env) {
  const maxPoolSize = intFromEnv(env, 'MONGO_MAX_POOL_SIZE', 15, 1, 100)
  // minPoolSize is never bigger than max (the driver would give an error).
  const minPoolSize = Math.min(
    maxPoolSize,
    intFromEnv(env, 'MONGO_MIN_POOL_SIZE', 2, 0, 50),
  )
  return {
    // 15 is ample for 4 concurrent reports + admin + scheduler;
    // the default 100 eats up Atlas M0 (~500 total) with instances.
    maxPoolSize,
    // 2 warm connections: no wait to make a connection on the first query,
    // but an idle instance is not a burden on Atlas either.
    minPoolSize,
    // If DB is down, a clean fail in 10s instead of hanging for 30s (default)
    // — startup/health tells the truth immediately.
    serverSelectionTimeoutMS: intFromEnv(env, 'MONGO_SERVER_SELECTION_TIMEOUT_MS', 10000, 1000, 60000),
    // If one query/socket is stuck for more than 45s, cut it — the report pipeline's
    // longest real DB query is much smaller than this; a stuck socket
    // eats a pool seat and stops the other reports.
    socketTimeoutMS: intFromEnv(env, 'MONGO_SOCKET_TIMEOUT_MS', 45000, 5000, 300000),
    connectTimeoutMS: intFromEnv(env, 'MONGO_CONNECT_TIMEOUT_MS', 10000, 1000, 60000),
    // An idle connection closes after 60s — on the Atlas free tier, useless
    // connections are not counted, and minPoolSize keeps it warm.
    maxIdleTimeMS: intFromEnv(env, 'MONGO_MAX_IDLE_TIME_MS', 60000, 0, 600000),
    heartbeatFrequencyMS: 10000,
    retryWrites: true,
  }
}

export default mongoConnectOptions
