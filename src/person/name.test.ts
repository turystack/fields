import { describe, expect, it } from 'vitest'
import type z from 'zod'

import { PersonNameSchema, toPersonName } from './name.js'

import { issueCode } from '@/internal/issue.js'

const codeOf = (result: { error?: z.ZodError }): string =>
	result.error === undefined ? 'success' : issueCode(result.error.issues[0]!)

describe('PersonNameSchema', () => {
	it('should collapse spacing', () => {
		expect(PersonNameSchema().parse('  Ana   Maria ')).toBe('Ana Maria')
	})

	it.each([
		'Ana 123',
		'Ana!',
		'Ana@Maria',
		'123',
	])('should reject %j', (value) => {
		expect(codeOf(PersonNameSchema().safeParse(value))).toBe(
			'invalid_person_name',
		)
	})

	it.each([
		'Ana Maria',
		'José da Silva',
		"O'Brien",
		'Jean-Pierre',
	])('should accept %j', (value) => {
		expect(codeOf(PersonNameSchema().safeParse(value))).toBe('success')
	})

	it('should require two words when asked', () => {
		expect(
			codeOf(
				PersonNameSchema({
					requireFullName: true,
				}).safeParse('Ana'),
			),
		).toBe('full_name_required')
	})

	it('should title-case without uppercasing particles', () => {
		expect(
			PersonNameSchema({
				capitalize: true,
			}).parse('ANA DE SOUZA'),
		).toBe('Ana de Souza')
		expect(
			PersonNameSchema({
				capitalize: true,
			}).parse("o'brien-silva"),
		).toBe("O'Brien-Silva")
	})

	it('should apply the length bounds', () => {
		expect(codeOf(PersonNameSchema().safeParse('A'))).toBe('too_short')
		expect(
			codeOf(
				PersonNameSchema({
					max: 3,
				}).safeParse('Anaa'),
			),
		).toBe('too_long')
	})

	it('should report a blank name as required', () => {
		expect(codeOf(PersonNameSchema().safeParse('   '))).toBe('required')
	})
})

describe('toPersonName', () => {
	it.each([
		[
			'John P. Smith 3',
			'John P Smith',
		],
		[
			'ana.ribeiro7',
			'ana ribeiro',
		],
		[
			'  Zoë   D’Ávila-Souza 🏄 ',
			'Zoë D’Ávila-Souza',
		],
		[
			"- Ana ' Lima-",
			'Ana Lima',
		],
		[
			"Ana'-Lima",
			'Ana Lima',
		],
		[
			'李小龙',
			'李小龙',
		],
	])('should keep of %j what stands in a name', (value, expected) => {
		const name = toPersonName(value)

		expect(name).toBe(expected)
		expect(PersonNameSchema().safeParse(name).success).toBe(true)
	})

	it.each([
		'',
		'42',
		'...',
		'A',
		'🏄',
	])('should answer null when %j has no name', (value) => {
		expect(toPersonName(value)).toBeNull()
	})

	it('should follow the options of the schema', () => {
		expect(
			toPersonName('ANA DE SOUZA 1', {
				capitalize: true,
			}),
		).toBe('Ana de Souza')
		expect(
			toPersonName('Ana 1', {
				requireFullName: true,
			}),
		).toBeNull()
		expect(
			toPersonName('Anabela', {
				max: 3,
			}),
		).toBeNull()
	})
})
