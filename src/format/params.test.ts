import { describe, expect, it } from 'vitest'
import z from 'zod'

import { formatAllErrors } from './format.js'

import {
	RequiredArraySchema,
	UniqueArraySchema,
} from '@/collection/collection.js'
import { IdSchema } from '@/collection/id.js'
import { PasswordSchema } from '@/credential/password.js'
import { BirthDateSchema, DateOnlySchema } from '@/date/date.js'
import { PhoneSchema, PlateSchema } from '@/document/document.js'
import { FileSchema } from '@/file/file.js'
import { UrlSchema } from '@/file/url.js'
import { DecimalSchema, MoneySchema } from '@/number/money.js'
import {
	NumberSchema,
	PercentageSchema,
	QuantitySchema,
} from '@/number/number.js'
import {
	AtLeastOneOfRefine,
	DateOrderRefine,
	MutuallyExclusiveRefine,
	SumEqualsRefine,
} from '@/refine/refine.js'
import { MultilineSchema, RequiredStringSchema } from '@/text/text.js'

/**
 * The shape every params key keeps: `params` travel with the code to whoever
 * renders the message, and every key on the wire is snake_case.
 */
const SNAKE_CASE = /^[a-z][a-z0-9_]*$/

const now = () => new Date('2026-08-18T12:00:00Z')

const fileOf = (name: string, type: string, size = 4) =>
	new File(
		[
			new Uint8Array(size),
		],
		name,
		{
			type,
		},
	)

/** Every params key of every failure a real parse reports, by code. */
const paramsOf = (
	schema: z.ZodType,
	input: unknown,
): Record<string, string[]> => {
	const result = schema.safeParse(input)

	if (result.success) {
		throw new Error('expected the parse to fail')
	}

	const keys: Record<string, string[]> = {}

	for (const errors of Object.values(formatAllErrors(result.error))) {
		for (const error of errors) {
			keys[error.code] = [
				...(keys[error.code] ?? []),
				...Object.keys(error.params),
			]
		}
	}

	return keys
}

const strong = 'Zq8#Lm2!Xw9$'

