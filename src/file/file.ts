import { mebibytes } from '@turystack/units'
import z from 'zod'

import { issue } from '@/internal/issue.js'
import { jsonSchema } from '@/internal/json-schema.js'
import { sanitize } from '@/internal/sanitize.js'

/** Extensions each MIME type is allowed to carry. */
const EXTENSIONS: Record<string, readonly string[]> = {
	'application/pdf': [
		'pdf',
	],
	'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [
		'xlsx',
	],
	'application/zip': [
		'zip',
	],
	'image/gif': [
		'gif',
	],
	'image/jpeg': [
		'jpg',
		'jpeg',
	],
	'image/png': [
		'png',
	],
	'image/svg+xml': [
		'svg',
	],
	'image/webp': [
		'webp',
	],
	'text/csv': [
		'csv',
	],
	'text/plain': [
		'txt',
	],
}

/** Names that would escape the upload directory or confuse the shell. */
const UNSAFE_NAME = /[/\\]|^\.|\.\.|^\s|\s$/

const matches = (mime: string, allowed: readonly string[]): boolean =>
	allowed.some((entry) => {
		const wildcard = entry.endsWith('/*')

		return wildcard ? mime.startsWith(entry.slice(0, -1)) : entry === mime
	})

export type FileOptions = {
	/** Accepted MIME types. Wildcards such as `'image/*'` are allowed. */
	accept?: readonly string[]
	/**
	 * Largest accepted size in bytes. Write it with the `@turystack/units`
	 * helper that names its system — `megabytes(10)` (10 000 000) or
	 * `mebibytes(10)` (10 485 760) — never as `10 * 1024 * 1024`. Default
	 * `mebibytes(5)`.
	 */
	maxSize?: number
	/** Smallest accepted size in bytes. Default `1`, so empty files fail. */
	minSize?: number
	/** Reject a name whose extension contradicts its MIME type. Default `true`. */
	strictExtension?: boolean
}

/**
 * The extensions each accepted MIME type may carry, as `strictExtension`
 * enforces them: an exact type, or every known type a wildcard covers. A type
 * the table does not know is checked for nothing, so it publishes nothing.
 */
const extensionsOf = (
	accept: readonly string[],
): Record<string, readonly string[]> =>
	Object.fromEntries(
		Object.entries(EXTENSIONS).filter(([mime]) => matches(mime, accept)),
	)

/**
 * The limits a file field publishes as OpenAPI extensions, beside the
 * `format: binary` JSON Schema has for a file's bytes. JSON Schema has no
 * keyword for a file's size, type or name, so each limit is declared once,
 * from the option that validates it, under an `x-` key the generated client
 * reads to state the limits and filter the picker before the upload (SCH-12).
 */
const fileExtensions = (options: {
	accept: readonly string[] | undefined
	maxSize: number
	minSize: number
	strictExtension: boolean
}): Record<string, unknown> => {
	const { accept, maxSize, minSize, strictExtension } = options
	const extensions: Record<string, unknown> = {
		'x-max-size': maxSize,
		'x-min-size': minSize,
	}

	if (accept !== undefined) {
		extensions['x-accept'] = [
			...accept,
		]

		if (strictExtension) {
			extensions['x-extensions'] = extensionsOf(accept)
		}
	}

	return extensions
}

/**
 * Pixel bounds an image field enforces, read from the file's own header.
 * The same names are what a storage context declares, so the server measures
 * a committed upload against the bounds the form was built from.
 */
export type ImageBounds = {
	maxHeight?: number
	maxWidth?: number
	minHeight?: number
	minWidth?: number
}

const hasBounds = (bounds: ImageBounds): boolean =>
	Object.values(bounds).some((value) => value !== undefined)

/**
 * Whether a measured image fits its bounds — each bound inclusive, an absent
 * one unchecked. The one comparison `ImageSchema` and a server-side check
 * share, so the two can never disagree on an edge.
 */
export const imageFitsBounds = (
	size: {
		height: number
		width: number
	},
	bounds: ImageBounds,
): boolean => {
	const { height, width } = size
	const outside =
		(bounds.maxWidth !== undefined && width > bounds.maxWidth) ||
		(bounds.maxHeight !== undefined && height > bounds.maxHeight) ||
		(bounds.minWidth !== undefined && width < bounds.minWidth) ||
		(bounds.minHeight !== undefined && height < bounds.minHeight)

	return !outside
}

/**
 * The file checks, then — for an image with bounds — its dimensions, and
 * the published document built from the same option values.
 */
