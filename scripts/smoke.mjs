// Smoke-tests the built bundle against a small mock of the Valenced runtime.
// This is not a substitute for running on a device; it checks that delete
// confirmations are skipped on every path, other alerts are untouched, and
// cleanup restores everything.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = join(import.meta.dirname, '..')

function patchInstead(parent, key, hook) {
	const original = parent[key]
	if (typeof original !== 'function') throw new Error(`not a function: ${key}`)
	parent[key] = function (...args) {
		return hook.call(this, args, original)
	}
	return () => {
		parent[key] = original
	}
}

const opened = []
const dismissed = []
const AlertActionCreators = {
	openAlert(key, element) {
		opened.push({ key, element })
	},
	dismissAlert(key) {
		dismissed.push(key)
	},
}

const nativeShown = []
const Alert = {
	alert(title) {
		nativeShown.push(title)
	},
}

const AlertModal = function AlertModal() {}
const jsxHooks = new Map()
const jsx = (type, props, key) => ({ type, props, key })

let intlCallback
let legacyCount = 0
// Discord's legacy alert module: builds an AlertModal and opens it as legacy-alert-<n>
const legacyAlerts = {
	show(options) {
		AlertActionCreators.openAlert(`legacy-alert-${legacyCount++}`, {
			type: AlertModal,
			props: { title: options.title, content: options.body, actions: {} },
		})
	},
	openLazy() {},
	close() {},
}
const originalLegacyShow = legacyAlerts.show

globalThis.valenced = {
	discord: {
		actions: { AlertActionCreators },
		design: { Design: { AlertModal } },
	},
	modules: {
		finders: {
			getModules(filter, callback) {
				if (filter.keys.includes('intl')) intlCallback = callback
				if (filter.keys.includes('openLazy')) callback(legacyAlerts)
				return () => {
					if (filter.keys.includes('intl')) intlCallback = undefined
				}
			},
			filters: { withProps: (...keys) => ({ keys }) },
		},
	},
	patcher: { instead: patchInstead },
	react: {
		jsxRuntime: {
			insteadJSX(type, hook) {
				jsxHooks.set(type, hook)
				return () => jsxHooks.delete(type)
			},
		},
		ReactNative: { Alert },
	},
	utils: { proxy: { unproxify: value => value } },
}

let startConfig
globalThis.plugin = config => {
	startConfig = config
	return config
}

await import(
	pathToFileURL(join(root, 'plugins/quick-delete/build/js/index.js')).href
)
assert.ok(startConfig?.start, 'plugin() was not called with a start function')

const cleanups = []
const logs = []
const logger = {
	log: m => logs.push(m),
	warn: m => logs.push(`WARN ${m}`),
	error: (m, e) => logs.push(`ERROR ${m} ${e}`),
}
startConfig.start({ cleanup: (...fns) => cleanups.push(...fns), logger })

const el = (type, props) => ({ type, props })
const deleteAlert = onPress =>
	el(AlertModal, {
		title: 'Delete Message',
		content: 'Are you sure you want to delete this message?',
		actions: [
			el('Button', { text: 'Delete', variant: 'destructive', onPress }),
			el('Button', { text: 'Cancel', variant: 'secondary', onPress() {} }),
		],
	})

// 1. A delete confirmation passed straight to openAlert is confirmed, never shown
let deletes = 0
AlertActionCreators.openAlert(
	'delete-message',
	deleteAlert(() => deletes++),
)
assert.equal(deletes, 1)
assert.equal(opened.length, 0)

// 1b. A legacy alert (callbacks, no action buttons) is confirmed via onConfirm
let legacyDeletes = 0
const LegacyAlert = () => null
AlertActionCreators.openAlert(
	'legacy-alert-0',
	el(LegacyAlert, {
		title: 'Delete Message',
		body: 'Are you sure you want to delete this message?',
		confirmText: 'Delete',
		cancelText: 'Cancel',
		onConfirm: () => legacyDeletes++,
		onCancel() {},
	}),
)
assert.equal(legacyDeletes, 1)
assert.equal(opened.length, 0)

