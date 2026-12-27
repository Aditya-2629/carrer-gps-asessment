/**
 * Mongo connection-pool options (25 Dec 2026 prod-ready pass).
 *
 * Pehle server.js bina options connect karta tha = Mongoose default
 * maxPoolSize 100 PER INSTANCE. Atlas free (M0) ka total connection
 * limit ~500 hai aur wo admin panel, scripts, dusre instances sab ke
 * saath share hota hai — 100/instance matlab kuch hi instances mein
 * limit khatm aur naye connections reject.
 *
 * Asal load: report job queue 4 concurrent reports, OpenRouter
 * concurrency default 4. Ek report ek time par kuch hi DB queries
 * chalata hai (zyada time LLM wait mein jata hai, DB par nahi), plus
 * admin/CRM reads aur market scheduler. Isliye maxPoolSize 15 kaafi
 * se zyada hai aur M0 limit ke andar safe margin rakhta hai.
 *
 * Har value env se override ho sakti hai; galat/absurd env value
 * clamp ya default par girti hai — pool config kabhi server ko
 * start hone se nahi rokegi.
 */

const intFromEnv = (env, name, fallback, min, max) => {
  const raw = Number.parseInt(String(env?.[name] ?? ''), 10)
  if (!Number.isFinite(raw)) return fallback
  return Math.min(max, Math.max(min, raw))
}

export function mongoConnectOptions(env = process.env) {
  const maxPoolSize = intFromEnv(env, 'MONGO_MAX_POOL_SIZE', 15, 1, 100)
  // minPoolSize max se bada kabhi nahi (driver error dega).
  const minPoolSize = Math.min(
    maxPoolSize,
    intFromEnv(env, 'MONGO_MIN_POOL_SIZE', 2, 0, 50),
  )
  return {
    // 4 concurrent reports + admin + scheduler ke liye 15 ample hai;
    // default 100 Atlas M0 (~500 total) ko instances ke saath kha jata.
    maxPoolSize,
    // 2 garam connections: pehli query par connection banane ka wait nahi,
    // lekin idle instance Atlas par bojh bhi nahi.
    minPoolSize,
    // DB down ho to 30s (default) latke rehne ke bajaye 10s mein saaf
    // fail — startup/health turant sach batata hai.
    serverSelectionTimeoutMS: intFromEnv(env, 'MONGO_SERVER_SELECTION_TIMEOUT_MS', 10000, 1000, 60000),
    // Ek query/socket 45s se zyada atke to kaato — report pipeline ki
    // sabse lambi asal DB query isse kahin chhoti hai; atka socket
    // pool ki seat kha kar baaki reports rokta hai.
    socketTimeoutMS: intFromEnv(env, 'MONGO_SOCKET_TIMEOUT_MS', 45000, 5000, 300000),
    connectTimeoutMS: intFromEnv(env, 'MONGO_CONNECT_TIMEOUT_MS', 10000, 1000, 60000),
    // Idle connection 60s baad band — Atlas free tier par bekaar
    // connections gine nahi jate, minPoolSize garam rakhta hai.
    maxIdleTimeMS: intFromEnv(env, 'MONGO_MAX_IDLE_TIME_MS', 60000, 0, 600000),
    heartbeatFrequencyMS: 10000,
    retryWrites: true,
  }
}

export default mongoConnectOptions
