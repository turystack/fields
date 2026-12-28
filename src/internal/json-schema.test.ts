import { describe, expect, it } from 'vitest'
import z from 'zod'

import {
	CepSchema,
	CnpjSchema,
	CnsSchema,
	CpfOrCnpjSchema,
	CpfSchema,
	PhoneSchema,
	PisSchema,
	PlateSchema,
	RenavamSchema,
	VoterIdSchema,
} from '@/br.js'
import {
	BirthDateSchema,
	BooleanInputSchema,
	CheckboxSchema,
	DateOnlySchema,
	DateTimeSchema,
	DecimalSchema,
	EmailSchema,
	FileSchema,
	IdSchema,
	ImageSchema,
	IntSchema,
	MoneySchema,
	MultilineSchema,
	MustAcceptSchema,
	NonEmptyObjectSchema,
	NullableStringSchema,
	NumberSchema,
	OptionalStringSchema,
	OtpCodeSchema,
	PasswordSchema,
	PercentageSchema,
	PersonNameSchema,
	PrefixedIdSchema,
	QuantitySchema,
	RequiredArraySchema,
	RequiredStringSchema,
	SingleLineSchema,
	SlugSchema,
	TimeSchema,
	TriStateSchema,
	UniqueArraySchema,
	UrlSchema,
	UsernameSchema,
} from '@/index.js'

import {
	allPatterns,
	escapePattern,
	type JsonSchemaKeywords,
	jsonSchema,
	noneOf,
} from './json-schema.js'

import { issueCode } from '@/internal/issue.js'
import { publishedJsonOf } from '@/internal/json-schema.fixture.js'

/**
 * The document a schema publishes, converted the way
 * `@turystack/nestjs-server` builds an OpenAPI body (`io: 'input'`,
 * `unrepresentable: 'any'`), without the prose keywords.
 */
const jsonOf = (
	schema: z.ZodType,
	io: 'input' | 'output' = 'input',
): Record<string, unknown> => {
	const {
		$schema: _schema,
		description: _description,
		example: _example,
		...keywords
	} = publishedJsonOf(schema, {
		io,
		unrepresentable: 'any',
	})

	return keywords
}

/** The Zod schema a client rebuilds from the published document. */
const rebuilt = (schema: z.ZodType, io: 'input' | 'output' = 'input') =>
	z.fromJSONSchema(jsonOf(schema, io) as Parameters<typeof z.fromJSONSchema>[0])

type Case = {
	/** Exact keywords the schema publishes. */
	json: Record<string, unknown>
	/** Values both the field and the rebuilt schema refuse, one per rule. */
	invalid: readonly unknown[]
	name: string
	schema: z.ZodType
	/** The field returns a different kind of value, such as a `Date`. */
	reshapes?: true
	/** Canonical values: the field returns them unchanged. */
	valid: readonly unknown[]
}

