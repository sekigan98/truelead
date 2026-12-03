
const user = TrueLeadAPI.user();
const messageBox = document.querySelector('[data-message]');

if (!user) location.href = '/admin-login';
if (user?.role !== 'admin') location.href = '/panel';

document.querySelector('[data-admin-name]').textContent = user?.name || 'Admin';
document.querySelector('[data-logout]')?.addEventListener('click', async () => {
  await TrueLeadAPI.logout();
  location.href = '/admin-login';
});

let adminState = { overview: null, agencies: [], pricing: null };

function openAdminModal(name) {
  document.querySelector(`[data-admin-modal="${name}"]`)?.classList.add('open');
}

function closeAdminModals() {
  document.querySelectorAll('[data-admin-modal]').forEach(modal => modal.classList.remove('open'));
}

function dateInputValue(value, fallbackDays = 30) {
  const parsed = value ? new Date(value) : new Date(Date.now() + fallbackDays * 86400000);
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date(Date.now() + fallbackDays * 86400000) : parsed;
  return safeDate.toISOString().slice(0, 10);
}

document.querySelectorAll('[data-close-admin-modal]').forEach(button => button.addEventListener('click', closeAdminModals));
document.querySelectorAll('[data-admin-modal]').forEach(modal => modal.addEventListener('click', event => {
  if (event.target === modal) closeAdminModals();
}));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeAdminModals();
});

