import './style.css';
import { drawChart } from './chart.js';
import {
  availableValues, cellText, chartGroups, dateKey, display, editedValue, exportRows,
  loadWorkbook, numeric, visibleRows,
} from './model.js';

const icons = {
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M10 9v11"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  upload: '<path d="M12 16V4M8 8l4-4 4 4M4 16v4h16v-4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
  chart: '<path d="M4 5v15h16M8 16v-4m5 4V8m5 8v-6"/>',
  line: '<path d="M4 5v15h16M7 15l4-5 3 2 5-6"/>',
  edit: '<path d="m13 6 5 5M5 19l1-5L16 4a2.8 2.8 0 0 1 4 4L10 18z"/>',
};

function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

const element = id => document.getElementById(id);
for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon);

const groupLimit = 12;
const filterLimit = 120;
let workbook;
let sheet;
let rows = [];
let filters = new Map();
let page = 0;
let pageSize = element('page-size').valueAsNumber;
let chartType = 'bar';
let chart;
let filterDraft;
let toastTimer;

function selectOptions(select, items) {
  select.replaceChildren(...items.map(([value, label]) => new Option(label, value)));
}

function notify(message) {
  element('toast').textContent = message;
  element('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element('toast').hidden = true; }, 2800);
}

function setError(message) {
  element('error').textContent = message;
  element('error').hidden = !message;
}

function renderWorkbook() {
  element('file-name').textContent = workbook.name;
  element('empty-workspace').hidden = true;
  for (const id of ['file-card', 'boards', 'editing-tip', 'export-actions']) element(id).hidden = false;
  selectOptions(element('sheet-select'), workbook.sheets.map((item, index) => [index, item.name]));
  const selected = workbook.sheets.findIndex(item => item.headers.length);
  element('sheet-select').value = String(selected);
  selectSheet(selected);
}

function selectSheet(index) {
  closeFilter();
  sheet = workbook.sheets[index];
  filters = new Map();
  page = 0;
  element('search').value = '';
  element('file-detail').textContent = `${display(sheet.rows.length)} แถว · ${display(sheet.headers.length)} คอลัมน์`;
  const columns = sheet.headers.map((header, column) => [column, header]);
  selectOptions(element('category'), columns);
  const textColumn = columns.find(([column]) => sheet.rows.some(row => {
    const value = row.values[column];
    return value != null && numeric(value) == null;
  }));
  if (textColumn) element('category').value = String(textColumn[0]);
  element('metric').replaceChildren();
  renderChartControls();
  renderTableHead();
  render();
}

function renderChartControls() {
  const select = element('metric');
  const previous = select.value;
  const numericColumns = new Set();
  for (const row of sheet.rows) {
    row.values.forEach((value, column) => {
      if (!numericColumns.has(column) && numeric(value) != null) numericColumns.add(column);
    });
  }
  const metrics = [...numericColumns].sort((a, b) => a - b).map(column => [column, `ผลรวม ${sheet.headers[column]}`]);
  selectOptions(select, [[-1, 'จำนวนแถว'], ...metrics]);
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
  else if (metrics.length) select.value = String(metrics[0][0]);
  select.disabled = !sheet.headers.length;
  element('category').disabled = !sheet.headers.length;
}

function renderTableHead() {
  const row = document.createElement('tr');
  element('table-head').replaceChildren(row);
  const number = document.createElement('th');
  number.scope = 'col';
  number.className = 'row-number';
  number.textContent = '#';
  row.append(number);
  sheet.headers.forEach((title, column) => {
    const cell = document.createElement('th');
    cell.scope = 'col';
    const content = document.createElement('div');
    content.className = 'column-heading';
    const label = document.createElement('span');
    label.textContent = title;
    label.title = title;
    const button = document.createElement('button');
    button.className = 'column-filter';
    button.dataset.column = column;
    button.type = 'button';
    button.innerHTML = icon('filter');
    button.setAttribute('aria-label', `กรอง ${title}`);
    button.setAttribute('aria-controls', 'filter-popover');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => openFilter(column, button));
    content.append(label, button);
    cell.append(content);
    row.append(cell);
  });
}

function render() {
  rows = visibleRows(sheet.rows, element('search').value, filters);
  renderPage();
  element('clear-filters').hidden = filters.size === 0;
  element('export-button').disabled = !sheet.headers.length;
  for (const button of element('table-head').querySelectorAll('.column-filter')) {
    button.classList.toggle('is-active', filters.has(Number(button.dataset.column)));
  }
  renderChart();
}

