import { describe, expect, it } from 'vitest'
import z from 'zod'

import {
	AtLeastOneOfRefine,
	DateOrderRefine,
	MatchFieldRefine,
	MutuallyExclusiveRefine,
	RequiredIfRefine,
	SumEqualsRefine,
} from './refine.js'

import { formatErrors } from '@/format/format.js'

const errorsOf = (result: { error?: z.ZodError }) =>
	result.error === undefined ? {} : formatErrors(result.error)

describe('RequiredIfRefine', () => {
	const Schema = z
		.object({
			contact: z.string(),
			phone: z.string().optional(),
		})
		.superRefine(
			RequiredIfRefine('phone', (value) => value.contact === 'phone'),
		)

	it('should report on the dependent field', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					contact: 'phone',
				}),
			).phone?.code,
		).toBe('required_if_missing')
	})

	it('should stay quiet when the condition does not hold', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					contact: 'email',
				}),
			),
		).toEqual({})
	})

	it('should treat a blank string as missing', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					contact: 'phone',
					phone: '   ',
				}),
			).phone?.code,
		).toBe('required_if_missing')
	})
})

describe('RequiredIfRefine over a list', () => {
	const Schema = z
		.object({
			guests: z.array(z.string()).nullish(),
			hasGuests: z.boolean(),
		})
		.superRefine(RequiredIfRefine('guests', (value) => value.hasGuests))

	it.each([
		[
			'an empty list',
			[],
		],
		[
			'null',
			null,
		],
	])('should treat %s as missing', (_name, guests) => {
		expect(
			errorsOf(
				Schema.safeParse({
					guests,
					hasGuests: true,
				}),
			).guests?.code,
		).toBe('required_if_missing')
	})

	it('should accept a list with an item', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					guests: [
						'ana',
					],
					hasGuests: true,
				}),
			),
		).toEqual({})
	})
})

describe('AtLeastOneOfRefine', () => {
	const Schema = z
		.object({
			email: z.string().optional(),
			phone: z.string().optional(),
		})
		.superRefine(
			AtLeastOneOfRefine([
				'email',
				'phone',
			]),
		)

	it('should report on every field of the group', () => {
		const errors = errorsOf(Schema.safeParse({}))

		expect(errors.email?.code).toBe('at_least_one_required')
		expect(errors.phone?.code).toBe('at_least_one_required')
	})

	it('should accept when one is filled in', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					email: 'ana@x.com',
				}),
			),
		).toEqual({})
	})
})

describe('MutuallyExclusiveRefine', () => {
	const Schema = z
		.object({
			coupon: z.string().optional(),
			giftCard: z.string().optional(),
		})
		.superRefine(
			MutuallyExclusiveRefine([
				'coupon',
				'giftCard',
			]),
		)

	it('should report on both fields when both are used', () => {
		const errors = errorsOf(
			Schema.safeParse({
				coupon: 'a',
				giftCard: 'b',
			}),
		)

		expect(errors.coupon?.code).toBe('mutually_exclusive')
		expect(errors.giftCard?.code).toBe('mutually_exclusive')
	})

	it('should accept a single choice', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					coupon: 'a',
				}),
			),
		).toEqual({})
	})
})

describe('MatchFieldRefine', () => {
	const Schema = z
		.object({
			password: z.string(),
			passwordConfirmation: z.string(),
		})
		.superRefine(MatchFieldRefine('password', 'passwordConfirmation'))

	it('should report on the confirmation field, not the root', () => {
		const errors = errorsOf(
			Schema.safeParse({
				password: 'a',
				passwordConfirmation: 'b',
			}),
		)

		expect(errors.passwordConfirmation?.code).toBe('password_mismatch')
		expect(errors['']).toBeUndefined()
	})
})

describe('MatchFieldRefine with equal fields', () => {
	it('should accept them', () => {
		const Schema = z
			.object({
				password: z.string(),
				passwordConfirmation: z.string(),
			})
			.superRefine(MatchFieldRefine('password', 'passwordConfirmation'))

		expect(
			errorsOf(
				Schema.safeParse({
					password: 'a',
					passwordConfirmation: 'a',
				}),
			),
		).toEqual({})
	})
})

describe('DateOrderRefine', () => {
	const Schema = z
		.object({
			endsOn: z.string().optional(),
			startsOn: z.string().optional(),
		})
		.superRefine(DateOrderRefine('startsOn', 'endsOn'))

	it('should report on the end field', () => {
		const errors = errorsOf(
			Schema.safeParse({
				endsOn: '2026-01-01',
				startsOn: '2026-02-01',
			}),
		)

		expect(errors.endsOn?.code).toBe('date_out_of_order')
	})

	it('should accept an ordered pair', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					endsOn: '2026-02-01',
					startsOn: '2026-01-01',
				}),
			),
		).toEqual({})
	})

	it('should stay quiet while a side is missing', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					startsOn: '2026-01-01',
				}),
			),
		).toEqual({})
	})
})

describe('DateOrderRefine over Date values', () => {
	const Schema = z
		.object({
			endsAt: z.date().optional(),
			startsAt: z.date().optional(),
		})
		.superRefine(DateOrderRefine('startsAt', 'endsAt'))
	const earlier = new Date('2026-01-01T10:00:00Z')
	const later = new Date('2026-01-01T10:00:01Z')

	it('should compare them as instants', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					endsAt: earlier,
					startsAt: later,
				}),
			).endsAt?.code,
		).toBe('date_out_of_order')
		expect(
			errorsOf(
				Schema.safeParse({
					endsAt: later,
					startsAt: earlier,
				}),
			),
		).toEqual({})
	})

	it('should stay quiet while the start is missing', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					endsAt: earlier,
				}),
			),
		).toEqual({})
	})
})

describe('SumEqualsRefine', () => {
	const Schema = z
		.object({
			items: z.array(
				z.object({
					amountCents: z.number(),
				}),
			),
			totalCents: z.number(),
		})
		.superRefine(
			SumEqualsRefine(
				'items',
				'totalCents',
				(item: { amountCents: number }) => item.amountCents,
			),
		)

	it('should report a total that does not add up', () => {
		const errors = errorsOf(
			Schema.safeParse({
				items: [
					{
						amountCents: 3333,
					},
					{
						amountCents: 3333,
					},
				],
				totalCents: 9999,
			}),
		)

		expect(errors.totalCents?.code).toBe('sum_mismatch')
	})

	it('should accept a total that adds up', () => {
		expect(
			errorsOf(
				Schema.safeParse({
					items: [
						{
							amountCents: 3333,
						},
						{
							amountCents: 6666,
						},
					],
					totalCents: 9999,
				}),
			),
		).toEqual({})
	})
})

describe('SumEqualsRefine with nothing to add up', () => {
	it('should leave a missing list or total to their own schemas', () => {
		const Schema = z
			.object({
				items: z.array(z.number()).optional(),
				totalCents: z.number().optional(),
			})
			.superRefine(
				SumEqualsRefine('items', 'totalCents', (item: number) => item),
			)

		expect(
			errorsOf(
				Schema.safeParse({
					totalCents: 10,
				}),
			),
		).toEqual({})
		expect(
			errorsOf(
				Schema.safeParse({
					items: [
						10,
					],
				}),
			),
		).toEqual({})
	})
})