function escapeHtml(value = '') {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function setAdminTab(tab) {
  document.querySelectorAll('[data-admin-tab]').forEach(btn => btn.classList.toggle('active', btn.dataset.adminTab === tab));
  document.querySelectorAll('[data-admin-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.adminPanel !== tab));
}
document.querySelectorAll('[data-admin-tab]').forEach(btn => btn.addEventListener('click', () => setAdminTab(btn.dataset.adminTab)));

function renderOverview() {
  const m = adminState.overview?.metrics || {};
  for (const [key, value] of Object.entries(m)) {
    const el = document.querySelector(`[data-admin-metric="${key}"]`);
    if (el) el.textContent = value ?? 0;
  }

  const events = adminState.overview?.recentEvents || [];
  document.querySelector('[data-admin-events]').innerHTML = events.length
    ? events.map(ev => `
      <article class="soft client-card">
        <strong>${escapeHtml(ev.type)}</strong>
        <p>${escapeHtml(ev.message)}</p>
        <small>${TLUtils.formatDate(ev.createdAt)}</small>
      </article>
    `).join('')
    : '<p class="muted">Todavía no hay actividad.</p>';
}

function renderAgencies() {
  const body = document.querySelector('[data-agencies-table]');
  body.innerHTML = adminState.agencies.length ? adminState.agencies.map(a => `
    <tr>
      <td>
        <strong>${escapeHtml(a.name)}</strong><br>
        <small>${escapeHtml((a.users || []).map(u => u.email).join(', ') || '-')}</small>
      </td>
      <td><span class="tag ${TLUtils.statusClass(a.status)}">${escapeHtml(a.status)}</span></td>
      <td>${escapeHtml(a.plan || '-')}</td>
      <td>${(a.users || []).map(u => `<div><strong>${escapeHtml(u.name)}</strong><br><small>Actividad: ${escapeHtml(TLUtils.formatDate(u.lastSeenAt || u.lastLoginAt))}</small><br>${u.role !== 'admin' ? `<button class="btn btn-secondary btn-small" data-password-user-id="${escapeHtml(u.id)}">Contraseña</button>` : ''}</div>`).join('')}</td>
      <td>${a.projectsCount || 0}</td>
      <td>
        <strong>${a.leadsCount || 0}</strong><br>
        <small>${a.messagesCount || 0} mensajes · ${a.purchasesCount || 0} comprob.</small>
      </td>
      <td>${TLUtils.formatDate(a.expiresAt)}</td>
      <td>
        <div class="actions">
          <button class="btn btn-primary btn-small" data-activate="${escapeHtml(a.id)}">Activar</button>
          <button class="btn btn-secondary btn-small" data-change-plan="${escapeHtml(a.id)}">Plan</button>
          <button class="btn btn-secondary btn-small" data-payment="${escapeHtml(a.id)}">Pago</button>
          <button class="btn btn-danger btn-small" data-suspend="${escapeHtml(a.id)}">Suspender</button>
          <button class="btn btn-danger btn-small" data-clear-history="${escapeHtml(a.id)}">Borrar historial</button>
        </div>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="8">No hay agencias.</td></tr>';

  body.querySelectorAll('[data-password-user-id]').forEach(btn => btn.addEventListener('click', () => openPasswordForm(btn.dataset.passwordUserId)));
  body.querySelectorAll('[data-activate]').forEach(btn => btn.addEventListener('click', () => updateAgencyStatus(btn.dataset.activate, 'active')));
  body.querySelectorAll('[data-suspend]').forEach(btn => btn.addEventListener('click', () => updateAgencyStatus(btn.dataset.suspend, 'suspended')));
  body.querySelectorAll('[data-payment]').forEach(btn => btn.addEventListener('click', () => createPayment(btn.dataset.payment)));
  body.querySelectorAll('[data-change-plan]').forEach(btn => btn.addEventListener('click', () => changePlan(btn.dataset.changePlan)));
  body.querySelectorAll('[data-clear-history]').forEach(btn => btn.addEventListener('click', () => clearAgencyHistory(btn.dataset.clearHistory)));
}

function allPayments() {
  return adminState.agencies.flatMap(a => (a.payments || []).map(p => ({ ...p, agencyName: a.name })));
}

function renderPayments() {
  const payments = allPayments().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const body = document.querySelector('[data-payments-table]');
  body.innerHTML = payments.length ? payments.map(p => `
    <tr>
      <td>${escapeHtml(p.agencyName)}</td>
      <td>${escapeHtml(p.plan || '-')}</td>
      <td>${escapeHtml(p.currency || 'ARS')} ${Number(p.amount || 0).toLocaleString('es-AR')}</td>
      <td><span class="tag ${TLUtils.statusClass(p.status)}">${escapeHtml(p.status)}</span></td>
      <td>${escapeHtml(p.method || 'manual')}</td>
      <td>${TLUtils.formatDate(p.createdAt)}</td>
      <td>
        <div class="actions">
          <button class="btn btn-primary btn-small" data-approve-payment="${escapeHtml(p.id)}">Aprobar</button>
          <button class="btn btn-danger btn-small" data-reject-payment="${escapeHtml(p.id)}">Rechazar</button>
        </div>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="7">No hay pagos.</td></tr>';

  body.querySelectorAll('[data-approve-payment]').forEach(btn => btn.addEventListener('click', () => validatePayment(btn.dataset.approvePayment, 'approved')));
  body.querySelectorAll('[data-reject-payment]').forEach(btn => btn.addEventListener('click', () => validatePayment(btn.dataset.rejectPayment, 'rejected')));
}

function renderPricing() {
  const pricing = adminState.pricing;
  const grid = document.querySelector('[data-admin-pricing-grid]');
  const rateNote = document.querySelector('[data-rate-note]');
  if (!pricing || !grid) return;

  rateNote.textContent = `Tipo de cambio activo en Render: 1 USD = $${Number(pricing.usdArsRate).toLocaleString('es-AR')} ARS. Para cambiarlo, editá TRUELEAD_USD_ARS_RATE en Environment de Render y redeploy.`;

  grid.innerHTML = pricing.plans.map(plan => `
    <article class="card price-card ${plan.featured ? 'featured' : ''}">
      <span class="pill">${escapeHtml(plan.name)}</span>
      <h3>${escapeHtml(plan.title)}</h3>
      <strong class="price">${escapeHtml(plan.displayPrice)}${plan.displaySuffix ? `<span>${escapeHtml(plan.displaySuffix)}</span>` : ''}</strong>
      <p class="muted">USD base: ${plan.usdMonthly == null ? 'Consultar' : `USD ${plan.usdMonthly}`}</p>
      <p class="muted">ARS calculado: ${plan.arsMonthly == null ? 'Consultar' : `$${Number(plan.arsMonthly).toLocaleString('es-AR')}`}</p>
      <ul>${plan.features.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
    </article>
  `).join('');
}

async function loadAdmin() {
  try {
    const [overview, agencies, pricing] = await Promise.all([
      TrueLeadAPI.get('/api/admin/overview'),
      TrueLeadAPI.get('/api/admin/agencies'),
      TrueLeadAPI.get('/api/admin/pricing?country=AR')
    ]);
    adminState.overview = overview;
    adminState.agencies = agencies.agencies || [];
    adminState.pricing = pricing;
    renderOverview();
    renderAgencies();
    renderPayments();
    renderPricing();
  } catch (error) {
    TLUtils.showMessage(messageBox, error.message, 'error');
  }
}

async function updateAgencyStatus(id, status) {
  try {
    await TrueLeadAPI.patch(`/api/admin/agencies/${id}/status`, { status });
    TLUtils.showMessage(messageBox, `Agencia actualizada: ${status}`, 'success');
    await loadAdmin();
  } catch (error) {
    TLUtils.showMessage(messageBox, error.message, 'error');
  }
}

function changePlan(agencyId) {
  const agency = adminState.agencies.find(a => a.id === agencyId);
  const form = document.querySelector('[data-admin-plan-form]');
  if (!agency || !form) return;
  form.elements.agencyId.value = agency.id;
  form.elements.plan.value = agency.plan || 'pro';
  form.elements.expiresAt.value = dateInputValue(agency.expiresAt);
  document.querySelector('[data-admin-plan-agency]').textContent = `${agency.name} · plan actual: ${agency.plan || 'sin plan'}`;
  openAdminModal('plan');
}

async function saveAgencyPlan(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const agencyId = form.elements.agencyId.value;
  const plan = form.elements.plan.value;
  try {
    const expiresAt = new Date(`${form.elements.expiresAt.value}T23:59:59`).toISOString();
    await TrueLeadAPI.patch(`/api/admin/agencies/${agencyId}/plan`, {
      plan,
      expiresAt,
      planStatus: 'active',
      activate: true
    });
    TLUtils.showMessage(messageBox, `Plan actualizado a ${plan}.`, 'success');
    closeAdminModals();
    await loadAdmin();
  } catch (error) {
    TLUtils.showMessage(messageBox, error.message, 'error');
  }
}


async function clearAgencyHistory(agencyId) {
  const agency = adminState.agencies.find(a => a.id === agencyId);
  if (!agency) return;

  const warning = `Vas a borrar historial de ${agency.name}: ${agency.leadsCount || 0} leads, ${agency.messagesCount || 0} mensajes y ${agency.purchasesCount || 0} comprobantes.\n\nNo elimina clientes, proyectos, usuarios, pagos ni WhatsApps vinculados.`;
  if (!confirm(warning)) return;

  const confirmation = prompt('Para confirmar escribí BORRAR:', '');
  if (confirmation !== 'BORRAR') return;

  try {
    const result = await TrueLeadAPI.delete(`/api/admin/agencies/${agencyId}/history`);
    const removed = result.removed || {};
    TLUtils.showMessage(messageBox, `Historial eliminado. Leads: ${removed.preleads || 0}, mensajes: ${removed.whatsappMessages || 0}, comprobantes: ${removed.purchases || 0}.`, 'success');
    await loadAdmin();
  } catch (error) {
    TLUtils.showMessage(messageBox, error.message, 'error');
  }
}

function createPayment(agencyId) {
  const agency = adminState.agencies.find(a => a.id === agencyId);
  const form = document.querySelector('[data-admin-payment-form]');
  if (!agency || !form) return;
  form.elements.agencyId.value = agency.id;
  if (['starter', 'pro', 'agency', 'enterprise'].includes(agency.plan)) form.elements.plan.value = agency.plan;
  document.querySelector('[data-admin-payment-agency]').textContent = `${agency.name} · el pago quedará pendiente hasta validarlo.`;
  openAdminModal('payment');
}

async function savePayment(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const agencyId = form.elements.agencyId.value;
  try {
    await TrueLeadAPI.post(`/api/admin/agencies/${agencyId}/payments`, {
      amount: Number(form.elements.amount.value || 0),
      currency: form.elements.currency.value,
      plan: form.elements.plan.value,
      status: 'pending',
      method: form.elements.method.value,
      notes: form.elements.notes.value.trim() || 'Pago cargado desde backoffice.'
    });
    TLUtils.showMessage(messageBox, 'Pago cargado correctamente.', 'success');
    closeAdminModals();
    await loadAdmin();
  } catch (error) {
    TLUtils.showMessage(messageBox, error.message, 'error');
  }
}

async function validatePayment(paymentId, status) {
  try {
    await TrueLeadAPI.patch(`/api/admin/payments/${paymentId}/validate`, { status });
    TLUtils.showMessage(messageBox, `Pago ${status}.`, 'success');
    await loadAdmin();
  } catch (error) {
    TLUtils.showMessage(messageBox, error.message, 'error');
  }
}

document.querySelectorAll('[data-reload-admin]').forEach(btn => btn.addEventListener('click', loadAdmin));
document.querySelector('[data-admin-plan-form]')?.addEventListener('submit', saveAgencyPlan);
document.querySelector('[data-admin-payment-form]')?.addEventListener('submit', savePayment);

const userForm = document.querySelector('[data-admin-user-form]');
const passwordForm = document.querySelector('[data-admin-password-form]');
document.querySelector('[data-create-user]')?.addEventListener('click', () => {
  userForm.reset();
  userForm.querySelector('[data-user-error]').classList.add('hidden');
  userForm.elements.agencyId.innerHTML = '<option value="">Nueva agencia</option>' + adminState.agencies.filter(a => !a.users.some(u => u.role === 'admin')).map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join('');
  userForm.elements.agencyName.required = true;
  userForm.elements.agencyName.disabled = false;
  openAdminModal('user');
});
userForm?.elements.agencyId.addEventListener('change', () => {
  userForm.elements.agencyName.disabled = Boolean(userForm.elements.agencyId.value);
  userForm.elements.agencyName.required = !userForm.elements.agencyId.value;
});
function openPasswordForm(id) {
  const target = adminState.agencies.flatMap(a => a.users || []).find(u => u.id === id);
  if (!target) return;
  passwordForm.reset();
  passwordForm.querySelector('[data-password-error]').classList.add('hidden');
  passwordForm.elements.userId.value = id;
  passwordForm.querySelector('[data-password-user]').textContent = target.email;
  openAdminModal('password');
}
async function submitUserForm(event, kind) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const errorBox = form.querySelector(kind === 'user' ? '[data-user-error]' : '[data-password-error]');
  const data = Object.fromEntries(new FormData(form));
  if (kind === 'password' && data.password !== data.confirmation) return TLUtils.showMessage(errorBox, 'Las contraseñas no coinciden.', 'error');
  button.disabled = true;
  try {
    if (kind === 'user') await TrueLeadAPI.post('/api/admin/users', data);
    else await TrueLeadAPI.patch(`/api/admin/users/${encodeURIComponent(data.userId)}/password`, { password: data.password });
    form.reset();
    closeAdminModals();
    TLUtils.showMessage(messageBox, kind === 'user' ? 'Usuario creado.' : 'Contraseña actualizada.', 'success');
    await loadAdmin();
  } catch (error) { TLUtils.showMessage(errorBox, error.message, 'error'); }
  finally { button.disabled = false; }
}
userForm?.addEventListener('submit', event => submitUserForm(event, 'user'));
passwordForm?.addEventListener('submit', event => submitUserForm(event, 'password'));
loadAdmin();
