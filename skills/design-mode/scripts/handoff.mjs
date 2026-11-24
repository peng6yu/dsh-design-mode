#!/usr/bin/env node
/**
 * handoff — turn a finished HTML artifact into the surfaces a user actually
 * keeps iterating on, and record the result.
 *
 * Derived from OpenDesign's `handoff` atom (Apache-2.0), which established two
 * rules worth keeping:
 *
 *   1. An artifact is not delivered when the file exists; it is delivered when
 *      it reaches the surface the user will keep using.
 *   2. The record of what was delivered is append-only. A second handoff adds a
 *      target; it never overwrites what the first one reported.
 *
 * This script does the mechanical part: drive headless Chrome to produce a PDF
 * (real page geometry, selectable text) and PNG captures at responsive widths,
 * then append an entry to `<artifact>.handoff.json`.
 *
 * It deliberately does NOT push anywhere. Publishing to a repo, a Figma file, a
 * deck, or a code project are decisions with side effects; the script reports
 * what it produced and the caller decides. Pushing an artifact to a surface the
 * user never asked for is the failure this atom exists to prevent.
 *
 * Usage:
 *   node handoff.mjs --artifact <file.html> [options]
 *   node handoff.mjs --verify <file.html>       # re-check a previous handoff
 *
 * Options:
 *   --out <dir>          where to write (default: <artifact dir>/.out)
 *   --pdf                also render a PDF            (default: on unless --no-pdf)
 *   --no-pdf             skip the PDF
 *   --png <w,h,...>      capture widths  (default: 1440,768,375 when none given)
 *   --no-png             skip the PNG captures
 *   --full-page          capture the whole scrollable page, not just the viewport
 *   --scale <n>          device pixel ratio for PNG (default 2)
 *   --json               machine-readable summary only
 *   --chrome <path>      explicit Chrome/Chromium binary
 *
 * Exit codes: 0 all requested outputs produced, 1 a requested output failed,
 *             2 usage/IO error.
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const DEFAULT_WIDTHS = [1440, 768, 375]
const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean)

function die(msg, code = 2) {
  process.stderr.write(`handoff: ${msg}\n`)
  process.exit(code)
}

function parseArgs(argv) {
  const a = {
    artifact: null, verify: null, out: null, pdf: true, png: true,
    widths: null, fullPage: false, scale: 2, json: false, chrome: null, help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]
    if (k === '--artifact' || k === '-a') a.artifact = argv[++i]
    else if (k === '--verify') a.verify = argv[++i]
    else if (k === '--out' || k === '-o') a.out = argv[++i]
    else if (k === '--png') {
      a.png = true
      const next = argv[i + 1]
      if (next && /^[\d,]+$/.test(next)) { a.widths = next.split(',').map(Number); i++ }
    } else if (k === '--no-png') a.png = false
    else if (k === '--pdf') a.pdf = true
    else if (k === '--no-pdf') a.pdf = false
    else if (k === '--full-page') a.fullPage = true
    else if (k === '--scale') a.scale = Number(argv[++i])
    else if (k === '--chrome') a.chrome = argv[++i]
    else if (k === '--json') a.json = true
    else if (k === '--help' || k === '-h') a.help = true
    else die(`unknown argument ${k}`)
  }
  return a
}

function usage() {
  return `handoff — export a finished HTML artifact to PDF and responsive PNGs

Usage:
  node handoff.mjs --artifact <file.html> [--out <dir>] [--png 1440,768,375]
  node handoff.mjs --verify <file.html>

Options:
  --artifact, -a <file>  the HTML artifact to export
  --out, -o <dir>        output directory (default: <artifact dir>/.out)
  --png <w,h,...>        widths to capture (default: 1440,768,375)
  --no-png / --no-pdf    skip one of the two outputs
  --full-page            capture the full scrollable page
  --scale <n>            device pixel ratio for PNG (default 2)
  --chrome <path>        explicit Chrome/Chromium binary
  --json                 machine-readable summary only

Records what was produced in <artifact>.handoff.json (append-only).
`
}

function findChrome(explicit) {
  if (explicit) {
    if (!fs.existsSync(explicit)) die(`chrome not found at ${explicit}`)
    return explicit
  }
  for (const c of CANDIDATES) if (fs.existsSync(c)) return c
  die('no Chrome/Chromium binary found; pass --chrome <path> or set CHROME_PATH')
}

function run(bin, args, timeoutMs = 120000) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => { clearTimeout(timer); resolve({ code, out, err }) })
    child.on('error', e => { clearTimeout(timer); resolve({ code: -1, out, err: String(e) }) })
  })
}

/** Chrome refuses to run as root without --no-sandbox; detect instead of guessing. */
const isRoot = () => typeof process.getuid === 'function' && process.getuid() === 0

