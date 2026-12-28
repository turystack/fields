import {
	type Coordinate,
	MAX_LATITUDE,
	MAX_LONGITUDE,
	MIN_LATITUDE,
	MIN_LONGITUDE,
} from '@turystack/units'
import z from 'zod'

import { NumberSchema } from '@/number/number.js'

/**
 * A point on the map as `{ latitude, longitude }` in decimal degrees, each
 * axis a `NumberSchema` bounded by the ranges `@turystack/units` defines —
 * the same ones `isValidCoordinate`, `distanceKm` and `boundingBox` refuse
 * outside of — so a value this field accepts never makes the geo math throw.
 *
 * A form may send either decimal mark (`'-23.5505'` or `'-23,5505'`).
 * Each axis reports on its own path: a blank latitude is `required` at
 * `latitude`, a longitude of `181` is `out_of_range` at `longitude` with
 * `min`/`max`. Both publish `minimum`/`maximum`. A swapped pair whose values
 * both fit (`{ latitude: -46.6, longitude: -23.5 }`) is a valid point
 * elsewhere on Earth; only the domain can tell it is the wrong one.
 *
 * @example
 * CoordinateSchema().parse({ latitude: '-23.5505', longitude: -46.6333 })
 * // { latitude: -23.5505, longitude: -46.6333 }
 * CoordinateSchema().safeParse({ latitude: 91, longitude: 0 })
 * // out_of_range at latitude
 */
export const CoordinateSchema = () =>
	z.object({
		latitude: NumberSchema({
			max: MAX_LATITUDE,
			min: MIN_LATITUDE,
		}),
		longitude: NumberSchema({
			max: MAX_LONGITUDE,
			min: MIN_LONGITUDE,
		}),
	}) satisfies z.ZodType<Coordinate, unknown>
