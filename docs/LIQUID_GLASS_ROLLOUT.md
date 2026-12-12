# Liquid Glass — rollout toàn site (plan v2)

## 1. Mục tiêu

Theme Studio có **2 chế độ component**:

| Chế độ | Hành vi |
| --- | --- |
| **Component thường** (`standard`) | Giữ nguyên hệ variant hiện tại. Không có material toàn site. |
| **Liquid Glass** (`liquid`) | Áp material lên **toàn bộ component** của site; mỗi nhóm component có clarity, opacity, shape và variant riêng. |

Chuyển mode không reload. Chuyển về `standard` phải trả lại đúng giao diện cũ.

Ghi chú: hiện tại **Top bar → Liquid Glass** là một lựa chọn riêng của header.
Trong mode `standard`, hành vi này được giữ nguyên. Trong mode `liquid`, toàn bộ
component — kể cả header — đi qua cấu hình material mới.

## 2. Vì sao hiện chỉ có nav bar?

- Chỉ header, bottom nav, Dashboard CTA và showcase ở Theme Studio được gắn
  `<Glass>` thủ công.
- Các component còn lại là `.panel`, `.card`, `.btn`, `.input`, `.table-*`,
  modal tự viết… nên không có engine.
- **Panel / Card → Glass** hiện tại chỉ là `blur(16px)` trong
  `client/src/theme/variants.js`, không phải Liquid Glass.

## 3. Data model

Thêm vào `customization`:

```js
material: 'standard' | 'liquid',

glassComponents: {
  button:  { enabled: true, variant: 'tinted',  clarity: 0.92, opacity: 0.55, shape: 'pill',    lens: 'auto' },
  card:    { enabled: true, variant: 'panel',   clarity: 0.82, opacity: 0.70, shape: 'rounded', lens: 'auto' },
  alert:   { enabled: true, variant: 'panel',   clarity: 0.90, opacity: 0.45, shape: 'rounded', lens: 'off'  },
  input:   { enabled: true, variant: 'sunken',  clarity: 0.90, opacity: 0.35, shape: 'soft',    lens: 'off'  },
  tabs:    { enabled: true, variant: 'regular', clarity: 0.92, opacity: 0.30, shape: 'pill',    lens: 'off'  },
  badge:   { enabled: true, variant: 'clear',   clarity: 0.95, opacity: 0.20, shape: 'pill',    lens: 'off'  },
  metric:  { enabled: true, variant: 'panel',   clarity: 0.88, opacity: 0.35, shape: 'rounded', lens: 'auto' },
  table:   { enabled: true, variant: 'panel',   clarity: 0.80, opacity: 0.55, shape: 'rounded', lens: 'off'  },
  sidebar: { enabled: true, variant: 'panel',   clarity: 0.85, opacity: 0.65, shape: 'sharp',   lens: 'auto' },
  header:  { enabled: true, variant: 'regular', clarity: 0.50, opacity: 0.56, shape: 'sharp',   lens: 'auto' },
  chrome:  { enabled: true, variant: 'regular', clarity: 0.85, opacity: 0.55, shape: 'pill',    lens: 'off'  },
  bottomNav: { enabled: true, variant: 'regular', clarity: 0.50, opacity: 0.60, shape: 'sharp', lens: 'auto' },
  sidebar: { enabled: true, variant: 'regular', clarity: 0.06, opacity: 0.98, shape: 'sharp',   lens: 'off'  },
  modal:   { enabled: true, variant: 'panel',   clarity: 0.86, opacity: 0.60, shape: 'rounded', lens: 'auto' },
  menu:    { enabled: true, variant: 'panel',   clarity: 0.90, opacity: 0.55, shape: 'soft',    lens: 'auto' },
  pageHead:{ enabled: true, variant: 'panel',   clarity: 0.90, opacity: 0.30, shape: 'rounded', lens: 'auto' },
}
```

