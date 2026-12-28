// DIY install guides for easy mods (/guides and /guides/<key>, docs/INSTALL_GUIDES.md).
// Pure data plus small helpers, so the pages, the build script, the AI helper and the tests share one source.
// No network, no paid calls.
//
// Rules for this file:
// - Every guide lists what it is `based` on (GUIDE_SOURCES): a part maker's fitting instructions or a trusted UK how-to,
//   read in GUIDES_CHECKED. Steps say only what those sources say, plus general safety advice, written in our words.
//   Cars differ, so every page tells people to follow the instructions that come with their part.
// - No made-up prices: parts link to the live parts finder (/build?car=&mod=), which carries the affiliate links.
// - The MOT, law and insurance lines come from public/road-legal.js (one source of truth, every line sourced).
//   A guide with no studio category gives its own lines, built from the same SOURCES.
// - Anything where a mistake can hurt someone (wheels, brakes, suspension, headlamp aim, airbags) is a fitter job,
//   or a fitter job for beginners (safety: true), and offers "Get this fitted near me" (docs/FITTERS.md).
// - Diagrams (`fig` on a step) are our own drawings, in lib/guide-diagrams.mjs. Never copied photos.
import { ruleFor, SOURCES as LAW, CHECKED as LAW_CHECKED } from './road-legal.js';
import { EXPERIENCE } from './repairs.js';

export { EXPERIENCE, LAW_CHECKED };
export const GUIDES_CHECKED = 'December 2026';

// easy: most people can do it first time. medium: basic tools and patience. hard: doable, but neat results take
// practice or the car has to go up on ramps or stands. fitter: leave it to a specialist shop.
export const LEVELS = {
  easy: { label: 'Easy', note: 'Most first-timers can do this on the drive.' },
  medium: { label: 'Medium', note: 'Basic tools and patience. Fine for a careful beginner.' },
  hard: { label: 'Hard', note: 'Doable, but a neat result takes practice, or the car has to go up on ramps or stands.' },
  fitter: { label: 'Fitter job', note: 'Leave it to a specialist. Mistakes are dangerous or expensive.' },
};

export const GROUPS = ['Badges, wraps and trim', 'Lights', 'Body parts', 'Interior', 'Wheels, brakes and engine'];

// What each guide is based on. Read in GUIDES_CHECKED.
export const GUIDE_SOURCES = {
  fastcarDebadge: { name: 'Fast Car: how to debadge your car', url: 'https://www.fastcar.co.uk/tuning-tech-guides/how-to-debadge-your-car/' },
  wrap3m: { name: '3M: vehicle colour change wrap application guide', url: 'https://multimedia.3m.com/mws/media/2419562O/application-vehicle-color-change-ra-pdf.pdf' },
  knifeless3m: { name: '3M: Knifeless Tape product bulletin', url: 'https://multimedia.3m.com/mws/media/1253923O/product-bulletin-knifeless-tape.pdf' },
  adhesion3m: { name: '3M: Automotive Adhesion Promoter 06396 data sheet', url: 'https://multimedia.3m.com/mws/media/10361O/3m-tm-automotive-adhesion-promoter-06396.pdf' },
  haynesUnder: { name: 'Haynes: 5 things you must do when working under a car', url: 'https://haynes.com/en-gb/tips-tutorials/5-things-you-must-do-when-working-under-car' },
  racBulb: { name: 'RAC: how to change a car headlight bulb', url: 'https://www.rac.co.uk/drive/advice/car-maintenance/how-to-change-a-car-headlight-bulb' },
  philipsCanbus: { name: 'Philips: LED CANbus adapter for interior and signal LEDs', url: 'https://www.philips.co.uk/c-p/12956X2/led-signalling-and-interior-lighting' },
  halfordsDashcam: { name: 'Halfords: how to fit a dash cam', url: 'https://help.halfords.com/wss/motoring-products/In-car-technology/fitting-dash-cam' },
  tintfit: { name: 'TintFit: how to fit window film', url: 'https://www.tintfit.com/fitting-guide-how-to-fit-window-film/' },
  kwikfitCaliper: { name: 'Kwik Fit: how to paint your brake calipers', url: 'https://www.kwik-fit.com/blog/how-to-paint-brake-calipers' },
  micksSpacers: { name: 'MicksGarage: how to fit hub-centric wheel spacers', url: 'https://micksgarage.com/blog/fit-hub-centric-wheel-spacers' },
  fastcarSprings: { name: 'Fast Car: how to install lowering springs', url: 'https://www.fastcar.co.uk/tuning/how-to-install-lowering-springs/' },
  seatAirbag: { name: 'Coverado: are seat covers safe with side airbags?', url: 'https://coverado.com/blogs/news/are-seat-covers-safe-with-side-airbags-what-to-check-before-installing' },
  ifixitGaiter: { name: 'iFixit: Vauxhall gear shift gaiter replacement', url: 'https://www.ifixit.com/Guide/Vauxhall+Gear+Shift+Gaiter+Replacement/110650' },
  cjShifter: { name: 'CJ Pony Parts: Focus ST short shifter install guide', url: 'https://www.cjponyparts.com/resources/focus-short-throw-shifter-install' },
  micksDeflectors: { name: 'MicksGarage: wind deflector buying and fitting guide', url: 'https://micksgarage.com/blog/wind-deflector-buying-fitting-guide' },
  knFaq: { name: 'K&N: frequently asked questions (oiled filters)', url: 'https://www.knfilters.com/faq/' },
  ymMudflaps: { name: 'YourMechanic: how to install mud flaps', url: 'https://www.yourmechanic.com/article/how-to-install-mud-flaps-by-parker-hill' },
  govPlates: { name: 'GOV.UK: rules for number plates', url: 'https://www.gov.uk/displaying-number-plates/rules-number-plates' },
  haynesMirror: { name: 'Haynes: basic body work, side mirror replacement', url: 'https://haynes.com/en-gb/tips-tutorials/basic-body-work-side-mirror-replacement' },
};

// Shared lines, so every guide that lifts the car or uses tape says the same thing.
const STANDS = { t: 'Never work under a car held up only by a jack, and do not use the emergency jack from the boot. On firm, level ground, lift with a trolley jack, put the car on axle stands (or drive it up ramps) and chock the wheels that stay on the ground.', fig: 'stands' };
const CLEAN = 'Wash the area, then wipe it with isopropyl alcohol (IPA) and let it dry. Tape and film only stick to clean, dry, wax-free paint. Work in the dry, ideally above 16°C.';
const PROMOTER = { t: 'Wipe adhesion promoter along the line where the tape will sit, then let it dry for 30 to 90 seconds before the tape goes on.', fig: 'tape' };
const POSTHEAT = 'Go over every edge and curve with the heat gun once more (post-heat) so the film keeps its shape, then do not wash the car for 3 days.';

