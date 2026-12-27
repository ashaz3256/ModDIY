// "Is my garage quote fair?" (/quote-check, docs/QUOTE_CHECK.md). The repairs, their usual UK prices and the verdicts.
// Pure data and small helpers: no network and no DOM, so the page and test/quote-check.test.mjs share one source.
//
// Rules for this file:
// - Every price comes from a named, linked UK page (SOURCES) that was opened and read in December 2026. None are ours.
// - A repair with no trustworthy price says so and gives the reason. It never gets a guess.
// - The verdict compares a quote with the published range. It never says a garage is dishonest: cars and areas differ.
import { SOURCES as REPAIR_SOURCES, jobByKey } from './repairs.js';

export const CHECKED = 'December 2026';
export const MOT_MAX_FEE = 54.85;

export const SOURCES = {
  ...REPAIR_SOURCES,
  whatcar_tyres: { name: 'What Car?: tyre prices (Feb 2026)', url: 'https://www.whatcar.com/advice/owning/tyre-prices-how-much-should-i-pay-for-tyres/n28647' },
  kwikfit_puncture: { name: 'Kwik Fit: puncture repair', url: 'https://www.kwik-fit.com/tyres/information/tyre-repair' },
  protyre_puncture: { name: 'Protyre: puncture repair', url: 'https://www.protyre.co.uk/tyres/puncture-repair' },
  aa_alignment: { name: 'AA: wheel balancing and alignment (Dec 2026)', url: 'https://www.theaa.com/car-care/advice/repairs/wheel-balancing-and-alignment-explained' },
  cm_springs: { name: 'ClickMechanic: coil spring replacement', url: 'https://www.clickmechanic.com/jobs/coil-spring-replacement' },
  bumper_suspension: { name: 'Bumper: suspension repair costs (July 2025)', url: 'https://www.bumper.co/blog/suspension-repair-cost-uk' },
  cm_shocks: { name: 'ClickMechanic: shock absorber replacement', url: 'https://www.clickmechanic.com/jobs/shock-absorber-replacement' },
  tag_shocks: { name: 'TrustAGarage: shock absorbers (April 2025)', url: 'https://www.trustagarage.com/help-advice/shock-absorber-basics' },
  cm_arm: { name: 'ClickMechanic: suspension lower arm replacement', url: 'https://www.clickmechanic.com/jobs/suspension-lower-arm-replacement' },
  cm_balljoint: { name: 'ClickMechanic: ball joint replacement', url: 'https://www.clickmechanic.com/jobs/ball-joint-replacement' },
  bumper_trackrod: { name: 'Bumper: track rod end costs (Oct 2026)', url: 'https://www.bumper.co/blog/track-rod-end-repair-cost' },
  rac_droplink: { name: 'RAC: anti-roll bar links (Oct 2026)', url: 'https://www.rac.co.uk/drive/advice/car-maintenance/anti-roll-bar-link-maintenance-and-replacement/' },
  cm_suspension: { name: 'ClickMechanic: car suspension repair', url: 'https://www.clickmechanic.com/jobs/car-suspension' },
  cm_bearing: { name: 'ClickMechanic: wheel bearing replacement', url: 'https://www.clickmechanic.com/jobs/wheel-bearing-replacement' },
  fmc_exhaust: { name: 'FixMyCar: exhaust replacement costs (Dec 2026)', url: 'https://www.whocanfixmycar.com/advice/how-much-does-it-cost-to-replace-an-exhaust-uk' },
  bumper_exhaust: { name: 'Bumper: full exhaust replacement', url: 'https://www.bumper.co/blog/exhaust-replacement-cost' },
  fmc_cat: { name: 'FixMyCar: catalytic converter costs (Aug 2025)', url: 'https://www.whocanfixmycar.com/advice/catalytic-converter-replacement-cost' },
  bumper_dpf: { name: 'Bumper: DPF replacement (July 2026)', url: 'https://www.bumper.co/blog/dpf-replacement-cost' },
  fmc_diag: { name: 'FixMyCar: diagnostic test costs (Aug 2025)', url: 'https://www.whocanfixmycar.com/advice/how-much-is-a-car-diagnostic-test' },
  bumper_diag: { name: 'Bumper: car diagnostic costs (July 2026)', url: 'https://www.bumper.co/blog/car-diagnostic-cost' },
  fmc_caliper: { name: 'FixMyCar: brake caliper repairs', url: 'https://www.whocanfixmycar.com/brake-repairs/brake-calipers' },
  bumper_caliper: { name: 'Bumper: brake caliper costs by make (July 2026)', url: 'https://www.bumper.co/blog/brake-calliper-replacement-cost' },
  fmc_handbrake: { name: 'FixMyCar: handbrake repairs', url: 'https://www.whocanfixmycar.com/brake-repairs/handbrake' },
  bumper_handbrake: { name: 'Bumper: handbrake cable costs', url: 'https://www.bumper.co/blog/handbrake-cable-replacement-cost' },
  bumper_pipe: { name: 'Bumper: brake pipe replacement costs', url: 'https://www.bumper.co/blog/brake-hose-replacement-cost-uk' },
  sinspeed_abs: { name: 'Sinspeed: ABS sensor replacement (Sept 2026)', url: 'https://www.sinspeed.co.uk/blog/abs-sensor-replacement-cost/' },
  bumper_cv: { name: 'Bumper: CV joint and boot costs', url: 'https://www.bumper.co/blog/cv-joint-repair-cost' },
  bumper_chip: { name: 'Bumper: windscreen chip repair', url: 'https://www.bumper.co/blog/windscreen-chip-repair-cost-guide' },
  rac_windscreen: { name: 'RAC: windscreen replacement costs', url: 'https://www.rac.co.uk/drive/advice/car-maintenance/windscreen-replacement-cost/' },
  fmc_welding: { name: 'FixMyCar: car welding', url: 'https://www.whocanfixmycar.com/welding' },
  halfords_plates: { name: 'Halfords: number plates', url: 'https://www.halfords.com/motoring/services/replacement-number-plates-made-at-halfords.html' },
  halfords_bulbs: { name: 'Halfords: car bulbs and fitting', url: 'https://www.halfords.com/motoring/bulbs/' },
  gov_fee: { name: 'GOV.UK: MOT costs', url: 'https://www.gov.uk/getting-an-mot/mot-test-fees' },
};
export const RULES = {
  result: { name: 'GOV.UK: MOT test result', url: 'https://www.gov.uk/getting-an-mot/after-the-test' },
  retest: { name: 'GOV.UK: retest after a repair', url: 'https://www.gov.uk/getting-an-mot/retests' },
  reminder: { name: 'GOV.UK: get MOT reminders', url: 'https://www.gov.uk/mot-reminder' },
};

