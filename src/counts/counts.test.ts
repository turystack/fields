import { describe, expect, expectTypeOf, it } from 'vitest'
import z from 'zod'

import { type CountsResponse, CountsResponseSchema } from './counts.js'

import { issueCode } from '@/internal/issue.js'

const status = z.enum([
	'pending',
	'paid',
	'cancelled',
])

const schema = CountsResponseSchema('status', status)

const valid = {
	by: {
		cancelled: 2,
		paid: 10,
		pending: 30,
	},
	field: 'status',
	total: 42,
}

describe('CountsResponseSchema', () => {
	it('should accept every value as a key, zero included', () => {
		const parsed = schema.parse({
			...valid,
			by: {
				...valid.by,
				cancelled: 0,
			},
			total: 40,
		})

		expect(parsed.by.cancelled).toBe(0)
		expectTypeOf(parsed).toEqualTypeOf<{
			by: Record<'pending' | 'paid' | 'cancelled', number>
			field: 'status'
			total: number
		}>()
		expectTypeOf(parsed).toMatchTypeOf<
			CountsResponse<'status', 'pending' | 'paid' | 'cancelled'>
		>()
	})

	it('should refuse a missing value, so absence never reads as none', () => {
		const result = schema.safeParse({
			...valid,
			by: {
				paid: 10,
				pending: 30,
			},
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('required')
		expect(result.error?.issues[0]?.path).toEqual([
			'by',
			'cancelled',
		])
	})

	it('should refuse a key outside the field values', () => {
		expect(
			schema.safeParse({
				...valid,
				by: {
					...valid.by,
					refunded: 1,
				},
			}).success,
		).toBe(false)
	})

	it('should refuse another field name', () => {
		expect(
			schema.safeParse({
				...valid,
				field: 'kind',
			}).success,
		).toBe(false)
	})

	it.each([
		-1,
		1.5,
	])('should refuse a count of %s', (count) => {
		expect(
			schema.safeParse({
				...valid,
				by: {
					...valid.by,
					paid: count,
				},
			}).success,
		).toBe(false)
		expect(
			schema.safeParse({
				...valid,
				total: count,
			}).success,
		).toBe(false)
	})

	it('should accept a total above the keys, the NULL rows in no key', () => {
		expect(
			schema.safeParse({
				...valid,
				total: 45,
			}).success,
		).toBe(true)
	})

	it('should refuse keys that sum past the total', () => {
		const result = schema.safeParse({
			...valid,
			total: 41,
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('out_of_range')
		expect(result.error?.issues[0]?.path).toEqual([
			'total',
		])
		expect(result.error?.issues[0]).toMatchObject({
			params: {
				min: 42,
			},
		})
	})

	it('should refuse keys that sum past the total when overlapping is false', () => {
		expect(
			CountsResponseSchema('status', status, {
				overlapping: false,
			}).safeParse({
				...valid,
				total: 41,
			}).success,
		).toBe(false)
	})

	describe('with overlapping slices', () => {
		const overlapping = CountsResponseSchema('status', status, {
			overlapping: true,
		})

		it('should accept keys that sum past the total', () => {
			const crossed = {
				...valid,
				total: 30,
			}

			expect(overlapping.parse(crossed)).toEqual(crossed)
		})

		it.each([
			[
				'a missing value',
				{
					...valid,
					by: {
						paid: 10,
						pending: 30,
					},
				},
			],
			[
				'a key outside the field values',
				{
					...valid,
					by: {
						...valid.by,
						refunded: 1,
					},
				},
			],
			[
				'another field name',
				{
					...valid,
					field: 'kind',
				},
			],
			[
				'a negative count',
				{
					...valid,
					by: {
						...valid.by,
						paid: -1,
					},
				},
			],
			[
				'a fractional total',
				{
					...valid,
					total: 1.5,
				},
			],
			[
				'a count that is not a number',
				{
					...valid,
					by: {
						...valid.by,
						paid: '10',
					},
				},
			],
			[
				'a missing total',
				{
					by: valid.by,
					field: 'status',
				},
			],
		])('should still refuse %s', (_case, body) => {
			expect(overlapping.safeParse(body).success).toBe(false)
		})

		it('should publish the same type, meta and JSON Schema', () => {
			expectTypeOf(overlapping).toEqualTypeOf(schema)
			expect(overlapping.meta()).toEqual(schema.meta())
			expect(z.toJSONSchema(overlapping)).toEqual(z.toJSONSchema(schema))
		})
	})

	it('should key a boolean field by its two strings', () => {
		const active = CountsResponseSchema(
			'active',
			z.enum([
				'true',
				'false',
			]),
		)

		expect(
			active.parse({
				by: {
					false: 3,
					true: 7,
				},
				field: 'active',
				total: 10,
			}).by,
		).toEqual({
			false: 3,
			true: 7,
		})
	})

	it('should join several fields in a discriminated union', () => {
		const union = z.discriminatedUnion('field', [
			schema,
			CountsResponseSchema(
				'kind',
				z.enum([
					'retail',
					'wholesale',
				]),
			),
		])

		expect(
			union.parse({
				by: {
					retail: 1,
					wholesale: 2,
				},
				field: 'kind',
				total: 3,
			}).field,
		).toBe('kind')
		expect(
			union.safeParse({
				by: {
					retail: 1,
					wholesale: 2,
				},
				field: 'status',
				total: 3,
			}).success,
		).toBe(false)
	})

	it('should publish the field as a const and every value as a required key', () => {
		expect(z.toJSONSchema(schema)).toEqual({
			$schema: 'https://json-schema.org/draft/2020-12/schema',
			additionalProperties: false,
			description: 'Rows of a list per value of one field.',
			example: {
				by: {
					cancelled: 1,
					paid: 2,
					pending: 3,
				},
				field: 'status',
				total: 6,
			},
			properties: {
				by: {
					additionalProperties: {
						maximum: Number.MAX_SAFE_INTEGER,
						minimum: 0,
						type: 'integer',
					},
					description: 'Rows per value of the field, every value a key.',
					propertyNames: {
						enum: [
							'pending',
							'paid',
							'cancelled',
						],
						type: 'string',
					},
					required: [
						'pending',
						'paid',
						'cancelled',
					],
					type: 'object',
				},
				field: {
					const: 'status',
					description: 'The field the rows are counted by.',
					type: 'string',
				},
				total: {
					description: 'Rows matching every filter but the field.',
					maximum: Number.MAX_SAFE_INTEGER,
					minimum: 0,
					type: 'integer',
				},
			},
			required: [
				'by',
				'field',
				'total',
			],
			type: 'object',
		})
	})

	it('should keep its description when the route contract names it', () => {
		const named = schema.meta({
			id: 'OrderCounts',
		})
		const document = z.toJSONSchema(
			z.object({
				counts: named,
			}),
		)

		expect(document.$defs?.OrderCounts).toMatchObject({
			description: 'Rows of a list per value of one field.',
			required: [
				'by',
				'field',
				'total',
			],
		})
	})
})
