/**
 * Async storage adapter for redux-persist. Uses localStorage in the browser only.
 * redux-persist expects getItem/setItem/removeItem to return Promises.
 */
const noop = {
  getItem: (_key: string) => Promise.resolve(null as string | null),
  setItem: (_key: string, _value: string) => Promise.resolve(undefined),
  removeItem: (_key: string) => Promise.resolve(undefined),
}

function getStorage(): typeof noop {
  if (typeof window === 'undefined') return noop
  try {
    const ls = window.localStorage
    if (!ls) return noop
    return {
      getItem: (key: string) => Promise.resolve(ls.getItem(key)),
      setItem: (key: string, value: string) => {
        ls.setItem(key, value)
        return Promise.resolve(undefined)
      },
      removeItem: (key: string) => {
        ls.removeItem(key)
        return Promise.resolve(undefined)
      },
    }
  } catch {
    return noop
  }
}

export default getStorage()
