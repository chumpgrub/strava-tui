import { TextInput } from "@inkjs/ui";
import { Box, Text, useInput } from "ink";

/** `/` search input. Typing filters live; Enter keeps the search, Esc clears it. */
export function SearchBar(props: { value: string; onChange: (v: string) => void; onClose: (keep: boolean) => void }) {
  useInput((_input, key) => {
    if (key.escape) props.onClose(false);
  });
  return (
    <Box>
      <Text color="cyan">/ </Text>
      <TextInput
        defaultValue={props.value}
        placeholder="search ride names"
        onChange={props.onChange}
        onSubmit={() => props.onClose(true)}
      />
    </Box>
  );
}
