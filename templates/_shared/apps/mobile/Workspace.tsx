import React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Alert, Button, MurphAppThemeProvider, useAppTheme } from '@saplings/murph-appui';
import { WorkspaceProvider, useLocalWorkspace } from './src/data/context';
import { visibleRoutes, type ParamList } from './src/navigation/routes';
import { screens } from './src/navigation/registry';
import { design, componentStyles } from './src/theme/styles';

const Stack = createNativeStackNavigator<ParamList>();

export default function Workspace() {
  return (
    <SafeAreaProvider>
      <WorkspaceProvider
        fallback={(error, retry) => (
          <MurphAppThemeProvider>
            <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
              {error ? (
                <>
                  <Alert tone="error">{error}</Alert>
                  <Button onPress={retry}>Retry</Button>
                </>
              ) : (
                <ActivityIndicator accessibilityLabel="Loading workspace" />
              )}
            </View>
          </MurphAppThemeProvider>
        )}
      >
        <ThemeShell />
      </WorkspaceProvider>
    </SafeAreaProvider>
  );
}
function ThemeShell() {
  const { data } = useLocalWorkspace();
  return (
    <MurphAppThemeProvider mode={data.preferences.theme} overrides={design} componentStyles={componentStyles}>
      <Shell />
    </MurphAppThemeProvider>
  );
}
function Shell() {
  const { data, busy, error, open } = useLocalWorkspace();
  const { mode } = useAppTheme();
  return (
    <NavigationContainer theme={mode === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack.Navigator
        key={open ? 'workspace' : 'guest'}
        initialRouteName={open ? 'Home' : 'Welcome'}
      >
        {visibleRoutes(open).map(({ id, title }) => {
          const Screen = screens[id];
          return (
            <Stack.Screen key={id} name={id} options={{ title }}>
              {({ navigation }) => (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ padding: data.preferences.largeText ? 24 : 16, gap: 16 }}
                >
                  {busy && <ActivityIndicator accessibilityLabel="Saving changes" />}
                  {error && <Alert tone="error">{error}</Alert>}
                  <Screen go={(route) => navigation.navigate(route)} />
                  {open && id !== 'Home' && (
                    <Button variant="outlined" onPress={() => navigation.navigate('Home')}>
                      Home
                    </Button>
                  )}
                </ScrollView>
              )}
            </Stack.Screen>
          );
        })}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
