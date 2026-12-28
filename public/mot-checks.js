// "More info" on each reason a car fails its MOT (/quote-check, "What does your car usually fail on?").
// Pure data and one helper, no DOM. What a part does and what it costs come from ITEMS in quote-check.js. This file adds how
// to check it yourself before the test, and which part of the official rules covers it.
//
// Rules for this file:
// - Every check was written against the DVSA's MOT inspection manual (MANUAL), read in December 2026. rule: the page and
//   section it came from, linked so people can read it themselves. When the manual changes, read that section again.
// - Never ask anyone to get under a car, take something apart or touch a hot part. If it can't be checked safely, say so.
// - No prices here: they live in ITEMS, with their sources.
import { itemByKey, rangeFor, rangeText } from './quote-check.js';

export const MANUAL = 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/';
const BRAKES = '1-brakes', STEER = '2-steering', SEE = '3-visibility', LIGHTS = '4-lamps-reflectors-and-electrical-equipment',
  WHEELS = '5-axles-wheels-tyres-and-suspension', BODY = '6-body-structure-and-attachments', OTHER = '7-other-equipment', FUMES = '8-nuisance';

// key: a reason in mot-stats.js. items: the repairs in ITEMS it covers, the first is the main one (default: the same key).
export const CHECKS = {
  tyre: { rule: WHEELS + '#section-5-2-3', source: { name: 'RAC: 20p tread test', url: 'https://www.rac.co.uk/drive/advice/tyres/checking-tyre-tread/' },
    check: 'Push the edge of a 20p coin into the main grooves in a few places. If you can see the coin\'s outer band, the tread may be too low, so get it measured. Look for cuts and bulges too.' },
  bulbs: { items: ['bulb', 'headlight_bulb'], rule: LIGHTS,
    what: 'One light that does not work is enough to fail. It is often just a bulb you can change yourself in minutes.',
    check: 'Switch on each light and walk round the car: headlights on dip and full beam, side lights, indicators, fog, reversing and number plate lights. For the brake lights, ask someone to press the pedal.' },
  headlight_aim: { rule: LIGHTS + '#section-4-1-2',
    check: 'Park facing a wall in the dark with dipped lights on. If one beam sits much higher than the other, get it checked. Testers are allowed to make small adjustments to the aim during the MOT, so ask.' },
  brake_pads: { items: ['front_pads', 'rear_pads'], rule: BRAKES + '#section-1-1-13',
    what: 'The parts that grip the discs to slow you down. They wear out on every car.',
    check: 'Look through the wheel at the pad pressed against the disc. Under 1.5 mm thick fails. Squealing when you brake can mean the pads are nearly worn out.' },
  brake_discs: { items: ['front_pads_discs', 'rear_pads_discs'], rule: BRAKES + '#section-1-1-14',
    check: 'Look through the wheel at the metal disc for cracks or deep grooves. Light rust after rain is normal. A disc does not fail just for being under the maker\'s minimum thickness: it has to be clearly worn.' },
  coil_spring: { rule: WHEELS + '#section-5-3-1',
    check: 'Park on flat ground and stand back. One corner sitting lower than the others, or a clunk over bumps, can mean a broken spring. The garage has to look underneath to be sure.' },
  shock_absorber: { rule: WHEELS + '#section-5-3-2',
    check: 'Push down hard on each corner and let go. The car should come up and settle, not keep bouncing. A light film of oil on the shock absorber is not a fail, but a bad leak is.' },
  drop_link: { rule: WHEELS + '#section-5-3-3',
    check: 'Drive slowly over a bumpy road with the window down. A light rattle or knock from one corner is the usual sign. The garage has to look underneath to be sure.' },
  suspension_arm: { rule: WHEELS + '#section-5-3-4',
    check: 'Listen for a knock over bumps or when you brake, and notice if the steering feels vague. The garage has to lift the car to check it.' },
  ball_joint: { rule: WHEELS + '#section-5-3-4',
    check: 'Listen for a knock or creak when you steer or go over bumps. You cannot see this wear yourself, so if you hear it, get it looked at soon and do not wait for the MOT.' },
  strut_mount: { rule: WHEELS + '#section-5-3-4',
    check: 'While parked with the engine running, turn the steering from side to side and listen for a creak or knock from the top of the front wheels.' },
  wheel_bearing: { rule: WHEELS + '#section-5-1-3',
    check: 'Listen for a hum or rumble that gets louder as you speed up. The garage lifts each wheel to check for play and roughness.' },
  tpms: { rule: WHEELS + '#section-5-2-3',
    check: 'Set every tyre to the pressure shown in your handbook or on the door frame, then reset the system. The light should come on with the ignition and then go out. This is only tested on cars first used from 2012.' },
  track_rod_end: { rule: STEER + '#section-2-1-3',
    check: 'Notice if the car wanders, the steering feels loose or the front tyres wear on one edge. The garage has to lift the car to check it.' },
  steering_gaiter: { rule: STEER + '#section-2-1-3',
    check: 'Turn the steering fully to one side, switch off, and look behind the front wheel with a torch. The ridged rubber boot should have no splits.' },
  cv_boot: { rule: BODY + '#section-6-1-7',
    check: 'Turn the steering fully to one side, switch off, and look behind the front wheel with a torch. The rubber boot should have no splits, and there should be no grease thrown around. Clicking on tight turns means the joint may be worn.' },
  handbrake: { rule: BRAKES + '#section-1-4-1',
    check: 'Stop on a quiet hill, put the handbrake on and ease off the foot brake, ready to press it again. The car should not move. If the lever comes up a long way before it holds, ask for an adjustment.' },
  brake_performance: { rule: BRAKES + '#section-1-2-1',
    check: 'On a quiet, straight road, brake gently and see if the car pulls to one side. If it does, or the pedal feels soft, get the brakes checked before you use the car much.' },
  brake_caliper: { rule: BRAKES + '#section-1-2-1',
    check: 'Notice if the car pulls to one side, or if one wheel smells hot after a normal drive. Do not touch it to check: it can burn you.' },
  brake_pipe: { rule: BRAKES + '#section-1-1-11',
    check: 'The pipes run under the car, so the garage has to check them. You can check the brake fluid is between the two marks on its bottle. If the pedal sinks or feels soft, do not drive the car.' },
  abs_sensor: { rule: BRAKES,
    check: 'Switch on the ignition. The ABS and stability lights should come on, then go out. If one stays on, it is a fail.' },
  wipers: { rule: SEE, check: 'Wet the windscreen and run the wipers. They should clear it without missing patches. Look for splits in the rubber.' },
  washers: { rule: SEE, check: 'Fill the bottle with screenwash and try the washers. There should be enough on the screen for the wipers to clear it.' },
  headlight_unit: { rule: LIGHTS + '#section-4-1-1', check: 'Look at each headlight in daylight for cracks, water inside or heavy clouding, and check it is fixed firmly.' },
  number_plate: { rule: '0-identification-of-the-vehicle', check: 'Clean both plates. Check they are fixed on firmly and every letter is easy to read.' },
  engine_light: { rule: FUMES,
    check: 'Switch on the ignition. The engine light should come on, then go out, on some cars only once the engine starts. If it stays on, it is a fail on petrol cars from July 2003 and diesels from July 2008.' },
  emissions: { rule: FUMES,
    check: 'Sort out any engine warning light first. Then take the car for a good drive before the test so the engine is fully warm. Thick blue or black smoke from the exhaust is a fail.' },
  exhaust: { rule: BODY + '#section-6-1-2',
    check: 'Start the engine outdoors and listen for blowing or ticking under the car. Look for a pipe hanging low. If you smell fumes inside the car, stop using it until it is fixed.' },
  fuel_leak: { rule: BODY + '#section-6-1-3',
    check: 'Check the fuel cap is there and closes properly. If you smell fuel or see a drip under the car, do not start it. Call a garage or your breakdown cover.' },
  corrosion: { rule: 'appendix-a-structural-integrity-and-corrosion',
    check: 'Look along the sills under the doors and under the boot carpet with a torch. Show a garage any holes, flaking metal or bubbling paint. Rust matters most within 30 cm of where the suspension or seat belts are fixed.' },
  bodywork: { rule: BODY + '#section-6-2-1', check: 'Look for sharp or torn edges and anything loose, like a bumper. The front doors must open from inside and outside.' },
  seat_belt: { rule: OTHER + '#section-7-1-2', check: 'Pull every belt right out and look for cuts and fraying. Click it in, tug it, then check it unclips and winds back by itself.' },
  airbag_light: { rule: OTHER + '#section-7-1-6',
    check: 'Switch on the ignition. The airbag light should come on, then go out. If it stays on, it is a fail. A light that only says the passenger airbag is switched off is fine. Leave the wiring to a garage.' },
  wheel_nut: { rule: WHEELS + '#section-5-2-1',
    check: 'Look at each wheel and count the nuts or bolts. None should be missing. If one is missing or loose, do not drive the car until a garage has put it right.' },
  brake_hose: { rule: BRAKES + '#section-1-1-12',
    check: 'Turn the steering fully to one side, switch off, and look behind the front wheel with a torch. The rubber brake hose should have no deep cracks, bulges or damp patches. If you see any, do not drive the car.' },
  anti_roll_bar: { rule: WHEELS + '#section-5-3-3',
    check: 'Listen for a knock from the front when you drive slowly over speed bumps. The garage has to look underneath to be sure.' },
  horn: { rule: OTHER, check: 'Press it. It must be loud enough for other people on the road to hear.' },
};

