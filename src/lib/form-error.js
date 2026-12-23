import { tick } from 'svelte'

/**
 * Scroll a form error alert into view and move focus back to its input without undoing the scroll.
 * Pass getters so elements mounted during `tick()` are read after the DOM updates.
 * @param {() => HTMLElement | null} getErrorEl
 * @param {() => HTMLElement | null} getInputEl
 */
export async function revealFormError(getErrorEl, getInputEl) {
	await tick()
	getErrorEl()?.scrollIntoView({ block: 'nearest' })
	getInputEl()?.focus({ preventScroll: true })
}
