// Car-specific notes for the mod ideas pages (/ideas, docs/IDEAS.md): wheel fitment and the known faults worth
// checking before spending money on mods. They make each car's pages say something only that car's pages say.
//
// Rules for this file:
// - Every note names at least one source in CAR_SOURCES, read in the month in CHECKED (lib/ideas.mjs). A note only
//   says what its sources say; anything we add (a mod tie-in) is phrased as advice, not as a fact about the car.
// - No £ figures here. Prices live in lib/ideas.mjs with their own sources.
// - Wheel figures (bolt pattern, centre bore, bolt or nut thread) come from Wheel-Size.com's European listings.

const WS = 'https://www.wheel-size.com/size/';

export const CAR_SOURCES = {
  recallCheck: { name: 'GOV.UK: Check if a vehicle, part or accessory has been recalled', url: 'https://www.gov.uk/check-vehicle-recall' },
  // Wheel fitment
  wsGolf6: { name: 'Wheel-Size.com: Volkswagen Golf Mk6 (2008 to 2014), Europe', url: WS + 'volkswagen/golf/mk6-a6-5k-2008-2014/eudm/' },
  wsGolf7: { name: 'Wheel-Size.com: Volkswagen Golf Mk7 (2012 to 2017), Europe', url: WS + 'volkswagen/golf/mk7-5g-2012-2017/eudm/' },
  wsGolf7f: { name: 'Wheel-Size.com: Volkswagen Golf Mk7 facelift (2017 to 2020), Europe', url: WS + 'volkswagen/golf/mk7-5g-2017-2020/eudm/' },
  wsPolo: { name: 'Wheel-Size.com: Volkswagen Polo Mk5 6R (2012 listing)', url: WS + 'volkswagen/polo/2012/' },
  wsFiesta7: { name: 'Wheel-Size.com: Ford Fiesta Mk7 (2012 listing)', url: WS + 'ford/fiesta/2012/' },
  wsFiesta8: { name: 'Wheel-Size.com: Ford Fiesta Mk8 (2019 listing)', url: WS + 'ford/fiesta/2019/' },
  wsFocus3: { name: 'Wheel-Size.com: Ford Focus Mk3 (2014 listing)', url: WS + 'ford/focus/2014/' },
  wsCorsaD: { name: 'Wheel-Size.com: Vauxhall Corsa D (2010 listing)', url: WS + 'vauxhall/corsa/2010/' },
  wsCorsaE: { name: 'Wheel-Size.com: Vauxhall Corsa E (2016 listing)', url: WS + 'vauxhall/corsa/2016/' },
  wsLeon3: { name: 'Wheel-Size.com: SEAT Leon Mk3 (2015 listing)', url: WS + 'seat/leon/2015/' },
  wsF20: { name: 'Wheel-Size.com: BMW 1 Series F20/F21 (2011 to 2015)', url: WS + 'bmw/1-series/f20-f21-2011-2015/' },
  wsF20lci: { name: 'Wheel-Size.com: BMW 1 Series F20/F21 facelift (2015 to 2017), Europe', url: WS + 'bmw/1-series/f20-f21-2015-2017/eudm/' },
  wsA3: { name: 'Wheel-Size.com: Audi A3 8V (2012 to 2016), Europe', url: WS + 'audi/a3/8v-2012-2016/eudm/' },
  wsMini: { name: 'Wheel-Size.com: MINI Hatch R56 (2010 listing)', url: WS + 'mini/hatch/2010/' },
  // Known faults and recalls
  wcGolf6: { name: 'What Car?: used Volkswagen Golf 2009 to 2013 reliability', url: 'https://whatcar.com/volkswagen/golf/hatchback/used-review/n17399/advice' },
  hGolf7: { name: 'Haynes: Volkswagen Golf Mk7 common problems', url: 'https://haynes.com/en-gb/tips-tutorials/volkswagen-golf-mk7-common-problems' },
  hPolo: { name: 'Haynes: VW Polo Mk5 common problems (2009 to 2017)', url: 'https://haynes.com/en-gb/tips-tutorials/vw-polo-mk5-common-problems-2009-2017' },
  hFiesta7: { name: 'Haynes: Ford Fiesta Mk7 common problems (2008 to 2017)', url: 'https://haynes.com/en-gb/tips-tutorials/ford-fiesta-mk7-2008-2017-problems' },
  hFiesta8: { name: 'Haynes: Ford Fiesta 2017 to 2023 common problems', url: 'https://haynes.com/en-gb/tips-tutorials/ford-fiesta-2017-2023-common-problems' },
  hFocus3: { name: 'Haynes: Ford Focus Mk3 2011 to 2014 problems', url: 'https://haynes.com/en-gb/tips-tutorials/ford-focus-mk3-2011-2014-problems' },
  wetBelt: { name: 'Parkers: everything you need to know about the Ford wet belt (updated September 2026)', url: 'https://www.parkers.co.uk/car-news/ford-wet-belt-issues/' },
  hCorsaD: { name: 'Haynes: Vauxhall Corsa D common problems (2006 to 2014)', url: 'https://haynes.com/en-gb/tips-tutorials/vauxhall-corsa-common-problems-2006-2014' },
  cwCorsaE: { name: 'Carwow: used Vauxhall Corsa (2014 to 2019) buying guide', url: 'https://www.carwow.co.uk/used-cars/guides/used-vauxhall-corsa-2014-2019-buying-guide' },
  wcLeon3: { name: 'What Car?: used SEAT Leon 2013 to 2020 reliability', url: 'https://www.whatcar.com/seat/leon/hatchback/used-review/n805/reliability' },
  wcF20: { name: 'What Car?: used BMW 1 Series 2011 to 2019 reliability', url: 'https://www.whatcar.com/bmw/1-series/hatchback/used-review/n798/reliability' },
  wcA3: { name: 'What Car?: used Audi A3 hatchback 2013 to 2020 reliability', url: 'https://www.whatcar.com/audi/a3/hatchback/used-review/n17405/advice' },
  hMini: { name: 'Haynes: MINI Mk2 (R56) common problems (2006 to 2013)', url: 'https://haynes.com/en-gb/tips-tutorials/mini-mk2-r56-common-problems-2006-2013' },
};

