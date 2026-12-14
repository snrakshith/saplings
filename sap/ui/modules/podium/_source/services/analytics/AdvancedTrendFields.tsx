import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { Inventory } from '../miner-model.js';

type Filter = { property: string; values: string[] };
type Series = { event: string; measure: 'events' | 'subjects'; filters?: Filter[] };
const blank = (): Series => ({ event: '', measure: 'subjects', filters: [] });

export function AdvancedTrendFields({
  inventory,
  editing,
}: {
  inventory: Inventory;
  editing?: Record<string, unknown>;
}) {
  const [series, setSeries] = useState<Series[]>(() =>
    Array.isArray(editing?.series) && editing.series.length
      ? (editing.series as Series[])
      : [blank(), blank()],
  );
  const [formula, setFormula] = useState(String(editing?.formula ?? ''));
  const [expression, setExpression] = useState(String(editing?.expression ?? ''));
  const update = (index: number, next: Series) =>
    setSeries((items) => items.map((item, i) => (i === index ? next : item)));

  return (
    <section className="miner-series-builder">
      <h4>Event series</h4>
      <p>
        Select up to five event series. Filters on a series use AND between properties and OR
        between selected values. Only public dimensions configured by the application are available.
      </p>
      {series.map((item, index) => {
        const dimensions = (inventory.publicDimensions ?? []).filter(
          (dimension) => dimension.event === item.event,
        );
        const filters = item.filters ?? [];
        const updateFilter = (position: number, next: Filter) =>
          update(index, {
            ...item,
            filters: filters.map((filter, i) => (i === position ? next : filter)),
          });
        return (
          <fieldset key={index} className="miner-series-card">
            <legend>Series {String.fromCharCode(65 + index)}</legend>
            <div className="fields">
              <label className="field">
                Series {index + 1} event
                <select
                  aria-label={'Series ' + (index + 1) + ' event'}
                  required
                  value={item.event}
                  onChange={(event) =>
                    update(index, { ...item, event: event.target.value, filters: [] })
                  }
                >
                  <option value="">Select an event</option>
                  {inventory.events.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Series {index + 1} measure
                <select
                  value={item.measure}
                  onChange={(event) =>
                    update(index, { ...item, measure: event.target.value as Series['measure'] })
                  }
                >
                  <option value="events">Total events</option>
                  <option value="subjects">Distinct subjects</option>
                </select>
              </label>
            </div>
            {filters.map((filter, position) => {
              const available = dimensions.find(
                (dimension) => dimension.property === filter.property,
              );
              return (
                <div className="miner-filter" key={position}>
                  <label className="field">
                    Series {index + 1} filter {position + 1} property
                    <select
                      required
                      value={filter.property}
                      onChange={(event) =>
                        updateFilter(position, { property: event.target.value, values: [] })
                      }
                    >
                      <option value="">Select public property</option>
                      {dimensions
                        .filter(
                          (dimension) =>
                            dimension.property === filter.property ||
                            !filters.some((other) => other.property === dimension.property),
                        )
                        .map((dimension) => (
                          <option key={dimension.property}>{dimension.property}</option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    Series {index + 1} filter {position + 1} values
                    <select
                      multiple
                      required
                      value={filter.values}
                      onChange={(event) =>
                        updateFilter(position, {
                          ...filter,
                          values: Array.from(
                            event.target.selectedOptions,
                            (option) => option.value,
                          ),
                        })
                      }
                    >
                      {(available?.values ?? []).map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                  <Button
                    type="button"
                    variant="outlined"
                    onClick={() =>
                      update(index, { ...item, filters: filters.filter((_, i) => i !== position) })
                    }
                  >
                    Remove filter
                  </Button>
                </div>
              );
            })}
            <div className="actions">
              <Button
                type="button"
                variant="outlined"
                disabled={
                  filters.length >= Math.min(4, dimensions.length) ||
                  filters.some((filter) => !filter.property || !filter.values.length)
                }
                onClick={() =>
                  update(index, { ...item, filters: [...filters, { property: '', values: [] }] })
                }
              >
                Add property filter
              </Button>
              <Button
                type="button"
                variant="text"
                disabled={series.length === 1}
                onClick={() => setSeries((items) => items.filter((_, i) => i !== index))}
              >
                Remove series
              </Button>
            </div>
            {!!item.event && !dimensions.length && (
              <p className="muted">No approved property dimensions for this event.</p>
            )}
          </fieldset>
        );
      })}
      <div className="actions">
        <Button
          type="button"
          variant="outlined"
          disabled={series.length >= 5}
          onClick={() => setSeries((items) => [...items, blank()])}
        >
          Add event series
        </Button>
      </div>
      <label className="field">
        Formula (optional, two series only)
        <select
          aria-label="Formula (optional, two series only)"
          value={series.length === 2 ? formula : ''}
          disabled={series.length !== 2 || !!expression.trim()}
          onChange={(event) => setFormula(event.target.value)}
        >
          <option value="">None</option>
          <option value="sum">A + B</option>
          <option value="difference">A − B</option>
          <option value="ratio">A ÷ B</option>
        </select>
      </label>
      <label className="field">
        Custom aggregate expression
        <input
          maxLength={120}
          value={expression}
          onChange={(event) => {
            setExpression(event.target.value);
            if (event.target.value.trim()) setFormula('');
          }}
          placeholder="(A + B) / C * 100"
        />
      </label>
      <p>
        Expressions use series A–E, numeric constants, parentheses, and + − × ÷ (type * and /). No
        arbitrary SQL or property access.
      </p>
      <input type="hidden" name="expression" value={expression.trim()} />
      <p className="muted">
        A ratio with a zero denominator is undefined. Distinct-subject series are counted
        independently; summing them does not deduplicate overlap.
      </p>
      <input type="hidden" name="series" value={JSON.stringify(series)} />
      <input
        type="hidden"
        name="formula"
        value={series.length === 2 && !expression.trim() ? formula : ''}
      />
    </section>
  );
}
