import { describe, expect, it } from 'vitest'
import z from 'zod'

import {
	RequiredActionSchema,
	RequiredActionsSchema,
} from './required-actions.js'

import { issueCode } from '@/internal/issue.js'
import { publishedJsonOf } from '@/internal/json-schema.fixture.js'

const organizationSetup = RequiredActionSchema('organization_setup', {
	id: 'OrganizationSetupRequiredAction',
})

const acceptTerms = RequiredActionSchema('accept_terms', {
	id: 'TermAcceptTermsRequiredAction',
	shape: {
		terms_version: z.string().min(1),
	},
})

const schema = RequiredActionsSchema(
	[
		organizationSetup,
		acceptTerms,
	],
	{
		id: 'AccountRequiredActions',
		itemId: 'AccountRequiredAction',
	},
)

describe('RequiredActionsSchema', () => {
	it('should accept the pending steps in order, each with the fields its kind needs', () => {
		expect(
			schema.parse([
				{
					kind: 'accept_terms',
					terms_version: '2026-12',
				},
				{
					kind: 'organization_setup',
				},
			]),
		).toEqual([
			{
				kind: 'accept_terms',
				terms_version: '2026-12',
			},
			{
				kind: 'organization_setup',
			},
		])
		expect(
			schema.safeParse([
				{
					kind: 'accept_terms',
				},
			]).success,
		).toBe(false)
	})

	it('should refuse an empty list: nothing pending leaves the key out', () => {
		const result = schema.safeParse([])

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('empty_list')
		expect(
			z
				.object({
					required_actions: schema.optional(),
				})
				.parse({}),
		).toEqual({})
	})

	it('should refuse a kind outside the closed set', () => {
		expect(
			schema.safeParse([
				{
					kind: 'verify_phone',
				},
			]).success,
		).toBe(false)
	})

	it('should refuse a kind listed twice, on the repeat', () => {
		const result = schema.safeParse([
			{
				kind: 'organization_setup',
			},
			{
				kind: 'organization_setup',
			},
		])

		expect(result.success).toBe(false)
		expect(result.error!.issues[0]!.path).toEqual([
			1,
			'kind',
		])
		expect(issueCode(result.error!.issues[0]!)).toBe('duplicate_item')
	})

	it('should name the list, the union and each kind as models', () => {
		expect(z.globalRegistry.get(schema)?.id).toBe('AccountRequiredActions')
		expect(z.globalRegistry.get(organizationSetup)?.id).toBe(
			'OrganizationSetupRequiredAction',
		)

		const single = RequiredActionsSchema(
			[
				organizationSetup,
			],
			{
				id: 'OrganizationRequiredActions',
			},
		)
		const document = publishedJsonOf(single) as {
			items?: {
				$ref?: string
			}
			minItems?: number
		}

		expect(document.items?.$ref).toBe('#/$defs/OrganizationSetupRequiredAction')
		expect(document.minItems).toBe(1)

		const union = publishedJsonOf(schema) as {
			$defs?: Record<string, unknown>
		}

		expect(Object.keys(union.$defs ?? {}).sort()).toEqual([
			'AccountRequiredAction',
			'OrganizationSetupRequiredAction',
			'TermAcceptTermsRequiredAction',
		])
	})

	it('should refuse kinds nobody can key, a step with no name, a repeat and a union with no name', () => {
		expect(() =>
			RequiredActionSchema('organization-setup', {
				id: 'OrganizationSetupRequiredAction',
			}),
		).toThrow('is not a snake_case kind')
		expect(() =>
			RequiredActionSchema('organization_setup', {
				id: 'OrganizationSetupRequiredAction',
				shape: {
					kind: z.string(),
				},
			}),
		).toThrow("'shape' redeclares 'kind'")
		expect(() =>
			RequiredActionSchema('organization_setup', {
				id: 'organization_setup',
			}),
		).toThrow('is no component name')
		expect(() =>
			RequiredActionsSchema(
				[
					z.object({
						kind: z.literal('organization_setup'),
					}),
				],
				{
					id: 'OrganizationRequiredActions',
				},
			),
		).toThrow("the variant 'organization_setup' has no id")
		expect(() =>
			RequiredActionsSchema(
				[
					organizationSetup,
					organizationSetup,
				],
				{
					id: 'OrganizationRequiredActions',
					itemId: 'OrganizationRequiredAction',
				},
			),
		).toThrow("the kind 'organization_setup' is listed twice")
		expect(() =>
			RequiredActionsSchema(
				[
					organizationSetup,
					acceptTerms,
				],
				{
					id: 'AccountRequiredActions',
				},
			),
		).toThrow('is no component name')
		expect(() =>
			RequiredActionsSchema(
				[] as unknown as [
					typeof organizationSetup,
				],
				{
					id: 'NoRequiredActions',
				},
			),
		).toThrow('lists no step')
	})
})
