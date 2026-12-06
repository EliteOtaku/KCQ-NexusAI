# 斐波那契锚点视觉

## 问题

斐波那契回撤、扩展与趋势扩展只产出「同 y 的水平档位线 + 档位读数 + 填充带」。图元画完后，用户看不出自己取了哪 2 个或 3 个点：锚点手柄只在选中时出现，轴上 tag 只在选中时贴边显示，图上没有任何锚点标记。

对照 TradingView 的斐波那契工具，一个完整图元还需要四项锚点视觉元素。本文记录这些元素的契约、取舍与最终落点：token、摆放函数、选中态文字契约与 `fib.ts` 的几何实现都在同一个改动里完成。

## 四项视觉元素

| 元素 | 形态 | 作用 |
| --- | --- | --- |
| 锚点连线 | 相邻锚点之间的实线（回撤/扩展 1 段，趋势扩展 2 段） | 表达取点顺序与方向 |
| 0%~100% 竖线 | 每个锚点一条竖直引导线，纵向连接 0% 与 100% 两个档位 | 把锚点与它定义的档位对齐 |
| 短水平虚线 | 每个锚点一条虚线，向左右各延伸 12px，不横贯档位宽度 | 标出锚点所在的水平位置 |
| 锚点坐标文本 | 两行「日期 + 价格」，贴锚点右下 | 不用选中也能读到取点的具体坐标 |

锚点连线沿用图元描边色；竖线、短虚线与坐标文本统一走引导色，避免与档位的彩色语义混在一起。

## 决策

### 1. 引导色收归 token

新增 `DRAWING_GUIDE_COLOR`（中性灰 `#787b86`），与档位调色板、方向色、校验色并列。形状层直接引用 token，业务层与形状定义都不再出现引导色字面量。理由与既有档位色一致：主题、对比度审计和后续调色都经由 `foundation/tokens` 一处生效。

### 2. 虚线只画短引线

命中测试把所有 line primitive 都当作可点目标，命中半径 `LINE_HIT_RADIUS = 6`。若水平虚线横贯整个档位宽度，它会在档位线附近形成一条长距离的热区，抢走相邻图元与档位线本身的点击；同时磁吸候选会从每条线段收集，长虚线会让磁吸目标显著变多。

因此水平虚线只做 ±12px 的短引线：既能标出锚点水平位置，又不产生长距离热区。锚点竖线本身是纵向的，与水平档位线交叉面积小，按原样绘制。

### 3. 坐标文本只在选中态显示

- 常显会让同一张图出现 2~3 组日期与价格文字，与档位读数、轴标签重复，视觉噪音明显。
- 文字本身参与命中。未选中时它不可见，如果仍保留热区，用户在空白处点击会被图元吃掉。

所以坐标文本声明「仅选中态」，未选中时帧投影过滤，命中测试无条件跳过（选中态也不把它当可拖拽的标签目标）。创建预览是例外：正在放置的锚点需要即时读数，与手柄的预览例外同源。

### 4. 文字摆放归 `labelLayout.ts`

锚点坐标文本的落点由 `geometry/impl/labelLayout.ts` 的 `resolveAnchorCoordinateLayout` 统一决定，图元定义不写死偏移。该函数优先把文字放在锚点右下，避开左端上方的档位读数；右侧或下侧空间不足时翻到另一侧，文字仍比绘图区宽时把左边缘压到 0，超出部分由渲染侧裁剪。文字块尺寸由形状层按字号与行数给出，摆放函数不测量字体。

## 与对数坐标、extent 的关系

- **对数坐标**：竖线的两个端点取 `yOf` 投影后的 0% 与 100% 档位价格，而不是屏幕上下边界或价格线性插值。这样竖线端点始终贴合档位线，与 `priceSpaceOf` / `levelPrice` 的口径一致。趋势扩展的 0% 档等于 C 价（`levelPrice` 的 ratio 0），100% 档是 C 起算的摆动终点；摆动两端价格相同时 0% 与 100% 重合，竖线退化为零长度，按 `isDegenerate` 过滤。
- **extent**：四项元素都落在锚点 x 包围盒内，不改变 `anchorExtent` 的结果；也不把档位线改成向右无界，沿用「不向右无限延伸」的既有决策。
- **价格范围**：坐标文本与引导线不进入 `priceRange`，自动价格范围仍只由档位价与锚点价决定。
- **命中与磁吸**：连线与竖线会进入命中候选与磁吸候选；短虚线只增加 ±12px 范围。选中态不重写逐元素颜色，选中反馈仍由手柄与轴标注承担。

