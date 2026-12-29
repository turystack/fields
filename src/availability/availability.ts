import z from 'zod'

import { RequiredStringSchema } from '@/text/index.js'

type Names = readonly [
	string,
	...string[],
]

/** The exception a write throws for a value in use: a class carrying its catalogue code. */
export type AvailabilityRefusal<Code extends string = string> =
	(new () => Error) & {
		readonly code: Code
	}

export type AvailabilityOptions = {
	/** The value the documentation shows. Default `northwind`. */
	example?: string
}

const DEFAULT_EXAMPLE = 'northwind'

/** The longest value a unique field takes: an e-mail at its limit. */
const MAX_LENGTH = 320

/**
 * Query of `GET /{resources}/availability`: which unique field is asked about,
 * among the ones the route declares, and the value the person typed. The value
 * is only required and bounded here — the shape of a slug or a phone is judged
 * by the write.
 *
 * @example
 * AvailabilityQuerySchema(['slug', 'email']).parse({ field: 'slug', value: 'northwind' })
 */
export const AvailabilityQuerySchema = <const TFields extends Names>(
	fields: TFields,
	{ example = DEFAULT_EXAMPLE }: AvailabilityOptions = {},
) =>
	z.object({
		field: z.enum(fields).meta({
			description: 'Unique field being checked',
			example: fields[0],
		}),
		value: RequiredStringSchema({
			max: MAX_LENGTH,
		}).meta({
			description: 'Value the person typed',
			example,
		}),
	})

/**
 * Response of the same route. A value in use is no error: the read answers
 * `available: false` with the code and the message the write would refuse it
 * with, so the form shows one sentence whichever comes first.
 *
 * @example
 * AvailabilityResponseSchema(['slug'], ['organization.slug_taken'])
 */
export const AvailabilityResponseSchema = <
	const TFields extends Names,
	const TCodes extends Names,
>(
	fields: TFields,
	codes: TCodes,
	{ example = DEFAULT_EXAMPLE }: AvailabilityOptions = {},
) =>
	z.object({
		available: z.boolean().meta({
			description: 'Whether the value is free',
			example: true,
		}),
		field: z.enum(fields).meta({
			description: 'Field checked',
			example: fields[0],
		}),
		reason: z
			.object({
				code: z.enum(codes).meta({
					description: 'Code the write answers for this value',
					example: codes[0],
				}),
				message: z.string().meta({
					description: 'Message of the code',
					example: 'Slug taken',
				}),
			})
			.optional()
			.meta({
				description: 'Why the value is not free; absent when it is',
			}),
		value: z.string().meta({
			description: 'Value checked',
			example,
		}),
	})

/** What an availability read answers. */
export type Availability<
	TField extends string = string,
	TCode extends string = string,
> = {
	available: boolean
	field: TField
	reason?: {
		code: TCode
		message: string
	}
	value: string
}

/**
 * The answer for one value: free with no refusal, in use with the exception
 * the write would throw.
 *
 * @example
 * availabilityOf({ field: 'slug', value: 'northwind' }, SlugTakenException)
 */
export function availabilityOf<
	TField extends string,
	TCode extends string = never,
>(
	{
		field,
		value,
	}: {
		field: TField
		value: string
	},
	refusal?: AvailabilityRefusal<TCode>,
): Availability<TField, TCode> {
	if (refusal === undefined) {
		return {
			available: true,
			field,
			value,
		}
	}

	return {
		available: false,
		field,
		reason: {
			code: refusal.code,
			message: new refusal().message,
		},
		value,
	}
}

/**
 * The exception a verdict of the domain names, among the ones the read
 * declares; none for a free value.
 *
 * @throws when the verdict carries a reason the read does not declare: answering
 * it as free would promise a value the write refuses.
 */
export function refusalOf<
	const TRefusals extends readonly AvailabilityRefusal[],
>(
	verdict: {
		reason: string | null
	},
	refusals: TRefusals,
): TRefusals[number] | undefined {
	if (verdict.reason === null) {
		return undefined
	}

	const refusal = refusals.find(({ code }) => code === verdict.reason)

	if (refusal === undefined) {
		throw new Error(
			`[refusalOf] '${verdict.reason}' is not among the refusals of this read: ${refusals.map(({ code }) => code).join(', ')}`,
		)
	}

	return refusal
}
