import React from 'react';
import { PageHeader, Card, RadioGroup, Typography } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import { createTranslator } from '@saplings/uikit/i18n';
import type { ScreenProps } from '../../navigation/types';

export function LanguageScreen(_props: ScreenProps) {
  const { data, update } = useLocalWorkspace();
  const translate = createTranslator(
    data.preferences.language,
    data.preferences.language === 'hi' ? { greeting: 'स्वागत है' } : {},
    { greeting: 'Welcome' },
  );
  return (
    <>
      <PageHeader title="Language" description="Choose your preferred language." />
      <Card gap={2}>
        <RadioGroup
          value={data.preferences.language}
          options={[
            { label: 'English', value: 'en' },
            { label: 'हिन्दी', value: 'hi' },
          ]}
          onChange={(language) => {
            void update((d) => ({ ...d, preferences: { ...d.preferences, language } }));
          }}
        />
        <Typography>{translate('greeting')}</Typography>
        <Typography color="muted">
          The greeting is localized. Other screens currently use English.
        </Typography>
      </Card>
    </>
  );
}
