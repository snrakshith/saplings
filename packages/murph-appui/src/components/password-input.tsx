import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
import { Input, type InputProps, Checkbox } from './forms.js';
import { Button } from './feedback.js';
export type PasswordInputProps = Omit<InputProps, 'secureTextEntry'>;
export function PasswordInput(props: PasswordInputProps) {
  const [visible, setVisible] = React.useState(false);
  return (
    <Box gap={1}>
      <Input {...props} secureTextEntry={!visible} />
      <Button disabled={props.editable === false} onPress={() => setVisible((v) => !v)}>
        {visible ? 'Hide password' : 'Show password'}
      </Button>
    </Box>
  );
}
