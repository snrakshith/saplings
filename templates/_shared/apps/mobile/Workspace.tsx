import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, ScrollView, Text, View, Button, useColorScheme } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { MurphAppThemeProvider, useAppTheme } from '@saplings/murph-appui';
import {
  defaults,
  normalizePreferences,
  selectRoutes,
  mockSubscription,
  type Preferences,
  type RouteId,
  type Subscription,
} from './features.mjs';
import { ExampleScreen } from './src/screens';
import { useWorkspace } from './src/use-workspace';
import { secureStorage } from './src/native-storage';
import { createStore, persistAsyncStore } from '@saplings/state';

type ParamList = Record<RouteId, undefined>;
const Stack = createNativeStackNavigator<ParamList>();
const preferenceKey = 'saplings.preferences.v1';

export default function Workspace() {
  const [store] = useState(() => createStore<Preferences>(defaults));
  const preferences = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    let active = true;
    const persistence = persistAsyncStore(store, {
      storage: {
        getItem: secureStorage.getItemAsync,
        setItem: secureStorage.setItemAsync,
      },
      key: preferenceKey,
      parse: normalizePreferences,
      onError: () => {
        if (active) setStorageError(true);
      },
    });
    void persistence.hydrate().finally(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
      persistence.dispose();
    };
  }, [store]);

  if (!ready) return;
    writes.current = writes.current
      .then(() => secureStorage.setItemAsync(preferenceKey, JSON.stringify(preferences)))
      .catch(() => setStorageError(true));
  }, [preferences, ready]);

  if (!ready) return <ActivityIndicator accessibilityLabel="Loading preferences" />;
  return (
    <SafeAreaProvider>
      <MurphAppThemeProvider defaultMode={preferences.theme}>
        <Shell
          preferences={preferences}
          update={(patch) => store.setState((old) => ({ ...old, ...patch }))}
          storageError={storageError}
        />
      </MurphAppThemeProvider>
    </SafeAreaProvider>
  );
}

function Shell({
  preferences,
  update,
  storageError,
}: {
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
  storageError: boolean;
}) {
  const workspace = useWorkspace();
  const { mode, setMode } = useAppTheme();
  const systemMode = useColorScheme() === 'dark' ? 'dark' : 'light';
  useEffect(() => {
    const desired = preferences.theme === 'system' ? systemMode : preferences.theme;
    if (desired !== mode) setMode(desired);
  }, [preferences.theme, systemMode, mode, setMode]);
  const [profile, setProfile] = useState('');
  const [subscription, setSubscription] = useState<Subscription>({ plan: 'free', simulated: true });
  const [online, setOnline] = useState<boolean | null>(null);
  const identity = workspace.session
    ? JSON.stringify([workspace.session.tenantId, workspace.session.actorId])
    : null;
  useEffect(() => {
    setProfile('');
    setSubscription({ plan: 'free', simulated: true });
  }, [identity]);
  useEffect(() => NetInfo.addEventListener((state) => setOnline(state.isConnected)), []);
  const syncRef = useRef(workspace.sync);
  syncRef.current = workspace.sync;
  const wasOnline = useRef<boolean | null>(null);
  useEffect(() => {
    const reconnected = wasOnline.current === false && online === true;
    wasOnline.current = online;
    if (reconnected && identity) void syncRef.current();
  }, [online, identity]);
  const authenticated = Boolean(workspace.session);
  const theme = mode === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <NavigationContainer theme={theme}>
      <Stack.Navigator
        key={authenticated ? 'member' : 'guest'}
        initialRouteName={authenticated ? 'Home' : 'Welcome'}
      >
        {selectRoutes(authenticated)
          .filter(({ id }) => !authenticated || !['Welcome', 'SignIn'].includes(id))
          .map(({ id, title }) => (
            <Stack.Screen key={id} name={id} options={{ title }}>
              {({ navigation }) => (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ padding: 20, gap: 16 }}
                >
                  {storageError && (
                    <Text accessibilityRole="alert" style={{ color: theme.colors.text }}>
                      Preference storage unavailable.
                    </Text>
                  )}
                  {online === false && (
                    <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.text }}>
                      Offline — queued changes are retained.
                    </Text>
                  )}
                  {workspace.busy && <ActivityIndicator accessibilityLabel="Working" />}
                  {workspace.error && (
                    <Text accessibilityRole="alert" style={{ color: theme.colors.text }}>
                      {workspace.error}
                    </Text>
                  )}
                  <ExampleScreen
                    key={id}
                    route={id}
                    go={(route) => navigation.navigate(route)}
                    workspace={workspace}
                    preferences={preferences}
                    update={update}
                    profile={profile}
                    saveProfile={setProfile}
                    subscription={subscription}
                    bill={(action) => setSubscription((old) => mockSubscription(old, action))}
                    online={online}
                  />
                  {authenticated && id !== 'Home' && (
                    <View>
                      <Button title="Home" onPress={() => navigation.navigate('Home')} />
                    </View>
                  )}
                </ScrollView>
              )}
            </Stack.Screen>
          ))}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
