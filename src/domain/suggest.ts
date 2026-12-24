import { isNear } from './recommend'
import { DEFAULT_LINES, sameStation, stationKey } from './stations'
import type { Mode, Trip } from './types'

/**
 * 노선·승차역을 기준으로 한 역/운행 구간 추천.
 * 추천은 제안일 뿐이다 — 화면에서 누르기 전에는 기록에 저장되지 않으며, 좌석 상태·혼잡도 같은 관측값은 다루지 않는다.
 * 표기가 달라도 같은 역('고래언덕'/'고래언덕역')은 한 항목으로 묶어 이름을 일관되게 보여 준다.
 */
export type SuggestionSource = 'frequent' | 'history'

export interface PlaceSuggestion {
  value: string
  source: SuggestionSource
  /** 과거 기록에서 쓴 횟수 */
  count: number
}

interface Tally {
  display: Map<string, number>
  count: number
  last: number
  /** 비교할 시간대에 쓴 횟수 */
  near: number
}

const rides = (trips: Trip[]) => trips.filter((t) => t.kind === 'ride')
/** 추천 근거. 관찰(nearTime 지정)에서는 지난 관찰 기록도 함께 본다 */
const basis = (trips: Trip[], nearTime?: string) => (nearTime ? trips.filter((t) => t.kind === 'ride' || t.kind === 'observed') : rides(trips))

/** 이름별(같은 역은 한 항목) 횟수. 표시 이름은 가장 많이 쓴 표기 */
function tally(items: Array<{ name: string | null | undefined; at: number; near?: boolean }>): Map<string, Tally> {
  const m = new Map<string, Tally>()
  for (const { name, at, near } of items) {
    const v = name?.trim()
    if (!v) continue
    const k = stationKey(v)
    const t = m.get(k) ?? { display: new Map(), count: 0, last: 0, near: 0 }
    t.display.set(v, (t.display.get(v) ?? 0) + 1)
    t.count++
    t.last = Math.max(t.last, at)
    if (near) t.near++
    m.set(k, t)
  }
  return m
}
const bestDisplay = (t: Tally): string =>
  [...t.display.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0]
const byCount = (a: Tally, b: Tally) => b.near - a.near || b.count - a.count || b.last - a.last

function addUnique(out: PlaceSuggestion[], seen: Set<string>, value: string, source: SuggestionSource, count: number, limit: number) {
  const k = stationKey(value)
  if (!k || seen.has(k) || out.length >= limit) return
  seen.add(k)
  out.push({ value, source, count })
}

export interface StationOpts {
  mode?: Mode
  line: string | null
  role: 'board' | 'alight'
  /** 하차역 추천 때, 이 승차역에서 자주 내린 역을 앞에 둔다 */
  boardPlace?: string | null
  /** 추천에서 뺄 역 (예: 하차역 추천에서 이미 고른 승차역) */
  exclude?: string | null
  /** 'HH:mm' 을 주면 그 시간대에 쓴 역을 앞에 둔다 (관찰) */
  nearTime?: string
  limit?: number
}

/**
 * 승차역·하차역 추천.
 *  하차역: (선택한 승차역에서 자주 내린 역) → 그 노선 기록에서 자주 쓴 역
 *  승차역: 그 노선 기록에서 자주 쓴 역
 * 기록이 없으면 추천도 없다.
 */
export function suggestStations(trips: Trip[], o: StationOpts): PlaceSuggestion[] {
  const limit = o.limit ?? 8
  const mode = o.mode ?? 'subway'
  const pool = basis(trips, o.nearTime).filter((t) => t.mode === mode && (!o.line || t.line === o.line))
  const pickOf = (t: Trip) => (o.role === 'board' ? t.boardPlace : t.alightPlace)
  const all = tally(pool.map((t) => ({ name: pickOf(t), at: t.createdAt, near: isNear(t, o.nearTime) })))
  const out: PlaceSuggestion[] = []
  const seen = new Set<string>()
  if (o.exclude) seen.add(stationKey(o.exclude))

  if (o.role === 'alight' && o.boardPlace) {
    const sub = tally(pool.filter((t) => sameStation(t.boardPlace, o.boardPlace)).map((t) => ({ name: t.alightPlace, at: t.createdAt })))
    for (const t of [...sub.values()].sort(byCount).slice(0, 3)) addUnique(out, seen, bestDisplay(t), 'frequent', t.count, limit)
  }
  for (const t of [...all.values()].sort(byCount)) addUnique(out, seen, bestDisplay(t), 'history', t.count, limit)
  return out
}

export interface EndOpts {
  line: string | null
  role: 'origin' | 'destination'
  /** 선택한 승차역과 함께 쓴 값을 앞에 둔다 */
  boardPlace?: string | null
  nearTime?: string
  limit?: number
}

