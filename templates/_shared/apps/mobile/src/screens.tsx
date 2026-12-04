import React, { useState } from 'react';
import { Alert, Button, Linking, Switch, Text, TextInput, View } from 'react-native';
import { useAppTheme } from '@saplings/murph-appui';
import { createTranslator } from '@saplings/i18n';
import {
  routes,
  searchTasks,
  type Preferences,
  type RouteId,
  type Subscription,
} from '../features.mjs';
import { appVersion, demoEnabled } from './config';
import type { useWorkspace } from './use-workspace';

export type ScreenProps = {
  route: RouteId;
  go: (route: RouteId) => void;
  workspace: ReturnType<typeof useWorkspace>;
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
  profile: string;
  saveProfile: (name: string) => void;
  subscription: Subscription;
  bill: (action: 'subscribe' | 'cancel' | 'restore') => void;
  online: boolean | null;
};

const groups: RouteId[] = ['Dashboard', 'Tasks', 'Inbox', 'Profile', 'Settings', 'Support'];

export function ExampleScreen(props: ScreenProps) {
  const { route, go, workspace: w, preferences: p, update } = props;
  const { mode } = useAppTheme();
  const translate = createTranslator(
    p.language,
    p.language === 'hi' ? { greeting: 'स्वागत है' } : {},
    { greeting: 'Welcome to your workspace' },
  );
  const [entry, setEntry] = useState(route === 'EditProfile' ? props.profile : '');
  const [sent, setSent] = useState(false);
  const color = mode === 'dark' ? '#f8fafc' : '#172033';
  const label = (value: string) => (
    <Text style={{ color, fontSize: p.largeText ? 20 : 16 }}>{value}</Text>
  );
  const button = (title: string, onPress: () => void, disabled = false) => (
    <Button title={title} onPress={onPress} disabled={disabled} />
  );
  const link = (id: RouteId) => button(routes.find((r) => r.id === id)!.title, () => go(id));
  const input = (placeholder: string, secure = false) => (
    <TextInput
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor={mode === 'dark' ? '#cbd5e1' : '#475569'}
      value={entry}
      onChangeText={setEntry}
      autoCapitalize={secure ? 'none' : 'sentences'}
      autoCorrect={!secure}
      secureTextEntry={secure}
      maxLength={secure ? 256 : 100}
      style={{ color, borderColor: '#64748b', borderWidth: 1, borderRadius: 8, padding: 12 }}
    />
  );
  const toggle = (
    title: string,
    key: 'largeText' | 'analytics' | 'notifications' | 'experimental',
  ) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {label(title)}
      <Switch
        accessibilityLabel={title}
        value={p[key]}
        onValueChange={(value) => update({ [key]: value })}
      />
    </View>
  );
  const taskList = (query = '') =>
    searchTasks(w.records, query).map((item) => (
      <Text key={item.id} style={{ color }}>
        {item.result?.task ?? 'Task'} · {item.result?.status ?? 'open'}
      </Text>
    ));

  switch (route) {
    case 'Welcome':
      return (
        <>
          {label('Saplings Mobile — native iOS and Android')}
          {link('SignIn')}
          {link('Help')}
          {link('Privacy')}
          {link('About')}
        </>
      );
    case 'SignIn':
      return (
        <>
          {label('Development workspace: enter a local grant. No production credentials.')}
          {input('Access token', true)}
          {button(
            'Sign in',
            () => {
              void w.signIn(entry).then((ok) => {
                if (ok) setEntry('');
              });
            },
            !demoEnabled || w.busy || !entry,
          )}
          {link('Help')}
        </>
      );
    case 'Home':
      return (
        <>
          {label(translate('greeting'))}
          {groups.map((id) => (
            <View key={id}>{link(id)}</View>
          ))}
        </>
      );
    case 'Dashboard':
      return (
        <>
          {label('Synced tasks: ' + w.records.length)}
          {label('Pending: ' + w.queued.length)}
          {button(
            'Refresh',
            () => {
              void w.sync();
            },
            w.busy,
          )}
          {link('Usage')}
          {link('Offline')}
        </>
      );
    case 'Tasks':
      return (
        <>
          {button(
            'Refresh',
            () => {
              void w.sync();
            },
            w.busy,
          )}
          {link('Search')}
          {w.session?.canWrite && w.config.taskCapture && link('CreateTask')}
          {w.records.length ? taskList() : label('No refreshed tasks yet.')}
        </>
      );
    case 'CreateTask':
      return (
        <>
          {input('Task name')}
          {button(
            'Queue task',
            () => {
              void w.addTask(entry).then((ok) => {
                if (ok) {
                  setEntry('');
                  go('Offline');
                }
              });
            },
            w.busy || !entry.trim() || !w.session?.canWrite || !w.config.taskCapture,
          )}
        </>
      );
    case 'Search':
      return (
        <>
          {input('Search tasks')}
          {taskList(entry)}
          {label(searchTasks(w.records, entry).length + ' matches')}
        </>
      );
    case 'Offline':
      return (
        <>
          {label(w.queued.length + ' pending tasks')}
          {w.queued.map((item) => (
            <Text key={item.id} style={{ color }}>
              {item.payload.task}
            </Text>
          ))}
          {button(
            'Sync',
            () => {
              void w.sync();
            },
            w.busy,
          )}
          {button(
            'Discard pending',
            () =>
              Alert.alert('Discard pending tasks?', 'This cannot be undone.', [
                { text: 'Cancel' },
                {
                  text: 'Discard',
                  style: 'destructive',
                  onPress: () => {
                    void w.discard();
                  },
                },
              ]),
            w.busy || !w.queued.length,
          )}
        </>
      );
    case 'Inbox':
      return (
        <>
          {label('In-memory simulated notifications')}
          {w.inbox.length
            ? w.inbox.map((item, i) => (
                <Text key={i} style={{ color }}>
                  {item}
                </Text>
              ))
            : label('No messages')}
          {link('Push')}
        </>
      );
    case 'Push':
      return (
        <>
          {label('Simulation only; no OS notification is delivered.')}
          {(['register', 'test', 'revoke'] as const).map((action) => (
            <View key={action}>
              {button(
                action,
                () => {
                  void w.push(action);
                },
                w.busy || !w.session?.canWrite || !w.config.simulatedPush,
              )}
            </View>
          ))}
        </>
      );
    case 'Profile':
      return (
        <>
          {label(props.profile || w.session?.actorId || 'Member')}
          {label('Tenant: ' + w.session?.tenantId)}
          {link('EditProfile')}
          {link('Security')}
        </>
      );
    case 'EditProfile':
      return (
        <>
          {label('Local display name only')}
          {input('Display name')}
          {button(
            'Save display name',
            () => {
              props.saveProfile(entry.trim());
              go('Profile');
            },
            !entry.trim(),
          )}
        </>
      );
    case 'Settings':
      return (
        <>
          {(
            [
              'Appearance',
              'Language',
              'Accessibility',
              'Privacy',
              'Permissions',
              'Security',
              'Billing',
              'FeatureFlags',
              'Diagnostics',
              'About',
            ] as const
          ).map((id) => (
            <View key={id}>{link(id)}</View>
          ))}
          {button('Sign out', w.signOut, w.busy)}
        </>
      );
    case 'Appearance':
      return (
        <>
          {label('Current preference: ' + p.theme)}
          {(['system', 'light', 'dark'] as const).map((theme) => (
            <View key={theme}>{button(theme, () => update({ theme }))}</View>
          ))}
        </>
      );
    case 'Language':
      return (
        <>
          {label('Example greeting language: ' + p.language)}
          {button('English', () => update({ language: 'en' }))}
          {button('हिन्दी', () => update({ language: 'hi' }))}
          {label('Full translation catalog remains an integration task.')}
        </>
      );
    case 'Accessibility':
      return (
        <>
          {toggle('Larger example text', 'largeText')}
          {label(
            'Native screen-reader labels and system font scaling are supported by text controls.',
          )}
        </>
      );
    case 'Security':
      return (
        <>
          {label('Credentials remain in memory. Pending tasks use native secure storage.')}
          {label(w.session?.canWrite ? 'Write access' : 'Read-only access')}
          {button('Sign out', w.signOut, w.busy)}
        </>
      );
    case 'Permissions':
      return (
        <>
          {toggle('Notification preference (local only)', 'notifications')}
          {button('Open OS settings', () => {
            void Linking.openSettings().catch(() => Alert.alert('Settings unavailable'));
          })}
        </>
      );
    case 'Privacy':
      return (
        <>
          {label('Local consent preferences. No analytics provider is connected.')}
          {toggle('Analytics consent', 'analytics')}
        </>
      );
    case 'Billing':
      return (
        <>
          {label('Simulated plan: ' + props.subscription.plan)}
          {label('No purchase or real charge takes place.')}
          {button('Simulate subscription', () => props.bill('subscribe'))}
          {button('Simulate restore', () => props.bill('restore'))}
          {button('Simulate cancellation', () => props.bill('cancel'))}
        </>
      );
    case 'Usage':
      return (
        <>
          {label('Refreshed task count: ' + w.records.length)}
          {label('Pending sync: ' + w.queued.length)}
          {link('Billing')}
        </>
      );
    case 'FeatureFlags':
      return (
        <>
          {label('Server task capture: ' + (w.config.taskCapture ? 'enabled' : 'disabled'))}
          {label('Server simulated push: ' + (w.config.simulatedPush ? 'enabled' : 'disabled'))}
          {button(
            'Refresh server configuration',
            () => {
              void w.sync();
            },
            w.busy,
          )}
          {toggle('Experimental greeting (local flag)', 'experimental')}
          {label(p.experimental ? 'Experimental experience enabled' : 'Standard experience')}
        </>
      );
    case 'Diagnostics':
      return (
        <>
          {label('App ' + appVersion)}
          {label(
            'Network: ' + (props.online === null ? 'unknown' : props.online ? 'online' : 'offline'),
          )}
          {label('Runtime: ' + (demoEnabled ? 'debug' : 'release'))}
          {label('No tokens or personal data are displayed.')}
          {link('Offline')}
        </>
      );
    case 'Support':
      return (
        <>
          {link('Help')}
          {link('Feedback')}
          {link('Diagnostics')}
        </>
      );
    case 'Feedback':
      return (
        <>
          {input('Feedback')}
          {button(
            'Save sample feedback',
            () => {
              setEntry('');
              setSent(true);
            },
            !entry.trim(),
          )}
          {sent && label('Example acknowledged locally; nothing was transmitted or persisted.')}
        </>
      );
    case 'Help':
      return (
        <>
          {label('How do I connect? Start the local API and use an owner or viewer grant.')}
          {label('How do I sync? Open the offline queue and select Sync.')}
          {label('How do I leave? Settings → Sign out.')}
        </>
      );
    case 'About':
      return (
        <>
          {label('Saplings Mobile ' + appVersion)}
          {label('Bare React Native Community CLI starter')}
          {link('Privacy')}
        </>
      );
  }
}
