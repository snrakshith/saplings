import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import {
  NavigationContainer,
  CommonActions,
  DarkTheme,
  DefaultTheme,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Alert, Button, MurphAppThemeProvider, useAppTheme } from '@saplings/murph-appui';
import { WorkspaceProvider, useLocalWorkspace } from './src/data/context';
import { visibleRoutes, type ParamList } from './src/navigation/routes';
import { screens } from './src/navigation/registry';
import { design, componentStyles } from './src/theme/styles';
import { resolveAppLink } from './src/navigation/deep-links';
import { telemetry } from './src/telemetry';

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
    <MurphAppThemeProvider
      mode={data.preferences.theme}
      overrides={design}
      componentStyles={componentStyles}
    >
      <Shell />
    </MurphAppThemeProvider>
  );
}
function Shell() {
  const { data, busy, error, open } = useLocalWorkspace();
  const { mode } = useAppTheme();
  const navigation = useNavigationContainerRef<ParamList>();
  const pendingLink = useRef<string | null>(null);
  const localOpen = useRef(open);
  localOpen.current = open;
  function handleLink(url: string) {
    const route = resolveAppLink(url, localOpen.current);
    if (!route || !visibleRoutes(localOpen.current).some(({ id }) => id === route)) return;
    if (navigation.isReady()) navigation.dispatch(CommonActions.navigate(route));
    else pendingLink.current = url;
  }
  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => handleLink(url));
    void Linking.getInitialURL()
      .then((url) => {
        if (url) handleLink(url);
      })
      .catch(() => undefined);
    return () => subscription.remove();
  }, [navigation]);
  return (
    <NavigationContainer
      ref={navigation}
      theme={mode === 'dark' ? DarkTheme : DefaultTheme}
      onStateChange={() => telemetry.record('screen_view')}
      onReady={() => {
        const url = pendingLink.current;
        pendingLink.current = null;
        if (url) handleLink(url);
      }}
    >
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
                  <Screen
                    go={(route) => {
                      if (visibleRoutes(open).some(({ id }) => id === route))
                        navigation.dispatch(CommonActions.navigate(route));
                    }}
                  />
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
