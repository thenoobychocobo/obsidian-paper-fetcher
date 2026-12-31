import { App, Notice, TFile, normalizePath, requestUrl } from "obsidian";
import { ArxivPaper, fetchArxivBibtex } from "./arxiv";
import { DEFAULT_TEMPLATE } from "./defaultTemplate";
import { ArxivPluginSettings } from "./settings";
import { errorMessage } from "./utils";
import {
	ResolvedVariables,
	VARIABLE_REGISTRY,
	VariableKey,
	interpolateTemplate,
	resolveVariables,
} from "./variables";

//#region Helpers

/** Characters that are invalid in file names or that break `[[wikilinks]]`. */
const UNSAFE_CHARS = new Set('\\/*?"<>|#^[]');
/** Keeps long formats (e.g. `{{authors}}`) under OS file name limits. */
const MAX_FILE_NAME_LENGTH = 200;

/**
 * Makes a string safe as a file name and as a wikilink target: colons become
 * " - ", unsafe characters are dropped, and whitespace runs collapse to one space.
 * Leading dots are dropped too, because Obsidian ignores files that start with one.
 */
function sanitizeFileName(name: string): string {
	const cleaned = Array.from(name, (char) => {
		if (char === ":") return " - ";
		return UNSAFE_CHARS.has(char) ? "" : char;
	}).join("");

	return cleaned
		.replace(/^[\s.]+/, "")
		.split(/\s+/)
		.filter(Boolean)
		.join(" ")
		.slice(0, MAX_FILE_NAME_LENGTH)
		.trim();
}

/**
 * Builds a file name (without extension) from a filename format. Falls back to
 * the paper's title, with a notice, if the result is empty or still contains an
 * unknown `{{placeholder}}`.
 */
function buildFileName(format: string, vars: ResolvedVariables, paper: ArxivPaper): string {
	const name = sanitizeFileName(interpolateTemplate(format, vars));
	if (name && !name.includes("{{")) return name;

	new Notice(`Filename format "${format}" gave an invalid name. Using the paper title instead.`);
	return sanitizeFileName(paper.title);
}

/**
 * Ensures a folder path exists in the vault, creating it if needed.
 */
export async function ensureFolderExists(app: App, folderPath: string): Promise<void> {
	const normalized = normalizePath(folderPath.trim());
	if (!normalized || normalized === "/") return;

	if (!app.vault.getAbstractFileByPath(normalized)) {
		await app.vault.createFolder(normalized);
	}
}

/**
 * Reads the user's configured template file, falling back to DEFAULT_TEMPLATE.
 */
async function loadTemplate(app: App, templatePath: string): Promise<string> {
	const trimmed = templatePath.trim();
	if (!trimmed) return DEFAULT_TEMPLATE;

	const file = app.vault.getAbstractFileByPath(normalizePath(trimmed));
	if (file instanceof TFile) {
		return await app.vault.cachedRead(file);
	}

	new Notice(`Template "${trimmed}" not found. Using default template.`);
	return DEFAULT_TEMPLATE;
}

/**
 * Matches a frontmatter line whose whole value is one variable, such as `title: {{title}}` or
 * `- {{cite}}`. Captures the part before the value, a single quote (if used) and the variable.
 */