function baseFlags(userDataDir) {
  const flags = [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    `--user-data-dir=${userDataDir}`,
  ]
  if (isRoot()) flags.push('--no-sandbox', '--disable-dev-shm-usage')
  return flags
}

/* ---------------------------------------------------------------- exporters */

async function exportPdf(chrome, file, target, tmpDir) {
  const { code, err } = await run(chrome, [
    ...baseFlags(tmpDir),
    '--no-pdf-header-footer',
    `--print-to-pdf=${target}`,
    pathToFileURL(file).href,
  ])
  if (!fs.existsSync(target)) return { ok: false, error: err.trim().split('\n').slice(-3).join(' | ') || `exit ${code}` }
  return { ok: true, bytes: fs.statSync(target).size }
}

async function exportPng(chrome, file, target, width, { fullPage, scale }, tmpDir) {
  // --screenshot captures the viewport unless --window-size covers the content.
  // For a full-page capture we first ask the page how tall it is.
  let height = 900
  if (fullPage) {
    const probed = await probeHeight(chrome, file, width, tmpDir)
    if (probed) height = probed
  }
  const { code, err } = await run(chrome, [
    ...baseFlags(tmpDir),
    `--window-size=${width},${height}`,
    `--force-device-scale-factor=${scale}`,
    `--screenshot=${target}`,
    pathToFileURL(file).href,
  ])
  if (!fs.existsSync(target)) return { ok: false, error: err.trim().split('\n').slice(-3).join(' | ') || `exit ${code}` }
  return { ok: true, bytes: fs.statSync(target).size, width, height }
}

/** Ask headless Chrome for document height via a throwaway --dump-dom pass. */
async function probeHeight(chrome, file, width, tmpDir) {
  // --dump-dom runs after load but cannot report layout, so use a data: shim that
  // measures itself. This keeps us to one binary and no external dependency.
  const shim = `<!doctype html><meta charset="utf-8">
<script>
  addEventListener('load', async () => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-99999px;top:0;border:0;width:${width}px;height:100vh';
    f.src = ${JSON.stringify(pathToFileURL(file).href)};
    document.body.appendChild(f);
    f.addEventListener('load', () => {
      let h = 900;
      try { h = Math.ceil(f.contentWindow.document.documentElement.scrollHeight); } catch (e) {}
      document.title = 'H' + h;
      document.body.setAttribute('data-h', String(h));
    });
  });
</script>
<body></body>`
  const shimPath = path.join(tmpDir, 'measure.html')
  fs.writeFileSync(shimPath, shim)
  const { out } = await run(chrome, [...baseFlags(tmpDir), '--virtual-time-budget=4000', '--dump-dom', pathToFileURL(shimPath).href])
  const m = /data-h="(\d+)"/.exec(out) ?? /<title>H(\d+)<\/title>/.exec(out)
  const h = m ? Number(m[1]) : 0
  return h > 0 ? Math.min(Math.max(h, 600), 20000) : 0
}

/* -------------------------------------------------------------- handoff log */

function readLog(file) {
  const p = file + '.handoff.json'
  if (!fs.existsSync(p)) return { version: 1, artifact: path.basename(file), targets: [] }
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
    if (!Array.isArray(parsed.targets)) parsed.targets = []
    return parsed
  } catch {
    // A corrupt log is not a reason to lose the artifact; start a fresh record
    // but keep the broken one beside it.
    fs.renameSync(p, p + '.corrupt-' + Date.now())
    return { version: 1, artifact: path.basename(file), targets: [] }
  }
}

function appendTarget(file, entry) {
  const log = readLog(file)
  log.targets.push(entry)
  fs.writeFileSync(file + '.handoff.json', JSON.stringify(log, null, 2) + '\n')
  return log
}

