import { expect, test, type Page } from '@playwright/test'
import { expectLayoutOk, expectNoSeriousA11y, fakeTrip, gotoApp, readDb, restoreBackup, selectLine, setTime, timeOut, timeToggle } from './fixtures'

interface TripRow {
  id: string
  kind: string
  mode: string
  ongoing: boolean
  line: string | null
  boardPlace: string | null
  alightPlace: string | null
  boardTime: string | null
  alightTime: string | null
  initialSeat: string | null
  seatLogComplete: boolean | null
  crowding: string | null
  note: string | null
  car: number | null
  trainDestination: string | null
}

/** 기기 시각을 고정한다 (한국 시간) */
async function freeze(page: Page, iso: string) {
  await page.clock.setFixedTime(new Date(iso))
}

const kindSeg = (page: Page) => page.getByRole('group', { name: '기록 종류' })

test.describe('빠른 기록 — 관찰', () => {
  test('기본은 탑승이고, 관찰로 바꾸면 좌석·하차 입력이 사라진다', async ({ page }) => {
    await gotoApp(page, 'quick')
    await expect(kindSeg(page).getByRole('button', { name: '탑승', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: '지금 탑승' })).toBeVisible()
    await expect(page.getByRole('group', { name: '지금 좌석 상태' })).toBeVisible()

    await kindSeg(page).getByRole('button', { name: '관찰', exact: true }).click()
    await expect(page.getByRole('button', { name: '관찰 기록 저장' })).toBeVisible()
    await expect(page.getByRole('button', { name: '지금 탑승' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '하차 기록 없이 저장' })).toHaveCount(0)
    await expect(page.getByRole('group', { name: '지금 좌석 상태' })).toHaveCount(0)
    await expect(page.getByLabel('하차역 직접 입력')).toHaveCount(0)
    await expect(page.getByRole('group', { name: '관찰역 추천' }).or(page.getByLabel('관찰역 직접 입력'))).not.toHaveCount(0)
  })

  test('관찰 기록은 현재 시각으로 저장되고 좌석·하차 값이 없으며, 연속 관찰에서 노선과 장소가 유지된다', async ({ page }) => {
    await freeze(page, '2026-03-02T14:37:00+09:00')
    await gotoApp(page, 'quick')
    await kindSeg(page).getByRole('button', { name: '관찰', exact: true }).click()
    await selectLine(page, '1호선')
    await page.getByLabel('관찰역 직접 입력').fill('가역')
    await page.getByRole('button', { name: '혼잡', exact: true }).click()
    await page.getByLabel('비고').fill('첫 관찰')
    await page.getByRole('button', { name: '관찰 기록 저장' }).click()
    await expect(page.getByText('관찰 기록을 저장했습니다')).toBeVisible()

    // 저장 후: 노선·장소는 남고, 혼잡도·비고는 비워진다
    await expect(page.getByRole('group', { name: '노선 선택' }).getByRole('button', { name: '1호선', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('관찰역 직접 입력')).toHaveValue('가역')
    await expect(page.getByLabel('비고')).toHaveValue('')

    // 과거 시각을 직접 지정하면 그 값을 보존한다
    await page.getByRole('group', { name: '관찰 시각 설정' }).getByRole('button', { name: '수정' }).click()
    await setTime(page, '관찰 시각', '08:15')
    await page.getByRole('button', { name: '관찰 기록 저장' }).click()

    const rows = (await readDb<TripRow>(page, 'trips')).sort((a, b) => a.boardTime!.localeCompare(b.boardTime!))
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({
      kind: 'observed',
      ongoing: false,
      line: '1호선',
      boardPlace: '가역',
      boardTime: '14:37',
      alightTime: null,
      alightPlace: null,
      initialSeat: null,
      seatLogComplete: null,
      crowding: 'crowded',
      note: '첫 관찰',
    })
    expect(rows[0]).toMatchObject({ kind: 'observed', boardTime: '08:15', note: null, crowding: null })
    expect(await readDb(page, 'seatEvents')).toHaveLength(0)

    // 탑승 횟수에는 들어가지 않는다
    await gotoApp(page, 'stats')
    await expect(page.getByText('이 기간에 탑승 기록이 없습니다')).toBeVisible()
  })

  test('자주 탄 경로보다 관찰 시각의 시간대에 맞는 곳을 추천하고, 시각을 바꾸면 다시 고른다', async ({ page }) => {
    await freeze(page, '2026-03-09T18:30:00+09:00')
    const morning = Array.from({ length: 8 }, () => fakeTrip({ date: '2026-03-04', line: '1호선', boardPlace: '가역', alightPlace: '다역', boardTime: '08:00' }))
    const evening = fakeTrip({ date: '2026-03-02', kind: 'observed', line: '2호선', boardPlace: '나역', boardTime: '18:20' })
    await restoreBackup(page, { trips: [...morning, evening] })
    await gotoApp(page, 'quick')
    const rows = page.locator('.route-row')
    await expect(rows.first()).toContainText('가역→다역')
    await kindSeg(page).getByRole('button', { name: '관찰', exact: true }).click()
    await expect(page.getByRole('heading', { name: '이 시간대 추천' })).toBeVisible()
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('2호선 나역')
    await expect(rows).toContainText('같은 요일·시간대 · 관찰 1회')

    await page.getByRole('group', { name: '관찰 시각 설정' }).getByRole('button', { name: '수정' }).click()
    await setTime(page, '관찰 시각', '08:10')
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('1호선 가역')
    await rows.click()
    await expect(page.getByLabel('관찰역 직접 입력')).toHaveValue('가역')
    await page.getByRole('button', { name: '관찰 기록 저장' }).click()
    await expect(page.getByText('관찰 기록을 저장했습니다')).toBeVisible()
    const saved = (await readDb<TripRow>(page, 'trips')).find((t) => t.kind === 'observed' && t.boardTime === '08:10')
    expect(saved).toMatchObject({ line: '1호선', boardPlace: '가역', alightPlace: null, crowding: null })
  })

  test('버스 관찰도 저장된다', async ({ page }) => {
    await gotoApp(page, 'quick')
    await kindSeg(page).getByRole('button', { name: '관찰', exact: true }).click()
    await page.getByRole('group', { name: '교통수단' }).getByRole('button', { name: '버스' }).click()
    await page.getByLabel('버스 번호 직접 입력').fill('100')
    await page.getByLabel('관찰정류장 직접 입력').fill('가정류장')
    await page.getByRole('button', { name: '관찰 기록 저장' }).click()
    await expect(page.getByText('관찰 기록을 저장했습니다')).toBeVisible()
    const rows = await readDb<TripRow>(page, 'trips')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'observed', mode: 'bus', line: '100', boardPlace: '가정류장', ongoing: false })
  })

  test('탑승 기능은 그대로 동작한다', async ({ page }) => {
    await gotoApp(page, 'quick')
    await selectLine(page, '1호선')
    await page.getByLabel('승차역 직접 입력').fill('가역')
    await page.getByRole('button', { name: '지금 탑승' }).click()
    await expect(page.getByRole('heading', { name: '탑승 중' })).toBeVisible()
    const rows = await readDb<TripRow>(page, 'trips')
    expect(rows[0]).toMatchObject({ kind: 'ride', ongoing: true })
  })

  for (const width of [320, 360, 390]) {
    test(`${width}px 에서 관찰 화면이 깨지지 않는다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await gotoApp(page, 'quick')
      await kindSeg(page).getByRole('button', { name: '관찰', exact: true }).click()
      await selectLine(page, '1호선')
      await expectLayoutOk(page, `관찰 ${width}px`)
      await expectNoSeriousA11y(page, `관찰 ${width}px`)
    })
  }
})

test.describe('시각 입력 — 지금 버튼', () => {
  test('기록 추가 화면에서 펼치지 않고 ‘지금’을 누르면 현재 시각(24시간 저장)이 들어가고, 이후 수정할 수 있다', async ({ page }) => {
    await freeze(page, '2026-03-02T14:37:00+09:00')
    await gotoApp(page, 'trip/new')
    await page.getByRole('group', { name: '기록 종류' }).getByRole('button', { name: '관찰만' }).click()
    await expect(timeOut(page, '관찰 시각')).toHaveText('시간 입력 +')
    await expect(timeToggle(page, '관찰 시각')).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: '관찰 시각 지금', exact: true }).click()
    await expect(timeOut(page, '관찰 시각')).toHaveText('오후 02:37')
    await expect(timeToggle(page, '관찰 시각')).toHaveAttribute('aria-expanded', 'false') // 펼쳐지지 않음

    // 눌러도 수동 수정이 가능하다
    await setTime(page, '관찰 시각', '07:05')
    await expect(timeOut(page, '관찰 시각')).toHaveText('오전 07:05')
    // 펼친 편집기 안의 ‘지금’은 초안에만 적용되고 완료해야 반영된다
    await timeToggle(page, '관찰 시각').click()
    await page.getByRole('group', { name: '관찰 시각', exact: true }).getByRole('button', { name: '지금', exact: true }).click()
    await expect(timeOut(page, '관찰 시각')).toHaveText('오전 07:05')
    await page.getByRole('button', { name: '관찰 시각 완료', exact: true }).click()
    await expect(timeOut(page, '관찰 시각')).toHaveText('오후 02:37')
    await page.getByRole('button', { name: '저장', exact: true }).click()
    const rows = await readDb<TripRow>(page, 'trips')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'observed', boardTime: '14:37' })
  })

  test('자정 경계: 00:05 는 오전 12:05, 12:00 은 오후 12:00, 버튼을 누를 때마다 시각을 다시 읽는다', async ({ page }) => {
    await freeze(page, '2026-03-03T00:05:00+09:00')
    await gotoApp(page, 'trip/new')
    await page.getByRole('button', { name: '승차 시각 지금', exact: true }).click()
    await expect(timeOut(page, '승차 시각')).toHaveText('오전 12:05')
    await freeze(page, '2026-03-03T12:00:00+09:00')
    await page.getByRole('button', { name: '승차 시각 지금', exact: true }).click()
    await expect(timeOut(page, '승차 시각')).toHaveText('오후 12:00')
    await page.getByRole('button', { name: '저장', exact: true }).click()
    expect((await readDb<TripRow>(page, 'trips'))[0].boardTime).toBe('12:00')
  })

  test('기존 기록을 열기만 해서는 시각이 바뀌지 않는다', async ({ page }) => {
    const t = fakeTrip({ kind: 'observed', line: '1호선', boardPlace: '가역', boardTime: '09:10' })
    await restoreBackup(page, { trips: [t] })
    await gotoApp(page, `trip/${t.id}`)
    await expect(timeOut(page, '관찰 시각')).toHaveText('오전 09:10')
    await page.getByRole('button', { name: '저장', exact: true }).click()
    const rows = await readDb<TripRow>(page, 'trips')
    expect(rows[0].boardTime).toBe('09:10')
  })

  test('320px 에서 ‘지금’ 버튼이 요약과 겹치거나 잘리지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 })
    await gotoApp(page, 'trip/new')
    await expectLayoutOk(page, '지금 버튼 320px')
    const sum = (await timeToggle(page, '승차 시각').boundingBox())!
    const now = (await page.getByRole('button', { name: '승차 시각 지금', exact: true }).boundingBox())!
    expect(sum.x + sum.width).toBeLessThanOrEqual(now.x + 1)
    expect(now.width).toBeGreaterThanOrEqual(44)
  })
})

test.describe('아이콘', () => {
  for (const width of [320, 360, 390]) {
    test(`${width}px: 하단 메뉴는 SVG 아이콘이고 글자와 겹치지 않으며 터치 영역이 충분하다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await gotoApp(page, '')
      const items = page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link')
      await expect(items).toHaveCount(5)
      for (let i = 0; i < 5; i++) {
        const it = items.nth(i)
        await expect(it.locator('svg')).toHaveCount(1)
        expect(await it.locator('.nav-icon').innerText()).toBe('') // 이모지 문자 없음
        const box = (await it.boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        const icon = (await it.locator('svg').boundingBox())!
        const label = (await it.locator('.nav-label').boundingBox())!
        expect(icon.y + icon.height).toBeLessThanOrEqual(label.y + 1)
      }
      await expectLayoutOk(page, `메뉴 ${width}px`)
    })
  }
})
