import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { isDemo, seedDemo } from './demo'
import { startSync } from './sync/instance'
import { listenRideNotice } from './ui/alightAlert'
import { startAppUpdate } from './ui/appUpdate'
import { startTheme } from './ui/theme'

startTheme()

// 오프라인 사용을 위한 서비스 워커와 새 버전 적용
startAppUpdate()

// Google Drive 동기화(연결한 경우에만 동작). 예시 기록은 절대 올리지 않는다
if (!isDemo) startSync()
listenRideNotice()

if (isDemo) await seedDemo().catch((e) => console.error('예시 기록을 만들지 못했습니다', e))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
