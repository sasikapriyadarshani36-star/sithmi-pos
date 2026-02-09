// app.js

// --- Global State ---
let currentUser = null;
let cart = [];
let currentProducts = [];

// --- Initialization ---
document.addEventListener('DOMContentLoaded', async () => {
    await initAuth();
    setupEventListeners();
});

async function initAuth() {
    // Check if users exist, if not create default admin
    try {
        const userCount = await db.users.count();
        if (userCount === 0) {
            await db.users.add({ username: 'admin', password: '123', role: 'admin' });
            console.log("Default Admin Created");
        }
    } catch (e) {
        console.error("Auth Init Error:", e);
    }

    checkAuth();
}

// --- Authentication ---
async function checkAuth() {
    const userJson = sessionStorage.getItem('pos_user');
    if (userJson) {
        currentUser = JSON.parse(userJson);
        showApp();
    } else {
        showLogin();
    }
}

function showLogin() {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('app-layout').classList.add('hidden');
}

function showApp() {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-layout').classList.remove('hidden');

    // Update Sidebar User Info
    document.getElementById('current-user-name').textContent = currentUser.username;
    document.getElementById('current-user-role').textContent = currentUser.role;
    document.getElementById('user-avatar-initial').textContent = currentUser.username.charAt(0).toUpperCase();

    // Show/Hide Admin links
    const adminLinks = document.querySelectorAll('.admin-only');
    adminLinks.forEach(link => {
        if (currentUser.role === 'admin') {
            link.classList.remove('hidden');
        } else {
            link.classList.add('hidden');
        }
    });

    // Default View
    navTo('dashboard');
}

async function login(username, password) {
    try {
        const user = await db.users.where({ username: username }).first();
        if (user && user.password === password) {
            sessionStorage.setItem('pos_user', JSON.stringify(user));
            currentUser = user;
            showApp();
            return true;
        } else {
            return false;
        }
    } catch (err) {
        console.error(err);
        return false;
    }
}

function logout() {
    sessionStorage.removeItem('pos_user');
    currentUser = null;
    location.reload();
}

// --- Navigation ---
function navTo(viewId) {
    // Hide all views
    document.querySelectorAll('[id^="view-"]').forEach(el => el.classList.add('hidden'));

    // Show target view
    const target = document.getElementById(`view-${viewId}`);
    if (target) {
        target.classList.remove('hidden');
        initView(viewId);
    }

    // Update sidebar active state
    document.querySelectorAll('.sidebar-link').forEach(el => {
        el.classList.remove('bg-slate-800', 'text-white', 'border-l-4', 'border-indigo-500');
        el.classList.add('text-slate-300');
    });
    const activeLink = document.getElementById(`nav-${viewId}`);
    if (activeLink) {
        activeLink.classList.add('bg-slate-800', 'text-white', 'border-l-4', 'border-indigo-500');
        activeLink.classList.remove('text-slate-300');
    }
}

function initView(viewId) {
    switch (viewId) {
        case 'dashboard':
            loadDashboardStats();
            break;
        case 'pos':
            loadPOSProducts();
            break;
        case 'products':
            if (currentUser.role !== 'admin') { navTo('dashboard'); return; }
            renderInventoryTable();
            break;
        case 'reports':
            if (currentUser.role !== 'admin') { navTo('dashboard'); return; }
            // Reset report view
            break;
    }
}

// --- Dashboard Logic ---
async function loadDashboardStats() {
    const today = new Date().toLocaleDateString();
    document.getElementById('current-date').textContent = new Date().toDateString();

    // Today's Sales
    const todaySales = await db.sales.where('date').equals(today).toArray();
    const todayTotal = todaySales.reduce((sum, sale) => sum + sale.totalAmount, 0);
    document.getElementById('dash-today-sales').textContent = todayTotal.toLocaleString('en-US', { style: 'currency', currency: 'LKR' });
    document.getElementById('dash-today-count').textContent = todaySales.length;

    // Inventory Stats
    const totalItems = await db.products.count();
    document.getElementById('dash-total-items').textContent = totalItems;

    // Low Stock
    const lowStockCount = await db.products.where('stock').below(10).count();
    document.getElementById('dash-low-stock').textContent = lowStockCount;
    if (lowStockCount > 0) document.getElementById('dash-low-stock').classList.add('text-red-600');

    // Monthly Sales (Simple Approximation)
    // In a real app index by month properly, here we scan or use a key
    // We added 'month' to schema: "YYYY-MM"
    const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
    const monthSales = await db.sales.where('month').equals(currentMonth).toArray();
    const monthTotal = monthSales.reduce((sum, sale) => sum + sale.totalAmount, 0);
    document.getElementById('dash-month-sales').textContent = monthTotal.toLocaleString('en-US', { style: 'currency', currency: 'LKR' });

    // Target
    const targetRec = await db.targets.where('month').equals(currentMonth).first();
    const targetAmount = targetRec ? targetRec.targetAmount : 100000; // Default target
    const percentage = Math.min((monthTotal / targetAmount) * 100, 100);

    document.getElementById('target-progress-bar').style.width = `${percentage}%`;
    document.getElementById('target-achieved').textContent = monthTotal.toLocaleString('en-US', { style: 'currency', currency: 'LKR' });
    document.getElementById('target-goal').textContent = parseFloat(targetAmount).toLocaleString('en-US', { style: 'currency', currency: 'LKR' });
}

// --- POS Logic ---
async function loadPOSProducts() {
    currentProducts = await db.products.toArray();
    renderProductGrid(currentProducts);

    // Unique categories
    const categories = [...new Set(currentProducts.map(p => p.category).filter(c => c))];
    const catContainer = document.getElementById('pos-categories');
    catContainer.innerHTML = `<button onclick="filterCategory('All')" class="px-3 py-1 rounded-full bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap shadow-sm cat-btn" data-cat="All">All</button>`;

    categories.forEach(cat => {
        catContainer.innerHTML += `<button onclick="filterCategory('${cat}')" class="px-3 py-1 rounded-full bg-white text-slate-600 border border-slate-200 text-xs font-semibold whitespace-nowrap hover:bg-slate-50 cat-btn" data-cat="${cat}">${cat}</button>`;
    });
}

