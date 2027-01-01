import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash, createHmac } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)

export async function hashPin(pin, salt, pepper) {
  if (typeof pin !== 'string' || pin.length < 6 || pin.length > 128 || typeof pepper !== 'string' || pepper.length < 32 || !/^[a-f0-9]{32}$/.test(salt)) throw new Error('Invalid PIN configuration')
  const material = createHmac('sha256', pepper).update(pin, 'utf8').digest()
  return (await scrypt(material, Buffer.from(salt, 'hex'), 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex')
}

export async function verifyPin(pin, salt, expected, pepper) {
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) return false
  try {
    const actual = Buffer.from(await hashPin(pin, salt, pepper), 'hex')
    return timingSafeEqual(actual, Buffer.from(expected, 'hex'))
  } catch { return false }
}

export const newSalt = () => randomBytes(16).toString('hex')
export const newToken = () => randomBytes(32).toString('base64url')
export const hashToken = (token) => createHash('sha256').update(token).digest('hex')
