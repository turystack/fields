import z from 'zod'

import { CATALOGUE_CODE } from './impact.js'
import { assertComponentId, memoized, refuseRepeatedKey } from './shared.js'

/**
 * One caveat of a success, published as the named model `Warning`: a catalogue `code` (`billing.card_expires_soon`)
 * the client translates by prefix like an error's, and the values its
 * sentence interpolates as the other keys — strings, numbers, booleans or
 * `null`, the values a message format reads.
 *
 * @example
 * WarningSchema().parse({ code: 'billing.card_expires_soon', days: 5 })
 */
const buildWarning = (options?: {
	/** The component name; `Warning` by default. */
	id?: string
}) =>
	z
		.object({
			code: z.string().regex(CATALOGUE_CODE),
		})
		.catchall(
			z.union([
				z.string(),
				z.number(),
				z.boolean(),
				z.null(),
			]),
		)
		.meta({
			description: 'A caveat of a success, as a catalogue code.',
			example: {
				code: 'billing.card_expires_soon',
				days: 5,
			},
			id: assertComponentId(options?.id ?? 'Warning', 'WarningSchema'),
		})

const WARNINGS = new Map<string, ReturnType<typeof buildWarning>>()

/** One caveat's model, one instance per name. */
export const WarningSchema = (options?: {
	/** The component name; `Warning` by default. */
	id?: string
}) => memoized(WARNINGS, options?.id ?? 'Warning', () => buildWarning(options))

/**
 * A success that still has something to say (roadmap 37): the action was
 * done, and the person should know these. Nothing here blocks — what blocks is
 * an error, or `blocking` of an impact read. A response carries it as
 * `warnings`, an empty list when there is nothing to say; each code once
 * (`duplicate_item` on the repeat), since one caveat said twice is noise.
 *
 * @example
 * updateResponse = organizationResponse.extend({ warnings: WarningsSchema() })
 */
const buildWarnings = (options?: {
	/** The component name of the list; `Warnings` by default. */
	id?: string
	/** The component name of one caveat; `Warning` by default. */
	itemId?: string
}) =>
	z
		.array(
			WarningSchema({
				id: options?.itemId,
			}),
		)
		.superRefine((value, context) => {
			refuseRepeatedKey(value, (warning) => warning.code, 'code', context)
		})
		.meta({
			description: 'Caveats of a success; empty when there are none.',
			example: [
				{
					code: 'billing.card_expires_soon',
					days: 5,
				},
			],
			id: assertComponentId(options?.id ?? 'Warnings', 'WarningsSchema'),
		})

const WARNING_LISTS = new Map<string, ReturnType<typeof buildWarnings>>()

/** The list model, one instance per name. */
export const WarningsSchema = (options?: {
	/** The component name of the list; `Warnings` by default. */
	id?: string
	/** The component name of one caveat; `Warning` by default. */
	itemId?: string
}) =>
	memoized(
		WARNING_LISTS,
		`${options?.id ?? 'Warnings'}|${options?.itemId ?? 'Warning'}`,
		() => buildWarnings(options),
	)

/** One warning, as the API returns it. */
export type Warning = z.infer<ReturnType<typeof WarningSchema>>
