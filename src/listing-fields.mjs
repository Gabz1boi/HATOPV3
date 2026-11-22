// Display metadata belongs to the individual store listing; catalog master is unchanged.
export function listingDetails(listing = {}, master = {}) {
  const use = (primary, fallback = '') => String(primary ?? '').trim() || String(fallback ?? '').trim();
  return {
    name: use(master.name, 'Produk'),
    brand: use(listing.brand, master.brand),
    packageSize: use(listing.package_size),
    unit: use(listing.unit_label, master.unit),
    description: use(listing.description, master.description),
  };
}
