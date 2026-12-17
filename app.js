const byId = id => document.getElementById(id);
const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const longDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const dayAndMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const fullDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const monthName = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const budgetForm = byId('budget-form');
const expenseForm = byId('expense-form');
const dialog = byId('expense-dialog');
const routeIds = ['welcome', 'dashboard', 'review', 'history', 'settings'];
let db;
let months;
let saving = false;
let liveDate = new Date();
let activeView = '';
let reviewStart = '';
let editingId = null;
let returnFocus = null;

async function start() {
  const notice = message => paragraph('storage-note', message);
  try {
    db = await BudgetDB.open(
      () => notice('Ferme les autres onglets de Budget étudiant pour terminer la mise à jour.'),
      () => notice('La base locale a changé. Recharge la page avant de continuer.')
    );
    months = await BudgetDB.read(db);
  } catch {
    notice('Impossible d’ouvrir la base locale. Vérifie que le stockage est autorisé, puis recharge la page sans effacer les données du site.');
    return;
  }
  notice('');
  liveDate = new Date();
  view(current() ? 'dashboard' : 'welcome', false);
  window.setInterval(refreshDay, 15_000);
}

async function save(next, errorId) {
  if (saving) return false;
  saving = true;
  const month = monthKey();
  try {
    months[month] = await BudgetDB.write(db, month, current(), next);
    return true;
  } catch (error) {
    paragraph(errorId, error?.message === 'conflict'
      ? 'Ce mois a changé dans un autre onglet. Recharge la page et refais ta modification.'
      : 'Enregistrement impossible sur cet appareil. Vérifie l’espace disponible et le stockage du navigateur.');
    return false;
  } finally {
    saving = false;
  }
}

function currentDate() { return liveDate; }
function monthKey() { return Budget.dateKey(currentDate()).slice(0, 7); }
function current() { return months[monthKey()]; }
function profile(date = currentDate(), pendingExpenses) {
  const history = months;
  if (!pendingExpenses) return Budget.spendingProfile(history, date);
  return Budget.spendingProfile({ ...history, [monthKey()]: { ...current(), expenses: pendingExpenses } }, date);
}
function money(cents) { return euros.format(cents / 100); }
function forInput(cents) { return String(cents / 100).replace('.', ','); }

function paragraph(id, message) {
  const element = byId(id);
  element.textContent = message;
  element.hidden = !message;
}

