import type { Recap } from './recap'
import { MIN_SAMPLE } from './coverage'
import { formatDuration, parseHm } from './time'

/**
 * 결산을 재미로 읽기 위한 풀이. 숫자는 모두 결산 합계에서만 나오고 새 값을 추정하지 않는다.
 * 공유 이미지에도 쓰므로 노선·역 이름은 넣지 않는다. 분석은 통계 화면이 맡는다.
 */
export type TypeKey = 'opener' | 'hunter' | 'steel' | 'even' | 'rookie'
export interface CommuterType {
  key: TypeKey
  name: string
  line: string
  /** 왜 이 유형인지 (기록 근거) */
  why: string
}

const pctOf = (r: { num: number; den: number }) => `${Math.round((r.num / r.den) * 100)}% (${r.num}/${r.den})`

export function commuterType(r: Recap): CommuterType {
  const { immediate, everSeated } = r.seat
  if (everSeated.den < MIN_SAMPLE || immediate.den < MIN_SAMPLE)
    return { key: 'rookie', name: '떠오르는 통학러', line: '아직 정체를 숨기고 있어요', why: `좌석을 남긴 탑승이 ${MIN_SAMPLE}번 쌓이면 유형이 나와요` }
  if (immediate.pct! >= 60) return { key: 'opener', name: '명당 선점가', line: '문이 열리면 이미 앉아 있는 사람', why: `타자마자 앉은 비율 ${pctOf(immediate)}` }
  if (r.stoodThenSat.den >= MIN_SAMPLE && r.stoodThenSat.pct! >= 50)
    return { key: 'hunter', name: '끈기의 자리 사냥꾼', line: '서서 타도 결국은 앉고야 마는 사람', why: `서서 탔다가 도중에 앉은 비율 ${pctOf(r.stoodThenSat)}` }
  if (everSeated.pct! < 40) return { key: 'steel', name: '강철 다리 통학러', line: '의자는 거들 뿐, 두 다리로 가는 사람', why: `한 번이라도 앉은 비율 ${pctOf(everSeated)}` }
  return { key: 'even', name: '반반 승부사', line: '오늘 앉을지 설지는 타 봐야 아는 사람', why: `한 번이라도 앉은 비율 ${pctOf(everSeated)}` }
}

/** 시간을 익숙한 것에 빗댄 말. 하나도 채우지 못하면 null */
const times = (minutes: number, unit: number) => (minutes >= unit ? Math.floor(minutes / unit).toLocaleString('ko-KR') : null)
export const movies = (min: number) => { const n = times(min, 120); return n && `2시간짜리 영화 ${n}편을 볼 시간` }
export const matches = (min: number) => { const n = times(min, 90); return n && `축구 ${n}경기를 풀타임으로 뛴 만큼` }
export const naps = (min: number) => { const n = times(min, 20); return n && `20분짜리 낮잠 ${n}번을 잘 시간` }

export interface Badge {
  key: string
  name: string
  /** 얻었으면 얻은 근거, 아니면 얻는 조건 */
  detail: string
  earned: boolean
}

const RIDE_STEPS = [10, 50, 100, 300, 500, 1000, 2000, 3000]

export function badges(r: Recap): Badge[] {
  const reached = RIDE_STEPS.filter((s) => r.rides >= s).at(-1)
  const leave = parseHm(r.earliestDepart?.time)
  const home = parseHm(r.latestHome?.time)
  const make = (key: string, name: string, earned: boolean, got: string, how: string): Badge => ({ key, name, earned, detail: earned ? got : how })
  return [
    make('rides', `${(reached ?? RIDE_STEPS[0]).toLocaleString('ko-KR')}번 클럽`, reached !== undefined, `지금까지 ${r.rides.toLocaleString('ko-KR')}번 탑승`, `${RIDE_STEPS[0]}번 탑승하기`),
    make('fullday', '하루를 통째로', r.rideMinutes.sum >= 1440, `탄 시간만 꼬박 ${(r.rideMinutes.sum / 1440).toFixed(1)}일`, '탄 시간 합계 24시간 넘기기'),
    make('streak', '꾸준한 발걸음', r.weekStreak >= 4, `${r.weekStreak}주 연속 탑승`, '4주 연속 탑승하기'),
    make('dawn', '새벽 공기 수집가', leave !== null && leave < 390, `가장 이른 출발 ${r.earliestDepart?.time}`, '오전 6시 30분 전에 집 나서기'),
    make('night', '밤의 귀환자', home !== null && (home >= 1380 || home < 300), `가장 늦은 귀가 ${r.latestHome?.time}`, '밤 11시 넘어 집에 도착하기'),
    make('stand', '버티기 장인', (r.longestStand?.minutes ?? 0) >= 40, `한 번에 ${formatDuration(r.longestStand?.minutes ?? 0)} 서 있기`, '한 번에 40분 서서 가기'),
    make('explorer', '동네 탐험가', r.stationCount >= 10, `승·하차한 곳 ${r.stationCount}군데`, '서로 다른 10곳에서 타고 내리기'),
    make('delay', '지연쯤이야', r.delay.n >= 3, `지연 ${r.delay.n}번을 견딤`, '지연 3번 견디기'),
  ]
}
