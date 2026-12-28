import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

const git = (dir, ...args) =>
  execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd()
const ignore = new Set(['.git', 'node_modules'])
function copy(from, to) {
  fs.cpSync(from, to, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (file) => !ignore.has(path.basename(file)),
  })
}

// Keep the source index, ignored build outputs and existing checkouts untouched.
function snapshot(input, repo, dir, dispose) {
  if (fs.existsSync(input) && fs.statSync(input).isDirectory()) {
    copy(path.resolve(input), dir)
    return
  }
  const working = input === 'worktree'
  const sha = git(
    repo,
    'rev-parse',
    '--verify',
    '--end-of-options',
    (working ? 'HEAD' : input) + '^{commit}',
  )
  git(repo, 'worktree', 'add', '--quiet', '--detach', dir, sha)
  dispose(() => git(repo, 'worktree', 'remove', '--force', dir))
  if (!working) return
  const paths = (...args) =>
    git(repo, ...args)
      .split('\0')
      .filter(Boolean)
  const changed = new Set([
    ...paths('diff', '--no-renames', '--name-only', '-z', 'HEAD'),
    ...paths('ls-files', '-z', '--others', '--exclude-standard'),
  ])
  for (const p of changed) fs.rmSync(path.join(dir, p), { recursive: true, force: true })
  for (const p of changed) {
    const from = path.join(repo, p)
    if (fs.lstatSync(from, { throwIfNoEntry: false })?.isDirectory() === false)
      copy(from, path.join(dir, p))
  }
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode) return
  const done = once(child, 'exit').catch(() => {})
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {}
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {}
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {}
    }, 3000)
    await done
    clearTimeout(timer)
  }
}
async function command(cmd, cwd, dispose, server) {
  const child = spawn(cmd, {
    shell: true,
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...server },
    detached: process.platform !== 'win32',
  })
  dispose(() => stop(child))
  await once(child, 'spawn')
  if (server) return child
  const [code] = await once(child, 'exit')
  if (code !== 0) throw Error('Command failed (' + code + ') in ' + path.basename(cwd))
}
async function host(handler, port = 0) {
  const server = createServer(handler)
  server.listen(Number(port), '127.0.0.1')
  await once(server, 'listening')
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/',
    close: () =>
      new Promise((resolve) => {
        server.close(resolve)
        server.closeAllConnections()
      }),
  }
}
export { host }

export function inside(root, name) {
  const p = path.resolve(root, name)
  const safe = (file) => {
    const rel = path.relative(fs.realpathSync(root), file)
    return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)
  }
  if (!fs.existsSync(p)) return
  const real = fs.realpathSync(p)
  if (safe(real) && fs.statSync(real).isFile()) return real
}
export function staticHandler(root, load, inject = (html) => html, spa = true) {
  const mime = load('mime-types')
  return (req, res) => {
    try {
      const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '')
      let file =
        inside(root, name) || inside(root, path.join(name, 'index.html')) || inside(root, name + '.html')
      if (!file && spa && req.headers.accept?.includes('text/html') && !path.extname(name))
        file = inside(root, 'index.html')
      if (!file) {
        res.writeHead(404)
        return res.end('Not found')
      }
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', mime.contentType(path.extname(file)) || 'application/octet-stream')
      if (file.endsWith('.html')) return res.end(inject(fs.readFileSync(file, 'utf8')))
      fs.createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res)
    } catch {
      res.writeHead(400)
      res.end('Invalid path')
    }
  }
}
function install(dir) {
  for (const [name, cmd] of [
    ['pnpm-lock.yaml', 'pnpm install --frozen-lockfile'],
    ['yarn.lock', 'yarn install --frozen-lockfile'],
    ['package-lock.json', 'npm ci'],
    ['package.json', 'npm install'],
  ])
    if (fs.existsSync(path.join(dir, name))) return cmd
}

export function lifecycle() {
  const tasks = []
  let cleanup
  const close = () =>
    (cleanup ??= (async () => {
      while (tasks.length)
        try {
          await tasks.pop()()
        } catch (e) {
          console.error('Cleanup:', e.message)
          process.exitCode = 1
        }
    })())
  return { dispose: (fn) => tasks.push(fn), close }
}

export async function resolveSources(options, adapter, life) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-diff-'))
  const { dispose } = life
  dispose(() => fs.rmSync(temp, { recursive: true, force: true }))
  const repo = path.resolve(options.repo || '.')
  const sides = {}
  for (const role of options.single ? ['after'] : ['before', 'after']) {
    const opt = {
      ...options,
      ...adapter[role],
      ...Object.fromEntries(
        Object.entries(options)
          .filter(([k]) => k.startsWith(role + '-'))
          .map(([k, v]) => [k.slice(role.length + 1), v]),
      ),
    }
    const src = opt[role] || (role === 'before' ? 'HEAD' : 'worktree')
    const side = (sides[role] = { role, label: opt.label || role, url: opt.url })
    if (side.url) {
      if (!/^https?:$/.test(new URL(side.url).protocol)) throw Error('Use an HTTP(S) URL')
      continue
    }
    if (opt.prebuilt) {
      side.dist = path.resolve(opt.prebuilt)
      continue
    }
    if (adapter.prebuilt?.(src, role)) {
      side.dist = path.resolve(src)
      continue
    }
    const root = path.join(temp, role)
    const local = fs.existsSync(src) && fs.statSync(src).isDirectory()
    if (
      local &&
      !opt['build-cmd'] &&
      !opt['start-cmd'] &&
      !adapter.build &&
      fs.existsSync(path.join(src, 'index.html'))
    ) {
      side.dist = path.resolve(src)
      continue
    }
    const base = local ? path.resolve(src) : repo
    snapshot(src, base, root, dispose)
    const cwd = path.resolve(
      root,
      path.isAbsolute(opt.cwd || '') ? path.relative(base, opt.cwd) : opt.cwd || '.',
    )
    const relative = path.relative(fs.realpathSync(root), fs.realpathSync(cwd))
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep))
      throw Error('Keep --cwd inside the temporary checkout')
    const run = (cmd) => command(cmd, cwd, dispose)
    if (adapter.build) {
      side.dist = await adapter.build({ role, root, repo: base, cwd, options: opt, run })
      continue
    }
    const build = opt['build-cmd'],
      start = opt['start-cmd']
    const prep = opt['install-cmd'] ?? ((build || start) && install(cwd))
    if (prep) await run(prep)
    if (build) await run(build)
    if (!start) {
      side.dist = path.resolve(cwd, opt.dist || (build ? 'dist' : '.'))
      continue
    }
    const portProbe = await host()
    const { port } = new URL(portProbe.url)
    await portProbe.close()
    const child = await command(start.replaceAll('{port}', port), cwd, dispose, {
      PORT: port,
      HOST: '127.0.0.1',
    })
    side.url = portProbe.url
    const deadline = opt['startup-timeout'] ? Date.now() + Number(opt['startup-timeout']) : Infinity
    for (;;) {
      if (Date.now() >= deadline) throw Error(role + ' server startup timed out')
      if (child.exitCode !== null || child.signalCode) throw Error(role + ' server exited before ready')
      let response
      try {
        const res = await fetch(new URL(opt.path || '/', side.url), {
          signal: AbortSignal.timeout(Math.max(1, Math.min(3000, deadline - Date.now()))),
        })
        await res.body?.cancel()
        response = res.status
      } catch {}
      if (response && response >= 500) throw Error(role + ' server returned ' + response)
      if (response) break
      await delay(150)
    }
  }
  return sides
}
