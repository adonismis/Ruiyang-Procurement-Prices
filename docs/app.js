const storageKey = 'ruiyang-procurement-prices-v1';
const sites = ['北部1處', '中部1處', '南部1處'];
const items = new Map(catalog.map((item) => [item.code, item]));
const currency = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const quantityFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 3 });
const bidDate = '2026-01-30';
const bidPdf = 'https://src-www.bot.com.tw/Images/File/GetFileId/3c5ac179-e61e-4ea8-998d-3f47989c4251';
const awardPdf = 'https://src-www.bot.com.tw/Images/File/GetFileId/97c5aa1a-381b-4eed-b3cc-b95f86f2a238';
const publicItems = new Map(referenceItems.map(item => [item.code, item]));
const publicRecords = referenceQuotes.map(([code, supplierId, price, sourcePage]) => ({
  code, supplier: referenceSuppliers[supplierId], price, sourcePage, date: bidDate, site: '全區',
}));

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
let publicView = true;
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

function sourceLink(label, url) {
  const link = element('a', label, 'source-link');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function rowFor({ record, index }) {
  const item = (publicView ? publicItems : items).get(record.code);
  const name = item?.name ?? record.code;
  const row = document.createElement('tr');
  const title = document.createElement('td');
  if (publicView) {
    const button = element('button', name, 'item-link');
    button.type = 'button';
    button.setAttribute('aria-label', `比較規格 ${record.code} 的報價`);
    button.addEventListener('click', () => {
      search.value = record.code;
      resetPage();
      search.focus();
    });
    title.append(button, element('span', record.code, 'source-line'),
      sourceLink(`原表第 ${record.sourcePage} 頁`, `${bidPdf}#page=${record.sourcePage}`));
  } else if (!storageAvailable || !item) {
    title.textContent = name;
  } else {
    const button = element('button', name, 'item-link');
    button.type = 'button';
    button.setAttribute('aria-label', `編輯 ${name} 的採購紀錄`);
    button.addEventListener('click', () => openEditor(index, button));
    title.append(button);
  }
  row.append(title, element('td', publicView ? item.spec : record.model || '—', 'spec-cell'),
    element('td', item?.category ?? '—'), element('td', record.supplier || '—', 'supplier-cell'),
    element('td', record.site || '—', 'date-cell'), element('td', record.date, 'date-cell'),
    element('td', priceLabel(record.price) + (publicView ? '／台' : ''), 'numeric'),
    element('td', Number.isFinite(record.quantity) ? quantityFormat.format(record.quantity) : '—', 'numeric'),
    element('td', totalLabel(record.price, record.quantity), 'numeric'));
  return row;
}

function renderComparison(filtered) {
  const box = byId('comparison');
  const selectedCodes = publicView ? new Set(filtered.map(({ record }) => record.code)) : new Set();
  box.hidden = selectedCodes.size !== 1;
  if (box.hidden) return;

  const [code] = selectedCodes;
  const item = publicItems.get(code);
  const prices = publicRecords.filter(record => record.code === code)
    .map(record => record.price).sort((a, b) => a - b);
  const middle = Math.floor(prices.length / 2);
  const median = prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2;

  box.replaceChildren(element('strong', `同一招標規格 · ${code}`),
    element('p', `投標樣本 ${prices.length} 筆，中位數 ${priceLabel(median)}／台，最低 ${priceLabel(prices[0])}，最高 ${priceLabel(prices.at(-1))}。`));
  if (item.contract) {
    const contract = element('p', `臺銀決標單價 ${priceLabel(item.award)}（含營業稅），契約單價 ${priceLabel(item.contract)}（含稅及作業服務費）。 `);
    contract.append(sourceLink('決標與契約原表', `${awardPdf}#page=${item.awardPage}`));
    box.append(contract);
  } else {
    box.append(element('p', '臺銀單價表列為廢標。'));
  }
}

function render() {
  const terms = normalized(search.value).trim().split(/\s+/).filter(Boolean);
  const source = publicView ? publicRecords : records;
  const invalidRange = fromDate.value && toDate.value && fromDate.value > toDate.value;
  const filtered = invalidRange ? [] : source.map((record, index) => ({ record, index })).filter(({ record }) => {
    const item = (publicView ? publicItems : items).get(record.code);
    const searchable = normalized([item?.name, item?.spec, item?.category, record.code, record.model, record.supplier, record.site].join(' '));
    return (!siteFilter.value || record.site === siteFilter.value)
      && (!fromDate.value || record.date >= fromDate.value)
      && (!toDate.value || record.date <= toDate.value)
      && terms.every((term) => searchable.includes(term));
  });
  if (!publicView) filtered.sort((a, b) => b.record.date.localeCompare(a.record.date) || b.index - a.index);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.min(page, pageCount);
  const offset = (page - 1) * pageSize;
  byId('entries').replaceChildren(...filtered.slice(offset, offset + pageSize).map(rowFor));
  byId('result-count').textContent = `共 ${filtered.length} 筆`;
  byId('mode-note').textContent = publicView ? '政府標案投標報價 · 點選品項查看同規格價格'
    : (storageAvailable ? '新臺幣未稅 · 紀錄儲存在此瀏覽器' : '目前無法讀取瀏覽器的採購紀錄。');
  addButton.hidden = publicView || !storageAvailable;
  renderComparison(filtered);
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
  const item = items.get(fields.code.value);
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
  fields.code.value = record.code ?? '';
  fields.model.value = record.model ?? '';
  fields.site.value = record.site ?? '';
  fields.date.value = record.date ?? taipeiDate();
  fields.price.value = record.price ?? '';
  fields.quantity.value = record.quantity ?? '';
  fields.supplier.value = record.supplier ?? '';
  fields.note.value = record.note ?? '';
  byId('dialog-title').textContent = index === null ? '新增採購紀錄' : '編輯採購紀錄';
  deleteButton.hidden = index === null;
  saveStatus.textContent = '';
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

for (const category of new Set(catalog.map((item) => item.category))) {
  const group = document.createElement('optgroup');
  group.label = category;
  for (const item of catalog.filter((entry) => entry.category === category)) {
    group.append(option(item.name + '｜' + item.spec, item.code));
  }
  fields.code.append(group);
}

for (const site of sites) fields.site.append(option(site, site));

function resetPage() {
  page = 1;
  render();
}

search.addEventListener('input', resetPage);
for (const filter of [siteFilter, fromDate, toDate]) filter.addEventListener('change', resetPage);

function switchView(showPublic) {
  publicView = showPublic;
  byId('reference-view').setAttribute('aria-pressed', String(publicView));
  byId('local-view').setAttribute('aria-pressed', String(!publicView));
  byId('source-link').hidden = !publicView;
  byId('model-column').textContent = publicView ? '規格' : '型號';
  byId('site-column').textContent = publicView ? '投標區域' : '案場';
  byId('date-column').textContent = publicView ? '開標日期' : '購買日期';
  search.placeholder = publicView ? '搜尋品項、規格或供應商' : '搜尋品項、型號或供應商';
  search.labels[0].querySelector('span').textContent = search.placeholder;
  siteFilter.labels[0].querySelector('span').textContent = publicView ? '篩選投標區域' : '篩選案場';
  siteFilter.replaceChildren(option(publicView ? '全部投標區域' : '全部案場', ''),
    ...(publicView ? ['全區'] : sites).map(site => option(site, site)));
  search.value = fromDate.value = toDate.value = '';
  resetPage();
}

byId('reference-view').addEventListener('click', () => {
  if (!publicView) switchView(true);
});

byId('local-view').addEventListener('click', () => {
  if (publicView) switchView(false);
});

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
fields.code.addEventListener('change', updateForm);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (publicView || !form.reportValidity()) return;
  const record = {
    code: fields.code.value,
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

switchView(true);
