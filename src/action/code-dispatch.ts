import z from 'zod'

import { assertComponentId, assertSnakeCaseSet, memoized } from './shared.js'

import { issue } from '@/internal/issue.js'

/** The channels a one-time code travels by when a project names none. */
export const CODE_DISPATCH_CHANNELS = [
	'email',
	'whatsapp',
	'sms',
] as const

type Channels = readonly [
	string,
	...string[],
]

function pascalOf(word: string): string {
	return word
		.split('_')
		.map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
		.join('')
}

/**
 * The name a dispatch publishes under when the project gives none:
 * `CodeDispatch` for the default channels, else the channels it holds in
 * front — `['email']` is `EmailCodeDispatch`, `['email', 'whatsapp']` is
 * `EmailAndWhatsappCodeDispatch` —, so two routes that send by different
 * channels never claim one name with two shapes.
 */
export function codeDispatchIdOf(channels: readonly string[]): string {
	const isDefault =
		channels.length === CODE_DISPATCH_CHANNELS.length &&
		CODE_DISPATCH_CHANNELS.every(
			(channel, index) => channels[index] === channel,
		)

	return isDefault
		? 'CodeDispatch'
		: `${channels.map(pascalOf).join('And')}CodeDispatch`
}

/**
 * What a route that sent a one-time code answers (roadmap 37) — never a bare
 * `{ sent: true }`, which tells the screen nothing it can show:
 *
 * - `channel` — how it went, one of the project's channels (default
 *   {@link CODE_DISPATCH_CHANNELS})
 * - `destination` — where it went, already masked by the server
 *   (`a***@example.com`, `+55 •• •••• 4321`); `null` when saying it would tell
 *   who has an account
 * - `expires_at` — when the code stops working
 * - `resend_available_at` — the earliest instant a new code may be asked for;
 *   the client counts "Resend in Xs" down from it instead of guessing the
 *   server's limit. An instant after `expires_at` is refused as
 *   `date_out_of_order`: a code would die before it could be replaced
 *
 * Each route declares the channels it can send by, and the dispatch is a
 * named model ({@link codeDispatchIdOf}, or `options.id`), so the generated
 * client types what the screen reads.
 *
 * @throws when `channels` is empty, repeats a channel or holds one that is not
 * snake_case letters, or when `id` is no PascalCase name.
 *
 * @example
 * requestCodeResponse = CodeDispatchSchema()
 * CodeDispatchSchema(['email']).parse({
 *   channel: 'email', destination: 'a***@example.com',
 *   expires_at: new Date('2026-12-08T18:10:00Z'),
 *   resend_available_at: new Date('2026-12-08T18:01:00Z'),
 * })
 */
const buildCodeDispatch = <
	const C extends Channels = typeof CODE_DISPATCH_CHANNELS,
>(
	channels: C = CODE_DISPATCH_CHANNELS as unknown as C,
	options?: {
		description?: string
		id?: string
	},
) => {
	assertSnakeCaseSet(channels, 'CodeDispatchSchema', 'channel')

	const id = assertComponentId(
		options?.id ?? codeDispatchIdOf(channels),
		'CodeDispatchSchema',
	)

	return z
		.object({
			channel: z.enum(channels),
			destination: z.string().min(1).nullable(),
			expires_at: z.date(),
			resend_available_at: z.date(),
		})
		.superRefine((value, context) => {
			const resendAfterExpiry =
				value.resend_available_at.getTime() > value.expires_at.getTime()

			if (resendAfterExpiry) {
				context.addIssue({
					...issue('date_out_of_order', value.resend_available_at),
					path: [
						'resend_available_at',
					],
				})
			}
		})
		.meta({
			description:
				options?.description ??
				'A one-time code was sent: how, where, until when, and when it may be sent again.',
			example: {
				channel: channels[0],
				// The example reads like the first channel's destination.
				destination:
					channels[0] === 'email' ? 'a***@example.com' : '+55 •• •••• 4321',
				expires_at: '2026-12-08T18:10:00.000Z',
				resend_available_at: '2026-12-08T18:01:00.000Z',
			},
			id,
		})
}

const DISPATCHES = new Map<
	string,
	{
		schema: ReturnType<typeof buildCodeDispatch>
		signature: string
	}
>()

/**
 * The code dispatch ({@link buildCodeDispatch}), one instance per name: zod
 * refuses two schemas under one `id` in one conversion, so the same name
 * asked again answers the same instance, and asked with other channels (or
 * the same in another order) or another description is refused — give that
 * one its own `id`.
 *
 * @throws as {@link buildCodeDispatch}, or when the name is taken by a
 * dispatch with other channels or another description.
 */
export const CodeDispatchSchema = <
	const C extends Channels = typeof CODE_DISPATCH_CHANNELS,
>(
	channels: C = CODE_DISPATCH_CHANNELS as unknown as C,
	options?: {
		description?: string
		id?: string
	},
): ReturnType<typeof buildCodeDispatch<C>> => {
	const id = options?.id ?? codeDispatchIdOf(channels)
	const signature = JSON.stringify([
		channels,
		options?.description ?? null,
	])
	const cached = DISPATCHES.get(id)

	if (cached && cached.signature !== signature) {
		throw new Error(
			`[CodeDispatchSchema] the name '${id}' already holds a dispatch with other channels or another description — give this one its own id`,
		)
	}

	if (cached) {
		return cached.schema as ReturnType<typeof buildCodeDispatch<C>>
	}

	const schema = buildCodeDispatch(channels, {
		...options,
		id,
	})

	DISPATCHES.set(id, {
		schema,
		signature,
	})

	return schema as ReturnType<typeof buildCodeDispatch<C>>
}

/** A code dispatch, as the API returns it. */
export type CodeDispatch<C extends string = string> = {
	channel: C
	destination: string | null
	expires_at: Date
	resend_available_at: Date
}
