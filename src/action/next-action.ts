import z from 'zod'

import {
	assertComponentId,
	assertNamedVariant,
	assertOrigins,
	EXTERNAL_LOCATION,
	idOf,
	type LocationOrigins,
	locationSchema,
	memoized,
	productLocation,
	runtimeLocationSchema,
	SNAKE_CASE_WORDS,
} from './shared.js'

/** Where a `redirect` may go besides a path of the app that asked. */
export type NextActionLocationOptions = {
	/**
	 * What a redirect may name in full besides a path: the origins of the
	 * product's other apps (`https://console.acme.com`, the OAuth callback a
	 * sign-in ends on) and native apps' private-use schemes in reverse-domain
	 * form (`br.com.acme.member:`, RFC 8252 7.1). Absent or empty, a redirect
	 * is a path only.
	 *
	 * - A list is fixed when the schema is built, checked then, and published
	 *   in the JSON Schema's `pattern`.
	 * - A function is called on every parse, for origins that are runtime
	 *   configuration behind a contract declared once: each list it returns is
	 *   checked on that parse (a bad entry throws), and the JSON Schema
	 *   publishes the generic rule — a path, an `http(s)` URL or a private-use
	 *   scheme — since the exact origins are not known when it is written.
	 */
	origins?: LocationOrigins
}

/** The name a step publishes under, when the project gives none. */
export const NEXT_ACTION_IDS = {
	challenge: 'ChallengeNextAction',
	external_link: 'ExternalLinkNextAction',
	redirect: 'RedirectNextAction',
} as const

/** What names a built-in step in the document. */
export type NextActionIdOption = {
	/**
	 * The component the step publishes as (PascalCase). Defaults to the
	 * built-in name ({@link NEXT_ACTION_IDS}). Two steps of one type that read
	 * differently in one document (a path-only redirect beside one with
	 * origins) need two names, or the document refuses the second.
	 */
	id?: string
}

/**
 * Go to a place in the product: a path of the app that asked
 * (`/organizations/setup` — never `//host`, `/\host` or a `\` anywhere), or
 * an absolute URL that starts exactly with one of `origins` — an `http(s)`
 * origin followed by the end, `/`, `?` or `#` (an OAuth callback of another
 * app), or a private-use scheme followed by `/`
 * (`br.com.acme.member:/callback?code=…`, a native app's callback). Any other
 * absolute URL is refused as `invalid_url`, so the server can never send the
 * browser somewhere it did not list. The client navigates there itself; it
 * never opens a new tab.
 *
 * Published as `RedirectNextAction` (or `id`), a named model the generated
 * client types the step by.
 *
 * @throws when a listed origin is neither a bare `http(s)` origin nor a
 * private-use scheme, or repeats — at build for a list, on the parse for a
 * function; or when `id` is no PascalCase name.
 */
const buildRedirectNextAction = (
	options?: NextActionLocationOptions & NextActionIdOption,
) => {
	const id = assertComponentId(
		options?.id ?? NEXT_ACTION_IDS.redirect,
		'RedirectNextActionSchema',
	)
	const origins = options?.origins ?? []
	const url =
		typeof origins === 'function'
			? runtimeLocationSchema(origins, 'RedirectNextActionSchema')
			: (() => {
					assertOrigins(origins, 'RedirectNextActionSchema')

					return locationSchema(productLocation(origins))
				})()

	return z
		.object({
			type: z.literal('redirect'),
			url,
		})
		.meta({
			description: 'Go to a place in the product.',
			example: {
				type: 'redirect',
				url: '/organizations/setup',
			},
			id,
		})
}

type RedirectNextAction = ReturnType<typeof buildRedirectNextAction>

const REDIRECTS = new Map<string, RedirectNextAction>()
const RUNTIME_REDIRECTS = new WeakMap<
	() => readonly string[],
	Map<string, RedirectNextAction>
>()

/**
 * The redirect step ({@link buildRedirectNextAction}), one instance per name
 * and origins: zod refuses two schemas under one `id` in one conversion.
 */
export const RedirectNextActionSchema = (
	options?: NextActionLocationOptions & NextActionIdOption,
): RedirectNextAction => {
	const id = options?.id ?? NEXT_ACTION_IDS.redirect
	const origins = options?.origins ?? []

	if (typeof origins === 'function') {
		const byId = RUNTIME_REDIRECTS.get(origins) ?? new Map()

		RUNTIME_REDIRECTS.set(origins, byId)

		return memoized(byId, id, () => buildRedirectNextAction(options))
	}

	return memoized(
		REDIRECTS,
		`${id}|${Array.isArray(origins) ? origins.join(' ') : String(origins)}`,
		() => buildRedirectNextAction(options),
	)
}

