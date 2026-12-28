import z from 'zod'

import { issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { deburr, sanitize } from '@/internal/sanitize.js'

const TRUTHY = new Set([
	'1',
	'on',
	'sim',
	't',
	'true',
	'y',
	'yes',
])
const FALSY = new Set([
	'0',
	'f',
	'false',
	'n',
	'nao',
	'no',
	'off',
])

/** Reads the many ways a form or a query string spells a boolean. */
const read = (value: unknown): boolean | undefined => {
	if (typeof value === 'boolean') {
		return value
	}

	if (typeof value === 'number') {
		return value === 1 ? true : value === 0 ? false : undefined
	}

	if (typeof value !== 'string') {
		return undefined
	}

	const token = deburr(sanitize(value)).toLowerCase()

	const truthy = TRUTHY.has(token)

	if (truthy) {
		return true
	}

	const falsy = FALSY.has(token)

	return falsy ? false : undefined
}

/**
 * Boolean coming from a form or a JSON body. Accepts the spellings a browser
 * actually sends - `'on'` from a checkbox, `'1'`, `'sim'` - instead of only
 * `true` and `false`, and rejects anything else rather than coercing it, the
 * way `Boolean('false')` returns `true`.
 *
 * @example
 * BooleanInputSchema().parse('on')      // true
 * BooleanInputSchema().parse('Nao')     // false
 * BooleanInputSchema().safeParse('yep') // invalid_value
 */
export const BooleanInputSchema = () =>
	z
		.unknown()
		.transform((value, context) => {
			if (value === undefined || value === null) {
				context.issues.push(issue('required', value))

				return z.NEVER
			}

			const parsed = read(value)

			if (parsed === undefined) {
				context.issues.push(issue('invalid_value', value))

				return z.NEVER
			}

			return parsed
		})
		.meta({
			description: 'Boolean accepted in form and query spellings.',
			example: true,
			...jsonSchema({
				type: 'boolean',
			}),
		})

/**
 * Checkbox field. An unchecked box is not submitted at all, so a missing or
 * blank value means `false` here instead of the `required` error that
 * `z.boolean()` raises for every unchecked box on the form.
 *
 * @example
 * CheckboxSchema().parse(undefined)  // false
 * CheckboxSchema().parse('on')       // true
 */
export const CheckboxSchema = () =>
	z
		.unknown()
		.transform((value, context) => {
			if (value === undefined || value === null || value === '') {
				return false
			}

			const parsed = read(value)

			if (parsed === undefined) {
				context.issues.push(issue('invalid_value', value))

				return z.NEVER
			}

			return parsed
		})
		.meta({
			description: 'Checkbox, defaulting to false when absent.',
			example: false,
			...jsonSchema({
				default: false,
				type: 'boolean',
			}),
		})

/**
 * Consent box that must be checked. Reports `must_accept` rather than the
 * `invalid_literal` that `z.literal(true)` produces, so the message shown next
 * to the terms checkbox can say what the user has to do.
 *
 * @example
 * MustAcceptSchema().safeParse(false)  // must_accept
 */
export const MustAcceptSchema = () =>
	z
		.unknown()
		.transform((value, context) => {
			const accepted = read(value)

			if (accepted !== true) {
				context.issues.push(issue('must_accept', value))

				return z.NEVER
			}

			return true as const
		})
		.meta({
			description: 'Consent that must be granted.',
			example: true,
			...jsonSchema({
				enum: [
					true,
				],
				type: 'boolean',
			}),
		})

/**
 * Yes, no, or not answered. Keeps "unanswered" distinct from "no", which a
 * plain boolean cannot represent and a default of `false` quietly destroys.
 *
 * @example
 * TriStateSchema().parse('')     // null
 * TriStateSchema().parse('nao')  // false
 */
export const TriStateSchema = () =>
	z
		.unknown()
		.transform((value, context) => {
			if (value === undefined || value === null || value === '') {
				return null
			}

			const parsed = read(value)

			if (parsed === undefined) {
				context.issues.push(issue('invalid_value', value))

				return z.NEVER
			}

			return parsed
		})
		.meta({
			description: 'Yes, no, or unanswered.',
			example: null,
			...jsonSchema({
				anyOf: [
					{
						type: 'boolean',
					},
					{
						type: 'null',
					},
				],
			}),
		})
