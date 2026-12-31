import { App, FrontMatterCache, TFile, normalizePath, parseFrontMatterAliases } from "obsidian";
import { ArxivPaper } from "./arxiv";
import { buildCiteKey, getLastName, getShortTitle, joinLastNames } from "./citations";
import { ArxivPluginSettings } from "./settings";
import { VARIABLE_REGISTRY, VariableKey } from "./variables";

/** A note about a paper, read from Obsidian's metadata cache. */
export interface PaperNote {
	file: TFile;
	/** The title property, or the file name if there is none. */
	title: string;
	/** Where `title` came from, e.g. "File name". */
	titleSource: string;
	authors: string[];
	year?: string;
	aliases: string[];
	/** In-text citation, e.g. "Vaswani et al. (2017)". */
	cite?: string;
	/** Where `cite` came from, e.g. "Authors and year". */
	citeSource?: string;
	/** Citation key, e.g. "vaswani2017attention". */
	citeKey?: string;
}

/** A suggested display text for a link, and a short label saying where it came from. */
export interface LinkText {
	text: string;
	source: string;
}

//#region Helpers

/** Matches the format of `{{cite}}`, capturing the year. */
const CITE_YEAR = / \((\d{4})\)$/;

function isEmptyValue(value: unknown): boolean {
	return value == null || value === "" || (Array.isArray(value) && value.length === 0);
}

/** Reads a text or list property as strings, turning `[[Name]]` into `Name`. */
function toStrings(value: unknown): string[] {
	const items: unknown[] = Array.isArray(value) ? value : [value];
	return items
		.filter((item) => typeof item === "string" || typeof item === "number")
		.map((item) =>
			String(item)
				.replace(/^\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]$/, "$1")
				.trim(),
		)
		.filter(Boolean);
}

/**
 * Lists the property names that can hold a variable. Names are configurable, so this gives the
 * name in the current settings, then the suggested one (for notes that were written by hand or
 * imported under different settings). The suggested name is skipped if the settings use it for
 * another variable, e.g. if the short title is saved as "title".
 */
function getPropertyNames(key: VariableKey, settings: ArxivPluginSettings): string[] {
	const mapped = settings.propertyMappings.find((m) => m.variableKey === key)?.propertyName;
	const suggested = VARIABLE_REGISTRY.find((def) => def.key === key)?.suggestedProperty;
	const isTaken = settings.propertyMappings.some(
		(m) => m.variableKey !== key && m.propertyName.trim() === suggested,
	);
	return [mapped?.trim(), isTaken ? undefined : suggested].filter((name): name is string =>
		Boolean(name),
	);
}

/** Reads the property that holds a variable, or returns an empty list if there is none. */
function readVariable(
	frontmatter: FrontMatterCache | undefined,
	key: VariableKey,
	settings: ArxivPluginSettings,
): string[] {
	for (const name of getPropertyNames(key, settings)) {
		const values = toStrings(frontmatter?.[name]);
		if (values.length > 0) return values;
	}
	return [];
}

/** The variables that list every author's full name, plainest first. */
const AUTHOR_KEYS = [
	"authors",
	"authors_wikilinks",
	"authors_arxiv_links",
	"authors_with_affiliations",
] as const;

/**
 * Removes the affiliation from "Ashish Vaswani (Google Brain)". Only the last pair of brackets
 * is removed, because names can contain some too, as in "Yuji (Alice) Zhang (MIT)".
 */
function removeAffiliation(name: string): string {
	if (!name.endsWith(")")) return name;

	// Affiliations can have brackets of their own, so step back to the one that opens the last pair
	let depth = 0;
	for (let i = name.length - 1; i > 0; i--) {
		if (name[i] === ")") depth++;
		else if (name[i] === "(") depth--;
		if (depth === 0) return name.slice(0, i).trim();
	}
	return name.replace(/\s\(.*$/, ""); // The brackets don't match up
}

/** Reads a list of names, turning `[Name](url)` and "Name (affiliation)" into plain names. */
function readNames(
	frontmatter: FrontMatterCache | undefined,
	key: VariableKey,
	settings: ArxivPluginSettings,
): string[] {
	for (const property of getPropertyNames(key, settings)) {
		const value: unknown = frontmatter?.[property];
		// `authors: "{{authors}}"` in a template gives one comma-separated string, not a list.
		// Commas inside brackets belong to an affiliation.
		const items = typeof value === "string" ? value.split(/,\s*(?![^()]*\))/) : value;
		const names = toStrings(items)
			.map((name) => removeAffiliation(name.replace(/^\[(.*)\]\(.*\)$/, "$1")))
			.filter(Boolean);
		if (names.length > 0) return names;
	}
	return [];
}

function readAuthors(
	frontmatter: FrontMatterCache | undefined,
	settings: ArxivPluginSettings,
): string[] {
	for (const key of AUTHOR_KEYS) {
		const authors = readNames(frontmatter, key, settings);
		if (authors.length > 0) return authors;
	}
	return [];
}

function readYear(
	frontmatter: FrontMatterCache | undefined,
	settings: ArxivPluginSettings,
): string | undefined {
	for (const key of ["published_year", "published_date", "published_datetime"] as const) {
		const year = readVariable(frontmatter, key, settings)[0]?.match(/^\d{4}/)?.[0];
		if (year) return year;
	}
	return undefined;
}

/** Builds the citation and citation key, if the authors' last names and the year are known. */
function buildCitation(
	lastNames: string[],
	year: string | undefined,
	title: string,
): { cite?: string; citeKey?: string } {
	const [firstLastName] = lastNames;
	if (!firstLastName || !year) return {};
	return {
		cite: `${joinLastNames(lastNames)} (${year})`,
		citeKey: buildCiteKey(firstLastName, year, title),
	};
}

