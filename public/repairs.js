// Repairs: "see the fix on your car, then decide DIY or garage" (/repairs, docs/REPAIRS.md).
// Pure data plus two small helpers, so the page and the tests share one source. No network, no paid calls.
//
// Rules for this file:
// - Every garage price comes from a named, linked UK price guide (SOURCES) with the month we read it. No made-up numbers.
// - Parts prices are only given where a guide gives them; otherwise the page sends people to the live parts finder.
// - Difficulty, time and tools are general guidance for a typical small or medium front-engined car. Cars differ.

export const CHECKED = 'December 2026';

export const SOURCES = {
  rac_brakes: { name: 'RAC: brake pads and discs replacement (2026 prices)', url: 'https://www.rac.co.uk/car-care/car-repairs/brake-pads-and-discs-repair' },
  cm_spark: { name: 'ClickMechanic: spark plug change', url: 'https://www.clickmechanic.com/jobs/spark-plug-change' },
  cm_clutch: { name: 'ClickMechanic: clutch replacement cost guide', url: 'https://www.clickmechanic.com/price-estimates/clutch-replacement' },
  cm_cambelt: { name: 'ClickMechanic: cambelt change', url: 'https://www.clickmechanic.com/jobs/cambelt-change' },
  cm_service: { name: 'ClickMechanic: car service prices', url: 'https://www.clickmechanic.com/price-estimates/full-service' },
  fmc_brakes: { name: 'FixMyCar: how much do brake repairs cost (July 2025)', url: 'https://www.whocanfixmycar.com/advice/how-much-do-brake-repairs-cost' },
  bumper_battery: { name: 'Bumper: car battery replacement cost UK (May 2026)', url: 'https://www.bumper.co/blog/car-battery-replacement-cost-uk' },
  bumper_bulb: { name: 'Bumper: headlight bulb replacement cost (Oct 2026)', url: 'https://www.bumper.co/blog/headlight-bulb-replacement-cost' },
  halfords_wipers: { name: 'Halfords: wiper blade fitting service', url: 'https://www.halfords.com/motoring/services-advice/car-wiper-blade-fitting.html' },
  rac_bulb: { name: 'RAC: how to change a car headlight bulb', url: 'https://www.rac.co.uk/drive/advice/car-maintenance/how-to-change-a-car-headlight-bulb' },
};

// easy: most people can do it first time with a video. medium: basic tools and some care. hard: proper tools, a safe
// place to lift the car, and experience. garage: needs a lift, special tools or gets dangerous or costly if done wrong.
export const LEVELS = {
  easy: { label: 'Easy', note: 'Most first-timers can do this with a video and basic care.' },
  medium: { label: 'Medium', note: 'Needs basic tools and patience. Fine for a careful beginner.' },
  hard: { label: 'Hard', note: 'Needs proper tools, a safe way to lift the car, and some experience.' },
  garage: { label: 'Garage job', note: 'Needs a lift or special tools, and mistakes are dangerous or expensive.' },
};

// Where the part sits, drawn on the 3D car. Coordinates are in public/car.js's drawing space for a 4.2 m car:
// x from the rear (0) to the nose (4.2), y up from the ground, z across the car (the body is about ±0.89 wide).
// inside: the part is under the body (bonnet, dashboard), so the body is drawn see-through to show it.
// shape: what stands in for the part: box, disc, cylinder, bar, belt, engine, lamp.
export const SPOTS = {
  frontWheel: { label: 'Front wheel, behind the wheel', x: 3.32, y: 0.315, z: 0.8, inside: false, shape: 'disc' },
  rearWheel: { label: 'Rear wheel, behind the wheel', x: 0.74, y: 0.315, z: 0.8, inside: false, shape: 'disc' },
  battery: { label: 'Under the bonnet, to one side', x: 3.62, y: 0.72, z: 0.42, inside: true, shape: 'box' },
  engineTop: { label: 'Top of the engine, under the bonnet', x: 3.6, y: 0.78, z: 0, inside: true, shape: 'engine' },
  engineSide: { label: 'End of the engine, behind a cover', x: 3.58, y: 0.62, z: -0.42, inside: true, shape: 'belt' },
  clutch: { label: 'Between the engine and gearbox, low down', x: 3.32, y: 0.45, z: 0.25, inside: true, shape: 'disc' },
  fluid: { label: 'Under the bonnet, near the windscreen', x: 3.18, y: 0.82, z: 0.5, inside: true, shape: 'cylinder' },
  airbox: { label: 'Under the bonnet, in a plastic box', x: 3.72, y: 0.76, z: -0.45, inside: true, shape: 'box' },
  cabin: { label: 'Behind the glovebox, passenger side', x: 2.78, y: 0.72, z: -0.35, inside: true, shape: 'box' },
  screen: { label: 'Bottom of the windscreen', x: 3.02, y: 0.98, z: 0, inside: false, shape: 'bar' },
  headlight: { label: 'Back of the headlight, under the bonnet', x: 4.02, y: 0.72, z: 0.62, inside: true, shape: 'lamp' },
};

