import { describe, expect, it } from 'vitest'
import { canonicalName, destLabel, formatTrainRoute, sameStation, stationKey } from '../src/domain/stations'
import {
  knownStations,
  knownTrainEnds,
  quickLines,
  suggestSeatPlaces,
  suggestStations,
  suggestTrainEnds,
  suggestTrainPairs,
} from '../src/domain/suggest'
import { mkEvent, mkTrip } from './helpers'

const names = (l: Array<{ value: string }>) => l.map((x) => x.value)

describe('노선 버튼', () => {
  it('기록이 없으면 기본 노선', () => {
    expect(quickLines([])).toEqual(['1호선', '2호선', '3호선'])
  })
  it('많이 탄 노선으로 채우고 모자라면 기본 노선을 더하며, 이름순으로 놓는다', () => {
    const ride = (line: string, n: number) => Array.from({ length: n }, () => mkTrip({ line }))
    expect(quickLines(ride('가상선', 1))).toEqual(['1호선', '2호선', '가상선'])
    const many = [...ride('가상선', 3), ...ride('2호선', 5), ...ride('9호선', 4), ...ride('1호선', 1)]
    expect(quickLines(many)).toEqual(['2호선', '9호선', '가상선'])
  })
  it('버스와 탑승하지 않은 기록은 세지 않는다', () => {
    expect(quickLines([mkTrip({ mode: 'bus', line: '1234' }), mkTrip({ kind: 'observed', line: '9호선' })])).toEqual(['1호선', '2호선', '3호선'])
  })
})

describe('기본 추천', () => {
  it('기록이 없으면 역·행선지를 추천하지 않는다 (코드에 개인 경로를 두지 않는다)', () => {
    for (const line of ['1호선', '2호선', '3호선', null]) {
      expect(suggestStations([], { line, role: 'board' })).toEqual([])
      expect(suggestStations([], { line, role: 'alight' })).toEqual([])
      expect(suggestTrainEnds([], { line, role: 'origin' })).toEqual([])
      expect(suggestTrainPairs([], { line })).toEqual([])
      expect(suggestSeatPlaces([], [], { line })).toEqual([])
    }
    expect(knownStations([])).toEqual([])
    expect(knownTrainEnds([])).toEqual([])
  })
})

describe('역 이름 일관성', () => {
  it('표기가 달라도 같은 역으로 본다', () => {
    expect(stationKey('고래언덕역')).toBe(stationKey(' 고래언덕 '))
    expect(sameStation('고래언덕역', '고래언덕')).toBe(true)
    expect(sameStation('고래언덕역', '별사탕역')).toBe(false)
    expect(sameStation(null, null)).toBe(false)
  })
  it('직접 입력한 이름은 이미 쓰는 표기로 맞추고, 모르는 이름은 그대로 둔다', () => {
    expect(canonicalName('고래언덕', ['고래언덕역', '도토리숲역'])).toBe('고래언덕역')
    expect(canonicalName('  솜이불역 ', ['고래언덕역'])).toBe('솜이불역')
    expect(canonicalName('', ['고래언덕역'])).toBeNull()
  })
  it('역 한 글자 이름은 접미사를 떼지 않는다', () => {
    expect(stationKey('역')).toBe('역')
  })
})

describe('열차 운행 구간 표시', () => {
  it('출발지 → 종착역행', () => {
    expect(formatTrainRoute('산호마을', '오로라만')).toBe('산호마을 → 오로라만행')
  })
  it('출발지와 종착역이 같은 순환 운행도 그대로 표시', () => {
    expect(formatTrainRoute('꼬마별', '꼬마별')).toBe('꼬마별 → 꼬마별행')
  })
  it('한쪽만 알아도 표시, 둘 다 없으면 null', () => {
    expect(formatTrainRoute('뭉게섬', null)).toBe('뭉게섬 출발')
    expect(formatTrainRoute(null, '새털섬')).toBe('새털섬행')
    expect(formatTrainRoute(null, null)).toBeNull()
    expect(formatTrainRoute('  ', '')).toBeNull()
  })
  it('이미 행/방향이 붙은 기존 값은 중복해서 붙이지 않는다', () => {
    expect(destLabel('오로라만행')).toBe('오로라만행')
    expect(destLabel('마마역 방향')).toBe('마마역 방향')
    expect(formatTrainRoute('산호마을', '마마역 방향')).toBe('산호마을 → 마마역 방향')
  })
})

