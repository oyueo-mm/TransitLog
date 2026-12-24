import { useSyncExternalStore } from 'react'
import { isDemo } from '../demo'
import type { AlertStage, AlightPlan } from '../domain/alight'
import type { Trip } from '../domain/types'

/**
 * 하차 알림.
 * 웹 앱은 화면이 꺼진 동안 정해 둔 시각에 스스로 깨어날 수 없다 (안드로이드는 화면을 떠난 지 5분쯤이면 앱을 멈춘다).
 * 그래서 ① 탈 때부터 내릴 때까지 알림창에 '탑승 중'을 남겨 두고 ② 앱이 깨어 있으면 예상 시각에 진동·알림을 보내며
 * ③ 놓쳤으면 앱을 열었을 때 화면에서 묻는다.
 */
export type AlertPref = 'off' | '0' | '3' | '5'
const KEY = 'transitlog.alightAlert'
const TAG = 'transitlog-ride'
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

function readPref(): AlertPref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'off' || v === '3' || v === '5' ? v : '0'
  } catch {
    return '0'
  }
}
export function setAlertPref(v: AlertPref) {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* 저장하지 못하면 기본값을 쓴다 */
  }
  if (v === 'off') void clearRideNotice()
  changed()
}

export type AlertPermission = NotificationPermission | 'unsupported'
const supported = () => !isDemo && 'Notification' in window && 'serviceWorker' in navigator
const readPermission = (): AlertPermission => (supported() ? Notification.permission : 'unsupported')

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useAlertState(): { pref: AlertPref; permission: AlertPermission } {
  return { pref: useSyncExternalStore(subscribe, readPref), permission: useSyncExternalStore(subscribe, readPermission) }
}

/** 버튼을 눌렀을 때만 부른다 */
export async function askAlertPermission(): Promise<AlertPermission> {
  if (!supported()) return 'unsupported'
  await Notification.requestPermission()
  changed()
  return Notification.permission
}

async function show(title: string, trip: Trip, body: string, loud: boolean) {
  if (readPermission() !== 'granted') return
  const reg = await navigator.serviceWorker.ready
  const options = {
    tag: TAG,
    body,
    icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
    data: { type: 'ride', id: trip.id },
    actions: [{ action: 'alight', title: '방금 내렸어요' }],
    requireInteraction: true,
    ...(loud ? { renotify: true, vibrate: PATTERN } : { silent: true }),
  }
  await reg.showNotification(title, options as NotificationOptions)
}
const PATTERN = [300, 150, 300, 150, 600]

const routeText = (t: Trip) => [t.line, [t.boardPlace, t.alightPlace].filter(Boolean).join(' → ')].filter(Boolean).join(' ')

/** 같은 알림을 새로고침할 때마다 다시 띄우지 않는다 */
function once(key: string): boolean {
  try {
    if (localStorage.getItem(`${KEY}.last`) === key) return false
    localStorage.setItem(`${KEY}.last`, key)
  } catch {
    /* 저장하지 못하면 다시 알릴 수 있다 */
  }
  return true
}

export async function showRiding(trip: Trip, plan: AlightPlan | null) {
  if (readPermission() !== 'granted') return
  const body = [routeText(trip), plan && `${plan.time}쯤 하차 예상`].filter(Boolean).join(' · ') || '내릴 때 눌러 주세요'
  // 이미 '내릴 시간' 알림이 떠 있으면 조용한 알림으로 덮지 않는다
  if (localStorage.getItem(`${KEY}.last`)?.startsWith(`${trip.id}|alert`)) return
  if (once(`${trip.id}|${body}`)) await show('탑승 중', trip, body, false)
}

/** 울렸으면 true */
export function alertAlight(trip: Trip, plan: AlightPlan, stage: AlertStage): boolean {
  if (!once(`${trip.id}|alert|${stage}`)) return false
  navigator.vibrate?.(PATTERN)
  void show(stage === 'first' ? '내릴 때가 됐어요' : '아직 타고 계신가요?', trip, `${routeText(trip)} · 보통 ${plan.time}쯤 내렸어요`, true)
  return true
}

export async function clearRideNotice() {
  if (!supported()) return
  const reg = await navigator.serviceWorker.getRegistration()
  for (const n of (await reg?.getNotifications({ tag: TAG })) ?? []) n.close()
}

/** 알림의 버튼을 누르면 서비스 워커가 열 화면을 알려 준다 */
export function listenRideNotice() {
  if (!supported()) return
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ type?: string; hash?: string }>) => {
    if (e.data?.type === 'ride' && e.data.hash?.startsWith('#/quick')) window.location.hash = e.data.hash
  })
}
