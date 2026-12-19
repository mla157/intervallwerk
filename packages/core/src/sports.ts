import type { SportFamily } from './types';

const FAMILY: Record<string, SportFamily> = {
  // Cycling
  ride: 'cycling', virtualride: 'cycling', gravelride: 'cycling', mountainbikeride: 'cycling', emountainbikeride: 'cycling',
  trackride: 'cycling', ebikeride: 'cycling', cyclocross: 'cycling', handcycle: 'cycling', velomobile: 'cycling', indoorcycling: 'cycling',
  // Running
  run: 'running', trailrun: 'running', virtualrun: 'running', treadmillrun: 'running',
  // Swimming
  swim: 'swimming', openwaterswim: 'swimming',
  // Rowing
  rowing: 'rowing', virtualrow: 'rowing',
  // Strength
  weighttraining: 'strength', crossfit: 'strength', strengthtraining: 'strength',
  // Generic endurance / cross-training
  hike: 'generic', walk: 'generic', alpineski: 'generic', backcountryski: 'generic', nordicski: 'generic', rollerski: 'generic',
  kayaking: 'generic', canoeing: 'generic', standuppaddling: 'generic', elliptical: 'generic', stairstepper: 'generic',
  snowshoe: 'generic', ski: 'generic', skating: 'generic', inlineskate: 'generic', iceskate: 'generic', rowingerg: 'generic',
  surfing: 'generic', windsurf: 'generic', kitesurf: 'generic', sail: 'generic',
};

export const FAMILY_LABELS: Record<SportFamily, string> = {
  cycling: 'Cycling',
  running: 'Running',
  swimming: 'Swimming',
  rowing: 'Rowing',
  strength: 'Strength',
  generic: 'Endurance / cross-training',
  other: 'Other',
};

export function sportFamilyFor(icuType: string | null | undefined): SportFamily {
  if (!icuType) return 'other';
  const key = String(icuType).toLowerCase().replace(/[\s_-]+/g, '');
  return FAMILY[key] ?? 'other';
}

export function defaultSportForFamily(family: SportFamily): string {
  switch (family) {
    case 'cycling': return 'Ride';
    case 'running': return 'Run';
    case 'swimming': return 'Swim';
    case 'rowing': return 'Rowing';
    case 'strength': return 'WeightTraining';
    case 'generic': return 'Hike';
    default: return 'Other';
  }
}

export function isKeySportType(icuType: string): boolean {
  return sportFamilyFor(icuType) !== 'other';
}
