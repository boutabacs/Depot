// Disponibilité d'un produit : le backend expose `available = stock - réservé`.
// On retombe sur l'ancien booléen `inStock` pour les données plus anciennes.

export const getAvailable = (item) => {
  if (!item) return undefined;
  if (item.available !== undefined && item.available !== null) {
    return Number(item.available);
  }
  if (item.inStock === false) return 0;
  return undefined;
};

export const isSoldOut = (item) => {
  const available = getAvailable(item);
  return available !== undefined ? available <= 0 : item?.inStock === false;
};
