/**
 * Prefixed, sortable identifiers: `<prefix>_<body>`, Stripe style.
 *
 * - `prefix` — 2 to 4 lowercase ASCII letters, one per table (`inv`, `usr`).
 *   It says what an id points at before anything is looked up, and it is
 *   what lets a schema refuse a user id where an invoice id belongs.
 * - `body` — 24 base62 characters: the first 9 are the milliseconds since the
 *   epoch, zero padded, and the last 15 are random.
 *
 * The alphabet is in ASCII order (`0-9`, `A-Z`, `a-z`), and the time part has
 * a fixed width, so two ids compare as strings exactly as their creation
 * instants compare — byte order, which is what `COLLATE "C"` gives a
 * Postgres column. Nine base62 digits hold 62⁹ ≈ 1.35 × 10¹⁶ ms; the
 * ceiling that binds is `Number.MAX_SAFE_INTEGER` (≈ 9 × 10¹⁵ ms, ~285 000
 * years after 1970), past `8.64 × 10¹⁵`, the largest instant a `Date` can
 * hold — so no instant this runtime can name overflows it.
 *
 * Within one millisecond the order is the random part's, not the order the
 * ids were made in: sortable by time, not monotonic. Uniqueness does not rest
 * on order: 15 base62 characters are ~89.3 bits drawn from the platform's
 * cryptographic generator, each character by rejection sampling, so no
 * character is likelier than another.
 *
 * This module imports nothing — no Zod, no Node built-in — so the database
 * layer and a browser can both load it (`@turystack/fields/id`).
 */

/** The 62 characters of a body, in ASCII order — the order ids sort in. */
export const ID_ALPHABET =
	'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** Characters of the time part: up to `Number.MAX_SAFE_INTEGER` ms. */
export const ID_TIME_LENGTH = 9

/** Characters of the random part: 15 × log2(62) ≈ 89.3 bits. */
export const ID_RANDOM_LENGTH = 15

/** Characters after the underscore. */
export const ID_BODY_LENGTH = ID_TIME_LENGTH + ID_RANDOM_LENGTH

/** What a prefix may be: 2 to 4 lowercase ASCII letters. */
export const ID_PREFIX_PATTERN = /^[a-z]{2,4}$/

const BASE = ID_ALPHABET.length

/**
 * The largest instant written: 9 characters reach 62⁹ − 1, past
 * `Number.MAX_SAFE_INTEGER`, so the safe-integer ceiling is the one that
 * binds — still ~285 000 years, just past the largest `Date` (8.64 × 10¹⁵).
 */
const MAX_TIME = Math.min(BASE ** ID_TIME_LENGTH - 1, Number.MAX_SAFE_INTEGER)

/** Calls to the random source before giving up on it. */
const MAX_ROUNDS = 64

/** What `crypto.getRandomValues` fills in one call. */
const MAX_BYTES_PER_CALL = 65_536

/**
 * A byte below 248 (= 62 × 4) is kept and read modulo 62; one at or above it
 * is thrown away. Kept bytes are uniform over 0..247, so each of the 62
 * characters comes from exactly four byte values — no character is favoured,
 * which a plain `byte % 62` would do for the first eight.
 */
const REJECTION_LIMIT = BASE * Math.floor(256 / BASE)

const BODY = `[0-9A-Za-z]{${ID_BODY_LENGTH}}`

const ANY_ID = new RegExp(`^([a-z]{2,4})_(${BODY})$`)

/**
 * An id of the table whose prefix is `P`. A template literal type: a literal
 * `'inv_…'` is one, a `usr_…` id is not, so handing one table's id to
 * another's key fails to compile — and `PrefixedIdSchema` returns this type,
 * so the parsed value carries it.
 */
export type PrefixedId<P extends string = string> = `${P}_${string}`

/** Where `generateId` reads its random bytes from — the platform's by default. */
export type RandomBytes = (length: number) => Uint8Array

const platformRandomBytes: RandomBytes = (length) => {
	const bytes = new Uint8Array(length)

	globalThis.crypto.getRandomValues(bytes)

	return bytes
}

/**
 * Throws unless `prefix` is 2 to 4 lowercase ASCII letters.
 *
 * @example
 * assertIdPrefix('inv') // ok
 * assertIdPrefix('Inv') // throws
 */
export function assertIdPrefix(prefix: string): void {
	const isValid = ID_PREFIX_PATTERN.test(prefix)

	if (!isValid) {
		throw new Error(
			`[id] prefix "${prefix}" is not 2 to 4 lowercase ASCII letters (${ID_PREFIX_PATTERN.source})`,
		)
	}
}

