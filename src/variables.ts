import { ArxivPaper } from "./arxiv";
import { getCategoryName } from "./categories";
import {
	ReferenceData,
	buildCiteKey,
	buildReference,
	formatCitationAuthor,
	getArxivDoiUrl,
	getLastName,
	getShortTitle,
} from "./citations";

export type ObsidianPropertyType = "text" | "number" | "list" | "date" | "datetime";

export interface VariableDefinition {
	/** Internal key and template variable name (e.g., "title" -> {{title}}). */
	key: string;
	/** Human-readable name displayed in the Settings panel. */
	label: string;
	/** What the variable contains. Put sample values in `example` instead. */
	description: string;
	/**
	 * Sample value shown in the Settings panel ("" = no example is shown). Use "Attention Is All
	 * You Need" (1706.03762) where it has a value that shows the variable well.
	 */
	example: string;
	/** Obsidian property type so users can avoid type clashes. */
	type: ObsidianPropertyType;
	/** Greyed-out placeholder shown in the Settings text box. Use kebab-case, unique per variable. */
	suggestedProperty: string;
	/**
	 * If true, filled in when the user selects **Apply recommended**. Keep this to a short set
	 * that suits most papers, including the title, authors and date that **Cite paper** reads.
	 */
	recommended?: boolean;
}