// key         url-safe id: /guides/<key>
// cat / mod   the studio category and option (data/mods-catalogue.json): gives the MOT/legal lines (road-legal.js), the
//             "see it in 3D" link and the trade a fitter lead is matched on (lib/site/fitters.mjs). mod may be null.
// legal       own MOT/legal lines when there is no studio category: { level, mot, law, insurer, insurerNote, sources }
// parts       [{ label, finder }] each opens the live parts finder with that search, for the driver's car
// steps       strings, or { t, fig, part }: fig = a diagram in lib/guide-diagrams.mjs, part = index into parts (the
//             part you need at that step). A fitter job has no steps: it says why instead (warn).
// car         what to show for the driver's car (lib/ideas-car-notes.mjs): 'wheels' = bolt pattern, centre bore and
//             thread; 'body' = which body styles the car came in (kits differ). match = words that make a car note
//             about this job ("Wind noise after tint", "Squeaky front end after lowering").
// based       GUIDE_SOURCES ids the steps come from.
export const GUIDES = [
  // ---------- Badges, wraps and trim ----------
  {
    key: 'debadge', name: 'Remove badges (debadge)', group: 'Badges, wraps and trim', level: 'easy', time: '30 to 60 minutes',
    cat: null, mod: null,
    what: 'Take the model or trim badges off the boot for a cleaner look.',
    legal: { level: 'ok', mot: 'Not tested.', law: 'Cosmetic. Leave the number plate alone.', insurer: 'ask', insurerNote: 'Minor. Check your policy wording.', sources: ['fos'] },
    tools: ['Heat gun on low, or a hairdryer', 'Fishing line or dental floss', 'Tar and glue remover, microfibre cloths', 'Polish, and a clay bar if you have one', 'Plastic trim tool (never a metal scraper)'],
    parts: [{ label: 'Tar and glue remover', finder: 'tar and glue remover' }, { label: 'Fishing line', finder: 'fishing line 0.5mm' }, { label: 'Car polish', finder: 'car polish' }],
    steps: [
      'Check first: on some cars the badge has pins that go through holes in the boot lid. Look behind the boot lid trim or search your model. If there are holes, you will need a badge-delete plate or a body shop to fill them.',
      'Warm the badge with the heat gun held about 10 to 15 cm away, keeping it moving. You want the glue soft, not the paint hot: too much heat damages paint.',
      { t: 'Slide the fishing line behind the badge and saw side to side, working downwards and keeping the line flat against the paint. If it sticks, warm it again.', fig: 'floss', part: 1 },
      { t: 'Spray tar and glue remover on the leftover foam and glue, let it soak, then wipe. Repeat until it has all gone. Thumbs and a plastic tool only.', part: 0 },
      { t: 'Clay the area if you can, then polish. A faint outline of the badge is common, and polish usually blends it in.', part: 2 },
    ],
    tips: ['Take a photo first, and put masking tape under the badge as a guide in case you want it back on.'],
    based: ['fastcarDebadge'],
  },
  {
    key: 'chrome_delete', name: 'Chrome delete with vinyl', group: 'Badges, wraps and trim', level: 'medium', time: '2 to 4 hours',
    cat: 'trim', mod: 'chrome_delete', car: { match: /chrome|wind noise|trim/i },
    what: 'Cover the chrome window surrounds and trim in gloss or satin black vinyl.',
    tools: ['Gloss or satin black cast wrap vinyl', 'Felt-edged squeegee', 'Heat gun', 'Knifeless tape, or a snap-off knife with fresh blades', 'IPA and microfibre cloths', 'Wrap gloves'],
    parts: [{ label: 'Gloss black wrap vinyl', finder: 'gloss black wrap vinyl' }, { label: 'Knifeless tape', finder: 'knifeless tape' }, { label: 'Wrap tool kit', finder: 'vinyl wrap tool kit squeegee' }],
    steps: [
      CLEAN,
      { t: 'For a clean cut line without a blade near the paint or rubber seals, lay knifeless tape along where the film should end.', fig: 'knifeless', part: 1 },
      { t: 'Cut a strip of vinyl a couple of centimetres wider and longer than the trim piece.', part: 0 },
      { t: 'Peel the backing, tack the strip down in the middle and squeegee outwards in overlapping strokes to push the air out.', fig: 'squeegee', part: 2 },
      'Warm the film to about 40 to 50°C to wrap it round edges and curves. Do not stretch it hard: overstretched film lifts later.',
      'Pull the knifeless tape up through the film to cut it, or trim very lightly with the knife along the trim edge, never across paint.',
      POSTHEAT,
    ],
    tips: ['Start with the window trims: they are flat and forgiving. Grille surrounds and badges are harder.'],
    trade: 'wrap',
    based: ['wrap3m', 'knifeless3m'],
  },
  {
    key: 'roof_wrap', name: 'Gloss black roof wrap', group: 'Badges, wraps and trim', level: 'hard', time: 'Half a day, with a helper',
    cat: 'roof', mod: 'roof_black',
    what: 'Wrap the roof panel in gloss black vinyl for a contrast roof.',
    tools: ['Gloss black cast wrap vinyl, big enough for the roof in one piece plus 10 cm each side', 'Felt squeegee, heat gun, knifeless tape', 'IPA, clay bar, microfibre cloths', 'A second person to hold the sheet', 'An infrared thermometer helps'],
    parts: [{ label: 'Gloss black roof wrap', finder: 'gloss black roof wrap vinyl 1.5m' }, { label: 'Knifeless tape', finder: 'knifeless tape' }],
    steps: [
      'Wash, clay and IPA the roof, and let it dry completely. Any grit left under the film shows as a bump. Work in a garage, out of the wind, with the panel between 16°C and 32°C.',
      { t: 'Lay knifeless tape along the roof edges and the trim lines where you want the cut.', fig: 'knifeless', part: 1 },
      { t: 'With your helper, peel the backing and hold the sheet over the roof without letting it touch. Lower it so it sits lightly, tight and flat ("glassing" it).', part: 0 },
      { t: 'Squeegee from the middle outwards in overlapping strokes. If a crease forms, lift the film and lay it again rather than pushing it flat.', fig: 'squeegee' },
      'Pull the knifeless tape up through the film to cut it, tuck the edges with gentle heat, then post-heat every edge to 80 to 95°C (check with the thermometer). Do not wash it for 3 days.',
    ],
    tips: ['A big panel is where most first wraps go wrong. If the roof has a sunroof or rails, price up a wrap shop.'],
    trade: 'wrap',
    based: ['wrap3m', 'knifeless3m'],
  },
  {
    key: 'trim_wrap', name: 'Interior trim wrap', group: 'Badges, wraps and trim', level: 'medium', time: '2 to 3 hours',
    cat: 'dash', mod: null,
    what: 'Wrap the dash and door trim strips in carbon-look, gloss black or brushed vinyl.',
    tools: ['Plastic trim tools', 'Wrap vinyl (carbon, gloss or brushed)', 'Heat gun, felt squeegee, sharp knife', 'IPA, microfibre cloths'],
    parts: [{ label: 'Carbon look wrap vinyl', finder: 'carbon fibre wrap vinyl' }, { label: 'Plastic trim tools', finder: 'plastic trim removal tool set' }],
    steps: [
      { t: 'Unclip the trim strips with plastic tools and take them indoors. Most come out by pulling firmly at the edge; some have a screw behind. Look up your model before you lever.', part: 1 },
      'Clean each piece with IPA and let it dry.',
      { t: 'Lay vinyl over the piece with a few centimetres spare all round and squeegee from the middle out.', fig: 'squeegee', part: 0 },
      'Warm the film to wrap it round the edges and onto the back of the piece. Trim the spare on the back, where nobody sees the cut.',
      'Post-heat the edges so they stay down, then clip the pieces back in.',
    ],
    tips: ['Never wrap over an airbag panel or its seam. Matt finishes stop reflections in the windscreen.'],
    trade: 'wrap',
    based: ['wrap3m'],
  },
  {
    key: 'number_plates', name: 'Legal number plates', group: 'Badges, wraps and trim', level: 'easy', time: '30 minutes',
    cat: null, mod: null,
    what: 'New plates in a smarter finish, such as raised 3D characters, that are still road legal.',
    legal: {
      level: 'law',
      mot: 'The MOT checks your plates (section 0): the wrong font, spacing or a patterned background is a fail.',
      law: 'Plates must come from a registered supplier, be marked with who supplied them and BS AU 145e (for plates fitted from 1 September 2021), and have black characters in one shade on a reflective white front and yellow rear, with no background pattern. Raised (3D) characters are allowed.',
      insurer: 'ask', insurerNote: 'Not a modification, but illegal plates can be a fine of up to £1,000.',
      sources: ['plates', 'motPlates'],
    },
    tools: ['Your V5C log book (the supplier must see it)', 'Photo ID', 'Plate fixing pads or screws and caps'],
    parts: [{ label: 'Number plate fixing pads', finder: 'number plate sticky pads' }],
    steps: [
      'Buy from a registered number plate supplier. They must see your V5C (or other proof you can use the number) and your ID. Online suppliers check these too.',
      'Choose a style that is still legal: one shade of black characters, raised 3D characters are fine, no patterned background, no stylised font or changed spacing. Allowed flags and identifiers are listed on GOV.UK.',
      'Check the new plates are marked with the supplier and BS AU 145e.',
      { t: 'Clean the plate area, then fix the plates square with pads or screws. Use caps on screws so they do not look like extra characters.', part: 0 },
    ],
    tips: ['"Show plates" with stylised fonts or odd spacing are for shows only. On the road they fail the MOT and can mean a fine.'],
    based: ['govPlates'],
  },

  // ---------- Lights ----------
  {
    key: 'interior_leds', name: 'LED interior and number plate bulbs', group: 'Lights', level: 'easy', time: '20 to 40 minutes',
    cat: null, mod: null, car: { match: /bulb|light/i },
    what: 'Swap the yellowish interior, boot and number plate bulbs for white LEDs.',
    legal: {
      level: 'care',
      mot: 'Interior lights are not tested. Rear number plate lamps are (section 4): they must work and light the plate.',
      law: 'Number plate lighting must be white. Inside the car, keep it white or warm: anything that shows outside as red to the front, or looks like a blue warning lamp, is not allowed (Lighting Regulations, regulations 11 and 16).',
      insurer: 'ask', insurerNote: 'Minor. Plug-in bulbs are rarely a problem, but check your policy wording.',
      sources: ['motLamps', 'rvlr11', 'rvlr16'],
    },
    tools: ['Plastic trim tool', 'The right bulb types for your car (handbook, or pull one out and read the base: W5W/T10, festoon 36 mm and so on)'],
    parts: [{ label: 'CANbus LED interior bulbs', finder: 'LED interior bulb kit canbus error free' }, { label: 'LED number plate bulbs', finder: 'LED number plate bulb W5W canbus' }],
    steps: [
      'Turn the lights and the ignition off.',
      'Prise the lens off the light with the plastic tool. There is usually a notch on one side.',
      { t: 'Pull the old bulb out (let it cool first) and push the LED in. LEDs only work one way round: if it does not light, turn it round.', part: 0 },
      'Test it before you clip the lens back on, then check the dash for a bulb warning.',
    ],
    tips: ['Many newer cars check bulbs electronically and can show a dashboard error with LEDs. Buy CANbus ("error free") bulbs, or fit a CANbus adapter.'],
    warn: 'This guide is for interior and number plate bulbs only. Most LED bulbs are not approved for use on the road in headlights, brake lights or indicators: see the headlight bulb guide.',
    trade: 'lighting',
    based: ['philipsCanbus'],
  },
  {
    key: 'headlight_bulbs', name: 'Brighter headlight bulbs (the legal way)', group: 'Lights', level: 'easy', time: '15 to 45 minutes',
    cat: 'lights', mod: null, car: { match: /bulb|headlight/i },
    what: 'Fit brighter halogen bulbs, or approved LED replacement (LEDr) bulbs, in halogen headlights.',
    tools: ['The right bulb type for your car (H7, H4, H11 and so on, in the handbook)', 'Clean gloves', 'Sometimes a screwdriver'],
    parts: [{ label: 'Upgraded halogen bulbs (pair)', finder: 'H7 halogen bulb +150% pair' }, { label: 'Approved LEDr bulbs', finder: 'LEDr approved LED headlight bulb' }],
    steps: [
      'Check what is legal first: brighter halogen bulbs are fine. LED bulbs pass only if they are approved LEDr bulbs listed for your headlight, with the approval sticker on the car. Cheap "plug and play" LED or HID kits fail the MOT.',
      'Open the bonnet and find the back of the headlight. Take off the rubber or plastic cover.',
      'Unplug the connector, release the spring clip and lift the bulb out.',
      { t: 'Fit the new bulb without touching the glass (skin oil shortens bulb life), clip it in and refit the cover.', part: 0 },
      'Do both sides, then check the lights against a wall. If the beam looks wrong, have the aim checked at a garage or MOT station.',
    ],
    tips: ['Change bulbs in pairs so both sides match.'],
    warn: 'On some cars the bumper or wheel-arch liner has to come off, and xenon or factory LED headlights are a garage job.',
    trade: 'lighting',
    based: ['racBulb'],
  },
  {
    key: 'led_headlight_units', name: 'LED headlight units', group: 'Lights', level: 'fitter', time: '2 to 4 hours',
    cat: 'lights', mod: 'led_headlights', car: { match: /headlight/i },
    what: 'Replace the whole headlight units with ones built for LED, with daytime running lights.',
    tools: ['Bumper removal tools for your car', 'Headlamp beam setter (at a garage or MOT station)'],
    parts: [{ label: 'E-marked LED headlight units', finder: 'LED headlights E-marked' }],
    steps: [],
    warn: 'On most cars the front bumper has to come off, and the beam must be aimed with proper equipment afterwards so you do not dazzle other drivers. Only buy units with an E-mark for UK (left-hand traffic) use.',
    trade: 'lighting',
    based: ['racBulb'],
  },

  // ---------- Body parts ----------
  {
    key: 'front_lip', name: 'Front lip or splitter', group: 'Body parts', level: 'medium', time: '1 to 2 hours',
    cat: 'splitter', mod: 'front_lip',
    what: 'A lip or blade under the front bumper. Most are held by tape and a few screws.',
    tools: ['Ramps, or a trolley jack and axle stands', 'Drill and bits, self-tapping screws', 'IPA, masking tape, a marker', 'Adhesion promoter'],
    parts: [{ label: 'Front lip for your car', finder: 'front splitter lip' }, { label: '3M double-sided trim tape', finder: '3M automotive double sided tape' }, { label: 'Adhesion promoter', finder: '3M adhesion promoter' }],
    steps: [
      STANDS,
      { t: 'Hold the lip in place with masking tape to check the fit and the gap to the ground. Mark where it sits.', part: 0 },
      CLEAN,
      { ...PROMOTER, part: 2 },
      { t: 'Peel the tape backing a little at a time and press the lip on from the middle outwards, pressing hard along the whole length.', part: 1 },
      'Drill small pilot holes through the lip into the bumper underside and fix it with screws, so a speed bump cannot rip it off.',
      'Pull on it firmly. Nothing should move.',
    ],
    tips: ['Leave more ground clearance than you think. Speed bumps and kerbs are hard on lips.'],
    trade: 'bodykit',
    based: ['haynesUnder', 'adhesion3m'],
  },
  {
    key: 'side_blades', name: 'Side skirt blades', group: 'Body parts', level: 'medium', time: '1 to 2 hours',
    cat: 'skirts', mod: 'side_blades', car: { show: ['body'] },
    what: 'Flat blades under the sills between the wheels.',
    tools: ['Drill, self-tapping screws', 'IPA, masking tape', 'Adhesion promoter'],
    parts: [{ label: 'Side skirt blades', finder: 'side skirt splitter blades' }, { label: '3M double-sided trim tape', finder: '3M automotive double sided tape' }, { label: 'Adhesion promoter', finder: '3M adhesion promoter' }],
    steps: [
      { t: 'Hold each blade in place with masking tape and check it lines up with the arches on both sides.', part: 0 },
      CLEAN,
      { ...PROMOTER, part: 2 },
      { t: 'Tape it on from the middle out, then fix each end with a screw into the plastic sill trim, never into the metal sill (a hole there can rust).', part: 1 },
      'Check the doors still open fully and nothing rubs.',
    ],
    trade: 'bodykit',
    based: ['adhesion3m'],
  },
  {
    key: 'boot_spoiler', name: 'Boot lip spoiler', group: 'Body parts', level: 'easy', time: '30 to 60 minutes',
    cat: 'spoiler', mod: 'spoiler', car: { show: ['body'] },
    what: 'A small lip on the edge of the boot lid. Most stick on with tape.',
    tools: ['IPA, masking tape', 'Adhesion promoter', 'Hairdryer if it is cold'],
    parts: [{ label: 'Boot lip spoiler for your car', finder: 'boot lip spoiler' }, { label: 'Adhesion promoter', finder: '3M adhesion promoter' }],
    steps: [
      { t: 'Dry-fit it and mark the line with masking tape. It must not cover the high-level brake light or the rear camera.', part: 0 },
      CLEAN,
      { ...PROMOTER, part: 1 },
      'Peel the tape backing from the middle, press it on, then work outwards. Press hard along the whole length.',
      'Leave it 24 hours before washing it or driving fast.',
    ],
    tips: ['Bigger wings that bolt through the boot lid are a body shop job.'],
    trade: 'bodykit',
    based: ['adhesion3m'],
  },
  {
    key: 'diffuser', name: 'Rear diffuser', group: 'Body parts', level: 'medium', time: '1 to 2 hours',
    cat: 'rear', mod: 'diffuser', car: { match: /bumper/i },
    what: 'A diffuser panel on the lower rear bumper.',
    tools: ['Ramps or axle stands', 'Drill, screws, trim clips', 'IPA, trim tape, adhesion promoter'],
    parts: [{ label: 'Rear diffuser for your car', finder: 'rear diffuser' }, { label: '3M double-sided trim tape', finder: '3M automotive double sided tape' }],
    steps: [
      STANDS,
      { t: 'Dry-fit it and check the gap round the exhaust. The tail pipe must not touch it: exhausts get hot enough to melt plastic.', part: 0 },
      CLEAN,
      { t: 'Tape it on, then fix it with screws or clips into the bumper underside.', part: 1 },
      'Pull on it firmly, then start the engine and check the exhaust is clear.',
    ],
    tips: ['Fake exhaust tips are fine. Changing the exhaust itself to make it louder is not.'],
    trade: 'bodykit',
    based: ['haynesUnder', 'adhesion3m'],
  },
  {
    key: 'mirror_caps', name: 'Mirror caps', group: 'Body parts', level: 'easy', time: '20 to 60 minutes',
    cat: null, mod: null,
    what: 'Gloss black or carbon-look covers for the door mirrors.',
    legal: {
      level: 'ok',
      mot: 'Mirrors are tested (section 3): they must be secure and give a view to the rear. The cap is not, as long as the mirror and its indicator still work.',
      law: 'Cosmetic. Keep any indicator in the mirror uncovered.',
      insurer: 'ask', insurerNote: 'Minor. Check your policy wording.',
      sources: ['motVisibility', 'fos'],
    },
    tools: ['Plastic trim tool', 'IPA', 'For clip-on replacements: a towel and gloves to take the mirror glass out'],
    parts: [{ label: 'Mirror caps for your car', finder: 'wing mirror covers' }],
    steps: [
      'Check which type you have bought. Stick-on covers go over the old caps with tape. Replacement caps clip on in place of the old ones, which usually means taking the mirror glass out first.',
      'Stick-on: clean the old caps with IPA, check the cover fits, then peel the tape and press the cover on firmly. Fold the mirror in and out to check it does not catch.',
      'Clip-on: tilt the mirror glass fully in, then ease the outer edge out with a plastic tool and a towel behind it. Unplug the heater wires if it has them.',
      { t: 'Unclip the old cap (it is held by clips round the back), push the new one on until every clip clicks, then refit the glass and its wires.', part: 0 },
    ],
    tips: ['Mirror glass breaks easily when cold. Warm the room or the car first.'],
    based: ['haynesMirror'],
  },
  {
    key: 'grille', name: 'Grille swap', group: 'Body parts', level: 'medium', time: '1 to 3 hours',
    cat: 'front', mod: null,
    what: 'Replace the front grille with a sportier or badgeless one.',
    tools: ['Plastic trim tools', 'Screwdrivers and a socket set', 'On many cars: tools to take the front bumper off'],
    parts: [{ label: 'Grille for your car', finder: 'front grille' }],
    steps: [
      'Look up how the grille comes out on your model. On some it unclips from the front; on many the bumper has to come off first.',
      'If your car has a radar for adaptive cruise control, emergency braking or a front camera in or behind the grille, stop: have a garage do it, as the sensor may need recalibrating afterwards.',
      { t: 'Remove the old grille, taking photos of every clip and screw as you go, and fit the new one in the same places.', part: 0 },
      'Refit the bumper if it came off and check that the parking sensors, fog lights and number plate all still work.',
    ],
    tips: ['Cheap grilles often fit badly. Buy one made for your exact model and year.'],
    trade: 'bodykit',
    based: ['haynesUnder'],
  },
  {
    key: 'wind_deflectors', name: 'Wind deflectors', group: 'Body parts', level: 'easy', time: '30 to 60 minutes',
    cat: null, mod: null, car: { show: ['body'], match: /wind noise/i },
    what: 'Smoked visors over the side windows, so you can crack a window open in the rain.',
    legal: {
      level: 'care',
      mot: 'Nothing may seriously block the driver\'s view or the view of the door mirrors (section 3).',
      law: 'Fine on the road. Choose light smoke for the front doors and keep them clear of the mirror view.',
      insurer: 'ask', insurerNote: 'Minor. Check your policy wording.',
      sources: ['motVisibility', 'fos'],
    },
    tools: ['Window cleaner or a mild solvent', 'A flat-head screwdriver wrapped in a cloth', 'A helper for electric windows'],
    parts: [{ label: 'In-channel wind deflectors for your car', finder: 'in channel wind deflectors' }],
    steps: [
      'With the window down, clean the window frame and the rubber channel. If the rubber is dry or perished, condition it and leave it for 20 minutes.',
      { t: 'Bend the deflector slightly and push its front edge into the channel first, then work backwards until it sits in the channel all along. Fit any clips with the smooth side outwards.', fig: 'channel', part: 0 },
      'Close the window. On electric windows the anti-trap system may stop it: have a helper press the switch while you guide the glass up with your palms on both sides. Keep your fingers clear.',
      'Leave the windows fully closed for at least 24 hours so the seals mould round the deflector.',
    ],
    tips: ['Check the window opens and closes cleanly afterwards. If the anti-trap keeps tripping, your handbook explains how to reset the window.'],
    based: ['micksDeflectors'],
  },
  {
    key: 'mud_flaps', name: 'Mud flaps', group: 'Body parts', level: 'easy', time: '30 to 60 minutes',
    cat: null, mod: null, car: { show: ['body'] },
    what: 'Flaps behind the wheels that keep spray and stones off the paint.',
    legal: { level: 'ok', mot: 'Body parts must be secure with no sharp edges (section 6).', law: 'Fine on the road.', insurer: 'ask', insurerNote: 'Minor. Check your policy wording.', sources: ['motBody', 'fos'] },
    tools: ['Screwdriver or socket set', 'A drill, only if your car has no fixing holes'],
    parts: [{ label: 'Mud flaps for your car', finder: 'mud flaps' }],
    steps: [
      'Clean the wheel arch. Turn the front wheels fully to one side to get room to work.',
      { t: 'Hold the flap in place to check the fit. Most are marked LH and RH.', part: 0 },
      'If your car has factory holes, take out the screws already there, put the flap on and refit them loosely. If not, mark the holes using the flap as a template and drill them.',
      'Adjust the angle, then tighten everything. Turn the wheel lock to lock and check the tyre does not touch the flap.',
    ],
    based: ['ymMudflaps'],
  },

  // ---------- Interior ----------
  {
    key: 'ambient_lighting', name: 'Plug-in ambient lighting', group: 'Interior', level: 'easy', time: '30 to 60 minutes',
    cat: 'ambient', mod: 'ambient_white', car: { match: /door/i },
    what: 'LED strips in the footwells or doors, powered from a USB or 12 V socket.',
    tools: ['Plastic trim tool', 'Cable ties', 'IPA wipes'],
    parts: [{ label: 'USB ambient LED kit', finder: 'car interior ambient LED strip USB' }],
    steps: [
      'Plan where the strips go and where the cable runs. Keep everything clear of the pedals and seat runners.',
      { t: 'Clean each spot with IPA and stick the strips under the dash, facing down into the footwell.', part: 0 },
      'Tuck the cable under the trim edges with the plastic tool and tie it out of the way.',
      'Plug it in and set a low brightness. At night it should be a glow, not a light that shows outside.',
    ],
    tips: ['Wiring it into the fuse box instead is a job for an auto electrician.'],
    trade: 'lighting',
    based: ['philipsCanbus'],
  },
  {
    key: 'gear_knob', name: 'Gear knob and gaiter', group: 'Interior', level: 'easy', time: '15 to 45 minutes',
    cat: null, mod: null,
    what: 'Swap the gear knob, and the gaiter round it, for new ones.',
    legal: { level: 'ok', mot: 'Not tested.', law: 'Cosmetic. The knob must be tight, and the gear pattern should still be clear.', insurer: 'ask', insurerNote: 'Minor. Check your policy wording.', sources: ['fos'] },
    tools: ['Side cutters for the cable tie', 'New cable ties', 'Sometimes an Allen key', 'The right adapter for your gear stick'],
    parts: [{ label: 'Gear knob with adapters', finder: 'gear knob universal adapter' }, { label: 'Gear gaiter for your car', finder: 'gear gaiter' }],
    steps: [
      'Take a photo of how the gaiter is fitted. Then look up how your knob comes off: many pull straight up hard, some twist off, and on others the gaiter is tied to the knob underneath.',
      'Unclip the gaiter frame from the console and fold the gaiter up. Cut the cable tie or cord that holds it to the knob.',
      { t: 'Remove the knob, then fit the new one with the adapter that matches your stick and tighten the grub screws.', part: 0 },
      { t: 'Fit the new gaiter, seat its tie in the groove, tighten and trim the end, then clip the frame back in.', part: 1 },
      'Check every gear, including reverse, before you drive.',
    ],
    tips: ['If your car has a ring you lift to get reverse, make sure the new knob works with it.'],
    based: ['ifixitGaiter'],
  },
  {
    key: 'seat_covers', name: 'Seat covers', group: 'Interior', level: 'easy', time: '1 to 2 hours',
    cat: 'seats', mod: null,
    what: 'Fitted covers over the seats you have.',
    tools: ['Your hands and some patience', 'A plastic trim tool to tuck edges'],
    parts: [{ label: 'Airbag-compatible seat covers', finder: 'car seat covers airbag compatible' }],
    steps: [
      'Read the airbag (SRS) section of your handbook. If it says not to fit seat covers to seats with side airbags, do not fit them.',
      { t: 'Look for an airbag label on the outer side of each seat. If there is one, only buy covers made for your exact car with a tear seam on that side. Never cut a cover to make it fit.', part: 0 },
      'Take the headrests out and pull the cover over the backrest, lining the tear seam up with the airbag side.',
      'Feed the straps through the gap between the backrest and the base and hook them underneath, away from the yellow airbag connectors under the seat.',
      'Fit the base cover, tuck the edges, refit the headrests. Check the airbag warning light goes out as normal and the seat belt buckles are clear.',
    ],
    based: ['seatAirbag'],
  },
  {
    key: 'dash_cam', name: 'Dash cam', group: 'Interior', level: 'easy', time: '30 minutes plug-in, 1 to 2 hours hardwired',
    cat: null, mod: null,
    what: 'A front (and rear) dash cam, powered from the 12 V socket or hardwired to the fuse box.',
    legal: {
      level: 'care',
      mot: 'Anything that seriously blocks the driver\'s view of the road fails the MOT (section 3). Behind the rear-view mirror is the usual place.',
      law: 'Keep it out of your line of sight, and keep its cable away from airbags.',
      insurer: 'ask', insurerNote: 'Some insurers give a discount for a dash cam. Tell them.',
      sources: ['motVisibility', 'motOther'],
    },
    tools: ['Plastic trim tool, cable ties', 'For hardwiring: a hardwire kit, fuse taps that match your fuse box, a multimeter'],
    parts: [{ label: 'Front and rear dash cam', finder: 'dash cam front and rear' }, { label: 'Hardwire kit', finder: 'dash cam hardwire kit' }, { label: 'Fuse taps', finder: 'add a fuse tap mini' }],
    steps: [
      { t: 'Mount the camera on the passenger side of the rear-view mirror, high up and inside the area the wipers clear, so it records in the rain and stays out of your view.', fig: 'dashcam', part: 0 },
      'Run the cable along the top of the windscreen, under the headlining edge, then down the passenger side A-pillar (the post beside the windscreen) and under the dash. Keep it clear of airbags, the pedals and the steering column.',
      'Plug-in: connect it to the 12 V socket and check it starts with the engine. Set the date and time.',
      { t: 'Hardwired: using the fuse box diagram in your handbook, pick a fuse that is only live with the ignition on (such as the cigarette lighter). Fit the fuse tap there, earth the kit to a bare metal bolt, and check with the multimeter.', part: 1 },
      'Rear camera: mount it at the top centre of the rear screen, and route its cable along the passenger side, following the car\'s own wiring. Do not push it into the roof lining if your car has curtain airbags.',
    ],
    tips: ['Format the memory card in the camera every month or so to keep it recording.'],
    trade: 'audio',
    based: ['halfordsDashcam'],
  },
  {
    key: 'rear_tint', name: 'Rear window tint', group: 'Interior', level: 'hard', time: 'Half a day',
    cat: 'tint', mod: 'tint_rear', car: { show: ['body'], match: /tint|wind noise/i },
    what: 'Tint film on the rear side windows and rear screen only.',
    tools: ['Pre-cut tint kit for your car (much easier than a roll)', 'Spray bottle: 1 teaspoon of washing-up liquid to 1 pint of water', 'Hard card squeegee, scraper blade, heat gun, lint-free cloths', 'A dust-free space'],
    parts: [{ label: 'Pre-cut rear tint kit', finder: 'pre cut window tint kit rear' }, { label: 'Tint fitting tool kit', finder: 'window tint fitting tool kit' }],
    steps: [
      'Rear windows only. The front side windows and windscreen have legal limits that almost every tint film breaks.',
      'Wash the inside of the glass, scrape off any specks and spray and squeegee again until it is spotless. Every bit of dust shows as a bubble.',
      { t: 'Spray the glass and the adhesive side of the film with the soapy water, lay the film on and slide it into place.', part: 0 },
      { t: 'Squeegee across the top first, then work down and outwards, spraying the film before each pass.', fig: 'squeegee', part: 1 },
      'Re-squeegee and press the edges down. A slight haze is normal and clears in 2 to 4 weeks. Do not clean the film for 2 weeks, and do not wind the windows down until the kit says.',
    ],
    tips: ['Curved rear screens need the film heat-shrunk to shape and have heater lines. Many people do the side windows and leave the rear screen to a tint shop.'],
    trade: 'tint',
    based: ['tintfit'],
  },

  // ---------- Wheels, brakes and engine ----------
  {
    key: 'caliper_paint', name: 'Paint the brake calipers', group: 'Wheels, brakes and engine', level: 'hard', time: 'A day per axle', safety: true,
    cat: 'calipers', mod: null, car: { show: ['wheels'] },
    what: 'Caliper paint on the calipers you have, without taking them off.',
    tools: ['Trolley jack, axle stands, wheel brace', 'Torque wrench', 'Brake cleaner, wire brush, small brush', 'Caliper paint kit, masking tape, plastic bags'],
    parts: [{ label: 'Caliper paint kit', finder: 'brake caliper paint kit' }, { label: 'Brake cleaner', finder: 'brake cleaner spray' }, { label: 'Torque wrench', finder: 'torque wrench 1/2 inch' }],
    steps: [
      'With the car still on the ground, loosen the wheel bolts slightly. Do not take them out yet.',
      STANDS,
      { t: 'Take the wheels off one axle. Clean each caliper with the wire brush and brake cleaner and let it dry. Paint will not stick to dirt or rust.', part: 1 },
      { t: 'Mask it: tape over the bleed nipple and brake hose fitting, and cover the brake disc fully with plastic, taped tight with no gaps. Paint must never get on the disc or pads.', fig: 'caliperMask' },
      { t: 'Brush or spray thin coats, letting each one dry for about 10 minutes. Thick coats drip.', part: 0 },
      { t: 'Let it dry as long as the tin says before refitting the wheels. Tighten the bolts to your car\'s torque figure with a torque wrench, in a star pattern. Pump the brake pedal before moving, and wait 24 hours before driving.', fig: 'star', part: 2 },
      'Check the wheel bolts again after the first 50 miles. Do the other axle on another day.',
    ],
    warn: 'You are working on the brakes and taking wheels off. If you have not done that before, get it done at a wheel or brake shop, or do it alongside someone who has.',
    trade: 'wheels',
    based: ['kwikfitCaliper', 'haynesUnder'],
  },
  {
    key: 'panel_filter', name: 'Panel air filter', group: 'Wheels, brakes and engine', level: 'easy', time: '15 to 30 minutes',
    cat: null, mod: null,
    what: 'A washable, reusable panel filter in place of the paper one in your air box.',
    legal: {
      level: 'ok',
      mot: 'Not tested on its own. The car still has to pass the emissions test (section 8).',
      law: 'Fine on the road. It is a like-for-like filter, not an open induction kit.',
      insurer: 'ask', insurerNote: 'Some insurers ask about any engine change. Check your policy.',
      sources: ['motNuisance', 'fos'],
    },
    tools: ['Usually a screwdriver, or nothing (clips)'],
    parts: [{ label: 'Panel air filter for your car', finder: 'panel air filter' }],
    steps: [
      'With the engine off and cool, open the plastic air box. It is usually held by clips or a few screws.',
      'Lift the old filter out and note which way it sits. Wipe out any leaves or dust in the box.',
      { t: 'Drop the new filter in the same way round and check its rubber edge seals all the way round. Most come oiled and ready to fit.', part: 0 },
      'Close every clip. If you clean and re-oil it later, use only the maker\'s oil and never soak it.',
    ],
    tips: ['Do not expect big power gains. It is a reusable filter that lasts the life of the car.'],
    based: ['knFaq'],
  },
  {
    key: 'wheel_spacers', name: 'Wheel spacers', group: 'Wheels, brakes and engine', level: 'fitter', time: '1 to 2 hours', safety: true,
    cat: null, mod: null, car: { show: ['wheels'] },
    what: 'Spacers push the wheels out to sit flush with the arches.',
    legal: {
      level: 'care',
      mot: 'Wheel fixings are tested: every nut or bolt must be present and tight (5.2.1), and tyres must not foul the body or suspension (5.2.3).',
      law: 'Not illegal, but they change the car\'s handling and how the wheels are held on.',
      insurer: 'yes', insurerNote: 'Wheel and suspension changes are on the Financial Ombudsman\'s list of undeclared mods.',
      sources: ['motWheels', 'fos'],
    },
    tools: ['Hub-centric spacers made for your car', 'The longer wheel bolts or studs that come with them', 'Torque wrench'],
    parts: [{ label: 'Hub-centric wheel spacers', finder: 'hub centric wheel spacers' }],
    steps: [],
    warn: 'Wheel spacers hold the wheel on. Use only hub-centric spacers made for your car\'s bolt pattern and centre bore, with the longer bolts they come with, tightened to the right torque. Get the wrong one and a wheel can come off at speed. Have a wheel shop fit them.',
    trade: 'wheels',
    based: ['micksSpacers'],
  },
  {
    key: 'lowering_springs', name: 'Lowering springs or coilovers', group: 'Wheels, brakes and engine', level: 'fitter', time: '4 to 6 hours', safety: true,
    cat: 'stance', mod: 'lowered', car: { match: /lower|suspension|squeak/i },
    what: 'Shorter springs or adjustable coilovers to drop the car closer to the ground.',
    tools: ['Proper spring compressors (used in pairs), a lift, torque wrench', 'Wheel alignment afterwards', 'Headlamp aim check afterwards'],
    parts: [{ label: 'Lowering springs for your car', finder: 'lowering springs' }, { label: 'Coilovers for your car', finder: 'coilovers' }],
    steps: [],
    warn: 'Coil springs are under enough force to kill if a compressor slips. Fitting needs proper compressors, the struts out and every bolt torqued to the factory figure, then a wheel alignment and a headlamp aim check. A suspension shop job.',
    trade: 'suspension',
    based: ['fastcarSprings'],
  },
  {
    key: 'short_shifter', name: 'Short shifter', group: 'Wheels, brakes and engine', level: 'hard', time: '2 to 3 hours',
    cat: null, mod: null,
    what: 'Shortens the gear lever\'s throw for quicker, tighter changes.',
    legal: { level: 'ok', mot: 'Not tested as such, but nothing underneath may be loose or leaking.', law: 'Fine on the road.', insurer: 'ask', insurerNote: 'Some insurers class it as a performance mod. Check your policy.', sources: ['fos'] },
    tools: ['Plastic trim tools, socket set, screwdrivers', 'Grease', 'Sometimes ramps or axle stands'],
    parts: [{ label: 'Short shifter for your car', finder: 'short shifter' }],
    steps: [
      'Find out where your kit fits. On many cars it replaces the gear lever in the centre console; on others it is a lever on top of the gearbox under the bonnet, or under the car.',
      'Console type: unclip the gaiter, take out the console screws and trim, unplug its wiring and lift the console away. Take photos at every stage.',
      'Unclip the two gear cables from the lever (note which goes where), undo the lever\'s mounting bolts and lift it out.',
      { t: 'Fit the new shifter, tighten its bolts, clip the cables back on, then refit the console, wiring and trim.', part: 0 },
      'With the engine off, then running, check you can select every gear, including reverse, before you drive.',
    ],
    warn: 'If you lose a gear or cannot get out of one on the road, that is dangerous. If the kit means working under the car near the exhaust, a garage may be the better call.',
    based: ['cjShifter'],
  },
];