/**
 * Leave the product for a third-party page that hands the person back when
 * done — a payment provider's onboarding. `https` only; `expires_at` is when
 * the link stops working (`null` when it does not expire), so the client asks
 * for a new one instead of opening a dead page. Published as
 * `ExternalLinkNextAction` (or `id`).
 */
const buildExternalLinkNextAction = (options?: NextActionIdOption) =>
	z
		.object({
			expires_at: z.date().nullable(),
			type: z.literal('external_link'),
			url: locationSchema(EXTERNAL_LOCATION),
		})
		.meta({
			description: 'Open a third-party page that hands the person back.',
			example: {
				expires_at: '2026-12-08T18:00:00.000Z',
				type: 'external_link',
				url: 'https://connect.stripe.com/setup/e/acct_1Q/abc',
			},
			id: assertComponentId(
				options?.id ?? NEXT_ACTION_IDS.external_link,
				'ExternalLinkNextActionSchema',
			),
		})

const EXTERNAL_LINKS = new Map<
	string,
	ReturnType<typeof buildExternalLinkNextAction>
>()

/** The external-link step, one instance per name. */
export const ExternalLinkNextActionSchema = (options?: NextActionIdOption) =>
	memoized(EXTERNAL_LINKS, options?.id ?? NEXT_ACTION_IDS.external_link, () =>
		buildExternalLinkNextAction(options),
	)

/**
 * A verification the person completes before the action counts — a card's
 * 3-D Secure, a step-up. `kind` names it in snake_case (`three_d_secure`) so
 * the client picks its handler; `url` is the provider's page when it has one.
 * It carries no secret: what the provider's SDK needs is read from the
 * resource it verifies, under its own permission. Published as
 * `ChallengeNextAction` (or `id`).
 */
const buildChallengeNextAction = (options?: NextActionIdOption) =>
	z
		.object({
			expires_at: z.date().nullable(),
			kind: z.string().regex(SNAKE_CASE_WORDS),
			type: z.literal('challenge'),
			url: locationSchema(EXTERNAL_LOCATION).nullable(),
		})
		.meta({
			description: 'A verification to complete before the action counts.',
			example: {
				expires_at: null,
				kind: 'three_d_secure',
				type: 'challenge',
				url: 'https://hooks.stripe.com/3d_secure_2/hosted?payment_intent=pi_1',
			},
			id: assertComponentId(
				options?.id ?? NEXT_ACTION_IDS.challenge,
				'ChallengeNextActionSchema',
			),
		})

const CHALLENGES = new Map<
	string,
	ReturnType<typeof buildChallengeNextAction>
>()

/** The challenge step, one instance per name. */
export const ChallengeNextActionSchema = (options?: NextActionIdOption) =>
	memoized(CHALLENGES, options?.id ?? NEXT_ACTION_IDS.challenge, () =>
		buildChallengeNextAction(options),
	)

const BUILT_IN_TYPES = new Set(Object.keys(NEXT_ACTION_IDS))

/** A step a route can answer: an object discriminated by its own `type` literal. */
export type NextActionVariant = z.ZodObject<
	{
		type: z.ZodLiteral<string>
	} & z.ZodRawShape
>

/** @deprecated The name of {@link NextActionVariant} before 0.3.0 settled. */
export type NextActionExtension = NextActionVariant

/**
 * A step of the project's own, declared by the entity whose flow it belongs to
 * (`SeaSessionInspectionRequiredNextAction`, `type: 'inspection_required'`):
 * an object with `type` set to a snake_case literal no built-in step uses, the
 * fields the step needs, and a name of its own — the entity's name first
 * (`SCH-5`), so the document and the generated client type it.
 *
 * @throws when `type` is not snake_case letters or is a built-in step's, when
 * `shape` redeclares `type`, or when `id` is no PascalCase name.
 *
 * @example
 * export const seaSessionInspectionRequiredNextActionSchema = NextActionVariantSchema(
 *   'inspection_required',
 *   { inspection_id: PrefixedIdSchema('ins') },
 *   { id: 'SeaSessionInspectionRequiredNextAction', description: 'Inspect the gear before the session ends.' },
 * )
 */
export const NextActionVariantSchema = <
	const T extends string,
	S extends z.ZodRawShape = {},
