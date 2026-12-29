import { describe, expect, it } from 'vitest'
import { buildRecap, hoursText, termOf, termsIn, termWeeks } from '../src/domain/recap'
import { averageDelay, doorToDoor, seatContrasts, seatOutcome } from '../src/domain/insights'
import { badges, commuterType, matches, movies } from '../src/domain/recapStory'
import { byMonth, rideRows } from '../src/domain/stats'
import { minutesSince } from '../src/domain/time'
import type { DayLog } from '../src/domain/types'
import { mkEvent, mkTrip } from './helpers'

const day = (date: string, p: Partial<DayLog>): DayLog => ({ date, homeDepart: null, schoolArrive: null, schoolDepart: null, homeArrive: null, note: null, updatedAt: 1, ...p })

describe('통학 결산', () => {
  const a = mkTrip({ date: '2026-03-02', line: '1호선', boardPlace: '가역', alightPlace: '나라역', boardTime: '08:00', alightTime: '08:40', initialSeat: 'standing', delayMinutes: 5 })
  const b = mkTrip({ date: '2026-03-02', line: '1호선', boardPlace: '나라역', alightPlace: '가역', boardTime: '18:00', alightTime: '18:30', initialSeat: 'seated', delayMinutes: 0 })
  const c = mkTrip({ date: '2026-09-01', line: '2호선', boardPlace: '나라', alightPlace: null, boardTime: '09:00' })
  const rows = rideRows([a, b, c, mkTrip({ date: '2026-03-02', kind: 'observed', line: '9호선' }), mkTrip({ date: '2026-09-01', ongoing: true })], [mkEvent(a.id, { time: '08:25', state: 'seated' })])
  const days = [
    day('2026-03-02', { homeDepart: '07:30', schoolArrive: '09:00', schoolDepart: '17:40', homeArrive: '23:50' }),
    day('2026-03-03', { homeDepart: '07:10', homeArrive: '00:20' }),
  ]

  it('시간을 아는 탑승만 더하고 건수를 함께 돌려준다', () => {
    const r = buildRecap(rows, days)
    expect(r.rides).toBe(3)
    expect(r.days).toBe(2)
    expect(r.rideMinutes).toEqual({ sum: 70, n: 2 })
    expect(r.standing).toEqual({ sum: 25, n: 2 })
    expect(r.seated).toEqual({ sum: 45, n: 2 })
    expect(doorToDoor(days).toSchool).toEqual({ avg: 90, n: 1 })
    expect(doorToDoor(days).fromSchool).toEqual({ avg: 370, n: 1 })
    expect(r.delay).toEqual({ sum: 5, n: 1 }) // 0분(지연 없음)은 지연 횟수에 넣지 않는다
    expect(r.longestDay).toEqual({ date: '2026-03-02', minutes: 70, rides: 2 })
    expect(r.longestStand).toMatchObject({ minutes: 25, line: '1호선' })
    expect(r.topLine).toEqual({ name: '1호선', count: 2 })
    expect(r.topStation).toEqual({ name: '나라역', count: 3 })
    expect(byMonth(rows.filter((x) => !x.trip.ongoing)).map((m) => [m.key, m.count])).toEqual([['2026년 3월', 2], ['2026년 9월', 1]])
  })

  it('자정을 넘긴 귀가를 더 늦은 귀가로 본다', () => {
    const r = buildRecap(rows, days)
    expect(r.earliestDepart).toEqual({ date: '2026-03-03', time: '07:10' })
    expect(r.latestHome).toEqual({ date: '2026-03-03', time: '00:20' })
  })

  it('기간을 자르고, 기록이 없으면 빈 결산', () => {
    expect(buildRecap(rows, days, '2026-09-01', '2027-02-28').rides).toBe(1)
    const none = buildRecap([], [])
    expect(none).toMatchObject({ rides: 0, firstDate: null, longestDay: null, topLine: null })
  })

  it('학기: 1~2월은 전년도 2학기, 윤년 2월 말까지 포함', () => {
    expect(termOf('2026-08-31').key).toBe('2026-1')
    expect(termOf('2026-02-28').key).toBe('2025-2')
    expect(termOf('2027-10-01').to).toBe('2028-02-29')
    expect(termsIn(['2026-03-02', '2025-12-01', '2026-05-01']).map((t) => t.label)).toEqual(['2026년 1학기', '2025년 2학기'])
    const weeks = termWeeks(termOf('2026-03-02'))
    expect(weeks.length).toBeLessThanOrEqual(28)
    expect(weeks.flat().filter(Boolean)).toHaveLength(184)
    expect(weeks[0]).toEqual([null, null, null, null, null, null, '2026-03-01'])
  })

  it('시간 표기와 날짜를 넘긴 경과 시간', () => {
    expect(hoursText(45)).toBe('45분')
    expect(hoursText(1500)).toBe('25시간')
    expect(minutesSince('2026-03-02', '23:50', new Date(2026, 2, 3, 0, 10))).toBe(20)
    expect(minutesSince('2026-03-02', '08:00', new Date(2026, 2, 4, 8, 5))).toBe(2885)
    expect(minutesSince('2026-03-02', '08:00', new Date(2026, 2, 2, 7, 0))).toBe(0)
    expect(minutesSince('2026-03-02', null, new Date())).toBeNull()
  })
})

