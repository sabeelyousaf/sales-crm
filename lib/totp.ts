import { generateSecret, generateURI, verifySync } from 'otplib'

const ISSUER = 'Insurance CareRCM'

export function createTotpSecret(): string {
  return generateSecret()
}

export function buildTotpUri(secret: string, accountEmail: string): string {
  return generateURI({ issuer: ISSUER, label: accountEmail, secret })
}

/** Accepts the current code and one 30s step either side to allow for clock drift. */
export function verifyTotpToken(secret: string, token: string): boolean {
  const code = String(token ?? '').replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code)) return false
  try {
    return verifySync({ secret, token: code, epochTolerance: 30 }).valid
  } catch {
    return false
  }
}
