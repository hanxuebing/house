type Dictionary = Record<string, string>;
const translations = new Map<string, Map<string, string>>();
export const extraLanguages = new Map<string, string>();
export let publicationAvailable = false;

function dictionary(value: unknown): value is Dictionary {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every(item => typeof item === 'string');
}

export function publishedText(locale: string, id: string, fallback: string): string {
  return translations.get(locale)?.get(id)
    ?? (extraLanguages.has(locale) ? translations.get('zh-Hans')?.get(id) : undefined)
    ?? fallback;
}

// Install one immutable-for-this-visit snapshot before creating the game.
export async function loadPublishedContent(read: () => Promise<unknown>): Promise<void> {
  translations.clear();
  extraLanguages.clear();
  publicationAvailable = false;
  try {
    const data = await read();
    if (!data || typeof data !== 'object' || !('languages' in data) || !('translations' in data)) return;
    const { languages } = data;
    if (!dictionary(languages) || !data.translations || typeof data.translations !== 'object' || Array.isArray(data.translations)) return;
    for (const [locale, name] of Object.entries(languages)) {
      if (locale !== 'en' && locale !== 'zh-Hans' && name && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale))
        extraLanguages.set(locale, name);
    }
    for (const [locale, entries] of Object.entries(data.translations)) {
      if ((locale === 'zh-Hans' || locale === 'en' || extraLanguages.has(locale)) && dictionary(entries)) {
        translations.set(locale, new Map(Object.entries(entries).filter(([, value]) => value && !/[<>]/.test(value))));
      }
    }
    publicationAvailable = true;
  } catch { /* Static deployments and offline visits use the bundled catalogs. */ }
}
