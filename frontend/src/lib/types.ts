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

export type TransitDestStatus = 'UNREACHABLE' | 'REROUTED' | 'DIRECT_AVAILABLE'

export interface TransitDestItem {
  destination: AirportBrief
  hasDirect: boolean
  status: TransitDestStatus
  normal: Route
  after: Route | null
  delta: { transit: number; km: number } | null
}

export interface TransitDestinationsResult {
  status: 'OK' | 'NO_TRANSIT_LINK' | 'NO_DESTINATIONS'
  origin: AirportBrief
  transit: AirportBrief
  summary: { total: number; unreachable: number; rerouted: number; directAvailable: number }
  items: TransitDestItem[]
  message: string | null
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

/* ---------- Q2: rekomendasi rute langsung baru ---------- */
export interface NewRouteItem {
  rank: number
  from: AirportBrief
  to: AirportBrief
  domestic: boolean
  commonHubs: number
  hubs: string[]
  directKm: number
  transitKm: number
  savingKm: number
  savingPct: number
}

export interface NewRoutesResult {
  query: { country: string | null; scope: 'all' | 'domestic' | 'international'; minKm: number; k: number }
  items: NewRouteItem[]
}

export interface PotentialRouteItem extends NewRouteItem {
  updatedAt: string | null
}

export interface PotentialRoutesResult {
  total: number
  items: PotentialRouteItem[]
}

export interface SavePotentialRoutesResult extends PotentialRoutesResult {
  saved: number
}

/* ---------- Q4: ketergantungan negara pada hub ---------- */
export interface DependencyAirport extends AirportBrief {
  destinations: number
  exclusive: number
  exclusiveCodes: string[]
}

export interface DependencyItem {
  region: string | null
  country: string
  airports: number
  intlDestinations: number
  hub: AirportBrief | null
  exclusive: number
  dependencyPct: number
  singleAirport: boolean
  centralityHub: AirportBrief | null
  centralityPct: number | null
  byAirport: DependencyAirport[]
}

export interface DependencyResult {
  region: { name: string | null; connections: number; top5: AirportBrief[]; top5Connections: number; top5Pct: number | null }
  items: DependencyItem[]
}

/* ---------- Q5: bandara pengganti ---------- */
export interface SubstituteItem extends AirportBrief {
  rank: number
  common: number
  targetDestinations: number
  candidateDestinations: number
  jaccard: number
  coverage: number
  km: number
}

export interface SubstituteResult {
  target: AirportBrief
  targetDestinations: number
  closed: AirportBrief[]
  scenario: { scenarioId: string; name: string } | null
  query: { maxKm: number | null; k: number }
  items: SubstituteItem[]
}

/* ---------- Q10: node Hub ---------- */
export interface HubItem extends AirportBrief {
  rank: number
  destinationCount: number
  betweenness: number | null
  destinations: (AirportBrief & { distanceKm: number })[]
}

export interface HubsResult {
  total: number
  serves: number
  items: HubItem[]
}

/* ---------- Q8: jenis pesawat ---------- */
export interface AircraftItem {
  rank: number
  code: string
  name: string | null
  routeRecords: number
  connections: number
  avgKm: number
  maxKm: number
  sharePct: number | null
}

export interface AircraftResult {
  query: { minKm: number; international: boolean; strategic: boolean; k: number }
  strategicAirports: AirportBrief[]
  totals: { records: number; withAircraft: number; connections: number }
  items: AircraftItem[]
}