/** 열차 운행 출발지·종착역 추천: (승차역과 함께 쓴) 기록의 값 → 기록의 다른 값. 출발지와 종착역은 서로 독립 */
export function suggestTrainEnds(trips: Trip[], o: EndOpts): PlaceSuggestion[] {
  const limit = o.limit ?? 10
  const pool = basis(trips, o.nearTime).filter((t) => t.mode === 'subway' && (!o.line || t.line === o.line))
  const pickOf = (t: Trip) => (o.role === 'origin' ? t.trainOrigin : t.trainDestination)
  const near = o.boardPlace ? pool.filter((t) => sameStation(t.boardPlace, o.boardPlace)) : []
  const nearTally = tally(near.map((t) => ({ name: pickOf(t), at: t.createdAt, near: isNear(t, o.nearTime) })))
  const all = tally(pool.map((t) => ({ name: pickOf(t), at: t.createdAt, near: isNear(t, o.nearTime) })))
  const out: PlaceSuggestion[] = []
  const seen = new Set<string>()
  for (const t of [...nearTally.values()].sort(byCount)) addUnique(out, seen, bestDisplay(t), 'frequent', t.count, limit)
  for (const t of [...all.values()].sort(byCount)) addUnique(out, seen, bestDisplay(t), 'history', t.count, limit)
  return out
}

export interface PairSuggestion {
  origin: string | null
  destination: string | null
  source: SuggestionSource
  count: number
}

/** 자주 쓴 운행 구간(출발지·종착역) 조합. 승차역과 함께 쓴 조합을 앞에 둔다 */
export function suggestTrainPairs(trips: Trip[], o: { line: string | null; boardPlace?: string | null; nearTime?: string; limit?: number }): PairSuggestion[] {
  const limit = o.limit ?? 4
  const pool = basis(trips, o.nearTime).filter((t) => t.mode === 'subway' && (!o.line || t.line === o.line) && (t.trainOrigin || t.trainDestination))
  const m = new Map<string, PairSuggestion & { near: boolean; sameTime: number }>()
  for (const t of pool) {
    const k = `${stationKey(t.trainOrigin)}>${stationKey(t.trainDestination)}`
    const near = !!o.boardPlace && sameStation(t.boardPlace, o.boardPlace)
    const sameTime = isNear(t, o.nearTime) ? 1 : 0
    const cur = m.get(k)
    if (cur) {
      cur.count++
      cur.sameTime += sameTime
      cur.near = cur.near || near
    } else m.set(k, { origin: t.trainOrigin, destination: t.trainDestination, source: 'history', count: 1, near, sameTime })
  }
  const hist = [...m.values()].sort((a, b) => Number(b.near) - Number(a.near) || b.sameTime - a.sameTime || b.count - a.count)
  return hist
    .slice(0, limit)
    .map((p) => ({ origin: p.origin, destination: p.destination, source: p.near ? ('frequent' as const) : ('history' as const), count: p.count }))
}

/** 중간 착석 역 추천: 그 노선 기록(좌석 변화 장소, 승·하차역)에서 자주 쓴 역 */
export function suggestSeatPlaces(
  trips: Trip[],
  events: Array<{ tripId: string; place: string | null }>,
  o: { line: string | null; mode?: Mode; limit?: number },
): PlaceSuggestion[] {
  const limit = o.limit ?? 10
  const mode = o.mode ?? 'subway'
  const pool = trips.filter((t) => t.mode === mode && (!o.line || t.line === o.line))
  const ids = new Set(pool.map((t) => t.id))
  const items: Array<{ name: string | null; at: number }> = []
  for (const e of events) if (ids.has(e.tripId)) items.push({ name: e.place, at: 0 })
  for (const t of pool) items.push({ name: t.boardPlace, at: t.createdAt }, { name: t.alightPlace, at: t.createdAt })
  const all = tally(items)
  const out: PlaceSuggestion[] = []
  const seen = new Set<string>()
  for (const t of [...all.values()].sort(byCount)) addUnique(out, seen, bestDisplay(t), 'history', t.count, limit)
  return out
}

function uniqueNames(list: Array<string | null | undefined>): string[] {
  const names = new Map<string, string>()
  for (const n of list) {
    const v = n?.trim()
    if (v && !names.has(stationKey(v))) names.set(stationKey(v), v)
  }
  return [...names.values()]
}

/** 입력 칸 검색(자동완성) 후보: 기록·좌석 변화에 나온 모든 역. 직접 입력한 이름을 이 표기로 맞추는 데도 쓴다 */
export function knownStations(trips: Trip[], events: Array<{ place: string | null }> = []): string[] {
  return uniqueNames([...trips.flatMap((t) => [t.boardPlace, t.alightPlace]), ...events.map((e) => e.place)])
}

export function knownTrainEnds(trips: Trip[]): string[] {
  return uniqueNames(trips.flatMap((t) => [t.trainOrigin, t.trainDestination]))
}

/** 노선 버튼에 둘 지하철 노선: 가장 많이 탄 노선, 모자라면 기본 노선. 버튼 자리가 자주 바뀌지 않게 이름순으로 놓는다 */
export function quickLines(trips: Trip[], n = 3): string[] {
  const used = [...tally(rides(trips).filter((t) => t.mode === 'subway').map((t) => ({ name: t.line, at: t.createdAt }))).values()]
    .sort(byCount)
    .map(bestDisplay)
  return [...new Set([...used, ...DEFAULT_LINES])].slice(0, n).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }))
}
