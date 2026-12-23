# Limitations

A summary of what the library **doesn't** do today, so you know upfront whether it fits before integrating it:

- **HTML import is approximate** — it reads inline styles and attributes, not CSS in `<style>`. See [Importing HTML](/guide/html-import).
- **No backend of its own** — image upload, media library, and Unlayer URL-import proxying are functions you implement. The library assumes no particular storage — not Firebase, not S3, nothing specific.
- **Outlook desktop**:
  - Row background has partial support (no full-bleed VML).
  - Image `borderRadius` is ignored (the button's does have a VML fallback).
- **Timer has no animation of its own** — needs an external dynamic-image service; without one, it falls back to a static box with the days remaining.
- **Merge tags have no replacement engine** — exported as literal `{{value}}`; your sending platform replaces them. The preview can show sample values.

If any of these blocks you, or you find a fidelity difference when importing a real Unlayer template, [open an issue](https://github.com/NaturalDevCR/vue-mail-designer/issues).
