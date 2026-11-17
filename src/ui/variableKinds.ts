// Which kind of variable each tableau column is, so the UI can label and color them.
// The number of original variables comes from the current problem through a React context,
// so every TableauGrid on the page can label its columns without passing a prop everywhere.

import { createContext } from 'react';

export type VariableKind = 'objective' | 'original' | 'slack' | 'temporary';

/** Number of original variables (x1..xn) in the current problem. Null = don't label columns. */
export const OriginalVariablesContext = createContext<number | null>(null);

export function variableKind(name: string, originalCount: number): VariableKind {
  if (name === 'x0') return 'objective';
  if (name.startsWith('y')) return 'temporary';
  const index = Number(name.slice(1));
  return index <= originalCount ? 'original' : 'slack';
}

export const KIND_LABEL: Record<VariableKind, string> = {
  objective: 'objective',
  original: 'original',
  slack: 'slack',
  temporary: 'temporary',
};
