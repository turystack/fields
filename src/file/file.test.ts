import { describe, expect, it } from 'vitest'
import z from 'zod'

import {
	FileSchema,
	ImageSchema,
	imageFitsBounds,
	imageSizeOf,
} from './file.js'

import { issueCode } from '@/internal/issue.js'

const codeOf = (result: { error?: z.ZodError }): string =>
	result.error === undefined ? 'success' : issueCode(result.error.issues[0]!)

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

describe('FileSchema', () => {
	it('should accept a consistent file', () => {
		expect(codeOf(FileSchema().safeParse(fileOf('a.png', 'image/png')))).toBe(
			'success',
		)
	})

	it('should reject a mime type the name contradicts', () => {
		expect(
			codeOf(FileSchema().safeParse(fileOf('payload.png', 'application/pdf'))),
		).toBe('file_extension_mismatch')
	})

	it('should reject a type outside the allowlist', () => {
		expect(
			codeOf(
				FileSchema({
					accept: [
						'image/*',
					],
				}).safeParse(fileOf('a.pdf', 'application/pdf')),
			),
		).toBe('file_type_not_allowed')
	})

	it('should accept a wildcard match', () => {
		expect(
			codeOf(
				FileSchema({
					accept: [
						'image/*',
					],
				}).safeParse(fileOf('a.png', 'image/png')),
			),
		).toBe('success')
	})

	it.each([
		'../escape.png',
		'dir/a.png',
		'.hidden.png',
	])('should reject the file name %j', (name) => {
		expect(codeOf(FileSchema().safeParse(fileOf(name, 'image/png')))).toBe(
			'invalid_file_name',
		)
	})

	it('should reject a name hiding its extension behind a bidi override', () => {
		expect(
			codeOf(FileSchema().safeParse(fileOf('a\u202Egnp.exe', 'image/png'))),
		).toBe('invalid_file_name')
	})

	it('should reject a name that is empty', () => {
		expect(codeOf(FileSchema().safeParse(fileOf('  ', 'image/png')))).toBe(
			'invalid_file_name',
		)
	})

	it('should reject a known type whose name has no extension', () => {
		expect(codeOf(FileSchema().safeParse(fileOf('photo', 'image/png')))).toBe(
			'file_extension_mismatch',
		)
	})

	it('should neither check nor publish extensions when strictExtension is off', () => {
		const schema = FileSchema({
			accept: [
				'image/png',
			],
			strictExtension: false,
		})
		const published = z.toJSONSchema(schema, {
			io: 'input',
			unrepresentable: 'any',
		})

		expect(codeOf(schema.safeParse(fileOf('photo', 'image/png')))).toBe(
			'success',
		)
		expect(published).toMatchObject({
			'x-accept': [
				'image/png',
			],
		})
		expect(published).not.toHaveProperty('x-extensions')
	})

	it('should apply the size bounds', () => {
		expect(
			codeOf(
				FileSchema({
					maxSize: 2,
				}).safeParse(fileOf('a.png', 'image/png', 4)),
			),
		).toBe('file_too_large')
		expect(
			codeOf(FileSchema().safeParse(fileOf('a.png', 'image/png', 0))),
		).toBe('required')
	})

	it('should report a value that is not a file as required', () => {
		expect(codeOf(FileSchema().safeParse('a.png'))).toBe('required')
	})
})

describe('ImageSchema', () => {
	it('should reject svg, which executes script when served inline', () => {
		expect(
			codeOf(ImageSchema().safeParse(fileOf('a.svg', 'image/svg+xml'))),
		).toBe('file_type_not_allowed')
	})

	it('should accept a raster image', () => {
		expect(
			codeOf(ImageSchema().safeParse(fileOf('a.webp', 'image/webp'))),
		).toBe('success')
	})
})

const bytesOf = (...parts: (number[] | string)[]): Uint8Array =>
	new Uint8Array(
		parts.flatMap((part) =>
			typeof part === 'string'
				? [
						...part,
					].map((character) => character.charCodeAt(0))
				: part,
		),
	)

