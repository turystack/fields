import z from 'zod'

import { CATALOGUE_CODE } from './impact.js'
import { memoized } from './shared.js'

import { issue } from '@/internal/issue.js'

/**
 * A verb as `can` keys it: lowercase snake_case, like any wire value, letters
 * only — the same set `verbKey` of `@turystack/nestjs-server/contract` yields
 * from a path's verb (`CTL-7`: camelCase or kebab-case, no digit), so every key
 * `can` accepts is one some action route can reach.
 */
const VERB = /^[a-z]+(?:_[a-z]+)*$/

/**
 * Whether one action is open to this record right now — the named model
 * `Verdict`, one shape for every action of every record —, and why not when it is
 * not (`ARC-ERR-9`). The entity's own guard decides it — `verdicts` of
 * `@turystack/entity` runs the same `checkIfCan<Verb>()` the write runs — so
 * `reason` is the catalogue code the write would throw, and the screen shows
 * the sentence before the click that the error would show after it.
 *
 * `reason` is present exactly when `allowed` is false: an open action has
 * nothing to explain, and a closed one with no reason is the inert button with
 * no sentence beside it that the law forbids.
 *
 * @example
 * VerdictSchema().parse({ allowed: false, reason: 'order.already_shipped' })
 */
const buildVerdict = () =>
	z
		.object({
			allowed: z.boolean(),
			reason: z.string().regex(CATALOGUE_CODE).nullable(),
		})
		.superRefine((value, context) => {
			if (!value.allowed && value.reason === null) {
				context.addIssue({
					...issue('required', value.reason),
					path: [
						'reason',
					],
				})
			}

			if (value.allowed && value.reason !== null) {
				context.addIssue({
					...issue('invalid_value', value.reason),
					path: [
						'reason',
					],
				})
			}
		})
		.meta({
			description: 'Whether the action is open, and why not',
			example: {
				allowed: false,
				reason: 'order.already_shipped',
			},
			id: 'Verdict',
		})

const VERDICTS = new Map<string, ReturnType<typeof buildVerdict>>()

/** The one `Verdict` model ({@link buildVerdict}): the same instance on every call. */
export const VerdictSchema = () => memoized(VERDICTS, 'Verdict', buildVerdict)

/** One verdict, as the API returns it. */
export type Verdict = z.infer<ReturnType<typeof VerdictSchema>>

/**
 * The `can` of an item read: one {@link VerdictSchema} per action the item
 * offers, keyed by the verb as the wire spells it (`cancel`, `mark_paid`,
 * `delete`). The contract requires `can.<verb>` on the item's `GET` for every
 * action route declared `can: 'guarded'`.
 *
 * @throws when `verbs` is empty, repeats a verb or holds one that is not
 * snake_case letters (a digit included) — a `can` nobody can key is a
 * contract nobody can read.
 *
 * @example
 * orderSchema.pick({ order_id: true, status: true }).extend({
 *   can: CanSchema(['cancel', 'delete']),
 * })
 */
export const CanSchema = <
	const V extends readonly [
		string,
		...string[],
	],
>(
	verbs: V,
) => {
	if (verbs.length === 0) {
		throw new Error(
			'[CanSchema] lists no verb — an item with no action has no can',
		)
	}

	for (const verb of verbs) {
		const isSnakeCaseVerb = VERB.test(verb)

		if (!isSnakeCaseVerb) {
			throw new Error(
				`[CanSchema] '${verb}' is not a snake_case verb — key it as the wire spells it, letters and '_' only: 'mark_paid', not 'mark-paid', 'markPaid' or 'cancel2'`,
			)
		}
	}

	const distinctVerbCount = new Set(verbs).size

	if (distinctVerbCount !== verbs.length) {
		throw new Error(`[CanSchema] a verb is listed twice: ${verbs.join(', ')}`)
	}

	return z
		.object(
			Object.fromEntries(
				verbs.map((verb) => [
					verb,
					VerdictSchema(),
				]),
			) as {
				[K in V[number]]: ReturnType<typeof VerdictSchema>
			},
		)
		.meta({
			description:
				'Each action of this record, open or closed with its reason.',
		})
}
