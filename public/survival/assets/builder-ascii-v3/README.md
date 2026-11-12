# Fixed fireside woman

The only approved artwork is `output/character-cells/woman-character-cells-v18.png`. The game uses its byte-identical copy here as `woman-character-cells-v18.png`, plus the required `woman-character-cells-v18.json` atlas. Size:672×1152. SHA-256:`c01fb9444c575294717ea515fd4a2e0d3ee87f5871c5e0c5ca356535a80e2c50`.

`src/survival/render/builder-figure.ts` contains only this asset configuration. It displays the complete PNG directly from construction across all story stages and display modes. There is no alternative-pose selection, character-cell regeneration or contour conversion. The original PNG bytes and full-canvas atlas remain intact.

Display height168, anchor(207,611), alpha.9±.015, six-second seated breathing, shared fire illumination, pixel-perfect hover and reduced-motion behavior are preserved. Missing-art handling keeps the crowd's existing seated rest fallback. Gameplay, action entries and saves are unaffected.

`output/character-cells/woman-preview.html` is the static offline preview and download link for the same approved PNG. Superseded woman images, atlas files, generation prompts, experimental previews and render settings were removed at the user's request. Other character and event assets are outside this cleanup.

Verification:27 active renderer tests and the production build (including typecheck) pass. Tests pin the installed PNG bytes to the approved output file and cover identical texture selection across stages/display modes, seated breathing, hover, fire lighting and missing-art handling. The approved output PNG, public copy and built copy have identical bytes.
