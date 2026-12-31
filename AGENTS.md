# Paper Fetcher (Obsidian community plugin)

Paper Fetcher (`id: paper-fetcher`) imports arXiv papers into Obsidian as notes. It fetches a paper's metadata from the arXiv API, turns it into **template variables** (e.g. `{{title}}`, `{{authors}}`), and writes a note from a user template. Because raw `{{variables}}` in YAML frontmatter are fragile (quoting, lists, colons), the plugin can also **inject variables directly into frontmatter properties** through the settings tab, using Obsidian's native frontmatter API. It also has a command to cite a paper that is already in the vault, by inserting a link to its note.

All plugin logic lives in `src/`. There is no `styles.css`, because the plugin uses only Obsidian's built-in styling.

## Architecture

```
src/
  main.ts          Plugin lifecycle: loads settings, registers the settings tab and commands, runs imports
  arxiv.ts         arXiv API client: fetch by ID, search, BibTeX fetch, Atom XML → ArxivPaper parsing, ID extraction
  variables.ts     VARIABLE_REGISTRY (single source of truth for variables), resolveVariables(), interpolateTemplate()
  categories.ts    arXiv category code → full name lookup, with a fallback to the code
  defaultTemplate.ts  DEFAULT_TEMPLATE: written by Create default, and used when no template is set
  noteCreator.ts   createPaperNote(): template loading, on-demand PDF/BibTeX fetch, file naming, note creation, frontmatter injection
  importModal.ts   ImportModal (SuggestModal): paste an ID/URL or search arXiv
  paperNotes.ts    Finds paper notes in the vault, reads their metadata, builds citation link texts
  citations.ts     Pure formatting: author names, citation keys, references in each style
  citeCommands.ts  CiteCommands: the Cite paper command
  citeModal.ts     CitePaperModal (pick a note), LinkTextModal (pick the display text)
  settings.ts      ArxivPluginSettings, PropertyMapping, DEFAULT_SETTINGS, reconcileMappings()
  settingsTab.ts   Settings UI: path/template/filename settings, property-mapping list. Renders citeSettings.ts
  citeSettings.ts  Settings UI: how to cite, and which notes to look through
  pathSuggest.ts   PathSuggest (path autocomplete) and listFolderPaths()
  utils.ts         Small shared helpers (errorMessage, formatPaperSummary)
```

Dependencies, from the top down:
- `main` uses `importModal`, `noteCreator`, `citeCommands` and `settingsTab`.
- `citeCommands` uses `citeModal`, `importModal` and `paperNotes`. It imports through `main.importPaper()`, and imports only the type of `main`.
- `paperNotes` uses `citations`, `variables`, `arxiv` and `settings`.
- `settings` uses `variables`, to reconcile mappings with the registry.
- `variables` uses `citations` and `categories`, and types from `arxiv`.
- `citations`, `categories` and `utils` import nothing. Keep `citations` working on plain values, because it serves both new papers and existing notes.
- `arxiv` imports only `requestUrl` from `obsidian`. Keep UI and vault code out of it.

### Import flow

1. **Import arXiv paper** opens an empty `ImportModal`. **Import arXiv paper from selection or clipboard** opens it filled in with the selected text (up to 300 characters), or else with an arXiv ID from the clipboard.
2. `ImportModal.getSuggestions`:
   - If `extractArxivId()` matches the input, it returns one `direct` suggestion right away, with no network call.
   - Otherwise it needs ≥ 3 characters, and returns one `search` suggestion (`Search arXiv for "…"`). **Nothing is sent while typing**: a search for a half-typed query would use up the rate limit and hold up the real one.
   - Choosing that row calls `startSearch()`. `selectSuggestion()` is overridden for it, because Obsidian would otherwise close the modal. An `initialQuery` is searched without pressing Enter, because the user has already chosen to search it (from a selection, or from **Cite paper**).
   - `sendSearch()` waits for `msUntilNextApiRequest()`, and drops the search if the text has changed or the modal has closed by then, so abandoned searches don't queue up. It then calls `searchArxivPapers()` (max 15 results, sorted by relevance). `showSearchStatus()` says whether it is waiting for the rate limit or searching.
   - Searches are cached for as long as the modal is open, so the same query is never sent twice, even while its first request is pending. Failed and dropped ones are removed, and a failed one brings back the `search` row with the error, so it can be retried. A stale `getSuggestions()` call returns `this.results`, not `[]`, because Obsidian renders whatever resolves last.
   - Search query shape: arXiv joins space-separated words with **OR**, which gives very loose results. ANDing every word also fails, because stopwords ("is", "all", "you") behave unpredictably in arXiv's index. So the query is `all:"<exact phrase>" OR (all:w1 AND all:w2 …)`. The phrase finds pasted titles, and the AND part finds keyword searches like `vaswani transformer`. `"():` are stripped from user text because they are query syntax.
   - All API calls go through `queryArxiv()` in `arxiv.ts`. arXiv reports bad requests with status 400 and a feed with one entry whose `<id>` contains `/api/errors`, so the request uses `throw: false`. `queryArxiv` turns that into an `Error` carrying arXiv's own message. Well-formed IDs that don't exist return an empty feed, which becomes "No paper found".
