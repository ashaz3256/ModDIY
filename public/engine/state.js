// What is picked right now. One page shows one car, so this is shared by every engine module.
import { CATS } from './mods.js';

export const pick = Object.fromEntries(CATS.map(c => [c.id, null]));   // category id -> option key, 'custom' or null
export const custom = {};                                               // a colour the customer chose themselves, per category
export const finish = {};                                               // a finish the customer chose for a picked colour, per category (an id from FINISHES)
// calm: no timed animation (reduced motion). prepared: the colours from a /scan photo session, or null
export const session = { calm: false, prepared: null };