const CASES: readonly Case[] = [
	{
		invalid: [
			'',
			'   ',
			'a'.repeat(256),
		],
		json: {
			maxLength: 255,
			minLength: 1,
			pattern: '\\S',
			type: 'string',
		},
		name: 'RequiredStringSchema()',
		schema: RequiredStringSchema(),
		valid: [
			'Ana Maria',
			'a'.repeat(255),
		],
	},
	{
		invalid: [
			'a',
			'a'.repeat(121),
		],
		json: {
			maxLength: 120,
			minLength: 2,
			pattern: '\\S',
			type: 'string',
		},
		name: 'RequiredStringSchema({ min: 2, max: 120 })',
		schema: RequiredStringSchema({
			max: 120,
			min: 2,
		}),
		valid: [
			'Acme Viagens',
		],
	},
	{
		invalid: [
			'Ana\nMaria',
			'   ',
		],
		json: {
			maxLength: 255,
			minLength: 1,
			pattern: '^[^\\r\\n]*\\S[^\\r\\n]*$',
			type: 'string',
		},
		name: 'SingleLineSchema()',
		schema: SingleLineSchema(),
		valid: [
			'Ana Maria',
		],
	},
	{
		invalid: [
			'a\nb\nc\nd',
			'',
		],
		json: {
			maxLength: 5000,
			minLength: 1,
			pattern: '^(?=[\\s\\S]*\\S)[^\\n]*(?:\\n[^\\n]*){0,2}$',
			type: 'string',
		},
		name: 'MultilineSchema({ maxLines: 3 })',
		schema: MultilineSchema({
			maxLines: 3,
		}),
		valid: [
			'a\nb\nc',
			'one line',
		],
	},
	{
		invalid: [
			'ana@',
			'@example.com',
			`${'a'.repeat(250)}@example.com`,
		],
		json: {
			format: 'email',
			maxLength: 254,
			minLength: 1,
			type: 'string',
		},
		name: 'EmailSchema()',
		schema: EmailSchema(),
		valid: [
			'ana@example.com',
		],
	},
	{
		invalid: [
			'ana+promo@acme.com.br',
			'ana@mailinator.com',
			'ana@example.com',
		],
		json: {
			format: 'email',
			maxLength: 254,
			minLength: 1,
			pattern:
				'^(?=[\\s\\S]*?(?:^[^+]*@[^@]*$))(?=[\\s\\S]*?(?:^(?![\\s\\S]*@(?:10minutemail\\.com|guerrillamail\\.com|mailinator\\.com|tempmail\\.com|trashmail\\.com|yopmail\\.com)$)))(?=[\\s\\S]*?(?:@(?:acme\\.com\\.br)$))',
			type: 'string',
		},
		name: 'EmailSchema({ blockAlias, blockDisposable, allowedDomains })',
		schema: EmailSchema({
			allowedDomains: [
				'acme.com.br',
			],
			blockAlias: true,
			blockDisposable: true,
		}),
		valid: [
			'ana@acme.com.br',
		],
	},
	{
		invalid: [
			'curta',
			' leading-space-password',
			'trailing-space-password ',
			'1234567890',
			'a'.repeat(73),
		],
		json: {
			maxLength: 72,
			minLength: 10,
			pattern:
				'^(?=[\\s\\S]*?(?:^\\S(?:[\\s\\S]*\\S)?$))(?=[\\s\\S]*?(?:^(?!(?:1234567890)$)))',
			type: 'string',
		},
		name: 'PasswordSchema()',
		schema: PasswordSchema(),
		valid: [
			'correta-bateria-cavalo-grampo',
		],
	},
	{
		invalid: [
			'',
			'12345',
			'1234567',
			'12a456',
		],
		json: {
			maxLength: 6,
			minLength: 6,
			pattern: '^\\d{6}$',
			type: 'string',
		},
		name: 'OtpCodeSchema()',
		schema: OtpCodeSchema(),
		valid: [
			'123456',
			'000000',
		],
	},
	{
		invalid: [
			'123',
			'12345',
		],
		json: {
			maxLength: 4,
			minLength: 4,
			pattern: '^\\d{4}$',
			type: 'string',
		},
		name: 'OtpCodeSchema({ length: 4 })',
		schema: OtpCodeSchema({
			length: 4,
		}).refine(() => true),
		valid: [
			'0420',
		],
	},
	{
		invalid: [
			'A',
			'a'.repeat(101),
		],
		json: {
			maxLength: 100,
			minLength: 2,
			type: 'string',
		},
		name: 'PersonNameSchema()',
		schema: PersonNameSchema(),
		valid: [
			'Ana Maria de Souza',
		],
	},
	{
		invalid: [
			'Ana',
			'Ana B',
		],
		json: {
			maxLength: 100,
			minLength: 2,
			pattern: '[^ ]{2,} (?:[^ ]* )*[^ ]{2,}',
			type: 'string',
		},
		name: 'PersonNameSchema({ requireFullName: true })',
		schema: PersonNameSchema({
			requireFullName: true,
		}),
		valid: [
			'Ana Souza',
			'Ana de Souza',
		],
	},
	{
		invalid: [
			'admin',
			'a'.repeat(81),
		],
		json: {
			maxLength: 80,
			minLength: 1,
			pattern:
				'^(?=[\\s\\S]*?(?:^[a-z0-9]+(?:-[a-z0-9]+)*$))(?=[\\s\\S]*?(?:^(?!(?:admin|api|assets|auth|edit|new|public|settings|static)$)))',
			type: 'string',
		},
		name: 'SlugSchema()',
		schema: SlugSchema(),
		valid: [
			'acao-rapida',
		],
	},
	{
		invalid: [
			'Ola',
			'ola--mundo',
			'admin',
		],
		json: {
			maxLength: 80,
			minLength: 1,
			pattern:
				'^(?=[\\s\\S]*?(?:^[a-z0-9]+(?:-[a-z0-9]+)*$))(?=[\\s\\S]*?(?:^(?!(?:admin|api|assets|auth|edit|new|public|settings|static)$)))',
			type: 'string',
		},
		name: 'SlugSchema({ strict: true })',
		schema: SlugSchema({
			strict: true,
		}),
		valid: [
			'ola-mundo',
		],
	},
	{
		invalid: [
			'ab',
			'ana__maria',
			'_ana',
			'admin',
			'oscar',
		],
		json: {
			maxLength: 30,
			minLength: 3,
			pattern:
				'^(?=[\\s\\S]*?(?:^[a-z][a-z0-9]*(?:[._\\-][a-z0-9]+)*$))(?=[\\s\\S]*?(?:^(?!(?:admin|administrator|api|help|me|null|root|security|settings|support|system|undefined)$)))(?=[\\s\\S]*?(?:^[^0Oo1lI]*$))',
			type: 'string',
		},
		name: 'UsernameSchema({ strictConfusables: true })',
		schema: UsernameSchema({
			strictConfusables: true,
		}),
		valid: [
			'ana.maria',
		],
	},
	{
		invalid: [
			'usr_00VdDB0dsU6VR8YL7XH7stf4',
			'inv_00VdDB0dsU6VR8YL7XH7stf',
			'018f6d3c-9f7a-7c3a-8f1e-2b6d5a4c3b2a',
		],
		json: {
			pattern: '^inv_[0-9A-Za-z]{24}$',
			type: 'string',
		},
		name: "PrefixedIdSchema('inv')",
		schema: PrefixedIdSchema('inv'),
		valid: [
			'inv_00VdDB0dsU6VR8YL7XH7stf4',
		],
	},
	{
		invalid: [
			'not-an-id',
			'018f6d3c-9f7a-7c3a-8f1e',
		],
		json: {
			format: 'uuid',
			type: 'string',
		},
		name: 'IdSchema()',
		schema: IdSchema(),
		valid: [
			'018f6d3c-9f7a-7c3a-8f1e-2b6d5a4c3b2a',
		],
	},
	{
		invalid: [
			'0',
			'8ZZZZZZZZZZZZZZZZZZZZZZZZZ',
		],
		json: {
			anyOf: [
				{
					pattern: '^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$',
					type: 'string',
				},
				{
					pattern: '^[1-9]\\d*$',
					type: 'string',
				},
			],
		},
		name: "IdSchema({ formats: ['ulid', 'numeric'] })",
		schema: IdSchema({
			formats: [
				'ulid',
				'numeric',
			],
		}),
		valid: [
			'01ARZ3NDEKTSV4RRFFQ69G5FAV',
			'42',
		],
	},
	{
		invalid: [
			'javascript:alert(1)',
			'ftp://example.com/',
			'not a url',
		],
		json: {
			format: 'uri',
			maxLength: 2048,
			minLength: 1,
			pattern: '^(?:https|http):',
			type: 'string',
		},
		name: 'UrlSchema()',
		schema: UrlSchema(),
		valid: [
			'https://example.com/a',
		],
	},
	{
		invalid: [
			'2026-02-30',
			'28/02/2026x',
		],
		json: {
			format: 'date',
			type: 'string',
		},
		name: 'DateOnlySchema()',
		schema: DateOnlySchema(),
		valid: [
			'2026-02-28',
		],
	},
	{
		invalid: [
			'1990-02-30',
		],
		json: {
			format: 'date',
			type: 'string',
		},
		name: 'BirthDateSchema()',
		schema: BirthDateSchema(),
		valid: [
			'1990-02-28',
		],
	},
	{
		invalid: [
			'2026-02-28T10:00:00',
			'yesterday',
		],
		json: {
			format: 'date-time',
			type: 'string',
		},
		name: 'DateTimeSchema()',
		reshapes: true,
		schema: DateTimeSchema(),
		valid: [
			'2026-02-28T13:00:00.000Z',
		],
	},
	{
		invalid: [
			'25:00',
			'09:60',
			'9:30',
		],
		json: {
			maxLength: 5,
			minLength: 5,
			pattern: '^(?:[01]\\d|2[0-3]):[0-5]\\d$',
			type: 'string',
		},
		name: 'TimeSchema()',
		schema: TimeSchema(),
		valid: [
			'09:30',
			'23:59',
		],
	},
	{
		invalid: [
			'yep',
		],
		json: {
			type: 'boolean',
		},
		name: 'BooleanInputSchema()',
		schema: BooleanInputSchema(),
		valid: [
			true,
			false,
		],
	},
	{
		invalid: [
			false,
		],
		json: {
			enum: [
				true,
			],
			type: 'boolean',
		},
		name: 'MustAcceptSchema()',
		schema: MustAcceptSchema(),
		valid: [
			true,
		],
	},
	{
		invalid: [
			'maybe',
		],
		json: {
			type: [
				'boolean',
				'null',
			],
		},
		name: 'TriStateSchema()',
		schema: TriStateSchema(),
		valid: [
			true,
			false,
			null,
		],
	},
	{
		invalid: [
			-1,
			101,
			1.234,
		],
		json: {
			maximum: 100,
			minimum: 0,
			multipleOf: 0.01,
			type: 'number',
		},
		name: 'NumberSchema({ min: 0, max: 100, maxDecimals: 2 })',
		schema: NumberSchema({
			max: 100,
			maxDecimals: 2,
			min: 0,
		}),
		valid: [
			0,
			12.34,
			100,
		],
	},
	{
		invalid: [
			4.2,
			Number.MAX_SAFE_INTEGER + 2,
		],
		json: {
			maximum: Number.MAX_SAFE_INTEGER,
			minimum: Number.MIN_SAFE_INTEGER,
			type: 'integer',
		},
		name: 'IntSchema()',
		schema: IntSchema(),
		valid: [
			42,
			-7,
		],
	},
	{
		invalid: [
			0,
			8,
			60,
		],
		json: {
			maximum: 48,
			minimum: 6,
			multipleOf: 6,
			type: 'integer',
		},
		name: 'QuantitySchema({ min: 6, step: 6, max: 48 })',
		schema: QuantitySchema({
			max: 48,
			min: 6,
			step: 6,
		}),
		valid: [
			6,
			12,
			48,
		],
	},
	{
		invalid: [
			-1,
			101,
			45.678,
		],
		json: {
			maximum: 100,
			minimum: 0,
			multipleOf: 0.01,
			type: 'number',
		},
		name: 'PercentageSchema()',
		schema: PercentageSchema(),
		valid: [
			45,
			99.99,
		],
	},
	{
		invalid: [
			'12345.00',
			'1.234',
		],
		json: {
			maxLength: 8,
			minLength: 4,
			pattern: '^-?\\d{1,4}\\.\\d{2}$',
			type: 'string',
		},
		name: 'DecimalSchema({ precision: 6, scale: 2 })',
		schema: DecimalSchema({
			precision: 6,
			scale: 2,
		}),
		valid: [
			'1234.50',
			'-0.10',
		],
	},
	{
		invalid: [
			'111.111.111-11',
			'5299822472',
		],
		json: {
			maxLength: 11,
			minLength: 11,
			pattern: '^\\d{11}$',
			type: 'string',
		},
		name: 'CpfSchema()',
		schema: CpfSchema(),
		valid: [
			'52998224725',
		],
	},
	{
		invalid: [
			'529.982.247-2',
		],
		json: {
			maxLength: 14,
			minLength: 14,
			pattern: '^\\d\\d\\d\\.\\d\\d\\d\\.\\d\\d\\d-\\d\\d$',
			type: 'string',
		},
		name: "CpfSchema({ format: 'masked' })",
		schema: CpfSchema({
			format: 'masked',
		}).refine(() => true),
		valid: [
			'529.982.247-25',
		],
	},
	{
		invalid: [
			'1122233300018',
		],
		json: {
			maxLength: 14,
			minLength: 14,
			pattern: '^[0-9A-Z]{12}\\d{2}$',
			type: 'string',
		},
		name: 'CnpjSchema()',
		schema: CnpjSchema(),
		valid: [
			'11222333000181',
			'12ABC34501DE35',
		],
	},
	{
		invalid: [
			'11.222.333/0001-8',
		],
		json: {
			maxLength: 18,
			minLength: 18,
			pattern:
				'^[0-9A-Z][0-9A-Z]\\.[0-9A-Z][0-9A-Z][0-9A-Z]\\.[0-9A-Z][0-9A-Z][0-9A-Z]\\/[0-9A-Z][0-9A-Z][0-9A-Z][0-9A-Z]-\\d{2}$',
			type: 'string',
		},
		name: "CnpjSchema({ format: 'masked' })",
		schema: CnpjSchema({
			format: 'masked',
		}),
		valid: [
			'11.222.333/0001-81',
		],
	},
	{
		invalid: [
			'123456789012',
		],
		json: {
			anyOf: [
				{
					maxLength: 11,
					minLength: 11,
					pattern: '^\\d{11}$',
					type: 'string',
				},
				{
					maxLength: 14,
					minLength: 14,
					pattern: '^[0-9A-Z]{12}\\d{2}$',
					type: 'string',
				},
			],
		},
		name: 'CpfOrCnpjSchema()',
		schema: CpfOrCnpjSchema(),
		valid: [
			'52998224725',
			'11222333000181',
		],
	},
	{
		invalid: [
			'00000000',
			'0131010',
		],
		json: {
			maxLength: 8,
			minLength: 8,
			pattern:
				'^(?=[\\s\\S]*?(?:^\\d{8}$))(?=[\\s\\S]*?(?:^(?!(?:00000000)$)))',
			type: 'string',
		},
		name: 'CepSchema()',
		schema: CepSchema(),
		valid: [
			'01310100',
		],
	},
	{
		invalid: [
			'1206343115',
		],
		json: {
			maxLength: 11,
			minLength: 11,
			pattern: '^\\d{11}$',
			type: 'string',
		},
		name: 'PisSchema()',
		schema: PisSchema(),
		valid: [
			'12063431150',
		],
	},
	{
		invalid: [
			'89800116012500',
		],
		json: {
			maxLength: 15,
			minLength: 15,
			pattern: '^\\d{15}$',
			type: 'string',
		},
		name: 'CnsSchema()',
		schema: CnsSchema(),
		valid: [
			'898001160125009',
		],
	},
	{
		invalid: [
			'10238501067',
		],
		json: {
			maxLength: 12,
			minLength: 12,
			pattern: '^\\d{12}$',
			type: 'string',
		},
		name: 'VoterIdSchema()',
		schema: VoterIdSchema(),
		valid: [
			'102385010671',
		],
	},
	{
		invalid: [
			'',
		],
		json: {
			maxLength: 11,
			minLength: 11,
			pattern: '^\\d{11}$',
			type: 'string',
		},
		name: 'RenavamSchema()',
		schema: RenavamSchema(),
		valid: [
			'00123456789',
		],
	},
	{
		invalid: [
			'+5520987654321',
			'+551193334444',
			'+5511987654321'.slice(0, -1),
		],
		json: {
			maxLength: 14,
			minLength: 13,
			pattern:
				'^\\+55(?:11|12|13|14|15|16|17|18|19|21|22|24|27|28|31|32|33|34|35|37|38|41|42|43|44|45|46|47|48|49|51|53|54|55|61|62|63|64|65|66|67|68|69|71|73|74|75|77|79|81|82|83|84|85|86|87|88|89|91|92|93|94|95|96|97|98|99)(?:[2-5]\\d{7}|9\\d{8})$',
			type: 'string',
		},
		name: 'PhoneSchema()',
		schema: PhoneSchema(),
		valid: [
			'+5511987654321',
			'+551133334444',
		],
	},
	{
		invalid: [
			'1133334444',
		],
		json: {
			maxLength: 11,
			minLength: 11,
			pattern:
				'^(?:11|12|13|14|15|16|17|18|19|21|22|24|27|28|31|32|33|34|35|37|38|41|42|43|44|45|46|47|48|49|51|53|54|55|61|62|63|64|65|66|67|68|69|71|73|74|75|77|79|81|82|83|84|85|86|87|88|89|91|92|93|94|95|96|97|98|99)(?:9\\d{8})$',
			type: 'string',
		},
		name: "PhoneSchema({ kinds: ['mobile'], format: 'digits' })",
		schema: PhoneSchema({
			format: 'digits',
			kinds: [
				'mobile',
			],
		}),
		valid: [
			'11987654321',
		],
	},
	{
		invalid: [
			'ABC123',
			'AB1C234',
		],
		json: {
			maxLength: 7,
			minLength: 7,
			pattern: '^[A-Z]{3}\\d[0-9A-Z]\\d{2}$',
			type: 'string',
		},
		name: 'PlateSchema()',
		schema: PlateSchema(),
		valid: [
			'ABC1D23',
			'ABC1234',
		],
	},
	{
		invalid: [
			'ABC1234',
		],
		json: {
			maxLength: 7,
			minLength: 7,
			pattern: '^[A-Z]{3}\\d[A-Z]\\d{2}$',
			type: 'string',
		},
		name: "PlateSchema({ standard: 'mercosul' })",
		schema: PlateSchema({
			standard: 'mercosul',
		}),
		valid: [
			'ABC1D23',
		],
	},
	{
		invalid: [
			[],
			[
				'a',
				'b',
				'c',
			],
		],
		json: {
			items: {
				type: 'string',
			},
			maxItems: 2,
			minItems: 1,
			type: 'array',
		},
		name: 'RequiredArraySchema(z.string(), { max: 2 })',
		schema: RequiredArraySchema(z.string(), {
			max: 2,
		}),
		valid: [
			[
				'a',
			],
			[
				'a',
				'b',
			],
		],
	},
]

