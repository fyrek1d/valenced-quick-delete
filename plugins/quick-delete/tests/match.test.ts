import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
	describeProps,
	FallbackConfirmTexts,
	FallbackDeleteTitles,
	findConfirmAction,
	findLegacyConfirm,
	findNativeConfirmButton,
	isDeleteTitle,
	textOf,
} from '../js/lib/match'

const el = (props: Record<string, unknown>) => ({ type: 'X', props })

test('flattens nested element text', () => {
	assert.equal(
		textOf(el({ children: ['Delete ', el({ children: 'Message' })] })),
		'Delete Message',
	)
})

test('matches the delete title regardless of case and spacing', () => {
	assert.ok(isDeleteTitle('  delete   MESSAGE ', FallbackDeleteTitles))
	assert.ok(
		isDeleteTitle(el({ children: 'Delete Message' }), FallbackDeleteTitles),
	)
	assert.ok(isDeleteTitle('Nachricht löschen', ['Nachricht löschen']))
})

test('does not match other alerts', () => {
	assert.equal(isDeleteTitle('Delete Channel', FallbackDeleteTitles), false)
	assert.equal(isDeleteTitle('Delete Message?', FallbackDeleteTitles), false)
	assert.equal(isDeleteTitle(undefined, FallbackDeleteTitles), false)
	assert.equal(isDeleteTitle('', FallbackDeleteTitles), false)
})

test('picks the destructive action button', () => {
	const del = () => 'deleted'
	const cancel = () => 'cancelled'
	const actions = el({
		children: [
			el({ text: 'Delete', variant: 'destructive', onPress: del }),
			el({ text: 'Cancel', variant: 'secondary', onPress: cancel }),
		],
	})
	assert.equal(findConfirmAction(actions, FallbackConfirmTexts), del)
})

test('falls back to the button labelled Delete', () => {
	const del = () => 'deleted'
	const actions = [
		el({ text: 'Cancel', onPress: () => 'cancelled' }),
		el({ children: 'Delete', onPress: del }),
	]
	assert.equal(findConfirmAction(actions, FallbackConfirmTexts), del)
})

test('gives up when the confirm button is ambiguous or missing', () => {
	const two = [
		el({ variant: 'destructive', text: 'Delete', onPress: () => 1 }),
		el({ variant: 'destructive', text: 'Delete', onPress: () => 2 }),
	]
	assert.equal(findConfirmAction(two, FallbackConfirmTexts), undefined)
	assert.equal(
		findConfirmAction(
			el({ text: 'Cancel', onPress: () => 0 }),
			FallbackConfirmTexts,
		),
		undefined,
	)
	assert.equal(findConfirmAction(undefined, FallbackConfirmTexts), undefined)
})

test('finds the destructive React Native alert button', () => {
	const del = () => 'deleted'
	assert.equal(
		findNativeConfirmButton(
			[
				{ text: 'Cancel', style: 'cancel', onPress: () => 0 },
				{ text: 'Delete', style: 'destructive', onPress: del },
			],
			FallbackConfirmTexts,
		),
		del,
	)
	assert.equal(
		findNativeConfirmButton(undefined, FallbackConfirmTexts),
		undefined,
	)
})

test('finds the onConfirm callback of a legacy alert', () => {
	const confirm = () => 'deleted'
	assert.equal(
		findLegacyConfirm({
			title: 'Delete Message',
			confirmText: 'Delete',
			onConfirm: confirm,
			onCancel: () => 0,
		}),
		confirm,
	)
	assert.equal(
		findLegacyConfirm({ onConfirmPress: confirm, onConfirmSecondary: () => 0 }),
		confirm,
	)
	assert.equal(findLegacyConfirm({ onCancel: () => 0 }), undefined)
	assert.equal(findLegacyConfirm(undefined), undefined)
})

test('describes prop names and types without values', () => {
	assert.equal(
		describeProps({ title: 'Delete Message', onConfirm: () => 0 }),
		'onConfirm:function, title:string',
	)
})
