import { App, Notice, PluginSettingTab, Setting, normalizePath } from "obsidian";
import { renderCiteSettings } from "./citeSettings";
import type ArxivImporterPlugin from "./main";
import { DEFAULT_TEMPLATE } from "./defaultTemplate";
import { ensureFolderExists } from "./noteCreator";
import { PathSuggest, listFolderPaths } from "./pathSuggest";
import { errorMessage } from "./utils";
import {
	ObsidianPropertyType,
	VARIABLE_REGISTRY,
	VariableDefinition,
	VariableKey,
} from "./variables";

// Quick lookup map from VariableKey -> VariableDefinition
const REGISTRY_MAP = new Map<VariableKey, VariableDefinition>(
	VARIABLE_REGISTRY.map((def) => [def.key, def]),
);

/** Property type names as Obsidian shows them in its own property menu. */
const PROPERTY_TYPE_LABELS: Record<ObsidianPropertyType, string> = {
	text: "Text",
	number: "Number",
	list: "List",
	date: "Date",
	datetime: "Date & time",
};

export class ArxivSettingTab extends PluginSettingTab {
	plugin: ArxivImporterPlugin;
	/** Remembered so that re-rendering (e.g. after moving a row) keeps the list open or closed. */
	private isVariableListOpen = true;

	constructor(app: App, plugin: ArxivImporterPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		this.renderGeneralSettings(containerEl);
		this.renderPropertyMappings(containerEl);
		renderCiteSettings(containerEl, this.plugin);
	}

