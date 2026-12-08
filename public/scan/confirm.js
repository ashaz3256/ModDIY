// Confirm-screen logic for a scanned build (docs/BUILD_SCHEMA.md). Pure functions, shared by public/scan.html and tests.
// Any field the scan is less than 60% sure of must be confirmed or corrected by the user before the build is saved.
import { WHEEL_DESIGNS } from '../engine/wheel-designs.js';

export const CONFIRM_BELOW = 0.6;
export const FIELDS = ['car', 'paint', 'wheels', 'rideOffsetMm', 'variants', 'tint', 'mods'];
export const LABELS = { car: 'Car', paint: 'Paint', wheels: 'Wheels', rideOffsetMm: 'Ride height', variants: 'Front bumper', tint: 'Rear tint', mods: 'Fitted parts' };
// Supported base cars, their 3D file for the studio preview, and front bumper variants.
// Must match lib/scan/catalogue.mjs (checked by test/scan-confirm.test.mjs).
// No model has an alternative bumper part yet, so every car lists only "standard" and the check screen has no
// "Front bumper" row. Add a variant here, its name to BUMPER_NAMES and the car to BUMPERS in catalogue.mjs to bring it back.
export const CARS = [
  { id: 'vw-golf-mk6', name: 'VW Golf Mk6', file: 'golf.glb', bumpers: ['standard'] },
  { id: 'bmw-m5-f90', name: 'BMW M5 F90', file: 'm5.glb', bumpers: ['standard'] },
  { id: 'bmw-1-series-f20', name: 'BMW 1 Series (F20)', file: 'bmw.glb', bumpers: ['standard'] },
];
export const BUMPER_NAMES = { standard: 'Standard' };
export const bumpersFor = (carId) => CARS.find((c) => c.id === carId)?.bumpers || ['standard'];
// Is there more than one front bumper to choose from on this car? If not, there is nothing to show or to check.
export const hasBumperChoice = (carId) => bumpersFor(carId).length > 1;

// Fields the user still has to check: low confidence, or a value the scan could not fill (no paint colour, no car).
export function needsConfirm(build) {
  const c = build.confidence || {};
  return FIELDS.filter((f) => {
    if (build.confirmedByUser?.includes(f)) return false;
    if (f === 'variants' && !hasBumperChoice(build.car)) return false;
    if (f === 'paint' && !build.paint?.hex) return true;
    if (f === 'car' && !build.car) return true;
    return !(typeof c[f] === 'number' && c[f] >= CONFIRM_BELOW);
  });
}

const confirmed = (build, field) => [...new Set([...(build.confirmedByUser || []), field])];

// The user says a field is right as it is.
export const confirmField = (build, field) => ({ ...build, confirmedByUser: confirmed(build, field) });

// The user changes a field. value is the new field value (for nested fields, a partial object to merge).
// Changing the car resets the bumper to standard when the new car has no such variant, and a factory wheel to unknown.
export function editField(build, field, value) {
  const next = structuredClone(build);
  if (field === 'paint' || field === 'wheels' || field === 'variants' || field === 'tint') next[field] = { ...next[field], ...value };
  else next[field] = value;
  if (field === 'car' && !bumpersFor(value).includes(next.variants?.frontBumper)) next.variants = { frontBumper: 'standard' };
  // factory wheel ids belong to one car; the shared designs fit every car
  if (field === 'car' && value !== build.car && !['aftermarket', 'unknown', ...WHEEL_DESIGNS.map((d) => d.id)].includes(next.wheels?.style)) next.wheels = { ...next.wheels, style: 'unknown' };
  next.confirmedByUser = confirmed(next, field);
  return next;
}

export function canSave(build) {
  return needsConfirm(build).length === 0 && /^#[0-9a-f]{6}$/i.test(build.paint?.hex || '');
}

export function rideLabel(mm) {
  if (!mm) return 'Standard height';
  return Math.abs(mm) + ' mm ' + (mm < 0 ? 'lower' : 'higher') + ' than standard';
}

// What the studio's prepared preview needs today (public/studio.html reads sessionStorage 'moddiy:prepared').
export function preparedPreview(build, name) {
  const car = CARS.find((c) => c.id === build.car) || CARS[0];
  return { file: car.file, name: name || car.name, paint: build.paint.hex, wheels: build.wheels?.hex || '#303238' };
}
