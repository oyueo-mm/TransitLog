import { median, OUTLOOK_MIN, rowsOnRoute, type RouteQuery } from './outlook'
import { tripDuration } from './seat'
import { stationKey } from './stations'
import { rideRows } from './stats'
import type { Service, Trip } from './types'

/** 지난 기록으로 셈한 탑승 시간. similar = 같은 구간이 아니라 반대 방향·이웃 구간 기록까지 써서 셈했다 */
export interface RideTime {
  minutes: number
  /** 셈에 쓴 지난 탑승 수 */
  n: number
  similar: boolean
}

/** 이웃 구간으로 셈한 값들이 이보다 크게(분) 어긋나면 믿지 않는다 */
const MAX_SPREAD = 5

/** 기록이 적을 때는 짧은 쪽을 쓴다. 하차를 늦게 누르거나 지연되면 길어질 뿐 짧아지지는 않는다 */
const typical = (v: number[]) => (v.length < OUTLOOK_MIN ? Math.min(...v) : median(v)!)

/** 급행과 일반은 걸리는 시간이 다르다. 운행 종류를 모르는 기록은 어느 쪽과도 비교한다 */
const serviceFits = (a: Service | null, b: Service | null) => a === null || b === null || a === b

/** 순환 노선은 행선지가 같아도 방향이 반대일 수 있어 구간을 더하거나 뺄 수 없다 */
const isLoop = (t: Trip) => t.line === '2호선' || (!!t.trainOrigin && stationKey(t.trainOrigin) === stationKey(t.trainDestination))

/**
 * 같은 행선지 열차를 탄 기록만 잇거나 뺀다. 그래야 역들이 같은 방향으로 놓였다고 볼 수 있다.
 * from→x + x→to, from→x − to→x, x→to − x→from
 */
function fromNeighbors(rides: Trip[], from: string, to: string): { values: number[]; used: Set<string> } {
  const byDest = new Map<string, Map<string, Trip[]>>()
  for (const t of rides) {
    const dest = stationKey(t.trainDestination)
    if (!dest || isLoop(t)) continue
    const edges = byDest.get(dest) ?? new Map<string, Trip[]>()
    byDest.set(dest, edges)
    const k = `${stationKey(t.boardPlace)}|${stationKey(t.alightPlace)}`
    edges.set(k, [...(edges.get(k) ?? []), t])
  }
  const values: number[] = []
  const used = new Set<string>()
  for (const edges of byDest.values()) {
    const add = (a: string, b: string, sign: 1 | -1) => {
      const ta = edges.get(a)
      const tb = edges.get(b)
      if (!ta || !tb) return
      const v = typical(ta.map((t) => tripDuration(t)!)) + sign * typical(tb.map((t) => tripDuration(t)!))
      if (v <= 0) return
      values.push(v)
      for (const t of [...ta, ...tb]) used.add(t.id)
    }
    const stations = new Set([...edges.keys()].flatMap((k) => k.split('|')))
    for (const x of stations) {
      if (x === from || x === to) continue
      add(`${from}|${x}`, `${x}|${to}`, 1)
      add(`${from}|${x}`, `${to}|${x}`, -1)
      add(`${x}|${to}`, `${x}|${from}`, -1)
    }
  }
  return { values, used }
}

/**
 * 이 구간을 타면 보통 몇 분 걸리는지.
 * 버스는 길이 막히는 정도에 따라 달라 같은 구간을 3번 이상 탔을 때만 셈한다.
 * 지하철은 거의 일정하므로 같은 구간 한 번, 반대 방향, 같은 노선의 이웃 구간 순으로 비슷한 기록까지 쓴다.
 */
export function estimateRideTime(q: RouteQuery & { service?: Service | null }, trips: Trip[]): RideTime | null {
  if (!q.line || !q.boardPlace || !q.alightPlace) return null
  const from = stationKey(q.boardPlace)
  const to = stationKey(q.alightPlace)
  if (from === to) return null
  const timed = (t: Trip) => (tripDuration(t) ?? 0) > 0

  if (q.mode !== 'subway') {
    const past = rowsOnRoute(rideRows(trips, []), q).map((r) => r.trip).filter(timed)
    return past.length < OUTLOOK_MIN ? null : { minutes: Math.round(typical(past.map((t) => tripDuration(t)!))), n: past.length, similar: false }
  }

  const rides = trips.filter(
    (t) => !t.ongoing && t.mode === 'subway' && t.line === q.line && t.boardPlace && t.alightPlace && timed(t) && serviceFits(t.service, q.service ?? null),
  )
  const between = (a: string, b: string) => rides.filter((t) => stationKey(t.boardPlace) === a && stationKey(t.alightPlace) === b)
  const same = between(from, to)
  const direct = same.length >= OUTLOOK_MIN ? same : [...same, ...between(to, from)]
  if (direct.length > 0) {
    return { minutes: Math.round(typical(direct.map((t) => tripDuration(t)!))), n: direct.length, similar: direct.length > same.length }
  }

  const there = fromNeighbors(rides, from, to)
  const back = fromNeighbors(rides, to, from)
  const values = [...there.values, ...back.values]
  if (values.length === 0 || Math.max(...values) - Math.min(...values) > MAX_SPREAD) return null
  return { minutes: Math.max(1, Math.round(median(values)!)), n: new Set([...there.used, ...back.used]).size, similar: true }
}
