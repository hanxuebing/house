import { baseTranslations, storyTranslations } from './translations.js';
import { narrativeTranslations } from './narrative.js';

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
  // Keep current action labels aligned with inventory without rewriting the
  // preserved source dictionaries used for migration and translation audits.
  translate.setTranslation({
    ...Object.fromEntries(Object.entries(storyTranslations).map(([source, label]) => [
      source, label.replaceAll('离线定位器', '手持导航仪').replaceAll('罗盘', '手持导航仪')
        .replaceAll('机件', '旧零件').replaceAll('隔热片', '金属薄片'),
    ])),
    ...narrativeTranslations,
    'dodge attacks more effectively': '敌人普通攻击命中率乘以0.8。',
    'land blows more often': '攻击命中率从80%提高到90%。',
    'melee weapons deal more damage': '近战武器伤害乘以1.5并向下取整，不强化徒手或远程武器。',
    'buy compass': '购买手持导航仪',
    'eat meat': '吃口粮',
    'the world fades': '全军覆没，退回营地。再次出发需冷却120秒。',
    'importing a valid save replaces your current progress.': '导入有效存档后，将覆盖当前游戏进度。',
    'invalid save code. check the full code and try again.': '存档代码无效。请检查代码是否完整，再试一次。',
    'could not write the imported save. try again.': '无法写入导入的存档，请重试。',
    'the old compass is dented and dusty, but it looks to work.': '这台旧手持导航仪布满划痕和灰尘，但看起来还能用。',
  });
  return translate;
}
