const storageKey = 'ruiyang-procurement-prices-v1';
const sites = ['北區1處', '中區1處', '南區1處'];
const items = new Map(catalog.map((item) => [item.code, item]));
const currency = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const quantityFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 3 });
const publicRecords = Array.from({ length: 1600 }, (_, index) => {
  const item = catalog[index % catalog.length];
  const round = Math.floor(index / catalog.length);
  const date = new Date(Date.UTC(2023, 0, 1 + (index * 17 % 1400)));
  return {
    code: item.code,
    model: item.spec,
    supplier: `範例供應商${String(index % 24 + 1).padStart(2, '0')}`,
    site: sites[(index + round) % sites.length],
    date: date.toISOString().slice(0, 10),
    price: Math.round((100 + (index % 150) * 97) * (0.85 + (round % 7) * 0.05)),
    quantity: 1 + (index * 7 % 30),
  };
});

const byId = (id) => document.getElementById(id);
const search = byId('search');
const siteFilter = byId('site-filter');
const fromDate = byId('from-date');
const toDate = byId('to-date');
const dialog = byId('record-dialog');
const form = byId('record-form');
const fields = form.elements;
const addButton = byId('add-record');
const saveStatus = byId('save-status');
const deleteButton = byId('remove-record');
const pageSize = 15;
let records = [];
let storedValue = null;
let storageAvailable = true;

let page = 1;
let editedIndex = null;
let opener;

try {
  storedValue = localStorage.getItem(storageKey);
  const savedRecords = JSON.parse(storedValue ?? '[]');
  if (!Array.isArray(savedRecords)) throw new Error('Invalid record list');
  records = savedRecords;
} catch {
  storageAvailable = false;
}

function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function normalized(value) {
  return value.normalize('NFKC').toLocaleLowerCase('zh-TW');
}

function priceLabel(price) {
  return Number.isFinite(price) ? 'NT$ ' + currency.format(price) : '—';
}

function totalLabel(price, quantity) {
  if (!(price > 0 && quantity > 0)) return '—';
  const cents = BigInt(Math.round(price * 100));
  const thousandths = BigInt(Math.round(quantity * 1000));
  const total = (cents * thousandths + 500n) / 1000n;
  const dollars = total / 100n;
  const fraction = String(total % 100n).padStart(2, '0').replace(/0+$/, '');
  return 'NT$ ' + currency.format(dollars) + (fraction ? '.' + fraction : '');
}

function rowFor({ record, index }) {
  const item = items.get(record.code);
  const name = record.itemName || item?.name || record.code;
  const row = document.createElement('tr');
  const title = document.createElement('td');
  if (index === null || !storageAvailable) {
    title.textContent = name;
  } else {
    const button = element('button', name, 'item-link');
    button.type = 'button';
    button.setAttribute('aria-label', `編輯 ${name} 的採購紀錄`);
    button.addEventListener('click', () => openEditor(index, button));
    title.append(button);
  }
  row.append(title, element('td', record.model || '—', 'spec-cell'),
    element('td', item?.category ?? '—'), element('td', record.supplier || '—', 'supplier-cell'),
    element('td', record.site || '—', 'date-cell'), element('td', record.date, 'date-cell'),
    element('td', priceLabel(record.price), 'numeric'),
    element('td', Number.isFinite(record.quantity) ? quantityFormat.format(record.quantity) : '—', 'numeric'),
    element('td', totalLabel(record.price, record.quantity), 'numeric'));
  return row;
}

function render() {
  const terms = normalized(search.value).trim().split(/\s+/).filter(Boolean);
  const source = [...records.map((record, index) => ({ record, index })), ...publicRecords.map(record => ({ record, index: null }))];
  const invalidRange = fromDate.value && toDate.value && fromDate.value > toDate.value;
  const filtered = invalidRange ? [] : source.filter(({ record }) => {
    const item = items.get(record.code);
    const searchable = normalized([record.itemName, item?.name, item?.spec, item?.category, record.code, record.model, record.supplier, record.site].join(' '));
    return (!siteFilter.value || (({ '北部1處': '北區1處', '中部1處': '中區1處', '南部1處': '南區1處' })[record.site] ?? record.site) === siteFilter.value)
      && (!fromDate.value || record.date >= fromDate.value)
      && (!toDate.value || record.date <= toDate.value)
      && terms.every((term) => searchable.includes(term));
  });


  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.min(page, pageCount);
  const offset = (page - 1) * pageSize;
  byId('entries').replaceChildren(...filtered.slice(offset, offset + pageSize).map(rowFor));
  byId('result-count').textContent = `共 ${filtered.length} 筆`;
  byId('mode-note').textContent = '範例資料 · 虛構價格，供操作測試。新增紀錄儲存在此瀏覽器。';
  addButton.hidden = !storageAvailable;
  const empty = byId('empty-results');
  empty.hidden = filtered.length > 0;
  if (invalidRange) empty.textContent = '起日須早於或等於迄日。';
  else if (source.length) empty.textContent = '找不到符合條件的採購紀錄。';
  else empty.textContent = storageAvailable ? '目前沒有採購紀錄。可點選「新增紀錄」開始登錄。' : '採購紀錄暫時無法顯示。';
  byId('pagination').hidden = pageCount === 1;
  byId('previous').disabled = page === 1;
  byId('next').disabled = page === pageCount;
  byId('page-number').textContent = `${page} / ${pageCount}`;
}