// How the MOT marked it. The advice follows GOV.UK's pages above.
export const MARK_INFO = {
  dangerous: { label: 'Dangerous', tone: 'stop', advice: 'Do not drive the car until this is fixed. Driving a car that failed on a dangerous problem can mean a fine of up to £2,500, a ban and 3 points.' },
  major: { label: 'Failed (major)', tone: 'stop', advice: 'This has to be fixed before the car can pass. If your current MOT has run out, you can only drive it to a repair or a booked MOT test, and only if it is safe to drive.' },
  minor: { label: 'Minor', tone: 'care', advice: 'Not a fail. Get it fixed soon, before it turns into one. You have time to compare prices.' },
  advisory: { label: 'Advisory', tone: 'ok', advice: 'Not a fail. Keep an eye on it. You do not have to fix it today to keep your MOT.' },
};

const g = (key) => { const j = jobByKey(key); return { ...j.garage, note: /^Per axle/.test(j.garageNote || '') ? '' : j.garageNote || '' }; };
// prices: the first is the default. unit is what the figure covers; when a repair has several, the page lets people pick.
// each: true means the figure is for one, so it is multiplied when the quote says "2 tyres".
const I = (key, name, what, ask, prices, more = {}) => ({ key, name, what, ask, prices: prices || [], ...more });

