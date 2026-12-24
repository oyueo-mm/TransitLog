import { useSyncExternalStore } from 'react'

/**
 * 앱 설치. Chrome·Edge·삼성 인터넷은 설치할 수 있을 때 beforeinstallprompt 를 보내므로, 받아 두었다가 버튼을 누르면 설치 창을 연다.
 * iPhone·iPad 는 웹에서 설치 창을 열 수 없어 방법만 안내한다.
 */
interface InstallEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** installed: 앱으로 열었거나 방금 설치함 · ready: 설치 창을 열 수 있음 · ios: 직접 추가해야 함 · none: 이 브라우저에서는 알 수 없음 */
export type InstallState = 'installed' | 'ready' | 'ios' | 'none'

const SEEN_KEY = 'transitlog.installSeen'
let pending: InstallEvent | null = null
let installed = false
let seen = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

function isIos() {
  const ua = navigator.userAgent
  // iPadOS 는 Mac 으로 표시되어 터치 지원으로 구분한다. 카카오톡 같은 앱 속 브라우저에는 홈 화면에 추가가 없다
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  return apple && !/KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua)
}

export function startInstall() {
  installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  try {
    seen = localStorage.getItem(SEEN_KEY) !== null
  } catch {
    /* 저장할 수 없는 환경에서는 이번 방문에만 기억한다 */
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    pending = e as InstallEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    pending = null
    installed = true
    emit()
  })
}

/** 첫 방문 안내를 다시 띄우지 않는다. 설치는 설정 화면에서 언제든 할 수 있다 */
export function dismissInstall() {
  seen = true
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    /* 위와 같음 */
  }
  emit()
}

export async function install() {
  const e = pending
  if (!e) return
  // 받아 둔 이벤트는 한 번만 쓸 수 있다. 취소하면 브라우저가 나중에 다시 보낸다
  pending = null
  dismissInstall()
  await e.prompt()
  if ((await e.userChoice).outcome === 'accepted') installed = true
  emit()
}

export function useInstall(): InstallState {
  return useSyncExternalStore(subscribe, () => (installed ? 'installed' : pending ? 'ready' : isIos() ? 'ios' : 'none'))
}
export function useInstallSeen(): boolean {
  return useSyncExternalStore(subscribe, () => seen)
}
