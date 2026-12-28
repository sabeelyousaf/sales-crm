/**
 * Copies Zoom Phone data into the ZoomRecord table, one row per Zoom item with
 * Zoom's JSON kept as received. Audio files are not copied.
 *
 * No imports: the daily job passes in Prisma, and scripts/zoom-backfill.mjs
 * (plain Node) passes in pg.
 */
export type ZoomArchiveDeps = {
  /** Return true to stop early (time or space limit); the next run carries on */
  stop?: () => boolean
  get: (path: string, query?: Record<string, string | number | undefined>) => Promise<any>
  query: (sql: string, ...params: unknown[]) => Promise<any>
  log?: (message: string) => void
}

type Row = { kind: string; zoomId: string; parentId?: string | null; happenedAt?: string | null; data: unknown }

const DAY = 86_400_000
/** Zoom refuses call history and SMS older than 6 months */
const SIX_MONTHS = 178
/** Recordings are kept longer than history */
const RECORDING_DAYS = 730
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Zoom allows one month per query */
function windows(days: number) {
  const out: { from: string; to: string }[] = []
  for (let end = Date.now(), start = end - days * DAY; end > start; end -= 30 * DAY) {
    out.push({ from: ymd(Math.max(start, end - 30 * DAY)), to: ymd(end) })
  }
  return out
}

async function pool<T>(items: T[], limit: number, stop: () => boolean, fn: (item: T) => Promise<void>) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && !stop()) await fn(items[next++])
    }),
  )
}

