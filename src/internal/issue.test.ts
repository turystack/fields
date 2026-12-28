import { describe, expect, it } from 'vitest'

import { CpfSchema } from '@/br.js'
import {
	BooleanInputSchema,
	EmailSchema,
	PasswordSchema,
	UrlSchema,
} from '@/index.js'

import { check, type FieldIssueCode, issue, issueCode } from './issue.js'

describe('issue', () => {
	it('should build a custom issue carrying the code', () => {
		expect(
			issue('required', '  ', {
				min: 1,
			}),
		).toEqual({
			code: 'custom',
			input: '  ',
			message: '',
			params: {
				code: 'required',
				min: 1,
			},
		})
	})
})

describe('check', () => {
	it('should build refinement params carrying the code', () => {
		expect(
			check('too_long', {
				max: 5,
			}),
		).toEqual({
			error: '',
			params: {
				code: 'too_long',
				max: 5,
			},
		})
	})
})

describe('issueCode', () => {
	it('should prefer the code written by this package', () => {
		expect(
			issueCode({
				code: 'custom',
				params: {
					code: 'invalid_cpf',
				},
			}),
		).toBe('invalid_cpf')
	})

	it.each([
		[
			{
				code: 'invalid_type',
				input: undefined,
			},
			'required',
		],
		[
			{
				code: 'invalid_type',
				input: null,
			},
			'required',
		],
		[
			{
				code: 'invalid_type',
				input: 42,
			},
			'invalid_value',
		],
		[
			{
				code: 'too_big',
				origin: 'string',
			},
			'too_long',
		],
		[
			{
				code: 'too_small',
				origin: 'string',
			},
			'too_short',
		],
		[
			{
				code: 'too_big',
				origin: 'number',
			},
			'out_of_range',
		],
		[
			{
				code: 'not_multiple_of',
			},
			'not_a_multiple_of',
		],
		[
			{
				code: 'unrecognized_keys',
			},
			'invalid_value',
		],
		[
			{},
			'invalid_value',
		],
		[
			{
				params: 'nonsense',
			},
			'invalid_value',
		],
	] as const)('should map %j to %s', (candidate, expected) => {
		expect(issueCode(candidate)).toBe(expected)
	})
})

/** The wire shape every code keeps: snake_case, lowercase, starts with a letter. */
const SNAKE_CASE = /^[a-z][a-z0-9_]*$/

const isSnakeCase = (code: string) => SNAKE_CASE.test(code)

/**
 * Every code the package can write. `satisfies` makes the list exhaustive: a
 * code added to `FieldIssueCode` and left out here, or listed here and gone
 * from the type, fails the typecheck.
 */
const CODES = {
	age_too_high: true,
	age_too_low: true,
	at_least_one_required: true,
	confusable_characters: true,
	date_in_future: true,
	date_in_past: true,
	date_out_of_order: true,
	disposable_email: true,
	domain_not_allowed: true,
	duplicate_item: true,
	email_alias_not_allowed: true,
	empty_list: true,
	empty_object: true,
	file_extension_mismatch: true,
	file_too_large: true,
	file_type_not_allowed: true,
	full_name_required: true,
	image_dimensions_not_allowed: true,
	invalid_cep: true,
	invalid_cnpj: true,
	invalid_cns: true,
	invalid_cpf: true,
	invalid_date: true,
	invalid_document: true,
	invalid_email: true,
	invalid_file_name: true,
	invalid_id: true,
	invalid_image: true,
	invalid_money: true,
	invalid_person_name: true,
	invalid_phone: true,
	invalid_pis: true,
	invalid_plate: true,
	invalid_renavam: true,
	invalid_slug: true,
	invalid_time: true,
	invalid_url: true,
	invalid_username: true,
	invalid_value: true,
	invalid_voter_id: true,
	invisible_characters: true,
	line_break_not_allowed: true,
	missing_timezone: true,
	must_accept: true,
	mutually_exclusive: true,
	not_a_multiple_of: true,
	not_a_number: true,
	not_an_integer: true,
	out_of_range: true,
	password_contains_context: true,
	password_has_whitespace: true,
	password_mismatch: true,
	password_sequential: true,
	password_too_long: true,
	password_too_weak: true,
	precision_exceeded: true,
	required: true,
	required_if_missing: true,
	reserved_value: true,
	sum_mismatch: true,
	too_long: true,
	too_many_decimals: true,
	too_many_lines: true,
	too_short: true,
	unsafe_integer: true,
	url_host_not_allowed: true,
	url_protocol_not_allowed: true,
	wrong_id_prefix: true,
} as const satisfies Record<FieldIssueCode, true>

describe('FieldIssueCode', () => {
	it('lists 68 codes, every one snake_case', () => {
		const codes = Object.keys(CODES)

		expect(codes.filter((code) => !isSnakeCase(code))).toEqual([])
		expect(codes).toHaveLength(68)
	})

	it('rejects a code that is not snake_case (negative control)', () => {
		expect(
			[
				'invalidEmail',
				'Invalid_email',
				'invalid-email',
				'1invalid',
				'_invalid',
				'',
			].filter(isSnakeCase),
		).toEqual([])
	})

	it.each([
		[
			'e-mail',
			EmailSchema(),
			'ana..maria@example.com',
		],
		[
			'cpf',
			CpfSchema(),
			'111.111.111-11',
		],
		[
			'password',
			PasswordSchema(),
			'abcdefghijkl',
		],
		[
			'url',
			UrlSchema(),
			'javascript:alert(1)',
		],
		[
			'boolean',
			BooleanInputSchema(),
			'yep',
		],
		[
			'missing value',
			EmailSchema(),
			undefined,
		],
	] as const)(
		'a refused %s resolves to a known snake_case code',
		(_name, schema, input) => {
			const result = schema.safeParse(input)

			expect(result.success).toBe(false)
			for (const candidate of result.error?.issues ?? []) {
				const code = issueCode(candidate)

				expect(isSnakeCase(code), code).toBe(true)
				expect(Object.keys(CODES), code).toContain(code)
			}
		},
	)
})
