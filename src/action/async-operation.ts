import z from 'zod'

import { CATALOGUE_CODE } from './impact.js'
import {
	assertComponentId,
	locationSchema,
	memoized,
	PATH_LOCATION,
} from './shared.js'

import { issue } from '@/internal/issue.js'

/** Where an operation is in its life, in order. */
export const ASYNC_OPERATION_STATUSES = [
	'queued',
	'running',
	'succeeded',
	'failed',
] as const

/**
 * The body of a `202 Accepted` (roadmap 37): work the route accepted and runs
 * later — an export, a bulk change, a provider sync. Published as the named
 * model `AsyncOperation` (or `options.id`). A 202 with no body, or
 * with `{ ok: true }`, leaves the screen with nothing to watch; this is what
 * it watches.
 *
 * - `operation_id` — the operation's id, what the status read is keyed by
 * - `status` — `queued` → `running` → `succeeded` | `failed`
 * - `progress` — `{ done, total }` when the work is countable, `null` when it
 *   is not; `done` above `total` is refused as `out_of_range`
 * - `poll` — where to `GET` the same shape again: a path of the API
 *   (`/v1/console/operations/op_1`), never an absolute URL — the client
 *   polls the API it called, never a host the body names
 * - `retry_after` — whole seconds the client waits before polling again,
 *   `null` once the operation finished
 * - `error` — the catalogue code it failed with, exactly when `status` is
 *   `failed` (present otherwise is refused as `invalid_value`, absent on a
 *   failure as `required`), translated by prefix like any error
 *
 * @example
 * exportResponse = AsyncOperationSchema()
 * AsyncOperationSchema().parse({
 *   operation_id: 'op_1', status: 'running', progress: { done: 40, total: 120 },
 *   poll: '/v1/console/operations/op_1', retry_after: 2, error: null,
 * })
 */
const buildAsyncOperation = (options?: {
	/** The component name; `AsyncOperation` by default. */
	id?: string
}) =>
	z
		.object({
			error: z
				.object({
					code: z.string().regex(CATALOGUE_CODE),
				})
				.nullable(),
			operation_id: z.string().min(1),
			poll: locationSchema(PATH_LOCATION),
			progress: z
				.object({
					done: z.int().min(0),
					total: z.int().min(1),
				})
				.meta({
					description: 'How much of the work is done, when it is countable.',
					id: 'AsyncOperationProgress',
				})
				.nullable(),
			retry_after: z.int().min(0).nullable(),
			status: z.enum(ASYNC_OPERATION_STATUSES),
		})
		.superRefine((value, context) => {
			const failed = value.status === 'failed'

			if (failed && value.error === null) {
				context.addIssue({
					...issue('required', value.error),
					path: [
						'error',
					],
				})
			}

			if (!failed && value.error !== null) {
				context.addIssue({
					...issue('invalid_value', value.error),
					path: [
						'error',
					],
				})
			}

			if (value.progress && value.progress.done > value.progress.total) {
				context.addIssue({
					...issue('out_of_range', value.progress.done, {
						max: value.progress.total,
					}),
					path: [
						'progress',
						'done',
					],
				})
			}
		})
		.meta({
			description: 'Work accepted to run later, and where to watch it.',
			example: {
				error: null,
				operation_id: 'op_00VdDB0dsU6VR8YL7XH7stf4',
				poll: '/v1/console/operations/op_00VdDB0dsU6VR8YL7XH7stf4',
				progress: {
					done: 40,
					total: 120,
				},
				retry_after: 2,
				status: 'running',
			},
			id: assertComponentId(
				options?.id ?? 'AsyncOperation',
				'AsyncOperationSchema',
			),
		})

const ASYNC_OPERATIONS = new Map<
	string,
	ReturnType<typeof buildAsyncOperation>
>()

/** The operation model, one instance per name. */
export const AsyncOperationSchema = (options?: {
	/** The component name; `AsyncOperation` by default. */
	id?: string
}) =>
	memoized(ASYNC_OPERATIONS, options?.id ?? 'AsyncOperation', () =>
		buildAsyncOperation(options),
	)

/** An operation, as the API returns it. */
export type AsyncOperation = z.infer<ReturnType<typeof AsyncOperationSchema>>
