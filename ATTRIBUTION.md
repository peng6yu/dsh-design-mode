# Attribution and provenance

This package is derived from **OpenDesign** — <https://github.com/nexu-io/open-design>
— which is licensed **Apache-2.0**. Nothing here is a fork of OpenDesign's
daemon, web app or Electron shell; only its *content* was lifted and reworked
into a DeepSeek Harness agent preset.

## What was lifted

| From OpenDesign | Here | Licence | Changes |
| --- | --- | --- | --- |
| `design-systems/<id>/` (152 packages) | `skills/design-mode/design-systems/<id>/` | Apache-2.0 | Three files copied per package: `DESIGN.md`, `tokens.css`, `manifest.json`. Everything else upstream ships (`components.html`, `preview/`, `system/`, `source/`, `design-tokens.json`, `tailwind-v4.css`, `USAGE.md`) was deliberately left out — `DESIGN.md` + `tokens.css` is the whole binding contract, the rest is upstream scaffolding. The files themselves are unmodified. |
| `craft/*.md` (11 rule books) | `skills/design-mode/references/*.md` | Apache-2.0 | Text edited to remove references to OpenDesign-only machinery: a host-side `lint-artifact` daemon, `apps/daemon/src/lint-artifact.ts`, the `data-od-id` convention, the `.ph-img` placeholder class and `od.craft.requires` opt-in keys. Those rules are now framed as self-checks the agent performs, because in Harness there is no external linter behind them. Each rewritten file carries a one-line note saying so. |
| `plugins/_official/atoms/{direction-picker,critique-theater,token-map,handoff}` | `skills/design-mode/SKILL.md` (stages 1, 5, 6) + `scripts/token-map.mjs` + `scripts/handoff.mjs` | Apache-2.0 | Ideas reimplemented, not copied. The atom SKILL.md files were read as specifications; the prose here is new and the two scripts are original work (no OpenDesign code runs in them). |

Per-package provenance for all 152 design systems, including the two that do
not come from OpenDesign's curated fixture (`cloudflare-kumo`, from
`cloudflare/kumo` at `0c5832575c99988917b81cd752002e10f3dc9c7a`, MIT;
`tom-modern`, from `Tom-Opencart/tom-modern-html-style-rule`), is recorded in
[`skills/design-mode/design-systems/ATTRIBUTION.md`](skills/design-mode/design-systems/ATTRIBUTION.md).

## Trademarks

Upstream ships **no per-package licence file and no NOTICE**; provenance exists
only in each `manifest.source` block. Several packages are named after
companies (Stripe, Apple, Linear, Vercel, Notion, Nike, Ferrari, …). Those are
*aesthetic inspirations* derived from public design language — **not** official
assets, and naming a brand grants no trademark licence. Do not use them to
reproduce a company's logo, wordmark or trade dress.

## The rest

The DeepSeek Harness integration — `cordis.patch.yml`, the `design-mode` skill
text, `scripts/token-map.mjs`, `scripts/handoff.mjs`, `locale/`, `icon.svg`,
`docs/preview.svg` — is MIT licensed; see [LICENSE](LICENSE).
