# The black squares — 7 Dec 2026

**The owner's report, in their words:** "still got the black square issue, seems to flicker and hold a big grey/black sqaure, happens more when more action, game ruining". With a screenshot: large dark rectangles, stepped at their edges, over most of the picture; "it changes as time goes, worsening to lessining, covers most angles".

## What it was

One pixel in the scene's picture that is not a number.

The scene is drawn into a high-range picture, and the bloom then blurs that picture down a chain of ever smaller copies and adds them back. A pixel whose value is "not a number" poisons every sum it is part of. In the smallest copy one pixel is a large part of the screen, so the poison comes back as rectangles, stepped where one copy's pixels end and the next begin, and the tone mapping shows it as black. It flickers because the bad pixel comes and goes with the effect that made it, and it is worse in a heavy fight because there are more such effects.

That is exactly the owner's screenshot. It never showed in this project's own pictures, because every picture made in the cloud is drawn by a software renderer (SwiftShader) that returns a number where a graphics card returns none.

## Where the bad pixels came from

A graphics card is allowed to return anything for these, and many return "not a number":

| Shader | The fault |
| --- | --- |
| Barrier shells (`barriers.ts`) | `pow(x, 2.0)` where `x` could be below zero (the rim term, and the ring that runs out from a hit); `normalize` of a vector that could have no length |
| Nuclear detonations (`nuclear.ts`) | `pow` of `1 − age` and of `1 − along`, both of which go below zero at the end of their run; a colour that could go negative |
| Scene colour helpers (`sceneColour.ts`) | the square root of a discriminant that rounding could take below zero; `pow` of a negative colour; negative alpha |
| Hull plating (`plating.ts`) | dividing a normal by its own length where the length was nothing |
| Backdrop (`environment.ts`) | `pow` of a horizon term that could be negative |
| Reaper claws (the model) | eighteen vertices per claw with a normal of no length (the degenerate triangles at a cap), which the lighting then normalises |

Barriers flare with every hit and detonations with every heavy weapon, which is why it grew with the action.

## What was done

1. **Each source is removed.** Squares are written as products, not `pow`; every other `pow` has its base held at or above zero; square roots and divisions are guarded. `healNormals` (`geometry.ts`) gives a unit normal to any vertex without one and is run on every ship model as it is made.
2. **A guard stands before the bloom** (`SCENE_GUARD` in `bloom.ts`): one cheap full-screen pass that holds every pixel to a finite range (0 to 512) and turns a value that is not a number into black. So a fault that is not on the list above, or one added later, costs one dark pixel for one frame and not the picture. The bloom's own bright-pass clamps too.
3. **Tests that fail if it comes back.**
   - `tests/shader-safety.test.ts`: no shader of the project's own may call `pow`, `sqrt` or `normalize` on something unguarded; the guard's text is what it should be; no model has a normal of no length or a coordinate that is not a number.
   - `e2e/black-square.spec.ts`: in the real game a barrier shell's shader is replaced by one that emits "not a number" on purpose. With the guard off the picture loses more than half of its lit pixels (measured: 33,472 lit of a 320 by 180 copy fall to 0); with the guard on it keeps more than 97 % (33,471).

## What is and is not proved

- The mechanism is reproduced, and the guard is shown to stop it, in software rendering.
- **It has not been seen fixed on the owner's graphics card.** The sources found are the ones that the shader rules say can produce it; if a square still appears on the owner's machine the guard should hold it to a single pixel, and the next step would be a capture from that machine.
- Cost: one more full-screen pass at the scene's resolution while bloom is on. Not measurable in the frame benchmark here (software rendering); on a graphics card it is a single texture read per pixel.
