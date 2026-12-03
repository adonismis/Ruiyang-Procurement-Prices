const storageKey = 'ruiyang-procurement-prices-v1';
const currency = new Intl.NumberFormat('zh-TW', {
  style: 'currency',
  currency: 'TWD',
  currencyDisplay: 'narrowSymbol',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const sampleRecords = [
  { code: 'AC-001', date: '2025-10-08', price: 830000, supplier: '情境 A', note: '示範值' },
  { code: 'AC-001', date: '2025-03-14', price: 795000, supplier: '情境 B', note: '示範值' },
  { code: 'AC-002', date: '2025-08-01', price: 3800000, supplier: '情境 A', note: '示範值' },
  { code: 'AC-003', date: '2025-06-20', price: 1950000, supplier: '情境 B', note: '示範值' },
  { code: 'AV-007', date: '2025-09-12', price: 960, supplier: '情境 A', note: '示範值' },
  { code: 'PP-001', date: '2025-07-15', price: 510, supplier: '情境 A', note: '示範值' },
  { code: 'EL-001', date: '2025-06-19', price: 338000, supplier: '情境 B', note: '示範值' },
  { code: 'FP-006', date: '2025-04-21', price: 235, supplier: '情境 A', note: '示範值' },
  { code: 'CT-018', date: '2025-11-03', price: 145, supplier: '情境 B', note: '示範值' },
];

const byId = (id) => document.getElementById(id);
const pageSize = 12;
const categories = [...new Set(catalog.map((item) => item.category))];
const filters = byId('categories');
const search = byId('search');
const details = byId('details');
const recordForm = byId('record-form');
const saveStatus = byId('save-status');
const fromDate = byId('from-date');
const toDate = byId('to-date');
let records = [];
let storageAvailable = true;
let selectedCategory = '';
let selectedItem;
let opener;
let page = 1;
let demo = false;

try {
  records = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(records)) throw new Error('Invalid history');
} catch {
  records = [];
  storageAvailable = false;
}

function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function activeRecords() {
  return demo ? sampleRecords : records;
}

function newestFirst(entries) {
  return [...entries].reverse().sort((a, b) => b.date.localeCompare(a.date));
}

function searchable(value) {
  return value.normalize('NFKC').toLocaleLowerCase('zh-TW');
}

function createCategory(label, value, count) {
  const button = element('button', '', 'category');
  button.type = 'button';
  button.dataset.category = value;
  button.append(element('span', label), element('span', String(count)));
  button.addEventListener('click', () => {
    selectedCategory = value;
    page = 1;
    renderCatalog();
  });
  filters.append(button);
}

function renderCatalog() {
  const terms = searchable(search.value).trim().split(/\s+/).filter(Boolean);
  const matching = catalog.filter((item) => {
    const text = searchable([item.name, item.spec, item.code, item.category, item.unit].join(' '));
    return (!selectedCategory || selectedCategory === item.category) && terms.every((term) => text.includes(term));
  });
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const offset = (page - 1) * pageSize;
  const latest = new Map();
  for (const record of newestFirst(activeRecords())) {
    if (!latest.has(record.code)) latest.set(record.code, record);
  }

  byId('items').replaceChildren(...matching.slice(offset, offset + pageSize).map((item) => {
    const row = document.createElement('tr');
    const title = document.createElement('td');
    const button = element('button', item.name, 'item-link');
    button.type = 'button';
    button.dataset.code = item.code;
    button.addEventListener('click', () => openDetails(item, button));
    title.append(button, element('span', item.code, 'item-meta'));
    const record = latest.get(item.code);
    row.append(title, element('td', item.spec), element('td', item.unit),
      element('td', record ? currency.format(record.price) : '—', 'numeric'));
    return row;
  }));

  for (const button of filters.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.category === selectedCategory));
  }
  byId('empty-results').hidden = matching.length > 0;
  byId('pagination').hidden = pageCount === 1;
  byId('previous').disabled = page === 1;
  byId('next').disabled = page === pageCount;
  byId('page-number').textContent = `${page} / ${pageCount}`;
  byId('result-count').textContent = matching.length
    ? `共 ${matching.length} 項，顯示 ${offset + 1}–${Math.min(offset + pageSize, matching.length)} 項`
    : '共 0 項';
  byId('total-records-label').textContent = demo ? '示範筆數' : '已記錄筆數';
  byId('total-records').textContent = activeRecords().length;
}

