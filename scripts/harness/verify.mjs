// 변경 위험도에 맞는 검사만 골라 돌리고, 결과를 한 줄씩만 출력한다.
//   node scripts/harness/verify.mjs            위험도를 자동 판정해 실행
//   node scripts/harness/verify.mjs --plan     판정과 실행할 검사만 보기
//   node scripts/harness/verify.mjs --level 2  더 높은 수준으로 올려 실행 (내리지는 못한다)
//   node scripts/harness/verify.mjs --failed   직전에 실패한 브라우저 테스트만 다시 실행
//   node scripts/harness/verify.mjs --force    저장된 결과를 쓰지 않고 다시 실행
// 전체 로그와 통과 기록은 node_modules/.cache/harness 에 둔다(커밋되지 않음).
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { changedFiles, git, worktreeHash } from './git.mjs'
import { classify, extractFailures } from './lib.mjs'

process.chdir(git(['rev-parse', '--show-toplevel']))
const args = process.argv.slice(2)
const has = (f) => args.includes(f)
const CACHE = 'node_modules/.cache/harness'

const auto = classify(changedFiles())
const asked = has('--level') ? Number(args[args.indexOf('--level') + 1]) : 0
if (![0, 1, 2, 3].includes(asked)) {
  console.error('--level 은 0~3 이어야 합니다')
  process.exit(2)
}
const level = Math.max(auto.level, asked)

// 클라우드에는 Playwright 버전과 다른 Chromium 이 미리 설치되어 있다. CI 와 같은 headless shell 을 우선 쓴다.
const shell = '/opt/pw-browsers/chromium_headless_shell'
const browser = !process.env.PW_EXECUTABLE && !process.env.PW_CHANNEL && existsSync(shell) ? { PW_EXECUTABLE: shell } : {}

const bin = (name) => join('node_modules', '.bin', name)
const node = process.execPath
const CHECKS = {
  // 이력과 로컬 금지 목록까지 보므로 트리 해시로 재사용하지 않는다(1초 미만)
  개인정보: { min: 0, cmd: [node, 'scripts/check-privacy.mjs', '--history'], cache: false },
  지침: { min: 0, max: 0, cmd: [bin('vitest'), 'run', 'tests/harness.test.ts'] },
  타입: { min: 1, cmd: [bin('tsc'), '-b'] },
  린트: { min: 1, cmd: [bin('oxlint'), '--quiet'] },
  단위: { min: 1, cmd: [bin('vitest'), 'run'] },
  빌드: { min: 1, max: 1, after: true, cmd: [bin('vite'), 'build'] },
  // Playwright 가 스스로 빌드한 결과물로 돈다
  브라우저: { min: 2, after: true, cmd: [bin('playwright'), 'test', '--trace', 'off'], env: browser },
  산출물: { min: 1, last: true, cmd: [node, 'scripts/check-privacy.mjs', '--dist'], cache: false },
}
let plan = Object.entries(CHECKS).filter(([, c]) => level >= c.min && level <= (c.max ?? 3))
if (has('--failed')) {
  plan = [['브라우저', { ...CHECKS.브라우저, cmd: [...CHECKS.브라우저.cmd, '--last-failed'], cache: false }]]
}

console.log(`위험도 L${level} (${auto.why.join(', ') || '변경 없음'}${level > auto.level ? `, 자동 판정 L${auto.level} 에서 올림` : ''})`)
if (has('--plan')) {
  console.log(`검사: ${plan.map(([n]) => n).join(' · ')}`)
  process.exit(0)
}
if (!existsSync(bin('vitest'))) {
  console.error('의존성이 없습니다. 먼저 npm ci 를 실행하세요.')
  process.exit(2)
}

