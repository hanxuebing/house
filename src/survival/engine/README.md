# Checked native survival engine

This workspace package contains the complete active native simulation and event
catalogs from the District 17 port of A Dark Room (MPL-2.0). Original source-file
section comments are retained in `index.ts`; the original license is in
`LICENSE.md` and source inventory is in `source-receipt.json`.

`initializeNativeCore({ jquery, window, document })` synchronously constructs one
isolated runtime. It does not register a DOM-ready callback or start the engine.
Install the city adaptation and lifecycle owners, then explicitly call
`runtime.Engine.init()` after the Vue DOM exists. `runtime.State` is a live
getter; `replaceState()` deliberately preserves whole-object replacement on
load, import and restart. All native systems share that same binding. Fabricator
and Executioner enemies are local values rather than implicit browser globals.

All active logic is compiled and declaration-emitted by TypeScript. This package
alone retains JavaScript-compatible omitted arguments, nullable phase-created
DOM fields and callback receivers through its own tsconfig overrides. The Vue
application and its new domain/UI code keep their strict configuration. Public
interfaces are declared in `types.ts`; the heterogeneous state-path bridge is
the only explicitly `any` compatibility value, confined to `state-path.ts`.
The migrated system bodies otherwise retain their original inferred signatures.

Native save paths use dotted and quoted-bracket names. The old eval operations
are implemented by local traversal so bundled/minified module names cannot
change their meaning. Resource arithmetic, negative-stock clamping, save/event
dispatch behavior, false-to-zero reads and all original save keys remain native.
Unknown save extensions are retained rather than stripped by a new schema.

`dispose()` clears engine-owned timeouts/intervals and removes the native keyboard
and swipe handlers. Vue must dispose its own controller, Phaser game and UI
subscriptions too. The package has no polling, rendering or model requests until
the host starts them.
