import z from 'zod'

import { check, issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { isBlank, type SanitizeOptions, sanitize } from '@/internal/sanitize.js'

export type TextOptions = SanitizeOptions & {
	/** Maximum length in code points. Default `255`. */
	max?: number
	/** Minimum length in code points. Default `1`. */
	min?: number
}

/** Counts code points, so an emoji counts as one character and not two. */
const size = (value: string): number =>
	[
		...value,
	].length

/** Text holding nothing but whitespace; anything that is not text is not blank. */
const isBlankText = (value: unknown): boolean => {
	if (typeof value !== 'string') {
		return false
	}

	return isBlank(value)
}

const describe = (description: string, example: string) => ({
	description,
	example,
})

/**
 * Not blank: some character that is not whitespace. Sanitizing only removes
 * or folds characters, so a value that survives it always carries one.
 */
const NOT_BLANK = '\\S'

/**
 * Text field that rejects whitespace-only and invisible-only input as
 * `required`, not as `too_short`. Sanitizes before measuring, so the length
 * limits apply to the value that actually reaches the database.
 *
 * Length is counted in code points, matching how Postgres counts `varchar`.
 *
 * @example
 * RequiredStringSchema().parse('  Ana   Maria ')  // 'Ana Maria'
 * RequiredStringSchema().safeParse('   ')         // required
 * RequiredStringSchema().safeParse('\u200B')      // required
 */
export const RequiredStringSchema = (options?: TextOptions) => {
	const { max = 255, min = 1, ...sanitizeOptions } = options ?? {}

	return z
		.string()
		.overwrite((value) => sanitize(value, sanitizeOptions))
		.refine((value) => value.length > 0, {
			...check('required'),
			abort: true,
		})
		.refine(
			(value) => size(value) >= min,
			check('too_short', {
				min,
			}),
		)
		.refine(
			(value) => size(value) <= max,
			check('too_long', {
				max,
			}),
		)
		.meta({
			...describe(
				`Required text between ${min} and ${max} characters.`,
				'Ana Maria',
			),
			...jsonSchema({
				maxLength: max,
				minLength: min,
				pattern: NOT_BLANK,
				type: 'string',
			}),
		})
}

/**
 * Optional text where blank input collapses to `undefined`. Prevents empty
 * strings from being written as if the user had typed something - `z.string()
 * .optional()` accepts `''` and stores it.
 *
 * @example
 * OptionalStringSchema().parse('   ')      // undefined
 * OptionalStringSchema().parse(null)       // undefined
 * OptionalStringSchema().parse(' hi ')     // 'hi'
 */
export const OptionalStringSchema = (options?: TextOptions) =>
	z.preprocess((value) => {
		if (value === null) {
			return undefined
		}

		const blankText = isBlankText(value)

		return blankText ? undefined : value
	}, RequiredStringSchema(options).optional())

/**
 * Optional text where blank input collapses to `null`, so a nullable column
 * never has to distinguish between `''` and `NULL`.
 *
 * @example
 * NullableStringSchema().parse('   ')   // null
 * NullableStringSchema().parse(' hi ')  // 'hi'
 */
export const NullableStringSchema = (options?: TextOptions) =>
	z.preprocess((value) => {
		if (value === undefined) {
			return null
		}

		const blankText = isBlankText(value)

		return blankText ? null : value
		// `prefault` is what publishes the key as one a request may leave out.
	}, RequiredStringSchema(options).nullable().prefault(null))

/**
 * Text that must stay on a single line. Rejects line breaks instead of
 * silently folding them, which is what a name field pasted from a PDF or a
 * spreadsheet cell needs.
 *
 * @example
 * SingleLineSchema().safeParse('Ana\nMaria')  // line_break_not_allowed
 */
export const SingleLineSchema = (options?: TextOptions) =>
	z
		.string()
		.refine((value) => !/[\r\n]/.test(value), {
			...check('line_break_not_allowed'),
			abort: true,
		})
		.overwrite((value) =>
			sanitize(value, {
				...options,
				multiline: false,
			}),
		)
		.refine((value) => value.length > 0, {
			...check('required'),
			abort: true,
		})
		.refine(
			(value) => size(value) >= (options?.min ?? 1),
			check('too_short', {
				min: options?.min ?? 1,
			}),
		)
		.refine(
			(value) => size(value) <= (options?.max ?? 255),
			check('too_long', {
				max: options?.max ?? 255,
			}),
		)
		.meta({
			...describe('Single-line text.', 'Ana Maria'),
			...jsonSchema({
				maxLength: options?.max ?? 255,
				minLength: options?.min ?? 1,
				pattern: '^[^\\r\\n]*\\S[^\\r\\n]*$',
				type: 'string',
			}),
		})

export type MultilineOptions = TextOptions & {
	/** Maximum length of any single line, in code points. */
	maxLineLength?: number
	/** Maximum number of lines. */
	maxLines?: number
}

/**
 * Free-form text that keeps line breaks. Normalizes `\r\n` to `\n`, trims each
 * line, collapses runs of blank lines and can cap the number and length of
 * lines - none of which `z.string()` does.
 *
 * @example
 * MultilineSchema().parse('a  \r\n\r\n\r\n  b')  // 'a\n\nb'
 * MultilineSchema({ maxLines: 2 }).safeParse('a\nb\nc')  // too_many_lines
 */
export const MultilineSchema = (options?: MultilineOptions) => {
	const {
		max = 5000,
		maxLineLength,
		maxLines,
		min = 1,
		...sanitizeOptions
	} = options ?? {}

	return z
		.string()
		.overwrite((value) =>
			sanitize(value, {
				...sanitizeOptions,
				multiline: true,
			}),
		)
		.refine((value) => value.length > 0, {
			...check('required'),
			abort: true,
		})
		.refine(
			(value) => size(value) >= min,
			check('too_short', {
				min,
			}),
		)
		.refine(
			(value) => size(value) <= max,
			check('too_long', {
				max,
			}),
		)
		.superRefine((value, context) => {
			const lines = value.split('\n')

			if (maxLines !== undefined && lines.length > maxLines) {
				context.addIssue(
					issue('too_many_lines', value, {
						max_lines: maxLines,
					}),
				)
			}

			if (maxLineLength !== undefined) {
				const lineTooLong = lines.some((line) => size(line) > maxLineLength)

				if (lineTooLong) {
					context.addIssue(
						issue('too_long', value, {
							max_line_length: maxLineLength,
						}),
					)
				}
			}
		})
		.meta({
			...describe('Multi-line text.', 'First line\nSecond line'),
			// `maxLineLength` is not published: a pattern counts UTF-16 units
			// once a generator drops the `u` flag, and this check counts code
			// points, so the client would reject lines the server accepts.
			...jsonSchema({
				maxLength: max,
				minLength: min,
				pattern:
					maxLines === undefined
						? NOT_BLANK
						: `^(?=[\\s\\S]*\\S)[^\\n]*(?:\\n[^\\n]*){0,${Math.max(maxLines - 1, 0)}}$`,
				type: 'string',
			}),
		})
}
