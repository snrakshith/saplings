import type { NativeComponentStyles } from '@saplings/murph-appui';
import type { DesignOverrides } from '@saplings/murph-appui';

export const design: DesignOverrides = { primary: '#166534', radius: 12 };
export const componentStyles: NativeComponentStyles = {
  button: { root: { borderRadius: 12 }, label: { fontWeight: '700' } },
  input: { root: { minHeight: 48 }, container: { gap: 6 } },
  card: { root: { borderRadius: 16 } },
};
