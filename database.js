/* One local IndexedDB database per browser profile and origin. */
const BudgetDB = (() => {
  const name = 'budget-etudiant';
  const legacyKey = 'budget-etudiant.v1';
  const stores = ['budgets', 'expenses'];

  function migrate(db, raw) {
    const budgets = db.createObjectStore('budgets', { keyPath: 'month' });
    const purchases = db.createObjectStore('expenses', { keyPath: ['month', 'id'] });
    if (raw === null) return;
    const history = JSON.parse(raw);
    const validAmount = n => Number.isSafeInteger(n) && n >= 0;
    if (!history || typeof history !== 'object' || Array.isArray(history)) throw new Error('history');
    for (const [month, { plan, expenses }] of Object.entries(history)) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Array.isArray(expenses) ||
          !Budget.fields.every(key => validAmount(plan[key])) ||
          !validAmount(plan.savings ?? 0) || Budget.allocation(plan).variable < 0) throw new Error('budget');
      budgets.add({ month, plan, revision: 1 });
      expenses.forEach((item, position) => {
        if (!Object.hasOwn(Budget.categoriesByKey, item.category) ||
            !validAmount(item.amount) || !item.amount ||
            !item.date.startsWith(month + '-') ||
            Budget.dateKey(Budget.dateFromKey(item.date)) !== item.date) throw new Error('expense');
        purchases.add({ ...item, month, id: String(item.id || 'legacy-' + position), position });
      });
    }
  }

  function open(onBlocked, onVersionChange) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      let legacy = null;
      request.onblocked = onBlocked;
      request.onupgradeneeded = () => {
        try {
          legacy = localStorage.getItem(legacyKey);
          migrate(request.result, legacy);
        } catch {
          request.transaction.abort();
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          onVersionChange();
        };
        // Never retire an old copy before the entire upgrade has committed.
        if (legacy !== null) {
          try {
            if (localStorage.getItem(legacyKey) === legacy) localStorage.removeItem(legacyKey);
          } catch { /* IndexedDB is now authoritative even if cleanup is blocked. */ }
        }
        resolve(db);
      };
    });
  }

  function read(db) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, 'readonly');
      const plans = tx.objectStore('budgets').getAll();
      const purchases = tx.objectStore('expenses').getAll();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        const months = Object.create(null);
        for (const { month, plan, revision } of plans.result) months[month] = { plan, revision, expenses: [] };
        for (const { month, position, ...item } of purchases.result.sort((a, b) => a.position - b.position)) {
          if (!months[month]) return reject(new Error('missing budget'));
          months[month].expenses.push(item);
        }
        resolve(months);
      };
    });
  }

  // Check and increment the revision in the same transaction as the purchase edits.
  function write(db, month, previous, next) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite');
      const budgets = tx.objectStore('budgets');
      const purchases = tx.objectStore('expenses');
      const row = budgets.get(month);
      const revision = (previous?.revision ?? 0) + 1;
      let conflict = false;
      row.onsuccess = () => {
        if (row.result?.revision !== previous?.revision) {
          conflict = true;
          tx.abort();
          return;
        }
        budgets.put({ month, revision, plan: next.plan });
        if (previous?.expenses === next.expenses) return;
        const kept = new Set(next.expenses.map(item => item.id));
        const before = previous?.expenses ?? [];
        for (const item of before) {
          if (!kept.has(item.id)) purchases.delete([month, item.id]);
        }
        next.expenses.forEach((item, position) => {
          if (item !== before[position]) purchases.put({ ...item, month, position });
        });
      };
      tx.onabort = () => reject(conflict ? new Error('conflict') : tx.error);
      tx.oncomplete = () => resolve({ ...next, revision });
    });
  }

  return { open, read, write };
})();
