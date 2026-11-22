export const SOUND_PREFERENCE_KEY = 'district17-sound-enabled-v1';

export function readSoundPreference(view?: Pick<Window, 'localStorage'> | null): boolean | undefined {
  try {
    const preference = view?.localStorage.getItem(SOUND_PREFERENCE_KEY);
    if (preference === 'true' || preference === 'false') return preference === 'true';
  } catch { /* Keep the choice available when browser storage is unavailable. */ }
}
