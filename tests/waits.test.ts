import { expect, test } from 'claude-code/testing'

import { pureWaitSeconds, waitDenial } from '../hooks/parse'

// Commands taken from real Claude Code sessions (paths shortened).

const TASK = '/tmp/claude/p/s/tasks/b0fnjurz4.output'

const cases: [string, number | undefined][] = [
  // Only a wait, then a look at the result.
  ['sleep 60; cat out.log | tail -60', 60],
  [`until [ -s ${TASK} ]; do sleep 10; done; date +%H:%M:%S`, Infinity],
  ['until grep -q "^exit=" "gate.log"; do sleep 5; done; grep -n "FAILED\\|panicked" gate.log', Infinity],
  [`F=${TASK}; timeout 110 sh -c "until [ -s $F ] && grep -q '^exit' $F; do sleep 5; done"; cat $F 2>/dev/null | tail -20`, 110],
  ['for i in $(seq 1 17); do grep -q END seq5.log && break; sleep 10; done; cat seq5.log', 170],
  ['timeout 590 tail -n +1 -f run.log', 590],
  ['gh run watch 12345678', Infinity],
  ['Start-Sleep -Seconds 240; Get-Content run.log -Tail 5', 240],
  ['sleep 1; cat out.log', 1],
  // Does work besides waiting: never refused.
  ['docker compose up -d; sleep 60; npm test', undefined],
  ['sleep 330; cd /d/app && timeout 250 bash scripts/e2e.sh admin.spec.ts', undefined],
  ["ssh host 'for i in $(seq 1 40); do docker inspect app; sleep 3; done'", undefined],
  ['for i in $(seq 1 30); do curl -fsS localhost:8080/health && break; sleep 2; done', undefined],
  ["cat > wait.sh <<'EOF2'\nsleep 600\nEOF2", undefined],
  ['git commit -m "sleep 600; cat log"', undefined],
  // Not a wait at all.
  ['cat out.log | tail -5', undefined],
  ['while read -r l; do echo "$l"; done < list.txt', undefined],
]

for (const [command, seconds] of cases) {
  test(`wait: ${command.slice(0, 70).replace(/\n/g, ' ')}`, () => {
    expect(pureWaitSeconds(command)).toBe(seconds)
  })
}

test('the refusal says how the signal will arrive instead', () => {
  expect(waitDenial(`sleep 120; cat ${TASK}`, 30)).toContain('arrives by itself')
  expect(waitDenial('sleep 120; cat build.log', 30)).toContain('run_in_background: true')
  expect(waitDenial('gh run watch 12345678', 30)).toContain('tracks these checks now')
  expect(waitDenial('sleep 10; cat build.log', 30)).toBe(undefined)
})

test('a foreground wait never reaches the shell; the same wait in the background does', async ($, on) => {
  const ran: string[] = []
  on('command.register', () => ({ value: { command: 'ci' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__ci-watch__x' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', (_, e) => {
    ran.push(String((e as { command?: unknown }).command))
    return { result: { stdout: '', stderr: '', interrupted: false }, text: '' }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const refused = await $.tool.call({ tool: 'Bash', command: 'sleep 300; cat a.log' })
  expect(refused.deny).toContain('only waits')
  expect(ran).toEqual([])

  await $.tool.call({ tool: 'Bash', command: 'sleep 300; cat a.log', run_in_background: true })
  await $.tool.call({ tool: 'Bash', command: 'sleep 5; cat a.log' })
  expect(ran).toEqual(['sleep 300; cat a.log', 'sleep 5; cat a.log'])
})