- **clarity** 0..1: độ trong/blur của material. 1 = trong, blur thấp; 0 = đục hơn.
- **opacity** 0..1: độ đậm của tint, tách khỏi clarity. Mặc định lấy global
  Settings; mỗi component có thể override.
- **shape**: `sharp` (0), `soft` (4px), `rounded` (10px), `pill` (999px),
  `circle` (50%, chỉ icon), `auto` (giữ radius hiện tại).
- **variant**: `regular / clear / tinted / panel / sunken`.
- **lens**: `auto | on | off`. `auto` dùng khúc xạ nếu đủ điều kiện; `off` chỉ
  dùng CSS glass (blur + tint + rim).
- Kế thừa global: `clarity/opacity = null` nghĩa là theo Settings; UI có nút
  “Theo chung”.

File: `client/src/theme/presets.js` (defaults + normalize), `variants.js`
(component vars), `hooks/useTheme.jsx`.

## 4. Hai tầng render: CSS glass và lens

Không thể gắn SVG displacement cho hàng trăm component cùng lúc. Chia LOD:

| LOD | Dùng cho | Có gì |
| --- | --- | --- |
| **0 — Flat** | component không thuộc map, hoặc `enabled=false` | style thường |
| **1 — CSS glass** | badge, tab, input, nút nhỏ, mọi surface ngoài lens budget | tint + rim CSS + shape, **không backdrop blur** để tránh khối xám và giảm GPU |
| **2 — Lens** | panel/card/header/modal/menu đủ lớn, trong budget | displacement map + specular thật + tint/rim |

Quy tắc LOD:

- Diện tích < 40×40 hoặc component `micro` → tối đa LOD 1.
- `lens:'off'` → LOD 1. `lens:'on'` → cố gắng LOD 2.
- `auto`: LOD 2 nếu visible + trong budget; ngược lại LOD 1.
- `IntersectionObserver`: chỉ gắn engine khi surface gần viewport; ra khỏi
  viewport hạ xuống LOD 1 để giảm backdrop re-render.
- Budget: tối đa **1 lens lớn** (> 250.000 px²) + **4 lens nhỏ**; vượt → LOD 1.
- Dialog ưu tiên hơn header; mở dialog thì header tự xuống LOD 1.
- Nested glass: surface con trong một `.lg` không gắn lens; dùng `sunken` hoặc
  CSS glass phẳng.

## 5. Áp dụng toàn site

### 5.1 Component runtime

Tạo `client/src/glass/LiquidComponentLayer.jsx`, mount trong `ThemeProvider`
hoặc `Layout`:

- Chỉ hoạt động khi `material === 'liquid'`.
- Quét các selector đã đăng ký, gắn `data-lg-component`, `.lg` (hoặc `.lg-css`),
  `data-lg-variant`, và set `--lg-clarity`, `--lg-opacity`, `--lg-radius`.
- Dùng `MutationObserver` + `requestAnimationFrame` để xử lý node mới; lưu
  handle trong `WeakMap`; cleanup khi node bị xoá hoặc đổi route.
- Bỏ qua mọi element đã có `.lg` do `<Glass>` thủ công.
- Bỏ qua nested (cha đã là `.lg`) trừ khi component đó là `sunken`.

### 5.2 Bảng map component

| Nhóm | Selector | Variant mặc định | LOD |
| --- | --- | --- | --- |
| Button | `.btn` (primary → tinted, secondary → regular, ghost → clear, danger → tinted + danger ink) | theo class | 1 hoặc 2 theo size |
| Panel / Card | `.panel`, `.card` (chỉ top-level, không lồng) | panel | 2 nếu đủ lớn, còn lại 1 |
| Alert | `.alert` | panel | 1 |
| Input | `.input`, `.select`, `.textarea` | sunken | 1 |
| Tabs | `.tab`, `.tabbar` | regular | 1 |
| Badge | `.badge` | clear | 1 |
| Metric | `.metric-strip`, `.metric` | panel | 1 |
| Table | `.table-scroll`, `.table-clinical` | panel | 1 |
| Sidebar | `.app-shell` | panel | 2 |
| Header | `.app-header` | regular | 2 (ưu tiên thấp hơn modal) |
| Page head | `.page-head` | panel | 1 |
| Modal / sheet | qua `ModalShell` | panel | 2, tối đa 1 |
| Menu / popover | menu component | panel | 2, tối đa 1 |
| Toast | `PwaUpdateBanner` | regular | 2 |
| Icon action | nút icon trên ảnh/3D | clear | 1 |

