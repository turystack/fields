import { describe, expect, it } from 'vitest'
import z from 'zod'

import { ACTION_IMPACT_SAMPLE_MAX, ActionImpactSchema } from './impact.js'

import { issueCode } from '@/internal/issue.js'

const sampleOf = (length: number) =>
	Array.from(
		{
			length,
		},
		(_, index) => ({
			id: `org_${index}`,
			label: `Organization ${index}`,
		}),
	)

const base = {
	action: 'delete',
	blocking: [],
	impacted: [],
	notice: null,
	reversible: true,
}

describe('ActionImpactSchema', () => {
	it('should be the named model ActionImpact, one shape for every action', () => {
		expect(z.globalRegistry.get(ActionImpactSchema())?.id).toBe('ActionImpact')
	})
	it('should accept a radius with a true total above its sample', () => {
		const parsed = ActionImpactSchema().parse({
			...base,
			impacted: [
				{
					count: 150,
					kind: 'organization',
					sample: sampleOf(ACTION_IMPACT_SAMPLE_MAX),
				},
			],
		})

		expect(parsed.impacted[0]?.count).toBe(150)
		expect(parsed.impacted[0]?.sample).toHaveLength(20)
	})

	it('should accept a notice-only impact and an empty sample', () => {
		expect(
			ActionImpactSchema().safeParse({
				...base,
				action: 'cancel',
				impacted: [
					{
						count: 12,
						kind: 'invite',
						sample: [],
					},
				],
				notice: 'The subscription stops renewing.',
			}).success,
		).toBe(true)
	})

	it('should refuse more than twenty sampled items', () => {
		const result = ActionImpactSchema().safeParse({
			...base,
			impacted: [
				{
					count: 150,
					kind: 'organization',
					sample: sampleOf(21),
				},
			],
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('out_of_range')
		expect(result.error?.issues[0]?.path).toEqual([
			'impacted',
			0,
			'sample',
		])
	})

	it('should refuse a count below the sample length', () => {
		const result = ActionImpactSchema().safeParse({
			...base,
			impacted: [
				{
					count: 2,
					kind: 'organization',
					sample: sampleOf(3),
				},
			],
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('out_of_range')
		expect(result.error?.issues[0]).toMatchObject({
			params: {
				min: 3,
			},
			path: [
				'impacted',
				0,
				'count',
			],
		})
	})

	it('should refuse a negative or fractional count', () => {
		for (const count of [
			-1,
			1.5,
		]) {
			expect(
				ActionImpactSchema().safeParse({
					...base,
					impacted: [
						{
							count,
							kind: 'project',
							sample: [],
						},
					],
				}).success,
			).toBe(false)
		}
	})

	it('should require a catalogue code and a positive count on a blocker', () => {
		const blocked = (code: string, count: number) =>
			ActionImpactSchema().safeParse({
				...base,
				blocking: [
					{
						code,
						count,
					},
				],
			}).success

		expect(blocked('billing.open_invoice', 1)).toBe(true)
		expect(blocked('open_invoice', 1)).toBe(false)
		expect(blocked('Billing.OpenInvoice', 1)).toBe(false)
		expect(blocked('billing.open_invoice', 0)).toBe(false)
	})

	it('should require every key, with notice explicitly null when absent', () => {
		const { notice: _notice, ...withoutNotice } = base

		expect(ActionImpactSchema().safeParse(withoutNotice).success).toBe(false)
		expect(
			ActionImpactSchema().safeParse({
				...base,
				notice: '',
			}).success,
		).toBe(false)
	})

	it('should refuse a kind, a blocker or a sampled record listed twice', () => {
		const sample = {
			id: 'org_1',
			label: 'Atlas',
		}
		const cases = [
			[
				{
					impacted: [
						{
							count: 1,
							kind: 'project',
							sample: [],
						},
						{
							count: 2,
							kind: 'project',
							sample: [],
						},
					],
				},
				[
					'impacted',
					1,
					'kind',
				],
			],
			[
				{
					blocking: [
						{
							code: 'billing.open_invoice',
							count: 1,
						},
						{
							code: 'billing.open_invoice',
							count: 3,
						},
					],
				},
				[
					'blocking',
					1,
					'code',
				],
			],
			[
				{
					impacted: [
						{
							count: 5,
							kind: 'organization',
							sample: [
								sample,
								sample,
							],
						},
					],
				},
				[
					'impacted',
					0,
					'sample',
					1,
					'id',
				],
			],
		] as const

		for (const [patch, path] of cases) {
			const result = ActionImpactSchema().safeParse({
				...base,
				...patch,
			})

			expect(result.success).toBe(false)
			expect(issueCode(result.error!.issues[0]!)).toBe('duplicate_item')
			expect(result.error?.issues[0]?.path).toEqual(path)
		}
	})

	it('should accept one record sampled under two kinds', () => {
		const sample = [
			{
				id: 'x_1',
				label: 'Atlas',
			},
		]

		expect(
			ActionImpactSchema().safeParse({
				...base,
				impacted: [
					{
						count: 1,
						kind: 'project',
						sample,
					},
					{
						count: 1,
						kind: 'invite',
						sample,
					},
				],
			}).success,
		).toBe(true)
	})
})
