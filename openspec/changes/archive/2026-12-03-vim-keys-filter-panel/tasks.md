## 1. Text field

- [x] 1.1 Add `FilterField` in `src/components/FilterPanel.tsx`: controlled value, local text cursor, an `accept` character test, active only while its field is selected. It handles typed and pasted text (each character filtered), `←`/`→` and `Backspace`/`Delete`, and renders like `TextInput` (inverse cursor, dim placeholder)
- [x] 1.2 Replace the panel's `TextInput`s with `FilterField`: from/to accept `[0-9-]`, min distance accepts `[0-9.]`; keep the inline errors and the validation on apply

## 2. Keys

- [x] 2.1 In the panel's key handler, add `j` (next field) and `k` (previous field) alongside `↓`/`Tab` and `↑`/`Shift+Tab`, wrapping as today
- [x] 2.2 On the date range, type and bike fields, add `l` (next choice) and `h` (previous choice) alongside `→`/`←`; on text fields `h`/`l` do nothing
- [x] 2.3 Change the hint line to `↑/↓ j/k move · ←/→ h/l change · Enter apply · Esc cancel`, and update the component's doc comment

## 3. Tests and checks

- [x] 3.1 Add tests for the spec's new scenarios: vim keys choose a filter, vim keys and arrows interchangeable, moving wraps, `h`/`l` cycle choices, `j`/`k` leave a text field without typing, letters ignored in text fields, arrows still edit text
- [x] 3.2 Check the existing filter tests in `test/feedUi.test.tsx` still pass unchanged (arrow navigation, custom date error, type mtb, restore after opening a ride)
- [x] 3.3 Run typecheck, lint and the full test suite
- [x] 3.4 Run the app against the local cache: open the panel, set a type and bike with `j`/`l`, enter a custom date and min distance, and check the field rendering matches the search box's input