/* ------------------------------------------------------------------- main */

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) { process.stdout.write(usage()); process.exit(0) }

  const subject = args.verify ?? args.artifact
  if (!subject) { process.stderr.write(usage()); process.exit(2) }
  const file = path.resolve(subject)
  if (!fs.existsSync(file)) die(`artifact not found: ${file}`)
  if (!/\.html?$/i.test(file)) die(`expected an .html artifact, got ${path.basename(file)}`)

  // --verify: re-derive the artifact's structural facts and reconcile them with
  // whatever the log claims, so a handoff record cannot silently go stale.
  if (args.verify) {
    const html = fs.readFileSync(file, 'utf8')
    const log = readLog(file)
    const facts = inspect(html)
    const recorded = log.targets.flatMap(t => t.outputs ?? [])
    const missingOnDisk = recorded.filter(o => o.path && !fs.existsSync(o.path)).map(o => o.path)
    const report = {
      artifact: file,
      bytes: fs.statSync(file).size,
      modified: fs.statSync(file).mtime.toISOString(),
      ...facts,
      handoffs: log.targets.length,
      recordedOutputs: recorded.length,
      missingOnDisk,
      stale: missingOnDisk.length > 0,
    }
    process.stdout.write((args.json ? JSON.stringify(report, null, 2) : renderVerify(report)) + '\n')
    process.exit(report.stale ? 1 : 0)
  }

  const html = fs.readFileSync(file, 'utf8')
  const facts = inspect(html)
  const chrome = findChrome(args.chrome)
  const outDir = path.resolve(args.out ?? path.join(path.dirname(file), '.out'))
  fs.mkdirSync(outDir, { recursive: true })
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-'))
  const stem = path.basename(file, path.extname(file))
  const widths = args.widths ?? DEFAULT_WIDTHS

  const outputs = []
  const failures = []

  if (args.pdf) {
    const target = path.join(outDir, `${stem}.pdf`)
    const r = await exportPdf(chrome, file, target, tmpDir)
    if (r.ok) outputs.push({ kind: 'pdf', path: target, bytes: r.bytes })
    else failures.push({ kind: 'pdf', error: r.error })
  }

  if (args.png) {
    for (const w of widths) {
      const target = path.join(outDir, `${stem}-${w}.png`)
      const r = await exportPng(chrome, file, target, w, { fullPage: args.fullPage, scale: args.scale }, tmpDir)
      if (r.ok) outputs.push({ kind: 'png', path: target, bytes: r.bytes, width: r.width, height: r.height })
      else failures.push({ kind: 'png', width: w, error: r.error })
    }
  }

  fs.rmSync(tmpDir, { recursive: true, force: true })

  const entry = {
    at: new Date().toISOString(),
    chrome: path.basename(chrome),
    fullPage: args.fullPage,
    scale: args.scale,
    outputs,
    failures,
    facts,
    // The append-only record is what a later turn reads to know the artifact
    // already reached a surface; it does not claim the surface was published to.
    published: false,
  }
  const log = appendTarget(file, entry)

  const summary = {
    artifact: file,
    outDir,
    outputs: outputs.map(o => ({ kind: o.kind, path: o.path, bytes: o.bytes })),
    failures,
    facts,
    handoffCount: log.targets.length,
  }

  if (args.json) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n')
  } else {
    process.stdout.write(renderHandoff(summary) + '\n')
  }
  process.exit(failures.length ? 1 : 0)
}

/* --------------------------------------------------------------- inspection */

/**
 * Structural facts worth recording, all cheap and all things a reviewer would
 * otherwise re-derive by hand: does the artifact carry a token block, does it
 * reference tokens instead of raw hexes, is it self-contained (no network), and
 * does it have the stable regions stage 4 of the skill asks for.
 */