// Every refusal whose issue carries params, parsed for real, with the key it
// must carry.
const CASES: [
	string,
	z.ZodType,
	unknown,
	string,
][] = [
	[
		'password_too_long',
		PasswordSchema({
			maxBytes: 8,
			min: 4,
		}),
		strong,
		'max_bytes',
	],
	[
		'password_too_weak',
		PasswordSchema({
			min: 4,
			minEntropy: 1000,
		}),
		strong,
		'min_entropy',
	],
	[
		'password_too_weak',
		PasswordSchema({
			min: 4,
			minEntropy: 0,
			minStrength: 3,
			strength: () => 0,
		}),
		strong,
		'min_strength',
	],
	[
		'password_sequential',
		PasswordSchema({
			minEntropy: 0,
		}),
		'abcdefghijkl',
		'run',
	],
	[
		'too_short',
		PasswordSchema(),
		'a',
		'min',
	],
	[
		'file_too_large',
		FileSchema({
			maxSize: 2,
		}),
		fileOf('a.png', 'image/png'),
		'max_size',
	],
	[
		'file_type_not_allowed',
		FileSchema({
			accept: [
				'image/png',
			],
		}),
		fileOf('a.pdf', 'application/pdf'),
		'accept',
	],
	[
		'file_extension_mismatch',
		FileSchema(),
		fileOf('payload.png', 'application/pdf'),
		'expected',
	],
	[
		'too_long',
		UrlSchema({
			max: 12,
		}),
		'https://example.com/a-long-path',
		'max',
	],
	[
		'url_protocol_not_allowed',
		UrlSchema({
			protocols: [
				'https',
			],
		}),
		'ftp://example.com',
		'allowed',
	],
	[
		'age_too_low',
		BirthDateSchema({
			minAge: 18,
			now,
		}),
		'2020-01-01',
		'min_age',
	],
	[
		'age_too_high',
		BirthDateSchema({
			maxAge: 130,
			now,
		}),
		'1800-01-01',
		'max_age',
	],
	[
		'out_of_range',
		DateOnlySchema({
			min: '2026-01-01',
		}),
		'2025-01-01',
		'min',
	],
	[
		'too_many_decimals',
		NumberSchema({
			maxDecimals: 2,
		}),
		'1,239',
		'max_decimals',
	],
	[
		'too_many_decimals',
		PercentageSchema({
			maxDecimals: 1,
		}),
		'1,25',
		'max_decimals',
	],
	[
		'out_of_range',
		NumberSchema({
			max: 5,
		}),
		'9',
		'max',
	],
	[
		'not_a_multiple_of',
		QuantitySchema({
			min: 0,
			step: 2,
		}),
		'3',
		'step',
	],
	[
		'too_many_decimals',
		MoneySchema({
			scale: 2,
		}),
		'10,999',
		'scale',
	],
	[
		'precision_exceeded',
		DecimalSchema({
			precision: 3,
			scale: 1,
		}),
		'12345,1',
		'precision',
	],
	[
		'too_many_lines',
		MultilineSchema({
			maxLines: 2,
		}),
		'a\nb\nc',
		'max_lines',
	],
	[
		'too_long',
		MultilineSchema({
			maxLineLength: 2,
		}),
		'ab\nabc',
		'max_line_length',
	],
	[
		'too_long',
		RequiredStringSchema({
			max: 2,
		}),
		'abc',
		'max',
	],
	[
		'too_short',
		RequiredArraySchema(z.string(), {
			min: 2,
		}),
		[
			'a',
		],
		'min',
	],
	[
		'duplicate_item',
		UniqueArraySchema(z.string()),
		[
			'a',
			'a',
		],
		'first',
	],
	[
		'invalid_id',
		IdSchema({
			formats: [
				'numeric',
			],
		}),
		'0',
		'formats',
	],
	[
		'invalid_phone',
		PhoneSchema({
			kinds: [
				'mobile',
			],
		}),
		'1133334444',
		'kinds',
	],
	[
		'invalid_plate',
		PlateSchema({
			standard: 'mercosul',
		}),
		'ABC1234',
		'standard',
	],
	[
		'at_least_one_required',
		z
			.object({
				email: z.string().optional(),
				phone: z.string().optional(),
			})
			.superRefine(
				AtLeastOneOfRefine([
					'email',
					'phone',
				]),
			),
		{},
		'fields',
	],
	[
		'mutually_exclusive',
		z
			.object({
				coupon: z.string().optional(),
				gift: z.string().optional(),
			})
			.superRefine(
				MutuallyExclusiveRefine([
					'coupon',
					'gift',
				]),
			),
		{
			coupon: 'a',
			gift: 'b',
		},
		'fields',
	],
	[
		'date_out_of_order',
		z
			.object({
				ends_on: z.string(),
				starts_on: z.string(),
			})
			.superRefine(DateOrderRefine('starts_on', 'ends_on')),
		{
			ends_on: '2026-01-01',
			starts_on: '2026-02-01',
		},
		'start',
	],
	[
		'sum_mismatch',
		z
			.object({
				items: z.array(z.number()),
				total: z.number(),
			})
			.superRefine(SumEqualsRefine('items', 'total', (item: number) => item)),
		{
			items: [
				1,
				2,
			],
			total: 4,
		},
		'sum',
	],
]

describe('issue params keys', () => {
	it('rejects a camelCase key (negative control)', () => {
		expect(
			[
				'maxSize',
				'minAge',
				'MaxLines',
				'max-lines',
				'_max',
			].filter((key) => SNAKE_CASE.test(key)),
		).toEqual([])
		expect(SNAKE_CASE.test('max_line_length')).toBe(true)
	})

	it.each(CASES)(
		'%s (case %#) writes snake_case params keys',
		(code, schema, input, key) => {
			const keys = paramsOf(schema, input)

			expect(Object.keys(keys)).toContain(code)
			expect(keys[code]).toContain(key)
			expect(
				Object.values(keys)
					.flat()
					.filter((name) => !SNAKE_CASE.test(name)),
			).toEqual([])
		},
	)
})
