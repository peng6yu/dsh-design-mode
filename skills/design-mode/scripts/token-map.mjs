#!/usr/bin/env node
/**
 * token-map — map an arbitrary design-token bag onto the 56-token schema this
 * skill's design systems declare.
 *
 * The problem it solves: a user hands you a Figma export, a Tailwind theme, a
 * brand PDF scraped into JSON, or just a pile of hexes. Those tokens are
 * anonymous (`color-3`, `paint/17`, `#5B8DEF`). You cannot paste them into an
 * artifact — the artifact needs `--accent`, `--fg-2`, `--border-soft`.
 *
 * This script does the mechanical part (parse, normalize, cluster near-
 * duplicates, score contrast) and returns evidence for each input token. The
 * role assignment that needs judgement is left to the agent, and every
 * ambiguous case is reported as UNMATCHED rather than guessed.
 *
 * Usage:
 *   node token-map.mjs --source <file> [--format json|css|tailwind|figma]
 *                      [--target <design-system-id>] [--strict] [--out <dir>]
 *   node token-map.mjs --list-targets
 *
 * Exit codes: 0 ok (or soft-converged), 1 strict mode with unmatched tokens,
 *             2 usage/IO error.
 *
 * Output (stdout JSON, and optionally <out>/token-map/*.json):
 *   { colors[], typography[], spacing[], unmatched[], meta{} }
 *
 * Derived from OpenDesign's `token-map` atom (Apache-2.0), which established
 * the evidence-based mapping rule: map only on role evidence, never on value
 * proximity alone; leave conflicts unmatched with a reason.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SYSTEMS_DIR = path.resolve(HERE, '..', 'design-systems')

/** The canonical schema. Every bundled system declares these; five add extras. */
const SLOTS = {
  color: [
    'bg', 'surface', 'surface-warm', 'fg', 'fg-2', 'muted', 'meta',
    'border', 'border-soft', 'accent', 'accent-on', 'accent-hover',
    'accent-active', 'success', 'warn', 'danger',
  ],
  font: ['font-display', 'font-body', 'font-mono'],
  leadingTracking: ['leading-body', 'leading-tight', 'tracking-display'],
  space: ['space-1', 'space-2', 'space-3', 'space-4', 'space-5', 'space-6',
    'space-8', 'space-10', 'space-12', 'section-y-desktop', 'section-y-tablet',
    'section-y-phone'],
  radius: ['radius-sm', 'radius-md', 'radius-lg', 'radius-pill'],
  elevation: ['elev-flat', 'elev-ring', 'elev-raised', 'focus-ring'],
  motion: ['motion-fast', 'motion-base', 'ease-standard'],
  layout: ['container-max', 'container-gutter-desktop', 'container-gutter-tablet',
    'container-gutter-phone'],
  size: ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl',
    'text-3xl', 'text-4xl'],
}

/**
 * Evidence vocabulary. Each entry names the surface-level cue that would make a
 * given slot the right target, so the agent's mapping decision is grounded in
 * something it can point at instead of taste.
 */
const ROLE_CUES = {
  bg: ['page background', 'canvas', 'body background', 'app background', 'backdrop'],
  surface: ['card', 'panel', 'sheet', 'surface', 'container', 'paper'],
  'surface-warm': ['warm surface', 'tinted surface', 'accent-tinted surface', 'inset'],
  fg: ['heading', 'body text', 'primary text', 'foreground', 'ink', 'text'],
  'fg-2': ['secondary text', 'subheading', 'body copy', 'supporting text'],
  muted: ['placeholder', 'disabled', 'tertiary', 'hint', 'caption'],
  meta: ['metadata', 'label', 'eyebrow', 'meta text', 'byline'],
  border: ['border', 'divider', 'rule', 'outline', 'separator'],
  'border-soft': ['hairline', 'subtle divider', 'soft border', 'inner border'],
  accent: ['primary', 'brand', 'cta', 'selected', 'active nav', 'link', 'focus'],
  'accent-on': ['text on primary', 'on-accent', 'inverse text', 'button label'],
  'accent-hover': ['hover', 'hovered state', 'pressed tint'],
  'accent-active': ['active', 'pressed', 'current state'],
  success: ['success', 'positive', 'ok', 'valid', 'complete'],
  warn: ['warning', 'caution', 'pending', 'attention'],
  danger: ['error', 'danger', 'destructive', 'invalid', 'failed'],
}

