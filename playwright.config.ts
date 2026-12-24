import { defineConfig } from '@playwright/test'

// 빌드한 결과물(서비스 워커 포함)을 그대로 띄워 실제 PWA 와 같은 조건에서 검증한다.
// 브라우저가 없다면: npx playwright install chromium  (또는 PW_CHANNEL=msedge 로 설치된 Edge 사용)
const channel = process.env.PW_CHANNEL || undefined
// 이미 설치된 Chromium 을 쓸 때: PW_EXECUTABLE=/path/to/chrome npm run e2e
const executablePath = process.env.PW_EXECUTABLE || undefined
// 배포된 실제 주소를 검증할 때: E2E_BASE_URL=https://oyueo-mm.github.io/TransitLog/ npx playwright test
const live = process.env.E2E_BASE_URL
const baseURL = (live ?? 'http://localhost:4173/TransitLog/').replace(/\/?$/, '/')

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  // 테스트마다 독립된 브라우저 컨텍스트(IndexedDB)를 쓰므로 함께 돌려도 서로 영향을 주지 않는다
  fullyParallel: true,
  workers: live ? 1 : 4,
  reporter: [['list']],
  use: {
    baseURL,
    channel,
    launchOptions: { executablePath },
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'mobile-360',
      testIgnore: /desktop.spec.ts/,
      use: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    },
    {
      name: 'desktop',
      use: { viewport: { width: 1280, height: 800 } },
      testMatch: /desktop\.spec\.ts/,
    },
  ],
  webServer: live
    ? undefined
    : {
        command: 'npm run build && npx vite preview --port 4173 --strictPort',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
      },
})
