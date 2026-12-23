# Importing HTML

Open **Export → Import HTML…**, paste the HTML of an existing email or choose a file, and select **Convert**. Review the notes, then select **Apply**. This replaces the current design as a single undo step.

## What gets converted

- Headings, paragraphs, lists, images, dividers, data tables with header cells, and links styled as buttons become their matching blocks.
- Cells or `inline-block` elements placed side by side become columns.
- Background colors on sections and columns, text color, size, and alignment are kept when they are set inline or through attributes such as `bgcolor`.
- The title, language, preheader, content width, and body colors become document settings.

## What to check afterwards

The conversion is an approximation. Compare the result with the original before sending.

- CSS inside `<style>` is not applied, including media queries.
- Columns nested inside another column are flattened into one.
- Padding, borders, and background images are not carried over, except for button padding and corner radius.
- Content without a matching block is kept as an HTML block.
- Images without an absolute URL, such as relative paths or `cid:` attachments, are skipped.
- Scripts, event handlers, and `javascript:` links are removed.

## Programmatic usage

```ts
import { htmlToDocument } from '@naturaldevcr/vue-mail-designer'

const { document, warnings } = htmlToDocument(html)
// warnings: 'styles' when CSS in <style> was ignored, 'html' when content was kept as an HTML block,
// 'images' when images without an absolute URL were skipped
```

`htmlToDocument` needs a browser DOM.