export const VARIABLE_REGISTRY = [
	// --- Core Metadata ---
	{
		key: "arxiv_id",
		label: "arXiv ID",
		description: "Base arXiv ID without version.",
		example: "1706.03762",
		type: "text",
		suggestedProperty: "arxiv-id",
		recommended: true,
	},
	{
		key: "arxiv_version",
		label: "Version",
		description: "Paper version suffix.",
		example: "v7",
		type: "text",
		suggestedProperty: "version",
	},
	{
		key: "arxiv_id_versioned",
		label: "arXiv ID (with version)",
		description: "Full arXiv ID including version.",
		example: "1706.03762v7",
		type: "text",
		suggestedProperty: "arxiv-id-versioned",
	},
	{
		key: "title",
		label: "Title",
		description: "Full paper title.",
		example: "Attention Is All You Need",
		type: "text",
		suggestedProperty: "title",
		recommended: true,
	},
	{
		key: "short_title",
		label: "Short title",
		description: "Title text before the first colon, or the full title if there is no colon.",
		example: "BERT",
		type: "text",
		suggestedProperty: "short-title",
	},
	{
		key: "abstract",
		label: "Abstract",
		description: "Full paper abstract.",
		example: "",
		type: "text",
		suggestedProperty: "abstract",
	},
	{
		key: "comment",
		label: "Comment",
		description: "Author comment when present.",
		example: "15 pages, 5 figures",
		type: "text",
		suggestedProperty: "comment",
	},
	{
		key: "journal_ref",
		label: "Journal reference",
		description: "Journal publication reference when present.",
		example: "Phys. Rev. Lett. 116, 061102 (2016)",
		type: "text",
		suggestedProperty: "journal-ref",
	},
	{
		key: "doi",
		label: "DOI",
		description: "Publisher DOI when the authors have added one.",
		example: "10.1103/PhysRevLett.116.061102",
		type: "text",
		suggestedProperty: "doi",
	},
	{
		key: "arxiv_doi",
		label: "arXiv DOI",
		description: "DOI issued by arXiv. Available for every paper.",
		example: "10.48550/arXiv.1706.03762",
		type: "text",
		suggestedProperty: "arxiv-doi",
	},

	// --- Dates ---
	{
		key: "published_date",
		label: "Published date",
		description: "Submission date of v1 (YYYY-MM-DD).",
		example: "2017-06-12",
		type: "date",
		suggestedProperty: "published",
		recommended: true,
	},
	{
		key: "published_datetime",
		label: "Published date & time",
		description: "Full ISO timestamp of v1.",
		example: "2017-06-12T17:57:34Z",
		type: "datetime",
		suggestedProperty: "published-at",
	},
	{
		key: "published_year",
		label: "Published year",
		description: "4-digit publication year of v1.",
		example: "2017",
		type: "text",
		suggestedProperty: "year",
	},
	{
		key: "published_month",
		label: "Published month",
		description: "2-digit publication month of v1.",
		example: "06",
		type: "text",
		suggestedProperty: "month",
	},
	{
		key: "updated_date",
		label: "Updated date",
		description: "Submission date of latest version (YYYY-MM-DD).",
		example: "2023-08-02",
		type: "date",
		suggestedProperty: "updated",
	},
	{
		key: "updated_datetime",
		label: "Updated date & time",
		description: "Full ISO timestamp of latest version.",
		example: "2023-08-02T00:41:18Z",
		type: "datetime",
		suggestedProperty: "updated-at",
	},
	{
		key: "import_date",
		label: "Import date",
		description: "Date you imported the paper (YYYY-MM-DD).",
		example: "2026-01-31",
		type: "date",
		suggestedProperty: "imported",
	},
	{
		key: "import_datetime",
		label: "Import date & time",
		description: "Local date and time you imported the paper.",
		example: "2026-01-31T14:30:00",
		type: "datetime",
		suggestedProperty: "imported-at",
	},

	// --- Authors & Citations ---
	{
		key: "authors",
		label: "Authors",
		description: "List of author names.",
		example: '["Ashish Vaswani", "Noam Shazeer", ...]',
		type: "list",
		suggestedProperty: "authors",
		recommended: true,
	},
	{
		key: "authors_wikilinks",
		label: "Authors (wikilinks)",
		description: "Authors formatted as Obsidian links.",
		example: '["[[Ashish Vaswani]]", ...]',
		type: "list",
		suggestedProperty: "author-links",
	},
	{
		key: "authors_arxiv_links",
		label: "Authors (arXiv search links)",
		description:
			"Authors as Markdown links to arXiv author search. Best in the note body, because Obsidian doesn't render Markdown in properties.",
		example: '["[Ashish Vaswani](https://arxiv.org/search/...)", ...]',
		type: "list",
		suggestedProperty: "author-arxiv-links",
	},
	{
		key: "authors_with_affiliations",
		label: "Authors (with affiliations)",
		description:
			"Author names, with affiliations when arXiv provides them. Most papers have none.",
		example: '["Ashish Vaswani (Google Brain)", ...]',
		type: "list",
		suggestedProperty: "authors-with-affiliations",
	},
	{
		key: "authors_last_names",
		label: "Authors (last names)",
		description: "List of author last names.",
		example: '["Vaswani", "Shazeer", ...]',
		type: "list",
		suggestedProperty: "author-last-names",
	},
	{
		key: "author_count",
		label: "Author count",
		description: "Number of authors.",
		example: "8",
		type: "number",
		suggestedProperty: "author-count",
	},
	{
		key: "first_author",
		label: "First author",
		description: "Full name of the first author.",
		example: "Ashish Vaswani",
		type: "text",
		suggestedProperty: "first-author",
	},
	{
		key: "first_author_last",
		label: "First author (last name)",
		description: "Last name of the first author.",
		example: "Vaswani",
		type: "text",
		suggestedProperty: "first-author-last",
	},
	{
		key: "last_author",
		label: "Last author",
		description: "Full name of the last author, often the senior author.",
		example: "Illia Polosukhin",
		type: "text",
		suggestedProperty: "last-author",
	},
	{
		key: "citation_author",
		label: "Citation author",
		description: "Short author citation (handles 1, 2, or 3+ authors).",
		example: "Vaswani et al.",
		type: "text",
		suggestedProperty: "citation-author",
	},
	{
		key: "cite",
		label: "Inline citation",
		description: "Author-year citation for use in a sentence.",
		example: "Vaswani et al. (2017)",
		type: "text",
		suggestedProperty: "cite",
	},
	{
		key: "cite_parenthetical",
		label: "Inline citation (parenthetical)",
		description: "Author-year citation for use inside parentheses (parentheses not included).",
		example: "Vaswani et al., 2017",
		type: "text",
		suggestedProperty: "cite-parenthetical",
	},
	{
		key: "cite_key",
		label: "Citation key",
		description:
			"Citation key made of last name, year, and first main word of the title. The BibTeX entry uses the same key.",
		example: "vaswani2017attention",
		type: "text",
		suggestedProperty: "cite-key",
	},
	{
		key: "reference_apa",
		label: "Full reference (APA)",
		description: "Bibliography entry in a style similar to APA (7th edition).",
		example:
			"Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention Is All You Need. arXiv. https://doi.org/10.48550/arXiv.1706.03762",
		type: "text",
		suggestedProperty: "reference-apa",
	},
	{
		key: "reference_mla",
		label: "Full reference (MLA)",
		description: "Bibliography entry in a style similar to MLA (9th edition).",
		example:
			'Vaswani, Ashish, et al. "Attention Is All You Need." arXiv, 12 June 2017, https://doi.org/10.48550/arXiv.1706.03762.',
		type: "text",
		suggestedProperty: "reference-mla",
	},
	{
		key: "reference_chicago",
		label: "Full reference (Chicago)",
		description:
			"Bibliography entry in a style similar to Chicago notes and bibliography (18th edition).",
		example:
			'Vaswani, Ashish, Noam Shazeer, Niki Parmar, et al. "Attention Is All You Need." Preprint, arXiv, June 12, 2017. https://doi.org/10.48550/arXiv.1706.03762.',
		type: "text",
		suggestedProperty: "reference-chicago",
	},
	{
		key: "reference_ieee",
		label: "Full reference (IEEE)",
		description: "Bibliography entry in a style similar to IEEE, without the [1] number.",
		example: 'A. Vaswani et al., "Attention Is All You Need," 2017, arXiv:1706.03762.',
		type: "text",
		suggestedProperty: "reference-ieee",
	},
	{
		key: "cite_key_short",
		label: "Citation key (short)",
		description: "Last name and year. Doesn't match the key in the BibTeX entry.",
		example: "Vaswani2017",
		type: "text",
		suggestedProperty: "cite-key-short",
	},
	{
		key: "affiliations",
		label: "Affiliations",
		description:
			"Author affiliations without duplicates, when arXiv provides them. Most papers have none.",
		example: '["Google Brain", "Google Research", "University of Toronto"]',
		type: "list",
		suggestedProperty: "affiliations",
	},

	// --- Categories ---
	{
		key: "primary_category",
		label: "Primary category (code)",
		description: "Primary arXiv category code.",
		example: "cs.CL",
		type: "text",
		suggestedProperty: "primary-category",
	},
	{
		key: "primary_category_full",
		label: "Primary category (full name)",
		description: "Full name of the primary category, or its code if the name is unknown.",
		example: "Computation and Language",
		type: "text",
		suggestedProperty: "primary-category-name",
	},
	{
		key: "categories",
		label: "Categories (codes)",
		description: "All category codes.",
		example: '["cs.CL", "cs.LG"]',
		type: "list",
		suggestedProperty: "categories",
	},
	{
		key: "categories_full",
		label: "Categories (full names)",
		description:
			"Full names of all categories, without duplicates. Codes with no known name are kept as they are.",
		example: '["Computation and Language", "Machine Learning"]',
		type: "list",
		suggestedProperty: "category-names",
		recommended: true,
	},
	{
		key: "category_tags",
		label: "Categories (tags)",
		description:
			"arXiv categories as nested Obsidian tags, without the #. Injecting into tags replaces any tags set in your template.",
		example: '["cs/CL", "cs/LG"]',
		type: "list",
		suggestedProperty: "tags",
	},

	// --- Links ---
	{
		key: "arxiv_url",
		label: "arXiv abstract URL",
		description: "Link to the arXiv abstract page.",
		example: "https://arxiv.org/abs/1706.03762",
		type: "text",
		suggestedProperty: "url",
		recommended: true,
	},
	{
		key: "arxiv_url_versioned",
		label: "arXiv abstract URL (with version)",
		description: "Link to the abstract page of the exact version you imported.",
		example: "https://arxiv.org/abs/1706.03762v7",
		type: "text",
		suggestedProperty: "url-versioned",
	},
	{
		key: "arxiv_html_url",
		label: "arXiv HTML URL",
		description: "Link to the HTML version on arXiv. Not every paper has one.",
		example: "https://arxiv.org/html/1706.03762",
		type: "text",
		suggestedProperty: "html-url",
	},
	{
		key: "pdf_url",
		label: "arXiv PDF URL",
		description: "Direct link to the PDF on arXiv.",
		example: "https://arxiv.org/pdf/1706.03762.pdf",
		type: "text",
		suggestedProperty: "pdf-url",
	},
	{
		key: "doi_url",
		label: "DOI URL",
		description: "Link for the publisher DOI when present.",
		example: "https://doi.org/10.1103/PhysRevLett.116.061102",
		type: "text",
		suggestedProperty: "doi-url",
	},
	{
		key: "arxiv_doi_url",
		label: "arXiv DOI URL",
		description: "Link for the DOI issued by arXiv.",
		example: "https://doi.org/10.48550/arXiv.1706.03762",
		type: "text",
		suggestedProperty: "arxiv-doi-url",
	},
	{
		key: "alphaxiv_url",
		label: "alphaXiv URL",
		description: "Link to the paper's discussion page on alphaXiv.",
		example: "https://www.alphaxiv.org/abs/1706.03762",
		type: "text",
		suggestedProperty: "alphaxiv-url",
	},

	// --- On-Demand (Smart Triggers) ---
	{
		key: "pdf",
		label: "Local PDF link",
		description:
			"Wikilink to the downloaded PDF. Setting this or using {{pdf}} in your template automatically enables PDF downloading.",
		example: "[[Attention Is All You Need.pdf]]",
		type: "text",
		suggestedProperty: "pdf",
		recommended: true,
	},
	{
		key: "bibtex",
		label: "BibTeX",
		description:
			"BibTeX entry fetched from arXiv, with its key replaced by {{cite_key}}. Setting this or using {{bibtex}} in your template automatically enables BibTeX fetching.",
		example: "@misc{vaswani2017attention, title={Attention Is All You Need}, ...}",
		type: "text",
		suggestedProperty: "bibtex",
	},
] as const satisfies readonly VariableDefinition[];