mkdirSync(CACHE, { recursive: true })
// 코드·설치된 의존성·로컬 환경값·Node 버전이 모두 같을 때만 이전 통과를 재사용한다
const INPUTS = ['node_modules/.package-lock.json', '.env', '.env.local', '.env.production', '.env.production.local']
function contentKey() {
  const hash = createHash('sha256').update(worktreeHash() + process.version)
  for (const f of INPUTS) if (existsSync(f)) hash.update(f).update(readFileSync(f))
  return hash.digest('hex')
}
const key = contentKey()
const recordPath = join(CACHE, 'passed.json')
let passed = {}
try {
  const saved = JSON.parse(readFileSync(recordPath, 'utf8'))
  if (saved.key === key) passed = saved.passed
} catch {
  // 기록이 없거나 깨졌으면 처음부터 돌린다
}

const portBusy = (port) =>
  new Promise((resolve) => {
    const s = connect({ port, host: 'localhost' }, () => resolve(s.destroy() && true))
    s.on('error', () => resolve(false))
  })

async function run([name, check]) {
  if (check.cache !== false && passed[name] && !has('--force')) {
    console.log(`✓ ${name} (같은 내용으로 ${passed[name]} 에 통과, 재사용)`)
    return true
  }
  // playwright.config 는 이미 떠 있는 서버를 재사용한다. 예전 빌드를 검사하지 않도록 막는다.
  if (name === '브라우저' && (await portBusy(4173))) {
    console.log('✗ 브라우저: 4173 포트에 다른 서버가 떠 있어 예전 빌드를 검사할 수 있습니다. 그 서버를 끄고 다시 실행하세요.')
    return false
  }
  const started = Date.now()
  const { code, out } = await new Promise((resolve) => {
    let text = ''
    const child = spawn(check.cmd[0], check.cmd.slice(1), {
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...check.env },
      // Windows 의 .bin 은 .cmd 라 셸이 필요하고, node 경로는 공백이 있을 수 있어 셸을 거치지 않는다
      shell: process.platform === 'win32' && check.cmd[0] !== node,
    })
    child.stdout.on('data', (d) => (text += d))
    child.stderr.on('data', (d) => (text += d))
    child.on('error', (e) => resolve({ code: 1, out: String(e) }))
    child.on('close', (c) => resolve({ code: c ?? 1, out: text }))
  })
  const log = join(CACHE, `${name}.log`)
  writeFileSync(log, out)
  const secs = Math.round((Date.now() - started) / 1000)
  if (code === 0) {
    if (check.cache !== false) passed[name] = new Date().toISOString().slice(0, 16) + 'Z'
    console.log(`✓ ${name} ${secs}초`)
    return true
  }
  console.log(`✗ ${name} ${secs}초 (전체 로그: ${log})`)
  for (const l of extractFailures(out)) console.log(`    ${l}`)
  return false
}

const stage = (f) => plan.filter(([, c]) => f(c))
let ok = (await Promise.all(stage((c) => !c.after && !c.last).map(run))).every(Boolean)
// 빠른 검사가 깨졌으면 느린 단계는 돌리지 않는다
for (const s of [stage((c) => c.after), stage((c) => c.last)]) {
  if (ok) ok = (await Promise.all(s.map(run))).every(Boolean)
}
// 검사 도중 파일이 바뀌었으면 어느 내용이 통과했는지 알 수 없으므로 남기지 않는다
if (contentKey() === key) writeFileSync(recordPath, JSON.stringify({ key, passed }))
else console.log('! 검사 도중 파일이 바뀌어 결과를 재사용 기록에 남기지 않았습니다')

if (!ok) {
  console.log('검증 실패')
  process.exit(1)
}
if (has('--failed')) console.log('실패했던 테스트만 통과했습니다. 전체 결과는 CI 에서 확인하세요.')
else console.log(`검증 통과 L${level} (HEAD ${git(['rev-parse', '--short', 'HEAD'])}${git(['status', '--porcelain']) ? ' + 커밋 전 변경' : ''})`)
if (level === 1) console.log('브라우저 테스트는 CI 가 실행합니다.')
if (level === 3) console.log('L3: 구현한 스레드와 다른 스레드의 독립 검증이 필요합니다(docs/HARNESS.md).')