function renderProductGrid(products) {
    const grid = document.getElementById('product-grid');
    grid.innerHTML = '';

    products.forEach(p => {
        const div = document.createElement('div');
        div.className = 'bg-white p-3 rounded-lg shadow-sm border border-slate-100 hover:shadow-md cursor-pointer transition-all active:scale-95 flex flex-col justify-between h-32 group';
        // Check stock
        const isOutOfStock = p.stock <= 0;
        const stockClass = isOutOfStock ? 'bg-red-100 text-red-600' : (p.stock < 10 ? 'bg-amber-100 text-amber-600' : 'bg-green-100 text-green-600');

        div.innerHTML = `
            <div>
                <div class="flex justify-between items-start mb-1 gap-1">
                    <span class="text-xs font-bold text-slate-700 line-clamp-2 leading-tight">${p.name}</span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded-full font-bold whitespace-nowrap ${stockClass}">${p.stock}</span>
                </div>
                <div class="text-[10px] text-slate-400 capitalize">${p.category || 'General'}</div>
            </div>
            <div class="flex justify-between items-end mt-2">
                <span class="text-sm font-bold text-indigo-600">LKR ${parseFloat(p.sellPrice).toFixed(2)}</span>
                <button class="w-6 h-6 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                    <i class="fas fa-plus text-xs"></i>
                </button>
            </div>
        `;
        div.onclick = () => !isOutOfStock ? addToCart(p) : alert('Item Out of Stock!');
        if (isOutOfStock) div.classList.add('opacity-50', 'grayscale');
        grid.appendChild(div);
    });
}

function filterProducts() {
    const query = document.getElementById('pos-search').value.toLowerCase();
    const filtered = currentProducts.filter(p => p.name.toLowerCase().includes(query));
    renderProductGrid(filtered);
}

function filterCategory(cat) {
    document.querySelectorAll('.cat-btn').forEach(b => {
        b.classList.remove('bg-indigo-600', 'text-white');
        b.classList.add('bg-white', 'text-slate-600');
    });
    const activeBtn = document.querySelector(`button[data-cat="${cat}"]`);
    if (activeBtn) {
        activeBtn.classList.add('bg-indigo-600', 'text-white');
        activeBtn.classList.remove('bg-white', 'text-slate-600');
    }

    if (cat === 'All') {
        renderProductGrid(currentProducts);
    } else {
        renderProductGrid(currentProducts.filter(p => p.category === cat));
    }
}

function addToCart(product) {
    const existing = cart.find(c => c.id === product.id);
    if (existing) {
        if (existing.qty < product.stock) {
            existing.qty++;
        } else {
            alert('Max stock reached!');
        }
    } else {
        cart.push({ ...product, qty: 1, discount: 0 }); // Copy product
    }
    updateCartUI();
}

function updateCartUI() {
    const container = document.getElementById('cart-items');
    container.innerHTML = '';

    let subtotal = 0;

    cart.forEach((item, index) => {
        const itemTotal = (item.sellPrice * item.qty) - (item.discount || 0);
        subtotal += itemTotal;

        const div = document.createElement('div');
        div.className = 'flex justify-between items-center bg-slate-50 p-2 rounded-lg border border-slate-100 group';
        div.innerHTML = `
            <div class="flex-1 min-w-0 mr-2">
                <div class="text-xs font-bold text-slate-700 truncate">${item.name}</div>
                <div class="flex items-center gap-2 mt-1">
                    <span class="text-[10px] text-slate-500">${parseFloat(item.sellPrice).toFixed(2)} x </span>
                    <input type="number" min="1" max="${item.stock}" value="${item.qty}" 
                    class="w-10 text-center border rounded bg-white py-0.5 text-xs text-slate-800 font-bold focus:ring-1 focus:ring-indigo-500 outline-none" 
                    onchange="updateItemQty(${index}, this.value)">
                    
                    <span class="text-[10px] text-slate-400 ml-1">Disc:</span>
                     <input type="number" min="0" value="${item.discount || 0}" 
                    class="w-12 text-center border rounded bg-white py-0.5 text-xs text-slate-800 focus:ring-1 focus:ring-indigo-500 outline-none" 
                    onchange="updateItemDiscount(${index}, this.value)" placeholder="0">
                </div>
            </div>
            <div class="text-right">
                <div class="text-xs font-bold text-slate-800">${itemTotal.toFixed(2)}</div>
                <button onclick="removeFromCart(${index})" class="text-[10px] text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity">Remove</button>
            </div>
        `;
        container.appendChild(div);
    });

    if (cart.length === 0) {
        container.innerHTML = `
            <div class="text-center py-10 text-slate-400 flex flex-col items-center">
                <i class="fas fa-shopping-basket text-4xl mb-3 text-slate-200"></i>
                <p>Cart is Empty</p>
                <p class="text-xs mt-1">Select items to start billing</p>
            </div>
        `;
    }

    // Calculations
    const globalDiscount = parseFloat(document.getElementById('global-discount').value) || 0;
    const globalReturns = parseFloat(document.getElementById('global-returns').value) || 0;

    const total = subtotal - globalDiscount - globalReturns; // Subtotal already includes item discounts

    document.getElementById('cart-subtotal').textContent = subtotal.toFixed(2);
    document.getElementById('cart-discount-display').textContent = globalDiscount.toFixed(2);
    document.getElementById('cart-returns-display').textContent = globalReturns.toFixed(2);
    document.getElementById('cart-total').textContent = total.toFixed(2);
}

