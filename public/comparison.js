export const sourceNames = {
  retailers: 'UK specialists',
  ebay: 'eBay UK',
  aliexpress: 'AliExpress',
};
const value = (p) => (Number.isSafeInteger(p.deliveredPence) ? p.deliveredPence : null);
export function deliveredOrder(a, b) {
  return (
    (value(a) == null) - (value(b) == null) ||
    (value(a) ?? 0) - (value(b) ?? 0) ||
    (a.pricePence == null) - (b.pricePence == null) ||
    (a.pricePence ?? 0) - (b.pricePence ?? 0)
  );
}
export function compareGroups(products, source = 'all', sort = 'relevance') {
  const groups = new Map();
  for (const p of products.filter(
    (p) => source === 'all' || (p.source || 'retailers') === source,
  )) {
    const key = p.kitKey || p.id;
    if (!groups.has(key)) groups.set(key, { id: key, offers: [] });
    groups.get(key).offers.push(p);
  }
  const list = [...groups.values()];
  for (const group of list) group.offers.sort(deliveredOrder);
  if (sort === 'delivered') list.sort((a, b) => deliveredOrder(a.offers[0], b.offers[0]));
  return list;
}
