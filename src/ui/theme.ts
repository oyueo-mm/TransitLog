/** 화면 테마. 기기별 취향이라 기록 DB·백업이 아니라 이 브라우저의 localStorage 에만 둔다 (첫 페인트 전 적용은 index.html) */
export type ThemePref = 'system' | 'light' | 'dark'
const KEY = 'transitlog.theme'

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'system' && darkQuery().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f1217' : '#eff1f5')
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch {
    /* 저장하지 못해도 이번 화면에는 적용한다 */
  }
  applyTheme(pref)
}

/** 앱 시작 시 한 번: 저장한 테마를 적용하고 기기 설정이 바뀌면 따라간다 */
export function startTheme() {
  applyTheme()
  darkQuery().addEventListener('change', () => applyTheme())
}
