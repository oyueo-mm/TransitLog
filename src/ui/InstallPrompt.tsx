import { Download, Share } from 'lucide-react'
import { isDemo } from '../demo'
import { useAllTrips, useOngoing } from './hooks'
import { dismissInstall, install, useInstall, useInstallSeen } from './install'

export function IosInstallSteps() {
  return (
    <>
      브라우저의 <Share size={16} aria-hidden="true" className="inline-icon" /> <strong>공유</strong> 버튼(안 보이면 ⋯ 메뉴 안)을 누르고 <strong>홈 화면에 추가</strong>를 고르세요.
    </>
  )
}

/** 처음 들어왔을 때 한 번만 앱 설치를 권한다 */
export function InstallPrompt() {
  const state = useInstall()
  const seen = useInstallSeen()
  const ongoing = useOngoing()
  const trips = useAllTrips()
  if (isDemo || seen || !ongoing || ongoing.trip || !trips) return null
  // iOS 는 홈 화면 앱과 Safari 의 저장 공간이 달라, 이미 기록이 있으면 설정 화면에서 백업 안내와 함께 알린다
  if (state !== 'ready' && !(state === 'ios' && trips.length === 0)) return null
  return (
    <section className="install-pop" role="dialog" aria-labelledby="install-title" aria-describedby="install-desc">
      <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} width={52} height={52} alt="" />
      <div>
        <h2 id="install-title">앱으로 설치해서 써 보세요</h2>
        <p id="install-desc">
          {state === 'ready' ? '홈 화면에서 바로 열고, 지하철에서 연결이 끊겨도 기록할 수 있어요.' : <IosInstallSteps />}
        </p>
      </div>
      <div className="install-actions">
        <button type="button" className="btn-secondary" onClick={dismissInstall}>
          {state === 'ready' ? '나중에' : '확인'}
        </button>
        {state === 'ready' && (
          <button type="button" className="btn-primary" onClick={() => void install()}>
            <Download size={18} aria-hidden="true" /> 설치
          </button>
        )}
      </div>
    </section>
  )
}