Không map: bảng dữ liệu dài bên trong, form fields lồng panel, chart canvas,
reader text, code, nội dung bài học dài. Nếu nằm trong glass, chúng là “content
plane” phẳng.

### 5.3 Shape

- `GlassSurface`/runtime set inline `border-radius` theo shape (inline thắng
  utility Tailwind).
- Với panel có header, set thêm `--ts-card-radius` hoặc CSS cho `.panel-header`
  theo radius ngoài để không lòi góc.
- Bảng: áp shape lên wrapper `.table-scroll`, không lên từng `td`.
- Sidebar/header: chỉ cho `sharp/soft/rounded`; ẩn `pill/circle`.
- `circle` chỉ cho icon button.

### 5.4 Opacity/clarity tokens

Mở rộng `.lg`:

```css
--lg-opacity: 1;
--lg-density: calc(
  (var(--lg-dense) - (var(--lg-dense) - var(--lg-thin)) * var(--lg-clarity, .95))
  * var(--lg-opacity)
);
```

- `--lg-clarity` set theo component (fallback global root).
- `--lg-opacity` set theo component; variant vẫn cung cấp mặc định.
- `--lg-radius` + `border-radius` inline.

## 6. Theme Studio UI

Trong tab **Component**, thêm segmented control:

```text
Kiểu component: [ Thường ] [ Liquid Glass ]
```

### Mode Thường
Giữ nguyên toàn bộ UI hiện tại (theme, effects, component variants).

### Mode Liquid Glass
Hiển thị:

1. Global: clarity, opacity mặc định, link Settings + Lab.
2. Danh sách component (button, card, input, tabs, badge, metric, table,
   sidebar, header, modal, menu, pageHead). Mỗi hàng:
   - toggle bật/tắt glass;
   - select variant;
   - range **Độ trong**;
   - range **Độ đục**;
   - select **Kiểu dáng**;
   - select lens `Tự động / Bật / Tắt` (advanced).
3. Preview trực tiếp dùng draft; bấm **Áp dụng** mới ghi vào toàn app.
4. Nút “Về mặc định Liquid”.

`Panel / Card` trong mode Thường đổi tên **Frosted** cho blur cũ; option
**Liquid** chỉ xuất hiện trong mode Liquid.

## 7. Hành vi 2 mode

| Tình huống | Standard | Liquid |
| --- | --- | --- |
| Header | theo Top bar hiện tại (kể cả Liquid Glass nếu đã chọn) | cấu hình `glassComponents.header` |
| Bottom nav | như hiện tại | cấu hình `header`/`chrome` |
| Panel/card | variant thường (Sheet/Flat/Glass blur…) | material theo `card` |
| Button | variant Solid/Soft/… | material theo `button` |
| Input/table | style thường | CSS glass theo `input/table` |
| Modal | nền surface | ModalShell + glass `modal` |
| Shape | `--ts-radius` của theme | shape riêng từng component |
| Clarity/opacity | Settings toàn cục (nếu có glass thủ công) | override theo component |

Chuyển mode không làm mất `components` cũ. Quay lại Standard trả đúng cấu hình
đó.

## 8. Các wave triển khai

