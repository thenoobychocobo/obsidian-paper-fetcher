import { requestUrl } from "obsidian";

/** XML namespace of arXiv's custom tags (e.g. `<arxiv:comment>`, `<arxiv:doi>`). */
const ARXIV_NS = "http://arxiv.org/schemas/atom";

//#region Interfaces

export interface ArxivAuthor {
	name: string;
	affiliation?: string;
}

export interface ArxivCategory {
	/** Category code (e.g. "cs.CL"). */
	term: string;
	/** Categorization scheme URI. */
	scheme: string;
}

/**
 * Metadata for an arXiv paper.
 *
 * @see https://info.arxiv.org/help/api/user-manual.html#332-entry-metadata
 */
export interface ArxivPaper {
	/** Base arXiv ID without version (e.g. "1706.03762"). */
	id: string;
	/** Version suffix (e.g. "v7"). */
	version?: string;
	title: string;
	/** The abstract. */
	summary: string;
	authors: ArxivAuthor[];
	/** ISO timestamp of the first version (v1). */
	published: string;
	/** ISO timestamp of the retrieved version. */
	updated: string;
	primaryCategory?: ArxivCategory;
	/** All arXiv categories, including the primary one. */
	categories: ArxivCategory[];
	/** Author's comment (e.g. "15 pages, 5 figures"). */
	comment?: string;
	journalRef?: string;
	doi?: string;
	/** PDF link for the bare ID, so it always points to the latest version. */
	pdfUrl: string;
	/** Abstract page link for the bare ID (latest version). */
	absUrl: string;
	doiUrl?: string;
}

//#endregion

//#region Response Parsing

function cleanText(text: string | null | undefined): string {
	return text?.replace(/\s+/g, " ").trim() ?? "";
}

function getText(parent: Element, selector: string): string {
	return cleanText(parent.querySelector(selector)?.textContent);
}

/** Reads a namespaced `<arxiv:...>` tag, returning `undefined` if missing or empty. */
function getArxivText(parent: Element, tagName: string): string | undefined {
	const text = cleanText(parent.getElementsByTagNameNS(ARXIV_NS, tagName)[0]?.textContent);
	return text || undefined;
}

/**
 * Extracts an arXiv ID from a raw ID or full arXiv URL.
 * Supports both modern (e.g. `1706.03762`) and pre-2007 (e.g. `hep-th/9901001`) IDs.
 *
 * @returns The ID (with version if present), or `null` if there is no valid ID.
 */
