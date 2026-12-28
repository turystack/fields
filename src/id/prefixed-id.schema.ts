import z from 'zod'

import {
	assertIdPrefix,
	ID_BODY_LENGTH,
	idPattern,
	idPrefixOf,
	isId,
	type PrefixedId,
} from './prefixed-id.js'

import { issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { sanitize } from '@/internal/sanitize.js'

/**
 * The id of the table whose prefix is `prefix` — a primary key, a foreign key
 * or the id in a route's path. The parsed value is `PrefixedId<prefix>`, so it
 * only goes where an id of that table goes.
 *
 * A well-formed id of another table is `wrong_id_prefix`, with the prefix it
 * had and the one expected: the caller sent a user id where an invoice id
 * belongs, which is a different mistake from a garbled value
 * (`invalid_id`). The published JSON Schema is a `pattern` with the prefix in
 * it, so a generated client refuses the other table's id as well.
 *
 * @example
 * const InvoiceSchema = z.object({
 *   invoice_id: PrefixedIdSchema('inv'),
 *   organization_id: PrefixedIdSchema('org'),
 * })
 * PrefixedIdSchema('inv').safeParse('usr_00VdDB0dsU6VR8YL7XH7stf4') // wrong_id_prefix
 */
export const PrefixedIdSchema = <P extends string>(prefix: P) => {
	assertIdPrefix(prefix)

	return z
		.unknown()
		.transform((value, context): PrefixedId<P> => {
			const text = typeof value === 'string' ? sanitize(value) : ''

			if (text.length === 0) {
				context.issues.push(issue('required', value))

				return z.NEVER
			}

			const isOwnId = isId(text, prefix)

			if (isOwnId) {
				return text
			}

			const received = idPrefixOf(text)

			if (received !== undefined) {
				context.issues.push(
					issue('wrong_id_prefix', value, {
						expected: prefix,
						received,
					}),
				)

				return z.NEVER
			}

			context.issues.push(
				issue('invalid_id', value, {
					formats: [
						'prefixed',
					],
					prefix,
				}),
			)

			return z.NEVER
		})
		.meta({
			description: `Identifier: \`${prefix}_\` followed by ${ID_BODY_LENGTH} base62 characters.`,
			example: `${prefix}_00VdDB0dsU6VR8YL7XH7stf4`,
			...jsonSchema({
				pattern: idPattern(prefix),
				type: 'string',
			}),
		})
}