export const ITEMS = [
  // tyres and wheels
  I('tyre', 'New tyre', 'Tyres must have at least 1.6 mm of tread and no deep cuts or bulges. Worn ones take longer to stop, most of all in the wet.',
    ['What brand and size is it, and is that a budget, mid-range or premium tyre?', 'Does the price include fitting, balancing, a new valve and getting rid of the old one?'],
    [{ unit: 'per tyre, fitted', low: 58, high: 191, each: true, sources: ['whatcar_tyres'], note: 'From budget to premium, for one common size. Bigger wheels cost more.' }], { short: 'Tyres', common: true }),
  I('tyre_repair', 'Puncture repair', 'A hole in the middle of the tread can often be plugged. Damage near the edge usually cannot, and then you need a new tyre.',
    ['Where is the damage, and can it be repaired instead of replaced?'], [{ unit: 'per tyre', low: 30, high: 40, each: true, sources: ['kwikfit_puncture', 'protyre_puncture'] }]),
  I('wheel_alignment', 'Wheel alignment (tracking)', 'Sets the wheels pointing straight. Wrong alignment wears tyres unevenly and can pull the car to one side. Often needed after steering or suspension work.',
    ['Is this two-wheel or four-wheel alignment?', 'Can I have the before and after printout?'],
    [{ unit: 'front wheels', low: 30, high: 60, sources: ['aa_alignment'] }, { unit: 'all four wheels', low: 50, high: 100, sources: ['aa_alignment'] }]),
  I('tpms', 'Tyre pressure sensor', 'The warning light says a tyre is low or a sensor has stopped working. Check and reset the pressures first: that alone may turn it off.',
    ['Have you checked the pressures and reset the system first?', 'Which wheel has the faulty sensor?'], null),
  I('wheel_nut', 'Wheel nut or bolt missing', 'A missing or loose wheel nut means the wheel is not held on properly. It is usually a cheap part, but do not put it off.',
    ['Is it only the nut, or is the stud or thread damaged too?'], null),
  I('wheel_bearing', 'Wheel bearing', 'Lets the wheel spin smoothly. A worn one hums or rumbles, louder as you speed up.',
    ['Which wheel is it?', 'Is it just the bearing, or the whole hub?'], [{ unit: 'one wheel', low: 175, high: 400, avg: 295, each: true, sources: ['cm_bearing'] }]),

  // brakes
  I('front_pads', 'Front brake pads', 'The part that grips the disc to slow you down. They wear out on every car.',
    ['How many millimetres are left?', 'Are the discs still good, and what thickness are they?'], [{ unit: 'both front wheels', ...g('front_pads') }], { job: 'front_pads', short: 'Brake pads', common: true }),
  I('rear_pads', 'Rear brake pads', 'The part that grips the disc to slow you down. Rear pads usually last longer than front ones.',
    ['How many millimetres are left?', 'Are the discs still good, and what thickness are they?'], [{ unit: 'both rear wheels', ...g('rear_pads') }], { job: 'rear_pads' }),
  I('front_pads_discs', 'Front brake discs and pads', 'The discs are the metal plates the pads squeeze. When they are worn too thin or badly scored, both get changed together.',
    ['What thickness are the discs, and what is the minimum for my car?', 'Can you show me the wear?', 'What brand are the parts?'], [{ unit: 'both front wheels', ...g('front_pads_discs') }], { job: 'front_pads_discs', short: 'Discs and pads', common: true }),
  I('rear_pads_discs', 'Rear brake discs and pads', 'The discs are the metal plates the pads squeeze. When they are worn too thin or badly scored, both get changed together.',
    ['What thickness are the discs, and what is the minimum for my car?', 'Can you show me the wear?'], [{ unit: 'both rear wheels', low: 200, high: 500, sources: ['rac_brakes'] }]),
  I('brake_caliper', 'Brake caliper', 'The clamp that pushes the pads onto the disc. If it sticks, that brake drags, gets hot and wears out quickly.',
    ['Is it one caliper or both?', 'Could it be freed up and cleaned instead of replaced?'], [{ unit: 'one caliper', low: 150, high: 294, each: true, sources: ['fmc_caliper', 'bumper_caliper'] }]),
  I('brake_pipe', 'Brake pipe', 'A metal pipe that carries brake fluid. They rust, and a burst one can mean losing your brakes.',
    ['Which pipe is it, and how long is the section you are replacing?', 'Is it surface rust, or badly corroded?'], [{ unit: 'the repair', low: 75, high: 180, sources: ['bumper_pipe'], note: 'Long pipes that run the length of the car take more labour.' }]),
  I('brake_hose', 'Brake hose', 'The rubber hose that takes brake fluid to a wheel. They crack and swell with age.',
    ['Which hose is it?', 'Does the price include bleeding the brakes?'], [{ unit: 'the repair', low: 75, high: 180, sources: ['bumper_pipe'] }]),
  I('handbrake', 'Handbrake', 'The MOT measures how hard it holds. Sometimes it only needs adjusting, not a new cable.',
    ['Have you tried adjusting it first, and what does that cost?', 'Is it the cable, the shoes or the caliper?'], [{ unit: 'new cable', low: 75, high: 340, sources: ['fmc_handbrake', 'bumper_handbrake'], note: 'An adjustment on its own should cost less.' }]),
  I('brake_performance', 'Weak or uneven brakes', 'This is a test result, not a part. The cause could be pads, discs, a sticking caliper or fluid.',
    ['What is causing it?', 'Can I see the brake test printout?'], null, { why: 'The price depends on what is causing it, so ask for that first.' }),
  I('brake_fluid', 'Brake fluid', 'Fluid soaks up water over time, which makes the pedal softer. Most cars need it changed every two years.',
    ['When was it last changed?'], [{ unit: 'the job', ...g('brake_fluid') }], { job: 'brake_fluid' }),
  I('abs_sensor', 'ABS or stability light', 'Often a dirty or broken wheel sensor. The normal brakes still work, but the anti-skid part may not.',
    ['What fault code did you find?', 'Does the price include the diagnosis?'], [{ unit: 'one sensor, fitted', low: 65, high: 180, each: true, sources: ['sinspeed_abs'], note: 'The same guide says £130 to £350 once diagnosis or a seized sensor is added.' }]),

  // suspension and steering
  I('coil_spring', 'Coil spring', 'Holds the car up over each wheel. They snap from rust and potholes, and a broken end can cut the tyre.',
    ['Are you replacing one or both on that axle?', 'Which corner is broken, and can I see it?'],
    [{ unit: 'one spring', low: 100, high: 250, sources: ['bumper_suspension'] }, { unit: 'front pair', low: 240, high: 485, avg: 355, sources: ['cm_springs'] }, { unit: 'rear pair', low: 185, high: 325, avg: 260, sources: ['cm_springs'] }], { short: 'Broken spring', common: true }),
  I('shock_absorber', 'Shock absorber', 'Stops the car bouncing after a bump. A leaking one makes the car less steady and lengthens braking.',
    ['Is it one or both on that axle?', 'Is it a light mist of oil or a proper leak?'],
    [{ unit: 'one', low: 80, high: 150, sources: ['tag_shocks'] }, { unit: 'pair', low: 200, high: 500, sources: ['cm_shocks'] }]),
  I('suspension_arm', 'Suspension arm or bushes', 'The arm links the wheel to the car, and the bushes are its rubber joints. Worn ones knock over bumps and make the steering vague.',
    ['Is it the bushes or the whole arm?', 'Does the price include wheel alignment afterwards?'], [{ unit: 'one arm', low: 145, high: 345, avg: 220, each: true, sources: ['cm_arm'] }], { short: 'Suspension arm', common: true }),
  I('ball_joint', 'Suspension ball joint', 'A pivot that lets the wheel move and steer. If one gives way, you can lose control of that wheel.',
    ['Can the joint be changed on its own, or does the whole arm need replacing?', 'Is the joint worn, or only its rubber cover split?'], [{ unit: 'one joint', low: 110, high: 215, avg: 150, each: true, sources: ['cm_balljoint'] }]),
  I('drop_link', 'Drop link (anti-roll bar link)', 'A short rod that helps keep the car level in corners. Worn ones rattle over bumps.',
    ['Is it one side or both?'], [{ unit: 'one side', low: 50, high: 200, each: true, sources: ['cm_suspension', 'rac_droplink'] }]),
  I('anti_roll_bar', 'Anti-roll bar', 'A bar that keeps the car level in corners. Often it is only the rubber bushes that need changing.',
    ['Is it the bar itself, or just the bushes?'], null),
  I('strut_mount', 'Top mount', 'The rubber and bearing at the top of the suspension. Worn ones knock or creak when you steer.',
    ['Is the shock absorber coming out anyway, so labour is only charged once?'], null),
  I('track_rod_end', 'Track rod end', 'A joint that connects the steering to the wheel. Play in it makes the steering loose.',
    ['Is it one side or both?', 'Is wheel alignment included? The car needs it after this job.'], [{ unit: 'one side', low: 70, high: 160, each: true, sources: ['bumper_trackrod'], note: 'Alignment afterwards may be charged on top.' }]),
  I('steering_gaiter', 'Steering rack gaiter', 'A rubber boot that keeps dirt out of the steering. Cheap to change early, expensive if the steering rack behind it wears out.',
    ['Is it only the rubber gaiter, or is the steering rack worn too?'], null),
  I('cv_boot', 'Driveshaft (CV) boot', 'A rubber cover that keeps grease in the joint that drives the wheel. If it splits, dirt ruins the joint.',
    ['Is it only the boot, or is the joint clicking as well?'], [{ unit: 'the boot', low: 50, high: 140, each: true, sources: ['bumper_cv'], note: 'A worn joint or a whole driveshaft costs more.' }]),

  // engine, exhaust, emissions
  I('exhaust', 'Exhaust', 'Usually one section has rusted through or a rubber hanger has broken. You rarely need the whole system.',
    ['Which section is it, and can it be welded or clamped?'], [{ unit: 'part of the exhaust', low: 100, high: 500, avg: 194, sources: ['fmc_exhaust'] }, { unit: 'whole system', low: 600, high: 1200, sources: ['bumper_exhaust'] }], { short: 'Exhaust', common: true }),
  I('catalytic_converter', 'Catalytic converter', 'Cleans the exhaust gases. It is expensive, so make sure it is the cause before you pay.',
    ['What tests show it is the cat, and not a sensor or an exhaust leak?', 'Is the part approved for my car?'], [{ unit: 'replacement', low: 200, high: 900, avg: 509, sources: ['fmc_cat'] }]),
  I('dpf', 'Diesel particulate filter (DPF)', 'Traps soot from diesel engines. Short trips clog it, and a clean often sorts it.',
    ['Have you tried cleaning it first?', 'What made it block?'], [{ unit: 'a clean', low: 100, high: 250, sources: ['fmc_exhaust', 'bumper_dpf'], note: 'Replacement costs far more and guides disagree (£300 to £3,500), so get two written quotes.' }]),
  I('lambda_sensor', 'Oxygen (lambda) sensor', 'Tells the engine how much fuel to use. A faulty one can fail emissions and waste fuel.',
    ['What fault code did you find?', 'Which sensor is it: before or after the cat?'], [{ unit: 'one sensor', low: 100, high: 250, avg: 196, each: true, sources: ['fmc_exhaust'] }]),
  I('engine_light', 'Engine warning light', 'The light has dozens of possible causes, from a cheap sensor to something serious. Pay to find the fault before you pay to fix it.',
    ['What fault codes did you find? Please write them down for me.', 'Is the check taken off the bill if you do the repair?'], [{ unit: 'the diagnostic check only', low: 57, high: 120, sources: ['fmc_diag', 'bumper_diag'] }], { short: 'Engine light', common: true }),
  I('emissions', 'Emissions', 'The exhaust gases were over the limit. It could be a sensor, an air leak, old oil or the cat.',
    ['What were the readings, and can I have the printout?', 'What is the cheapest likely cause to check first?'], [{ unit: 'the diagnostic check only', low: 57, high: 120, sources: ['fmc_diag', 'bumper_diag'], note: 'The fix is extra and depends on the cause.' }]),
  I('oil_leak', 'Oil or fluid leak', 'Could be a cheap seal or a big job. The place it is leaking from decides the price.',
    ['Where exactly is it leaking from?', 'How bad is it: a stain, or dripping?'], null, { why: 'The price depends on where it leaks from.' }),
  I('fuel_leak', 'Fuel system', 'It may be as simple as a fuel cap that does not seal. A real fuel leak is a fire risk, so do not drive it.',
    ['Is it the cap, a pipe or the tank?'], null),

  // lights and electrics
  I('bulb', 'Bulb (brake, side, indicator, fog)', 'The most common MOT failure of all, and often one you can fix yourself in minutes.',
    ['Is it only the bulb, or is there a wiring fault?'], [{ unit: 'fitting, plus the bulb', from: 11, each: true, sources: ['halfords_bulbs'] }], { short: 'A light is out', common: true }),
  I('number_plate_lamp', 'Number plate light', 'A small bulb over the rear plate. Usually cheap and quick to change.',
    ['Is it only the bulb, or is the holder corroded?'], [{ unit: 'fitting, plus the bulb', from: 11, sources: ['halfords_bulbs'] }]),
  I('headlight_bulb', 'Headlight bulb', 'On many cars it is a cheap bulb. Cars with xenon or LED headlights cost much more.',
    ['Is it the bulb or the whole unit?', 'Will you check the aim afterwards?'], [{ unit: 'one bulb, fitted', low: 15, high: 100, each: true, sources: ['bumper_bulb'] }], { job: 'headlight_bulb' }),
  I('headlight_aim', 'Headlight aim', 'The beam points too high or too low. This is usually an adjustment, not a new part.',
    ['Is this just an adjustment, and what do you charge for it?'], null, { why: 'We could not find a trustworthy price for this. If you are quoted for new parts, ask why adjusting it will not work.' }),
  I('headlight_unit', 'Headlight lens or unit', 'A cloudy lens can often be polished clear. A cracked or loose unit may need replacing.',
    ['Can the lens be polished instead of replaced?', 'Would a used or non-original unit be suitable?'], null),
  I('airbag_light', 'Airbag warning light', 'The light means the airbags may not work in a crash. A loose plug under a seat is one possible cause.',
    ['What fault code did you find?', 'Have you checked the connectors under the seats?'], [{ unit: 'the diagnostic check only', low: 57, high: 120, sources: ['fmc_diag', 'bumper_diag'], note: 'The fix is extra and depends on the cause.' }]),
  I('horn', 'Horn', 'Could be the horn itself, a fuse or a switch. Check the fuse first.', ['Have you checked the fuse and the wiring?'], null),
  I('battery', 'Battery', 'Most last around five years. The MOT only checks that it is secure and not leaking.', ['Can you show me the battery test result?', 'Is it the right type for stop-start, if my car has it?'], [{ unit: 'supplied and fitted', ...g('battery') }], { job: 'battery' }),

  // glass and body
  I('wipers', 'Wiper blades', 'Split or smearing blades fail the MOT. On most cars you can clip new ones on yourself.', ['Can I bring my own blades?'], null, { job: 'wiper_blades', why: 'Buy a pair from a car parts shop and fit them yourself, or ask the shop to.', short: 'Wipers', common: true }),
  I('washers', 'Screen washers', 'Check the bottle first. An empty washer bottle is a common reason for this fail.', ['Is it empty, blocked, or has the pump failed?'], null, { why: 'Fill the bottle with screenwash and try it before you pay anyone.' }),
  I('windscreen', 'Windscreen', 'A small chip can be filled. A long crack, or damage in front of the driver, usually means a new screen.', ['Can it be repaired instead of replaced?', 'Do the cameras behind the screen need recalibrating, and is that included?'],
    [{ unit: 'chip repair', low: 40, high: 70, sources: ['bumper_chip'] }, { unit: 'new windscreen', low: 150, high: 500, avg: 344, sources: ['rac_windscreen'], note: 'Check your insurance first. Many policies cover glass for a smaller excess.' }]),
  I('corrosion', 'Rust and welding', 'Rust near the parts that hold the car together has to be cut out and welded. On an old car, ask for the full price before work starts.',
    ['Can I see it on the ramp?', 'What is the most it could cost if you find more?'], [{ unit: 'welding, on average', avg: 313, sources: ['fmc_welding'], note: 'It varies a lot with the size of the hole, so get it in writing.' }], { short: 'Rust', common: true }),
  I('number_plate', 'Number plate', 'Must be readable, secure and in the legal font. Take your V5C and ID to buy one.', ['Is it damaged, or the wrong style?'], [{ unit: 'per plate, plus fitting', from: 18, each: true, sources: ['halfords_plates'] }]),
  I('mirror', 'Mirror', 'Only some mirrors are required. Broken glass can often be changed without a new mirror.', ['Can you replace just the glass?'], null),
  I('seat_belt', 'Seat belt', 'Frayed webbing or a buckle that does not lock means a new belt.', ['Is it the belt, the buckle or the mounting?'], null),
  I('bodywork', 'Bodywork', 'This only fails if it has sharp edges, is loose or a door will not open. A tidy temporary fix is sometimes enough to pass.', ['What is the least that would make it pass?'], null),

  // servicing and bigger jobs
  I('service', 'Service', 'An oil and filter change keeps the engine healthy. A full service adds more filters and checks.', ['Which service is it, and what is on the checklist?', 'What grade of oil will you use?'], [{ unit: 'the service', ...g('service') }], { job: 'service', short: 'Service', common: true }),
  I('cambelt', 'Cambelt', 'Times the engine. If it snaps, the engine can be wrecked, so it is changed by age or miles.', ['When is it due for my exact engine?', 'Is the water pump included?'], [{ unit: 'the job', ...g('cambelt') }], { job: 'cambelt' }),
  I('clutch', 'Clutch', 'Connects the engine to the gearbox. When it slips, the revs rise but the car does not speed up.', ['Is the flywheel worn too, and does the price include it?'], [{ unit: 'the job', ...g('clutch') }], { job: 'clutch' }),
  I('spark_plugs', 'Spark plugs', 'Light the fuel in petrol engines. They are changed by miles.', ['When were they last changed?'], [{ unit: 'the set', ...g('spark_plugs') }], { job: 'spark_plugs' }),
  I('air_filter', 'Air filter', 'Stops dirt getting into the engine. On most cars you can change it yourself in 15 minutes.', ['Can I see the old one?'], null, { job: 'air_filter', why: 'Usually part of a full service. Look up the part price before paying for it on its own.' }),
  I('cabin_filter', 'Pollen filter', 'Cleans the air inside the car. It is not an MOT item, and on most cars you can change it yourself.', ['Can I see the old one?'], null, { job: 'cabin_filter', why: 'Usually part of a full service. Look up the part price before paying for it on its own.' }),
  I('mot_test', 'MOT test', 'The most a garage can charge for a car is set by law, and there is no VAT on it. Many charge less.', ['Is a retest free if you do the repairs here?'], [{ unit: 'the legal maximum for a car', high: MOT_MAX_FEE, sources: ['gov_fee'] }]),
];
// prices taken from repairs.js name one source; here every price has a list
for (const item of ITEMS) for (const p of item.prices) if (!p.sources) { p.sources = [p.source]; delete p.source; }

