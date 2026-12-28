import z from 'zod'

/**
 * The JSON Schema keywords a field publishes beside its runtime checks.
 *
 * Why this exists: `z.toJSONSchema` only knows Zod's built-in checks. A
 * `.refine()`, `.superRefine()` or `.transform()` carries an opaque function,
 * so every rule written that way vanishes from the document, and a schema
 * built on `z.unknown().transform()` publishes `{}` - not even a `type`. The
 * fields here keep their refinements, because only a refinement can raise a
 * stable `params.code` and measure the sanitized value, and declare the same
 * rule a second time as a keyword, built from the same option values. The
 * test suite converts each document back into Zod and checks that both sides
 * agree, so the two declarations cannot drift apart unnoticed.
 *
 * The keywords describe the canonical value - what the server stores and
 * returns. Spellings a field also tolerates on input (a mask, `'on'`,
 * `DD/MM/YYYY`, padding) are leniency, not contract.
 *
 * Patterns stay ASCII-only and flag-free: OpenAPI generators emit them as
 * regex literals without the `u` or `i` flag, so `\p{L}` or a case-insensitive
 * class would turn into a different rule on the client.
 */
export type JsonSchemaKeywords = {
	anyOf?: readonly JsonSchemaKeywords[]
	default?: unknown
	/** Prose, for a field whose request and response sides read differently. */
	description?: string
	enum?: readonly unknown[]
	example?: unknown
	format?: string
	maximum?: number
	maxItems?: number
	maxLength?: number
	minimum?: number
	minItems?: number
	minLength?: number
	minProperties?: number
	multipleOf?: number
	pattern?: string
	type?: 'array' | 'boolean' | 'integer' | 'null' | 'number' | 'string'
	uniqueItems?: boolean
}

/**
 * Drops the keywords whose value is `undefined`, so an option left unset does
 * not publish `"maximum": undefined`.
 *
 * @example
 * jsonSchema({ type: 'number', maximum: undefined }) // { type: 'number' }
 */
export const jsonSchema = (keywords: JsonSchemaKeywords): JsonSchemaKeywords =>
	Object.fromEntries(
		Object.entries(keywords).filter(([, value]) => value !== undefined),
	) as JsonSchemaKeywords

/**
 * Joins several patterns into the single `pattern` a JSON Schema object holds,
 * as lookaheads that must all match from the start. Not `allOf`: Zod's
 * `fromJSONSchema` drops an `allOf` of patterns on a typed string.
 *
 * @example
 * allPatterns(['^a', 'b$'])    // '^(?=[\\s\\S]*?(?:^a))(?=[\\s\\S]*?(?:b$))'
 * allPatterns(['^a'])          // '^a'
 */
export const allPatterns = (
	sources: readonly (string | undefined)[],
): string | undefined => {
	const present = sources.filter(
		(source): source is string => source !== undefined,
	)

	if (present.length <= 1) {
		return present[0]
	}

	return `^${present.map((source) => `(?=[\\s\\S]*?(?:${source}))`).join('')}`
}

/**
 * Pattern refusing exactly the listed values. Not `not: { enum }`: Zod's
 * `fromJSONSchema` throws on `not`, so the rule would break the round trip
 * instead of travelling with it.
 *
 * @example
 * noneOf(['admin', 'api']) // '^(?!(?:admin|api)$)'
 */
export const noneOf = (values: Iterable<string>): string | undefined => {
	const list = [
		...values,
	]

	return list.length === 0
		? undefined
		: `^(?!(?:${list.map(escapePattern).join('|')})$)`
}

/**
 * Escapes a literal so it matches itself inside a pattern, outside a character
 * class. `-` is left alone: `\-` is a syntax error under the `u` flag a JSON
 * Schema validator compiles with.
 *
 * @example
 * escapePattern('a.b') // 'a\\.b'
 */
export const escapePattern = (value: string): string =>
	value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/**
 * Declares different keywords for the request and the response side of a
 * field whose canonical input and output differ in kind - a money amount read
 * in major units and returned in minor units. `z.toJSONSchema` reads the left
 * end of a pipe for `io: 'input'` and the right end for `io: 'output'`, so
 * each end carries its own keywords. Neither end checks anything at runtime.
 *
 * @example
 * byDirection(MoneyParser, { input: { type: 'number' }, output: { type: 'integer' } })
 */
export const byDirection = <S extends z.ZodType<unknown, unknown>>(
	schema: S,
	keywords: {
		input: JsonSchemaKeywords
		output: JsonSchemaKeywords
	},
) =>
	z
		.unknown()
		.meta(keywords.input)
		.pipe(schema)
		.pipe(z.custom<z.output<S>>().meta(keywords.output))