// garage: { low, high, avg?, from?, source } in pounds, for the whole job at a garage or mobile mechanic, typical car.
// parts: { low?, high?, from?, source } only where a guide gives the parts price; otherwise null and the page links
// to the live parts finder. finder: what to search the parts finder for.
export const JOBS = [
  {
    key: 'wiper_blades', name: 'Wiper blades', group: 'Easy wins', level: 'easy', time: '10 minutes', spot: 'screen',
    signs: 'Smearing, streaks or juddering across the glass, or split rubber.',
    tools: ['None, just the new blades in the right sizes'],
    steps: ['Lift the arm off the glass (put a towel under it in case it snaps back).', 'Press the clip and slide the old blade off.', 'Click the new blade on until it locks, then lower the arm.'],
    mot: 'Wipers that do not clear the screen are an MOT fail.',
    garage: null, garageNote: 'Parts shops such as Halfords offer to fit blades when you buy them.', garageSource: 'halfords_wipers',
    parts: null, finder: 'wiper blades',
  },
  {
    key: 'headlight_bulb', name: 'Headlight bulb', group: 'Easy wins', level: 'easy', time: '15 to 45 minutes', spot: 'headlight',
    signs: 'One headlight out or dim, or a dashboard bulb warning.',
    tools: ['The right bulb for your car (check the handbook)', 'Gloves (skin oil shortens halogen bulb life)', 'Sometimes a screwdriver'],
    steps: ['Open the bonnet and find the back of the headlight.', 'Take off the rubber cover, unclip the connector and release the bulb clip.', 'Fit the new bulb without touching the glass, refit, and test the lights.'],
    mot: 'A headlight that does not work is an MOT fail, and it is illegal to drive at night like that.',
    warn: 'On some cars the bumper or wheel-arch liner has to come off, and xenon or LED headlights are a garage job.',
    garage: { low: 15, high: 100, source: 'bumper_bulb' }, garageNote: 'Halfords charges roughly £8 to £15 to fit a bulb, per the same guide.',
    parts: { from: 3, source: 'bumper_bulb' }, finder: 'headlight bulb', guide: 'rac_bulb',
  },
  {
    key: 'air_filter', name: 'Engine air filter', group: 'Easy wins', level: 'easy', time: '15 minutes', spot: 'airbox',
    signs: 'Due at your service interval, or the filter looks grey and clogged.',
    tools: ['Usually a screwdriver, or nothing (clips)'],
    steps: ['Open the plastic air box on top of or beside the engine.', 'Lift the old filter out, note which way it sits.', 'Drop in the new one the same way and close every clip.'],
    mot: 'Not an MOT item on its own.',
    garage: null, garageNote: 'Usually done as part of a full service rather than on its own.',
    parts: null, finder: 'engine air filter',
  },
  {
    key: 'cabin_filter', name: 'Pollen (cabin) filter', group: 'Easy wins', level: 'easy', time: '20 minutes', spot: 'cabin',
    signs: 'Musty smell from the vents, weak airflow, windows slow to demist.',
    tools: ['Usually nothing; sometimes a screwdriver'],
    steps: ['Empty the glovebox and unclip it so it drops down.', 'Slide the cover off the filter housing behind it.', 'Swap the filter, with the airflow arrow pointing the same way.'],
    mot: 'Not an MOT item.',
    garage: null, garageNote: 'Usually done as part of a full service rather than on its own.',
    parts: null, finder: 'pollen cabin filter',
  },
  {
    key: 'battery', name: 'Car battery', group: 'Common fixes', level: 'medium', time: '30 to 60 minutes', spot: 'battery',
    signs: 'Slow cranking on cold mornings, clicking when you turn the key, or a battery light.',
    tools: ['Spanners or sockets (often 10 mm and 13 mm)', 'Gloves and eye protection'],
    steps: ['Note any radio code first. Take the negative (−) lead off first, then the positive (+).', 'Undo the clamp and lift the battery out (it is heavy).', 'Fit the new one, positive on first, negative last, and tighten the clamp.'],
    mot: 'Not an MOT item, but a weak battery is a common cause of breakdowns.',
    warn: 'Stop-start cars need the right type (AGM or EFB), and many newer cars must have the new battery registered with a scan tool. That part is a garage job.',
    garage: { low: 100, high: 400, source: 'bumper_battery' }, garageNote: 'Garages usually add about £30 to £120 labour on top of the battery.',
    parts: { low: 70, high: 150, source: 'bumper_battery' }, finder: 'car battery',
  },
  {
    key: 'spark_plugs', name: 'Spark plugs', group: 'Common fixes', level: 'medium', time: 'About 1 hour', spot: 'engineTop',
    signs: 'Misfiring, rough idle, poor fuel economy or an engine warning light (petrol cars only).',
    tools: ['Spark plug socket and extension', 'Torque wrench', 'Sometimes a coil pack puller'],
    steps: ['Let the engine cool completely.', 'Unplug and lift out each coil pack, then unscrew the plug.', 'Fit new plugs by hand first, then tighten to the torque in your handbook.'],
    mot: 'Not tested directly, but misfires can cause an emissions fail.',
    warn: 'Cross-threading a plug in an aluminium head is an expensive mistake. Always start them by hand.',
    garage: { low: 55, high: 125, avg: 85, source: 'cm_spark' },
    parts: null, finder: 'spark plugs',
  },
  {
    key: 'service', name: 'Oil and filter change', group: 'Common fixes', level: 'medium', time: '1 hour', spot: 'engineTop',
    signs: 'Due by miles or time in your service book, or the oil light comes on.',
    tools: ['Jack and axle stands or ramps', 'Sump plug spanner and oil filter wrench', 'Drain tray', 'The right oil grade for your engine'],
    steps: ['Warm the engine slightly, raise the car safely, and drain the oil.', 'Swap the oil filter and refit the sump plug with a new washer.', 'Refill to the mark on the dipstick, run the engine, check for leaks.'],
    mot: 'Not an MOT item, but missing services can affect your warranty and resale.',
    warn: 'Old oil must go to a council tip or a garage. Never tip it down a drain.',
    garage: { low: 100, high: 210, source: 'cm_service' }, garageNote: 'An interim service (oil, filter and checks) starts around £100; a full service is about £120 to £210.',
    parts: null, finder: 'oil filter and engine oil',
  },
  {
    key: 'front_pads', name: 'Front brake pads', group: 'Brakes', level: 'medium', time: '1 to 1.5 hours', spot: 'frontWheel', safety: true,
    signs: 'Squealing or grinding when you brake, a brake pad warning light, or the car pulls to one side.',
    tools: ['Jack and axle stands (never work under a car on a jack alone)', 'Wheel brace and socket set', 'Piston wind-back tool or G-clamp', 'Torque wrench'],
    steps: ['Loosen the wheel nuts, raise the car onto axle stands and take the wheel off.', 'Undo the caliper, push the piston back, swap the pads.', 'Refit, torque everything, pump the pedal before you drive, and bed the pads in gently.'],
    mot: 'Worn pads or a brake warning light are MOT fails.',
    warn: 'Brakes are safety-critical. If you are not sure every bolt is right, have a garage do or check it.',
    garage: { low: 100, high: 300, source: 'rac_brakes' }, garageNote: 'Per axle: both front wheels.',
    parts: null, finder: 'front brake pads',
  },
  {
    key: 'front_pads_discs', name: 'Front brake discs and pads', group: 'Brakes', level: 'hard', time: '2 to 3 hours', spot: 'frontWheel', safety: true,
    signs: 'Vibration through the pedal or wheel when braking, a lip on the disc edge, or the pads are due and the discs are worn too.',
    tools: ['Everything for pads, plus a breaker bar for the caliper carrier bolts', 'Brake cleaner', 'Sometimes an impact screwdriver for the disc screw'],
    steps: ['As for pads, then remove the caliper carrier and the old disc.', 'Clean the hub face so the new disc sits flat.', 'Fit disc, carrier and pads, torque everything, bed in gently.'],
    mot: 'Badly worn or damaged discs are an MOT fail.',
    warn: 'Carrier bolts are very tight and must be torqued right. Brakes are safety-critical.',
    garage: { low: 200, high: 500, source: 'rac_brakes' }, garageNote: 'Per axle: both front wheels.',
    parts: null, finder: 'front brake discs and pads',
  },
  {
    key: 'rear_pads', name: 'Rear brake pads', group: 'Brakes', level: 'hard', time: '1 to 2 hours', spot: 'rearWheel', safety: true,
    signs: 'Pad warning light, or the garage said they are low at the last MOT or service.',
    tools: ['Jack and axle stands', 'Wind-back tool that turns as it pushes (many rear calipers)', 'Torque wrench'],
    steps: ['Raise the car safely, take the wheel off.', 'Release the caliper and wind the piston back (it often has to turn).', 'Fit pads, refit, torque, check the handbrake works.'],
    mot: 'Worn pads or a weak handbrake are MOT fails.',
    warn: 'Cars with an electric parking brake need a scan tool to open the rear calipers. Without one, it is a garage job.',
    garage: { low: 100, high: 300, source: 'rac_brakes' }, garageNote: 'Per axle: both rear wheels.',
    parts: null, finder: 'rear brake pads',
  },
  {
    key: 'brake_fluid', name: 'Brake fluid change', group: 'Brakes', level: 'garage', time: 'About 1 hour', spot: 'fluid', safety: true,
    signs: 'Due every 2 years on most cars, or a soft brake pedal.',
    tools: ['Bleed kit or a helper', 'On ABS cars, sometimes a scan tool'],
    steps: [],
    mot: 'Low fluid or a brake warning light is an MOT fail.',
    warn: 'Air in the brake lines can leave you with no brakes. Leave this to a garage unless you have done it with someone experienced.',
    garage: { avg: 62, source: 'fmc_brakes' },
    parts: null, finder: 'brake fluid',
  },
  {
    key: 'cambelt', name: 'Cambelt (timing belt)', group: 'Big jobs', level: 'garage', time: '2 to 5 hours', spot: 'engineSide',
    signs: 'Due by miles or years in your service book. Often there are no warning signs before it snaps.',
    tools: ['Engine-specific timing locking tools', 'Torque wrench, engine support'],
    steps: [],
    mot: 'Not an MOT item, but a snapped belt can wreck the engine.',
    warn: 'If the timing is set wrong the engine can be destroyed. Always a garage job, and do the water pump at the same time if the garage advises it.',
    garage: { low: 200, high: 500, avg: 300, source: 'cm_cambelt' },
    parts: null, finder: 'cambelt kit with water pump',
  },
  {
    key: 'clutch', name: 'Clutch', group: 'Big jobs', level: 'garage', time: '3 to 6 hours', spot: 'clutch',
    signs: 'Engine revs rise but the car does not speed up (slipping), a high or spongy pedal, or crunching gears.',
    tools: ['A lift or pit, gearbox jack', 'Clutch alignment tool'],
    steps: [],
    mot: 'Not an MOT item on its own.',
    warn: 'The gearbox usually has to come out. A garage job for almost everyone.',
    garage: { low: 400, high: 1000, source: 'cm_clutch' },
    parts: null, finder: 'clutch kit',
  },
];

