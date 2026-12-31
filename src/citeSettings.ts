import { Setting } from "obsidian";
import type ArxivImporterPlugin from "./main";
import { PathSuggest, listFolderPaths } from "./pathSuggest";
import { VARIABLE_REGISTRY } from "./variables";

const ARXIV_ID_PROPERTY = VARIABLE_REGISTRY.find(
	(def) => def.key === "arxiv_id",
)?.suggestedProperty;

/** Explains the **Cite paper** command, and sets which notes it looks through. */
export function renderCiteSettings(containerEl: HTMLElement, plugin: ArxivImporterPlugin): void {
	const { settings } = plugin;

	new Setting(containerEl).setName("Citing papers").setHeading();

	const howToCite = createFragment((frag) => {
		frag.appendText("While editing a note, open the command palette and run ");
		frag.createEl("strong", { text: "Cite paper" });
		frag.appendText(
			'. Select a paper, then choose an alias for the link (the text it shows), such as "Vaswani et al. (2017)", or type your own. A link to the paper\'s note is added at your cursor. The suggested aliases are based on the properties available in that note, which are found using the property names you set under Property injection. If the paper is not in your vault yet, you can import it from there.',
		);
	});
	new Setting(containerEl).setName("How to cite a paper").setDesc(howToCite);

	new Setting(containerEl)
		.setName("Folder to search")
		.setDesc(
			"Folder to look through for papers to cite, including its subfolders. Leave blank to use your notes folder, or enter / for the whole vault. Your specified note template is always excluded.",
		)
		.addText((text) => {
			new PathSuggest(plugin.app, text, () => listFolderPaths(plugin.app));
			text.setPlaceholder("e.g. Research/Notes")
				.setValue(settings.citeFolder)
				.onChange(async (value) => {
					settings.citeFolder = value;
					await plugin.saveSettings();
				});
		});

	new Setting(containerEl)
		.setName("Required property")
		.setDesc(
			"Only list notes that have this property with a value filled in. Leave blank for no property filter.",
		)
		.addText((text) =>
			text
				.setPlaceholder(`e.g. ${ARXIV_ID_PROPERTY}`)
				.setValue(settings.citeProperty)
				.onChange(async (value) => {
					settings.citeProperty = value;
					await plugin.saveSettings();
				}),
		);
}
