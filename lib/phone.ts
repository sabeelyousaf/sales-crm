/**
 * Comparable form of a phone number: its last 10 digits (drops country code,
 * spaces and punctuation). Numbers with fewer than 7 digits are not matched.
 */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const digits = String(value).replace(/\D/g, '')
  if (digits.length < 7) return null
  return digits.slice(-10)
}
