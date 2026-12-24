/**
 * README 용 그림. 가상 데이터(지어낸 노선·역)로 앱 화면을 찍고, 휴대폰 틀과 표지를 입혀 저장한다.
 *   npm run build && npx vite preview --port 4173 &   →   node scripts/screenshots.mjs [출력 폴더]
 */
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { demoBackup } from './demo-data.mjs'

const OUT = process.argv[2] ?? 'docs/images'
const BASE = process.env.BASE_URL ?? 'http://localhost:4173/TransitLog/'
const NOW = '2026-12-04T08:40:00+09:00'
const LATER = '2026-12-04T08:55:00+09:00'
mkdirSync(OUT, { recursive: true })

/** [이름, 주소, 화면 위쪽에 맞출 제목] */
const SHOTS = [['quick', 'quick'], ['flow', 'stats?view=flow', '길의 흐름'], ['recap', 'recap']]
const NAMES = ['quick', 'ride', 'flow', 'recap']

const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE || undefined })
const raw = {}

async function capture(scheme) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: scheme, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.clock.setFixedTime(new Date(NOW))
  await page.goto(`${BASE}#/settings`)
  const file = { name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(demoBackup('2026-12-03'))) }
  await page.locator('input[type="file"]').setInputFiles(file)
  await page.getByRole('button', { name: /병합 복원/ }).click()
  await page.getByText(/병합 복원 완료/).waitFor()
  const dark = scheme === 'dark' ? '-dark' : ''
  const shoot = async (name) => (raw[name + dark] = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`)
  for (const [name, hash, target] of SHOTS) {
    await page.goto(`${BASE}#/${hash}`)
    await page.waitForTimeout(700)
    if (name === 'flow') await page.getByRole('button', { name: '달토끼대역에서' }).click() // 갈래가 많은 하굣길
    await page.evaluate((title) => {
      const h = title && [...document.querySelectorAll('h2')].find((x) => x.textContent === title)
      window.scrollTo(0, h ? h.closest('.section').getBoundingClientRect().top + window.scrollY - 16 : 0)
    }, target ?? null)
    await page.waitForTimeout(150)
    await shoot(name)
  }
  // 타고 나서 예상 하차 시각이 지난 화면
  await page.goto(`${BASE}#/quick`)
  await page.getByRole('button', { name: '서서 바로 탑승' }).click()
  await page.getByRole('heading', { name: '탑승 중' }).waitFor()
  await page.clock.setFixedTime(new Date(LATER))
  await page.reload()
  await page.locator('.notice.due').waitFor()
  await page.waitForTimeout(4000) // 안내 문구가 사라질 때까지
  await shoot('ride')
  await ctx.close()
}
await Promise.all([capture('light'), capture('dark')])

const CSS = `
  * { box-sizing: border-box; margin: 0 }
  body { background: transparent; font-family: system-ui, 'Noto Sans KR', sans-serif; width: max-content; word-break: keep-all }
  .phone { border-radius: 46px; padding: 11px; background: #12172a; border: 1.5px solid #4a5478 }
  .phone img { display: block; width: 100%; border-radius: 35px; padding-top: 24px; background: #eff1f5 }
  .phone.dark img { background: #0f1217 }
  .btn { padding: 13px 26px; border-radius: 12px; font-size: 18px; font-weight: 700; color: #fff }
  #hero { position: relative; width: 1280px; height: 600px; overflow: hidden; border-radius: 32px; color: #fff; background: #1b45bd }
  #hero h1 { position: absolute; left: 72px; top: 76px; font-size: 84px; line-height: 1; letter-spacing: -3px; font-weight: 800 }
  #hero p { position: absolute; left: 76px; top: 190px; font-size: 32px; line-height: 1.45; font-weight: 600 }
  #hero svg { position: absolute; inset: 0 }
  #hero .phone { position: absolute; width: 292px }
  #hero text { fill: #fff; font-size: 19px; font-weight: 600 }
`
/** 표지의 노선도: 채운 점은 앉아서, 빈 점은 서서 간 구간 */
const MAP = `<svg width="1280" height="600" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="M-20 460 H470 L620 560 H1300" stroke="#fff" stroke-opacity=".28" stroke-width="12"/>
  <path d="M250 460 H430" stroke="#ffd34d" stroke-width="12"/>
  <g stroke-width="6" fill="#1b45bd" stroke="#fff"><circle cx="100" cy="460" r="12"/></g>
  <g stroke-width="6" fill="#ffd34d" stroke="#fff"><circle cx="250" cy="460" r="12"/><circle cx="430" cy="460" r="12"/></g>
  <g text-anchor="middle"><text x="100" y="426">구름나루역</text><text x="250" y="426">솜이불역</text><text x="430" y="426">별사탕역</text></g>
  <g text-anchor="middle" style="font-weight:400"><text x="100" y="506">서서 탑승</text><text x="250" y="506" style="fill:#ffd34d;font-weight:700">앉았다!</text></g>
</svg>`

const art = await browser.newPage({ viewport: { width: 1320, height: 1000 }, deviceScaleFactor: 2 })
async function save(name, html, selector) {
  await art.setContent(`<style>${CSS}</style>${html}`)
  await art.evaluate(() => Promise.all([...document.images].map((i) => i.decode())))
  await art.locator(selector).screenshot({ path: `${OUT}/${name}.png`, omitBackground: true })
}
const phone = (name, style = '') => `<div class="phone ${name.endsWith('-dark') ? 'dark' : ''}" style="${style}"><img src="${raw[name]}"></div>`

await save('hero', `<div id="hero">${MAP}<h1>TransitLog</h1><p>오늘은 앉아서 갔을까, 서서 갔을까?<br>버튼 한 번으로 남기는 통학 일지</p>
  ${phone('flow-dark', 'left:950px;top:104px')}${phone('quick', 'left:640px;top:48px')}</div>`, '#hero')
for (const name of NAMES.flatMap((n) => [n, `${n}-dark`])) await save(name, phone(name, 'width:330px'), '.phone')
await save('btn-open', '<div class="btn" style="background:#1b45bd">앱 열기</div>', '.btn')
await save('btn-demo', '<div class="btn" style="background:#0b6b4f">예시로 둘러보기</div>', '.btn')
await save('btn-guide', '<div class="btn" style="background:#4a5478">사용 안내</div>', '.btn')
// 링크를 공유할 때 나오는 그림 (1200x630)
const og = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await og.setContent(`<style>${CSS} body { background: #1b45bd } #hero { transform-origin: 0 0; border-radius: 0 }</style><div style="padding-top:15px"><div id="hero" style="width:1200px">${MAP}<h1>TransitLog</h1><p>오늘은 앉아서 갔을까, 서서 갔을까?<br>버튼 한 번으로 남기는 통학 일지</p>${phone('flow-dark', 'left:898px;top:104px')}${phone('quick', 'left:602px;top:48px')}</div></div>`)
await og.evaluate(() => Promise.all([...document.images].map((i) => i.decode())))
await og.screenshot({ path: 'public/og.png' })
await browser.close()
