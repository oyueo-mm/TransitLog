import { describe, expect, it } from 'vitest'
import { median, rowsOnRoute, seatedShare, seatOutlook, topRouteOutlooks, wilsonLower } from '../src/domain/outlook'
import { rideRows } from '../src/domain/stats'
import type { SeatEvent, Trip } from '../src/domain/types'
import { mkEvent, mkTrip } from './helpers'

const base: Partial<Trip> = { line: '1호선', boardPlace: '가나역', alightPlace: '나역', boardTime: '08:00', alightTime: '08:40' }

function sample() {
  const trips: Trip[] = []
  const events: SeatEvent[] = []
  // 3-1: 10번 중 2번 바로 앉음, 나머지 서서
  for (let i = 0; i < 10; i++) trips.push(mkTrip({ ...base, car: 3, door: 1, initialSeat: i < 2 ? 'seated' : 'standing' }))
  // 10-3: 10번 모두 서서 탔다가 8번은 다역에서 15분 뒤 앉음
  for (let i = 0; i < 10; i++) {
    const t = mkTrip({ ...base, car: 10, door: 3, side: 'left', initialSeat: 'standing' })
    trips.push(t)
    if (i < 8) events.push(mkEvent(t.id, { time: '08:15', place: i % 2 ? '다라역' : '다라', state: 'seated' }))
  }
  // 1-1: 표본 2건 (100%) → 추천 위치에서 제외
  for (let i = 0; i < 2; i++) trips.push(mkTrip({ ...base, car: 1, door: 1, initialSeat: 'seated' }))
  return rideRows(trips, events)
}

describe('구간별 착석 요약', () => {
  it('즉시·도중 착석과 앉은 역, 위치를 표본 수와 함께 계산한다', () => {
    const o = seatOutlook(sample())
    expect(o.rides).toBe(22)
    expect(o.immediate).toMatchObject({ num: 4, den: 22 })
    expect(o.satLater).toMatchObject({ num: 8, den: 18 })
    expect(o.minutesToSeat).toEqual({ median: 15, n: 8 })
    expect(o.seatPlaces).toEqual([{ place: '다라', count: 8 }]) // '다라'·'다라역' 표기 차이는 합친다 (첫 표기 사용)
    expect(o.duration).toEqual({ median: 40, n: 22 })
    expect(o.positions.map((p) => [p.car, p.door, p.seat.num, p.seat.den])).toEqual([[10, 3, 8, 10], [3, 1, 2, 10]])
  })

  it('앉은 비율이 같아도 일찍 앉은 위치가 앞서고, 늦게 자주 앉은 위치보다 바로 앉은 위치가 앞설 수 있다', () => {
    const trips: Trip[] = []
    const events: SeatEvent[] = []
    const add = (car: number, n: number, seatAt: string | null) => {
      for (let i = 0; i < n; i++) {
        const t = mkTrip({ ...base, car, door: 1, initialSeat: seatAt === '08:00' ? 'seated' : 'standing' })
        trips.push(t)
        if (seatAt && seatAt !== '08:00') events.push(mkEvent(t.id, { time: seatAt, state: 'seated' }))
      }
    }
    add(1, 10, '08:36') // 10/10, 36분 뒤
    add(2, 10, '08:04') // 10/10, 4분 뒤
    add(3, 8, '08:00') // 8/10, 바로
    add(3, 2, null)
    const o = seatOutlook(rideRows(trips, events))
    expect(o.positions.map((p) => p.car)).toEqual([2, 3, 1])
    expect(o.positions.map((p) => p.minutesToSeat)).toEqual([{ median: 4, n: 10 }, { median: 0, n: 8 }, { median: 36, n: 10 }])
    expect(o.positions[1].seat).toMatchObject({ num: 8, den: 10 }) // 보여 주는 비율의 뜻은 그대로다
  })

  it('앉은 시각을 모르면 점수를 매기지 않고, 순위에는 같은 구간의 평균을 쓴다', () => {
    const trips: Trip[] = []
    const events: SeatEvent[] = []
    for (const [car, time] of [[1, '08:30'], [2, null], [3, '08:10']] as const) {
      for (let i = 0; i < 5; i++) {
        const t = mkTrip({ ...base, car, door: 1, initialSeat: 'standing' })
        trips.push(t)
        events.push(mkEvent(t.id, { time, state: 'seated' }))
      }
    }
    const rows = rideRows(trips, events)
    expect([rows[0], rows[5], rows[10]].map(seatedShare)).toEqual([0.25, null, 0.75])
    const o = seatOutlook(rows)
    expect(o.positions.map((p) => p.car)).toEqual([3, 2, 1])
    expect(o.positions[1].minutesToSeat).toEqual({ median: null, n: 0 })
  })

  it('좌석을 기록하지 않은 탑승은 어느 분모에도 넣지 않는다', () => {
    const o = seatOutlook(rideRows([mkTrip({ ...base, car: 1, door: 1 })], []))
    expect(o.immediate.den).toBe(0)
    expect(o.satLater.den).toBe(0)
    expect(o.positions).toEqual([])
  })

  it('노선·승차역이 같은 탑승만 비교하고, 반대 방향이나 탑승 중인 기록은 섞지 않는다', () => {
    const rows = rideRows([
      mkTrip(base),
      mkTrip({ ...base, boardPlace: '가나' }),
      mkTrip({ ...base, boardPlace: '나역', alightPlace: '가나역' }),
      mkTrip({ ...base, line: '2호선' }),
      mkTrip({ ...base, alightPlace: '라역' }),
      mkTrip({ ...base, ongoing: true }),
    ], [])
    const q = { mode: 'subway' as const, line: '1호선', boardPlace: '가나역', alightPlace: '나역' }
    expect(rowsOnRoute(rows, q)).toHaveLength(2)
    expect(rowsOnRoute(rows, { ...q, alightPlace: null })).toHaveLength(3)
    expect(rowsOnRoute(rows, { ...q, line: null })).toEqual([])
  })

  it('자주 탄 구간부터, 최소 횟수를 넘긴 구간만', () => {
    const rows = [...sample(), ...rideRows([mkTrip({ ...base, line: '9호선' })], [])]
    expect(topRouteOutlooks(rows).map((r) => r.query.line)).toEqual(['1호선'])
  })

  it('순위는 표본이 적은 100%를 앞세우지 않는다', () => {
    expect(wilsonLower(2, 2)).toBeLessThan(wilsonLower(40, 50))
    expect(wilsonLower(0, 0)).toBe(0)
    expect(median([3, 1, 2, 10])).toBe(2.5)
  })
})
