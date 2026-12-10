import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { auditMessageCatalog, parseMessageCatalog, localize } from '@saplings/uikit/i18n';
import { download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

const example = JSON.stringify(
  { greeting: 'Hello {name}', items: { other: '{count} items' } },
  null,
  2,
);

export function LocalizationStudio() {
  const [base, setBase] = useState(example);
  const [translation, setTranslation] = useState('{}');
  const [locale, setLocale] = useState('fr');
  const [key, setKey] = useState('greeting');
  const [result, setResult] = useState<ReturnType<typeof auditMessageCatalog>>();
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  function invalidate() {
    setResult(undefined);
    setPreview('');
    setError('');
  }
  function inspect(exportCatalog = false) {
    invalidate();
    try {
      const source = parseMessageCatalog(base);
      const target = parseMessageCatalog(translation);
      const tag = Intl.getCanonicalLocales(locale)[0];
      if (!tag || tag === 'en') throw Error('Choose a non-English target locale');
      const audit = auditMessageCatalog(source, target);
      setResult(audit);
      setPreview(
        localize([tag], { en: source, [tag]: target }, 'en').t(key, { name: 'Sam', count: 2 }),
      );
      if (exportCatalog) {
        if (audit.incompatible.length || audit.extra.length || audit.empty.length)
          throw Error('Resolve invalid, extra or empty translations before export.');
        download(tag + '.messages.json', target);
      }
    } catch (cause) {
      setError(message(cause));
    }
  }
  return (
    <details className="panel">
      <summary>Localization studio</summary>
      <p>Edit flat translation catalogs, validate placeholders and preview fallback locally.</p>
      <label className="field">
        English source catalog
        <textarea
          rows={6}
          value={base}
          onChange={(event) => {
            setBase(event.target.value);
            invalidate();
          }}
        />
      </label>
      <label className="field">
        Target locale
        <input
          value={locale}
          onChange={(event) => {
            setLocale(event.target.value);
            invalidate();
          }}
        />
      </label>
      <label className="field">
        Target message catalog
        <textarea
          maxLength={200000}
          aria-invalid={Boolean(error || result?.incompatible.length)}
          aria-describedby="translation-feedback"
          rows={6}
          value={translation}
          onChange={(event) => {
            setTranslation(event.target.value);
            invalidate();
          }}
        />
      </label>
      <label className="field">
        Preview message key
        <input
          value={key}
          onChange={(event) => {
            setKey(event.target.value);
            invalidate();
          }}
        />
      </label>
      <Button type="button" onClick={() => inspect()}>
        Validate translation
      </Button>
      <Button type="button" variant="outlined" onClick={() => inspect(true)}>
        Export target catalog
      </Button>
      <div id="translation-feedback">
        <FormError error={error} />
        {result && result.incompatible.length > 0 && (
          <p role="alert">Resolve placeholder mismatch before export.</p>
        )}
      </div>
      {result && (
        <div role="status">
          <p>
            {result.valid} / {result.total} messages valid
          </p>
          <p>Missing: {result.missing.join(', ') || 'None'}</p>
          <p>Extra: {result.extra.join(', ') || 'None'}</p>
          <p>Placeholder mismatch: {result.incompatible.join(', ') || 'None'}</p>
          <p>Empty: {result.empty.join(', ') || 'None'}</p>
          <p>Preview: {preview}</p>
        </div>
      )}
    </details>
  );
}