	private renderGeneralSettings(containerEl: HTMLElement): void {
		const folderPaths = () => listFolderPaths(this.app);
		const markdownPaths = () => this.app.vault.getMarkdownFiles().map((file) => file.path);

		const howToImport = createFragment((frag) => {
			frag.appendText("Open the command palette and run ");
			frag.createEl("strong", { text: "Import arXiv paper" });
			frag.appendText(
				". Then paste an arXiv link or ID, or type a title, author or keywords and press Enter to search. Select a paper to create its note. To start from a link you selected or copied, run ",
			);
			frag.createEl("strong", { text: "Import arXiv paper from selection or clipboard" });
			frag.appendText(".");
		});
		new Setting(containerEl).setName("How to import a paper").setDesc(howToImport);

		new Setting(containerEl).setName("Paths & files").setHeading();

		new Setting(containerEl)
			.setName("Notes folder")
			.setDesc(
				"Folder where imported paper notes will be saved. Leave blank to use the vault root.",
			)
			.addText((text) => {
				new PathSuggest(this.app, text, folderPaths);
				text.setPlaceholder("e.g. Research/Notes")
					.setValue(this.plugin.settings.notesFolder)
					.onChange(async (value) => {
						this.plugin.settings.notesFolder = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("PDF folder")
			.setDesc(
				"Folder where downloaded PDFs will be saved. Leave blank to use the vault root. PDFs are only downloaded if {{pdf}} is used in your template or given a property name under Property injection.",
			)
			.addText((text) => {
				new PathSuggest(this.app, text, folderPaths);
				text.setPlaceholder("e.g. Research/Attachments")
					.setValue(this.plugin.settings.pdfFolder)
					.onChange(async (value) => {
						this.plugin.settings.pdfFolder = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Note template")
			.setDesc(
				"Markdown file that every new paper note is copied from. We recommend making your own: use the button to add a starter template to your vault, then open it and change it however you like. If you leave this blank, a built-in template is used.",
			)
			.addText((text) => {
				new PathSuggest(this.app, text, markdownPaths);
				text.setPlaceholder("e.g. Templates/Paper Template.md")
					.setValue(this.plugin.settings.templatePath)
					.onChange(async (value) => {
						this.plugin.settings.templatePath = value;
						await this.plugin.saveSettings();
					});
			})
			.addButton((btn) =>
				btn
					.setButtonText("Create default")
					.setTooltip("Create a starter template file in your vault")
					.onClick(async () => {
						let targetPath = normalizePath(
							this.plugin.settings.templatePath.trim() || "Paper Template.md",
						);
						if (!targetPath.toLowerCase().endsWith(".md")) targetPath += ".md";
						if (this.app.vault.getAbstractFileByPath(targetPath)) {
							new Notice(`File already exists: ${targetPath}`);
							return;
						}
						try {
							const folder = targetPath.split("/").slice(0, -1).join("/");
							await ensureFolderExists(this.app, folder);
							await this.app.vault.create(targetPath, DEFAULT_TEMPLATE);
						} catch (error) {
							new Notice(`Could not create template: ${errorMessage(error)}`);
							return;
						}
						this.plugin.settings.templatePath = targetPath;
						await this.plugin.saveSettings();
						new Notice(`Created template: ${targetPath}`);
						this.display();
					}),
			);

		new Setting(containerEl)
			.setName("Note filename format")
			.setDesc(
				'Name for new notes. You can use any variable listed below, except {{pdf}} and {{bibtex}}. Example: "{{first_author_last}} {{published_year}} - {{title}}". The name is sanitized automatically. If it is still invalid, the paper title is used instead.',
			)
			.addText((text) =>
				text
					.setPlaceholder("{{title}}")
					.setValue(this.plugin.settings.noteFileNameFormat)
					.onChange(async (value) => {
						this.plugin.settings.noteFileNameFormat = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("PDF filename format")
			.setDesc(
				"Name for downloaded PDFs, without the extension. Works the same way as the note filename format, including the sanitizing and the fallback to the paper title.",
			)
			.addText((text) =>
				text
					.setPlaceholder("{{title}}")
					.setValue(this.plugin.settings.pdfFileNameFormat)
					.onChange(async (value) => {
						this.plugin.settings.pdfFileNameFormat = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Open note after import")
			.setDesc("Automatically open the newly created paper note.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.openAfterImport).onChange(async (value) => {
					this.plugin.settings.openAfterImport = value;
					await this.plugin.saveSettings();
				}),
			);
	}

	private renderPropertyMappings(containerEl: HTMLElement): void {
		new Setting(containerEl).setName("Property injection").setHeading();

		const intro = createFragment((frag) => {
			frag.appendText(
				"Variables hold a paper's details, such as its title or authors. There are two ways to add them to your notes:",
			);
			const list = frag.createEl("ul");

			const inProperties = list.createEl("li");
			inProperties.createEl("strong", { text: "In the list below: " });
			inProperties.appendText(
				"type a property name next to a variable, and its value is saved to that property in every imported note. No template variable needed. We recommend this for properties, for two reasons. Special characters and lists are handled for you, and the Cite paper command uses the names in this list to find each paper's details.",
			);

			const inTemplate = list.createEl("li");
			inTemplate.createEl("strong", { text: "In your note template: " });
			inTemplate.appendText(
				"open the file you chose as your note template, and write the variable in double curly braces where you want it, such as ",
			);
			inTemplate.createEl("code", { text: "{{title}}" });
			inTemplate.appendText(
				", and it is replaced with the paper's value on import. Best for the note body. This also works in properties, but it can be finicky because of Obsidian's property syntax, so use the list below for those instead. If you do use it there, make the variable the only value of the property. To mix it with other text, put double quotes around the whole value.",
			);

			frag.appendText(
				"In the list, leave a name blank to skip that variable, and use the arrows to set the property order. Give each variable a different property name: if two share one, the lower one wins.",
			);
		});
		new Setting(containerEl).setName("How to use variables").setDesc(intro);

		new Setting(containerEl)
			.setName("Use recommended properties")
			.setDesc(
				"Fill in suggested property names for the most useful variables, such as the title, authors and published date. This includes the local PDF link, which downloads each paper's PDF, so clear that name if you don't want it. Names you have already entered are kept. This applies to papers you import from now on.",
			)
			.addButton((btn) =>
				btn
					.setButtonText("Apply recommended")
					.setCta()
					.onClick(async () => {
						for (const mapping of this.plugin.settings.propertyMappings) {
							const def = REGISTRY_MAP.get(mapping.variableKey);
							if (def?.recommended && !mapping.propertyName.trim()) {
								mapping.propertyName = def.suggestedProperty;
							}
						}
						await this.plugin.saveSettings();
						this.display();
					}),
			);

		new Setting(containerEl)
			.setName("Clear property names")
			.setDesc(
				"Remove every property name below, including ones you typed yourself. This can't be undone. Existing notes are not changed.",
			)
			.addButton((btn) =>
				btn.setButtonText("Clear all").onClick(async () => {
					for (const mapping of this.plugin.settings.propertyMappings) {
						mapping.propertyName = "";
					}
					await this.plugin.saveSettings();
					this.display();
				}),
			);

		const mappings = this.plugin.settings.propertyMappings;

		// Collapsible, because the list is long
		const listEl = containerEl.createEl("details");
		listEl.open = this.isVariableListOpen;
		listEl.addEventListener("toggle", () => {
			this.isVariableListOpen = listEl.open;
		});
		listEl.createEl("summary").createEl("strong", { text: `Variables (${mappings.length})` });

		mappings.forEach((mapping, index) => {
			const def = REGISTRY_MAP.get(mapping.variableKey);
			if (!def) return;

			const desc = createFragment((frag) => {
				frag.appendText(def.description);
				frag.createEl("br");
				frag.appendText("Variable: ");
				frag.createEl("code", { text: `{{${def.key}}}` });
				if (def.example) {
					frag.createEl("br");
					frag.appendText("Example: ");
					frag.createEl("code", { text: def.example });
				}
				frag.createEl("br");
				frag.appendText(`Property type: ${PROPERTY_TYPE_LABELS[def.type]}`);
			});

			new Setting(listEl)
				.setName(def.label)
				.setDesc(desc)
				.addText((text) =>
					text
						.setPlaceholder(def.suggestedProperty)
						.setValue(mapping.propertyName)
						.onChange(async (value) => {
							mapping.propertyName = value;
							await this.plugin.saveSettings();
						}),
				)
				.addExtraButton((btn) =>
					btn
						.setIcon("arrow-up")
						.setTooltip("Move up")
						.setDisabled(index === 0)
						.onClick(async () => {
							await this.moveMapping(index, index - 1);
						}),
				)
				.addExtraButton((btn) =>
					btn
						.setIcon("arrow-down")
						.setTooltip("Move down")
						.setDisabled(index === mappings.length - 1)
						.onClick(async () => {
							await this.moveMapping(index, index + 1);
						}),
				);
		});
	}

	private async moveMapping(fromIndex: number, toIndex: number): Promise<void> {
		const mappings = this.plugin.settings.propertyMappings;
		const a = mappings[fromIndex];
		const b = mappings[toIndex];
		if (!a || !b) return;

		mappings[fromIndex] = b;
		mappings[toIndex] = a;
		await this.plugin.saveSettings();
		this.display();
	}
}
