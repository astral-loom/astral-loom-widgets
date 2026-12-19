import React, { useEffect, useId, useMemo, useState } from 'react';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';
import './ContractMethodSelector.css';

export interface ContractMethod {
  name: string;
  inputs: { name: string; type: string }[];
  outputs: string[];
  doc?: string;
}

export interface ContractMethodSelectorProps {
  methods: ContractMethod[];
  selectedMethod?: string;
  onSelect: (methodName: string) => void;
  className?: string;
}

function methodGroup(method: ContractMethod): 'read' | 'write' {
  if (
    /^(set|create|add|remove|delete|transfer|approve|mint|burn|initialize|upgrade|execute|withdraw|deposit|swap|invoke|claim|cancel|submit)/i.test(
      method.name,
    )
  ) {
    return 'write';
  }
  return method.outputs.length > 0 ||
    /^(get|read|query|is|has|balance|allowance|total|name|symbol|decimals|owner|admin|paused|version)/i.test(
      method.name,
    )
    ? 'read'
    : 'write';
}

function matchScore(method: ContractMethod, query: string): number | null {
  if (!query) return 0;
  const searchable = [
    method.name,
    method.doc ?? '',
    ...method.inputs.flatMap((input) => [input.name, input.type]),
    ...method.outputs,
  ]
    .join(' ')
    .toLocaleLowerCase();
  const directIndex = searchable.indexOf(query);
  if (directIndex >= 0) return 1000 - directIndex;

  let queryIndex = 0;
  let gaps = 0;
  for (const character of searchable) {
    if (character === query[queryIndex]) queryIndex += 1;
    else if (queryIndex > 0) gaps += 1;
    if (queryIndex === query.length) return 500 - gaps;
  }
  return null;
}

export function ContractMethodSelector({
  methods,
  selectedMethod,
  onSelect,
  className = '',
}: ContractMethodSelectorProps): React.ReactElement {
  const { messages } = useLoomLocale();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(() => {
    const selectedIndex = methods.findIndex((method) => method.name === selectedMethod);
    return selectedIndex >= 0 ? selectedIndex : 0;
  });
  const id = useId();

  const filteredMethods = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return methods
      .map((method, index) => ({ method, index, score: matchScore(method, normalized) }))
      .filter(
        (result): result is { method: ContractMethod; index: number; score: number } =>
          result.score !== null,
      )
      .sort((left, right) => {
        const groupOrder =
          Number(methodGroup(left.method) === 'write') -
          Number(methodGroup(right.method) === 'write');
        return groupOrder || right.score - left.score || left.index - right.index;
      })
      .map(({ method }) => method);
  }, [methods, query]);

  useEffect(() => {
    if (!selectedMethod) return;
    const selectedIndex = filteredMethods.findIndex((method) => method.name === selectedMethod);
    if (selectedIndex >= 0) setActiveIndex(selectedIndex);
  }, [filteredMethods, selectedMethod]);

  const safeActiveIndex =
    filteredMethods.length === 0 ? -1 : Math.min(activeIndex, filteredMethods.length - 1);
  const activeMethod = safeActiveIndex >= 0 ? filteredMethods[safeActiveIndex] : undefined;

  const selectActive = () => {
    if (activeMethod) onSelect(activeMethod.name);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && filteredMethods.length > 0) {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % filteredMethods.length);
    } else if (event.key === 'ArrowUp' && filteredMethods.length > 0) {
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + filteredMethods.length) % filteredMethods.length);
    } else if (event.key === 'Enter' && activeMethod) {
      event.preventDefault();
      selectActive();
    }
  };

  const renderGroup = (group: 'read' | 'write') => {
    const groupMethods = filteredMethods.filter((method) => methodGroup(method) === group);
    if (groupMethods.length === 0) return null;
    return (
      <li role="presentation" className="loom-method-group" key={group}>
        <h3 className="loom-method-group-title">
          {group === 'read' ? messages.readMethods : messages.writeMethods}
        </h3>
        <ul className="loom-method-options" role="presentation">
          {groupMethods.map((method) => {
            const index = filteredMethods.indexOf(method);
            const optionId = `${id}-option-${index}`;
            const selected = method.name === selectedMethod;
            return (
              <li
                id={optionId}
                key={method.name}
                role="option"
                aria-selected={index === safeActiveIndex}
                className={`loom-method-option ${selected ? 'loom-method-option--selected' : ''} ${index === safeActiveIndex ? 'loom-method-option--active' : ''}`.trim()}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => onSelect(method.name)}
              >
                <div className="loom-method-option-header">
                  <code>{method.name}</code>
                  <span className="loom-method-count">
                    {interpolate(messages.parameterCount, { count: method.inputs.length })}
                  </span>
                </div>
                {method.inputs.length > 0 && (
                  <div className="loom-method-params" aria-label={messages.argumentsLabel}>
                    {method.inputs.map((input, inputIndex) => (
                      <span className="loom-method-param" key={`${input.name}-${inputIndex}`}>
                        {input.name}: {input.type}
                      </span>
                    ))}
                  </div>
                )}
                <p className="loom-method-doc">{method.doc?.trim() || messages.noDescription}</p>
              </li>
            );
          })}
        </ul>
      </li>
    );
  };

  return (
    <section className={`loom-method-selector ${className}`.trim()}>
      <label className="loom-sr-only" htmlFor={`${id}-search`}>
        {messages.searchMethods}
      </label>
      <input
        id={`${id}-search`}
        className="loom-method-search"
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded="true"
        aria-controls={`${id}-listbox`}
        aria-activedescendant={activeMethod ? `${id}-option-${safeActiveIndex}` : undefined}
        aria-label={messages.searchMethods}
      />
      <ul
        className="loom-method-listbox"
        id={`${id}-listbox`}
        role="listbox"
        aria-label={messages.searchMethods}
      >
        {filteredMethods.length === 0 ? (
          <li className="loom-method-empty" role="presentation">
            {messages.noMethodsFound}
          </li>
        ) : (
          <>
            {renderGroup('read')}
            {renderGroup('write')}
          </>
        )}
      </ul>
    </section>
  );
}
