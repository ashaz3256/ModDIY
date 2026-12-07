export function estimate(items, prices = {}) {
  const rows = items.map(item => {
    const override = prices[item.id];
    const unit = Number.isSafeInteger(override) && override >= 0 ? override : item.unitPence;
    // A row with a missing, fractional, zero or negative quantity is unknown, never NaN or a negative total.
    const quantity = Number.isSafeInteger(item.quantity) && item.quantity >= 1 ? item.quantity : null;
    const product = Number.isSafeInteger(unit) && unit >= 0 && quantity !== null ? unit * quantity : null;
    const amount = Number.isSafeInteger(product) ? product : null;
    return { ...item, amount, isOwnPrice: Number.isSafeInteger(override) && override >= 0 };
  });
  const unknown = rows.filter(row => row.amount === null);
  const known = rows.filter(row => row.amount !== null);
  return { rows, unknown, knownTotal: known.length ? known.reduce((sum, row) => sum + row.amount, 0) : null };
}

export function parsePence(value) {
  const clean = value.trim();
  if (clean === '') return null;
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(clean)) throw new Error('Use a positive amount or zero, with up to two decimal places.');
  const [pounds, pence = ''] = clean.replace(',', '.').split('.');
  return Number(pounds) * 100 + Number(pence.padEnd(2, '0'));
}
