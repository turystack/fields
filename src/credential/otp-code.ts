import z from 'zod'

import { check } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { sanitize } from '@/internal/sanitize.js'

export type OtpCodeOptions = {
	/** Number of digits. Default `6`. */
	length?: number
}

/**
 * One-time code sent by email or SMS. Trims the value a user pastes from the
 * message - surrounding spaces and the invisible characters a mail client
 * adds - and accepts digits only, so `'12 34 56'` or `'l23456'` fail here
 * instead of failing the code comparison with a misleading "wrong code".
 *
 * Codes come from the existing taxonomy, so no message table has to grow:
 * blank is `required`, a non-digit is `invalid_value`, and a wrong count of
 * digits is `too_short` or `too_long`.
 *
 * @example
 * OtpCodeSchema().parse(' 123456 ')      // '123456'
 * OtpCodeSchema().safeParse('12a456')    // invalid_value
 * OtpCodeSchema().safeParse('12345')     // too_short
 */
export const OtpCodeSchema = (options?: OtpCodeOptions) => {
	const { length = 6 } = options ?? {}

	return z
		.string()
		.overwrite((value) =>
			sanitize(value, {
				whitespace: 'trim',
			}),
		)
		.refine((value) => value.length > 0, {
			...check('required'),
			abort: true,
		})
		.refine((value) => /^\d+$/.test(value), {
			...check('invalid_value'),
			abort: true,
		})
		.refine((value) => value.length >= length, {
			...check('too_short', {
				min: length,
			}),
			abort: true,
		})
		.refine(
			(value) => value.length <= length,
			check('too_long', {
				max: length,
			}),
		)
		.meta({
			description: `One-time code of ${length} digits.`,
			example: '123456'.padEnd(length, '0').slice(0, length),
			...jsonSchema({
				maxLength: length,
				minLength: length,
				pattern: `^\\d{${length}}$`,
				type: 'string',
			}),
		})
}
