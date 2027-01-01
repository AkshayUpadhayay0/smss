import { useState } from 'react';
import { getItems, type Item } from '../../../api/adminInventory';
import { Input } from '../../../components/Input';
import { ErrorLine, LinkButton, Muted } from '../daily/parts';
import { ListItem, useLookup } from '../people/parts';
import { Panel } from '../../../components/look/ui';
import { qty } from './rules';

const line = (i: Item) => `${i.itemCode} · ${qty(i.currentQuantity)} ${i.unitCode} in stock`;

/** Search active items by name, code or barcode (the server answers at most 20); the chosen one is shown with a Change link. */
export function ItemPicker({ value, onChange, exclude = [] }: { value: Item | null; onChange: (i: Item | null) => void; exclude?: number[] }) {
  const [q, setQ] = useState('');
  const term = q.trim();
  const list = useLookup(['inv-pick', term], () => getItems({ search: term, page: 1, pageSize: 20 }), !value);
  if (value) {
    return (
      <Panel style={{ gap: 4 }}>
        <ListItem title={value.itemName} lines={[line(value)]} />
        <LinkButton
          title="Change item"
          onPress={() => {
            setQ('');
            onChange(null);
          }}
        />
      </Panel>
    );
  }
  const items = (list.data?.items ?? []).filter((i) => !exclude.includes(i.itemId));
  return (
    <>
      <Input label="Item" placeholder="Search by name, code or barcode" value={q} onChangeText={setQ} />
      <ErrorLine error={list.error} />
      {list.data && !items.length ? <Muted>No active item matches.</Muted> : null}
      {/* a short list until something is typed, so the form below stays in reach */}
      {items.slice(0, term ? 20 : 5).map((i) => (
        <ListItem key={i.itemId} title={i.itemName} lines={[line(i)]} onPress={() => onChange(i)} />
      ))}
    </>
  );
}