describe('승차역·하차역 추천', () => {
  it('노선을 바꾸면 추천이 그 노선 것으로 바뀐다 (다른 노선 기록은 섞이지 않는다)', () => {
    const trips = [mkTrip({ line: '2호선', boardPlace: '꼬마별역' }), mkTrip({ line: '1호선', boardPlace: '진주해변역' })]
    expect(names(suggestStations(trips, { line: '1호선', role: 'board' }))).toEqual(['진주해변역'])
    expect(names(suggestStations(trips, { line: '2호선', role: 'board' }))).toEqual(['꼬마별역'])
  })
  it('많이 탄 역부터 추천', () => {
    const trips = [mkTrip({ line: '가상선', boardPlace: '가가역' }), mkTrip({ line: '가상선', boardPlace: '가가역' }), mkTrip({ line: '가상선', boardPlace: '나나역' })]
    expect(names(suggestStations(trips, { line: '가상선', role: 'board' }))).toEqual(['가가역', '나나역'])
    expect(suggestStations([], { line: '가상선', role: 'board' })).toEqual([])
  })
  it('선택한 승차역에서 자주 내린 하차역을 먼저 추천', () => {
    const trips = [
      mkTrip({ line: '1호선', boardPlace: '고래언덕역', alightPlace: '도토리숲역' }),
      mkTrip({ line: '1호선', boardPlace: '고래언덕역', alightPlace: '도토리숲역' }),
      mkTrip({ line: '1호선', boardPlace: '고래언덕역', alightPlace: '다다역' }),
      mkTrip({ line: '1호선', boardPlace: '별사탕역', alightPlace: '고래언덕역' }),
    ]
    const s = suggestStations(trips, { line: '1호선', role: 'alight', boardPlace: '고래언덕역', exclude: '고래언덕역' })
    expect(s[0]).toMatchObject({ value: '도토리숲역', source: 'frequent', count: 2 })
    expect(names(s)).toEqual(['도토리숲역', '다다역'])
    expect(names(s)).not.toContain('고래언덕역') // 이미 고른 승차역은 하차역 추천에서 제외
  })
  it('표기가 달라도 같은 역은 한 번만, 가장 많이 쓴 표기로', () => {
    const trips = [
      mkTrip({ line: '1호선', boardPlace: '고래언덕' }),
      mkTrip({ line: '1호선', boardPlace: '고래언덕' }),
      mkTrip({ line: '1호선', boardPlace: '고래언덕역' }),
    ]
    const s = suggestStations(trips, { line: '1호선', role: 'board' })
    expect(names(s).filter((n) => sameStation(n, '고래언덕'))).toHaveLength(1)
  })
  it('탑승하지 않은 기록(놓침·관찰)은 추천 근거가 아니다', () => {
    const trips = [mkTrip({ kind: 'observed', line: '1호선', boardPlace: '진주해변역' })]
    expect(names(suggestStations(trips, { line: '1호선', role: 'board' }))).not.toContain('진주해변역')
  })
  it('버스도 기록으로 추천', () => {
    const trips = [mkTrip({ mode: 'bus', line: '1234', boardPlace: '가정류장' })]
    expect(names(suggestStations(trips, { mode: 'bus', line: '1234', role: 'board' }))).toEqual(['가정류장'])
  })
})

