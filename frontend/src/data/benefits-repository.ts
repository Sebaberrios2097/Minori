import type { Benefit } from '../domain/benefits';

/** No verified source is connected yet. Never show invented offers to accounts. */
export const benefitsRepository = { list: (): Benefit[] => [] };
