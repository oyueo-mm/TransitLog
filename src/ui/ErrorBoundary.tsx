import { Component, type ReactNode } from 'react'
import { backupFileName, buildBackup, downloadText } from '../db/backup'

/** 화면 하나가 오류로 멈춰도 빈 화면 대신 안내와 백업 수단을 남긴다. 기록은 IndexedDB 에 그대로 있다 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="page">
        <h1>화면을 표시하지 못했습니다</h1>
        <p className="notice error" role="alert">
          {this.state.error.message || '알 수 없는 오류'}
        </p>
        <p>저장된 기록은 이 기기에 그대로 있습니다. 다시 불러와도 계속되면 먼저 백업 파일을 받아 두세요.</p>
        <div className="actions-col">
          <button className="btn-primary" onClick={() => window.location.reload()}>
            다시 불러오기
          </button>
          <button className="btn-secondary" onClick={async () => downloadText(backupFileName(), JSON.stringify(await buildBackup(), null, 1), 'application/json')}>
            백업 파일 저장
          </button>
        </div>
      </div>
    )
  }
}
