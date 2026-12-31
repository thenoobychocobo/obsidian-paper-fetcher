# Paper Fetcher

**Paper Fetcher** is an [Obsidian](https://obsidian.md/) plugin that imports [arXiv](https://arxiv.org/) papers into your vault as notes. You can import a paper directly with an arXiv link or ID, or search by title, author, or keyword. It fetches the paper's metadata from the [arXiv API](https://info.arxiv.org/help/api/index.html) and creates a note from a template you can edit.

Paper Fetcher is essentially an expanded version of William Liang's [Papers](https://github.com/willjhliang/obsidian-papers) plugin (not a fork). Papers is great, and I highly recommend using it instead if you prefer a simpler setup. I personally used it a lot, but found myself wanting more variables and a cleaner, less finicky way of adding them to a note's properties, so I decided to make my own plugin.

## Features

- **Import.** Paste an arXiv link (URL) or ID, or search arXiv from within Obsidian.
- **Note template.** Specify a template for your paper notes in the settings, or press a button there to create a starter one. When you import a paper, a note will be created based on your template. This is similar to how Obsidian's [Templates core plugin](https://obsidian.md/help/plugins/templates) works.
- **Variables.** Each paper comes with 50+ variables, such as its title, authors, abstract and arXiv ID. You can add any of them to your notes in two ways:
  - **Property injection.** Pick the variables you want in the settings, and they are saved directly to each note's [properties](https://obsidian.md/help/properties) (YAML frontmatter).
  - **Template variables.** Write a placeholder in your note template, such as `{{title}}`, and it is replaced when you import.
- **PDF and BibTeX.** Optionally download the paper's PDF to your vault and fetch its BibTeX entry. These are represented with variables (**Local PDF link** and **BibTeX**), and each is only downloaded if you use it, through property injection or in your template with template variables. The starter template uses both.
- **Citations.** insert a link to a paper's note with a suggested or custom [alias](https://obsidian.md/help/links#Change%20the%20link%20display%20text).

## Installation

Paper Fetcher is not yet in the community plugin directory. To install it manually:

1. Download `main.js` and `manifest.json` from the latest [release](https://github.com/thenoobychocobo/obsidian-paper-fetcher/releases).
2. Copy them to `<your vault>/.obsidian/plugins/paper-fetcher/`.
3. Reload Obsidian and turn on Paper Fetcher in **Settings → [Community plugins](https://obsidian.md/help/community-plugins)**.

Requires Obsidian 1.4.10 or later. Works on desktop and mobile.

## Quick start

1. In **Settings → Paper Fetcher**, choose a **Notes folder** and a **PDF folder**.
2. Next to **Note template**, select **Create default**. This adds a starter template, `Paper Template.md`, to your vault and selects it. If you already have a template, select that instead.
3. Under **Property injection**, select **Apply recommended**. This saves the most useful variables to each note's properties, such as the title, authors and published date. One of them is **Local PDF link**, so PDFs are downloaded too.
4. Open the [command palette](https://obsidian.md/help/plugins/command-palette) (`Ctrl+P`, or `Cmd+P` on macOS) and run **Paper Fetcher: Import arXiv paper**.
5. Paste an arXiv link, such as `https://arxiv.org/abs/1706.03762`, and press `Enter`.

The new note opens with its properties filled in.

## Usage

All commands are accessible from Obsidian's [command palette](https://obsidian.md/help/plugins/command-palette). I recommend [pinning](https://obsidian.md/help/plugins/command-palette#Pin%20a%20command) them or assigning them to [hotkeys](https://obsidian.md/help/hotkeys). Each setting is explained in the settings tab.

### Import a paper

1. Run **Paper Fetcher: Import arXiv paper**.
2. Paste an arXiv link (URL) or ID, such as `https://arxiv.org/abs/1706.03762`, `1706.03762v7` or `hep-th/9901001`. Or type a title, author or keywords (at least 3 characters) and press `Enter` to search arXiv.
3. Select a paper. The note is created in your notes folder and opened (you can turn off opening in the settings).

To import from selected text, or from a link or ID you've copied, run **Paper Fetcher: Import arXiv paper from selection or clipboard**.

If your notes folder already has a note with the same file name, that note is opened and left unchanged.

### Set up your template

Choose your template under **Note template** in the settings. You can select any note in your vault, or press **Create default** to create a starter template and edit that.

Each imported note is a copy of the template, with any template variables replaced by the paper's values. If you haven't used template variables before, see Obsidian's [Templates core plugin](https://obsidian.md/help/plugins/templates), which works in a similar way.

A template can be as short as this:

```markdown
# {{title}}

**Authors:** {{authors_wikilinks}}
**Published:** {{published_date}}

## Abstract
{{abstract}}

## My notes

```

- Changes only apply to papers you import afterwards.
- If you don't choose a template, a built-in one is used.
- The starter and built-in templates both use the PDF and BibTeX variables, so both are downloaded. To stop this, remove `{{pdf}}` or `{{bibtex}}` from your template. If **Local PDF link** or **BibTeX** has a property name under **Property injection**, clear that too.

### Cite a paper

1. While editing a note, run **Paper Fetcher: Cite paper**.
2. Search your paper notes by title, author, year or alias, and select one. If it isn't in your vault yet, you can import it from here.
3. Choose the text the link shows: a citation (`Vaswani et al. (2017)` or `Vaswani et al., 2017`), the title, the short title, the citation key or one of the note's [aliases](https://obsidian.md/help/aliases). You can also type your own, or use the text you had selected.

This inserts a link such as `[[Attention Is All You Need|Vaswani et al. (2017)]]`, in the link format set in Obsidian.

The citation text comes from the note's properties or aliases. The built-in and starter templates work as they are. With your own template, either give **Authors** and **Published date** a name under **Property injection**, or add the template variable `{{cite}}` to your template's aliases.

By default, papers are looked up in your notes folder, or in the whole vault if you haven't set one. Under **Citing papers** in the settings, you can choose another folder, or only list notes that have a certain property.

## Variables

A variable is one piece of information about a paper, such as its title. There are two ways to add one to your notes, and you can use both:

1. **Property injection (recommended for properties).** Go to **Settings → Paper Fetcher → Property injection** and type a property name next to the variable. Its value is saved to that property in every note you import. You don't need to add anything to your template.
2. **Template variables (for the note body).** Write the variable's placeholder in your template, such as `{{title}}`. You can combine it with other text, as in `[arXiv page]({{arxiv_url}})`.

Template variables also work in your template's YAML frontmatter, where Paper Fetcher does some basic syntax sanitization, such as quoting text and formatting lists. If you mix one with other text there, put double quotes around the whole value:

```yaml
title: {{title}}
note: "By {{first_author}}"
```

You can also use template variables in the file name formats in the settings, such as `{{first_author_last}} {{published_year}} - {{title}}`. The exceptions are `{{pdf}}` and `{{bibtex}}`.

If a paper has no value for a variable, such as a DOI, property injection skips it and a template variable is left blank.

In the table, **Template variable** is what to write in a template, and **Type** is the [property type](https://obsidian.md/help/properties#Property+types) that suits the variable.

| Variable | Template variable | Type | Description | Example |
|---|---|---|---|---|
| arXiv ID | `{{arxiv_id}}` | Text | Base arXiv ID without version. | `1706.03762` |
| Version | `{{arxiv_version}}` | Text | Paper version suffix. | `v7` |
| arXiv ID (with version) | `{{arxiv_id_versioned}}` | Text | Full arXiv ID including version. | `1706.03762v7` |
| Title | `{{title}}` | Text | Full paper title. | `Attention Is All You Need` |
| Short title | `{{short_title}}` | Text | Title text before the first colon, or the full title if there is no colon. | `BERT` |
| Abstract | `{{abstract}}` | Text | Full paper abstract. |  |
| Comment | `{{comment}}` | Text | Author comment when present. | `15 pages, 5 figures` |
| Journal reference | `{{journal_ref}}` | Text | Journal publication reference when present. | `Phys. Rev. Lett. 116, 061102 (2016)` |
| DOI | `{{doi}}` | Text | Publisher DOI when the authors have added one. | `10.1103/PhysRevLett.116.061102` |
| arXiv DOI | `{{arxiv_doi}}` | Text | DOI issued by arXiv. Available for every paper. | `10.48550/arXiv.1706.03762` |
| Published date | `{{published_date}}` | Date | Submission date of v1 (YYYY-MM-DD). | `2017-06-12` |
| Published date & time | `{{published_datetime}}` | Date & time | Full ISO timestamp of v1. | `2017-06-12T17:57:34Z` |
| Published year | `{{published_year}}` | Text | 4-digit publication year of v1. | `2017` |
| Published month | `{{published_month}}` | Text | 2-digit publication month of v1. | `06` |
| Updated date | `{{updated_date}}` | Date | Submission date of latest version (YYYY-MM-DD). | `2023-08-02` |
| Updated date & time | `{{updated_datetime}}` | Date & time | Full ISO timestamp of latest version. | `2023-08-02T00:41:18Z` |
| Import date | `{{import_date}}` | Date | Date you imported the paper (YYYY-MM-DD). | `2026-01-31` |
| Import date & time | `{{import_datetime}}` | Date & time | Local date and time you imported the paper. | `2026-01-31T14:30:00` |
| Authors | `{{authors}}` | List | List of author names. | `["Ashish Vaswani", "Noam Shazeer", ...]` |
| Authors (wikilinks) | `{{authors_wikilinks}}` | List | Authors formatted as Obsidian links. | `["[[Ashish Vaswani]]", ...]` |
| Authors (arXiv search links) | `{{authors_arxiv_links}}` | List | Authors as Markdown links to arXiv author search. Best in the note body, because Obsidian doesn't render Markdown in properties. | `["[Ashish Vaswani](https://arxiv.org/search/...)", ...]` |
| Authors (with affiliations) | `{{authors_with_affiliations}}` | List | Author names, with affiliations when arXiv provides them. Most papers have none. | `["Ashish Vaswani (Google Brain)", ...]` |
| Authors (last names) | `{{authors_last_names}}` | List | List of author last names. | `["Vaswani", "Shazeer", ...]` |
| Author count | `{{author_count}}` | Number | Number of authors. | `8` |
| First author | `{{first_author}}` | Text | Full name of the first author. | `Ashish Vaswani` |
| First author (last name) | `{{first_author_last}}` | Text | Last name of the first author. | `Vaswani` |
| Last author | `{{last_author}}` | Text | Full name of the last author, often the senior author. | `Illia Polosukhin` |
| Citation author | `{{citation_author}}` | Text | Short author citation (handles 1, 2, or 3+ authors). | `Vaswani et al.` |
| Inline citation | `{{cite}}` | Text | Author-year citation for use in a sentence. | `Vaswani et al. (2017)` |
| Inline citation (parenthetical) | `{{cite_parenthetical}}` | Text | Author-year citation for use inside parentheses (parentheses not included). | `Vaswani et al., 2017` |
| Citation key | `{{cite_key}}` | Text | Citation key made of last name, year, and first main word of the title. The BibTeX entry uses the same key. | `vaswani2017attention` |
| Full reference (APA) | `{{reference_apa}}` | Text | Bibliography entry in a style similar to APA (7th edition). | `Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention Is All You Need. arXiv. https://doi.org/10.48550/arXiv.1706.03762` |
| Full reference (MLA) | `{{reference_mla}}` | Text | Bibliography entry in a style similar to MLA (9th edition). | `Vaswani, Ashish, et al. "Attention Is All You Need." arXiv, 12 June 2017, https://doi.org/10.48550/arXiv.1706.03762.` |
| Full reference (Chicago) | `{{reference_chicago}}` | Text | Bibliography entry in a style similar to Chicago notes and bibliography (18th edition). | `Vaswani, Ashish, Noam Shazeer, Niki Parmar, et al. "Attention Is All You Need." Preprint, arXiv, June 12, 2017. https://doi.org/10.48550/arXiv.1706.03762.` |
| Full reference (IEEE) | `{{reference_ieee}}` | Text | Bibliography entry in a style similar to IEEE, without the `[1]` number. | `A. Vaswani et al., "Attention Is All You Need," 2017, arXiv:1706.03762.` |
| Citation key (short) | `{{cite_key_short}}` | Text | Last name and year. Doesn't match the key in the BibTeX entry. | `Vaswani2017` |
| Affiliations | `{{affiliations}}` | List | Author affiliations without duplicates, when arXiv provides them. Most papers have none. | `["Google Brain", "Google Research", "University of Toronto"]` |
| Primary category (code) | `{{primary_category}}` | Text | Primary arXiv category code. | `cs.CL` |
| Primary category (full name) | `{{primary_category_full}}` | Text | Full name of the primary category, or its code if the name is unknown. | `Computation and Language` |
| Categories (codes) | `{{categories}}` | List | All category codes. | `["cs.CL", "cs.LG"]` |
| Categories (full names) | `{{categories_full}}` | List | Full names of all categories, without duplicates. Codes with no known name are kept as they are. | `["Computation and Language", "Machine Learning"]` |
| Categories (tags) | `{{category_tags}}` | List | arXiv categories as nested [tags](https://obsidian.md/help/tags), without the `#`. Injecting into `tags` replaces any tags set in your template. | `["cs/CL", "cs/LG"]` |
| arXiv abstract URL | `{{arxiv_url}}` | Text | Link to the arXiv abstract page (latest version). | `https://arxiv.org/abs/1706.03762` |
| arXiv abstract URL (with version) | `{{arxiv_url_versioned}}` | Text | Link to the abstract page of the exact version you imported. | `https://arxiv.org/abs/1706.03762v7` |
| arXiv HTML URL | `{{arxiv_html_url}}` | Text | Link to the HTML version on arXiv. Not every paper has one. | `https://arxiv.org/html/1706.03762` |
| arXiv PDF URL | `{{pdf_url}}` | Text | Direct link to the PDF on arXiv (latest version). | `https://arxiv.org/pdf/1706.03762.pdf` |
| DOI URL | `{{doi_url}}` | Text | Link for the publisher DOI when present. | `https://doi.org/10.1103/PhysRevLett.116.061102` |
| arXiv DOI URL | `{{arxiv_doi_url}}` | Text | Link for the DOI issued by arXiv. | `https://doi.org/10.48550/arXiv.1706.03762` |
| alphaXiv URL | `{{alphaxiv_url}}` | Text | Link to the paper's discussion page on alphaXiv. | `https://www.alphaxiv.org/abs/1706.03762` |
| Local PDF link | `{{pdf}}` | Text | Link to the downloaded PDF in your vault. Only downloaded if you use this variable, through property injection or in your template. | `[[Attention Is All You Need.pdf]]` |
| BibTeX | `{{bibtex}}` | Text | BibTeX entry from arXiv, with the **Citation key** variable as its key. Only fetched if you use this variable, through property injection or in your template. | `@misc{vaswani2017attention, title={Attention Is All You Need}, ...}` |

### Other citation formats

In your template, you can combine template variables with your own text to build other formats:

| Format | Write in your template |
|---|---|
| Pandoc | `[@{{cite_key}}]` |
| LaTeX | `\cite{{{cite_key}}}` |
| Linked citation | `[{{cite}}]({{arxiv_url}})` |

The full reference variables (APA, MLA, Chicago and IEEE) are plain text, so they have no italics, and titles keep arXiv's capitalization. They cite the arXiv preprint, not a published version. Check them against your style guide before submitting work.

## Network use and privacy

Paper Fetcher only connects to arXiv, and only when you import or search:

| Request | When |
|---|---|
| `export.arxiv.org/api/query` | Searching, and importing by link or ID |
| `arxiv.org/pdf/<id>` | Only if you use the **Local PDF link** variable, through property injection or in your template. The built-in and starter templates use it, and so does **Apply recommended**. |
| `arxiv.org/bibtex/<id>` | Only if you use the **BibTeX** variable, through property injection or in your template. The built-in and starter templates use it. |

- Only the arXiv ID or your search text is sent. If you import from a selection, the selected text is your search text. No other vault content or personal data is sent, and there is no telemetry.
- The clipboard is read only when you run **Import arXiv paper from selection or clipboard** with nothing selected, and only an arXiv ID found in it is used.
- Searches are only sent when you choose to search, not while you type. arXiv's API terms allow one request every 3 seconds, so if you search again right away, the results take a moment longer.

PDFs are saved for your personal or research use. Paper content belongs to its authors, so check a paper's license before redistributing its PDF.

## Acknowledgements

- [Papers](https://github.com/willjhliang/obsidian-papers) by William Liang, the plugin that inspired Paper Fetcher.
- Paper Fetcher was developed with assistance from [Claude](https://claude.com/claude-code).
- Thank you to arXiv for use of its open access interoperability. This product was not reviewed or approved by, nor does it necessarily express or reflect the policies or opinions of, arXiv.

## License

[MIT](LICENSE)

## Development

```bash
npm install
npm run dev     # rebuild on change
npm run build   # type-check and production build
npm run lint    # ESLint
npm run format  # Prettier
```
