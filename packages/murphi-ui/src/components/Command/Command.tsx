import React, { useState, useEffect, useRef } from 'react';
import styled from '@emotion/styled';
import { MurphUITheme } from '../../theme/types.js';

export interface CommandItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  keywords?: string[];
  group?: string;
  disabled?: boolean;
}

export interface CommandProps {
  items: CommandItem[];
  placeholder?: string;
  emptyMessage?: string;
  className?: string;
  onSearchChange?: (query: string) => void;
  loading?: boolean;
}

const CommandContainer = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 640px;
  background-color: ${(props) => (props.theme as MurphUITheme).colors.background.paper};
  border: 1px solid ${(props) => (props.theme as MurphUITheme).colors.neutral[200]};
  border-radius: ${(props) => `${(props.theme as MurphUITheme).shape.borderRadius}px`};
  box-shadow: ${(props) => (props.theme as MurphUITheme).shadows[3]};
  overflow: hidden;
`;

const SearchInput = styled.input`
  width: 100%;
  padding: ${(props) => `${(props.theme as MurphUITheme).spacing(2)} ${(props.theme as MurphUITheme).spacing(2)}`};
  font-family: ${(props) => (props.theme as MurphUITheme).typography.fontFamily};
  font-size: ${(props) => (props.theme as MurphUITheme).typography.body1.fontSize};
  color: ${(props) => (props.theme as MurphUITheme).colors.text.primary};
  background-color: transparent;
  border: none;
  border-bottom: 1px solid ${(props) => (props.theme as MurphUITheme).colors.neutral[200]};
  outline: none;

  &::placeholder {
    color: ${(props) => (props.theme as MurphUITheme).colors.text.disabled};
  }
`;

const CommandList = styled.div`
  max-height: 400px;
  overflow-y: auto;
  padding: ${(props) => `${(props.theme as MurphUITheme).spacing(1)} 0`};
`;

const CommandItemStyled = styled.div<{ selected?: boolean }>`
  display: flex;
  align-items: center;
  gap: ${(props) => (props.theme as MurphUITheme).spacing(1.5)};
  padding: ${(props) => `${(props.theme as MurphUITheme).spacing(1.5)} ${(props.theme as MurphUITheme).spacing(2)}`};
  cursor: pointer;
  font-size: ${(props) => (props.theme as MurphUITheme).typography.body2.fontSize};
  color: ${(props) => (props.theme as MurphUITheme).colors.text.primary};
  background-color: ${(props) => {
    if (props.selected) {
      return (props.theme as MurphUITheme).colors.primary[50];
    }
    return 'transparent';
  }};
  transition: background-color 0.2s ease-in-out;

  &:hover {
    background-color: ${(props) => (props.theme as MurphUITheme).colors.neutral[50]};
  }
`;

const EmptyMessage = styled.div`
  padding: ${(props) => `${(props.theme as MurphUITheme).spacing(4)} ${(props.theme as MurphUITheme).spacing(2)}`};
  text-align: center;
  color: ${(props) => (props.theme as MurphUITheme).colors.text.secondary};
  font-size: ${(props) => (props.theme as MurphUITheme).typography.body2.fontSize};
`;

export const Command: React.FC<CommandProps> = ({
  items,
  placeholder = 'Type a command or search...',
  emptyMessage = 'No results found.',
  onSearchChange,
  loading = false,
  ...props
}) => {
  const listId = React.useId();
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredItems = items.filter((item) => {
    const searchLower = search.toLowerCase();
    const labelMatch = item.label.toLowerCase().includes(searchLower);
    const keywordMatch = item.keywords?.some((keyword) =>
      keyword.toLowerCase().includes(searchLower),
    );
    return !item.disabled && (labelMatch || keywordMatch);
  });

  useEffect(() => {
    setSelectedIndex(0);
  }, [search, items.length]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (loading) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(0, Math.min(prev + 1, filteredItems.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredItems[selectedIndex]) {
        filteredItems[selectedIndex].onSelect();
      }
    }
  };

  return (
    <CommandContainer {...props}>
      <SearchInput
        ref={inputRef}
        type="text"
        placeholder={placeholder}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          onSearchChange?.(e.target.value);
        }}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-label={placeholder}
        aria-expanded={true}
        aria-controls={listId}
        aria-activedescendant={
          !loading && filteredItems[selectedIndex] ? listId + '-' + selectedIndex : undefined
        }
        autoFocus
      />
      <CommandList id={listId} role="listbox" aria-busy={loading}>
        {loading ? (
          <EmptyMessage>Loading…</EmptyMessage>
        ) : filteredItems.length === 0 ? (
          <EmptyMessage>{emptyMessage}</EmptyMessage>
        ) : (
          filteredItems.map((item, index) => (
            <CommandItemStyled
              key={item.id}
              id={listId + '-' + index}
              role="option"
              aria-selected={index === selectedIndex}
              selected={index === selectedIndex}
              onClick={item.onSelect}
              onMouseEnter={() => setSelectedIndex(index)}
            >
              {item.icon && <span>{item.icon}</span>}
              <span>
                {item.group ? item.group + ' · ' : ''}
                {item.label}
              </span>
            </CommandItemStyled>
          ))
        )}
      </CommandList>
    </CommandContainer>
  );
};

Command.displayName = 'Command';
