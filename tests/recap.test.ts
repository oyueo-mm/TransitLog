import { describe, expect, it } from 'vitest'
import { buildRecap, hoursText, termOf, termsIn, termWeeks } from '../src/domain/recap'
import { rideRows } from '../src/domain/stats'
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
    expect(r.toSchool).toEqual({ sum: 90, n: 1 })
    expect(r.delay).toEqual({ sum: 5, n: 1 }) // 0분(지연 없음)은 지연 횟수에 넣지 않는다
    expect(r.longestDay).toEqual({ date: '2026-03-02', minutes: 70, rides: 2 })
    expect(r.longestStand).toMatchObject({ minutes: 25, line: '1호선' })
    expect(r.topLine).toEqual({ name: '1호선', count: 2 })
    expect(r.topStation).toEqual({ name: '나라역', count: 3 })
    expect(r.months.map((m) => [m.month, m.rides])).toEqual([['2026-03', 2], ['2026-09', 1]])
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