### Wave 0 — Data model + UI (không đổi site)
- Thêm `material` + `glassComponents` vào presets/normalize.
- Theme Studio segmented control + form điều khiển.
- Token `--lg-opacity`, `--lg-radius`, shape mapping.
- Preview draft.
- Unit test normalize + shape mapping.

### Wave 1 — CSS glass toàn site (chưa cần lens)
- `LiquidComponentLayer` quét selector, gắn `.lg-css`/data, set clarity/opacity/shape.
- CSS glass LOD 1 cho button/panel/input/tabs/badge/metric/table/sidebar/header.
- Chưa gắn displacement; kiểm tra visual, shape, light/dark, nested.
- Toggle Standard ↔ Liquid hoạt động, cleanup sạch.

**Xong khi:** mọi component mapped đổi hình dạng/độ trong/độ đục theo cấu hình,
không có lỗi layout, không đè text.

### Wave 2 — Lens cho macro surfaces
- `LiquidComponentLayer` gắn `attachGlass` cho macro trong viewport.
- Budget + IntersectionObserver + priority dialog.
- Specular/refraction cho header, panel lớn, card, sidebar, modal.
- Micro vẫn LOD 1.
- Đo FPS, hạ budget nếu cần.

### Wave 3 — Chrome & modal
- `ModalShell` + migrate 13 modal/drawer.
- Mobile drawer, PWA banner, menu/popover, floating toolbar Atlas/Reader.
- `DialogProvider` dùng shell.

### Wave 4 — Biên & contrast
- Table/form lồng panel: sunken/content plane.
- Atlas 3D: không refract trên canvas, dùng frost.
- `data-tone` cho surface có text; lightness source cho trang/ảnh.
- Focus ring, keyboard, reduced transparency/motion.

### Wave 5 — Kiểm thử & tài liệu
- Unit: normalize, shape, LOD, budget.
- E2E: toggle 2 mode; modal; route changes; cleanup filter.
- Perf: scroll + mở modal + atlas.
- Cập nhật `LIQUID_GLASS.md`, README, screenshot.

## 9. File dự kiến

| Việc | File |
| --- | --- |
| Data model | `client/src/theme/presets.js`, `hooks/useTheme.jsx` |
| Material CSS | `client/src/glass/glass.css` (`--lg-opacity`, shape, LOD 1) |
| Runtime | `client/src/glass/LiquidComponentLayer.jsx`, `componentMap.js` |
| Budget/LOD | `client/src/glass/budget.js`, `engine.js` |
| UI | `client/src/pages/Studio.jsx`, `pages/studio/*` |
| Modal | `client/src/components/ModalShell.jsx` + 13 modal files |
| Chrome | `Layout.jsx`, `DialogProvider.jsx`, `PwaUpdateBanner.jsx`, `HumanAtlasExplorer.jsx` |
| Tests | `client/src/glass/*.test.js`, `e2e/*.spec.js` |

## 10. Acceptance criteria

- 2 mode chuyển qua lại không reload, Standard giữ nguyên giao diện cũ.
- Liquid áp lên toàn bộ component đã map; mỗi component có clarity/opacity/shape
  riêng và thấy ngay sau khi Áp dụng.
- Không có nested lens; component con trong glass là sunken/phẳng.
- Tối đa 1 lens lớn + 4 lens nhỏ; ngoài viewport là LOD 1.
- Mọi text trên glass đọc được ở light/dark; focus/keyboard không đổi.
- `test:glass`, `lint`, `build`, E2E pass; filter registry về 0 sau khi đóng
  modal/đổi route.
- Perf mục tiêu: median ~16.7 ms, p95 < 20 ms khi scroll ở Liquid mode trên
  trang nhiều panel.

## 11. Quyết định đã chốt

1. Mode mặc định: **Standard**.
2. `opacity` = **độ đậm tint**.
3. Cho phép chỉnh **clarity, opacity, shape, bezel, refraction riêng từng component** (và tắt từng component).
4. **Pill** được phép cho mọi component, kể cả header/sidebar.