>(
	type: T,
	shape: S,
	options: {
		description?: string
		example?: Record<string, unknown>
		id: string
	},
) => {
	const id = assertComponentId(options?.id, 'NextActionVariantSchema')
	const isSnakeCaseType =
		typeof type === 'string' && SNAKE_CASE_WORDS.test(type)

	if (!isSnakeCaseType) {
		throw new Error(
			`[NextActionVariantSchema] the step type '${String(type)}' is not snake_case letters`,
		)
	}

	if (BUILT_IN_TYPES.has(type)) {
		throw new Error(
			`[NextActionVariantSchema] '${type}' is a built-in step — use its own factory (RedirectNextActionSchema, ExternalLinkNextActionSchema, ChallengeNextActionSchema)`,
		)
	}

	if ('type' in shape) {
		throw new Error(
			"[NextActionVariantSchema] 'shape' redeclares 'type' — the type is the literal the factory was given",
		)
	}

	return z
		.object({
			...shape,
			type: z.literal(type),
		})
		.meta({
			description: options.description ?? `The next step: ${type}.`,
			...(options.example
				? {
						example: options.example,
					}
				: {}),
			id,
		})
}

/**
 * The next step a route can answer (roadmap 37), built from exactly the steps
 * that route can reach — never a generic union of every step a product knows:
 * a sign-in answers `redirect` only, a payment that may ask for 3-D Secure
 * answers `redirect | challenge`. The client then handles, and its generated
 * type names, only what can arrive.
 *
 * - one step: the step itself, under its own name
 *   (`NextActionSchema([RedirectNextActionSchema()])` is `RedirectNextAction`)
 * - more: a union discriminated by `type`, published under `id`, each step a
 *   named model in its `mapping`
 *
 * Every step is named (`.meta({ id })`): the built-in factories name theirs,
 * a project's comes from {@link NextActionVariantSchema}. A response carries
 * the step as `next_action`, present only when there is one — `.optional()`,
 * never `null`: a flow that ends there leaves the key out.
 *
 * @throws when no step is given, a step has no id or no snake_case `type`
 * literal, two steps share a type, or a union of several has no `id`.
 *
 * @example
 * const paymentNextActionSchema = NextActionSchema(
 *   [RedirectNextActionSchema(), ChallengeNextActionSchema()],
 *   { id: 'PaymentNextAction' },
 * )
 * paymentResponse = paymentSchema.pick({ … }).extend({ next_action: paymentNextActionSchema.optional() })
 */
export function NextActionSchema<const V extends NextActionVariant>(
	variants: readonly [
		V,
	],
	options?: {
		description?: string
		id?: string
	},
): V
export function NextActionSchema<
	const V extends readonly [
		NextActionVariant,
		NextActionVariant,
		...NextActionVariant[],
	],
>(
	variants: V,
	options: {
		description?: string
		id: string
	},
): z.ZodDiscriminatedUnion<
	[
		...V,
	]
>
export function NextActionSchema(
	variants: readonly NextActionVariant[],
	options?: {
		description?: string
		id?: string
	},
): z.ZodType {
	const isList = Array.isArray(variants)

	if (!isList || variants.length === 0) {
		throw new Error(
			'[NextActionSchema] lists no step — name the steps this route can answer: NextActionSchema([RedirectNextActionSchema()])',
		)
	}

	const seen = new Set<string>()

	for (const variant of variants) {
		const type = variant?.shape?.type?.value
		const isSnakeCaseType =
			typeof type === 'string' && SNAKE_CASE_WORDS.test(type)

		if (!isSnakeCaseType) {
			throw new Error(
				`[NextActionSchema] a step's type '${String(type)}' is not a snake_case literal`,
			)
		}

		if (seen.has(type)) {
			throw new Error(`[NextActionSchema] the step '${type}' is listed twice`)
		}

		seen.add(type)
		assertNamedVariant(variant, 'NextActionSchema', type)
	}

	const [only] = variants

	if (variants.length === 1 && only) {
		const onlyId = idOf(only)
		const renamed = options?.id !== undefined && options.id !== onlyId

		if (renamed) {
			throw new Error(
				`[NextActionSchema] one step is that step itself, '${onlyId}' — name it on its factory (RedirectNextActionSchema({ id: '${options?.id}' })), not here`,
			)
		}

		return only
	}

	const id = assertComponentId(options?.id, 'NextActionSchema')

	return z
		.discriminatedUnion(
			'type',
			variants as unknown as [
				NextActionVariant,
				...NextActionVariant[],
			],
		)
		.meta({
			description:
				options?.description ?? 'The next step of the flow, one of these.',
			id,
		})
}

/** One built-in next step, as the API returns it. */
export type NextAction =
	| z.infer<ReturnType<typeof ChallengeNextActionSchema>>
	| z.infer<ReturnType<typeof ExternalLinkNextActionSchema>>
	| z.infer<ReturnType<typeof RedirectNextActionSchema>>
