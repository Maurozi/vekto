# Project Plan: Brand-Consistent SVG Maker App (Nano Banana 3)

## 1. Goal & Vision

A web application that enables users (designers, marketers, and developers) to generate scalable, clean SVG illustrations and icons via text prompts and reference images that are **100% consistent with a specific brand identity**. By combining the native SVG output of the **Nano Banana 3 API** with deterministic post-processing, the app delivers production-ready vectors without quality loss.

## 2. Interface & User Experience (UI Layout)

The application uses a clean three-column layout so users can direct, preview, and fine-tune their assets in one view.

### Left Panel: Brand Identity & Prompt

* **Brand Profile Selector:** Save, edit, and switch between different brands or clients.

* **Design Tokens:**

  * Color palette (Primary, Secondary, Accent, Neutral in exact HEX codes).

  * Stroke settings (`stroke-width`, `stroke-linecap`: *round/square*, `stroke-linejoin`).

  * Visual style preset (e.g., *Flat 2D*, *Monoline Icon*, *Geometric*, *Organic*).

* **Reference Upload:** Upload 1 to 3 reference photos or existing brand illustrations (with optional focus tags such as *"match stroke weight"* or *"match visual style"*).

* **Prompt Input:** Text field for the subject + format/type selector (e.g., `24x24` icon, `512x512` spot illustration).

### Center Panel: Interactive SVG Canvas

* **Live Preview:** Zoomable canvas on a transparent checkerboard grid.

* **Background Toggle:** Instantly test contrast on white, dark, or primary brand color backgrounds.

* **Element Selection:** Click individual `<path>` or `<g>` elements to swap colors or delete unwanted parts.

* **History / Variations:** Quickly switch between previously generated versions within the same session.

### Right Panel: Live Style Controls & Export

* **Color Mapper:** Overview of all colors detected in the SVG with one-click swapping to other colors in the brand palette.

* **Live Sliders:** Adjust global `stroke-width` or corner rounding directly in the SVG without making a new API call.

* **Export Options:**

  * Download as an optimized `.svg` file.

  * Copy as a React/JSX component or inline HTML.

  * Option to replace hardcoded HEX values with CSS variables (`var(--brand-primary)`) or `currentColor`.

## 3. Brand-Control Architecture (3-Layer Approach)

To prevent the AI from drifting away from the brand identity, style enforcement is split into three layers:

### Layer 1: Structured Brand Profile (Data)

Each brand identity is stored as a standardized JSON object:

```
{
  "brandName": "Acme Corp",
  "viewBox": "0 0 512 512",
  "stylePreset": "flat-minimalist",
  "palette": {
    "primary": "#1E429F",
    "secondary": "#F59E0B",
    "accent": "#10B981",
    "neutral": "#1F2937"
  },
  "stroke": {
    "enabled": true,
    "width": 4,
    "linecap": "round",
    "linejoin": "round"
  },
  "rules": {
    "allowGradients": false,
    "allowShadows": false,
    "background": "transparent"
  },
  "referenceImages": [
    "https://storage.example.com/refs/style-example-1.png"
  ]
}

```

### Layer 2: Dynamic Prompt Engine (API Control)

The user's prompt is never sent raw; it is wrapped in a strict system instruction sent to Nano Banana 3:

1. **Role Assignment for Reference Images:** Explicitly instruct the model to extract *only* the visual style, proportions, and level of abstraction from the reference images, while ignoring their actual subject matter.

2. **Hard SVG Constraints:** Inject the exact `viewBox`, allowed HEX codes, `stroke` properties, and exclusions (no `<linearGradient>`, no `<filter>`, no solid background rectangle).

3. **User Prompt:** Append the user's desired subject as the primary focus.

### Layer 3: Deterministic Post-Processing (The Safety Net)

Once the SVG code is returned by the Nano Banana 3 API, it passes through an automated processing pipeline before being displayed:

1. **Sanitization (`DOMPurify`):** Strip any potentially unsafe tags or scripts from the SVG XML.

2. **Automatic HEX Snapping:** Parse all `fill` and `stroke` attributes. Calculate the nearest perceptual color distance (e.g., via Delta-E / RGB distance) to the brand palette and snap off-brand shades to the exact brand HEX.

3. **Stroke Normalization:** Enforce the configured `stroke-linecap` and `stroke-linejoin` across paths when enabled in the brand profile.

4. **Optimization (`SVGO`):** Remove redundant metadata, empty groups, and unnecessary decimal precision for a lightweight, production-ready file.

## 4. Recommended Tech Stack

* **Frontend:** React / Next.js + Tailwind CSS (fast UI development and smooth live SVG DOM manipulation).

* **Backend / API Routes:** Node.js (Next.js API Routes or Express) to keep the Nano Banana 3 API key secure and handle reference image uploads.

* **SVG Processing:**

  * `svgo` (optimization)

  * `dompurify` (security sanitization)

  * `culori` or `chroma-js` (accurate color distance calculation for HEX snapping)

* **Storage & Database:** Supabase or Firebase (for user accounts, saved brand profiles, reference images, and generated SVG libraries).

## 5. Roadmap

### Phase 1: MVP (Core Functionality)

* \[ \] Build basic UI (prompt input, color picker, upload for 1 reference image, SVG preview).

* \[ \] Integrate the Nano Banana 3 API for native SVG output.

* \[ \] Implement the prompt wrapper combining brand colors and reference instructions.

* \[ \] Add baseline post-processing: `DOMPurify` + `SVGO` + `.svg` download button.

### Phase 2: Brand Consistency (Core Differentiator)

* \[ \] Save and load brand profiles (JSON / database).

* \[ \] Support multiple reference images per brand profile.

* \[ \] Implement automatic HEX snapping so colors match the brand palette 100%.

* \[ \] Build the right-hand panel with the color mapper and live `stroke-width` slider.

### Phase 3: Pro Features & Export

* \[ \] Interactive canvas element selection (recolor or delete individual paths).

* \[ \] Export to React components and CSS variables (`currentColor`).

* \[ \] Team library: save, organize, and tag generated icons/illustrations per brand.