import { describe, expect, it } from 'vitest'
import { estimateRideTime } from '../src/domain/rideTime'
import type { Trip } from '../src/domain/types'
import { mkTrip } from './helpers'

/** 가 - 나 - 다 - 라 순서로 놓인 가상 노선 */
const ride = (from: string, to: string, min: number, p: Partial<Trip> = {}) =>
  mkTrip({ line: '1호선', boardPlace: from, alightPlace: to, reportedDurationMin: min, trainDestination: '끝역', ...p })
const q = (from: string, to: string, p = {}) => ({ mode: 'subway' as const, line: '1호선', boardPlace: from, alightPlace: to, ...p })

describe('지하철 탑승 시간 추정', () => {
  it('같은 구간은 한 번만 타도 쓰고, 기록이 적으면 짧은 쪽을 쓴다', () => {
    expect(estimateRideTime(q('가가역', '다다역'), [ride('가가', '다다', 25)])).toEqual({ minutes: 25, n: 1, similar: false })
    expect(estimateRideTime(q('가가역', '다다역'), [ride('가가', '다다', 25), ride('가가', '다다', 90)])?.minutes).toBe(25)
  })
  it('같은 구간이 3번 미만이면 반대 방향 기록을 함께 쓴다', () => {
    expect(estimateRideTime(q('다다역', '가가역'), [ride('가가', '다다', 25)])).toEqual({ minutes: 25, n: 1, similar: true })
    const same = [20, 21, 22].map((m) => ride('가가', '다다', m))
    expect(estimateRideTime(q('가가역', '다다역'), [...same, ride('다다', '가가', 40)])).toEqual({ minutes: 21, n: 3, similar: false })
  })
  it('이웃 구간을 더하거나 빼서 어느 방향이든 셈한다', () => {
    const ab = ride('가가', '나나', 10)
    const bc = ride('나나', '다다', 15)
    const ac = ride('가가', '다다', 25)
    for (const [from, to, trips, minutes] of [['가가', '다다', [ab, bc], 25], ['나나', '다다', [ab, ac], 15], ['가가', '나나', [ac, bc], 10]] as const) {
      expect(estimateRideTime(q(from, to), [...trips])).toEqual({ minutes, n: 2, similar: true })
      expect(estimateRideTime(q(to, from), [...trips])).toEqual({ minutes, n: 2, similar: true })
    }
  })
  it('방향을 알 수 없거나 서로 다르면 잇지 않는다', () => {
    const ab = ride('가가', '나나', 10)
    expect(estimateRideTime(q('가가', '다다'), [ab, ride('나나', '다다', 15, { trainDestination: '처음역' })])).toBeNull()
    expect(estimateRideTime(q('가가', '다다'), [ab, ride('나나', '다다', 15, { trainDestination: null })])).toBeNull()
    const loop = [ab, ride('나나', '다다', 15)].map((t) => ({ ...t, line: '2호선' }))
    expect(estimateRideTime(q('가가', '다다', { line: '2호선' }), loop)).toBeNull()
  })
  it('이웃 구간으로 셈한 값끼리 크게 어긋나면 예상하지 않는다', () => {
    const trips = [ride('가가', '나나', 10), ride('나나', '다다', 15), ride('가가', '라라', 60), ride('다다', '라라', 10)]
    expect(estimateRideTime(q('가가', '다다'), trips)).toBeNull()
  })
  it('급행과 일반, 다른 노선, 버스, 탑승 중인 기록은 섞지 않는다', () => {
    const past = ride('가가', '다다', 25, { service: 'express' })
    expect(estimateRideTime(q('가가', '다다', { service: 'normal' }), [past])).toBeNull()
    expect(estimateRideTime(q('가가', '다다', { service: 'express' }), [past])?.minutes).toBe(25)
    expect(estimateRideTime(q('가가', '다다', { line: '3호선' }), [past])).toBeNull()
    expect(estimateRideTime(q('가가', '다다'), [{ ...past, mode: 'bus' }, { ...past, ongoing: true }])).toBeNull()
  })
})
