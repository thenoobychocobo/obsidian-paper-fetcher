import { Notice, Plugin, TFile } from "obsidian";

import { ArxivPaper, extractArxivId, fetchArxivPaper } from "./arxiv";
import { CiteCommands } from "./citeCommands";
import { ImportModal, ImportSuggestion } from "./importModal";
import { createPaperNote } from "./noteCreator";
import { ArxivPluginSettings, DEFAULT_SETTINGS, reconcileMappings } from "./settings";
import { ArxivSettingTab } from "./settingsTab";
import { errorMessage } from "./utils";

/** Plugin entry point: Obsidian creates one instance and calls `onload` when it is enabled. */
export default class ArxivImporterPlugin extends Plugin {
	settings!: ArxivPluginSettings;

	async onload() {
		await this.loadSettings();

		this.addSettingTab(new ArxivSettingTab(this.app, this));

		this.addCommand({
			id: "import-arxiv-paper",
			name: "Import arXiv paper",
			callback: () => this.openImportModal(),
		});

		this.addCommand({
			id: "import-from-selection-or-clipboard",
			name: "Import arXiv paper from selection or clipboard",
			callback: () => void this.importFromSelectionOrClipboard(),
		});

		const citeCommands = new CiteCommands(this);
		this.addCommand({
			id: "cite-paper",
			name: "Cite paper",
			editorCallback: (editor, ctx) => citeCommands.citePaper(editor, ctx),
		});
	}

	private openImportModal(initialQuery = "") {
		new ImportModal(
			this.app,
			(choice) => void this.handleImportChoice(choice),
			initialQuery,
		).open();
	}

	/**
	 * Opens the import modal with the selected text filled in, or else an arXiv link or ID from
	 * the clipboard. Other clipboard text is ignored, because the modal would send it to arXiv
	 * as a search, and it could be anything (e.g. a password).
	 */
	private async importFromSelectionOrClipboard() {
		const selection = this.app.workspace.activeEditor?.editor?.getSelection().trim();
		if (selection) {
			const text = selection.replace(/\s+/g, " ").slice(0, 300);
			this.openImportModal(extractArxivId(text) ?? text);
			return;
		}

		let clipboard: string;
		try {
			clipboard = await navigator.clipboard.readText();
		} catch (error) {
			new Notice(`Could not read the clipboard: ${errorMessage(error)}`);
			return;
		}
		const id = extractArxivId(clipboard);
		if (!id) {
			new Notice("Select some text, or copy an arXiv link or ID first.");
			return;
		}
		this.openImportModal(id);
	}

	/** Imports the chosen paper and opens its note. A note that already exists is always opened. */
	private async handleImportChoice(choice: ImportSuggestion) {
		const result = await this.importPaper(choice);
		if (result && (this.settings.openAfterImport || !result.isNew)) {
			await this.app.workspace.getLeaf().openFile(result.file);
		}
	}

	/**
	 * Creates a note for the paper chosen in the import modal, fetching its metadata first if
	 * the user pasted an ID/URL. The outcome is shown as a Notice.
	 *
	 * @returns The new or existing note, or `undefined` if the import failed.
	 */
	async importPaper(
		choice: ImportSuggestion,
	): Promise<{ paper: ArxivPaper; file: TFile; isNew: boolean } | undefined> {
		try {
			let paper: ArxivPaper;

			if (choice.type === "direct") {
				const loading = new Notice("Fetching paper metadata from arXiv...", 0);
				try {
					paper = await fetchArxivPaper(choice.id);
				} finally {
					loading.hide();
				}
			} else {
				// Search results already have the full ArxivPaper metadata
				paper = choice.paper;
			}

			const { file, isNew } = await createPaperNote(this.app, paper, this.settings);
			new Notice(
				isNew ? `Imported: ${paper.title}` : `Already in your vault: ${paper.title}`,
			);
			return { paper, file, isNew };
		} catch (error) {
			new Notice(`Import failed: ${errorMessage(error)}`);
			return undefined;
		}
	}

	/**
	 * Loads the saved settings, filling in a default for every value that
	 * has not been saved yet.
	 */
	async loadSettings() {
		const saved = (await this.loadData()) as Partial<ArxivPluginSettings> | null;
		this.settings = {
			...DEFAULT_SETTINGS,
			...saved,
			propertyMappings: reconcileMappings(saved?.propertyMappings),
		};
	}

	/** Saves the current settings to the plugin's `data.json`. */
	async saveSettings() {
		await this.saveData(this.settings);
	}
}