## 契约变更

| 契约 | 变更 |
| --- | --- |
| `ShapeText` | 新增 `selectionOnly?: boolean`，声明只在选中态与创建预览中显示 |
| `TextPrimitive` | 同步携带 `selectionOnly`，帧投影据此过滤 |
| `resolveStyledPrimitives` | 未选中且非预览时过滤 `selectionOnly` 文字（与手柄、线段端点同一处） |
| `HitTester` | 命中与标签目标都跳过 `selectionOnly` 文字 |
| `resolveAnchorCoordinateLayout` | 新增锚点坐标文字摆放，返回 `{ point, align, baseline }` |
| `DrawingProjection` | 新增必填 `formatTime(timestamp): string`，与时间轴标签共用显示时区 formatter 与日期/日期加时分规则 |
| `DrawingViewportPort` / `ChartRenderer` | 新增 `getDisplayTimeFormatter()`，命中侧复用渲染器的同一实例，不建第二个 `Intl` |
| `labelLayout.ts` | 新增 `estimateTextBlock` / `textBlockHeight` 与字号、行高常量，形状层与命中侧共用一份文字尺寸 |

## 几何落地

三个斐波那契形状在 `geometry()` 里把锚点视觉追加在档位图元之后，档位线与档位数值不受影响：

| 元素 | 图元 | 数量（两点 / 趋势扩展） | 坐标口径 | 颜色 |
| --- | --- | --- | --- | --- |
| 锚点连线 | `ShapeSegment` 实线 | 1 段 / 2 段 | 相邻锚点的 `xOf(index)`、`yOf(price)` | 继承 `drawing.style.stroke` |
| 0%~100% 竖线 | `ShapeSegment` | 2 条 / 3 条（零长过滤） | `x = xOf(index)`，`y` 从 0% 到 100% 档位价 | 引导色 |
| 短水平虚线 | `ShapeSegment` + `dashed` | 2 条 / 3 条 | 锚点 `x ± FIB_ANCHOR_LEAD_HALF_LENGTH`（12px） | 引导色 |
| 坐标文字 | `ShapeText` + `selectionOnly` | 2 条 / 3 条 | 两行「日期 / 价格」，`resolveAnchorCoordinateLayout` 贴右下 | 引导色 |

坐标文字的时间走 `DrawingProjection.formatTime`（显示时区，日线以下补齐时分），价格走 `formatPriceText`；文字块尺寸由 `estimateTextBlock` 按字号与两行给出。锚点没有可用时间（`anchorTimestamp` 为 NaN）时不产出坐标文字。

图元顺序保持稳定：档位线 → 锚点连线 → 每个锚点的竖线与短虚线，文字区同理（档位读数在前、坐标读数在后）。因此原有的「档位读数在 `texts` 首位」断言不变，只有总数需要重算。

## 验证

- `drawingColors.test.ts`：引导色取值，且不占用档位调色板、缺省描边与校验色。
- `labelLayout.test.ts`：摆放函数的右下默认、贴右翻左、贴下翻上、超宽时左边缘压到 0 与双向翻向。
- `selectionOnlyText.test.ts`：未选中过滤、选中保留、预览保留，以及命中跳过。
- `fibGuides.test.ts`：两点工具 1 段连线 + 2 竖线 + 2 短虚线、趋势扩展 A→B/B→C 两段、摆动为零时竖线过滤、坐标文字走 `formatTime` 且标记 `selectionOnly`、对数轴连线端点等于 `yOf(anchor.price)`。
- `p0Tools.test.ts` / `drawingDefinitions.test.ts`：按新增图元重算线段与 primitive 总数。
- 5175 页面选中态截图：未验证（本票只跑类型检查与单元测试）。
