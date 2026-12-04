import React from 'react';
import { PageHeader, Accordion, Typography } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function HelpScreen(_props: ScreenProps) {
  const { data } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Help and FAQ" description="Find answers about your workspace." />
      {data.faq.map((item) => (
        <Accordion key={item.question} title={item.question}>
          <Typography>{item.answer}</Typography>
        </Accordion>
      ))}
    </>
  );
}
