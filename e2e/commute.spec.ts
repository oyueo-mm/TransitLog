import { expect, test, type Page } from '@playwright/test'
import { expectLayoutOk, expectNoSeriousA11y, fakeEvent, fakeTrip, gotoApp, readDb, restoreBackup, setTime } from './fixtures'
import type { SeatEvent, Trip } from '../src/domain/types'

/** 2026-03-09(월) 08:35 로 고정한다 */
const at = (page: Page, iso = '2026-03-09T08:35:00+09:00') => page.clock.setFixedTime(new Date(iso))

function history() {
  const trips: Trip[] = []
  const seatEvents: SeatEvent[] = []
  for (const date of ['2026-02-23', '2026-02-24', '2026-02-25', '2026-02-26', '2026-03-02', '2026-03-03']) {
    const a = fakeTrip({ date, line: '1호선', boardPlace: '가나역', alightPlace: '다라역', boardTime: '08:00', alightTime: '08:30', trainDestination: '마바', car: 10, door: 3, side: 'left', purpose: 'to_school', initialSeat: 'standing' })
    trips.push(a, fakeTrip({ date, line: '2호선', boardPlace: '다라역', alightPlace: '사아역', boardTime: '08:36', alightTime: '08:50', initialSeat: 'seated', crowding: 'crowded' }))
    if (date !== '2026-03-03') seatEvents.push(fakeEvent(a.id, { time: '08:12', place: '중간역' }))
  }
  return { trips, seatEvents }
}

test('바로 탑승: 추천 카드의 버튼 한 번으로 보이는 경로 그대로 탑승이 시작된다', async ({ page }) => {
  await at(page, '2026-03-09T08:02:00+09:00')
  await restoreBackup(page, history())
  await gotoApp(page, 'quick')
  const card = page.getByRole('region', { name: '바로 탑승' })
  await expect(card).toContainText(/1호선\s*가나역 → 다라역/)
  await expect(card).not.toContainText('10-3') // 탄 위치는 자주 바뀌므로 넣지 않는다
  await card.getByText(/이 구간 지난 기록 6번/).click()
  await expect(card.getByTestId('outlook')).toContainText('중간역 5번')
  await expectLayoutOk(page, '바로 탑승')
  await expectNoSeriousA11y(page, '바로 탑승')

  await card.getByRole('button', { name: '서서 바로 탑승' }).click()
  await expect(page.getByRole('heading', { name: '탑승 중' })).toBeVisible()
  const t = (await readDb<Trip>(page, 'trips')).find((x) => x.ongoing)!
  expect(t).toMatchObject({ date: '2026-03-09', boardTime: '08:02', line: '1호선', boardPlace: '가나역', alightPlace: '다라역', car: null, door: null, side: null, initialSeat: 'standing' })
  // 지난 기록에 있던 관측값은 따라오지 않는다
  expect([t.crowding, t.waitOrder, t.alightTime]).toEqual([null, null, null])
  await expect(page.getByText(/보통 30분/).first()).toBeVisible()
  await expect(page.locator('.big-card')).toContainText('가나역 → 다라역')
  // 위치는 타고 나서 한 번 눌러 남길 수 있다
  await page.getByRole('group', { name: '탄 위치' }).getByRole('button', { name: /10-3/ }).click()
  await expect.poll(async () => (await readDb<Trip>(page, 'trips')).find((x) => x.ongoing)).toMatchObject({ car: 10, door: 3, side: 'left' })
})

test('바로 갈아타기: 방금 내린 구간 뒤에 늘 타던 경로를 먼저 보여 주고, 직접 고르면 고른 경로로 바뀐다', async ({ page }) => {
  await at(page)
  const h = history()
  h.trips.push(fakeTrip({ date: '2026-03-09', line: '1호선', boardPlace: '가나역', alightPlace: '다라역', boardTime: '08:03', alightTime: '08:33' }))
  await restoreBackup(page, h)
  await gotoApp(page, 'quick')
  const card = page.getByRole('region', { name: '바로 탑승' })
  await expect(card.getByRole('heading', { name: '바로 갈아타기' })).toBeVisible()
  await expect(card).toContainText(/2호선\s*다라역 → 사아역/)
  await page.locator('button.route-row', { hasText: '1호선 가나역' }).first().click()
  await expect(card.getByRole('heading', { name: '고른 경로로 바로 탑승' })).toBeVisible()
  await expect(card).toContainText(/1호선\s*가나역/)
})

