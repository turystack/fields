import z from 'zod'

/**
 * The document a schema publishes, written one way by every Zod 4: since 4.6 a
 * named root is a `$ref` to its own definition, and a union of plain types is
 * a `type` list.
 */
export const publishedJsonOf = (
	schema: z.ZodType,
	options?: Parameters<typeof z.toJSONSchema>[1],
): Record<string, unknown> => {
	const document = z.toJSONSchema(schema, options) as Record<string, unknown>
	const rootName = z.globalRegistry.get(schema)?.id
	const { [rootName ?? '']: root, ...definitions } = (document.$defs ??
		{}) as Record<string, Record<string, unknown>>
	const { $defs: _, $ref: __, ...own } = document

	return withTypeList({
		...own,
		...root,
		...(Object.keys(definitions).length > 0 && {
			$defs: definitions,
		}),
	})
}

const withTypeList = (
	keywords: Record<string, unknown>,
): Record<string, unknown> => {
	const { anyOf, ...others } = keywords
	const isPlainUnion =
		Array.isArray(anyOf) &&
		anyOf.every(
			(branch) => Object.keys(branch).length === 1 && 'type' in branch,
		)

	return isPlainUnion
		? {
				...others,
				type: anyOf.map(({ type }) => type),
			}
		: keywords
}