export const jobByKey = (key) => JOBS.find((j) => j.key === key) || null;

// "£75 to £175 (average £99)", "around £62", "from £3". Empty string when there is no figure.
export function priceText(p) {
  if (!p) return '';
  const gbp = (n) => '£' + Number(n).toLocaleString('en-GB');
  if (p.low != null && p.high != null) return `${gbp(p.low)} to ${gbp(p.high)}${p.avg != null ? ` (average ${gbp(p.avg)})` : ''}`;
  if (p.avg != null) return `around ${gbp(p.avg)}`;
  if (p.from != null) return `from ${gbp(p.from)}`;
  return '';
}

export const EXPERIENCE = { none: 'Never done any car work', some: 'Done a few small jobs', lots: 'Confident with tools' };

// The DIY-or-garage call for one job and one person. Returns { call: 'diy' | 'maybe' | 'garage', why }.
export function advise(job, experience = 'none') {
  const xp = EXPERIENCE[experience] ? experience : 'none';
  if (!job) return null;
  if (job.level === 'garage') return { call: 'garage', why: 'This needs a lift or special tools, and getting it wrong is dangerous or expensive.' };
  if (job.level === 'easy') return { call: 'diy', why: 'A good first job. You save the fitting charge and learn your car.' };
  if (job.level === 'medium') {
    if (xp === 'none') return job.safety
      ? { call: 'garage', why: 'Brakes are safety-critical. For your first time, have a garage do it, or do it alongside someone experienced.' }
      : { call: 'maybe', why: 'Doable as a first proper job if you follow a guide for your exact car and take your time.' };
    return { call: 'diy', why: 'Within reach with the right tools. Check the torque figures for your car.' };
  }
  // hard
  if (xp === 'lots') return { call: 'diy', why: 'You have the experience. Use the right tools and torque settings for your car.' };
  if (xp === 'some') return { call: 'maybe', why: job.safety ? 'Only if you have done pads before and have proper axle stands and a torque wrench.' : 'Only with the right tools and a guide for your exact car.' };
  return { call: 'garage', why: 'Too much can go wrong on a first attempt. Get a garage price first.' };
}
