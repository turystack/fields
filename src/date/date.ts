import z from 'zod'

import {
	type CivilDate,
	civilOf,
	compareCivil,
	formatCivil,
	fullYearsBetween,
	parseCivil,
} from './civil.js'

import { issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { isBlank } from '@/internal/sanitize.js'

/** ISO 8601 instant that carries an explicit offset. */
const OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i
const TIME = /^(\d{2}):(\d{2})(?::(\d{2}))?$/

const isMissing = (value: unknown): boolean => {
	if (value === undefined || value === null) {
		return true
	}

	if (typeof value !== 'string') {
		return false
	}

	return isBlank(value)
}

export type ClockOptions = {
	/** Injectable clock, so relative rules stay testable. Default `Date.now`. */
	now?: () => Date
	/** Time zone used to decide what "today" means. Default: system zone. */
	timeZone?: string
}

export type DateOnlyOptions = ClockOptions & {
	/** Latest accepted date, as `YYYY-MM-DD`. */
	max?: string
	/** Earliest accepted date, as `YYYY-MM-DD`. */
	min?: string
	/** Reject dates after today. Default `false`. */
	notFuture?: boolean
	/** Reject dates before today. Default `false`. */
	notPast?: boolean
}

const today = (options?: ClockOptions): CivilDate =>
	civilOf(options?.now?.() ?? new Date(), options?.timeZone)

/**
 * Calendar date held as `YYYY-MM-DD`, never as a `Date`.
 *
 * This is the schema that removes the classic off-by-one-day bug: parsing
 * `'2026-01-01'` with `z.coerce.date()` produces midnight UTC, which is
 * 31 December in São Paulo, so a birth date or a due date shifts by a day the
 * moment it is formatted back for the user. Keeping the value as a civil date
 * means no instant, no zone and no shift.
 *
 * It also accepts `DD/MM/YYYY`, which is what a Brazilian form field sends,
 * and rejects dates the calendar does not have - `new Date('2026-02-30')`
 * quietly becomes 2 March.
 *
 * @example
 * DateOnlySchema().parse('28/02/2026')                      // '2026-02-28'
 * DateOnlySchema().safeParse('2026-02-30')                  // invalid_date
 * DateOnlySchema({ notFuture: true }).safeParse('2999-01-01') // date_in_future
 */
export const DateOnlySchema = (options?: DateOnlyOptions) => {
	const { max, min, notFuture = false, notPast = false } = options ?? {}

	return z
		.unknown()
		.transform((value, context) => {
			const missing = isMissing(value)

			if (missing) {
				context.issues.push(issue('required', value))

				return z.NEVER
			}

			const civil = parseCivil(value, options?.timeZone)

			if (civil === undefined) {
				context.issues.push(issue('invalid_date', value))

				return z.NEVER
			}

			const iso = formatCivil(civil)
			const reference = today(options)

			if (notFuture) {
				const inFuture = compareCivil(civil, reference) > 0

				if (inFuture) {
					context.issues.push(issue('date_in_future', value))

					return z.NEVER
				}
			}

			if (notPast) {
				const inPast = compareCivil(civil, reference) < 0

				if (inPast) {
					context.issues.push(issue('date_in_past', value))

					return z.NEVER
				}
			}

			if (min !== undefined && iso < min) {
				context.issues.push(
					issue('out_of_range', value, {
						min,
					}),
				)

				return z.NEVER
			}

			if (max !== undefined && iso > max) {
				context.issues.push(
					issue('out_of_range', value, {
						max,
					}),
				)

				return z.NEVER
			}

			return iso
		})
		.meta({
			description: 'Calendar date, without time zone.',
			example: '2026-02-28',
			// Not published: `min`/`max` (JSON Schema bounds numbers, not dates)
			// and `notFuture`/`notPast`, which depend on the clock.
			...jsonSchema({
				format: 'date',
				type: 'string',
			}),
		})
}

export type BirthDateOptions = ClockOptions & {
	/** Highest accepted age in full years. Default `130`. */
	maxAge?: number
	/** Lowest accepted age in full years. Default `0`. */
	minAge?: number
}

/**
 * Birth date with an age range measured in full years, so someone whose
 * birthday falls later this year is not counted as a year older. Built on
 * `DateOnlySchema`, so the value never shifts a day across time zones, and the
 * clock is injectable so the test suite does not start failing on a birthday.
 *
 * @example
 * BirthDateSchema({ minAge: 18 }).safeParse('2020-01-01') // age_too_low
 */
export const BirthDateSchema = (options?: BirthDateOptions) => {
	const { maxAge = 130, minAge = 0 } = options ?? {}

	return DateOnlySchema({
		...options,
		notFuture: true,
	})
		.transform((value, context) => {
			const civil = parseCivil(value)

			if (civil === undefined) {
				return z.NEVER
			}

			const age = fullYearsBetween(civil, today(options))

			if (age < minAge) {
				context.issues.push(
					issue('age_too_low', value, {
						min_age: minAge,
					}),
				)

				return z.NEVER
			}

			if (age > maxAge) {
				context.issues.push(
					issue('age_too_high', value, {
						max_age: maxAge,
					}),
				)

				return z.NEVER
			}

			return value
		})
		.meta({
			description: 'Birth date.',
			example: '1990-02-28',
			// Not published: the age range, measured against the clock.
			...jsonSchema({
				format: 'date',
				type: 'string',
			}),
		})
}

export type DateTimeOptions = ClockOptions & {
	/** Reject instants without an explicit offset. Default `true`. */
	requireOffset?: boolean
	/** Reject instants after now. Default `false`. */
	notFuture?: boolean
	/** Reject instants before now. Default `false`. */
	notPast?: boolean
}

/**
 * Instant in time, returned as a `Date`. Unlike `z.coerce.date()` it refuses an
 * ISO string with no offset: `'2026-01-01T10:00'` means a different moment in
 * every zone, and accepting it hides the ambiguity until a report comes out
 * three hours off.
 *
 * @example
 * DateTimeSchema().parse('2026-01-01T10:00:00-03:00')  // Date
 * DateTimeSchema().safeParse('2026-01-01T10:00:00')    // missing_timezone
 */
export const DateTimeSchema = (options?: DateTimeOptions) => {
	const {
		notFuture = false,
		notPast = false,
		requireOffset = true,
	} = options ?? {}

	return z
		.unknown()
		.transform((value, context) => {
			const missing = isMissing(value)

			if (missing) {
				context.issues.push(issue('required', value))

				return z.NEVER
			}

			if (typeof value === 'string' && requireOffset) {
				const hasOffset = OFFSET.test(value.trim())

				if (!hasOffset) {
					context.issues.push(issue('missing_timezone', value))

					return z.NEVER
				}
			}

			const date =
				value instanceof Date
					? value
					: typeof value === 'string' || typeof value === 'number'
						? new Date(value)
						: undefined

			let invalidTime = false

			if (date !== undefined) {
				invalidTime = Number.isNaN(date.getTime())
			}

			if (date === undefined || invalidTime) {
				context.issues.push(issue('invalid_date', value))

				return z.NEVER
			}

			const reference = options?.now?.() ?? new Date()

			if (notFuture) {
				const inFuture = date.getTime() > reference.getTime()

				if (inFuture) {
					context.issues.push(issue('date_in_future', value))

					return z.NEVER
				}
			}

			if (notPast) {
				const inPast = date.getTime() < reference.getTime()

				if (inPast) {
					context.issues.push(issue('date_in_past', value))

					return z.NEVER
				}
			}

			return date
		})
		.meta({
			description: 'Instant with an explicit offset.',
			example: '2026-02-28T10:00:00-03:00',
			// `date-time` is RFC 3339, which requires the offset. Not published:
			// `notFuture`/`notPast`, which depend on the clock.
			...jsonSchema({
				format: 'date-time',
				type: 'string',
			}),
		})
}

export type PlannedDateTimeOptions = ClockOptions & {
	/** How many years ahead of now an instant may be. Default `5`. */
	yearsAhead?: number
}

/**
 * Day and time someone plans: a booking, a delivery, an expected return. It
 * refuses, as `out_of_range`, an instant further ahead than `yearsAhead` and
 * one before 1970, which are typing mistakes (`20226`, `0026`) that a column or
 * a window computed from it may not hold.
 *
 * A recent past passes: whether it is still in time is the domain's rule, with
 * the domain's own code. The bound moves with the clock, so it is absent from
 * the JSON Schema.
 *
 * @example
 * PlannedDateTimeSchema().safeParse('20226-01-01T10:00:00Z')
 * PlannedDateTimeSchema({ yearsAhead: 1 }).parse('2026-03-01T10:00:00-03:00')
 */
export const PlannedDateTimeSchema = ({
	now,
	yearsAhead = 5,
}: PlannedDateTimeOptions = {}) => {
	const base = DateTimeSchema({
		now,
	})

	return base
		.superRefine((instant, context) => {
			const horizon = now?.() ?? new Date()
			const max = new Date(horizon)

			max.setUTCFullYear(max.getUTCFullYear() + yearsAhead)

			const isWithin =
				instant.getTime() >= 0 && instant.getTime() <= max.getTime()

			if (!isWithin) {
				context.addIssue(
					issue('out_of_range', instant, {
						max: max.toISOString(),
					}),
				)
			}
		})
		.meta(base.meta() ?? {})
}

export type TimeOptions = {
	/** Require seconds. Default `false`. */
	seconds?: boolean
}

/**
 * Time of day as `HH:mm`, with real hour and minute ranges - a loose regex
 * accepts `25:99`, and `z.string()` accepts anything at all.
 *
 * @example
 * TimeSchema().parse(' 09:30 ')       // '09:30'
 * TimeSchema().safeParse('25:00')     // invalid_time
 */
export const TimeSchema = (options?: TimeOptions) => {
	const { seconds = false } = options ?? {}

	return z
		.unknown()
		.transform((value, context) => {
			const missing = isMissing(value)

			if (missing) {
				context.issues.push(issue('required', value))

				return z.NEVER
			}

			const match = typeof value === 'string' ? TIME.exec(value.trim()) : null

			if (match === null) {
				context.issues.push(issue('invalid_time', value))

				return z.NEVER
			}

			const hour = Number(match[1])
			const minute = Number(match[2])
			const second = match[3] === undefined ? 0 : Number(match[3])

			if (hour > 23 || minute > 59 || second > 59) {
				context.issues.push(issue('invalid_time', value))

				return z.NEVER
			}

			if (seconds && match[3] === undefined) {
				context.issues.push(issue('invalid_time', value))

				return z.NEVER
			}

			const base = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

			return seconds ? `${base}:${String(second).padStart(2, '0')}` : base
		})
		.meta({
			description: 'Time of day.',
			example: '09:30',
			// Not `format: time`: RFC 3339 `full-time` requires seconds and an
			// offset, and this value carries neither.
			...jsonSchema({
				maxLength: seconds ? 8 : 5,
				minLength: seconds ? 8 : 5,
				pattern: seconds
					? '^(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d$'
					: '^(?:[01]\\d|2[0-3]):[0-5]\\d$',
				type: 'string',
			}),
		})
}
