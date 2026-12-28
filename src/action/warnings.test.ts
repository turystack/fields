import { describe, expect, it } from 'vitest'
import z from 'zod'

import { WarningSchema, WarningsSchema } from './warnings.js'

import { issueCode } from '@/internal/issue.js'
import { publishedJsonOf } from '@/internal/json-schema.fixture.js'

describe('WarningsSchema', () => {
	it('should accept caveats with the values their sentence reads, and none', () => {
		const warnings = [
			{
				code: 'billing.card_expires_soon',
				days: 5,
			},
			{
				code: 'organization.logo_too_small',
				hint: null,
				resized: true,
				width: '120px',
			},
		]

		expect(WarningsSchema().parse(warnings)).toEqual(warnings)
		expect(WarningsSchema().parse([])).toEqual([])
	})

	it('should refuse a code that is no catalogue code, and a nested value', () => {
		expect(
			WarningSchema().safeParse({
				code: 'card expires soon',
			}).success,
		).toBe(false)
		expect(
			WarningSchema().safeParse({
				card: {
					last4: '4242',
				},
				code: 'billing.card_expires_soon',
			}).success,
		).toBe(false)
	})

	it('should refuse a caveat said twice, on the repeat', () => {
		const result = WarningsSchema().safeParse([
			{
				code: 'billing.card_expires_soon',
			},
			{
				code: 'billing.card_expires_soon',
			},
		])

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('duplicate_item')
		expect(result.error?.issues[0]?.path).toEqual([
			1,
			'code',
		])
	})

	it('should publish its JSON Schema, each caveat a named Warning', () => {
		const schema = WarningsSchema()
		const document = publishedJsonOf(schema) as {
			$defs: Record<
				string,
				{
					required: string[]
				}
			>
			items: {
				$ref: string
			}
			type: string
		}

		expect(z.globalRegistry.get(schema)?.id).toBe('Warnings')
		expect(document.type).toBe('array')
		expect(document.items.$ref).toBe('#/$defs/Warning')
		expect(document.$defs.Warning?.required).toEqual([
			'code',
		])
		expect(
			z.globalRegistry.get(
				WarningsSchema({
					id: 'OrderWarnings',
					itemId: 'OrderWarning',
				}),
			)?.id,
		).toBe('OrderWarnings')
	})
})