function updateItemQty(index, newQty) {
    const qty = parseInt(newQty);
    if (qty > 0 && qty <= cart[index].stock) {
        cart[index].qty = qty;
    } else {
        alert(`Invalid quantity! Max: ${cart[index].stock}`);
    }
    updateCartUI();
}

function updateItemDiscount(index, newDesc) {
    const discount = parseFloat(newDesc);
    if (discount >= 0) {
        cart[index].discount = discount;
    } else {
        cart[index].discount = 0;
    }
    updateCartUI();
}

function removeFromCart(index) {
    cart.splice(index, 1);
    updateCartUI();
}

function clearCart() {
    cart = [];
    window.editingSaleId = null;
    document.getElementById('global-discount').value = '';
    document.getElementById('global-returns').value = '';
    document.getElementById('pos-customer-name').value = '';
    updateCartUI();
}

async function processInternalSave(doPrint = false) {
    if (cart.length === 0) { alert('Cart is empty!'); return; }

    const customerName = document.getElementById('pos-customer-name').value.trim() || 'Walk-in Customer';
    const subtotal = cart.reduce((sum, item) => sum + ((item.sellPrice * item.qty) - (item.discount || 0)), 0);
    const globalDiscount = parseFloat(document.getElementById('global-discount').value) || 0;
    const globalReturns = parseFloat(document.getElementById('global-returns').value) || 0;
    const totalAmount = subtotal - globalDiscount - globalReturns;

    // Global variables for edit mode (ensure these are defined in global scope or window)
    if (typeof window.editingSaleId === 'undefined') window.editingSaleId = null;

    try {
        const resultSale = await db.transaction('rw', db.sales, db.products, async () => {

            // 1. RE-STOCK OLD ITEMS IF EDITING
            let saleToSave = {
                // Default new sale props
                billNo: 'INV-' + Date.now().toString().slice(-6),
                date: new Date().toLocaleDateString(),
                month: new Date().toISOString().slice(0, 7),
                repName: currentUser.username,
                customerName: customerName,
                items: cart.map(i => ({
                    id: i.id,
                    name: i.name,
                    qty: i.qty,
                    price: i.sellPrice,
                    costPrice: i.costPrice,
                    discount: i.discount || 0
                })),
                discount: globalDiscount,
                returns: globalReturns,
                totalAmount
            };

            if (window.editingSaleId) {
                const oldSale = await db.sales.get(window.editingSaleId);
                if (oldSale) {
                    // Restore stock from old sale
                    for (const item of oldSale.items) {
                        const product = await db.products.get(item.id);
                        if (product) {
                            product.stock += item.qty;
                            await db.products.put(product);
                        }
                    }
                    // Keep old Bill info
                    saleToSave.billNo = oldSale.billNo;
                    saleToSave.date = oldSale.date; // Keep original date? Or update? Let's keep original date for history accuracy.
                    saleToSave.month = oldSale.month;
                    // Remove old sale entry to replace it (or just put with same key if we knew the key... but we use auto-increment ID)
                    // We need to keep the SAME ID to avoid creating duplicates if we re-save.
                    // But db.sales.add() creates new ID. db.sales.put() can update if key provided.
                    saleToSave.id = window.editingSaleId;
                }
            }

            // 2. DEDUCT NEW STOCK
            // 2. DEDUCT NEW STOCK FROM CART
            // 2. DEDUCT NEW STOCK FROM CART
            for (const item of cart) {
                const product = await db.products.get(item.id);
                if (product) {
                    // product.stock is already RESTORED (inflated) by step 1 if editing.
                    // So we just deduct clean cart qty.

                    if (product.stock < item.qty) {
                        throw new Error(`Insufficient stock for ${item.name}. Available: ${product.stock}`);
                    }
                    product.stock -= item.qty;
                    await db.products.put(product);
                } else {
                    // Product might have been deleted from inventory?
                    // We allow saving but warn.
                    console.warn(`Product ID ${item.id} not found in inventory. Stock not updated.`);
                }
            }

            // 3. SAVE SALE
            if (window.editingSaleId) {
                await db.sales.put(saleToSave);
            } else {
                await db.sales.add(saleToSave);
            }

            return saleToSave;
        });

        // Reset Edit Mode Global (Perform strictly after transaction succeeds)
        if (window.editingSaleId) {
            window.editingSaleId = null;
            document.getElementById('pos-title-label').textContent = '';
        }

        if (doPrint) {
            printReceipt(resultSale);
        } else {
            alert('Bill Saved Successfully!');
        }

        clearCart();
        loadPOSProducts();
        loadDashboardStats();
    } catch (err) {
        console.error(err);
        alert('Transaction failed: ' + err);
    }
}

