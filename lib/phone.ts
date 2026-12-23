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

/** "19543619595" → "+1 954 361 9595" (other lengths: "+digits"). */
export function formatPhone(value: unknown): string {
  const d = String(value ?? '').replace(/\D/g, '')
  if (!d) return ''
  return d.length === 11 && d.startsWith('1') ? `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : `+${d}`
}