describe('열차 운행 출발지·종착역 추천', () => {
  it('기록에서 많이 쓴 값부터 추천한다', () => {
    const trips = [
      mkTrip({ line: '1호선', trainOrigin: '산호마을', trainDestination: '오로라만' }),
      mkTrip({ line: '1호선', trainOrigin: '산호마을', trainDestination: '오로라만' }),
      mkTrip({ line: '1호선', trainOrigin: '진주해변', trainDestination: '모래성' }),
    ]
    const dest = suggestTrainEnds(trips, { line: '1호선', role: 'destination' })
    expect(names(dest)).toEqual(['오로라만', '모래성'])
    const origin = suggestTrainEnds(trips, { line: '1호선', role: 'origin' })
    expect(names(origin)).toEqual(['산호마을', '진주해변'])
  })
  it('출발지와 종착역 추천은 서로 독립적이다', () => {
    const trips = [mkTrip({ line: '2호선', trainOrigin: '꼬마별', trainDestination: '조개섬' })]
    expect(names(suggestTrainEnds(trips, { line: '2호선', role: 'origin' }))).toEqual(['꼬마별'])
    expect(names(suggestTrainEnds(trips, { line: '2호선', role: 'destination' }))).toEqual(['조개섬'])
  })
  it('노선 변경 시 추천 목록이 바뀐다', () => {
    const trips = [mkTrip({ line: '3호선', trainDestination: '새털섬' }), mkTrip({ line: '2호선', trainDestination: '꼬마별' })]
    expect(names(suggestTrainEnds(trips, { line: '3호선', role: 'destination' }))).toEqual(['새털섬'])
    expect(names(suggestTrainEnds(trips, { line: '2호선', role: 'destination' }))).toEqual(['꼬마별'])
  })
  it('자주 쓴 조합: 승차역과 함께 쓴 조합이 먼저', () => {
    const trips = [
      mkTrip({ line: '1호선', boardPlace: '고래언덕역', trainOrigin: '산호마을', trainDestination: '오로라만' }),
      mkTrip({ line: '1호선', boardPlace: '고래언덕역', trainOrigin: '산호마을', trainDestination: '오로라만' }),
      mkTrip({ line: '1호선', boardPlace: '도토리숲역', trainOrigin: '해파리만', trainDestination: '무지개끝' }),
    ]
    const p = suggestTrainPairs(trips, { line: '1호선', boardPlace: '도토리숲역' })
    expect(p[0]).toMatchObject({ origin: '해파리만', destination: '무지개끝', source: 'frequent' }) // 승차역과 함께 쓴 조합 우선
    expect(p[1]).toMatchObject({ origin: '산호마을', destination: '오로라만', count: 2 })
    expect(suggestTrainPairs([], { line: '1호선' })).toEqual([])
  })
  it('한쪽만 기록된 구간도 조합에 포함', () => {
    const p = suggestTrainPairs([mkTrip({ line: '1호선', trainOrigin: null, trainDestination: '은빛섬' })], { line: '1호선' })
    expect(p[0]).toMatchObject({ origin: null, destination: '은빛섬' })
  })
})

describe('중간 착석 역 추천과 자동완성 후보', () => {
  it('그 노선의 기록(좌석 변화 장소 포함)에서 추천', () => {
    const t = mkTrip({ line: '1호선', boardPlace: '고래언덕역', alightPlace: '별사탕역' })
    const ev = [mkEvent(t.id, { place: '솜이불역' }), mkEvent('다른탑승', { place: '남의역' })]
    const s = suggestSeatPlaces([t], ev, { line: '1호선' })
    expect(names(s).sort()).toEqual(['고래언덕역', '별사탕역', '솜이불역'])
    expect(names(s)).not.toContain('남의역')
  })
  it('검색 후보에는 기록의 모든 역이 한 번씩 들어 있다', () => {
    const k = knownStations([mkTrip({ boardPlace: '가역', alightPlace: '고래언덕' }), mkTrip({ boardPlace: '고래언덕역' })], [{ place: '나역' }])
    expect(k).toEqual(expect.arrayContaining(['가역', '나역']))
    expect(k.filter((x) => sameStation(x, '고래언덕'))).toHaveLength(1)
    expect(knownTrainEnds([mkTrip({ trainOrigin: '다', trainDestination: '라' })])).toEqual(['다', '라'])
  })
})
