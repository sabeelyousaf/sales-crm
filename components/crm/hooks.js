'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api, apiCall } from '@/lib/api-client'
import { useAppSelector } from '@/lib/store'

/** Paginated list loader. `query` values of '' / 'all' are ignored by the API client. */
export function useList(path, query = {}) {
  const [state, setState] = useState({ items: [], total: 0, loading: true, error: null })
  const key = JSON.stringify(query)
  const seq = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++seq.current
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const { data, meta } = await apiCall(path, { query: JSON.parse(key) })
      if (mine === seq.current) setState({ items: data, total: Number(meta?.total ?? data.length), loading: false, error: null })
    } catch (err) {
      if (mine === seq.current) setState((s) => ({ ...s, loading: false, error: err.message || 'Failed to load' }))
    }
  }, [path, key])

  useEffect(() => {
    reload()
  }, [reload])

  return { ...state, reload }
}

/** Single-record loader. */
export function useRecord(path) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const reload = useCallback(async () => {
    try {
      setState({ data: await api(path), loading: false, error: null })
    } catch (err) {
      setState({ data: null, loading: false, error: err.message || 'Failed to load' })
    }
  }, [path])
  useEffect(() => {
    reload()
  }, [reload])
  return { ...state, reload }
}

let usersCache = null

/** Active users the current user may assign records to (cached for the session). */
export function useAssignableUsers() {
  const [users, setUsers] = useState(usersCache?.list ?? [])
  const me = useAppSelector((s) => s.auth.user)
  useEffect(() => {
    if (!me) return
    if (usersCache?.forUser === me.id) return setUsers(usersCache.list)
    api('/api/users', { query: { status: 'active', pageSize: 200 } })
      .then((list) => {
        usersCache = { forUser: me.id, list }
        setUsers(list)
      })
      .catch(() => {})
  }, [me])
  return users
}

export function invalidateUsersCache() {
  usersCache = null
}

export function useCurrentUser() {
  return useAppSelector((s) => s.auth.user)
}