function renderPage() {
  const maxPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  page = Math.min(page, maxPage);
  const start = page * pageSize;
  const end = Math.min(start + pageSize, rows.length);
  element('previous').disabled = page === 0;
  element('next').disabled = page === maxPage;
  element('page-status').textContent = `${page + 1} / ${maxPage + 1}`;
  const range = rows.length ? `${display(start + 1)}–${display(end)}` : '0';
  element('row-status').textContent = `แสดง ${range} จาก ${display(rows.length)} แถว`;
  renderRows(rows.slice(start, end));
}

function renderRows(pageRows) {
  const body = element('table-body');
  body.replaceChildren();
  if (!pageRows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = sheet.headers.length + 1;
    cell.className = 'empty-rows';
    cell.textContent = sheet.rows.length ? 'ไม่พบแถวที่ตรงกับตัวกรอง' : 'ชีตนี้ไม่มีแถวข้อมูล';
    return;
  }
  for (const record of pageRows) {
    const row = body.insertRow();
    row.dataset.row = String(record.number);
    const number = document.createElement('th');
    number.scope = 'row';
    number.className = 'row-number';
    number.textContent = record.number;
    row.append(number);
    sheet.headers.forEach((header, column) => {
      const cell = row.insertCell();
      const value = record.values[column];
      cell.tabIndex = 0;
      cell.dataset.column = String(column);
      cell.textContent = display(value);
      cell.title = display(value);
      cell.classList.toggle('numeric', numeric(value) != null);
      cell.addEventListener('dblclick', () => editCell(cell, record, column, header));
      cell.addEventListener('keydown', event => {
        if (event.target === cell && (event.key === 'Enter' || event.key === 'F2')) {
          event.preventDefault();
          editCell(cell, record, column, header);
        }
      });
    });
  }
}

function goToPage(index) {
  closeFilter();
  page = index;
  renderPage();
  element('table-scroll').scrollTop = 0;
}

function changePageSize(input) {
  const size = input.valueAsNumber;
  if (!Number.isSafeInteger(size) || size < 1) {
    input.value = String(pageSize);
    return;
  }
  const firstRow = page * pageSize;
  pageSize = size;
  goToPage(Math.floor(firstRow / pageSize));
}

function editCell(cell, row, column, header) {
  if (cell.querySelector('input')) return;
  const original = row.values[column];
  const input = document.createElement('input');
  input.value = cellText(original);
  input.className = 'cell-input';
  input.setAttribute('aria-label', `แก้ไข ${header} แถว ${row.number}`);
  cell.replaceChildren(input);
  cell.classList.add('editing');
  let finished = false;
  const finish = (save, refocus) => {
    if (finished) return;
    finished = true;
    const value = save ? editedValue(input.value, original) : original;
    cell.classList.remove('editing');
    cell.textContent = display(value);
    if (value !== original) {
      row.values[column] = value;
      renderChartControls();
      render();
      notify('บันทึกการแก้ไขในชีตแล้ว');
    }
    if (refocus) {
      const target = element('table-body').querySelector(`[data-row="${row.number}"] [data-column="${column}"]`);
      (target ?? element('search')).focus();
    }
  };
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    finish(event.key === 'Enter', true);
  });
  input.addEventListener('blur', () => finish(true, false), { once: true });
  input.focus();
  input.select();
}

function renderChart() {
  const category = Number(element('category').value);
  const metric = Number(element('metric').value);
  const title = element('metric').selectedOptions[0]?.textContent ?? '';
  const groups = sheet.headers.length ? chartGroups(rows, category, metric) : [];
  element('graph-label').textContent = groups.length ? `${title} · ${sheet.headers[category]}` : '';
  element('chart').hidden = !groups.length;
  element('empty-chart').hidden = Boolean(groups.length);
  element('download-graph').disabled = !groups.length;
  element('chart-detail').textContent = groups.length > groupLimit
    ? `แสดง ${groupLimit} จาก ${display(groups.length)} หมวดหมู่`
    : `อิงข้อมูล ${display(rows.length)} แถวจากทุกหน้า`;
  if (chart) chart.destroy();
  chart = groups.length
    ? drawChart(element('chart'), chartType, groups.slice(0, groupLimit), title, element('chart-color').value)
    : undefined;
  element('chart').setAttribute('aria-label', `${title} ${groups.slice(0, groupLimit).map(group => `${group.label} ${display(group.value)}`).join(' · ')}`);
}

