import z from 'zod'

import { issue } from '@/internal/issue.js'

/** The values a sliceable field takes: an enum's, or a boolean's as strings. */
type CountKeys = z.ZodEnum<Readonly<Record<string, string>>>

/** How the slices of a {@link CountsResponseSchema} relate to each other. */
export type CountsResponseOptions = {
	/**
	 * A row may count under more than one key — an overdue invoice is also an
	 * open one —, so the keys may sum past `total`. Default `false`: disjoint
	 * slices, a larger sum refused.
	 */
	overlapping?: boolean
}

/**
 * Response of `GET /{resources}/counts?by=<field>` (`CTL-13`): the numbers a
 * screen shows per slice of a list — a badge per status tab, a KPI card per
 * state — in one read, shaped as `countBy` of `@turystack/nestjs-database`
 * answers them under the `field` that was asked.
 *
 * - `field` is the literal field name, so several sliceable fields join in a
 *   `z.discriminatedUnion('field', …)` of one schema each
 * - `by` is keyed by every value of `values`, each a required key — zero
 *   included — so a consumer never reads a missing key as none; a key outside
 *   the set is refused. A boolean field passes `z.enum(['true', 'false'])`
 * - `total` is the rows matching every filter but the field's own, the "All"
 *   tab. A row whose field is NULL counts in it under no key, so the keys sum
 *   to at most `total`; a larger sum is refused as `out_of_range` on `total`
 *   (a runtime rule, absent from the JSON Schema)
 * - `overlapping: true` drops that sum rule and nothing else, for slices that
 *   cross (`open` and `overdue`); the type and the JSON Schema are the same
 *
 * The schema carries no `id`: the route contract names it, as it names a
 * paginated response — `CountsResponseSchema(...).meta({ id: 'OrderCounts' })`.
 *
 * @example
 * CountsResponseSchema('status', z.enum(['pending', 'paid', 'cancelled'])).parse({
 *   field: 'status', total: 42, by: { pending: 30, paid: 10, cancelled: 2 },
 * })
 */
export const CountsResponseSchema = <
	TField extends string,
	TValues extends CountKeys,
>(
	field: TField,
	values: TValues,
	{ overlapping = false }: CountsResponseOptions = {},
) => {
	const count = z.number().int().nonnegative()

	return z
		.object({
			by: z.record(values, count).meta({
				description: 'Rows per value of the field, every value a key.',
			}),
			field: z.literal(field).meta({
				description: 'The field the rows are counted by.',
			}),
			total: count.meta({
				description: 'Rows matching every filter but the field.',
			}),
		})
		.superRefine((value, context) => {
			if (overlapping) {
				return
			}

			const sum = Object.values<number>(value.by).reduce(
				(accumulated, current) => accumulated + current,
				0,
			)

			if (sum > value.total) {
				context.addIssue({
					...issue('out_of_range', value.total, {
						min: sum,
					}),
					path: [
						'total',
					],
				})
			}
		})
		.meta({
			description: 'Rows of a list per value of one field.',
			example: exampleOf(field, values.options),
		})
}

/** A consistent example: each value a count, the total their sum. */
const exampleOf = (field: string, keys: readonly string[]) => {
	const by = Object.fromEntries(
		keys.map((key, index) => [
			key,
			keys.length - index,
		]),
	)

	return {
		by,
		field,
		total: Object.values(by).reduce((sum, current) => sum + current, 0),
	}
}

/** One counts read, as the API returns it. */
export type CountsResponse<
	TField extends string = string,
	TValue extends string = string,
> = {
	by: Record<TValue, number>
	field: TField
	total: number
}
