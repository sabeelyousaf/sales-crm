/**
 * One-off copy of all Zoom Phone history into the ZoomRecord table.
 * Safe to run again: what is already stored is skipped or updated. Stops when
 * the database reaches ZOOM_MAX_DB_MB (default 400).
 *
 *   node --env-file=.env scripts/zoom-backfill.mjs [days]
 *
 * Needs Node 22.18+ (loads the TypeScript file directly).
 */
import pg from 'pg'
import { archiveZoom } from '../lib/zoom-archive.ts'

const env = process.env
const days = Number(process.argv[2]) || 730
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let token = null
async function getToken() {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value
  const basic = Buffer.from(`${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`).toString('base64')
  const res = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(env.ZOOM_ACCOUNT_ID)}`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}` },
  })
  const body = await res.json()
  if (!body.access_token) throw new Error(`Zoom sign-in failed: ${body.reason || body.error || res.status}`)
  token = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in ?? 3600) * 1000 }
  return token.value
}

async function get(path, query = {}) {
  const url = new URL('https://api.zoom.us/v2' + path)
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
  for (let attempt = 0; ; attempt++) {
    let res
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}` } })
    } catch (err) {
      if (attempt >= 5) throw err
      await sleep(2000 * (attempt + 1))
      continue
    }
    const body = await res.json().catch(() => ({}))
    if (res.ok) return body
    // A used-up daily limit will not clear by waiting: stop, and run again tomorrow
    if (res.status === 429 && /daily/i.test(body.message || '')) {
      console.error(`Zoom daily limit reached: ${body.message}`)
      process.exit(2)
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      await sleep(Number(res.headers.get('retry-after')) * 1000 || Math.min(1000 * 2 ** attempt, 30_000))
      continue
    }
    throw new Error(`Zoom ${res.status}: ${body.message || 'request failed'}`)
  }
}

const db = new pg.Pool({ connectionString: env.DATABASE_URL, max: 4 })

// Supabase's free plan turns the database read-only past 500 MB, which would stop the CRM
const maxMb = Number(env.ZOOM_MAX_DB_MB) || 400
let full = false
const checkSize = async () => {
  const mb = Number((await db.query('SELECT pg_database_size(current_database()) AS b')).rows[0].b) / 1048576
  console.log(`database size: ${mb.toFixed(0)} MB (limit ${maxMb})`)
  if (mb >= maxMb) full = true
}
await checkSize()
const timer = setInterval(() => checkSize().catch(() => {}), 60_000)

const result = await archiveZoom(
  { get, query: async (sql, ...params) => (await db.query(sql, params)).rows, log: console.log, stop: () => full },
  { days },
)
clearInterval(timer)
await checkSize()
if (full) console.log('STOPPED at the size limit. Upgrade the database plan, set ZOOM_MAX_DB_MB higher and run again.')
console.log(JSON.stringify(result, null, 2))
await db.end()