function inspect(html) {
  const rootBlocks = [...html.matchAll(/:root\s*\{([^}]*)\}/g)].map(m => m[1]).join('\n')
  const tokenDecls = [...rootBlocks.matchAll(/--([a-z0-9-]+)\s*:/gi)].map(m => m[1].toLowerCase())
  // Component-scoped custom properties (`.menu { --menu-cols: … }`) are legitimate
  // CSS and are not design tokens, so a reference to one is not a defect. Collect
  // every declaration in the document and flag only references to neither.
  const allDecls = [...html.matchAll(/--([a-z0-9-]+)\s*:/gi)].map(m => m[1].toLowerCase())
  const declaredAnywhere = new Set(allDecls)
  const varRefs = [...html.matchAll(/var\(\s*--([a-z0-9-]+)/gi)].map(m => m[1].toLowerCase())
  const undeclared = [...new Set(varRefs)].filter(v => !declaredAnywhere.has(v))
  const scopedVars = [...new Set(allDecls)].filter(v => !tokenDecls.includes(v))

  // raw hexes outside the token block are the drift signal
  const withoutRoot = html.replace(/:root\s*\{[^}]*\}/g, '')
  const rawHex = [...withoutRoot.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(m => m[0].toLowerCase())

  const external = []
  for (const m of html.matchAll(/<(?:script|link|img|iframe|video|audio|source)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const u = m[1]
    if (/^(?:https?:)?\/\//i.test(u) || /^data:/i.test(u) === false && /^[a-z]+:/i.test(u) === false && !u.startsWith('#')) {
      if (/^(?:https?:)?\/\//i.test(u)) external.push(u)
    }
  }
  const remoteFonts = /@import\s+url\(\s*["']?(?:https?:)?\/\//i.test(html) || /fonts\.googleapis|cdn\./i.test(html)

  const sections = [...html.matchAll(/<section\b[^>]*?\bid\s*=\s*["']([^"']+)["']/gi)].map(m => m[1])
  const regions = [...html.matchAll(/\bdata-section\s*=\s*["']([^"']+)["']/gi)].map(m => m[1])
  const headings = [...html.matchAll(/<h([1-6])\b/gi)].map(m => Number(m[1]))
  const h1 = headings.filter(h => h === 1).length

  return {
    bytes: html.length,
    tokenCount: tokenDecls.length,
    varReferences: varRefs.length,
    undeclaredVars: undeclared,
    scopedVars,
    rawHexOutsideTokens: rawHex.length,
    rawHexSamples: [...new Set(rawHex)].slice(0, 8),
    selfContained: external.length === 0 && !remoteFonts,
    externalResources: external,
    stableRegions: [...sections, ...regions],
    headingCounts: {
      total: headings.length,
      h1,
      // a document with more than one h1 has no single subject
      multipleH1: h1 > 1,
    },
  }
}

/* ---------------------------------------------------------------- rendering */

const n = v => Number(v).toLocaleString('en-US')

function assess(f) {
  const notes = []
  if (f.tokenCount === 0) notes.push('no `:root` token block — stage 2 of the skill was skipped')
  if (f.undeclaredVars.length) notes.push(`${f.undeclaredVars.length} \`var()\` reference(s) to undeclared tokens: ${f.undeclaredVars.slice(0, 6).join(', ')}`)
  if (f.rawHexOutsideTokens > 12) notes.push(`${f.rawHexOutsideTokens} raw hex values outside the token block — the artifact has drifted from the contract`)
  if (!f.selfContained) notes.push(`not self-contained: ${f.externalResources.length} external resource(s)${f.externalResources.length ? ' — ' + f.externalResources.slice(0, 3).join(', ') : ''}`)
  if (!f.stableRegions.length) notes.push('no `<section id>` or `data-section` regions — a second review round will have to re-describe the layout')
  if (f.headingCounts.h1 === 0) notes.push('no `<h1>` — the document has no stated subject')
  if (f.headingCounts.multipleH1) notes.push(`${f.headingCounts.h1} \`<h1>\` elements — competing subjects`)
  return notes
}

function renderHandoff(s) {
  const f = s.facts
  const lines = []
  lines.push('handoff')
  lines.push('')
  lines.push(`  artifact   ${s.artifact}`)
  lines.push(`  ${n(f.bytes)} bytes · ${f.tokenCount} tokens · ${n(f.varReferences)} var() refs · ${f.rawHexOutsideTokens} raw hex outside the block`)
  lines.push(`  output     ${s.outDir}`)
  lines.push('')
  for (const o of s.outputs) lines.push(`  ✓ ${o.kind.padEnd(4)} ${path.basename(o.path)}  ${n(o.bytes)} bytes`)
  for (const x of s.failures) lines.push(`  ✗ ${x.kind}${x.width ? ' ' + x.width : ''}  ${x.error}`)
  const notes = assess(f)
  if (notes.length) {
    lines.push('')
    lines.push('  worth fixing before this is a real handoff:')
    for (const note of notes) lines.push(`    · ${note}`)
  }
  lines.push('')
  lines.push(`  recorded in ${path.basename(s.artifact)}.handoff.json (${s.handoffCount} entr${s.handoffCount === 1 ? 'y' : 'ies'})`)
  return lines.join('\n')
}

function renderVerify(r) {
  const f = r
  const lines = []
  lines.push('handoff — verify')
  lines.push('')
  lines.push(`  artifact   ${f.artifact}`)
  lines.push(`  ${n(f.bytes)} bytes · modified ${f.modified}`)
  lines.push(`  ${f.handoffs} handoff record(s) · ${f.recordedOutputs} output(s) on record`)
  if (f.stale) {
    lines.push('')
    lines.push(`  ⚠ ${f.missingOnDisk.length} recorded output(s) no longer on disk:`)
    for (const p of f.missingOnDisk) lines.push(`    · ${p}`)
    lines.push('  the artifact may have been renamed or moved since it was exported')
  }
  const notes = assess(f)
  if (notes.length) {
    lines.push('')
    lines.push('  still worth fixing:')
    for (const note of notes) lines.push(`    · ${note}`)
  }
  if (!f.stale && !notes.length) {
    lines.push('')
    lines.push('  clean: tokens bound, no undeclared references, self-contained, regions identified.')
  }
  return lines.join('\n')
}

main().catch(e => die(String(e && e.stack ? e.stack : e), 2))
