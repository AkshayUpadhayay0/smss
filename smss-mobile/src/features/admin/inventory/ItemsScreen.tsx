import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminInventory';
import type { Category, Item } from '../../../api/adminInventory';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Line, Pager } from '../money/parts';
import { ListItem, OpenFile, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { PhotoEditor } from '../people/Photo';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { categoryProblem, itemProblem, money, movementLabel, qty, signed, stockLabel } from './rules';

const TYPES = [
  { value: 'CONSUMABLE' as const, label: 'Consumable (used up)' },
  { value: 'ASSET' as const, label: 'Asset (kept and returned)' },
];

/** There is no quantity field: stock changes only through Add stock, Adjustments, Issue and Return. */
function ItemForm({ item, categories, done }: { item: Item | null; categories: Category[]; done: () => void }) {
  const today = useSchoolAdminDashboard().data?.today;
  const units = useLookup(['inv-units'], api.getUnits);
  const [name, setName] = useState(item?.itemName ?? '');
  const [categoryId, setCategory] = useState<number | null>(item?.categoryId ?? null);
  const [unitId, setUnit] = useState<number | null>(item?.unitId ?? null);
  const [type, setType] = useState<Item['itemType']>(item?.itemType ?? 'CONSUMABLE');
  const [barcode, setBarcode] = useState(item?.barcode ?? '');
  const [purchase, setPurchase] = useState(item ? String(item.purchasePrice) : '');
  const [saleable, setSaleable] = useState(item?.isSaleable ?? false);
  const [selling, setSelling] = useState(item?.sellingPrice?.toString() ?? '');
  const [gst, setGst] = useState(item ? String(item.gstPercent) : '');
  const [minLevel, setMin] = useState(item ? String(item.minStockLevel) : '');
  const [expiry, setExpiry] = useState(item?.expiryDate ?? null);
  const [description, setDescription] = useState(item?.description ?? '');
  const problem = itemProblem({ name, categoryId, unitId, purchase, selling, saleable, gst, minLevel });
  const save = useAdminAction(() =>
    api.saveItem(item?.itemId ?? null, {
      itemName: name.trim(), barcode: barcode.trim() || null, description: description.trim() || null, categoryId: categoryId!, unitId: unitId!, itemType: type,
      purchasePrice: money(purchase) ?? 0, sellingPrice: selling.trim() ? money(selling) : null, isSaleable: saleable, gstPercent: money(gst) ?? 0, minStockLevel: Number(minLevel || 0), expiryDate: expiry,
    }),
  );
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Item name" maxLength={150} value={name} onChangeText={setName} />
      <Select
        label="Category"
        value={categoryId}
        onChange={setCategory}
        options={categories.filter((c) => c.isActive || c.categoryId === item?.categoryId).map((c) => ({ value: c.categoryId, label: c.categoryName }))}
        emptyText="Add a category first."
      />
      <Select label="Unit" value={unitId} onChange={setUnit} options={(units.data ?? []).map((u) => ({ value: u.unitId, label: `${u.unitName} (${u.unitCode})` }))} />
      <ErrorLine error={units.error} />
      <Select label="Type" value={type} onChange={setType} options={TYPES} />
      <Input label="Barcode (optional)" maxLength={100} value={barcode} onChangeText={setBarcode} />
      <Input label="Purchase price (₹)" keyboardType="decimal-pad" value={purchase} onChangeText={setPurchase} />
      <Toggle label="Can be sold" value={saleable} onChange={setSaleable} />
      <Input label="Selling price (₹)" keyboardType="decimal-pad" value={selling} onChangeText={setSelling} />
      <Input label="GST %" keyboardType="decimal-pad" value={gst} onChangeText={setGst} />
      <Input label="Minimum level" hint="Low stock at or below this. 0 = no alert." keyboardType="decimal-pad" value={minLevel} onChangeText={setMin} />
      {today ? <DateField label="Expiry date (optional)" value={expiry} onChange={setExpiry} initial={today} /> : null}
      {expiry ? <LinkButton title="Clear expiry date" onPress={() => setExpiry(null)} /> : null}
      <Input label="Description (optional)" multiline maxLength={2000} value={description} onChangeText={setDescription} />
      <ErrorLine error={save.error} />
      {problem && name ? <Muted>{problem}</Muted> : null}
      <Button title={item ? 'Save item' : 'Create item'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function ItemDetail({ item, canManage, edit, close }: { item: Item; canManage: boolean; edit: () => void; close: () => void }) {
  const [page, setPage] = useState(1);
  const history = useLookup(['inv-history', item.itemId, page], () => api.getMovements(item.itemId, page, 10));
  const toggle = useAdminAction(() => api.toggleItem(item.itemId));
  return (
    <>
      <Panel style={{ gap: 6 }}>
        <Text variant="heading" weight="bold">
          {item.itemName}
        </Text>
        <Muted>
          {item.itemCode} · {item.categoryName}
          {item.isActive ? '' : ' · Inactive'}
        </Muted>
        <Line label="On hand" value={`${qty(item.currentQuantity)} ${item.unitCode} (${stockLabel(item)})`} strong />
        <Line label="Minimum level" value={qty(item.minStockLevel)} />
        <Line label="Purchase price" value={inr(item.purchasePrice)} />
        {item.sellingPrice !== null ? <Line label="Selling price" value={inr(item.sellingPrice)} /> : null}
        <Line label="Stock value" value={inr(item.stockValue)} />
        {item.expiryDate ? <Line label="Expiry" value={formatFull(item.expiryDate)} /> : null}
        {item.barcode ? <Line label="Barcode" value={item.barcode} /> : null}
        {item.description ? <Muted>{item.description}</Muted> : null}
        {item.hasPhoto ? <OpenFile title="View photo" path={api.itemPhotoPath(item.itemId)} fileName={`${item.itemCode}.jpg`} /> : null}
      </Panel>
      {canManage ? (
        <>
          <Muted>Photo: PNG, JPG or WEBP, up to 2 MB.</Muted>
          <PhotoEditor hasPhoto={item.hasPhoto} upload={(f) => api.uploadItemPhoto(item.itemId, f)} remove={() => api.removeItemPhoto(item.itemId)} />
          <Button title="Edit item" variant="secondary" onPress={edit} />
          <ErrorLine error={toggle.error} />
          <Button
            title={item.isActive ? 'Deactivate' : 'Activate'}
            variant={item.isActive ? 'danger' : 'secondary'}
            loading={toggle.isPending}
            onPress={() => confirm(`${item.isActive ? 'Deactivate' : 'Activate'} ${item.itemName}?`, 'Its history is kept.', item.isActive ? 'Deactivate' : 'Activate', () => toggle.mutate(undefined))}
          />
        </>
      ) : null}
      <Text variant="heading" weight="bold">
        Stock history
      </Text>
      <QueryState loading={history.isPending} error={history.error} onRetry={() => void history.refetch()} empty={history.data?.items.length ? null : { title: 'No stock has moved yet.' }}>
        {history.data?.items.map((m) => (
          <ListItem
            key={m.movementId}
            title={movementLabel(m.movementType, m.reasonCode)}
            lines={[`${formatFull(m.createdAt.slice(0, 10))}${m.createdByName ? ` · ${m.createdByName}` : ''}`, m.remarks, `Balance ${qty(m.quantityAfter)} ${m.unitCode}`]}
            right={signed(m.quantityChange)}
          />
        ))}
        <Pager page={page} size={10} total={history.data?.totalCount ?? 0} onPage={setPage} />
      </QueryState>
      <Button title="Back to items" variant="ghost" onPress={close} />
    </>
  );
}

function CategoryForm({ category, done }: { category: Category | null; done: () => void }) {
  const [name, setName] = useState(category?.categoryName ?? '');
  const [code, setCode] = useState(category?.categoryCode ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const problem = categoryProblem(name, code);
  const save = useAdminAction(() => api.saveCategory(category?.categoryId ?? null, { categoryName: name.trim(), categoryCode: code.trim(), description: description.trim() || null }));
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Category name" maxLength={100} value={name} onChangeText={setName} />
      <Input label="Category code" hint="e.g. STA. Unique in your school." maxLength={30} autoCapitalize="characters" value={code} onChangeText={setCode} />
      <Input label="Description (optional)" multiline maxLength={1000} value={description} onChangeText={setDescription} />
      <ErrorLine error={save.error} />
      {problem && name && code ? <Muted>{problem}</Muted> : null}
      <Button title={category ? 'Save category' : 'Create category'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

const STOCK = [
  { value: '', label: 'All stock levels' },
  { value: 'low', label: 'Low stock' },
  { value: 'expiring', label: 'Expiring soon' },
];
const STATUS = [
  { value: 'active' as const, label: 'Active' },
  { value: 'inactive' as const, label: 'Inactive' },
  { value: 'all' as const, label: 'All' },
];

export function AdminInventoryItems() {
  const [view, setView] = useState<'items' | 'categories'>('items');
  const [search, setSearch] = useState('');
  const [categoryId, setCategory] = useState(0);
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const [stock, setStock] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpen] = useState<number | null>(null);
  const [form, setForm] = useState<{ item: Item | null } | null>(null);
  const [categoryForm, setCategoryForm] = useState<{ category: Category | null } | null>(null);
  const close = useCallback(() => {
    if (form) setForm(null);
    else if (categoryForm) setCategoryForm(null);
    else setOpen(null);
  }, [form, categoryForm]);
  useCloseOnBack(!!form || !!categoryForm || openId !== null, close);

  const categories = useLookup(['inv-categories'], api.getCategories);
  const list = useLookup(['inv-items', search.trim(), categoryId, status, stock, page], () =>
    api.getItems({ search: search.trim(), categoryId: categoryId || undefined, status, lowStock: stock === 'low', expiring: stock === 'expiring', page, pageSize: 20 }),
  );
  const toggle = useAdminAction((id: number) => api.toggleCategory(id));
  const canManage = !!list.data?.canManage;
  // the open item stays readable while its page is read again, or after it leaves the filtered list
  const [opened, setOpened] = useState<Item | null>(null);
  const current = list.data?.items.find((i) => i.itemId === openId) ?? opened;
  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <AppScreen header={<PageHeader back title="Items" subtitle="What the store keeps" />} onRefresh={() => void Promise.all([list.refetch(), categories.refetch()])} refreshing={list.isRefetching}>
      {form ? (
        <ItemForm item={form.item} categories={categories.data?.items ?? []} done={() => setForm(null)} />
      ) : openId !== null && current ? (
        <ItemDetail item={current} canManage={canManage} edit={() => setForm({ item: current })} close={() => setOpen(null)} />
      ) : categoryForm ? (
        <CategoryForm category={categoryForm.category} done={() => setCategoryForm(null)} />
      ) : (
        <>
          <Segmented options={[{ value: 'items', label: 'Items' }, { value: 'categories', label: 'Categories' }]} value={view} onChange={setView} />
          {view === 'items' ? (
            <>
              {canManage ? <Button title="Add item" icon="plus" onPress={() => setForm({ item: null })} /> : null}
              <Input label="Search" placeholder="Name, code or barcode" value={search} onChangeText={filter(setSearch)} />
              <Select label="Category" value={categoryId} onChange={filter(setCategory)} options={[{ value: 0, label: 'All categories' }, ...(categories.data?.items ?? []).map((c) => ({ value: c.categoryId, label: c.categoryName }))]} />
              <Select label="Status" value={status} onChange={filter(setStatus)} options={STATUS} />
              <Select label="Stock level" value={stock} onChange={filter(setStock)} options={STOCK} />
              <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length ? null : { title: 'No items match.' }}>
                {list.data?.items.map((i) => (
                  <ListItem
                    key={i.itemId}
                    title={i.itemName}
                    lines={[`${i.itemCode} · ${i.categoryName}`, `${qty(i.currentQuantity)} ${i.unitCode} · ${stockLabel(i)}${i.isActive ? '' : ' · Inactive'}`]}
                    onPress={() => {
                      setOpened(i);
                      setOpen(i.itemId);
                    }}
                  />
                ))}
                <Pager page={page} size={20} total={list.data?.totalCount ?? 0} onPage={setPage} />
              </QueryState>
            </>
          ) : (
            <>
              {categories.data?.canManage ? <Button title="Add category" icon="plus" onPress={() => setCategoryForm({ category: null })} /> : null}
              <ErrorLine error={toggle.error} />
              <QueryState loading={categories.isPending} error={categories.error} onRetry={() => void categories.refetch()} empty={categories.data?.items.length ? null : { title: 'No categories yet.' }}>
                {categories.data?.items.map((c) => (
                  <View key={c.categoryId} style={{ gap: 2 }}>
                    <ListItem title={c.categoryName} lines={[`${c.categoryCode} · ${c.itemCount} item(s)${c.isActive ? '' : ' · Inactive'}`, c.description]} />
                    {categories.data.canManage ? (
                      <View style={{ flexDirection: 'row', gap: 18 }}>
                        <LinkButton title="Edit" onPress={() => setCategoryForm({ category: c })} />
                        <LinkButton
                          title={c.isActive ? 'Deactivate' : 'Activate'}
                          disabled={toggle.isPending}
                          onPress={() => confirm(`${c.isActive ? 'Deactivate' : 'Activate'} ${c.categoryName}?`, 'Nothing is deleted.', c.isActive ? 'Deactivate' : 'Activate', () => toggle.mutate(c.categoryId))}
                        />
                      </View>
                    ) : null}
                  </View>
                ))}
              </QueryState>
            </>
          )}
        </>
      )}
    </AppScreen>
  );
}
