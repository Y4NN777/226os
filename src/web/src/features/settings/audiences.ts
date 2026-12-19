import type { components } from '../../api/schema';

/** Who may see one field of a profile. */
export type Audience = components['schemas']['FieldVisibility'];

/** Audiences, most open first; the same words as the visibility of the whole profile. */
export const audiences = ['public', 'members', 'private'] as const satisfies readonly Audience[];
