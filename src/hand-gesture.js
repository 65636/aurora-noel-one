export const idleHand = { x: .5, y: .5, present: false, gesture: 'idle' }

const fingers = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]
const trackingGraceMs = 700

// 进入某手势需要持续的时间；只做最小限度的去抖，保证跟手
const confirmation = { fist: 120, pinch: 32, open: 60, hover: 90 }
// 只在离开捏合/握拳时保留短暂容错，其余切换立即响应
const releaseDelay = { pinch: 60, fist: 60, open: 0, hover: 0 }

// 指尖距离以手掌大小归一化。保持阈值较宽，避免抓取时误松手。
const pinchThresholds = {
  enter: { screenLimit: .24, screenContact: .16, worldLimit: .55 },
  hold: { screenLimit: .34, screenContact: .22, worldLimit: .68 },
}
const minPalm = .045
const minScreenPalm = .035
const clearScreenContact = .13

function smoothGap(previous, next) {
  if (previous === null) return next
  const weight = next < previous ? .85 : .65
  return previous + (next - previous) * weight
}

export function createHandTracker() {
  let current = idleHand
  let lastSeen = -Infinity
  let candidate = 'idle'
  let candidateSince = 0
  let candidateFrames = 0
  let separatedSince = null
  let missingFrames = 0
  let worldGap = null
  let screenGap = null
  let palmSize = null

  return (marks, aspect, now, worldMarks) => {
    if (!marks) {
      candidate = current.gesture
      candidateSince = now
      candidateFrames = 0
      separatedSince = null
      worldGap = null
      screenGap = null
      palmSize = null
      missingFrames++
      if (missingFrames >= 4 && now - lastSeen > trackingGraceMs) current = idleHand
      return current
    }
    lastSeen = now
    missingFrames = 0

    // World landmarks preserve finger separation when a palm turns toward its edge.
    const hasDepth = worldMarks?.length === 21 && worldMarks.every(point =>
      Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z))
    const points = hasDepth ? worldMarks : marks
    const xScale = hasDepth ? 1 : aspect
    const vector = (a, b) => [
      (points[b].x - points[a].x) * xScale,
      points[b].y - points[a].y,
      hasDepth ? points[b].z - points[a].z : 0,
    ]
    const distance = (a, b) => Math.hypot(...vector(a, b))
    const palm = Math.max(.018, distance(0, 9), distance(5, 17) * .96)
    palmSize = palmSize === null ? palm : palmSize + (palm - palmSize) * .5

    const screenDistance = (a, b) => Math.hypot(
      (marks[b].x - marks[a].x) * aspect,
      marks[b].y - marks[a].y,
    )
    const screenPalm = Math.max(screenDistance(0, 9), screenDistance(5, 17) * .96)
    const rawScreenGap = screenDistance(4, 8) / Math.max(screenPalm, .001)
    screenGap = smoothGap(screenGap, rawScreenGap)
    worldGap = hasDepth ? smoothGap(worldGap, distance(4, 8) / palm) : null

    const fullyCurled = fingers.every(([base, joint, tip]) => {
      const inward = vector(base, joint)
      const outward = vector(joint, tip)
      const alignment = inward.reduce((sum, component, i) => sum + component * outward[i], 0)
      return alignment < .42 * Math.hypot(...inward) * Math.hypot(...outward)
        && distance(tip, base) < palmSize * .58
        && distance(tip, 0) < distance(joint, 0) * 1.02
    })
    const fullyOpen = fingers.every(([, joint, tip]) => distance(tip, 0) > distance(joint, 0) * 1.17)
    const thumbToPalm = distance(4, 9)
    const thumbTucked = thumbToPalm < palmSize * .74 && thumbToPalm < distance(3, 9) + palmSize * .06
    const nearEnough = palmSize > minPalm
    const fist = nearEnough && fullyCurled && thumbTucked
    const thresholds = pinchThresholds[current.gesture === 'pinch' ? 'hold' : 'enter']
    // 画面里相隔明显时，不让三维估计或上一帧的平滑值触发捏合。
    const withinScreenLimit = rawScreenGap < thresholds.screenLimit && screenGap < thresholds.screenLimit
    // 指尖在画面中接触时，容许侧向深度估计有误差。
    const depthSupportsPinch = worldGap === null || worldGap < thresholds.worldLimit
      || screenGap < thresholds.screenContact
    const fingertipsClose = withinScreenLimit && depthSupportsPinch
    const canPinch = screenPalm > minScreenPalm && !fist
    // 明显接触可能只被拍到一帧，直接使用这帧的指尖距离。
    const clearPinch = canPinch && rawScreenGap < clearScreenContact
    const pinch = clearPinch || (canPinch && fingertipsClose)

    let next = 'hover'
    if (fist) next = 'fist'
    else if (pinch) next = 'pinch'
    else if (fullyOpen) next = 'open'

    if (next !== candidate) {
      candidate = next
      candidateSince = now
      candidateFrames = 0
    }
    candidateFrames++

    const minFrames = next === 'fist' ? 3 : next === 'pinch' ? 2 : 1
    const candidateReady = candidateFrames >= minFrames && now - candidateSince >= confirmation[next]
    let gesture = current.present ? current.gesture : 'hover'
    if (clearPinch) {
      gesture = 'pinch'
      separatedSince = null
    } else if (next !== gesture && releaseDelay[gesture] > 0) {
      // 松手/张开时先保持一会，同时新姿势本身也要满足确认时长，避免直接跳变
      separatedSince ??= now
      if (candidateReady && now - separatedSince >= releaseDelay[gesture]) gesture = next
    } else {
      separatedSince = null
      if (candidateReady) gesture = next
    }

    const x = Math.min(1, Math.max(0, 1 - marks[8].x))
    const y = Math.min(1, Math.max(0, marks[8].y))
    const smoothing = current.present && current.gesture !== 'fist' ? .38 : 1
    current = {
      x: current.x + (x - current.x) * smoothing,
      y: current.y + (y - current.y) * smoothing,
      present: true,
      gesture,
    }
    return current
  }
}
