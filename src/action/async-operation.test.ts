import { describe, expect, it } from 'vitest'
import z from 'zod'

import {
	ASYNC_OPERATION_STATUSES,
	AsyncOperationSchema,
} from './async-operation.js'

import { issueCode } from '@/internal/issue.js'
import { publishedJsonOf } from '@/internal/json-schema.fixture.js'

const RUNNING = {
	error: null,
	operation_id: 'op_1',
	poll: '/v1/console/operations/op_1',
	progress: {
		done: 40,
		total: 120,
	},
	retry_after: 2,
	status: 'running',
}

describe('AsyncOperationSchema', () => {
	it('should accept an operation in each state', () => {
		expect(AsyncOperationSchema().parse(RUNNING)).toEqual(RUNNING)
		expect(
			AsyncOperationSchema().safeParse({
				...RUNNING,
				progress: null,
				status: 'queued',
			}).success,
		).toBe(true)
		expect(
			AsyncOperationSchema().safeParse({
				...RUNNING,
				error: {
					code: 'transfer.file_unreadable',
				},
				retry_after: null,
				status: 'failed',
			}).success,
		).toBe(true)
		expect(ASYNC_OPERATION_STATUSES).toEqual([
			'queued',
			'running',
			'succeeded',
			'failed',
		])
	})

	it('should refuse a failure with no code, and a code on anything else', () => {
		const failed = AsyncOperationSchema().safeParse({
			...RUNNING,
			status: 'failed',
		})

		expect(failed.success).toBe(false)
		expect(issueCode(failed.error!.issues[0]!)).toBe('required')

		const succeeded = AsyncOperationSchema().safeParse({
			...RUNNING,
			error: {
				code: 'transfer.file_unreadable',
			},
			status: 'succeeded',
		})

		expect(succeeded.success).toBe(false)
		expect(issueCode(succeeded.error!.issues[0]!)).toBe('invalid_value')
	})

	it('should refuse progress past its total, and a code that is no catalogue code', () => {
		const result = AsyncOperationSchema().safeParse({
			...RUNNING,
			progress: {
				done: 121,
				total: 120,
			},
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('out_of_range')
		expect(result.error?.issues[0]?.path).toEqual([
			'progress',
			'done',
		])
		expect(
			AsyncOperationSchema().safeParse({
				...RUNNING,
				error: {
					code: 'Failed',
				},
				status: 'failed',
			}).success,
		).toBe(false)
	})

	it('should refuse a 202 with nothing to watch', () => {
		for (const body of [
			{},
			{
				ok: true,
			},
			{
				...RUNNING,
				poll: 'javascript:alert(1)',
			},
			{
				...RUNNING,
				poll: 'https://evil.example/v1/operations/op_1',
			},
			{
				...RUNNING,
				poll: '/\\evil.example',
			},
		]) {
			expect(AsyncOperationSchema().safeParse(body).success).toBe(false)
		}
	})

	it('should publish its JSON Schema', () => {
		const document = publishedJsonOf(AsyncOperationSchema()) as unknown as {
			properties: {
				status: {
					enum: string[]
				}
			}
		}

		expect(document.properties.status.enum).toEqual([
			...ASYNC_OPERATION_STATUSES,
		])
		expect(z.globalRegistry.get(AsyncOperationSchema())?.id).toBe(
			'AsyncOperation',
		)
	})
})