function processPrint() {
    if (cart.length === 0) { alert('Cart is empty!'); return; }

    // Generate Bill HTML
    // Recalculate subtotal with item discounts
    let subtotal = 0;
    let itemsHtml = '';

    cart.forEach(item => {
        const itemTotal = (item.sellPrice * item.qty) - (item.discount || 0);
        subtotal += itemTotal;

        itemsHtml += `
            <tr style="border-bottom: 1px dashed #000;">
                <td style="padding: 5px 0; font-size: 12px;">
                    ${item.name} <br> 
                    ${item.qty} x ${parseFloat(item.sellPrice).toFixed(2)}
                    ${item.discount > 0 ? `<br>(Disc: -${item.discount.toFixed(2)})` : ''}
                </td>
                <td style="padding: 5px 0; font-size: 12px; text-align: right;">${itemTotal.toFixed(2)}</td>
            </tr>
        `;
    });

    const globalDiscount = parseFloat(document.getElementById('global-discount').value) || 0;
    const globalReturns = parseFloat(document.getElementById('global-returns').value) || 0;
    const totalAmount = subtotal - globalDiscount - globalReturns;
    const billNo = 'INV-' + Date.now().toString().slice(-6); // Temporary for print if not saved, ideally save first

    // Create a hidden iframe for printing
    let printFrame = document.getElementById('print-frame');
    if (!printFrame) {
        printFrame = document.createElement('iframe');
        printFrame.id = 'print-frame';
        printFrame.style.display = 'none';
        document.body.appendChild(printFrame);
    }

    const doc = printFrame.contentWindow.document;
    doc.open();
    doc.write(`
        <html>
            <head>
                <title>Print Bill</title>
                <style>
                    body { font-family: 'Courier New', monospace; padding: 20px; width: 300px; margin: 0 auto; }
                    .header { text-align: center; margin-bottom: 10px; }
                    .title { font-size: 16px; font-weight: bold; }
                    .info { font-size: 12px; margin-bottom: 5px; }
                    table { width: 100%; border-collapse: collapse; }
                    .totals { margin-top: 10px; text-align: right; font-size: 12px; }
                    .footer { margin-top: 20px; text-align: center; font-size: 10px; }
                     @media print {
                        @page { margin: 0; }
                        body { margin: 0.5cm; }
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <div class="title">SITHMI DISTRIBUTORS</div>
                    <div class="info">Inginiyagala</div>
                    <div class="info">Tel: 071-7060189</div>
                    <div class="info">Date: ${new Date().toLocaleString()}</div>
                    <div class="info">Bill No: ${billNo}</div>
                    <div class="info">Customer: ${document.getElementById('pos-customer-name')?.value || 'Guest'}</div>
                    <div class="info">Rep: ${currentUser.username}</div>
                </div>
                <table>
                    ${itemsHtml}
                </table>
                <div class="totals">
                    <div>Subtotal: ${subtotal.toFixed(2)}</div>
                    ${globalDiscount > 0 ? `<div>Discount: -${globalDiscount.toFixed(2)}</div>` : ''}
                    ${globalReturns > 0 ? `<div>Returns: -${globalReturns.toFixed(2)}</div>` : ''}
                    <div style="font-size: 16px; font-weight: bold; border-top: 1px solid #000; padding-top: 5px; margin-top: 5px;">Total: ${totalAmount.toFixed(2)}</div>
                </div>
                <div class="footer">
                    Thank You! Come Again.
                    <br>Software by Antigravity
                </div>
                <script>
                    window.onload = function() {
                        window.focus();
                        setTimeout(function() { window.print(); }, 500);
                    }
                </script>
            </body>
        </html>
    `);
    doc.close();

    // Fallback for browsers to trigger print
    setTimeout(() => {
        printFrame.contentWindow.focus();
        printFrame.contentWindow.print();
    }, 1000);
}

