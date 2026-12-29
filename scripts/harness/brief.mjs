// 작업을 시작하거나 이어받을 때 한 번 실행한다. 진행 중 작업과 파일이 겹치는 브랜치를 짧게 보여 준다.
//   git fetch origin && node scripts/harness/brief.mjs [바꿀 파일…]
import { changedFiles, git, lines } from './git.mjs'
import { classify, parseTask } from './lib.mjs'

process.chdir(git(['rev-parse', '--show-toplevel']))
const planned = process.argv.slice(2)
const files = [...new Set([...changedFiles(), ...planned])]
const here = git(['branch', '--show-current']) || '(분리된 HEAD)'
const { level, why } = classify(files)
console.log(`브랜치 ${here} · 변경 ${files.length}개 · 위험도 L${level}${why.length ? ` (${why.join(', ')})` : ''}`)

const refs = lines(git(['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin'])).filter((r) => r.includes('/') && r !== 'origin/HEAD')
const open = refs.filter((r) => r !== 'origin/main' && r !== `origin/${here}` && git(['rev-list', '--count', `origin/main..${r}`]) !== '0')

const tasks = new Map()
const read = (ref) => {
  for (const f of lines(git(['ls-tree', '--name-only', ref, 'docs/tasks/']))) {
    if (!f.endsWith('.md') || f.endsWith('/README.md') || tasks.has(f)) continue
    tasks.set(f, parseTask(git(['show', `${ref}:${f}`])))
  }
}
// 작업 브랜치의 기록이 main 보다 새것이므로 먼저 읽는다
for (const ref of ['HEAD', ...open, 'origin/main']) read(ref)
if (!tasks.size) console.log('진행 중 작업 기록 없음')
for (const [f, t] of tasks) console.log(`- ${f}: ${t.상태 ?? '상태 없음'} · ${t.브랜치 ?? '브랜치 없음'} · 남은 일: ${t['남은 일'] ?? '없음'}`)

for (const ref of open) {
  const theirs = lines(git(['diff', '--name-only', '--no-renames', `origin/main...${ref}`]))
  const same = theirs.filter((f) => files.includes(f))
  if (same.length) console.log(`! ${ref} 와 겹치는 파일: ${same.slice(0, 5).join(', ')}${same.length > 5 ? ` 외 ${same.length - 5}개` : ''}`)
}
