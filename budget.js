/* Budget and transactions use integer euro cents. */
const Budget = (() => {
  const categories = [
    { key: 'groceries', label: 'Courses' },
    { key: 'leisure', label: 'Loisirs' },
    { key: 'other', label: 'Autres dépenses' },
  ];
  const categoriesByKey = Object.fromEntries(categories.map(category => [category.key, category]));
  const fields = ['income', 'rent', 'fixed'];
  const referenceAmounts = Object.freeze({ groceries: 18_100, leisure: 5_200, other: 11_600 });

  function dateKey(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function dateFromKey(key) {
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day, 12);
  }

  function cents(value) {
    const normalized = value.trim().replace(/[\s\u202f]/g, '').replace(',', '.');
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(normalized)) return NaN;
    const [whole, fraction = ''] = normalized.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }

  function positiveSpending(expenses, start, end) {
    const spent = { groceries: 0, leisure: 0, other: 0 };
    const days = new Set();
    let count = 0;

    for (const { category, amount, date } of expenses) {
      if (!Object.hasOwn(spent, category) || !Number.isSafeInteger(amount) || amount <= 0) continue;
      if (typeof date !== 'string' || date < start || date > end || dateKey(dateFromKey(date)) !== date) continue;
      spent[category] += amount;
      days.add(date);
      count++;
    }

    return { spent, count, dayCount: days.size };
  }

  function spendingProfile(history, date) {
    const months = [];
    let weeks = 0;
    let totalWeight = 2;
    const weighted = Object.fromEntries(categories.map(({ key }) => [key, referenceAmounts[key] * totalWeight]));

    for (let offset = 1; offset <= 3; offset++) {
      const previous = new Date(date.getFullYear(), date.getMonth() - offset, 1, 12);
      const start = dateKey(previous);
      const month = start.slice(0, 7);
      const end = dateKey(new Date(previous.getFullYear(), previous.getMonth() + 1, 0, 12));
      const { spent, count, dayCount } = positiveSpending(history[month]?.expenses || [], start, end);
      if (count < 4 || dayCount < 3) continue;

      const weight = 4 - offset;
      for (const { key } of categories) weighted[key] += spent[key] * weight;
      totalWeight += weight;
      months.unshift(month);
    }

    const monthlyAnchor = Object.fromEntries(categories.map(({ key }) => [key, weighted[key] / totalWeight]));
    const { weekStart: currentWeekStart } = weekRange(date);
    const month = currentWeekStart.slice(0, 7);
    const monthDays = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    const currentExpenses = history[month]?.expenses || [];
    let cursor = `${month}-01`;

    while (cursor < currentWeekStart) {
      const { weekStart, weekEnd, weekDays } = weekRange(dateFromKey(cursor));
      if (weekDays === 7) {
        const { spent, count, dayCount } = positiveSpending(currentExpenses, weekStart, weekEnd);
        if (count >= 3 && dayCount >= 2) {
          for (const { key } of categories) {
            const projection = spent[key] * monthDays / weekDays;
            weighted[key] += Math.min(projection, monthlyAnchor[key] * 2) * 0.5;
          }
          totalWeight += 0.5;
          weeks++;
        }
      }
      const next = dateFromKey(weekEnd);
      next.setDate(next.getDate() + 1);
      cursor = dateKey(next);
    }

    const targets = Object.fromEntries(categories.map(({ key }) => [key, Math.round(weighted[key] / totalWeight)]));
    return { months, weeks, targets };
  }

  function allocation(plan, targets = referenceAmounts) {
    const afterCharges = plan.income - plan.rent - plan.fixed;
    let savings = plan.savings ?? 0;
    if (typeof plan.savingsEnabled === 'boolean') {
      savings = plan.savingsEnabled ? Math.floor(Math.max(0, afterCharges) / 10) : 0;
    }
    const reserved = plan.rent + plan.fixed + savings;
    const variable = plan.income - reserved;
    if (!Number.isFinite(variable) || variable < 0) return { reserved, savings, variable, amounts: null, margin: null };

    const targetTotal = targets.groceries + targets.leisure + targets.other;
    if (variable >= targetTotal) return { reserved, savings, variable, amounts: { ...targets }, margin: variable - targetTotal };

    let groceries = Math.floor(variable * (targets.groceries / targetTotal));
    let leisure = Math.floor(variable * (targets.leisure / targetTotal));
    const other = Math.min(targets.other, variable - groceries - leisure);
    const remaining = variable - groceries - leisure - other;
    const extraGroceries = Math.min(remaining, targets.groceries - groceries);
    groceries += extraGroceries;
    leisure += remaining - extraGroceries;
    return { reserved, savings, variable, amounts: { groceries, leisure, other }, margin: 0 };
  }

  function weekRange(date) {
    const monthDays = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    const daysSinceMonday = (date.getDay() + 6) % 7;
    const firstDay = Math.max(1, date.getDate() - daysSinceMonday);
    const lastDay = Math.min(monthDays, date.getDate() + 6 - daysSinceMonday);
    return {
      weekStart: dateKey(new Date(date.getFullYear(), date.getMonth(), firstDay, 12)),
      weekEnd: dateKey(new Date(date.getFullYear(), date.getMonth(), lastDay, 12)),
      daysLeft: monthDays - date.getDate() + 1,
      weekDays: lastDay - firstDay + 1,
      monthDaysAtWeekStart: monthDays - firstDay + 1,
    };
  }

  function recordedWeeks(records, date) {
    const today = dateKey(date);
    const weeks = [];
    for (const month of Object.keys(records).sort()) {
      if (!records[month]?.plan || month > today.slice(0, 7)) continue;
      let cursor = `${month}-01`;
      while (cursor.startsWith(`${month}-`) && cursor <= today) {
        const { weekStart, weekEnd } = weekRange(dateFromKey(cursor));
        const complete = weekEnd < today;
        weeks.push({ month, weekStart, weekEnd, complete, cutoff: complete ? weekEnd : today });
        const next = dateFromKey(weekEnd);
        next.setDate(next.getDate() + 1);
        cursor = dateKey(next);
      }
    }
    return weeks;
  }

  function summary(plan, expenses, date, targets = referenceAmounts) {
    const today = dateKey(date);
    const month = today.slice(0, 7);
    const { weekStart, weekEnd, daysLeft, weekDays, monthDaysAtWeekStart } = weekRange(date);
    const { amounts, margin } = allocation(plan, targets);
    const envelopes = Object.fromEntries(categories.map(({ key }) => [key, { limit: amounts[key], spentBeforeWeek: 0, spentThisWeek: 0, spentToday: 0 }]));
    let latestEntry = '';

    for (const expense of expenses) {
      if (!expense.date.startsWith(month) || expense.date > today || !envelopes[expense.category]) continue;
      const envelope = envelopes[expense.category];
      if (expense.date < weekStart) envelope.spentBeforeWeek += expense.amount;
      else envelope.spentThisWeek += expense.amount;
      if (expense.date === today) envelope.spentToday += expense.amount;
      if (expense.date > latestEntry) latestEntry = expense.date;
    }

    const total = { monthlyLeft: margin, weeklyLeft: 0, dailyLeft: 0, spentToday: 0 };
    for (const envelope of Object.values(envelopes)) {
      const availableAtWeekStart = envelope.limit - envelope.spentBeforeWeek;
      envelope.monthlyLeft = availableAtWeekStart - envelope.spentThisWeek;
      envelope.weeklyLeft = Math.floor(availableAtWeekStart * weekDays / monthDaysAtWeekStart) - envelope.spentThisWeek;
      envelope.dailyLeft = Math.floor((envelope.monthlyLeft + envelope.spentToday) / daysLeft) - envelope.spentToday;
      total.monthlyLeft += envelope.monthlyLeft;
      total.weeklyLeft += envelope.weeklyLeft;
      total.dailyLeft += envelope.dailyLeft;
      total.spentToday += envelope.spentToday;
    }
    return { total, envelopes, daysLeft, weekStart, weekEnd, latestEntry };
  }

  return { categories, categoriesByKey, fields, dateKey, dateFromKey, cents, spendingProfile, allocation, summary, recordedWeeks, weekRange };
})();

if (typeof module !== 'undefined') module.exports = Budget;
