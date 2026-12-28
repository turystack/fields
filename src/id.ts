/**
 * The prefixed id without Zod: generate, check, read the instant back.
 *
 * Its own entry point so the database layer — which may run without Zod — and
 * a browser can load the format without the schemas. `PrefixedIdSchema` is
 * exported from the package root.
 */
export type { PrefixedId, RandomBytes } from '@/id/prefixed-id.js'
export {
	assertIdPrefix,
	encodeIdTime,
	generateId,
	ID_ALPHABET,
	ID_BODY_LENGTH,
	ID_PREFIX_PATTERN,
	ID_RANDOM_LENGTH,
	ID_TIME_LENGTH,
	idPattern,
	idPrefixOf,
	idTimestamp,
	isId,
	randomIdChars,
} from '@/id/prefixed-id.js'
