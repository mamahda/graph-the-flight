import L from 'leaflet'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { CircleMarker, MapContainer, Marker, Pane, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { useNavigate } from 'react-router-dom'
import { num, place } from '../lib/format'
import { useNetwork } from '../lib/state'
import type { NetAirport, NetEdge } from '../lib/types'

// Leaflet 1.9: timer transisi zoom tetap jalan setelah map.remove() dan mengakses pane yang sudah
// dihapus (_leaflet_pos). Abaikan bila peta sudah dilepas.
type MapProto = { _onZoomTransitionEnd: (...a: unknown[]) => unknown; _mapPane?: HTMLElement }
const proto = L.Map.prototype as unknown as MapProto
const origZoomEnd = proto._onZoomTransitionEnd
proto._onZoomTransitionEnd = function (this: MapProto, ...a: unknown[]) {
  if (!this._mapPane) return
  return origZoomEnd.apply(this, a)
}

export type RouteKind = 'main' | 'alt' | 'before' | 'after' | 'focus'
export interface MapRoute { ids: number[]; kind: RouteKind; key?: string }

interface Props {
  height?: 'small' | 'normal' | 'tall' | number
  /** Batasi bandara yang tampil (mis. peta ego). Default: semua. */
  airportIds?: number[]
  /** Garis FLIES_TO tipis. 'all' | daftar edge | none. */
  edges?: 'all' | NetEdge[] | 'none'
  routes?: MapRoute[]
  closed?: number[]
  isolated?: number[]
  marked?: number[]
  /** Ukuran titik sebanding nilai 0..1 (mis. skor betweenness). */
  sizeBy?: Map<number, number>
  hoverId?: number | null
  onHover?: (id: number | null) => void
  /** Bandara yang harus masuk bingkai peta. */
  fit?: number[]
  focusId?: number | null
  /** Tampilkan label permanen di semua titik rute. Matikan saat menggambar puluhan rute sekaligus. */
  labelRouteNodes?: boolean
  legend?: RouteKind[] | 'status'
  label?: string
}

const PRIMARY = '#2b5a7c'
const SECOND = '#5a8cb1'
const NET = '#8fb6d4'
const NEG = '#b3261e'
const GREY = '#7f93a3'

// Basemap pucat. CARTO Positron kini butuh API key; set VITE_TILE_URL (+ VITE_TILE_ATTRIBUTION)
// untuk memakainya. Default: Esri World Light Gray Canvas (tanpa key) dengan label redup.
const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
const TILES: { url: string; attribution?: string; opacity?: number }[] = import.meta.env.VITE_TILE_URL
  ? [{ url: import.meta.env.VITE_TILE_URL, attribution: import.meta.env.VITE_TILE_ATTRIBUTION || OSM + ' &copy; <a href="https://carto.com/attributions">CARTO</a>' }]
  : [
      { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', attribution: 'Tiles &copy; Esri, HERE, Garmin, ' + OSM, opacity: 1 },
    ]

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Titik-titik garis great-circle antara dua koordinat. */
function greatCircle(a: [number, number], b: [number, number], n = 16): [number, number][] {
  const toRad = Math.PI / 180
  const [lat1, lon1] = [a[0] * toRad, a[1] * toRad]
  const [lat2, lon2] = [b[0] * toRad, b[1] * toRad]
  const d = 2 * Math.asin(Math.sqrt(Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2))
  if (d === 0) return [a, b]
  const pts: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const f = i / n
    const A = Math.sin((1 - f) * d) / Math.sin(d)
    const B = Math.sin(f * d) / Math.sin(d)
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2)
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2)
    const z = A * Math.sin(lat1) + B * Math.sin(lat2)
    pts.push([Math.atan2(z, Math.sqrt(x * x + y * y)) / toRad, Math.atan2(y, x) / toRad])
  }
  return pts
}

