import type { NativeRuntime } from '@district17/survival-engine';
import type { SurvivalUiState } from '../ui/types';

export type ButtonHelpDetailKind = 'cost' | 'reason' | 'warning' | 'consumption' | 'production';
export interface ButtonHelp {
  title: string;
  description: string;
  details?: string[];
  /** Semantic detail types for styling or display in the cost table and unavailable banner. */
  detailKinds?: Partial<Record<string, ButtonHelpDetailKind>>;
  unavailableReasons?: string[];
  costs?: Array<{ key?: string; label: string; required: number; available?: number; missing?: number }>;
}
export type ButtonHelpResolver = (target: HTMLElement, originalTitle?: string) => ButtonHelp | null;
export interface ButtonHelpContext {
  native?: NativeRuntime;
  ui?: SurvivalUiState;
  jquery?: JQueryStatic;
}
export const NATIVE_ROW_HINT_SELECTOR = '.outfitRow[key], .perkRow';
export const HELP_TARGET_SELECTOR = '[data-inventory-hint], button, .button, .menuBtn, .headerButton, .upBtn, .dnBtn, .upManyBtn, .dnManyBtn, #workers .workerRow, .take-all-button, summary, [role="button"], .endGameOption, input[type="checkbox"], input[type="range"], ' + NATIVE_ROW_HINT_SELECTOR;
