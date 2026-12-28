import { describe, expect, it } from 'vitest'
import z from 'zod'

import { CanSchema, VerdictSchema } from './verdict.js'

import { issueCode } from '@/internal/issue.js'

describe('VerdictSchema', () => {
	it('should be the named model Verdict, one instance, so a can of several verbs converts', () => {
		expect(z.globalRegistry.get(VerdictSchema())?.id).toBe('Verdict')
		expect(VerdictSchema()).toBe(VerdictSchema())

		const document = z.toJSONSchema(
			CanSchema([
				'cancel',
				'delete',
			]),
		) as {
			$defs?: Record<string, unknown>
		}

		expect(Object.keys(document.$defs ?? {})).toEqual([
			'Verdict',
		])
	})
	it('should accept an open action and a closed one with its catalogue code', () => {
		expect(
			VerdictSchema().safeParse({
				allowed: true,
				reason: null,
			}).success,
		).toBe(true)
		expect(
			VerdictSchema().safeParse({
				allowed: false,
				reason: 'order.already_shipped',
			}).success,
		).toBe(true)
	})

	it('should refuse a closed action with no reason', () => {
		const result = VerdictSchema().safeParse({
			allowed: false,
			reason: null,
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('required')
		expect(result.error?.issues[0]?.path).toEqual([
			'reason',
		])
	})

	it('should refuse an open action that carries a reason', () => {
		const result = VerdictSchema().safeParse({
			allowed: true,
			reason: 'order.already_shipped',
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('invalid_value')
	})

	it('should refuse a reason that is not a catalogue code', () => {
		for (const reason of [
			'already_shipped',
			'Order.AlreadyShipped',
			'The order already shipped.',
			'',
		]) {
			expect(
				VerdictSchema().safeParse({
					allowed: false,
					reason,
				}).success,
			).toBe(false)
		}
	})

	it('should require both keys', () => {
		expect(
			VerdictSchema().safeParse({
				allowed: true,
			}).success,
		).toBe(false)
	})
})

describe('CanSchema', () => {
	it('should key one verdict per verb', () => {
		const can = CanSchema([
			'cancel',
			'mark_paid',
		])
		const parsed = can.parse({
			cancel: {
				allowed: false,
				reason: 'order.already_shipped',
			},
			mark_paid: {
				allowed: true,
				reason: null,
			},
		})

		expect(parsed.cancel.reason).toBe('order.already_shipped')
		expect(Object.keys(can.shape)).toEqual([
			'cancel',
			'mark_paid',
		])
	})

	it('should refuse a missing verb and a verdict the verdict schema refuses', () => {
		const can = CanSchema([
			'cancel',
			'delete',
		])

		expect(
			can.safeParse({
				cancel: {
					allowed: true,
					reason: null,
				},
			}).success,
		).toBe(false)
		expect(
			can.safeParse({
				cancel: {
					allowed: false,
					reason: null,
				},
				delete: {
					allowed: true,
					reason: null,
				},
			}).success,
		).toBe(false)
	})

	it('should refuse a verb that is not snake_case, a repeated one and none', () => {
		expect(() =>
			CanSchema([
				'mark-paid',
			]),
		).toThrow("'mark-paid' is not a snake_case verb")
		expect(() =>
			CanSchema([
				'markPaid',
			]),
		).toThrow('is not a snake_case verb')
		// No path verb carries a digit (CTL-7), so no key does either.
		for (const verb of [
			'cancel2',
			'mark_paid_2',
			'mark__paid',
			'_cancel',
		]) {
			expect(() =>
				CanSchema([
					verb,
				]),
			).toThrow(`'${verb}' is not a snake_case verb`)
		}
		expect(() =>
			CanSchema([
				'cancel',
				'cancel',
			]),
		).toThrow('a verb is listed twice')
		expect(() =>
			CanSchema(
				[] as unknown as [
					string,
				],
			),
		).toThrow('lists no verb')
	})
})
