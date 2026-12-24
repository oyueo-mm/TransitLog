import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

/**
 * 새 버전 적용. 서비스 워커가 바뀌면 화면을 다시 불러와야 하는데, 입력하던 도중에 저절로 새로고침되면
 * 적던 기록이 사라진다. 아직 아무것도 건드리지 않았을 때만 바로 적용하고, 그 뒤에는 버튼으로 알린다.
 */
let ready = false
let touched = false
const listeners = new Set<() => void>()

export function startAppUpdate() {
  const mark = () => {
    touched = true
  }
  window.addEventListener('pointerdown', mark, { once: true, capture: true })
  window.addEventListener('keydown', mark, { once: true, capture: true })
  registerSW({
    immediate: true,
    onNeedReload() {
      if (!touched) return window.location.reload()
      ready = true
      listeners.forEach((l) => l())
    },
  })
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => ready,
  )
}
