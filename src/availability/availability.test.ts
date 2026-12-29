import { describe, expect, expectTypeOf, it } from 'vitest'
import z from 'zod'

import {
	AvailabilityQuerySchema,
	AvailabilityResponseSchema,
	availabilityOf,
	refusalOf,
} from './availability.js'

class SlugTaken extends Error {
	static readonly code = 'organization.slug_taken' as const

	constructor() {
		super('Slug taken')
	}
}

class NameTaken extends Error {
	static readonly code = 'role.already_exists' as const
}

const asked = {
	field: 'slug' as const,
	value: 'northwind',
}

describe('AvailabilityQuerySchema', () => {
	const schema = AvailabilityQuerySchema([
		'phone',
		'email',
	])

	it('should take a declared field with a value', () => {
		expect(
			schema.parse({
				field: 'phone',
				value: '+5511999990000',
			}),
		).toEqual({
			field: 'phone',
			value: '+5511999990000',
		})
	})

	it.each([
		[
			'a field the route does not declare',
			{
				field: 'name',
				value: 'Ana',
			},
		],
		[
			'an empty value',
			{
				field: 'phone',
				value: '',
			},
		],
		[
			'a value past 320 characters',
			{
				field: 'email',
				value: 'a'.repeat(321),
			},
		],
	])('should refuse %s', (_case, query) => {
		expect(schema.safeParse(query).success).toBe(false)
	})

	it('should document the example it is given', () => {
		const document = z.toJSONSchema(
			AvailabilityQuerySchema(
				[
					'slug',
				],
				{
					example: 'acme',
				},
			),
			{
				io: 'input',
			},
		)

		expect(document.properties?.value).toMatchObject({
			example: 'acme',
		})
	})
})

describe('availabilityOf', () => {
	const schema = AvailabilityResponseSchema(
		[
			'slug',
		],
		[
			'organization.slug_taken',
		],
	)

	it('should answer a free value with no reason', () => {
		const answer = availabilityOf(asked)

		expect(answer).toEqual({
			available: true,
			...asked,
		})
		expect(schema.parse(answer)).toEqual(answer)
	})

	it('should answer a value in use with the code and message of the write', () => {
		const answer = availabilityOf(asked, SlugTaken)

		expect(answer).toEqual({
			available: false,
			...asked,
			reason: {
				code: 'organization.slug_taken',
				message: 'Slug taken',
			},
		})
		expect(schema.parse(answer)).toEqual(answer)
		expectTypeOf(answer.reason!.code).toEqualTypeOf<'organization.slug_taken'>()
	})

	it('should refuse a code the read does not declare', () => {
		expect(schema.safeParse(availabilityOf(asked, NameTaken)).success).toBe(
			false,
		)
	})
})

describe('refusalOf', () => {
	const refusals = [
		NameTaken,
		SlugTaken,
	] as const

	it('should find the refusal the verdict names', () => {
		expect(
			refusalOf(
				{
					reason: 'organization.slug_taken',
				},
				refusals,
			),
		).toBe(SlugTaken)
	})

	it('should find none for a free value', () => {
		expect(
			refusalOf(
				{
					reason: null,
				},
				refusals,
			),
		).toBeUndefined()
	})

	it('should throw on a reason the read does not declare, never answer it as free', () => {
		expect(() =>
			refusalOf(
				{
					reason: 'organization.archived',
				},
				refusals,
			),
		).toThrow("'organization.archived' is not among the refusals")
	})
})
