import { App, SuggestModal } from "obsidian";
import { ArxivPaper, extractArxivId, msUntilNextApiRequest, searchArxivPapers } from "./arxiv";
import { errorMessage, formatPaperSummary } from "./utils";

/**
 * A paper chosen in the import modal:
 * - `direct`: the user pasted an arXiv ID/URL; metadata still has to be fetched.
 * - `paper`: a search result whose metadata is already complete.
 */
export type ImportSuggestion =
	{ type: "direct"; id: string } | { type: "paper"; paper: ArxivPaper };

/** The row that runs a search. `error` is set if the last attempt failed. */
interface SearchSuggestion {
	type: "search";
	query: string;
	error?: string;
}

interface Search {
	/** Resolves to `undefined` if the search was dropped before it was sent. */
	papers: Promise<ArxivPaper[] | undefined>;
	/** False while waiting for arXiv's rate limit. */
	isSent: boolean;
}

const MIN_QUERY_LENGTH = 3;

/**
 * Command palette-style modal: paste an arXiv ID/URL, or type a query and press Enter to search
 * arXiv. Nothing is sent while typing, because arXiv allows only one request every 3 seconds and
 * a search for a half-typed query would hold up the real one.
 */
export class ImportModal extends SuggestModal<ImportSuggestion | SearchSuggestion> {
	private onSelect: (choice: ImportSuggestion) => void;
	private latestQuery = "";
	/** Suggestions for `latestQuery` (empty while its search is pending). */
	private results: (ImportSuggestion | SearchSuggestion)[] = [];
	/** Searches the user has run, finished or not, so the same query is never requested twice. */
	private searches = new Map<string, Search>();

	/** @param initialQuery - Filled in when the modal opens, and searched without pressing Enter. */
	constructor(
		app: App,
		onSelect: (choice: ImportSuggestion) => void,
		private initialQuery = "",
	) {
		super(app);
		this.onSelect = onSelect;
		this.setPlaceholder("Paste an arXiv URL/ID, or type and press Enter to search...");
		this.setInstructions([
			{ command: "↑↓", purpose: "to navigate" },
			{ command: "↵", purpose: "to search or import" },
			{ command: "esc", purpose: "to dismiss" },
		]);
	}

	onOpen(): void {
		void super.onOpen();
		const query = this.initialQuery.trim();
		if (!query) return;

		this.inputEl.value = query;
		this.inputEl.select(); // Typing replaces it
		if (query.length >= MIN_QUERY_LENGTH && !extractArxivId(query)) {
			this.startSearch(query);
		} else {
			this.refresh();
		}
	}

	onClose(): void {
		super.onClose();
		this.latestQuery = ""; // Drops a search that is still waiting to be sent
	}

	async getSuggestions(query: string): Promise<(ImportSuggestion | SearchSuggestion)[]> {
		const trimmed = query.trim();
		this.latestQuery = trimmed;
		this.results = [];

		if (!trimmed) {
			this.emptyStateText =
				"Paste an arXiv URL/ID, or type at least 3 characters and press Enter to search.";
			return this.results;
		}

		// 1. Instant match if the user pasted an arXiv ID or URL
		const id = extractArxivId(trimmed);
		if (id) {
			this.results = [{ type: "direct", id }];
			return this.results;
		}

		if (trimmed.length < MIN_QUERY_LENGTH) {
			this.emptyStateText = "Keep typing to search arXiv...";
			return this.results;
		}

		// 2. Offer to search, unless the user has already searched for this
		const search = this.searches.get(trimmed);
		if (!search) {
			this.results = [{ type: "search", query: trimmed }];
			return this.results;
		}

		// 3. Show the search's results once they arrive
		this.showSearchStatus(search);
		let papers: ArxivPaper[] | undefined;
		let failure: string | undefined;
		try {
			papers = await search.papers;
		} catch (error) {
			failure = errorMessage(error);
		}
		// If the text has changed, return what the newer query is showing so it isn't replaced
		if (this.latestQuery !== trimmed) return this.results;

		if (papers) {
			this.emptyStateText = "No matching arXiv papers found.";
			this.results = papers.map((paper) => ({ type: "paper", paper }));
		} else {
			this.results = [{ type: "search", query: trimmed, error: failure }];
		}
		return this.results;
	}

	/** Runs a search and shows its progress, then its results. */
	private startSearch(query: string): void {
		this.latestQuery = query;
		if (!this.searches.has(query)) {
			const search: Search = { papers: Promise.resolve(undefined), isSent: false };
			this.searches.set(query, search);
			search.papers = this.sendSearch(query, search);
		}
		this.refresh();
	}

	/**
	 * Waits for arXiv's rate limit, then sends the search. If the user has changed the text or
	 * closed the modal by then, the search is dropped, so that it doesn't hold up the next one.
	 */
	private async sendSearch(query: string, search: Search): Promise<ArxivPaper[] | undefined> {
		const wait = msUntilNextApiRequest();
		if (wait > 0) {
			await sleep(wait);
			if (this.latestQuery !== query) {
				this.searches.delete(query);
				return undefined;
			}
		}

		search.isSent = true;
		if (wait > 0) this.showSearchStatus(search);
		try {
			return await searchArxivPapers(query);
		} catch (error) {
			console.error("arXiv search failed:", error);
			this.searches.delete(query); // Lets the user try again
			throw error;
		}
	}

	/** Makes Obsidian call getSuggestions() again, as if the user had typed. */
	private refresh(): void {
		this.inputEl.dispatchEvent(new Event("input"));
	}

	/** Replaces the list with a message while a search is pending. */
	private showSearchStatus({ isSent }: Search): void {
		this.emptyStateText = isSent
			? "Searching arXiv..."
			: "Waiting a moment to follow arXiv's API terms (one request every 3 seconds)...";
		this.onNoSuggestion();
	}

	renderSuggestion(item: ImportSuggestion | SearchSuggestion, el: HTMLElement): void {
		if (item.type === "search") {
			el.createDiv({ text: `Search arXiv for "${item.query}"` });
			el.createEl("small", {
				text: item.error
					? `Press Enter to try again. Search failed: ${item.error}`
					: "Press Enter to search",
			});
			return;
		}

		if (item.type === "direct") {
			el.createDiv({ text: `Import arXiv paper: ${item.id}` });
			el.createEl("small", { text: "Press Enter to fetch metadata and create note" });
			return;
		}

		const { paper } = item;
		el.createDiv({ text: paper.title });

		const summary = formatPaperSummary(
			paper.published.slice(0, 4),
			paper.authors.map((a) => a.name),
		);
		el.createEl("small", { text: `${summary} (${paper.id})` });
	}

	/** Obsidian closes the modal when a row is chosen, so handle the search row before that. */
	selectSuggestion(
		item: ImportSuggestion | SearchSuggestion,
		evt: MouseEvent | KeyboardEvent,
	): void {
		if (item.type === "search") {
			this.startSearch(item.query);
			return;
		}
		super.selectSuggestion(item, evt);
	}

	onChooseSuggestion(item: ImportSuggestion | SearchSuggestion): void {
		if (item.type !== "search") this.onSelect(item);
	}
}