export const itemByKey = (key) => ITEMS.find((i) => i.key === key) || null;
export const COMMON = ITEMS.filter((i) => i.common);

// Which of a repair's prices a line is about, from what it says: "pair of front springs" -> the front pair.
export function priceIndex(item, { qty = null, axle = null, raw = '' } = {}) {
  const find = (re) => item.prices.findIndex((p) => re.test(p.unit));
  let i = -1;
  if (item.key === 'coil_spring' && qty >= 2) i = find(axle === 'rear' ? /rear pair/ : /front pair/);
  if (item.key === 'shock_absorber' && qty >= 2) i = find(/pair/);
  if (item.key === 'wheel_alignment' && (qty === 4 || /four|4|all/i.test(raw))) i = find(/four/);
  if (item.key === 'exhaust' && /full|whole|complete|system/i.test(raw) && !/system (?:insecure|has)/i.test(raw)) i = find(/whole/);
  if (item.key === 'windscreen' && /replac|new|crack/i.test(raw)) i = find(/new/);
  return Math.max(0, i);
}

// { low, high, avg, from } for this many, or null when we have no price
export function rangeFor(item, index = 0, qty = 1) {
  const p = item?.prices[index]; if (!p) return null;
  const n = p.each ? Math.max(1, Math.min(4, Number(qty) || 1)) : 1, x = (v) => (v == null ? null : Math.round(v * n * 100) / 100);
  return { low: x(p.low), high: x(p.high), avg: x(p.avg), from: x(p.from), n, unit: p.unit, note: p.note || '', sources: p.sources, each: !!p.each };
}

