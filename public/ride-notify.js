/* 탑승 중 알림을 눌렀을 때. 서비스 워커(sw.js)가 불러온다. 기록은 여기서 바꾸지 않고 앱 화면에 맡긴다 */
self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data
  if (!data || data.type !== 'ride') return
  let hash = '#/quick'
  if (event.action === 'alight') {
    // 앱이 뜨는 데 시간이 걸려도 '누른 순간'이 하차 시각이 되도록 여기서 시각을 정한다
    const now = new Date()
    const at = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')
    hash += `?alight=${encodeURIComponent(data.id)}&at=${at}`
    event.notification.close()
  }
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const app = open.find((c) => !new URL(c.url).searchParams.has('demo'))
      if (!app) return self.clients.openWindow(self.registration.scope + hash)
      app.postMessage({ type: 'ride', hash })
      return app.focus()
    })(),
  )
})
