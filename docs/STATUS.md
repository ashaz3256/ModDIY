# Status (branch: site-polish)

## Done
- (nothing yet)

## In progress
- Step 0: committing setup files.

## Next
- Steps 1-9 of docs/prompts/SITE_SESSION.md, then Backlog 10-14.

## Needs the owner
- Lawyer review of privacy policy and terms (once written).

## Decisions made without the owner
- Python Playwright is not installed on this PC and I may not install global software, so the page audit uses Claude-in-Chrome instead of test/*.py.

## Known problems not caused by this session
- `npm test`: 1 test fails before any change: build.test.mjs "missing and mismatched manuals allow an exact link or original PDF with real page numbers" (422 !== 200). Probably needs Poppler (`pdftotext`), which is not available on this Windows machine. Left alone.