3. `main.importPaper()` (shared with the cite flow):
   - `direct` → `fetchArxivPaper(id)` (`export.arxiv.org/api/query?id_list=<id>`), shown with a persistent loading Notice.
   - `paper` → uses the already-parsed `ArxivPaper` from the search results (no second fetch).
4. `createPaperNote(app, paper, settings)` (see below). A Notice is shown, and `main.handleImportChoice()` opens the note if `openAfterImport` is on or the note already existed. Errors surface as `Import failed: …` Notices.

### Note creation (`noteCreator.ts`)

1. `loadTemplate`: reads `settings.templatePath` with `cachedRead`. If the path is blank it uses `DEFAULT_TEMPLATE`; if the file is missing it shows a Notice and uses `DEFAULT_TEMPLATE`.
2. `resolveVariables(paper)` resolves every variable once. The on-demand ones (`pdf`, `bibtex`) start as `undefined`.
3. The note path comes from `noteFileNameFormat` via `buildFileName()`. This happens **before** any network call: if a note already exists at that exact path, it is returned unchanged with `isNew: false` and `main` opens it, so nothing is downloaded for nothing. Only the path is compared, on purpose: a renamed note is imported again.
4. **Smart triggers**: `needsVariable(key, template, settings)` is true if the template contains `{{key}}` (spaces inside the braces are allowed) **or** that key has a non-empty property mapping. The needed fetches run **in parallel** (`Promise.all`), and the results are assigned to `vars.pdf`/`vars.bibtex`.
   - `pdf` → `downloadPdf()`: names the file from `pdfFileNameFormat`, saves it to `pdfFolder`, **skips the download if the file already exists**, and returns `"[[<name>.pdf]]"`.
   - `bibtex` → `fetchBibtex()` → `fetchArxivBibtex(paper.id)` (`arxiv.org/bibtex/<id>`). arXiv's own entry key is replaced with `cite_key`, so the two always match. The entry's `year` is left as arXiv gives it (the latest version's year), so it can differ from `published_year`.
   - Both helpers catch their own errors. A failure shows a Notice and returns `undefined`, and the import continues without that value.
5. `vault.create()` writes the template filled in by `renderNote()`. The body is plain text. Frontmatter goes line by line through `renderFrontmatterLine()`:
   - If a variable is the whole value (`key: {{var}}` or `- {{var}}`), it is written as YAML that suits its registry `type`: text is quoted and escaped, lists become real lists (one line per item after `- `), and numbers and dates stay as they are. A missing value leaves the property blank, or drops the list item. In single quotes, it is always text.
   - Otherwise it is plain text, and escaped only inside double quotes. Unquoted mixed values (`note: By {{title}}`) are not handled, on purpose: put double quotes around them.
6. **Property injection**: `fileManager.processFrontMatter` writes each mapping that has a non-empty `propertyName`, **in the order of `settings.propertyMappings`**. It skips `undefined` values and empty arrays, writes lists as real YAML lists, and **overwrites** any same-named key that came from the template. If two mappings share a property name, the later one wins. Properties already in the template keep the template's position, so the mapping order only applies to properties the template doesn't have.
   - If this step fails (usually because the template's frontmatter became invalid YAML, e.g. an unquoted `By {{title}}` where the title contains a colon), the note is kept and a Notice says the properties couldn't be written. The import doesn't fail.

File names (`buildFileName()` → `sanitizeFileName()`):
- Colons become ` - `. Characters that are invalid in file names or that break wikilinks (`\ / * ? " < > | # ^ [ ]`) are stripped, as are leading dots (Obsidian ignores dotfiles), whitespace is collapsed, and the result is capped at 200 characters.
- If the result is empty or still contains an unresolved `{{placeholder}}` (e.g. a typo in the format), the plugin falls back to the sanitized paper title and shows a Notice.

Note: `{{pdf}}`/`{{bibtex}}` used inside either filename format resolve to `""`, because both file names are computed before those values are fetched.

### Cite flow (`paperNotes.ts`, `citeModal.ts`)

1. **Cite paper** (`cite-paper`) is an `editorCallback`, so it only shows while editing a note. It reads only the metadata cache, never note bodies, and makes no network requests unless the user imports a paper from it (step 8).
2. `findPaperNotes()` lists notes that pass both `citeFolder` and `citeProperty`, newest modification first. It always skips the template and the note being edited.
3. Property names are configurable, so `readVariable()` tries the mapped name, then the variable's `suggestedProperty`. The suggested name is skipped if the settings map it to another variable. If you change a `suggestedProperty`, older notes that rely on it lose this fallback.
4. The citation text is the `cite` property, else `cite_parenthetical` rewritten in that form, else it is built from the authors (or `authors_last_names`, or `citation_author`) and year, else it is an alias shaped like `… (2017)`. The built-in templates rely on that last case, because they save `{{cite}}` only as an alias.
5. The citation key is the `cite_key` property, else `cite_key_short`, else it is rebuilt from the first author, year and title with `buildCiteKey()`.
6. `CitePaperModal` shows each note's folder, and `LinkTextModal` shows where each text came from (`LinkText.source`). The modals in `citeModal.ts` use Obsidian's own `mod-complex` suggestion classes for the muted second line.
7. `CitePaperModal`, then `LinkTextModal`, pass the choice to `CiteCommands.insertCitation()`. It uses `generateMarkdownLink()` to follow the user's link settings, and escapes `|` in table rows.
8. If no note matches, the modal offers to search arXiv. `CiteCommands.importAndCite()` then imports without opening the note and continues to the next step. It uses `createImportedPaperNote()`, because the metadata cache may not have indexed the new note yet.

### Variable system (`variables.ts`)

- `VARIABLE_REGISTRY` is declared `as const satisfies readonly VariableDefinition[]`. `VariableKey` is derived from it, and `ResolvedVariables = Record<VariableKey, string | number | string[] | undefined>`, so TypeScript makes `resolveVariables()` return a value for every key.
- Each entry has `key` (also the `{{key}}` name), `label`, `description`, `example` (sample value; `""` means the settings tab shows no example), `type` (`text | number | list | date | datetime`, shown to help users avoid Obsidian property type clashes), `suggestedProperty` (placeholder; kebab-case and unique per variable, while `key` stays snake_case), and optionally `recommended` (filled by **Apply recommended**). Keep the recommended set short and useful for most papers. It must include `title`, `authors` and `published_date`, which **Cite paper** reads to suggest a citation and citation key. `pdf` is recommended too, so **Apply recommended** turns on PDF downloads. `bibtex` is not, because it is a long block of text that suits the note body better.
- Registry order is the default property-mapping order and the order of rows in the settings UI.
- `interpolateTemplate()` replaces `{{\w+}}`, with or without spaces inside the braces. `renderNote()` and `needsVariable()` must accept the same syntax:
  - unknown keys are left untouched
  - `undefined` becomes `""`
  - arrays are joined with `", "`

  The same function is used for note bodies and filenames.
- Missing optional data should be `undefined`, not `""`. That way property injection skips it and doesn't write empty keys.
- Surnames are guessed from arXiv's plain name strings by `getLastName()` (group names, particles, suffixes). The rules and their known limits are in the comments on `isGroupName()` and `splitPersonName()` in `citations.ts`.
- `{{reference_apa}}`, `{{reference_mla}}`, `{{reference_chicago}}` and `{{reference_ieee}}` cite the arXiv preprint as plain text. In the UI and docs, call these "full references", not "references". Each builder's comment has its author limit.
- Variables tied to arXiv itself are prefixed `arxiv_`; variables that would make sense for any source (`title`, `abstract`, `doi`, …) are not.
- `categories.ts` maps all 155 arXiv category codes to their names, copied from https://arxiv.org/category_taxonomy. `getCategoryName()` falls back to the code itself. ACM and MSC codes, which arXiv's API manual also mentions, are not mapped.

**To add a variable:**
1. Add an entry to `VARIABLE_REGISTRY`.
2. Add its value in `resolveVariables()`. TypeScript will error until you do.
3. If it needs a network call, return `undefined` from `resolveVariables()` and fill it in from a smart trigger in `createPaperNote`, like `pdf`/`bibtex`.

Existing users get the new variable automatically: `reconcileMappings()` appends it to their saved mappings on load.

### Settings (`settings.ts`, `settingsTab.ts`, `citeSettings.ts`)

| Key | Default | Purpose |
|---|---|---|
| `notesFolder` | `""` (vault root) | Where notes are created. Created if missing. |
| `pdfFolder` | `""` (vault root) | Where PDFs are saved. Created if missing. |
| `templatePath` | `""` (built-in default) | Markdown template for the note body |
| `noteFileNameFormat` | `{{title}}` | Note filename (variables allowed, sanitized) |
| `pdfFileNameFormat` | `{{title}}` | PDF filename, without `.pdf` |
| `openAfterImport` | `true` | Open the note after import |
| `citeFolder` | `""` (notes folder) | Folder that **Cite paper** looks through, including subfolders. `/` means the whole vault. Blank uses `notesFolder`, or the whole vault if that is blank or missing. |
| `citeProperty` | `""` (no filter) | **Cite paper** only lists notes where this property has a value |
| `propertyMappings` | `[]`, built on load | Frontmatter injection: a blank name means skip. The array order is the injection order. |

`loadSettings()` spreads `DEFAULT_SETTINGS` and the saved data, then rebuilds `propertyMappings` with `reconcileMappings()`. That function:
- keeps the saved order and property names,
- drops variables that no longer exist,
- appends new registry variables with a blank name,
- always returns fresh objects, so settings never share state with `DEFAULT_SETTINGS`.

The settings tab:
- Path inputs use `PathSuggest` (`AbstractInputSuggest<string>`), given a function that lists folder or Markdown file paths. On selection (via Obsidian's `onSelect` hook), it fills the field and calls `TextComponent.onChanged()`. That runs the field's own `onChange`, so the setting saves exactly as if typed. There is no separate save callback.
- **Create default** writes `DEFAULT_TEMPLATE` to the template path, or to `Paper Template.md` if that's blank. It adds a missing `.md` and creates missing folders.
- It should explain the plugin without the README: how to import, make a template, cite, the two ways to use variables, and each variable's key, example and property type.
- The mapping section is called **Property injection** in the UI and docs.
- Mapping rows are in a `<details>` list, open by default. `isVariableListOpen` keeps its state across re-renders.
- Mapping rows have up and down arrows that reorder `propertyMappings`.
- **Apply recommended** fills only the blank recommended rows. **Clear all** blanks every row.
- The UI calls `this.display()` again after structural changes.

### Commands

| ID | Name | Notes |
|---|---|---|
| `import-arxiv-paper` | Import arXiv paper | Main entry point |
| `import-from-selection-or-clipboard` | Import arXiv paper from selection or clipboard | Opens the import modal prefilled |
| `cite-paper` | Cite paper | Needs an active editor |

## Network and external services

All requests use Obsidian's `requestUrl`, which avoids CORS and works on mobile. Don't use `fetch` or Node `http`.

| Endpoint | When |
|---|---|
| `https://export.arxiv.org/api/query?id_list=…` | Direct import by ID/URL |
| `https://export.arxiv.org/api/query?search_query=…` | Search in the import modal (only when the user runs it) |
| `https://arxiv.org/bibtex/<id>` | Only if `{{bibtex}}` is used or mapped |
| `https://arxiv.org/pdf/<id>.pdf` | Only if `{{pdf}}` is used or mapped |

- Only paper IDs and search queries are sent. No vault content or personal data is sent, except text the user selected and chose to import from.
- `importFromSelectionOrClipboard()` uses clipboard text only if it contains an arXiv ID. Never prefill the import modal with other clipboard text, because it searches (sends) whatever is filled in.
- **Rate limit:** arXiv's API terms allow at most one request every 3 seconds. `queryArxiv()` enforces this for every API call through module-level state (`lastApiRequestAt`). It reserves the next slot *before* sleeping, so simultaneous calls queue up instead of firing together. The import modal also waits out `msUntilNextApiRequest()` before it checks whether a search is still wanted, so only the newest one is sent. PDF and BibTeX downloads go to `arxiv.org` (not the API) and aren't throttled.
- **arXiv brand rules** (https://info.arxiv.org/brand/brand-guidelines.html):
  - Don't use the arXiv logo.
  - Don't imply endorsement.
  - Don't use "arXiv" in the product name in a way that implies an official connection.
  - The README must keep arXiv's acknowledgement statement.
- PDFs may be saved for personal or research use. Never bundle, host or redistribute e-prints.
- `README.md` discloses these requests (Obsidian policy). Keep these README sections in sync with the code: **Network use and privacy**, the **Variables** table (same names, order and examples as the settings tab), and **Acknowledgements**.

## Mobile and minimum app version

- `isDesktopOnly: false`. The current code uses only mobile-safe APIs: `requestUrl`, `DOMParser`, vault and fileManager APIs, `SuggestModal`, `AbstractInputSuggest`, and `navigator.clipboard`. Keep it that way: no `fs`, `path`, `electron`, or other Node/Electron APIs.
- Don't use regex lookbehind (`(?<=`, `(?<!`). iOS before 16.4 can't parse it, so the whole plugin would fail to load.
- `minAppVersion` is **1.4.10**, set by the newest API used (`AbstractInputSuggest`). `processFrontMatter` needs 1.4.4. When you add an API, check its `@since` in `node_modules/obsidian/obsidian.d.ts`. The lint rule `obsidianmd/no-unsupported-api` also flags APIs newer than `minAppVersion`, and `versions.json` must match.

## Stable identifiers

Don't rename or remove these. Users' settings, hotkeys and templates depend on them.

- Plugin `id` (`paper-fetcher`)
- Command IDs (hotkeys are saved under them)
- Settings keys in `ArxivPluginSettings` (they are persisted in `data.json`)
- Variable `key`s. They appear in users' templates and saved `propertyMappings`. Renaming or removing one breaks existing templates silently, because unknown `{{keys}}` are left untouched. Adding new ones is always safe.

## Build, lint, test

```bash
npm install
npm run dev     # esbuild watch → main.js at the plugin root
npm run build   # tsc --noEmit + production bundle
npm run lint    # eslint with eslint-plugin-obsidianmd
npm run format  # Prettier: rewrite src/ in place
npm run format:check  # Prettier: report unformatted files without changing them
```

- To test, clone the repo into a separate test vault at `<vault>/.obsidian/plugins/paper-fetcher`, so that the built `main.js` loads directly. Reload the plugin in Obsidian after each build.
- There are no automated tests. Verify with `npm run format`, `npm run build` and `npm run lint`, then try the changed commands in the test vault.
- `main.js` and `data.json` are git-ignored. Don't commit them.

---

# General Obsidian plugin guidelines

## Code conventions

- TypeScript `strict`. Prefer `async/await`, and handle errors gracefully: user-facing failures become a `Notice`. Use `errorMessage(error)` from `utils.ts` to format caught errors.
- Keep `main.ts` focused on lifecycle and command registration. Feature logic goes in modules.
- Split files that grow well past 300 lines. `variables.ts` is long mostly because of registry data, which is fine.
- Formatting is done by Prettier (`.prettierrc.json`): tabs, width 4, 100-column lines, double quotes. Don't hand-format; run `npm run format`.
- Bundle everything into `main.js`. Avoid large dependencies.
- Register all DOM, app, and interval listeners with `this.register*` helpers so unloading is clean.

## Manifest and releases

- `manifest.json` needs `id`, `name`, `version` (SemVer), `minAppVersion`, `description`, `isDesktopOnly`. Canonical rules: https://github.com/obsidianmd/obsidian-releases/blob/master/.github/workflows/validate-plugin-entry.yml
- To release:
  1. Bump `version` in `manifest.json` and map it in `versions.json` (`npm version` runs `version-bump.mjs`).
  2. Make the GitHub release tag exactly equal to the version, with no leading `v`.
  3. Pushing the tag runs `.github/workflows/release.yml`, which builds the plugin and creates a **draft** release with `main.js`, `manifest.json`, and `styles.css` (if present). Publish the draft by hand.

## Security and privacy (Obsidian developer policies)

- Make network requests only when a feature needs them, and disclose them in the README.
- No telemetry. Never execute remote code.
- Read and write only inside the vault, apart from the clipboard, which is used only when the user runs a command for it. Don't collect vault contents or personal data.

## UX and copy

- Use sentence case for headings, buttons, setting names, command names, and the registry `label`s. Lint checks UI strings, but not registry data.
- The `obsidianmd/ui/sentence-case` rule is configured in `eslint.config.mts` with the words whose casing must be kept (arXiv, BibTeX, PDF, YAML, …). Custom lists **replace** the rule's defaults, so add new brand names or acronyms there.
- Keep in-app strings short and clear. Use **bold** for literal UI labels in docs, and arrows for navigation (**Settings → Community plugins**).
- Don't spam Notices. A persistent (`0` timeout) Notice must always be hidden in a `finally`.

## Performance

- Keep `onload` light. No network or vault scans at startup.
- Debounce anything triggered by typing or file events.

## References

- API docs: https://docs.obsidian.md
- Developer policies: https://docs.obsidian.md/Developer+policies
- Plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- Style guide: https://help.obsidian.md/style-guide
- arXiv API user manual: https://info.arxiv.org/help/api/user-manual.html
