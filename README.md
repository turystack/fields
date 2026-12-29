<div align="center">
  <a href="https://tury.dev"><img src="https://tury.dev/logo.svg" alt="Turystack" width="88" height="88" /></a>
  <h1>@turystack/fields</h1>
  <p>Zod schemas for the fields people actually fill: names, e-mails, money, dates, documents and files.</p>
  <p>
    <a href="https://www.npmjs.com/package/@turystack/fields"><img src="https://img.shields.io/npm/v/@turystack/fields" alt="npm version" /></a>
    <a href="https://github.com/turystack/fields/actions/workflows/typecheck.yml"><img src="https://github.com/turystack/fields/actions/workflows/typecheck.yml/badge.svg?branch=main" alt="Typecheck and Lint" /></a>
    <a href="https://github.com/turystack/fields/actions/workflows/tests.yml"><img src="https://github.com/turystack/fields/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests" /></a>
    <a href="https://github.com/turystack/fields/actions/workflows/build.yml"><img src="https://github.com/turystack/fields/actions/workflows/build.yml/badge.svg?branch=main" alt="Build" /></a>
    <a href="https://github.com/turystack/fields/actions/workflows/tests.yml"><img src="https://img.shields.io/badge/coverage-%E2%89%A585%25%20per%20file-brightgreen" alt="Coverage of at least 85% in every file" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
    <a href="https://github.com/turystack/fields/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
  <p>
    <a href="https://tury.dev/libs/fields">Documentation</a> ·
    <a href="https://www.npmjs.com/package/@turystack/fields">npm</a> ·
    <a href="https://github.com/turystack/fields/issues">Issues</a>
  </p>
</div>

## What it solves

- **The gaps Zod leaves:** a name made of spaces, an empty string on a nullable column, a cent lost to a float.
- **One taxonomy of error codes**, so a client never matches on the text of a message.
- **The same rules in OpenAPI:** what JSON Schema can express is published by `z.toJSONSchema`.
- **Prefixed ids** and country documents, each in an entry of its own.

## Installation

```bash
pnpm add @turystack/fields
```

### Peer dependencies

The host application provides these:

```bash
pnpm add zod
```

## Usage

```ts
import {
	EmailSchema,
	MoneySchema,
	RequiredStringSchema,
	formatErrors,
} from '@turystack/fields'
import { CpfSchema } from '@turystack/fields/br'
import z from 'zod'

const CreateCustomer = z.object({
	document: CpfSchema(),
	email: EmailSchema({ blockDisposable: true }),
	limitCents: MoneySchema({ maxCents: 1_000_00 }),
	name: RequiredStringSchema({ min: 3, max: 120 }),
})

const result = CreateCustomer.safeParse(input)

if (!result.success) {
	return formatErrors(result.error, (error) => messages[error.code])
	// { name: { code: 'required', message: 'Informe o nome', params: {}, path: 'name' } }
}
```

Every failure carries a stable `code` from a single taxonomy, so the frontend
never matches on Zod's English message text.

Every rule JSON Schema can express is also published by `z.toJSONSchema`
(`format`, `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`,
`multipleOf`, `enum`), so an OpenAPI client generated from the contract
validates the same rules instead of a bare `z.string()`. Checksums, entropy
and clock-relative dates stay server-side; each schema names what it does not
publish.

## Overview

Zod schemas for entity fields — request bodies and forms.

Zod validates shapes. It does not know that `'   '` is an empty name, that
`''` should not reach a `NULL` column, that `Math.round(value * 100)` loses a
cent, or that `new Date('2026-01-01')` is 31 December in São Paulo. Every
schema here exists because that gap cost someone a bug.

## What each schema adds

