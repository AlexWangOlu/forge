# Changelog

All notable changes to Forge are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.3.0] — 2026-12-07

### Changed
- **New visual language: frosted glass.** Dark and light are two parameter sets of
  the same surface stack — an ambient light field underneath, glass panels that
  blur it, one accent gradient reserved for state. Every control was re-skinned:
  the drop target, cards, buttons, switches, the sheet, the onboarding card and
  the toast. The monochrome palette is gone; the layout and copy are unchanged.
- Segmented controls (mode switch, language, theme) now use a sliding pill
  positioned by JS, so the selection glides instead of snapping.
- Switches are pill tracks with a sliding glass knob; the primary action is a lit
  gradient pill; focus rings are accent-coloured and visible on every control.

### Added
- **Live conversion feedback.** A docked strip shows a dot-field loader, the
  current stage, percentage, elapsed time, a progress bar and a Cancel button.
  Cancel is cooperative: the engine checks between files and stages, removes the
  half-written resource, and puts the job back in the queue as "ready".
- **Queue reordering** by dragging a row (the grip appears on hover), and a
  "clear queue" action that removes everything not finished.
- **Inline resource-name validation**: uppercase, illegal characters, the 64-char
  limit and reserved folder names are flagged as you type, and Convert stays
  disabled with an explanation until they are fixed.
- **Result page**: "copy all model names" for pasting into a garage or job config,
  and collapsible ELS / clothing sections.

### Fixed
- `t()` returned the first character when a table entry was written as a plain
  string instead of a `[zh, en]` pair; such entries are now read as-is.
- The running strip could stay invisible when the compositor was throttled; it
  now has no entrance animation and is anchored to the stage instead of the
  document, so it never depends on scroll position.

## [1.2.0] — 2026-12-07

### Added
- **ELS support.** A pack that ships a VCF is packaged as an ELS vehicle instead of
  being treated as a normal add-on car: the VCF is kept under `els/`, renamed to the
  spawn name (ELS looks cars up by file name), `is_els 'true'` goes into
  `fxmanifest.lua`, and a ready-to-paste `els/vcf.lua` plus `els/INSTALL.md` are
  written. The VCF itself is never rewritten.
- `sirenSettings` is set to `0` for ELS models — a leftover native siren setting
  makes the game flash the car on top of the script's extras, which shows as lights
  stuck on or doubled. The `carcols.meta` Sirens block is left alone.
- **Clothing / EUP conversion.** A new mode turns a single-player EUP or clothing
  pack into a streaming resource: `.ydd` / `.ydr` / `.ytd` go to `stream/` under
  their original names, single-player shop meta, `pedalternatevariations`,
  `presetoutfits.ini` and overriding `.ymt` copies are dropped, and the README
  lists components, collections and files per slot.
- Clothing packs are detected automatically when a folder or archive holds
  drawables and no `dlc.rpf`, so dropping one on the Vehicles tab still works.
- Textures over 16 MiB are reported by name: the client skips an oversized texture
  silently and the garment shows up untextured.

### Changed
- The window has a Vehicles / Clothing switch; the drop target, hint text and the
  result page follow it. The mod-kit switch only shows in vehicle mode.
- The result page grew an ELS block (model, VCF name, light summary) and a clothing
  block (slots per gender), and hides the vehicle list for clothing resources.

### Docs
- `docs/els.md` — how ELS and native sirens differ, what the converter changes and why.
- `docs/eup-conversion.md` — EUP file layout, component slots, what has to be
  dropped, the 16 MiB texture limit, `.ymt` handling and licensing.

## [1.1.0] — 2026-11-30

### Added
- **First-run guide** — a four-step intro (input → convert → install → options),
  skippable, re-openable from Settings.
- **English locale** with a language switch in Settings; the whole UI, the
  conversion log and the generated `README.md` follow the selected language.
- **About panel** — author, version, license, repository link, copyable build info.
- Toolchain: MIT license, GitHub-ready packaging.
- Two artifacts: NSIS installer (wizard with install-folder picker + shortcuts) and
  a single-file portable build (no install, no registry).

### Changed
- Installer now asks for the install location (any drive/folder), creates a
  desktop and Start-menu shortcut, and supports both Chinese and English UI.
- Package size reduced by shipping only the `en-US` / `zh-CN` Electron locales
  and using LZMA compression for the installer.

## [1.0.2] — 2026-11-30

### Fixed
- **`Invalid fixup, address is neither virtual nor physical`** when converting
  packs that ship both `Legacy/` and `Enhanced/` DLC folders. Enhanced (Gen9/E&E)
  assets were picked instead of Legacy (Gen8); Legacy is now always preferred.
- Metas stored under `common/data/` (including
  `common/data/levels/gta5/vehicles.meta`) were ignored, so vehicles were never
  registered. Meta discovery is now path-independent.
- A stock 1.9 MB `vehiclelayouts.meta` copy was shipped and would have overridden
  the base game layout table. Stock copies (> 200 layouts) are now skipped.

## [1.0.1] — 2026-11-30

### Fixed
- Duplicate kit ids across packs inside one archive now renumber automatically
  (and `carvariations.meta` references follow).
- Duplicate unit folder names no longer overwrite each other's metas.

## [1.0.0] — 2026-11-30

### Added
- Initial release: RPF7 reader (OPEN archives, nested containers, raw deflate,
  binary + resource entries), vehicle/vehicle-meta sorting, fxmanifest and
  README generation, conflict detection, optional mod-kit wiring, zip output.