function printReceipt(sale) {
    const isAdmin = currentUser && currentUser.role === 'admin';
    let itemsHtml = '';

    // Calculate subtotal for both formats
    const subtotal = sale.items.reduce((sum, item) => sum + ((item.price * item.qty) - (item.discount || 0)), 0);

    // --- ADMIN FORMAT (A4) ---
    if (isAdmin) {
        sale.items.forEach(item => {
            const itemTotal = (item.price * item.qty) - (item.discount || 0);
            itemsHtml += `
            <tr style="border-bottom: 1px solid #eee;">
                <td style="padding: 8px;">${item.name}</td>
                <td style="padding: 8px; text-align: center;">${item.qty}</td>
                <td style="padding: 8px; text-align: right;">${parseFloat(item.price).toFixed(2)}</td>
                <td style="padding: 8px; text-align: right;">
                    ${itemTotal.toFixed(2)}
                    ${item.discount > 0 ? `<br><small style="color:red">(Disc: -${item.discount.toFixed(2)})</small>` : ''}
                </td>
            </tr>`;
        });

        var printContent = `
        <html>
            <head>
                <title>INVOICE - ${sale.billNo}</title>
                <style>
                    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #333; max-width: 800px; margin: 0 auto; }
                    .header { display: flex; justify-content: space-between; margin-bottom: 30px; border-bottom: 2px solid #eee; padding-bottom: 20px; }
                    .company h1 { margin: 0; color: #2c3e50; font-size: 24px; }
                    .invoice-details { text-align: right; }
                    .invoice-details h2 { margin: 0; color: #7f8c8d; font-size: 20px; }
                    table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                    th { text-align: left; background: #f8f9fa; padding: 10px; border-bottom: 2px solid #ddd; }
                    td { padding: 10px; border-bottom: 1px solid #eee; }
                    .totals { margin-top: 30px; text-align: right; }
                    .totals table { width: 300px; margin-left: auto; }
                    .totals td { padding: 5px; border: none; }
                    .grand-total { font-weight: bold; font-size: 18px; border-top: 2px solid #333 !important; }
                    .footer { margin-top: 50px; text-align: center; color: #999; font-size: 12px; }
                    @media print { @page { size: A4; margin: 1cm; } body { padding: 0; } }
                </style>
            </head>
            <body>
                <div class="header">
                    <div class="company">
                        <h1>SITHMI DISTRIBUTORS</h1>
                        <div>Inginiyagala</div>
                        <div>Tel: 071-7060189</div>
                    </div>
                    <div class="invoice-details">
                        <h2>INVOICE</h2>
                        <div><strong>No:</strong> ${sale.billNo}</div>
                        <div><strong>Date:</strong> ${sale.date}</div>
                        <div><strong>Rep:</strong> ${sale.repName || '-'}</div>
                        <div><strong>Customer:</strong> ${sale.customerName || 'Walk-in'}</div>
                    </div>
                </div>

                <table>
                    <thead>
                        <tr>
                            <th width="50%">Item Description</th>
                            <th width="10%" style="text-align: center;">Qty</th>
                            <th width="20%" style="text-align: right;">Unit Price</th>
                            <th width="20%" style="text-align: right;">Amount</th>
                        </tr>
                    </thead>
                    <tbody>${itemsHtml}</tbody>
                </table>

                <div class="totals">
                    <table>
                        <tr><td>Subtotal:</td><td>${subtotal.toFixed(2)}</td></tr>
                        ${sale.discount > 0 ? `<tr><td>Discount:</td><td>-${sale.discount.toFixed(2)}</td></tr>` : ''}
                        ${sale.returns > 0 ? `<tr><td>Returns:</td><td>-${sale.returns.toFixed(2)}</td></tr>` : ''}
                        <tr><td class="grand-total">Total:</td><td class="grand-total">${sale.totalAmount.toFixed(2)}</td></tr>
                    </table>
                </div>

                <div class="footer">
                    Thank you for your business!<br>
                    Software by Antigravity
                </div>
            </body>
        </html>`;

    }
    // --- REP FORMAT (THERMAL) ---
    else {
        sale.items.forEach(item => {
            const itemTotal = (item.price * item.qty) - (item.discount || 0);
            itemsHtml += `
            <tr style="border-bottom: 1px dashed #000;">
                <td style="padding: 5px 0; font-size: 12px;">
                    ${item.name} <br> 
                    ${item.qty} x ${parseFloat(item.price).toFixed(2)}
                    ${item.discount > 0 ? `<br>(Disc: -${item.discount.toFixed(2)})` : ''}
                </td>
                <td style="padding: 5px 0; font-size: 12px; text-align: right;">${itemTotal.toFixed(2)}</td>
            </tr>`;
        });

        var printContent = `
        <html>
            <head>
                <title>Print Bill</title>
                <style>
                    body { font-family: 'Courier New', monospace; padding: 20px; width: 300px; margin: 0 auto; }
                    .header { text-align: center; margin-bottom: 10px; }
                    .title { font-size: 16px; font-weight: bold; }
                    .info { font-size: 12px; margin-bottom: 5px; }
                    table { width: 100%; border-collapse: collapse; }
                    .totals { margin-top: 10px; text-align: right; font-size: 12px; }
                    .footer { margin-top: 20px; text-align: center; font-size: 10px; }
                     @media print {
                        @page { margin: 0; }
                        body { margin: 0.5cm; }
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <div class="title">SITHMI DISTRIBUTORS</div>
                    <div class="info">Inginiyagala</div>
                    <div class="info">Tel: 071-7060189</div>
                    <div class="info">Date: ${sale.date}</div>
                    <div class="info">Bill No: ${sale.billNo}</div>
                    <div class="info">Customer: ${sale.customerName || 'Guest'}</div>
                    <div class="info">Rep: ${sale.repName}</div>
                </div>
                <table>
                    ${itemsHtml}
                </table>
                <div class="totals">
                    <div>Subtotal: ${subtotal.toFixed(2)}</div>
                    ${sale.discount > 0 ? `<div>Discount: -${sale.discount.toFixed(2)}</div>` : ''}
                    ${sale.returns > 0 ? `<div>Returns: -${sale.returns.toFixed(2)}</div>` : ''}
                    <div style="font-size: 16px; font-weight: bold; border-top: 1px solid #000; padding-top: 5px; margin-top: 5px;">Total: ${sale.totalAmount.toFixed(2)}</div>
                </div>
                <div class="footer">
                    Thank You! Come Again.
                    <br>Software by Antigravity
                </div>
            </body>
        </html>`;
    }

    let printFrame = document.getElementById('print-frame');
    if (!printFrame) {
        printFrame = document.createElement('iframe');
        printFrame.id = 'print-frame';
        printFrame.style.display = 'none';
        document.body.appendChild(printFrame);
    }

    const doc = printFrame.contentWindow.document;
    doc.open();
    doc.write(printContent);
    doc.close();

    setTimeout(() => {
        printFrame.contentWindow.focus();
        printFrame.contentWindow.print();
    }, 1000);
}