| Group | Schemas |
| --- | --- |
| Text | `RequiredStringSchema` `OptionalStringSchema` `NullableStringSchema` `SingleLineSchema` `MultilineSchema` `SlugSchema` `UsernameSchema` |
| Person | `PersonNameSchema` `EmailSchema`, and `toPersonName` for a name nobody validated (a sign-in provider, an import) |
| Credential | `PasswordSchema` `OtpCodeSchema` |
| Number | `NumberSchema` `IntSchema` `QuantitySchema` `PercentageSchema` `MoneySchema` `DecimalSchema` |
| Date | `DateOnlySchema` `BirthDateSchema` `DateTimeSchema` `PlannedDateTimeSchema` `TimeSchema` |
| Boolean | `BooleanInputSchema` `CheckboxSchema` `MustAcceptSchema` `TriStateSchema` |
| File | `FileSchema` `ImageSchema` `UrlSchema` |
| Geo | `CoordinateSchema` |
| Collection | `RequiredArraySchema` `UniqueArraySchema` `NonEmptyObjectSchema` `IdSchema` |
| Id | `PrefixedIdSchema` — a table's id, `<prefix>_<24 base62>` · `@turystack/fields/id`: `generateId` `isId` `idPrefixOf` `idTimestamp` `idPattern` (no Zod) |
| Action | `ActionImpactSchema` — the response of `GET /{resources}/{id}/impact?action=<verb>` · `VerdictSchema` `CanSchema` — the `can` an item read publishes per action · `RequiredActionsSchema` `RequiredActionSchema` — steps that block the product until resolved, each a named model · `NextActionSchema` (`RedirectNextActionSchema` `ExternalLinkNextActionSchema` `ChallengeNextActionSchema` `NextActionVariantSchema`) — the steps a route can reach, each a named model · `CodeDispatchSchema` — a one-time code was sent · `AsyncOperationSchema` — the body of a `202` · `WarningsSchema` `WarningSchema` — caveats of a success |
| Counts | `CountsResponseSchema` — the response of `GET /{resources}/counts?by=<field>`, every value of the field a key; keys summing past `total` are refused unless `{ overlapping: true }` says the slices cross |
| Availability | `AvailabilityQuerySchema` `AvailabilityResponseSchema` `availabilityOf` `refusalOf` — the read a form asks while a unique field is typed, `GET /{resources}/availability?field=<field>&value=<value>` |
| Cross-field | `RequiredIfRefine` `AtLeastOneOfRefine` `MutuallyExclusiveRefine` `MatchFieldRefine` `DateOrderRefine` `SumEqualsRefine` |
| Brazil (`/br`) | `CpfSchema` `CnpjSchema` `CpfOrCnpjSchema` `CepSchema` `PhoneSchema` `PisSchema` `CnsSchema` `VoterIdSchema` `RenavamSchema` `PlateSchema` |

Each export documents the specific failure it prevents. A few examples:

- `RequiredStringSchema` reports `'   '` and a zero-width space as `required`,
  not as `too_short`, and measures length after sanitizing.
- `MoneySchema` returns integer minor units assembled from digits, so no amount
  is ever rounded through a float, at the currency's ISO 4217 scale (`JPY` 0,
  `KWD` 3) read from `@turystack/units`.
- `CoordinateSchema` bounds each axis by the ranges `@turystack/units` uses, so
  an accepted point never makes `distanceKm` or `boundingBox` throw.
- `DateOnlySchema` keeps a calendar date as `YYYY-MM-DD`, which is what stops a
  birth date from shifting a day when it crosses a time zone.
- `PlannedDateTimeSchema` refuses an instant more than five years ahead
  (`yearsAhead` changes it), so a mistyped year stops at the form instead of
  overflowing a column. A recent past passes: the domain judges it.
- `availabilityOf` answers a value in use with the code and the message of the
  exception the write would throw, so the form shows one sentence whichever
  comes first.
- `UrlSchema` pins the protocol and can refuse private hosts, so a stored value
  cannot become `javascript:` in a link or an SSRF target in a server fetch.
- `ActionImpactSchema` caps each kind's sample at 20 and refuses a `count`
  below it, so a confirmation always shows the true total, never a page.
- `VerdictSchema` refuses a closed action with no `reason` and an open one
  with a reason, and the reason is a catalogue code — the one the write would
  throw — so an inert button always carries the sentence that explains it.
