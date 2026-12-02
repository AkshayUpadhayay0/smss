import { MasterConfig } from '../models/master.model';

/** The three status groups the API knows about (stype is a free string server-side). */
export const STATUS_TYPES = [
  { label: 'General status', value: 'general status' },
  { label: 'School plan status', value: 'school plan status' },
  { label: 'Payment status', value: 'payment status' },
];

/** The server looks Active / Inactive up BY NAME (login, school toggle, roles…), so these two are load-bearing. */
const isCoreStatus = (name: unknown) => ['active', 'inactive'].includes(String(name ?? '').trim().toLowerCase());

export const STATUS_CONFIG: MasterConfig = {
  title: 'Status',
  singular: 'status',
  subtitle: 'Manage status values used across the platform',
  icon: 'layers',
  path: 'status',
  idKey: 'sid',
  columns: [
    { key: 'sid', label: 'ID', sortable: true, width: '90px' },
    { key: 'sname', label: 'Status Name', sortable: true },
    { key: 'stypeLabel', label: 'Type', sortable: true },
    { key: 'statusName', label: 'State', sortable: true, type: 'status', width: '120px' },
  ],
  fields: [
    // Name and type are fixed once a status exists: the server looks rows up by them (and refuses a change)
    { key: 'sname', label: 'Status name', type: 'text', required: true, minLength: 2, maxLength: 250, placeholder: 'e.g. Suspended', createOnly: true, helpText: 'Cannot be changed after creation.' },
    { key: 'stype', label: 'Type', type: 'select', required: true, options: STATUS_TYPES, createOnly: true },
  ],
  filter: { key: 'stype', label: 'Type', allLabel: 'All types', labelOf: (v) => STATUS_TYPES.find((t) => t.value === v)?.label ?? String(v) },
  derive: (item) => ({ stypeLabel: STATUS_TYPES.find((t) => t.value === item['stype'])?.label ?? String(item['stype'] ?? '') }),
  deactivateWarning: (item) =>
    isCoreStatus(item['sname']) && String(item['stype'] ?? '').trim().toLowerCase() === 'general status'
      ? `"${item['sname']}" is a core status that the platform looks up by name for sign-in, school activation and roles. The server will refuse to deactivate it.`
      : null,
  formNotice: 'A status keeps its name and type once it is created: the platform finds statuses by name ("Active", "Inactive", the admission statuses). Add a new status instead of renaming one.',
};