const fileField = (options: FileOptions | undefined, bounds: ImageBounds) => {
	const {
		accept,
		maxSize = mebibytes(5),
		minSize = 1,
		strictExtension = true,
	} = options ?? {}

	const checked = z.unknown().transform((value, context) => {
		if (!(value instanceof File)) {
			context.issues.push(issue('required', value))

			return z.NEVER
		}

		const name = sanitize(value.name, {
			whitespace: 'trim',
		})

		let invalidName = name.length === 0

		if (!invalidName) {
			invalidName = UNSAFE_NAME.test(name)
		}

		if (!invalidName) {
			invalidName = name !== value.name.trim()
		}

		if (invalidName) {
			context.issues.push(issue('invalid_file_name', value.name))

			return z.NEVER
		}

		if (value.size < minSize) {
			context.issues.push(issue('required', value.size))

			return z.NEVER
		}

		if (value.size > maxSize) {
			context.issues.push(
				issue('file_too_large', value.size, {
					max_size: maxSize,
				}),
			)

			return z.NEVER
		}

		if (accept !== undefined) {
			const acceptedType = matches(value.type, accept)

			if (!acceptedType) {
				context.issues.push(
					issue('file_type_not_allowed', value.type, {
						accept,
					}),
				)

				return z.NEVER
			}
		}

		const hasExtension = name.includes('.')
		const extension = hasExtension
			? name.slice(name.lastIndexOf('.') + 1).toLowerCase()
			: ''
		const expected = EXTENSIONS[value.type]

		if (strictExtension && expected !== undefined) {
			const expectedExtension = expected.includes(extension)

			if (!expectedExtension) {
				context.issues.push(
					issue('file_extension_mismatch', name, {
						expected,
						type: value.type,
					}),
				)

				return z.NEVER
			}
		}

		return value
	})

	const measured = hasBounds(bounds)
		? checked.superRefine(async (file, context) => {
				const size = imageSizeOf(new Uint8Array(await file.arrayBuffer()))

				if (size === undefined) {
					context.addIssue(issue('invalid_image', file.type))

					return
				}

				const { height, width } = size
				const fits = imageFitsBounds(size, bounds)

				if (!fits) {
					context.addIssue(
						issue(
							'image_dimensions_not_allowed',
							{
								height,
								width,
							},
							{
								height,
								max_height: bounds.maxHeight,
								max_width: bounds.maxWidth,
								min_height: bounds.minHeight,
								min_width: bounds.minWidth,
								width,
							},
						),
					)
				}
			})
		: checked

	return measured.meta({
		description: 'Uploaded file.',
		example: 'invoice.pdf',
		// A file is a binary part of a multipart body. JSON Schema has no
		// keyword for its size, type, name or pixels, so the limits travel as
		// `x-` extensions built from the same options the checks above run
		// with. The name rules (no traversal, no bidi override) are not
		// published: they are the server's hygiene, not a limit a person picks
		// a file by.
		...jsonSchema({
			format: 'binary',
			type: 'string',
		}),
		...fileExtensions({
			accept,
			maxSize,
			minSize,
			strictExtension,
		}),
		...Object.fromEntries(
			[
				[
					'x-max-width',
					bounds.maxWidth,
				],
				[
					'x-max-height',
					bounds.maxHeight,
				],
				[
					'x-min-width',
					bounds.minWidth,
				],
				[
					'x-min-height',
					bounds.minHeight,
				],
			].filter(([, value]) => value !== undefined),
		),
	})
}

/**
 * Uploaded file. Zod can only say "this is a File"; the checks that matter are
 * the ones here: a size ceiling, a MIME allowlist, a file name that cannot
 * traverse out of the upload directory or hide its real extension behind a
 * bidi override, and - most of all - agreement between the declared MIME type
 * and the extension. `payload.php` sent as `image/png` is the oldest upload
 * trick there is, and each check alone misses it.
 *
 * The limits are published with the field (SCH-12): `x-max-size`,
 * `x-min-size`, and — when `accept` is declared — `x-accept` and
 * `x-extensions` (the extensions each accepted type may carry). Several files
 * are `RequiredArraySchema(FileSchema({ … }), { max })`, whose `maxItems`
 * bounds the count.
 *
 * @example
 * FileSchema({ accept: ['image/*'] }).safeParse(pdfFile)      // file_type_not_allowed
 * FileSchema().safeParse(new File([], 'a.png', { type: 'application/pdf' }))
 * // file_extension_mismatch
 */
export const FileSchema = (options?: FileOptions) => fileField(options, {})

export type ImageOptions = Omit<FileOptions, 'accept'> & {
	/** Largest accepted height in pixels. */
	maxHeight?: number
	/** Largest accepted width in pixels. */
	maxWidth?: number
	/** Smallest accepted height in pixels. */
	minHeight?: number
	/** Smallest accepted width in pixels. */
	minWidth?: number
}

/** The raster formats an image field accepts. */
const IMAGE_TYPES = [
	'image/gif',
	'image/jpeg',
	'image/png',
	'image/webp',
] as const

