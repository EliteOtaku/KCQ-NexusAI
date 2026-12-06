/** Fib 锚点视觉：连线、0%~100% 竖线、短水平虚线与选中态坐标文字。 */

import { describe, expect, it, vi } from 'vitest'
import { DRAWING_GUIDE_COLOR } from '@/foundation/tokens/index.js'
import {
  createDrawingComputeContext,
  createLinearProjection,
  createResolvedDrawing,
} from '../../__tests__/helpers/drawingTestKit'
import { FIB_ANCHOR_LEAD_HALF_LENGTH } from '../fib'
import { requireDrawingType } from '../registry'
import type { DrawingProjection, ShapeGeometry, ShapeSegment } from '../../shape/types'
import type { DrawingKind, ResolvedDrawingAnchor } from '../../types'

/** 两个锚点的回撤夹具：索引 2/12、价格 100/40，投影后 x=20/120、y=100/160。 */
const TWO_POINTS: ResolvedDrawingAnchor[] = [
  { id: 'a', type: 'point', index: 2, time: 1_700_000_000_000, price: 100 },
  { id: 'b', type: 'point', index: 12, time: 1_700_000_600_000, price: 40 },
]

/** 趋势扩展夹具：A→B 摆动 + C 基准，投影后 x=0/50/100。 */
const TREND_POINTS: ResolvedDrawingAnchor[] = [
  { id: 'a', type: 'point', index: 0, time: 1_700_000_000_000, price: 100 },
  { id: 'b', type: 'point', index: 5, time: 1_700_000_300_000, price: 110 },
  { id: 'c', type: 'point', index: 10, time: 1_700_000_600_000, price: 105 },
]

/** 通过形状注册表计算几何。 */
function compute(
  kind: DrawingKind,
  anchors: ResolvedDrawingAnchor[],
  projection: DrawingProjection = createLinearProjection(),
): ShapeGeometry {
  const geometry = requireDrawingType(kind).geometry(
    createResolvedDrawing(kind, anchors),
    projection,
  )
  if (!geometry) throw new Error(`missing geometry for ${kind}`)
  return geometry
}

/** 档位线带 labelTarget；锚点视觉都不带，按这个口径与档位线区分。 */
function anchorSegments(geometry: ShapeGeometry): ShapeSegment[] {
  return (geometry.segments ?? []).filter((segment) => segment.labelTarget === undefined)
}

/** 锚点连线：斜向或水平的实线，不含竖直线。 */
function connectors(geometry: ShapeGeometry): ShapeSegment[] {
  return anchorSegments(geometry).filter(
    (segment) => segment.dashed !== true && segment.a.x !== segment.b.x,
  )
}

/** 0%~100% 竖直引导线。 */
function verticalGuides(geometry: ShapeGeometry): ShapeSegment[] {
  return anchorSegments(geometry).filter(
    (segment) => segment.dashed !== true && segment.a.x === segment.b.x,
  )
}

/** 锚点处的短水平虚线。 */
function leadLines(geometry: ShapeGeometry): ShapeSegment[] {
  return anchorSegments(geometry).filter((segment) => segment.dashed === true)
}

