/**
 * The note template that ships with the plugin. **Create default** writes it to the vault, and it
 * is used as it is when no template file is set. The aliases show that variables also work in
 * frontmatter, and give **Cite paper** a citation to suggest.
 *
 * It has no blank properties, because property injection adds the ones it needs.
 *
 * Be careful when editing it: a `{{variable}}` is replaced everywhere, comments included,
 * and mentioning `{{pdf}}` or `{{bibtex}}` anywhere triggers its download.
 */
export const DEFAULT_TEMPLATE = `---
aliases:
  - "{{short_title}}"
  - "{{cite}}"
  - "{{cite_key}}"
---
# {{title}}

## Details
- **Authors:** {{authors_wikilinks}}
- **Published:** {{published_date}} (last updated {{updated_date}})
- **arXiv ID:** {{arxiv_id_versioned}}
- **Category:** {{primary_category_full}} ({{primary_category}})
- **Comment:** {{comment}}
- **Journal reference:** {{journal_ref}}
- **Local PDF:** {{pdf}}
- **Links:** [arXiv]({{arxiv_url}}) | [PDF]({{pdf_url}}) | [alphaXiv]({{alphaxiv_url}}) | [DOI]({{arxiv_doi_url}})

## Abstract
{{abstract}}

## Notes


## Citation
- **In a sentence:** {{cite}}
- **In parentheses:** ({{cite_parenthetical}})
- **Full reference:** {{reference_apa}}

\`\`\`bibtex
{{bibtex}}
\`\`\`
`;
