/**
 * README 시연 영상(GIF). 가상 데이터를 넣은 실제 앱을 눌러 가며 녹화한다. ffmpeg 가 필요하다.
 *   npm run build && npx vite preview --port 4173 &   →   node scripts/demo-gif.mjs [출력 파일]
 * 한글 글꼴이 없는 환경에서는 DEMO_FONT=글꼴.woff2 로 지정한다.
 */
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { demoBackup } from './demo-data.mjs'

const OUT = process.argv[2] ?? 'docs/images/demo.gif'
const BASE = process.env.BASE_URL ?? 'http://localhost:4173/TransitLog/'
const FPS = 12
const [W, H] = [820, 640]
const SCALE = 0.74

const HOST = `<!doctype html><html lang="ko"><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0 }
  body { width: ${W}px; height: ${H}px; overflow: hidden; background: #1b45bd; color: #fff; font-family: system-ui, 'Noto Sans KR', sans-serif; word-break: keep-all }
  #text { position: absolute; left: 56px; top: 0; width: 370px; height: 100%; display: flex; flex-direction: column; justify-content: center }
  #step { font-size: 20px; font-weight: 700; color: #ffd34d; min-height: 28px }
  #title { font-size: 40px; line-height: 1.25; font-weight: 800; letter-spacing: -1px; margin: 8px 0 14px; white-space: pre-line }
  #desc { font-size: 20px; line-height: 1.5; font-weight: 500; white-space: pre-line; min-height: 60px }
  #phone { position: absolute; right: 56px; top: 18px; width: ${390 * SCALE + 18}px; height: ${800 * SCALE + 12}px; border-radius: 36px; padding: 8px; background: #12172a; border: 1px solid #4a5478 }
  #screen { width: ${390 * SCALE}px; height: ${800 * SCALE - 6}px; overflow: hidden; border-radius: 28px; background: #eff1f5; position: relative }
  iframe { width: 390px; height: 780px; margin-top: ${(800 * SCALE - 6 - 780 * SCALE)}px; border: 0; transform: scale(${SCALE}); transform-origin: 0 0; display: block }
  #tap { position: absolute; width: 46px; height: 46px; margin: -23px; border-radius: 50%; background: #ffd34dcc; border: 3px solid #fff; box-shadow: 0 2px 10px #0006; opacity: 0; transform: scale(1.5); transition: opacity .15s, transform .25s; pointer-events: none }
  #tap.on { opacity: 1; transform: scale(1) }
</style><div id="text"><div id="step"></div><div id="title"></div><div id="desc"></div></div>
<div id="phone"><div id="screen"><iframe name="app"></iframe></div></div><div id="tap"></div></html>`

const dir = mkdtempSync(join(tmpdir(), 'transitlog-demo-'))
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE || undefined })
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5, locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'light', serviceWorkers: 'block' })
if (process.env.DEMO_FONT) {
  const src = readFileSync(process.env.DEMO_FONT).toString('base64')
  await ctx.addInitScript((data) => {
    document.addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style')
      s.textContent = `@font-face { font-family: DemoFont; src: url(data:font/woff2;base64,${data}); font-weight: 45 920 } * { font-family: DemoFont !important }`
      document.head.append(s)
    })
  }, src)
}
await ctx.route('**/__demo', (r) => r.fulfill({ contentType: 'text/html', body: HOST }))
const page = await ctx.newPage()
await page.clock.install({ time: new Date('2026-12-04T08:40:00+09:00') })

// 가상 기록 넣기 (녹화 전)
await page.goto(`${BASE}#/settings`)
await page.locator('input[type="file"]').setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(demoBackup('2026-12-03'))) })
await page.getByRole('button', { name: /병합 복원/ }).click()
await page.getByText(/병합 복원 완료/).waitFor()

await page.goto(`${BASE}__demo`)
const app = page.frameLocator('iframe')
const frame = () => page.frame({ name: 'app' })
await page.evaluate((url) => { document.querySelector('iframe').src = url }, `${BASE}#/`)
await app.getByRole('button', { name: '서서 바로 탑승' }).waitFor()
// 영상에서 권하는 화면이 겹치지 않게, 백업 알림은 끈다
await frame().addStyleTag({ content: '.banner.warn { display: none !important }' })

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (step, title, desc) => page.evaluate(([a, b, c]) => {
  document.querySelector('#step').textContent = a
  document.querySelector('#title').textContent = b
  document.querySelector('#desc').textContent = c
}, [step, title, desc])
async function tap(target) {
  const b = await target.boundingBox()
  await page.evaluate(([x, y]) => {
    const t = document.querySelector('#tap')
    t.style.left = `${x}px`
    t.style.top = `${y}px`
    t.classList.add('on')
  }, [b.x + b.width / 2, b.y + b.height / 2])
  await wait(550)
  await target.click()
  await page.evaluate(() => document.querySelector('#tap').classList.remove('on'))
}
const scrollTo = (title) => frame().evaluate((t) => {
  const h = [...document.querySelectorAll('h2')].find((x) => x.textContent === t)
  window.scrollTo({ top: h.closest('.section').getBoundingClientRect().top + window.scrollY - 16, behavior: 'smooth' })
}, title)

await say('08:40', '탈 때 한 번', '자주 타는 경로가 먼저 떠서\n버튼 하나로 기록합니다.')
await wait(500)

const frames = []
let recording = true
const recorder = (async () => {
  while (recording) {
    const at = Date.now()
    const file = join(dir, `${String(frames.length).padStart(4, '0')}.png`)
    await page.screenshot({ path: file })
    frames.push({ at, file })
    await wait(Math.max(0, 1000 / FPS - (Date.now() - at)))
  }
})()

await wait(1700)
await tap(app.getByRole('button', { name: '서서 바로 탑승' }))
await app.getByRole('heading', { name: '탑승 중' }).waitFor()
await wait(1300)
await page.clock.fastForward('06:00')
await say('08:46', '자리가 나면\n‘앉았다’', '몇 분 만에 앉았는지\n알아서 계산합니다.')
await wait(1300)
await tap(app.getByRole('button', { name: '앉았다' }))
await wait(2000)
await page.clock.fastForward('07:00')
await say('08:53', '내릴 때 한 번', '내릴 때가 되면 알려 주고\n하차 시각을 남깁니다.')
await wait(1500)
await tap(app.getByRole('button', { name: '하차', exact: true }))
await app.getByRole('heading', { name: '빠른 기록' }).waitFor()
await wait(1500)
await say('쌓이면', '통학의 흐름이\n보입니다', '어디서 앉고 어디서 섰는지\n한눈에 돌아봅니다.')
await tap(app.getByRole('link', { name: '통계' }))
await wait(900)
await frame().evaluate(() => { location.hash = '#/stats?view=flow' })
await wait(900)
await scrollTo('길의 흐름')
await wait(2600)
await say('학기가 끝나면', '통학 결산', '길에서 보낸 시간을\n이미지로 저장할 수 있습니다.')
await frame().evaluate(() => { location.hash = '#/recap' })
await wait(3200)
recording = false
await recorder
const end = Date.now()
await browser.close()

const list = frames.map((f, i) => `file '${f.file}'\nduration ${(((frames[i + 1]?.at ?? end) - f.at) / 1000).toFixed(3)}`).join('\n')
writeFileSync(join(dir, 'list.txt'), `${list}\nfile '${frames.at(-1).file}'\n`)
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', `fps=${FPS},split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, OUT])
rmSync(dir, { recursive: true })
console.log(`${OUT}: 화면 ${frames.length}장, ${((end - frames[0].at) / 1000).toFixed(1)}초`)