export function extractArxivId(input: string): string | null {
	const match = input.trim().match(/((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)/);
	return match?.[1] ?? null;
}

/** Parses a single Atom `<entry>` element from an arXiv API response. */
export function parseEntry(entry: Element): ArxivPaper {
	// <id> is a URL like "http://arxiv.org/abs/1706.03762v7"; split it into "1706.03762" and "v7"
	const fullId = extractArxivId(getText(entry, "id")) ?? getText(entry, "id");
	const version = fullId.match(/v\d+$/)?.[0];
	const id = version ? fullId.slice(0, -version.length) : fullId;

	const authors: ArxivAuthor[] = Array.from(entry.querySelectorAll("author")).map((authorEl) => {
		const name = getText(authorEl, "name");
		const affiliation = getArxivText(authorEl, "affiliation");
		return affiliation ? { name, affiliation } : { name };
	});

	const primaryEl = entry.getElementsByTagNameNS(ARXIV_NS, "primary_category")[0];
	const primaryCategory: ArxivCategory | undefined = primaryEl
		? {
				term: primaryEl.getAttribute("term") ?? "",
				scheme: primaryEl.getAttribute("scheme") ?? "",
			}
		: undefined;

	const categories: ArxivCategory[] = Array.from(entry.querySelectorAll("category"))
		.map((el) => ({
			term: el.getAttribute("term") ?? "",
			scheme: el.getAttribute("scheme") ?? "",
		}))
		.filter((cat) => cat.term !== "");

	const doi = getArxivText(entry, "doi");

	return {
		id,
		version,
		title: getText(entry, "title"),
		summary: getText(entry, "summary"),
		authors,
		published: getText(entry, "published"),
		updated: getText(entry, "updated"),
		primaryCategory,
		categories,
		comment: getArxivText(entry, "comment"),
		journalRef: getArxivText(entry, "journal_ref"),
		doi,
		pdfUrl: `https://arxiv.org/pdf/${id}.pdf`,
		absUrl: `https://arxiv.org/abs/${id}`,
		doiUrl: doi ? `https://doi.org/${doi}` : undefined,
	};
}

//#endregion

//#region API

/** arXiv's API terms ask for at most one request every 3 seconds. */
const API_MIN_INTERVAL_MS = 3000;
let lastApiRequestAt = 0;

/** Milliseconds until another API request is allowed (0 if one is allowed now). */
export function msUntilNextApiRequest(): number {
	return Math.max(0, lastApiRequestAt + API_MIN_INTERVAL_MS - Date.now());
}

/**
 * Runs a query against the [arXiv API](https://info.arxiv.org/help/api/index.html)
 * and parses every returned entry.
 *
 * @param params - URL query parameters, e.g. `id_list=1706.03762`.
 * @throws Error with arXiv's message if the API reports an error (e.g. a malformed ID).
 */
async function queryArxiv(params: string): Promise<ArxivPaper[]> {
	// Every API call goes through here, so this enforces the rate limit. The slot is
	// reserved before waiting, so simultaneous calls queue up instead of firing together.
	const wait = msUntilNextApiRequest();
	lastApiRequestAt = Date.now() + wait;
	await sleep(wait);

	// arXiv sends its error messages with status 400, so read the response before failing on it
	const response = await requestUrl({
		url: `https://export.arxiv.org/api/query?${params}`,
		throw: false,
	});
	const xmlDoc = new DOMParser().parseFromString(response.text, "text/xml");
	const entries = Array.from(xmlDoc.querySelectorAll("entry"));

	// arXiv reports errors as a normal entry whose <id> points to its error docs
	const first = entries[0];
	if (first && getText(first, "id").includes("/api/errors")) {
		throw new Error(`arXiv: ${getText(first, "summary")}`);
	}
	if (response.status >= 400) {
		throw new Error(`arXiv request failed with status ${response.status}`);
	}

	return entries.map((entry) => parseEntry(entry));
}

/**
 * Fetches metadata for a single paper.
 *
 * @param input - An arXiv ID or full arXiv URL.
 * @throws Error if the input is invalid or no matching paper is found.
 */
export async function fetchArxivPaper(input: string): Promise<ArxivPaper> {
	const id = extractArxivId(input);
	if (!id) {
		throw new Error(`Invalid arXiv ID or URL: ${input}`);
	}

	const [paper] = await queryArxiv(`id_list=${id}`);
	if (!paper) {
		throw new Error(`No paper found for ID: ${id}`);
	}
	return paper;
}

/**
 * Searches arXiv papers matching a free-text query (title, author, abstract, etc.).
 *
 * arXiv joins space-separated words with OR, which gives very loose results. Instead this
 * matches the exact phrase (best for pasted titles) OR all of the words (best for keywords
 * like "vaswani transformer"). Results are sorted by relevance.
 *
 * @param maxResults - Maximum number of results to return (default: 15).
 */
export async function searchArxivPapers(query: string, maxResults = 15): Promise<ArxivPaper[]> {
	// Quotes, parentheses and colons are arXiv query syntax, so drop them from user text
	const words = query
		.replace(/["():]/g, " ")
		.trim()
		.split(/\s+/);
	const phrase = `all:${encodeURIComponent(`"${words.join(" ")}"`)}`;
	const allWords = words.map((word) => `all:${encodeURIComponent(word)}`).join("+AND+");
	const searchQuery = words.length > 1 ? `${phrase}+OR+%28${allWords}%29` : allWords;

	return queryArxiv(`search_query=${searchQuery}&start=0&max_results=${maxResults}`);
}

/**
 * Fetches the raw BibTeX citation string from arXiv's `/bibtex/` endpoint.
 *
 * @param id - A clean arXiv ID.
 */
export async function fetchArxivBibtex(id: string): Promise<string> {
	const response = await requestUrl({ url: `https://arxiv.org/bibtex/${id}` });
	return response.text.trim();
}

//#endregion
