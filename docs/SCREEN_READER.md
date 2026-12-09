# Screen readers on /scan and /studio

What a blind or low-vision person using a screen reader (NVDA, JAWS, VoiceOver, TalkBack) gets on the two pages that
matter most, what was changed on 9 December 2026 to get there, how it was checked, and what is still missing.

## How it was checked, and what was not
- **Chrome's accessibility tree**, the same information a screen reader reads, written out at each stage of the e2e
  journey on a phone and a desktop size:
  ```sh
  node test/e2e.mjs --aria=some/folder      # one .yml file per stage: scan-intro, scan-photos, scan-check, ...
  ```
  It was read before and after the changes. The before and after files are not in git (they are made in a minute).
- **Assertions in `npm run test:e2e`** keep the results below in place: landmarks, named groups, colour names,
  slider text, what is announced, the page behind a dialog being unreachable, focus going in and coming back.
- **A browser check of the render flow** with the paid render call mocked (not in the e2e run, because it would
  need the mock built into the server): the page is unreachable while rendering, then focus moves to the compare
  slider, which says how much of each picture is showing.
- **Not checked by ear.** No screen reader runs on this machine. Different screen readers read the same tree a
  little differently (how often a live region is read, whether a group's name is read on the way in). Someone should
  go through both pages once with NVDA on Windows and VoiceOver on an iPhone. See "Needs the owner" in
  `docs/STATUS.md`.

## /scan
- **Landmarks.** A banner (logo, account, "Skip to studio") and one main area. The check panel, the request form and
  the "Preparing your preview" screen are dialogs or overlays outside it.
- **Starting colours** are read with a name: "Starting paint, colour well, light grey, #b4b8bd". Names come from
  `colourName` in `public/a11y.js`: about twenty plain words, enough to tell a silver car from a blue one.
- **"Use photos I already have" and "Gallery"** are real buttons. They were labels for a hidden file input, which a
  keyboard cannot reach.
- **Taking photos.** Each photo slot says whether it is taken, and the current one is marked as the current step.
  When a photo is kept, or the next photo is due, one sentence is read: "Front corner photo kept. Photo 2 of 4: Side.
  Stand square to the side…", then "All 4 photos taken. Check my car is ready." "Checking photo…" is also read.
- **The demo note** ("Demo photos of our own car…") is a note now, not an error, so it is no longer read as an alert.
- **The check panel.** While it is open, nothing behind it can be reached (`inert`). When the scan comes back, the
  status line says which car was found and how many items need checking. Each item is a group named with its
  state ("Wheels, please check"). The paint and wheel colour pickers say the colour ("Looks like grey, #828484"). The
  ride-height slider reads as words ("10 mm lower than standard"), not "-10", and its visible label is not read a
  second time. "Looks right" buttons say what they confirm. Saving says "Saving your build…".
- **The request form.** Make and model are marked as required. The page behind is unreachable while it is open.
- **"Preparing your preview".** The page behind is unreachable; the stage line is read as it changes, and the bar is
  a progress bar with its value. The percentage text beside it is not read, so the same number is not said twice.

## /studio
- **Landmarks.** A banner with the site navigation, and one main area holding the 3D view, the car title, the build
  sheet and the mods bar. The fitting guide and the "Rendering" overlay are outside it.
- **The 3D view** is a labelled picture: "3D view of the BMW M5 F90. Drag to turn it, scroll or pinch to zoom." The
  label follows the car on show. The "Drag to spin" hint is not read separately.
- **Choosing a car.** The three cars are a group named "Car"; the one on show is pressed. Switching says "BMW M5 F90 is
  on show. Pick mods below."
- **Sit inside, Lights on, seat position, Use my scan.** Their words say what they do ("Lights on" / "Lights off"),
  so they no longer also report a pressed state, which read as "Lights off, pressed". Each change is said once
  ("Lights on.", "Back outside the car."). "Use my scan" is a real button.
- **Mods.** The categories are tabs (arrow keys move between them, from the earlier pass), and a tab with a pick says
  so: "Wrap, picked". The options are a tab panel named after its tab. Each option reads in parts ("Satin black,
  vinyl wrap, pro job"); before, it was one run of words. Picking one says what changed and the new total once:
  "Wrap: Satin black picked. 1 mod in your build." Finish and wheel-design buttons read the same way. "Any colour"
  says the colour it will use and whether it is picked. "How it's fitted" says which mod.
- **The build sheet.** Each line is a button that opens the fitting guide (before, it was a list item that only a
  mouse could open). On a phone the list is hidden by the layout, for everyone; the "How it's fitted" button under
  the options does the same job there.
- **The fitting guide.** The page behind is unreachable while it is open, focus starts on its title so it is read
  from the top, and Escape or Close puts focus back where it was.
- **Rendering.** "Rendering your build. This takes 10 to 30 seconds." The page behind is unreachable while it runs.
  When the render arrives, focus moves to the compare slider and "Your AI render is ready. Use the left and right
  arrow keys to compare it with your 3D build." is read. The slider says "8% your 3D build, 92% AI render"; it is not
  updated during the opening wipe, so it is not read every frame. The small picture's label follows what it will
  show. "Back to 3D" puts focus back on the render button.

## How it is built
- `public/a11y.js`: `announce(text)` (one hidden polite live region, `#srSay`, added when the page loads so screen
  readers are already watching it), `colourName` and `colourPhrase`, and `createModals()`, which makes everything
  outside an open dialog `inert` and undoes it when the dialog closes (dialogs can stack).
- `.sr` in each page's CSS: text for screen readers only.
- Tests: `test/a11y.test.mjs` (colour names, pages import the helper, one main area, no label for a hidden file input)
  and the screen-reader steps in `test/e2e.mjs`.

## Still missing
- **What the 3D car looks like is not described.** A screen-reader user hears which mods are picked, not how the car
  looks with them. The AI render has only a generic description. Describing a render would need the render call to
  return one (a paid call), so it was not done.
- **Photo framing needs sight.** The outline to line the car up with and the little map of where to stand are
  visual. The tip text says where to stand, and the photo check rejects a car that is cut off, but a blind user will
  find the guided photos hard. "Use photos I already have" (someone else takes them) is the realistic route.
- **Enter on a picked mod opens the parts finder** (an existing shortcut, in the README). A keyboard user who presses
  Enter on a picked option to un-pick it leaves the page instead; Space un-picks it. Screen readers in browse mode
  usually send a click for Enter, which un-picks as expected. Worth a decision: keep, or move to a visible button only.
- **The colour names are rough** (twenty words, from the hex value alone). Good enough to tell colours apart, not to
  name a paint.
