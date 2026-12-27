import type { Input } from './input.js';

export const appliedLoads = new WeakMap<Input, { load: symbol; name: string; member: boolean }>();