const WHOLE_VALUE = /^([ \t]*(?:-|[^\s#].*?:)[ \t]+)('?)\{\{ *(\w+) *\}\}\2[ \t]*$/;

/**
 * Fills in one line of a template's frontmatter. A variable that is the whole value is written
 * as YAML that suits its type, so lists become real lists and a colon in a title does no harm.
 * Otherwise it is filled in as text, and only escaped inside double quotes.
 */
function renderFrontmatterLine(line: string, vars: ResolvedVariables): string {
	const [, prefix = "", quote, key] = line.match(WHOLE_VALUE) ?? [];
	const definition = VARIABLE_REGISTRY.find((def) => def.key === key);

	if (!definition) {
		const escapeYaml = (value: string) => JSON.stringify(value).slice(1, -1);
		return line.replace(/"[^"]*"|\{\{ *\w+ *\}\}/g, (part) =>
			interpolateTemplate(part, vars, part.startsWith('"') ? escapeYaml : undefined),
		);
	}

	const value = vars[definition.key];
	const isListItem = prefix.trim() === "-";
	if (value === undefined || (Array.isArray(value) && value.length === 0)) {
		return isListItem ? "" : prefix.trimEnd();
	}

	// JSON strings and arrays are also valid YAML
	if (Array.isArray(value) && !quote) {
		return isListItem
			? value.map((item) => prefix + JSON.stringify(item)).join("\n")
			: prefix + JSON.stringify(value);
	}
	const text = Array.isArray(value) ? value.join(", ") : String(value);
	// Numbers and dates are safe as they are. Quotes would turn a number into text.
	return prefix + (definition.type === "text" || quote ? JSON.stringify(text) : text);
}

/** Fills in a note template. Frontmatter needs valid YAML, while the body is plain text. */
function renderNote(template: string, vars: ResolvedVariables): string {
	const frontmatter = template.match(/^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/)?.[0] ?? "";
	const body = template.slice(frontmatter.length);
	return (
		frontmatter.replace(/.+/g, (line) => renderFrontmatterLine(line, vars)) +
		interpolateTemplate(body, vars)
	);
}

/**
 * Smart trigger check: returns true if a variable is either used in the
 * template body OR mapped to a non-empty YAML property in Settings.
 */
function needsVariable(key: VariableKey, template: string, settings: ArxivPluginSettings): boolean {
	const inTemplate = new RegExp(`\\{\\{ *${key} *\\}\\}`).test(template);
	const inProperties = settings.propertyMappings.some(
		(m) => m.variableKey === key && m.propertyName.trim() !== "",
	);
	return inTemplate || inProperties;
}

/**
 * Downloads the paper's PDF into `settings.pdfFolder` (skipping if it already exists)
 * and returns a wikilink to the saved file, or `undefined` (with a Notice) on failure.
 */
async function downloadPdf(
	app: App,
	paper: ArxivPaper,
	vars: ResolvedVariables,
	settings: ArxivPluginSettings,
): Promise<string | undefined> {
	const loadingNotice = new Notice(`Downloading PDF for "${paper.title}"...`, 0);
	try {
		await ensureFolderExists(app, settings.pdfFolder);

		const format = settings.pdfFileNameFormat || "{{title}}";
		const pdfFileName = `${buildFileName(format, vars, paper)}.pdf`;
		const pdfPath = normalizePath(`${settings.pdfFolder.trim()}/${pdfFileName}`);

		// Skip downloading if the PDF already exists in the vault
		if (!app.vault.getAbstractFileByPath(pdfPath)) {
			const response = await requestUrl({ url: paper.pdfUrl });
			await app.vault.createBinary(pdfPath, response.arrayBuffer);
		}
		return `[[${pdfFileName}]]`;
	} catch (error) {
		new Notice(`PDF download failed: ${errorMessage(error)}`);
		return undefined;
	} finally {
		loadingNotice.hide();
	}
}

/**
 * Replaces the key of a BibTeX entry ("@misc{oldkey," -> "@misc{newkey,"), so that it
 * matches `{{cite_key}}`. arXiv generates its own, different key.
 */
function replaceBibtexKey(bibtex: string, key: string): string {
	return bibtex.replace(/^(\s*@\w+\s*\{)[^,]*,/, (_match, start: string) => `${start}${key},`);
}

/** Fetches the paper's BibTeX, or returns `undefined` (with a Notice) on failure. */
async function fetchBibtex(
	paper: ArxivPaper,
	vars: ResolvedVariables,
): Promise<string | undefined> {
	const loadingNotice = new Notice("Fetching BibTeX from arXiv...", 0);
	try {
		const bibtex = await fetchArxivBibtex(paper.id);
		const key = vars.cite_key;
		return typeof key === "string" ? replaceBibtexKey(bibtex, key) : bibtex;
	} catch (error) {
		new Notice(`BibTeX fetch failed: ${errorMessage(error)}`);
		return undefined;
	} finally {
		loadingNotice.hide();
	}
}

//#endregion

/**
 * Creates a Markdown note for an arXiv paper using the user's template,
 * smart on-demand PDF/BibTeX fetching, and native YAML property injection. If a note with
 * the same path exists, it is returned unchanged with `isNew: false`.
 */
export async function createPaperNote(
	app: App,
	paper: ArxivPaper,
	settings: ArxivPluginSettings,
): Promise<{ file: TFile; isNew: boolean }> {
	const template = await loadTemplate(app, settings.templatePath);
	const vars = resolveVariables(paper);

	// Compute the note path first, so nothing is downloaded if the note already exists
	const fileName = `${buildFileName(settings.noteFileNameFormat || "{{title}}", vars, paper)}.md`;
	const filePath = normalizePath(`${settings.notesFolder.trim()}/${fileName}`);
	const existing = app.vault.getAbstractFileByPath(filePath);
	if (existing instanceof TFile) {
		return { file: existing, isNew: false };
	}

	// Smart triggers: only make these network requests if the variable is used, and run
	// them in parallel. Failures are non-fatal: the value just stays undefined.
	[vars.pdf, vars.bibtex] = await Promise.all([
		needsVariable("pdf", template, settings)
			? downloadPdf(app, paper, vars, settings)
			: undefined,
		needsVariable("bibtex", template, settings) ? fetchBibtex(paper, vars) : undefined,
	]);

	// 1. Create the note from the interpolated template
	await ensureFolderExists(app, settings.notesFolder);
	const file = await app.vault.create(filePath, renderNote(template, vars));

	// 2. Inject YAML properties in the exact order configured in Settings
	const activeMappings = settings.propertyMappings.filter((m) => m.propertyName.trim() !== "");
	if (activeMappings.length > 0) {
		try {
			await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				for (const mapping of activeMappings) {
					const value = vars[mapping.variableKey];
					if (value === undefined) continue;
					if (Array.isArray(value) && value.length === 0) continue;

					fm[mapping.propertyName.trim()] = value;
				}
			});
		} catch (error) {
			// Usually invalid YAML in the template's frontmatter, e.g. an unquoted `By {{title}}` with a colon.
			// The note already exists, so report the problem instead of failing the import.
			new Notice(`Note created, but properties could not be written: ${errorMessage(error)}`);
		}
	}

	return { file, isNew: true };
}