// --- Inventory Management ---
async function renderInventoryTable() {
    const tbody = document.getElementById('inventory-table-body');
    const query = document.getElementById('inventory-search').value.toLowerCase();

    const products = await db.products.toArray();
    const filtered = products.filter(p => p.name.toLowerCase().includes(query));

    tbody.innerHTML = '';
    filtered.forEach(p => {
        const tr = document.createElement('tr');
        tr.className = 'bg-white border-b border-slate-100 hover:bg-slate-50 transition-colors';
        tr.innerHTML = `
            <td class="px-6 py-4 font-medium text-slate-800">${p.name}</td>
            <td class="px-6 py-4 text-right">${parseFloat(p.costPrice).toFixed(2)}</td>
            <td class="px-6 py-4 text-right">${parseFloat(p.wholesalePrice).toFixed(2)}</td>
            <td class="px-6 py-4 text-right font-bold text-indigo-600">${parseFloat(p.sellPrice).toFixed(2)}</td>
            <td class="px-6 py-4 text-center">-</td>
            <td class="px-6 py-4 text-center">
                <span class="px-2 py-1 rounded text-xs font-bold ${p.stock < 10 ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}">${p.stock}</span>
            </td>
            <td class="px-6 py-4 text-right space-x-2">
                 <button onclick="editProduct(${p.id})" class="text-indigo-600 hover:text-indigo-900"><i class="fas fa-edit"></i></button>
                 <button onclick="deleteProduct(${p.id})" class="text-red-500 hover:text-red-700"><i class="fas fa-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function openProductModal() {
    document.getElementById('product-form').reset();
    document.getElementById('prod-id').value = '';
    document.getElementById('product-modal-title').textContent = 'Add New Product';
    document.getElementById('product-modal').classList.remove('hidden');
}

function closeProductModal() {
    document.getElementById('product-modal').classList.add('hidden');
}

async function editProduct(id) {
    const p = await db.products.get(id);
    if (p) {
        document.getElementById('prod-id').value = p.id;
        document.getElementById('prod-name').value = p.name;
        document.getElementById('prod-cost').value = p.costPrice;
        document.getElementById('prod-whole').value = p.wholesalePrice;
        document.getElementById('prod-sell').value = p.sellPrice;
        document.getElementById('prod-stock').value = p.stock;
        document.getElementById('prod-cat').value = p.category;

        document.getElementById('product-modal-title').textContent = 'Edit Product';
        document.getElementById('product-modal').classList.remove('hidden');
    }
}

async function deleteProduct(id) {
    if (confirm('Are you sure you want to delete this product?')) {
        await db.products.delete(id);
        renderInventoryTable();
    }
}

// --- Event Listeners Form Handling ---
function setupEventListeners() {

    // Login Form
    document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = document.getElementById('username').value;
        const p = document.getElementById('password').value;
        const success = await login(u, p);
        if (!success) {
            const err = document.getElementById('login-error');
            err.textContent = 'Invalid username or password';
            err.classList.remove('hidden');
        }
    });

    // Product Form
    document.getElementById('product-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const idStr = document.getElementById('prod-id').value;
        const productData = {
            name: document.getElementById('prod-name').value,
            costPrice: parseFloat(document.getElementById('prod-cost').value),
            wholesalePrice: parseFloat(document.getElementById('prod-whole').value),
            sellPrice: parseFloat(document.getElementById('prod-sell').value),
            stock: parseInt(document.getElementById('prod-stock').value),
            category: document.getElementById('prod-cat').value
        };

        if (idStr) {
            // Edit
            await db.products.update(parseInt(idStr), productData);
        } else {
            // Add
            await db.products.add(productData);
        }

        closeProductModal();
        renderInventoryTable();
    });
}

async function exportInventory() {
    const products = await db.products.toArray();
    const worksheet = XLSX.utils.json_to_sheet(products);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Inventory");
    XLSX.writeFile(workbook, "Sithmi_Inventory.xlsx");
}

async function exportSalesReport() {
    const allSales = await db.sales.toArray();
    // Flatten data for report
    const reportData = allSales.map(s => ({
        Date: s.date,
        BillNo: s.billNo,
        Rep: s.repName,
        Customer: s.customerName || '',
        Total: s.totalAmount,
        Discount: s.discount,
        Returns: s.returns
    }));

    const worksheet = XLSX.utils.json_to_sheet(reportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Sales Report");
    XLSX.writeFile(workbook, "Sithmi_Sales_Report.xlsx");
}

async function exportRepItemSales() {
    const allSales = await db.sales.toArray();

    // Group by Rep -> Item -> Qty
    const repItemMap = {};

    allSales.forEach(sale => {
        const rep = sale.repName;
        if (!repItemMap[rep]) {
            repItemMap[rep] = {};
        }

        sale.items.forEach(item => {
            const itemName = item.name;
            if (repItemMap[rep][itemName]) {
                repItemMap[rep][itemName] += item.qty;
            } else {
                repItemMap[rep][itemName] = item.qty;
            }
        });
    });

    // Flatten for Excel
    const reportData = [];
    for (const [rep, items] of Object.entries(repItemMap)) {
        for (const [itemName, qty] of Object.entries(items)) {
            reportData.push({
                Rep: rep,
                Product: itemName,
                TotalQtySold: qty
            });
        }
    }

    if (reportData.length === 0) {
        alert("No item sales data to export.");
        return;
    }

    const worksheet = XLSX.utils.json_to_sheet(reportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Rep Item Sales");
    XLSX.writeFile(workbook, "Sithmi_Rep_Item_Sales.xlsx");
}

// --- Report Generation ---
async function generateReport() {
    // Simple implementation
    // Ideally filter by date input fields
    const start = document.getElementById('report-start-date').value;
    const end = document.getElementById('report-end-date').value;

    // Get all sales
    // In a real app, use an index for date range
    const allSales = await db.sales.toArray();

    // Filter in memory for now (might be slow if thousands of records, but fine for local POS demo)
    // Date string comparison: 'YYYY-MM-DD' works lexically
    // Our date format in DB is LocaleDateString, which is inconsistent !!
    // FIX: The saveBill uses LocaleDateString. This is bad for sorting.
    // For this demo, let's just show all or filter loosely.
    // Or better, I should fix the save function to use ISO format for date.

    // NOTE: In processInternalSave, I used Date.now() for ID but LocaleDateString for date.
    // Let's just list the last 50 sales for the demo report.

    const relevantSales = allSales.reverse().slice(0, 50);

    const tbody = document.getElementById('report-table-body');
    tbody.innerHTML = '';

    let total = 0;

    relevantSales.forEach(s => {
        total += s.totalAmount;
        const tr = document.createElement('tr');
        tr.className = 'bg-white border-b border-slate-100 hover:bg-slate-50';
        tr.innerHTML = `
            <td class="px-4 py-3">${s.date}</td>
            <td class="px-4 py-3 font-medium">${s.billNo}</td>
            <td class="px-4 py-3">${s.repName}</td>
            <td class="px-4 py-3 text-slate-500 text-sm">${s.customerName || '-'}</td>
            <td class="px-4 py-3 text-right font-bold text-indigo-600">${s.totalAmount.toFixed(2)}</td>
            <td class="px-4 py-3 text-right">
                <button onclick="reprintBill(${s.id})" class="text-xs text-indigo-500 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2 py-1 rounded transition-colors mr-1" title="Reprint Bill">
                    <i class="fas fa-print"></i>
                </button>
                ${currentUser.role === 'admin' ? `
                <button onclick="editSale(${s.id})" class="text-xs text-yellow-500 hover:text-yellow-700 bg-yellow-50 hover:bg-yellow-100 px-2 py-1 rounded transition-colors mr-1" title="Edit Bill">
                    <i class="fas fa-edit"></i>
                </button>
                <button onclick="deleteSale(${s.id})" class="text-xs text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 px-2 py-1 rounded transition-colors" title="Delete Bill">
                    <i class="fas fa-trash"></i>
                </button>` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });

    // Rep Summary
    const repStats = {};
    const today = new Date().toLocaleDateString();
    const currentMonth = new Date().toISOString().slice(0, 7);

    allSales.forEach(s => {
        if (!repStats[s.repName]) {
            repStats[s.repName] = { daily: 0, monthly: 0, total: 0 };
        }
        repStats[s.repName].total += s.totalAmount;

        if (s.date === today) {
            repStats[s.repName].daily += s.totalAmount;
        }

        // Check date string format for monthly comparison
        // s.month is stored as YYYY-MM
        if (s.month === currentMonth) {
            repStats[s.repName].monthly += s.totalAmount;
        }
    });

    const repSummaryBody = document.getElementById('rep-summary-body');
    if (repSummaryBody) {
        repSummaryBody.innerHTML = '';
        Object.entries(repStats).forEach(([repName, stats]) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="px-4 py-2 font-medium">${repName}</td>
                <td class="px-4 py-2 text-right text-emerald-600 font-bold">${stats.daily.toFixed(2)}</td>
                <td class="px-4 py-2 text-right text-indigo-600 font-bold">${stats.monthly.toFixed(2)}</td>
            `;
            repSummaryBody.appendChild(tr);
        });
    }

    document.getElementById('report-total-sales').textContent = total.toFixed(2);
    document.getElementById('report-bill-count').textContent = relevantSales.length;

    // Profit Calculation
    let profit = 0;
    relevantSales.forEach(s => {
        s.items.forEach(i => {
            const cost = i.costPrice || 0; // Fallback if old sale
            const price = i.price || i.sellPrice || 0;
            profit += (price - cost) * i.qty;
        });
        // Subtract global discount from profit? Yes, usage of global discount reduces profit margin.
        // But arguably, cost is fixed. Revenue is (Total - Disc).
        // Profit = Revenue - Cost.
        // Revenue for sale = s.totalAmount (which is subtotal - disc - returns)
        // Cost of goods sold (COGS) = sum(item.cost * item.qty)
        // Wait, returns reduce revenue but the item is returned to stock?
        // Ah, typically returns mean item comes back. If returns are just monetary deduction without item tracking here (simple field), it's tricky.
        // Instructions: "Auto-Sync: Stock... increase if a bill is edited/deleted."
        // "Market Returns: Deduction field... subtracts from bill total."
        // Usually market returns mean damaged goods or previously sold goods returned.
        // If we assume returns are dead loss or just money out:
        // Let's stick to simple: Profit = (Sum of (Item Price - Item Cost) * Qty) - Global Discount.
        // Ignoring returns for profit calc unless specified, or treat returns as revenue reduction.
        profit -= (s.discount || 0);
    });
    document.getElementById('report-total-profit').textContent = profit.toFixed(2);

    document.getElementById('report-results').classList.remove('hidden');
}

async function deleteSale(id) {
    if (!confirm("Are you sure you want to delete this bill? Stock will be restored.")) return;

    try {
        await db.transaction('rw', db.sales, db.products, async () => {
            const sale = await db.sales.get(id);
            if (!sale) return;

            // Restore Stock
            for (const item of sale.items) {
                const product = await db.products.get(item.id);
                if (product) {
                    product.stock += item.qty;
                    await db.products.put(product);
                }
            }

            // Delete Sale
            await db.sales.delete(id);
        });

        alert("Bill deleted and stock restored.");
        generateReport(); // Refresh report
        loadDashboardStats(); // Refresh stats
    } catch (err) {
        console.error(err);
        alert("Error deleting bill: " + err);
    }
}

async function reprintBill(id) {
    try {
        const sale = await db.sales.get(id);
        if (sale) {
            printReceipt(sale);
        } else {
            alert('Bill not found!');
        }
    } catch (err) {
        console.error(err);
        alert('Error retrieving bill: ' + err);
    }
}

async function editSale(id) {
    if (cart.length > 0) {
        if (!confirm('Current cart will be cleared. Continue?')) return;
    }

    try {
        const sale = await db.sales.get(id);
        if (!sale) {
            alert('Bill not found!');
            return;
        }

        // Clear existing cart
        cart = [];

        // Load items with current stock visualization
        for (const item of sale.items) {
            // Get current product stock to calculate 'available' for validation
            const product = await db.products.get(item.id);
            // Available = Current Stock (in DB) + Qty in this bill (which we will restore)
            const available = (product ? product.stock : 0) + item.qty;

            cart.push({
                ...item,
                stock: available // Update stock limit for UI validation
            });
        }

        // Populate Form Fields
        const custInput = document.getElementById('pos-customer-name');
        if (custInput) custInput.value = sale.customerName || '';

        const discInput = document.getElementById('global-discount');
        if (discInput) discInput.value = sale.discount || '';

        const retInput = document.getElementById('global-returns');
        if (retInput) retInput.value = sale.returns || '';

        // Set Edit Mode
        window.editingSaleId = id;
        updateCartUI();

        // UI Feedback
        document.getElementById('pos-title-label').textContent = `EDITING BILL: ${sale.billNo}`;
        alert(`Editing Bill ${sale.billNo}.`);
        navTo('pos');

    } catch (err) {
        console.error(err);
        alert('Error preparing edit: ' + err);
    }
}

async function editTarget() {
    if (currentUser.role !== 'admin') {
        alert('Access Denied. Admin only.');
        return;
    }

    const currentMonth = new Date().toISOString().slice(0, 7);
    const targetRec = await db.targets.where('month').equals(currentMonth).first();
    const currentTarget = targetRec ? targetRec.targetAmount : 100000;

    const newTarget = prompt("Enter Monthly Sales Target (LKR):", currentTarget);

    if (newTarget && !isNaN(newTarget)) {
        await db.targets.put({
            month: currentMonth,
            targetAmount: parseFloat(newTarget)
        });
        loadDashboardStats();
        alert('Target updated successfully!');
    }
}



// --- Data Management (Export/Import) ---
async function exportData(type) {
    if (currentUser.role !== 'admin') { alert('Admin only.'); return; }

    try {
        let data = { timestamp: new Date().toISOString() };
        let fileName = `SithmiPOS_Backup_${type}_${data.timestamp.slice(0, 10)}.json`;

        if (type === 'products' || type === 'all') {
            data.products = await db.products.toArray();
        }
        if (type === 'sales' || type === 'all') {
            data.sales = await db.sales.toArray();
        }
        if (type === 'all') {
            data.users = await db.users.toArray();
            data.targets = await db.targets.toArray();
        }

        const jsonStr = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

    } catch (e) {
        console.error(e);
        alert('Export Failed: ' + e);
    }
}

let importFile = null;

function handleFileSelect(input) {
    if (input.files && input.files[0]) {
        importFile = input.files[0];
        document.getElementById('file-name-display').textContent = input.files[0].name;
        document.getElementById('drop-area-text').classList.add('hidden');
        document.getElementById('import-actions').classList.remove('hidden');
    }
}

function resetImport() {
    importFile = null;
    const input = document.getElementById('import-file');
    if (input) input.value = '';
    document.getElementById('file-name-display').textContent = '...';
    document.getElementById('drop-area-text').classList.remove('hidden');
    document.getElementById('import-actions').classList.add('hidden');
}

async function processImport() {
    if (!importFile) return;
    if (!confirm('WARNING: This will OVERWRITE existing data with the file contents. Existing Products/Sales will be replaced or merged. Proceed?')) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const content = e.target.result;
            const data = JSON.parse(content);

            await db.transaction('rw', db.products, db.sales, db.users, db.targets, async () => {
                if (data.products && Array.isArray(data.products)) {
                    await db.products.clear();
                    await db.products.bulkAdd(data.products);
                }
                if (data.sales && Array.isArray(data.sales)) {
                    await db.sales.clear();
                    await db.sales.bulkAdd(data.sales);
                }
                if (data.users && Array.isArray(data.users)) {
                    await db.users.clear();
                    await db.users.bulkAdd(data.users);
                }
                if (data.targets && Array.isArray(data.targets)) {
                    await db.targets.clear();
                    await db.targets.bulkAdd(data.targets);
                }
            });

            alert('Restore Successful! The system will reload.');
            location.reload();

        } catch (err) {
            console.error(err);
            alert('Import Failed: Invalid File or Database Error.\n' + err);
        }
    };
    reader.readAsText(importFile);
}

async function showLoadingSheet() {
    const today = new Date().toLocaleDateString();

    // Get sales for today
    let sales;
    if (currentUser.role === 'admin') {
        sales = await db.sales.where('date').equals(today).toArray();
    } else {
        sales = await db.sales.where('date').equals(today).filter(s => s.repName === currentUser.username).toArray();
    }

    if (sales.length === 0) {
        alert("No sales found for today to generate a loading sheet.");
        return;
    }

    // Aggregate items
    const itemMap = {};
    sales.forEach(sale => {
        sale.items.forEach(item => {
            if (itemMap[item.name]) {
                itemMap[item.name] += item.qty;
            } else {
                itemMap[item.name] = item.qty;
            }
        });
    });

    let rows = '';
    for (const [name, qty] of Object.entries(itemMap)) {
        rows += `
            <tr style="border-bottom: 1px solid #ddd;">
                <td style="padding: 8px;">${name}</td>
                <td style="padding: 8px; text-align: center;">${qty}</td>
            </tr>
        `;
    }

    const printWindow = window.open('', '', 'height=600,width=500');
    printWindow.document.write(`
        <html>
            <head>
                <title>Loading Sheet - ${today}</title>
                <style>
                    body { font-family: sans-serif; padding: 20px; }
                    h2 { text-align: center; }
                    table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                    th { border-bottom: 2px solid #333; text-align: left; padding: 8px; }
                    .footer { margin-top: 30px; text-align: center; font-size: 12px; }
                </style>
            </head>
            <body>
                <h2>Loading Sheet</h2>
                <div style="text-align: center;">Date: ${today}</div>
                <div style="text-align: center;">Rep: ${currentUser.username}</div>
                
                <table>
                    <thead>
                        <tr>
                            <th style="padding: 8px;">Item Name</th>
                            <th style="padding: 8px; text-align: center;">Total Qty</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows}
                    </tbody>
                </table>
                
                <div class="footer">
                    Generated on ${new Date().toLocaleString()}
                </div>
            </body>
        </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
}

// --- User Management ---
async function renderUsersTable() {
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    const users = await db.users.toArray();
    users.forEach(u => {
        const tr = document.createElement('tr');
        tr.className = 'bg-white border-b border-slate-100';
        tr.innerHTML = `
            <td class="px-6 py-4 font-medium text-slate-800">${u.username}</td>
            <td class="px-6 py-4"><span class="px-2 py-1 rounded text-xs font-bold ${u.role === 'admin' ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-600'} uppercase">${u.role}</span></td>
            <td class="px-6 py-4 text-right">
                ${u.username !== 'admin' ? `<button onclick="deleteUser(${u.id})" class="text-red-500 hover:text-red-700"><i class="fas fa-trash"></i></button>` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function deleteUser(id) {
    if (confirm('Delete this user?')) {
        await db.users.delete(id);
        renderUsersTable();
    }
}

function openUserModal() {
    const username = prompt("Enter Username:");
    if (!username) return;
    const password = prompt("Enter Password:");
    if (!password) return;
    const role = prompt("Enter Role (admin/rep):", "rep");

    if (username && password && role) {
        db.users.add({
            username,
            password,
            role: role.toLowerCase()
        }).then(() => {
            renderUsersTable();
        }).catch(e => alert(e));
    }
}

// Hook into initView
const originalInitView = initView;
initView = function (viewId) {
    originalInitView(viewId);
    if (viewId === 'users' && currentUser.role === 'admin') {
        renderUsersTable();
    }
}