// The ten-minute check on /mot: things anyone can check on the drive, with no tools and nothing taken apart. covers: the
// reasons in mot-stats.js each one catches. scripts/build-mot-stats.mjs counts how many tests failed on each (the `easy`
// numbers in mot-stats.json: any of them first, then one per line here). After changing covers or the order, rebuild it.
export const EASY = [
  { id: 'lights', name: 'Lights', covers: ['bulbs'], rule: LIGHTS, how: CHECKS.bulbs.check },
  { id: 'tyres', name: 'Tyres', covers: ['tyre'], rule: CHECKS.tyre.rule, how: CHECKS.tyre.check },
  { id: 'wipe', name: 'Wipers and washers', covers: ['wipers', 'washers'], rule: SEE,
    how: 'Top up the screenwash, then run the washers and wipers. The jets should reach the screen and the blades should clear it. Look for splits in the rubber.' },
  { id: 'dash', name: 'Warning lights', covers: ['engine_light', 'abs_sensor', 'airbag_light', 'tpms'], rule: OTHER,
    how: 'Switch on the ignition and watch the dashboard. The engine, ABS and airbag lights should come on, then go out. Some only go out once the engine starts. If one stays on, get it looked at before the test.' },
  { id: 'view', name: 'Windscreen and mirrors', covers: ['windscreen', 'mirror'], rule: SEE,
    how: 'Look for chips and cracks. Over 10 mm in front of the driver fails, or over 40 mm anywhere else the wipers sweep. Move phone holders and air fresheners out of your view, and check the mirrors are not broken or loose.' },
  { id: 'plate', name: 'Number plates', covers: ['number_plate'], rule: CHECKS.number_plate.rule, how: CHECKS.number_plate.check },
  { id: 'belts', name: 'Seat belts', covers: ['seat_belt'], rule: CHECKS.seat_belt.rule, how: CHECKS.seat_belt.check },
  { id: 'horn', name: 'Horn', covers: ['horn'], rule: OTHER, how: CHECKS.horn.check },
];

