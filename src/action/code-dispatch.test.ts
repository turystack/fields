import { describe, expect, it } from 'vitest'
import z from 'zod'

import { CODE_DISPATCH_CHANNELS, CodeDispatchSchema } from './code-dispatch.js'

import { issueCode } from '@/internal/issue.js'
import { publishedJsonOf } from '@/internal/json-schema.fixture.js'

const DISPATCH = {
	channel: 'email',
	destination: 'a***@example.com',
	expires_at: new Date('2026-12-08T18:10:00.000Z'),
	resend_available_at: new Date('2026-12-08T18:01:00.000Z'),
}

describe('CodeDispatchSchema', () => {
	it('should accept a dispatch on a default channel', () => {
		expect(CodeDispatchSchema().parse(DISPATCH)).toEqual(DISPATCH)
		expect(CODE_DISPATCH_CHANNELS).toEqual([
			'email',
			'whatsapp',
			'sms',
		])
	})

	it('should accept a hidden destination, never an empty one', () => {
		expect(
			CodeDispatchSchema().safeParse({
				...DISPATCH,
				destination: null,
			}).success,
		).toBe(true)
		expect(
			CodeDispatchSchema().safeParse({
				...DISPATCH,
				destination: '',
			}).success,
		).toBe(false)
	})

	it('should refuse a bare { sent: true }', () => {
		expect(
			CodeDispatchSchema().safeParse({
				sent: true,
			}).success,
		).toBe(false)
	})

	it('should refuse a resend instant after the code expires', () => {
		const result = CodeDispatchSchema().safeParse({
			...DISPATCH,
			resend_available_at: new Date('2026-12-08T18:11:00.000Z'),
		})

		expect(result.success).toBe(false)
		expect(issueCode(result.error!.issues[0]!)).toBe('date_out_of_order')
		expect(result.error?.issues[0]?.path).toEqual([
			'resend_available_at',
		])
	})

	it("should hold the project's channels, and refuse one outside them", () => {
		const schema = CodeDispatchSchema([
			'email',
			'push',
		])

		expect(
			schema.safeParse({
				...DISPATCH,
				channel: 'push',
			}).success,
		).toBe(true)
		expect(
			schema.safeParse({
				...DISPATCH,
				channel: 'sms',
			}).success,
		).toBe(false)
		expect(() =>
			CodeDispatchSchema([
				'e-mail',
			]),
		).toThrow("'e-mail' is not a snake_case channel")
	})

	it('should publish its JSON Schema, dates as any', () => {
		const document = publishedJsonOf(CodeDispatchSchema(), {
			unrepresentable: 'any',
		}) as {
			required: string[]
		}

		expect(document.required).toEqual([
			'channel',
			'destination',
			'expires_at',
			'resend_available_at',
		])
	})

	it('should be a named model, its name from the channels the route sends by', () => {
		expect(z.globalRegistry.get(CodeDispatchSchema())?.id).toBe('CodeDispatch')
		expect(
			z.globalRegistry.get(
				CodeDispatchSchema([
					'email',
				]),
			)?.id,
		).toBe('EmailCodeDispatch')
		expect(
			z.globalRegistry.get(
				CodeDispatchSchema([
					'whatsapp',
					'email',
				]),
			)?.id,
		).toBe('WhatsappAndEmailCodeDispatch')
		expect(
			z.globalRegistry.get(
				CodeDispatchSchema(
					[
						'email',
					],
					{
						id: 'OtpCodeDispatch',
					},
				),
			)?.id,
		).toBe('OtpCodeDispatch')
		expect(
			CodeDispatchSchema([
				'whatsapp',
			]).meta()?.example,
		).toMatchObject({
			channel: 'whatsapp',
			destination: '+55 •• •••• 4321',
		})
		expect(() =>
			CodeDispatchSchema(
				[
					'email',
				],
				{
					id: 'otp',
				},
			),
		).toThrow('is no component name')
	})

	it('answers one instance per name, and refuses the name held by other channels or another description', () => {
		expect(
			CodeDispatchSchema([
				'email',
			]),
		).toBe(
			CodeDispatchSchema(
				[
					'email',
				],
				{
					id: 'EmailCodeDispatch',
				},
			),
		)
		expect(() =>
			CodeDispatchSchema(
				[
					'whatsapp',
				],
				{
					id: 'EmailCodeDispatch',
				},
			),
		).toThrow("the name 'EmailCodeDispatch' already holds a dispatch")
		expect(() =>
			CodeDispatchSchema(
				[
					'email',
				],
				{
					description: 'Another sentence',
				},
			),
		).toThrow('already holds a dispatch')
		expect(
			z.globalRegistry.get(
				CodeDispatchSchema([
					'sms',
					'email',
					'whatsapp',
				]),
			)?.id,
		).toBe('SmsAndEmailAndWhatsappCodeDispatch')

		const defaults = CodeDispatchSchema()
		const channel: z.infer<typeof defaults>['channel'] = 'sms'

		// @ts-expect-error — the default channels keep their literal type
		const unknownChannel: z.infer<typeof defaults>['channel'] = 'pigeon'

		expect([
			channel,
			unknownChannel,
		]).toHaveLength(2)
	})
})