function changeChartSize(input) {
  if (!input.reportValidity()) return;
  const { style } = element('graph-panel');
  const property = `--${input.id}`;
  if (input.value) style.setProperty(property, `${input.valueAsNumber}px`);
  else style.removeProperty(property);
  chart?.resize();
}

function closeFilter(refocus = false) {
  if (!filterDraft) return;
  const { button } = filterDraft;
  button.setAttribute('aria-expanded', 'false');
  element('filter-popover').hidden = true;
  filterDraft = undefined;
  if (refocus) button.focus();
}

function positionFilter() {
  if (!filterDraft) return;
  const anchor = filterDraft.button.getBoundingClientRect();
  const grid = element('table-scroll').getBoundingClientRect();
  if (anchor.right <= grid.left || anchor.left >= grid.right || anchor.bottom < 0 || anchor.top > window.innerHeight) {
    closeFilter();
    return;
  }
  const popover = element('filter-popover');
  const maxLeft = window.innerWidth - popover.offsetWidth - 10;
  popover.style.left = `${Math.max(10, Math.min(anchor.right - popover.offsetWidth, maxLeft))}px`;
  const maxTop = window.innerHeight - popover.offsetHeight - 10;
  popover.style.top = `${Math.max(10, Math.min(anchor.bottom + 7, maxTop))}px`;
}

function openFilter(column, button) {
  if (filterDraft?.column === column) {
    closeFilter(true);
    return;
  }
  closeFilter();
  const values = availableValues(sheet.rows, column);
  const previous = filters.get(column);
  filterDraft = { column, button, values, selected: new Set(previous?.selected ?? values) };
  element('filter-title').textContent = `กรอง ${sheet.headers[column]}`;
  element('filter-search').value = '';
  element('date-range').hidden = !previous?.from && !previous?.to && !sheet.rows.some(row => dateKey(row.values[column]));
  element('date-from').value = previous?.from ?? '';
  element('date-to').value = previous?.to ?? '';
  element('date-error').hidden = true;
  element('filter-popover').hidden = false;
  button.setAttribute('aria-expanded', 'true');
  renderFilterOptions();
  element('filter-search').focus({ preventScroll: true });
}

function filterCheckbox(label) {
  const wrapper = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  const text = document.createElement('span');
  text.textContent = label;
  wrapper.append(checkbox, text);
  return { wrapper, checkbox };
}

function renderFilterOptions() {
  const { values, selected } = filterDraft;
  const query = element('filter-search').value.trim().toLocaleLowerCase();
  const matches = values.filter(value => (value || '(ว่าง)').toLocaleLowerCase().includes(query));
  const list = element('filter-options');
  list.replaceChildren();
  const all = filterCheckbox(query ? 'เลือกค่าที่ค้นพบทั้งหมด' : 'เลือกทั้งหมด');
  all.wrapper.classList.add('select-all');
  all.checkbox.disabled = !matches.length;
  const entries = matches.slice(0, filterLimit).map(value => ({ value, ...filterCheckbox(value || '(ว่าง)') }));
  function syncAll() {
    const count = matches.reduce((sum, value) => sum + Number(selected.has(value)), 0);
    all.checkbox.checked = count > 0 && count === matches.length;
    all.checkbox.indeterminate = count > 0 && count < matches.length;
  }
  all.checkbox.addEventListener('change', () => {
    const checked = all.checkbox.checked;
    for (const value of matches) {
      if (checked) selected.add(value);
      else selected.delete(value);
    }
    for (const entry of entries) entry.checkbox.checked = checked;
  });
  list.append(all.wrapper);
  for (const { value, wrapper, checkbox } of entries) {
    checkbox.checked = selected.has(value);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(value);
      else selected.delete(value);
      syncAll();
    });
    list.append(wrapper);
  }
  if (!matches.length || matches.length > filterLimit) {
    const detail = document.createElement('p');
    detail.textContent = matches.length ? `แสดง ${filterLimit} จาก ${display(matches.length)} ค่า ใช้การค้นหาเพื่อดูเพิ่มเติม` : 'ไม่พบค่า';
    list.append(detail);
  }
  syncAll();
  positionFilter();
}

function applyFilter(reset) {
  const { selected, values, column } = filterDraft;
  const from = element('date-from').value;
  const to = element('date-to').value;
  const restrictValues = values.some(value => !selected.has(value));
  if (!reset && from && to && from > to) {
    element('date-error').hidden = false;
    positionFilter();
    return;
  }
  if (reset || (!restrictValues && !from && !to)) filters.delete(column);
  else filters.set(column, { selected: restrictValues ? selected : null, from, to });
  closeFilter(true);
  page = 0;
  render();
}

