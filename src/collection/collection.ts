import z from 'zod'

import { issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { isBlank } from '@/internal/sanitize.js'

export type RequiredArrayOptions = {
	/** Largest accepted length. */
	max?: number
	/** Smallest accepted length. Default `1`. */
	min?: number
}

/** An entry a list keeps: neither missing nor blank text. */
function isPresentEntry(entry: unknown): boolean {
	if (entry === undefined || entry === null) {
		return false
	}

	if (typeof entry !== 'string') {
		return true
	}

	const blank = isBlank(entry)

	return !blank
}

/**
 * List that must carry at least one real item. Blank strings are dropped
 * before the length is measured, because a form that renders three inputs
 * submits `['a', '', '']` and `z.array(...).min(1)` counts that as three.
 * An empty list reports `empty_list`, not `too_small`.
 *
 * @example
 * RequiredArraySchema(z.string()).parse(['a', '  ', ''])  // ['a']
 * RequiredArraySchema(z.string()).safeParse([])           // empty_list
 */
export const RequiredArraySchema = <T extends z.ZodTypeAny>(
	item: T,
	options?: RequiredArrayOptions,
) => {
	const { max, min = 1 } = options ?? {}

	return z.preprocess(
		(value) => {
			const isList = Array.isArray(value)

			return isList ? value.filter(isPresentEntry) : value
		},
		z
			.array(item)
			.superRefine((value, context) => {
				if (value.length === 0) {
					context.addIssue(issue('empty_list', value))

					return
				}

				if (value.length < min) {
					context.addIssue(
						issue('too_short', value, {
							min,
						}),
					)
				}

				if (max !== undefined && value.length > max) {
					context.addIssue(
						issue('too_long', value, {
							max,
						}),
					)
				}
			})
			.meta({
				description: 'Non-empty list.',
				example: [],
				...jsonSchema({
					maxItems: max,
					minItems: Math.max(min, 1),
				}),
			}),
	)
}

/**
 * List whose items must be distinct. Reports the duplicate at its own index,
 * so a form can highlight the offending row instead of the whole list, and
 * compares by a key when the items are objects.
 *
 * @example
 * UniqueArraySchema(z.string()).safeParse(['a', 'a'])                    // duplicate_item at [1]
 * UniqueArraySchema(Guest, (guest) => guest.email).safeParse(guests)     // compares by email
 */
export const UniqueArraySchema = <T extends z.ZodTypeAny>(
	item: T,
	by?: (value: z.infer<T>) => unknown,
) =>
	z
		.array(item)
		.superRefine((value, context) => {
			const seen = new Map<unknown, number>()

			value.forEach((entry, index) => {
				const key = by ? by(entry) : entry
				const first = seen.get(key)

				if (first === undefined) {
					seen.set(key, index)

					return
				}

				context.addIssue({
					...issue('duplicate_item', entry, {
						first,
					}),
					path: [
						index,
					],
				})
			})
		})
		.meta({
			description: 'List without duplicates.',
			example: [],
			// With `by`, uniqueness is decided by a key function, which no
			// keyword expresses, so `uniqueItems` is published only without it.
			...jsonSchema({
				uniqueItems: by === undefined ? true : undefined,
			}),
		})

/**
 * Object that must carry at least one defined property. Guards `PATCH` bodies:
 * a schema of optional fields accepts `{}`, and the handler then issues an
 * `UPDATE` with nothing to set.
 *
 * @example
 * NonEmptyObjectSchema(UpdateUser).safeParse({})  // empty_object
 */
export const NonEmptyObjectSchema = <T extends z.ZodTypeAny>(shape: T) =>
	shape
		.superRefine((value: unknown, context: z.RefinementCtx) => {
			let defined = false

			if (typeof value === 'object' && value !== null) {
				defined = Object.values(value).some((entry) => entry !== undefined)
			}

			if (!defined) {
				context.addIssue(issue('empty_object', value))
			}
		})
		// JSON has no `undefined`: a property that is present has a value.
		.meta(
			jsonSchema({
				minProperties: 1,
			}),
		)
