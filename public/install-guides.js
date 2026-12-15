// DIY install guides for easy mods (/guides, docs/INSTALL_GUIDES.md).
// Pure data plus two small helpers, so the page and the tests share one source. No network, no paid calls.
//
// Rules for this file:
// - Steps are general guidance for a typical car, written by us. Cars differ: the page tells people to check the
//   part maker's instructions. No made-up prices: parts link to the live parts finder (/build?car=&mod=), which
//   carries the affiliate links.
// - The MOT, law and insurance lines come from public/road-legal.js (one source of truth, every line sourced).
//   A guide with no studio category gives its own lines, built from the same SOURCES.
// - Anything where a mistake can hurt someone (wheels, brakes, suspension, headlamp aim, airbags) is a fitter job,
//   or a fitter job for beginners (safety: true), and offers "Get this fitted near me" (docs/FITTERS.md).
import { ruleFor, SOURCES as LAW, CHECKED as LAW_CHECKED } from './road-legal.js';
import { EXPERIENCE } from './repairs.js';

export { EXPERIENCE, LAW_CHECKED };

// easy: most people can do it first time. medium: basic tools and patience. hard: doable, but neat results take
// practice or the car has to go up on ramps or stands. fitter: leave it to a specialist shop.
export const LEVELS = {
  easy: { label: 'Easy', note: 'Most first-timers can do this on the drive.' },
  medium: { label: 'Medium', note: 'Basic tools and patience. Fine for a careful beginner.' },
  hard: { label: 'Hard', note: 'Doable, but a neat result takes practice, or the car has to go up on ramps or stands.' },
  fitter: { label: 'Fitter job', note: 'Leave it to a specialist. Mistakes are dangerous or expensive.' },
};

export const GROUPS = ['Badges and trim', 'Lights', 'Body parts', 'Interior', 'Wheels, brakes and suspension'];

// Shared lines, so every guide that lifts the car says the same thing.
const STANDS = 'Never work under a car held up only by a jack. Use ramps or axle stands on firm, level ground, with the wheels that stay down chocked.';
const CLEAN = 'Clean the area with isopropyl alcohol (IPA) first. Tape and film only stick to clean, dry, wax-free paint, ideally above 15°C.';

