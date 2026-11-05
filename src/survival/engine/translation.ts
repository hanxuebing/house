import { baseTranslations, storyTranslations } from './translations.js';

export interface Translator {
  (text: string, ...values: Array<string | number>): string;
  translate: Translator;
  format(text: string, ...values: Array<string | number>): string;
  setTranslation(dictionary: Record<string, string>): void;
  setFormatter(format: (text: string, values: Array<string | number>) => string): void;
  setDynamicTranslator(lookup: ((text: string) => string) | null): void;
}

/** Both original zh-CN and District 17 source-key dictionaries are retained. */
export function createTranslator(): Translator {
  let dictionary = baseTranslations;
  let dynamic: ((text: string) => string) | null = null;
  let formatter = (text: string, values: Array<string | number>) => text.replace(/\{([^}]+)\}/g, (_match, index: string) => String(values[Number(index)]));
  const translate: Translator = Object.assign(
    (text: string, ...values: Array<string | number>): string => {
      if (text == null) return text;
      const result = Object.hasOwn(dictionary, text) ? dictionary[text] ?? text : dynamic?.(text) ?? text;
      return values.length ? formatter(result, values) : result;
    },
    {
      translate: null as unknown as Translator,
      format: (text: string, ...values: Array<string | number>) => formatter(text, values),
      setTranslation(next: Record<string, string>) { dictionary = next; },
      setFormatter(next: typeof formatter) { formatter = next; },
      setDynamicTranslator(next: typeof dynamic) { dynamic = next; },
    }
  );
  translate.translate = translate;
  translate.setTranslation(storyTranslations);
  return translate;
}
