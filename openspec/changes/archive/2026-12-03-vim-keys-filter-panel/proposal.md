## Why

The feed moves with `j`/`k` as well as the arrows, and the ride detail screen uses `h`/`j`/`k`/`l` throughout, but the filter panel (`f`) only answers to the arrows and `Tab`. Opening it means moving your hand off the home row just to pick a type or a bike.

## What Changes

- In the filter panel, `j` and `k` move to the next and previous field, the same as `↓`/`↑` and `Tab`/`Shift+Tab`, wrapping around as today.
- On the choice fields (date range, type, bike), `h` and `l` change the value, the same as `←`/`→`.
- On the text fields (custom from/to dates, minimum distance), `j` and `k` still move between fields, and `h` and `l` do nothing. No letter is typed into these fields: dates accept only digits and `-`, and the minimum distance accepts only digits and `.`. `←`/`→` keep moving the text cursor there, as today.
- The panel's hint line names both sets of keys: `↑/↓ j/k move · ←/→ h/l change · Enter apply · Esc cancel`.
- The panel's keys become part of the `ride-feed` spec; today they're only in the hint line.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-feed`: the Filter panel requirement gains the panel's keys, including `h`/`j`/`k`/`l`, and the characters each text field accepts.

## Impact

- `src/components/FilterPanel.tsx`: the vim keys, the hint line, and the text fields switch from `@inkjs/ui`'s `TextInput` to a small field that accepts only the allowed characters. The stock input can't drop a keystroke: it keeps its own value, and its state hooks aren't exported.
- `test/feedUi.test.tsx` (or a new filter panel test): key handling and character filtering.
- No data, config or dependency changes. The search box (`/`) is unchanged: there `j`/`k` stay ordinary letters.
