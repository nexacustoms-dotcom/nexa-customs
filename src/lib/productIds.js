// Products that were created in Admin before clean web addresses existed got a temporary id such as
// "new-product-1788392368995". This list gives them a proper address. Visitors and search engines that
// still use the old address are redirected (see vercel.json and ProductPageWrapper in App.jsx).
export const ID_RENAMES = {
  'new-product-1788392368995': 'die-cut-business-cards',
  'new-product-1785206020408': 'a-frame-sign-metal',
};
export const renameId = id => ID_RENAMES[id] || id;
