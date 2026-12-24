import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { getSetting, ongoingTrip, setSetting } from '../db/repo'

export function useAllTrips() {
  return useLiveQuery(() => db.trips.toArray(), [])
}
export function useAllEvents() {
  return useLiveQuery(() => db.seatEvents.toArray(), [])
}
export function useTemplates() {
  return useLiveQuery(() => db.templates.toArray(), [])
}
/** 로딩 중에는 undefined, 로딩 후에는 { trip } (탑승 중인 기록이 없으면 trip 이 undefined) */
export function useOngoing() {
  return useLiveQuery(async () => ({ trip: await ongoingTrip() }), [])
}
export function useAllDays() {
  return useLiveQuery(() => db.days.toArray(), [])
}
export function useDay(date: string) {
  return useLiveQuery(() => db.days.get(date), [date])
}
export function useTripsOn(date: string) {
  return useLiveQuery(() => db.trips.where('date').equals(date).toArray(), [date])
}
export function useTripEvents(tripId: string | undefined) {
  return useLiveQuery(
    () => (tripId ? db.seatEvents.where('tripId').equals(tripId).sortBy('createdAt') : []),
    [tripId],
  )
}

/** 일정 간격으로 현재 시각을 갱신 */
export function useNow(intervalMs = 20_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** IndexedDB 설정 값을 읽고 쓰는 훅. 로딩 중에는 fallback */
export function useSetting<T>(key: string, fallback: T): [T, (v: T) => void, boolean] {
  const row = useLiveQuery(() => db.settings.get(key), [key])
  const loaded = row !== undefined || false
  const value = row ? (row.value as T) : fallback
  return [value, (v: T) => void setSetting(key, v), loaded]
}

export function useLocalSetting<T>(key: string, fallback: T) {
  const [v, setV] = useState<T>(fallback)
  useEffect(() => {
    let alive = true
    void getSetting<T>(key, fallback).then((x) => alive && setV(x))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [
    v,
    (x: T) => {
      setV(x)
      void setSetting(key, x)
    },
  ] as const
}

// ── 토스트 ──────────────────────────────────────────────
export interface ToastAction {
  label: string
  run: () => void | Promise<void>
}
export interface ToastState {
  msg: string
  action?: ToastAction
}
type ToastListener = (t: ToastState | null) => void
const toastListeners = new Set<ToastListener>()

/** 기록이 들어갔음을 손끝으로 알린다 (지원하는 기기에서만) */
export function buzz() {
  navigator.vibrate?.(15)
}

/** 안내를 잠깐 보여 준다. action 이 있으면(예: 실행 취소) 조금 더 오래 보이고 버튼을 함께 표시한다 */
export function toast(msg: string, action?: ToastAction) {
  toastListeners.forEach((l) => l({ msg, action }))
}
export function clearToast() {
  toastListeners.forEach((l) => l(null))
}
export function useToastHost(): ToastState | null {
  const [t, setT] = useState<ToastState | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const l: ToastListener = (next) => {
      setT(next)
      clearTimeout(timer)
      if (next) timer = setTimeout(() => setT(null), next.action ? 6000 : 2600)
    }
    toastListeners.add(l)
    return () => {
      toastListeners.delete(l)
      clearTimeout(timer)
    }
  }, [])
  return t
}
