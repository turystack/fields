import type z from 'zod'

import { type FieldIssueCode, issue } from '@/internal/issue.js'
import { isBlank } from '@/internal/sanitize.js'

/** A refinement ready to hand to `.superRefine()`. */
export type Refinement<T> = (value: T, context: z.RefinementCtx) => void

/** Any record-shaped payload a refinement can inspect. */
type Payload = Record<string, unknown>

const filled = (value: unknown): boolean => {
	if (value === undefined || value === null) {
		return false
	}

	if (typeof value === 'string') {
		const blank = isBlank(value)

		return !blank
	}

	const isList = Array.isArray(value)

	return !(isList && value.length === 0)
}

const report = (
	context: z.RefinementCtx,
	code: FieldIssueCode,
	path: string[],
	input: unknown,
	params?: Record<string, unknown>,
) => {
	context.addIssue({
		...issue(code, input, params),
		path,
	})
}

/**
 * Makes a field required only under a condition, and reports the error on that
 * field. Expressing the same rule in plain Zod means a discriminated union or
 * a raw `superRefine` whose issue lands on the object root, where no form
 * library can attach it to an input.
 *
 * @example
 * Schema.superRefine(RequiredIfRefine('phone', (value) => value.contact === 'phone'))
 */
export const RequiredIfRefine =
	<T extends Payload>(
		field: keyof T & string,
		when: (value: T) => boolean,
	): Refinement<T> =>
	(value, context) => {
		const applies = when(value)

		if (!applies) {
			return
		}

		const present = filled(value[field])

		if (!present) {
			report(
				context,
				'required_if_missing',
				[
					field,
				],
				value[field],
			)
		}
	}

/**
 * Requires at least one of a group of fields, reporting on every field in the
 * group so the form can highlight all of them instead of just the first.
 *
 * @example
 * Schema.superRefine(AtLeastOneOfRefine(['email', 'phone']))
 */
export const AtLeastOneOfRefine =
	<T extends Payload>(fields: readonly (keyof T & string)[]): Refinement<T> =>
	(value, context) => {
		const anyFilled = fields.some((field) => filled(value[field]))

		if (anyFilled) {
			return
		}

		for (const field of fields) {
			report(
				context,
				'at_least_one_required',
				[
					field,
				],
				value[field],
				{
					fields,
				},
			)
		}
	}

/**
 * Allows at most one of a group of fields to be filled in.
 *
 * @example
 * Schema.superRefine(MutuallyExclusiveRefine(['couponCode', 'giftCardId']))
 */
export const MutuallyExclusiveRefine =
	<T extends Payload>(fields: readonly (keyof T & string)[]): Refinement<T> =>
	(value, context) => {
		const used = fields.filter((field) => filled(value[field]))

		if (used.length <= 1) {
			return
		}

		for (const field of used) {
			report(
				context,
				'mutually_exclusive',
				[
					field,
				],
				value[field],
				{
					fields,
				},
			)
		}
	}

/**
 * Requires two fields to hold the same value, reporting on the confirmation
 * field. A bare `.refine()` puts the error on the object root, which leaves the
 * message floating above the form instead of under the field that is wrong.
 *
 * @example
 * Schema.superRefine(MatchFieldRefine('password', 'passwordConfirmation'))
 */
export const MatchFieldRefine =
	<T extends Payload>(
		field: keyof T & string,
		confirmation: keyof T & string,
		code: FieldIssueCode = 'password_mismatch',
	): Refinement<T> =>
	(value, context) => {
		if (value[field] !== value[confirmation]) {
			report(
				context,
				code,
				[
					confirmation,
				],
				value[confirmation],
			)
		}
	}

/**
 * Requires one date field to come no later than another, reporting on the end
 * field. Works on `YYYY-MM-DD` strings and on `Date` values alike.
 *
 * @example
 * Schema.superRefine(DateOrderRefine('startsOn', 'endsOn'))
 */
export const DateOrderRefine =
	<T extends Payload>(
		start: keyof T & string,
		end: keyof T & string,
	): Refinement<T> =>
	(value, context) => {
		const from = value[start]
		const to = value[end]

		const fromFilled = filled(from)

		if (!fromFilled) {
			return
		}

		const toFilled = filled(to)

		if (!toFilled) {
			return
		}

		const left = from instanceof Date ? from.getTime() : String(from)
		const right = to instanceof Date ? to.getTime() : String(to)

		if (left > right) {
			report(
				context,
				'date_out_of_order',
				[
					end,
				],
				to,
				{
					start,
				},
			)
		}
	}

/**
 * Requires the parts to add up to the declared total, compared as integers so
 * the check is not defeated by floating point: three lines of `33.33` do not
 * quietly fail against a total of `99.99`.
 *
 * @example
 * Schema.superRefine(SumEqualsRefine('items', 'total', (item) => item.amountCents))
 */
export const SumEqualsRefine =
	<T extends Payload, Item = unknown>(
		items: keyof T & string,
		total: keyof T & string,
		amountOf: (item: Item) => number,
	): Refinement<T> =>
	(value, context) => {
		const list = value[items]
		const expected = value[total]

		const isList = Array.isArray(list)

		if (!isList || typeof expected !== 'number') {
			return
		}

		const sum = list.reduce<number>(
			(carry, item) => carry + Math.round(amountOf(item as Item)),
			0,
		)

		const roundedExpected = Math.round(expected)

		if (sum !== roundedExpected) {
			report(
				context,
				'sum_mismatch',
				[
					total,
				],
				expected,
				{
					sum,
				},
			)
		}
	}
