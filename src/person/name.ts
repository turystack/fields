import z from 'zod'

import { check } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { sanitize } from '@/internal/sanitize.js'

/** Letters, spaces and the punctuation that legitimately appears in names. */
const NAME = /^[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/u

/** Two words of at least two characters, the `requireFullName` rule. */
const FULL_NAME = '[^ ]{2,} (?:[^ ]* )*[^ ]{2,}'

/** Particles that stay lowercase when title-casing a Portuguese name. */
const PARTICLES = new Set([
	'da',
	'das',
	'de',
	'del',
	'di',
	'do',
	'dos',
	'du',
	'e',
	'la',
	'le',
	'van',
	'von',
	'y',
])

export type PersonNameOptions = {
	/** Title-case the value, keeping particles lowercase. Default `false`. */
	capitalize?: boolean
	/** Maximum length. Default `100`. */
	max?: number
	/** Minimum length. Default `2`. */
	min?: number
	/** Require at least two words of two letters. Default `false`. */
	requireFullName?: boolean
}

const toTitleCase = (value: string): string =>
	value
		.split(' ')
		.map((word, index) => {
			const lower = word.toLocaleLowerCase()

			if (index > 0) {
				const particle = PARTICLES.has(lower)

				if (particle) {
					return lower
				}
			}

			return lower.replace(
				/(^|[-'’])(\p{L})/gu,
				(_, boundary: string, letter: string) =>
					boundary + letter.toLocaleUpperCase(),
			)
		})
		.join(' ')

/**
 * Person name. Accepts accents, apostrophes and hyphens while rejecting the
 * digits and symbols that `z.string().min(2)` lets through, collapses repeated
 * spaces, and can require a full name or title-case the result without
 * uppercasing Portuguese particles.
 *
 * @example
 * PersonNameSchema().parse('  Ana   Maria ')                    // 'Ana Maria'
 * PersonNameSchema().safeParse('Ana 123')                       // invalid_person_name
 * PersonNameSchema({ requireFullName: true }).safeParse('Ana')  // full_name_required
 * PersonNameSchema({ capitalize: true }).parse('ANA DE SOUZA')  // 'Ana de Souza'
 */
export const PersonNameSchema = (options?: PersonNameOptions) => {
	const {
		capitalize = false,
		max = 100,
		min = 2,
		requireFullName = false,
	} = options ?? {}

	return z
		.string()
		.overwrite((value) => {
			const clean = sanitize(value)

			return capitalize ? toTitleCase(clean) : clean
		})
		.refine((value) => value.length > 0, {
			...check('required'),
			abort: true,
		})
		.refine((value) => value.length >= min, {
			...check('too_short', {
				min,
			}),
			abort: true,
		})
		.refine((value) => value.length <= max, {
			...check('too_long', {
				max,
			}),
			abort: true,
		})
		.refine((value) => NAME.test(value), {
			...check('invalid_person_name'),
			abort: true,
		})
		.refine((value) => {
			if (!requireFullName) {
				return true
			}

			const fullWords = value.split(' ').filter((word) => word.length >= 2)

			return fullWords.length >= 2
		}, check('full_name_required'))
		.meta({
			description: 'Person name.',
			example: 'Ana Maria de Souza',
			// Not published: the letters-only rule. It needs `\p{L}`, which a
			// generator emits without the `u` flag, turning it into a pattern
			// that refuses every name.
			...jsonSchema({
				maxLength: max,
				minLength: min,
				pattern: requireFullName ? FULL_NAME : undefined,
				type: 'string',
			}),
		})
}

/** Whatever cannot stand in a name: digits, dots, symbols, emoji. */
const NOT_IN_NAME = /[^\p{L}\p{M}'’-]+/gu

/** Punctuation that joins no two letters, as in `- Ana` or `Ana'`. */
const LOOSE_PUNCTUATION = /(?<![\p{L}\p{M}])['’-]+|['’-]+(?![\p{L}\p{M}])/gu

/**
 * The person name inside a text nobody validated - what a sign-in provider, an
 * import or the start of an e-mail carries. Keeps what `PersonNameSchema` with
 * the same options takes and drops the rest, so the result always passes it;
 * `null` when nothing of a name is left. A field a person types in is
 * validated with `PersonNameSchema` instead, which tells them what is wrong.
 *
 * @example
 * toPersonName('John P. Smith 3')  // 'John P Smith'
 * toPersonName('ana.ribeiro7')     // 'ana ribeiro'
 * toPersonName('42')               // null
 */
export const toPersonName = (
	value: string,
	options?: PersonNameOptions,
): string | null => {
	const kept = sanitize(value)
		.replace(NOT_IN_NAME, ' ')
		.replace(LOOSE_PUNCTUATION, ' ')
	const name = PersonNameSchema(options).safeParse(kept)

	return name.success ? name.data : null
}
