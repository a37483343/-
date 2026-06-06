# Canvas Release Candidate Checklist

Date: 2026-06-05

This checklist is the release candidate gate for rounds 88-93. It follows the release-hardening gate and focuses on real projects, real API evidence, large canvas performance, file import/export/download chains, and final release acceptance.

## Round 88 - Real API Fixture Evidence

- [ ] Run provider-backed text with a real configured API provider.
- [ ] Run provider-backed image with a real configured API provider.
- [ ] Run Codex image and Codex Agent fixtures.
- [ ] Run Agent with Knowledge Base enabled and verify retrieved context.
- [ ] Run Meta/ecommerce poster branch generation.
- [ ] Record the fixture project, provider, model, run id or log excerpt, and expected output evidence.

## Round 89 - Legacy Project Compatibility

- [ ] Open a legacy localStorage project created before the current refactor.
- [ ] Confirm project migration preserves nodes, edges, viewport, providers, logs, image asset references, generation history, and Knowledge Base records.
- [ ] Confirm image-refine state restores layer, mask, revision, and output references.
- [ ] Confirm deleting a project removes project-scoped storage and referenced image assets without breaking other projects.
- [ ] Confirm compatibility remains intact after reload.

## Round 90 - Large Canvas Performance

- [ ] Load a large canvas fixture with at least 100 nodes and 150 edges.
- [ ] Confirm spatial index culling keeps visible nodes responsive while panning and zooming.
- [ ] Confirm minimap rendering remains usable.
- [ ] Confirm selection, lasso, dragging, edge hover, and connected edge updates remain responsive.
- [ ] Confirm performance logs or profiler notes are recorded for visible node count, image node count, and render latency.

## Round 91 - File Import, Export, Download, And Cleanup

- [ ] Import canvas JSON and reject invalid JSON missing nodes or edges.
- [ ] Export canvas/project JSON and reload it into a fresh project.
- [ ] Import Knowledge Base JSON and export Knowledge Base JSON.
- [ ] Download image-preview toolbar, selected-image HUD, image-preview stage footer, and image-refine composition output.
- [ ] Confirm IndexedDB asset reload, thumbnail/preview generation, and cleanup of orphan assets.
- [ ] Confirm package/start scripts remain available for release builds.

## Round 92 - UI And Interaction Polish

- [ ] Check common UI overlap points: selected node HUD, image-preview toolbar, delete buttons, Knowledge Base panel, image-refine header, prompt bar, and bottom HUD.
- [ ] Confirm important interactions have reachable controls and readable disabled states.
- [ ] Confirm keyboard, pointer, wheel, drag, lasso, and context menu interactions do not fight with inputs or modals.
- [ ] Confirm no Vite overlay, console error, unhandled exception, or browser log error appears during smoke.

## Round 93 - Release Candidate Acceptance

- [ ] `npm run verify:release-hardening`
- [ ] `npm run verify:release-candidate`
- [ ] `npm run verify:canvas`
- [ ] `npm run build`
- [ ] `git diff --check`
- [ ] Package candidate artifacts or release notes include remaining manual/API risks.
- [ ] Final release candidate decision records pass, fail, or deferred issues with owner and date.

## Automated Coverage Mapping

- `verify:release-hardening` locks the Round 82-87 release-hardening checklist and smoke entry points.
- `verify:release-candidate` locks this Round 88-93 release candidate checklist, package gate, project migration source, import/export source, image asset source, cleanup source, large canvas source, and smoke/release-hardening continuity.
- `smoke:canvas` verifies the local rendered canvas, run/stop controls, Knowledge Base entry points, image-preview download entry points, and image-refine workspace controls.
- `verify:canvas` runs TypeScript, node plugins, run engine, release hardening, release candidate, and smoke checks.
