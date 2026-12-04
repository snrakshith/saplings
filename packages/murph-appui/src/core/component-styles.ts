import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

/** Application-owned native style slots. Semantic defaults remain in the primitives. */
export interface NativeComponentStyles {
  box?: { root?: StyleProp<ViewStyle> };
  card?: { root?: StyleProp<ViewStyle> };
  typography?: { root?: StyleProp<TextStyle> };
  button?: { root?: StyleProp<ViewStyle>; label?: StyleProp<TextStyle> };
  input?: {
    container?: StyleProp<ViewStyle>;
    root?: StyleProp<TextStyle>;
    label?: StyleProp<TextStyle>;
    helperText?: StyleProp<TextStyle>;
  };
}