// How-to videos on YouTube that we watched and judged accurate. Loaded only when tapped.
// `shows` says which car is in the video and where it differs from our steps.
export const VIDEOS = {
  debadge: { id: 'foUdA-4fzIQ', title: 'How to Remove Car Emblems', channel: 'WhiteDetails', shows: 'Car not named in the video (looks like a Range Rover). The removal starts about 5 minutes in. Same heat, floss and glue remover method as our steps.' },
  chrome_delete: { id: 'gTu3cYB9goc', title: 'DIY Vinyl Wrap Chrome Delete: Gloss Black Window Trim', channel: 'Christian Gorrie', shows: 'Shows a 2015 Audi A4 (B8.5). Trim shapes differ on other cars, but the clean, stretch, tuck and post-heat steps are the same.' },
  roof_wrap: { id: '7zgX1MTELuQ', title: 'Pro Tips: How To Use Knifeless Tape', channel: 'Drive Protected', shows: 'Shows the knifeless tape technique only, not a whole roof. Watch it before the step where you lay the tape under the film.' },
  headlight_bulbs: { id: 'e3Aj7VEvlWE', title: 'Headlight Installation Tutorial', channel: 'Philips Auto Lighting (the maker)', shows: 'Car not named in the video. In the UK, fit halogen bulbs or approved LEDr kits only, as our steps say.' },
  wind_deflectors: { id: 'eOBBJnj2pgI', title: 'How to Install Team HEKO Wind Deflectors', channel: 'TeamHEKO (the maker)', shows: 'Car not named in the video. HEKO says keep the window shut at least 3 hours; we say 24 hours to be safe.' },
  dash_cam: { id: 'Wml4-DJ0YuM', title: 'How to Hardwire install a dash cam', channel: 'Nextbase (the maker)', shows: 'Car not named in the video. Keep the cable out of the curtain airbag, as our steps say.' },
  rear_tint: { id: 'yfOrXGFEg0o', title: 'Step by Step Window Tint Installation (Precut Kits)', channel: 'Tint Testers', shows: 'Shows a 2014 BMW 3 Series, filmed in the US, tinting a front side window. In the UK you may only tint the rear side windows and rear screen this dark.' },
  caliper_paint: { id: 'lyrkf7M9L_k', title: "Transform Your Brake Calipers With Foliatec's Paint Kit", channel: 'WhatThePun', shows: 'Shows a SEAT Leon FR ST with the wheels off. Check the brakes work properly before you drive, as our steps say.' },
  panel_filter: { id: 'ADR7Kgc_bfE', title: 'K&N Air Filter Installation', channel: 'K&N (the maker)', shows: 'Car not named in the video. The airbox clips differ by car; the filter goes in the same way round as the old one.' },
};
for (const g of GUIDES) if (VIDEOS[g.key]) g.video = VIDEOS[g.key];

