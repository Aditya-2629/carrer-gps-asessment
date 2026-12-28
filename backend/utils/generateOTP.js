import crypto from 'node:crypto'

// Round6 critic: PRNG OTP is predictable (V8 PRNG state
// recovery); OTPs guard report unlock, use CSPRNG.
export function generateOTP() {
  return crypto.randomInt(100000, 1000000).toString()
}
export default generateOTP
