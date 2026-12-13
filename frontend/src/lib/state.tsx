import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError } from './api'
import type { NetAirport, Network } from './types'

/* ---------- cache hasil per sesi: pindah halaman tidak menghapus hasil ---------- */
type Entry = { data: unknown; at: string }
const cache = new Map<string, Entry>()
export const cacheGet = <T,>(key: string) => cache.get(key) as { data: T; at: string } | undefined
export const cacheSet = (key: string, data: unknown) => cache.set(key, { data, at: new Date().toISOString() })
export const cacheDrop = (prefix: string) => {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k)
}

export interface QueryState<T> {
  data: T | undefined
  error: ApiError | null
  loading: boolean
  at: string | null
  reload: () => void
}

/** Ambil data untuk `key` (null = belum dijalankan). Hasil disimpan di cache sesi. */
export function useQuery<T>(key: string | null, fn: () => Promise<T>): QueryState<T> {
  const hit = key ? cacheGet<T>(key) : undefined
  const [state, setState] = useState<{ key: string | null; data?: T; error: ApiError | null; loading: boolean; at: string | null }>(
    { key, data: hit?.data, error: null, loading: !!key && !hit, at: hit?.at ?? null },
  )
  const [nonce, setNonce] = useState(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    if (!key) {
      setState({ key, error: null, loading: false, at: null })
      return
    }
    const cached = cacheGet<T>(key)
    if (cached && nonce === 0) {
      setState({ key, data: cached.data, error: null, loading: false, at: cached.at })
      return
    }
    let alive = true
    setState((s) => ({ key, data: s.key === key ? s.data : undefined, error: null, loading: true, at: s.key === key ? s.at : null }))
    fnRef.current()
      .then((data) => {
        if (!alive) return
        cacheSet(key, data)
        setState({ key, data, error: null, loading: false, at: new Date().toISOString() })
      })
      .catch((e: unknown) => {
        if (!alive) return
        const err = e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN', String(e))
        setState((s) => ({ ...s, key, error: err, loading: false }))
      })
    return () => {
      alive = false
    }
  }, [key, nonce])

  const reload = useCallback(() => {
    if (key) cache.delete(key)
    setNonce((n) => n + 1)
  }, [key])

  const same = state.key === key
  return { data: same ? state.data : hit?.data, error: same ? state.error : null, loading: same ? state.loading : !!key && !hit, at: same ? state.at : hit?.at ?? null, reload }
}

/* ---------- jaringan untuk peta (dimuat sekali) ---------- */
interface NetCtx {
  net: Network | null
  byId: Map<number, NetAirport>
  error: ApiError | null
  reload: () => void
}
const NetworkContext = createContext<NetCtx>({ net: null, byId: new Map(), error: null, reload: () => {} })

export function NetworkProvider({ children }: { children: ReactNode }) {
  const q = useQuery<Network>('network', () => api<Network>('/network'))
  const byId = useMemo(() => new Map((q.data?.airports ?? []).map((a) => [a.airportId, a])), [q.data])
  return <NetworkContext.Provider value={{ net: q.data ?? null, byId, error: q.error, reload: q.reload }}>{children}</NetworkContext.Provider>
}
export const useNetwork = () => useContext(NetworkContext)

/* ---------- toast ---------- */
interface ToastMsg { text: string; link?: { to: string; label: string } }
const ToastContext = createContext<{ toast: ToastMsg | null; show: (t: ToastMsg) => void }>({ toast: null, show: () => {} })
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastMsg | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((t: ToastMsg) => {
    setToast(t)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), 4000)
  }, [])
  return <ToastContext.Provider value={{ toast, show }}>{children}</ToastContext.Provider>
}
export const useToast = () => useContext(ToastContext)