test('마지막 하차역: 더 자주 탄 경로가 있어도 방금 내린 역에서 출발하는 경로를 먼저 추천한다', async ({ page }) => {
  await at(page)
  const h = history()
  for (const date of ['2026-02-24', '2026-03-03']) h.trips.push(fakeTrip({ date, line: '3호선', boardPlace: '하늘역', alightPlace: '가나역', boardTime: '19:00', alightTime: '19:30' }))
  // 처음 타 본 구간이라 이어 탄 이력(바로 갈아타기)은 없다
  h.trips.push(fakeTrip({ date: '2026-03-09', line: '4호선', boardPlace: '바다역', alightPlace: '하늘', boardTime: '08:00', alightTime: '08:30' }))
  await restoreBackup(page, h)
  await gotoApp(page, 'quick')
  const card = page.getByRole('region', { name: '바로 탑승' })
  await expect(card).toContainText(/3호선\s*하늘역 → 가나역/)
  await expect(card).toContainText('마지막 하차역에서 출발')
  await expect(page.locator('button.route-row').first()).toContainText('하늘역')
  await expectLayoutOk(page, '마지막 하차역 추천')
})

test('마지막 하차역: 아침에 내렸어도 저녁에 그 역에서 출발하는 경로를 추천하고, 하차역이 비어 있으면 적을 곳을 알려 준다', async ({ page }) => {
  await at(page, '2026-03-09T19:16:00+09:00')
  const h = history()
  for (const date of ['2026-02-24', '2026-03-03']) h.trips.push(fakeTrip({ date, line: '2호선', boardPlace: '사아역', alightPlace: '다라역', boardTime: '19:00', alightTime: '19:14' }))
  const morning = fakeTrip({ date: '2026-03-09', line: '2호선', boardPlace: '다라역', alightPlace: '사아역 2번 출구', boardTime: '08:36', alightTime: '08:50' })
  await restoreBackup(page, { ...h, trips: [...h.trips, morning] })
  await gotoApp(page, 'quick')
  const card = page.getByRole('region', { name: '바로 탑승' })
  await expect(card).toContainText(/2호선\s*사아역 → 다라역/)
  await expect(card).toContainText('마지막 하차역에서 출발')
  await expect(page.getByRole('link', { name: '하차 장소 적기' })).toHaveCount(0)

  await restoreBackup(page, { trips: [fakeTrip({ ...morning, id: 'no-alight', alightPlace: null, boardTime: '09:00', alightTime: '09:10' })] })
  await gotoApp(page, 'quick')
  await expect(page.getByRole('link', { name: '하차 장소 적기' })).toBeVisible()
  await expectLayoutOk(page, '하차 장소 안내')
  await page.getByRole('link', { name: '하차 장소 적기' }).click()
  await expect(page).toHaveURL(/#\/trip\/no-alight/)
})

test('빠른 기록은 지금 가장 추천하는 경로의 교통수단으로 시작하고, 직접 바꾸면 그대로 둔다', async ({ page }) => {
  await at(page, '2026-03-09T19:16:00+09:00')
  const h = history()
  for (const date of ['2026-02-24', '2026-03-02', '2026-03-03']) h.trips.push(fakeTrip({ date, mode: 'bus', line: '77', boardPlace: '사아역 정류장', alightPlace: '별빛마을', boardTime: '19:10', alightTime: '19:30' }))
  await restoreBackup(page, h)
  await gotoApp(page, 'quick')
  const mode = page.getByRole('group', { name: '교통수단' })
  await expect(mode.getByRole('button', { name: '버스' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('region', { name: '바로 탑승' })).toContainText(/77\s*사아역 정류장 → 별빛마을/)
  await mode.getByRole('button', { name: '지하철' }).click()
  await expect(page.getByRole('region', { name: '바로 탑승' })).toContainText(/호선/)
  await expect(mode.getByRole('button', { name: '지하철' })).toHaveAttribute('aria-pressed', 'true')
})

test('기록이 없으면 바로 탑승 카드를 보여 주지 않는다', async ({ page }) => {
  await gotoApp(page, 'quick')
  await expect(page.getByRole('button', { name: '지금 탑승' })).toBeVisible()
  await expect(page.getByRole('region', { name: '바로 탑승' })).toHaveCount(0)
})

test('하차를 잊은 탑승: 지금 시각을 하차로 찍지 않고, 실제 시각을 고르거나 모르는 채로 마친다', async ({ page }) => {
  await at(page)
  const forgotten = () => fakeTrip({ date: '2026-03-08', line: '1호선', boardPlace: '가나역', alightPlace: '다라역', boardTime: '18:00', ongoing: true })
  const a = forgotten()
  await restoreBackup(page, { trips: [a] })
  await gotoApp(page, 'quick')
  await expect(page.getByRole('alert')).toContainText('하차를 잊으셨나요?')
  await expect(page.getByText(/14시간 35분 경과/)).toBeVisible()
  await page.getByRole('button', { name: '하차', exact: true }).click()
  await page.getByRole('button', { name: '시각 모름으로 완료' }).click()
  await expect(page.getByRole('heading', { name: '빠른 기록' })).toBeVisible()
  expect((await readDb<Trip>(page, 'trips')).find((t) => t.id === a.id)).toMatchObject({ ongoing: false, alightTime: null, alightPlace: '다라역' })

  const b = { ...forgotten(), boardTime: '18:10' }
  await restoreBackup(page, { trips: [b] })
  await gotoApp(page, 'quick')
  await page.getByRole('button', { name: '하차', exact: true }).click()
  await setTime(page, '하차 시각', '18:45')
  await page.getByRole('button', { name: '하차 완료' }).click()
  await expect(page.getByRole('heading', { name: '빠른 기록' })).toBeVisible()
  expect((await readDb<Trip>(page, 'trips')).find((t) => t.id === b.id)).toMatchObject({ ongoing: false, alightTime: '18:45' })
})

test('하루 기록은 한 번에 지금 시각을 남기고 되돌릴 수 있으며, 삭제한 기록도 되돌린다', async ({ page }) => {
  await at(page)
  await gotoApp(page)
  await page.getByRole('button', { name: '집 출발 지금' }).click()
  await expect(page.getByRole('button', { name: /^집 출발 (시간|오전)/ })).toContainText('오전 08:35')
  expect((await readDb<{ homeDepart: string }>(page, 'days'))[0].homeDepart).toBe('08:35')
  await page.getByRole('button', { name: '실행 취소' }).click()
  await expect(page.getByRole('button', { name: '집 출발 지금' })).toBeVisible()

  const t = fakeTrip({ date: '2026-03-09', line: '1호선', boardTime: '08:00', initialSeat: 'standing' })
  const e = fakeEvent(t.id, { time: '08:10' })
  await restoreBackup(page, { trips: [t], seatEvents: [e] })
  await gotoApp(page, `trip/${t.id}`)
  page.on('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: '기록 삭제' }).click()
  await expect(page.getByText('삭제했습니다')).toBeVisible()
  expect(await readDb(page, 'trips')).toHaveLength(0)
  await page.getByRole('button', { name: '실행 취소' }).click()
  await expect(page.locator('.card', { hasText: '1호선' })).toBeVisible()
  expect((await readDb<SeatEvent>(page, 'seatEvents')).map((x) => x.id)).toEqual([e.id])
})

test('통학 결산: 유형·배지·학기 전환·이미지 저장', async ({ page }) => {
  await at(page)
  await restoreBackup(page, history())
  await gotoApp(page, 'stats')
  // 통계는 앉아서 갔는지부터: 12번 중 처음부터 6번, 도중에 5번, 끝까지 서서 1번
  await expect(page.locator('.outcome-key')).toContainText(/처음부터 앉음50%6번.*도중에 앉음42%5번.*끝까지 서서8%1번/)
  await page.getByRole('link', { name: /통학 결산 보기/ }).click()
  await expect(page.getByRole('heading', { name: '통학 결산' })).toBeVisible()
  // 6일 × (30분 + 14분) = 264분
  await expect(page.locator('.recap-hero')).toContainText('4시간')
  await expect(page.locator('.recap-hero')).toContainText('6일 동안 12번 탑승')
  await expect(page.locator('.recap-type')).toContainText('반반 승부사')
  await expect(page.locator('.recap-badges .is-earned')).toHaveText([/10번 클럽/])
  await page.getByRole('button', { name: '2026년 1학기' }).click()
  await expect(page.locator('.recap-type')).toContainText('떠오르는 통학러')
  await expect(page.locator('.recap-hero')).toContainText('2일 동안 4번 탑승')
  await expectLayoutOk(page, '결산')
  await expectNoSeriousA11y(page, '결산')
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: '결산 이미지 저장·공유' }).click()
  expect((await dl).suggestedFilename()).toBe('transitlog-recap.png')
})

test.describe('어두운 테마', () => {
  test.use({ colorScheme: 'dark' })
  test('기기 설정을 따르고, 모든 주요 화면의 명암비가 충분하며, 고른 테마는 새로고침 후에도 유지된다', async ({ page }) => {
    await at(page)
    await restoreBackup(page, history())
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    for (const hash of ['', 'quick', 'day/2026-03-02', 'search', 'stats', 'stats?view=flow', 'stats?view=calendar', 'recap', 'settings', 'trip/new']) {
      await gotoApp(page, hash)
      await expect(page.locator('main h1')).toBeVisible()
      await expectNoSeriousA11y(page, `dark ${hash}`)
    }
    await gotoApp(page, 'settings')
    await page.getByRole('button', { name: '밝게' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  })
})

test('첫 화면에서 바로 타고, 타는 동안에는 진행 중인 탑승으로 이어진다', async ({ page }) => {
  await at(page, '2026-03-09T08:02:00+09:00')
  await restoreBackup(page, history())
  await gotoApp(page, '')
  await page.getByRole('region', { name: '바로 탑승' }).getByRole('button', { name: '앉아서 바로 탑승' }).click()
  await expect(page.getByRole('heading', { name: '탑승 중' })).toBeVisible()
  const t = (await readDb<Trip>(page, 'trips')).find((x) => x.ongoing)!
  expect(t).toMatchObject({ line: '1호선', boardPlace: '가나역', alightPlace: '다라역', boardTime: '08:02', initialSeat: 'seated', crowding: null, waitOrder: null })

  // 좌석·하차 버튼은 스크롤하지 않아도 화면 아래에 보인다
  for (const name of ['앉았다', '일어섰다', '하차']) await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  await expectLayoutOk(page, '탑승 중')
  await expectNoSeriousA11y(page, '탑승 중')

  await gotoApp(page, '')
  const live = page.locator('a.live-card')
  await expect(live).toContainText('가나역 → 다라역')
  await expect(live).toContainText('앉아 있음')
  await expect(page.getByRole('region', { name: '바로 탑승' })).toHaveCount(0)
  await expectNoSeriousA11y(page, '오늘 · 탑승 중')
  await live.click()
  await expect(page.getByRole('heading', { name: '탑승 중' })).toBeVisible()
})

test('기록이 하나도 없으면 첫 화면이 시작 방법과 기록 버튼을 보여 준다', async ({ page }) => {
  await gotoApp(page, '')
  await expect(page.getByText('탈 때 한 번, 내릴 때 한 번.')).toBeVisible()
  await expectLayoutOk(page, '첫 화면')
  await expectNoSeriousA11y(page, '첫 화면')
  await page.getByRole('link', { name: '탑승 기록하기' }).click()
  await expect(page.getByRole('button', { name: '지금 탑승' })).toBeVisible()
})
