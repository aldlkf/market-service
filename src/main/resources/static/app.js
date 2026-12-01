const state = {
    page: 0,
    size: 8,
    totalPages: 1,
    ordersPage: 0,
    ordersTotalPages: 1,
    authMode: 'login',
    token: localStorage.getItem('jwt_token') || null,
    user: {
        email: localStorage.getItem('user_email') || null,
        role: localStorage.getItem('user_role') || 'USER',
        balance: Number(localStorage.getItem('user_balance') || 0)
    },
    cartItems: []
};

// --- УТИЛИТЫ ---
function formatMoney(value) {
    const num = Number(value || 0);
    return `${num.toFixed(2)} ₸`;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function formatDate(dateVal) {
    if (!dateVal) return '';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal);
    return d.toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
}

function authHeaders(withJson = false) {
    const headers = {};
    if (withJson) headers['Content-Type'] = 'application/json';
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    return headers;
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 220);
    }, 4000);
}

async function extractError(response) {
    if (response.status === 401) return 'Требуется авторизация или неверный логин/пароль.';
    if (response.status === 403) return 'Недостаточно прав (требуется роль ADMIN).';
    if (response.status === 429) return 'Слишком много запросов. Попробуйте чуть позже.';
    try {
        const data = await response.json();
        if (data.message) return data.message;
        if (data.error) return data.error;
        if (typeof data === 'object') return Object.values(data).join('; ');
    } catch (_) {}
    return `Ошибка сервера (код ${response.status})`;
}

// --- НАВИГАЦИЯ И МОДАЛКИ ---
function switchSection(section) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));

    document.getElementById(`section-${section}`).classList.add('active');
    const btn = document.querySelector(`.nav-item[data-section="${section}"]`);
    if (btn) btn.classList.add('active');

    if (section === 'orders') loadOrders();
    if (section === 'admin') loadAdminProducts();
}

document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => switchSection(btn.dataset.section));
});

document.getElementById('brandLogo').addEventListener('click', () => switchSection('catalog'));
document.getElementById('heroAddProductBtn').addEventListener('click', () => {
    resetProductForm();
    switchSection('admin');
});

function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
}

document.querySelectorAll('[data-close-modal]').forEach(el => {
    el.addEventListener('click', () => closeModal(el.dataset.closeModal));
});

document.getElementById('openAuthBtn').addEventListener('click', () => openModal('authModal'));
document.getElementById('balanceBtn').addEventListener('click', () => {
    document.getElementById('modalCurrentBalance').textContent = formatMoney(state.user.balance);
    openModal('balanceModal');
});

// Корзина Drawer
function openCartDrawer() {
    document.getElementById('cartOverlay').classList.remove('hidden');
    document.getElementById('cartDrawer').classList.add('open');
    if (state.token) loadCart();
}

function closeCartDrawer() {
    document.getElementById('cartOverlay').classList.add('hidden');
    document.getElementById('cartDrawer').classList.remove('open');
}

document.getElementById('openCartBtn').addEventListener('click', openCartDrawer);
document.getElementById('closeCartBtn').addEventListener('click', closeCartDrawer);
document.getElementById('cartOverlay').addEventListener('click', closeCartDrawer);

// --- ПРОФИЛЬ И АВТОРИЗАЦИЯ ---
function updateAuthUI() {
    const isAuth = Boolean(state.token);
    document.getElementById('guestActions').classList.toggle('hidden', isAuth);
    document.getElementById('userActions').classList.toggle('hidden', !isAuth);
    document.getElementById('balanceBtn').classList.toggle('hidden', !isAuth);

    if (isAuth) {
        document.getElementById('headerEmail').textContent = state.user.email || 'Пользователь';
        document.getElementById('headerRole').textContent = state.user.role || 'USER';
        document.getElementById('headerBalance').textContent = formatMoney(state.user.balance);
    } else {
        document.getElementById('cartCountBadge').textContent = '0';
    }
}

