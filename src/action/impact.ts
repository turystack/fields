import z from 'zod'

import { memoized } from './shared.js'

import { issue } from '@/internal/issue.js'

/** Most sampled items an impact read may carry per kind. */
export const ACTION_IMPACT_SAMPLE_MAX = 20

/** A catalogue code: `<module>.<name>`, snake_case, e.g. `billing.open_invoice`. */
export const CATALOGUE_CODE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/

/**
 * Refuses a repeated key in a list: a second entry for one kind, one blocker or
 * one sampled record would count it twice in the confirmation. The issue sits
 * on the repeated entry's key, `first` naming the entry it repeats.
 */
function refuseRepeated<T>(
	items: readonly T[],
	keyOf: (item: T) => string,
	path: (string | number)[],
	field: string,
	context: z.RefinementCtx,
): void {
	const seen = new Map<string, number>()

	items.forEach((item, index) => {
		const key = keyOf(item)
		const first = seen.get(key)

		if (first === undefined) {
			seen.set(key, index)

			return
		}

		context.addIssue({
			...issue('duplicate_item', key, {
				first,
			}),
			path: [
				...path,
				index,
				field,
			],
		})
	})
}

const ImpactSampleSchema = z
	.object({
		id: z.string().min(1),
		label: z.string().min(1),
	})
	.meta({
		description: 'One affected record, named for the reader.',
		example: {
			id: '018f6d3c-9f7a-7c3a-8f1e-2b6d5a4c3b2a',
			label: 'Atlas',
		},
		id: 'ActionImpactSample',
	})

const ImpactedSchema = z
	.object({
		count: z.int().min(0),
		kind: z.string().min(1),
		sample: z.array(ImpactSampleSchema).max(ACTION_IMPACT_SAMPLE_MAX),
	})
	.superRefine((value, context) => {
		refuseRepeated(
			value.sample,
			(sample) => sample.id,
			[
				'sample',
			],
			'id',
			context,
		)

		if (value.count < value.sample.length) {
			context.addIssue({
				...issue('out_of_range', value.count, {
					min: value.sample.length,
				}),
				path: [
					'count',
				],
			})
		}
	})
	.meta({
		description: 'Records of one kind the action reaches besides its target.',
		example: {
			count: 150,
			kind: 'organization',
			sample: [],
		},
		id: 'ActionImpacted',
	})

const BlockingSchema = z
	.object({
		code: z.string().regex(CATALOGUE_CODE),
		count: z.int().min(1),
	})
	.meta({
		description: 'Something that forbids the action, as a catalogue code.',
		example: {
			code: 'billing.open_invoice',
			count: 1,
		},
		id: 'ActionImpactBlocking',
	})

/**
 * Response of `GET /{resources}/{id}/impact?action=<verb>`: what an action
 * reaches before anyone confirms it (ARC-CON-11). Each product computes it in
 * its own use-case; this schema only fixes the shape every confirmation reads.
 *
 * - `impacted` is the radius: a true `count` per kind plus at most
 *   `ACTION_IMPACT_SAMPLE_MAX` sampled records, never the whole set. A count
 *   below the sample length is refused, because the count is the total; so is
 *   a kind listed twice, or one record sampled twice within a kind
 *   (`duplicate_item`), since either would be counted twice
 * - `blocking` lists what forbids the action outright, by catalogue code, so
 *   the client translates it by prefix like any other error — each code once
 * - `notice` is the one alert line for an action that only blocks the entity
 *   itself and reaches nothing else
 * - `reversible: false` is what turns the confirmation into an acknowledged one
 *
 * Published as the named model `ActionImpact` (its parts `ActionImpacted`,
 * `ActionImpactSample`, `ActionImpactBlocking`): one shape for every action,
 * so one generated type reads every confirmation.
 *
 * @example
 * ActionImpactSchema().parse({
 *   action: 'archive', reversible: false, notice: null,
 *   impacted: [{ kind: 'project', count: 34, sample: [{ id: 'p_1', label: 'Atlas' }] }],
 *   blocking: [{ code: 'billing.open_invoice', count: 1 }],
 * })
 */
const buildActionImpact = () =>
	z
		.object({
			action: z.string().min(1),
			blocking: z.array(BlockingSchema),
			impacted: z.array(ImpactedSchema),
			notice: z.string().min(1).nullable(),
			reversible: z.boolean(),
		})
		.superRefine((value, context) => {
			refuseRepeated(
				value.impacted,
				(impacted) => impacted.kind,
				[
					'impacted',
				],
				'kind',
				context,
			)
			refuseRepeated(
				value.blocking,
				(blocking) => blocking.code,
				[
					'blocking',
				],
				'code',
				context,
			)
		})
		.meta({
			description: 'What an action reaches, read before it is confirmed.',
			example: {
				action: 'cancel',
				blocking: [],
				impacted: [],
				notice: 'The subscription stops renewing at the end of the period.',
				reversible: true,
			},
			id: 'ActionImpact',
		})

const ACTION_IMPACTS = new Map<string, ReturnType<typeof buildActionImpact>>()

/** The one `ActionImpact` model: the same instance on every call. */
export const ActionImpactSchema = () =>
	memoized(ACTION_IMPACTS, 'ActionImpact', buildActionImpact)

/** The impact read of one action, as the API returns it. */
export type ActionImpact = z.infer<ReturnType<typeof ActionImpactSchema>>
