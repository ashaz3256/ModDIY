// Registration lookup: an optional number plate fills in make, colour and year before the scan.
// Behind a small interface so the service can change: lookup(reg) -> { make, colour, colourHex, year, fuel } or null.
//  - 'dvla': UK DVLA Vehicle Enquiry Service (needs a free API key from the DVLA: REG_LOOKUP_KEY);
//  - 'mock': fixed answers for tests and local work (no network).
// Privacy: the plate is sent only to the lookup service, never stored or logged, and not returned to the page.
import { WorkshopError } from '../providers.mjs';

// UK plates: letters and digits, 2 to 8 characters once spaces are removed.
export function normaliseReg(input) {
  const reg = String(input || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z0-9]{2,8}$/.test(reg) || !/\d/.test(reg)) throw new WorkshopError(400, 'Enter a number plate, like AB12 CDE.');
  return reg;
}

// DVLA reports one of a fixed list of basic colours. A rough sRGB for each, used only as a hint for the paint field.
export const COLOUR_HEX = {
  BEIGE: '#d6c7a1', BLACK: '#151515', BLUE: '#1f3e8c', BRONZE: '#8c6239', BROWN: '#5b3a1e', CREAM: '#efe6c8',
  GOLD: '#b8962e', GREEN: '#2e5d34', GREY: '#7d8084', MAROON: '#5e1a24', ORANGE: '#d9661f', PINK: '#d98ba6',
  PURPLE: '#5a2d73', RED: '#b3161c', SILVER: '#b4b8bd', TURQUOISE: '#2a9d9a', WHITE: '#f2f2f0', YELLOW: '#e8c21c',
};
const titleCase = (s) => String(s || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

function shape(raw) {
  if (!raw?.make) return null;
  const colour = String(raw.colour || '').toUpperCase();
  return {
    make: String(raw.make).length <= 3 ? String(raw.make).toUpperCase() : titleCase(raw.make), // BMW, MG, not Bmw
    colour: colour ? titleCase(colour) : null,
    colourHex: COLOUR_HEX[colour] || null,
    year: Number.isInteger(raw.yearOfManufacture) ? raw.yearOfManufacture : null,
    fuel: raw.fuelType ? titleCase(raw.fuelType) : null,
  };
}

export const MOCK_VEHICLES = {
  AB12CDE: { make: 'VOLKSWAGEN', colour: 'SILVER', yearOfManufacture: 2012, fuelType: 'PETROL' },
  MD18BMW: { make: 'BMW', colour: 'BLUE', yearOfManufacture: 2018, fuelType: 'PETROL' },
};

export function mockLookup(vehicles = MOCK_VEHICLES) {
  return { name: 'mock', lookup: async (reg) => shape(vehicles[normaliseReg(reg)]) };
}

export const DVLA_URL = 'https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles';
export function dvlaLookup({ key, fetchImpl = fetch, url = DVLA_URL }) {
  return {
    name: 'dvla',
    async lookup(reg) {
      const registrationNumber = normaliseReg(reg);
      const r = await fetchImpl(url, {
        method: 'POST',
        headers: { 'x-api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ registrationNumber }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);
      if (r && r.status === 404) return null; // no such vehicle
      if (!r || !r.ok) throw new WorkshopError(502, 'The number plate lookup is unavailable right now. Type your car instead.');
      return shape(await r.json());
    },
  };
}

// REG_LOOKUP=dvla with REG_LOOKUP_KEY, or REG_LOOKUP=mock. Anything else: no lookup (the page hides the field).
export function createRegLookup({ env = process.env, fetchImpl } = {}) {
  if (env.REG_LOOKUP === 'mock') return mockLookup();
  if (env.REG_LOOKUP === 'dvla' && env.REG_LOOKUP_KEY) return dvlaLookup({ key: env.REG_LOOKUP_KEY, fetchImpl });
  return null;
}