function FitBounds({ points, focus }: { points: [number, number][]; focus: [number, number] | null }) {
  const map = useMap()
  const key = JSON.stringify(points) + JSON.stringify(focus)
  const last = useRef('')
  useEffect(() => {
    if (key === last.current) return
    last.current = key
    const animate = !reduced()
    if (focus) {
      map.flyTo(focus, Math.max(map.getZoom(), 6), { animate, duration: 0.3 })
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points).pad(0.12), { animate, duration: 0.3, maxZoom: 7 })
    } else if (points.length === 1) {
      map.setView(points[0], 6, { animate })
    }
  }, [key, map, points, focus])
  // Hentikan animasi sebelum MapContainer menghapus peta (cleanup layout effect berjalan lebih dulu),
  // supaya frame flyTo yang tersisa tidak mengakses pane yang sudah hilang.
  useLayoutEffect(() => () => {
    try { map.stop() } catch { /* peta sudah dilepas */ }
  }, [map])
  return null
}

// Leaflet bisa menjadwalkan redraw kanvas (mis. karena perubahan gaya hover) yang baru berjalan
// setelah peta dilepas saat pindah halaman; tanpa konteks kanvas, _redraw melempar error.
const canvasProto = L.Canvas.prototype as unknown as { _redraw: () => void; _ctx?: CanvasRenderingContext2D; _map?: L.Map }
const origRedraw = canvasProto._redraw
canvasProto._redraw = function (this: typeof canvasProto) {
  if (!this._map || !this._ctx) return
  origRedraw.call(this)
}