function view(next, focus = true) {
  const hasCurrent = Boolean(current());
  const hasReview = hasCurrent || Object.keys(months).some(month => month < monthKey() && months[month]?.plan);
  if ((!hasCurrent && ['dashboard', 'history'].includes(next)) || (!hasReview && next === 'review')) next = 'welcome';
  activeView = next;
  for (const id of routeIds) byId(id).hidden = id !== next;
  byId('navigation').hidden = !hasReview;
  for (const button of byId('navigation').querySelectorAll('button')) {
    button.disabled = !hasCurrent && ['dashboard', 'history'].includes(button.dataset.view);
    if (button.dataset.view === next) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (next === 'dashboard') renderDashboard();
  if (next === 'review') renderReview();
  if (next === 'settings') renderSettings();
  if (next === 'history') renderHistory();
  if (focus) {
    window.scrollTo(0, 0);
    const heading = byId(next).querySelector('h1');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

function numberAt(id, amount) {
  const element = byId(id);
  element.textContent = money(amount);
  element.classList.toggle('negative', amount < 0);
}

function create(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderDashboard() {
  const { plan, expenses } = current();
  const date = currentDate();
  const { targets } = profile(date);
  const { total, envelopes, daysLeft, weekStart, weekEnd } = Budget.summary(plan, expenses, date, targets);
  const { savings, variable, margin } = Budget.allocation(plan, targets);
  const { weekDays, monthDaysAtWeekStart } = Budget.weekRange(date);
  const spentThisWeek = Object.values(envelopes).reduce((sum, item) => sum + item.spentThisWeek, 0);
  paragraph('calc-plan', `Après le loyer et les charges, tu as ${money(plan.income - plan.rent - plan.fixed)}.` +
    (savings ? ` On réserve ${money(savings)} d’épargne. Il reste ${money(variable)} pour le mois.` : ' Tu n’as rien réservé pour l’épargne.'));
  paragraph('calc-margin', margin > 0
    ? `Tes enveloppes totalisent ${money(variable - margin)}. La marge de ${money(margin)} compte dans le solde du mois uniquement.`
    : 'Tes enveloppes couvrent tout le budget disponible du mois.');
  paragraph('calc-day', `On divise chaque solde du matin par ${daysLeft} ${daysLeft === 1 ? 'jour' : 'jours'}, aujourd’hui compris. Au total, ${money(total.dailyLeft + total.spentToday)} − ${money(total.spentToday)} d’achats = ${money(total.dailyLeft)}.`);
  paragraph('calc-week', `On multiplie chaque solde de début de semaine par ${weekDays}/${monthDaysAtWeekStart} (jours de la semaine dans le mois ÷ jours restants à cette date). Au total, ${money(total.weeklyLeft + spentThisWeek)} − ${money(spentThisWeek)} d’achats = ${money(total.weeklyLeft)}.`);
  paragraph('calc-month', `${money(variable)} disponibles − ${money(variable - total.monthlyLeft)} d’achats = ${money(total.monthlyLeft)}.`);
  byId('today-date').textContent = longDate.format(date);
  numberAt('daily-left', total.dailyLeft);
  numberAt('today-spent', total.spentToday);
  numberAt('week-left', total.weeklyLeft);
  numberAt('month-left', total.monthlyLeft);
  byId('week-range').textContent = dayAndMonth.formatRange(Budget.dateFromKey(weekStart), Budget.dateFromKey(weekEnd));
  byId('days-left').textContent = `${daysLeft} ${daysLeft === 1 ? 'jour restant' : 'jours restants'}`;

  const rows = Budget.categories.map(({ key, label }) => {
    const { limit, monthlyLeft, weeklyLeft, dailyLeft } = envelopes[key];
    const item = create('li', `envelope ${key}`);
    const line = create('div', 'envelope-main');
    const daily = create('span', 'envelope-today');
    daily.append(create('strong', dailyLeft < 0 ? 'negative' : '', money(dailyLeft)), create('small', '', 'aujourd’hui'));
    line.append(create('h3', '', label), daily);
    const progress = create('progress', 'envelope-progress');
    progress.max = Math.max(limit, 1);
    progress.value = Math.min(limit - monthlyLeft, progress.max);
    progress.setAttribute('aria-label', `Budget du mois utilisé pour ${label}`);
    const balances = create('div', 'envelope-balances');
    const monthly = create('p', monthlyLeft < 0 ? 'negative envelope-month' : 'envelope-month', `${money(monthlyLeft)} ce mois-ci sur ${money(limit)}`);
    const weekly = create('p', weeklyLeft < 0 ? 'negative envelope-week' : 'envelope-week', `${money(weeklyLeft)} cette semaine`);
    balances.append(monthly, weekly);
    item.append(line, progress, balances);
    return item;
  });
  byId('envelope-list').replaceChildren(...rows);
}

function planFromForm() {
  const amounts = Object.fromEntries(Budget.fields.map(key => [key, Budget.cents(budgetForm.elements[key].value || '0')]));
  return { ...amounts, savingsEnabled: budgetForm.elements.savingsEnabled.checked };
}

function renderSettings() {
  const plan = current()?.plan;
  byId('settings-period').textContent = `${monthName.format(currentDate())}`;
  for (const key of Budget.fields) budgetForm.elements[key].value = plan ? forInput(plan[key]) : '';
  budgetForm.elements.savingsEnabled.checked = plan?.savingsEnabled ?? (plan?.savings > 0);
  paragraph('budget-error', '');
  renderAllocation();
}

const previewAmounts = Object.fromEntries(Budget.categories.map(({ key, label }) => {
  const row = create('div', 'allocation-row');
  const amount = create('dd', '');
  amount.dataset.envelopePreview = key;
  row.append(create('dt', '', label), amount);
  byId('allocation-list').append(row);
  return [key, amount];
}));

function renderAllocation() {
  const { months: usedMonths, weeks, targets } = profile();
  const plan = planFromForm();
  const { variable, amounts, savings, margin } = Budget.allocation(plan, targets);
  const hasBudget = budgetForm.elements.income.value.trim() !== '';
  let message = '';
  if (!hasBudget) message = 'Saisis ton budget pour calculer les enveloppes.';
  else if (!Number.isFinite(variable)) message = 'Vérifie les montants. Utilise deux décimales au maximum.';
  else if (variable < 0) message = 'Les réserves dépassent le budget du mois.';
  else if (Budget.categories.some(({ key }) => amounts[key] < targets[key])) message = 'Enveloppes ajustées au budget disponible.';

  paragraph('savings-preview', plan.savingsEnabled && hasBudget && amounts ? money(savings) : '');
  const savedPlan = current()?.plan;
  const previousSavings = savedPlan?.savingsEnabled === undefined ? savedPlan?.savings : 0;
  paragraph('savings-migration', previousSavings > 0 && savings !== previousSavings
    ? `Réserve actuelle de ${money(previousSavings)} jusqu’à l’enregistrement.`
    : '');

  paragraph('allocation-source', usedMonths.length || weeks ? 'Ajusté à tes dépenses' : 'Repères étudiants');
  for (const { key } of Budget.categories) {
    previewAmounts[key].textContent = hasBudget && amounts ? money(amounts[key]) : '—';
  }
  byId('allocation-buffer').hidden = !hasBudget || !amounts || margin <= 0;
  if (!byId('allocation-buffer').hidden) numberAt('allocation-margin', margin);
  paragraph('allocation', message);
}

function renderReview() {
  const records = months;
  const weeks = Budget.recordedWeeks(records, currentDate());
  const selected = weeks.findIndex(week => week.weekStart === reviewStart);
  const index = selected === -1 ? weeks.length - 1 : selected;
  const week = weeks[index];
  if (!week) return;

  const { plan, expenses } = records[week.month];
  const cutoff = Budget.dateFromKey(week.cutoff);
  const { total, envelopes } = Budget.summary(plan, expenses, cutoff, profile(cutoff).targets);
  const entries = Budget.categories.map(({ key, label }) => {
    const { spentThisWeek, weeklyLeft } = envelopes[key];
    return { key, label, planned: weeklyLeft + spentThisWeek, spent: spentThisWeek, left: weeklyLeft };
  });
  const spent = entries.reduce((sum, entry) => sum + entry.spent, 0);

  byId('review-range').textContent = fullDate.formatRange(Budget.dateFromKey(week.weekStart), Budget.dateFromKey(week.weekEnd));
  byId('review-status').textContent = week.complete ? 'Terminée' : 'En cours';
  byId('review-status').classList.toggle('complete', week.complete);
  numberAt('review-planned', total.weeklyLeft + spent);
  numberAt('review-spent', spent);
  numberAt('review-left', total.weeklyLeft);
  byId('review-empty').hidden = spent !== 0;

  for (const [id, adjacent] of [['review-previous', weeks[index - 1]], ['review-next', weeks[index + 1]]]) {
    const button = byId(id);
    button.disabled = !adjacent;
    button.dataset.week = adjacent?.weekStart || '';
  }

  renderSpendingChart(entries, spent);
  renderComparison(entries);
}

function renderSpendingChart(entries, total) {
  let running = 0;
  const segments = [];
  const legend = entries.map(entry => {
    if (entry.spent > 0) {
      const start = running / total * 100;
      running += entry.spent;
      segments.push(`var(--category-${entry.key}) ${start}% ${running / total * 100}%`);
    }
    const item = create('li', entry.key);
    const dot = create('span', 'legend-dot');
    dot.setAttribute('aria-hidden', 'true');
    item.append(dot, create('span', '', entry.label), create('strong', 'legend-amount', money(entry.spent)));
    return item;
  });

  const fill = byId('review-donut').style;
  if (segments.length) fill.setProperty('--chart-fill', `conic-gradient(${segments.join(', ')})`);
  else fill.removeProperty('--chart-fill');
  byId('review-legend').replaceChildren(...legend);
}

function renderComparison(entries) {
  const maximum = Math.max(1, ...entries.flatMap(entry => [entry.planned, entry.spent]));
  const rows = entries.map(entry => {
    const row = create('li', `comparison-row ${entry.key}`);
    const heading = create('div', 'comparison-heading');
    const difference = entry.left < 0
      ? `${money(-entry.left)} de dépassement`
      : `${money(entry.left)} restants`;
    heading.append(create('h3', '', entry.label), create('span', entry.left < 0 ? 'comparison-left negative' : 'comparison-left', difference));
    row.append(heading);

    for (const [type, label] of [['planned', 'Prévu'], ['spent', 'Dépensé']]) {
      const amount = entry[type];
      const bar = create('div', `comparison-bar ${type}`);
      const track = create('div', 'comparison-track');
      const meter = create('span', 'comparison-meter');
      track.setAttribute('aria-hidden', 'true');
      meter.style.width = `${Math.max(0, amount) / maximum * 100}%`;
      track.append(meter);
      bar.append(create('span', 'comparison-label', label), track, create('strong', 'comparison-amount', money(amount)));
      row.append(bar);
    }
    return row;
  });
  byId('review-rows').replaceChildren(...rows);
}

function renderHistory() {
  byId('history-period').textContent = `${monthName.format(currentDate())}`;
  const expenses = [...current().expenses].reverse().sort((first, second) => second.date.localeCompare(first.date));
  byId('history-empty').hidden = expenses.length !== 0;
  byId('history-list').replaceChildren(...expenses.map(expense => {
    const category = Budget.categoriesByKey[expense.category].label;
    const item = create('li', 'history-item');
    const button = create('button', 'history-button');
    button.type = 'button';
    const details = create('span', 'history-details');
    details.append(create('strong', '', expense.label || category), create('small', '', `${shortDate.format(Budget.dateFromKey(expense.date))} · ${category}`));
    button.append(details, create('strong', 'history-amount', money(expense.amount)));
    button.addEventListener('click', () => openExpense(expense));
    item.append(button);
    return item;
  }));
}

function openExpense(expense) {
  returnFocus = document.activeElement;
  editingId = expense?.id ?? null;
  const today = Budget.dateKey(currentDate());
  byId('expense-title').textContent = expense ? 'Modifier la dépense' : 'Ajouter une dépense';
  byId('delete-expense').hidden = !expense;
  expenseForm.elements.amount.value = expense ? forInput(expense.amount) : '';
  expenseForm.elements.category.value = expense?.category || 'groceries';
  expenseForm.elements.date.min = `${monthKey()}-01`;
  expenseForm.elements.date.max = today;
  expenseForm.elements.date.value = expense?.date || today;
  expenseForm.elements.label.value = expense?.label || '';
  paragraph('expense-error', '');
  renderWarning();
  dialog.showModal();
}

function readExpense() {
  return {
    amount: Budget.cents(expenseForm.elements.amount.value),
    category: expenseForm.elements.category.value,
    date: expenseForm.elements.date.value,
    label: expenseForm.elements.label.value.trim(),
  };
}

function renderWarning() {
  const input = readExpense();
  let warning = '';
  if (input.amount > 0 && expenseForm.elements.date.validity.valid) {
    const { plan, expenses } = current();
    const after = [...expenses.filter(item => item.id !== editingId), input];
    const date = currentDate();
    const { total, envelopes } = Budget.summary(plan, after, date, profile(date, after).targets);
    const envelope = envelopes[input.category];
    if (total.monthlyLeft < 0) warning = `Avec cette dépense, le budget du mois sera dépassé de ${money(-total.monthlyLeft)}.`;
    else if (envelope.monthlyLeft < 0) warning = `Avec cette dépense, l’enveloppe du mois sera dépassée de ${money(-envelope.monthlyLeft)}.`;
    else if (total.weeklyLeft < 0) warning = `Avec cette dépense, le repère de la semaine sera dépassé de ${money(-total.weeklyLeft)}.`;
    else if (envelope.weeklyLeft < 0) warning = `Cette dépense dépasse le repère de la semaine pour cette catégorie de ${money(-envelope.weeklyLeft)}.`;
    else if (total.dailyLeft < 0) warning = `Avec cette dépense, le repère du jour sera dépassé de ${money(-total.dailyLeft)}.`;
    else if (envelope.dailyLeft < 0) warning = `Cette dépense dépasse le repère du jour de la catégorie de ${money(-envelope.dailyLeft)}.`;
  }
  paragraph('expense-warning', warning);
}

async function updateExpenses(expenses, message) {
  if (!await save({ plan: current().plan, expenses }, 'expense-error')) return;
  dialog.close();
  view(activeView, false);
  if (activeView === 'history') {
    byId('history-title').tabIndex = -1;
    byId('history-title').focus();
  }
  byId('announcement').textContent = message;
}

budgetForm.addEventListener('input', () => {
  paragraph('budget-error', '');
  renderAllocation();
});
budgetForm.addEventListener('submit', async event => {
  event.preventDefault();
  const plan = planFromForm();
  if (Budget.fields.some(key => !Number.isFinite(plan[key]))) {
    paragraph('budget-error', 'Vérifie les montants. Utilise un nombre positif ou nul et deux décimales au maximum.');
    return;
  }
  const { variable } = Budget.allocation(plan);
  if (variable < 0) {
    paragraph('budget-error', 'Les montants réservés dépassent le budget de départ.');
    return;
  }
  const next = { plan, expenses: current()?.expenses || [] };
  if (!await save(next, 'budget-error')) return;
  view('dashboard');
  byId('announcement').textContent = 'Budget enregistré.';
});

document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => view(button.dataset.view)));
for (const id of ['review-previous', 'review-next']) {
  byId(id).addEventListener('click', event => {
    reviewStart = event.currentTarget.dataset.week;
    renderReview();
  });
}
byId('add-expense').addEventListener('click', () => openExpense());
byId('close-expense').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  if (returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
});
byId('delete-expense').addEventListener('click', () => {
  if (editingId && window.confirm('Supprimer cette dépense ?')) {
    updateExpenses(current().expenses.filter(item => item.id !== editingId), 'Dépense supprimée.');
  }
});
expenseForm.addEventListener('input', () => {
  paragraph('expense-error', '');
  renderWarning();
});
expenseForm.addEventListener('submit', event => {
  event.preventDefault();
  const expense = readExpense();
  if (!(expense.amount > 0)) {
    paragraph('expense-error', 'Saisis un montant supérieur à zéro avec deux décimales au maximum.');
    return;
  }
  expense.id = editingId || (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
  const expenses = [...current().expenses.filter(item => item.id !== editingId), expense];
  updateExpenses(expenses, editingId ? 'Dépense mise à jour.' : 'Dépense enregistrée.');
});

function refreshDay() {
  if (!months || saving) return;
  const previous = Budget.dateKey(liveDate);
  liveDate = new Date();
  const now = Budget.dateKey(liveDate);
  if (now === previous) return;
  if (dialog.open) dialog.close();
  if (activeView === 'review') view('review', false);
  else if (now.slice(0, 7) !== previous.slice(0, 7)) view(current() ? 'dashboard' : 'welcome', false);
  else if (activeView === 'dashboard') renderDashboard();
  else if (activeView === 'settings') renderAllocation();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshDay();
});
start();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
