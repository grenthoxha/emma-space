# Study PDF annotations

Open **Studimi → Lëndët → Shënime & Kartela** on a subject and use **Materiale PDF → + Shto PDF**. The reader provides pan, rectangular highlighting, underlining, four colors, comments placed on the page, navigation, zoom, notes list, edit/remove and session undo. Files can be soft-removed and restored. Materials belonging to a deleted subject remain available under Subjects.

Limits: 12 MB, 300 pages, 2000 annotations per document. Only one page renders at a time with a mobile canvas pixel cap. Highlight/underline tools use a finger/mouse drag over a region and work on scanned pages; they do not perform OCR or snap to text. Comments save explicitly; other marks save after the gesture. Unsaved comment edits block ordinary closing/navigation until saved/cancelled. Logout, account changes and PIN locking remove the reader.

Original bytes are stored in the account's existing IndexedDB `app-data` store under `pdf-material:<id>`. State stores metadata and annotations. Import commits file and metadata in one transaction. Editing marks never rewrites the original. Documents/comments are not sent to Supabase, AI or another service. Demo uses its separate database.

Backup schema 9 adds `data.pdfMaterials` and top-level `pdfFiles`, mapping ID to base64 PDF. Earlier backups still work. Validation rejects missing media, malformed geometry, invalid IDs and corrupt PDFs before replacing state. Imported files receive fresh IDs, preserving previous originals for import recovery even when IDs collide. Removed documents are included in backups. Ordinary removal retains bytes; the existing explicit full-data reset also deletes these media records.

**Shkarko PDF** downloads a separate copy with native Highlight, Underline and Text annotations and appearance streams. Original pages, crop/rotation, existing annotations and form fields are preserved. Unicode text is stored in the comment annotation and can be read in a compatible reader's comments UI. The exporter refuses to rewrite digitally signed PDFs. The original remains in the app.

The app reuses local Mozilla PDF.js with PDF JavaScript evaluation/XFA disabled. Export uses the unmodified, SHA-512-verified npm UMD build of `pdf-lib` 1.17.1, with MIT license and lock file. Assets are included in the offline shell.

`tools/test-pdf-notes.cjs` checks geometry/rotation, Unicode comments, original annotations/forms and signature protection. Its two-page output was independently reopened with pypdf, rendered with Poppler and visually inspected. `tools/test-pdf-storage.cjs` checks real IndexedDB transactions, complete backup round-trip, ID collision remapping, previous-file recovery and non-destructive rejection of corrupt embedded PDF bytes. Existing tests pass with schema 9.