async function fetchUserProfile() {
    if (!state.token) return;
    try {
        const res = await fetch('/api/users/me', { headers: authHeaders() });
        if (res.status === 401) {
            logout(false);
            return;
        }
        if (!res.ok) return;
        const data = await res.json();
        state.user.email = data.email || state.user.email;
        state.user.role = data.role || 'USER';
        state.user.balance = Number(data.balance ?? 0);

        localStorage.setItem('user_email', state.user.email);
        localStorage.setItem('user_role', state.user.role);
        localStorage.setItem('user_balance', String(state.user.balance));
        updateAuthUI();
    } catch (_) {}
}

function logout(notify = true) {
    state.token = null;
    state.cartItems = [];
    state.user = { email: null, role: 'USER', balance: 0 };
    localStorage.removeItem('jwt_token');
    localStorage.removeItem('user_email');
    localStorage.removeItem('user_role');
    localStorage.removeItem('user_balance');
    updateAuthUI();
    renderCart([], 0);
    if (notify) showToast('Вы вышли из аккаунта', 'info');
}

document.getElementById('logoutBtn').addEventListener('click', () => logout(true));

// Переключение Вход / Регистрация
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.authMode = btn.dataset.authMode;
        document.getElementById('authSubmitBtn').textContent =
            state.authMode === 'login' ? 'Войти' : 'Зарегистрироваться';
    });
});

document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    document.getElementById('emailError').textContent = '';
    document.getElementById('passwordError').textContent = '';

    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;

    let valid = true;
    if (!email || !email.includes('@')) {
        document.getElementById('emailError').textContent = 'Введите корректный email';
        valid = false;
    }
    if (!password || password.length < 4) {
        document.getElementById('passwordError').textContent = 'Пароль должен быть не короче 4 символов';
        valid = false;
    }
    if (!valid) return;

    const endpoint = state.authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        if (!res.ok) throw new Error(await extractError(res));

        const data = await res.json();
        const token = data.token || data.accessToken;
        if (!token) throw new Error('Сервер не вернул токен');

        state.token = token;
        state.user.email = email;
        localStorage.setItem('jwt_token', token);
        localStorage.setItem('user_email', email);

        closeModal('authModal');
        document.getElementById('authForm').reset();
        updateAuthUI();
        await fetchUserProfile();
        await loadCart();
        showToast(state.authMode === 'login' ? 'Успешный вход!' : 'Аккаунт создан!', 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
});

// --- ПОПОЛНЕНИЕ БАЛАНСА ---
document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
        document.getElementById('topUpAmount').value = chip.dataset.amount;
    });
});

