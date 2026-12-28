import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'

export const root = fileURLToPath(new URL('../', import.meta.url))
const files = ['package.json', 'package-lock.json']
const digest = createHash('sha256')
for (const name of files) digest.update(fs.readFileSync(path.join(root, name)))
const cache = path.resolve(
  process.env.UI_DIFF_CACHE || path.join(os.homedir(), '.cache', 'ui-diff-preview'),
)
export const home = path.join(
  cache,
  process.platform + '-' + process.arch + '-' + digest.digest('hex').slice(0, 16),
)
const load = createRequire(path.join(home, 'package.json'))
const pwCli = path.join(home, 'node_modules', 'playwright', 'cli.js')

export async function runtime(mode = 'auto', headed = false) {
  if (+process.versions.node.split('.')[0] < 22) throw Error('Node 22+ required')
  if (!fs.existsSync(pwCli)) {
    if (mode === 'doctor') throw Error('Runtime missing. Run preview.mjs setup.')
    fs.mkdirSync(cache, { recursive: true })
    const tmp = fs.mkdtempSync(path.join(cache, 'install-'))
    try {
      for (const name of files) fs.copyFileSync(path.join(root, name), path.join(tmp, name))
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--no-fund', '--no-audit'], {
        cwd: tmp,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      })
      try {
        fs.renameSync(tmp, home)
      } catch (err) {
        if (!fs.existsSync(pwCli)) throw err
      }
    } finally {
      fs.rmSync(tmp, { force: true, recursive: true })
    }
  }
  const { chromium } = load('playwright')
  let channel = process.env.UI_DIFF_CHANNEL
  if (headed && !channel && !fs.existsSync(chromium.executablePath())) {
    try {
      const chrome = await chromium.launch({ channel: 'chrome', headless: true })
      await chrome.close()
      channel = 'chrome'
      console.log('Using installed Chrome in an isolated context.')
    } catch {}
  }
  async function check() {
    if (headed && !channel && !fs.existsSync(chromium.executablePath()))
      throw Error("Executable doesn't exist")
    const b = await chromium.launch({ channel, headless: true })
    try {
      const page = await b.newPage()
      await page.evaluate(() => document.readyState)
    } finally {
      await b.close()
    }
  }
  try {
    await check()
  } catch (err) {
    if (mode === 'doctor' || !err.message.includes("Executable doesn't exist"))
      throw Error(
        err.message + '\nCheck browser system dependencies, display and PLAYWRIGHT_BROWSERS_PATH.',
      )
    try {
      execFileSync(
        process.execPath,
        [pwCli, 'install', 'chromium', ...(headed ? [] : ['--only-shell'])],
        { stdio: 'inherit' },
      )
    } catch {
      if (channel) throw Error('Browser channel not found: ' + channel)
      channel = 'chrome'
      try {
        await check()
      } catch {
        throw Error(
          'Chromium install failed. Check HTTPS_PROXY, PLAYWRIGHT_DOWNLOAD_HOST and browser cache permissions.',
        )
      }
      console.warn('Download unavailable. Using installed Chrome in an isolated context.')
    }
    await check()
  }
  if (mode !== 'auto')
    console.log(
      'Node',
      process.version,
      'Playwright',
      load('playwright/package.json').version,
      'Chromium OK',
      spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout?.trim() ||
        'Git missing (required for refs)',
    )
  return { chromium, load, channel }
}
