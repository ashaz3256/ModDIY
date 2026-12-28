// Which cars from the library may be shown. data/cars-lock.json holds one-way fingerprints of the ids and page names of the
// cars marked "public" in the owner's private list. Every other car is refused, so nothing about the others has to be written
// down in this public repo: the file only says how many there are.
// Used by the pipeline (which writes the lock), the build check (scripts/check-release.mjs) and the server (lib/cars.mjs).
import { createHash } from 'node:crypto';

export const mark = (kind, value) => createHash('sha256').update('moddiy-car|' + kind + '|' + value).digest('hex');
export const lockIsWhole = (lock) => Boolean(lock && Array.isArray(lock.uids) && Array.isArray(lock.slugs) && Array.isArray(lock.files) && lock.uids.length === lock.allowed && lock.slugs.length === lock.allowed);
// Returns a function that says whether a car ({ uid, slug }) is locked. A lock that is missing or damaged locks everything
export function lockOf(lock) {
  if (!lockIsWhole(lock)) return () => true;
  const uids = new Set(lock.uids), slugs = new Set(lock.slugs);
  return (car) => !car || !uids.has(mark('uid', car.uid || '')) || !slugs.has(mark('slug', car.slug || ''));
}
