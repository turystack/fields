import z from 'zod'

import { check } from '@/internal/issue.js'
import { allPatterns, jsonSchema, noneOf } from '@/internal/json-schema.js'
import { sanitize } from '@/internal/sanitize.js'

/** Names that must never belong to a user account. */
const RESERVED = [
	'admin',
	'administrator',
	'api',
	'help',
	'me',
	'null',
	'root',
	'security',
	'settings',
	'support',
	'system',
	'undefined',
] as const

/** Characters that read alike and let one account impersonate another. */
const CONFUSABLE = /[0Oo1lI]/

export type UsernameOptions = {
	/** Separators allowed inside the name. Default `'._-'`. */
	separators?: string
	/** Lowercase the value. Default `true`. */
	lowercase?: boolean
	/** Maximum length. Default `30`. */
	max?: number
	/** Minimum length. Default `3`. */
	min?: number
	/** Values rejected as `reserved_value`. */
	reserved?: readonly string[]
	/** Reject digits and letters that look alike. Default `false`. */
	strictConfusables?: boolean
}

/**
 * Account handle. Beyond a length check it enforces the rules that keep
 * handles unique and unambiguous: it must start with a letter, may not end on
 * a separator, may not contain two separators in a row, and may not be a
 * reserved name. Case folding happens before validation, so `'Ana'` and
 * `'ana'` cannot both be taken.
 *
 * @example
 * UsernameSchema().parse(' Ana.Maria ')        // 'ana.maria'
 * UsernameSchema().safeParse('ana__maria')     // invalid_username
 * UsernameSchema().safeParse('_ana')           // invalid_username
 * UsernameSchema().safeParse('admin')          // reserved_value
 */
export const UsernameSchema = (options?: UsernameOptions) => {
	const {
		lowercase = true,
		max = 30,
		min = 3,
		reserved = RESERVED,
		separators = '._-',
		strictConfusables = false,
	} = options ?? {}

	const escaped = separators.replace(/[-\\\]^]/g, '\\$&')
	const pattern = new RegExp(`^[a-z][a-z0-9]*(?:[${escaped}][a-z0-9]+)*$`, 'i')
	const blocked = new Set(reserved)
	// The runtime pattern is case-insensitive; a published one cannot carry the
	// flag, so the letter class is spelled out instead.
	const letter = lowercase ? 'a-z' : 'A-Za-z'
	const published = `^[${letter}][${letter}0-9]*(?:[${escaped}][${letter}0-9]+)*$`
	return z
		.string()
		.overwrite((value) => {
			const trimmed = sanitize(value)

			return lowercase ? trimmed.toLowerCase() : trimmed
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
		.refine((value) => pattern.test(value), {
			...check('invalid_username'),
			abort: true,
		})
		.refine(
			(value) => !blocked.has(value.toLowerCase()),
			check('reserved_value'),
		)
		.refine((value) => {
			if (!strictConfusables) {
				return true
			}

			const confusable = CONFUSABLE.test(value)

			return !confusable
		}, check('confusable_characters'))
		.meta({
			description: 'Account handle.',
			example: 'ana.maria',
			...jsonSchema({
				maxLength: max,
				minLength: Math.max(min, 1),
				pattern: allPatterns([
					published,
					noneOf(blocked),
					strictConfusables
						? `^[^${CONFUSABLE.source.slice(1, -1)}]*$`
						: undefined,
				]),
				type: 'string',
			}),
		})
}
