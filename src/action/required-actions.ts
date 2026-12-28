import z from 'zod'

import {
	assertComponentId,
	assertNamedVariant,
	refuseRepeatedKey,
	SNAKE_CASE_WORDS,
} from './shared.js'

import { issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'

/**
 * One pending step that blocks the product until the person resolves it —
 * `organization_setup`, `accept_terms` — as a named model of its own: `kind`
 * is the literal, `shape` the fields that kind needs on the wire
 * (`terms_version`), every one of them the project's own. The `id` carries
 * the name of the entity that owns the step (`SCH-5`):
 * `OrganizationSetupRequiredAction`, `TermAcceptTermsRequiredAction`.
 *
 * @throws when `kind` is not snake_case letters, `shape` redeclares `kind`, or
 * `id` is no PascalCase name.
 *
 * @example
 * const organizationSetupRequiredActionSchema = RequiredActionSchema('organization_setup', {
 *   id: 'OrganizationSetupRequiredAction',
 * })
 */
export const RequiredActionSchema = <
	const K extends string,
	S extends z.ZodRawShape = {},
>(
	kind: K,
	options: {
		description?: string
		id: string
		shape?: S
	},
) => {
	const id = assertComponentId(options?.id, 'RequiredActionSchema')
	const isSnakeCase = typeof kind === 'string' && SNAKE_CASE_WORDS.test(kind)

	if (!isSnakeCase) {
		throw new Error(
			`[RequiredActionSchema] '${String(kind)}' is not a snake_case kind — write it as the wire spells it, letters and '_' only: 'organization_setup', not 'organization-setup', 'organizationSetup' or 'step2'`,
		)
	}

	const shape = (options.shape ?? {}) as S

	if ('kind' in shape) {
		throw new Error(
			"[RequiredActionSchema] 'shape' redeclares 'kind' — the kind is the literal the factory was given",
		)
	}

	return z
		.object({
			...shape,
			kind: z.literal(kind),
		})
		.meta({
			description:
				options.description ??
				'A pending step the person resolves before going on.',
			example: {
				kind,
			},
			id,
		})
}

/** A pending step a list can hold: an object discriminated by its own `kind` literal. */
export type RequiredActionVariant = z.ZodObject<
	{
		kind: z.ZodLiteral<string>
	} & z.ZodRawShape
>

/**
 * The steps that block the product until each is resolved (roadmap 37): the
 * profile read carries them while any is pending, the sign-in response does
 * too, and every other route refuses with `403 access.required_action` and the
 * same list in `metadata.required_actions` — one shape, so the client opens
 * the same screen from the profile and from the refusal.
 *
 * - built from the project's steps, each a named model
 *   ({@link RequiredActionSchema}); with several, the item is a union
 *   discriminated by `kind`, published as `itemId`
 * - the order is the order the person follows: the first item is the screen
 *   to open
 * - a kind is listed once — a second entry is refused as `duplicate_item` on
 *   its `kind`, since a step is either pending or not
 * - never empty (`empty_list`): with nothing pending the response leaves the
 *   key out — `required_actions: …optional()`, never `[]` nor `null`
 *
 * @throws when no step is given, a step has no id or no snake_case `kind`
 * literal, two steps share a kind, `id` is no PascalCase name, or several
 * steps come with no `itemId`.
 *
 * @example
 * export const organizationRequiredActionsSchema = RequiredActionsSchema(
 *   [organizationSetupRequiredActionSchema],
 *   { id: 'OrganizationRequiredActions' },
 * )
 * profileResponse.extend({ required_actions: organizationRequiredActionsSchema.optional() })
 */
export const RequiredActionsSchema = <
	const V extends readonly [
		RequiredActionVariant,
		...RequiredActionVariant[],
	],
>(
	variants: V,
	options: {
		description?: string
		id: string
		itemId?: string
	},
) => {
	const isList = Array.isArray(variants)

	if (!isList || variants.length === 0) {
		throw new Error(
			'[RequiredActionsSchema] lists no step — build each with RequiredActionSchema(kind, { id })',
		)
	}

	const id = assertComponentId(options?.id, 'RequiredActionsSchema')
	const seen = new Set<string>()

	for (const variant of variants) {
		const kind = variant?.shape?.kind?.value
		const isSnakeCase = typeof kind === 'string' && SNAKE_CASE_WORDS.test(kind)

		if (!isSnakeCase) {
			throw new Error(
				`[RequiredActionsSchema] a step's kind '${String(kind)}' is not a snake_case literal`,
			)
		}

		if (seen.has(kind)) {
			throw new Error(
				`[RequiredActionsSchema] the kind '${kind}' is listed twice`,
			)
		}

		seen.add(kind)
		assertNamedVariant(variant, 'RequiredActionsSchema', kind)
	}

	const [first] = variants
	const item =
		variants.length === 1
			? first
			: z
					.discriminatedUnion(
						'kind',
						variants as unknown as [
							RequiredActionVariant,
							...RequiredActionVariant[],
						],
					)
					.meta({
						description: 'One pending step, by kind.',
						id: assertComponentId(options.itemId, 'RequiredActionsSchema'),
					})

	return z
		.array(item as V[number])
		.superRefine((value, context) => {
			if (value.length === 0) {
				context.addIssue(issue('empty_list', value))

				return
			}

			refuseRepeatedKey(
				value as readonly RequiredAction[],
				(action) => action.kind,
				'kind',
				context,
			)
		})
		.meta({
			description:
				options.description ??
				'Pending steps, in the order the person resolves them; absent when none.',
			example: [
				{
					kind: first.shape.kind.value,
				},
			],
			id,
			...jsonSchema({
				minItems: 1,
			}),
		})
}

/** One pending step, as the API returns it. */
export type RequiredAction<K extends string = string> = {
	kind: K
}
