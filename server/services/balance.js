// Monthly balance: Ingresos (sales) − Egresos (expenses) = Ganancia.
// A sale counts toward the month of its `date` (for summaries, date = periodEnd).

const inMonth = (date, month) => typeof date === 'string' && date.startsWith(`${month}-`);

function round2(n) {
  return Math.round(n * 100) / 100;
}

function computeBalance({ month, sales, saleItems, expenses, categories }) {
  const monthSales = sales.filter((s) => inMonth(s.date, month));
  const saleIds = new Set(monthSales.map((s) => s.id));
  const income = monthSales.reduce((sum, s) => sum + (parseInt(s.total, 10) || 0), 0);

  const byProduct = new Map();
  for (const item of saleItems) {
    if (!saleIds.has(item.saleId)) continue;
    const key = item.productId;
    const entry = byProduct.get(key) || {
      productId: item.productId,
      name: item.productName,
      quantity: 0,
      amount: 0,
    };
    entry.quantity = round2(entry.quantity + (Number(item.quantity) || 0));
    entry.amount += parseInt(item.subtotal, 10) || 0;
    byProduct.set(key, entry);
  }

  const monthExpenses = expenses.filter((e) => inMonth(e.date, month));
  const outcome = monthExpenses.reduce((sum, e) => sum + (parseInt(e.amount, 10) || 0), 0);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const byCategory = new Map();
  for (const e of monthExpenses) {
    const entry = byCategory.get(e.categoryId) || {
      categoryId: e.categoryId,
      name: categoryName.get(e.categoryId) || 'Sin categoría',
      count: 0,
      amount: 0,
    };
    entry.count += 1;
    entry.amount += parseInt(e.amount, 10) || 0;
    byCategory.set(e.categoryId, entry);
  }

  return {
    month,
    income,
    expenses: outcome,
    profit: income - outcome,
    salesCount: monthSales.length,
    expensesCount: monthExpenses.length,
    byProduct: [...byProduct.values()].sort((a, b) => b.amount - a.amount),
    byCategory: [...byCategory.values()].sort((a, b) => b.amount - a.amount),
  };
}

// Returns the list of `count` months ending at `month` (oldest first), e.g. ['2026-06', …].
function previousMonths(month, count) {
  const [y, m] = month.split('-').map(Number);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function computeHistory({ month, count, sales, expenses }) {
  return previousMonths(month, count).map((mo) => {
    const income = sales
      .filter((s) => inMonth(s.date, mo))
      .reduce((sum, s) => sum + (parseInt(s.total, 10) || 0), 0);
    const outcome = expenses
      .filter((e) => inMonth(e.date, mo))
      .reduce((sum, e) => sum + (parseInt(e.amount, 10) || 0), 0);
    return { month: mo, income, expenses: outcome, profit: income - outcome };
  });
}

module.exports = { computeBalance, computeHistory, previousMonths };