const be32 = (value: number) => [
	(value >>> 24) & 0xff,
	(value >>> 16) & 0xff,
	(value >>> 8) & 0xff,
	value & 0xff,
]
const be16 = (value: number) => [
	(value >> 8) & 0xff,
	value & 0xff,
]
const le16 = (value: number) => [
	value & 0xff,
	(value >> 8) & 0xff,
]
const le24 = (value: number) => [
	value & 0xff,
	(value >> 8) & 0xff,
	(value >> 16) & 0xff,
]

const png = (width: number, height: number) =>
	bytesOf(
		[
			0x89,
		],
		'PNG\r\n\x1a\n',
		be32(13),
		'IHDR',
		be32(width),
		be32(height),
		[
			8,
			6,
			0,
			0,
			0,
		],
	)

const gif = (width: number, height: number) =>
	bytesOf(
		'GIF89a',
		le16(width),
		le16(height),
		[
			0,
			0,
			0,
		],
	)

/** An APP0 segment before the frame, as a camera writes one. */
const jpeg = (width: number, height: number) =>
	bytesOf(
		[
			0xff,
			0xd8,
			0xff,
			0xe0,
		],
		be16(16),
		'JFIF\x00',
		[
			1,
			1,
			0,
			0,
			1,
			0,
			1,
			0,
			0,
		],
		[
			0xff,
			0xc0,
		],
		be16(17),
		[
			8,
		],
		be16(height),
		be16(width),
		[
			3,
			1,
			0x22,
			0,
		],
	)

const webp = (width: number, height: number) =>
	bytesOf(
		'RIFF',
		[
			0,
			0,
			0,
			0,
		],
		'WEBPVP8X',
		[
			10,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
		],
		le24(width - 1),
		le24(height - 1),
	)

const imageOf = (bytes: Uint8Array, name: string, type: string) =>
	new File(
		[
			bytes as Uint8Array<ArrayBuffer>,
		],
		name,
		{
			type,
		},
	)

const asyncCodeOf = async (
	result: Promise<{
		error?: z.ZodError
	}>,
): Promise<string> => codeOf(await result)

describe('imageSizeOf', () => {
	it('should read the dimensions from the header of each accepted format', () => {
		for (const bytes of [
			png(640, 480),
			gif(640, 480),
			jpeg(640, 480),
			webp(640, 480),
		]) {
			expect(imageSizeOf(bytes)).toEqual({
				height: 480,
				width: 640,
			})
		}
	})

	it('should read a lossy WebP, ignoring its scale bits', () => {
		const lossy = bytesOf(
			'RIFF',
			[
				0,
				0,
				0,
				0,
			],
			'WEBPVP8 ',
			[
				0,
				0,
				0,
				0,
			],
			[
				0,
				0,
				0,
				0x9d,
				0x01,
				0x2a,
			],
			le16(640 | 0x4000),
			le16(480 | 0x8000),
		)

		expect(imageSizeOf(lossy)).toEqual({
			height: 480,
			width: 640,
		})
	})

	it('should read a lossless WebP', () => {
		// A whole one-pixel file, as a decoder reads it.
		const onePixel = Uint8Array.from(
			atob('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='),
			(character) => character.charCodeAt(0),
		)

		expect(imageSizeOf(onePixel)).toEqual({
			height: 1,
			width: 1,
		})

		const packed = (640 - 1) | ((480 - 1) << 14)
		const lossless = bytesOf(
			'RIFF',
			[
				0,
				0,
				0,
				0,
			],
			'WEBPVP8L',
			[
				0,
				0,
				0,
				0,
				0x2f,
			],
			le16(packed & 0xffff),
			le16(packed >>> 16),
			[
				0,
				0,
				0,
				0,
				0,
			],
		)

		expect(imageSizeOf(lossless)).toEqual({
			height: 480,
			width: 640,
		})
	})

	it('should read nothing from a WebP whose first chunk is unknown', () => {
		const bytes = webp(640, 480)

		bytes.set(bytesOf('ICCP'), 12)

		expect(imageSizeOf(bytes)).toBeUndefined()
	})

	it('should skip the fill bytes before a JPEG marker', () => {
		const bytes = jpeg(640, 480)
		const filled = new Uint8Array([
			...bytes.subarray(0, 20),
			0xff,
			0xff,
			...bytes.subarray(20),
		])

		expect(imageSizeOf(filled)).toEqual({
			height: 480,
			width: 640,
		})
	})

	it('should read nothing from a JPEG whose segments are broken', () => {
		const bytes = jpeg(640, 480)

		bytes[20] = 0x00

		expect(imageSizeOf(bytes)).toBeUndefined()
	})

	it('should read nothing from bytes that are no image, or cut short', () => {
		expect(imageSizeOf(new Uint8Array(4))).toBeUndefined()
		expect(imageSizeOf(png(1, 1).subarray(0, 20))).toBeUndefined()
		expect(imageSizeOf(jpeg(1, 1).subarray(0, 12))).toBeUndefined()
	})
})

