/**
 * Plays the walkthrough inside a DevicePicture: it opens the layers of each phase,
 * moves the camera to the button and shows the finger tap.
 *
 * Button places are read from the drawing once, with motion off, so the ring is
 * always on the button and never on a guess.
 *
 * @typedef {{ x: number, y: number, width: number, height: number }} Box
 * @typedef {Box & { radius: number, box: Box | null }} Target
 */

const TAP_AFTER_MS = 900
const TAP_MS = 230
const NEXT_PHASE_AFTER_MS = 1400
const CLOSING_PICTURE_MS = 2800

/**
 * @param {HTMLElement} stage Element with the drawn device as its only child.
 * @param {import('$lib/data/devices.js').Device} device
 * @param {{ still: boolean, onStep: (step: number) => void, onPlaying: (playing: boolean) => void }} options `still` shows pictures without motion.
 */
export function createPicturePlayer(stage, device, { still, onStep, onPlaying }) {
	const body = /** @type {HTMLElement} */ (stage.firstElementChild)
	const screen = /** @type {HTMLElement} */ (body.querySelector('[data-screen]'))
	const layers = /** @type {HTMLElement[]} */ ([...screen.querySelectorAll('[data-layer]')])
	const { phases } = device

	/** @type {Target[]} Empty while the stage has no size, for example in a very short frame. */
	let targets = []
	/** @type {ReturnType<typeof setTimeout>[]} */
	let timers = []
	let index = 0
	let playing = !still
	let intersecting = false
	let visible = false
	// Every show() gets a new turn, so a finished animation of an older one is ignored.
	let turn = 0

	/**
	 * @param {() => void} callback
	 * @param {number} ms
	 */
	const later = (callback, ms) => timers.push(setTimeout(callback, ms))

	function cancel() {
		timers.forEach(clearTimeout)
		timers = []
		turn += 1
		screen.classList.remove('pointing', 'pressing')
	}

	/** @param {number} i */
	function openLayers(i) {
		const open = phases[i].layers.split(' ')
		for (const layer of layers) {
			layer.classList.toggle('on', open.includes(layer.dataset.layer ?? ''))
			layer.classList.toggle('tall', open.includes('tall'))
			layer.classList.toggle('end', open.includes('end'))
		}
	}

	function measure() {
		if (!stage.clientWidth || !stage.clientHeight) return
		screen.classList.add('measuring')

		const scroller = /** @type {HTMLElement | null} */ (screen.querySelector('[data-scroll]'))
		const menu = scroller?.parentElement
		if (scroller && menu) {
			menu.style.setProperty('--scroll', `${Math.min(0, menu.clientHeight - scroller.offsetHeight - 12)}px`)
		}

		targets = phases.map((phase, i) => {
			openLayers(i)
			const origin = screen.getBoundingClientRect()
			const scale = origin.width / device.width
			/** @param {Element} element */
			const boxOf = (element) => {
				const rect = element.getBoundingClientRect()
				return {
					x: (rect.left - origin.left) / scale,
					y: (rect.top - origin.top) / scale,
					width: rect.width / scale,
					height: rect.height / scale
				}
			}
			const target = /** @type {HTMLElement} */ (screen.querySelector(`[data-target="${phase.target}"]`))
			const box = target.closest('[data-box]')
			return {
				...boxOf(target),
				radius: parseFloat(getComputedStyle(target).borderTopLeftRadius) || 14,
				box: box && boxOf(box)
			}
		})

		openLayers(index)
		void screen.offsetWidth
		screen.classList.remove('measuring')
	}

	/** Show the screen near its real size, moved to where the finger goes. */
	function moveCamera() {
		const target = targets[index]
		if (!target) return
		const { minVisibleWidth, anchor = 0.5 } = device
		const stageWidth = stage.clientWidth
		const stageHeight = stage.clientHeight
		const bodyWidth = body.offsetWidth
		const bodyHeight = body.offsetHeight

		let scale = Math.min(1, stageWidth / bodyWidth)
		if (minVisibleWidth) scale = Math.min(1, Math.max(scale, stageWidth / (minVisibleWidth + 20)))
		else if (stageHeight / bodyHeight > 0.62) scale = Math.min(scale, stageHeight / bodyHeight)

		const bezelX = (bodyWidth - device.width) / 2
		const bezelY = (bodyHeight - device.height) / 2
		const centerX = target.x + target.width / 2 + bezelX
		const centerY = target.y + target.height / 2 + bezelY
		const width = bodyWidth * scale
		const height = bodyHeight * scale

		let y = (stageHeight - height) / 2
		if (height > stageHeight) {
			y = Math.min(0, Math.max(stageHeight - height, stageHeight / 2 - centerY * scale))
			if (!minVisibleWidth) {
				// A phone shows its own top or bottom edge when the button still has room there.
				const room = Math.min(76, stageHeight * 0.3)
				const upperPart = centerY < bodyHeight * 0.3
				if (upperPart && centerY * scale <= stageHeight - room) y = 0
				if (!upperPart && stageHeight - height + centerY * scale >= room) y = stageHeight - height
			}
		}

		let x = (stageWidth - width) / 2
		if (width > stageWidth + 1) {
			const isClosing = phases[index].target === 'app'
			const wanted = target.box
				? stageWidth / 2 - (target.box.x + target.box.width / 2 + bezelX) * scale
				: stageWidth * (isClosing ? 0.5 : anchor) - centerX * scale
			x = Math.min(0, Math.max(stageWidth - width, wanted))
		}

		body.style.transform = `translate(${x}px, ${y}px) scale(${scale})`

		// Keep the Pause/Play button anchored near the visible device frame on tablet & desktop.
		const visRight = Math.min(stageWidth, x + width)
		const visBottom = Math.min(stageHeight, y + height)
		const playRight = Math.max(8, Math.round(stageWidth - visRight + 10))
		const playBottom = Math.max(8, Math.round(stageHeight - visBottom + 10))
		const host = stage.parentElement
		if (host) {
			host.style.setProperty('--play-right', `${playRight}px`)
			host.style.setProperty('--play-bottom', `${playBottom}px`)
		}

		const fadeTop = y < -2 ? 26 : 0
		const fadeBottom = y + height > stageHeight + 2 ? 26 : 0
		const mask = `linear-gradient(${fadeTop ? 'transparent' : '#000'} 0, #000 ${fadeTop}px, #000 calc(100% - ${fadeBottom}px), ${fadeBottom ? 'transparent' : '#000'} 100%)`
		stage.style.webkitMaskImage = mask
		stage.style.maskImage = mask
	}

	function pointAtTarget() {
		const target = targets[index]
		if (!target) return
		const isClosing = phases[index].target === 'app'
		const gap = isClosing ? 6 : 3
		const { x, y, width, height, radius } = target
		for (const [name, value] of [
			['--target-x', x - gap],
			['--target-y', y - gap],
			['--target-width', width + 2 * gap],
			['--target-height', height + 2 * gap],
			['--target-radius', Math.min(radius, height / 2) + gap],
			['--finger-x', x + width * (width > 120 ? 0.66 : 0.88)],
			['--finger-y', y + height * 1.04]
		]) {
			screen.style.setProperty(String(name), `${value}px`)
		}
		screen.classList.toggle('closing', isClosing)
		screen.classList.add('pointing')
	}

	/** @param {number} i */
	function show(i) {
		cancel()
		index = i
		stage.dataset.phase = String(i)
		openLayers(i)
		onStep(phases[i].step)
		moveCamera()
		if (still) {
			pointAtTarget()
			return
		}

		const current = turn
		const isClosing = phases[i].target === 'app'
		later(async () => {
			// Wait for the real end of the moves: on a slow phone they take longer.
			await Promise.allSettled(
				screen
					.getAnimations({ subtree: true })
					.filter((animation) => 'transitionProperty' in animation)
					.map((animation) => animation.finished)
			)
			if (current !== turn) return
			pointAtTarget()
			if (!isClosing) {
				later(() => screen.classList.add('pressing'), TAP_AFTER_MS)
				later(() => screen.classList.remove('pressing'), TAP_AFTER_MS + TAP_MS)
			}
			if (playing && visible) {
				later(() => show((i + 1) % phases.length), isClosing ? CLOSING_PICTURE_MS : NEXT_PHASE_AFTER_MS)
			}
		}, 60)
	}

	/** @param {boolean} value */
	function setPlaying(value) {
		playing = value && !still
		onPlaying(playing)
	}

	function updateVisibility() {
		const next = intersecting && !document.hidden
		if (next === visible) return
		visible = next
		if (still) return
		if (visible) show(index)
		else cancel()
	}

	const intersection = new IntersectionObserver((entries) => {
		intersecting = entries[entries.length - 1].isIntersecting
		updateVisibility()
	})

	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let resizeTimer
	const resize = new ResizeObserver(() => {
		clearTimeout(resizeTimer)
		resizeTimer = setTimeout(() => {
			if (targets.length) {
				moveCamera()
				return
			}
			measure()
			if (targets.length) show(index)
		}, 60)
	})

	measure()
	setPlaying(true)
	// The first picture is simply there. Only later moves glide.
	body.style.transition = 'none'
	show(0)
	void body.offsetWidth
	body.style.transition = ''
	intersection.observe(stage)
	resize.observe(stage)
	document.addEventListener('visibilitychange', updateVisibility)

	return {
		/** @param {number} step */
		goToStep(step) {
			setPlaying(false)
			show(phases.findIndex((phase) => phase.step === step))
		},
		togglePlaying() {
			setPlaying(!playing)
			show(playing ? (index + 1) % phases.length : index)
		},
		destroy() {
			cancel()
			clearTimeout(resizeTimer)
			intersection.disconnect()
			resize.disconnect()
			document.removeEventListener('visibilitychange', updateVisibility)
		}
	}
}
