import z from 'zod'

import { issue } from '@/internal/issue.js'
import { type JsonSchemaKeywords, jsonSchema } from '@/internal/json-schema.js'
import { sanitize } from '@/internal/sanitize.js'

const UUID =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ULID = /^[0-7][0-9ABCDEFGHJKMNPQRSTVWXYZ]{25}$/i
const NUMERIC = /^[1-9]\d*$/

/** Identifier formats this package can validate. */
export type IdFormat = 'numeric' | 'ulid' | 'uuid'

export type IdOptions = {
	/** Accepted formats. Default `['uuid']`. */
	formats?: readonly IdFormat[]
}

const MATCHERS: Record<IdFormat, (value: string) => boolean> = {
	numeric: (value) => {
		const digitsOnly = NUMERIC.test(value)

		if (!digitsOnly) {
			return false
		}

		return Number.isSafeInteger(Number(value))
	},
	ulid: (value) => ULID.test(value),
	uuid: (value) => UUID.test(value),
}

/**
 * The keywords of each format. The ULID class is spelled in both cases because
 * a published pattern cannot carry the `i` flag. Not published: the 48-bit
 * timestamp ceiling is in the pattern (`[0-7]`), but the numeric id's
 * `MAX_SAFE_INTEGER` ceiling is not - a string has no `maximum`.
 */
const KEYWORDS: Record<IdFormat, JsonSchemaKeywords> = {
	numeric: {
		pattern: NUMERIC.source,
	},
	ulid: {
		pattern: '^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$',
	},
	uuid: {
		format: 'uuid',
	},
}

/**
 * An identifier in an outside format — a provider's, a legacy system's. A
 * table's own ids are `PrefixedIdSchema(prefix)`.
 *
 * Beyond the shape it rejects the values that pass a naive
 * regex but can never exist: a UUID with an invalid version or variant nibble,
 * a ULID above the 48-bit timestamp ceiling, and a numeric id past
 * `Number.MAX_SAFE_INTEGER`. It also states which format was expected, so the
 * error is actionable when several are accepted.
 *
 * @example
 * IdSchema().parse(' 018f6d3c-... ')                          // trimmed uuid
 * IdSchema({ formats: ['numeric'] }).safeParse('0')           // invalid_id
 */
export const IdSchema = (options?: IdOptions) => {
	const {
		formats = [
			'uuid',
		],
	} = options ?? {}

	return z
		.unknown()
		.transform((value, context) => {
			const text = typeof value === 'string' ? sanitize(value) : ''

			if (text.length === 0) {
				context.issues.push(issue('required', value))

				return z.NEVER
			}

			const matchesFormat = formats.some((format) => MATCHERS[format](text))

			if (!matchesFormat) {
				context.issues.push(
					issue('invalid_id', value, {
						formats,
					}),
				)

				return z.NEVER
			}

			return text
		})
		.meta({
			description: `Identifier (${formats.join(', ')}).`,
			example: '018f6d3c-9f7a-7c3a-8f1e-2b6d5a4c3b2a',
			...jsonSchema(
				formats.length === 1
					? {
							type: 'string',
							...KEYWORDS[formats[0]!],
						}
					: {
							anyOf: formats.map((format) => ({
								type: 'string',
								...KEYWORDS[format],
							})),
						},
			),
		})
}