- Every action-outcome schema is a **named model** (`.meta({ id })`), so the
  OpenAPI document publishes it under its name and a generated client types
  the flow by it: `RedirectNextAction`, `ExternalLinkNextAction`,
  `ChallengeNextAction`, `CodeDispatch` (or the channels it holds:
  `EmailCodeDispatch`), `AsyncOperation`, `Warning`/`Warnings`,
  `ActionImpact`, `Verdict`. Each factory takes `id` to name its own. A
  re-described schema (`.meta({ description })`) keeps the name — the JSON
  Schema writes a `$ref` to it —; repeating the same `id` on a clone is
  refused by the converter.
- `RequiredActionSchema(kind, { id, shape? })` declares one pending step as a
  named model of the entity that owns it (`OrganizationSetupRequiredAction`),
  with the fields that kind needs; `RequiredActionsSchema([steps], { id,
  itemId? })` is the ordered list, never empty (`empty_list`), each kind once
  (`duplicate_item`). A response carries it `.optional()`: the key is there
  only while a step is pending. The profile read, the sign-in response and
  the `403 access.required_action` refusal carry the same list, so the client
  opens the same screen from any of them.
- `NextActionSchema([steps], { id })` replaces a loose `redirect_to`, built
  from exactly the steps the route can reach — one step is that step itself,
  several a union discriminated by `type` under `id`. A route never answers a
  union of every step. The steps: `RedirectNextActionSchema()`,
  `ExternalLinkNextActionSchema()`, `ChallengeNextActionSchema()` and an
  entity's own, `NextActionVariantSchema('inspection_required', shape, { id:
  'ShipmentInspectionRequiredNextAction' })`. A response carries it
  `.optional()`: absent when the flow ends, never `null`. A `redirect` is a
  path of the app that asked — `//host`, `/\host`, any `\` and any scheme
  (`javascript:`) are refused — or, only when the factory lists them in
  `origins`, an absolute URL whose origin is exactly one of them
  (`RedirectNextActionSchema({ origins: ['https://console.acme.com'] })`);
  `https://console.acme.com.evil.com` never passes for it. Two redirects that
  read differently in one document need two names: the OAuth sign-in's is
  `RedirectNextAction`, so a path-only redirect beside it takes its own `id`. An entry may also
  be a native app's private-use scheme in reverse-domain form
  (`br.com.acme.customer:`, RFC 8252 7.1), matched only when a `/` follows it
  (`br.com.acme.customer:/callback?code=…`; `br.com.acme.customer.evil:` never
  passes). `origins` may be a function, `RedirectNextActionSchema({ origins:
  () => list })`, for origins that are runtime configuration behind a
  contract declared once: it is read and checked on every parse (a bad entry
  throws on that parse; an empty list is a path only), and the JSON Schema
  then publishes the generic rule — a path, an `http(s)` URL or a private-use
  scheme — instead of the exact origins. The OAuth login answers this way
  (`nextActionResponseSchema` of `@turystack/nestjs-oauth/contract`). An
  `external_link` is `https` with its `expires_at`.
- `CodeDispatchSchema(channels)` replaces `{ sent: true }`, with the channels
  the route sends by: the channel, the masked destination (or `null`),
  `expires_at` and `resend_available_at`, from which the client counts
  "Resend in Xs" down; a resend after the code expires is refused as
  `date_out_of_order`.
- `AsyncOperationSchema()` is what a `202` answers instead of an empty body:
  `operation_id`, `status` (`queued` → `running` → `succeeded` | `failed`),
  `progress` or `null`, the `poll` location and `retry_after`; `error` holds
  a catalogue code exactly when the operation failed. `poll` is a path of
  the API, never an absolute URL.
- `WarningsSchema()` carries the caveats of a success as catalogue codes the
  client translates like an error's, each once, with the values its sentence
  reads beside the code.
- `CnpjSchema` validates the alphanumeric form issued from 2026, which a
  digits-only validator rejects outright.
