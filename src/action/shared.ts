import z from 'zod'

import { check, issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'

/**
 * A kind, a channel or a step type as the wire spells it: lowercase
 * snake_case, letters only — the same grammar `CanSchema` keys a verb with, so
 * a value a project declares is one a client can key a route or a message by.
 */
export const SNAKE_CASE_WORDS = /^[a-z]+(?:_[a-z]+)*$/

/**
 * A path of the product: one `/` followed by anything but a second `/` or a
 * `\`, and no `\` anywhere. A browser resolves `//host` and `/\host` (and
 * `/\/host`) against another origin, so neither is a path; with no scheme
 * either, `javascript:` and `data:` never reach a link.
 */
export const PATH_LOCATION = /^\/(?![/\\])[^\s\\]*$/

const PATH_SOURCE = PATH_LOCATION.source.slice(1, -1)

/** A third-party page the browser leaves the product for: `https` only, no `\`. */
export const EXTERNAL_LOCATION = /^https:\/\/[^\s/\\]+[^\s\\]*$/

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

/**
 * A native app's private-use URI scheme in reverse-domain form, as RFC 8252
 * 7.1 asks it to register — `br.com.acme.member:`: lowercase labels
 * joined by at least one `.`, ending in `:`. The dot is what keeps a bare
 * `javascript:` or `data:` from ever being listed as one.
 */
export const PRIVATE_SCHEME = /^[a-z][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+:$/

const PRIVATE_SCHEME_SOURCE = PRIVATE_SCHEME.source.slice(1, -2)

function isHttpOrigin(origin: string): boolean {
	let parsed: URL | undefined

	try {
		parsed = new URL(origin)
	} catch {
		parsed = undefined
	}

	const isHttp =
		parsed !== undefined &&
		(parsed.protocol === 'https:' || parsed.protocol === 'http:')

	return isHttp && parsed?.origin === origin
}

/**
 * Checks the origins a redirect may name besides a path, listed once each:
 * an `http(s)` origin as `URL` spells it — scheme, host and port, no path, no
 * trailing `/`, no credentials — or a native app's private-use scheme in
 * reverse-domain form ({@link PRIVATE_SCHEME}, `br.com.acme.member:`).
 *
 * @throws when an entry is neither, or repeats.
 */
export function assertOrigins(
	origins: readonly string[],
	factory: string,
): void {
	const seen = new Set<string>()

	for (const origin of origins) {
		const isAllowedEntry =
			typeof origin === 'string' &&
			(PRIVATE_SCHEME.test(origin) || isHttpOrigin(origin))

		if (!isAllowedEntry) {
			throw new Error(
				`[${factory}] '${String(origin)}' is not an http(s) origin nor a private-use scheme — write an origin as scheme, host and port with nothing after ('https://console.acme.com'), and a native app's scheme in reverse-domain form ending in ':' ('br.com.acme.member:')`,
			)
		}

		const isRepeated = seen.has(origin)

		if (isRepeated) {
			throw new Error(`[${factory}] the origin '${origin}' is listed twice`)
		}

		seen.add(origin)
	}
}

/**
 * A place in the product: a path ({@link PATH_LOCATION}) or, when `origins`
 * lists them, an absolute URL that starts exactly with one of them. An
 * `http(s)` origin is followed by the end, a `/`, a `?` or a `#`, so
 * `https://app.acme.com.evil.com` and `https://app.acme.com@evil.com` never
 * pass for `https://app.acme.com`; a private-use scheme is followed by a `/`
 * (`br.com.acme.member:/callback?code=…`), so `br.com.acme.member.evil:` never
 * passes for `br.com.acme.member:`. With no `origins`, a path only.
 */
export function productLocation(origins: readonly string[] = []): RegExp {
	if (origins.length === 0) {
		return PATH_LOCATION
	}

	const schemes = origins.filter((origin) => origin.endsWith(':'))
	const hosts = origins.filter((origin) => !origin.endsWith(':'))
	const alternatives = [
		PATH_SOURCE,
	]

	if (hosts.length > 0) {
		alternatives.push(
			`(?:${hosts.map(escapeRegExp).join('|')})(?:[/?#][^\\s\\\\]*)?`,
		)
	}

	if (schemes.length > 0) {
		alternatives.push(
			`(?:${schemes.map(escapeRegExp).join('|')})\\/[^\\s\\\\]*`,
		)
	}

	return new RegExp(`^(?:${alternatives.join('|')})$`)
}

/**
 * Any place a redirect could name, whatever origins a runtime allows: a path,
 * an absolute `http(s)` URL with no credentials, or a private-use scheme in
 * reverse-domain form followed by a `/`. It is what a contract publishes when
 * its origins are read at runtime (`origins` as a function): the
 * document keeps refusing `//host`, `/\host`, `javascript:` and `data:`, and
 * the server checks the exact origin on every parse.
 */
export const ANY_PRODUCT_LOCATION = new RegExp(
	`^(?:${PATH_SOURCE}|https?:\\/\\/[^\\s/\\\\?#@]+(?:[/?#][^\\s\\\\]*)?|${PRIVATE_SCHEME_SOURCE}:\\/[^\\s\\\\]*)$`,
)

/** The origins of a redirect: a fixed list, or one read on every parse. */
export type LocationOrigins = readonly string[] | (() => readonly string[])

/**
 * A place in the product whose origins a function returns on every parse —
 * configuration only known at runtime behind a contract declared once. Each
 * list it returns is checked like a fixed one ({@link assertOrigins}), and a
 * bad one throws on that parse instead of letting a URL through; the rule is
 * compiled again only when the list changes. The JSON Schema publishes
 * {@link ANY_PRODUCT_LOCATION}, since the exact origins are not known when the
 * document is written.
 */
export const runtimeLocationSchema = (
	resolve: () => readonly string[],
	factory: string,
) => {
	let lastKey: string | undefined
	let lastPattern: RegExp = PATH_LOCATION

	const patternOf = (): RegExp => {
		const origins = resolve()
		const key = Array.isArray(origins) ? origins.join('\n') : undefined

		if (key !== undefined && key === lastKey) {
			return lastPattern
		}

		if (!Array.isArray(origins)) {
			throw new Error(
				`[${factory}] the origins function returned ${String(origins)} — it must return a list (empty for a path only)`,
			)
		}

		assertOrigins(origins, factory)
		lastPattern = productLocation(origins)
		lastKey = key

		return lastPattern
	}

	return z
		.string()
		.refine((value) => patternOf().test(value), check('invalid_url'))
		.meta(
			jsonSchema({
				pattern: ANY_PRODUCT_LOCATION.source,
				type: 'string',
			}),
		)
}

/**
 * One schema per name: a family factory called twice with the same arguments
 * answers the same instance. Zod refuses two different schemas under one `id`
 * in one conversion (`CanSchema` holds a `Verdict` per verb), and the
 * document names each model once.
 */
export function memoized<T>(
	cache: Map<string, T>,
	key: string,
	build: () => T,
): T {
	const cached = cache.get(key)

	if (cached !== undefined) {
		return cached
	}

	const built = build()

	cache.set(key, built)

	return built
}

/** A component name as an OpenAPI document publishes it: PascalCase letters and digits. */
export const COMPONENT_ID = /^[A-Z][A-Za-z0-9]*$/

/**
 * The name a schema publishes under: its own `.meta({ id })`, else the one of
 * the schema it was cloned from. `.meta({ description })` on a named schema
 * returns a clone with no id of its own, which the JSON Schema writes as a
 * `$ref` to the original — still the named model, re-described.
 */
export function idOf(schema: z.core.$ZodType): string | undefined {
	let current: z.core.$ZodType | undefined = schema

	while (current) {
		const id = z.globalRegistry.get(current)?.id

		if (typeof id === 'string') {
			return id
		}

		current = current._zod.parent
	}

	return undefined
}

/**
 * Refuses an `id` that is no PascalCase component name — the name a generated
 * client gives the type (`RedirectNextAction`, `OrganizationRequiredActions`).
 */
export function assertComponentId(id: unknown, factory: string): string {
	const isComponentId = typeof id === 'string' && COMPONENT_ID.test(id)

	if (!isComponentId) {
		throw new Error(
			`[${factory}] '${String(id)}' is no component name — an id is PascalCase letters and digits, the name the OpenAPI document and the generated client give the type ('SeaSessionInspectionRequiredNextAction')`,
		)
	}

	return id
}

/**
 * Refuses a variant handed to a union factory with no `.meta({ id })`: an
 * anonymous variant is written in place in the document, and the generated
 * client has no type to name the step by.
 */
export function assertNamedVariant(
	variant: z.core.$ZodType,
	factory: string,
	label: string,
): string {
	const id = idOf(variant)

	if (id === undefined) {
		throw new Error(
			`[${factory}] the variant '${label}' has no id — give it .meta({ id }) (or build it with its factory, which names it), so the document publishes it as a named model`,
		)
	}

	return id
}

/**
 * Refuses a list a factory was handed when it is empty, repeats an entry or
 * holds one that is not snake_case letters. A closed set nobody can key is a
 * contract nobody can read.
 */
export function assertSnakeCaseSet(
	values: readonly string[],
	factory: string,
	what: string,
): void {
	if (values.length === 0) {
		throw new Error(`[${factory}] lists no ${what}`)
	}

	for (const value of values) {
		const isSnakeCase = SNAKE_CASE_WORDS.test(value)

		if (!isSnakeCase) {
			throw new Error(
				`[${factory}] '${value}' is not a snake_case ${what} — write it as the wire spells it, letters and '_' only: 'organization_setup', not 'organization-setup', 'organizationSetup' or 'step2'`,
			)
		}
	}

	const distinctCount = new Set(values).size

	if (distinctCount !== values.length) {
		throw new Error(
			`[${factory}] a ${what} is listed twice: ${values.join(', ')}`,
		)
	}
}

/**
 * Refuses a list entry whose key repeats an earlier one, on the repeated
 * entry's key — `first` names the entry it repeats.
 */
export function refuseRepeatedKey<T>(
	items: readonly T[],
	keyOf: (item: T) => string,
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
				index,
				field,
			],
		})
	})
}

/**
 * A string that must match `pattern`, refused as `invalid_url` (a code a
 * regex check cannot carry, so it is a refinement) and published as the same
 * `pattern`, so a generated client refuses it too.
 */
export const locationSchema = (pattern: RegExp) =>
	z
		.string()
		.refine((value) => pattern.test(value), check('invalid_url'))
		.meta(
			jsonSchema({
				pattern: pattern.source,
				type: 'string',
			}),
		)
