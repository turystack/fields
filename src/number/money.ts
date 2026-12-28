import { minorUnitDigits } from '@turystack/units'
import z from 'zod'

import { type FieldIssue, numeric, rangeIssues } from './numeric.js'
import type { Separator } from './parse.js'
import { toFixedString, toScaledInteger } from './parse.js'

import { issue } from '@/internal/issue.js'
import { byDirection, jsonSchema } from '@/internal/json-schema.js'

export type MoneyOptions = {
	/**
	 * ISO 4217 code. It sets the default `scale` — the currency's minor-unit
	 * digits from `@turystack/units` (`2` for BRL, `0` for JPY, `3` for KWD) —
	 * and names the amount in the published document. An unknown code throws
	 * when the schema is built. Default `'BRL'`.
	 */
	currency?: string
	/** Largest accepted amount, in minor units. */
	maxCents?: number
	/** Smallest accepted amount, in minor units. Default `0`. */
	minCents?: number
	/**
	 * Minor units per major unit, as a power of ten. Default: the currency's
	 * ISO 4217 minor unit. Set it only for an amount finer than the currency,
	 * such as a fuel price per litre at three decimals.
	 */
	scale?: number
	/** Which character separates the decimal part. Default `'auto'`. */
	separator?: Separator
}

/**
 * Monetary amount, parsed from a masked field and returned as an integer in
 * minor units. Money never becomes a float here: the cents are assembled from
 * the digit string, so `1.005` yields `100` with `Math.round(value * 100)` but
 * `1005` at scale three, and no total ever drifts by a cent.
 *
 * Extra decimal places are rejected instead of rounded, because rounding a
 * price the user typed is a decision the server should not make silently. How
 * many places a currency has is ISO 4217's answer, read from
 * `@turystack/units`, so a yen amount with centavos is refused too.
 *
 * @example
 * MoneySchema().parse('R$ 1.234,56')          // 123456
 * MoneySchema().safeParse('10,999')           // too_many_decimals
 * MoneySchema().safeParse('')                 // required
 * MoneySchema({ currency: 'JPY' }).safeParse('10,5') // too_many_decimals
 * MoneySchema({ currency: 'KWD' }).parse('1.234')   // 1234
 */
export const MoneySchema = (options?: MoneyOptions) => {
	const {
		currency = 'BRL',
		maxCents,
		minCents = 0,
		separator = 'auto',
	} = options ?? {}
	// Called even when `scale` is set, so an unknown currency fails here.
	const digits = minorUnitDigits(currency)
	const scale = options?.scale ?? digits

	const parser = numeric(
		separator,
		(parsed, raw) => {
			if (parsed.fraction.length > scale) {
				return [
					issue('too_many_decimals', raw, {
						scale,
					}),
				]
			}

			const cents = toScaledInteger(parsed, scale)

			const safeCents = Number.isSafeInteger(cents)

			if (!safeCents) {
				return [
					issue('unsafe_integer', raw),
				]
			}

			return rangeIssues(
				cents,
				{
					max: maxCents,
					min: minCents,
				},
				raw,
			)
		},
		(parsed) => toScaledInteger(parsed, scale),
	)
	const unit = 10 ** scale

	// The request carries the amount in major units (`12.34`), the response in
	// minor units (`1234`), so each side publishes its own keywords.
	return byDirection(parser, {
		input: jsonSchema({
			description: `Amount in ${currency} major units.`,
			example: 1234.56,
			maximum: maxCents === undefined ? undefined : maxCents / unit,
			minimum: minCents / unit,
			multipleOf: 1 / unit,
			type: 'number',
		}),
		output: jsonSchema({
			description: `Amount in ${currency} minor units.`,
			example: 123456,
			maximum: maxCents ?? Number.MAX_SAFE_INTEGER,
			minimum: minCents,
			type: 'integer',
		}),
	})
}

export type DecimalOptions = {
	/** Total number of digits allowed, as in `numeric(precision, scale)`. */
	precision: number
	/** Digits allowed after the decimal point. */
	scale: number
	/** Which character separates the decimal part. Default `'auto'`. */
	separator?: Separator
}

/**
 * Fixed-precision decimal returned as a normalized string, mirroring a
 * `numeric(precision, scale)` column. Validating precision here is what stops
 * an `INSERT` from failing at runtime on a value Zod happily accepted, and
 * keeping the value as a string means no digit is lost to binary floating
 * point on the way to the database.
 *
 * @example
 * DecimalSchema({ precision: 6, scale: 2 }).parse('1.234,5')   // '1234.50'
 * DecimalSchema({ precision: 4, scale: 2 }).safeParse('12345') // precision_exceeded
 */
export const DecimalSchema = (options: DecimalOptions) => {
	const { precision, scale, separator = 'auto' } = options
	// A precision equal to the scale leaves no integer digit; the pattern still
	// needs one, so it accepts a little more than the check does.
	const integerDigits = Math.max(precision - scale, 1)

	return numeric(
		separator,
		(parsed, raw) => {
			const found: FieldIssue[] = []

			if (parsed.fraction.length > scale) {
				found.push(
					issue('too_many_decimals', raw, {
						scale,
					}),
				)
			}

			if (parsed.integer.length > precision - scale) {
				found.push(
					issue('precision_exceeded', raw, {
						precision,
						scale,
					}),
				)
			}

			return found
		},
		(parsed) => toFixedString(parsed, scale),
	).meta({
		description: `Decimal with precision ${precision} and scale ${scale}.`,
		example: '1234.50',
		...jsonSchema({
			maxLength: 1 + integerDigits + (scale === 0 ? 0 : scale + 1),
			minLength: 1 + (scale === 0 ? 0 : scale + 1),
			pattern:
				scale === 0
					? `^-?\\d{1,${integerDigits}}$`
					: `^-?\\d{1,${integerDigits}}\\.\\d{${scale}}$`,
			type: 'string',
		}),
	})
}