const HEX_RE = /^#(?:[0-9a-f]{3,8})$/i
const RGB_RE = /^rgba?\(/i
const HSL_RE = /^hsla?\(/i
const LEN_RE = /^-?\d*\.?\d+(?:px|rem|em|%|ch|vw|vh|vmin|vmax)$/i

const isColor = v => HEX_RE.test(v) || RGB_RE.test(v) || HSL_RE.test(v)
const isColorExpression = v => /color-mix\(|^var\(--[a-z0-9-]+\)$/i.test(v)
const isLength = v => LEN_RE.test(v) || /^(?:calc|clamp|min|max)\(/i.test(v) || isColorExpression(v)
const isFont = v => /[a-z]/i.test(v) && (/,/.test(v) || /\b(?:serif|sans-serif|monospace|system-ui)\b/i.test(v))

function die(msg, code = 2) {
  process.stderr.write(`token-map: ${msg}\n`)
  process.exit(code)
}

/* ------------------------------------------------------------------ parsing */

/** Flatten any nested JSON into dotted keys, keeping leaf values. */
function flatten(value, prefix = '', out = {}) {
  if (value === null || value === undefined) return out
  if (Array.isArray(value)) {
    value.forEach((v, i) => flatten(v, prefix ? `${prefix}.${i}` : String(i), out))
    return out
  }
  if (typeof value === 'object') {
    // A DTCG-style leaf: { "$value": ..., "$type": ... }
    if ('$value' in value || 'value' in value) {
      const v = value.$value ?? value.value
      if (typeof v !== 'object' || v === null) {
        out[prefix] = String(v)
        return out
      }
    }
    for (const [k, v] of Object.entries(value)) {
      flatten(v, prefix ? `${prefix}.${k}` : k, out)
    }
    return out
  }
  out[prefix] = String(value)
  return out
}

/** Parse a flat CSS custom-property block into name -> value (no leading --). */
function parseCss(text) {
  const out = {}
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const re = /--([a-z0-9-]+)\s*:\s*([^;}]+)/gi
  let m
  while ((m = re.exec(clean))) out[m[1]] = m[2].trim()
  return out
}

/** Tailwind v3/v4 config object or @theme block -> flat map. */
function parseTailwind(text) {
  const fromTheme = parseCss(text)
  const out = { ...fromTheme }
  // `colors: { primary: { DEFAULT: '#x', hover: '#y' } }` inside a JS config
  const blockRe = /(?:colors|fontFamily|fontSize|spacing|borderRadius|boxShadow|transitionDuration)\s*:\s*\{/g
  let m
  while ((m = blockRe.exec(text))) {
    const start = m.index + m[0].length - 1
    let depth = 0
    let end = start
    for (let i = start; i < text.length; i++) {
      if (text[i] === '{') depth++
      else if (text[i] === '}') { depth--; if (depth === 0) { end = i; break } }
    }
    const body = text.slice(start + 1, end)
    const family = /(colors|fontFamily|fontSize|spacing|borderRadius|boxShadow|transitionDuration)\s*:/.exec(m[0])[1]
    const pairRe = /['"]?([a-zA-Z0-9_-]+)['"]?\s*:\s*(?:'([^']+)'|"([^"]+)"|\{\s*DEFAULT\s*:\s*['"]([^'"]+)['"])/g
    let p
    while ((p = pairRe.exec(body))) {
      const key = `${family}.${p[1]}`
      out[key] = (p[2] ?? p[3] ?? p[4] ?? '').trim()
    }
  }
  return out
}

function loadSource(file, format) {
  const raw = fs.readFileSync(file, 'utf8')
  const fmt = format ?? detectFormat(file, raw)
  if (fmt === 'json') {
    let json
    try { json = JSON.parse(raw) } catch (e) { die(`cannot parse JSON: ${e.message}`) }
    return { format: 'json', tokens: flatten(json) }
  }
  if (fmt === 'css') return { format: 'css', tokens: parseCss(raw) }
  if (fmt === 'tailwind') return { format: 'tailwind', tokens: parseTailwind(raw) }
  if (fmt === 'figma') {
    // Figma "Variables" export is JSON; a raw styles list also appears as JSON.
    let json
    try { json = JSON.parse(raw) } catch (e) { die(`cannot parse Figma JSON: ${e.message}`) }
    return { format: 'figma', tokens: flatten(json) }
  }
  die(`unknown format ${fmt}`)
}

function detectFormat(file, raw) {
  const ext = path.extname(file).toLowerCase()
  if (ext === '.json') return /"document"|"variables"|"\$values"|"styles"/.test(raw) ? 'figma' : 'json'
  if (ext === '.css') return 'css'
  if (ext === '.js' || ext === '.ts' || ext === '.cjs' || ext === '.mjs') return 'tailwind'
  if (raw.trimStart().startsWith('{')) return 'json'
  return 'css'
}

/* ------------------------------------------------------------- colour maths */

function toRgb(value) {
  const v = value.trim()
  if (HEX_RE.test(v)) {
    let h = v.slice(1)
    if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('')
    if (h.length === 8) h = h.slice(0, 6)
    const n = parseInt(h, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v)
  if (m) return [+m[1], +m[2], +m[3]]
  return null
}

const luminance = ([r, g, b]) => {
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(a, b) {
  const la = luminance(a), lb = luminance(b)
  return Math.round(((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)) * 100) / 100
}

const dist = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)

/* --------------------------------------------------------------- classifying */

/** canonical slot group -> the bucket `classify` reports for it. */
const GROUP_TO_KIND = {
  color: 'color', font: 'font', leadingTracking: 'leading', space: 'space',
  radius: 'radius', elevation: 'elevation', motion: 'motion', layout: 'layout', size: 'size',
}

function classify(name, value) {
  // An exact schema name outranks value shape: `--accent-hover: color-mix(…)` is a
  // colour, not a length, and `--elev-flat: none` is elevation, not "other".
  const exact = exactSlot(name)
  if (exact) return GROUP_TO_KIND[exact.group] ?? 'other'
  const n = name.toLowerCase()
  if (isColor(value)) return 'color'
  if (isColorExpression(value)) return 'color'
  if (/font|typeface|family/.test(n) && isFont(value)) return 'font'
  if (/shadow|elev|ring|glow/.test(n)) return 'elevation'
  if (/motion|duration|transition|easing|ease|timing/.test(n)) return 'motion'
  if (/radius|rounded|corner/.test(n)) return 'radius'
  if (/space|spacing|gap|gutter|padding|margin/.test(n) && isLength(value)) return 'space'
  if (/leading|line-height/.test(n)) return 'leading'
  if (/tracking|letter-spacing/.test(n)) return 'tracking'
  if (/container|max-width/.test(n) && isLength(value)) return 'layout'
  if (/text|font-size|size/.test(n) && isLength(value)) return 'size'
  if (isLength(value)) return 'space'
  if (isFont(value)) return 'font'
  return 'other'
}

/**
 * Cue words found in a token's own name, used as weak role evidence.
 * Restricted to colour slots: "heading" in `font.heading` must not be read as a
 * text-colour role, and "card" in `radius.card` must not be read as a surface.
 */
function nameCues(name, kind) {
  if (kind !== 'color') return []
  const n = name.toLowerCase().replace(/[_.]/g, '-')
  const hits = []
  for (const [slot, cues] of Object.entries(ROLE_CUES)) {
    for (const cue of cues) {
      const key = cue.replace(/[\s_]+/g, '-')
      if (n.includes(key)) hits.push({ slot, cue })
    }
  }
  return hits
}

/** Strip the wrappers a token name arrives in, so `--bg`, `variables.bg`, `color.bg` all read as `bg`. */
function bareName(name) {
  return name
    .replace(/^.*[./]/, '')      // drop namespace: variables.bg -> bg
    .replace(/^--/, '')
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
}

/**
 * A token already named exactly like a canonical slot is not evidence to weigh —
 * it is the same schema. This is what makes the tool idempotent: mapping a design
 * system's own tokens.css onto that same system must produce a perfect match.
 */
function exactSlot(name) {
  const bare = bareName(name)
  for (const [group, list] of Object.entries(SLOTS)) {
    if (list.includes(bare)) return { group, slot: bare }
  }
  return null
}

/**
 * Luminance-based positional suggestion for a token whose name carries no role
 * cue. This is deliberately a HINT, never an assignment: a very light value is
 * usually a page background, a very dark one usually text, but only where the
 * value is actually used can say for sure. OpenDesign's rule — map on role
 * evidence, not on value proximity — is why this does not auto-fill `target`.
 */
function positionalHint(rgb) {
  const lum = luminance(rgb)
  const max = Math.max(...rgb), min = Math.min(...rgb)
  const chroma = max === 0 ? 0 : (max - min) / max
  const why = `chroma ${chroma.toFixed(2)}, luminance ${lum.toFixed(3)}`
  // Near-black wins over saturation: #111827 is "saturated" by channel spread but
  // is perceptually ink. A chroma hint on it would be actively misleading.
  if (lum < 0.05) return { slot: 'fg', why: `${why} — near-black; typical primary text regardless of channel spread` }
  if (chroma > 0.35 && lum < 0.85) {
    return {
      slot: 'accent',
      why: `${why} — saturated; saturated neutrals are rare, so this is more likely a brand or status colour than a surface or text tone`,
    }
  }
  if (lum > 0.8) return { slot: 'bg', why: `${why} — near-white neutral; typical page background` }
  if (lum > 0.55) return { slot: 'surface', why: `${why} — light off-white neutral; typical card surface` }
  if (lum > 0.2) return { slot: 'muted', why: `${why} — mid neutral; typical muted text or border` }
  if (lum > 0.06) return { slot: 'fg-2', why: `${why} — dark neutral; typical secondary text` }
  return { slot: 'fg', why: `${why} — near-black neutral; typical primary text` }
}

function loadTarget(id) {
  const dir = path.join(SYSTEMS_DIR, id)
  if (!fs.existsSync(dir)) die(`unknown target design system "${id}"`)
  const css = fs.readFileSync(path.join(dir, 'tokens.css'), 'utf8')
  const tokens = parseCss(css)
  const manifestPath = path.join(dir, 'manifest.json')
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {}
  return { id, name: manifest.name ?? id, tokens, manifest }
}

function listTargets() {
  if (!fs.existsSync(SYSTEMS_DIR)) die(`design-systems directory not found at ${SYSTEMS_DIR}`)
  const rows = fs.readdirSync(SYSTEMS_DIR)
    .filter(d => fs.statSync(path.join(SYSTEMS_DIR, d)).isDirectory())
    .map(d => {
      const mPath = path.join(SYSTEMS_DIR, d, 'manifest.json')
      const m = fs.existsSync(mPath) ? JSON.parse(fs.readFileSync(mPath, 'utf8')) : {}
      const css = fs.readFileSync(path.join(SYSTEMS_DIR, d, 'tokens.css'), 'utf8')
      const t = parseCss(css)
      return { id: d, name: m.name ?? d, category: m.category ?? '', accent: t.accent ?? '' }
    })
    .sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id))
  return rows
}

/* ---------------------------------------------------------------- main flow */

function parseArgs(argv) {
  const args = { source: null, format: null, target: null, strict: false, out: null, list: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--source' || a === '-s') args.source = argv[++i]
    else if (a === '--format' || a === '-f') args.format = argv[++i]
    else if (a === '--target' || a === '-t') args.target = argv[++i]
    else if (a === '--out' || a === '-o') args.out = argv[++i]
    else if (a === '--strict') args.strict = true
    else if (a === '--list-targets') args.list = true
    else if (a === '--help' || a === '-h') args.help = true
    else die(`unknown argument ${a}`)
  }
  return args
}

function usage() {
  return `token-map — map a token bag onto the 56-token design-system schema

Usage:
  node token-map.mjs --source <file> [options]
  node token-map.mjs --list-targets

Options:
  --source, -s <file>    the token bag to read (.json | .css | tailwind .js | figma .json)
  --format, -f <fmt>     force json | css | tailwind | figma (default: detect)
  --target, -t <id>      design system to map onto (default: report all 152 slots)
  --out, -o <dir>        also write <dir>/token-map/{colors,typography,spacing,unmatched,meta}.json
  --strict               exit 1 when any input token is left unmapped
  --list-targets         print the 152 bundled design systems as JSON

The script only does mechanical work: parse, normalize, classify, cluster
near-duplicate colours, and score contrast. Role assignment that needs
judgement is reported as UNMATCHED with a reason, never guessed — map on role
evidence, not on value proximity.
`
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) { process.stdout.write(usage()); process.exit(0) }
  if (args.list) {
    process.stdout.write(JSON.stringify(listTargets(), null, 2) + '\n')
    process.exit(0)
  }
  if (!args.source) { process.stderr.write(usage()); process.exit(2) }
  if (!fs.existsSync(args.source)) die(`source file not found: ${args.source}`)

  const { format, tokens } = loadSource(args.source, args.format)
  const target = args.target ? loadTarget(args.target) : null

  // 1. classify every input token
  const entries = Object.entries(tokens)
    .map(([name, value]) => {
      const kind = classify(name, value)
      return { name, value, kind, cues: nameCues(name, kind) }
    })
    .filter(e => e.value !== '' && e.value !== 'undefined' && e.value !== 'null')

  // 2. colour analysis: rgb, clustering, contrast against the darkest/lightest
  // Expression colours (`color-mix(...)`, bare `var(--x)`) carry no fixed rgb, so
  // they skip the numeric analysis but still count towards slot coverage — a
  // system whose `--accent-hover` is a color-mix is complete, not missing a token.
  const colorEntries = entries.filter(e => e.kind === 'color')
  const expressionColors = colorEntries.filter(e => !toRgb(e.value))
  const withRgb = colorEntries.map(e => ({ ...e, rgb: toRgb(e.value) })).filter(e => e.rgb)
  for (const e of withRgb) {
    const peers = withRgb.filter(o => o !== e).map(o => ({ name: o.name, d: dist(e.rgb, o.rgb) }))
      .sort((a, b) => a.d - b.d).slice(0, 3)
    e.nearest = peers
    e.duplicateOf = peers.find(p => p.d <= 6)?.name ?? null
  }
  // contrast matrix (only for opaque colours)
  const sortedByLum = [...withRgb].sort((a, b) => luminance(a.rgb) - luminance(b.rgb))
  const darkest = sortedByLum[0]
  const lightest = sortedByLum[sortedByLum.length - 1]
  for (const e of withRgb) {
    if (darkest && lightest && darkest !== lightest) {
      e.contrastOnLightest = contrast(e.rgb, lightest.rgb)
      e.contrastOnDarkest = contrast(e.rgb, darkest.rgb)
    }
  }

  // 3. cluster duplicates so distinct source tokens do not silently collapse
  const clusters = []
  for (const e of withRgb) {
    const hit = clusters.find(c => c.members.some(m => dist(m.rgb, e.rgb) <= 6))
    if (hit) hit.members.push(e)
    else clusters.push({ members: [e] })
  }

  // 4. slot assignment: exact-name first (idempotent), then unambiguous cue
  const colors = []
  const unmatched = []
  for (const e of withRgb) {
    const exact = exactSlot(e.name)
    const slots = [...new Set(e.cues.map(c => c.slot))].filter(s => SLOTS.color.includes(s))
    const chosen = exact?.group === 'color' ? exact.slot : (slots.length === 1 ? slots[0] : null)
    const targetValue = chosen && target ? target.tokens[chosen] : undefined
    const row = {
      source: e.name,
      value: e.value,
      rgb: e.rgb,
      roleCandidates: exact ? [exact.slot] : slots,
      evidence: exact ? [`${exact.slot} ← token is already named ${exact.slot}`]
        : e.cues.map(c => `${c.slot} ← "${c.cue}"`),
      duplicateCluster: clusters.find(c => c.members.includes(e)).members.map(m => m.name),
      nearest: e.nearest ?? [],
      contrastOnLightest: e.contrastOnLightest ?? null,
      contrastOnDarkest: e.contrastOnDarkest ?? null,
    }
    if (chosen) {
      row.target = chosen
      if (target) {
        row.targetValue = targetValue ?? null
        row.valueDrift = targetValue && isColor(targetValue) && toRgb(targetValue)
          ? Math.round(dist(e.rgb, toRgb(targetValue)) * 100) / 100 : null
      }
      colors.push(row)
    } else if (slots.length === 0) {
      row.reason = 'no-role-evidence'
      row.suggestedSlot = positionalHint(e.rgb)
      row.hint = 'name carries no role cue; the suggestion is colour-space only — confirm it against where the value is actually used (background fill / text / border / shadow tint / status badge)'
      unmatched.push(row)
    } else {
      row.reason = 'ambiguous-role'
      row.suggestedSlot = positionalHint(e.rgb)
      row.hint = `competing candidates: ${slots.join(', ')}; pick by where the value is used, not by hue`
      unmatched.push(row)
    }
  }

  // 4b. expression colours: no rgb to analyse, but the slot may still be exact
  for (const e of expressionColors) {
    const exact = exactSlot(e.name)
    const slots = [...new Set(e.cues.map(c => c.slot))].filter(s => SLOTS.color.includes(s))
    const chosen = exact?.group === 'color' ? exact.slot : (slots.length === 1 ? slots[0] : null)
    const row = {
      source: e.name,
      value: e.value,
      rgb: null,
      roleCandidates: exact ? [exact.slot] : slots,
      evidence: exact ? [`${exact.slot} ← token is already named ${exact.slot}`]
        : e.cues.map(c => `${c.slot} ← "${c.cue}"`),
      note: 'derived colour expression; no fixed rgb, so no contrast or drift figure',
    }
    if (chosen) {
      row.target = chosen
      if (target) row.targetValue = target.tokens[chosen] ?? null
      colors.push(row)
    } else {
      row.reason = slots.length ? 'ambiguous-role' : 'no-role-evidence'
      row.hint = 'derived colour expression with no role cue; resolve it from the token it derives from'
      unmatched.push(row)
    }
  }

  // 5. non-colour tokens, bucketed
  const typography = [], spacing = []
  for (const e of entries.filter(e => e.kind !== 'color')) {
    const exact = exactSlot(e.name)
    const slots = exact ? [exact.slot] : [...new Set(e.cues.map(c => c.slot))]
    const row = { source: e.name, value: e.value, kind: e.kind, roleCandidates: slots }
    if (exact) row.target = exact.slot
    if (target) {
      const t = slots.find(s => target.tokens[s] !== undefined)
      if (t) row.targetValue = target.tokens[t]
    }
    if (e.kind === 'font' || e.kind === 'size' || e.kind === 'leading' || e.kind === 'tracking') typography.push(row)
    else if (e.kind === 'space' || e.kind === 'layout' || e.kind === 'radius' || e.kind === 'elevation' || e.kind === 'motion') spacing.push(row)
    else if (e.kind === 'other') unmatched.push({ ...row, reason: 'unclassified', hint: 'not a colour, length, or font stack' })
  }

  // 6. required-slot coverage against the target
  let coverage = null
  if (target) {
    const declared = new Set(Object.keys(target.tokens))
    const filled = new Set(colors.filter(c => c.target).map(c => c.target))
    const missing = SLOTS.color.filter(s => declared.has(s) && !filled.has(s))
    coverage = { target: target.id, requiredColorSlots: SLOTS.color.length, filled: filled.size, missing }
  }

  const result = {
    colors,
    typography,
    spacing,
    unmatched,
    meta: {
      source: path.resolve(args.source),
      sourceFormat: format,
      inputTokens: entries.length,
      colorTokens: withRgb.length + expressionColors.length,
      duplicateClusters: clusters.filter(c => c.members.length > 1).map(c => c.members.map(m => m.name)),
      mapped: colors.filter(c => c.target).length,
      unmatched: unmatched.length,
      target: target ? { id: target.id, name: target.name } : null,
      coverage,
      generatedAt: new Date().toISOString(),
    },
  }

  const json = JSON.stringify(result, null, 2)
  process.stdout.write(json + '\n')

  if (args.out) {
    const dir = path.join(args.out, 'token-map')
    fs.mkdirSync(dir, { recursive: true })
    const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2) + '\n')
    write('colors.json', colors)
    write('typography.json', typography)
    write('spacing.json', spacing)
    write('unmatched.json', unmatched)
    write('meta.json', result.meta)
    process.stderr.write(`token-map: wrote ${dir}\n`)
  }

  if (args.strict && unmatched.length > 0) {
    process.stderr.write(`token-map: strict mode — ${unmatched.length} token(s) unmapped\n`)
    process.exit(1)
  }
}

main()