export type VariableKey = (typeof VARIABLE_REGISTRY)[number]["key"];

export type ResolvedVariables = Record<VariableKey, string | number | string[] | undefined>;

//#region Helpers

/** Local time as "YYYY-MM-DDTHH:mm:ss", the format Obsidian uses for datetime properties. */
function getLocalTimestamp(): string {
	const now = new Date();
	// toISOString() always prints UTC, so shift by the timezone offset to make it print local time
	return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

/** Turns category codes into nested tags ("cs.CL" -> "cs/CL"), since tags can't contain dots. */
function buildCategoryTags(codes: string[]): string[] {
	return codes.map((code) => code.replace(".", "/"));
}

function buildAuthorArxivLink(name: string): string {
	const url = `https://arxiv.org/search/?searchtype=author&query=${encodeURIComponent(name)}`;
	return `[${name}](${url})`;
}

//#endregion

/**
 * Computes all template variable values from a parsed {@link ArxivPaper}.
 * On-demand variables (`pdf`, `bibtex`) start `undefined`; the note creator
 * fills them in only when they are needed.
 */
export function resolveVariables(paper: ArxivPaper): ResolvedVariables {
	const publishedDate = paper.published.slice(0, 10);
	const publishedYear = paper.published.slice(0, 4);
	const importedAt = getLocalTimestamp();
	const arxivDoi = `10.48550/arXiv.${paper.id}`;
	const updatedDate = paper.updated.slice(0, 10);

	const authorNames = paper.authors.map((a) => a.name);
	const firstAuthor = authorNames[0];
	const firstAuthorLast = firstAuthor ? getLastName(firstAuthor) : undefined;
	const citationAuthor = formatCitationAuthor(authorNames) || undefined;

	const referenceData: ReferenceData = {
		title: paper.title,
		authors: authorNames,
		published: publishedDate,
		arxivId: paper.id,
	};

	// Deduplicate affiliations while preserving order
	const uniqueAffiliations = Array.from(
		new Set(paper.authors.map((a) => a.affiliation).filter((a): a is string => Boolean(a))),
	);

	return {
		// Core Metadata
		arxiv_id: paper.id,
		arxiv_version: paper.version,
		arxiv_id_versioned: paper.version ? `${paper.id}${paper.version}` : paper.id,
		title: paper.title,
		short_title: getShortTitle(paper.title),
		abstract: paper.summary,
		comment: paper.comment,
		journal_ref: paper.journalRef,
		doi: paper.doi,
		arxiv_doi: arxivDoi,

		// Dates
		published_date: publishedDate,
		published_datetime: paper.published,
		published_year: publishedYear,
		published_month: paper.published.slice(5, 7),
		updated_date: updatedDate,
		updated_datetime: paper.updated,
		import_date: importedAt.slice(0, 10),
		import_datetime: importedAt,

		// Authors & Citations
		authors: authorNames,
		authors_wikilinks: paper.authors.map((a) => `[[${a.name}]]`),
		authors_arxiv_links: paper.authors.map((a) => buildAuthorArxivLink(a.name)),
		authors_with_affiliations: paper.authors.map((a) =>
			a.affiliation ? `${a.name} (${a.affiliation})` : a.name,
		),
		authors_last_names: paper.authors.map((a) => getLastName(a.name)),
		author_count: paper.authors.length,
		first_author: firstAuthor,
		first_author_last: firstAuthorLast,
		last_author: paper.authors[paper.authors.length - 1]?.name,
		citation_author: citationAuthor,
		cite: citationAuthor ? `${citationAuthor} (${publishedYear})` : undefined,
		cite_parenthetical: citationAuthor ? `${citationAuthor}, ${publishedYear}` : undefined,
		cite_key: firstAuthorLast
			? buildCiteKey(firstAuthorLast, publishedYear, paper.title)
			: undefined,
		// Surnames can contain spaces ("van der Maaten"), but keys shouldn't
		cite_key_short: firstAuthorLast
			? `${firstAuthorLast.replace(/\s+/g, "")}${publishedYear}`
			: undefined,
		reference_apa: buildReference("apa", referenceData),
		reference_mla: buildReference("mla", referenceData),
		reference_chicago: buildReference("chicago", referenceData),
		reference_ieee: buildReference("ieee", referenceData),
		affiliations: uniqueAffiliations.length > 0 ? uniqueAffiliations : undefined,

		// Categories
		primary_category: paper.primaryCategory?.term,
		primary_category_full: paper.primaryCategory
			? getCategoryName(paper.primaryCategory.term)
			: undefined,
		categories: paper.categories.map((c) => c.term),
		// Different codes can share a name (cs.LG and stat.ML are both "Machine Learning")
		categories_full: Array.from(new Set(paper.categories.map((c) => getCategoryName(c.term)))),
		category_tags: buildCategoryTags(paper.categories.map((c) => c.term)),

		// Links
		arxiv_url: paper.absUrl,
		arxiv_url_versioned: `${paper.absUrl}${paper.version ?? ""}`,
		arxiv_html_url: `https://arxiv.org/html/${paper.id}`,
		pdf_url: paper.pdfUrl,
		doi_url: paper.doiUrl,
		arxiv_doi_url: getArxivDoiUrl(paper.id),
		alphaxiv_url: `https://www.alphaxiv.org/abs/${paper.id}`,

		// On-Demand
		pdf: undefined,
		bibtex: undefined,
	};
}

/**
 * Replaces `{{variable_key}}` placeholders in a string (for note bodies or file names).
 * Lists are joined with ", " and missing values become "". `{{ variable_key }}` works too.
 *
 * @param escape - Optionally applied to each value before it is inserted.
 */
export function interpolateTemplate(
	template: string,
	vars: ResolvedVariables,
	escape: (value: string) => string = (value) => value,
): string {
	return template.replace(/\{\{ *(\w+) *\}\}/g, (match, key: string) => {
		if (!(key in vars)) return match; // Leave unknown {{placeholders}} untouched
		const value = vars[key as VariableKey];
		if (value === undefined) return "";
		return escape(Array.isArray(value) ? value.join(", ") : String(value));
	});
}
