/**
 * Pure helpers that recognise Discord's "Delete Message" confirmation and pull out
 * the handler of its confirm button. Nothing here touches Discord, so it is unit-tested.
 */

/** English fallbacks, used when Discord's translations can't be read. */
export const FallbackDeleteTitles = ['Delete Message']
export const FallbackConfirmTexts = ['Delete']

const MAX_DEPTH = 24

type Handler = (...args: unknown[]) => unknown

interface ElementLike {
	props?: Record<string, unknown> | null
}

function isElementLike(node: unknown): node is ElementLike {
	return (
		typeof node === 'object' &&
		node !== null &&
		'props' in node &&
		typeof (node as ElementLike).props === 'object'
	)
}

export function normalize(text: string): string {
	return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Flattens strings, numbers, arrays and element children into plain text. */
export function textOf(node: unknown, depth = 0): string {
	if (depth > MAX_DEPTH || node == null || typeof node === 'boolean') return ''
	if (typeof node === 'string' || typeof node === 'number') return String(node)
	if (Array.isArray(node))
		return node.map(child => textOf(child, depth + 1)).join('')
	if (isElementLike(node)) return textOf(node.props?.children, depth + 1)
	return ''
}

/** Whether `title` reads exactly like one of `titles` (case and spacing ignored). */
export function isDeleteTitle(
	title: unknown,
	titles: Iterable<string>,
): boolean {
	const text = normalize(textOf(title))
	if (!text) return false
	for (const candidate of titles) if (normalize(candidate) === text) return true
	return false
}

interface Candidate {
	onPress: Handler
	variant?: unknown
	text: string
}

function collectPressables(node: unknown, out: Candidate[], depth = 0) {
	if (depth > MAX_DEPTH || node == null || typeof node !== 'object') return
	if (Array.isArray(node)) {
		for (const child of node) collectPressables(child, out, depth + 1)
		return
	}
	if (!isElementLike(node) || !node.props) return

	const { onPress, variant, text, children } = node.props
	if (typeof onPress === 'function')
		out.push({
			onPress: onPress as Handler,
			variant,
			text: normalize(typeof text === 'string' ? text : textOf(children)),
		})

	collectPressables(children, out, depth + 1)
}

/**
 * Finds the confirm handler among an alert's action buttons: the destructive button,
 * or else the one labelled like `confirmTexts`. Returns `undefined` when unsure.
 */
export function findConfirmAction(
	actions: unknown,
	confirmTexts: Iterable<string>,
): Handler | undefined {
	const candidates: Candidate[] = []
	collectPressables(actions, candidates)

	const destructive = candidates.filter(c => c.variant === 'destructive')
	if (destructive.length === 1) return destructive[0]!.onPress

	const texts = new Set([...confirmTexts].map(normalize))
	const labelled = candidates.filter(c => texts.has(c.text))
	if (labelled.length === 1) return labelled[0]!.onPress

	return undefined
}

/**
 * Finds the confirm callback of a legacy alert, which takes callbacks such as
 * `onConfirm` instead of action buttons. Secondary confirms are never picked.
 */
export function findLegacyConfirm(
	props: Record<string, unknown> | null | undefined,
): Handler | undefined {
	if (!props) return undefined
	if (typeof props.onConfirm === 'function') return props.onConfirm as Handler

	const confirms = Object.keys(props).filter(
		key =>
			/^onConfirm/.test(key) &&
			!/secondary/i.test(key) &&
			typeof props[key] === 'function',
	)
	return confirms.length === 1 ? (props[confirms[0]!] as Handler) : undefined
}

/** Prop names (never values) of an alert, for diagnosing a missed confirmation. */
export function describeProps(
	props: Record<string, unknown> | null | undefined,
) {
	if (!props) return '(none)'
	return Object.keys(props)
		.sort()
		.map(key => `${key}:${typeof props[key]}`)
		.join(', ')
}

/** A button as passed to React Native's `Alert.alert`. */
export interface NativeAlertButton {
	text?: string
	style?: 'default' | 'cancel' | 'destructive'
	onPress?: Handler
}

/** Same as {@link findConfirmAction}, for React Native `Alert.alert` buttons. */
export function findNativeConfirmButton(
	buttons: unknown,
	confirmTexts: Iterable<string>,
): Handler | undefined {
	if (!Array.isArray(buttons)) return undefined
	const pressable = (buttons as NativeAlertButton[]).filter(
		b => b && typeof b.onPress === 'function',
	)

	const destructive = pressable.filter(b => b.style === 'destructive')
	if (destructive.length === 1) return destructive[0]!.onPress

	const texts = new Set([...confirmTexts].map(normalize))
	const labelled = pressable.filter(b => texts.has(normalize(b.text ?? '')))
	if (labelled.length === 1) return labelled[0]!.onPress

	return undefined
}