describe('결산의 재미 요소', () => {
  /** n번 중 seated번은 앉아서 타고, 그다음 later번은 서서 탔다가 앉는다 */
  const rides = (n: number, seated: number, later: number) => {
    const trips = Array.from({ length: n }, (_, i) => mkTrip({ date: '2026-03-02', boardTime: '08:00', alightTime: '08:40', initialSeat: i < seated ? 'seated' : 'standing' }))
    return rideRows(trips, trips.slice(seated, seated + later).map((t) => mkEvent(t.id, { time: '08:10' })))
  }
  const typeOf = (n: number, seated: number, later: number) => commuterType(buildRecap(rides(n, seated, later), [])).key

  it('유형은 좌석 기록으로만 정하고, 표본이 적으면 정하지 않는다', () => {
    expect(typeOf(9, 9, 0)).toBe('rookie')
    expect(typeOf(10, 6, 0)).toBe('opener')
    expect(typeOf(20, 4, 8)).toBe('hunter')
    expect(typeOf(20, 2, 2)).toBe('steel')
    expect(typeOf(20, 9, 1)).toBe('even')
  })

  it('비유는 하나를 채웠을 때만 말한다', () => {
    expect(movies(119)).toBeNull()
    expect(movies(250)).toContain('영화 2편')
    expect(matches(90)).toContain('축구 1경기')
  })

  it('배지: 근거가 없으면 잠겨 있고 조건을 알려 준다', () => {
    const earned = (r: ReturnType<typeof buildRecap>) => badges(r).filter((b) => b.earned).map((b) => b.key)
    expect(earned(buildRecap([], []))).toEqual([])
    const weekly = ['2026-02-23', '2026-03-02', '2026-03-09', '2026-03-16', '2026-04-06'].map((date) => mkTrip({ date, boardTime: '08:00', alightTime: '08:45', initialSeat: 'standing' }))
    const r = buildRecap(rideRows(weekly, []), [day('2026-03-02', { homeDepart: '06:20', homeArrive: '00:10' })])
    expect(r.weekStreak).toBe(4)
    expect(earned(r)).toEqual(['streak', 'dawn', 'night', 'stand'])
  })
})

describe('통계의 발견', () => {
  const onDay = (date: string, n: number, seated: number, p = {}) =>
    Array.from({ length: n }, (_, i) => mkTrip({ date, line: '1호선', boardPlace: '가역', alightPlace: '나역', boardTime: '08:00', alightTime: '08:40', initialSeat: i < seated ? 'seated' : 'standing', ...p }))

  it('같은 구간에서 표본에 비해 차이가 큰 것만 알린다', () => {
    const [c, ...rest] = seatContrasts(rideRows([...onDay('2026-03-02', 20, 18), ...onDay('2026-03-06', 20, 4)], []))
    expect(rest).toEqual([])
    expect(c).toMatchObject({ by: '요일', best: { key: '월', seat: { num: 18, den: 20 } }, worst: { key: '금', seat: { num: 4, den: 20 } } })
    // 차이는 있지만 우연일 수 있는 경우, 표본이 모자란 경우
    expect(seatContrasts(rideRows([...onDay('2026-03-02', 20, 12), ...onDay('2026-03-06', 20, 8)], []))).toEqual([])
    expect(seatContrasts(rideRows([...onDay('2026-03-02', 20, 20), ...onDay('2026-03-06', 9, 0)], []))).toEqual([])
  })

  it('요일마다 다른 구간을 탄 것을 요일 차이로 읽지 않는다', () => {
    expect(seatContrasts(rideRows([...onDay('2026-03-02', 20, 20), ...onDay('2026-03-06', 20, 0, { line: '2호선' })], []))).toEqual([])
  })

  it('착석 결과는 탑승마다 한 번만 세고, 모르는 기록은 모름으로 둔다', () => {
    const [mid, stood] = onDay('2026-03-02', 2, 0)
    const rows = rideRows([mid, stood, ...onDay('2026-03-02', 1, 1), mkTrip({ initialSeat: null }), mkTrip({ initialSeat: 'standing', ongoing: true, delayMinutes: 0 })], [mkEvent(mid.id, { time: '08:10' })])
    expect(seatOutcome(rows)).toEqual({ fromStart: 1, midway: 1, stoodAll: 1, unknown: 2, standingMinutes: 50, seatedMinutes: 70, timed: 3 })
    expect(averageDelay(rows)).toEqual({ avg: null, n: 0 })
  })
})
