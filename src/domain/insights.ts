import { MIN_SAMPLE } from './coverage'
import { rowsOnRoute, topRouteOutlooks, type RouteQuery } from './outlook'
import { average, byHourBucket, byWeekday, groupBy, type Avg, type Group, type Ratio, type RideRow } from './stats'
import { tripDuration } from './seat'
import { diffMinutes } from './time'
import { CROWDING_LABEL, type DayLog } from './types'

/** 통계 화면의 '발견'. 과거 기록의 비교이며 예측이나 원인 설명이 아니다 */
export interface Contrast {
  by: '요일' | '시간대' | '혼잡도'
  route: RouteQuery
  best: { key: string; seat: Ratio }
  worst: { key: string; seat: Ratio }
  gap: number
}

/** 여러 조합을 훑어 차이가 큰 것만 고르므로, 우연한 차이가 섞이지 않게 흔한 기준(1.96)보다 엄하게 본다 */
const Z_MIN = 3
const GAP_MIN = 15

/** 두 비율의 차이가 표본 크기에 비해 얼마나 큰지 */
export function twoRatioZ(a: Ratio, b: Ratio): number {
  if (a.den === 0 || b.den === 0) return 0
  const p = (a.num + b.num) / (a.den + b.den)
  const se = Math.sqrt(p * (1 - p) * (1 / a.den + 1 / b.den))
  return se === 0 ? 0 : Math.abs(a.num / a.den - b.num / b.den) / se
}

function contrast(by: Contrast['by'], route: RouteQuery, groups: Group[]): Contrast | null {
  const usable = groups.filter((g) => g.seat.everSeated.den >= MIN_SAMPLE).sort((a, b) => b.seat.everSeated.pct! - a.seat.everSeated.pct!)
  if (usable.length < 2) return null
  const best = usable[0]
  const worst = usable[usable.length - 1]
  const gap = best.seat.everSeated.pct! - worst.seat.everSeated.pct!
  if (gap < GAP_MIN || twoRatioZ(best.seat.everSeated, worst.seat.everSeated) < Z_MIN) return null
  return { by, route, best: { key: best.key, seat: best.seat.everSeated }, worst: { key: worst.key, seat: worst.seat.everSeated }, gap }
}

/** 같은 구간 안에서만 견준다. 구간이 섞이면 '요일 차이'가 실은 '노선 차이'일 수 있다 */
export function seatContrasts(rows: RideRow[], limit = 3): Contrast[] {
  return topRouteOutlooks(rows, 8, MIN_SAMPLE * 2)
    .flatMap(({ query }) => {
      const on = rowsOnRoute(rows, query)
      return [
        contrast('요일', query, byWeekday(on)),
        contrast('시간대', query, byHourBucket(on)),
        contrast('혼잡도', query, groupBy(on, (r) => (r.trip.crowding ? CROWDING_LABEL[r.trip.crowding] : null))),
      ]
    })
    .filter((c): c is Contrast => c !== null)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, limit)
}

export interface SeatOutcome {
  fromStart: number
  midway: number
  stoodAll: number
  unknown: number
  /** 서 있던·앉아 있던 분. 두 값을 모두 아는 같은 탑승만 더한다 */
  standingMinutes: number
  seatedMinutes: number
  timed: number
}

/** 탑승 한 번을 '처음부터 앉음 / 도중에 앉음 / 끝까지 서서 / 모름' 중 하나로만 센다 */
export function seatOutcome(rows: RideRow[]): SeatOutcome {
  const o: SeatOutcome = { fromStart: 0, midway: 0, stoodAll: 0, unknown: 0, standingMinutes: 0, seatedMinutes: 0, timed: 0 }
  for (const { trip, seat } of rows) {
    if (seat.immediate) o.fromStart++
    else if (seat.everSeated) o.midway++
    else if (seat.everSeated === false) o.stoodAll++
    else o.unknown++
    const dur = tripDuration(trip)
    if (dur !== null && seat.standingMinutes !== null) {
      o.standingMinutes += seat.standingMinutes
      o.seatedMinutes += dur - seat.standingMinutes
      o.timed++
    }
  }
  return o
}

/** 집↔학교 문 앞 기준 평균 (환승·대기·도보 포함) */
export function doorToDoor(days: DayLog[]): { toSchool: Avg; fromSchool: Avg } {
  return {
    toSchool: average(days.map((d) => diffMinutes(d.homeDepart, d.schoolArrive))),
    fromSchool: average(days.map((d) => diffMinutes(d.schoolDepart, d.homeArrive))),
  }
}
export const averageDelay = (rows: RideRow[]): Avg => average(rows.map((r) => ((r.trip.delayMinutes ?? 0) > 0 ? r.trip.delayMinutes : null)))