- `PrefixedIdSchema('inv')` refuses a well-formed id of another table as
  `wrong_id_prefix`, so a user id sent where an invoice id belongs fails at
  the edge instead of as a missing row; it publishes the prefix in its
  `pattern`, so a generated client refuses it too.

## Action outcomes

Success and refusal share one shape, so the client reads each the same way
wherever it comes from. Every instant is a `z.date()` — a `Date` in the
server, an ISO string on the wire, as an entity's timestamps are.

```ts
import {
	AsyncOperationSchema,
	ChallengeNextActionSchema,
	CodeDispatchSchema,
	NextActionSchema,
	RedirectNextActionSchema,
	RequiredActionSchema,
	RequiredActionsSchema,
	WarningsSchema,
} from '@turystack/fields'

const organizationSetup = RequiredActionSchema('organization_setup', {
	id: 'OrganizationSetupRequiredAction',
})
const organizationRequiredActions = RequiredActionsSchema([organizationSetup], {
	id: 'OrganizationRequiredActions',
})

const profileResponse = userSchema
	.pick({ user_id: true, name: true })
	.extend({ required_actions: organizationRequiredActions.optional() })
// { user_id, name, required_actions: [{ kind: 'organization_setup' }] } — or no key when nothing is pending

const signInResponse = z.object({
	next_action: NextActionSchema([
		RedirectNextActionSchema({ origins: ['https://console.acme.com'] }),
	]),
})
// { next_action: { type: 'redirect', url: '/organizations/setup' } }

const payResponse = invoiceResponse.extend({
	next_action: NextActionSchema(
		[RedirectNextActionSchema(), ChallengeNextActionSchema()],
		{ id: 'InvoicePaymentNextAction' },
	).optional(),
})
// { …invoice } or { …invoice, next_action: { type: 'challenge', kind: 'three_d_secure', url: '…', expires_at: null } }

const requestCodeResponse = CodeDispatchSchema(['email'])
// EmailCodeDispatch: { channel: 'email', destination: 'a***@acme.com', expires_at: '…', resend_available_at: '…' }

const exportResponse = AsyncOperationSchema() // the 202
// { operation_id: 'op_1', status: 'queued', progress: null, poll: '/v1/console/operations/op_1', retry_after: 2, error: null }

const updateResponse = organizationResponse.extend({ warnings: WarningsSchema() })
// { …, warnings: [{ code: 'billing.card_expires_soon', days: 5 }] }
```

## Ids

A table's id is `<prefix>_<body>`: a 2–4 letter prefix naming the table
(`inv`, `usr`) and 24 base62 characters — 9 of time (milliseconds since the
epoch, fixed width, so ids sort by creation as plain strings) and 15 random
(~89 bits from the platform's cryptographic generator, drawn by rejection
sampling). Ids made in the same millisecond are unique but not ordered among
themselves.

```ts
import { PrefixedIdSchema } from '@turystack/fields'
import { generateId, idTimestamp, isId } from '@turystack/fields/id'

const Invoice = z.object({
	invoice_id: PrefixedIdSchema('inv'),
	organization_id: PrefixedIdSchema('org'),
})

isId('inv_00VdDB0dsU6VR8YL7XH7stf4', 'inv') // true
idTimestamp(generateId('inv'))               // the instant it was made
```

A row's id is made by `@turystack/nestjs-database` on insert; `generateId`
is for fixtures, mocks and tests. `@turystack/fields/id` imports no Zod.

## Units

The math underneath — minor-unit digits per currency, byte sizes, coordinate
ranges — comes from [`@turystack/units`](https://tury.dev/libs/units), a
dependency of this package. Units is pure math; schema fields live here. Write
a limit with its unit named: `FileSchema({ maxSize: megabytes(10) })`, never
`10 * 1024 * 1024`.

## Documentation

Options, API reference and examples:

**https://tury.dev/libs/fields**

## Development

```bash
pnpm install
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

## License

[MIT](https://github.com/turystack/fields/blob/main/LICENSE) © Turystack
