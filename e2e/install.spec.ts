import { expect, test, type Page } from '@playwright/test'
import { expectLayoutOk, expectNoSeriousA11y, gotoApp, recordRide } from './fixtures'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const pop = (page: Page) => page.getByRole('dialog', { name: '앱으로 설치해서 써 보세요' })

/** 자동 테스트 브라우저는 설치 신호를 보내지 않으므로 흉내 낸다. 설치 창을 연 횟수는 window.prompted 에 남는다 */
async function offerInstall(page: Page, outcome: 'accepted' | 'dismissed' = 'accepted') {
  await page.evaluate((result) => {
    const w = window as unknown as { prompted?: number }
    w.prompted ??= 0
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => void w.prompted!++,
      userChoice: Promise.resolve({ outcome: result }),
    })
    window.dispatchEvent(e)
  }, outcome)
}
const prompted = (page: Page) => page.evaluate(() => (window as unknown as { prompted?: number }).prompted)

test.describe('첫 방문 설치 안내', () => {
  test('설치할 수 있으면 안내가 뜨고, 설치를 누르면 설치 창이 한 번 열린다', async ({ page }) => {
    await gotoApp(page)
    await expect(pop(page)).toHaveCount(0)
    await offerInstall(page)
    await expect(pop(page)).toBeVisible()
    await expectLayoutOk(page, '설치 안내')
    await page.waitForTimeout(400) // 나타나는 동작이 끝난 뒤 색 대비를 잰다
    await expectNoSeriousA11y(page, '설치 안내')
    await pop(page).getByRole('button', { name: '설치' }).click()
    await expect(pop(page)).toHaveCount(0)
    expect(await prompted(page)).toBe(1)
    await gotoApp(page, 'settings')
    await expect(page.getByRole('heading', { name: '앱으로 설치' })).toHaveCount(0)
  })

  test('나중에를 누르면 다시 뜨지 않고, 설정에서 설치할 수 있다', async ({ page }) => {
    await gotoApp(page)
    await offerInstall(page)
    await pop(page).getByRole('button', { name: '나중에' }).click()
    await expect(pop(page)).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('navigation', { name: '주요 메뉴' })).toBeVisible()
    await offerInstall(page, 'dismissed')
    await gotoApp(page, 'settings')
    const button = page.getByRole('button', { name: '홈 화면에 설치' })
    await button.click()
    await expect(button).toHaveCount(0)
    expect(await prompted(page)).toBe(1)
    await expect(page.getByRole('heading', { name: '앱으로 설치' })).toBeVisible()
    await page.getByRole('link', { name: '오늘' }).click()
    await offerInstall(page)
    await expect(page.getByRole('link', { name: '탑승 기록하기' })).toBeVisible()
    await expect(pop(page)).toHaveCount(0)
  })

  test('예시 기록을 둘러볼 때는 뜨지 않는다', async ({ page }) => {
    await page.goto('./?demo')
    await expect(page.getByText('예시 기록을 둘러보는 중이에요.')).toBeVisible()
    await offerInstall(page)
    await expect(page.getByRole('button', { name: '서서 바로 탑승' })).toBeVisible()
    await expect(pop(page)).toHaveCount(0)
  })

  test.describe('iPhone', () => {
    test.use({ userAgent: IPHONE })
    test('추가하는 방법을 안내하고, 이미 기록이 있으면 설정에서 백업과 함께 알린다', async ({ page }) => {
      await gotoApp(page)
      await expect(pop(page)).toContainText('홈 화면에 추가')
      await expect(pop(page).getByRole('button', { name: '설치' })).toHaveCount(0)
      await recordRide(page, { line: '1호선', board: '가역', alight: '나역' })
      await gotoApp(page)
      await expect(page.locator('.card', { hasText: '가역 → 나역' })).toBeVisible()
      await expect(pop(page)).toHaveCount(0)
      await gotoApp(page, 'settings')
      await expect(page.getByText('먼저 백업 파일로 저장한 뒤')).toBeVisible()
    })
  })
})
