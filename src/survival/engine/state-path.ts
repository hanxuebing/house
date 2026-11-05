import type { NativeState } from './types.js';

/**
 * The original state manager accepts dynamic dotted/bracketed save paths.
 * This one compatibility value represents those heterogeneous JSON values;
 * it is deliberately not used for systems, renderer objects or public state.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DynamicState = any;

export function stateSegments(path: string): string[] {
  const words: string[] = [];
  const token = /([^.[\]]+)|\[\s*(?:"([^"]*)"|'([^']*)'|(\d+))\s*\]/g;
  for (const match of path.matchAll(token)) {
    const word = match[2] ?? match[3] ?? match[4] ?? match[1];
    if (word !== undefined && word !== '') words.push(word);
  }
  if (words.some(word => word === '__proto__' || word === 'prototype' || word === 'constructor')) throw new Error('Invalid state path');
  return words;
}

export function readStatePath(state: NativeState, path: string): DynamicState {
  let value: DynamicState = state;
  for (const word of stateSegments(path)) {
    if (value == null || (typeof value !== 'object' && typeof value !== 'function')) return undefined;
    value = value[word];
  }
  return value;
}

export function writeStatePath(state: NativeState, path: string, value: unknown): void {
  const words = stateSegments(path);
  if (!words.length) throw new Error('Empty state path');
  let parent: DynamicState = state;
  for (const word of words.slice(0, -1)) {
    if (parent[word] === undefined) parent[word] = {};
    parent = parent[word];
    if (parent == null || typeof parent !== 'object') throw new Error('Non-object state parent');
  }
  parent[words[words.length - 1]] = value;
}

export function removeStatePath(state: NativeState, path: string): void {
  const words = stateSegments(path);
  if (!words.length) return;
  let parent: DynamicState = state;
  for (const word of words.slice(0, -1)) {
    parent = parent?.[word];
    if (parent == null) return;
  }
  delete parent[words[words.length - 1]];
}