describe('imageFitsBounds', () => {
	const bounds = {
		maxHeight: 1080,
		maxWidth: 1920,
		minHeight: 32,
		minWidth: 64,
	}

	it('should hold each bound inclusive', () => {
		expect(
			imageFitsBounds(
				{
					height: 1080,
					width: 1920,
				},
				bounds,
			),
		).toBe(true)
		expect(
			imageFitsBounds(
				{
					height: 32,
					width: 64,
				},
				bounds,
			),
		).toBe(true)
	})

	it('should refuse a size past any one bound', () => {
		for (const size of [
			{
				height: 10,
				width: 1921,
			},
			{
				height: 1081,
				width: 100,
			},
			{
				height: 100,
				width: 63,
			},
			{
				height: 31,
				width: 100,
			},
		]) {
			expect(imageFitsBounds(size, bounds)).toBe(false)
		}
	})

	it('should check nothing an absent bound would have', () => {
		expect(
			imageFitsBounds(
				{
					height: 1,
					width: 99_999,
				},
				{},
			),
		).toBe(true)
	})
})

describe('ImageSchema bounds', () => {
	const bounded = ImageSchema({
		maxHeight: 1080,
		maxWidth: 1920,
		minWidth: 64,
	})

	it('should accept an image inside its bounds', async () => {
		expect(
			await asyncCodeOf(
				bounded.safeParseAsync(imageOf(png(1920, 1080), 'a.png', 'image/png')),
			),
		).toBe('success')
	})

	it('should refuse an image outside its bounds, with the measured size', async () => {
		for (const file of [
			imageOf(png(1921, 10), 'a.png', 'image/png'),
			imageOf(jpeg(100, 1081), 'a.jpg', 'image/jpeg'),
			imageOf(gif(63, 63), 'a.gif', 'image/gif'),
		]) {
			const result = await bounded.safeParseAsync(file)

			expect(codeOf(result)).toBe('image_dimensions_not_allowed')
			expect(result.error?.issues[0]).toMatchObject({
				params: {
					max_height: 1080,
					max_width: 1920,
					min_width: 64,
				},
			})
		}
	})

	it('should refuse an image whose header it cannot read', async () => {
		expect(
			await asyncCodeOf(
				bounded.safeParseAsync(fileOf('a.png', 'image/png', 32)),
			),
		).toBe('invalid_image')
	})

	it('should run the file checks before measuring', async () => {
		expect(
			await asyncCodeOf(
				bounded.safeParseAsync(fileOf('a.svg', 'image/svg+xml')),
			),
		).toBe('file_type_not_allowed')
	})

	it('should refuse a synchronous parse of a bounded image rather than skip the bounds', () => {
		expect(() =>
			bounded.safeParse(imageOf(png(1, 1), 'a.png', 'image/png')),
		).toThrow()
	})

	it('should keep an image without bounds synchronous', () => {
		expect(
			codeOf(ImageSchema().safeParse(imageOf(png(1, 1), 'a.png', 'image/png'))),
		).toBe('success')
	})
})