// The cars on this site that share a wheel fitment, so a note can say which cars' wheels are worth a look.
const VAG_5X112 = 'the same as the Golf Mk6, Golf Mk7, SEAT Leon Mk3 and Audi A3 8V';

// Per car slug (lib/ideas.mjs CARS). `wheels` is the fitment line; `notes` are the faults and quirks worth knowing.
export const CAR_NOTES = {
  'vw-golf-mk6': {
    wheels: { pcd: '5x112', bore: '57.1 mm', thread: 'M14 x 1.5 bolts', sources: ['wsGolf6'],
      extra: `That is ${VAG_5X112}, so wheels from those cars are worth a look. Check width and offset (ET) before you buy.` },
    notes: [
      { title: 'Sort the gearbox and timing chain first', sources: ['wcGolf6'],
        text: 'What Car? says DSG automatic gearboxes on this Golf do not have the best reputation for reliability, dual-mass flywheels can give trouble, and a low oil level can stretch the timing chain on petrol models. Keep the oil topped up and get any of these checked before spending on looks.' },
      { title: 'Doors can hold water', sources: ['wcGolf6'],
        text: 'What Car? notes the doors are known to collect water. If the door cards come off for speakers or ambient lighting, check the seals and drain holes while you are in there.' },
    ],
  },
  'vw-golf-mk7': {
    wheels: { pcd: '5x112', bore: '57.1 mm', thread: 'M14 x 1.5 bolts', sources: ['wsGolf7', 'wsGolf7f'],
      extra: `Both the 2012 to 2017 cars and the 2017 facelift are listed the same. That is ${VAG_5X112}.` },
    notes: [
      { title: 'Upgrading door speakers? Check the bracket', sources: ['hGolf7'],
        text: 'Haynes says water in the passenger footwell on the Mk7 is caused by a cracked door speaker mounting bracket. If you are fitting new speakers, it is the moment to check or replace it.' },
      { title: 'Rule out the turbo actuator before a remap', sources: ['hGolf7'],
        text: 'Haynes names a faulty turbo actuator valve as the likely cause of rough running, sluggishness and an engine warning light. Get that fixed before any performance mod.' },
      { title: 'Squeaky front end after lowering?', sources: ['hGolf7'],
        text: 'Haynes traces a front suspension squeak to poorly lubricated bushes in the front control arms, so it may not be your new springs.' },
    ],
  },
  'vw-polo-6r': {
    wheels: { pcd: '5x100', bore: '57.1 mm', thread: 'M14 x 1.5 bolts', sources: ['wsPolo'],
      extra: 'That is not the Golf\'s 5x112, so Golf, Leon and A3 wheels will not bolt straight on. Shop for 5x100.' },
    notes: [
      { title: 'Check recall work on the 1.2', sources: ['hPolo', 'recallCheck'],
        text: 'Haynes lists a recall on the 1.2-litre engine for a loose camshaft adjuster bolt. Check yours had the work done with the free GOV.UK recall check.' },
      { title: 'Taking the rear bumper off?', sources: ['hPolo'],
        text: 'Haynes says failed parking sensors on the Polo are most often a poor electrical connection at the back of the sensor. Unplug and refit them with care when you wrap, paint or fit a diffuser.' },
    ],
  },
  'ford-fiesta-mk7': {
    wheels: { pcd: '4x108', bore: '63.4 mm', thread: 'M12 x 1.5 nuts', sources: ['wsFiesta7'],
      extra: 'That is a Ford pattern, so wheels from the VW, Vauxhall and MINI cars on this site will not fit. Shop for 4x108.' },
    notes: [
      { title: '1.0 EcoBoost: ask about the wet belt', sources: ['wetBelt'],
        text: 'Parkers lists the Fiesta\'s 1.0 EcoBoost among Ford engines with an oil-bathed "wet" timing belt that can break down and clog the engine. Ford recommends a VIN check at a Ford dealer, and rubber bits in the oil filter at a service are a clear warning sign.' },
      { title: 'Known faults to check', sources: ['hFiesta7'],
        text: 'Haynes reports coolant pump leaks on some 1.0 EcoBoost cars, a recall for coolant pump leaks on four-cylinder petrols, and jerky engagement on the Powershift automatic.' },
    ],
  },
  'ford-fiesta-mk8': {
    wheels: { pcd: '4x108', bore: '63.4 mm', thread: 'M12 x 1.5 nuts', sources: ['wsFiesta8'],
      extra: 'Same as the Fiesta Mk7, so Mk7 wheels are worth a look. Check width and offset (ET) before you buy.' },
    notes: [
      { title: '1.0 EcoBoost: belt or chain?', sources: ['wetBelt'],
        text: 'Parkers says later Fiestas should have a timing chain, but the earliest examples of the 1.0 EcoBoost may still have the oil-bathed "wet" belt. A VIN check at a Ford dealer tells you which yours has.' },
      { title: 'Gearbox and wheel bearing noises', sources: ['hFiesta8'],
        text: 'Haynes says some cars with the 5MX65 five-speed manual will not select first or reverse, and a cracking noise from the front when pulling away comes from too little sealant on the driveshaft splines. So a crack after fitting new wheels is not always the wheels.' },
    ],
  },
  'ford-focus-mk3': {
    wheels: { pcd: '5x108', bore: '63.4 mm', thread: 'M12 x 1.5 nuts', sources: ['wsFocus3'],
      extra: 'That is not the Fiesta\'s 4x108, so Fiesta wheels will not fit. Shop for 5x108.' },
    notes: [
      { title: 'EcoBoost: belt or chain?', sources: ['wetBelt'],
        text: 'Parkers lists the Focus 1.0 EcoBoost (2011 to 2018) with an oil-bathed "wet" timing belt, and says the 1.5 and 1.6 EcoBoost used both belts and chains, so a VIN search shows which yours has.' },
      { title: 'Wind noise after tint or a chrome delete?', sources: ['hFocus3'],
        text: 'Haynes says loose sealing strips around the door frames cause a high-pitched squeal at speed on 2011 to 2014 cars. It also reports coolant pump leaks on the 1.6 EcoBoost.' },
    ],
  },
  'vauxhall-corsa-d': {
    wheels: { pcd: '4x100', bore: '56.6 mm', thread: 'M12 x 1.5 bolts', sources: ['wsCorsaD'],
      extra: 'That is for most versions. Wheel-Size.com lists the 1.7 CDTi on 5x110 with a 65.1 mm bore, so check yours before buying wheels.' },
    notes: [
      { title: 'Check suspension recalls before lowering', sources: ['hCorsaD', 'recallCheck'],
        text: 'Haynes lists recalls for front suspension control arms that could break near the bushes, the steering rack and the steering column shaft. Check the work was done with the free GOV.UK recall check before you change the suspension.' },
      { title: 'Fitting brighter bulbs?', sources: ['hCorsaD'],
        text: 'Haynes says dipped-beam headlights on the Corsa D can fail for a number of reasons, and names faulty wiring as one. Check the wiring before blaming a new bulb.' },
    ],
  },
  'vauxhall-corsa-e': {
    wheels: { pcd: '4x100', bore: '56.6 mm', thread: 'M12 x 1.5 bolts', sources: ['wsCorsaE'],
      extra: 'That is for most versions. Wheel-Size.com lists the 148 hp 1.4 Turbo on 5x110 with a 65.1 mm bore, so check yours before buying wheels.' },
    notes: [
      { title: 'Steering recalls on 2014 and 2015 cars', sources: ['cwCorsaE', 'recallCheck'],
        text: 'Carwow lists recalls for steering racks on cars built between October 2014 and January 2015 and in June and July 2015, and for the steering knuckle and lower arm on some cars built from June 2014 to September 2015. Check the work was done before you lower it or fit bigger wheels.' },
      { title: 'Protect the screen trim', sources: ['cwCorsaE'],
        text: 'Carwow says the piano black trim around the IntelliLink screen scratches easily and shows fingerprints. A clear protection film or a satin wrap on that trim is a cheap interior fix.' },
    ],
  },
  'seat-leon-mk3': {
    wheels: { pcd: '5x112', bore: '57.1 mm', thread: 'M14 x 1.5 bolts', sources: ['wsLeon3'],
      extra: `That is ${VAG_5X112}, so wheels from those cars are worth a look. Check width and offset (ET) before you buy.` },
    notes: [
      { title: 'What owners report', sources: ['wcLeon3'],
        text: 'What Car? has a few reports of water leaks and minor electrical gremlins. In its owner survey, air-con and infotainment faults were each reported by 4.2% of owners.' },
      { title: 'Child lock recall', sources: ['wcLeon3', 'recallCheck'],
        text: 'Cars built between 25 November 2015 and 14 April 2016 were recalled because the rear child locks might disengage. Check yours with the free GOV.UK recall check.' },
    ],
  },
  'bmw-1-series-f20': {
    wheels: { pcd: '5x120', bore: '72.6 mm', thread: 'M14 x 1.25 bolts', sources: ['wsF20', 'wsF20lci'],
      extra: 'Listed the same before and after the 2015 facelift. None of the other cars on this site share it, so shop for BMW 5x120 fitment.' },
    notes: [
      { title: 'Timing chain on early engines', sources: ['wcF20'],
        text: 'What Car? says the biggest concern is the timing chain on early N47 diesel and N13 petrol engines. It also mentions failing ignition coils and knocking from the suspension or steering rack, and owners advise making sure all EGR recalls are done.' },
    ],
  },
  'audi-a3-8v': {
    wheels: { pcd: '5x112', bore: '57.1 mm', thread: 'M14 x 1.5 bolts', sources: ['wsA3'],
      extra: `Listed for 2012 to 2016 cars. That is ${VAG_5X112}.` },
    notes: [
      { title: 'Recalls to check', sources: ['wcA3', 'recallCheck'],
        text: 'What Car? lists a rear hub carrier recall on some cars built in August 2017 and a passenger airbag module recall for cars built between 30 June and 15 November 2014. The free GOV.UK recall check shows whether yours is affected.' },
      { title: 'Infotainment is the weak spot', sources: ['wcA3'],
        text: 'What Car? calls the sat-nav and infotainment the main trouble spot, with a 15.8% fault rate. Worth knowing before you spend on a screen upgrade.' },
    ],
  },
  'mini-r56': {
    wheels: { pcd: '4x100', bore: '56.1 mm', thread: 'M14 x 1.25 bolts', sources: ['wsMini'],
      extra: 'Same bolt pattern as the Corsa, but a different centre bore and bolt thread, so do not assume Corsa wheels or bolts swap across.' },
    notes: [
      { title: 'Cooper S: tensioner before tuning', sources: ['hMini'],
        text: 'Haynes says the 1.6 turbo (N14) in the Cooper S can suffer timing chain tensioner failure. It also lists failing turbo wastegate vacuum valves and high-pressure fuel pumps. Get those healthy before any performance mod.' },
      { title: 'Headlights moving on their own?', sources: ['hMini'],
        text: 'Haynes lists a known fault where the headlights raise and lower themselves. Rule that out before fitting new headlight units.' },
    ],
  },
};
