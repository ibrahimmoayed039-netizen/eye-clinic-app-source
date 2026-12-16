let ALL_PRODUCTS_CACHE = [];
let ALL_CATEGORIES_CACHE = [];
let PRODUCTS_SELECTED = new Set();
let PRODUCTS_VISIBLE_IDS = [];

async function renderProductsTab(container) {
  ALL_CATEGORIES_CACHE = await API.get('/api/categories');
  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input id="pr-search" placeholder="بحث بالاسم أو الباركود..." style="width:220px" oninput="loadProducts()">
        <select id="pr-category-filter" onchange="loadProducts()">
          <option value="">كل الفئات</option>
          ${categoryOptionsHtml(ALL_CATEGORIES_CACHE, '')}
        </select>
        <input id="pr-price-filter" inputmode="decimal" placeholder="السعر" style="width:110px" oninput="formatNumberInput(this); loadProducts()">
        <button class="btn secondary" onclick="openCategoryManager()">🏷️ إدارة الفئات</button>
        <button class="btn" id="pr-move-btn" onclick="openMoveSelectedModal()" style="display:none"></button>
        <button class="btn secondary" onclick="openBulkMoveModal()">↔️ نقل جماعي بين الفئات</button>
        <button class="btn" onclick="openProductModal()">+ إضافة منتج</button>
      </div>
      <div id="products-table"></div>
    </div>
  `;
  loadProducts();
}

async function loadProducts() {
  const rows = await API.get('/api/products');
  ALL_PRODUCTS_CACHE = rows;
  const search = (document.getElementById('pr-search')?.value || '').toLowerCase();
  const cat = document.getElementById('pr-category-filter')?.value || '';
  let filtered = rows;
  if (search) filtered = filtered.filter(p => p.name.toLowerCase().includes(search) || (p.barcode || '').includes(search));
  if (cat) filtered = filtered.filter(p => p.category_id === Number(cat));
  const priceTxt = document.getElementById('pr-price-filter')?.value || '';
  if (priceTxt) filtered = filtered.filter(p => p.price === unformatNumber(priceTxt));
  PRODUCTS_VISIBLE_IDS = filtered.map(p => p.id);

  const box = document.getElementById('products-table');
  if (!filtered.length) { box.innerHTML = '<div class="empty">لا توجد منتجات بعد</div>'; return; }
  box.innerHTML = `
    <table>
      <thead><tr><th><input type="checkbox" id="pr-select-all" onchange="toggleSelectAllProducts(this.checked)"></th><th>#</th><th>الاسم</th><th>الفئة</th><th>الباركود</th><th>السعر</th><th>التكلفة</th><th>المخزون</th><th>إجراءات</th></tr></thead>
      <tbody>
        ${filtered.map(p => `
          <tr>
            <td><input type="checkbox" class="pr-sel" ${PRODUCTS_SELECTED.has(p.id) ? 'checked' : ''} onchange="toggleSelectProduct(${p.id}, this.checked)"></td>
            <td>${p.id}</td>
            <td>${p.name}</td>
            <td>${categoryPathLabel(p)}</td>
            <td>${p.barcode || '-'}</td>
            <td>${p.price.toFixed(2)}</td>
            <td>${p.cost.toFixed(2)}</td>
            <td>${p.stock_qty <= 3 ? `<span style="color:#dc2626;font-weight:600">${p.stock_qty}</span>` : p.stock_qty}</td>
            <td>
              <button class="btn small" onclick="openProductModal(${p.id})">تعديل</button>
              <button class="btn small danger" onclick="deleteProduct(${p.id})">حذف</button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
  updateSelectionUI();
}

function toggleSelectProduct(id, on) {
  on ? PRODUCTS_SELECTED.add(id) : PRODUCTS_SELECTED.delete(id);
  updateSelectionUI();
}

function toggleSelectAllProducts(on) {
  PRODUCTS_VISIBLE_IDS.forEach(id => on ? PRODUCTS_SELECTED.add(id) : PRODUCTS_SELECTED.delete(id));
  document.querySelectorAll('.pr-sel').forEach(cb => { cb.checked = on; });
  updateSelectionUI();
}

function updateSelectionUI() {
  const btn = document.getElementById('pr-move-btn');
  if (btn) {
    btn.style.display = PRODUCTS_SELECTED.size ? '' : 'none';
    btn.textContent = `↔️ نقل المحدد (${PRODUCTS_SELECTED.size})`;
  }
  const all = document.getElementById('pr-select-all');
  if (all) all.checked = PRODUCTS_VISIBLE_IDS.length > 0 && PRODUCTS_VISIBLE_IDS.every(id => PRODUCTS_SELECTED.has(id));
}

function openMoveSelectedModal() {
  if (!PRODUCTS_SELECTED.size) return;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="width:420px">
      <h3>↔️ نقل ${PRODUCTS_SELECTED.size} منتج</h3>
      <div class="form-group"><label>الفئة / الفرع الهدف</label>
        <select id="mv-target">${categoryOptionsHtml(ALL_CATEGORIES_CACHE, '')}</select></div>
      <div class="modal-actions">
        <button class="btn secondary" onclick="this.closest('.modal-overlay').remove()">إلغاء</button>
        <button class="btn" onclick="submitMoveSelected()">نقل</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
}

async function submitMoveSelected() {
  const target = Number(document.getElementById('mv-target').value);
  if (!target) { showAlertModal('اختر الفئة الهدف'); return; }
  try {
    const r = await API.post('/api/products/move', { ids: [...PRODUCTS_SELECTED], category_id: target });
    PRODUCTS_SELECTED.clear();
    closeTopModal();
    await loadProducts();
    showAlertModal(`تم نقل ${r.moved} منتج`);
  } catch (err) {
    showAlertModal('تعذر النقل: ' + err.message);
  }
}

async function deleteProduct(id) {
  if (!(await showConfirmModal('حذف هذا المنتج؟'))) return;
  try {
    await API.del(`/api/products/${id}`);
    loadProducts();
  } catch (err) {
    showAlertModal('تعذر حذف المنتج: ' + err.message);
  }
}

function openCategoryManager() {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="width:460px">
      <h3>🏷️ إدارة الفئات والفروع</h3>
      <div id="cat-list"></div>
      <div style="display:flex;gap:8px;margin-top:12px">
        <input id="new-cat-name" placeholder="اسم فئة رئيسية جديدة" style="flex:1;padding:9px 10px;border:1px solid #ddd;border-radius:8px">
        <button class="btn small" onclick="addCategory()">+ إضافة فئة</button>
      </div>
      <div class="modal-actions">
        <button class="btn secondary" onclick="this.closest('.modal-overlay').remove(); loadProducts()">إغلاق</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  renderCategoryList();
}

// حالة الانسدال (تبقى محفوظة عند إعادة الرسم بعد كل إضافة/ترتيب)
let CAT_EXPANDED_MAIN = new Set();
let CAT_EXPANDED_BRANCH = new Set();

function toggleCatMain(id) {
  CAT_EXPANDED_MAIN.has(id) ? CAT_EXPANDED_MAIN.delete(id) : CAT_EXPANDED_MAIN.add(id);
  renderCategoryList();
}
function toggleCatBranch(id) {
  CAT_EXPANDED_BRANCH.has(id) ? CAT_EXPANDED_BRANCH.delete(id) : CAT_EXPANDED_BRANCH.add(id);
  renderCategoryList();
}

async function moveCategory(id, direction) {
  try {
    await API.put(`/api/categories/${id}/move`, { direction });
    renderCategoryList();
  } catch (err) {
    showAlertModal('تعذر تغيير الترتيب: ' + err.message);
  }
}

function catMoveButtons(id, index, total) {
  return `
    <button class="btn small secondary" title="تصعيد" ${index === 0 ? 'disabled style="opacity:.35;pointer-events:none"' : ''} onclick="event.stopPropagation(); moveCategory(${id}, 'up')">▲</button>
    <button class="btn small secondary" title="تنزيل" ${index === total - 1 ? 'disabled style="opacity:.35;pointer-events:none"' : ''} onclick="event.stopPropagation(); moveCategory(${id}, 'down')">▼</button>`;
}

async function renderCategoryList() {
  const [cats, products] = await Promise.all([API.get('/api/categories'), API.get('/api/products')]);
  ALL_CATEGORIES_CACHE = cats;
  const box = document.getElementById('cat-list');
  if (!box) return;
  const mains = cats.filter(c => !c.parent_id);
  if (!mains.length) { box.innerHTML = '<div class="empty" style="padding:10px">لا توجد فئات بعد</div>'; return; }
  box.innerHTML = mains.map((m, mi) => {
    const children = cats.filter(c => c.parent_id === m.id);
    const mainOpen = CAT_EXPANDED_MAIN.has(m.id);
    return `
      <div class="cat-group">
        <div class="cat-row cat-main" onclick="toggleCatMain(${m.id})">
          <span class="cat-title"><span class="cat-caret">${mainOpen ? '▾' : '◂'}</span>${m.name}
            <span class="cat-count">${children.length} فرع</span></span>
          <div class="cat-actions">
            ${catMoveButtons(m.id, mi, mains.length)}
            <button class="btn small secondary" onclick="event.stopPropagation(); addBranch(${m.id}, '${m.name.replace(/'/g, "")}')">+ فرع</button>
            <button class="btn small danger" onclick="event.stopPropagation(); deleteCategory(${m.id}, ${children.length})">حذف</button>
          </div>
        </div>
        ${mainOpen ? children.map((c, ci) => {
          const items = products.filter(p => p.category_id === c.id);
          const branchOpen = CAT_EXPANDED_BRANCH.has(c.id);
          return `
          <div class="cat-row cat-branch" onclick="toggleCatBranch(${c.id})">
            <span class="cat-title"><span class="cat-caret">${branchOpen ? '▾' : '◂'}</span>└ ${c.name}
              <span class="cat-count">${items.length} مادة</span></span>
            <div class="cat-actions">
              ${catMoveButtons(c.id, ci, children.length)}
              <button class="btn small danger" onclick="event.stopPropagation(); deleteCategory(${c.id}, 0)">حذف</button>
            </div>
          </div>
          ${branchOpen ? `<div class="cat-items">${items.length
            ? items.map(p => `<div class="cat-item"><span>${p.name}</span><span class="cat-item-stock">المخزون: ${p.stock_qty}</span></div>`).join('')
            : '<div class="cat-item" style="color:#999">لا توجد مواد في هذا الفرع بعد</div>'}</div>` : ''}`;
        }).join('') : ''}
        ${mainOpen && !children.length ? '<div class="cat-items"><div class="cat-item" style="color:#999">لا توجد فروع — أضف فرعًا بزر «+ فرع»</div></div>' : ''}
      </div>
    `;
  }).join('');
}

async function addCategory() {
  const input = document.getElementById('new-cat-name');
  const name = input.value.trim();
  if (!name) return;
  try {
    await API.post('/api/categories', { name });
    input.value = '';
    renderCategoryList();
  } catch (err) {
    showAlertModal('تعذر إضافة الفئة: ' + err.message);
  }
}

async function addBranch(parentId, parentName) {
  const name = await showPromptModal(`اسم الفرع الجديد تحت "${parentName}":`);
  if (!name || !name.trim()) return;
  try {
    await API.post('/api/categories', { name: name.trim(), parent_id: parentId });
    CAT_EXPANDED_MAIN.add(parentId); // ينسدل الفرع الجديد فورًا تحت فئته
    renderCategoryList();
  } catch (err) {
    showAlertModal('تعذر إضافة الفرع: ' + err.message);
  }
}

async function deleteCategory(id, childrenCount) {
  const msg = childrenCount > 0
    ? `هذه الفئة تحتوي على ${childrenCount} فرع/فروع، سيتم حذفها جميعًا. متابعة؟`
    : 'حذف هذه الفئة؟';
  if (!(await showConfirmModal(msg))) return;
  try {
    await API.del(`/api/categories/${id}`);
    renderCategoryList();
  } catch (err) {
    showAlertModal('تعذر حذف الفئة: ' + err.message);
  }
}

function categoryOptionsHtml(cats, selectedId) {
  const mains = cats.filter(c => !c.parent_id);
  return mains.map(m => {
    const children = cats.filter(c => c.parent_id === m.id);
    const own = `<option value="${m.id}" ${Number(selectedId) === m.id ? 'selected' : ''}>${m.name}</option>`;
    const branches = children.map(c => `<option value="${c.id}" ${Number(selectedId) === c.id ? 'selected' : ''}>&nbsp;&nbsp;└ ${c.name}</option>`).join('');
    return own + branches;
  }).join('');
}

// اسم الفئة بالشكل «الرئيسية › الفرع» لتمييز الفروع المتشابهة بين الفئات
function categoryPathLabel(p) {
  const c = ALL_CATEGORIES_CACHE.find(x => x.id === p.category_id);
  if (!c) return p.category || '-';
  const parent = c.parent_id ? ALL_CATEGORIES_CACHE.find(x => x.id === c.parent_id) : null;
  return parent ? `${parent.name} › ${c.name}` : c.name;
}

async function addCategoryInline() {
  const name = await showPromptModal('اسم الفئة الجديدة:');
  if (!name || !name.trim()) return;
  API.post('/api/categories', { name: name.trim() }).then((cat) => {
    ALL_CATEGORIES_CACHE.push(cat);
    const select = document.getElementById('pf-category');
    const opt = document.createElement('option');
    opt.value = cat.id; opt.textContent = cat.name; opt.selected = true;
    select.appendChild(opt);
  }).catch(err => showAlertModal('تعذر إضافة الفئة: ' + err.message));
}

async function openProductModal(id) {
  let p = { name: '', category_id: null, barcode: '', price: 0, cost: 0, stock_qty: 0 };
  if (id) p = ALL_PRODUCTS_CACHE.find(x => x.id === id) || p;
  const cats = ALL_CATEGORIES_CACHE.length ? ALL_CATEGORIES_CACHE : await API.get('/api/categories');

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <h3>${id ? 'تعديل منتج' : 'إضافة منتج جديد'}</h3>
      <div class="grid-2">
        <div class="form-group"><label>اسم المنتج (نظارة، عدسة، إطار...)</label><input id="pf-name" value="${p.name}"></div>
        <div class="form-group"><label>الفئة</label>
          <div style="display:flex;gap:6px">
            <select id="pf-category" style="flex:1">
              <option value="">بدون فئة</option>
              ${categoryOptionsHtml(cats, p.category_id)}
            </select>
            <button type="button" class="btn small secondary" onclick="addCategoryInline()">+</button>
          </div>
        </div>
        <div class="form-group"><label>الباركود</label><input id="pf-barcode" value="${p.barcode || ''}"></div>
        <div class="form-group"><label>الكمية بالمخزون</label><input id="pf-stock" type="number" value="${p.stock_qty}"></div>
        <div class="form-group"><label>سعر البيع</label><input id="pf-price" inputmode="decimal" oninput="formatNumberInput(this)" value="${fmtNum(p.price)}"></div>
        <div class="form-group"><label>التكلفة</label><input id="pf-cost" inputmode="decimal" oninput="formatNumberInput(this)" value="${fmtNum(p.cost)}"></div>
      </div>
      <div class="modal-actions">
        <button class="btn secondary" onclick="this.closest('.modal-overlay').remove()">إلغاء</button>
        <button class="btn" onclick="saveProduct(${id || 'null'})">حفظ</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
}

async function saveProduct(id) {
  const data = {
    name: document.getElementById('pf-name').value.trim(),
    category_id: Number(document.getElementById('pf-category').value) || null,
    barcode: document.getElementById('pf-barcode').value.trim(),
    stock_qty: parseInt(document.getElementById('pf-stock').value) || 0,
    price: unformatNumber(document.getElementById('pf-price').value),
    cost: unformatNumber(document.getElementById('pf-cost').value),
  };
  if (!data.name) { showAlertModal('الرجاء إدخال اسم المنتج'); return; }
  if (data.price < 0 || data.cost < 0 || data.stock_qty < 0) { showAlertModal('لا يمكن أن يكون السعر أو التكلفة أو الكمية بقيمة سالبة'); return; }
  try {
    if (id) await API.put(`/api/products/${id}`, data);
    else await API.post('/api/products', data);
    closeTopModal();
    loadProducts();
  } catch (err) {
    showAlertModal('تعذر حفظ المنتج: ' + err.message);
  }
}


// نقل جماعي: يفصل المنتجات المتداخلة بين فئتين رئيسيتين (ينشئ الفروع بنفس الأسماء تلقائيًا في الفئة الهدف)
function openBulkMoveModal() {
  const mains = ALL_CATEGORIES_CACHE.filter(c => !c.parent_id);
  const opts = mains.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="width:460px">
      <h3>↔️ نقل جماعي بين الفئات</h3>
      <div class="form-group"><label>من الفئة الرئيسية</label><select id="bm-from">${opts}</select></div>
      <div class="form-group"><label>إلى الفئة الرئيسية</label><select id="bm-to">${opts}</select></div>
      <div class="form-group"><label>سعر البيع (اختياري — انقل المنتجات بهذا السعر فقط)</label>
        <input id="bm-price" inputmode="decimal" oninput="formatNumberInput(this)" placeholder="مثال: 6,000"></div>
      <div class="modal-actions">
        <button class="btn secondary" onclick="this.closest('.modal-overlay').remove()">إلغاء</button>
        <button class="btn" onclick="submitBulkMove()">نقل</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
}

async function submitBulkMove() {
  const from = Number(document.getElementById('bm-from').value);
  const to = Number(document.getElementById('bm-to').value);
  const priceTxt = document.getElementById('bm-price').value.trim();
  if (!from || !to || from === to) { showAlertModal('اختر فئتين رئيسيتين مختلفتين'); return; }
  if (!(await showConfirmModal('سيتم نقل المنتجات المطابقة إلى الفئة الهدف. متابعة؟'))) return;
  try {
    const r = await API.post('/api/products/bulk-move', { from_main_id: from, to_main_id: to, price: priceTxt ? unformatNumber(priceTxt) : null });
    closeTopModal();
    ALL_CATEGORIES_CACHE = await API.get('/api/categories');
    loadProducts();
    showAlertModal(`تم نقل ${r.moved} منتج`);
  } catch (err) {
    showAlertModal('تعذر النقل: ' + err.message);
  }
}
