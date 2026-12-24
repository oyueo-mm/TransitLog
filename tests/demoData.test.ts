import { describe, expect, it } from 'vitest'
import { demoBackup } from '../scripts/demo-data.mjs'

/** README 화면에 나오는 이름. 새 이름을 쓰려면 실제로 없는 역인지 확인하고 여기에 더한다 */
const FICTIONAL = new Set([
  '구름선', '고래선', '별빛선',
  '구름나루역', '고래언덕역', '별사탕역', '달토끼대역', '조약구름역', '종이배역', '솜이불역', '도토리숲역', '유성우역',
  '새털섬', '뭉게섬', '무지개끝', '오로라만', '산호마을', '해파리만', '진주해변', '꼬마별',
])

describe('공개용 가상 기록', () => {
  it('노선·역·행선지에 지어낸 이름만 쓴다', () => {
    const { trips, seatEvents } = demoBackup('2026-12-03').data
    const used = new Set(
      [...trips.flatMap((t) => [t.line, t.boardPlace, t.alightPlace, t.trainOrigin, t.trainDestination]), ...seatEvents.map((e) => e.place)].filter(Boolean),
    )
    expect(trips.length).toBeGreaterThan(100)
    expect([...used].filter((n) => !FICTIONAL.has(n as string))).toEqual([])
  })
})
