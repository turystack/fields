import {
	distanceKm,
	isValidCoordinate,
	MAX_LATITUDE,
	MIN_LONGITUDE,
} from '@turystack/units'
import { describe, expect, it } from 'vitest'
import z from 'zod'

import { CoordinateSchema } from './coordinate.js'

import { issueCode } from '@/internal/issue.js'

const issuesOf = (input: unknown) =>
	(CoordinateSchema().safeParse(input).error?.issues ?? []).map((found) => ({
		code: issueCode(found),
		path: found.path.join('.'),
	}))

describe('CoordinateSchema', () => {
	it('should parse numbers and either decimal mark', () => {
		expect(
			CoordinateSchema().parse({
				latitude: -23.5505,
				longitude: -46.6333,
			}),
		).toEqual({
			latitude: -23.5505,
			longitude: -46.6333,
		})
		expect(
			CoordinateSchema().parse({
				latitude: '-23.5505',
				longitude: '-46,6333',
			}),
		).toEqual({
			latitude: -23.5505,
			longitude: -46.6333,
		})
	})

	it('should accept the poles and the antimeridian, inclusive', () => {
		for (const point of [
			{
				latitude: MAX_LATITUDE,
				longitude: 0,
			},
			{
				latitude: -90,
				longitude: 180,
			},
			{
				latitude: 0,
				longitude: MIN_LONGITUDE,
			},
		]) {
			expect(CoordinateSchema().parse(point)).toEqual(point)
		}
	})

	it('should report each axis on its own path', () => {
		expect(
			issuesOf({
				latitude: 90.0001,
				longitude: 0,
			}),
		).toEqual([
			{
				code: 'out_of_range',
				path: 'latitude',
			},
		])
		expect(
			issuesOf({
				latitude: 0,
				longitude: -180.5,
			}),
		).toEqual([
			{
				code: 'out_of_range',
				path: 'longitude',
			},
		])
		expect(
			issuesOf({
				latitude: '',
				longitude: 'abc',
			}),
		).toEqual([
			{
				code: 'required',
				path: 'latitude',
			},
			{
				code: 'not_a_number',
				path: 'longitude',
			},
		])
	})

	it('should refuse NaN, Infinity and a missing axis', () => {
		expect(
			issuesOf({
				latitude: Number.NaN,
				longitude: Number.POSITIVE_INFINITY,
			}).map(({ path }) => path),
		).toEqual([
			'latitude',
			'longitude',
		])
		expect(
			issuesOf({
				latitude: 10,
			}),
		).toEqual([
			{
				code: 'required',
				path: 'longitude',
			},
		])
	})

	it('should accept exactly what units.isValidCoordinate accepts', () => {
		for (const latitude of [
			-90.0001,
			-90,
			-45.5,
			0,
			89.9999,
			90,
			90.0001,
		]) {
			for (const longitude of [
				-180.0001,
				-180,
				0,
				179.9999,
				180,
				180.0001,
			]) {
				const point = {
					latitude,
					longitude,
				}

				expect(CoordinateSchema().safeParse(point).success).toBe(
					isValidCoordinate(point),
				)
			}
		}
	})

	it('should hand units.distanceKm a value it never refuses', () => {
		const a = CoordinateSchema().parse({
			latitude: '-23,5505',
			longitude: '-46,6333',
		})
		const b = CoordinateSchema().parse({
			latitude: -22.9068,
			longitude: -43.1729,
		})

		expect(distanceKm(a, b)).toBeCloseTo(360.75, 1)
	})

	it('should publish the bounds of each axis', () => {
		expect(
			z.toJSONSchema(CoordinateSchema(), {
				io: 'input',
				unrepresentable: 'any',
			}),
		).toMatchObject({
			properties: {
				latitude: {
					maximum: 90,
					minimum: -90,
					type: 'number',
				},
				longitude: {
					maximum: 180,
					minimum: -180,
					type: 'number',
				},
			},
			required: [
				'latitude',
				'longitude',
			],
			type: 'object',
		})
	})
})
