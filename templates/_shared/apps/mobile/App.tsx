import React from 'react';
import { Button, Text, View } from 'react-native';
import Workspace from './Workspace';

export default class App extends React.Component<Record<string, never>, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return <Workspace />;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text accessibilityRole="alert">The workspace could not be displayed.</Text>
        <Button title="Restart workspace" onPress={() => this.setState({ failed: false })} />
      </View>
    );
  }
}