export const guideByKey = (key) => GUIDES.find((g) => g.key === key) || null;
export const guidePath = (g) => '/guides/' + g.key.replace(/_/g, '-');
export const guideByPath = (path) => GUIDES.find((g) => guidePath(g) === path) || null;

// A step as an object: { t, fig, part }.
export const stepOf = (s) => (typeof s === 'string' ? { t: s } : s);

// The MOT/legal/insurance lines for a guide: its studio option's, else its category's, else its own.
// Returns { level, mot, law, insurer, insurerNote, dvla, sources: [{ id, name, url }] }.
export function legalFor(guide) {
  if (!guide) return null;
  if (guide.cat) return ruleFor(guide.cat, guide.mod);
  const l = guide.legal;
  return { ...l, dvla: !!l.dvla, insurer: l.insurer || 'ask', sources: l.sources.map((id) => ({ id, ...LAW[id] })) };
}

// The key a "Get this fitted" request carries, so lib/site/fitters.mjs can match the right trade of shop. A studio
// option key where there is one, else "<category>_custom", else "guide_<key>" (no trade: the owner finds a shop).
export function leadKey(guide) {
  if (guide.mod) return guide.mod;
  const cat = guide.trade && { wrap: 'wrap', tint: 'tint', wheels: 'wheels', suspension: 'stance', bodykit: 'front', lighting: 'lights', interior: 'seats', audio: 'screen' }[guide.trade];
  return cat ? cat + '_custom' : 'guide_' + guide.key;
}