document.getElementById('topUpForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('topUpError');
    errorEl.textContent = '';

    const amount = parseFloat(document.getElementById('topUpAmount').value);
    if (isNaN(amount) || amount <= 0) {
        errorEl.textContent = 'Введите сумму больше нуля';
        return;
    }

    try {
        const res = await fetch('/api/users/balance/top-up', {
            method: 'POST',
            headers: authHeaders(true),
            body: JSON.stringify({ amount })
        });
        if (!res.ok) throw new Error(await extractError(res));

        const data = await res.json();
        state.user.balance = Number(data.newBalance ?? (state.user.balance + amount));
        localStorage.setItem('user_balance', String(state.user.balance));
        updateAuthUI();
        document.getElementById('topUpForm').reset();
        closeModal('balanceModal');
        showToast(`Баланс пополнен. Доступно: ${formatMoney(state.user.balance)}`, 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
});

// --- КАТАЛОГ ТОВАРОВ (READ) ---
async function loadProducts() {
    const query = document.getElementById('searchQuery').value.trim();
    const minPrice = document.getElementById('minPrice').value;
    const maxPrice = document.getElementById('maxPrice').value;
    const [sortBy, direction] = document.getElementById('sortSelect').value.split(',');

    const params = new URLSearchParams({
        page: state.page,
        size: state.size,
        sortBy,
        direction
    });
    if (query) params.append('query', query);
    if (minPrice) params.append('minPrice', minPrice);
    if (maxPrice) params.append('maxPrice', maxPrice);

    const grid = document.getElementById('productsGrid');
    try {
        const res = await fetch(`/api/products?${params.toString()}`);
        if (!res.ok) throw new Error(await extractError(res));

        const data = await res.json();
        const products = data.content || [];
        state.totalPages = Math.max(data.totalPages || 1, 1);

        renderCatalogCards(products);
        document.getElementById('pageInfo').textContent = `Страница ${state.page + 1} из ${state.totalPages}`;
        document.getElementById('prevPageBtn').disabled = state.page <= 0;
        document.getElementById('nextPageBtn').disabled = state.page + 1 >= state.totalPages;
    } catch (err) {
        grid.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
        showToast(err.message, 'error');
    }
}

function renderCatalogCards(products) {
    const grid = document.getElementById('productsGrid');
    if (!products.length) {
        grid.innerHTML = `<div class="empty-state">По вашему запросу товары не найдены.</div>`;
        return;
    }

    grid.innerHTML = products.map(p => {
        const stock = Number(p.stockQuantity ?? 0);
        const stockClass = stock === 0 ? 'out-stock' : stock <= 5 ? 'low-stock' : 'in-stock';
        const stockLabel = stock === 0 ? 'Нет в наличии' : `В наличии: ${stock}`;

        return `
            <article class="product-card">
                <div>
                    <div class="product-top">
                        <span class="product-id">#${p.id}</span>
                        <span class="stock-badge ${stockClass}">${stockLabel}</span>
                    </div>
                    <h3 class="product-title">${escapeHtml(p.title)}</h3>
                    <div class="product-price">${formatMoney(p.price)}</div>
                </div>
                <div class="product-actions">
                    <input type="number" class="qty-input" id="qty-${p.id}" value="1" min="1" max="${Math.max(stock, 1)}" ${stock === 0 ? 'disabled' : ''}>
                    <button class="btn btn-primary full-width" onclick="addToCart(${p.id})" ${stock === 0 ? 'disabled' : ''}>
                        ${stock === 0 ? 'Нет на складе' : 'В корзину'}
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

document.getElementById('filterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.page = 0;
    loadProducts();
});

document.getElementById('resetFilterBtn').addEventListener('click', () => {
    document.getElementById('filterForm').reset();
    state.page = 0;
    loadProducts();
});

document.getElementById('prevPageBtn').addEventListener('click', () => {
    if (state.page > 0) { state.page--; loadProducts(); }
});

document.getElementById('nextPageBtn').addEventListener('click', () => {
    if (state.page + 1 < state.totalPages) { state.page++; loadProducts(); }
});

// --- КОРЗИНА И ОПЛАТА (CART + CHECKOUT) ---
async function loadCart() {
    if (!state.token) {
        renderCart([], 0);
        return;
    }
    try {
        const res = await fetch('/api/cart', { headers: authHeaders() });
        if (!res.ok) return;
        const data = await res.json();
        const items = data.items || data.cartItems || [];
        const total = data.totalPrice ?? data.totalAmount ?? items.reduce((sum, i) => {
            const p = Number(i.price ?? i.productPrice ?? i.product?.price ?? 0);
            const q = Number(i.quantity ?? 1);
            return sum + (Number(i.subtotal ?? (p * q)));
        }, 0);

        state.cartItems = items;
        renderCart(items, total);
    } catch (_) {}
}

function renderCart(items, total) {
    const container = document.getElementById('cartItemsContainer');
    const totalCount = items.reduce((acc, item) => acc + Number(item.quantity ?? 1), 0);
    document.getElementById('cartCountBadge').textContent = String(totalCount);
    document.getElementById('cartTotalPrice').textContent = formatMoney(total);
    document.getElementById('checkoutBtn').disabled = items.length === 0;
    document.getElementById('clearCartBtn').disabled = items.length === 0;

    if (!state.token) {
        container.innerHTML = `<div class="empty-state">Войдите в аккаунт, чтобы пользоваться корзиной.</div>`;
        return;
    }

    if (!items.length) {
        container.innerHTML = `<div class="empty-state">Ваша корзина пока пуста.</div>`;
        return;
    }

    container.innerHTML = items.map(item => {
        const title = item.productTitle || item.title || item.product?.title || `Товар #${item.productId}`;
        const price = Number(item.price ?? item.productPrice ?? item.product?.price ?? 0);
        const qty = Number(item.quantity ?? 1);
        const sub = Number(item.subtotal ?? (price * qty));
        return `
            <div class="cart-item">
                <div>
                    <div class="cart-item-title">${escapeHtml(title)}</div>
                    <div class="cart-item-sub">${qty} шт. × ${formatMoney(price)} = <strong>${formatMoney(sub)}</strong></div>
                </div>
                <button class="btn btn-outline btn-sm" onclick="removeCartItem(${item.id})">Удалить</button>
            </div>
        `;
    }).join('');
}

window.addToCart = async function (productId) {
    if (!state.token) {
        showToast('Сначала войдите в аккаунт', 'info');
        openModal('authModal');
        return;
    }
    const qtyInput = document.getElementById(`qty-${productId}`);
    const quantity = Math.max(1, parseInt(qtyInput?.value || '1', 10));

    try {
        const res = await fetch('/api/cart/items', {
            method: 'POST',
            headers: authHeaders(true),
            body: JSON.stringify({ productId, quantity })
        });
        if (!res.ok) throw new Error(await extractError(res));

        await loadCart();
        showToast('Товар добавлен в корзину', 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
};

window.removeCartItem = async function (cartItemId) {
    try {
        const res = await fetch(`/api/cart/items/${cartItemId}`, {
            method: 'DELETE',
            headers: authHeaders()
        });
        if (!res.ok) throw new Error(await extractError(res));
        await loadCart();
        showToast('Позиция удалена', 'info');
    } catch (err) {
        showToast(err.message, 'error');
    }
};

document.getElementById('clearCartBtn').addEventListener('click', async () => {
    try {
        const res = await fetch('/api/cart', {
            method: 'DELETE',
            headers: authHeaders()
        });
        if (!res.ok) throw new Error(await extractError(res));
        await loadCart();
        showToast('Корзина очищена', 'info');
    } catch (err) {
        showToast(err.message, 'error');
    }
});

document.getElementById('checkoutBtn').addEventListener('click', async () => {
    try {
        const res = await fetch('/api/cart/checkout', {
            method: 'POST',
            headers: authHeaders()
        });
        if (!res.ok) throw new Error(await extractError(res));

        closeCartDrawer();
        await Promise.all([loadCart(), fetchUserProfile(), loadProducts()]);
        showToast('Заказ успешно оплачен и оформлен!', 'success');
        switchSection('orders');
    } catch (err) {
        showToast(err.message, 'error');
    }
});

// --- ЗАКАЗЫ И ДОСТАВКА ---
async function loadOrders() {
    const container = document.getElementById('ordersContainer');
    if (!state.token) {
        container.innerHTML = `<div class="empty-state">Войдите в аккаунт, чтобы просматривать заказы и доставку.</div>`;
        return;
    }

    try {
        const res = await fetch(`/api/orders/my?page=${state.ordersPage}&size=10&sortBy=createdAt&direction=desc`, {
            headers: authHeaders()
        });
        if (!res.ok) throw new Error(await extractError(res));

        const data = await res.json();
        const orders = data.content || [];
        state.ordersTotalPages = Math.max(data.totalPages || 1, 1);

        document.getElementById('ordersPageInfo').textContent = `Страница ${state.ordersPage + 1} из ${state.ordersTotalPages}`;
        document.getElementById('prevOrdersBtn').disabled = state.ordersPage <= 0;
        document.getElementById('nextOrdersBtn').disabled = state.ordersPage + 1 >= state.ordersTotalPages;

        if (!orders.length) {
            container.innerHTML = `<div class="empty-state">У вас пока нет оформленных заказов.</div>`;
            return;
        }

        const isAdmin = state.user.role === 'ADMIN';

        container.innerHTML = orders.map(order => {
            const status = order.status || 'PAID';
            const title = order.productTitle || order.product?.title || `Товар #${order.productId || ''}`;
            const qty = order.quantity ?? 1;
            const total = order.totalPrice ?? order.totalAmount ?? 0;

            const stepPaid = status !== 'CANCELED';
            const stepShipped = status === 'SHIPPED' || status === 'DELIVERED';
            const stepDelivered = status === 'DELIVERED';

            let actionButtons = '';
            if (status === 'PAID') {
                actionButtons += `<button class="btn btn-outline btn-sm" onclick="cancelOrder(${order.id})">Отменить и вернуть деньги</button>`;
                if (isAdmin) {
                    actionButtons += `<button class="btn btn-primary btn-sm" onclick="updateOrderStatus(${order.id}, 'SHIPPED')">Отправить (SHIPPED)</button>`;
                }
            } else if (status === 'SHIPPED' && isAdmin) {
                actionButtons += `<button class="btn btn-success btn-sm" onclick="updateOrderStatus(${order.id}, 'DELIVERED')">Подтвердить доставку (DELIVERED)</button>`;
            }

            return `
                <div class="order-card">
                    <div class="order-header">
                        <div class="order-meta">
                            <span class="order-number">Заказ #${order.id}</span>
                            <span class="order-date">${formatDate(order.createdAt)}</span>
                        </div>
                        <span class="status-badge status-${status}">${status}</span>
                    </div>

                    <div class="order-body">
                        <div>
                            <div class="order-product-name">${escapeHtml(title)}</div>
                            <div class="order-qty">Количество: ${qty} шт.</div>
                        </div>
                        <div class="order-total">${formatMoney(total)}</div>
                    </div>

                    ${status !== 'CANCELED' ? `
                        <div class="delivery-track">
                            <span class="track-step ${stepPaid ? 'done' : ''}">1. Оплачен</span>
                            <span class="track-line ${stepShipped ? 'done' : ''}"></span>
                            <span class="track-step ${stepShipped ? 'done' : ''}">2. В пути</span>
                            <span class="track-line ${stepDelivered ? 'done' : ''}"></span>
                            <span class="track-step ${stepDelivered ? 'done' : ''}">3. Доставлен</span>
                        </div>
                    ` : ''}

                    ${actionButtons ? `<div class="order-footer">${actionButtons}</div>` : ''}
                </div>
            `;
        }).join('');
    } catch (err) {
        container.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
    }
}

document.getElementById('refreshOrdersBtn').addEventListener('click', loadOrders);
document.getElementById('prevOrdersBtn').addEventListener('click', () => {
    if (state.ordersPage > 0) { state.ordersPage--; loadOrders(); }
});
document.getElementById('nextOrdersBtn').addEventListener('click', () => {
    if (state.ordersPage + 1 < state.ordersTotalPages) { state.ordersPage++; loadOrders(); }
});

window.cancelOrder = async function (orderId) {
    if (!confirm(`Отменить заказ #${orderId} и вернуть средства на баланс?`)) return;
    try {
        const res = await fetch(`/api/orders/${orderId}/cancel`, {
            method: 'POST',
            headers: authHeaders()
        });
        if (!res.ok) throw new Error(await extractError(res));

        await Promise.all([loadOrders(), fetchUserProfile(), loadProducts()]);
        showToast(`Заказ #${orderId} отменён, средства возвращены`, 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
};

window.updateOrderStatus = async function (orderId, newStatus) {
    try {
        const res = await fetch(`/api/orders/${orderId}/status`, {
            method: 'PATCH',
            headers: authHeaders(true),
            body: JSON.stringify({ status: newStatus })
        });
        if (!res.ok) throw new Error(await extractError(res));

        await loadOrders();
        showToast(`Статус заказа #${orderId} изменён на ${newStatus}`, 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- АДМИН-ПАНЕЛЬ (CRUD ТОВАРОВ) ---
async function loadAdminProducts() {
    const tbody = document.getElementById('adminTableBody');
    try {
        const res = await fetch('/api/products?page=0&size=50&sortBy=id&direction=desc');
        if (!res.ok) throw new Error(await extractError(res));

        const data = await res.json();
        const products = data.content || [];
        document.getElementById('adminTotalBadge').textContent = `Всего: ${data.totalElements ?? products.length}`;

        if (!products.length) {
            tbody.innerHTML = `<tr><td colspan="5" class="center">Товаров пока нет</td></tr>`;
            return;
        }

        tbody.innerHTML = products.map(p => `
            <tr>
                <td>#${p.id}</td>
                <td><strong>${escapeHtml(p.title)}</strong></td>
                <td>${formatMoney(p.price)}</td>
                <td>${p.stockQuantity}</td>
                <td class="actions-cell">
                    <button class="btn btn-outline btn-sm" onclick="startEdit(${p.id})">Изм.</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteProduct(${p.id})">Удал.</button>
                </td>
            </tr>
        `).join('');
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="5" class="center">${escapeHtml(err.message)}</td></tr>`;
    }
}

function resetProductForm() {
    document.getElementById('productForm').reset();
    document.getElementById('productId').value = '';
    document.getElementById('formTitle').textContent = 'Добавить новый товар';
    ['title', 'price', 'stockQuantity'].forEach(id => document.getElementById(id).classList.remove('invalid'));
    ['titleError', 'priceError', 'stockError'].forEach(id => document.getElementById(id).textContent = '');
}

document.getElementById('cancelEditBtn').addEventListener('click', resetProductForm);

function validateProductForm() {
    ['title', 'price', 'stockQuantity'].forEach(id => document.getElementById(id).classList.remove('invalid'));
    ['titleError', 'priceError', 'stockError'].forEach(id => document.getElementById(id).textContent = '');

    let valid = true;
    const title = document.getElementById('title').value.trim();
    const price = parseFloat(document.getElementById('price').value);
    const stock = parseInt(document.getElementById('stockQuantity').value, 10);

    if (!title) {
        document.getElementById('title').classList.add('invalid');
        document.getElementById('titleError').textContent = 'Название обязательно';
        valid = false;
    }
    if (isNaN(price) || price < 0.01) {
        document.getElementById('price').classList.add('invalid');
        document.getElementById('priceError').textContent = 'Цена должна быть >= 0.01';
        valid = false;
    }
    if (isNaN(stock) || stock < 0) {
        document.getElementById('stockQuantity').classList.add('invalid');
        document.getElementById('stockError').textContent = 'Количество не может быть < 0';
        valid = false;
    }
    return valid;
}

document.getElementById('productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateProductForm()) return;

    const id = document.getElementById('productId').value;
    const payload = {
        title: document.getElementById('title').value.trim(),
        price: parseFloat(document.getElementById('price').value),
        stockQuantity: parseInt(document.getElementById('stockQuantity').value, 10)
    };

    try {
        const res = await fetch(id ? `/api/products/${id}` : '/api/products', {
            method: id ? 'PUT' : 'POST',
            headers: authHeaders(true),
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error(await extractError(res));

        showToast(id ? 'Товар обновлён' : 'Товар создан', 'success');
        resetProductForm();
        await Promise.all([loadProducts(), loadAdminProducts()]);
    } catch (err) {
        showToast(err.message, 'error');
    }
});

window.startEdit = async function (id) {
    try {
        const res = await fetch(`/api/products/${id}`);
        if (!res.ok) throw new Error(await extractError(res));
        const p = await res.json();

        resetProductForm();
        document.getElementById('productId').value = p.id;
        document.getElementById('title').value = p.title;
        document.getElementById('price').value = p.price;
        document.getElementById('stockQuantity').value = p.stockQuantity;
        document.getElementById('formTitle').textContent = `Редактирование товара #${p.id}`;
        switchSection('admin');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
        showToast(err.message, 'error');
    }
};

window.deleteProduct = async function (id) {
    if (!confirm(`Удалить товар #${id}?`)) return;
    try {
        const res = await fetch(`/api/products/${id}`, {
            method: 'DELETE',
            headers: authHeaders()
        });
        if (!res.ok) throw new Error(await extractError(res));

        showToast(`Товар #${id} удалён`, 'info');
        await Promise.all([loadProducts(), loadAdminProducts()]);
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// --- ИНИЦИАЛИЗАЦИЯ ---
updateAuthUI();
loadProducts();
if (state.token) {
    fetchUserProfile();
    loadCart();
}