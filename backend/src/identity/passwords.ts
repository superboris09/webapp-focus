import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const KEY_LENGTH = 32
const SALT_LENGTH = 16
const SCRYPT_OPTIONS = { N: 16_384, r: 8, p: 1 } as const

/**
 * Stored form is `scrypt$<salt>$<key>`, both parts base64.
 * The password itself is never written to the account record.
 */
export function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH)
  return scryptKey(password, salt).then(
    (derived) => `scrypt$${salt.toString('base64')}$${derived.toString('base64')}`,
  )
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const saltPart = parts[1]
  const keyPart = parts[2]
  if (!saltPart || !keyPart) return false

  const salt = Buffer.from(saltPart, 'base64')
  const expected = Buffer.from(keyPart, 'base64')
  if (salt.length !== SALT_LENGTH || expected.length !== KEY_LENGTH) return false

  const derived = await scryptKey(password, salt)
  return timingSafeEqual(derived, expected)
}

function scryptKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, derived) => {
      if (error) {
        reject(error)
        return
      }
      resolve(derived)
    })
  })
}