const uint16 = (bytes: Uint8Array, at: number, little: boolean): number =>
	little
		? (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8)
		: ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0)

const uint24le = (bytes: Uint8Array, at: number): number =>
	(bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16)

const uint32be = (bytes: Uint8Array, at: number): number =>
	(((bytes[at] ?? 0) << 24) >>> 0) +
	(((bytes[at + 1] ?? 0) << 16) |
		((bytes[at + 2] ?? 0) << 8) |
		(bytes[at + 3] ?? 0))

const ascii = (bytes: Uint8Array, at: number, length: number): string =>
	String.fromCharCode(...bytes.subarray(at, at + length))

/** JPEG start-of-frame markers: every SOFn but DHT (C4), JPG (C8) and DAC (CC). */
const isStartOfFrame = (marker: number): boolean =>
	marker >= 0xc0 &&
	marker <= 0xcf &&
	marker !== 0xc4 &&
	marker !== 0xc8 &&
	marker !== 0xcc

/**
 * Width and height from the header of a PNG, GIF, JPEG or WebP — the
 * formats `ImageSchema` accepts — or `undefined` when the bytes are none of
 * them, or are cut short. Read from the bytes, never from the declared type,
 * so a renamed file is measured as what it is.
 */
export const imageSizeOf = (
	bytes: Uint8Array,
):
	| {
			height: number
			width: number
	  }
	| undefined => {
	const isPng =
		bytes.length >= 24 &&
		bytes[0] === 0x89 &&
		ascii(bytes, 1, 3) === 'PNG' &&
		ascii(bytes, 12, 4) === 'IHDR'

	if (isPng) {
		return {
			height: uint32be(bytes, 20),
			width: uint32be(bytes, 16),
		}
	}

	const isGif = bytes.length >= 10 && ascii(bytes, 0, 4) === 'GIF8'

	if (isGif) {
		return {
			height: uint16(bytes, 8, true),
			width: uint16(bytes, 6, true),
		}
	}

	const isWebp =
		bytes.length >= 30 &&
		ascii(bytes, 0, 4) === 'RIFF' &&
		ascii(bytes, 8, 4) === 'WEBP'

	if (isWebp) {
		const chunk = ascii(bytes, 12, 4)

		if (chunk === 'VP8 ') {
			return {
				height: uint16(bytes, 28, true) & 0x3fff,
				width: uint16(bytes, 26, true) & 0x3fff,
			}
		}

		if (chunk === 'VP8L') {
			const b1 = bytes[21] ?? 0
			const b2 = bytes[22] ?? 0
			const b3 = bytes[23] ?? 0
			const b4 = bytes[24] ?? 0

			return {
				height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
				width: 1 + (((b2 & 0x3f) << 8) | b1),
			}
		}

		if (chunk === 'VP8X') {
			return {
				height: 1 + uint24le(bytes, 27),
				width: 1 + uint24le(bytes, 24),
			}
		}

		return undefined
	}

	const isJpeg = bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8

	if (!isJpeg) {
		return undefined
	}

	let at = 2

	while (at + 9 < bytes.length) {
		if (bytes[at] !== 0xff) {
			return undefined
		}

		const marker = bytes[at + 1] ?? 0

		// Fill bytes before a marker.
		if (marker === 0xff) {
			at += 1
			continue
		}

		if (isStartOfFrame(marker)) {
			return {
				height: uint16(bytes, at + 5, false),
				width: uint16(bytes, at + 7, false),
			}
		}

		at += 2 + uint16(bytes, at + 2, false)
	}

	return undefined
}

/**
 * Image upload. Same guarantees as `FileSchema` with the MIME allowlist
 * narrowed to raster formats; SVG is excluded by default because it executes
 * script when served inline.
 *
 * `maxWidth`/`maxHeight`/`minWidth`/`minHeight` bound its pixels, read from
 * the file's own header, and are published as `x-max-width`, `x-max-height`,
 * `x-min-width`, `x-min-height` beside the size and type limits. Reading the
 * header is asynchronous, so a schema with bounds validates with
 * `parseAsync`/`safeParseAsync`; a synchronous parse of it throws Zod's async
 * error rather than passing an image it never measured.
 *
 * @example
 * ImageSchema().safeParse(svgFile)  // file_type_not_allowed
 * await ImageSchema({ maxWidth: 1024, maxHeight: 1024 }).safeParseAsync(huge)
 * // image_dimensions_not_allowed
 */
export const ImageSchema = (options?: ImageOptions) => {
	const { maxHeight, maxWidth, minHeight, minWidth, ...file } = options ?? {}

	return fileField(
		{
			...file,
			accept: IMAGE_TYPES,
		},
		{
			maxHeight,
			maxWidth,
			minHeight,
			minWidth,
		},
	)
}
