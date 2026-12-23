# Email compatibility

The exported HTML is built for email clients, not browsers: it uses tables with inline styles, avoids `flex`/`grid`/`position`, and adds conditional ghost tables for Outlook (Word engine).

## Techniques used

- **Presentation tables** (`role="presentation"`) for all layout — columns, padding, alignment.
- **MSO ghost tables** (`<!--[if mso]>...<![endif]-->`) so Outlook desktop computes pixel widths where other clients use `%`/`max-width`.
- **A single media query** (`@media (max-width: 480px)`) to stack columns, hide content per device, and apply [mobile styles](/guide/conditions-and-mobile).
- **VML** (`<v:roundrect>`) on fixed-width buttons, to get rounded corners in Outlook desktop too — the only way to achieve that there.
- **`font-size:0;line-height:0`** on dividers and separators, to avoid the whitespace gap that `display:inline-block` leaves in inline layout.
- **Semantic headings and tables**: headings export as `h1` to `h4`, and data tables keep their header cells for screen readers.
- **PNG social icons**, because Outlook for Windows does not show SVG. By default they load from jsDelivr, pinned to the package version that exported the email. Use `socialIconUrlBuilder` to host your own.
- **Document language**: set **Email language** in the **Body** tab. Without it, the export has no `lang` attribute.

## Known limitations

- HTML import is approximate. See [Importing HTML](/guide/html-import).
- Row backgrounds: partial support in Outlook desktop (no full-bleed VML yet).
- Merge tags are emitted as `{{value}}` — your sending platform's engine replaces them; the library interpolates nothing.
- The Image block's `borderRadius` uses CSS `border-radius` — looks right in the builder and in most clients, but Outlook desktop (Word engine) ignores it.
- The timer doesn't animate without an integrator-provided dynamic image service — without one, it shows a static box with the days remaining.

## See also

- [Backgrounds](/guide/backgrounds) — background image/color per row and column.
- [Importing from Unlayer](/guide/unlayer-import) — what gets warned about when converting a template.
