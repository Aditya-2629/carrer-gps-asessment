/**
 * Safely extracts a friendly human-readable error message from unknown error objects,
 * Axios errors, API error responses, or strings.
 *
 * @param {unknown} err - The error caught
 * @param {string} [fallback] - Fallback message
 * @returns {string} Friendly error message
 */
export function getFriendlyErrorMessage(err, fallback = 'Something went wrong on our side. It is not your fault. Your answers are saved. Please tap Try again.') {
  if (!err) return fallback

  if (typeof err === 'string') {
    const trimmed = err.trim()
    if (!trimmed || trimmed === '[object Object]') return fallback
    return fallback // never show raw server text to the user
  }

  // Response data from axios/fetch wrapper
  const resData = err.response?.data
  if (resData) {
    if (typeof resData === 'string' && resData.trim()) return fallback
    if (typeof resData.message === 'string' && resData.message.trim()) return fallback
    if (typeof resData.error === 'string' && resData.error.trim()) return fallback
    if (Array.isArray(resData.errors) && resData.errors.length > 0) {
      const first = resData.errors[0]
      return fallback
    }
  }

  // Standard Error.message
  if (err.message && typeof err.message === 'string') {
    const msg = err.message.trim()
    const isLocalChunkOrAssetError =
      /dynamically imported module|importing a module script failed|chunkloaderror|loading chunk|pdf|asset/i.test(msg)
    const isActualApiNetworkError =
      !isLocalChunkOrAssetError &&
      (Boolean(err.isAxiosError || err.request || err.config) ||
        msg === 'Network Error' ||
        msg === 'Failed to fetch')
    if (isActualApiNetworkError) {
      return 'We cannot reach the internet. Please check your connection. Then tap Try again.'
    }
    if (/timeout|timed out/i.test(msg) || err.code === 'ECONNABORTED') { // Round38: axios says "Timeout of 30000ms exceeded" (capital T) - case-sensitive check missed it
      return 'This is taking too long. Your answers are saved. Please tap Try again.'
    }
    // Clean common prefixes
    const cleaned = msg.replace(/^(Error|AxiosError|Uncaught):\s*/i, '')
    if (cleaned && cleaned !== '[object Object]') {
      return fallback // never show raw error text to the user
    }
  }

  return fallback
}
