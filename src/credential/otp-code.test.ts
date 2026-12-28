import { describe, expect, it } from 'vitest'

import { OtpCodeSchema } from './otp-code.js'

describe('OtpCodeSchema', () => {
	const paramsOf = (value: unknown) =>
		(
			OtpCodeSchema().safeParse(value).error?.issues[0] as
				| {
						params?: unknown
				  }
				| undefined
		)?.params

	it('should trim what a user pastes', () => {
		expect(OtpCodeSchema().parse(' 123456\u200B ')).toBe('123456')
	})

	it.each([
		[
			'',
			{
				code: 'required',
			},
		],
		[
			'   ',
			{
				code: 'required',
			},
		],
		[
			'12 456',
			{
				code: 'invalid_value',
			},
		],
		[
			'l23456',
			{
				code: 'invalid_value',
			},
		],
		[
			'12345',
			{
				code: 'too_short',
				min: 6,
			},
		],
		[
			'1234567',
			{
				code: 'too_long',
				max: 6,
			},
		],
	])('should reject %j', (value, params) => {
		expect(paramsOf(value)).toEqual(params)
	})
})
