export interface AirportBrief {
  airportId: number
  code: string
  iata?: string
  icao?: string
  name: string
  city: string | null
  country: string | null
  lat: number
  lon: number
}

export interface NetAirport extends AirportBrief {
  outDegree: number
  inDegree: number
}

export interface NetEdge {
  source: number
  target: number
  distanceKm: number
  airlineCount: number
}

export interface Network {
  airports: NetAirport[]
  edges: NetEdge[]
}

export interface Airline {
  airlineId: number
  code: string
  name: string
}

export interface Segment {
  from: string
  to: string
  fromId: number
  toId: number
  distanceKm: number | null
  airlineCount: number
  airlines: Airline[]
}

export interface Route {
  airports: AirportBrief[]
  segments: Segment[]
  transit: number
  totalKm: number
  rank?: number
}

export interface RoutesResult {
  status: 'OK' | 'NO_PATH'
  query: { from: number; to: number; by: 'hops' | 'distance'; k?: number; maxTransit?: number; exclude: number[] }
  origin: AirportBrief
  destination: AirportBrief
  routes: Route[]
  found: number
  /** Hanya pada mode maxTransit */
  truncated?: boolean
  byTransit?: { transit: number; count: number }[]
  fewestTransit?: number | null
  message: string | null
}

export interface TransitHub {
  airportId: number
  code: string
  name: string
  city: string | null
  onward: number
}

export interface CriticalItem extends AirportBrief {
  rank: number
  score: number
  normalized: number
  outDegree: number
  inDegree: number
}

export interface CriticalResult {
  computedAt: string
  total: number
  items: CriticalItem[]
}

export interface ComponentsStat {
  components: number
  largest: number
  largestPct: number | null
  airports: number
}

export type RouteStatus = 'UNAFFECTED' | 'REROUTED' | 'NO_PATH' | 'NO_PATH_BEFORE' | 'ORIGIN_CLOSED' | 'DESTINATION_CLOSED'

export interface RouteCompare {
  origin: AirportBrief
  destination: AirportBrief
  before: Route | null
  after: Route | null
  delta: { transit: number; km: number } | null
  status: RouteStatus
  message: string
}

export interface SimulationResult {
  closed: AirportBrief[]
  reachability: { R0: number; R1: number; lostPairs: number; lossPct: number | null }
  components: { before: ComponentsStat; after: ComponentsStat }
  isolated: AirportBrief[]
  route: RouteCompare | null
  computedAt: string
}

export interface ImpactItem extends AirportBrief {
  R0: number
  R1: number
  lossPct: number | null
  isolated: number
  componentsAfter: number
  betweenness: number | null
  betweennessRank: number | null
  rank: number
}

export interface ImpactResult {
  computedAt: string | null
  items: ImpactItem[]
}

export interface SingleAirlineRoute {
  fromId: number
  fromCode: string
  fromCity: string | null
  toId: number
  toCode: string
  toCity: string | null
  airlineId: number
  airlineCode: string
  airline: string
  distanceKm: number
  country: string | null
}

export interface SingleAirlineResult {
  total: number
  directTotal: number
  pct: number | null
  page: number
  size: number
  items: SingleAirlineRoute[]
  airlines: (Airline & { routes: number })[]
}

export interface Scenario {
  scenarioId: string
  name: string
  severity: 'rendah' | 'sedang' | 'tinggi'
  description: string | null
  lossPct: number | null
  createdAt: string
  fromId: number | null
  toId: number | null
  closed: { airportId: number; code: string }[]
}

export interface AirportDetail {
  airport: AirportBrief & { altitude: number; timezone: string; outDegree: number; inDegree: number }
  betweennessRank: number | null
  outgoing: (AirportBrief & { distanceKm: number; airlineCount: number })[]
  incoming: AirportBrief[]
  airlines: (Airline & { active: boolean; routes: number })[]
  impact: Omit<ImpactItem, 'rank' | 'betweenness' | 'betweennessRank'> | null
}

export interface Summary {
  airports: number
  connections: number
  airlines: number
  components: number | null
  singleAirline: number
  critical: CriticalResult
  gds: boolean
  fragileRoutes: (Route & { airline: Partial<Airline> })[]
  scenarios: Scenario[]
}

export interface Stats {
  labels: { label: string; count: number }[]
  relationships: { type: string; count: number }[]
  propertyKeys: string[]
  totalNodes: number
  totalRelationships: number
}

export interface Health {
  status: 'ok' | 'down'
  neo4j: boolean
  gds: string | null
  error?: { code: string; message: string }
}