## 12. Trạng thái triển khai

Đã có trong code:

- `material: 'standard' | 'liquid'` + `glassComponents` trong
  `client/src/theme/presets.js`; mặc định Standard.
- Theme Studio → Component có segmented **Component thường / Liquid Glass**,
  cấu hình từng nhóm (variant, độ trong, độ đậm tint, shape, lens, bezel,
  refraction, bật/tắt).
- `client/src/glass/runtime.js` + `LiquidComponentLayer.jsx`: áp CSS glass cho
  panel/card, button, input, tabs, badge, metric, table, page head, alert,
  sidebar, header, bottom nav, modal role.
- Lens thật cho surface macro trong budget (4 runtime + các `<Glass>` explicit);
  CSS glass cho phần còn lại; nested glass không dùng backdrop-filter.
- Shape `sharp / soft / rounded / pill / circle` bằng inline radius; panel
  header/table wrapper được xử lý riêng.
- Nền `.lg-ambient` (gradient accent/warn/danger) xuất hiện ở Liquid mode để
  kính có màu/chi tiết phía sau mà khúc xạ.
- Tint mặc định: card/panel rất nhẹ (~0.22), header/bottom nav đủ dày để đọc
  trên giấy trắng (~0.56/0.60), micro ~0.08–0.12; không còn shadow lớn/khối xám
  trên mọi panel.
- Danger button giữ tint đỏ; alert có class riêng.
- Modal chính đã có `role="dialog"` + `aria-modal`, runtime tự gắn material:
  DialogProvider, LessonDrawer, MuscleAtlasModal, FigureViewer, ApplyPlanModal,
  AiPlan/PlanEvaluation/ExercisePicker/ProgramEditor, MealPlan*.
- Modal ưu tiên lens: khi mở dialog, runtime evict lens card thấp điểm để nhường
  slot; đóng dialog, card tự vào pending để gắn lại.
- **Top bar chrome**: nhóm `chrome` map chip breadcrumb, nút icon và chip hồ sơ;
  dùng wash phẳng + rim, không lens/backdrop-filter. Top bar sáng dùng ink sữa
  trắng và sheen dọc; chỉ áp trong Liquid mode nên Standard giữ nguyên.
- Header/controls có focus ring riêng; hover đổi wash, không đổi layout.
- **Drawer mobile** dùng material sidebar với density 100% để chữ phía sau
  không đọc xuyên qua nav; sidebar desktop vẫn 90% để giữ cảm giác kính.
- **Metric** giữ shape `auto` để metric strip vẫn là một dải, không thành 4 tile.
- **Contrast**: Liquid sáng map ink-400/500 → ink-600, Liquid tối map về
  ink-300; badge semantic giữ tint + mực 800/900; placeholder light ink-600,
  dark ink-400. Test 20 theme × light/dark trên ambient xấu nhất, ngưỡng 4.5:1.
- **Migration**: config Liquid cũ trong localStorage (header .96/.14, sidebar
  .94/.1, button .3…) được nâng lên default mới khi normalize; field người dùng
  đã chỉnh vẫn giữ. Metric accent/cards/plate bị bỏ rule màu trong Liquid để
  không còn viền vàng quanh từng ô số.

Đo trên dashboard (1440×1000, Chrome headless, 29 surface, 6 lens):
median **7.1 ms**, p95 **14.1 ms** sau khi bỏ backdrop blur ở LOD CSS.
Modal “Tự tạo giáo án”: lens thật, radius theo config, không lỗi console.

Còn tiếp:

- Mobile drawer đã map qua material sidebar (density 100%); atlas floating
  panels chưa map; menu/popover chưa có role.
- Chưa có IntersectionObserver cho lens ngoài viewport; lens gắn trễ ~0.8s và
  từng surface một để tránh kẹt Chromium lúc commit.
- Contrast source chưa bật cho trang có ảnh/3D; E2E modal/perf tự động chưa chốt.