// 2. Other alerts are shown unchanged
AlertActionCreators.openAlert(
	'leave-server',
	el(AlertModal, {
		title: 'Leave Server',
		actions: el('Button', {
			text: 'Leave',
			variant: 'destructive',
			onPress() {},
		}),
	}),
)
assert.equal(opened.length, 1)
assert.equal(opened[0].key, 'leave-server')

// 3. A wrapper component opens normally; its AlertModal is confirmed once and dismissed
const Wrapper = () => null
AlertActionCreators.openAlert('wrapped-delete', el(Wrapper, {}))
assert.equal(opened.length, 2)
const hook = jsxHooks.get(AlertModal)
assert.ok(hook, 'AlertModal JSX hook missing')
let wrappedDeletes = 0
const props = deleteAlert(() => wrappedDeletes++).props
assert.equal(hook([AlertModal, props, undefined], jsx), null)
assert.equal(hook([AlertModal, props, undefined], jsx), null) // re-render
await new Promise(resolve => setTimeout(resolve, 10))
assert.equal(wrappedDeletes, 1)
assert.deepEqual(dismissed, ['wrapped-delete'])

// Non-delete AlertModals render normally
const other = hook([AlertModal, { title: 'Block User' }, 'k'], jsx)
assert.equal(other?.props.title, 'Block User')

// 4. React Native's Alert.alert
let nativeDeletes = 0
Alert.alert('Delete Message', 'Sure?', [
	{ text: 'Cancel', style: 'cancel' },
	{ text: 'Delete', style: 'destructive', onPress: () => nativeDeletes++ },
])
assert.equal(nativeDeletes, 1)
assert.equal(nativeShown.length, 0)
Alert.alert('Something else', 'Hi', [{ text: 'OK', onPress() {} }])
assert.deepEqual(nativeShown, ['Something else'])

// 5. Translated titles come from Discord's intl strings
assert.ok(intlCallback, 'intl module lookup was not registered')
intlCallback({
	intl: { string: message => message },
	t: { xwMqD7: 'Nachricht löschen' },
	getAvailableLocales: () => [],
})
let germanDeletes = 0
AlertActionCreators.openAlert(
	'delete-message',
	el(AlertModal, {
		title: 'Nachricht löschen',
		actions: el('Button', {
			text: 'Löschen',
			variant: 'destructive',
			onPress: () => germanDeletes++,
		}),
	}),
)
assert.equal(germanDeletes, 1)

// 5b. The legacy alert module is caught before it builds the popup
let legacyModuleDeletes = 0
const openedBefore = opened.length
legacyAlerts.show({
	title: 'Delete Message',
	body: 'Are you sure you want to delete this message?',
	confirmText: 'Delete',
	cancelText: 'Cancel',
	onConfirm: () => legacyModuleDeletes++,
})
assert.equal(legacyModuleDeletes, 1)
assert.equal(opened.length, openedBefore)
legacyAlerts.show({ title: 'Leave Server', onConfirm() {} })
assert.equal(opened.length, openedBefore + 1)
assert.equal(opened.at(-1).key, 'legacy-alert-0')

// 5c. Actions given as a component taking onConfirm, as seen on device
let nestedDeletes = 0
const LegacyActions = () => null
AlertActionCreators.openAlert(
	'legacy-alert-9',
	el(AlertModal, {
		title: 'Delete Message',
		content: 'Are you sure you want to delete this message?',
		extraContent: el('View', {}),
		actions: el(LegacyActions, {
			confirmText: 'Delete',
			cancelText: 'Cancel',
			onConfirm: () => nestedDeletes++,
			onCancel() {},
		}),
	}),
)
assert.equal(nestedDeletes, 1)
assert.equal(opened.length, openedBefore + 1)

// 6. Cleanup restores everything
assert.ok(logs.includes('Quick Delete: hooked the legacy alert module.'))
for (const fn of cleanups) fn()
assert.equal(jsxHooks.size, 0)
assert.equal(legacyAlerts.show, originalLegacyShow)
AlertActionCreators.openAlert(
	'delete-message',
	deleteAlert(() => deletes++),
)
assert.equal(deletes, 1)
assert.equal(opened.at(-1).key, 'delete-message')

assert.ok(!logs.some(l => l.startsWith('ERROR')), logs.join('\n'))
console.log('Quick Delete mock runtime: OK')
