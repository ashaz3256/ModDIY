import { readFile } from 'node:fs/promises';

export const selectionKeys = ['vehicle_id', 'mod_id', 'finish'];

export function readCatalogue() {
  return readFile(new URL('../data/catalogue.json', import.meta.url), 'utf8').then(JSON.parse);
}

export function matchBuild(catalogue, selection) {
  if (!selection || selectionKeys.some(key => typeof selection[key] !== 'string' || !selection[key])) return null;
  const kit = catalogue.kits.find(item => selectionKeys.every(key => item.selection[key] === selection[key]));
  const vehicle = catalogue.vehicles.find(item => item.id === selection.vehicle_id);
  return vehicle && kit ? { vehicle, kit } : null;
}

export function guideInfo(guide) {
  const available = guide?.status === 'matched' && Boolean(guide.url && guide.steps?.length && guide.sourceNotes?.length);
  return {
    available,
    title: guide?.title,
    publisher: guide?.publisher,
    url: guide?.url,
    referencePage: guide?.referencePage,
    suitabilityPage: guide?.suitabilityPage,
    suitability: guide?.suitability,
    finalCheck: guide?.finalCheck,
    check: guide?.check || 'Ask the supplier for a fitting booklet that names this part number and fitting method.',
    stepCount: available ? guide.steps.length : 0
  };
}

export function buildSheet({ vehicle, kit }) {
  return { vehicle, kit: { ...kit, guide: guideInfo(kit.guide) } };
}
