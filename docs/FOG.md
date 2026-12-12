# Fog distances

For OgreMax scenes, `linearStart` and `linearEnd` are multiplied by the
environment's far clipping distance (default 10000). For example, environment
`<clipping far="100"/>` and fog start/end `0.02`/`0.1` produce distances 2/10.
The order of these XML children does not matter.

With `sceneDialect='dotscene'`, start/end are absolute source distances.
Exponential modes do not scale density by environment clipping. The native
shader hooks preserve OGRE linear, exp and exp2 equations.
An explicit `<colourDiffuse>` uses OgreMax `LoadColor` semantics: omitted RGB
components are zero. Without the child, the existing default fog colour is
preserved. A sparse blue XML colour has CPU and WebGL pixel regressions.
When coordinate conversion is enabled, linear distances are divided by
`unitsPerMeter` and exponential density is multiplied by it. This keeps the
dimensionless density-times-distance product unchanged after geometry scaling.

Environment clipping is validated and exposed as
`scene.userData.ogreEnvironmentClipping`; it does not override explicit camera
clipping. A zero environment far is accepted without linear fog; with linear
fog it would collapse the interval and is rejected. Overflowing intervals also
fail explicitly.
OgreMax starts with environment near=0/far=10000 when no `clipping` block is
present. Each repeated block resets both values, using near=1/far=10000 for
omitted attributes; the final far value scales linear fog even when its block
follows `<fog>`. Every block is validated. The separate DotScene compatibility
path retains its first block.

Repeated OgreMax `<fog>` blocks follow `LoadFog`'s incremental state: omitted
`expDensity`, `linearStart` and `linearEnd` inherit earlier values, and a missing
`colourDiffuse` retains the earlier colour. Each block resets `mode` to `none`
when omitted. The final state is constructed only after environment clipping is
known; an overwritten malformed number/mode/colour is still rejected. Direct
`fog()` calls also accept an ordered array of XML blocks. CPU state/error cases
and a WebGL comparison against the equivalent single-block fog qualify this
behavior. DotScene retains its first-block compatibility behavior.

The WebGL test renders the relative OgreMax example above and compares its pixel
against the expected linear equation. Source behavior is documented by
`LoadEnvironment` and `LoadFog` in the historical
[OgreMax scene reader](https://www.drivehq.com/folder/p4906403/1245180367.aspx).
