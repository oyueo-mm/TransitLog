import { expect, test, type Page } from '@playwright/test'
import { expectLayoutOk, expectNoSeriousA11y, fakeTrip, gotoApp, readDb, restoreBackup } from './fixtures'
import type { Trip } from '../src/domain/types'

const at = (page: Page, hm: string) => page.clock.setFixedTime(new Date(`2026-03-09T${hm}:00+09:00`))
const riding = () => fakeTrip({ date: '2026-03-09', line: '1호선', boardPlace: '가나역', alightPlace: '다라역', boardTime: '08:00', ongoing: true, initialSeat: 'standing' })
const past = () => ['02', '03', '04', '05'].map((d) => fakeTrip({ date: `2026-03-${d}`, line: '1호선', boardPlace: '가나역', alightPlace: '다라역', boardTime: '08:00', alightTime: '08:30', initialSeat: 'standing' }))
const trip = async (page: Page, id: string) => (await readDb<Trip>(page, 'trips')).find((t) => t.id === id)!

test.describe('하차 알림', () => {
  test('예상 시각이 되면 진동하고, 지나서 열면 예상 시각으로 마칠 수 있으며 되돌릴 수 있다', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { buzzed: unknown[] }
      w.buzzed = []
      Object.defineProperty(navigator, 'vibrate', { value: (p: unknown) => w.buzzed.push(p) })
    })
    const long = () => page.evaluate(() => (window as unknown as { buzzed: unknown[] }).buzzed.filter(Array.isArray).length)
    await at(page, '08:29')
    const a = riding()
    await restoreBackup(page, { trips: [...past(), a] })
    await gotoApp(page, 'quick')
    await expect(page.locator('.alight-row')).toContainText('08:30쯤 하차 예상')
    await expect(page.locator('.notice.due')).toHaveCount(0)
    expect(await long()).toBe(0)

    await at(page, '08:31')
    await page.reload()
    await expect(page.locator('.notice.due')).toContainText('보통 08:30쯤 다라역에서 내렸어요')
    await expect.poll(long).toBe(1)
    await expectLayoutOk(page, '하차 예상')
    await expectNoSeriousA11y(page, '하차 예상')
    // 새로고침해도 같은 알림을 되풀이하지 않는다
    await page.reload()
    await expect(page.locator('.notice.due')).toBeVisible()
    expect(await long()).toBe(0)

    await page.getByRole('button', { name: '08:30에 내렸어요' }).click()
    await expect.poll(async () => (await trip(page, a.id)).alightTime).toBe('08:30')
    await page.getByRole('button', { name: '실행 취소' }).click()
    await expect(page.getByRole('heading', { name: '탑승 중' })).toBeVisible()
    expect(await trip(page, a.id)).toMatchObject({ ongoing: true, alightTime: null })
  })

  test('지하철은 반대 방향으로 한 번만 탔어도 비슷한 구간 기준으로 예상한다', async ({ page }) => {
    await at(page, '08:10')
    const back = fakeTrip({ date: '2026-03-06', line: '1호선', boardPlace: '다라역', alightPlace: '가나역', boardTime: '18:00', alightTime: '18:30' })
    await restoreBackup(page, { trips: [back, riding()] })
    await gotoApp(page, 'quick')
    await expect(page.locator('.alight-row')).toContainText('08:30쯤 하차 예상 · 비슷한 구간 기준')
    await expectLayoutOk(page, '비슷한 구간 예상')
    await at(page, '08:31')
    await page.reload()
    await expect(page.locator('.notice.due')).toContainText('비슷한 구간 기록으로는 08:30쯤 다라역에 도착해요')
    await expectLayoutOk(page, '비슷한 구간 하차 확인')
    await page.screenshot({ path: test.info().outputPath('similar.png') })
  })

  test('타는 동안 알림창에 남고, 알림의 버튼을 누른 시각으로 하차한다', async ({ page }) => {
    // 테스트용 Chromium(headless shell)은 알림을 항상 거부하므로 표시·조회만 기록기로 바꾼다
    await page.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
      let list: Array<{ title: string; body?: string; close: () => void }> = []
      ServiceWorkerRegistration.prototype.showNotification = async (title, o) => {
        const n = { title, body: o?.body, close: () => void (list = list.filter((x) => x !== n)) }
        list = [n]
      }
      ServiceWorkerRegistration.prototype.getNotifications = async () => list as unknown as Notification[]
    })
    await at(page, '08:10')
    const a = riding()
    await restoreBackup(page, { trips: [...past(), a] })
    await gotoApp(page, 'quick')
    const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body]))
    await expect.poll(shown).toEqual([['탑승 중', '1호선 가나역 → 다라역 · 08:30쯤 하차 예상']])
    // 다른 화면을 보고 있어도 알림에서 온 요청으로 하차한다
    await gotoApp(page, 'stats')
    await page.evaluate((id) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'ride', hash: `#/quick?alight=${id}&at=08:27` } })), a.id)
    await expect.poll(async () => trip(page, a.id)).toMatchObject({ ongoing: false, alightTime: '08:27', alightPlace: '다라역' })
    await expect(page).toHaveURL(/#\/quick$/)
    await expect.poll(shown).toEqual([])
  })

  test('서비스 워커가 알림 버튼을 처리해 앱에 누른 시각을 넘긴다', async ({ page, context }) => {
    await gotoApp(page, '')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    // 듣기 시작한 것을 확인하고 나서 알림을 누른다. 기다리지 않으면 메시지가 먼저 지나가 버릴 수 있다
    await page.evaluate(() => {
      const w = window as unknown as { rideHash: Promise<string> }
      w.rideHash = new Promise((r) => navigator.serviceWorker.addEventListener('message', (e) => e.data?.type === 'ride' && r(e.data.hash)))
    })
    const sw = context.serviceWorkers()[0]
    await sw.evaluate(() => {
      const e = Object.assign(new Event('notificationclick'), { action: 'alight', notification: { data: { type: 'ride', id: 'x1' }, close() {} }, waitUntil: (p: Promise<unknown>) => void p.catch(() => undefined) })
      self.dispatchEvent(e)
    })
    expect(await page.evaluate(() => (window as unknown as { rideHash: Promise<string> }).rideHash)).toMatch(/^#\/quick\?alight=x1&at=\d\d:\d\d$/)
  })

  test('알림을 끄면 예상 시각이 지나도 울리지 않는다', async ({ page }) => {
    await at(page, '08:31')
    await gotoApp(page, 'settings')
    const group = page.getByRole('group', { name: '하차 알림' })
    await group.getByRole('button', { name: '끄기' }).click()
    await restoreBackup(page, { trips: [...past(), riding()] })
    await gotoApp(page, 'quick')
    await expect(page.locator('.notice.due')).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('transitlog.alightAlert.last'))).toBeNull()
  })
})