export async function archiveZoom({ get, query, log = () => {}, stop = () => false }: ZoomArchiveDeps, { days = 3, recordings: withRecordings = false } = {}) {
  const counts: Record<string, number> = {}
  const failures: Record<string, number> = {}
  const fail = (what: string, err: unknown) => {
    failures[what] = (failures[what] ?? 0) + 1
    if (failures[what] <= 3) log(`  ${what} failed: ${err instanceof Error ? err.message : String(err)}`)
  }

  async function list(path: string, key: string, q: Record<string, string | number | undefined> = {}) {
    const out: any[] = []
    let next: string | undefined
    const page_size = path.includes('/sms/') || path.startsWith('/phone/users') || path === '/phone/numbers' ? 100 : 300
    do {
      const page = await get(path, { page_size, ...q, next_page_token: next })
      out.push(...(page[key] ?? []))
      next = page.next_page_token || undefined
    } while (next)
    return out
  }

  async function save(rows: Row[]) {
    // One row per id: Postgres rejects an upsert that touches the same row twice
    const unique = [...new Map(rows.map((r) => [`${r.kind}|${r.zoomId}`, r])).values()]
    for (let i = 0; i < unique.length; i += 500) {
      const chunk = unique.slice(i, i + 500)
      // jsonb cannot store the NUL character
      const json = JSON.stringify(chunk, (_, v) => (typeof v === 'string' ? v.replaceAll('\u0000', '') : v))
      await query(
        `INSERT INTO "ZoomRecord" ("kind", "zoomId", "parentId", "happenedAt", "data", "fetchedAt")
         SELECT r."kind", r."zoomId", r."parentId", (r."happenedAt" AT TIME ZONE 'UTC'), r."data", (now() AT TIME ZONE 'UTC')
         FROM jsonb_to_recordset($1::jsonb) AS r("kind" text, "zoomId" text, "parentId" text, "happenedAt" timestamptz, "data" jsonb)
         ON CONFLICT ("kind", "zoomId") DO UPDATE SET "parentId" = EXCLUDED."parentId", "happenedAt" = EXCLUDED."happenedAt",
           "data" = EXCLUDED."data", "fetchedAt" = EXCLUDED."fetchedAt"`,
        json,
      )
      for (const r of chunk) counts[r.kind] = (counts[r.kind] ?? 0) + 1
    }
  }

  /** Ids not stored yet, so an interrupted run carries on where it stopped */
  async function missing(kind: string, ids: string[]) {
    const have = await query(`SELECT "zoomId" FROM "ZoomRecord" WHERE "kind" = $1`, kind)
    const set = new Set(have.map((r: { zoomId: string }) => r.zoomId))
    return ids.filter((id) => !set.has(id))
  }

  // Account: users, phone users, numbers
  for (const [kind, path, key, q] of [
    ['user', '/users', 'users', { status: 'active' }],
    ['user', '/users', 'users', { status: 'inactive' }],
    ['phone_user', '/phone/users', 'users', {}],
    ['number', '/phone/numbers', 'phone_numbers', {}],
  ] as const) {
    try {
      await save((await list(path, key, q)).map((x) => ({ kind, zoomId: String(x.id), data: x })))
    } catch (err) {
      fail(kind, err)
    }
  }
  log('users and numbers done')

  // Call history
  const callIds: string[] = []
  for (const w of windows(Math.min(days, SIX_MONTHS))) {
    try {
      const calls = await list('/phone/call_history', 'call_logs', w)
      calls.forEach((c) => callIds.push(String(c.id)))
      await save(calls.map((c) => ({ kind: 'call', zoomId: String(c.id), parentId: c.call_id ? String(c.call_id) : null, happenedAt: c.start_time, data: c })))
      log(`calls ${w.from} to ${w.to}: ${calls.length}`)
    } catch (err) {
      fail('call', err)
    }
  }

  // Recording details, transcripts and call routing are large and only copied on request
  if (withRecordings) {
    // Recording details
    const recordings: { id: string; at: string }[] = []
    for (const w of windows(days >= SIX_MONTHS ? RECORDING_DAYS : days)) {
      try {
        const recs = await list('/phone/recordings', 'recordings', w)
        recs.forEach((r) => recordings.push({ id: String(r.id), at: r.date_time }))
        await save(recs.map((r) => ({ kind: 'recording', zoomId: String(r.id), parentId: r.call_history_id || r.call_id || null, happenedAt: r.date_time, data: r })))
        if (recs.length) log(`recordings ${w.from} to ${w.to}: ${recs.length}`)
      } catch (err) {
        fail('recording', err)
      }
    }

    // Transcripts, one request per recording
    const at = new Map(recordings.map((r) => [r.id, r.at]))
    const wanted = await missing('transcript', [...at.keys()])
    log(`transcripts to fetch: ${wanted.length}`)
    let done = 0
    await pool(wanted, 4, stop, async (id) => {
      try {
        const data = await get(`/phone/recording_transcript/download/${encodeURIComponent(id)}`)
        await save([{ kind: 'transcript', zoomId: id, parentId: id, happenedAt: at.get(id), data }])
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        // Zoom has none for short or silent calls; remember that unless it may still be processing
        if (/unable to transcribe|not exist|not found/i.test(message) && Date.now() - Date.parse(at.get(id)!) > 2 * DAY) {
          await save([{ kind: 'transcript', zoomId: id, parentId: id, happenedAt: at.get(id), data: { unavailable: message } }])
        } else fail('transcript', err)
      }
      if (++done % 200 === 0) log(`transcripts: ${done}/${wanted.length}`)
    })

    // Call routing path (menus, transfers), one request per call
    const paths = await missing('call_path', [...new Set(callIds)])
    log(`call paths to fetch: ${paths.length}`)
    done = 0
    await pool(paths, 4, stop, async (id) => {
      try {
        const data = await get(`/phone/call_history/${encodeURIComponent(id)}`)
        await save([{ kind: 'call_path', zoomId: id, parentId: id, happenedAt: data.start_time, data }])
      } catch (err) {
        fail('call_path', err)
      }
      if (++done % 500 === 0) log(`call paths: ${done}/${paths.length}`)
    })
  }

  // SMS, one month at a time (newest first) so messages are saved as it goes
  const sessionRow = (id: string, data: any): Row => ({ kind: 'sms_session', zoomId: id, happenedAt: data.last_access_time, data })
  // A conversation row is written only once its messages are in, with how far
  // back they were read, so a restart skips it until someone texts again
  const stored = await query(
    `SELECT "zoomId", "data"->>'last_access_time' AS "last", "data"->>'_readFrom' AS "readFrom" FROM "ZoomRecord" WHERE "kind" = 'sms_session'`,
  )
  const readBefore = new Map<string, { last: string; readFrom: string | null }>(stored.map((r: any) => [r.zoomId, r]))
  for (const w of windows(Math.min(days, SIX_MONTHS))) {
    let listed = 0
    let read = 0
    let reported = 0
    // Only conversations the person texted in: unanswered bulk texts would fill the database
    for (const filter_type of ['received_message_time']) {
      // A month can hold over 100,000 conversations, so each page is read before the next is listed
      let next: string | undefined
      try {
        do {
          if (stop()) break
          const page = await get('/phone/sms/sessions', { page_size: 100, session_type: 'all', filter_type, ...w, next_page_token: next })
          next = page.next_page_token || undefined
          const sessions: any[] = page.sms_sessions ?? []
          listed += sessions.length
          const todo = sessions.filter((c) => {
            const before = readBefore.get(c.session_id)
            return !(before?.readFrom && before.last === String(c.last_access_time) && before.readFrom <= w.from)
          })
          const finished: Row[] = []
          const found: Row[] = []
          await pool(todo, 10, stop, async (c) => {
            const id = c.session_id
            try {
              const messages = await list(`/phone/sms/sessions/${encodeURIComponent(id)}`, 'sms_histories', w)
              found.push(...messages.map((m) => ({ kind: 'sms_message', zoomId: String(m.message_id), parentId: id, happenedAt: m.date_time, data: m })))
              const before = readBefore.get(id)?.readFrom
              const readFrom = before && before < w.from ? before : w.from
              finished.push(sessionRow(id, { ...c, _readFrom: readFrom }))
              readBefore.set(id, { last: String(c.last_access_time), readFrom })
            } catch (err) {
              fail('sms_message', err)
            }
          })
          // Messages first: a conversation is marked as read only once they are stored
          await save(found)
          await save(finished)
          read += finished.length
          if (listed - reported >= 2000) {
            reported = listed
            log(`sms ${w.from} to ${w.to}: ${listed} listed, ${read} read, back to ${sessions.at(-1)?.last_access_time}`)
          }
        } while (next)
      } catch (err) {
        fail('sms_session', err)
      }
    }
    log(`sms ${w.from} to ${w.to} done: ${listed} listed, ${read} read`)
    if (stop()) break
  }

  return { saved: counts, failures, stoppedEarly: stop() }
}