function readPaperNote(app: App, file: TFile, settings: ArxivPluginSettings): PaperNote {
	const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
	const authors = readAuthors(frontmatter, settings);
	const year = readYear(frontmatter, settings);
	const aliases = parseFrontMatterAliases(frontmatter) ?? [];
	const titleProperty = readVariable(frontmatter, "title", settings)[0];
	const title = titleProperty ?? file.basename;
	const lastNames =
		authors.length > 0
			? authors.map((name) => getLastName(name))
			: readNames(frontmatter, "authors_last_names", settings);
	const built = buildCitation(lastNames, year, title);

	const parenthetical = readVariable(frontmatter, "cite_parenthetical", settings)[0];
	const citationAuthor = readVariable(frontmatter, "citation_author", settings)[0];

	// The built-in templates save the citation only as an alias, hence the last fallback
	const citeOptions: Partial<LinkText>[] = [
		{ text: readVariable(frontmatter, "cite", settings)[0], source: "Citation property" },
		{
			// "Vaswani et al., 2017" -> "Vaswani et al. (2017)"
			text: parenthetical?.replace(/,? (\d{4})$/, " ($1)"),
			source: "Citation property",
		},
		{ text: built.cite, source: "Authors and year" },
		{
			text: citationAuthor && year ? `${citationAuthor} (${year})` : undefined,
			source: "Authors and year",
		},
		{ text: aliases.find((alias) => CITE_YEAR.test(alias)), source: "Alias" },
	];
	const citation = citeOptions.find((option) => option.text);
	const citeKeyProperty =
		readVariable(frontmatter, "cite_key", settings)[0] ??
		readVariable(frontmatter, "cite_key_short", settings)[0];

	return {
		file,
		title,
		titleSource: titleProperty ? "Title" : "File name",
		authors,
		year: year ?? citation?.text?.match(CITE_YEAR)?.[1],
		aliases,
		cite: citation?.text,
		citeSource: citation?.source,
		citeKey: citeKeyProperty ?? built.citeKey,
	};
}

/**
 * Returns the folder to look for papers in: the one in the settings, else the notes folder, else
 * the vault root ("/") if there is no notes folder or it doesn't exist.
 */
function getSearchFolder(app: App, settings: ArxivPluginSettings): string {
	const citeFolder = settings.citeFolder.trim();
	if (citeFolder) return normalizePath(citeFolder);

	const notesFolder = normalizePath(settings.notesFolder.trim());
	return app.vault.getAbstractFileByPath(notesFolder) ? notesFolder : "/";
}

/** Returns the check for whether a note counts as a paper, based on the cite folder and property. */
function createPaperFilter(app: App, settings: ArxivPluginSettings): (file: TFile) => boolean {
	const folder = getSearchFolder(app, settings);
	const property = settings.citeProperty.trim();

	return (file) => {
		if (folder && folder !== "/" && !file.path.startsWith(`${folder}/`)) return false;
		if (!property) return true;
		return !isEmptyValue(app.metadataCache.getFileCache(file)?.frontmatter?.[property]);
	};
}

//#endregion

/**
 * Lists the notes that count as papers, most recently modified first. Skips the note template
 * and `currentFile`, the note being written in.
 */
export function findPaperNotes(
	app: App,
	settings: ArxivPluginSettings,
	currentFile: TFile | null,
): PaperNote[] {
	const isPaper = createPaperFilter(app, settings);
	const templatePath = normalizePath(settings.templatePath.trim());

	return app.vault
		.getMarkdownFiles()
		.filter((file) => file.path !== currentFile?.path && file.path !== templatePath)
		.filter(isPaper)
		.sort((a, b) => b.stat.mtime - a.stat.mtime)
		.map((file) => readPaperNote(app, file, settings));
}

/**
 * Describes a note that was just imported. Uses the paper's metadata instead of the note's
 * properties, because Obsidian may not have indexed the new note yet.
 */
export function createImportedPaperNote(file: TFile, paper: ArxivPaper): PaperNote {
	const authors = paper.authors.map((a) => a.name);
	const year = paper.published.slice(0, 4);
	return {
		file,
		title: paper.title,
		titleSource: "Title",
		authors,
		year,
		aliases: [],
		citeSource: "Authors and year",
		...buildCitation(
			authors.map((name) => getLastName(name)),
			year,
			paper.title,
		),
	};
}

/**
 * Lists display texts for a link to a paper, without duplicates.
 *
 * @param selection - Text selected in the editor. Offered first if it fits on one line, because
 * the link will replace it.
 */
export function getLinkTexts(note: PaperNote, selection: string): LinkText[] {
	const { cite, citeSource = "", citeKey = "" } = note;
	const options: LinkText[] = [
		{ text: selection.includes("\n") ? "" : selection.trim(), source: "Selected text" },
		{ text: cite ?? "", source: citeSource },
		// Same format as {{cite_parenthetical}}
		{ text: cite?.replace(CITE_YEAR, ", $1") ?? "", source: citeSource },
		{ text: note.title, source: note.titleSource },
		// Dropped as a duplicate below if the title has no colon
		{ text: getShortTitle(note.title), source: "Short title" },
		{ text: citeKey, source: "Citation key" },
		...note.aliases.map((alias) => ({ text: alias, source: "Alias" })),
	];

	// Keep the first of any duplicates
	const seen = new Set<string>();
	return options.filter(({ text }) => {
		if (!text || seen.has(text)) return false;
		seen.add(text);
		return true;
	});
}
