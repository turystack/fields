import { describe, expect, it } from 'vitest'

import {
	assertIdPrefix,
	encodeIdTime,
	generateId,
	ID_ALPHABET,
	ID_BODY_LENGTH,
	idPattern,
	idPrefixOf,
	idTimestamp,
	isId,
	randomIdChars,
} from './prefixed-id.js'

const SHAPE = /^inv_[0-9A-Za-z]{24}$/

describe('generateId', () => {
	it('should write the prefix, an underscore and 24 base62 characters', () => {
		const id = generateId('inv')

		expect(id).toMatch(SHAPE)
		expect(id).toHaveLength('inv_'.length + ID_BODY_LENGTH)
	})

	it('should keep the alphabet in ASCII order, so string order is numeric order', () => {
		const sorted = [
			...ID_ALPHABET,
		].sort()

		expect(sorted.join('')).toBe(ID_ALPHABET)
		expect(ID_ALPHABET).toHaveLength(62)
	})

	it.each([
		'i',
		'invoi',
		'Inv',
		'in_',
		'in1',
		'',
	])('should refuse the prefix %j', (prefix) => {
		expect(() => generateId(prefix)).toThrow(/2 to 4 lowercase/)
	})

	it('should sort ids made in later milliseconds after earlier ones', () => {
		const start = Date.UTC(2026, 0, 1)
		const ids = Array.from(
			{
				length: 2000,
			},
			(_, index) =>
				generateId('inv', {
					now: start + index * 37,
				}),
		)
		const shuffled = [
			...ids,
		].sort(() => Math.random() - 0.5)

		expect(shuffled.sort()).toEqual(ids)
	})

	it('should sort across a carry in the time part and across years', () => {
		const instants = [
			0,
			61,
			62,
			3843,
			3844,
			Date.UTC(1999, 11, 31),
			Date.UTC(2026, 11, 8),
			Date.UTC(9999, 11, 31),
			8.64e15,
		]
		const ids = instants.map((now) =>
			generateId('inv', {
				now,
			}),
		)

		expect(
			[
				...ids,
			].sort(),
		).toEqual(ids)
	})

	it('should read back the instant it was made at', () => {
		const now = new Date('2026-12-08T12:34:56.789Z')

		expect(
			idTimestamp(
				generateId('inv', {
					now,
				}),
			),
		).toEqual(now)
	})

	it('should hold every instant a Date can hold, and refuse what it cannot', () => {
		expect(encodeIdTime(0)).toBe('000000000')
		expect(encodeIdTime(Number.MAX_SAFE_INTEGER)).toHaveLength(9)
		expect(() => encodeIdTime(Number.MAX_SAFE_INTEGER + 1)).toThrow(/time part/)
		expect(() => encodeIdTime(-1)).toThrow(/time part/)
		expect(() => encodeIdTime(1.5)).toThrow(/time part/)
		expect(
			idTimestamp(
				generateId('inv', {
					now: 8.64e15,
				}),
			).getTime(),
		).toBe(8.64e15)
	})

	it('should not repeat in 100 000 ids made in the same millisecond', () => {
		const now = Date.now()
		const ids = new Set(
			Array.from(
				{
					length: 100_000,
				},
				() =>
					generateId('inv', {
						now,
					}),
			),
		)

		expect(ids.size).toBe(100_000)
	})
})

describe('randomIdChars', () => {
	it('should throw every byte from 248 up away instead of folding it', () => {
		// 248..255 would be 0..7 under a plain modulo: '0'..'7' twice as
		// likely. Here they are skipped, and the next byte is used.
		const bytes = [
			248,
			255,
			250,
			61,
			0,
			247,
		]
		let call = 0
		const text = randomIdChars(3, (length) => {
			call += 1

			return Uint8Array.from(
				bytes.splice(0, length).concat(Array(Math.max(0, length - 6)).fill(1)),
			)
		})

		expect(text).toBe('z0z')
		expect(call).toBe(1)
	})

	it('should ask for more bytes when a batch is all rejected', () => {
		let call = 0
		const text = randomIdChars(2, (length) => {
			call += 1

			return new Uint8Array(length).fill(call === 1 ? 255 : 10)
		})

		expect(text).toBe('AA')
		expect(call).toBe(2)
	})

	it('should spread characters evenly over the alphabet', () => {
		const counts = new Map<string, number>()
		const sample = 62 * 4000

		for (const char of randomIdChars(sample)) {
			counts.set(char, (counts.get(char) ?? 0) + 1)
		}

		expect(counts.size).toBe(62)

		// Chi-square with 61 degrees of freedom: 99.99th percentile ≈ 112.
		const expected = sample / 62
		const chiSquare = [
			...counts.values(),
		].reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0)

		expect(chiSquare).toBeLessThan(112)
	})
})

describe('random source and time bounds', () => {
	it('should give up on a source that never yields a usable byte', () => {
		expect(() =>
			randomIdChars(3, (length) => new Uint8Array(length).fill(255)),
		).toThrow(/no usable byte/)
		expect(() => randomIdChars(3, () => new Uint8Array(0))).toThrow(
			/no usable byte/,
		)
	})

	it('should refuse to read an instant past the largest Date', () => {
		expect(() => idTimestamp('inv_zzzzzzzzz000000000000000')).toThrow(
			/no instant a Date can hold/,
		)
	})
})

describe('isId', () => {
	const id = generateId('inv')

	it('should accept an id of its prefix, or any prefix when none is named', () => {
		expect(isId(id, 'inv')).toBe(true)
		expect(isId(id)).toBe(true)
	})

	it.each([
		[
			'another prefix',
			id.replace('inv_', 'usr_'),
		],
		[
			'a short body',
			id.slice(0, -1),
		],
		[
			'a long body',
			`${id}a`,
		],
		[
			'a character outside base62',
			`${id.slice(0, -1)}-`,
		],
		[
			'a uuid',
			'018f6d3c-9f7a-7c3a-8f1e-2b6d5a4c3b2a',
		],
		[
			'no underscore',
			id.replace('_', ''),
		],
	])('should refuse %s', (_, value) => {
		expect(isId(value, 'inv')).toBe(false)
	})

	it('should refuse what is not a string', () => {
		expect(isId(42)).toBe(false)
		expect(isId(undefined)).toBe(false)
	})
})

describe('idPrefixOf / idTimestamp / idPattern', () => {
	it('should read the prefix of an id and nothing else', () => {
		expect(idPrefixOf(generateId('usr'))).toBe('usr')
		expect(idPrefixOf('usr_short')).toBeUndefined()
		expect(idPrefixOf(7)).toBeUndefined()
	})

	it('should refuse to read an instant out of what is not an id', () => {
		expect(() => idTimestamp('inv_nope')).toThrow(/not a prefixed id/)
	})

	it('should publish a pattern that matches its own ids only', () => {
		const pattern = new RegExp(idPattern('inv'))

		expect(pattern.test(generateId('inv'))).toBe(true)
		expect(pattern.test(generateId('usr'))).toBe(false)
	})

	it('should refuse to build a pattern for an invalid prefix', () => {
		expect(() => assertIdPrefix('INV')).toThrow()
		expect(() => idPattern('x')).toThrow()
	})
})
