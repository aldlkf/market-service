const state = {
    page: 0,
    size: 10,
    totalPages: 1,
    authMode: 'login',
    token: localStorage.getItem('jwt_token') || null,
    email: localStorage.getItem('user_email') || null
};

// Элементы интерфейса
const alertBox = document.getElementById('alertBox');
const tableBody = document.getElementById('productsTableBody');
const pageInfo = document.getElementById('pageInfo');
const prevPageBtn = document.getElementById('prevPageBtn');
const nextPageBtn = document.getElementById('nextPageBtn');
const userStatus = document.getElementById('userStatus');
const logoutBtn = document.getElementById('logoutBtn');

// --- Уведомления ---
function showAlert(message, type = 'success') {
    alertBox.textContent = message;
    alertBox.className = `alert ${type}`;
    setTimeout(() => alertBox.classList.add('hidden'), 5000);
}

// --- Навигация ---
function switchSection(sectionName) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));

    document.getElementById(`section-${sectionName}`).classList.add('active');
    const activeBtn = document.querySelector(`.nav-btn[data-section="${sectionName}"]`);
    if (activeBtn) activeBtn.classList.add('active');
}

document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.section;
        if (target === 'manage') resetProductForm();
        switchSection(target);
    });
});

document.getElementById('goToCreateBtn').addEventListener('click', () => {
    resetProductForm();
    switchSection('manage');
});

document.getElementById('cancelEditBtn').addEventListener('click', () => {
    resetProductForm();
    switchSection('catalog');
});

// --- Статус авторизации ---
function updateAuthUI() {
    if (state.token) {
        userStatus.textContent = state.email || 'Авторизован';
        logoutBtn.classList.remove('hidden');
    } else {
        userStatus.textContent = 'Гость';
        logoutBtn.classList.add('hidden');
    }
}

logoutBtn.addEventListener('click', () => {
    state.token = null;
    state.email = null;
    localStorage.removeItem('jwt_token');
    localStorage.removeItem('user_email');
    updateAuthUI();
    showAlert('Вы вышли из аккаунта', 'success');
});

// --- Общий парсер ошибок с бэкенда ---
async function extractErrorMessage(response) {
    if (response.status === 401) {
        return 'Ошибка 401: Неверный email/пароль или требуется вход в аккаунт.';
    }
    if (response.status === 403) {
        return 'Ошибка 403: Недостаточно прав. Для этой операции нужна роль ADMIN.';
    }
    try {
        const data = await response.json();
        if (data.message) return data.message;
        if (data.error) return data.error;
        if (typeof data === 'object') {
            return Object.values(data).join('; ');
        }
    } catch (_) {
        // Пустое тело ответа
    }
    return `Ошибка сервера (код ${response.status})`;
}

// --- READ: Загрузка каталога ---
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

    try {
        const res = await fetch(`/api/products?${params.toString()}`);
        if (!res.ok) {
            throw new Error(await extractErrorMessage(res));
        }
        const data = await res.json();
        const products = data.content || [];
        state.totalPages = Math.max(data.totalPages || 1, 1);

        renderProducts(products);
        pageInfo.textContent = `Страница ${state.page + 1} из ${state.totalPages}`;
        prevPageBtn.disabled = state.page <= 0;
        nextPageBtn.disabled = state.page + 1 >= state.totalPages;
    } catch (err) {
        tableBody.innerHTML = `<tr><td colspan="5" class="center">${err.message}</td></tr>`;
        showAlert(err.message, 'error');
    }
}