async function upload(file) {
  if (!file) return;
  const openButton = element('open-button');
  if (openButton.disabled) return;
  setError('');
  closeFilter();
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
    setError('รองรับไฟล์ .xlsx, .xls และ .csv');
    return;
  }
  openButton.disabled = true;
  const dropZone = activeDropZone();
  dropZone.setAttribute('aria-busy', 'true');
  try {
    const buffer = await file.arrayBuffer();
    workbook = loadWorkbook(file.name, buffer);
    renderWorkbook();
    notify(`เปิด ${file.name} แล้ว`);
  } catch {
    setError('เปิดไฟล์ไม่ได้ ตรวจสอบว่าไฟล์มีข้อมูลและเปิดได้ใน Excel');
  } finally {
    openButton.disabled = false;
    dropZone.removeAttribute('aria-busy');
  }
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toggleExport(open, refocus = false) {
  element('export-menu').hidden = !open;
  element('export-button').setAttribute('aria-expanded', String(open));
  if (open) element('export-xlsx').focus();
  else if (refocus) element('export-button').focus();
}

function exportData(format) {
  try {
    download(exportRows(sheet, rows, format), `${workbook.name.replace(/\.[^.]+$/, '')}-export.${format}`);
    notify(`ส่งออก ${display(rows.length)} แถวแล้ว`);
  } catch {
    setError('ส่งออกข้อมูลไม่ได้');
  }
  toggleExport(false, true);
}

element('open-button').addEventListener('click', () => element('file-input').click());
element('file-input').addEventListener('change', event => {
  upload(event.target.files[0]);
  event.target.value = '';
});
element('sheet-select').addEventListener('change', event => selectSheet(Number(event.target.value)));
element('search').addEventListener('input', () => { page = 0; render(); });
element('clear-filters').addEventListener('click', () => { filters.clear(); page = 0; render(); });
element('previous').addEventListener('click', () => goToPage(page - 1));
element('next').addEventListener('click', () => goToPage(page + 1));
element('page-size').addEventListener('change', event => changePageSize(event.target));
element('category').addEventListener('change', renderChart);
element('metric').addEventListener('change', renderChart);
for (const id of ['chart-width', 'chart-height']) {
  element(id).addEventListener('change', event => changeChartSize(event.target));
}
element('chart-color').addEventListener('change', event => {
  element('chart-hex').value = event.target.value;
  renderChart();
});
element('chart-hex').addEventListener('change', event => {
  const input = event.target;
  if (!input.value) input.value = element('chart-color').value;
  if (!input.reportValidity()) return;
  const color = `#${input.value.replace(/^#/, '').toLowerCase()}`;
  input.value = color;
  element('chart-color').value = color;
  renderChart();
});
element('download-graph').addEventListener('click', () => {
  if (!chart) return;
  chart.canvas.toBlob(blob => {
    if (blob) download(blob, 'excel-chart.png');
  }, 'image/png');
});
for (const button of document.querySelectorAll('[data-chart]')) {
  button.addEventListener('click', () => {
    chartType = button.dataset.chart;
    for (const option of document.querySelectorAll('[data-chart]')) option.setAttribute('aria-pressed', String(option === button));
    renderChart();
  });
}
element('close-filter').addEventListener('click', () => closeFilter(true));
element('filter-search').addEventListener('input', renderFilterOptions);
element('apply-filter').addEventListener('click', () => applyFilter(false));
element('reset-filter').addEventListener('click', () => applyFilter(true));
element('export-button').addEventListener('click', () => toggleExport(element('export-menu').hidden));
element('export-xlsx').addEventListener('click', () => exportData('xlsx'));
element('export-csv').addEventListener('click', () => exportData('csv'));
element('table-scroll').addEventListener('scroll', positionFilter);
window.addEventListener('scroll', positionFilter);
window.addEventListener('resize', positionFilter);
document.addEventListener('pointerdown', event => {
  if (filterDraft && !event.target.closest('#filter-popover, .column-filter')) closeFilter();
  if (!event.target.closest('.menu-anchor')) toggleExport(false);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (filterDraft) closeFilter(true);
  else if (!element('export-menu').hidden) toggleExport(false, true);
});

function activeDropZone() {
  return element(workbook ? 'file-card' : 'empty-workspace');
}

document.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  activeDropZone().classList.add('dragging');
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) activeDropZone().classList.remove('dragging');
});
document.addEventListener('drop', event => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  activeDropZone().classList.remove('dragging');
  upload(event.dataTransfer.files[0]);
});
