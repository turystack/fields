import { mebibytes, megabytes } from '@turystack/units'
import { describe, expect, it } from 'vitest'
import z from 'zod'

import { FileSchema, ImageSchema } from './file.js'

import { issueCode } from '@/internal/issue.js'

const fileOf = (size: number) =>
	new File(
		[
			new Uint8Array(size),
		],
		'a.pdf',
		{
			type: 'application/pdf',
		},
	)

const codeOf = (result: { error?: z.ZodError }): string =>
	result.error === undefined ? 'success' : issueCode(result.error.issues[0]!)

const maxSizeOf = (schema: z.ZodType): unknown =>
	(
		z.toJSONSchema(schema, {
			io: 'input',
			unrepresentable: 'any',
		}) as Record<string, unknown>
	)['x-max-size']

describe('file size limits from @turystack/units', () => {
	it('should default to 5 MiB, binary, inclusive', () => {
		expect(maxSizeOf(FileSchema())).toBe(mebibytes(5))
		expect(maxSizeOf(ImageSchema())).toBe(mebibytes(5))
		expect(codeOf(FileSchema().safeParse(fileOf(mebibytes(5))))).toBe('success')
		expect(codeOf(FileSchema().safeParse(fileOf(mebibytes(5) + 1)))).toBe(
			'file_too_large',
		)
	})

	it('should tell an SI limit from a binary one', () => {
		const si = FileSchema({
			maxSize: megabytes(5),
		})
		const between = fileOf(megabytes(5) + 1) // over 5 MB, under 5 MiB

		expect(maxSizeOf(si)).toBe(5_000_000)
		expect(codeOf(si.safeParse(between))).toBe('file_too_large')
		expect(codeOf(FileSchema().safeParse(between))).toBe('success')
	})

	it('should carry the limit in bytes as the issue parameter', () => {
		const result = FileSchema({
			maxSize: megabytes(1),
		}).safeParse(fileOf(megabytes(1) + 1))
		const params = (
			result.error?.issues[0] as {
				params?: unknown
			}
		)?.params

		expect(params).toMatchObject({
			max_size: 1_000_000,
		})
	})
})