const closedIcon = L.divIcon({
  className: '',
  html: '<div style="width:18px;height:18px;border-radius:50%;border:2px solid #b3261e;background:#fff;display:flex;align-items:center;justify-content:center;color:#b3261e;font-weight:700;font-size:13px;line-height:1;font-family:IBM Plex Sans,sans-serif">×</div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

export function MapView({ height = 'normal', airportIds, edges = 'all', routes = [], closed = [], isolated = [], marked = [], sizeBy, hoverId, onHover, fit, focusId, labelRouteNodes = true, legend, label = 'Peta jaringan penerbangan' }: Props) {
  const { net, byId, error: netError, reload: reloadNet } = useNetwork()
  const navigate = useNavigate()
  const h = typeof height === 'number' ? height : undefined
  const cls = 'map' + (height === 'small' ? ' small' : height === 'tall' ? ' tall' : '')

  const airports: NetAirport[] = useMemo(() => {
    if (!net) return []
    if (!airportIds) return net.airports
    const s = new Set(airportIds)
    return net.airports.filter((a) => s.has(a.airportId))
  }, [net, airportIds])

  const pos = (id: number): [number, number] | null => {
    const a = byId.get(id)
    return a ? [a.lat, a.lon] : null
  }

  const edgeLines = useMemo(() => {
    if (!net || edges === 'none') return []
    const list = edges === 'all' ? net.edges : edges
    const seen = new Set<string>()
    const out: [number, number][][] = []
    for (const e of list) {
      const k = e.source < e.target ? `${e.source}-${e.target}` : `${e.target}-${e.source}`
      if (seen.has(k)) continue
      seen.add(k)
      const a = byId.get(e.source), b = byId.get(e.target)
      if (a && b) out.push(greatCircle([a.lat, a.lon], [b.lat, b.lon]))
    }
    return out
  }, [net, edges, byId])

  const routeLines = routes.map((r) => {
    const segs: [number, number][][] = []
    for (let i = 0; i < r.ids.length - 1; i++) {
      const a = pos(r.ids[i]), b = pos(r.ids[i + 1])
      if (a && b) segs.push(greatCircle(a, b))
    }
    return { ...r, segs }
  })

  const routeIds = new Set(routes.flatMap((r) => r.ids))
  const labelIds = new Set([...(labelRouteNodes ? routeIds : []), ...closed, ...marked, ...(hoverId ? [hoverId] : [])])

  const fitPoints = useMemo(() => {
    const ids = fit ?? (routes.length ? [...routeIds] : closed.length ? closed : [])
    return ids.map((id) => pos(id)).filter(Boolean) as [number, number][]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(fit), JSON.stringify(routes.map((r) => r.ids)), JSON.stringify(closed), byId])
  const focus = focusId ? pos(focusId) : null

  const maxDeg = Math.max(1, ...airports.map((a) => a.outDegree + a.inDegree))
  const radius = (a: NetAirport) => {
    if (sizeBy) return 3 + 9 * (sizeBy.get(a.airportId) ?? 0)
    return 3 + 3 * Math.sqrt((a.outDegree + a.inDegree) / maxDeg)
  }

  const style: Record<RouteKind, L.PathOptions> = {
    main: { color: PRIMARY, weight: 3, opacity: 1 },
    after: { color: PRIMARY, weight: 3, opacity: 1 },
    focus: { color: PRIMARY, weight: 3, opacity: 1 },
    alt: { color: '#7f93a3', weight: 2, opacity: 0.95 },
    before: { color: GREY, weight: 2, opacity: 0.9, dashArray: '6 6' },
  }

  if (!net) {
    return (
      <div className={cls} style={{ height: h }} aria-busy={!netError} aria-label={label}>
        {netError && (
          <div className="error-box" role="alert">
            <p>Peta tidak bisa dimuat. {netError.code === 'DB_UNAVAILABLE' ? 'Server data sedang tidak tersedia' : netError.message}.</p>
            <button className="link-btn" onClick={reloadNet}>Coba lagi</button>
          </div>
        )}
      </div>
    )
  }

  const legendItems = legend === 'status'
    ? (['before', 'after'] as RouteKind[])
    : legend ?? []

  return (
    <div className={cls} style={{ height: h }} role="region" aria-label={label}>
      <MapContainer center={[5, 112]} zoom={4} minZoom={3} maxZoom={10} preferCanvas style={{ height: '100%', width: '100%' }} attributionControl>
        {TILES.map((t) => <TileLayer key={t.url} url={t.url} attribution={t.attribution} subdomains="abcd" opacity={t.opacity ?? 1} />)}
        <FitBounds points={fitPoints} focus={focus} />
        <Pane name="net" style={{ zIndex: 410 }}>
          {edgeLines.length > 0 && <Polyline positions={edgeLines} pathOptions={{ color: NET, weight: 1.1, opacity: 0.6, interactive: false }} />}
        </Pane>
        <Pane name="routes" style={{ zIndex: 420 }}>
          {routeLines.filter((r) => r.kind === 'alt').map((r, i) => <Polyline key={'a' + i + (r.key ?? '')} positions={r.segs} pathOptions={style.alt} interactive={false} />)}
          {routeLines.filter((r) => r.kind === 'before').map((r, i) => <Polyline key={'b' + i + (r.key ?? '')} positions={r.segs} pathOptions={style.before} interactive={false} />)}
          {routeLines.filter((r) => r.kind !== 'alt' && r.kind !== 'before').map((r, i) => <Polyline key={'m' + i + (r.key ?? '')} positions={r.segs} pathOptions={style[r.kind]} interactive={false} />)}
        </Pane>
        <Pane name="pts" style={{ zIndex: 430 }}>
          {airports.map((a) => {
            const isClosed = closed.includes(a.airportId)
            if (isClosed) return null
            const iso = isolated.includes(a.airportId)
            const onRoute = routeIds.has(a.airportId)
            const hovered = hoverId === a.airportId
            return (
              <CircleMarker
                key={a.airportId}
                center={[a.lat, a.lon]}
                radius={hovered ? radius(a) + 2 : radius(a)}
                pathOptions={
                  iso
                    ? { color: GREY, weight: 1.5, fillOpacity: 0, opacity: 1 }
                    : { color: onRoute || hovered ? PRIMARY : '#fff', weight: onRoute || hovered ? 2 : 0.8, fillColor: onRoute || hovered ? PRIMARY : SECOND, fillOpacity: onRoute || hovered ? 1 : 0.85 }
                }
                eventHandlers={{ mouseover: () => onHover?.(a.airportId), mouseout: () => onHover?.(null) }}
              >
                {labelIds.has(a.airportId) ? (
                  <Tooltip permanent direction="right" offset={[6, 0]} className="map-label">{a.code}</Tooltip>
                ) : (
                  <Tooltip direction="top" offset={[0, -4]}><span className="mono">{a.code}</span> · {a.name}</Tooltip>
                )}
                <AirportPopup a={a} onNavigate={navigate} />
              </CircleMarker>
            )
          })}
        </Pane>
        {closed.map((id) => {
          const a = byId.get(id)
          if (!a) return null
          return (
            <Marker key={'c' + id} position={[a.lat, a.lon]} icon={closedIcon} zIndexOffset={1000}>
              <Tooltip permanent direction="right" offset={[10, 0]} className="map-label"><span style={{ color: NEG }}>{a.code}</span></Tooltip>
              <AirportPopup a={a} onNavigate={navigate} />
            </Marker>
          )
        })}
      </MapContainer>
      {(legendItems.length > 0 || closed.length > 0 || isolated.length > 0) && (
        <div className="map-legend" aria-hidden>
          {legendItems.includes('main') && <span><i /> Rute terpilih</span>}
          {legendItems.includes('alt') && <span><i className="alt" /> Alternatif</span>}
          {legendItems.includes('before') && <span><i className="dashed" /> Rute sebelum</span>}
          {legendItems.includes('after') && <span><i /> Rute sesudah</span>}
          {closed.length > 0 && <span><i className="x" /> Bandara ditutup</span>}
          {isolated.length > 0 && <span><i className="x" style={{ borderColor: GREY }} /> Terisolasi</span>}
        </div>
      )}
    </div>
  )
}

function AirportPopup({ a, onNavigate }: { a: NetAirport; onNavigate: (to: string) => void }) {
  const go = (to: string) => onNavigate(to)
  const withParam = (path: string, key: string, val: number) => {
    const cur = new URLSearchParams(window.location.search)
    const onPage = window.location.pathname === path
    const p = onPage ? cur : new URLSearchParams()
    if (key === 'closed') {
      const list = (p.get('closed') || '').split(',').filter(Boolean)
      if (!list.includes(String(val)) && list.length < 5) list.push(String(val))
      p.set('closed', list.join(','))
    } else p.set(key, String(val))
    return `${path}?${p.toString()}`
  }
  // Popup di dalam <Pane name="pts"> ikut masuk pane itu, di bawah kanvas titik bandara, sehingga
  // kanvas menutupi dan menangkap klik tombolnya. Paksa ke popupPane bawaan Leaflet (z-index 700).
  return (
    <Popup pane="popupPane">
      <div className="popup">
        <h3><span className="mono">{a.code}</span> · {a.name}</h3>
        <div className="muted small">{place(a.city, a.country)}</div>
        <div className="small" style={{ marginTop: 4 }}>{num(a.outDegree)} koneksi keluar · {num(a.inDegree)} masuk</div>
        <div className="acts">
          <button className="mini-btn" onClick={() => go(withParam(window.location.pathname === '/app/simulasi' ? '/app/simulasi' : '/app/rute', 'from', a.airportId))}>Jadikan asal</button>
          <button className="mini-btn" onClick={() => go(withParam(window.location.pathname === '/app/simulasi' ? '/app/simulasi' : '/app/rute', 'to', a.airportId))}>Jadikan tujuan</button>
          <button className="mini-btn" onClick={() => go(withParam('/app/simulasi', 'closed', a.airportId))}>Tutup</button>
          <button className="mini-btn" onClick={() => go(`/app/bandara/${a.airportId}`)}>Detail</button>
        </div>
      </div>
    </Popup>
  )
}
