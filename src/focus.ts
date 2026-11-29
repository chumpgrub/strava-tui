import { createContext, useContext } from "react";

export interface FocusState {
  /** A text input or modal form owns the keyboard. */
  inputFocused: boolean;
  helpOpen: boolean;
}

export const FocusContext = createContext<FocusState>({ inputFocused: false, helpOpen: false });

export const useFocusState = (): FocusState => useContext(FocusContext);