function option(text, value) {
  const node = element('option', text);
  node.value = value;
  return node;
}

function taipeiDate() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function updateForm() {
  const item = catalog.find(entry => normalized(entry.name) === normalized(fields.itemName.value.trim()));
  const spec = byId('item-spec');
  spec.hidden = !item;
  spec.textContent = item ? `${item.category} · 參考規格 ${item.spec} · 計價單位 ${item.unit}` : '';
  byId('form-total').value = fields.price.validity.valid && fields.quantity.validity.valid
    ? totalLabel(fields.price.valueAsNumber, fields.quantity.valueAsNumber) : '—';
}

function openEditor(index, button) {
  opener = button;
  editedIndex = index;
  const record = index === null ? {} : records[index];
  form.reset();
  fields.itemName.value = record.itemName || items.get(record.code)?.name || '';
  fields.model.value = record.model ?? '';
  fields.site.value = ({ '北部1處': '北區1處', '中部1處': '中區1處', '南部1處': '南區1處' })[record.site] ?? record.site ?? '';
  fields.date.value = record.date ?? taipeiDate();
  fields.price.value = record.price ?? '';
  fields.quantity.value = record.quantity ?? '';
  fields.supplier.value = record.supplier ?? '';
  fields.note.value = record.note ?? '';
  byId('dialog-title').textContent = index === null ? '新增採購紀錄' : '編輯採購紀錄';
  deleteButton.hidden = index === null;
  saveStatus.textContent = '';
  updateSuggestions();
  updateForm();
  dialog.showModal();
}

function save(nextRecords) {
  try {
    if (localStorage.getItem(storageKey) !== storedValue) {
      saveStatus.textContent = '另一個分頁已更新紀錄。請重新整理後再儲存。';
      return;
    }
    const nextValue = JSON.stringify(nextRecords);
    localStorage.setItem(storageKey, nextValue);
    storedValue = nextValue;
    records = nextRecords;
  } catch {
    saveStatus.textContent = '目前無法寫入瀏覽器儲存空間，這次變更尚未儲存。';
    return;
  }
  dialog.close();
  render();
  if (!opener?.isConnected) addButton.focus();
}

function updateSuggestions() {
  const history = [...publicRecords, ...records];
  const itemName = normalized(fields.itemName.value.trim());
  const values = {
    'item-options': [...catalog.map(item => item.name), ...records.map(record => record.itemName || items.get(record.code)?.name)],
    'model-options': history.filter(record => normalized(record.itemName || items.get(record.code)?.name || '') === itemName).map(record => record.model),
    'site-options': [...sites, ...records.map(record => record.site)],
    'supplier-options': history.map(record => record.supplier),
  };
  for (const [id, entries] of Object.entries(values)) {
    byId(id).replaceChildren(...[...new Set(entries.filter(Boolean))].map(value => option(value, value)));
  }
}

siteFilter.replaceChildren(option('全部場區', ''), ...sites.map(site => option(site, site)));

function resetPage() {
  page = 1;
  render();
}

search.addEventListener('input', resetPage);
for (const filter of [siteFilter, fromDate, toDate]) filter.addEventListener('change', resetPage);

byId('previous').addEventListener('click', () => {
  page -= 1;
  render();
  if (byId('previous').disabled) byId('next').focus();
});

byId('next').addEventListener('click', () => {
  page += 1;
  render();
  if (byId('next').disabled) byId('previous').focus();
});

addButton.addEventListener('click', () => openEditor(null, addButton));
form.addEventListener('input', updateForm);
fields.itemName.addEventListener('input', updateSuggestions);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const record = {
    code: catalog.find(item => normalized(item.name) === normalized(fields.itemName.value.trim()))?.code || '',
    itemName: fields.itemName.value.trim(),
    model: fields.model.value.trim(),
    site: fields.site.value,
    date: fields.date.value,
    price: fields.price.valueAsNumber,
    quantity: fields.quantity.valueAsNumber,
    supplier: fields.supplier.value.trim(),
    note: fields.note.value.trim(),
  };
  const nextRecords = [...records];
  if (editedIndex === null) nextRecords.push(record);
  else nextRecords[editedIndex] = record;
  save(nextRecords);
});

deleteButton.addEventListener('click', () => {
  if (editedIndex !== null && window.confirm('刪除這筆採購紀錄？')) {
    save(records.filter((_, index) => index !== editedIndex));
  }
});

render();
