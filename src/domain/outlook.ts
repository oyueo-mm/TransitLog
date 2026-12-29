import { tripDuration } from './seat'
import { ratio, type Ratio, type RideRow } from './stats'
import { sameStation, stationKey } from './stations'
import type { Mode, Side } from './types'

/**
 * '이 구간에서는 보통 어땠나' — 같은 구간의 지난 탑승을 요약한다.
 * 예측이 아니라 과거 기록의 집계이며, 모든 값에 표본 수를 함께 돌려준다. 화면에서 기록에 자동으로 채우지 않는다.
 */
export interface RouteQuery {
  mode: Mode
  line: string | null
  boardPlace: string | null
  alightPlace: string | null
}

export interface PositionOutlook {
  car: number
  door: number
  side: Side | null
  seat: Ratio
  /** 앉은 탑승에서 앉기까지 걸린 분의 중앙값. 바로 앉은 탑승은 0분, 시각을 모르는 탑승은 뺀다 */
  minutesToSeat: { median: number | null; n: number }
}

export interface SeatOutlook {
  rides: number
  /** 탈 때 바로 앉음 */
  immediate: Ratio
  /** 서서 탄 뒤 (끝까지 확인된 탑승 중) 도중에 앉음 */
  satLater: Ratio
  /** 서서 탄 뒤 앉기까지 걸린 분의 중앙값 */
  minutesToSeat: { median: number | null; n: number }
  /** 도중에 앉은 역 (많은 순) */
  seatPlaces: Array<{ place: string; count: number }>
  /** 자주, 일찍 앉은 승차 위치 순(seatedShare). 표본이 POSITION_MIN 이상인 위치만 */
  positions: PositionOutlook[]
  duration: { median: number | null; n: number }
}

/** 이보다 적은 구간·위치는 요약하지 않는다 */
export const OUTLOOK_MIN = 3
export const POSITION_MIN = 5

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const v = [...values].sort((a, b) => a - b)
  const mid = v.length >> 1
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

/** Wilson 95% 하한. 2/2(100%)가 40/50(80%)보다 앞서지 않도록 표본 크기를 반영해 순위를 매긴다 */
export function wilsonLower(num: number, den: number): number {
  if (den === 0) return 0
  const z = 1.96
  const p = num / den
  const z2 = z * z
  return (p + z2 / (2 * den) - z * Math.sqrt((p * (1 - p) + z2 / (4 * den)) / den)) / (1 + z2 / den)
}

/** 같은 노선·승차역(·하차역)의 탑승. 노선이나 승차역을 모르면 비교하지 않는다. 하차역이 비어 있으면 승차역까지만 맞춘다 */
export function rowsOnRoute(rows: RideRow[], q: RouteQuery): RideRow[] {
  if (!q.line || !q.boardPlace) return []
  return rows.filter(
    ({ trip: t }) =>
      !t.ongoing && t.mode === q.mode && t.line === q.line && sameStation(t.boardPlace, q.boardPlace) && (!q.alightPlace || sameStation(t.alightPlace, q.alightPlace)),
  )
}

/**
 * 위치 순위에 쓰는 한 탑승의 점수: 전체 탑승 시간 중 처음 앉은 뒤에 남은 비율.
 * 바로 앉으면 1, 끝까지 서면 0, 40분 중 10분 뒤에 앉으면 0.75. 도중에 앉았지만 시각을 모르면 null.
 */
export function seatedShare({ trip, seat }: RideRow): number | null {
  if (seat.immediate) return 1
  if (seat.everSeated === false) return 0
  const wait = seat.minutesToFirstSeat
  const total = tripDuration(trip)
  if (wait === null || !total || wait > total) return null
  return 1 - wait / total
}

export function seatOutlook(rows: RideRow[]): SeatOutlook {
  const known = rows.filter((r) => r.seat.immediate !== null)
  const stood = rows.filter((r) => r.seat.immediate === false && r.seat.everSeated !== null)
  const waits = rows.map((r) => r.seat.minutesToFirstSeat).filter((x): x is number => x !== null)
  const durations = rows.map((r) => tripDuration(r.trip)).filter((x): x is number => x !== null)

  const places = new Map<string, { place: string; count: number }>()
  for (const r of rows) {
    const p = r.seat.firstSeatPlace
    if (!p) continue
    const cur = places.get(stationKey(p))
    if (cur) cur.count++
    else places.set(stationKey(p), { place: p, count: 1 })
  }

  // 앉은 시각을 모르는 탑승은 이 구간에서 도중에 앉은 탑승의 평균으로 순위만 매긴다. 평균도 없으면 앉은 비율만 비교한다
  const midShares = rows.filter((r) => r.seat.immediate === false && r.seat.everSeated).map(seatedShare).filter((x): x is number => x !== null)
  const unknownShare = midShares.length ? midShares.reduce((a, b) => a + b, 0) / midShares.length : 1

  const pos = new Map<string, { car: number; door: number; sides: Set<Side | null>; num: number; den: number; share: number; waits: number[] }>()
  for (const r of rows) {
    const { trip: t, seat } = r
    if (t.car === null || t.door === null || seat.everSeated === null) continue
    const k = `${t.car}-${t.door}`
    const cur = pos.get(k) ?? { car: t.car, door: t.door, sides: new Set<Side | null>(), num: 0, den: 0, share: 0, waits: [] }
    cur.sides.add(t.side)
    cur.den++
    if (seat.everSeated) cur.num++
    cur.share += seatedShare(r) ?? unknownShare
    const wait = seat.immediate ? 0 : seat.minutesToFirstSeat
    if (wait !== null) cur.waits.push(wait)
    pos.set(k, cur)
  }

  return {
    rides: rows.length,
    immediate: ratio(known.filter((r) => r.seat.immediate).length, known.length),
    satLater: ratio(stood.filter((r) => r.seat.everSeated).length, stood.length),
    minutesToSeat: { median: median(waits), n: waits.length },
    seatPlaces: [...places.values()].sort((a, b) => b.count - a.count || a.place.localeCompare(b.place, 'ko')),
    positions: [...pos.values()]
      .filter((p) => p.den >= POSITION_MIN)
      .sort((a, b) => wilsonLower(b.share, b.den) - wilsonLower(a.share, a.den))
      .map((p) => ({ car: p.car, door: p.door, side: p.sides.size === 1 ? [...p.sides][0] : null, seat: ratio(p.num, p.den), minutesToSeat: { median: median(p.waits), n: p.waits.length } })),
    duration: { median: median(durations), n: durations.length },
  }
}

/** 자주 탄 구간부터 요약한다 (통계 화면용) */
export function topRouteOutlooks(rows: RideRow[], limit = 4, minRides = POSITION_MIN): Array<{ key: string; query: RouteQuery; outlook: SeatOutlook }> {
  const groups = new Map<string, RideRow[]>()
  for (const r of rows) {
    const t = r.trip
    if (t.ongoing || !t.line || !t.boardPlace || !t.alightPlace) continue
    const k = [t.mode, t.line, stationKey(t.boardPlace), stationKey(t.alightPlace)].join('|')
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }
  return [...groups.entries()]
    .filter(([, g]) => g.length >= minRides)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, limit)
    .map(([key, g]) => {
      const t = g[0].trip
      return { key, query: { mode: t.mode, line: t.line, boardPlace: t.boardPlace, alightPlace: t.alightPlace }, outlook: seatOutlook(g) }
    })
}