function taipeiDate() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const dates = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${dates.year}-${dates.month}-${dates.day}`;
}

function openDetails(item, button) {
  selectedItem = item;
  opener = button;
  byId('item-meta').textContent = `${item.code} · ${item.category}`;
  byId('item-title').textContent = item.name;
  byId('item-spec').textContent = `${item.spec} · ${item.unit}`;
  byId('record-context').textContent = demo
    ? `虛構示範單價，NT$／${item.unit}（未稅）`
    : `NT$／${item.unit}（未稅），以目前瀏覽器的紀錄為準。`;
  fromDate.value = '';
  toDate.value = '';
  recordForm.hidden = demo || !storageAvailable;
  recordForm.reset();
  recordForm.elements.date.value = taipeiDate();
  saveStatus.textContent = '';
  renderHistory();
  details.showModal();
}

function saveRecords(nextRecords) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(nextRecords));
    records = nextRecords;
    return true;
  } catch {
    return false;
  }
}

function removeRecord(record) {
  if (!window.confirm('刪除這筆價格紀錄？')) return;
  if (saveRecords(records.filter((entry) => entry !== record))) {
    renderCatalog();
    renderHistory();
    saveStatus.textContent = '已刪除價格紀錄。';
    recordForm.elements.date.focus();
  } else {
    saveStatus.textContent = '無法儲存變更，紀錄仍保留。';
  }
}

function renderHistory() {
  const start = fromDate.value;
  const end = toDate.value;
  const entries = activeRecords().filter((entry) => entry.code === selectedItem.code);
  const invalidRange = start && end && start > end;
  const matches = invalidRange ? [] : newestFirst(entries.filter((entry) =>
    (!start || entry.date >= start) && (!end || entry.date <= end)));
  let message = `共 ${matches.length} 筆，依日期由新到舊。`;
  if (invalidRange) message = '起日須早於或等於迄日。';
  else if (!entries.length) message = demo ? '此品項沒有示範紀錄。' : '此品項尚無價格紀錄。';
  else if (!matches.length) message = '此期間沒有價格紀錄。';
  byId('history-status').textContent = message;
  byId('history-table').hidden = matches.length === 0;
  byId('action-column').hidden = demo;
  byId('history').replaceChildren(...matches.map((entry) => {
    const row = document.createElement('tr');
    row.append(element('td', entry.date), element('td', entry.supplier || '—'),
      element('td', currency.format(entry.price), 'numeric'), element('td', entry.note || '—'));
    if (!demo) {
      const action = document.createElement('td');
      const button = element('button', '刪除', 'remove');
      button.type = 'button';
      button.setAttribute('aria-label', `刪除 ${entry.date} 的價格紀錄`);
      button.addEventListener('click', () => removeRecord(entry));
      action.append(button);
      row.append(action);
    }
    return row;
  }));
}

recordForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (demo || !selectedItem || !recordForm.reportValidity()) return;
  const values = new FormData(recordForm);
  const record = {
    code: selectedItem.code,
    date: values.get('date'),
    price: Number(values.get('price')),
    supplier: values.get('supplier').trim(),
    note: values.get('note').trim(),
  };
  if (!saveRecords([...records, record])) {
    saveStatus.textContent = '無法寫入瀏覽器儲存空間，這筆紀錄尚未儲存。';
    return;
  }
  saveStatus.textContent = '已儲存價格紀錄。';
  recordForm.reset();
  recordForm.elements.date.value = record.date;
  fromDate.value = '';
  toDate.value = '';
  renderCatalog();
  renderHistory();
});

details.addEventListener('close', () => {
  const target = opener?.isConnected ? opener
    : byId('items').querySelector(`[data-code="${selectedItem.code}"]`);
  (target ?? search).focus();
});

for (const input of [fromDate, toDate]) input.addEventListener('change', renderHistory);

search.addEventListener('input', () => {
  page = 1;
  renderCatalog();
});

byId('previous').addEventListener('click', () => {
  page -= 1;
  renderCatalog();
  if (byId('previous').disabled) byId('next').focus();
});

byId('next').addEventListener('click', () => {
  page += 1;
  renderCatalog();
  if (byId('next').disabled) byId('previous').focus();
});

function updateModeNote() {
  byId('mode-note').textContent = demo
    ? '目前顯示虛構的示範價格。再次點選「示範資料」可返回採購紀錄。'
    : '點選品項查詢歷史單價或新增紀錄。' + (storageAvailable
      ? '紀錄僅儲存在目前瀏覽器。' : '目前無法讀取瀏覽器儲存空間。');
}

byId('demo-toggle').addEventListener('click', (event) => {
  demo = !demo;
  event.currentTarget.setAttribute('aria-pressed', String(demo));
  updateModeNote();
  renderCatalog();
});

byId('total-items').textContent = catalog.length;
byId('total-categories').textContent = categories.length;
createCategory('全部品項', '', catalog.length);
for (const category of categories) {
  createCategory(category, category, catalog.filter((item) => item.category === category).length);
}
updateModeNote();
renderCatalog();
