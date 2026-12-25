# Design

**World: the marked-up paper.** White paper, ballpoint blue, one yellow highlighter, a red pen used rarely. The screen should feel like a careful person sat down beside you and went through your papers with a pen. Mode is Operate: someone is completing a task, so it is calm and familiar, and the character lives in a few precise details.

## Rules that carry the idea

1. **Yellow highlighter means "this is from your paper".** It is never decoration, never a button, never a background tint. If something is yellow, it is evidence.
2. **The paper stays in view.** On wide screens it sits on the left through the whole flow and moves to the line being discussed. On phones a strip cut from the photo sits above whatever is being asked.
3. **Blue ink is what you can press.** One primary button per screen.
4. **Red pen is for stop.** Medicines to stop, danger signs, and what did not match. Always with words and an icon, never colour alone.
5. **One question at a time, set large.** The main sentence on a screen is the biggest thing on it.

## Type

Atkinson Hyperlegible Next, made by the Braille Institute for people with low vision. One family, weights 400 to 750. Body is 20px, never below 17px except legal text at 16px. Clock times use tabular numerals. Sentence case everywhere. No kickers or small labels above headings.

## Colour (light only: papers are read in bright rooms)

Tokens are in `web/src/styles/tokens.css`. Page is a cool light grey-blue like a bed-table, paper is white, ink is near-black blue. Body text meets 7:1.

## Shape and depth

Paper has square corners and a soft shadow. Controls have 14px corners. Cards inside cards never happen; separate with space and hairlines. Touch targets are at least 56px tall.

## Motion

One authored moment: the highlighter stroke, drawn left to right across the line on the photo as it is found, confirmed or spoken. Everything else is a plain 160 to 240 ms state change. With reduced motion, strokes appear already drawn.

## Icons

`web/src/ui/Icon.tsx`: one authored SVG set, 24px grid, 2px round stroke. No emoji, no glyphs standing in for icons.

## Words

Controls say what they do: "Yes, that matches", "Fix this line". Errors say what happened and what to do next. Numbers and times are written the way people say them: "2:00 PM", "a las 2:00 de la tarde".