test('흐름: 예시 기록에서 갈래를 누르면 횟수를 읽어 주고, 내 기록과 섞이지 않는다', async ({ page }) => {
  await page.goto('./?demo#/stats?view=flow')
  await expect(page.getByRole('heading', { name: '하루의 흐름' })).toBeVisible()
  const route = page.locator('.section', { has: page.getByRole('heading', { name: '길의 흐름' }) })
  await route.locator('.flow-link').last().focus()
  await page.keyboard.press('Enter')
  const label = (await route.locator('.flow-link.is-on').getAttribute('aria-label'))!
  await expect(route.locator('.flow-read strong')).toHaveText(label.split(',')[0])
  const day = page.getByRole('slider').first()
  const before = await day.getAttribute('aria-valuetext')
  await day.press('ArrowLeft')
  expect(await day.getAttribute('aria-valuetext')).not.toBe(before)
  await expectLayoutOk(page, '흐름')
  await expectNoSeriousA11y(page, '흐름')
  await gotoApp(page, '')
  await page.goto('./#/search')
  await page.reload()
  await expect(page.locator('.demo-banner')).toHaveCount(0)
  expect(await readDb(page, 'trips')).toEqual([])
})

test('예전 캘린더 주소와 검색 링크도 새 화면으로 이어진다', async ({ page }) => {
  await gotoApp(page, 'calendar')
  await expect(page).toHaveURL(/#\/stats\?view=calendar/)
  await expect(page.getByRole('button', { name: '캘린더' })).toHaveAttribute('aria-pressed', 'true')
  await gotoApp(page, 'calendar?view=list&boardFrom=08:00&boardTo=09:00')
  await expect(page).toHaveURL(/#\/search\?boardFrom=08/)
  await expect(page.getByTestId('search-panel')).toBeVisible()
})
