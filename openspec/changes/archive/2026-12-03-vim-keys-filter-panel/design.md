## Context

`FilterPanel` handles its own keys in one `useInput`: arrows and `Tab` move between fields, `←`/`→` cycle the choice fields, `Enter` applies, `Esc` cancels. The text fields (from, to, min distance) render `@inkjs/ui`'s `TextInput` while selected. Ink sends every keystroke to every active `useInput`, so on a text field both handlers see it: the panel's handler and `TextInput`'s.

That's the constraint behind this design. If the panel moved on `j` while `TextInput` was mounted, `TextInput` would also insert the `j`. `TextInput` is uncontrolled (`defaultValue` + `onChange`) and keeps its value in internal state. The hooks that hold that state (`useTextInputState`, `useTextInput`) aren't exported from the package root, so the panel can't filter what it inserts.

## Goals / Non-Goals

**Goals:**
- `h`/`j`/`k`/`l` behave as specified in the delta spec, with the existing arrow and `Tab` behaviour unchanged.
- Text fields accept only the characters in the spec, whatever key produced them, including pasted text.

**Non-Goals:**
- Vim keys in the search box (`/`): there `j` and `k` are letters of ride names.
- Vim-style modes (normal/insert) or other vim motions (`gg`, `w`, `0`) in the panel.
- Vim keys in other menus (for example the sort menu). They can follow the same pattern later.

## Decisions

**1. A small in-house text field for the panel instead of `TextInput`.**
A `FilterField` component, local to `FilterPanel.tsx`. It is controlled (`value`, `onChange`), keeps its text cursor in local state, takes an `accept` character test, and is active only while its field is selected. It handles printable input, `←`/`→` and `Backspace`/`Delete`, inserting only accepted characters. A pasted string is filtered character by character. It renders like `TextInput`: the character under the cursor in inverse, and a dim placeholder when empty.
- *Alternative: keep `TextInput` and remount it with a new `key` whenever it inserts a rejected character.* This flickers, puts the cursor back at the end, and relies on `onChange` firing before we can undo the change. Rejected as fragile.
- *Alternative: deep-import `use-text-input-state.js` from `@inkjs/ui/build/...`.* Not part of the package's public exports, so it could break on any update. Rejected.
- The search box keeps `TextInput`. It accepts every character, so it doesn't have this problem.

**2. The panel's key handler maps keys to actions once.**
`j`/`↓`/`Tab` → next field. `k`/`↑`/`Shift+Tab` → previous field. On a choice field, `l`/`→` → +1 and `h`/`←` → −1. On a text field, `h`/`l` and the arrows fall through to the field, which uses the arrows and ignores the letters. The field rejects `j`/`k` because they aren't accepted characters, so no special case is needed to stop them being typed.

**3. Accepted characters by field.**
From/to: `[0-9-]`. Min distance: `[0-9.]`. The existing validation on apply stays, since accepted characters can still form invalid values (`2026-13-01`, `5..0`).

## Risks / Trade-offs

- [The new field could drift from `TextInput`'s look] → Copy its rendering (inverse cursor, dim placeholder whose first character is inverse) and cover it with a render test.
- [Ink reports some keys as `input` text with no flag, e.g. a pasted string or `Delete` on some terminals] → Accept text by filtering each character, and treat both `key.backspace` and `key.delete` as delete-before-cursor, as `TextInput` does.
- [Existing tests that type into the text fields via `TextInput`] → They send the same keystrokes, so they should pass unchanged. Any that rely on letters being typed are wrong under the new spec and get updated.