// Everything the page shows for one reason, or null: { what, check, prices: [{ text, cost, unit, note, sources }], noPrice, job, quote, rule, source }.
// quote: the repair to add to someone's quote. job: the do-it-yourself page, if there is one.
export function reasonInfo(key) {
  const c = CHECKS[key] || {}, items = (c.items || [key]).map(itemByKey).filter(Boolean); if (!items.length) return null;
  const prices = items.flatMap((item) => item.prices.map((p, i) => {
    const r = rangeFor(item, i), [unit, extra] = r.unit.split(', plus ');   // "fitting, plus the bulb": the bulb is not in the price
    return { text: `${items.length > 1 ? item.name + ', ' + unit : unit[0].toUpperCase() + unit.slice(1)}: ${rangeText(r)}${extra ? ', plus ' + extra : ''}`, cost: rangeText(r), unit: unit[0].toUpperCase() + unit.slice(1) + (extra ? ', plus ' + extra : ''), note: r.note, sources: r.sources };
  }));
  return { what: c.what || items[0].what, check: c.check || '', prices, noPrice: prices.length ? '' : items[0].why || 'We could not find a price we trust, so we will not guess.',
    job: items.find((i) => i.job)?.job || null, quote: items[0].key, rule: c.rule ? MANUAL + c.rule : null, source: c.source || null };
}