describe('published JSON Schema', () => {
	it.each(CASES)(
		'$name publishes every representable rule',
		({ json, schema }) => {
			expect(jsonOf(schema)).toEqual(json)
		},
	)

	it.each(CASES.filter((entry) => entry.reshapes === undefined))(
		'$name keeps canonical values unchanged',
		({ schema, valid }) => {
			for (const value of valid) {
				expect(schema.parse(value)).toEqual(value)
			}
		},
	)

	it.each(CASES)(
		'$name rebuilt from JSON Schema agrees with the field',
		({ invalid, schema, valid }) => {
			const client = rebuilt(schema)

			for (const value of valid) {
				expect({
					client: client.safeParse(value).success,
					field: schema.safeParse(value).success,
					value,
				}).toEqual({
					client: true,
					field: true,
					value,
				})
			}

			for (const value of invalid) {
				expect({
					client: client.safeParse(value).success,
					field: schema.safeParse(value).success,
					value,
				}).toEqual({
					client: false,
					field: false,
					value,
				})
			}
		},
	)

	it.each(CASES)(
		'$name compiles its patterns with and without the u flag',
		({ json, valid }) => {
			const sources: string[] = []
			const collect = (node: unknown) => {
				if (typeof node !== 'object' || node === null) {
					return
				}

				for (const [key, value] of Object.entries(node)) {
					if (key === 'pattern' && typeof value === 'string') {
						sources.push(value)
					}

					collect(value)
				}
			}

			collect(json)

			for (const source of sources) {
				expect(source).not.toMatch(/\\p\{/)

				const plain = new RegExp(source)
				const unicode = new RegExp(source, 'u')

				for (const value of valid) {
					if (typeof value === 'string' && json.anyOf === undefined) {
						expect(plain.test(value)).toBe(true)
						expect(unicode.test(value)).toBe(true)
					}
				}
			}
		},
	)

	it('should publish the same keywords on the response side', () => {
		for (const { name, schema } of CASES) {
			const output = jsonOf(schema, 'output')

			delete output.additionalProperties

			expect({
				name,
				output,
			}).toEqual({
				name,
				output: jsonOf(schema),
			})
		}
	})
})

describe('published JSON Schema beyond the round trip', () => {
	it('should read money in major units and return it in minor units', () => {
		const schema = MoneySchema({
			maxCents: 100_000,
			minCents: 100,
		})

		expect(jsonOf(schema)).toEqual({
			maximum: 1000,
			minimum: 1,
			multipleOf: 0.01,
			type: 'number',
		})
		expect(
			z.toJSONSchema(schema, {
				io: 'input',
				unrepresentable: 'any',
			}),
		).toMatchObject({
			description: 'Amount in BRL major units.',
			example: 1234.56,
		})
		expect(
			z.toJSONSchema(schema, {
				io: 'output',
				unrepresentable: 'any',
			}),
		).toMatchObject({
			description: 'Amount in BRL minor units.',
			example: 123456,
		})
		expect(jsonOf(schema, 'output')).toEqual({
			maximum: 100_000,
			minimum: 100,
			type: 'integer',
		})

		const request = rebuilt(schema)
		const response = rebuilt(schema, 'output')

		expect(request.safeParse(12.34).success).toBe(true)
		expect(response.safeParse(schema.parse(12.34)).success).toBe(true)
		expect(schema.parse(12.34)).toBe(1234)

		for (const value of [
			0.5,
			1000.01,
			12.345,
		]) {
			expect(request.safeParse(value).success).toBe(false)
			expect(schema.safeParse(value).success).toBe(false)
		}
	})

	it('should keep parsing money exactly as before', () => {
		expect(MoneySchema().parse('R$ 1.234,56')).toBe(123456)
		const failure = MoneySchema().safeParse('').error?.issues[0]

		expect(failure === undefined ? undefined : issueCode(failure)).toBe(
			'required',
		)
	})

	it('should publish the checkbox default', () => {
		expect(jsonOf(CheckboxSchema(), 'output')).toEqual({
			default: false,
			type: 'boolean',
		})
		expect(jsonOf(CheckboxSchema())).toEqual({
			type: 'boolean',
		})
	})

	it('should publish a file as a binary part with its size limits', () => {
		expect(jsonOf(FileSchema())).toEqual({
			format: 'binary',
			type: 'string',
			'x-max-size': 5 * 1024 * 1024,
			'x-min-size': 1,
		})
	})

	it('should publish the accepted types and the extensions each may carry', () => {
		expect(
			jsonOf(
				FileSchema({
					accept: [
						'application/pdf',
						'image/*',
					],
					maxSize: 10 * 1024 * 1024,
				}),
			),
		).toEqual({
			format: 'binary',
			type: 'string',
			'x-accept': [
				'application/pdf',
				'image/*',
			],
			'x-extensions': {
				'application/pdf': [
					'pdf',
				],
				'image/gif': [
					'gif',
				],
				'image/jpeg': [
					'jpg',
					'jpeg',
				],
				'image/png': [
					'png',
				],
				'image/svg+xml': [
					'svg',
				],
				'image/webp': [
					'webp',
				],
			},
			'x-max-size': 10 * 1024 * 1024,
			'x-min-size': 1,
		})
		expect(
			jsonOf(
				FileSchema({
					accept: [
						'text/csv',
					],
					strictExtension: false,
				}),
			),
		).not.toHaveProperty('x-extensions')
	})

	it('should publish an image with its types and pixel bounds', () => {
		expect(
			jsonOf(
				ImageSchema({
					maxHeight: 1080,
					maxSize: 2 * 1024 * 1024,
					maxWidth: 1920,
					minWidth: 64,
				}),
			),
		).toEqual({
			format: 'binary',
			type: 'string',
			'x-accept': [
				'image/gif',
				'image/jpeg',
				'image/png',
				'image/webp',
			],
			'x-extensions': {
				'image/gif': [
					'gif',
				],
				'image/jpeg': [
					'jpg',
					'jpeg',
				],
				'image/png': [
					'png',
				],
				'image/webp': [
					'webp',
				],
			},
			'x-max-height': 1080,
			'x-max-size': 2 * 1024 * 1024,
			'x-max-width': 1920,
			'x-min-size': 1,
			'x-min-width': 64,
		})
		expect(jsonOf(ImageSchema())).not.toHaveProperty('x-max-width')
	})

	it('should publish the most files of a list as its maxItems', () => {
		expect(
			jsonOf(
				RequiredArraySchema(
					ImageSchema({
						maxSize: 2 * 1024 * 1024,
					}),
					{
						max: 5,
					},
				),
			),
		).toMatchObject({
			items: {
				format: 'binary',
				'x-max-size': 2 * 1024 * 1024,
			},
			maxItems: 5,
			type: 'array',
		})
	})

	it('should keep the published file rebuildable by a client', () => {
		expect(() =>
			rebuilt(
				ImageSchema({
					maxWidth: 10,
				}),
			),
		).not.toThrow()
	})

	// Zod's `fromJSONSchema` ignores `uniqueItems` and `minProperties`, so
	// these two rules are asserted on the document only.
	it('should publish uniqueness only when no key function decides it', () => {
		expect(jsonOf(UniqueArraySchema(z.string()))).toEqual({
			items: {
				type: 'string',
			},
			type: 'array',
			uniqueItems: true,
		})
		expect(
			jsonOf(UniqueArraySchema(z.string(), (value) => value.toLowerCase())),
		).toEqual({
			items: {
				type: 'string',
			},
			type: 'array',
		})
	})

	it('should publish a non-empty object and keep its own metadata', () => {
		const schema = NonEmptyObjectSchema(
			z
				.object({
					name: z.string().optional(),
				})
				.meta({
					description: 'Patch body.',
				}),
		)

		expect(
			z.toJSONSchema(schema, {
				io: 'input',
			}),
		).toMatchObject({
			description: 'Patch body.',
			minProperties: 1,
			type: 'object',
		})
	})

	it('should leave optional and nullable text out of required', () => {
		const body = z.object({
			nickname: OptionalStringSchema({
				max: 40,
			}),
			note: NullableStringSchema(),
			title: RequiredStringSchema(),
		})
		const json = jsonOf(body) as {
			properties: Record<string, Record<string, unknown>>
			required: string[]
		}

		// A missing nullable value parses to `null`, so the key is optional too.
		expect(json.required).toEqual([
			'title',
		])
		expect(json.properties.nickname).toMatchObject({
			maxLength: 40,
			type: 'string',
		})
		expect(json.properties.note).toMatchObject({
			anyOf: [
				{
					maxLength: 255,
					type: 'string',
				},
				{
					type: 'null',
				},
			],
		})
	})

	it('should survive the metadata and wrappers a contract adds', () => {
		const body = z.object({
			email: EmailSchema().meta({
				description: 'Sign-in address',
				example: 'ana@acme.com.br',
			}),
			name: PersonNameSchema().meta({
				description: 'Display name',
			}),
			organization_name: RequiredStringSchema({
				max: 120,
			})
				.optional()
				.meta({
					description: 'Organization to create',
				}),
			password: PasswordSchema().meta({
				description: 'Password',
			}),
		})
		const json = jsonOf(body) as {
			properties: Record<string, Record<string, unknown>>
		}

		expect(json.properties.email).toMatchObject({
			description: 'Sign-in address',
			format: 'email',
			maxLength: 254,
		})
		expect(json.properties.name).toMatchObject({
			maxLength: 100,
			minLength: 2,
		})
		expect(json.properties.organization_name).toMatchObject({
			maxLength: 120,
		})
		expect(json.properties.password).toMatchObject({
			maxLength: 72,
			minLength: 10,
		})
	})
})

describe('json-schema helpers', () => {
	it('should drop unset keywords', () => {
		expect(
			jsonSchema({
				maximum: undefined,
				type: 'number',
			} satisfies JsonSchemaKeywords),
		).toEqual({
			type: 'number',
		})
	})

	it('should join patterns that must all match', () => {
		const joined = new RegExp(
			allPatterns([
				'^a',
				undefined,
				'b$',
			]) ?? '',
		)

		expect(joined.test('ab')).toBe(true)
		expect(joined.test('axb')).toBe(true)
		expect(joined.test('a')).toBe(false)
		expect(joined.test('b')).toBe(false)
		expect(
			allPatterns([
				'^a',
			]),
		).toBe('^a')
		expect(allPatterns([])).toBeUndefined()
	})

	it('should refuse exactly the listed values', () => {
		const refused = new RegExp(
			noneOf([
				'admin',
				'a.b',
			]) ?? '',
		)

		expect(refused.test('admin')).toBe(false)
		expect(refused.test('a.b')).toBe(false)
		expect(refused.test('axb')).toBe(true)
		expect(refused.test('administrator')).toBe(true)
		expect(noneOf([])).toBeUndefined()
	})

	it('should escape every pattern metacharacter', () => {
		const literal = 'a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o/p-q'

		expect(new RegExp(`^${escapePattern(literal)}$`, 'u').test(literal)).toBe(
			true,
		)
	})
})
