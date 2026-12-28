import { describe, expect, expectTypeOf, it } from 'vitest'
import z from 'zod'

import { generateId, type PrefixedId } from './prefixed-id.js'
import { PrefixedIdSchema } from './prefixed-id.schema.js'

import { issueCode } from '@/internal/issue.js'

const codeOf = (result: { error?: z.ZodError }): string =>
	result.error === undefined ? 'success' : issueCode(result.error.issues[0]!)

describe('PrefixedIdSchema', () => {
	const schema = PrefixedIdSchema('inv')
	const id = generateId('inv')

	it('should accept an id of its table, trimmed, typed with the prefix', () => {
		const parsed = schema.parse(`  ${id} `)

		expect(parsed).toBe(id)
		expectTypeOf(parsed).toEqualTypeOf<PrefixedId<'inv'>>()
	})

	it("should refuse another table's id as wrong_id_prefix, naming both prefixes", () => {
		const result = schema.safeParse(generateId('usr'))

		expect(codeOf(result)).toBe('wrong_id_prefix')
		expect(result.error?.issues[0]).toMatchObject({
			params: {
				expected: 'inv',
				received: 'usr',
			},
		})
	})

	it.each([
		id.slice(0, -1),
		`${id}x`,
		`${id.slice(0, -1)}!`,
		'018f6d3c-9f7a-7c3a-8f1e-2b6d5a4c3b2a',
		'inv_',
	])('should refuse %j as invalid_id', (value) => {
		expect(codeOf(schema.safeParse(value))).toBe('invalid_id')
	})

	it('should report a blank id as required', () => {
		expect(codeOf(schema.safeParse('  '))).toBe('required')
		expect(codeOf(schema.safeParse(undefined))).toBe('required')
		expect(codeOf(schema.safeParse(42))).toBe('required')
	})

	it('should refuse an invalid prefix when the schema is built', () => {
		expect(() => PrefixedIdSchema('INV')).toThrow(/2 to 4 lowercase/)
	})

	it('should validate a foreign key against the prefix of the table it points at', () => {
		const InvoiceSchema = z.object({
			invoice_id: PrefixedIdSchema('inv'),
			organization_id: PrefixedIdSchema('org'),
		})

		expect(
			InvoiceSchema.safeParse({
				invoice_id: id,
				organization_id: generateId('org'),
			}).success,
		).toBe(true)

		const swapped = InvoiceSchema.safeParse({
			invoice_id: id,
			organization_id: generateId('wks'),
		})

		expect(swapped.error?.issues[0]?.path).toEqual([
			'organization_id',
		])
		expect(codeOf(swapped)).toBe('wrong_id_prefix')
	})

	it('should publish a pattern carrying the prefix instead of format uuid', () => {
		const document = z.toJSONSchema(schema, {
			io: 'input',
		}) as Record<string, unknown>

		expect(document).toMatchObject({
			pattern: '^inv_[0-9A-Za-z]{24}$',
			type: 'string',
		})
		expect(document.format).toBeUndefined()
	})
})
