/** True if a ratio-test value means "this row has no ratio" (the Skip button stores '-'). */
export const isSkipValue = (v: string) => v.trim() === '-';
