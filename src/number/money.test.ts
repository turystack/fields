import { toMinor } from '@turystack/units'
import { describe, expect, it } from 'vitest'
import z from 'zod'

import { DecimalSchema, MoneySchema } from './money.js'

import { issueCode } from '@/internal/issue.js'

const codeOf = (result: { error?: z.ZodError }): string =>
	result.error === undefined ? 'success' : issueCode(result.error.issues[0]!)

describe('MoneySchema', () => {
	it('should return minor units from a masked amount', () => {
		expect(MoneySchema().parse('R$ 1.234,56')).toBe(123456)
	})

	it('should not round through a float', () => {
		expect(Math.round(1.005 * 100)).toBe(100)
		expect(
			MoneySchema({
				scale: 3,
			}).parse('1,005'),
		).toBe(1005)
		expect(MoneySchema().parse('8,16')).toBe(816)
	})

	it('should reject more decimals than the scale allows', () => {
		expect(
			codeOf(
				MoneySchema({
					scale: 2,
				}).safeParse('10,999'),
			),
		).toBe('too_many_decimals')
	})

	it('should apply the range in minor units', () => {
		expect(
			codeOf(
				MoneySchema({
					minCents: 100,
				}).safeParse('0,50'),
			),
		).toBe('out_of_range')
		expect(
			codeOf(
				MoneySchema({
					maxCents: 100,
				}).safeParse('2,00'),
			),
		).toBe('out_of_range')
	})

	it('should reject a negative amount by default', () => {
		expect(codeOf(MoneySchema().safeParse('-1,00'))).toBe('out_of_range')
	})

	it('should reject an amount too large to count in cents exactly', () => {
		expect(codeOf(MoneySchema().safeParse('90071992547409,91'))).toBe('success')
		expect(codeOf(MoneySchema().safeParse('90071992547409,92'))).toBe(
			'unsafe_integer',
		)
	})

	it('should report a blank amount as required', () => {
		expect(codeOf(MoneySchema().safeParse(''))).toBe('required')
	})

	describe('currency scale from @turystack/units', () => {
		it('should default to the ISO 4217 minor unit of the currency', () => {
			expect(MoneySchema().parse('12,34')).toBe(1234)
			expect(
				MoneySchema({
					currency: 'USD',
				}).parse('12.34'),
			).toBe(1234)
			expect(
				MoneySchema({
					currency: 'JPY',
				}).parse('1234'),
			).toBe(1234)
			expect(
				MoneySchema({
					currency: 'KWD',
					separator: 'dot',
				}).parse('1.234'),
			).toBe(1234)
		})

		it('should refuse decimals a currency does not have', () => {
			expect(
				codeOf(
					MoneySchema({
						currency: 'JPY',
					}).safeParse('10,5'),
				),
			).toBe('too_many_decimals')
			expect(
				codeOf(
					MoneySchema({
						currency: 'KWD',
					}).safeParse('1,2345'),
				),
			).toBe('too_many_decimals')
		})

		it('should keep the ISO scale where CLDR only displays fewer decimals', () => {
			expect(
				MoneySchema({
					currency: 'COP',
				}).parse('1.500,50'),
			).toBe(150050)
		})

		it('should agree with toMinor for every accepted amount', () => {
			for (const [currency, input, amount] of [
				[
					'BRL',
					'1.234,56',
					'1234.56',
				],
				[
					'JPY',
					'1234',
					'1234',
				],
				[
					'KWD',
					'1,234',
					'1.234',
				],
				[
					'CLF',
					'0,0001',
					'0.0001',
				],
			] as const) {
				expect(
					MoneySchema({
						currency,
					}).parse(input),
				).toBe(toMinor(amount, currency))
			}
		})

		it('should publish the currency scale as multipleOf', () => {
			const input = (currency: string) =>
				z.toJSONSchema(
					MoneySchema({
						currency,
					}),
					{
						io: 'input',
						unrepresentable: 'any',
					},
				)

			expect(input('JPY')).toMatchObject({
				multipleOf: 1,
			})
			expect(input('KWD')).toMatchObject({
				multipleOf: 0.001,
			})
		})

		it('should let an explicit scale go finer than the currency', () => {
			expect(
				MoneySchema({
					currency: 'BRL',
					scale: 3,
				}).parse('5,899'),
			).toBe(5899)
		})

		it('should throw when the schema is built with an unknown currency', () => {
			expect(() =>
				MoneySchema({
					currency: 'XYZ',
				}),
			).toThrow(RangeError)
			expect(() =>
				MoneySchema({
					currency: 'brl',
					scale: 2,
				}),
			).toThrow(RangeError)
			expect(() =>
				MoneySchema({
					currency: 'XAU',
				}),
			).toThrow(RangeError)
		})
	})
})

describe('DecimalSchema', () => {
	it('should return a normalized string padded to the scale', () => {
		expect(
			DecimalSchema({
				precision: 6,
				scale: 2,
			}).parse('1.234,5'),
		).toBe('1234.50')
	})

	it('should publish and return no decimal part when the scale is zero', () => {
		const schema = DecimalSchema({
			precision: 5,
			scale: 0,
		})

		expect(schema.parse('12345')).toBe('12345')
		expect(codeOf(schema.safeParse('1,5'))).toBe('too_many_decimals')
		expect(
			z.toJSONSchema(schema, {
				unrepresentable: 'any',
			}),
		).toMatchObject({
			maxLength: 6,
			minLength: 1,
			pattern: '^-?\\d{1,5}$',
		})
	})

	it('should reject a value that would not fit the column', () => {
		expect(
			codeOf(
				DecimalSchema({
					precision: 4,
					scale: 2,
				}).safeParse('12345'),
			),
		).toBe('precision_exceeded')
	})

	it('should reject more decimals than the scale allows', () => {
		expect(
			codeOf(
				DecimalSchema({
					precision: 10,
					scale: 2,
				}).safeParse('1,239'),
			),
		).toBe('too_many_decimals')
	})
})