/** The time part: `milliseconds` in base62, 9 characters, zero padded. */
export function encodeIdTime(milliseconds: number): string {
	const isRepresentable =
		Number.isSafeInteger(milliseconds) &&
		milliseconds >= 0 &&
		milliseconds <= MAX_TIME

	if (!isRepresentable) {
		throw new Error(
			`[id] ${milliseconds} is not an instant the time part can hold (0 to ${MAX_TIME} ms)`,
		)
	}

	let rest = milliseconds
	let text = ''

	for (let index = 0; index < ID_TIME_LENGTH; index += 1) {
		text = ID_ALPHABET[rest % BASE] + text
		rest = Math.floor(rest / BASE)
	}

	return text
}

/** `length` base62 characters drawn uniformly by rejection sampling. */
export function randomIdChars(
	length: number,
	randomBytes: RandomBytes = platformRandomBytes,
): string {
	let text = ''
	let rounds = 0

	while (text.length < length) {
		rounds += 1

		// ~3% of bytes are thrown away: a source that keeps yielding nothing
		// usable is broken, and would otherwise spin here for ever.
		if (rounds > MAX_ROUNDS) {
			throw new Error(
				`[id] the random source gave no usable byte in ${MAX_ROUNDS} rounds`,
			)
		}

		// A quarter more than needed, since ~3% of bytes are thrown away.
		const bytes = randomBytes(
			Math.min(
				Math.ceil((length - text.length) * 1.25) + 4,
				MAX_BYTES_PER_CALL,
			),
		)

		for (const byte of bytes) {
			if (byte >= REJECTION_LIMIT) {
				continue
			}

			text += ID_ALPHABET[byte % BASE]

			if (text.length === length) {
				break
			}
		}
	}

	return text
}

/**
 * A new id for the table whose prefix is `prefix`.
 *
 * A project does not call this to make a row's key: the repository of
 * `@turystack/nestjs-database` makes it on insert. It is exported for the
 * places an id is needed before a row exists — a fixture, a mock, a test.
 *
 * @example
 * generateId('inv') // 'inv_00VdDB0dsU6VR8YL7XH7stf4' (24 characters after `_`)
 */
export function generateId<P extends string>(
	prefix: P,
	options: {
		/** The instant the id records. Default: now. */
		now?: Date | number
		randomBytes?: RandomBytes
	} = {},
): PrefixedId<P> {
	assertIdPrefix(prefix)

	const now = options.now ?? Date.now()
	const milliseconds = typeof now === 'number' ? now : now.getTime()

	return `${prefix}_${encodeIdTime(milliseconds)}${randomIdChars(
		ID_RANDOM_LENGTH,
		options.randomBytes,
	)}` as PrefixedId<P>
}

/**
 * Whether `value` is a well-formed id — of `prefix` when one is given.
 *
 * @example
 * isId('inv_00VdDB0dsU6VR8YL7XH7stf4', 'inv') // true
 * isId('inv_00VdDB0dsU6VR8YL7XH7stf4', 'usr') // false
 */
export function isId<P extends string>(
	value: unknown,
	prefix?: P,
): value is PrefixedId<P> {
	if (typeof value !== 'string') {
		return false
	}

	const match = ANY_ID.exec(value)

	if (!match) {
		return false
	}

	return prefix === undefined || match[1] === prefix
}

/** The prefix of a well-formed id, `undefined` for anything else. */
export function idPrefixOf(value: unknown): string | undefined {
	if (typeof value !== 'string') {
		return undefined
	}

	return ANY_ID.exec(value)?.[1]
}

/**
 * The instant an id was made at, read back from its time part.
 *
 * @example
 * idTimestamp(generateId('inv', { now: new Date('2026-01-01T00:00:00Z') }))
 * // 2026-01-01T00:00:00.000Z
 */
export function idTimestamp(id: string): Date {
	const match = ANY_ID.exec(id)

	if (!match) {
		throw new Error(`[id] "${id}" is not a prefixed id`)
	}

	let milliseconds = 0

	for (const char of match[2]!.slice(0, ID_TIME_LENGTH)) {
		milliseconds = milliseconds * BASE + ID_ALPHABET.indexOf(char)
	}

	const instant = new Date(milliseconds)
	const isInstant = Number.isFinite(instant.getTime())

	// Well formed, but past any instant a Date holds: not one `generateId` made.
	if (!isInstant) {
		throw new Error(`[id] "${id}" records no instant a Date can hold`)
	}

	return instant
}

/**
 * The JSON Schema `pattern` an id of `prefix` publishes, so a generated client
 * checks the prefix too.
 */
export function idPattern(prefix: string): string {
	assertIdPrefix(prefix)

	return `^${prefix}_${BODY}$`
}