// The DIY-or-fitter call for one guide and one person. Returns { call: 'diy' | 'maybe' | 'fitter', why }.
export function advise(guide, experience = 'none') {
  if (!guide) return null;
  const xp = EXPERIENCE[experience] ? experience : 'none';
  if (guide.level === 'fitter') return { call: 'fitter', why: 'Getting this wrong can hurt someone. Have a specialist fit it.' };
  if (guide.safety && xp === 'none') return { call: 'fitter', why: 'This means taking wheels off and working near the brakes. For a first time, use a shop or do it alongside someone experienced.' };
  if (guide.level === 'easy') return { call: 'diy', why: 'A good first mod. You save the fitting charge and learn your car.' };
  if (guide.level === 'medium') return xp === 'none'
    ? { call: 'maybe', why: 'Fine as a first proper job if you take your time and test the fit before you stick or screw anything.' }
    : { call: 'diy', why: 'Well within reach. Take your time on the prep: that is what makes it look factory.' };
  // hard
  if (xp === 'lots') return { call: 'diy', why: 'You have the experience. Follow the kit\'s instructions for your car.' };
  if (xp === 'some') return { call: 'maybe', why: guide.safety ? 'Only if you have taken wheels off before and have axle stands and a torque wrench.' : 'Doable, but a neat finish takes practice. A shop is worth pricing up.' };
  return { call: 'fitter', why: 'A neat result is hard first time. Get a price from a shop, then decide.' };
}

// The parts finder link for one part and the driver's car.
export const partUrl = (part, car = '') => '/build?' + new URLSearchParams({ car: car || '', mod: part.finder, ref: 'guides' });