export const gbp = (v) => '£' + Number(v).toLocaleString('en-GB', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
export function rangeText(r) {
  if (!r) return '';
  if (r.low != null && r.high != null) return `${gbp(r.low)} to ${gbp(r.high)}`;
  if (r.high != null) return `up to ${gbp(r.high)}`;
  if (r.avg != null) return `about ${gbp(r.avg)}`;
  return r.from != null ? `from ${gbp(r.from)}` : '';
}

// Where a quoted price sits. tone: ok | care | none.
export function verdict(item, range, price) {
  if (!range) return { code: 'unknown', tone: 'none', title: 'No usual price for this one', text: item?.why || 'We could not find a trustworthy published price, so we will not guess. Ask for the parts and labour split.' };
  if (!(price > 0)) return { code: 'noprice', tone: 'none', title: `Usually ${rangeText(range)}`, text: 'Add the price you were quoted to compare it.' };
  if (item.key === 'mot_test') return price > range.high
    ? { code: 'above', tone: 'care', title: 'More than the legal maximum', text: `A garage cannot charge more than ${gbp(range.high)} to MOT a car. Check whether something else is included.` }
    : { code: 'within', tone: 'ok', title: 'Within the legal maximum', text: `The most a garage can charge for a car is ${gbp(range.high)}.` };
  if (range.high == null) return { code: 'compare', tone: 'none', title: `Guide price: ${rangeText(range)}`, text: 'We only have a rough figure for this, not a full range, so treat it as a starting point.' };
  if (price > range.high) return { code: 'above', tone: 'care', title: `${gbp(Math.round(price - range.high))} above the usual range`, text: 'There can be a good reason, such as a bigger car, original parts or a main dealer. Ask what makes it cost more, and get a second quote.' };
  if (price < range.low) return { code: 'below', tone: 'ok', title: 'Below the usual range', text: 'That could be a good deal. Check it includes parts, labour and VAT.' };
  return { code: 'within', tone: 'ok', title: 'Within the usual range', text: '' };
}

// Totals over the lines that have both a quote and a low-to-high range, so like is compared with like.
export function totals(lines) {
  const both = lines.filter((l) => l.price > 0 && l.range?.low != null && l.range?.high != null);
  const sum = (f) => Math.round(both.reduce((n, l) => n + f(l), 0) * 100) / 100;
  return { count: both.length, quoted: sum((l) => l.price), low: sum((l) => l.range.low), high: sum((l) => l.range.high) };
}

export const ALWAYS_ASK = ['Can you show me the worn or broken part?', 'Can I have the price in writing, split into parts, labour and VAT?', 'What has to be done now, and what can wait?', 'Please call me before doing any extra work.'];

// The message to send the garage, for the lines on the page
export function garageMessage(lines, car = '') {
  const known = lines.map((l) => itemByKey(l.key)).filter(Boolean), seen = new Set();
  const parts = known.filter((i) => !seen.has(i.key) && seen.add(i.key)).map((i) => `${i.name}\n${i.ask.map((q) => '- ' + q).join('\n')}`);
  return [`Hi, before I go ahead${car ? ` with the work on my ${car}` : ''}, could you help with a few questions?`, ...parts, `For everything\n${ALWAYS_ASK.map((q) => '- ' + q).join('\n')}`, 'Thanks'].join('\n\n');
}

// Days until the MOT runs out (0 = today, negative = already out). Dates are plain UK calendar dates.
export function daysLeft(expiry, today = new Date()) {
  const [y, m, d] = String(expiry).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
}
// First day a new MOT keeps the same renewal date: a month minus a day before it runs out (GOV.UK).
export function renewFrom(expiry) {
  const [y, m, d] = expiry.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();          // days in the month before
  const t = new Date(Date.UTC(y, m - 2, Math.min(d, last) + 1));
  return t.toISOString().slice(0, 10);
}
// A calendar file with one all-day reminder on that day. No email address and no account needed.
export function reminderIcs(expiry, car = 'my car', stamp = new Date()) {
  const day = (iso) => iso.replace(/-/g, ''), from = renewFrom(expiry), next = new Date(Date.parse(from) + 86400000).toISOString().slice(0, 10);
  const safe = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\s+/g, ' ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ModDIY//MOT reminder//EN', 'BEGIN:VEVENT', `UID:mot-${day(expiry)}-${stamp.getTime()}@moddiy`,
    `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d{3}/g, '')}`, `DTSTART;VALUE=DATE:${day(from)}`, `DTEND;VALUE=DATE:${day(next)}`,
    `SUMMARY:${safe(`Book the MOT for ${car}`)}`, `DESCRIPTION:${safe(`It runs out on ${expiry.split('-').reverse().join('/')}. From today you can renew it and keep the same date.`)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:MOT due', 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
