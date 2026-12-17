// What the wardrobe's 3D view can draw. Kept apart from the renderer so the account screen can ask
// without loading Three. IDs are the stored gift IDs (see generated/wardrobe-catalog.cjs).
const COSTUMES = Object.freeze({ 'kkamong-basic': 'none', 'kkamong-scarf': 'scarf', 'kkamong-apron': 'apron' });
export const BACKGROUNDS = Object.freeze({ paper: '#FFFFFF', night: '#242943', lapis: '#DDEAF6' });

/** Exact supported wardrobe ID -> renderer costume; unsupported IDs stay null. */
export function resolveWardrobeCostume(wardrobeId) {
  return typeof wardrobeId === 'string' && Object.hasOwn(COSTUMES, wardrobeId) ? COSTUMES[wardrobeId] : null;
}
