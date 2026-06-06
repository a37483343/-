# Canvas Release Hardening Checklist

Date: 2026-06-05

This checklist is the release-hardening gate for rounds 82-87. Automated checks verify that the critical entry points are still present. Real provider-backed behavior remains a manual/API regression because local smoke cannot honestly prove external provider success.

## Round 82 - Provider-Backed Runs

- [ ] Run a provider-backed text node with a configured text provider.
- [ ] Run a provider-backed image/generator node with a configured image provider.
- [ ] Run a Codex image workflow and confirm imported image assets are attached to the canvas node.
- [ ] Run an Agent node with knowledge enabled and confirm Agent context sources are visible.
- [ ] Run a Meta/ecommerce poster node and confirm branch results are written back.
- [ ] Confirm logs show the real run path and node status transitions from running to success or failure.

## Round 83 - Stop, Cancel, And Failure

- [ ] Start a long text run, click stop, and confirm cancel prevents late success write-back.
- [ ] Start a long image run, click stop, and confirm cancel prevents late preview/source overwrite.
- [ ] Stop Codex image, Agent, and Meta branch runs while they are pending.
- [ ] Force provider failure with a bad key or unreachable endpoint and confirm failure status, toast, and logs remain readable.
- [ ] Confirm a stopped run can be run again without stale running state.

## Round 84 - Image Asset Chain

- [ ] Generate an image and confirm output asset ids are persisted.
- [ ] Confirm generated history contains the asset and can set output or create follow-up nodes.
- [ ] Reload the project and confirm IndexedDB image assets still render.
- [ ] Download from the image-preview toolbar, selected-image HUD, and preview stage footer.
- [ ] Confirm asset cleanup keeps referenced image assets and removes only orphaned assets.

## Round 85 - Image Refine Full Regression

- [ ] Open refine from an image-preview node and confirm the image-edit workspace restores the target node.
- [ ] Add, duplicate, rename, hide, lock, reorder, and remove a layer.
- [ ] Move, scale, rotate, flip, center, and reset layer transforms.
- [ ] Paint a mask with brush, erase it, save a mask snapshot, restore it, invert it, and clear it.
- [ ] Run whole-image refine and region/mask refine with a provider-backed image provider.
- [ ] Confirm revision compare, rollback, use-result, export workflow JSON, flatten, and composition download.

## Round 86 - Knowledge Base And Legacy Project Compatibility

- [ ] Open Knowledge Base and confirm existing project records render.
- [ ] Import and export Knowledge Base JSON.
- [ ] Upload supported text/markdown/json/csv files and confirm ingestion decisions.
- [ ] Run AI classification and confirm stop/cancel behavior during classification.
- [ ] Rebuild vector index with an embedding provider and confirm keyword fallback without one.
- [ ] Run duplicate audit, merge duplicates, and keep newest/oldest records.
- [ ] Sync selected canvas node and full project canvas graph into Knowledge Base.
- [ ] Open a legacy localStorage project and confirm nodes, edges, providers, viewport, image assets, generation history, and project knowledge still load.

## Round 87 - Closeout Gates

- [ ] `npm run verify:release-hardening`
- [ ] `npm run verify:canvas`
- [ ] `npm run build`
- [ ] `git diff --check`
- [ ] Manual/API evidence recorded for provider-backed text, image, Codex, Agent, Meta, image refine, Knowledge Base, and legacy project scenarios.

## Automated Coverage Mapping

- `verify:release-hardening` checks this checklist, package gates, smoke entry-point coverage, and stable UI markers.
- `verify:node-plugins` checks node plugin metadata and ownership.
- `verify:run-engine` checks run-engine module boundaries and provider adapter wiring.
- `smoke:canvas` checks the local rendered canvas, run/stop controls, API settings, Knowledge Base entry points, image-preview download entry points, and image-refine workspace controls.
- `verify:canvas` runs TypeScript, node plugin verification, run-engine verification, release-hardening verification, and canvas smoke.
