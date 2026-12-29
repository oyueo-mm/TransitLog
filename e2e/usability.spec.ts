import { expect, test } from '@playwright/test'
import { expectLayoutOk, expectNoSeriousA11y, fakeTrip, gotoApp, readDb, restoreBackup } from './fixtures'

const NOW = new Date('2026-03-09T08:10:00+09:00') // 월요일
/** 같은 요일·시간대에 자주 탄 경로 A(3번)와 B(2번) */
const seed = () => [
  ...['2026-02-16', '2026-02-23', '2026-03-02'].map((date) => fakeTrip({ date, line: '1호선', boardPlace: '고래언덕역', alightPlace: '별사탕역', boardTime: '08:10', alightTime: '08:40', initialSeat: 'standing' })),
  ...['2026-02-23', '2026-03-02'].map((date) => fakeTrip({ date, line: '2호선', boardPlace: '유성우역', alightPlace: '달토끼대역', boardTime: '08:15', alightTime: '08:45', initialSeat: 'seated' })),
]

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW)
  await restoreBackup(page, { trips: seed() })
})

test('잘못 누른 바로 탑승을 실행 취소로 되돌린다', async ({ page }) => {
  await gotoApp(page)
  await page.getByRole('button', { name: '서서 바로 탑승' }).click()
  await expect(page.getByRole('heading', { name: '탑승 중' })).toBeVisible()
  await page.getByRole('button', { name: '실행 취소' }).click()
  await expect(page.getByRole('heading', { name: '빠른 기록' })).toBeVisible()
  expect(await readDb(page, 'trips')).toHaveLength(5)
})

test('다른 경로로 타기는 방금 지나친 추천을 빼고 보여 주며, 고르면 탑승 버튼이 바로 보인다', async ({ page }) => {
  await gotoApp(page)
  await expect(page.locator('.express')).toContainText('고래언덕역')
  await page.getByRole('link', { name: /다른 경로로 타기/ }).click()
  await expect(page.locator('.express')).toHaveCount(0)
  const row = page.locator('.route-row', { hasText: '유성우역' })
  await expect(row).toBeVisible()
  await expect(page.locator('.route-row', { hasText: '고래언덕역→별사탕역' })).toHaveCount(0)
  await row.click()
  await expect(page.locator('.express')).toContainText('유성우역')
  await expect(page.getByRole('button', { name: '앉아서 바로 탑승' })).toBeInViewport()
  await page.getByRole('button', { name: '앉아서 바로 탑승' }).click()
  await expect(page.getByRole('heading', { name: '탑승 중' })).toBeVisible()
  const trips = await readDb<{ ongoing: boolean; line: string; initialSeat: string }>(page, 'trips')
  expect(trips.find((t) => t.ongoing)).toMatchObject({ line: '2호선', initialSeat: 'seated' })
})

test('검색은 결과가 첫 화면에 보이고, 필터를 접어도 걸린 조건을 칩으로 보고 풀 수 있다', async ({ page }) => {
  await gotoApp(page, 'search')
  await expect(page.locator('.result-item').first()).toBeInViewport()
  await page.getByRole('button', { name: /^필터/ }).click()
  await page.getByRole('button', { name: /상세 조건/ }).click()
  await page.getByLabel('탑승 시 좌석').getByRole('combobox').selectOption({ label: '서서 탑승' })
  await page.getByLabel('소요 시간 최소').fill('10')
  await page.getByRole('button', { name: '3건 보기' }).click()
  await expect(page.locator('#search-filters')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '필터 2' })).toBeVisible()
  await expectLayoutOk(page, '필터를 접은 검색')
  await expectNoSeriousA11y(page, '필터를 접은 검색')
  await page.getByRole('button', { name: '서서 탑승 조건 해제' }).click()
  await expect(page.locator('.result-item')).toHaveCount(5)
  await page.getByRole('button', { name: '조건 초기화' }).click()
  await expect(page.getByRole('button', { name: '필터', exact: true })).toBeVisible()
})

test('기록 편집: 바꾼 내용이 있을 때만 나가기 전에 묻는다', async ({ page }) => {
  await gotoApp(page, 'day/2026-03-02')
  const open = () => page.locator('.trip-card').first().click()
  await open()
  await page.getByRole('button', { name: '취소', exact: true }).click() // 바꾼 것이 없으면 묻지 않는다
  await expect(page).toHaveURL(/#\/day\/2026-03-02/)
  await open()
  await page.getByLabel('비고').fill('적던 내용')
  page.once('dialog', (d) => void d.dismiss())
  await page.getByRole('button', { name: '취소', exact: true }).click()
  await expect(page.getByLabel('비고')).toHaveValue('적던 내용')
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: '취소', exact: true }).click()
  await expect(page).toHaveURL(/#\/day\/2026-03-02/)
})

test('날짜를 넘겨 봐도 뒤로 가기 한 번이면 달력으로 돌아간다', async ({ page }) => {
  await gotoApp(page, 'stats?view=calendar')
  await page.getByRole('button', { name: /3월 2일/ }).click()
  await page.getByRole('button', { name: '전날' }).click()
  await page.getByRole('button', { name: '전날' }).click()
  await expect(page.getByRole('heading', { name: /2월 28일/ })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: '캘린더' })).toBeVisible()
})