// key         url-safe id, used in ?g=
// cat / mod   the studio category and option (data/mods-catalogue.json): gives the MOT/legal lines (road-legal.js), the
//             "see it in 3D" link and the trade a fitter lead is matched on (lib/site/fitters.mjs). mod may be null.
// legal       own MOT/legal lines when there is no studio category: { level, mot, law, insurer, insurerNote, sources }
// parts       [{ label, finder }] each opens the live parts finder with that search
// steps       our own general steps. A fitter job has none: it says why instead (warn).
export const GUIDES = [
  {
    key: 'debadge', name: 'Remove badges (debadge)', group: 'Badges and trim', level: 'easy', time: '30 to 60 minutes',
    cat: null, mod: null,
    what: 'Take the model or trim badges off the boot for a cleaner look.',
    legal: { level: 'ok', mot: 'Not tested.', law: 'Cosmetic. Leave the number plate alone.', insurer: 'ask', insurerNote: 'Minor. Check your policy wording.', sources: ['fos'] },
    tools: ['Hairdryer or heat gun on low', 'Fishing line or dental floss', 'Plastic trim tool (never a metal scraper)', 'Adhesive remover and microfibre cloths', 'Polish or quick detailer'],
    parts: [{ label: 'Adhesive remover', finder: 'car adhesive remover' }, { label: 'Plastic trim tools', finder: 'plastic trim removal tool set' }],
    steps: [
      'Check first: on some cars the badge has pins that go through holes in the boot. Look inside the boot lid trim or search your model. If it has holes, you will need to fill them or fit a plain badge-delete plate.',
      'Warm the badge with the hairdryer for a minute or two to soften the glue. Keep it moving so the paint does not get too hot to touch.',
      'Slide the fishing line behind the badge and saw gently side to side, keeping it flat against the paint.',
      'Peel the leftover foam off with your thumb, then rub off the rest of the glue with adhesive remover on a cloth.',
      'Polish the area. You may see a faint outline where the paint around the badge has faded; a polish usually blends it in.',
    ],
    tips: ['Take a photo first, and lay masking tape under the badge as a guide if you might put it back.'],
    see: null,
  },
  {
    key: 'chrome_delete', name: 'Chrome delete with vinyl', group: 'Badges and trim', level: 'medium', time: '2 to 4 hours',
    cat: 'trim', mod: 'chrome_delete',
    what: 'Cover the chrome window surrounds and trim in gloss or satin black vinyl.',
    tools: ['Gloss or satin black wrap vinyl (cast, not calendered, lasts longer)', 'Felt-edged squeegee', 'Heat gun or hairdryer', 'Sharp snap-off knife with new blades, or knifeless tape', 'IPA and microfibre cloths', 'Wrap gloves'],
    parts: [{ label: 'Gloss black wrap vinyl', finder: 'gloss black wrap vinyl' }, { label: 'Wrap tool kit', finder: 'vinyl wrap tool kit squeegee' }, { label: 'Knifeless tape', finder: 'knifeless tape' }],
    steps: [
      CLEAN,
      'Cut a strip of vinyl a couple of centimetres wider and longer than the trim piece.',
      'Peel back the backing, line the strip up along the trim and tack the middle down. Work outwards with the squeegee to push the air out.',
      'Warm the vinyl to wrap it round the edges and curves. Do not stretch it hard: overstretched film lifts later.',
      'Trim the excess with a light touch, cutting along the edge of the trim or using knifeless tape laid down first, so the blade never touches paint or glass seals.',
      'Go over every edge with gentle heat once more (post-heat) so it stays put, and leave it a day before washing.',
    ],
    tips: ['Practise on a small, flat piece first. Window trims are the easiest place to start.'],
    see: 'chrome_delete',
  },
  {
    key: 'roof_wrap', name: 'Gloss black roof wrap', group: 'Badges and trim', level: 'hard', time: 'Half a day, with a helper',
    cat: 'roof', mod: 'roof_black',
    what: 'Wrap the roof panel in gloss black vinyl for a contrast roof.',
    tools: ['Gloss black wrap vinyl, big enough for the roof in one piece plus 10 cm each side', 'Felt squeegee, heat gun, knifeless tape', 'IPA, clay bar, microfibre cloths', 'A second person to hold the sheet'],
    parts: [{ label: 'Gloss black roof wrap', finder: 'gloss black roof wrap vinyl 1.5m' }, { label: 'Knifeless tape', finder: 'knifeless tape' }],
    steps: [
      'Wash, clay and IPA the roof. Any grit left under the film shows as a bump. Work in a garage or out of the wind.',
      'Lay knifeless tape along the roof edges and the trim lines where you want the cut.',
      'With your helper, peel the backing and lay the sheet over the roof without letting it touch. Glass it out (stretch it lightly so it sits flat above the paint).',
      'Squeegee from the middle outwards in overlapping strokes, lifting and re-laying the film if a crease forms.',
      'Pull the knifeless tape up through the film to cut it, tuck the edges with heat, then post-heat every edge.',
    ],
    tips: ['A big panel is where most first wraps go wrong. If the roof has a sunroof or rails, think about a wrap shop.'],
    trade: 'wrap',
    see: 'roof_black',
  },
  {
    key: 'interior_leds', name: 'LED interior and number plate bulbs', group: 'Lights', level: 'easy', time: '20 to 40 minutes',
    cat: null, mod: null,
    what: 'Swap the yellowish interior, boot and number plate bulbs for white LEDs.',
    legal: {
      level: 'care',
      mot: 'Interior lights are not tested. Rear number plate lamps are (4.7): they must work and light the plate.',
      law: 'Number plate lighting must be white. Inside the car, keep it white or warm: anything that shows outside as red to the front or looks like a blue warning lamp is not allowed (Lighting Regulations, regs 11 and 16).',
      insurer: 'ask', insurerNote: 'Minor. Plug-in bulbs are rarely a problem, but check your policy wording.',
      sources: ['motLamps', 'rvlr11', 'rvlr16'],
    },
    tools: ['Plastic trim tool', 'The right bulb types for your car (handbook, or pull one out and read the base: W5W/T10, festoon 36 mm and so on)'],
    parts: [{ label: 'CANbus-free LED interior bulbs', finder: 'LED interior bulb kit canbus error free' }, { label: 'LED number plate bulbs', finder: 'LED number plate bulb W5W canbus' }],
    steps: [
      'Turn the lights off and the ignition off.',
      'Prise the lens off the light with the plastic tool. There is usually a notch on one side.',
      'Pull the old bulb out (they get hot, so let them cool) and push the LED in. LEDs only work one way round: if it does not light, turn it round.',
      'Test it before you clip the lens back on. Then check the dash for a bulb warning.',
    ],
    tips: ['Newer cars check bulbs electronically. Buy "CANbus" or "error free" LEDs or you may get a warning light or flicker.'],
    warn: 'This is for interior and number plate bulbs only. LED bulbs in halogen headlights are a different rule: see the headlight bulb guide.',
    trade: 'lighting',
    see: null,
  },
  {
    key: 'headlight_bulbs', name: 'Brighter headlight bulbs (the legal way)', group: 'Lights', level: 'easy', time: '15 to 45 minutes',
    cat: 'lights', mod: null,
    what: 'Fit brighter halogen bulbs, or approved LED replacement (LEDr) bulbs, in halogen headlights.',
    tools: ['The right bulb type for your car (H7, H4, H11 and so on, in the handbook)', 'Clean gloves', 'Sometimes a screwdriver'],
    parts: [{ label: 'Upgraded halogen bulbs (pair)', finder: 'H7 halogen bulb +150% pair' }, { label: 'Approved LEDr bulbs', finder: 'LEDr approved LED headlight bulb' }],
    steps: [
      'Check what is legal first: brighter halogen bulbs are fine. LED bulbs pass only if they are approved LEDr bulbs listed for your headlight, with the approval sticker on the car. Cheap "plug and play" LED or HID kits fail the MOT.',
      'Open the bonnet and find the back of the headlight. Remove the rubber cover.',
      'Unclip the connector, release the spring clip and lift the bulb out.',
      'Fit the new bulb without touching the glass, clip it in, refit the cover.',
      'Do both sides, then check the lights and the beam against a wall. If the beam looks off, have the aim checked at a garage or MOT station.',
    ],
    tips: ['Change bulbs in pairs so both sides match.'],
    warn: 'On some cars the bumper or wheel-arch liner has to come off, and xenon or factory LED headlights are a garage job.',
    trade: 'lighting',
    see: null,
  },
  {
    key: 'led_headlight_units', name: 'LED headlight units', group: 'Lights', level: 'fitter', time: '2 to 4 hours',
    cat: 'lights', mod: 'led_headlights',
    what: 'Replace the whole headlight units with ones built for LED, with daytime running lights.',
    tools: ['Bumper removal tools for your car', 'Headlamp beam setter (at a garage or MOT station)'],
    parts: [{ label: 'E-marked LED headlight units', finder: 'LED headlights E-marked' }],
    steps: [],
    warn: 'On most cars the front bumper has to come off, and the beam has to be aimed with proper equipment afterwards so you do not dazzle other drivers. Only buy units with an E-mark for UK (left-hand traffic) use.',
    trade: 'lighting',
    see: 'led_headlights',
  },
  {
    key: 'front_lip', name: 'Front lip or splitter', group: 'Body parts', level: 'medium', time: '1 to 2 hours',
    cat: 'splitter', mod: 'front_lip',
    what: 'A lip or blade under the front bumper. Most are held by tape and a few screws.',
    tools: ['Ramps, or axle stands and a jack', 'Drill and bits, self-tapping screws or rivnuts', 'IPA, masking tape, a marker', 'Adhesion promoter (if using tape)'],
    parts: [{ label: 'Front lip for your car', finder: 'front splitter lip' }, { label: '3M double-sided trim tape', finder: '3M automotive double sided tape' }],
    steps: [
      STANDS,
      'Offer the lip up first with masking tape to check the fit and the gap to the ground. Mark where it sits.',
      CLEAN,
      'If it uses tape, wipe adhesion promoter along the line, peel the backing a little at a time and press it on from the middle out.',
      'Drill small pilot holes through the lip into the bumper underside and fix it with the screws, so it cannot be ripped off by a speed bump.',
      'Pull on it firmly. Nothing should move.',
    ],
    tips: ['Leave a few centimetres of ground clearance more than you think you need. Speed bumps and kerbs are hard on lips.'],
    trade: 'bodykit',
    see: 'front_lip',
  },
  {
    key: 'side_blades', name: 'Side skirt blades', group: 'Body parts', level: 'medium', time: '1 to 2 hours',
    cat: 'skirts', mod: 'side_blades',
    what: 'Flat blades under the sills between the wheels.',
    tools: ['Drill, self-tapping screws', 'IPA, masking tape', 'Adhesion promoter'],
    parts: [{ label: 'Universal side skirt blades', finder: 'side skirt splitter blades' }, { label: '3M double-sided trim tape', finder: '3M automotive double sided tape' }],
    steps: [
      'Hold each blade in place with masking tape and check it lines up with the arches on both sides.',
      CLEAN,
      'Tape it on from the middle out, then fix each end with a screw into the sill trim (not into the metal sill).',
      'Check the doors still open fully and nothing rubs.',
    ],
    tips: ['Screw into the plastic sill trim, never into the metal sill: a hole there can rust.'],
    trade: 'bodykit',
    see: 'side_blades',
  },
  {
    key: 'boot_spoiler', name: 'Boot lip spoiler', group: 'Body parts', level: 'easy', time: '30 to 60 minutes',
    cat: 'spoiler', mod: 'spoiler',
    what: 'A small lip on the edge of the boot lid. Most stick on with tape.',
    tools: ['IPA, masking tape', 'Adhesion promoter', 'Hairdryer if it is cold'],
    parts: [{ label: 'Boot lip spoiler for your car', finder: 'boot lip spoiler' }],
    steps: [
      'Dry-fit it and mark the line with masking tape. Make sure it does not cover the high-level brake light or the rear camera.',
      CLEAN,
      'Wipe adhesion promoter along the line and let it flash off for a minute.',
      'Peel the tape backing from the middle, press it on, then work outwards. Press hard along the whole length.',
      'Leave it 24 hours before washing or driving fast.',
    ],
    tips: ['Bigger wings that bolt through the boot lid are a body shop job.'],
    trade: 'bodykit',
    see: 'spoiler',
  },
  {
    key: 'diffuser', name: 'Rear diffuser', group: 'Body parts', level: 'medium', time: '1 to 2 hours',
    cat: 'rear', mod: 'diffuser',
    what: 'A diffuser panel on the lower rear bumper.',
    tools: ['Ramps or axle stands', 'Drill, screws, trim clips', 'IPA and trim tape'],
    parts: [{ label: 'Rear diffuser for your car', finder: 'rear diffuser' }],
    steps: [
      STANDS,
      'Dry-fit it and check the gap around the exhaust. The tail pipe must not touch it: exhausts get hot enough to melt plastic.',
      CLEAN,
      'Tape it on, then fix it with screws or clips into the bumper underside.',
      'Pull on it firmly, then start the engine and check the exhaust is clear.',
    ],
    tips: ['Fake exhaust tips are fine. Changing the exhaust itself to make it louder is not.'],
    trade: 'bodykit',
    see: 'diffuser',
  },
  {
    key: 'ambient_lighting', name: 'Plug-in ambient lighting', group: 'Interior', level: 'easy', time: '30 to 60 minutes',
    cat: 'ambient', mod: 'ambient_white',
    what: 'LED strips in the footwells or doors, powered from a USB or 12 V socket.',
    tools: ['Plastic trim tool', 'Cable ties', 'IPA wipes'],
    parts: [{ label: 'USB ambient LED kit', finder: 'car interior ambient LED strip USB' }],
    steps: [
      'Plan where the strips go and where the cable runs. Keep everything clear of the pedals.',
      'Clean each spot with IPA and stick the strips under the dash, facing down into the footwell.',
      'Tuck the cable under the trim edges with the plastic tool and tie it out of the way.',
      'Plug it in and set a low brightness. At night it should be a glow, not a light you can see from outside.',
    ],
    tips: ['Wiring it into the fuse box instead of a socket is a job for an auto electrician.'],
    trade: 'lighting',
    see: 'ambient_white',
  },
  {
    key: 'gear_knob', name: 'Gear knob', group: 'Interior', level: 'easy', time: '15 to 30 minutes',
    cat: null, mod: null,
    what: 'Swap the gear knob for a new one.',
    legal: { level: 'ok', mot: 'Not tested.', law: 'Cosmetic. The knob must be tight, and the gear pattern should still be clear.', insurer: 'ask', insurerNote: 'Minor. Check your policy wording.', sources: ['fos'] },
    tools: ['Sometimes nothing, sometimes an Allen key or a cable tie cutter', 'The right adapter for your gear stick'],
    parts: [{ label: 'Gear knob with adapters', finder: 'gear knob universal adapter' }],
    steps: [
      'Look up how your knob comes off. Many pull straight up hard; some twist off; on others the gaiter is clipped or tied underneath.',
      'Pull the gaiter up or unclip it, then remove the knob.',
      'Fit the new one with the adapter that matches your stick, and tighten the grub screws.',
      'Check every gear, including reverse, before you drive.',
    ],
    tips: ['If your car has a reverse-lock ring you lift to get reverse, make sure the new knob works with it.'],
    see: null,
  },
  {
    key: 'seat_covers', name: 'Seat covers', group: 'Interior', level: 'easy', time: '1 to 2 hours',
    cat: 'seats', mod: null,
    what: 'Fitted covers over the seats you have.',
    tools: ['Your hands, and some patience', 'A plastic trim tool to tuck edges'],
    parts: [{ label: 'Airbag-compatible seat covers', finder: 'car seat covers airbag compatible' }],
    steps: [
      'Check for a side airbag label on each seat. If there is one, only buy covers made for side airbags, with a tear seam on that side.',
      'Take the headrests out and pull the cover over the backrest, lining up the airbag seam with the airbag side.',
      'Feed the straps through the gap between the backrest and the base and hook them underneath.',
      'Fit the base cover, tuck the edges, refit the headrests. Check the seat belt buckles and the seat adjusters still work.',
    ],
    tips: ['Never cover an airbag seam with a cover that is not made for it.'],
    see: 'seats_tan',
  },
  {
    key: 'dash_cam', name: 'Dash cam', group: 'Interior', level: 'easy', time: '30 minutes plug-in, 1 to 2 hours hardwired',
    cat: null, mod: null,
    what: 'A front (and rear) dash cam, powered from the 12 V socket or hardwired to the fuse box.',
    legal: {
      level: 'care',
      mot: 'Anything that seriously blocks the driver\'s view of the road fails the MOT (3.1). Behind the rear-view mirror is the usual place.',
      law: 'Keep it out of your line of sight and away from airbag panels and the A-pillar airbags.',
      insurer: 'ask', insurerNote: 'Some insurers give a discount for a dash cam. Tell them.',
      sources: ['motVisibility', 'motOther'],
    },
    tools: ['Plastic trim tool', 'For hardwiring: a hardwire kit, fuse taps that match your fuse box, a test light'],
    parts: [{ label: 'Front and rear dash cam', finder: 'dash cam front and rear' }, { label: 'Hardwire kit', finder: 'dash cam hardwire kit' }, { label: 'Fuse taps', finder: 'add a fuse tap mini' }],
    steps: [
      'Mount the camera behind the rear-view mirror, high in the windscreen, out of your view.',
      'Tuck the cable along the headlining, down the door seal by the A-pillar (behind, not over, any airbag), and under the dash to the power socket.',
      'Plug in, check the picture and set the date and time.',
      'Hardwiring instead: find a fuse that is only live with the ignition on, add a fuse tap, and earth the kit to a bare metal bolt. If you are not sure which fuse, ask an auto electrician.',
    ],
    tips: ['Format the memory card in the camera once a month so it keeps recording.'],
    trade: 'audio',
    see: null,
  },
  {
    key: 'rear_tint', name: 'Rear window tint', group: 'Interior', level: 'hard', time: 'Half a day',
    cat: 'tint', mod: 'tint_rear',
    what: 'Tint film on the rear side windows and rear screen only.',
    tools: ['Pre-cut tint kit for your car (much easier than a roll)', 'Spray bottle with water and a drop of baby shampoo', 'Hard card squeegee, heat gun, lint-free cloths', 'Very clean, dust-free space'],
    parts: [{ label: 'Pre-cut rear tint kit', finder: 'pre cut window tint kit rear' }],
    steps: [
      'Rear windows only. The front side windows and the windscreen have legal limits that almost every tint film breaks.',
      'Clean the inside of the glass until it squeaks. Every speck of dust shows as a bubble.',
      'Spray the glass and the adhesive side of the film, lay it on, and slide it into place.',
      'Squeegee the water out from the middle to the edges. On curved rear screens the film has to be heat-shrunk to shape first, from outside.',
      'Do not wind the windows down or clean them for about a week while it cures.',
    ],
    tips: ['The rear screen has heater lines and a big curve. Many people do the rear side windows themselves and leave the rear screen to a tint shop.'],
    trade: 'tint',
    see: 'tint_rear',
  },
  {
    key: 'caliper_paint', name: 'Paint the brake calipers', group: 'Wheels, brakes and suspension', level: 'hard', time: 'A day', safety: true,
    cat: 'calipers', mod: null,
    what: 'Brush-on caliper paint on the calipers you have, without taking them off.',
    tools: ['Jack, axle stands, wheel brace', 'Torque wrench', 'Brake cleaner, wire brush', 'Caliper paint kit, masking tape and paper'],
    parts: [{ label: 'Caliper paint kit', finder: 'brake caliper paint kit' }, { label: 'Brake cleaner', finder: 'brake cleaner spray' }, { label: 'Torque wrench', finder: 'torque wrench 1/2 inch' }],
    steps: [
      STANDS,
      'Take one wheel off at a time. Clean the caliper with the wire brush and brake cleaner and let it dry.',
      'Mask off the disc, the brake hose, the bleed nipple and the rubber seals. Paint must not touch any of them.',
      'Brush on thin coats as the kit says, and let it cure fully.',
      'Refit the wheel and tighten the bolts to your car\'s torque figure with a torque wrench, in a cross pattern. Pump the brake pedal before you drive and check the bolts again after 50 miles.',
    ],
    warn: 'You are working on the brakes and taking wheels off. If you have not done that before, get it done at a wheel or brake shop, or do it alongside someone who has.',
    trade: 'wheels',
    see: 'calipers_red',
  },
  {
    key: 'wheel_spacers', name: 'Wheel spacers', group: 'Wheels, brakes and suspension', level: 'fitter', time: '1 to 2 hours', safety: true,
    cat: null, mod: null,
    what: 'Spacers push the wheels out to sit flush with the arches.',
    legal: {
      level: 'care',
      mot: 'Wheel fixings are tested: every nut or bolt must be present and tight (5.2.1), and tyres must not foul the body or suspension (5.2.3).',
      law: 'Not illegal, but they change the car\'s handling and how the wheels are held on.',
      insurer: 'yes', insurerNote: 'Wheel and suspension changes are on the Financial Ombudsman\'s list of undeclared mods.',
      sources: ['motWheels', 'fos'],
    },
    tools: ['Hub-centric spacers made for your car', 'Longer wheel bolts or studs of the right length', 'Torque wrench'],
    parts: [{ label: 'Hub-centric wheel spacers', finder: 'hub centric wheel spacers' }],
    steps: [],
    warn: 'Wheel spacers hold the wheel on. The wrong spacer, the wrong bolt length or the wrong torque can let a wheel come off at speed. Have a wheel shop fit them and re-torque them.',
    trade: 'wheels',
    see: null,
  },
  {
    key: 'lowering_springs', name: 'Lowering springs or coilovers', group: 'Wheels, brakes and suspension', level: 'fitter', time: '4 to 6 hours', safety: true,
    cat: 'stance', mod: 'lowered',
    what: 'Shorter springs or adjustable coilovers to drop the car closer to the ground.',
    tools: ['Spring compressors, a lift, torque wrench', 'Wheel alignment afterwards', 'Headlamp aim check afterwards'],
    parts: [{ label: 'Lowering springs for your car', finder: 'lowering springs' }, { label: 'Coilovers for your car', finder: 'coilovers' }],
    steps: [],
    warn: 'Compressed springs hold enough force to kill. Fitting needs spring compressors and a lift, then a wheel alignment and a headlamp aim check. A suspension shop job.',
    trade: 'suspension',
    see: 'lowered',
  },
  {
    key: 'short_shifter', name: 'Short shifter', group: 'Wheels, brakes and suspension', level: 'hard', time: '2 to 3 hours',
    cat: null, mod: null,
    what: 'Shortens the gear lever\'s throw for quicker, tighter changes.',
    legal: { level: 'ok', mot: 'Not tested as such, but the car must not leak oil or have loose parts underneath.', law: 'Fine on the road.', insurer: 'ask', insurerNote: 'Some insurers class it as a performance mod. Check your policy.', sources: ['fos'] },
    tools: ['Ramps or axle stands', 'Socket set, circlip pliers', 'Grease'],
    parts: [{ label: 'Short shifter for your car', finder: 'short shifter' }],
    steps: [
      STANDS,
      'Find out how your car\'s shifter is built. On many front-wheel-drive cars it is a weight or lever on top of the gearbox, under the bonnet; on rear-wheel-drive cars it is under the car, often behind the exhaust heat shield.',
      'Take photos at each stage, then remove the old part following the kit\'s instructions.',
      'Grease the pivots, fit the new part and refit every clip and bolt.',
      'Before you drive, check you can select every gear, including reverse, with the engine off and then running.',
    ],
    warn: 'If you lose a gear or cannot get out of one on the road, that is dangerous. If the kit means working under the car near the exhaust, a garage may be the better call.',
    see: null,
  },
];

export const guideByKey = (key) => GUIDES.find((g) => g.key === key) || null;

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
    ? { call: 'maybe', why: 'Fine as a first proper job if you take your time and dry-fit everything before you commit.' }
    : { call: 'diy', why: 'Well within reach. Take your time on the prep: that is what makes it look factory.' };
  // hard
  if (xp === 'lots') return { call: 'diy', why: 'You have the experience. Follow the kit\'s instructions for your car.' };
  if (xp === 'some') return { call: 'maybe', why: guide.safety ? 'Only if you have taken wheels off before and have axle stands and a torque wrench.' : 'Doable, but a neat finish takes practice. A shop is worth pricing up.' };
  return { call: 'fitter', why: 'A neat result is hard first time. Get a price from a shop, then decide.' };
}