describe('Fib 锚点视觉', () => {
  it('二点工具连一段线，并给每个锚点画竖线与 ±12px 短虚线', () => {
    const geometry = compute('fib-retracement', TWO_POINTS)
    // 七条档位线之外，只剩连线、两条竖线与两条短虚线。
    expect(geometry.segments).toHaveLength(7 + 1 + 2 + 2)
    const [connector] = connectors(geometry)
    expect(connector).toMatchObject({ a: { x: 20, y: 100 }, b: { x: 120, y: 160 } })
    // 连线继承图元描边（drawing.style.stroke），不逐段覆盖颜色。
    expect(connector?.style).toBeUndefined()
    const verticals = verticalGuides(geometry)
    expect(verticals.map((segment) => segment.a.x)).toEqual([20, 120])
    // 竖线纵向从 0% 档位价到 100% 档位价：y(100) → y(40)。
    expect(verticals.map((segment) => [segment.a.y, segment.b.y])).toEqual([
      [100, 160],
      [100, 160],
    ])
    const leads = leadLines(geometry)
    expect(leads.map((segment) => [segment.a.x, segment.b.x])).toEqual([
      [20 - FIB_ANCHOR_LEAD_HALF_LENGTH, 20 + FIB_ANCHOR_LEAD_HALF_LENGTH],
      [120 - FIB_ANCHOR_LEAD_HALF_LENGTH, 120 + FIB_ANCHOR_LEAD_HALF_LENGTH],
    ])
    expect(leads.map((segment) => segment.a.y)).toEqual([100, 160])
    expect(leads.every((segment) => segment.style?.stroke === DRAWING_GUIDE_COLOR)).toBe(true)
    expect(verticals.every((segment) => segment.style?.stroke === DRAWING_GUIDE_COLOR)).toBe(true)
  })

  it('趋势扩展连 A→B、B→C 两段，0% 竖线从第三锚点价起算', () => {
    const geometry = compute('fib-extension-trend', TREND_POINTS)
    const segments = connectors(geometry)
    expect(segments.map((segment) => [segment.a, segment.b])).toEqual([
      [{ x: 0, y: 100 }, { x: 50, y: 90 }],
      [{ x: 50, y: 90 }, { x: 100, y: 95 }],
    ])
    const verticals = verticalGuides(geometry)
    expect(verticals.map((segment) => segment.a.x)).toEqual([0, 50, 100])
    // 0% 是 C 价（y=95），100% 是 C + (B - A) = 115（y=85），三个锚点同高。
    expect(verticals.map((segment) => [segment.a.y, segment.b.y])).toEqual([
      [95, 85],
      [95, 85],
      [95, 85],
    ])
    expect(leadLines(geometry)).toHaveLength(3)
  })

  it('摆动两端价格相同时竖线退化为零长度并被过滤', () => {
    const flat: ResolvedDrawingAnchor[] = [
      { id: 'a', type: 'point', index: 0, time: 1_700_000_000_000, price: 100 },
      { id: 'b', type: 'point', index: 5, time: 1_700_000_300_000, price: 100 },
      { id: 'c', type: 'point', index: 10, time: 1_700_000_600_000, price: 50 },
    ]
    const geometry = compute('fib-extension-trend', flat)
    expect(verticalGuides(geometry)).toEqual([])
    // 连线与短虚线不受影响：它们只依赖锚点自身坐标。
    expect(connectors(geometry)).toHaveLength(2)
    expect(leadLines(geometry)).toHaveLength(3)
  })

  it('坐标文字走 projection.formatTime，并只标记为选中态显示', () => {
    const formatTime = vi.fn((timestamp: number) => `time-${timestamp}`)
    const projection: DrawingProjection = { ...createLinearProjection(), formatTime }
    const geometry = compute('fib-retracement', TWO_POINTS, projection)
    const coordinateTexts = (geometry.texts ?? []).filter((text) => text.selectionOnly === true)
    expect(geometry.texts).toHaveLength(7 + 2)
    expect(formatTime).toHaveBeenCalledTimes(2)
    expect(formatTime).toHaveBeenNthCalledWith(1, 1_700_000_000_000)
    expect(formatTime).toHaveBeenNthCalledWith(2, 1_700_000_600_000)
    expect(coordinateTexts.map((text) => text.value)).toEqual([
      ['time-1700000000000', '100.00'].join('\\n'),
      ['time-1700000600000', '40.00'].join('\\n'),
    ])
    // 贴锚点右下 8px：文字块放得下时不翻转，字号取图元缺省。
    expect(coordinateTexts[0]).toMatchObject({
      point: { x: 28, y: 108 },
      align: 'left',
      baseline: 'top',
      style: { textColor: DRAWING_GUIDE_COLOR },
    })
  })

  it('坐标文字按共享估算的宽度翻向，不写死偏移', () => {
    const wide: DrawingProjection = {
      ...createLinearProjection(),
      formatTime: () => 'x'.repeat(120),
    }
    const geometry = compute('fib-retracement', TWO_POINTS, wide)
    const [coordinate] = (geometry.texts ?? []).filter((text) => text.selectionOnly === true)
    // 估算宽度超过锚点右侧空间，按布局函数翻到锚点左侧。
    expect(coordinate?.align).toBe('right')
  })

  it('对数轴上连线端点仍走 yOf(anchor.price)', () => {
    const logSpace = createDrawingComputeContext(
      (anchor) => ({ x: anchor.index * 10, y: anchor.price ?? 0 }),
      'log',
    )
    const anchors: ResolvedDrawingAnchor[] = [
      { id: 'a', type: 'point', index: 0, time: 1_700_000_000_000, price: 127171.75 },
      { id: 'b', type: 'point', index: 5, time: 1_700_000_300_000, price: 60417.05 },
      { id: 'c', type: 'point', index: 10, time: 1_700_000_600_000, price: 87397 },
    ]
    const geometry = compute('fib-extension-trend', anchors, logSpace)
    const segments = connectors(geometry)
    expect(segments.map((segment) => [segment.a.y, segment.b.y])).toEqual([
      [logSpace.yOf(127171.75), logSpace.yOf(60417.05)],
      [logSpace.yOf(60417.05), logSpace.yOf(87397)],
    ])
  })
})
