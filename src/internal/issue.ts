/**
 * Every issue this package can raise. Messages are intentionally empty: the
 * code is the contract, so applications map it to a localized message instead
 * of matching on Zod's English strings.
 */
export type FieldIssueCode =
	| 'age_too_high'
	| 'age_too_low'
	| 'at_least_one_required'
	| 'confusable_characters'
	| 'date_in_future'
	| 'date_in_past'
	| 'date_out_of_order'
	| 'disposable_email'
	| 'domain_not_allowed'
	| 'duplicate_item'
	| 'email_alias_not_allowed'
	| 'empty_list'
	| 'empty_object'
	| 'file_extension_mismatch'
	| 'file_too_large'
	| 'file_type_not_allowed'
	| 'full_name_required'
	| 'image_dimensions_not_allowed'
	| 'invalid_cep'
	| 'invalid_cnpj'
	| 'invalid_cns'
	| 'invalid_cpf'
	| 'invalid_date'
	| 'invalid_document'
	| 'invalid_email'
	| 'invalid_file_name'
	| 'invalid_id'
	| 'invalid_image'
	| 'invalid_money'
	| 'invalid_person_name'
	| 'invalid_phone'
	| 'invalid_pis'
	| 'invalid_plate'
	| 'invalid_renavam'
	| 'invalid_slug'
	| 'invalid_time'
	| 'invalid_url'
	| 'invalid_username'
	| 'invalid_value'
	| 'invalid_voter_id'
	| 'invisible_characters'
	| 'line_break_not_allowed'
	| 'missing_timezone'
	| 'must_accept'
	| 'mutually_exclusive'
	| 'not_a_multiple_of'
	| 'not_a_number'
	| 'not_an_integer'
	| 'out_of_range'
	| 'password_contains_context'
	| 'password_has_whitespace'
	| 'password_mismatch'
	| 'password_sequential'
	| 'password_too_long'
	| 'password_too_weak'
	| 'precision_exceeded'
	| 'required'
	| 'required_if_missing'
	| 'reserved_value'
	| 'sum_mismatch'
	| 'too_long'
	| 'too_many_decimals'
	| 'too_many_lines'
	| 'too_short'
	| 'unsafe_integer'
	| 'url_host_not_allowed'
	| 'url_protocol_not_allowed'
	| 'wrong_id_prefix'

/** Extra data attached to an issue, consumed by the message resolver. */
export type FieldIssueParameters = Record<string, unknown>

/**
 * Builds a custom Zod issue carrying a stable `params.code`.
 * Works both with `context.addIssue(...)` and `context.issues.push(...)`.
 *
 * @example
 * context.addIssue(issue('required', value))
 * context.issues.push(issue('too_long', value, { max: 255 }))
 */
export const issue = (
	code: FieldIssueCode,
	input: unknown,
	parameters?: FieldIssueParameters,
) =>
	({
		code: 'custom',
		input,
		message: '',
		params: {
			code,
			...parameters,
		},
	}) as const

/**
 * Builds the params object for `.refine()` / `.check()` so a failed check
 * reports a stable code instead of Zod's default message.
 *
 * @example
 * z.string().refine((v) => v.length > 0, check('required'))
 */
export const check = (
	code: FieldIssueCode,
	parameters?: FieldIssueParameters,
) => ({
	error: '',
	params: {
		code,
		...parameters,
	},
})

/**
 * Maps Zod's native issue codes onto this package's taxonomy. Zod only carries
 * `params` on `custom` issues, so built-in checks (`.min()`, `.max()`, type
 * mismatches) are translated here instead of being trusted to report a code.
 */
const NATIVE_CODES: Record<string, FieldIssueCode> = {
	invalid_format: 'invalid_document',
	invalid_type: 'required',
	not_multiple_of: 'not_a_multiple_of',
	too_big: 'too_long',
	too_small: 'too_short',
}

/** Shape shared by every Zod issue, narrowed to what the resolver reads. */
type ResolvableIssue = {
	code?: string
	input?: unknown
	origin?: string
	params?: unknown
	received?: unknown
}

/**
 * Resolves the stable code of a Zod issue. Prefers `params.code` written by
 * this package, then falls back to Zod's native code so `.min()`, `.max()` and
 * type mismatches still land in the taxonomy.
 *
 * A missing or nullish value always resolves to `required`, never to
 * `invalid_type` - the distinction is meaningless to whoever fills the form.
 *
 * @example
 * issueCode({ code: 'custom', params: { code: 'invalid_cpf' } }) // 'invalid_cpf'
 * issueCode({ code: 'invalid_type', input: undefined })         // 'required'
 * issueCode({ code: 'too_big', origin: 'number' })              // 'out_of_range'
 */
export const issueCode = (candidate: ResolvableIssue): FieldIssueCode => {
	const params = candidate.params

	if (typeof params === 'object' && params !== null) {
		const code = (
			params as {
				code?: unknown
			}
		).code

		if (typeof code === 'string') {
			return code as FieldIssueCode
		}
	}

	const native = candidate.code ?? ''

	if (native === 'invalid_type' || native === 'invalid_value') {
		return candidate.input === undefined || candidate.input === null
			? 'required'
			: 'invalid_value'
	}

	if (
		(native === 'too_big' || native === 'too_small') &&
		candidate.origin !== 'string'
	) {
		return 'out_of_range'
	}

	return NATIVE_CODES[native] ?? 'invalid_value'
}
