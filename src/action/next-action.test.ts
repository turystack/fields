import { describe, expect, it } from 'vitest'
import z from 'zod'

import {
	ChallengeNextActionSchema,
	ExternalLinkNextActionSchema,
	NextActionSchema,
	NextActionVariantSchema,
	RedirectNextActionSchema,
} from './next-action.js'

import { issueCode } from '@/internal/issue.js'
import { publishedJsonOf } from '@/internal/json-schema.fixture.js'

describe('NextActionSchema', () => {
	it('should accept a redirect to a path of the app', () => {
		for (const url of [
			'/organizations/setup',
			'/',
			'/callback?code=abc#done',
		]) {
			expect(
				RedirectNextActionSchema().safeParse({
					type: 'redirect',
					url,
				}).success,
			).toBe(true)
		}
	})

	it('should refuse what a browser resolves against another origin, and any absolute URL without origins', () => {
		for (const url of [
			'javascript:alert(1)',
			'//evil.example',
			'/\\evil.example',
			'/\\/evil.example',
			'/ok\\..\\evil',
			'http://evil.com',
			'http://evil.com/x',
			'https://console.acme.com/callback',
			'data:text/html,x',
			'organizations/setup',
			'',
		]) {
			const result = RedirectNextActionSchema().safeParse({
				type: 'redirect',
				url,
			})

			expect(result.success, url).toBe(false)
			expect(issueCode(result.error!.issues[0]!)).toBe('invalid_url')
		}
	})

	it('should accept an absolute URL only on an allowed origin, never on one that looks like it', () => {
		const schema = RedirectNextActionSchema({
			origins: [
				'https://app.acme.com',
				'http://console.acme.localhost:1356',
			],
		})
		const accepts = (url: string) =>
			schema.safeParse({
				type: 'redirect',
				url,
			}).success

		expect(accepts('https://app.acme.com')).toBe(true)
		expect(accepts('https://app.acme.com/callback?code=abc')).toBe(true)
		expect(accepts('http://console.acme.localhost:1356/callback')).toBe(true)
		expect(accepts('/organizations/setup')).toBe(true)

		for (const url of [
			'https://app.acme.com.evil.com',
			'https://app.acme.com.evil.com/callback',
			'https://app.acme.com@evil.com',
			'https://app.acme.com:8443/callback',
			'http://app.acme.com/callback',
			'https://app.acme.com/\\evil.com',
			'https://appxacme.com',
			'http://evil.com',
			'/\\evil.example',
		]) {
			expect(accepts(url), url).toBe(false)
		}
	})

	it('should refuse an origin that is not a bare http(s) origin, or repeats', () => {
		for (const origin of [
			'https://app.acme.com/',
			'https://app.acme.com/callback',
			'app.acme.com',
			'ftp://app.acme.com',
			'https://user@app.acme.com',
			'https://APP.acme.com',
			'javascript:',
		]) {
			expect(
				() =>
					RedirectNextActionSchema({
						origins: [
							origin,
						],
					}),
				origin,
			).toThrow('is not an http(s) origin')
		}

		expect(() =>
			RedirectNextActionSchema({
				origins: [
					'https://app.acme.com',
					'https://app.acme.com',
				],
			}),
		).toThrow('is listed twice')
	})

	it("should accept a native app's private-use scheme followed by a path, never one that extends it", () => {
		const schema = RedirectNextActionSchema({
			origins: [
				'https://auth.acme.com',
				'br.com.bookingshop.member:',
			],
		})
		const accepts = (url: string) =>
			schema.safeParse({
				type: 'redirect',
				url,
			}).success

		expect(accepts('br.com.bookingshop.member:/callback?code=abc')).toBe(true)
		expect(accepts('br.com.bookingshop.member:/')).toBe(true)
		expect(accepts('https://auth.acme.com/organization?transaction_id=x')).toBe(
			true,
		)

		for (const url of [
			'br.com.bookingshop.member.evil:/callback?code=abc',
			'br.com.bookingshop.membe:/callback',
			'br.com.bookingshop.member:callback',
			'br.com.bookingshop.member:',
			'BR.COM.BOOKINGSHOP.MEMBER:/callback',
			'br.com.bookingshop.member:/\\evil',
			'com.evil:/callback',
		]) {
			const result = schema.safeParse({
				type: 'redirect',
				url,
			})

			expect(result.success, url).toBe(false)
			expect(issueCode(result.error!.issues[0]!), url).toBe('invalid_url')
		}
	})

	it('should refuse a scheme that is not a reverse-domain private-use one', () => {
		for (const origin of [
			'javascript:',
			'data:',
			'myapp:',
			'br.com.acme.member',
			'br.com.acme.member:/',
			'Br.com.acme.member:',
			'br..acme:',
			'.br.acme:',
		]) {
			expect(
				() =>
					RedirectNextActionSchema({
						origins: [
							origin,
						],
					}),
				origin,
			).toThrow('nor a private-use scheme')
		}
	})

	it('should read origins from a function on every parse, a path only when it returns none', () => {
		let origins: readonly string[] = []
		const schema = RedirectNextActionSchema({
			origins: () => origins,
		})
		const accepts = (url: string) =>
			schema.safeParse({
				type: 'redirect',
				url,
			}).success

		expect(accepts('/organizations/setup')).toBe(true)
		expect(accepts('https://app.acme.com/callback?code=abc')).toBe(false)
		expect(accepts('br.com.acme.member:/callback')).toBe(false)

		origins = [
			'https://app.acme.com',
			'br.com.acme.member:',
		]

		expect(accepts('https://app.acme.com/callback?code=abc')).toBe(true)
		expect(accepts('br.com.acme.member:/callback')).toBe(true)
		expect(accepts('https://app.acme.com.evil.com/callback')).toBe(false)
		expect(accepts('br.com.acme.member.evil:/callback')).toBe(false)

		origins = [
			'https://console.acme.com',
		]

		expect(accepts('https://app.acme.com/callback?code=abc')).toBe(false)
		expect(accepts('https://console.acme.com/callback')).toBe(true)
	})

	it('should refuse a bad entry from the origins function on the parse, with a clear error', () => {
		let origins: readonly string[] = [
			'https://app.acme.com/',
		]
		const schema = RedirectNextActionSchema({
			origins: () => origins,
		})
		const parse = () =>
			schema.parse({
				type: 'redirect',
				url: '/home',
			})

		expect(parse).toThrow('is not an http(s) origin nor a private-use scheme')

		origins = [
			'https://app.acme.com',
			'https://app.acme.com',
		]

		expect(parse).toThrow('is listed twice')

		origins = [
			'https://app.acme.com',
		]

		expect(parse()).toEqual({
			type: 'redirect',
			url: '/home',
		})
	})

	it('should take an external link over https only, with its expiry', () => {
		expect(
			ExternalLinkNextActionSchema().parse({
				expires_at: new Date('2026-12-08T18:00:00.000Z'),
				type: 'external_link',
				url: 'https://connect.stripe.com/setup/e/acct_1/abc',
			}),
		).toEqual({
			expires_at: new Date('2026-12-08T18:00:00.000Z'),
			type: 'external_link',
			url: 'https://connect.stripe.com/setup/e/acct_1/abc',
		})
		for (const url of [
			'http://connect.stripe.com/x',
			'https://connect.stripe.com\\@evil.com',
		]) {
			expect(
				ExternalLinkNextActionSchema().safeParse({
					expires_at: null,
					type: 'external_link',
					url,
				}).success,
			).toBe(false)
		}
	})

	it('should take a challenge by its snake_case kind, with no secret', () => {
		const parsed = ChallengeNextActionSchema().parse({
			client_secret: 'pi_1_secret_2',
			expires_at: null,
			kind: 'three_d_secure',
			type: 'challenge',
			url: null,
		})

		expect(parsed).toEqual({
			expires_at: null,
			kind: 'three_d_secure',
			type: 'challenge',
			url: null,
		})
		expect(
			ChallengeNextActionSchema().safeParse({
				expires_at: null,
				kind: '3ds',
				type: 'challenge',
				url: null,
			}).success,
		).toBe(false)
	})

	it('should answer the one step a route lists as that step, under its own name', () => {
		const redirect = RedirectNextActionSchema()

		expect(
			NextActionSchema([
				redirect,
			]),
		).toBe(redirect)
		expect(z.globalRegistry.get(redirect)?.id).toBe('RedirectNextAction')
		expect(z.globalRegistry.get(ExternalLinkNextActionSchema())?.id).toBe(
			'ExternalLinkNextAction',
		)
		expect(z.globalRegistry.get(ChallengeNextActionSchema())?.id).toBe(
			'ChallengeNextAction',
		)
		expect(
			z.globalRegistry.get(
				RedirectNextActionSchema({
					id: 'ConsoleRedirectNextAction',
				}),
			)?.id,
		).toBe('ConsoleRedirectNextAction')
	})

	it('should answer one instance per name and origins, so a document holds each once', () => {
		const origins = () => [
			'https://app.acme.com',
		]

		expect(RedirectNextActionSchema()).toBe(RedirectNextActionSchema())
		expect(
			RedirectNextActionSchema({
				origins,
			}),
		).toBe(
			RedirectNextActionSchema({
				origins,
			}),
		)
		expect(
			RedirectNextActionSchema({
				id: 'PathRedirectNextAction',
			}),
		).not.toBe(RedirectNextActionSchema())
		expect(ChallengeNextActionSchema()).toBe(ChallengeNextActionSchema())
		expect(ExternalLinkNextActionSchema()).toBe(ExternalLinkNextActionSchema())
	})

	it('should union only the steps a route lists, refusing any other type', () => {
		const schema = NextActionSchema(
			[
				RedirectNextActionSchema(),
				ChallengeNextActionSchema(),
			],
			{
				id: 'PaymentNextAction',
			},
		)

		expect(z.globalRegistry.get(schema)?.id).toBe('PaymentNextAction')
		expect(
			schema.safeParse({
				type: 'redirect',
				url: '/home',
			}).success,
		).toBe(true)
		expect(
			schema.safeParse({
				expires_at: null,
				kind: 'three_d_secure',
				type: 'challenge',
				url: null,
			}).success,
		).toBe(true)

		for (const step of [
			{
				expires_at: null,
				type: 'external_link',
				url: 'https://connect.stripe.com/x',
			},
			{
				type: 'wait',
			},
		]) {
			expect(schema.safeParse(step).success, step.type).toBe(false)
		}
	})

	it("should take an entity's own step, named by the entity", () => {
		const inspectionRequired = NextActionVariantSchema(
			'inspection_required',
			{
				inspection_id: z.string().min(1),
			},
			{
				id: 'SeaSessionInspectionRequiredNextAction',
			},
		)
		const schema = NextActionSchema(
			[
				RedirectNextActionSchema(),
				inspectionRequired,
			],
			{
				id: 'SeaSessionNextAction',
			},
		)

		expect(z.globalRegistry.get(inspectionRequired)?.id).toBe(
			'SeaSessionInspectionRequiredNextAction',
		)
		expect(
			schema.parse({
				inspection_id: 'ins_1',
				type: 'inspection_required',
			}),
		).toEqual({
			inspection_id: 'ins_1',
			type: 'inspection_required',
		})
	})

	it('should refuse an id given to one step: the step keeps its own name', () => {
		expect(() =>
			NextActionSchema(
				[
					RedirectNextActionSchema(),
				],
				{
					id: 'SignInNextAction',
				},
			),
		).toThrow("one step is that step itself, 'RedirectNextAction'")
	})

	it('should refuse a step with no name, a clash, a repeat, no step and an unnamed union', () => {
		const anonymous = z.object({
			type: z.literal('install_app'),
		})

		expect(() =>
			NextActionSchema([
				anonymous,
			]),
		).toThrow("the variant 'install_app' has no id")
		expect(() =>
			NextActionSchema([
				RedirectNextActionSchema().meta({
					description: 'Re-described: a $ref to RedirectNextAction',
				}),
			]),
		).not.toThrow()
		expect(() =>
			NextActionSchema(
				[
					RedirectNextActionSchema(),
					RedirectNextActionSchema({
						id: 'OtherRedirectNextAction',
					}),
				],
				{
					id: 'TwiceNextAction',
				},
			),
		).toThrow("the step 'redirect' is listed twice")
		expect(() =>
			NextActionSchema(
				[] as unknown as [
					ReturnType<typeof RedirectNextActionSchema>,
				],
			),
		).toThrow('lists no step')
		expect(() =>
			NextActionSchema(
				[
					RedirectNextActionSchema(),
					ChallengeNextActionSchema(),
				],
				{} as {
					id: string
				},
			),
		).toThrow('is no component name')
		expect(() =>
			NextActionVariantSchema(
				'redirect',
				{},
				{
					id: 'OwnRedirectNextAction',
				},
			),
		).toThrow("'redirect' is a built-in step")
		expect(() =>
			NextActionVariantSchema(
				'installApp',
				{},
				{
					id: 'InstallAppNextAction',
				},
			),
		).toThrow('is not snake_case letters')
		expect(() =>
			NextActionVariantSchema(
				'install_app',
				{
					type: z.string(),
				},
				{
					id: 'InstallAppNextAction',
				},
			),
		).toThrow("'shape' redeclares 'type'")
		expect(() =>
			NextActionVariantSchema(
				'install_app',
				{},
				{
					id: 'install_app',
				},
			),
		).toThrow('is no component name')
	})

	it('should publish a discriminated JSON Schema of named steps, dates as any', () => {
		const document = publishedJsonOf(
			NextActionSchema(
				[
					RedirectNextActionSchema(),
					ExternalLinkNextActionSchema(),
				],
				{
					id: 'ConnectNextAction',
				},
			),
			{
				unrepresentable: 'any',
			},
		) as {
			$defs?: Record<string, unknown>
			anyOf?: unknown[]
			oneOf?: unknown[]
		}

		expect((document.oneOf ?? document.anyOf)?.length).toBe(2)
		expect(Object.keys(document.$defs ?? {}).sort()).toEqual([
			'ExternalLinkNextAction',
			'RedirectNextAction',
		])
	})

	it('should publish the rule it refuses a location by as the pattern, origins included', () => {
		const patternOf = (origins?: readonly string[]) => {
			const document = publishedJsonOf(
				RedirectNextActionSchema({
					origins,
				}),
			) as unknown as {
				properties: {
					url: {
						pattern: string
					}
				}
			}

			return new RegExp(document.properties.url.pattern)
		}
		const pathOnly = patternOf()
		const withOrigin = patternOf([
			'https://app.acme.com',
		])

		for (const pattern of [
			pathOnly,
			withOrigin,
		]) {
			expect(pattern.test('/organizations/setup')).toBe(true)
			expect(pattern.test('//evil.example')).toBe(false)
			expect(pattern.test('/\\evil.example')).toBe(false)
			expect(pattern.test('javascript:alert(1)')).toBe(false)
			expect(pattern.test('https://app.acme.com.evil.com')).toBe(false)
		}

		expect(pathOnly.test('https://app.acme.com/callback')).toBe(false)
		expect(withOrigin.test('https://app.acme.com/callback')).toBe(true)
	})

	it('should publish the generic location rule when the origins are read at runtime', () => {
		const document = publishedJsonOf(
			RedirectNextActionSchema({
				origins: () => [
					'https://app.acme.com',
				],
			}),
		) as unknown as {
			properties: {
				url: {
					pattern: string
				}
			}
		}
		const pattern = new RegExp(document.properties.url.pattern, 'u')

		for (const url of [
			'/organizations/setup',
			'https://app.acme.com/callback?code=abc',
			'https://console.acme.com',
			'http://localhost:5173/callback',
			'br.com.bookingshop.member:/callback?code=abc',
		]) {
			expect(pattern.test(url), url).toBe(true)
		}

		for (const url of [
			'//evil.example',
			'/\\evil.example',
			'javascript:alert(1)',
			'data:text/html,x',
			'https://app.acme.com@evil.com/x',
			'myapp:/callback',
			'br.com.acme.member://evil.com\\x',
		]) {
			expect(pattern.test(url), url).toBe(false)
		}

		expect(document.properties.url.pattern).not.toContain('app')
	})
})
