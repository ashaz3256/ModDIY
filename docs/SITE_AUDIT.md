# Site audit (step 1)

Method: each page opened in headless Chrome with phone (390x844, mobile emulation) and desktop (1366x800) sizes, driven over the DevTools protocol, with page overflow, console errors and small tap targets measured. Python Playwright is not installed on this PC (see STATUS.md), so `test/*.py` could not be used. Screenshots are kept outside git (they are only for the owner's review; the folder is in the session scratchpad: `.../scratchpad/audit2/`). No page scrolls sideways at either width.

## Whole site
- `/` is the product finder (or redirects to `/login` when accounts are on). There is no landing page that says what ModDIY is, that it is an early demo, or what works. **Fixed in step 2.**
- No privacy policy, terms, or contact/deletion route anywhere, although the site takes email addresses, photos of cars (plates, faces) and letters of intent. **Steps 3 and 4.**
- Each page carries its own copy of the CSS (login, loi, launch, profile); colours and spacing agree but fixes must be made four times. Fixed by adding a shared `site.css` for the pages this session owns.
- Missing on most pages: a visible keyboard focus style on inputs and links, `prefers-reduced-motion`, a `<main>` landmark on login/loi/launch/profile (they use `<main>`, but there is no skip link), no `<footer>`.
- 404s are raw JSON (`{"error":"File unavailable."}`) even for a browser page request, and 500s are JSON. **Step 12.**
- The only share image tag is on `/launch`; no other page has `og:` tags, no canonical, no sitemap or robots. **Step 10.**
- Google Fonts and jsDelivr are loaded from third parties; not mentioned anywhere. Disclosed in the privacy page.

## /login
- Phone: the nav is hidden under 520px, leaving only the logo; there is no way to reach the rest of the site except two small text links.
- "Forgot password?" sits beside "You stay logged in on this device." and wraps awkwardly on phone.
- Reset mode asks for the new password once, with no confirmation and no check that the reset link was valid.
- No terms/privacy link at sign-up.
- Error text for a missing config ("ask the team to enable accounts") speaks to the developer, not the visitor.
- Sign-up copes with "already registered" but the logic lives inside the page script, so it cannot be tested.

## /loi
- Phone: nav hidden (as above). Empty `.hint` blocks reserve a line under every field, making the form long (about 2,200px on phone).
- The letter is inserted into Supabase straight from the browser with the public key: no rate limit, no spam protection, and no honeypot. Nothing for the owner to export, count by role or by `ref`.
- The consent line says the name, role and organisation can be shown to "the A:ME judges" but does not link to the privacy page or say how to withdraw.
- Raw database error text is shown to the visitor on failure.

## /launch
- 15 MB video with `preload="metadata"` (fine). Poster is 44 KB. Nav hidden on phone is not an issue here (nav wraps).
- Only page with `og:` tags, but the image URL is hard-coded to moddiy.vercel.app.

## /profile
- Name, log out and scan list work. No way to change password, export data or delete the account. Tap targets are below 44px for the nav links.

## /demo (product finder, `index.html`)
- Works at both sizes. Four small (<32px) targets on phone (header links). The page still says nothing about the price information being an estimate or fitting being guidance. **Step 4.**
- `index.html` redirects `/` to `/login` when accounts are on, which hides the whole product from anyone arriving cold.

## /scan, /studio, /garage (other sessions own these)
- Render without overflow at both sizes. Not edited. They have no footer, no skip link and no site banner; `docs/SITE.md` explains how to add `<script src="/site.js" defer>` to pick all three up.
- The studio's AI renders have no "concept image" label visible in this audit (not checked in depth, not my file).

## Unknown paths
- `/nope` returns raw JSON.