function renderProducts(products) {
    if (!products.length) {
        tableBody.innerHTML = `<tr><td colspan="5" class="center">Товары не найдены</td></tr>`;
        return;
    }

    tableBody.innerHTML = products.map(p => `
        <tr>
            <td>${p.id}</td>
            <td>${escapeHtml(p.title)}</td>
            <td>${Number(p.price).toFixed(2)}</td>
            <td>${p.stockQuantity}</td>
            <td class="actions-cell">
                <button class="btn btn-outline" onclick="startEdit(${p.id})">Редактировать</button>
                <button class="btn btn-danger" onclick="deleteProduct(${p.id})">Удалить</button>
            </td>
        </tr>
    `).join('');
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// Фильтры и пагинация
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

prevPageBtn.addEventListener('click', () => {
    if (state.page > 0) {
        state.page--;
        loadProducts();
    }
});

nextPageBtn.addEventListener('click', () => {
    if (state.page + 1 < state.totalPages) {
        state.page++;
        loadProducts();
    }
});

// --- CREATE / UPDATE: Форма товара ---
function resetProductForm() {
    document.getElementById('productForm').reset();
    document.getElementById('productId').value = '';
    document.getElementById('formTitle').textContent = 'Добавить новый товар';
    clearProductErrors();
}

function clearProductErrors() {
    ['title', 'price', 'stockQuantity'].forEach(id => {
        document.getElementById(id).classList.remove('invalid');
    });
    document.getElementById('titleError').textContent = '';
    document.getElementById('priceError').textContent = '';
    document.getElementById('stockError').textContent = '';
}

function validateProductForm() {
    clearProductErrors();
    let valid = true;

    const title = document.getElementById('title').value.trim();
    const price = parseFloat(document.getElementById('price').value);
    const stock = parseInt(document.getElementById('stockQuantity').value, 10);

    if (!title) {
        document.getElementById('title').classList.add('invalid');
        document.getElementById('titleError').textContent = 'Название товара обязательно';
        valid = false;
    }
    if (isNaN(price) || price < 0.01) {
        document.getElementById('price').classList.add('invalid');
        document.getElementById('priceError').textContent = 'Цена должна быть больше нуля (от 0.01)';
        valid = false;
    }
    if (isNaN(stock) || stock < 0) {
        document.getElementById('stockQuantity').classList.add('invalid');
        document.getElementById('stockError').textContent = 'Количество не может быть отрицательным';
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

    const url = id ? `/api/products/${id}` : '/api/products';
    const method = id ? 'PUT' : 'POST';

    const headers = { 'Content-Type': 'application/json' };
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;

    try {
        const res = await fetch(url, {
            method,
            headers,
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            throw new Error(await extractErrorMessage(res));
        }

        showAlert(id ? 'Товар успешно обновлён' : 'Товар успешно добавлен', 'success');
        resetProductForm();
        switchSection('catalog');
        loadProducts();
    } catch (err) {
        showAlert(err.message, 'error');
    }
});

// Заполнение формы для редактирования
window.startEdit = async function (id) {
    try {
        const res = await fetch(`/api/products/${id}`);
        if (!res.ok) throw new Error(await extractErrorMessage(res));

        const product = await res.json();
        resetProductForm();
        document.getElementById('productId').value = product.id;
        document.getElementById('title').value = product.title;
        document.getElementById('price').value = product.price;
        document.getElementById('stockQuantity').value = product.stockQuantity;
        document.getElementById('formTitle').textContent = `Редактирование товара #${product.id}`;
        switchSection('manage');
    } catch (err) {
        showAlert(err.message, 'error');
    }
};

// --- DELETE: Удаление товара ---
window.deleteProduct = async function (id) {
    if (!confirm(`Удалить товар #${id}?`)) return;

    const headers = {};
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;

    try {
        const res = await fetch(`/api/products/${id}`, {
            method: 'DELETE',
            headers
        });

        if (!res.ok) {
            throw new Error(await extractErrorMessage(res));
        }

        showAlert(`Товар #${id} удалён`, 'success');
        loadProducts();
    } catch (err) {
        showAlert(err.message, 'error');
    }
};

// --- AUTH: Вход и регистрация ---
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

        if (!res.ok) {
            throw new Error(await extractErrorMessage(res));
        }

        const data = await res.json();
        const token = data.token || data.accessToken;
        if (!token) throw new Error('Сервер не вернул JWT-токен');

        state.token = token;
        state.email = email;
        localStorage.setItem('jwt_token', token);
        localStorage.setItem('user_email', email);

        updateAuthUI();
        document.getElementById('authForm').reset();
        showAlert(state.authMode === 'login' ? 'Успешный вход!' : 'Регистрация прошла успешно!', 'success');
        switchSection('catalog');
    } catch (err) {
        showAlert(err.message, 'error');
    }
});

// Инициализация
updateAuthUI();
loadProducts();