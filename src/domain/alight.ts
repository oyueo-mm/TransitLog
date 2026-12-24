import { median, OUTLOOK_MIN, rowsOnRoute } from './outlook'
import { tripDuration } from './seat'
import { rideRows } from './stats'
import { formatHm, parseHm } from './time'
import type { Trip } from './types'

/** 이보다 오래 '탑승 중'이면 하차를 잊은 것으로 보고 현재 시각을 하차로 찍지 않는다 */
export const STALE_MINUTES = 240
/** 첫 알림을 놓쳤을 때 한 번 더 알리기까지의 시간(분) */
export const REMIND_AFTER = 10
/** 예상 시각에서 이만큼 지나면 알림을 새로 띄우지 않는다 (앱을 열면 화면에서 묻는다) */
const ALERT_UNTIL = 30

/** 같은 구간의 지난 탑승 시간(중앙값)으로 셈한 하차 예상 시각. 기록에는 눌러야만 들어간다 */
export interface AlightPlan {
  time: string
  minutes: number
  n: number
}

export function alightPlan(trip: Trip, trips: Trip[]): AlightPlan | null {
  const board = parseHm(trip.boardTime)
  if (board === null || !trip.alightPlace) return null
  const past = rowsOnRoute(rideRows(trips, []), trip)
    .map((r) => tripDuration(r.trip))
    .filter((x): x is number => x !== null && x > 0)
  if (past.length < OUTLOOK_MIN) return null
  const minutes = Math.round(median(past)!)
  return { time: formatHm((board + minutes) % 1440), minutes, n: past.length }
}

export type AlertStage = 'first' | 'again'

/** 지금 알려야 하는 단계. 아직 이르거나 너무 지났으면 null */
export function alertStage(elapsed: number | null, plan: AlightPlan | null, lead: number): AlertStage | null {
  if (elapsed === null || !plan || elapsed > plan.minutes + ALERT_UNTIL) return null
  if (elapsed >= plan.minutes + REMIND_AFTER) return 'again'
  return elapsed >= Math.max(1, plan.minutes - lead) ? 'first' : null
}
