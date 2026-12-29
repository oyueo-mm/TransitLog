// CI 결과를 실패한 부분만 짧게 보여 준다(읽기 전용, gh 필요). 대기하며 반복 실행하지 말고 PR 이벤트를 받은 뒤 한 번 쓴다.
//   node scripts/harness/ci.mjs <PR 번호 | 커밋 | 브랜치>
import { execFileSync } from 'node:child_process'
import { extractFailures } from './lib.mjs'

const target = process.argv[2]
if (!target) {
  console.error('사용법: node scripts/harness/ci.mjs <PR 번호 | 커밋 | 브랜치>')
  process.exit(2)
}
const api = (path) => execFileSync('gh', ['api', `repos/oyueo-mm/TransitLog/${path}`], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] })
const sha = /^\d{1,6}$/.test(target) ? JSON.parse(api(`pulls/${target}`)).head.sha : target
const runs = JSON.parse(api(`commits/${encodeURIComponent(sha)}/check-runs?filter=latest&per_page=100`)).check_runs
const running = runs.filter((r) => r.status !== 'completed')
const failed = runs.filter((r) => r.status === 'completed' && !['success', 'skipped', 'neutral'].includes(r.conclusion))
console.log(`${sha.slice(0, 7)}: 검사 ${runs.length}개 · 실패 ${failed.length} · 진행 중 ${running.length}`)
for (const r of failed) {
  console.log(`✗ ${r.name} (${r.conclusion})`)
  if (r.app?.slug !== 'github-actions') continue
  try {
    for (const l of extractFailures(api(`actions/jobs/${r.id}/logs`))) console.log(`    ${l}`)
  } catch {
    console.log('    (작업 로그를 읽지 못했습니다)')
  }
}
process.exitCode = failed.length || !runs.length ? 1 : 0
